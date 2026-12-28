import React from "react";
import { QRCodeSVG } from "qrcode.react";
import { money, dateTime } from "../lib/format.js";
import { seatText } from "../lib/seats.js";

// Phiếu hoàn tiền: khách đưa cho quầy vé (trên điện thoại hoặc bản in) để nhận tiền mặt
export default function RefundSlip({ refund, booking, trip, onClose }) {
  const row = (k, v) => <div className="flex justify-between gap-3 py-1 border-b border-ink/10"><span className="text-ink-60">{k}</span><span className="font-medium text-right">{v}</span></div>;
  return (
    <div role="dialog" aria-modal="true" aria-label="Phiếu hoàn tiền" className="fixed inset-0 z-50 bg-ink/60 flex items-center justify-center p-5">
      <div className="print-area bg-paper rounded-2xl p-6 w-full max-w-sm max-h-full overflow-y-auto text-sm">
        <p className="font-display text-xl font-semibold text-center">Phiếu hoàn tiền</p>
        <p className="text-center text-xs text-ink-60 mb-3">Nhà xe Quốc Khánh</p>
        <div className="flex justify-center"><div className="bg-white p-2 rounded-lg"><QRCodeSVG value={refund.code} size={120} /></div></div>
        <p className="text-center font-mono font-semibold text-lg mt-1 mb-3">{refund.code}</p>
        {row("Khách hàng", booking.contact_name)}
        {row("Số điện thoại", booking.contact_phone)}
        {trip && row("Chuyến", `${trip.origin} → ${trip.destination}`)}
        {trip && row("Giờ chạy", dateTime(trip.departure_time))}
        {row("Ghế", seatText(trip?.bus_type, booking.seat_numbers))}
        {Number(refund.fee) > 0 && row("Phí hủy", money(refund.fee))}
        {row("Số tiền nhận", <span className="text-lg">{money(refund.amount)}</span>)}
        {row("Trạng thái", refund.status === "APPROVED" ? "Đã nhận tiền" : "Chưa nhận tiền")}
        <p className="text-xs text-ink-60 mt-3">Đến quầy vé tại bến xe, đưa phiếu này và đọc đúng số điện thoại đặt vé để nhận tiền mặt. Mỗi phiếu chỉ trả một lần.</p>
        <div className="flex justify-center gap-3 mt-4 print:hidden">
          <button onClick={onClose} className="border border-ink/20 rounded-lg px-5 py-2">Đóng</button>
          <button onClick={() => window.print()} className="bg-amber rounded-lg px-5 py-2 font-medium">In phiếu</button>
        </div>
      </div>
    </div>
  );
}
