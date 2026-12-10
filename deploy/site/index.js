/* sosmn.org — the door (v0.35). Runs before the Home page, the calendar and event pages only (run_worker_first in wrangler.toml);
 * every other page (Copilot, News, Seva, SMiLE, check-in, the public pages…) is served directly, as before.
 *
 *   demo.sosmn.org/…        gives this browser a "pass" (a cookie for all of sosmn.org, 30 days) and opens the same page on sosmn.org
 *   sosmn.org/ (Home)        with a pass: the Home page. Without: a 3-second page that goes to the center's page on sos.org,
 *                            with a button "Go to demo.sosmn.org". Search engines are sent to sos.org.
 *   /calendar/, /event/      with a pass: as before. Without: the public calendar and event pages (/public/…), which search engines list.
 *                            Check-in links (?code=) and invitation links (?ref=invite) always open the page (an invitation also gives a pass).
 *   www.sosmn.org            forwards to sosmn.org (then as above).
 *
 * People already signed in on sosmn.org get a pass automatically (js/auth.js sets it; the 3-second page checks too).
 * DOOR: "on" (production), "preview" (test: only with ?door=1; "?enter=1" plays the part of demo.sosmn.org), anything else: off.
 */
export const SOS_PAGE = 'https://sos.org/location/Minneapolis';
export const DEMO_HOST = 'demo.sosmn.org';
export const PASS = 'sosmn_stay';                 // the cookie name used before v0.35 for "Stay on sosmn.org": those visitors keep their pass
const PASS_DAYS = 30;
const BOTS = /bot|crawler|spider|slurp|bingpreview|facebookexternalhit|linkedinbot|embedly|whatsapp|telegrambot|discordbot|applebot|duckduck|yandex|baidu|lighthouse|pagespeed/i;
const SESSION_KEY = 'meditation-copilot:events-session';

const passCookie = (host) => `${PASS}=1; Max-Age=${PASS_DAYS * 86400}; Path=/; Secure; SameSite=Lax` + (/(^|\.)sosmn\.org$/.test(host) ? '; Domain=sosmn.org' : '');
function redirect(to, status = 302, pass) {
  const res = new Response(null, { status, headers: { Location: to, 'Cache-Control': 'private, no-store' } });
  if (pass) res.headers.append('Set-Cookie', passCookie(pass));
  return res;
}
async function serve(env, request, passHost) {
  const r = await env.ASSETS.fetch(request);
  if (!passHost) return r;
  const res = new Response(r.body, r); res.headers.append('Set-Cookie', passCookie(passHost)); return res;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url), host = url.hostname;
    // demo.sosmn.org: the way in
    if (host === DEMO_HOST) { url.hostname = 'sosmn.org'; return redirect(url.toString(), 302, host); }
    if (host === 'www.sosmn.org') { url.hostname = 'sosmn.org'; return redirect(url.toString(), 301); }
    if (request.method !== 'GET' && request.method !== 'HEAD') return env.ASSETS.fetch(request);

    const preview = env.DOOR === 'preview';
    if (preview && url.searchParams.has('enter')) { url.searchParams.delete('enter'); return redirect(url.pathname + url.search, 302, host); }
    const doorOn = env.DOOR === 'on' || (preview && url.searchParams.has('door'));
    if (!doorOn) return env.ASSETS.fetch(request);

    const hasPass = (request.headers.get('Cookie') || '').split(/;\s*/).includes(PASS + '=1');
    const bot = BOTS.test(request.headers.get('User-Agent') || '');
    const p = url.pathname.replace(/\/index\.html$/, '/');
    const home = p === '/', cal = p === '/calendar' || p === '/calendar/', ev = p === '/event' || p === '/event/';

    // Invitation links: open the page and give a pass. Check-in links: always open (people at the door).
    if (url.searchParams.get('ref') === 'invite') return serve(env, request, host);
    if (ev && url.searchParams.has('code')) return env.ASSETS.fetch(request);
    // Returning from Microsoft sign-in (it comes back to "/" with ?code=&state=): let the page finish signing in
    if (home && url.searchParams.has('code') && url.searchParams.has('state')) return env.ASSETS.fetch(request);

    if (hasPass) return home ? serve(env, request, host) : env.ASSETS.fetch(request);   // renew the pass on each visit to Home
    if (home) return bot ? redirect(SOS_PAGE, 302) : doorPage(preview);
    if (cal) return redirect('/public/calendar/' + (preview ? '?door=1' : ''), bot ? 301 : 302);
    if (ev) {
      const id = url.searchParams.get('id');
      return redirect(id ? '/public/event/?id=' + encodeURIComponent(id) : '/public/calendar/', bot ? 301 : 302);
    }
    return env.ASSETS.fetch(request);
  }
};

// The 3-second page. Someone already signed in on sosmn.org (in this browser) gets a pass and stays.
export function doorPage(preview) {
  const demo = preview ? '/?enter=1' : 'https://' + DEMO_HOST + '/';
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<script>(function(){try{var s=JSON.parse(localStorage.getItem('${SESSION_KEY}')||'null');if(s&&s.token&&s.exp>Date.now()){document.cookie='${PASS}=1; Max-Age=${PASS_DAYS * 86400}; Path=/; Secure; SameSite=Lax'+(/(^|\\.)sosmn\\.org$/.test(location.hostname)?'; Domain=sosmn.org':'');location.replace(location.pathname+location.search.replace(/([?&])door=1&?/,'$1').replace(/[?&]$/,''));window.__in=1;}}catch(e){}})();</script>
<title>Science of Spirituality Minneapolis Meditation Center</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;font-family:Roboto,-apple-system,"Segoe UI",Arial,sans-serif;background:#faf8f3;color:#2b2b2b;padding:20px}
.c{max-width:480px;background:#fff;border:1px solid #e7e3da;border-radius:22px;padding:30px 26px;text-align:center;box-shadow:0 10px 30px rgba(4,58,91,.08)}
h1{font-family:Lusitana,Georgia,serif;color:#043a5b;font-size:1.6rem;margin:12px 0 10px}p{color:#5e6b78;line-height:1.55}
.b{display:inline-block;margin:6px 4px;padding:11px 18px;border-radius:99px;font-weight:700;text-decoration:none}.p{background:#043a5b;color:#fff}.g{border:1px solid #e7e3da;color:#043a5b}
.n{font-family:Georgia,serif;font-size:2rem;color:#968743}@media(prefers-color-scheme:dark){body{background:#07192a;color:#eef3f7}.c{background:#0f2a40;border-color:#214a68}h1{color:#9fc5e4}p{color:#a9bccb}.g{color:#9fc5e4;border-color:#214a68}}</style></head>
<body><main class="c"><div class="n" id="n" aria-hidden="true">3</div>
<h1>Science of Spirituality Minneapolis Meditation Center</h1>
<p>Taking you to the center's page on sos.org.</p>
<p><a class="b p" href="${SOS_PAGE}" id="go">Go to sos.org now</a><a class="b g" href="${demo}" id="demo">Go to ${DEMO_HOST}</a></p></main>
<script>if(!window.__in){var n=3,e=document.getElementById('n'),t=setInterval(function(){if(n>0)e.textContent=--n;if(n===0){clearInterval(t);location.href='${SOS_PAGE}';}},1000);document.getElementById('demo').addEventListener('click',function(){clearInterval(t);});}</script></body></html>`;
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store' } });
}
