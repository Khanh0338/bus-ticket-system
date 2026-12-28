import React, { useEffect, useState } from "react";
import { Link, useLocation, useParams, useSearchParams } from "react-router-dom";
import { reportApi, unwrapError } from "../api.js";
import PageHead from "../components/PageHead.jsx";
import Pager from "../components/Pager.jsx";
import { money, dateTime, methodLabel } from "../lib/format.js";
import { dmy } from "../lib/period.js";

const th = "px-4 py-3";

// Hóa đơn của một tuyến hoặc một hình thức thanh toán trong khoảng ngày đang xem
export default function MethodInvoicesPage() {
  const base = useLocation().pathname.startsWith("/admin") ? "/admin" : "/operator";
  const { method, route } = useParams();
  const [search, setSearch] = useSearchParams();
  const from = search.get("from"), to = search.get("to");
  const page = Number(search.get("page")) || 1;
  const [list, setList] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    reportApi.range(from, to).then((d) => setList(d.invoices.filter((i) => (route ? i.route === route : String(i.payment_method) === method)))).catch((e) => setError(unwrapError(e).message));
  }, [from, to, method, route]);

  const net = (i) => Number(i.amount) - Number(i.refunded_amount || 0);
  return (
    <div className="max-w-5xl mx-auto px-5 py-10">
      <PageHead useHistory back={`${base}/stats`} backLabel="Thống kê doanh thu" eyebrow="Báo cáo" title={route || methodLabel(method)}
        subtitle={from === to ? `Ngày ${dmy(from || "")}` : `Từ ${dmy(from || "")} đến ${dmy(to || "")}`} />
      {error && <p className="text-coral text-sm">{error}</p>}
      {!list && !error && <p className="text-ink-60 text-sm">Đang tải...</p>}
      {list && (
        <>
          <p className="text-sm mb-2">{list.length} hóa đơn · tổng thực thu <b>{money(list.reduce((n, i) => n + net(i), 0))}</b></p>
          <div className="bg-paper border border-ink/10 rounded-2xl overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs uppercase text-ink-60 border-b border-ink/10"><tr>{["Số hóa đơn", "Giờ", "Khách", "Tuyến, ghế", "Thực thu"].map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
              <tbody>
                {list.length === 0 && <tr><td colSpan={5} className="px-4 py-6 text-ink-60">Không có hóa đơn.</td></tr>}
                {list.slice((page - 1) * 10, page * 10).map((i) => (
                  <tr key={i.id} className="border-t border-ink/10">
                    <td className={th + " font-mono text-xs whitespace-nowrap"}><Link to={`${base}/invoices/${i.id}`} className="text-amber-dark underline">{i.invoice_no}</Link></td>
                    <td className={th + " text-xs whitespace-nowrap"}>{dateTime(i.issued_at)}</td>
                    <td className={th}>{i.customer_name}{i.status === "CANCELLED" && <span className="ml-2 text-xs text-coral border border-coral rounded px-1.5 whitespace-nowrap">Đã hủy</span>}</td>
                    <td className={th}>{i.route}<div className="text-xs text-ink-60">Ghế {i.seats}</div></td>
                    <td className={th + " font-mono whitespace-nowrap"}>{money(net(i))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={page} pageSize={10} total={list.length} onPage={(n) => setSearch({ from, to, page: n }, { replace: true })} />
        </>
      )}
    </div>
  );
}
