import React, { useEffect, useState } from "react";
import { staffApi, unwrapError } from "../api.js";
import DayTabs, { DAY_TABS, dayLabel } from "../components/DayTabs.jsx";
import PageHead from "../components/PageHead.jsx";
import { money } from "../lib/format.js";
import { vnDay } from "../lib/day.js";

const dmy = (d) => d.split("-").reverse().join("/");

export default function StaffAttendancePage({ view }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState("today");
  useEffect(() => { staffApi.attendance().then(setData).catch((e) => setError(unwrapError(e).message)); }, []);

  return (
    <div className="max-w-4xl mx-auto px-5 py-10">
      <PageHead eyebrow="Nhân viên" title={view === "history" ? "Lịch sử công" : "Lịch làm của tôi"} subtitle={view === "history" ? "Các ngày làm gần đây." : `${data?.code ? `Mã nhân viên ${data.code}. ` : ""}Hôm nay ${dmy(vnDay())}. Quản lý phân ngày làm, bạn làm cả ngày và không cần chấm công.`} />
      {error && <p className="text-coral text-sm mb-3">{error}</p>}
      {view !== "history" && data && (
        <>
          <DayTabs value={tab} onChange={setTab} />
          <div className="grid gap-x-3 sm:grid-cols-2 lg:grid-cols-4">
          {DAY_TABS[tab]().map((d) => {
            const row = [...data.today, ...(data.upcoming || [])].find((r) => r.work_date === d);
            return (
              <section key={d} className="mb-4">
                <h2 className="font-display font-semibold mb-2">{dayLabel(d)}</h2>
                {!row ? <p className="text-sm text-ink-60">Không có lịch làm.</p> : (
                  <div className="bg-paper border border-amber rounded-2xl p-4">
                    <p className="font-display text-lg font-semibold">Làm cả ngày</p>
                    <p className={`text-sm ${row.absent ? "text-coral" : "text-ink-60"}`}>{row.absent ? "Đã ghi vắng" : `${money(data.rate)}/ngày`}</p>
                  </div>
                )}
              </section>
            );
          })}
          </div>
        </>
      )}
      {view === "history" && data && (
        <div className="bg-paper border border-ink/10 rounded-2xl overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-xs uppercase text-ink-60 border-b border-ink/10"><tr><th className="px-4 py-3">Ngày</th><th className="px-4 py-3">Trạng thái</th></tr></thead>
            <tbody>
              {data.history.length === 0 && <tr><td colSpan={2} className="px-4 py-6 text-ink-60">Chưa có ngày công nào.</td></tr>}
              {data.history.map((r) => <tr key={r.id} className="border-t border-ink/10"><td className="px-4 py-2 font-mono">{dmy(r.work_date)}</td><td className="px-4 py-2">{r.absent ? <span className="text-coral">Vắng</span> : <span className="text-teal">Có công</span>}</td></tr>)}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
