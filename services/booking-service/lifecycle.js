const { seatText, ticketQrHtml, qrAttachments } = require("./ticket-mail");
// Vòng đời sau khi đã thanh toán: hủy vé + hoàn tiền, đổi chuyến, nhà xe hủy/dời chuyến.
const { cancelQuote, exchangeRefusal } = require("./policy");

module.exports = (ctx) => {
  const { app, sequelize, redisClient, axios, uuidv4, errorResponse, Booking, BankTransaction, Invoice, Refund, Exchange,
    withLock, releaseSeats, seatKey, getSoldSeats, getTrip, tripClosed, seatsValid, getQrSetting, notify, HOLD_TTL_SECONDS, TICKET_URL, vnd, vnTime } = ctx;

  const fail = (status, code, message) => Object.assign(new Error(message), { status, code });
  // Bọc route: lỗi nghiệp vụ ném ra được trả đúng mã
  const route = (fn) => async (req, res) => {
    try {
      await fn(req, res);
    } catch (err) {
      const api = err.response?.data?.error;
      if (api) return errorResponse(res, err.response.status, api.code, api.message); // lỗi do service khác trả về
      if (err.status && !err.isAxiosError) return errorResponse(res, err.status, err.code, err.message);
      console.error(err);
      errorResponse(res, 500, "INTERNAL_ERROR", "Có lỗi xảy ra, vui lòng thử lại");
    }
  };

  async function ownBooking(req, id = req.params.id) {
    const booking = await Booking.findByPk(id);
    if (!booking) throw fail(404, "BOOKING_NOT_FOUND", "Không tìm thấy đơn đặt vé");
    if (String(booking.user_id) !== String(req.headers["x-user-id"])) throw fail(403, "FORBIDDEN", "Bạn không có quyền thao tác trên đơn này");
    return booking;
  }


  const voidTicket = (bookingId) => axios.post(`${TICKET_URL}/tickets/by-booking/${bookingId}/void`, {}, { timeout: 5000 });

  async function dropPendingExchanges(where) {
    for (const ex of await Exchange.findAll({ where: { ...where, status: "PENDING" } })) {
      await releaseSeats(ex.new_trip_id, ex.new_seats.split(","), ex.id);
      await ex.update({ status: "EXPIRED" });
    }
  }

  // Hủy đơn đã thanh toán: vô hiệu vé, nhả ghế (ghế "đã bán" = đơn CONFIRMED), tạo yêu cầu hoàn tiền
  async function cancelConfirmed(booking, { fee, refund, source, reason }) {
    await voidTicket(booking.id);
    await sequelize.transaction(async (transaction) => {
      await booking.update({ status: "CANCELLED", cancelled_at: new Date(), cancel_reason: reason }, { transaction });
      if (refund > 0) {
        await Refund.create({ booking_id: booking.id, user_id: booking.user_id, source, amount: refund, fee, status: "PENDING" }, { transaction });
      }
      await Invoice.update({ status: "CANCELLED", refunded_amount: refund }, { where: { booking_id: booking.id }, transaction });
    });
    await dropPendingExchanges({ booking_id: booking.id });
  }

  // ---------------- Khách hủy vé ----------------
  app.get("/bookings/:id/cancel-quote", route(async (req, res) => {
    const booking = await ownBooking(req);
    res.json({ data: cancelQuote(booking, await getTrip(booking.trip_id)) });
  }));

  app.post("/bookings/:id/cancel", route((req, res) => withLock(`booking:${req.params.id}`, async () => {
    const booking = await ownBooking(req);
    if (booking.status === "PENDING_PAYMENT") {
      await releaseSeats(booking.trip_id, booking.seat_numbers.split(","), booking.id);
      await booking.update({ status: "CANCELLED", cancelled_at: new Date(), cancel_reason: "Khách hủy trước khi thanh toán" });
      return res.json({ data: { booking, refund: 0, fee: 0 } });
    }
    const quote = cancelQuote(booking, await getTrip(booking.trip_id));
    if (!quote.allowed) throw fail(409, "CANCEL_NOT_ALLOWED", quote.reason);
    // Phí có thể tăng giữa lúc xem và lúc bấm: không trừ nhiều hơn mức khách đã đồng ý
    if (req.body?.expectedFee !== undefined && quote.fee > Number(req.body.expectedFee)) {
      throw fail(409, "FEE_CHANGED", `Phí hủy đã đổi thành ${vnd(quote.fee)}, vui lòng xem lại`);
    }
    await cancelConfirmed(booking, { fee: quote.fee, refund: quote.refund, source: "CANCEL", reason: "Khách hủy vé" });
    notify(booking.contact_email, "Đã hủy vé Nhà xe Quốc Khánh", `Vé ghế ${booking.seat_numbers} đã được hủy. Phí hủy ${vnd(quote.fee)}, số tiền được hoàn ${vnd(quote.refund)}.${quote.refund > 0 ? " Vào mục \"Vé của tôi\" để xem phiếu hoàn tiền, rồi mang đến quầy vé tại bến để nhận tiền mặt." : ""}`);
    res.json({ data: { booking, refund: quote.refund, fee: quote.fee } });
  })));

  // ---------------- Đổi chuyến ----------------
  app.get("/bookings/:id/exchange-check", route(async (req, res) => {
    const booking = await ownBooking(req);
    const trip = await getTrip(booking.trip_id);
    const reason = exchangeRefusal(booking, trip);
    res.json({ data: { allowed: !reason, reason, trip, seats: booking.seat_numbers.split(","), paid: Number(booking.total_amount), discount: Number(booking.discount_amount || 0) } });
  }));

  async function applyExchange(booking, ex) {
    const newTrip = await getTrip(ex.new_trip_id);
    const closed = tripClosed(newTrip);
    if (closed) throw fail(409, "TRIP_CLOSED", closed);
    const oldTripId = booking.trip_id;
    const oldSeats = booking.seat_numbers;
    const seats = ex.new_seats.split(",");
    // Cấp mã vé mới trước: vé đã soát thì dừng ở đây, chưa đổi gì
    const ticket = (await axios.post(`${TICKET_URL}/tickets/by-booking/${booking.id}/reissue`, { tripId: ex.new_trip_id, seatNumbers: seats }, { timeout: 5000 })).data.data;
    await sequelize.transaction(async (transaction) => {
      await booking.update({ trip_id: ex.new_trip_id, seat_numbers: ex.new_seats, total_amount: ex.new_total, exchange_count: (booking.exchange_count || 0) + 1, free_cancel: false }, { transaction });
      await Invoice.update({
        trip_id: ex.new_trip_id, departure_time: newTrip.departure_time, bus_type: newTrip.bus_type, bus_plate: newTrip.bus_plate,
        seats: seats.join(", "), unit_price: newTrip.price, amount: ex.new_total, ticket_code: ticket.qr_code
      }, { where: { booking_id: booking.id }, transaction });
      await ex.update({ status: "DONE" }, { transaction });
    });
    await releaseSeats(ex.new_trip_id, seats, ex.id);
    notify(booking.contact_email, "Đổi chuyến thành công", `Vé ghế ${oldSeats} (chuyến #${oldTripId}) đã đổi sang ${newTrip.origin} → ${newTrip.destination} lúc ${vnTime(newTrip.departure_time)}, ghế ${seatText(newTrip.bus_type, ex.new_seats)}. Mã vé MỚI: ${ticket.qr_code}. Mã cũ không còn hiệu lực.`,
      { html: `<p>Đổi chuyến thành công: ${newTrip.origin} → ${newTrip.destination}, ${vnTime(newTrip.departure_time)}, ghế ${seatText(newTrip.bus_type, ex.new_seats)}. Mã cũ không còn hiệu lực.</p>${ticketQrHtml(ticket.qr_code)}`, attachments: await qrAttachments(ticket.qr_code) });
    return ticket;
  }

  app.post("/bookings/:id/exchange", route((req, res) => withLock(`booking:${req.params.id}`, async () => {
    const booking = await ownBooking(req);
    const oldTrip = await getTrip(booking.trip_id);
    const refusal = exchangeRefusal(booking, oldTrip);
    if (refusal) throw fail(409, "EXCHANGE_NOT_ALLOWED", refusal);

    const tripId = Number(req.body?.tripId);
    const seats = req.body?.seatNumbers;
    const count = booking.seat_numbers.split(",").length;
    if (!tripId || !Array.isArray(seats) || seats.length !== count) throw fail(400, "INVALID_INPUT", `Vui lòng chọn chuyến mới và đúng ${count} ghế`);
    if (tripId === booking.trip_id) throw fail(400, "SAME_TRIP", "Vui lòng chọn một chuyến khác");
    const trip = await getTrip(tripId);
    if (trip.origin !== oldTrip.origin || trip.destination !== oldTrip.destination) throw fail(400, "DIFFERENT_ROUTE", "Chỉ được đổi sang chuyến cùng tuyến");
    if (String(trip.operator_id || "") !== String(oldTrip.operator_id || "")) throw fail(400, "DIFFERENT_OPERATOR", "Chỉ được đổi sang chuyến của cùng nhà xe");
    const closed = tripClosed(trip);
    if (closed) throw fail(409, "TRIP_CLOSED", closed);
    if (!seatsValid(trip, seats)) throw fail(400, "INVALID_SEAT", "Số ghế không hợp lệ");

    const paid = Number(booking.total_amount);
    const newTotal = Math.max(1000, Number(trip.price) * count - Number(booking.discount_amount || 0));
    const diff = newTotal - paid;

    await dropPendingExchanges({ booking_id: booking.id });
    const id = uuidv4();
    const locked = [];
    try {
      for (const s of seats) {
        if ((await redisClient.set(seatKey(tripId, s), id, { NX: true, EX: HOLD_TTL_SECONDS })) === null) throw fail(409, "SEAT_ALREADY_HELD", `Ghế ${s} đã được người khác giữ`);
        locked.push(s);
      }
      const sold = await getSoldSeats(tripId);
      const taken = seats.find((s) => sold.has(s));
      if (taken) throw fail(409, "SEAT_ALREADY_SOLD", `Ghế ${taken} đã được bán`);

      const ex = await Exchange.create({ id, booking_id: booking.id, new_trip_id: tripId, new_seats: seats.join(","), new_total: newTotal, diff, status: "PENDING", expires_at: new Date(Date.now() + HOLD_TTL_SECONDS * 1000) });
      if (diff > 0) return res.status(201).json({ data: { needPayment: true, exchange: ex } });

      const ticket = await applyExchange(booking, ex);
      if (diff < 0) await Refund.create({ booking_id: booking.id, user_id: booking.user_id, source: "EXCHANGE_DIFF", amount: -diff, fee: 0, status: "PENDING" });
      res.json({ data: { needPayment: false, exchange: ex, ticket, booking, refund: diff < 0 ? -diff : 0 } });
    } catch (err) {
      await releaseSeats(tripId, locked, id);
      throw err;
    }
  })));

  app.get("/bookings/exchanges/:exchangeId", route(async (req, res) => {
    const ex = await Exchange.findByPk(req.params.exchangeId);
    if (!ex) throw fail(404, "EXCHANGE_NOT_FOUND", "Không tìm thấy yêu cầu đổi chuyến");
    await ownBooking(req, ex.booking_id);
    res.json({ data: ex });
  }));

  // Chế độ mô phỏng (ADMIN tắt QR): khách tự xác nhận trả phần chênh lệch
  app.post("/bookings/exchanges/:exchangeId/confirm", route(async (req, res) => {
    const found = await Exchange.findByPk(req.params.exchangeId);
    if (!found) throw fail(404, "EXCHANGE_NOT_FOUND", "Không tìm thấy yêu cầu đổi chuyến");
    await withLock(`booking:${found.booking_id}`, async () => {
      const booking = await ownBooking(req, found.booking_id);
      const qr = await getQrSetting();
      if (!qr || qr.enabled) throw fail(403, "PAYMENT_BY_TRANSFER", "Phần chênh lệch thanh toán bằng chuyển khoản QR");
      await found.reload();
      if (found.status !== "PENDING" || new Date(found.expires_at) < new Date()) throw fail(410, "EXCHANGE_EXPIRED", "Yêu cầu đổi đã hết hạn");
      if (booking.status !== "CONFIRMED" || (booking.exchange_count || 0) >= 1) throw fail(409, "EXCHANGE_NOT_ALLOWED", "Vé này không còn đổi được");
      const ticket = await applyExchange(booking, found);
      res.json({ data: { booking, ticket } });
    });
  }));

  // Gọi từ webhook ngân hàng khi nội dung chuyển khoản khớp một yêu cầu đổi chuyến
  async function payExchange(prefix, amount, rec) {
    const ex = await Exchange.findOne({ where: { id: { [ctx.Op.like]: prefix + "%" } } });
    if (!ex) return false;
    rec.booking_id = ex.booking_id;
    await withLock(`booking:${ex.booking_id}`, async () => {
      await ex.reload();
      const booking = await Booking.findByPk(ex.booking_id);
      if (ex.status === "DONE") rec.status = "DUPLICATE_PAYMENT";
      else if (ex.status !== "PENDING" || new Date(ex.expires_at) < new Date() || booking.status !== "CONFIRMED") rec.status = "LATE_NEEDS_REFUND";
      else if (amount < Number(ex.diff)) rec.status = "AMOUNT_MISMATCH";
      else {
        try {
          await applyExchange(booking, ex);
          rec.status = "MATCHED";
        } catch (err) {
          console.error("[webhook] đổi chuyến lỗi sau khi nhận tiền:", err.message);
          await releaseSeats(ex.new_trip_id, ex.new_seats.split(","), ex.id);
          await ex.update({ status: "EXPIRED" });
          rec.status = "NEEDS_REFUND";
        }
      }
      await rec.save();
    });
    return true;
  }

  // ---------------- Nhà xe hủy / dời chuyến (Trip Service gọi nội bộ, Gateway không mở /internal) ----------------
  app.post("/internal/trips/:tripId/cancelled", route(async (req, res) => {
    const tripId = Number(req.params.tripId);
    const reason = req.body?.reason ? `Nhà xe hủy chuyến: ${req.body.reason}` : "Nhà xe hủy chuyến";
    await dropPendingExchanges({ new_trip_id: tripId });
    let affected = 0, failed = 0;
    for (const found of await Booking.findAll({ where: { trip_id: tripId, status: ["CONFIRMED", "PENDING_PAYMENT"] } })) {
      try {
        await withLock(`booking:${found.id}`, async () => {
          await found.reload();
          if (found.trip_id !== tripId) return;
          if (found.status === "PENDING_PAYMENT") {
            await releaseSeats(tripId, found.seat_numbers.split(","), found.id);
            await found.update({ status: "CANCELLED", cancelled_at: new Date(), cancel_reason: reason });
          } else if (found.status === "CONFIRMED") {
            await cancelConfirmed(found, { fee: 0, refund: Number(found.total_amount), source: "TRIP_CANCEL", reason });
          } else return;
          affected++;
          notify(found.contact_email, "Chuyến xe của bạn đã bị hủy", `${reason}. Vé ghế ${found.seat_numbers} được hoàn 100%. Vui lòng vào mục "Vé của tôi" xem phiếu hoàn tiền và mang đến quầy vé tại bến để nhận tiền.`);
        });
      } catch (err) {
        console.error("[trip-cancel]", found.id, err.message);
        failed++;
      }
    }
    if (failed) throw fail(500, "PARTIAL", `${failed} đơn chưa xử lý được`);
    res.json({ data: { affected } });
  }));

  app.post("/internal/trips/:tripId/rescheduled", route(async (req, res) => {
    const trip = await getTrip(req.params.tripId);
    const list = await Booking.findAll({ where: { trip_id: trip.id, status: "CONFIRMED" } });
    for (const b of list) {
      await b.update({ free_cancel: true });
      await Invoice.update({ departure_time: trip.departure_time }, { where: { booking_id: b.id } });
      notify(b.contact_email, "Chuyến xe của bạn đổi giờ khởi hành", `Chuyến ${trip.origin} → ${trip.destination} dời sang ${vnTime(trip.departure_time)}. Ghế ${b.seat_numbers} được giữ nguyên. Nếu không đi được, bạn hủy vé miễn phí trong mục "Vé của tôi".`);
    }
    res.json({ data: { affected: list.length } });
  }));

  return { payExchange };
};
