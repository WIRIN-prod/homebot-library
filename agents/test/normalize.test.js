import test from 'node:test';
import assert from 'node:assert/strict';
import { claudeReader } from '../claude.js';
import { codexItem } from '../codex.js';

const read = (messages) => { const out = []; const r = claudeReader((e) => out.push(e)); messages.forEach(r); return out; };
const items = (events) => { const m = new Map(); for (const e of events) { if (e.type === 'item') m.set(e.item.id, e.item); if (e.type === 'delta') m.get(e.id).text += e.text; } return [...m.values()].map(({ id, ...rest }) => rest); };
const stream = (event) => ({ type: 'stream_event', event });

test('Claude: streamed text and the final message are one bubble', () => {
  const events = read([
    stream({ type: 'message_start', message: { id: 'm1' } }),
    stream({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }),
    stream({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Hel' } }),
    stream({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'lo' } }),
    { type: 'assistant', uuid: 'u1', message: { id: 'm1', content: [{ type: 'text', text: 'Hello' }] } },
  ]);
  assert.deepEqual(items(events), [{ kind: 'assistant', text: 'Hello' }]);
});

test('Claude: a tool call becomes one step that finishes with its result', () => {
  const events = read([
    { type: 'assistant', uuid: 'u1', message: { id: 'm1', content: [{ type: 'tool_use', id: 't1', name: 'Edit', input: { file_path: '/home/x/a.js', old_string: 'a', new_string: 'b' } }] } },
    { type: 'user', uuid: 'u2', message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: [{ type: 'text', text: 'ok' }] }] } },
    { type: 'assistant', uuid: 'u3', message: { id: 'm2', content: [{ type: 'tool_use', id: 't2', name: 'Bash', input: { command: 'npm test' } }] } },
    { type: 'user', uuid: 'u4', message: { content: [{ type: 'tool_result', tool_use_id: 't2', content: 'boom', is_error: true }] } },
  ]);
  assert.deepEqual(items(events), [
    { kind: 'tool', name: 'Edit', summary: '/home/x/a.js', files: ['/home/x/a.js'], status: 'ok', output: 'ok', diff: '- a\n+ b' },
    { kind: 'tool', name: 'Bash', summary: 'npm test', files: [], status: 'error', output: 'boom' },
  ]);
});

test('Claude: your messages show, machinery does not, and subagent text stays under its call', () => {
  const events = read([
    { type: 'user', uuid: 'a', message: { role: 'user', content: 'fix it' } },
    { type: 'user', uuid: 'b', message: { content: '<system-reminder>x</system-reminder>' } },
    { type: 'user', uuid: 'c', isMeta: true, message: { content: 'Caveat: …' } },
    { type: 'user', uuid: 'd', message: { content: [{ type: 'text', text: 'and this' }] } },
    { type: 'assistant', uuid: 'e', parent_tool_use_id: 't9', message: { id: 'z', content: [{ type: 'text', text: 'inside a subagent' }] } },
  ]);
  assert.deepEqual(items(events), [{ kind: 'user', text: 'fix it' }, { kind: 'user', text: 'and this' }, { kind: 'assistant', text: 'inside a subagent', parent: 't9' }]);
});

test('Codex items map to the same shapes', () => {
  assert.deepEqual(codexItem({ type: 'userMessage', id: '1', content: [{ type: 'text', text: 'hi' }] }), { id: '1', kind: 'user', text: 'hi' });
  assert.deepEqual(codexItem({ type: 'agentMessage', id: '2', text: 'yo' }), { id: '2', kind: 'assistant', text: 'yo' });
  assert.deepEqual(codexItem({ type: 'commandExecution', id: '3', command: 'ls', status: 'completed', exitCode: 1, aggregatedOutput: 'no' }),
    { id: '3', kind: 'tool', name: 'Run', summary: 'ls', files: [], status: 'error', output: 'no' });
  assert.deepEqual(codexItem({ type: 'fileChange', id: '4', status: 'inProgress', changes: [{ path: '/a', diff: '+1' }, { path: '/b', diff: '-1' }] }),
    { id: '4', kind: 'tool', name: 'Edit files', summary: '/a, /b', files: ['/a', '/b'], status: 'running', output: '', diff: '+1\n-1' });
  assert.equal(codexItem({ type: 'reasoning', id: '5' }), null);
});

test('a permission request keeps the whole command, a step row only its start', async () => {
  const { summarize } = await import('../claude.js');
  const command = `echo ${'x'.repeat(900)} && rm -rf /tmp/x`;
  assert.equal(summarize({ command }, 4000), command);
  assert.ok(summarize({ command }).length < 320);
});
