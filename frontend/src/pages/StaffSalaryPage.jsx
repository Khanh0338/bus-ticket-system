import React, { useEffect, useState } from "react";
import { staffApi, unwrapError } from "../api.js";
import PageHead from "../components/PageHead.jsx";
import { money } from "../lib/format.js";
import { hm, vnDay, inputCls, POSITION } from "../lib/day.js";

export default function StaffSalaryPage() {
  const [month, setMonth] = useState(vnDay().slice(0, 7));
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => { setData(null); staffApi.salary(month).then(setData).catch((e) => setError(unwrapError(e).message)); }, [month]);
  const card = (label, value) => <div className="bg-paper border border-ink/10 rounded-xl px-4 py-3"><p className="text-xs text-ink-60">{label}</p><p className="font-display text-2xl font-semibold">{value}</p></div>;

  return (
    <div className="max-w-4xl mx-auto px-5 py-10">
      <PageHead eyebrow="Nhân viên" title="Lương của tôi" subtitle={data ? `${data.code} · ${data.name} · ${POSITION[data.position]}. ${data.position === "CHECKER" ? "Tính theo ngày được phân làm" : "Tính theo ngày có chuyến đã chạy"}, ${money(data.rate)}/ngày. Không cần chấm công.` : ""} />
      <label className="block text-sm mb-4">Tháng <input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} className={inputCls + " ml-2"} /></label>
      {error && <p className="text-coral text-sm">{error}</p>}
      {data && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mb-5">
            {card("Lương tạm tính", money(data.summary.salary))}
            {card("Ngày công", data.summary.days)}
            {data.position === "CHECKER" ? card("Ngày vắng", data.summary.absent) : card("Số chuyến", data.summary.trips)}
          </div>
          <div className="bg-paper border border-ink/10 rounded-2xl overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs uppercase text-ink-60 border-b border-ink/10"><tr><th className="px-4 py-3">Ngày</th><th className="px-4 py-3">Công việc</th><th className="px-4 py-3 text-right">Tiền ngày</th></tr></thead>
              <tbody>
                {data.rows.length === 0 && <tr><td colSpan={3} className="px-4 py-6 text-ink-60">Tháng này chưa có ngày công nào.</td></tr>}
                {data.rows.map((r) => <tr key={r.id} className="border-t border-ink/10"><td className="px-4 py-2 font-mono">{r.date.split("-").reverse().join("/")}</td><td className="px-4 py-2">{r.trips.length ? r.trips.map((t) => <div key={t.departure_time + t.origin}>{hm(t.departure_time)} · {t.origin} → {t.destination}</div>) : "Làm cả ngày"}</td><td className="px-4 py-2 font-mono text-right">{r.absent ? <span className="text-coral">Vắng</span> : money(r.pay)}</td></tr>)}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
