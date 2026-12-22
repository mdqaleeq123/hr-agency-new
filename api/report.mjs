import { handler, json } from '../lib/http.mjs';
import { getStore } from '../lib/store.mjs';

/** "Email the report now": goes only to the owner of the Google Sheet. */
export const POST = handler(async () => json(await getStore().brief()));
