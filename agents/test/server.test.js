import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import { createHub } from '../hub.js';
import { createServer } from '../server.js';
import { fakeProvider } from '../fake.js';

const KEY = 'test-key-0123456789';
async function start() {
  const hub = createHub({ claude: fakeProvider('claude'), codex: fakeProvider('codex') });
  const server = createServer({ hub, key: KEY });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (path, body, key = KEY) => {
    const r = await fetch(base + path, { method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${key}` }, body: body && JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  };
  // reads a chat's live events until the predicate holds, returning the view they build up
  const watch = async (id, until) => {
    const ctl = new AbortController();
    const r = await fetch(`${base}/api/chats/${id}/events`, { headers: { authorization: `Bearer ${KEY}` }, signal: ctl.signal });
    const view = { items: new Map(), asks: [], state: '' };
    let text = '';
    const timer = setTimeout(() => ctl.abort(), 5000);
    for await (const chunk of r.body) {
      text += Buffer.from(chunk).toString();
      for (let at; (at = text.indexOf('\n\n')) >= 0; text = text.slice(at + 2)) {
        const line = text.slice(0, at);
        if (!line.startsWith('data: ')) continue;
        const e = JSON.parse(line.slice(6));
        if (e.type === 'snapshot') { view.items = new Map(e.items.map((i) => [i.id, i])); view.asks = e.asks; view.state = e.state; }
        if (e.type === 'item') view.items.set(e.item.id, e.item);
        if (e.type === 'delta') view.items.get(e.id).text += e.text;
        if (e.type === 'asks') view.asks = e.asks;
        if (e.type === 'state') view.state = e.state;
        if (until(view)) { clearTimeout(timer); return view; }
      }
    }
  };
  return { base, call, watch, close: () => { server.closeAllConnections(); server.close(); hub.close(); } };
}
const texts = (v) => [...v.items.values()].map((i) => i.text || i.summary);

test('nothing is served without the key', async (t) => {
  const s = await start();
  t.after(s.close);
  assert.equal((await s.call('/api/chats', null, 'wrong')).status, 401);
  assert.equal((await s.call('/api/chats', { provider: 'claude', cwd: os.tmpdir(), text: 'hi' }, '')).status, 401);
});

test('a chat asks before acting, waits for the answer, then finishes', async (t) => {
  const s = await start();
  t.after(s.close);
  const made = await s.call('/api/chats', { provider: 'claude', cwd: os.tmpdir(), text: 'please run the tests' });
  assert.equal(made.status, 200);
  const id = made.body.id;
  let view = await s.watch(id, (v) => v.asks.length);
  assert.equal(view.asks[0].kind, 'permission');
  assert.equal((await s.call('/api/chats')).body.chats.find((c) => c.id === id).state, 'needs');
  assert.equal((await s.call(`/api/chats/${id}/send`, { text: 'again' })).status, 409); // still busy
  assert.equal((await s.call(`/api/chats/${id}/answer`, { askId: view.asks[0].id, decision: 'allow' })).status, 200);
  view = await s.watch(id, (v) => v.state !== 'working' && !v.asks.length);
  assert.deepEqual(texts(view), ['please run the tests', 'npm test', 'All done.']);
});

test('deny, stop, and follow-ups', async (t) => {
  const s = await start();
  t.after(s.close);
  const { id } = (await s.call('/api/chats', { provider: 'codex', cwd: os.tmpdir(), text: 'run it' })).body;
  assert.ok(id.startsWith('codex:'));
  let view = await s.watch(id, (v) => v.asks.length);
  await s.call(`/api/chats/${id}/answer`, { askId: view.asks[0].id, decision: 'deny' });
  view = await s.watch(id, (v) => v.state !== 'working');
  assert.equal(texts(view).at(-1), 'Okay, I did not run it.');
  await s.call(`/api/chats/${id}/send`, { text: 'wait forever' });
  await s.watch(id, (v) => v.state === 'working');
  assert.equal((await s.call(`/api/chats/${id}/stop`, {})).status, 200);
  view = await s.watch(id, (v) => v.state !== 'working');
  assert.equal(view.asks.length, 0);
});

test('bad requests are refused', async (t) => {
  const s = await start();
  t.after(s.close);
  const status = async (body) => (await s.call('/api/chats', body)).status;
  assert.equal(await status({ provider: 'gemini', cwd: os.tmpdir(), text: 'x' }), 400);
  assert.equal(await status({ provider: 'claude', cwd: '/no/such/folder', text: 'x' }), 400);
  assert.equal(await status({ provider: 'claude', cwd: 'relative', text: 'x' }), 400);
  assert.equal(await status({ provider: 'claude', cwd: os.tmpdir(), text: '  ' }), 400);
  assert.equal(await status({ provider: 'claude', cwd: os.tmpdir(), text: 'x', mode: 'bypass' }), 400);
  assert.equal((await s.call('/api/chats/claude:nope/answer', { askId: 'x', decision: 'allow' })).status, 404);
});

test('an agent that cannot start is an error, not a hang', async (t) => {
  const broken = { ...fakeProvider('claude'), open: async () => { throw new Error('claude is not signed in'); } };
  const hub = createHub({ claude: broken });
  t.after(() => hub.close());
  await assert.rejects(hub.create({ provider: 'claude', cwd: os.tmpdir(), text: 'hi', mode: 'ask' }), /not signed in/);
  assert.deepEqual((await hub.list()).chats, []);
});

test('two messages at once to an old chat start one agent', async (t) => {
  const provider = fakeProvider('claude');
  const first = createHub({ claude: provider });
  const id = await first.create({ provider: 'claude', cwd: os.tmpdir(), text: 'hi', mode: 'ask' });
  await new Promise((r) => setTimeout(r, 100));
  let opened = 0;
  const slow = { ...provider, history: async (x) => { await new Promise((r) => setTimeout(r, 20)); return provider.history(x); }, open: (o) => { opened++; return provider.open(o); } };
  const hub = createHub({ claude: slow });
  t.after(() => { first.close(); hub.close(); });
  const results = await Promise.allSettled([hub.send(id, 'wait one'), hub.send(id, 'wait two')]);
  assert.deepEqual(results.map((r) => r.status).sort(), ['fulfilled', 'rejected']);
  assert.equal(opened, 1);
});
