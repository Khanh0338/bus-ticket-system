import React, { useState } from "react";
import { userApi, unwrapError } from "../api.js";
import { useAuth } from "../context/AuthContext.jsx";
import PageHead from "../components/PageHead.jsx";
import SavedPassengers from "../components/SavedPassengers.jsx";
import PasswordInput from "../components/PasswordInput.jsx";

const PHONE_RE = /^(0|\+84)\d{9}$/;
const inputCls = "mt-1 w-full rounded-lg border border-ink/15 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber";

export default function AccountPage() {
  const { user, login } = useAuth();
  const [profile, setProfile] = useState({ fullName: user?.fullName || "", phone: user?.phone || "" });
  const [pw, setPw] = useState({ currentPassword: "", newPassword: "", confirm: "" });
  const [pMsg, setPMsg] = useState(null);
  const [wMsg, setWMsg] = useState(null);

  async function saveProfile(e) {
    e.preventDefault(); setPMsg(null);
    if (profile.fullName.trim().length < 2) return setPMsg({ ok: false, text: "Vui lòng nhập họ và tên" });
    if (!PHONE_RE.test(profile.phone.replace(/[\s.-]/g, ""))) return setPMsg({ ok: false, text: "Số điện thoại không hợp lệ (VD: 0912345678)" });
    try {
      login(await userApi.updateMe(profile)); // lưu token và thông tin mới
      setPMsg({ ok: true, text: "Đã cập nhật thông tin cá nhân." });
    } catch (err) { setPMsg({ ok: false, text: unwrapError(err).message }); }
  }

  async function savePassword(e) {
    e.preventDefault(); setWMsg(null);
    if (pw.newPassword.length < 6) return setWMsg({ ok: false, text: "Mật khẩu mới phải có ít nhất 6 ký tự" });
    if (pw.newPassword !== pw.confirm) return setWMsg({ ok: false, text: "Nhập lại mật khẩu mới chưa khớp" });
    try {
      await userApi.changePassword({ currentPassword: pw.currentPassword, newPassword: pw.newPassword });
      setPw({ currentPassword: "", newPassword: "", confirm: "" });
      setWMsg({ ok: true, text: "Đã đổi mật khẩu." });
    } catch (err) { setWMsg({ ok: false, text: unwrapError(err).message }); }
  }

  const msg = (m) => m && <p className={`text-sm ${m.ok ? "text-teal" : "text-coral"}`}>{m.text}</p>;

  return (
    <div className="max-w-2xl mx-auto px-5 py-10">
      <PageHead eyebrow="Tài khoản" title="Tài khoản của tôi" />
      <form onSubmit={saveProfile} className="bg-paper border border-ink/10 rounded-2xl p-6 space-y-3 mb-6">
        <h2 className="font-display text-lg font-semibold">Thông tin cá nhân</h2>
        <label className="block text-sm">Email (dùng để đăng nhập, không đổi được)<input disabled value={user?.email || ""} className={inputCls + " bg-ink/5 text-ink-60"} /></label>
        <label className="block text-sm">Họ và tên<input value={profile.fullName} onChange={(e) => setProfile({ ...profile, fullName: e.target.value })} className={inputCls} /></label>
        <label className="block text-sm">Số điện thoại<input value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} inputMode="tel" placeholder="0912345678" className={inputCls} /></label>
        {msg(pMsg)}
        <button className="bg-amber text-ink font-medium rounded-lg px-6 py-2.5 text-sm hover:bg-amber-dark transition-colors">Lưu thông tin</button>
      </form>

      {user?.role === "CUSTOMER" && <SavedPassengers />}

      <form onSubmit={savePassword} className="bg-paper border border-ink/10 rounded-2xl p-6 space-y-3">
        <h2 className="font-display text-lg font-semibold">Đổi mật khẩu</h2>
        <label className="block text-sm">Mật khẩu hiện tại<PasswordInput value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} className={inputCls} /></label>
        <label className="block text-sm">Mật khẩu mới (ít nhất 6 ký tự)<PasswordInput value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} className={inputCls} /></label>
        <label className="block text-sm">Nhập lại mật khẩu mới<PasswordInput value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} className={inputCls} /></label>
        {msg(wMsg)}
        <button className="bg-ink text-paper rounded-lg px-6 py-2.5 text-sm hover:bg-ink/90">Đổi mật khẩu</button>
      </form>
    </div>
  );
}
