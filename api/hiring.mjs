import { waitUntil } from '@vercel/functions';
import { handler, json, BadRequest } from '../lib/http.mjs';
import { getStore } from '../lib/store.mjs';
import { work } from '../lib/engine.mjs';
import { hiringView, initials } from '../lib/hiring.mjs';
import { addDays, today } from '../dashboard/metrics.js';

// No quotes, pipes or line breaks (they would break the tables), and no contact details.
const clean = (v, max) => String(v ?? '').replace(/[|"`<>\r\n]+/g, ' ').replace(/\S+@\S+/g, '').replace(/\+?\d[\d\s()-]{7,}\d/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
const skills = (v) => [...new Set(String(v ?? '').split(/[,\n]/).map((s) => clean(s, 40).toLowerCase()).filter(Boolean))].slice(0, 30);
const number = (v, min, max, name) => { const n = Number(v); if (v === '' || !Number.isInteger(n) || n < min || n > max) throw new BadRequest(`${name} must be a whole number from ${min} to ${max}`); return n; };
const need = (v, message) => { if (!v.length) throw new BadRequest(message); return v; };

/** Adds or removes a candidate or a role. A new one also starts the right employee. */
export const POST = handler(async (request, body) => {
  const store = getStore();
  if (body.action === 'remove') {
    const view = hiringView((await store.state()).hiring);
    const list = view.candidates.some((c) => c.id === body.id) ? view.candidates : view.roles;
    const item = list.find((x) => x.id === body.id);
    if (!item) throw new BadRequest('Already removed');
    if (list.length === 1) throw new BadRequest('Keep at least one. Add another before you remove this one.');
    if (item.sample) await store.add('Hidden', item.id, {}); else await store.remove(item.id);
    return json({ ok: true });
  }
  let job;
  if (body.action === 'candidate') {
    const name = need(initials(clean(body.name, 80)), 'Enter the candidate name');
    const data = { company: clean(body.company, 80), source: need(clean(body.source, 40), 'Choose a source'), location: clean(body.location, 80), years: number(body.years, 0, 60, 'Years'), skills: need(skills(body.skills), 'Enter at least one skill') };
    const row = await store.add('Candidate', name, data);
    job = { agent: 'pipeline-manager', title: `Score new candidate ${row.title} (${row.id})`, description: 'Score all candidates against the open roles, including the new one.' };
  } else if (body.action === 'role') {
    const title = need(clean(body.title, 80), 'Enter the job title');
    const data = { location: need(clean(body.location, 80), 'Enter the location'), min_years: number(body.years, 0, 40, 'Years'), required_skills: need(skills(body.skills), 'Enter at least one required skill'), nice_to_have: skills(body.nice), openings: number(body.openings, 1, 100, 'Openings') };
    const row = await store.add('Role', title, data);
    job = { agent: 'jd-outreach-writer', title: `Write the job description for ${row.title} (${row.id})`, description: 'Write the job descriptions for the open roles, including the new one.' };
  } else throw new BadRequest('Unknown action');
  const task = await store.create({ ...job, priority: 'Medium', deadline: addDays(today(), 1), assignedBy: 'Project Manager' });
  waitUntil(work(store, task.id).catch((e) => console.error('work failed', e)));
  return json({ task });
});
