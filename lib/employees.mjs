// What each employee can do. runRoutine() is the daily job; doTask() handles a task from the Boss.
// Both use the real work in scripts/agents.mjs (and posts.mjs) on the files in data/.
import fs from 'node:fs';
import path from 'node:path';
import * as A from '../scripts/agents.mjs';
import { isPost, writePosts } from './posts.mjs';
import { noteOf } from './parse.mjs';
import { initials } from './hiring.mjs';
import { formatKpis, summary, employeeReport, EMPLOYEES, KPIS, duration, nameOf, isOverdue, waitingPosts, toRead, completedIn, range, today, dayText, story, and, plural } from '../dashboard/metrics.js';

const { table, dateText } = A;
const reqs = A.reqs;

/** Candidates appear as initials, and contact details are removed, in everything that leaves the data folder. */
export function redact(text) {
  const phone = (m) => (/^\d{4}-\d{2}-\d{2}/.test(m) || /^\d{2,6} ?- ?\d{2,6}$/.test(m) ? m : '[phone]'); // a date or a pay range is not a phone number
  let out = String(text).replace(/[\w.+-]+@[\w-]+(\.[\w-]+)*/g, '[email]').replace(/(?<![\w-])\+?\d[\d\s()-]{8,}\d(?![\w-])/g, phone);
  const file = path.join(A.DATA, 'out', 'candidates.json');
  const people = [...(fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : []), ...A.hires()];
  for (const { name } of people) out = out.replaceAll(name, name.split(/\s+/).map((w) => w[0] + '.').join(' '));
  return out;
}

// Each routine gets what the task is about: { roles, text, ids } (the daily run: everything) and returns its document and KPIs.
const ROUTINES = {
  'resume-parser': () => { const r = A.resumeParser(); return { ...r, kpis: { resumes: r.count } }; },
  'talent-sourcer': ({ roles }) => ({ ...A.talentSourcer(roles), kpis: { plans: roles.length } }),
  'jd-outreach-writer': ({ roles, text }) => {
    const messages = /outreach|message|email|contact/i.test(text); const ads = /\bjobs?\b|\bjds?\b|\bads?\b|advert|description/i.test(text);
    const r = A.jdWriter(roles, messages === ads ? {} : { ads, messages });
    return { ...r, kpis: { ...(messages && !ads ? {} : { jds: roles.length }), ...(ads && !messages ? {} : { outreach: r.messages }) } };
  },
  'pipeline-manager': ({ ids }) => { const r = A.pipelineManager(ids); return { ...r, kpis: { candidates: r.people.length, shortlisted: r.people.filter((c) => c.stage === 'Shortlisted').length } }; },
  'onboarding-coordinator': ({ roles, text, ids }) => {
    const named = A.hires().filter((h) => ids.includes(h.id));
    const r = A.onboardingCoordinator({ ...(named.length ? { people: named } : text && roles.length < reqs().length ? { roles } : {}), welcome: /welcome|message|email/i.test(text) });
    return { ...r, kpis: { onboarding: named.length || (roles.length < reqs().length ? A.hires().filter((h) => roles.some((x) => x.id === h.req)).length : A.hires().length) } };
  },
  'hr-analyst': () => A.hrAnalyst(),
  'compliance-auditor': () => { const r = A.complianceAuditor(); return { ...r, kpis: { issues: r.issues } }; },
};

export function runRoutine(id, { roles = reqs(), text = '', ids = [] } = {}) {
  if (id !== 'resume-parser') A.resumeParser(); // the others read the newest list of candidates
  const r = ROUTINES[id]({ roles, text, ids });
  return { summary: redact(r.task), status: r.status, kpis: formatKpis(r.kpis), output: redact(r.text) };
}

// ---------- Tasks from the Boss ----------
// What I can do, an example the Boss can type, and the words that belong to it.
const CAN = {
  'talent-sourcer': ['search live jobs and plan where to find people', 'Make a sourcing plan for {role}', /sourc|search|boolean|channel|lead|prospect|find|research/i],
  'resume-parser': ['read the resumes and list what is in them', 'Read all resumes', /resume|cv\b|cvs\b|parse|extract/i],
  'jd-outreach-writer': ['write social posts, job ads and messages to candidates', 'Write 3 LinkedIn posts about our new service', /post|social|job desc|\bjds?\b|job ad|outreach|draft|write|content|linkedin/i],
  'pipeline-manager': ['score candidates and put them in order', 'Score all candidates', /pipeline|score|rank|stage|shortlist|candidate|match/i],
  'onboarding-coordinator': ['plan the first 90 days of a new person', 'Make an onboarding plan for {role}', /onboard|new hire|30.?60|checklist|first (?:day|week|90)|welcome|\bplan for (?:the )?[a-z]\. ?[a-z]\b/i],
  'hr-analyst': ['count candidates and show where hiring is slow', 'Report the hiring numbers', /metric|funnel|number|bottleneck|analy|kpi|report|rate|statistic|count\b|how many/i],
  'compliance-auditor': ['check the data and the wording of job ads', 'Check all records and job ads', /audit|bias|compliance|quality|duplicate|check|verify|gdpr/i],
};
// Work that sounds like ours, but that nobody here can do. Without this list the wrong document would count as done.
const CANNOT = [
  /\breject(?:ion|ions|s)?\b|\boffer letters?\b|\b(?:job offer|employment contract|work contract)s?\b|\btranslat(?:e|es|ion|ions|ing)\b|\binterview (?:questions|invitations?)\b/i,
  /^\W*(?:please\s+)?(?:buy|order|purchase|book|call|phone|pay|hire|fire|dismiss|interview|invite|meet|cook)\b/i,
  /\b(?:phone|telephone) numbers?\b|\bsick days?\b|\bvacation days?\b|\bdays off\b|\battendance\b|\bovertime\b|\bworking hours\b|\bcompetitors?\b|\bfind (?:me )?(?:new |more )*(?:clients?|customers?)\b/i,
  /\bmove\b.*\b(?:to|into)\b.*\b(?:stage|interview|screening|shortlist(?:ed)?|pool)\b|\b(?:delete|remove)\b.*\b(?:candidates?|roles?|resumes?|duplicates?)\b|\b(?:this|the following) (?:text|sentence|ad|advert)\b/i,
];
// The name of a role, such as "Attendance Clerk", is not the work itself.
export const cannot = (text) => { const work = reqs().reduce((s, r) => s.replaceAll(r.title, ' '), text).replace(/\b(job ads?|adverts?|job descriptions?) for (?:an? |the )?[^\n,.:]+/gi, '$1'); return !isPost(text) && CANNOT.some((re) => re.test(work)); };
/** "Audit all employees" is the Project Manager's own work. "Audit the records" is for the Compliance Auditor. */
export const auditsTeam = (text) => /\b(?:audit|check(?: on)?|review)\s+(?:(?:all|the|my|our|every|each|whole|entire|7|seven|of)\s+)*(?:team|employees?|staff|agents?|workers?)\b(?!'s? \w+ (?:data|records))/i.test(text);
export const skillsOf = (agent) => CAN[agent][0];
/** Can this employee do it with rules and templates? */
const WELCOME = /\bwelcome (?:message|e-?mail|letter|text|note)\b/i;
export const canDo = (agent, text) => (!isPost(text) && WELCOME.test(text) ? agent === 'onboarding-coordinator' : isPost(text) ? agent === 'jd-outreach-writer' : !cannot(text) && !auditsTeam(text) && Boolean(CAN[agent]?.[2].test(text)));
export const example = (id) => CAN[id][1].replace('{role}', reqs()[0]?.id || 'the open roles');
const blocked = (blockedReason) => ({ status: 'Blocked', blockedReason });
const openRolesText = () => (reqs().length ? `Open roles: ${reqs().map((r) => `${r.id} ${r.title}`).join(', ')}.` : 'There are no open roles now.');

/** Which roles is this about? All of them, the ones it names, or a name we do not know. */
function rolesIn(text) {
  const all = reqs(); const low = text.toLowerCase();
  const ids = [...new Set((text.match(/REQ-\d+/gi) || []).map((s) => s.toUpperCase()))];
  const unknown = ids.filter((id) => !all.some((r) => r.id === id));
  const named = all.filter((r) => ids.includes(r.id) || (!ids.length && low.includes(r.title.toLowerCase())));
  const asked = text.match(/\b(?:descriptions?|ads?|adverts?|jds?|job posts?|sourcing plan|onboarding plan)\s+for\s+(?:an?\s+|the\s+|our\s+)?(?:new\s+)?([^\n,.:]+)/i)?.[1].trim();
  if (!unknown.length && !named.length && asked && !/\b(roles?|jobs?|positions?|vacanc\w+|openings?|hires?|employees?|people|persons?|colleagues?|candidates?|all|every|each|it|them|today|week)\b/i.test(asked)) unknown.push(`"${asked}"`);
  return { unknown, roles: named.length ? named : all };
}

/** Does a task without an AI model, or says clearly why it cannot. */
export function doTask(agent, task) {
  const text = `${task.title}\n${task.description}`;
  if (agent === 'jd-outreach-writer' && isPost(text)) {
    const p = writePosts(task, reqs());
    if (p.wrong === 0) return blocked('You asked for 0 posts. Press Try again with a note such as "3 posts".');
    if (p.wrong) return blocked(`You asked for ${p.wrong} posts. I can write 5 different ones in one task. Press Try again with a note such as "5 posts", or give me a second task for the rest.`);
    return { status: 'Completed', result: `Wrote ${plural(p.n, `${p.platform} post draft`)} about ${p.topic}. Held for your approval, not published.`, kpis: formatKpis({ posts: p.n, platform: p.counts }), output: p.output };
  }
  const order = noteOf(task) && canDo(agent, noteOf(task)) ? noteOf(task) : text; // the newest note can turn it into work we can do
  if (!canDo(agent, order)) {
    const other = pickEmployee(text);
    return blocked(`This is outside what I can do. I ${CAN[agent][0]}. ${other && other !== agent ? `The ${nameOf(other)} can do this: give the task to them.` : `Press Try again with a note such as "${example(agent)}".`}`);
  }
  const hires = [...new Set(text.match(/\b(?:HIRE-\d+|H-\d+)\b/g) || [])]; const lost = hires.filter((id) => !A.hires().some((h) => h.id === id));
  const letters = [...new Set((order.match(/(?<!\p{L})(?:\p{Lu}\. ?)+\p{Lu}(?!\p{L})\.?/gu) || []).map((s) => initials(s)))];
  if (agent === 'onboarding-coordinator') for (const name of letters) { const who = A.hires().filter((h) => initials(h.name) === name); if (who.length) hires.push(...who.map((h) => h.id)); else lost.push(name); }
  if (lost.length) return blocked(`There is no new hire ${and(lost)} any more. The Hiring page shows the new hires.`);
  const note = noteOf(task); const about = /REQ-\d+/i.test(note) || reqs().some((r) => note.toLowerCase().includes(r.title.toLowerCase())) ? note : text;
  let { unknown, roles } = hires.length ? { unknown: [], roles: reqs() } : agent === 'compliance-auditor' ? { unknown: [], roles: reqs() } : rolesIn(about); // the auditor checks all ads, "for bias" is no role
  if (unknown.length) return blocked(`There is no open role ${and(unknown)}. ${openRolesText()} Add the new role on the Hiring page and press Try again${reqs().length ? ', or write one of these IDs in the note' : ''}.`);
  // "... with pay 1800-2200 EUR": the ad shows this pay. The role itself is changed only on the Hiring page.
  const pay = agent === 'jd-outreach-writer' && order.match(/\b(?:pay|salary)\b\D{0,15}((?:€\s*)?\d[\d.,]*(?:\s*(?:-|–|to)\s*(?:€\s*)?\d[\d.,]*)?(?:\s*(?:€|eur\b|euros?\b))?(?:\s*(?:a|per)\s+(?:month|hour|year))?)/i)?.[1].trim();
  if (pay && roles.length > 1) return blocked(`For which role is the pay ${pay}? Press Try again and write one role in the note. ${openRolesText()}`);
  if (pay) roles = roles.map((x) => ({ ...x, pay }));
  const r = runRoutine(agent, { roles, text, ids: [...hires, ...(text.match(/\bCAN-\d+\b/g) || [])] });
  const missed = agent === 'jd-outreach-writer' && /message|email|outreach|write to/i.test(order) ? letters.filter((n) => !r.output.includes(`Message to ${n}`)) : [];
  if (missed.length) return blocked(`I write messages only to people with a score of 50 or more. ${and(missed)} ${missed.length === 1 ? 'is' : 'are'} not on that list.`);
  return { status: 'Completed', result: r.summary, kpis: r.kpis, output: r.output };
}

/** Which employee should the Project Manager give this to? */
export function pickEmployee(text) {
  if (isPost(text)) return 'jd-outreach-writer';
  if (cannot(text)) return null; if (WELCOME.test(text)) return 'onboarding-coordinator'; if (auditsTeam(text)) return 'hr-chief-of-staff';
  const order = ['onboarding-coordinator', 'compliance-auditor', 'jd-outreach-writer', 'resume-parser', 'pipeline-manager', 'talent-sourcer', 'hr-analyst'];
  const scored = order.map((id) => [id, (text.match(new RegExp(CAN[id][2].source, 'gi')) || []).length]).sort((a, b) => b[1] - a[1]);
  return scored[0][1] ? scored[0][0] : null;
}

// ---------- The Project Manager's own documents ----------
/** What waits for the Boss: blocked, overdue, reports to read, and drafts to publish. 8 at most. */
function needsYou(tasks) {
  const items = [
    ...tasks.filter((t) => t.status === 'Blocked').reverse().map((t) => `- ${t.id} is blocked. ${nameOf(t.agent)}: ${t.title}. ${t.blockedReason}`),
    ...tasks.filter((t) => t.status !== 'Blocked' && isOverdue(t)).map((t) => `- ${t.id} is overdue. ${nameOf(t.agent)}: ${t.title}. It was due on ${dayText(t.deadline, true)}.`),
    ...toRead(tasks).map((t) => `- ${t.id} is a report to read. ${nameOf(t.agent)}: ${t.result.replace(/^Needs review: /, '')}.`),
    ...waitingPosts(tasks).reverse().map((p) => `- ${p.id} has ${plural(p.drafts, `${p.platform} draft`)} to publish: ${p.title}.`)];
  return `## Needs you\n${items.slice(0, 8).join('\n') || 'Nothing. No task is blocked or overdue, and no report or draft is waiting.'}${items.length > 8 ? `\n- and ${items.length - 8} more on the Tasks page` : ''}`;
}
const kpiText = (kpis) => Object.entries(kpis).map(([k, v]) => `${KPIS[k][0]}: ${v}`).join(', ') || '-';

export function statusReport(all, own = '') {
  const tasks = all.filter((t) => t.id !== own); // this report is itself a running task
  const s = summary(tasks, 'today'); const w = summary(tasks, 'week');
  return { status: 'Completed', result: `Status report: ${s.completed} completed today, ${s.running} in progress, ${s.queued} queued, ${s.blocked} blocked, ${s.overdue} overdue`, kpis: '',
    output: `# Team status\n\n${dateText(today())}. ${story(tasks)}\n\n${needsYou(tasks)}\n\n## Numbers\n` +
      table(['', 'Today', 'This week'], [['Tasks completed', s.completed, w.completed], ['Posts published', s.published, w.published], ['Average time for a task', duration(s.averageSeconds), duration(w.averageSeconds)]]) +
      `\n\nIn progress now: ${s.running}. Queued: ${s.queued}. Blocked: ${s.blocked}. Overdue: ${s.overdue}.\n\n## Team\n` +
      table(['Employee', 'Done today', 'Done this week', 'Open', 'Blocked', 'Numbers today'], EMPLOYEES.map(({ id }) => { const a = employeeReport(tasks, id, 'today'); const b = employeeReport(tasks, id, 'week'); return [nameOf(id), a.completed, b.completed, a.pending, a.blocked, kpiText(a.kpis)]; })) };
}

/** "Audit all employees": one line for each of the 7, from the ledger. */
export function teamAudit(all, own = '') {
  const tasks = all.filter((t) => t.id !== own); const team = EMPLOYEES.filter((e) => e.id !== 'hr-chief-of-staff');
  const rows = team.map(({ id, name }) => {
    const a = employeeReport(tasks, id, 'today'); const b = employeeReport(tasks, id, 'week'); const late = tasks.filter((t) => t.agent === id && isOverdue(t)).length;
    const found = [a.blocked && `${a.blocked} blocked`, late && `${late} overdue`, !b.completed && 'no work finished this week'].filter(Boolean);
    return { bad: found.length, cells: [name, found.length ? `Look at this: ${and(found)}` : 'Fine', a.completed, b.completed, duration(b.averageSeconds), a.last ? `${a.last.title} (${a.last.id})` : 'nothing yet'] };
  });
  const bad = rows.filter((r) => r.bad).length;
  return { status: 'Completed', kpis: formatKpis({ audited: team.length }), result: `Checked all ${team.length} employees: ${bad ? `${bad} ${bad === 1 ? 'needs' : 'need'} a look` : 'everyone is fine'}`,
    output: `# Audit of the team\n\n${dateText(today())}. ${story(tasks)}\n\n## Employees\n${table(['Employee', 'Check', 'Done today', 'Done this week', 'Average time', 'Last finished'], rows.map((r) => r.cells))}\n\n${needsYou(tasks)}` };
}

/** The Project Manager's check at the end of the daily run. `rows` are the 7 rows of today's run. */
export function dailyCheck(all, rows, problems, own = '') {
  const tasks = all.filter((t) => t.id !== own);
  const s = summary(tasks, 'today'); const team = EMPLOYEES.length - 1; const good = rows.filter((t) => t.status === 'Completed').length;
  const extra = completedIn(tasks, range('today')).filter((t) => !rows.some((r) => r.id === t.id)).length;
  const drafts = waitingPosts(tasks).length; const read = toRead(tasks);
  const needs = [s.blocked && `${s.blocked} blocked`, s.overdue && `${s.overdue} overdue`, read.length && `${plural(read.length, 'report')} to read`, drafts && `${plural(drafts, 'task')} with drafts to publish`].filter(Boolean);
  const check = (t) => (t.status !== 'Completed' ? 'Not done' : read.some((r) => r.id === t.id) || t.result.startsWith('Needs review: ') ? 'Read this one' : 'Done');
  const fine = good === team && !problems.length;
  return { status: 'Completed', kpis: formatKpis({ audited: rows.length }), result: `${fine ? `Checked all ${team} employees: everyone finished` : `Needs review: ${good} of ${team} employees finished`}. ${needs.length ? `For you: ${and(needs)}` : 'Nothing is waiting for you'}`,
    output: `# Daily check\n\n${dateText(today())}. ${good} of ${team} employees finished their daily work.${extra ? ` The team also finished ${plural(extra, 'other task')} today.` : ''}\n` +
      (problems.length ? `\nProblems today: ${problems.join('; ')}.\n` : '') + `\n${needsYou(tasks)}\n\n## Daily work\n` +
      table(['Employee', 'Check', 'What they did', 'Task'], rows.map((t) => [nameOf(t.agent), check(t), (t.result || t.blockedReason).replace(/^Needs review: /, ''), t.id])) };
}

export const openRoles = () => reqs();
export const roleText = (id) => fs.readFileSync(path.join(A.ROOT, 'employees', id, 'ROLE.md'), 'utf8');
