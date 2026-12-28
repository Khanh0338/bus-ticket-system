import React from "react";
export default function Pager({ page, pageSize, total, onPage }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const btn = "border border-ink/20 rounded-lg px-3 py-1.5 hover:border-amber disabled:opacity-40";
  return (
    <div className="flex items-center justify-between text-sm mt-3">
      <span className="text-ink-60">{total} dòng · trang {page}/{pages}</span>
      <span className="flex gap-2">
        <button className={btn} disabled={page <= 1} onClick={() => onPage(page - 1)}>Trước</button>
        <button className={btn} disabled={page >= pages} onClick={() => onPage(page + 1)}>Sau</button>
      </span>
    </div>
  );
}
