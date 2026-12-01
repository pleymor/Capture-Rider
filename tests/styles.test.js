// Static checks on the shared Rider styles: fonts are bundled with their
// licence, and the tokens keep the contrast ratios listed in the design README.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const src = path.join(__dirname, '..', 'src');
const read = (p) => fs.readFileSync(path.join(src, p), 'utf8');
const css = read('styles/app.css');

test('Bricolage Grotesque is bundled with its OFL licence', () => {
  for (const f of ['bricolage-grotesque-latin.woff2', 'bricolage-grotesque-latin-ext.woff2', 'OFL.txt']) {
    assert.ok(fs.existsSync(path.join(src, 'fonts', f)), `missing src/fonts/${f}`);
  }
  assert.match(read('fonts/OFL.txt'), /SIL Open Font License, Version 1\.1/);
  assert.match(css, /url\("\.\.\/fonts\/bricolage-grotesque-latin\.woff2"\)/);
});

// WCAG relative luminance and contrast ratio.
function luminance(hex) {
  const c = hex.replace('#', '').match(/../g).map((h) => parseInt(h, 16) / 255);
  const lin = c.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}
function contrast(a, b) {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}
function tokens(block) {
  const out = {};
  for (const m of block.matchAll(/--([a-z-]+):\s*(#[0-9a-fA-F]{6})/g)) out[m[1]] = m[2];
  return out;
}
const light = tokens(css.match(/:root, :root\[data-theme="light"\] \{([\s\S]*?)\n\}/)[1]);
const dark = { ...light, ...tokens(css.match(/:root\[data-theme="dark"\] \{([\s\S]*?)\n\}/)[1]) };

test('the accent is cobalt (#2F55D4 light, #7C9BFF dark)', () => {
  assert.equal(light.brand.toLowerCase(), '#2f55d4');
  assert.equal(dark.brand.toLowerCase(), '#7c9bff');
});

for (const [name, t] of [['light', light], ['dark', dark]]) {
  test(`contrast ratios from the README hold in ${name}`, () => {
    const pairs = [
      ['on-brand', 'brand', 4.5],
      ['brand-text', 'surface', 4.5],
      ['brand-on-frame', 'frame', 4.5],
      ['muted', 'surface', 4.5],
      ['muted', 'canvas', 4.5],
      ['frame-muted', 'frame', 4.5],
      ['stroke-strong', 'surface', 3],
      ['brand', 'surface', 3],
      ['focus', 'surface', 3],
      ['danger', 'surface', 4.5],
    ];
    for (const [fg, bg, min] of pairs) {
      const r = contrast(t[fg], t[bg]);
      assert.ok(r >= min, `${fg} on ${bg}: ${r.toFixed(2)} < ${min}`);
    }
  });
}

test('high contrast and reduced motion are honoured', () => {
  assert.match(css, /@media \(forced-colors: active\)/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
});
