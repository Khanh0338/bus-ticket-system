const express = require("express");
const { Sequelize, DataTypes, Op } = require("sequelize");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");

const app = express();
app.use(express.json());

const sequelize = new Sequelize(
  process.env.DB_NAME,
  process.env.DB_USER,
  process.env.DB_PASS,
  {
    host: process.env.DB_HOST,
    dialect: "mysql",
    logging: false,
    dialectOptions: { charset: "utf8mb4" },
    define: { charset: "utf8mb4", collate: "utf8mb4_unicode_ci" },
  },
);

const JWT_SECRET = process.env.JWT_SECRET || "dev-secret-change-in-production";
const JWT_EXPIRES_IN = "1d"; // ngắn để đổi vai trò có hiệu lực sớm (token mang theo vai trò lúc đăng nhập)
const ROLES = ["CUSTOMER", "STAFF", "ADMIN"];

const User = sequelize.define(
  "User",
  {
    full_name: DataTypes.STRING,
    email: { type: DataTypes.STRING, unique: true },
    phone: DataTypes.STRING,
    password_hash: DataTypes.STRING,
    role: {
      type: DataTypes.STRING,
      allowNull: false,
      defaultValue: "CUSTOMER",
    },
    locked: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    operator_id: DataTypes.INTEGER, // cột cũ từ bản nhiều nhà xe, không còn dùng
    reset_hash: DataTypes.STRING(64),
    reset_expires: DataTypes.DATE,
  },
  { tableName: "users", timestamps: true },
);

// Hành khách thường đi của một khách hàng (để đặt nhanh)
const SavedPassenger = sequelize.define(
  "SavedPassenger",
  { user_id: DataTypes.INTEGER, name: DataTypes.STRING(100), phone: DataTypes.STRING(15) },
  { tableName: "saved_passengers", timestamps: true },
);

// Nhật ký thao tác nhạy cảm: chỉ thêm, không có API sửa/xóa
const AuditLog = sequelize.define(
  "AuditLog",
  { actor_id: DataTypes.INTEGER, actor_name: DataTypes.STRING, action: DataTypes.STRING(40), target: DataTypes.STRING, detail: DataTypes.TEXT },
  { tableName: "audit_logs", timestamps: true, updatedAt: false },
);

async function audit(actorId, action, target, detail, options) {
  const actor = actorId ? await User.findByPk(actorId) : null;
  await AuditLog.create({ actor_id: actorId || null, actor_name: actor ? `${actor.full_name} (${actor.email})` : null, action, target: String(target || "").slice(0, 250), detail: String(detail || "").slice(0, 2000) }, options);
}

function errorResponse(res, status, code, message) {
  return res.status(status).json({ error: { code, message } });
}

function publicUser(u) {
  return {
    id: u.id,
    fullName: u.full_name,
    email: u.email,
    phone: u.phone,
    role: u.role,
  };
}
const adminUser = (u) => ({ ...publicUser(u), locked: !!u.locked, operatorId: u.operator_id, createdAt: u.createdAt });

function signToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      fullName: user.full_name,
      role: user.role,
    },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES_IN },
  );
}

// POST /auth/register
const normalizePhone = (p) => String(p || "").replace(/[\s.-]/g, "");
const PHONE_RE = /^(0|\+84)\d{9}$/; // 0912345678 hoặc +84912345678
const EMAIL_RE = /^\S+@\S+\.\S+$/;
// Chuẩn hóa email: bỏ khoảng trắng 2 đầu và đổi về chữ thường (email không phân biệt hoa/thường trên thực tế)
const normalizeEmail = (e) =>
  String(e || "")
    .trim()
    .toLowerCase();

app.post("/auth/register", async (req, res) => {
  const { fullName, password } = req.body;
  const email = normalizeEmail(req.body.email);
  const phone = normalizePhone(req.body.phone);
  if (!fullName || String(fullName).trim().length < 2)
    return errorResponse(res, 400, "INVALID_NAME", "Vui lòng nhập họ và tên");
  if (!EMAIL_RE.test(email))
    return errorResponse(res, 400, "INVALID_EMAIL", "Email không hợp lệ");
  if (!PHONE_RE.test(phone))
    return errorResponse(
      res,
      400,
      "INVALID_PHONE",
      "Số điện thoại không hợp lệ (VD: 0912345678)",
    );
  if (!password || String(password).length < 6)
    return errorResponse(
      res,
      400,
      "WEAK_PASSWORD",
      "Mật khẩu phải có ít nhất 6 ký tự",
    );
  const existing = await User.findOne({ where: { email } });
  if (existing) {
    return errorResponse(
      res,
      409,
      "EMAIL_TAKEN",
      "Email này đã được đăng ký (email không phân biệt chữ hoa/thường). Hãy đăng nhập hoặc dùng email khác.",
    );
  }
  const password_hash = await bcrypt.hash(password, 10);
  // role KHÔNG lấy từ body: tự đăng ký luôn là CUSTOMER, chỉ ADMIN mới nâng quyền được
  const user = await User.create({
    full_name: String(fullName).trim(),
    email,
    phone,
    password_hash,
    role: "CUSTOMER",
  });
  const token = signToken(user);
  res.status(201).json({ data: { token, user: publicUser(user) } });
});

// POST /auth/login
app.post("/auth/login", async (req, res) => {
  const { password } = req.body;
  const email = normalizeEmail(req.body.email);
  if (!email || !password) {
    return errorResponse(
      res,
      400,
      "INVALID_INPUT",
      "Thiếu email hoặc mật khẩu",
    );
  }
  const user = await User.findOne({ where: { email } });
  if (!user)
    return errorResponse(
      res,
      401,
      "INVALID_CREDENTIALS",
      "Email hoặc mật khẩu không đúng",
    );

  const valid = await bcrypt.compare(password, user.password_hash);
  if (!valid)
    return errorResponse(
      res,
      401,
      "INVALID_CREDENTIALS",
      "Email hoặc mật khẩu không đúng",
    );

  if (user.locked)
    return errorResponse(res, 403, "ACCOUNT_LOCKED", "Tài khoản đã bị khóa, vui lòng liên hệ quản trị viên");

  const token = signToken(user);
  res.json({ data: { token, user: publicUser(user) } });
});

// ---- Quên mật khẩu: gửi link có hạn 30 phút qua email (Notification Service) ----
const sha256 = (v) => crypto.createHash("sha256").update(v).digest("hex");
const RESET_TTL_MS = 30 * 60 * 1000;

app.post("/auth/forgot-password", async (req, res) => {
  const email = normalizeEmail(req.body.email);
  if (!EMAIL_RE.test(email)) return errorResponse(res, 400, "INVALID_EMAIL", "Email không hợp lệ");
  // Luôn trả cùng một câu để không lộ email nào đã đăng ký
  res.json({ data: { message: "Nếu email đã đăng ký, chúng tôi vừa gửi link đặt lại mật khẩu (hiệu lực 30 phút)." } });
  try {
    const user = await User.findOne({ where: { email } });
    if (!user || user.locked) return;
    // Mỗi phút tối đa 1 email cho một tài khoản
    if (user.reset_expires && new Date(user.reset_expires).getTime() - RESET_TTL_MS > Date.now() - 60 * 1000) return;
    const token = crypto.randomBytes(32).toString("hex");
    await user.update({ reset_hash: sha256(token), reset_expires: new Date(Date.now() + RESET_TTL_MS) });
    const link = `${process.env.FRONTEND_URL || "http://localhost:5173"}/reset-password?token=${token}`;
    const r = await fetch(`${process.env.NOTIFICATION_SERVICE_URL}/notifications/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ channel: "EMAIL", to: user.email, subject: "Đặt lại mật khẩu Nhà xe Quốc Khánh", message: `Mở link sau để đặt mật khẩu mới (hiệu lực 30 phút): ${link}\nNếu bạn không yêu cầu, hãy bỏ qua email này.` }),
    });
    if (!r.ok) console.error("[forgot-password] gửi email thất bại:", r.status);
  } catch (err) {
    console.error("[forgot-password]", err.message);
  }
});

app.post("/auth/reset-password", async (req, res) => {
  const { token, password } = req.body || {};
  if (!password || String(password).length < 6)
    return errorResponse(res, 400, "WEAK_PASSWORD", "Mật khẩu phải có ít nhất 6 ký tự");
  const hash = sha256(String(token || ""));
  const password_hash = await bcrypt.hash(String(password), 10);
  // Cập nhật có điều kiện: mỗi link chỉ dùng được đúng 1 lần
  const [n] = await User.update(
    { password_hash, reset_hash: null, reset_expires: null },
    { where: { reset_hash: hash, reset_expires: { [Op.gt]: new Date() }, locked: false } },
  );
  if (!n) return errorResponse(res, 400, "INVALID_RESET_TOKEN", "Link đặt lại mật khẩu không hợp lệ hoặc đã hết hạn");
  res.json({ data: { ok: true } });
});

// ---- Nội bộ: Gateway hỏi trạng thái tài khoản; các service khác ghi nhật ký ----
app.get("/internal/users/:id/status", async (req, res) => {
  const user = await User.findByPk(req.params.id);
  if (!user) return res.json({ data: { locked: true } });
  res.json({ data: { locked: !!user.locked, role: user.role, operatorId: user.operator_id, fullName: user.full_name } });
});
app.post("/internal/audit", async (req, res) => {
  const { actorId, action, target, detail } = req.body || {};
  if (!action) return errorResponse(res, 400, "INVALID_INPUT", "Thiếu action");
  await audit(actorId, action, target, detail);
  res.status(201).json({ data: { ok: true } });
});

// GET /auth/me  (dùng để Gateway / service khác xác thực token)
app.get("/auth/me", async (req, res) => {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null;
  if (!token)
    return errorResponse(res, 401, "NO_TOKEN", "Thiếu token xác thực");

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    res.json({
      data: {
        userId: payload.sub,
        email: payload.email,
        fullName: payload.fullName,
        role: payload.role,
      },
    });
  } catch (err) {
    errorResponse(
      res,
      401,
      "INVALID_TOKEN",
      "Token không hợp lệ hoặc đã hết hạn",
    );
  }
});

// ---- Hồ sơ cá nhân: người dùng tự sửa họ tên, số điện thoại, đổi mật khẩu (Gateway: cần đăng nhập, id lấy từ JWT) ----
// PUT /users/me
app.put("/users/me", async (req, res) => {
  const user = await User.findByPk(req.headers["x-user-id"]);
  if (!user)
    return errorResponse(
      res,
      404,
      "USER_NOT_FOUND",
      "Không tìm thấy người dùng",
    );
  const fullName = String(req.body.fullName || "").trim();
  const phone = normalizePhone(req.body.phone);
  if (fullName.length < 2)
    return errorResponse(res, 400, "INVALID_NAME", "Vui lòng nhập họ và tên");
  if (!PHONE_RE.test(phone))
    return errorResponse(
      res,
      400,
      "INVALID_PHONE",
      "Số điện thoại không hợp lệ (VD: 0912345678)",
    );
  user.full_name = fullName;
  user.phone = phone;
  await user.save();
  res.json({ data: { token: signToken(user), user: publicUser(user) } }); // token mới vì họ tên nằm trong JWT
});

// POST /users/me/password
app.post("/users/me/password", async (req, res) => {
  const user = await User.findByPk(req.headers["x-user-id"]);
  if (!user)
    return errorResponse(
      res,
      404,
      "USER_NOT_FOUND",
      "Không tìm thấy người dùng",
    );
  const { currentPassword, newPassword } = req.body || {};
  if (
    !currentPassword ||
    !(await bcrypt.compare(String(currentPassword), user.password_hash))
  ) {
    return errorResponse(
      res,
      400,
      "WRONG_PASSWORD",
      "Mật khẩu hiện tại không đúng",
    );
  }
  if (!newPassword || String(newPassword).length < 6)
    return errorResponse(
      res,
      400,
      "WEAK_PASSWORD",
      "Mật khẩu mới phải có ít nhất 6 ký tự",
    );
  user.password_hash = await bcrypt.hash(String(newPassword), 10);
  await user.save();
  res.json({ data: { ok: true } });
});

// ---- Hành khách thường đi ----
app.get("/users/me/passengers", async (req, res) => {
  const list = await SavedPassenger.findAll({ where: { user_id: req.headers["x-user-id"] || 0 }, order: [["id", "ASC"]] });
  res.json({ data: list });
});
app.post("/users/me/passengers", async (req, res) => {
  const userId = req.headers["x-user-id"];
  if (!userId) return errorResponse(res, 401, "NO_USER", "Vui lòng đăng nhập");
  const name = String(req.body.name || "").trim();
  const phone = normalizePhone(req.body.phone);
  if (name.length < 2 || name.length > 100) return errorResponse(res, 400, "INVALID_NAME", "Vui lòng nhập họ và tên");
  if (!PHONE_RE.test(phone)) return errorResponse(res, 400, "INVALID_PHONE", "Số điện thoại không hợp lệ (VD: 0912345678)");
  if ((await SavedPassenger.count({ where: { user_id: userId } })) >= 10)
    return errorResponse(res, 400, "LIMIT_REACHED", "Chỉ lưu tối đa 10 hành khách");
  res.status(201).json({ data: await SavedPassenger.create({ user_id: userId, name, phone }) });
});
app.delete("/users/me/passengers/:id", async (req, res) => {
  const n = await SavedPassenger.destroy({ where: { id: req.params.id, user_id: req.headers["x-user-id"] || 0 } });
  if (!n) return errorResponse(res, 404, "NOT_FOUND", "Không tìm thấy hành khách");
  res.json({ data: { ok: true } });
});

// GET /users/:id (gọi nội bộ bởi các service khác - VD Booking Service cần email để gửi thông báo)
app.get("/users/:id", async (req, res) => {
  const user = await User.findByPk(req.params.id);
  if (!user)
    return errorResponse(
      res,
      404,
      "USER_NOT_FOUND",
      "Không tìm thấy người dùng",
    );
  res.json({
    data: {
      id: user.id,
      fullName: user.full_name,
      email: user.email,
      phone: user.phone,
      role: user.role,
    },
  });
});

// ---- Quản trị người dùng: chỉ ADMIN (Gateway đã kiểm tra, service kiểm tra lại cho chắc) ----
function adminOnly(req, res, next) {
  if (req.headers["x-user-role"] !== "ADMIN") {
    return errorResponse(
      res,
      403,
      "FORBIDDEN",
      "Chỉ quản trị viên mới được thực hiện thao tác này",
    );
  }
  next();
}

// GET /users - danh sách người dùng
app.get("/users", adminOnly, async (req, res) => {
  const users = await User.findAll({ order: [["id", "ASC"]] });
  res.json({ data: users.map(adminUser) });
});

// POST /users/staff - quản trị tạo tài khoản rồi cấp cho nhân viên (nhân viên không tự đăng ký)
app.post("/users/staff", adminOnly, async (req, res) => {
  const fullName = String(req.body.fullName || "").trim();
  const email = normalizeEmail(req.body.email);
  const phone = normalizePhone(req.body.phone);
  const password = String(req.body.password || "");
  if (fullName.length < 2) return errorResponse(res, 400, "INVALID_NAME", "Vui lòng nhập họ và tên");
  if (!EMAIL_RE.test(email)) return errorResponse(res, 400, "INVALID_EMAIL", "Email không hợp lệ");
  if (!PHONE_RE.test(phone)) return errorResponse(res, 400, "INVALID_PHONE", "Số điện thoại không hợp lệ (VD: 0912345678)");
  if (password.length < 6) return errorResponse(res, 400, "WEAK_PASSWORD", "Mật khẩu phải có ít nhất 6 ký tự");
  if (await User.findOne({ where: { email } }))
    return errorResponse(res, 409, "EMAIL_TAKEN", "Email này đã có tài khoản, hãy dùng email khác cho nhân viên");
  const password_hash = await bcrypt.hash(password, 10);
  const user = await sequelize.transaction(async (transaction) => {
    const created = await User.create({ full_name: fullName, email, phone, password_hash, role: "STAFF" }, { transaction });
    await audit(req.headers["x-user-id"], "CREATE_STAFF", email, fullName, { transaction });
    return created;
  });
  res.status(201).json({ data: publicUser(user) });
});

// PATCH /users/:id/password - quản trị đặt lại mật khẩu cho nhân viên (không xem được mật khẩu cũ)
app.patch("/users/:id/password", adminOnly, async (req, res) => {
  const password = String(req.body.password || "");
  if (password.length < 6) return errorResponse(res, 400, "WEAK_PASSWORD", "Mật khẩu phải có ít nhất 6 ký tự");
  const user = await User.findByPk(req.params.id);
  if (!user) return errorResponse(res, 404, "USER_NOT_FOUND", "Không tìm thấy người dùng");
  if (user.role !== "STAFF") return errorResponse(res, 403, "NOT_STAFF", "Chỉ đặt lại được mật khẩu của nhân viên");
  const password_hash = await bcrypt.hash(password, 10);
  await sequelize.transaction(async (transaction) => {
    await user.update({ password_hash, reset_hash: null, reset_expires: null }, { transaction });
    await audit(req.headers["x-user-id"], "RESET_STAFF_PASSWORD", user.email, "", { transaction });
  });
  res.json({ data: publicUser(user) });
});

// PATCH /users/:id/lock - khóa / mở khóa tài khoản
app.patch("/users/:id/lock", adminOnly, async (req, res) => {
  const locked = req.body.locked === true;
  if (String(req.params.id) === String(req.headers["x-user-id"]))
    return errorResponse(res, 400, "CANNOT_LOCK_SELF", "Không thể khóa tài khoản của chính mình");
  const user = await User.findByPk(req.params.id);
  if (!user) return errorResponse(res, 404, "USER_NOT_FOUND", "Không tìm thấy người dùng");
  await sequelize.transaction(async (transaction) => {
    await user.update({ locked, reset_hash: null, reset_expires: null }, { transaction });
    await audit(req.headers["x-user-id"], locked ? "LOCK_USER" : "UNLOCK_USER", user.email, "", { transaction });
  });
  res.json({ data: adminUser(user) });
});

// GET /audit?date=YYYY-MM-DD&action=&page= : nhật ký theo ngày (giờ VN), 20 dòng mỗi trang
app.get("/audit", adminOnly, async (req, res) => {
  const { date, action } = req.query;
  const where = {};
  if (action) where.action = String(action);
  if (date) {
    const start = new Date(`${date}T00:00:00+07:00`);
    if (isNaN(start)) return errorResponse(res, 400, "INVALID_DATE", "Ngày không hợp lệ");
    where.createdAt = { [Op.gte]: start, [Op.lt]: new Date(start.getTime() + 86400000) };
  }
  const pageSize = 20;
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const { rows, count } = await AuditLog.findAndCountAll({ where, order: [["id", "DESC"]], limit: pageSize, offset: (page - 1) * pageSize });
  res.json({ data: { items: rows, total: count, page, pageSize } });
});

// PATCH /users/:id/role - đổi vai trò
app.patch("/users/:id/role", adminOnly, async (req, res) => {
  const { role } = req.body;
  if (!ROLES.includes(role)) {
    return errorResponse(
      res,
      400,
      "INVALID_ROLE",
      "Vai trò phải là một trong: " + ROLES.join(", "),
    );
  }
  if (
    String(req.params.id) === String(req.headers["x-user-id"]) &&
    role !== "ADMIN"
  ) {
    return errorResponse(
      res,
      400,
      "CANNOT_DEMOTE_SELF",
      "Không thể tự hạ quyền của chính mình (tránh mất hết quản trị viên)",
    );
  }
  const user = await User.findByPk(req.params.id);
  if (!user)
    return errorResponse(
      res,
      404,
      "USER_NOT_FOUND",
      "Không tìm thấy người dùng",
    );
  const before = user.role;
  user.role = role;
  await sequelize.transaction(async (transaction) => {
    await user.save({ transaction });
    if (before !== role) await audit(req.headers["x-user-id"], "CHANGE_ROLE", user.email, `${before} → ${role}`, { transaction });
  });
  res.json({ data: publicUser(user) });
});

// sync() không tự thêm cột vào bảng đã có: bổ sung để DB cũ không phải reset volume
async function ensureColumns(Model) {
  const qi = sequelize.getQueryInterface();
  const table = Model.getTableName();
  const cols = await qi.describeTable(table);
  for (const [name, attr] of Object.entries(Model.rawAttributes)) {
    if (!cols[name]) await qi.addColumn(table, name, { type: attr.type, allowNull: attr.allowNull !== false, defaultValue: attr.defaultValue });
  }
}

// Bản cũ có nhiều nhà xe với vai trò OPERATOR. Nay chỉ còn một nhà xe: chuyển các tài khoản đó thành quản lý.
async function mergeOperators() {
  const [n] = await User.update({ role: "ADMIN" }, { where: { role: "OPERATOR" } });
  if (n) console.log(`Đã chuyển ${n} tài khoản nhà xe thành quản lý`);
}

// Tạo sẵn tài khoản quản trị đầu tiên từ biến môi trường (nếu chưa có), để có người cấp quyền cho người khác
async function ensureAdmin() {
  const email = process.env.ADMIN_EMAIL,
    password = process.env.ADMIN_PASSWORD;
  if (!email || !password) return;
  const existing = await User.findOne({ where: { email } });
  if (existing) return;
  await User.create({
    full_name: process.env.ADMIN_NAME || "Quản trị viên",
    email,
    role: "ADMIN",
    password_hash: await bcrypt.hash(password, 10),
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
      await ensureColumns(User);
      await mergeOperators();
      await ensureAdmin();
      app.listen(PORT, () =>
        console.log("User Service running on port " + PORT),
      );
      return;
    } catch (err) {
      console.log(
        `[startup] Chưa kết nối được MySQL (lần ${attempt}/${retries}): ${err.message}`,
      );
      if (attempt === retries) throw err;
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
}

startWithRetry();
