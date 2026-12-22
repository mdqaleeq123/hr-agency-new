#!/usr/bin/env node
// The daily run: 7 employees do their routine, anything still queued on the dashboard gets done,
// then the Project Manager audits the day and sends the email report. Every step is a row in the ledger.
//   node scripts/run_all.mjs            all employees, once per weekday
//   node scripts/run_all.mjs --force    ignore the weekday and already-ran checks
//   node scripts/run_all.mjs --only resume-parser
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './agents.mjs';
import { logRun, readToday } from './runlog.mjs';
import { sheetConfigured } from './sheet_bridge.mjs';
import { sendBrief } from './daily_brief.mjs';
import { runRoutine } from '../lib/employees.mjs';
import { workQueue } from '../lib/engine.mjs';
import { getStore } from '../lib/store.mjs';
import { loadHiring } from '../lib/hiring.mjs';
import { wantsJobs } from '../lib/jobs.mjs';
import { iso, today } from '../dashboard/metrics.js';

const ORDER = ['resume-parser', 'talent-sourcer', 'jd-outreach-writer', 'pipeline-manager', 'onboarding-coordinator', 'hr-analyst', 'compliance-auditor'];
const PM = 'hr-chief-of-staff';
const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;
const force = process.argv.includes('--force');
if (only && !ORDER.includes(only)) { console.error(`Unknown employee. Use one of: ${ORDER.join(', ')}`); process.exit(1); }

const weekday = new Date(`${today()}T00:00:00Z`).getUTCDay();
const done = new Set(readToday().filter((r) => ['ok', 'partial'].includes(r.status)).map((r) => r.agent));
if (fs.existsSync(path.join(ROOT, 'PAUSED'))) { console.log('PAUSED file found: nothing was run.'); process.exit(0); }
if (!force && (weekday === 0 || weekday === 6)) { console.log('Weekend in Asia/Karachi: nothing to run (use --force to run anyway).'); process.exit(0); }
if (!force && !only && done.has(PM)) { console.log('Already ran today (use --force to run again).'); process.exit(0); }

let undelivered = 0;
let failed = 0;
async function log(agent, r, startedAt) {
  const out = await logRun({ agent, startedAt, ...r });
  if (!out.sheet.delivered) undelivered++;
  if (r.status === 'failed') failed++;
  console.log(`[${r.status.padEnd(7)}] ${agent.padEnd(24)} ${r.summary} | ${out.sheet.delivered ? `${out.sheet.where}: row added` : `queued locally: ${out.sheet.detail}`}`);
}

console.log('== HR Agency run ==');
try { await loadHiring(getStore()); } catch (e) { console.error(`Could not read new candidates and roles: ${e.message}`); }
for (const agent of ORDER) {
  if ((only && only !== agent) || (!force && done.has(agent))) continue;
  const startedAt = iso();
  let r;
  try { r = runRoutine(agent); } catch (e) { r = { summary: `Run crashed: ${e.message.replace(/https?:\/\/\S+/g, '').slice(0, 150)}`, status: 'failed' }; }
  await log(agent, r, startedAt);
}
if (only) process.exit(failed ? 1 : 0);

const startedAt = iso();
const store = getStore();
try {
  // Repeat the Boss's last job search every day, so new jobs are in the daily email.
  const last = (await store.state()).tasks.filter((t) => t.agent === 'talent-sourcer' && t.status === 'Completed' && wantsJobs(t.title)).at(-1);
  if (last) await store.create({ agent: 'talent-sourcer', title: last.title, description: 'Daily repeat of the last job search', priority: 'Medium', deadline: today(), assignedBy: 'Schedule' });
  const picked = await workQueue(store);
  if (picked.length) console.log(`Worked on ${picked.length} waiting dashboard task(s): ${picked.map((t) => `${t.id} ${t.status}`).join(', ')}`);
  const reported = new Set(readToday().filter((r) => ['ok', 'partial'].includes(r.status)).map((r) => r.agent));
  const missing = ORDER.filter((a) => !reported.has(a));
  // Logged first, so the Project Manager's own row is in the report it sends.
  await log(PM, { summary: missing.length ? `Audited the team. No good run today from: ${missing.join(', ')}` : 'Audited all 7 employees and prepared the daily report', status: missing.length ? 'partial' : 'ok', output: missing.length ? `Missing: ${missing.join(', ')}` : 'All 7 employees reported today.' }, startedAt);
  const brief = await sendBrief(store);
  console.log('\n' + brief.text + '\n' + (brief.emailed ? 'EMAIL: sent to the sheet owner' : `EMAIL: not sent (${brief.detail})`));
  if (sheetConfigured() && !brief.emailed) failed++;
} catch (e) { console.error(`Project Manager step failed: ${e.message}`); failed++; }

if (sheetConfigured() && undelivered) console.error(`${undelivered} row(s) did not reach the Google Sheet.`);
process.exit(failed || (sheetConfigured() && undelivered) ? 1 : 0);
