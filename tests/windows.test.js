// Every window uses the shared Rider styles, boots its theme before first
// paint, is in French, and is allowed by the capability.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const src = path.join(root, 'src');
const read = (p) => fs.readFileSync(path.join(src, p), 'utf8');
const pages = fs.readdirSync(src).filter((f) => f.endsWith('.html'));
const caps = JSON.parse(fs.readFileSync(path.join(root, 'src-tauri', 'capabilities', 'default.json'), 'utf8'));
const lib = fs.readFileSync(path.join(root, 'src-tauri', 'src', 'lib.rs'), 'utf8');

test('every window links the shared stylesheet and boots the theme in <head>', () => {
  for (const page of pages) {
    const html = read(page);
    assert.match(html, /<link rel="stylesheet" href="styles\/app\.css">/, `${page} must link styles/app.css`);
    const boot = html.indexOf('<script src="ui/theme.js"></script>');
    assert.ok(boot > 0 && boot < html.indexOf('</head>'), `${page} must load ui/theme.js in <head>`);
    assert.doesNotMatch(html, /<style>/, `${page} must not keep inline styles`);
  }
});

test('every window is in French', () => {
  for (const page of pages) assert.match(read(page), /<html lang="fr"[ >]/, page);
});

test('every window opened by the backend is in the capability, and only those', () => {
  const labels = [...lib.matchAll(/WebviewWindowBuilder::new\(\s*app,\s*"([^"]+)"/g)].map((m) => m[1]).sort();
  assert.deepEqual([...caps.windows].sort(), labels);
});

test('the separate save dialog is gone', () => {
  assert.ok(!pages.includes('filename-dialog.html'));
  assert.doesNotMatch(lib, /filename-dialog|focus_dialog/);
});

test('no English message reaches the user', () => {
  assert.doesNotMatch(lib, /Screenshot saved but clipboard copy failed/);
});
