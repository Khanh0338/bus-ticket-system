import { vnDay } from "./day.js";

export const dmy = (d) => d.split("-").reverse().join("/");
// today | week (từ thứ Hai) | month
export function periodRange(scope) {
  const today = vnDay();
  const t = new Date(`${today}T00:00:00Z`);
  if (scope === "week") return { from: new Date(t.getTime() - ((t.getUTCDay() + 6) % 7) * 86400000).toISOString().slice(0, 10), to: today };
  if (scope === "month") return { from: today.slice(0, 8) + "01", to: today };
  return { from: today, to: today };
}
