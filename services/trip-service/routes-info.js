// Quãng đường (km) và thời gian chạy (phút) ƯỚC TÍNH cho các tuyến mẫu; nhà xe sửa được trong form chuyến
const ROUTES = {
  "TP.HCM|Đà Lạt": [310, 450], "TP.HCM|Nha Trang": [430, 540], "TP.HCM|Vũng Tàu": [100, 150], "TP.HCM|Cần Thơ": [170, 210],
  "TP.HCM|Đà Nẵng": [850, 1020], "Đà Lạt|Nha Trang": [135, 210], "Đà Lạt|Đà Nẵng": [660, 840], "Cần Thơ|Cà Mau": [150, 210],
  "Cần Thơ|Long Xuyên": [65, 90], "TP.HCM|Phan Thiết": [200, 240], "TP.HCM|Buôn Ma Thuột": [350, 480],
  "TP.HCM|Cà Mau": [300, 420], "TP.HCM|Rạch Giá": [250, 360], "Hà Nội|Hải Phòng": [120, 150], "Hà Nội|Đà Nẵng": [770, 960], "Đà Nẵng|Huế": [100, 150]
};
module.exports = (origin, destination) => {
  const r = ROUTES[`${origin}|${destination}`] || ROUTES[`${destination}|${origin}`];
  return r ? { distance_km: r[0], duration_minutes: r[1] } : {};
};
