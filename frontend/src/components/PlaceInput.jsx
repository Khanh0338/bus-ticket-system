import React, { useEffect, useState } from "react";
import { tripApi } from "../api.js";
import { match } from "../lib/search.js";

let cache = null; // danh sách chuyến chỉ tải một lần cho các ô đang mở
const loadTrips = () => (cache ||= tripApi.search({}).finally(() => setTimeout(() => { cache = null; }, 30000)));

// Ô nhập điểm đi / điểm đến: bấm vào là hiện danh sách địa điểm để chọn, gõ để lọc
export default function PlaceInput({ kind, value, onChange, className, wrapperClass = "", ...rest }) {
  const [places, setPlaces] = useState([]);
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState(false); // mới bấm vào thì hiện đủ, gõ rồi mới lọc
  useEffect(() => {
    loadTrips().then((l) => setPlaces([...new Set(l.map((t) => t[kind]))].sort((a, b) => a.localeCompare(b, "vi")))).catch(() => {});
  }, [kind]);
  const list = typed && value ? places.filter((p) => match(p, value)) : places;
  const show = () => { setOpen(true); setTyped(false); };
  return (
    <div className={`relative ${wrapperClass}`}>
      <input {...rest} autoComplete="off" value={value} className={className} onFocus={show} onClick={show}
        onBlur={() => setOpen(false)} onKeyDown={(e) => (e.key === "Escape" || e.key === "Enter") && setOpen(false)}
        onChange={(e) => { setOpen(true); setTyped(true); onChange(e.target.value); }} />
      {open && list.length > 0 && (
        <ul role="listbox" className="absolute z-30 left-0 right-0 min-w-[11rem] mt-1 max-h-60 overflow-y-auto bg-white border border-ink/15 rounded-lg shadow-lg text-sm text-left">
          {list.map((p) => (
            <li key={p} role="option" aria-selected={p === value}>
              <button type="button" tabIndex={-1} className="block w-full text-left px-3 py-2 hover:bg-amber/20" onMouseDown={(e) => e.preventDefault()} onClick={(e) => { e.preventDefault(); onChange(p); setOpen(false); }}>{p}</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
