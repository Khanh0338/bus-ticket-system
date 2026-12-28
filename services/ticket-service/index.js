const express = require("express");
const { Sequelize, DataTypes, Op } = require("sequelize");
const { v4: uuidv4 } = require("uuid");

const app = express();
app.use(express.json());

const sequelize = new Sequelize(process.env.DB_NAME, process.env.DB_USER, process.env.DB_PASS, {
  host: process.env.DB_HOST,
  dialect: "mysql",
  logging: false,
  dialectOptions: { charset: "utf8mb4" },
  define: { charset: "utf8mb4", collate: "utf8mb4_unicode_ci" }
});

const Ticket = sequelize.define("Ticket", {
  booking_id: DataTypes.STRING,
  trip_id: DataTypes.INTEGER,
  seat_numbers: DataTypes.STRING, // lưu dạng CSV: "A1,A2"
  user_id: DataTypes.STRING,
  qr_code: DataTypes.STRING,
  status: { type: DataTypes.STRING, allowNull: false, defaultValue: "VALID" }, // VALID | USED | NO_SHOW | CANCELLED
  used_at: DataTypes.DATE,
  checked_by: DataTypes.STRING
}, { tableName: "tickets", timestamps: true });

function errorResponse(res, status, code, message) {
  return res.status(status).json({ error: { code, message } });
}

// POST /tickets/issue (gọi nội bộ bởi Booking Service sau khi thanh toán thành công)
app.post("/tickets/issue", async (req, res) => {
  const { bookingId, tripId, seatNumbers, userId } = req.body;
  if (!bookingId || !tripId || !seatNumbers) {
    return errorResponse(res, 400, "INVALID_INPUT", "Thiếu dữ liệu để xuất vé");
  }
  const qr_code = "QR-" + uuidv4();
  const ticket = await Ticket.create({
    booking_id: bookingId,
    trip_id: tripId,
    seat_numbers: Array.isArray(seatNumbers) ? seatNumbers.join(",") : seatNumbers,
    user_id: userId,
    qr_code
  });
  res.status(201).json({ data: ticket });
});

// GET /tickets/lookup?code=QR-xxx  (tra cứu công khai bằng mã vé, giống chức năng "Tra cứu vé" của các hãng xe)
// Đặt TRƯỚC /tickets/:id để tránh Express hiểu nhầm "lookup" là một giá trị :id
app.get("/tickets/lookup", async (req, res) => {
  const { code } = req.query;
  if (!code) return errorResponse(res, 400, "INVALID_INPUT", "Vui lòng nhập mã vé");
  const ticket = await Ticket.findOne({ where: { qr_code: code } });
  if (!ticket) return errorResponse(res, 404, "TICKET_NOT_FOUND", "Không tìm thấy vé với mã này, vui lòng kiểm tra lại");
  res.json({ data: ticket });
});

// Nhân viên chỉ được thao tác vé thuộc nhà xe của mình
async function loadForStaff(req, res) {
  const ticket = await Ticket.findOne({ where: { qr_code: req.params.code } });
  if (!ticket) return void errorResponse(res, 404, "TICKET_NOT_FOUND", "Không tìm thấy vé với mã này");
  const allowed = req.headers["x-allowed-trips"];
  if (allowed && !allowed.split(",").includes(String(ticket.trip_id))) return void errorResponse(res, 403, "NOT_YOUR_TRIP", "Vé này không thuộc chuyến bạn được phân công");
  try {
    const r = await fetch(`${process.env.TRIP_SERVICE_URL}/trips/${ticket.trip_id}`, { signal: AbortSignal.timeout(5000) });
    if (!r.ok) throw new Error("trip " + r.status);
    const trip = (await r.json()).data;
    const operatorId = req.headers["x-operator-id"];
    if (!operatorId || String(trip.operator_id) !== String(operatorId)) {
      return void errorResponse(res, 403, "OTHER_OPERATOR", "Vé này không thuộc nhà xe của bạn");
    }
    if (trip.status === "CANCELLED") return void errorResponse(res, 409, "TRIP_CANCELLED", "Chuyến này đã bị hủy");
  } catch (err) {
    return void errorResponse(res, 503, "TRIP_CHECK_FAILED", "Chưa kiểm tra được chuyến xe, vui lòng thử lại");
  }
  return ticket;
}

// Đổi trạng thái có điều kiện: hai máy soát cùng lúc, hoặc khách đang hủy vé, thì chỉ một bên thành công
async function transition(ticket, from, values) {
  const [n] = await Ticket.update(values, { where: { id: ticket.id, qr_code: ticket.qr_code, status: { [Op.in]: from } } });
  await ticket.reload();
  return n === 1;
}
function stateError(res, ticket) {
  if (ticket.status === "USED") return errorResponse(res, 409, "TICKET_ALREADY_USED", "Vé đã được sử dụng lúc " + new Date(ticket.used_at).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }));
  if (ticket.status === "CANCELLED") return errorResponse(res, 409, "TICKET_CANCELLED", "Vé đã bị hủy, không được lên xe");
  return errorResponse(res, 409, "INVALID_TICKET_STATE", "Vé đang ở trạng thái " + ticket.status);
}

// POST /tickets/:code/check-in - soát vé lên xe (STAFF). Khách bị đánh vắng mà đến kịp vẫn soát được.
app.post("/tickets/:code/check-in", async (req, res) => {
  const ticket = await loadForStaff(req, res);
  if (!ticket) return;
  const ok = await transition(ticket, ["VALID", "NO_SHOW"], { status: "USED", used_at: new Date(), checked_by: req.headers["x-user-id"] || null });
  if (!ok) return stateError(res, ticket);
  res.json({ data: ticket });
});

app.post("/tickets/:code/no-show", async (req, res) => {
  const ticket = await loadForStaff(req, res);
  if (!ticket) return;
  if (!(await transition(ticket, ["VALID"], { status: "NO_SHOW", checked_by: req.headers["x-user-id"] || null }))) return stateError(res, ticket);
  res.json({ data: ticket });
});

app.post("/tickets/:code/undo-no-show", async (req, res) => {
  const ticket = await loadForStaff(req, res);
  if (!ticket) return;
  if (!(await transition(ticket, ["NO_SHOW"], { status: "VALID", checked_by: null }))) return stateError(res, ticket);
  res.json({ data: ticket });
});

// NỘI BỘ: hủy vé (khách hủy đơn / nhà xe hủy chuyến). Vé đã lên xe thì không hủy được.
app.post("/tickets/by-booking/:bookingId/void", async (req, res) => {
  const where = { booking_id: req.params.bookingId };
  await Ticket.update({ status: "CANCELLED" }, { where: { ...where, status: { [Op.in]: ["VALID", "NO_SHOW"] } } });
  if (await Ticket.findOne({ where: { ...where, status: "USED" } })) return errorResponse(res, 409, "TICKET_ALREADY_USED", "Vé đã được soát, không thể hủy hoặc đổi");
  res.json({ data: { ok: true } });
});

// NỘI BỘ: đổi chuyến - cùng một vé nhưng cấp MÃ MỚI, mã cũ hết hiệu lực
app.post("/tickets/by-booking/:bookingId/reissue", async (req, res) => {
  const { tripId, seatNumbers } = req.body || {};
  const ticket = await Ticket.findOne({ where: { booking_id: req.params.bookingId } });
  if (!ticket) return errorResponse(res, 404, "TICKET_NOT_FOUND", "Không tìm thấy vé cho đơn này");
  const values = { trip_id: tripId, seat_numbers: seatNumbers.join(","), qr_code: "QR-" + uuidv4() };
  const [n] = await Ticket.update(values, { where: { id: ticket.id, status: "VALID" } });
  if (!n) return errorResponse(res, 409, "TICKET_ALREADY_USED", "Vé đã được soát hoặc đã hủy, không thể đổi");
  await ticket.reload();
  res.json({ data: ticket });
});

// GET /tickets/by-trip/:tripId - NỘI BỘ (Booking Service gọi để biết khách nào đã lên xe). Gateway không mở route này.
app.get("/tickets/by-trip/:tripId", async (req, res) => {
  const list = await Ticket.findAll({ where: { trip_id: req.params.tripId } });
  res.json({ data: list.map((t) => ({ bookingId: t.booking_id, code: t.qr_code, status: t.status, usedAt: t.used_at })) });
});

app.get("/tickets/:id", async (req, res) => {
  const ticket = await Ticket.findByPk(req.params.id);
  if (!ticket) return errorResponse(res, 404, "TICKET_NOT_FOUND", "Không tìm thấy vé");
  res.json({ data: ticket });
});

app.get("/tickets/by-booking/:bookingId", async (req, res) => {
  const ticket = await Ticket.findOne({ where: { booking_id: req.params.bookingId } });
  if (!ticket) return errorResponse(res, 404, "TICKET_NOT_FOUND", "Không tìm thấy vé cho đơn này");
  const userId = req.headers["x-user-id"];
  if (userId && String(ticket.user_id) !== String(userId)) return errorResponse(res, 403, "FORBIDDEN", "Bạn không có quyền xem vé này");
  res.json({ data: ticket });
});

const PORT = process.env.PORT || 4004;

// Thử kết nối MySQL với cơ chế retry (đề phòng MySQL container chưa sẵn sàng
// hoàn toàn dù healthcheck đã báo "healthy" - tăng độ ổn định khi khởi động
// đồng thời nhiều container trên môi trường Docker Desktop / Windows).
async function startWithRetry(retries = 15, delayMs = 3000) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      await sequelize.authenticate();
      await sequelize.sync();
      app.listen(PORT, () => console.log("Ticket Service running on port " + PORT));
      return;
    } catch (err) {
      console.log(`[startup] Chưa kết nối được MySQL (lần ${attempt}/${retries}): ${err.message}`);
      if (attempt === retries) throw err;
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
}

startWithRetry();
