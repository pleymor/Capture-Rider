// Store listing as code (store/listing/, scripts/store/): every declared language has
// a listing within the Partner Center limits, media resolve with the English fallback,
// release notes become "What's new", and the submission merge only touches what it owns.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const L = require('../scripts/store/listing.js');
const { buildZip, listZip, crc32 } = require('../scripts/store/zip.js');

const ROOT = path.join(__dirname, '..');

test('listing languages are the languages declared by the app and its MSIX manifest', () => {
  const declared = L.declaredLanguages(ROOT);
  assert.equal(declared.length, 20);
  assert.deepEqual([...L.manifestLanguages(ROOT)].sort(), [...declared].sort());
  for (const lang of declared) {
    assert.ok(fs.existsSync(path.join(ROOT, 'store/listing', lang, 'listing.json')), `store/listing/${lang}/listing.json`);
  }
});

test('the real listings pass the limits and every media file resolves', () => {
  const model = L.loadListings(ROOT);
  const { errors } = L.validate(model);
  assert.deepEqual(errors, []);
  for (const [lang, l] of Object.entries(model.listings)) {
    assert.equal(l.title, 'Capture Rider', `${lang} title is the reserved product name`);
    assert.equal(l.screenshotCaptions.length, l.screenshots.length, `${lang} captions`);
    assert.ok(l.keywords.length <= 7);
  }
});

test('media fall back to English, French keeps its own screenshots and trailer', () => {
  const model = L.loadListings(ROOT);
  const fr = model.listings['fr-fr'];
  const de = model.listings['de-de'];
  assert.equal(fr.screenshots[0].resolved.sourceLanguage, 'fr-fr');
  assert.equal(fr.trailer.video.sourceLanguage, 'fr-fr');
  assert.equal(fr.images[0].resolved.sourceLanguage, 'en-us', 'logos are shared');
  assert.equal(de.screenshots[0].resolved.sourceLanguage, 'en-us');
  assert.equal(de.screenshots[0].resolved.fallback, true);
  assert.equal(de.trailer.video.sourceLanguage, 'en-us');
});

function tmpListing(listing, { png } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'listing-'));
  fs.mkdirSync(path.join(dir, 'src/i18n'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'src/i18n/languages.json'), JSON.stringify({ languages: [{ store: 'en-us' }, { store: 'de-de' }] }));
  const root = path.join(dir, 'store/listing');
  fs.mkdirSync(path.join(root, 'en-us/media/screenshots'), { recursive: true });
  fs.mkdirSync(path.join(root, 'de-de'), { recursive: true });
  fs.writeFileSync(path.join(root, 'store.json'), JSON.stringify({
    fallbackLanguage: 'en-us',
    media: { screenshots: ['screenshots/a.png'], images: [] },
  }));
  for (const lang of ['en-us', 'de-de']) fs.writeFileSync(path.join(root, lang, 'listing.json'), JSON.stringify(listing));
  fs.writeFileSync(path.join(root, 'en-us/media/screenshots/a.png'), png || fakePng(1920, 1080));
  return dir;
}

function fakePng(w, h) {
  const b = Buffer.alloc(33);
  Buffer.from('89504e470d0a1a0a', 'hex').copy(b, 0);
  b.writeUInt32BE(13, 8);
  b.write('IHDR', 12);
  b.writeUInt32BE(w, 16);
  b.writeUInt32BE(h, 20);
  return b;
}

const okListing = {
  title: 'Capture Rider', shortDescription: 'Short', description: ['Line 1', '', 'Line 2'],
  features: ['One'], keywords: ['screenshot'], screenshotCaptions: ['Caption'],
};

test('limits: long features, too many keywords, words and wrong caption count are errors', () => {
  const dir = tmpListing({
    ...okListing,
    features: ['x'.repeat(121), 'fine'],
    keywords: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'],
    screenshotCaptions: ['one', 'two'],
  });
  const { errors } = L.validate(L.loadListings(dir));
  const en = errors.filter((e) => e.startsWith('en-us'));
  assert.ok(en.some((e) => /feature 1 is 121 characters \(max 120\)/.test(e)), en.join('\n'));
  assert.ok(en.some((e) => /8 keywords \(max 7\)/.test(e)));
  assert.ok(en.some((e) => /2 screenshot captions for 1 screenshots/.test(e)));

  const words = tmpListing({ ...okListing, keywords: ['a b c d e f g h i j k', 'l m n o p q r s t u v'] });
  assert.ok(L.validate(L.loadListings(words)).errors.some((e) => /22 words \(max 21\)/.test(e)));
});

test('limits: description joined from lines, counted in characters not bytes', () => {
  const dir = tmpListing({ ...okListing, features: ['é'.repeat(120)], description: ['a'.repeat(5000), 'b'.repeat(4999)] });
  assert.deepEqual(L.validate(L.loadListings(dir)).errors, []);
  const long = tmpListing({ ...okListing, description: ['a'.repeat(5000), 'b'.repeat(5000)] });
  assert.ok(L.validate(L.loadListings(long)).errors.some((e) => /description is 10001 characters/.test(e)));
});

test('image sizes: a screenshot below 1366x768 or a non-PNG is rejected', () => {
  const small = tmpListing(okListing, { png: fakePng(1280, 720) });
  assert.ok(L.validate(L.loadListings(small)).errors.some((e) => /1280x720 is not a valid desktop screenshot/.test(e)));
  const notPng = tmpListing(okListing, { png: Buffer.from('GIF89a................................') });
  assert.ok(L.validate(L.loadListings(notPng)).errors.some((e) => /not a PNG/.test(e)));
  const missing = tmpListing(okListing);
  fs.rmSync(path.join(missing, 'store/listing/en-us/media/screenshots/a.png'));
  assert.ok(L.validate(L.loadListings(missing)).errors.some((e) => /missing media screenshots\/a.png/.test(e)));
});

test('trailers are 1920x1080 videos', () => {
  for (const lang of ['en-us', 'fr-fr']) {
    assert.deepEqual(L.mp4VideoSize(path.join(ROOT, 'store/listing', lang, 'media/trailer/trailer.mp4')), { width: 1920, height: 1080 });
  }
});

test('a missing language listing is an error', () => {
  const dir = tmpListing(okListing);
  fs.rmSync(path.join(dir, 'store/listing/de-de/listing.json'));
  assert.ok(L.validate(L.loadListings(dir)).errors.some((e) => /de-de: missing/.test(e)));
});

const GENERATED = `## What's Changed
* feat: interface in 20 languages with a Language setting by @pleymor in https://github.com/pleymor/smart-prtscr/pull/14
* fix(overlay): keep the zone on **resize** (#15)
* docs: README with \`screenshots\` by @pleymor in https://github.com/pleymor/smart-prtscr/pull/13

## New Contributors
* @someone made their first contribution in https://github.com/pleymor/smart-prtscr/pull/12

**Full Changelog**: https://github.com/pleymor/smart-prtscr/compare/v2.0.4...v2.0.5`;

test("what's new: GitHub generated notes become plain bullets", () => {
  const w = L.whatsNewFromReleaseNotes(GENERATED);
  assert.equal(w.default, [
    '• Interface in 20 languages with a Language setting',
    '• Keep the zone on resize',
    '• README with screenshots',
  ].join('\n'));
  assert.deepEqual(w.byLanguage, {});
});

test("what's new: per-language blocks, empty notes, and the 1500 limit", () => {
  const md = `Shared text\n<!-- store-whats-new:fr-fr -->\n* Interface en 20 langues\n<!-- /store-whats-new -->`;
  const w = L.whatsNewFromReleaseNotes(md);
  assert.equal(w.default, 'Shared text');
  assert.equal(w.byLanguage['fr-fr'], '• Interface en 20 langues');
  assert.equal(L.whatsNewFromReleaseNotes('').default, null);
  const long = L.whatsNewFromReleaseNotes(Array.from({ length: 100 }, (_, i) => `* item number ${i} with some words`).join('\n'));
  assert.ok([...long.default].length <= 1500);
  assert.ok(long.default.endsWith('…'));
});

const CURRENT = {
  id: '1152921504621243680',
  applicationPackages: [{ id: 'p1', fileName: 'old.msix', fileStatus: 'Uploaded' }],
  listings: {
    'en-us': { baseListing: {
      title: 'Old', privacyPolicy: 'https://example.com/privacy', supportContact: 'support@example.com',
      images: [
        { id: 'i1', fileName: 'old1.png', fileStatus: 'Uploaded', imageType: 'Screenshot' },
        { id: 'i2', fileName: 'xbox.png', fileStatus: 'Uploaded', imageType: 'XboxBrandedKeyArt' },
      ],
    }, platformOverrides: {} },
    'it-it': { baseListing: { title: 'Capture Rider' }, platformOverrides: {} },
  },
};

test('merge: package replaced, listing texts and images replaced, other fields kept', () => {
  const model = L.loadListings(ROOT);
  const w = L.whatsNewFromReleaseNotes(GENERATED);
  const { submission: s, files } = L.mergeSubmission(CURRENT, model, {
    packagePath: '/tmp/capture-rider-2.0.5-win-x64.msix', whatsNew: w,
    friendlyName: 'capture-rider-ci v2.0.5', certificationNotes: 'No account needed.',
    packageLanguages: L.manifestLanguages(ROOT).filter((l) => l !== 'de-de'),
  });
  assert.deepEqual(s.applicationPackages.map((p) => [p.fileName, p.fileStatus]), [
    ['old.msix', 'PendingDelete'], ['capture-rider-2.0.5-win-x64.msix', 'PendingUpload'],
  ]);
  assert.equal(s.friendlyName, 'capture-rider-ci v2.0.5');
  assert.equal(s.notesForCertification, 'No account needed.');
  const en = s.listings['en-us'].baseListing;
  assert.equal(en.title, 'Old', 'a package language keeps its title (it comes from the manifest)');
  assert.equal(s.listings['de-de'].baseListing.title, 'Capture Rider', 'a language outside the package gets the reserved name');
  assert.match(en.description, /^Capture Rider is a lightweight screenshot tool/);
  assert.equal(en.privacyPolicy, 'https://example.com/privacy', 'unmanaged fields kept');
  assert.equal(en.releaseNotes, w.default);
  assert.equal(en.images.find((i) => i.id === 'i1').fileStatus, 'PendingDelete');
  assert.equal(en.images.find((i) => i.id === 'i2').fileStatus, 'Uploaded', 'Xbox art untouched');
  const shots = en.images.filter((i) => i.fileStatus === 'PendingUpload' && i.imageType === 'Screenshot');
  assert.equal(shots.length, 7);
  assert.match(shots[0].description, /Draw it/);
  assert.equal(Object.keys(s.listings).length, 21, '20 declared + the untouched it-it');
  assert.equal(s.listings['it-it'].baseListing.title, 'Capture Rider');
  assert.equal(CURRENT.listings['en-us'].baseListing.title, 'Old', 'input not mutated');

  // fallback media are shared in the zip, not copied per language
  const de = s.listings['de-de'].baseListing.images.filter((i) => i.imageType === 'Screenshot');
  assert.equal(de[0].fileName, shots[0].fileName);
  const fr = s.listings['fr-fr'].baseListing.images.filter((i) => i.imageType === 'Screenshot');
  assert.equal(fr[0].fileName, 'fr-fr/media/screenshots/01-zone-light.png');
  const names = files.map((f) => f.zipPath);
  assert.equal(new Set(names).size, names.length);
  for (const lang of Object.keys(model.listings)) {
    for (const img of s.listings[lang].baseListing.images.filter((i) => i.fileStatus === 'PendingUpload')) {
      assert.ok(names.includes(img.fileName), `${lang} ${img.fileName} is in the zip`);
    }
  }

  // two trailers: the English one for 19 languages, the French one for fr-fr
  assert.equal(s.trailers.length, 2);
  const enTrailer = s.trailers.find((t) => t.videoFileName === 'en-us/media/trailer/trailer.mp4');
  const frTrailer = s.trailers.find((t) => t.videoFileName === 'fr-fr/media/trailer/trailer.mp4');
  assert.equal(Object.keys(enTrailer.trailerAssets).length, 19);
  assert.deepEqual(Object.keys(frTrailer.trailerAssets), ['fr-fr']);
  assert.equal(frTrailer.trailerAssets['fr-fr'].imageList.length, 1);
  assert.ok(names.includes('fr-fr/media/trailer/thumbnail.png'));
});

test('merge: "Developed by" is Pleymor in every language', () => {
  const model = L.loadListings(ROOT);
  assert.equal(model.config.developedBy, 'Pleymor');
  const { submission: s } = L.mergeSubmission(CURRENT, model, {});
  for (const lang of Object.keys(model.listings)) {
    assert.equal(s.listings[lang].baseListing.devStudio, 'Pleymor', lang);
  }
  assert.equal(s.listings['it-it'].baseListing.devStudio, undefined, 'a language outside the listing is untouched');
  assert.equal(L.summarize(s).listings['en-us'].devStudio, 'Pleymor');
});

test('merge: without developedBy the current "Developed by" is kept', () => {
  const model = L.loadListings(ROOT);
  const noDev = { ...model, config: { ...model.config, developedBy: undefined } };
  const cur = structuredClone(CURRENT);
  cur.listings['en-us'].baseListing.devStudio = 'Someone';
  const { submission: s } = L.mergeSubmission(cur, noDev, {});
  assert.equal(s.listings['en-us'].baseListing.devStudio, 'Someone');
});

test('limits: "Developed by" is at most 255 characters', () => {
  const dir = tmpListing(okListing);
  const file = path.join(dir, 'store/listing/store.json');
  fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), developedBy: 'x'.repeat(256) }));
  assert.ok(L.validate(L.loadListings(dir)).errors.some((e) => /developedBy is 256 characters \(max 255\)/.test(e)));
});

test('merge: no trailers without the advanced listing permission', () => {
  const model = L.loadListings(ROOT);
  const { submission: s, files } = L.mergeSubmission(CURRENT, model, { trailers: false });
  assert.equal(s.trailers, undefined);
  assert.ok(!files.some((f) => f.zipPath.endsWith('.mp4')));
});

test('limits: soft hyphens are errors', () => {
  const dir = tmpListing({ ...okListing, features: ['Zeit\u00ADstempel'] });
  assert.ok(L.validate(L.loadListings(dir)).errors.some((e) => /soft hyphen/.test(e)));
});

test('merge: package only leaves listings and trailers alone', () => {
  const model = L.loadListings(ROOT);
  const { submission: s, files } = L.mergeSubmission(CURRENT, model, { packagePath: '/tmp/x.msix', updateListing: false });
  assert.deepEqual(s.listings, CURRENT.listings);
  assert.equal(s.trailers, undefined);
  assert.deepEqual(files.map((f) => f.zipPath), ['x.msix']);
});

test('merge: no release notes keeps the current What\'s new', () => {
  const model = L.loadListings(ROOT);
  const cur = structuredClone(CURRENT);
  cur.listings['en-us'].baseListing.releaseNotes = 'Previous notes';
  const { submission: s } = L.mergeSubmission(cur, model, { whatsNew: L.whatsNewFromReleaseNotes('') });
  assert.equal(s.listings['en-us'].baseListing.releaseNotes, 'Previous notes');
});

test('zip: entries, UTF-8 names and CRCs round-trip', () => {
  const zip = buildZip([
    { zipPath: 'a.txt', data: Buffer.from('hello') },
    { zipPath: "fr-fr/média/é.png", data: Buffer.from([1, 2, 3]) },
  ]);
  assert.deepEqual(listZip(zip), [
    { name: 'a.txt', size: 5, crc: crc32(Buffer.from('hello')) },
    { name: 'fr-fr/média/é.png', size: 3, crc: crc32(Buffer.from([1, 2, 3])) },
  ]);
  assert.equal(crc32(Buffer.from('123456789')), 0xcbf43926);
  assert.throws(() => buildZip([{ zipPath: 'a', data: Buffer.alloc(0) }, { zipPath: 'a', data: Buffer.alloc(0) }]), /duplicate/);
});
