import { waitUntil } from '@vercel/functions';
import { handler, json, BadRequest } from '../lib/http.mjs';
import { getStore } from '../lib/store.mjs';
import { respond } from '../lib/chat.mjs';
import { work } from '../lib/engine.mjs';
import { EMPLOYEES, nameOf } from '../dashboard/metrics.js';

export const POST = handler(async (request, body) => {
  const message = String(body.message ?? '').replace(/[^\S\n]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
  if (!EMPLOYEES.some((e) => e.id === body.channel)) throw new BadRequest('Unknown employee');
  if (!message) throw new BadRequest('Write a message');
  if (message.length > 2000) throw new BadRequest('This message is too long. Write up to 2,000 characters');
  const store = getStore();
  const { reply, created, mode } = await respond(store, body.channel, message);
  for (const t of created) waitUntil(work(store, t.id).catch((e) => console.error('work failed', e)));
  try { await store.chat([{ channel: body.channel, sender: 'Boss', message }, { channel: body.channel, sender: nameOf(body.channel), message: reply }]); } catch (e) {
    console.error('chat not saved', e); // the answer is still right and a task may exist already, so the Boss must not send it again
    return json({ reply: `${reply}\n\nThe Google Sheet did not save this message. You do not need to send it again.`, created, mode });
  }
  return json({ reply, created, mode });
});
