import React from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import { ROLE_LABEL } from "./RequireRole.jsx";
import { homeFor } from "../lib/roles.js";

export default function Header() {
  const { user, isAuthenticated, logout, role } = useAuth();
  const linkCls = "text-paper/70 hover:text-amber transition-colors hidden sm:inline";
  const navigate = useNavigate();

  return (
    <header className="bg-ink text-paper">
      <div className="max-w-5xl mx-auto px-5 py-4 flex items-center justify-between">
        <Link to={isAuthenticated ? homeFor(role) : "/"} className="font-display font-bold text-xl tracking-tight flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-amber inline-block" />
          NHÀ XE QUỐC KHÁNH
        </Link>
        <nav className="flex items-center justify-end flex-wrap gap-x-4 sm:gap-x-6 gap-y-2 font-body text-sm">
          {/* Mỗi vai trò một menu riêng */}
          {(!isAuthenticated || role === "CUSTOMER") && <Link to="/tra-cuu-ve" className={linkCls}>Tra cứu vé</Link>}
          {(!isAuthenticated || role === "CUSTOMER") && <Link to="/lich-trinh" className="text-paper/70 hover:text-amber transition-colors">Lịch trình</Link>}
          {role === "CUSTOMER" && isAuthenticated && <Link to="/my-bookings" className={linkCls}>Vé của tôi</Link>}
          {role === "STAFF" && <Link to="/staff" className={linkCls}>Soát vé theo chuyến</Link>}
          {role === "ADMIN" && <Link to="/operator/trips" className={linkCls}>Trang quản lý</Link>}
          {isAuthenticated ? (
            <>
              <span className="text-paper/70">
                <Link to="/account" className="text-paper font-medium hover:text-amber" title="Tài khoản của tôi">{user.fullName}</Link>
                <span className="ml-2 text-[10px] font-mono uppercase tracking-wide bg-paper/10 text-amber px-2 py-0.5 rounded-full">{ROLE_LABEL[role]}</span>
              </span>
              <button
                onClick={() => { logout(); navigate("/"); window.scrollTo(0, 0); }}
                className="px-3 py-1.5 rounded-full border border-paper/30 hover:border-amber hover:text-amber transition-colors"
              >
                Đăng xuất
              </button>
            </>
          ) : (
            <Link
              to="/login"
              className="px-4 py-1.5 rounded-full bg-amber text-ink font-medium hover:bg-amber-dark transition-colors"
            >
              Đăng nhập
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}
