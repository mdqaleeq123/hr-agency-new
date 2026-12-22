// The one place where numbers are calculated. The dashboard (browser) and the Project Manager
// chat (server) both import this file, so their answers always match each other and the sheet.
export const TZ = 'Europe/Riga';
export const STATUSES = ['Queued', 'In Progress', 'Blocked', 'Completed'];
export const PRIORITIES = ['High', 'Medium', 'Low'];

export const EMPLOYEES = [
  { id: 'hr-chief-of-staff', name: 'Project Manager', role: 'Chief of Staff: assigns and audits the team', schedule: 'Weekdays, last', alias: /project manager|chief of staff|\bpm\b/i },
  { id: 'talent-sourcer', name: 'Talent Sourcer', role: 'Lead researcher: plans where to find candidates', schedule: 'Weekdays', alias: /talent sourcer|sourcer|sourcing|lead researcher|researcher/i },
  { id: 'resume-parser', name: 'Resume Parser', role: 'Turns resumes into candidate records', schedule: 'Weekdays', alias: /resume parser|cv parser|data parser/i },
  { id: 'jd-outreach-writer', name: 'Content Writer', role: 'Job descriptions, posts and outreach drafts', schedule: 'Weekdays', alias: /content writer|copywriter|jd writer|outreach writer|\bwriter\b/i },
  { id: 'pipeline-manager', name: 'Pipeline Manager', role: 'Scores candidates and moves them through stages', schedule: 'Weekdays', alias: /pipeline manager|campaign builder/i },
  { id: 'onboarding-coordinator', name: 'Onboarding Coordinator', role: '30/60/90 day plans for new hires', schedule: 'Weekdays', alias: /onboarding coordinator|onboarding/i },
  { id: 'hr-analyst', name: 'HR Analyst', role: 'Hiring numbers and bottlenecks', schedule: 'Weekdays', alias: /hr analyst|performance analyst|analyst/i },
  { id: 'compliance-auditor', name: 'Compliance Auditor', role: 'Checks data quality and biased wording', schedule: 'Weekdays', alias: /compliance auditor|technical auditor|auditor|compliance/i },
];
export const nameOf = (id) => EMPLOYEES.find((e) => e.id === id)?.name || id;
export const findEmployee = (text) => EMPLOYEES.find((e) => e.alias.test(text)) || null;

// sum: add up every task. latest: a repeated count of the same thing, so only the newest one is right.
export const KPIS = {
  posts: ['Post drafts written', 'sum'], outreach: ['Outreach drafts held', 'latest'], jds: ['Job descriptions', 'latest'],
  resumes: ['Resumes parsed', 'latest'], candidates: ['Candidates scored', 'latest'], shortlisted: ['Shortlisted', 'latest'],
  jobs: ['Live jobs found', 'latest'], plans: ['Roles with a sourcing plan', 'latest'], onboarding: ['Onboarding plans', 'latest'], flags: ['Bottlenecks flagged', 'latest'],
  issues: ['Data issues found', 'latest'], delegated: ['Tasks delegated', 'sum'],
};

const parts = new Intl.DateTimeFormat('sv-SE', { timeZone: TZ, dateStyle: 'short', timeStyle: 'medium' });
// The offset is +02:00 in winter and +03:00 in summer, so it is worked out for each moment.
export const iso = (d = new Date()) => {
  const local = parts.format(d).replace(' ', 'T'); const h = Math.round((Date.parse(local + 'Z') - Math.floor(d / 1000) * 1000) / 3600000);
  return `${local}+${String(h).padStart(2, '0')}:00`;
};
/** The Riga day of a saved time. Older rows were saved with another offset. */
export const dayOf = (v) => { const s = String(v || ''); const d = new Date(s); return s.length > 10 && !Number.isNaN(+d) ? iso(d).slice(0, 10) : s.slice(0, 10); };
/** Sorts saved times, newest first, also when their offsets differ. */
export const newest = (a, b) => (Date.parse(b) || 0) - (Date.parse(a) || 0);
export const today = (now = new Date()) => iso(now).slice(0, 10);
export const addDays = (day, n) => { const d = new Date(day + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const weekStart = (day) => addDays(day, -((new Date(day + 'T00:00:00Z').getUTCDay() + 6) % 7)); // Monday

/** The day range of a report: 'today', 'week' (Monday to now) or 'all'. */
export function range(period, now = new Date()) {
  const t = today(now);
  return period === 'today' ? [t, t] : period === 'week' ? [weekStart(t), t] : ['', '9999'];
}
const inside = (day, [from, to]) => day && day >= from && day <= to;

export const isOpen = (t) => t.status === 'Queued' || t.status === 'In Progress';
export const isOverdue = (t, now = new Date()) => Boolean(t.deadline) && t.status !== 'Completed' && t.deadline < today(now);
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
  const current = mine.find((t) => t.status === 'In Progress') || null;
  return { id, name: nameOf(id), completed: done.length, pending: mine.filter(isOpen).length, blocked: mine.filter((t) => t.status === 'Blocked').length,
    averageSeconds: averageSeconds(done), kpis: kpiTotals(done), current, active: Boolean(current),
    next: mine.find((t) => t.status === 'Queued') || null, outputsToday: completedIn(mine, range('today', now)).length,
    last: completedIn(mine, range('all')).sort((a, b) => newest(a.completedAt, b.completedAt))[0] || null };
}

export function dailyCompleted(tasks, days = 14, now = new Date()) {
  const t = today(now);
  return Array.from({ length: days }, (_, i) => addDays(t, i - days + 1)).map((day) => ({ day, count: completedIn(tasks, [day, day]).length }));
}

/** Post drafts per platform for the given tasks. */
export function postsByPlatform(tasks) {
  const out = {};
  for (const t of tasks) { const k = parseKpis(t.kpis); if (Number(k.posts)) { const p = k.platform || 'Unspecified'; out[p] = (out[p] || 0) + Number(k.posts); } }
  return out;
}

/** One row per task that wrote post drafts. `published` counts the posts the Boss has put online. */
export const postRows = (tasks) => tasks.filter((t) => t.status === 'Completed' && Number(parseKpis(t.kpis).posts)).map((t) => {
  const k = parseKpis(t.kpis);
  return { id: t.id, title: t.title, platform: k.platform || 'Unspecified', drafts: Number(k.posts), written: t.completedAt, published: Number(k.published) || 0, publishedAt: k.publishedAt || '', links: Number(k.published) ? t.result.match(/https?:\/\/\S+/g) || [] : [] };
});
export const publishedIn = (tasks, r) => postRows(tasks).filter((p) => p.published && inside(dayOf(p.publishedAt), r));
export const waitingPosts = (tasks) => postRows(tasks).filter((p) => !p.published);
