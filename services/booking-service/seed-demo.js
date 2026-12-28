// Tạo hóa đơn mẫu cho 14 ngày gần đây (vé bán tại quầy, không gửi email).
// Chạy:  docker compose exec booking-service node seed-demo.js
// Chạy lại không tạo trùng.
const axios = require("axios");
const { randomUUID } = require("crypto");
const { Sequelize, QueryTypes } = require("sequelize");

const COUNT = Number(process.env.DEMO_INVOICES || 40);
const SELF = `http://localhost:${process.env.PORT || 4002}`;
const sequelize = new Sequelize(process.env.DB_NAME, process.env.DB_USER, process.env.DB_PASS, {
  host: process.env.DB_HOST, dialect: "mysql", logging: false, dialectOptions: { charset: "utf8mb4" }
});
const NAMES = ["Nguyễn Thị Mai", "Trần Văn Bình", "Lê Thu Hà", "Phạm Minh Tuấn", "Võ Ngọc Lan", "Đặng Quốc Huy", "Bùi Thanh Trúc", "Hồ Gia Bảo", "Đỗ Hải Yến", "Phan Đức Anh"];

// Chuyến ĐÃ CHẠY cũng phải có khách: ghi hóa đơn lùi ngày (bán vài tiếng trước giờ chạy) để biểu đồ doanh thu khớp với lịch chạy
async function seedHistory() {
  const past = (await axios.get(`${process.env.TRIP_SERVICE_URL}/trips/by-operator/1`)).data.data
    .filter((t) => t.status === "ACTIVE" && new Date(t.departure_time) < Date.now());
  let made = 0;
  for (const trip of past) {
    const [{ n }] = await sequelize.query("SELECT COUNT(*) AS n FROM bookings WHERE trip_id = ?", { replacements: [trip.id], type: QueryTypes.SELECT });
    if (Number(n)) continue;
    let seat = 1;
    for (let j = 0; j < 4 + (trip.id % 3); j++) {
      const seats = (trip.id + j) % 3 === 0 ? [`A${seat++}`, `A${seat++}`] : [`A${seat++}`];
      const id = randomUUID();
      const name = NAMES[(trip.id + j * 3) % NAMES.length], phone = `0944${String((trip.id * 10 + j) % 1000000).padStart(6, "0")}`;
      const amount = Number(trip.price) * seats.length, method = j % 4 === 0 ? "COUNTER_TRANSFER" : "CASH";
      const sold = new Date(Math.min(Date.now(), new Date(trip.departure_time).getTime() - (2 + j) * 3600000));
      const ymd = sold.toLocaleDateString("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" }).replace(/-/g, "");
      await sequelize.transaction(async (transaction) => {
        const run = (sql, replacements) => sequelize.query(sql, { replacements, transaction });
        await run("INSERT INTO bookings (id, trip_id, seat_numbers, user_id, contact_name, contact_phone, total_amount, status, channel, sold_by, createdAt, updatedAt) VALUES (?, ?, ?, '1', ?, ?, ?, 'CONFIRMED', 'COUNTER', '1', ?, ?)",
          [id, trip.id, seats.join(","), name, phone, amount, sold, sold]);
        await run("INSERT INTO invoices (invoice_no, channel, sold_by, booking_id, customer_name, customer_phone, trip_id, route, departure_time, bus_type, bus_plate, seats, seat_count, unit_price, amount, payment_method, issued_at, createdAt, updatedAt) VALUES (?, 'COUNTER', '1', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
          [`HD${ymd}-${id.slice(0, 6).toUpperCase()}`, id, name, phone, trip.id, `${trip.origin} → ${trip.destination}`, new Date(trip.departure_time), trip.bus_type, trip.bus_plate, seats.join(", "), seats.length, trip.price, amount, method, sold, sold, sold]);
      });
      made++;
    }
  }
  console.log(`Đã tạo ${made} hóa đơn cho ${past.length} chuyến đã chạy.`);
  return past.length;
}

async function main() {
  const [{ n }] = await sequelize.query("SELECT COUNT(*) AS n FROM bookings WHERE contact_phone LIKE '0911000%' AND status = 'CONFIRMED'", { type: QueryTypes.SELECT });
  const trips = (await axios.get(`${process.env.TRIP_SERVICE_URL}/trips`)).data.data
    .filter((t) => new Date(t.departure_time) > Date.now() + 86400000);
  if (!trips.length) throw new Error("Chưa có chuyến sắp chạy, hãy chạy seed-routes.js trước");
  const headers = { "x-user-id": "1", "x-user-role": "STAFF", "x-operator-id": "1" };
  let made = 0;
  // Có chuyến đã chạy thì doanh thu quá khứ lấy từ chúng; chưa có (cài mới) mới tạo hóa đơn lùi ngày cho chuyến sắp chạy
  const hasHistory = await seedHistory();
  for (let i = Number(n); !hasHistory && i < COUNT; i++) {
    const trip = trips[(i * 17) % trips.length];
    const prefix = "A";
    const first = 1 + (i % 8);
    const seatNumbers = i % 3 === 0 ? [prefix + first, prefix + (first + 1)] : [prefix + first];
    try {
      const { data } = await axios.post(`${SELF}/counter/sell`, {
        tripId: trip.id, seatNumbers, contactName: NAMES[i % NAMES.length], contactPhone: `0911000${String(i).padStart(3, "0")}`,
        method: i % 4 === 0 ? "COUNTER_TRANSFER" : "CASH"
      }, { headers });
      // Lùi ngày bán để báo cáo có số liệu nhiều ngày
      const when = new Date(Date.now() - (i % 14) * 86400000 - (i % 5) * 60000);
      const id = data.data.booking.id;
      await sequelize.query("UPDATE bookings SET createdAt = ? WHERE id = ?", { replacements: [when, id] });
      await sequelize.query("UPDATE invoices SET issued_at = ? WHERE booking_id = ?", { replacements: [when, id] });
      made++;
    } catch (e) {
      console.log(`Bỏ qua một vé: ${e.response?.data?.error?.message || e.message}`);
    }
  }
  console.log(`Đã tạo ${made} hóa đơn mẫu (tổng cộng ${Number(n) + made}).`);
  await seedCoupons();
  await seedPassengers(headers);
  await seedRefunds(headers);
  await seedFill(headers);
  await seedShifts();
}

// Phân ngày làm 7 ngày tới cho nhân viên soát / bán vé. Ngày đã phân rồi thì bỏ qua.
async function seedShifts() {
  const api = `${process.env.TRIP_SERVICE_URL}/operator/crew`;
  const headers = { "x-user-id": "1", "x-operator-id": "1" };
  let made = 0;
  for (let i = 0; i < 7; i++) {
    const date = new Date(Date.now() + 7 * 3600000 + i * 86400000).toISOString().slice(0, 10);
    const day = (await axios.get(`${api}/day?date=${date}`, { headers })).data.data;
    const sellers = day.employees.filter((e) => e.position === "CHECKER" && e.active);
    for (const e of sellers) {
      if (day.attendance.some((a) => a.employee_id === e.id)) continue;
      await axios.post(`${api}/attendance`, { employeeId: e.id, date, action: "assign" }, { headers });
      made++;
    }
  }
  console.log(`Đã phân ${made} ngày làm cho 7 ngày tới.`);
}

async function seedCoupons() {
  const admin = { "x-user-id": "1", "x-user-role": "ADMIN", "x-operator-id": "1" };
  const list = [["CHAOBAN", "PERCENT", 10, 100], ["TET2027", "PERCENT", 20, 200], ["SINHVIEN", "PERCENT", 15, null], ["CUOITUAN", "PERCENT", 5, 50], ["GIAM500", "AMOUNT", 500, 100]];
  let made = 0;
  for (const [code, type, value, maxUses] of list) {
    try {
      await axios.post(`${SELF}/operator/coupons`, { code, type, value, maxUses, expiresAt: "2027-12-31T23:59:00+07:00" }, { headers: admin });
      made++;
    } catch (e) {
      if (e.response?.data?.error?.code !== "CODE_TAKEN") console.log(`Không tạo được mã ${code}: ${e.response?.data?.error?.message || e.message}`);
    }
  }
  console.log(`Đã tạo ${made} mã giảm giá.`);
}

const upcoming = async () => (await axios.get(`${process.env.TRIP_SERVICE_URL}/trips`)).data.data
  .filter((t) => new Date(t.departure_time) > Date.now() + 10 * 60000)
  .sort((a, b) => new Date(a.departure_time) - new Date(b.departure_time));

async function sell(headers, trip, seatNumbers, contactName, contactPhone) {
  const { data } = await axios.post(`${SELF}/counter/sell`, { tripId: trip.id, seatNumbers, contactName, contactPhone, method: "CASH" }, { headers });
  return data.data.booking.id;
}

// Khách chờ lên xe cho các chuyến trong 36 giờ tới, để thử màn hình soát vé. Chạy lại vào hôm sau sẽ thêm cho chuyến mới.
async function seedPassengers(headers) {
  let made = 0;
  const near = (await upcoming()).filter((t) => new Date(t.departure_time) < Date.now() + 36 * 3600000);
  for (const [k, trip] of near.entries()) {
    const [{ n }] = await sequelize.query("SELECT COUNT(*) AS n FROM bookings WHERE trip_id = ? AND contact_phone LIKE '0922000%'", { replacements: [trip.id], type: QueryTypes.SELECT });
    if (Number(n)) continue;
    for (const [j, seats] of [["A5"], ["A7", "A8"]].entries()) {
      try {
        await sell(headers, trip, seats, NAMES[(k + j * 3) % NAMES.length], `0922000${String((k * 2 + j) % 1000).padStart(3, "0")}`);
        made++;
      } catch (e) { /* ghế đã có người thì bỏ qua */ }
    }
  }
  console.log(`Đã thêm ${made} vé chờ lên xe cho ${near.length} chuyến sắp chạy.`);
}

// Mỗi chuyến trong 7 ngày tới có sẵn 9-10 ghế đã bán. Chạy lại chỉ bù cho chuyến còn thiếu.
async function seedFill(headers) {
  const near = (await upcoming()).filter((t) => new Date(t.departure_time) < Date.now() + 7 * 86400000);
  const seatsAll = ["A", "B"].flatMap((floor) => Array.from({ length: 12 }, (_, i) => `${floor}${i + 1}`));
  let made = 0;
  for (const trip of near) {
    const taken = new Set((await axios.get(`${SELF}/bookings/trips/availability?ids=${trip.id}`)).data.data[trip.id]);
    const target = 9 + (trip.id % 2);
    const free = seatsAll.filter((s) => !taken.has(s));
    for (let j = 0; taken.size < target && free.length; j++) {
      const seats = free.splice(0, j % 3 === 0 ? Math.min(2, target - taken.size) : 1);
      try {
        const id = await sell(headers, trip, seats, NAMES[(trip.id + j * 3) % NAMES.length], `0955${String((trip.id * 20 + j) % 1000000).padStart(6, "0")}`);
        // Rải giờ bán ra mấy ngày trước để hóa đơn và doanh thu không dồn hết vào lúc chạy lệnh
        const when = new Date(Date.now() - ((trip.id + j) % 4) * 86400000 - ((trip.id * 7 + j * 53) % 600) * 60000);
        await sequelize.query("UPDATE bookings SET createdAt = ? WHERE id = ?", { replacements: [when, id] });
        await sequelize.query("UPDATE invoices SET issued_at = ? WHERE booking_id = ?", { replacements: [when, id] });
        seats.forEach((s) => taken.add(s));
        made++;
      } catch (e) { /* ghế không hợp lệ với loại xe hoặc vừa có người mua thì thử ghế khác */ }
    }
  }
  console.log(`Đã thêm ${made} đơn cho ${near.length} chuyến trong 7 ngày tới (mỗi chuyến 9-10 ghế).`);
}

// Phiếu hoàn tiền mẫu.
// Ghi thẳng vào database để không gửi email.
async function seedRefunds(headers) {
  const [{ n }] = await sequelize.query("SELECT COUNT(*) AS n FROM bookings WHERE contact_phone LIKE '0933000%'", { type: QueryTypes.SELECT });
  const trips = await upcoming();
  const after = (hours) => trips.filter((t) => new Date(t.departure_time) > Date.now() + hours * 3600000);
  const list = [
    ["Lê Thị Hồng", 8 * 24, 15], ["Trần Quốc Nam", 6 * 24, 15],
    ["Phạm Thu Trang", 48, 20], ["Nguyễn Văn Phúc", 2, 30]
  ];
  let made = 0;
  for (let i = Number(n); i < list.length; i++) {
    const [name, hours, percent] = list[i];
    const trip = after(hours)[0];
    if (!trip) continue;
    try {
      const id = await sell(headers, trip, i % 2 ? ["A10", "A11"] : ["A12"], name, `0933000${String(i).padStart(3, "0")}`);
      const [booking] = await sequelize.query("SELECT user_id, total_amount FROM bookings WHERE id = ?", { replacements: [id], type: QueryTypes.SELECT });
      // Hủy luôn mã QR như khi khách hủy thật, để vé đã hủy không soát lên xe được
      await axios.post(`${process.env.TICKET_SERVICE_URL || "http://ticket-service:4004"}/tickets/by-booking/${id}/void`, {}, { timeout: 5000 });
      const paid = Number(booking.total_amount), fee = Math.round((paid * percent) / 100), now = new Date();
      await sequelize.transaction(async (transaction) => {
        const run = (sql, replacements) => sequelize.query(sql, { replacements, transaction });
        await run("UPDATE bookings SET status = 'CANCELLED', cancelled_at = ?, cancel_reason = 'Khách hủy vé' WHERE id = ?", [now, id]);
        await run("UPDATE invoices SET status = 'CANCELLED', refunded_amount = ? WHERE booking_id = ?", [paid - fee, id]);
        await run("INSERT INTO refunds (booking_id, user_id, source, amount, fee, status, createdAt, updatedAt) VALUES (?, ?, 'CANCEL', ?, ?, 'PENDING', ?, ?)",
          [id, booking.user_id, paid - fee, fee, now, now]);
      });
      made++;
    } catch (e) {
      console.log(`Bỏ qua một yêu cầu hoàn: ${e.response?.data?.error?.message || e.message}`);
    }
  }
  console.log(`Đã tạo ${made} phiếu hoàn tiền mẫu.`);
}

main().catch((e) => { console.error("Lỗi tạo dữ liệu mẫu:", e.message); process.exitCode = 1; }).finally(() => sequelize.close());
