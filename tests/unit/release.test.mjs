// v0.48: the release script itself (tools/release.mjs) — checks that don't need Cloudflare
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const src = fs.readFileSync(path.join(ROOT, 'tools/release.mjs'), 'utf8');

test('[release] every deploy deploys the database changes, the events server and both sites, in that order, before it returns', () => {
  const start = src.indexOf('async function deployAll('), end = src.indexOf('\n}\n', start);
  assert.ok(start > 0 && end > start, 'deployAll is there');
  const body = src.slice(start, end);
  const at = (s) => { const i = body.indexOf(s); assert.ok(i > 0, s + ' is in deployAll'); return i; };
  const steps = [at("'Applying database changes'"), at("'Deploying the events server'"), at("'Deploying sosmn.org'"), at("'Deploying the admin site'")];
  assert.deepEqual([...steps].sort((a, b) => a - b), steps, 'in order');
  const ret = body.indexOf('return ');
  assert.ok(ret < 0 || ret > steps[3], 'nothing returns before the sites are deployed (the v0.47 mistake)');
});

test('[release] the smoke test checks the build that was just deployed', () => {
  assert.match(src, /build-info\.json', \(j\) => j\.buildId === `\$\{v\.version\}-b\$\{v\.build\}`/);
});
