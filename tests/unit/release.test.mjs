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

test('[release] v0.49: release notes have a public What\'s new per tool (Copilot, sosmn.org, SRM), apart from the full log', () => {
  const fn = src.slice(src.indexOf('function parseNotes('), src.indexOf('\n}\n', src.indexOf('function parseNotes(')) + 2);
  const parseNotes = new Function('today', fn + '; return parseNotes;')(() => '2026-12-24');
  const r = parseNotes([
    '# Release notes for v0.49', '# a comment', 'summary: test', '',
    '## Copilot', '- What’s new opens in the app', '- A card once after an update', '',
    'sosmn.org', '* What’s new on sosmn.org lists only the site', '',
    '## SRM', '',
    '## New', '- admin: Public What’s new lists per tool', '- Copilot card',
    '## Fixed', '- something behind the scenes'].join('\n'), { version: '0.49.0' });
  assert.deepEqual(r.public.copilot, ['What’s new opens in the app', 'A card once after an update']);
  assert.deepEqual(r.public.site, ['What’s new on sosmn.org lists only the site'], 'a heading without ## (Notepad) works too');
  assert.deepEqual(r.public.srm, [], 'nothing for SRM: left out of its list');
  assert.equal(r.items.length, 3); assert.equal(r.items[0].audience, 'admin'); assert.equal(r.items[2].type, 'fixed');
});

test('[release] v0.49: the notes template has the three public sections', () => {
  for (const h of ['## Copilot', '## sosmn.org', '## SRM', '## New', '## Improved', '## Fixed']) assert.ok(src.includes(h + '\n'), h);
});
