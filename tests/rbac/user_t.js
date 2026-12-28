const express = require("express");
const { Sequelize, DataTypes } = require("sequelize");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const app = express();
app.use(express.json());

const sequelize = new Sequelize({ dialect: "sqlite", storage: ":memory:", logging: false });

const JWT_SECRET = process.env.JWT_SECRET || "dev-secret-change-in-production";
const JWT_EXPIRES_IN = "1d"; // ngắn để đổi vai trò có hiệu lực sớm (token mang theo vai trò lúc đăng nhập)
const ROLES = ["CUSTOMER", "STAFF", "OPERATOR", "ADMIN"];

const User = sequelize.define("User", {
  full_name: DataTypes.STRING,
  email: { type: DataTypes.STRING, unique: true },
  phone: DataTypes.STRING,
  password_hash: DataTypes.STRING,
  role: { type: DataTypes.STRING, allowNull: false, defaultValue: "CUSTOMER" }
}, { tableName: "users", timestamps: true });

function errorResponse(res, status, code, message) {
  return res.status(status).json({ error: { code, message } });
}

function publicUser(u) {
  return { id: u.id, fullName: u.full_name, email: u.email, phone: u.phone, role: u.role };
}

function signToken(user) {
  return jwt.sign({ sub: user.id, email: user.email, fullName: user.full_name, role: user.role }, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
}

// POST /auth/register
const normalizePhone = (p) => String(p || "").replace(/[\s.-]/g, "");
const PHONE_RE = /^(0|\+84)\d{9}$/; // 0912345678 hoặc +84912345678
const EMAIL_RE = /^\S+@\S+\.\S+$/;

app.post("/auth/register", async (req, res) => {
  const { fullName, email, password } = req.body;
  const phone = normalizePhone(req.body.phone);
  if (!fullName || String(fullName).trim().length < 2) return errorResponse(res, 400, "INVALID_NAME", "Vui lòng nhập họ và tên");
  if (!EMAIL_RE.test(String(email || ""))) return errorResponse(res, 400, "INVALID_EMAIL", "Email không hợp lệ");
  if (!PHONE_RE.test(phone)) return errorResponse(res, 400, "INVALID_PHONE", "Số điện thoại không hợp lệ (VD: 0912345678)");
  if (!password || String(password).length < 6) return errorResponse(res, 400, "WEAK_PASSWORD", "Mật khẩu phải có ít nhất 6 ký tự");
  const existing = await User.findOne({ where: { email } });
  if (existing) {
    return errorResponse(res, 409, "EMAIL_TAKEN", "Email đã được đăng ký");
  }
  const password_hash = await bcrypt.hash(password, 10);
  // role KHÔNG lấy từ body: tự đăng ký luôn là CUSTOMER, chỉ ADMIN mới nâng quyền được
  const user = await User.create({ full_name: String(fullName).trim(), email, phone, password_hash, role: "CUSTOMER" });
  const token = signToken(user);
  res.status(201).json({ data: { token, user: publicUser(user) } });
});

// POST /auth/login
app.post("/auth/login", async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return errorResponse(res, 400, "INVALID_INPUT", "Thiếu email hoặc mật khẩu");
  }
  const user = await User.findOne({ where: { email } });
  if (!user) return errorResponse(res, 401, "INVALID_CREDENTIALS", "Email hoặc mật khẩu không đúng");

  const valid = await bcrypt.compare(password, user.password_hash);
  if (!valid) return errorResponse(res, 401, "INVALID_CREDENTIALS", "Email hoặc mật khẩu không đúng");

  const token = signToken(user);
  res.json({ data: { token, user: publicUser(user) } });
});

// GET /auth/me  (dùng để Gateway / service khác xác thực token)
app.get("/auth/me", async (req, res) => {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null;
  if (!token) return errorResponse(res, 401, "NO_TOKEN", "Thiếu token xác thực");

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    res.json({ data: { userId: payload.sub, email: payload.email, fullName: payload.fullName, role: payload.role } });
  } catch (err) {
    errorResponse(res, 401, "INVALID_TOKEN", "Token không hợp lệ hoặc đã hết hạn");
  }
});

// ---- Hồ sơ cá nhân: người dùng tự sửa họ tên, số điện thoại, đổi mật khẩu (Gateway: cần đăng nhập, id lấy từ JWT) ----
// PUT /users/me
app.put("/users/me", async (req, res) => {
  const user = await User.findByPk(req.headers["x-user-id"]);
  if (!user) return errorResponse(res, 404, "USER_NOT_FOUND", "Không tìm thấy người dùng");
  const fullName = String(req.body.fullName || "").trim();
  const phone = normalizePhone(req.body.phone);
  if (fullName.length < 2) return errorResponse(res, 400, "INVALID_NAME", "Vui lòng nhập họ và tên");
  if (!PHONE_RE.test(phone)) return errorResponse(res, 400, "INVALID_PHONE", "Số điện thoại không hợp lệ (VD: 0912345678)");
  user.full_name = fullName;
  user.phone = phone;
  await user.save();
  res.json({ data: { token: signToken(user), user: publicUser(user) } }); // token mới vì họ tên nằm trong JWT
});

// POST /users/me/password
app.post("/users/me/password", async (req, res) => {
  const user = await User.findByPk(req.headers["x-user-id"]);
  if (!user) return errorResponse(res, 404, "USER_NOT_FOUND", "Không tìm thấy người dùng");
  const { currentPassword, newPassword } = req.body || {};
  if (!currentPassword || !(await bcrypt.compare(String(currentPassword), user.password_hash))) {
    return errorResponse(res, 400, "WRONG_PASSWORD", "Mật khẩu hiện tại không đúng");
  }
  if (!newPassword || String(newPassword).length < 6) return errorResponse(res, 400, "WEAK_PASSWORD", "Mật khẩu mới phải có ít nhất 6 ký tự");
  user.password_hash = await bcrypt.hash(String(newPassword), 10);
  await user.save();
  res.json({ data: { ok: true } });
});

// GET /users/:id (gọi nội bộ bởi các service khác - VD Booking Service cần email để gửi thông báo)
app.get("/users/:id", async (req, res) => {
  const user = await User.findByPk(req.params.id);
  if (!user) return errorResponse(res, 404, "USER_NOT_FOUND", "Không tìm thấy người dùng");
  res.json({ data: { id: user.id, fullName: user.full_name, email: user.email, phone: user.phone } });
});

// ---- Quản trị người dùng: chỉ ADMIN (Gateway đã kiểm tra, service kiểm tra lại cho chắc) ----
function adminOnly(req, res, next) {
  if (req.headers["x-user-role"] !== "ADMIN") {
    return errorResponse(res, 403, "FORBIDDEN", "Chỉ quản trị viên mới được thực hiện thao tác này");
  }
  next();
}

// GET /users - danh sách người dùng
app.get("/users", adminOnly, async (req, res) => {
  const users = await User.findAll({ order: [["id", "ASC"]] });
  res.json({ data: users.map((u) => ({ ...publicUser(u), createdAt: u.createdAt })) });
});

// PATCH /users/:id/role - đổi vai trò
app.patch("/users/:id/role", adminOnly, async (req, res) => {
  const { role } = req.body;
  if (!ROLES.includes(role)) {
    return errorResponse(res, 400, "INVALID_ROLE", "Vai trò phải là một trong: " + ROLES.join(", "));
  }
  if (String(req.params.id) === String(req.headers["x-user-id"]) && role !== "ADMIN") {
    return errorResponse(res, 400, "CANNOT_DEMOTE_SELF", "Không thể tự hạ quyền của chính mình (tránh mất hết quản trị viên)");
  }
  const user = await User.findByPk(req.params.id);
  if (!user) return errorResponse(res, 404, "USER_NOT_FOUND", "Không tìm thấy người dùng");
  user.role = role;
  await user.save();
  res.json({ data: publicUser(user) });
});

// Tạo sẵn tài khoản quản trị đầu tiên từ biến môi trường (nếu chưa có), để có người cấp quyền cho người khác
async function ensureAdmin() {
  const email = process.env.ADMIN_EMAIL, password = process.env.ADMIN_PASSWORD;
  if (!email || !password) return;
  const existing = await User.findOne({ where: { email } });
  if (existing) return;
  await User.create({
    full_name: process.env.ADMIN_NAME || "Quản trị viên",
    email, role: "ADMIN", password_hash: await bcrypt.hash(password, 10)
  });
  console.log("Đã tạo tài khoản quản trị: " + email);
}

const PORT = process.env.PORT || 4005;

// Thử kết nối MySQL với cơ chế retry (đề phòng MySQL container chưa sẵn sàng
// hoàn toàn dù healthcheck đã báo "healthy" - tăng độ ổn định khi khởi động
// đồng thời nhiều container trên môi trường Docker Desktop / Windows).
async function startWithRetry(retries = 15, delayMs = 3000) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      await sequelize.authenticate();
      await sequelize.sync();
      await ensureAdmin();
      app.listen(PORT, () => console.log("User Service running on port " + PORT));
      return;
    } catch (err) {
      console.log(`[startup] Chưa kết nối được MySQL (lần ${attempt}/${retries}): ${err.message}`);
      if (attempt === retries) throw err;
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
}

startWithRetry();
