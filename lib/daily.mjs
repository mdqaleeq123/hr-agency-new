// The daily run on the hosted site. Vercel calls /api/daily every weekday at 12:00 UTC or up to an hour later:
// 14:00 to 15:00 in Riga in winter, 15:00 to 16:00 in summer.
// 7 employees do their routine, the last job search is repeated, waiting tasks are done, then the
// Project Manager audits the day and the Sheet emails the report to its owner.
import { runRoutine, dailyCheck } from './employees.mjs';
import { workQueue } from './engine.mjs';
import { loadHiring } from './hiring.mjs';
import { wantsJobs } from './jobs.mjs';
import { noteOf } from './parse.mjs';
import { tries } from './store.mjs';
import { TITLES } from '../scripts/runlog.mjs';
import { iso, today, dayOf, dayText, nameOf, lastRun } from '../dashboard/metrics.js';

export const TEAM = ['resume-parser', 'talent-sourcer', 'jd-outreach-writer', 'pipeline-manager', 'onboarding-coordinator', 'hr-analyst', 'compliance-auditor'];
const PM = 'hr-chief-of-staff';

/** Why the run may not start now, or '' if it may. */
export function closed(now = iso()) {
  const utc = new Date(now); const weekday = utc.getUTCDay();
  if (weekday === 0 || weekday === 6) return 'It is the weekend';
  const time = utc.toISOString().slice(11, 16);
  return time < '12:00' || time > '13:20' ? 'It is not time for the daily run' : '';
}

/** Repeats the last job search, with the words of its note, once a day. */
export async function repeatSearch(store) {
  const { tasks } = await tries(() => store.state());
  if (tasks.some((t) => t.description.startsWith(REPEAT) && dayOf(t.timestamp) === today())) return;
  const last = tasks.filter((t) => t.agent === 'talent-sourcer' && t.status === 'Completed' && wantsJobs(t.title)).at(-1);
  if (last) await store.create({ agent: 'talent-sourcer', title: last.title, description: REPEAT + (noteOf(last) ? `\nBoss note: ${noteOf(last)}` : ''), priority: 'Medium', deadline: today(), assignedBy: 'Schedule' });
}
const REPEAT = 'Daily repeat of the last job search';

/** Claims a row. After a failed answer the claim may be saved already, and then it is still ours. */
async function claimed(store, id) {
  const from = Math.floor(Date.now() / 1000) * 1000; let failed = false;
  return tries(async () => {
    try { const { claimed: ok, task } = await store.claim(id); return ok || (failed && task.status === 'In Progress' && Date.parse(task.startedAt) >= from); } catch (e) { failed = true; throw e; }
  });
}

export async function dailyRun(store) {
  // The same time on every row of a day: the Sheet then adds each row once, even if the run is called twice.
  const timestamp = iso(new Date(`${today()}T12:00:00Z`));
  // A run that was started by hand on a computer has another time on its rows, so the day is compared too.
  const run = lastRun((await tries(() => store.state())).tasks); if (run?.status === 'Completed' && dayOf(run.timestamp) === today()) return { ran: false, reason: 'Already ran today' };
  await tries(() => loadHiring(store)); // before the claim: without the real people and roles nothing is written, and the run can be called again
  // Only one caller can claim the Project Manager's row, so the team works and the email goes out once a day.
  const audit = await tries(() => store.record(row(timestamp, PM, { status: 'Queued' })));
  if (!(await claimed(store, audit.id))) return { ran: false, reason: 'Already ran today' };
  const { email, problems, ...check } = await teamWork(store, { ...audit, timestamp });
  await tries(() => store.finish(audit.id, check));
  await tries(() => store.brief());
  return { ran: true, problems };
}

const row = (timestamp, agent, rest) => ({ timestamp, assignedBy: 'Schedule', agent, title: TITLES[agent], description: TITLES[agent], priority: 'Medium', deadline: today(), ...rest });
const rowsOf = (tasks, audit) => tasks.filter((t) => t.timestamp === audit.timestamp && TEAM.includes(t.agent) && t.title === TITLES[t.agent]);

/** "Start again" on the Project Manager's row of an interrupted run: today the missing work is done, an older day is only closed. */
export async function finishRun(store, audit) {
  if (dayOf(audit.timestamp) === today()) { await loadHiring(store); const { problems, ...result } = await teamWork(store, audit); return result; }
  const { tasks } = await tries(() => store.state()); const rows = rowsOf(tasks, audit); const day = dayText(dayOf(audit.timestamp), true);
  return { status: 'Completed', kpis: '', result: `The daily run of ${day} stopped early. ${rows.length} of ${TEAM.length} employees finished. The next run does the work again`, output: `# Daily run of ${day}\n\nIt stopped early. These employees finished:\n${rows.map((t) => `- ${nameOf(t.agent)} (${t.id}): ${t.result}`).join('\n') || '- nobody'}` };
}

/** The work of the 7 employees, the waiting tasks, and the Project Manager's check of it. */
async function teamWork(store, audit) {
  const problems = []; const { timestamp } = audit; const finished = rowsOf((await tries(() => store.state())).tasks, audit);
  for (const agent of TEAM.filter((a) => !finished.some((t) => t.agent === a))) {
    const startedAt = iso();
    try {
      let r;
      try { r = runRoutine(agent); } catch (e) { console.error(e); r = { status: 'failed', summary: 'The daily work stopped because of a technical problem. Press Try again to run it now', kpis: '', output: '' }; }
      const failed = r.status === 'failed';
      if (failed) problems.push(`the ${nameOf(agent)} did not finish`);
      const done = row(timestamp, agent, { status: failed ? 'Blocked' : 'Completed', result: (r.status === 'partial' ? 'Needs review: ' : '') + r.summary, startedAt, completedAt: failed ? '' : iso(), blockedReason: failed ? r.summary : '', kpis: r.kpis });
      await tries(() => store.record(done, r.output)); // the Sheet adds the same row only once
    } catch (e) { console.error(e); problems.push(`the row of the ${nameOf(agent)} was not saved`); }
  }
  try {
    await repeatSearch(store);
  } catch (e) { console.error(e); problems.push('the last job search was not repeated'); }
  try {
    await workQueue(store, (t) => t.id !== audit.id);
  } catch (e) { console.error(e); problems.push('some waiting tasks were not done'); }
  const { tasks } = await tries(() => store.state());
  return { ...dailyCheck(tasks, rowsOf(tasks, audit), problems, audit.id), email: true, problems: problems.length };
}
