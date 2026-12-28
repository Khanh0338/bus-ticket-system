import React, { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { reportApi, unwrapError } from "../api.js";
import PageHead from "../components/PageHead.jsx";
import Pager from "../components/Pager.jsx";
import RangePicker from "../components/RangePicker.jsx";
import { money, dateTime, methodLabel } from "../lib/format.js";
import { tabCls } from "../lib/day.js";
import { periodRange, dmy } from "../lib/period.js";

const TITLE = { today: "Doanh thu hôm nay", week: "Doanh thu tuần này", month: "Doanh thu tháng này", date: "Doanh thu theo ngày chọn", day: "Chi tiết ngày" };
const th = "px-4 py-3";

function Table({ title, head, rows, empty }) {
  return (
    <>
      <h2 className="font-display text-lg font-semibold mt-7 mb-2">{title}</h2>
      <div className="bg-paper border border-ink/10 rounded-2xl overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="text-xs uppercase text-ink-60 border-b border-ink/10"><tr>{head.map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
          <tbody>{rows.length ? rows : <tr><td colSpan={head.length} className="px-4 py-6 text-ink-60">{empty}</td></tr>}</tbody>
        </table>
      </div>
    </>
  );
}
const groupRow = (key, label, x, onClick) => (
  <tr key={key} onClick={onClick} className={`border-t border-ink/10 ${onClick ? "cursor-pointer hover:bg-ink/5" : ""}`}>
    <td className={th + " font-medium"}>{label}</td><td className={th + " font-mono"}>{x.invoices}</td><td className={th + " font-mono"}>{x.seats}</td><td className={th + " font-mono"}>{money(x.revenue)}</td>
  </tr>
);

export default function PeriodReportPage({ scope }) {
  const admin = useLocation().pathname.startsWith("/admin");
  const base = admin ? "/admin" : "/operator";
  const navigate = useNavigate();
  const params = useParams();
  const [search, setSearch] = useSearchParams();
  const fixed = periodRange(scope === "date" ? "today" : scope);
  const from = scope === "day" ? params.date : scope === "date" ? search.get("from") || fixed.from : fixed.from;
  const to = scope === "day" ? params.date : scope === "date" ? search.get("to") || fixed.to : fixed.to;
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  // tab và số trang nằm trên đường dẫn để bấm quay lại vẫn đúng chỗ cũ
  const page = Number(search.get("page")) || 1;
  const tab = search.get("tab");
  const keep = (changes) => setSearch((old) => { const q = new URLSearchParams(old); Object.entries(changes).forEach(([k, v]) => q.set(k, v)); return q; }, { replace: true });
  const setPage = (n) => keep({ page: n });

  useEffect(() => {
    setData(null); setError(null);
    reportApi.range(from, to).then(setData).catch((e) => setError(unwrapError(e).message));
  }, [from, to]);

  const card = (label, value) => <div className="bg-paper border border-ink/10 rounded-xl px-4 py-3"><p className="text-xs text-ink-60">{label}</p><p className="font-display text-2xl font-semibold">{value}</p></div>;
  const cols = ["Số hóa đơn", "Vé", "Doanh thu"];
  const tabs = [...(from !== to ? [["day", "Theo ngày"]] : []), ["route", "Theo tuyến"], ["method", "Hình thức thanh toán"], ["invoice", "Danh sách hóa đơn"]];
  const current = tabs.some(([k]) => k === tab) ? tab : tabs[0][0];
  const cut = (list) => list.slice((page - 1) * 10, page * 10);
  const size = data ? { day: data.byDay.length, route: data.byRoute.length, method: data.byMethod.length, invoice: data.invoices.length }[current] : 0;

  return (
    <div className="max-w-5xl mx-auto px-5 py-10">
      <PageHead useHistory back={scope === "day" ? `${base}/stats` : undefined} backLabel="Thống kê doanh thu" eyebrow="Báo cáo"
        title={scope === "day" ? `Chi tiết ngày ${dmy(from)}` : TITLE[scope]}
        subtitle={from === to ? `Ngày ${dmy(from)}` : `Từ ${dmy(from)} đến ${dmy(to)}`} />
      {scope === "date" && <RangePicker from={from} to={to} onChange={(r) => setSearch(r, { replace: true })} />}
      {error && <p className="text-coral text-sm">{error}</p>}
      {!data && !error && <p className="text-ink-60 text-sm">Đang tải...</p>}
      {data && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {card("Doanh thu", money(data.totals.revenue))}
            {card("Số hóa đơn", data.totals.invoices)}
            {card("Số vé", data.totals.seats)}
            {card("Đã hoàn tiền", money(data.totals.refunded))}
          </div>
          <p className="text-sm mt-3">Bán online <b>{money(data.channels.ONLINE)}</b> · bán tại quầy <b>{money(data.channels.COUNTER)}</b></p>

          <div className="flex flex-wrap gap-2 mt-6">
            {tabs.map(([k, label]) => <button key={k} type="button" onClick={() => keep({ tab: k, page: 1 })} className={tabCls(current === k)}>{label}</button>)}
          </div>
          {current === "day" && <Table title="Theo ngày (bấm để mở trang chi tiết)" head={["Ngày", ...cols]} empty="Chưa có hóa đơn." rows={cut(data.byDay).map((d) => groupRow(d.date, `${dmy(d.date)} ›`, d, () => navigate(`${base}/stats/day/${d.date}`)))} />}
          {current === "route" && <Table title="Theo tuyến (bấm để xem hóa đơn)" head={["Tuyến", ...cols]} empty="Chưa có hóa đơn." rows={cut(data.byRoute).map((r) => groupRow(r.route, `${r.route} ›`, r, () => navigate(`${base}/stats/route/${encodeURIComponent(r.route)}?from=${from}&to=${to}`)))} />}
          {current === "method" && <Table title="Theo hình thức thanh toán (bấm để xem hóa đơn)" head={["Hình thức", ...cols]} empty="Chưa có hóa đơn." rows={cut(data.byMethod).map((m) => groupRow(m.method, `${methodLabel(m.method)} ›`, m, () => navigate(`${base}/stats/method/${encodeURIComponent(m.method)}?from=${from}&to=${to}`)))} />}
          {current === "invoice" && <Table title="Hóa đơn" head={["Số hóa đơn", "Giờ", "Khách", "Tuyến, ghế", "Thực thu"]} empty="Chưa có hóa đơn."
            rows={cut(data.invoices).map((i) => (
              <tr key={i.id} className="border-t border-ink/10">
                <td className={th + " font-mono text-xs whitespace-nowrap"}><Link to={`${base}/invoices/${i.id}`} className="text-amber-dark underline">{i.invoice_no}</Link></td>
                <td className={th + " text-xs whitespace-nowrap"}>{dateTime(i.issued_at)}</td>
                <td className={th}>{i.customer_name}</td>
                <td className={th}>{i.route}<div className="text-xs text-ink-60">Ghế {i.seats}</div></td>
                <td className={th + " font-mono whitespace-nowrap"}>{money(Number(i.amount) - Number(i.refunded_amount || 0))}</td>
              </tr>
            ))} />}
          <Pager page={page} pageSize={10} total={size} onPage={setPage} />
        </>
      )}
    </div>
  );
}
