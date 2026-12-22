// What each employee can do. runRoutine() is the daily job; doTask() handles a task from the Boss.
// Both run the real scripts in scripts/agents.mjs on the files in data/.
import fs from 'node:fs';
import path from 'node:path';
import * as A from '../scripts/agents.mjs';
import { formatKpis, summary, employeeReport, EMPLOYEES, duration, nameOf } from '../dashboard/metrics.js';

const OUT = path.join(A.DATA, 'out');
const read = (f) => fs.readFileSync(path.join(OUT, f), 'utf8');
const json = (f) => JSON.parse(fs.readFileSync(path.join(A.DATA, f), 'utf8'));
const reqs = A.reqs;

/** Candidates appear as initials, and contact details are removed, in everything that leaves the data folder. */
export function redact(text) {
  let out = String(text).replace(/[\w.+-]+@[\w-]+(\.[\w-]+)*/g, '[email]').replace(/(?<![\w-])\+?\d[\d\s()-]{8,}\d(?![\w-])/g, (m) => (/^\d{4}-\d{2}-\d{2}/.test(m) ? m : '[phone]'));
  const people = [...(fs.existsSync(path.join(OUT, 'candidates.json')) ? JSON.parse(read('candidates.json')) : []), ...json('hires.json')];
  for (const { name } of people) {
    const initials = name.split(/\s+/).map((w) => w[0] + '.').join(' ');
    out = out.replaceAll(name, initials).replace(new RegExp(`\\bHi ${name.split(' ')[0]}\\b`, 'g'), 'Hi ' + initials);
  }
  return out;
}

function pipelineRows() {
  return read('pipeline.csv').trim().split('\n').slice(1).map((l) => [...l.matchAll(/"([^"]*)"/g)].map((m) => m[1]));
}
const table = (head, rows) => [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n');
const count = (re, text) => (text.match(re) || []).length;

// Each routine: run the script, then return its output text and KPIs.
const ROUTINES = {
  'resume-parser': () => {
    const r = A.resumeParser(); const c = JSON.parse(read('candidates.json'));
    return { ...r, kpis: { resumes: c.length }, output: '# Parsed resumes\n\n' + table(['Candidate', 'Location', 'Years', 'Skills'], c.map((x) => [x.name, x.location || '-', x.years_computed, x.skills.join(', ')])) };
  },
  'talent-sourcer': () => ({ ...A.talentSourcer(), kpis: { plans: reqs().length }, output: read('sourcing_plan.md') }),
  'jd-outreach-writer': () => {
    const r = A.jdWriter(); const drafts = read('outreach_drafts.md');
    return { ...r, kpis: { jds: reqs().length, outreach: count(/^### Draft/gm, drafts) }, output: reqs().map((q) => read(`jd_${q.id}.md`)).join('\n---\n\n') + '\n---\n\n' + drafts };
  },
  'pipeline-manager': () => {
    const r = A.pipelineManager(); const rows = pipelineRows();
    return { ...r, kpis: { candidates: rows.length, shortlisted: rows.filter((x) => x[3] === 'Shortlisted').length },
      output: '# Candidate pipeline\n\n' + table(['Candidate', 'Role', 'Score', 'Stage', 'Missing skills', 'Source', 'Company', 'ID'], rows.map((x) => [x[0], x[1], x[2], x[3], x[4] || 'none', x[5], x[6] || '-', x[7]])) };
  },
  'onboarding-coordinator': () => {
    const r = A.onboardingCoordinator(); const hires = json('hires.json');
    return { ...r, kpis: { onboarding: hires.length }, output: hires.map((h) => read(`onboarding_${h.name.replace(/\s+/g, '_')}.md`)).join('\n---\n\n') };
  },
  'hr-analyst': () => {
    const r = A.hrAnalyst(); const { metrics: m, flags } = JSON.parse(read('funnel_metrics.json'));
    return { ...r, kpis: { candidates: m.candidates, shortlisted: m.shortlisted, flags: flags.length },
      output: `# Hiring funnel\n\n- Candidates: ${m.candidates}\n- Shortlisted: ${m.shortlisted} (${m.shortlist_rate_pct}%)\n- Screening: ${m.screening}\n- Talent pool: ${m.talent_pool}\n\n## Bottlenecks\n${flags.map((f) => '- ' + f).join('\n') || '- none'}` };
  },
  'compliance-auditor': () => { const r = A.complianceAuditor(); const text = read('audit_report.md'); return { ...r, kpis: { issues: text.includes('No issues found') ? 0 : count(/^- /gm, text) }, output: text }; },
};
const NEEDS = { 'jd-outreach-writer': ['resume-parser'], 'pipeline-manager': ['resume-parser'], 'hr-analyst': ['resume-parser', 'pipeline-manager'], 'compliance-auditor': ['resume-parser', 'jd-outreach-writer'] };

export function runRoutine(id) {
  for (const n of NEEDS[id] || []) ROUTINES[n]();
  const r = ROUTINES[id]();
  return { summary: redact(r.task), status: r.status, kpis: formatKpis(r.kpis), output: redact(r.output) };
}

// ---------- Tasks from the Boss ----------
const NUMBERS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const PLATFORM = /\b(linkedin|facebook|instagram|twitter|x\.com|tiktok)\b/i;
const NICE = { linkedin: 'LinkedIn', facebook: 'Facebook', instagram: 'Instagram', twitter: 'X', 'x.com': 'X', tiktok: 'TikTok' };
const isPost = (t) => PLATFORM.test(t) || (/\bposts?\b/i.test(t) && !/\bjob posts?\b/i.test(t));

const CAN = {
  'talent-sourcer': ['a live job search ("Find nurse jobs in Latvia") or a sourcing plan for the open roles', /sourc|search|boolean|channel|lead|prospect|find|research/i],
  'resume-parser': ['parsing the resumes in the resume folder', /resume|cv\b|cvs\b|parse|extract/i],
  'jd-outreach-writer': ['up to 5 social posts, job descriptions, or outreach drafts', /post|social|job desc|\bjds?\b|job ad|outreach|draft|write|content|linkedin/i],
  'pipeline-manager': ['scoring and ranking candidates', /pipeline|score|rank|stage|shortlist|candidate|match/i],
  'onboarding-coordinator': ['a 30/60/90 day onboarding plan', /onboard|new hire|30.?60|checklist|first day/i],
  'hr-analyst': ['hiring numbers and bottlenecks', /metric|funnel|number|bottleneck|analy|kpi|report|rate|statistic/i],
  'compliance-auditor': ['a data quality and biased wording check', /audit|bias|compliance|quality|duplicate|check|verify|gdpr/i],
};

function writePosts(text) {
  const m = text.match(/\b(\d+|an?|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:[\w-]+\s+){0,3}?posts?\b/i);
  const n = m ? Number(m[1]) || NUMBERS[m[1].toLowerCase()] : 1;
  if (n > 5) return blocked(`I can write up to 5 different posts from my templates, and this asks for ${n}. Retry with 5 or fewer, or switch on the AI model.`);
  const platform = NICE[text.match(PLATFORM)?.[1].toLowerCase()] || 'LinkedIn';
  const topic = (text.match(/\b(?:about|on|for|regarding)\s+(?!linkedin|facebook|instagram|twitter|tiktok)(.+)/i)?.[1] || 'our open roles').split(/[\n.]/)[0].trim();
  const roles = reqs().map((r) => `${r.title} (${r.location})`).join(' and ');
  const ideas = [
    `Announcement: ${topic}\n\nWe have news to share about ${topic}. If hiring takes up too much of your week, this is for you.\n\nWhat would you want it to solve first? Tell us in the comments.\n\n#HR #Hiring`,
    `A question for hiring managers\n\nHow many hours did your team spend sorting resumes last week? That question is why we are talking about ${topic}.\n\nSend us a message if you would like to see how it works.\n\n#Recruitment #HRTech`,
    `Behind the scenes\n\nOur team sources, screens, checks for biased wording and plans onboarding as one process. ${topic.charAt(0).toUpperCase() + topic.slice(1)} is built on that same process.\n\nFollow us to see the next step.\n\n#PeopleOps #Hiring`,
    `Now hiring\n\nWe are looking for: ${roles}. We review every application on skills and experience.\n\nThis is also a good moment to look at ${topic}.\n\n#Jobs #Careers`,
    `Three things to ask before you hire\n\n1. Which skills are truly required?\n2. Is the job description free of biased wording?\n3. Is there a plan for the first 90 days?\n\nWe had these in mind for ${topic}.\n\n#HiringTips #HR`,
  ];
  return { status: 'Completed', result: `Wrote ${n} ${platform} post draft${n > 1 ? 's' : ''} about ${topic}. Held for your approval, not published.`, kpis: formatKpis({ posts: n, platform }),
    output: `# ${platform} post drafts (HELD - not published)\n\n` + ideas.slice(0, n).map((p, i) => `## Draft ${i + 1}\n\n${p}`).join('\n\n---\n\n') };
}
const blocked = (blockedReason) => ({ status: 'Blocked', blockedReason });

/** Does a task without an AI model, or says clearly why it cannot. */
export function doTask(agent, task) {
  const text = `${task.title}\n${task.description}`;
  if (agent === 'jd-outreach-writer' && isPost(text)) return writePosts(text);
  const [ability, match] = CAN[agent];
  if (!match.test(text)) return blocked(`This is outside what I can do without the AI model. I can do: ${ability}. Add a note and retry, or give it to another employee.`);
  const wanted = [...text.matchAll(/REQ-\d+/gi)].map((m) => m[0].toUpperCase());
  const unknown = wanted.filter((id) => !reqs().some((r) => r.id === id));
  if (unknown.length) return blocked(`There is no open role ${unknown.join(', ')}. Open roles: ${reqs().map((r) => r.id).join(', ')}.`);
  const r = runRoutine(agent);
  if (r.status === 'failed') return blocked(r.summary);
  return { status: 'Completed', result: r.summary, kpis: r.kpis, output: r.output };
}

/** Which employee should the Project Manager give this to? */
export function pickEmployee(text) {
  if (isPost(text)) return 'jd-outreach-writer';
  const order = ['onboarding-coordinator', 'compliance-auditor', 'jd-outreach-writer', 'resume-parser', 'pipeline-manager', 'talent-sourcer', 'hr-analyst'];
  const scored = order.map((id) => [id, (text.match(new RegExp(CAN[id][1].source, 'gi')) || []).length]).sort((a, b) => b[1] - a[1]);
  return scored[0][1] ? scored[0][0] : null;
}

export function statusReport(tasks) {
  const s = summary(tasks, 'today'); const w = summary(tasks, 'week');
  return { status: 'Completed', result: `Status report: ${s.completed} completed today, ${s.running} in progress, ${s.queued} queued, ${s.blocked} blocked`, kpis: '',
    output: `# Agency status report\n\n- Completed today: ${s.completed}\n- Completed this week: ${w.completed}\n- In progress: ${s.running}\n- Queued: ${s.queued}\n- Blocked: ${s.blocked}\n- Overdue: ${s.overdue}\n\n` +
      table(['Employee', 'Done today', 'Done this week', 'Pending', 'Blocked', 'Average time (week)'], EMPLOYEES.map(({ id }) => { const a = employeeReport(tasks, id, 'today'); const b = employeeReport(tasks, id, 'week'); return [nameOf(id), a.completed, b.completed, a.pending, a.blocked, duration(b.averageSeconds)]; })) };
}

export const openRoles = () => reqs();
export const roleText = (id) => fs.readFileSync(path.join(A.ROOT, 'employees', id, 'ROLE.md'), 'utf8');
