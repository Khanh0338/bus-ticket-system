import React, { useState } from "react";
import { operatorApi, unwrapError } from "../api.js";
import ConfirmDialog from "./ConfirmDialog.jsx";

const cls = "rounded-lg border border-ink/15 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber";

// Dời giờ hoặc hủy chuyến; khách được email tự động
export default function TripActions({ trip, onChanged }) {
  const [time, setTime] = useState("");
  const [reason, setReason] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [moving, setMoving] = useState(false);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  if (new Date(trip.departure_time) <= new Date()) return null;

  async function run(fn, text) {
    setBusy(true); setMsg(null);
    try {
      const d = await fn();
      setMsg({ ok: true, text: `${text} Đã gửi email cho ${d.affected} đơn.` });
      setConfirming(false); setMoving(false); setTime("");
      onChanged();
    } catch (e) { setMsg({ ok: false, text: unwrapError(e).message }); }
    finally { setBusy(false); }
  }

  const cancelled = trip.status === "CANCELLED";
  return (
    <section className="bg-paper border border-ink/10 rounded-2xl p-5 mt-6 space-y-4">
      <h2 className="font-display text-lg font-semibold">{cancelled ? "Chuyến đã hủy" : "Dời hoặc hủy chuyến"}</h2>
      {!cancelled && (
        <>
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-sm">Giờ khởi hành mới (giờ Việt Nam)<input type="datetime-local" value={time} onChange={(e) => setTime(e.target.value)} className={cls + " block mt-1"} /></label>
            <button disabled={!time || busy} onClick={() => setMoving(true)} className="border border-ink/20 rounded-lg px-4 py-2 text-sm hover:border-amber disabled:opacity-40">Dời chuyến</button>
          </div>
          {moving && time && (
            <ConfirmDialog title="Bạn có muốn dời chuyến không?" confirmLabel="Có, dời chuyến" busy={busy} onCancel={() => setMoving(false)} onConfirm={() => run(() => operatorApi.reschedule(trip.id, `${time}:00+07:00`), "Đã dời chuyến.")}>
              <p>Giờ khởi hành mới: <b>{time.replace("T", " ")}</b></p>
              <p>Khách đã mua vé sẽ được gửi email.</p>
            </ConfirmDialog>
          )}
          <p className="text-xs text-ink-60">Khách đã mua được hủy vé miễn phí sau khi chuyến đổi giờ.</p>
          <input placeholder="Lý do hủy chuyến" value={reason} onChange={(e) => setReason(e.target.value)} className={cls + " w-full"} />
        </>
      )}
      {cancelled ? (
        <button disabled={busy} onClick={() => run(() => operatorApi.cancelTrip(trip.id), "Đã xử lý lại.")} className="text-sm text-ink-60 underline">Xử lý lại các đơn còn sót</button>
      ) : confirming ? (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span className="text-coral">Hủy chuyến sẽ hủy mọi vé và hoàn 100%. Không hoàn tác được.</span>
          <button disabled={busy} onClick={() => run(() => operatorApi.cancelTrip(trip.id, reason), "Đã hủy chuyến.")} className="bg-coral text-paper rounded-lg px-4 py-2">Xác nhận hủy chuyến</button>
          <button onClick={() => setConfirming(false)} className="text-ink-60">Thôi</button>
        </div>
      ) : (
        <button onClick={() => setConfirming(true)} className="border border-coral text-coral rounded-lg px-4 py-2 text-sm">Hủy chuyến</button>
      )}
      {msg && <p className={`text-sm ${msg.ok ? "text-teal" : "text-coral"}`}>{msg.text}</p>}
    </section>
  );
}
