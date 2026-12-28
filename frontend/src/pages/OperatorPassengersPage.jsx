import React, { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { tripApi, operatorApi, unwrapError } from "../api.js";
import PageHead from "../components/PageHead.jsx";

const money = (v) => Number(v).toLocaleString("vi-VN") + "đ";
const fmt = (d) => new Date(d).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" });

export default function OperatorPassengersPage() {
  const { tripId } = useParams();
  const [trip, setTrip] = useState(null);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    tripApi.get(tripId).then(setTrip).catch(() => {});
    operatorApi.passengers(tripId).then(setData).catch((e) => setError(unwrapError(e).message));
  }, [tripId]);

  function exportCsv() {
    const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const safe = (v) => (/^[=+\-@]/.test(String(v || "")) ? "'" + v : v); // Excel không chạy dữ liệu khách nhập như công thức
    const rows = [["STT", "Ghế", "Họ tên", "Số điện thoại", "Email", "Điểm đón", "Điểm trả", "Số tiền", "Trạng thái"]];
    data.passengers.forEach((p, i) => rows.push([i + 1, p.seats.join(" "), safe(p.contactName), `="${p.contactPhone}"`, safe(p.contactEmail), safe(p.pickupPoint || ""), safe(p.dropoffPoint || ""), p.amount, p.boarded ? "Đã lên xe" : p.noShow ? "Vắng" : "Chưa lên xe"]));
    const csv = "\ufeff" + rows.map((r) => r.map(q).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = `hanh-khach-chuyen-${tripId}.csv`;
    a.click();
  }

  const title = trip ? `${trip.origin} → ${trip.destination}` : `Chuyến #${tripId}`;
  const stat = (label, value) => (
    <div className="bg-paper border border-ink/10 rounded-xl px-4 py-3">
      <p className="text-xs text-ink-60">{label}</p><p className="font-display text-2xl font-semibold">{value}</p>
    </div>
  );

  return (
    <div className="max-w-6xl mx-auto px-5 py-10">
      <PageHead
        eyebrow="Hành khách" title={title}
        subtitle={trip ? `${fmt(trip.departure_time)} · ${trip.bus_type}${trip.bus_plate ? ` · ${trip.bus_plate}` : ""}` : null}
        right={data && data.passengers.length > 0 && <button onClick={exportCsv} className="border border-ink/20 rounded-lg px-4 py-2 text-sm hover:border-amber">Tải danh sách (CSV)</button>}
      />
      {error && <p className="text-coral text-sm">{error}</p>}
      {!data && !error && <p className="text-ink-60 text-sm">Đang tải...</p>}
      {data && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5">
            {stat("Ghế đã bán", `${data.soldSeats}${trip ? ` / ${trip.total_seats}` : ""}`)}
            {stat("Đã lên xe", `${data.boardedSeats} / ${data.soldSeats}`)}
            {stat("Ghế đang giữ (chưa thanh toán)", data.heldSeats)}
            {stat("Số đơn", data.passengers.length)}
          </div>
          <div className="bg-paper border border-ink/10 rounded-2xl overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs uppercase tracking-wide text-ink-60 border-b border-ink/10">
                <tr>
                  <th className="px-4 py-3">STT</th><th className="px-4 py-3">Ghế</th><th className="px-4 py-3">Họ tên</th>
                  <th className="px-4 py-3">Số điện thoại</th><th className="px-4 py-3">Điểm đón</th><th className="px-4 py-3">Điểm trả</th>
                  <th className="px-4 py-3">Số tiền</th><th className="px-4 py-3">Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                {data.passengers.length === 0 && <tr><td colSpan={8} className="px-4 py-6 text-ink-60">Chưa có khách nào thanh toán vé chuyến này.</td></tr>}
                {data.passengers.map((p, i) => (
                  <tr key={p.bookingId} className="border-t border-ink/10">
                    <td className="px-4 py-3 text-ink-60">{i + 1}</td>
                    <td className="px-4 py-3 font-mono whitespace-nowrap">{p.seats.join(", ")}</td>
                    <td className="px-4 py-3 font-medium">{p.contactName}<div className="text-xs text-ink-60 font-normal">{p.contactEmail}</div></td>
                    <td className="px-4 py-3 font-mono whitespace-nowrap"><a href={`tel:${p.contactPhone}`} className="text-amber-dark hover:underline">{p.contactPhone}</a></td>
                    <td className="px-4 py-3">{p.pickupPoint || <span className="text-ink-60">Tại bến</span>}</td>
                    <td className="px-4 py-3">{p.dropoffPoint || <span className="text-ink-60">Tại bến</span>}</td>
                    <td className="px-4 py-3 font-mono whitespace-nowrap">{money(p.amount)}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className={`text-xs font-mono px-2 py-0.5 rounded-full ${p.boarded ? "bg-teal/10 text-teal" : "bg-ink/10 text-ink-60"}`}>{p.boarded ? "Đã lên xe" : p.noShow ? "Vắng" : "Chưa lên xe"}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
