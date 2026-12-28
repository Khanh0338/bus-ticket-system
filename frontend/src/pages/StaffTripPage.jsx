import React, { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { tripApi, staffApi, ticketApi, unwrapError } from "../api.js";
import PageHead from "../components/PageHead.jsx";
import ScanResult from "../components/ScanResult.jsx";
import QrScanner from "../components/QrScanner.jsx";
import SeatMap from "../components/SeatMap.jsx";
import Pager from "../components/Pager.jsx";
import { tabCls } from "../lib/day.js";
import { usePosition } from "../lib/position.js";
import { seatText } from "../lib/seats.js";
import { bookingCode } from "../lib/format.js";
import { readQrFromFile } from "../lib/qr.js";

// Màu ghế trên sơ đồ theo trạng thái lên xe
const SEAT = {
  empty: ["Ghế trống", "bg-paper border-ink/15 text-ink-60/50 cursor-default"],
  waiting: ["Chưa lên xe", "bg-amber border-amber text-ink font-semibold"],
  boarded: ["Đã lên xe", "bg-teal border-teal text-white font-semibold"],
  absent: ["Vắng", "bg-coral/15 border-coral text-coral font-semibold"]
};
const stateOf = (p) => (!p ? "empty" : p.boarded ? "boarded" : p.noShow ? "absent" : "waiting");
const PAGE_SIZE = 8;
const ORDER = { waiting: 0, absent: 1, boarded: 2 }; // gọi khách: người chưa lên xếp trước
const fmt = (d) => new Date(d).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" });

export default function StaffTripPage() {
  const { tripId } = useParams();
  const position = usePosition();
  const canCheck = position === "ASSISTANT"; // chỉ lơ xe soát khách lên xe; nhân viên quầy và tài xế chỉ xem
  const [trip, setTrip] = useState(null);
  const [data, setData] = useState(null);
  const [code, setCode] = useState("");
  const [result, setResult] = useState(null); // { ok, text }
  const [error, setError] = useState(null);
  const [scanning, setScanning] = useState(false);
  const [popup, setPopup] = useState(null);
  const [decks, setDecks] = useState([]);
  const [picked, setPicked] = useState(null); // ghế đang xem thông tin
  const [chosenTab, setTab] = useState(null); // seats | list
  const tab = chosenTab || (position === "DRIVER" ? "list" : "seats"); // tài xế mở thẳng danh sách khách
  const [page, setPage] = useState(1);
  useEffect(() => { tripApi.getSeats(tripId).then((d) => setDecks(d.decks)).catch(() => {}); }, [tripId]);

  const load = useCallback(() => staffApi.manifest(tripId).then(setData).catch((e) => setError(unwrapError(e).message)), [tripId]);
  useEffect(() => { tripApi.get(tripId).then(setTrip).catch(() => {}); load(); }, [tripId, load]);

  const busy = useRef(false);
  async function checkIn(ticketCode) {
    const p = data.passengers.find((x) => x.ticketCode === ticketCode);
    try {
      await ticketApi.checkIn(ticketCode);
      setPopup({ ok: true, title: "Quét mã thành công", text: p ? `${p.contactName} · ${seatText(trip?.bus_type, p.seats)}. Cho khách lên xe.` : "Cho khách lên xe." });
      load();
    } catch (e) {
      const err = unwrapError(e);
      setPopup({ ok: false, title: err.code === "TICKET_ALREADY_USED" ? "Mã đã được sử dụng" : "Không hợp lệ", text: err.message });
    }
  }

  // Mã không có trong danh sách chuyến này: tra cứu để báo rõ là mã sai, đã dùng, đã hủy hay của chuyến khác
  async function explain(c) {
    try {
      const t = await ticketApi.lookup(c);
      if (String(t.trip_id) === String(tripId) && t.status !== "CANCELLED") return checkIn(c);
      const other = await tripApi.get(t.trip_id).catch(() => null);
      const where = other ? `Vé chuyến ${other.origin} → ${other.destination}, ${fmt(other.departure_time)}.` : "";
      if (t.status === "USED") return setPopup({ ok: false, title: "Mã đã được sử dụng", text: `Đã soát lúc ${fmt(t.used_at)}. ${where}` });
      if (t.status === "CANCELLED") return setPopup({ ok: false, title: "Vé đã hủy", text: `Không cho lên xe. ${where}` });
      setPopup({ ok: false, title: "Sai chuyến", text: `${where} Không phải chuyến đang soát.` });
    } catch (e) {
      const err = unwrapError(e);
      setPopup(err.code === "TICKET_NOT_FOUND"
        ? { ok: false, title: "Mã vé sai", text: "Không có vé nào mang mã này. Kêu khách mở lại đúng vé rồi quét lại." }
        : { ok: false, title: "Chưa kiểm tra được", text: err.message });
    }
  }

  // Dùng chung cho quét camera, chụp ảnh và nhập tay
  async function useCode(c) {
    if (busy.current) return;
    busy.current = true;
    setScanning(false);
    setResult(null);
    setPopup({ checking: true, title: "Đang kiểm tra vé…" });
    await (data.passengers.some((p) => p.ticketCode === c) ? checkIn(c) : explain(c));
    busy.current = false;
  }

  async function readPhoto(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setScanning(false);
    setPopup({ checking: true, title: "Đang đọc ảnh…" });
    const found = await readQrFromFile(file).catch(() => null);
    if (found) return useCode(found.trim());
    setPopup({ ok: false, title: "Không đọc được mã", text: "Chụp lại gần và rõ hơn, hoặc nhập mã bằng tay." });
  }

  function submitCode(e) {
    e.preventDefault();
    const c = code.trim();
    if (!c) return;
    useCode(c).then(() => setCode(""));
  }

  async function mark(fn, ticketCode, text) {
    setResult(null);
    try {
      await fn(ticketCode);
      setResult({ ok: true, text });
      load();
    } catch (e) { setResult({ ok: false, text: unwrapError(e).message }); }
  }

  const bySeat = Object.fromEntries((data?.passengers || []).flatMap((p) => p.seats.map((s) => [s, p])));
  const pickedPassenger = picked ? bySeat[picked] : null;
  const seatClass = (seat) => `${SEAT[stateOf(bySeat[seat])][1]}${seat === picked ? " ring-2 ring-ink ring-offset-1" : ""}`;
  const sorted = [...(data?.passengers || [])].sort((a, b) => ORDER[stateOf(a)] - ORDER[stateOf(b)] || String(a.seats[0]).localeCompare(String(b.seats[0]), "vi", { numeric: true }));
  const current = Math.min(page, Math.max(1, Math.ceil(sorted.length / PAGE_SIZE)));
  const shown = sorted.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const waiting = data ? data.passengers.filter((p) => !p.boarded && !p.noShow) : [];
  const pct = data && data.soldSeats ? Math.round((data.boardedSeats / data.soldSeats) * 100) : 0;
  const absent = data ? data.passengers.filter((p) => p.noShow).reduce((n, p) => n + p.seats.length, 0) : 0;

  return (
    <div className="max-w-4xl mx-auto px-5 py-10">
      <PageHead back={position === "CHECKER" ? "/staff" : "/staff/schedule"} backLabel={position === "CHECKER" ? "Danh sách chuyến" : "Lịch chạy của tôi"} eyebrow={canCheck ? "Soát vé" : "Danh sách khách"}
        title={trip ? `${trip.origin} → ${trip.destination}` : `Chuyến #${tripId}`}
        subtitle={trip ? `${fmt(trip.departure_time)}${trip.bus_plate ? ` · ${trip.bus_plate}` : ""}` : null} />
      {error && <p className="text-coral text-sm mb-4">{error}</p>}
      <ScanResult result={popup} onClose={() => setPopup(null)} onNext={() => { setPopup(null); setScanning(true); }} />

      {data && (
        <>
          <div className="bg-paper border border-ink/10 rounded-2xl p-5 mb-5">
            <div className="flex justify-between text-sm mb-2"><span>Đã lên xe</span><span className="font-mono">{data.boardedSeats} / {data.soldSeats} người{absent ? ` · vắng ${absent}` : ""}</span></div>
            <div className="h-2 bg-ink/10 rounded-full overflow-hidden"><div className="h-full bg-teal" style={{ width: `${pct}%` }} /></div>
          </div>

          {canCheck && (<>
          <form onSubmit={submitCode} className="flex gap-3 mb-2">
            <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Nhập mã vé (QR-...)" className="flex-1 rounded-lg border border-ink/15 bg-white px-3 py-2.5 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-amber" />
            <button className="bg-ink text-paper rounded-lg px-6 text-sm hover:bg-ink/90">Soát vé</button>
          </form>
          <button type="button" onClick={() => setScanning((v) => !v)} className="border border-ink/20 rounded-lg px-4 py-2 text-sm mb-3 hover:border-amber">{scanning ? "Tắt camera" : "Quét QR bằng camera"}</button>
          <label className="inline-block border border-ink/20 rounded-lg px-4 py-2 text-sm mb-3 ml-2 cursor-pointer hover:border-amber">
            Chụp ảnh mã
            <input type="file" accept="image/*" capture="environment" onChange={readPhoto} className="hidden" />
          </label>
          {scanning && <div className="mb-3"><QrScanner onScan={(c) => useCode(c.trim())} /></div>}
          {result && <p role="status" className={`text-sm mb-3 ${result.ok ? "text-teal" : "text-coral"}`}>{result.text}</p>}

          </>)}

          <div className="flex flex-wrap gap-2 mt-4" role="tablist">
            <button type="button" role="tab" aria-selected={tab === "seats"} onClick={() => setTab("seats")} className={tabCls(tab === "seats")}>Sơ đồ ghế</button>
            <button type="button" role="tab" aria-selected={tab === "list"} onClick={() => setTab("list")} className={tabCls(tab === "list")}>Danh sách gọi khách ({waiting.length} vé chưa lên)</button>
          </div>

          {tab === "seats" && decks.length > 0 && (
            <section className="bg-paper border border-ink/10 rounded-2xl p-5 mt-3 flex flex-wrap items-start gap-6">
              <SeatMap decks={decks} seatClass={seatClass} onToggle={(s) => setPicked(bySeat[s] && s !== picked ? s : null)}
                legend={Object.entries(SEAT).map(([k, [label, c]]) => <span key={k} className="flex items-center gap-1.5"><i className={`w-3.5 h-3.5 rounded border inline-block ${c}`} />{label}</span>)} />
              <div className="flex-1 min-w-[12rem] border border-ink/10 rounded-xl p-4 text-sm sm:sticky sm:top-4">
                {!pickedPassenger ? <p className="text-ink-60">Bấm vào ghế có khách để xem thông tin.</p> : (
                  <div className="space-y-2">
                    <p className="font-mono">{seatText(trip?.bus_type, pickedPassenger.seats)}</p>
                    <p className="font-medium">{pickedPassenger.contactName}</p>
                    {pickedPassenger.contactPhone && <a href={`tel:${pickedPassenger.contactPhone}`} className="block font-mono text-amber-dark underline">📞 {pickedPassenger.contactPhone}</a>}
                    <p className="text-ink-60">{SEAT[stateOf(pickedPassenger)][0]}</p>
                    {canCheck && !pickedPassenger.boarded && pickedPassenger.ticketCode && <button onClick={() => useCode(pickedPassenger.ticketCode)} className="border border-ink/20 rounded-lg px-3 py-1.5 text-xs hover:border-amber">Cho lên xe</button>}
                  </div>
                )}
              </div>
            </section>
          )}

          {tab === "list" && (<>
          {waiting.length > 0 && <p className="text-sm bg-amber/10 border border-amber/30 rounded-xl px-4 py-3 mt-4">Còn <b>{waiting.reduce((n, p) => n + p.seats.length, 0)} người ({waiting.length} vé) chưa lên xe</b>. Bấm số điện thoại để gọi khách trước giờ chạy.</p>}
          <div className="bg-paper border border-ink/10 rounded-2xl overflow-x-auto mt-3">
            <table className="w-full text-sm text-left">
              <thead className="text-xs uppercase tracking-wide text-ink-60 border-b border-ink/10">
                <tr><th className="px-4 py-3">Ghế</th><th className="px-4 py-3">Họ tên</th><th className="px-4 py-3">Trạng thái</th>{canCheck && <th className="px-4 py-3 text-right">Thao tác</th>}</tr>
              </thead>
              <tbody>
                {data.passengers.length === 0 && <tr><td colSpan={4} className="px-4 py-6 text-ink-60">Chưa có khách nào mua vé chuyến này.</td></tr>}
                {shown.map((p) => (
                  <tr key={p.bookingId} className="border-t border-ink/10">
                    <td className="px-4 py-3 font-mono">{seatText(trip?.bus_type, p.seats)}<span className="block text-xs text-ink-60">{bookingCode(p.bookingId)}</span></td>
                    <td className="px-4 py-3 font-medium">{p.contactName}{p.contactPhone && <a href={`tel:${p.contactPhone}`} className="block font-mono text-xs font-normal text-amber-dark underline">📞 {p.contactPhone}</a>}</td>
                    <td className="px-4 py-3"><span className={`text-xs font-mono px-2 py-0.5 rounded-full ${p.boarded ? "bg-teal/10 text-teal" : p.noShow ? "bg-coral/10 text-coral" : "bg-ink/10 text-ink-60"}`}>{p.boarded ? `Đã lên xe${p.usedAt ? " · " + new Date(p.usedAt).toLocaleTimeString("vi-VN", { timeStyle: "short" }) : ""}` : p.noShow ? "Vắng" : "Chưa lên xe"}</span></td>
                    {canCheck && <td className="px-4 py-3 text-right whitespace-nowrap">
                      {!p.boarded && p.ticketCode && (p.noShow
                        ? <button onClick={() => mark(ticketApi.undoNoShow, p.ticketCode, "Đã bỏ đánh dấu vắng.")} className="text-xs text-ink-60 hover:text-amber-dark mr-3">Bỏ vắng</button>
                        : <button onClick={() => mark(ticketApi.noShow, p.ticketCode, "Đã đánh dấu khách vắng.")} className="text-xs text-coral hover:underline mr-3">Vắng</button>)}
                      <button disabled={p.boarded || !p.ticketCode} onClick={() => useCode(p.ticketCode)} className="border border-ink/20 rounded-lg px-3 py-1.5 text-xs hover:border-amber disabled:opacity-40 disabled:hover:border-ink/20">Cho lên xe</button>
                    </td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {sorted.length > PAGE_SIZE && <Pager page={current} pageSize={PAGE_SIZE} total={sorted.length} onPage={setPage} />}
          </>)}
        </>
      )}
    </div>
  );
}
