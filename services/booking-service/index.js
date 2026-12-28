const express = require("express");
const { seatText, ticketQrHtml, qrAttachments } = require("./ticket-mail");
const { Sequelize, DataTypes, Op } = require("sequelize");
const { createClient } = require("redis");
const axios = require("axios");
const { v4: uuidv4 } = require("uuid");
const crypto = require("crypto");

const app = express();
app.use(express.json());

const sequelize = new Sequelize(process.env.DB_NAME, process.env.DB_USER, process.env.DB_PASS, {
  host: process.env.DB_HOST,
  dialect: "mysql",
  logging: false,
  dialectOptions: { charset: "utf8mb4" },
  define: { charset: "utf8mb4", collate: "utf8mb4_unicode_ci" }
});

const Booking = sequelize.define("Booking", {
  id: { type: DataTypes.STRING, primaryKey: true },
  trip_id: DataTypes.INTEGER,
  seat_numbers: DataTypes.STRING, // CSV
  user_id: DataTypes.STRING,
  contact_name: DataTypes.STRING,
  contact_phone: DataTypes.STRING,
  contact_email: DataTypes.STRING,
  pickup_point: DataTypes.STRING(160),  // điểm đón khách chọn khi đặt (tùy chọn)
  dropoff_point: DataTypes.STRING(160), // điểm trả
  total_amount: DataTypes.DECIMAL(10, 2),
  status: DataTypes.STRING, // PENDING_PAYMENT | CONFIRMED | CANCELLED | EXPIRED
  expires_at: DataTypes.DATE,
  coupon_code: DataTypes.STRING(20),
  discount_amount: DataTypes.DECIMAL(10, 2),
  exchange_count: DataTypes.INTEGER,   // đã đổi chuyến mấy lần (tối đa 1)
  free_cancel: DataTypes.BOOLEAN,      // nhà xe dời giờ: khách được hủy/đổi miễn phí
  cancelled_at: DataTypes.DATE,
  cancel_reason: DataTypes.STRING,
  channel: DataTypes.STRING(10),       // ONLINE (mặc định, null) | COUNTER
  sold_by: DataTypes.STRING            // nhân viên bán tại quầy
}, { tableName: "bookings", timestamps: true });

// Giao dịch ngân hàng nhận được qua webhook (dùng để chống xử lý trùng và đối soát)
const BankTransaction = sequelize.define("BankTransaction", {
  tx_key: { type: DataTypes.STRING, unique: true },
  booking_id: DataTypes.STRING,
  amount: DataTypes.DECIMAL(12, 2),
  content: DataTypes.STRING,
  reference: DataTypes.STRING,
  // PROCESSING | MATCHED | UNMATCHED | AMOUNT_MISMATCH | LATE_NEEDS_REFUND | DUPLICATE_PAYMENT | NEEDS_REFUND
  status: DataTypes.STRING,
  resolved_at: DataTypes.DATE,        // admin đã xử lý tay (đối soát)
  resolved_by: DataTypes.STRING,
  resolution_note: DataTypes.STRING
}, { tableName: "bank_transactions", timestamps: true });

// Hóa đơn: mỗi đơn thanh toán thành công có đúng 1 hóa đơn (booking_id unique). Lưu "ảnh chụp" thông tin chuyến tại thời điểm xuất.
const Invoice = sequelize.define("Invoice", {
  invoice_no: { type: DataTypes.STRING, unique: true },
  channel: DataTypes.STRING(10),
  sold_by: DataTypes.STRING,
  booking_id: { type: DataTypes.STRING, unique: true },
  customer_name: DataTypes.STRING,
  customer_phone: DataTypes.STRING,
  customer_email: DataTypes.STRING,
  trip_id: DataTypes.INTEGER,
  route: DataTypes.STRING,
  departure_time: DataTypes.DATE,
  bus_type: DataTypes.STRING,
  bus_plate: DataTypes.STRING,
  seats: DataTypes.STRING,
  seat_count: DataTypes.INTEGER,
  unit_price: DataTypes.DECIMAL(12, 2),
  amount: DataTypes.DECIMAL(12, 2),
  payment_method: DataTypes.STRING,
  transaction_ref: DataTypes.STRING,
  ticket_code: DataTypes.STRING,
  issued_at: DataTypes.DATE,
  emailed_at: DataTypes.DATE,
  status: DataTypes.STRING,             // null/ACTIVE | CANCELLED
  refunded_amount: DataTypes.DECIMAL(12, 2)
}, { tableName: "invoices", timestamps: true });

// Phiếu hoàn tiền: khách mang đến quầy vé nhận tiền mặt, nhân viên đánh dấu đã trả
const Refund = sequelize.define("Refund", {
  booking_id: DataTypes.STRING,
  user_id: DataTypes.STRING,
  source: DataTypes.STRING,   // CANCEL | TRIP_CANCEL | EXCHANGE_DIFF
  amount: DataTypes.DECIMAL(12, 2),
  fee: DataTypes.DECIMAL(12, 2),
  bank_name: DataTypes.STRING,
  account_no: DataTypes.STRING(20),
  account_name: DataTypes.STRING,
  status: DataTypes.STRING,   // PENDING | APPROVED | REJECTED
  note: DataTypes.STRING,
  processed_by: DataTypes.STRING,
  processed_at: DataTypes.DATE
}, { tableName: "refunds", timestamps: true });

// Yêu cầu đổi chuyến đang chờ trả thêm tiền chênh lệch
const Exchange = sequelize.define("Exchange", {
  id: { type: DataTypes.STRING, primaryKey: true },
  booking_id: DataTypes.STRING,
  new_trip_id: DataTypes.INTEGER,
  new_seats: DataTypes.STRING,
  new_total: DataTypes.DECIMAL(12, 2),
  diff: DataTypes.DECIMAL(12, 2),
  status: DataTypes.STRING,   // PENDING | DONE | EXPIRED
  expires_at: DataTypes.DATE
}, { tableName: "exchanges", timestamps: true });

const Coupon = sequelize.define("Coupon", {
  code: { type: DataTypes.STRING(20), unique: true },
  operator_id: DataTypes.INTEGER,
  type: DataTypes.STRING(10),  // PERCENT | AMOUNT
  value: DataTypes.DECIMAL(10, 2),
  max_uses: DataTypes.INTEGER,
  expires_at: DataTypes.DATE,
  active: DataTypes.BOOLEAN
}, { tableName: "coupons", timestamps: true });

const Review = sequelize.define("Review", {
  booking_id: { type: DataTypes.STRING, unique: true },
  user_id: DataTypes.STRING,
  operator_id: DataTypes.INTEGER,
  trip_id: DataTypes.INTEGER,
  route: DataTypes.STRING,
  customer_name: DataTypes.STRING,
  stars: DataTypes.INTEGER,
  comment: DataTypes.STRING(500)
}, { tableName: "reviews", timestamps: true });

const redisClient = createClient({ url: `redis://${process.env.REDIS_HOST}:6379` });
redisClient.on("error", (err) => console.error("Redis error:", err));

const HOLD_TTL_SECONDS = 300; // 5 phút
const TRIP_URL = process.env.TRIP_SERVICE_URL;
const PAYMENT_URL = process.env.PAYMENT_SERVICE_URL;
const TICKET_URL = process.env.TICKET_SERVICE_URL;
const USER_URL = process.env.USER_SERVICE_URL;
const NOTIFICATION_URL = process.env.NOTIFICATION_SERVICE_URL;
const BANK_WEBHOOK_KEY = process.env.BANK_WEBHOOK_KEY;

function errorResponse(res, status, code, message) {
  return res.status(status).json({ error: { code, message } });
}

// Cấu hình QR hiện tại từ Payment Service. Lỗi mạng thì coi như QR đang BẬT (an toàn: không cho tự xác nhận).
async function getQrSetting() {
  try {
    return (await axios.get(`${PAYMENT_URL}/settings/qr`)).data.data;
  } catch (err) {
    return null;
  }
}

function safeEqual(a, b) {
  const A = Buffer.from(String(a)), B = Buffer.from(String(b));
  return A.length === B.length && crypto.timingSafeEqual(A, B);
}

function seatKey(tripId, seat) {
  return `hold:trip:${tripId}:seat:${seat}`;
}


// Khóa ngắn để hai thao tác trên cùng một đơn (thanh toán, hủy, đổi) không chạy chồng nhau
async function withLock(name, fn) {
  const key = `lock:${name}`;
  const token = uuidv4();
  if ((await redisClient.set(key, token, { NX: true, EX: 60 })) === null) {
    const err = new Error("Đang xử lý một thao tác khác, vui lòng thử lại");
    err.status = 409; err.code = "BUSY";
    throw err;
  }
  try {
    return await fn();
  } finally {
    if ((await redisClient.get(key)) === token) await redisClient.del(key);
  }
}

// Chỉ nhả khóa ghế nếu đúng là của đơn/yêu cầu này
async function releaseSeats(tripId, seats, owner) {
  for (const s of seats) {
    if ((await redisClient.get(seatKey(tripId, s))) === owner) await redisClient.del(seatKey(tripId, s));
  }
}

const getTrip = async (id) => (await axios.get(`${TRIP_URL}/trips/${id}`, { timeout: 5000 })).data.data;
const tripsOfOperator = async (operatorId) => (operatorId ? (await axios.get(`${TRIP_URL}/trips/by-operator/${operatorId}`, { timeout: 5000 })).data.data : []);

// Trả lỗi nếu chuyến không còn bán được
function tripClosed(trip) {
  if (trip.status === "CANCELLED") return "Chuyến này đã bị hủy";
  if (trip.departure_time && new Date(trip.departure_time) <= new Date()) return "Chuyến đã khởi hành";
  return null;
}
function seatsValid(trip, seats) {
  if (!trip.total_seats) return true;
  const n = trip.total_seats;
  const range = (prefix, count) => Array.from({ length: count }, (_, i) => prefix + (i + 1));
  const all = new Set(["Giường nằm", "Limousine 34 phòng", "Limousine 24 phòng đôi"].includes(trip.bus_type) ? [...range("A", Math.ceil(n / 2)), ...range("B", Math.floor(n / 2))] : range("A", n));
  return new Set(seats).size === seats.length && seats.every((s) => all.has(s));
}

// Gửi email thông báo; lỗi chỉ ghi log
function notify(to, subject, message, extra = {}) {
  if (!to) return Promise.resolve();
  return axios.post(`${NOTIFICATION_URL}/notifications/send`, { channel: "EMAIL", to, subject, message, ...extra })
    .catch((e) => console.error("Gửi thông báo thất bại:", e.message));
}

// Tập ghế đã bán của một chuyến (các booking CONFIRMED)
async function getSoldSeats(tripId) {
  const confirmed = await Booking.findAll({ where: { trip_id: tripId, status: "CONFIRMED" } });
  const sold = new Set();
  confirmed.forEach((b) => b.seat_numbers.split(",").forEach((x) => sold.add(x)));
  return sold;
}

// Tập ghế đang được giữ tạm (khóa Redis còn hiệu lực) của một chuyến
async function getHeldSeats(tripId) {
  const prefix = `hold:trip:${tripId}:seat:`;
  const held = [];
  for await (const key of redisClient.scanIterator({ MATCH: prefix + "*", COUNT: 100 })) {
    // redis v4 có thể trả mảng hoặc chuỗi tùy phiên bản, chuẩn hóa về chuỗi
    const keys = Array.isArray(key) ? key : [key];
    keys.forEach((k) => held.push(k.slice(prefix.length)));
  }
  return held;
}

/**
 * GET /bookings/trips/:tripId/seat-status
 * Trả về ghế đã bán + ghế đang được giữ để frontend tô xám trên sơ đồ ghế.
 * Công khai (Gateway không yêu cầu đăng nhập) vì chỉ lộ số ghế, không lộ người đặt.
 */
app.get("/bookings/trips/:tripId/seat-status", async (req, res) => {
  const sold = [...(await getSoldSeats(req.params.tripId))];
  const held = await getHeldSeats(req.params.tripId);
  res.json({ data: { sold, held } });
});

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const vnd = (v) => Number(v).toLocaleString("vi-VN") + "đ";
const vnTime = (d) => new Date(d).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", dateStyle: "short", timeStyle: "short" });
const METHOD_LABEL = { BANK_TRANSFER: "Thanh toán qua web", CASH: "Tiền mặt tại quầy", COUNTER_TRANSFER: "Chuyển khoản tại quầy" };
const methodLabel = (m) => METHOD_LABEL[m] || "Thanh toán thử";

function invoiceEmailHtml(inv) {
  const row = (k, v) => `<tr><td style="padding:6px 12px;color:#555">${k}</td><td style="padding:6px 12px;text-align:right"><b>${v}</b></td></tr>`;
  return `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;border:1px solid #ddd;border-radius:8px;padding:20px">
  <h2 style="margin:0 0 4px">HÓA ĐƠN ĐẶT VÉ XE KHÁCH</h2>
  <p style="margin:0 0 14px;color:#555">Số hóa đơn: <b>${esc(inv.invoice_no)}</b> · Ngày: ${esc(vnTime(inv.issued_at))}</p>
  <p>Xin chào <b>${esc(inv.customer_name)}</b>, cảm ơn bạn đã đặt vé tại Nhà xe Quốc Khánh. Thanh toán của bạn đã được ghi nhận.</p>
  <table style="width:100%;border-collapse:collapse;border-top:1px solid #eee">
    ${row("Tuyến", esc(inv.route))}${row("Khởi hành", esc(vnTime(inv.departure_time)))}
    ${row("Loại xe", esc(inv.bus_type || "") + (inv.bus_plate ? " · " + esc(inv.bus_plate) : ""))}
    ${row("Ghế", esc(seatText(inv.bus_type, inv.seats)))}${row("Đơn giá", vnd(inv.unit_price))}${row("Số lượng", inv.seat_count)}
    ${row("Hình thức thanh toán", esc(methodLabel(inv.payment_method)))}
    ${row("TỔNG THANH TOÁN", vnd(inv.amount))}
  </table>
  ${inv.ticket_code ? ticketQrHtml(inv.ticket_code) : ""}
  <p style="color:#888;font-size:12px">Vui lòng đưa mã QR hoặc mã vé cho nhân viên khi lên xe. Email này được gửi tự động.</p></div>`;
}

async function emailInvoice(inv) {
  await axios.post(`${NOTIFICATION_URL}/notifications/send`, {
    channel: "EMAIL",
    to: inv.customer_email,
    subject: `Hóa đơn ${inv.invoice_no} - Vé xe ${inv.route}`,
    message: `Hóa đơn ${inv.invoice_no}: ${inv.route}, ghế ${seatText(inv.bus_type, inv.seats)}, tổng ${vnd(inv.amount)}. Mã vé: ${inv.ticket_code || ""}`,
    html: invoiceEmailHtml(inv),
    attachments: await qrAttachments(inv.ticket_code)
  });
  await inv.update({ emailed_at: new Date() });
}

/**
 * Xuất hóa đơn sau khi thanh toán thành công và gửi email cho khách.
 * Không phải bước bắt buộc của SAGA: lỗi chỉ ghi log, không làm hỏng vé đã xuất. Gọi lại nhiều lần vẫn chỉ có 1 hóa đơn.
 */
async function issueInvoice(booking, { ticketCode = null, method = "MOCK_CARD", ref = null, issuedAt = new Date(), sendEmail = true } = {}) {
  try {
    let trip = {};
    try { trip = (await axios.get(`${TRIP_URL}/trips/${booking.trip_id}`, { timeout: 5000 })).data.data; } catch (e) { /* dùng giá trị mặc định */ }
    const seats = booking.seat_numbers.split(",");
    const ymd = new Date(issuedAt).toLocaleDateString("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" }).replace(/-/g, "");
    const [inv, created] = await Invoice.findOrCreate({
      where: { booking_id: booking.id },
      defaults: {
        channel: booking.channel || "ONLINE", sold_by: booking.sold_by || null,
        invoice_no: `HD${ymd}-${booking.id.slice(0, 6).toUpperCase()}`,
        customer_name: booking.contact_name, customer_phone: booking.contact_phone, customer_email: booking.contact_email,
        trip_id: booking.trip_id,
        route: trip.origin ? `${trip.origin} → ${trip.destination}` : `Chuyến #${booking.trip_id}`,
        departure_time: trip.departure_time || null, bus_type: trip.bus_type || null, bus_plate: trip.bus_plate || null,
        seats: seats.join(", "), seat_count: seats.length,
        unit_price: trip.price || Number(booking.total_amount) / seats.length, amount: booking.total_amount,
        payment_method: method, transaction_ref: ref, ticket_code: ticketCode, issued_at: issuedAt
      }
    });
    if (created && sendEmail && inv.customer_email) {
      try { await emailInvoice(inv); } catch (mailErr) { console.error("Gửi email hóa đơn thất bại (không ảnh hưởng giao dịch):", mailErr.message); }
    }
    return inv;
  } catch (err) {
    console.error("Xuất hóa đơn thất bại (không ảnh hưởng giao dịch):", err.message);
    return null;
  }
}

// Vé của một chuyến (từ Ticket Service): bookingId -> { code, status, usedAt }. Lỗi thì trả Map rỗng (không chặn danh sách).
async function ticketsByTrip(tripId) {
  const map = new Map();
  try {
    const r = await axios.get(`${TICKET_URL}/tickets/by-trip/${tripId}`, { timeout: 5000 });
    r.data.data.forEach((t) => map.set(t.bookingId, t));
  } catch (err) {
    console.error("Không lấy được vé theo chuyến:", err.message);
  }
  return map;
}

// Chuyến phải thuộc nhà xe của người đang xem (OPERATOR hoặc STAFF)
async function ownsTrip(req, res, tripId) {
  try {
    const operatorId = req.headers["x-operator-id"];
    if (operatorId && String((await getTrip(tripId)).operator_id) === String(operatorId)) return true;
  } catch (err) {
    errorResponse(res, 503, "TRIP_CHECK_FAILED", "Chưa kiểm tra được chuyến xe, vui lòng thử lại");
    return false;
  }
  errorResponse(res, 403, "OTHER_OPERATOR", "Chuyến này không thuộc nhà xe của bạn");
  return false;
}

/**
 * GET /operator/trips/:tripId/passengers - NHÀ XE xem hành khách của chuyến (họ tên, SĐT, email, điểm đón/trả, đã lên xe chưa).
 * Gateway chặn theo vai trò; service kiểm tra lại x-user-role. Nằm ngoài /bookings/trips/* vì nhóm đó được mở công khai.
 */
app.get("/operator/trips/:tripId/passengers", async (req, res) => {
  if (req.headers["x-user-role"] !== "ADMIN") {
    return errorResponse(res, 403, "FORBIDDEN", "Chỉ nhà xe được xem danh sách hành khách");
  }
  const tripId = req.params.tripId;
  if (!(await ownsTrip(req, res, tripId))) return;
  const confirmed = await Booking.findAll({ where: { trip_id: tripId, status: "CONFIRMED" }, order: [["createdAt", "ASC"]] });
  const held = await getHeldSeats(tripId);
  const tickets = await ticketsByTrip(tripId);
  const passengers = confirmed.map((b) => {
    const tk = tickets.get(b.id);
    return {
      bookingId: b.id,
      seats: b.seat_numbers.split(","),
      contactName: b.contact_name,
      contactPhone: b.contact_phone,
      contactEmail: b.contact_email,
      pickupPoint: b.pickup_point,
      dropoffPoint: b.dropoff_point,
      amount: b.total_amount,
      bookedAt: b.createdAt,
      boarded: tk ? tk.status === "USED" : false,
      noShow: tk ? tk.status === "NO_SHOW" : false
    };
  });
  res.json({ data: {
    passengers,
    soldSeats: passengers.reduce((n, p) => n + p.seats.length, 0),
    boardedSeats: passengers.filter((p) => p.boarded).reduce((n, p) => n + p.seats.length, 0),
    heldSeats: held.length
  } });
});

/**
 * GET /staff/trips/:tripId/manifest - nhân viên xem danh sách lên xe: tên, số điện thoại, ghế, mã vé, trạng thái.
 * Tài xế, lơ xe chỉ xem được chuyến mình được phân công. Không trả email (quyền tối thiểu).
 */
app.get("/staff/trips/:tripId/manifest", async (req, res) => {
  if (req.headers["x-user-role"] !== "STAFF") {
    return errorResponse(res, 403, "FORBIDDEN", "Chỉ nhân viên soát vé được xem danh sách lên xe");
  }
  const tripId = req.params.tripId;
  const allowed = req.headers["x-allowed-trips"];
  if (allowed && !allowed.split(",").includes(String(tripId))) return errorResponse(res, 403, "NOT_YOUR_TRIP", "Bạn chỉ xem được khách của chuyến mình được phân công");
  if (!(await ownsTrip(req, res, tripId))) return;
  const confirmed = await Booking.findAll({ where: { trip_id: tripId, status: "CONFIRMED" }, order: [["createdAt", "ASC"]] });
  const tickets = await ticketsByTrip(tripId);
  const passengers = confirmed.map((b) => {
    const tk = tickets.get(b.id);
    return { noShow: tk ? tk.status === "NO_SHOW" : false, bookingId: b.id, seats: b.seat_numbers.split(","), contactName: b.contact_name, contactPhone: b.contact_phone, ticketCode: tk ? tk.code : null, boarded: tk ? tk.status === "USED" : false, usedAt: tk ? tk.usedAt : null };
  });
  res.json({ data: {
    passengers,
    soldSeats: passengers.reduce((n, p) => n + p.seats.length, 0),
    boardedSeats: passengers.filter((p) => p.boarded).reduce((n, p) => n + p.seats.length, 0)
  } });
});

/**
 * GET /bookings/mine - lịch sử đặt vé của người dùng đang đăng nhập
 */
app.get("/bookings/mine", async (req, res) => {
  const userId = req.headers["x-user-id"];
  if (!userId) return errorResponse(res, 401, "NO_USER", "Vui lòng đăng nhập");
  const bookings = await Booking.findAll({ where: { user_id: userId }, order: [["createdAt", "DESC"]] });
  const ids = bookings.map((b) => b.id);
  const refunds = await Refund.findAll({ where: { booking_id: ids } });
  const reviews = await Review.findAll({ where: { booking_id: ids } });
  res.json({ data: bookings.map((b) => ({
    ...b.toJSON(),
    refunds: refunds.filter((r) => r.booking_id === b.id).map((r) => ({ ...r.toJSON(), code: `PH${r.id}-${r.booking_id.slice(0, 6).toUpperCase()}` })),
    review: reviews.find((r) => r.booking_id === b.id) || null
  })) });
});

/**
 * POST /bookings/hold
 * body: { tripId, seatNumbers: [], userId }
 * Dùng SETNX (redis: client.set với NX) để đảm bảo chỉ 1 request giữ được 1 ghế.
 * Nếu bất kỳ ghế nào đã bị giữ -> rollback các ghế đã giữ thành công trong cùng request, trả 409.
 */
app.post("/bookings/hold", async (req, res) => {
  const { tripId, seatNumbers, contactName, contactPhone, contactEmail, pickupPoint, dropoffPoint, couponCode } = req.body;
  // userId lấy từ header x-user-id do Gateway gắn sau khi đã verify JWT,
  // KHÔNG tin userId trong body (client có thể giả mạo người khác).
  const userId = req.headers["x-user-id"];
  if (!userId) return errorResponse(res, 401, "NO_USER", "Thiếu thông tin người dùng, vui lòng đăng nhập");
  if (!tripId || !Array.isArray(seatNumbers) || seatNumbers.length === 0) {
    return errorResponse(res, 400, "INVALID_INPUT", "Thiếu tripId hoặc seatNumbers");
  }
  // Thông tin khách đi xe (có thể khác người đặt: đặt hộ người thân)
  if (!contactName || !String(contactName).trim()) return errorResponse(res, 400, "INVALID_CONTACT", "Vui lòng nhập họ và tên");
  if (!/^(0|\+84)\d{9}$/.test(String(contactPhone || "").replace(/\s/g, ""))) {
    return errorResponse(res, 400, "INVALID_CONTACT", "Số điện thoại không hợp lệ (VD: 0912345678)");
  }
  if (!/^\S+@\S+\.\S+$/.test(String(contactEmail || ""))) return errorResponse(res, 400, "INVALID_CONTACT", "Email không hợp lệ");

  // Ghế đã bán (booking CONFIRMED) không còn khóa Redis nên phải kiểm tra thêm trong DB,
  // nếu không ghế vừa bán xong vẫn bị giữ lại được -> bán trùng ghế.
  const sold = await getSoldSeats(tripId);
  const soldConflict = seatNumbers.find((s) => sold.has(s));
  if (soldConflict) {
    return errorResponse(res, 409, "SEAT_ALREADY_SOLD", `Ghế ${soldConflict} đã được bán, vui lòng chọn ghế khác`);
  }

  const bookingId = uuidv4();
  const heldSeats = [];

  try {
    // Lấy thông tin chuyến để tính tiền
    const tripRes = await axios.get(`${TRIP_URL}/trips/${tripId}`);
    const trip = tripRes.data.data;
    const closed = tripClosed(trip);
    if (closed) return errorResponse(res, 409, "TRIP_CLOSED", closed);
    if (!seatsValid(trip, seatNumbers)) return errorResponse(res, 400, "INVALID_SEAT", "Số ghế không hợp lệ");

    for (const seat of seatNumbers) {
      const key = seatKey(tripId, seat);
      // NX: chỉ set nếu key chưa tồn tại -> tương đương SETNX
      const result = await redisClient.set(key, bookingId, { NX: true, EX: HOLD_TTL_SECONDS });
      if (result === null) {
        // Ghế đã bị người khác giữ -> rollback các ghế vừa giữ thành công
        for (const s of heldSeats) {
          await redisClient.del(seatKey(tripId, s));
        }
        return errorResponse(res, 409, "SEAT_ALREADY_HELD", `Ghế ${seat} đã được người khác giữ, vui lòng chọn ghế khác`);
      }
      heldSeats.push(seat);
    }

    // Kiểm tra lại sau khi đã khóa: đơn khác có thể vừa thanh toán xong giữa lần kiểm tra đầu và lúc khóa
    const soldNow = await getSoldSeats(tripId);
    const late = seatNumbers.find((s) => soldNow.has(s));
    if (late) {
      await releaseSeats(tripId, heldSeats, bookingId);
      return errorResponse(res, 409, "SEAT_ALREADY_SOLD", `Ghế ${late} đã được bán, vui lòng chọn ghế khác`);
    }

    const subtotal = trip.price * seatNumbers.length;
    const expiresAt = new Date(Date.now() + HOLD_TTL_SECONDS * 1000);
    const create = (discount, code) => Booking.create({
      id: bookingId,
      trip_id: tripId,
      seat_numbers: seatNumbers.join(","),
      user_id: userId,
      contact_name: String(contactName).trim(),
      contact_phone: String(contactPhone).replace(/\s/g, ""),
      contact_email: String(contactEmail).trim(),
      pickup_point: String(pickupPoint || "").trim().slice(0, 160) || null,
      dropoff_point: String(dropoffPoint || "").trim().slice(0, 160) || null,
      total_amount: subtotal - discount,
      discount_amount: discount,
      coupon_code: code,
      exchange_count: 0,
      status: "PENDING_PAYMENT",
      expires_at: expiresAt
    });

    let booking;
    const code = normalizeCode(couponCode);
    if (code) {
      // Khóa theo mã để không dùng vượt số lượt
      booking = await withLock(`coupon:${code}`, async () => create((await checkCoupon(code, trip, subtotal)).discount, code));
    } else {
      booking = await create(0, null);
    }

    res.status(201).json({ data: booking });
  } catch (err) {
    // rollback nếu lỗi giữa chừng (VD gọi Trip Service thất bại)
    for (const s of heldSeats) {
      await redisClient.del(seatKey(tripId, s));
    }
    if (err.status && !err.isAxiosError) return errorResponse(res, err.status, err.code, err.message);
    console.error(err.message);
    errorResponse(res, 500, "HOLD_FAILED", "Không thể giữ ghế, vui lòng thử lại");
  }
});

/**
 * POST /bookings/:id/confirm
 * Điều phối SAGA (Orchestration): gọi Payment Service.
 *  - Thành công: gọi Ticket Service xuất vé, cập nhật CONFIRMED, giải phóng khóa Redis.
 *  - Thất bại: compensating transaction -> giải phóng khóa Redis, cập nhật CANCELLED.
 * body: { method?, simulateFailure? }  (simulateFailure dùng để demo nhánh thất bại)
 */
app.post("/bookings/:id/confirm", (req, res) => withLock(`booking:${req.params.id}`, async () => {
  const booking = await Booking.findByPk(req.params.id);
  if (!booking) return errorResponse(res, 404, "BOOKING_NOT_FOUND", "Không tìm thấy đơn đặt vé");
  if (String(booking.user_id) !== String(req.headers["x-user-id"])) {
    return errorResponse(res, 403, "FORBIDDEN", "Bạn không có quyền thao tác trên đơn này");
  }
  if (booking.status !== "PENDING_PAYMENT") {
    return errorResponse(res, 400, "INVALID_STATE", `Đơn đang ở trạng thái ${booking.status}, không thể xác nhận`);
  }

  // Khi bật thanh toán QR, khách KHÔNG được tự xác nhận: chỉ webhook ngân hàng (/webhooks/bank) mới xác nhận đơn.
  // Endpoint này chỉ còn dùng cho chế độ mô phỏng khi ADMIN tắt QR.
  const qr = await getQrSetting();
  if (!qr || qr.enabled) {
    return errorResponse(res, 403, "PAYMENT_BY_TRANSFER", "Đơn này thanh toán bằng chuyển khoản QR, hệ thống sẽ tự xác nhận khi nhận được tiền");
  }

  if (new Date(booking.expires_at) < new Date()) {
    booking.status = "EXPIRED";
    await booking.save();
    return errorResponse(res, 410, "BOOKING_EXPIRED", "Đơn đã hết thời gian giữ ghế, vui lòng chọn lại");
  }

  const seats = booking.seat_numbers.split(",");
  const { method, simulateFailure } = req.body || {};

  try {
    // Bước: gọi Payment Service
    await axios.post(`${PAYMENT_URL}/payments`, {
      bookingId: booking.id,
      amount: booking.total_amount,
      method: method || "MOCK_CARD",
      simulateFailure: !!simulateFailure
    });

    // Thanh toán thành công -> xuất vé
    const ticketRes = await axios.post(`${TICKET_URL}/tickets/issue`, {
      bookingId: booking.id,
      tripId: booking.trip_id,
      seatNumbers: seats,
      userId: booking.user_id
    });

    // Ghi nhận "đã bán" vào DB TRƯỚC, rồi mới giải phóng khóa Redis -
    // đảo ngược sẽ tạo khoảnh khắc ghế không bị khóa mà cũng chưa được đánh dấu đã bán.
    booking.status = "CONFIRMED";
    await booking.save();

    for (const s of seats) {
      await redisClient.del(seatKey(booking.trip_id, s));
    }

    // Bước cuối SAGA: xuất hóa đơn và gửi email cho khách. KHÔNG bắt buộc để giao dịch thành công:
    // nếu lỗi chỉ ghi log, không rollback booking/vé đã xuất (khác bước Payment vốn là bước "critical").
    await issueInvoice(booking, { ticketCode: ticketRes.data.data.qr_code, method: method || "MOCK_CARD" });

    res.json({ data: { booking, ticket: ticketRes.data.data } });
  } catch (err) {
    // ---- Compensating transaction ----
    for (const s of seats) {
      await redisClient.del(seatKey(booking.trip_id, s));
    }
    booking.status = "CANCELLED";
    await booking.save();

    const reason = err.response?.data?.error?.message || "Thanh toán thất bại";
    errorResponse(res, 402, "PAYMENT_FAILED", `${reason}. Ghế đã được mở lại cho người khác.`);
  }
}).catch((err) => errorResponse(res, err.status || 500, err.code || "CONFIRM_FAILED", err.message)));

/**
 * POST /webhooks/bank  (Gateway mở công khai, KHÔNG dùng JWT mà dùng khóa bí mật)
 * Nhận thông báo biến động số dư từ dịch vụ trung gian (định dạng SePay).
 * Tìm đơn theo nội dung chuyển khoản "<tiền tố><8 ký tự đầu mã đơn>", đối chiếu số tiền rồi tự xác nhận đơn (SAGA).
 * Luôn trả { success: true } cho giao dịch đã ghi nhận để bên gửi không retry vô hạn;
 * lỗi bất ngờ trả 500 và hủy bản ghi tạm để lần retry sau xử lý lại được.
 */
app.post("/webhooks/bank", async (req, res) => {
  if (!BANK_WEBHOOK_KEY || !safeEqual(req.headers.authorization || "", `Apikey ${BANK_WEBHOOK_KEY}`)) {
    return res.status(401).json({ success: false, message: "Unauthorized" });
  }
  const t = req.body || {};
  if (t.transferType !== "in") return res.json({ success: true, ignored: "not-incoming" });

  const txKey = `sepay:${t.id !== undefined ? t.id : t.referenceCode}`;
  const content = String(t.content || t.description || "");
  const amount = Number(t.transferAmount || 0);

  let rec;
  try {
    rec = await BankTransaction.create({ tx_key: txKey, amount, content: content.slice(0, 255), reference: t.referenceCode || null, status: "PROCESSING" });
  } catch (err) {
    return res.json({ success: true, duplicate: true }); // đã nhận giao dịch này rồi (retry)
  }

  try {
    const qr = await getQrSetting();
    const prefix = String((qr && qr.memoPrefix) || "BENVE").toUpperCase().replace(/[^A-Z0-9]/g, "");
    const norm = content.toUpperCase().replace(/[^A-Z0-9]/g, "");
    const m = norm.match(new RegExp(prefix + "([0-9A-F]{8})"));
    const booking = m ? await Booking.findOne({ where: { id: { [Op.like]: m[1].toLowerCase() + "%" } } }) : null;

    if (!booking && m && (await lifecycle.payExchange(m[1].toLowerCase(), amount, rec))) {
      return res.json({ success: true, matched: true });
    }
    if (!booking) {
      rec.status = "UNMATCHED";
      await rec.save();
      return res.json({ success: true, matched: false });
    }
    return await withLock(`booking:${booking.id}`, async () => {
    await booking.reload();
    rec.booking_id = booking.id;

    if (booking.status === "CONFIRMED") {
      rec.status = "DUPLICATE_PAYMENT"; // chuyển thừa lần 2 cho đơn đã xác nhận: cần hoàn tay
      await rec.save();
      return res.json({ success: true, matched: true, note: "already-confirmed" });
    }
    const late = booking.status !== "PENDING_PAYMENT" || new Date(booking.expires_at) < new Date();
    if (late) {
      if (booking.status === "PENDING_PAYMENT") { booking.status = "EXPIRED"; await booking.save(); }
      rec.status = "LATE_NEEDS_REFUND"; // tiền về sau khi hết hạn giữ ghế: ghế có thể đã có người khác, cần hoàn tay
      await rec.save();
      return res.json({ success: true, matched: true, note: "late" });
    }
    if (amount < Number(booking.total_amount)) {
      rec.status = "AMOUNT_MISMATCH"; // chuyển thiếu: không xác nhận
      await rec.save();
      return res.json({ success: true, matched: true, note: "amount-mismatch" });
    }

    const seats = booking.seat_numbers.split(",");
    try {
      await axios.post(`${PAYMENT_URL}/payments`, { bookingId: booking.id, amount: booking.total_amount, method: "BANK_TRANSFER", transactionRef: t.referenceCode || String(t.id) });
      const ticketRes = await axios.post(`${TICKET_URL}/tickets/issue`, { bookingId: booking.id, tripId: booking.trip_id, seatNumbers: seats, userId: booking.user_id });
      booking.status = "CONFIRMED";
      await booking.save();
      for (const s of seats) await redisClient.del(seatKey(booking.trip_id, s));
      rec.status = "MATCHED";
      await rec.save();
      await issueInvoice(booking, { ticketCode: ticketRes.data.data.qr_code, method: "BANK_TRANSFER", ref: t.referenceCode || String(t.id) });
    } catch (sagaErr) {
      // Đã nhận tiền nhưng xuất vé lỗi: nhả ghế, hủy đơn, đánh dấu để hoàn tiền
      for (const s of seats) await redisClient.del(seatKey(booking.trip_id, s));
      booking.status = "CANCELLED";
      await booking.save();
      rec.status = "NEEDS_REFUND";
      await rec.save();
      console.error("[webhook] SAGA lỗi sau khi nhận tiền:", sagaErr.message);
    }
    return res.json({ success: true, matched: true });
    });
  } catch (err) {
    console.error("[webhook] lỗi bất ngờ:", err.message);
    await rec.destroy().catch(() => {});
    return res.status(500).json({ success: false, message: "Internal error" });
  }
});

// GET /bookings/:id/invoice - khách xem hóa đơn của đơn mình (đơn cũ chưa có hóa đơn thì tạo bù, không gửi email)
app.get("/bookings/:id/invoice", async (req, res) => {
  const booking = await Booking.findByPk(req.params.id);
  if (!booking) return errorResponse(res, 404, "BOOKING_NOT_FOUND", "Không tìm thấy đơn đặt vé");
  if (String(booking.user_id) !== String(req.headers["x-user-id"])) return errorResponse(res, 403, "FORBIDDEN", "Bạn không có quyền xem hóa đơn này");
  let inv = await Invoice.findOne({ where: { booking_id: booking.id } });
  if (!inv && booking.status !== "CONFIRMED") return errorResponse(res, 404, "NO_INVOICE", "Đơn chưa thanh toán nên chưa có hóa đơn");
  if (!inv) inv = await issueInvoice(booking, { issuedAt: booking.updatedAt, sendEmail: false });
  if (!inv) return errorResponse(res, 500, "INVOICE_FAILED", "Không lấy được hóa đơn");
  res.json({ data: inv });
});

// ================= THỐNG KÊ VÀ HÓA ĐƠN (quản lý) =================
function reportsGuard(req, res, next) {
  if (req.headers["x-user-role"] !== "ADMIN") {
    return errorResponse(res, 403, "FORBIDDEN", "Chỉ quản lý được xem thống kê");
  }
  next();
}

// Lọc theo khoảng ngày (giờ VN) ?from=YYYY-MM-DD&to=YYYY-MM-DD
function dateFilter(q) {
  const at = (d, plus) => (/^\d{4}-\d{2}-\d{2}$/.test(d || "") && !isNaN(new Date(d)) ? new Date(new Date(`${d}T00:00:00+07:00`).getTime() + plus) : null);
  const from = at(q.from, 0), to = at(q.to, 86400000);
  return from || to ? { issued_at: { ...(from && { [Op.gte]: from }), ...(to && { [Op.lt]: to }) } } : {};
}

// Ngày theo giờ Việt Nam (UTC+7): dịch giờ rồi đọc bằng các hàm getUTC*
const VN_MS = 7 * 3600 * 1000;
const vnDate = (d) => new Date(new Date(d).getTime() + VN_MS);
const pad = (n) => String(n).padStart(2, "0");
const ymd = (v) => `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`;
const mondayOf = (v) => new Date(Date.UTC(v.getUTCFullYear(), v.getUTCMonth(), v.getUTCDate() - ((v.getUTCDay() + 6) % 7)));

function buildBuckets(period, now) {
  const today = vnDate(now);
  const t0 = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  const out = [];
  if (period === "day") {
    for (let i = 29; i >= 0; i--) { const d = new Date(t0.getTime() - i * 86400000); out.push({ key: ymd(d), label: `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}` }); }
  } else if (period === "week") {
    const m = mondayOf(t0);
    for (let i = 11; i >= 0; i--) { const d = new Date(m.getTime() - i * 7 * 86400000); out.push({ key: ymd(d), label: `Tuần ${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}` }); }
  } else {
    for (let i = 11; i >= 0; i--) { const d = new Date(Date.UTC(t0.getUTCFullYear(), t0.getUTCMonth() - i, 1)); out.push({ key: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`, label: `${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}` }); }
  }
  return out.map((b) => ({ ...b, revenue: 0, invoices: 0, seats: 0 }));
}
const bucketKey = (period, issuedAt) => {
  const v = vnDate(issuedAt);
  if (period === "day") return ymd(v);
  if (period === "week") return ymd(mondayOf(v));
  return `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}`;
};

/** GET /reports/summary?period=day|week|month : doanh thu theo ngày/tuần/tháng, tổng hôm nay/tuần/tháng này, doanh thu theo tuyến */
app.get("/reports/summary", reportsGuard, async (req, res) => {
  const period = ["day", "week", "month"].includes(req.query.period) ? req.query.period : "day";
  const now = new Date();
  const buckets = buildBuckets(period, now);
  const nowV = vnDate(now);
  const yearAgo = new Date(Date.UTC(nowV.getUTCFullYear() - 1, nowV.getUTCMonth(), 1) - VN_MS);
  const invs = await Invoice.findAll({ where: { issued_at: { [Op.gte]: yearAgo } } });

  const idx = new Map(buckets.map((b, i) => [b.key, i]));
  const routes = new Map();
  const sums = { today: 0, week: 0, month: 0 };
  const channels = { ONLINE: 0, COUNTER: 0 };
  const kToday = ymd(nowV), kWeek = ymd(mondayOf(nowV)), kMonth = `${nowV.getUTCFullYear()}-${pad(nowV.getUTCMonth() + 1)}`;
  for (const inv of invs) {
    const amount = Number(inv.amount) - Number(inv.refunded_amount || 0); // doanh thu thuần: phí hủy vẫn được tính
    const seatCount = inv.status === "CANCELLED" ? 0 : inv.seat_count;
    const v = vnDate(inv.issued_at);
    if (ymd(v) === kToday) sums.today += amount;
    if (ymd(mondayOf(v)) === kWeek) sums.week += amount;
    if (`${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}` === kMonth) sums.month += amount;
    const i = idx.get(bucketKey(period, inv.issued_at));
    if (i === undefined) continue;
    buckets[i].revenue += amount; buckets[i].invoices += 1; buckets[i].seats += seatCount;
    const r = routes.get(inv.route) || { route: inv.route, revenue: 0, invoices: 0, seats: 0 };
    r.revenue += amount; r.invoices += 1; r.seats += seatCount; routes.set(inv.route, r);
    channels[inv.channel === "COUNTER" ? "COUNTER" : "ONLINE"] += amount;
  }
  const totals = buckets.reduce((t, b) => ({ revenue: t.revenue + b.revenue, invoices: t.invoices + b.invoices, seats: t.seats + b.seats }), { revenue: 0, invoices: 0, seats: 0 });
  res.json({ data: { period, buckets, totals, summary: sums, channels, byRoute: [...routes.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 8) } });
});

/** GET /reports/range?from=&to= : báo cáo chi tiết một khoảng ngày (hôm nay, tuần, tháng, ngày chọn) */
app.get("/reports/range", reportsGuard, async (req, res) => {
  const day = /^\d{4}-\d{2}-\d{2}$/;
  const { from, to } = req.query;
  if (!day.test(from) || !day.test(to) || isNaN(new Date(from)) || isNaN(new Date(to)) || from > to) {
    return errorResponse(res, 400, "INVALID_INPUT", "Khoảng ngày không hợp lệ");
  }
  const invs = await Invoice.findAll({ where: { [Op.and]: [dateFilter({ from, to })] }, order: [["issued_at", "DESC"]] });
  const totals = { revenue: 0, invoices: 0, seats: 0, refunded: 0 };
  const channels = { ONLINE: 0, COUNTER: 0 };
  const routes = new Map(), days = new Map(), methods = new Map();
  const add = (map, key, base, amount, seats) => {
    const x = map.get(key) || { ...base, revenue: 0, invoices: 0, seats: 0 };
    x.revenue += amount; x.invoices += 1; x.seats += seats; map.set(key, x);
  };
  for (const inv of invs) {
    const amount = Number(inv.amount) - Number(inv.refunded_amount || 0);
    const seats = inv.status === "CANCELLED" ? 0 : inv.seat_count;
    totals.revenue += amount; totals.invoices += 1; totals.seats += seats; totals.refunded += Number(inv.refunded_amount || 0);
    channels[inv.channel === "COUNTER" ? "COUNTER" : "ONLINE"] += amount;
    const date = ymd(vnDate(inv.issued_at));
    add(days, date, { date }, amount, seats);
    add(routes, inv.route, { route: inv.route }, amount, seats);
    add(methods, inv.payment_method, { method: inv.payment_method }, amount, seats);
  }
  const top = (map) => [...map.values()].sort((a, b) => b.revenue - a.revenue);
  res.json({ data: { from, to, totals, channels, byRoute: top(routes), byMethod: top(methods), byDay: [...days.values()].sort((a, b) => b.date.localeCompare(a.date)), invoices: invs.slice(0, 10000) } });
});

/** GET /reports/invoices?q=&limit= : danh sách hóa đơn (mới nhất trước), tìm theo số hóa đơn, tên, SĐT, email, tuyến */
app.get("/reports/invoices", reportsGuard, async (req, res) => {
  const q = String(req.query.q || "").trim();
  const limit = Math.min(Number(req.query.limit) || 100, 1000);
  const where = q ? { [Op.or]: ["invoice_no", "customer_name", "customer_phone", "customer_email", "route"].map((f) => ({ [f]: { [Op.like]: `%${q}%` } })) } : {};
  const list = await Invoice.findAll({ where: { [Op.and]: [where, dateFilter(req.query)] }, order: [["issued_at", "DESC"]], limit });
  res.json({ data: list });
});

/** GET /reports/invoices/:id : chi tiết hóa đơn */
app.get("/reports/invoices/:id", reportsGuard, async (req, res) => {
  const inv = await Invoice.findByPk(req.params.id);
  if (!inv) return errorResponse(res, 404, "INVOICE_NOT_FOUND", "Không tìm thấy hóa đơn");
  res.json({ data: inv });
});

app.get("/bookings/:id", async (req, res) => {
  const booking = await Booking.findByPk(req.params.id);
  if (!booking) return errorResponse(res, 404, "BOOKING_NOT_FOUND", "Không tìm thấy đơn đặt vé");
  if (String(booking.user_id) !== String(req.headers["x-user-id"])) {
    return errorResponse(res, 403, "FORBIDDEN", "Bạn không có quyền xem đơn này");
  }
  res.json({ data: booking });
});

const ctx = {
  app, sequelize, redisClient, axios, uuidv4, Op, errorResponse,
  Booking, BankTransaction, Invoice, Refund, Exchange, Coupon, Review,
  withLock, releaseSeats, seatKey, getSoldSeats, getTrip, tripsOfOperator, tripClosed, seatsValid, getQrSetting, notify,
  HOLD_TTL_SECONDS, TICKET_URL, USER_URL, PAYMENT_URL, vnd, vnTime
};
const lifecycle = require("./lifecycle")(ctx);
require("./counter")({ ...ctx, issueInvoice, ownsTrip });
const { checkCoupon, normalizeCode } = require("./extras")(ctx);

const PORT = process.env.PORT || 4002;

// Retry kết nối MySQL - lý do tương tự các service khác (xem ghi chú ở trip-service).
// Redis tự xóa khóa khi hết TTL, nhưng bản ghi trong MySQL vẫn là PENDING_PAYMENT.
// Job này dọn các đơn quá hạn sang EXPIRED để dữ liệu nhất quán với Redis.
function startExpiryJob() {
  setInterval(async () => {
    try {
      const [count] = await Booking.update(
        { status: "EXPIRED" },
        { where: { status: "PENDING_PAYMENT", expires_at: { [Op.lt]: new Date() } } }
      );
      if (count > 0) console.log(`[expiry-job] Đã chuyển ${count} đơn quá hạn sang EXPIRED`);
      await Exchange.update({ status: "EXPIRED" }, { where: { status: "PENDING", expires_at: { [Op.lt]: new Date() } } });
    } catch (err) {
      console.error("[expiry-job] lỗi:", err.message);
    }
  }, 60 * 1000);
}

// sync() không tự thêm cột vào bảng đã có: bổ sung cột mới để DB cũ không cần reset volume
async function ensureColumns() {
  const qi = sequelize.getQueryInterface();
  for (const Model of [Booking, BankTransaction, Invoice]) {
    const table = Model.getTableName();
    const cols = await qi.describeTable(table);
    for (const [name, attr] of Object.entries(Model.rawAttributes)) {
      if (!cols[name]) await qi.addColumn(table, name, { type: attr.type, allowNull: true });
    }
  }
}

// Dữ liệu cũ của nhiều nhà xe: mã giảm giá và đánh giá chuyển về nhà xe duy nhất (mã 1)
async function mergeCompany() {
  await Coupon.update({ operator_id: 1 }, { where: {} });
  await Review.update({ operator_id: 1 }, { where: {} });
}

async function backfillInvoices() {
  const confirmed = await Booking.findAll({ where: { status: "CONFIRMED" } });
  const have = new Set((await Invoice.findAll({ attributes: ["booking_id"] })).map((i) => i.booking_id));
  let n = 0;
  for (const b of confirmed) {
    if (have.has(b.id)) continue;
    if (await issueInvoice(b, { issuedAt: b.updatedAt, sendEmail: false })) n++;
  }
  if (n) console.log(`[invoice] Đã tạo bù ${n} hóa đơn cho các đơn đã xác nhận trước đây`);
}

async function startWithRetry(retries = 15, delayMs = 3000) {
  await redisClient.connect();
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      await sequelize.authenticate();
      await sequelize.sync();
      await ensureColumns();
      await mergeCompany();
      backfillInvoices().catch((e) => console.error('[invoice] backfill lỗi:', e.message));
      app.listen(PORT, () => console.log(`Booking Service running on port ${PORT}`));
      startExpiryJob();
      return;
    } catch (err) {
      console.log(`[startup] Chưa kết nối được MySQL (lần ${attempt}/${retries}): ${err.message}`);
      if (attempt === retries) throw err;
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
}

startWithRetry();
