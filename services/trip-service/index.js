const express = require("express");
const axios = require("axios");
const crypto = require("crypto");
const { Sequelize, DataTypes, Op } = require("sequelize");

const routeInfo = require("./routes-info");
const { FIXED_SEATS, decksOf } = require("./layout");

const app = express();
app.use(express.json());

const sequelize = new Sequelize(process.env.DB_NAME, process.env.DB_USER, process.env.DB_PASS, {
  host: process.env.DB_HOST,
  dialect: "mysql",
  logging: false,
  timezone: "+07:00", // DATETIME lưu theo giờ Việt Nam, tránh lệch 7 tiếng khi hiển thị
  dialectOptions: { charset: "utf8mb4" },
  define: { charset: "utf8mb4", collate: "utf8mb4_unicode_ci" }
});

// Hệ thống của một nhà xe duy nhất
const COMPANY_ID = 1;
const COMPANY_NAME = process.env.COMPANY_NAME || "Nhà xe Quốc Khánh";

const Trip = sequelize.define("Trip", {
  origin: DataTypes.STRING,
  destination: DataTypes.STRING,
  departure_time: DataTypes.DATE,
  bus_plate: DataTypes.STRING,
  bus_type: { type: DataTypes.STRING, defaultValue: "Limousine 34 phòng" },
  total_seats: DataTypes.INTEGER,
  price: DataTypes.DECIMAL(10, 2),
  status: { type: DataTypes.STRING, defaultValue: "ACTIVE" }, // ACTIVE | CANCELLED
  operator_id: DataTypes.INTEGER,   // tài khoản nhà xe sở hữu chuyến
  operator_name: DataTypes.STRING,
  series_id: DataTypes.STRING(36),  // các chuyến tạo lặp lại cùng một đợt
  cancel_reason: DataTypes.STRING,
  distance_km: DataTypes.INTEGER,
  duration_minutes: DataTypes.INTEGER
}, { tableName: "trips", timestamps: false });

function errorResponse(res, status, code, message) {
  return res.status(status).json({ error: { code, message } });
}

// GET /trips?origin=&destination=&date=YYYY-MM-DD
// Chỉ trả các chuyến CHƯA khởi hành; date (giờ VN) lọc theo ngày khởi hành.
app.get("/trips", async (req, res) => {
  const { origin, destination, date } = req.query;
  const where = { status: "ACTIVE", departure_time: { [Op.gte]: new Date() } };
  if (origin) where.origin = origin;
  if (destination) where.destination = destination;
  if (date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return errorResponse(res, 400, "INVALID_DATE", "date phải có dạng YYYY-MM-DD");
    }
    const start = new Date(`${date}T00:00:00+07:00`);
    const end = new Date(start.getTime() + 24 * 3600 * 1000);
    where.departure_time = { [Op.gte]: new Date(Math.max(start, Date.now())), [Op.lt]: end };
  }
  const trips = await Trip.findAll({ where, order: [["departure_time", "ASC"]] });
  res.json({ data: trips });
});

// GET /trips/boarding - chuyến sắp chạy trong 24 giờ tới hoặc vừa chạy trong 3 giờ qua (nhân viên soát vé dùng)
// Đặt TRƯỚC /trips/:id để "boarding" không bị hiểu là :id
app.get("/trips/boarding", async (req, res) => {
  const now = Date.now();
  const operatorId = req.headers["x-operator-id"];
  if (!operatorId) return res.json({ data: [] }); // nhân viên chưa được gán nhà xe thì không thấy chuyến nào
  // Tài xế, lơ xe (Gateway gắn x-allowed-trips) chỉ thấy chuyến được phân công
  const allowed = req.headers["x-allowed-trips"];
  const trips = await Trip.findAll({
    where: { ...(allowed ? { id: allowed.split(",") } : {}), operator_id: operatorId, status: "ACTIVE", departure_time: { [Op.between]: [new Date(now - 3 * 3600 * 1000), new Date(now + 24 * 3600 * 1000)] } },
    order: [["departure_time", "ASC"]]
  });
  res.json({ data: trips });
});

// GET /trips/counter?date= - chuyến còn bán được của nhà xe mình (quầy vé)
app.get("/trips/counter", async (req, res) => {
  const operatorId = req.headers["x-operator-id"];
  if (!operatorId) return res.json({ data: [] });
  // ?all=1: mọi chuyến sắp chạy, để quầy vé tra lịch trình cho khách
  if (req.query.all) {
    return res.json({ data: await Trip.findAll({ where: { operator_id: operatorId, status: "ACTIVE", departure_time: { [Op.gte]: new Date() } }, order: [["departure_time", "ASC"]], limit: 300 }) });
  }
  const date = /^\d{4}-\d{2}-\d{2}$/.test(req.query.date) ? req.query.date : new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
  const start = new Date(`${date}T00:00:00+07:00`);
  if (isNaN(start)) return res.json({ data: [] });
  res.json({ data: await Trip.findAll({
    where: { operator_id: operatorId, status: "ACTIVE", departure_time: { [Op.gte]: new Date(Math.max(start, Date.now())), [Op.lt]: new Date(start.getTime() + 86400000) } },
    order: [["departure_time", "ASC"]]
  }) });
});

// GET /trips/by-operator/:operatorId - mọi chuyến (kể cả đã chạy, đã hủy) của một nhà xe; Booking Service dùng để lọc dữ liệu
app.get("/trips/by-operator/:operatorId", async (req, res) => {
  res.json({ data: await Trip.findAll({ where: { operator_id: req.params.operatorId }, order: [["departure_time", "ASC"]] }) });
});

// GET /trips/:id
app.get("/trips/:id", async (req, res) => {
  const trip = await Trip.findByPk(req.params.id);
  if (!trip) return errorResponse(res, 404, "TRIP_NOT_FOUND", "Không tìm thấy chuyến xe");
  res.json({ data: trip });
});

// GET /trips/:id/seats -> sơ đồ chỗ theo dòng xe (xem layout.js)
app.get("/trips/:id/seats", async (req, res) => {
  const trip = await Trip.findByPk(req.params.id);
  if (!trip) return errorResponse(res, 404, "TRIP_NOT_FOUND", "Không tìm thấy chuyến xe");
  const decks = decksOf(trip.bus_type, trip.total_seats);
  res.json({ data: { tripId: trip.id, price: trip.price, busType: trip.bus_type, seats: decks.flatMap((d) => d.seats), decks } });
});

// POST /trips (nhà xe tạo chuyến). repeat: "none" | "daily" | "weekly", repeatCount: tổng số chuyến (tối đa 60)
app.post("/trips", async (req, res) => {
  const operatorId = req.headers["x-operator-id"];
  if (!operatorId) return errorResponse(res, 403, "FORBIDDEN", "Chỉ nhà xe được tạo chuyến");
  const { origin, destination, departure_time, bus_plate, bus_type, total_seats, price, repeat = "none", repeatCount } = req.body;
  if (!origin || !destination || !departure_time || !price) {
    return errorResponse(res, 400, "INVALID_INPUT", "Thiếu dữ liệu bắt buộc");
  }
  if (origin === destination) return errorResponse(res, 400, "INVALID_INPUT", "Điểm đi và điểm đến không được trùng nhau");
  if (isNaN(new Date(departure_time)) || new Date(departure_time) <= new Date()) {
    return errorResponse(res, 400, "INVALID_INPUT", "Giờ khởi hành phải ở tương lai");
  }
  if (!(Number(price) > 0)) return errorResponse(res, 400, "INVALID_INPUT", "Giá vé phải lớn hơn 0");
  const seatsCount = FIXED_SEATS[bus_type || "Limousine 34 phòng"] || Number(total_seats || 40);
  if (!Number.isInteger(seatsCount) || seatsCount < 8 || seatsCount > 60 || seatsCount % 2 !== 0) {
    return errorResponse(res, 400, "INVALID_INPUT", "Số ghế phải là số chẵn từ 8 đến 60");
  }
  const stepDays = { none: 0, daily: 1, weekly: 7 }[repeat];
  if (stepDays === undefined) return errorResponse(res, 400, "INVALID_INPUT", "Kiểu lặp không hợp lệ");
  const count = stepDays ? Number(repeatCount) : 1;
  if (!Number.isInteger(count) || count < 1 || count > 60) return errorResponse(res, 400, "INVALID_INPUT", "Số chuyến lặp lại phải từ 1 đến 60");

  const extra = routeInfo(origin, destination);
  if (Number(req.body.distance_km) > 0) extra.distance_km = Math.round(req.body.distance_km);
  if (Number(req.body.duration_minutes) > 0) extra.duration_minutes = Math.round(req.body.duration_minutes);
  const base = { ...extra, origin, destination, bus_plate, bus_type: bus_type || "Limousine 34 phòng", total_seats: seatsCount, price, operator_id: operatorId, operator_name: COMPANY_NAME, series_id: count > 1 ? crypto.randomUUID() : null };
  const start = new Date(departure_time).getTime(); // Việt Nam không đổi giờ mùa nên cộng ngày là đủ
  const trips = await Trip.bulkCreate(Array.from({ length: count }, (_, i) => ({ ...base, departure_time: new Date(start + i * stepDays * 86400000) })));
  const first = await Trip.findOne({ where: base.series_id ? { series_id: base.series_id } : { id: trips[0].id }, order: [["departure_time", "ASC"]] });
  res.status(201).json({ data: { ...first.toJSON(), created: count } });
});

// ---- Nhà xe: chuyến của tôi, hủy, dời giờ ----
app.get("/operator/trips", async (req, res) => {
  const operatorId = req.headers["x-operator-id"];
  if (!operatorId) return errorResponse(res, 403, "FORBIDDEN", "Chỉ nhà xe được xem");
  res.json({ data: await Trip.findAll({ where: { operator_id: operatorId }, order: [["departure_time", "ASC"]] }) });
});

async function ownTrip(req, res) {
  const trip = await Trip.findByPk(req.params.id);
  if (!trip) return void errorResponse(res, 404, "TRIP_NOT_FOUND", "Không tìm thấy chuyến xe");
  if (String(trip.operator_id) !== String(req.headers["x-operator-id"])) {
    return void errorResponse(res, 403, "OTHER_OPERATOR", "Chuyến này không thuộc nhà xe của bạn");
  }
  if (new Date(trip.departure_time) <= new Date()) return void errorResponse(res, 409, "TRIP_DEPARTED", "Chuyến đã khởi hành");
  return trip;
}

// Báo Booking Service xử lý đơn và gửi email. Lỗi thì nhà xe bấm lại được (xử lý lặp lại an toàn).
async function notifyBookings(res, trip, event, body) {
  try {
    const r = await axios.post(`${process.env.BOOKING_SERVICE_URL}/internal/trips/${trip.id}/${event}`, body, { timeout: 30000 });
    res.json({ data: { trip, ...r.data.data } });
  } catch (err) {
    errorResponse(res, 502, "NOTIFY_FAILED", "Đã cập nhật chuyến nhưng chưa xử lý hết đơn của khách, vui lòng bấm lại lần nữa");
  }
}

app.post("/operator/trips/:id/cancel", async (req, res) => {
  const trip = await ownTrip(req, res);
  if (!trip) return;
  if (trip.status !== "CANCELLED") {
    await trip.update({ status: "CANCELLED", cancel_reason: String(req.body.reason || "").trim().slice(0, 250) || null });
  }
  await notifyBookings(res, trip, "cancelled", { reason: trip.cancel_reason });
});

app.post("/operator/trips/:id/reschedule", async (req, res) => {
  const trip = await ownTrip(req, res);
  if (!trip) return;
  if (trip.status === "CANCELLED") return errorResponse(res, 409, "TRIP_CANCELLED", "Chuyến đã hủy");
  const next = new Date(req.body.departure_time);
  if (isNaN(next) || next <= new Date()) return errorResponse(res, 400, "INVALID_INPUT", "Giờ khởi hành mới phải ở tương lai");
  const previous = trip.departure_time;
  await trip.update({ departure_time: next });
  await notifyBookings(res, trip, "rescheduled", { previousDeparture: previous });
});

// PUT /trips/:id (nhà xe sửa chuyến: giá, số ghế, biển số, loại xe, và tuyến/giờ nếu chưa có khách)
app.put("/trips/:id", async (req, res) => {
  const trip = await Trip.findByPk(req.params.id);
  if (!trip) return errorResponse(res, 404, "TRIP_NOT_FOUND", "Không tìm thấy chuyến xe");
  if (String(trip.operator_id) !== String(req.headers["x-operator-id"])) {
    return errorResponse(res, 403, "OTHER_OPERATOR", "Chuyến này không thuộc nhà xe của bạn");
  }
  if (trip.status === "CANCELLED") return errorResponse(res, 409, "TRIP_CANCELLED", "Chuyến đã hủy, không thể sửa");
  if (new Date(trip.departure_time) <= new Date()) {
    return errorResponse(res, 409, "TRIP_DEPARTED", "Chuyến đã khởi hành, không thể sửa");
  }
  const b = req.body || {};
  const next = {
    origin: b.origin !== undefined ? String(b.origin).trim() : trip.origin,
    destination: b.destination !== undefined ? String(b.destination).trim() : trip.destination,
    departure_time: b.departure_time !== undefined ? new Date(b.departure_time) : new Date(trip.departure_time),
    bus_plate: b.bus_plate !== undefined ? b.bus_plate : trip.bus_plate,
    bus_type: b.bus_type || trip.bus_type,
    total_seats: FIXED_SEATS[b.bus_type || trip.bus_type] || (b.total_seats !== undefined ? Number(b.total_seats) : trip.total_seats),
    price: b.price !== undefined ? Number(b.price) : Number(trip.price),
    distance_km: b.distance_km !== undefined ? Math.round(Number(b.distance_km)) || null : trip.distance_km,
    duration_minutes: b.duration_minutes !== undefined ? Math.round(Number(b.duration_minutes)) || null : trip.duration_minutes
  };
  if (!next.origin || !next.destination) return errorResponse(res, 400, "INVALID_INPUT", "Thiếu điểm đi hoặc điểm đến");
  if (next.origin === next.destination) return errorResponse(res, 400, "INVALID_INPUT", "Điểm đi và điểm đến không được trùng nhau");
  if (isNaN(next.departure_time) || next.departure_time <= new Date()) {
    return errorResponse(res, 400, "INVALID_INPUT", "Giờ khởi hành phải ở tương lai");
  }
  if (!(next.price > 0)) return errorResponse(res, 400, "INVALID_INPUT", "Giá vé phải lớn hơn 0");
  if (!Number.isInteger(next.total_seats) || next.total_seats < 8 || next.total_seats > 60 || next.total_seats % 2 !== 0) {
    return errorResponse(res, 400, "INVALID_INPUT", "Số ghế phải là số chẵn từ 8 đến 60");
  }

  // Hỏi Booking Service ghế nào đã bán hoặc đang được giữ. Không hỏi được thì KHÔNG cho sửa (tránh làm mất ghế của khách).
  let taken = [];
  try {
    const r = await axios.get(`${process.env.BOOKING_SERVICE_URL}/bookings/trips/${trip.id}/seat-status`, { timeout: 5000 });
    taken = [...(r.data.data.sold || []), ...(r.data.data.held || [])];
  } catch (err) {
    return errorResponse(res, 503, "BOOKING_CHECK_FAILED", "Chưa kiểm tra được ghế đã đặt, vui lòng thử lại sau");
  }

  const sameMinute = (a, c) => Math.floor(new Date(a) / 60000) === Math.floor(new Date(c) / 60000);
  const routeOrTimeChanged =
    next.origin !== trip.origin || next.destination !== trip.destination || !sameMinute(next.departure_time, trip.departure_time);
  if (taken.length > 0 && routeOrTimeChanged) {
    return errorResponse(res, 409, "TRIP_HAS_BOOKINGS", "Chuyến đã có khách đặt hoặc đang giữ ghế nên không đổi được tuyến hoặc giờ khởi hành. Bạn vẫn sửa được giá, biển số, loại xe và số ghế (không bớt ghế đã có người).");
  }
  const valid = new Set(decksOf(next.bus_type, next.total_seats).flatMap((d) => d.seats));
  const orphan = taken.filter((s) => !valid.has(s));
  if (orphan.length > 0) {
    return errorResponse(res, 409, "SEAT_IN_USE", `Không thể đổi số ghế hoặc loại xe vì ghế ${orphan.join(", ")} đã có khách đặt hoặc đang giữ`);
  }

  await trip.update(next);
  res.json({ data: trip });
});

const crew = require("./crew")({ app, sequelize, DataTypes, Op, axios, Trip, errorResponse });

// Chuyến mẫu/chuyến cũ chưa có quãng đường và thời gian chạy thì điền giá trị ước tính
async function fillRouteInfo() {
  for (const t of await Trip.findAll({ where: { distance_km: null } })) {
    const info = routeInfo(t.origin, t.destination);
    if (info.distance_km) await t.update(info);
  }
}

// Gộp dữ liệu cũ (nhiều nhà xe, chuyến chưa gán) về một nhà xe
async function mergeCompany() {
  await Trip.update({ operator_id: COMPANY_ID, operator_name: COMPANY_NAME }, { where: {} });
  // Một tài khoản từng được thêm ở hai nhà xe: giữ liên kết cho một hồ sơ để không trùng khóa
  const { Employee } = sequelize.models;
  const seen = new Set();
  for (const e of await Employee.findAll({ order: [["operator_id", "ASC"], ["id", "ASC"]] })) {
    if (e.user_id && seen.has(e.user_id)) await e.update({ user_id: null });
    if (e.user_id) seen.add(e.user_id);
  }
  await Employee.update({ operator_id: COMPANY_ID }, { where: {} });
}

const PORT = process.env.PORT || 4001;

// sync() không tự thêm cột vào bảng đã có: bổ sung để DB cũ không phải reset volume
async function ensureColumns() {
  const qi = sequelize.getQueryInterface();
  const cols = await qi.describeTable("trips");
  for (const [name, attr] of Object.entries(Trip.rawAttributes)) {
    if (!cols[name]) await qi.addColumn("trips", name, { type: attr.type, allowNull: true });
  }
}

// Thử kết nối MySQL với cơ chế retry (đề phòng MySQL container chưa sẵn sàng
// hoàn toàn dù healthcheck đã báo "healthy" - tăng độ ổn định khi khởi động
// đồng thời nhiều container trên môi trường Docker Desktop / Windows).
async function startWithRetry(retries = 15, delayMs = 3000) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      await sequelize.authenticate();
      await sequelize.sync();
      await ensureColumns();
      await crew.migrate();
      await fillRouteInfo();
      await mergeCompany();
      app.listen(PORT, () => console.log("Trip Service running on port " + PORT));
      return;
    } catch (err) {
      console.log(`[startup] Chưa kết nối được MySQL (lần ${attempt}/${retries}): ${err.message}`);
      if (attempt === retries) throw err;
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
}

startWithRetry();
