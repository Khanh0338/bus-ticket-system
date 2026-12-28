import { seatText } from "../lib/seats.js";
import React from "react";
import { bookingCode, money } from "../lib/format.js";
import { QRCodeSVG } from "qrcode.react";

// Hoa văn trang trí cho vé minh họa ở trang chủ. Vé thật dùng QR thật (QRCodeSVG) để quét được.
function pseudoQrCells(seed) {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  const cells = [];
  for (let i = 0; i < 64; i++) {
    cells.push((hash >> (i % 24)) & 1);
  }
  return cells;
}

export function QrFake({ seed }) {
  const cells = pseudoQrCells(seed || "TICKET");
  return (
    <div className="qr-fake">
      {cells.map((on, i) => (
        <span key={i} style={{ opacity: on ? 1 : 0.08 }} />
      ))}
    </div>
  );
}

export default function TicketStub({ trip, seatNumbers, qrCode, status = "PENDING", passengerName, bookingId, phone, amount }) {
  const stampLabel = { USED: "ĐÃ SỬ DỤNG", CONFIRMED: "ĐÃ XÁC NHẬN", CANCELLED: "ĐÃ HỦY", NO_SHOW: "VẮNG MẶT" }[status] || null;
  return (
    <div className="flex rounded-2xl overflow-hidden shadow-lg shadow-ink/10 border border-ink/10 bg-paper relative">
      <div className="flex-1 p-5">
        <div className="flex items-center justify-between mb-3">
          <span className="font-mono text-xs uppercase tracking-wider text-ink-60">Vé xe khách</span>
          {stampLabel && (
            <span className={`stamp font-display text-xs font-bold border-2 rounded px-2 py-0.5 ${status === "CANCELLED" || status === "NO_SHOW" ? "text-coral border-coral" : "text-teal border-teal"}`}>
              {stampLabel}
            </span>
          )}
        </div>
        <p className="font-display text-2xl font-semibold leading-tight">
          {trip.origin} <span className="text-amber">→</span> {trip.destination}
        </p>
        <p className="text-ink-60 text-sm mt-1">
          {new Date(trip.departure_time).toLocaleString("vi-VN", { dateStyle: "full", timeStyle: "short" })}
        </p>
        {trip.bus_type && <p className="text-sm mt-2">{trip.bus_type}<br />Biển số <b className="font-mono">{trip.bus_plate || "chưa gán"}</b></p>}
        <div className="flex flex-wrap gap-x-6 gap-y-3 mt-4 font-mono text-sm">
          {bookingId && (
            <div>
              <p className="text-ink-60 text-xs uppercase">Mã đặt vé</p>
              <p className="font-semibold text-base">{bookingCode(bookingId)}</p>
            </div>
          )}
          <div>
            <p className="text-ink-60 text-xs uppercase">Ghế</p>
            <p className="font-semibold text-base">{seatText(trip?.bus_type, seatNumbers)}</p>
          </div>
          {passengerName && (
            <div>
              <p className="text-ink-60 text-xs uppercase">Hành khách</p>
              <p className="font-semibold text-base">{passengerName}</p>
            </div>
          )}
          {phone && (
            <div>
              <p className="text-ink-60 text-xs uppercase">Điện thoại</p>
              <p className="font-semibold text-base">{phone}</p>
            </div>
          )}
          {amount != null && (
            <div>
              <p className="text-ink-60 text-xs uppercase">Tiền vé</p>
              <p className="font-semibold text-base">{money(amount)}</p>
            </div>
          )}
        </div>
      </div>
      <div className="ticket-perf w-px shrink-0" />
      <div className="w-40 shrink-0 bg-ink text-paper flex flex-col items-center justify-center gap-2 p-3">
        {qrCode && status !== "CANCELLED" ? <QRCodeSVG value={qrCode} size={128} includeMargin className="rounded" /> : <div className="w-16 h-16 rounded border border-dashed border-paper/30" />}
        <p className="font-mono text-[10px] text-paper/60 text-center break-all">{qrCode || "Chưa xuất vé"}</p>
      </div>
    </div>
  );
}
