// The app and Store icons keep the sizes AppxManifest.xml and build-msix.ps1
// expect, and every icon the manifest names exists.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const icons = path.join(root, 'src-tauri', 'icons');

function pngSize(file) {
  const b = fs.readFileSync(file);
  assert.equal(b.toString('ascii', 1, 4), 'PNG', `${file} is not a PNG`);
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
}

test('Store and app logos have their nominal size', () => {
  const expected = {
    'StoreLogo.png': 50, 'Square30x30Logo.png': 30, 'Square44x44Logo.png': 44, 'Square71x71Logo.png': 71,
    'Square89x89Logo.png': 89, 'Square107x107Logo.png': 107, 'Square142x142Logo.png': 142,
    'Square150x150Logo.png': 150, 'Square284x284Logo.png': 284, 'Square310x310Logo.png': 310,
    '32x32.png': 32, '128x128.png': 128, '128x128@2x.png': 256,
  };
  for (const [name, size] of Object.entries(expected)) {
    assert.deepEqual(pngSize(path.join(icons, name)), [size, size], name);
  }
});

test('every icon named by the MSIX manifest exists', () => {
  const manifest = fs.readFileSync(path.join(root, 'src-tauri', 'AppxManifest.xml'), 'utf8');
  const names = [...manifest.matchAll(/icons\\([A-Za-z0-9x]+\.png)/g)].map((m) => m[1]);
  assert.ok(names.length >= 5);
  for (const n of names) assert.ok(fs.existsSync(path.join(icons, n)), n);
});

test('the Windows icon holds the small sizes the taskbar and tray use', () => {
  const b = fs.readFileSync(path.join(icons, 'icon.ico'));
  const sizes = [];
  for (let i = 0; i < b.readUInt16LE(4); i++) sizes.push(b[6 + i * 16] || 256);
  for (const s of [16, 24, 32, 48]) assert.ok(sizes.includes(s), `icon.ico lacks ${s} px`);
});
