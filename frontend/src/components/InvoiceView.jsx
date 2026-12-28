import React from "react";
import { money, dateTime, methodLabel } from "../lib/format.js";

export default function InvoiceView({ inv }) {
  const row = (k, v) => (
    <div className="flex justify-between gap-4 py-2 border-b border-ink/10 text-sm"><span className="text-ink-60">{k}</span><span className="font-medium text-right">{v}</span></div>
  );
  return (
    <div className="bg-white border border-ink/15 rounded-2xl p-7 max-w-xl">
      <div className="flex justify-between items-start mb-4">
        <div><h2 className="font-display text-xl font-semibold">HÓA ĐƠN ĐẶT VÉ</h2><p className="text-xs text-ink-60 font-mono">Nhà xe Quốc Khánh · Đặt vé trực tuyến</p></div>
        <div className="text-right text-xs font-mono"><p className="text-sm font-semibold">{inv.invoice_no}</p><p className="text-ink-60">{dateTime(inv.issued_at)}</p></div>
      </div>
      <p className="text-xs uppercase tracking-wide text-ink-60 mt-4 mb-1">Khách hàng</p>
      {row("Họ tên", inv.customer_name)}{row("Điện thoại", inv.customer_phone)}{row("Email", inv.customer_email)}
      <p className="text-xs uppercase tracking-wide text-ink-60 mt-5 mb-1">Chuyến đi</p>
      {row("Tuyến", inv.route)}{row("Khởi hành", dateTime(inv.departure_time))}
      {row("Xe", `${inv.bus_type || ""}${inv.bus_plate ? " · " + inv.bus_plate : ""}`)}{row("Ghế", inv.seats)}
      <p className="text-xs uppercase tracking-wide text-ink-60 mt-5 mb-1">Thanh toán</p>
      {row("Đơn giá", money(inv.unit_price))}{row("Số lượng", inv.seat_count)}
      {row("Hình thức", methodLabel(inv.payment_method))}{inv.transaction_ref && row("Mã giao dịch", inv.transaction_ref)}
      {inv.ticket_code && row("Mã vé", <span className="font-mono">{inv.ticket_code}</span>)}
      <div className="flex justify-between items-center pt-4"><span className="font-semibold">TỔNG THANH TOÁN</span><span className="font-display text-2xl font-semibold text-amber-dark">{money(inv.amount)}</span></div>
      <button onClick={() => window.print()} className="print:hidden mt-5 border border-ink/20 rounded-lg px-4 py-2 text-sm hover:border-amber">In hóa đơn</button>
    </div>
  );
}
