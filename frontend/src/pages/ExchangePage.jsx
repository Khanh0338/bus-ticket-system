import React, { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { QRCodeSVG } from "qrcode.react";
import { bookingApi, paymentApi, tripApi, unwrapError } from "../api.js";
import SeatMap from "../components/SeatMap.jsx";
import PageHead from "../components/PageHead.jsx";
import { buildVietQR } from "../lib/vietqr.js";
import { money, dateTime } from "../lib/format.js";

// Đổi chuyến: chọn chuyến cùng tuyến -> chọn ghế -> trả phần chênh lệch (nếu có)
export default function ExchangePage() {
  const { bookingId } = useParams();
  const navigate = useNavigate();
  const [info, setInfo] = useState(null);
  const [trips, setTrips] = useState([]);
  const [tripId, setTripId] = useState(null);
  const [layout, setLayout] = useState(null);
  const [unavailable, setUnavailable] = useState([]);
  const [selected, setSelected] = useState([]);
  const [pending, setPending] = useState(null); // yêu cầu đổi đang chờ trả tiền
  const [qr, setQr] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    bookingApi.exchangeCheck(bookingId).then(async (d) => {
      setInfo(d);
      const list = await tripApi.search({ origin: d.trip.origin, destination: d.trip.destination });
      setTrips(list.filter((t) => t.id !== d.trip.id && t.operator_id === d.trip.operator_id));
    }).catch((e) => setError(unwrapError(e).message));
  }, [bookingId]);

  async function pick(id) {
    setTripId(id); setLayout(null); setSelected([]); setError(null);
    try {
      const [l, st] = await Promise.all([tripApi.getSeats(id), bookingApi.seatStatus(id)]);
      setLayout(l);
      setUnavailable([...st.sold, ...st.held]);
    } catch (e) { setError(unwrapError(e).message); }
  }

  // Đang chờ chuyển khoản: hỏi trạng thái mỗi 3 giây
  useEffect(() => {
    if (!pending) return undefined;
    const poll = setInterval(() => {
      bookingApi.getExchange(pending.id).then((x) => {
        if (x.status === "DONE") navigate(`/tickets/${bookingId}`);
        if (x.status === "EXPIRED") { setPending(null); setError("Yêu cầu đổi đã hết hạn. Nếu bạn đã chuyển tiền, hệ thống sẽ ghi nhận để hoàn lại."); }
      }).catch(() => {});
    }, 3000);
    return () => clearInterval(poll);
  }, [pending, bookingId, navigate]);

  if (!info) return <p className="max-w-3xl mx-auto px-5 py-10 text-sm text-ink-60">{error || "Đang tải..."}</p>;

  const count = info.seats.length;
  const trip = trips.find((t) => t.id === tripId);
  const newTotal = trip ? Math.max(1000, Number(trip.price) * count - info.discount) : 0;
  const diff = newTotal - info.paid;
  const toggle = (s) => setSelected((p) => (p.includes(s) ? p.filter((x) => x !== s) : p.length < count ? [...p, s] : [...p.slice(1), s]));

  async function submit() {
    setBusy(true); setError(null);
    try {
      const r = await bookingApi.exchange(bookingId, { tripId, seatNumbers: selected });
      if (!r.needPayment) return navigate(`/tickets/${bookingId}`);
      setQr(await paymentApi.getQrSetting());
      setPending(r.exchange);
    } catch (e) { setError(unwrapError(e).message); }
    finally { setBusy(false); }
  }

  async function payMock() {
    setError(null);
    try { await bookingApi.confirmExchange(pending.id); navigate(`/tickets/${bookingId}`); }
    catch (e) { setError(unwrapError(e).message); }
  }

  return (
    <div className="max-w-3xl mx-auto px-5 py-10">
      <PageHead back="/my-bookings" backLabel="Vé của tôi" eyebrow="Đổi chuyến (1 lần duy nhất)" title={`${info.trip.origin} → ${info.trip.destination}`}
        subtitle={`Vé hiện tại: ${dateTime(info.trip.departure_time)} · ghế ${info.seats.join(", ")} · ${money(info.paid)}`} />

      {!info.allowed ? <p className="text-coral text-sm">{info.reason}</p> : pending ? (
        <div className="bg-paper border border-ink/10 rounded-2xl p-5 text-center">
          <p className="text-sm font-medium mb-3">Trả thêm {money(pending.diff)} để hoàn tất đổi chuyến (giữ ghế 5 phút)</p>
          {qr?.enabled ? (
            <>
              <QRCodeSVG value={buildVietQR({ bin: qr.bin, accountNo: qr.accountNo, amount: pending.diff, memo: `${qr.memoPrefix} ${pending.id.slice(0, 8)}` })} size={240} includeMargin className="mx-auto rounded-lg border border-ink/10" />
              <p className="text-xs font-mono text-ink-60 mt-2">{qr.bankName} · STK {qr.accountNo} · Nội dung: {qr.memoPrefix} {pending.id.slice(0, 8)}</p>
              <p className="text-sm text-amber-dark mt-3">Đang chờ ngân hàng báo đã nhận tiền...</p>
            </>
          ) : (
            <button onClick={payMock} className="bg-ink text-paper rounded-lg px-6 py-2.5 text-sm">Thanh toán {money(pending.diff)}</button>
          )}
          {error && <p className="text-coral text-sm mt-3">{error}</p>}
        </div>
      ) : (
        <>
          <h2 className="font-display text-lg font-semibold mb-2">1. Chọn chuyến mới</h2>
          {trips.length === 0 && <p className="text-sm text-ink-60">Chưa có chuyến khác cùng tuyến.</p>}
          <div className="space-y-2 mb-5">
            {trips.map((t) => (
              <button key={t.id} onClick={() => pick(t.id)} className={`w-full flex justify-between rounded-xl border px-4 py-3 text-sm text-left ${t.id === tripId ? "border-amber bg-amber/10" : "border-ink/10 hover:border-amber"}`}>
                <span>{dateTime(t.departure_time)} · {t.bus_type}</span><span className="font-mono">{money(t.price)}</span>
              </button>
            ))}
          </div>

          {layout && (
            <>
              <h2 className="font-display text-lg font-semibold mb-2">2. Chọn {count} ghế</h2>
              <div className="bg-paper border border-ink/10 rounded-2xl p-5 mb-5"><SeatMap decks={layout.decks} selected={selected} unavailable={unavailable} onToggle={toggle} /></div>
              <div className="bg-paper-dim/70 rounded-xl p-4 text-sm space-y-2">
                <p>Giá mới: <b>{money(newTotal)}</b> · {diff > 0 ? <>Trả thêm <b>{money(diff)}</b></> : diff < 0 ? <>Được hoàn <b>{money(-diff)}</b> (nhận tiền mặt tại quầy bằng phiếu hoàn tiền trong “Vé của tôi”)</> : "Không phải trả thêm"}</p>
              </div>
              <button onClick={submit} disabled={busy || selected.length !== count} className="mt-4 bg-amber text-ink font-medium rounded-full px-8 py-2.5 text-sm disabled:opacity-50">{busy ? "Đang xử lý..." : "Xác nhận đổi chuyến"}</button>
            </>
          )}
          {error && <p className="text-coral text-sm mt-3">{error}</p>}
        </>
      )}
    </div>
  );
}
