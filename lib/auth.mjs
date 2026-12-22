// Boss login: one account from environment variables, and a signed cookie that lasts 12 hours.
import { createHmac, createHash, timingSafeEqual } from 'node:crypto';

const HOURS = 12;
const COOKIE = 'boss_session';
const fails = new Map(); // per server instance: slows down password guessing

const same = (a, b) => timingSafeEqual(createHash('sha256').update(String(a)).digest(), createHash('sha256').update(String(b)).digest());
const sign = (v) => createHmac('sha256', `${process.env.SESSION_SECRET}:${process.env.BOSS_PASSWORD}`).update(v).digest('base64url');

export const authConfigured = () => Boolean(process.env.BOSS_USERNAME && process.env.BOSS_PASSWORD && (process.env.SESSION_SECRET || '').length >= 16);

export function checkLogin(username, password, ip) {
  const f = fails.get(ip);
  if (f && f.count >= 8 && Date.now() - f.at < 600000) return 'locked';
  const ok = same(username, process.env.BOSS_USERNAME) & same(password, process.env.BOSS_PASSWORD);
  if (ok) { fails.delete(ip); return 'ok'; }
  fails.set(ip, { count: (f && Date.now() - f.at < 600000 ? f.count : 0) + 1, at: Date.now() });
  return 'wrong';
}

const cookie = (value, age, request) => `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${new URL(request.url).protocol === 'https:' || process.env.VERCEL ? '; Secure' : ''}`;
export function sessionCookie(request) { const until = String(Date.now() + HOURS * 3600000); return cookie(`${until}.${sign(until)}`, HOURS * 3600, request); }
export const clearCookie = (request) => cookie('', 0, request);

export function isBoss(request) {
  if (!authConfigured()) return false;
  const value = (request.headers.get('cookie') || '').split(';').map((c) => c.trim()).find((c) => c.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1);
  const [until, sig] = (value || '').split('.');
  return Boolean(until && sig) && same(sig, sign(until)) && Number(until) > Date.now();
}
