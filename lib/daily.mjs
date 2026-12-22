// The daily run on the hosted site. Vercel calls /api/daily every weekday at 12:00 UTC or up to an hour later:
// 14:00 to 15:00 in Riga in winter, 15:00 to 16:00 in summer.
// 7 employees do their routine, the last job search is repeated, waiting tasks are done, then the
// Project Manager audits the day and the Sheet emails the report to its owner.
import { runRoutine } from './employees.mjs';
import { workQueue } from './engine.mjs';
import { loadHiring } from './hiring.mjs';
import { wantsJobs } from './jobs.mjs';
import { TITLES } from '../scripts/runlog.mjs';
import { iso, today } from '../dashboard/metrics.js';

export const TEAM = ['resume-parser', 'talent-sourcer', 'jd-outreach-writer', 'pipeline-manager', 'onboarding-coordinator', 'hr-analyst', 'compliance-auditor'];
const PM = 'hr-chief-of-staff';

/** Why the run may not start now, or '' if it may. */
export function closed(now = iso()) {
  const utc = new Date(now); const weekday = utc.getUTCDay();
  if (weekday === 0 || weekday === 6) return 'It is the weekend';
  const time = utc.toISOString().slice(11, 16);
  return time < '12:00' || time > '13:20' ? 'It is not time for the daily run' : '';
}

export async function dailyRun(store) {
  // The same time on every row of a day: the Sheet then adds each row once, even if the run is called twice.
  const timestamp = iso(new Date(`${today()}T12:00:00Z`));
  const row = (agent, rest) => ({ timestamp, assignedBy: 'Schedule', agent, title: TITLES[agent], description: TITLES[agent], priority: 'Medium', deadline: today(), ...rest });
  // Only one caller can claim the Project Manager's row, so the team works and the email goes out once a day.
  const audit = await store.record(row(PM, { status: 'Queued' }));
  if (!(await store.claim(audit.id)).claimed) return { ran: false, reason: 'Already ran today' };

  const problems = [];
  try { await loadHiring(store); } catch (e) { problems.push('new candidates and roles were not read'); console.error(e); }
  for (const agent of TEAM) {
    const startedAt = iso();
    try {
      let r;
      try { r = runRoutine(agent); } catch (e) { console.error(e); r = { status: 'failed', summary: 'The routine stopped with an error', kpis: '', output: '' }; }
      const failed = r.status === 'failed';
      if (failed) problems.push(agent);
      await store.record(row(agent, { status: failed ? 'Blocked' : 'Completed', result: (r.status === 'partial' ? 'Needs review: ' : '') + r.summary, startedAt, completedAt: failed ? '' : iso(), blockedReason: failed ? r.summary : '', kpis: r.kpis }), r.output);
    } catch (e) { console.error(e); problems.push(agent); }
  }
  try {
    const last = (await store.state()).tasks.filter((t) => t.agent === 'talent-sourcer' && t.status === 'Completed' && wantsJobs(t.title)).at(-1);
    if (last) await store.create({ agent: 'talent-sourcer', title: last.title, description: 'Daily repeat of the last job search', priority: 'Medium', deadline: today(), assignedBy: 'Schedule' });
    await workQueue(store, (t) => t.id !== audit.id);
  } catch (e) { console.error(e); problems.push('waiting tasks'); }
  const result = problems.length ? `Needs review: audited the team. Problems with: ${problems.join(', ')}` : 'Audited all 7 employees and prepared the daily report';
  await store.finish(audit.id, { status: 'Completed', result, output: result });
  await store.brief();
  return { ran: true, problems: problems.length };
}
