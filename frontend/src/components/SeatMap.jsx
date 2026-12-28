import React from "react";

// Vẽ đúng theo sơ đồ từng dòng xe: deck.rows là các hàng ô, null = lối đi / ô trống
function Deck({ deck, selected, unavailable, onToggle, seatClass }) {
  const double = deck.rows[0]?.length === 3; // phòng đôi: 2 dãy
  const cabin = double || (deck.rows[0]?.length === 5 && deck.rows[0]?.[2]);
  const aisle = (deck.rows[0] || []).map((x) => x === null); // hàng đầu cho biết cột nào là lối đi

  function cls(seat) {
    if (seatClass) return seatClass(seat);
    if (unavailable.includes(seat)) return "bg-ink/10 border-ink/10 text-ink-60/50 cursor-not-allowed";
    if (selected.includes(seat)) return "bg-amber border-amber text-ink font-semibold";
    return "bg-paper border-ink/20 text-ink hover:border-amber hover:text-amber-dark";
  }

  return (
    <div>
      <p className="text-center text-sm font-medium mb-3">{deck.name}</p>
      <div className="inline-block bg-paper-dim/60 rounded-2xl p-3">
        <p className="text-[10px] font-mono uppercase tracking-wider text-ink-60 text-center border-b border-ink/10 pb-1 mb-2">Đầu xe · tài xế</p>
        <div className="space-y-2">
          {deck.rows.map((row, i) => (
            <div key={i} className="flex justify-between gap-1.5">
              {row.map((seat, j) => seat ? (
                <button key={seat} type="button" disabled={unavailable.includes(seat)} onClick={() => onToggle(seat)}
                  aria-pressed={selected.includes(seat)} aria-label={`${cabin ? "Phòng" : "Ghế"} ${seat}, ${deck.name}`}
                  className={`${double ? "w-20" : "w-11"} ${cabin ? "h-14" : "h-10"} rounded-lg border text-xs font-mono transition-colors ${cls(seat)}`}>
                  {seat}
                </button>
              ) : (
                <span key={j} aria-hidden="true" className={aisle[j] ? "w-4" : "w-11"} />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// seatClass, legend: dùng khi sơ đồ hiển thị trạng thái khác lúc đặt vé (soát vé lên xe)
export default function SeatMap({ decks, selected = [], unavailable = [], onToggle, seatClass, legend }) {
  return (
    <div>
      <div className="flex flex-wrap gap-6 justify-center sm:justify-start">
        {decks.map((d) => (
          <Deck key={d.name} deck={d} selected={selected} unavailable={unavailable} onToggle={onToggle} seatClass={seatClass} />
        ))}
      </div>
      <div className="flex flex-wrap gap-5 mt-5 text-xs text-ink-60">
        {legend || (<>
        <span className="flex items-center gap-1.5"><i className="w-3.5 h-3.5 rounded bg-ink/10 border border-ink/10 inline-block" />Đã bán / đang giữ</span>
        <span className="flex items-center gap-1.5"><i className="w-3.5 h-3.5 rounded bg-paper border border-ink/20 inline-block" />Còn trống</span>
        <span className="flex items-center gap-1.5"><i className="w-3.5 h-3.5 rounded bg-amber inline-block" />Đang chọn</span>
        </>)}
      </div>
    </div>
  );
}
