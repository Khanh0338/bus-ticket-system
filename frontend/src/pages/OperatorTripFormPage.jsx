import { BUS_TYPES, FIXED_SEATS } from "../lib/seats.js";
import React, { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { tripApi, unwrapError } from "../api.js";
import ConfirmDialog from "../components/ConfirmDialog.jsx";
import PlaceInput from "../components/PlaceInput.jsx";
import PageHead from "../components/PageHead.jsx";

const empty = { origin: "", destination: "", departure: "", bus_type: "Limousine 34 phòng", total_seats: 34, price: "", bus_plate: "", repeat: "none", repeatCount: 7, distance_km: "", duration_hours: "" };
const inputCls = "mt-1 w-full rounded-lg border border-ink/15 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber";
// "YYYY-MM-DDTHH:mm" theo giờ Việt Nam cho ô datetime-local
const LABELS = { origin: "Điểm đi", destination: "Điểm đến", departure: "Giờ khởi hành", bus_type: "Loại xe", total_seats: "Số chỗ", price: "Giá vé", bus_plate: "Biển số", distance_km: "Quãng đường (km)", duration_hours: "Thời gian chạy (giờ)" };
const toLocalInput = (d) => new Date(d).toLocaleString("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" }).replace(" ", "T").slice(0, 16);

export default function OperatorTripFormPage() {
  const { tripId } = useParams();
  const editing = !!tripId;
  const navigate = useNavigate();
  const [form, setForm] = useState(empty);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(editing);
  const [msg, setMsg] = useState(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [original, setOriginal] = useState(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!editing) return;
    tripApi.get(tripId).then((t) => {
      const loaded = ({ ...empty, distance_km: t.distance_km || "", duration_hours: t.duration_minutes ? Math.round(t.duration_minutes / 6) / 10 : "", origin: t.origin, destination: t.destination, departure: toLocalInput(t.departure_time), bus_type: t.bus_type, total_seats: t.total_seats, price: Number(t.price), bus_plate: t.bus_plate || "" });
      setForm(loaded); setOriginal(loaded);
      setLoading(false);
    }).catch((e) => { setError(unwrapError(e).message); setLoading(false); });
  }, [editing, tripId]);

  const set = (k) => (e) => { setMsg(null); setForm((f) => ({ ...f, [k]: e.target.value })); };

  const changes = original ? Object.keys(LABELS).filter((k) => String(original[k]) !== String(form[k])) : [];

  function submit(e) {
    e.preventDefault(); setError(null);
    if (editing && changes.length === 0) setMsg("Bạn chưa thay đổi gì.");
    else setConfirm(true); // hỏi lại trước khi tạo hoặc sửa
  }

  async function save() {
    setBusy(true);
    const payload = {
      origin: form.origin.trim(), destination: form.destination.trim(),
      departure_time: `${form.departure}:00+07:00`, // giờ Việt Nam
      ...(editing ? {} : { repeat: form.repeat, repeatCount: Number(form.repeatCount) }),
      ...(form.distance_km ? { distance_km: Number(form.distance_km) } : {}),
      ...(form.duration_hours ? { duration_minutes: Math.round(Number(form.duration_hours) * 60) } : {}),
      bus_type: form.bus_type, total_seats: Number(form.total_seats), price: Number(form.price), bus_plate: form.bus_plate.trim()
    };
    try {
      if (editing) {
        await tripApi.update(tripId, payload);
        setSaved(true);
      } else {
        const created = await tripApi.create(payload);
        navigate(`/operator/trips/${created.id}`);
      }
    } catch (err) { setError(unwrapError(err).message); }
    setBusy(false); setConfirm(false);
  }

  if (loading) return <p className="max-w-3xl mx-auto px-5 py-16 text-ink-60 text-sm">Đang tải...</p>;

  return (
    <div className="max-w-3xl mx-auto px-5 py-10">
      <PageHead eyebrow={editing ? `Chuyến #${tripId}` : "Quản lý"} title={editing ? "Sửa thông tin chuyến" : "Tạo chuyến mới"} />
      {editing && (
        <p className="text-sm text-ink-60 bg-amber/10 border border-amber/30 rounded-xl px-4 py-3 mb-4">
          Nếu chuyến đã có khách đặt thì không đổi được tuyến và giờ khởi hành ở đây (đổi giờ thì dùng “Dời chuyến” ở trang Tổng quan để khách được báo). Giá mới chỉ áp dụng cho khách đặt sau. Số ghế không được bớt ghế đã có người đặt.
        </p>
      )}
      {saved && (
        <ConfirmDialog noCancel title="Đã lưu thay đổi" confirmLabel="Xem chuyến" onConfirm={() => navigate(`/operator/trips/${tripId}`)}>
          <p className="text-teal">✓ Thông tin chuyến #{tripId} đã được cập nhật.</p>
        </ConfirmDialog>
      )}
      {confirm && editing && (
        <ConfirmDialog title="Bạn có muốn lưu thay đổi không?" confirmLabel="Có, lưu" busy={busy} onConfirm={save} onCancel={() => setConfirm(false)}>
          {changes.map((k) => <p key={k}>{LABELS[k]}: <span className="line-through text-ink-60">{String(original[k]).replace("T", " ") || "trống"}</span> → <b>{String(form[k]).replace("T", " ") || "trống"}</b></p>)}
        </ConfirmDialog>
      )}
      {confirm && !editing && (
        <ConfirmDialog title="Bạn có muốn tạo chuyến không?" confirmLabel="Có, tạo chuyến" busy={busy} onConfirm={save} onCancel={() => setConfirm(false)}>
          <p><b>{form.origin} → {form.destination}</b></p>
          <p>{new Date(`${form.departure}:00+07:00`).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" })} · {form.bus_type}</p>
          <p>Giá vé {Number(form.price).toLocaleString("vi-VN")}đ · {form.total_seats} chỗ</p>
          {form.repeat !== "none" && <p>Lặp {form.repeat === "daily" ? "hằng ngày" : "hằng tuần"}: tổng {form.repeatCount} chuyến</p>}
        </ConfirmDialog>
      )}
      <form onSubmit={submit} className="bg-paper border border-ink/10 rounded-2xl p-6 grid gap-4 md:grid-cols-2">
        <label className="text-sm">Điểm đi<PlaceInput kind="origin" required value={form.origin} onChange={(v) => set("origin")({ target: { value: v } })} className={inputCls} /></label>
        <label className="text-sm">Điểm đến<PlaceInput kind="destination" required value={form.destination} onChange={(v) => set("destination")({ target: { value: v } })} className={inputCls} /></label>
        <label className="text-sm">Giờ khởi hành<input required type="datetime-local" value={form.departure} onChange={set("departure")} className={inputCls} /></label>
        <label className="text-sm">Loại xe
          <select value={form.bus_type} onChange={(e) => { setMsg(null); setForm((f) => ({ ...f, bus_type: e.target.value, total_seats: FIXED_SEATS[e.target.value] || f.total_seats })); }} className={inputCls}>
            {[...new Set([...BUS_TYPES, form.bus_type])].map((x) => <option key={x}>{x}</option>)}
          </select>
        </label>
        <label className="text-sm">Số chỗ<input required type="number" disabled={!!FIXED_SEATS[form.bus_type]} value={form.total_seats} onChange={set("total_seats")} className={inputCls} /></label>
        <label className="text-sm">Giá vé (đồng)<input required type="number" value={form.price} onChange={set("price")} className={inputCls} /></label>
        <label className="text-sm md:col-span-2">Biển số xe<input required value={form.bus_plate} onChange={set("bus_plate")} className={inputCls} /></label>
        <label className="text-sm">Quãng đường (km)<input type="number" min="1" value={form.distance_km} onChange={set("distance_km")} placeholder="Tự điền với tuyến quen" className={inputCls} /></label>
        <label className="text-sm">Thời gian chạy (giờ)<input type="number" min="0.5" step="0.1" value={form.duration_hours} onChange={set("duration_hours")} placeholder="Tự điền với tuyến quen" className={inputCls} /></label>
        {!editing && (
          <>
            <label className="text-sm">Lặp lại
              <select value={form.repeat} onChange={set("repeat")} className={inputCls}>
                <option value="none">Chỉ một chuyến</option><option value="daily">Hằng ngày</option><option value="weekly">Hằng tuần</option>
              </select>
            </label>
            {form.repeat !== "none" && <label className="text-sm">Tổng số chuyến (tối đa 60)<input required type="number" min="2" max="60" value={form.repeatCount} onChange={set("repeatCount")} className={inputCls} /></label>}
          </>
        )}
        {error && <p className="md:col-span-2 text-coral text-sm">{error}</p>}
        {msg && <p className="md:col-span-2 text-teal text-sm">{msg}</p>}
        <div className="md:col-span-2 flex gap-3">
          <button className="bg-amber text-ink font-medium rounded-lg px-6 py-2.5 text-sm hover:bg-amber-dark transition-colors">{editing ? "Lưu thay đổi" : "Tạo chuyến"}</button>
          {!editing && <button type="button" onClick={() => navigate("/operator/trips")} className="border border-ink/20 rounded-lg px-5 py-2.5 text-sm hover:border-amber">Hủy</button>}
        </div>
      </form>
    </div>
  );
}
