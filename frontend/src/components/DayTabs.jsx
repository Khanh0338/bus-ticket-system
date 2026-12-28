import React from "react";
import { vnDay, tabCls } from "../lib/day.js";

export const nextDays = (n) => Array.from({ length: n }, (_, i) => vnDay(new Date(Date.now() + i * 86400000)));
export const DAY_TABS = { today: () => nextDays(1), tomorrow: () => nextDays(2).slice(1), week: () => nextDays(7) };
export const dayLabel = (d) => {
  const [a, b] = nextDays(2);
  const text = new Date(`${d}T12:00:00+07:00`).toLocaleDateString("vi-VN", { weekday: "long", day: "2-digit", month: "2-digit" });
  return d === a ? `Hôm nay · ${text}` : d === b ? `Ngày mai · ${text}` : text;
};

export default function DayTabs({ value, onChange }) {
  return (
    <div className="flex flex-wrap gap-2 mb-4" role="tablist">
      {[["today", "Hôm nay"], ["tomorrow", "Ngày mai"], ["week", "7 ngày tới"]].map(([k, l]) => (
        <button key={k} type="button" role="tab" aria-selected={value === k} onClick={() => onChange(k)} className={tabCls(value === k)}>{l}</button>
      ))}
    </div>
  );
}
