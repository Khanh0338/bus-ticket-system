import React, { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { operatorApi, unwrapError } from "../api.js";
import PageHead from "../components/PageHead.jsx";

const cls = "mt-1 w-full rounded-lg border border-ink/15 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber";
// Ngày theo giờ Việt Nam để điền vào ô chọn ngày
const vnDate = (d) => (d ? new Date(new Date(d).getTime() + 7 * 3600000).toISOString().slice(0, 10) : "");

export default function OperatorCouponEditPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [coupon, setCoupon] = useState(null);
  const [form, setForm] = useState(null);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    operatorApi.coupons().then((list) => {
      const c = list.find((x) => String(x.id) === id);
      if (!c) return setError("Không tìm thấy mã này");
      setCoupon(c);
      setForm({ type: c.type, value: Number(c.value), maxUses: c.max_uses || "", expires: vnDate(c.expires_at), active: c.active });
    }).catch((e) => setError(unwrapError(e).message));
  }, [id]);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const [saved, setSaved] = useState(false);

  async function run(action, done) {
    setError(null); setSaved(false); setSaving(true);
    try { await action(); done(); }
    catch (err) { setError(unwrapError(err).message); setSaving(false); }
  }
  function save(e) {
    e.preventDefault();
    const payload = { type: form.type, value: Number(form.value), maxUses: form.maxUses ? Number(form.maxUses) : null, active: form.active };
    if (form.expires !== vnDate(coupon.expires_at)) payload.expiresAt = form.expires ? `${form.expires}T23:59:59+07:00` : null;
    run(() => operatorApi.updateCoupon(coupon.id, payload), () => {
      // Ở lại trang, báo đã lưu và lấy giá trị mới làm mốc cho lần sửa sau
      setCoupon((c) => ({ ...c, max_uses: payload.maxUses, expires_at: payload.expiresAt !== undefined ? payload.expiresAt : c.expires_at }));
      setSaved(true); setSaving(false);
    });
  }
  const remove = () => window.confirm(`Xóa mã ${coupon.code}? Không khôi phục được.`) && run(() => operatorApi.deleteCoupon(coupon.id), () => navigate("/operator/coupons", { state: { notice: `Đã xóa mã ${coupon.code}.` } }));

  return (
    <div className="max-w-2xl mx-auto px-5 py-10">
      <PageHead back="/operator/coupons" backLabel="Danh sách mã" eyebrow="Mã giảm giá" title={coupon?.code || "Chỉnh sửa mã"}
        subtitle={coupon ? `Đã dùng ${coupon.used}${coupon.max_uses ? ` / ${coupon.max_uses}` : ""} lượt` : undefined} />
      {form && (
        <form onSubmit={save} onChange={() => setSaved(false)} className="bg-paper border border-ink/10 rounded-2xl p-5 grid gap-4 sm:grid-cols-2">
          <label className="text-sm">Loại<select value={form.type} onChange={set("type")} className={cls}><option value="PERCENT">Phần trăm</option><option value="AMOUNT">Số tiền</option></select></label>
          <label className="text-sm">{form.type === "PERCENT" ? "Giảm (%)" : "Giảm (đồng)"}<input required type="number" min="1" value={form.value} onChange={set("value")} className={cls} /></label>
          <label className="text-sm">Số lượt<input type="number" min="1" value={form.maxUses} onChange={set("maxUses")} placeholder="Không giới hạn" className={cls} /></label>
          <label className="text-sm">Hết hạn<input type="date" value={form.expires} onChange={set("expires")} className={cls} /></label>
          <label className="sm:col-span-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={form.active} onChange={(e) => setForm((f) => ({ ...f, active: e.target.checked }))} />Cho khách sử dụng mã này</label>
          <div className="sm:col-span-2 flex flex-wrap justify-between gap-3">
            <button disabled={saving} className="bg-amber text-ink font-medium rounded-lg px-5 py-2 text-sm disabled:opacity-50">Lưu thay đổi</button>
            <button type="button" onClick={remove} disabled={saving} className="border border-coral text-coral rounded-lg px-5 py-2 text-sm disabled:opacity-50">Xóa mã</button>
          </div>
        </form>
      )}
      {saved && <p role="status" className="border border-teal text-teal rounded-xl px-4 py-3 mt-3 text-sm">✓ Đã lưu thay đổi cho mã {coupon.code}.</p>}
      {error && <p className="text-coral text-sm mt-3">{error}</p>}
    </div>
  );
}
