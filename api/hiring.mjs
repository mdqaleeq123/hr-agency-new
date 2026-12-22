import { waitUntil } from '@vercel/functions';
import { handler, json, BadRequest } from '../lib/http.mjs';
import { getStore } from '../lib/store.mjs';
import { work } from '../lib/engine.mjs';
import { hiringView, initials } from '../lib/hiring.mjs';
import { addDays, today, realDay } from '../dashboard/metrics.js';

// No quotes, pipes or line breaks (they would break the tables), and no contact details.
const safe = (v) => String(v ?? '').replace(/[|"`<>\r\n]+/g, ' ').replace(/\S+@\S+/g, '');
const tidy = (s, max) => s.replace(/\s+/g, ' ').trim().slice(0, max);
const clean = (v, max) => tidy(safe(v).replace(/\+?\d[\d\s()-]{7,}\d/g, ''), max);
const pay = (v) => tidy(safe(v).replace(/(?<![\d.,])\d{4,6}(?![\d.,])/g, (n) => Number(n).toLocaleString('en-US')), 60); // "2000 - 2600" looks like a phone number, so it has its own rule
const skills = (v) => [...new Set(String(v ?? '').split(/[,\n]/).map((s) => clean(s, 40).toLowerCase()).filter(Boolean))].slice(0, 30);
const number = (v, min, max, name) => { const n = Number(v); if (v === '' || !Number.isInteger(n) || n < min || n > max) throw new BadRequest(`${name} must be a whole number from ${min} to ${max}`); return n; };
const need = (v, message) => { if (!v.length) throw new BadRequest(message); return v; };
const scoreAgain = (why) => ({ agent: 'pipeline-manager', title: 'Score all candidates again', description: why });

/** Each action saves its change and names the work that comes next, or nothing. */
const ACTIONS = {
  async candidate(store, body) {
    const name = need(initials(clean(body.name, 80)), 'Enter the candidate name');
    const data = { company: clean(body.company, 80), source: need(clean(body.source, 40), 'Choose a source'), location: clean(body.location, 80), years: number(body.years, 0, 60, 'Years'), skills: need(skills(body.skills), 'Enter at least one skill') };
    const row = await store.add('Candidate', name, data);
    return { agent: 'pipeline-manager', title: `Score new candidate ${row.title} (${row.id})`, description: 'Score all candidates against the open roles, including the new one.' };
  },
  async role(store, body, { candidates }) {
    const title = need(clean(body.title, 80), 'Enter the job title');
    const data = { location: need(clean(body.location, 80), 'Enter the location'), min_years: number(body.years, 0, 40, 'Years'), required_skills: need(skills(body.skills), 'Enter at least one required skill'), nice_to_have: skills(body.nice), openings: number(body.openings, 1, 100, 'Openings'), pay: pay(body.pay), work: clean(body.work, 160) };
    const row = await store.add('Role', title, data);
    return [{ agent: 'jd-outreach-writer', title: `Write the job ad for ${row.title} (${row.id})`, description: 'A new open role. Write its job ad.' }, candidates.length && scoreAgain(`The role ${row.title} was added, so the old scores are out of date.`)];
  },
  async hire(store, body, { candidates, roles }) {
    const c = candidates.find((x) => x.id === body.id); const r = roles.find((x) => x.id === body.role);
    if (!c) throw new BadRequest('This candidate is not on the list any more');
    if (!r) throw new BadRequest('Choose an open role');
    if (!realDay(body.start)) throw new BadRequest('Choose the first day');
    const manager = need(clean(body.manager, 60), 'Enter the job title of the manager');
    const row = await store.add('Hire', c.name, { role: r.title, req: r.id, start: body.start, manager, candidate: c.id });
    return { agent: 'onboarding-coordinator', title: `Plan the onboarding of ${row.title} (${row.id})`, description: 'A candidate accepted the job. Plan the first 90 days.' };
  },
  async remove(store, body, { candidates, roles, hires }) {
    const item = [...candidates, ...roles, ...hires].find((x) => x.id === body.id);
    if (!item) throw new BadRequest('Already removed');
    if (item.sample) await store.add('Hidden', item.id, {}); else await store.remove(item.id);
    return roles.includes(item) && roles.length > 1 && candidates.length ? scoreAgain(`The role ${item.title} was removed, so the old scores are out of date.`) : null;
  },
  /** One row hides every sample role, candidate and new hire. */
  async samples(store, body, view) {
    const own = (list) => list.filter((x) => !x.sample).length;
    if (Object.values(view).every((list) => own(list) === list.length)) throw new BadRequest('The samples are already gone');
    await store.add('Hidden', 'samples', {});
    return own(view.candidates) && own(view.roles) ? scoreAgain('The samples were removed, so the old scores are out of date.') : null;
  },
};

export const POST = handler(async (request, body) => {
  if (!Object.hasOwn(ACTIONS, body.action)) throw new BadRequest('Unknown action');
  const store = getStore();
  const view = body.action === 'candidate' ? null : hiringView((await store.state()).hiring);
  const jobs = [await ACTIONS[body.action](store, body, view)].flat().filter(Boolean); const tasks = []; let note;
  try {
    for (const job of jobs) tasks.push(await store.create({ ...job, priority: 'Medium', deadline: addDays(today(), 1), assignedBy: 'Project Manager' }));
  } catch (e) { console.error(e); note = `Saved, so do not ${['remove', 'samples'].includes(body.action) ? 'do' : 'add'} it again. But the Google Sheet was busy and no task was made for: ${jobs[tasks.length].title}. Give this task yourself with New task.`; }
  for (const t of tasks) waitUntil(work(store, t.id).catch((e) => console.error('work failed', e)));
  return json({ ok: true, task: tasks[0], tasks, note });
});
