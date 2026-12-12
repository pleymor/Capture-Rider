// Store summary step (scripts/store/store-summary.js): what the job summary says and
// whether the step fails, for a simulated failed submission (the v2.0.4 CommitFailed),
// a submission that never ran, and a successful one. Runs the script as CI does.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const S = require('../scripts/store/store-summary.js');

const SCRIPT = path.join(__dirname, '..', 'scripts', 'store', 'store-summary.js');
const RELEASE = 'https://github.com/pleymor/Capture-Rider/releases/tag/v2.0.4';

function runCi(args, result) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'summary-'));
  const summaryFile = path.join(dir, 'summary.md');
  const resultFile = path.join(dir, 'store-result.json');
  if (result) fs.writeFileSync(resultFile, JSON.stringify(result));
  const p = spawnSync(process.execPath, [SCRIPT, ...args, '--result', resultFile], {
    env: { ...process.env, GITHUB_STEP_SUMMARY: summaryFile }, encoding: 'utf8',
  });
  return { code: p.status, stdout: p.stdout, stderr: p.stderr, summary: fs.existsSync(summaryFile) ? fs.readFileSync(summaryFile, 'utf8') : '' };
}

test('a failed submission after the GitHub release: red step, clear summary and annotation', () => {
  const r = runCi(['--tag', 'v2.0.4', '--outcome', 'failure', '--release-url', RELEASE], {
    submissionId: '1152921505700000000', status: 'CommitFailed', warnings: [], error: 'submission 1152921505700000000 ended in CommitFailed',
  });
  assert.equal(r.code, 1);
  assert.match(r.summary, /FAILED/);
  assert.match(r.summary, /GitHub release \[v2\.0\.4\]\(https:\/\/github\.com\/.+\) is published/);
  assert.match(r.summary, /The Microsoft Store submission failed/);
  assert.match(r.summary, /\| Submission \| 1152921505700000000 \|/);
  assert.match(r.summary, /\| Status \| CommitFailed \|/);
  assert.match(r.summary, /Publish to Microsoft Store.*v2\.0\.4/);
  assert.match(r.stderr, /::error title=Microsoft Store submission failed::GitHub release v2\.0\.4 is published, but the Microsoft Store submission failed \(submission 1152921505700000000, status CommitFailed\)/);
});

test('package-only failure (msstore, no result file): still red, id and status unknown', () => {
  const r = runCi(['--tag', 'v2.0.4', '--outcome', 'failure', '--release-url', RELEASE]);
  assert.equal(r.code, 1);
  assert.match(r.summary, /\| Submission \| unknown \(see the step log\) \|/);
});

test('a Store step that never ran (an earlier step failed) is a failure', () => {
  for (const outcome of ['', 'skipped', 'cancelled']) {
    const { ok, markdown } = S.summarize({ tag: 'v2.0.5', outcome });
    assert.equal(ok, false, `outcome "${outcome}"`);
    assert.match(markdown, /FAILED/);
  }
});

test('a successful submission: green step, id and status, warnings listed as not fatal', () => {
  const r = runCi(['--tag', 'v2.1.0', '--outcome', 'success', '--release-url', RELEASE], {
    submissionId: '42', status: 'Certification', warnings: ['SalesUnsupportedWarning'],
  });
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.summary, /submitted/);
  assert.match(r.summary, /\| Status \| Certification \|/);
  assert.match(r.summary, /\| Warnings \(not fatal\) \| SalesUnsupportedWarning \|/);
  assert.doesNotMatch(r.stderr, /::error/);
});

test('table cells cannot break the Markdown table', () => {
  const { markdown } = S.summarize({ tag: 'v2.0.5', outcome: 'failure' }, { error: 'a | b\nc' });
  assert.match(markdown, /\| Error \| a \\\| b c \|/);
});

test('args', () => {
  assert.throws(() => S.parseArgs(['--outcome', 'failure']), /--tag is required/);
  assert.throws(() => S.parseArgs(['--tag']), /needs a value/);
  assert.equal(S.parseArgs(['--tag', 'v1.0.0', '--outcome', '']).outcome, '');
});
