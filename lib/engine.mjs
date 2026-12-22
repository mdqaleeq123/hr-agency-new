// Moves a task through its life: Queued -> In Progress -> Completed or Blocked.
import { doTask, pickEmployee, statusReport, teamAudit, auditsTeam } from './employees.mjs';
import { isPost } from './posts.mjs';
import { noteOf } from './parse.mjs';
import { aiOn, aiTask } from './ai.mjs';
import { wantsJobs, jobTask, jobRows } from './jobs.mjs';
import { loadHiring, hiringView } from './hiring.mjs';
import { tries } from './store.mjs';
import { TITLES } from '../scripts/runlog.mjs';
import { formatKpis, nameOf, newest } from '../dashboard/metrics.js';

const PM = 'hr-chief-of-staff';
const REPORT = /status|summary|overview|daily report|weekly report|progress|audit the team/i;

async function perform(store, task, again) {
  if (task.agent === PM && task.assignedBy === 'Schedule' && task.title === TITLES[PM]) return (await import('./daily.mjs')).finishRun(store, task);
  const jobs = wantsJobs(task.title);
  if (task.agent !== PM) {
    if (task.agent === 'talent-sourcer' && jobs) return jobTask(task, noteOf(task));
    await loadHiring(store);
    if (!aiOn()) return doTask(task.agent, task);
    try { return await aiTask(task.agent, task); } catch (e) { console.error('AI task failed, using rules:', e.message); return doTask(task.agent, task); }
  }
  // The Project Manager reports, or gives the work to the right employee and waits for the result.
  const text = `${task.title}\n${task.description}`;
  if (auditsTeam(task.title)) return teamAudit((await store.state()).tasks, task.id);
  if (!jobs && !isPost(text) && REPORT.test(text)) return statusReport((await store.state()).tasks, task.id);
  const agent = jobs ? 'talent-sourcer' : pickEmployee(text);
  if (!agent) return { status: 'Blocked', blockedReason: 'I do not know who should do this. Press Try again with a note that names the work, for example "job ad", "sourcing plan", "score candidates", "onboarding plan" or "hiring numbers".' };
  // After an interruption the work may have been handed over already. Then that task is used, not a second one.
  const given = again && (await store.state()).tasks.find((t) => t.assignedBy === 'Project Manager' && t.agent === agent && t.title === task.title && t.description === task.description && t.status !== 'Blocked' && Date.parse(t.timestamp) >= Date.parse(task.timestamp));
  const { id } = given || await store.create({ agent, title: task.title, description: task.description, priority: task.priority, deadline: task.deadline, assignedBy: 'Project Manager' });
  const child = await work(store, id, { closeParent: false, again });
  if (child.status !== 'Completed') return { status: 'Blocked', blockedReason: `Given to the ${nameOf(agent)} as ${child.id}, which is ${child.status.toLowerCase()}. Open ${child.id} and press Try again there. Why: ${child.blockedReason}` };
  return handedOver(child, await store.output(child.id));
}
const handedOver = (child, output) => ({ status: 'Completed', result: `Given to the ${nameOf(child.agent)} as ${child.id}. ${child.result}`, kpis: formatKpis({ delegated: 1 }), output: `The ${nameOf(child.agent)} did this in ${child.id}.\n\n${output}` });

/** Without a second try the task would stay "In Progress" when the Sheet is busy. */
const finish = (store, id, result) => tries(() => store.finish(id, result));

/** Does one task. `closeParent`: a finished task also finishes the Project Manager's task that waited for it. `again`: it was interrupted before. */
export async function work(store, id, { closeParent = true, again = false } = {}) {
  const { claimed, task } = await store.claim(id);
  if (!claimed) return task;
  let result;
  try { result = await perform(store, task, again); } catch (e) {
    console.error('task failed', id, e);
    result = { status: 'Blocked', blockedReason: `This stopped because of a technical problem, not because of your task. Press Try again. If it happens again, check that the Google Sheet is connected. Details: ${e.message}` };
  }
  const { email, ...rest } = result;
  const done = await finish(store, id, rest);
  if (email) await tries(() => store.brief()); // a daily run that was interrupted still sends its report
  if (closeParent && done.status === 'Completed' && done.assignedBy === 'Project Manager') {
    const waiting = new RegExp(`^(Given|Delegated) to .+ as ${id},`);
    const parent = (await store.state()).tasks.find((t) => t.status === 'Blocked' && waiting.test(t.blockedReason));
    if (parent) await finish(store, parent.id, handedOver(done, result.output));
  }
  return done;
}

/** The daily run picks up anything still waiting. */
export async function workQueue(store, only = () => true) {
  const waiting = (await tries(() => store.state())).tasks.filter((t) => (t.status === 'Queued' || t.status === 'In Progress') && only(t));
  const done = []; const failed = [];
  for (const t of waiting) { // one error must not stop the others; those get a second try at the end
    try { done.push(await work(store, t.id, { again: t.status === 'In Progress' })); } catch (e) { console.error(e); failed.push(t); }
  }
  for (const t of failed) done.push(await work(store, t.id, { again: true }));
  return done;
}

const newestOf = (tasks, agent, kpi) => tasks.filter((t) => t.agent === agent && t.status === 'Completed' && t.kpis.includes(kpi + '=')).reverse().sort((a, b) => newest(a.completedAt, b.completedAt))[0];
/** Reads the document of a task once and keeps its rows. */
const reader = (read) => { const kept = new Map(); return async (store, t) => { if (!kept.has(t.id)) { const rows = read(await store.output(t.id)); kept.clear(); kept.set(t.id, rows); } return kept.get(t.id); }; };

const pipelineRows = reader((text) => text.split('\n').filter((l) => l.startsWith('| ')).slice(1).map((l) => { const c = l.split('|').map((s) => s.trim()).slice(1, -1); return { candidate: c[0], role: c[1], score: Number(c[2]), stage: c[3], missing: c[4].replaceAll(';', ','), source: c[5] || '', company: c[6] || '-', id: c[7] || '' }; }));
/** The newest scores, for the reports and the chat. What the Boss removed since then is left out, and a hired person is "Hired" at once. */
export async function latestPipeline(store, tasks, hiring) {
  const t = newestOf(tasks, 'pipeline-manager', 'candidates');
  if (!t) return { taskId: '', updated: '', rows: [] };
  const { candidates, roles, hires } = hiringView(hiring); const has = (list, id) => list.some((x) => x.id === id);
  const rows = (await pipelineRows(store, t)).filter((r) => !r.id || has(roles, r.role)).map((r) => (hires.some((h) => h.candidate === r.id) ? { ...r, stage: 'Hired' } : r)).filter((r) => !r.id || r.stage === 'Hired' || has(candidates, r.id));
  return { taskId: t.id, updated: t.completedAt, rows };
}

const jobList = reader(jobRows);
/** The newest live job search. */
export async function latestJobs(store, tasks) {
  const t = newestOf(tasks, 'talent-sourcer', 'jobs');
  if (!t) return { taskId: '', title: '', updated: '', result: '', rows: [] };
  return { taskId: t.id, title: t.title, updated: t.completedAt, result: t.result, rows: await jobList(store, t) };
}
