#!/usr/bin/env node
// Last step of the workflows that submit to the Microsoft Store (bump.yml,
// store-publish.yml): writes the Store result to the job summary and fails the step when
// the submission did not succeed, so a failed submission always turns the run red.
//
//   node scripts/store/store-summary.js --tag v2.0.5 --outcome <steps.<id>.outcome>
//        [--result store-result.json] [--release-url <url>] [--retry-workflow <file>]
//
// Options:
//   --tag <vX.Y.Z>        release tag
//   --outcome <outcome>   outcome of the submission step: success, failure, cancelled,
//                         skipped, or empty when it never ran (an earlier step failed)
//   --result <file>       JSON written by store-submit.js --result (missing for the
//                         package-only path: msstore reports in the step log only)
//   --release-url <url>   the GitHub release, when the run published it before the Store step
//   --retry-workflow <f>  workflow file to retry the submission with (store-publish.yml)
//
// Writes Markdown to $GITHUB_STEP_SUMMARY (stdout when unset). Exit code 0 when the
// outcome is success, 1 otherwise.

const fs = require('node:fs');

function parseArgs(argv) {
  const opts = { outcome: '' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const v = argv[++i];
    if (v === undefined) throw new Error(`${a} needs a value`);
    switch (a) {
      case '--tag': opts.tag = v; break;
      case '--outcome': opts.outcome = v; break;
      case '--result': opts.result = v; break;
      case '--release-url': opts.releaseUrl = v; break;
      case '--retry-workflow': opts.retryWorkflow = v; break;
      default: throw new Error(`unknown option ${a}`);
    }
  }
  if (!opts.tag) throw new Error('--tag is required');
  return opts;
}

function readResult(file) {
  if (!file || !fs.existsSync(file)) return {};
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return {};
  }
}

const cell = (s) => String(s).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');

// Returns { ok, markdown, annotation }.
function summarize({ tag, outcome, releaseUrl, retryWorkflow = 'store-publish.yml' }, result = {}) {
  const ok = outcome === 'success';
  const rows = [
    ['Step outcome', outcome || 'did not run (an earlier step failed)'],
    ['Submission', result.submissionId || 'unknown (see the step log)'],
    ['Status', result.status || 'unknown (see the step log)'],
  ];
  if (result.warnings && result.warnings.length) rows.push(['Warnings (not fatal)', result.warnings.join(', ')]);
  if (result.error) rows.push(['Error', result.error]);
  const table = ['| | |', '|---|---|', ...rows.map(([k, v]) => `| ${k} | ${cell(v)} |`)].join('\n');
  const release = releaseUrl ? `The GitHub release [${tag}](${releaseUrl}) is published.` : null;

  if (ok) {
    const md = [`## Microsoft Store submission of ${tag}: submitted`, '', release, release && '', table, ''].filter((l) => l !== null).join('\n');
    return { ok, markdown: md };
  }
  const what = release
    ? `${release} **The Microsoft Store submission failed**: the Store does not have ${tag}.`
    : `**The Microsoft Store submission of ${tag} failed.**`;
  const md = [
    `## Microsoft Store submission of ${tag}: FAILED`,
    '',
    what,
    '',
    table,
    '',
    `Fix the cause (open the submission in Partner Center if the Store gave no detail), then run **Publish to Microsoft Store** (\`${retryWorkflow}\`) with tag \`${tag}\`.`,
    '',
  ].join('\n');
  const annotation = `${releaseUrl ? `GitHub release ${tag} is published, but the` : 'The'} Microsoft Store submission failed`
    + ` (submission ${result.submissionId || 'unknown'}, status ${result.status || outcome || 'not run'}).`
    + ` Retry with "Publish to Microsoft Store" and tag ${tag}.`;
  return { ok, markdown: md, annotation };
}

function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (e) {
    console.error(`::error::store-summary: ${e.message}`);
    return 2;
  }
  const { ok, markdown, annotation } = summarize(opts, readResult(opts.result));
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${markdown}\n`);
  else console.log(markdown);
  if (!ok) {
    console.error(`::error title=Microsoft Store submission failed::${annotation}`);
    return 1;
  }
  console.log(`Microsoft Store submission of ${opts.tag}: ${opts.outcome}`);
  return 0;
}

if (require.main === module) process.exitCode = main();

module.exports = { parseArgs, summarize, readResult };
