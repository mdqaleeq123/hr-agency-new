import { handler, json } from '../lib/http.mjs';
import { clearCookie } from '../lib/auth.mjs';

export const POST = handler(async (request) => json({ ok: true }, 200, { 'Set-Cookie': clearCookie(request) }), { open: true });
