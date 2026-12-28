// Bán vé tại quầy cho khách không đặt online, và số ghế còn trống theo chuyến
module.exports = ({ app, redisClient, axios, uuidv4, Op, errorResponse, Booking, Invoice, getTrip, tripClosed, seatsValid, getSoldSeats, releaseSeats, seatKey, issueInvoice, ownsTrip, TICKET_URL, HOLD_TTL_SECONDS }) => {
  // GET /bookings/trips/availability?ids=1,2 : ghế đã bán hoặc đang giữ (công khai, chỉ lộ số ghế)
  app.get("/bookings/trips/availability", async (req, res) => {
    const ids = String(req.query.ids || "").split(",").map(Number).filter(Boolean).slice(0, 100);
    const taken = new Map(ids.map((id) => [id, new Set()]));
    const sold = await Booking.findAll({ where: { trip_id: ids, status: "CONFIRMED" } });
    sold.forEach((b) => b.seat_numbers.split(",").forEach((s) => taken.get(b.trip_id)?.add(s)));
    for await (const key of redisClient.scanIterator({ MATCH: "hold:trip:*", COUNT: 200 })) {
      for (const k of Array.isArray(key) ? key : [key]) {
        const m = k.match(/^hold:trip:(\d+):seat:(.+)$/);
        if (m) taken.get(Number(m[1]))?.add(m[2]);
      }
    }
    res.json({ data: Object.fromEntries([...taken].map(([id, s]) => [id, [...s]])) });
  });

  app.post("/counter/sell", async (req, res) => {
    const { tripId, seatNumbers, contactName, contactPhone, contactEmail, method } = req.body || {};
    const seats = Array.isArray(seatNumbers) ? [...new Set(seatNumbers.map(String))] : [];
    const phone = String(contactPhone || "").replace(/\s/g, "");
    const name = String(contactName || "").trim();
    const email = String(contactEmail || "").trim();
    if (!tripId || !seats.length) return errorResponse(res, 400, "INVALID_INPUT", "Vui lòng chọn chuyến và ghế");
    if (!name || !/^(0|\+84)\d{9}$/.test(phone)) return errorResponse(res, 400, "INVALID_CONTACT", "Cần họ tên và số điện thoại hợp lệ");
    if (email && !/^\S+@\S+\.\S+$/.test(email)) return errorResponse(res, 400, "INVALID_CONTACT", "Email không hợp lệ");
    if (!["CASH", "COUNTER_TRANSFER"].includes(method)) return errorResponse(res, 400, "INVALID_INPUT", "Chọn hình thức thu tiền");
    if (!(await ownsTrip(req, res, tripId))) return;

    const bookingId = uuidv4();
    const held = [];
    let booking, ticket;
    try {
      const trip = await getTrip(tripId);
      const closed = tripClosed(trip);
      if (closed) return errorResponse(res, 409, "TRIP_CLOSED", closed);
      if (!seatsValid(trip, seats)) return errorResponse(res, 400, "INVALID_SEAT", "Số ghế không hợp lệ");
      // Khóa ghế chung cơ chế với khách online để không bán trùng
      for (const seat of seats) {
        if ((await redisClient.set(seatKey(tripId, seat), bookingId, { NX: true, EX: HOLD_TTL_SECONDS })) === null) {
          await releaseSeats(tripId, held, bookingId);
          return errorResponse(res, 409, "SEAT_ALREADY_HELD", `Ghế ${seat} đang được người khác giữ`);
        }
        held.push(seat);
      }
      const sold = await getSoldSeats(tripId);
      const conflict = seats.find((s) => sold.has(s));
      if (conflict) {
        await releaseSeats(tripId, held, bookingId);
        return errorResponse(res, 409, "SEAT_ALREADY_SOLD", `Ghế ${conflict} đã được bán`);
      }
      booking = await Booking.create({
        id: bookingId, trip_id: trip.id, seat_numbers: seats.join(","), user_id: req.headers["x-user-id"],
        contact_name: name, contact_phone: phone, contact_email: email,
        total_amount: trip.price * seats.length, discount_amount: 0, exchange_count: 0,
        status: "PENDING_PAYMENT", expires_at: new Date(Date.now() + HOLD_TTL_SECONDS * 1000),
        channel: "COUNTER", sold_by: req.headers["x-user-id"]
      });
      ticket = (await axios.post(`${TICKET_URL}/tickets/issue`, { bookingId, tripId: trip.id, seatNumbers: seats, userId: booking.user_id })).data.data;
      await booking.update({ status: "CONFIRMED" });
    } catch (err) {
      console.error("Bán vé tại quầy lỗi:", err.message);
      await releaseSeats(tripId, held, bookingId);
      if (booking) await booking.update({ status: "CANCELLED" });
      return errorResponse(res, 502, "SELL_FAILED", "Chưa xuất được vé, chưa thu tiền. Vui lòng thử lại.");
    }
    await releaseSeats(tripId, held, bookingId);
    await issueInvoice(booking, { ticketCode: ticket.qr_code, method });
    res.status(201).json({ data: { booking, ticket } });
  });

  // Vé người này đã bán hôm nay, để đối chiếu tiền cuối ca
  app.get("/counter/sales", async (req, res) => {
    // ?scope=all: cả vé người khác bán và vé mua online (để tìm, in lại cho khách). Mặc định chỉ vé mình bán
    const mine = req.query.scope !== "all";
    // ?date=YYYY-MM-DD xem lại ngày đã bán; không gửi thì là hôm nay
    const asked = String(req.query.date || "");
    const day = /^\d{4}-\d{2}-\d{2}$/.test(asked) && !isNaN(new Date(asked)) ? asked : new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
    const start = new Date(`${day}T00:00:00+07:00`);
    const list = await Invoice.findAll({
      where: { ...(mine ? { sold_by: req.headers["x-user-id"] } : {}), issued_at: { [Op.gte]: start, [Op.lt]: new Date(start.getTime() + 86400000) } },
      order: [["issued_at", "DESC"]]
    });
    const sum = (m) => list.filter((i) => i.payment_method === m).reduce((s, i) => s + Number(i.amount) - Number(i.refunded_amount || 0), 0);
    res.json({ data: { cash: sum("CASH"), transfer: sum("COUNTER_TRANSFER"), items: list } });
  });
};
