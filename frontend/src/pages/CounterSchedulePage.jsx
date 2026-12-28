import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { staffApi, bookingApi, unwrapError } from "../api.js";
import PlaceInput from "../components/PlaceInput.jsx";
import PageHead from "../components/PageHead.jsx";
import Pager from "../components/Pager.jsx";
import { money } from "../lib/format.js";
import { vnDay, hm, duration, inputCls } from "../lib/day.js";
import { dmy } from "../lib/period.js";
import { match } from "../lib/search.js";

export default function CounterSchedulePage() {
  const navigate = useNavigate();
  const [trips, setTrips] = useState(null);
  const [taken, setTaken] = useState({});
  const [f, setF] = useState({ from: "", to: "", date: "" });
  const [page, setPage] = useState(1);
  const [error, setError] = useState(null);
  const set = (k) => (e) => { setF({ ...f, [k]: e.target.value }); setPage(1); };
  useEffect(() => { staffApi.allTrips().then(setTrips).catch((e) => { setTrips([]); setError(unwrapError(e).message); }); }, []);
  const list = (trips || []).filter((t) => match(t.origin, f.from) && match(t.destination, f.to) && (!f.date || vnDay(t.departure_time) === f.date));
  const shown = list.slice((page - 1) * 15, page * 15);
  const ids = shown.map((t) => t.id).join();
  useEffect(() => { if (ids) bookingApi.availability(ids.split(",")).then(setTaken).catch(() => {}); }, [ids]);

  return (
    <div className="max-w-6xl mx-auto px-5 py-10">
      <PageHead eyebrow="Quầy vé" title="Tra lịch trình cho khách" subtitle="Mọi chuyến sắp chạy của nhà xe. Quãng đường và thời gian là ước tính." />
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <PlaceInput kind="origin" placeholder="Điểm đi" value={f.from} onChange={(v) => set("from")({ target: { value: v } })} className={inputCls} />
        <PlaceInput kind="destination" placeholder="Điểm đến" value={f.to} onChange={(v) => set("to")({ target: { value: v } })} className={inputCls} />
        <label className="text-sm">Ngày <input type="date" min={vnDay()} value={f.date} onChange={set("date")} className={inputCls + " ml-1"} /></label>
        {(f.from || f.to || f.date) && <button onClick={() => { setF({ from: "", to: "", date: "" }); setPage(1); }} className="text-sm underline text-ink-60">Xóa lọc</button>}
      </div>
      {error && <p className="text-coral text-sm mb-3">{error}</p>}
      <div className="bg-paper border border-ink/10 rounded-2xl overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="text-xs uppercase text-ink-60 border-b border-ink/10"><tr>{["Ngày giờ đi", "Tuyến", "Loại xe", "Thời gian, quãng đường", "Còn trống", "Giá", ""].map((h, i) => <th key={i} className="px-3 py-3">{h}</th>)}</tr></thead>
          <tbody>
            {trips && list.length === 0 && <tr><td colSpan={7} className="px-3 py-6 text-ink-60">Không có chuyến phù hợp.</td></tr>}
            {shown.map((t) => (
              <tr key={t.id} className="border-t border-ink/10">
                <td className="px-3 py-3 whitespace-nowrap"><b className="font-mono">{hm(t.departure_time)}</b> {dmy(vnDay(t.departure_time))}</td>
                <td className="px-3 py-3 whitespace-nowrap">{t.origin} → {t.destination}</td>
                <td className="px-3 py-3">{t.bus_type}<span className="block font-mono text-xs">{t.bus_plate || "Chưa gán biển số"}</span></td>
                <td className="px-3 py-3 whitespace-nowrap">{duration(t.duration_minutes)}{t.distance_km ? ` · ${t.distance_km} km` : ""}</td>
                <td className="px-3 py-3 font-mono">{taken[t.id] ? Math.max(0, t.total_seats - taken[t.id].length) : "…"}</td>
                <td className="px-3 py-3 font-mono whitespace-nowrap">{money(t.price)}</td>
                <td className="px-3 py-3"><button onClick={() => navigate(`/staff/counter?date=${vnDay(t.departure_time)}&trip=${t.id}`)} className="bg-amber rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap">Bán vé</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager page={page} pageSize={15} total={list.length} onPage={setPage} />
    </div>
  );
}
