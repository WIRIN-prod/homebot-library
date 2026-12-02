const test = require('node:test');
const assert = require('node:assert/strict');

test('sticky Ctrl turns the next key into its control code, once', async () => {
  const { applyMods } = await import('../lib/terminal/keys.js');
  const mods = { ctrl: true, alt: false };
  assert.equal(applyMods('c', mods), '\x03');
  assert.equal(mods.ctrl, false);
  assert.equal(applyMods('c', mods), 'c');
  assert.equal(applyMods(' ', { ctrl: true, alt: false }), '\x00');
});

test('Alt prefixes Escape; Ctrl leaves arrows and longer text alone', async () => {
  const { applyMods } = await import('../lib/terminal/keys.js');
  assert.equal(applyMods('b', { ctrl: false, alt: true }), '\x1bb');
  assert.equal(applyMods('\x1b[A', { ctrl: true, alt: false }), '\x1b[A');
});
