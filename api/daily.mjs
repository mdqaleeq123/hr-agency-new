import { waitUntil } from '@vercel/functions';
import { handler, json } from '../lib/http.mjs';
import { getStore } from '../lib/store.mjs';
import { closed, dailyRun } from '../lib/daily.mjs';

/** Called by Vercel on weekdays (see "crons" in vercel.json). Anyone may call it, but it only works in the
 *  daily time window and once a day, it takes no input, and it tells the caller nothing about the work.
 *  If CRON_SECRET is set in Vercel, only Vercel can call it. */
export const GET = handler(async (request) => {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get('authorization') !== `Bearer ${secret}`) return json({ error: 'Not allowed' }, 401);
  const reason = closed();
  if (reason) return json({ started: false, reason });
  waitUntil(dailyRun(getStore()).then((r) => console.log('daily run', JSON.stringify(r)), (e) => console.error('daily run failed', e)));
  return json({ started: true });
}, { open: true });
