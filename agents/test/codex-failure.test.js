import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import { createHub } from '../hub.js';
import { codexProvider } from '../codex.js';

test('a Codex turn that fails says why, in the chat and in the sidebar line', async (t) => {
  const threads = new Map();
  const server = {
    threads,
    async call(method) {
      if (method === 'thread/start') return { thread: { id: 'th1' } };
      if (method === 'turn/start') setTimeout(() => {
        const on = threads.get('th1');
        on.event('turn/started', { threadId: 'th1', turn: { id: 'tu1' } });
        on.event('error', { threadId: 'th1', turnId: 'tu1', willRetry: true, error: { message: 'retrying' } });
        on.event('error', { threadId: 'th1', turnId: 'tu1', willRetry: false, error: { message: 'Sign in again.' } });
        on.event('turn/completed', { threadId: 'th1', turn: { id: 'tu1', status: 'failed', error: null } });
      }, 10);
      return {};
    },
  };
  const hub = createHub({ codex: codexProvider(server) });
  t.after(() => hub.close());
  const id = await hub.create({ provider: 'codex', cwd: os.tmpdir(), text: 'hi', mode: 'ask' });
  await new Promise((r) => setTimeout(r, 60));
  let snap; (await hub.subscribe(id, (e) => { snap ||= e; }))();
  assert.deepEqual(snap.items.filter((i) => i.kind === 'note').map((i) => i.text), ['Sign in again.']);
  assert.equal(hub.state(id).line, 'Sign in again.');
});
