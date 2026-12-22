// The work of the 7 HR employees, done with rules on the data folder. Each function writes its document to data/out
// and returns { task, status, text }: one line for the ledger, 'ok' or 'partial', and the document itself.
// Names and contact details stay here: lib/employees.mjs removes them before anything goes to the ledger.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { today, addDays, dayText, and, plural } from '../dashboard/metrics.js';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
function dataDir() {
  if (process.env.AGENCY_DATA_DIR) return process.env.AGENCY_DATA_DIR;
  if (!process.env.VERCEL) return path.join(ROOT, 'data');
  const tmp = path.join(os.tmpdir(), 'hr-agency-data'); // a hosted function may only write to its temp folder
  if (!fs.existsSync(tmp)) fs.cpSync(path.join(ROOT, 'data'), tmp, { recursive: true });
  return tmp;
}
export const DATA = dataDir();
const D = (...p) => path.join(DATA, ...p);
const OUT = D('out');
fs.mkdirSync(OUT, { recursive: true });

const readJson = (f) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : []); // no file means an empty list
const writeOut = (name, text) => fs.writeFileSync(path.join(OUT, name), text);
const THIS_YEAR = new Date().getFullYear();

// ---------- Roles, candidates and new hires ----------
// The samples are files in the data folder. What the Boss adds on the website is a row in the Google Sheet, copied to
// hiring.json before the employees work (lib/hiring.mjs). A removed sample gets a row of the type Hidden.
const added = () => readJson(D('hiring.json'));
const active = (rows, type) => rows.filter((r) => r.type === type && r.status === 'Active');
/** The samples that are still wanted. A Hidden row with the title "samples" removes all of them. */
function samples(rows, list) {
  const gone = new Set(active(rows, 'Hidden').map((r) => r.title));
  return gone.has('samples') ? [] : list.filter((x) => !gone.has(x.id)).map((x) => ({ ...x, sample: true }));
}
export const rolesFrom = (rows) => [...samples(rows, readJson(D('job_requisitions.json'))), ...active(rows, 'Role').map((r) => ({ ...r.data, id: r.id, title: r.title }))];
export function candidatesFrom(rows) {
  const files = fs.existsSync(D('resumes')) ? fs.readdirSync(D('resumes')).filter((f) => f.endsWith('.txt')).sort() : [];
  const resumes = files.map((f, i) => ({ id: `S-${String(i + 1).padStart(2, '0')}`, source: 'Resume folder', ...parseResume(fs.readFileSync(D('resumes', f), 'utf8'), f) }));
  return [...samples(rows, resumes), ...active(rows, 'Candidate').map((r) => ({ id: r.id, name: r.title, addedAt: r.addedAt, company: r.data.company, source: r.data.source, location: r.data.location, skills: r.data.skills, years_computed: r.data.years, years_claimed: null }))];
}
/** People who got a job. A hired sample candidate is a sample too. */
export function hiresFrom(rows) {
  const own = active(rows, 'Hire').map((r) => ({ ...r.data, id: r.id, name: r.title })); const sample = (h) => /^S-/.test(h.candidate);
  return [...samples(rows, [...readJson(D('hires.json')), ...own.filter(sample)]), ...own.filter((h) => !sample(h))];
}
export const reqs = () => rolesFrom(added());
export const hires = () => hiresFrom(added());
/** The records the Resume Parser saved. `hire` is set when the person got a job. */
const candidates = () => readJson(path.join(OUT, 'candidates.json'));

// ---------- Words ----------
const NAMES = Object.fromEntries('Python,SQL,MySQL,PostgreSQL,MongoDB,AWS,Azure,Docker,Kubernetes,Terraform,Linux,Jenkins,Git,GitHub,Django,Pandas,Power BI,Tableau,Excel,Word,PowerPoint,MS Office,JavaScript,TypeScript,React,Angular,Vue,Node.js,HTML,CSS,REST APIs,Java,Kotlin,Swift,PHP,C++,C#,SAP,CRM,ERP,SEO,GDPR,LinkedIn,Figma,Photoshop,AutoCAD,Jira,Salesforce,English,Latvian,Russian,German,Lithuanian,Estonian,Polish,Ukrainian,French,Spanish'.split(',').map((w) => [w.toLowerCase(), w]));
/** Skills are saved in small letters. This gives them back their usual spelling. */
export const skill = (s) => NAMES[s] || s;
export const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
/** Tuesday 22 December 2026 */
export const dateText = (day) => `${dayText(day, true)} ${day.slice(0, 4)}`;
export const table = (head, rows) => [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n');
const RULE = '\n\n---\n\n';
const bullets = (items) => items.map((s) => `- ${cap(skill(s))}`).join('\n');
const experience = (r) => (r.min_years ? `${plural(r.min_years, 'year')} or more of similar work` : 'No earlier experience needed');
const inLatvia = (place) => /latvia|riga|rīga/i.test(place);
const openings = (roles) => roles.reduce((n, r) => n + r.openings, 0);
const NO_ROLES = 'There are no open roles. Add one on the Hiring page.';

// ---------- 2. Talent Sourcer (Lead Researcher) ----------
/** Where to look, by the place of the role. */
function channels(place) {
  const local = [[/latvia|riga|rīga/i, ['CV.lv', 'CVMarket.lv', 'NVA vacancy portal']], [/lithuania|vilnius|kaunas/i, ['CVbankas.lt', 'CV.lt']], [/estonia|tallinn|tartu/i, ['CV.ee', 'CVKeskus.ee']],
    [/germany|berlin|munich|hamburg/i, ['StepStone.de', 'Arbeitnow']], [/pakistan|lahore|karachi|islamabad/i, ['Rozee.pk']], [/remote/i, ['Himalayas', 'Jobicy']]].filter(([re]) => re.test(place)).flatMap(([, sites]) => sites);
  return ['LinkedIn (read each profile yourself)', ...(local.length ? local : ['the main local job site']), ...(/pakistan|lahore|karachi|islamabad/i.test(place) ? [] : ['EURES']), 'university alumni groups'];
}
const TITLE_SWAPS = [['Engineer', 'Developer'], ['Developer', 'Engineer'], ['Specialist', 'Officer'], ['Officer', 'Specialist'], ['Assistant', 'Coordinator'], ['Recruiter', 'Talent Specialist']];
export function talentSourcer(roles = reqs()) {
  const people = candidates().filter((c) => !c.hire).map((c) => ({ ...c, ...bestRole(c) }));
  const plans = roles.map((r) => {
    const must = r.required_skills.map((s) => (/\s/.test(s) ? `"${skill(s)}"` : skill(s)));
    const [from, to] = TITLE_SWAPS.find(([word]) => r.title.includes(word)) || [];
    const titles = from ? `("${r.title}" OR "${r.title.replace(from, to)}")` : `"${r.title}"`;
    const wide = must.length > 1 ? `${titles} AND ${must.length > 2 ? `(${must.join(' OR ')})` : must[0]}` : titles;
    const ours = people.filter((c) => c.role.id === r.id && c.score >= 50);
    return `## ${r.title}\n> ${r.id}, ${r.location}, ${plural(r.openings, 'opening')}. People on our list who fit: ${ours.length ? `${ours.length} (${ours.map((c) => c.name).join(', ')})` : 'none yet'}.\n\n` +
      `### Who to look for\nNeeded: ${and(r.required_skills.map(skill))}. ${experience(r)}.${r.nice_to_have.length ? `\nGood to have: ${and(r.nice_to_have.map(skill))}.` : ''}\n\n` +
      `### Search words\nExact search: "${r.title}" AND ${must.join(' AND ')}\nWider search: ${wide}\n\n` +
      `### Where to look\n${channels(r.location).map((c) => `- ${cap(c)}`).join('\n')}`;
  });
  const steps = `## This week\n1. Put the job ad on the job sites above.\n2. Save up to 25 people who have at least half of the needed skills. Write down where you found each one: EU data law asks you to tell them in your first message.\n3. Add them on the Hiring page. The Pipeline Manager then gives each one a score.\n4. Ask the Content Writer: "Write messages to the candidates${roles.length === 1 ? ` for ${roles[0].id}` : ''}". You check and send them.`;
  const what = roles.length === 1 ? roles[0].title : plural(roles.length, 'open role');
  const fit = people.filter((c) => c.score >= 50 && roles.some((r) => r.id === c.role.id)).length;
  const text = roles.length ? [`# Sourcing plan: ${what}\n\n${plural(openings(roles), 'opening')}. People on our list who fit: ${fit || 'none yet'}.`, ...plans, steps].join(RULE) : `# Sourcing plan\n\n${NO_ROLES} Then I plan where to find people.`;
  writeOut('sourcing_plan.md', text);
  return { task: roles.length ? `Made a sourcing plan for ${what}` : 'No open roles, so there is nothing to plan', status: 'ok', text };
}

// ---------- 3. Resume Parser ----------
function parseResume(text, file) {
  const line = (re) => (text.match(re) || [])[1]?.trim();
  const name = text.split('\n').map((s) => s.trim()).find(Boolean) || file.replace(/\.txt$/, '');
  const skills = (line(/SKILLS\s*\n(.+)/i) || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  let years = 0;
  for (const m of text.matchAll(/\((\d{4})\s*-\s*(Present|\d{4})\)/g)) years += Math.max(0, (m[2] === 'Present' ? THIS_YEAR : Number(m[2])) - Number(m[1]));
  return { name, email: line(/Email:\s*([^\s|]+)/i), phone: line(/Phone:\s*([^|\n]+)/i), location: line(/Location:\s*(.+)/i), company: line(/EXPERIENCE\s*\n[^\n]*,\s*([^,(\n]+)\(/i) || '',
    skills, education: line(/EDUCATION\s*\n(.+)/i), years_computed: years, years_claimed: Number(line(/(\d+)\s+years?\b/i)) || null, source_file: file };
}

/** What a person should check in one record: [what is wrong, what to do]. For the resume table and the audit. */
function checks(c) {
  const list = [];
  if (c.sample && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(c.email || '')) list.push([c.email ? 'The email address is not complete' : 'There is no email address', 'Ask for the right address before you write']);
  if (c.sample && !c.phone) list.push(['There is no phone number', 'Ask for it in the first message']);
  if (!c.hire && c.years_claimed && Math.abs(c.years_claimed - c.years_computed) >= 2) list.push([`The CV says ${plural(c.years_claimed, 'year')}, the dates add up to ${c.years_computed}`, 'Ask about the dates in the first call. There is often a simple reason']);
  if (!c.location) list.push(['There is no place', 'Ask where the person can work']);
  if (c.skills.length < 3) list.push([`Only ${plural(c.skills.length, 'skill')} saved, so the score says little`, 'Read the CV again and add the missing skills']);
  return list;
}
export function resumeParser() {
  const jobs = new Map(hires().map((h) => [h.candidate, { id: h.id, req: h.req, role: h.role }]));
  const list = candidatesFrom(added()).map((c) => ({ ...c, hire: jobs.get(c.id) }));
  writeOut('candidates.json', JSON.stringify(list, null, 2));
  const open = list.filter((c) => checks(c).length).length;
  const text = `# Resumes\n\n${list.length ? `${plural(list.length, 'resume')} on the list. ${open ? `${open === 1 ? '1 has' : `${open} have`} something to check.` : 'Nothing to check.'}\n\n` +
    table(['Candidate', 'Place', 'Years', 'Skills', 'Source', 'To check', 'ID'], list.map((c) => [c.name, c.location || '-', c.years_computed, c.skills.map(skill).join(', '), c.source, checks(c).map(([what]) => what).join('. ') || '-', c.id])) +
    '\n\nYears are counted from the job dates in the CV. Names are shown as initials, and email and phone are left out.' : 'There are no resumes yet. Add a candidate on the Hiring page.'}`;
  return { task: list.length ? `Read ${plural(list.length, 'resume')}${open ? `. ${open} to check` : ''}` : 'No resumes yet', status: 'ok', count: list.length, text };
}

// ---------- 4. Content Writer ----------
/** The Hiring page asks for the gross pay, and an ad in Latvia must say that it is gross. */
export const payLine = (r) => (r.pay ? `${/gross/i.test(r.pay) ? 'Pay' : 'Pay (gross)'}: ${r.pay}` : 'Pay: [gross pay per month, from and to]');
export const jobAd = (r) => `## ${r.title}\n\nCompany: [company name${inLatvia(r.location) ? ', registration number' : ''}]\nPlace: ${r.location}\nOpenings: ${r.openings}\n${payLine(r)}\nHours: [full-time or part-time]\n\n` +
  `### The work\n${r.work ? cap(r.work).replace(/([^.!?])$/, '$1.') : '[The main task, in one sentence.]'} You will work with ${and(r.required_skills.map(skill))}.\n\n` +
  `### What you need\n${bullets(r.required_skills)}\n- ${experience(r)}\n\n` +
  (r.nice_to_have.length ? `### Good to have, not required\n${bullets(r.nice_to_have)}\n\n` : '') +
  `If you have most of the needed skills, please apply.\n\n` +
  `### How to apply\nSend your CV to [email or link] by [last day]. Please leave out your photo, age and family status.\n\n` +
  `### How we choose\nWe compare every CV with the same list of skills. A person reads the result and decides. How we use and keep your data: [link to the privacy notice].`;

const LANGUAGES = ['english', 'russian', 'german', 'lithuanian', 'estonian', 'polish', 'ukrainian', 'french', 'spanish'];
/** The foreign languages an ad for a job in Latvia asks for. */
const foreign = (r) => (inLatvia(r.location) ? [...r.required_skills, ...r.nice_to_have].filter((s) => LANGUAGES.includes(s)) : []);
function adNotes(roles) {
  const asks = roles.flatMap((r) => foreign(r).map((s) => `${r.title}: you ask for ${skill(s)}. A job ad in Latvia may ask for a foreign language only if the work needs it, and must say why.`));
  return ['Fill in the parts in [square brackets].', ...(roles.some((r) => inLatvia(r.location)) ? ['An employer in Latvia must show its name, its registration number and the gross pay in the ad (Labour Law, section 32).'] : []), ...asks].map((s) => `- ${s}`).join('\n');
}

const OPENING = { LinkedIn: 'I found your profile on LinkedIn.', Referral: '[Name] suggested that I write to you.', 'Job board': 'I found your CV on [job board].', 'Company website': 'You left your details on our website.', Email: 'Thank you for sending us your CV.' };
const message = (c) => `## Message to ${c.name}\n> For ${c.role.title}. Score ${c.score}, source: ${c.source}.${c.missing.length ? ` Not in the CV, so ask about it: ${and(c.missing.map(skill))}.` : ''}\n\n` +
  `Subject: ${c.role.title}, ${c.role.location}\n\nHi [first name],\n\n${OPENING[c.source] || 'We have your CV from [where it came from].'} I am [your name] from [company name].\n\n` +
  `We are looking for a person for this job: ${c.role.title}, ${c.role.location}. I am writing because of your work with ${and(c.role.required_skills.filter((s) => c.skills.includes(s)).slice(0, 3).map(skill))}. The pay is ${c.role.pay || '[gross pay per month]'}.\n\n` +
  `Would you like a short call this week? Send me a time that suits you.\n\nIf not, tell me and I will delete your details. How we use your data: [link to the privacy notice].\n\nBest regards,\n[your name]`;

export function jdWriter(roles = reqs(), { ads = true, messages = true } = {}) {
  for (const r of roles) writeOut(`jd_${r.id}.md`, jobAd(r));
  // Messages only for people who fit one of these roles (the same limit as in the pipeline) and have no job from us yet.
  const fits = messages ? candidates().filter((c) => !c.hire).map((c) => ({ ...c, ...bestRole(c, roles) })).filter((c) => c.score >= 50).sort((a, b) => b.score - a.score) : [];
  const parts = [];
  if (ads) parts.push(!roles.length ? `# Job ads\n\n${NO_ROLES} Then I write the ad.` : `# ${roles.length === 1 ? `Job ad: ${roles[0].title}` : plural(roles.length, 'job ad')}\n\n${roles.length === 1 ? `Draft for ${roles[0].id}. It is not published.` : `Drafts for ${and(roles.map((r) => r.id))}. Nothing is published.`}\n${adNotes(roles)}`, ...roles.map(jobAd));
  if (messages) parts.push(`# ${plural(fits.length, 'message')} to candidates\n\n${fits.length ? 'Drafts only. Nothing is sent. Check each one, add the first name, and send it yourself.' : 'Nobody on the list fits yet (a score of 50 or more). Ask the Talent Sourcer for a sourcing plan.'}`, ...fits.map(message));
  const text = parts.join(RULE);
  if (messages) writeOut('outreach_drafts.md', text);
  const did = [ads && (roles.length === 1 ? `the job ad for ${roles[0].title}` : plural(roles.length, 'job ad')), messages && `${plural(fits.length, 'message')} to candidates`].filter(Boolean);
  return { task: roles.length || fits.length ? `Wrote ${and(did)}. ${did.length > 1 || roles.length > 1 || messages ? 'Drafts only, nothing was sent' : 'A draft, not published'}` : 'No open roles, so there is nothing to write', status: 'ok', messages: fits.length, text };
}

// ---------- 5. Pipeline Manager ----------
const same = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}+#]/gu, ''); // "Power-BI" is "power bi"
export function scoreCandidate(c, r) {
  const have = new Set(c.skills.map(same)); const share = (list) => list.filter((s) => have.has(same(s))).length / list.length;
  const needed = r.required_skills.length ? share(r.required_skills) : 1;
  const extra = r.nice_to_have.length ? share(r.nice_to_have) : needed; // no good-to-have list: its points go to the needed skills
  return { score: Math.round(needed * 70 + extra * 20 + (c.years_computed >= r.min_years ? 10 : 0)), missing: r.required_skills.filter((s) => !have.has(same(s))) };
}
export const bestRole = (c, roles = reqs()) => roles.map((role) => ({ role, ...scoreCandidate(c, role) })).sort((a, b) => b.score - a.score)[0] || { role: { id: '-', title: 'no open role' }, score: 0, missing: [] };

export const STAGES = ['Shortlisted', 'Screening', 'Talent pool', 'Hired'];
export function pipelineManager(only = []) {
  const roles = reqs(); const all = candidates();
  const people = !roles.length ? [] : all.filter((c) => !c.hire || roles.some((r) => r.id === c.hire.req)).map((c) => {
    const b = bestRole(c, c.hire ? roles.filter((r) => r.id === c.hire.req) : roles);
    return { ...c, ...b, stage: c.hire ? 'Hired' : b.score >= 75 ? 'Shortlisted' : b.score >= 50 ? 'Screening' : 'Talent pool' };
  }).sort((a, b) => b.score - a.score);
  const rows = people.map((c) => [c.name, c.role.id, c.score, c.stage, c.missing.map(skill).join(', '), c.source, c.company || '', c.id]);
  writeOut('pipeline.csv', [['candidate', 'best_req', 'score', 'stage', 'missing_required_skills', 'source', 'company', 'id'], ...rows].map((r) => r.map((v) => `"${v}"`).join(',')).join('\n') + '\n');
  const at = (stage) => people.filter((c) => c.stage === stage); const who = (c) => `${c.name} (${c.role.title}, ${c.score})`;
  const next = [
    ...people.filter((c) => only.includes(c.id)).map((c) => `- New: ${c.name} has ${c.score} points for ${c.role.title}. Stage: ${c.stage}.`),
    at('Shortlisted').length && `- Call first: ${and(at('Shortlisted').slice(0, 5).map(who))}.`,
    ...at('Screening').slice(0, 5).map((c) => `- Read the CV again: ${who(c)}. Not in the CV: ${and(c.missing.map(skill)) || 'nothing, but the years are short'}.`),
    at('Talent pool').length && `- Keep for later: ${and(at('Talent pool').slice(0, 5).map((c) => c.name))} (no open role fits well now).`].filter(Boolean);
  const counts = [['Shortlisted', 'shortlisted'], ['Screening', 'in screening'], ['Talent pool', 'in the talent pool'], ['Hired', 'hired']].filter(([s]) => at(s).length).map(([s, words]) => `${at(s).length} ${words}`);
  const text = `# Candidate pipeline\n\n${people.length ? `${plural(people.length, 'candidate')}: ${and(counts)}.\n\n## Do next\n${next.join('\n') || '- Nothing now.'}\n\n## All candidates\n` +
    table(['Candidate', 'Role', 'Score', 'Stage', 'Missing skills', 'Source', 'Company', 'ID'], rows.map((x) => [...x.slice(0, 4), x[4] || 'none', x[5], x[6] || '-', x[7]])) +
    `\n\nRoles: ${roles.map((r) => `${r.id} ${r.title}`).join(', ')}.\n\n## How the score works\nNeeded skills give up to 70 points, good-to-have skills up to 20, and enough years 10. From 75 points a person is shortlisted, from 50 the CV needs a closer look. Nobody is rejected automatically. You decide.` : all.length ? `${plural(all.length, 'candidate')} on the list, but no open role to compare them with. Add a role on the Hiring page.` : 'There are no candidates yet. Add one on the Hiring page.'}`;
  return { task: people.length ? `Scored ${plural(people.length, 'candidate')}: ${and(counts)}` : all.length ? 'No open roles, so nobody could be scored' : 'No candidates to score yet', status: 'ok', people, text };
}

// ---------- 6. Onboarding Coordinator ----------
/** A date that falls on a weekend moves to the Friday before. */
const workday = (day) => { const d = new Date(day + 'T00:00:00Z').getUTCDay(); return addDays(day, d === 6 ? -1 : d === 0 ? -2 : 0); };
function onboardingPlan({ name, title, start, manager, role }, welcome) {
  const now = start ? Math.round((Date.parse(today()) - Date.parse(start)) / 86400000) + 1 : null; // day 1 is the first day
  const day = (n) => (start ? `, ${dateText(n === 1 ? start : workday(addDays(start, n - 1)))}` : '');
  const part = (heading, last, items) => `## ${heading}${now !== null && now > last ? ' (should be done)' : ''}\n${items.filter(Boolean).map((s) => `- [ ] ${s}`).join('\n')}`;
  const skills = role?.required_skills.map(skill) || [];
  const where = now === null ? 'Add the start date and I can put real dates in this plan.' : now < 1 ? `${plural(1 - now, 'day')} to go.` : now > 90 ? 'The first 90 days are over.' : `Today is day ${now} of 90.`;
  return [`# First 90 days: ${name}, ${title}\n\nStart: ${start ? dateText(start) : '[start date]'}. Manager: ${manager || '[name of the manager]'}. ${where}`,
    part('Before day 1', 0, ['Contract signed by both sides, one copy for each', role && inLatvia(role.location) && 'New employee reported to the State Revenue Service (VID) before work starts', 'Workplace, equipment and accounts ready', 'One colleague chosen who answers questions: [name]', 'Welcome message sent: where to come, when, who to ask for']),
    part(`Day 1${day(1)}`, 1, ['Meet the manager and the team', 'Go through safety and the work rules', 'Test every account together', 'Agree the plan for the first week']),
    part('Days 2 to 30', 30, [skills.length ? `Finish one small, real task with ${skills.slice(0, 2).join(' or ')}` : 'Finish one small, real task', 'Meet the people they will work with every week', 'Talk with the manager once a week', `Day 30 talk${day(30)}: what is clear, what is missing, what should change?`]),
    part('Days 31 to 60', 60, ['Do the usual tasks, with help when needed', skills.length ? `Pick the weakest of these skills and practise it: ${and(skills)}` : 'Pick one skill to practise', `Day 60 talk${day(60)}: compare the work with the job ad`]),
    part('Days 61 to 90', 90, ['Do the usual tasks alone', 'Improve one thing and show it to the team', `If the contract has a trial period, decide before it ends${role && inLatvia(role.location) ? ' (in Latvia it is usually three months at most)' : ''}`, `Day 90 talk${day(90)}: agree three goals for the next three months`]),
    ...(welcome || now === null || now < 1 ? [`## Welcome message\n> Not sent. Add the missing parts and send it yourself.\n\nSubject: Your first day at [company name]\n\nHi [first name],\n\nWelcome to the team. Your first day is ${start ? dateText(start) : '[start date]'}. Please come to [address] at [time] and ask for ${manager ? `the ${manager}` : '[name of the manager]'}.\n\nYour workplace and accounts will be ready. On the first day you will meet the team and plan your first week.\n\nDo you have a question before then? Write to me.\n\nBest regards,\n[your name]`] : [])].join('\n\n');
}
/** Plans for these new hires, or for everybody hired for these roles. A role without a new hire gets a plan to fill in. */
export function onboardingCoordinator({ people = hires(), roles = null, welcome = false } = {}) {
  const list = roles ? people.filter((h) => roles.some((r) => r.id === h.req)) : people; const known = [...reqs(), ...readJson(D('job_requisitions.json'))];
  const plans = list.map((h) => ({ name: h.name, title: h.role, start: h.start, manager: h.manager, role: known.find((r) => r.id === h.req) }));
  if (roles && !list.length) plans.push(...roles.map((r) => ({ name: '[name]', title: r.title, role: r })));
  const text = plans.length ? plans.map((p) => onboardingPlan(p, welcome)).join(RULE) : '# Onboarding\n\nThere is no new hire now. When a candidate accepts, press Hire on the Hiring page and I plan the first 90 days.';
  writeOut('onboarding.md', text);
  return { task: list.length ? `Made the 90-day plan for ${and(list.map((h) => h.name))}` : plans.length ? `Made a 90-day plan for ${and(plans.map((p) => p.title))}, without a name or dates yet` : 'No new hires, so no plan was needed', status: 'ok', text };
}

// ---------- 7. HR Analyst ----------
export function hrAnalyst() {
  const { people } = pipelineManager(); const roles = reqs(); const all = candidates();
  const n = (list, stage) => list.filter((c) => c.stage === stage).length; const free = people.filter((c) => c.stage !== 'Hired');
  const share = (part) => (people.length ? `${Math.round((part / people.length) * 100)}%` : '-');
  const todo = []; const tips = [];
  for (const r of roles) {
    const mine = people.filter((c) => c.role.id === r.id); const [got, near] = [n(mine, 'Hired'), n(mine, 'Shortlisted')];
    if (got >= r.openings) tips.push(`${r.title}: every opening is filled. You can remove the role on the Hiring page.`);
    else if (got + near < r.openings) todo.push(`${r.title}: ${plural(r.openings, 'opening')}, ${got} hired, ${near} shortlisted. Ask the Talent Sourcer: "Make a sourcing plan for ${r.id}".`);
  }
  if (free.length && n(free, 'Talent pool') / free.length > 0.4) todo.push(`${n(free, 'Talent pool')} of ${plural(free.length, 'candidate')} score below 50. Look for people in other places, or check if every needed skill is really needed.`);
  const gaps = {}; for (const c of free) for (const s of c.missing) gaps[s] = (gaps[s] || 0) + 1;
  const [gap, times] = Object.entries(gaps).sort((a, b) => b[1] - a[1])[0] || [];
  if (times > 1) tips.push(`${skill(gap)} is missing most often (${times} of ${free.length} people). If a new person can learn it at work, move it to "good to have".`);
  const sources = [...new Set(people.map((c) => c.source))]; const best = (list) => (list.length ? Math.max(...list.map((c) => c.score)) : '-');
  const intro = !roles.length && !all.length ? 'There are no open roles and no candidates yet, so there is nothing to count. Add them on the Hiring page.' : !roles.length ? `${plural(all.length, 'candidate')}, but no open role. Add one on the Hiring page.`
    : `${n(people, 'Shortlisted')} of ${plural(people.length, 'candidate')} ${n(people, 'Shortlisted') === 1 ? 'is' : 'are'} shortlisted. There ${openings(roles) === 1 ? 'is' : 'are'} ${plural(openings(roles), 'opening')} in ${plural(roles.length, 'role')}.`;
  const text = `# Hiring numbers\n\n${intro}` + (!roles.length ? '' : `\n\n## What to do\n${[...todo, ...tips].map((t) => `- ${t}`).join('\n') || '- Nothing now. Every role has enough shortlisted people.'}\n\n` +
    `## Roles\n${table(['Role', 'Openings', 'Hired', 'Shortlisted', 'Screening', 'Best open score'], roles.map((r) => { const mine = people.filter((c) => c.role.id === r.id); return [`${r.title} (${r.id})`, r.openings, n(mine, 'Hired'), n(mine, 'Shortlisted'), n(mine, 'Screening'), best(mine.filter((c) => c.stage !== 'Hired'))]; }))}`) +
    (!people.length ? '' : `\n\n## Stages\n${table(['Stage', 'People', 'Share'], STAGES.map((s) => [s, n(people, s), share(n(people, s))]))}\n\n` +
    `## Sources\n${table(['Source', 'People', 'Shortlisted or hired'], sources.map((s) => { const mine = people.filter((c) => c.source === s); return [s, mine.length, n(mine, 'Shortlisted') + n(mine, 'Hired')]; }))}\n\nEach person is counted once, for the role that fits best.`);
  const kpis = { candidates: people.length, shortlisted: n(people, 'Shortlisted'), flags: todo.length };
  writeOut('hiring_numbers.md', text);
  return { task: `Counted ${plural(all.length, 'candidate')} for ${plural(roles.length, 'open role')}. ${todo.length ? `${plural(todo.length, 'problem')} to solve` : 'No problems found'}`, status: 'ok', kpis, text };
}

// ---------- 8. Compliance & Data Auditor ----------
// Words that point to age or to one gender. The Boss types titles and skills, so they are checked too.
const BIASED = [[/\b(young|youthful|energetic|recent graduate|digital native|mature)\b/i, 'points to an age'], [/\b(he\/she|his\/her|manpower|rockstar|ninja|guys)\b/i, 'can sound like it is meant for men'], [/\b\w*(salesman|chairman|foreman|craftsman|handyman|waitress|hostess|stewardess|cleaning lady|girl|boy)\b/i, 'names one gender'], [/\bnative speaker\b/i, 'can shut out people by origin']];
export function complianceAuditor() {
  const list = candidates(); const roles = reqs(); const found = []; const seen = new Map();
  for (const c of list) {
    for (const [what, todo] of checks(c)) found.push([`${c.name} (${c.id})`, what, todo]);
    const key = (c.email || `${c.name} ${c.company}`).toLowerCase();
    if (seen.has(key)) found.push([`${c.name} (${c.id})`, `Looks like the same person as ${seen.get(key)}`, 'Compare both records and remove one on the Hiring page']);
    seen.set(key, c.id);
  }
  for (const r of roles) {
    const typed = [r.title, r.work || '', ...r.required_skills, ...r.nice_to_have].join(', ');
    for (const [re, why] of BIASED) { const word = typed.match(re)?.[0]; if (word) found.push([`${r.title} (${r.id})`, `"${word}" ${why}`, 'Use a word that describes the work']); }
    for (const s of foreign(r)) found.push([`${r.title} (${r.id})`, `The ad asks for ${skill(s)}`, 'Write in the ad why the work needs it, or take it out (Labour Law, section 32)']);
    if (inLatvia(r.location) && !r.pay) found.push([`${r.title} (${r.id})`, 'The ad does not show the pay yet', 'Add the gross pay before you publish the ad (Labour Law, section 32)']);
  }
  const text = `# Data and wording check\n\n${found.length ? `${plural(found.length, 'thing')} to check.\n\n${table(['Where', 'What I found', 'What to do'], found)}` : 'No problems found.'}\n\n` +
    `## What I checked\n- ${plural(list.length, 'candidate record')}: contact details, place, skills, work years against the dates, and people who are on the list twice.\n- ${plural(roles.length, 'job ad')}: words about age, gender or origin, the pay, and foreign languages in ads for Latvia.\n\nThis is a check by fixed rules. It does not replace legal advice.`;
  writeOut('audit_report.md', text);
  return { task: `Checked ${plural(list.length, 'record')} and ${plural(roles.length, 'job ad')}. ${found.length ? `${plural(found.length, 'thing')} to check` : 'No problems found'}`, status: found.length ? 'partial' : 'ok', issues: found.length, text };
}
