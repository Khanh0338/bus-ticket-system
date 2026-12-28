import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { tripApi, operatorApi, unwrapError } from "../api.js";
import PageHead from "../components/PageHead.jsx";
import { money, dateTime } from "../lib/format.js";
import TripActions from "../components/TripActions.jsx";

export default function OperatorTripOverviewPage() {
  const { tripId } = useParams();
  const [trip, setTrip] = useState(null);
  const [pax, setPax] = useState(null);
  const [error, setError] = useState(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    tripApi.get(tripId).then(setTrip).catch((e) => setError(unwrapError(e).message));
    operatorApi.passengers(tripId).then(setPax).catch((e) => setError(unwrapError(e).message));
  }, [tripId, version]);

  const revenue = pax ? pax.passengers.reduce((s, p) => s + Number(p.amount), 0) : 0;
  const fill = trip && pax ? Math.round((pax.soldSeats / trip.total_seats) * 100) : 0;
  const card = (label, value, sub) => (
    <div className="bg-paper border border-ink/10 rounded-xl px-4 py-3"><p className="text-xs text-ink-60">{label}</p><p className="font-display text-2xl font-semibold">{value}</p>{sub && <p className="text-xs text-ink-60">{sub}</p>}</div>
  );
  const row = (k, v) => <div className="flex justify-between py-2 border-b border-ink/10 text-sm"><span className="text-ink-60">{k}</span><span className="font-medium">{v}</span></div>;

  return (
    <div className="max-w-4xl mx-auto px-5 py-10">
      <PageHead eyebrow={`Chuyến #${tripId}`} title="Tổng quan" />
      {error && <p className="text-coral text-sm mb-3">{error}</p>}
      {trip && (
        <div className="bg-paper border border-ink/10 rounded-2xl px-5 py-2 mb-5 max-w-xl">
          {row("Tuyến", `${trip.origin} → ${trip.destination}`)}{row("Khởi hành", dateTime(trip.departure_time))}
          {row("Xe", `${trip.bus_type}${trip.bus_plate ? " · " + trip.bus_plate : ""}`)}{row("Giá vé", money(trip.price))}{row("Tổng số ghế", trip.total_seats)}
        </div>
      )}
      {trip && trip.status !== "CANCELLED" && new Date(trip.departure_time) > new Date() && (
        <Link to={`/operator/trips/${tripId}/settings`} className="inline-block bg-amber rounded-lg px-5 py-2.5 text-sm font-medium mb-5">✎ Sửa thông tin chuyến</Link>
      )}
      {pax && trip && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {card("Ghế đã bán", `${pax.soldSeats} / ${trip.total_seats}`, `Lấp đầy ${fill}%`)}
          {card("Đã lên xe", `${pax.boardedSeats} / ${pax.soldSeats}`)}
          {card("Ghế đang giữ", pax.heldSeats, "chưa thanh toán")}
          {card("Doanh thu chuyến", money(revenue), `${pax.passengers.length} đơn`)}
        </div>
      )}
      {trip && <TripActions trip={trip} onChanged={() => setVersion((v) => v + 1)} />}
    </div>
  );
}
