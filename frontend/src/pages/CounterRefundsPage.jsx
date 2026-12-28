import React, { useCallback, useEffect, useState } from "react";
import { staffApi, unwrapError } from "../api.js";
import ConfirmDialog from "../components/ConfirmDialog.jsx";
import PageHead from "../components/PageHead.jsx";
import { money, dateTime } from "../lib/format.js";
import { inputCls } from "../lib/day.js";

export default function CounterRefundsPage() {
  const [data, setData] = useState(null);
  const [q, setQ] = useState("");
  const [paying, setPaying] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const load = useCallback(() => staffApi.refunds().then(setData).catch((e) => setMsg({ ok: false, text: unwrapError(e).message })), []);
  useEffect(() => { load(); }, [load]);

  async function pay() {
    setBusy(true); setMsg(null);
    try { await staffApi.payRefund(paying.id); setMsg({ ok: true, text: `Đã ghi nhận trả ${money(paying.amount)} cho phiếu ${paying.code}.` }); }
    catch (e) { setMsg({ ok: false, text: unwrapError(e).message }); }
    setBusy(false); setPaying(null); load();
  }

  const needle = q.trim().toLowerCase();
  const found = (data?.pending || []).filter((r) => !needle || r.code.toLowerCase().includes(needle) || String(r.phone).includes(needle));
  return (
    <div className="max-w-4xl mx-auto px-5 py-10">
      <PageHead eyebrow="Quầy vé" title="Trả tiền hoàn vé" subtitle="Khách đưa phiếu hoàn tiền: tìm theo mã phiếu hoặc số điện thoại, hỏi khách để đối chiếu, trả tiền mặt rồi bấm xác nhận." />
      {msg && <p role="status" className={`text-sm mb-3 ${msg.ok ? "text-teal" : "text-coral"}`}>{msg.text}</p>}
      <input aria-label="Tìm phiếu" placeholder="Mã phiếu hoặc số điện thoại" value={q} onChange={(e) => setQ(e.target.value)} className={inputCls + " w-full max-w-sm mb-3"} />
      <div className="bg-paper border border-ink/10 rounded-2xl overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="text-xs uppercase text-ink-60 border-b border-ink/10"><tr><th className="px-4 py-3">Mã phiếu</th><th className="px-4 py-3">Khách</th><th className="px-4 py-3">Số tiền</th><th className="px-4 py-3" /></tr></thead>
          <tbody>
            {data && found.length === 0 && <tr><td colSpan={4} className="px-4 py-6 text-ink-60">Không có phiếu nào đang chờ trả.</td></tr>}
            {found.slice(0, 20).map((r) => (
              <tr key={r.id} className="border-t border-ink/10">
                <td className="px-4 py-3 font-mono">{r.code}</td>
                <td className="px-4 py-3">{r.customer}<div className="text-xs text-ink-60">{r.phone}</div></td>
                <td className="px-4 py-3 font-mono whitespace-nowrap">{money(r.amount)}</td>
                <td className="px-4 py-3 text-right"><button onClick={() => setPaying(r)} className="bg-amber rounded-lg px-4 py-1.5 text-xs font-medium">Trả tiền</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data && (
        <>
          <h2 className="font-display text-lg font-semibold mt-7 mb-2">Bạn đã trả hôm nay: {money(data.paidTotal)}</h2>
          {data.paid.map((r) => <p key={r.id} className="text-sm py-1.5 border-b border-ink/10"><span className="font-mono mr-3">{r.code}</span>{r.customer} · {money(r.amount)} · {dateTime(r.processed_at)}</p>)}
        </>
      )}
      {paying && (
        <ConfirmDialog title="Xác nhận trả tiền hoàn?" confirmLabel="Đã trả tiền mặt" busy={busy} onConfirm={pay} onCancel={() => setPaying(null)}>
          <p>Phiếu <b className="font-mono">{paying.code}</b></p>
          <p>{paying.customer} · {paying.phone}</p>
          <p className="text-2xl font-display font-semibold">{money(paying.amount)}</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
