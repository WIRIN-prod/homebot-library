import test from 'node:test';
import assert from 'node:assert/strict';
import { same } from '../lib/same.js';

test('an unchanged answer keeps the old object, a changed one replaces it', () => {
  const old = { sessions: [{ id: 'a', state: 'idle' }], error: '' };
  assert.equal(same(old, { sessions: [{ id: 'a', state: 'idle' }], error: '' }), old);
  const next = { sessions: [{ id: 'a', state: 'working' }], error: '' };
  assert.equal(same(old, next), next);
});
