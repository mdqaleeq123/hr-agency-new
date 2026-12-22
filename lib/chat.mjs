// One message from the Boss: it is work for somebody, or a question. answers.mjs has the answers to questions.
import { EMPLOYEES, PERIODS, findEmployee, nameOf, dayOf, dayText, today, addDays, isStuck, nextRun } from '../dashboard/metrics.js';
import { understand, periodOf, wantsTask, soundsLikeWork, splitWork, splitOrders, parseTask, unknownName, join, dueLast } from './parse.mjs';
import { wantsJobs } from './jobs.mjs';
import { canDo, cannot, pickEmployee, skillsOf, example, auditsTeam } from './employees.mjs';
import { ruleAnswer, aboutTask, jobLine, list, number, team, PM } from './answers.mjs';
import { hiringView } from './hiring.mjs';
import { aiOn, aiChat } from './ai.mjs';

// ---------- Short messages ----------
const FOLLOW = /^(and|what about|how about|and what about|same for|also)\b/;
const EMPTY = /^(why|tell me more|more|details?|yes|no|ok(ay)?|thanks?|thank you|hi|hello)\W*$/;
/** A short message is completed with the messages before it: "yes", "and yesterday?", "the Content Writer". */
export function withMemory(message, past, roles = []) {
  const q = understand(message).trim(); const reply = past.at(-1)?.message || ''; const said = past.filter((m) => m.sender === 'Boss').map((m) => m.message); const who = q.split(' ').length < 7 && findEmployee(q);
  if (/^(yes|yeah|yep|sure|ok(ay)?|please do|do it|go ahead)\b.{0,12}$/.test(q)) return reply.match(/Say yes and I do this: (.+)/)?.[1] || message;
  if (reply.startsWith('Who should do it?') && who) return `Assign a task to the ${who.name}: ${parseTask(said.at(-1) || '').title}`;
  if (reply.startsWith('What should be done') && who) return `Assign a task to the ${who.name}`;
  if (reply.startsWith('What should the task be?') && !wantsTask(message) && !/\?\s*$/.test(message)) return `Assign a task to the ${(findEmployee(reply) || EMPLOYEES[0]).name}: ${message}`;
  const isOrder = (m) => soundsLikeWork(m) || wantsTask(m); if (isOrder(message)) return message; // "also score all candidates" is new work
  const before = said.at(-1) || ''; const named = findEmployee(understand(before));
  if (/\b(he|she)\b/.test(q) && named && !findEmployee(q)) return message.replace(/\b(he|she)\b/i, `the ${named.name}`);
  if (!FOLLOW.test(q) || q.split(' ').length > 8) return message;
  if (/^(and|also) (what|which|who|how|when)\b/.test(q) && q.split(' ').length > 4) return message.replace(/^\s*(and|also)\s+/i, ''); // a full question of its own
  const more = q.match(/^(?:and|also) (\d+|an?|one|two|three|four|five) (?:more )?(?:posts? )?(?:for|on) (linkedin|facebook|instagram|tiktok|x)\b/); // "and 2 for Facebook"
  if (more && isOrder(before) && /\bposts?\b/i.test(before)) return `Write ${more[1]} ${more[2] === 'linkedin' ? 'LinkedIn' : more[2] === 'tiktok' ? 'TikTok' : more[2].charAt(0).toUpperCase() + more[2].slice(1)} posts${before.match(/\s(?:about|on|for)\s(?!(?:linkedin|facebook|instagram|tiktok)\b).*/i)?.[0] || ''}`;
  // "And yesterday?" asks the last full question again, with the new day or the new employee in it.
  let base = '';
  for (const m of [...said.filter((x) => !EMPTY.test(understand(x).trim())), message]) {
    base = !base || !FOLLOW.test(understand(m)) || isOrder(m) ? m : join(base, m, roles);
  }
  return base;
}

// ---------- Work ----------
/** The tasks in a message. Empty when the Boss only asks something. */
function ordersIn(text, channel) {
  const own = channel === PM ? null : channel; const clear = wantsTask(text);
  if (!clear && (!soundsLikeWork(text) || (/\b(best|top|shortlisted)\b|to (see|know|understand|look)\b/i.test(text) && !/\b(write|draft|prepare|create|need)\b/i.test(text)))) return [];
  return splitWork(text).flatMap((piece) => {
    const parts = splitOrders(piece); const pieces = parts.length > 1 && parts.every((p) => pickEmployee(p)) ? parts : [piece]; let named = null;
    return pieces.map((p) => {
      const t = parseTask(p); named = t.agent || named; const picked = pickEmployee(t.title); if (!t.agent && auditsTeam(t.title)) return { ...t, agent: PM, picked: false, known: true };
      const agent = t.agent || (named && canDo(named, t.title) ? named : null) || (own && (clear || canDo(own, t.title)) ? own : picked);
      return { ...t, agent, picked: !t.agent && agent !== own && !named, known: clear || Boolean(picked) };
    });
  }).filter((t) => t.known);
}
/** What is missing or wrong in an order, as a question to the Boss. */
function questionAbout(t) {
  if (!t.title && !t.agent) return `What should be done, and by whom? Write for example: Assign a task to the Content Writer: ${example('jd-outreach-writer')}, due tomorrow`;
  if (!t.title) return `What should the task be? The ${nameOf(t.agent)} is ready. Write it in one sentence, for example: ${example(t.agent === PM ? 'jd-outreach-writer' : t.agent)}`;
  if (!t.agent) return `Who should do it? Name one: ${EMPLOYEES.map((e) => e.name).join(', ')}.`;
  if (/\babout (it|this|that|them)\W*$/i.test(t.title)) return `What should it be about? Write the task again with the subject, for example: ${t.title.replace(/\b(it|this|that|them)\W*$/i, 'our new service')}`;
  if (t.unread) return `I could not read the deadline. Write the task again with a date such as ${addDays(today(), 7)}, or with "tomorrow", "Friday" or "in 3 days".`;
  if (t.deadline && t.deadline < today()) return `The deadline ${dayText(t.deadline, true)} is in the past. Write the task again with a later date.`;
  const right = t.agent !== PM && !canDo(t.agent, t.title) && pickEmployee(t.title);
  return right ? `The ${nameOf(t.agent)} cannot do this. The ${nameOf(right)} can.\nSay yes and I do this: Assign a task to the ${nameOf(right)}: ${t.title}, ${t.priority.toLowerCase()} priority, due ${t.deadline || addDays(today(), 1)}` : '';
}
function confirm(done, channel) {
  const why = ({ task, order }) => `${order.picked ? `\n${channel === PM ? 'You named nobody, so' : 'This is not my work, so'} the ${nameOf(task.agent)} does it.` : ''}${task.agent !== PM && !canDo(task.agent, task.title) ? `\nThis may be blocked: the ${nameOf(task.agent)} can ${skillsOf(task.agent)}.` : ''}`;
  const one = ({ task, order }) => `Done. ${task.id} is assigned to the ${nameOf(task.agent)}.\n- Task: ${task.title}\n- Priority: ${task.priority}\n- Deadline: ${dayText(task.deadline)}${order.deadline ? '' : ' (tomorrow, because you gave none)'}${why({ task, order })}`;
  const many = () => `Done. I made ${done.length} tasks:\n${list(done.map((d) => d.task), (t) => `${t.title} (${nameOf(t.agent)}, ${t.priority} priority, due ${dayText(t.deadline)})`)}${done.some((d) => !d.order.deadline) ? '\nWhere you gave no deadline, it is tomorrow.' : ''}`;
  return `${done.length === 1 ? one(done[0]) : many()}\nWork starts now. You can follow it on the Tasks page.`;
}

/** Returns the reply and any tasks it created. The caller starts work on those tasks. */
export async function respond(store, channel, input) {
  const { latestPipeline, latestJobs, work } = await import('./engine.mjs');
  const state = await store.state(); const { tasks } = state; const past = state.chat.filter((m) => m.channel === channel);
  const message = aiOn() ? input : dueLast(withMemory(input, past, hiringView(state.hiring).roles.map((r) => r.title))); const created = [];
  const say = (reply, mode = 'rules') => ({ reply, created, mode });
  const createTask = async (t) => { const task = await store.create({ ...t, assignedBy: 'Boss' }); created.push(task); return task; };

  // A live job search is quick, so the answer comes back in the same message.
  if ((channel === PM || channel === 'talent-sourcer') && wantsJobs(message)) {
    const task = await createTask({ agent: 'talent-sourcer', title: message.replace(/\s+/g, ' ').slice(0, 120), description: message, priority: 'Medium', deadline: today() });
    const done = await work(store, task.id); created[0] = done;
    if (done.status !== 'Completed') return say(`${task.id}: ${done.blockedReason}`);
    const { rows } = await latestJobs(store, [done]);
    return say(`${done.result}\n${[...new Set(rows.map((r) => r.area))].flatMap((a) => rows.filter((r) => r.area === a).slice(0, 3)).map(jobLine).join('\n')}\nThe full list is on the Jobs page (${task.id}).`);
  }

  const pipeline = await latestPipeline(store, tasks, state.hiring);
  const usedToday = state.chat.filter((m) => m.sender === 'Boss' && dayOf(m.timestamp) === today()).length;
  if (aiOn() && usedToday < Number(process.env.MAX_AI_MESSAGES_PER_DAY || 100)) {
    const turns = [];
    for (const m of past.slice(-12)) { const role = m.sender === 'Boss' ? 'user' : 'assistant'; if (turns.length || role === 'user') turns.push({ role, content: m.message }); }
    try { return say(await aiChat({ channel, message, history: turns, state, pipeline, createTask }), 'ai'); } catch (e) {
      console.error('AI chat failed, using rules:', e.message);
      if (created.length) return say(`Created ${created.map((t) => t.id).join(', ')}.`); // never create it twice
    }
  }

  // One task by its number: show it, or start a blocked one again.
  const q = understand(message); const order = wantsTask(message);
  const id = q.match(/\btask\s*(?:number|no\.?|nr\.?)?[\s#-]*0*(\d{1,5})\b|#0*(\d{1,5})\b/); const again = /\b(retry|try again|restart|start again|redo|unblock)\b/.test(q);
  if (id && !order) {
    const key = `TASK-${String(id[1] || id[2]).padStart(4, '0')}`; const t = tasks.find((x) => x.id === key);
    if (!t) return say(`There is no ${key}. The newest task is ${tasks.at(-1)?.id || 'not made yet'}.`);
    const start = '^\\W*(?:(?:please|now|ok|can you|could you|would you|i want(?: you)? to|i need(?: you)? to)\\W+)*';
    const no = /\bi (?:have |just )*(?:published|posted)\b/.test(q) || new RegExp(`${start}(?:mark|set) .*\\bpublished\\b`).test(q) ? 'Nothing was changed. To count a post as published, open the task and paste the link of the post.\n'
      : new RegExp(`${start}(?:cancel|delete|remove|stop|change|move|edit|rename|reassign|assign|give|pass|mark|set|finish|complete|close|publish)\\b`).test(q) ? 'Nothing was changed. I cannot change or delete a task from the chat. You can change its row in the Google Sheet.\n' : '';
    if (!again) return say(`${no}${await aboutTask(store, t)}`);
    if (isStuck(t)) { const done = await work(store, key, { again: true }); created.push(done); return say(done.status === 'Completed' ? `${key} was interrupted. It is completed now.\n${done.result}` : `${key} is ${done.status.toLowerCase()}${done.blockedReason ? `: ${done.blockedReason}` : '.'}`); }
    if (t.status !== 'Blocked') return say(`${key} is not blocked, so there is nothing to retry. Status: ${t.status}.`);
    const note = message.replace(/^.*?(?:task\s*(?:number|no\.?|nr\.?)?[\s#-]*|#)\d+\W*/i, '').replace(/^(and|with|but|please|note)\b\W*/i, '').trim();
    await store.retry(key, note.slice(0, 1000)); const done = await work(store, key); created.push(done);
    return say(done.status === 'Completed' ? `${key} is completed now.\n${done.result}\nTo read it, write: Show task ${number(key)}` : `${key} is blocked again: ${done.blockedReason}`);
  }
  if (again && !order) {
    const b = tasks.filter((t) => t.status === 'Blocked' || isStuck(t));
    return say(b.length ? `Which one? Write for example: Retry task ${number(b[0].id)} with 5 posts\n${list(b, (t) => `${t.title}. Why: ${t.blockedReason || 'it was interrupted'}`)}` : 'No task is blocked, so there is nothing to retry.');
  }
  // Only a clear order sends the email. "Do not send it" and "When do you send it?" never do.
  const report = /\b(?:report|summary|brief)\b/.test(q); const next = nextRun(new Date(), tasks);
  if (!order && report && /\b(?:do not|don't|dont|never|stop)\b.*\b(?:send|sending|e-?mail\w*)\b/.test(q)) return say(`OK, I sent nothing now. The daily run sends the report by email on its own on weekdays, next on ${dayText(dayOf(next), true)}.`);
  if (!order && report && /^\W*(?:(?:please|now|ok|okay|and|also|then|hi|hey|hello|can you|could you|would you|i want you to)\W+)*(?:send|e-?mail|mail)\b/.test(q)) {
    const period = periodOf(q); if (period !== 'today') return say(`Nothing was sent. The email always has the report of today. For ${PERIODS[period] || dayText(period, true)}, open the Reports page and press Save as PDF.`);
    try { await store.brief(); return say('Done. The report of today is on its way to the owner of the Google Sheet.'); } catch (e) { return say(`I could not send it. ${e.message}`); }
  }

  const stranger = order && unknownName(message);
  if (stranger && !findEmployee(stranger)) return say(`We have no ${stranger} in the team.\n${team()}`);
  // "How many leads today, and also write a post about jobs": a question, then an order.
  const both = message.match(/^((?:how|what|which|who|when|is|are|did)\b.+?)[,?]?\s+(?:and\s+|also\s+|then\s+|please\s+)+((?:write|draft|score|parse|audit|prepare)\b.+)$/is);
  const answer = async (m) => ruleAnswer(channel, m, state, { pipeline, jobs: await latestJobs(store, tasks), output: (x) => store.output(x) });
  const orders = ordersIn(both ? both[2] : message, channel).slice(0, 8);
  const first = both && orders.length ? `${await answer(both[1])}\n\n` : '';
  const question = orders.map(questionAbout).find(Boolean); if (question) return say(first + question);
  if (orders.length) {
    const done = []; let lost = '';
    for (const o of orders) {
      try { done.push({ order: o, task: await createTask({ agent: o.agent, title: o.title, description: o.description, priority: o.priority, deadline: o.deadline || addDays(today(), 1) }) }); } catch (e) {
        if (!done.length) throw e;
        console.error(e); lost = `\nThe Google Sheet was busy, so this was not saved. Send only this again:\n${orders.slice(done.length).map((x) => `- ${nameOf(x.agent)}: ${x.title}`).join('\n')}`; break;
      }
    }
    return say(first + confirm(done, channel) + lost);
  }
  if (cannot(message) && (soundsLikeWork(message) || /^\W*(?:(?:please|can you|could you)\s+)*(?:translate|buy|order|book|call|send)\b/i.test(message))) return say(`${channel === PM ? 'Nobody in the team can do this' : `This is outside what I can do. I can ${skillsOf(channel)}`}.\n${channel === PM ? team() : `For example, write: ${example(channel)}`}`);
  return say(await answer(message));
}
