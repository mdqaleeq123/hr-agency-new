import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fakeAppsScript, serveFake } from './fake-apps-script.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hr-'));
fs.cpSync('data', path.join(tmp, 'data'), { recursive: true });
const fake = fakeAppsScript({ oldRows: [['2026-11-04T18:20:24+05:00', 'resume-parser', 'Parsed 4 resumes', 'ok'], ['2026-11-04T18:21:00+05:00', 'hr-analyst', 'Run crashed', 'failed']] });
let server, api, metrics, cookie;
const H = { 'content-type': 'application/json' };
const call = async (name, body, { c = cookie, query = '' } = {}) => {
  const r = await api[name][body ? 'POST' : 'GET'](new Request(`http://localhost/api/${name}${query}`, { method: body ? 'POST' : 'GET', headers: { ...H, cookie: c || '' }, body: body && JSON.stringify(body) }));
  return { status: r.status, headers: r.headers, ...(await r.json()) };
};
const settle = async (id) => { for (let i = 0; i < 100; i++) { const t = (await call('state')).tasks.find((x) => x.id === id); if (['Completed', 'Blocked'].includes(t.status)) return t; await new Promise((r) => setTimeout(r, 20)); } throw new Error('never finished ' + id); };
const ask = async (message, channel = 'hr-chief-of-staff') => call('chat', { channel, message });

before(async () => {
  const s = await serveFake(fake); server = s.server;
  Object.assign(process.env, { AGENCY_DATA_DIR: path.join(tmp, 'data'), SHEET_WEBHOOK_URL: s.url, WEBHOOK_SECRET: 'test-secret-value', BOSS_USERNAME: 'boss', BOSS_PASSWORD: 'fixture-pass', SESSION_SECRET: 'fixture-session-secret' });
  delete process.env.ANTHROPIC_API_KEY;
  api = Object.fromEntries(await Promise.all(['login', 'state', 'tasks', 'chat', 'report'].map(async (n) => [n, await import(`../api/${n}.mjs`)])));
  metrics = await import('../dashboard/metrics.js');
  cookie = (await call('login', { username: 'boss', password: 'fixture-pass' }, { c: '' })).headers.get('set-cookie').split(';')[0];
});
after(() => server.close());

test('old ledger rows move to the 9-column ledger and the old tab is kept', () => {
  const { tasks } = fake.post({ action: 'state', secret: 'test-secret-value' });
  assert.deepEqual(tasks.slice(0, 2).map((t) => [t.id, t.status]), [['TASK-0001', 'Completed'], ['TASK-0002', 'Blocked']]);
  assert.equal(fake.ss.getSheetByName('Ledger (old 4 columns)').rows.length, 3);
  assert.deepEqual(fake.ss.getSheetByName('Ledger').rows[0].slice(0, 9), ['Task ID', 'Timestamp', 'Assigned By', 'Agent Name', 'Task Description', 'Priority', 'Status', 'Output / Result Link', 'Completion Time']);
});
test('only the Boss and only the right secret get in', async () => {
  assert.equal(fake.post({ action: 'state', secret: 'no' }).ok, false);
  for (const c of ['', 'boss_session=9999999999999.bad', cookie.slice(0, -2) + 'zz']) assert.equal((await call('state', null, { c })).status, 401);
  assert.equal((await call('tasks', { agent: 'hr-analyst' }, { c: '' })).status, 401);
  assert.equal((await call('login', { username: 'boss', password: 'x' }, { c: '' })).status, 401);
});
test('an employee picks up, does and finishes a task', async () => {
  const { task } = await call('tasks', { agent: 'pipeline-manager', title: 'Score all candidates', priority: 'High', deadline: metrics.today() });
  assert.equal(task.status, 'Queued');
  const t = await settle(task.id);
  assert.equal(t.status, 'Completed'); assert.ok(t.startedAt && t.completedAt); assert.match(t.kpis, /candidates=4/);
  const { output } = await call('tasks', null, { query: '?id=' + t.id });
  assert.match(output, /A\. K\./); assert.doesNotMatch(output, /Aisha|@|\+92/);
});
test('the Project Manager delegates, and blocked tasks can be retried', async () => {
  const pm = await settle((await call('tasks', { agent: 'hr-chief-of-staff', title: 'Prepare an onboarding plan for the new hire', priority: 'Low', deadline: metrics.today() })).task.id);
  assert.equal(pm.status, 'Completed'); assert.match(pm.result, /Delegated to Onboarding Coordinator as TASK-/);
  const id = (await call('tasks', { agent: 'hr-analyst', title: 'Order lunch', priority: 'Low', deadline: metrics.today() })).task.id;
  const b = await settle(id); assert.equal(b.status, 'Blocked'); assert.match(b.blockedReason, /outside what I can do/);
  await call('tasks', { action: 'retry', id, note: 'I mean the funnel metrics' });
  assert.equal((await settle(id)).status, 'Completed');
  await settle((await call('tasks', { agent: 'talent-sourcer', title: 'Sourcing plan for REQ-999', priority: 'Low', deadline: metrics.today() })).task.id);
});
test("the lecturer's six example questions", async () => {
  const s = metrics.summary((await call('state')).tasks);
  assert.match((await ask('How many projects/tasks are currently running?')).reply, new RegExp(`^${s.running} tasks? (is|are) running`));
  const leads = (await ask('What is the status of the sales team? How many leads were generated today? Give me the details.')).reply;
  assert.match(leads, /4 candidates in the pipeline/); assert.match(leads, /source: resume folder/);
  const made = await ask('Assign a new task to the Content Writer: write 3 LinkedIn posts about our new service, due tomorrow.');
  assert.equal(made.created.length, 1);
  const c = made.created[0]; assert.deepEqual([c.agent, c.title, c.deadline], ['jd-outreach-writer', 'Write 3 LinkedIn posts about our new service', metrics.addDays(metrics.today(), 1)]);
  assert.equal((await settle(c.id)).kpis, 'posts=3; platform=LinkedIn');
  const posts = (await ask('How many posts were published today, and on which platforms?')).reply;
  assert.match(posts, /Published: 0/); assert.match(posts, /3 for LinkedIn/);
  const { tasks } = await call('state');
  const blocked = (await ask('Which tasks are blocked, and why?')).reply;
  for (const t of tasks.filter((x) => x.status === 'Blocked')) assert.ok(blocked.includes(t.id) && blocked.includes(t.blockedReason));
  const best = metrics.EMPLOYEES.map((e) => metrics.employeeReport(tasks, e.id, 'week')).sort((a, b) => b.completed - a.completed)[0];
  const most = (await ask('Which employee completed the most tasks this week?')).reply;
  assert.ok(most.includes(best.name) && most.includes(String(best.completed)));
});
test('chat is saved, per employee, and employees talk about their own work', async () => {
  assert.match((await ask('What did you complete this week?', 'pipeline-manager')).reply, /Pipeline Manager is idle/);
  const { chat } = await call('state');
  assert.equal(chat.filter((m) => m.channel === 'pipeline-manager').length, 2);
});
test('other ways to assign a task', async () => {
  const { parseTask, wantsTask } = await import('../lib/parse.mjs');
  const now = new Date('2026-12-22T06:00:00Z'); // Tuesday
  const p = (s) => { assert.ok(wantsTask(s), s); const t = parseTask(s, null, now); return [t.agent, t.title, t.priority, t.deadline]; };
  assert.deepEqual(p('Create a task for the HR analyst: funnel report by Friday, high priority'), ['hr-analyst', 'Funnel report', 'High', '2026-12-25']);
  assert.deepEqual(p('Give the resume parser a new task to parse the new CVs in 3 days'), ['resume-parser', 'Parse the new CVs in 3 days', 'Medium', '']);
  assert.deepEqual(p('Please assign the auditor a task: check bias, due 2027-01-05'), ['compliance-auditor', 'Check bias', 'Medium', '2027-01-05']);
  assert.ok(!wantsTask('Which tasks are blocked?'));
});
test('formulas are stored as text and a task is never done twice', async () => {
  const { task } = fake.post({ action: 'create', secret: 'test-secret-value', task: { agent: 'hr-analyst', title: '=IMPORTXML("x")' } });
  assert.equal(fake.post({ action: 'claim', secret: 'test-secret-value', id: task.id }).claimed, true);
  assert.equal(fake.post({ action: 'claim', secret: 'test-secret-value', id: task.id }).claimed, false);
  fake.post({ action: 'finish', secret: 'test-secret-value', id: task.id, status: 'Completed' });
});
test('the daily email covers completed, blocked and KPIs, and is not sent twice by the timer', async () => {
  assert.equal((await call('report', {})).sent, true);
  const m = fake.emails.at(-1);
  assert.equal(m.to, 'owner@example.test'); assert.match(m.body, /COMPLETED TODAY\n- TASK-/); assert.match(m.body, /BLOCKED\n- TASK-/); assert.match(m.body, /posts=3; platform=LinkedIn/);
  fake.ctx.sendDailyBrief(); assert.equal(fake.emails.length, 1);
  assert.match(fakeAppsScript().ctx.buildBrief_([], '2026-12-22').text, /No tasks were recorded today/);
});
test('a wrong password locks after 8 tries', async () => {
  let r; for (let i = 0; i < 9; i++) r = await call('login', { username: 'boss', password: 'x' }, { c: '' });
  assert.equal(r.status, 429);
});
