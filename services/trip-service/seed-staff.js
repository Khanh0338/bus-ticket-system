// Tạo nhân sự mẫu từ file danh-sach-nhan-su.csv rồi phân công tài xế, lơ xe cho các chuyến 7 ngày tới.
// Chạy:  docker compose exec trip-service node seed-staff.js
// Muốn dùng tên thật: sửa cột "Họ tên" trong file CSV TRƯỚC lần chạy đầu tiên, rồi build lại (up --build).
// Chạy lại được nhiều lần: người đã có thì bỏ qua, chuyến đã phân công thì giữ nguyên.
const fs = require("fs");
const path = require("path");
const axios = require("axios");
const { Sequelize, QueryTypes } = require("sequelize");

const DAYS = Number(process.env.SEED_DAYS || 7);
const vnDate = (d) => new Date(new Date(d).getTime() + 7 * 3600000).toISOString().slice(0, 10);
const USERS = process.env.USER_SERVICE_URL;
const ADMIN_HEADERS = { "x-user-role": "ADMIN", "x-user-id": "1" };

const sequelize = new Sequelize(process.env.DB_NAME, process.env.DB_USER, process.env.DB_PASS, {
  host: process.env.DB_HOST, dialect: "mysql", logging: false, timezone: "+07:00", dialectOptions: { charset: "utf8mb4" }
});
const select = (sql, replacements) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT });

function readPeople() {
  return fs.readFileSync(path.join(__dirname, "danh-sach-nhan-su.csv"), "utf8").replace(/^\uFEFF/, "")
    .split(/\r?\n/).slice(1).filter((l) => l.trim())
    .map((line) => {
      const [, name, phone, , position, email, password] = line.split(/[,;]/).map((x) => x.trim());
      // Excel hay bỏ số 0 đầu số điện thoại khi lưu lại
      return { name, phone: phone.startsWith("0") ? phone : "0" + phone, position, email, password };
    });
}

// Tạo tài khoản (nếu chưa có) và cấp vai trò Nhân viên. Tài xế, lơ xe, soát vé dùng chung giao diện Nhân viên
async function staffAccount(p) {
  let user;
  try {
    user = (await axios.post(`${USERS}/auth/register`, { fullName: p.name, email: p.email, phone: p.phone, password: p.password })).data.data.user;
  } catch (e) {
    if (e.response?.status !== 409) throw e;
    const all = (await axios.get(`${USERS}/users`, { headers: ADMIN_HEADERS })).data.data;
    user = all.find((u) => u.email === p.email.toLowerCase());
    if (user.role !== "CUSTOMER") return user.id;
  }
  await axios.patch(`${USERS}/users/${user.id}/role`, { role: "STAFF" }, { headers: ADMIN_HEADERS });
  return user.id;
}

async function main() {
  let added = 0;
  const people = readPeople();
  for (const p of people) {
    const userId = p.email ? await staffAccount(p) : null;
    const found = await select("SELECT id FROM employees WHERE phone = ? OR (user_id IS NOT NULL AND user_id = ?)", [p.phone, userId || 0]);
    if (found.length) {
      // Hồ sơ tạo từ trước (chưa có tài khoản): gắn tài khoản vào
      if (userId) await sequelize.query("UPDATE employees SET user_id = ? WHERE id = ? AND user_id IS NULL", { replacements: [userId, found[0].id] });
      continue;
    }
    await sequelize.query("INSERT INTO employees (operator_id, user_id, name, phone, position, active, createdAt, updatedAt) VALUES (1, ?, ?, ?, ?, 1, NOW(), NOW())",
      { replacements: [userId, p.name, p.phone, p.position] });
    added++;
  }

  const crew = await select("SELECT id, position FROM employees WHERE active = 1 AND position IN ('DRIVER','ASSISTANT') ORDER BY id");
  const trips = await select("SELECT id, departure_time, duration_minutes FROM trips WHERE status = 'ACTIVE' AND departure_time > DATE_FORMAT(NOW(), '%Y-%m-01') AND departure_time < NOW() + INTERVAL ? DAY ORDER BY departure_time, id", [DAYS]);
  const assigned = await select("SELECT a.trip_id, a.employee_id, t.departure_time, t.duration_minutes FROM trip_assignments a JOIN trips t ON t.id = a.trip_id WHERE t.status = 'ACTIVE' AND t.departure_time > DATE_FORMAT(NOW(), '%Y-%m-01') - INTERVAL 2 DAY");
  const span = (t) => { const from = new Date(t.departure_time).getTime(); return [from, from + (t.duration_minutes || 360) * 60000]; };
  const busy = new Map(crew.map((e) => [e.id, []]));
  for (const a of assigned) busy.get(a.employee_id)?.push(span(a));
  const done = new Set(assigned.map((a) => a.trip_id));

  let filled = 0, missing = 0;
  for (const trip of trips.filter((t) => !done.has(t.id))) {
    const [from, to] = span(trip);
    // Mỗi tài xế, lơ xe chỉ đi 1 chuyến một ngày và không trùng giờ với chuyến kéo qua đêm
    const free = (e) => busy.get(e.id).every(([f, t]) => vnDate(f) !== vnDate(from) && (from >= t || to <= f));
    // Ưu tiên người đang ít chuyến nhất để chia đều
    const pick = (position) => crew.filter((e) => e.position === position && free(e)).sort((a, b) => busy.get(a.id).length - busy.get(b.id).length)[0];
    const pair = [pick("DRIVER"), pick("ASSISTANT")];
    if (pair.some((e) => !e)) { missing++; continue; }
    for (const e of pair) {
      busy.get(e.id).push([from, to]);
      await sequelize.query("INSERT INTO trip_assignments (trip_id, employee_id, createdAt, updatedAt) VALUES (?, ?, NOW(), NOW())", { replacements: [trip.id, e.id] });
    }
    filled++;
  }
  console.log(`Đã thêm ${added} nhân sự. Phân công ${filled} chuyến (từ đầu tháng đến ${DAYS} ngày tới), còn ${missing} chuyến chưa đủ người.`);
}

main().catch((e) => { console.error("Lỗi tạo nhân sự:", e.response?.data?.error?.message || e.message); process.exitCode = 1; })
  .finally(() => sequelize.close());
