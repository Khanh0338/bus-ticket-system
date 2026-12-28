// Phần vé trong email: tên tầng của từng chỗ và ảnh QR đính kèm (hiện ngay trong thư qua cid)
const QRCode = require("qrcode");

const TWO_DECKS = ["Limousine 34 phòng", "Limousine 24 phòng đôi", "Giường nằm"];
function seatText(busType, seats) {
  const list = String(seats || "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!TWO_DECKS.includes(busType)) return list.join(", ");
  return list.map((s) => `${s} (${s.startsWith("B") ? "tầng trên" : "tầng dưới"})`).join(", ");
}

const ticketQrHtml = (code) => `<div style="text-align:center;margin-top:16px"><img src="cid:ticketqr" width="200" height="200" alt="Mã QR vé">
<p style="margin:4px 0">Mã vé: <b style="font-family:monospace">${String(code).replace(/[<>&"]/g, "")}</b></p></div>`;

async function qrAttachments(code) {
  if (!code) return [];
  const png = await QRCode.toBuffer(String(code), { width: 400, margin: 2 });
  return [{ filename: "ve-qr.png", content: png.toString("base64"), encoding: "base64", cid: "ticketqr" }];
}

module.exports = { seatText, ticketQrHtml, qrAttachments };
