import { isBoss } from './auth.mjs';

export const json = (data, status = 200, headers = {}) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
export class BadRequest extends Error {}

/** Wraps an API function: Boss only, JSON only, readable errors. */
export function handler(fn, { open = false } = {}) {
  return async (request) => {
    try {
      if (!open && !isBoss(request)) return json({ error: 'Please sign in' }, 401);
      let body = {};
      if (request.method === 'POST') {
        if (!(request.headers.get('content-type') || '').includes('application/json')) return json({ error: 'JSON only' }, 415);
        try { body = await request.json(); } catch { throw new BadRequest('Invalid JSON'); }
        if (!body || typeof body !== 'object') throw new BadRequest('Invalid JSON');
      }
      return await fn(request, body);
    } catch (e) {
      if (e instanceof BadRequest) return json({ error: e.message }, 400);
      console.error(e); // the details are in the server log, not on the page
      const text = e.name === 'TimeoutError' ? 'The Google Sheet did not answer in time. It may be saved already, so look at the list before you try again.' : /Google Sheet/.test(e.message) ? e.message : 'Something went wrong on the server. Please try again.';
      return json({ error: text }, 502);
    }
  };
}
