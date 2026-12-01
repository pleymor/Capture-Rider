// The overlay previews the timestamp exactly as add_timestamp_to_image (lib.rs)
// draws it: same banner height, paddings, colours and text format.
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../src/ui/timestamp-preview.js');

const base = {
  enabled: true, fontSize: 14, type: 'banner-dark', textColor: 'white',
  textAlign: 'center', position: 'bottom', bold: false, italic: false, underline: false,
};
const zone = { x: 100, y: 50, width: 400, height: 300 };

test('the timestamp text has the same format as the saved image', () => {
  assert.equal(P.formatTimestamp(new Date(2026, 11, 1, 9, 4, 3)), '01/12/2026 09:04:03');
});

test('banner height is font size + 20, at least 30 (image pixels)', () => {
  assert.equal(P.bannerHeight(14), 34);
  assert.equal(P.bannerHeight(8), 30);
  assert.equal(P.bannerHeight(40), 60);
});

test('font size is kept between 8 and 72, and falls back to 14', () => {
  assert.equal(P.clampFontSize(5), 8);
  assert.equal(P.clampFontSize(100), 72);
  assert.equal(P.clampFontSize('abc'), 14);
  assert.equal(P.clampFontSize('20'), 20);
});

test('a bottom banner is drawn under the zone, a top banner above it', () => {
  const bottom = P.layout(zone, base, 1, 120);
  assert.deepEqual(bottom.banner, { x: 100, y: 350, width: 400, height: 34, color: '#333333' });
  const top = P.layout(zone, { ...base, position: 'top', type: 'banner-light' }, 1, 120);
  assert.deepEqual(top.banner, { x: 100, y: 16, width: 400, height: 34, color: '#f5f5f5' });
});

test('banner text uses a 20 px padding when aligned left or right', () => {
  assert.equal(P.layout(zone, { ...base, textAlign: 'left' }, 1, 120).text.x, 120);
  assert.equal(P.layout(zone, { ...base, textAlign: 'right' }, 1, 120).text.x, 100 + 400 - 120 - 20);
  assert.equal(P.layout(zone, base, 1, 120).text.x, 100 + (400 - 120) / 2);
});

test('overlay text sits inside the zone with a 10 px padding', () => {
  const l = P.layout(zone, { ...base, type: 'overlay', textAlign: 'left' }, 1, 120);
  assert.equal(l.banner, null);
  assert.equal(l.text.x, 110);
  assert.equal(l.text.y, 50 + 300 - 14 - 10);
  assert.equal(P.layout(zone, { ...base, type: 'overlay', position: 'top' }, 1, 120).text.y, 60);
});

test('sizes are scaled from image pixels to the overlay (150 % scaling)', () => {
  const l = P.layout(zone, base, 1 / 1.5, 80);
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);
  near(l.banner.height, 34 / 1.5);
  near(l.text.size, 14 / 1.5);
});

test('the extent covers the zone plus its banner, or the zone alone', () => {
  assert.deepEqual(P.extent(zone, base, 1), { x: 100, y: 50, width: 400, height: 334 });
  assert.deepEqual(P.extent(zone, { ...base, position: 'top' }, 1), { x: 100, y: 16, width: 400, height: 334 });
  assert.deepEqual(P.extent(zone, { ...base, type: 'overlay' }, 1), zone);
  assert.deepEqual(P.extent(zone, { ...base, enabled: false }, 1), zone);
  assert.deepEqual(P.extent(zone, null, 1), zone);
});

test('the nine text colours match the saved image', () => {
  assert.deepEqual(Object.keys(P.COLOURS), ['white', 'black', 'gray', 'red', 'green', 'blue', 'yellow', 'cyan', 'magenta']);
  assert.equal(P.COLOURS.gray.hex, '#808080');
  assert.equal(P.COLOURS.white.key, 'colour.white');
});

test('the preview follows the date format of the interface language', () => {
  assert.equal(P.formatTimestamp(new Date(2026, 11, 1, 9, 4, 3), '%d.%m.%Y %H:%M:%S'), '01.12.2026 09:04:03');
  assert.equal(P.formatTimestamp(new Date(2026, 11, 1, 21, 4, 3), '%m/%d/%Y %I:%M:%S %p'), '12/01/2026 09:04:03 PM');
});

test('the preview text is drawn left to right even in a right-to-left interface', () => {
  const calls = {};
  const ctx = new Proxy({ measureText: () => ({ width: 100 }) }, {
    get: (o, k) => (k in o ? o[k] : () => {}),
    set: (o, k, v) => { calls[k] = v; return true; },
  });
  P.draw(ctx, zone, base, 1, new Date(2026, 11, 1, 9, 4, 3), '%d/%m/%Y %H:%M:%S');
  assert.equal(calls.direction, 'ltr');
  assert.equal(calls.textAlign, 'left');
});
