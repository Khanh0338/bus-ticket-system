// Chính sách hủy/đổi vé, tham khảo nhà xe Phương Trang (FUTA). Sửa các con số ở đây nếu nhà xe quy định khác.
const POLICY = {
  farMinutes: 3 * 24 * 60, // còn từ 3 ngày trở lên
  farFeePercent: 15,
  earlyMinutes: 4 * 60, // còn từ 4 tiếng đến dưới 3 ngày
  earlyFeePercent: 20,
  minMinutes: 30,       // còn từ 30 phút đến dưới 4 tiếng: phí cao; dưới 30 phút: không hủy được
  lateFeePercent: 30,
  maxExchanges: 1,
  exchangeMinutes: 4 * 60 // chỉ đổi khi còn từ 4 tiếng (tránh đổi sang chuyến xa để né phí 30%)
};

function cancelQuote(booking, trip, now = Date.now()) {
  const minutes = (new Date(trip.departure_time).getTime() - now) / 60000;
  const paid = Number(booking.total_amount);
  const no = (reason) => ({ allowed: false, reason, minutesLeft: Math.floor(minutes), paid });
  if (booking.status !== "CONFIRMED") return no("Chỉ hủy được vé đã thanh toán");
  if (minutes <= 0) return no("Chuyến đã khởi hành");
  if (!booking.free_cancel && minutes < POLICY.minMinutes) return no(`Còn dưới ${POLICY.minMinutes} phút trước giờ chạy nên không hủy được`);
  const feePercent = booking.free_cancel ? 0 : minutes >= POLICY.farMinutes ? POLICY.farFeePercent : minutes >= POLICY.earlyMinutes ? POLICY.earlyFeePercent : POLICY.lateFeePercent;
  const fee = Math.round((paid * feePercent) / 100);
  return { allowed: true, minutesLeft: Math.floor(minutes), paid, feePercent, fee, refund: paid - fee };
}

function exchangeRefusal(booking, trip, now = Date.now()) {
  const minutes = (new Date(trip.departure_time).getTime() - now) / 60000;
  if (booking.status !== "CONFIRMED") return "Chỉ đổi được vé đã thanh toán";
  if ((booking.exchange_count || 0) >= POLICY.maxExchanges) return "Mỗi vé chỉ được đổi chuyến 1 lần";
  if (minutes <= 0) return "Chuyến đã khởi hành";
  if (!booking.free_cancel && minutes < POLICY.exchangeMinutes) return `Chỉ đổi được khi còn từ ${POLICY.exchangeMinutes / 60} tiếng trước giờ chạy`;
  return null;
}

module.exports = { POLICY, cancelQuote, exchangeRefusal };
