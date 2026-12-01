const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../src/selection-geometry.js');

// Composed desktop 4480x1640 px: secondary 1920x1080 on the left (raised by
// 200 px, so negative virtual coordinates), primary 2560x1440 on the right.
const monitors = [
  { x: 1920, y: 200, width: 2560, height: 1440, primary: true },
  { x: 0, y: 0, width: 1920, height: 1080, primary: false },
];

test('monitors are scaled from image pixels to the window viewport (150% scaling)', () => {
  const round = (m) => ({ ...m, x: Math.round(m.x), y: Math.round(m.y), width: Math.round(m.width), height: Math.round(m.height) });
  const css = G.monitorsToCss(monitors, 4480, 1640, 4480 / 1.5, 1640 / 1.5).map(round);
  assert.deepEqual(css[1], { x: 0, y: 0, width: 1280, height: 720, primary: false });
  assert.deepEqual(css[0], { x: 1280, y: 133, width: 1707, height: 960, primary: true });
});

test('a click selects the whole monitor under the cursor', () => {
  const css = G.monitorsToCss(monitors, 4480, 1640, 4480, 1640);
  const view = { width: 4480, height: 1640 };
  assert.deepEqual(G.fullMonitorSelection(css, { x: 100, y: 100 }, view), { x: 0, y: 0, width: 1920, height: 1080 });
  assert.deepEqual(G.fullMonitorSelection(css, { x: 3000, y: 900 }, view), { x: 1920, y: 200, width: 2560, height: 1440 });
});

test('full-screen selection falls back to the primary monitor, then the viewport', () => {
  const css = G.monitorsToCss(monitors, 4480, 1640, 4480, 1640);
  const view = { width: 4480, height: 1640 };
  // Point in the gap below the secondary monitor.
  assert.deepEqual(G.fullMonitorSelection(css, { x: 10, y: 1500 }, view), { x: 1920, y: 200, width: 2560, height: 1440 });
  assert.deepEqual(G.fullMonitorSelection([], null, view), { x: 0, y: 0, width: 4480, height: 1640 });
});

// ── Bars and sheet on the overlay (placed on the monitor holding the zone) ──
const screen = { x: 0, y: 0, width: 1280, height: 800, primary: true };
const bar = { width: 540, height: 48 };

test('the bars and the sheet go to the monitor holding the centre of the zone', () => {
  const css = G.monitorsToCss(monitors, 4480, 1640, 4480, 1640);
  assert.equal(G.monitorForZone(css, { x: 100, y: 100, width: 400, height: 300 }).primary, false);
  assert.equal(G.monitorForZone(css, { x: 1800, y: 300, width: 400, height: 300 }).primary, true);
  // Centre in a gap between monitors: primary.
  assert.equal(G.monitorForZone(css, { x: 0, y: 1300, width: 40, height: 40 }).primary, true);
});

test('the action bar sits under the zone, right-aligned with it', () => {
  const zone = { x: 430, y: 190, width: 580, height: 404 };
  assert.deepEqual(G.placeActionBar(zone, bar, screen), { x: 1010 - 540, y: 594 + 12 });
});

test('the action bar goes above the zone when there is no room below, inside it when neither fits', () => {
  assert.deepEqual(G.placeActionBar({ x: 430, y: 300, width: 580, height: 480 }, bar, screen), { x: 470, y: 300 - 12 - 48 });
  assert.deepEqual(G.placeActionBar({ x: 0, y: 0, width: 1280, height: 800 }, bar, screen), { x: 1280 - 12 - 540, y: 800 - 12 - 48 });
});

test('the action bar never leaves the monitor sideways', () => {
  assert.equal(G.placeActionBar({ x: 20, y: 100, width: 100, height: 100 }, bar, screen).x, 12);
});

test('the size badge sits above the zone, or inside it at the top of the screen', () => {
  const badge = { width: 110, height: 26 };
  assert.deepEqual(G.placeSizeBadge({ x: 430, y: 190, width: 580, height: 370 }, badge, screen), { x: 430, y: 190 - 10 - 26 });
  assert.deepEqual(G.placeSizeBadge({ x: 0, y: 0, width: 1280, height: 800 }, badge, screen), { x: 8, y: 8 });
});

test('the sheet docks to the edge away from the zone', () => {
  const left = G.placeSheet({ x: 430, y: 190, width: 580, height: 404 }, screen, 400);
  assert.deepEqual(left, { x: 12, y: 12, width: 400, height: 800 - 12 - 60, side: 'left' });
  const right = G.placeSheet({ x: 50, y: 100, width: 300, height: 200 }, screen, 400);
  assert.equal(right.side, 'right');
  assert.equal(right.x, 1280 - 12 - 400);
});

test('on a narrow monitor the sheet takes the monitor width', () => {
  const narrow = { x: 1280, y: 0, width: 360, height: 640 };
  assert.equal(G.placeSheet({ x: 1300, y: 10, width: 50, height: 50 }, narrow, 400).width, 360 - 24);
});

test('with the sheet open, the action bar stays in the free part of the monitor', () => {
  const zone = { x: 430, y: 190, width: 580, height: 404 };
  const sheet = G.placeSheet(zone, screen, 400);
  const area = G.areaBesideSheet(screen, sheet);
  assert.deepEqual(area, { x: 424, y: 0, width: 856, height: 800, primary: true });
  const zoneUnderSheet = { x: 20, y: 100, width: 300, height: 200 };
  assert.ok(G.placeActionBar(zoneUnderSheet, bar, G.areaBesideSheet(screen, { ...sheet, side: 'left' })).x >= 424 + 12);
});

test('the hint bar is centred near the bottom of the monitor', () => {
  assert.deepEqual(G.placeHintBar(screen, { width: 400, height: 44 }), { x: 440, y: 800 - 72 - 44 });
});
