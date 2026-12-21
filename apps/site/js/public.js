/* sosmn.org/public/calendar/ and /public/event/ — public programs only, for sharing outside sosmn.org (v0.28).
 * A thin header with no menu, no sign-in, no counts or favorites. People RSVP and check in with an email
 * (v0.38: no code needed to check in). Links stay inside /public/. v0.35: these are the pages search engines list
 * (visitors without a pass are sent here from /calendar/ and /event/: see deploy/site/index.js).
 */
(function () {
  'use strict';
  var S = window.SOS, T = window.SOS_TYPES, $ = function (id) { return document.getElementById(id); }, esc = S.esc, TZ = 'America/Chicago';
  var box = $('pubBody'), page = document.body.dataset.page;
  var FREE = '<span class="tag free">FREE</span>';
  var KEY = 'sosmn:public-me';   // name, email, phone and ZIP, remembered on this device only, to fill the forms next time

  function fmt(ms, o) { o = o || {}; o.timeZone = TZ; return new Intl.DateTimeFormat('en-US', o).format(new Date(ms)); }
  // v0.45: in-person events in center time ("CT" when the visitor is elsewhere), online events in the visitor's time; short times
  function fmtE(e, ms, o) { return new Intl.DateTimeFormat('en-US', Object.assign({ timeZone: e.format === 'online' ? undefined : TZ }, o)).format(new Date(ms)); }
  function when(e) {
    var st = function (ms) { return fmtE(e, ms, { hour: 'numeric', minute: '2-digit' }).replace(/:00(?=\s?[AP]M)/, ''); }, a = st(e.startsAt), z = st(e.endsAt);
    var m1 = /\s?([AP]M)$/.exec(a), m2 = /\s?([AP]M)$/.exec(z), away = false;
    try { away = Intl.DateTimeFormat().resolvedOptions().timeZone !== TZ; } catch (x) {}
    return fmtE(e, e.startsAt, { weekday: 'short', month: 'short', day: 'numeric' }) + ' · ' + (m1 && m2 && m1[1] === m2[1] ? a.slice(0, m1.index) : a) + '–' + z + (e.format !== 'online' && away ? ' CT' : '');
  }
  function where(e) { return e.format === 'online' ? 'Online' : e.format === 'hybrid' ? 'In person and online' : 'In person'; }
  function flyer(e, size) { return e.flyerId ? S.CFG.apiBase + '/api/flyers/' + encodeURIComponent(e.flyerId) + (size ? '?size=' + (size === true ? 'thumb' : size) : '') : null; }   // size: true/'thumb' (320 px), 'medium' (800 px), none = full (1600 px)
  function toast(m) { var t = $('toast'); t.textContent = m; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(function () { t.hidden = true; }, 4000); }
  function get() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } }
  function put(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) {} }
  // Calls without a sign-in, even if this browser is signed in on sosmn.org
  function call(method, path, body) {
    return fetch(S.CFG.apiBase + path, { method: method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) { var e = new Error(j.error || 'Something went wrong. Please try again.'); e.status = r.status; throw e; } return j; }); });
  }
  function fail(x) { box.innerHTML = '<div class="card empty"><p>' + esc(x.status === 404 ? 'This program isn’t available. It may have been removed.' : x.message) + '</p><a class="btn btn-primary" href="/public/calendar/">See upcoming programs</a></div>'; }

  /* ---------- calendar: upcoming public programs, as a list ---------- */
  function calendar() {
    call('GET', '/api/public/events').then(function (j) {
      var t = Date.now(), list = j.events.filter(function (e) { return e.endsAt > t; }), last = '';
      box.innerHTML = '<div class="sec-head page-head"><h1>Upcoming programs</h1></div><p class="muted">All programs are free of charge. Everyone is welcome.</p>' +
        (list.length ? list.map(function (e) {
          var d = fmt(e.startsAt, { weekday: 'long', month: 'long', day: 'numeric' }), head = d !== last ? '<h2 class="pub-day">' + esc(d) + '</h2>' : '';
          last = d;
          return head + '<a class="card pub-ev" href="/public/event/?id=' + encodeURIComponent(e.id) + '">' + T.thumb(e, flyer(e, true), 52) +
            // v0.40: day and time first, then the title, then what kind of event and where (one "free" line sits above the list)
            '<span class="pub-ev-body"><span class="ev-lead">' + esc(when(e)) + '</span><b class="ev-title">' + esc(e.title) + '</b>' +
            '<span class="ev-meta-line">' + T.ui(e.format === 'online' ? 'monitor' : 'pin', 14) + ' ' + esc(T.label(e.kind)) + ' · ' + esc(where(e)) + '</span>' +
            (e.status === 'cancelled' ? '<span class="tag cx">Cancelled</span>' : '<span class="pub-more">Details and RSVP ›</span>') + '</span></a>';
        }).join('') : '<div class="card empty"><p>No programs are scheduled right now. Please check back soon.</p></div>');
    }).catch(fail);
  }

  /* ---------- one program: details, RSVP and check-in with an email ---------- */
  function event() {
    var id = new URLSearchParams(location.search).get('id');
    if (!id) return fail({ status: 404 });
    call('GET', '/api/public/events/' + encodeURIComponent(id)).then(function (j) {
      var e = j.event, img = flyer(e, 'medium'), big = flyer(e), t = Date.now(), cx = e.status === 'cancelled', past = e.endsAt < t, ck = j.checkin;
      var open = !cx && t >= ck.opensAt && t <= ck.closesAt;
      var mapQ = encodeURIComponent(e.address || e.venue || '4054 Van Buren St NE, Columbia Heights, MN 55421');
      document.title = e.title + ' · Science of Spirituality Minneapolis Meditation Center';
      var me = get();
      var who = '<div class="grid2"><div><label class="field" for="pName">Your name</label><input class="input" id="pName" autocomplete="name" maxlength="80" value="' + esc(me.name || '') + '"></div>' +
        '<div><label class="field" for="pEmail">Email</label><input class="input" id="pEmail" type="email" autocomplete="email" value="' + esc(me.email || '') + '"></div></div>';
      var html = '<p class="crumbs"><a href="/public/calendar/">‹ All upcoming programs</a></p>' +
        '<article class="card ev-page">' + (img ? '<a class="ev-flyer" href="' + esc(big) + '" target="_blank" rel="noopener" title="Open the full flyer"><img src="' + esc(img) + '" alt="Program flyer"></a>' : '') +
        '<div class="ev-page-body"><div class="ev-type">' + T.icon(e.kind, 40) + '<p class="kicker">' + esc(T.label(e.kind)) + ' · ' + esc(where(e)) + (e.repeats ? ' · repeats ' + esc(e.repeats) : '') + '</p></div>' +
        '<h1>' + esc(e.title) + '</h1>' + (cx ? '<p class="notice warn"><b>This program was cancelled.</b></p>' : '') +
        '<p class="free-line">' + FREE + ' <span>This program is free of charge, like all our programs. No registration fee, no donations expected.</span></p>' +
        '<p class="ev-when big">' + T.ui('calendar', 18) + ' ' + esc(fmtE(e, e.startsAt, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })) + '<br>' + T.ui('clock', 18) + ' ' +
          esc(fmtE(e, e.startsAt, { hour: 'numeric', minute: '2-digit' }) + ' – ' + fmtE(e, e.endsAt, { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })) + '</p>' +
        (e.format !== 'online' ? '<p class="ev-where">' + T.ui('pin', 18) + ' <b>' + esc(e.venue || 'Minneapolis Meditation Center') + '</b>' + (e.address ? '<br>' + esc(e.address) : '') +
          ' · <a href="https://www.google.com/maps/search/?api=1&query=' + mapQ + '" target="_blank" rel="noopener">Map ↗</a></p>' : '') +
        (e.description ? '<div class="ev-desc-full">' + esc(e.description).replace(/\n/g, '<br>') + '</div>' : '') +
        (e.format !== 'online' ? '<p class="ev-kids">' + (e.children ? T.ui('kids', 18) + ' <b>Children’s program available.</b> Children are welcome in their own program during this event.'
          : T.ui('kids', 18) + ' No separate children’s program at this event. Parents, please keep children with you.') + '</p>' +
          '<p class="small muted">The center is monitored by video for safety and security, and photos and video may be taken at programs (<a href="/privacy/#photos" target="_blank" rel="noopener">privacy notice</a>).</p>' : '') +
        '</div></article>';
      // RSVP
      if (!cx && !past) html += '<section class="card" aria-labelledby="rsvpH"><div class="rsvp-head"><h2 id="rsvpH">Will you join?</h2><span class="rsvp-saved" id="pSaved" hidden><span aria-hidden="true">✓</span> Saved</span></div>' +
        '<form id="pRsvp" novalidate>' + who +
        '<div class="grid2"><div><label class="field" for="pPhone">Mobile phone <span class="muted">(optional)</span></label><input class="input" id="pPhone" type="tel" autocomplete="tel" value="' + esc(me.phone || '') + '"></div>' +
        '<div><label class="field" for="pZip">ZIP code <span class="muted">(optional)</span></label><input class="input" id="pZip" inputmode="numeric" autocomplete="postal-code" maxlength="10" value="' + esc(me.zip || '') + '"></div></div>' +
        '<label class="check small priv-agree"><input type="checkbox" id="pPriv"' + (me.privacyVersion === 2 ? ' checked' : '') + '> <span>I have read the <a href="/privacy/" target="_blank" rel="noopener">privacy notice</a>, including <a href="/privacy/#photos" target="_blank" rel="noopener">photos and video at center programs</a>.</span></label>' +
        '<div class="rsvp" role="group" aria-label="RSVP">' + [['going', 'Going'], ['maybe', 'Tentative'], ['no', 'Declined']].map(function (o) {
          return '<button type="button" class="rsvp-btn" data-st="' + o[0] + '" aria-pressed="false">' + o[1] + '</button>'; }).join('') + '</div>' +
        '<div class="guests" id="pGuestsRow" hidden><span>Bringing anyone? <small class="muted">family or friends, not counting you</small></span>' +
          '<span class="stepper"><button type="button" class="step" data-g="-1" aria-label="One fewer guest">−</button><b id="pGuests" aria-live="polite">0</b><button type="button" class="step" data-g="1" aria-label="One more guest">+</button></span></div>' +
        '<label class="check small"><input type="checkbox" id="pNoMsg"> Please don’t send me any messages from the center</label>' +
        '<input class="pub-hp" id="pWeb" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">' +
        '<p class="error" id="pErr"></p><p class="small muted" id="pNote">To change your answer later, come back to this page and choose again with the same email.</p>' +
        '<p class="small muted">' + T.ui('lock', 14) + ' We use your details only for center programs. They are kept confidential by the center’s volunteers and never shared. <a href="/privacy/" target="_blank" rel="noopener">Privacy notice</a></p></form></section>';
      // Check-in
      if (!cx && !(past && t > ck.closesAt)) html += '<section class="card" aria-labelledby="ckH"><h2 id="ckH">Check in</h2>' +
        (open ? '<form id="pCk" novalidate><p class="small">' + (e.format === 'online' ? 'Joining online? Enter your name and email to check in and get the link.' : e.format === 'hybrid' ? 'Enter your name and email to check in, at the center or online.' : 'At the center? Enter your name and email to check in.') + '</p>' + who.replace(/pName/g, 'cName').replace(/pEmail/g, 'cEmail') +
          // v0.38: no check-in code needed; a hybrid event asks where you are
          (e.format === 'hybrid' ? '<fieldset class="ck-where"><legend class="small">Where are you?</legend><label><input type="radio" name="cWhere" value="center" checked> At the center</label> <label><input type="radio" name="cWhere" value="online"> Joining online</label></fieldset>' : '') +
          '<input class="pub-hp" id="cWeb" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">' +
          '<p class="error" id="cErr"></p><button class="btn btn-primary" type="submit">Check in</button></form><div id="cDone"></div>'
          : '<p class="small muted">Check-in opens 1 hour before the start, ' + esc(fmt(ck.opensAt, { weekday: 'short', hour: 'numeric', minute: '2-digit' })) + '.</p>') + '</section>';
      box.innerHTML = html;
      bindRsvp(e); bindCheckin(e);
    }).catch(fail);
  }
  function details(pre) {
    var v = { name: $(pre + 'Name').value.trim(), email: $(pre + 'Email').value.trim() };
    if (!v.name) return 'Please enter your name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) return 'Please enter a valid email address.';
    return v;
  }
  function bindRsvp(e) {
    if (!$('pRsvp')) return;
    var guests = 0, st = null;
    var paint = function () { box.querySelectorAll('[data-st]').forEach(function (b) { b.classList.toggle('on', b.dataset.st === st); b.setAttribute('aria-pressed', b.dataset.st === st); });
      $('pGuestsRow').hidden = !(st === 'going' || st === 'maybe'); $('pGuests').textContent = guests; };
    var send = function () {
      var v = details('p'); $('pErr').textContent = '';
      if (typeof v === 'string') { $('pErr').textContent = v; $('pSaved').hidden = true; return; }
      v.phone = $('pPhone').value.trim(); v.zip = $('pZip').value.trim();
      if (!$('pPriv').checked) { $('pErr').textContent = 'Please tick that you have read the privacy notice.'; $('pSaved').hidden = true; return; }
      v.privacyVersion = 2;
      call('POST', '/api/public/events/' + encodeURIComponent(e.id) + '/rsvp', { name: v.name, email: v.email, phone: v.phone, zip: v.zip, status: st, guests: guests, noMessages: $('pNoMsg').checked, privacyAgree: true, website: $('pWeb').value })
        .then(function () { put(v); $('pSaved').hidden = false; toast(st === 'no' ? 'Thanks for letting us know.' : 'Thank you! We look forward to seeing you. 🙏'); })
        .catch(function (x) { $('pSaved').hidden = true; $('pErr').textContent = x.message; });
    };
    box.querySelectorAll('[data-st]').forEach(function (b) { b.onclick = function () { st = b.dataset.st; if (st === 'no') guests = 0; paint(); send(); }; });
    box.querySelectorAll('[data-g]').forEach(function (b) { b.onclick = function () { guests = Math.max(0, Math.min(20, guests + Number(b.dataset.g))); paint(); if (st) send(); }; });
  }
  function bindCheckin(e) {
    if (!$('pCk')) return;
    $('pCk').onsubmit = function (ev) {
      ev.preventDefault();
      var v = details('c'); $('cErr').textContent = '';
      if (typeof v === 'string') { $('cErr').textContent = v; return; }
      var w = document.querySelector('input[name="cWhere"]:checked'), where = e.format === 'online' ? 'online' : e.format === 'hybrid' && w ? w.value : 'center';
      call('POST', '/api/public/events/' + encodeURIComponent(e.id) + '/checkin', { name: v.name, email: v.email, where: where, website: $('cWeb').value }).then(function (j) {
        var m = get(); m.name = v.name; m.email = v.email; put(m);
        $('pCk').hidden = true;
        $('cDone').innerHTML = '<p class="notice ok"><b>✓ You’re checked in.</b> Welcome! 🙏</p>' +
          (j.onlineUrl ? '<p><a class="btn btn-primary" href="' + esc(j.onlineUrl) + '" target="_blank" rel="noopener">Join online ↗</a></p>' : '');
      }).catch(function (x) { $('cErr').textContent = x.message; });
    };
  }

  // The footer's map link and year
  var mp = $('pubMap'); if (mp) mp.href = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(mp.dataset.addr);
  document.querySelectorAll('[data-this-year]').forEach(function (s) { s.textContent = new Date().getFullYear(); });
  if (page === 'public-calendar') calendar(); else event();
  // v0.35: someone signed in on sosmn.org can open the full calendar or event page (RSVPs, favorites, check-in with their account)
  if (S.valid() && box && box.parentNode) {
    var full = location.pathname.replace(/^\/public/, '') + location.search, n = document.createElement('p');
    n.className = 'small pub-full'; n.innerHTML = 'You’re signed in. <a href="' + esc(full) + '">Open the full ' + (page === 'public-calendar' ? 'calendar' : 'event page') + ' →</a>';
    box.parentNode.insertBefore(n, box);
  }
})();
