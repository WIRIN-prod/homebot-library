import { test } from 'node:test';
import assert from 'node:assert/strict';
import { linkPaths, linkTarget, pathLike } from '../lib/chat.js';

test('what reads as a file or folder path', () => {
  for (const yes of ['/home/w1/app/a.js', '/home/w1/uploads/', '~/.config/homebot/android/', 'app/ui/chat.js:201', 'README.md', 'dist/homebot.apk', 'app/ui/', '/home/w1/a b/note.md', '/home/w1/app/Dockerfile']) assert.ok(pathLike(yes), yes);
  for (const no of ['npm test', '/api/health', '/graphify', '/docs:ro', 'and/or', 'Node', 'e.g.', 'example.com', 'v1.0.0', 'https://x.dev/a.js', '//evil.example/a.js', 'cat a.md', '--out=a.log', '@types/node']) assert.ok(!pathLike(no), no);
});

const text = (value) => ({ type: 'text', value });
const code = (value) => ({ type: 'inlineCode', value });
const run = (...children) => { const tree = { type: 'root', children: [{ type: 'paragraph', children }] }; linkPaths()(tree); return tree.children[0].children; };

test('paths and addresses in a reply become links', () => {
  const [before, link, after] = run(text('Saved to /home/w1/out/app.apk. Done'));
  assert.equal(before.value, 'Saved to ');
  assert.deepEqual(link, { type: 'link', url: '/home/w1/out/app.apk', children: [text('/home/w1/out/app.apk')] });
  assert.equal(after.value, '. Done');
  assert.deepEqual(run(code('chat.js:12')), [{ type: 'link', url: 'chat.js', children: [code('chat.js:12')] }]);
  assert.equal(run(code('https://localhost:18444/x'))[0].url, 'https://localhost:18444/x');
  assert.deepEqual(run(code('npm test')), [code('npm test')]);
});

test('text already in a link, and web addresses, are left alone', () => {
  const link = { type: 'link', url: 'https://x.dev', children: [text('/home/w1/a.js'), code('b.md')] };
  assert.deepEqual(run(structuredClone(link)), [link]);
  assert.deepEqual(run(text('see https://x.dev/home/a.js now')), [text('see https://x.dev/home/a.js now')]);
});

test('~ is the home of the account the agents run as', () => {
  assert.deepEqual(linkTarget('/', '~/notes/a.md', '/srv', '/home/me'), { file: 'home/me/notes/a.md' });
  assert.deepEqual(linkTarget('/', '~/a.md', '/srv', ''), {});
});
