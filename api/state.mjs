import { handler, json } from '../lib/http.mjs';
import { getStore } from '../lib/store.mjs';
import { latestPipeline } from '../lib/engine.mjs';
import { aiOn } from '../lib/ai.mjs';

/** Everything the dashboard shows, read live from the ledger. */
export const GET = handler(async () => {
  const store = getStore();
  const { tasks, chat } = await store.state();
  return json({ tasks, chat, pipeline: await latestPipeline(store, tasks), source: store.kind, ai: aiOn(), sheetUrl: process.env.SHEET_URL || '' });
});
