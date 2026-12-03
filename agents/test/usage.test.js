import test from 'node:test';
import assert from 'node:assert/strict';
import { createHub } from '../hub.js';
import { claudeProvider, claudeLimits } from '../claude.js';
import { codexProvider, codexLimits } from '../codex.js';
import { fakeProvider } from '../fake.js';

const at = '2026-12-03T04:49:59.940Z';

test('Claude: the 5-hour and weekly limits, with when they reset', () => {
  assert.deepEqual(claudeLimits({ rate_limits_available: true, rate_limits: {
    five_hour: { utilization: 68, resets_at: at }, seven_day: { utilization: 50, resets_at: null }, seven_day_opus: null,
    model_scoped: [{ display_name: 'Fable', utilization: 10, resets_at: at }] } }), [
    { label: '5 hours', used: 68, resets: Date.parse(at) },
    { label: 'Week', used: 50, resets: null },
    { label: 'Week · Fable', used: 10, resets: Date.parse(at) }]);
  assert.deepEqual(claudeLimits({ rate_limits_available: false, rate_limits: null }), []);
});

test('Codex: windows are named by their length; reset times arrive in seconds', () => {
  assert.deepEqual(codexLimits({ rateLimits: { primary: { usedPercent: 12, windowDurationMins: 300, resetsAt: 1796000000 }, secondary: { usedPercent: 40, windowDurationMins: 10080, resetsAt: null } } }), [
    { label: '5 hours', used: 12, resets: 1796000000000 }, { label: 'Week', used: 40, resets: null }]);
  assert.deepEqual(codexLimits({ rateLimits: { primary: { usedPercent: 1, windowDurationMins: 1440, resetsAt: null }, secondary: null } }), [{ label: '1 day', used: 1, resets: null }]);
});

test('a revoked Codex sign-in says what to do', async () => {
  const codex = codexProvider({ call: async () => { throw new Error('failed to fetch codex rate limits: 401 Unauthorized; token_revoked'); }, threads: new Map() });
  await assert.rejects(codex.usage(), /Sign in to Codex again/);
});

test('Claude usage is asked of a process that is never sent a message, and that process is closed', async () => {
  let closed = 0, asked;
  const sdk = { query: () => ({ usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET: async (o) => { asked = o; return { rate_limits_available: true, rate_limits: { five_hour: { utilization: 1, resets_at: at } } }; }, close: () => closed++ }) };
  assert.equal((await claudeProvider(sdk).usage()).length, 1);
  assert.deepEqual(asked, { skipBehaviors: true });
  assert.equal(closed, 1);
});

test('the hub asks at most once a minute, and again after a failure', async (t) => {
  let calls = 0, broken = true;
  const claude = { ...fakeProvider('claude'), usage: async () => { calls++; if (broken) throw new Error('offline'); return []; } };
  const hub = createHub({ claude });
  t.after(() => hub.close());
  await assert.rejects(hub.usage('claude'), (e) => e.status === 502);
  broken = false;
  await hub.usage('claude'); await hub.usage('claude');
  assert.equal(calls, 2);
  assert.throws(() => hub.usage('nobody'), (e) => e.status === 400);
});
