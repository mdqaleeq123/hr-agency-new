import { waitUntil } from '@vercel/functions';
import { handler, json, BadRequest } from '../lib/http.mjs';
import { getStore } from '../lib/store.mjs';
import { respond } from '../lib/chat.mjs';
import { work } from '../lib/engine.mjs';
import { EMPLOYEES, nameOf } from '../dashboard/metrics.js';

export const POST = handler(async (request, body) => {
  const message = String(body.message ?? '').trim().slice(0, 2000);
  if (!EMPLOYEES.some((e) => e.id === body.channel)) throw new BadRequest('Unknown employee');
  if (!message) throw new BadRequest('Write a message');
  const store = getStore();
  const { reply, created, mode } = await respond(store, body.channel, message);
  for (const t of created) waitUntil(work(store, t.id).catch((e) => console.error('work failed', e)));
  await store.chat([{ channel: body.channel, sender: 'Boss', message }, { channel: body.channel, sender: nameOf(body.channel), message: reply }]);
  return json({ reply, created, mode });
});
