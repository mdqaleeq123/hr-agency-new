import { EMPLOYEES, STATUSES, PRIORITIES, KPIS, nameOf, summary, employeeReport, dailyCompleted, completedIn, range, postsByPlatform, isOpen, isOverdue, duration, dayOf, today, addDays } from './metrics.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const when = (t) => { const d = new Date(t); return t && !Number.isNaN(+d) ? d.toLocaleString('en-GB', { timeZone: 'Asia/Karachi', dateStyle: 'medium', timeStyle: 'short' }) : '-'; };
const BADGE = { Completed: 'done', 'In Progress': 'run', Blocked: 'stop', Queued: '' };
const badge = (s) => `<span class="badge ${BADGE[s]}">${esc(s)}</span>`;
const PERIOD = { today: 'today', week: 'this week', all: 'all time' };
const PM = 'hr-chief-of-staff';

let state = { tasks: [], chat: [], pipeline: { rows: [] } };
let period = 'today', channel = PM, pending = null, timer, openTask = null;

async function api(path, body) {
  const res = await fetch('/api/' + path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
  const data = await res.json().catch(() => ({ error: `Server error (${res.status})` }));
  if (res.status === 401 && path !== 'login') showLogin();
  if (!res.ok) throw new Error(data.error || 'Something went wrong');
  return data;
}

function showLogin() { clearTimeout(timer); $('app').hidden = true; $('login').hidden = false; }
$('loginForm').onsubmit = async (e) => {
  e.preventDefault(); const f = e.target; const b = f.querySelector('button'); b.disabled = true; $('loginError').textContent = '';
  try { await api('login', { username: f.username.value, password: f.password.value }); f.reset(); await refresh(); } catch (err) { $('loginError').textContent = err.message; } finally { b.disabled = false; }
};
$('logout').onclick = async () => { await api('logout', {}).catch(() => {}); state = { tasks: [], chat: [], pipeline: { rows: [] } }; showLogin(); };

let loading = false;
async function refresh() {
  clearTimeout(timer);
  if (loading) return;
  loading = true;
  try {
    state = await api('state');
    $('login').hidden = true; $('app').hidden = false; $('banner').hidden = true;
    $('live').innerHTML = `${state.sheetUrl ? `<a href="${esc(state.sheetUrl)}" target="_blank" rel="noopener">Google Sheet</a>` : state.source === 'sheet' ? 'Google Sheet' : 'Local test file'}, updated ${new Date().toLocaleTimeString('en-GB')}`;
    render();
  } catch (err) { if (!$('app').hidden || $('login').hidden) { if ($('login').hidden) { $('app').hidden = false; } $('banner').textContent = `Could not load the ledger. ${err.message}`; $('banner').hidden = !$('login').hidden; } }
  loading = false;
  if (!$('app').hidden) timer = setTimeout(() => (document.hidden ? null : refresh()), state.tasks.some(isOpen) ? 4000 : 20000);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('app').hidden) refresh(); });

const page = () => (['team', 'tasks', 'reports', 'chat'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'team');
function render() {
  const p = page();
  document.querySelectorAll('nav a').forEach((a) => (a.hash === '#' + p ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  for (const x of ['team', 'tasks', 'reports', 'chat']) $('page-' + x).hidden = x !== p;
  ({ team, tasks, reports, chat })[p]();
}
window.onhashchange = render;
const tally = (rows) => rows.map(([v, k]) => `<div><b>${esc(v)}</b><span>${esc(k)}</span></div>`).join('');

function team() {
  const s = summary(state.tasks);
  $('tally').innerHTML = tally([[s.completed, 'Completed today'], [s.running, 'In progress'], [s.queued, 'Queued'], [s.blocked, 'Blocked']]);
  $('cards').innerHTML = EMPLOYEES.map((e) => {
    const r = employeeReport(state.tasks, e.id);
    const now = r.current ? `Working on: ${r.current.title}` : r.next ? `Next: ${r.next.title}` : r.last ? `Last: ${r.last.title}` : 'No tasks yet';
    return `<article class="panel card ${e.id === PM ? 'pm' : ''}"><div class="row"><h3>${esc(e.name)}</h3><span class="badge ${r.active ? 'run' : ''}">${r.active ? 'Active' : 'Idle'}</span></div>
      <p class="muted">${esc(e.role)}</p><p>${esc(now)}</p>
      <div class="foot"><span>${r.outputsToday} done today${r.blocked ? `, <span class="late">${r.blocked} blocked</span>` : ''}</span><button data-chat="${e.id}">Chat</button></div></article>`;
  }).join('');
}
$('cards').onclick = (e) => { const id = e.target.dataset.chat; if (id) { channel = id; location.hash = 'chat'; } };

const option = (v, label = v) => `<option value="${esc(v)}">${esc(label)}</option>`;
$('taskAgent').innerHTML = EMPLOYEES.map((e) => option(e.id, e.name)).join('');
$('fAgent').innerHTML = option('', 'All') + $('taskAgent').innerHTML;
$('fStatus').innerHTML = option('', 'All') + STATUSES.map((s) => option(s)).join('');
$('fPriority').innerHTML = option('', 'All') + PRIORITIES.map((s) => option(s)).join('');
const resetDeadline = () => { const d = $('taskForm').deadline; d.min = today(); d.value = addDays(today(), 1); };
resetDeadline();
const FILTERS = ['fAgent', 'fStatus', 'fPriority', 'fFrom', 'fTo'];
FILTERS.forEach((f) => ($(f).onchange = tasks));
$('fClear').onclick = () => { FILTERS.forEach((f) => ($(f).value = '')); tasks(); };

function tasks() {
  const [a, s, p, from, to] = FILTERS.map((f) => $(f).value);
  const shown = state.tasks.filter((t) => (!a || t.agent === a) && (!s || t.status === s) && (!p || t.priority === p) && (!from || dayOf(t.timestamp) >= from) && (!to || dayOf(t.timestamp) <= to)).reverse();
  $('board').innerHTML = STATUSES.filter((x) => !s || x === s).map((st) => {
    const list = shown.filter((t) => t.status === st);
    return `<div class="col"><h3>${badge(st)}<span>${list.length}</span></h3>${list.slice(0, 60).map((t) => `<button class="task" data-id="${esc(t.id)}"><b>${esc(t.title)}</b><small>${esc(nameOf(t.agent))}</small><small>${esc(t.id)}, ${esc(t.priority)}${t.deadline ? `, <span class="${isOverdue(t) ? 'late' : ''}">due ${esc(t.deadline)}${isOverdue(t) ? ' (overdue)' : ''}</span>` : ''}</small>${t.status === 'Blocked' ? `<small>${esc(t.blockedReason)}</small>` : ''}</button>`).join('') || '<p class="empty">None</p>'}${list.length > 60 ? `<p class="empty">${list.length - 60} older. Use the filters.</p>` : ''}</div>`;
  }).join('');
}
$('taskForm').onsubmit = async (e) => {
  e.preventDefault(); const f = e.target; const b = f.querySelector('button'); b.disabled = true; $('taskError').textContent = '';
  try { const { task } = await api('tasks', Object.fromEntries(new FormData(f))); f.reset(); resetDeadline(); state.tasks.push(task); tasks(); await refresh(); } catch (err) { $('taskError').textContent = err.message; } finally { b.disabled = false; }
};
$('board').onclick = (e) => { const id = e.target.closest('.task')?.dataset.id; if (id) detail(id); };

async function detail(id) {
  const t = state.tasks.find((x) => x.id === id); if (!t) return;
  openTask = id;
  const row = (k, v) => (v ? `<dt>${k}</dt><dd>${v}</dd>` : '');
  $('dTitle').textContent = `${t.id}: ${t.title}`;
  $('dBody').innerHTML = `<dl>${row('Status', badge(t.status))}${row('Employee', esc(nameOf(t.agent)))}${row('Assigned by', esc(t.assignedBy))}${row('Priority', esc(t.priority))}${row('Deadline', esc(t.deadline))}${row('Description', esc(t.description))}${row('Assigned', when(t.timestamp))}${row('Started', t.startedAt && when(t.startedAt))}${row('Completed', t.completedAt && when(t.completedAt))}${row('Result', esc(t.result))}${row('Why blocked', esc(t.blockedReason))}</dl>
    ${t.status === 'Blocked' ? '<form class="retry"><label>Note for the employee<textarea name="note" rows="2" maxlength="1000"></textarea></label><button class="primary">Retry task</button><p class="error"></p></form>' : ''}<div id="dOutput">${t.status === 'Completed' ? '<p class="muted">Loading output</p>' : ''}</div>`;
  if (!$('detail').open) $('detail').showModal();
  const form = $('dBody').querySelector('.retry');
  if (form) form.onsubmit = async (e) => { e.preventDefault(); form.querySelector('button').disabled = true; try { await api('tasks', { action: 'retry', id, note: form.note.value }); $('detail').close(); refresh(); } catch (err) { form.querySelector('.error').textContent = err.message; form.querySelector('button').disabled = false; } };
  if (t.status === 'Completed') {
    let html; try { const { output } = await api('tasks?id=' + encodeURIComponent(id)); html = output ? `<h3>Output</h3><pre>${esc(output)}</pre>` : '<p class="muted">No output was saved for this task.</p>'; } catch (err) { html = `<p class="error">${esc(err.message)}</p>`; }
    if (openTask === id && $('dOutput')) $('dOutput').innerHTML = html;
  }
}
$('dClose').onclick = () => $('detail').close();
$('detail').onclose = () => { openTask = null; };

const kpiText = (k) => Object.entries(k).map(([key, v]) => `${KPIS[key][0]}: ${v}`).join(', ') || '-';
const reportRows = () => EMPLOYEES.map((e) => employeeReport(state.tasks, e.id, period));
function reports() {
  const s = summary(state.tasks, period); const rows = reportRows(); const [from, to] = range(period);
  document.querySelectorAll('[data-period]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.period === period));
  $('reportNote').textContent = period === 'all' ? 'All tasks in the ledger' : from === to ? from : `${from} to ${to}`;
  $('reportTally').innerHTML = tally([[s.completed, 'Completed'], [s.running + s.queued, 'Pending now'], [s.blocked, 'Blocked now'], [s.overdue, 'Overdue now'], [duration(s.averageSeconds), 'Average time']]);
  const days = dailyCompleted(state.tasks); const top = Math.max(1, ...days.map((d) => d.count));
  $('chartDays').innerHTML = `<div class="days">${days.map((d) => `<div class="day" title="${d.day}: ${d.count} completed">${d.count || ''}<i style="height:${(d.count / top) * 125}px"></i><span>${+d.day.slice(8)}</span></div>`).join('')}</div>`;
  $('capEmployees').textContent = `Tasks completed by employee, ${PERIOD[period]}`;
  const most = Math.max(1, ...rows.map((r) => r.completed));
  $('chartEmployees').innerHTML = rows.map((r) => `<div class="hbar" title="${esc(r.name)}: ${r.completed}"><span>${esc(r.name)}</span><i style="width:${(r.completed / most) * 100}%"></i><span>${r.completed}</span></div>`).join('');
  $('employeeTable').innerHTML = `<table><thead><tr><th>Employee</th><th class="n">Completed</th><th class="n">Pending</th><th class="n">Blocked</th><th class="n">Average time</th><th>KPIs</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${esc(r.name)}</td><td class="n">${r.completed}</td><td class="n">${r.pending}</td><td class="n">${r.blocked}</td><td class="n">${duration(r.averageSeconds)}</td><td>${esc(kpiText(r.kpis))}</td></tr>`).join('')}</tbody></table>`;
  const posts = Object.entries(postsByPlatform(completedIn(state.tasks, range(period))));
  $('kpis').innerHTML = tally([...Object.entries(s.kpis).filter(([k]) => k !== 'posts').map(([k, v]) => [v, KPIS[k][0]]), ...posts.map(([p, n]) => [n, `${p} post drafts`])]) || '<p class="muted">No results in this period.</p>';
  const p = state.pipeline;
  $('pipeNote').textContent = p.rows.length ? `Scored ${when(p.updated)} in ${p.taskId}. Names are shown as initials.` : '';
  $('pipeline').innerHTML = p.rows.length ? `<table><thead><tr><th>Candidate</th><th>Role</th><th class="n">Score</th><th>Stage</th><th>Missing skills</th><th>Source</th></tr></thead><tbody>${p.rows.map((c) => `<tr><td>${esc(c.candidate)}</td><td>${esc(c.role)}</td><td class="n">${c.score}</td><td>${esc(c.stage)}</td><td>${esc(c.missing)}</td><td>${esc(c.source)}</td></tr>`).join('')}</tbody></table>` : '<p class="empty">No candidates scored yet. Assign a scoring task to the Pipeline Manager.</p>';
}
document.querySelectorAll('[data-period]').forEach((b) => (b.onclick = () => { period = b.dataset.period; reports(); }));
$('pdf').onclick = () => window.print();
$('csv').onclick = () => {
  // A leading apostrophe stops spreadsheet programs from running text as a formula.
  const cell = (v) => { const s = String(v ?? ''); return `"${(/^[=+\-@]/.test(s) ? "'" + s : s).replace(/"/g, '""')}"`; };
  const lines = [['HR Agency report', PERIOD[period], today()], [], ['Employee', 'Completed', 'Pending', 'Blocked', 'Average time', 'KPIs'], ...reportRows().map((r) => [r.name, r.completed, r.pending, r.blocked, duration(r.averageSeconds), kpiText(r.kpis)]), [],
    ['Task ID', 'Assigned', 'Assigned by', 'Employee', 'Title', 'Priority', 'Deadline', 'Status', 'Completed', 'Result', 'Blocked reason'],
    ...state.tasks.filter((t) => isOpen(t) || t.status === 'Blocked' || completedIn([t], range(period)).length).map((t) => [t.id, t.timestamp, t.assignedBy, nameOf(t.agent), t.title, t.priority, t.deadline, t.status, t.completedAt, t.result, t.blockedReason])];
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + lines.map((l) => l.map(cell).join(',')).join('\r\n')], { type: 'text/csv' })); a.download = `hr-agency-${period}-${today()}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
$('email').onclick = async (e) => { const b = e.target; b.disabled = true; try { await api('report', {}); b.textContent = 'Email sent'; } catch (err) { alert(err.message); } finally { b.disabled = false; setTimeout(() => (b.textContent = 'Email report'), 4000); } };

const IDEAS = { pm: ['How many tasks are currently running?', 'What is the status of the sales team? How many leads were generated today? Give me the details.', 'How many posts were published today, and on which platforms?', 'Which tasks are blocked, and why?', 'Which employee completed the most tasks this week?', 'Assign a new task to the Content Writer: write 3 LinkedIn posts about our new service, due tomorrow.'], other: ['What are you working on?', 'What did you complete this week?', 'Are any of your tasks blocked?'] };
let drawn = '';
function chat() {
  $('chatMode').textContent = state.ai ? 'Answers by Claude, from the live ledger' : 'Answers from the live ledger';
  $('channels').innerHTML = EMPLOYEES.map((e) => `<button data-ch="${e.id}" aria-pressed="${e.id === channel}">${esc(e.name)}</button>`).join('');
  $('ideas').innerHTML = (channel === PM ? IDEAS.pm : IDEAS.other).map((q) => `<button type="button">${esc(q)}</button>`).join('');
  $('chatForm').message.placeholder = `Message the ${nameOf(channel)}`;
  const list = state.chat.filter((m) => m.channel === channel);
  const html = list.map((m) => `<div class="msg ${m.sender === 'Boss' ? 'boss' : ''}">${esc(m.message)}<small>${when(m.timestamp)}</small></div>`).join('') + (pending?.channel === channel ? `<div class="msg boss">${esc(pending.message)}</div><div class="msg">Checking the ledger</div>` : '') || `<p class="muted">No messages yet. Pick a question below or write your own.</p>`;
  if (html !== drawn) { $('messages').innerHTML = drawn = html; $('messages').scrollTop = 1e9; }
}
$('channels').onclick = (e) => { if (e.target.dataset.ch) { channel = e.target.dataset.ch; chat(); } };
$('ideas').onclick = (e) => { if (e.target.tagName === 'BUTTON') send(e.target.textContent); };
$('chatForm').onsubmit = (e) => { e.preventDefault(); const i = e.target.message; const m = i.value.trim(); if (m && !pending) { i.value = ''; send(m); } };
async function send(message) {
  if (pending) return;
  pending = { channel, message }; chat();
  try { const { reply, created } = await api('chat', pending); const t = new Date().toISOString(); state.chat.push({ timestamp: t, channel: pending.channel, sender: 'Boss', message }, { timestamp: t, channel: pending.channel, sender: 'x', message: reply }); state.tasks.push(...created); } catch (err) { $('banner').textContent = err.message; $('banner').hidden = false; $('chatForm').message.value = message; pending = null; chat(); return; }
  pending = null; chat(); refresh();
}
refresh();
