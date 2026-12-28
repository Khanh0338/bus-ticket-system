import React, { useState } from "react";
import { Link } from "react-router-dom";
import { authApi, unwrapError } from "../api.js";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  async function submit(e) {
    e.preventDefault(); setError(null); setMsg(null); setLoading(true);
    try { setMsg((await authApi.forgotPassword(email)).message); }
    catch (err) { setError(unwrapError(err).message); }
    finally { setLoading(false); }
  }

  return (
    <div className="max-w-sm mx-auto mt-16 px-5">
      <div className="bg-paper border border-ink/10 rounded-2xl shadow-lg shadow-ink/5 p-7">
        <h1 className="font-display text-2xl font-semibold mb-1">Quên mật khẩu</h1>
        <p className="text-ink-60 text-sm mb-5">Nhập email đã đăng ký, chúng tôi sẽ gửi link đặt mật khẩu mới.</p>
        <form onSubmit={submit} className="space-y-3">
          <input type="email" required placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full rounded-lg border border-ink/15 px-3 py-2 text-sm" />
          {error && <p className="text-coral text-sm">{error}</p>}
          {msg && <p className="text-teal text-sm">{msg}</p>}
          <button disabled={loading} className="w-full bg-ink text-paper rounded-lg py-2.5 text-sm disabled:opacity-50">{loading ? "Đang gửi..." : "Gửi link"}</button>
        </form>
        <Link to="/login" className="block text-center text-sm text-ink-60 mt-4 hover:text-amber-dark">← Đăng nhập</Link>
      </div>
    </div>
  );
}
