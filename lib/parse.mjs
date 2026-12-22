// Reads the Boss's words: small spelling mistakes, the period of a question, and tasks (who, what, how urgent, by when).
import { EMPLOYEES, today, addDays, weekStart, findEmployee, realDay } from '../dashboard/metrics.js';

// ---------- Spelling ----------
const WORDS = new Set(`assign assigned task tasks project projects running blocked queued completed complete finished finish overdue deadline priority urgent employee employees employer candidate candidates
  shortlisted shortlist average yesterday tomorrow today week month published publish posts leads status report summary content write writes writer talent source sources sourcer resume resumes parse parses parsed parser
  pipeline manage manager onboarding coordinator analyse analyst compliance auditor working`.split(/\s+/));
const squeeze = (w) => w.replace(/(.)\1+/g, '$1');
/** One letter wrong, missing, extra, doubled or swapped. */
function near(a, b) {
  if (squeeze(a) === squeeze(b)) return true;
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  let j = 0; while (j < Math.min(a.length, b.length) - i && a.at(-1 - j) === b.at(-1 - j)) j++;
  const x = a.slice(i, a.length - j); const y = b.slice(i, b.length - j);
  return (b.length > 5 && x.length < 2 && y.length < 2) || (x.length === 2 && y === x[1] + x[0]);
}
const correct = (w) => (WORDS.has(w) || (w.endsWith('s') && WORDS.has(w.slice(0, -1))) ? w : [...WORDS].find((x) => near(w, x)) || w);
/** The text in small letters without simple mistakes ("taks", "runing"). Only for understanding, never for titles. */
export const understand = (text) => text.toLowerCase().replace(/[’`]/g, "'").replace(/[a-z]{4,}/g, correct);

// ---------- Periods ----------
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const PERIODS = [['yesterday', /yesterday/], ['lastweek', /(last|previous|past) week|week before/], ['week', /week|(last|past) (7|seven) days/], ['lastmonth', /(last|previous|past) month/], ['month', /month/], ['all', /in total|so far|all.?time|\bever\b|altogether|overall|since the start/]];
export const PERIOD_WORDS = /\b(today|(?:the )?day before yesterday|yesterday|(this|last|previous|past) (week|month)|in total|so far|overall|(?:on |last )?(?:sun|mon|tues|wednes|thurs|fri|satur)day|(?:on )?(?:\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[./-]\d{1,2}[./-]\d{4}))\b/gi;
/** The period a question is about, or `otherwise` when it names none. */
export function periodOf(q, otherwise = 'today', now = new Date()) {
  const date = realDay(q.match(/\b(?:\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[./-]\d{1,2}[./-]\d{4})\b/)?.[0]); if (date) return date;
  if (/day before yesterday/.test(q)) return addDays(today(now), -2);
  const said = q.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${MONTHS.join('|')})[a-z]*\\b|\\b(${MONTHS.join('|')})[a-z]*\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`));
  if (said) { const t = today(now); const make = (year) => realDay(`${year}-${MONTHS.indexOf(said[2] || said[3]) + 1}-${said[1] || said[4]}`); const day = make(t.slice(0, 4)); if (day) return day > t ? make(Number(t.slice(0, 4)) - 1) || day : day; }
  const name = q.match(/\b((?:sun|mon|tues|wednes|thurs|fri|satur)day)\b/)?.[1];
  if (name) { const t = today(now); return addDays(t, -(((new Date(t).getUTCDay() - DAYS.indexOf(name) + 7) % 7) || 7)); }
  return PERIODS.find(([, re]) => re.test(q))?.[0] || (/\btoday\b/.test(q) ? 'today' : otherwise);
}

/** A period the counting does not know, such as "since Monday" or "in November". Then the answer says so. */
export const unknownPeriod = (q) => /\bsince (?!the start|when)\w+|\b(?:last|past|previous) (?!7 days|seven days)(?:\d+|two|three|four|five|six|few|couple of) (?:days?|weeks?|months?)\b|\b(?:this|last|previous|past) (?:year|quarter|weekend)\b|\b(?:in|during) (?:january|february|march|april|may|june|july|august|september|october|november|december)\b(?! \d)|\btwo weeks ago\b|\b\w+ (?:days|weeks|months) ago\b/.test(q);

// ---------- Follow-ups ----------
const STATUS = /\b(?:blocked|overdue|running|queued|completed|pending)\b/gi;
/** Completes "and yesterday?", "and overdue?" or "and the HR Analyst?" with the question before it. What is new replaces what was there. */
export function join(base, next, roles = []) {
  let b = base.replace(/[?!\s]+$/, ''); const n = understand(next); const names = (s) => roles.filter((t) => s.toLowerCase().includes(t.toLowerCase()));
  if (findEmployee(n)) b = EMPLOYEES.reduce((t, e) => t.replace(new RegExp(e.name, 'ig'), ''), understand(b));
  if (periodOf(n, '')) b = b.replace(PERIOD_WORDS, '');
  if (n.match(STATUS)) b = b.replace(STATUS, '');
  if (names(n).length) for (const t of names(b)) b = b.replace(new RegExp(`\\bfor (?:the )?${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'ig'), '');
  return `${b.replace(/\s+/g, ' ').trim()} ${next.replace(/^\s*(?:and what about|what about|how about|same for|and|also)\s*/i, '').replace(/^how many\s+/i, '')}`;
}

// ---------- Tasks ----------
const MONTH = `(?:${MONTHS.join('|')})[a-z]*`; const WEEKDAY = `(?:${DAYS.join('|')})`;
const TIME = '(?:\\s+(?:at\\s+)?\\d{1,2}(?::\\d{2}(?:\\s?[ap]m)?|\\s?[ap]m)|\\s+at\\s+\\d{1,2})?';
const DATE = `(?:the\\s+)?day\\s+after\\s+tomorrow|(?:the\\s+)?end\\s+of\\s+next\\s+(?:week|month)|the\\s+\\d{1,2}(?:st|nd|rd|th)(?!\\s+(?:of\\s+)?${MONTH})|\\d{4}-\\d{1,2}-\\d{1,2}|\\d{1,2}-\\d{1,2}-\\d{4}|\\d{1,2}[./]\\d{1,2}(?:[./]\\d{4})?|\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}(?:\\s+\\d{4})?|${MONTH}\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?|(?:this\\s+|next\\s+)?${WEEKDAY}|in\\s+(?:\\d+|a|one|two|three)\\s+(?:days?|weeks?)|next\\s+week`;
/** "due tomorrow", "by Friday", "in 3 days" ... */
export const DUE = new RegExp(`[,;]?\\s*\\b(?:due|deadline|by|before|until)\\b:?\\s*(?:is\\s+|date\\s+)?(?:on\\s+)?(today|tonight|tomorrow|(?:the\\s+)?end\\s+of\\s+(?:the\\s+|this\\s+)?(?:day|week|month)|this\\s+week|${DATE})\\b${TIME}|[,;]?\\s*\\b(?:for\\s+|on\\s+)(${DATE})${TIME}\\s*[.!]*$|[,;]?\\s*\\b(?:for\\s+)?((?:the\\s+)?day\\s+after\\s+tomorrow|today|tonight|tomorrow|in\\s+(?:\\d+|a|one|two|three)\\s+(?:days?|weeks?)|asap|as soon as possible)${TIME}\\s*[.!]*$`, 'i');

/** The deadline in a sentence as YYYY-MM-DD, or ''. */
export function parseDeadline(text, now = new Date()) {
  const m = text.trim().match(DUE); const s = (m?.[1] || m?.[2] || m?.[3] || '').toLowerCase().replace(/^the\s+/, ''); const t = today(now);
  if (!s) return '';
  if (/^(today|tonight|as|end of.*day)/.test(s)) return t;
  if (s === 'tomorrow') return addDays(t, 1);
  if (/^day\s+after/.test(s)) return addDays(t, 2);
  const nextMonth = addDays(addDays(t.slice(0, 8) + '28', 4).slice(0, 8) + '01', 0);
  if (/^end\s+of\s+next\s+week/.test(s)) return addDays(weekStart(t), 11);
  if (/^end\s+of\s+next\s+month/.test(s)) return addDays(addDays(nextMonth.slice(0, 8) + '28', 4).slice(0, 8) + '01', -1);
  if (/^\d{1,2}(?:st|nd|rd|th)$/.test(s)) { const n = parseInt(s, 10); const day = realDay(`${t.slice(0, 8)}${n}`); return day && day >= t ? day : realDay(`${nextMonth.slice(0, 8)}${n}`); }
  if (/^\d{4}-/.test(s) || /^\d+-\d+-\d{4}$/.test(s)) return realDay(s);
  if (/^in/.test(s)) { const [, n, unit] = s.match(/in\s+(\w+)\s+(day|week)/); return addDays(t, ({ a: 1, one: 1, two: 2, three: 3 }[n] || Number(n)) * (unit === 'week' ? 7 : 1)); }
  if (/month/.test(s)) return addDays(addDays(t.slice(0, 8) + '28', 4).slice(0, 8) + '01', -1);
  if (/this|end of/.test(s) && /week/.test(s)) { const friday = addDays(weekStart(t), 4); return friday < t ? addDays(friday, 2) : friday; }
  if (/next\s+week/.test(s)) return addDays(weekStart(t), 7);
  const day = DAYS.findIndex((d) => s.includes(d));
  if (day >= 0) return addDays(t, ((day - new Date(t).getUTCDay() + 7) % 7) || 7);
  const month = MONTHS.findIndex((x) => s.includes(x)) + 1; const n = s.match(/\d+/g).map(Number);
  const [d, mo, y] = month ? [n[0], month, n[1]] : n;
  const date = (year) => `${year}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const found = realDay(date(y || t.slice(0, 4))); return found && !y && found < t ? realDay(date(Number(t.slice(0, 4)) + 1)) : found;
}
/** The Boss gave a deadline, but it is no date we can read ("due 32.12.2026", "due next month"). */
export const unreadDeadline = (text) => !parseDeadline(text) && /\b(?:due|deadline|until)\b:?\s+(?!to\b|dates?\b)(?:is\s+|on\s+|by\s+)*(?:\d|next\b|this\b|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)|\bby\s+(?:\d+[./-]|next\b)|\b(?:due|deadline|until|by)\b:?\s+(?:on\s+)?(?:the\s+)?(?:yesterday\b|end\b|\d{1,2}(?:st|nd|rd|th)\b)/i.test(text);
/** What the Boss wrote when a blocked task was started again (the newest note). It counts more than the old words of the task. */
export const noteOf = (task) => (task.description || '').split('\nBoss note: ').slice(1).at(-1)?.trim() || '';
export const parsePriority = (text) => (/\b(urgent|asap|as soon as possible|high priority|priority:? high)\b/i.test(text) ? 'High' : /\blow priority|priority:? low\b/i.test(text) ? 'Low' : 'Medium');

const NAMES = EMPLOYEES.map((e) => e.name).join('|') + '|sourcer|parser|writer|analyst|auditor|coordinator';
const VERBS = '(?:re)?write|draft|prepare|make|create|(?:re)?score|rank|parse|check|audit|review|plan|schedule|report|count|analy[sz]e|update|extract|find';
const POLITE = "(?:(?:ok|okay|and|also|then|now|please|pls|kindly|hi|hello|hey|can you|could you|would you|will you|(?:i|we) (?:want|need|would like) you to)[,\\s]+)*";
const EXPLICIT = new RegExp(`^\\s*${POLITE}(?:(?:assign|create|add|give(?! (?:me|us)\\b)|make|set up)\\b[^?]*\\btask\\b|(?:a\\s+)?new task\\b|task (?:for|to)\\b|(?:assign|give|ask|tell|have|get|let)\\s+(?:(?:to|the|our|my)\\s+)*(?:${NAMES})\\b|@?(?:to\\s+)?(?:the\\s+)?(?:${NAMES})\\s*(?::|,?\\s*(?:please\\s+|can you\\s+|could you\\s+)?(?:${VERBS})\\b))`, 'i');
const ORDER = new RegExp(`^\\s*${POLITE}(?:(?:${VERBS})\\b|(?:(?:i|we) )?(?:need|want)\\b)`, 'i');
/** Without the "1." or "-" of a list. */
const item = (text) => text.replace(/^\s*(?:\d+[.)]|[-*•])\s+/, '');
/** Clear: "assign a task ...", "ask the Content Writer to ...". */
export const wantsTask = (text) => { const t = item(fixNames(text)); return EXPLICIT.test(t) && !asks(t); };
/** "Can you check which tasks are blocked?" and "Have the Content Writer finished?" sound like work, but they are questions. */
const ASKS = [
  new RegExp(`^\\s*${POLITE}(?:check|find out|tell me|report|show(?: me)?|list|see|look|count|let me know)\\b[^:]*?\\b(?:which|how many|what|who|whether|if)\\b.*\\b(?:tasks?|projects?|blocked|overdue|running|queued|done|completed|finished|working|candidates?|leads?|employees?|team)\\b`, 'i'),
  new RegExp(`^\\s*${POLITE}(?:(?:has|had|did|does|is|are|was|were)\\s+(?:the\\s+)?(?:${NAMES}|everyone|everybody|team|you|we)\\b|have\\s+(?:the\\s+)?(?:${NAMES}|everyone|everybody|team|you|we)\\s+(?:already\\s+|all\\s+)?(?:\\w+ed|done|written|made|sent|read|found|begun|got)\\b)`, 'i'),
  new RegExp(`^\\s*${POLITE}(?:ask|tell)\\s+(?:the\\s+)?(?:${NAMES})\\s+(?:how many|which|what|whether|if|who)\\b`, 'i'),
  new RegExp(`^\\s*${POLITE}(?:tell|give|say)\\b.*\\b(?:thanks?|thank you|well done|good job|great job)\\W*(?:for\\b.*|from me\\W*)?$`, 'i'),
  new RegExp(`^\\s*${POLITE}(?:give|assign|move|pass)\\s+(?:the\\s+)?task[\\s#-]*\\d`, 'i'),
  new RegExp(`^\\s*${POLITE}(?:(?:create|make|write|give|prepare|show|do|get)\\s+)(?:me\\s+)?(?:an?\\s+|the\\s+)?(?:daily|weekly|monthly|status|team|today's|this week's)\\s+(?:status\\s+)?(?:report|summary|overview)\\W*(?:please\\W*)?$`, 'i'),
];
// "Write me a summary of today", "Check on the Content Writer", "Count the tasks": the live numbers are the answer, not a document.
const READS = [
  new RegExp(`^\\s*${POLITE}(?:(?:i|we) (?:need|want)\\s+|(?:write|make|create|prepare|report|count|check|review|get|give|show|send|do)\\s+)(?:me\\s+)?(?:on\\s+)?(?:an?\\s+|the\\s+)?(?:\\w+\\s+)?(?:status|summary|overview|number|list|report|work|progress)\\s+(?:of|about|on|from|for)\\b.*\\b(?:tasks?|team|employees?|today|yesterday|(?:this|last) (?:week|month)|posts? published|candidates?|${NAMES})\\b`, 'i'),
  new RegExp(`^\\s*${POLITE}check\\s+(?:up\\s+)?(?:on\\s+)?(?:the\\s+)?(?:${NAMES})\\W*$`, 'i'),
  new RegExp(`^\\s*${POLITE}count\\s+(?:(?:all|the|my|our)\\s+)*(?:\\w+\\s+)?(?:tasks?|employees|posts?|leads)\\b`, 'i'),
];
const asks = (text) => ASKS.some((re) => re.test(text)) || (!/\bposts?\b(?! (?:published|written))/i.test(text.replace(/^\W*count\b.*/i, '')) && READS.some((re) => re.test(text)));
/** Possible: "write 3 posts ...", "I need ...". It becomes a task only when an employee can do it. */
export const soundsLikeWork = (text) => ORDER.test(item(text)) && !asks(item(text));
/** "Due Friday: write 2 posts" becomes "write 2 posts, due Friday". */
const FIRST_DUE = new RegExp(`^\\s*((?:due|by|before|until)\\s+(?:on\\s+)?(?:today|tonight|tomorrow|${DATE}))\\s*[:,]?\\s+(.+)$`, 'is');
export const dueLast = (text) => { const m = text.match(FIRST_DUE); return m && (soundsLikeWork(m[2]) || wantsTask(m[2])) ? `${m[2].replace(/[\s.]+$/, '')}, ${m[1]}` : text; };

// Words of names and dates are corrected in the task text; every other word stays as the Boss wrote it.
const NAME_WORD = /^(content|writer|talent|sourcer|resume|parser|pipeline|manager|onboarding|coordinator|analyst|compliance|auditor|tomorrow|today|task|assign)$/;
const fixNames = (text) => text.replace(/[A-Za-z]{4,}/g, (w) => { const c = correct(w.toLowerCase()); return c !== w.toLowerCase() && NAME_WORD.test(c) ? c : w; });
const LEAD = new RegExp(`^\\s*(?:\\d+[.)]\\s*)?@?(?:(?:ok|okay|and|also|then|now|please|pls|kindly|hi|hello|hey|can|could|would|will|you|i|we|want|need|like|to|for|the|our|my|an?|one|new|another|tasks?|assign|create|add|give|ask|tell|have|get|let|set|up|${NAMES})\\b[\\s,]*)+(?:[:-](?!//)\\s*)?`, 'i');
const TAIL = new RegExp(`(?:,?\\s*(?:and\\s+)?(?:assign|give|send|pass)\\s+(?:it|this|that|them))?\\s*\\b(?:to|for)\\s+(?:the\\s+)?(?:${NAMES})\\s*$`, 'i');

/** One sentence to one task. `agent` is null when no employee is named. */
export function parseTask(input, fallbackAgent = null, now = new Date()) {
  const text = fixNames(input).trim(); const lead = text.match(LEAD)?.[0] || '';
  let what = text.slice(lead.length).replace(DUE, '').replace(/[,;]?\s*\b(?:with\s+)?(?:high|low|medium) priority\b|[,;]?\s*\bpriority:? (?:high|low|medium)\b|[,;]?\s*\b(?:urgent|asap|as soon as possible)\b/gi, '').replace(/\s+/g, ' ').replace(/^[\s,.;:-]+|[\s,.;:?-]+$/g, '');
  const agent = findEmployee(lead) || (TAIL.test(what) ? findEmployee(what.match(TAIL)[0]) : null);
  what = what.replace(TAIL, '');
  const title = what.charAt(0).toUpperCase() + what.slice(1);
  return { agent: agent?.id || fallbackAgent, title: title.slice(0, 120), description: title, priority: parsePriority(text), deadline: parseDeadline(text, now), unread: unreadDeadline(text) };
}

const NEXT = new RegExp(`(?:\\s*[\\n;,.]|\\s+and\\b|\\s+then\\b)+\\s*(?=(?:(?:and|also|then|please|assign|give|ask|tell|have|get|let|create|add|an?|new|another|tasks?|to|for|the|\\d+[.)]|[-*•])\\s+)*(?:${NAMES})\\s*(?::|-\\s|to\\b))`, 'i');
const NEXT_WORK = /(?:\s*[\n;,.]|\s+and\b|\s+then\b)+\s*(?:(?:\d+[.)]|[-*•])\s+)?(?:and\s+|then\s+|also\s+)?(?=(?:please\s+)?(?:write|draft|score|rank|parse|check|audit|make|prepare|report)\b)|(?<=\babout\b[^\n]{2,90}?),?\s+and\s+(?=(?:an?|another|\d+)\s+(?:\w+\s+)?posts?\s+(?:about|on|for)\b)/i;
/** "... : write 2 posts and to the HR Analyst: report the numbers" is two pieces of work. */
export const splitWork = (text) => fixNames(text).split(NEXT).map((s) => s.trim()).filter((s) => /[a-z]/i.test(s));
export const splitOrders = (text) => text.split(NEXT_WORK).map((s) => s.trim()).filter(Boolean);
/** "Assign a task to the Designer: ..." names somebody who is not in the team. */
export const unknownName = (text) => (/^[^:]*\btask\b[^:]*\b(?:to|for)\s+(?:the\s+|our\s+)?([a-z][a-z ]{2,30}):/i.exec(fixNames(text)) || [])[1]?.trim() || '';
