// Turns the Boss's sentence into a task: who, what, how urgent, by when.
import { today, addDays, findEmployee } from '../dashboard/metrics.js';

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const DUE = /[,;]?\s*\b(?:due|by|deadline|before)\b:?\s*(?:on\s+)?(today|tomorrow|\d{4}-\d{2}-\d{2}|(?:next\s+)?(?:sun|mon|tues|wednes|thurs|fri|satur)day|in\s+\d+\s+days?)\b/i;

export function parseDeadline(text, now = new Date()) {
  const m = text.match(DUE)?.[1]?.toLowerCase();
  if (!m) return '';
  const t = today(now);
  if (m === 'today') return t;
  if (m === 'tomorrow') return addDays(t, 1);
  if (/^\d{4}/.test(m)) return m;
  if (m.startsWith('in')) return addDays(t, Number(m.match(/\d+/)[0]));
  const target = DAYS.indexOf(m.replace(/^next\s+/, ''));
  return addDays(t, ((target - new Date(t + 'T00:00:00Z').getUTCDay() + 7) % 7) || 7);
}
export const parsePriority = (text) => (/\b(urgent|asap|high priority|priority:? high)\b/i.test(text) ? 'High' : /\blow priority|priority:? low\b/i.test(text) ? 'Low' : 'Medium');

export const wantsTask = (text) => /^\s*(?:please\s+|can you\s+|could you\s+|i want you to\s+)*(?:assign|create|add|give)\b/i.test(text) && (/\btask\b/i.test(text) || Boolean(findEmployee(text)));

export function parseTask(text, fallbackAgent = null, now = new Date()) {
  const colon = text.indexOf(':');
  const head = colon > 0 ? text.slice(0, colon) : text;
  const agent = findEmployee(head) || null;
  let what = colon > 0 ? text.slice(colon + 1) : text
    .replace(/^\s*(?:please\s+|can you\s+|could you\s+|i want you to\s+)*(?:assign|create|add|give)\s+/i, '')
    .replace(/^(?:a\s+)?(?:new\s+)?task\s*/i, '').replace(agent ? agent.alias : /$^/, '').replace(/^\s*(?:to|for)?\s*(?:the\s+)?(?:a\s+)?(?:new\s+)?(?:task\s+)?(?:to\s+)?/i, '');
  what = what.replace(DUE, '').replace(/[,;]?\s*\b(?:high|low|medium) priority\b|[,;]?\s*\burgent\b/gi, '').replace(/\s+/g, ' ').replace(/^[\s,.;-]+|[\s,.;-]+$/g, '');
  const title = what.charAt(0).toUpperCase() + what.slice(1);
  return { agent: agent?.id || fallbackAgent, title: title.slice(0, 120), description: title, priority: parsePriority(text), deadline: parseDeadline(text, now) };
}
