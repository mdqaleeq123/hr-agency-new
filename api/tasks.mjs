import { waitUntil } from '@vercel/functions';
import { handler, json, BadRequest } from '../lib/http.mjs';
import { getStore } from '../lib/store.mjs';
import { work } from '../lib/engine.mjs';
import { EMPLOYEES, PRIORITIES, parseKpis, formatKpis, iso, postRows, realDay } from '../dashboard/metrics.js';

const text = (v, max) => String(v ?? '').trim().slice(0, max);

export const GET = handler(async (request) => {
  const id = new URL(request.url).searchParams.get('id') || '';
  if (!/^TASK-\d+$/.test(id)) throw new BadRequest('Unknown task');
  return json({ output: await getStore().output(id) });
});

/** Assigns a task, retries a blocked one or starts an interrupted one again. The employee starts at once, after the answer is sent. */
export const POST = handler(async (request, body) => {
  const store = getStore();
  let task; const again = body.action === 'restart';
  if (body.action === 'publish') {
    const old = (await store.state()).tasks.find((t) => t.id === body.id);
    const k = parseKpis(old?.kpis);
    if (old?.status !== 'Completed' || !Number(k.posts)) throw new BadRequest('This task has no post drafts');
    const links = [...new Set(text(body.links, 4000).split(/\s+/).filter(Boolean))];
    if (!links.length || links.some((l) => !/^https?:\/\/[^\s"<>]+$/.test(l) || !URL.canParse(l))) throw new BadRequest('Paste the full link of each post, starting with https://');
    if (links.length > Number(k.posts)) throw new BadRequest(`This task wrote ${k.posts} draft${k.posts === '1' ? '' : 's'}, so add up to ${k.posts} link${k.posts === '1' ? '' : 's'}`);
    // A link that was saved before keeps its day, also when it is corrected. Only a new one counts for today.
    const [before] = postRows([old]); const times = before.publishedAt.split(',').filter(Boolean); const at = (i) => times[i] || times[0];
    const time = (l, i) => (before.links.includes(l) ? at(before.links.indexOf(l)) : before.links[i] && !links.includes(before.links[i]) ? at(i) : iso());
    const base = old.result.replace(/ (Held for your approval, not published\.|Published \d+: .*)$/s, '');
    return json({ task: await store.publish(old.id, formatKpis({ ...k, published: links.length, publishedAt: links.map(time).join(',') }), `${base} Published ${links.length}: ${links.join(' ')}`) });
  }
  if (body.action === 'retry') {
    if (!/^TASK-\d+$/.test(body.id || '')) throw new BadRequest('Unknown task');
    task = await store.retry(body.id, text(body.note, 1000));
  } else if (again) { // work() claims it first, and the ledger allows that only for a waiting or an interrupted task
    if (!/^TASK-\d+$/.test(body.id || '')) throw new BadRequest('Unknown task');
    task = { id: body.id };
  } else {
    const t = { agent: body.agent, title: text(body.title, 120), description: text(body.description, 4000), priority: body.priority, deadline: realDay(body.deadline), assignedBy: 'Boss' };
    if (!EMPLOYEES.some((e) => e.id === t.agent)) throw new BadRequest('Choose an employee');
    if (!t.title) throw new BadRequest('Enter a task title');
    if (!PRIORITIES.includes(t.priority)) throw new BadRequest('Choose a priority');
    if (!t.deadline) throw new BadRequest('Choose a deadline that exists');
    task = await store.create(t);
  }
  waitUntil(work(store, task.id, { again }).catch((e) => console.error('work failed', e)));
  return json({ task });
});
