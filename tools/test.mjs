#!/usr/bin/env node
/* Runs the test suites and writes a short report.
 *   node tools/test.mjs            all suites (unit, api, e2e)
 *   node tools/test.mjs unit api   some suites
 *   --full                         no shortcuts: run every requested suite again, browser tests in one group (the pre-v0.47 way)
 *   --keep-going                   run every suite even after one fails (by default it stops at the first failing suite:
 *                                  unit, then api, then e2e, quickest first, so a failure is reported in seconds, not minutes)
 * v0.47 shortcuts (skip them with --full):
 *   - the same app code as a run that already passed is not tested again (docs/, releases/, reports/, *.md at the top and
 *     version.json / releases.json are not app code, so changing only those needs no new test run);
 *   - the browser tests run in groups side by side (3 by default; E2E_GROUPS=n to change, 1 = one after another).
 * Report: reports/latest.md (+ reports/artifacts/ screenshots, not committed). Exit code 1 if anything failed. */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { ROOT, run, readJSON, git } from './lib.mjs';

// The local dev server (npm run dev) rebuilds dist/ whenever files change, which breaks the build and browser tests mid-run
{
  const lock = path.join(ROOT, '.dev-running');
  let pid = 0; try { pid = Number(fs.readFileSync(lock, 'utf8')); } catch { /* not running */ }
  let alive = false; if (pid) { try { process.kill(pid, 0); alive = true; } catch { /* gone */ } }
  if (alive) {
    console.error('\n✖ The local dev server (npm run dev) is running. It rebuilds the same files the tests use.\n  Stop it first (Ctrl+C in its window), then run the tests or the release again.\n');
    process.exit(1);
  }
  if (pid) fs.rmSync(lock, { force: true });   // left over from a closed window
}
const ALL = ['unit', 'api', 'e2e'];
const suites = process.argv.slice(2).filter((a) => ALL.includes(a));
const pick = suites.length ? suites : ALL;
const KEEP_GOING = process.argv.includes('--keep-going');
const FULL = process.argv.includes('--full');
const GROUPS = FULL ? 1 : Math.max(1, Math.min(4, Number(process.env.E2E_GROUPS) || 3));
const notRun = [];
const OUT = path.join(ROOT, 'reports'); fs.mkdirSync(path.join(OUT, 'artifacts'), { recursive: true });
const PASS = path.join(OUT, 'artifacts', 'last-pass.json'), PASS_MD = path.join(OUT, 'artifacts', 'last-pass.md');

// The app code's fingerprint: every file git knows about (committed or not, not ignored), except what isn't app code
const NOT_APP = /^(docs\/|releases\/|reports\/|tests\/acceptance\/|[^/]+\.md$|version\.json$|releases\.json$)/;
function fingerprint() {
  const files = git('ls-files', '-co', '--exclude-standard').split('\n').filter((f) => f && !NOT_APP.test(f)).sort();
  const h = crypto.createHash('sha256');
  for (const f of files) { h.update(f + '\0'); try { h.update(fs.readFileSync(path.join(ROOT, f))); } catch { h.update('(missing)'); } h.update('\0'); }
  return h.digest('hex').slice(0, 16);
}
const FP = fingerprint();
if (!FULL) {
  let last = null; try { last = JSON.parse(fs.readFileSync(PASS, 'utf8')); } catch { /* none yet */ }
  if (last && last.fingerprint === FP && pick.every((s) => last.suites.includes(s)) && fs.existsSync(PASS_MD)) {
    fs.copyFileSync(PASS_MD, path.join(OUT, 'latest.md'));
    fs.writeFileSync(path.join(OUT, 'artifacts', 'summary.json'), JSON.stringify({ ...last.summary, reused: true }));
    console.log(`\n✅ Same app code as the test run that passed on ${new Date(last.at).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })} (${last.summary.passed} of ${last.summary.total} tests).`);
    console.log('   Not tested again. To run every test anyway: release build --full  (or node tools/test.mjs --full)');
    process.exit(0);
  }
}

const unesc = (s) => s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const results = [];
const testArgs = (xml) => ['--test', '--test-concurrency=1', '--test-reporter=spec', '--test-reporter-destination=stdout', '--test-reporter=junit', `--test-reporter-destination=${xml}`];
// The browser tests in groups side by side: each group has its own ports, server and database (tests/e2e/e2e.test.mjs)
async function e2eGroups(xmlAll) {
  console.log(`\n▶ Browser tests in ${GROUPS} groups side by side (the sites are built once first)`);
  run(process.execPath, ['tools/build.mjs', 'local'], { capture: true });
  const runs = [];
  for (let i = 1; i <= GROUPS; i++) {
    const xml = xmlAll.replace(/\.junit\.xml$/, `.${i}.junit.xml`), log = xmlAll.replace(/\.junit\.xml$/, `.${i}.log`);
    fs.rmSync(xml, { force: true });
    const out = fs.openSync(log, 'w');
    const child = spawn(process.execPath, [...testArgs(xml), 'tests/e2e/e2e.test.mjs'], { cwd: ROOT, stdio: ['ignore', out, out], env: { ...process.env, E2E_SHARD: `${i}/${GROUPS}`, E2E_PREBUILT: '1' } });
    runs.push(new Promise((r) => child.on('close', (code) => { fs.closeSync(out); console.log(`  ${code === 0 ? '✔' : '✖'} group ${i} of ${GROUPS} finished`); r({ xml, log }); })));
  }
  const done = await Promise.all(runs);
  let all = '';
  for (const { xml, log } of done) { process.stdout.write(fs.readFileSync(log, 'utf8')); all += fs.existsSync(xml) ? fs.readFileSync(xml, 'utf8') : ''; }
  return all;
}
for (const s of pick) {
  const xml = path.join(OUT, 'artifacts', `${s}.junit.xml`);
  const t0 = Date.now();
  let x;
  if (s === 'e2e' && GROUPS > 1) x = await e2eGroups(xml);
  else {
    run(process.execPath, [...testArgs(xml), `tests/${s}/*.test.mjs`], { allowFail: true });
    x = fs.existsSync(xml) ? fs.readFileSync(xml, 'utf8') : '';
  }
  const cases = [...x.matchAll(/<testcase name="([^"]*)"[^>]*?(\/>|>([\s\S]*?)<\/testcase>)/g)].map((m) => {
    const body = m[3] || '';
    const fail = /<failure/.test(body), skip = /<skipped/.test(body);
    const msg = fail ? unesc((body.match(/<failure[^>]*message="([^"]*)"/) || [])[1] || (body.match(/<failure[^>]*>([\s\S]*?)<\/failure>/) || [])[1] || 'failed').split('\n').slice(0, 6).join('\n') : '';
    return { suite: s, name: unesc(m[1]), status: fail ? 'fail' : skip ? 'skip' : 'pass', msg };
  }).filter((c) => /^\[|^/.test(c.name));
  if (!cases.length) cases.push({ suite: s, name: `${s} suite did not run`, status: 'fail', msg: 'No results: see the output above.' });
  results.push({ suite: s, cases, ms: Date.now() - t0 });
  if (!KEEP_GOING && cases.some((c) => c.status === 'fail')) {
    notRun.push(...pick.slice(pick.indexOf(s) + 1));
    if (notRun.length) console.log(`\n✖ The ${s} tests failed, so ${notRun.join(' and ')} ${notRun.length > 1 ? 'were' : 'was'} not run (they would have to run again anyway). Fix it and run again; add --keep-going to run everything.`);
    break;
  }
}

const ver = readJSON('version.json');
let commit = ''; try { commit = git('rev-parse', '--short', 'HEAD'); } catch { /* none */ }
const all = results.flatMap((r) => r.cases), failed = all.filter((c) => c.status === 'fail');
const features = {};
for (const c of all) { const f = (c.name.match(/^\[([\w-]+)\]/) || [])[1] || 'other'; (features[f] = features[f] || { pass: 0, fail: 0 })[c.status === 'fail' ? 'fail' : 'pass']++; }
const label = `v${ver.version.replace(/\.0$/, '')}-b${ver.build}`;
const md = [
  `# Test report — ${label}${failed.length ? ' — ❌ FAILED' : ' — ✅ passed'}`,
  '', `${new Date().toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })} · commit ${commit || 'n/a'} · suites: ${pick.join(', ')}`, '',
  '| Suite | Passed | Failed | Time |', '|---|---|---|---|',
  ...results.map((r) => `| ${r.suite} | ${r.cases.filter((c) => c.status === 'pass').length} | ${r.cases.filter((c) => c.status === 'fail').length} | ${(r.ms / 1000).toFixed(0)} s |`),
  ...notRun.map((s) => `| ${s} | not run (an earlier suite failed) | | |`),
  '', '| Feature | Passed | Failed |', '|---|---|---|',
  ...Object.keys(features).sort().map((f) => `| ${f} | ${features[f].pass} | ${features[f].fail} |`),
  '', failed.length ? '## Failures' : '', ...failed.map((c) => `- **${c.name}** (${c.suite})\n\n  \`\`\`\n  ${c.msg.replace(/\n/g, '\n  ')}\n  \`\`\``),
  '', '<details><summary>All tests</summary>', '', ...all.map((c) => `- ${c.status === 'pass' ? '✅' : c.status === 'skip' ? '⏭' : '❌'} ${c.name} (${c.suite})`), '', '</details>',
  '', `Screenshots: reports/artifacts/ (${fs.readdirSync(path.join(OUT, 'artifacts')).filter((f) => f.endsWith('.png')).length} files, kept on this computer).`, ''
].join('\n');
fs.writeFileSync(path.join(OUT, 'latest.md'), md);
const summary = { label, commit, passed: all.length - failed.length, failed: failed.length, total: all.length, suites: pick, at: new Date().toISOString() };
fs.writeFileSync(path.join(OUT, 'artifacts', 'summary.json'), JSON.stringify(summary));
// Remember a clean pass (kept on this computer only) so the same code isn't tested twice
if (!failed.length && !notRun.length && FP === fingerprint()) { fs.writeFileSync(PASS, JSON.stringify({ fingerprint: FP, suites: pick, at: summary.at, summary })); fs.copyFileSync(path.join(OUT, 'latest.md'), PASS_MD); }
console.log(`\n${failed.length ? '❌' : '✅'} ${all.length - failed.length} of ${all.length} tests passed${notRun.length ? ` (${notRun.join(', ')} not run)` : ''} · report: reports/latest.md`);
process.exit(failed.length ? 1 : 0);
