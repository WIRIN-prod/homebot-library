import test from 'node:test';
import assert from 'node:assert/strict';
import { shortened, stepSummary, toolKind, transcript } from '../lib/chat.js';

const user = (id) => ({ id, kind: 'user', text: id });
const tool = (id, name = 'Bash', status = 'ok') => ({ id, kind: 'tool', name, status });

test('three or more steps in a row fold into one row, and each reply is marked once', () => {
  const rows = transcript([user('u1'), tool('a'), { id: 'h', kind: 'thinking', text: 'hm' }, tool('b', 'Read'), { id: 't', kind: 'assistant', text: 'done' }, user('u2'), tool('c'), tool('d')], true);
  assert.deepEqual(rows.map((r) => [r.id, r.reply, r.steps?.length || 0]), [['u1', false, 0], ['a', true, 3], ['t', false, 0], ['u2', false, 0], ['c', true, 0], ['d', false, 0]]);
  assert.equal(stepSummary(rows[1].steps), '3 steps · Bash, Read');
  assert.equal(stepSummary([tool('1'), tool('2'), tool('3', 'Edit')]), '3 steps · Bash ×2, Edit');
});

test('hidden thinking and empty replies leave no row', () => {
  const rows = transcript([user('u'), { id: 'h', kind: 'thinking', text: 'hm' }, { id: 'e', kind: 'assistant', text: '' }, tool('a')], false);
  assert.deepEqual(rows.map((r) => [r.id, r.reply]), [['u', false], ['a', true]]);
});

test('paths are shown from the folder, or from home', () => {
  assert.equal(shortened('/home/sam/app/src/a.js', '/home/sam/app'), 'src/a.js');
  assert.equal(shortened('cat /home/sam/other/b', '/home/sam/app'), 'cat ~/other/b');
  assert.equal(shortened('/home/sam/app', ''), '~/app');
  assert.equal(shortened('/etc/hosts', '/'), '/etc/hosts');
  assert.deepEqual(['Bash', 'Edit files', 'Grep', 'mcp__x__y', 'Odd'].map(toolKind), ['shell', 'edit', 'search', 'mcp', 'other']);
});
