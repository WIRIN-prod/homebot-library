// Against a real Postgres: TEST_DATABASE_URL=postgres://postgres:testonly@127.0.0.1:15435/postgres npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../store.js';

const url = process.env.TEST_DATABASE_URL;

test('a chat is kept in order with whatever text it holds, and replaced when copied again', { skip: !url }, async () => {
  const store = createStore(url);
  const key = `claude:store-${Date.now()}`;
  const items = [{ id: 'u1', kind: 'user', text: 'nul \u0000, lone \ud800, emoji 🙂' }, { id: 'g', kind: 'tool', agent: {} }, { id: 'c', kind: 'tool', parent: 'g' }];
  assert.equal(await store.load(key), null);
  await store.save(key, { provider: 'claude', cwd: '/tmp', title: 'A chat', created: 5 }, 'v1', items);
  assert.deepEqual(await store.load(key, 'v1'), items);
  assert.equal(await store.load(key, 'v2'), null, 'an old copy is not used for a changed chat');
  assert.deepEqual(await store.load(key), items, 'but is there when the original is not');
  assert.deepEqual(await store.chat(key), { id: key.slice(7), provider: 'claude', cwd: '/tmp', title: 'A chat', created: 5, version: 'v1', gone: false });
  await store.save(key, { provider: 'claude', cwd: '/tmp', title: 'A chat', created: 5 }, 'v2', items.slice(0, 1));
  assert.equal((await store.load(key, 'v2')).length, 1);
  assert.ok((await store.kept()).includes(key));
  await store.gone(key);
  assert.ok((await store.archived()).some((c) => c.key === key));
  await store.close();
});

test('a database that is not there fails quickly', async () => {
  const store = createStore('postgres://nobody:x@127.0.0.1:1/none');
  await assert.rejects(store.load('claude:x'));
  await store.close();
});
