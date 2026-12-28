import React, { useEffect, useState } from "react";
import { useLocation, useParams } from "react-router-dom";
import { bookingApi, reportApi, unwrapError } from "../api.js";
import PageHead from "../components/PageHead.jsx";
import InvoiceView from "../components/InvoiceView.jsx";

// Dùng chung: quản lý xem theo id hóa đơn (/operator|/admin/invoices/:id), khách xem theo mã đơn (/invoices/:bookingId)
export default function InvoiceDetailPage() {
  const { id, bookingId } = useParams();
  const path = useLocation().pathname;
  const manager = path.startsWith("/operator") || path.startsWith("/admin");
  const base = path.startsWith("/admin") ? "/admin" : "/operator";
  const [inv, setInv] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    (manager ? reportApi.invoice(id) : bookingApi.invoice(bookingId)).then(setInv).catch((e) => setError(unwrapError(e).message));
  }, [manager, id, bookingId]);

  return (
    <div className="max-w-3xl mx-auto px-5 py-10">
      <div className="print:hidden"><PageHead useHistory back={manager ? `${base}/invoices` : "/my-bookings"} backLabel={manager ? "Danh sách hóa đơn" : "Vé của tôi"} eyebrow="Hóa đơn" title={inv ? inv.invoice_no : "Hóa đơn"} /></div>
      {error && <p className="text-coral text-sm">{error}</p>}
      {!inv && !error && <p className="text-ink-60 text-sm">Đang tải...</p>}
      {inv && <InvoiceView inv={inv} />}
    </div>
  );
}
