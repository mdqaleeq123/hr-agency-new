/**
 * HR Agency - Google Apps Script backend.
 * Bound to the Google Sheet "HR Agency Ledger". The sheet is the agency's database:
 * the dashboard, the Project Manager chat, the reports and the daily email all read it.
 *
 * Tabs
 *   Ledger   one row per task (the 9 required columns first, then 5 extra ones)
 *   Outputs  the full text each employee produced, by Task ID
 *   Chat     saved chat history
 *   Hiring   candidates, open roles and new hires added by the Boss (initials only, no contact details)
 *
 * Functions
 *   setup()          run ONCE after pasting this file. Creates the tabs, moves rows from the old
 *                    4-column ledger into the new one, stores the secret, installs the daily trigger.
 *   doPost(e)        called by the dashboard and by the daily run. Every call needs the secret.
 *   sendDailyBrief() time trigger, about 18:30. Emails the report if it was not sent yet today.
 *
 * Deploy: Extensions > Apps Script > paste this file > run setup > Deploy > New deployment >
 *         Web app > Execute as: Me > Who has access: Anyone > copy the /exec URL.
 * Update: Deploy > Manage deployments > Edit > Version: New version > Deploy (the URL stays the same).
 */

const TZ = 'Europe/Riga';
const LEDGER = 'Ledger';
const OUTPUTS = 'Outputs';
const CHAT = 'Chat';
const HIRING = 'Hiring';

const LEDGER_HEADERS = ['Task ID', 'Timestamp', 'Assigned By', 'Agent Name', 'Task Description', 'Priority', 'Status',
  'Output / Result Link', 'Completion Time', 'Task Title', 'Deadline', 'Started At', 'Blocked Reason', 'KPIs'];
const FIELDS = ['id', 'timestamp', 'assignedBy', 'agent', 'description', 'priority', 'status',
  'result', 'completedAt', 'title', 'deadline', 'startedAt', 'blockedReason', 'kpis'];
const OUTPUT_HEADERS = ['Task ID', 'Saved At', 'Output'];
const CHAT_HEADERS = ['Timestamp', 'Channel', 'Sender', 'Message'];
const HIRING_HEADERS = ['ID', 'Added At', 'Type', 'Status', 'Title', 'Details'];

// The names of the 8 employees, as on the website (dashboard/metrics.js).
const NAMES = {
  'hr-chief-of-staff': 'Project Manager', 'talent-sourcer': 'Talent Sourcer', 'resume-parser': 'Resume Parser', 'jd-outreach-writer': 'Content Writer',
  'pipeline-manager': 'Pipeline Manager', 'onboarding-coordinator': 'Onboarding Coordinator', 'hr-analyst': 'HR Analyst', 'compliance-auditor': 'Compliance Auditor',
};
const AGENTS = Object.keys(NAMES);
const STATUSES = ['Queued', 'In Progress', 'Blocked', 'Completed'];
const PRIORITIES = ['High', 'Medium', 'Low'];
const STALE_MINUTES = 10; // an "In Progress" task older than this may be picked up again
const MAX_CELL = 45000;   // Google Sheets allows 50,000 characters in a cell

// ---------- Setup ----------

function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const old = ss.getSheetByName(LEDGER);
  let oldRows = [];
  if (old && old.getLastRow() > 0 && String(old.getRange(1, 1).getDisplayValue()) !== LEDGER_HEADERS[0]) {
    if (old.getLastRow() > 1) oldRows = old.getRange(2, 1, old.getLastRow() - 1, 4).getValues();
    old.setName('Ledger (old 4 columns)'); // kept as an archive, nothing is deleted
  }

  const ledger = makeTab_(ss, LEDGER, LEDGER_HEADERS, [95, 200, 120, 180, 380, 80, 100, 380, 200, 240, 100, 200, 260, 200]);
  makeTab_(ss, OUTPUTS, OUTPUT_HEADERS, [95, 200, 700]);
  makeTab_(ss, CHAT, CHAT_HEADERS, [200, 160, 120, 700]);
  makeTab_(ss, HIRING, HIRING_HEADERS, [95, 200, 100, 100, 220, 600]);

  if (ledger.getLastRow() === 1 && oldRows.length) {
    const moved = oldRows.map(function (r, i) {
      const when = r[0] instanceof Date ? iso_(r[0]) : String(r[0]);
      const failed = r[3] === 'failed';
      return toRow_({ id: idFor_(i + 1), timestamp: when, assignedBy: 'Schedule', agent: r[1], title: 'Daily routine', description: r[2],
        priority: 'Medium', status: failed ? 'Blocked' : 'Completed', result: r[2], completedAt: failed ? '' : when,
        blockedReason: failed ? r[2] : '' });
    });
    ledger.getRange(2, 1, moved.length, FIELDS.length).setValues(moved);
  }

  const colour = function (text, hex) {
    return SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo(text).setBackground(hex).setRanges([ledger.getRange('G2:G')]).build();
  };
  ledger.setConditionalFormatRules([colour('Completed', '#d9f2d9'), colour('In Progress', '#d6e6fb'), colour('Queued', '#eeeeee'), colour('Blocked', '#f8d0d0')]);

  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('WEBHOOK_SECRET')) props.setProperty('WEBHOOK_SECRET', Utilities.getUuid());
  ScriptApp.getProjectTriggers().filter(function (t) { return t.getHandlerFunction() === 'sendDailyBrief'; })
    .forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('sendDailyBrief').timeBased().everyDays(1).atHour(18).nearMinute(30).inTimezone(TZ).create();
  Logger.log('Setup finished. Copy WEBHOOK_SECRET from Project Settings > Script properties.');
}

function makeTab_(ss, name, headers, widths) {
  let sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);
  if (sh.getLastRow() === 0) {
    // Plain text, so Sheets never turns a deadline or an ID into something else.
    sh.getRange(1, 1, sh.getMaxRows(), headers.length).setNumberFormat('@');
    sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setBackground('#1f3a5f').setFontColor('#ffffff');
    sh.setFrozenRows(1);
    widths.forEach(function (w, i) { sh.setColumnWidth(i + 1, w); });
  }
  return sh;
}

// ---------- Web app ----------

function doPost(e) {
  let body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return out_({ ok: false, error: 'bad json' }); }
  const secret = PropertiesService.getScriptProperties().getProperty('WEBHOOK_SECRET');
  if (!secret || body.secret !== secret) return out_({ ok: false, error: 'unauthorized' });

  const actions = { state: state_, create: create_, claim: claim_, finish: finish_, retry: retry_, record: record_, output: output_, chat: chat_, brief: brief_,
    publish: publish_, add: add_, remove: remove_ };
  const fn = Object.prototype.hasOwnProperty.call(actions, body.action) ? actions[body.action] : null;
  if (!fn) return out_({ ok: false, error: 'unknown action' });

  const readOnly = body.action === 'state' || body.action === 'output';
  const lock = LockService.getScriptLock();
  if (!readOnly && !lock.tryLock(20000)) return out_({ ok: false, error: 'busy, try again' });
  try {
    return out_(Object.assign({ ok: true }, fn(body)));
  } catch (err) {
    return out_({ ok: false, error: String(err.message || err) });
  } finally {
    if (!readOnly) { SpreadsheetApp.flush(); lock.releaseLock(); }
  }
}

/** Every task plus recent chat. */
function state_() {
  const chat = tab_(CHAT);
  const last = chat.getLastRow();
  const from = Math.max(2, last - 299);
  const rows = last > 1 ? chat.getRange(from, 1, last - from + 1, 4).getDisplayValues() : [];
  return { tasks: tasks_(), chat: rows.map(function (r) { return { timestamp: r[0], channel: r[1], sender: r[2], message: r[3].trim() }; }), hiring: hiring_() };
}

/** A new task from the Boss or the Project Manager. It starts as Queued. */
function create_(b) {
  const t = b.task || {};
  if (AGENTS.indexOf(t.agent) < 0) throw new Error('unknown employee');
  if (!String(t.title || '').trim()) throw new Error('a task needs a title');
  return { task: append_({ timestamp: iso_(new Date()), assignedBy: t.assignedBy || 'Boss', agent: t.agent, title: t.title,
    description: t.description || t.title, priority: PRIORITIES.indexOf(t.priority) < 0 ? 'Medium' : t.priority, deadline: t.deadline || '', status: 'Queued' }) };
}

/** An employee picks up a task. Only one caller can win, so no task is done twice. */
function claim_(b) {
  const found = find_(b.id);
  const t = found.task;
  const started = Date.parse(t.startedAt);
  const stale = t.status === 'In Progress' && !(Date.now() - started < STALE_MINUTES * 60000);
  if (t.status !== 'Queued' && !stale) return { claimed: false, task: t };
  return { claimed: true, task: save_(found, { status: 'In Progress', startedAt: iso_(new Date()), blockedReason: '' }) };
}

/** An employee finishes a task as Completed, or stops as Blocked with a reason. */
function finish_(b) {
  const found = find_(b.id);
  if (b.status !== 'Completed' && b.status !== 'Blocked') throw new Error('finish needs Completed or Blocked');
  const done = b.status === 'Completed';
  if (b.output) saveOutput_(b.id, b.output);
  return { task: save_(found, { status: b.status, result: b.result || '', kpis: b.kpis || '', completedAt: done ? iso_(new Date()) : '',
    blockedReason: done ? '' : (b.blockedReason || 'The employee stopped without a reason. Press Try again.') }) };
}

/** The Boss sends a blocked task back to the queue, with an extra note if needed. */
function retry_(b) {
  const found = find_(b.id);
  if (found.task.status !== 'Blocked') throw new Error('only a blocked task can be retried');
  const note = String(b.note || '').trim();
  return { task: save_(found, { status: 'Queued', startedAt: '', completedAt: '', blockedReason: '', result: '',
    description: found.task.description + (note ? '\nBoss note: ' + note : '') }) };
}

/** The Boss posted a draft and gives the link. The caller works out the new KPIs and result text. */
function publish_(b) {
  const found = find_(b.id);
  if (found.task.status !== 'Completed') throw new Error('only a completed task can be published');
  return { task: save_(found, { kpis: b.kpis, result: b.result }) };
}

/** Candidates, open roles and new hires the Boss added. */
function hiring_() {
  const sh = tab_(HIRING);
  const last = sh.getLastRow();
  if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, 6).getDisplayValues().map(function (r) {
    const row = { id: r[0].trim(), addedAt: r[1], type: r[2], status: r[3], title: r[4].trim(), data: {} };
    try { row.data = JSON.parse(r[5] || '{}'); } catch (e) { row.type = 'Broken'; } // a typing mistake in one cell must not stop the site
    return row;
  });
}

function add_(b) {
  const start = { Candidate: ['CAN-', 0], Role: ['REQ-', 200], Hire: ['HIRE-', 0], Hidden: ['HID-', 0] }[b.type];
  if (!start) throw new Error('unknown type');
  const last = hiring_().filter(function (r) { return r.id.indexOf(start[0]) === 0; }).reduce(function (n, r) { return Math.max(n, Number(r.id.slice(start[0].length)) || 0); }, start[1]);
  const row = { id: start[0] + ('000' + (last + 1)).slice(-Math.max(3, String(last + 1).length)), addedAt: iso_(new Date()), type: b.type, status: 'Active', title: b.title, data: b.data || {} };
  const sh = tab_(HIRING);
  sh.getRange(sh.getLastRow() + 1, 1, 1, 6).setNumberFormat('@').setValues([[row.id, row.addedAt, row.type, row.status, row.title, JSON.stringify(row.data)].map(cell_)]);
  return { row: row };
}

/** Marks a row as removed. The row stays in the sheet. */
function remove_(b) {
  const rows = hiring_(); let i = rows.map(function (r) { return r.id + (r.status === 'Active' ? '' : ' old'); }).indexOf(b.id);
  if (i < 0) i = rows.map(function (r) { return r.id; }).indexOf(b.id);
  if (i < 0) throw new Error('not found: ' + b.id);
  tab_(HIRING).getRange(i + 2, 4, 1, 1).setValues([['Removed']]);
  return {};
}

/** A scheduled routine that already ran: one finished row. Sending the same ref twice adds it once. */
function record_(b) {
  const t = b.task || {};
  if (AGENTS.indexOf(t.agent) < 0) throw new Error('unknown employee');
  if (STATUSES.indexOf(t.status) < 0) throw new Error('unknown status');
  const same = tasks_().filter(function (x) { return x.agent === t.agent && x.timestamp === t.timestamp && x.title === t.title; })[0];
  if (same) return { task: same, duplicate: true };
  const task = append_(t);
  if (b.output) saveOutput_(task.id, b.output);
  return { task: task };
}

function output_(b) {
  const sh = tab_(OUTPUTS);
  const last = sh.getLastRow();
  if (last < 2) return { output: '' };
  const rows = sh.getRange(2, 1, last - 1, 3).getDisplayValues();
  for (let i = rows.length - 1; i >= 0; i--) if (rows[i][0] === b.id) return { output: rows[i][2].trim() };
  return { output: '' };
}

function chat_(b) {
  const list = (b.messages || []).slice(0, 10);
  if (!list.length) return {};
  const sh = tab_(CHAT);
  sh.getRange(sh.getLastRow() + 1, 1, list.length, 4).setNumberFormat('@')
    .setValues(list.map(function (m) { return [iso_(new Date()), m.channel, m.sender, m.message].map(cell_); }));
  return {};
}

/** Emails the report now. It always goes to the owner of this script, never to an address from the caller. */
function brief_() { return emailBrief_(); }

// ---------- Daily email ----------

// The same words and rules as KPIS in dashboard/metrics.js. sum: add up the day. latest: the newest count is right.
const KPIS = {
  posts: ['Post drafts written', 'sum'], outreach: ['Messages to candidates drafted', 'latest'], jds: ['Job ads in the newest draft', 'latest'],
  resumes: ['Resumes read', 'latest'], candidates: ['Candidates scored', 'latest'], shortlisted: ['Shortlisted', 'latest'],
  jobs: ['Live jobs found', 'latest'], plans: ['Roles in the newest sourcing plan', 'latest'], onboarding: ['People in the newest onboarding plan', 'latest'], flags: ['Hiring problems found', 'latest'],
  issues: ['Data and wording problems', 'latest'], delegated: ['Tasks handed over', 'sum'], audited: ['Employees checked', 'latest'],
};
const MAX_ROWS = 12; // rows in one part of the email. The rest is on the website.

/** Time trigger, every day: a safety net for days when the daily run did not send the report itself. */
function sendDailyBrief() {
  if (PropertiesService.getScriptProperties().getProperty('LAST_BRIEF') === day_(new Date())) return;
  emailBrief_();
}

function emailBrief_() {
  const now = new Date(); const today = day_(now); const props = PropertiesService.getScriptProperties();
  const report = buildBrief_(tasks_(), today, props.getProperty('LAST_BRIEF_AT'));
  MailApp.sendEmail({ to: Session.getEffectiveUser().getEmail(), subject: report.subject, body: report.text, htmlBody: report.html });
  props.setProperty('LAST_BRIEF', today); props.setProperty('LAST_BRIEF_AT', now.toISOString());
  return { sent: true, date: today };
}

/** The report of one day: what needs the Boss, what was finished, what is open, and the KPIs of every employee. */
function buildBrief_(all, today, since) {
  const tasks = all.map((t) => Object.assign({}, t, { deadline: realDay_(t.deadline), completedAt: realTime_(t.completedAt) }));
  const url = String(PropertiesService.getScriptProperties().getProperty('DASHBOARD_URL') || '').replace(/\/+$/, '');
  const only = (status) => tasks.filter((t) => t.status === status);
  const done = only('Completed').filter((t) => t.completedAt.slice(0, 10) === today);
  // Work that was finished on an earlier day, after the last email: without this it would be in no email.
  const earlier = since ? only('Completed').filter((t) => t.completedAt.slice(0, 10) < today && Date.parse(t.completedAt) > Date.parse(since)) : [];
  const running = only('In Progress'); const queued = only('Queued'); const blocked = only('Blocked');
  const isLate = (t) => t.deadline && t.deadline < today;
  const late = running.concat(queued).filter(isLate); // a blocked task is listed once, under "Blocked"
  const drafts = only('Completed').filter((t) => Number(kpi_(t).posts) && !Number(kpi_(t).published));
  // The newest data check and the newest hiring numbers, when they found something to solve.
  const read = ['issues', 'flags'].map((k) => only('Completed').filter((t) => kpi_(t)[k] !== undefined).filter((t, i, all) => i === all.length - 1 && Number(kpi_(t)[k]) > 0)[0]).filter(Boolean);
  const parts = [
    { name: 'Blocked', tasks: blocked, note: (t) => (isLate(t) ? 'overdue. ' : '') + t.blockedReason },
    { name: 'Overdue', tasks: late, note: (t) => 'was due on ' + dateText_(t.deadline) },
    { name: 'To read', tasks: read, note: (t) => t.result.replace(/^Needs review: /, '') },
    { name: 'Drafts to publish', tasks: drafts, note: (t) => kpi_(t).posts + ' for ' + (kpi_(t).platform || 'social media').replace(/\b\d+ /g, ''), max: 5, foot: 'Post them yourself, then add the links to the task.' },
    { name: 'Completed today', tasks: done, note: (t) => t.result },
    { name: 'Finished after the last report', tasks: earlier, note: (t) => t.result },
    { name: 'In progress', tasks: running, note: () => '' },
    { name: 'Queued', tasks: queued, note: (t) => (t.deadline ? 'due on ' + dateText_(t.deadline) : '') },
  ].filter((p) => p.tasks.length);

  const overdue = late.length + blocked.filter(isLate).length;
  const waiting = [[blocked.length, 'blocked'], [late.length, 'overdue'], [read.length, 'to read'], [drafts.length, 'with drafts to publish']].filter((w) => w[0]).map((w) => w.join(' '));
  const nothing = !tasks.some((t) => published_(kpi_(t), today)) && !done.length && !running.length && !queued.length && !blocked.length;
  const weekend = [0, 6].indexOf(new Date(today + 'T12:00:00Z').getUTCDay()) >= 0;
  const r = { url: url, today: today, parts: parts, nothing: nothing, alarm: Boolean(blocked.length || late.length || (nothing && !weekend)),
    counts: [[done.length, 'Completed today'], [running.length, 'In progress'], [queued.length, 'Queued'], [blocked.length, 'Blocked'], [overdue, 'Overdue']],
    lead: nothing ? 'No tasks were recorded today. ' + (weekend ? 'The daily run works from Monday to Friday.' : 'Check that the daily run is switched on.') : waiting.length ? 'Tasks that need you: ' + waiting.join(', ') + '.' : 'Nothing is waiting for you.',
    team: AGENTS.map((a) => {
      const mine = (list) => list.filter((t) => t.agent === a);
      const published = mine(tasks).reduce((n, t) => n + published_(kpi_(t), today), 0);
      return { name: NAMES[a], kpis: kpiText_(mine(done), published), done: mine(done).length, open: mine(running).length + mine(queued).length, blocked: mine(blocked).length, time: average_(mine(done)) };
    }) };
  return { subject: '[HR Agency] Daily report ' + today + ': ' + done.length + ' done' + (blocked.length ? ', ' + blocked.length + ' blocked' : '') + (overdue ? ', ' + overdue + ' overdue' : ''), text: textBrief_(r), html: htmlBrief_(r) };
}

/** How many posts of a task went online on this day. There is one time for each link; an older row has one time for all. */
function published_(k, today) {
  const times = String(k.publishedAt || '').split(','); let n = 0;
  for (let i = 0; i < Number(k.published || 0); i++) if (String(times[i] || times[0]).slice(0, 10) === today) n++;
  return n;
}

/** A deadline typed by hand as 25.12.2026 is read too. A date that does not exist becomes ''. */
function realDay_(v) {
  const m = String(v || '').trim().match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  const y = String(v || '').trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  const p = m ? [m[3], m[2], m[1]] : y ? y.slice(1) : []; const s = p.map((x) => ('0' + x).slice(x.length > 2 ? 1 : -2)).join('-');
  const d = new Date(s + 'T00:00:00Z');
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(d) && d.toISOString().slice(0, 10) === s ? s : '';
}

/** A time in Riga, also when it was saved in another time zone or typed by hand ("22.12.2026 14:00"). Anything else becomes ''. */
function realTime_(v) {
  const s = String(v || '').trim();
  if (/^\d{4}-\d{2}-\d{2}T/.test(s) && !isNaN(new Date(s))) return iso_(new Date(s));
  const p = s.split(/[ ,T]+/); const day = realDay_(p[0]);
  return day ? day + 'T' + (/^\d{1,2}:\d{2}/.test(p[1] || '') ? ('0' + p[1].slice(0, p[1].indexOf(':') + 3)).slice(-5) : '12:00') + ':00' + iso_(new Date(day + 'T12:00:00Z')).slice(-6) : '';
}

/** For mail programs that do not show HTML. */
function textBrief_(r) {
  let text = 'HR AGENCY, DAILY REPORT\n' + dateText_(r.today) + '\n\n' + r.lead + '\n\n' + r.counts.map((c) => c[1] + ': ' + c[0]).join('\n') + '\n';
  r.parts.forEach((p) => {
    const rows = newest_(p).map((t) => { const note = cut_(p.note(t), 200); return '- ' + t.id + ' ' + cut_(t.title, 120) + '\n  ' + name_(t) + (note ? ': ' + note : ''); });
    text += '\n' + p.name.toUpperCase() + '\n' + rows.concat(foot_(p) || []).join('\n') + '\n';
  });
  if (!r.nothing) text += '\nKPIS BY EMPLOYEE\n' + r.team.map((e) => '- ' + e.name + ': ' + e.done + ' done, ' + e.open + ' open, ' + e.blocked + ' blocked' + (e.time === '-' ? '' : ', average time ' + e.time) + (e.kpis ? '. ' + e.kpis : '')).join('\n') + '\n';
  return text + (r.url ? '\nOpen the Boss Command Center: ' + r.url + '\n' : '');
}

/** Tables and inline styles, as mail programs need them. Every text has its own colour and background, so dark mode can not hide it. */
function htmlBrief_(r) {
  const ink = 'color:#16252a;'; const grey = 'color:#506265;font-size:13px;'; const line = 'border-top:1px solid #d3ddd8;'; const table = '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"';
  const row = (kind, style, html) => `<tr><td class="${kind}" style="${style}">${html}</td></tr>`;
  const heading = (s) => row('ink', `${ink}padding:24px 0 6px;font-size:17px;font-weight:bold`, s);
  const title = (t) => (r.url ? `<a class="link" href="${esc_(r.url + '/#tasks?id=' + t.id)}" style="color:#0d6b5a;font-weight:bold">${esc_(cut_(t.title, 120))}</a>` : `<b>${esc_(cut_(t.title, 120))}</b>`);
  const item = (t, note) => row('ink line', `${ink}${line}padding:8px 0;font-size:14px;word-break:break-word`, `${title(t)} <span class="grey" style="${grey}white-space:nowrap">${t.id}</span><br>${esc_(name_(t))}${note ? ': ' + esc_(cut_(note, 200)) : ''}`);
  const part = (p) => heading(p.name) + newest_(p).map((t) => item(t, p.note(t))).join('') + (foot_(p) ? row('grey line', `${grey}${line}padding:8px 0`, foot_(p)) : '');
  const number = (c) => `<td class="ink line" width="20%" valign="top" style="${ink}${line}padding:12px 6px 0 0;font-size:24px;font-weight:bold;line-height:1.2">${c[0]}<div class="grey" style="color:#506265;font-size:12px;font-weight:normal;line-height:16px;padding-top:4px">${c[1]}</div></td>`;
  const cell = (s) => `<td class="ink line" align="right" valign="top" style="${ink}${line}padding:8px 0 8px 10px;font-size:14px;white-space:nowrap">${s}</td>`;
  const person = (e) => `<tr><td class="ink line" valign="top" style="${ink}${line}padding:8px 0;font-size:14px"><b>${e.name}</b>${e.kpis ? `<br><span class="grey" style="${grey}">${esc_(e.kpis)}</span>` : ''}</td>${[e.done, e.open, e.blocked, e.time].map(cell).join('')}</tr>`;
  const heads = ['Employee', 'Done', 'Open', 'Blocked', 'Time'].map((h, i) => `<th class="grey" align="${i ? 'right' : 'left'}" style="${grey}font-weight:normal;padding:0 0 6px ${i ? 10 : 0}px">${h}</th>`).join('');
  const team = r.nothing ? '' : `${table}>${heading('KPIs by employee')}</table><table width="100%" cellpadding="0" cellspacing="0" border="0"><tr>${heads}</tr>${r.team.map(person).join('')}</table>`;
  const button = r.url ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:24px"><tr><td bgcolor="#0d6b5a" style="background:#0d6b5a;border-radius:7px"><a href="${esc_(r.url)}" style="display:inline-block;padding:12px 18px;color:#ffffff;font-weight:bold;text-decoration:none">Open the Boss Command Center</a></td></tr></table>` : '';
  const dark = '.page{background:#0f181a!important}.card{background:#172326!important}.ink{color:#e7efec!important}.grey{color:#9fb2b0!important}.link{color:#4cc2a8!important}.line{border-color:#2b3c3f!important}.stop{color:#ffa39b!important}';
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><title>HR Agency daily report</title><style>@media (prefers-color-scheme:dark){${dark}}</style></head>` +
    `<body class="page" bgcolor="#f1f5f2" style="margin:0;padding:0;background:#f1f5f2"><div style="display:none;max-height:0;overflow:hidden">${esc_(r.lead)}</div>` +
    `${table} class="page" bgcolor="#f1f5f2" style="background:#f1f5f2"><tr><td align="center" style="padding:16px 8px">` +
    `<table role="presentation" width="640" cellpadding="0" cellspacing="0" border="0" class="card" bgcolor="#ffffff" style="width:100%;max-width:640px;background:#ffffff;border-radius:10px"><tr><td align="left" style="padding:24px 20px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.45">` +
    `${table}>${row('ink', `${ink}font-size:22px;font-weight:bold`, 'HR Agency daily report')}${row('grey', `${grey}padding-top:2px`, dateText_(r.today))}${row(r.alarm ? 'stop' : 'ink', `${r.alarm ? 'color:#a3211a;font-weight:bold;' : ink}padding:14px 0`, esc_(r.lead))}</table>` +
    `${table}><tr>${r.counts.map(number).join('')}</tr></table>${table} style="table-layout:fixed">${r.parts.map(part).join('')}</table>${team}${button}` +
    `<p class="grey" style="${grey}margin:22px 0 0">Every number comes from the Ledger tab of your Google Sheet.${r.nothing ? '' : ' Done, open and blocked count tasks. Time is the average for one task today.'}</p></td></tr></table></td></tr></table></body></html>`;
}

function name_(t) { return NAMES[t.agent] || t.agent; }
/** "posts=3; platform=LinkedIn" as { posts: '3', platform: 'LinkedIn' } */
function kpi_(t) {
  const k = {};
  String(t.kpis || '').split(';').forEach((p) => { const i = p.indexOf('='); if (i > 0) k[p.slice(0, i).trim()] = p.slice(i + 1).trim(); });
  return k;
}
/** "Post drafts written: 3 (LinkedIn), Roles with a job ad: 3" for the tasks one employee finished today. */
function kpiText_(done, published) {
  const total = {}; const places = [];
  done.slice().sort((a, b) => Date.parse(a.completedAt) - Date.parse(b.completedAt)).map(kpi_).forEach((k) => {
    Object.keys(KPIS).forEach((key) => { if (k[key] !== undefined) total[key] = (KPIS[key][1] === 'sum' ? total[key] || 0 : 0) + Number(k[key]); });
    if (k.platform && places.indexOf(k.platform) < 0) places.push(k.platform);
  });
  const list = Object.keys(total).map((key) => KPIS[key][0] + ': ' + total[key] + (key === 'posts' && places.length ? ' (' + places.join(', ') + ')' : ''));
  return list.concat(published ? ['Posts published: ' + published] : []).join(', ');
}
function average_(done) {
  const secs = done.map((t) => (Date.parse(t.completedAt) - Date.parse(t.startedAt || t.timestamp)) / 1000).filter((s) => s >= 0);
  if (!secs.length) return '-';
  const s = secs.reduce((a, b) => a + b, 0) / secs.length;
  return s < 1 ? 'under 1 sec' : s < 90 ? Math.round(s) + ' sec' : s < 5400 ? Math.round(s / 60) + ' min' : (s / 3600).toFixed(1) + ' hours';
}
function newest_(part) { return part.tasks.slice(-(part.max || MAX_ROWS)).reverse(); }
function foot_(part) {
  const more = part.tasks.length - (part.max || MAX_ROWS);
  return [more > 0 ? 'And ' + more + ' more on the Tasks page.' : '', part.foot || ''].filter(Boolean).join(' ');
}
function cut_(s, max) { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > max ? s.slice(0, max).replace(/\s+\S*$/, '') + ' ...' : s; }
/** 2026-12-22 is Tuesday 22 December 2026 */
function dateText_(day) {
  const d = new Date(day + 'T12:00:00Z'); if (isNaN(d)) return day;
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  return [days[d.getUTCDay()], d.getUTCDate(), months[d.getUTCMonth()], d.getUTCFullYear()].join(' ');
}

// ---------- Helpers ----------

function tab_(name) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sh || (name === LEDGER && sh.getRange(1, 1).getDisplayValue() !== LEDGER_HEADERS[0])) throw new Error('run setup() in Apps Script first');
  return sh;
}

function tasks_() {
  const sh = tab_(LEDGER);
  const last = sh.getLastRow();
  if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, FIELDS.length).getDisplayValues().map(function (r) {
    const t = {};
    FIELDS.forEach(function (f, i) { t[f] = r[i].trim(); });
    return t;
  }).filter(function (t) { return t.id; });
}

function find_(id) {
  const all = tasks_();
  for (let i = 0; i < all.length; i++) if (all[i].id === id) {
    const ids = tab_(LEDGER).getRange(2, 1, tab_(LEDGER).getLastRow() - 1, 1).getDisplayValues();
    for (let r = 0; r < ids.length; r++) if (ids[r][0].trim() === id) return { row: r + 2, task: all[i] };
  }
  throw new Error('task not found: ' + id);
}

function save_(found, patch) {
  const next = Object.assign({}, found.task, patch);
  tab_(LEDGER).getRange(found.row, 1, 1, FIELDS.length).setNumberFormat('@').setValues([toRow_(next)]);
  return next;
}

function append_(t) {
  const highest = tasks_().reduce(function (n, x) { return Math.max(n, Number(x.id.replace(/\D/g, '')) || 0); }, 0);
  const task = {};
  FIELDS.forEach(function (f) { task[f] = String(t[f] === undefined || t[f] === null ? '' : t[f]); });
  task.id = idFor_(highest + 1);
  const sh = tab_(LEDGER);
  sh.getRange(sh.getLastRow() + 1, 1, 1, FIELDS.length).setNumberFormat('@').setValues([toRow_(task)]);
  return task;
}

function saveOutput_(id, text) {
  const sh = tab_(OUTPUTS);
  sh.getRange(sh.getLastRow() + 1, 1, 1, 3).setNumberFormat('@').setValues([[id, iso_(new Date()), text].map(cell_)]);
}

function toRow_(t) { return FIELDS.map(function (f) { return cell_(t[f]); }); }

/** Text that starts with = + - or @ would run as a formula, so a space goes in front (reads trim it). */
function cell_(v) {
  const s = String(v === undefined || v === null ? '' : v).slice(0, MAX_CELL);
  return /^[=+\-@]/.test(s) ? ' ' + s : s;
}

function idFor_(n) { return 'TASK-' + ('0000' + n).slice(-Math.max(4, String(n).length)); }
function iso_(d) { return Utilities.formatDate(d, TZ, "yyyy-MM-dd'T'HH:mm:ssXXX"); }
function day_(d) { return Utilities.formatDate(d, TZ, 'yyyy-MM-dd'); }
function esc_(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function out_(obj) { return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }
