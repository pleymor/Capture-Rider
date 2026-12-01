// The confirmation toast after a capture: what it says, in French, and how
// it behaves for screen readers and timing.
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../src/ui/toast-content.js');

const saved = { kind: 'saved', path: 'C:\\Users\\Camille\\Pictures\\Screenshots\\2026-12-01T10-24-03_capture.png', filename: '2026-12-01T10-24-03_capture.png', copied: true };

test('a saved capture says so, names the file and offers Ouvrir and Afficher dans le dossier', () => {
  const c = T.toastContent(saved);
  assert.equal(c.title, 'Capture enregistrée');
  assert.equal(c.text, '2026-12-01T10-24-03_capture.png · copiée dans le presse-papiers');
  assert.deepEqual(c.actions.map((a) => a.label), ['Ouvrir', 'Afficher dans le dossier']);
  assert.equal(c.thumbnail, saved.path);
  assert.equal(c.role, 'status');
  assert.equal(c.autoClose, true);
});

test('without clipboard copy, only the file name is shown', () => {
  assert.equal(T.toastContent({ ...saved, copied: false }).text, '2026-12-01T10-24-03_capture.png');
});

test('a clipboard error is French, offers Réessayer la copie, is an alert and stays', () => {
  const c = T.toastContent({ ...saved, kind: 'clipboard-error', copied: false });
  assert.equal(c.title, 'Capture enregistrée, copie impossible');
  assert.match(c.text, /presse-papiers/);
  assert.match(c.text, /Le fichier est bien dans votre dossier/);
  assert.deepEqual(c.actions.map((a) => a.label), ['Réessayer la copie', 'Afficher dans le dossier']);
  assert.equal(c.role, 'alert');
  assert.equal(c.autoClose, false);
  assert.equal(c.error, true);
});

test('a copy without saving is confirmed without file actions', () => {
  const c = T.toastContent({ kind: 'copied' });
  assert.equal(c.title, 'Capture copiée');
  assert.deepEqual(c.actions, []);
  assert.equal(c.thumbnail, null);
});

test('the success toast closes after 6 s', () => {
  assert.equal(T.AUTO_CLOSE_MS, 6000);
});
