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
