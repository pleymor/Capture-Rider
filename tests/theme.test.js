const test = require('node:test');
const assert = require('node:assert/strict');
const Theme = require('../src/ui/theme.js');

test('Auto follows the Windows theme', () => {
  assert.equal(Theme.resolveTheme('auto', true), 'dark');
  assert.equal(Theme.resolveTheme('auto', false), 'light');
});

test('Clair and Sombre force a theme whatever Windows uses', () => {
  assert.equal(Theme.resolveTheme('light', true), 'light');
  assert.equal(Theme.resolveTheme('dark', false), 'dark');
});

test('an unknown or missing setting is treated as Auto', () => {
  assert.equal(Theme.normalizeSetting(undefined), 'auto');
  assert.equal(Theme.normalizeSetting('purple'), 'auto');
  assert.equal(Theme.normalizeSetting('dark'), 'dark');
  assert.equal(Theme.resolveTheme(null, true), 'dark');
});

test('the boot script sets data-theme from the cached setting before first paint', () => {
  const root = { dataset: {} };
  const storage = { getItem: (k) => (k === Theme.STORAGE_KEY ? 'light' : null) };
  const media = { matches: true, addEventListener() {} };
  Theme.boot({ root, storage, matchMedia: () => media });
  assert.equal(root.dataset.theme, 'light');
});

test('the boot script survives a storage that throws (private mode, blocked storage)', () => {
  const root = { dataset: {} };
  const storage = { getItem() { throw new Error('denied'); } };
  const media = { matches: true, addEventListener() {} };
  Theme.boot({ root, storage, matchMedia: () => media });
  assert.equal(root.dataset.theme, 'dark');
});

test('with Auto, a change of the Windows theme is applied live', () => {
  const root = { dataset: {} };
  let listener = null;
  const media = { matches: false, addEventListener: (_t, fn) => { listener = fn; } };
  Theme.boot({ root, storage: { getItem: () => 'auto' }, matchMedia: () => media });
  assert.equal(root.dataset.theme, 'light');
  media.matches = true;
  listener();
  assert.equal(root.dataset.theme, 'dark');
});
