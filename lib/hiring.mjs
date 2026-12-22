// Candidates and open roles. The Boss adds them on the Hiring page; the employees then work with them.
import fs from 'node:fs';
import path from 'node:path';
import { DATA, rolesFrom, candidatesFrom } from '../scripts/agents.mjs';

export const initials = (name) => name.split(/[\s.]+/).filter(Boolean).map((w) => [...w][0].toUpperCase() + '.').join(' ');

/** Puts the newest candidates and roles where the employees read them. */
export async function loadHiring(store) {
  const { hiring } = await store.state();
  fs.writeFileSync(path.join(DATA, 'hiring.json'), JSON.stringify(hiring || []));
}

/** What the website may see: initials, and no email or phone. */
export function hiringView(rows = []) {
  return {
    candidates: candidatesFrom(rows).map((c) => ({ id: c.id, name: initials(c.name), company: c.company || '-', source: c.source, location: c.location || '-', years: c.years_computed, skills: c.skills, sample: Boolean(c.sample), addedAt: c.addedAt || '' })),
    roles: rolesFrom(rows).map((r) => ({ id: r.id, title: r.title, location: r.location, years: r.min_years, skills: r.required_skills, nice: r.nice_to_have, openings: r.openings, sample: Boolean(r.sample) })),
  };
}
