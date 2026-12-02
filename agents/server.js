// The agent service: runs on the host, listens on this machine only, and serves nothing without the key
// that Homebot's Caddy adds after checking you are signed in.
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHub } from './hub.js';
import { claudeProvider } from './claude.js';
import { codexProvider } from './codex.js';
import { fakeProvider } from './fake.js';

const MODES = ['ask', 'edits', 'read'];
const fail = (status, message) => Object.assign(new Error(message), { status });
const digest = (s) => crypto.createHash('sha256').update(s).digest();

async function body(req) {
  let text = '';
  for await (const chunk of req) { text += chunk; if (text.length > 1_000_000) throw fail(413, 'That message is too long.'); }
  try { return JSON.parse(text || '{}'); } catch { throw fail(400, 'Bad request.'); }
}
const isFolder = (p) => typeof p === 'string' && path.isAbsolute(p) && (() => { try { return fs.statSync(p).isDirectory(); } catch { return false; } })();
const message = (text) => { if (typeof text !== 'string' || !text.trim() || text.length > 100_000) throw fail(400, 'Write a message first.'); return text; };
const mode = (value) => { if (value !== undefined && !MODES.includes(value)) throw fail(400, 'Unknown permission setting.'); return value; };

export function createServer({ hub, key }) {
  if (!key || key.length < 16) throw new Error('AGENTS_KEY must be at least 16 characters.');
  const expected = digest(`Bearer ${key}`);
  const send = (res, status, data) => { res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(data)); };

  async function route(req, res) {
    if (!crypto.timingSafeEqual(digest(req.headers.authorization || ''), expected)) throw fail(401, 'Wrong key.');
    const url = new URL(req.url, 'http://agents');
    if (url.pathname === '/api/chats' && req.method === 'GET') return send(res, 200, await hub.list());
    if (url.pathname === '/api/chats' && req.method === 'POST') {
      const b = await body(req);
      if (!hub.providers.includes(b.provider)) throw fail(400, 'Unknown agent.');
      if (!isFolder(b.cwd)) throw fail(400, 'That folder does not exist.');
      if (b.model && !/^[\w.:-]{1,64}$/.test(b.model)) throw fail(400, 'Model names use letters, digits, dots, dashes and colons.');
      return send(res, 200, { id: await hub.create({ provider: b.provider, cwd: b.cwd, text: message(b.text), mode: mode(b.mode) || 'ask', model: b.model || '' }) });
    }
    const m = url.pathname.match(/^\/api\/chats\/((?:claude|codex):[\w-]{1,100})\/(events|send|stop|answer)$/);
    if (!m) throw fail(404, 'Not found.');
    const [, id, action] = m;
    if (action === 'events' && req.method === 'GET') {
      const queued = [];
      let write = (e) => queued.push(e);
      const stop = await hub.subscribe(id, (e) => write(e));
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
      write = (e) => res.write(`data: ${JSON.stringify(e)}\n\n`);
      queued.forEach(write);
      const ping = setInterval(() => res.write(': ping\n\n'), 25_000);
      res.on('close', () => { clearInterval(ping); stop(); });
      return;
    }
    if (req.method !== 'POST') throw fail(404, 'Not found.');
    const b = await body(req);
    if (action === 'send') await hub.send(id, message(b.text), mode(b.mode));
    if (action === 'stop') hub.stop(id);
    if (action === 'answer') {
      if (!['allow', 'always', 'deny'].includes(b.decision)) throw fail(400, 'Bad answer.');
      const answers = Object.fromEntries(Object.entries(b.answers || {}).filter(([, v]) => Array.isArray(v) && v.every((x) => typeof x === 'string')));
      hub.answer(id, String(b.askId), { decision: b.decision, answers });
    }
    send(res, 200, {});
  }

  return http.createServer((req, res) => route(req, res).catch((e) => {
    if (!e.status) console.error(e);
    if (res.headersSent) return res.end();
    send(res, e.status || 500, { error: e.status ? e.message : `Something went wrong: ${e.message}` });
  }));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const fake = process.env.AGENTS_FAKE === '1';
  const hub = createHub(fake ? { claude: fakeProvider('claude'), codex: fakeProvider('codex') } : { claude: claudeProvider(), codex: codexProvider() });
  const port = Number(process.env.AGENTS_PORT) || 7690;
  createServer({ hub, key: process.env.AGENTS_KEY }).listen(port, '127.0.0.1', () => console.log(`homebot-agents on 127.0.0.1:${port}${fake ? ' (stand-in agents)' : ''}`));
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { hub.close(); process.exit(0); });
}
