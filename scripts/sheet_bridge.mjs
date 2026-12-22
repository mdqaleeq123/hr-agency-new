#!/usr/bin/env node
// Bridge 1: Google Sheet ledger. Every read and write goes to the owner's own Apps Script web app
// (apps-script/Code.gs). A finished routine that cannot be delivered waits in data/ledger-queue.jsonl;
// `node scripts/sheet_bridge.mjs --flush` sends it later. The script ignores a row it already has.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const QUEUE = path.join(ROOT, 'data', 'ledger-queue.jsonl');

export const sheetConfigured = () => Boolean(process.env.SHEET_WEBHOOK_URL && process.env.WEBHOOK_SECRET);

export async function callSheet(action, payload = {}) {
  if (!sheetConfigured()) throw new Error('SHEET_WEBHOOK_URL or WEBHOOK_SECRET is not set');
  const res = await fetch(process.env.SHEET_WEBHOOK_URL, {
    method: 'POST', redirect: 'follow', signal: AbortSignal.timeout(30000),
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ ...payload, action, secret: process.env.WEBHOOK_SECRET }),
  });
  let data;
  try { data = JSON.parse(await res.text()); } catch { throw new Error(`Google Sheet gave an unexpected answer (HTTP ${res.status}). Check the web app is deployed for "Anyone".`); }
  if (!data.ok) throw new Error(`Google Sheet: ${data.error}`);
  return data;
}

/** Adds one finished routine to the ledger. Never throws: undelivered rows are queued. */
export async function pushTask(task, output) {
  try { await callSheet('record', { task, output }); return { delivered: true }; } catch (e) {
    fs.appendFileSync(QUEUE, JSON.stringify({ task, output }) + '\n');
    return { delivered: false, detail: e.message };
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv.includes('--flush')) {
  const lines = fs.existsSync(QUEUE) ? fs.readFileSync(QUEUE, 'utf8').split('\n').filter(Boolean) : [];
  const rest = [];
  for (const line of lines) { try { await callSheet('record', JSON.parse(line)); } catch (e) { rest.push(line); console.error(e.message); } }
  if (lines.length) fs.writeFileSync(QUEUE, rest.map((l) => l + '\n').join(''));
  console.log(`flushed ${lines.length - rest.length}, still queued ${rest.length}`);
}
