/**
 * HR Agency - Google Apps Script backend.
 * Bound to the Google Sheet "HR Agency Ledger". The sheet is the agency's database:
 * the dashboard, the Project Manager chat, the reports and the daily email all read it.
 *
 * Tabs
 *   Ledger   one row per task (the 9 required columns first, then 5 extra ones)
 *   Outputs  the full text each employee produced, by Task ID
 *   Chat     saved chat history
 *   Hiring   candidates and open roles added by the Boss (initials only, no contact details)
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

const TZ = 'Asia/Karachi';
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

const AGENTS = ['hr-chief-of-staff', 'talent-sourcer', 'resume-parser', 'jd-outreach-writer',
  'pipeline-manager', 'onboarding-coordinator', 'hr-analyst', 'compliance-auditor'];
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
    blockedReason: done ? '' : (b.blockedReason || 'No reason given') }) };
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

/** Candidates and open roles the Boss added. */
function hiring_() {
  const sh = tab_(HIRING);
  const last = sh.getLastRow();
  if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, 6).getDisplayValues().map(function (r) {
    return { id: r[0].trim(), addedAt: r[1], type: r[2], status: r[3], title: r[4].trim(), data: JSON.parse(r[5] || '{}') };
  });
}

function add_(b) {
  const start = { Candidate: ['CAN-', 0], Role: ['REQ-', 200], Hidden: ['HID-', 0] }[b.type];
  if (!start) throw new Error('unknown type');
  const n = hiring_().filter(function (r) { return r.type === b.type; }).length + 1;
  const row = { id: start[0] + ('000' + (start[1] + n)).slice(-3), addedAt: iso_(new Date()), type: b.type, status: 'Active', title: b.title, data: b.data || {} };
  const sh = tab_(HIRING);
  sh.getRange(sh.getLastRow() + 1, 1, 1, 6).setNumberFormat('@').setValues([[row.id, row.addedAt, row.type, row.status, row.title, JSON.stringify(row.data)].map(cell_)]);
  return { row: row };
}

/** Marks a row as removed. The row stays in the sheet. */
function remove_(b) {
  const i = hiring_().map(function (r) { return r.id; }).indexOf(b.id);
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

/** Time trigger: a safety net for days when the daily run did not send the report itself. */
function sendDailyBrief() {
  if (PropertiesService.getScriptProperties().getProperty('LAST_BRIEF') === day_(new Date())) return;
  emailBrief_();
}

function emailBrief_() {
  const today = day_(new Date());
  const report = buildBrief_(tasks_(), today);
  const to = Session.getEffectiveUser().getEmail();
  MailApp.sendEmail({ to: to, subject: '[HR Agency] Daily report ' + today, body: report.text, htmlBody: report.html });
  PropertiesService.getScriptProperties().setProperty('LAST_BRIEF', today);
  return { sent: true, date: today };
}

function buildBrief_(tasks, today) {
  const completed = tasks.filter(function (t) { return t.status === 'Completed' && String(t.completedAt).slice(0, 10) === today; });
  const running = tasks.filter(function (t) { return t.status === 'In Progress'; });
  const queued = tasks.filter(function (t) { return t.status === 'Queued'; });
  const blocked = tasks.filter(function (t) { return t.status === 'Blocked'; });
  const url = PropertiesService.getScriptProperties().getProperty('DASHBOARD_URL') || '';
  const line = function (t) { return t.id + ' ' + t.agent + ': ' + t.title; };
  const sections = [
    ['Completed today', completed, function (t) { return line(t) + (t.result ? ' - ' + t.result : ''); }],
    ['In progress', running, line],
    ['Queued', queued, line],
    ['Blocked', blocked, function (t) { return line(t) + ' - ' + t.blockedReason; }],
  ];
  const nothing = !completed.length && !running.length && !queued.length && !blocked.length;
  const kpiRows = AGENTS.map(function (a) {
    const mine = function (list) { return list.filter(function (t) { return t.agent === a; }); };
    const done = mine(completed);
    const latest = done.filter(function (t) { return t.kpis; }).slice(-1)[0];
    return [a, done.length, mine(running).length + mine(queued).length, mine(blocked).length, latest ? latest.kpis : '-'];
  });

  let text = 'HR AGENCY DAILY REPORT - ' + today + '\n';
  text += 'Completed today: ' + completed.length + ' | In progress: ' + running.length + ' | Queued: ' + queued.length + ' | Blocked: ' + blocked.length + '\n';
  if (nothing) text += '\nNo tasks were recorded today. Check that the daily run is switched on.\n';
  sections.forEach(function (s) {
    text += '\n' + s[0].toUpperCase() + '\n' + (s[1].length ? s[1].map(function (t) { return '- ' + s[2](t); }).join('\n') : '- none') + '\n';
  });
  text += '\nKPIs BY EMPLOYEE (done today / open / blocked)\n';
  kpiRows.forEach(function (r) { text += '- ' + r[0] + ': ' + r[1] + ' / ' + r[2] + ' / ' + r[3] + ' | ' + r[4] + '\n'; });
  if (url) text += '\nDashboard: ' + url + '\n';

  const td = 'padding:6px 10px;border-bottom:1px solid #dde3e0;text-align:left;vertical-align:top';
  let html = '<div style="font-family:Arial,sans-serif;font-size:14px;color:#18262a;max-width:720px">';
  html += '<h2 style="margin:0 0 4px">HR Agency daily report</h2><p style="margin:0 0 14px;color:#5d6e70">' + today + '</p>';
  html += '<p><b>' + completed.length + '</b> completed today, <b>' + running.length + '</b> in progress, <b>' + queued.length + '</b> queued, <b>' + blocked.length + '</b> blocked</p>';
  if (nothing) html += '<p style="color:#b3261e">No tasks were recorded today. Check that the daily run is switched on.</p>';
  sections.forEach(function (s) {
    if (!s[1].length) return;
    html += '<h3 style="margin:18px 0 6px">' + s[0] + '</h3><ul style="margin:0;padding-left:20px">' +
      s[1].map(function (t) { return '<li>' + esc_(s[2](t)) + '</li>'; }).join('') + '</ul>';
  });
  html += '<h3 style="margin:18px 0 6px">KPIs by employee</h3><table style="border-collapse:collapse;font-size:13px"><tr>' +
    ['Employee', 'Done today', 'Open', 'Blocked', 'Latest KPIs'].map(function (h) { return '<th style="' + td + '">' + h + '</th>'; }).join('') + '</tr>' +
    kpiRows.map(function (r) { return '<tr>' + r.map(function (c) { return '<td style="' + td + '">' + esc_(c) + '</td>'; }).join('') + '</tr>'; }).join('') + '</table>';
  if (url) html += '<p style="margin-top:18px"><a href="' + esc_(url) + '">Open the Boss Command Center</a></p>';
  return { text: text, html: html + '</div>' };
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
