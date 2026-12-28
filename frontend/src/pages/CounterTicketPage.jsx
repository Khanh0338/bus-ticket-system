import React, { useEffect } from "react";
import TicketStub from "../components/TicketStub.jsx";
import { Link, Navigate, useLocation } from "react-router-dom";
import PageHead from "../components/PageHead.jsx";
import { vnDay } from "../lib/day.js";

// Màn hình sau khi bán vé thành công
export default function CounterTicketPage() {
  const sold = useLocation().state?.sold;
  useEffect(() => { window.scrollTo(0, 0); }, []);
  if (!sold) return <Navigate to="/staff/counter" replace />;
  const { trip, booking, ticket } = sold;
  return (
    <div className="max-w-xl mx-auto px-5 py-10">
      <PageHead eyebrow="Quầy vé" title="Vé đã bán" />
      <div role="status" className="print:hidden bg-teal text-paper rounded-xl px-4 py-3 mb-4 font-medium">✓ Mua vé thành công! Đưa vé hoặc mã vé cho khách.</div>
      <div className="print-ticket">
        <TicketStub trip={trip} seatNumbers={booking.seat_numbers.split(",")} qrCode={ticket.qr_code} status="CONFIRMED"
          passengerName={booking.contact_name} phone={booking.contact_phone} amount={booking.total_amount} bookingId={booking.id} />
      </div>
      <div className="print:hidden flex flex-wrap justify-center gap-3 mt-4">
        <button onClick={() => window.print()} className="border border-ink/20 rounded-lg px-5 py-2.5 text-sm">In vé</button>
        <Link to={`/staff/counter?date=${vnDay(trip.departure_time)}&trip=${trip.id}`} className="bg-amber text-ink font-medium rounded-lg px-5 py-2.5 text-sm">Bán vé tiếp</Link>
      </div>
    </div>
  );
}
