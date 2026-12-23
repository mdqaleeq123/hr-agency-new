// What the team answers in the chat. Every number comes from dashboard/metrics.js, so an answer always matches
// the dashboard and the Google Sheet. The list at the end joins words to answers: the first answer that fits wins.
import { EMPLOYEES, KPIS, PERIODS, findEmployees, nameOf, giverOf, summary, employeeReport, ranking, completedIn, range, inside, postRows, publishedIn, waitingPosts, isOverdue, isStuck, averageSeconds, duration, dayOf, dayText, iso, today, addDays, newest, parseKpis, lastRun, nextRun, and, plural } from '../dashboard/metrics.js';
import { understand, periodOf, unknownPeriod, soundsLikeWork, join, PERIOD_WORDS } from './parse.mjs';
import { parseSearch, AREAS } from './jobs.mjs';
import { skillsOf, example } from './employees.mjs';
import { hiringView } from './hiring.mjs';

export const PM = 'hr-chief-of-staff';
const SOURCER = 'talent-sourcer'; const PIPELINE = 'pipeline-manager';

// ---------- Words ----------
const is = (n) => (n === 1 ? 'is' : 'are');
const big = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const short = (s, max = 200) => (s.length > max ? s.slice(0, max).replace(/\s+\S*$/, '') + ' ...' : s);
const label = (period) => PERIODS[period] || `on ${dayText(period, true)}`;
const clock = (v) => (Number.isNaN(+new Date(v)) ? 'an unknown time' : iso(new Date(v)).slice(11, 16));
export const number = (id) => Number(id.slice(5)); // TASK-0012 is task 12
export const dueText = (t) => (t.deadline ? `due ${dayText(t.deadline)}${isOverdue(t) ? ', overdue' : ''}` : 'no deadline');
const taskLine = (t) => `${t.title} (${nameOf(t.agent)}, ${t.status}, ${t.priority} priority, ${dueText(t)})${isStuck(t) ? `. Not finished: it was interrupted. Write: Retry task ${number(t.id)}` : ''}`;
export const list = (tasks, line, max = 10) => tasks.slice(0, max).map((t) => `- ${t.id}: ${line(t)}`).join('\n') + (tasks.length > max ? `\n- and ${tasks.length - max} more on the Tasks page` : '');
/** The newest task numbers, 6 at most. */
const shortList = (tasks) => `${tasks.slice(-6).map((t) => t.id).join(', ')}${tasks.length > 6 ? ` and ${plural(tasks.length - 6, 'older one')}` : ''}`;
const numbers = (kpis) => Object.entries(kpis).map(([k, v]) => `${KPIS[k][0]}: ${v}`).join(', ');

// ---------- Finished work ----------
const byNewest = (tasks) => [...tasks].reverse().sort((a, b) => newest(a.completedAt, b.completedAt));
/** The newest finished task that counted this. */
const latest = (tasks, kpi) => byNewest(tasks.filter((t) => t.status === 'Completed' && parseKpis(t.kpis)[kpi] !== undefined))[0];
const cells = (row) => row.replace(/^\||\|$/g, '').split('|').map((s) => s.trim());
/** A document as simple text, cut to fit in a message. */
function read(text, max = 900) {
  const lines = text.split('\n').filter((l) => !/^\|[-|: ]+\|$|^---$/.test(l)).map((l) => (l.startsWith('|') ? `- ${cells(l).join(', ')}` : l.replace(/^#{1,6} |^> /, '').replace(/\*\*/g, '')));
  const all = lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return all.length > max ? `${all.slice(0, max).replace(/\s+\S*$/, '')}\n... Open the task to read the rest.` : all;
}

const oneLine = (tasks, id, period) => {
  const r = employeeReport(tasks, id, period);
  return `- ${r.name}: ${r.active ? `active (${r.current.id}: ${r.current.title})` : 'idle'}. Done ${label(period)}: ${r.completed}. Pending: ${r.pending}. Blocked: ${r.blocked}. Average time: ${duration(r.averageSeconds)}.${Object.keys(r.kpis).length ? ` ${numbers(r.kpis)}.` : ''}`;
};
export function aboutEmployee(tasks, id, period) {
  const r = employeeReport(tasks, id, period); const mine = tasks.filter((t) => t.agent === id); const when = label(period);
  const done = byNewest(completedIn(mine, range(period))); const stuck = mine.filter((t) => t.status === 'Blocked');
  return [`${r.name} is ${r.active ? `active, working on ${r.current.id}: ${r.current.title}` : 'idle'}.${r.next ? ` Next: ${r.next.id}: ${r.next.title}.` : ''}`,
    `Completed ${when}: ${r.completed}. Pending: ${r.pending}. Blocked: ${r.blocked}. Average time: ${duration(r.averageSeconds)}.`,
    Object.keys(r.kpis).length ? `Numbers ${when}: ${numbers(r.kpis)}.` : '',
    done.length ? list(done, (t) => short(t.result || t.title)) : r.last ? `Last finished: ${r.last.id} on ${dayText(dayOf(r.last.completedAt), true)}. ${short(r.last.result)}` : '',
    stuck.length ? `Blocked:\n${list(stuck, (t) => `${t.title}. Why: ${t.blockedReason}`)}` : ''].filter(Boolean).join('\n');
}
/** Everything about one task, with the start of its document. */
export async function aboutTask(store, t) {
  const at = (v) => `${dayText(dayOf(v))}, ${clock(v)}`;
  const lines = [`${t.id}: ${t.title}`, `${nameOf(t.agent)}. Status: ${t.status}. Priority: ${t.priority}. Deadline: ${t.deadline ? dayText(t.deadline) : 'none'}${isOverdue(t) ? ' (overdue)' : ''}.`,
    `Assigned by ${t.assignedBy === 'Schedule' ? 'the daily run' : t.assignedBy === 'Boss' ? giverOf(t) : `the ${t.assignedBy}`}: ${at(t.timestamp)}.${t.completedAt ? ` Finished: ${at(t.completedAt)}, in ${duration(averageSeconds([t]))}.` : ''}`];
  if (t.status === 'Blocked') lines.push(`Why it is blocked: ${t.blockedReason}`, `To start it again, write: Retry task ${number(t.id)} and say what should change.`);
  if (t.status === 'Completed') lines.push(`Result: ${t.result}`, '', read(await store.output(t.id)));
  return lines.join('\n');
}

// ---------- About the team ----------
export const HELP = 'You can ask me, for example:\n- How many tasks are running?\n- Which tasks are blocked, and why?\n- What did the Content Writer do yesterday?\n- Who completed the most tasks this week?\n- Show me the shortlisted candidates\n- How many posts were published today?\n- Show task 12\n- Retry task 12 with 5 posts\nTo give work, write: Assign a new task to the Content Writer: write 3 LinkedIn posts about our new service, due tomorrow';
export const team = () => EMPLOYEES.filter((e) => e.id !== PM).map((e) => `- The ${e.name} can ${skillsOf(e.id)}`).join('\n');

const whoAmI = (c) => `I am the ${nameOf(c.channel)} of this HR agency${c.own ? '' : '. I give work to 7 employees and check it'}. I work with rules and templates, not with a paid AI model. My answers come from the live task list.`;
function help(c) {
  const id = c.names[0]?.id || (c.own ? c.channel : PM);
  return id === PM ? `${HELP}\n\nWhat the team can do:\n${team()}` : `${id === c.channel ? 'I' : `The ${nameOf(id)}`} can ${skillsOf(id)}.\nFor example, write: ${example(id)}`;
}
const now = () => `Today is ${dayText(today(), true)} ${today().slice(0, 4)}. It is ${clock(Date.now())} in Riga.`;
const people = () => `We are 8: the Project Manager and 7 employees.\n${EMPLOYEES.map((e) => `- ${e.name}. ${e.role}`).join('\n')}`;

function dailyRun(c) {
  const run = lastRun(c.tasks); const next = nextRun(new Date(), c.tasks); const nextDay = dayOf(next); const day = run && dayOf(run.timestamp);
  const last = !run ? 'The daily run has not worked yet.' : isStuck(run) ? `The daily run of ${dayText(day, true)} was interrupted. To finish it, write: Retry task ${number(run.id)}.` : day !== today() ? `The last daily run was on ${dayText(day, true)}.` : run.status === 'Completed' ? `The daily run finished today at ${clock(run.completedAt)}. ${run.result}.` : 'The daily run is working now.';
  return `${last}\nThe next one starts ${nextDay === today() ? 'today' : `on ${dayText(nextDay, true)}`} between ${clock(next)} and ${clock(Date.parse(next) + 3600000)}. On weekdays every employee does the daily work, then the report goes by email to the owner of the Google Sheet.`;
}

function best(c) {
  if (/candidate|applicant|\bleads?\b|\bposts?\b|jobs?\b|\brole/.test(c.q) || c.channel === PIPELINE) return null;
  const speed = /slow|fast|quick/.test(c.q); const low = /fewest|least|\blowest|worst|fast|quick/.test(c.q);
  const value = (r) => (speed ? r.averageSeconds : r.completed); const show = (r) => (speed ? duration(r.averageSeconds) : r.completed);
  const ranked = ranking(c.tasks, c.period).filter((r) => value(r) !== null).sort((a, b) => (low ? 1 : -1) * (value(a) - value(b)));
  if (!ranked.some((r) => r.completed)) return `Nobody has completed a task ${c.when} yet.`;
  const top = ranked.filter((r) => value(r) === value(ranked[0])); const names = and(top.map((r) => r.name));
  return `${speed ? `${names} ${is(top.length)} the ${low ? 'fastest' : 'slowest'} ${c.when}: ${show(top[0])} per task` : `${names} completed the ${low ? 'fewest' : 'most'} tasks ${c.when}: ${show(top[0])}${top.length > 1 ? ' each' : ''}`}.\n${ranked.map((r) => `- ${r.name}: ${show(r)}`).join('\n')}`;
}
function times(c) {
  const one = c.names.length === 1 ? c.names[0].id : c.own && !c.names.length ? c.channel : '';
  if (one) {
    const r = employeeReport(c.tasks, one, c.period); const all = employeeReport(c.tasks, one, 'all');
    return `${r.averageSeconds === null ? `The ${r.name} finished no task ${c.when}` : `The ${r.name} needs ${duration(r.averageSeconds)} per task ${c.when} (${plural(r.completed, 'task')})`}. In total: ${duration(all.averageSeconds)} per task.${r.current ? ` Now working on ${r.current.id}: ${r.current.title}.` : ''}`;
  }
  const done = completedIn(c.tasks, range(c.period)); if (!done.length) return `No tasks were completed ${c.when}, so there is no average.`;
  const rows = (c.names.length ? c.names : EMPLOYEES).map((e) => employeeReport(c.tasks, e.id, c.period)).filter((r) => r.averageSeconds !== null).sort((a, b) => b.averageSeconds - a.averageSeconds);
  return `Average completion time ${c.when}: ${duration(averageSeconds(done))} per task (${plural(done.length, 'task')}).\n${rows.map((r) => `- ${r.name}: ${duration(r.averageSeconds)}`).join('\n')}`;
}
function busy(c) {
  if (c.names.length || c.own || /\b(tasks?|projects?)\b/.test(c.q)) return null;
  const rows = EMPLOYEES.map((e) => employeeReport(c.tasks, e.id)); const active = rows.filter((r) => r.active); const free = rows.filter((r) => !r.active); const next = free.filter((r) => r.next);
  return `${active.length ? `${active.length} of 8 employees ${is(active.length)} active: ${active.map((r) => `${r.name} (${r.current.id}: ${r.current.title})`).join(', ')}` : 'Nobody is working right now'}.\n${free.length} ${is(free.length)} idle: ${and(free.map((r) => r.name))}.${next.length ? `\nWaiting to start: ${next.map((r) => `${r.next.id} (${r.name})`).join(', ')}.` : ''}`;
}
const everyone = (c) => (c.own ? null : `Work ${c.when}, by employee:\n${EMPLOYEES.map((e) => {
  const r = employeeReport(c.tasks, e.id, c.period); const done = completedIn(c.tasks.filter((t) => t.agent === e.id), range(c.period));
  return `- ${e.name}: ${r.completed} done, ${r.pending} pending, ${r.blocked} blocked, average ${duration(r.averageSeconds)}.${Object.keys(r.kpis).length ? ` ${numbers(r.kpis)}.` : ''}${done.length ? ` Latest: ${short(done.at(-1).title, 80)}` : ''}`;
}).join('\n')}`);
const several = (c) => (c.names.length > 1 ? `${c.names.length} employees, ${c.when}:\n${c.names.map((e) => oneLine(c.tasks, e.id, c.period)).join('\n')}` : null);
const marketing = (c) => `The Content Writer does our marketing texts.\n${aboutEmployee(c.tasks, 'jd-outreach-writer', c.period)}`;
const oneEmployee = (c) => (c.names.length ? aboutEmployee(c.tasks, c.names[0].id, c.period) : null);

// ---------- About tasks ----------
function blocked(c) {
  const b = c.scope.filter((t) => t.status === 'Blocked' && c.isFor(t));
  return b.length ? `${plural(b.length, 'task')} ${is(b.length)} blocked${c.who}:\n${list(b, (t) => `${t.title} (${nameOf(t.agent)}). Why: ${t.blockedReason}`)}\nTo start one again, write: Retry task ${number(b[0].id)} and say what should change.` : `No tasks are blocked${c.who}.${c.others('Blocked')}`;
}
const overdue = (c) => { const o = c.scope.filter((t) => isOverdue(t) && c.isFor(t)); return o.length ? `${plural(o.length, 'task')} ${is(o.length)} overdue${c.who}:\n${list(o, taskLine)}` : `No tasks are overdue${c.who}.`; };
function compare(c) {
  if (c.names.length > 1 || !/week/.test(c.q)) return null;
  const [from, to] = range('week'); const done = (r) => completedIn(c.scope.filter(c.isFor), r); const week = done([from, to]); const last = done(range('lastweek'));
  return `Completed this week so far${c.who}: ${week.length}. In the same days of last week: ${done([addDays(from, -7), addDays(today(), -7)]).length}. In all of last week: ${last.length}.\nAverage time: ${duration(averageSeconds(week))} this week, ${duration(averageSeconds(last))} last week.`;
}
function dueTasks(c) {
  const p = c.q.match(/\b(high|medium|low)\b/)?.[1] || (/priorit|urgent|important/.test(c.q) ? 'high' : ''); const day = /tomorrow/.test(c.q) ? addDays(today(), 1) : /today/.test(c.q) ? today() : '';
  const open = c.scope.filter((t) => t.status !== 'Completed' && c.isFor(t) && (!p || t.priority.toLowerCase() === p)).sort((a, b) => (a.deadline || '9').localeCompare(b.deadline || '9'));
  const o = open.filter((t) => !day || t.deadline === day); const what = `${p ? ` with ${p} priority` : ''}${day ? ` due ${day === today() ? 'today' : 'tomorrow'} (${dayText(day)})` : ''}`;
  return o.length ? `${plural(o.length, 'open task')}${what}:\n${list(o, taskLine)}` : `No open task${what}.${open.length && day ? ` All open tasks${p ? ` with ${p} priority` : ''}:\n${list(open, taskLine)}` : ''}`;
}
const mine = (c) => { const m = c.scope.filter((t) => t.assignedBy === 'Boss' && c.isFor(t) && inside(dayOf(t.timestamp), range(c.period))); return m.length ? `You assigned ${plural(m.length, 'task')}${c.names.length ? ` to the ${and(c.names.map((e) => e.name))}` : ''} ${c.when}:\n${list(m.reverse(), taskLine)}` : `You assigned no tasks${c.names.length ? ` to the ${and(c.names.map((e) => e.name))}` : ''} ${c.when}.`; };
function lastDone(c) {
  const t = byNewest(c.scope.filter((x) => x.status === 'Completed'))[0]; if (!t) return 'No task is completed yet.';
  return `The last completed task is ${t.id}: ${t.title} (${nameOf(t.agent)}), ${dayText(dayOf(t.completedAt))} at ${clock(t.completedAt)}.\n${short(t.result, 400)}\nTo read all of it, write: Show task ${number(t.id)}`;
}
function open(c) {
  if (/complet|finish|\bdone\b/.test(c.q)) return null;
  if (c.own && !c.wide && !/\b(tasks?|projects?)\b/.test(c.q)) return aboutEmployee(c.tasks, c.channel, c.period);
  const run = c.scope.filter((t) => t.status === 'In Progress'); const wait = c.scope.filter((t) => t.status === 'Queued');
  return `${plural(run.length, 'task')} ${is(run.length)} running and ${plural(wait.length, 'task')} ${is(wait.length)} queued${c.who}.${run.length + wait.length ? '\n' + list([...run, ...wait], taskLine) : ''}\nBlocked: ${c.scope.filter((t) => t.status === 'Blocked').length}. Completed ${c.when}: ${completedIn(c.scope, range(c.period)).length}.${c.others('In Progress')}`;
}
function completed(c) {
  if (c.own && !c.wide) return aboutEmployee(c.tasks, c.channel, c.period);
  const d = byNewest(completedIn(c.scope, range(c.period)));
  if (d.length) return `${plural(d.length, 'task')} completed ${c.when}:\n${list(d, (t) => `${nameOf(t.agent)}: ${short(t.result || t.title, 140)}`)}`;
  const last = byNewest(c.scope.filter((t) => t.status === 'Completed' && dayOf(t.completedAt)))[0]; const day = last && dayOf(last.completedAt);
  return `No tasks were completed ${c.when}.${last ? ` The last day with finished work is ${dayText(day, true)}: ${plural(completedIn(c.scope, range(day)).length, 'task')}.` : ''}`;
}
/** Finished work belongs to a period. Open work is always "right now". */
const line = (c, s) => `${big(label(c.period))}: ${s.completed} completed${['today', 'week', 'month', 'all'].includes(c.period) ? ',' : '. Right now:'} ${s.running} running, ${s.queued} queued`;
function status(c) {
  if (c.own && !c.wide) return aboutEmployee(c.tasks, c.channel, c.period);
  const s = summary(c.tasks, c.period);
  return `${line(c, s)}, ${s.blocked} blocked, ${s.overdue} overdue. Average time: ${duration(s.averageSeconds)}.` + Object.entries(s.kpis).map(([k, v]) => `\n- ${KPIS[k][0]}: ${v}`).join('');
}

// ---------- Problems ----------
/** What the HR Analyst ("flags") or the Compliance Auditor ("issues") found last: a first line, then the points. */
async function found(c, key) {
  const t = latest(c.tasks, key); if (!t) return null;
  const n = Number(parseKpis(t.kpis)[key]); const text = await c.output(t.id); const part = key === 'flags' ? text.split(/^## (?:What to do|Bottlenecks)$/m)[1]?.split('\n## ')[0] || '' : text.split('\n## ')[0];
  const rows = part.split('\n').filter((l) => l.startsWith('| ')).slice(1).map((l) => { const [where, what, todo] = cells(l); return `- ${where}: ${what}. ${todo}.`; });
  return { t, head: `${n ? plural(n, key === 'flags' ? 'hiring problem' : 'data or wording problem') : key === 'flags' ? 'No hiring problems' : 'No data or wording problems'} found by the ${nameOf(t.agent)} (${t.id})`, rows: rows.length ? rows : part.split('\n').filter((l) => /^- (?!none$|Nothing now)/.test(l)) };
}
async function problems(c) {
  const analyst = /bottleneck/.test(c.q) || c.about('hr-analyst'); const auditor = /bias|wording|audit(?!or)|duplicate|mistake/.test(c.q) || c.about('compliance-auditor');
  const [flags, issues] = [await found(c, 'flags'), await found(c, 'issues')];
  if (/bias|wording/.test(c.q) && issues) {
    const words = issues.rows.filter((l) => /biased term|points to an age|one gender|meant for men|by origin/.test(l));
    return words.length ? `Words to change (${issues.t.id}):\n${words.join('\n')}` : `No words about age, gender or origin were found in the job ads (${issues.t.id}, ${dayText(dayOf(issues.t.completedAt))}).`;
  }
  if (analyst || auditor) return [analyst || !auditor ? flags : null, auditor || !analyst ? issues : null].filter(Boolean).map((x) => [x.head + (x.rows.length ? ':' : '.'), ...x.rows].join('\n')).join('\n\n') || 'Nothing was checked yet. The daily run checks it, or write: Assign a task to the Compliance Auditor: check all records and job ads';
  const s = summary(c.scope, c.period); const drafts = waitingPosts(c.scope).reduce((n, p) => n + p.drafts, 0);
  const stuck = c.scope.filter((t) => t.status === 'Blocked'); const late = c.scope.filter((t) => isOverdue(t));
  const halted = c.scope.filter((t) => isStuck(t));
  const todo = [halted.length && `- ${plural(halted.length, 'task')} not finished because of an interruption: ${shortList(halted)}. Write: Retry task ${number(halted[0].id)}`, stuck.length && `- ${plural(stuck.length, 'blocked task')}: ${shortList(stuck)}`, late.length && `- ${plural(late.length, 'overdue task')}: ${shortList(late)}`, drafts && `- ${plural(drafts, 'post draft')} to read and publish`, ...[flags, issues].filter((x) => x && !x.head.startsWith('No ')).map((x) => `- ${x.head}`)].filter(Boolean);
  return `${line(c, s)}.\nWhat needs you:\n${todo.join('\n') || '- Nothing. All is fine.'}`;
}

// ---------- Posts, job ads and messages ----------
function counts(c) {
  if (c.names.length || (/candidate/.test(c.q) && !/outreach|messages?/.test(c.q))) return null;
  const [kpi, note] = /outreach|mail|message/.test(c.q) ? ['outreach', 'Sent: 0. The employees never send messages. You check them and send them yourself.\n'] : /resume|cv/.test(c.q) ? ['resumes', ''] : ['jds', '']; const t = latest(c.tasks, kpi);
  return `${note}${KPIS[kpi][0]}: ${t ? `${parseKpis(t.kpis)[kpi]} (${t.id}, ${dayText(dayOf(t.completedAt))}). To read them, write: Show task ${number(t.id)}` : '0.'}`;
}
const PLATFORMS = { linkedin: 'LinkedIn', facebook: 'Facebook', instagram: 'Instagram', tiktok: 'TikTok', twitter: 'X' };
async function posts(c) {
  if (/^\W*(can you |could you )?publish\b/.test(c.q)) return 'I cannot publish. Open the task, copy the draft and publish it yourself. Then paste the link on the task, so it counts as published.';
  const on = PLATFORMS[c.q.match(/linkedin|facebook|instagram|tiktok|twitter/)?.[0]]; const right = (p) => !on || p.platform.includes(on);
  const period = periodOf(c.q, on ? 'all' : 'today'); const when = label(period); const days = range(period); const rows = postRows(c.tasks).filter(right);
  const total = (some, key, word) => { const o = {}; for (const p of some) o[p.platform] = (o[p.platform] || 0) + p[key]; return Object.entries(o).map(([k, n]) => `${n} ${word} ${k}`).join(', '); };
  const wrote = rows.filter((p) => inside(dayOf(p.written), days)); const out = publishedIn(c.tasks, days).filter(right); const wait = rows.filter((p) => !p.published);
  const newestPost = /\b(show|read|see|open)\b/.test(c.q) && byNewest(c.tasks.filter((t) => rows.some((p) => p.id === t.id)))[0];
  return [out.length ? `Published ${when}: ${total(out, 'published', 'on')}.\n${out.map((p) => `- ${p.id}: ${p.title}, at ${clock(p.publishedAt)}. ${p.links.join(' ')}`).join('\n')}` : `Published: 0${on ? ` on ${on}` : ''} ${when}. You publish a draft yourself, then add its link on the task.`,
    wrote.length ? `Post drafts written ${when}: ${total(wrote, 'drafts', 'for')}.\n${list(wrote, (p) => p.title)}` : `No post drafts were written${on ? ` for ${on}` : ''} ${when}.`,
    wait.length ? `Waiting for you to publish: ${total(wait, 'drafts', 'for')}, in ${shortList(wait)}.` : '', newestPost ? `\nThe newest drafts (${newestPost.id}):\n${read(await c.output(newestPost.id))}` : ''].filter(Boolean).join('\n');
}

// ---------- Hiring ----------
export const jobLine = (r) => `- ${r.title}, ${r.company}, ${r.place}${r.salary ? `, ${r.salary}` : ''}\n  ${r.url}`;
function jobs(c) {
  const { rows, taskId, updated, title } = c.jobs; if (!rows.length) return 'No jobs yet. Write for example: Find nurse jobs in Latvia';
  const { areas } = parseSearch(c.q); const per = AREAS.map((a) => `${rows.filter((r) => r.area === a).length} ${a}`).join(', ');
  return `${plural(rows.length, 'job')} in the last search (${per}). Search: "${short(title, 80)}", ${taskId} on ${dayText(dayOf(updated))}.\n${areas.flatMap((a) => rows.filter((r) => r.area === a).slice(0, areas.length === 1 ? 6 : 2)).map(jobLine).join('\n')}\nThe full list is on the Jobs page. To search again, write: Find nurse jobs in Latvia`;
}
const NO_ROLES = 'There are no open roles. Add one on the Hiring page.';
const pay = ({ q, hiring }) => {
  const named = hiring.roles.filter((r) => q.includes(r.title.toLowerCase()) || q.includes(r.id.toLowerCase())); const roles = named.length ? named : hiring.roles;
  return roles.length ? `Gross pay of the open roles:\n${roles.map((r) => `- ${r.title} (${r.id}): ${r.pay || 'not saved yet'}`).join('\n')}` : NO_ROLES;
};
function openRoles(c) {
  if (/candidate|applicant|shortlist/.test(c.q)) return null; const { roles, hires } = c.hiring; if (!roles.length) return NO_ROLES;
  const named = roles.filter((r) => c.q.includes(r.title.toLowerCase()) || c.q.includes(r.id.toLowerCase()));
  const count = (r) => `${c.rows.filter((x) => x.role === r.id && x.stage === 'Shortlisted').length} shortlisted, ${hires.filter((h) => h.req === r.id).length} hired`;
  const show = named.length ? named : roles;
  return `${plural(show.length, 'open role')}, ${plural(show.reduce((n, r) => n + r.openings, 0), 'opening')}:\n${show.map((r) => `- ${r.title} (${r.id}), ${r.location}: ${plural(r.openings, 'opening')}, ${count(r)}`).join('\n')}`;
}
async function sourcingPlan(c) { const t = latest(c.tasks, 'plans'); return t ? `The newest plan of where to find people (${t.id}, ${dayText(dayOf(t.completedAt))}):\n${read(await c.output(t.id))}` : 'There is no sourcing plan yet. Write: Make a sourcing plan for the open roles'; }
/** The newest onboarding document that has this person in it. */
async function planOf(c, name) {
  const plans = byNewest(c.tasks.filter((t) => t.agent === 'onboarding-coordinator' && t.status === 'Completed')).slice(0, 8);
  for (const t of plans) { const text = await c.output(t.id); if (text.includes(`First 90 days: ${name},`)) return { t, text }; }
  return null;
}
async function newHires(c) {
  const { hires } = c.hiring; const t = latest(c.tasks, 'onboarding'); const name = initialsIn(c.q); const plan = /\bplan\b|30.?60|90.?day/.test(c.q);
  if (name && plan) {
    const p = await planOf(c, name); if (!p) return `There is no onboarding plan for ${name}.${hires.some((h) => h.name === name) ? ` Write: Make an onboarding plan for ${name}` : hires.length ? ` New hires: ${and(hires.map((h) => h.name))}.` : ''}`;
    const part = p.text.split(/(?=^# )/m).find((s) => s.includes(`First 90 days: ${name},`)); return `The newest onboarding plan for ${name} (${p.t.id}, ${dayText(dayOf(p.t.completedAt))}):\n${read(part)}`;
  }
  if (name) return person(c, name);
  const when = periodOf(c.q, ''); if (!plan && when && when !== 'all') {
    const some = c.raw.filter((x) => x.type === 'Hire' && x.status === 'Active' && x.addedAt && inside(dayOf(x.addedAt), range(when)));
    return `Hired ${label(when)}: ${some.length}.${some.map((x) => `\n- ${x.title}: ${x.data.role}, first day ${dayText(x.data.start, true)}`).join('')}${hires.length ? `\nAll new hires on the Hiring page: ${hires.length}.` : ''}`;
  }
  const at = plan || !t ? [] : await Promise.all(hires.map((h) => planOf(c, h.name)));
  const who = hires.length ? `${plural(hires.length, 'new hire')}:\n${hires.map((h, i) => `- ${h.name}: ${h.role}, first day ${dayText(h.start, true)}, manager: ${h.manager}${at[i] ? `. Plan: ${at[i].t.id}` : ''}`).join('\n')}` : 'There are no new hires. When a candidate accepts, press Hire on the Hiring page.';
  return plan && t ? `The newest onboarding plan (${t.id}, ${dayText(dayOf(t.completedAt))}):\n${read(await c.output(t.id))}` : who;
}

const STAGE_WORDS = { Shortlisted: 'shortlisted', Screening: 'in screening', 'Talent pool': 'in the talent pool', Hired: 'hired' };
function candidateLine(c, x) {
  const role = c.hiring.roles.find((r) => r.id === x.role);
  return `- ${x.candidate}${x.company !== '-' ? ` (${x.company})` : ''}: ${role ? `${role.title} (${role.id})` : x.role}, score ${x.score}, ${x.stage}, source: ${x.source === 'Resume folder' ? 'resume folder' : x.source}${x.missing !== 'none' ? `, missing ${x.missing}` : ''}`;
}
/** One person, found by the initials: "Tell me about A. K." */
function person(c, name) {
  const cards = c.hiring.candidates.filter((r) => r.name === name); const rows = c.rows.filter((r) => r.candidate === name); const hires = c.hiring.hires.filter((h) => h.name === name);
  if (!cards.length && !hires.length) return `I do not know ${name}.${c.hiring.candidates.length ? ` On the list: ${and(c.hiring.candidates.map((r) => r.name))}.` : ''}`;
  const why = (x) => (x.stage === 'Shortlisted' ? '75 points or more means shortlisted.' : `Not shortlisted: 75 points are needed.${x.missing !== 'none' ? ` Not in the CV: ${x.missing}.` : ''}`);
  return [...hires.map((h) => `${h.name} is hired: ${h.role}, first day ${dayText(h.start, true)}.`),
    ...cards.map((p) => { const x = rows.find((r) => r.id === p.id); return `${x ? candidateLine(c, x).slice(2) : `${p.name}: not scored yet`}.\n${p.location === '-' ? '' : `${p.location}. `}${plural(p.years, 'year')} of experience. Skills: ${p.skills.join(', ')}.${x ? `\n${why(x)}` : ''}`; })].join('\n');
}
const initialsIn = (q) => { const m = q.match(/(?<!\p{L})(\p{L})\. ?(\p{L})\.(?!\p{L})/u); return m ? `${m[1]}. ${m[2]}.`.toUpperCase() : ''; };
const hasWord = (q, w) => new RegExp(`(?<![\\p{L}\\p{N}])${w.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'u').test(q);
/** Which candidates have a skill, a place, a source or a company that the question names? null when it names none. */
function filterOf(c, q) {
  const cards = c.hiring.candidates; const card = (x) => cards.find((r) => r.id === x.id); const has = (x, s) => Boolean(card(x)?.skills.includes(s));
  const years = q.match(/\b(more than|over|above|at least|less than|fewer than|under|below)? ?(\d+)\+? years?\b/); const less = (w) => /less|fewer|under|below/.test(w || '');
  const test = (w, n) => (v) => (less(w) ? v < n : /more|over|above/.test(w || '') ? v > n : v >= n);
  if (years) { const fits = test(years[1], Number(years[2])); return { words: `have ${years[1] || 'at least'} ${years[2]} years of experience`, fit: (x) => card(x) && fits(card(x).years) }; }
  const score = /\b(score|points?)\b/.test(q) && q.match(/\b(more than|over|above|at least|less than|under|below)\s+(?:a score of\s+)?(\d+)\b/);
  if (score) { const fits = test(score[1], Number(score[2])); return { words: `have a score ${score[1]} ${score[2]}`, fit: (x) => fits(x.score) }; }
  if (/\badded\b/.test(q)) { const fresh = c.raw.filter((r) => r.type === 'Candidate' && r.addedAt && inside(dayOf(r.addedAt), range(c.period))).map((r) => r.id); return { words: `were added ${c.when}`, fit: (x) => fresh.includes(x.id) }; }
  // "Python but not SQL": the skills after "not" must be missing. "Python or React": one is enough.
  const skills = [...new Set([...cards.flatMap((r) => r.skills), ...c.hiring.roles.flatMap((r) => [...r.skills, ...r.nice])])]; const cut = q.search(/\b(?:not|no|without|except|missing|lacks?)\b|n't\b/);
  const need = skills.filter((s) => hasWord(cut < 0 ? q : q.slice(0, cut), s)); const never = cut < 0 ? [] : skills.filter((s) => hasWord(q.slice(cut), s)); const any = /\bor\b/.test(q);
  if (need.length || never.length) return { words: [need.length && `know ${any ? need.join(' or ') : and(need)}`, never.length && `do not have ${and(never)}`].filter(Boolean).join(' but '), fit: (x) => card(x) && (!need.length || (any ? need.some((s) => has(x, s)) : need.every((s) => has(x, s)))) && never.every((s) => !has(x, s)) };
  const source = [...new Set(c.rows.map((x) => x.source))].find((s) => s && hasWord(q, s)); if (source) return { words: `came from ${source}`, fit: (x) => x.source === source };
  if (/\blatvian?\b/.test(q)) return { words: 'are in Latvia', fit: (x) => /latvi|r[iī]ga/i.test(card(x)?.location || '') };
  const place = [...new Set(cards.flatMap((r) => r.location.split(/[,()]\s*/).map((s) => s.trim())))].find((s) => s.length > 2 && hasWord(q, s)); if (place) return { words: `are from ${place}`, fit: (x) => card(x)?.location.includes(place) };
  const firm = cards.map((r) => r.company).find((s) => s.length > 1 && hasWord(q, s)); return firm ? { words: `worked at ${firm}`, fit: (x) => x.company === firm } : null;
}
function candidates(c) {
  const { q } = c; const people = [...new Set([...q.matchAll(/(?<!\p{L})(\p{L})\. ?(\p{L})\.?(?!\p{L})/gu)].map((m) => `${m[1]}. ${m[2]}.`.toUpperCase()))]; if (people.length) return people.slice(0, 4).map((name) => person(c, name)).join('\n\n');
  const plain = c.hiring.roles.reduce((s, r) => s.replaceAll(r.title.toLowerCase(), ' '), q); // a role such as "Sales Manager" or "Java Developer" is not a question about sales or Java
  if (/\breject/.test(q)) return 'Nobody is rejected automatically. A person with a low score stays in the talent pool, and you decide. To take somebody off the list, press Remove on the Hiring page.';
  const all = [...c.rows].sort((a, b) => b.score - a.score); const fresh = c.raw.filter((x) => x.type === 'Candidate' && x.status === 'Active' && x.addedAt && inside(dayOf(x.addedAt), range(c.period))).map((x) => ({ name: x.title, source: x.data.source })); const sales = /sales|\bleads?\b/.test(plain) && !/sales candidates?/.test(plain);
  const head = sales ? `We are an HR agency, so our leads are candidates and our sales team is the Talent Sourcer and the Pipeline Manager.\n${[SOURCER, PIPELINE].map((id) => oneLine(c.tasks, id, c.period)).join('\n')}\nNew leads added ${c.when}: ${fresh.length}${fresh.length ? ` (${fresh.map((r) => `${r.name} from ${r.source}`).join(', ')})` : ''}.\n` : '';
  if (!all.length) return `${head}${c.hiring.candidates.length ? `${plural(c.hiring.candidates.length, 'candidate')} ${is(c.hiring.candidates.length)} on the Hiring page, without a score yet. To score them, write: Score all candidates` : 'There are no candidates yet. Add one on the Hiring page.'}`;
  if (/\bskills?\b/.test(q) && /missing|lack/.test(q)) {
    const n = {}; for (const x of all.filter((y) => y.stage !== 'Hired' && y.missing !== 'none')) for (const s of x.missing.split(/,\s*/)) n[s] = (n[s] || 0) + 1;
    const top = Object.entries(n).sort((a, b) => b[1] - a[1]); if (!top.length) return 'No candidate misses a needed skill.';
    return `${and(top.filter(([, k]) => k === top[0][1]).map(([s]) => s))} ${is(top.filter(([, k]) => k === top[0][1]).length)} missing most often: ${plural(top[0][1], 'candidate')}.\n${top.map(([s, k]) => `- ${s}: ${k}`).join('\n')}`;
  }
  const low = /\b(lowest|worst|weakest)\b/.test(q); if (low) { const last = all.filter((x) => x.stage !== 'Hired').at(-1); if (last) return `${last.candidate} has the lowest score: ${last.score}.\n${candidateLine(c, last)}`; }
  if (/\b(most|longest)\b.*\bexperience\b/.test(q)) { const top = [...c.hiring.candidates].sort((a, b) => b.years - a.years)[0]; if (top) return `${top.name} has the most experience: ${plural(top.years, 'year')}.\n${person(c, top.name)}`; }
  if (/\b(no|without a) score\b|\bnot scored\b/.test(q)) { const none = c.hiring.candidates.filter((r) => !c.rows.some((x) => x.id === r.id)); return none.length ? `${plural(none.length, 'candidate')} without a score: ${and(none.map((r) => r.name))}. To score them, write: Score all candidates` : 'Every candidate has a score.'; }
  const by = sales ? null : filterOf(c, plain);
  const role = c.hiring.roles.find((r) => q.includes(r.title.toLowerCase()) || q.includes(r.id.toLowerCase())); const stage = sales ? '' : Object.keys(STAGE_WORDS).find((s) => q.includes(s.toLowerCase().slice(0, 9))) || '';
  const off = stage && /\bnot (?:yet )?(?:shortlisted|in screening|hired)\b/.test(q);
  const fit = all.filter((x) => (!role || x.role === role.id) && (!stage || (off ? x.stage !== stage && x.stage !== 'Hired' : x.stage === stage)) && (!by || (x.stage !== 'Hired' && by.fit(x)))); const top = /\b(best|top|strongest)\b/.test(q) ? fit.filter((x) => x.stage !== 'Hired').slice(0, 3) : null;
  const hired = all.filter((x) => x.stage === 'Hired').length; const vague = !by && !role && !stage && !sales && /\b(knows?|speaks?|from|lives?|missing|worked at|years?|experience|above|below|over|under|than|except|without)\b/.test(plain.replace(PERIOD_WORDS, ''));
  const intro = by ? `${fit.length} of ${plural(all.length - hired, 'candidate')} ${by.words}${stage ? ` and ${is(fit.length)} ${STAGE_WORDS[stage]}` : ''}${role ? `, for ${role.title} (${role.id})` : ''}.` : top?.length ? `The best candidate${role ? ` for ${role.title}` : ''} is ${top[0].candidate} with a score of ${top[0].score}.` : stage || role ? `${fit.length} of ${plural(all.length, 'candidate')} ${is(fit.length)} ${off ? 'not ' : ''}${STAGE_WORDS[stage] || 'a match'}${role ? ` for ${role.title} (${role.id})` : ''}.` : `${vague ? 'I cannot filter by this, so here are all candidates. ' : ''}${plural(all.length - hired, 'candidate')} in the pipeline${hired ? ` and ${hired} hired` : ''}, ${all.filter((x) => x.stage === 'Shortlisted').length} shortlisted.`;
  const day = dayOf(c.pipeline.updated); return `${head}${intro} ${day === today() ? 'Scored today' : `Last scored on ${dayText(day, true)}`} in ${c.pipeline.taskId}.\n${(top || fit).map((x) => candidateLine(c, x)).join('\n')}${top?.length && /years|experience/.test(q) ? `\n\n${person(c, top[0].candidate)}` : ''}`;
}

// ---------- Which words belong to which answer ----------
const RULES = [
  [/who are you|your name|introduce yourself|are you (a |an )?(real|human|person|robot|bot|ai|machine|chat ?gpt|claude)|chat ?gpt|claude|openai|gemini|artificial|which (ai|model)/, whoAmI],
  [/\bhelp\b|what (can|could) (you|i|we)|what do you do\b|how (can|do) i|your (job|role|skills)\b|what (can|does) the .*\bdo\b(?!.*(today|yesterday|week|month))/, help],
  [/what (day|date|time) is|today's date/, now],
  [/\b(salar(y|ies)|wages?|how much do(es)? .*pays?|pay (of|for))\b|\b(roles?|jobs?|positions?|what)\b.*\bpays?\b(?! attention)/, pay],
  [/\b(clients?|customers?|revenue|turnover|profit|income|invoices?|budget|money)\b/, () => 'We do not record clients or money, so I cannot answer that. I can tell you about tasks, employees, candidates, open roles, posts and jobs.'],
  [/^(please )?(cancel|stop|delete|remove|pause)\b.*\b(tasks?|work|employees?|team|everything)\b|^(please )?(cancel|stop|pause)\b/, () => 'Nothing was changed. I cannot cancel, stop or delete work from the chat. You can change the row of a task in the Google Sheet.'],
  [/\bwhen\b.*\be-?mail|\baudit\w*\b.*\b(team|employees)\b|\b(report|summary|brief)\b.*\b(sent|send|e-?mail\w*)\b|\b(sent|send|gets?|receives?|e-?mail\w*)\b.*\b(report|summary|brief)\b|who (audits|checks|controls) (the )?(team|employees)/, dailyRun],
  [/^(please )?(hire|reject|move|promote|dismiss)\b/, () => 'Nothing was changed. I cannot do this from the chat. Open the Hiring page: there you can press Hire, or Remove.'],
  [/daily (run|routine|work|audit|check)|automatic|\bschedule\b|next run|run (today|work)/, dailyRun],
  [/\b(add|upload|enter|remove|delete)\b.*\b(candidate|applicant|resume|cv|role|position)/, () => 'Open the Hiring page to add or remove a candidate or an open role. The employees start with it at once.'],
  [/\bhow many\b/, (c) => { const words = new Set(c.q.match(/\b(running|queued|blocked|overdue|completed)\b/g)); return words.size > 1 && !/\bwhich|why\b/.test(c.q) ? (c.names.length === 1 ? aboutEmployee(c.tasks, c.names[0].id, c.period) : status(c)) : null; }],
  [/block|stuck/, blocked],
  [/\bhow many (people|persons|candidates) did (we|you) hire|\bhires\b|\bhired\b(?!.*(shortlist|candidate))|\bnew hires?\b/, (c) => (c.names.length ? null : newHires(c))],
  [/candidate|shortlist|applicant|\bleads?\b|\bscores?\b|\bskills?\b.*\bmissing|\bmissing\b.*\bskills?\b/, (c) => (/outreach|messages?|compar|\b(did|have) i\b|average|how long|bias|wording/.test(c.q) || (c.names.length && /\btasks?\b/.test(c.q)) ? null : candidates(c))],
  [/overdue|\blate\b|behind|missed/, overdue],
  [/compar|better than|than last|\bvs\b|versus/, compare],
  [/\bdue\b|deadline|priorit|urgent|important/, dueTasks],
  [/\b(did|have) i (assign|give|gave|create|add)|\bi (assigned|gave|created|added)|assigned by (me|the boss|abdul)|by the boss/, mine],
  [/\b(most|best|top|busiest|fewest|least|lowest|worst|slow\w*|fast\w*|quick\w*)\b/, best],
  [/average|how long|completion time|time per task|when will/, times],
  [/\b(idle|free|available|busy|active|online|doing nothing)\b|(who|anyone|anybody|which employees?) (is |are )?working/, busy],
  [/who works|how many (employees?|agents?|workers?|people|staff)|(list|name|meet|introduce|which|what|show)\b.*\b(employees|agents|workers|staff)\b(?!.*(do|did|done|complet|week|today))/, people],
  [/\b(each|every|all)\s+(of\s+)?(the\s+|my\s+|our\s+)?(employee|agent|worker|member|team)|everyone|everybody|(per|by) employee|\b(whole|entire|hr) team/, everyone],
  [/marketing|social media team/, marketing],
  [/./, several],
  [/bottleneck|bias|wording|issues?\b|problems?\b|mistakes?|errors?|audit(?!or)|duplicate|what should i|attention|to do\b|everything (ok|fine|good)|\bnews\b|(anything|what is|what's) new|happened|waiting for me|needs me/, (c) => (/new hires?/.test(c.q) ? null : problems(c))],
  [/outreach|\be-?mails?\b|\bmessages?\b|\bresumes?\b|\bcvs?\b|job desc|\bjds?\b|job ads?/, counts],
  [/\bposts?\b|publish|platform|linkedin|facebook|instagram|tiktok/, posts],
  [/\b(jobs?|vacanc\w*)\b/, jobs],
  [/\broles?\b|positions?|openings?|hiring for/, openRoles],
  [/channels?\b|sourcing plan|where (do|can|should) (you|we) (look|find|search)/, sourcingPlan],
  [/onboarding plan|30.?60|90.?day|new hires?\b|who is starting|\bhired?\b/, newHires],
  [/sales|\bleads?\b|candidate|shortlist|applicant|screening|talent pool|pipeline$|\b[a-z]\. ?[a-z]\./, candidates],
  [/./, oneEmployee],
  [/(last|latest|newest|most recent) (completed |finished )?(task|work|result)/, lastDone],
  [/running|in progress|current|open|queue|pending|working on|waiting|(how many|all|list|show|count).*\b(tasks|projects)\b/, open],
  [/complet|finish|\bdone\b|\b(did|do) we (do|get)/, completed],
  [/^(and )?(on |the )?(today|(day before )?yesterday|(this|last) (week|month)|in total|\w+day|[\d./-]+)\W*$|\bdid\b.*\bdo\b|\b(daily|weekly|monthly)\b|status|summary|report|overview|how (is|are|was|productive)|going|kpi|update|progress|\bdoing\b|did you|do today|numbers?\b|results?\b|\b(busy|idle|free|available|active)\b|\byour?\b.*(work|day|week)/, status],
];

/** The words of the Boss, without "hi", "please" and "thank you". */
const POLITE = /^\W*(?:(?:hi|hello|hey|hallo|there|dear|boss|abdul|good (?:morning|afternoon|evening|day)|how are you(?: doing)?(?: today)?|thank you|thanks?|thx|a lot|so much|very much|ok|okay|great|perfect|nice|cool|super|good|well done|good job|bye|goodbye|see you|please|sure|fine|got it|i see|yes|yeah|yep)\b[\s,.!?]*)+/;
function smallTalk(said, c) {
  const s = summary(c.scope);
  if (/\b(hi|hello|hey|hallo|good (morning|afternoon|evening|day)|how are you)\b/.test(said)) return `Hello Abdul.${c.own ? ` I am the ${nameOf(c.channel)}.` : ''} Today: ${s.completed} completed, ${s.running} running, ${s.queued} queued, ${s.blocked} blocked. What do you want to know?`;
  if (/bye|see you/.test(said)) return 'Goodbye, Abdul. The team keeps working.';
  return /thank|thx|great|good|well done|nice|perfect|cool|super/.test(said) ? 'You are welcome, Abdul.' : 'OK, Abdul. Ask me a question or give me a task.';
}

/** "How many leads today? Which tasks are blocked?" is two questions. The lecturer's question about the sales team is one. */
const SHORT = /^(?:and |how many |what about |and how many )*(?:today|yesterday|(?:this|last) (?:week|month)|in total)\W*$/i;
function questionsIn(text) {
  const parts = text.split(/\?+\s+|\?+$|,?\s+and\s+(?=(?:which|how many|who|what|when)\s+\w+)/i).map((s) => s.trim()).filter((s) => (s.split(/\s+/).length > 2 || SHORT.test(s)) && !/^(?:please )?(?:give|show|tell) me (?:all )?(?:the |more )*details?\b|^(?:thanks?|thank you|please)\b/i.test(s));
  const sales = (s) => /sales|\bleads?\b/i.test(s); if (parts.length < 2 || parts.every(sales)) return [text];
  if (/candidate/i.test(parts[0]) && parts.slice(1).some((s) => /\b(he|she|they)\b/i.test(s))) return [text]; // "the best candidate, and how many years does he have"
  // A later question may leave out what the one before it said: the person ("he") or the period.
  const out = [parts[0]]; for (const s of parts.slice(1)) {
    const last = out.at(-1); if (SHORT.test(s)) { out.push(join(last, s)); continue; }
    const who = findEmployees(understand(last))[0]; let q = who && !findEmployees(understand(s)).length ? s.replace(/\b(he|she|they)\b/i, `the ${who.name}`) : s; const day = last.match(PERIOD_WORDS)?.[0];
    if (day && !periodOf(understand(q), '') && /\b(did|was|were|completed|finished|published|written)\b/i.test(q)) q += ` ${day}`;
    out.push(q);
  }
  return out;
}
/** The answer to a message with one question or more. */
export async function ruleAnswer(channel, text, state, sources) {
  const all = questionsIn(text); if (all.length < 2) return oneAnswer(channel, text, state, sources);
  const answers = []; for (const q of all.slice(0, 3)) answers.push(await oneAnswer(channel, q, state, sources));
  return [...new Set(answers)].join('\n\n') + (all.length > 3 ? '\n\nI answered your first 3 questions. Please send the others again.' : '');
}
/** The answer to one question in the chat of one employee. `output(id)` reads the document of a task. */
async function oneAnswer(channel, text, { tasks, hiring = [] }, { pipeline, jobs: found_, output }) {
  const said = understand(text).trim(); const own = channel !== PM; const me = nameOf(channel);
  const full = said.replace(POLITE, '').replace(/^(?:ask|tell) the /, '').replace(/^(?:dear )?(?:project manager|pm)\s*[,:]\s*/, '').trim();
  // The words of a name, such as "Compliance Auditor" or "Resume Parser", must not choose the answer.
  const q = EMPLOYEES.reduce((s, e) => s.replaceAll(e.name.toLowerCase(), ' '), full).replace(/\bpm\b/g, ' ').replace(/\s+/g, ' ').trim() || full;
  const wide = own && (/\b(team|everyone|everybody|agency|company|all employees)\b/.test(q) || (/in total/.test(q) && !/\byour?\b/.test(q))); const names = findEmployees(full).filter((e) => e.id !== channel || !own); const period = periodOf(q);
  const mineOnly = own && !wide; const scope = mineOnly && !names.length ? tasks.filter((t) => t.agent === channel) : tasks;
  const c = { q, text, channel, own, wide, names, period, when: label(period), tasks, scope, pipeline, rows: pipeline.rows, jobs: found_, output, raw: hiring, hiring: hiringView(hiring),
    isFor: (t) => !names.length || names.some((e) => e.id === t.agent), about: (id) => channel === id || names.some((e) => e.id === id),
    who: names.length ? ` for the ${and(names.map((e) => e.name))}` : mineOnly ? ` for the ${me}` : '',
    /** In the chat of one employee: "and in the whole team?" */
    others: (s) => { const n = tasks.filter((t) => t.status === s).length; return mineOnly && !names.length && n > scope.filter((t) => t.status === s).length ? ` In the whole team: ${n}.` : ''; } };
  if (!q || /^(no|nope|nothing|no thanks?)\W*$/.test(q)) return smallTalk(said, c);
  if (/^(tell|give|say)\b.*\b(thanks?|thank you|well done|good job|great job)\W*(for\b.*|from me\W*)?$/.test(said)) return 'You are welcome, Abdul. The whole team is glad to hear it.';
  if (unknownPeriod(q)) return 'I do not know this period, so I did not count. I know: today, yesterday, a weekday, a date such as 2026-12-18, this week, last week, this month, last month and "in total".';
  if (/^(why|tell me more|more|details?|more details?)\W*$/.test(q)) return `Tell me which task, for example: Show task ${tasks.length ? number(tasks.at(-1).id) : 1}`;
  for (const [words, answer] of RULES) if (words.test(q)) { const a = await answer(c); if (a) return a; }
  if (/[āčēģīķļņšūž]|[а-я]/.test(q)) return `Please write to me in English. ${own ? '' : HELP}`.trim();
  if (soundsLikeWork(q) || /^(remind|call|book|buy|order|cook|translate|design|build|fix)\b/.test(q)) return `Nobody in the team can do this yet.\n${team()}`;
  return own ? `I did not understand that. I am the ${me} and I can ${skillsOf(channel)}.\nAsk me: What did you do today?\nOr give me work, for example: ${example(channel)}` : `I did not understand that. ${HELP}`;
}
