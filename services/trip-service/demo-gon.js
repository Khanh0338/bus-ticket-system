// Làm gọn dữ liệu để demo: mỗi ngày 10 chuyến, 2 nhân viên, 10 tài xế, 10 lơ xe, mỗi người 1 chuyến/ngày.
// XÓA toàn bộ chuyến xe, vé, đơn đặt, hóa đơn, phiếu hoàn, đánh giá và chấm công cũ.
// GIỮ tài khoản khách hàng, quản lý, tài khoản bạn tự tạo, mã giảm giá và cấu hình thanh toán.
// Chạy:  docker compose exec trip-service node demo-gon.js XOA
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const { Sequelize, QueryTypes } = require("sequelize");

if (process.argv[2] !== "XOA") {
  console.log("Lệnh này XÓA toàn bộ chuyến, vé và hóa đơn cũ. Nếu chắc chắn, chạy: node demo-gon.js XOA");
  process.exit(1);
}

// Script dọn dữ liệu demo nên truy cập thẳng các database trên cùng máy chủ MySQL
const sequelize = new Sequelize(process.env.DB_NAME, process.env.DB_USER, process.env.DB_PASS, {
  host: process.env.DB_HOST, dialect: "mysql", logging: false, timezone: "+07:00", dialectOptions: { charset: "utf8mb4" }
});
const run = (sql, replacements) => sequelize.query(sql, { replacements });
const select = (sql, replacements) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT });
const seed = (file, env) => execFileSync("node", [path.join(__dirname, file)], { stdio: "inherit", env: { ...process.env, ...env } });
const vnDay = (i) => new Date(Date.now() + 7 * 3600000 + i * 86400000).toISOString().slice(0, 10);

(async () => {
  for (const table of ["bookings_db.bank_transactions", "bookings_db.exchanges", "bookings_db.refunds", "bookings_db.reviews", "bookings_db.invoices",
    "bookings_db.bookings", "payments_db.payments", "tickets_db.tickets", "trips_db.trip_assignments", "trips_db.attendance", "trips_db.trips"]) {
    await run(`DELETE FROM ${table}`);
  }

  // Bỏ nhân sự mẫu thừa (chỉ tài khoản @benve.local không còn trong file danh sách)
  const emails = fs.readFileSync(path.join(__dirname, "danh-sach-nhan-su.csv"), "utf8").split(/\r?\n/).slice(1)
    .filter((l) => l.trim()).map((l) => l.split(/[,;]/)[5].trim().toLowerCase());
  const extra = await select("SELECT id FROM users_db.users WHERE role = 'STAFF' AND email LIKE '%@benve.local' AND email NOT IN (?)", [emails]);
  const ids = extra.map((u) => u.id);
  if (ids.length) {
    await run("DELETE FROM trips_db.employees WHERE user_id IN (?)", [ids]);
    await run("DELETE FROM users_db.users WHERE id IN (?)", [ids]);
  }
  console.log(`Đã xóa dữ liệu cũ và ${ids.length} tài khoản nhân sự thừa.`);
  await sequelize.close();

  seed("seed-routes.js", { SEED_PAST: "7" });
  seed("seed-staff.js", { SEED_DAYS: "14" });

  // Hai nhân viên soát / bán vé có công 7 ngày vừa qua và hôm nay
  const again = new Sequelize(process.env.DB_NAME, process.env.DB_USER, process.env.DB_PASS, { host: process.env.DB_HOST, dialect: "mysql", logging: false });
  const checkers = await again.query("SELECT id FROM employees WHERE position = 'CHECKER' AND active = 1", { type: QueryTypes.SELECT });
  for (const e of checkers) {
    for (let i = -7; i <= 0; i++) {
      await again.query("INSERT IGNORE INTO attendance (employee_id, work_date, shift, absent, createdAt, updatedAt) VALUES (?, ?, 'DAY', 0, NOW(), NOW())", { replacements: [e.id, vnDay(i)] });
    }
  }
  await again.close();
  console.log("Xong. Chạy tiếp: docker compose exec booking-service node seed-demo.js");
})().catch((e) => { console.error("Lỗi làm gọn dữ liệu:", e.message); process.exit(1); });
