// Chọn ghế trên sơ đồ
import { seatText } from "../lib/seats.js";
import React, { useEffect, useState } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { tripApi, bookingApi, userApi, unwrapError } from "../api.js";
import { useAuth } from "../context/AuthContext.jsx";
import SeatMap from "../components/SeatMap.jsx";

const money = (v) => Number(v).toLocaleString("vi-VN") + "đ";
const fmt = (d) => new Date(d).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" });

function Card({ title, children, className = "" }) {
  return (
    <section className={`bg-paper border border-ink/10 rounded-2xl p-5 shadow-sm ${className}`}>
      {title && <h2 className="font-display text-lg font-semibold mb-4">{title}</h2>}
      {children}
    </section>
  );
}

function Field({ label, children }) {
  return (
    <label className="block">
      <span className="text-sm">{label} <span className="text-coral">*</span></span>
      {children}
    </label>
  );
}

function Line({ label, value, strong }) {
  return (
    <div className={`flex justify-between gap-4 py-1.5 text-sm ${strong ? "font-semibold" : ""}`}>
      <span className="text-ink-60">{label}</span>
      <span className={`text-right ${strong ? "text-amber-dark font-display text-base" : "font-medium"}`}>{value}</span>
    </div>
  );
}

const inputCls = "mt-1 w-full rounded-lg border border-ink/15 bg-paper px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber";

export default function BookingPage() {
  const { tripId } = useParams();
  const [query] = useSearchParams();
  const maxSeats = Math.min(Math.max(parseInt(query.get("qty"), 10) || 6, 1), 6);
  const { isAuthenticated, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [trip, setTrip] = useState(null);
  const [layout, setLayout] = useState(null);
  const [selected, setSelected] = useState([]);
  const [unavailable, setUnavailable] = useState([]);
  const [contact, setContact] = useState({ name: user?.fullName || "", phone: user?.phone || "", email: user?.email || "", pickup: "", dropoff: "" });
  const [agree, setAgree] = useState(false);
  const [error, setError] = useState(null);
  const [holding, setHolding] = useState(false);
  const [saved, setSaved] = useState([]);
  const [savedMsg, setSavedMsg] = useState(null);
  const [coupon, setCoupon] = useState("");
  const [applied, setApplied] = useState(null); // { code, discount }
  const [couponMsg, setCouponMsg] = useState(null);
  const [reviews, setReviews] = useState([]);

  useEffect(() => {
    tripApi.get(tripId).then(setTrip);
    tripApi.getSeats(tripId).then(setLayout);
    bookingApi.reviews(tripId).then(setReviews).catch(() => {});
  }, [tripId]);

  useEffect(() => {
    if (isAuthenticated) userApi.passengers().then(setSaved).catch(() => {});
  }, [isAuthenticated]);

  // Đổi số ghế thì mức giảm thay đổi: phải áp dụng lại mã
  useEffect(() => { setApplied(null); setCouponMsg(null); }, [selected.length]);

  async function applyCoupon() {
    setCouponMsg(null);
    if (!selected.length) return setCouponMsg("Chọn ghế trước khi áp dụng mã");
    try {
      const code = coupon.trim().toUpperCase();
      const { discount } = await bookingApi.couponCheck({ tripId: Number(tripId), seatCount: selected.length, code });
      setApplied({ code, discount });
    } catch (err) { setApplied(null); setCouponMsg(unwrapError(err).message); }
  }

  async function savePassenger() {
    setSavedMsg(null);
    try {
      const p = await userApi.addPassenger({ name: contact.name, phone: contact.phone });
      setSaved((l) => [...l, p]);
      setSavedMsg("Đã lưu hành khách.");
    } catch (err) { setSavedMsg(unwrapError(err).message); }
  }

  useEffect(() => {
    let active = true;
    async function refresh() {
      try {
        const st = await bookingApi.seatStatus(tripId);
        if (!active) return;
        const taken = [...st.sold, ...st.held];
        setUnavailable(taken);
        setSelected((prev) => prev.filter((s) => !taken.includes(s)));
      } catch { /* giữ nguyên trạng thái khi mạng chập chờn */ }
    }
    refresh();
    const timer = setInterval(refresh, 8000);
    return () => { active = false; clearInterval(timer); };
  }, [tripId]);

  function toggle(seat) {
    setError(null);
    if (!selected.includes(seat) && selected.length >= maxSeats) {
      setError(`Bạn đã chọn đủ ${maxSeats} ghế. Bỏ chọn một ghế để đổi sang ghế khác.`);
      return;
    }
    setSelected((p) => (p.includes(seat) ? p.filter((s) => s !== seat) : [...p, seat]));
  }

  function validate() {
    if (selected.length === 0) return "Vui lòng chọn ít nhất 1 ghế";
    if (!contact.name.trim()) return "Vui lòng nhập họ và tên";
    if (!/^(0|\+84)\d{9}$/.test(contact.phone.replace(/\s/g, ""))) return "Số điện thoại không hợp lệ (VD: 0912345678)";
    if (!/^\S+@\S+\.\S+$/.test(contact.email)) return "Email không hợp lệ";
    if (!agree) return "Vui lòng đồng ý với điều khoản đặt vé";
    return null;
  }

  async function handleContinue() {
    if (!isAuthenticated) {
      navigate("/login", { state: { from: location } });
      return;
    }
    const msg = validate();
    if (msg) return setError(msg);
    setHolding(true);
    setError(null);
    try {
      const booking = await bookingApi.hold({
        tripId: Number(tripId),
        seatNumbers: selected,
        contactName: contact.name,
        contactPhone: contact.phone,
        contactEmail: contact.email,
        pickupPoint: contact.pickup,
        dropoffPoint: contact.dropoff,
        couponCode: applied?.code
      });
      navigate(`/checkout/${booking.id}`);
    } catch (err) {
      const e = unwrapError(err);
      if (e.code === "SEAT_ALREADY_HELD" || e.code === "SEAT_ALREADY_SOLD") {
        const taken = selected.find((s) => e.message.includes(s));
        if (taken) {
          setUnavailable((p) => [...p, taken]);
          setSelected((p) => p.filter((s) => s !== taken));
        }
      }
      setError(e.message);
    } finally {
      setHolding(false);
    }
  }

  if (!trip || !layout) return <p className="text-ink-60 text-sm max-w-6xl mx-auto px-5 py-10">Đang tải thông tin chuyến...</p>;

  const total = selected.length * Number(layout.price);
  const arrive = new Date(new Date(trip.departure_time).getTime() - 30 * 60000);
  const setC = (k) => (e) => setContact((c) => ({ ...c, [k]: e.target.value }));

  return (
    <div className="max-w-6xl mx-auto px-5 py-8">
      <p className="font-mono text-xs uppercase tracking-widest text-amber-dark mb-1">Đặt vé</p>
      <h1 className="font-display text-3xl font-semibold mb-6">
        {trip.origin} <span className="text-amber">→</span> {trip.destination}
      </h1>

      <div className="grid gap-5 lg:grid-cols-[1fr_340px] items-start">
        <div className="space-y-5">
          <Card title="Chọn ghế">
            {trip.bus_type === "Limousine 24 phòng đôi" && <p className="text-sm bg-amber/10 border border-amber/30 rounded-xl px-4 py-3 mb-4">Mỗi phòng đôi nằm được tối đa 2 người, giá vé tính theo phòng.</p>}
            <SeatMap decks={layout.decks} selected={selected} unavailable={unavailable} onToggle={toggle} />
            <p className="text-ink-60 text-xs mt-4">Chọn tối đa {maxSeats} ghế. Ghế được giữ 5 phút sau khi bạn bấm tiếp tục thanh toán.</p>
          </Card>

          <Card title="Thông tin khách hàng">
            {saved.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 mb-4 text-sm">
                <span className="text-ink-60">Đặt nhanh cho:</span>
                {saved.map((p) => (
                  <button key={p.id} type="button" onClick={() => setContact((c) => ({ ...c, name: p.name, phone: p.phone }))}
                    className="rounded-full border border-ink/20 px-3 py-1 hover:border-amber">{p.name}</button>
                ))}
              </div>
            )}
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Họ và tên"><input value={contact.name} onChange={setC("name")} className={inputCls} /></Field>
              <Field label="Số điện thoại"><input value={contact.phone} onChange={setC("phone")} inputMode="tel" className={inputCls} /></Field>
              <div className="md:col-span-2"><Field label="Email"><input value={contact.email} onChange={setC("email")} type="email" className={inputCls} /></Field></div>
              <Field label="Điểm đón (tùy chọn)"><input value={contact.pickup} onChange={setC("pickup")} placeholder="VD: Bến xe Miền Đông" className={inputCls} /></Field>
              <Field label="Điểm trả (tùy chọn)"><input value={contact.dropoff} onChange={setC("dropoff")} placeholder="VD: Ngã tư Phương Sài, Nha Trang" className={inputCls} /></Field>
            </div>
            {isAuthenticated && (
              <div className="mt-3 flex items-center gap-3">
                <button type="button" onClick={savePassenger} className="text-xs text-amber-dark hover:underline">+ Lưu vào hành khách thường đi</button>
                {savedMsg && <span className="text-xs text-ink-60">{savedMsg}</span>}
              </div>
            )}
            <div className="mt-5 rounded-xl bg-paper-dim/70 p-4 text-sm leading-relaxed space-y-2">
              <p className="font-display font-semibold text-coral uppercase text-xs tracking-wide">Điều khoản và lưu ý</p>
              <p>Quý khách có mặt tại bến xuất phát trước giờ xe chạy ít nhất 30 phút, mang theo mã vé (trong email xác nhận hoặc mục Vé của tôi).</p>
              <p>Ghế được giữ tạm 5 phút. Hết thời gian mà chưa thanh toán, ghế tự động mở lại cho người khác.</p>
              <p>Mỗi mã vé chỉ được soát một lần. Có thể tra cứu vé bằng mã ở mục Tra cứu vé, không cần đăng nhập.</p>
              <p>Hủy vé: còn từ 3 ngày trở lên phí 15%, từ 4 giờ đến dưới 3 ngày phí 20%, từ 30 phút đến dưới 4 giờ (sắp xuất phát) phí 30%, dưới 30 phút không hủy được. Được đổi chuyến một lần, cùng tuyến, trước giờ chạy ít nhất 4 giờ.</p>
            </div>
            <label className="flex items-center gap-2 mt-4 text-sm">
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
              Tôi đã đọc và đồng ý với điều khoản đặt vé
            </label>
          </Card>

          <Card title="Thông tin đón trả">
            <div className="grid gap-4 md:grid-cols-2 text-sm">
              <div>
                <p className="font-mono text-xs uppercase text-ink-60 mb-1">Điểm đón</p>
                <p className="font-medium">Bến xe {trip.origin}</p>
              </div>
              <div>
                <p className="font-mono text-xs uppercase text-ink-60 mb-1">Điểm trả</p>
                <p className="font-medium">Bến xe {trip.destination}</p>
              </div>
            </div>
            <p className="text-sm text-ink-60 mt-4">
              Quý khách vui lòng có mặt tại bến xe trước <span className="font-semibold text-coral">{fmt(arrive)}</span> để được kiểm tra thông tin trước khi lên xe.
            </p>
          </Card>

          {reviews.length > 0 && (
            <Card title="Đánh giá từ khách đã đi tuyến này">
              <ul className="space-y-3">
                {reviews.map((r, i) => (
                  <li key={i} className="text-sm border-b border-ink/10 pb-3 last:border-0 last:pb-0">
                    <p><span className="text-amber-dark">{"★".repeat(r.stars)}{"☆".repeat(5 - r.stars)}</span> <span className="font-medium ml-1">{r.name}</span> <span className="text-xs text-ink-60 ml-1">{fmt(r.createdAt)}</span></p>
                    {r.comment && <p className="text-ink-60 mt-1">{r.comment}</p>}
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>

        <aside className="space-y-5 lg:sticky lg:top-5">
          <Card title="Thông tin chuyến đi">
            <Line label="Tuyến xe" value={`${trip.origin} - ${trip.destination}`} />
            <Line label="Thời gian xuất bến" value={fmt(trip.departure_time)} />
            <Line label="Loại xe" value={trip.bus_type || "Limousine"} />
            <Line label="Số lượng ghế" value={`${selected.length} ghế`} />
            <Line label="Số ghế" value={selected.length ? seatText(trip.bus_type, selected) : "Chưa chọn"} />
          </Card>

          <Card title="Chi tiết giá">
            <Line label="Giá vé lượt đi" value={money(total)} />
            <Line label="Phí thanh toán" value="0đ" />
            {applied && <Line label={`Mã ${applied.code}`} value={`-${money(applied.discount)}`} />}
            <div className="border-t border-ink/10 mt-2 pt-2"><Line label="Tổng tiền" value={money(total - (applied?.discount || 0))} strong /></div>
            {isAuthenticated && (
              <div className="mt-3">
                <div className="flex gap-2">
                  <input value={coupon} onChange={(e) => { setCoupon(e.target.value); setApplied(null); }} placeholder="Mã giảm giá" className="flex-1 min-w-0 rounded-lg border border-ink/15 bg-paper px-3 py-2 text-sm font-mono uppercase" />
                  <button type="button" onClick={applyCoupon} disabled={!coupon.trim()} className="rounded-lg border border-ink/20 px-3 text-sm hover:border-amber disabled:opacity-40">Áp dụng</button>
                </div>
                {couponMsg && <p className="text-coral text-xs mt-1">{couponMsg}</p>}
              </div>
            )}
            {error && <p className="text-coral text-sm mt-3">{error}</p>}
            {!isAuthenticated && <p className="text-ink-60 text-xs mt-3">Bạn cần đăng nhập để giữ ghế.</p>}
            <div className="flex gap-3 mt-4">
              <button onClick={() => navigate("/")} className="flex-1 rounded-full border border-ink/20 py-2.5 text-sm hover:border-amber transition-colors">Hủy</button>
              <button onClick={handleContinue} disabled={holding}
                className="flex-[2] rounded-full bg-amber text-ink font-medium py-2.5 text-sm hover:bg-amber-dark transition-colors disabled:opacity-50">
                {holding ? "Đang giữ ghế..." : isAuthenticated ? "Tiếp tục thanh toán" : "Đăng nhập để đặt vé"}
              </button>
            </div>
          </Card>
        </aside>
      </div>
    </div>
  );
}
