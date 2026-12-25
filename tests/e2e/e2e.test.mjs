// [site] [challenges] [srm] [release] [library] real browser at phone and desktop sizes, against a throw-away local server
import { test as nodeTest, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import zlib from 'node:zlib';
import { ROOT, run, serveStatic } from '../../tools/lib.mjs';
import { startServer } from '../api/_server.mjs';

// v0.47: the browser tests can run in groups side by side (tools/test.mjs sets E2E_SHARD="2/3" = group 2 of 3).
// Each group has its own ports, server and database, and runs every third test; the sites are built once beforehand (E2E_PREBUILT).
const [SHARD_I, SHARD_N] = (process.env.E2E_SHARD || '1/1').split('/').map(Number);
const OFF = (SHARD_I - 1) * 10;
let testNo = 0, lastMine = false;
function test(name, fn) { lastMine = (testNo++ % SHARD_N) === SHARD_I - 1; if (lastMine) nodeTest(name, fn); }
// A test that uses what the test before it set up runs in the same group, right after it
function testAfterPrevious(name, fn) { if (lastMine) nodeTest(name, fn); }
const SITE = `http://127.0.0.1:${8800 + OFF}`, ADMIN = `http://127.0.0.1:${8801 + OFF}`;
const SHOTS = path.join(ROOT, 'reports/artifacts'); fs.mkdirSync(SHOTS, { recursive: true });
let srv, site, admin, browser;
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' };
const DESKTOP = { viewport: { width: 1366, height: 900 } };

before(async () => {
  srv = await startServer(8797 + OFF, [SITE, ADMIN]);
  if (!process.env.E2E_PREBUILT) run(process.execPath, ['tools/build.mjs', 'local'], { capture: true });
  site = await serveStatic(path.join(ROOT, 'dist/site'), 8800 + OFF);
  admin = await serveStatic(path.join(ROOT, 'dist/admin'), 8801 + OFF, { spa: true });
  try { browser = await chromium.launch({ channel: 'chrome' }); } catch { browser = await chromium.launch(); }
});
after(async () => { if (browser) await browser.close(); site && site.close(); admin && admin.close(); srv && srv.stop(); });

async function page(opts, init = {}) {
  const ctx = await browser.newContext(opts);
  // Keep the tests on this computer: requests to the internet (Google and Microsoft sign-in scripts, fonts, YouTube thumbnails…) are
  // blocked. On a computer with internet they could keep the page from ever going quiet ("networkidle") and stall a test at random.
  await ctx.route((u) => !/^(https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/|data:|blob:)/.test(u.href), (r) => r.abort('blockedbyclient'));
  const seed = { 'meditation-copilot:api-override': srv.base, ...init };
  // (v0.50: inside a blocked frame, e.g. the YouTube player, storage isn't allowed: skip it there)
  await ctx.addInitScript((s) => { try { if (!sessionStorage.getItem('seeded')) { for (const k in s) localStorage.setItem(k, JSON.stringify(s[k])); sessionStorage.setItem('seeded', '1'); } } catch (e) {} }, seed);
  const p = await ctx.newPage(); const errors = [];
  p.on('pageerror', (e) => errors.push(String(e) + (process.env.E2E_STACK ? e.stack : '')));
  return { p, ctx, errors };
}
// Screenshots are for the report, not a check: a slow full-page screenshot (seen on Windows) falls back to the visible screen,
// and if that also times out the test carries on with a note instead of failing.
async function shot(p, name) {
  const file = path.join(SHOTS, name + '.png');
  try { await p.screenshot({ path: file, fullPage: true, timeout: 20000 }); return; } catch (e) { console.log('  (full-page screenshot slow: ' + name + ', taking the visible screen)'); }
  try { await p.screenshot({ path: file, timeout: 15000 }); } catch (e) { console.log('  (no screenshot: ' + name + ')'); }
}
// Open a page and wait for it to be ready. On a cold start (the first load of a page in a run, mostly on Windows) the browser
// sometimes stalls; reload once before failing. A real problem fails both tries.
async function openReady(p, url, selector, timeout = 15000) {
  await p.goto(url, { waitUntil: 'networkidle' });
  if (await p.waitForSelector(selector, { timeout }).then(() => true, () => false)) return;
  console.log('  (slow first load, reloading once: ' + url + ')');
  await p.reload({ waitUntil: 'networkidle', timeout: 30000 }); await p.waitForSelector(selector, { timeout: 20000 });
}
// v0.23: Copilot needs sign-in; locally there is a test sign-in (no Google/Microsoft)
async function signInCopilot(p, email) {
  await openReady(p, SITE + '/copilot/', '#welcome:not([hidden]) [data-test-email]');
  assert.equal(await p.$('#guestBtn'), null, 'no guest option any more');
  await p.fill('[data-test-email]', email); await p.click('[data-provider="test"]');
  // v0.24: no questions at sign-in; new users land on Today with "Getting started"
  await p.waitForSelector('#gettingStarted .gs-card', { timeout: 15000 });
  assert.ok(!(await p.evaluate(() => document.querySelector('dialog[open]'))), 'no dialog at sign-in');
}

test('[site] home page shows upcoming events on a phone', async () => {
  const { p, ctx, errors } = await page(PHONE);
  await openReady(p, SITE + '/', '#upcoming .type-ico'); await p.waitForTimeout(800);
  const text = await p.textContent('body');
  assert.match(text, /Weekly Meditation Workshop|Satsang|Introduction to Meditation/);
  assert.match(text, /v0\.\d+/, 'footer shows the version');
  assert.match(text, /Always free\. Everyone welcome\./); assert.ok(await p.$('#upcoming .type-ico'), 'events show their type icon');
  await shot(p, 'site-home-phone'); assert.deepEqual(errors, []); await ctx.close();
});

test('[site] the header stays in the same place on every page', async () => {
  const { p, ctx, errors } = await page(DESKTOP);
  const pos = [];
  for (const u of ['/', '/calendar/', '/news/', '/about/', '/guidelines/', '/whats-new/']) {
    await p.goto(SITE + u, { waitUntil: 'networkidle' }); await p.waitForTimeout(300);
    pos.push(await p.evaluate(() => ['.org', '.main-nav', '.hdr-end'].map((q) => { const r = document.querySelector(q).getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width)].join(','); }).join(' | ')));
  }
  assert.equal(new Set(pos).size, 1, 'logo, menu and layout button line up on every page: ' + pos.join(' / '));
  await p.goto(SITE + '/news/', { waitUntil: 'networkidle' }); await p.waitForTimeout(300);
  assert.ok((await p.$$('#list .card:not([hidden]), .cards .card:not([hidden])')).length > 5, 'news articles are listed');
  assert.ok((await p.$$eval('.year-h', (h) => new Set(h.map((x) => x.textContent)).size)) > 3, 'each year heading shows its own year');
  assert.match(await p.textContent('footer.site'), /Visitor guidelines/);
  await shot(p, 'site-guidelines-desktop'); assert.deepEqual(errors, []); await ctx.close();
});

test('[site] event page says FREE and explains children and guidelines', async () => {
  const { p, ctx, errors } = await page(PHONE);
  await p.goto(SITE + '/', { waitUntil: 'networkidle' }); await p.waitForSelector('#upcoming .evc-link');
  await p.click('#upcoming .evc-link .evc-title'); await p.waitForSelector('.ev-page');
  const t = await p.textContent('.ev-page');
  assert.match(t, /FREE/); assert.match(t, /children/i); assert.match(t, /visitor guidelines/i);
  await shot(p, 'site-event-phone'); assert.deepEqual(errors, []); await ctx.close();
});

test('[start] a new user lands on Today: Getting started, the tour, a sitting time and a first challenge', async () => {
  const { p, ctx, errors } = await page(PHONE);
  try {
    await signInCopilot(p, 'first-challenge@example.com');
    assert.equal((await p.$$('#gettingStarted .gs-row')).length, 7, 'seven first steps');
    assert.match(await p.textContent('#thought'), /Quote of the day/);
    assert.match(await p.textContent('footer'), /Back to sosmn.org/); assert.doesNotMatch(await p.textContent('footer'), /Center news|About the center/);
    await shot(p, 'copilot-getting-started-phone');
    // the tour: 5 cards
    await p.click('[data-gs="tour"]'); await p.waitForSelector('#tourDlg[open]');
    for (let i = 0; i < 4; i++) await p.click('#tourNext');
    assert.match(await p.textContent('#tourDlg'), /Learn/); await p.click('#tourNext');
    await p.waitForFunction(() => /✓/.test(document.querySelector('[data-gs="tour"]')?.textContent || ''));
    // set a daily sitting time: the form opens directly, then Today offers "Start timer"
    await p.click('[data-gs="sit"]'); await p.waitForSelector('#schedDlg[open]');
    await p.fill('#scTime', '23:59'); await p.click('#scForm [type="submit"]'); await p.waitForTimeout(400);
    await p.goto(SITE + '/copilot/#home'); await p.waitForSelector('#cmGoals .cm-goal'); assert.match(await p.textContent('#cmGoals'), /11:59/);
    // a first challenge from the Roadmap (no forced dialog)
    await p.click('[data-gs="challenge"]'); await p.waitForSelector('#s-challenge.active');
    assert.match(await p.textContent('#s-challenge'), /I’ve been initiated/);
    // one list, sections in order, and the same sign-up sheet for every challenge
    // the center's challenges arrive from the server a moment after the starter list: wait for them (slower computers)
    await p.waitForFunction(() => [...document.querySelectorAll('#goalsCard .ch-sec')].some((x) => x.textContent === 'Read & learn'), null, { timeout: 15000 }).catch(() => {});
    const secs = await p.$$eval('#goalsCard .ch-sec', (l) => l.map((x) => x.textContent));
    assert.deepEqual(secs, ['Your challenges', 'Meditation', 'Attend the center', 'Read & learn', 'Create your own'], 'sections: ' + secs);
    await p.click('[data-cc="c21-foundation"]'); await p.waitForSelector('#startDlg[open]');
    await p.click('#startDlg [data-min="10"]'); await p.click('#stGo'); await p.waitForTimeout(1200);
    assert.equal(await p.evaluate(() => MC.dailyTarget()), 10);
    assert.match(await p.textContent('#s-challenge'), /Day 1/);
    await shot(p, 'copilot-first-challenge-phone'); assert.deepEqual(errors, []);
  } catch (e) { await shot(p, 'FAILED-start').catch(() => {}); throw e; } finally { await ctx.close(); }
});

test('[srm] admin: local test sign-in, follow-ups and journey', async () => {
  const { p, ctx, errors } = await page(DESKTOP);
  try {
    await p.goto(ADMIN + '/', { waitUntil: 'networkidle' });
    await p.waitForSelector('#tEmail', { timeout: 15000 });
    await p.fill('#tEmail', 'owner@example.com'); await p.click('#tBtn');
    await p.waitForFunction(() => !document.getElementById('tEmail'), null, { timeout: 15000 }).catch(() => {});
    await p.goto(ADMIN + '/#followups');
    // wait for the list rather than a fixed time (slower computers)
    await p.waitForFunction(() => document.querySelectorAll('.fu-row').length >= 3, null, { timeout: 20000 }).catch(() => {});
    assert.ok((await p.$$('.fu-row')).length >= 3, 'follow-ups are listed');
    await shot(p, 'admin-followups-desktop');
    await p.goto(ADMIN + '/#journey');
    await p.waitForFunction(() => /Drifted/.test(document.getElementById('app')?.textContent || ''), null, { timeout: 20000 }).catch(() => {});
    assert.match(await p.textContent('#app'), /Drifted/);
    await shot(p, 'admin-journey-desktop');
    // Duplicate an event: a new draft with the same details, a week later; nothing saved until Create
    await p.goto(ADMIN + '/#events'); await p.waitForSelector('a.adm-ev', { timeout: 15000 });
    await p.click('a.adm-ev >> nth=0'); await p.waitForSelector('#aDup', { timeout: 15000 });
    const srcId = decodeURIComponent(await p.evaluate(() => location.hash.split('/')[1]));
    await p.click('#aDup'); await p.waitForSelector('#ef', { timeout: 15000 });
    assert.match(await p.textContent('.sheet-title'), /copy of/);
    const srcTitle = await p.inputValue('#fTitle'); assert.ok(srcTitle.length > 0, 'title copied');
    await p.fill('#fTitle', srcTitle + ' (copy test)'); await p.click('#ef button[type="submit"]');
    await p.waitForFunction((id) => /^#event\//.test(location.hash) && !location.hash.includes(encodeURIComponent(id)) && /\(copy test\)/.test(document.getElementById('app')?.textContent || ''), srcId, { timeout: 15000 });
    assert.deepEqual(errors, []);
  } catch (e) { await shot(p, 'FAILED-admin').catch(() => {}); throw e; } finally { await ctx.close(); }
});

let seq = 0;
async function newGuest(p) {   // a new Copilot user (seeker, local test sign-in) who has chosen the 21-Day Foundation
  await signInCopilot(p, 'seeker' + (++seq) + '@example.com');
  await p.goto(SITE + '/copilot/#roadmap'); await p.waitForSelector('[data-cc="c21-foundation"]', { timeout: 10000 });
  await p.click('[data-cc="c21-foundation"]'); await p.waitForSelector('#startDlg[open]'); await p.click('#stGo'); await p.waitForTimeout(800);
}
test('[library] Daily Quote: read the quote of the day and it counts toward the challenge', async () => {
  const { p, ctx, errors } = await page(PHONE);
  p.on('dialog', (d) => d.accept());
  try {
    await newGuest(p);
    await p.goto(SITE + '/copilot/#roadmap'); await p.waitForSelector('[data-cc="e-quote30"]', { timeout: 15000 });
    await p.click('[data-cc="e-quote30"]'); await p.waitForSelector('#startDlg[open]'); await p.click('#stGo'); await p.waitForTimeout(500);
    assert.match(await p.textContent('#goalsCard'), /0 of 30 quotes/);
    await p.goto(SITE + '/copilot/#home'); await p.waitForSelector('#thought [data-quote]');
    await p.click('#thought [data-quote]'); await p.waitForTimeout(300);
    assert.match(await p.textContent('#thought'), /✓ Read/);
    await p.goto(SITE + '/copilot/#roadmap'); await p.waitForFunction(() => /1 of 30 quotes/.test(document.getElementById('goalsCard')?.textContent || ''), null, { timeout: 10000 });
    await shot(p, 'copilot-daily-thought-phone'); assert.deepEqual(errors, []);
  } catch (e) { await shot(p, 'FAILED-daily-thought').catch(() => {}); throw e; } finally { await ctx.close(); }
});
test('[library] books: choose a book, tick chapters, finish it; mark an article as read', async () => {
  const { p, ctx, errors } = await page(PHONE);
  p.on('dialog', (d) => d.accept());
  // signed in: Copilot asks whether to let the center know about a finished challenge; answer "No, thanks" whenever it shows
  await p.addInitScript(() => setInterval(() => { const d = document.getElementById('shareDlg'); if (d && d.open) document.getElementById('shNo').click(); }, 150));
  try {
    await newGuest(p);
    await p.goto(SITE + '/copilot/#roadmap'); await p.waitForSelector('[data-cc="e-book"]', { timeout: 15000 });
    await p.click('[data-cc="e-book"]'); await p.waitForSelector('#startDlg[open] #stBook'); await p.click('#stBook');
    await p.waitForSelector('#bkDlg[open] [data-pick="t-book"]'); await p.click('#bkDlg [data-pick="t-book"]');
    await p.waitForSelector('#startDlg[open] #stGo:not([disabled])'); await p.click('#stGo'); await p.waitForTimeout(500);
    assert.match(await p.textContent('#goalsCard'), /A Test Book on Meditation/);
    await p.goto(SITE + '/copilot/#learn?b=t-book'); await p.waitForSelector('#bkStart');
    await p.click('#bkStart');
    for (let i = 1; i <= 6; i++) { await p.click(`[data-ch="${i}"]`); await p.waitForTimeout(100); }
    await p.click('#bkFinish'); await p.waitForTimeout(300);
    assert.match(await p.textContent('#learnArticle'), /Finished/);
    await p.goto(SITE + '/copilot/#roadmap'); await p.waitForTimeout(800);
    assert.match(await p.textContent('#goalsCard'), /Completed/);
    await p.goto(SITE + '/copilot/#learn?a=learn-to-meditate'); await p.waitForSelector('#artRead');
    await p.locator('#artEnd').scrollIntoViewIfNeeded(); await p.waitForFunction(() => !document.getElementById('artRead').disabled);
    await p.$eval('#artRead', (b) => b.scrollIntoView({ block: 'center' })); await p.waitForTimeout(300);
    await p.$eval('#artRead', (b) => b.click());   // the fixed tab bar can cover it mid-scroll on slower computers
    await p.waitForFunction(() => /✓ Read/.test(document.getElementById('artEnd')?.textContent || ''), null, { timeout: 10000 });
    await p.goto(SITE + '/copilot/#learn'); await p.waitForSelector('.reading-card');
    assert.match(await p.textContent('.reading-card'), /6\s*chapters/);
    await shot(p, 'copilot-learn-library-phone'); assert.deepEqual(errors, []);
  } catch (e) { await shot(p, 'FAILED-books').catch(() => {}); throw e; } finally { await ctx.close(); }
});
test('[library] Learn hub: top 5 of each type, search with quotes, Saved, and a quiz', async () => {
  const QZ = JSON.parse((await import('node:fs')).readFileSync(new URL('../../content/quizzes.json', import.meta.url), 'utf8')).quizzes.find((q) => q.id === 'q-center');
  const { p, ctx, errors } = await page(PHONE);
  p.on('dialog', (d) => d.accept());
  try {
    await newGuest(p);
    await p.goto(SITE + '/copilot/#learn'); await p.waitForFunction(() => /Quizzes/.test(document.getElementById('learnBrowse')?.textContent || ''), null, { timeout: 15000 });
    const t = await p.textContent('#learnBrowse');
    for (const h of ['Articles', 'Talks & videos', 'Books', 'Quizzes']) assert.ok(t.includes(h), h + ' section');
    assert.ok((await p.$$('#learnBrowse .k-list')).length >= 4);
    await shot(p, 'copilot-learn-hub-phone');
    // search: grouped results including quotes; narrowing by type
    await p.fill('#learnQ', 'meditation'); await p.waitForSelector('#learnResults .k-chips');
    const r = await p.textContent('#learnResults'); assert.match(r, /Articles/); assert.match(r, /Quotes/);
    await p.click('#learnResults [data-type="article"]'); await p.waitForTimeout(200);
    assert.ok(!(await p.textContent('#learnResults')).includes('Quotes'), 'narrowing hides quotes');
    await p.click('#clearSearch');
    // save an article, then find it under Saved
    await p.goto(SITE + '/copilot/#learn?a=benefits'); await p.waitForSelector('#learnArticle [data-save]');
    await p.click('#learnArticle [data-save]'); await p.goto(SITE + '/copilot/#learn?list=saved'); await p.waitForTimeout(300);
    assert.match(await p.textContent('#learnList'), /Benefits of Meditation/);
    // quiz: answer everything correctly and pass
    await p.goto(SITE + '/copilot/#learn?q=q-center'); await p.waitForSelector('#qStart'); await p.click('#qStart');
    for (let i = 0; i < 10; i++) {
      const qtext = (await p.textContent('.q-q')).trim(), z = QZ.questions.find((x) => x.q === qtext);
      await p.click(`.q-opt:text-is("${z.options[z.answer].replace(/"/g, '\\"')}")`);
      await p.click('#qNext');
    }
    await p.waitForSelector('.q-result.ok'); assert.match(await p.textContent('.q-result'), /10/); assert.match(await p.textContent('.q-result'), /\+30 points/);
    await shot(p, 'copilot-quiz-passed-phone');
    await p.goto(SITE + '/copilot/#learn?list=quiz'); await p.waitForTimeout(300); assert.ok(await p.$('#learnList .mk.done'), 'passed quiz shows ✓');
    assert.deepEqual(errors, []);
  } catch (e) { await shot(p, 'FAILED-learn').catch(() => {}); throw e; } finally { await ctx.close(); }
});

test('[library] v0.50: a YouTube talk plays inside Copilot (no new tab) and asks "Did you watch it?" on close', async () => {
  const { p, ctx, errors } = await page(PHONE);
  try {
    await signInCopilot(p, 'talks50@example.com');
    let newTabs = 0; ctx.on('page', () => newTabs++);
    await p.evaluate(() => MC.library.openLink({ id: 'v50-talk', kind: 'video', title: 'A short talk (v050)', url: 'https://www.youtube.com/watch?v=abcdefghijk&t=1m30s' }));
    await p.waitForSelector('#playDlg[open] iframe', { timeout: 5000 });
    const src = await p.getAttribute('#playDlg iframe', 'src');
    assert.match(src, /^https:\/\/www\.youtube-nocookie\.com\/embed\/abcdefghijk\?autoplay=1&playsinline=1&rel=0&start=90$/);
    assert.match(await p.getAttribute('#playOut', 'href'), /youtube\.com\/watch\?v=abcdefghijk/, 'a way out to YouTube if it won’t play here');
    assert.equal(newTabs, 0, 'no new tab');
    await shot(p, 'v050-copilot-talk-player');
    await p.evaluate(() => { document.getElementById('playDlg').dataset.at = Date.now() - 60000; });   // as if watched for a minute
    await p.click('#playClose');
    await p.waitForSelector('#askDlg[open]', { timeout: 5000 });
    assert.match(await p.textContent('#askDlg'), /Did you watch it\?[\s\S]*A short talk \(v050\)/);
    assert.equal(await p.$('#playDlg iframe'), null, 'closing stops the video');
    await p.click('#askYes');
    assert.deepEqual(errors, []);
  } catch (e) { await shot(p, 'FAILED-v050-talk').catch(() => {}); throw e; } finally { await ctx.close(); }
});

test('[copilot] v0.50: a dropped connection while syncing is retried quietly (no red "Sync problem"), and there is no sync during a sitting', async () => {
  const { p, ctx, errors } = await page(PHONE);
  try {
    await signInCopilot(p, 'sync50@example.com');
    await p.evaluate(() => {
      const X = MC.sync.providers.test; window.__pull = X.pull; window.__pulls = 0;
      X.pull = () => { window.__pulls++; return Promise.reject(Object.assign(new Error('Load failed'), { network: true })); };
    });
    await p.evaluate(() => MC.sync.run());
    assert.equal(await p.evaluate(() => MC.sync.state().status), 'waiting');
    await p.click('#accountBtn'); await p.waitForSelector('#accountDlg[open]');
    const t = await p.textContent('#accountBody');
    assert.match(t, /Will sync when it can/); assert.match(t, /Your sittings are safe on this phone and will sync when it can/);
    assert.doesNotMatch(t, /Sync problem|Load failed/);
    await shot(p, 'v050-copilot-sync-waiting');
    await p.click('#accountClose');
    assert.ok(await p.evaluate(() => MC.diag.all().some((d) => (d.type || d.t || d.event) === 'sync_network' || JSON.stringify(d).includes('sync_network'))), 'diagnostics note the failing step');
    // the connection is back: the next try syncs
    await p.evaluate(() => { MC.sync.providers.test.pull = window.__pull; return MC.sync.run(); });
    assert.equal(await p.evaluate(() => MC.sync.state().status), 'ok');
    // during a sitting: nothing is synced until it's over
    await p.evaluate(() => { window.__realActive = MC.timerActive; MC.timerActive = () => true; const X = MC.sync.providers.test; window.__pulls = 0; const real = window.__pull; X.pull = () => { window.__pulls++; return real(); }; return MC.sync.run(); });
    assert.equal(await p.evaluate(() => window.__pulls), 0, 'no sync during a sitting');
    await p.evaluate(() => { MC.timerActive = window.__realActive; MC.emit('timer', { active: false }); });
    await p.waitForFunction(() => window.__pulls > 0, null, { timeout: 6000 });
    assert.deepEqual(errors, []);
  } catch (e) { await shot(p, 'FAILED-v050-sync').catch(() => {}); throw e; } finally { await ctx.close(); }
});

test('[library] admin: Library tab lists books and opens the form', async () => {
  const { p, ctx, errors } = await page(DESKTOP);
  try {
    await p.goto(ADMIN + '/', { waitUntil: 'networkidle' }); await p.waitForSelector('#tEmail', { timeout: 15000 });
    await p.fill('#tEmail', 'owner@example.com'); await p.click('#tBtn'); await p.waitForTimeout(800);
    await p.goto(ADMIN + '/#library'); await p.waitForSelector('.lib-row', { timeout: 15000 });
    assert.match(await p.textContent('#app'), /Learn to Meditate/, 'Learn articles are in the library');
    await p.click('[data-lk="quiz"]'); await p.waitForSelector('[data-lr]');
    await p.click('[data-lr]'); await p.waitForSelector('.q-rev'); assert.ok((await p.$$('.q-rev > li')).length === 10, 'quiz review lists 10 questions');
    await shot(p, 'admin-quiz-review-desktop'); await p.click('[data-close]');
    await p.click('[data-lk="book"]'); await p.waitForSelector('.lib-row');
    const t = await p.textContent('#app');
    assert.match(t, /Empowering Your Soul through Meditation/); assert.match(t, /Draft/); assert.match(t, /Approved/);
    await p.click('.lib-row [data-le]'); await p.waitForSelector('#lf'); assert.ok(await p.$('#lLook'), 'books have Look up');
    await shot(p, 'admin-library-desktop'); assert.deepEqual(errors, []);
  } catch (e) { await shot(p, 'FAILED-admin-library').catch(() => {}); throw e; } finally { await ctx.close(); }
});

test('[release] What’s new pages open on the site and the admin site', async () => {
  const { p, ctx } = await page(DESKTOP);
  assert.equal((await p.goto(SITE + '/whats-new/')).status(), 200);
  assert.equal((await p.goto(ADMIN + '/whats-new.html')).status(), 200);
  await ctx.close();
});

test('[site] calendar: Upcoming (yesterday + 30 days), Recent with Show earlier, Month; home upcoming and recent', async () => {
  const { p, ctx, errors } = await page(DESKTOP);
  try {
    await p.goto(SITE + '/calendar/', { waitUntil: 'networkidle' }); await p.waitForSelector('.cal-dayh');
    assert.ok(await p.$('[data-cv="up"].on'), 'Upcoming is selected'); assert.ok(await p.$eval('#calMonth', (e) => e.hidden), 'month grid hidden');
    assert.ok(await p.$eval('.cal-bar', (e) => e.hidden), 'no month arrows in lists');
    const heads = await p.$$eval('.cal-dayh', (l) => l.map((h) => h.textContent));
    assert.ok(heads.includes('Today') || heads.includes('Tomorrow') || heads.length > 0, 'grouped by day: ' + heads.slice(0, 3));
    if (await p.$('#calMoreBtn')) { await p.click('#calMoreBtn'); await p.waitForTimeout(600); assert.match(p.url(), /to=\d{4}-\d{2}-\d{2}/, 'the address keeps how far you loaded'); }
    await p.click('[data-cv="recent"]'); await p.waitForSelector('.cal-dayh');
    assert.match(p.url(), /view=recent/);
    const firstRecent = await p.$eval('.cal-list .evc-link', (a) => a.getAttribute('href'));
    assert.ok(firstRecent, 'recent events listed');
    await p.click('[data-cv="month"]'); await p.waitForTimeout(500); assert.ok(!(await p.$eval('#calMonth', (e) => e.hidden)), 'Month works');
    await p.goto(SITE + '/calendar/', { waitUntil: 'networkidle' }); await p.waitForTimeout(400);
    assert.ok(await p.$('[data-cv="up"].on'), 'back to Upcoming on the next visit (not remembered)');
    await p.goto(SITE + '/', { waitUntil: 'networkidle' }); await p.waitForTimeout(800);
    assert.ok((await p.$$('#upcoming .ev-hero, #upcoming .evc')).length <= 4, 'at most 4 upcoming');
    if (!(await p.$eval('#recentSec', (e) => e.hidden))) { assert.ok((await p.$$('#recent a.card')).length <= 2, 'at most 2 recent'); assert.ok(await p.$('#recentSec a[href="/calendar/?view=recent"]')); }
    await shot(p, 'site-home-recent-desktop'); assert.deepEqual(errors, []);
  } catch (e) { await shot(p, 'FAILED-site-lists').catch(() => {}); throw e; } finally { await ctx.close(); }
});

test('[copilot] an initiate begins the 10,000-hour journey (target year, recommended daily time)', async () => {
  const { p, ctx, errors } = await page(PHONE);
  p.on('dialog', (d) => d.accept());
  try {
    await signInCopilot(p, 'initiate@example.com');
    await p.goto(SITE + '/copilot/#roadmap'); await p.waitForSelector('#jIni'); await p.click('#jIni');
    await p.waitForSelector('#typeDlg[open]'); await p.fill('#tyDate', '2015-06-14'); await p.selectOption('#tyBy', 'Sant Rajinder Singh Ji Maharaj');
    await p.click('#tyForm [type="submit"]'); await p.waitForTimeout(800);
    if (await p.evaluate(() => document.getElementById('firstDlg')?.open)) { await p.click('#firstDlg .cp-opt [data-go]'); await p.waitForTimeout(600); }
    await p.goto(SITE + '/copilot/#roadmap'); await p.waitForSelector('#jStart', { timeout: 10000 });
    await p.click('#jStart'); await p.click('#s-welcome [data-next]');
    assert.equal(await p.inputValue('#start'), '2015-06-14', 'initiation date carried over');
    await p.click('#s-q2 [data-next]');
    await p.fill('#minutes', '60'); await p.click('#s-q3 [data-next]');
    await p.click('#s-q4 [data-next]');
    await p.fill('#goalYear', String(new Date().getFullYear() + 20)); await p.click('#s-q5 [data-next]');
    await p.waitForSelector('#s-results.active');
    const t = await p.textContent('#s-results'); assert.match(t, /Recommended/); assert.match(t, /Goal Year/); assert.doesNotMatch(t, /Age/);
    await p.goto(SITE + '/copilot/#home');   // v0.47: was a click on a tab that no longer exists, which waited 30 s before giving up
    await p.waitForFunction(() => /10,000-hour journey/.test(document.getElementById('journeyCard')?.textContent || ''), null, { timeout: 10000 });
    // Account: no old admin, no events status, no "Your practice"
    await p.click('#accountBtn'); await p.waitForTimeout(300);
    const a = await p.textContent('#accountBody'); assert.doesNotMatch(a, /Open Admin|Events status|Your practice/); assert.match(a, /Contact details/); assert.match(a, /Send a suggestion/);
    await shot(p, 'copilot-journey-account-phone'); assert.deepEqual(errors, []);
  } catch (e) { await shot(p, 'FAILED-journey').catch(() => {}); throw e; } finally { await ctx.close(); }
});

test('[admin] v0.31: the menu order for the Super Admin', async () => {
  const { p, ctx, errors } = await page(DESKTOP);
  try {
    await p.goto(ADMIN + '/', { waitUntil: 'networkidle' }); await p.waitForSelector('#tEmail', { timeout: 15000 });
    await p.fill('#tEmail', 'owner@example.com'); await p.click('#tBtn'); await p.waitForSelector('#admNav a', { timeout: 15000 });
    assert.deepEqual(await p.$$eval('#admNav a', (a) => a.map((x) => x.textContent)), ['Overview', 'Events', 'Visitor log', 'Suggestions', 'People', 'Follow-ups', 'Invite', 'Newsletter', 'News', 'Seva', 'SMiLE',
      'Auction', 'Team', 'Journey', 'Library', 'Quotes & tips', 'Challenges', 'Activity', 'Settings']);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test('[admin] visitor log, suggestions and settings tabs', async () => {
  const { p, ctx, errors } = await page(DESKTOP);
  try {
    await p.goto(ADMIN + '/', { waitUntil: 'networkidle' }); await p.waitForSelector('#tEmail', { timeout: 15000 });
    await p.fill('#tEmail', 'owner@example.com'); await p.click('#tBtn'); await p.waitForTimeout(800);
    await p.goto(ADMIN + '/#visitors'); await p.waitForFunction(() => /Visitor log/.test(document.getElementById('app')?.textContent || ''), null, { timeout: 15000 });
    await p.click('[data-vs=""]'); await p.waitForFunction(() => document.querySelectorAll('.vl-note').length > 0, null, { timeout: 15000 });
    await shot(p, 'admin-visitor-log-desktop');
    await p.goto(ADMIN + '/#suggestions'); await p.waitForFunction(() => /Suggestions/.test(document.getElementById('app')?.textContent || ''), null, { timeout: 15000 });
    await p.goto(ADMIN + '/#settings'); await p.waitForSelector('#fvForm', { timeout: 15000 }); assert.ok(await p.$('#posterBtn'));
    await shot(p, 'admin-settings-desktop'); assert.deepEqual(errors, []);
  } catch (e) { await shot(p, 'FAILED-admin-visitors').catch(() => {}); throw e; } finally { await ctx.close(); }
});

test('[site] after checking in: a private note for the center, and ☆ favourites', async () => {
  const { p, ctx, errors } = await page(PHONE);
  p.on('dialog', (d) => d.accept());
  try {
    await p.goto(SITE + '/event/?id=seed-23', { waitUntil: 'networkidle' });
    await p.click('#favSign'); await p.waitForSelector('#tEmail'); await p.fill('#tEmail', 'priya@example.com'); await p.click('#tBtn');
    await p.waitForSelector('#noteBody', { timeout: 15000 });
    assert.match(await p.inputValue('#noteBody'), /first visit/, 'her note is there to edit');
    await p.fill('#noteBody', 'Thank you, see you next week. (made-up)'); await p.click('#noteSave');
    await p.waitForFunction(() => /Sent/.test(document.getElementById('noteCard')?.textContent || ''));
    await p.click('#favEv'); await p.waitForFunction(() => /★ Favorite/.test(document.getElementById('favEv')?.textContent || ''));
    await p.goto(SITE + '/calendar/?fav=1', { waitUntil: 'networkidle' }); await p.waitForFunction(() => /Your favorites/.test(document.getElementById('calList')?.textContent || ''));
    assert.match(await p.textContent('#calList'), /Introduction to Meditation/);
    await shot(p, 'site-favourites-phone'); assert.deepEqual(errors, []);
  } catch (e) { await shot(p, 'FAILED-site-note').catch(() => {}); throw e; } finally { await ctx.close(); }
});

test('[challenges] "Create your own" uses the same kind of sheet (Amrit Vela)', async () => {
  const { p, ctx, errors } = await page(PHONE);
  try {
    await signInCopilot(p, 'own@example.com');
    await p.goto(SITE + '/copilot/#roadmap'); await p.waitForSelector('[data-own="amrit"]');
    await p.click('[data-own="amrit"]'); await p.waitForSelector('#goalDlg[open]');
    assert.match(await p.textContent('#gHead'), /Amrit Vela/); assert.ok(await p.$eval('#gTypes', (e) => e.hidden), 'no type picker');
    await p.fill('#gDays', '14'); await p.click('#gForm [type="submit"]'); await p.waitForTimeout(500);
    assert.match(await p.textContent('#goalsCard'), /Amrit Vela Challenge[\s\S]*In progress|In progress[\s\S]*Amrit/);
    await shot(p, 'copilot-challenges-list-phone'); assert.deepEqual(errors, []);
  } catch (e) { await shot(p, 'FAILED-own').catch(() => {}); throw e; } finally { await ctx.close(); }
});

test('[newsletter] comms team: make drafts, write a note, publish; readers see it on sosmn.org and in Copilot', async () => {
  const { p, ctx, errors } = await page(DESKTOP);
  p.on('dialog', (d) => d.accept());
  try {
    await p.goto(ADMIN + '/', { waitUntil: 'networkidle' }); await p.waitForSelector('#tEmail', { timeout: 15000 });
    await p.fill('#tEmail', 'comms@example.com'); await p.click('#tBtn');
    await p.waitForSelector('#admNav a', { timeout: 15000 });
    const tabs = await p.$$eval('#admNav a', (a) => a.map((x) => x.textContent));
    assert.deepEqual(tabs, ['Overview', 'Events', 'People', 'Invite', 'Newsletter', 'News'], 'v0.31: Comms Admin tabs');
    await p.goto(ADMIN + '/#newsletter'); await p.waitForFunction(() => /Weekly issues/.test(document.getElementById('app')?.textContent || ''), null, { timeout: 15000 });
    await p.click('#nlNext'); await p.waitForSelector('a.ad-row[href^="#nl/"]', { timeout: 15000 });
    await p.click('a.ad-row[href^="#nl/"] >> text=/^Week of/'); await p.waitForSelector('#nlF', { timeout: 15000 });
    assert.ok(await p.$('.nl-preview .nl-intros img[src*="sant-rajinder"]'), 'Who we are with Maharaj Ji’s picture');
    assert.match(await p.textContent('.nl-preview'), /Made-up Peace Fest/, 'Save the date: featured event a month ahead');
    assert.match(await p.textContent('.nl-preview'), /Made-up family picnic/, 'recent news');
    await p.fill('#nlNoteT', 'From the center'); await p.fill('#nlNoteB', 'Welcome to our **first** newsletter! (made-up)');
    await p.click('#nlF button[type=submit]'); await p.waitForFunction(() => /first newsletter/.test(document.querySelector('.nl-preview .nl-note')?.textContent || ''), null, { timeout: 15000 });
    await shot(p, 'admin-newsletter-editor-desktop');
    await p.click('#nlPub'); await p.waitForSelector('#nlUnpub', { timeout: 15000 });
    // The email version (for iContact): one HTML file with built-in styles and full links
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#nlHtml')]);
    assert.match(dl.suggestedFilename(), /^sosmn-newsletter-\d{4}-\d{2}-\d{2}\.html$/);
    const html = fs.readFileSync(await dl.path(), 'utf8');
    assert.match(html, /^<!DOCTYPE html>/); assert.match(html, /first<\/b> newsletter/); assert.match(html, /Contact us/); assert.match(html, /img src="http[^"]+\/img\/nl\/banner\.jpg"/);
    assert.doesNotMatch(html, /<link |<script|class="nl/, 'no outside styles or scripts');
    await p.goto(ADMIN + '/#quotes/tips'); await p.waitForFunction(() => location.hash === '#events', null, { timeout: 15000 });   // not for Comms Admins: back to their first tab
    await p.waitForLoadState('networkidle');
    // "Test as" (local and test only): switch to Super Admin for site content
    await p.waitForSelector('#taRole', { timeout: 15000 });
    await Promise.all([p.waitForEvent('load'), p.selectOption('#taRole', 'super')]);
    await p.waitForFunction(() => [...document.querySelectorAll('#admNav a')].some((a) => a.textContent === 'Quotes & tips'), null, { timeout: 15000 });
    await p.goto(ADMIN + '/#quotes/tips'); await p.waitForFunction(() => /Set your daily sitting time/.test(document.getElementById('app')?.textContent || ''), null, { timeout: 15000 });
    // News: edit an old-site article
    await p.goto(ADMIN + '/#news'); await p.waitForSelector('[data-ns="review"]', { timeout: 15000 });
    assert.match(await p.textContent('[data-ns="review"]'), /Needs review 3\d/);
    await p.click('.ad-row:has-text("Celebrates 10 Years of Peace") [data-nw]'); await p.waitForSelector('#nwF');
    await p.fill('#nwT', 'Meditation Center Celebrates 10 Years (Edited in admin)'); await p.check('#nwRev'); await p.click('#nwF button[type=submit]');
    await p.waitForFunction(() => /Edited in admin/.test(document.getElementById('app')?.textContent || ''), null, { timeout: 15000 });
    assert.deepEqual(errors, []);
  } catch (e) { await shot(p, 'FAILED-admin-newsletter').catch(() => {}); throw e; } finally { await ctx.close(); }

  const r = await page(PHONE);
  try {
    await r.p.goto(SITE + '/newsletter/', { waitUntil: 'networkidle' }); await r.p.waitForSelector('.nl-note', { timeout: 15000 });
    assert.match(await r.p.textContent('.nl-note'), /first newsletter/);
    assert.ok(await r.p.$('.nl-quote cite'), 'the quote shows its source');
    assert.equal(await r.p.$('.nl-tabs'), null, 'no initiates’ tab for visitors');
    assert.equal(await r.p.$eval('.nl > section:last-child', (s) => s.classList.contains('nl-contact')), true, 'Contact us is the last card');
    const contact = await r.p.textContent('.nl-contact');
    assert.match(contact, /MinneapolisCenter@sos\.org/); assert.match(contact, /sosmn\.org/); assert.ok(await r.p.$('.nl-contact a[href^="https://wa.me/"]'), 'WhatsApp link');
    assert.match(contact, /WhatsApp # 612-216-4444/, 'WhatsApp number shown (agreed 29 Nov 2026)'); assert.doesNotMatch(contact, /\{\{/, 'no unfilled placeholders');
    assert.ok(await r.p.$('.nl-banner img[src*="banner"]'), 'banner on top'); assert.ok(await r.p.$('.nl-copilot'), 'Copilot section');
    assert.doesNotMatch(await r.p.textContent('.nl-tipsec'), /sosmn\.org · tip/i, 'tip heading without sosmn.org');
    await shot(r.p, 'site-newsletter-phone');
    await r.p.goto(SITE + '/newsletter/archive/', { waitUntil: 'networkidle' }); await r.p.waitForSelector('.nl-arch', { timeout: 15000 });
    // News: the list comes from the database (old-site articles + new stories); an old article shows its edited text
    await r.p.goto(SITE + '/news/', { waitUntil: 'networkidle' }); await r.p.waitForFunction(() => /Made-up family picnic/.test(document.getElementById('newsList')?.textContent || ''), null, { timeout: 15000 });
    assert.match(await r.p.textContent('#newsList'), /10 Years/, 'old-site articles are listed');
    await r.p.click('#newsList a.card-link >> text=Made-up family picnic'); await r.p.waitForFunction(() => /Second paragraph/.test(document.getElementById('postBody')?.textContent || ''), null, { timeout: 15000 });
    await r.p.goto(SITE + '/news/ten-year-anniversary-2025/', { waitUntil: 'networkidle' }); await r.p.waitForFunction(() => /Edited in admin/.test(document.getElementById('postTitle')?.textContent || ''), null, { timeout: 15000 });
    // Home: tip of the day
    await r.p.goto(SITE + '/', { waitUntil: 'networkidle' }); await r.p.waitForSelector('#tipDay h3', { timeout: 15000 });
    assert.deepEqual(r.errors, []);
  } catch (e) { await shot(r.p, 'FAILED-site-newsletter').catch(() => {}); throw e; } finally { await r.ctx.close(); }
});

test('[seva] Seva Coordinator sets up a team in admin; the team coordinator ticks trainings in the portal', async () => {
  const a = await page(DESKTOP);
  a.p.on('dialog', (d) => d.accept());
  try {
    await a.p.goto(ADMIN + '/', { waitUntil: 'networkidle' }); await a.p.waitForSelector('#tEmail', { timeout: 15000 });
    await a.p.fill('#tEmail', 'lena@example.com'); await a.p.click('#tBtn');
    await a.p.waitForSelector('a.ad-row[href="#sv/langar"]', { timeout: 15000 });
    assert.deepEqual(await a.p.$$eval('#admNav a', (x) => x.map((y) => y.textContent)), ['Seva'], 'a Seva Coordinator sees only the Seva tab');
    await a.p.click('a.ad-row[href="#sv/langar"]'); await a.p.waitForSelector('#svTF', { timeout: 15000 });
    assert.match(await a.p.textContent('#app'), /Kim Test[\s\S]*Sara Test/, 'coordinator and members');
    assert.match(await a.p.textContent('#app'), /Free on Sundays/, 'interest shows');
    // A required training (renewed every 12 months)
    await a.p.fill('.sv-tr:last-child .sv-trn', 'Food safety'); await a.p.click('#svTF button[type="submit"]');
    await a.p.waitForFunction(() => /Food safety/.test(document.querySelector('.sv-readies')?.textContent || ''), null, { timeout: 15000 });
    // A job role and a one-time task
    await a.p.click('[data-role=""]'); await a.p.fill('#jrN', 'Cook'); await a.p.fill('#jrK', '2'); await a.p.click('#jrGo');
    await a.p.waitForFunction(() => /Cook[\s\S]*needs 2/.test(document.getElementById('app')?.textContent || ''), null, { timeout: 15000 });
    await a.p.click('[data-newtpl="once"]'); await a.p.fill('#tkT', 'Deep-clean the kitchen (test)'); await a.p.fill('#tkF', '2030-01-15'); await a.p.click('#tkGo');
    await a.p.waitForFunction(() => /Deep-clean the kitchen \(test\)[\s\S]*On 2030-01-15/.test(document.getElementById('app')?.textContent || ''), null, { timeout: 15000 });
    // Add someone first, then choose their job role (and team role) in the row
    await a.p.fill('#svMPick input', 'asha'); await a.p.click('#svMPick .sv-pick >> text=Asha Test'); await a.p.click('#svMGo');
    await a.p.waitForSelector('select[data-jrole="dev:asha@example.com"]', { timeout: 15000 });
    await a.p.selectOption('select[data-jrole="dev:asha@example.com"]', 'Cook');
    await a.p.waitForFunction(() => document.querySelector('select[data-jrole="dev:asha@example.com"]')?.value === 'Cook' && /Saved/.test(document.getElementById('toast')?.textContent || ''), null, { timeout: 15000 });
    // Mark is a New seeker: a helper, not a member
    await a.p.fill('#svHPick input', 'mark'); await a.p.click('#svHPick .sv-pick >> text=Mark Test'); await a.p.click('#svHGo');
    await a.p.waitForFunction(() => /Helpers \(1\)/.test(document.getElementById('app')?.textContent || ''), null, { timeout: 15000 });
    assert.equal(await a.p.$('#svTDel'), null, 'a team that has people can’t be deleted');
    await shot(a.p, 'admin-seva-team-desktop');
    assert.deepEqual(a.errors, []);
  } catch (e) { await shot(a.p, 'FAILED-admin-seva').catch(() => {}); throw e; } finally { await a.ctx.close(); }
  const b = await page(PHONE);
  try {
    await b.p.goto(SITE + '/seva/#team/langar', { waitUntil: 'networkidle' }); await b.p.click('#svSign'); await b.p.waitForSelector('#tEmail', { timeout: 15000 });
    await b.p.fill('#tEmail', 'kim@example.com'); await b.p.click('#tBtn');
    await b.p.waitForSelector('[data-ready]', { timeout: 15000 });
    const body = await b.p.textContent('#svBody');
    assert.match(body, /Food safety training \(renewed every 12 months\)/, 'required trainings listed');
    assert.match(body, /Cook/, 'job roles listed');
    assert.equal(await b.p.$('#svInvPick'), null, 'team coordinators no longer invite or add people');
    await b.p.check('label.sv-ready:has-text("Food safety") >> nth=0 >> input');
    await b.p.waitForFunction(() => /Food safety done/.test(document.getElementById('svBody')?.textContent || ''), null, { timeout: 15000 });
    // The team coordinator creates a task and assigns a member
    await b.p.click('#svNewTask'); await b.p.fill('#tkT', 'Serve langar (e2e)'); await b.p.check('.sv-assign label:has-text("Sara Test") input');
    await b.p.click('#svTF button[type="submit"]');
    await b.p.waitForFunction(() => /Serve langar \(e2e\)[\s\S]*Sara Test[\s\S]*Assigned/.test(document.getElementById('svTasks')?.textContent || ''), null, { timeout: 15000 });
    await shot(b.p, 'seva-team-coordinator-phone');
    assert.deepEqual(b.errors, []);
  } catch (e) { await shot(b.p, 'FAILED-seva-tc').catch(() => {}); throw e; } finally { await b.ctx.close(); }
});


testAfterPrevious('[people] admin adds someone by email and puts them on a team; they sign in at /welcome, confirm their details and accept the seva role', async () => {
  const a = await page(DESKTOP);
  a.p.on('dialog', (d) => d.accept());
  try {
    await a.p.goto(ADMIN + '/', { waitUntil: 'networkidle' }); await a.p.waitForSelector('#tEmail', { timeout: 15000 });
    await a.p.fill('#tEmail', 'owner@example.com'); await a.p.click('#tBtn');
    await a.p.waitForFunction(() => !document.getElementById('tEmail'), null, { timeout: 15000 }).catch(() => {});
    await a.p.goto(ADMIN + '/#people'); await a.p.waitForSelector('#pAdd', { timeout: 15000 });
    await a.p.click('#pAdd'); await a.p.fill('#apN', 'Neha Welcome'); await a.p.fill('#apE', 'neha.welcome@example.com');
    await a.p.selectOption('#apS', 'satsangi'); await a.p.selectOption('#apC', 'indian'); await a.p.click('#apGo');
    await a.p.waitForFunction(() => /1 added/.test(document.getElementById('apOut')?.textContent || ''), null, { timeout: 15000 });
    await a.p.click('[data-close]');
    await a.p.waitForSelector('#pList .ag-line', { timeout: 15000 });
    assert.match(await a.p.textContent('#pList'), /people[\s\S]*First signed in/, 'newest first, with when they first signed in');
    await shot(a.p, 'admin-people-desktop');
    await a.p.check('#pNever');
    await a.p.waitForFunction(() => /Neha Welcome[\s\S]*Never signed in/.test(document.getElementById('pList')?.textContent || ''), null, { timeout: 15000 });
    // On a team, with a job role, before she ever signs in
    await a.p.goto(ADMIN + '/#sv/langar'); await a.p.waitForSelector('#svMPick input', { timeout: 15000 });
    await a.p.fill('#svMPick input', 'neha'); await a.p.click('#svMPick .sv-pick >> text=Neha Welcome'); await a.p.click('#svMGo');
    await a.p.waitForSelector('select[data-jrole="manual:neha.welcome@example.com"]', { timeout: 15000 });
    await a.p.selectOption('select[data-jrole="manual:neha.welcome@example.com"]', 'Server');
    await a.p.waitForFunction(() => document.querySelector('select[data-jrole="manual:neha.welcome@example.com"]')?.value === 'Server' && /Saved/.test(document.getElementById('toast')?.textContent || ''), null, { timeout: 15000 });
    assert.match(await a.p.textContent('#app'), /Neha Welcome[\s\S]*Never signed in/);
    // The welcome email for iContact is ready in the Invite tab
    await a.p.goto(ADMIN + '/#invite'); await a.p.waitForSelector('#wlHtml', { timeout: 15000 });
    const [dl] = await Promise.all([a.p.waitForEvent('download'), a.p.click('#wlHtml')]);
    assert.equal(dl.suggestedFilename(), 'sosmn-welcome-email.html');
    assert.deepEqual(a.errors, []);
  } catch (e) { await shot(a.p, 'FAILED-people-add').catch(() => {}); throw e; } finally { await a.ctx.close(); }
  const b = await page(PHONE);
  try {
    await b.p.goto(SITE + '/welcome/', { waitUntil: 'networkidle' }); await b.p.waitForSelector('#wSign', { timeout: 15000 });
    await shot(b.p, 'welcome-signed-out-phone');
    await b.p.click('#wSign'); await b.p.waitForSelector('#tEmail', { timeout: 15000 });
    await b.p.fill('#tEmail', 'neha.welcome@example.com'); await b.p.click('#tBtn');
    // First sign-in: her details. v0.31: primary culture is set by the center team only, so it isn't shown here
    await b.p.waitForSelector('#cSave', { timeout: 15000 });
    assert.equal(await b.p.$('#cCult'), null);
    await b.p.click('#cSave'); assert.match(await b.p.textContent('#cErr'), /privacy notice/, 'v0.31: the privacy notice box is required');
    await shot(b.p, 'privacy-agree-phone');
    // v0.51: a phone number shows the text and WhatsApp box, unticked: only she ticks it
    await b.p.fill('#cPhone', '612-555-0111'); assert.equal(await b.p.isVisible('#cSmsRow'), true); assert.equal(await b.p.isChecked('#cSms'), false); await shot(b.p, 'contact-consent-phone');
    await b.p.check('#cPriv'); await b.p.click('#cSave');
    await b.p.waitForFunction(() => /Welcome, [\s\S]*Satsangi[\s\S]*Langar[\s\S]*Please review and accept/.test(document.getElementById('wBody')?.textContent || ''), null, { timeout: 15000 });
    await shot(b.p, 'welcome-signed-in-phone');
    await b.p.click('#wBody a[href="/seva/"]');
    await b.p.waitForSelector('[data-accept="langar"]', { timeout: 15000 });
    assert.match(await b.p.textContent('.sv-accept'), /Server[\s\S]*Food safety training/, 'what she accepts: job role and trainings');
    await shot(b.p, 'seva-accept-phone');
    await b.p.click('[data-accept="langar"]');
    await b.p.waitForFunction(() => !document.querySelector('[data-accept]') && /Langar/.test(document.getElementById('svBody')?.textContent || ''), null, { timeout: 15000 });
    assert.deepEqual(b.errors, []);
  } catch (e) { await shot(b.p, 'FAILED-welcome').catch(() => {}); throw e; } finally { await b.ctx.close(); }
});

test('[public] public calendar and program page: thin header, no sign-in or counts; RSVP with an email', async () => {
  const b = await page(PHONE);
  try {
    await b.p.goto(SITE + '/public/calendar/', { waitUntil: 'networkidle' });
    await b.p.waitForSelector('a.pub-ev', { timeout: 15000 });
    assert.equal(await b.p.$('#signInBtn'), null, 'no sign-in'); assert.equal(await b.p.$('nav'), null, 'no menu');
    assert.equal(await b.p.$('#taBar, .ta-bar'), null, 'no Test as bar');
    assert.equal(await b.p.$('meta[name="robots"]'), null, 'v0.35: search engines may list the public pages');
    assert.doesNotMatch(await b.p.textContent('#pubBody'), /going|checked in/i, 'no counts');
    await shot(b.p, 'public-calendar-phone');
    await b.p.click('a.pub-ev >> nth=0');
    await b.p.waitForSelector('#pRsvp', { timeout: 15000 });
    assert.match(b.p.url(), /\/public\/event\/\?id=/);
    assert.equal(await b.p.$('.fav-row, [data-fav]'), null, 'no favourites');
    assert.ok(await b.p.$('a[href="/public/calendar/"]'), 'back to the public list only');
    await b.p.click('[data-st="going"]');
    await b.p.waitForFunction(() => /Please enter your name/.test(document.getElementById('pErr')?.textContent || ''), null, { timeout: 15000 });
    await b.p.fill('#pName', 'Riya Public'); await b.p.fill('#pEmail', 'riya.public@example.com'); await b.p.fill('#pZip', '55421');
    await b.p.click('[data-st="going"]'); assert.match(await b.p.textContent('#pErr'), /privacy notice/, 'v0.31: tick the privacy notice first');
    await b.p.check('#pPriv'); await b.p.click('[data-st="going"]');
    await b.p.waitForSelector('#pSaved:not([hidden])', { timeout: 15000 });
    await b.p.click('[data-g="1"]');
    await b.p.waitForFunction(() => document.getElementById('pGuests')?.textContent === '1', null, { timeout: 15000 });
    await shot(b.p, 'public-event-phone');
    assert.deepEqual(b.errors, []);
  } catch (e) { await shot(b.p, 'FAILED-public').catch(() => {}); throw e; } finally { await b.ctx.close(); }
});

test('[checkin] an admin checks in walk-ins (no RSVP) days after the event: found by search, or added by email', async () => {
  const a = await page(DESKTOP);
  try {
    await a.p.goto(ADMIN + '/', { waitUntil: 'networkidle' }); await a.p.waitForSelector('#tEmail', { timeout: 15000 });
    await a.p.fill('#tEmail', 'owner@example.com'); await a.p.click('#tBtn');
    await a.p.waitForSelector('#admNav a', { timeout: 15000 });
    await a.p.goto(ADMIN + '/#event/seed-18');   // a satsang 24 days ago
    await a.p.waitForSelector('[data-sub="checkin"]', { timeout: 15000 }); await a.p.click('[data-sub="checkin"]');
    await a.p.waitForSelector('#ckWalk', { timeout: 15000 });
    await a.p.click('#ckWalk summary'); await a.p.fill('#wkFind', 'mark');
    await a.p.click('#wkFound [data-wk]');
    await a.p.waitForFunction(() => /Mark Test[\s\S]*checked in later/.test(document.getElementById('subBody')?.textContent || ''), null, { timeout: 15000 });
    await a.p.click('[data-sub="checkin"]'); await a.p.waitForSelector('#ckWalk', { timeout: 15000 });
    await a.p.click('#ckWalk summary'); await a.p.fill('#wkName', 'Gail Walkin'); await a.p.fill('#wkEmail', 'gail.walkin@example.com'); await a.p.click('#wkNew button[type="submit"]');
    await a.p.waitForFunction(() => /Gail Walkin[\s\S]*checked in later/.test(document.getElementById('subBody')?.textContent || ''), null, { timeout: 15000 });
    await shot(a.p, 'admin-checkin-walkins-desktop');
    assert.deepEqual(a.errors, []);
  } catch (e) { await shot(a.p, 'FAILED-checkin-walkins').catch(() => {}); throw e; } finally { await a.ctx.close(); }
});

test('[session] admin: "You’ll be signed out in 10 min" with Stay signed in; activity keeps the session open', async () => {
  const a = await page(DESKTOP);
  try {
    await a.p.goto(ADMIN + '/', { waitUntil: 'networkidle' }); await a.p.waitForSelector('#tEmail', { timeout: 15000 });
    await a.p.fill('#tEmail', 'owner@example.com'); await a.p.click('#tBtn');
    await a.p.waitForSelector('#admNav a', { timeout: 15000 });
    // Pretend the session has 5 minutes left
    await a.p.evaluate(() => { const k = 'meditation-copilot:events-session', s = JSON.parse(localStorage.getItem(k)); s.exp = Date.now() + 5 * 60000; s.renewedAt = Date.now(); localStorage.setItem(k, JSON.stringify(s)); });
    await a.p.reload({ waitUntil: 'networkidle' }); await a.p.waitForSelector('#admNav a', { timeout: 15000 });
    await a.p.evaluate(() => window.SOS.checkSessionWarning());
    await a.p.waitForSelector('.session-warn button', { timeout: 5000 });
    assert.match(await a.p.textContent('.session-warn'), /signed out in [45] min/);
    await shot(a.p, 'admin-session-warning-desktop');
    await a.p.click('.session-warn button');
    await a.p.waitForFunction(() => !document.querySelector('.session-warn'), null, { timeout: 10000 });
    const left = await a.p.evaluate(() => JSON.parse(localStorage.getItem('meditation-copilot:events-session')).exp - Date.now());
    assert.ok(left > 3.5 * 3600000, 'renewed for 4 hours');
    assert.deepEqual(a.errors, []);
  } catch (e) { await shot(a.p, 'FAILED-session').catch(() => {}); throw e; } finally { await a.ctx.close(); }
});

test('[auction] admin sets up and opens an auction; a Satsangi must tick the guidelines before the first bid, then bids on a phone', async () => {
  const a = await page(DESKTOP);
  a.p.on('dialog', (d) => d.accept());
  try {
    await a.p.goto(ADMIN + '/#auction', { waitUntil: 'networkidle' }); await a.p.waitForSelector('#tEmail', { timeout: 15000 });
    await a.p.fill('#tEmail', 'owner@example.com'); await a.p.click('#tBtn');
    await a.p.waitForSelector('#auNew', { timeout: 15000 }); await a.p.click('#auNew');
    await a.p.fill('#auT', 'Made-up e2e auction'); await a.p.fill('#auN', 'Pick up after Sunday satsang (made up).');
    const local = (ms) => new Date(ms - new Date(ms).getTimezoneOffset() * 60000).toISOString().slice(0, 16);   // any time in the past is fine for the start
    await a.p.fill('#auS', local(Date.now() - 2 * 86400000));
    await a.p.click('#auF button[type="submit"]'); await a.p.waitForSelector('#auAdd', { timeout: 15000 });
    await a.p.click('#auAdd'); await a.p.fill('#itN', 'Made-up painting'); await a.p.fill('#itD', 'Watercolour, framed.'); await a.p.fill('#itP', '25');
    await a.p.click('#itF button[type="submit"]'); await a.p.waitForFunction(() => /A-01[\s\S]*Made-up painting/.test(document.getElementById('app')?.textContent || ''), null, { timeout: 15000 });
    await a.p.click('#auOpen'); await a.p.waitForSelector('#auClose', { timeout: 15000 });
    assert.match(await a.p.textContent('#app'), /Open/);
    assert.match(await a.p.textContent('#app'), /Pick up after Sunday satsang/, 'notes are part of the guidelines');
    await shot(a.p, 'admin-auction-desktop');
    assert.deepEqual(a.errors, []);
  } catch (e) { await shot(a.p, 'FAILED-admin-auction').catch(() => {}); throw e; } finally { await a.ctx.close(); }
  const b = await page(PHONE);
  try {
    await b.p.goto(SITE + '/auction/', { waitUntil: 'networkidle' }); await b.p.click('#auSign'); await b.p.waitForSelector('#tEmail', { timeout: 15000 });
    await b.p.fill('#tEmail', 'asha@example.com'); await b.p.click('#tBtn');
    await b.p.waitForSelector('.au-card', { timeout: 15000 });
    await b.p.click('.au-card >> text=Made-up painting'); await b.p.waitForSelector('#auBid', { timeout: 15000 });
    await b.p.click('#auBid button[type="submit"]');
    // The guidelines come first; "Agree" stays off until the box is ticked
    await b.p.waitForSelector('#auAgree', { timeout: 15000 });
    assert.match(await b.p.textContent('#sheetBody'), /A bid is a promise to pay[\s\S]*Pick up after Sunday satsang/);
    assert.equal(await b.p.isDisabled('#auOk'), true);
    await shot(b.p, 'auction-guidelines-phone');
    await b.p.check('#auAgree'); await b.p.click('#auOk');
    await b.p.waitForSelector('#auYes', { timeout: 15000 }); await b.p.click('#auYes');
    await b.p.waitForFunction(() => /You’re the highest bidder/.test(document.getElementById('auBody')?.textContent || ''), null, { timeout: 15000 });
    await b.p.goto(SITE + '/auction/#mine'); await b.p.waitForFunction(() => /Your bid \$25/.test(document.getElementById('auBody')?.textContent || ''), null, { timeout: 15000 });
    await shot(b.p, 'auction-my-bids-phone');
    assert.deepEqual(b.errors, []);
  } catch (e) { await shot(b.p, 'FAILED-auction-bidder').catch(() => {}); throw e; } finally { await b.ctx.close(); }
});

test('[copilot] v0.32: recent events show "✓ Checked in" for a check-in made by an admin, even when the app opens with an expired events session', async () => {
  const api = (method, p, tok, body) => fetch(srv.base + p, { method, headers: { 'Content-Type': 'application/json', Origin: ADMIN, ...(tok ? { Authorization: 'Bearer ' + tok } : {}) }, body: body && JSON.stringify(body) }).then((r) => r.json());
  const owner = (await api('POST', '/api/session', null, { provider: 'dev', email: 'owner@example.com', name: 'Arvind Owner' })).token;
  const t = Date.now(), ev = (await api('POST', '/api/admin/events', owner, { title: 'Satsang just finished (test)', format: 'in_person', access: 'public', kind: 'satsang', startsAt: t - 2 * 3600000, endsAt: t - 600000, timezone: 'America/Chicago' })).event;
  assert.equal((await api('POST', `/api/admin/events/${ev.id}/checkin?user=${encodeURIComponent('dev:kim@example.com')}`, owner, {})).ok, true);
  const { p, ctx, errors } = await page(PHONE);
  try {
    await signInCopilot(p, 'kim@example.com');
    await p.waitForFunction(() => !!localStorage.getItem('meditation-copilot:events-session'), null, { timeout: 15000 });
    // What used to go wrong: the events session had run out, so the first list was fetched signed out (no check-in marks) and kept
    await p.goto(SITE + '/privacy/');   // leave the app, so it can't save its session over ours
    await p.evaluate(() => {
      const s = JSON.parse(localStorage.getItem('meditation-copilot:events-session') || 'null'); if (s) { s.exp = Date.now() - 1000; localStorage.setItem('meditation-copilot:events-session', JSON.stringify(s)); }
      localStorage.removeItem('meditation-copilot:home-events');
    });
    // …and getting a new one takes a moment (Google sign-in on a phone)
    await p.route('**/api/session', async (r) => { await new Promise((ok) => setTimeout(ok, 2500)); await r.continue(); });
    await p.goto(SITE + '/copilot/#home');
    await p.waitForFunction((title) => [...document.querySelectorAll('#homeEvents .evc.past')].some((r) => r.textContent.includes(title) && /Checked in/.test(r.textContent)), ev.title, { timeout: 20000 });
    assert.deepEqual(errors, []);
  } catch (e) { await shot(p, 'FAILED-copilot-recent-checkin').catch(() => {}); throw e; } finally { await ctx.close(); }
});

test('[smile] v0.32: a parent sets up the family and registers a child at sosmn.org/smile; the SMiLE Coordinator approves in admin', async () => {
  const api = (method, p, tok, body) => fetch(srv.base + p, { method, headers: { 'Content-Type': 'application/json', Origin: ADMIN, ...(tok ? { Authorization: 'Bearer ' + tok } : {}) }, body: body && JSON.stringify(body) }).then((r) => r.json());
  const coordTok = (await api('POST', '/api/test/as', null, { role: 'smile' })).token;
  await api('PATCH', '/api/smile/admin/docs/smile-guidelines', coordTok, { body: 'Made-up approved guidelines.\n\nA parent or guardian stays at the center.', status: 'published' });
  const y = new Date().getFullYear();
  await api('PUT', '/api/smile/admin/registration', coordTok, { open: false });
  const { p, ctx, errors } = await page(PHONE);
  try {
    await p.goto(SITE + '/smile/', { waitUntil: 'networkidle' });
    assert.equal(await p.$('a[href="/smile/"]'), null, 'not linked from the menu');
    await p.click('#smSign'); await p.waitForSelector('#tEmail', { timeout: 15000 }); await p.fill('#tEmail', 'ravi@example.com'); await p.click('#tBtn');
    if (await p.waitForSelector('#cPriv', { timeout: 4000 }).catch(() => null)) { await p.check('#cPriv'); await p.click('#cSave'); }
    // v0.51: closed: nothing to fill in; once the coordinator opens it, the form is there
    await p.waitForSelector('#smClosed', { timeout: 15000 }); assert.equal(await p.$('#fmSave'), null); await shot(p, 'smile-closed-phone');
    assert.equal((await api('PUT', '/api/smile/admin/registration', coordTok, { open: true })).open, true);
    await p.reload({ waitUntil: 'networkidle' });
    await p.waitForSelector('#fmSave', { timeout: 15000 });
    await p.fill('#fmRel', 'Father'); await p.fill('#fmEN', 'Aunt Leela'); await p.fill('#fmER', 'Aunt'); await p.fill('#fmEP', '612-555-0199'); await p.click('#fmSave');
    await p.waitForSelector('#smAdd', { timeout: 15000 }); await p.click('#smAdd');
    await p.fill('#chF', 'Anaya'); await p.fill('#chL', 'Test'); await p.fill('#chB', `${y - 10}-03`); await p.fill('#chA', 'Cashews'); await p.click('#chOk');
    await p.waitForFunction(() => /Anaya Test/.test(document.getElementById('smBody').textContent), null, { timeout: 15000 });
    assert.match(await p.textContent('#smBody'), /Seniors \(9–12\)/);
    await p.click('a[href="#guidelines"]'); await p.waitForSelector('#gAgree'); assert.equal(await p.isDisabled('#gOk'), true);
    await p.check('#gAgree'); await p.click('#gOk'); await p.waitForSelector('#smAdd', { timeout: 15000 });
    for (const id of ['smile-orientation', 'smile-training']) { await p.goto(SITE + '/smile/#training/' + id); await p.waitForSelector('#tDone'); await p.click('#tDone'); await p.waitForSelector('#smAdd', { timeout: 15000 }); }
    await p.waitForSelector('#smReg'); await p.click('#smReg');
    await p.waitForFunction(() => /Waiting for approval/.test(document.getElementById('smBody').textContent), null, { timeout: 15000 });
    await shot(p, 'smile-parent-phone');
    assert.deepEqual(errors, []);
  } catch (e) { await shot(p, 'FAILED-smile-parent').catch(() => {}); throw e; } finally { await ctx.close(); }
  const a = await page(DESKTOP);
  a.p.on('dialog', (d) => d.accept(''));
  try {
    await a.p.goto(ADMIN + '/smile/', { waitUntil: 'networkidle' }); await a.p.waitForSelector('#tEmail', { timeout: 15000 });
    await a.p.fill('#tEmail', 'owner@example.com'); await a.p.click('#tBtn');
    await a.p.waitForSelector('[data-dec="approved"]', { timeout: 15000 });
    assert.match(await a.p.textContent('#app'), /Anaya Test[\s\S]*Allergies \/ care needs/);
    assert.ok(!(await a.p.textContent('#app')).includes('Cashews'), 'allergy details only on the child’s page');
    await a.p.click('[data-dec="approved"]'); await a.p.waitForFunction(() => /Approved/.test(document.getElementById('app').textContent) && !document.querySelector('[data-dec]'), null, { timeout: 15000 });
    await a.p.waitForSelector('#smRegBtn'); assert.match(await a.p.textContent('#smRegOpen'), /Registration is open/); await a.p.click('#smRegBtn');
    await a.p.waitForFunction(() => /Registration is closed/.test(document.getElementById('smRegOpen').textContent), null, { timeout: 15000 }); await shot(a.p, 'smile-admin-closed-desktop');
    await a.p.click('text=Anaya Test'); await a.p.waitForFunction(() => /Cashews/.test(document.getElementById('app').textContent), null, { timeout: 15000 });
    await shot(a.p, 'smile-admin-child-desktop');
    assert.deepEqual(a.errors, []);
  } catch (e) { await shot(a.p, 'FAILED-smile-admin').catch(() => {}); throw e; } finally { await a.ctx.close(); }
});

test('[smile] v0.33: a teacher checks a child in (with a parent) and out to a named guardian on a phone; the coordinator sees attendance', async () => {
  const api = (method, p, tok, body) => fetch(srv.base + p, { method, headers: { 'Content-Type': 'application/json', Origin: ADMIN, ...(tok ? { Authorization: 'Bearer ' + tok } : {}) }, body: body && JSON.stringify(body) }).then((r) => r.json());
  const login = async (email, name) => (await api('POST', '/api/session', null, { provider: 'dev', email, name })).token;
  const coord = (await api('POST', '/api/test/as', null, { role: 'smile' })).token, owner = await login('owner@example.com', 'Arvind Owner'), mom = await login('kavya@example.com', 'Kavya Test');
  const y = new Date().getFullYear(), t = Date.now(), H = 3600000;
  await api('PATCH', '/api/smile/admin/docs/smile-guidelines', coord, { body: 'Made-up approved guidelines.', status: 'published' });
  await api('PUT', '/api/smile/admin/registration', coord, { open: true });
  await api('POST', '/api/smile/family', mom, { relation: 'Mother', emergency: { name: 'Uncle Dev', relation: 'Uncle', phone: '612-555-0177' } });
  const kid = (await api('POST', '/api/smile/children', mom, { firstName: 'Ishan', lastName: 'Test', birthYm: `${y - 6}-02`, allergies: 'Sesame' })).childId;
  const me = await api('GET', '/api/smile/me', mom); await api('POST', '/api/smile/consents', mom, { kind: 'guidelines', agree: true, version: me.guidelines.version });
  for (const m of me.modules) await api('POST', '/api/smile/consents', mom, { kind: m.kind, ref: m.id });
  assert.equal((await api('POST', '/api/smile/register', mom, { childIds: [kid] })).ok, true);
  const reg = (await api('GET', '/api/smile/admin/overview', coord)).children.find((x) => x.id === kid).registration;
  await api('PATCH', `/api/smile/admin/registrations/${reg.id}`, coord, { status: 'approved' });
  const ev = (await api('POST', '/api/admin/events', owner, { title: 'Sunday SMiLE (e2e)', format: 'in_person', kind: 'satsang', access: 'public', startsAt: t - H / 2, endsAt: t + H, timezone: 'America/Chicago' })).event;
  await api('PATCH', `/api/smile/admin/events/${ev.id}`, coord, { childrenProgram: true, groups: ['juniors'] });
  await api('PUT', `/api/smile/events/${ev.id}/children`, mom, { childIds: [kid] });
  assert.equal((await api('POST', '/api/smile/admin/team', coord, { email: 'teach@example.com', groups: ['juniors'] })).ok, true);
  const { p, ctx, errors } = await page(PHONE);
  try {
    await p.goto(SITE + '/smile/', { waitUntil: 'networkidle' });
    await p.click('#smSign'); await p.waitForSelector('#tEmail', { timeout: 15000 }); await p.fill('#tEmail', 'teach@example.com'); await p.click('#tBtn');
    if (await p.waitForSelector('#cPriv', { timeout: 4000 }).catch(() => null)) { await p.check('#cPriv'); await p.click('#cSave'); }
    await p.waitForSelector('a[href="#team"]', { timeout: 15000 }); await p.click('a[href="#team"]');
    await p.click(`a[href="#team/${ev.id}"]`); await p.waitForSelector(`[data-in="${kid}"]`, { timeout: 15000 });
    assert.match(await p.textContent('#smBody'), /Ishan Test[\s\S]*Allergy or care note[\s\S]*No guardian checked in yet/);
    await p.click(`[data-info="${kid}"]`); await p.waitForFunction(() => /Sesame/.test(document.getElementById('sheetBody').textContent), null, { timeout: 15000 }); await p.click('#sheetBody [data-close]');
    await p.click(`[data-in="${kid}"]`); await p.waitForSelector('#ciG'); await p.selectOption('#ciG', 'kavya@example.com'); await p.click('#ciOk');
    await p.waitForSelector(`[data-out="${kid}"]`, { timeout: 15000 });
    assert.match(await p.textContent('#smBody'), /On site: Kavya Test/);
    await shot(p, 'smile-team-phone');
    await p.click(`[data-out="${kid}"]`); await p.waitForSelector('#sheetBody [data-g="kavya@example.com"]'); await p.click('#sheetBody [data-g="kavya@example.com"]');
    await p.waitForFunction(() => /Picked up .* by Kavya Test/.test(document.getElementById('smBody').textContent), null, { timeout: 15000 });
    assert.deepEqual(errors, []);
  } catch (e) { await shot(p, 'FAILED-smile-team').catch(() => {}); throw e; } finally { await ctx.close(); }
  const a = await page(DESKTOP);
  try {
    await a.p.goto(ADMIN + '/#smile/attendance', { waitUntil: 'networkidle' }); await a.p.waitForSelector('#tEmail', { timeout: 15000 });
    await a.p.fill('#tEmail', 'owner@example.com'); await a.p.click('#tBtn');
    await a.p.waitForFunction(() => /Ishan Test/.test(document.getElementById('app').textContent) && /70%/.test(document.getElementById('app').textContent), null, { timeout: 15000 });
    await a.p.goto(ADMIN + '/#smile/team', { waitUntil: 'networkidle' }); await a.p.waitForFunction(() => /teach@example.com/.test(document.getElementById('app').textContent), null, { timeout: 15000 });
    await shot(a.p, 'smile-admin-team-desktop');
    assert.deepEqual(a.errors, []);
  } catch (e) { await shot(a.p, 'FAILED-smile-admin-attendance').catch(() => {}); throw e; } finally { await a.ctx.close(); }
});

test('[smile] v0.34: the coordinator writes a milestone and sets a level; a teacher ticks it on a phone; the parent sees a progress bar', async () => {
  const api = (method, p, tok, body) => fetch(srv.base + p, { method, headers: { 'Content-Type': 'application/json', Origin: ADMIN, ...(tok ? { Authorization: 'Bearer ' + tok } : {}) }, body: body && JSON.stringify(body) }).then((r) => r.json());
  const login = async (email, name) => (await api('POST', '/api/session', null, { provider: 'dev', email, name })).token;
  const coord = (await api('POST', '/api/test/as', null, { role: 'smile' })).token, mom = await login('rita@example.com', 'Rita Test');
  await api('PATCH', '/api/smile/admin/docs/smile-guidelines', coord, { body: 'Made-up approved guidelines.', status: 'published' });
  await api('PUT', '/api/smile/admin/registration', coord, { open: true });
  const y = new Date().getFullYear(), t = Date.now(), H = 3600000;
  await api('POST', '/api/smile/family', mom, { relation: 'Mother', emergency: { name: 'Uncle Om', relation: 'Uncle', phone: '612-555-0188' } });
  const kid = (await api('POST', '/api/smile/children', mom, { firstName: 'Anya', lastName: 'Light', birthYm: `${y - 5}-01` })).childId;
  await api('POST', '/api/smile/admin/team', coord, { email: 'light.teacher@example.com', groups: ['juniors'] });
  const ev = (await api('POST', '/api/admin/events', await login('owner@example.com', 'Arvind Owner'), { title: 'SMiLE Light (e2e)', format: 'in_person', kind: 'satsang', access: 'public', startsAt: t - H / 2, endsAt: t + H, timezone: 'America/Chicago' })).event;
  await api('PATCH', `/api/smile/admin/events/${ev.id}`, coord, { childrenProgram: true, groups: ['juniors'] });
  await api('PUT', `/api/smile/events/${ev.id}/children`, mom, { childIds: [kid] }).catch(() => {});
  // The coordinator (desktop): a Spark milestone, then Anya's starting level
  const a = await page(DESKTOP);
  try {
    await a.p.goto(ADMIN + '/#smile/path/milestones', { waitUntil: 'networkidle' }); await a.p.waitForSelector('#tEmail', { timeout: 15000 });
    await a.p.fill('#tEmail', 'owner@example.com'); await a.p.click('#tBtn');
    await a.p.waitForSelector('.sm-lvl', { timeout: 15000 }); await a.p.click('.sm-lvl summary');
    await a.p.fill('[data-mnew="1|spirit"]', 'Sits still for one minute of meditation (made up)'); await a.p.click('[data-madd="1|spirit"]');
    await a.p.waitForFunction(() => document.querySelector('[data-mtext]'), null, { timeout: 15000 });
    await a.p.goto(ADMIN + '/#smile/path', { waitUntil: 'networkidle' }); await a.p.waitForSelector(`[data-lvl="${kid}"]`, { timeout: 15000 });
    await a.p.selectOption(`[data-lvl="${kid}"]`, '1');
    await a.p.waitForFunction(() => /0 \/ 0|1 \/ 1|0 \/ 1/.test(document.getElementById('app').textContent), null, { timeout: 15000 });
    await shot(a.p, 'smile-lightpath-desktop');
    assert.deepEqual(a.errors, []);
  } catch (e) { await shot(a.p, 'FAILED-smile-lightpath-admin').catch(() => {}); throw e; } finally { await a.ctx.close(); }
  // Not approved: check her in at the door, then tick the milestone (phone)
  const { p, ctx, errors } = await page(PHONE);
  try {
    await p.goto(SITE + '/smile/', { waitUntil: 'networkidle' });
    await p.click('#smSign'); await p.waitForSelector('#tEmail', { timeout: 15000 }); await p.fill('#tEmail', 'light.teacher@example.com'); await p.click('#tBtn');
    if (await p.waitForSelector('#cPriv', { timeout: 4000 }).catch(() => null)) { await p.check('#cPriv'); await p.click('#cSave'); }
    await p.waitForSelector('a[href="#team"]', { timeout: 15000 }); await p.goto(SITE + '/smile/#team/' + ev.id);
    // The screen may redraw once more after sign-in (slower computers), clearing the search: search again if so
    for (let i = 0; i < 3; i++) {
      await p.waitForSelector('#tmQ', { timeout: 15000 }); await p.fill('#tmQ', 'Anya'); await p.click('#tmFind');
      if (await p.waitForSelector(`[data-add="${kid}"]`, { timeout: 6000 }).then(() => true, () => false)) break;
    }
    await p.click(`[data-add="${kid}"]`);
    await p.waitForSelector(`[data-path="${kid}"]`, { timeout: 15000 }); await p.click(`[data-path="${kid}"]`);
    await p.waitForSelector('#sheetBody [data-ms]', { timeout: 15000 }); await p.check('#sheetBody [data-ms]');
    await p.waitForFunction(() => /1 of 1/.test(document.getElementById('pmCount').textContent), null, { timeout: 15000 });
    await shot(p, 'smile-lightpath-teacher-phone');
    assert.deepEqual(errors, []);
  } catch (e) { await shot(p, 'FAILED-smile-lightpath-teacher').catch(() => {}); throw e; } finally { await ctx.close(); }
  const me = await api('GET', '/api/smile/me', mom); assert.equal(me.children[0].lightPath.pct, 100); assert.equal(me.children[0].lightPath.name, 'Spark');
  const par = await page(PHONE);
  try {
    await par.p.goto(SITE + '/smile/', { waitUntil: 'networkidle' });
    await par.p.click('#smSign'); await par.p.waitForSelector('#tEmail', { timeout: 15000 }); await par.p.fill('#tEmail', 'rita@example.com'); await par.p.click('#tBtn');
    if (await par.p.waitForSelector('#cPriv', { timeout: 4000 }).catch(() => null)) { await par.p.check('#cPriv'); await par.p.click('#cSave'); }
    await par.p.waitForSelector('.sm-bar', { timeout: 15000 });
    assert.match(await par.p.textContent('.sm-light'), /Spark · on the way to Ember/);
    assert.equal(await par.p.$('[data-ms]'), null, 'parents don’t see the milestones');
    await par.p.evaluate(() => document.querySelector('.sm-light').scrollIntoView({ block: 'center' })); await shot(par.p, 'smile-lightpath-parent-phone');
    assert.deepEqual(par.errors, []);
  } catch (e) { await shot(par.p, 'FAILED-smile-lightpath-parent').catch(() => {}); throw e; } finally { await par.ctx.close(); }
});

// A plain PNG (w × h, one colour with a darker band at the top and bottom), base64url: a stand-in for an event flyer
function pngB64(w, h) {
  const crc = (b) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const rows = []; for (let y = 0; y < h; y++) { const band = y < h * 0.12 || y > h * 0.88; rows.push(Buffer.from([0]), Buffer.alloc(w * 3).fill(band ? Buffer.from([30, 60, 110]) : Buffer.from([240, 200, 110]))); }
  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]);
  return png.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
test('[site] v0.35: no Seva tab; sos.org shown as text, not links; the 1-on-1 button; a letter-size flyer is shown whole on Home', async () => {
  const api = (method, p, tok, body) => fetch(srv.base + p, { method, headers: { 'Content-Type': 'application/json', Origin: ADMIN, ...(tok ? { Authorization: 'Bearer ' + tok } : {}) }, body: body && JSON.stringify(body) }).then((r) => r.json());
  const owner = (await api('POST', '/api/session', null, { provider: 'dev', email: 'owner@example.com', name: 'Arvind Owner' })).token;
  const fl = (await api('POST', '/api/admin/flyers', owner, { mime: 'image/png', full: pngB64(510, 660), thumb: pngB64(85, 110) })).flyerId;   // letter size, 8.5 × 11
  const t = Date.now(), ev = (await api('POST', '/api/admin/events', owner, { title: 'Letter flyer (e2e)', format: 'in_person', kind: 'satsang', access: 'public', startsAt: t + 2 * 3600000, endsAt: t + 3 * 3600000, timezone: 'America/Chicago', flyerId: fl })).event;
  await api('POST', `/api/admin/events/${ev.id}/hero`, owner);
  const { p, ctx, errors } = await page(PHONE);
  try {
    await openReady(p, SITE + '/', '.ev-hero .ev-img.has-img img');
    assert.equal(await p.$('.main-nav a[href="/seva/"]'), null, 'no Seva tab');
    assert.equal(await p.$$eval('a[href*="sos.org"]', (a) => a.filter((x) => !/^mailto:/.test(x.getAttribute('href'))).length), 0, 'no links to sos.org');
    assert.match(await p.textContent('footer'), /www\.sos\.org/);
    assert.equal(await p.getAttribute('.one-on-one a', 'href'), 'https://zcal.co/i/gyihENlm');
    assert.match(await p.textContent('.one-on-one'), /Book a 1-on-1 session[\s\S]*Personal calendar for 1-on-1 sessions/);
    await p.waitForFunction(() => { const i = document.querySelector('.ev-hero .ev-img img'); return i && i.complete && i.naturalWidth > 0; }, null, { timeout: 15000 });
    const box = await p.$eval('.ev-hero .ev-img img', (i) => { const r = i.getBoundingClientRect(); return { w: r.width, h: r.height, fit: getComputedStyle(i).objectFit }; });
    assert.equal(box.fit, 'contain'); assert.ok(box.h / box.w > 1.2, 'the portrait flyer is shown whole, not cropped to 16:9: ' + JSON.stringify(box));
    await p.$eval('.ev-hero', (e) => e.scrollIntoView()); await shot(p, 'home-letter-flyer-phone');
    const sv = await p.goto(SITE + '/seva/'); assert.equal(sv.status(), 200, 'the Seva page is still there');
    await p.goto(SITE + '/privacy/'); assert.equal(await p.$('a[href*="www.sos.org/privacy"]'), null); assert.match(await p.textContent('main'), /sos\.org\/privacy-policy/);
    assert.deepEqual(errors, []);
  } catch (e) { await shot(p, 'FAILED-v035-site').catch(() => {}); throw e; } finally { await ctx.close(); }
  // Copilot: the Learn article's "Read more" sos.org pages are text
  const c = await page(PHONE);
  try {
    await signInCopilot(c.p, 'sos-links@example.com');
    await c.p.goto(SITE + '/copilot/#learn?a=learn-to-meditate'); await c.p.waitForSelector('#learnArticle h1');
    await c.p.waitForTimeout(300);
    assert.equal(await c.p.$$eval('#learnArticle a[href*="sos.org"]', (a) => a.length), 0);
    assert.match(await c.p.textContent('#learnArticle'), /Learn Meditation on sos\.org/);
    assert.deepEqual(c.errors, []);
  } catch (e) { await shot(c.p, 'FAILED-v035-copilot').catch(() => {}); throw e; } finally { await c.ctx.close(); }
});

test('[site] v0.35: the 3-second page goes to sos.org; someone signed in stays; Copilot shows the release; the public page offers signed-in people the full page', async () => {
  const { doorPage } = await import('../../deploy/site/index.js');
  const html = await doorPage(false).text();
  // Not signed in: after 3 seconds the page heads to sos.org (blocked here: the tests stay offline)
  const a = await page(PHONE);
  try {
    await a.p.route(SITE + '/__door/', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: html }));
    const out = a.p.waitForRequest((r) => /sos\.org\/location\/Minneapolis/.test(r.url()), { timeout: 8000 });
    await a.p.goto(SITE + '/__door/'); assert.match(await a.p.textContent('main'), /Go to demo\.sosmn\.org/);
    await out;
  } finally { await a.ctx.close(); }
  // Signed in on this site: the page gives a pass and reloads (here the reload is served by the local site, so we land on its Home)
  const b = await page(PHONE, { 'meditation-copilot:events-session': { token: 'x', exp: Date.now() + 3600000, user: { name: 'T' } } });
  try {
    let n = 0; await b.p.route(SITE + '/__door/', (r) => { n++; return n === 1 ? r.fulfill({ status: 200, contentType: 'text/html', body: html }) : r.fulfill({ status: 200, contentType: 'text/html', body: '<p id="home">Home</p>' }); });
    await b.p.goto(SITE + '/__door/'); await b.p.waitForSelector('#home', { timeout: 8000 });
    assert.ok((await b.ctx.cookies(SITE)).some((c) => c.name === 'sosmn_stay' && c.value === '1'), 'the pass is set');
  } finally { await b.ctx.close(); }
  // Copilot: the release at the bottom
  const c = await page(PHONE);
  try {
    await signInCopilot(c.p, 'version@example.com');
    assert.match(await c.p.textContent('#cpVersion'), /Meditation Copilot v0\.\d+.*What’s new/);
    assert.deepEqual(c.errors, []);
  } finally { await c.ctx.close(); }
  // The public calendar, for someone signed in on sosmn.org: a link to the full calendar
  const d = await page(PHONE);
  try {
    await d.p.goto(SITE + '/calendar/', { waitUntil: 'networkidle' });
    await d.p.evaluate(() => window.SOS.signInTest('pub-full@example.com', 'Pub Full'));
    await d.p.goto(SITE + '/public/calendar/'); await d.p.waitForSelector('.pub-full a', { timeout: 15000 });
    assert.equal(await d.p.getAttribute('.pub-full a', 'href'), '/calendar/');
    assert.deepEqual(d.errors, []);
  } catch (e) { await shot(d.p, 'FAILED-v035-public').catch(() => {}); throw e; } finally { await d.ctx.close(); }
});

test('[admin] v0.33: a person opened from People goes back to People (not Journey)', async () => {
  const { p, ctx, errors } = await page(DESKTOP);
  try {
    await p.goto(ADMIN + '/#people', { waitUntil: 'networkidle' }); await p.waitForSelector('#tEmail', { timeout: 15000 });
    await p.fill('#tEmail', 'owner@example.com'); await p.click('#tBtn');
    await p.waitForSelector('#app a[href^="#person/"]', { timeout: 15000 }); await p.click('#app a[href^="#person/"]');
    await p.waitForSelector('.crumbs a', { timeout: 15000 });
    assert.equal((await p.textContent('.crumbs')).trim(), '‹ People');
    await p.goto(ADMIN + '/#journey'); await p.waitForSelector('#app a[href^="#person/"]', { timeout: 15000 }); await p.click('#app a[href^="#person/"]');
    await p.waitForFunction(() => /Journey/.test(document.querySelector('.crumbs')?.textContent || ''), null, { timeout: 15000 });
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test('[site] v0.37: phone menu button, calendar fits a phone, the whole flyer at medium size, sign-in pages say what they are for', async () => {
  const api = (method, p, tok, body) => fetch(srv.base + p, { method, headers: { 'Content-Type': 'application/json', Origin: ADMIN, ...(tok ? { Authorization: 'Bearer ' + tok } : {}) }, body: body && JSON.stringify(body) }).then((r) => r.json());
  const owner = (await api('POST', '/api/session', null, { provider: 'dev', email: 'owner@example.com', name: 'Arvind Owner' })).token;
  const fl = (await api('POST', '/api/admin/flyers', owner, { mime: 'image/png', full: pngB64(510, 660), thumb: pngB64(85, 110) })).flyerId;
  const t = Date.now(), ev = (await api('POST', '/api/admin/events', owner, { title: 'Flyer sizes (e2e)', format: 'in_person', kind: 'satsang', access: 'public', startsAt: t + 26 * 3600000, endsAt: t + 27 * 3600000, timezone: 'America/Chicago', flyerId: fl })).event;
  const { p, ctx, errors } = await page({ ...PHONE, viewport: { width: 375, height: 812 } });
  try {
    await openReady(p, SITE + '/', '#upcoming .evc-link');
    assert.equal(await p.isVisible('.main-nav'), false, 'no sideways menu strip on a phone');
    await p.click('#menuBtn'); await p.waitForSelector('.main-nav a[href="/about/"]', { state: 'visible' });
    assert.equal(await p.getAttribute('#menuBtn', 'aria-expanded'), 'true'); await shot(p, 'v037-menu-phone');
    await p.keyboard.press('Escape'); assert.equal(await p.isVisible('.main-nav'), false);
    for (const u of ['/calendar/', '/calendar/?view=month']) {
      await openReady(p, SITE + u, '.cal-tools');
      if (u.includes('month')) { await p.click('[data-cv="month"]'); await p.waitForSelector('.cal-grid'); }
      const w = await p.evaluate(() => document.documentElement.scrollWidth);
      assert.ok(w <= 375, u + ' fits a 375 px phone (page is ' + w + ' px wide)');
    }
    const sat = await p.$eval('.cal-dow span:last-child', (s) => s.getBoundingClientRect().right); assert.ok(sat <= 375, 'Saturday is on screen');
    await shot(p, 'v037-calendar-month-phone');
    await openReady(p, SITE + '/event/?id=' + ev.id, '.ev-page');
    assert.match(await p.getAttribute('.ev-flyer img', 'src'), /size=medium/); assert.doesNotMatch(await p.getAttribute('.ev-flyer', 'href'), /size=/, 'tapping opens the full flyer');
    assert.equal(await p.$eval('.ev-flyer img', (i) => getComputedStyle(i).objectFit), 'contain');
    for (const [u, re] of [['/seva/', /volunteers who greet visitors/], ['/smile/', /ages 5 to 17/], ['/auction/', /donated items/]]) {
      await p.goto(SITE + u, { waitUntil: 'networkidle' }); await p.waitForSelector('.why-sign'); assert.match(await p.textContent('.why-sign'), re);
    }
    assert.deepEqual(errors, []);
  } catch (e) { await shot(p, 'FAILED-v037-site').catch(() => {}); throw e; } finally { await ctx.close(); }
  // The same pages on a computer keep the menu in the header
  const d = await page(DESKTOP);
  try {
    await openReady(d.p, SITE + '/event/?id=' + ev.id, '.ev-page'); assert.equal(await d.p.isVisible('.main-nav'), true); assert.equal(await d.p.isVisible('#menuBtn'), false);
    await d.p.waitForFunction(() => { const i = document.querySelector('.ev-flyer img'); return i && i.complete && i.naturalWidth > 0; });
    const box = await d.p.$eval('.ev-flyer img', (i) => { const r = i.getBoundingClientRect(); return r.height / r.width; }); assert.ok(box > 1.2, 'desktop shows the whole portrait flyer');
    await shot(d.p, 'v037-event-desktop'); assert.deepEqual(d.errors, []);
  } finally { await d.ctx.close(); }
});

test('[admin] v0.37: Settings → Pictures converts older pictures to WebP in the browser', async () => {
  const api = (method, p, tok, body) => fetch(srv.base + p, { method, headers: { 'Content-Type': 'application/json', Origin: ADMIN, ...(tok ? { Authorization: 'Bearer ' + tok } : {}) }, body: body && JSON.stringify(body) }).then((r) => r.json());
  const owner = (await api('POST', '/api/session', null, { provider: 'dev', email: 'owner@example.com', name: 'Arvind Owner' })).token;
  const old = (await api('POST', '/api/admin/flyers', owner, { mime: 'image/png', full: pngB64(600, 800), thumb: pngB64(120, 160) })).flyerId;
  const { p, ctx, errors } = await page(DESKTOP);
  try {
    await p.goto(ADMIN + '/', { waitUntil: 'networkidle' }); await p.waitForSelector('#tEmail', { timeout: 15000 });
    await p.fill('#tEmail', 'owner@example.com'); await p.click('#tBtn'); await p.waitForTimeout(800);
    await p.goto(ADMIN + '/#settings'); await p.waitForSelector('#picBtn:not([hidden])', { timeout: 15000 });
    await p.click('#picBtn'); await p.waitForFunction(() => /All \d+ pictures are converted/.test(document.getElementById('picStatus')?.textContent || ''), null, { timeout: 60000 });
    const r = await fetch(srv.base + '/api/flyers/' + old + '?size=medium', { headers: { Accept: 'image/webp' } });
    assert.equal(r.headers.get('content-type'), 'image/webp');
    await shot(p, 'v037-admin-pictures'); assert.deepEqual(errors, []);
  } catch (e) { await shot(p, 'FAILED-v037-admin').catch(() => {}); throw e; } finally { await ctx.close(); }
});

test('[copilot] v0.37: Today: counts and date in the header, thinner quote with "I read it" on top, the commitment card; stats on the Timer', async () => {
  const { p, ctx, errors } = await page(PHONE);
  try {
    await signInCopilot(p, 'today37@example.com');
    assert.match(await p.textContent('#topDate'), /\w{3}, \w{3} \d+/, 'the date is in the header');
    await p.waitForFunction(() => /Active \d+ · now \d+/.test(document.getElementById('topLive')?.textContent || ''), null, { timeout: 15000 });
    assert.equal(await p.$('#presence .pr-row'), null, 'no counts card on Today');
    assert.equal(await p.$('#greetSub'), null, 'no streak line under the greeting');
    assert.ok(await p.$('#thought .qd-head [data-quote]'), '"I read it" sits beside "Quote of the day"');
    assert.match(await p.textContent('#commitCard'), /Meditation commitment today\s*0\s*of\s*\d+\s*min[\s\S]*Goals today[\s\S]*Total daily commitment/);
    assert.equal(await p.$('#v-home #hStreak'), null, 'streak is not on Today');
    await shot(p, 'v037-copilot-today-phone');
    await p.click('#cmStart');
    await p.waitForFunction(() => location.hash.startsWith('#timer'));
    await p.waitForSelector('#v-timer #hStreak', { state: 'visible' });
    await p.waitForFunction(() => /Meditating \d+ · now \d+/.test(document.getElementById('topLive')?.textContent || ''), null, { timeout: 15000 });
    await shot(p, 'v037-copilot-timer-phone');
    // log a sitting: the flag moves to In progress
    await p.goto(SITE + '/copilot/#home'); await p.evaluate(() => { MC.sessions.add({ id: 's-e2e', start: Date.now() - 600000, end: Date.now(), minutes: 5, quality: 80 }); MC.emit('data'); });
    await p.waitForFunction(() => /^5\s*of/.test(document.getElementById('cmScore')?.textContent || ''));
    await p.goto(SITE + '/copilot/#timer'); await p.waitForSelector('#lastCard:not([hidden]) #lastSession b'); assert.equal(await p.$('#v-home #lastCard'), null, 'v0.38: the last sitting is on the Timer');
    assert.match(await p.textContent('.brand-sub'), /Prototype\s*\w{3}, \w{3} \d+\s*Meditating \d+ · now \d+/, 'v0.38: Prototype, then the date, on one line');
    assert.deepEqual(errors, []);
  } catch (e) { await shot(p, 'FAILED-v037-copilot').catch(() => {}); throw e; } finally { await ctx.close(); }
});

test('[checkin] v0.38: on sosmn.org and in Copilot, people check in with one tap: no code', async () => {
  const api = (method, p, tok, body) => fetch(srv.base + p, { method, headers: { 'Content-Type': 'application/json', Origin: ADMIN, ...(tok ? { Authorization: 'Bearer ' + tok } : {}) }, body: body && JSON.stringify(body) }).then((r) => r.json());
  const owner = (await api('POST', '/api/session', null, { provider: 'dev', email: 'owner@example.com', name: 'Arvind Owner' })).token;
  const t = Date.now(), mk = async (title) => (await api('POST', '/api/admin/events', owner, { title, format: 'in_person', kind: 'satsang', access: 'public', startsAt: t + 20 * 60000, endsAt: t + 80 * 60000, timezone: 'America/Chicago' })).event;
  const a = await mk('One-tap check-in, site (e2e)'), b = await mk('One-tap check-in, Copilot (e2e)');
  const { p, ctx, errors } = await page(PHONE);
  try {
    await p.goto(SITE + '/event/?id=' + a.id, { waitUntil: 'networkidle' });
    await p.click('#ckSign'); await p.waitForSelector('#tEmail'); await p.fill('#tEmail', 'priya@example.com'); await p.click('#tBtn');
    await p.waitForSelector('#ckGo', { timeout: 15000 }); assert.equal(await p.$('#ckCode'), null, 'no code box');
    await p.click('#ckGo'); await p.waitForFunction(() => /You checked in/.test(document.body.textContent), null, { timeout: 15000 });
    await shot(p, 'v038-site-checkin-phone');
    await p.goto(SITE + '/copilot/#event?e=' + encodeURIComponent(b.id)); await p.waitForSelector('#ckGo', { timeout: 15000 });
    await p.click('#ckGo'); await p.waitForFunction(() => /checked in/i.test((document.querySelector('.ck-done, .notice.ok') || {}).textContent || ''), null, { timeout: 15000 });   // Copilot opens events on sosmn.org
    assert.deepEqual(errors, []);
  } catch (e) { await shot(p, 'FAILED-v038-checkin').catch(() => {}); throw e; } finally { await ctx.close(); }
});

test('[challenges] v0.39: the Weekly Attendance Challenge starts on the chosen date, not the next Monday', async () => {
  const { p, ctx, errors } = await page(PHONE);
  try {
    await signInCopilot(p, 'weekly39@example.com');
    await p.goto(SITE + '/copilot/#roadmap'); await p.waitForSelector('[data-own="weekly"]');
    await p.click('[data-own="weekly"]'); await p.waitForSelector('#goalDlg[open]');
    const today = await p.evaluate(() => MC.toISO(MC.today())), label = await p.evaluate(() => MC.fmtDate(MC.today(), { month: 'short', day: 'numeric' }));
    await p.fill('#gWeeks', '8'); await p.fill('#gStart', today); await p.dispatchEvent('#gStart', 'change');
    const sum = await p.textContent('#gSum');
    assert.ok(sum.includes('8 weeks, ' + label), 'starts today: ' + sum); assert.doesNotMatch(sum, /next Monday|Up to 0/);   // (on a Monday the summary rightly says each week starts on a Monday)
    await p.click('#gForm [type="submit"]'); await p.waitForTimeout(500);
    const c = await p.evaluate(() => MC.collection('challenges').all().find((x) => x.type === 'weekly'));
    assert.equal(c.startOn, today); assert.equal(c.endOn, await p.evaluate(() => MC.toISO(MC.addDays(MC.today(), 55))));
    assert.match(await p.textContent('#goalsCard'), /Weekly Attendance Challenge/); assert.doesNotMatch(await p.textContent('#goalsCard'), /Starts /, 'already running');
    assert.deepEqual(errors, []);
  } catch (e) { await shot(p, 'FAILED-weekly39').catch(() => {}); throw e; } finally { await ctx.close(); }
});

test('[timer] v0.39: meditation instructions before the timer, as slides or read aloud', async () => {
  const { p, ctx, errors } = await page(PHONE);
  try {
    await signInCopilot(p, 'instr39@example.com');
    await p.goto(SITE + '/copilot/#timer'); await p.waitForSelector('#instrSeg [data-instr="slides"]');
    assert.equal(await p.getAttribute('#instrSeg [data-instr="off"]', 'aria-pressed'), 'true', 'off by default');
    await p.click('#instrSeg [data-instr="slides"]'); assert.match(await p.textContent('#instrHint'), /slides/);
    await shot(p, 'v039-timer-instructions-choice');
    await p.click('#startBtn'); await p.waitForSelector('#instrView:not([hidden])');
    assert.match(await p.textContent('#instrText'), /^In this meditation, we withdraw our attention/); assert.equal(await p.isVisible('#timerRun'), false, 'the timer waits');
    await shot(p, 'v039-instructions-slide-1');
    for (let i = 0; i < 5; i++) await p.click('#instrNext');
    assert.match(await p.textContent('#instrText'), /We hope you enjoy this meditation sitting/); assert.match(await p.textContent('#instrNext'), /Begin sitting/);
    await p.click('#instrNext'); await p.waitForSelector('#timerRun:not([hidden])'); assert.equal(await p.isVisible('#instrView'), false);
    await p.evaluate(() => { localStorage.removeItem(MC.KEYS.active); }); await p.reload(); await p.waitForSelector('#instrSeg');
    // v0.42 Audio: the recorded voice (played 16x faster here); the slides follow it and the timer starts by itself
    await p.evaluate(() => {
      window.__seen = [];
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () { this.muted = true; this.playbackRate = 16; return play.call(this); };
      new MutationObserver(() => { const el = document.getElementById('instrText'); if (!el || !el.textContent) return; const t = el.textContent; if (window.__seen.at(-1) !== t) window.__seen.push(t); }).observe(document.body, { subtree: true, childList: true, characterData: true });
    });
    await p.click('#instrSeg [data-instr="audio"]'); assert.match(await p.textContent('#instrHint'), /about 1 minute/);
    await p.click('#startBtn'); await p.waitForSelector('#instrView:not([hidden])');
    assert.match(await p.textContent('#instrNote'), /AI-read voice/);
    await p.waitForSelector('#timerRun:not([hidden])', { timeout: 30000 });
    const seen = await p.evaluate(() => window.__seen);
    assert.equal(seen.length, 6, 'every paragraph shown in turn: ' + JSON.stringify(seen)); assert.match(seen.at(-1), /enjoy this meditation sitting/);
    await p.evaluate(() => { localStorage.removeItem(MC.KEYS.active); }); await p.reload(); await p.waitForSelector('#instrSeg');
    // If the recording can't load, the device's voice reads the words (stubbed: each paragraph "ends" right away)
    await p.route('**/audio/instructions.mp3', (r) => r.fulfill({ status: 404, body: '' }));
    await p.evaluate(() => { window.__said = []; window.speechSynthesis.speak = function (u) { window.__said.push(u.text); setTimeout(function () { u.onend && u.onend(); }, 20); }; window.speechSynthesis.cancel = function () {}; });
    await p.click('#startBtn');
    await p.waitForSelector('#timerRun:not([hidden])', { timeout: 20000 });
    const said = await p.evaluate(() => window.__said);
    assert.equal(said.length, 6); assert.match(said.at(0), /^In this meditation/); assert.match(said.at(-1), /enjoy this meditation sitting/);
    assert.deepEqual(errors.filter((e) => !/instructions\.mp3|404/.test(e)), []);
  } catch (e) { await shot(p, 'FAILED-v039-instructions').catch(() => {}); throw e; } finally { await ctx.close(); }
});

test('[copilot] v0.39: journey bar marks the next milestone; All center events; My Plan has sitting times with Google and Apple; Insights order', async () => {
  const { p, ctx, errors } = await page(PHONE);
  try {
    await signInCopilot(p, 'plan39@example.com');
    await p.evaluate(() => { Object.assign(MC.profile, { userType: 'initiated', journey: true, start: '2005-01-01', minutes: 60, quality: 70, goalYear: 2031 }); MC.saveProfile(); MC.emit('profile'); });
    await p.goto(SITE + '/copilot/#home'); await p.waitForSelector('#journeyCard .ms-label');
    assert.match(await p.textContent('#journeyCard .ms-label'), /^Next milestone: [\d,]+ hrs$/);
    assert.doesNotMatch(await p.textContent('#journeyCard'), /About /); assert.match(await p.textContent('#journeyCard'), /a day reaches your goal by 2031|On track|Goal achieved/);
    assert.equal(await p.$('#nlCard'), null, 'no newsletter card');
    await p.waitForSelector('.center-link'); assert.match(await p.textContent('.center-link'), /All center events/);
    await shot(p, 'v039-today-journey');
    // My Plan: sitting times with Google Calendar and Apple / .ics, then events like Today
    await p.goto(SITE + '/copilot/#calendar'); await p.waitForSelector('#calSchedule #schAdd');
    await p.click('#schAdd'); await p.waitForSelector('#schedDlg[open]'); await p.fill('#scName', 'Early morning'); await p.fill('#scTime', '06:00'); await p.fill('#scMin', '90');
    await p.click('#schedDlg [type="submit"]'); await p.waitForSelector('#calSchedule .cal-add a');
    const g = await p.getAttribute('#calSchedule .cal-add a', 'href');
    assert.match(g, /^https:\/\/calendar\.google\.com\/calendar\/render\?action=TEMPLATE/); assert.match(decodeURIComponent(g), /RRULE:FREQ=WEEKLY;BYDAY=/); assert.match(decodeURIComponent(g), /Early morning \(90 min\)/);
    assert.match(await p.textContent('#schIcs'), /Apple \/ \.ics/);
    assert.match(await p.textContent('#calEvents'), /All center events/);
    const order = await p.$$eval('#v-calendar > [id]', (cs) => cs.filter((c) => !c.hidden).map((c) => c.id));
    assert.ok(order.indexOf('calSchedule') < order.indexOf('calEvents'));
    await shot(p, 'v039-myplan');
    // Insights: tiles, chart and patterns first; Rewards just above the Session log; the 🏆 button scrolls to Rewards
    await p.goto(SITE + '/copilot/#insights'); await p.waitForSelector('#sumTiles .stat');
    assert.equal(await p.$('#v-insights #calSchedule'), null, 'My sitting times moved to My Plan');
    const ids = await p.$$eval('#v-insights > *', (cs) => cs.map((c) => c.id || (c.querySelector('#logList') ? 'log' : c.querySelector('#patternTiles') ? 'patterns' : c.querySelector('#chartWrap') ? 'chart' : '')).filter(Boolean));
    assert.deepEqual(ids.slice(0, 5), ['sumTiles', 'chart', 'patterns', 'rewardsCard', 'log']);
    await p.click('#pointsPill'); await p.waitForFunction(() => Math.abs(document.getElementById('rewardsCard').getBoundingClientRect().top) < 200, null, { timeout: 5000 });
    assert.deepEqual(errors, []);
  } catch (e) { await shot(p, 'FAILED-v039-plan').catch(() => {}); throw e; } finally { await ctx.close(); }
});

test('[checkin] v0.39: after checking in online, the join link stays to rejoin or switch devices', async () => {
  const api = (method, p, tok, body) => fetch(srv.base + p, { method, headers: { 'Content-Type': 'application/json', Origin: ADMIN, ...(tok ? { Authorization: 'Bearer ' + tok } : {}) }, body: body && JSON.stringify(body) }).then((r) => r.json());
  const owner = (await api('POST', '/api/session', null, { provider: 'dev', email: 'owner@example.com', name: 'Arvind Owner' })).token;
  const t = Date.now(), ev = (await api('POST', '/api/admin/events', owner, { title: 'Online rejoin (e2e)', format: 'online', kind: 'satsang', access: 'public', onlineUrl: 'https://zoom.example.com/j/123', startsAt: t + 10 * 60000, endsAt: t + 70 * 60000, timezone: 'America/Chicago' })).event;
  const { p, ctx, errors } = await page(PHONE);
  try {
    await p.goto(SITE + '/event/?id=' + ev.id, { waitUntil: 'networkidle' });
    await p.click('#ckSign'); await p.waitForSelector('#tEmail'); await p.fill('#tEmail', 'priya@example.com'); await p.click('#tBtn');
    await p.waitForSelector('#ckOnline', { timeout: 15000 });
    const [pop] = await Promise.all([ctx.waitForEvent('page'), p.click('#ckOnline')]); await pop.close().catch(() => {});
    await p.waitForSelector('#ckRejoin', { timeout: 15000 });
    assert.equal(await p.getAttribute('#ckRejoin', 'href'), 'https://zoom.example.com/j/123');
    await p.reload({ waitUntil: 'networkidle' }); await p.waitForSelector('#ckRejoin', { timeout: 15000 });
    assert.deepEqual(errors.filter((x) => !/zoom\.example/.test(x)), []);
  } catch (e) { await shot(p, 'FAILED-v039-rejoin').catch(() => {}); throw e; } finally { await ctx.close(); }
});

test('[site] v0.40: Dawn look: hall photo hero, own fonts, one accent colour, date-led cards, calendar in two columns, About sections', async () => {
  for (const [dev, name] of [[PHONE, 'phone'], [DESKTOP, 'desktop']]) {
    const { p, ctx, errors } = await page(dev);
    try {
      await p.goto(SITE + '/', { waitUntil: 'networkidle' }); await p.waitForSelector('#upcoming .evc-when', { timeout: 15000 });
      assert.match(await p.textContent('.hero'), /Always free\. Everyone welcome\./);
      assert.equal(await p.getAttribute('.hero-cta a:nth-child(1)', 'href'), '/calendar/');
      assert.equal(await p.getAttribute('.hero-cta a:nth-child(2)', 'href'), '/about/#first-visit');
      assert.match(await p.getAttribute('.hero-img img', 'currentSrc') || await p.$eval('.hero-img img', (i) => i.currentSrc), /hall-\d+\.webp/);
      assert.equal(await p.$('.free-banner'), null, 'no FREE banner');
      assert.equal(await p.$('#upcoming .tag.free'), null, 'no FREE tag on each card');
      assert.ok(await p.evaluate(async () => { await document.fonts.ready; return document.fonts.check('600 20px Fraunces') && document.fonts.check('16px Inter'); }), 'Fraunces and Inter load from /fonts/');
      const bg = await p.$eval('.hero .btn-primary', (b) => getComputedStyle(b).backgroundColor);
      assert.equal(bg, 'rgb(227, 155, 45)', 'saffron accent button');
      // v0.45: the featured card has the title (with RSVP) first, then the day and time
      assert.ok(await p.$('#upcoming .ev-hero .evh-top [data-rsvp-ev], #upcoming .ev-hero .evh-top .tag'), 'RSVP on the featured card');
      assert.match(await p.textContent('#upcoming .ev-hero .evc-when'), /\w{3}, \w{3} \d+ · \d/);
      const tiny = await p.$$eval('.kicker, .tag, .ev-meta-line, .eyebrow, .evc-when, .ev-type, .ev-aud', (l) => l.filter((x) => x.offsetParent && parseFloat(getComputedStyle(x).fontSize) < 13).length);
      assert.equal(tiny, 0, 'labels are 13 px or larger');
      assert.equal(await p.$$eval('#upcoming', (l) => /[📍💻🗓🕒]/u.test(l[0].textContent)), false, 'line icons, not emoji');
      await shot(p, 'v040-home-' + name);
      await p.goto(SITE + '/calendar/', { waitUntil: 'networkidle' }); await p.waitForSelector('.cal-dg .evc', { timeout: 15000 });
      if (name === 'desktop') {
        const cols = await p.$eval('.cal-dg-cards', (g) => getComputedStyle(g).gridTemplateColumns.split(' ').length);
        assert.equal(cols, 2, 'two columns of events on a computer');
      }
      await shot(p, 'v040-calendar-' + name);
      await p.goto(SITE + '/about/', { waitUntil: 'networkidle' });
      const jumps = await p.$$eval('.jump a', (l) => l.map((a) => a.getAttribute('href')));
      assert.deepEqual(jumps, ['#master', '#center', '#directions', '#first-visit']);
      for (const id of jumps) assert.ok(await p.$(id), id);
      assert.match(await p.textContent('#first-visit'), /municipal ramp across the street/);
      await p.goto(SITE + '/about/#first-visit', { waitUntil: 'networkidle' });
      await shot(p, 'v040-about-' + name);
      assert.deepEqual(errors, []);
    } catch (e) { await shot(p, 'FAILED-v040-' + name).catch(() => {}); throw e; } finally { await ctx.close(); }
  }
});

test('[copilot] v0.41: Copilot has the Dawn look: site fonts, saffron main button, line icons instead of emoji', async () => {
  for (const [dev, name] of [[PHONE, 'phone'], [DESKTOP, 'desktop']]) {
    const { p, ctx, errors } = await page(dev);
    try {
      await openReady(p, SITE + '/copilot/', '#welcome:not([hidden]) [data-test-email]');
      assert.ok(await p.$('#welcome .lotus svg.ui-ico'), 'line-drawn lotus on the welcome screen');
      await shot(p, 'v041-welcome-' + name);
      await p.fill('[data-test-email]', 'priya@example.com'); await p.click('[data-provider="test"]');
      await p.waitForSelector('#cmStart', { state: 'visible', timeout: 15000 });
      assert.ok(await p.evaluate(async () => { await document.fonts.ready; return document.fonts.check('600 20px Fraunces') && document.fonts.check('16px Inter'); }), 'Fraunces and Inter load from sosmn.org/fonts/');
      assert.equal(await p.$eval('#cmStart', (b) => getComputedStyle(b).backgroundColor), 'rgb(227, 155, 45)', 'saffron Start button');
      assert.doesNotMatch(await p.textContent('#cmStart'), /🪷/u);
      assert.ok(await p.$('#accountBtn svg.ui-ico'), 'account icon is a line icon');
      assert.equal(await p.$eval('body', (b) => getComputedStyle(b).backgroundColor), 'rgb(250, 247, 242)', 'warm white background');
      await shot(p, 'v041-today-' + name);
      await p.goto(SITE + '/copilot/#timer'); await p.waitForTimeout(600); await shot(p, 'v041-timer-' + name);
      assert.deepEqual(errors, []);
    } catch (e) { await shot(p, 'FAILED-v041-' + name).catch(() => {}); throw e; } finally { await ctx.close(); }
  }
});

test('[timer] v0.42: simpler lengths (no 120 or Open), up to 999 minutes, and the end-of-sitting voice file', async () => {
  const { p, ctx, errors } = await page(PHONE);
  try {
    await signInCopilot(p, 'end42@example.com');
    await p.goto(SITE + '/copilot/#timer'); await p.waitForSelector('#presetChips');
    const chips = await p.$$eval('#presetChips .chip[data-p]', (l) => l.map((c) => c.dataset.p));
    assert.deepEqual(chips, ['10', '20', '30', '45', '60', '90']);
    assert.equal(await p.getAttribute('#customMin', 'max'), '999');
    assert.ok(await p.isVisible('#startBtn') && await p.$eval('#startBtn', (b) => b.getBoundingClientRect().bottom <= window.innerHeight), 'Begin sitting visible without scrolling');
    await shot(p, 'v042-timer-setup');
    await p.evaluate(() => { MC.saveSettings({ preset: 120 }); }); await p.reload(); await p.waitForSelector('#presetChips');
    assert.equal(await p.inputValue('#customMin'), '120', 'a saved 120 shows in the Set box');
    await p.evaluate(() => { MC.saveSettings({ preset: 0 }); }); await p.reload(); await p.waitForSelector('#presetChips');
    assert.match(await p.textContent('#presetHint'), /A 30-minute sitting/, 'an old Open choice becomes 30 minutes');
    const r = await p.evaluate(() => fetch('audio/end-voice.mp3').then((x) => [x.status, x.headers.get('content-type')]));
    assert.equal(r[0], 200);
    assert.deepEqual(errors, []);
  } catch (e) { await shot(p, 'FAILED-v042-timer').catch(() => {}); throw e; } finally { await ctx.close(); }
});

test('[library] v0.42: finished articles and watched talks are not suggested again until the whole list is done', async () => {
  const { p, ctx, errors } = await page(PHONE);
  try {
    await newGuest(p);
    await p.goto(SITE + '/copilot/#learn'); await p.waitForFunction(() => /Quizzes/.test(document.getElementById('learnBrowse')?.textContent || ''), null, { timeout: 15000 });
    const secOf = (kind) => p.$$eval('#learnBrowse .section-title', (h, kind) => {
      const i = h.findIndex((x) => x.querySelector(`a[href="#learn?list=${kind}"]`)); const card = h[i].nextElementSibling;
      return [...card.querySelectorAll('[data-open]')].map((b) => b.dataset.open);
    }, kind);
    const before = await secOf('article');
    await p.evaluate((id) => { MC.library.mark('article', id); MC.views.learn.show(); }, before[0]);
    const after = await secOf('article');
    assert.ok(!after.includes(before[0]), 'a finished article is no longer suggested');
    assert.equal(after[0], before[1], 'the next one moves up');
    await p.goto(SITE + '/copilot/#learn?list=article'); await p.waitForSelector('#learnList [data-open]');
    const all = await p.$$eval('#learnList [data-open]', (l) => l.map((b) => b.dataset.open));
    const total = await p.evaluate(() => MC.library.items('article').length + 0);
    if (all.length >= total) assert.equal(all.at(-1), before[0], 'in See all, the finished article is at the bottom');
    // Short talks on Today: a watched talk drops out of the five
    await p.goto(SITE + '/copilot/#home'); await p.waitForSelector('#shortTalks [data-talk]', { timeout: 15000 });
    const t1 = await p.$$eval('#shortTalks [data-talk]', (l) => l.map((b) => b.dataset.talk));
    await p.evaluate((id) => { MC.library.mark('video', id); MC.renderShortTalks(); }, t1[0]);
    const t2 = await p.$$eval('#shortTalks [data-talk]', (l) => l.map((b) => b.dataset.talk));
    assert.ok(!t2.includes(t1[0]), 'a watched talk is not suggested');
    // All watched: a new round starts with the longest-ago ones
    const n = await p.evaluate(() => { const v = MC.shortTalks(); let k = 0; MC.library.items('video').forEach((x) => { if (MC.library.mark('video', x.id)) k++; }); MC.renderShortTalks(); return MC.shortTalks().map((x) => x.id); });
    assert.equal(n[0], t1[0], 'the first one watched comes round first');
    await shot(p, 'v042-learn-round');
    assert.deepEqual(errors, []);
  } catch (e) { await shot(p, 'FAILED-v042-learn').catch(() => {}); throw e; } finally { await ctx.close(); }
});

test('[copilot] v0.42: header: full name, icon-only account with a mark, counts on the second line; smaller greeting; one line for short talks', async () => {
  for (const w of [360, 390, 430]) {
    const { p, ctx, errors } = await page({ ...PHONE, viewport: { width: w, height: 800 } });
    try {
      await signInCopilot(p, 'hdr42@example.com');
      assert.equal(await p.$('#viewBtn'), null, 'no layout button in the header');
      const nm = await p.$eval('.brand-name', (e) => [e.scrollWidth <= e.clientWidth + 1, e.getBoundingClientRect().right, document.querySelector('.top-right').getBoundingClientRect().left]);
      assert.ok(nm[0] && nm[1] <= nm[2], 'Meditation Copilot shows in full at ' + w + ' px: ' + nm);
      assert.match(await p.textContent('#accountBtn .acct-mark'), /^✓$/, 'signed in: a green check');
      await p.waitForFunction(() => /Active \d+ · now \d+/.test(document.querySelector('.brand-sub')?.textContent || ''), null, { timeout: 15000 });
      const fs = await p.$eval('#greet', (g) => parseFloat(getComputedStyle(g).fontSize)); assert.ok(fs <= 20, 'greeting at header size: ' + fs);
      await shot(p, 'v042-header-' + w);
      if (w === 390) {
        await p.evaluate(() => { MC.sync.state = () => ({ status: 'needs-auth' }); MC.emit('sync'); });
        await p.waitForTimeout(200);
        const t = await p.textContent('#accountBtn .acct-mark'); assert.ok(/^[!✓]$/.test(t));
        await p.waitForSelector('#shortTalks .section-title', { timeout: 15000 }).catch(() => {});
        if (await p.$('#shortTalks .section-title')) assert.match(await p.textContent('#shortTalks'), /^Listen to short talks before meditation/);
      }
      assert.deepEqual(errors, []);
    } catch (e) { await shot(p, 'FAILED-v042-header-' + w).catch(() => {}); throw e; } finally { await ctx.close(); }
  }
  const { p, ctx } = await page(PHONE);
  try { await newGuest(p); await p.evaluate(() => MC.account.setMode('guest')); assert.match(await p.textContent('#accountBtn .acct-mark'), /^\?$/, 'never signed in: a question mark'); } finally { await ctx.close(); }
});

test('[copilot] v0.43: event cards (picture, two-line title, day and time, format, RSVP menu) and the "15 of 60" commitment card', async () => {
  for (const [dev, name] of [[PHONE, 'phone'], [DESKTOP, 'desktop']]) {
    const { p, ctx, errors } = await page(dev);
    try {
      await signInCopilot(p, 'cards43' + name + '@example.com');
      await p.waitForSelector('#homeEvents .evc', { timeout: 20000 });
      await p.waitForTimeout(1500);   // the list redraws when fresh data arrives
      const c = await p.evaluate(() => { const e = document.querySelector('#homeEvents .evc'), t = e.querySelector('.evc-title');
        return { pic: !!e.querySelector('.evc-pic'), when: e.querySelector('.evc-when').textContent, fmt: e.querySelector('.ev-fmt').textContent, fmtLabel: e.querySelector('.ev-fmt').getAttribute('aria-label'), lines: t.offsetHeight / (parseFloat(getComputedStyle(t).fontSize) * 1.25), dbg: [t.offsetHeight] }; });
      assert.ok(c.pic); assert.match(c.when, /\w{3}, \w{3} \d+ · \d/); assert.ok(/Online|In person/i.test(c.fmt + c.fmtLabel)); assert.ok(c.lines <= 2.1, 'title on two lines at most: ' + c.lines + ' ' + c.dbg);
      // RSVP from the card
      await p.click('#homeEvents .evc [data-rsvp-ev]'); await p.waitForSelector('.rsvp-menu');
      assert.deepEqual(await p.$$eval('.rsvp-menu button', (l) => l.map((b) => b.textContent.replace(' ✓', ''))), ['Going', 'Tentative', 'Declined']);
      await shot(p, 'v043-rsvp-menu-' + name);
      await p.click('.rsvp-menu [data-rsvp-set="maybe"]');
      // first RSVP: the contact details sheet, once
      await p.waitForSelector('#ctDlg[open]', { timeout: 15000 }); await shot(p, 'v043-first-rsvp-contact-' + name);
      await p.click('#ctDlg button[type="submit"]');
      await p.waitForFunction(() => /Tentative/.test(document.querySelector('#homeEvents .evc [data-rsvp-ev]')?.textContent || ''), null, { timeout: 15000 });
      await p.click('#homeEvents .evc [data-rsvp-ev]'); await p.click('.rsvp-menu [data-rsvp-set="going"]');
      await p.waitForFunction(() => /Going ✓/.test(document.querySelector('#homeEvents .evc [data-rsvp-ev]')?.textContent || ''), null, { timeout: 15000 });
      // Recent events: no RSVP button
      if (await p.$('#homeEvents .evc.past')) assert.equal(await p.$('#homeEvents .evc.past [data-rsvp-ev]'), null);
      // Commitment: 15 of target, then met
      // sittings placed just after local midnight, so they count for today whatever time the tests run
      const mid = await p.evaluate(() => MC.today().getTime());
      await p.evaluate((m) => { MC.saveSettings({ dailyTarget: 60 }); MC.sessions.add({ id: 's43a', start: m + 60000, end: m + 960000, minutes: 15, quality: 80 }); MC.emit('data'); }, mid);
      await p.waitForFunction(() => /^15\s*of\s*60/.test(document.getElementById('cmScore')?.textContent || ''));
      assert.match(await p.textContent('#cmGoals .cm-total'), /Total daily commitment · 60 min[\s\S]*○/);
      await shot(p, 'v043-commit-' + name);
      await p.evaluate((m) => { MC.sessions.add({ id: 's43b', start: m + 1200000, end: m + 3900000, minutes: 45, quality: 80 }); MC.emit('data'); }, mid);
      await p.waitForFunction(() => document.getElementById('cmScore')?.classList.contains('met'));
      assert.match(await p.textContent('#cmGoals .cm-total'), /✓/);
      await p.click('#targetBtn'); await p.waitForSelector('#targetDlg[open]'); await p.click('#tdCancel');
      assert.deepEqual(errors, []);
    } catch (e) { await shot(p, 'FAILED-v043-' + name).catch(() => {}); throw e; } finally { await ctx.close(); }
  }
});

test('[copilot] v0.44: event cards in three lines with short times ("7–9 PM")', async () => {
  for (const [dev, name] of [[PHONE, 'phone'], [DESKTOP, 'desktop']]) {
    const { p, ctx, errors } = await page(dev);
    try {
      await signInCopilot(p, 'three44' + name + '@example.com');
      await p.waitForSelector('#homeEvents .evc', { timeout: 20000 }); await p.waitForTimeout(1500);
      const r = await p.evaluate(() => {
        const out = [];
        document.querySelectorAll('#homeEvents .evc').forEach((c) => {
          const t = c.querySelector('.evc-title'), w = c.querySelector('.evc-when'), g = c.querySelector('.evc-tags'), b = c.querySelector('.evc-rsvp, .ag-st');
          const tb = t.getBoundingClientRect(), wb = w.getBoundingClientRect(), gb = g.getBoundingClientRect();
          out.push({ when: w.textContent, titleLines: Math.round(tb.height / (parseFloat(getComputedStyle(t).fontSize) * 1.25)), tagsBesideTime: Math.abs(gb.top - wb.top) < 8, buttonBesideTitle: !b || Math.abs(b.getBoundingClientRect().top - tb.top) < 12 });
        });
        return out;
      });
      for (const c of r) {
        assert.doesNotMatch(c.when, /:00/, 'short time: ' + c.when);
        assert.ok(c.titleLines <= 2); assert.ok(c.buttonBesideTitle, 'RSVP beside the title');
      }
      // labels share the time's line, except when the time is long (an event past midnight: "10:40 PM–Dec 21 12:30 AM"), which may wrap by design
      // v0.45: on phones the type label and ☆ joined the labels, so they take a fourth line there; on a computer they stay beside the time
      if (name === 'desktop') assert.ok(r.filter((c) => c.when.length <= 26).every((c) => c.tagsBesideTime), 'labels on the same line as the time (desktop): ' + JSON.stringify(r));
      await shot(p, 'v044-event-cards-' + name);
      assert.deepEqual(errors, []);
    } catch (e) { await shot(p, 'FAILED-v044-' + name).catch(() => {}); throw e; } finally { await ctx.close(); }
  }
});

test('[site+copilot] v0.45: sosmn.org event cards match Copilot (RSVP from the card, Checked in / Missed), logo keeps its shape, layout switch in the footer; Copilot favorites RSVP and the daily commitment', async () => {
  for (const [dev, name] of [[PHONE, 'phone'], [DESKTOP, 'desktop']]) {
    const { p, ctx, errors } = await page(dev);
    try {
      await p.goto(SITE + '/', { waitUntil: 'networkidle' }); await p.waitForSelector('#upcoming .evc', { timeout: 15000 });
      const logo = await p.$eval('.org-mark img', (i) => i.getBoundingClientRect().width / i.getBoundingClientRect().height);
      assert.ok(Math.abs(logo - 153 / 96) < 0.05, 'logo keeps its shape: ' + logo);
      assert.equal(await p.$('header.site #viewBtn'), null, 'no layout button in the header');
      assert.match(await p.textContent('footer.site #viewBtn'), /Layout: Auto/);
      assert.doesNotMatch(await p.textContent('#upcoming .evc-when'), /:00/);
      // RSVP from a card: sign in (local test), contact details, then the menu
      await p.click('#upcoming .evc [data-rsvp-ev]');
      await p.waitForSelector('#tEmail', { timeout: 15000 }); await p.fill('#tEmail', 'site45' + name + '@example.com'); await p.click('#tBtn');
      await p.waitForFunction(() => !document.getElementById('tEmail'), null, { timeout: 15000 }).catch(() => {});
      if (await p.waitForSelector('#cPriv', { timeout: 4000 }).catch(() => null)) { await p.check('#cPriv'); await p.click('#cSave'); }
      await p.waitForFunction(() => !document.querySelector('#sheet[open]'), null, { timeout: 15000 }).catch(() => {});
      await p.waitForSelector('#upcoming .evc [data-rsvp-ev]', { timeout: 15000 });
      await p.click('#upcoming .evc [data-rsvp-ev]'); await p.waitForSelector('.rsvp-menu');
      assert.deepEqual(await p.$$eval('.rsvp-menu button', (l) => l.map((b) => b.textContent.replace(' ✓', ''))), ['Going', 'Tentative', 'Declined']);
      await p.click('.rsvp-menu [data-rsvp-set="going"]');
      await p.waitForFunction(() => /Going ✓/.test(document.querySelector('#upcoming .evc [data-rsvp-ev]')?.textContent || ''), null, { timeout: 15000 });
      assert.ok(await p.$$eval('#upcoming .evc-when', (l) => l.some((x) => /\d+ going/.test(x.textContent))), 'after an RSVP: how many are going');
      assert.match(await p.textContent('#acct .acct-mark'), /✓/); if (name === 'desktop') assert.match(await p.textContent('#acct .acct-name'), /site45/);
      await p.click('#upcoming [data-fav-ev]'); await p.waitForFunction(() => document.querySelector('#upcoming [data-fav-ev]')?.classList.contains('on'), null, { timeout: 15000 });
      await shot(p, 'v045-site-home-' + name);
      // one theme for both: chosen in Copilot (same storage on sosmn.org), followed here
      await p.evaluate(() => localStorage.setItem('meditation-copilot:theme', JSON.stringify('dark'))); await p.reload({ waitUntil: 'networkidle' });
      assert.equal(await p.getAttribute('html', 'data-theme'), 'dark'); assert.match(await p.textContent('#themeBtn'), /Theme: Dark/);
      assert.equal(await p.$eval('body', (b) => getComputedStyle(b).backgroundColor), 'rgb(11, 16, 32)');
      await shot(p, 'v045-site-dark-' + name);
      await p.evaluate(() => localStorage.removeItem('meditation-copilot:theme')); await p.reload({ waitUntil: 'networkidle' });
      await p.goto(SITE + '/calendar/', { waitUntil: 'networkidle' }); await p.waitForSelector('.cal-dg .evc', { timeout: 15000 });
      assert.doesNotMatch(await p.textContent('.cal-dg .evc-when'), /:00/);
      await shot(p, 'v045-site-calendar-' + name);
      assert.deepEqual(errors.filter((e) => !/401|Not signed in/.test(e)), []);
    } catch (e) { await shot(p, 'FAILED-v045-site-' + name).catch(() => {}); throw e; } finally { await ctx.close(); }
  }
  // Copilot: the commitment is the larger of the sittings and the challenge; favorites carry the RSVP status
  const { p, ctx, errors } = await page(PHONE);
  try {
    await signInCopilot(p, 'commit45@example.com');
    await p.evaluate(() => { MC.saveSettings({ dailyTarget: 20 }); MC.collection('schedule').add({ id: 'sit45', title: 'Early morning meditation', time: '04:30', minutes: 90, days: [0, 1, 2, 3, 4, 5, 6], remind: -1, enabled: true }); MC.emit('data'); });
    await p.goto(SITE + '/copilot/#home'); await p.waitForFunction(() => /of\s*90/.test(document.getElementById('cmScore')?.textContent || ''), null, { timeout: 15000 });
    assert.match(await p.textContent('#cmGoals .cm-total'), /Total daily commitment · 90 min[\s\S]*larger of your sitting 90 min and/);
    await shot(p, 'v045-commit');
    assert.deepEqual(errors, []);
  } catch (e) { await shot(p, 'FAILED-v045-commit').catch(() => {}); throw e; } finally { await ctx.close(); }
});

test('[site+copilot+admin] v0.46: event model — place line on cards (option A), private home shows the city only, Community audience label, admin location form and saved places', async () => {
  const api = (method, p, tok, body) => fetch(srv.base + p, { method, headers: { 'Content-Type': 'application/json', Origin: ADMIN, ...(tok ? { Authorization: 'Bearer ' + tok } : {}) }, body: body && JSON.stringify(body) }).then((r) => r.json());
  const owner = (await api('POST', '/api/session', null, { provider: 'dev', email: 'owner@example.com', name: 'Arvind Owner' })).token;
  const t = Date.now() + 25 * 60000, H = 3600000;
  const mk = async (b) => { const r = await api('POST', '/api/admin/events', owner, { startsAt: t, endsAt: t + H, timezone: 'America/Chicago', ...b }); assert.ok(r.event, JSON.stringify(r)); return r.event; };
  const partner = await mk({ title: 'Talk at the library (v046)', format: 'in_person', access: 'public', kind: 'talk', locationKind: 'partner', venue: 'Columbia Heights Library', address: '3939 Central Ave NE, Columbia Heights, MN' });
  const home = await mk({ title: 'Home satsang (v046)', format: 'in_person', access: 'satsang', kind: 'satsang', locationKind: 'home', city: 'Plymouth' });
  try {
    for (const [dev, name] of [[PHONE, 'phone'], [DESKTOP, 'desktop']]) {
      const { p, ctx, errors } = await page(dev);
      try {
        await p.goto(SITE + '/calendar/', { waitUntil: 'networkidle' }); await p.waitForSelector('.evc', { timeout: 15000 });
        const card = p.locator('.evc', { hasText: 'Talk at the library (v046)' }).first();
        assert.match(await card.locator('.evc-place').textContent(), /Columbia Heights Library/, 'the place under the time');
        assert.match(await card.locator('.ev-type').textContent(), /^Talk$/);
        const [pl, tl] = await Promise.all([card.locator('.evc-place').boundingBox(), card.locator('.evc-title').boundingBox()]);
        assert.ok(Math.abs(pl.x - tl.x) < 4 && pl.width > 100, 'the place line sits under the title column, not squeezed under the picture: ' + JSON.stringify([pl, tl]));
        const onCenter = await p.$$eval('.evc', (l) => l.filter((c) => !/v046/.test(c.textContent)).map((c) => !!c.querySelector('.evc-place')));
        assert.ok(onCenter.every((x) => !x), 'no place line for events at the center');
        assert.equal(await p.locator('.evc', { hasText: 'Home satsang (v046)' }).count(), 0, 'a Community event is not shown to visitors');
        await shot(p, 'v046-site-calendar-' + name);
        await p.goto(SITE + '/event/?id=' + encodeURIComponent(partner.id), { waitUntil: 'networkidle' }); await p.waitForSelector('.ev-where', { timeout: 15000 });
        assert.match(await p.textContent('.ev-where'), /Columbia Heights Library[\s\S]*3939 Central Ave NE[\s\S]*Map/);
        await shot(p, 'v046-site-event-partner-' + name);
        assert.deepEqual(errors.filter((e) => !/401|Not signed in/.test(e)), []);
      } catch (e) { await shot(p, 'FAILED-v046-site-' + name).catch(() => {}); throw e; } finally { await ctx.close(); }
    }
    // Copilot, signed in as an initiate: the home program shows "Private home · Plymouth" and the Community label, never a street
    {
      const { p, ctx, errors } = await page(PHONE);
      try {
        await api('POST', `/api/admin/events/${home.id}/hero`, owner);   // featured first, so other tests' events can't push it off Today's four
        await signInCopilot(p, 'kim@example.com');
        const ok = await p.waitForFunction(() => [...document.querySelectorAll('#homeEvents .evc')].some((c) => /Home satsang \(v046\)/.test(c.textContent)), null, { timeout: 20000 }).then(() => true, () => false);
        {
          assert.ok(ok, 'the home program is on Today');
          const txt = await p.locator('#homeEvents .evc', { hasText: 'Home satsang (v046)' }).first().textContent();
          assert.match(txt, /Private home · Plymouth/);
          // v0.50 (B-063): the Community word became an icon; tapping it explains and doesn't open the event
          const card = p.locator('#homeEvents .evc', { hasText: 'Home satsang (v046)' }).first();
          assert.doesNotMatch(txt, /Community/, 'no Community word on the card');
          assert.equal(await card.locator('[data-comm]').getAttribute('aria-label'), 'Community program, not open to the public');
          const before = p.url(); await card.locator('[data-comm]').click();
          await p.waitForSelector('dialog.comm-note[open]', { timeout: 5000 });
          assert.match(await p.textContent('dialog.comm-note'), /For Satsangis and Initiates, not open to the public/);
          assert.equal(p.url(), before, 'the event did not open');
          await shot(p, 'v050-copilot-community-note');
          await p.click('dialog.comm-note button'); assert.equal(await p.$('dialog.comm-note[open]'), null);
          await shot(p, 'v046-copilot-home-card');
        }
        assert.deepEqual(errors, []);
      } catch (e) { await shot(p, 'FAILED-v046-copilot').catch(() => {}); throw e; } finally { await ctx.close(); }
    }
    // admin: the location picker, the private-home rule and saved places
    {
      const { p, ctx, errors } = await page(DESKTOP);
      try {
        await p.goto(ADMIN + '/', { waitUntil: 'networkidle' }); await p.waitForSelector('#tEmail', { timeout: 15000 });
        await p.fill('#tEmail', 'owner@example.com'); await p.click('#tBtn');
        await p.waitForFunction(() => !document.getElementById('tEmail'), null, { timeout: 15000 }).catch(() => {});
        await p.goto(ADMIN + '/#events'); await p.waitForSelector('#newEv', { timeout: 15000 });
        await p.click('#newEv'); await p.waitForSelector('#ef');
        assert.deepEqual(await p.$$eval('#fLoc option', (l) => l.map((o) => o.textContent)), ['Meditation Center', 'Private home', 'Partner organization', 'Other place']);
        assert.deepEqual(await p.$$eval('#fKind option', (l) => l.map((o) => o.textContent)), ['Talk', 'Symposium', 'Workshop', 'Satsang', 'Darshan', 'Celebration', 'Retreat', 'Camp', 'Cooking', 'Festival']);
        assert.deepEqual(await p.$$eval('#fAccess option', (l) => l.map((o) => o.textContent)), ['Public', 'Community', 'Initiates']);
        await p.selectOption('#fLoc', 'home');
        assert.equal(await p.isVisible('#fCity'), true); assert.equal(await p.isVisible('#fAddr'), false, 'no street address box for a private home');
        await p.fill('#fTitle', 'Home rule (v046)'); await p.fill('#fCity', 'Edina'); await p.selectOption('#fAccess', 'public');
        await p.click('#ef button[type="submit"]');
        await p.waitForFunction(() => /can’t be Public/.test(document.getElementById('fErr')?.textContent || ''), null, { timeout: 5000 });
        await p.selectOption('#fLoc', 'partner'); assert.equal(await p.isVisible('#fAddr'), true);
        await shot(p, 'v046-admin-event-form');
        await p.click('#ef [data-close]'); await p.waitForTimeout(300);
        await p.click('#placesBtn'); await p.waitForSelector('#plForm');
        await p.fill('#plName', 'Temple hall (v046)'); await p.fill('#plAddr', '1 Test Rd, Maple Grove, MN'); await p.click('#plSave');
        await p.waitForFunction(() => /Temple hall \(v046\)/.test(document.getElementById('plList')?.textContent || ''), null, { timeout: 10000 });
        await shot(p, 'v046-admin-saved-places');
        assert.deepEqual(errors, []);
      } catch (e) { await shot(p, 'FAILED-v046-admin').catch(() => {}); throw e; } finally { await ctx.close(); }
    }
  } finally {
    for (const e of [partner, home]) await api('DELETE', `/api/admin/events/${e.id}`, owner);
    const pl = (await api('GET', '/api/admin/places', owner)).places || [];
    for (const x of pl.filter((x) => /v046/.test(x.name))) await api('DELETE', `/api/admin/places/${x.id}`, owner);
  }
});

test('[admin] v0.47: follow-ups — Text and WhatsApp for people who said OK; Host Admins see the list without send buttons', async () => {
  const api = (method, p, tok, body) => fetch(srv.base + p, { method, headers: { 'Content-Type': 'application/json', Origin: ADMIN, ...(tok ? { Authorization: 'Bearer ' + tok } : {}) }, body: body && JSON.stringify(body) }).then((r) => r.json());
  const owner = (await api('POST', '/api/session', null, { provider: 'dev', email: 'owner@example.com', name: 'Arvind Owner' })).token;
  const items = (await api('GET', '/api/admin/followups', owner)).items.filter((i) => i.email);
  assert.ok(items.length >= 2, 'follow-ups to work with');
  const yes = items[0], no = items.find((i) => i.userId !== yes.userId);
  const tokYes = (await api('POST', '/api/session', null, { provider: 'dev', email: yes.email, name: yes.name })).token;
  const tokNo = (await api('POST', '/api/session', null, { provider: 'dev', email: no.email, name: no.name })).token;
  assert.ok(!(await api('PUT', '/api/me/contact', tokYes, { phone: '612-555-0147', smsOk: true })).error);
  assert.ok(!(await api('PUT', '/api/me/contact', tokNo, { phone: '612-555-0148', smsOk: false })).error);
  const signIn = async (p, email) => {
    await p.goto(ADMIN + '/', { waitUntil: 'networkidle' }); await p.waitForSelector('#tEmail', { timeout: 15000 });
    await p.fill('#tEmail', email); await p.click('#tBtn');
    await p.waitForFunction(() => !document.getElementById('tEmail'), null, { timeout: 15000 }).catch(() => {});
    await p.goto(ADMIN + '/#followups'); await p.waitForSelector('.fu-row', { timeout: 20000 });
  };
  {
    const { p, ctx, errors } = await page(DESKTOP);
    try {
      await signIn(p, 'owner@example.com');
      const rowYes = p.locator('.fu-row', { hasText: yes.name }).first(), rowNo = p.locator('.fu-row', { hasText: no.name }).first();
      assert.match(await rowYes.locator('[data-act="sms"]').getAttribute('href'), /^sms:\+16125550147\?&body=/);
      assert.match(await rowYes.locator('[data-act="wa"]').getAttribute('href'), /^https:\/\/wa\.me\/16125550147\?text=/);
      assert.equal(await rowNo.locator('[data-act="sms"], [data-act="wa"]').count(), 0, 'no text or WhatsApp without the OK');
      assert.equal(await rowNo.locator('[data-act="mail"]').count(), 1, 'email still there');
      assert.match(await p.textContent('#app'), /Linked devices/);
      await shot(p, 'v047-followups-admin');
      assert.deepEqual(errors, []);
    } catch (e) { await shot(p, 'FAILED-v047-followups-admin').catch(() => {}); throw e; } finally { await ctx.close(); }
  }
  {
    const { p, ctx, errors } = await page(DESKTOP);
    try {
      await api('POST', '/api/admin/hosts/assign', owner, { userIds: [yes.userId, no.userId], host: 'host@example.com' });   // v0.48: hosts see only their own seekers
      await signIn(p, 'host@example.com');
      assert.equal(await p.locator('.fu-row [data-act="mail"], .fu-row [data-act="sms"], .fu-row [data-act="wa"], .fu-row [data-act="copy"]').count(), 0, 'hosts get no send buttons');
      assert.ok(await p.locator('.fu-row [data-act="done"]').count() > 0, 'hosts can still tick Done');
      assert.match(await p.textContent('#app'), /sosmn\.org\/srm/, 'points to the SRM portal');
      await shot(p, 'v047-followups-host');
      assert.deepEqual(errors, []);
    } catch (e) { await shot(p, 'FAILED-v047-followups-host').catch(() => {}); throw e; } finally { await ctx.close(); await api('POST', '/api/admin/hosts/assign', owner, { userIds: [yes.userId, no.userId], host: 'host@example.com', remove: true }); }
  }
});

test('[srm] v0.48: sosmn.org/srm — a Host Admin signs in with Google only, sees their own seekers with engagement, reaches out and notes it; a seeker is turned away', async () => {
  const api = (method, p, tok, body) => fetch(srv.base + p, { method, headers: { 'Content-Type': 'application/json', Origin: SITE, ...(tok ? { Authorization: 'Bearer ' + tok } : {}) }, body: body && JSON.stringify(body) }).then((r) => r.json());
  const tok = async (email, name) => (await api('POST', '/api/session', null, { provider: 'dev', email, name })).token;
  const owner = await tok('owner@example.com', 'Arvind Owner');
  const people = (await api('GET', '/api/admin/journey', owner)).people;
  const mine = people.filter((x) => ['priya@example.com', 'mark@example.com'].includes(x.email));
  assert.equal(mine.length, 2);
  const priya = mine.find((x) => x.email === 'priya@example.com'), pt = await tok('priya@example.com', 'Priya Test');
  assert.ok(!(await api('PUT', '/api/me/contact', pt, { phone: '612-555-0147', smsOk: true })).error);
  await api('POST', '/api/visit', pt);
  await api('POST', '/api/admin/hosts/assign', owner, { userIds: mine.map((x) => x.userId), host: 'host@example.com' });
  try {
    for (const [dev, name] of [[PHONE, 'phone'], [DESKTOP, 'desktop']]) {
      const { p, ctx, errors } = await page(dev);
      try {
        await p.goto(SITE + '/srm/', { waitUntil: 'networkidle' });
        await p.waitForSelector('#srmSign', { timeout: 15000 });
        await p.click('#srmSign'); await p.waitForSelector('#tEmail', { timeout: 15000 }); await p.fill('#tEmail', 'host@example.com'); await p.click('#tBtn');
        if (await p.waitForSelector('#cPriv', { timeout: 4000 }).catch(() => null)) { await p.check('#cPriv'); await p.click('#cSave'); }
        await p.waitForSelector('.srm-tabs', { timeout: 15000 });
        await shot(p, 'v048-srm-followups-' + name);
        await p.goto(SITE + '/srm/#seekers'); await p.waitForSelector('.srm-seeker', { timeout: 15000 });
        const names = await p.$$eval('.srm-seeker h2', (l) => l.map((x) => x.textContent));
        assert.deepEqual(names.sort(), ['Mark Test', 'Priya Test'], 'only their own seekers');
        const card = p.locator('.srm-seeker', { hasText: 'Priya Test' });
        const txt = await card.textContent();
        assert.match(txt, /Last check-in/); assert.match(txt, /Days active\s*sosmn\.org 1 \/ 1 \/ 1/); assert.match(txt, /in 90 days/);
        assert.match(await card.locator('[data-via="text"]').getAttribute('href'), /^sms:\+16125550147\?&body=Hi%20Priya/);
        // send by email → "Did you send it?" → noted
        await card.locator('[data-via="email"]').evaluate((a) => a.addEventListener('click', (e) => e.preventDefault()));   // don't open a mail app in the test
        await card.locator('[data-via="email"]').click();
        if (name === 'desktop') { await card.locator('[data-anyway]').click(); }   // the phone run already contacted Priya today: a gentle check first
        await card.locator('[data-yes]').click();
        await p.waitForFunction(() => /Last contacted today by you \(email\)/.test(document.querySelector('.srm-seeker')?.parentElement?.textContent || ''), null, { timeout: 10000 });
        // a second message within a week: a gentle check first, never a block
        await card.locator('[data-via="whatsapp"]').evaluate((a) => a.addEventListener('click', (e) => e.preventDefault()));
        await card.locator('[data-via="whatsapp"]').click();
        await p.waitForFunction(() => /about one message a week/.test(document.body.textContent), null, { timeout: 5000 });
        assert.ok(await card.locator('[data-anyway]').count(), 'Send anyway');
        await shot(p, 'v048-srm-seekers-' + name);
        await p.goto(SITE + '/srm/#guide'); await p.waitForFunction(() => /How to reach out/.test(document.body.textContent));
        assert.match(await p.textContent('.srm-guide'), /about once a week/i);
        await shot(p, 'v048-srm-guide-' + name);
        assert.deepEqual(errors, []);
      } catch (e) { await shot(p, 'FAILED-v048-srm-' + name).catch(() => {}); throw e; } finally { await ctx.close(); }
    }
    // a seeker can't use it
    {
      const { p, ctx } = await page(PHONE);
      try {
        await p.goto(SITE + '/srm/', { waitUntil: 'networkidle' }); await p.click('#srmSign'); await p.waitForSelector('#tEmail', { timeout: 15000 });
        await p.fill('#tEmail', 'sara@example.com'); await p.click('#tBtn');
        if (await p.waitForSelector('#cPriv', { timeout: 4000 }).catch(() => null)) { await p.check('#cPriv'); await p.click('#cSave'); }
        await p.waitForFunction(() => /for the center’s Host Admins/.test(document.getElementById('srmBody')?.textContent || '') && !document.getElementById('srmSign'), null, { timeout: 15000 });
        assert.equal(await p.$('.srm-tabs'), null);
      } finally { await ctx.close(); }
    }
    // admin: a person's Host Admins, and Assign Host Admins on People
    {
      const { p, ctx, errors } = await page(DESKTOP);
      try {
        await p.goto(ADMIN + '/', { waitUntil: 'networkidle' }); await p.waitForSelector('#tEmail', { timeout: 15000 });
        await p.fill('#tEmail', 'owner@example.com'); await p.click('#tBtn');
        await p.waitForFunction(() => !document.getElementById('tEmail'), null, { timeout: 15000 }).catch(() => {});
        await p.goto(ADMIN + '/#person/' + encodeURIComponent(priya.userId));
        await p.waitForFunction(() => /Change/.test(document.getElementById('pHosts')?.textContent || ''), null, { timeout: 15000 });
        assert.match(await p.textContent('#pHosts'), /host/i, 'the Host Admin is listed');
        await p.goto(ADMIN + '/#people'); await p.waitForSelector('#pHostsBtn', { timeout: 15000 });
        await p.click('#pHostsBtn'); await p.waitForSelector('#pPickBar');
        await p.waitForSelector('[data-pick]', { timeout: 10000 });
        assert.ok(await p.locator('#pHost option[value="host@example.com"]').count());
        await shot(p, 'v048-admin-assign-hosts');
        assert.deepEqual(errors, []);
      } catch (e) { await shot(p, 'FAILED-v048-admin').catch(() => {}); throw e; } finally { await ctx.close(); }
    }
  } finally {
    await api('POST', '/api/admin/hosts/assign', owner, { userIds: mine.map((x) => x.userId), host: 'host@example.com', remove: true });
  }
});

test('[srm] v0.48: the Check in tab (search anyone, check in, undo, add a walk-in); check in and History from a seeker card; Possible duplicates in admin', async () => {
  const api = (method, p, tok, body) => fetch(srv.base + p, { method, headers: { 'Content-Type': 'application/json', Origin: SITE, ...(tok ? { Authorization: 'Bearer ' + tok } : {}) }, body: body && JSON.stringify(body) }).then((r) => r.json());
  const tok = async (email, name) => (await api('POST', '/api/session', null, { provider: 'dev', email, name })).token;
  const owner = await tok('owner@example.com', 'Arvind Owner'), t = Date.now(), H = 3600000;
  const ev = (await api('POST', '/api/admin/events', owner, { title: 'Door check-in (v048)', kind: 'satsang', access: 'public', format: 'in_person', startsAt: t - H, endsAt: t + H, timezone: 'America/Chicago' })).event;
  const people = (await api('GET', '/api/admin/journey', owner)).people;
  const omar = people.find((x) => x.email === 'omar@example.com'), mark = people.find((x) => x.email === 'mark@example.com');
  await api('POST', '/api/admin/hosts/assign', owner, { userIds: [mark.userId], host: 'host@example.com' });
  await api('POST', '/api/srm/contacts', owner, { userId: mark.userId, via: 'email', note: 'Asked about the Sunday program' });
  const d1 = await tok('dup.one.v048@example.com', 'Riya Twin'), d2 = await tok('dup.two.v048@example.com', 'Riya Twin'); void d1; void d2;
  try {
    const { p, ctx, errors } = await page(PHONE);
    try {
      await p.goto(SITE + '/srm/', { waitUntil: 'networkidle' });
      await p.click('#srmSign'); await p.waitForSelector('#tEmail', { timeout: 15000 }); await p.fill('#tEmail', 'host@example.com'); await p.click('#tBtn');
      if (await p.waitForSelector('#cPriv', { timeout: 4000 }).catch(() => null)) { await p.check('#cPriv'); await p.click('#cSave'); }
      await p.waitForSelector('.srm-tabs', { timeout: 15000 });
      // Check in tab: anyone
      await p.goto(SITE + '/srm/#checkin'); await p.waitForSelector('#ciEv', { timeout: 15000 });
      await p.selectOption('#ciEv', ev.id);
      await p.fill('#ciQ', 'omar'); await p.waitForSelector('#ciL .srm-ev', { timeout: 10000 });
      const row = p.locator('#ciL .srm-ev', { hasText: omar.name });
      assert.match(await row.textContent(), /om•••@example\.com/, 'only part of the email');
      await row.locator('button').click(); await row.locator('.srm-done').waitFor({ timeout: 10000 });
      await row.locator('[data-undo]').click(); await row.locator('button', { hasText: 'Check in' }).waitFor({ timeout: 10000 });
      await row.locator('button', { hasText: 'Check in' }).click(); await row.locator('.srm-done').waitFor({ timeout: 10000 });
      await shot(p, 'v048-srm-checkin-tab');
      // a walk-in
      await p.click('.srm-add summary'); await p.fill('#ciN', 'Walk In Door'); await p.fill('#ciE', 'walkin.door.v048@example.com'); await p.click('#ciAdd');
      await p.waitForFunction(() => /Walk In Door/.test(document.getElementById('ciL')?.textContent || '') && /Checked in/.test(document.getElementById('ciL').textContent), null, { timeout: 10000 });
      // seeker card: check in + history
      await p.goto(SITE + '/srm/#seekers'); await p.waitForSelector('.srm-seeker', { timeout: 15000 });
      const card = p.locator('.srm-seeker', { hasText: mark.name });
      await card.locator('[data-hist]').click();
      await card.locator('.srm-hist').waitFor({ timeout: 10000 });
      assert.match(await card.locator('.srm-hist').textContent(), /Asked about the Sunday program/);
      await card.locator('[data-ci]').click();
      const evRow = card.locator('.srm-ev', { hasText: 'Door check-in (v048)' });
      await evRow.locator('button').click(); await evRow.locator('.srm-done').waitFor({ timeout: 10000 });
      // noting a contact with a note
      await card.locator('[data-via="email"]').evaluate((a) => a.addEventListener('click', (e) => e.preventDefault()));
      await card.locator('[data-via="email"]').click();
      if (await card.locator('[data-anyway]').isVisible().catch(() => false)) await card.locator('[data-anyway]').click();
      await card.locator('.srm-note').fill('Checked in at the door; very welcome');
      await card.locator('[data-yes]').click();
      await p.waitForFunction(() => /by you \(email\)/.test(document.body.textContent), null, { timeout: 10000 });
      await shot(p, 'v048-srm-seeker-card');
      assert.deepEqual(errors, []);
    } catch (e) { await shot(p, 'FAILED-v048b-srm').catch(() => {}); throw e; } finally { await ctx.close(); }
    const hist = (await api('GET', `/api/srm/contacts?userId=${encodeURIComponent(mark.userId)}`, owner)).contacts;
    assert.ok(hist.some((x) => x.note === 'Checked in at the door; very welcome'));
    // admin: Possible duplicates
    {
      const { p, ctx, errors } = await page(DESKTOP);
      try {
        await p.goto(ADMIN + '/', { waitUntil: 'networkidle' }); await p.waitForSelector('#tEmail', { timeout: 15000 });
        await p.fill('#tEmail', 'owner@example.com'); await p.click('#tBtn');
        await p.waitForFunction(() => !document.getElementById('tEmail'), null, { timeout: 15000 }).catch(() => {});
        await p.goto(ADMIN + '/#people'); await p.waitForSelector('#pDupBtn', { timeout: 15000 });
        await p.click('#pDupBtn'); await p.waitForSelector('.dup-row', { timeout: 10000 });
        const pr = p.locator('.dup-row', { hasText: 'Riya Twin' });
        assert.equal(await pr.locator('[data-keep]').count(), 2, 'a Super Admin can merge either way');
        await shot(p, 'v048-admin-duplicates');
        await pr.locator('[data-not]').click();
        await p.waitForFunction(() => !/Riya Twin/.test(document.getElementById('dupL')?.textContent || ''), null, { timeout: 10000 });
        assert.deepEqual(errors, []);
      } catch (e) { await shot(p, 'FAILED-v048b-admin').catch(() => {}); throw e; } finally { await ctx.close(); }
    }
  } finally {
    await api('POST', '/api/admin/hosts/assign', owner, { userIds: [mark.userId], host: 'host@example.com', remove: true });
    await api('DELETE', `/api/admin/events/${ev.id}`, owner);
  }
});

test('[release] v0.49: What’s new per tool — Copilot card once after an update and its own sheet; sosmn.org lists only the site; SRM tab; the admin master log', async () => {
  // v0.50: the newest released version comes from the built lists, so this test doesn't need changing at each release
  const newest = async (f) => (await (await fetch(SITE + '/whats-new/' + f)).json()).releases[0].label.replace(/\./g, '\\.');
  const CP = new RegExp(await newest('copilot.json')), SR = new RegExp(await newest('srm.json'));
  {
    const { p, ctx, errors } = await page(PHONE);
    try {
      await signInCopilot(p, 'wn' + (++seq) + '@example.com');
      await p.waitForTimeout(1200);
      assert.equal(await p.locator('#wnCard .wn-card').count(), 0, 'no card on a first visit');
      // someone who used an earlier version
      await p.evaluate(() => localStorage.setItem('meditation-copilot:whatsnew-seen', JSON.stringify('0.40.0')));
      await p.reload({ waitUntil: 'networkidle' });
      await p.waitForSelector('#wnCard .wn-card', { timeout: 10000 });
      assert.match(await p.textContent('#wnCard'), new RegExp('New in Copilot\\s*' + CP.source));
      assert.ok(await p.locator('#wnCard li').count() <= 3, 'three lines at most');
      await shot(p, 'v049-copilot-card');
      await p.click('#wnAll'); await p.waitForSelector('#wnDlg[open] .wn-rel', { timeout: 10000 });
      const rels = await p.$$eval('#wnDlg .wn-rel h3', (l) => l.map((h) => h.textContent));
      assert.ok(rels.length >= 5 && CP.test(rels[0]) && rels.some((x) => /v0\.16 – v0\.24/.test(x)), rels.join(' | '));
      assert.doesNotMatch(await p.textContent('#wnDlg'), /Host Admin|admin:|Seva Portal/, 'only Copilot');
      await shot(p, 'v049-copilot-sheet');
      await p.click('#wnClose');
      await p.reload({ waitUntil: 'networkidle' }); await p.waitForTimeout(1200);
      assert.equal(await p.locator('#wnCard .wn-card').count(), 0, 'shown once');
      // Account → What's new
      await p.goto(SITE + '/copilot/#account'); await p.waitForSelector('#cpWhatsNew', { state: 'attached', timeout: 10000 });
      await p.evaluate(() => document.getElementById('cpWhatsNew').click());
      await p.waitForSelector('#wnDlg[open] .wn-rel', { timeout: 10000 });
      assert.deepEqual(errors, []);
    } catch (e) { await shot(p, 'FAILED-v049-copilot').catch(() => {}); throw e; } finally { await ctx.close(); }
  }
  {
    const { p, ctx } = await page(DESKTOP);
    try {
      await p.goto(SITE + '/whats-new/', { waitUntil: 'networkidle' });
      const t = await p.textContent('main');
      assert.match(t, /What’s new on sosmn\.org/); assert.match(t, /v0\.27 – v0\.30/); assert.match(t, /Seva Portal/);
      assert.doesNotMatch(t, /My seekers at sosmn\.org\/srm|21-Day Foundation|Host Admins/, 'no Copilot or SRM lines');
      await shot(p, 'v049-site-whats-new');
      await p.goto(ADMIN + '/whats-new.html', { waitUntil: 'networkidle' });
      assert.match(await p.textContent('body'), /Public What’s new before v0\.49/);
      const srm = await (await fetch(SITE + '/whats-new/srm.json')).json();
      assert.deepEqual(srm.releases.map((r) => r.label).slice(-2), ['v0.48', 'v0.47'], 'SRM starts at v0.47 (releases before it had nothing for SRM)');
    } finally { await ctx.close(); }
  }
  {
    const { p, ctx, errors } = await page(PHONE);
    try {
      await p.goto(SITE + '/srm/#new', { waitUntil: 'networkidle' });
      await p.click('#srmSign'); await p.waitForSelector('#tEmail', { timeout: 15000 }); await p.fill('#tEmail', 'host@example.com'); await p.click('#tBtn');
      if (await p.waitForSelector('#cPriv', { timeout: 4000 }).catch(() => null)) { await p.check('#cPriv'); await p.click('#cSave'); }
      await p.waitForFunction((src) => /What’s new for Host Admins/.test(document.getElementById('srmNew')?.textContent || '') && new RegExp(src).test(document.getElementById('srmNew').textContent), SR.source, { timeout: 15000 });
      await shot(p, 'v049-srm-whats-new');
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  }
});

test('[admin] v0.49: Settings → Message templates: edit, preview, reset; Follow-ups use the short text for Text and WhatsApp', async () => {
  const api = (method, p, tok, body) => fetch(srv.base + p, { method, headers: { 'Content-Type': 'application/json', Origin: ADMIN, ...(tok ? { Authorization: 'Bearer ' + tok } : {}) }, body: body && JSON.stringify(body) }).then((r) => r.json());
  const owner = (await api('POST', '/api/session', null, { provider: 'dev', email: 'owner@example.com', name: 'Arvind Owner' })).token;
  const { p, ctx, errors } = await page(DESKTOP);
  try {
    await p.goto(ADMIN + '/', { waitUntil: 'networkidle' }); await p.waitForSelector('#tEmail', { timeout: 15000 });
    await p.fill('#tEmail', 'owner@example.com'); await p.click('#tBtn');
    await p.waitForFunction(() => !document.getElementById('tEmail'), null, { timeout: 15000 }).catch(() => {});
    await p.goto(ADMIN + '/#settings'); await p.waitForSelector('a[href="#templates"]', { timeout: 15000 });
    await p.click('a[href="#templates"]'); await p.waitForSelector('.tpl[data-k="first_rsvp"]', { timeout: 15000 });
    assert.equal(await p.locator('.tpl').count(), 10, 'ten templates');
    const c = p.locator('.tpl[data-k="first_rsvp"]');
    assert.match(await c.locator('[data-f="body"]').inputValue(), /about 5 minutes early[\s\S]*https:\/\/sosmn\.org\/about\//);
    await c.locator('[data-f="subject"]').fill('See you on {program date}, {first name}');
    await c.locator('[data-prev]').click();
    assert.match(await c.locator('.tpl-prev').textContent(), /Subject: See you on \w+day, \w+ \d+, Priya/);
    await shot(p, 'v049-admin-templates');
    await c.locator('[data-save]').click();
    await p.waitForFunction(() => /edited/.test(document.querySelector('.tpl[data-k="first_rsvp"] .sec-head')?.textContent || ''), null, { timeout: 10000 });
    assert.equal((await api('GET', '/api/srm/templates', owner)).templates.first_rsvp.subject, 'See you on {program date}, {first name}');
    await p.locator('.tpl[data-k="first_rsvp"] [data-reset]').click();
    await p.waitForFunction(() => /starting text/.test(document.querySelector('.tpl[data-k="first_rsvp"] .sec-head')?.textContent || ''), null, { timeout: 10000 });
    // Follow-ups: Text and WhatsApp carry the short version
    await p.goto(ADMIN + '/#followups'); await p.waitForSelector('.fu-row', { timeout: 15000 });
    const sms = await p.$$eval('.fu-row [data-act="sms"]', (l) => l.map((a) => decodeURIComponent(a.getAttribute('href'))));
    for (const h of sms) assert.ok(h.length < 700 && /SOS Minneapolis Meditation Center$/.test(h), h);
    assert.deepEqual(errors, []);
  } catch (e) { await shot(p, 'FAILED-v049-templates').catch(() => {}); throw e; } finally { await ctx.close(); }
});

test('[site] v0.50.1: the holiday greeting shows on Home and on Copilot’s Today, and is gone after Jan 1', async () => {
  const at = async (time, opts) => {
    const { p, ctx, errors } = await page(opts);
    await p.clock.setFixedTime(new Date(time));
    await p.goto(SITE + '/', { waitUntil: 'networkidle' });
    const site = await p.locator('#holiday').innerText();
    const wide = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    await p.goto(SITE + '/copilot/', { waitUntil: 'networkidle' });
    const copilot = await p.locator('#v-home #holiday').textContent();
    assert.deepEqual(errors, []); await ctx.close();
    return { site, copilot, wide };
  };
  const last = await at('2027-01-01T23:59:00-06:00', PHONE);
  assert.match(last.site, /Merry Christmas and Happy Holidays/); assert.match(last.copilot, /Merry Christmas and Happy Holidays/);
  assert.equal(last.wide, false, 'the page does not scroll sideways');
  const after = await at('2027-01-02T00:00:00-06:00', DESKTOP);
  assert.equal(after.site, ''); assert.equal(after.copilot, '');
});
