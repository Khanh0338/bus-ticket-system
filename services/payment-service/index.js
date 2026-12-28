const express = require("express");
const { Sequelize, DataTypes } = require("sequelize");

const app = express();
app.use(express.json());

const sequelize = new Sequelize(process.env.DB_NAME, process.env.DB_USER, process.env.DB_PASS, {
  host: process.env.DB_HOST,
  dialect: "mysql",
  logging: false,
  dialectOptions: { charset: "utf8mb4" },
  define: { charset: "utf8mb4", collate: "utf8mb4_unicode_ci" }
});

const Payment = sequelize.define("Payment", {
  booking_id: DataTypes.STRING,
  amount: DataTypes.DECIMAL(10, 2),
  method: DataTypes.STRING,
  status: DataTypes.STRING,
  transaction_ref: DataTypes.STRING
}, { tableName: "payments", timestamps: true });

// Cấu hình tài khoản nhận tiền cho QR VietQR (1 dòng duy nhất, ADMIN chỉnh qua Gateway)
const PaymentSetting = sequelize.define("PaymentSetting", {
  qr_enabled: { type: DataTypes.BOOLEAN, defaultValue: true },
  bank_name: DataTypes.STRING,
  bank_bin: DataTypes.STRING(6),
  account_no: DataTypes.STRING(20),
  account_name: DataTypes.STRING,
  memo_prefix: { type: DataTypes.STRING(12), defaultValue: "BENVE" }
}, { tableName: "payment_settings", timestamps: true });

async function getSetting() {
  let row = await PaymentSetting.findOne();
  if (!row) {
    // Giá trị mẫu (số giả): ADMIN phải vào trang "Thanh toán QR" nhập tài khoản thật
    row = await PaymentSetting.create({ bank_name: "MB", bank_bin: "970422", account_no: "0000000000", account_name: "BEN VE DEMO" });
  }
  return row;
}

function publicSetting(r) {
  return { enabled: r.qr_enabled, bankName: r.bank_name, bin: r.bank_bin, accountNo: r.account_no, accountName: r.account_name, memoPrefix: r.memo_prefix };
}

// GET /settings/qr : mọi người dùng đã đăng nhập đọc được (cần để vẽ QR ở trang thanh toán)
app.get("/settings/qr", async (req, res) => res.json({ data: publicSetting(await getSetting()) }));

// PUT /settings/qr : chỉ ADMIN (Gateway đã kiểm tra vai trò)
app.put("/settings/qr", async (req, res) => {
  const { enabled, bankName, bin, accountNo, accountName, memoPrefix } = req.body || {};
  if (!/^\d{6}$/.test(String(bin || ""))) return errorResponse(res, 400, "INVALID_BIN", "Mã BIN ngân hàng phải gồm đúng 6 chữ số");
  if (!/^\d{6,19}$/.test(String(accountNo || ""))) return errorResponse(res, 400, "INVALID_ACCOUNT", "Số tài khoản phải gồm 6 đến 19 chữ số");
  if (!String(accountName || "").trim()) return errorResponse(res, 400, "INVALID_NAME", "Vui lòng nhập tên chủ tài khoản");
  const prefix = String(memoPrefix || "BENVE").replace(/[^A-Za-z0-9 ]/g, "").slice(0, 12) || "BENVE";
  const row = await getSetting();
  // Ghi nhật ký TRƯỚC khi lưu: không ghi được thì không cho đổi tài khoản nhận tiền
  const describe = (s) => `${s.qr_enabled ? "bật" : "tắt"} QR, ${s.bank_name} ${s.account_no} ${s.account_name}, tiền tố ${s.memo_prefix}`;
  const next = { qr_enabled: !!enabled, bank_name: bankName || "", account_no: String(accountNo), account_name: String(accountName).trim(), memo_prefix: prefix };
  try {
    const r = await fetch(`${process.env.USER_SERVICE_URL}/internal/audit`, {
      method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(5000),
      body: JSON.stringify({ actorId: req.headers["x-user-id"], action: "UPDATE_PAYMENT_SETTING", target: "Thanh toán QR", detail: `Trước: ${describe(row)}. Sau: ${describe(next)}` })
    });
    if (!r.ok) throw new Error("audit " + r.status);
  } catch (err) {
    return errorResponse(res, 503, "AUDIT_UNAVAILABLE", "Chưa ghi được nhật ký thao tác nên chưa lưu, vui lòng thử lại");
  }
  Object.assign(row, { qr_enabled: !!enabled, bank_name: bankName || "", bank_bin: String(bin), account_no: String(accountNo), account_name: String(accountName).trim(), memo_prefix: prefix });
  await row.save();
  res.json({ data: publicSetting(row) });
});

function errorResponse(res, status, code, message) {
  return res.status(status).json({ error: { code, message } });
}

// POST /payments  -> mô phỏng thanh toán
// body: { bookingId, amount, method, simulateFailure? }
app.post("/payments", async (req, res) => {
  const { bookingId, amount, method, simulateFailure, transactionRef } = req.body;
  if (!bookingId || !amount) {
    return errorResponse(res, 400, "INVALID_INPUT", "Thiếu bookingId hoặc amount");
  }

  // Demo: cho phép ép fail để kiểm thử luồng compensating transaction (SAGA)
  const success = !simulateFailure;
  const status = success ? "SUCCESS" : "FAILED";
  const transaction_ref = transactionRef || "TXN-" + Date.now();

  const payment = await Payment.create({
    booking_id: bookingId,
    amount,
    method: method || "MOCK_CARD",
    status,
    transaction_ref
  });

  if (!success) {
    return errorResponse(res, 402, "PAYMENT_FAILED", "Thanh toán thất bại (mô phỏng)");
  }
  res.json({ data: payment });
});

app.get("/payments/:bookingId", async (req, res) => {
  const payment = await Payment.findOne({ where: { booking_id: req.params.bookingId } });
  if (!payment) return errorResponse(res, 404, "PAYMENT_NOT_FOUND", "Không tìm thấy giao dịch");
  res.json({ data: payment });
});

const PORT = process.env.PORT || 4003;

// Thử kết nối MySQL với cơ chế retry (đề phòng MySQL container chưa sẵn sàng
// hoàn toàn dù healthcheck đã báo "healthy" - tăng độ ổn định khi khởi động
// đồng thời nhiều container trên môi trường Docker Desktop / Windows).
async function startWithRetry(retries = 15, delayMs = 3000) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      await sequelize.authenticate();
      await sequelize.sync();
      app.listen(PORT, () => console.log("Payment Service running on port " + PORT));
      return;
    } catch (err) {
      console.log(`[startup] Chưa kết nối được MySQL (lần ${attempt}/${retries}): ${err.message}`);
      if (attempt === retries) throw err;
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
}

startWithRetry();
