// Answers the Boss from the live ledger. Every number comes from dashboard/metrics.js.
import { EMPLOYEES, findEmployee, nameOf, summary, employeeReport, completedIn, range, postsByPlatform, publishedIn, isOverdue, duration, dayOf, today, KPIS } from '../dashboard/metrics.js';
import { wantsTask, parseTask } from './parse.mjs';
import { wantsJobs } from './jobs.mjs';
import { aiOn, aiChat } from './ai.mjs';

const PM = 'hr-chief-of-staff';
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const is = (n) => (n === 1 ? 'is' : 'are');
const list = (tasks, f) => tasks.slice(0, 10).map((t) => `- ${t.id}: ${f(t)}`).join('\n') + (tasks.length > 10 ? `\n- and ${tasks.length - 10} more on the Tasks page` : '');
const taskLine = (t) => `${t.title} (${nameOf(t.agent)}, ${t.status}${t.deadline ? `, due ${t.deadline}` : ''})`;

function aboutEmployee(tasks, id, period) {
  const r = employeeReport(tasks, id, period);
  const when = period === 'week' ? 'this week' : 'today';
  const lines = [`${r.name} is ${r.active ? `active, working on ${r.current.id}: ${r.current.title}` : 'idle'}.`, `Completed ${when}: ${r.completed}. Pending: ${r.pending}. Blocked: ${r.blocked}. Average time: ${duration(r.averageSeconds)}.`];
  const done = completedIn(tasks.filter((t) => t.agent === id), range(period)).reverse();
  if (done.length) lines.push(list(done, (t) => t.result || t.title));
  else if (r.last) lines.push(`Last finished: ${r.last.id} on ${dayOf(r.last.completedAt)}. ${r.last.result}`);
  return lines.join('\n');
}

export function ruleAnswer(channel, text, { tasks, hiring = [] }, pipeline) {
  const q = text.toLowerCase();
  const period = /week/.test(q) ? 'week' : 'today';
  const when = period === 'week' ? 'this week' : 'today';
  const own = channel !== PM;
  const scope = own ? tasks.filter((t) => t.agent === channel) : tasks;

  if (/block|stuck/.test(q)) {
    const b = scope.filter((t) => t.status === 'Blocked');
    return b.length ? `${plural(b.length, 'task')} ${is(b.length)} blocked:\n${list(b, (t) => `${t.title} (${nameOf(t.agent)}). Why: ${t.blockedReason}`)}` : 'No tasks are blocked.';
  }
  if (/overdue|late\b/.test(q)) { const o = scope.filter((t) => isOverdue(t)); return o.length ? `${plural(o.length, 'task')} ${is(o.length)} overdue:\n${list(o, taskLine)}` : 'No tasks are overdue.'; }
  if (/(which|who).*(most|best|top)|most (tasks|productive)/.test(q)) {
    const ranked = EMPLOYEES.map((e) => employeeReport(tasks, e.id, period)).sort((a, b) => b.completed - a.completed);
    if (!ranked[0].completed) return `Nobody has completed a task ${when} yet.`;
    const top = ranked.filter((r) => r.completed === ranked[0].completed);
    return `${top.map((r) => r.name).join(' and ')} completed the most tasks ${when}: ${ranked[0].completed}${top.length > 1 ? ' each' : ''}.\n` + ranked.filter((r) => r.completed).map((r) => `- ${r.name}: ${r.completed}`).join('\n');
  }
  if (!own && /\b(each|every|all)\s+(of\s+)?(the\s+|my\s+|our\s+)?(employee|agent|worker|member|team)|everyone|everybody|whole team/.test(q)) {
    return `Work ${when}, by employee:\n` + EMPLOYEES.map((e) => { const done = completedIn(tasks.filter((t) => t.agent === e.id), range(period)); return `- ${e.name}: ${done.length ? `${done.length} done. Latest: ${done.at(-1).title}` : 'nothing finished yet'}`; }).join('\n');
  }
  if (/\bposts?\b|publish|platform/.test(q)) {
    const done = completedIn(tasks, range(period)).filter((t) => /posts=/.test(t.kpis));
    const by = Object.entries(postsByPlatform(done));
    const out = publishedIn(tasks, range(period));
    const online = {}; for (const p of out) online[p.platform] = (online[p.platform] || 0) + p.published;
    const held = out.length ? `Published ${when}: ${Object.entries(online).map(([p, n]) => `${n} on ${p}`).join(', ')}.\n${out.map((p) => `- ${p.id}: ${p.title}, at ${p.publishedAt.slice(11, 16)}. ${p.links.join(' ')}`).join('\n')}`
      : `Published: 0 ${when}. You publish a draft yourself, then add its link on the task.`;
    return by.length ? `${held}\nPost drafts written ${when}: ${by.map(([p, n]) => `${n} for ${p}`).join(', ')}.\n${list(done, (t) => t.title)}` : `${held}\nNo post drafts were written ${when}.`;
  }
  const lead = /sales|\bleads?\b|candidate|shortlist|applicant/.test(q);
  const named = findEmployee(text);
  if (lead && !(named && !/sales|\bleads?\b/.test(q))) {
    if (!pipeline.rows.length) return 'We are an HR agency, so our leads are candidates. No candidates have been scored yet.';
    const fresh = dayOf(pipeline.updated) === today();
    const c = pipeline.rows;
    const news = hiring.filter((r) => r.type === 'Candidate' && r.status === 'Active' && dayOf(r.addedAt) === today());
    return `We are an HR agency, so our leads are candidates and our sales team is the Talent Sourcer and the Pipeline Manager.\n` +
      `New leads added today: ${news.length}${news.length ? ` (${news.map((r) => `${r.title} from ${r.data.source}`).join(', ')})` : ''}.\n` +
      `${plural(c.length, 'candidate')} in the pipeline, ${c.filter((x) => x.stage === 'Shortlisted').length} shortlisted. ${fresh ? `Scored today in ${pipeline.taskId}.` : `None were scored today. Last scored on ${dayOf(pipeline.updated)} in ${pipeline.taskId}.`}\n` +
      c.map((x) => `- ${x.candidate}${x.company !== '-' ? ` (${x.company})` : ''}: ${x.role}, score ${x.score}, ${x.stage}, source: ${x.source.toLowerCase()}${x.missing !== 'none' ? `, missing ${x.missing}` : ''}`).join('\n');
  }
  if (named && !own) return aboutEmployee(tasks, named.id, period);
  if (/running|in progress|active|current|open|queue|pending|working on|how many (tasks|projects)/.test(q) && !/complet|finish|done/.test(q)) {
    const run = scope.filter((t) => t.status === 'In Progress'); const wait = scope.filter((t) => t.status === 'Queued');
    return `${plural(run.length, 'task')} ${is(run.length)} running and ${plural(wait.length, 'task')} ${is(wait.length)} queued.${run.length + wait.length ? '\n' + list([...run, ...wait], taskLine) : ''}\nBlocked: ${scope.filter((t) => t.status === 'Blocked').length}.`;
  }
  if (own && !/^\s*(hi|hello|help)\b/.test(q)) return aboutEmployee(tasks, channel, period);
  if (/complet|finish|\bdone\b/.test(q)) { const d = completedIn(scope, range(period)).reverse(); return d.length ? `${plural(d.length, 'task')} completed ${when}:\n${list(d, (t) => `${nameOf(t.agent)}: ${t.result || t.title}`)}` : `No tasks were completed ${when}.`; }
  if (/status|summary|report|overview|how (is|are)|going|kpi/.test(q)) {
    const s = summary(tasks, period);
    return `${period === 'week' ? 'This week' : 'Today'}: ${s.completed} completed, ${s.running} running, ${s.queued} queued, ${s.blocked} blocked, ${s.overdue} overdue. Average time: ${duration(s.averageSeconds)}.` + Object.entries(s.kpis).map(([k, v]) => `\n- ${KPIS[k][0]}: ${v}`).join('');
  }
  return own ? `I am the ${nameOf(channel)}. Ask what I am working on, what I finished today, or give me a task like "Assign a task: ... due tomorrow".`
    : 'I answer from the live ledger. You can ask:\n- How many tasks are running?\n- Which tasks are blocked, and why?\n- Who completed the most tasks this week?\n- How many leads were generated today?\n- How many posts were published today?\n- Assign a new task to the Content Writer: write 3 LinkedIn posts about our new service, due tomorrow';
}

/** Returns the reply and any tasks it created. The caller starts work on those tasks. */
export async function respond(store, channel, message) {
  const { latestPipeline, latestJobs, work } = await import('./engine.mjs');
  const state = await store.state();
  const created = [];
  const createTask = async (t) => { const task = await store.create({ ...t, assignedBy: 'Boss' }); created.push(task); return task; };
  // A live job search is quick, so the answer comes back in the same message.
  if ((channel === PM || channel === 'talent-sourcer') && wantsJobs(message)) {
    const task = await createTask({ agent: 'talent-sourcer', title: message.replace(/\s+/g, ' ').slice(0, 120), description: message, priority: 'Medium', deadline: today() });
    const done = await work(store, task.id);
    if (done.status !== 'Completed') return { reply: `${task.id}: ${done.blockedReason}`, created: [done], mode: 'rules' };
    const { rows } = await latestJobs(store, [done]);
    const some = [...new Set(rows.map((r) => r.area))].flatMap((a) => rows.filter((r) => r.area === a).slice(0, 3));
    return { reply: `${done.result}\n${some.map((r) => `- ${r.title}, ${r.company}, ${r.place}${r.salary ? `, ${r.salary}` : ''}\n  ${r.url}`).join('\n')}\nThe full list is on the Jobs page (${task.id}).`, created: [done], mode: 'rules' };
  }
  const pipeline = await latestPipeline(store, state.tasks);
  const limit = Number(process.env.MAX_AI_MESSAGES_PER_DAY || 100);
  const usedToday = state.chat.filter((m) => m.sender === 'Boss' && dayOf(m.timestamp) === today()).length;
  if (aiOn() && usedToday < limit) {
    const turns = [];
    for (const m of state.chat.filter((x) => x.channel === channel).slice(-12)) {
      const role = m.sender === 'Boss' ? 'user' : 'assistant';
      if (turns.length || role === 'user') turns.push({ role, content: m.message });
    }
    try { return { reply: await aiChat({ channel, message, history: turns, state, pipeline, createTask }), created, mode: 'ai' }; } catch (e) {
      console.error('AI chat failed, using rules:', e.message);
      if (created.length) return { reply: `Created ${created.map((t) => t.id).join(', ')}.`, created, mode: 'rules' }; // never create it twice
    }
  }
  if (wantsTask(message)) {
    const t = parseTask(message, channel === PM ? null : channel);
    if (!t.agent) return { reply: `Who should do it? Name one: ${EMPLOYEES.map((e) => e.name).join(', ')}. For example: "Assign a new task to the Content Writer: ..."`, created, mode: 'rules' };
    if (!t.title) return { reply: 'What should the task be? For example: "Assign a new task to the Content Writer: write 3 LinkedIn posts about our new service, due tomorrow"', created, mode: 'rules' };
    const task = await createTask(t);
    return { reply: `Done. ${task.id} is assigned to the ${nameOf(task.agent)}.\n- Task: ${task.title}\n- Priority: ${task.priority}\n- Deadline: ${task.deadline || 'none'}\nThe employee is starting now. You can follow it on the Tasks page.`, created, mode: 'rules' };
  }
  return { reply: ruleAnswer(channel, message, state, pipeline), created, mode: 'rules' };
}
