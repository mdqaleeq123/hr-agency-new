import { waitUntil } from '@vercel/functions';
import { handler, json, BadRequest } from '../lib/http.mjs';
import { getStore } from '../lib/store.mjs';
import { work } from '../lib/engine.mjs';
import { EMPLOYEES, PRIORITIES, parseKpis, formatKpis, iso } from '../dashboard/metrics.js';

const text = (v, max) => String(v ?? '').trim().slice(0, max);

export const GET = handler(async (request) => {
  const id = new URL(request.url).searchParams.get('id') || '';
  if (!/^TASK-\d+$/.test(id)) throw new BadRequest('Unknown task');
  return json({ output: await getStore().output(id) });
});

/** Assigns a task or retries a blocked one. The employee starts at once, after the answer is sent. */
export const POST = handler(async (request, body) => {
  const store = getStore();
  let task;
  if (body.action === 'publish') {
    const old = (await store.state()).tasks.find((t) => t.id === body.id);
    const k = parseKpis(old?.kpis);
    if (old?.status !== 'Completed' || !Number(k.posts)) throw new BadRequest('This task has no post drafts');
    const links = [...new Set(text(body.links, 4000).split(/\s+/).filter(Boolean))];
    if (!links.length || links.some((l) => !/^https?:\/\/[^\s"<>]+$/.test(l) || !URL.canParse(l))) throw new BadRequest('Paste the full link of each post, starting with https://');
    if (links.length > Number(k.posts)) throw new BadRequest(`This task wrote ${k.posts} draft${k.posts === '1' ? '' : 's'}, so add up to ${k.posts} link${k.posts === '1' ? '' : 's'}`);
    const base = old.result.replace(/ (Held for your approval, not published\.|Published \d+: .*)$/s, '');
    return json({ task: await store.publish(old.id, formatKpis({ ...k, published: links.length, publishedAt: iso() }), `${base} Published ${links.length}: ${links.join(' ')}`) });
  }
  if (body.action === 'retry') {
    if (!/^TASK-\d+$/.test(body.id || '')) throw new BadRequest('Unknown task');
    task = await store.retry(body.id, text(body.note, 1000));
  } else {
    const t = { agent: body.agent, title: text(body.title, 120), description: text(body.description, 4000), priority: body.priority, deadline: text(body.deadline, 10), assignedBy: 'Boss' };
    if (!EMPLOYEES.some((e) => e.id === t.agent)) throw new BadRequest('Choose an employee');
    if (!t.title) throw new BadRequest('Enter a task title');
    if (!PRIORITIES.includes(t.priority)) throw new BadRequest('Choose a priority');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(t.deadline)) throw new BadRequest('Choose a deadline');
    task = await store.create(t);
  }
  waitUntil(work(store, task.id).catch((e) => console.error('work failed', e)));
  return json({ task });
});
