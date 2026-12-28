import React, { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { authApi, unwrapError } from "../api.js";
import { useAuth } from "../context/AuthContext.jsx";
import { homeFor } from "../lib/roles.js";
import PasswordInput from "../components/PasswordInput.jsx";

const PHONE_RE = /^(0|\+84)\d{9}$/;
const EMAIL_RE = /^\S+@\S+\.\S+$/;
const inputCls = "w-full rounded-lg border px-3 py-2 text-sm font-body focus:outline-none focus:ring-2 focus:ring-amber";

// Kiểm tra từng ô khi đăng ký, báo lỗi ngay dưới ô nhập
function validate(mode, f) {
  const e = {};
  if (!EMAIL_RE.test(f.email)) e.email = "Email không hợp lệ";
  if (mode === "register") {
    if (f.fullName.trim().length < 2) e.fullName = "Vui lòng nhập họ và tên";
    if (!PHONE_RE.test(f.phone.replace(/[\s.-]/g, ""))) e.phone = "Số điện thoại không hợp lệ (VD: 0912345678)";
    if (f.password.length < 6) e.password = "Mật khẩu phải có ít nhất 6 ký tự";
  } else if (!f.password) e.password = "Vui lòng nhập mật khẩu";
  return e;
}

export default function LoginPage() {
  const [mode, setMode] = useState("login"); // login | register
  const [form, setForm] = useState({ fullName: "", email: "", phone: "", password: "" });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  function update(field, value) {
    setForm((f) => ({ ...f, [field]: value }));
    setErrors((e) => ({ ...e, [field]: undefined }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);
    const errs = validate(mode, form);
    setErrors(errs);
    if (Object.keys(errs).length) return; // không gửi lên server khi dữ liệu chưa hợp lệ
    setLoading(true);
    try {
      const result = mode === "login"
        ? await authApi.login({ email: form.email, password: form.password })
        : await authApi.register({ ...form, fullName: form.fullName.trim(), phone: form.phone.replace(/[\s.-]/g, "") });
      login(result);
      const from = location.state?.from;
      navigate(from ? from.pathname + (from.search || "") : homeFor(result.user?.role), { replace: true });
    } catch (err) {
      setError(unwrapError(err).message);
    } finally {
      setLoading(false);
    }
  }

  const field = (name, props, Control = "input") => (
    <div>
      <Control
        value={form[name]}
        onChange={(e) => update(name, e.target.value)}
        className={`${inputCls} ${errors[name] ? "border-coral" : "border-ink/15"}`}
        {...props}
      />
      {errors[name] && <p className="text-coral text-xs mt-1">{errors[name]}</p>}
    </div>
  );

  return (
    <div className="max-w-sm mx-auto mt-16 px-5">
      <div className="bg-paper border border-ink/10 rounded-2xl shadow-lg shadow-ink/5 p-7">
        <h1 className="font-display text-2xl font-semibold mb-1">{mode === "login" ? "Đăng nhập" : "Tạo tài khoản"}</h1>
        <p className="text-ink-60 text-sm mb-6">{mode === "login" ? "Đăng nhập để đặt vé xe khách." : "Vài bước để bắt đầu đặt vé."}</p>

        <form onSubmit={handleSubmit} noValidate className="space-y-3">
          {mode === "register" && field("fullName", { placeholder: "Họ và tên" })}
          {field("email", { type: "email", placeholder: "Email" })}
          {mode === "register" && field("phone", { placeholder: "Số điện thoại (VD: 0912345678)", inputMode: "tel" })}
          {field("password", { placeholder: mode === "register" ? "Mật khẩu (ít nhất 6 ký tự)" : "Mật khẩu" }, PasswordInput)}

          {mode === "login" && <Link to="/forgot-password" className="block text-right text-xs text-ink-60 hover:text-amber-dark">Quên mật khẩu?</Link>}

          {error && <p className="text-coral text-sm">{error}</p>}

          <button type="submit" disabled={loading} className="w-full bg-ink text-paper font-medium rounded-lg py-2.5 text-sm hover:bg-ink/90 transition-colors disabled:opacity-50">
            {loading ? "Đang xử lý..." : mode === "login" ? "Đăng nhập" : "Đăng ký"}
          </button>
        </form>

        <button
          onClick={() => { setMode(mode === "login" ? "register" : "login"); setError(null); setErrors({}); }}
          className="w-full text-center text-sm text-ink-60 mt-4 hover:text-amber-dark transition-colors"
        >
          {mode === "login" ? "Chưa có tài khoản? Đăng ký" : "Đã có tài khoản? Đăng nhập"}
        </button>
      </div>
    </div>
  );
}
