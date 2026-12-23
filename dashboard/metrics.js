// The one place where numbers are calculated. The dashboard (browser) and the Project Manager
// chat (server) both import this file, so their answers always match each other and the sheet.
export const TZ = 'Europe/Riga';
export const STATUSES = ['Queued', 'In Progress', 'Blocked', 'Completed'];
export const PRIORITIES = ['High', 'Medium', 'Low'];

export const EMPLOYEES = [
  { id: 'hr-chief-of-staff', name: 'Project Manager', short: 'PM', role: 'Chief of Staff: assigns and audits the team', schedule: 'Weekdays, last', alias: /project manager|chief of staff|\bpm\b/i },
  { id: 'talent-sourcer', name: 'Talent Sourcer', short: 'TS', role: 'Lead researcher: finds live jobs, plans where to find people', schedule: 'Weekdays', alias: /talent sourcer|sourcer|sourcing|lead researcher|researcher/i },
  { id: 'resume-parser', name: 'Resume Parser', short: 'RP', role: 'Turns resumes into candidate records', schedule: 'Weekdays', alias: /resume parser|cv parser|data parser/i },
  { id: 'jd-outreach-writer', name: 'Content Writer', short: 'CW', role: 'Job ads, social posts and messages to candidates', schedule: 'Weekdays', alias: /content writer|copywriter|jd writer|outreach writer|\bwriter\b/i },
  { id: 'pipeline-manager', name: 'Pipeline Manager', short: 'PI', role: 'Scores candidates and moves them through stages', schedule: 'Weekdays', alias: /pipeline manager|campaign builder/i },
  { id: 'onboarding-coordinator', name: 'Onboarding Coordinator', short: 'OC', role: 'Plans the first 90 days of new hires', schedule: 'Weekdays', alias: /onboarding coordinator|onboarding/i },
  { id: 'hr-analyst', name: 'HR Analyst', short: 'HA', role: 'Hiring numbers, and what to do about them', schedule: 'Weekdays', alias: /hr analyst|performance analyst|analyst/i },
  { id: 'compliance-auditor', name: 'Compliance Auditor', short: 'CA', role: 'Checks the data and the wording of job ads', schedule: 'Weekdays', alias: /compliance auditor|technical auditor|auditor|compliance/i },
];
/** Who gave the task, as shown to people. The Google Sheet keeps the word "Boss". */
export const giverOf = (t) => (t.assignedBy === 'Boss' ? 'Abdul' : t.assignedBy);
export const nameOf = (id) => EMPLOYEES.find((e) => e.id === id)?.name || id;
/** The employees named in a text, in that order. A full name wins over a loose word such as "onboarding". */
export function findEmployees(text) {
  const named = (word) => EMPLOYEES.map((e) => [text.search(word(e)), e]).filter(([i]) => i >= 0).sort((a, b) => a[0] - b[0]).map(([, e]) => e);
  const full = named((e) => new RegExp(e.name, 'i'));
  return full.length ? full : named((e) => e.alias);
}
export const findEmployee = (text) => findEmployees(text)[0] || null;

// sum: add up every task. latest: a repeated count of the same thing, so only the newest one is right.
export const KPIS = {
  posts: ['Post drafts written', 'sum'], outreach: ['Messages to candidates drafted', 'latest'], jds: ['Job ads in the newest draft', 'latest'],
  resumes: ['Resumes read', 'latest'], candidates: ['Candidates scored', 'latest'], shortlisted: ['Shortlisted', 'latest'],
  jobs: ['Live jobs found', 'latest'], plans: ['Roles in the newest sourcing plan', 'latest'], onboarding: ['People in the newest onboarding plan', 'latest'], flags: ['Hiring problems found', 'latest'],
  issues: ['Data and wording problems', 'latest'], delegated: ['Tasks handed over', 'sum'], audited: ['Employees checked', 'latest'],
};

const parts = new Intl.DateTimeFormat('sv-SE', { timeZone: TZ, dateStyle: 'short', timeStyle: 'medium' });
// The offset is +02:00 in winter and +03:00 in summer, so it is worked out for each moment.
export const iso = (d = new Date()) => {
  const local = parts.format(d).replace(' ', 'T'); const h = Math.round((Date.parse(local + 'Z') - Math.floor(d / 1000) * 1000) / 3600000);
  return `${local}+${String(h).padStart(2, '0')}:00`;
};
const days = new Map(); // every saved time is worked out once, because the date format is slow
/** The Riga day of a saved time. Older rows were saved with another offset. */
export function dayOf(v) {
  const s = String(v || ''); if (s.length <= 10) return s;
  if (!days.has(s)) { const d = new Date(s); days.set(s, Number.isNaN(+d) ? s.slice(0, 10) : iso(d).slice(0, 10)); }
  return days.get(s);
}
/** Sorts saved times, newest first, also when their offsets differ. */
export const newest = (a, b) => (Date.parse(b) || 0) - (Date.parse(a) || 0);
export const today = (now = new Date()) => iso(now).slice(0, 10);
export const addDays = (day, n) => { const d = new Date(day + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const weekStart = (day) => addDays(day, -((new Date(day + 'T00:00:00Z').getUTCDay() + 6) % 7)); // Monday

export const PERIODS = { today: 'today', yesterday: 'yesterday', week: 'this week', lastweek: 'last week', month: 'this month', lastmonth: 'last month', all: 'in total' };
/** The first and last day of a period. A week is Monday to Sunday. A period can also be one day: '2026-12-21'. */
export function range(period, now = new Date()) {
  if (/^\d{4}-/.test(period)) return [period, period];
  const t = today(now); const monday = weekStart(t); const first = `${t.slice(0, 8)}01`; const before = addDays(first, -1);
  return { today: [t, t], yesterday: [addDays(t, -1), addDays(t, -1)], week: [monday, addDays(monday, 6)], lastweek: [addDays(monday, -7), addDays(monday, -1)], month: [first, t], lastmonth: [`${before.slice(0, 8)}01`, before] }[period] || ['', '9999'];
}
export const inside = (day, [from, to]) => day && day >= from && day <= to;
/** A day that really exists, as YYYY-MM-DD, or ''. A person may type 25.12.2026 in the Sheet. */
export function realDay(v) {
  const s = String(v ?? '').trim(); const m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/); const y = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  const day = m ? [m[3], m[2], m[1]] : y ? y.slice(1) : null; if (!day) return '';
  const text = day.map((x) => x.padStart(2, '0')).join('-'); const d = new Date(text + 'T00:00:00Z');
  return !Number.isNaN(+d) && d.toISOString().slice(0, 10) === text ? text : '';
}
/** A saved time. "22.12.2026 14:00", typed by hand, is read too; anything else becomes ''. */
function realTime(v) {
  const s = String(v ?? '').trim(); if (/^\d{4}-\d{2}-\d{2}T/.test(s) && !Number.isNaN(Date.parse(s))) return s;
  const [date, time] = s.split(/[ ,T]+/); const day = realDay(date); if (!day) return '';
  return `${day}T${/^\d{1,2}:\d{2}/.test(time || '') ? time.slice(0, 5).padStart(5, '0') : '12:00'}:00${iso(new Date(day + 'T12:00:00Z')).slice(-6)}`;
}
/** One row of the ledger, read so that a typing mistake in the Sheet never stops the site. */
export const readTask = (t) => ({ ...t, deadline: realDay(t.deadline), timestamp: realTime(t.timestamp), startedAt: realTime(t.startedAt), completedAt: realTime(t.completedAt) });
const isWeekend = (day) => new Date(day + 'T00:00:00Z').getUTCDay() % 6 === 0;
/** The working day before this one: Friday for a Monday. */
export function workdayBefore(day) { let d = addDays(day, -1); while (isWeekend(d)) d = addDays(d, -1); return d; }
/** '2026-12-22' becomes 'Tuesday 22 December', or 'Tue 22 Dec' when short. */
export const dayText = (day, long = false) => (!realDay(day) ? String(day || '') : new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: long ? 'long' : 'short', day: 'numeric', month: long ? 'long' : 'short' }).format(new Date(day + 'T00:00:00Z')).replace(',', ''));

export const isOpen = (t) => t.status === 'Queued' || t.status === 'In Progress';
export const isOverdue = (t, now = new Date()) => Boolean(t.deadline) && t.status !== 'Completed' && t.deadline < today(now);
/** Waiting for 2 minutes or working for 10: the employee was interrupted. After 10 minutes the Sheet lets the task be picked up again. */
export const isStuck = (t, now = Date.now()) => (t.status === 'Queued' ? now - Date.parse(t.timestamp) > 120000 : t.status === 'In Progress' && now - Date.parse(t.startedAt) > 600000);
export const completedIn = (tasks, r) => tasks.filter((t) => t.status === 'Completed' && inside(dayOf(t.completedAt), r));

export function parseKpis(text) {
  return Object.fromEntries(String(text || '').split(';').map((p) => p.split('=').map((s) => s.trim())).filter((p) => p.length === 2 && p[0]));
}
export const formatKpis = (o) => Object.entries(o || {}).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => `${k}=${v}`).join('; ');

export function kpiTotals(tasks) {
  const out = {};
  for (const t of [...tasks].sort((a, b) => newest(b.completedAt, a.completedAt))) {
    const k = parseKpis(t.kpis);
    for (const [key, [, mode]] of Object.entries(KPIS)) if (k[key] !== undefined) out[key] = mode === 'sum' ? (out[key] || 0) + Number(k[key]) : Number(k[key]);
  }
  return out;
}

export function averageSeconds(tasks) {
  const secs = tasks.map((t) => (Date.parse(t.completedAt) - Date.parse(t.startedAt || t.timestamp)) / 1000).filter((s) => s >= 0);
  return secs.length ? secs.reduce((a, b) => a + b, 0) / secs.length : null;
}
export function duration(s) {
  if (s === null || Number.isNaN(s)) return 'n/a';
  if (s < 1) return 'under 1 sec';
  if (s < 90) return `${Math.round(s)} sec`;
  if (s < 5400) return `${Math.round(s / 60)} min`;
  return `${(s / 3600).toFixed(1)} hours`;
}

export function summary(tasks, period = 'today', now = new Date()) {
  const done = completedIn(tasks, range(period, now));
  const count = (s) => tasks.filter((t) => t.status === s).length;
  return { completed: done.length, queued: count('Queued'), running: count('In Progress'), blocked: count('Blocked'),
    overdue: tasks.filter((t) => isOverdue(t, now)).length, published: publishedIn(tasks, range(period, now)).reduce((n, p) => n + p.published, 0), averageSeconds: averageSeconds(done), kpis: kpiTotals(done) };
}

export function employeeReport(tasks, id, period = 'today', now = new Date()) {
  const mine = tasks.filter((t) => t.agent === id);
  const done = completedIn(mine, range(period, now));
  const current = mine.find((t) => t.status === 'In Progress' && !isStuck(t, now)) || null;
  return { id, name: nameOf(id), completed: done.length, pending: mine.filter(isOpen).length, blocked: mine.filter((t) => t.status === 'Blocked').length,
    averageSeconds: averageSeconds(done), kpis: kpiTotals(done), current, active: Boolean(current),
    next: mine.find((t) => t.status === 'Queued') || null, outputsToday: completedIn(mine, range('today', now)).length,
    last: completedIn(mine, range('all')).reverse().sort((a, b) => newest(a.completedAt, b.completedAt))[0] || null };
}

export function dailyCompleted(tasks, days = 14, now = new Date()) {
  const t = today(now);
  return Array.from({ length: days }, (_, i) => addDays(t, i - days + 1)).map((day) => ({ day, count: completedIn(tasks, [day, day]).length }));
}

/** Post drafts per platform for the given tasks. */
export function postsByPlatform(tasks) {
  const out = {};
  for (const t of tasks) { const k = parseKpis(t.kpis); const names = (k.platform || 'Unspecified').split(/, | and /).flatMap((p) => { const m = p.match(/^(\d+) (.+)/); return m ? Array(Number(m[1])).fill(m[2]) : [p]; }); for (let i = 0; i < Number(k.posts || 0); i++) { const p = names[i % names.length]; out[p] = (out[p] || 0) + 1; } } // the writer gives the platforms their drafts in turn
  return out;
}

/** "3 LinkedIn and 2 Facebook" without the numbers. */
const platformText = (s) => (s || 'Unspecified').replace(/\b\d+ /g, '');
/** One row per task that wrote post drafts. `published` counts the posts the Boss has put online. */
export const postRows = (tasks) => tasks.filter((t) => t.status === 'Completed' && Number(parseKpis(t.kpis).posts)).map((t) => {
  const k = parseKpis(t.kpis);
  return { id: t.id, title: t.title, platform: platformText(k.platform), drafts: Number(k.posts), written: t.completedAt, published: Number(k.published) || 0, publishedAt: k.publishedAt || '', links: Number(k.published) ? (t.result.split(/ Published \d+: /)[1] || '').match(/https?:\/\/\S+/g) || [] : [] };
});
/** The posts that went online in a period. `publishedAt` has one time for each link; an older row has one time for all. */
export const publishedIn = (tasks, r) => postRows(tasks).flatMap((p) => {
  const times = p.publishedAt.split(','); const which = Array.from({ length: p.published }, (_, i) => i).filter((i) => inside(dayOf(times[i] || times[0]), r));
  return which.length ? [{ ...p, published: which.length, links: which.map((i) => p.links[i]).filter(Boolean), publishedAt: which.map((i) => times[i] || times[0]).sort(newest)[0] }] : [];
});
export const waitingPosts = (tasks) => postRows(tasks).filter((p) => !p.published);
/** The newest data check and the newest hiring numbers, when they found something to solve. */
export const toRead = (tasks) => ['issues', 'flags'].map((k) => ({ k, t: tasks.filter((t) => t.status === 'Completed' && parseKpis(t.kpis)[k] !== undefined).at(-1) })).filter(({ k, t }) => t && Number(parseKpis(t.kpis)[k]) > 0).map(({ t }) => t);

// ---------- The daily run ----------
const PM = 'hr-chief-of-staff';
/** The Project Manager's row of the newest daily run. */
export const lastRun = (tasks) => tasks.filter((t) => t.agent === PM && t.assignedBy === 'Schedule').sort((a, b) => newest(a.timestamp, b.timestamp))[0] || null;
/** When Vercel starts the next one: weekdays from 12:00 UTC, up to an hour later (see vercel.json). */
export function nextRun(now = new Date(), tasks = null) {
  const d = new Date(now); d.setUTCHours(12, 0, 0, 0);
  if (tasks && d <= now && now - d < 3600000 && d.getUTCDay() % 6 && dayOf(lastRun(tasks)?.timestamp) !== today(now)) return iso(d); // it may still start
  while (d <= now || d.getUTCDay() % 6 === 0) d.setUTCDate(d.getUTCDate() + 1);
  return iso(d);
}

// ---------- Words for a report ----------
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
export const and = (list) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : String(list[0] ?? ''));
/** Employees by finished tasks, best first. */
export const ranking = (tasks, period = 'today', now = new Date()) => EMPLOYEES.map((e) => employeeReport(tasks, e.id, period, now)).sort((a, b) => b.completed - a.completed);
/** Two or three sentences for the Boss. The reports page, the chat and the Project Manager's report share them. */
export function story(tasks, period = 'today', now = new Date()) {
  const s = summary(tasks, period, now); const ranked = ranking(tasks, period, now); const best = ranked.filter((r) => r.completed && r.completed === ranked[0].completed);
  const out = [s.completed ? `The team finished ${plural(s.completed, 'task')}.` : 'No task was finished.'];
  if (best.length && best.length < 4) out.push(`${and(best.map((r) => `the ${r.name}`)).replace(/^t/, 'T')} finished the most (${ranked[0].completed}${best.length > 1 ? ' each' : ''}).`);
  else if (best.length && s.completed) out.push(`${ranked.filter((r) => r.completed).length} of ${EMPLOYEES.length} employees finished work.`);
  const overdue = tasks.filter((t) => isOverdue(t)).length; // "right now", also in the report of an earlier day
  const waiting = [s.blocked && `${plural(s.blocked, 'task')} ${s.blocked === 1 ? 'is' : 'are'} blocked`, overdue && `${overdue} ${overdue === 1 ? 'is' : 'are'} overdue`].filter(Boolean);
  out.push(waiting.length ? `Right now ${and(waiting)}.` : 'Nothing is blocked or overdue.');
  return out.join(' ');
}
