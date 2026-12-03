import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appOffer, newer } from '../lib/app.js';

test('newer compares versions number by number', () => {
  assert.equal(newer('1.0.10', '1.0.9'), true);
  assert.equal(newer('1.0.0', '1.0.0'), false);
  assert.equal(newer('1.0.0', '1.1.0'), false);
  assert.equal(newer('2.0', '1.9.9'), true);
});

test('what the menu offers: the app in a browser, an update in an older app, otherwise nothing', () => {
  assert.equal(appOffer('1.0.0', null), 'Get the Android app');
  assert.equal(appOffer('1.1.0', '1.0.0'), 'Update app to 1.1.0');
  assert.equal(appOffer('1.0.0', '1.0.0'), null);
  assert.equal(appOffer(null, null), null); // no build on this server
});
