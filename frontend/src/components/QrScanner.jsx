import React, { useEffect, useRef, useState } from "react";
import { SIZES, readQr } from "../lib/qr.js";

const STATUS = {
  searching: "Đang tìm mã QR…",
  hard: "Chưa đọc được mã. Đưa mã vào giữa khung, giữ yên, hoặc dùng nút Chụp ảnh mã.",
  stalled: "Camera đang bị đứng. Bấm Tắt camera rồi bật lại, hoặc dùng nút Chụp ảnh mã.",
};

// Quét QR bằng camera. Trình duyệt chỉ cho mở camera trên HTTPS hoặc localhost.
// Đọc được mã là tắt camera ngay rồi mới gọi onScan để kiểm tra vé.
export default function QrScanner({ onScan }) {
  const videoRef = useRef(null);
  const [error, setError] = useState(null);
  const [status, setStatus] = useState("searching");
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  useEffect(() => {
    let stream, frame, stopped = false;
    let turn = 0, lastTime = -1, movedAt = Date.now();
    const startedAt = Date.now();
    const canvas = document.createElement("canvas");
    const stop = () => { stopped = true; cancelAnimationFrame(frame); stream?.getTracks().forEach((t) => t.stop()); };

    function tick() {
      if (stopped) return;
      const v = videoRef.current;
      const now = Date.now();
      if (v && v.readyState >= 2 && v.currentTime !== lastTime) {
        lastTime = v.currentTime;
        movedAt = now;
        const code = readQr(canvas, v, v.videoWidth, v.videoHeight, SIZES[turn++ % SIZES.length]);
        if (code) {
          stop();
          onScanRef.current(code);
          return;
        }
      }
      setStatus(now - movedAt > 3000 ? "stalled" : now - startedAt > 8000 ? "hard" : "searching");
      frame = requestAnimationFrame(tick);
    }

    (async () => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 1280 } } });
        if (stopped) return s.getTracks().forEach((t) => t.stop());
        stream = s;
        videoRef.current.srcObject = s;
        await videoRef.current.play();
        tick();
      } catch (e) {
        setError("Không mở được camera. Hãy cho phép quyền camera và dùng địa chỉ https hoặc localhost, hoặc nhập mã bằng tay.");
      }
    })();
    return stop;
  }, []);

  if (error) return <p className="text-coral text-sm">{error}</p>;
  return (
    <div className="max-w-sm">
      <video ref={videoRef} muted playsInline className="w-full rounded-xl bg-ink aspect-square object-cover" />
      <p role="status" className={`text-sm mt-2 ${status === "searching" ? "text-ink-60" : "text-coral"}`}>{STATUS[status]}</p>
    </div>
  );
}
