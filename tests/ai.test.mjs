// Checks the optional AI mode against a stand-in server: no key, no cost, no real model.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const seen = []; const replies = [];
const server = http.createServer(async (req, res) => { let b = ''; for await (const c of req) b += c; seen.push(JSON.parse(b)); const r = replies.shift(); res.writeHead(r ? 200 : 400, { 'content-type': 'application/json' }); res.end(JSON.stringify(r || { type: 'error', error: { type: 'invalid_request_error', message: 'no' } })); });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
after(() => server.close());
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hr-ai-')); fs.cpSync('data', path.join(tmp, 'data'), { recursive: true });
Object.assign(process.env, { ANTHROPIC_API_KEY: 'fixture', ANTHROPIC_BASE_URL: `http://127.0.0.1:${server.address().port}`, AGENCY_DATA_DIR: path.join(tmp, 'data'), LOCAL_LEDGER: path.join(tmp, 'l.json') });
delete process.env.SHEET_WEBHOOK_URL;
const { getStore } = await import('../lib/store.mjs'); const { respond } = await import('../lib/chat.mjs'); const { work } = await import('../lib/engine.mjs');
const msg = (content, stop_reason = 'end_turn') => ({ id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-6', content, stop_reason, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } });

test('chat creates a task through the tool, and the employee returns structured work', async () => {
  const store = getStore();
  replies.push(msg([{ type: 'tool_use', id: 't1', name: 'create_task', input: { employee: 'jd-outreach-writer', title: 'Write a post', description: 'Write a LinkedIn post', priority: 'High', deadline: '' } }], 'tool_use'), msg([{ type: 'text', text: 'Assigned.' }]));
  const r = await respond(store, 'hr-chief-of-staff', 'Assign a post'); assert.equal(r.mode, 'ai'); assert.equal(r.created.length, 1);
  replies.push(msg([{ type: 'text', text: JSON.stringify({ status: 'Completed', summary: 'Wrote it', output: 'Post for a@b.co', blocked_reason: '', posts: 1, platform: 'LinkedIn' }) }]));
  const t = await work(store, r.created[0].id);
  assert.deepEqual([t.status, t.result, t.kpis, await store.output(t.id)], ['Completed', 'Wrote it', 'posts=1; platform=LinkedIn', 'Post for [email]']);
  assert.ok(seen.every((b) => b.model === 'claude-opus-5-6' && b.fallbacks === 'default' && !b.thread));
});
test('if the model fails, the built-in rules still answer', async () => {
  const r = await respond(getStore(), 'hr-chief-of-staff', 'Which tasks are blocked?'); assert.equal(r.mode, 'rules'); assert.equal(r.reply, 'No tasks are blocked.');
});
