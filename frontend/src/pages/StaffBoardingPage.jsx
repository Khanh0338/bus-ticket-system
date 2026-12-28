import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { staffApi } from "../api.js";
import PageHead from "../components/PageHead.jsx";
import { usePosition } from "../lib/position.js";

const fmt = (d) => new Date(d).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" });

export default function StaffBoardingPage() {
  const canCheck = usePosition() === "ASSISTANT"; // nhân viên quầy chỉ xem khách, không soát vé
  const [trips, setTrips] = useState(null);
  useEffect(() => { staffApi.boarding().then(setTrips).catch(() => setTrips([])); }, []);

  return (
    <div className="max-w-4xl mx-auto px-5 py-10">
      <PageHead eyebrow="Nhân viên" title={canCheck ? "Chuyến cần soát vé" : "Khách theo chuyến"} subtitle={`Các chuyến khởi hành trong 24 giờ tới hoặc vừa chạy trong 3 giờ qua. Chọn chuyến để ${canCheck ? "soát khách lên xe" : "xem khách đã lên xe hay chưa"}.`} />
      <div className="bg-paper border border-ink/10 rounded-2xl overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="text-xs uppercase tracking-wide text-ink-60 border-b border-ink/10">
            <tr><th className="px-4 py-3">Tuyến</th><th className="px-4 py-3">Khởi hành</th><th className="px-4 py-3">Xe</th><th className="px-4 py-3 text-right">Thao tác</th></tr>
          </thead>
          <tbody>
            {!trips && <tr><td colSpan={4} className="px-4 py-6 text-ink-60">Đang tải...</td></tr>}
            {trips && trips.length === 0 && <tr><td colSpan={4} className="px-4 py-6 text-ink-60">Không có chuyến nào lúc này. Nếu bạn là nhân viên mới, hãy nhờ quản trị viên gán bạn vào một nhà xe.</td></tr>}
            {trips && trips.map((t) => (
              <tr key={t.id} className="border-t border-ink/10">
                <td className="px-4 py-3 font-medium whitespace-nowrap">{t.origin} → {t.destination}</td>
                <td className="px-4 py-3 font-mono text-xs whitespace-nowrap">{fmt(t.departure_time)}</td>
                <td className="px-4 py-3 text-ink-60">{t.bus_type}{t.bus_plate ? ` · ${t.bus_plate}` : ""}</td>
                <td className="px-4 py-3 text-right"><Link to={`/staff/trips/${t.id}`} className="inline-block bg-ink text-paper rounded-lg px-4 py-1.5 text-xs hover:bg-ink/90">{canCheck ? "Soát vé" : "Xem khách"}</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
