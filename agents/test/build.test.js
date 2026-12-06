import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { latestBuild } from '../build.js';

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bld-'));
const put = (file, text, age = 0) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); const t = (Date.now() - age) / 1000; fs.utimesSync(file, t, t); };

test('a build is the newest file in its folder, or the file itself', () => {
  const root = dir();
  put(`${root}/out/old.apk`, 'a', 60_000); put(`${root}/out/new.apk`, 'bb', 1000); put(`${root}/out/.hidden`, 'c'); put(`${root}/out/sub/deeper.apk`, 'd');
  const found = latestBuild(root, 'out');
  assert.deepEqual([path.basename(found.file), found.size], ['new.apk', 2]);
  assert.equal(path.basename(latestBuild(root, `${root}/out/old.apk`).file), 'old.apk'); // an absolute path, to a file
  assert.equal(latestBuild(root, 'nothing'), null);
  assert.equal(latestBuild(root, ''), null);
  fs.mkdirSync(`${root}/empty`);
  assert.equal(latestBuild(root, 'empty'), null);
});
