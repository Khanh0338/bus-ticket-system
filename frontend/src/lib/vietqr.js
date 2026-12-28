// Tạo chuỗi QR chuẩn VietQR (EMVCo, chuyển nhanh NAPAS 247 tới số tài khoản).
// Chạy hoàn toàn trong trình duyệt, không cần Internet.

export const BANKS = [
  { name: "Vietcombank", bin: "970436" },
  { name: "VietinBank", bin: "970415" },
  { name: "BIDV", bin: "970418" },
  { name: "Agribank", bin: "970405" },
  { name: "Techcombank", bin: "970407" },
  { name: "MB Bank", bin: "970422" },
  { name: "ACB", bin: "970416" },
  { name: "VPBank", bin: "970432" },
  { name: "TPBank", bin: "970423" },
  { name: "Sacombank", bin: "970403" },
  { name: "HDBank", bin: "970437" },
  { name: "VIB", bin: "970441" },
  { name: "SHB", bin: "970443" },
  { name: "OCB", bin: "970448" },
  { name: "MSB", bin: "970426" },
  { name: "SeABank", bin: "970440" },
  { name: "Eximbank", bin: "970431" },
  { name: "LPBank", bin: "970449" }
];

const tlv = (id, value) => id + String(value.length).padStart(2, "0") + value;

// CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF)
export function crc16(str) {
  let crc = 0xffff;
  for (let i = 0; i < str.length; i++) {
    crc ^= str.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

// Bỏ dấu và ký tự đặc biệt: nội dung chuyển khoản chỉ nên gồm chữ không dấu, số, khoảng trắng
export function cleanMemo(text) {
  return String(text || "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D")
    .replace(/[^A-Za-z0-9 ]/g, "").trim().slice(0, 25);
}

export function buildVietQR({ bin, accountNo, amount, memo }) {
  const beneficiary = tlv("00", bin) + tlv("01", accountNo);
  const merchant = tlv("00", "A000000727") + tlv("01", beneficiary) + tlv("02", "QRIBFTTA");
  const amt = Math.round(Number(amount || 0));
  const body =
    tlv("00", "01") +
    tlv("01", amt > 0 ? "12" : "11") + // 12 = QR động (có số tiền)
    tlv("38", merchant) +
    tlv("52", "0000") +
    tlv("53", "704") +
    (amt > 0 ? tlv("54", String(amt)) : "") +
    tlv("58", "VN") +
    (memo ? tlv("62", tlv("08", cleanMemo(memo))) : "") +
    "6304";
  return body + crc16(body);
}
