import React, { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { reportApi, unwrapError } from "../api.js";
import PageHead from "../components/PageHead.jsx";
import { money, dateTime, methodLabel } from "../lib/format.js";
import Pager from "../components/Pager.jsx";
import RangePicker from "../components/RangePicker.jsx";
import { periodRange, dmy } from "../lib/period.js";

const TITLE = { today: "Hóa đơn hôm nay", week: "Hóa đơn tuần này", month: "Hóa đơn tháng này", date: "Hóa đơn theo ngày chọn", all: "Tìm tất cả hóa đơn" };
const PAGE_SIZE = 15;

export default function InvoicesPage({ scope }) {
  const initial = scope === "all" ? { from: "", to: "" } : periodRange(scope === "date" ? "today" : scope);
  const [range, setRange] = useState(initial);
  const [page, setPage] = useState(1);
  const base = useLocation().pathname.startsWith("/admin") ? "/admin" : "/operator";
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const { from, to } = range;
  const [list, setList] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    setPage(1);
    const t = setTimeout(() => { reportApi.invoices(q.trim(), { from: from || undefined, to: to || undefined, limit: 1000 }).then(setList).catch((e) => setError(unwrapError(e).message)); }, 250);
    return () => clearTimeout(t);
  }, [q, from, to]);

  return (
    <div className="max-w-6xl mx-auto px-5 py-10">
      <PageHead eyebrow="Báo cáo" title={TITLE[scope]} subtitle={from ? (from === to ? `Ngày ${dmy(from)}` : `Từ ${dmy(from)} đến ${dmy(to)}`) : "Bấm vào một dòng để xem chi tiết hóa đơn."} />
      {scope === "date" && <RangePicker from={from} to={to} onChange={setRange} />}
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm theo số hóa đơn, tên khách, SĐT, email, tuyến..." className="w-full md:w-96 rounded-lg border border-ink/15 bg-white px-3 py-2.5 text-sm mb-3 focus:outline-none focus:ring-2 focus:ring-amber" />
      {list && <p className="text-sm text-ink-60 mb-3">{list.length} hóa đơn{list.length >= 1000 ? " (hiện tối đa 1000)" : ` · tổng thực thu ${money(list.reduce((s, i) => s + Number(i.amount) - Number(i.refunded_amount || 0), 0))}`}</p>}
      {error && <p className="text-coral text-sm">{error}</p>}
      <div className="bg-paper border border-ink/10 rounded-2xl overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="text-xs uppercase tracking-wide text-ink-60 border-b border-ink/10">
            <tr><th className="px-4 py-3">Số hóa đơn</th><th className="px-4 py-3">Ngày</th><th className="px-4 py-3">Khách hàng</th><th className="px-4 py-3">Tuyến</th><th className="px-4 py-3">Hình thức</th><th className="px-4 py-3 text-right">Số tiền</th></tr>
          </thead>
          <tbody>
            {!list && !error && <tr><td colSpan={6} className="px-4 py-6 text-ink-60">Đang tải...</td></tr>}
            {list && list.length === 0 && <tr><td colSpan={6} className="px-4 py-6 text-ink-60">Không có hóa đơn nào.</td></tr>}
            {list && list.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((i) => (
              <tr key={i.id} onClick={() => navigate(`${base}/invoices/${i.id}`)} className="border-t border-ink/10 cursor-pointer hover:bg-ink/5">
                <td className="px-4 py-3 font-mono text-xs whitespace-nowrap">{i.invoice_no}</td>
                <td className="px-4 py-3 font-mono text-xs whitespace-nowrap">{dateTime(i.issued_at)}</td>
                <td className="px-4 py-3">{i.customer_name}<div className="text-xs text-ink-60">{i.customer_phone}</div></td>
                <td className="px-4 py-3 whitespace-nowrap">{i.route}<div className="text-xs text-ink-60">Ghế {i.seats}</div></td>
                <td className="px-4 py-3 text-xs text-ink-60">{methodLabel(i.payment_method)}</td>
                <td className="px-4 py-3 font-mono text-right whitespace-nowrap">{money(i.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {list && <Pager page={page} pageSize={PAGE_SIZE} total={list.length} onPage={setPage} />}
    </div>
  );
}
