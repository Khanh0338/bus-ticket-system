import React, { useEffect } from "react";
import { Route, Routes, Navigate, useLocation } from "react-router-dom";
import Header from "./components/Header.jsx";
import Footer from "./components/Footer.jsx";
import Workspace, { WORKSPACE_PATH } from "./components/Workspace.jsx";
import RequireRole from "./components/RequireRole.jsx";
import { useAuth } from "./context/AuthContext.jsx";
import HomePage from "./pages/HomePage.jsx";
import LoginPage from "./pages/LoginPage.jsx";
import BookingPage from "./pages/BookingPage.jsx";
import CheckoutPage from "./pages/CheckoutPage.jsx";
import TicketPage from "./pages/TicketPage.jsx";
import TicketLookupPage from "./pages/TicketLookupPage.jsx";
import MyBookingsPage from "./pages/MyBookingsPage.jsx";
import AccountPage from "./pages/AccountPage.jsx";
import InvoiceDetailPage from "./pages/InvoiceDetailPage.jsx";
import StatsPage from "./pages/StatsPage.jsx";
import InvoicesPage from "./pages/InvoicesPage.jsx";
import AdminUsersPage from "./pages/AdminUsersPage.jsx";
import AdminPaymentPage from "./pages/AdminPaymentPage.jsx";
import OperatorTripsPage from "./pages/OperatorTripsPage.jsx";
import OperatorTripFormPage from "./pages/OperatorTripFormPage.jsx";
import OperatorTripOverviewPage from "./pages/OperatorTripOverviewPage.jsx";
import OperatorPassengersPage from "./pages/OperatorPassengersPage.jsx";
import StaffBoardingPage from "./pages/StaffBoardingPage.jsx";
import StaffTripPage from "./pages/StaffTripPage.jsx";
import ForgotPasswordPage from "./pages/ForgotPasswordPage.jsx";
import ResetPasswordPage from "./pages/ResetPasswordPage.jsx";
import ExchangePage from "./pages/ExchangePage.jsx";
import OperatorCouponsPage from "./pages/OperatorCouponsPage.jsx";
import OperatorCouponEditPage from "./pages/OperatorCouponEditPage.jsx";
import AdminFinancePage from "./pages/AdminFinancePage.jsx";
import AdminAuditPage from "./pages/AdminAuditPage.jsx";
import CounterPage from "./pages/CounterPage.jsx";
import CounterSchedulePage from "./pages/CounterSchedulePage.jsx";
import CounterSalesPage from "./pages/CounterSalesPage.jsx";
import CounterSaleDetailPage from "./pages/CounterSaleDetailPage.jsx";
import StaffSalaryPage from "./pages/StaffSalaryPage.jsx";
import AdminSalaryPage from "./pages/AdminSalaryPage.jsx";
import CounterRefundsPage from "./pages/CounterRefundsPage.jsx";
import MethodInvoicesPage from "./pages/MethodInvoicesPage.jsx";
import CounterTicketPage from "./pages/CounterTicketPage.jsx";
import PeriodReportPage from "./pages/PeriodReportPage.jsx";
import StaffAttendancePage from "./pages/StaffAttendancePage.jsx";
import OperatorCrewPage from "./pages/OperatorCrewPage.jsx";
import SchedulePage from "./pages/SchedulePage.jsx";
import StaffSchedulePage from "./pages/StaffSchedulePage.jsx";
import RequirePosition from "./components/RequirePosition.jsx";

const HOME = { STAFF: "/staff", ADMIN: "/operator/trips" };
const ADM = ["ADMIN"];
const guard = (roles, el) => <RequireRole roles={roles}>{el}</RequireRole>;
const at = (positions, el) => guard(["STAFF"], <RequirePosition positions={positions}>{el}</RequirePosition>);
const SELLER = ["CHECKER"];
const BOARDER = ["CHECKER", "ASSISTANT"];
// [vai trò, chức vụ]: tài khoản nhân viên được tách theo chức vụ
const USER_TABS = { customers: ["CUSTOMER"], staff: ["STAFF", "CHECKER"], drivers: ["STAFF", "DRIVER"], assistants: ["STAFF", "ASSISTANT"], admins: ["ADMIN"] };
const SCOPES = ["today", "week", "month", "date"];
// key để đổi mục con là trang được dựng lại từ đầu
const reports = (base, roles) => [
  ...SCOPES.map((s) => <Route key={"s" + s} path={`${base}/stats/${s}`} element={guard(roles, <PeriodReportPage key={s} scope={s} />)} />),
  <Route key="sd" path={`${base}/stats/day/:date`} element={guard(roles, <PeriodReportPage scope="day" />)} />,
  <Route key="sm" path={`${base}/stats/method/:method`} element={guard(roles, <MethodInvoicesPage />)} />,
  <Route key="sr" path={`${base}/stats/route/:route`} element={guard(roles, <MethodInvoicesPage />)} />,
  <Route key="s" path={`${base}/stats`} element={guard(roles, <StatsPage />)} />,
  ...SCOPES.map((s) => <Route key={"i" + s} path={`${base}/invoices/${s}`} element={guard(roles, <InvoicesPage key={s} scope={s} />)} />),
  <Route key="i" path={`${base}/invoices`} element={guard(roles, <InvoicesPage key="all" scope="all" />)} />,
  <Route key="id" path={`${base}/invoices/:id`} element={guard(roles, <InvoiceDetailPage />)} />
];

export default function App() {
  const { isAuthenticated, role } = useAuth();
  const { pathname } = useLocation();
  // Đổi trang (kể cả sau khi đăng xuất) thì về đầu trang
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  // Nhân viên và quản lý làm việc trong không gian có menu bên trái; khách hàng dùng giao diện đặt vé
  const workspace = isAuthenticated && role !== "CUSTOMER" && WORKSPACE_PATH.test(pathname);

  // Nhân viên và quản lý không dùng trang đặt vé của khách: đưa thẳng về trang làm việc
  if (isAuthenticated && HOME[role] && /^\/($|lich-trinh|trips\/|checkout\/|tra-cuu-ve)/.test(pathname)) {
    return <Navigate to={HOME[role]} replace />;
  }

  const routes = (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/lich-trinh" element={<SchedulePage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/my-bookings/:bookingId/exchange" element={guard(["CUSTOMER"], <ExchangePage />)} />
      <Route path="/trips/:tripId/seats" element={<BookingPage />} />
      <Route path="/checkout/:bookingId" element={<CheckoutPage />} />
      <Route path="/tickets/:bookingId" element={<TicketPage />} />
      <Route path="/tra-cuu-ve" element={<TicketLookupPage />} />
      <Route path="/my-bookings" element={guard(["CUSTOMER"], <MyBookingsPage />)} />
      <Route path="/invoices/:bookingId" element={guard(["CUSTOMER"], <InvoiceDetailPage />)} />
      <Route path="/account" element={guard(["CUSTOMER", "STAFF", "ADMIN"], <AccountPage />)} />

      <Route path="/staff/check-in" element={<Navigate to="/staff" replace />} />
      <Route path="/staff" element={at(BOARDER, <StaffBoardingPage />)} />
      <Route path="/staff/counter" element={at(SELLER, <CounterPage />)} />
      <Route path="/staff/counter/ticket" element={at(SELLER, <CounterTicketPage />)} />
      <Route path="/staff/counter/schedule" element={at(SELLER, <CounterSchedulePage />)} />
      <Route path="/staff/counter/refunds" element={at(SELLER, <CounterRefundsPage />)} />
      <Route path="/staff/counter/sales" element={at(SELLER, <CounterSalesPage />)} />
      <Route path="/staff/counter/sales/:id" element={at(SELLER, <CounterSaleDetailPage />)} />
      <Route path="/staff/attendance" element={at(SELLER, <StaffAttendancePage key="clock" view="clock" />)} />
      <Route path="/staff/attendance/history" element={at(SELLER, <StaffAttendancePage key="history" view="history" />)} />
      <Route path="/staff/salary" element={guard(["STAFF"], <StaffSalaryPage />)} />
      <Route path="/staff/schedule" element={guard(["STAFF"], <StaffSchedulePage />)} />
      <Route path="/staff/trips/:tripId" element={guard(["STAFF"], <StaffTripPage />)} />

      <Route path="/operator" element={<Navigate to="/operator/trips" replace />} />
      <Route path="/operator/trips" element={guard(ADM, <OperatorTripsPage key="today" mode="today" />)} />
      {["date", "upcoming", "past"].map((m) => <Route key={m} path={`/operator/trips/${m}`} element={guard(ADM, <OperatorTripsPage key={m} mode={m} />)} />)}
      <Route path="/operator/trips/new" element={guard(ADM, <OperatorTripFormPage />)} />
      <Route path="/operator/trips/:tripId" element={guard(ADM, <OperatorTripOverviewPage />)} />
      <Route path="/operator/trips/:tripId/passengers" element={guard(ADM, <OperatorPassengersPage />)} />
      <Route path="/operator/trips/:tripId/settings" element={guard(ADM, <OperatorTripFormPage />)} />
      <Route path="/operator/crew" element={<Navigate to="/operator/crew/assign" replace />} />
      {["assign", "attendance", "payroll", "people"].map((v) => <Route key={v} path={`/operator/crew/${v}`} element={guard(ADM, <OperatorCrewPage key={v} view={v} />)} />)}
      <Route path="/operator/coupons" element={guard(ADM, <OperatorCouponsPage />)} />
      <Route path="/operator/coupons/:id" element={guard(ADM, <OperatorCouponEditPage />)} />

      <Route path="/admin/users" element={<Navigate to="/admin/users/customers" replace />} />
      {Object.entries(USER_TABS).map(([slug, [role, position]]) => <Route key={slug} path={`/admin/users/${slug}`} element={guard(ADM, <AdminUsersPage key={slug} tab={role} position={position} />)} />)}
      <Route path="/admin/salary" element={<Navigate to="/operator/crew/salary" replace />} />
      <Route path="/operator/crew/salary" element={guard(ADM, <AdminSalaryPage />)} />
      <Route path="/admin/payment" element={guard(ADM, <AdminPaymentPage />)} />
      <Route path="/admin/finance" element={<Navigate to="/admin/finance/refunds" replace />} />
      {["refunds", "transactions"].map((v) => <Route key={v} path={`/admin/finance/${v}`} element={guard(ADM, <AdminFinancePage key={v} view={v} />)} />)}
      <Route path="/admin/audit" element={guard(ADM, <AdminAuditPage />)} />
      {reports("/admin", ADM)}
    </Routes>
  );

  if (workspace) return <Workspace>{routes}</Workspace>;
  return (
    <div className="min-h-screen bg-paper font-body">
      <Header />
      {routes}
      <Footer />
    </div>
  );
}
