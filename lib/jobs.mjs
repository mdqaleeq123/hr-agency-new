// Live job search for the Talent Sourcer. It reads four free public sources; every result keeps its link.
//   Latvia: NVA open data (CC0), public sector vacancies, updated daily
//   Europe: Arbeitnow, jobs in offices, mostly in Germany
//   Remote: Himalayas (open to people in Latvia) and Jobicy (Europe)
import { formatKpis, today } from '../dashboard/metrics.js';

export const AREAS = ['Latvia', 'Europe', 'Remote'];
const PER_SOURCE = 20;
const NVA = 'https://data.gov.lv/dati/api/3/action/datastore_search?limit=5000&include_total=false&resource_id=7f68f6fc-a0f9-4c31-b43c-770e97a06fda&fields=Vakances_nosaukums,Alga_no,Alga_lidz,Aktualizacijas_datums,Pieteiksanas_termins,Vieta,Vakances_paplasinats_apraksts';

// "Job" can also mean a job ad, an open role, a task or the last list. These sentences do not start a search.
const OTHER = /job (?:desc|ad|post)|sourcing plan|candidate|\b(?:blocked|running|queued|overdue|finished|completed|daily) (?:jobs?|tasks?)\b|\b(?:did|have|were) (?:you|we|they)\b|\b(?:you|we|were) (?:found|got)\b|\b(?:people|persons?|someone|somebody|staff|talent) (?:for|to)\b/i;
const VERB = /\b(?:write|make|create|check|plan|score|report|count|audit|close|finish|do|what|which|how|who|why|when)\b/i;
/** Does the Boss ask for jobs on the market? "Find jobs" always does. "Show jobs" and "nurse jobs" need a job, a skill or a place. */
export function wantsJobs(text) {
  const line = text.split('\n')[0];
  if (!/\b(?:jobs?|vacanc\w*)\b/i.test(line) || OTHER.test(line)) return false;
  if (/\b(?:find|search|look)(?:ing)?\b/i.test(line)) return true;
  const { keyword, areas } = parseSearch(line);
  if (/\b(?:show|list|get|need|want|(?:are|is) there)\b/i.test(line)) return Boolean(keyword);
  return !VERB.test(line) && line.trim().split(/\s+/).length < 8 && /\b(?:jobs|vacancies)\b/i.test(line) && Boolean(keyword || areas.length < AREAS.length);
}

export function parseSearch(text) {
  const line = text.split('\n')[0];
  const found = [/latvia|\briga\b/i, /europe|\beu\b/i, /remote/i].map((re, i) => (re.test(line) ? AREAS[i] : null)).filter(Boolean);
  const keyword = line.replace(/\b(please|can you|you|your|i|do|does|did|is|are|there|how|many|which|what|last|latest|today|now|see|results?|page|found|top|best|find|search|look|(?:find|search|look)ing|show|list|get|need|want|like|could|would|will|start|run|again|another|also|then|ok|okay|hi|hello|hey|am|my|our|jobs?|vacanc\w*|roles?|live|real|new|open|latvian?|riga|europe(?:an)?|eu|remote|all|any|me|us|for|in|from|and|or|the|a|to|some|with|work)\b/gi, ' ').replace(/[^\p{L}\p{N}+#. ]/gu, ' ').replace(/(^|\s)\.+|\.+(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
  return { keyword, areas: found.length ? found : AREAS };
}

const plain = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const cell = (s) => String(s ?? '').replace(/[|\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 140);
// NVA titles are in Latvian, so common English job words are matched to Latvian word beginnings.
const LV = { accountant: 'gramatved', nurse: 'masa', teacher: 'skolotaj', driver: 'autovaditaj', hr: 'personal', recruiter: 'personal', recruitment: 'personal', 'human resources': 'personal', lawyer: 'jurist', engineer: 'inzenier', manager: 'vaditaj', doctor: 'arst',
  developer: 'programmet', programmer: 'programmet', analyst: 'analitik', cook: 'pavar', cleaner: 'apkopej', security: 'drosib', 'social worker': 'socialais darbiniek', assistant: 'palig', secretary: 'lietved', data: 'dat', project: 'projekt', specialist: 'specialist', expert: 'ekspert', electrician: 'elektrik', police: 'policij', inspector: 'inspektor', designer: 'dizainer', psychologist: 'psiholog', economist: 'ekonomist' };
const EN = { hr: ['hr', 'human resources', 'people', 'talent', 'recruit'], recruiter: ['recruit', 'talent acquisition'], developer: ['developer', 'engineer'], programmer: ['programmer', 'developer', 'engineer'] };

/** Groups of words to look for: a title fits when it has one from every group. */
export function groups(keyword, latvian) {
  let k = plain(keyword); const out = [];
  if (latvian) for (const [en, lv] of Object.entries(LV)) if (en.includes(' ') && k.includes(en)) { out.push([lv]); k = k.replace(en, ' '); }
  for (const w of k.split(/\s+/).filter(Boolean)) out.push(latvian ? [LV[w] || w] : EN[w] || [w]);
  return out;
}
const has = (title, word) => new RegExp(`(^|[^\\p{L}\\p{N}])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'u').test(title);
/** All words must fit. If nothing does, the main (last) word is enough. */
export function matching(rows, keyword, latvian = false) {
  const g = groups(keyword, latvian);
  if (!g.length) return rows;
  const title = (r) => plain(r.title).replace(/[\d.,k]+\s*[€$£]?\s*(?:\/|per\s)\s*(?:hr|h|hour)\b/g, ' '); // "$40/hr" is pay, not an HR job
  const fit = (need) => rows.filter((r) => need.every((words) => words.some((w) => has(title(r), w))));
  const all = fit(g);
  return all.length || g.length === 1 ? all : fit(g.slice(-1));
}

/** A job site is sometimes slow or busy, so it gets a second try. */
async function get(url, tries = 2) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(10000), headers: { accept: 'application/json' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch (e) { if (tries > 1) return get(url, tries - 1); throw e; }
}
const day = (v) => { const d = new Date(typeof v === 'number' ? v * 1000 : v); return Number.isNaN(+d) ? '' : d.toISOString().slice(0, 10); };

const SOURCES = [
  { name: 'NVA', area: 'Latvia', run: async (keyword) => {
    const { result } = await get(NVA);
    const rows = result.records.filter((r) => String(r.Pieteiksanas_termins).slice(0, 10) >= today()).map((r) => {
      const [from, to] = [Number(r.Alga_no), Number(r.Alga_lidz)]; const t = String(r.Vakances_nosaukums).toLowerCase();
      return { title: t.charAt(0).toUpperCase() + t.slice(1), company: 'Public sector', place: r.Vieta, salary: to ? `€${from && from !== to ? `${from}-` : ''}${to}${to < 100 ? '/hour' : '/month'}` : '', posted: String(r.Aktualizacijas_datums).slice(0, 10), url: r.Vakances_paplasinats_apraksts };
    });
    return matching(rows, keyword, true);
  } },
  { name: 'Arbeitnow', area: 'Europe', run: async (keyword) => {
    const pages = await Promise.all([1, 2].map((p) => get(`https://www.arbeitnow.com/api/job-board-api?page=${p}`)));
    return matching(pages.flatMap((p) => p.data).filter((r) => !r.remote).map((r) => ({ title: r.title, company: r.company_name, place: r.location, salary: '', posted: day(r.created_at), url: r.url })), keyword);
  } },
  { name: 'Himalayas', area: 'Remote', run: async (keyword) => {
    const pages = await Promise.all([1, 2].map((p) => get(`https://himalayas.app/jobs/api/search?country=Latvia&sort=recent&page=${p}&q=${encodeURIComponent(keyword)}`)));
    return matching(pages.flatMap((p) => p.jobs).filter((r) => !/18\+/.test(r.title)).map((r) => { const n = (r.locationRestrictions || []).length; return { title: r.title, company: r.companyName, place: n > 1 ? `Remote: Latvia and ${n - 1} other countries` : n ? 'Remote: Latvia' : 'Remote: worldwide', salary: r.maxSalary && r.salaryPeriod === 'annual' ? `${r.currency} ${r.minSalary || ''}-${r.maxSalary}/year` : '', posted: day(r.pubDate), url: r.guid }; }), keyword);
  } },
  { name: 'Jobicy', area: 'Remote', run: async (keyword) => {
    const { jobs = [] } = await get(`https://jobicy.com/api/v2/remote-jobs?count=50&geo=europe${keyword ? `&tag=${encodeURIComponent(keyword)}` : ''}`);
    return matching(jobs.map((r) => ({ title: r.jobTitle, company: r.companyName, place: `Remote: ${r.jobGeo}`, salary: '', posted: day(r.pubDate), url: r.url })), keyword);
  } },
];

export async function searchJobs({ keyword, areas }) {
  const failed = [];
  const lists = await Promise.all(SOURCES.filter((s) => areas.includes(s.area)).map(async (s) => {
    try {
      const rows = (await s.run(keyword)).filter((r) => /^https:\/\/[^\s|<>"]+$/.test(r.url)).sort((a, b) => b.posted.localeCompare(a.posted));
      const seen = new Set(); // the same job is sometimes listed twice
      return rows.filter((r) => { const k = plain(`${r.title}|${r.company}|${r.place}`); return !seen.has(k) && seen.add(k); }).slice(0, PER_SOURCE).map((r) => ({ ...r, area: s.area, source: s.name }));
    } catch (e) { console.error(`${s.name}: ${e.message}`); failed.push(s.name); return []; }
  }));
  return { failed, rows: lists.flat() };
}

/** "USD 90000-90000/year" becomes "USD 90,000 a year". It tidies lists that were saved earlier too. */
export function payText(s) {
  const m = /^(€|[A-Z]{3} )([\d.]*)-?([\d.]*)\/(\w+)$/.exec(s); if (!m) return s;
  const [, sign, from, to, unit] = m; const n = (x) => Number(x).toLocaleString('en-US', { maximumFractionDigits: 2 });
  return `${from ? '' : 'up to '}${sign}${from && to && from !== to ? `${n(from)} - ${n(to)}` : n(to || from)} ${unit === 'hour' ? 'an' : 'a'} ${unit}`;
}

const HEAD = ['Title', 'Company', 'Place', 'Salary', 'Posted', 'Area', 'Source', 'Link'];
export async function jobTask(task, note = '') {
  const search = parseSearch(task.title);
  if (note) { // what the Boss wrote after a search that found nothing counts more than the first words
    const fresh = parseSearch(note.replace(/\b(try|use|instead|only|words?)\b/gi, ' '));
    search.keyword = fresh.keyword || search.keyword; if (fresh.areas.length < AREAS.length) search.areas = fresh.areas;
  }
  if (/^(?:\p{L}\.?\s*){2,3}$/u.test(search.keyword) && /^\p{L}\.?\s+\p{L}\.?$|^(?:\p{L}\.\s*)+$/u.test(search.keyword)) return { status: 'Blocked', blockedReason: `"${search.keyword}" is a person, not a job. Press Try again and write the kind of job in the note, for example "data analyst".` };
  const { rows, failed } = await searchJobs(search);
  const what = `${search.keyword ? `"${search.keyword}" ` : ''}jobs in ${search.areas.join(', ')}`;
  const down = failed.length ? ` Not reached: ${failed.join(', ')}.` : '';
  if (!rows.length && failed.length === SOURCES.filter((s) => search.areas.includes(s.area)).length) return { status: 'Blocked', blockedReason: `No job site answered (${failed.join(', ')}), so nothing was searched. Try again later.` };
  if (!rows.length) return { status: 'Blocked', blockedReason: `I found no ${what}.${down} Press Try again and write a simpler word in the note, for example "nurse", "accountant" or "recruiter".` };
  const per = search.areas.map((a) => `${rows.filter((r) => r.area === a).length} ${a}`).join(', ');
  return { status: 'Completed', kpis: formatKpis({ jobs: rows.length }), result: `Found ${rows.length} live ${what} (${per}).${down}`,
    output: `# Live jobs: ${what}\n\n| ${HEAD.join(' | ')} |\n|${HEAD.map(() => '---').join('|')}|\n${rows.map((r) => `| ${[r.title, r.company, r.place, payText(r.salary), r.posted, r.area, r.source].map(cell).join(' | ')} | ${r.url} |`).join('\n')}\n\nSources: NVA open data (data.gov.lv), Arbeitnow, Himalayas, Jobicy. Open the link to apply.` };
}
/** The jobs in a saved list. */
export const jobRows = (output) => output.split('\n').filter((l) => l.startsWith('| ')).slice(1).map((l) => { const c = l.split(' | ').map((s) => s.replace(/^\| ?| ?\|$/g, '').trim()); return { title: c[0], company: c[1], place: c[2], salary: payText(c[3]), posted: c[4], area: c[5], source: c[6], url: c[7] }; });
