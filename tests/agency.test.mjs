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
  assert.equal(pm.status, 'Completed'); assert.match(pm.result, /^Given to the Onboarding Coordinator as TASK-\d+\. Made the 90-day plan/);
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
  assert.match(leads, /3 candidates in the pipeline and 1 hired/); assert.match(leads, /source: resume folder/);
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
  assert.deepEqual(p('Give the resume parser a new task to parse the new CVs in 3 days'), ['resume-parser', 'Parse the new CVs', 'Medium', '2026-12-25']);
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
  assert.equal(m.to, 'owner@example.test'); assert.match(m.subject, new RegExp(`^\\[HR Agency\\] Daily report ${metrics.today()}: \\d+ done, \\d+ blocked`));
  for (const part of [/COMPLETED TODAY\n- TASK-/, /BLOCKED\n- TASK-/, /DRAFTS TO PUBLISH\n- TASK-/, /Content Writer: 1 done.*Post drafts written: 3 \(LinkedIn\)/]) assert.match(m.body, part);
  assert.doesNotMatch(m.body + m.htmlBody, /posts=|jd-outreach-writer|undefined|NaN/);
  fake.ctx.sendDailyBrief(); assert.equal(fake.emails.length, 1);
  const { ctx } = fakeAppsScript();
  assert.match(ctx.buildBrief_([], '2026-12-22').text, /No tasks were recorded today\. Check that the daily run is switched on/); assert.match(ctx.buildBrief_([], '2026-12-26').text, /from Monday to Friday/);
});
test('work finished after the last email is in the next email', async () => {
  const { tasks } = await call('state'); const t = { ...tasks.find((x) => x.status === 'Completed'), id: 'TASK-9001' }; const today = metrics.today(); const day = metrics.addDays(today, -1);
  const list = [{ ...t, completedAt: `${day}T18:00:00+02:00` }, { ...t, id: 'TASK-9002', completedAt: `${day}T10:00:00+02:00` }];
  const { text } = fake.ctx.buildBrief_(list, today, `${day}T12:05:00.000Z`);
  assert.match(text, /FINISHED AFTER THE LAST REPORT\n- TASK-9001/); assert.ok(!text.includes('TASK-9002')); assert.match(text, /^Completed today: 0$/m); assert.ok(fake.props.LAST_BRIEF_AT);
});
test('the email and the website count the same', async () => {
  const { tasks } = await call('state'); const day = metrics.summary(tasks, 'today'); const { text, html } = fake.ctx.buildBrief_(tasks, metrics.today());
  for (const [name, n] of [['Completed today', day.completed], ['In progress', day.running], ['Queued', day.queued], ['Blocked', day.blocked], ['Overdue', day.overdue]]) assert.match(text, new RegExp(`^${name}: ${n}$`, 'm'));
  for (const { id, name } of metrics.EMPLOYEES) {
    const r = metrics.employeeReport(tasks, id, 'today'); const line = text.split('\n').find((l) => l.startsWith(`- ${name}: ${r.completed} done`)); assert.ok(line, name);
    assert.ok(line.includes(`${r.pending} open, ${r.blocked} blocked`), line);
    for (const [k, v] of Object.entries(r.kpis)) assert.ok(line.includes(`${metrics.KPIS[k][0]}: ${v}`), `${line} | ${metrics.KPIS[k][0]}: ${v}`);
  }
  assert.ok(!/<script|=IMPORTXML\("/.test(html));
});
test('the Boss adds a candidate and a role, and the employees use them', async () => {
  const bad = await call('hiring', { action: 'candidate', name: 'Zara Noor', source: 'LinkedIn', years: '', skills: 'python' });
  assert.equal(bad.status, 400);
  const role = await call('hiring', { action: 'role', title: 'Payroll Officer', location: 'Lahore', years: '1', openings: '1', skills: 'Excel, payroll', nice: '' });
  assert.equal((await settle(role.task.id)).status, 'Completed');
  const ad = (await call('tasks', null, { query: '?id=' + role.task.id })).output; assert.match(ad, /## Payroll Officer/); assert.doesNotMatch(ad, /Backend Engineer|HR Data Analyst/);
  const person = await call('hiring', { action: 'candidate', name: 'Zara Noor', company: 'Acme | "Ltd"', source: 'LinkedIn', years: '4', skills: 'excel, Payroll, zara@x.co', location: 'Lahore +92 300 1234567' });
  assert.equal((await settle(person.task.id)).status, 'Completed');
  const s = await call('state');
  const row = s.pipeline.rows.find((r) => r.id === 'CAN-001');
  assert.deepEqual([row.candidate, row.role, row.score, row.stage, row.source, row.company], ['Z. N.', 'REQ-201', 100, 'Shortlisted', 'LinkedIn', 'Acme Ltd']);
  assert.ok(s.hiring.candidates.some((c) => c.id === 'CAN-001'));
  assert.doesNotMatch(JSON.stringify([s, fake.ss.getSheetByName('Hiring').rows]), /Zara|Noor|x\.co|1234567|Aisha/);
  const said = (await ask('How many leads were generated today? Give me the details.')).reply;
  assert.match(said, /New leads added today: 1 \(Z\. N\. from LinkedIn\)/); assert.match(said, /Z\. N\. \(Acme Ltd\): Payroll Officer \(REQ-201\), score 100/);
  for (const id of ['CAN-001', 'S-02', 'REQ-201']) assert.equal((await call('hiring', { action: 'remove', id })).status, 200);
  const after = (await call('state')).hiring;
  assert.deepEqual(after.candidates.map((c) => c.id), ['S-03', 'S-04']); assert.deepEqual(after.roles.map((r) => r.id), ['REQ-101', 'REQ-102']);
  assert.equal((await call('hiring', { action: 'remove', id: 'CAN-001' })).status, 400);
});
test('live job search: page, chat, filters and sources that are down', async () => {
  const t = await settle((await call('tasks', { agent: 'talent-sourcer', title: 'Find recruiter jobs in Latvia, Europe, remote', priority: 'Medium', deadline: metrics.today() })).task.id);
  assert.equal(t.status, 'Completed'); assert.match(t.result, /Found 3 live "recruiter" jobs in .*\(1 Latvia, 1 Europe, 1 Remote\)\. Not reached: Jobicy/);
  const { jobs } = await call('state');
  assert.deepEqual(jobs.rows.map((r) => [r.title, r.area, r.salary, r.url]), [['Personāla speciālists', 'Latvia', '€1,500 - 1,900 a month', 'https://cvvp.nva.gov.lv/#/pub/vakances/1'], ['Recruiter Tech', 'Europe', '', 'https://www.arbeitnow.com/jobs/1'], ['Senior Recruiter', 'Remote', '', 'https://himalayas.app/j/1']]);
  const said = await ask('Can you find HR jobs in Latvia?');
  assert.match(said.reply, /Personāla speciālists[\s\S]*€1,500 - 1,900 a month/); assert.doesNotMatch(said.reply, /Arbeitnow|himalayas/); assert.equal(said.created[0].status, 'Completed');
  const viaPm = await settle((await call('tasks', { agent: 'hr-chief-of-staff', title: 'Find welder jobs in Europe', priority: 'Low', deadline: metrics.today() })).task.id);
  assert.match(viaPm.result, /^Given to the Talent Sourcer as TASK-/);
  assert.equal((await settle((await call('tasks', { agent: 'talent-sourcer', title: 'Find astronaut jobs in Latvia', priority: 'Low', deadline: metrics.today() })).task.id)).status, 'Blocked');
  down = true; assert.match((await ask('Find nurse jobs')).reply, /No job site answered .*nothing was searched/); down = false;
  assert.match((await settle((await call('tasks', { agent: 'talent-sourcer', title: 'Make a sourcing plan for the open roles', priority: 'Low', deadline: metrics.today() })).task.id)).result, /sourcing plan/);
});
test('a hired candidate becomes a new hire with an onboarding plan, and comes back when the hire is removed', async () => {
  const hire = (rest) => call('hiring', { action: 'hire', id: 'S-03', role: 'REQ-102', start: metrics.addDays(metrics.today(), 14), manager: 'HR Lead', ...rest });
  for (const wrong of [{ id: 'S-99' }, { role: 'REQ-999' }, { start: 'soon' }, { manager: ' ' }]) assert.equal((await hire(wrong)).status, 400);
  const plan = await settle((await hire()).task.id); const { output } = await call('tasks', null, { query: '?id=' + plan.id });
  assert.deepEqual([plan.agent, plan.status], ['onboarding-coordinator', 'Completed']); assert.match(output, /HR Data Analyst/); assert.match(output, /HR Lead/); assert.doesNotMatch(output, /Backend Engineer/);
  await settle((await call('tasks', { agent: 'pipeline-manager', title: 'Score all candidates', priority: 'High', deadline: metrics.today() })).task.id);
  let s = await call('state'); const hired = s.hiring.hires.find((h) => h.candidate === 'S-03');
  assert.deepEqual([hired.req, hired.manager], ['REQ-102', 'HR Lead']); assert.ok(!s.hiring.candidates.some((c) => c.id === 'S-03')); assert.equal(s.pipeline.rows.find((r) => r.id === 'S-03').stage, 'Hired');
  assert.equal((await call('hiring', { action: 'remove', id: hired.id })).status, 200);
  s = await call('state'); assert.ok(s.hiring.candidates.some((c) => c.id === 'S-03'));
});
test('a blocked task takes the new note, and the task of the Project Manager is finished with it', async () => {
  const pm = await settle((await call('tasks', { agent: 'hr-chief-of-staff', title: 'Write 12 LinkedIn posts about remote work', priority: 'Low', deadline: metrics.today() })).task.id);
  assert.equal(pm.status, 'Blocked'); const child = pm.blockedReason.match(/as (TASK-\d+)/)[1];
  assert.match(pm.blockedReason, /You asked for 12 posts/);
  await call('tasks', { action: 'retry', id: child, note: '4 posts' });
  assert.equal((await settle(child)).kpis, 'posts=4; platform=LinkedIn');
  for (let i = 0; i < 50 && (await settle(pm.id)).status === 'Blocked'; i++) await new Promise((r) => setTimeout(r, 20));
  assert.match((await settle(pm.id)).result, new RegExp(`^Given to the Content Writer as ${child}\\. Wrote 4 LinkedIn post drafts`));
});
test('an interrupted task can be started again, a running one can not', async () => {
  const { task } = fake.post({ action: 'create', secret: 'test-secret-value', task: { agent: 'hr-analyst', title: 'Report the hiring numbers' } }); const id = task.id;
  const row = fake.ss.getSheetByName('Ledger').rows.find((r) => r[0] === id);
  fake.post({ action: 'claim', secret: 'test-secret-value', id });
  await call('tasks', { action: 'restart', id }); await new Promise((r) => setTimeout(r, 200)); assert.equal(row[6], 'In Progress');
  row[11] = metrics.iso(new Date(Date.now() - 11 * 60000)); assert.ok(metrics.isStuck((await call('state')).tasks.find((t) => t.id === id)));
  await call('tasks', { action: 'restart', id }); assert.equal((await settle(id)).status, 'Completed');
});
test('chat: periods, follow-ups, several tasks, wrong names and wrong employees', async () => {
  assert.match((await ask('How many tasks were completed today?')).reply, /today/i); assert.match((await ask('and yesterday?')).reply, /yesterday/i);
  const two = await ask('Assign a task to the Content Writer: write 2 Facebook posts about hiring, due 2099-01-05 and to the HR Analyst: report the hiring numbers');
  assert.deepEqual(two.created.map((t) => [t.agent, t.title, t.deadline]), [['jd-outreach-writer', 'Write 2 Facebook posts about hiring', '2099-01-05'], ['hr-analyst', 'Report the hiring numbers', metrics.addDays(metrics.today(), 1)]]);
  for (const t of two.created) assert.equal((await settle(t.id)).status, 'Completed');
  const nobody = await ask('Assign a task to the Designer: make a logo'); assert.match(nobody.reply, /no Designer/i); assert.equal(nobody.created.length, 0);
  const wrong = await ask('Assign a task to the Resume Parser: write 2 LinkedIn posts about hiring'); assert.match(wrong.reply, /The Content Writer can/); assert.equal(wrong.created.length, 0);
  const yes = await ask('yes'); assert.equal(yes.created[0].agent, 'jd-outreach-writer'); assert.equal((await settle(yes.created[0].id)).status, 'Completed');
  assert.match((await ask('whihc taks are bloked and why?')).reply, /blocked/i); assert.equal((await ask('Which tasks are blocked?', 'hr-analyst')).created.length, 0);
});
test('pay is shown as people write it, and phone numbers are removed', async () => {
  const { payText } = await import('../lib/jobs.mjs'); const { redact } = await import('../lib/employees.mjs');
  assert.equal(payText('€1500-1900/month'), '€1,500 - 1,900 a month'); assert.equal(payText(''), '');
  assert.equal(redact('Call +371 20 123 456 or a.b@c.lv. Pay 2000 - 2600 EUR, start 2026-12-22'), 'Call [phone] or [email]. Pay 2000 - 2600 EUR, start 2026-12-22');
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
  // Reports to read are the same on the website, in the Project Manager's report, in the email and in the chat.
  const { tasks } = await call('state'); const read = metrics.toRead(tasks); const pm = rows.find((t) => t.agent === 'hr-chief-of-staff'); const email = fake.ctx.buildBrief_(tasks, metrics.today()).text; const { reply } = await ask('What needs me?');
  assert.ok(read.length); assert.match(pm.result, new RegExp(`${read.length} reports? to read`)); assert.match(email, new RegExp(`${read.length} to read`));
  for (const t of read) { assert.ok(email.split(/^TO READ$/m)[1].includes(t.id), email); assert.ok(reply.includes(t.id), reply); }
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
test('dates that do not exist are refused, and a typing mistake in the Sheet does not stop the site', async () => {
  for (const deadline of ['2026-99-99', '2027-02-31', 'soon']) assert.equal((await call('tasks', { agent: 'hr-analyst', title: 'Report the hiring numbers', priority: 'Low', deadline })).status, 400);
  const sent = 'Assign a task to the HR Analyst: report the hiring numbers, due ';
  for (const d of ['2026-22-12', '32.12.2026', '12/25/2026', 'next month', '31 February']) { const r = await ask(sent + d); assert.match(r.reply, /could not read the deadline/, d); assert.equal(r.created.length, 0); }
  const { parseDeadline, periodOf, unknownPeriod } = await import('../lib/parse.mjs'); const now = new Date('2026-12-22T08:00:00Z'); // Tuesday
  assert.deepEqual(['due 28-12-2026', 'due 2027-1-5', 'by 28.12.2026'].map((s) => parseDeadline(s, now)), ['2026-12-28', '2027-01-05', '2026-12-28']);
  assert.deepEqual(['on 18.12.2026?', 'completed friday?', 'the day before yesterday', 'on 18 december'].map((s) => periodOf(s, 'today', now)), ['2026-12-18', '2026-12-18', '2026-12-20', '2026-12-18']);
  assert.ok(['since monday', 'in november', 'this year', 'in the last 2 weeks'].every(unknownPeriod)); assert.ok(!['last week', 'in total', 'last 7 days', 'on 18 december'].some(unknownPeriod));
  const sheet = fake.ss.getSheetByName('Ledger'); const { task } = fake.post({ action: 'create', secret: 'test-secret-value', task: { agent: 'hr-analyst', title: 'Typed by hand' } });
  const row = sheet.rows.find((r) => r[0] === task.id); const deadline = row.findIndex((v, i) => i > 8 && fake.ss.getSheetByName('Ledger').rows[0][i] === 'Deadline'); row[6] = 'Completed'; row[8] = '22.12.2026 14:00'; row[deadline] = '25.12.2026';
  const t = (await call('state')).tasks.find((x) => x.id === task.id); assert.deepEqual([t.deadline, t.completedAt], ['2026-12-25', '2026-12-22T14:00:00+02:00']);
  row[6] = 'Blocked'; row[8] = ''; row[deadline] = 'soon'; row[1] = 'x'; for (const q of ['Which tasks are blocked?', 'Which tasks are overdue?', 'Show task ' + Number(task.id.slice(5)), 'How many tasks are running?']) assert.equal((await ask(q)).status, 200, q);
  assert.equal(metrics.dayText('soon'), 'soon'); row[6] = 'Completed'; row[1] = metrics.iso(); row[deadline] = '';
});
test('questions are answered, and only a clear order makes a task or sends the email', async () => {
  const mails = () => fake.emails.length; const before = mails();
  for (const q of ['Do not send the report', 'Did you send the report?', 'When do you send the report?', 'Who gets the email report?', 'Can you check which tasks are blocked?', 'Check how many tasks are running', 'Find out which tasks are overdue', 'Have the Content Writer finished the posts?', 'Tell the Content Writer thank you', 'Report what was done today', 'Create a weekly report', 'Give task 2 to the Pipeline Manager', 'Ask the HR Analyst how many candidates we have']) {
    const r = await ask(q); assert.equal(r.created.length, 0, q); assert.doesNotMatch(r.reply, /on its way|did not understand/, q);
  }
  assert.equal(mails(), before);
  const pm = (await ask('What did the Project Manager do today?')).reply; const own = metrics.employeeReport((await call('state')).tasks, 'hr-chief-of-staff');
  assert.match(pm, new RegExp(`Completed today: ${own.completed}\\.`)); assert.match((await ask('What did the team do yesterday?')).reply, /^Yesterday: \d+ completed\. Right now: /);
  assert.match((await ask('What did the Compliance Auditor do today?')).reply, /^Compliance Auditor is/);
  const { tasks } = await call('state'); const one = metrics.completedIn(tasks.filter((t) => t.agent === 'jd-outreach-writer'), metrics.range('week')).length;
  assert.match((await ask('Compare this week with last week for the Content Writer')).reply, new RegExp(`for the Content Writer: ${one}\\.`));
  assert.match((await ask('How many people did we hire?')).reply, /1 new hire/); assert.match((await ask('How many candidates know Python?')).reply, /know Python/); assert.match((await ask('Who has the lowest score?')).reply, /lowest score/);
  assert.match((await ask('What was done since Monday?')).reply, /do not know this period/);
  const two = (await ask('Which tasks are overdue? What did the Content Writer do today?')).reply; assert.match(two, /overdue/); assert.match(two, /Content Writer is/);
});
test('work that nobody can do is blocked, never done as something else', async () => {
  const give = async (agent, title) => settle((await call('tasks', { agent, title, priority: 'Low', deadline: metrics.today() })).task.id);
  for (const [agent, title] of [['jd-outreach-writer', 'Write a rejection email to B. A.'], ['jd-outreach-writer', 'Write an offer letter for S. M.'], ['compliance-auditor', 'Check this text for bias: young, energetic salesman'], ['pipeline-manager', 'Reject all candidates under 50 points'], ['pipeline-manager', 'Move S. M. to the interview stage'], ['hr-analyst', 'Report the number of sick days'], ['resume-parser', 'Translate the resume of U. T.'], ['onboarding-coordinator', 'Buy a laptop for the new hire'], ['talent-sourcer', 'Find the phone numbers of our competitors'], ['jd-outreach-writer', 'Write 0 LinkedIn posts'], ['jd-outreach-writer', 'Write a message to B. A.'], ['onboarding-coordinator', 'Make an onboarding plan for X. Y.']]) assert.equal((await give(agent, title)).status, 'Blocked', title);
  const audit = await give('hr-chief-of-staff', 'Audit all employees'); assert.match(audit.result, /^Checked all 7 employees/); const { output } = await call('tasks', null, { query: '?id=' + audit.id }); for (const e of metrics.EMPLOYEES.slice(1)) assert.ok(output.includes(e.name));
  assert.equal((await ask('Audit all employees')).created[0].agent, 'hr-chief-of-staff');
  const split = await give('jd-outreach-writer', 'Write 3 LinkedIn and 1 Facebook posts about Node.js developers'); assert.equal(split.kpis, 'posts=4; platform=3 LinkedIn and 1 Facebook'); assert.match(split.result, /about Node\.js developers/);
  assert.deepEqual(metrics.postsByPlatform([split]), { LinkedIn: 3, Facebook: 1 }); assert.equal(metrics.postRows([split])[0].platform, 'LinkedIn and Facebook');
  assert.match((await give('onboarding-coordinator', 'Make an onboarding plan for A. K.')).result, /A\. K\./);
  assert.match((await give('talent-sourcer', 'Make a sourcing plan for REQ-101')).kpis, /plans=1/);
  assert.equal((await give('compliance-auditor', 'Review the job ads for bias')).status, 'Completed');
  const { canDo } = await import('../lib/employees.mjs'); assert.ok(canDo('jd-outreach-writer', 'Write the job ad for Translator (REQ-203)')); assert.ok(!canDo('jd-outreach-writer', 'Translate the job ad'));
  const { wantsTask } = await import('../lib/parse.mjs'); assert.ok(wantsTask('Have the Compliance Auditor audit all records')); assert.ok(!wantsTask('Have the Content Writer finished the posts?'));
});
test('follow-ups, lists and unusual orders', async () => {
  const say = async (m) => (await ask(m)).reply; const made = async (m) => (await ask(m)).created.map((t) => [t.agent, t.title, t.deadline]); const next = metrics.addDays(metrics.today(), 1);
  assert.match(await say('What did the Content Writer do yesterday?'), /^Content Writer is/); assert.match(await say('and the HR Analyst?'), /^HR Analyst is[^]*Completed yesterday/); assert.match(await say('and last week?'), /^HR Analyst is[^]*Completed last week/);
  assert.match(await say('Which tasks are blocked?'), /blocked/); assert.match(await say('and overdue?'), /^(No tasks are|\d+ tasks? (is|are)) overdue/);
  assert.deepEqual(await made('Write 2 LinkedIn posts about our open day'), [['jd-outreach-writer', 'Write 2 LinkedIn posts about our open day', next]]);
  assert.deepEqual(await made('and 2 for Facebook'), [['jd-outreach-writer', 'Write 2 Facebook posts about our open day', next]]); assert.deepEqual(await made('also score all candidates'), [['pipeline-manager', 'Score all candidates', next]]);
  assert.deepEqual((await made('1. Content Writer: write 2 posts about our office\n2. HR Analyst: report hiring numbers\n3. Pipeline Manager: score all candidates')).map((t) => t[0]), ['jd-outreach-writer', 'hr-analyst', 'pipeline-manager']);
  assert.equal((await made('New task for the Content Writer - write 2 posts about our office. New task for the HR Analyst - report hiring numbers')).length, 2);
  for (const m of ['Give the Content Writer a task: write a good job ad for REQ-101', 'Tell the Content Writer to write a thank you post for our clients', 'Write outreach messages to the shortlisted candidates', 'Need a post about our summer internship']) assert.equal((await made(m)).length, 1, m);
  for (const m of ['Write me a summary of today', 'Check on the Content Writer', 'Check the status of the Content Writer', 'I need the number of tasks completed today', 'Make a report about posts published this week', 'Cancel all tasks', 'Score all candidates, due yesterday', 'How many tasks are running, queued and blocked?']) { const r = await ask(m); assert.equal(r.created.length, 0, m); assert.doesNotMatch(r.reply, /did not understand/, m); }
  assert.equal((await made('Write 2 posts about our service, due the day after tomorrow'))[0][2], metrics.addDays(metrics.today(), 2)); assert.equal((await made('Tomorrow is fine. Score all candidates')).length < 2, true);
  const plan = await settle((await ask('Make an onboarding plan for A. K.')).created[0].id); assert.equal(plan.status, 'Completed');
  assert.match(await say('Which candidates know Python but not SQL?'), /know Python but do not have SQL/); assert.match(await say('Which candidates have a score above 70?'), /have a score above 70/); assert.equal((await say('What did the Content Writer do today? And yesterday?')).split('Content Writer is').length, 3);
  assert.match(await say('How many leads were generated today and also write 1 post about our open day'), /New leads[^]*Done\. TASK-/);
});
test('the email reads dates typed by hand like the website, and a run from a computer counts for the day', async () => {
  const day = metrics.today(); const t = (o) => ({ id: 'TASK-1', agent: 'hr-analyst', title: 'x', assignedBy: 'Boss', status: 'Completed', kpis: '', result: '', blockedReason: '', priority: 'Low', deadline: '', timestamp: metrics.iso(), startedAt: '', completedAt: '', ...o }); const [y, m, d] = day.split('-');
  for (const o of [{ completedAt: `${d}.${m}.${y} 14:00` }, { completedAt: `${d}.${m}.${y}` }, { status: 'Queued', deadline: '2026-1-5' }, { completedAt: `${metrics.addDays(day, -1)}T23:30:00Z` }]) {
    const s = metrics.summary([metrics.readTask(t(o))]); const mail = fake.ctx.buildBrief_([t(o)], day).text; assert.match(mail, new RegExp(`Completed today: ${s.completed}\\n`), JSON.stringify(o)); assert.match(mail, new RegExp(`Overdue: ${s.overdue}\\n`), JSON.stringify(o));
  }
  assert.match(fake.ctx.buildBrief_([t({ agent: 'jd-outreach-writer', completedAt: '2026-01-05T10:00:00+02:00', kpis: `posts=1; platform=LinkedIn; published=1; publishedAt=${metrics.iso()}` })], day).text, /Posts published: 1/);
  const { dailyRun } = await import('../lib/daily.mjs'); let writes = 0; const byHand = t({ agent: 'hr-chief-of-staff', assignedBy: 'Schedule', timestamp: metrics.iso() });
  assert.equal((await dailyRun({ state: async () => ({ tasks: [byHand], hiring: [] }), record: async () => { writes++; } })).ran, false); assert.equal(writes, 0);
});
test('a new role scores the candidates again, and a failed task after saving is told', async () => {
  const role = await call('hiring', { action: 'role', title: 'Python Tester', location: 'Riga, Latvia', years: '0', openings: '1', skills: 'python', nice: '', pay: '1800 - 2200 EUR a month' });
  assert.deepEqual(role.tasks.map((t) => t.agent), ['jd-outreach-writer', 'pipeline-manager']); for (const t of role.tasks) await settle(t.id);
  assert.ok((await call('state')).pipeline.rows.some((r) => role.tasks[0].title.includes(r.role)));
  assert.match((await call('tasks', null, { query: '?id=' + role.task.id })).output, /Pay \(gross\): 1,?800 - 2,?200 EUR a month/); assert.match((await ask('What does the Python Tester role pay?')).reply, /Python Tester .*1,?800/);
  const { getStore } = await import('../lib/store.mjs'); const store = getStore(); const create = store.create; store.create = async () => { throw new Error('Google Sheet: busy'); };
  const half = await call('hiring', { action: 'candidate', name: 'Half Saved', source: 'Referral', years: '1', skills: 'python', location: 'Riga' }); store.create = create;
  assert.equal(half.status, 200); assert.match(half.note, /do not add it again/);
  for (const r of (await call('state')).hiring.candidates.filter((c) => c.name === 'H. S.')) await call('hiring', { action: 'remove', id: r.id });
  await settle((await call('hiring', { action: 'remove', id: role.task.title.match(/REQ-\d+/)[0] })).task.id);
});
test('"$40/hr" is not an HR job', async () => {
  const { matching } = await import('../lib/jobs.mjs'); assert.deepEqual(matching([{ title: 'HR Manager' }, { title: '3D Artist, up to $40/hr' }, { title: 'Recruiter EMEA' }], 'HR').map((r) => r.title), ['HR Manager', 'Recruiter EMEA']);
});
test('without candidates, roles and hires every employee still answers clearly', async () => {
  assert.equal((await call('hiring', { action: 'samples' })).status, 200); assert.equal((await call('hiring', { action: 'samples' })).status, 400);
  const { hiring, pipeline } = await call('state'); assert.deepEqual([hiring.candidates, hiring.roles, hiring.hires, pipeline.rows], [[], [], [], []]);
  for (const [agent, title] of [['talent-sourcer', 'Make a sourcing plan'], ['resume-parser', 'Read all resumes'], ['jd-outreach-writer', 'Write the job ads'], ['pipeline-manager', 'Score all candidates'], ['onboarding-coordinator', 'Make the 90-day plan for the new hires'], ['hr-analyst', 'Report the hiring numbers'], ['compliance-auditor', 'Check all records and job ads'], ['hr-chief-of-staff', 'Prepare a status report']]) {
    const t = await settle((await call('tasks', { agent, title, priority: 'Low', deadline: metrics.today() })).task.id); const { output } = await call('tasks', null, { query: '?id=' + t.id });
    assert.ok(t.result || t.blockedReason, agent); assert.doesNotMatch(`${t.result} ${t.blockedReason} ${output}`, /undefined|NaN|\[object|null/, agent);
  }
});
test('each published link keeps its own day', () => {
  const t = { id: 'TASK-9', agent: 'jd-outreach-writer', title: 'x', status: 'Completed', completedAt: '2026-12-22T10:00:00+02:00', kpis: 'posts=3; platform=LinkedIn; published=2; publishedAt=2026-12-21T10:00:00+02:00,2026-12-22T10:00:00+02:00', result: 'About https://www.example.com/x Published 2: https://a.co/1 https://a.co/2' };
  assert.deepEqual(['2026-12-21', '2026-12-22'].map((d) => metrics.publishedIn([t], [d, d]).map((p) => [p.published, p.links])), [[[1, ['https://a.co/1']]], [[1, ['https://a.co/2']]]]);
  assert.match(fake.ctx.buildBrief_([t], '2026-12-22').text, /published: 1/i);
});
test('the daily run survives one failed answer, and an interrupted run is finished with Start again', async () => {
  const { getStore } = await import('../lib/store.mjs'); const { dailyRun, TEAM } = await import('../lib/daily.mjs'); const { work } = await import('../lib/engine.mjs'); const real = getStore();
  // A run for another day, so it does not meet the run of today.
  const RealDate = Date; const shift = 86400000 * 30; globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [RealDate.now() + shift])); } static now() { return RealDate.now() + shift; } };
  try {
    let emails = 0; const failed = new Set(); const once = (name) => async (...a) => { if (!failed.has(name)) { failed.add(name); throw new Error('Google Sheet: busy'); } return real[name](...a); };
    const store = { ...real, state: once('state'), record: once('record'), finish: once('finish'), brief: async () => { emails++; } };
    const r = await dailyRun(store); assert.equal(r.ran, true); assert.equal(emails, 1); assert.equal(failed.size, 3);
    const run = metrics.lastRun((await real.state()).tasks); assert.equal(run.status, 'Completed'); assert.match(run.kpis, /audited=7/);
    const sheet = fake.ss.getSheetByName('Ledger'); const row = sheet.rows.find((x) => x[0] === run.id); row[6] = 'In Progress'; row[8] = ''; row[11] = metrics.iso(new RealDate(RealDate.now() - 11 * 60000)); // the Sheet has the real clock
    const mine = (tasks) => tasks.filter((t) => t.timestamp === run.timestamp && t.agent !== 'hr-chief-of-staff');
    const gone = sheet.rows.findIndex((x) => x[1] === run.timestamp && x.includes('Daily hiring numbers')); assert.ok(gone > 0); sheet.rows.splice(gone, 1);
    const again = await work(store, run.id, { again: true }); assert.equal(again.status, 'Completed'); assert.match(again.result, /Checked all 7|7 of 7/); assert.equal(emails, 2);
    assert.equal(mine((await real.state()).tasks).length, TEAM.length);
  } finally { globalThis.Date = RealDate; }
});
test('a wrong password locks after 8 tries', async () => {
  let r; for (let i = 0; i < 9; i++) r = await call('login', { username: 'boss', password: 'x' }, { c: '' });
  assert.equal(r.status, 429);
});
