'use strict';
/* =========================================================
   VaxTrack India — multi-role immunization dashboard
   Data is stored in the browser (localStorage) for demo use.
   ========================================================= */

const DB_KEY = 'vt_db_v1';
const SESSION_KEY = 'vt_session_v1';
const CLINIC = 'City Child Care Clinic';

/* ---------- Utilities ---------- */
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const toStr = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const today = () => toStr(new Date());
const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return toStr(d); };
const diffDays = (a, b) => Math.round((parse(a) - parse(b)) / 86400000); // a - b
function shift(s, at, sign = 1) {
  const d = parse(s);
  if (at.d) d.setDate(d.getDate() + sign * at.d);
  if (at.w) d.setDate(d.getDate() + sign * 7 * at.w);
  if (at.m) d.setMonth(d.getMonth() + sign * at.m);
  if (at.y) d.setFullYear(d.getFullYear() + sign * at.y);
  return toStr(d);
}
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const fmt = s => { if (!s) return '—'; const d = parse(s); return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`; };
const fmtDay = s => { if (!s) return '—'; const d = parse(s); return `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]}`; };
const fmtTs = ts => { const d = new Date(ts); return `${fmt(toStr(d))}, ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
function ageStr(dob, ref = today()) {
  const days = diffDays(ref, dob);
  if (days < 0) return 'Not born';
  const a = parse(dob), b = parse(ref);
  let months = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth();
  if (b.getDate() < a.getDate()) months--;
  if (days < 14) return days + (days === 1 ? ' day' : ' days');
  if (months < 3) return Math.floor(days / 7) + ' weeks';
  if (months < 24) return months + ' months';
  const y = Math.floor(months / 12), m = months % 12;
  return y + ' yrs' + (m ? ` ${m} mo` : '');
}
const initials = n => n.replace(/^Dr\.?\s*/i, '').split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();
const uid = () => Math.random().toString(36).slice(2, 10);

/* ---------- Data store ---------- */
let db, session;
const ui = { view: null, params: {}, loginTab: 'staff' };

function save() { localStorage.setItem(DB_KEY, JSON.stringify(db)); }
function load() {
  try { db = JSON.parse(localStorage.getItem(DB_KEY)); } catch (e) { db = null; }
  if (!db || db.version !== 2) { db = seed(); save(); }
  if (!db.holidays) db.holidays = {};
  db.patients.forEach(p => { if (!p.reschedules) p.reschedules = {}; });
  try { session = JSON.parse(localStorage.getItem(SESSION_KEY)); } catch (e) { session = null; }
}
function setSession(s) { session = s; s ? localStorage.setItem(SESSION_KEY, JSON.stringify(s)) : localStorage.removeItem(SESSION_KEY); }
function me() {
  if (!session) return null;
  if (session.type === 'parent') {
    const p = db.patients.find(x => x.id === session.pid);
    return p ? { name: p.parent, role: 'parent', pid: p.id } : null;
  }
  return db.users.find(u => u.id === session.id) || null;
}
function log(text) {
  const u = me();
  db.activity.unshift({ ts: Date.now(), user: u ? u.name : 'System', role: u ? u.role : '', text });
  db.activity = db.activity.slice(0, 300);
}
const getP = id => db.patients.find(p => p.id === id);

/* ---------- Holidays & working-day rules ---------- */
const isSunday = s => parse(s).getDay() === 0;
const isHoliday = s => Boolean(db && db.holidays && db.holidays[s]);
const isClosed = s => isSunday(s) || isHoliday(s);
function nextWorkingDay(s) {
  let d = s;
  for (let i = 0; i < 60 && isClosed(d); i++) d = addDays(d, 1);
  return d;
}
function nextWeekday(fromDate, weekday) { // 0=Sun..6=Sat; always at least 1 day after fromDate
  let d = addDays(fromDate, 1);
  while (parse(d).getDay() !== weekday) d = addDays(d, 1);
  return nextWorkingDay(d);
}

/* ---------- Vaccine status engine ---------- */
/* Age-dependent HPV schedule: 2 doses (0, 6 mo) if started at 9–14 y, 3 doses (0, 1, 6 mo) if started at ≥15 y */
function customDue(p, v, T) {
  if (v.key !== 'hpv2' && v.key !== 'hpv3') return null;
  const g1 = p.doses.hpv1, due1 = shift(p.dob, SCHEDULE.find(x => x.key === 'hpv1').at);
  const start = g1 ? g1.date : (due1 > T ? due1 : T); // until HPV-1 is given, later doses stay in the future
  const twoDose = start < shift(p.dob, { y: HPV_TWO_DOSE_BEFORE_YEARS });
  if (v.key === 'hpv3') return twoDose ? { na: true, due: shift(start, { m: 6 }) } : { due: shift(start, { m: 6 }) };
  return { due: shift(start, { m: twoDose ? 6 : 1 }) };
}
function doseInfo(p, v, T = today()) {
  const c = customDue(p, v, T);
  const rawDue = c ? c.due : shift(p.dob, v.at);
  const g = p.doses[v.key];
  if (g) return { due: rawDue, rawDue, status: 'given', given: g };
  if (c && c.na) return { due: rawDue, rawDue, status: 'na' };
  if (v.skipIf.some(k => p.doses[k])) return { due: rawDue, rawDue, status: 'na' };
  if (v.maxDays != null && diffDays(T, p.dob) > v.maxDays) return { due: rawDue, rawDue, status: 'missed' };
  const res = p.reschedules && p.reschedules[v.key];
  const baseDue = res ? res.date : rawDue;
  const due = nextWorkingDay(baseDue);
  const shiftedFrom = due !== baseDue ? baseDue : null;
  const dd = diffDays(due, T);
  if (dd > 7) return { due, rawDue, res, shiftedFrom, status: 'scheduled', dd };
  if (dd > 0) return { due, rawDue, res, shiftedFrom, status: 'soon', dd };
  if (dd === 0) return { due, rawDue, res, shiftedFrom, status: 'due', dd };
  return { due, rawDue, res, shiftedFrom, status: 'overdue', dd };
}
function summary(p, T = today()) {
  const items = SCHEDULE.map(v => ({ v, ...doseInfo(p, v, T) }));
  const due = items.filter(i => i.status === 'due');
  const overdue = items.filter(i => i.status === 'overdue');
  const soon = items.filter(i => i.status === 'soon');
  const pendingAll = items.filter(i => ['due', 'overdue', 'soon', 'scheduled'].includes(i.status)).sort((a, b) => a.due < b.due ? -1 : 1);
  const given = items.filter(i => i.status === 'given').length;
  const eligible = items.filter(i => i.due <= T && i.status !== 'na').length;
  const state = overdue.length ? 'overdue' : due.length ? 'due' : soon.length ? 'soon' : 'ok';
  return { items, due, overdue, soon, next: pendingAll[0], given, eligible, total: items.filter(i => i.status !== 'na').length, state };
}
const STATUS = {
  given: ['Given', 'green'], due: ['Due today', 'orange'], overdue: ['Overdue', 'red'],
  soon: ['Due soon', 'blue'], scheduled: ['Scheduled', 'grey'], missed: ['Age limit passed', 'dark'], na: ['Not required', 'dark'],
  ok: ['Up to date', 'green'],
};
function pill(status, extra) {
  const [label, cls] = STATUS[status];
  return `<span class="pill ${cls}">${label}${extra ? ' · ' + extra : ''}</span>`;
}
function statePill(s) {
  if (s.state === 'overdue') return pill('overdue', s.overdue.length + (s.overdue.length > 1 ? ' doses' : ' dose'));
  if (s.state === 'due') return pill('due');
  if (s.state === 'soon') return pill('soon');
  return pill('ok');
}

/* Staff call list */
function callList(T = today()) {
  return db.patients.map(p => ({ p, s: summary(p, T) })).filter(({ p, s }) => {
    if (!s.due.length && !s.overdue.length) return false;
    const last = p.calls[p.calls.length - 1];
    if (last && last.nextDate && last.nextDate > T && last.date !== T) return false; // rescheduled to a later date
    return true;
  }).map(x => {
    const last = x.p.calls[x.p.calls.length - 1];
    x.last = last; x.calledToday = !!(last && last.date === T);
    x.maxOver = Math.max(0, ...x.s.overdue.map(i => -i.dd));
    return x;
  }).sort((a, b) => b.maxOver - a.maxOver);
}

/* ---------- Seed demo data ---------- */
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function seed() {
  const T = today(), r = mulberry32(97531);
  const pick = a => a[Math.floor(r() * a.length)];
  const ri = (a, b) => a + Math.floor(r() * (b - a + 1));
  const batch = () => pick(['BCG', 'OPV', 'PEN', 'ROT', 'PCV', 'MR', 'IPV', 'JE']) + ri(2024, 2026) + '-' + ri(100, 999);
  const doctors = ['Dr. Priya Sharma', 'Dr. Rakesh Iyer'];
  const users = [
    { id: 'u1', username: 'admin', password: 'admin123', name: 'Anil Mehta', role: 'admin' },
    { id: 'u2', username: 'doctor', password: 'doctor123', name: 'Dr. Priya Sharma', role: 'doctor' },
    { id: 'u3', username: 'staff', password: 'staff123', name: 'Ramesh Kumar', role: 'staff' },
    { id: 'u4', username: 'drrakesh', password: 'doctor123', name: 'Dr. Rakesh Iyer', role: 'doctor' },
  ];
  const kids = [['Aarav', 'M'], ['Ananya', 'F'], ['Vivaan', 'M'], ['Diya', 'F'], ['Ishaan', 'M'], ['Saanvi', 'F'], ['Arjun', 'M'], ['Kavya', 'F'], ['Reyansh', 'M'], ['Myra', 'F'], ['Vihaan', 'M'], ['Aadhya', 'F'], ['Krishna', 'M'], ['Anika', 'F'], ['Sai', 'M'], ['Pari', 'F'], ['Ayaan', 'M'], ['Riya', 'F'], ['Kabir', 'M'], ['Navya', 'F'], ['Dhruv', 'M'], ['Ira', 'F'], ['Rudra', 'M'], ['Meera', 'F'], ['Atharv', 'M'], ['Tara', 'F'], ['Shaurya', 'M'], ['Avni', 'F'], ['Om', 'M'], ['Zara', 'F'], ['Ved', 'M'], ['Kiara', 'F'], ['Arnav', 'M'], ['Siya', 'F'], ['Yash', 'M'], ['Prisha', 'F']];
  const surnames = ['Sharma', 'Patel', 'Reddy', 'Iyer', 'Singh', 'Gupta', 'Nair', 'Khan', 'Das', 'Joshi', 'Mehta', 'Rao', 'Verma', 'Kulkarni', 'Banerjee', 'Pillai', 'Chauhan', 'Shah', 'Yadav', 'Menon'];
  const parents = ['Sunita', 'Rajesh', 'Pooja', 'Amit', 'Neha', 'Suresh', 'Kavita', 'Vikram', 'Anjali', 'Manoj', 'Rekha', 'Sanjay', 'Deepa', 'Rahul', 'Lakshmi', 'Farhan', 'Priyanka', 'Arvind'];
  const areas = ['Andheri East, Mumbai', 'Koramangala, Bengaluru', 'Kothrud, Pune', 'Salt Lake, Kolkata', 'T. Nagar, Chennai', 'Gachibowli, Hyderabad', 'Vaishali Nagar, Jaipur', 'Navrangpura, Ahmedabad', 'Dwarka, New Delhi', 'Gomti Nagar, Lucknow'];
  const exact = [{ d: 0 }, { w: 6 }, { w: 10 }, { w: 14 }, { m: 9 }, { m: 15 }, { y: 4 }, { w: 6 }, { m: 6 }, { m: 12 }, { y: 10 }, { m: 18 }];
  const patients = [];
  kids.forEach(([first, gender], i) => {
    let dob;
    if (i < exact.length) dob = shift(T, exact[i], -1); // milestone falls exactly today
    else {
      const x = r();
      dob = addDays(T, -(x < 0.55 ? ri(3, 700) : x < 0.88 ? ri(700, 2600) : ri(3300, 6200)));
    }
    const sur = pick(surnames);
    const defaulter = i < exact.length ? i % 4 === 1 : r() < 0.45;
    const lag = defaulter ? ri(20, 240) : 0;
    const p = {
      id: 'VT-' + (1001 + i), name: `${first} ${sur}`, gender, dob,
      parent: `${pick(parents)} ${sur}`,
      phone: i === 0 ? '9876543210' : String(9000000000 + Math.floor(r() * 999999999)),
      address: pick(areas), notes: '', doses: {}, calls: [], reschedules: {},
      createdBy: pick(doctors), createdAt: dob,
    };
    SCHEDULE.forEach(v => {
      const c = customDue(p, v, T);
      if (c && c.na) return;
      const due = c ? c.due : shift(dob, v.at), since = diffDays(T, due);
      if (since <= 0) return;
      if (defaulter && since <= lag) return;
      if (!defaulter && since <= 3 && r() < 0.5) return;
      if (v.maxDays != null && diffDays(due, dob) > v.maxDays) return;
      if (v.skipIf.some(k => p.doses[k])) return;
      p.doses[v.key] = { date: addDays(due, ri(0, Math.min(4, since - 1))), by: pick(doctors), batch: batch(), notes: '' };
    });
    if (i === 3 || i === 9) { // already vaccinated today
      SCHEDULE.forEach(v => { if (shift(dob, v.at) === T) p.doses[v.key] = { date: T, by: 'Dr. Priya Sharma', batch: batch(), notes: '' }; });
    }
    patients.push(p);
  });
  // Call history
  let resToday = false, resLater = false;
  patients.forEach(p => {
    const s = summary(p, T);
    if (!s.overdue.length) return;
    if (!resToday) { p.calls.push({ date: addDays(T, -3), by: 'Ramesh Kumar', outcome: 'Rescheduled', nextDate: T, note: 'Parent travelling, will come today' }); resToday = true; return; }
    if (!resLater) { p.calls.push({ date: addDays(T, -1), by: 'Ramesh Kumar', outcome: 'Rescheduled', nextDate: addDays(T, 2), note: 'Child has mild fever' }); resLater = true; return; }
    if (r() < 0.4) p.calls.push({ date: addDays(T, -1), by: 'Ramesh Kumar', outcome: 'No answer', nextDate: '', note: '' });
  });
  const now = Date.now();
  const activity = [
    { ts: now - 3600e3 * 2, user: 'Dr. Priya Sharma', role: 'doctor', text: `Recorded vaccination for ${patients[3].name} (${patients[3].id})` },
    { ts: now - 3600e3 * 20, user: 'Ramesh Kumar', role: 'staff', text: 'Logged reminder calls for overdue patients' },
    { ts: now - 3600e3 * 26, user: 'Anil Mehta', role: 'admin', text: 'Demo database created' },
  ];
  return { version: 2, users, patients, holidays: {}, activity, nextId: 1001 + kids.length, seededOn: T };
}

/* Patients scheduled for a specific date (using effective due date after reschedules & Sunday/holiday shifts) */
function dayPatients(d, T = today()) {
  const rows = [];
  db.patients.forEach(p => {
    const items = SCHEDULE.map(v => ({ v, ...doseInfo(p, v, T) }))
      .filter(i => i.due === d && !['given', 'na', 'missed'].includes(i.status));
    if (items.length) rows.push({ p, items });
  });
  return rows;
}

/* ---------- Navigation ---------- */
const NAV = {
  admin: [['overview', 'Overview', '📊'], ['daily', 'Daily Schedule', '📆'], ['patients', 'Patients', '👶'], ['add', 'Add Patient', '➕'], ['calls', 'Call List', '📞'], ['upcoming', 'Upcoming', '🗓️'], ['users', 'Users & Logins', '👥'], ['schedule', 'Vaccine Schedule', '📅'], ['activity', 'Activity Log', '📝']],
  doctor: [['dashboard', 'Dashboard', '🩺'], ['daily', 'Daily Schedule', '📆'], ['calls', 'Call List', '📞'], ['patients', 'Patients', '👶'], ['add', 'Add Patient', '➕'], ['upcoming', 'Upcoming', '🗓️'], ['users', 'Users & Logins', '👥'], ['schedule', 'Vaccine Schedule', '📅'], ['activity', 'Activity Log', '📝']],
  staff: [['daily', 'Daily Schedule', '📆'], ['calls', "Today's Calls", '📞'], ['upcoming', 'Upcoming', '🗓️'], ['patients', 'Patients', '👶'], ['add', 'Add Patient', '➕'], ['schedule', 'Vaccine Schedule', '📅']],
  parent: [['mycard', 'My Vaccines', '💉'], ['schedule', 'Vaccine Schedule', '📅']],
};
const ROLE_LABEL = { admin: 'Administrator', doctor: 'Doctor (Manager)', staff: 'Front-desk Staff', parent: 'Parent / Guardian' };
const can = {
  give: u => u.role === 'doctor' || u.role === 'admin',
  edit: u => u.role !== 'parent',
  del: u => u.role === 'admin' || u.role === 'doctor',
  manage: u => u.role === 'admin' || u.role === 'doctor',
  call: u => u.role === 'staff' || u.role === 'admin' || u.role === 'doctor',
};

function go(view, params = {}) { ui.view = view; ui.params = params; render(); window.scrollTo(0, 0); }

/* ---------- Render root ---------- */
function render() {
  const u = me();
  if (!u) { $('#root').innerHTML = loginView(); return; }
  if (!ui.view || (!VIEWS[ui.view])) ui.view = NAV[u.role][0][0];
  const allowed = NAV[u.role].some(n => n[0] === ui.view) || ['patient', 'edit'].includes(ui.view);
  if (!allowed || (ui.view === 'edit' && !can.edit(u)) || (ui.view === 'patient' && u.role === 'parent')) ui.view = NAV[u.role][0][0];
  const [title, body] = VIEWS[ui.view](u);
  $('#root').innerHTML = `
  <div class="app">
    <aside class="sidebar">
      <div class="brand"><span class="logo">💉</span><div><b>VaxTrack</b><small>India · IAP Schedule</small></div></div>
      <div class="me"><div class="avatar ${u.role}">${esc(initials(u.name))}</div><div><b>${esc(u.name)}</b><small>${ROLE_LABEL[u.role]}</small></div></div>
      <nav>${NAV[u.role].map(([k, l, i]) => `<button class="nav ${ui.view === k ? 'active' : ''}" data-act="nav" data-view="${k}"><span>${i}</span>${l}${k === 'calls' ? `<em>${callList().filter(x => !x.calledToday).length}</em>` : ''}</button>`).join('')}</nav>
      <button class="nav logout" data-act="logout"><span>🚪</span>Log out</button>
    </aside>
    <main>
      <header class="topbar"><h1>${title}</h1><div class="today">📆 ${fmt(today())}</div></header>
      <section class="content">${body}</section>
    </main>
  </div>`;
}

/* ---------- Login ---------- */
function loginView() {
  const t = ui.loginTab;
  return `
  <div class="login-wrap">
    <div class="login-hero">
      <div class="brand big"><span class="logo">💉</span><div><b>VaxTrack India</b><small>${CLINIC}</small></div></div>
      <h2>Every child protected,<br/>every dose on time.</h2>
      <p>Immunization tracking built on the IAP-recommended immunization schedule used in Indian paediatric clinics — for doctors, front-desk staff, administrators and parents.</p>
      <ul class="features">
        <li>🩺 <b>Doctors</b> register children & record doses given</li>
        <li>📞 <b>Staff</b> get a daily call list of due & overdue children</li>
        <li>📊 <b>Admins</b> monitor coverage and manage logins</li>
        <li>👨‍👩‍👧 <b>Parents</b> view their child's vaccination card</li>
      </ul>
    </div>
    <div class="login-card">
      <div class="tabs">
        <button class="${t === 'staff' ? 'active' : ''}" data-act="logintab" data-tab="staff">Hospital Login</button>
        <button class="${t === 'parent' ? 'active' : ''}" data-act="logintab" data-tab="parent">Parent / Patient</button>
      </div>
      ${t === 'staff' ? `
      <form data-form="login">
        <label>Username<input name="username" required autocomplete="username" placeholder="e.g. doctor" /></label>
        <label>Password<input name="password" type="password" required autocomplete="current-password" placeholder="••••••••" /></label>
        <button class="btn primary block">Sign in</button>
      </form>
      <div class="demo">
        <p>Demo logins — click to fill</p>
        <button data-act="fill" data-u="admin" data-p="admin123"><span class="avatar admin">A</span><div><b>Admin</b><small>admin / admin123</small></div></button>
        <button data-act="fill" data-u="doctor" data-p="doctor123"><span class="avatar doctor">D</span><div><b>Doctor</b><small>doctor / doctor123</small></div></button>
        <button data-act="fill" data-u="staff" data-p="staff123"><span class="avatar staff">S</span><div><b>Staff</b><small>staff / staff123</small></div></button>
      </div>` : `
      <form data-form="parentlogin">
        <label>Patient ID<input name="pid" required placeholder="e.g. VT-1001" /></label>
        <label>Registered mobile number<input name="phone" required inputmode="numeric" maxlength="10" placeholder="10-digit mobile" /></label>
        <button class="btn primary block">View vaccination card</button>
      </form>
      <div class="demo">
        <p>Demo parent login — click to fill</p>
        <button data-act="fillparent" data-u="VT-1001" data-p="9876543210"><span class="avatar parent">P</span><div><b>Parent of VT-1001</b><small>VT-1001 / 9876543210</small></div></button>
      </div>`}
    </div>
  </div>`;
}

/* ---------- Shared pieces ---------- */
const stat = (label, value, icon, cls = '', act = '') => `<div class="stat ${cls}" ${act}><div class="icon">${icon}</div><div><b>${value}</b><small>${label}</small></div></div>`;
const empty = (msg, icon = '🎉') => `<div class="empty"><div>${icon}</div><p>${msg}</p></div>`;
const vaxChips = items => items.map(i => `<span class="chip ${i.status}">${esc(i.v.name)}${i.status === 'overdue' ? ` <i>${-i.dd}d late</i>` : ''}</span>`).join('');
const telLink = p => `<a class="phone" href="tel:+91${esc(p.phone)}">📱 ${esc(p.phone.replace(/(\d{5})(\d{5})/, '$1 $2'))}</a>`;
function waLink(p, items) {
  const list = items.map(i => i.v.name).join(', ');
  const msg = `Namaste ${p.parent}, this is a reminder from ${CLINIC}. ${p.name} (${p.id}) is due for: ${list}. Please visit the clinic at the earliest. Thank you!`;
  return `https://wa.me/91${p.phone}?text=${encodeURIComponent(msg)}`;
}

/* ---------- Views ---------- */
const VIEWS = {
  /* Doctor dashboard */
  dashboard(u) {
    const T = today();
    const all = db.patients.map(p => ({ p, s: summary(p, T) }));
    const dueToday = all.filter(x => x.s.due.length || x.s.overdue.length);
    const givenToday = [];
    db.patients.forEach(p => SCHEDULE.forEach(v => { const g = p.doses[v.key]; if (g && g.date === T) givenToday.push({ p, v, g }); }));
    const visits = db.patients.filter(p => { const l = p.calls[p.calls.length - 1]; return l && l.nextDate === T; });
    return [`Good day, ${esc(u.name)}`, `
      <div class="stats">
        ${stat('Registered children', db.patients.length, '👶', '', 'data-act="nav" data-view="patients"')}
        ${stat('Doses due today', all.reduce((n, x) => n + x.s.due.length, 0), '⏰', 'orange')}
        ${stat('Children with overdue doses', all.filter(x => x.s.overdue.length).length, '⚠️', 'red')}
        ${stat('Doses given today', givenToday.length, '✅', 'green')}
      </div>
      <div class="grid2">
        <div class="card">
          <div class="card-h"><h3>Children to vaccinate</h3><span class="muted">${dueToday.length} children</span></div>
          ${dueToday.length ? `<div class="list">${dueToday.sort((a, b) => b.s.overdue.length - a.s.overdue.length).map(({ p, s }) => `
            <div class="row-item" data-act="open" data-id="${p.id}">
              <div class="avatar sm ${p.gender === 'F' ? 'f' : 'm'}">${esc(initials(p.name))}</div>
              <div class="grow"><b>${esc(p.name)}</b> <span class="muted">${p.id} · ${ageStr(p.dob)}</span>
                <div class="chips">${vaxChips([...s.overdue, ...s.due])}</div></div>
              ${visits.includes(p) ? '<span class="pill blue">Visit confirmed</span>' : ''}
              <button class="btn sm" data-act="move" data-id="${p.id}" data-keys="${[...s.overdue, ...s.due].map(i => i.v.key).join(',')}">📅 Move</button>
              ${can.give(u) ? `<button class="btn sm primary" data-act="give" data-id="${p.id}">Vaccinate</button>` : ''}
            </div>`).join('')}</div>` : empty('No children due today.')}
        </div>
        <div class="card">
          <div class="card-h"><h3>Given today</h3><span class="muted">${givenToday.length} doses</span></div>
          ${givenToday.length ? `<div class="list">${givenToday.map(({ p, v, g }) => `
            <div class="row-item" data-act="open" data-id="${p.id}"><span class="tick">✓</span>
              <div class="grow"><b>${esc(v.name)}</b> — ${esc(p.name)}<div class="muted">${esc(g.by)}${g.batch ? ' · Batch ' + esc(g.batch) : ''}</div></div></div>`).join('')}</div>` : empty('No doses recorded yet today.', '💉')}
        </div>
      </div>`];
  },

  /* Admin overview */
  overview(u) {
    const T = today();
    const all = db.patients.map(p => ({ p, s: summary(p, T) }));
    const totalGiven = all.reduce((n, x) => n + x.s.given, 0);
    const eligible = all.reduce((n, x) => n + x.s.eligible, 0);
    const cov = eligible ? Math.round(totalGiven / eligible * 100) : 0;
    const keyV = ['bcg', 'dhh1', 'dhh3', 'rota3', 'pcv3', 'mmr1', 'tcv1', 'hepa1', 'var1', 'dtpb1', 'mmr3', 'tdap'];
    const bars = keyV.map(k => {
      const v = SCHEDULE.find(x => x.key === k);
      const el = db.patients.filter(p => shift(p.dob, v.at) <= T);
      const g = el.filter(p => p.doses[k]).length;
      const pct = el.length ? Math.round(g / el.length * 100) : 0;
      return `<div class="bar"><span>${esc(v.name)}</span><div class="track"><div style="width:${pct}%" class="${pct >= 90 ? 'g' : pct >= 70 ? 'o' : 'r'}"></div></div><b>${pct}%</b><small>${g}/${el.length}</small></div>`;
    }).join('');
    const roles = r => db.users.filter(x => x.role === r).length;
    const cl = callList();
    return ['Administrator overview', `
      <div class="stats">
        ${stat('Registered children', db.patients.length, '👶', '', 'data-act="nav" data-view="patients"')}
        ${stat('Overall coverage', cov + '%', '🛡️', 'green')}
        ${stat('Children overdue', all.filter(x => x.s.overdue.length).length, '⚠️', 'red')}
        ${stat('Calls pending today', cl.filter(x => !x.calledToday).length, '📞', 'orange', 'data-act="nav" data-view="calls"')}
      </div>
      <div class="grid2">
        <div class="card"><div class="card-h"><h3>Coverage by key vaccine</h3><span class="muted">Children eligible by age</span></div><div class="bars">${bars}</div></div>
        <div class="card">
          <div class="card-h"><h3>Team</h3><button class="btn sm" data-act="nav" data-view="users">Manage</button></div>
          <div class="team"><div><b>${roles('admin')}</b><small>Admins</small></div><div><b>${roles('doctor')}</b><small>Doctors</small></div><div><b>${roles('staff')}</b><small>Staff</small></div></div>
          <div class="card-h" style="margin-top:18px"><h3>Recent activity</h3><button class="btn sm" data-act="nav" data-view="activity">View all</button></div>
          <div class="list">${db.activity.slice(0, 6).map(a => `<div class="act"><span class="avatar xs ${a.role}">${esc(initials(a.user))}</span><div><b>${esc(a.user)}</b> ${esc(a.text)}<small>${fmtTs(a.ts)}</small></div></div>`).join('')}</div>
          <div class="danger-zone"><button class="btn sm" data-act="export">⬇️ Export CSV</button><button class="btn sm danger" data-act="reset">↺ Reset demo data</button></div>
        </div>
      </div>`];
  },

  /* Patients list */
  patients(u) {
    const q = ui.params.q || '', f = ui.params.f || 'all';
    return ['Patients', `
      <div class="toolbar">
        <input id="psearch" class="search" placeholder="🔍  Search by name, ID, parent or phone…" value="${esc(q)}" />
        <select id="pfilter">
          ${[['all', 'All children'], ['overdue', 'Overdue'], ['due', 'Due today'], ['soon', 'Due in 7 days'], ['ok', 'Up to date']].map(([k, l]) => `<option value="${k}" ${f === k ? 'selected' : ''}>${l}</option>`).join('')}
        </select>
        <button class="btn primary" data-act="nav" data-view="add">➕ Add patient</button>
      </div>
      <div class="card flush" id="ptable">${patientTable(u)}</div>`];
  },

  /* Add / edit patient */
  add(u) { return ['Register new patient', patientForm(null)]; },
  edit(u) { const p = getP(ui.params.id); return p ? [`Edit — ${esc(p.name)}`, patientForm(p)] : ['Not found', empty('Patient not found', '🔍')]; },

  /* Patient detail */
  patient(u) {
    const p = getP(ui.params.id);
    if (!p) return ['Not found', empty('Patient not found', '🔍')];
    return [`<button class="back" data-act="nav" data-view="patients">←</button> ${esc(p.name)}`, patientDetail(p, u)];
  },

  /* Staff call list */
  calls(u) {
    const tab = ui.params.tab || 'pending';
    const list = callList();
    const pend = list.filter(x => !x.calledToday), done = list.filter(x => x.calledToday);
    const shown = tab === 'pending' ? pend : done;
    const T = today();
    const upcoming7 = db.patients.filter(p => summary(p, T).soon.length).length;
    const confirmed = db.patients.filter(p => { const l = p.calls[p.calls.length - 1]; return l && l.nextDate === T; }).length;
    return ["Today's call list", `
      <div class="stats">
        ${stat('To call today', pend.length, '📞', 'orange')}
        ${stat('Called today', done.length, '✅', 'green')}
        ${stat('Visits expected today', confirmed, '🏥', 'blue')}
        ${stat('Due in next 7 days', upcoming7, '🗓️', '', 'data-act="nav" data-view="upcoming"')}
      </div>
      <div class="seg">
        <button class="${tab === 'pending' ? 'active' : ''}" data-act="calltab" data-tab="pending">Pending (${pend.length})</button>
        <button class="${tab === 'done' ? 'active' : ''}" data-act="calltab" data-tab="done">Called today (${done.length})</button>
      </div>
      ${shown.length ? `<div class="call-grid">${shown.map(({ p, s, last, maxOver }) => `
        <div class="call-card ${maxOver > 30 ? 'urgent' : ''}">
          <div class="cc-top">
            <div class="avatar sm ${p.gender === 'F' ? 'f' : 'm'}">${esc(initials(p.name))}</div>
            <div class="grow"><b>${esc(p.name)}</b><div class="muted">${p.id} · ${ageStr(p.dob)} · Parent: ${esc(p.parent)}</div></div>
            ${maxOver ? `<span class="pill red">${maxOver}d overdue</span>` : '<span class="pill orange">Due today</span>'}
          </div>
          <div class="chips">${vaxChips([...s.overdue, ...s.due])}</div>
          ${last ? `<div class="last-call">Last call: <b>${esc(last.outcome)}</b> · ${fmt(last.date)} by ${esc(last.by)}${last.nextDate ? ` · Visit ${fmt(last.nextDate)}` : ''}${last.note ? `<br/><i>“${esc(last.note)}”</i>` : ''}</div>` : '<div class="last-call muted">Not contacted yet</div>'}
          <div class="cc-actions">
            ${telLink(p)}
            <a class="btn sm wa" target="_blank" rel="noopener" href="${waLink(p, [...s.overdue, ...s.due])}">WhatsApp</a>
            <button class="btn sm primary" data-act="logcall" data-id="${p.id}">Log call</button>
            <button class="btn sm" data-act="open" data-id="${p.id}">View</button>
          </div>
        </div>`).join('')}</div>` : empty(tab === 'pending' ? 'All calls done for today. Great work!' : 'No calls logged yet today.', tab === 'pending' ? '🎉' : '📞')}`];
  },

  /* Daily Schedule + Holiday manager */
  daily(u) {
    const T = today();
    const d = ui.params.date || nextWorkingDay(T);
    const sun = isSunday(d), hol = isHoliday(d), closed = sun || hol;
    const rows = dayPatients(d, T);
    const nextOpen = closed ? nextWorkingDay(d) : null;
    // 7-day strip starting from min(T, d) or 1 day before d
    const stripStart = d < T ? d : T;
    const strip = [];
    for (let i = 0; i < 7; i++) {
      const sd = addDays(stripStart, i);
      const cnt = dayPatients(sd, T).length;
      strip.push({ sd, cnt, sun: isSunday(sd), hol: isHoliday(sd) });
    }
    const holidays = Object.entries(db.holidays || {}).sort((a, b) => a[0].localeCompare(b[0]));
    return ['Daily Schedule', `
      <div class="card day-bar">
        <div class="day-nav">
          <button class="btn sm" data-act="daygo" data-date="${addDays(d, -1)}">← Prev</button>
          <button class="btn sm ${d === T ? 'primary' : ''}" data-act="daygo" data-date="${T}">Today</button>
          <button class="btn sm" data-act="daygo" data-date="${addDays(d, 1)}">Next →</button>
          <input type="date" id="daypicker" value="${d}" />
        </div>
        <div class="day-actions">
          ${sun ? '<span class="pill dark">Sunday · Weekly Off</span>' :
            hol ? `<span class="pill red">🏖️ Holiday: ${esc(db.holidays[d])}</span> ${can.manage(u) ? `<button class="btn sm" data-act="moveholiday" data-date="${d}">Move holiday</button> <button class="btn sm" data-act="unholiday" data-date="${d}">Remove</button>` : ''}` :
            can.manage(u) ? `<button class="btn sm danger" data-act="markholiday" data-date="${d}">🏖️ Mark as Holiday</button>` : ''}
        </div>
      </div>

      <div class="day-strip">
        ${strip.map(x => `
          <button class="day-tile ${x.sd === d ? 'active' : ''} ${x.sun || x.hol ? 'closed' : ''}" data-act="daygo" data-date="${x.sd}">
            <small>${DAYS[parse(x.sd).getDay()]}${x.sd === T ? ' · Today' : ''}</small>
            <b>${parse(x.sd).getDate()} ${MONTHS[parse(x.sd).getMonth()]}</b>
            ${x.sun ? '<span class="tag dark">Closed</span>' : x.hol ? `<span class="tag red">Holiday</span>` : `<span class="tag ${x.cnt ? 'pri' : ''}">${x.cnt} ${x.cnt === 1 ? 'patient' : 'patients'}</span>`}
          </button>`).join('')}
      </div>

      ${closed ? `
        <div class="alert orange closed-banner">
          <div>
            <b>${sun ? 'Sunday — Clinic Closed' : `Holiday — ${esc(db.holidays[d])}`}</b><br/>
            All vaccinations scheduled for ${fmtDay(d)} automatically move to the next working day: <b>${fmtDay(nextOpen)}</b> (skipping Sundays &amp; holidays).
          </div>
          <button class="btn sm primary" data-act="daygo" data-date="${nextOpen}">View ${fmtDay(nextOpen)} →</button>
        </div>` : ''}

      <div class="grid2 wide-left">
        <div class="card">
          <div class="card-h">
            <h3>${fmtDay(d)}, ${parse(d).getFullYear()}</h3>
            <span class="muted">${rows.length} ${rows.length === 1 ? 'patient' : 'patients'} scheduled</span>
          </div>
          ${rows.length ? `<div class="list">${rows.map(({ p, items }) => {
            const moved = items.find(i => i.res);
            const shifted = items.find(i => i.shiftedFrom);
            const keys = items.map(i => i.v.key).join(',');
            return `
            <div class="row-item day-row" data-act="open" data-id="${p.id}">
              <div class="avatar sm ${p.gender === 'F' ? 'f' : 'm'}">${esc(initials(p.name))}</div>
              <div class="grow">
                <b>${esc(p.name)}</b> <span class="muted">${p.id} · ${ageStr(p.dob)} · ${esc(p.parent)} · ${esc(p.phone)}</span>
                <div class="chips">${vaxChips(items)}</div>
                <div class="shift-meta">
                  ${moved ? `<span class="pill blue">Moved${moved.res.note ? ': ' + esc(moved.res.note) : ''}</span>` : ''}
                  ${shifted ? `<span class="pill orange">Auto-shifted from ${fmtDay(shifted.shiftedFrom)} (${isSunday(shifted.shiftedFrom) ? 'Sunday' : 'Holiday'})</span>` : ''}
                </div>
              </div>
              <div class="row-btns">
                <button class="btn sm" data-act="move" data-id="${p.id}" data-from="${d}" data-keys="${keys}">📅 Move</button>
                ${can.give(u) ? `<button class="btn sm primary" data-act="give" data-id="${p.id}" data-date="${d}">💉 Vaccinate</button>` : ''}
                ${can.call(u) ? `<button class="btn sm" data-act="logcall" data-id="${p.id}">📞</button>` : ''}
              </div>
            </div>`;
          }).join('')}</div>` : empty(closed ? 'Clinic is closed on this date.' : `No patients scheduled for ${fmtDay(d)}.`, closed ? '🏖️' : '📆')}
        </div>

        <div class="card">
          <div class="card-h"><h3>Holidays</h3><span class="muted">Sundays closed automatically</span></div>
          ${can.manage(u) ? `
          <form data-form="holiday" class="form" style="margin-bottom:14px">
            <label>Date<input type="date" name="date" required min="${T}" value="${closed ? nextWorkingDay(d) : d}" /></label>
            <label>Reason / Holiday name<input name="reason" placeholder="e.g. Diwali, Clinic Closed, Leave" /></label>
            <button class="btn primary block">🏖️ Mark as Holiday</button>
          </form>` : '<p class="muted small" style="margin-bottom:10px">Holidays are managed by Doctor / Admin.</p>'}
          ${holidays.length ? `<div class="list">${holidays.map(([hd, reason]) => `
            <div class="act" style="align-items:center">
              <div class="grow"><b>${fmtDay(hd)}, ${parse(hd).getFullYear()}</b><small>${esc(reason)} · shifted to ${fmtDay(nextWorkingDay(hd))}</small></div>
              <button class="btn xs" data-act="daygo" data-date="${hd}">View</button>
              ${can.manage(u) ? `<button class="btn xs" data-act="moveholiday" data-date="${hd}">Move</button> <button class="btn xs danger" data-act="unholiday" data-date="${hd}">Remove</button>` : ''}
            </div>`).join('')}</div>` : '<p class="muted small">No holidays marked yet. Sundays are automatically skipped.</p>'}
        </div>
      </div>`];
  },

  /* Upcoming 7 days */
  upcoming(u) {
    const T = today();
    const days = [];
    for (let i = 1; i <= 7; i++) {
      const d = addDays(T, i);
      const rows = dayPatients(d, T);
      const visits = db.patients.filter(p => { const l = p.calls[p.calls.length - 1]; return l && l.nextDate === d && !rows.some(r => r.p.id === p.id); });
      days.push({ d, rows, visits, sun: isSunday(d), hol: isHoliday(d) });
    }
    return ['Upcoming — next 7 days', days.map(({ d, rows, visits, sun, hol }) => `
      <div class="card">
        <div class="card-h">
          <h3>${DAYS[parse(d).getDay()]}, ${fmt(d)} ${sun ? '<span class="pill dark">Sunday · Closed</span>' : hol ? `<span class="pill red">Holiday · ${esc(db.holidays[d])}</span>` : ''}</h3>
          <div style="display:flex;gap:8px;align-items:center">
            <span class="muted">${rows.length} due${visits.length ? ` · ${visits.length} call visit(s)` : ''}</span>
            <button class="btn xs" data-act="daygo" data-date="${d}">Open day →</button>
          </div>
        </div>
        ${rows.length || visits.length ? `<div class="list">
          ${rows.map(({ p, items }) => `<div class="row-item" data-act="open" data-id="${p.id}"><div class="avatar sm ${p.gender === 'F' ? 'f' : 'm'}">${esc(initials(p.name))}</div><div class="grow"><b>${esc(p.name)}</b> <span class="muted">${p.id} · ${esc(p.parent)} · ${esc(p.phone)}</span><div class="chips">${vaxChips(items)}</div></div><button class="btn sm" data-act="move" data-id="${p.id}" data-from="${d}" data-keys="${items.map(i => i.v.key).join(',')}">📅 Move</button></div>`).join('')}
          ${visits.map(p => `<div class="row-item" data-act="open" data-id="${p.id}"><span class="pill blue">Rescheduled</span><div class="grow"><b>${esc(p.name)}</b> <span class="muted">${p.id} · ${esc(p.calls[p.calls.length - 1].note || '')}</span></div></div>`).join('')}
        </div>` : `<p class="muted small">${sun || hol ? `Clinic closed — moved to ${fmtDay(nextWorkingDay(d))}.` : 'Nothing scheduled.'}</p>`}
      </div>`).join('')];
  },

  /* Users */
  users(u) {
    return ['Users & logins', `
      <div class="grid2 wide-left">
        <div class="card flush">
          <table class="table"><thead><tr><th>Name</th><th>Username</th><th>Role</th><th>Password</th><th></th></tr></thead><tbody>
          ${db.users.map(x => `<tr><td><div class="cell-user"><span class="avatar xs ${x.role}">${esc(initials(x.name))}</span>${esc(x.name)}</div></td><td><code>${esc(x.username)}</code></td><td><span class="role ${x.role}">${ROLE_LABEL[x.role]}</span></td><td><code>${esc(x.password)}</code></td>
            <td class="right"><button class="btn sm" data-act="resetpw" data-id="${x.id}">Change password</button> ${x.id !== u.id ? `<button class="btn sm danger" data-act="deluser" data-id="${x.id}">Remove</button>` : ''}</td></tr>`).join('')}
          </tbody></table>
        </div>
        <div class="card">
          <h3>Add a login</h3>
          <form data-form="user" class="form">
            <label>Full name<input name="name" required placeholder="e.g. Dr. Neha Kapoor" /></label>
            <label>Username<input name="username" required pattern="[a-zA-Z0-9_.]+" placeholder="e.g. drneha" /></label>
            <label>Password<input name="password" required minlength="4" placeholder="min 4 characters" /></label>
            <label>Role<select name="role"><option value="doctor">Doctor</option><option value="staff">Front-desk Staff</option><option value="admin">Administrator</option></select></label>
            <button class="btn primary block">Create login</button>
          </form>
        </div>
      </div>`];
  },

  /* Schedule reference */
  schedule(u) {
    const groups = {};
    SCHEDULE.forEach(v => (groups[v.age] = groups[v.age] || []).push(v));
    return ['Immunization Schedule', `
      <div class="note">As per the clinic's Immunization Record card (IAP-recommended schedule, India). Due dates are calculated from the date of birth using the start of each age group. MCV (single dose) after 2 years is only needed if MCV-1/MCV-2 were not given. Always follow your doctor's advice.</div>
      <div class="card flush"><table class="table"><thead><tr><th>Age</th><th>Vaccine</th><th>રસી</th><th>Protects against</th><th>Dose</th><th>Route · Site</th></tr></thead><tbody>
      ${Object.entries(groups).map(([age, vs]) => vs.map((v, i) => `<tr>${i === 0 ? `<td rowspan="${vs.length}" class="age-cell">${esc(age)}</td>` : ''}<td><b>${esc(v.name)}</b>${v.dueText ? `<small>${esc(v.dueText)}</small>` : ''}</td><td class="gu">${esc(v.gu)}</td><td>${esc(v.protects)}</td><td>${esc(v.dose)}</td><td class="muted">${esc(v.route)}</td></tr>`).join('')).join('')}
      </tbody></table></div>`];
  },

  /* Activity */
  activity(u) {
    return ['Activity log', `<div class="card"><div class="list">${db.activity.map(a => `<div class="act"><span class="avatar xs ${a.role}">${esc(initials(a.user))}</span><div><b>${esc(a.user)}</b> <span class="role ${a.role}">${ROLE_LABEL[a.role] || ''}</span> ${esc(a.text)}<small>${fmtTs(a.ts)}</small></div></div>`).join('') || empty('No activity yet', '📝')}</div></div>`];
  },

  /* Parent card */
  mycard(u) {
    const p = getP(u.pid);
    return [`${esc(p.name)}'s vaccination card`, patientDetail(p, u)];
  },
};

function patientTable(u = me()) {
  const T = today();
  const q = (ui.params.q || '').toLowerCase().trim(), f = ui.params.f || 'all';
  const rows = db.patients.map(p => ({ p, s: summary(p, T) }))
    .filter(({ p }) => !q || [p.name, p.id, p.parent, p.phone].some(x => x.toLowerCase().includes(q)))
    .filter(({ s }) => f === 'all' || s.state === f)
    .sort((a, b) => b.p.id.localeCompare(a.p.id));
  if (!rows.length) return empty('No patients match your search.', '🔍');
  return `<table class="table hover"><thead><tr><th>Child</th><th>Age</th><th>Parent / Phone</th><th>Next dose</th><th>Progress</th><th>Status</th></tr></thead><tbody>
    ${rows.map(({ p, s }) => `<tr data-act="open" data-id="${p.id}">
      <td><div class="cell-user"><span class="avatar xs ${p.gender === 'F' ? 'f' : 'm'}">${esc(initials(p.name))}</span><div><b>${esc(p.name)}</b><small>${p.id}</small></div></div></td>
      <td>${ageStr(p.dob)}<small>${fmt(p.dob)}</small></td>
      <td>${esc(p.parent)}<small>${esc(p.phone)}</small></td>
      <td>${s.next ? `${esc(s.next.v.name)}<small>${fmt(s.next.due)}</small>` : '<span class="muted">Schedule complete</span>'}</td>
      <td><div class="mini-track"><div style="width:${Math.round(s.given / s.total * 100)}%"></div></div><small>${s.given}/${s.total}</small></td>
      <td>${statePill(s)}</td></tr>`).join('')}
  </tbody></table>`;
}

function patientForm(p) {
  const v = p || { name: '', gender: '', dob: '', parent: '', phone: '', address: '', notes: '' };
  return `<div class="card form-card">
    <form data-form="patient" class="form two">
      <input type="hidden" name="id" value="${p ? p.id : ''}" />
      <label>Child's full name *<input name="name" required value="${esc(v.name)}" placeholder="e.g. Aarav Sharma" /></label>
      <label>Gender *<select name="gender" required><option value="">Select…</option><option value="M" ${v.gender === 'M' ? 'selected' : ''}>Male</option><option value="F" ${v.gender === 'F' ? 'selected' : ''}>Female</option></select></label>
      <label>Date of birth *<input id="pfdob" name="dob" type="date" required max="${today()}" value="${esc(v.dob)}" /></label>
      ${p ? '<div></div>' : `
      <div class="age-helper">
        <label>Or enter age (auto-fills DOB)</label>
        <div class="age-inputs">
          <input type="number" id="age_y" min="0" max="18" placeholder="Years" />
          <input type="number" id="age_m" min="0" max="216" placeholder="Months" />
          <input type="number" id="age_w" min="0" max="52" placeholder="Weeks" />
        </div>
      </div>`}
      <label>Parent / Guardian name *<input name="parent" required value="${esc(v.parent)}" placeholder="e.g. Sunita Sharma" /></label>
      <label>Mobile number *<input name="phone" required pattern="[6-9][0-9]{9}" maxlength="10" inputmode="numeric" value="${esc(v.phone)}" placeholder="10-digit Indian mobile" title="10-digit mobile number starting with 6-9" /></label>
      <label class="full">Address / Area<input name="address" value="${esc(v.address)}" placeholder="e.g. Kothrud, Pune" /></label>
      <label class="full">Notes (allergies, medical history)<textarea name="notes" rows="2" placeholder="Optional">${esc(v.notes)}</textarea></label>
      ${p ? '' : '<div id="new-vax-preview" class="full"></div>'}
      <div class="full actions">
        <button type="button" class="btn" data-act="${p ? 'open' : 'nav'}" data-id="${p ? p.id : ''}" data-view="patients">Cancel</button>
        <button class="btn primary">${p ? 'Save changes' : 'Register patient'}</button>
      </div>
    </form>
  </div>`;
}

function renderNewVaxPreview(dob) {
  const box = $('#new-vax-preview');
  if (!box) return;
  const T = today();
  if (!dob || dob > T) { box.innerHTML = ''; return; }
  const tmp = { dob, doses: {}, reschedules: {} };
  const s = summary(tmp, T);
  const past = [...s.overdue, ...s.due];
  const upcoming = s.items.filter(i => ['soon', 'scheduled'].includes(i.status)).slice(0, 5);
  box.innerHTML = `
    <div class="vax-preview">
      <div class="vp-head">
        <div>
          <b>💉 Schedule preview for age ${ageStr(dob)}</b>
          <small>${past.length} vaccine(s) due up to today · ${upcoming.length ? `Next upcoming: ${esc(upcoming[0].v.name)} (${fmt(upcoming[0].due)})` : 'All milestones reached'}</small>
        </div>
        ${past.length ? `<div class="vp-btns">
          <button type="button" class="btn sm primary" data-act="newuptodate" data-mode="all">✅ Mark all ${past.length} Up to Date</button>
          <button type="button" class="btn sm" data-act="newuptodate" data-mode="none">Clear all</button>
        </div>` : ''}
      </div>
      ${past.length ? `
        <div class="vp-by">
          <label>Already given by (for checked vaccines)
            <input name="prevBy" value="Given elsewhere / Previous clinic" placeholder="e.g. Government hospital, Dr. Mehta, Previous clinic" />
          </label>
        </div>
        <div class="vp-grid">
          ${past.map(i => `<label class="vp-item"><input type="checkbox" name="prevKeys" value="${i.v.key}" /><span><b>${esc(i.v.name)}</b><small>${esc(i.v.age)} · Due ${fmt(i.due)}</small></span></label>`).join('')}
        </div>` : '<p class="muted small" style="margin:6px 0 0">Newborn — no past vaccines yet. Birth doses will be scheduled automatically.</p>'}
      ${upcoming.length ? `<div class="vp-next"><small><b>Upcoming after today:</b> ${upcoming.map(i => `${esc(i.v.name)} (${fmt(i.due)})`).join(' · ')}</small></div>` : ''}
    </div>`;
}

function patientDetail(p, u) {
  const T = today();
  const s = summary(p, T);
  const pct = Math.round(s.given / s.total * 100);
  const groups = {};
  s.items.forEach(i => (groups[i.v.age] = groups[i.v.age] || []).push(i));
  const actionable = [...s.overdue, ...s.due];
  const parent = u.role === 'parent';
  return `
  <div class="p-head card">
    <div class="avatar lg ${p.gender === 'F' ? 'f' : 'm'}">${esc(initials(p.name))}</div>
    <div class="grow">
      <h2>${esc(p.name)} <span class="muted">${p.id}</span></h2>
      <div class="meta">
        <span>🎂 ${fmt(p.dob)} (${ageStr(p.dob)})</span><span>${p.gender === 'F' ? '♀ Female' : '♂ Male'}</span>
        <span>👤 ${esc(p.parent)}</span><span>📱 ${esc(p.phone)}</span>${p.address ? `<span>📍 ${esc(p.address)}</span>` : ''}
      </div>
      ${p.notes ? `<div class="pnotes">📝 ${esc(p.notes)}</div>` : ''}
    </div>
    <div class="p-actions">
      ${can.give(u) && actionable.length ? `<button class="btn primary" data-act="give" data-id="${p.id}">💉 Vaccinate (${actionable.length})</button>` : ''}
      ${can.edit(u) && actionable.length ? `<button class="btn" data-act="uptodate" data-id="${p.id}">✅ Mark Up to Date</button>` : ''}
      ${can.call(u) && !parent ? `<button class="btn" data-act="logcall" data-id="${p.id}">📞 Log call</button>` : ''}
      ${can.edit(u) ? `<button class="btn" data-act="edit" data-id="${p.id}">✏️ Edit</button>` : ''}
      ${parent ? `<button class="btn" data-act="print">🖨️ Print card</button>` : ''}
      ${can.del(u) ? `<button class="btn danger" data-act="delpatient" data-id="${p.id}">Delete</button>` : ''}
    </div>
  </div>
  <div class="stats">
    <div class="stat"><div class="ring" style="--p:${pct}"><span>${pct}%</span></div><div><b>${s.given}/${s.total}</b><small>Doses completed</small></div></div>
    ${stat('Next dose', s.next ? esc(s.next.v.name) : 'All done', '📅', 'blue')}
    ${stat('Next due date', s.next ? fmt(s.next.due) : '—', '⏰', s.next && s.next.status === 'overdue' ? 'red' : '')}
    ${stat('Overdue doses', s.overdue.length, '⚠️', s.overdue.length ? 'red' : 'green')}
  </div>
  ${s.overdue.length ? `<div class="alert red">⚠️ ${s.overdue.length} dose(s) overdue: <b>${s.overdue.map(i => esc(i.v.name)).join(', ')}</b>. ${parent ? 'Please visit the clinic as soon as possible.' : ''}</div>` : ''}
  ${s.due.length ? `<div class="alert orange">⏰ Due today: <b>${s.due.map(i => esc(i.v.name)).join(', ')}</b></div>` : ''}
  <div class="card flush">
    <table class="table sched"><thead><tr><th>Age</th><th>Vaccine</th><th>Due date</th><th>Status</th><th>Given on / by</th>${can.edit(u) ? '<th></th>' : ''}</tr></thead><tbody>
    ${Object.entries(groups).map(([age, items]) => items.map((i, k) => `<tr class="st-${i.status}">
      ${k === 0 ? `<td rowspan="${items.length}" class="age-cell">${esc(age)}</td>` : ''}
      <td><b>${esc(i.v.name)}</b><small><span class="gu">${esc(i.v.gu)}</span> · ${esc(i.v.protects)}</small></td>
      <td>${fmt(i.due)}${i.res ? `<small class="muted">Moved${i.res.note ? ' · ' + esc(i.res.note) : ''}</small>` : i.shiftedFrom ? `<small class="muted">From ${fmtDay(i.shiftedFrom)}</small>` : ''}</td>
      <td>${pill(i.status, i.status === 'overdue' ? `${-i.dd}d` : i.status === 'soon' ? `in ${i.dd}d` : '')}</td>
      <td>${i.given ? `${fmt(i.given.date)}<small>${esc(i.given.by)}${i.given.external ? ' <span class="pill blue xs-pill">Outside</span>' : ''}${i.given.batch ? ' · ' + esc(i.given.batch) : ''}</small>` : '<span class="muted">—</span>'}</td>
      ${can.edit(u) ? `<td class="right">${i.status === 'given' ? (can.give(u) ? `<button class="btn xs ghost" data-act="undo" data-id="${p.id}" data-key="${i.v.key}" title="Undo">Undo</button>` : '') : !['missed', 'na'].includes(i.status) ? `<button class="btn xs" data-act="move" data-id="${p.id}" data-from="${i.due}" data-keys="${i.v.key}">Move</button> <button class="btn xs ${['due', 'overdue'].includes(i.status) && can.give(u) ? 'primary' : ''}" data-act="give" data-id="${p.id}" data-key="${i.v.key}">${can.give(u) ? 'Mark given' : 'Given elsewhere'}</button>` : ''}</td>` : ''}
    </tr>`).join('')).join('')}
    </tbody></table>
  </div>
  ${!parent ? `<div class="card"><div class="card-h"><h3>Call history</h3><span class="muted">${p.calls.length} call(s)</span></div>
    ${p.calls.length ? `<div class="list">${[...p.calls].reverse().map(c => `<div class="act"><span class="avatar xs staff">📞</span><div><b>${esc(c.outcome)}</b>${c.nextDate ? ` · visit on ${fmt(c.nextDate)}` : ''}${c.note ? ` — <i>${esc(c.note)}</i>` : ''}<small>${fmt(c.date)} · ${esc(c.by)}</small></div></div>`).join('')}</div>` : '<p class="muted small">No calls logged.</p>'}
  </div>` : ''}`;
}

/* ---------- Modals & toasts ---------- */
function modal(title, body) {
  $('#modal-root').innerHTML = `<div class="overlay" data-act="closemodal"><div class="modal"><div class="modal-h"><h3>${title}</h3><button class="x" data-act="closemodal">✕</button></div>${body}</div></div>`;
  const f = $('#modal-root input:not([type=hidden]), #modal-root select'); if (f) f.focus();
}
const closeModal = () => { $('#modal-root').innerHTML = ''; };
function toast(msg, type = 'ok') {
  const el = document.createElement('div'); el.className = 'toast ' + type; el.textContent = msg;
  $('#toast-root').appendChild(el); setTimeout(() => el.classList.add('out'), 2600); setTimeout(() => el.remove(), 3000);
}

function giveModal(pid, key, forDate) {
  const p = getP(pid), T = today(), u = me();
  const s = summary(p, T);
  let opts = s.items.filter(i => ['due', 'overdue', 'soon'].includes(i.status) || (forDate && i.due === forDate && !['given', 'na', 'missed'].includes(i.status)));
  if (key && !opts.some(i => i.v.key === key)) opts = [s.items.find(i => i.v.key === key), ...opts];
  const docs = db.users.filter(x => x.role === 'doctor').map(x => x.name);
  const clinicOpts = can.give(u) ? [...new Set([u.name, ...docs])].map(n => `<option value="clinic:${esc(n)}">${esc(n)} (This clinic)</option>`).join('') : '';
  const defExternal = !can.give(u);
  modal(`💉 Record vaccination — ${esc(p.name)}`, `
    <form data-form="give" class="form">
      <input type="hidden" name="pid" value="${p.id}" />
      <div class="checks">${opts.map(i => `<label class="check"><input type="checkbox" name="keys" value="${i.v.key}" ${(key ? i.v.key === key : (forDate ? i.due === forDate : ['due', 'overdue'].includes(i.status))) ? 'checked' : ''} /><span><b>${esc(i.v.name)}</b><small>Due ${fmt(i.due)} · ${esc(i.v.route)}</small></span>${pill(i.status)}</label>`).join('')}</div>
      <div class="two">
        <label>Given by<select name="givenBy" id="givenby">${clinicOpts}<option value="other" ${defExternal ? 'selected' : ''}>Other doctor / Given elsewhere</option></select></label>
        <label>Date given<input type="date" name="date" value="${T}" max="${T}" min="${p.dob}" required /></label>
      </div>
      <label id="otherbywrap" style="${defExternal ? '' : 'display:none'}">Other doctor / clinic name<input name="otherBy" placeholder="e.g. Government hospital, Dr. Mehta, Outside clinic" /></label>
      <div class="two">
        <label>Batch / Lot no.<input name="batch" placeholder="Optional" /></label>
        <label>Notes<input name="notes" placeholder="e.g. No adverse reaction observed" /></label>
      </div>
      <div class="actions"><button type="button" class="btn" data-act="closemodal">Cancel</button><button class="btn primary">Mark as given</button></div>
    </form>`);
}

function upToDateModal(pid) {
  const p = getP(pid), T = today(), u = me();
  const s = summary(p, T);
  const past = [...s.overdue, ...s.due];
  if (!past.length) return toast('Patient is already up to date!');
  modal(`✅ Mark Up to Date — ${esc(p.name)}`, `
    <div class="note" style="margin-bottom:12px">Select all past vaccines that <b>${esc(p.name)}</b> (${ageStr(p.dob)}) has already received.</div>
    <form data-form="uptodate" class="form">
      <input type="hidden" name="pid" value="${p.id}" />
      <div style="display:flex;gap:8px;justify-content:flex-end">
        <button type="button" class="btn xs" data-act="utdtoggle" data-mode="all">Select all (${past.length})</button>
        <button type="button" class="btn xs" data-act="utdtoggle" data-mode="none">Clear all</button>
      </div>
      <div class="checks" style="max-height:240px;overflow-y:auto">${past.map(i => `<label class="check"><input type="checkbox" name="keys" value="${i.v.key}" checked /><span><b>${esc(i.v.name)}</b><small>${esc(i.v.age)} · Due ${fmt(i.due)}</small></span>${pill(i.status)}</label>`).join('')}</div>
      <div class="two">
        <label>Given by<select name="givenBy" id="utdby">
          <option value="other" selected>Other doctor / Given elsewhere</option>
          ${can.give(u) ? `<option value="clinic:${esc(u.name)}">${esc(u.name)} (This clinic)</option>` : ''}
        </select></label>
        <label>Record date as<select name="dateMode" id="utddate">
          <option value="due" selected>Each vaccine's due date</option>
          <option value="today">Today (${fmt(T)})</option>
        </select></label>
      </div>
      <label id="utdotherwrap">Other doctor / clinic name<input name="otherBy" value="Given elsewhere" placeholder="e.g. Government hospital, Previous clinic" /></label>
      <div class="actions"><button type="button" class="btn" data-act="closemodal">Cancel</button><button class="btn primary">✅ Mark Up to Date</button></div>
    </form>`);
}

function moveHolidayModal(oldDate) {
  const reason = (db.holidays && db.holidays[oldDate]) || 'Clinic Holiday';
  const T = today();
  modal(`🏖️ Move / Edit Holiday — ${fmtDay(oldDate)}`, `
    <div class="note" style="margin-bottom:14px">Moving this holiday will restore <b>${fmtDay(oldDate)}</b> as a normal working day and shift all patients from the new holiday date to the next working day (skipping Sundays &amp; holidays).</div>
    <form data-form="moveholiday" class="form">
      <input type="hidden" name="oldDate" value="${oldDate}" />
      <label>New holiday date<input type="date" name="newDate" value="${oldDate}" min="${T}" required /></label>
      <label>Holiday name / reason<input name="reason" value="${esc(reason)}" required /></label>
      <div class="actions"><button type="button" class="btn" data-act="closemodal">Cancel</button><button class="btn primary">Save holiday</button></div>
    </form>`);
}

function moveModal(pid, fromDate, keysCsv) {
  const p = getP(pid), T = today();
  const base = fromDate || T;
  const keys = keysCsv ? keysCsv.split(',').filter(Boolean) : [];
  const items = keys.map(k => { const v = SCHEDULE.find(x => x.key === k); return v ? { v, ...doseInfo(p, v, T) } : null; }).filter(Boolean);
  const nextW = nextWorkingDay(addDays(base, 1));
  const nextMon = nextWeekday(base, 1);
  const plus2 = nextWorkingDay(addDays(base, 2));
  const plus7 = nextWorkingDay(addDays(base, 7));
  const hasMoved = items.some(i => i.res);
  modal(`📅 Move appointment — ${esc(p.name)}`, `
    <div class="call-info">
      <b>${esc(p.name)}</b> <span class="muted">(${p.id} · ${esc(p.parent)})</span>
      <div class="chips">${vaxChips(items)}</div>
    </div>
    <form data-form="move" class="form">
      <input type="hidden" name="pid" value="${p.id}" />
      <input type="hidden" name="keys" value="${esc(keys.join(','))}" />
      <div>
        <small style="margin-bottom:6px">Quick pick (auto-skips Sundays &amp; holidays)</small>
        <div class="quick-dates">
          <button type="button" class="btn xs" data-act="pickdate" data-date="${nextW}">Next working day (${fmtDay(nextW)})</button>
          <button type="button" class="btn xs" data-act="pickdate" data-date="${nextMon}">Monday (${fmtDay(nextMon)})</button>
          <button type="button" class="btn xs" data-act="pickdate" data-date="${plus2}">+2 days (${fmtDay(plus2)})</button>
          <button type="button" class="btn xs" data-act="pickdate" data-date="${plus7}">+1 week (${fmtDay(plus7)})</button>
        </div>
      </div>
      <label>New appointment date<input type="date" id="movedate" name="toDate" value="${nextW}" required /></label>
      <div id="movewarn"></div>
      <label>Note (optional)<input name="note" placeholder="e.g. Parent requested Monday" /></label>
      <div class="actions">
        ${hasMoved ? `<button type="button" class="btn danger" style="margin-right:auto" data-act="resetmove" data-id="${p.id}" data-keys="${esc(keys.join(','))}">Reset to original date</button>` : ''}
        <button type="button" class="btn" data-act="closemodal">Cancel</button>
        <button class="btn primary">Save new date</button>
      </div>
    </form>`);
}

function holidayModal(dateStr) {
  const T = today();
  const count = dayPatients(dateStr, T).length;
  // Temporarily preview next working day if this date becomes a holiday
  let preview = addDays(dateStr, 1);
  for (let i = 0; i < 60 && (isClosed(preview) || preview === dateStr); i++) preview = addDays(preview, 1);
  modal(`🏖️ Mark Holiday — ${fmtDay(dateStr)}`, `
    <div class="alert orange" style="margin-bottom:14px">
      ${count ? `<b>${count} ${count === 1 ? 'patient' : 'patients'}</b> scheduled on ${fmtDay(dateStr)} will automatically move to <b>${fmtDay(preview)}</b> (next working day, skipping Sundays &amp; holidays).` : `No patients are currently scheduled on ${fmtDay(dateStr)}. Any future vaccines falling on this day will automatically shift to <b>${fmtDay(preview)}</b>.`}
    </div>
    <form data-form="holiday" class="form">
      <input type="hidden" name="date" value="${dateStr}" />
      <label>Holiday name / reason<input name="reason" placeholder="e.g. Diwali, Clinic Closed, Doctor on leave" value="Clinic Holiday" required /></label>
      <div class="actions"><button type="button" class="btn" data-act="closemodal">Cancel</button><button class="btn primary">Mark as Holiday</button></div>
    </form>`);
}

function callModal(pid) {
  const p = getP(pid), T = today();
  const s = summary(p, T);
  modal(`📞 Log call — ${esc(p.name)}`, `
    <div class="call-info"><b>${esc(p.parent)}</b> · ${telLink(p)}<div class="chips">${vaxChips([...s.overdue, ...s.due])}</div></div>
    <form data-form="call" class="form">
      <input type="hidden" name="pid" value="${p.id}" />
      <label>Outcome<select name="outcome" id="outcome" required>
        <option>Confirmed – will visit</option><option>Rescheduled</option><option>No answer</option><option>Switched off / unreachable</option><option>Wrong number</option><option>Vaccinated elsewhere</option>
      </select></label>
      <label id="nextwrap">Visit date<input type="date" name="nextDate" value="${T}" min="${T}" /></label>
      <label>Note<input name="note" placeholder="Optional" /></label>
      <div class="actions"><button type="button" class="btn" data-act="closemodal">Cancel</button><button class="btn primary">Save call</button></div>
    </form>`);
}

/* ---------- Event handling ---------- */
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const act = el.dataset.act, id = el.dataset.id, u = me();
  if (act !== 'closemodal' && el.tagName === 'TR' && e.target.closest('button,a')) return;
  switch (act) {
    case 'nav': closeModal(); go(el.dataset.view); break;
    case 'logintab': ui.loginTab = el.dataset.tab; render(); break;
    case 'fill': $('[name=username]').value = el.dataset.u; $('[name=password]').value = el.dataset.p; break;
    case 'fillparent': $('[name=pid]').value = el.dataset.u; $('[name=phone]').value = el.dataset.p; break;
    case 'logout': setSession(null); ui.view = null; render(); break;
    case 'open': if (u && u.role !== 'parent') go('patient', { id }); break;
    case 'edit': go('edit', { id }); break;
    case 'give': giveModal(id, el.dataset.key, el.dataset.date); break;
    case 'uptodate': upToDateModal(id); break;
    case 'utdtoggle': {
      const all = el.dataset.mode === 'all';
      document.querySelectorAll('#modal-root input[name=keys]').forEach(cb => { cb.checked = all; });
      break;
    }
    case 'newuptodate': {
      const all = el.dataset.mode === 'all';
      document.querySelectorAll('#new-vax-preview input[name=prevKeys]').forEach(cb => { cb.checked = all; });
      break;
    }
    case 'move': moveModal(id, el.dataset.from, el.dataset.keys); break;
    case 'pickdate': {
      const inp = $('#movedate');
      if (inp) { inp.value = el.dataset.date; inp.dispatchEvent(new Event('change', { bubbles: true })); }
      break;
    }
    case 'resetmove': {
      const p = getP(id), keys = (el.dataset.keys || '').split(',').filter(Boolean);
      keys.forEach(k => delete p.reschedules[k]);
      log(`Reset scheduled date for ${p.name} (${p.id})`);
      save(); closeModal(); render(); toast('Reset to original schedule date');
      break;
    }
    case 'daygo': go('daily', { date: el.dataset.date }); break;
    case 'markholiday': holidayModal(el.dataset.date); break;
    case 'moveholiday': moveHolidayModal(el.dataset.date); break;
    case 'unholiday': {
      const hd = el.dataset.date, name = db.holidays[hd];
      delete db.holidays[hd];
      log(`Removed holiday on ${fmt(hd)} (${name || 'Holiday'})`);
      save(); render(); toast(`Holiday removed for ${fmtDay(hd)}`);
      break;
    }
    case 'logcall': callModal(id); break;
    case 'calltab': ui.params.tab = el.dataset.tab; render(); break;
    case 'closemodal': if (e.target === el || el.classList.contains('x') || el.tagName === 'BUTTON') closeModal(); break;
    case 'print': window.print(); break;
    case 'undo': {
      const p = getP(id), v = SCHEDULE.find(x => x.key === el.dataset.key);
      if (confirm(`Undo "${v.name}" for ${p.name}?`)) { delete p.doses[v.key]; log(`Removed ${v.name} record for ${p.name} (${p.id})`); save(); render(); toast('Dose record removed', 'warn'); }
      break;
    }
    case 'delpatient': {
      const p = getP(id);
      if (confirm(`Permanently delete ${p.name} (${p.id})?`)) { db.patients = db.patients.filter(x => x.id !== id); log(`Deleted patient ${p.name} (${p.id})`); save(); go('patients'); toast('Patient deleted', 'warn'); }
      break;
    }
    case 'deluser': {
      const x = db.users.find(y => y.id === id);
      if (confirm(`Remove login for ${x.name}?`)) { db.users = db.users.filter(y => y.id !== id); log(`Removed login ${x.username}`); save(); render(); toast('Login removed', 'warn'); }
      break;
    }
    case 'resetpw': {
      const x = db.users.find(y => y.id === id);
      const pw = prompt(`New password for ${x.name}:`, x.password);
      if (pw && pw.length >= 4) { x.password = pw; log(`Changed password for ${x.username}`); save(); render(); toast('Password updated'); }
      break;
    }
    case 'reset':
      if (confirm('Reset all data to the original demo patients? All changes will be lost.')) { db = seed(); save(); setSession(session); render(); toast('Demo data restored'); }
      break;
    case 'export': exportCSV(); break;
  }
});

document.addEventListener('input', e => {
  if (e.target.id === 'psearch') { ui.params.q = e.target.value; $('#ptable').innerHTML = patientTable(); }
  if (['age_y', 'age_m', 'age_w'].includes(e.target.id)) {
    const y = Number($('#age_y').value) || 0, m = Number($('#age_m').value) || 0, w = Number($('#age_w').value) || 0;
    if (y || m || w) {
      const d = parse(today());
      if (y) d.setFullYear(d.getFullYear() - y);
      if (m) d.setMonth(d.getMonth() - m);
      if (w) d.setDate(d.getDate() - w * 7);
      const dob = toStr(d);
      $('#pfdob').value = dob;
      renderNewVaxPreview(dob);
    }
  }
});
document.addEventListener('change', e => {
  if (e.target.id === 'pfilter') { ui.params.f = e.target.value; $('#ptable').innerHTML = patientTable(); }
  if (e.target.id === 'pfdob') { renderNewVaxPreview(e.target.value); }
  if (e.target.id === 'givenby') { $('#otherbywrap').style.display = e.target.value === 'other' ? '' : 'none'; }
  if (e.target.id === 'utdby') { $('#utdotherwrap').style.display = e.target.value === 'other' ? '' : 'none'; }
  if (e.target.id === 'daypicker' && e.target.value) { go('daily', { date: e.target.value }); }
  if (e.target.id === 'movedate') {
    const val = e.target.value, w = $('#movewarn');
    if (w && val) {
      if (isClosed(val)) {
        const nw = nextWorkingDay(val);
        w.innerHTML = `<div class="alert orange small">⚠️ ${fmtDay(val)} is a ${isSunday(val) ? 'Sunday' : 'Holiday (' + esc(db.holidays[val]) + ')'}. It will automatically move to <b>${fmtDay(nw)}</b>.</div>`;
      } else {
        w.innerHTML = '';
      }
    }
  }
  if (e.target.id === 'outcome') {
    const show = ['Confirmed – will visit', 'Rescheduled'].includes(e.target.value);
    $('#nextwrap').style.display = show ? '' : 'none';
  }
});

document.addEventListener('submit', e => {
  const form = e.target.closest('form[data-form]');
  if (!form) return;
  e.preventDefault();
  const fd = new FormData(form), d = Object.fromEntries(fd.entries()), u = me();
  switch (form.dataset.form) {
    case 'login': {
      const x = db.users.find(y => y.username.toLowerCase() === d.username.trim().toLowerCase() && y.password === d.password);
      if (!x) return toast('Invalid username or password', 'err');
      setSession({ type: 'user', id: x.id }); ui.view = null; render(); toast(`Welcome, ${x.name}`);
      break;
    }
    case 'parentlogin': {
      const p = db.patients.find(y => y.id.toLowerCase() === d.pid.trim().toLowerCase() && y.phone === d.phone.trim());
      if (!p) return toast('No patient found with that ID and mobile number', 'err');
      setSession({ type: 'parent', pid: p.id }); ui.view = null; render(); toast(`Welcome, ${p.parent}`);
      break;
    }
    case 'patient': {
      const fields = { name: d.name.trim(), dob: d.dob, gender: d.gender, parent: d.parent.trim(), phone: d.phone.trim(), address: d.address.trim(), notes: d.notes.trim() };
      if (d.id) {
        const p = getP(d.id); Object.assign(p, fields);
        log(`Updated details of ${p.name} (${p.id})`); save(); go('patient', { id: p.id }); toast('Patient updated');
      } else {
        const p = { id: 'VT-' + db.nextId++, ...fields, doses: {}, calls: [], reschedules: {}, createdBy: u.name, createdAt: today() };
        const prevKeys = fd.getAll('prevKeys');
        if (prevKeys.length) {
          const prevBy = (d.prevBy || '').trim() || 'Given elsewhere';
          const T = today();
          prevKeys.forEach(k => {
            const v = SCHEDULE.find(x => x.key === k);
            if (!v) return;
            const info = doseInfo(p, v, T);
            const gDate = info.rawDue <= T ? info.rawDue : T;
            p.doses[k] = { date: gDate, by: prevBy, external: true, batch: '', notes: 'Recorded at registration' };
          });
        }
        db.patients.push(p);
        log(`Registered new patient ${p.name} (${p.id})${prevKeys.length ? ` with ${prevKeys.length} prior dose(s) marked up to date` : ''}`);
        save(); go('patient', { id: p.id });
        toast(`${p.name} registered as ${p.id}${prevKeys.length ? ` (${prevKeys.length} past doses marked given)` : ''}`);
      }
      break;
    }
    case 'give': {
      const keys = fd.getAll('keys');
      if (!keys.length) return toast('Select at least one vaccine', 'err');
      const p = getP(d.pid);
      const isExt = d.givenBy === 'other';
      const byName = isExt ? ((d.otherBy || '').trim() || 'Given elsewhere') : (d.givenBy || '').replace(/^clinic:/, '') || u.name;
      keys.forEach(k => {
        p.doses[k] = { date: d.date, by: byName, external: isExt, batch: (d.batch || '').trim(), notes: (d.notes || '').trim() };
        if (p.reschedules) delete p.reschedules[k];
      });
      log(`Recorded ${keys.map(k => SCHEDULE.find(v => v.key === k).name).join(', ')} for ${p.name} (${p.id}) — ${isExt ? 'given elsewhere: ' + byName : 'by ' + byName}`);
      save(); closeModal(); render(); toast(`${keys.length} dose(s) recorded for ${p.name}`);
      break;
    }
    case 'uptodate': {
      const keys = fd.getAll('keys');
      if (!keys.length) return toast('Select at least one vaccine', 'err');
      const p = getP(d.pid), T = today();
      const isExt = d.givenBy === 'other';
      const byName = isExt ? ((d.otherBy || '').trim() || 'Given elsewhere') : (d.givenBy || '').replace(/^clinic:/, '') || u.name;
      keys.forEach(k => {
        const v = SCHEDULE.find(x => x.key === k);
        if (!v) return;
        const info = doseInfo(p, v, T);
        const gDate = d.dateMode === 'due' && info.rawDue <= T ? info.rawDue : T;
        p.doses[k] = { date: gDate, by: byName, external: isExt, batch: '', notes: 'Marked up to date' };
        if (p.reschedules) delete p.reschedules[k];
      });
      log(`Marked ${keys.length} vaccine(s) up to date for ${p.name} (${p.id}) — ${byName}`);
      save(); closeModal(); render(); toast(`${keys.length} vaccine(s) marked up to date`);
      break;
    }
    case 'moveholiday': {
      const oldD = d.oldDate, newD = d.newDate, reason = (d.reason || '').trim() || 'Clinic Holiday';
      if (!newD) return toast('Select a date', 'err');
      if (isSunday(newD)) return toast('Sundays are already closed automatically', 'warn');
      if (!db.holidays) db.holidays = {};
      delete db.holidays[oldD];
      const movedCount = dayPatients(newD).length;
      db.holidays[newD] = reason;
      const nextOpen = nextWorkingDay(newD);
      log(`Moved holiday "${reason}" from ${fmt(oldD)} to ${fmt(newD)}${movedCount ? ` (${movedCount} patient(s) shifted to ${fmt(nextOpen)})` : ''}`);
      save(); closeModal(); go('daily', { date: newD });
      toast(`Holiday moved to ${fmtDay(newD)}`);
      break;
    }
    case 'move': {
      const p = getP(d.pid);
      const keys = (d.keys || '').split(',').filter(Boolean);
      if (!keys.length || !d.toDate) return toast('Pick a valid date', 'err');
      const target = nextWorkingDay(d.toDate);
      if (!p.reschedules) p.reschedules = {};
      keys.forEach(k => { p.reschedules[k] = { date: target, by: u.name, note: (d.note || '').trim() }; });
      const shiftedNote = target !== d.toDate ? ` (shifted past closed day to ${fmtDay(target)})` : '';
      log(`Moved ${p.name} (${p.id}) to ${fmt(target)}${d.note ? ' — ' + d.note.trim() : ''}`);
      save(); closeModal(); render(); toast(`Moved ${p.name} to ${fmtDay(target)}${shiftedNote}`);
      break;
    }
    case 'holiday': {
      const hd = d.date, reason = (d.reason || '').trim() || 'Clinic Holiday';
      if (!hd) return toast('Select a date', 'err');
      if (isSunday(hd)) return toast('Sundays are already closed automatically', 'warn');
      if (!db.holidays) db.holidays = {};
      const movedCount = dayPatients(hd).length;
      db.holidays[hd] = reason;
      const nextOpen = nextWorkingDay(hd);
      log(`Marked ${fmt(hd)} as holiday (${reason}) — ${movedCount} patient(s) shifted to ${fmt(nextOpen)}`);
      save(); closeModal(); render();
      toast(`Holiday marked for ${fmtDay(hd)}${movedCount ? ` · ${movedCount} patient(s) moved to ${fmtDay(nextOpen)}` : ''}`);
      break;
    }
    case 'call': {
      const p = getP(d.pid);
      const withDate = ['Confirmed – will visit', 'Rescheduled'].includes(d.outcome);
      const nd = withDate && d.nextDate ? nextWorkingDay(d.nextDate) : '';
      p.calls.push({ date: today(), by: u.name, outcome: d.outcome, nextDate: nd, note: d.note.trim() });
      if (d.outcome === 'Rescheduled' && nd) {
        const s = summary(p);
        if (!p.reschedules) p.reschedules = {};
        [...s.overdue, ...s.due].forEach(i => { p.reschedules[i.v.key] = { date: nd, by: u.name, note: d.note.trim() || 'Rescheduled by call' }; });
      }
      log(`Called parent of ${p.name} (${p.id}): ${d.outcome}${nd ? ' (' + fmt(nd) + ')' : ''}`);
      save(); closeModal(); render(); toast('Call logged');
      break;
    }
    case 'user': {
      if (db.users.some(y => y.username.toLowerCase() === d.username.toLowerCase())) return toast('Username already exists', 'err');
      db.users.push({ id: uid(), username: d.username.trim(), password: d.password, name: d.name.trim(), role: d.role });
      log(`Created ${ROLE_LABEL[d.role]} login "${d.username}"`); save(); render(); toast('Login created');
      break;
    }
  }
});

function exportCSV() {
  const T = today();
  const rows = [['ID', 'Name', 'Gender', 'DOB', 'Parent', 'Phone', 'Address', 'Doses given', 'Overdue', 'Next vaccine', 'Next due']];
  db.patients.forEach(p => { const s = summary(p, T); rows.push([p.id, p.name, p.gender, p.dob, p.parent, p.phone, p.address, s.given, s.overdue.map(i => i.v.name).join('; '), s.next ? s.next.v.name : '', s.next ? s.next.due : '']); });
  const csv = rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = `vaxtrack-patients-${T}.csv`; a.click();
}

/* Sync between open tabs */
window.addEventListener('storage', e => { if (e.key === DB_KEY) { load(); render(); } });

load();
render();
