// The app is called Capture Rider (formerly Smart PrtScr): every name a user
// can see says so. Internal keys that tie existing installs together keep the
// old spelling on purpose (see src-tauri/src/identity.rs).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const src = path.join(root, 'src');
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8');
const pages = fs.readdirSync(src).filter((f) => f.endsWith('.html'));
const lib = read('src-tauri', 'src', 'lib.rs');
const OLD = /Smart[ -]?PrtScr/i;

test('every window title starts with Capture Rider', () => {
  for (const page of pages) {
    const title = read('src', page).match(/<title>([^<]*)<\/title>/);
    assert.ok(title, `${page} has a <title>`);
    assert.match(title[1], /^Capture Rider( · .+)?$/, page);
  }
});

test('no page shows the old name', () => {
  for (const page of pages) assert.doesNotMatch(read('src', page), OLD, page);
});

test('backend windows, tray tooltip and tray menu use the new name', () => {
  const titles = [...lib.matchAll(/\.title\("([^"]+)"\)/g)].map((m) => m[1]);
  assert.ok(titles.length > 0);
  for (const t of titles) assert.match(t, /^Capture Rider/, t);
  // Tray tooltip and Quitter come from the locales, in every language.
  assert.match(lib, /\.tooltip\(i18n::t\(lang, "tray\.tooltip"\)\)/);
  const fr = JSON.parse(read('src', 'i18n', 'locales', 'fr.json'));
  assert.match(fr['tray.tooltip'], /^Capture Rider /);
  assert.equal(fr['tray.quit'], 'Quitter Capture Rider');
  for (const f of fs.readdirSync(path.join(root, 'src', 'i18n', 'locales'))) {
    assert.doesNotMatch(read('src', 'i18n', 'locales', f), OLD, f);
  }
  // No string literal keeps the old name: the hotkey window class and the
  // About links (repository renamed to Capture-Rider) were renamed too.
  const strings = [...lib.matchAll(/"([^"\n]*)"/g)].map((m) => m[1]).filter((s) => OLD.test(s));
  assert.deepEqual(strings, []);
  assert.match(lib, /"source" => Some\("https:\/\/github\.com\/pleymor\/Capture-Rider"\)/);
});

test('the Store listing uses the new name in both languages and keeps the old one findable', () => {
  const meta = JSON.parse(read('store-metadata.json'));
  for (const lang of ['en-us', 'fr-fr']) {
    const listing = meta.listings[lang].baseListing;
    assert.equal(listing.title, 'Capture Rider', lang);
    assert.doesNotMatch(listing.description, OLD, `${lang}: no "formerly Smart PrtScr"`);
    assert.ok(listing.keywords.includes('Smart PrtScr'), `${lang}: old name kept as a keyword`);
  }
});

test('the theme key in localStorage has the new name, the old one is migrated', () => {
  const theme = read('src', 'ui', 'theme.js');
  assert.match(theme, /STORAGE_KEY = 'capture-rider\.theme'/);
  assert.match(theme, /LEGACY_STORAGE_KEY = 'smart-prtscr\.theme'/);
});
