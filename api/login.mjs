import { handler, json, BadRequest } from '../lib/http.mjs';
import { authConfigured, checkLogin, sessionCookie } from '../lib/auth.mjs';

export const POST = handler(async (request, { username, password }) => {
  if (!authConfigured()) return json({ error: 'Login is not set up. Add BOSS_USERNAME, BOSS_PASSWORD and SESSION_SECRET (16 characters or more) on the server.' }, 503);
  if (typeof username !== 'string' || typeof password !== 'string') throw new BadRequest('Enter your username and password');
  const result = checkLogin(username, password, (request.headers.get('x-forwarded-for') || 'local').split(',')[0].trim());
  if (result === 'locked') return json({ error: 'Too many tries. Wait 10 minutes.' }, 429);
  if (result !== 'ok') return json({ error: 'Wrong username or password' }, 401);
  return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie(request) });
}, { open: true });
