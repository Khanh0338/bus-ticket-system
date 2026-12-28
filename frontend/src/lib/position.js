import { useEffect, useState } from "react";
import { staffApi } from "../api.js";
import { useAuth } from "../context/AuthContext.jsx";

// Chức vụ của nhân viên đang đăng nhập. null = đang tải
export function usePosition() {
  const { user, role } = useAuth();
  const [state, setState] = useState({ id: null, position: null });
  useEffect(() => {
    if (role !== "STAFF") return;
    staffApi.me().then((d) => setState({ id: user.id, position: d.position }))
      .catch(() => setState({ id: user.id, position: "UNKNOWN" }));
  }, [role, user?.id]);
  return role === "STAFF" && state.id === user?.id ? state.position : null;
}
