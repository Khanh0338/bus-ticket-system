import React from "react";
import { Navigate } from "react-router-dom";
import { usePosition } from "../lib/position.js";

// Trang chỉ dành cho một số chức vụ; người khác được đưa về "Lịch chạy của tôi"
export default function RequirePosition({ positions, children }) {
  const position = usePosition();
  if (!position) return <p className="px-5 py-10 text-sm text-ink-60">Đang tải...</p>;
  if (position === "UNKNOWN") return <p className="px-5 py-10 text-sm text-coral">Chưa tải được chức vụ, vui lòng tải lại trang.</p>;
  if (!positions.includes(position)) return <Navigate to="/staff/schedule" replace />;
  return children;
}
