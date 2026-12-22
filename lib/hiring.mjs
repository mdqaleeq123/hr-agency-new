// Candidates, open roles and new hires. The Boss adds them on the Hiring page; the employees then work with them.
import fs from 'node:fs';
import path from 'node:path';
import { DATA, rolesFrom, candidatesFrom, hiresFrom, skill } from '../scripts/agents.mjs';

export const initials = (name) => name.split(/[\s.]+/).map((w) => w.replace(/[^\p{L}\p{N}]/gu, '')).filter(Boolean).map((w) => [...w][0].toUpperCase() + '.').join(' ');

/** Puts the newest candidates, roles and hires where the employees read them. */
export async function loadHiring(store) {
  const { hiring } = await store.state();
  fs.writeFileSync(path.join(DATA, 'hiring.json'), JSON.stringify(hiring || []));
}

/** What the website may see: initials, and no email or phone. A hired person is a new hire, not a candidate any more. */
export function hiringView(rows = []) {
  const hires = hiresFrom(rows); const hired = new Set(hires.map((h) => h.candidate));
  return {
    candidates: candidatesFrom(rows).filter((c) => !hired.has(c.id)).map((c) => ({ id: c.id, name: initials(c.name), company: c.company || '-', source: c.source, location: c.location || '-', years: c.years_computed, skills: c.skills.map(skill), sample: Boolean(c.sample), addedAt: c.addedAt || '' })),
    roles: rolesFrom(rows).map((r) => ({ id: r.id, title: r.title, location: r.location, years: r.min_years, skills: r.required_skills.map(skill), nice: r.nice_to_have.map(skill), openings: r.openings, pay: r.pay || '', work: r.work || '', sample: Boolean(r.sample) })),
    hires: hires.map((h) => ({ id: h.id, candidate: h.candidate, name: initials(h.name), role: h.role, req: h.req, start: h.start, manager: h.manager, sample: Boolean(h.sample) })),
  };
}
