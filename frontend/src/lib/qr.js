import jsQR from "jsqr";

// Mã hiển thị trên màn hình máy tính bị vân sọc: cỡ ảnh này đọc được, cỡ khác thì không
export const SIZES = [720, 600, 840, 480, 960];

// Đọc mã QR trong phần vuông ở giữa ảnh (hoặc khung hình video), thu về cỡ size x size.
// crop < 1 là phóng to vào giữa, dùng cho ảnh chụp mà mã còn nhỏ.
export function readQr(canvas, source, width, height, size, crop = 1) {
  const side = Math.min(width, height) * crop;
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(source, (width - side) / 2, (height - side) / 2, side, side, 0, 0, size, size);
  return jsQR(ctx.getImageData(0, 0, size, size).data, size, size)?.data || null;
}

export async function readQrFromFile(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement("canvas");
    for (const crop of [1, 0.7, 0.45]) {
      for (const size of SIZES) {
        const code = readQr(canvas, img, img.naturalWidth, img.naturalHeight, size, crop);
        if (code) return code;
      }
    }
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}
