import React, { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { operatorApi, unwrapError } from "../api.js";
import PageHead from "../components/PageHead.jsx";
import { money, dateTime } from "../lib/format.js";

const cls = "mt-1 w-full rounded-lg border border-ink/15 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber";
const empty = { code: "", type: "PERCENT", value: 10, maxUses: "", expires: "" };

export default function OperatorCouponsPage() {
  const [list, setList] = useState(null);
  const [form, setForm] = useState(empty);
  const [error, setError] = useState(null);
  const navigate = useNavigate();
  const [notice, setNotice] = useState(useLocation().state?.notice || null); // thông báo sau khi tạo / xóa mã
  const load = useCallback(() => operatorApi.coupons().then(setList).catch((e) => setError(unwrapError(e).message)), []);
  useEffect(() => { load(); }, [load]);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e) {
    e.preventDefault(); setError(null);
    try {
      await operatorApi.createCoupon({ code: form.code, type: form.type, value: Number(form.value), maxUses: form.maxUses ? Number(form.maxUses) : null, expiresAt: form.expires ? `${form.expires}T23:59:59+07:00` : null });
      setNotice(`Đã tạo mã ${form.code.toUpperCase()}.`);
      setForm(empty);
      load();
    } catch (err) { setError(unwrapError(err).message); }
  }

  const act = (promise) => { setError(null); promise.then(load).catch((e) => setError(unwrapError(e).message)); };

  return (
    <div className="max-w-4xl mx-auto px-5 py-10">
      <PageHead eyebrow="Quản lý" title="Mã giảm giá" subtitle="Mã chỉ áp dụng cho chuyến của nhà xe. Bấm vào một mã để chỉnh sửa hoặc xóa." />
      <form onSubmit={submit} className="bg-paper border border-ink/10 rounded-2xl p-5 grid gap-3 md:grid-cols-5 items-end mb-5">
        <label className="text-sm">Mã<input required value={form.code} onChange={set("code")} placeholder="TET2027" className={cls + " font-mono uppercase"} /></label>
        <label className="text-sm">Loại<select value={form.type} onChange={set("type")} className={cls}><option value="PERCENT">Phần trăm</option><option value="AMOUNT">Số tiền</option></select></label>
        <label className="text-sm">{form.type === "PERCENT" ? "Giảm (%)" : "Giảm (đồng)"}<input required type="number" min="1" value={form.value} onChange={set("value")} className={cls} /></label>
        <label className="text-sm">Số lượt<input type="number" min="1" value={form.maxUses} onChange={set("maxUses")} placeholder="Không giới hạn" className={cls} /></label>
        <label className="text-sm">Hết hạn<input type="date" value={form.expires} onChange={set("expires")} className={cls} /></label>
        <button className="md:col-span-5 justify-self-start bg-amber text-ink font-medium rounded-lg px-5 py-2 text-sm">Tạo mã</button>
      </form>
      {notice && <p role="status" className="border border-teal text-teal rounded-xl px-4 py-3 mb-3 text-sm">✓ {notice}</p>}
      {error && <p className="text-coral text-sm mb-3">{error}</p>}
      <div className="bg-paper border border-ink/10 rounded-2xl overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="text-xs uppercase text-ink-60 border-b border-ink/10"><tr><th className="px-4 py-3">Mã</th><th className="px-4 py-3">Mức giảm</th><th className="px-4 py-3">Đã dùng</th><th className="px-4 py-3">Hết hạn</th><th className="px-4 py-3 text-right">Trạng thái</th></tr></thead>
          <tbody>
            {list?.length === 0 && <tr><td colSpan={5} className="px-4 py-6 text-ink-60">Chưa có mã nào.</td></tr>}
            {list?.map((c) => (
              <tr key={c.id} onClick={() => navigate(`/operator/coupons/${c.id}`)} className="border-t border-ink/10 cursor-pointer hover:bg-amber/10">
                <td className="px-4 py-3 font-mono font-medium"><Link to={`/operator/coupons/${c.id}`} className="hover:text-amber-dark">{c.code}</Link></td>
                <td className="px-4 py-3">{c.type === "PERCENT" ? `${Number(c.value)}%` : money(c.value)}</td>
                <td className="px-4 py-3 font-mono">{c.used}{c.max_uses ? ` / ${c.max_uses}` : ""}</td>
                <td className="px-4 py-3">{c.expires_at ? dateTime(c.expires_at) : "Không"}</td>
                <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}><button onClick={() => act(operatorApi.setCoupon(c.id, !c.active))} className={`text-xs border rounded-lg px-3 py-1.5 ${c.active ? "border-teal text-teal" : "border-ink/20 text-ink-60"}`}>{c.active ? "Đang bật (bấm để tắt)" : "Đang tắt (bấm để bật)"}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
