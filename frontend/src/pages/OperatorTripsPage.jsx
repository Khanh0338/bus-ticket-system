import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { operatorApi } from "../api.js";
import Pager from "../components/Pager.jsx";
import PageHead from "../components/PageHead.jsx";
import { vnDay, inputCls } from "../lib/day.js";

const money = (v) => Number(v).toLocaleString("vi-VN") + "đ";
const fmt = (d) => new Date(d).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" });

const TITLE = { today: "Chuyến hôm nay", date: "Chuyến theo ngày", upcoming: "Chuyến sắp chạy", past: "Chuyến đã chạy" };

export default function OperatorTripsPage({ mode }) {
  const navigate = useNavigate();
  const [trips, setTrips] = useState(null);
  const past = mode === "past";
  const [date, setDate] = useState(vnDay());
  const [page, setPage] = useState(1);
  useEffect(() => { setPage(1); }, [date]);
  const move = (n) => setDate(vnDay(new Date(new Date(`${date}T12:00:00+07:00`).getTime() + n * 86400000)));
  const [crew, setCrew] = useState(null);
  const [sold, setSold] = useState({});
  useEffect(() => {
    operatorApi.trips().then(setTrips).catch(() => setTrips([]));
    operatorApi.occupancy().then((l) => setSold(Object.fromEntries(l.map((o) => [o.tripId, o.sold])))).catch(() => {});
  }, []);
  useEffect(() => { setCrew(null); if (date) operatorApi.crewDay(date).then(setCrew).catch(() => {}); }, [date]);
  const now = Date.now();
  const shown = trips && trips.filter((t) => vnDay(t.departure_time) === date && (mode === "upcoming" ? new Date(t.departure_time) > now : mode === "past" ? new Date(t.departure_time) <= now : true));
  const names = (id) => (crew?.assignments.filter((a) => a.trip_id === id).map((a) => crew.employees.find((e) => e.id === a.employee_id)?.name).join(", ")) || "Chưa phân công";
  const running = (shown || []).filter((t) => t.status !== "CANCELLED");
  const totalSold = running.reduce((n, t) => n + (sold[t.id] || 0), 0);
  const totalSeats = running.reduce((n, t) => n + t.total_seats, 0);

  return (
    <div className="max-w-5xl mx-auto px-5 py-10">
      <PageHead
        eyebrow="Quản lý"
        title={TITLE[mode]}
        subtitle="Bấm vào một chuyến để xem tổng quan, danh sách hành khách và chỉnh giá, số ghế."
      />
      {mode !== "today" && (
        <div className="flex flex-wrap items-center gap-2 mb-3 text-sm">
          <button type="button" onClick={() => move(-1)} disabled={mode === "upcoming" && date <= vnDay()} className="border border-ink/20 rounded-lg px-3 py-2 disabled:opacity-40">‹ Ngày trước</button>
          <label>Ngày <input type="date" value={date} min={mode === "upcoming" ? vnDay() : undefined} max={mode === "past" ? vnDay() : undefined} onChange={(e) => e.target.value && setDate(e.target.value)} className={inputCls + " ml-1"} /></label>
          <button type="button" onClick={() => move(1)} disabled={mode === "past" && date >= vnDay()} className="border border-ink/20 rounded-lg px-3 py-2 disabled:opacity-40">Ngày sau ›</button>
        </div>
      )}
      {shown && <p className="text-sm mb-3">{running.length} chuyến · đã bán <b>{totalSold}/{totalSeats}</b> ghế{totalSeats ? ` (${Math.round((totalSold / totalSeats) * 100)}%)` : ""}</p>}
      <div className="bg-paper border border-ink/10 rounded-2xl overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="text-xs uppercase tracking-wide text-ink-60 border-b border-ink/10">
            <tr>
              <th className="px-4 py-3">Tuyến</th>
              <th className="px-4 py-3">Khởi hành</th>
              <th className="px-4 py-3">Xe</th>
              <th className="px-4 py-3">Lấp đầy</th>
              <th className="px-4 py-3">Giá vé</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {!shown && <tr><td colSpan={6} className="px-4 py-6 text-ink-60">Đang tải...</td></tr>}
            {shown && shown.length === 0 && <tr><td colSpan={6} className="px-4 py-6 text-ink-60">Không có chuyến nào trong ngày này.</td></tr>}
            {shown && shown.slice((page - 1) * 20, page * 20).map((t) => (
              <tr key={t.id} onClick={() => navigate(`/operator/trips/${t.id}`)} className="border-t border-ink/10 cursor-pointer hover:bg-ink/5">
                <td className="px-4 py-3 font-medium whitespace-nowrap">{t.origin} → {t.destination}{t.status === "CANCELLED" && <span className="ml-2 text-[10px] font-mono uppercase text-coral">Đã hủy</span>}</td>
                <td className="px-4 py-3 font-mono text-xs whitespace-nowrap">{fmt(t.departure_time)}</td>
                <td className="px-4 py-3 text-ink-60">{t.bus_type}{t.bus_plate ? ` · ${t.bus_plate}` : ""}{date && <div className="text-xs">{names(t.id)}</div>}</td>
                <td className="px-4 py-3 font-mono whitespace-nowrap">{sold[t.id] || 0}/{t.total_seats} · {Math.round(((sold[t.id] || 0) / t.total_seats) * 100)}%</td>
                <td className="px-4 py-3 font-mono whitespace-nowrap">{money(t.price)}</td>
                <td className="px-4 py-3 text-right text-ink-60">›</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {shown && <Pager page={page} pageSize={20} total={shown.length} onPage={setPage} />}
    </div>
  );
}
