import React, { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { reportApi, unwrapError } from "../api.js";
import Pager from "../components/Pager.jsx";
import PageHead from "../components/PageHead.jsx";
import { money } from "../lib/format.js";
import { vnDay, tabCls } from "../lib/day.js";

// Khoảng ngày của một cột (tuần bắt đầu thứ Hai, hoặc tháng), không vượt quá hôm nay
function rangeOf(period, key) {
  const clip = (d) => (d > vnDay() ? vnDay() : d);
  if (period === "week") return { from: key, to: clip(new Date(Date.parse(key) + 6 * 86400000).toISOString().slice(0, 10)) };
  const [y, m] = key.split("-").map(Number);
  return { from: `${key}-01`, to: clip(new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)) };
}

const TABS = [["day", "Theo ngày (30 ngày)"], ["week", "Theo tuần (12 tuần)"], ["month", "Theo tháng (12 tháng)"]];

export default function StatsPage() {
  const [period, setPeriod] = useState("day");
  const [data, setData] = useState(null);
  const [view, setView] = useState("chart");
  const [page, setPage] = useState(1);
  const [error, setError] = useState(null);
  const admin = useLocation().pathname.startsWith("/admin");
  const base = admin ? "/admin" : "/operator";
  const navigate = useNavigate();
  const openBucket = (key) => navigate(period === "day" ? `${base}/stats/day/${key}` : `${base}/stats/date?${new URLSearchParams(rangeOf(period, key))}`);

  useEffect(() => {
    setData(null); setError(null); setPage(1);
    reportApi.summary(period).then(setData).catch((e) => setError(unwrapError(e).message));
  }, [period]);

  const max = data ? Math.max(1, ...data.buckets.map((b) => b.revenue)) : 1;
  const card = (label, value, sub) => (
    <div className="bg-paper border border-ink/10 rounded-xl px-4 py-3"><p className="text-xs text-ink-60">{label}</p><p className="font-display text-2xl font-semibold">{value}</p>{sub && <p className="text-xs text-ink-60">{sub}</p>}</div>
  );

  const unit = period === "day" ? "Từng ngày" : period === "week" ? "Từng tuần" : "Từng tháng";
  const rows = data ? [...data.buckets].reverse().filter((b) => b.invoices) : [];
  const cut = (list) => list.slice((page - 1) * 10, page * 10);

  return (
    <div className="max-w-5xl mx-auto px-5 py-10">
      <PageHead eyebrow="Báo cáo" title="Doanh thu nhà xe" subtitle="Tính theo hóa đơn, đã trừ tiền hoàn." />
      {error && <p className="text-coral text-sm">{error}</p>}
      {!data && !error && <p className="text-ink-60 text-sm">Đang tải...</p>}
      {data && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
            {card("Doanh thu hôm nay", money(data.summary.today))}
            {card("Doanh thu tuần này", money(data.summary.week))}
            {card("Doanh thu tháng này", money(data.summary.month))}
            {card("Trong kỳ đang xem", money(data.totals.revenue), `${data.totals.invoices} hóa đơn · ${data.totals.seats} vé`)}
          </div>

          <div className="flex gap-2 mb-3">
            {TABS.map(([k, label]) => (
              <button key={k} onClick={() => setPeriod(k)} className={`rounded-lg px-4 py-2 text-sm border ${period === k ? "bg-ink text-paper border-ink" : "border-ink/20 hover:border-amber"}`}>{label}</button>
            ))}
          </div>

          <div className="flex flex-wrap gap-2 mb-3">
            {[["chart", "Biểu đồ"], ["time", unit], ["route", "Theo tuyến"]].map(([k, label]) => <button key={k} type="button" onClick={() => { setView(k); setPage(1); }} className={tabCls(view === k)}>{label}</button>)}
          </div>

          {view === "chart" && (<>
          <div ref={(el) => { if (el && el.dataset.period !== data.period) { el.scrollLeft = el.scrollWidth; el.dataset.period = data.period; } }} className="bg-paper border border-ink/10 rounded-2xl p-5 overflow-x-auto">
            <div className="flex items-end gap-2 h-52" style={{ minWidth: data.buckets.length * 44 }}>
              {data.buckets.map((b) => (
                <div key={b.key} className="flex-1 flex flex-col items-center justify-end h-full" title={`${b.label}: ${money(b.revenue)} · ${b.invoices} hóa đơn · ${b.seats} vé`}>
                  <span className="text-[9px] font-mono text-ink-60 mb-1">{b.revenue ? Math.round(b.revenue / 1000) + "k" : ""}</span>
                  <div className="w-full max-w-[28px] bg-amber rounded-t" style={{ height: `${(b.revenue / max) * 100}%`, minHeight: b.revenue ? 3 : 1, opacity: b.revenue ? 1 : 0.25 }} />
                </div>
              ))}
            </div>
            <div className="flex gap-2 mt-2" style={{ minWidth: data.buckets.length * 44 }}>
              {data.buckets.map((b) => <span key={b.key} className="flex-1 text-center text-[10px] font-mono text-ink-60 whitespace-nowrap">{b.label}</span>)}
            </div>
          </div>

          <p className="text-sm mt-3">Trong kỳ: bán online <b>{money(data.channels.ONLINE)}</b> · bán tại quầy <b>{money(data.channels.COUNTER)}</b></p>

          </>)}
          {view === "time" && (<>
          <h2 className="font-display text-lg font-semibold mt-5 mb-3">{period === "day" ? "Từng ngày" : period === "week" ? "Từng tuần" : "Từng tháng"} (bấm để mở trang chi tiết)</h2>
          <div className="bg-paper border border-ink/10 rounded-2xl overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs uppercase text-ink-60 border-b border-ink/10"><tr><th className="px-4 py-3">Thời gian</th><th className="px-4 py-3">Số hóa đơn</th><th className="px-4 py-3">Vé</th><th className="px-4 py-3 text-right">Doanh thu</th></tr></thead>
              <tbody>
                {data.totals.invoices === 0 && <tr><td colSpan={4} className="px-4 py-6 text-ink-60">Chưa có hóa đơn trong kỳ.</td></tr>}
                {cut(rows).map((b) => (
                  <tr key={b.key} onClick={() => openBucket(b.key)} className="border-t border-ink/10 cursor-pointer hover:bg-ink/5">
                    <td className="px-4 py-3 font-medium"><button>{period === "day" ? b.key.split("-").reverse().join("/") : b.label} ›</button></td>
                    <td className="px-4 py-3 font-mono">{b.invoices}</td><td className="px-4 py-3 font-mono">{b.seats}</td><td className="px-4 py-3 font-mono text-right">{money(b.revenue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <Pager page={page} pageSize={10} total={rows.length} onPage={setPage} />
          </>)}
          {view === "route" && (<>
          <h2 className="font-display text-lg font-semibold mt-5 mb-3">Doanh thu theo tuyến (trong kỳ)</h2>
          <div className="bg-paper border border-ink/10 rounded-2xl overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs uppercase tracking-wide text-ink-60 border-b border-ink/10"><tr><th className="px-4 py-3">Tuyến</th><th className="px-4 py-3">Hóa đơn</th><th className="px-4 py-3">Vé</th><th className="px-4 py-3 text-right">Doanh thu</th></tr></thead>
              <tbody>
                {data.byRoute.length === 0 && <tr><td colSpan={4} className="px-4 py-6 text-ink-60">Chưa có hóa đơn trong kỳ này.</td></tr>}
                {cut(data.byRoute).map((r) => (
                  <tr key={r.route} className="border-t border-ink/10"><td className="px-4 py-3 font-medium">{r.route}</td><td className="px-4 py-3 font-mono">{r.invoices}</td><td className="px-4 py-3 font-mono">{r.seats}</td><td className="px-4 py-3 font-mono text-right">{money(r.revenue)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={page} pageSize={10} total={data.byRoute.length} onPage={setPage} />
          </>)}
        </>
      )}
    </div>
  );
}
