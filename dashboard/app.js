import { EMPLOYEES, STATUSES, PRIORITIES, KPIS, nameOf, summary, employeeReport, dailyCompleted, completedIn, range, postRows, waitingPosts, isOpen, isOverdue, duration, dayOf, today, addDays, newest } from './metrics.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const when = (t) => { const d = new Date(t); return t && !Number.isNaN(+d) ? d.toLocaleString('en-GB', { timeZone: 'Europe/Riga', dateStyle: 'medium', timeStyle: 'short' }) : '-'; };
const BADGE = { Completed: 'done', 'In Progress': 'run', Blocked: 'stop', Queued: '' };
const badge = (s) => `<span class="badge ${BADGE[s]}">${esc(s)}</span>`;
const PERIOD = { today: 'today', week: 'this week', all: 'all time' };
const PM = 'hr-chief-of-staff';

const EMPTY = { tasks: [], chat: [], pipeline: { rows: [] }, jobs: { rows: [] }, hiring: { candidates: [], roles: [] } };
let state = structuredClone(EMPTY);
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
$('logout').onclick = async () => { await api('logout', {}).catch(() => {}); state = structuredClone(EMPTY); showLogin(); };

let loading = false;
async function refresh() {
  clearTimeout(timer);
  if (loading) return;
  loading = true;
  try {
    const before = new Map(state.tasks.map((t) => [t.id, t.status]));
    state = await api('state');
    const news = state.tasks.filter((t) => before.has(t.id) && before.get(t.id) !== t.status && !isOpen(t));
    if (news.length) toast(news.map((t) => `${t.title}: ${t.status}`).join('\n'));
    $('login').hidden = true; $('app').hidden = false; $('banner').hidden = true;
    $('live').innerHTML = `${state.sheetUrl ? `<a href="${esc(state.sheetUrl)}" target="_blank" rel="noopener">Google Sheet</a>` : state.source === 'sheet' ? 'Google Sheet' : 'Local test file'}, updated ${new Date().toLocaleTimeString('en-GB')}`;
    render();
  } catch (err) { if (!$('app').hidden || $('login').hidden) { if ($('login').hidden) { $('app').hidden = false; } $('banner').textContent = `Could not load the ledger. ${err.message}`; $('banner').hidden = !$('login').hidden; } }
  loading = false;
  if (!$('app').hidden) timer = setTimeout(() => (document.hidden ? null : refresh()), state.tasks.some(isOpen) ? 4000 : 20000);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('app').hidden) refresh(); });

let toastTimer;
function toast(text) { $('toast').textContent = text; clearTimeout(toastTimer); toastTimer = setTimeout(() => ($('toast').textContent = ''), 6000); }

const PAGES = ['team', 'tasks', 'hiring', 'jobs', 'reports', 'chat'];
const page = () => (PAGES.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'team');
function render() {
  const p = page();
  document.querySelectorAll('nav a').forEach((a) => (a.hash === '#' + p ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  for (const x of PAGES) $('page-' + x).hidden = x !== p;
  ({ team, tasks, hiring, jobs, reports, chat })[p]();
}
window.onhashchange = render;
const tally = (rows) => rows.map(([v, k]) => `<div><b>${esc(v)}</b><span>${esc(k)}</span></div>`).join('');

function team() {
  const s = summary(state.tasks);
  $('tally').innerHTML = tally([[s.completed, 'Completed today'], [s.running, 'In progress'], [s.queued, 'Queued'], [s.blocked, 'Blocked'], [state.hiring.candidates.length, 'Candidates']]);
  const row = (t, kind, text) => `<button class="item" data-id="${esc(t.id)}"><span>${kind}</span><b>${esc(t.title)}</b><small>${esc(text)}</small></button>`;
  const todo = [
    ...state.tasks.filter((t) => t.status === 'Blocked').reverse().map((t) => row(t, badge('Blocked'), `${nameOf(t.agent)}. ${t.blockedReason}`)),
    ...state.tasks.filter((t) => t.status !== 'Blocked' && isOverdue(t)).map((t) => row(t, '<span class="badge stop">Overdue</span>', `${nameOf(t.agent)}. Due ${t.deadline}`)),
    ...waitingPosts(state.tasks).reverse().map((p) => row(p, '<span class="badge">To publish</span>', `${p.drafts} ${p.platform} draft${p.drafts > 1 ? 's' : ''}. Post them, then add the links.`)),
  ];
  $('attention').innerHTML = todo.slice(0, 6).join('') + (todo.length > 6 ? `<p class="empty">and ${todo.length - 6} more on the Tasks page</p>` : '') || '<p class="empty">Nothing is waiting for you.</p>';
  const events = state.tasks.flatMap((t) => [[t.timestamp, t, 'was given'], [t.status === 'In Progress' && t.startedAt, t, 'started'], [t.completedAt, t, 'finished']]).filter((e) => e[0]).sort((a, b) => newest(a[0], b[0]));
  $('activity').innerHTML = events.slice(0, 8).map(([at, t, did]) => `<button class="item" data-id="${esc(t.id)}"><small>${when(at)}</small><span>${esc(nameOf(t.agent))} ${did} <b>${esc(t.title)}</b></span></button>`).join('') || '<p class="empty">No activity yet.</p>';
  $('cards').innerHTML = EMPLOYEES.map((e) => {
    const r = employeeReport(state.tasks, e.id);
    const now = r.current ? `Working on: ${r.current.title}` : r.next ? `Next: ${r.next.title}` : r.last ? `Last: ${r.last.title}` : 'No tasks yet';
    return `<article class="panel card ${e.id === PM ? 'pm' : ''}"><div class="row"><h3>${esc(e.name)}</h3><span class="badge ${r.active ? 'run' : ''}">${r.active ? 'Active' : 'Idle'}</span></div>
      <p class="muted">${esc(e.role)}</p><p>${esc(now)}</p>
      <div class="foot"><span>${r.outputsToday} done today${r.blocked ? `, <span class="late">${r.blocked} blocked</span>` : ''}</span><span class="actions"><button data-chat="${e.id}">Chat</button><button data-run="${e.id}" title="${esc(TASK_IDEAS[e.id][0])}" ${r.active || r.next ? 'disabled' : ''}>${r.active || r.next ? 'Working' : 'Run'}</button></span></div></article>`;
  }).join('');
}
for (const x of ['attention', 'activity']) $(x).onclick = (e) => { const id = e.target.closest('.item')?.dataset.id; if (id) detail(id); };
$('cards').onclick = async (e) => {
  const run = e.target.dataset.run;
  if (run) {
    e.target.disabled = true;
    try { const { task } = await api('tasks', { agent: run, title: TASK_IDEAS[run][0], description: '', priority: 'Medium', deadline: today() }); state.tasks.push(task); toast(`${nameOf(run)} started: ${task.title}`); if (run === 'talent-sourcer') location.hash = 'jobs'; await refresh(); } catch (err) { toast(err.message); e.target.disabled = false; }
    return;
  }
  const id = e.target.dataset.chat; if (id) { channel = id; location.hash = 'chat'; } };

const option = (v, label = v) => `<option value="${esc(v)}">${esc(label)}</option>`;
$('taskAgent').innerHTML = EMPLOYEES.map((e) => option(e.id, e.name)).join('');
$('fAgent').innerHTML = option('', 'All') + $('taskAgent').innerHTML;
$('fStatus').innerHTML = option('', 'All') + STATUSES.map((s) => option(s)).join('');
$('fPriority').innerHTML = option('', 'All') + PRIORITIES.map((s) => option(s)).join('');
const resetDeadline = () => { const d = $('taskForm').deadline; d.min = today(); d.value = addDays(today(), 1); };
resetDeadline();
const TASK_IDEAS = {
  'hr-chief-of-staff': ['Prepare a status report', 'Prepare an onboarding plan for the new hire'], 'talent-sourcer': ['Find recruiter jobs in Latvia, Europe and remote', 'Make a sourcing plan for the open roles'], 'resume-parser': ['Parse all resumes'],
  'jd-outreach-writer': ['Write 3 LinkedIn posts about our new service', 'Write the job descriptions', 'Draft outreach to good candidates'], 'pipeline-manager': ['Score all candidates'],
  'onboarding-coordinator': ['Make a 30/60/90 day onboarding plan'], 'hr-analyst': ['Report the hiring numbers and bottlenecks'], 'compliance-auditor': ['Check candidate data and job ads for problems'],
};
function ideas() { const id = $('taskAgent').value; $('ideaHint').textContent = `The ${nameOf(id)} can do, for example:`; $('taskIdeas').innerHTML = TASK_IDEAS[id].map((x) => `<button type="button">${esc(x)}</button>`).join(''); }
$('taskAgent').onchange = ideas; ideas();
$('taskIdeas').onclick = (e) => { if (e.target.tagName === 'BUTTON') $('taskForm').elements.title.value = e.target.textContent; };
const FILTERS = ['fAgent', 'fStatus', 'fPriority', 'fFrom', 'fTo'];
$('fText').oninput = tasks;
FILTERS.forEach((f) => ($(f).onchange = tasks));
$('fClear').onclick = () => { ['fText', ...FILTERS].forEach((f) => ($(f).value = '')); tasks(); };

function tasks() {
  const [a, s, p, from, to] = FILTERS.map((f) => $(f).value);
  const words = $('fText').value.trim().toLowerCase();
  const shown = state.tasks.filter((t) => (!words || `${t.id} ${t.title} ${t.description} ${t.result}`.toLowerCase().includes(words)) && (!a || t.agent === a) && (!s || t.status === s) && (!p || t.priority === p) && (!from || dayOf(t.timestamp) >= from) && (!to || dayOf(t.timestamp) <= to)).reverse();
  $('board').innerHTML = STATUSES.filter((x) => !s || x === s).map((st) => {
    const list = shown.filter((t) => t.status === st);
    return `<div class="col"><h3>${badge(st)}<span>${list.length}</span></h3>${list.slice(0, 60).map((t) => `<button class="task" data-id="${esc(t.id)}"><b>${esc(t.title)}</b><small>${esc(nameOf(t.agent))}</small><small>${esc(t.id)}, ${esc(t.priority)}${t.deadline ? `, <span class="${isOverdue(t) ? 'late' : ''}">due ${esc(t.deadline)}${isOverdue(t) ? ' (overdue)' : ''}</span>` : ''}</small>${t.status === 'Blocked' ? `<small>${esc(t.blockedReason)}</small>` : ''}</button>`).join('') || '<p class="empty">None</p>'}${list.length > 60 ? `<p class="empty">${list.length - 60} older. Use the filters.</p>` : ''}</div>`;
  }).join('');
}
$('taskForm').onsubmit = async (e) => {
  e.preventDefault(); const f = e.target; const b = f.querySelector('button'); b.disabled = true; $('taskError').textContent = '';
  try { const { task } = await api('tasks', Object.fromEntries(new FormData(f))); f.reset(); resetDeadline(); ideas(); state.tasks.push(task); toast(`${task.id} assigned to the ${nameOf(task.agent)}`); tasks(); await refresh(); } catch (err) { $('taskError').textContent = err.message; } finally { b.disabled = false; }
};
$('board').onclick = (e) => { const id = e.target.closest('.task')?.dataset.id; if (id) detail(id); };

const linked = (text) => esc(text).replace(/https?:\/\/[^\s&<]+(?:&amp;[^\s&<]+)*/g, (u) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`);
async function detail(id) {
  const t = state.tasks.find((x) => x.id === id); if (!t) return;
  const post = postRows([t])[0];
  openTask = id;
  const row = (k, v) => (v ? `<dt>${k}</dt><dd>${v}</dd>` : '');
  $('dTitle').textContent = `${t.id}: ${t.title}`;
  $('dBody').innerHTML = `<dl>${row('Status', badge(t.status))}${row('Employee', esc(nameOf(t.agent)))}${row('Assigned by', esc(t.assignedBy))}${row('Priority', esc(t.priority))}${row('Deadline', esc(t.deadline))}${row('Description', esc(t.description))}${row('Assigned', when(t.timestamp))}${row('Started', t.startedAt && when(t.startedAt))}${row('Completed', t.completedAt && when(t.completedAt))}${row('Result', linked(t.result))}${row('Why blocked', esc(t.blockedReason))}</dl>
    ${t.status === 'Blocked' ? '<form class="retry"><label>Note for the employee<textarea name="note" rows="2" maxlength="1000"></textarea></label><button class="primary">Retry task</button><p class="error"></p></form>' : ''}
    ${post ? `<form class="publish"><label>${post.published ? 'Published links. Change them here.' : 'Posted these online? Paste the link of each post, one per line.'}<textarea name="links" rows="${Math.min(post.drafts, 3) + 1}" required placeholder="https://www.linkedin.com/posts/...">${esc(post.links.join('\n'))}</textarea></label><button class="primary">${post.published ? 'Save links' : 'Mark as published'}</button><p class="error"></p></form>` : ''}<div id="dOutput">${t.status === 'Completed' ? '<p class="muted">Loading output</p>' : ''}</div>`;
  if (!$('detail').open) $('detail').showModal();
  const form = $('dBody').querySelector('.retry');
  if (form) form.onsubmit = async (e) => { e.preventDefault(); form.querySelector('button').disabled = true; try { await api('tasks', { action: 'retry', id, note: form.note.value }); $('detail').close(); refresh(); } catch (err) { form.querySelector('.error').textContent = err.message; form.querySelector('button').disabled = false; } };
  const pub = $('dBody').querySelector('.publish');
  if (pub) pub.onsubmit = async (e) => { e.preventDefault(); const b = pub.querySelector('button'); b.disabled = true; try { await api('tasks', { action: 'publish', id, links: pub.links.value }); $('detail').close(); toast('Saved as published'); refresh(); } catch (err) { pub.querySelector('.error').textContent = err.message; b.disabled = false; } };
  if (t.status === 'Completed') {
    let html; try { const { output } = await api('tasks?id=' + encodeURIComponent(id)); html = output ? `<div class="dhead"><h3>Output</h3><button id="copy">Copy</button></div><pre>${esc(output)}</pre>` : '<p class="muted">No output was saved for this task.</p>'; } catch (err) { html = `<p class="error">${esc(err.message)}</p>`; }
    if (openTask === id && $('dOutput')) { $('dOutput').innerHTML = html; if ($('copy')) $('copy').onclick = async (e) => { try { await navigator.clipboard.writeText($('dOutput').querySelector('pre').textContent); e.target.textContent = 'Copied'; } catch { e.target.textContent = 'Could not copy'; } }; }
  }
}
$('dClose').onclick = () => $('detail').close();
$('detail').onclose = () => { openTask = null; };

// ---------- Hiring ----------
const STAGES = ['Shortlisted', 'Screening', 'Talent pool', 'Not scored yet'];
const STAGE_BADGE = { Shortlisted: 'done', Screening: 'run' };
function fill(select, all, options) { const old = select.value; select.innerHTML = option('', all) + options.map(([v, l]) => option(v, l)).join(''); select.value = options.some(([v]) => v === old) ? old : ''; }
function hiring() {
  const { roles, candidates } = state.hiring;
  const score = new Map(state.pipeline.rows.map((r) => [r.id, r]));
  const people = candidates.map((c) => { const s = score.get(c.id); return { ...c, role: s?.role || '', score: s?.score, stage: s?.stage || 'Not scored yet', missing: s?.missing || '-' }; }).sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
  $('roles').innerHTML = roles.map((r) => { const fit = people.filter((p) => p.role === r.id && p.stage === 'Shortlisted').length; return `<article class="panel card"><div class="row"><h3>${esc(r.title)}</h3><span class="muted">${esc(r.id)}</span></div><p class="muted">${esc(r.location)}, ${r.years}+ years${r.sample ? ', sample' : ''}</p><p>${esc(r.skills.join(', '))}</p><div class="foot"><span>${fit} shortlisted for ${r.openings} opening${r.openings > 1 ? 's' : ''}</span><button data-remove="${esc(r.id)}" data-name="${esc(r.title)}">Remove</button></div></article>`; }).join('');
  fill($('hRole'), 'All', roles.map((r) => [r.id, r.title])); fill($('hStage'), 'All', STAGES.map((s) => [s, s]));
  const shown = people.filter((p) => (!$('hRole').value || p.role === $('hRole').value) && (!$('hStage').value || p.stage === $('hStage').value));
  $('people').innerHTML = shown.length ? `<table><thead><tr><th>Candidate</th><th>Company</th><th>Source</th><th>Best role</th><th class="n">Score</th><th>Stage</th><th>Missing skills</th><th></th></tr></thead><tbody>${shown.map((p) => `<tr><td>${esc(p.name)}<br><small class="muted">${esc(p.id)}${p.sample ? ', sample' : `, added ${esc(dayOf(p.addedAt))}`}</small></td><td>${esc(p.company)}</td><td>${esc(p.source)}</td><td>${esc(roles.find((r) => r.id === p.role)?.title || p.role || '-')}</td><td class="n">${p.score ?? '-'}</td><td><span class="badge ${STAGE_BADGE[p.stage] || ''}">${esc(p.stage)}</span></td><td>${esc(p.missing)}</td><td><button data-remove="${esc(p.id)}" data-name="${esc(p.name)}">Remove</button></td></tr>`).join('')}</tbody></table>` : '<p class="empty">No candidates match these filters.</p>';
}
for (const f of ['hRole', 'hStage']) $(f).onchange = hiring;
$('page-hiring').onclick = async (e) => {
  const d = e.target.dataset;
  if (d.open) { $('skillChips').innerHTML = [...new Set(state.hiring.roles.flatMap((r) => [...r.skills, ...r.nice]))].map((s) => `<button type="button">${esc(s)}</button>`).join(''); $(d.open).showModal(); }
  if (d.remove && confirm(`Remove ${d.name} (${d.remove})?`)) { e.target.disabled = true; try { await api('hiring', { action: 'remove', id: d.remove }); toast(`${d.name} removed`); await refresh(); } catch (err) { toast(err.message); e.target.disabled = false; } }
};
$('skillChips').onclick = (e) => { if (e.target.tagName !== 'BUTTON') return; const i = document.querySelector('#addCandidate [name=skills]'); const list = i.value.split(',').map((s) => s.trim()).filter(Boolean); if (!list.includes(e.target.textContent)) i.value = [...list, e.target.textContent].join(', '); };
document.querySelectorAll('[data-close]').forEach((b) => (b.onclick = () => b.closest('dialog').close()));
document.querySelectorAll('[data-hiring]').forEach((f) => (f.onsubmit = async (e) => {
  e.preventDefault(); const b = f.querySelector('.primary'); b.disabled = true; f.querySelector('.error').textContent = '';
  try { const { task } = await api('hiring', { action: f.dataset.hiring, ...Object.fromEntries(new FormData(f)) }); f.reset(); f.closest('dialog').close(); state.tasks.push(task); toast(`Added. The ${nameOf(task.agent)} is working on it.`); await refresh(); } catch (err) { f.querySelector('.error').textContent = err.message; } finally { b.disabled = false; }
}));

// ---------- Jobs ----------
function jobs() {
  const j = state.jobs; const busy = state.tasks.find((t) => t.agent === 'talent-sourcer' && isOpen(t) && /jobs/i.test(t.title));
  $('jobNote').textContent = busy ? `The Talent Sourcer is researching now: ${busy.title}. This takes a few seconds.` : j.taskId ? `${j.result} Searched ${when(j.updated)}, ${j.taskId}.` : '';
  fill($('jArea'), 'All places', ['Latvia', 'Europe', 'Remote'].map((a) => [a, `${a} (${j.rows.filter((r) => r.area === a).length})`]));
  const shown = j.rows.filter((r) => !$('jArea').value || r.area === $('jArea').value);
  $('jobList').innerHTML = shown.length ? `<table><thead><tr><th>Job</th><th>Company</th><th>Place</th><th>Salary</th><th>Posted</th><th>Source</th><th aria-label="Hire"></th></tr></thead><tbody>${shown.map((r, i) => `<tr><td>${/^https:/.test(r.url) ? `<a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.title)}</a>` : esc(r.title)}</td><td>${esc(r.company)}</td><td>${esc(r.place)}</td><td>${esc(r.salary || '-')}</td><td class="nowrap">${esc(r.posted)}</td><td>${esc(r.source)}</td><td><button type="button" data-hire="${i}" aria-label="Hire for this: ${esc(r.title)}">Hire for this</button></td></tr>`).join('')}</tbody></table>` : `<p class="empty">${j.taskId ? 'No jobs here. Choose another place.' : 'No search yet. Type a job and press Run agent. Leave it empty to see the newest jobs.'}</p>`;
}
$('jArea').onchange = jobs;
// A real job becomes an open role. The Boss checks the details, because the job sites do not list the skills.
$('jobList').onclick = (e) => {
  const i = e.target.dataset.hire; if (i === undefined) return;
  const r = state.jobs.rows.filter((x) => !$('jArea').value || x.area === $('jArea').value)[i];
  const f = document.querySelector('[data-hiring="role"]'); f.reset(); f.querySelector('.error').textContent = '';
  f.elements.title.value = r.title.slice(0, 80); f.elements.location.value = r.place.slice(0, 80);
  $('roleFrom').innerHTML = `From ${/^https:/.test(r.url) ? `<a href="${esc(r.url)}" target="_blank" rel="noopener">the job at ${esc(r.company)}</a>` : esc(r.company)}. Open it to see the years and skills, then fill them in.`;
  $('roleFrom').hidden = false; $('addRole').showModal();
};
$('addRole').addEventListener('close', () => { $('roleFrom').hidden = true; });
$('jobForm').onsubmit = async (e) => {
  e.preventDefault(); const f = e.target; const b = f.querySelector('button'); $('jobError').textContent = '';
  const areas = new FormData(f).getAll('area'); if (!areas.length) { $('jobError').textContent = 'Choose at least one place'; return; }
  b.disabled = true;
  try {
    const { task } = await api('tasks', { agent: 'talent-sourcer', title: `Find ${f.keyword.value.trim()} jobs in ${areas.join(', ')}`.replace(/\s+/g, ' '), description: '', priority: 'Medium', deadline: today() });
    state.tasks.push(task); jobs();
    for (let i = 0; i < 15; i++) { await new Promise((r) => setTimeout(r, 2000)); await refresh(); const t = state.tasks.find((x) => x.id === task.id); if (t && !isOpen(t)) { if (t.status === 'Blocked') $('jobError').textContent = t.blockedReason; break; } }
  } catch (err) { $('jobError').textContent = err.message; } finally { b.disabled = false; }
};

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
  const posts = postRows(state.tasks).filter((x) => completedIn([{ ...x, status: 'Completed', completedAt: x.written }], range(period)).length || (x.published && completedIn([{ ...x, status: 'Completed', completedAt: x.publishedAt }], range(period)).length)).reverse();
  $('posts').innerHTML = posts.length ? `<table><thead><tr><th>Platform</th><th>Title</th><th class="n">Drafts</th><th>Written</th><th>Published</th><th>Links</th></tr></thead><tbody>${posts.map((x) => `<tr><td>${esc(x.platform)}</td><td>${esc(x.title)}<br><small class="muted">${esc(x.id)}</small></td><td class="n">${x.drafts}</td><td>${when(x.written)}</td><td>${x.published ? `${x.published}, ${when(x.publishedAt)}` : 'Not yet'}</td><td>${x.links.map(linked).join('<br>') || '-'}</td></tr>`).join('')}</tbody></table>` : '<p class="empty">No posts in this period.</p>';
  $('kpis').innerHTML = tally([...Object.entries(s.kpis).map(([k, v]) => [v, KPIS[k][0]]), ...(s.published ? [[s.published, 'Posts published']] : [])]) || '<p class="muted">No results in this period.</p>';
  const p = state.pipeline;
  $('pipeNote').textContent = p.rows.length ? `Scored ${when(p.updated)} in ${p.taskId}. Names are shown as initials.` : '';
  $('pipeline').innerHTML = p.rows.length ? `<table><thead><tr><th>Candidate</th><th>Company</th><th>Role</th><th class="n">Score</th><th>Stage</th><th>Missing skills</th><th>Source</th></tr></thead><tbody>${p.rows.map((c) => `<tr><td>${esc(c.candidate)}</td><td>${esc(c.company)}</td><td>${esc(c.role)}</td><td class="n">${c.score}</td><td>${esc(c.stage)}</td><td>${esc(c.missing)}</td><td>${esc(c.source)}</td></tr>`).join('')}</tbody></table>` : '<p class="empty">No candidates scored yet. Assign a scoring task to the Pipeline Manager.</p>';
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

const IDEAS = { sourcer: ['Find recruiter jobs in Latvia, Europe and remote', 'Find nurse jobs in Latvia', 'What did you complete this week?'], pm: ['How many tasks are currently running?', 'What is the status of the sales team? How many leads were generated today? Give me the details.', 'How many posts were published today, and on which platforms?', 'Which tasks are blocked, and why?', 'Which employee completed the most tasks this week?', 'Assign a new task to the Content Writer: write 3 LinkedIn posts about our new service, due tomorrow.', 'Find HR jobs in Latvia, Europe and remote'], other: ['What are you working on?', 'What did you complete this week?', 'Are any of your tasks blocked?'] };
let drawn = '';
function chat() {
  $('chatMode').textContent = state.ai ? 'Answers by Claude, from the live ledger' : 'Answers from the live ledger';
  $('channels').innerHTML = EMPLOYEES.map((e) => `<button data-ch="${e.id}" aria-pressed="${e.id === channel}">${esc(e.name)}</button>`).join('');
  $('ideas').innerHTML = (channel === PM ? IDEAS.pm : channel === 'talent-sourcer' ? IDEAS.sourcer : IDEAS.other).map((q) => `<button type="button">${esc(q)}</button>`).join('');
  $('chatForm').message.placeholder = `Message the ${nameOf(channel)}`;
  const list = state.chat.filter((m) => m.channel === channel);
  const html = list.map((m) => `<div class="msg ${m.sender === 'Boss' ? 'boss' : ''}">${linked(m.message)}<small>${when(m.timestamp)}</small></div>`).join('') + (pending?.channel === channel ? `<div class="msg boss">${esc(pending.message)}</div><div class="msg">Checking the ledger</div>` : '') || `<p class="muted">No messages yet. Pick a question below or write your own.</p>`;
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
