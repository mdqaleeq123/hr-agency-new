import { handler, json } from '../lib/http.mjs';
import { getStore } from '../lib/store.mjs';
import { latestPipeline, latestJobs } from '../lib/engine.mjs';
import { hiringView } from '../lib/hiring.mjs';
import { aiOn } from '../lib/ai.mjs';

/** Everything the dashboard shows, read live from the ledger. */
export const GET = handler(async () => {
  const store = getStore();
  const { tasks, chat, hiring } = await store.state();
  const [pipeline, jobs] = await Promise.all([latestPipeline(store, tasks, hiring), latestJobs(store, tasks)]);
  return json({ tasks, chat, pipeline, jobs, hiring: hiringView(hiring), source: store.kind, ai: aiOn(), sheetUrl: process.env.SHEET_URL || '' });
});
