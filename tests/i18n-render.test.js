// Runs scripts/i18n-render/check.mjs (Chromium) when PLAYWRIGHT_CORE and
// CHROMIUM are set; skipped otherwise, so `npm test` needs no browser.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ready = process.env.PLAYWRIGHT_CORE && process.env.CHROMIUM;
test('long German, Russian, Tamil… strings fit the action bar, sheet, toast and rail', { skip: !ready && 'set PLAYWRIGHT_CORE and CHROMIUM to run the render check' }, () => {
  const out = path.join(require('node:os').tmpdir(), 'capture-rider-i18n-shots');
  const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'i18n-render', 'check.mjs'), out, 'all', 'none'], { encoding: 'utf8', timeout: 600000 });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});
