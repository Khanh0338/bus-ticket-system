import React, { useEffect, useState } from "react";
import { adminApi, operatorApi, unwrapError } from "../api.js";
import { useAuth } from "../context/AuthContext.jsx";
import { ROLE_LABEL } from "../components/RequireRole.jsx";
import Pager from "../components/Pager.jsx";
import { inputCls } from "../lib/day.js";

const PAGE_SIZE = 10;
const POSITION_TITLE = { CHECKER: "Nhân viên bán vé", DRIVER: "Tài xế", ASSISTANT: "Lơ xe" };

export default function AdminUsersPage({ tab, position }) {
  const { user } = useAuth();
  const [users, setUsers] = useState(null);
  const [msg, setMsg] = useState(null);
  const [error, setError] = useState(null);

  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [crew, setCrew] = useState(null);
  useEffect(() => {
    operatorApi.crew().then(setCrew).catch((e) => { setCrew([]); setError(unwrapError(e).message); });
    adminApi.listUsers().then(setUsers).catch((e) => setError(unwrapError(e).message));
  }, []);
  const needle = q.trim().toLowerCase();
  // Chức vụ nằm trong hồ sơ nhân sự; tài khoản nhân viên chưa có hồ sơ là bán vé
  const recordOf = (u) => crew?.find((e) => String(e.user_id) === String(u.id));
  const positionOf = (u) => recordOf(u)?.position || "CHECKER";
  const codeOf = (u) => recordOf(u)?.code || "";
  const isStaff = tab === "STAFF"; // chỉ nhân sự mới có mã nhân viên
  const group = (users || []).filter((u) => u.role === tab && (!position || positionOf(u) === position));
  if (isStaff) group.sort((a, b) => codeOf(a).localeCompare(codeOf(b), "vi", { numeric: true }));
  const inTab = group.filter((u) => (!needle || [u.fullName, u.email, u.phone, codeOf(u)].some((v) => String(v || "").toLowerCase().includes(needle))));
  const current = Math.min(page, Math.max(1, Math.ceil(inTab.length / PAGE_SIZE)));
  const shown = inTab.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);

  async function run(fn, done) {
    setMsg(null); setError(null);
    try { done(await fn()); }
    catch (e) { setError(unwrapError(e).message); }
  }
  const patch = (updated) => setUsers((list) => list.map((x) => (x.id === updated.id ? { ...x, ...updated } : x)));
  const lock = (u) => run(() => adminApi.setLock(u.id, !u.locked), (d) => { patch(d); setMsg(d.locked ? `Đã khóa ${u.fullName}.` : `Đã mở khóa ${u.fullName}.`); });

  async function change(u, role) {
    setMsg(null); setError(null);
    try {
      const updated = await adminApi.setRole(u.id, role);
      setUsers((list) => list.map((x) => (x.id === u.id ? { ...x, role: updated.role } : x)));
      setMsg(`Đã đổi ${u.fullName} thành "${ROLE_LABEL[role]}". Người này cần đăng nhập lại để quyền mới có hiệu lực.`);
    } catch (e) { setError(unwrapError(e).message); }
  }

  return (
    <div className="max-w-6xl mx-auto px-5 py-10">
      <p className="font-mono text-xs uppercase tracking-widest text-amber-dark mb-1">Quản lý</p>
      <h1 className="font-display text-3xl font-semibold mb-6">{position ? POSITION_TITLE[position] : ROLE_LABEL[tab]} ({group.length})</h1>
      {msg && <p className="text-teal text-sm mb-3">{msg}</p>}
      {error && <p className="text-coral text-sm mb-3">{error}</p>}
      <div className="flex flex-wrap gap-2 mb-3">
        <input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder={isStaff ? "Tìm mã NV, tên, email, SĐT" : "Tìm tên, email, SĐT"} className={inputCls + " w-full md:w-72"} />
      </div>
      {!users || (position && !crew) ? <p className="text-ink-60 text-sm">Đang tải...</p> : (
        <div className="overflow-x-auto rounded-2xl border border-ink/10 bg-paper">
          <table className="w-full text-sm">
            <thead className="text-left text-ink-60 font-mono text-xs uppercase">
              <tr>{isStaff && <th className="p-3">Mã NV</th>}<th className="p-3">Họ tên</th><th className="p-3">Email</th><th className="p-3">SĐT</th><th className="p-3">Vai trò</th><th className="p-3">Trạng thái</th></tr>
            </thead>
            <tbody>
              {shown.map((u) => (
                <tr key={u.id} className="border-t border-ink/10">
                  {isStaff && <td className="p-3 font-mono font-medium">{codeOf(u) || "—"}</td>}
                  <td className="p-3 font-medium">{u.fullName}</td>
                  <td className="p-3">{u.email}</td>
                  <td className="p-3 font-mono">{u.phone || "-"}</td>
                  <td className="p-3">
                    <select value={u.role} disabled={String(u.id) === String(user.id)} onChange={(e) => change(u, e.target.value)}
                      className="rounded-lg border border-ink/15 bg-paper px-2 py-1.5 disabled:opacity-50">
                      {Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                    {String(u.id) === String(user.id) && <span className="ml-2 text-xs text-ink-60">(bạn)</span>}
                  </td>
                  <td className="p-3 whitespace-nowrap">
                    {u.locked && <span className="text-xs font-mono text-coral mr-2">Đã khóa</span>}
                    {String(u.id) !== String(user.id) && <button onClick={() => lock(u)} className={`text-xs hover:underline ${u.locked ? "text-teal" : "text-coral"}`}>{u.locked ? "Mở khóa" : "Khóa"}</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {users && <Pager page={current} pageSize={PAGE_SIZE} total={inTab.length} onPage={setPage} />}
    </div>
  );
}
