// Thanh toán bằng mã QR
import { seatText } from "../lib/seats.js";
import React, { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { QRCodeSVG } from "qrcode.react";
import { bookingApi, paymentApi, tripApi, unwrapError } from "../api.js";
import { buildVietQR } from "../lib/vietqr.js";

const money = (v) => Number(v).toLocaleString("vi-VN") + "đ";


export default function CheckoutPage() {
  const { bookingId } = useParams();
  const [booking, setBooking] = useState(null);
  const [trip, setTrip] = useState(null);
  const [simulateFailure, setSimulateFailure] = useState(false);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [qrSetting, setQrSetting] = useState(null);
  const [now, setNow] = useState(Date.now());
  const navigate = useNavigate();

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    bookingApi.get(bookingId).then(setBooking);
    paymentApi.getQrSetting().then(setQrSetting).catch(() => setQrSetting(null));
  }, [bookingId]);

  useEffect(() => {
    if (booking?.trip_id) tripApi.get(booking.trip_id).then(setTrip).catch(() => {});
  }, [booking?.trip_id]);

  // Sau khi hiện QR: hỏi trạng thái đơn mỗi 3 giây, khi ngân hàng báo đã nhận tiền (CONFIRMED) thì tự chuyển sang vé
  useEffect(() => {
    if (!showQr) return undefined;
    const poll = setInterval(() => {
      bookingApi.get(bookingId).then((b) => {
        setBooking(b);
        if (b.status === "CONFIRMED") navigate(`/tickets/${b.id}`);
      }).catch(() => {});
    }, 3000);
    return () => clearInterval(poll);
  }, [showQr, bookingId, navigate]);

  async function handleConfirm() {
    setLoading(true);
    setError(null);
    try {
      const result = await bookingApi.confirm(bookingId, { method: "MOCK_CARD", simulateFailure });
      navigate(`/tickets/${result.booking.id}`, { state: result });
    } catch (err) {
      setError(unwrapError(err).message);
    } finally {
      setLoading(false);
    }
  }

  if (!booking) return <p className="text-ink-60 text-sm max-w-md mx-auto mt-16 px-5">Đang tải đơn đặt vé...</p>;

  const seats = booking.seat_numbers.split(",");
  const expiresIn = Math.max(0, Math.round((new Date(booking.expires_at) - now) / 1000));
  const expired = expiresIn === 0;
  const mm = String(Math.floor(expiresIn / 60)).padStart(2, "0");
  const ss = String(expiresIn % 60).padStart(2, "0");

  return (
    <div className="max-w-md mx-auto px-5 py-10">
      <p className="font-mono text-xs uppercase tracking-widest text-amber-dark mb-1">Bước 2/2</p>
      <h1 className="font-display text-3xl font-semibold mb-6">Xác nhận thanh toán</h1>

      <div className="bg-paper border border-ink/10 rounded-2xl p-5 shadow-sm mb-5">
        <div className="flex justify-between text-sm py-1.5">
          <span className="text-ink-60">Mã đơn</span>
          <span className="font-mono">{booking.id.slice(0, 8)}...</span>
        </div>
        <div className="flex justify-between text-sm py-1.5">
          <span className="text-ink-60">Ghế</span>
          <span className="font-mono font-medium">{seatText(trip?.bus_type, seats)}</span>
        </div>
        {Number(booking.discount_amount) > 0 && (
          <div className="flex justify-between text-sm py-1.5">
            <span className="text-ink-60">Giảm giá ({booking.coupon_code})</span>
            <span className="font-mono text-teal">-{money(booking.discount_amount)}</span>
          </div>
        )}
        <div className="flex justify-between text-sm py-1.5 border-t border-ink/10 mt-1.5 pt-2.5">
          <span className="text-ink-60">Tổng tiền</span>
          <span className="font-display font-semibold text-lg">{money(booking.total_amount)}</span>
        </div>
      </div>

      <div className={`rounded-xl px-4 py-2.5 text-xs font-mono mb-5 border ${expired ? "bg-coral/10 border-coral/30 text-coral" : "bg-amber/10 border-amber/30 text-amber-dark"}`}>
        {expired
          ? "Đã hết thời gian giữ ghế. Vui lòng quay lại chọn ghế."
          : `Ghế được giữ trong ${mm}:${ss} — vui lòng hoàn tất thanh toán trước khi hết hạn.`}
      </div>

      {qrSetting && !qrSetting.enabled && new URLSearchParams(window.location.search).has("test") && (
      <label className="flex items-center gap-2 text-xs text-ink-60 mb-5 font-mono">
        <input type="checkbox" checked={simulateFailure} onChange={(e) => setSimulateFailure(e.target.checked)} />
        Thử trường hợp thanh toán thất bại
      </label>
      )}

      {error && <p className="text-coral text-sm mb-3">{error}</p>}

      {!showQr || !qrSetting?.enabled ? (
        <button
          onClick={() => (qrSetting?.enabled ? setShowQr(true) : handleConfirm())}
          disabled={expired}
          className="w-full bg-ink text-paper font-medium rounded-lg py-3 text-sm hover:bg-ink/90 transition-colors disabled:opacity-50"
        >
          {`Thanh toán ${money(booking.total_amount)}`}
        </button>
      ) : (
        <div className="bg-paper border border-ink/10 rounded-2xl p-5 shadow-sm text-center">
          <p className="text-sm font-medium mb-3">Quét mã QR bằng app ngân hàng để chuyển khoản</p>
          <QRCodeSVG
            value={buildVietQR({ bin: qrSetting.bin, accountNo: qrSetting.accountNo, amount: booking.total_amount, memo: `${qrSetting.memoPrefix} ${booking.id.slice(0, 8)}` })}
            size={240}
            includeMargin
            className="mx-auto rounded-lg border border-ink/10"
          />
          <div className="text-xs font-mono text-ink-60 mt-3 space-y-0.5">
            <p>{qrSetting.bankName} · STK: {qrSetting.accountNo}</p>
            <p>Chủ TK: {qrSetting.accountName}</p>
            <p>Số tiền: {money(booking.total_amount)}</p>
            <p>Nội dung: {qrSetting.memoPrefix} {booking.id.slice(0, 8)}</p>
          </div>
          <div className={`mt-4 rounded-xl px-4 py-3 text-sm border ${booking.status === "PENDING_PAYMENT" && !expired ? "bg-amber/10 border-amber/30 text-amber-dark" : "bg-coral/10 border-coral/30 text-coral"}`}>
            {booking.status === "PENDING_PAYMENT" && !expired
              ? "Đang chờ ngân hàng báo đã nhận tiền... Trang sẽ tự chuyển sang vé khi thanh toán thành công, bạn không cần bấm gì thêm."
              : "Đơn đã hết hạn hoặc bị hủy. Nếu bạn đã chuyển tiền, vui lòng liên hệ hỗ trợ để được hoàn tiền."}
          </div>
          <button onClick={() => setShowQr(false)} className="mt-2 text-xs text-ink-60 hover:text-amber-dark">
            Quay lại
          </button>
        </div>
      )}
    </div>
  );
}
