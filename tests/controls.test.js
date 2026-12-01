// Keyboard behaviour shared by the rail, segmented controls and swatches.
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../src/ui/controls.js');

test('arrow keys move to the next or previous item and wrap around', () => {
  assert.equal(C.nextIndex(0, 'ArrowRight', 3), 1);
  assert.equal(C.nextIndex(2, 'ArrowRight', 3), 0);
  assert.equal(C.nextIndex(0, 'ArrowLeft', 3), 2);
  assert.equal(C.nextIndex(1, 'ArrowDown', 3), 2);
  assert.equal(C.nextIndex(1, 'ArrowUp', 3), 0);
});

test('Home and End jump to the first and last item; other keys do nothing', () => {
  assert.equal(C.nextIndex(1, 'Home', 4), 0);
  assert.equal(C.nextIndex(1, 'End', 4), 3);
  assert.equal(C.nextIndex(1, 'a', 4), null);
  assert.equal(C.nextIndex(1, 'Tab', 4), null);
});

test('a stepper keeps its value within bounds', () => {
  assert.equal(C.stepValue(14, 1, 8, 72), 15);
  assert.equal(C.stepValue(72, 1, 8, 72), 72);
  assert.equal(C.stepValue(8, -1, 8, 72), 8);
  assert.equal(C.stepValue(NaN, 1, 8, 72), 8);
});

test('the focus trap ignores controls inside an inert part of the container', () => {
  const el = (name, inert = false) => ({
    name, disabled: false, offsetParent: {}, tabIndex: 0, focused: false,
    closest: (sel) => (sel === '[inert]' && inert ? {} : null),
    focus() { this.focused = true; },
  });
  const close = el('close');
  const toggle = el('timestamp switch');
  const swatch = el('colour swatch', true); // the grid is inert while the timestamp is off
  const container = { querySelectorAll: () => [close, toggle, swatch] };
  const prev = global.document;
  global.document = { activeElement: toggle };
  let prevented = false;
  try {
    C.trapFocus(container, { key: 'Tab', shiftKey: false, preventDefault: () => { prevented = true; } });
  } finally {
    global.document = prev;
  }
  assert.ok(prevented, 'Tab on the last reachable control stays in the sheet');
  assert.ok(close.focused, 'and wraps to the first one');
});
