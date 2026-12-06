import test from 'node:test';
import assert from 'node:assert/strict';
import { isClutter, latestByProject, quickReplies } from '../lib/chat.js';

const projects = [{ id: 'all', cwd: '/' }, { id: 'app', cwd: '/home/u/app' }, { id: 'scratch', cwd: '/tmp/kept' }];
const chat = (cwd, title = 'a chat', more = {}) => ({ cwd, title, ...more });

test('cron jobs and chats run from /tmp are clutter', () => {
  assert.ok(isClutter(chat('/home/u/.openclaw/x', '[cron:ab12 review] Review'), projects));
  assert.ok(isClutter(chat('/tmp'), projects));
  assert.ok(isClutter(chat('/tmp/claude-1/work'), projects));
  assert.ok(!isClutter(chat('/home/u/app'), projects));
  assert.ok(!isClutter(chat('/tmpfiles'), projects));
});

test('a project made inside /tmp keeps its chats', () => {
  assert.ok(!isClutter(chat('/tmp/kept/sub'), projects));
});

test('each project’s latest chat: its own folder, newest first, nothing hidden or gone', () => {
  const latest = latestByProject(projects, [
    chat('/home/u/app', 'old', { id: 'a', updated: 1 }),
    chat('/home/u/app/src', 'new', { id: 'b', updated: 3 }),
    chat('/home/u/app', 'deleted', { id: 'c', updated: 9, archived: true }),
    chat('/home/u/app', '[cron:1] x', { id: 'd', updated: 8 }),
    chat('/etc', 'server', { id: 'e', updated: 2 }),
  ]);
  assert.equal(latest.get('app').id, 'b');
  assert.equal(latest.get('all').id, 'e');
  assert.equal(latest.has('scratch'), false);
});

test('quick replies: the usual three until you choose your own', () => {
  assert.deepEqual(quickReplies(null), ['status', 'continue', 'retry']);
  assert.deepEqual(quickReplies(' ship it \n\nstatus\nstatus\n'), ['ship it', 'status']);
  assert.deepEqual(quickReplies(''), []);
});
