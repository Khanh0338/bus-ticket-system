import React, { useEffect, useState } from "react";
import { Link, NavLink, matchPath, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import { ROLE_LABEL } from "./RequireRole.jsx";
import { tripApi } from "../api.js";
import { usePosition } from "../lib/position.js";
import { POSITION } from "../lib/day.js";

// Không gian làm việc của nhân viên và quản lý: menu bên trái giống một ứng dụng quản lý
const period = (base) => [
  { to: `${base}/today`, label: "Hôm nay" },
  { to: `${base}/week`, label: "Tuần này" },
  { to: `${base}/month`, label: "Tháng này" },
  { to: `${base}/date`, label: "Chọn ngày" }
];
const stats = { to: "/admin/stats", label: "Thống kê doanh thu", children: [...period("/admin/stats"), { to: "/admin/stats", label: "Biểu đồ nhiều kỳ" }] };
const invoices = { to: "/admin/invoices", label: "Hóa đơn", children: [...period("/admin/invoices"), { to: "/admin/invoices", label: "Tìm tất cả" }] };

const MENU = {
  STAFF: [
    { to: "/staff/schedule", label: "Lịch chạy của tôi", only: ["DRIVER", "ASSISTANT"] },
    { to: "/staff", label: "Soát vé theo chuyến", only: ["ASSISTANT"] },
    { to: "/staff", label: "Khách theo chuyến", only: ["CHECKER"] },
    { to: "/staff/counter", label: "Bán vé tại quầy", only: ["CHECKER"], children: [
      { to: "/staff/counter", label: "Bán vé" },
      { to: "/staff/counter/schedule", label: "Tra lịch trình" },
      { to: "/staff/counter/sales", label: "Vé đã bán" },
      { to: "/staff/counter/refunds", label: "Trả tiền hoàn vé" }
    ] },
    { to: "/staff/attendance", label: "Chấm công", only: ["CHECKER"], children: [
      { to: "/staff/attendance", label: "Lịch làm của tôi" },
      { to: "/staff/attendance/history", label: "Lịch sử công" }
    ] },
    { to: "/staff/salary", label: "Lương của tôi" }
  ],
  ADMIN: [
    { to: "/operator/trips", label: "Chuyến xe", children: [
      { to: "/operator/trips", label: "Hôm nay" },
      { to: "/operator/trips/date", label: "Chọn ngày" },
      { to: "/operator/trips/upcoming", label: "Sắp chạy" },
      { to: "/operator/trips/past", label: "Đã chạy" },
      { to: "/operator/trips/new", label: "Tạo chuyến mới" }
    ] },
    { to: "/operator/crew", label: "Nhân sự, chấm công", children: [
      { to: "/operator/crew/assign", label: "Phân công chuyến" },
      { to: "/operator/crew/attendance", label: "Chấm công" },
      { to: "/operator/crew/payroll", label: "Bảng công và lương" },
      { to: "/operator/crew/salary", label: "Mức lương" },
      { to: "/operator/crew/people", label: "Danh sách nhân sự" }
    ] },
    { to: "/operator/coupons", label: "Mã giảm giá" },
    stats,
    invoices,
    { to: "/admin/finance", label: "Đối soát, hoàn tiền", children: [
      { to: "/admin/finance/refunds", label: "Vé hủy, hoàn tiền" },
      { to: "/admin/finance/transactions", label: "Giao dịch cần xử lý" }
    ] },
    { to: "/admin/payment", label: "Thanh toán QR" },
    { to: "/admin/users", label: "Tài khoản", children: [
      { to: "/admin/users/customers", label: "Khách hàng" },
      { to: "/admin/users/staff", label: "Nhân viên" },
      { to: "/admin/users/drivers", label: "Tài xế" },
      { to: "/admin/users/assistants", label: "Lơ xe" },
      { to: "/admin/users/admins", label: "Quản lý" }
    ] },
    { to: "/admin/audit", label: "Nhật ký thao tác" }
  ]
};

export const WORKSPACE_PATH = /^\/(operator|staff|admin|account)(\/|$)/;

const itemCls = ({ isActive }) =>
  `block rounded-lg px-3 py-2 text-sm transition-colors ${isActive ? "bg-paper/15 text-amber font-medium" : "text-paper/75 hover:bg-paper/10 hover:text-paper"}`;

export default function Workspace({ children }) {
  const { user, role, logout } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const position = usePosition();
  // Nhân viên dùng chung một menu, mỗi chức vụ chỉ thấy mục của mình
  const menu = (MENU[role] || []).filter((m) => !m.only || m.only.includes(position));
  const tripMatch = matchPath("/operator/trips/:tripId/*", pathname);
  const tripId = tripMatch && /^\d+$/.test(tripMatch.params.tripId) ? tripMatch.params.tripId : null;
  const [menuOpen, setMenuOpen] = useState(false);
  // Bấm vào menu (kể cả mục đang mở) thì trang hiện lại từ đầu: tab đầu tiên, cuộn lên trên
  const [visit, setVisit] = useState(0);
  const reopen = (e) => { if (e.target.closest("a")) { setVisit((v) => v + 1); window.scrollTo(0, 0); } };
  useEffect(() => { setMenuOpen(false); }, [pathname]);
  const inGroup = (m) => pathname === m.to || pathname.startsWith(m.to + "/");
  const [trip, setTrip] = useState(null);

  useEffect(() => {
    setTrip(null);
    if (role === "ADMIN" && tripId) tripApi.get(tripId).then(setTrip).catch(() => {});
  }, [role, tripId]);

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-paper">
      <aside className="print:hidden md:w-64 md:h-screen md:sticky md:top-0 md:self-start bg-ink text-paper flex flex-col shrink-0">
        <Link to={menu[0]?.to || "/"} className="font-display font-bold text-xl tracking-tight flex items-center gap-2 px-5 py-5">
          <span className="w-2 h-2 rounded-full bg-amber inline-block" /> NHÀ XE QUỐC KHÁNH
        </Link>

        <button onClick={() => setMenuOpen(!menuOpen)} aria-expanded={menuOpen} className="md:hidden mx-3 mb-2 rounded-lg border border-paper/20 px-3 py-2 text-sm text-left">☰ Menu</button>
        <nav onClick={reopen} className={`${menuOpen ? "block" : "hidden"} md:block px-3 flex-1 min-h-0 overflow-y-auto [scrollbar-width:thin] [scrollbar-color:rgba(255,255,255,0.25)_transparent] space-y-1`}>
          {tripId ? (
            <>
              <NavLink to="/operator/trips" end className="block rounded-lg px-3 py-2 text-sm text-paper/60 hover:text-amber">← Tất cả chuyến</NavLink>
              <div className="px-3 pt-3 pb-2">
                <p className="font-mono text-[10px] uppercase tracking-widest text-amber">Chuyến #{tripId}</p>
                <p className="text-sm font-medium">{trip ? `${trip.origin} → ${trip.destination}` : "..."}</p>
              </div>
              <NavLink to={`/operator/trips/${tripId}`} end className={itemCls}>Tổng quan</NavLink>
              <NavLink to={`/operator/trips/${tripId}/passengers`} className={itemCls}>Hành khách</NavLink>
              <NavLink to={`/operator/trips/${tripId}/settings`} className={itemCls}>Sửa thông tin chuyến</NavLink>
            </>
          ) : (
            menu.map((m) => {
              if (!m.children) return <NavLink key={m.to} to={m.to} end={m.to === "/staff"} className={itemCls}>{m.label}</NavLink>;
              const open = inGroup(m);
              return (
                <div key={m.to}>
                  <Link to={m.children[0].to} aria-expanded={open} className={`flex justify-between rounded-lg px-3 py-2 text-sm ${open ? "text-amber font-medium" : "text-paper/75 hover:bg-paper/10 hover:text-paper"}`}>
                    <span>{m.label}</span><span aria-hidden="true">{open ? "▾" : "▸"}</span>
                  </Link>
                  {open && (
                    <div className="ml-4 pl-2 border-l border-paper/15 space-y-0.5 mb-1">
                      {m.children.map((c) => <NavLink key={c.to} to={c.to} end className={itemCls}>{c.label}</NavLink>)}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </nav>

        <div className="px-3 py-4 border-t border-paper/10 space-y-1">
          <NavLink to="/account" className={itemCls}>Tài khoản của tôi</NavLink>
          <div className="px-3 pt-2 text-xs text-paper/60">
            <p className="text-paper font-medium text-sm">{user?.fullName}</p>
            <p className="font-mono">{role === "STAFF" && POSITION[position] ? POSITION[position] : ROLE_LABEL[role]}</p>
          </div>
          <button onClick={() => { logout(); navigate("/"); }} className="w-full text-left rounded-lg px-3 py-2 text-sm text-paper/75 hover:bg-paper/10 hover:text-amber">Đăng xuất</button>
        </div>
      </aside>
      <main key={visit} className="flex-1 min-w-0">{children}</main>
    </div>
  );
}
