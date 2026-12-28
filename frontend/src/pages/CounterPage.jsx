import SeatMap from "../components/SeatMap.jsx";
import { seatText } from "../lib/seats.js";
import React, { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { staffApi, tripApi, bookingApi, unwrapError } from "../api.js";
import Pager from "../components/Pager.jsx";
import PlaceInput from "../components/PlaceInput.jsx";
import PageHead from "../components/PageHead.jsx";
import { money, dateTime, busLine } from "../lib/format.js";
import { vnDay, hm, inputCls } from "../lib/day.js";
import { match } from "../lib/search.js";

const empty = { contactName: "", contactPhone: "", contactEmail: "", method: "CASH" };

export default function CounterPage() {
  const [date, setDate] = useState(() => new URLSearchParams(window.location.search).get("date") || vnDay());
  const [trips, setTrips] = useState(null);
  const [decks, setDecks] = useState([]);
  const [taken, setTaken] = useState(new Set());
  const [seats, setSeats] = useState([]);
  const [form, setForm] = useState(empty);
  const navigate = useNavigate();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  // Danh sách chuyến và màn hình chọn ghế là hai "trang": chuyến đang bán nằm trên địa chỉ (?trip=)
  const [search, setSearch] = useSearchParams();
  const tripId = search.get("trip");
  const trip = trips?.find((t) => String(t.id) === tripId) || null;
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState(1);
  useEffect(() => { setPage(1); }, [date, from, to]);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  useEffect(() => {
    setTrips(null);
    staffApi.counterTrips(date).then(setTrips).catch((e) => { setTrips([]); setError(unwrapError(e).message); });
  }, [date]);

  const shown = trips?.filter((t) => match(t.origin, from) && match(t.destination, to));

  const pageTrips = shown?.slice((page - 1) * 6, page * 6) || [];
  const [used, setUsed] = useState({}); // tripId -> số ghế đã bán hoặc đang giữ
  const pageIds = tripId ? "" : pageTrips.map((t) => t.id).join(",");
  useEffect(() => {
    if (!pageIds) return;
    pageIds.split(",").forEach((id) => bookingApi.seatStatus(id)
      .then((x) => setUsed((m) => ({ ...m, [id]: new Set([...x.sold, ...x.held]).size })))
      .catch(() => {}));
  }, [pageIds]);

  const loadTaken = (id) => bookingApi.seatStatus(id).then((s) => setTaken(new Set([...s.sold, ...s.held])));
  useEffect(() => {
    setSeats([]); setError(null); setDecks([]);
    if (!trip) return;
    window.scrollTo(0, 0);
    tripApi.getSeats(trip.id).then((d) => setDecks(d.decks));
    loadTaken(trip.id);
  }, [trip?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (t) => setSearch({ date, trip: t.id });
  const toggle = (s) => setSeats((l) => (l.includes(s) ? l.filter((x) => x !== s) : [...l, s]));

  async function submit(e) {
    e.preventDefault(); setError(null); setBusy(true);
    try {
      const d = await staffApi.sell({ tripId: trip.id, seatNumbers: seats, ...form });
      navigate("/staff/counter/ticket", { state: { sold: { ...d, trip } } });
    } catch (err) { setError(unwrapError(err).message); loadTaken(trip.id); }
    finally { setBusy(false); }
  }

  return (
    <div className="max-w-6xl mx-auto px-5 py-10">
      {tripId ? (
        <PageHead back={`/staff/counter?date=${date}`} backLabel="Chọn chuyến khác" eyebrow="Quầy vé" title="Chọn ghế và thu tiền" />
      ) : (<>
      <PageHead eyebrow="Quầy vé" title="Bán vé tại quầy" subtitle="Cho khách mua trực tiếp. Chọn chuyến, chọn ghế, thu tiền rồi đưa vé cho khách." />

      <div className="flex flex-wrap items-center gap-2">
        <label className="text-sm">Ngày đi <input type="date" min={vnDay()} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className={inputCls + " ml-1"} /></label>
        <PlaceInput kind="origin" placeholder="Điểm đi" value={from} onChange={setFrom} className={inputCls} />
        <PlaceInput kind="destination" placeholder="Điểm đến" value={to} onChange={setTo} className={inputCls} />
      </div>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3 py-3">
        {shown?.length === 0 && <p className="text-ink-60">Không có chuyến phù hợp trong ngày này. Xem mục “Tra lịch trình” để tìm ngày khác.</p>}
        {pageTrips.map((t) => {
          const left = used[t.id] == null ? null : Math.max(t.total_seats - used[t.id], 0);
          const arrive = t.duration_minutes ? new Date(new Date(t.departure_time).getTime() + t.duration_minutes * 60000) : null;
          return (
            <button key={t.id} onClick={() => pick(t)} className={`text-left border rounded-xl p-4 bg-paper border-ink/15 hover:border-amber`}>
              <span className="flex flex-wrap items-start justify-between gap-3">
                <span className="font-display text-lg font-semibold">{t.origin} → {t.destination}</span>
                <span className="font-display text-lg font-semibold text-amber-dark">{money(t.price)}</span>
              </span>
              <span className="grid grid-cols-2 gap-x-4 gap-y-2 mt-3">
                {[["Giờ đi", dateTime(t.departure_time)], ["Giờ đến (dự kiến)", arrive ? dateTime(arrive) : "—"],
                  ["Biển số xe", t.bus_plate || "Chưa gán"], ["Loại xe", t.bus_type],
                  ["Quãng đường", t.distance_km ? `${t.distance_km} km` : "—"], ["Còn trống", left == null ? "…" : left === 0 ? "Hết chỗ" : `${left} / ${t.total_seats} chỗ`]].map(([k, v]) => (
                  <span key={k} className="block"><span className="block text-xs text-ink-60">{k}</span><span className="block text-sm font-semibold">{v}</span></span>
                ))}
              </span>
            </button>
          );
        })}
      </div>

      {shown?.length > 6 && <div className="mb-5"><Pager page={page} pageSize={6} total={shown.length} onPage={setPage} /></div>}
      </>)}

      {tripId && trips && !trip && <p className="text-ink-60">Chuyến này không còn bán tại quầy. Hãy chọn chuyến khác.</p>}
      {trip && (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="bg-paper border border-ink/10 rounded-2xl p-5">
            <SeatMap decks={decks} selected={seats} unavailable={[...taken]} onToggle={toggle} />
          </div>

          <form onSubmit={submit} className="bg-paper border border-ink/10 rounded-2xl p-5 space-y-3 self-start">
            <div className="bg-ink/5 rounded-lg px-3 py-2 text-sm">
              <p className="font-semibold">{trip.origin} → {trip.destination} · {dateTime(trip.departure_time)}</p>
              <p className="text-ink-60">{busLine(trip)}</p>
            </div>
            <input required placeholder="Họ tên khách" value={form.contactName} onChange={set("contactName")} className={inputCls + " w-full"} />
            <input required placeholder="Số điện thoại" value={form.contactPhone} onChange={set("contactPhone")} className={inputCls + " w-full"} />
            <input type="email" placeholder="Email (không bắt buộc, để gửi hóa đơn)" value={form.contactEmail} onChange={set("contactEmail")} className={inputCls + " w-full"} />
            <select aria-label="Hình thức thu tiền" value={form.method} onChange={set("method")} className={inputCls + " w-full"}>
              <option value="CASH">Tiền mặt</option><option value="COUNTER_TRANSFER">Khách chuyển khoản (đã kiểm tra nhận tiền)</option>
            </select>
            <p className="text-sm">Ghế: <b className="font-mono">{seatText(trip.bus_type, seats) || "chưa chọn"}</b></p>
            <p className="font-display text-2xl font-semibold">{money(trip.price * seats.length)}</p>
            {error && <p className="text-coral text-sm">{error}</p>}
            <button disabled={!seats.length || busy} className="w-full bg-amber text-ink font-medium rounded-lg py-2.5 text-sm disabled:opacity-40">{busy ? "Đang xuất vé..." : "Đã thu tiền, xuất vé"}</button>
          </form>
        </div>
      )}

    </div>
  );
}
