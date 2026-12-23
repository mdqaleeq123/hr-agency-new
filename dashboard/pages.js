// One function per page. Each one draws its page from the data in S, which app.js loads from the Google Sheet.
import { EMPLOYEES, STATUSES, PRIORITIES, KPIS, TZ, nameOf, giverOf, summary, employeeReport, dailyCompleted, completedIn, range, postRows, waitingPosts, toRead, isOpen, isOverdue, isStuck, duration, averageSeconds, dayOf, dayText, today, addDays, workdayBefore, newest, lastRun, nextRun, story, plural } from './metrics.js';
import { esc, inline, titleHtml, toHtml } from './doc.js';
import { columns, bars, spark, split } from './charts.js';
import { teamMap, showOffice, tone, count, numbersIn } from './motion.js';

export const PM = 'hr-chief-of-staff';
export const EMPTY = { tasks: [], chat: [], pipeline: { rows: [] }, jobs: { rows: [] }, hiring: { candidates: [], roles: [], hires: [] } };
export const S = { ...EMPTY, period: 'today', back: 0, view: 'board', more: 24, needs: 6, channel: PM, talk: '', pending: null, area: '', again: {} };

// ---------- Helpers ----------
export const $ = (id) => document.getElementById(id);
const drawn = new Map();
const keyOf = (el) => (el?.dataset?.do ? `${el.dataset.do} ${el.dataset.id || ''}` : '');
/** Redraws a part of the page only when it changed, and keeps the keyboard where it was. */
export function put(id, html) {
  if (drawn.get(id) === html) return;
  drawn.set(id, html);
  const box = $(id); const key = box.contains(document.activeElement) ? keyOf(document.activeElement) : ''; const old = numbersIn(box).map((el) => el.textContent);
  box.innerHTML = html;
  if (box.closest('main')) count(box, old);
  for (const el of box.querySelectorAll('[data-h], [data-w], [data-b]')) { const { h, w, b } = el.dataset; if (h) el.style.height = h + '%'; if (w) el.style.width = w + '%'; if (b) el.style.bottom = b + '%'; }
  if (key) [...box.querySelectorAll('[data-do]')].find((el) => keyOf(el) === key)?.focus();
}
const format = (o) => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, ...o });
const CLOCK = format({ hour: '2-digit', minute: '2-digit' }); const FULL = format({ dateStyle: 'medium', timeStyle: 'short' });
const real = (t) => Boolean(t) && !Number.isNaN(Date.parse(t));
export const clock = (t = Date.now()) => (Number.isNaN(+new Date(t)) ? '' : CLOCK.format(new Date(t)));
export const when = (t) => (real(t) ? FULL.format(new Date(t)) : '-');
const dayName = (d) => (d === today() ? 'today' : d === addDays(today(), -1) ? 'yesterday' : d === addDays(today(), 1) ? 'tomorrow' : dayText(d));
const big = (s) => s.charAt(0).toUpperCase() + s.slice(1);
/** 14:05, or "yesterday, 14:05", or "Fri 18 Dec, 14:05". */
const at = (t) => (!real(t) ? '' : dayOf(t) === today() ? clock(t) : `${dayName(dayOf(t))}, ${clock(t)}`);
const due = (t) => (!t.deadline || t.status === 'Completed' ? '' : isOverdue(t) ? `<span class="late">was due ${dayName(t.deadline)}</span>` : `due ${dayName(t.deadline)}`);
const took = (t) => duration(averageSeconds([t]));
const TONE = { Completed: 'done', 'In Progress': 'run', Blocked: 'stop', Queued: '' };
const badge = (s) => `<span class="badge ${TONE[s] ?? ''}">${esc(s)}</span>`;
const none = (title, text = '', button = '') => `<div class="empty"><b>${title}</b>${text}${button ? `<br>${button}` : ''}</div>`;
const button = (action, id, label, more = '') => `<button type="button" data-do="${action}" data-id="${esc(id)}" ${more}>${label}</button>`;
export const option = (v, label = v) => `<option value="${esc(v)}">${esc(label)}</option>`;
function fill(id, all, options) { const old = $(id).value; put(id, option('', all) + options.map(([v, l]) => option(v, l)).join('')); $(id).value = options.some(([v]) => v === old) ? old : ''; }
/** A table that turns into one block per row on a phone. heads: [label, is a number] */
const grid = (heads, rows) => `<table class="stackable"><thead><tr>${heads.map(([h, n]) => `<th scope="col"${n ? ' class="n"' : ''}>${h || '<span class="sr">Actions</span>'}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c, i) => `<td data-l="${heads[i][0]}"${heads[i][1] ? ' class="n"' : ''}>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
const tile = ([name, value, note = '', link = '', more = '']) => `<${link ? `a href="${link}"` : 'div'} class="tile${/^(Blocked|Overdue)/.test(name) && value ? ' bad' : ''}"><span>${name}</span><b>${esc(value)}</b><small>${esc(note)}</small>${more}</${link ? 'a' : 'div'}>`;

// ---------- Overview ----------
/** Everything that waits for the Boss, most urgent first. */
/** Interrupted? Not in the first 2 minutes after the Boss pressed Try again or Start again: then the Sheet still shows the old time. */
const halted = (t) => isStuck(t) && !(Date.now() - S.again[t.id] < 120000);
export const needs = () => [
  ...S.tasks.filter((t) => t.status === 'Blocked').reverse().map((t) => ({ t, tone: 'stop', word: 'Blocked', text: `${nameOf(t.agent)}: ${t.blockedReason}` })),
  ...S.tasks.filter(halted).map((t) => ({ t, tone: 'stop', word: 'Not finished', text: `The ${nameOf(t.agent)} ${t.status === 'Queued' ? 'did not start' : 'was interrupted'}. Open it and press Start again.` })),
  ...S.tasks.filter((t) => t.status !== 'Blocked' && !halted(t) && isOverdue(t)).map((t) => ({ t, tone: 'stop', word: 'Overdue', text: `${nameOf(t.agent)}, was due ${dayName(t.deadline)}` })),
  ...toRead(S.tasks).map((t) => ({ t, tone: 'care', word: 'To read', text: `${nameOf(t.agent)}: ${t.result.replace(/^Needs review: /, '')}` })),
  ...waitingPosts(S.tasks).reverse().map((p) => ({ t: p, tone: 'care', word: 'To publish', text: `${plural(p.drafts, `${p.platform} draft`)}. Post ${p.drafts === 1 ? 'it' : 'them'}, then add the link${p.drafts === 1 ? '' : 's'}.` })),
];
/** What happened, newest first. The rows of one daily run are shown as one line. */
function log() {
  const runs = new Map(); const out = [];
  for (const t of S.tasks) {
    const time = t.completedAt || t.startedAt || t.timestamp;
    if (t.assignedBy === 'Schedule') { const d = dayOf(t.timestamp); const r = runs.get(d) || { d, time, all: 0, done: 0 }; r.all++; if (t.status === 'Completed') r.done++; if (newest(r.time, time) > 0) r.time = time; runs.set(d, r); } else out.push({ t, time });
  }
  return [...out, ...runs.values()].sort((a, b) => newest(a.time, b.time));
}
const DID = { Completed: 'finished', 'In Progress': 'is working on', Blocked: 'is blocked on', Queued: 'was given' };

const justNow = (t) => { const age = Date.now() - Date.parse(t.completedAt); return age > -5000 && age < 120000; };
/** The 3D office shows the ledger: who works on what now, who is blocked, and what was finished last. */
function office(working) {
  const fresh = S.tasks.filter((t) => t.status === 'Completed' && justNow(t)).sort((a, b) => newest(a.completedAt, b.completedAt));
  const states = new Map(EMPLOYEES.map((e) => {
    const r = employeeReport(S.tasks, e.id); const done = fresh.find((t) => t.agent === e.id);
    if (working.has(e.id)) return [e.id, { state: 'work', title: r.current.title, text: `is working on: ${r.current.title}`, done }];
    if (r.next && !halted(r.next)) return [e.id, { state: 'wait', title: 'Starting', text: `starts now: ${r.next.title}`, done }];
    return [e.id, r.blocked ? { state: 'block', text: `is blocked on ${plural(r.blocked, 'task')}`, done } : { state: 'idle', text: r.last ? `is ready. Last: ${r.last.title}` : 'is ready', done }];
  }));
  showOffice(states, clock); $('officeClock').textContent = clock();
  const now = S.tasks.filter((t) => working.has(t.agent) && t.status === 'In Progress'); const [x] = log();
  const say = (list) => list.slice(0, 3).map((t) => `${esc(nameOf(t.agent))} (${titleHtml(t.title)})`).join(', ') + (list.length > 3 ? ` and ${list.length - 3} more` : '');
  put('officeNow', now.length ? `<b>Working now:</b> ${say(now)}` : fresh.length ? `<b>Just finished:</b> ${say(fresh)}` : !x ? 'No tasks yet. Give the team the first one.' : `<b>Nobody has a task now.</b> Last, ${esc(at(x.time))}: ${x.t ? `${esc(nameOf(x.t.agent))} ${DID[x.t.status]} ${titleHtml(x.t.title)}` : `daily run, ${x.done} of ${plural(x.all, 'task')} finished`}`);
}
let map;
export function team() {
  const s = summary(S.tasks); const run = lastRun(S.tasks); const before = workdayBefore(today()); const next = nextRun(new Date(), S.tasks);
  const ran = run && dayOf(run.timestamp) === today();
  const working = new Set(S.tasks.filter((t) => t.status === 'In Progress' && !halted(t)).map((t) => t.agent)); const hour = +CLOCK.format(new Date()).slice(0, 2);
  office(working); map ||= teamMap($('teamMap'), true); map(working);
  $('greeting').textContent = `Good ${hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'}, Abdul`; put('teamNow', `<i class="now-dot${working.size ? ' on' : ''}"></i>${working.size ? `${working.size} of ${EMPLOYEES.length} working now` : `All ${EMPLOYEES.length} employees are ready`}`);
  $('todayNote').textContent = `${dayText(today(), true)}. ` + (ran && halted(run) ? 'The daily run of today was interrupted. Open the task of the Project Manager and press Start again.' : ran && run.status === 'Completed' ? `The daily run finished at ${clock(run.completedAt)}. The next one is ${dayName(dayOf(next))} after ${clock(next)}.` : ran ? 'The daily run is working now.' : `The next daily run is ${dayName(dayOf(next))} after ${clock(next)}.`);
  const { candidates, roles } = S.hiring; const best = S.pipeline.rows.filter((r) => r.stage === 'Shortlisted' && candidates.some((c) => c.id === r.id)).length;
  put('tiles', [
    ['Completed today', s.completed, `${completedIn(S.tasks, [before, before]).length} on ${dayText(before)}`, '#reports', spark(dailyCompleted(S.tasks).map((d) => d.count))],
    ['Open now', s.running + s.queued, `${s.running} in progress, ${s.queued} queued`, '#tasks'],
    ['Blocked', s.blocked, s.overdue ? `${s.overdue} overdue` : 'nothing overdue', '#tasks?status=Blocked'],
    ['Shortlisted', best, `of ${plural(candidates.length, 'candidate')}, ${plural(roles.length, 'open role')}`, '#hiring'],
    ['Live jobs found', S.jobs.rows.length, S.jobs.taskId ? `searched ${at(S.jobs.updated)}` : 'no search yet', '#jobs'],
  ].map(tile).join(''));

  const todo = needs();
  put('attention', todo.slice(0, S.needs).map(({ t, tone, word, text }) => `<button type="button" class="item" data-do="task" data-id="${esc(t.id)}"><span class="badge ${tone}">${word}</span><b>${titleHtml(t.title)}</b><small class="clamp">${esc(text)}</small></button>`).join('') + (todo.length > S.needs ? button('allneeds', '', `Show ${todo.length - S.needs} more`, 'class="more"') : '') || none('Nothing needs you', 'Blocked or overdue tasks, reports to read and posts to publish appear here.'));
  put('cards', EMPLOYEES.map((e) => {
    const r = employeeReport(S.tasks, e.id); const busy = r.active ? 'Working' : r.next && !halted(r.next) ? 'Starting' : '';
    const now = r.current ? `Working on: ${r.current.title}` : r.next ? `Next: ${r.next.title}` : r.last ? `Last: ${r.last.title}, ${at(r.last.completedAt)}` : 'No tasks yet';
    return `<article class="member ${tone(e.id)}${e.id === PM ? ' lead' : ''}${r.active ? ' busy' : ''}"><span class="avatar" aria-hidden="true">${e.short}</span><h3>${button('person', e.id, esc(e.name), 'class="text"')}</h3><span class="badge state ${r.active ? 'run' : ''}">${r.active ? 'Active' : 'Idle'}</span>
      <p class="role">${esc(e.role)}</p><p class="now">${titleHtml(now)}</p>
      <div class="end"><span>${r.outputsToday} done today${r.blocked ? `, <span class="late">${r.blocked} blocked</span>` : ''}</span>${button('chat', e.id, 'Chat', `class="mini" aria-label="Chat with the ${esc(e.name)}"`)}${button('run', e.id, busy || 'Run', `class="mini" title="${esc(CAN[e.id][0])}" aria-label="Run the ${esc(e.name)}: ${esc(CAN[e.id][0])}"${busy ? ' disabled' : ''}`)}</div></article>`;
  }).join(''));
  put('activity', log().slice(0, 7).map((x) => (x.t ? `<button type="button" class="item" data-do="task" data-id="${esc(x.t.id)}"><small>${esc(big(at(x.time)))}</small><span>${esc(nameOf(x.t.agent))} ${DID[x.t.status]} <b>${titleHtml(x.t.title)}</b></span></button>` : `<button type="button" class="item" data-do="goto" data-id="tasks?from=${x.d}&to=${x.d}"><small>${esc(big(at(x.time)))}</small><span><b>Daily run</b>: ${x.done} of ${plural(x.all, 'task')} finished</span></button>`)).join('') || none('No activity yet'));
}

// ---------- Tasks ----------
/** What each employee can do without an AI model. The first one is what the Run button starts. */
export const CAN = {
  'hr-chief-of-staff': ['Prepare a status report', 'Prepare an onboarding plan for the new hires'],
  'talent-sourcer': ['Find recruiter jobs in Latvia, Europe and remote', 'Make a sourcing plan for the open roles'],
  'resume-parser': ['Read all resumes'],
  'jd-outreach-writer': ['Write 3 LinkedIn posts about our open roles', 'Write the job ads', 'Write messages to the candidates'],
  'pipeline-manager': ['Score all candidates'],
  'onboarding-coordinator': ['Make the 90-day plan for the new hires'],
  'hr-analyst': ['Report the hiring numbers'],
  'compliance-auditor': ['Check all records and job ads'],
};
export const FILTERS = { text: 'fText', agent: 'fAgent', status: 'fStatus', priority: 'fPriority', from: 'fFrom', to: 'fTo' };
export function setupTasks() {
  const people = EMPLOYEES.map((e) => option(e.id, e.name)).join('');
  $('taskAgent').innerHTML = people; $('fAgent').innerHTML = option('', 'All') + people;
  $('fStatus').innerHTML = option('', 'All') + STATUSES.map((s) => option(s)).join(''); $('fPriority').innerHTML = option('', 'All') + PRIORITIES.map((s) => option(s)).join('');
}
const card = (t) => `<button type="button" class="task ${tone(t.agent)}${t.status === 'In Progress' ? ' moving' : ''}" data-do="task" data-id="${esc(t.id)}"><b>${titleHtml(t.title)}</b><small class="who">${esc(nameOf(t.agent))}${t.priority === 'Medium' ? '' : `, ${esc(t.priority.toLowerCase())} priority`}</small>${t.status === 'Blocked' ? `<small class="clamp">${esc(t.blockedReason)}</small>` : ''}<small>${[esc(t.id), t.status === 'Completed' ? clock(t.completedAt) : due(t)].filter(Boolean).join(', ')}</small></button>`;

export function tasks() {
  const f = Object.fromEntries(Object.entries(FILTERS).map(([k, id]) => [k, $(id).value])); const words = f.text.trim().toLowerCase(); const used = Object.values(f).some((v) => v.trim());
  const shown = S.tasks.filter((t) => (!words || `${t.id} ${t.title} ${t.description} ${t.result}`.toLowerCase().includes(words)) && (!f.agent || t.agent === f.agent) && (!f.status || t.status === f.status) && (!f.priority || t.priority === f.priority) && (!f.from || dayOf(t.timestamp) >= f.from) && (!f.to || dayOf(t.timestamp) <= f.to))
    .sort((a, b) => newest(a.completedAt || a.timestamp, b.completedAt || b.timestamp) || b.id.localeCompare(a.id));
  $('taskNote').textContent = used ? `${shown.length} of ${plural(S.tasks.length, 'task')}` : plural(S.tasks.length, 'task');
  $('fClear').hidden = !used;
  for (const b of document.querySelectorAll('[data-do=view]')) b.setAttribute('aria-pressed', b.dataset.id === S.view);
  const board = $('board'); const more = (n) => (n > S.more ? button('more', '', `Show ${Math.min(24, n - S.more)} more`, 'class="more"') : '');
  if (!shown.length) { board.className = 'panel'; board.style.gridTemplateColumns = ''; put('board', used ? none('No task matches these filters', '', button('clear', '', 'Clear the filters')) : none('No tasks yet', 'Give an employee the first one.', button('new', '', 'Assign a task', 'class="primary"'))); return; }
  if (S.view === 'list') {
    board.className = ''; board.style.gridTemplateColumns = '';
    put('board', `<div class="tablebox">${grid([['Task'], ['Employee'], ['Priority'], ['Status'], ['Deadline'], ['Finished'], ['Took', 1]], shown.slice(0, S.more).map((t) => [`${button('task', t.id, `<span>${titleHtml(t.title)}</span>`, 'class="text"')}<br><small class="muted">${esc(t.id)}</small>`, esc(nameOf(t.agent)), esc(t.priority), badge(t.status), t.deadline ? `<span class="nowrap">${due(t) || esc(dayText(t.deadline))}</span>` : '-', t.completedAt ? `<span class="nowrap">${esc(big(at(t.completedAt)))}</span>` : '-', t.completedAt ? took(t) : '-']))}</div>${more(shown.length)}`);
    return;
  }
  const cols = STATUSES.filter((s) => !f.status || s === f.status).map((s) => ({ s, list: shown.filter((t) => t.status === s) }));
  board.className = 'board'; board.style.gridTemplateColumns = cols.map((c) => (!c.list.length ? '104px' : c.s === 'Completed' ? 'minmax(0, 2.4fr)' : 'minmax(0, 1fr)')).join(' ');
  put('board', cols.map(({ s, list }) => {
    let day = ''; let html = '';
    for (const t of list.slice(0, S.more)) { const d = s === 'Completed' ? dayOf(t.completedAt) : ''; if (d !== day || !html) { html += `${html ? '</div>' : ''}${d ? `<h3 class="day">${big(dayName(d))}</h3>` : ''}<div class="stack">`; day = d; } html += card(t); }
    return `<div class="col ${TONE[s]}${list.length ? '' : ' none'}"><h2>${s}<span>${list.length}</span></h2>${html ? html + '</div>' : '<p class="muted small">None</p>'}${more(list.length)}</div>`;
  }).join(''));
}

/** The window with one task: facts, what to do next, and the finished work as a document. */
export function taskHtml(t, output) {
  const post = postRows([t])[0]; const fact = (k, v, full = '') => (v ? `<div${full}><dt>${k}</dt><dd>${v}</dd></div>` : ''); const wide = ' class="full"';
  const work = t.status !== 'Completed' ? '' : output === undefined ? '<p class="muted" role="status">Loading the work</p>' : output === null ? `<p class="late" role="alert">The work could not be loaded.</p><p>${button('task', t.id, 'Load it again')}</p>` : !output ? '<p class="muted">No document was saved for this task.</p>'
    : `<div class="dtools"><h3>Finished work</h3><button type="button" class="mini" data-do="copy">Copy</button><button type="button" class="mini" data-do="word" data-id="${esc(t.id)}">Download for Word</button><button type="button" class="mini" data-do="print">Print or save as PDF</button></div><article class="paper">${toHtml(output)}</article>`;
  return `<dl class="meta">${fact('Status', badge(t.status))}${fact('Employee', esc(nameOf(t.agent)))}${fact('Assigned by', esc(giverOf(t)))}${fact('Priority', esc(t.priority))}${fact('Deadline', t.deadline && `${esc(dayText(t.deadline))}${isOverdue(t) ? ' <span class="late">(overdue)</span>' : ''}`)}
    ${fact('Assigned', when(t.timestamp))}${fact('Started', t.startedAt && when(t.startedAt))}${fact('Finished', t.completedAt && `${when(t.completedAt)} (${took(t)})`)}
    ${t.description && t.description !== t.title ? fact('Description', esc(t.description.replaceAll('\nBoss note: ', "\nAbdul's note: ")), wide) : ''}${fact('Result', t.result && inline(t.result), wide)}</dl>
    ${halted(t) ? `<form class="box stop" data-form="restart"><p><b>This task is not finished.</b> The employee ${t.status === 'Queued' ? 'did not start' : 'was interrupted'}.</p><button class="primary">Start again</button><p class="error" role="alert"></p></form>` : isOpen(t) ? `<div class="box"><p>${t.status === 'Queued' ? 'The employee starts in a moment.' : 'The employee is working on it now.'} This window updates by itself.</p></div>` : ''}
    ${t.status === 'Blocked' ? `<form class="box stop" data-form="retry"><p><b>Why it is blocked.</b> ${esc(t.blockedReason)}</p><label>Your note for the employee<textarea name="note" rows="2" maxlength="1000"></textarea></label><button class="primary">Try again</button><p class="error" role="alert"></p></form>` : ''}
    ${post ? `<form class="box" data-form="publish"><label>${post.published ? 'Published links. You can change them here.' : 'Did you post these online? Paste the link of each post, one per line.'}<textarea name="links" rows="${Math.min(post.drafts, 3) + 1}" required placeholder="https://www.linkedin.com/posts/...">${esc(post.links.join('\n'))}</textarea></label><button class="primary">${post.published ? 'Save the links' : 'Mark as published'}</button><p class="error" role="alert"></p></form>` : ''}${work}`;
}

/** The window with one employee. */
export function personHtml(id) {
  const d = employeeReport(S.tasks, id); const w = employeeReport(S.tasks, id, 'week'); const mine = S.tasks.filter((t) => t.agent === id).sort((a, b) => newest(a.completedAt || a.timestamp, b.completedAt || b.timestamp));
  return `<div class="tiles">${[['Done today', d.completed], ['Done this week', w.completed], ['Average time', duration(w.averageSeconds), 'this week'], ['Open', d.pending], ['Blocked', d.blocked]].map(tile).join('')}</div>
    <div class="dtools"><h3>Give a task</h3>${button('chat', id, 'Chat', 'class="mini"')}</div><div class="chips">${CAN[id].map((x) => `<button type="button" data-do="new" data-id="${esc(id)}" data-title="${esc(x)}">${esc(x)}</button>`).join('')}<button type="button" data-do="new" data-id="${esc(id)}">Something else</button></div>
    <div class="dtools"><h3>Latest tasks</h3></div><div class="list panel">${mine.slice(0, 8).map((t) => `<button type="button" class="item" data-do="task" data-id="${esc(t.id)}"><span>${badge(t.status)}</span><b>${titleHtml(t.title)}</b><small class="clamp">${esc(big(at(t.completedAt || t.timestamp)))}. ${esc(t.result || t.blockedReason)}</small></button>`).join('') || none('No tasks yet')}</div>`;
}

// ---------- Hiring ----------
const STAGES = { Shortlisted: 'top', Screening: 'mid', 'Talent pool': 'low', 'Not scored yet': 'new' }; // a hired person moves to the list of new hires
const stage = (s) => `<span class="badge ${{ ...STAGES, Hired: 'done' }[s] || ''}">${esc(s)}</span>`;
export function hiring() {
  const { roles, candidates, hires } = S.hiring; const score = new Map(S.pipeline.rows.map((r) => [r.id, r]));
  const people = candidates.map((c) => { const s = score.get(c.id); return { ...c, role: s?.role || '', score: s?.score, stage: s?.stage || 'Not scored yet', missing: s?.missing || '-' }; }).sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
  const samples = [plural(roles.filter((r) => r.sample).length, 'role'), plural(candidates.filter((c) => c.sample).length, 'candidate'), plural(hires.filter((h) => h.sample).length, 'new hire')].filter((x) => !x.startsWith('0 '));
  put('samples', samples.length ? `<div class="notice"><p><b>Sample data is still here:</b> ${samples.join(', ')}. It is only for trying the site. Remove it before you hand in the project, and add your own.</p>${button('samples', 'off', 'Remove all samples')}</div>` : '');
  put('roles', roles.map((r, i) => {
    const fit = people.filter((p) => p.role === r.id && p.stage === 'Shortlisted').length; const hired = hires.filter((h) => h.req === r.id).length;
    return `<article class="panel vacancy a${(i % 8) + 1}"><div><h3>${esc(r.title)}</h3><p class="muted small">${esc(r.id)}${r.sample ? ', sample' : ''}</p></div><p>${esc(r.location)}<br>${r.years ? `${r.years}+ years` : 'No experience needed'}, ${plural(r.openings, 'opening')}${r.pay ? `<br>${esc(r.pay)}` : ''}</p>
      <div class="tags">${r.skills.map((x) => `<span class="tag">${esc(x)}</span>`).join('')}${r.nice.map((x) => `<span class="tag plus">${esc(x)}</span>`).join('')}</div>
      <div class="end"><span>${fit} shortlisted${hired ? `, ${hired} hired` : ''}</span><button type="button" class="mini" data-do="doc" data-agent="jd-outreach-writer" data-title="Write the job ad for ${esc(r.title)} (${esc(r.id)})">Job ad</button>${button('remove', r.id, 'Remove', `class="mini" data-name="${esc(r.title)}"`)}</div></article>`;
  }).join('') || `<div class="panel">${none('No open roles', 'Add one here, or press "Hire for this" next to a job on the Jobs page.', button('add', 'addRole', 'Add open role'))}</div>`);
  const count = Object.keys(STAGES).map((name) => ({ name, tone: STAGES[name], value: people.filter((p) => p.stage === name).length }));
  put('stages', people.length ? split(count) + `<div class="legend">${count.filter((c) => c.value).map((c) => `<span><i class="${c.tone}"></i>${c.name}: <b>${c.value}</b></span>`).join('')}</div>` : '');
  fill('hRole', 'All', roles.map((r) => [r.id, r.title])); fill('hStage', 'All', Object.keys(STAGES).map((s) => [s, s]));
  const shown = people.filter((p) => (!$('hRole').value || p.role === $('hRole').value) && (!$('hStage').value || p.stage === $('hStage').value));
  $('hRole').closest('.filters').hidden = !people.length;
  put('people', shown.length ? grid([['Candidate'], ['Best role'], ['Score', 1], ['Stage'], ['Missing skills'], ['From'], ['']], shown.map((p) => [`${esc(p.name)}<br><small class="muted">${esc(p.id)}${p.sample ? ', sample' : `, added ${esc(dayName(dayOf(p.addedAt)))}`}</small>`,
    esc(roles.find((r) => r.id === p.role)?.title || p.role || '-'), p.score === undefined ? '-' : `${p.score}<span class="meter"><i data-w="${p.score}"></i></span>`, stage(p.stage), esc(p.missing), `${p.company === '-' ? '' : `${esc(p.company)}<br>`}<small class="muted">${esc(p.source)}</small>`,
    `<span class="actions">${button('hire', p.id, 'Hire', `class="mini" aria-label="Hire ${esc(p.name)}"`)}${button('remove', p.id, 'Remove', `class="mini" data-name="${esc(p.name)}" aria-label="Remove ${esc(p.name)}"`)}</span>`])) : people.length ? none('No candidate matches these filters') : none('No candidates yet', 'Add one, and the Pipeline Manager scores the skills against your open roles.', button('add', 'addCandidate', 'Add candidate')));
  put('hires', hires.length ? grid([['Name'], ['Role'], ['First day'], ['Manager'], ['']], hires.map((h) => [`${esc(h.name)}<br><small class="muted">${esc(h.id)}${h.sample ? ', sample' : ''}</small>`, esc(h.role), esc(dayText(h.start)), esc(h.manager),
    `<span class="actions"><button type="button" class="mini" data-do="doc" data-agent="onboarding-coordinator" data-title="Plan the onboarding of ${esc(h.name)} (${esc(h.id)})">Onboarding plan</button>${button('remove', h.id, 'Remove', `class="mini" data-name="${esc(h.name)}" aria-label="Remove ${esc(h.name)}"`)}</span>`])) : none('No new hires', 'When a candidate accepts, press Hire. The Onboarding Coordinator then plans the first 90 days.'));
}

// ---------- Jobs ----------
/** The amount on one line and "a month" under it. */
const pay = (s) => (s ? esc(s).replace(/^(.+?) (an? \w+)$/, '<span class="nowrap">$1</span> <small class="muted nowrap">$2</small>') : '-');
export function jobs() {
  const j = S.jobs; const search = S.tasks.filter((t) => t.agent === 'talent-sourcer' && /\bjobs?\b/i.test(t.title)).at(-1); const busy = search && isOpen(search);
  const lost = search?.status === 'Blocked' && newest(search.timestamp, j.updated) < 0;
  $('jobForm').querySelector('button').disabled = Boolean(busy);
  put('jobNote', busy ? `<span class="radar" aria-hidden="true"></span>The Talent Sourcer is searching now: ${esc(search.title)}. This takes a few seconds.` : lost ? `<span class="late">${esc(search.blockedReason)}</span> ${button('task', search.id, 'Open the task', 'class="go"')}${j.rows.length ? ' The list below is from the search before.' : ''}` : j.taskId ? `${esc(j.result)} <span class="muted">Searched ${esc(at(j.updated))}, ${button('task', j.taskId, esc(j.taskId), 'class="go"')}.</span>` : '');
  $('jobTools').hidden = !j.rows.length;
  put('jobAreas', ['', 'Latvia', 'Europe', 'Remote'].map((a) => button('area', a, `${a || 'All'} <small>${j.rows.filter((r) => !a || r.area === a).length}</small>`, `aria-pressed="${S.area === a}"`)).join(''));
  const words = $('jText').value.trim().toLowerCase(); const fresh = addDays(today(), -1);
  const shown = j.rows.map((r, i) => ({ ...r, i })).filter((r) => (!S.area || r.area === S.area) && (!words || `${r.title} ${r.company} ${r.place}`.toLowerCase().includes(words)));
  put('jobList', shown.length ? grid([['Job'], ['Company'], ['Place'], ['Salary'], ['Posted'], ['Source'], ['']], shown.map((r) => [`${/^https:/.test(r.url) ? `<a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">${esc(r.title)}</a>` : esc(r.title)}${r.posted >= fresh ? ' <span class="badge done">New</span>' : ''}`, esc(r.company || '-'), esc(r.place || '-'), pay(r.salary), `<span class="nowrap">${r.posted ? esc(big(dayName(r.posted))) : '-'}</span>`, esc(r.source), button('hirefor', r.i, 'Hire for this', `class="mini" aria-label="Hire for this: ${esc(r.title)}"`)]))
    : j.rows.length ? none('No job matches', 'Choose another place, or clear the text.') : none('No search yet', 'Type a job and press Run agent. Leave it empty to see the newest jobs.'));
}

// ---------- Reports ----------
/** The moment a report is about: now, or some days or weeks back. */
const moment = () => (S.back ? new Date(`${addDays(today(), -S.back * (S.period === 'week' ? 7 : 1))}T12:00:00Z`) : new Date());
export const reportRows = () => EMPLOYEES.map((e) => employeeReport(S.tasks, e.id, S.period, moment()));
export const kpiText = (k) => Object.entries(k).map(([key, v]) => `${KPIS[key][0]}: ${v}`).join(', ');
export function periodText() {
  const [from, to] = range(S.period, moment()); const first = S.tasks.map((t) => dayOf(t.timestamp)).filter(Boolean).sort()[0];
  if (S.period === 'all') return first ? `All time, since ${dayText(first, true)} ${first.slice(0, 4)}` : 'All time';
  if (S.period === 'today') return `${S.back ? '' : 'Today, '}${dayText(from, true)}`;
  return `${S.back ? 'Week' : 'This week'}, ${dayText(from)} to ${dayText(to)}`;
}
export function reports() {
  const now = moment(); const s = summary(S.tasks, S.period, now); const live = summary(S.tasks); const rows = reportRows(); const [from, to] = range(S.period, now);
  for (const b of document.querySelectorAll('[data-do=period]')) b.setAttribute('aria-pressed', b.dataset.id === S.period);
  const step = S.period === 'week' ? 'week' : 'day'; const icon = (i) => `<svg aria-hidden="true"><use href="#i-${i}"/></svg>`;
  put('stepper', S.period === 'all' ? '' : `${button('step', '1', icon('back'), `class="icon" aria-label="One ${step} back"`)}${button('step', '-1', icon('next'), `class="icon" aria-label="One ${step} forward"${S.back ? '' : ' disabled'}`)}${S.back ? button('step', '0', `Go to ${step === 'week' ? 'this week' : 'today'}`, 'class="mini"') : ''}`);
  $('printed').textContent = `HR Agency report. Printed ${when(new Date().toISOString())}.`; $('reportWhen').textContent = periodText(); $('reportStory').textContent = story(S.tasks, S.period, now);
  const before = S.period === 'week' ? range('lastweek', now) : S.period === 'today' ? Array(2).fill(workdayBefore(from)) : null;
  put('reportTiles', [['Completed', s.completed, before ? `${completedIn(S.tasks, before).length} ${S.period === 'week' ? 'the week before' : `on ${dayText(before[0])}`}` : ''], ['Average time', duration(s.averageSeconds), 'from start to finish'], ['Pending now', live.running + live.queued, `${live.running} in progress, ${live.queued} queued`], ['Blocked now', live.blocked], ['Overdue now', live.overdue]].map(tile).join(''));
  const old = S.period !== 'all' && from < addDays(today(), -13); const days = dailyCompleted(S.tasks, 14, old ? now : new Date());
  put('chartDays', columns(days.map((d) => ({ value: d.count, label: String(+d.day.slice(8)), tip: `${d.count === 1 ? 'task' : 'tasks'} on ${dayText(d.day)}`, on: d.day >= from && d.day <= to, go: d.day })), 'Tasks finished per day. Choose a day to see its report.'));
  put('chartEmployees', bars(rows.map((r) => ({ name: r.name, value: r.completed, tip: `${r.completed === 1 ? 'task' : 'tasks'}, ${duration(r.averageSeconds)} on average` }))));
  put('employeeTable', grid([['Employee'], ['Completed', 1], ['Pending now', 1], ['Blocked now', 1], ['Average time', 1], ['KPIs']], rows.map((r) => [button('person', r.id, esc(r.name), 'class="text"'), r.completed, r.pending, r.blocked, duration(r.averageSeconds), esc(kpiText(r.kpis) || '-')])));
  put('kpis', [...Object.entries(s.kpis).map(([k, v]) => [v, KPIS[k][0]]), ...(s.published ? [[s.published, 'Posts published']] : [])].map(([v, k]) => `<div><b>${esc(v)}</b><span>${esc(k)}</span></div>`).join('') || '<p class="muted">No results in this period.</p>');
  const inRange = (day) => day >= from && day <= to; const posts = postRows(S.tasks).filter((x) => inRange(dayOf(x.written)) || (x.published && x.publishedAt.split(',').some((d) => inRange(dayOf(d))))).reverse();
  put('posts', posts.length ? grid([['Title'], ['Platform'], ['Drafts', 1], ['Written'], ['Published'], ['Links']], posts.map((x) => [`${button('task', x.id, esc(x.title), 'class="text"')}<br><small class="muted">${esc(x.id)}</small>`, esc(x.platform), x.drafts, esc(big(at(x.written))), x.published ? `${x.published}, ${esc(at(x.publishedAt.split(',').at(-1)))}` : 'Not yet', x.links.map(inline).join('<br>') || '-'])) : none('No posts in this period'));
  const p = S.pipeline;
  $('pipeNote').textContent = p.rows.length ? `Scored ${at(p.updated)}, ${p.taskId}. Names are shown as initials.` : '';
  put('pipeline', p.rows.length ? grid([['Candidate'], ['Role'], ['Score', 1], ['Stage'], ['Missing skills'], ['Company'], ['Source']], p.rows.map((c) => [esc(c.candidate), esc(S.hiring.roles.find((r) => r.id === c.role)?.title || c.role), c.score, stage(c.stage), esc(c.missing), esc(c.company), esc(c.source)])) : none('No candidates scored yet', 'Press Run on the Pipeline Manager.'));
}

// ---------- Chat ----------
const ASK = {
  [PM]: ['How many projects/tasks are currently running?', 'What is the status of the sales team? How many leads were generated today? Give me the details.', 'Assign a new task to the Content Writer: write 3 LinkedIn posts about our new service, due tomorrow.', 'How many posts were published today, and on which platforms?', 'Which tasks are blocked, and why?', 'Which employee completed the most tasks this week?', 'What did each employee do today?', 'Find HR jobs in Latvia, Europe and remote'],
  'talent-sourcer': ['Find recruiter jobs in Latvia, Europe and remote', 'Find nurse jobs in Latvia', 'What did you complete this week?'],
};
export function chat() {
  const list = S.chat.filter((m) => m.channel === S.channel); const waiting = S.pending?.channel === S.channel;
  $('chatWith').textContent = nameOf(S.channel); $('chatMode').textContent = S.ai ? 'Answers by Claude, from the live ledger' : 'Answers from the live ledger';
  put('channels', EMPLOYEES.map((e) => button('talk', e.id, `<span class="dot ${tone(e.id)}" aria-hidden="true">${e.short}</span>${esc(e.name)}`, `aria-pressed="${e.id === S.channel}"`)).join(''));
  put('ideas', (ASK[S.channel] || ['What are you working on?', 'What did you complete this week?', 'Are any of your tasks blocked?', ...CAN[S.channel].slice(0, 1).map((x) => `Assign a task: ${x.charAt(0).toLowerCase() + x.slice(1)}, due today`)]).map((q) => `<button type="button" data-do="ask">${esc(q)}</button>`).join(''));
  $('chatForm').message.placeholder = `Message the ${nameOf(S.channel)}`;
  if (S.talk !== S.channel) { S.talk = S.channel; $('ask').open = !list.length; $('channels').querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  const box = $('messages'); const old = drawn.get('messages');
  let day = ''; const line = (m) => { const d = dayOf(m.timestamp); const head = d && d !== day ? `<p class="day">${big(dayName(d))}</p>` : ''; day = d; return `${head}<div class="msg ${m.sender === 'Boss' ? 'boss' : ''}">${toHtml(m.message)}<small>${clock(m.timestamp)}</small></div>`; };
  put('messages', list.map(line).join('') + (waiting ? `<div class="msg boss"><p>${esc(S.pending.message)}</p></div><div class="msg"><p>Checking the ledger <span class="dots" aria-hidden="true"><i></i><i></i><i></i></span></p></div>` : '') || `<p class="muted">No messages yet. Pick a question below, or write your own.</p>`);
  if (drawn.get('messages') !== old) box.scrollTop = box.scrollHeight;
}
