import React, { useCallback, useEffect, useState } from "react";
import RefundOverview from "../components/RefundOverview.jsx";
import { adminApi, unwrapError } from "../api.js";
import PageHead from "../components/PageHead.jsx";
import { money, dateTime } from "../lib/format.js";

const TX = { UNMATCHED: "Không khớp đơn", AMOUNT_MISMATCH: "Chuyển thiếu", LATE_NEEDS_REFUND: "Tiền về trễ", DUPLICATE_PAYMENT: "Chuyển trùng", NEEDS_REFUND: "Lỗi xuất vé" };
const btn = "rounded-lg border border-ink/20 px-3 py-1.5 text-xs hover:border-amber disabled:opacity-40";

export default function AdminFinancePage({ view }) {
  const [txs, setTxs] = useState(null);
  const [notes, setNotes] = useState({});
  const [error, setError] = useState(null);

  const load = useCallback(() => adminApi.transactions().then(setTxs).catch((e) => setError(unwrapError(e).message)), []);
  useEffect(() => { load(); }, [load]);

  async function run(fn) {
    setError(null);
    try { await fn(); load(); }
    catch (e) { setError(unwrapError(e).message); }
  }
  const note = (key) => <input aria-label="Ghi chú" placeholder="Ghi chú / mã giao dịch" value={notes[key] || ""} onChange={(e) => setNotes({ ...notes, [key]: e.target.value })} className="rounded-lg border border-ink/15 bg-white px-2 py-1.5 text-xs w-44" />;

  return (
    <div className="max-w-6xl mx-auto px-5 py-10">
      <PageHead eyebrow="Quản trị" title={view === "refunds" ? "Vé hủy, hoàn tiền" : "Giao dịch ngân hàng cần xử lý"} subtitle={view === "refunds" ? "Ai đã hủy vé và tiền đã trả lại chưa. Khi nhân viên quầy trả tiền, phiếu tự chuyển sang đã trả." : "Đối chiếu với sao kê ngân hàng rồi ghi cách đã xử lý."} />
      {error && <p className="text-coral text-sm mb-3">{error}</p>}

      {view === "refunds" && <RefundOverview />}
      {view === "transactions" && (
      <div className="bg-paper border border-ink/10 rounded-2xl overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="text-xs uppercase text-ink-60 border-b border-ink/10"><tr><th className="px-3 py-3">Thời gian</th><th className="px-3 py-3">Số tiền</th><th className="px-3 py-3">Nội dung</th><th className="px-3 py-3">Vấn đề</th><th className="px-3 py-3">Xử lý</th></tr></thead>
          <tbody>
            {txs?.length === 0 && <tr><td colSpan={5} className="px-3 py-6 text-ink-60">Không có giao dịch cần xử lý.</td></tr>}
            {txs?.map((t) => (
              <tr key={t.id} className="border-t border-ink/10">
                <td className="px-3 py-3 text-xs">{dateTime(t.createdAt)}</td>
                <td className="px-3 py-3 font-mono whitespace-nowrap">{money(t.amount)}</td>
                <td className="px-3 py-3 font-mono text-xs">{t.content}<div className="text-ink-60">{t.reference}</div></td>
                <td className="px-3 py-3 text-coral text-xs">{TX[t.status] || t.status}</td>
                <td className="px-3 py-3">
                  {t.resolved_at ? <span className="text-xs">Đã xử lý · {t.resolution_note}</span> : (
                    <div className="flex gap-2 items-center">{note("t" + t.id)}<button onClick={() => run(() => adminApi.resolveTransaction(t.id, notes["t" + t.id]))} className={btn}>Đánh dấu đã xử lý</button></div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}
    </div>
  );
}
