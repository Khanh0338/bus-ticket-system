import React from "react";
import { inputCls, vnDay } from "../lib/day.js";

export default function RangePicker({ from, to, onChange }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm mb-4">
      <label>Từ ngày <input type="date" value={from} max={vnDay()} onChange={(e) => e.target.value && onChange({ from: e.target.value, to: e.target.value > to ? e.target.value : to })} className={inputCls + " ml-1"} /></label>
      <label>đến ngày <input type="date" value={to} min={from} max={vnDay()} onChange={(e) => e.target.value && onChange({ from, to: e.target.value })} className={inputCls + " ml-1"} /></label>
    </div>
  );
}
