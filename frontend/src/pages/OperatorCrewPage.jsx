import React, { useCallback, useEffect, useState } from "react";
import { operatorApi, adminApi, unwrapError } from "../api.js";
import PageHead from "../components/PageHead.jsx";
import PasswordInput from "../components/PasswordInput.jsx";
import { hm, vnDay, inputCls, tabCls, POSITION } from "../lib/day.js";
import { money } from "../lib/format.js";

const TITLE = {
  assign: ["Phân công chuyến", "Chọn tài xế và lơ xe cho từng chuyến trong ngày."],
  attendance: ["Chấm công", "Mọi người làm cả ngày và tự có công. Nhân viên bán vé theo ngày được phân, tài xế và lơ xe theo chuyến. Chỉ cần báo vắng."],
  payroll: ["Bảng công và lương", "Tất cả tính theo ngày công, trừ ngày vắng."],
  people: ["Danh sách nhân sự", "Tài xế, lơ xe và nhân viên bán vé của nhà xe."]
};

export default function OperatorCrewPage({ view }) {
  const [date, setDate] = useState(vnDay());
  const [day, setDay] = useState(null);
  const [month, setMonth] = useState(vnDay().slice(0, 7));
  const [sheet, setSheet] = useState(null);
  const [people, setPeople] = useState([]);
  const [form, setForm] = useState({ name: "", phone: "", position: "DRIVER" });
  const [msg, setMsg] = useState(null);
  const [role, setRole] = useState("DRIVER");

  const fail = (e) => setMsg({ ok: false, text: unwrapError(e).message });
  const loadDay = useCallback(() => operatorApi.crewDay(date).then(setDay).catch(fail), [date]);
  const loadPeople = useCallback(() => operatorApi.crew().then(setPeople).catch(fail), []);
  useEffect(() => {
    if (view === "assign" || view === "attendance") loadDay();
    if (view === "people") loadPeople();
  }, [view, loadDay, loadPeople]);
  useEffect(() => { if (view === "payroll") operatorApi.timesheet(month).then(setSheet).catch(fail); }, [view, month]);

  const assigned = (tripId, position) => day.assignments.filter((a) => a.trip_id === tripId).map((a) => day.employees.find((e) => e.id === a.employee_id)).find((e) => e?.position === position)?.id || "";
  async function assign(tripId, position, value) {
    setMsg(null);
    const other = position === "DRIVER" ? "ASSISTANT" : "DRIVER";
    try {
      await operatorApi.assign(tripId, [value, assigned(tripId, other)].filter(Boolean).map(Number));
      setMsg({ ok: true, text: "Đã lưu phân công." });
    } catch (e) { fail(e); }
    loadDay();
  }
  const mark = (employeeId, action) => { setMsg(null); operatorApi.markAttendance({ employeeId, date, action }).then(loadDay).catch(fail); };

  async function assignWeek(e) {
    setMsg(null);
    try {
      for (let i = 0; i < 7; i++) await operatorApi.markAttendance({ employeeId: e.id, date: vnDay(new Date(Date.parse(`${date}T12:00:00+07:00`) + i * 86400000)), action: "assign" });
      setMsg({ ok: true, text: `Đã phân lịch cho ${e.name} trong 7 ngày, từ ${date.split("-").reverse().join("/")}.` });
    } catch (err) { fail(err); }
    loadDay();
  }

  // Email đăng nhập của từng người, lấy từ danh sách tài khoản
  const [emails, setEmails] = useState({});
  const [login, setLogin] = useState({ email: "", password: "" });
  const [target, setTarget] = useState(null); // người đang được cấp tài khoản
  useEffect(() => {
    if (view === "people") adminApi.listUsers().then((list) => setEmails(Object.fromEntries(list.map((u) => [u.id, u.email])))).catch(fail);
  }, [view, people]);
  const resetLogin = () => { setLogin({ email: "", password: "" }); setTarget(null); };
  const [issued, setIssued] = useState(null); // tài khoản vừa cấp, mật khẩu chỉ hiện lần này
  const created = (name, reset) => setIssued({ name, reset, email: login.email, password: login.password });
  const copy = () => navigator.clipboard?.writeText(`Email: ${issued.email}\nMật khẩu: ${issued.password}`).then(() => setIssued((v) => v && { ...v, copied: true }));
  const openTarget = (e) => { setTarget(e); setLogin({ email: e.user_id ? emails[e.user_id] || "" : "", password: "" }); setMsg(null); setIssued(null); };

  async function giveAccount(e) {
    e.preventDefault(); setMsg(null);
    try {
      if (target.user_id) await operatorApi.resetCrewPassword(target.id, login.password);
      else await operatorApi.giveAccount(target.id, login);
      created(target.name, !!target.user_id); resetLogin(); loadPeople();
    }
    catch (err) { fail(err); }
  }

  async function add(e) {
    e.preventDefault(); setMsg(null);
    try { await operatorApi.addCrew({ ...form, ...login }); created(form.name); setForm({ ...form, name: "", phone: "" }); resetLogin(); loadPeople(); }
    catch (err) { fail(err); }
  }

  const onDuty = !day ? [] : day.employees.filter((e) => e.position !== "CHECKER").map((e) => ({
    ...e, trips: day.trips.filter((t) => t.status !== "CANCELLED" && day.assignments.some((a) => a.trip_id === t.id && a.employee_id === e.id))
  })).filter((e) => e.trips.length);
  const inRole = (list) => list.filter((x) => x.position === role);
  const isChecker = role === "CHECKER";
  const total = (list) => money(list.reduce((n, r) => n + r.salary, 0));
  const th = "px-3 py-3", box = "bg-paper border border-ink/10 rounded-2xl overflow-x-auto mb-6", head = "text-xs uppercase text-ink-60 border-b border-ink/10";
  return (
    <div className="max-w-6xl mx-auto px-5 py-10">
      <PageHead eyebrow="Quản lý" title={TITLE[view][0]} subtitle={TITLE[view][1]} />
      {msg && <p className={`text-sm mb-3 ${msg.ok ? "text-teal" : "text-coral"}`}>{msg.text}</p>}

      {view !== "assign" && (
        <div className="flex flex-wrap gap-2 mb-4" role="tablist">
          {Object.entries(POSITION).map(([k, l]) => {
            const all = view === "people" ? people : view === "payroll" ? sheet?.rows : day?.employees;
            return <button key={k} type="button" role="tab" aria-selected={role === k} onClick={() => { setRole(k); setForm((f) => ({ ...f, position: k })); setMsg(null); }} className={tabCls(role === k)}>{l}{all ? ` (${all.filter((x) => x.position === k && x.active !== false).length})` : ""}</button>;
          })}
        </div>
      )}
      {(view === "assign" || view === "attendance") && (
        <label className="block text-sm mb-4">Ngày <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className={inputCls + " ml-2"} /></label>
      )}

      {view === "assign" && day && (
        <>
              <h2 className="font-display text-lg font-semibold mb-2">Chuyến trong ngày ({day.trips.length})</h2>
              <div className={box}>
                <table className="w-full text-sm text-left">
                  <thead className={head}><tr><th className={th}>Giờ</th><th className={th}>Tuyến</th><th className={th}>Xe</th><th className={th}>Tài xế</th><th className={th}>Lơ xe</th></tr></thead>
                  <tbody>
                    {day.trips.length === 0 && <tr><td colSpan={5} className="px-3 py-6 text-ink-60">Không có chuyến nào trong ngày này.</td></tr>}
                    {day.trips.map((t) => (
                      <tr key={t.id} className="border-t border-ink/10">
                        <td className="px-3 py-2 font-mono">{hm(t.departure_time)}</td>
                        <td className="px-3 py-2 whitespace-nowrap">{t.origin} → {t.destination}{t.status === "CANCELLED" && <span className="text-coral text-xs ml-2">Đã hủy</span>}</td>
                        <td className="px-3 py-2 text-ink-60 whitespace-nowrap">{t.bus_plate || "—"}</td>
                        {["DRIVER", "ASSISTANT"].map((p) => (
                          <td key={p} className="px-3 py-2">
                            <select aria-label={`${POSITION[p]} chuyến ${hm(t.departure_time)}`} disabled={t.status === "CANCELLED"} value={assigned(t.id, p)} onChange={(e) => assign(t.id, p, e.target.value)} className={inputCls}>
                              <option value="">Chưa phân công</option>
                              {day.employees.filter((e) => e.position === p && (e.id === assigned(t.id, p) || (e.active && !day.assignments.some((a) => a.employee_id === e.id && a.trip_id !== t.id && day.trips.some((x) => x.id === a.trip_id && x.status !== "CANCELLED"))))).map((e) => <option key={e.id} value={e.id}>{e.code} · {e.name}</option>)}
                            </select>
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
        </>
      )}

      {view === "attendance" && day && (
        <>
          {isChecker && (
          <div className={box}>
            <table className="w-full text-sm text-left">
              <thead className={head}><tr><th className={th}>Nhân viên</th><th className={th}>Trạng thái</th><th className={th}>Thao tác</th></tr></thead>
              <tbody>
                {day.employees.length === 0 && <tr><td colSpan={3} className="px-3 py-6 text-ink-60">Chưa có nhân sự. Thêm ở mục “Danh sách nhân sự”.</td></tr>}
                {day.employees.filter((e) => e.active && e.position === "CHECKER").map((e) => {
                  const a = day.attendance.find((x) => x.employee_id === e.id && x.shift === "DAY");
                  const b = "border border-ink/20 rounded-lg px-3 py-1.5 text-xs hover:border-amber";
                  return (
                    <tr key={e.id} className="border-t border-ink/10">
                      <td className="px-3 py-2 font-medium"><span className="font-mono text-ink-60 mr-3">{e.code}</span>{e.name}</td>
                      <td className="px-3 py-2">{!a ? <span className="text-ink-60">Không có lịch</span> : a.absent ? <span className="text-coral">Vắng</span> : <span className="text-teal">{date > vnDay() ? "Làm cả ngày" : "Có công"}</span>}</td>
                      <td className="px-3 py-2 whitespace-nowrap space-x-2">
                        {!a && <button className={b + " bg-amber"} onClick={() => mark(e.id, "assign")}>Phân ngày này</button>}
                        {a && date <= vnDay() && <button className={b} onClick={() => mark(e.id, a.absent ? "present" : "absent")}>{a.absent ? "Bỏ vắng" : "Báo vắng"}</button>}
                        <button className={b} onClick={() => assignWeek(e)}>Phân 7 ngày</button>
                        {a && <button className="text-xs text-ink-60 underline" onClick={() => mark(e.id, "clear")}>Bỏ lịch</button>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          )}
          {!isChecker && (
          <div className={box}>
            <table className="w-full text-sm text-left">
              <thead className={head}><tr><th className={th}>Nhân viên</th><th className={th}>Chức vụ</th><th className={th}>Chuyến được phân công</th><th className={th}>Công ngày</th></tr></thead>
              <tbody>
                {inRole(onDuty).length === 0 && <tr><td colSpan={4} className="px-3 py-6 text-ink-60">Chưa có ai được phân công chuyến trong ngày này.</td></tr>}
                {inRole(onDuty).map((e) => {
                  const off = day.attendance.some((x) => x.employee_id === e.id && x.shift === "DAY" && x.absent);
                  return (
                    <tr key={e.id} className="border-t border-ink/10">
                      <td className="px-3 py-2 font-medium"><span className="font-mono text-ink-60 mr-3">{e.code}</span>{e.name}</td>
                      <td className="px-3 py-2 text-ink-60">{POSITION[e.position]}</td>
                      <td className="px-3 py-2 text-ink-60">{e.trips.map((t) => `${hm(t.departure_time)} ${t.origin} → ${t.destination}`).join("; ")}</td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        {off ? <span className="text-coral mr-3">Vắng</span> : <span className="text-teal mr-3">Có công</span>}
                        <button className="border border-ink/20 rounded-lg px-3 py-1.5 text-xs hover:border-amber" onClick={() => { setMsg(null); operatorApi.markAttendance({ employeeId: e.id, date, action: off ? "clear" : "absent" }).then(loadDay).catch(fail); }}>{off ? "Bỏ vắng" : "Báo vắng"}</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          )}
        </>
      )}

      {view === "payroll" && (
        <>
          <label className="text-sm">Tháng <input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} className={inputCls + " ml-2 mb-3"} /></label>
          <div className={box}>
            <table className="w-full text-sm text-left">
              <thead className={head}><tr><th className={th}>Nhân viên</th>{(isChecker ? ["Ngày công", "Vắng"] : ["Ngày công", "Chuyến đã chạy", "Vắng"]).map((h) => <th key={h} className={th}>{h}</th>)}<th className={th}>Lương</th></tr></thead>
              <tbody>
                {sheet && inRole(sheet.rows).map((r) => <tr key={r.employeeId} className="border-t border-ink/10"><td className="px-3 py-2 font-medium"><span className="font-mono text-ink-60 mr-3">{r.code}</span>{r.name}</td>{(isChecker ? [r.days, r.absent] : [r.days, r.trips, r.absent]).map((v, i) => <td key={i} className="px-3 py-2 font-mono">{v}</td>)}<td className="px-3 py-2 font-mono font-semibold whitespace-nowrap">{money(r.salary)}</td></tr>)}
              </tbody>
            </table>
          </div>
          {sheet && <p className="text-sm">Tổng lương {POSITION[role].toLowerCase()}: <b className="font-mono">{total(inRole(sheet.rows))}</b> · Cả nhà xe: <b className="font-mono">{total(sheet.rows)}</b></p>}
        </>
      )}

      {view === "people" && (
        <>
          {!target ? (
            <form onSubmit={add} className="flex flex-wrap gap-2 mb-4 items-center">
              <input required placeholder="Họ tên" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} />
              <input required placeholder="Số điện thoại" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={inputCls} />
              <select aria-label="Chức vụ" value={form.position} onChange={(e) => setForm({ ...form, position: e.target.value })} className={inputCls}>{Object.entries(POSITION).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              <input required type="email" autoComplete="off" placeholder="Email đăng nhập" value={login.email} onChange={(e) => setLogin({ ...login, email: e.target.value })} className={inputCls} />
              <PasswordInput required minLength={6} autoComplete="new-password" placeholder="Mật khẩu cấp cho NV" value={login.password} onChange={(e) => setLogin({ ...login, password: e.target.value })} className={inputCls} />
              <button className="bg-amber rounded-lg px-4 py-2 text-sm font-medium">Thêm nhân sự và cấp tài khoản</button>
            </form>
          ) : (
            <form onSubmit={giveAccount} className="flex flex-wrap gap-2 mb-4 items-center">
              <span className="text-sm">{target.user_id ? "Đặt lại mật khẩu cho" : "Cấp tài khoản cho"} <b>{target.name}</b></span>
              {target.user_id
                ? <span className="text-sm font-mono">{login.email}</span>
                : <input required autoFocus type="email" autoComplete="off" placeholder="Email đăng nhập" value={login.email} onChange={(e) => setLogin({ ...login, email: e.target.value })} className={inputCls} />}
              <PasswordInput required minLength={6} autoComplete="new-password" placeholder="Mật khẩu cấp cho NV" value={login.password} onChange={(e) => setLogin({ ...login, password: e.target.value })} className={inputCls} />
              <button className="bg-amber rounded-lg px-4 py-2 text-sm font-medium">{target.user_id ? "Lưu mật khẩu mới" : "Tạo tài khoản"}</button>
              <button type="button" onClick={resetLogin} className="text-sm underline text-ink-60">Hủy</button>
            </form>
          )}
          {issued && (
            <div className="border border-teal rounded-xl px-4 py-3 mb-3 text-sm flex flex-wrap items-center gap-x-6 gap-y-2" role="status">
              <span className="text-teal font-medium">{issued.reset ? "Đã đặt lại mật khẩu cho" : "Đã cấp tài khoản cho"} {issued.name}</span>
              <span>Email: <b className="font-mono">{issued.email}</b></span>
              <span>Mật khẩu: <b className="font-mono">{issued.password}</b></span>
              <button type="button" onClick={copy} className="border border-teal text-teal rounded-lg px-3 py-1 text-xs">{issued.copied ? "Đã sao chép" : "Sao chép"}</button>
              <button type="button" onClick={() => setIssued(null)} className="underline text-ink-60 text-xs">Đóng</button>
              <span className="basis-full text-xs text-ink-60">Chép gửi nhân viên ngay, mật khẩu không xem lại được sau khi đóng.</span>
            </div>
          )}
          <p className="text-xs text-ink-60 mb-3">Quản lý tạo tài khoản rồi giao cho nhân viên. Bấm "Cho nghỉ" thì tài khoản của người đó bị khóa luôn.</p>
          <div className={box}>
            <table className="w-full text-sm text-left">
              <tbody>
                {inRole(people).map((e) => <tr key={e.id} className="border-t border-ink/10"><td className="px-3 py-2 font-medium"><span className="font-mono text-ink-60 mr-3">{e.code}</span>{e.name}</td><td className="px-3 py-2">{POSITION[e.position]}</td><td className="px-3 py-2 font-mono">{e.phone || "—"}</td><td className="px-3 py-2">{e.user_id ? <span className="flex flex-wrap items-center gap-3"><span className="font-mono">{emails[e.user_id] || "Đã có tài khoản"}</span><button onClick={() => openTarget(e)} className="text-xs border border-ink/20 rounded-lg px-3 py-1">Đặt lại mật khẩu</button></span> : <button onClick={() => openTarget(e)} className="text-xs border border-amber rounded-lg px-3 py-1">Cấp tài khoản</button>}</td><td className="px-3 py-2 text-right"><button onClick={() => operatorApi.setCrew(e.id, !e.active).then(loadPeople).catch(fail)} className={`text-xs underline ${e.active ? "text-coral" : "text-teal"}`}>{e.active ? "Cho nghỉ" : "Đi làm lại"}</button></td></tr>)}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
