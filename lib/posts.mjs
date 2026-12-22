// Writes social posts by rules: reads what the Boss asked for, picks a kind of topic, then writes up to
// 5 different drafts and shapes each one for its platform. Facts nobody gave are left as [gaps].
import { skill, cap, payLine } from '../scripts/agents.mjs';
import { and, plural } from '../dashboard/metrics.js';
import { DUE, noteOf } from './parse.mjs';

const NUMBERS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const NAMES = { linkedin: 'LinkedIn', facebook: 'Facebook', instagram: 'Instagram', tiktok: 'TikTok', twitter: 'X', tweet: 'X', tweets: 'X', 'x.com': 'X', x: 'X' };
const P = String.raw`(?:linkedin|facebook|instagram|tiktok|twitter|tweets?|x\.com|x(?=\s+(?:and|or|posts?|drafts?)\b|\s*(?:[,.]|$)))`;
const PLATFORM = new RegExp(String.raw`(?<![\w-])${P}(?![\w-])`, 'gi');
const COUNT = /\b(\d+|an?|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:[\w.-]+\s+(?:(?:and|or|,)\s+)?){0,4}?(?:posts?|scripts?|captions?|tweets?)\b/gi;

/** Is this a task for social posts? Not a job ad, not a message to candidates, not a search for people. */
export const isPost = (text) => {
  const platform = text.search(PLATFORM) >= 0;
  if (/\bjob (?:ads?|descriptions?)\b/i.test(text) && !/\b(?:posts?|scripts?|captions?|tweets?)\b/i.test(text)) return false; // an ad for a "LinkedIn Specialist" is still an ad
  if (!platform && /\bjob posts?\b/i.test(text)) return false;
  return /\bposts?\b/i.test(text) || (platform && !/\b(?:outreach|messages?|candidates?|sourc\w+|search|find|people|profiles?)\b/i.test(text));
};

/** Reads the request: how many, which platforms, about what, and which facts the Boss gave. */
export function readRequest(task) {
  const { title, description = '' } = task;
  const more = description === title ? '' : description.startsWith(title) ? description.slice(title.length) : description;
  const text = `${title}\n${more}`;
  const note = noteOf(task).match(/\b(\d+|one|two|three|four|five)\b/i); // a note after "Blocked" can change the number
  const count = note || text.match(new RegExp(COUNT.source, 'i'));
  const inText = (s) => [...new Set([...s.matchAll(PLATFORM)].map((m) => NAMES[m[0].toLowerCase()]))]; const inNote = inText(noteOf(task));
  // "3 LinkedIn and 2 Facebook posts": a number for each platform.
  const each = note || inNote.length ? [] : [...title.matchAll(new RegExp(String.raw`\b(\d+|${Object.keys(NUMBERS).join('|')})\s+(${P})`, 'gi'))].map((m) => [Number(m[1]) || NUMBERS[m[1].toLowerCase()] || 0, NAMES[m[2].toLowerCase()]]);
  const split = each.length > 1 ? each.flatMap(([k, p]) => Array(Math.min(k, 50)).fill(p)) : null;
  const platforms = split || (inNote.length ? inNote : inText(text));
  const tidy = (s) => s.replace(DUE, '').replace(/[,;]?\s*\b(?:high|low|medium) priority\b|[,;]?\s*\b(?:urgent|asap|please)\b/gi, '').replace(new RegExp(String.raw`\s*\b(?:for|on)\s+${P}(?:\s*(?:,|and|&)\s*${P})*\s*$`, 'i'), '').replace(/^[\s,.:;-]+|[\s,.:;!-]+$/g, '');
  const find = (re) => text.match(re)?.[1]; const END = String.raw`((?:[^\n.!?]|[.!?](?=\S))+)`; // a dot inside "Node.js" or a link is not the end
  const said = find(new RegExp(String.raw`\b(?:about|regarding)\s+${END}`, 'i')) || find(new RegExp(String.raw`\btopic:?\s+${END}`, 'i')) || find(/\b(?:posts?|scripts?|captions?)\s+(?:to\s+)?(?:promot\w+|announc\w+|advertis\w+|explain\w*)\s+([^\n.!?]+)/i)
    || find(new RegExp(String.raw`\b(?:posts?|scripts?|captions?)\s+(?:for|on)\s+(?!${P}(?![\w-]))([^\n.!?]+)`, 'i')) || '';
  const OFFER = /^(?:that\s+)?we\s+(?:now\s+)?(?:offer|sell|launch(?:ed)?)\s+/i;
  let topic = tidy(said).replace(OFFER, '');
  // Sentences the Boss wrote as facts: "Mention that the first call is free."
  const facts = more.replace(/\bBoss note:/g, '').split(/(?<=[.!?])\s+|\n/).map((s) => s.trim()).filter((s) => s && !/^https?:\S+$/.test(s) && !(said && s.includes(said)) && !/^(?:write|create|make|prepare|draft|post|publish|use|keep|please|topic|retry|\d+\b)/i.test(s))
    .map((s) => cap(s.replace(/^(?:also\s+)?(?:mention|say|add|include|tell(?:\s+(?:them|people|readers))?)\s*(?:that\s+|:\s*)?/i, '')).replace(/([^.!?])$/, '$1.')).slice(0, 3);
  if (/^https?:\S+$/.test(topic)) topic = 'news from us'; // only a link: it is used in the drafts
  if (topic.length > 100) topic = topic.slice(0, 100).replace(/\s+\S*$/, '');
  if (!topic && facts.length) topic = 'news from us'; // facts, but no subject
  return { url: text.match(/https?:\/\/[^\s<>"]+/)?.[0].replace(/[.,;)]+$/, ''), n: split ? split.length : count ? (/^\d+$/.test(count[1]) ? Number(count[1]) : NUMBERS[count[1].toLowerCase()]) : 1, split: Boolean(split), called: text.match(/\b(?:called|named)\s+([A-Z][^\n.,!?]{1,40})/)?.[1].trim() || '', platforms: platforms.length ? platforms : ['LinkedIn'], topic, facts, offered: OFFER.test(said.trim()) };
}

// Real, general advice. Each list can stand alone.
const TIPS = [
  [/interview/i, ['Read the job ad again and mark the three skills it names first.', 'Prepare one short example from your own work for each skill.', 'Write down two questions for the employer: one about the work, one about the team.', 'Check the place, the time and the name of the person you will meet.', 'Afterwards, send a short message and say which part of the job interests you.']],
  [/\bcvs?\b|resume/i, ['Put the skills from the job ad near the top, if you have them.', 'Write what changed because of your work, not only your duties.', 'Give the month and year for every job, so nobody has to guess.', 'Keep it to one or two pages.', 'Leave out your photo, age and family status. They say nothing about skill.']],
  [/remote|home office|hybrid/i, ['Agree on the hours when everyone can be reached.', 'Write decisions down in one place that the whole team can find.', 'Start the week with three short lists: done, next, stuck.', 'Give every new person one colleague they can ask anything.', 'Plan a clear end to the working day.']],
  [/onboard|first (?:day|week|90)|new (?:hire|employee|colleague)/i, ['Prepare the workplace and all accounts before day 1.', 'Choose one colleague who answers questions.', 'Give one small, real task in the first week.', 'Talk after 30, 60 and 90 days: what works, what is missing?', 'Check that the work is what the job ad promised.']],
  [/bias|fair|divers|inclusi|equal/i, ['Describe the work, not the person.', 'Ask only for skills the job really needs.', 'Take out words about age or gender.', 'Ask every candidate the same questions.', 'Let a second person read the ad before it goes out.']],
  [/hiring|recruit|job ads?\b|employer|candidate/i, ['Write down the skills the job needs before you write the ad.', 'Make two lists: needed, and good to have.', 'Show the pay in the ad.', 'Compare every CV with the same list.', 'Plan the first 90 days before you make an offer.']],
];

// One draft = its angle, the first line, up to 5 more lines, a last line, and what to show in a picture or video.
const lower = (s) => (/^[A-Z][a-z ]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);
const MONEY = /\b(free|price|costs?|pay|salary|eur|euros?)\b|€/i;
const KINDS = {
  role: ({ role: r, facts }) => {
    const pay = facts.find((f) => MONEY.test(f)) || `${payLine(r)}.`; const other = facts.filter((f) => f !== pay);
    return [
      ['the job', `We are hiring: ${r.title}, ${r.location}.`, [`You will work with ${and(r.required_skills.slice(0, 4).map(skill))}.`, r.min_years ? `We ask for ${plural(r.min_years, 'year')} or more of similar work.` : 'You do not need earlier experience.', ...other.slice(0, 1), pay], 'Read the full ad and apply: [link]', 'the place where this person will work'],
      ['the skills', `Do you work with ${and(r.required_skills.slice(0, 2).map(skill))}?`, [`Then look at this job: ${r.title}, ${r.location}.`, 'You do not need every skill in the ad. If you have most of them, please apply.'], 'See all details and the pay: [link]', 'the tools of the job on a desk'],
      ['how we choose', 'What happens after you send us your CV?', ['1. We compare it with the skills in the ad. Everyone gets the same check.', '2. A person reads the result and decides.', '3. You get an answer by [date].'], `Open now: ${r.title}, ${r.location}. [link]`, 'three cards with the numbers 1, 2 and 3'],
      ['questions and answers', `Three short answers about our ${r.title} job.`, [`Where? ${r.location}.`, `How much experience? ${r.min_years ? `${plural(r.min_years, 'year')} or more` : 'None needed'}.`, `What does it pay? ${pay.replace(/^Pay(?: \(gross\))?: /, '')}`], 'What else do you want to know?', 'the question in large letters'],
      ['share it', `Do you know a good ${r.title}?`, [`We have ${plural(r.openings, 'opening')}: ${r.location}.`, `The person needs ${and(r.required_skills.slice(0, 3).map(skill))}.`], 'Send them the full ad: [link]', 'two colleagues talking'],
    ];
  },
  service: ({ name, facts }) => [
    ['the news', `New from us: ${name}.`, facts.length ? facts : ['[What it does, in one sentence.]', 'It is for [who it helps].'], 'See how it works: [link]', 'the person who runs the service'],
    ['the problem', 'Which HR task takes most of your week?', ['Job ads? CVs? Payroll? Plans for new people?', `We have something new for this: ${name}.`], 'Tell us your answer in the comments.', 'a full desk, then an empty one'],
    ['how we work', 'How we help a company hire, in three steps.', ['1. You tell us the job and the skills it needs.', '2. We write the ad, look for people and compare every CV with the same list of skills.', '3. You choose who to meet. We plan the first 90 days of the new person.'], `And now also: ${name}. [link]`, 'three cards with the numbers 1, 2 and 3'],
    ['who it is for', `Is ${name} right for you?`, ['Yes, if [the situation it helps with].', 'Not yet, if [when it does not fit].', ...facts.slice(0, 1)], 'Not sure? Send us a message and describe your situation.', 'two lists side by side: yes and not yet'],
    ['the price question', 'The first question we expect: what does it cost?', [facts.find((f) => MONEY.test(f)) || '[The price, or how it is worked out.]', `What you get: ${name}, with [two or three things].`], 'What would you ask next?', 'the question in large letters'],
  ],
  event: ({ name, when, facts }) => [
    ['the invitation', `Join us: ${name}, ${when}.`, ['Place: [address or link]. Start: [time].', facts[0] || '[What people will learn or get, in one sentence.]'], 'Save your place: [link]', 'the place, or a photo from an earlier event'],
    ['how to prepare', `Coming to ${name}? Three things help.`, ['1. One question you want answered.', '2. A short CV, if you are looking for work.', '3. Ten free minutes at the end to talk.'], `Save this post for ${when}.`, 'a bag being packed'],
    ['who you will meet', `Who will you meet at ${name}?`, ['[Name of the person], [their job]. Ask about [their subject].', ...facts.slice(0, 1)], `See you there: ${when}.`, 'the person who will be there'],
    ['your question', 'What do you want to ask an HR team?', [`Write your question here. We will answer it at ${name}.`], `${cap(when)}, [address or link].`, 'a hand writing a question'],
    ['the reminder', `${cap(when)}: ${name}.`, ['Start: [time]. Place: [address or link].', facts.find((f) => MONEY.test(f)) || 'Price: [free, or the price].'], 'Bring a colleague.', 'a calendar with the day marked'],
  ],
  tips: ({ name, raw, tips, facts }) => [
    ['three tips', `${name}: three things that help.`, [tips[0], tips[2], tips[4]].map((t, i) => `${i + 1}. ${t}`), 'Which one do you do already?', 'you, counting on your fingers'],
    ['one small step', `${name}: one small step for today.`, [tips[1], ...facts.slice(0, 1)], 'Try it, then tell us how it went.', 'someone doing this step'],
    ['easy to forget', `${name}: the part that is easy to forget.`, [tips[3], ...facts.slice(1, 2)], 'What do you always check?', 'a list with one open box'],
    ['a list to save', `${name}: a list to save.`, tips.map((t) => `- ${t}`), 'Save it for the day you need it.', 'the list, one line at a time'],
    ['your turn', /\btips$/i.test(raw) ? `${name}: what is yours?` : `What is your best advice on ${raw}?`, [`Ours: ${lower(tips[0])}`], 'Write yours in the comments.', 'colleagues, one sentence each'],
  ],
  idea: ({ name, raw, facts }) => [
    ['three points', `${name}: three short points.`, [0, 1, 2].map((i) => `${i + 1}. ${facts[i] || `[Your ${['first', 'second', 'third'][i]} point.]`}`), 'Do you agree?', 'you, counting on your fingers'],
    ['an example', `${name}: one example from our work.`, ['[What happened, in two sentences.]'], 'Have you seen this too?', 'the place where it happened'],
    ['the other side', `${name}: the other side.`, ['[One good reason to see it differently.]', '[Your answer to it.]'], 'What do you think?', 'two people who do not agree'],
    ['one step', `${name}: one thing to try this week.`, ['[A small step that people can take.]'], 'Try it, then tell us how it went.', 'someone doing this step'],
    ['your turn', 'We would like to hear your view.', [`The subject: ${raw}.`], 'Write one sentence in the comments.', 'the question in large letters'],
  ],
  news: ({ name, raw, facts }) => [
    ['the short version', `${name}: the short version.`, facts.length ? facts : ['[What is new, in one sentence.]', '[What changes for the reader.]'], 'Questions? Write them below.', 'the thing the news is about'],
    ['the reason', `${name}: why we are doing this.`, [...facts.slice(0, 1), '[The reason, in one sentence.]'], 'What would you do in our place?', 'the person who decided it'],
    ['the people', `${name}: meet the person behind it.`, ['[Name of the person], [their job].', 'In their own words: "[one sentence from them]"'], 'Say hello in the comments.', 'that person at work'],
    ['three facts', `${name} in three facts.`, [0, 1, 2].map((i) => `${i + 1}. ${facts[i] || '[Fact]'}`), 'Read more: [link]', 'three cards with the numbers 1, 2 and 3'],
    ['a question', `One question about ${raw}.`, ['[A question that people can answer in one line.]'], 'We read every answer.', 'the question in large letters'],
  ],
  greeting: ({ name, facts }) => [
    ['thank you', `${name}: a short thank you.`, ['Thank you to everyone who worked with us this year.', facts[0] || 'You can reach us again from [day and month].'], 'We wish you a calm holiday.', 'your team together'],
    ['opening days', `${name}: when you can reach us.`, [facts[0] || 'Our last working day is [day and month]. We are back on [day and month].'], 'For urgent questions: [contact].', 'a calendar with the days marked'],
    ['a look back', 'One thing we learned this year.', ['[One sentence about what you do differently now.]'], 'What did you learn?', 'a photo from this year'],
    ['the people', 'Behind every message from us there is a person.', ['This year it was [names].'], `${name} is a good moment to say thank you to them.`, 'the people, one by one'],
    ['a question', 'What was the best day of your working year?', ['Ours: [one sentence].'], 'Tell us about yours.', 'the question in large letters'],
  ],
};

const TAGS = { role: '#Jobs #Hiring', service: '#HR #Hiring', event: '#HR #Careers', tips: '#HR #Careers', idea: '#HR #Work', news: '#HR', greeting: '#HR' };
const plain = (line) => line.replace(/^(?:\d\. |- )/, '');
const seconds = (words) => Math.max(3, Math.ceil(words.split(/\s+/).length / 2.5)); // calm speech: 2 or 3 words a second
const xLength = (s) => s.replace(/\[link\]|https?:\/\/\S+/g, 'x'.repeat(23)).length;    // X counts every link as 23

const inProfile = (s) => s.replace(/[.:]? ?\[link\]/, '. The link is in our profile.'); // Instagram and TikTok show no links in a text

// The same draft, written the way each platform is read.
const SHAPE = {
  LinkedIn: (d) => ({ text: [d.hook, d.lines.join('\n'), d.end, d.tags].join('\n\n') }),
  Facebook: (d) => ({ text: [`${d.hook} ${plain(d.lines[0])}`, d.lines.slice(1).map(plain).join(' '), d.end].filter(Boolean).join('\n\n') }),
  Instagram: (d) => ({ note: `Picture: ${d.show}.`, text: [d.hook, d.lines.slice(0, 2).map(plain).join('\n'), inProfile(d.end), d.tags].join('\n\n') }),
  X: (d) => {
    let k = d.lines.length; const text = () => [d.hook, ...d.lines.slice(0, k).map(plain), d.end].join(' ');
    while (k && xLength(text()) > 280) k--; // the last lines go first
    return { note: `${xLength(text())} of 280 characters.`, text: text() };
  },
  TikTok: (d) => {
    let at = 0; const say = [d.hook, ...d.lines.map(plain), inProfile(d.end)];
    const rows = say.map((s, i) => { const from = at; at += seconds(s); return `${from}-${at} s\nSay: ${s}\nShow: ${i === 0 ? d.show : i === say.length - 1 ? 'you, looking at the camera' : 'the same words as text on the screen'}`; });
    return { note: `Video script, about ${at} seconds.`, text: `${rows.join('\n\n')}\n\nCaption: ${d.hook} ${d.tags.toLowerCase()}` };
  },
};

/** Which kind of topic is this, and which real data belongs to it? */
function plan({ topic, facts, offered, called }, roles) {
  const low = topic.toLowerCase(); const name = cap(topic) || '[the subject]'; const base = { name, raw: topic, facts };
  const named = roles.filter((r) => low.includes(r.title.toLowerCase()) || low.includes(r.id.toLowerCase()));
  if (roles.length && (!topic || named.length || /\b(?:open|our|new|free)\s+(?:roles?|jobs?|positions?|openings?)\b|\bvacanc|\b(?:we are|now) hiring/i.test(topic))) return { ...base, kind: 'role', roles: named.length ? named : roles };
  const other = topic.match(/^(?:(?:our|the|an?)\s+)?(?:(?:new|open)\s+)?(.{3,40}?)\s+(?:job|role|position|vacancy)$/i) || topic.match(/^(?:hiring|looking for)\s+(?:an?|one)\s+(.{3,40})$/i);
  if (other) return { ...base, kind: 'role', roles: [{ id: '', title: cap(other[1]), location: '[place]', min_years: '[number]', required_skills: ['[first skill]', '[second skill]'], openings: 1 }] };
  if (/christmas|new year|easter|holidays?\b|midsummer/i.test(topic)) return { ...base, kind: 'greeting', name: cap(topic.replace(/\s*\b(?:greetings?|wishes|card|message)\b/gi, '')) };
  if (/\b(?:job|career|trade)s?\s+fair\b|\b(?:event|webinar|workshop|open day|meetup|conference)\b/i.test(topic)) {
    const day = topic.match(/\b(?:on\s+)?((?:(?:mon|tues|wednes|thurs|fri|satur|sun)day,?\s*)?\d{1,2}(?:st|nd|rd|th)?\s+(?:january|february|march|april|may|june|july|august|september|october|november|december)(?:\s+\d{4})?|(?:mon|tues|wednes|thurs|fri|satur|sun)day)\b/i);
    return { ...base, kind: 'event', name: topic.replace(day?.[0] || /$^/, '').replace(/\s+(?:on|at)?\s*$/, '').trim(), when: day?.[1] || '[day and month]' };
  }
  if (!/^(?:how|why|what|when)\b/i.test(topic) && (offered || /\b(?:service|product|offer|package|subscription|discount)s?\b/i.test(topic) || (/\b(?:our|new|free)\b/i.test(topic) && /\b(?:support|advice|consult\w*|course|training|tool|app|plan|check|audit)s?\b/i.test(topic)))) {
    const own = topic.replace(/^(?:our|the|my|an?)\s+/i, '').replace(/^(?:brand[- ])?new\s+/i, '');
    return { ...base, kind: 'service', name: /^(?:service|product|offer|package|tool|app|course)s?$/i.test(own) ? called || `[${own.toLowerCase().replace(/s$/, '')} name]` : own };
  }
  const tips = TIPS.find(([re]) => re.test(topic))?.[1];
  if (tips) return { ...base, kind: 'tips', tips };
  return { ...base, kind: /^(?:how|why|what|when|\d+)\b|\b(?:tips|advice|ideas)\b/i.test(topic) ? 'idea' : 'news' };
}

export function writePosts(task, roles) {
  const ask = readRequest(task); const { n, platforms } = ask;
  if (n > 5 || n < 1) return { wrong: n };
  const p = plan(ask, roles);
  const drafts = Array.from({ length: n }, (_, i) => {
    const [angle, hook, lines, end, show] = KINDS[p.kind]({ ...p, role: p.roles?.[i % p.roles.length] })[i];
    const platform = platforms[i % platforms.length];
    const { note, text } = SHAPE[platform]({ hook: cap(hook), lines: lines.filter(Boolean), end, show, tags: TAGS[p.kind] });
    return `## Draft ${i + 1}, ${platform}: ${angle}\n${note ? `> ${note}\n` : ''}\n${ask.url ? text.replaceAll('[link]', ask.url) : text}`;
  });
  const gaps = [...new Set(drafts.join('\n').match(/\[[^\]\n]+\]/g) || [])];
  const topic = p.kind === 'role' ? (p.roles.length === 1 ? `the ${p.roles[0].title} job` : 'our open roles') : ask.topic || 'our open roles';
  const used = [...new Set(platforms.slice(0, n))]; const platform = and(used);
  const intro = `# ${plural(n, 'post draft')}: ${topic}\n\nNothing is published. Check each draft, post it yourself, then add the link to this task.` +
    (gaps.length ? `\nTo fill in: ${gaps.map((g) => lower(g.slice(1, -1).replace(/\.$/, ''))).join('; ')}.\nWrite these facts in the task next time and I will use them.` : '') +
    (p.kind === 'role' && p.roles.some((r) => /latvia|riga|rīga/i.test(r.location)) ? '\nFor a job in Latvia, show the name of the employer and the gross pay in the post too.' : '');
  return { n, platform, counts: ask.split ? and(used.map((p) => `${platforms.filter((x) => x === p).length} ${p}`)) : platform, topic, output: [intro, ...drafts].join('\n\n---\n\n') };
}
