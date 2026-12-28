import { seatText } from "../lib/seats.js";
import React, { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { bookingApi, tripApi, ticketApi, unwrapError } from "../api.js";
import Pager from "../components/Pager.jsx";
import { tabCls } from "../lib/day.js";
import RefundSlip from "../components/RefundSlip.jsx";
import { money, dateTime, bookingCode, busLine } from "../lib/format.js";

const STATUS = {
  CONFIRMED: { label: "Đã xác nhận", cls: "bg-teal/10 text-teal" },
  PENDING_PAYMENT: { label: "Chờ thanh toán", cls: "bg-amber/10 text-amber-dark" },
  CANCELLED: { label: "Đã hủy", cls: "bg-coral/10 text-coral" },
  EXPIRED: { label: "Hết hạn giữ ghế", cls: "bg-ink/5 text-ink-60" }
};
const REFUND = { PENDING: "chờ bạn đến quầy nhận", APPROVED: "đã nhận tiền", REJECTED: "bị từ chối" };
const btn = "rounded-lg border border-ink/20 px-3 py-1.5 text-xs hover:border-amber disabled:opacity-40";

// Xem phí trước rồi mới xác nhận hủy; tiền hoàn nhận tại quầy bằng phiếu
function CancelPanel({ booking, onDone, onClose }) {
  const [quote, setQuote] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { bookingApi.cancelQuote(booking.id).then(setQuote).catch((e) => setError(unwrapError(e).message)); }, [booking.id]);

  async function confirm() {
    setBusy(true); setError(null);
    try {
      await bookingApi.cancel(booking.id, { expectedFee: quote.fee });
      onDone();
    } catch (err) {
      const e = unwrapError(err);
      setError(e.message);
      if (e.code === "FEE_CHANGED") bookingApi.cancelQuote(booking.id).then(setQuote);
    } finally { setBusy(false); }
  }

  return (
    <div className="mt-3 rounded-xl bg-paper-dim/70 p-4 text-sm space-y-3">
      {!quote && !error && <p className="text-ink-60">Đang tính phí...</p>}
      {quote && !quote.allowed && <p className="text-coral">{quote.reason}</p>}
      {quote?.allowed && (
        <>
          <p>Phí hủy <b>{quote.feePercent}%</b> ({money(quote.fee)}). Số tiền được hoàn: <b className="text-teal">{money(quote.refund)}</b></p>
          {quote.refund > 0 && <p className="text-xs text-ink-60">Sau khi hủy bạn nhận được phiếu hoàn tiền. Mang phiếu đến quầy vé tại bến để nhận tiền mặt.</p>}
        </>
      )}
      {error && <p className="text-coral">{error}</p>}
      <div className="flex gap-2">
        {quote?.allowed && <button onClick={confirm} disabled={busy} className="rounded-lg bg-coral text-paper px-3 py-1.5 text-xs disabled:opacity-50">{busy ? "Đang hủy..." : "Xác nhận hủy vé"}</button>}
        <button onClick={onClose} className={btn}>Đóng</button>
      </div>
    </div>
  );
}

function ReviewPanel({ booking, onDone, onClose }) {
  const [stars, setStars] = useState(5);
  const [comment, setComment] = useState("");
  const [error, setError] = useState(null);
  async function send() {
    setError(null);
    try { await bookingApi.review(booking.id, { stars, comment }); onDone(); }
    catch (err) { setError(unwrapError(err).message); }
  }
  return (
    <div className="mt-3 rounded-xl bg-paper-dim/70 p-4 space-y-3">
      <div role="radiogroup" aria-label="Số sao">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={stars === n} aria-label={`${n} sao`} onClick={() => setStars(n)} className={`text-2xl ${n <= stars ? "text-amber" : "text-ink/20"}`}>★</button>
        ))}
      </div>
      <textarea value={comment} maxLength={500} onChange={(e) => setComment(e.target.value)} placeholder="Chuyến đi thế nào? (không bắt buộc)" className="w-full rounded-lg border border-ink/15 px-3 py-2 text-sm" rows={3} />
      {error && <p className="text-coral text-sm">{error}</p>}
      <div className="flex gap-2">
        <button onClick={send} className="rounded-lg bg-ink text-paper px-3 py-1.5 text-xs">Gửi đánh giá</button>
        <button onClick={onClose} className={btn}>Đóng</button>
      </div>
    </div>
  );
}

function RefundLine({ refund, booking, trip }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-2 text-xs flex flex-wrap items-center gap-2">
      <p>Hoàn tiền <b>{money(refund.amount)}</b>: {REFUND[refund.status]}{refund.status === "REJECTED" && refund.note ? ` (${refund.note})` : ""}</p>
      {refund.status !== "REJECTED" && <button onClick={() => setOpen(true)} className={btn + " bg-amber/20"}>Xem phiếu hoàn tiền</button>}
      {open && <RefundSlip refund={refund} booking={booking} trip={trip} onClose={() => setOpen(false)} />}
    </div>
  );
}

const TABS = [["upcoming", "Sắp đi"], ["done", "Đã đi"], ["cancelled", "Đã hủy, hết hạn"]];
const PER_PAGE = 4;
function groupOf(b, trip) {
  const holding = b.status === "PENDING_PAYMENT" && new Date(b.expires_at) > new Date();
  if (b.status !== "CONFIRMED" && !holding) return "cancelled";
  return trip && new Date(trip.departure_time) <= new Date() ? "done" : "upcoming";
}

export default function MyBookingsPage() {
  const [bookings, setBookings] = useState(null);
  const [info, setInfo] = useState({}); // bookingId -> { trip, ticket }
  const [panel, setPanel] = useState(null); // { id, kind }
  const [error, setError] = useState(null);
  const [search, setSearch] = useSearchParams();
  const tab = search.get("tab") || "upcoming";
  const page = Number(search.get("page")) || 1;
  const go = (t, n = 1) => setSearch({ tab: t, page: n }, { replace: true });

  const load = useCallback(async () => {
    setPanel(null);
    try {
      const list = await bookingApi.mine();
      setBookings(list);
      const entries = await Promise.all(list.map(async (b) => [b.id, {
        trip: await tripApi.get(b.trip_id).catch(() => null),
        ticket: b.status === "CONFIRMED" ? await ticketApi.byBooking(b.id).catch(() => null) : null
      }]));
      setInfo(Object.fromEntries(entries));
    } catch (e) { setError(unwrapError(e).message); }
  }, []);
  useEffect(() => { load(); }, [load]);

  async function cancelPending(id) {
    setError(null);
    try { await bookingApi.cancel(id, {}); load(); }
    catch (e) { setError(unwrapError(e).message); }
  }

  const ready = bookings !== null && bookings.every((b) => info[b.id]);
  const inTab = (t) => (ready ? bookings.filter((b) => groupOf(b, info[b.id].trip) === t) : []);
  const list = inTab(tab);
  const current = Math.min(page, Math.max(1, Math.ceil(list.length / PER_PAGE)));

  return (
    <div className="max-w-2xl mx-auto px-5 py-10">
      <p className="font-mono text-xs uppercase tracking-widest text-amber-dark mb-1">Lịch sử</p>
      <h1 className="font-display text-3xl font-semibold mb-6">Vé của tôi</h1>
      {error && <p className="text-coral text-sm mb-3">{error}</p>}

      {!ready ? (
        !error && <p className="text-ink-60 text-sm">Đang tải...</p>
      ) : bookings.length === 0 ? (
        <div className="text-center py-14 border border-dashed border-ink/20 rounded-2xl">
          <p className="text-ink-60 mb-3">Bạn chưa đặt vé nào.</p>
          <Link to="/" className="text-amber-dark font-medium text-sm hover:text-amber">Tìm chuyến xe →</Link>
        </div>
      ) : (
        <>
        <div className="flex flex-wrap gap-2 mb-4">
          {TABS.map(([k, label]) => <button key={k} type="button" onClick={() => go(k)} className={tabCls(tab === k)}>{label} ({inTab(k).length})</button>)}
        </div>
        <div className="space-y-3">
          {list.length === 0 && <p className="text-ink-60 text-sm">Không có vé nào trong mục này.</p>}
          {list.slice((current - 1) * PER_PAGE, current * PER_PAGE).map((b) => {
            const { trip, ticket } = info[b.id] || {};
            const status = STATUS[b.status] || STATUS.EXPIRED;
            const upcoming = trip && new Date(trip.departure_time) > new Date();
            const open = panel?.id === b.id ? panel.kind : null;
            const close = () => setPanel(null);
            return (
              <article key={b.id} className="rounded-xl border border-ink/10 bg-paper p-4 shadow-sm">
                <div className="flex justify-between gap-3">
                  <div>
                    <span className={`text-[10px] font-mono uppercase tracking-wide px-2 py-0.5 rounded-full ${status.cls}`}>{status.label}</span>
                    {ticket?.status === "USED" && <span className="ml-2 text-[10px] font-mono uppercase text-teal">Đã lên xe</span>}
                    {ticket?.status === "NO_SHOW" && <span className="ml-2 text-[10px] font-mono uppercase text-coral">Vắng mặt</span>}
                    <p className="font-display text-lg font-semibold mt-1">{trip ? `${trip.origin} → ${trip.destination}` : `Chuyến #${b.trip_id}`}</p>
                    <p className="text-sm text-ink-60 font-mono">{trip ? dateTime(trip.departure_time) : ""} · Ghế {seatText(trip?.bus_type, b.seat_numbers)}</p>
                    <p className="text-xs text-ink-60">Mã đặt vé <b className="font-mono">{bookingCode(b.id)}</b>{trip ? ` · ${busLine(trip)}` : ""}</p>
                    {b.cancel_reason && <p className="text-xs text-coral mt-1">{b.cancel_reason}</p>}
                    {b.free_cancel && b.status === "CONFIRMED" && <p className="text-xs text-amber-dark mt-1">Nhà xe đã đổi giờ: bạn được hủy miễn phí.</p>}
                  </div>
                  <p className="font-mono font-semibold shrink-0">{money(b.total_amount)}</p>
                </div>
                {b.refunds.map((r) => <RefundLine key={r.id} refund={r} booking={b} trip={trip} />)}
                {b.review && <p className="text-xs mt-2"><span className="text-amber-dark">{"★".repeat(b.review.stars)}</span> {b.review.comment}</p>}
                <div className="flex flex-wrap gap-2 mt-3">
                  {b.status === "PENDING_PAYMENT" && new Date(b.expires_at) > new Date() && (
                    <>
                      <Link to={`/checkout/${b.id}`} className={btn}>Thanh toán</Link>
                      <button onClick={() => cancelPending(b.id)} className={btn}>Bỏ giữ ghế</button>
                    </>
                  )}
                  {b.status === "CONFIRMED" && <Link to={`/tickets/${b.id}`} className={btn}>Xem vé</Link>}
                  {b.status === "CONFIRMED" && <Link to={`/invoices/${b.id}`} className={btn}>Hóa đơn</Link>}
                  {b.status === "CONFIRMED" && upcoming && ticket?.status === "VALID" && (
                    <>
                      {!b.exchange_count && <Link to={`/my-bookings/${b.id}/exchange`} className={btn}>Đổi chuyến</Link>}
                      <button onClick={() => setPanel({ id: b.id, kind: "cancel" })} className={btn + " text-coral"}>Hủy vé</button>
                    </>
                  )}
                  {ticket?.status === "USED" && !b.review && <button onClick={() => setPanel({ id: b.id, kind: "review" })} className={btn}>Đánh giá chuyến đi</button>}
                </div>
                {open === "cancel" && <CancelPanel booking={b} onDone={() => { go("cancelled"); load(); }} onClose={close} />}
                {open === "review" && <ReviewPanel booking={b} onDone={load} onClose={close} />}
              </article>
            );
          })}
        </div>
        {list.length > PER_PAGE && <Pager page={current} pageSize={PER_PAGE} total={list.length} onPage={(n) => { go(tab, n); window.scrollTo(0, 0); }} />}
        </>
      )}
    </div>
  );
}
