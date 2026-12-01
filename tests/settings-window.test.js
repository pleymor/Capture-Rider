// Static checks on the settings window (index.html): title bar, rail, pages.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'src', 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'src', 'styles', 'app.css'), 'utf8');
const caps = JSON.parse(fs.readFileSync(path.join(root, 'src-tauri', 'capabilities', 'default.json'), 'utf8'));

test('only the title bar drags the window', () => {
  assert.match(html, /<header class="titlebar" data-tauri-drag-region>/);
  assert.doesNotMatch(html + css, /-webkit-app-region:\s*drag/);
  assert.ok(caps.permissions.includes('core:window:allow-start-dragging'));
});

test('the title bar has Réduire and Fermer buttons', () => {
  assert.match(html, /<button[^>]*id="btnMinimize"[^>]*aria-label="Réduire"/);
  assert.match(html, /<button[^>]*id="btnClose"[^>]*aria-label="Fermer/);
  assert.ok(caps.permissions.includes('core:window:allow-minimize'));
});

test('the rail holds Capturer, Général, Enregistrement, Horodatage and À propos', () => {
  const rail = html.match(/<nav class="rail"[\s\S]*?<\/nav>/)[0];
  const labels = [...rail.matchAll(/<button[^>]*>[\s\S]*?<span data-i18n="[^"]+">([^<]+)<\/span>/g)].map((m) => m[1].replace('&shy;', ''));
  assert.deepEqual(labels, ['Capturer', 'Général', 'Enregistrement', 'Horodatage', 'À propos']);
  assert.match(rail, /data-page="general" aria-current="page"/);
});

test('every page exists and scrolls when the window is short', () => {
  for (const p of ['general', 'saving', 'timestamp', 'about']) {
    assert.match(html, new RegExp(`<section class="page" id="page-${p}"`));
  }
  assert.match(css, /\.page \{[^}]*overflow-y: auto/);
});

test('switches are buttons with role="switch" and a label', () => {
  const switches = [...html.matchAll(/<button[^>]*role="switch"[^>]*>/g)].map((m) => m[0]);
  assert.ok(switches.length >= 4);
  for (const s of switches) assert.match(s, /aria-labelledby="[^"]+"/);
});

test('every setting of the old Options window is still there', () => {
  for (const id of ['autoStart', 'disableWindowsPrtScr', 'imageFormat', 'clipboardCopyToggle', 'confirmCapture', 'btnChangeFolder', 'btnResetFolder', 'timestampEnabled', 'timestampForm', 'btnResetTimestamp']) {
    assert.match(html, new RegExp(`id="${id}"`), `missing #${id}`);
  }
});

test('a setting the backend fails to save is reported on its page, not only in the console', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const js = fs.readFileSync(path.join(__dirname, '..', 'src', 'settings.js'), 'utf8');
  const html = fs.readFileSync(path.join(__dirname, '..', 'src', 'index.html'), 'utf8');
  assert.doesNotMatch(js, /invoke\('(set|reset)_[a-z_]+'[^;]*\.catch\(\(e\) => console\.error/,
    'a failed save must revert the control or show an error');
  assert.doesNotMatch(js, /catch \(e\) \{ console\.error\('(set|reset)_/);
  for (const id of ['generalError', 'savingError', 'timestampError']) {
    assert.match(html, new RegExp(`id="${id}" role="alert" hidden`), id);
  }
});

test('a capture that cannot start from the rail brings the settings back with the error', () => {
  const js = fs.readFileSync(path.join(root, 'src', 'settings.js'), 'utf8');
  assert.doesNotMatch(js, /invoke\('capture_from_settings'\)\.catch\(\(e\) => console\.error/);
  const lib = fs.readFileSync(path.join(root, 'src-tauri', 'src', 'lib.rs'), 'utf8');
  const body = lib.slice(lib.indexOf('async fn capture_from_settings'), lib.indexOf('async fn tokio_sleep_ms'));
  assert.match(body, /is_err\(\)[\s\S]*\.show\(\)/, 'the hidden settings window is shown again on error');
});
