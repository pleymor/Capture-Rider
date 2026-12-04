// Every trace of the old name (Smart PrtScr, smart-prtscr, SmartPrtScr, ...)
// in what ships and what users see. Each remaining occurrence must be one of
// the classified exceptions below; anything else is a leftover to rename to
// Capture Rider. See src-tauri/src/identity.rs for why some ids keep the old
// spelling.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');

// Any spelling: "Smart PrtScr", "smart-prtscr", "SmartPrtScr", "smartprtscr",
// "Smart_PrtScr", "Smart Print Screen", ...
const OLD = /smart[\s_.-]*(?:prt[\s_.-]*scr|print[\s_.-]*screen)/gi;

// Not shipped and not seen by users: tooling, specs, tests, history.
const SKIP_DIRS = new Set([
  '.git', 'node_modules', 'target', 'gen', 'tests', 'specs', '.specify', '.claude', 'memory',
]);
const SKIP_FILES = new Set(['CLAUDE.md', 'package-lock.json', 'CHANGELOG.md']);
const TEXT = /\.(rs|toml|json|js|mjs|cjs|html|css|md|txt|xml|nsh|nsi|wxs|ps1|sh|ya?ml|svg)$/i;

function* walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) yield* walk(full);
    } else if (TEXT.test(entry.name) && !SKIP_FILES.has(entry.name)) {
      yield full;
    }
  }
}

// Classified exceptions: [file (or prefix ending with /), span that may hold
// the old name, why it stays]. An occurrence is allowed only inside a span.
const ALL = /^.*$/;
const KEEP = [
  // Compatibility identifiers: changing one breaks existing installs or the Store.
  ['src-tauri/src/identity.rs', ALL, 'registry of the ids kept from the old name'],
  ['src-tauri/tauri.conf.json', /"identifier": "com\.pleymor\.smartprtscr"/, 'Tauri identifier: settings dir, AppUserModelID, single instance'],
  ['src-tauri/AppxManifest.xml', /Name="Pleymor\.smart-prtscr"/, 'MSIX identity reserved in Partner Center'],
  ['src-tauri/AppxManifest.xml', /TaskId="SmartPrtScrStartup"/, 'MSIX startup task id: holds the launch-at-startup choice'],
  ['src-tauri/src/autostart.rs', ALL, 'startup task id, migration of the pre-rename Run value and exe'],
  ['src-tauri/windows/installer-hooks.nsh', ALL, 'removes the pre-rename install on upgrade'],
  ['src-tauri/src/lib.rs', /Upgrade over Smart PrtScr/, 'comment on the Run value migration'],
  ['src/ui/theme.js', /LEGACY_STORAGE_KEY = 'smart-prtscr\.theme'/, 'pre-rename theme key, migrated on first read'],
  // Transition notes: tell existing users and searchers the app was renamed.
  ['README.md', /Formerly \*\*Smart PrtScr\*\*/, 'rename note'],
  ['README.md', /an installed Smart PrtScr updates/, 'Store upgrade note'],
  ['README.md', /over Smart PrtScr, it closes Smart PrtScr/, 'installer upgrade note'],
  ['README.md', /Renamed from Smart PrtScr|The app was called Smart PrtScr|the old Smart PrtScr install/, 'section documenting the kept ids'],
  ['README.md', /`(?:Pleymor\.smart-prtscr|SmartPrtScrStartup|[^`]*com\.pleymor\.smartprtscr[^`]*|smart-prtscr|smart-prtscr\.theme)`/, 'kept and migrated ids, documented'],
  ['PRIVACY.md', /Capture Rider \(formerly Smart PrtScr\)/, 'rename note'],
  ['store-metadata.json', /^\s*"Smart PrtScr",?$/, 'Store search keyword'],
  ['store/listing/', /^\s*"Smart PrtScr",?$/, 'Store search keyword'],
];

function covered(file, line, index) {
  return KEEP.some(([where, span]) => {
    if (!(where.endsWith('/') ? file.startsWith(where) : file === where)) return false;
    const re = new RegExp(span.source, span.flags.includes('g') ? span.flags : span.flags + 'g');
    for (const m of line.matchAll(re)) {
      if (index >= m.index && index < m.index + Math.max(m[0].length, 1)) return true;
    }
    return false;
  });
}

function occurrences() {
  const found = [];
  for (const full of walk(root)) {
    const file = path.relative(root, full).split(path.sep).join('/');
    fs.readFileSync(full, 'utf8').split(/\r?\n/).forEach((line, i) => {
      for (const m of line.matchAll(OLD)) {
        found.push({ file, line: i + 1, text: line.trim(), allowed: covered(file, line, m.index) });
      }
    });
  }
  return found;
}

test('no leftover of the old name in what ships or what users see', () => {
  const leftovers = occurrences()
    .filter((o) => !o.allowed)
    .map((o) => `${o.file}:${o.line}: ${o.text.slice(0, 160)}`);
  assert.deepEqual(leftovers, [], `rename to Capture Rider:\n${leftovers.join('\n')}`);
});

test('the scan finds the kept identifiers (it is not blind)', () => {
  const files = new Set(occurrences().map((o) => o.file));
  for (const f of ['src-tauri/src/identity.rs', 'src-tauri/AppxManifest.xml', 'src/ui/theme.js']) {
    assert.ok(files.has(f), f);
  }
});

test('the old name matcher catches every spelling', () => {
  for (const s of ['Smart PrtScr', 'smart-prtscr', 'SmartPrtScr', 'smartprtscr', 'Smart_PrtScr', 'SMART PRT SCR', 'Smart Print Screen']) {
    assert.ok(s.match(OLD), s);
  }
  assert.equal('Capture Rider PrtScn smartphone'.match(OLD), null);
});
