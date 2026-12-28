// Các dòng xe và sơ đồ chỗ. Mỗi hàng là danh sách ô từ trái sang phải; null = lối đi hoặc ô trống.
const FIXED_SEATS = { "Limousine 34 phòng": 34, "Limousine 28 ghế": 28, "Limousine 24 phòng đôi": 24 };
const twoDecks = (busType) => busType === "Limousine 34 phòng" || busType === "Limousine 24 phòng đôi" || busType === "Giường nằm";
const range = (prefix, count) => Array.from({ length: count }, (_, i) => prefix + (i + 1));

// 34 phòng: mỗi tầng 17 phòng, 3 dãy (trái, giữa, phải), 2 lối đi; hàng cuối không có phòng giữa
function cabinRows(p) {
  const rows = [];
  let n = 1;
  for (let i = 0; i < 5; i++) rows.push([p + n++, null, p + n++, null, p + n++]);
  rows.push([p + n++, null, null, null, p + n++]);
  return rows;
}
// 28 ghế: 8 hàng gồm 1 ghế đơn + lối đi + 2 ghế đôi, hàng cuối 4 ghế
function seaterRows() {
  const rows = [];
  let n = 1;
  for (let i = 0; i < 8; i++) rows.push(["A" + n++, null, "A" + n++, "A" + n++]);
  rows.push(["A" + n++, "A" + n++, "A" + n++, "A" + n++]);
  return rows;
}
// Loại xe cũ: hàng 4 ghế, lối đi ở giữa
function plainRows(seats) {
  const rows = [];
  for (let i = 0; i < seats.length; i += 4) {
    const r = seats.slice(i, i + 4);
    rows.push([r[0] || null, r[1] || null, null, r[2] || null, r[3] || null]);
  }
  return rows;
}

function decksOf(busType, total) {
  const deck = (name, seats, rows) => ({ name, seats, rows: rows || plainRows(seats) });
  if (busType === "Limousine 34 phòng") {
    return [deck("Tầng dưới (A)", range("A", 17), cabinRows("A")), deck("Tầng trên (B)", range("B", 17), cabinRows("B"))];
  }
  // 24 phòng đôi: mỗi tầng 12 phòng, 2 dãy, lối đi ở giữa
  if (busType === "Limousine 24 phòng đôi") {
    const rows = (p) => Array.from({ length: 6 }, (_, i) => [p + (2 * i + 1), null, p + (2 * i + 2)]);
    return [deck("Tầng dưới (A)", range("A", 12), rows("A")), deck("Tầng trên (B)", range("B", 12), rows("B"))];
  }
  if (busType === "Limousine 28 ghế") return [deck("Khoang ghế (1 tầng)", range("A", 28), seaterRows())];
  if (twoDecks(busType)) return [deck("Tầng dưới (A)", range("A", Math.ceil(total / 2))), deck("Tầng trên (B)", range("B", Math.floor(total / 2)))];
  return [deck("Sàn xe", range("A", total))];
}

module.exports = { FIXED_SEATS, decksOf };
