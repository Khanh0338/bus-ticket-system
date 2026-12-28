import React, { useEffect, useState } from "react";
import { staffApi, unwrapError } from "../api.js";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { inputCls, tabCls, vnDay } from "../lib/day.js";
import Pager from "../components/Pager.jsx";
import PageHead from "../components/PageHead.jsx";
import { money, dateTime, methodLabel, bookingCode } from "../lib/format.js";

const PAGE_SIZE = 10;

export default function CounterSalesPage() {
  const [sales, setSales] = useState(null);
  const [error, setError] = useState(null);
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const today = vnDay();
  const yesterday = vnDay(new Date(Date.now() - 86400000));
  const date = params.get("date") || today; // ngày nằm trên đường dẫn để quay lại đúng ngày đang xem
  const scope = params.get("scope") === "all" ? "all" : undefined;
  // Đổi ngày hoặc đổi mục thì về trang 1; số trang nằm trên đường dẫn để quay lại đúng trang đang xem
  const view = (d, s, p = 1) => setParams({ ...(d === today ? {} : { date: d }), ...(s ? { scope: s } : {}), ...(p > 1 ? { page: String(p) } : {}) }, { replace: true });
  const pick = (d) => view(d, scope);
  const [q, setQ] = useState("");
  useEffect(() => {
    let live = true;
    setSales(null); setError(null);
    staffApi.sales(date, scope).then((d) => live && setSales(d)).catch((e) => live && setError(unwrapError(e).message));
    return () => { live = false; };
  }, [date, scope]);
  const dayText = date === today ? "hôm nay" : date === yesterday ? "hôm qua" : `ngày ${date.split("-").reverse().join("/")}`;
  const needle = q.trim().toLowerCase();
  const shown = (sales?.items || []).filter((i) => !needle || [i.customer_name, i.customer_phone, bookingCode(i.booking_id)].some((v) => String(v || "").toLowerCase().includes(needle)));
  const page = Math.min(Math.max(1, Number(params.get("page")) || 1), Math.max(1, Math.ceil(shown.length / PAGE_SIZE)));
  const rows = shown.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const open = (i) => `/staff/counter/sales/${i.id}?date=${date}${scope ? "&scope=all" : ""}${page > 1 ? `&page=${page}` : ""}`;
  const card = (label, value) => <div className="bg-paper border border-ink/10 rounded-xl px-4 py-3"><p className="text-xs text-ink-60">{label}</p><p className="font-display text-2xl font-semibold">{value}</p></div>;
  return (
    <div className="max-w-6xl mx-auto px-5 py-10">
      <PageHead eyebrow="Quầy vé" title={`${scope ? "Tất cả vé bán" : "Tôi đã bán"} ${dayText}`} subtitle="Dùng để đối chiếu tiền cuối ca. Bấm vào một hóa đơn để xem mã vé và in lại." />
      <div className="flex flex-wrap gap-2 mb-3">
        <button type="button" onClick={() => view(date, undefined)} className={tabCls(!scope)}>Vé tôi bán</button>
        <button type="button" onClick={() => view(date, "all")} className={tabCls(!!scope)}>Tất cả vé</button>
      </div>
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <button type="button" onClick={() => pick(today)} className={tabCls(date === today)}>Hôm nay</button>
        <button type="button" onClick={() => pick(yesterday)} className={tabCls(date === yesterday)}>Hôm qua</button>
        <input type="date" aria-label="Chọn ngày bán" value={date} max={today} onChange={(e) => e.target.value && pick(e.target.value)} className={inputCls} />
        <input value={q} onChange={(e) => { setQ(e.target.value); view(date, scope); }} placeholder="Tìm tên, SĐT, mã đặt vé" className={inputCls + " md:ml-auto md:w-64"} />
      </div>
      {error && <p className="text-coral text-sm">{error}</p>}
      {sales && (
        <>
          {/* Tiền thu chỉ để đối chiếu phần mình bán */}
          <div className="grid grid-cols-3 gap-3 mb-5">{card("Số hóa đơn", sales.items.length)}{!scope && card("Tiền mặt", money(sales.cash))}{!scope && card("Chuyển khoản", money(sales.transfer))}</div>
          <div className="bg-paper border border-ink/10 rounded-2xl overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs uppercase text-ink-60 border-b border-ink/10"><tr>{["Giờ bán", "Mã đặt vé", "Khách", "Tuyến, ghế", "Giờ chạy", "Hình thức", "Số tiền"].map((h) => <th key={h} className="px-4 py-3">{h}</th>)}</tr></thead>
              <tbody>
                {shown.length === 0 && <tr><td colSpan={7} className="px-4 py-6 text-ink-60">{needle && sales.items.length ? "Không tìm thấy vé khớp." : `${scope ? "Không có vé nào bán" : "Bạn không bán vé nào"} ${dayText}.`}</td></tr>}
                {rows.map((i) => <tr key={i.id} onClick={() => navigate(open(i))} className="border-t border-ink/10 cursor-pointer hover:bg-amber/10"><td className="px-4 py-2 text-xs">{dateTime(i.issued_at)}</td><td className="px-4 py-2 font-mono font-medium"><Link to={open(i)} className="hover:text-amber-dark">{bookingCode(i.booking_id)}</Link></td><td className="px-4 py-2">{i.customer_name}</td><td className="px-4 py-2">{i.route} · ghế {i.seats}{i.status === "CANCELLED" && <span className="ml-2 text-xs text-coral border border-coral rounded px-1.5">Đã hủy</span>}</td><td className="px-4 py-2 font-mono font-medium whitespace-nowrap">{i.departure_time ? dateTime(i.departure_time) : "—"}</td><td className="px-4 py-2 text-xs">{methodLabel(i.payment_method)}</td><td className="px-4 py-2 font-mono">{money(i.amount)}</td></tr>)}
              </tbody>
            </table>
          </div>
          {shown.length > PAGE_SIZE && <Pager page={page} pageSize={PAGE_SIZE} total={shown.length} onPage={(n) => { view(date, scope, n); window.scrollTo(0, 0); }} />}
        </>
      )}
    </div>
  );
}
