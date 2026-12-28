import React, { useCallback, useEffect, useState } from "react";
import { adminApi, unwrapError } from "../api.js";
import { money, dateTime } from "../lib/format.js";
import { tabCls } from "../lib/day.js";

const SOURCE = { CANCEL: "Khách hủy vé", TRIP_CANCEL: "Nhà xe hủy chuyến", EXCHANGE_DIFF: "Chênh lệch đổi chuyến" };
const dmy = (d) => d.split("-").reverse().join("/");

// Màn hình chỉ xem của quản lý, tự tải lại mỗi 10 giây
export default function RefundOverview() {
  const [data, setData] = useState(null);
  const [filter, setFilter] = useState("all"); // all | PENDING | APPROVED | yyyy-mm-dd
  const [error, setError] = useState(null);
  const load = useCallback(() => adminApi.refunds().then((d) => { setData(d); setError(null); }).catch((e) => setError(unwrapError(e).message)), []);
  useEffect(() => { load(); const t = setInterval(load, 10000); return () => clearInterval(t); }, [load]);

  if (!data) return <p className="text-sm text-ink-60">{error || "Đang tải..."}</p>;
  const { list, stats } = data;
  const byDay = filter.includes("-");
  const rows = list.filter((r) => filter === "all" || (byDay ? r.paidDate === filter : r.status === filter));
  const card = (label, s) => (
    <div className="bg-paper border border-ink/10 rounded-2xl p-4">
      <p className="text-xs text-ink-60">{label}</p>
      <p className="font-display text-xl font-semibold">{money(s.total)}</p>
      <p className="text-xs text-ink-60">{s.count} phiếu</p>
    </div>
  );
  return (
    <>
      {error && <p className="text-coral text-sm mb-3">{error}</p>}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-6">
        {card("Đã trả hôm nay", stats.today)}
        {card("Đã trả hôm qua", stats.yesterday)}
        {card("Đã trả 7 ngày qua", stats.week)}
        {card("Đã trả tháng này", stats.month)}
        {card("Chờ khách đến nhận", stats.pending)}
      </div>

      {stats.days.length > 0 && (
        <>
          <h2 className="font-display font-semibold mb-2">Tiền đã trả theo ngày</h2>
          <div className="flex flex-wrap gap-2 mb-6">
            {stats.days.map((d) => (
              <button key={d.date} type="button" aria-pressed={filter === d.date} onClick={() => setFilter(filter === d.date ? "all" : d.date)} className={tabCls(filter === d.date)}>
                {dmy(d.date)} · <b>{money(d.total)}</b> ({d.count})
              </button>
            ))}
          </div>
        </>
      )}

      <div className="flex flex-wrap gap-2 mb-3">
        {[["all", "Tất cả"], ["PENDING", "Chờ khách nhận"], ["APPROVED", "Đã trả"]].map(([k, l]) => (
          <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)} className={tabCls(filter === k)}>{l}</button>
        ))}
      </div>
      {byDay && <p className="text-sm text-ink-60 mb-2">Đang xem các phiếu đã trả ngày {dmy(filter)}.</p>}
      <div className="bg-paper border border-ink/10 rounded-2xl overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="text-xs uppercase text-ink-60 border-b border-ink/10"><tr><th className="px-3 py-3">Khách hủy</th><th className="px-3 py-3">Lý do</th><th className="px-3 py-3">Số tiền</th><th className="px-3 py-3">Mã phiếu</th><th className="px-3 py-3">Trạng thái</th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={5} className="px-3 py-6 text-ink-60">Không có phiếu nào.</td></tr>}
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-ink/10 align-top">
                <td className="px-3 py-3">{r.customer}<div className="text-xs text-ink-60">{r.phone} · ghế {r.seats}</div></td>
                <td className="px-3 py-3">{SOURCE[r.source]}<div className="text-xs text-ink-60">{dateTime(r.createdAt)}</div></td>
                <td className="px-3 py-3 font-mono whitespace-nowrap">{money(r.amount)}{Number(r.fee) > 0 && <div className="text-xs text-ink-60">phí {money(r.fee)}</div>}</td>
                <td className="px-3 py-3 font-mono text-xs">{r.code}</td>
                <td className="px-3 py-3">
                  {r.status === "APPROVED" ? (
                    <><span className="text-teal font-medium">✓ Đã trả lại khách</span><div className="text-xs text-ink-60">{dateTime(r.processed_at)}{r.paidBy ? ` · ${r.paidBy}` : ""}</div></>
                  ) : r.status === "PENDING" ? <span className="text-amber-dark">Chờ khách đến nhận</span> : <span className="text-coral">Đã từ chối{r.note ? `: ${r.note}` : ""}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
