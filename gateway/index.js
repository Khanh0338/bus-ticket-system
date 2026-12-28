const express = require("express");
const { createProxyMiddleware } = require("http-proxy-middleware");
const jwt = require("jsonwebtoken");
const cors = require("cors");

const app = express();
const JWT_SECRET = process.env.JWT_SECRET;

// Frontend (localhost:5173) và Gateway là 2 origin khác nhau nên phải bật CORS (môi trường dev/demo).
app.use(cors({ origin: true, credentials: true }));

// KHÔNG BAO GIỜ tin header danh tính do client gửi: xóa trước, chỉ Gateway mới được gắn sau khi verify JWT.
app.use((req, res, next) => {
  delete req.headers["x-user-id"];
  delete req.headers["x-user-role"];
  delete req.headers["x-operator-id"];
  delete req.headers["x-staff-position"];
  delete req.headers["x-allowed-trips"];
  next();
});

function deny(res, status, code, message) {
  return res.status(status).json({ error: { code, message } });
}

// Xác thực: verify JWT rồi gắn x-user-id, x-user-role cho service phía sau (đã nằm trong mạng nội bộ).
// Tài khoản bị khóa phải mất quyền ngay dù token còn hạn: hỏi User Service (nhớ tạm vài giây cho đỡ tốn).
const COMPANY_ID = "1";
const STATUS_TTL_MS = Number(process.env.STATUS_TTL_MS ?? 5000);
const statusCache = new Map();
async function accountStatus(userId) {
  const hit = statusCache.get(userId);
  if (hit && Date.now() - hit.at < STATUS_TTL_MS) return hit.data;
  const r = await fetch(`${process.env.USER_SERVICE_URL}/internal/users/${encodeURIComponent(userId)}/status`, { signal: AbortSignal.timeout(4000) });
  if (!r.ok) throw new Error("status " + r.status);
  const data = (await r.json()).data || {};
  statusCache.set(userId, { at: Date.now(), data });
  return data;
}

// Chức vụ của nhân viên (soát/bán vé, tài xế, lơ xe) và các chuyến được phân công, do Trip Service quản lý
const accessCache = new Map();
async function staffAccess(userId) {
  const hit = accessCache.get(userId);
  if (hit && Date.now() - hit.at < STATUS_TTL_MS) return hit.data;
  const r = await fetch(`${process.env.TRIP_SERVICE_URL}/internal/staff-access/${encodeURIComponent(userId)}`, { signal: AbortSignal.timeout(4000) });
  if (!r.ok) throw new Error("access " + r.status);
  const data = (await r.json()).data;
  if (!data?.position) throw new Error("access: thiếu chức vụ");
  accessCache.set(userId, { at: Date.now(), data });
  return data;
}

async function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null;
  if (!token) return deny(res, 401, "NO_TOKEN", "Thiếu token xác thực, vui lòng đăng nhập");
  let payload;
  try {
    payload = jwt.verify(token, JWT_SECRET);
    req.headers["x-user-id"] = String(payload.sub);
  } catch (err) {
    return deny(res, 401, "INVALID_TOKEN", "Token không hợp lệ hoặc đã hết hạn");
  }
  let status;
  try {
    status = await accountStatus(req.headers["x-user-id"]);
  } catch (err) {
    return deny(res, 503, "AUTH_UNAVAILABLE", "Chưa kiểm tra được tài khoản, vui lòng thử lại");
  }
  if (status.locked) return deny(res, 403, "ACCOUNT_LOCKED", "Tài khoản đã bị khóa, vui lòng liên hệ quản trị viên");
  // Vai trò và nhà xe lấy theo dữ liệu hiện tại, không chờ token cũ hết hạn
  const role = status.role || payload.role || "CUSTOMER";
  req.headers["x-user-role"] = role;
  // Hệ thống của một nhà xe: quản lý và nhân viên đều thuộc nhà xe đó (mã cố định)
  delete req.headers["x-operator-id"];
  const operatorId = role === "ADMIN" || role === "STAFF" ? COMPANY_ID : null;
  if (operatorId) req.headers["x-operator-id"] = String(operatorId);
  if (role === "STAFF") {
    let access;
    try {
      access = await staffAccess(req.headers["x-user-id"]);
    } catch (err) {
      return deny(res, 503, "AUTH_UNAVAILABLE", "Chưa kiểm tra được chức vụ, vui lòng thử lại");
    }
    req.headers["x-staff-position"] = access.position;
    // Tài xế, lơ xe chỉ được xem và soát chuyến mình được phân công ("0" = chưa có chuyến nào)
    if (access.position !== "CHECKER") req.headers["x-allowed-trips"] = (access.tripIds || []).join(",") || "0";
  }
  next();
}

// Phân quyền: phải đăng nhập VÀ có một trong các vai trò được liệt kê.
function requireRole(...roles) {
  return (req, res, next) =>
    requireAuth(req, res, () =>
      roles.includes(req.headers["x-user-role"])
        ? next()
        : deny(res, 403, "FORBIDDEN", "Bạn không có quyền thực hiện thao tác này")
    );
}

// Nhân viên nhưng phải đúng chức vụ
const requirePosition = (...positions) => (req, res, next) =>
  requireRole("STAFF")(req, res, () =>
    positions.includes(req.headers["x-staff-position"])
      ? next()
      : deny(res, 403, "WRONG_POSITION", "Chức vụ của bạn không được thực hiện thao tác này")
  );

const proxy = (target, from, to) =>
  createProxyMiddleware({ target, changeOrigin: true, pathRewrite: { ["^" + from]: to } });

// --- Đăng ký / đăng nhập: công khai ---
app.use("/api/auth", proxy(process.env.USER_SERVICE_URL, "/api/auth", "/auth"));

// --- Quản trị người dùng: chỉ ADMIN ---
app.use("/api/admin/users", requireRole("ADMIN"), proxy(process.env.USER_SERVICE_URL, "/api/admin/users", "/users"));

// --- Quản lý chuyến của nhà xe (chuyến của tôi, lặp lại, hủy, dời) và chuyến cần soát của nhân viên ---
app.use("/api/operator/schedule", requireRole("ADMIN"), proxy(process.env.TRIP_SERVICE_URL, "/api/operator/schedule", "/operator/trips"));
app.use("/api/staff/boarding", requireRole("STAFF"), proxy(process.env.TRIP_SERVICE_URL, "/api/staff/boarding", "/trips/boarding"));
// --- Quầy vé và chấm công (nhân viên), nhân sự và phân công (nhà xe) ---
app.use("/api/staff/counter-trips", requirePosition("CHECKER"), proxy(process.env.TRIP_SERVICE_URL, "/api/staff/counter-trips", "/trips/counter"));
app.use("/api/staff/counter", requirePosition("CHECKER"), proxy(process.env.BOOKING_SERVICE_URL, "/api/staff/counter", "/counter"));
app.use("/api/staff/me", requireRole("STAFF"), proxy(process.env.TRIP_SERVICE_URL, "/api/staff/me", "/staff/me"));
app.use("/api/staff/schedule", requireRole("STAFF"), proxy(process.env.TRIP_SERVICE_URL, "/api/staff/schedule", "/staff/schedule"));
app.use("/api/staff/salary", requireRole("STAFF"), proxy(process.env.TRIP_SERVICE_URL, "/api/staff/salary", "/staff/salary"));
app.use("/api/admin/pay", requireRole("ADMIN"), proxy(process.env.TRIP_SERVICE_URL, "/api/admin/pay", "/admin/pay"));
app.use("/api/staff/attendance", requireRole("STAFF"), proxy(process.env.TRIP_SERVICE_URL, "/api/staff/attendance", "/staff/attendance"));
app.use("/api/operator/crew", requireRole("ADMIN"), proxy(process.env.TRIP_SERVICE_URL, "/api/operator/crew", "/operator/crew"));
// --- Mã giảm giá, tỉ lệ lấp đầy: chỉ ADMIN ---
app.use("/api/operator/coupons", requireRole("ADMIN"), proxy(process.env.BOOKING_SERVICE_URL, "/api/operator/coupons", "/operator/coupons"));
app.use("/api/operator/occupancy", requireRole("ADMIN"), proxy(process.env.BOOKING_SERVICE_URL, "/api/operator/occupancy", "/operator/occupancy"));
// --- Quản trị: đối soát hoàn tiền, nhật ký ---
app.use("/api/admin/finance", requireRole("ADMIN"), proxy(process.env.BOOKING_SERVICE_URL, "/api/admin/finance", "/admin/finance"));
app.use("/api/admin/audit", requireRole("ADMIN"), proxy(process.env.USER_SERVICE_URL, "/api/admin/audit", "/audit"));

// --- Chuyến xe: ai cũng xem được; tạo/sửa chỉ QUẢN LÝ (ADMIN) ---
app.use(
  "/api/trips",
  (req, res, next) => (req.method === "GET" ? next() : requireRole("ADMIN")(req, res, next)),
  proxy(process.env.TRIP_SERVICE_URL, "/api/trips", "/trips")
);

// --- Nhà xe xem hành khách của chuyến (có số điện thoại, email): chỉ ADMIN ---
app.use("/api/operator/trips", requireRole("ADMIN"), proxy(process.env.BOOKING_SERVICE_URL, "/api/operator/trips", "/operator/trips"));

// --- Nhân viên soát vé xem danh sách lên xe (không có SĐT, email): chỉ STAFF ---
app.use("/api/staff/trips", requireRole("STAFF"), proxy(process.env.BOOKING_SERVICE_URL, "/api/staff/trips", "/staff/trips"));

// --- Trạng thái ghế: công khai (chỉ lộ số ghế, không lộ người đặt). Phải khai báo trước /api/bookings. ---
app.use("/api/bookings/trips", proxy(process.env.BOOKING_SERVICE_URL, "/api/bookings/trips", "/bookings/trips"));

// --- Đặt vé: chỉ KHÁCH HÀNG (CUSTOMER); service tự kiểm tra chủ đơn qua x-user-id ---
app.use("/api/bookings", requireRole("CUSTOMER"), proxy(process.env.BOOKING_SERVICE_URL, "/api/bookings", "/bookings"));

// --- Vé: chỉ mở đúng các route cần thiết, còn lại chặn (POST /tickets/issue là nội bộ) ---
app.use(
  "/api/tickets",
  (req, res, next) => {
    if (req.method === "GET" && req.path === "/lookup") return next(); // tra cứu công khai theo mã vé
    if (req.method === "GET" && /^\/by-booking\/[^/]+$/.test(req.path)) return requireRole("CUSTOMER")(req, res, next);
    if (req.method === "POST" && /^\/[^/]+\/(check-in|no-show|undo-no-show)$/.test(req.path)) {
      return requirePosition("ASSISTANT")(req, res, next); // soát vé: chỉ lơ xe, trên chuyến của mình
    }
    return deny(res, 403, "FORBIDDEN_ROUTE", "Route này không được phép truy cập từ bên ngoài");
  },
  proxy(process.env.TICKET_SERVICE_URL, "/api/tickets", "/tickets")
);

// --- Hồ sơ cá nhân: ai đăng nhập cũng sửa được hồ sơ của chính mình (id lấy từ JWT, không nhận từ client) ---
app.use("/api/users/me", requireAuth, proxy(process.env.USER_SERVICE_URL, "/api/users/me", "/users/me"));

// --- Thống kê và hóa đơn: chỉ quản lý ---
app.use("/api/reports", requireRole("ADMIN"), proxy(process.env.BOOKING_SERVICE_URL, "/api/reports", "/reports"));

// --- Webhook ngân hàng (SePay): công khai, KHÔNG dùng JWT; Booking Service tự kiểm tra khóa bí mật BANK_WEBHOOK_KEY ---
app.post("/api/webhooks/bank", proxy(process.env.BOOKING_SERVICE_URL, "/api/webhooks/bank", "/webhooks/bank"));

// --- Cấu hình QR thanh toán: đọc cần đăng nhập, sửa chỉ ADMIN (chỉ mở đúng route này của Payment Service) ---
app.get("/api/payment-settings", requireAuth, proxy(process.env.PAYMENT_SERVICE_URL, "/api/payment-settings", "/settings/qr"));
app.use("/api/admin/payment-settings", requireRole("ADMIN"), proxy(process.env.PAYMENT_SERVICE_URL, "/api/admin/payment-settings", "/settings/qr"));

// Payment và Notification là dịch vụ NỘI BỘ: chỉ Booking Service gọi, không mở ra qua Gateway.

app.get("/health", (req, res) => res.json({ status: "ok" }));

const PORT = process.env.PORT || 8080;
app.listen(PORT, () => console.log(`API Gateway running on port ${PORT}`));
