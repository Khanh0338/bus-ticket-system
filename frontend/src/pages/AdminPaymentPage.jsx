import React, { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { paymentApi, unwrapError } from "../api.js";
import { BANKS, buildVietQR } from "../lib/vietqr.js";

const inputCls = "w-full border border-ink/15 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:border-amber";

export default function AdminPaymentPage() {
  const [f, setF] = useState(null);
  const [msg, setMsg] = useState(null);
  const [error, setError] = useState(null);
  const [preview, setPreview] = useState(false);

  useEffect(() => {
    paymentApi.getQrSetting().then(setF).catch((e) => setError(unwrapError(e).message));
  }, []);

  if (!f) return <p className="text-ink-60 text-sm max-w-3xl mx-auto mt-16 px-5">{error || "Đang tải cấu hình..."}</p>;

  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));

  function pickBank(name) {
    const b = BANKS.find((x) => x.name === name);
    setF((x) => ({ ...x, bankName: name, bin: b ? b.bin : x.bin }));
  }

  async function save() {
    setMsg(null); setError(null);
    try {
      setF(await paymentApi.saveQrSetting(f));
      setMsg("Đã lưu cấu hình thanh toán QR.");
    } catch (e) { setError(unwrapError(e).message); }
  }

  const testPayload = buildVietQR({ bin: f.bin, accountNo: f.accountNo, amount: 10000, memo: `${f.memoPrefix} TEST` });

  return (
    <div className="max-w-3xl mx-auto px-5 py-10">
      <p className="font-mono text-xs uppercase tracking-widest text-amber-dark mb-1">Quản trị</p>
      <h1 className="font-display text-3xl font-semibold mb-2">Thanh toán QR</h1>
      <p className="text-sm text-ink-60 mb-5">
        Khi khách bấm Thanh toán, hệ thống tạo mã QR VietQR có sẵn số tiền và nội dung của đơn. Khách quét bằng app của bất kỳ ngân hàng nào.
      </p>

      <div className="bg-paper border border-ink/10 rounded-2xl p-5 shadow-sm space-y-3">
        <p className="text-sm">
          <span className={`text-xs font-mono px-2 py-0.5 rounded-full ${f.enabled ? "bg-teal/10 text-teal" : "bg-ink/10 text-ink-60"}`}>{f.enabled ? "Đang bật" : "Đang tắt"}</span>{" "}
          <span className="font-mono">{f.bankName} · BIN {f.bin} · {f.accountNo}</span>
        </p>

        <label className="block text-sm">Ngân hàng nhận tiền
          <select className={inputCls + " mt-1"} value={f.bankName} onChange={(e) => pickBank(e.target.value)}>
            {!BANKS.some((b) => b.name === f.bankName) && <option value={f.bankName}>{f.bankName || "Chọn ngân hàng"}</option>}
            {BANKS.map((b) => <option key={b.bin} value={b.name}>{b.name}</option>)}
          </select>
        </label>
        <label className="block text-sm">Mã BIN ngân hàng (tự điền khi chọn ngân hàng)
          <input className={inputCls + " mt-1 font-mono"} value={f.bin} onChange={(e) => set("bin", e.target.value.replace(/\D/g, "").slice(0, 6))} />
        </label>
        <label className="block text-sm">Số tài khoản
          <input className={inputCls + " mt-1 font-mono"} value={f.accountNo} onChange={(e) => set("accountNo", e.target.value.replace(/\D/g, "").slice(0, 19))} />
        </label>
        <label className="block text-sm">Tên chủ tài khoản
          <input className={inputCls + " mt-1"} value={f.accountName} onChange={(e) => set("accountName", e.target.value.toUpperCase())} />
        </label>
        <label className="block text-sm">Tiền tố nội dung chuyển khoản (hệ thống tự thêm mã đơn phía sau)
          <input className={inputCls + " mt-1 font-mono"} value={f.memoPrefix} onChange={(e) => set("memoPrefix", e.target.value)} placeholder="VD: BENVE" />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={f.enabled} onChange={(e) => set("enabled", e.target.checked)} /> Bật QR khi thanh toán
        </label>

        {error && <p className="text-coral text-sm">{error}</p>}
        {msg && <p className="text-teal text-sm">{msg}</p>}

        <div className="flex gap-3 pt-1">
          <button onClick={save} className="bg-ink text-paper rounded-lg px-4 py-2 text-sm hover:bg-ink/90">Lưu cấu hình</button>
          <button onClick={() => setPreview((v) => !v)} className="border border-ink/20 rounded-lg px-4 py-2 text-sm hover:border-amber">Xem thử mã QR (10.000đ)</button>
        </div>

        {preview && (
          <div className="text-center pt-3">
            <QRCodeSVG value={testPayload} size={220} includeMargin className="mx-auto border border-ink/10 rounded-lg" />
            <p className="text-xs text-ink-60 mt-2 font-mono">Quét thử bằng app ngân hàng, app sẽ hiện tên người nhận.</p>
          </div>
        )}
      </div>

      <div className="text-xs text-ink-60 mt-5 space-y-1">
        <p className="font-medium text-ink">Nếu app ngân hàng báo lỗi khi quét:</p>
        <p>• "Ngân hàng thụ hưởng không tồn tại": mã BIN sai, hãy chọn đúng ngân hàng trong danh sách.</p>
        <p>• "Không tìm thấy tài khoản": số tài khoản sai hoặc chọn nhầm ngân hàng.</p>
        <p>Lưu ý: đơn chỉ được tự xác nhận khi đã cấu hình webhook báo biến động số dư (xem README).</p>
      </div>
    </div>
  );
}
