// Runs the real apps-script/Code.gs against an in-memory spreadsheet, so tests never touch a real sheet.
import fs from 'node:fs';
import http from 'node:http';
import vm from 'node:vm';

class Sheet {
  constructor(name) { this.name = name; this.rows = []; }
  getLastRow() { return this.rows.length; } getMaxRows() { return 1000; } setName(n) { this.name = n; }
  setFrozenRows() {} setColumnWidth() {} setConditionalFormatRules() {}
  getRange(r, c, h = 1, w = 1) {
    if (typeof r === 'string') return {};
    const sheet = this;
    const get = () => Array.from({ length: h }, (_, i) => Array.from({ length: w }, (_, j) => sheet.rows[r - 1 + i]?.[c - 1 + j] ?? ''));
    const range = { getValues: get, getDisplayValues: () => get().map((x) => x.map(String)), getDisplayValue: () => String(get()[0][0]),
      setValues(v) { if (v.length !== h || v.some((x) => x.length !== w)) throw new Error('range size mismatch'); v.forEach((row, i) => { const at = (sheet.rows[r - 1 + i] ||= []); row.forEach((x, j) => { if (/^=/.test(String(x))) throw new Error('formula injected'); at[c - 1 + j] = x; }); }); return range; } };
    for (const m of ['setNumberFormat', 'setFontWeight', 'setBackground', 'setFontColor']) range[m] = () => range;
    return range;
  }
}
export function fakeAppsScript({ oldRows } = {}) {
  const sheets = []; const props = { WEBHOOK_SECRET: 'test-secret-value' }; const emails = []; const triggers = [];
  if (oldRows) { const s = new Sheet('Ledger'); s.rows = [['Timestamp', 'Agent Name', 'Task Performed', 'Output Status'], ...oldRows]; sheets.push(s); }
  const ss = { getSheetByName: (n) => sheets.find((s) => s.name === n) || null, insertSheet: (n) => { const s = new Sheet(n); sheets.push(s); return s; } };
  const chain = (end) => new Proxy({}, { get: (_, k) => (k === end ? () => ({}) : () => chain(end)) });
  const ctx = vm.createContext({ console,
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, flush() {}, newConditionalFormatRule: () => chain('build') },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null, setProperty: (k, v) => { props[k] = v; } }) },
    ScriptApp: { getProjectTriggers: () => triggers, deleteTrigger() {}, newTrigger: () => chain('create') }, LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    Utilities: { getUuid: () => 'uuid', formatDate: (d, tz, f) => { const s = new Intl.DateTimeFormat('sv-SE', { timeZone: tz, dateStyle: 'short', timeStyle: 'medium' }).format(d); return f === 'yyyy-MM-dd' ? s.slice(0, 10) : s.replace(' ', 'T') + new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'longOffset' }).formatToParts(d).find((p) => p.type === 'timeZoneName').value.replace('GMT', ''); } },
    Session: { getEffectiveUser: () => ({ getEmail: () => 'owner@example.test' }) }, MailApp: { sendEmail: (m) => emails.push(m) }, Logger: { log() {} },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (t) => ({ setMimeType: () => t }) } });
  vm.runInContext(fs.readFileSync(new URL('../apps-script/Code.gs', import.meta.url), 'utf8'), ctx);
  ctx.setup();
  return { ctx, ss, props, emails, post: (b) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(b) } })) };
}
export async function serveFake(fake, port = 0, delay = 0) {
  const server = http.createServer(async (req, res) => { let b = ''; for await (const c of req) b += c; await new Promise((r) => setTimeout(r, delay)); res.end(fake.ctx.doPost({ postData: { contents: b } })); });
  await new Promise((r) => server.listen(port, '127.0.0.1', r));
  return { server, url: `http://127.0.0.1:${server.address().port}/` };
}
// Try the site against the fake sheet: node tests/fake-apps-script.mjs 4311
if (process.argv[1]?.endsWith('fake-apps-script.mjs')) { const { url } = await serveFake(fakeAppsScript({ oldRows: [['2026-11-04T18:20:24+05:00', 'resume-parser', 'Parsed 4 resumes', 'ok']] }), Number(process.argv[2] || 4311), 500); console.log('fake sheet at ' + url); }
