import React, { useEffect, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { staffApi, unwrapError } from "../api.js";
import PageHead from "../components/PageHead.jsx";
import TicketStub from "../components/TicketStub.jsx";
import { dateTime, methodLabel } from "../lib/format.js";

// Xem lại và in lại vé của một hóa đơn đã bán
export default function CounterSaleDetailPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const date = params.get("date") || undefined;
  const scope = params.get("scope") || undefined;
  const [invoice, setInvoice] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    staffApi.sales(date, scope).then((d) => {
      const found = d.items.find((i) => String(i.id) === id);
      if (found) setInvoice(found); else setError("Không tìm thấy hóa đơn này trong danh sách đã bán.");
    }).catch((e) => setError(unwrapError(e).message));
  }, [id, date, scope]);
  const i = invoice;
  const [origin, destination] = (i?.route || "").split(" → ");

  return (
    <div className="max-w-xl mx-auto px-5 py-10">
      <PageHead back={`/staff/counter/sales?${params}`} backLabel="Danh sách đã bán" eyebrow="Quầy vé" title="Vé của khách"
        subtitle={i ? `Hóa đơn ${i.invoice_no} · ${dateTime(i.issued_at)} · ${methodLabel(i.payment_method)}` : undefined} />
      {error && <p className="text-coral text-sm">{error}</p>}
      {i && (
        <>
          <div className="print-ticket">
            <TicketStub trip={{ origin, destination, departure_time: i.departure_time, bus_type: i.bus_type, bus_plate: i.bus_plate }}
              seatNumbers={i.seats.split(",").map((s) => s.trim())} qrCode={i.ticket_code} status={i.status === "CANCELLED" ? "CANCELLED" : "CONFIRMED"}
              passengerName={i.customer_name} phone={i.customer_phone} amount={i.amount} bookingId={i.booking_id} />
          </div>
          {i.status !== "CANCELLED" && (
            <div className="print:hidden flex justify-center mt-4">
              <button onClick={() => window.print()} className="bg-amber text-ink font-medium rounded-lg px-5 py-2.5 text-sm">In lại vé</button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
