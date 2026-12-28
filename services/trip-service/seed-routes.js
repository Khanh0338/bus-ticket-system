// Tạo dữ liệu chuyến xe mẫu: 30 tuyến (15 cặp đi - về), các chuyến trong 14 ngày tới.
// Chạy:  docker compose exec trip-service node seed-routes.js
// Chạy lại được nhiều lần: chuyến đã có (cùng tuyến, cùng giờ) thì bỏ qua, chỉ bù những ngày còn thiếu.
const { Sequelize, QueryTypes } = require("sequelize");
const axios = require("axios");

const DAYS = Number(process.env.SEED_DAYS || 14);
const PAST = Number(process.env.SEED_PAST || 0); // tạo thêm số ngày đã qua (để bảng công có dữ liệu)
const COMPANY_NAME = process.env.COMPANY_NAME || "Nhà xe Quốc Khánh";

// Bản demo: mỗi ngày đúng 10 chuyến (5 tuyến đi - về), vừa đủ cho 10 tài xế và 10 lơ xe, mỗi người 1 chuyến/ngày
// [điểm đi, điểm đến, km, phút, loại xe, số ghế, giá, các giờ chạy chiều đi, các giờ chạy chiều về, biển số]
const PAIRS = [
  ["TP.HCM", "Đà Lạt", 310, 450, "Limousine 34 phòng", 34, 2500, ["07:00"], ["14:00"], "51B-100"],
  ["TP.HCM", "Nha Trang", 430, 450, "Limousine 24 phòng đôi", 24, 3000, ["08:00"], ["13:00"], "51B-101"],
  ["TP.HCM", "Vũng Tàu", 100, 150, "Limousine 28 ghế", 28, 2000, ["09:00"], ["15:00"], "51B-102"],
  ["TP.HCM", "Cần Thơ", 170, 210, "Limousine 28 ghế", 28, 2000, ["10:00"], ["18:00"], "51B-103"],
  ["TP.HCM", "Phan Thiết", 200, 240, "Limousine 34 phòng", 34, 2500, ["21:00"], ["23:00"], "51B-105"]
];

const sequelize = new Sequelize(process.env.DB_NAME, process.env.DB_USER, process.env.DB_PASS, {
  host: process.env.DB_HOST, dialect: "mysql", logging: false, timezone: "+07:00", dialectOptions: { charset: "utf8mb4" }
});

// Ngày theo giờ Việt Nam, cách hôm nay i ngày
const vnDay = (i) => new Date(Date.now() + 7 * 3600000 + i * 86400000).toISOString().slice(0, 10);

// Chuyến sắp chạy còn dùng loại xe cũ và CHƯA có ai đặt/giữ chỗ thì chuyển sang 2 dòng xe mới
async function convertOld() {
  const old = await sequelize.query(
    "SELECT id, bus_type FROM trips WHERE status = 'ACTIVE' AND departure_time > ? AND bus_type IN ('Giường nằm', 'Limousine', 'Ghế ngồi')",
    { replacements: [new Date()], type: QueryTypes.SELECT });
  let changed = 0, kept = 0;
  for (const t of old) {
    const r = await axios.get(`${process.env.BOOKING_SERVICE_URL}/bookings/trips/${t.id}/seat-status`, { timeout: 5000 });
    if (r.data.data.sold.length || r.data.data.held.length) { kept++; continue; }
    const [type, seats] = t.bus_type === "Giường nằm" ? ["Limousine 34 phòng", 34] : ["Limousine 28 ghế", 28];
    await sequelize.query("UPDATE trips SET bus_type = ?, total_seats = ? WHERE id = ?", { replacements: [type, seats, t.id] });
    changed++;
  }
  console.log(`Đổi ${changed} chuyến sang dòng xe mới (giữ nguyên ${kept} chuyến đã có khách).`);
}

(async () => {
  await convertOld();
  let added = 0, skipped = 0;
  for (const [a, b, km, minutes, type, seats, price, go, back, plate] of PAIRS) {
    for (const [origin, destination, times, dir] of [[a, b, go, 1], [b, a, back, 2]]) {
      for (let i = -PAST; i < DAYS; i++) {
        for (const [n, time] of times.entries()) {
          // Lưu chuỗi giờ Việt Nam: truyền kiểu Date vào câu SQL thuần sẽ bị ghi theo giờ UTC, lệch 7 tiếng
          const departure = `${vnDay(i)} ${time}:00`;
          if (!PAST && new Date(`${vnDay(i)}T${time}:00+07:00`) <= new Date()) continue;
          const found = await sequelize.query(
            "SELECT id FROM trips WHERE origin = ? AND destination = ? AND departure_time = ? LIMIT 1",
            { replacements: [origin, destination, departure], type: QueryTypes.SELECT });
          if (found.length) { skipped++; continue; }
          await sequelize.query(
            "INSERT INTO trips (origin, destination, departure_time, bus_plate, bus_type, total_seats, price, status, operator_id, operator_name, distance_km, duration_minutes) VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE', 1, ?, ?, ?)",
            { replacements: [origin, destination, departure, `${plate}.${dir}${n}`, type, seats, price, COMPANY_NAME, km, minutes] });
          added++;
        }
      }
    }
  }
  // Giá demo 2.000 - 3.000đ cho mọi chuyến sắp chạy, để thử thanh toán QR thật không tốn tiền
  await sequelize.query("UPDATE trips SET price = CASE bus_type WHEN 'Limousine 28 ghế' THEN 2000 WHEN 'Limousine 24 phòng đôi' THEN 3000 ELSE 2500 END WHERE status = 'ACTIVE' AND departure_time > NOW()");
  console.log(`Đã thêm ${added} chuyến cho ${PAIRS.length * 2} tuyến (bỏ qua ${skipped} chuyến đã có).`);
  await sequelize.close();
})().catch((e) => { console.error("Lỗi tạo dữ liệu:", e.message); process.exit(1); });
