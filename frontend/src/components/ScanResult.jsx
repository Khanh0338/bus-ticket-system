import React, { useEffect } from "react";

// Thông báo soát vé cỡ lớn, kèm tiếng bíp và rung, để thấy rõ ngay khi đang cầm điện thoại quét
export default function ScanResult({ result, onClose, onNext }) {
  useEffect(() => {
    if (!result || result.checking) return;
    try {
      const ac = new (window.AudioContext || window.webkitAudioContext)();
      const osc = ac.createOscillator();
      osc.frequency.value = result.ok ? 1200 : 300;
      osc.connect(ac.destination);
      osc.start();
      osc.stop(ac.currentTime + (result.ok ? 0.15 : 0.5));
      osc.onended = () => ac.close();
      navigator.vibrate?.(result.ok ? 120 : [200, 80, 200]);
    } catch (e) { /* thiết bị không hỗ trợ âm thanh */ }
  }, [result]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!result) return null;
  // Kết quả giữ nguyên trên màn hình cho đến khi nhân viên bấm nút
  return (
    <div role="alertdialog" aria-label={result.title} className="fixed inset-0 z-50 bg-ink/60 flex items-center justify-center p-5">
      <div className="bg-paper rounded-2xl p-7 w-full max-w-sm text-center shadow-2xl">
        {result.checking ? <p className="font-display text-xl font-semibold">{result.title}</p> : (<>
          <div className={`mx-auto w-20 h-20 rounded-full flex items-center justify-center text-4xl text-paper ${result.ok ? "bg-teal" : "bg-coral"}`}>{result.ok ? "✓" : "✕"}</div>
          <p className={`font-display text-2xl font-semibold mt-4 ${result.ok ? "text-teal" : "text-coral"}`}>{result.title}</p>
          {result.text && <p className="text-sm mt-2">{result.text}</p>}
          <div className="mt-5 flex justify-center gap-3">
            <button onClick={onNext} className="bg-ink text-paper rounded-lg px-6 py-2.5 text-sm">Quét tiếp</button>
            <button onClick={onClose} className="border border-ink/20 rounded-lg px-6 py-2.5 text-sm">Đóng</button>
          </div>
        </>)}
      </div>
    </div>
  );
}
