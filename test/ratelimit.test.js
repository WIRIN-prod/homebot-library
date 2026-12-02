import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLimiter } from '../lib/ratelimit.js';

test('locks one address after 5 failures and unlocks after 15 minutes', () => {
  let t = 0; const l = createLimiter({ now: () => t });
  for (let i = 0; i < 5; i++) { assert.equal(l.allowed('a'), true); l.fail('a'); }
  assert.equal(l.allowed('a'), false);
  assert.equal(l.allowed('b'), true);
  t = 900_001;
  assert.equal(l.allowed('a'), true);
});
test('50 failures across addresses lock everyone', () => {
  const l = createLimiter({ now: () => 0 });
  for (let i = 0; i < 50; i++) l.fail(`ip${i}`);
  assert.equal(l.allowed('new'), false);
});
test('success clears that address', () => {
  const l = createLimiter({ now: () => 0 });
  for (let i = 0; i < 4; i++) l.fail('a');
  l.succeed('a'); l.fail('a');
  assert.equal(l.allowed('a'), true);
});
