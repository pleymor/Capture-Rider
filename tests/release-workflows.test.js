// Release workflows (.github/workflows): a failed Microsoft Store submission must turn the
// run red. Bump & Release v2.0.4 (run 46663725964) ended in CommitFailed, but the Store
// step had continue-on-error, so the step and the run showed success and nobody noticed.
// Reads the YAML as text (no YAML parser in the dependencies): steps are the "- name:"
// items of a job's steps list.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const WORKFLOWS = path.join(__dirname, '..', '.github', 'workflows');

// [{ name, text }] in order, for every "- name:" step of every job of a workflow.
function steps(file) {
  const lines = fs.readFileSync(path.join(WORKFLOWS, file), 'utf8').split(/\r?\n/);
  const out = [];
  let cur = null;
  for (const line of lines) {
    const m = /^(\s*)- name:\s*(.+?)\s*$/.exec(line);
    if (m && (!cur || m[1].length <= cur.indent)) {
      cur = { indent: m[1].length, name: m[2], lines: [line] };
      out.push(cur);
      continue;
    }
    if (!cur) continue;
    const indent = /^(\s*)/.exec(line)[1].length;
    if (line.trim() && indent <= cur.indent) { cur = null; continue; }
    cur.lines.push(line);
  }
  return out.map((s) => ({ name: s.name, text: s.lines.join('\n') }));
}

const isStoreSubmission = (s) => /store-submit\.js|publish-store\.ps1/.test(s.text) && /^\s*run:/m.test(s.text);
const field = (s, key) => {
  const m = new RegExp(`^\\s*${key}:\\s*(.+?)\\s*$`, 'm').exec(s.text);
  return m ? m[1] : null;
};

const files = fs.readdirSync(WORKFLOWS).filter((f) => /\.ya?ml$/.test(f));
const storeFiles = files.filter((f) => steps(f).some(isStoreSubmission));

test('the workflows that submit to the Store are the expected ones', () => {
  assert.deepEqual(storeFiles.sort(), ['bump.yml', 'store-publish.yml']);
});

for (const file of storeFiles) {
  test(`${file}: no Store submission step hides its failure`, () => {
    for (const s of steps(file).filter(isStoreSubmission)) {
      assert.equal(field(s, 'continue-on-error'), null, `"${s.name}" has continue-on-error: a failed submission would leave the run green`);
      assert.ok(field(s, 'id'), `"${s.name}" needs an id so the summary step can read its outcome`);
    }
  });

  test(`${file}: a summary step reports the Store result and fails on a failed submission`, () => {
    const all = steps(file);
    const summary = all.filter((s) => /store-summary\.js/.test(s.text));
    assert.equal(summary.length, 1, 'one Store summary step');
    const [s] = summary;
    assert.match(field(s, 'if') || '', /always\(\)/, 'the summary runs even after a failed submission');
    const ids = all.filter(isStoreSubmission).map((x) => field(x, 'id'));
    for (const id of ids) assert.ok(s.text.includes(`steps.${id}.outcome`), `the summary reads steps.${id}.outcome`);
    assert.ok(all.indexOf(s) > Math.max(...all.filter(isStoreSubmission).map((x) => all.indexOf(x))), 'the summary comes after the submission');
    assert.ok(!field(s, 'continue-on-error'));
  });
}

test('bump.yml: the GitHub release is created before the Store submission', () => {
  const all = steps('bump.yml');
  const release = all.findIndex((s) => /softprops\/action-gh-release/.test(s.text));
  const firstStore = all.findIndex(isStoreSubmission);
  assert.ok(release >= 0 && firstStore > release);
  assert.equal(field(all[release], 'id'), 'release');
  const summary = all.find((s) => /store-summary\.js/.test(s.text));
  assert.match(field(summary, 'if'), /steps\.release\.outcome == 'success'/, 'the summary tells that the GitHub release is out');
  assert.match(summary.text, /--release-url/);
});

test('no workflow uses continue-on-error (it would hide a failure)', () => {
  for (const file of files) {
    const text = fs.readFileSync(path.join(WORKFLOWS, file), 'utf8');
    assert.ok(!/^\s*continue-on-error:/m.test(text), `${file} uses continue-on-error`);
  }
});
