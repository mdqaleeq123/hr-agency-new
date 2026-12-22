#!/usr/bin/env node
// Shared run logger. Every routine calls this once per run. It appends one line to runlog.jsonl
// and one row to the ledger (columns: see CONTRACT.md).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pushTask, sheetConfigured } from './sheet_bridge.mjs';
import { getStore } from '../lib/store.mjs';
import { iso, today } from '../dashboard/metrics.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOG = process.env.RUNLOG || path.join(ROOT, 'runlog.jsonl');
const STATUSES = new Set(['ok', 'partial', 'failed']);
export const TITLES = { 'hr-chief-of-staff': 'Daily audit and report', 'talent-sourcer': 'Daily sourcing plan', 'resume-parser': 'Daily resume check', 'jd-outreach-writer': 'Daily job ads and messages',
  'pipeline-manager': 'Daily candidate scores', 'onboarding-coordinator': 'Daily onboarding plans', 'hr-analyst': 'Daily hiring numbers', 'compliance-auditor': 'Daily data and wording check' };

// Refuse records that carry secrets or candidate contact details.
const PII = [/[\w.+-]+@[\w-]+\.[\w.]+/, /\+?\d[\d\s().-]{8,}\d/, /https?:\/\//i, /(api[_-]?key|password|token)\s*[:=]/i];

export function readToday() {
  if (!fs.existsSync(LOG)) return [];
  return fs.readFileSync(LOG, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((r) => r.timestamp.startsWith(today()));
}

export async function logRun({ agent, summary, status, kpis = '', output = '', startedAt = iso() }) {
  if (!STATUSES.has(status)) throw new Error(`bad status: ${status}`);
  if ([agent, summary].some((f) => PII.some((re) => re.test(f)))) throw new Error('runlog refused: record contains contact details or a secret');
  const now = iso();
  fs.appendFileSync(LOG, JSON.stringify({ timestamp: now, agent, task: summary, status }) + '\n');
  const failed = status === 'failed';
  const task = { timestamp: startedAt, assignedBy: 'Schedule', agent, title: TITLES[agent] || 'Daily routine', description: TITLES[agent] || 'Daily routine', priority: 'Medium',
    status: failed ? 'Blocked' : 'Completed', result: (status === 'partial' ? 'Needs review: ' : '') + summary, startedAt, completedAt: failed ? '' : now, blockedReason: failed ? summary : '', kpis };
  if (!sheetConfigured()) { await getStore().record(task, output); return { sheet: { delivered: true, where: 'local file' } }; }
  return { sheet: { where: 'Google Sheet', ...(await pushTask(task, output)) } };
}

const main = process.argv[1] === fileURLToPath(import.meta.url); const arg = (name) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] || '' : '');
if (main && arg('--agent')) { // node scripts/runlog.mjs --agent hr-analyst --task "Counted 4 candidates" --status ok
  if (!TITLES[arg('--agent')] || !arg('--task') || !arg('--status')) { console.error('Use: --agent <employee> --task "<one line>" --status <ok|partial|failed>'); process.exit(1); }
  try { const { sheet } = await logRun({ agent: arg('--agent'), summary: arg('--task'), status: arg('--status') }); if (!sheet.delivered) { console.error(`Not delivered. The row waits in data/ledger-queue.jsonl: ${sheet.detail || 'the Sheet did not answer'}. Send it later with: npm run flush`); process.exit(1); } console.log(`Logged (${sheet.where}).`); } catch (e) { console.error(e.message); process.exit(1); }
}
if (main && process.argv.includes('--selftest')) {
  const refuses = async (r) => { try { await logRun(r); return false; } catch { return true; } };
  const pass = await refuses({ agent: 'x', summary: 'mail bob@example.com', status: 'ok' }) && await refuses({ agent: 'x', summary: 'fine', status: 'nope' });
  console.log(pass ? 'PASS runlog selftest' : 'FAIL runlog selftest');
  process.exit(pass ? 0 : 1);
}
