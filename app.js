// show any script error on screen so buttons never fail silently
window.addEventListener('error', (e) => { const m = document.querySelector('#err'); if (m) m.textContent = 'Error: ' + e.message; });
// ===== CONFIG: paste your Supabase values (Project Settings > API) =====
const SUPABASE_URL = 'https://vpmwtdmmeohafatjjnre.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_UR27JQrm_oDCf874zv_Kzg_XbBQ1GDU';
// ======================================================================
const sb = window.supabase ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;
const $ = (s) => document.querySelector(s);
// ---- dark mode (dashboards only): remembered on this device; follows the phone/PC setting until you choose ----
const THEME_KEY = 'cdm-theme';
function applyTheme(dark) {
  document.body.classList.toggle('dark', dark);
  document.querySelectorAll('#hdark').forEach((b) => { b.setAttribute('aria-pressed', dark); b.title = dark ? 'Light mode' : 'Dark mode'; });
}
(() => { let t = null; try { t = localStorage.getItem(THEME_KEY); } catch (e) {} applyTheme(t ? t === 'dark' : !!(window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches)); })();
document.addEventListener('click', (e) => {
  if (!e.target.closest('#hdark')) return;
  const dark = !document.body.classList.contains('dark'); applyTheme(dark);
  try { localStorage.setItem(THEME_KEY, dark ? 'dark' : 'light'); } catch (err) {}
});
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const f2 = (n) => Number(n).toFixed(2);
let me, D = {}, tab = 'home', calDay = new Date(), calMonth = new Date(), q = '', selClass = null, gYear = 'all', gSec = 'all', gq = '', timer;

// true while the person is typing in / has changed any field on the page, so the auto-refresh must not rebuild it
function formBusy() {
  const v = document.querySelector('#view'); if (!v) return false;
  const a = document.activeElement;
  if (a && v.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== 'checkbox') return true;
  return [...v.querySelectorAll('input,textarea')].some((el) => el.type !== 'checkbox' && el.type !== 'hidden' && el.value !== el.defaultValue)
    || [...v.querySelectorAll('select')].some((el) => [...el.options].some((o) => o.selected !== o.defaultSelected));
}
const key = () => `${me.role}:${me.id}`;
const fail = (e) => { if (e) { $('#banner').hidden = false; $('#banner').textContent = e.message || e; } };
// banner message: kind 'good' = green, 'warn' = amber, none = red (errors)
function notice(m, kind) {
  if (m && typeof m === 'object') { kind = m.kind; m = m.text; }
  const b = $('#banner'); b.hidden = false; b.textContent = m; b.className = 'err' + (kind ? ' ' + kind : '');
}
// asks the server (Supabase Edge Function) to email the student; the server reads the address from the database
async function sendApprovalEmail(regId, p) {
  const who = p ? p.name : 'the account';
  try {
    const { data, error } = await sb.functions.invoke('send-approval-email', { body: { registration_id: regId } });
    if (error) throw error;
    if (data && data.status === 'sent') return { kind: 'good', text: who + ' was approved and a confirmation email was sent to ' + (data.to || 'their Gmail') + '.' };
    if (data && (data.status === 'already_sent' || data.status === 'in_progress')) return { kind: 'good', text: who + ' was approved. The confirmation email was already sent, so no duplicate was sent.' };
    return { kind: 'warn', text: who + ' was approved, but the email could not be sent' + (data && data.error ? ': ' + data.error : '.') + ' The account is still approved; the failure was logged.' };
  } catch (e) {
    return { kind: 'warn', text: who + ' was approved, but the email could not be sent (' + (e.message || 'server error') + '). The account is still approved; check that the send-approval-email function is deployed.' };
  }
}
const classGrade = (e) => (Number(e.midterm_score) + Number(e.final_score)) / 2; // automatic calculation
const passed = (g) => g <= 3.0;

// ---- schedule helpers ("MWF 8:00–9:00 AM", "TTh ...", "Sat ...") ----
function days(s) {
  const t = (s || '').split(' ')[0];
  if (t.startsWith('Sat')) return [6];
  const out = []; let i = 0;
  while (i < t.length) {
    if (t.startsWith('Th', i)) { out.push(4); i += 2; continue; }
    out.push({ M: 1, T: 2, W: 3, F: 5 }[t[i]]); i++;
  }
  return out.filter(Boolean);
}
function startMin(s) {
  const m = /(\d{1,2}):(\d{2})/.exec(s || ''); if (!m) return 1440;
  let h = +m[1]; if (h >= 1 && h <= 6) h += 12; return h * 60 + +m[2];
}
const dayName = (d) => ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d.getDay()];
const sameDay = (a, b) => a.toDateString() === b.toDateString();
const annDate = (a) => { const d = new Date((a.date || '').replace('Sept', 'Sep')); return isNaN(d) ? null : d; };

// ---- data ----
async function load() {
  const get = async (p) => { const { data, error } = await p; fail(error); return data || []; };
  let activeMissing = false;
  const pick = async (table, base) => { let r = await sb.from(table).select(base + ',active'); if (r.error) { activeMissing = true; r = await sb.from(table).select(base); } fail(r.error); return r.data || []; };
  const [students, instructors, classes, enrollments, announcements, notifications, pending, reads, official, me_photo, schedRes] = await Promise.all([
    pick('students', 'id,name,student_no,program,year,section'),
    pick('instructors', 'id,name,dept,email,office'),
    get(sb.from('classes').select('*').order('code')),
    get(sb.from('enrollments').select('*')),
    get(sb.from('announcements').select('*').order('created_at', { ascending: false })),
    get(sb.from('notifications').select('*').order('created_at', { ascending: false }).limit(200)),
    get(sb.from('pending_registrations').select('id,name,gmail,role,program,year,section,student_no,dept,office,date_requested')),
    get(sb.from('notification_reads').select('notification_id').eq('user_key', key())),
    me.role === 'admin' ? get(sb.from('official_student_numbers').select('student_no').order('student_no')) : [],
    me.role === 'admin' ? [] : get(sb.from(me.role === 'student' ? 'students' : 'instructors').select('photo').eq('id', me.id)),
    schedReqs(),
  ]);
  hasActive = !activeMissing;
  D = { students, instructors, classes, enrollments, announcements, notifications, pending, reads: new Set(reads.map((r) => r.notification_id)), official, myphoto: (me_photo[0] && me_photo[0].photo) || '', schedreqs: schedRes.error ? [] : (schedRes.data || []), schedMissing: !!schedRes.error };
}
function schedReqs() { if (me.role === 'student') return Promise.resolve({ data: [] }); let q = sb.from('schedule_requests').select('*').order('created_at', { ascending: false }); if (me.role === 'instructor') q = q.eq('instructor_id', me.id); return q; }
const meStudent = () => D.students.find((s) => s.id === me.id);
const cls = (id) => D.classes.find((c) => c.id === id);
const myClasses = () => me.role === 'student' ? D.enrollments.filter((e) => e.student_id === me.id).map((e) => cls(e.class_id)).filter(Boolean)
  : me.role === 'instructor' ? D.classes.filter((c) => c.instructor_id === me.id) : D.classes;
const myNotes = () => D.notifications.filter((n) => {
  if (n.target_linked_id) return n.target_linked_id === me.id;
  if (n.target_section && n.target_section !== 'All') return me.role === 'student' && meStudent()?.section === n.target_section;
  if (n.target_role) return n.target_role === me.role;
  return true;
});
const myAnns = () => D.announcements.filter((a) => me.role !== 'student' || a.target_section === 'All' || a.target_section === meStudent()?.section);

async function notify(title, body, type, t = {}) {
  const { error } = await sb.from('notifications').insert({ id: 'n' + Date.now() + Math.floor(Math.random() * 99), title, body, type, ...t });
  fail(error);
}

// ---- reusable UI ----
const stat = (t, v, s) => `<div class="card stat"><small>${t}</small><b>${v}</b><small>${s}</small></div>`;
function upcoming(list) {
  const out = [], now = new Date();
  for (let o = 0; o < 7 && out.length < 5; o++) {
    const d = new Date(now.getTime() + o * 864e5);
    list.filter((c) => days(c.schedule).includes(d.getDay())).sort((a, b) => startMin(a.schedule) - startMin(b.schedule))
      .forEach((c) => { if (out.length < 5 && !(o === 0 && startMin(c.schedule) < now.getHours() * 60 + now.getMinutes() - 90)) out.push([o === 0 ? 'Today' : o === 1 ? 'Tomorrow' : dayName(d), c]); });
  }
  return `<h3>Upcoming Classes</h3>` + (out.map(([l, c]) => `<div class="card"><b>${esc(l)}</b> — ${esc(c.code)} ${esc(c.title)}<br><span class="muted">${esc(c.schedule)} • ${esc(c.room)}</span></div>`).join('') || '<div class="card muted">No upcoming classes.</div>');
}
const annList = (list, manage = false) => (manage ? annHead() : '<h3>Recent Announcements</h3>') + ((manage ? list : list.slice(0, 3)).map((a) => {
  if (manage && annEdit === a.id) return `<div class="card ann editing"><div class="annhead"><b>Edit announcement</b></div><label class="flab" for="eat">Title</label><input id="eat" placeholder="Title" value="${esc(a.title)}"><label class="flab" for="eac">Message</label><textarea id="eac" rows="3" placeholder="Message">${esc(a.content)}</textarea><label class="flab" for="eas">Section <span class="muted">(or All)</span></label><input id="eas" placeholder="All" value="${esc(a.target_section || 'All')}"><div class="annbtns"><button type="button" class="ghost" data-cancelann="1">Cancel</button><button type="button" data-saveann="${esc(a.id)}">Save changes</button></div></div>`;
  if (manage && annDel === a.id) return `<div class="card ann confirm"><b>Delete “${esc(a.title)}”?</b><p class="muted">This will remove it for everyone. It can’t be undone.</p><div class="annbtns"><button type="button" class="ghost" data-canceldel="1">Keep it</button><button type="button" class="dangerbtn" data-delann="${esc(a.id)}">Yes, delete</button></div></div>`;
  return `<div class="card ann"><div class="annhead"><div class="annmeta"><b>${esc(a.title)}</b><span class="muted">${esc(a.date)}${manage ? ` • ${esc(a.target_section || 'All')}` : ''}</span></div>${manage ? `<div class="annact"><button type="button" class="iconbtn" data-editann="${esc(a.id)}" aria-label="Edit announcement" title="Edit">✎</button><button type="button" class="iconbtn del" data-askdel="${esc(a.id)}" aria-label="Delete announcement" title="Delete">🗑</button></div>` : ''}</div><p class="anntxt">${esc(a.content)}</p></div>`;
}).join('') || '<div class="card muted">None yet.</div>');

// ---- admin dashboard helpers ----
const IC = { out: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>', home: '<path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>', people: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.5-3.5 3-5.5 6.5-5.5s6 2 6.5 5.5M16 4.5a3.5 3.5 0 0 1 0 7M18.5 14.8c1.6.7 2.7 2.4 3 5.2"/>', book: '<path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H20v17H6.5A2.5 2.5 0 0 0 4 21.5zM4 21.5V4.5M8 7h8"/>', ticket: '<path d="M3 9a2 2 0 0 0 0 6v3h18v-3a2 2 0 0 1 0-6V6H3zM13 6v12"/>', user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c.7-4 3.7-6 8-6s7.3 2 8 6"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', cap: '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c0 1.5 3 3 6 3s6-1.5 6-3v-5"/>', mega: '<path d="M3 11v3a1 1 0 0 0 1 1h3l8 4V6L7 10H4a1 1 0 0 0-1 1zM19 8a5 5 0 0 1 0 8"/>', pend: '<path d="M12 8v4l2 2"/><circle cx="12" cy="12" r="9"/>', grades: '<path d="M9 11l3 3 8-8M4 5h9M4 9h3M4 13h2"/><rect x="3" y="3" width="18" height="18" rx="3"/>', calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>', teach: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>' };
const ico = (k, n = 20) => `<svg class="ic" viewBox="0 0 24 24" width="${n}" height="${n}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[k]}</svg>`;
const PAL = ['#0a5f30', '#f5d90a', '#6fb78a', '#b8c4bc'];
const tally = (arr, f) => arr.reduce((m, x) => { const k = f(x) || 'Unspecified'; m[k] = (m[k] || 0) + 1; return m; }, {});
const ago = (ts) => { if (!ts) return ''; const m = Math.round((Date.now() - ts) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' hr ago' : m < 10080 ? Math.round(m / 1440) + ' d ago' : new Date(ts).toLocaleDateString('en', { month: 'short', day: 'numeric' }); };
const donut = (o) => {
  const e = Object.entries(o), n = e.reduce((a, [, v]) => a + v, 0), R = 40, C = 2 * Math.PI * R; let off = 0;
  const seg = e.map(([, v], i) => { const l = v / (n || 1) * C, c = `<circle r="${R}" cx="60" cy="60" fill="none" stroke="${PAL[i % 4]}" stroke-width="16" stroke-dasharray="${l} ${C - l}" stroke-dashoffset="${-off}" transform="rotate(-90 60 60)"/>`; off += l; return c; }).join('');
  return `<div class="donut"><svg viewBox="0 0 120 120" role="img" aria-label="Students per program"><circle r="${R}" cx="60" cy="60" fill="none" stroke="#eef1ef" stroke-width="16"/>${seg}<text x="60" y="60" text-anchor="middle" class="dn">${n}</text><text x="60" y="74" text-anchor="middle" class="dl">students</text></svg><ul class="leg">${e.map(([k, v], i) => `<li><i style="background:${PAL[i % 4]}"></i>${esc(k)}<b>${v}</b></li>`).join('') || '<li class="muted">No data yet.</li>'}</ul></div>`;
};
const vbars = (o) => { const mx = Math.max(1, ...Object.values(o)); return `<div class="vbars">${Object.entries(o).map(([k, v]) => `<div class="vb"><div class="vt"><i data-v="${v}" style="height:${Math.max(3, v / mx * 100)}%"></i></div><span>${esc(k.replace(' Year', ''))}</span></div>`).join('')}</div>`; };
const annHead = () => `<div class="sh"><h3>Announcements</h3>${annOpen ? '' : '<button type="button" class="sbtn" id="newann">+ New announcement</button>'}</div>${annOpen ? `<div class="card ann editing"><label class="flab" for="at">Title</label><input id="at" placeholder="Title"><label class="flab" for="ac">Message</label><textarea id="ac" rows="3" placeholder="Message"></textarea><label class="flab" for="as">Section <span class="muted">(or All)</span></label><input id="as" value="All"><div class="annbtns"><button type="button" class="ghost" id="newann">Cancel</button><button type="button" id="post">Post</button></div></div>` : ''}`;
const skpi = (ic, l, v, sub, a = '') => `<button type="button" class="kpi" ${a}><span class="kic">${ico(ic, 22)}</span><span class="kv"><small>${l}</small><b>${v}</b><em>${sub}</em></span></button>`;
const welcome = (sub) => `<div class="dh hs"><h2>Welcome back, ${esc((me.name || '').split(' ')[0])}</h2><p>${esc(sub)}</p></div>`;
function adminHome() {
  const st = D.students, tc = D.instructors, pd = D.pending, first = (me.name || 'Admin').split(' ')[0];
  const kpi = (ic, l, v, sub, a) => `<button type="button" class="kpi" ${a}><span class="kic">${ico(ic, 22)}</span><span class="kv"><small>${l}</small><b>${v}</b><em>${sub}</em></span></button>`;
  const req = (p) => `<div class="req"><div class="rav">${esc((p.name || '?')[0].toUpperCase())}</div><div class="rbody"><b>${esc(p.name)}</b><small>${esc(p.gmail)}</small><small>${p.role === 'student' ? [p.student_no, p.program, p.year, p.section].map(esc).join(' • ') : esc(p.dept) + ' • Office: ' + esc(p.office || '—')}</small><small>Requested ${esc(p.date_requested || '')}</small></div><div class="ract"><button type="button" class="sbtn" data-ap="${esc(p.id)}">Approve</button><button type="button" class="sbtn no" data-rj="${esc(p.id)}">Reject</button></div></div>`;
  const grp = (title, role) => { const l = pd.filter((p) => (role === 'student') === (p.role === 'student')); return `<section class="panel"><div class="ph"><h3>${title}</h3><span class="cnt">${l.length}</span></div>${l.map(req).join('') || '<p class="empty">No pending requests.</p>'}</section>`; };
  return `<div class="dh"><h2>Welcome back, ${esc(first)}</h2><p>${new Date().toLocaleDateString('en', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</p></div>
  <div class="idtop">${idCard()}</div><div class="kpis">${kpi('cap', 'Total Students', st.length, st.filter(isActive).length + ' active', 'data-t="people" data-av="students"')}${kpi('teach', 'Total Teachers', tc.length, tc.filter(isActive).length + ' active', 'data-t="people" data-av="teachers"')}${kpi('book', 'Total Subjects', D.classes.length, 'sections offered', 'data-t="classes"')}${kpi('pend', 'Pending Requests', pd.length, pd.length ? 'needs your review' : 'all caught up', 'data-scroll="pend"')}</div>
  <div class="reqs" id="pend">${grp('Student requests', 'student')}${grp('Teacher requests', 'instructor')}</div>
  ${schedPanel()}
  ${annList(D.announcements, true)}`;
}

// ---- views ----
const V = {};
const idCard = () => {
  if (me.role === 'admin') return `<div class="card idcard"><div class="idhead"><div class="avatar sm ph">${esc((me.name || '?')[0].toUpperCase())}</div><div><h3>${esc(me.name)}</h3><span class="rolepill">Admin</span></div></div><div class="idinfo"><div><small>Username</small><span>${esc(me.username || '—')}</span></div><div><small>Role</small><span>Administrator</span></div></div></div>`;
  const s = me.role === 'student', u = s ? meStudent() : D.instructors.find((i) => i.id === me.id);
  const pic = D.myphoto ? `<img class="avatar sm" src="${esc(D.myphoto)}" alt="Profile picture">` : `<div class="avatar sm ph">${esc((me.name || '?')[0].toUpperCase())}</div>`;
  const it = (a, b) => `<div><small>${a}</small><span>${esc(b || '—')}</span></div>`;
  const info = s ? it('Student ID', u?.student_no) + it('Program', u?.program) + it('Year level', u?.year) + it('Section', u?.section) : it('Department', u?.dept);
  return `<div class="card idcard"><div class="idhead">${pic}<div><h3>${esc(u?.name || me.name)}</h3><span class="rolepill">${s ? 'Student' : 'Teacher'}</span></div></div><div class="idinfo">${info}</div></div>`;
};
V.home = () => {
  const cl = myClasses(), today = cl.filter((c) => days(c.schedule).includes(new Date().getDay())).length;
  if (me.role === 'student') {
    const rows = D.enrollments.filter((e) => e.student_id === me.id && e.published);
    const units = rows.reduce((s, e) => s + (cls(e.class_id)?.units || 0), 0);
    const gwa = units ? rows.reduce((s, e) => s + classGrade(e) * (cls(e.class_id)?.units || 0), 0) / units : null;
    const ok = rows.filter((e) => passed(classGrade(e))).length;
    const sd = meStudent();
    return `${welcome([sd?.program, sd?.year, sd?.section].filter(Boolean).join(' • ') || 'Academic dashboard')}<div class="idtop">${idCard()}</div><div class="kpis">${skpi('cap', 'GWA', gwa ? f2(gwa) : '—', '3.00 or better passes', 'data-t="grades"')}${skpi('book', 'Total Subjects', cl.length, units + ' graded units', 'data-t="classes"')}${skpi('grades', 'Passed Subjects', ok, rows.length - ok + ' failed', 'data-t="grades"')}${skpi('clock', 'Classes Today', today, 'see schedule', 'data-t="calendar"')}</div><div class="cols"><div>${upcoming(cl)}</div><div><div class="idside">${idCard()}</div>${annList(myAnns())}</div></div>`;
  }
  if (me.role === 'instructor') {
    const en = D.enrollments.filter((e) => cl.some((c) => c.id === e.class_id));
    const tp = D.instructors.find((i) => i.id === me.id);
    return `${welcome(tp?.dept || 'Teacher dashboard')}<div class="idtop">${idCard()}</div><div class="kpis tri">${skpi('book', 'My Classes', cl.length, 'sections', 'data-t="classes"')}${skpi('clock', 'Classes Today', today, 'teaching', 'data-t="calendar"')}${skpi('grades', 'Grades Published', en.filter((e) => e.published).length + '/' + en.length, 'all classes', 'data-t="grades"')}</div><div class="cols"><div>${upcoming(cl)}</div><div><div class="idside">${idCard()}</div>${annList(D.announcements)}</div></div>`;
  }
  return adminHome();
};

V.profile = () => {
  const row = (a, b) => `<div><span>${a}</span><span>${esc(b || '—')}</span></div>`;
  if (me.role === 'admin') return `<h2>Profile</h2><div class="card pcard"><div class="avatar ph">${esc((me.name || '?')[0].toUpperCase())}</div><h3>${esc(me.name)}</h3><div class="info">${row('Role', 'Administrator')}${row('Username', me.username)}</div></div>`;
  const s = me.role === 'student', u = s ? meStudent() : D.instructors.find((i) => i.id === me.id);
  const pic = D.myphoto ? `<img class="avatar" src="${esc(D.myphoto)}" alt="Profile picture">` : `<div class="avatar ph">${esc((me.name || '?')[0].toUpperCase())}</div>`;
  const info = s ? row('Name', u?.name || me.name) + row('Student ID', u?.student_no) + row('Program / Course', u?.program) + row('Year level', u?.year) + row('Section', u?.section)
    : row('Name', u?.name || me.name) + row('Department', u?.dept) + row('Email', u?.email) + row('Office hours', u?.office);
  return `<h2>Profile</h2><div class="card pcard">${pic}<button id="pickphoto">${D.myphoto ? 'Change photo' : 'Add photo'}</button>
  <input id="photo" class="vh" type="file" accept="image/*" tabindex="-1">
  <h3>${esc(u?.name || me.name)}</h3><div class="info">${info}</div>
  <p class="muted">Tip: use a JPG or PNG picture. Only your profile picture can be changed. To update any other detail, please contact the admin.</p></div><div class="card" id="cpbox"><h3>Change password</h3><p class="muted">Enter your current password, then choose a strong new one (8+ characters with upper and lower case, a number and a symbol).</p><input id="cpcur" type="password" placeholder="Current password" autocomplete="current-password"><input id="cpnew" type="password" placeholder="New password" autocomplete="new-password"><input id="cpnew2" type="password" placeholder="Confirm new password" autocomplete="new-password"><button type="button" class="linkbtn" id="pwshow">Show passwords</button><p id="cpmsg" class="err" role="alert"></p><button type="button" id="cpgo" style="width:100%">Update password</button></div>`;
};

let hasActive = true;
const AF = { view: 'students', batch: 'all', prog: 'all', year: 'all', sec: 'all', status: 'all', dept: 'all', q: '', open: null };
const isActive = (u) => u.active !== false;
const STUNO = /^\d{2}-\d{5}$/; // student number: 2-digit year, dash, 5 digits (24-53636)
const batchOf = (st) => { const n = String(st.student_no || '').trim(), m = /^(\d{2})-\d{5}$/.exec(n); return m ? '20' + m[1] : (/(?:^|\D)((?:19|20)\d{2})(?!\d)/.exec(n) || [])[1] || 'Unknown'; }; // 24-53636 -> batch 2024
const uniq = (a) => [...new Set(a.filter(Boolean))].sort();
const opts = (vals, cur, all) => `<option value="all">${all}</option>` + vals.map((v) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(v)}</option>`).join('');
const chipBtn = (label, n, on, attr, val) => `<button type="button" class="chip ${on ? 'on' : ''}" ${attr}="${esc(val)}">${label} <small>${n}</small></button>`;
const pill = (u) => (hasActive ? `<span class="spill ${isActive(u) ? 'on' : 'off'}">${isActive(u) ? 'Active' : 'Inactive'}</span>` : '');
const lifecycle = (u, kind) => !hasActive ? '' : isActive(u)
  ? `<button class="alt" data-setactive="0" data-kind="${kind}" data-uid="${esc(u.id)}">Mark inactive</button><p class="muted">Only inactive accounts can be deleted.</p>`
  : `<button class="alt" data-setactive="1" data-kind="${kind}" data-uid="${esc(u.id)}">Mark active</button><button class="danger" data-del="${kind}" data-uid="${esc(u.id)}">Delete account</button>`;
const clsLabel = (c) => `${esc(c.code)} — ${esc(c.title)} (${esc(c.section)})`;

function studentPanel(st) {
  const en = D.enrollments.filter((e) => e.student_id === st.id).map((e) => cls(e.class_id)).filter(Boolean), have = new Set(en.map((c) => c.id));
  const avail = D.classes.filter((c) => !have.has(c.id));
  return `<div class="panel">
    <b>Details</b><input class="e-name" value="${esc(st.name)}" placeholder="Full name"><input class="e-prog" value="${esc(st.program)}" placeholder="Program">
    <select class="e-year">${YEARS.map((y) => `<option ${y === st.year ? 'selected' : ''}>${y}</option>`).join('')}</select><input class="e-sec" value="${esc(st.section)}" placeholder="Section">
    <button data-savestu="${esc(st.id)}">Save changes</button>
    <b>Subjects (${en.length})</b>
    ${en.map((c) => `<div class="srow"><span>${clsLabel(c)}</span><button class="alt" data-unenroll="${esc(st.id)}" data-cid="${esc(c.id)}">Remove</button></div>`).join('') || '<p class="muted">No subjects yet.</p>'}
    ${avail.length ? `<p class="muted">Irregular student? Pick any subject, even from another year level or section.</p><select class="e-fy"><option value="all">All year levels</option>${YEARS.map((y) => `<option value="${y}">${y}</option>`).join('')}</select><input class="e-fq" placeholder="Search subject, code or section…"><select class="e-add">${avail.map((c) => `<option value="${esc(c.id)}">${clsLabel(c)}${c.schedule ? ' • ' + esc(c.schedule) : ''}</option>`).join('')}</select><button data-enroll="${esc(st.id)}">Add subject</button>` : '<p class="muted">This student already has every subject.</p>'}
    <b>Account</b>${lifecycle(st, 'student') || '<p class="muted">Status tracking is not set up yet (see the note above).</p>'}</div>`;
}
function teacherPanel(t) {
  const mine = D.classes.filter((c) => c.instructor_id === t.id), other = D.classes.filter((c) => c.instructor_id !== t.id);
  const who = (c) => (c.instructor_id ? 'now: ' + (D.instructors.find((i) => i.id === c.instructor_id)?.name || 'another teacher') : 'unassigned');
  return `<div class="panel">
    <b>Details</b><input class="e-name" value="${esc(t.name)}" placeholder="Full name"><input class="e-dept" value="${esc(t.dept)}" placeholder="Department"><input class="e-office" value="${esc(t.office)}" placeholder="Office hours">
    <button data-savetea="${esc(t.id)}">Save changes</button>
    <b>Assigned subjects (${mine.length})</b>
    ${mine.map((c) => `<div class="srow"><span>${clsLabel(c)}</span><button class="alt" data-unassign="${esc(t.id)}" data-cid="${esc(c.id)}">Unassign</button></div>`).join('') || '<p class="muted">No subjects assigned.</p>'}
    ${other.length ? `<select class="e-asg">${other.map((c) => `<option value="${esc(c.id)}">${clsLabel(c)} • ${esc(who(c))}</option>`).join('')}</select><button data-assign="${esc(t.id)}">Assign subject</button>` : ''}
    <b>Account</b>${lifecycle(t, 'teacher') || '<p class="muted">Status tracking is not set up yet (see the note above).</p>'}</div>`;
}
function peopleStudents() {
  const S = D.students, base = S.filter((x) => (AF.batch === 'all' || batchOf(x) === AF.batch) && (AF.prog === 'all' || x.program === AF.prog));
  const counts = { all: base.length }; YEARS.forEach((y) => (counts[y] = base.filter((x) => x.year === y).length));
  const secs = uniq(base.filter((x) => AF.year === 'all' || x.year === AF.year).map((x) => x.section)); if (AF.sec !== 'all' && !secs.includes(AF.sec)) AF.sec = 'all';
  const k = AF.q.trim().toLowerCase();
  const rows = base.filter((x) => (AF.year === 'all' || x.year === AF.year) && (AF.sec === 'all' || x.section === AF.sec) && (AF.status === 'all' || (AF.status === 'active') === isActive(x)) && (!k || [x.name, x.student_no].some((v) => String(v ?? '').toLowerCase().includes(k))))
    .sort((a, b) => batchOf(b).localeCompare(batchOf(a)) || YEARS.indexOf(a.year) - YEARS.indexOf(b.year) || String(a.section).localeCompare(String(b.section)) || String(a.name).localeCompare(String(b.name)));
  const groups = {}; rows.forEach((x) => (groups[batchOf(x)] = groups[batchOf(x)] || []).push(x));
  const sel = (id, label, html) => `<div><div class="flabel">${label}</div><select data-af="${id}">${html}</select></div>`;
  return `<div class="flabel">Year level</div><div class="chips">${['all', ...YEARS].map((y) => chipBtn(y === 'all' ? 'All' : y, counts[y], AF.year === y, 'data-ay', y)).join('')}</div>
  <div class="filters">${sel('batch', 'Batch (year enrolled)', opts(uniq(S.map(batchOf)).reverse(), AF.batch, 'All batches'))}${sel('prog', 'Program', opts(uniq(S.map((x) => x.program)), AF.prog, 'All programs'))}${sel('sec', 'Section', opts(secs, AF.sec, 'All sections'))}${hasActive ? sel('status', 'Status', `<option value="all">All</option><option value="active" ${AF.status === 'active' ? 'selected' : ''}>Active</option><option value="inactive" ${AF.status === 'inactive' ? 'selected' : ''}>Inactive</option>`) : ''}</div>
  <input id="aq" placeholder="Find a student by name or ID…" value="${esc(AF.q)}">
  <p class="muted">Showing ${rows.length} of ${S.length} students</p>
  ${Object.keys(groups).sort().reverse().map((b) => `<h3>Batch ${esc(b)} <span class="hn">(${groups[b].length})</span></h3><div class="card">${groups[b].map((x) => `<div class="prow"><div class="pmain"><b>${esc(x.name)}</b> ${pill(x)}<br><span class="muted">${esc(x.student_no)} • ${esc(x.program)} • ${esc(x.year)} • ${esc(x.section)}</span></div><button class="alt" data-open="${esc(x.id)}">${AF.open === x.id ? 'Close' : 'Manage'}</button></div>${AF.open === x.id ? studentPanel(x) : ''}`).join('')}</div>`).join('') || '<div class="card muted">No students match these filters.</div>'}`;
}
function peopleTeachers() {
  const T = D.instructors, k = AF.q.trim().toLowerCase();
  const rows = T.filter((x) => (AF.dept === 'all' || x.dept === AF.dept) && (AF.status === 'all' || (AF.status === 'active') === isActive(x)) && (!k || [x.name, x.email].some((v) => String(v ?? '').toLowerCase().includes(k)))).sort((a, b) => String(a.name).localeCompare(String(b.name)));
  return `<div class="filters"><div><div class="flabel">Department</div><select data-af="dept">${opts(uniq(T.map((x) => x.dept)), AF.dept, 'All departments')}</select></div>${hasActive ? `<div><div class="flabel">Status</div><select data-af="status"><option value="all">All</option><option value="active" ${AF.status === 'active' ? 'selected' : ''}>Active</option><option value="inactive" ${AF.status === 'inactive' ? 'selected' : ''}>Inactive</option></select></div>` : ''}</div>
  <input id="aq" placeholder="Find a teacher by name or email…" value="${esc(AF.q)}">
  <p class="muted">Showing ${rows.length} of ${T.length} teachers</p>
  <div class="card">${rows.map((x) => `<div class="prow"><div class="pmain"><b>${esc(x.name)}</b> ${pill(x)}<br><span class="muted">${esc(x.dept)} • ${esc(x.email || '')} • ${D.classes.filter((c) => c.instructor_id === x.id).length} subject(s)</span></div><button class="alt" data-open="${esc(x.id)}">${AF.open === x.id ? 'Close' : 'Manage'}</button></div>${AF.open === x.id ? teacherPanel(x) : ''}`).join('') || '<p class="muted">No teachers match these filters.</p>'}</div>`;
}
V.people = () => {
  const st = AF.view === 'students';
  const setup = hasActive ? '' : `<div class="card"><b>One-time setup needed</b><p class="muted">To track active / inactive accounts, run this in the Supabase SQL editor, then reload the page:</p><pre>alter table students add column if not exists active boolean not null default true;
alter table instructors add column if not exists active boolean not null default true;</pre></div>`;
  return `<h2>Accounts</h2><div class="chips">${chipBtn('Students', D.students.length, st, 'data-av', 'students')}${chipBtn('Teachers', D.instructors.length, !st, 'data-av', 'teachers')}</div>${setup}${st ? peopleStudents() : peopleTeachers()}`;
};
// refill the "Add subject" dropdown of a student panel using its year-level filter + search box
function addOptions(p) {
  const btn = p.querySelector('[data-enroll]'); if (!btn) return;
  const have = new Set(D.enrollments.filter((e) => e.student_id === btn.dataset.enroll).map((e) => e.class_id));
  const y = p.querySelector('.e-fy').value, k = p.querySelector('.e-fq').value.trim().toLowerCase();
  const list = D.classes.filter((c) => !have.has(c.id) && (y === 'all' || yrOf(c) === y) && (!k || [c.code, c.title, c.section, c.schedule].some((v) => String(v ?? '').toLowerCase().includes(k))));
  p.querySelector('.e-add').innerHTML = list.map((c) => `<option value="${esc(c.id)}">${clsLabel(c)}${c.schedule ? ' • ' + esc(c.schedule) : ''}</option>`).join('') || '<option value="">No matching subjects</option>';
}
async function adminAction(t) {
  const d = t.dataset, p = t.closest('.panel'), v = (c) => p.querySelector(c).value.trim(), done = async () => { await load(); render(); };
  const run = async (pr) => { const { error } = await pr; if (error) { alert(error.message); return false; } return true; };
  if (d.savestu) { if (!v('.e-name')) return alert('Name is required.'); if (await run(sb.from('students').update({ name: v('.e-name'), program: v('.e-prog'), year: p.querySelector('.e-year').value, section: v('.e-sec') }).eq('id', d.savestu))) await done(); }
  else if (d.savetea) { if (!v('.e-name')) return alert('Name is required.'); if (await run(sb.from('instructors').update({ name: v('.e-name'), dept: v('.e-dept'), office: v('.e-office') }).eq('id', d.savetea))) await done(); }
  else if (d.enroll) {
    const c = cls(p.querySelector('.e-add').value);
    if (!c) return alert('Choose a subject first.'); const stu0 = D.students.find((s) => s.id === d.enroll); if (stu0 && c.section !== 'All sections' && c.section !== stu0.section && !confirm(`${c.code} belongs to section ${c.section}, but this student is in ${stu0.section}. Add it as an irregular subject?`)) return; if (await run(sb.from('enrollments').insert({ student_id: d.enroll, class_id: c.id }))) { await notify('Subject added — ' + c.code, `${c.title} (${c.section}) was added to your subjects.`, 'reminder', { target_linked_id: d.enroll }); await done(); }
  } else if (d.unenroll) {
    const c = cls(d.cid); if (!confirm(`Remove ${c?.code || 'this subject'} from this student? Their grades for it will be deleted.`)) return;
    if (await run(sb.from('enrollments').delete().eq('student_id', d.unenroll).eq('class_id', d.cid))) await done();
  } else if (d.assign) {
    const c = cls(p.querySelector('.e-asg').value);
    if (await run(sb.from('classes').update({ instructor_id: d.assign }).eq('id', c.id))) { await notify('Subject assigned — ' + c.code, `You have been assigned to teach ${c.title} (${c.section}).`, 'reminder', { target_linked_id: d.assign }); await done(); }
  } else if (d.unassign) { if (await run(sb.from('classes').update({ instructor_id: null }).eq('id', d.cid))) await done(); }
  else if (d.setactive) {
    const on = d.setactive === '1'; if (!on && !confirm('Mark this account as inactive?')) return;
    if (await run(sb.from(d.kind === 'student' ? 'students' : 'instructors').update({ active: on }).eq('id', d.uid))) await done();
  } else if (d.del) {
    const st = d.del === 'student', u = (st ? D.students : D.instructors).find((x) => x.id === d.uid);
    if (!u || isActive(u)) return alert('Only inactive accounts can be deleted.');
    if (!confirm(`Permanently delete ${u.name}? This cannot be undone.`)) return;
    const ok = st ? await run(sb.from('enrollments').delete().eq('student_id', u.id)) : await run(sb.from('classes').update({ instructor_id: null }).eq('instructor_id', u.id));
    if (ok && await run(sb.from(st ? 'students' : 'instructors').delete().eq('id', u.id))) { AF.open = null; await done(); }
  }
}

V.numbers = () => `<h2>Official Student Numbers</h2>
  <p class="muted">Only students whose number is on this list can request an account. Add the numbers of students who are enrolled at CDM.</p>
  <div class="card"><input id="nno" placeholder="Student number (e.g. 24-53636)" autocapitalize="characters"><button id="addno">Add number</button>
  <p class="muted">Add many at once (one per line, or separated by commas):</p><textarea id="bulk" rows="4" placeholder="24-53637&#10;25-10234"></textarea><button class="alt" id="addbulk">Add all</button></div>
  <h3>Allowed numbers (${D.official.length})</h3>
  <div class="card"><table><tr><th>Student number</th><th></th></tr>${D.official.map((o) => `<tr><td>${esc(o.student_no)}</td><td><button class="alt" data-delno="${esc(o.student_no)}">Remove</button></td></tr>`).join('') || '<tr><td colspan="2" class="muted">No numbers yet. Nobody can register as a student until you add some.</td></tr>'}</table></div>`;

const YEARS = ['1st Year', '2nd Year', '3rd Year', '4th Year'];
// year level a class belongs to: explicit year_level column if it exists, else the number in its section (BSCS-2A -> 2nd Year)
const yrOf = (c, fb) => { const v = c?.year_level || c?.year; if (YEARS.includes(v)) return v; const m = /(\d)[A-Za-z]*$/.exec(String(c?.section || '')); return (m && YEARS[m[1] - 1]) || fb || ''; };
const yearChips = (counts) => `<div class="chips">${['all', ...YEARS].map((y) => `<button type="button" class="chip ${gYear === y ? 'on' : ''}" data-gy="${y}">${y === 'all' ? 'All' : y} <small>${counts[y] || 0}</small></button>`).join('')}</div>`;
V.grades = () => {
  if (me.role === 'student') {
    const mine = meStudent();
    const all = D.enrollments.filter((e) => e.student_id === me.id && e.published).map((e) => ({ e, c: cls(e.class_id), y: yrOf(cls(e.class_id), mine?.year) }));
    const counts = { all: all.length }; YEARS.forEach((y) => (counts[y] = all.filter((r) => r.y === y).length));
    const rows = all.filter((r) => gYear === 'all' || r.y === gYear).sort((a, b) => YEARS.indexOf(a.y) - YEARS.indexOf(b.y));
    const units = rows.reduce((t, r) => t + (r.c?.units || 0), 0), gwa = units ? rows.reduce((t, r) => t + classGrade(r.e) * (r.c?.units || 0), 0) / units : null;
    let last = null;
    const body = rows.map(({ e, c, y }) => { const g = classGrade(e), head = gYear === 'all' && y !== last ? `<tr class="grp"><td colspan="5">${esc(y || 'Other')}</td></tr>` : ''; last = y;
      return head + `<tr><td>${esc(c?.code)}</td><td>${f2(e.midterm_score)}</td><td>${f2(e.final_score)}</td><td><b>${f2(g)}</b></td><td class="${passed(g) ? 'pass' : 'fail'}">${passed(g) ? 'Passed' : 'Failed'}</td></tr>`; }).join('');
    return `<h2>My Grades</h2>${yearChips(counts)}<div class="card"><table><tr><th>Subject</th><th>Midterm</th><th>Final</th><th>Grade</th><th>Remark</th></tr>${body || `<tr><td colspan="5" class="muted">No published grades${gYear === 'all' ? '' : ' for ' + gYear} yet.</td></tr>`}</table></div>${gwa ? `<p class="muted">${gYear === 'all' ? 'Overall' : gYear} GWA: <b>${f2(gwa)}</b> • 3.00 or higher to pass</p>` : ''}`;
  }
  const cl = myClasses(); if (!cl.length) return '<h2>Grades</h2><div class="card muted">No classes.</div>';
  const stu = (id) => D.students.find((x) => x.id === id), rosterOf = (c) => D.enrollments.filter((e) => e.class_id === c.id);
  // year-level chips: number of different students the teacher has in each year level
  const counts = { all: 0 }; YEARS.forEach((y) => (counts[y] = 0));
  const seen = new Set(); cl.forEach((c) => rosterOf(c).forEach((e) => { if (seen.has(e.student_id)) return; seen.add(e.student_id); counts.all++; const y = stu(e.student_id)?.year; if (counts[y] !== undefined) counts[y]++; }));
  const secs = [...new Set(cl.flatMap((c) => rosterOf(c).map((e) => stu(e.student_id)).filter((x) => x && (gYear === 'all' || x.year === gYear)).map((x) => x.section)).filter(Boolean))].sort();
  if (gSec !== 'all' && !secs.includes(gSec)) gSec = 'all';
  const okStu = (x) => (x ? (gYear === 'all' || x.year === gYear) && (gSec === 'all' || x.section === gSec) : gYear === 'all' && gSec === 'all');
  const fc = cl.filter((c) => { const r = rosterOf(c); return r.length ? r.some((e) => okStu(stu(e.student_id))) : (gYear === 'all' || yrOf(c) === gYear) && (gSec === 'all' || c.section === gSec); });
  const c = fc.find((x) => x.id === selClass) || fc[0]; if (c) selClass = c.id;
  const k = gq.trim().toLowerCase();
  const rows = c ? rosterOf(c).map((e) => ({ e, s: stu(e.student_id) })).filter(({ s: x }) => okStu(x) && (!k || [x?.name, x?.student_no].some((v) => String(v ?? '').toLowerCase().includes(k))))
    .sort((a, b) => YEARS.indexOf(a.s?.year) - YEARS.indexOf(b.s?.year) || String(a.s?.section).localeCompare(String(b.s?.section)) || String(a.s?.name).localeCompare(String(b.s?.name))) : [];
  const gkey = (x) => `${x?.year || 'No year'} • ${x?.section || 'No section'}`, gsize = {}; rows.forEach(({ s: x }) => (gsize[gkey(x)] = (gsize[gkey(x)] || 0) + 1));
  let last = null;
  const body = rows.map(({ e, s: x }) => { const key = gkey(x), head = key !== last ? `<tr class="grp"><td colspan="5">${esc(key)} <span class="muted">(${gsize[key]})</span></td></tr>` : ''; last = key;
    return head + `<tr data-s="${esc(e.student_id)}"><td>${esc(x?.name)}${e.published ? ' ✅' : ''}<br><span class="muted">${esc(x?.student_no || '')}</span></td><td><input class="m" type="number" step="0.25" min="1" max="5" value="${f2(e.midterm_score)}"></td><td><input class="f" type="number" step="0.25" min="1" max="5" value="${f2(e.final_score)}"></td><td class="g"><b>${f2(classGrade(e))}</b></td><td><button data-pub="1">Publish</button> <button class="alt" data-pub="0">Draft</button></td></tr>`; }).join('');
  const pub = rows.filter(({ e }) => e.published), gs = pub.map(({ e }) => classGrade(e));
  const avg = gs.length ? f2(gs.reduce((a, b) => a + b, 0) / gs.length) : '—';
  return `<h2>Enter Grades</h2>
  <div class="flabel">Year level</div>${yearChips(counts)}
  <div class="filters"><div><div class="flabel">Section</div><select id="gsec"><option value="all">All sections</option>${secs.map((x) => `<option value="${esc(x)}" ${x === gSec ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></div>
  <div><div class="flabel">Subject</div><select id="pick">${fc.map((x) => `<option value="${esc(x.id)}" ${c && x.id === c.id ? 'selected' : ''}>${esc(x.code)} — ${esc(x.title)} (${esc(x.section)})</option>`).join('') || '<option>No subjects</option>'}</select></div></div>
  <input id="gq" placeholder="Find a student by name or ID…" value="${esc(gq)}">
  <p class="muted">Enter grade points (1.00–5.00). The class grade is calculated automatically as the average of Midterm and Final.</p>
  <div class="card"><table><tr><th>Student</th><th>Midterm</th><th>Final</th><th>Grade</th><th></th></tr>${body || '<tr><td colspan="5" class="muted">No students match these filters.</td></tr>'}</table></div>
  <h3>Class Summary${gYear === 'all' && gSec === 'all' && !k ? '' : ' (filtered)'}</h3><div class="grid">${stat('Class Average', avg, 'lower is better')}${stat('Published', pub.length + '/' + rows.length, 'grades released')}${stat('Passed / Failed', gs.filter(passed).length + ' / ' + gs.filter((g) => !passed(g)).length, 'by class grade')}${stat('Best / Lowest', gs.length ? f2(Math.min(...gs)) + ' / ' + f2(Math.max(...gs)) : '—', 'range')}</div>`;
};

// ---- admin: subjects per program / year level ----
const PROGRAMS = [['BS Information Technology', 'BSIT'], ['BS Computer Engineering', 'BSCpE']];
let CF = { prog: 'all', sem: 'all' };
let annOpen = false, annEdit = null, annDel = null, subOpen = false, subKeep = null;
const SEMS = ['1st Semester', '2nd Semester'];
const semOf = (c) => (c && SEMS.includes(c.semester) ? c.semester : SEMS[0]);
const progOf = (c) => { if (c?.program) return c.program; const m = /^([A-Za-z]+)/.exec(String(c?.section || '')); const h = m && PROGRAMS.find(([, a]) => a.toLowerCase() === m[1].toLowerCase()); return h ? h[0] : ''; };
const progAbbr = (n) => { const h = PROGRAMS.find(([x]) => x === n); return h ? h[1] : n || ''; };
const progList = () => [...new Set([...PROGRAMS.map(([n]) => n), ...D.students.map((x) => x.program).filter(Boolean)])];
V.classes = () => {
  const admin = me.role === 'admin', all = myClasses();
  const list = all.filter((c) => (!admin || CF.prog === 'all' || progOf(c) === CF.prog) && (CF.sem === 'all' || semOf(c) === CF.sem)).sort((a, b) => String(a.code).localeCompare(String(b.code)) || String(a.section).localeCompare(String(b.section)));
  const card = (c) => `<div class="card"><b>${esc(c.code)}</b> — ${esc(c.title)} <span class="muted">${c.units} units</span>${admin ? ` <span class="spill on">${esc(progAbbr(progOf(c)) || 'No program')} • ${esc(yrOf(c) || 'No year')}</span>` : ''}<br>${me.role !== 'student' && c.section && c.section !== 'All sections' ? '<b>' + esc(c.section) + '</b> • ' : ''}${esc(c.schedule)} • ${esc(c.room)}<br><span class="muted">Instructor: ${esc(D.instructors.find((i) => i.id === c.instructor_id)?.name || 'TBA')}</span>${admin ? `<br><button type="button" class="alt" data-delcls="${esc(c.id)}" style="margin-top:8px">Delete subject</button>` : ''}</div>`;
  const k = subKeep || {};
  const DAYS = [['M', 'Mon'], ['T', 'Tue'], ['W', 'Wed'], ['Th', 'Thu'], ['F', 'Fri'], ['Sat', 'Sat']];
  const form = !admin ? '' : !subOpen ? '<button type="button" class="newbtn" id="newsub">+ Add subject</button>' : `<div class="card" id="subform"><h3>Add a subject</h3><p class="muted">Each subject belongs to one program, year level and semester, so BSIT and BSCpE can have different subjects.</p>
    <label class="fl" for="sc">Subject code</label><input id="sc" placeholder="e.g. IT 101" value="${esc(k.code || '')}">
    <label class="fl" for="st">Subject title</label><input id="st" placeholder="e.g. Introduction to Computing" value="${esc(k.title || '')}">
    <label class="fl" for="su">Units</label><input id="su" type="number" min="1" max="9" value="${esc(k.units || 3)}">
    <label class="fl" for="sp">Program</label><select id="sp">${progList().map((n) => `<option value="${esc(n)}" ${n === k.prog ? 'selected' : ''}>${esc(progAbbr(n))} - ${esc(n)}</option>`).join('')}</select>
    <div class="two"><div><label class="fl" for="sy">Year level</label><select id="sy">${YEARS.map((y) => `<option ${y === k.year ? 'selected' : ''}>${y}</option>`).join('')}</select></div><div><label class="fl" for="ss">Semester</label><select id="ss">${SEMS.map((x) => `<option ${x === k.sem ? 'selected' : ''}>${x}</option>`).join('')}</select></div></div>
    <label class="fl" for="ssec">Section</label><input id="ssec" list="seclist" placeholder="e.g. BSIT-1A (empty = all sections)" autocomplete="off"><datalist id="seclist">${secOpts(k.prog || progList()[0], k.year || YEARS[0]).map((x) => `<option value="${esc(x)}">`).join('')}</datalist>
    <p class="muted">The section is only shown to teachers and admins, not to students. Every section can have its own days, time, room and teacher. After you add one, the subject details stay filled in so you can add the next section.</p>
    <span class="fl">Days</span><div class="dayrow" id="sdays">${DAYS.map(([k, l]) => `<label class="dchip"><input type="checkbox" value="${k}">${l}</label>`).join('')}</div>
    <div class="two"><div><label class="fl" for="s1">Start time</label><input id="s1" type="time"></div><div><label class="fl" for="s2">End time</label><input id="s2" type="time"></div></div>
    <label class="fl" for="sr">Room</label><input id="sr" placeholder="e.g. Room 301">
    <label class="fl" for="si">Teacher</label><select id="si"><option value="">Assign teacher later (TBA)</option>${D.instructors.map((i) => `<option value="${esc(i.id)}">${esc(i.name)}${i.dept ? ' - ' + esc(i.dept) : ''}</option>`).join('')}</select>
    <label style="display:flex;gap:8px;align-items:center;margin:14px 0;color:var(--text)"><input type="checkbox" id="sauto" checked style="width:20px;height:20px;margin:0"> Enroll the students of this section (all students of this program and year level if no section is entered)</label>
    <p id="smsg" class="err" role="alert"></p><div class="actrow"><button type="button" id="addsub">Add subject</button><button type="button" class="alt" id="newsub">Cancel</button></div></div>`;
  const chips = !admin ? '' : `<div class="chips">${['all', ...progList()].map((n) => `<button type="button" class="chip ${CF.prog === n ? 'on' : ''}" data-cf="${esc(n)}">${n === 'all' ? 'All programs' : esc(progAbbr(n))} <small>${n === 'all' ? all.length : all.filter((c) => progOf(c) === n).length}</small></button>`).join('')}</div>`;
  const semChips = `<div class="chips">${['all', ...SEMS].map((n) => `<button type="button" class="chip ${CF.sem === n ? 'on' : ''}" data-sf="${n}">${n === 'all' ? 'Both semesters' : n}</button>`).join('')}</div>`;
  const bySem = SEMS.filter((sm) => CF.sem === 'all' || sm === CF.sem).map((sm) => { const g = list.filter((c) => semOf(c) === sm); return (g.length || admin) ? `<h3>${sm} <span class="muted">(${g.length})</span></h3>${g.map(card).join('') || '<div class="card muted">No subjects in this semester yet.</div>'}` : ''; }).join('');
  return `<h2>${admin ? 'All Subjects' : 'My Subjects'}</h2>${semChips}${form}${chips}${schedHist()}${list.length || admin ? bySem : '<div class="card muted">No subjects yet.</div>'}`;
};
const secOpts = (prog, year) => [...new Set(D.students.filter((x) => x.program === prog && x.year === year).map((x) => x.section).filter(Boolean))].sort();
const pickSec = (v, prog, year) => !v ? 'All sections' : (secOpts(prog, year).find((x) => x.toLowerCase() === v.toLowerCase()) || v.toUpperCase());
document.addEventListener('change', (e) => { if (e.target.id === 'sp' || e.target.id === 'sy') { const dl = $('#seclist'); if (dl) dl.innerHTML = secOpts($('#sp').value, $('#sy').value).map((x) => `<option value="${esc(x)}">`).join(''); } });
async function addSubject() {
  const say = (t, ok) => { const m = $('#smsg'); m.className = ok ? 'pass' : 'err'; m.textContent = t; };
  const g = (id) => $('#' + id).value.trim();
  const code = g('sc').toUpperCase(), title = g('st'), units = +g('su'), prog = g('sp'), year = g('sy'), sem = g('ss') || SEMS[0], section = pickSec(g('ssec'), prog, year), room = g('sr'), ins = g('si'), auto = $('#sauto').checked; let schedule = '';
  {
    const picked = [...document.querySelectorAll('#sdays input:checked')].map((x) => x.value), t1 = g('s1'), t2 = g('s2');
    if (picked.length || t1 || t2) {
      if (!picked.length || !t1 || !t2) return say('Choose the days and both start and end times, or leave all of them empty.');
      if (picked.includes('Sat') && picked.length > 1) return say('Saturday classes must be added on their own.');
      if (t2 <= t1) return say('End time must be after the start time.');
      const ck = (v) => { const [h, m] = v.split(':').map(Number); return [`${h % 12 || 12}:${String(m).padStart(2, '0')}`, h < 12 ? 'AM' : 'PM']; };
      const [a, am] = ck(t1), [b, bm] = ck(t2);
      schedule = picked.join('') + ' ' + (am === bm ? `${a}-${b} ${bm}` : `${a} ${am}-${b} ${bm}`);
    }
  }
  if (!sb) return say('Could not load Supabase. Check your internet connection.');
  if (!code || !title) return say('Enter the subject code and title.');
  if (!(units >= 1 && units <= 9)) return say('Units must be between 1 and 9.');
  const same = D.classes.filter((c) => String(c.code).toLowerCase() === code.toLowerCase() && progOf(c) === prog && yrOf(c) === year);
  if (same.some((c) => String(c.section).toLowerCase() === section.toLowerCase())) return say(`${code} already has a schedule for ${section} in ${progAbbr(prog)} ${year}.`);
  if (same.some((c) => c.section === 'All sections')) return say(`${code} already exists for all sections of ${progAbbr(prog)} ${year}. Delete that entry first, then add each section separately.`);
  if (same.length && section === 'All sections') return say(`${code} already has specific sections in ${progAbbr(prog)} ${year}. Enter a section name for this schedule.`);
  const btn = $('#addsub'); btn.disabled = true; btn.textContent = 'Adding…';
  try {
    const row = { code, title, units, section, schedule, room, instructor_id: ins || null, program: prog, year_level: year, semester: sem };
    let res = await sb.from('classes').insert(row).select().single();
    if (res.error && /null value|"id"/i.test(res.error.message) && !/program|year_level/.test(res.error.message)) res = await sb.from('classes').insert({ id: 'c' + Date.now(), ...row }).select().single();
    if (res.error && /semester/.test(res.error.message)) return say('The classes table needs a semester column. Run the SQL in add_semester.sql in the Supabase SQL Editor, then try again.');
    if (res.error) return say(/program|year_level/.test(res.error.message) ? 'The classes table is missing columns (program, year_level, semester). Run the SQL in add_semester.sql in the Supabase SQL Editor, then try again.' : res.error.message);
    const c = res.data; let n = 0; const where = `${progAbbr(prog)} ${year}${section !== 'All sections' ? ' ' + section : ''}`;
    if (auto) {
      const sts = D.students.filter((x) => x.program === prog && x.year === year && (section === 'All sections' || String(x.section || '').toLowerCase() === section.toLowerCase()));
      if (sts.length) {
        const { error } = await sb.from('enrollments').insert(sts.map((x) => ({ student_id: x.id, class_id: c.id })));
        if (error) say('Subject added, but enrolling students failed: ' + error.message); else { n = sts.length; for (const x of sts) await notify('Subject added — ' + code, `${title} (${where}) was added to your subjects.`, 'reminder', { target_linked_id: x.id }); }
      }
    }
    if (ins) await notify('Subject assigned — ' + code, `You have been assigned to teach ${title} (${where}).`, 'reminder', { target_linked_id: ins });
    subKeep = { code, title, units, prog, year, sem };
    await load(); render();
    say(`${code} added to ${where}, ${sem}${n ? ' and ' + n + ' student' + (n > 1 ? 's' : '') + ' enrolled' : ''}. Add another section below, or press Cancel when you are done.`, true);
  } catch (e) { say('Could not add subject: ' + (e.message || e)); }
  finally { const b = $('#addsub'); if (b) { b.disabled = false; b.textContent = 'Add subject'; } }
}
// ---- schedule change requests (teacher asks, admin decides) ----
const SDAYS = [['M', 'Mon'], ['T', 'Tue'], ['W', 'Wed'], ['Th', 'Thu'], ['F', 'Fri'], ['Sat', 'Sat']];
const SKEY = { 1: 'M', 2: 'T', 3: 'W', 4: 'Th', 5: 'F', 6: 'Sat' };
const SR = () => D.schedreqs || [];
const hhmm = (m) => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
const pendingReq = (cid) => SR().find((r) => r.class_id === cid && r.status === 'pending');
function schedFrom(picked, t1, t2) {
  if (!picked.length || !t1 || !t2) return { err: 'Choose the days and both start and end times.' };
  if (picked.includes('Sat') && picked.length > 1) return { err: 'Saturday classes must be on their own.' };
  if (t2 <= t1) return { err: 'End time must be after the start time.' };
  const ck = (v) => { const [h, m] = v.split(':').map(Number); return [`${h % 12 || 12}:${String(m).padStart(2, '0')}`, h < 12 ? 'AM' : 'PM']; };
  const [a, am] = ck(t1), [b, bm] = ck(t2);
  return { schedule: picked.join('') + ' ' + (am === bm ? `${a}-${b} ${bm}` : `${a} ${am}-${b} ${bm}`) };
}
const reqBtn = (c) => pendingReq(c.id)
  ? '<br><span class="spill wait" style="margin:8px 0 0;display:inline-block">Schedule change pending</span>'
  : `<br><button type="button" class="alt" data-reqsched="${esc(c.id)}" style="margin-top:8px">Request schedule change</button>`;
function schedHist() {
  if (me.role !== 'instructor') return '';
  const l = SR().filter((r) => cls(r.class_id)).slice(0, 8);
  if (!l.length) return '';
  return '<h3>My schedule requests</h3>' + l.map((r) => {
    const c = cls(r.class_id), st = r.status || 'pending', cap = st[0].toUpperCase() + st.slice(1);
    const pill = st === 'approved' ? '<span class="spill on">' + cap + '</span>' : st === 'declined' ? '<span class="spill off">' + cap + '</span>' : '<span class="spill wait">' + cap + '</span>';
    return `<div class="card"><b>${esc(c.code)}</b> ${pill}<br><span class="muted">${esc(r.old_schedule || 'TBA')} → ${esc(r.new_schedule)}${r.new_room ? ' • ' + esc(r.new_room) : ''}</span>${r.admin_note ? `<br><span class="muted">Admin: ${esc(r.admin_note)}</span>` : ''}</div>`;
  }).join('');
}
function schedPanel() {
  const l = SR().filter((r) => r.status === 'pending' && cls(r.class_id));
  const one = (r) => {
    const c = cls(r.class_id), t = D.instructors.find((i) => i.id === r.instructor_id);
    return `<div class="req"><div class="rav">${esc((t?.name || '?')[0].toUpperCase())}</div><div class="rbody"><b>${esc(c.code)} — ${esc(c.title)}</b><small>${esc(t?.name || 'Teacher')}${c.section && c.section !== 'All sections' ? ' • ' + esc(c.section) : ''}</small><small>Now: ${esc(r.old_schedule || 'TBA')} • ${esc(r.old_room || 'Room TBA')}</small><small>Requested: ${esc(r.new_schedule)} • ${esc(r.new_room || 'Room TBA')}</small><small>Reason: ${esc(r.reason || '—')}</small></div><div class="ract"><button type="button" class="sbtn" data-sra="${esc(r.id)}">Approve</button><button type="button" class="sbtn no" data-srd="${esc(r.id)}">Decline</button></div></div>`;
  };
  if (!l.length) return ''; // nothing to review: show no panel at all
  return `<section class="panel" id="sched" style="margin-top:16px"><div class="ph"><h3>Schedule change requests</h3><span class="cnt">${l.length}</span></div>${l.map(one).join('')}</section>`;
}
// teacher: popup form to ask for a new schedule / room
function showSchedReq(id) {
  const c = cls(id); if (!c || me.role !== 'instructor' || c.instructor_id !== me.id) return;
  if (D.schedMissing) return alert('Schedule requests are not set up yet. Ask the admin to run add_schedule_requests.sql in the Supabase SQL Editor.');
  if (pendingReq(id)) return alert('You already have a pending schedule request for ' + c.code + '. Wait for the admin to answer it.');
  const r = timeRange(c.schedule), cur = new Set(days(c.schedule).map((d) => SKEY[d]));
  closeClass();
  const m = document.createElement('div'); m.id = 'cmodal'; m.className = 'mback'; m.dataset.cid = id;
  m.innerHTML = `<div class="msheet" role="dialog" aria-modal="true" aria-label="Request schedule change"><h3>Request schedule change</h3><div class="muted">${esc(c.code)} — ${esc(c.title)}</div>
    <p class="muted">Now: ${esc(c.schedule || 'TBA')} • ${esc(c.room || 'Room TBA')}. The schedule changes only after the admin approves.</p>
    <span class="fl">Days</span><div class="dayrow" id="srdays">${SDAYS.map(([k, l]) => `<label class="dchip"><input type="checkbox" value="${k}" ${cur.has(k) ? 'checked' : ''}>${l}</label>`).join('')}</div>
    <div class="two"><div><label class="fl" for="sr1">Start time</label><input id="sr1" type="time" value="${r ? hhmm(r[0]) : ''}"></div><div><label class="fl" for="sr2">End time</label><input id="sr2" type="time" value="${r ? hhmm(r[1]) : ''}"></div></div>
    <label class="fl" for="srroom">Room</label><input id="srroom" value="${esc(c.room || '')}" placeholder="e.g. Room 301">
    <label class="fl" for="srwhy">Reason</label><textarea id="srwhy" rows="3" placeholder="Why do you need this change?"></textarea>
    <p id="srmsg" class="err" role="alert"></p>
    <div class="actrow"><button type="button" class="alt" data-closem>Cancel</button><button type="button" id="srsend">Send request</button></div></div>`;
  m.addEventListener('click', (e) => { if (e.target === m) closeClass(); });
  document.body.append(m); document.body.classList.add('noscroll');
}
async function sendSchedReq() {
  const m = $('#cmodal'), c = m && cls(m.dataset.cid); if (!c) return;
  const say = (t) => { $('#srmsg').textContent = t; };
  const b = schedFrom([...document.querySelectorAll('#srdays input:checked')].map((x) => x.value), $('#sr1').value, $('#sr2').value);
  if (b.err) return say(b.err);
  const room = $('#srroom').value.trim(), why = $('#srwhy').value.trim();
  if (!why) return say('Please tell the admin why you need the change.');
  if (b.schedule === (c.schedule || '') && room === (c.room || '')) return say('Nothing is different from the current schedule and room.');
  const btn = $('#srsend'); btn.disabled = true; btn.textContent = 'Sending…';
  const row = { id: 'sr' + Date.now(), class_id: c.id, instructor_id: me.id, old_schedule: c.schedule || '', new_schedule: b.schedule, old_room: c.room || '', new_room: room, reason: why, status: 'pending' };
  const { error } = await sb.from('schedule_requests').insert(row);
  if (error) { btn.disabled = false; btn.textContent = 'Send request'; return say(/schedule_requests/.test(error.message) ? 'The database is missing the schedule_requests table. Ask the admin to run add_schedule_requests.sql in the Supabase SQL Editor.' : error.message); }
  await notify('Schedule change request — ' + c.code, `${me.name} asks to change ${c.code}${c.section && c.section !== 'All sections' ? ' (' + c.section + ')' : ''} from ${row.old_schedule || 'TBA'}${row.old_room ? ' • ' + row.old_room : ''} to ${row.new_schedule}${room ? ' • ' + room : ''}. Reason: ${why}`, 'reminder', { target_role: 'admin' });
  closeClass(); await load(); render();
  notice({ text: 'Request sent for ' + c.code + '. The admin will approve or decline it.', kind: 'good' });
}
// admin: approve (changes the subject) or decline a teacher's request
async function decideSched(id, ok) {
  const r = SR().find((x) => x.id === id); if (!r || r.status !== 'pending') return;
  const c = cls(r.class_id); if (!c) return alert('That subject no longer exists.');
  let note = '';
  if (!ok) { note = prompt('Reason for declining (optional):'); if (note === null) return; note = note.trim(); }
  document.querySelectorAll('[data-sra],[data-srd]').forEach((b) => { b.disabled = true; });
  try {
    if (ok) { const u = await sb.from('classes').update({ schedule: r.new_schedule, room: r.new_room }).eq('id', c.id); if (u.error) throw u.error; }
    const d = await sb.from('schedule_requests').update({ status: ok ? 'approved' : 'declined', admin_note: note, decided_at: new Date().toISOString() }).eq('id', id);
    if (d.error) throw d.error;
    const to = `${r.new_schedule}${r.new_room ? ' • ' + r.new_room : ''}`;
    await notify(`Schedule request ${ok ? 'approved' : 'declined'} — ${c.code}`, ok ? `Your request was approved. ${c.code} is now ${to}.` : `Your request to change ${c.code} to ${to} was declined.${note ? ' Reason: ' + note : ''}`, 'reminder', { target_linked_id: r.instructor_id });
    if (ok) for (const e of D.enrollments.filter((x) => x.class_id === c.id)) await notify('Schedule changed — ' + c.code, `${c.title} is now ${to}.`, 'reminder', { target_linked_id: e.student_id });
  } finally { await load(); render(); }
}
async function delSubject(id) {
  const c = cls(id); if (!c) return;
  if (!confirm(`Delete ${c.code} (${c.section})? Students' enrollments and grades for it will be deleted too.`)) return;
  const a = await sb.from('enrollments').delete().eq('class_id', id); if (a.error) return alert(a.error.message);
  await sb.from('schedule_requests').delete().eq('class_id', id); // ignore errors (table may not exist)
  const b = await sb.from('classes').delete().eq('id', id); if (b.error) return alert(b.error.message);
  await load(); render();
}

// ---- weekly timetable (student + teacher calendar) ----
let calWeek = mondayOf(new Date()), calMode = 'week', calYr = 'all';
const calClasses = () => { const l = myClasses(); return me.role === 'admin' && calYr !== 'all' ? l.filter((c) => yrOf(c) === calYr) : l; };
function mondayOf(d) { const m = new Date(d.getFullYear(), d.getMonth(), d.getDate()); m.setDate(m.getDate() - ((m.getDay() + 6) % 7)); return m; }
// "MWF 8:00–9:00 AM" / "TTh 8:30 AM – 11:30 AM" -> [startMinutes, endMinutes]
function timeRange(s) {
  const t = [...(s || '').matchAll(/(\d{1,2}):(\d{2})\s*([AaPp][Mm])?/g)];
  if (!t.length) return null;
  const guess = (m) => { let h = +m[1]; if (h >= 1 && h <= 6) h += 12; return h * 60 + +m[2]; }; // no AM/PM given: 1-6 means afternoon
  const conv = (m, mer) => (+m[1] % 12 + (/p/i.test(mer) ? 12 : 0)) * 60 + +m[2];
  if (t.length === 1) { const a = t[0], st = a[3] ? conv(a, a[3]) : guess(a); return [st, st + 90]; }
  const [a, b] = t, mer = b[3] || a[3];
  let st, en;
  if (mer) { en = conv(b, b[3] || mer); st = conv(a, a[3] || mer); if (!a[3] && st >= en) st -= 720; }
  else { st = guess(a); en = guess(b); }
  if (en <= st) en = st + 60;
  return [st, en];
}
const fmtClock = (min) => { const h = Math.floor(min / 60), m = min % 60; return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
function packLanes(evs) { // side-by-side layout for overlapping classes
  evs.sort((a, b) => a.s - b.s || a.e - b.e);
  const out = []; let cl = [], end = 0;
  const flush = () => { const n = Math.max(...cl.map((x) => x.lane)) + 1; cl.forEach((x) => (x.n = n)); out.push(...cl); cl = []; };
  for (const ev of evs) {
    if (cl.length && ev.s >= end) flush();
    const used = new Set(cl.filter((x) => x.e > ev.s).map((x) => x.lane)); let l = 0; while (used.has(l)) l++;
    ev.lane = l; cl.push(ev); end = Math.max(end, ev.e);
  }
  if (cl.length) flush();
  return out;
}
const calWeekBody = () => {
  const PX = 48, now = new Date(), isT = me.role === 'instructor';
  const wkDays = [...Array(7)].map((_, i) => new Date(calWeek.getFullYear(), calWeek.getMonth(), calWeek.getDate() + i));
  const items = calClasses().map((c) => ({ c, r: timeRange(c.schedule), d: days(c.schedule) })).filter((x) => x.r);
  const lo = Math.min(7, ...items.map((x) => Math.floor(x.r[0] / 60))), hi = Math.max(17, ...items.map((x) => Math.ceil(x.r[1] / 60)));
  const hrs = hi - lo, H = hrs * PX;
  const times = [...Array(hrs + 1)].map((_, i) => { const h = lo + i; return `<span style="top:${i * PX}px">${h % 12 || 12}:00 ${h < 12 ? 'AM' : 'PM'}</span>`; }).join('');
  const head = `<div>PHT</div>` + wkDays.map((d) => `<div class="${sameDay(d, now) ? 'today' : ''}">${d.toLocaleDateString('en', { weekday: 'short' })} <b>${d.getDate()}</b></div>`).join('');
  const cols = wkDays.map((d) => {
    const evs = packLanes(items.filter((x) => x.d.includes(d.getDay())).map((x) => ({ c: x.c, s: x.r[0], e: x.r[1] })));
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const line = sameDay(d, now) && nowMin >= lo * 60 && nowMin <= hi * 60 ? `<div class="wknow" style="top:${(nowMin - lo * 60) / 60 * PX}px"></div>` : '';
    return `<div class="wkcol ${sameDay(d, now) ? 'today' : ''}" style="height:${H}px">${line}${evs.map((x) => {
      const c = x.c, who = isT || me.role === 'admin' ? 'Section: ' + (c.section || 'TBA') : 'Instructor: ' + (D.instructors.find((i) => i.id === c.instructor_id)?.name || 'TBA');
      const tip = `${c.code} — ${c.title}\n${fmtClock(x.s)} – ${fmtClock(x.e)}\n${c.room || 'Room TBA'}\n${who}`;
      return `<div class="wkev" role="button" tabindex="0" data-ev="${esc(c.id)}" title="${esc(tip)}" style="top:${(x.s - lo * 60) / 60 * PX + 1}px;height:${(x.e - x.s) / 60 * PX - 2}px;left:calc(${x.lane / x.n * 100}% + 2px);width:calc(${100 / x.n}% - 4px)"><b>${esc(c.code)}</b><span>${fmtClock(x.s)} – ${fmtClock(x.e)}</span><span>${esc(c.room || 'Room TBA')}</span><span>${esc(who)}</span></div>`;
    }).join('')}</div>`;
  }).join('');
  const a = wkDays[0], z = wkDays[6];
  const title = a.getMonth() === z.getMonth() ? `${a.toLocaleString('en', { month: 'long' })} ${a.getDate()} – ${z.getDate()}, ${z.getFullYear()}` : `${a.toLocaleString('en', { month: 'short', day: 'numeric' })} – ${z.toLocaleString('en', { month: 'short', day: 'numeric', year: 'numeric' })}`;
  const evs = myAnns().filter((n) => annDate(n) && annDate(n) >= a && annDate(n) <= new Date(z.getFullYear(), z.getMonth(), z.getDate(), 23, 59));
  return `<div class="wknav"><button data-wk="-1" aria-label="Previous week">‹</button><b>${title}</b><button data-wk="1" aria-label="Next week">›</button><button class="alt" data-wk="0">Today</button></div>
  <div class="card wk"><div class="wkin"><div class="wkhead">${head}</div><div class="wkbody"><div class="wktimes">${times}</div>${cols}</div></div></div>
  ${items.length ? '' : '<div class="card muted">No classes scheduled yet.</div>'}
  ${evs.length ? '<h3>Announcements this week</h3>' + evs.map((n) => `<div class="card">📢 <b>${esc(n.title)}</b> <span class="muted">${esc(n.date)}</span><br>${esc(n.content)}</div>`).join('') : ''}`;
};

// ---- class details popup (tap a block in the weekly calendar) ----
function closeClass() { const m = $('#cmodal'); if (m) m.remove(); document.body.classList.remove('noscroll'); }
function showClass(id) {
  const c = cls(id); if (!c) return;
  const r = timeRange(c.schedule), ins = D.instructors.find((i) => i.id === c.instructor_id);
  const full = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const row = (a, b) => `<div><span>${a}</span><span>${esc(b ?? '—')}</span></div>`;
  let extra;
  if (me.role === 'student') {
    const e = D.enrollments.find((x) => x.student_id === me.id && x.class_id === id);
    extra = e && e.published ? row('Midterm', f2(e.midterm_score)) + row('Final', f2(e.final_score)) + row('Grade', f2(classGrade(e)) + (passed(classGrade(e)) ? ' — Passed' : ' — Failed')) : row('Grade', 'Not yet published');
  } else extra = row('Students enrolled', D.enrollments.filter((e) => e.class_id === id).length);
  closeClass();
  const m = document.createElement('div'); m.id = 'cmodal'; m.className = 'mback';
  m.innerHTML = `<div class="msheet" role="dialog" aria-modal="true" aria-label="Class details"><h3>${esc(c.code)}</h3><div class="muted">${esc(c.title)}</div>
    <div class="info">${me.role === 'student' ? '' : row('Section', c.section)}${row('Units', c.units)}${row('Days', days(c.schedule).map((d) => full[d]).join(', '))}${row('Time', r ? fmtClock(r[0]) + ' – ' + fmtClock(r[1]) : c.schedule)}${row('Room', c.room || 'TBA')}${row('Instructor', ins?.name || 'TBA')}${me.role === 'student' && ins ? row('Office hours', ins.office) : ''}${extra}</div>
    ${me.role === 'instructor' && c.instructor_id === me.id ? `<button type="button" data-reqsched="${esc(c.id)}" style="width:100%;margin-top:14px">Request schedule change</button>` : ''}
    <button type="button" class="alt" data-closem style="width:100%;margin-top:10px">Close</button></div>`;
  m.addEventListener('click', (e) => { if (e.target === m) closeClass(); });
  document.body.append(m); document.body.classList.add('noscroll'); m.querySelector('button').focus();
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeClass();
  const ev = e.target.closest && e.target.closest('[data-ev],[data-d]');
  if (ev && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); ev.click(); }
});
const calMonthBody = () => {
  const y = calMonth.getFullYear(), m = calMonth.getMonth(), cl = calClasses(), an = myAnns(), now = new Date();
  const lead = (new Date(y, m, 1).getDay() + 6) % 7, n = new Date(y, m + 1, 0).getDate();
  const dayCls = (dt) => cl.filter((c) => days(c.schedule).includes(dt.getDay()));
  let cells = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d, i) => `<div class="wd ${i > 4 ? 'we' : ''}">${d}</div>`).join('') + '<div></div>'.repeat(lead);
  for (let d = 1; d <= n; d++) {
    const dt = new Date(y, m, d), k = dayCls(dt).length, hasA = an.some((a) => annDate(a) && sameDay(annDate(a), dt));
    cells += `<div class="mc ${[0, 6].includes(dt.getDay()) ? 'we' : ''} ${sameDay(dt, now) ? 'today' : ''} ${sameDay(dt, calDay) ? 'sel' : ''}" data-d="${d}" role="button" tabindex="0" aria-label="${dt.toDateString()}, ${k} classes"><span class="num">${d}</span>${k ? `<span class="cb">${k}<span class="cw"> ${k === 1 ? 'class' : 'classes'}</span></span>` : ''}${hasA ? '<span class="ab" title="Announcement"></span>' : ''}</div>`;
  }
  const todays = dayCls(calDay).sort((a, b) => startMin(a.schedule) - startMin(b.schedule));
  const evs = an.filter((a) => annDate(a) && sameDay(annDate(a), calDay));
  const isToday = sameDay(calDay, now);
  const row = (c) => { const r = timeRange(c.schedule), ins = D.instructors.find((i) => i.id === c.instructor_id)?.name || 'TBA';
    return `<div class="agi" data-ev="${esc(c.id)}" role="button" tabindex="0"><div class="agt">${r ? `<b>${fmtClock(r[0])}</b><span>${fmtClock(r[1])}</span>` : '<b>—</b>'}</div><div class="agb"><b>${esc(c.code)}</b> ${esc(c.title)}<small>${me.role === 'student' ? '' : esc(c.section || '') + ' • '}${esc(c.room || 'Room TBA')} • ${esc(ins)}</small></div></div>`; };
  return `<div class="card mcard">
    <div class="mhead"><button data-mo="-1" aria-label="Previous month">‹</button><b>${calMonth.toLocaleString('en', { month: 'long', year: 'numeric' })}</b><button data-mo="1" aria-label="Next month">›</button><button class="alt tbtn" data-today>Today</button></div>
    <div class="mgrid">${cells}</div>
    <div class="legend"><span><i class="cb">#</i> classes that day</span><span><i class="ab"></i> announcement</span></div></div>
  <div class="card dayp"><h3>${dayName(calDay)}, ${calDay.toLocaleDateString('en', { month: 'long', day: 'numeric', year: 'numeric' })}${isToday ? ' <span class="tag">Today</span>' : ''}</h3>
  ${evs.map((a) => `<div class="agn">📢 <b>${esc(a.title)}</b><small>${esc(a.content)}</small></div>`).join('')}${todays.map(row).join('')}${evs.length + todays.length ? '' : '<p class="muted">No classes or events on this day.</p>'}</div>`;
};
V.calendar = () => {
  const yrs = me.role === 'admin' ? `<div class="chips calf">${['all', ...YEARS].map((y) => `<button class="chip ${calYr === y ? 'on' : ''}" data-cy="${y}">${y === 'all' ? 'All years' : y}</button>`).join('')}</div>` : '';
  return `<h2>Schedule</h2><div class="seg"><button data-cm="week" class="${calMode === 'week' ? 'on' : ''}">Week</button><button data-cm="month" class="${calMode === 'month' ? 'on' : ''}">Month</button></div>${yrs}` + (calMode === 'month' ? calMonthBody() : calWeekBody());
};

V.search = () => {
  const k = q.trim().toLowerCase(), hit = (...f) => !k || f.some((x) => String(x ?? '').toLowerCase().includes(k));
  const box = (ph) => `<h2>Search</h2><input id="q" placeholder="${ph}" value="${esc(q)}" autofocus>`;
  const empty = (t) => `<div class="card muted">${t}</div>`;
  const insOf = (id) => D.instructors.find((i) => i.id === id);
  const subCard = (c) => `<div class="card"><b>${esc(c.code)}</b> — ${esc(c.title)} <span class="muted">${c.units} units</span><br><span class="muted">${me.role === 'student' ? '' : esc(c.section) + ' • '}${esc(c.schedule)} • ${esc(c.room)}</span></div>`;
  if (me.role === 'student') { // students: only their own subjects, grades and instructors
    const en = D.enrollments.filter((e) => e.student_id === me.id).map((e) => ({ e, c: cls(e.class_id) })).filter((r) => r.c);
    const subs = en.filter(({ c }) => hit(c.code, c.title, c.section, c.schedule, c.room));
    const grades = en.filter(({ e, c }) => e.published && hit(c.code, c.title, f2(classGrade(e)), passed(classGrade(e)) ? 'passed' : 'failed'));
    const ids = [...new Set(en.map((r) => r.c.instructor_id).filter(Boolean))];
    const ins = ids.map(insOf).filter(Boolean).map((i) => ({ i, mine: en.filter(({ c }) => c.instructor_id === i.id).map((r) => r.c) })).filter(({ i, mine }) => hit(i.name, i.dept, i.email) || mine.some((c) => hit(c.code, c.title)));
    return `${box('Search your subjects, grades and instructors…')}
    <h3>My Subjects (${subs.length})</h3>${subs.map(({ c }) => subCard(c)).join('') || empty('No matching subjects.')}
    <h3>My Grades (${grades.length})</h3>${grades.length ? `<div class="card"><table><tr><th>Subject</th><th>Midterm</th><th>Final</th><th>Grade</th><th>Remark</th></tr>${grades.map(({ e, c }) => { const g = classGrade(e); return `<tr><td>${esc(c.code)}</td><td>${f2(e.midterm_score)}</td><td>${f2(e.final_score)}</td><td><b>${f2(g)}</b></td><td class="${passed(g) ? 'pass' : 'fail'}">${passed(g) ? 'Passed' : 'Failed'}</td></tr>`; }).join('')}</table></div>` : empty('No matching published grades.')}
    <h3>My Instructors (${ins.length})</h3>${ins.map(({ i, mine }) => `<div class="card"><b>${esc(i.name)}</b><br><span class="muted">${esc(i.dept)} • ${esc(i.email)}</span><br><span class="muted">Teaches you: ${mine.map((c) => esc(c.code)).join(', ')}</span></div>`).join('') || empty('No matching instructors.')}`;
  }
  if (me.role === 'instructor') { // teachers: only students in their classes, and their own classes
    const mine = D.classes.filter((c) => c.instructor_id === me.id), ids = new Set(mine.map((c) => c.id));
    const byStu = {}; D.enrollments.filter((e) => ids.has(e.class_id)).forEach((e) => (byStu[e.student_id] = byStu[e.student_id] || []).push(e));
    const st = Object.keys(byStu).map((id) => D.students.find((x) => x.id === id)).filter(Boolean)
      .filter((x) => hit(x.name, x.student_no, x.section, x.program, x.year) || byStu[x.id].some((e) => hit(cls(e.class_id)?.code, cls(e.class_id)?.title)))
      .sort((a, b) => String(a.name).localeCompare(String(b.name)));
    const cs = mine.filter((c) => hit(c.code, c.title, c.section, c.schedule, c.room));
    return `${box('Search your students and classes…')}
    <h3>My Students (${st.length})</h3>${st.map((x) => `<div class="card"><b>${esc(x.name)}</b><br><span class="muted">${esc(x.student_no)} • ${esc(x.year)} - ${esc(x.section)}</span><br><span class="muted">In your classes: ${byStu[x.id].map((e) => { const c = cls(e.class_id); return esc(c?.code) + (e.published ? ' (' + f2(classGrade(e)) + ')' : ''); }).join(', ')}</span></div>`).join('') || empty('No matching students.')}
    <h3>My Classes (${cs.length})</h3>${cs.map((c) => `<div class="card"><b>${esc(c.code)}</b> — ${esc(c.title)} <span class="muted">${c.units} units</span><br><span class="muted">${esc(c.section)} • ${esc(c.schedule)} • ${esc(c.room)}</span><br><span class="muted">${D.enrollments.filter((e) => e.class_id === c.id).length} student(s)</span></div>`).join('') || empty('No matching classes.')}`;
  }
  const st = D.students.filter((x) => hit(x.name, x.student_no, x.section, x.program));
  const ins = D.instructors.filter((i) => hit(i.name, i.dept, i.email));
  const cs = D.classes.filter((c) => hit(c.code, c.title, c.section, c.dept));
  return `${box('Search students, subjects, instructors…')}
  <h3>Students (${st.length})</h3>${st.map((x) => `<div class="card"><b>${esc(x.name)}</b><br><span class="muted">${esc(x.student_no)} • ${esc(x.year)} - ${esc(x.section)}</span></div>`).join('')}
  <h3>Subjects (${cs.length})</h3>${cs.map(subCard).join('')}
  <h3>Instructors (${ins.length})</h3>${ins.map((i) => `<div class="card"><b>${esc(i.name)}</b><br><span class="muted">${esc(i.dept)} • ${esc(i.email)}</span></div>`).join('')}`;
};

V.notes = () => {
  const list = myNotes(), icon = { grade: '🎓', announcement: '📢', schedule: '🗓️', reminder: '⏰' };
  return `<h2>Notifications</h2><button id="readall">Mark all read</button>${list.map((n) => `<div class="card ${D.reads.has(n.id) ? '' : 'unread'}" data-n="${esc(n.id)}">${icon[n.type] || '🔔'} <b>${esc(n.title)}</b><br>${esc(n.body)}<br><span class="muted">${new Date(n.created_at).toLocaleString()}</span></div>`).join('') || '<div class="card muted">Nothing yet.</div>'}`;
};

// ---- render + events ----
// ---- keep the user signed in across refresh / F5 ----
const SESS_KEY = 'cdm_session', SESS_DAYS = 7;
function saveSession() { try { if (me) localStorage.setItem(SESS_KEY, JSON.stringify({ me, tab, t: Date.now() })); } catch (e) {} }
function clearSession() { try { localStorage.removeItem(SESS_KEY); } catch (e) {} }
function readSession() {
  try {
    const s = JSON.parse(localStorage.getItem(SESS_KEY) || 'null');
    if (!s || !s.me || !s.me.id || !s.me.role || Date.now() - s.t > SESS_DAYS * 864e5) { clearSession(); return null; }
    return s;
  } catch (e) { return null; }
}
function render() {
  saveSession();
  const unread = myNotes().filter((n) => !D.reads.has(n.id)).length;
  const items = [['home', '🏠', 'Home'], ['people', '👥', 'Accounts'], ['grades', '📝', 'Grades'], ['classes', '📘', 'Subjects'], ['calendar', '🗓️', 'Schedule'], ['numbers', '🎫', 'Student Nos'], ['profile', '👤', 'Profile']];
  const adm = me.role === 'admin'; document.body.classList.add('adm');
  const TT = { home: 'Dashboard', grades: 'Grades', calendar: 'Schedule', people: 'Accounts', classes: 'Subjects', numbers: 'Student Numbers', profile: 'My Profile', search: 'Search', notes: 'Notifications' };
  $('#ptitle').textContent = TT[tab] || ''; $('#hpname').textContent = $('#mname').textContent = me.name || 'User'; $('#hrole').textContent = $('#mrole').textContent = adm ? 'Administrator' : me.role === 'instructor' ? 'Teacher' : 'Student'; $('#hav').innerHTML = D.myphoto ? `<img src="${esc(D.myphoto)}" alt="">` : esc((me.name || 'A')[0].toUpperCase());
  const hb = $('#hbadge'); hb.hidden = !unread; hb.textContent = unread;
  $('#hsearch').classList.toggle('on', tab === 'search'); $('#hnotes').classList.toggle('on', tab === 'notes');
  $('#nav').innerHTML = items.filter(([k]) => me.role === 'admin' ? !['grades', 'calendar'].includes(k) : !['numbers', 'people'].includes(k)).map(([k, i, l]) => true ? `<button data-t="${k}" class="${k === tab ? 'on' : ''}" title="${l}">${ico({ home: 'home', people: 'people', grades: 'grades', classes: 'book', calendar: 'calendar', numbers: 'ticket', profile: 'user' }[k] || 'home')}<span>${l === 'Home' ? 'Dashboard' : l}</span></button>` : `<button data-t="${k}" class="${k === tab ? 'on' : ''}"><span class="i">${i}</span><span>${l}</span></button>`).join('') + `<button type="button" id="hlogout" class="navout" title="Log out">${ico('out')}<span>Log out</span></button>`;
  const menu = items.filter(([k]) => me.role === 'admin' ? !['grades', 'calendar'].includes(k) : !['numbers', 'people'].includes(k)).concat([['search', '🔎', 'Search'], ['notes', '🔔', 'Notifications']]);
  $('#dnav').innerHTML = menu.map(([k, i, l]) => `<button type="button" class="ditem ${k === tab ? 'on' : ''}" data-t="${k}"><span class="i">${i}</span><span>${l}</span>${k === 'notes' && unread ? `<i class="badge">${unread}</i>` : ''}</button>`).join('');
  $('#dwho').textContent = me.name + ' (' + (me.role === 'instructor' ? 'teacher' : me.role) + ')';
  $('#view').innerHTML = V[tab]();
}
async function markRead(ids) {
  const fresh = ids.filter((i) => !D.reads.has(i)); if (!fresh.length) return;
  fresh.forEach((i) => D.reads.add(i));
  const { error } = await sb.from('notification_reads').upsert(fresh.map((i) => ({ notification_id: i, user_key: key() }))); fail(error); render();
}
async function saveRow(tr, publish) {
  const sid = tr.dataset.s, mid = +tr.querySelector('.m').value, fin = +tr.querySelector('.f').value;
  if (![mid, fin].every((v) => v >= 1 && v <= 5)) return alert('Grades must be between 1.00 and 5.00.');
  const { error } = await sb.from('enrollments').upsert({ student_id: sid, class_id: selClass, midterm_score: mid, final_score: fin, published: publish });
  if (error) return alert(error.message);
  if (publish) { const g = (mid + fin) / 2, c = cls(selClass); await notify(`Grade Published — ${c.code}`, `Your grade for ${c.title} is ${f2(g)} (${passed(g) ? 'Passed' : 'Failed'}), computed automatically from your midterm and final.`, 'grade', { target_linked_id: sid }); }
  await load(); render();
}
function shrink(file, max) {
  return new Promise((res, rej) => {
    const img = new Image(), u = URL.createObjectURL(file);
    img.onload = () => { const s = Math.min(img.width, img.height), c = document.createElement('canvas'); c.width = c.height = max;
      c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, max, max); URL.revokeObjectURL(u); res(c.toDataURL('image/jpeg', 0.85)); };
    img.onerror = () => rej(new Error('Could not read that picture. Please choose a JPG or PNG image.'));
    img.src = u;
  });
}
async function savePhoto(file) {
  if (!file) return;
  if (!file.type.startsWith('image/') && !/\.(jpe?g|png|gif|webp|bmp)$/i.test(file.name)) return alert('Please choose an image file (JPG or PNG).');
  const btn = $('#pickphoto'); if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
  try {
    const url = await shrink(file, 320), table = me.role === 'student' ? 'students' : 'instructors';
    const { data, error } = await sb.from(table).update({ photo: url }).eq('id', me.id).select('id');
    if (error) throw new Error(error.message.includes('photo') ? 'The database has no "photo" column yet. Add it in Supabase (see the note below), then try again.' : error.message);
    if (!data || !data.length) throw new Error('The photo could not be saved because the database did not allow the update. Check the update permission (RLS policy) on the ' + table + ' table.');
    D.myphoto = url;
  } finally { if (btn) btn.disabled = false; render(); }
}
function doLogout() { clearSession(); $('#mmenu').hidden = true; document.body.classList.remove('adm'); setMenu(false); clearInterval(timer); me = null; $('#app').hidden = true; $('#login').hidden = false; $('#pass').value = ''; $('#err').textContent = ''; stage('choose'); }
function setMenu(open) { $('#drawer').hidden = !open; $('#scrim').hidden = !open; $('#hmenu').setAttribute('aria-expanded', open); document.body.classList.toggle('noscroll', open); }
$('#scrim').addEventListener('click', () => setMenu(false));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setMenu(false); });
async function onClick(e) {
  if (!e.target.closest('#mmenu,#hmore')) $('#mmenu').hidden = true;
  const t = e.target.closest('button,[data-d],[data-n],[data-ev]'); if (!t) return;
  if (t.id === 'hmore') { const m = $('#mmenu'); m.hidden = !m.hidden; t.setAttribute('aria-expanded', !m.hidden); return; }
  if (t.id === 'hmenu') return setMenu($('#drawer').hidden);
  if (t.id === 'dclose') return setMenu(false);
  if (t.closest('#drawer')) setMenu(false);
  if (t.dataset.t) { tab = t.dataset.t; if (t.dataset.av) { AF.view = t.dataset.av; AF.open = null; } render(); window.scrollTo(0, 0); }
  else if (t.dataset.scroll) { const el = document.getElementById(t.dataset.scroll); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  else if (t.dataset.gy) { gYear = t.dataset.gy; gSec = 'all'; render(); }
  else if (t.dataset.av) { AF.view = t.dataset.av; AF.open = null; render(); }
  else if (t.dataset.ay) { AF.year = t.dataset.ay; AF.sec = 'all'; render(); }
  else if (t.dataset.open) { AF.open = AF.open === t.dataset.open ? null : t.dataset.open; render(); }
  else if (t.dataset.savestu || t.dataset.savetea || t.dataset.enroll || t.dataset.unenroll || t.dataset.assign || t.dataset.unassign || t.dataset.setactive || t.dataset.del) await adminAction(t);
  else if (t.dataset.wk !== undefined) { calWeek = t.dataset.wk === '0' ? mondayOf(new Date()) : new Date(calWeek.getFullYear(), calWeek.getMonth(), calWeek.getDate() + 7 * +t.dataset.wk); render(); }
  else if (t.dataset.ev) showClass(t.dataset.ev);
  else if (t.dataset.closem !== undefined) closeClass();
  else if (t.id === 'cpgo') await changePassword();
  else if (t.id === 'pwshow') { const show = $('#cpcur').type === 'password'; ['cpcur', 'cpnew', 'cpnew2'].forEach((id) => ($('#' + id).type = show ? 'text' : 'password')); t.textContent = show ? 'Hide passwords' : 'Show passwords'; }
  else if (t.dataset.cm) { calMode = t.dataset.cm; render(); }
  else if (t.dataset.cy) { calYr = t.dataset.cy; render(); }
  else if (t.dataset.today !== undefined) { calMonth = new Date(); calDay = new Date(); render(); }
  else if (t.dataset.mo) { calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() + +t.dataset.mo, 1); render(); }
  else if (t.dataset.d) { calDay = new Date(calMonth.getFullYear(), calMonth.getMonth(), +t.dataset.d); render(); }
  else if (t.dataset.n) markRead([t.dataset.n]);
  else if (t.id === 'readall') markRead(myNotes().map((n) => n.id));
  else if (t.id === 'pickphoto') $('#photo').click();
  else if (t.id === 'addsub') await addSubject();
  else if (t.dataset.delcls) await delSubject(t.dataset.delcls);
  else if (t.dataset.reqsched) showSchedReq(t.dataset.reqsched);
  else if (t.id === 'srsend') await sendSchedReq();
  else if (t.dataset.sra) await decideSched(t.dataset.sra, true);
  else if (t.dataset.srd) await decideSched(t.dataset.srd, false);
  else if (t.id === 'newann') { annOpen = !annOpen; annEdit = null; annDel = null; render(); }
  else if (t.dataset.editann) { annEdit = t.dataset.editann; annDel = null; annOpen = false; render(); }
  else if (t.dataset.cancelann) { annEdit = null; render(); }
  else if (t.dataset.askdel) { annDel = t.dataset.askdel; annEdit = null; render(); }
  else if (t.dataset.canceldel) { annDel = null; render(); }
  else if (t.dataset.saveann) {
    const title = $('#eat').value.trim(); if (!title) return alert('Title required.');
    const { error } = await sb.from('announcements').update({ title, content: $('#eac').value, target_section: $('#eas').value.trim() || 'All' }).eq('id', t.dataset.saveann);
    if (error) return alert(error.message);
    annEdit = null; await load(); render();
  }
  else if (t.dataset.delann) {
    const { error } = await sb.from('announcements').delete().eq('id', t.dataset.delann);
    if (error) return alert(error.message);
    annDel = null; await load(); render();
  }
  else if (t.id === 'newsub') { subKeep = null; subOpen = !subOpen; render(); }
  else if (t.dataset.sf) { CF.sem = t.dataset.sf; render(); }
  else if (t.dataset.cf) { CF.prog = t.dataset.cf; render(); }
  else if (t.id === 'logout' || t.id === 'hlogout' || t.id === 'mlogout') doLogout();
  else if (t.dataset.pub) await saveRow(t.closest('tr'), t.dataset.pub === '1');
  else if (t.id === 'post') {
    const title = $('#at').value.trim(); if (!title) return alert('Title required.');
    const a = { id: 'a' + Date.now(), title, content: $('#ac').value, date: new Date().toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' }), target_section: $('#as').value.trim() || 'All' };
    const { error } = await sb.from('announcements').insert(a); if (error) return alert(error.message);
    await notify('New Announcement: ' + a.title, a.content, 'announcement', { target_section: a.target_section }); annOpen = false; await load(); render();
  } else if (t.dataset.ap) {
    if (t.disabled) return; // ignore repeat clicks while this approval is running
    document.querySelectorAll('[data-ap],[data-rj]').forEach((b) => { b.disabled = true; });
    const p = D.pending.find((x) => x.id === t.dataset.ap);
    const newId = 'u' + Date.now();
    // approves the account AND records the email to send, in one database transaction
    const { error } = await sb.rpc('approve_registration_notify', { p_id: t.dataset.ap, p_new_id: newId });
    if (error) { fail(error); await load(); render(); return; }
    if (p && p.role === 'student' && p.student_no) fail((await sb.from('official_student_numbers').delete().eq('student_no', p.student_no)).error); // number is now used
    await load(); render();
    notice('Approved ' + (p ? p.name : 'the account') + '. Sending email…', 'good');
    notice(await sendApprovalEmail(t.dataset.ap, p), null);
  }
  else if (t.id === 'addno' || t.id === 'addbulk') {
    const raw = t.id === 'addno' ? $('#nno').value : $('#bulk').value;
    const list = [...new Set(raw.split(/[\s,;]+/).map((x) => x.trim().toUpperCase()).filter(Boolean))];
    if (!list.length) return alert('Enter at least one student number.');
    const bad = list.filter((x) => !STUNO.test(x)); if (bad.length) return alert('Use the format 24-53636 (2-digit year, dash, 5 digits). Not valid: ' + bad.join(', '));
    const { error } = await sb.from('official_student_numbers').upsert(list.map((student_no) => ({ student_no })), { onConflict: 'student_no', ignoreDuplicates: true });
    if (error) return alert(error.message);
    await load(); render();
  }
  else if (t.dataset.delno) { if (confirm('Remove ' + t.dataset.delno + ' from the list?')) { fail((await sb.from('official_student_numbers').delete().eq('student_no', t.dataset.delno)).error); await load(); render(); } }
  else if (t.dataset.rj) { if (!confirm('Reject this registration request?')) return; fail((await sb.from('pending_registrations').delete().eq('id', t.dataset.rj)).error); await load(); render(); }
}
document.addEventListener('click', (e) => onClick(e).catch((err) => { fail(err); alert('Something went wrong: ' + (err.message || err)); }));
document.addEventListener('input', (e) => {
  if (e.target.classList.contains('e-fq')) addOptions(e.target.closest('.panel'));
  if (e.target.id === 'gq') { gq = e.target.value; const p = e.target.selectionStart; render(); const i = $('#gq'); i.focus(); i.setSelectionRange(p, p); }
  if (e.target.id === 'aq') { AF.q = e.target.value; const p = e.target.selectionStart; render(); const i = $('#aq'); i.focus(); i.setSelectionRange(p, p); }
  if (e.target.id === 'q') { q = e.target.value; const p = e.target.selectionStart; render(); const i = $('#q'); i.focus(); i.setSelectionRange(p, p); }
  if (e.target.closest('td') && (e.target.classList.contains('m') || e.target.classList.contains('f'))) { // live automatic grade
    const tr = e.target.closest('tr'); tr.querySelector('.g').innerHTML = `<b>${f2((+tr.querySelector('.m').value + +tr.querySelector('.f').value) / 2)}</b>`;
  }
});
document.addEventListener('change', (e) => {
  if (e.target.classList.contains('e-fy')) addOptions(e.target.closest('.panel'));
  if (e.target.id === 'pick') { selClass = e.target.value; render(); }
  if (e.target.id === 'gsec') { gSec = e.target.value; render(); }
  if (e.target.dataset.af) { AF[e.target.dataset.af] = e.target.value; if (e.target.dataset.af === 'batch' || e.target.dataset.af === 'prog') AF.open = null; render(); }
  if (e.target.id === 'photo') { const f = e.target.files[0]; e.target.value = ''; savePhoto(f).catch((err) => alert(err.message || err)); }
});

async function signIn() {
  const err = $('#err'), btn = $('#go'); err.className = 'err'; err.textContent = '';
  if (!sb) { err.textContent = 'Could not load Supabase. Check your internet connection and the URL/key at the top of app.js.'; return; }
  const username = $('#user').value.trim(), password = $('#pass').value, role = $('#role').value;
  if (!username || !password) { err.textContent = 'Enter your username and password.'; return; }
  btn.disabled = true; btn.textContent = 'Signing in…';
  try {
    const { data, error } = await sb.rpc('app_login', { p_username: username, p_password: password, p_role: role });
    if (error) throw error;
    if (!data) { err.textContent = 'Incorrect username, password or role (or the account is deactivated).'; return; }
    me = { role, id: data.id, name: data.name, username: data.username };
    await startApp('home', err);
  } catch (e) {
    err.textContent = 'Sign-in failed: ' + (e.message || e);
    $('#login').hidden = false; $('#app').hidden = true;
  } finally { btn.disabled = false; btn.textContent = 'Sign In'; }
}
// shows the dashboard for the current `me` (used by sign-in and by the auto-restore after a refresh)
async function startApp(startTab, err) {
  {
    tab = startTab; gYear = 'all'; gSec = 'all'; gq = ''; $('#banner').hidden = true;
    $('#login').hidden = true; $('#app').hidden = false; $('#who').textContent = `${me.name} (${me.role})`;
    await load();
    const self = me.role === 'student' ? meStudent() : me.role === 'instructor' ? D.instructors.find((i) => i.id === me.id) : null;
    if ((me.role !== 'admin' && !self) || (self && self.active === false)) { me = null; clearSession(); $('#app').hidden = true; $('#login').hidden = false; if (err) err.textContent = self ? 'This account is inactive. Please contact the administrator.' : 'Your session has expired. Please sign in again.'; return false; }
    if (!V[tab]) tab = 'home';
    render(); scrollTo(0, 0);
    clearInterval(timer);
    timer = setInterval(async () => { await load(); if (tab !== 'search' && !['gq', 'aq'].includes(document.activeElement?.id) && !(tab === 'people' && AF.open) && !document.activeElement?.closest('td') && !(tab === 'profile' && ['cpcur', 'cpnew', 'cpnew2'].some((id) => $('#' + id)?.value)) && !formBusy()) render(); }, 30000);
    return true;
  }
}
$('#go').onclick = signIn;
['user', 'pass'].forEach((id) => $('#' + id).addEventListener('keydown', (e) => { if (e.key === 'Enter') signIn(); }));
// ---- create account (student / teacher) -> pending request, approved by an admin ----
function stage(s) { $('#choosecard').hidden = s !== 'choose'; $('#signcard').hidden = s !== 'sign'; $('#regcard').hidden = s !== 'reg'; $('#fpcard').hidden = s !== 'fp'; $('#fpmsg').textContent = ''; $('#err').className = 'err'; $('#err').textContent = ''; $('#rmsg').textContent = ''; scrollTo(0, 0); }
const showReg = (on) => stage(on ? 'reg' : 'sign');
const ROLES = { student: ['Student', 'Username / Student No.', 'New student?'], instructor: ['Teacher', 'Username', 'New teacher?'], admin: ['Admin', 'Username', ''] };
function pickRole(r) {
  const [name, label, newTxt] = ROLES[r];
  $('#role').value = r; $('#rrole').value = r === 'instructor' ? 'instructor' : 'student';
  $('#pill').textContent = 'Signing in as ' + name; $('#rpill').textContent = name + ' account';
  $('#ulabel').textContent = label; $('#newtxt').textContent = newTxt; $('#newrow').hidden = r === 'admin'; $('#fprow').hidden = r === 'admin';
  $('#user').value = ''; $('#pass').value = ''; regRole(); stage('sign');
}
document.querySelectorAll('[data-role]').forEach((b) => (b.onclick = () => pickRole(b.dataset.role)));
$('#back').onclick = () => stage('choose');
const sayReg = (t, ok) => { const m = $('#rmsg'); m.className = ok ? 'pass' : 'err'; m.textContent = t; };
function regRole() { const s = $('#rrole').value === 'student'; $('#rstu').hidden = !s; $('#rtea').hidden = s; }
async function register() {
  sayReg('');
  if (!sb) return sayReg('Could not load Supabase. Check your internet connection and the URL/key in app.js.');
  const role = $('#rrole').value, name = $('#rname').value.trim(), mail = $('#rmail').value.trim().toLowerCase();
  const pw = $('#rpass').value, no = $('#rno').value.trim().toUpperCase();
  if (name.length < 3) return sayReg('Enter your full name.');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) return sayReg('Enter a valid email address.');
  { const pe = pwError(pw, [name, mail.split('@')[0], no]); if (pe) return sayReg(pe); }
  if (pw !== $('#rpass2').value) return sayReg('Passwords do not match.');
  if (role === 'student' && (!no || !$('#rsec').value.trim())) return sayReg('Enter your student number and section.');
  if (role === 'student' && !STUNO.test(no)) return sayReg('Student number must look like 24-53636 (2-digit year, dash, 5 digits).');
  const btn = $('#rgo'); btn.disabled = true; btn.textContent = 'Submitting…';
  try {
    const [a, b, c] = await Promise.all([
      sb.from('students').select('id').eq('username', mail),
      sb.from('instructors').select('id').eq('username', mail),
      sb.from('pending_registrations').select('id').eq('gmail', mail),
    ]);
    for (const r of [a, b, c]) if (r.error) throw r.error;
    if (a.data.length || b.data.length || c.data.length) return sayReg('An account or pending request with this email already exists.');
    if (role === 'student') {
      const [n, used, wait] = await Promise.all([
        sb.from('official_student_numbers').select('student_no').eq('student_no', no),
        sb.from('students').select('id').eq('student_no', no),
        sb.from('pending_registrations').select('id').eq('student_no', no),
      ]);
      for (const r of [n, used, wait]) if (r.error) throw r.error;
      if (!n.data.length) return sayReg('That student number is not on the official CDM list. Please contact the registrar or admin.');
      if (used.data.length || wait.data.length) return sayReg('That student number already has an account or a pending request.');
    }
    const row = { id: 'p' + Date.now(), name, gmail: mail, password: pw, role, date_requested: new Date().toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' }) };
    if (role === 'student') Object.assign(row, { student_no: no, program: $('#rprog').value.trim() || 'BS Information Technology', year: $('#ryear').value, section: $('#rsec').value.trim() });
    else Object.assign(row, { dept: $('#rdept').value.trim() || 'Information Technology', office: $('#roffice').value.trim() || 'TBA' });
    const { error } = await sb.from('pending_registrations').insert(row);
    if (error) throw error;
    await notify('New registration request', `${name} registered as ${role === 'student' ? 'a student' : 'a teacher'} and is waiting for approval.`, 'reminder', { target_role: 'admin' });
    ['rname', 'rmail', 'rpass', 'rpass2', 'rno', 'rsec', 'roffice'].forEach((id) => ($('#' + id).value = ''));
    sayReg('Request sent! You can sign in after an administrator approves your account.', true);
  } catch (e) { sayReg('Could not create account: ' + (e.message || e)); }
  finally { btn.disabled = false; btn.textContent = 'Submit request'; }
}
$('#showreg').onclick = () => { showReg(true); regRole(); };
$('#rback').onclick = () => showReg(false);
$('#rback2').onclick = () => showReg(false);
$('#rrole').onchange = regRole;
$('#rgo').onclick = register;
$('#rno').addEventListener('input', (e) => { const d = e.target.value.replace(/\D/g, '').slice(0, 7); e.target.value = d.length > 2 ? d.slice(0, 2) + '-' + d.slice(2) : d; });
// ---- show / hide password (eye button) ----
document.querySelectorAll('input[type=password]').forEach((i) => {
  const w = document.createElement('div'); w.className = 'pw'; i.before(w); w.append(i);
  const b = document.createElement('button'); b.type = 'button'; b.className = 'eye'; b.textContent = '👁️'; b.setAttribute('aria-label', 'Show password');
  b.onclick = () => { const show = i.type === 'password'; i.type = show ? 'text' : 'password'; b.textContent = show ? '👁️' : '👁️'; b.setAttribute('aria-label', show ? 'Hide password' : 'Show password'); };
  w.append(b);
});


// ---- strong password rules + live strength meter ----
const PW_RULES = [
  ['At least 8 characters', (p) => p.length >= 8],
  ['An uppercase letter (A-Z)', (p) => /[A-Z]/.test(p)],
  ['A lowercase letter (a-z)', (p) => /[a-z]/.test(p)],
  ['A number (0-9)', (p) => /\d/.test(p)],
  ['A special character (! @ # $ % ...)', (p) => /[^A-Za-z0-9\s]/.test(p)],
  ['No spaces', (p) => !/\s/.test(p)],
];
const PW_MSG = 'Password must be at least 8 characters with an uppercase letter, a lowercase letter, a number and a special character.';
const PW_COMMON = ['password', 'qwerty', '123456', 'abcdef', 'letmein', 'admin', 'welcome', 'iloveyou', 'colegio', 'montalban'];
function pwError(p, personal = []) {
  if (!PW_RULES.every(([, ok]) => ok(p))) return PW_MSG;
  const low = p.toLowerCase();
  if (PW_COMMON.some((w) => low.includes(w))) return 'That password is too easy to guess. Avoid common words like "password" or "admin".';
  if (/(.)\1{3,}/.test(p)) return 'Do not repeat the same character 4 or more times in a row.';
  const bits = personal.filter(Boolean).flatMap((x) => String(x).toLowerCase().split(/[^a-z0-9]+/)).filter((x) => x.length >= 4);
  if (bits.some((b) => low.includes(b))) return 'Your password must not contain your name, email or student number.';
  return '';
}
function pwMeter(input) {
  const host = input.closest('.pw') || input;
  let m = host.nextElementSibling;
  if (!m || !m.classList.contains('pwm')) { m = document.createElement('div'); m.className = 'pwm'; host.after(m); }
  const p = input.value;
  if (!p) { m.innerHTML = ''; return; }
  const n = PW_RULES.filter(([, ok]) => ok(p)).length, all = n === PW_RULES.length;
  const lvl = all && p.length >= 12 ? 3 : all ? 2 : n >= 4 ? 1 : 0;
  const name = ['Weak', 'Fair', 'Good', 'Strong'][lvl];
  m.innerHTML = `<div class="pwbar l${lvl}"><i></i><i></i><i></i><i></i></div><div class="pwlbl l${lvl}">Password strength: <b>${name}</b></div><ul>${PW_RULES.map(([t, ok]) => `<li class="${ok(p) ? 'ok' : ''}">${ok(p) ? '✓' : '○'} ${t}</li>`).join('')}</ul>`;
}
document.addEventListener('input', (e) => { if (['rpass', 'fppass', 'cpnew'].includes(e.target.id)) pwMeter(e.target); });

// ---- change password (profile) ----
async function changePassword() {
  const say = (t, ok) => { const m = $('#cpmsg'); m.className = ok ? 'pass' : 'err'; m.textContent = t; };
  const cur = $('#cpcur').value, nw = $('#cpnew').value, n2 = $('#cpnew2').value;
  if (!sb) return say('Could not load Supabase. Check your internet connection.');
  if (!cur) return say('Enter your current password.');
  { const pe = pwError(nw, [me && me.name, me && me.email, me && me.student_no]); if (pe) return say(pe); }
  if (nw === cur) return say('New password must be different from the current one.');
  if (nw !== n2) return say('New passwords do not match.');
  const btn = $('#cpgo'); btn.disabled = true; btn.textContent = 'Updating…';
  try {
    const { data, error } = await sb.rpc('change_password', { p_role: me.role, p_id: me.id, p_current: cur, p_new: nw });
    if (error) throw error;
    if (data === 'wrong') return say('Current password is incorrect.');
    if (data === 'weak') return say(PW_MSG);
    if (data !== 'ok') return say('Could not change the password.');
    ['cpcur', 'cpnew', 'cpnew2'].forEach((id) => ($('#' + id).value = ''));
    say('Password changed. Use your new password next time you sign in.', true);
  } catch (e) { say('Could not change password: ' + (e.message || e)); }
  finally { btn.disabled = false; btn.textContent = 'Update password'; }
}

// ---- forgot password (emailed 6-digit code) ----
let fpEmail = '';
const sayFp = (t, ok) => { const m = $('#fpmsg'); m.className = ok ? 'pass' : 'err'; m.textContent = t; };
function fpStep(n) { $('#fp1').hidden = n !== 1; $('#fp2').hidden = n !== 2; sayFp(''); }
let fpTimer;
function fpCooldown(sec) {
  clearInterval(fpTimer);
  const b = $('#fpresend'); let left = sec;
  const tick = () => { if (left > 0) { b.disabled = true; b.textContent = 'Send again in ' + left + 's'; left--; } else { clearInterval(fpTimer); b.disabled = false; b.textContent = "Didn't get a code? Send again"; } };
  tick(); fpTimer = setInterval(tick, 1000);
}
async function sendCode(resend) {
  sayFp('');
  if (!sb) return sayFp('Could not load Supabase. Check your internet connection.');
  const mail = resend === true ? fpEmail : $('#fpmail').value.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) return sayFp('Enter the email you registered with.');
  const btn = $('#fpsend'); btn.disabled = true; btn.textContent = 'Sending…';
  if (resend === true) $('#fpresend').disabled = true;
  try {
    const NOACC = 'Wrong email: no ' + $('#role').value.replace('instructor', 'teacher') + ' account is registered with this email. Please check it and try again.';
    // 1) ask the database if the email has an account (needs the email_registered() SQL function; skipped if it does not exist yet)
    try {
      const chk = await sb.rpc('email_registered', { p_email: mail, p_role: $('#role').value });
      if (!chk.error && chk.data === false) { sayFp(NOACC); if (resend === true) fpCooldown(0); return; }
    } catch (_) { /* fall through to the edge function */ }
    const { data, error } = await sb.functions.invoke('send-reset-code', { body: { email: mail, role: $('#role').value } });
    if (error) throw error;
    if (data && (data.ok === false || data.found === false || data.exists === false)) {
      const notFound = data.found === false || data.exists === false || /not\s*(found|registered|exist)|no account|invalid email/i.test(data.error || '');
      sayFp(notFound || !data.error ? NOACC : data.error); if (resend === true) fpCooldown(0); return;
    }
    fpEmail = mail; fpStep(2); $('#fpcode').value = ''; fpCooldown(60);
    sayFp('A 6-digit code was sent to ' + mail + '. It expires in 10 minutes.', true);
  } catch (e) {
    console.error('send-reset-code failed', e);
    const st = e && e.context && e.context.status;
    sayFp('Could not send the code' + (st === 404 ? ': the send-reset-code function is not deployed in Supabase yet.' : st === 401 || st === 403 ? ': Supabase rejected the request (deploy the function with --no-verify-jwt).' : st ? ' (server error ' + st + ', check the function logs).' : ': the request was blocked before reaching the function. Check that send-reset-code is deployed and that Verify JWT is turned off.'));
    if (resend === true) fpCooldown(0);
  }
  finally { btn.disabled = false; btn.textContent = 'Send code'; }
}
async function doReset() {
  sayFp('');
  const code = $('#fpcode').value.trim(), p1 = $('#fppass').value, p2 = $('#fppass2').value;
  if (!/^\d{6}$/.test(code)) return sayFp('Enter the 6-digit code from your email.');
  { const pe = pwError(p1, [fpEmail && fpEmail.split('@')[0]]); if (pe) return sayFp(pe); }
  if (p1 !== p2) return sayFp('Passwords do not match.');
  const btn = $('#fpgo'); btn.disabled = true; btn.textContent = 'Resetting…';
  try {
    const { data, error } = await sb.rpc('reset_password', { p_email: fpEmail, p_role: $('#role').value, p_code: code, p_new: p1 });
    if (error) throw error;
    if (data === 'locked') return sayFp('Too many wrong attempts. Please request a new code.');
    if (data !== 'ok') return sayFp('That code is wrong or has expired.');
    ['fpcode', 'fppass', 'fppass2'].forEach((id) => ($('#' + id).value = ''));
    stage('sign'); $('#user').value = ''; $('#pass').value = '';
    const e = $('#err'); e.className = 'pass'; e.textContent = 'Password changed! Sign in with your new password.';
  } catch (e) { sayFp('Could not reset password: ' + (e.message || e)); }
  finally { btn.disabled = false; btn.textContent = 'Reset password'; }
}
$('#showfp').onclick = () => { $('#fpmail').value = ''; stage('fp'); fpStep(1); };
$('#fpback').onclick = $('#fpback2').onclick = () => stage('sign');
$('#fpsend').onclick = () => sendCode();
$('#fpgo').onclick = doReset;
$('#fpresend').onclick = () => sendCode(true);
$('#fpmail').addEventListener('keydown', (e) => { if (e.key === 'Enter') sendCode(); });
$('#fpcode').addEventListener('input', (e) => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 6); });

// ---- on page load: if the user was signed in, go straight back to their dashboard ----
(async () => {
  const saved = readSession();
  if (!saved || !sb) return;
  me = saved.me;
  $('#login').hidden = true; // avoid a flash of the login screen
  try { await startApp(saved.tab, null); }
  catch (e) { me = null; $('#app').hidden = true; $('#login').hidden = false; stage('choose'); }
})();
