import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fakeAppsScript, serveFake } from './fake-apps-script.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hr-'));
fs.cpSync('data', path.join(tmp, 'data'), { recursive: true });
const fake = fakeAppsScript({ oldRows: [['2026-11-04T18:20:24+05:00', 'resume-parser', 'Parsed 4 resumes', 'ok'], ['2026-11-04T18:21:00+05:00', 'hr-analyst', 'Run crashed', 'failed']] });
// Job sites are replaced by fixed answers; the local fake sheet still uses the real fetch.
const realFetch = globalThis.fetch; let down = false;
const SITES = {
  'data.gov.lv': { result: { records: [
    { Vakances_nosaukums: 'PERSONĀLA SPECIĀLISTS', Vieta: 'Brīvības iela 1, Rīga', Alga_no: 1500, Alga_lidz: 1900, Aktualizacijas_datums: '2026-12-20T00:00:00', Pieteiksanas_termins: '2999-01-01T00:00:00', Vakances_paplasinats_apraksts: 'https://cvvp.nva.gov.lv/#/pub/vakances/1' },
    { Vakances_nosaukums: 'PERSONĀLA VADĪTĀJS', Vieta: 'Rīga', Aktualizacijas_datums: '2020-01-01T00:00:00', Pieteiksanas_termins: '2020-02-01T00:00:00', Vakances_paplasinats_apraksts: 'https://cvvp.nva.gov.lv/#/pub/vakances/2' }] } },
  'www.arbeitnow.com': { data: [{ title: 'Recruiter | Tech', company_name: 'Firma', location: 'Berlin', remote: false, created_at: 1797928250, url: 'https://www.arbeitnow.com/jobs/1' }, { title: 'Welder', company_name: 'X', location: 'Bonn', remote: false, created_at: 1797928250, url: 'https://www.arbeitnow.com/jobs/2' }] },
  'himalayas.app': { jobs: [{ title: 'Senior Recruiter', companyName: 'Far', locationRestrictions: ['Latvia', 'Estonia'], pubDate: 1797928250, guid: 'https://himalayas.app/j/1' }, { title: 'Recruiter two', companyName: 'Bad', pubDate: 1797928250, guid: 'javascript:alert(1)' }] },
};
globalThis.fetch = async (url, o) => { const { hostname } = new URL(url); if (hostname === '127.0.0.1') return realFetch(url, o); if (down || !SITES[hostname]) return new Response('', { status: 503 }); return Response.json(SITES[hostname]); };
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
  api = Object.fromEntries(await Promise.all(['login', 'state', 'tasks', 'chat', 'report', 'hiring', 'daily'].map(async (n) => [n, await import(`../api/${n}.mjs`)])));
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
  const each = (await ask('What did each employee do today?')).reply; assert.match(each, /^Work today, by employee:/); assert.equal(each.split('\n').length, 9);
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
test('the Boss adds a candidate and a role, and the employees use them', async () => {
  const bad = await call('hiring', { action: 'candidate', name: 'Zara Noor', source: 'LinkedIn', years: '', skills: 'python' });
  assert.equal(bad.status, 400);
  const role = await call('hiring', { action: 'role', title: 'Payroll Officer', location: 'Lahore', years: '1', openings: '1', skills: 'Excel, payroll', nice: '' });
  assert.equal((await settle(role.task.id)).status, 'Completed');
  assert.match((await call('tasks', null, { query: '?id=' + role.task.id })).output, /# Payroll Officer/);
  const person = await call('hiring', { action: 'candidate', name: 'Zara Noor', company: 'Acme | "Ltd"', source: 'LinkedIn', years: '4', skills: 'excel, Payroll, zara@x.co', location: 'Lahore +92 300 1234567' });
  assert.equal((await settle(person.task.id)).status, 'Completed');
  const s = await call('state');
  const row = s.pipeline.rows.find((r) => r.id === 'CAN-001');
  assert.deepEqual([row.candidate, row.role, row.score, row.stage, row.source, row.company], ['Z. N.', 'REQ-201', 100, 'Shortlisted', 'LinkedIn', 'Acme Ltd']);
  assert.ok(s.hiring.candidates.some((c) => c.id === 'CAN-001'));
  assert.doesNotMatch(JSON.stringify([s, fake.ss.getSheetByName('Hiring').rows]), /Zara|Noor|x\.co|1234567|Aisha/);
  const said = (await ask('How many leads were generated today? Give me the details.')).reply;
  assert.match(said, /New leads added today: 1 \(Z\. N\. from LinkedIn\)/); assert.match(said, /Z\. N\. \(Acme Ltd\): REQ-201, score 100/);
  for (const id of ['CAN-001', 'S-02', 'REQ-201']) assert.equal((await call('hiring', { action: 'remove', id })).status, 200);
  const after = (await call('state')).hiring;
  assert.equal(after.candidates.length, 3); assert.deepEqual(after.roles.map((r) => r.id), ['REQ-101', 'REQ-102']);
  await call('hiring', { action: 'remove', id: 'REQ-101' });
  assert.equal((await call('hiring', { action: 'remove', id: 'REQ-102' })).status, 400);
});
test('live job search: page, chat, filters and sources that are down', async () => {
  const t = await settle((await call('tasks', { agent: 'talent-sourcer', title: 'Find recruiter jobs in Latvia, Europe, remote', priority: 'Medium', deadline: metrics.today() })).task.id);
  assert.equal(t.status, 'Completed'); assert.match(t.result, /Found 3 live "recruiter" jobs in .*\(1 Latvia, 1 Europe, 1 Remote\)\. Not reached: Jobicy/);
  const { jobs } = await call('state');
  assert.deepEqual(jobs.rows.map((r) => [r.title, r.area, r.salary, r.url]), [['Personāla speciālists', 'Latvia', '€1500-1900/month', 'https://cvvp.nva.gov.lv/#/pub/vakances/1'], ['Recruiter Tech', 'Europe', '', 'https://www.arbeitnow.com/jobs/1'], ['Senior Recruiter', 'Remote', '', 'https://himalayas.app/j/1']]);
  const said = await ask('Can you find HR jobs in Latvia?');
  assert.match(said.reply, /Personāla speciālists, Public sector/); assert.doesNotMatch(said.reply, /Arbeitnow|himalayas/); assert.equal(said.created[0].status, 'Completed');
  const viaPm = await settle((await call('tasks', { agent: 'hr-chief-of-staff', title: 'Find welder jobs in Europe', priority: 'Low', deadline: metrics.today() })).task.id);
  assert.match(viaPm.result, /Delegated to Talent Sourcer/);
  assert.equal((await settle((await call('tasks', { agent: 'talent-sourcer', title: 'Find astronaut jobs in Latvia', priority: 'Low', deadline: metrics.today() })).task.id)).status, 'Blocked');
  down = true; assert.match((await ask('Find nurse jobs')).reply, /Not reached: /); down = false;
  assert.match((await settle((await call('tasks', { agent: 'talent-sourcer', title: 'Make a sourcing plan for the open roles', priority: 'Low', deadline: metrics.today() })).task.id)).result, /sourcing plan/);
});
test('times are in Riga, in winter and in summer, and old rows still sort correctly', () => {
  assert.equal(metrics.iso(new Date('2026-12-22T12:00:00.900Z')), '2026-12-22T14:00:00+02:00'); assert.equal(metrics.iso(new Date('2026-07-01T12:00:00Z')), '2026-07-01T15:00:00+03:00');
  assert.equal(metrics.dayOf('2026-12-23T01:30:00+05:00'), '2026-12-22'); assert.equal(metrics.dayOf('2026-12-22'), '2026-12-22'); assert.equal(metrics.dayOf(''), '');
  assert.deepEqual(['2026-12-22T15:27:00+05:00', '2026-12-22T14:05:00+02:00'].sort(metrics.newest)[0], '2026-12-22T14:05:00+02:00');
});
test('the daily run: every employee once, one email, even when it is called twice at the same time', async () => {
  const { closed, dailyRun, TEAM } = await import('../lib/daily.mjs'); const { getStore } = await import('../lib/store.mjs');
  assert.equal(closed('2026-12-22T14:30:00+02:00'), ''); assert.match(closed('2026-12-22T13:59:00+02:00'), /not time/); assert.match(closed('2026-12-22T15:21:00+02:00'), /not time/); assert.match(closed('2026-12-26T14:30:00+02:00'), /weekend/);
  process.env.CRON_SECRET = 'cron-fixture'; assert.equal((await call('daily', null, { c: '' })).status, 401); delete process.env.CRON_SECRET;
  const real = getStore(); let emails = 0; const store = { ...real, brief: async () => { emails++; return real.brief(); } };
  const runs = await Promise.all([dailyRun(store), dailyRun(store)]); runs.push(await dailyRun(store));
  assert.deepEqual(runs.map((r) => r.ran).sort(), [false, false, true]); assert.equal(emails, 1); assert.equal(runs.find((r) => r.ran).problems, 0);
  const rows = (await call('state')).tasks.filter((t) => t.timestamp === metrics.iso(new Date(`${metrics.today()}T12:00:00Z`)));
  assert.deepEqual(rows.map((t) => t.agent).sort(), [...TEAM, 'hr-chief-of-staff'].sort()); assert.ok(rows.every((t) => t.status === 'Completed'));
  assert.ok((await call('state')).tasks.some((t) => t.assignedBy === 'Schedule' && t.description === 'Daily repeat of the last job search'));
});
test('a post counts as published only after the Boss adds its link', async () => {
  const t = (await call('state')).tasks.find((x) => x.kpis.startsWith('posts=3'));
  const publish = (links) => call('tasks', { action: 'publish', id: t.id, links });
  for (const links of ['', 'javascript:alert(1)', 'https://a.co/1 https://a.co/2 https://a.co/3 https://a.co/4']) assert.equal((await publish(links)).status, 400);
  assert.equal((await publish('https://a.co/1?x=1&y=2;z\nhttps://a.co/2')).status, 200);
  await publish('https://a.co/1?x=1&y=2;z\nhttps://a.co/2');
  const { tasks } = await call('state');
  assert.equal(metrics.summary(tasks).published, 2);
  assert.deepEqual(metrics.postRows(tasks).find((p) => p.id === t.id).links, ['https://a.co/1?x=1&y=2;z', 'https://a.co/2']);
  assert.equal(tasks.find((x) => x.id === t.id).result.match(/Published/g).length, 1);
  assert.match((await ask('How many posts were published today, and on which platforms?')).reply, /Published today: 2 on LinkedIn/);
});
test('a wrong password locks after 8 tries', async () => {
  let r; for (let i = 0; i < 9; i++) r = await call('login', { username: 'boss', password: 'x' }, { c: '' });
  assert.equal(r.status, 429);
});
