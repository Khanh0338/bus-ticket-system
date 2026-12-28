import React, { useEffect, useState } from "react";
import { userApi, unwrapError } from "../api.js";

const cls = "rounded-lg border border-ink/15 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber";

export default function SavedPassengers() {
  const [list, setList] = useState([]);
  const [form, setForm] = useState({ name: "", phone: "" });
  const [error, setError] = useState(null);
  useEffect(() => { userApi.passengers().then(setList).catch((e) => setError(unwrapError(e).message)); }, []);

  async function add(e) {
    e.preventDefault(); setError(null);
    try {
      const p = await userApi.addPassenger(form);
      setList((l) => [...l, p]);
      setForm({ name: "", phone: "" });
    } catch (err) { setError(unwrapError(err).message); }
  }
  async function remove(id) {
    setError(null);
    try {
      await userApi.removePassenger(id);
      setList((l) => l.filter((p) => p.id !== id));
    } catch (err) { setError(unwrapError(err).message); }
  }

  return (
    <section className="bg-paper border border-ink/10 rounded-2xl p-6 mb-6">
      <h2 className="font-display text-lg font-semibold mb-3">Hành khách thường đi</h2>
      {list.length === 0 && <p className="text-sm text-ink-60 mb-3">Lưu tên và số điện thoại người thân để đặt vé nhanh.</p>}
      <ul className="mb-3">
        {list.map((p) => (
          <li key={p.id} className="flex justify-between items-center py-2 border-b border-ink/10 text-sm">
            <span><span className="font-medium">{p.name}</span> <span className="font-mono text-ink-60 ml-2">{p.phone}</span></span>
            <button type="button" onClick={() => remove(p.id)} className="text-coral text-xs hover:underline">Xóa</button>
          </li>
        ))}
      </ul>
      <form onSubmit={add} className="flex flex-wrap gap-2">
        <input placeholder="Họ tên" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={cls + " flex-1 min-w-[10rem]"} />
        <input placeholder="Số điện thoại" inputMode="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={cls} />
        <button className="bg-ink text-paper rounded-lg px-4 text-sm py-2">Thêm</button>
      </form>
      {error && <p className="text-coral text-sm mt-2">{error}</p>}
    </section>
  );
}
