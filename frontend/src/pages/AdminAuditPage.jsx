import React, { useEffect, useState } from "react";
import { adminApi, unwrapError } from "../api.js";
import PageHead from "../components/PageHead.jsx";
import { dateTime } from "../lib/format.js";
import Pager from "../components/Pager.jsx";
import { vnDay, inputCls } from "../lib/day.js";

const ACTION = {
  CHANGE_ROLE: "Đổi quyền", CREATE_STAFF: "Cấp tài khoản nhân viên", RESET_STAFF_PASSWORD: "Đặt lại mật khẩu nhân viên", LOCK_USER: "Khóa tài khoản", UNLOCK_USER: "Mở khóa", ASSIGN_STAFF: "Gán nhân viên",
  ASSIGN_TRIPS: "Gán chuyến", UPDATE_PAYMENT_SETTING: "Sửa cấu hình thanh toán", APPROVE_REFUND: "Duyệt hoàn tiền", PAY_REFUND: "Trả tiền hoàn tại quầy",
  REJECT_REFUND: "Từ chối hoàn tiền", RESOLVE_TRANSACTION: "Xử lý giao dịch"
};

export default function AdminAuditPage() {
  const [data, setData] = useState(null);
  const [date, setDate] = useState(vnDay());
  const [action, setAction] = useState("");
  const [page, setPage] = useState(1);
  const [error, setError] = useState(null);
  useEffect(() => {
    setError(null);
    adminApi.audit({ date: date || undefined, action: action || undefined, page }).then(setData).catch((e) => setError(unwrapError(e).message));
  }, [date, action, page]);
  const list = data?.items;
  const pickDate = (v) => { setDate(v); setPage(1); };
  const shift = (n) => pickDate(vnDay(new Date(new Date(`${date || vnDay()}T12:00:00+07:00`).getTime() + n * 86400000)));
  return (
    <div className="max-w-6xl mx-auto px-5 py-10">
      <PageHead eyebrow="Quản trị" title="Nhật ký thao tác" subtitle="Xem theo từng ngày. Nhật ký chỉ được thêm, không sửa hay xóa trên giao diện." />
      <div className="flex flex-wrap items-center gap-2 mb-3 text-sm">
        <button onClick={() => shift(-1)} className="border border-ink/20 rounded-lg px-3 py-2">‹ Ngày trước</button>
        <input type="date" aria-label="Ngày" value={date} onChange={(e) => pickDate(e.target.value)} className={inputCls} />
        <button onClick={() => shift(1)} disabled={!date || date >= vnDay()} className="border border-ink/20 rounded-lg px-3 py-2 disabled:opacity-40">Ngày sau ›</button>
        <button onClick={() => pickDate("")} className={`border rounded-lg px-3 py-2 ${date ? "border-ink/20" : "border-ink bg-ink text-paper"}`}>Tất cả ngày</button>
        <select aria-label="Loại thao tác" value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }} className={inputCls}>
          <option value="">Mọi thao tác</option>
          {Object.entries(ACTION).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </div>
      {error && <p className="text-coral text-sm">{error}</p>}
      <div className="bg-paper border border-ink/10 rounded-2xl overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="text-xs uppercase text-ink-60 border-b border-ink/10"><tr><th className="px-3 py-3">Thời gian</th><th className="px-3 py-3">Người thực hiện</th><th className="px-3 py-3">Thao tác</th><th className="px-3 py-3">Đối tượng</th><th className="px-3 py-3">Chi tiết</th></tr></thead>
          <tbody>
            {list?.length === 0 && <tr><td colSpan={5} className="px-3 py-6 text-ink-60">Không có thao tác nào.</td></tr>}
            {list?.map((a) => (
              <tr key={a.id} className="border-t border-ink/10 align-top">
                <td className="px-3 py-3 text-xs whitespace-nowrap">{dateTime(a.createdAt)}</td>
                <td className="px-3 py-3 text-xs">{a.actor_name || a.actor_id}</td>
                <td className="px-3 py-3 font-medium">{ACTION[a.action] || a.action}</td>
                <td className="px-3 py-3">{a.target}</td>
                <td className="px-3 py-3 text-xs text-ink-60">{a.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data && <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />}
    </div>
  );
}
