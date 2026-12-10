// [site] v0.35: the door — sosmn.org's Home sends visitors to sos.org (3 seconds) unless they came in through demo.sosmn.org (deploy/site/index.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker, { SOS_PAGE } from '../../deploy/site/index.js';

const ASSETS = { fetch: async (req) => new Response('asset:' + new URL(req.url).pathname + new URL(req.url).search, { status: 200, headers: { 'Content-Type': 'text/html' } }) };
const PHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148';
const go = (url, { cookie, ua = PHONE_UA, door = 'on', method = 'GET' } = {}) =>
  worker.fetch(new Request(url, { method, headers: { 'User-Agent': ua, ...(cookie ? { Cookie: cookie } : {}) }, redirect: 'manual' }), { ASSETS, DOOR: door });
const body = async (r) => r.text();

test('[site] door: demo.sosmn.org gives a pass for all of sosmn.org and opens the same page there', async () => {
  let r = await go('https://demo.sosmn.org/');
  assert.equal(r.status, 302); assert.equal(r.headers.get('Location'), 'https://sosmn.org/');
  const c = r.headers.get('Set-Cookie'); assert.match(c, /sosmn_stay=1/); assert.match(c, /Domain=sosmn\.org/); assert.match(c, /Max-Age=2592000/);
  r = await go('https://demo.sosmn.org/event/?id=abc'); assert.equal(r.headers.get('Location'), 'https://sosmn.org/event/?id=abc');
  r = await go('https://www.sosmn.org/calendar/'); assert.equal(r.status, 301); assert.equal(r.headers.get('Location'), 'https://sosmn.org/calendar/');
});

test('[site] door: Home without a pass is the 3-second page to sos.org (with a way to demo.sosmn.org); with a pass it is Home', async () => {
  let r = await go('https://sosmn.org/');
  const h = await body(r);
  assert.match(h, /Taking you to the center's page on sos\.org/); assert.ok(h.includes(SOS_PAGE)); assert.match(h, /href="https:\/\/demo\.sosmn\.org\/"/);
  assert.match(h, /noindex/); assert.match(h, /meditation-copilot:events-session/, 'someone already signed in stays');
  r = await go('https://sosmn.org/', { cookie: 'a=b; sosmn_stay=1' }); assert.equal(await body(r), 'asset:/'); assert.match(r.headers.get('Set-Cookie'), /sosmn_stay=1/, 'the pass is renewed');
  r = await go('https://sosmn.org/index.html'); assert.match(await body(r), /Taking you/);
  r = await go('https://sosmn.org/', { ua: 'Mozilla/5.0 (compatible; Googlebot/2.1)' }); assert.equal(r.status, 302); assert.equal(r.headers.get('Location'), SOS_PAGE, 'search engines go to sos.org');
});

test('[site] door: calendar and event pages without a pass go to the public pages; check-in and invitation links always open', async () => {
  let r = await go('https://sosmn.org/calendar/'); assert.equal(r.status, 302); assert.equal(r.headers.get('Location'), '/public/calendar/');
  r = await go('https://sosmn.org/event/?id=e1'); assert.equal(r.headers.get('Location'), '/public/event/?id=e1');
  r = await go('https://sosmn.org/event/?id=e1', { ua: 'Googlebot/2.1' }); assert.equal(r.status, 301, 'search engines learn the public address');
  r = await go('https://sosmn.org/event/?id=e1&code=1234'); assert.equal(await body(r), 'asset:/event/?id=e1&code=1234', 'the door QR');
  r = await go('https://sosmn.org/event/?id=e1&ref=invite'); assert.equal(r.status, 200); assert.match(r.headers.get('Set-Cookie'), /sosmn_stay=1/, 'an invitation gives a pass');
  r = await go('https://sosmn.org/?ref=invite'); assert.equal(await body(r), 'asset:/?ref=invite');
  r = await go('https://sosmn.org/calendar/', { cookie: 'sosmn_stay=1' }); assert.equal(await body(r), 'asset:/calendar/');
  r = await go('https://sosmn.org/?code=x&state=y'); assert.equal(await body(r), 'asset:/?code=x&state=y', 'back from Microsoft sign-in');
  r = await go('https://sosmn.org/api', { method: 'POST' }); assert.equal(r.status, 200);
});

test('[site] door: test.sosmn.org previews it only with ?door=1; ?enter=1 plays demo.sosmn.org; off elsewhere', async () => {
  let r = await go('https://test.sosmn.org/', { door: 'preview' }); assert.equal(await body(r), 'asset:/');
  r = await go('https://test.sosmn.org/?door=1', { door: 'preview' }); const h = await body(r); assert.match(h, /Taking you/); assert.match(h, /href="\/\?enter=1"/);
  r = await go('https://test.sosmn.org/?enter=1', { door: 'preview' }); assert.equal(r.headers.get('Location'), '/'); assert.match(r.headers.get('Set-Cookie'), /sosmn_stay=1.*Domain=sosmn\.org/);
  r = await go('http://localhost:8000/', { door: 'off' }); assert.equal(await body(r), 'asset:/');
});
