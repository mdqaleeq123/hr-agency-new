// Where tasks and chat live. Normally the Google Sheet. On a laptop without a sheet it is a local file,
// so the project can be tried offline. A hosted site never uses the local file.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { callSheet, sheetConfigured } from '../scripts/sheet_bridge.mjs';
import { iso, PRIORITIES, readTask } from '../dashboard/metrics.js';

const FILE = process.env.LOCAL_LEDGER || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'local-ledger.json');

const sheetStore = {
  kind: 'sheet',
  state: async () => { const s = await callSheet('state'); return { ...s, tasks: s.tasks.map(readTask) }; },
  create: async (task) => (await callSheet('create', { task })).task,
  claim: (id) => callSheet('claim', { id }),
  finish: async (id, result) => (await callSheet('finish', { id, ...result })).task,
  retry: async (id, note) => (await callSheet('retry', { id, note })).task,
  record: async (task, output) => (await callSheet('record', { task, output })).task,
  output: async (id) => (await callSheet('output', { id })).output,
  chat: (messages) => callSheet('chat', { messages }),
  brief: () => callSheet('brief'),
  publish: async (id, kpis, result) => (await callSheet('publish', { id, kpis, result })).task,
  add: async (type, title, data) => (await callSheet('add', { type, title, data })).row,
  remove: (id) => callSheet('remove', { id }),
};

/** The Sheet is sometimes busy, so a call gets up to 3 tries. Only for calls that may be repeated. */
export async function tries(call, wait = 1500) {
  for (let i = 1; ; i++) { try { return await call(); } catch (e) { if (i === 3) throw e; await new Promise((r) => setTimeout(r, i * wait)); } }
}

const load = () => (fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : { tasks: [], chat: [], outputs: {} });
const change = (fn) => { const d = load(); const r = fn(d); fs.writeFileSync(FILE, JSON.stringify(d, null, 2)); return structuredClone(r); };
const get = (d, id) => { const t = d.tasks.find((x) => x.id === id); if (!t) throw new Error('task not found: ' + id); return t; };
const blank = { id: '', timestamp: '', assignedBy: '', agent: '', description: '', priority: 'Medium', status: 'Queued', result: '', completedAt: '', title: '', deadline: '', startedAt: '', blockedReason: '', kpis: '' };
const add = (d, t) => { const task = { ...blank, ...t, id: 'TASK-' + String(d.tasks.length + 1).padStart(4, '0') }; d.tasks.push(task); return task; };

const localStore = {
  kind: 'local file',
  state: async () => { const { tasks, chat, hiring = [] } = load(); return { tasks: tasks.map(readTask), chat: chat.slice(-300), hiring }; },
  create: async (t) => change((d) => add(d, { ...t, assignedBy: t.assignedBy || 'Boss', description: t.description || t.title, priority: PRIORITIES.includes(t.priority) ? t.priority : 'Medium', timestamp: iso(), status: 'Queued' })),
  claim: async (id) => change((d) => { const t = get(d, id); const claimed = t.status === 'Queued' || (t.status === 'In Progress' && Date.now() - Date.parse(t.startedAt) > 600000); if (claimed) Object.assign(t, { status: 'In Progress', startedAt: iso(), blockedReason: '' }); return { claimed, task: t }; }),
  finish: async (id, r) => change((d) => {
    const done = r.status === 'Completed';
    if (r.output) d.outputs[id] = r.output;
    return Object.assign(get(d, id), { status: r.status, result: r.result || '', kpis: r.kpis || '', completedAt: done ? iso() : '', blockedReason: done ? '' : r.blockedReason || 'No reason given' });
  }),
  retry: async (id, note) => change((d) => {
    const t = get(d, id);
    if (t.status !== 'Blocked') throw new Error('only a blocked task can be retried');
    return Object.assign(t, { status: 'Queued', startedAt: '', blockedReason: '', result: '', description: t.description + (note ? '\nBoss note: ' + note : '') });
  }),
  record: async (task, output) => change((d) => { const t = add(d, task); if (output) d.outputs[t.id] = output; return t; }),
  output: async (id) => load().outputs[id] || '',
  chat: async (messages) => change((d) => { d.chat.push(...messages.map((m) => ({ timestamp: iso(), ...m }))); return {}; }),
  publish: async (id, kpis, result) => change((d) => Object.assign(get(d, id), { kpis, result })),
  add: async (type, title, data) => change((d) => {
    const rows = (d.hiring ||= []); const [prefix, base] = { Candidate: ['CAN-', 0], Role: ['REQ-', 200], Hire: ['HIRE-', 0], Hidden: ['HID-', 0] }[type];
    const row = { id: prefix + String(base + rows.filter((r) => r.type === type).length + 1).padStart(3, '0'), addedAt: iso(), type, status: 'Active', title, data };
    rows.push(row); return row;
  }),
  remove: async (id) => change((d) => { const r = (d.hiring || []).find((x) => x.id === id); if (!r) throw new Error('not found: ' + id); r.status = 'Removed'; return {}; }),
  brief: async () => { throw new Error('Connect the Google Sheet to send email'); },
};

export function getStore() {
  if (sheetConfigured()) return sheetStore;
  if (process.env.VERCEL) throw new Error('The Google Sheet is not connected. Add SHEET_WEBHOOK_URL and WEBHOOK_SECRET in Vercel.');
  return localStore;
}
