import React, { useEffect, useState } from "react";
import { adminApi, unwrapError } from "../api.js";
import PageHead from "../components/PageHead.jsx";
import { inputCls, POSITION } from "../lib/day.js";

export default function AdminSalaryPage() {
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState(null);
  useEffect(() => { adminApi.pay().then(setData).catch((e) => setMsg({ ok: false, text: unwrapError(e).message })); }, []);
  async function save(e) {
    e.preventDefault(); setMsg(null);
    try { setData(await adminApi.savePay(data)); setMsg({ ok: true, text: "Đã lưu. Mức mới áp dụng khi tính bảng lương." }); }
    catch (err) { setMsg({ ok: false, text: unwrapError(err).message }); }
  }

  return (
    <div className="max-w-4xl mx-auto px-5 py-10">
      <PageHead eyebrow="Quản lý" title="Mức lương" subtitle="Tất cả tính lương theo ngày công." />
      {msg && <p className={`text-sm mb-3 ${msg.ok ? "text-teal" : "text-coral"}`}>{msg.text}</p>}
      {data && (
        <form onSubmit={save}>
          <div className="bg-paper border border-ink/10 rounded-2xl p-4 mb-4 flex flex-wrap gap-5">
            {["CHECKER", "DRIVER", "ASSISTANT"].map((p) => (
              <label key={p} className="text-sm">{POSITION[p]} (đ/ngày)
                <input type="number" required min="0" step="1000" value={data.day[p]} onChange={(e) => setData({ ...data, day: { ...data.day, [p]: e.target.value === "" ? "" : Number(e.target.value) } })} className={inputCls + " block mt-1 w-40"} />
              </label>
            ))}
          </div>
          <button className="bg-amber rounded-lg px-5 py-2.5 text-sm font-medium">Lưu cấu hình</button>
        </form>
      )}
    </div>
  );
}
