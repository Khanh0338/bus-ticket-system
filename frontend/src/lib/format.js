export const money = (v) => Number(v || 0).toLocaleString("vi-VN") + "đ";
export const dateTime = (d) => (d ? new Date(d).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" }) : "");
const METHODS = { BANK_TRANSFER: "Thanh toán qua web", CASH: "Tiền mặt tại quầy", COUNTER_TRANSFER: "Chuyển khoản tại quầy" };
export const methodLabel = (m) => METHODS[m] || "Thanh toán thử";

// Mã đặt vé ngắn (trùng phần đuôi số hóa đơn) và dòng mô tả xe, để biết vé nào, đi xe nào
export const bookingCode = (id) => String(id || "").slice(0, 6).toUpperCase();
export const busLine = (trip) => (trip?.bus_type ? `${trip.bus_type} · Biển số ${trip.bus_plate || "chưa gán"}` : "");
