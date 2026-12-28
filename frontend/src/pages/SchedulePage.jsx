import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { tripApi } from "../api.js";
import Pager from "../components/Pager.jsx";
import PageHead from "../components/PageHead.jsx";
import { money } from "../lib/format.js";
import { duration, inputCls } from "../lib/day.js";

// Lịch trình: mỗi tuyến một dòng, lấy từ các chuyến đang mở bán
export default function SchedulePage() {
  const navigate = useNavigate();
  const [trips, setTrips] = useState(null);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  useEffect(() => { tripApi.search({}).then(setTrips).catch(() => setTrips([])); }, []);

  const [page, setPage] = useState(1);
  useEffect(() => { setPage(1); }, [from, to]);

  const found = useMemo(() => {
    const map = new Map();
    (trips || []).forEach((t) => {
      const key = `${t.origin}|${t.destination}|${t.bus_type}`;
      const r = map.get(key) || { key, origin: t.origin, destination: t.destination, busType: t.bus_type, km: t.distance_km, minutes: t.duration_minutes, price: Number(t.price), count: 0 };
      r.km = r.km || t.distance_km; r.minutes = r.minutes || t.duration_minutes;
      r.price = Math.min(r.price, Number(t.price)); r.count += 1;
      map.set(key, r);
    });
    const norm = (s) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/đ/gi, "d").toLowerCase().trim();
    return [...map.values()].filter((r) => norm(r.origin).includes(norm(from)) && norm(r.destination).includes(norm(to)))
      .sort((a, b) => a.origin.localeCompare(b.origin, "vi") || a.destination.localeCompare(b.destination, "vi"));
  }, [trips, from, to]);
  // mỗi trang 8 tuyến, vẫn gom theo điểm đi
  const groups = Object.entries(found.slice((page - 1) * 8, page * 8).reduce((g, r) => ((g[r.origin] ||= []).push(r), g), {}));

  return (
    <div className="max-w-5xl mx-auto px-5 py-10">
      <PageHead eyebrow="Lịch trình" title="Các tuyến đang chạy" subtitle="Bấm vào một tuyến để xem giờ đi và đặt vé. Quãng đường và thời gian là ước tính." />
      <div className="flex gap-2 items-center mb-5">
        <input placeholder="Nhập điểm đi" value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls + " flex-1 min-w-0"} />
        <button onClick={() => { setFrom(to); setTo(from); }} aria-label="Đổi chiều" className="border border-ink/15 rounded-full w-10 h-10 shrink-0 text-amber-dark">⇄</button>
        <input placeholder="Nhập điểm đến" value={to} onChange={(e) => setTo(e.target.value)} className={inputCls + " flex-1 min-w-0"} />
      </div>
      <div className="hidden md:grid grid-cols-[1fr_120px_110px_150px_120px] gap-3 px-5 py-3 text-xs uppercase text-ink-60">
        <span>Tuyến xe</span><span>Loại xe</span><span>Quãng đường</span><span>Thời gian</span><span className="text-right">Giá từ</span>
      </div>
      {!trips && <p className="text-ink-60 text-sm">Đang tải...</p>}
      {trips && groups.length === 0 && <p className="text-ink-60 text-sm">Không có tuyến phù hợp.</p>}
      <div className="space-y-2">
        {groups.map(([origin, rows]) => (
          <div key={origin} className="bg-paper border border-ink/10 rounded-2xl divide-y divide-ink/5">
            {rows.map((r) => (
              <button key={r.key} onClick={() => navigate(`/?origin=${encodeURIComponent(r.origin)}&destination=${encodeURIComponent(r.destination)}`)}
                className="w-full text-left grid grid-cols-2 md:grid-cols-[1fr_120px_110px_150px_120px] gap-x-3 gap-y-1 px-5 py-2 text-sm hover:bg-paper-dim">
                <span className="col-span-2 md:col-span-1 font-medium text-amber-dark">{r.origin} - {r.destination}<span className="text-xs text-ink-60 ml-2">{r.count} chuyến</span></span>
                <span>{r.busType}</span><span>{r.km ? `${r.km} km` : "—"}</span><span>{duration(r.minutes)}</span><span className="md:text-right font-mono">{money(r.price)}</span>
              </button>
            ))}
          </div>
        ))}
      </div>
      {found.length > 8 && <Pager page={page} pageSize={8} total={found.length} onPage={(n) => { setPage(n); window.scrollTo(0, 0); }} />}
    </div>
  );
}
