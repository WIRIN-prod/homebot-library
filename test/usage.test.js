import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resetsIn } from '../lib/chat.js';

test('how long until a limit resets', () => {
  const now = 1_000_000_000;
  assert.equal(resetsIn(now + 59 * 60_000, now), '59m');
  assert.equal(resetsIn(now + 3 * 3_600_000 + 5 * 60_000, now), '3h 5m');
  assert.equal(resetsIn(now + 2 * 86_400_000 + 3 * 3_600_000, now), '2d 3h');
  assert.equal(resetsIn(now - 1, now), 'now');
});
