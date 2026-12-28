export const vnDay = (d = new Date()) => new Date(new Date(d).getTime() + 7 * 3600 * 1000).toISOString().slice(0, 10);
export const hm = (d) => (d ? new Date(d).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Ho_Chi_Minh" }) : "—");
export const duration = (min) => (min ? `${Math.floor(min / 60)} giờ${min % 60 ? ` ${min % 60} phút` : ""}` : "—");
export const inputCls = "rounded-lg border border-ink/15 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber";
export const tabCls = (on) => `rounded-lg px-4 py-2 text-sm border ${on ? "bg-ink text-paper border-ink" : "border-ink/20 hover:border-amber"}`;
export const POSITION = { DRIVER: "Tài xế", ASSISTANT: "Lơ xe", CHECKER: "Bán vé" };
