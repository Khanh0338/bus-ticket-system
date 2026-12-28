export const TWO_DECKS = ["Limousine 34 phòng", "Limousine 24 phòng đôi", "Giường nằm"];
export const BUS_TYPES = ["Limousine 34 phòng", "Limousine 28 ghế", "Limousine 24 phòng đôi"];
export const FIXED_SEATS = { "Limousine 34 phòng": 34, "Limousine 28 ghế": 28, "Limousine 24 phòng đôi": 24 };

// "A3, B2" -> "A3 (tầng dưới), B2 (tầng trên)" với xe 2 tầng
export function seatText(busType, seats) {
  const list = (Array.isArray(seats) ? seats : String(seats || "").split(",")).map((s) => s.trim()).filter(Boolean);
  if (!TWO_DECKS.includes(busType)) return list.join(", ");
  return list.map((s) => `${s} (${s.startsWith("B") ? "tầng trên" : "tầng dưới"})`).join(", ");
}
