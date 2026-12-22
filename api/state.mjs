import { handler, json } from '../lib/http.mjs';
import { getStore } from '../lib/store.mjs';
import { latestPipeline } from '../lib/engine.mjs';
import { hiringView } from '../lib/hiring.mjs';
import { aiOn } from '../lib/ai.mjs';

/** Everything the dashboard shows, read live from the ledger. */
export const GET = handler(async () => {
  const store = getStore();
  const { tasks, chat, hiring } = await store.state();
  return json({ tasks, chat, pipeline: await latestPipeline(store, tasks), hiring: hiringView(hiring), source: store.kind, ai: aiOn(), sheetUrl: process.env.SHEET_URL || '' });
});
