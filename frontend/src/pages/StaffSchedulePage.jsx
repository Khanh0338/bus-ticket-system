import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { staffApi, unwrapError } from "../api.js";
import DayTabs, { DAY_TABS, dayLabel } from "../components/DayTabs.jsx";
import PageHead from "../components/PageHead.jsx";
import { POSITION, vnDay } from "../lib/day.js";

const time = (d) => new Date(d).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });

export default function StaffSchedulePage() {
  const [trips, setTrips] = useState(null);
  const [error, setError] = useState(null);
  const [code, setCode] = useState(null);
  useEffect(() => { staffApi.me().then((d) => setCode(d.code)).catch(() => {}); }, []);
  useEffect(() => { staffApi.schedule().then(setTrips).catch((e) => setError(unwrapError(e).message)); }, []);

  const [tab, setTab] = useState("today");
  const groups = DAY_TABS[tab]().map((d) => [d, (trips || []).filter((t) => vnDay(t.departure_time) === d)]);

  return (
    <div className="max-w-3xl mx-auto px-5 py-10">
      <PageHead eyebrow="Nhân viên" title="Lịch chạy của tôi" subtitle={`${code ? `Mã nhân viên ${code}. ` : ""}Các chuyến bạn được phân công. Nên có mặt ở bến trước giờ chạy 30 phút.`} />
      {error && <p className="text-coral text-sm">{error}</p>}
      {!trips && !error && <p className="text-ink-60 text-sm">Đang tải...</p>}
      <DayTabs value={tab} onChange={setTab} />
      {trips && groups.map(([d, list]) => (
        <section key={d} className="mb-6">
          <h2 className="font-display font-semibold mb-2">{dayLabel(d)}</h2>
          {list.length === 0 && <p className="text-sm text-ink-60">Không có chuyến.</p>}
          <div className="space-y-3">
            {list.map((t) => (
              <article key={t.id} className="bg-paper border border-ink/10 rounded-2xl p-4">
                <div className="flex justify-between gap-3">
                  <div>
                    <p className="font-medium"><span className="font-mono">{time(t.departure_time)}</span> · {t.origin} → {t.destination}</p>
                    <p className="text-sm text-ink-60">{t.bus_type}{t.bus_plate ? ` · Biển số ${t.bus_plate}` : ""}</p>
                  </div>
                  {t.status === "CANCELLED"
                    ? <span className="text-xs text-coral font-medium">Đã hủy</span>
                    : <Link to={`/staff/trips/${t.id}`} className="self-start whitespace-nowrap bg-ink text-paper rounded-lg px-4 py-1.5 text-xs hover:bg-ink/90">Danh sách khách</Link>}
                </div>
                {t.mates.map((m) => (
                  <p key={m.phone} className="text-sm mt-2">Đi cùng: {POSITION[m.position]} <b>{m.name}</b> · <a className="text-amber-dark" href={`tel:${m.phone}`}>{m.phone}</a></p>
                ))}
              </article>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
