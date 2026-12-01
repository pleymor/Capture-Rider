// Languages: the same 20 as PDF Rider, French as the source of truth,
// English as the fallback. Every key in every language, no unused key, the
// same placeholders, the language's own plural forms, and the language
// resolution shared with the backend (src-tauri/src/i18n.rs).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const I18n = require('../src/ui/i18n.js');

const root = path.join(__dirname, '..');
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8');
const registry = JSON.parse(read('src', 'i18n', 'languages.json'));
const CODES = registry.languages.map((l) => l.code);
const locale = (code) => JSON.parse(read('src', 'i18n', 'locales', `${code}.json`));
const FR = locale('fr');
const EN = locale('en');
const KEYS = Object.keys(FR);
const isPlural = (v) => v !== null && typeof v === 'object';
const placeholders = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

test('the 20 languages of PDF Rider, French source, English fallback', () => {
  assert.deepEqual(CODES, ['en', 'zh', 'hi', 'es', 'fr', 'ar', 'bn', 'ru', 'pt', 'ur', 'id', 'de', 'ja', 'sw', 'mr', 'te', 'tr', 'ta', 'vi', 'ko']);
  assert.equal(registry.source, 'fr');
  assert.equal(registry.fallback, 'en');
  for (const code of CODES) assert.ok(fs.existsSync(path.join(root, 'src', 'i18n', 'locales', `${code}.json`)), `${code}.json`);
  const files = fs.readdirSync(path.join(root, 'src', 'i18n', 'locales')).map((f) => f.replace('.json', '')).sort();
  assert.deepEqual(files, [...CODES].sort(), 'no stray locale file');
});

test('every language has every key, and no other key', () => {
  for (const code of CODES) {
    const t = locale(code);
    assert.deepEqual(Object.keys(t).filter((k) => !(k in FR)), [], `${code}: unknown keys`);
    assert.deepEqual(KEYS.filter((k) => !(k in t)), [], `${code}: missing keys`);
    for (const k of KEYS) {
      const v = t[k];
      if (isPlural(FR[k])) {
        assert.ok(isPlural(v), `${code}.${k} is a plural`);
        for (const [cat, s] of Object.entries(v)) assert.ok(typeof s === 'string' && s.trim(), `${code}.${k}.${cat}`);
      } else {
        assert.equal(typeof v, 'string', `${code}.${k}`);
        assert.ok(v.trim(), `${code}.${k} is empty`);
      }
    }
  }
});

test('every translation keeps the placeholders of the French string', () => {
  for (const code of CODES) {
    const t = locale(code);
    for (const k of KEYS) {
      if (isPlural(FR[k])) {
        const want = placeholders(FR[k].other);
        for (const [cat, s] of Object.entries(t[k])) {
          // Singular forms may spell the number out ("one pixel").
          if (cat === 'other' || cat === 'few' || cat === 'many') assert.deepEqual(placeholders(s), want, `${code}.${k}.${cat}`);
          else assert.ok(placeholders(s).every((p) => want.includes(p)), `${code}.${k}.${cat}`);
        }
      } else {
        assert.deepEqual(placeholders(t[k]), placeholders(FR[k]), `${code}.${k}`);
      }
    }
  }
});

test('plural messages carry exactly the plural forms of their language', () => {
  for (const code of CODES) {
    const t = locale(code);
    const cats = new Intl.PluralRules(code).resolvedOptions().pluralCategories.slice().sort();
    for (const k of KEYS.filter((x) => isPlural(FR[x]))) {
      assert.deepEqual(Object.keys(t[k]).sort(), cats, `${code}.${k}`);
    }
  }
});

test('plural() picks the form with Intl.PluralRules', () => {
  const ru = I18n.translator('ru', { 'n': { one: '{n} пиксель', few: '{n} пикселя', many: '{n} пикселей', other: '{n} пикселя' } });
  assert.equal(ru.plural('n', 1), '1 пиксель');
  assert.equal(ru.plural('n', 3), '3 пикселя');
  assert.equal(ru.plural('n', 14), '14 пикселей');
  assert.equal(ru.plural('n', 21), '21 пиксель');
  const fr = I18n.translator('fr', FR);
  // French treats 0 and 1 as singular.
  assert.equal(fr.plural('ts.size.value', 0), '0 pixel');
  assert.equal(fr.plural('ts.size.value', 1), '1 pixel');
  assert.equal(fr.plural('ts.size.value', 14), '14 pixels');
  const en = I18n.translator('en', EN);
  assert.equal(en.plural('ts.size.value', 0), '0 pixels');
  const ar = I18n.translator('ar', locale('ar'));
  assert.notEqual(ar.plural('ts.size.value', 0), ar.plural('ts.size.value', 3));
  // A missing form falls back to "other".
  const partial = I18n.translator('ru', { n: { other: '{n} px' } });
  assert.equal(partial.plural('n', 1), '1 px');
});

test('missing strings fall back to English, then to the key', () => {
  const t = I18n.translator('de', { 'action.save': 'Speichern' }, EN);
  assert.equal(t.t('action.save'), 'Speichern');
  assert.equal(t.t('action.copy'), 'Copy');
  assert.equal(t.t('no.such.key'), 'no.such.key');
  assert.equal(t.t('settings.error.notSaved', { error: 'disk full' }), 'The setting could not be saved: disk full');
});

test('Auto follows the Windows display language, then English', () => {
  const r = (setting, system) => I18n.resolve(setting, system, CODES);
  assert.equal(r('auto', ['fr-FR']), 'fr');
  assert.equal(r('auto', ['fr-CA', 'en-US']), 'fr');
  assert.equal(r('auto', ['de-DE', 'fr-FR']), 'de');
  assert.equal(r('auto', ['nl-NL']), 'en', 'unsupported language: English');
  assert.equal(r('auto', ['nl-NL', 'fr-BE']), 'fr', 'next preferred language that is supported');
  assert.equal(r('auto', []), 'en');
  assert.equal(r('auto', ['pt-BR']), 'pt');
  assert.equal(r('auto', ['zh-Hans-CN']), 'zh');
  assert.equal(r('auto', ['ar_SA']), 'ar');
  assert.equal(r('ja', ['fr-FR']), 'ja', 'an explicit choice wins');
  assert.equal(r('xx', ['fr-FR']), 'fr', 'unknown setting = Auto');
  assert.equal(r(undefined, ['ko-KR']), 'ko');
  assert.equal(I18n.normalizeSetting('ru', CODES), 'ru');
  assert.equal(I18n.normalizeSetting('klingon', CODES), 'auto');
});

test('the text direction follows the language: Arabic and Urdu are right to left', () => {
  const rtl = registry.languages.filter((l) => l.dir === 'rtl').map((l) => l.code);
  assert.deepEqual(rtl, ['ar', 'ur']);
  for (const l of registry.languages) assert.ok(l.dir === 'ltr' || l.dir === 'rtl', l.code);
  const el = { lang: '', dir: '' };
  I18n.applyRoot(el, { lang: 'ar', dir: 'rtl' });
  assert.deepEqual(el, { lang: 'ar', dir: 'rtl' });
  I18n.applyRoot(el, { lang: 'de', dir: 'ltr' });
  assert.deepEqual(el, { lang: 'de', dir: 'ltr' });
});

test('each language is listed under its own name', () => {
  const names = Object.fromEntries(registry.languages.map((l) => [l.code, l.name]));
  assert.equal(names.fr, 'Français');
  assert.equal(names.en, 'English');
  assert.equal(names.de, 'Deutsch');
  assert.equal(names.ru, 'Русский');
  assert.equal(names.ar, 'العربية');
  assert.equal(new Set(Object.values(names)).size, CODES.length);
});

test('timestamps use the date order of the language, digits the banner font can draw', () => {
  const d = new Date(2026, 11, 1, 10, 24, 3);
  const pattern = (code) => registry.languages.find((l) => l.code === code).timestamp;
  assert.equal(I18n.formatTimestamp(d, pattern('fr')), '01/12/2026 10:24:03', 'unchanged for French');
  assert.equal(I18n.formatTimestamp(d, pattern('en')), '12/01/2026 10:24:03 AM');
  assert.equal(I18n.formatTimestamp(new Date(2026, 11, 1, 22, 4, 3), pattern('en')), '12/01/2026 10:04:03 PM');
  assert.equal(I18n.formatTimestamp(new Date(2026, 11, 1, 0, 4, 3), pattern('en')), '12/01/2026 12:04:03 AM');
  assert.equal(I18n.formatTimestamp(d, pattern('de')), '01.12.2026 10:24:03');
  assert.equal(I18n.formatTimestamp(d, pattern('ja')), '2026/12/01 10:24:03');
  assert.equal(I18n.formatTimestamp(d, pattern('ko')), '2026-12-01 10:24:03');
  for (const l of registry.languages) {
    // Same strftime subset as chrono in add_timestamp_to_image, ASCII only
    // (the banner is drawn with arial.ttf).
    assert.match(l.timestamp, /^(%[dmYHIMSp]|[ ./:,-])+$/, l.code);
  }
});

test('key names are localised as Windows shows them', () => {
  assert.deepEqual(['key.prtscr', 'key.esc', 'key.enter', 'key.shift'].map((k) => FR[k]), ['Impr', 'Échap', 'Entrée', 'Maj']);
  assert.deepEqual(['key.prtscr', 'key.esc', 'key.enter', 'key.shift'].map((k) => EN[k]), ['PrtScn', 'Esc', 'Enter', 'Shift']);
  assert.equal(locale('de')['key.ctrl'], 'Strg');
});

test('brand names stay untranslated', () => {
  for (const code of CODES) {
    const t = locale(code);
    for (const k of ['tray.quit', 'tray.tooltip', 'general.autostart.desc', 'settings.closeHint']) assert.match(t[k], /Capture Rider/, `${code}.${k}`);
    assert.match(t['about.licences.text'], /SIL Open Font License 1\.1/, code);
  }
});

test('rail labels stay short enough for two lines of the 88 px rail', () => {
  for (const code of CODES) {
    const t = locale(code);
    for (const k of ['action.capture', 'page.general', 'page.saving', 'page.timestamp', 'page.about']) {
      assert.ok(t[k].replace(/­/g, '').length <= 24, `${code}.${k}: ${t[k]}`);
    }
  }
});

// ── Keys used by the code ───────────────────────────────────────────────────
function walk(dir, exts) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === 'i18n' && exts.includes('.json') ? [] : walk(p, exts);
    return exts.includes(path.extname(e.name)) ? [p] : [];
  });
}
const code = [...walk(path.join(root, 'src'), ['.js', '.html']), ...walk(path.join(root, 'src-tauri', 'src'), ['.rs'])]
  .map((f) => fs.readFileSync(f, 'utf8')).join('\n');

test('no unused key: every key is referenced by the code', () => {
  const unused = KEYS.filter((k) => !code.includes(`'${k}'`) && !code.includes(`"${k}"`));
  assert.deepEqual(unused, []);
});

test('every key the code asks for exists', () => {
  const used = new Set([
    ...[...code.matchAll(/data-i18n(?:-title|-aria|-placeholder)?="([^"]+)"/g)].map((m) => m[1]),
    ...[...code.matchAll(/\b(?:I18n\.t|I18n\.plural|tr|t)\(\s*'([a-z][\w.]*)'/g)].map((m) => m[1]),
    ...[...code.matchAll(/i18n::t\(\s*&?\w+,\s*"([a-z][\w.]*)"/g)].map((m) => m[1]),
  ].filter((k) => k.includes('.') && !k.includes('$')));
  assert.ok(used.size > 50);
  assert.deepEqual([...used].filter((k) => !(k in FR)), []);
});

test('the French text written in the pages matches fr.json', () => {
  const decode = (s) => s.replace(/&shy;/g, '­').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"');
  for (const page of ['index.html', 'selection.html', 'toast.html']) {
    const html = read('src', page);
    for (const m of html.matchAll(/<(\w+)[^>]*\sdata-i18n="([^"]+)"[^>]*>([^<]*)<\//g)) {
      const [, , key, text] = m;
      if (!text || /\{/.test(FR[key])) continue;
      assert.equal(decode(text), FR[key], `${page}: ${key}`);
    }
    for (const m of html.matchAll(/\sdata-i18n-aria="([^"]+)"[^>]*?\saria-label="([^"]*)"|\saria-label="([^"]*)"[^>]*?\sdata-i18n-aria="([^"]+)"/g)) {
      const key = m[1] || m[4];
      const text = m[2] !== undefined ? m[2] : m[3];
      if (!/\{/.test(FR[key])) assert.equal(decode(text), FR[key], `${page}: aria ${key}`);
    }
  }
});

test('the MSIX manifest declares every interface language for the Store, English first', () => {
  const manifest = read('src-tauri', 'AppxManifest.xml');
  const declared = [...manifest.matchAll(/<Resource Language="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(declared[0], 'en-us');
  assert.deepEqual([...declared].sort(), registry.languages.map((l) => l.store).sort());
  // The identity of the Store product never changes.
  assert.match(manifest, /<Identity\s+Name="Pleymor\.smart-prtscr"\s+Publisher="CN=B79D1225-9D8B-4940-8036-D7FDBD5EA2D3"/);
});

test('the README screenshots keep the French interface', () => {
  const shoot = read('scripts', 'readme-screenshots', 'shoot.mjs');
  assert.match(shoot, /const README_LOCALE = 'fr-FR';/);
  const contexts = [...shoot.matchAll(/browser\.newContext\(\{([^}]*(?:\{[^}]*\}[^}]*)*)\}\)/g)].map((m) => m[1]);
  assert.ok(contexts.length > 0);
  for (const c of contexts) assert.match(c, /locale: README_LOCALE/);
  assert.match(shoot, /get_language: 'fr'/);
});
