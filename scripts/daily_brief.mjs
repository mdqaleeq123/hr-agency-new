#!/usr/bin/env node
// Bridge 2: daily email. The report is built from the Google Sheet by apps-script/Code.gs and is
// emailed only to the sheet owner. This script asks for it and keeps a copy in briefs/YYYY-MM-DD.md.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getStore } from '../lib/store.mjs';
import { statusReport } from '../lib/employees.mjs';
import { today } from '../dashboard/metrics.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export async function sendBrief(store = getStore()) {
  const { output } = statusReport((await store.state()).tasks);
  fs.mkdirSync(path.join(ROOT, 'briefs'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'briefs', `${today()}.md`), output + '\n');
  try { await store.brief(); return { text: output, emailed: true }; } catch (e) { return { text: output, emailed: false, detail: e.message }; }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const r = await sendBrief();
  console.log(r.text);
  console.log(r.emailed ? 'EMAIL SENT to the sheet owner' : `Email not sent: ${r.detail}`);
}
