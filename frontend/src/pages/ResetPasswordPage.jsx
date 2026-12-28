import React, { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { authApi, unwrapError } from "../api.js";
import PasswordInput from "../components/PasswordInput.jsx";

export default function ResetPasswordPage() {
  const [query] = useSearchParams();
  const [pw, setPw] = useState({ password: "", confirm: "" });
  const [done, setDone] = useState(false);
  const [error, setError] = useState(null);
  const cls = "w-full rounded-lg border border-ink/15 px-3 py-2 text-sm";

  async function submit(e) {
    e.preventDefault(); setError(null);
    if (pw.password.length < 6) return setError("Mật khẩu phải có ít nhất 6 ký tự");
    if (pw.password !== pw.confirm) return setError("Nhập lại mật khẩu chưa khớp");
    try { await authApi.resetPassword({ token: query.get("token"), password: pw.password }); setDone(true); }
    catch (err) { setError(unwrapError(err).message); }
  }

  return (
    <div className="max-w-sm mx-auto mt-16 px-5">
      <div className="bg-paper border border-ink/10 rounded-2xl shadow-lg shadow-ink/5 p-7">
        <h1 className="font-display text-2xl font-semibold mb-4">Đặt mật khẩu mới</h1>
        {done ? <p className="text-teal text-sm">Đã đổi mật khẩu. Bạn có thể đăng nhập bằng mật khẩu mới.</p> : (
          <form onSubmit={submit} className="space-y-3">
            <PasswordInput placeholder="Mật khẩu mới" value={pw.password} onChange={(e) => setPw({ ...pw, password: e.target.value })} className={cls} />
            <PasswordInput placeholder="Nhập lại mật khẩu mới" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} className={cls} />
            {error && <p className="text-coral text-sm">{error}</p>}
            <button className="w-full bg-ink text-paper rounded-lg py-2.5 text-sm">Lưu mật khẩu</button>
          </form>
        )}
        <Link to="/login" className="block text-center text-sm text-ink-60 mt-4 hover:text-amber-dark">← Đăng nhập</Link>
      </div>
    </div>
  );
}
