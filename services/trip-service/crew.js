// Nhân sự nhà xe (tài xế, lơ xe, soát vé), phân công lên chuyến và chấm công
module.exports = ({ app, sequelize, DataTypes, Op, axios, Trip, errorResponse }) => {
  const POSITIONS = ["DRIVER", "ASSISTANT", "CHECKER"];
  const Employee = sequelize.define("Employee", {
    operator_id: DataTypes.INTEGER,
    user_id: DataTypes.INTEGER, // chỉ có với nhân viên đăng nhập được (soát vé, bán vé)
    name: DataTypes.STRING,
    phone: DataTypes.STRING(20),
    position: DataTypes.STRING(12),
    code: DataTypes.STRING(8), // mã nhân viên: TX01 tài xế, LX01 lơ xe, NV01 soát / bán vé
    active: { type: DataTypes.BOOLEAN, defaultValue: true }
  }, { tableName: "employees", indexes: [{ unique: true, fields: ["operator_id", "user_id"] }] });
  const Assignment = sequelize.define("Assignment", { trip_id: DataTypes.INTEGER, employee_id: DataTypes.INTEGER },
    { tableName: "trip_assignments", indexes: [{ unique: true, fields: ["trip_id", "employee_id"] }] });
  const Attendance = sequelize.define("Attendance", {
    employee_id: DataTypes.INTEGER,
    work_date: DataTypes.STRING(10), // YYYY-MM-DD giờ Việt Nam
    check_in: DataTypes.DATE,
    check_out: DataTypes.DATE,
    shift: DataTypes.STRING(10),
    late_minutes: DataTypes.INTEGER,
    pay: DataTypes.INTEGER, // mức lương của ca tại thời điểm chấm, đổi cấu hình không làm sai tháng cũ
    absent: { type: DataTypes.BOOLEAN, defaultValue: false },
    marked_by: DataTypes.STRING
  }, { tableName: "attendance" }); // chỉ mục duy nhất được tạo trong migrate()
  const PaySetting = sequelize.define("PaySetting", { data: DataTypes.TEXT }, { tableName: "pay_settings" });

  // Mọi chức vụ đều tính lương theo ngày (quản trị viên cấu hình)
  const DEFAULT_PAY = { day: { CHECKER: 360000, DRIVER: 500000, ASSISTANT: 300000 } };
  const paySetting = async () => {
    const row = await PaySetting.findByPk(1);
    return { day: { ...DEFAULT_PAY.day, ...(row ? JSON.parse(row.data).day : {}) } };
  };

  const vnDay = (d = new Date()) => new Date(new Date(d).getTime() + 7 * 3600 * 1000).toISOString().slice(0, 10);
  const isDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s)) && !isNaN(new Date(s));
  const dayRange = (date) => {
    const start = new Date(`${date}T00:00:00+07:00`);
    return { [Op.gte]: start, [Op.lt]: new Date(start.getTime() + 86400000) };
  };
  const endOf = (t) => new Date(t.departure_time).getTime() + (t.duration_minutes || 360) * 60000;
  const wrap = (fn) => (req, res) => fn(req, res).catch((e) => { console.error(e.message); errorResponse(res, 500, "CREW_FAILED", "Có lỗi xảy ra, vui lòng thử lại"); });
  const operatorOf = (req, res) => req.headers["x-operator-id"] || void errorResponse(res, 403, "NO_OPERATOR", "Tài khoản chưa thuộc nhà xe nào, hãy nhờ quản trị viên gán");

  async function ownEmployee(req, res, id) {
    const e = await Employee.findByPk(id);
    if (!e || String(e.operator_id) !== String(req.headers["x-operator-id"])) return void errorResponse(res, 404, "EMPLOYEE_NOT_FOUND", "Không tìm thấy nhân viên");
    return e;
  }

  // Cấp mã cho người chưa có (kể cả hồ sơ tạo trước đây hoặc do script mẫu thêm vào). Mã đã cấp thì giữ nguyên
  const CODE_PREFIX = { DRIVER: "TX", ASSISTANT: "LX", CHECKER: "NV" };
  async function fillCodes() {
    const missing = await Employee.findAll({ where: { code: null }, order: [["id", "ASC"]] });
    if (!missing.length) return;
    const used = (await Employee.findAll({ attributes: ["code"], where: { code: { [Op.ne]: null } } })).map((e) => e.code);
    const last = {};
    for (const code of used) last[code.slice(0, 2)] = Math.max(last[code.slice(0, 2)] || 0, Number(code.slice(2)));
    for (const e of missing) {
      const prefix = CODE_PREFIX[e.position] || "NV";
      last[prefix] = (last[prefix] || 0) + 1;
      await e.update({ code: prefix + String(last[prefix]).padStart(2, "0") });
    }
  }

  // ---- Nhà xe ----
  app.get("/operator/crew", wrap(async (req, res) => {
    const op = operatorOf(req, res); if (!op) return;
    await fillCodes();
    res.json({ data: await Employee.findAll({ where: { operator_id: op }, order: [["position", "ASC"], ["code", "ASC"]] }) });
  }));

  // Gọi user-service bằng quyền của chính quản trị viên đang thao tác
  const adminHeaders = (req) => ({ headers: { "x-user-role": req.headers["x-user-role"], "x-user-id": req.headers["x-user-id"] }, timeout: 8000 });
  async function createAccount(req, res, { name, phone }) {
    try {
      const body = { fullName: name, phone, email: req.body.email, password: req.body.password };
      return (await axios.post(`${process.env.USER_SERVICE_URL}/users/staff`, body, adminHeaders(req))).data.data.id;
    } catch (e) {
      errorResponse(res, e.response?.status || 502, "ACCOUNT_FAILED", e.response?.data?.error?.message || "Chưa tạo được tài khoản, vui lòng thử lại");
      return null;
    }
  }

  app.post("/operator/crew", wrap(async (req, res) => {
    const op = operatorOf(req, res); if (!op) return;
    const name = String(req.body.name || "").trim().slice(0, 100);
    const phone = String(req.body.phone || "").replace(/\s/g, "");
    if (!name || !/^(0|\+84)\d{9}$/.test(phone)) return errorResponse(res, 400, "INVALID_INPUT", "Cần họ tên và số điện thoại hợp lệ");
    if (!POSITIONS.includes(req.body.position)) return errorResponse(res, 400, "INVALID_INPUT", "Chức vụ không hợp lệ");
    let userId = null;
    if (req.body.email) {
      userId = await createAccount(req, res, { name, phone });
      if (!userId) return;
    }
    const created = await Employee.create({ operator_id: op, user_id: userId, name, phone, position: req.body.position });
    await fillCodes();
    res.status(201).json({ data: await created.reload() });
  }));

  // Cấp tài khoản cho người đã có hồ sơ nhưng chưa đăng nhập được
  app.post("/operator/crew/:id/account", wrap(async (req, res) => {
    const e = await ownEmployee(req, res, req.params.id); if (!e) return;
    if (e.user_id) return errorResponse(res, 409, "HAS_ACCOUNT", "Người này đã có tài khoản");
    const userId = await createAccount(req, res, e);
    if (!userId) return;
    await e.update({ user_id: userId });
    res.status(201).json({ data: e });
  }));

  app.post("/operator/crew/:id/password", wrap(async (req, res) => {
    const e = await ownEmployee(req, res, req.params.id); if (!e) return;
    if (!e.user_id) return errorResponse(res, 409, "NO_ACCOUNT", "Người này chưa có tài khoản");
    try {
      await axios.patch(`${process.env.USER_SERVICE_URL}/users/${e.user_id}/password`, { password: req.body.password }, adminHeaders(req));
    } catch (err) {
      return errorResponse(res, err.response?.status || 502, "RESET_FAILED", err.response?.data?.error?.message || "Chưa đặt lại được mật khẩu, vui lòng thử lại");
    }
    res.json({ data: { id: e.id } });
  }));

  // Cho nghỉ thì khóa luôn tài khoản đăng nhập, đi làm lại thì mở khóa
  app.patch("/operator/crew/:id", wrap(async (req, res) => {
    const e = await ownEmployee(req, res, req.params.id); if (!e) return;
    const active = req.body.active === true;
    if (e.user_id) {
      try {
        const info = (await axios.get(`${process.env.USER_SERVICE_URL}/internal/users/${e.user_id}/status`, { timeout: 5000 })).data.data;
        if (info.role === "STAFF") await axios.patch(`${process.env.USER_SERVICE_URL}/users/${e.user_id}/lock`, { locked: !active }, adminHeaders(req));
      } catch (err) {
        return errorResponse(res, 502, "LOCK_FAILED", "Chưa khóa / mở được tài khoản, vui lòng thử lại");
      }
    }
    await e.update({ active });
    res.json({ data: e });
  }));

  // Toàn cảnh một ngày: chuyến chạy trong ngày, ai đi chuyến nào, chấm công
  app.get("/operator/crew/day", wrap(async (req, res) => {
    const op = operatorOf(req, res); if (!op) return;
    await fillCodes();
    const date = isDay(req.query.date) ? req.query.date : vnDay();
    const trips = await Trip.findAll({ where: { operator_id: op, departure_time: dayRange(date) }, order: [["departure_time", "ASC"]] });
    const employees = await Employee.findAll({ where: { operator_id: op }, order: [["position", "ASC"], ["code", "ASC"]] });
    const assignments = await Assignment.findAll({ where: { trip_id: trips.map((t) => t.id) } });
    const attendance = await Attendance.findAll({ where: { work_date: date, employee_id: employees.map((e) => e.id) } });
    res.json({ data: { date, trips, employees, assignments, attendance } });
  }));

  // Phân công tài xế và lơ xe cho một chuyến (ghi đè phân công cũ)
  app.put("/operator/crew/trips/:tripId", wrap(async (req, res) => {
    const op = operatorOf(req, res); if (!op) return;
    const ids = [...new Set((req.body.employeeIds || []).map(Number).filter(Boolean))];
    const result = await sequelize.transaction(async (transaction) => {
      // Khóa danh sách nhân sự của nhà xe để hai lần phân công cùng lúc không trùng người
      const staff = await Employee.findAll({ where: { operator_id: op }, transaction, lock: true });
      const trip = await Trip.findByPk(req.params.tripId, { transaction });
      if (!trip || String(trip.operator_id) !== String(op)) return { status: 404, message: "Không tìm thấy chuyến xe" };
      if (trip.status === "CANCELLED") return { status: 409, message: "Chuyến đã hủy" };
      const chosen = ids.map((id) => staff.find((e) => e.id === id));
      if (chosen.some((e) => !e || !e.active || e.position === "CHECKER")) return { status: 400, message: "Chỉ phân công được tài xế hoặc lơ xe đang làm việc" };
      const others = await Assignment.findAll({ where: { employee_id: ids, trip_id: { [Op.ne]: trip.id } }, transaction });
      const otherTrips = await Trip.findAll({ where: { id: others.map((a) => a.trip_id), status: "ACTIVE" }, transaction });
      for (const a of others) {
        const o = otherTrips.find((t) => t.id === a.trip_id);
        const sameDay = o && vnDay(o.departure_time) === vnDay(trip.departure_time);
        if (o && (sameDay || (new Date(o.departure_time).getTime() < endOf(trip) && new Date(trip.departure_time).getTime() < endOf(o)))) {
          const who = chosen.find((e) => e.id === a.employee_id);
          return { status: 409, message: `${who.name} đã có chuyến ${o.origin} → ${o.destination} ${sameDay ? "trong ngày này (mỗi người 1 chuyến/ngày)" : "trùng giờ"}` };
        }
      }
      await Assignment.destroy({ where: { trip_id: trip.id }, transaction });
      await Assignment.bulkCreate(ids.map((employee_id) => ({ trip_id: trip.id, employee_id })), { transaction });
      return { count: ids.length };
    });
    if (result.status) return errorResponse(res, result.status, "ASSIGN_REJECTED", result.message);
    res.json({ data: result });
  }));

  // Chấm công theo ngày. Soát / bán vé: quản lý phân ngày làm. Tài xế, lơ xe: ngày có chuyến được phân công.
  // Cả hai đều tự có công, quản lý chỉ cần đánh dấu ngày vắng.
  app.post("/operator/crew/attendance", wrap(async (req, res) => {
    const { employeeId, date, action } = req.body || {};
    const e = await ownEmployee(req, res, employeeId); if (!e) return;
    const checker = e.position === "CHECKER";
    const allowed = checker ? ["assign", "clear", "absent", "present"] : ["absent", "clear"];
    if (!isDay(date) || !allowed.includes(action)) return errorResponse(res, 400, "INVALID_INPUT", "Ngày hoặc thao tác không hợp lệ");
    if (action === "absent" && date > vnDay()) return errorResponse(res, 400, "INVALID_INPUT", "Ngày chưa tới thì chưa báo vắng được");
    const where = { employee_id: e.id, work_date: date, shift: "DAY" };
    if (action === "clear") {
      await Attendance.destroy({ where });
      return res.json({ data: null });
    }
    if (action === "assign") {
      if (!e.active) return errorResponse(res, 409, "INACTIVE", "Nhân viên đã nghỉ việc");
      const [assigned] = await Attendance.findOrCreate({ where, defaults: { marked_by: req.headers["x-user-id"] } });
      return res.json({ data: assigned });
    }
    let row = await Attendance.findOne({ where });
    if (checker && !row) return errorResponse(res, 409, "NOT_ASSIGNED", "Nhân viên chưa được phân làm ngày này");
    if (!row) row = await Attendance.create(where);
    await row.update({ absent: action === "absent", marked_by: req.headers["x-user-id"] });
    res.json({ data: row });
  }));

  const monthOf = (q) => (/^\d{4}-(0[1-9]|1[0-2])$/.test(q) ? q : vnDay().slice(0, 7));

  // Ngày công của tài xế, lơ xe: ngày có chuyến được phân công đã khởi hành (tính theo ngày đi), trừ ngày vắng
  async function tripDays(employees, month) {
    const [y, m] = month.split("-").map(Number);
    const start = new Date(`${month}-01T00:00:00+07:00`);
    const next = new Date(`${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, "0")}-01T00:00:00+07:00`);
    const ids = employees.map((e) => e.id);
    const assigns = await Assignment.findAll({ where: { employee_id: ids } });
    const trips = await Trip.findAll({ where: { id: assigns.map((a) => a.trip_id), status: "ACTIVE", departure_time: { [Op.gte]: start, [Op.lt]: new Date(Math.max(start, Math.min(next, Date.now()))) } }, order: [["departure_time", "ASC"]] });
    const absences = await Attendance.findAll({ where: { employee_id: ids, shift: "DAY", absent: true, work_date: { [Op.like]: `${month}-%` } } });
    return new Map(employees.map((e) => {
      const mineIds = new Set(assigns.filter((a) => a.employee_id === e.id).map((a) => a.trip_id));
      const days = new Map();
      for (const t of trips.filter((t) => mineIds.has(t.id))) {
        const d = vnDay(t.departure_time);
        if (!days.has(d)) days.set(d, { date: d, trips: [], absent: absences.some((a) => a.employee_id === e.id && a.work_date === d) });
        days.get(d).trips.push({ departure_time: t.departure_time, origin: t.origin, destination: t.destination });
      }
      return [e.id, [...days.values()]];
    }));
  }
  // Ngày công của soát / bán vé: ngày được phân làm, tính đến hôm nay
  async function checkerDays(employees, month) {
    const rows = await Attendance.findAll({ where: { employee_id: employees.map((e) => e.id), shift: "DAY", work_date: { [Op.like]: `${month}-%`, [Op.lte]: vnDay() } }, order: [["work_date", "ASC"]] });
    return new Map(employees.map((e) => [e.id, rows.filter((r) => r.employee_id === e.id).map((r) => ({ date: r.work_date, trips: [], absent: !!r.absent }))]));
  }
  async function workDays(employees, month) {
    const checkers = employees.filter((e) => e.position === "CHECKER");
    const crewOnTrips = employees.filter((e) => e.position !== "CHECKER");
    return new Map([...(await checkerDays(checkers, month)), ...(await tripDays(crewOnTrips, month))]);
  }
  const summarizeDays = (days, position, setting) => {
    const worked = days.filter((d) => !d.absent);
    return {
      days: worked.length, absent: days.length - worked.length,
      trips: worked.reduce((n, d) => n + d.trips.length, 0),
      salary: worked.length * (setting.day[position] || 0)
    };
  };

  app.get("/operator/crew/timesheet", wrap(async (req, res) => {
    const op = operatorOf(req, res); if (!op) return;
    await fillCodes();
    const month = monthOf(req.query.month);
    const setting = await paySetting();
    const employees = await Employee.findAll({ where: { operator_id: op }, order: [["position", "ASC"], ["code", "ASC"]] });
    const days = await workDays(employees, month);
    res.json({ data: { month, rows: employees.map((e) => ({ employeeId: e.id, code: e.code, name: e.name, position: e.position, ...summarizeDays(days.get(e.id), e.position, setting) })) } });
  }));

  // ---- Quản trị: cấu hình ca và lương ----
  app.get("/admin/pay", wrap(async (req, res) => res.json({ data: await paySetting() })));
  app.put("/admin/pay", wrap(async (req, res) => {
    const { day } = req.body || {};
    const money = (v) => Number.isInteger(v) && v >= 0 && v <= 10000000;
    const clean = { day: {} };
    for (const position of POSITIONS) {
      const v = Number(day?.[position]);
      if (!money(v)) return errorResponse(res, 400, "INVALID_INPUT", "Lương mỗi ngày phải là số từ 0 đến 10.000.000");
      clean.day[position] = v;
    }
    await PaySetting.upsert({ id: 1, data: JSON.stringify(clean) });
    res.json({ data: clean });
  }));

  // ---- Chức vụ và lịch chạy ----
  const employeeOf = (userId) => Employee.findOne({ where: { user_id: userId } });
  const assignedTripIds = async (e) => (e ? (await Assignment.findAll({ where: { employee_id: e.id } })).map((a) => a.trip_id) : []);

  // NỘI BỘ: Gateway hỏi chức vụ để phân quyền. Nhân viên chưa có hồ sơ là nhân viên soát/bán vé
  app.get("/internal/staff-access/:userId", wrap(async (req, res) => {
    const e = await employeeOf(req.params.userId);
    res.json({ data: { position: e?.position || "CHECKER", tripIds: e && e.position !== "CHECKER" && e.active ? await assignedTripIds(e) : [] } });
  }));

  app.get("/staff/me", wrap(async (req, res) => {
    const e = await employeeOf(req.headers["x-user-id"]);
    if (e && !e.code) { await fillCodes(); await e.reload(); }
    res.json({ data: { position: e?.position || "CHECKER", code: e?.code || null } });
  }));

  // Lịch chạy của tôi: chuyến được phân công từ đầu hôm nay trở đi, kèm người đi cùng
  app.get("/staff/schedule", wrap(async (req, res) => {
    const e = await employeeOf(req.headers["x-user-id"]);
    const ids = await assignedTripIds(e);
    const trips = await Trip.findAll({ where: { id: ids, departure_time: { [Op.gte]: new Date(`${vnDay()}T00:00:00+07:00`) } }, order: [["departure_time", "ASC"]], limit: 60 });
    const links = await Assignment.findAll({ where: { trip_id: trips.map((t) => t.id) } });
    const people = await Employee.findAll({ where: { id: links.map((a) => a.employee_id) } });
    res.json({ data: trips.map((t) => ({
      ...t.toJSON(),
      mates: links.filter((a) => a.trip_id === t.id && a.employee_id !== e.id)
        .map((a) => people.find((p) => p.id === a.employee_id)).filter(Boolean)
        .map((p) => ({ name: p.name, phone: p.phone, position: p.position }))
    })) });
  }));

  // ---- Nhân viên xem ca và công của mình (quản lý phân ca và chấm) ----
  async function me(req, res) {
    const op = operatorOf(req, res); if (!op) return;
    const userId = req.headers["x-user-id"];
    let e = await Employee.findOne({ where: { operator_id: op, user_id: userId } });
    if (!e) {
      const info = (await axios.get(`${process.env.USER_SERVICE_URL}/internal/users/${userId}/status`, { timeout: 5000 })).data.data;
      [e] = await Employee.findOrCreate({ where: { operator_id: op, user_id: userId }, defaults: { name: info.fullName || `Nhân viên ${userId}`, position: "CHECKER" } });
    }
    if (!e.code) { await fillCodes(); await e.reload(); }
    return e;
  }
  const mine = async (e) => {
    const setting = await paySetting();
    const where = (date) => ({ employee_id: e.id, shift: "DAY", work_date: date });
    return {
      code: e.code,
      position: e.position,
      rate: setting.day[e.position] || 0,
      today: await Attendance.findAll({ where: where(vnDay()) }),
      upcoming: await Attendance.findAll({ where: where({ [Op.gt]: vnDay() }), order: [["work_date", "ASC"]], limit: 60 }),
      history: await Attendance.findAll({ where: where({ [Op.lte]: vnDay() }), order: [["work_date", "DESC"]], limit: 93 })
    };
  };

  app.get("/staff/attendance", wrap(async (req, res) => {
    const e = await me(req, res); if (!e) return;
    res.json({ data: await mine(e) });
  }));

  app.get("/staff/salary", wrap(async (req, res) => {
    const e = await me(req, res); if (!e) return;
    const month = monthOf(req.query.month);
    const setting = await paySetting();
    const days = (await workDays([e], month)).get(e.id);
    res.json({ data: {
      month, code: e.code, name: e.name, position: e.position, rate: setting.day[e.position] || 0, summary: summarizeDays(days, e.position, setting),
      rows: days.map((d) => ({ ...d, id: d.date, pay: d.absent ? 0 : setting.day[e.position] || 0 }))
    } });
  }));

  app.post("/staff/attendance/:action", (req, res) => errorResponse(res, 403, "MANAGER_ONLY", "Lịch làm và chấm công do quản lý thực hiện"));

  // Nâng cấp bảng chấm công cũ (một dòng mỗi ngày) sang một dòng mỗi ca, rồi tạo chỉ mục duy nhất
  async function migrate() {
    const qi = sequelize.getQueryInterface();
    if (!(await qi.describeTable("employees")).code) await qi.addColumn("employees", "code", { type: DataTypes.STRING(8), allowNull: true });
    await fillCodes();
    const cols = await qi.describeTable("attendance");
    for (const name of ["shift", "late_minutes", "pay"]) {
      if (!cols[name]) await qi.addColumn("attendance", name, { type: Attendance.rawAttributes[name].type, allowNull: true });
    }
    const indexes = await qi.showIndex("attendance");
    if (!indexes.some((i) => i.name === "attendance_shift_unique")) {
      await qi.addIndex("attendance", ["employee_id", "work_date", "shift"], { unique: true, name: "attendance_shift_unique" });
    }
    for (const i of indexes) {
      if (i.unique && i.fields.map((f) => f.attribute).join() === "employee_id,work_date") await qi.removeIndex("attendance", i.name);
    }
    const old = await Attendance.findAll({ where: { [Op.or]: [{ shift: null }, { shift: { [Op.ne]: "DAY" } }] } });
    const groups = new Map();
    for (const r of old) {
      const key = `${r.employee_id}|${r.work_date}`;
      groups.set(key, [...(groups.get(key) || []), r]);
    }
    for (const rows of groups.values()) {
      const { employee_id, work_date } = rows[0];
      await Attendance.findOrCreate({ where: { employee_id, work_date, shift: "DAY" }, defaults: { absent: rows.every((r) => r.absent), marked_by: rows[0].marked_by } });
      await Attendance.destroy({ where: { id: rows.map((r) => r.id) } });
    }
  }
  return { migrate };
};
