import axios from "axios";

const BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:8080/api";

const api = axios.create({ baseURL: BASE_URL });

// Gắn token vào mọi request nếu đã đăng nhập (đọc từ localStorage)
api.interceptors.request.use((config) => {
  const token = localStorage.getItem("token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(undefined, (err) => {
  if (err.response?.data?.error?.code === "ACCOUNT_LOCKED" && localStorage.getItem("token")) {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    window.location.assign("/login");
  }
  return Promise.reject(err);
});

// Chuẩn hóa lỗi trả về từ Gateway: { error: { code, message } }
function unwrapError(err) {
  const apiError = err.response?.data?.error;
  return apiError || { code: "UNKNOWN", message: "Có lỗi xảy ra, vui lòng thử lại" };
}

export const authApi = {
  register: (payload) => api.post("/auth/register", payload).then((r) => r.data.data),
  login: (payload) => api.post("/auth/login", payload).then((r) => r.data.data),
  forgotPassword: (email) => api.post("/auth/forgot-password", { email }).then((r) => r.data.data),
  resetPassword: (payload) => api.post("/auth/reset-password", payload).then((r) => r.data.data)
};

export const tripApi = {
  get: (id) => api.get(`/trips/${id}`).then((r) => r.data.data),
  create: (payload) => api.post("/trips", payload).then((r) => r.data.data),
  update: (id, payload) => api.put(`/trips/${id}`, payload).then((r) => r.data.data),
  search: (params) => api.get("/trips", { params }).then((r) => r.data.data),
  getSeats: (tripId) => api.get(`/trips/${tripId}/seats`).then((r) => r.data.data)
};

export const ticketApi = {
  lookup: (code) => api.get("/tickets/lookup", { params: { code } }).then((r) => r.data.data),
  checkIn: (code) => api.post(`/tickets/${encodeURIComponent(code)}/check-in`).then((r) => r.data.data),
  noShow: (code) => api.post(`/tickets/${encodeURIComponent(code)}/no-show`).then((r) => r.data.data),
  undoNoShow: (code) => api.post(`/tickets/${encodeURIComponent(code)}/undo-no-show`).then((r) => r.data.data),
  byBooking: (bookingId) => api.get(`/tickets/by-booking/${bookingId}`).then((r) => r.data.data)
};

export const bookingApi = {
  hold: (payload) => api.post("/bookings/hold", payload).then((r) => r.data.data),
  confirm: (bookingId, payload) => api.post(`/bookings/${bookingId}/confirm`, payload).then((r) => r.data.data),
  get: (bookingId) => api.get(`/bookings/${bookingId}`).then((r) => r.data.data),
  mine: () => api.get("/bookings/mine").then((r) => r.data.data),
  invoice: (bookingId) => api.get(`/bookings/${bookingId}/invoice`).then((r) => r.data.data),
  availability: (ids) => api.get("/bookings/trips/availability", { params: { ids: ids.join(",") } }).then((r) => r.data.data),
  seatStatus: (tripId) => api.get(`/bookings/trips/${tripId}/seat-status`).then((r) => r.data.data),
  cancelQuote: (id) => api.get(`/bookings/${id}/cancel-quote`).then((r) => r.data.data),
  cancel: (id, payload) => api.post(`/bookings/${id}/cancel`, payload).then((r) => r.data.data),
  exchangeCheck: (id) => api.get(`/bookings/${id}/exchange-check`).then((r) => r.data.data),
  exchange: (id, payload) => api.post(`/bookings/${id}/exchange`, payload).then((r) => r.data.data),
  getExchange: (exchangeId) => api.get(`/bookings/exchanges/${exchangeId}`).then((r) => r.data.data),
  confirmExchange: (exchangeId) => api.post(`/bookings/exchanges/${exchangeId}/confirm`).then((r) => r.data.data),
  couponCheck: (payload) => api.post("/bookings/coupon-check", payload).then((r) => r.data.data),
  review: (id, payload) => api.post(`/bookings/${id}/review`, payload).then((r) => r.data.data),
  ratings: () => api.get("/bookings/trips/ratings").then((r) => r.data.data),
  reviews: (tripId) => api.get(`/bookings/trips/${tripId}/reviews`).then((r) => r.data.data)
};

export const staffApi = {
  refunds: () => api.get("/staff/counter/refunds").then((r) => r.data.data),
  payRefund: (id) => api.post(`/staff/counter/refunds/${id}/pay`).then((r) => r.data.data),
  me: () => api.get("/staff/me").then((r) => r.data.data),
  schedule: () => api.get("/staff/schedule").then((r) => r.data.data),
  boarding: () => api.get("/staff/boarding").then((r) => r.data.data),
  counterTrips: (date) => api.get("/staff/counter-trips", { params: { date } }).then((r) => r.data.data),
  sell: (payload) => api.post("/staff/counter/sell", payload).then((r) => r.data.data),
  sales: (date, scope) => api.get("/staff/counter/sales", { params: { date, scope } }).then((r) => r.data.data),
  attendance: () => api.get("/staff/attendance").then((r) => r.data.data),
  salary: (month) => api.get("/staff/salary", { params: { month } }).then((r) => r.data.data),
  allTrips: () => api.get("/staff/counter-trips", { params: { all: 1 } }).then((r) => r.data.data),
  manifest: (tripId) => api.get(`/staff/trips/${tripId}/manifest`).then((r) => r.data.data)
};

export const operatorApi = {
  trips: () => api.get("/operator/schedule").then((r) => r.data.data),
  cancelTrip: (id, reason) => api.post(`/operator/schedule/${id}/cancel`, { reason }).then((r) => r.data.data),
  reschedule: (id, departure_time) => api.post(`/operator/schedule/${id}/reschedule`, { departure_time }).then((r) => r.data.data),
  occupancy: () => api.get("/operator/occupancy").then((r) => r.data.data),
  crew: () => api.get("/operator/crew").then((r) => r.data.data),
  addCrew: (payload) => api.post("/operator/crew", payload).then((r) => r.data.data),
  giveAccount: (id, payload) => api.post(`/operator/crew/${id}/account`, payload).then((r) => r.data.data),
  resetCrewPassword: (id, password) => api.post(`/operator/crew/${id}/password`, { password }).then((r) => r.data.data),
  setCrew: (id, active) => api.patch(`/operator/crew/${id}`, { active }).then((r) => r.data.data),
  crewDay: (date) => api.get("/operator/crew/day", { params: { date } }).then((r) => r.data.data),
  assign: (tripId, employeeIds) => api.put(`/operator/crew/trips/${tripId}`, { employeeIds }).then((r) => r.data.data),
  markAttendance: (payload) => api.post("/operator/crew/attendance", payload).then((r) => r.data.data),
  timesheet: (month) => api.get("/operator/crew/timesheet", { params: { month } }).then((r) => r.data.data),
  coupons: () => api.get("/operator/coupons").then((r) => r.data.data),
  createCoupon: (payload) => api.post("/operator/coupons", payload).then((r) => r.data.data),
  setCoupon: (id, active) => api.patch(`/operator/coupons/${id}`, { active }).then((r) => r.data.data),
  updateCoupon: (id, payload) => api.patch(`/operator/coupons/${id}`, payload).then((r) => r.data.data),
  deleteCoupon: (id) => api.delete(`/operator/coupons/${id}`).then((r) => r.data.data),
  passengers: (tripId) => api.get(`/operator/trips/${tripId}/passengers`).then((r) => r.data.data)
};

export const adminApi = {
  pay: () => api.get("/admin/pay").then((r) => r.data.data),
  savePay: (payload) => api.put("/admin/pay", payload).then((r) => r.data.data),
  listUsers: () => api.get("/admin/users").then((r) => r.data.data),
  setRole: (id, role) => api.patch(`/admin/users/${id}/role`, { role }).then((r) => r.data.data),
  setLock: (id, locked) => api.patch(`/admin/users/${id}/lock`, { locked }).then((r) => r.data.data),
  refunds: () => api.get("/admin/finance/refunds").then((r) => r.data.data),
  transactions: () => api.get("/admin/finance/transactions").then((r) => r.data.data),
  resolveTransaction: (id, note) => api.post(`/admin/finance/transactions/${id}/resolve`, { note }).then((r) => r.data.data),
  audit: (params) => api.get("/admin/audit", { params }).then((r) => r.data.data)
};

export { unwrapError };
export default api;

export const paymentApi = {
  getQrSetting: () => api.get("/payment-settings").then((r) => r.data.data),
  saveQrSetting: (payload) => api.put("/admin/payment-settings", payload).then((r) => r.data.data)
};

export const userApi = {
  updateMe: (payload) => api.put("/users/me", payload).then((r) => r.data.data),
  changePassword: (payload) => api.post("/users/me/password", payload).then((r) => r.data.data),
  passengers: () => api.get("/users/me/passengers").then((r) => r.data.data),
  addPassenger: (payload) => api.post("/users/me/passengers", payload).then((r) => r.data.data),
  removePassenger: (id) => api.delete(`/users/me/passengers/${id}`).then((r) => r.data.data)
};

export const reportApi = {
  range: (from, to) => api.get("/reports/range", { params: { from, to } }).then((r) => r.data.data),
  summary: (period) => api.get("/reports/summary", { params: { period } }).then((r) => r.data.data),
  invoices: (q, range) => api.get("/reports/invoices", { params: { q, ...range } }).then((r) => r.data.data),
  invoice: (id) => api.get(`/reports/invoices/${id}`).then((r) => r.data.data)
};
