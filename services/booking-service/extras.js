// Mã giảm giá, đánh giá chuyến đi, tỉ lệ lấp đầy, đối soát hoàn tiền.
module.exports = (ctx) => {
  const { app, sequelize, axios, Op, errorResponse, Booking, BankTransaction, Invoice, Refund, Coupon, Review, getTrip, tripsOfOperator, TICKET_URL, USER_URL, notify, vnd } = ctx;

  const fail = (status, code, message) => Object.assign(new Error(message), { status, code });
  const route = (fn) => async (req, res) => {
    try {
      await fn(req, res);
    } catch (err) {
      if (err.status && !err.isAxiosError) return errorResponse(res, err.status, err.code, err.message);
      console.error(err);
      errorResponse(res, 500, "INTERNAL_ERROR", "Có lỗi xảy ra, vui lòng thử lại");
    }
  };
  const requireRole = (req, role) => {
    if (req.headers["x-user-role"] !== role) throw fail(403, "FORBIDDEN", "Bạn không có quyền thực hiện thao tác này");
  };

  // ---------------- Mã giảm giá ----------------
  const normalizeCode = (c) => String(c || "").trim().toUpperCase().slice(0, 20);
  // Lượt đã dùng = đơn đã thanh toán + đơn đang giữ ghế còn hạn (đơn hủy/hết hạn trả lại lượt)
  // Chỉ tính đơn đặt từ lúc mã được tạo: xóa mã rồi tạo lại cùng tên thì đếm lại từ đầu
  const usedCount = (c) => Booking.count({
    where: { coupon_code: c.code, createdAt: { [Op.gte]: c.createdAt }, [Op.or]: [{ status: "CONFIRMED" }, { status: "PENDING_PAYMENT", expires_at: { [Op.gt]: new Date() } }] }
  });

  async function checkCoupon(code, trip, subtotal) {
    const c = await Coupon.findOne({ where: { code } });
    if (!c || !c.active || String(c.operator_id) !== String(trip.operator_id)) throw fail(400, "INVALID_COUPON", "Mã giảm giá không áp dụng cho chuyến này");
    if (c.expires_at && new Date(c.expires_at) < new Date()) throw fail(400, "COUPON_EXPIRED", "Mã giảm giá đã hết hạn");
    if (c.max_uses && (await usedCount(c)) >= c.max_uses) throw fail(400, "COUPON_USED_UP", "Mã giảm giá đã hết lượt");
    const raw = c.type === "PERCENT" ? Math.round((subtotal * Number(c.value)) / 100) : Number(c.value);
    return { discount: Math.max(0, Math.min(raw, subtotal - 1000)) }; // luôn còn ít nhất 1.000đ để chuyển khoản
  }

  app.post("/bookings/coupon-check", route(async (req, res) => {
    const trip = await getTrip(Number(req.body?.tripId));
    const count = Math.max(1, Math.min(6, Number(req.body?.seatCount) || 1));
    res.json({ data: await checkCoupon(normalizeCode(req.body?.code), trip, Number(trip.price) * count) });
  }));

  app.get("/operator/coupons", route(async (req, res) => {
    requireRole(req, "ADMIN");
    const list = await Coupon.findAll({ where: { operator_id: req.headers["x-operator-id"] }, order: [["id", "DESC"]] });
    res.json({ data: await Promise.all(list.map(async (c) => ({ ...c.toJSON(), used: await usedCount(c) }))) });
  }));

  app.post("/operator/coupons", route(async (req, res) => {
    requireRole(req, "ADMIN");
    const { type, value, maxUses, expiresAt } = req.body || {};
    const code = normalizeCode(req.body?.code);
    if (!/^[A-Z0-9]{3,20}$/.test(code)) throw fail(400, "INVALID_INPUT", "Mã gồm 3-20 chữ cái không dấu hoặc số");
    if (!["PERCENT", "AMOUNT"].includes(type)) throw fail(400, "INVALID_INPUT", "Loại giảm giá không hợp lệ");
    if (!(Number(value) > 0) || (type === "PERCENT" && Number(value) > 90)) throw fail(400, "INVALID_INPUT", "Mức giảm phải lớn hơn 0 (phần trăm tối đa 90)");
    if (maxUses && !(Number.isInteger(Number(maxUses)) && Number(maxUses) > 0)) throw fail(400, "INVALID_INPUT", "Số lượt phải là số nguyên dương");
    if (expiresAt && !(new Date(expiresAt) > new Date())) throw fail(400, "INVALID_INPUT", "Hạn dùng phải ở tương lai");
    if (await Coupon.findOne({ where: { code } })) throw fail(409, "CODE_TAKEN", "Mã này đã tồn tại");
    res.status(201).json({ data: await Coupon.create({ code, operator_id: req.headers["x-operator-id"], type, value, max_uses: maxUses || null, expires_at: expiresAt || null, active: true }) });
  }));

  async function ownCoupon(req) {
    requireRole(req, "ADMIN");
    const c = await Coupon.findOne({ where: { id: req.params.id, operator_id: req.headers["x-operator-id"] } });
    if (!c) throw fail(404, "NOT_FOUND", "Không tìm thấy mã");
    return c;
  }

  // Sửa mức giảm, số lượt, hạn dùng, bật/tắt. Trường nào không gửi thì giữ nguyên. Tên mã không đổi được
  app.patch("/operator/coupons/:id", route(async (req, res) => {
    const c = await ownCoupon(req);
    const body = req.body || {};
    const change = {};
    if (body.active !== undefined) change.active = body.active === true;
    if (body.type !== undefined || body.value !== undefined) {
      const type = body.type ?? c.type;
      const value = Number(body.value ?? c.value);
      if (!["PERCENT", "AMOUNT"].includes(type)) throw fail(400, "INVALID_INPUT", "Loại giảm giá không hợp lệ");
      if (!(value > 0) || (type === "PERCENT" && value > 90)) throw fail(400, "INVALID_INPUT", "Mức giảm phải lớn hơn 0 (phần trăm tối đa 90)");
      Object.assign(change, { type, value });
    }
    if (body.maxUses !== undefined) {
      if (body.maxUses !== null && !(Number.isInteger(Number(body.maxUses)) && Number(body.maxUses) > 0)) throw fail(400, "INVALID_INPUT", "Số lượt phải là số nguyên dương");
      change.max_uses = body.maxUses === null ? null : Number(body.maxUses);
    }
    if (body.expiresAt !== undefined) {
      const next = body.expiresAt ? new Date(body.expiresAt) : null;
      const unchanged = next && c.expires_at && next.getTime() === new Date(c.expires_at).getTime();
      if (next && !unchanged && !(next > new Date())) throw fail(400, "INVALID_INPUT", "Hạn dùng phải ở tương lai");
      change.expires_at = next;
    }
    await c.update(change);
    res.json({ data: c });
  }));

  // Xóa hẳn mã. Đơn đã đặt vẫn giữ tên mã và số tiền đã giảm
  app.delete("/operator/coupons/:id", route(async (req, res) => {
    const c = await ownCoupon(req);
    await c.destroy();
    res.json({ data: { id: c.id } });
  }));

  // ---------------- Tỉ lệ lấp đầy ----------------
  app.get("/operator/occupancy", route(async (req, res) => {
    requireRole(req, "ADMIN");
    const trips = await tripsOfOperator(req.headers["x-operator-id"]);
    const sold = {};
    for (const b of await Booking.findAll({ where: { trip_id: trips.map((t) => t.id), status: "CONFIRMED" } })) {
      sold[b.trip_id] = (sold[b.trip_id] || 0) + b.seat_numbers.split(",").length;
    }
    res.json({ data: trips.map((t) => ({ tripId: t.id, sold: sold[t.id] || 0, total: t.total_seats, status: t.status })) });
  }));

  // ---------------- Đánh giá: chỉ vé đã soát lên xe ----------------
  app.post("/bookings/:id/review", route(async (req, res) => {
    const booking = await Booking.findByPk(req.params.id);
    if (!booking || String(booking.user_id) !== String(req.headers["x-user-id"])) throw fail(404, "BOOKING_NOT_FOUND", "Không tìm thấy đơn đặt vé");
    const stars = Number(req.body?.stars);
    if (!Number.isInteger(stars) || stars < 1 || stars > 5) throw fail(400, "INVALID_INPUT", "Vui lòng chọn từ 1 đến 5 sao");
    let ticket = null;
    try { ticket = (await axios.get(`${TICKET_URL}/tickets/by-booking/${booking.id}`, { timeout: 5000 })).data.data; } catch (e) { /* chưa có vé */ }
    if (!ticket || ticket.status !== "USED") throw fail(403, "NOT_BOARDED", "Chỉ đánh giá được sau khi vé đã soát lên xe");
    if (await Review.findOne({ where: { booking_id: booking.id } })) throw fail(409, "ALREADY_REVIEWED", "Bạn đã đánh giá chuyến này");
    const trip = await getTrip(booking.trip_id);
    const review = await Review.create({
      booking_id: booking.id, user_id: booking.user_id, operator_id: trip.operator_id, trip_id: trip.id, route: `${trip.origin} → ${trip.destination}`,
      customer_name: booking.contact_name, stars, comment: String(req.body?.comment || "").trim().slice(0, 500) || null
    });
    res.status(201).json({ data: review });
  }));

  // Công khai (nằm dưới /bookings/trips): chỉ số sao, nhận xét và tên đã che
  app.get("/bookings/trips/ratings", route(async (req, res) => {
    const rows = await Review.findAll({ attributes: ["operator_id", "route", "stars"] });
    const map = new Map();
    for (const r of rows) {
      const key = `${r.operator_id}|${r.route}`;
      const g = map.get(key) || { operatorId: r.operator_id, route: r.route, sum: 0, count: 0 };
      g.sum += r.stars; g.count += 1; map.set(key, g);
    }
    res.json({ data: [...map.values()].map(({ sum, ...g }) => ({ ...g, average: Math.round((sum / g.count) * 10) / 10 })) });
  }));
  const mask = (name) => String(name || "Khách").trim().split(/\s+/).map((w, i, a) => (i === a.length - 1 ? w : w[0] + ".")).join(" ");
  app.get("/bookings/trips/:tripId/reviews", route(async (req, res) => {
    const trip = await getTrip(req.params.tripId);
    const list = await Review.findAll({ where: { operator_id: trip.operator_id ?? null, route: `${trip.origin} → ${trip.destination}` }, order: [["createdAt", "DESC"]], limit: 20 });
    res.json({ data: list.map((r) => ({ name: mask(r.customer_name), stars: r.stars, comment: r.comment, createdAt: r.createdAt })) });
  }));

  // ---------------- Nhật ký, hoàn tiền bằng phiếu, đối soát ----------------
  async function writeAudit(req, action, target, detail) {
    try {
      await axios.post(`${USER_URL}/internal/audit`, { actorId: req.headers["x-user-id"], action, target, detail }, { timeout: 5000 });
    } catch (err) {
      throw fail(503, "AUDIT_UNAVAILABLE", "Chưa ghi được nhật ký thao tác nên chưa thực hiện, vui lòng thử lại");
    }
  }

  const slipCode = (r) => `PH${r.id}-${r.booking_id.slice(0, 6).toUpperCase()}`;
  const withCustomer = async (list) => {
    const bookings = await Booking.findAll({ where: { id: list.map((r) => r.booking_id) } });
    return list.map((r) => {
      const b = bookings.find((x) => x.id === r.booking_id);
      return { ...r.toJSON(), code: slipCode(r), customer: b?.contact_name, phone: b?.contact_phone, seats: b?.seat_numbers };
    });
  };

  // ---------------- Trả tiền hoàn tại quầy (Gateway chỉ cho nhân viên soát / bán vé) ----------------
  app.get("/counter/refunds", route(async (req, res) => {
    const pending = await Refund.findAll({ where: { status: "PENDING" }, order: [["id", "DESC"]], limit: 300 });
    const today = new Date(`${new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10)}T00:00:00+07:00`);
    const paid = await Refund.findAll({ where: { status: "APPROVED", processed_by: String(req.headers["x-user-id"]), processed_at: { [Op.gte]: today } }, order: [["processed_at", "DESC"]] });
    res.json({ data: { pending: await withCustomer(pending), paid: await withCustomer(paid), paidTotal: paid.reduce((n, r) => n + Number(r.amount), 0) } });
  }));

  app.post("/counter/refunds/:id/pay", route(async (req, res) => {
    const refund = await Refund.findByPk(req.params.id);
    if (!refund || refund.status !== "PENDING") throw fail(409, "REFUND_CLOSED", "Phiếu này đã được trả hoặc đã đóng");
    await writeAudit(req, "PAY_REFUND", `Phiếu ${slipCode(refund)}`, `Trả tiền mặt tại quầy ${vnd(refund.amount)}`);
    const [n] = await Refund.update({ status: "APPROVED", note: "Trả tiền mặt tại quầy", processed_by: String(req.headers["x-user-id"]), processed_at: new Date() }, { where: { id: refund.id, status: "PENDING" } });
    if (!n) throw fail(409, "REFUND_CLOSED", "Phiếu này đã được trả hoặc đã đóng");
    res.json({ data: { code: slipCode(refund) } });
  }));

  // Quản lý chỉ xem: ai hủy vé, phiếu nào đã trả, và tổng tiền đã trả theo ngày (giờ Việt Nam)
  const vnDate = (d) => new Date(new Date(d).getTime() + 7 * 3600000).toISOString().slice(0, 10);
  const sum = (list) => ({ count: list.length, total: list.reduce((n, r) => n + Number(r.amount), 0) });
  const staffName = async (id) => {
    try { return (await axios.get(`${USER_URL}/internal/users/${id}/status`, { timeout: 5000 })).data.data.fullName; } catch { return null; }
  };

  app.get("/admin/finance/refunds", route(async (req, res) => {
    requireRole(req, "ADMIN");
    const list = await Refund.findAll({ order: [["id", "DESC"]], limit: 300 });
    const names = new Map();
    for (const id of new Set(list.map((r) => r.processed_by).filter(Boolean))) names.set(id, await staffName(id));
    const paid = await Refund.findAll({ where: { status: "APPROVED" }, attributes: ["amount", "processed_at"] });
    const ago = (n) => vnDate(Date.now() - n * 86400000);
    const where = (test) => sum(paid.filter((r) => r.processed_at && test(vnDate(r.processed_at))));
    const days = [...new Set(paid.filter((r) => r.processed_at).map((r) => vnDate(r.processed_at)))].sort().reverse().slice(0, 31);
    res.json({ data: {
      list: (await withCustomer(list)).map((r) => ({ ...r, paidBy: names.get(r.processed_by) || null, paidDate: r.status === "APPROVED" && r.processed_at ? vnDate(r.processed_at) : null })),
      stats: {
        today: where((d) => d === ago(0)),
        yesterday: where((d) => d === ago(1)),
        week: where((d) => d >= ago(6)),
        month: where((d) => d.slice(0, 7) === ago(0).slice(0, 7)),
        pending: sum(await Refund.findAll({ where: { status: "PENDING" }, attributes: ["amount"] })),
        days: days.map((date) => ({ date, ...where((d) => d === date) }))
      }
    } });
  }));

  const NEEDS_ACTION = ["UNMATCHED", "AMOUNT_MISMATCH", "LATE_NEEDS_REFUND", "DUPLICATE_PAYMENT", "NEEDS_REFUND"];
  app.get("/admin/finance/transactions", route(async (req, res) => {
    requireRole(req, "ADMIN");
    res.json({ data: await BankTransaction.findAll({ where: { status: NEEDS_ACTION }, order: [["id", "DESC"]], limit: 300 }) });
  }));

  app.post("/admin/finance/transactions/:id/resolve", route(async (req, res) => {
    requireRole(req, "ADMIN");
    const note = String(req.body?.note || "").trim().slice(0, 250);
    if (!note) throw fail(400, "NOTE_REQUIRED", "Vui lòng ghi cách đã xử lý (VD: đã hoàn khoản, mã giao dịch)");
    const tx = await BankTransaction.findByPk(req.params.id);
    if (!tx || !NEEDS_ACTION.includes(tx.status) || tx.resolved_at) throw fail(409, "ALREADY_RESOLVED", "Giao dịch đã được xử lý");
    await writeAudit(req, "RESOLVE_TRANSACTION", `Giao dịch #${tx.id}`, `${tx.status} ${vnd(tx.amount)}. ${note}`);
    await tx.update({ resolved_at: new Date(), resolved_by: req.headers["x-user-id"], resolution_note: note });
    res.json({ data: tx });
  }));

  return { checkCoupon, normalizeCode };
};
