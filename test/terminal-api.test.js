import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tmux, wsUrl, hostPath, W } from '../lib/terminal/api.js';

test('paths and urls', () => {
  assert.equal(hostPath('/home/w1', ''), '/home/w1');
  assert.equal(hostPath('/home/w1', "a b/it's/ü"), "/home/w1/a b/it's/ü");
  assert.equal(wsUrl({ protocol: 'https:', host: 'h:1' }, { s: 'a b' }), 'wss://h:1/tmux/ws?s=a+b');
  assert.equal(W('a b', 2), '/api/windows/a%20b/2');
});
test('401 asks for sign-in, outages say so', async () => {
  let asked = 0;
  globalThis.fetch = async () => new Response('{}', { status: 401 });
  await assert.rejects(tmux('/api/sessions', { onUnauthorized: () => asked++ }), { status: 401 });
  assert.equal(asked, 1);
  globalThis.fetch = async () => new Response('', { status: 502 });
  await assert.rejects(tmux('/api/sessions'), { status: 502, message: /reach the terminal server/ });
  globalThis.fetch = async () => { throw new TypeError('network'); };
  await assert.rejects(tmux('/api/sessions'), { status: 502 });
});
