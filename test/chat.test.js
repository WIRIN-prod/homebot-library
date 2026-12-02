import test from 'node:test';
import assert from 'node:assert/strict';
import { applyEvent, libraryPath, linkTarget } from '../lib/chat.js';

test('live events build up the conversation', () => {
  let v = applyEvent(null, { type: 'snapshot', items: [{ id: 'a', kind: 'user', text: 'hi' }], asks: [], state: 'idle', mode: 'ask' });
  v = applyEvent(v, { type: 'state', state: 'working' });
  v = applyEvent(v, { type: 'item', item: { id: 'b', kind: 'assistant', text: '' } });
  v = applyEvent(v, { type: 'delta', id: 'b', text: 'Hel' });
  v = applyEvent(v, { type: 'delta', id: 'b', text: 'lo' });
  v = applyEvent(v, { type: 'delta', id: 'gone', text: 'x' });
  v = applyEvent(v, { type: 'item', item: { id: 'a', kind: 'user', text: 'hi there' } });
  v = applyEvent(v, { type: 'asks', asks: [{ id: 'q' }] });
  assert.deepEqual(v.items.map((i) => i.text), ['hi there', 'Hello']);
  assert.equal(v.state, 'working');
  assert.equal(v.asks.length, 1);
});

test('files inside the library open there; others do not', () => {
  assert.equal(libraryPath('/home/w1', '/home/w1/app/a.js'), 'app/a.js');
  assert.equal(libraryPath('/home/w1/', 'app/a.js', '/home/w1/x'), 'x/app/a.js');
  assert.equal(libraryPath('/home/w1', '/home/w10/a.js'), null);
  assert.equal(libraryPath('/home/w1', '/home/w1/../etc/passwd'), null);
  assert.equal(libraryPath('/home/w1', '/etc/passwd'), null);
});

test('links: web ones open outside, file ones open in the library, anything else is not a link', () => {
  assert.deepEqual(linkTarget('/home/w1', 'https://example.com/a'), { url: 'https://example.com/a' });
  assert.deepEqual(linkTarget('/home/w1', '/home/w1/app/a%20b.js:12', ''), { file: 'app/a b.js' });
  assert.deepEqual(linkTarget('/home/w1', 'src/a.js#L3', '/home/w1/app'), { file: 'app/src/a.js' });
  assert.deepEqual(linkTarget('/home/w1', '/etc/passwd', ''), {});
  assert.deepEqual(linkTarget('/home/w1', '', '/home/w1'), {});
  assert.deepEqual(linkTarget('/home/w1', '//evil.example/x', '/home/w1'), {});
});
