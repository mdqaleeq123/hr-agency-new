// Moves a task through its life: Queued -> In Progress -> Completed or Blocked.
import { doTask, pickEmployee, statusReport } from './employees.mjs';
import { aiOn, aiTask } from './ai.mjs';
import { wantsJobs, jobTask, jobRows } from './jobs.mjs';
import { loadHiring } from './hiring.mjs';
import { formatKpis, nameOf } from '../dashboard/metrics.js';

async function perform(store, task) {
  if (task.agent !== 'hr-chief-of-staff') {
    if (task.agent === 'talent-sourcer' && wantsJobs(task.title)) return jobTask(task);
    await loadHiring(store);
    if (!aiOn()) return doTask(task.agent, task);
    try { return await aiTask(task.agent, task); } catch (e) { console.error('AI task failed, using rules:', e.message); return doTask(task.agent, task); }
  }
  // The Project Manager reports, or hands the work to the right employee and waits for the result.
  const text = `${task.title}\n${task.description}`;
  if (!wantsJobs(task.title) && /status|summary|overview|daily report|weekly report|progress|audit the team/i.test(text)) return statusReport((await store.state()).tasks);
  const agent = wantsJobs(task.title) ? 'talent-sourcer' : pickEmployee(text);
  if (!agent) return { status: 'Blocked', blockedReason: 'I could not tell which employee should do this. Add a note that names the employee or the kind of work, then retry.' };
  const child = await work(store, (await store.create({ agent, title: task.title, description: task.description, priority: task.priority, deadline: task.deadline, assignedBy: 'Project Manager' })).id);
  const handed = `Delegated to ${nameOf(agent)} as ${child.id}`;
  if (child.status !== 'Completed') return { status: 'Blocked', blockedReason: `${handed}, which is ${child.status.toLowerCase()}: ${child.blockedReason}` };
  return { status: 'Completed', result: `${handed}. ${child.result}`, kpis: formatKpis({ delegated: 1 }), output: `${handed}.\n\n${await store.output(child.id)}` };
}

export async function work(store, id) {
  const { claimed, task } = await store.claim(id);
  if (!claimed) return task;
  let result;
  try { result = await perform(store, task); } catch (e) { result = { status: 'Blocked', blockedReason: `Something went wrong: ${e.message}` }; }
  return store.finish(id, result);
}

/** The daily run picks up anything still waiting. */
export async function workQueue(store, only = () => true) {
  const waiting = (await store.state()).tasks.filter((t) => (t.status === 'Queued' || t.status === 'In Progress') && only(t));
  const done = [];
  for (const t of waiting) done.push(await work(store, t.id));
  return done;
}

/** Candidate rows from the newest pipeline output, for the reports and the chat. */
const cache = new Map();
export async function latestPipeline(store, tasks) {
  const t = tasks.filter((x) => x.agent === 'pipeline-manager' && x.status === 'Completed' && x.kpis.includes('candidates=')).sort((a, b) => b.completedAt.localeCompare(a.completedAt))[0];
  if (!t) return { taskId: '', updated: '', rows: [] };
  if (!cache.has(t.id)) {
    const rows = (await store.output(t.id)).split('\n').filter((l) => l.startsWith('| ')).slice(1).map((l) => { const c = l.split('|').map((s) => s.trim()).slice(1, -1); return { candidate: c[0], role: c[1], score: Number(c[2]), stage: c[3], missing: c[4], source: c[5] || '', company: c[6] || '-', id: c[7] || '' }; });
    cache.clear(); cache.set(t.id, rows);
  }
  return { taskId: t.id, updated: t.completedAt, rows: cache.get(t.id) };
}

/** The newest live job search. */
const jobCache = new Map();
export async function latestJobs(store, tasks) {
  const t = tasks.filter((x) => x.agent === 'talent-sourcer' && x.status === 'Completed' && x.kpis.startsWith('jobs=')).sort((a, b) => b.completedAt.localeCompare(a.completedAt))[0];
  if (!t) return { taskId: '', title: '', updated: '', result: '', rows: [] };
  if (!jobCache.has(t.id)) { const rows = jobRows(await store.output(t.id)); jobCache.clear(); jobCache.set(t.id, rows); }
  return { taskId: t.id, title: t.title, updated: t.completedAt, result: t.result, rows: jobCache.get(t.id) };
}
