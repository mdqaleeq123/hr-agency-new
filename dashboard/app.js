// The Boss Command Center in the browser: login, loading the live data, and what every button does.
// pages.js draws the pages. metrics.js calculates every number.
import { titleHtml } from './doc.js';
import { EMPLOYEES, nameOf, giverOf, isOpen, employeeReport, completedIn, range, duration, today, addDays, plural } from './metrics.js';
import { $, S, PM, EMPTY, CAN, FILTERS, option, put, clock, needs, setupTasks, taskHtml, personHtml, reportRows, kpiText, periodText, team, tasks, hiring, jobs, reports, chat } from './pages.js';
import { teamMap, enter, count, glide, startMotion, reveal, confetti, welcome, prepareHello } from './motion.js';

const PAGES = { team, tasks, hiring, jobs, reports, chat }; const TITLES = { team: 'Overview', tasks: 'Tasks', hiring: 'Hiring', jobs: 'Jobs', reports: 'Reports', chat: 'Chat' };
let timer; let turn = 0; let ready = false; let misses = 0; let hurry = 0; let shown = ''; // turn: only the newest request may change the page

async function api(path, body) {
  let res;
  try { res = await fetch('/api/' + path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}); } catch { throw new Error('No connection to the website. Check your internet.'); }
  const data = await res.json().catch(() => ({ error: `Server error (${res.status})` }));
  if (res.status === 401 && path !== 'login') showLogin(ready ? 'Your login ended. Please sign in again.' : '');
  if (!res.ok) throw new Error(data.error || 'Something went wrong');
  return data;
}

// ---------- Login ----------
function showLogin(text = '') {
  turn++; clearTimeout(timer); ready = false; shown = ''; document.querySelectorAll('dialog[open]').forEach((d) => d.close());
  $('app').hidden = true; $('loading').hidden = true; $('login').hidden = false; $('loginError').textContent = text; document.title = "HR Agency | Abdul's Command Center"; $('loginForm').username.focus(); prepareHello();
}
$('loginForm').onsubmit = async (e) => {
  e.preventDefault(); const f = e.target; const b = f.querySelector('button'); b.disabled = true; b.textContent = 'Signing in'; $('loginError').textContent = '';
  try { await api('login', { username: f.username.value, password: f.password.value }); f.reset(); f.password.type = 'password'; const greeting = welcome(); await refresh(); await greeting; if (ready) enter($('page-' + page())); if (ready && location.hash.includes('?')) route(false); else if (ready) $('main').querySelector('section:not([hidden]) h1')?.focus(); } catch (err) { $('loginError').textContent = err.message; } finally { b.disabled = false; b.textContent = 'Sign in'; }
};
$('showPassword').onchange = (e) => { $('loginForm').password.type = e.target.checked ? 'text' : 'password'; };

// ---------- Loading ----------
async function refresh() {
  clearTimeout(timer); const mine = ++turn;
  try {
    const data = await api('state'); if (mine !== turn) return; // signed out, or something newer was asked in the meantime
    const before = new Map(S.tasks.map((t) => [t.id, t.status]));
    Object.assign(S, EMPTY, data, { hiring: { ...EMPTY.hiring, ...data.hiring } });
    const news = S.tasks.filter((t) => before.has(t.id) && before.get(t.id) !== t.status && !isOpen(t));
    misses = 0; ready = true; $('loading').hidden = true; $('login').hidden = true; $('app').hidden = false; $('banner').hidden = true;
    render();
    const open = $('detail').open && S.tasks.find((t) => t.id === $('detail').dataset.id);
    if (open && before.get(open.id) !== open.status) openTask(open.id);
    if (news.some((t) => t.status === 'Completed')) confetti();
    if (news.length && !(news.length === 1 && open === news[0])) toast(news.slice(0, 3).map((t) => `${t.title}: ${t.status.toLowerCase()}`).join('\n') + (news.length > 3 ? `\nand ${news.length - 3} more` : ''), news.length === 1 && ['task', news[0].id, 'Open']);
  } catch (err) {
    if (mine !== turn) return;
    misses++;
    if ($('login').hidden) { $('loading').hidden = true; $('app').hidden = false; if (!ready || misses > 1) { $('banner').textContent = `Could not load the ledger. ${err.message} Trying again.`; $('banner').hidden = false; } live(false); } else if (!$('loginError').textContent) $('loginError').textContent = err.message;
  }
  // Fast while employees work, slow when nothing happens, and not at all while the tab is in the background.
  if (!$('app').hidden) timer = setTimeout(() => (document.hidden ? null : refresh()), S.tasks.some(isOpen) ? (Date.now() < hurry ? 1500 : 4000) : 20000);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('app').hidden) refresh(); });
function live(on) {
  $('live').classList.toggle('off', !on); $('office').classList.toggle('off', !on); $('onAir').textContent = on ? 'LIVE' : 'NOT CONNECTED';
  put('live', on ? `${S.sheetUrl ? `<a href="${encodeURI(S.sheetUrl)}" target="_blank" rel="noopener">Google Sheet</a>` : S.source === 'sheet' ? 'Google Sheet' : 'Local test file'}, live ${clock()}` : 'Not connected, trying again');
}

// ---------- Pages ----------
const page = () => { const [name] = location.hash.slice(1).split('?'); return PAGES[name] ? name : 'team'; };
function render() {
  if (!ready) return;
  const p = page();
  for (const a of document.querySelectorAll('nav a')) if (a.hash === '#' + p) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  for (const x of Object.keys(PAGES)) $('page-' + x).hidden = x !== p;
  document.title = `${TITLES[p]} | HR Agency`;
  const n = needs().length; $('needCount').hidden = !n; put('needCount', `${n}<span class="sr"> waiting for you</span>`);
  live(true); PAGES[p](); glide();
  if (shown !== p) { shown = p; enter($('page-' + p)); count($('page-' + p)); }
}
/** A link such as #tasks?status=Blocked sets the filters. #tasks?id=TASK-0001 opens that task. */
function route(moved = true) {
  const q = new URLSearchParams(location.hash.split('?')[1] || '');
  if (page() === 'tasks' && [...q.keys()].length) { for (const [k, id] of Object.entries(FILTERS)) $(id).value = q.get(k) || ''; if ([...q.keys()].some((k) => FILTERS[k])) $('filterBox').open = true; }
  render(); scrollTo(0, 0);
  if (moved && ready) $('page-' + page()).querySelector('h1')?.focus({ preventScroll: true });
  if (ready && q.get('id')) openTask(q.get('id'));
}
window.onhashchange = () => { document.querySelectorAll('dialog[open]').forEach((d) => d.close()); route(); }; // the Back button also closes an open window
const go = (hash) => { if (location.hash === '#' + hash) route(); else location.hash = hash; };

// ---------- Messages ----------
let toastTimer;
function toast(text, act) {
  const box = $('toast'); box.textContent = text;
  if (act) { const b = document.createElement('button'); b.type = 'button'; b.dataset.do = act[0]; b.dataset.id = act[1]; b.textContent = act[2]; box.append(b); }
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { box.textContent = ''; }, act ? 9000 : 6000);
}
function tip(e) {
  const el = e.target.closest?.('[data-tip]'); const box = $('tip'); box.hidden = !el; if (!el) return;
  const [value, ...rest] = el.dataset.tip.split('|'); box.firstElementChild.textContent = value; box.lastElementChild.textContent = rest.join('|');
  const r = (el.querySelector('i') || el).getBoundingClientRect(); const left = Math.min(Math.max(8, r.left + r.width / 2 - box.offsetWidth / 2), innerWidth - box.offsetWidth - 8);
  box.style.transform = `translate(${left}px, ${Math.max(8, r.top - box.offsetHeight - 8)}px)`;
}
for (const type of ['pointerover', 'focusin']) document.addEventListener(type, tip);
addEventListener('scroll', () => { $('tip').hidden = true; }, { passive: true, capture: true });

// ---------- Tasks ----------
/** Gives an employee a task and shows it at once. */
async function start(job) {
  const { task } = await api('tasks', { description: '', priority: 'Medium', deadline: today(), ...job });
  S.tasks.push(task); hurry = Date.now() + 40000; render(); refresh(); return task;
}
const outputs = new Map();
async function openTask(id) {
  const t = S.tasks.find((x) => x.id === id); if (!t) return toast(`${id} is not in the ledger`);
  const box = $('detail'); box.dataset.id = id; $('person').close();
  $('dMeta').textContent = t.id; $('dTitle').innerHTML = titleHtml(t.title); const draw = () => put('dBody', taskHtml(t, outputs.get(`${id} ${t.completedAt}`)));
  draw(); if (!box.open) { box.showModal(); box.scrollTop = 0; }
  if (t.status !== 'Completed' || outputs.has(`${id} ${t.completedAt}`)) return;
  try { outputs.set(`${id} ${t.completedAt}`, (await api('tasks?id=' + encodeURIComponent(id))).output); } catch (err) { toast(err.message); if (box.open && box.dataset.id === id) put('dBody', taskHtml(t, null)); return; }
  if (box.open && box.dataset.id === id) draw();
}
function openPerson(id) { $('person').dataset.id = id; put('pBody', personHtml(id)); const r = employeeReport(S.tasks, id); $('pTitle').textContent = r.name; $('pRole').textContent = r.active ? `Active, working on: ${r.current.title}` : 'Idle'; if (!$('person').open) $('person').showModal(); }
function ideas() { const id = $('taskAgent').value; $('ideaHint').textContent = `The ${nameOf(id)} can do, for example:`; put('taskIdeas', CAN[id].map((x) => `<button type="button" data-do="idea">${x}</button>`).join('')); }
const resetDeadline = () => { const d = $('taskForm').deadline; d.min = today(); d.value = addDays(today(), 1); };

const csvCell = (v) => { const s = String(v ?? ''); return `"${(/^[=+\-@\t\r]/.test(s) ? "'" + s : s).replace(/"/g, '""')}"`; }; // the apostrophe stops a spreadsheet from running text as a formula
function download(name, type, text) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }

// ---------- What every button does: data-do on the button names the action ----------
const actions = {
  skip: () => $('main').querySelector('section:not([hidden]) h1').focus(),
  close: (d, el) => el.closest('dialog').close(),
  goto: (d) => go(d.id),
  theme: (d, el) => { const dark = matchMedia('(prefers-color-scheme: dark)').matches; const now = document.documentElement.style.colorScheme || (dark ? 'dark' : 'light'); reveal(el, () => theme(now === 'dark' ? 'light' : 'dark')); },
  logout: async () => { await api('logout', {}); location.reload(); }, // a fresh page, so nothing of the agency stays in the browser
  task: (d) => openTask(d.id),
  person: (d) => openPerson(d.id),
  chat: (d) => { S.channel = d.id; $('person').close(); go('chat'); },
  new: (d) => { $('person').close(); const f = $('taskForm'); f.reset(); resetDeadline(); $('taskError').textContent = ''; if (d.id) $('taskAgent').value = d.id; ideas(); if (d.title) f.elements.title.value = d.title; $('newTask').showModal(); if (d.id) f.elements.title.focus(); },
  idea: (d, el) => { const i = $('taskForm').elements.title; i.value = el.textContent; i.focus(); },
  run: async (d) => { const t = await start({ agent: d.id, title: CAN[d.id][0] }); toast(`${nameOf(d.id)} started: ${t.title}`, ['task', t.id, 'Watch']); if (d.id === 'talent-sourcer') go('jobs'); },
  full: () => (document.fullscreenElement ? document.exitFullscreen() : $('office').requestFullscreen()),
  /** Real work for the whole team, one after the other, so the Google Sheet can follow. The Project Manager reports at the end. */
  runteam: async () => {
    const free = EMPLOYEES.map((e) => e.id).filter((id) => !S.tasks.some((t) => t.agent === id && isOpen(t))).sort((a, b) => (a === PM) - (b === PM));
    if (!free.length) return toast('Everyone is busy now');
    if (!confirm(`Give a real task to ${plural(free.length, 'free employee')} now? This adds ${plural(free.length, 'task')} to the Google Sheet.`)) return;
    for (const id of free) await start({ agent: id, title: CAN[id][0] });
  },
  /** Opens the newest document with this title, or has it written now. */
  doc: async (d) => openTask((S.tasks.filter((t) => t.agent === d.agent && t.title === d.title && t.status !== 'Blocked').at(-1) || await start({ agent: d.agent, title: d.title })).id),
  view: (d) => { S.view = d.id; S.more = 24; tasks(); enter($('board')); },
  more: () => { S.more += 24; tasks(); },
  allneeds: () => { const n = S.needs; S.needs = Infinity; team(); $('attention').children[n]?.focus(); },
  clear: () => { for (const id of Object.values(FILTERS)) $(id).value = ''; if (location.hash !== '#tasks') history.replaceState(null, '', '#tasks'); tasks(); },
  copy: async (d, el) => { try { await navigator.clipboard.writeText(outputs.get([...outputs.keys()].find((k) => k.startsWith($('detail').dataset.id + ' ')))); el.textContent = 'Copied'; } catch { el.textContent = 'Could not copy'; } setTimeout(() => { el.textContent = 'Copy'; }, 2500); },
  word: (d) => download(`${d.id}.doc`, 'application/msword', `<html><head><meta charset="utf-8"><title>${d.id}</title><style>body{font:11pt Calibri,Arial}table{border-collapse:collapse}td,th{border:1px solid #999;padding:4px 7px;text-align:left}</style></head><body>${$('dBody').querySelector('.paper').innerHTML.replace(/<button[^>]*>(.*?)<\/button>/g, '$1')}</body></html>`),
  print: () => window.print(),
  add: (d) => { if (d.id === 'addCandidate') { const skills = [...new Set(S.hiring.roles.flatMap((r) => [...r.skills, ...r.nice]))]; $('skillBox').hidden = !skills.length; put('skillChips', skills.map((s) => `<button type="button" data-do="skill">${option(s).replace(/<[^>]+>/g, '')}</button>`).join('')); } $(d.id).showModal(); },
  skill: (d, el) => { const i = $('addCandidate').querySelector('[name=skills]'); const list = i.value.split(',').map((s) => s.trim()).filter(Boolean); if (!list.includes(el.textContent)) i.value = [...list, el.textContent].join(', '); },
  hire: (d) => {
    if (!S.hiring.roles.length) return toast('Add an open role first');
    const c = S.hiring.candidates.find((x) => x.id === d.id); const f = $('addHire').querySelector('form'); f.reset(); f.querySelector('.error').textContent = '';
    $('ahTitle').textContent = `Hire ${c.name}`; f.elements.id.value = c.id; f.elements.role.innerHTML = S.hiring.roles.map((r) => option(r.id, r.title)).join(''); f.elements.role.value = S.pipeline.rows.find((r) => r.id === c.id && S.hiring.roles.some((x) => x.id === r.role))?.role || S.hiring.roles[0].id;
    f.elements.start.value = addDays(today(), 14); $('addHire').showModal();
  },
  remove: async (d) => { if (!confirm(`Remove ${d.name} (${d.id})?`)) return; const { note } = await api('hiring', { action: 'remove', id: d.id }); hurry = Date.now() + 40000; toast(note || `${d.name} removed`); await refresh(); },
  samples: async () => { if (!confirm('Remove all sample roles, candidates and new hires? Your own data stays.')) return; const { note } = await api('hiring', { action: 'samples' }); hurry = Date.now() + 40000; toast(note || 'The samples are gone. Add your own roles and candidates.'); await refresh(); },
  area: (d) => { S.area = d.id; jobs(); enter($('jobList')); },
  // A real job becomes an open role. The Boss checks the details, because the job sites do not list the skills.
  hirefor: (d) => {
    const r = S.jobs.rows[d.id]; const f = $('addRole').querySelector('form'); f.reset(); f.querySelector('.error').textContent = ''; f.elements.title.value = r.title.slice(0, 80); f.elements.location.value = r.place.slice(0, 80); f.elements.pay.value = (r.salary || '').slice(0, 60);
    const from = $('roleFrom'); from.textContent = 'From '; if (/^https:/.test(r.url)) { const a = document.createElement('a'); Object.assign(a, { href: r.url, target: '_blank', rel: 'noopener noreferrer', textContent: r.source === 'NVA' ? 'this public sector job' : `the job at ${r.company}` }); from.append(a); } else from.append(r.company);
    from.append('. Open it to see the years and skills, then fill them in.'); from.hidden = false; $('addRole').showModal();
  },
  period: (d) => { S.period = d.id; S.back = 0; reports(); enter($('chartEmployees')); },
  step: (d) => { S.back = +d.id ? Math.max(0, S.back + +d.id) : 0; reports(); },
  day: (d) => { S.period = 'today'; S.back = Math.max(0, Math.round((Date.parse(today()) - Date.parse(d.id)) / 86400000)); reports(); },
  csv: () => {
    const now = S.back ? new Date(`${addDays(today(), -S.back * (S.period === 'week' ? 7 : 1))}T12:00:00Z`) : new Date();
    const lines = [['HR Agency report', periodText()], [], ['Employee', 'Completed', 'Pending now', 'Blocked now', 'Average time', 'KPIs'], ...reportRows().map((r) => [r.name, r.completed, r.pending, r.blocked, duration(r.averageSeconds), kpiText(r.kpis)]), [],
      ['Task ID', 'Assigned', 'Assigned by', 'Employee', 'Title', 'Priority', 'Deadline', 'Status', 'Completed', 'Result', 'Blocked reason'],
      ...S.tasks.filter((t) => isOpen(t) || t.status === 'Blocked' || completedIn([t], range(S.period, now)).length).map((t) => [t.id, t.timestamp, giverOf(t), nameOf(t.agent), t.title, t.priority, t.deadline, t.status, t.completedAt, t.result, t.blockedReason])];
    download(`hr-agency-${S.period === 'today' ? range('today', now)[0] : S.period}.csv`, 'text/csv', '\ufeff' + lines.map((l) => l.map(csvCell).join(',')).join('\r\n'));
  },
  email: async () => { toast('Sending the report of today'); await api('report', {}); toast('The report of today is on its way to the owner of the Google Sheet'); },
  talk: (d) => { S.channel = d.id; chat(); enter($('messages')); },
  ask: (d, el) => send(el.textContent),
};
const SLOW = ['run', 'runteam', 'doc', 'remove', 'samples', 'email', 'logout'];
document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-do]'); if (!el || el.disabled) return;
  const slow = SLOW.includes(el.dataset.do); if (slow) el.disabled = true;
  try { await actions[el.dataset.do]({ ...el.dataset }, el); } catch (err) { toast(err.message); } finally { if (slow) el.disabled = false; }
});
document.addEventListener('click', (e) => { if (e.target.tagName === 'DIALOG' && !e.target.querySelector('form.grid2')) e.target.close(); }); // a click beside a window without a form closes it

// ---------- Forms ----------
/** Sends a form: one click only, and the error appears inside the form. */
async function submit(f, work) {
  const b = f.querySelector('.primary'); const error = f.querySelector('.error'); b.disabled = true; error.textContent = '';
  try { await work(Object.fromEntries(new FormData(f))); } catch (err) { error.textContent = err.message; } finally { b.disabled = false; }
}
document.addEventListener('submit', (e) => {
  const f = e.target; if (f.id === 'loginForm') return;
  e.preventDefault(); const id = $('detail').dataset.id;
  if (f.id === 'taskForm') submit(f, async (v) => { const t = await start(v); $('newTask').close(); go('tasks'); toast(`${t.id} is assigned to the ${nameOf(t.agent)}`, ['task', t.id, 'Watch']); });
  else if (['retry', 'restart'].includes(f.dataset.form)) submit(f, async (v) => { S.again[id] = Date.now(); await api('tasks', { action: f.dataset.form, id, ...v }); hurry = Date.now() + 40000; await refresh(); });
  else if (f.dataset.form === 'publish') submit(f, async (v) => { await api('tasks', { action: 'publish', id, ...v }); $('detail').close(); toast('Saved as published'); await refresh(); });
  else if (f.dataset.hiring) submit(f, async (v) => { const { task, tasks: made, note } = await api('hiring', { action: f.dataset.hiring, ...v }); f.reset(); f.closest('dialog').close(); S.tasks.push(...made); hurry = Date.now() + 40000; if (note) toast(note); else toast(`Saved. ${made.length > 1 ? `${made.length} employees are` : `The ${nameOf(task.agent)} is`} working on it.`, ['task', task.id, 'Watch']); if (page() !== 'hiring') go('hiring'); await refresh(); });
  else if (f.id === 'jobForm') { const areas = new FormData(f).getAll('area'); submit(f, async () => { if (!areas.length) throw new Error('Choose at least one place'); S.area = ''; $('jText').value = ''; await start({ agent: 'talent-sourcer', title: `Find ${f.keyword.value.trim()} jobs in ${areas.join(', ')}`.replace(/\s+/g, ' ') }); }); }
  else if (f.id === 'chatForm') { const text = f.message.value.trim(); if (text && !S.pending) { f.message.value = ''; send(text); } }
});
async function send(message) {
  if (S.pending) return;
  S.pending = { channel: S.channel, message }; $('said').textContent = 'Checking the ledger'; chat();
  try {
    const { reply, created } = await api('chat', S.pending); const t = new Date().toISOString();
    S.chat.push({ timestamp: t, channel: S.pending.channel, sender: 'Boss', message }, { timestamp: t, channel: S.pending.channel, sender: 'x', message: reply }); S.tasks.push(...created.filter((c) => !S.tasks.some((x) => x.id === c.id))); if (created.length) hurry = Date.now() + 40000; $('said').textContent = reply;
  } catch (err) { $('said').textContent = ''; toast(err.message); $('chatForm').message.value = message; S.pending = null; chat(); return; }
  S.pending = null; chat(); refresh();
}
$('taskAgent').onchange = ideas;
$('addRole').addEventListener('close', () => { $('roleFrom').hidden = true; });
$('detail').addEventListener('close', () => { if (/[?&]id=/.test(location.hash)) history.replaceState(null, '', '#tasks'); });
// The page may have been drawn again while a window was open. Then the keyboard goes back to the same button, or to the title.
for (const id of ['detail', 'person']) $(id).addEventListener('close', () => { if (document.activeElement === document.body) (document.querySelector(`#main button[data-id="${$(id).dataset.id}"]`) || $('page-' + page()).querySelector('h1'))?.focus({ preventScroll: true }); });
for (const id of Object.values(FILTERS)) $(id).oninput = () => { S.more = 24; tasks(); };
for (const id of ['hRole', 'hStage']) $(id).onchange = hiring;
$('jText').oninput = jobs;
document.onfullscreenchange = () => { document.querySelector('[data-do=full]').textContent = document.fullscreenElement ? 'Close full screen' : 'Full screen'; };

// ---------- Start ----------
function theme(value, save = true) { document.documentElement.style.colorScheme = value; if (save) try { localStorage.setItem('theme', value); } catch { /* private window */ } }
try { const saved = localStorage.getItem('theme'); if (saved) theme(saved, false); } catch { /* private window */ }
setupTasks(); resetDeadline(); ideas(); startMotion(); teamMap($('loginMap'));
const roomy = matchMedia('(min-width: 601px)'); (roomy.onchange = () => { $('filterBox').open = roomy.matches; })(); // on a phone the filters fold away
refresh().then(() => { if (ready && location.hash.includes('?')) route(false); });
