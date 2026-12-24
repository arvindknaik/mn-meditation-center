/* sosmn.org — Science of Spirituality Minneapolis Meditation Center events site.
 * Pages: home (next events), calendar, event (details, RSVP with guests, add to calendar, check-in), checkin (center QR poster).
 */
(function () {
  'use strict';
  var S = window.SOS, esc = S.esc, TZ = 'America/Chicago';
  var $ = function (id) { return document.getElementById(id); };
  var page = document.body.getAttribute('data-page');
  var FORMAT = { in_person: 'In person', online: 'Online', hybrid: 'In person & online' };   // v0.40: words; the line icon comes from fmtIcon()

  /* ---------- small helpers ---------- */
  function fmt(ms, o) { return new Date(ms).toLocaleString('en-US', Object.assign({ timeZone: TZ }, o)); }
  function dayKey(ms) { return fmt(ms, { year: 'numeric', month: '2-digit', day: '2-digit' }); }   // MM/DD/YYYY in center time
  // v0.45: short times, as in Copilot: "Fri, Dec 25 · 7–9 PM", "6:30–7:30 PM", "10:30 AM–12:30 PM"
  // v0.45: in-person (and hybrid) events in center time, with "CT" when the visitor's device is in another time zone;
  // online events in the visitor's own time
  function fmtE(e, ms, o) { return new Date(ms).toLocaleString('en-US', Object.assign({ timeZone: e.format === 'online' ? undefined : TZ }, o)); }
  function awayFromCenter() { try { return Intl.DateTimeFormat().resolvedOptions().timeZone !== TZ; } catch (x) { return false; } }
  function ctMark(e) { return e.format !== 'online' && awayFromCenter() ? ' CT' : ''; }
  function shortTime(e, ms) { return fmtE(e, ms, { hour: 'numeric', minute: '2-digit' }).replace(/:00(?=\s?[AP]M)/, ''); }
  function timeRange(e) {
    var a = shortTime(e, e.startsAt), z = shortTime(e, e.endsAt);
    if (fmtE(e, e.startsAt, { day: 'numeric', month: 'numeric' }) !== fmtE(e, e.endsAt, { day: 'numeric', month: 'numeric' })) return a + '–' + fmtE(e, e.endsAt, { month: 'short', day: 'numeric' }) + ' ' + z + ctMark(e);
    var m1 = /\s?([AP]M)$/.exec(a), m2 = /\s?([AP]M)$/.exec(z);
    return (m1 && m2 && m1[1] === m2[1] ? a.slice(0, m1.index) : a) + '–' + z + ctMark(e);
  }
  function whenText(e) { return fmtE(e, e.startsAt, { weekday: 'short', month: 'short', day: 'numeric' }) + ' · ' + timeRange(e); }
  function flyer(e, size) { return e.flyerId ? S.CFG.apiBase + '/api/flyers/' + encodeURIComponent(e.flyerId) + (size ? '?size=' + (size === true ? 'thumb' : size) : '') : null; }   // size: true/'thumb' (320 px), 'medium' (800 px), none = full (1600 px)
  function toast(msg, ms) {
    var t = $('toast'); if (!t) return;
    t.textContent = msg; t.hidden = false; clearTimeout(toast.t);
    toast.t = setTimeout(function () { t.hidden = true; }, ms || 3200);
  }
  function sheet(html) {
    var d = $('sheet'); $('sheetBody').innerHTML = html;
    if (d.showModal && !d.open) d.showModal();
    return $('sheetBody');
  }
  function closeSheet() { var d = $('sheet'); if (d.open) d.close(); }

  /* ---------- v0.35: links to sos.org are shown as plain text for now (they'll be made clickable again in a later release).
   * Any <a> to sos.org on these pages becomes a <span class="nolink"> with the same text. To turn links back on, set SOS_LINKS = true. ---------- */
  var SOS_LINKS = false;
  var isSos = function (u) { return /^(https?:)?\/\/([\w-]+\.)*sos\.org(\/|$|[?#])/i.test(String(u || '').trim()); };
  function unlinkSos(root) {
    if (SOS_LINKS || !root || !root.querySelectorAll) return;
    root.querySelectorAll('a[href]').forEach(function (a) {
      if (!isSos(a.getAttribute('href'))) return;
      var sp = document.createElement('span'); sp.className = (a.className ? a.className + ' ' : '') + 'nolink'; sp.innerHTML = a.innerHTML.replace(/\s*↗\s*/g, ' ').trim();
      a.parentNode.replaceChild(sp, a);
    });
  }
  S.isSos = isSos; S.unlinkSos = unlinkSos;
  // v0.35: without a pass, links to sosmn.org's Home go to demo.sosmn.org (the way in)
  if (S.homeUrl() !== '/') document.querySelectorAll('a[href="/"]').forEach(function (a) { a.href = S.homeUrl(); });
  unlinkSos(document);
  if (!SOS_LINKS && window.MutationObserver) new MutationObserver(function (ms) { ms.forEach(function (m) { m.addedNodes.forEach(function (n) { if (n.nodeType === 1) { if (n.tagName === 'A') unlinkSos(n.parentNode); else unlinkSos(n); } }); }); })
    .observe(document.documentElement, { childList: true, subtree: true });

  $('sheet').addEventListener('click', function (e) { if (e.target === $('sheet') || e.target.closest('[data-close]')) closeSheet(); });
  function headcount(e) { var n = e.headcount != null ? e.headcount : e.going; return n ? n + ' going' : ''; }
  function badge(e) { return e.status === 'cancelled' ? '<span class="tag cx">Cancelled</span>' : ''; }
  var T = window.SOS_TYPES;
  var FREE = '<span class="tag free">FREE</span>';
  function fmtIcon(e) { return T.ui(e.format === 'online' ? 'monitor' : 'pin', 14); }
  function kicker(e) { return fmtIcon(e) + ' ' + esc([T.label(e.kind), FORMAT[e.format] || '', e.access !== 'public' ? T.AUDIENCE[e.access] : ''].filter(Boolean).join(' · ')); }
  // v0.40: cards lead with the day and time, then the title, then what kind of event and where
  function whenLead(e, timeOnly) { return '<span class="ev-lead">' + esc(timeOnly ? timeRange(e) : whenText(e)) + '</span>'; }
  function metaLine(e) { return '<span class="ev-meta-line">' + (e.hero ? T.ui('star', 14, 'star') + ' Featured · ' : '') + kicker(e) + '</span>'; }

  /* ---------- account: sign-in, contact details ---------- */
  function paintAccount() {
    // v0.45: the same account button as Copilot: the person with a small mark (✓ signed in · ! signed out · ? never signed in
    // on this device), and the first name under it when there is room
    var box = $('acct'), u = S.user(), EVER = 'sosmn:signed-in-before', ever = false;
    try { if (u) localStorage.setItem(EVER, '1'); ever = !!localStorage.getItem(EVER); } catch (e) {}
    var mark = u ? 'ok' : ever ? 'expired' : 'never', first = u ? (u.name || u.email || '').split(' ')[0] : '';
    box.innerHTML = '<button class="acct-icon" id="' + (u ? 'acctBtn' : 'signInBtn') + '" type="button" aria-label="' + (u ? 'Your account: ' + esc(first) : mark === 'expired' ? 'Signed out: sign in again' : 'Sign in') + '" title="' + (u ? 'Signed in' : mark === 'expired' ? 'Signed out: tap to sign in again' : 'Not signed in: tap to sign in') + '">' +
      '<span class="acct-ic" aria-hidden="true">' + T.ui('user', 22) + '<span class="acct-mark mk-' + mark + '">' + ({ ok: '✓', expired: '!', never: '?' })[mark] + '</span></span>' +
      (first ? '<span class="acct-name">' + esc(first) + '</span>' : '') + '</button>';
    if (u) $('acctBtn').onclick = accountSheet; else $('signInBtn').onclick = function () { signIn(); };
  }
  // Sign in, then make sure contact details are confirmed (needed to RSVP and check in). Resolves with the session.
  function signIn(reason) {
    if (S.valid()) return ensureContact();
    S.prepareGoogle().catch(function () {});   // load early so the pop-up isn't blocked
    return new Promise(function (res, rej) {
      var b = sheet('<h2 class="sheet-title">Sign in</h2><p class="small muted">' + esc(reason || 'Sign in to RSVP and check in to events.') + ' We only use your name and email.</p>' +
        '<div class="signin-btns"><button class="btn btn-block prov" id="gBtn" type="button"><span class="g-logo" aria-hidden="true">G</span> Continue with Google</button>' +
        '<button class="btn btn-block prov" id="mBtn" type="button"><span class="m-logo" aria-hidden="true"><i></i><i></i><i></i><i></i></span> Continue with Microsoft</button></div>' +
        (S.isLocal ? '<p class="small"><b>Local test sign-in</b> (this computer only): <input class="input" id="tEmail" placeholder="any email, e.g. priya@example.com" style="margin:6px 0"><button class="btn btn-soft btn-sm" id="tBtn" type="button">Sign in as test user</button></p>' : '') +
        '<p class="error" id="siErr" role="alert"></p><p class="small muted">See our <a href="/privacy/">privacy notice</a>.</p>' +
        '<div class="actions"><button class="btn btn-ghost" data-close type="button">Not now</button></div>');
      $('gBtn').onclick = function () {
        $('siErr').textContent = '';
        S.signInGoogle().then(function () { closeSheet(); return ensureContact(); }).then(res, function (x) { if ($('siErr')) $('siErr').textContent = x.message; });
      };
      $('mBtn').onclick = function () { S.signInMicrosoft(); };
      if ($('tBtn')) $('tBtn').onclick = function () { var e = $('tEmail').value.trim(); if (!e) return; S.signInTest(e, e.split('@')[0]).then(function () { closeSheet(); return ensureContact(); }).then(res, function (x) { if ($('siErr')) $('siErr').textContent = x.message; }); };
      $('sheet').addEventListener('close', function once() { $('sheet').removeEventListener('close', once); if (!S.valid()) rej(new Error('cancelled')); }, { once: true });
    });
  }
  function ensureContact() {
    if (S.contactOk()) return Promise.resolve(S.session());
    return S.refreshMe().catch(function () {}).then(function () {
      if (S.contactOk()) return S.session();
      return contactSheet(true);
    });
  }
  function contactSheet(first) {
    var s = S.session(), c = (s && s.contact) || {}, nm = c.name || (s && s.user && s.user.name) || '';
    return new Promise(function (res, rej) {
      var needPriv = !c.privacyOk;   // v0.31: first sign-in, or the notice changed since they last agreed
      sheet('<h2 class="sheet-title">Your details</h2>' +
        (needPriv && c.confirmedAt ? '<p class="notice small">We’ve updated our privacy notice, including how photos and video are taken at center programs. Please read it and tick the box below.</p>' : '') +
        '<label class="field" for="cName">Your name</label><input class="input" id="cName" autocomplete="name" maxlength="80" value="' + esc(nm) + '">' +
        (c.providerName && c.providerName !== nm ? '<p class="small muted" style="margin:4px 0 0">From ' + (s.provider === 'microsoft' ? 'Microsoft' : 'Google') + ': ' + esc(c.providerName) + '</p>' : '') +
        '<label class="field">Email</label><input class="input" value="' + esc(c.email || (s && s.user && s.user.email) || '') + '" disabled>' +
        '<label class="field" for="cZip">ZIP code <span class="muted">(optional)</span></label><input class="input" id="cZip" inputmode="numeric" autocomplete="postal-code" maxlength="10" placeholder="55421" value="' + esc(c.zip || '') + '">' +
        '<label class="field" for="cPhone">Mobile phone <span class="muted">(optional)</span></label><input class="input" id="cPhone" type="tel" autocomplete="tel" value="' + esc(c.phone || '') + '" placeholder="612-555-0100">' +
        '<label class="check" id="cSmsRow"' + (c.phone ? '' : ' hidden') + '><input type="checkbox" id="cSms"' + (c.smsOk || !c.phone ? ' checked' : '') + '> OK to contact me by text or WhatsApp (event reminders, and now and then a personal note from the center) <span class="muted">(uncheck if you’d rather not)</span></label>' +
        '<label class="check"><input type="checkbox" id="cNoMsg"' + (c.noMessages ? ' checked' : '') + '> Please don’t send me any messages from the center</label>' +
        '<p class="privacy-note small">' + T.ui('lock', 14) + ' <b>Your privacy:</b> we use your details only to share center programs and reminders, and to know roughly where our visitors come from (ZIP code). They are kept confidential by the Minneapolis Center volunteers, never sold or shared, and you can ask us to delete them at any time. <a href="/privacy/">Privacy notice</a></p>' +
        (needPriv ? '<label class="check priv-agree"><input type="checkbox" id="cPriv"> <span>I have read the <a href="/privacy/" target="_blank" rel="noopener">privacy notice</a>, including <a href="/privacy/#photos" target="_blank" rel="noopener">photos and video at center programs</a>.</span></label>' :
          '<p class="small muted">✓ You confirmed reading the privacy notice' + (c.privacyAgreedAt ? ' on ' + esc(new Date(c.privacyAgreedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })) : '') + '.</p>') +
        '<p class="error" id="cErr" role="alert"></p>' +
        '<div class="actions"><button class="btn btn-ghost" data-close type="button">Cancel</button><button class="btn btn-primary" id="cSave" type="button">Save</button></div>');
      // Typing a number ticks the reminders box (people can untick it); clearing the number hides it
      var hadPhone = !!c.phone;
      $('cPhone').addEventListener('input', function () {
        var has = !!this.value.trim(); $('cSmsRow').hidden = !has;
        if (has && !hadPhone && !$('cNoMsg').checked) $('cSms').checked = true;
        hadPhone = has;
      });
      $('cNoMsg').addEventListener('change', function () { if (this.checked) $('cSms').checked = false; });
      $('cSave').onclick = function () {
        var phone = $('cPhone').value.trim() || null;
        if (needPriv && !$('cPriv').checked) { $('cErr').textContent = 'Please tick that you have read the privacy notice.'; return; }
        S.saveContact({ name: $('cName').value.trim(), zip: $('cZip').value.trim() || null, phone: phone, smsOk: !!phone && $('cSms').checked && !$('cNoMsg').checked, noMessages: $('cNoMsg').checked, privacyAgree: needPriv || undefined })
          .then(function () { return S.refreshMe(); }).then(function () { closeSheet(); toast('Saved.'); res(S.session()); }, function (x) { if ($('cErr')) $('cErr').textContent = x.message; });
      };
      $('sheet').addEventListener('close', function once() { if (!S.contactOk()) rej(new Error('cancelled')); }, { once: true });
    });
  }
  function accountSheet() {
    var s = S.session(); if (!s) return;
    sheet('<h2 class="sheet-title">' + esc(s.user.name || 'Your account') + '</h2><p class="small muted">' + esc(s.user.email) + ' · signed in with ' + (s.provider === 'microsoft' ? 'Microsoft' : 'Google') + '</p>' +
      '<div class="stack"><button class="btn btn-ghost btn-block" id="aContact" type="button">Your details</button><a class="btn btn-ghost btn-block" href="/calendar/?mine=1">My events</a>' +
        (S.user() && S.user().isStaff ? '<a class="btn btn-ghost btn-block" href="/srm/">My seekers (SRM)</a>' : '') +   // v0.48
      '<button class="btn btn-ghost btn-block" id="aOut" type="button">Sign out</button></div><div class="actions"><button class="btn btn-ghost" data-close type="button">Close</button></div>');
    $('aContact').onclick = function () { contactSheet(false).catch(function () {}); };
    $('aOut').onclick = function () { S.signOut(); closeSheet(); toast('Signed out.'); if (page === 'event') loadEvent(); else if (page === 'home') loadHome(); };
  }
  S.onChange(paintAccount);
  // v0.48: once a day, note that a signed-in person used sosmn.org ("days active" for their Host Admin; no pages or times are kept)
  function noteVisit() {
    if (!S.valid()) return;
    var d = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' }), k = 'visit:' + (S.user() || {}).id;
    if (S.store.get(k) === d) return;
    S.api('POST', '/api/visit').then(function () { S.store.set(k, d); }, function () {});
  }
  setTimeout(noteVisit, 1500); S.onChange(function () { setTimeout(noteVisit, 1500); });
  S.editContact = function () { return contactSheet(false); };   // used by the welcome page

  /* ---------- data ---------- */
  var cache = null, cacheAt = 0;
  function loadEvents(from, to) {
    return S.api('GET', '/api/events?from=' + from + '&to=' + to).then(function (j) { return j.events || []; });
  }
  function upcoming() {
    if (cache && Date.now() - cacheAt < 60000) return Promise.resolve(cache);
    var t = Date.now();
    return loadEvents(t - 6 * 3600000, t + 180 * 86400000).then(function (ev) { cache = ev; cacheAt = Date.now(); return ev; });
  }

  /* ---------- cards ---------- */
  function myTag(e) {
    if (e.myCheckin) return '<span class="tag ok">✓ Checked in</span>';
    if (e.myRsvp === 'going') return '<span class="tag ok">You\u2019re going' + (e.myGuests ? ' +' + e.myGuests : '') + '</span>';
    if (e.myRsvp === 'maybe') return '<span class="tag">Tentative</span>';
    return '';
  }
  // v0.45: the featured event keeps its big picture and description, with the same RSVP button, short time and labels as the other cards
  function heroCard(e) {
    var img = flyer(e, 'medium'), href = '/event/?id=' + encodeURIComponent(e.id), rs = rsvpOf(e);
    var right = e.status === 'cancelled' ? badge(e) : e.myCheckin ? '<span class="tag ok">✓ Checked in</span>'
      : '<button class="evc-rsvp' + (rs ? ' set rs-' + rs : '') + '" type="button" data-rsvp-ev="' + esc(e.id) + '" aria-haspopup="true">' + (rs ? RSVP_LABEL[rs] + (rs === 'going' ? ' ✓' : '') : 'RSVP') + '</button>';
    return '<div class="card ev-hero">' +
      '<a class="ev-img' + (img ? ' has-img' : '') + '" href="' + href + '">' + (img ? '<img src="' + esc(img) + '" alt="" loading="lazy">' : '<span class="ph" style="--tc:' + T.color(e.kind) + '">' + T.icon(e.kind, 96) + '</span>') + '</a>' +
      '<span class="ev-body"><span class="evh-top"><a class="evh-link" href="' + href + '"><b class="ev-title">' + esc(e.title) + '</b></a>' + right + '</span>' +
      '<span class="evc-meta"><span class="evc-when">' + esc(whenText(e) + countText(e)) + '</span>' + cardTags(e, false) + '</span>' + T.placeLine(e, esc) +
      (e.description ? '<a class="ev-desc" href="' + href + '">' + esc(e.description.slice(0, 220)) + (e.description.length > 220 ? '…' : '') + '</a>' : '') + '</span></div>';
  }
  /* v0.45: the same event card as Copilot: the picture, the title on up to two lines beside the RSVP button, then the day and time
   * with the type, format and audience labels. Recent events: "✓ Checked in", or "Missed" after a Going / Tentative RSVP.
   * timeOnly: under a day heading (calendar), the card shows just the time. */
  var RSVP_LABEL = { going: 'Going', maybe: 'Tentative', no: 'Declined' }, rsvpLocal = {};
  function rsvpOf(e) { return rsvpLocal[e.id] !== undefined ? rsvpLocal[e.id] : e.myRsvp || null; }
  function fmtChips(e) {
    var one = function (k) { var t = k === 'online' ? 'Online' : 'In person'; return '<span class="ev-fmt" title="' + t + '" aria-label="' + t + '">' + T.ui(k === 'online' ? 'monitor' : 'pin', 13) + '<span class="fmt-txt">' + t + '</span></span>'; };
    return e.format === 'hybrid' ? one('in_person') + one('online') : one(e.format === 'online' ? 'online' : 'in_person');
  }
  function smallCard(e, past, timeOnly) {
    var rs = rsvpOf(e), cx = e.status === 'cancelled';
    var right = cx ? badge(e) : e.myCheckin ? '<span class="tag ok">✓ Checked in</span>'
      : past ? ((rs === 'going' || rs === 'maybe') ? '<span class="tag miss">Missed</span>' : '')
      : '<button class="evc-rsvp' + (rs ? ' set rs-' + rs : '') + '" type="button" data-rsvp-ev="' + esc(e.id) + '" aria-haspopup="true">' + (rs ? RSVP_LABEL[rs] + (rs === 'going' ? ' ✓' : '') : 'RSVP') + '</button>';
    return '<div class="card evc' + (past ? ' past' : '') + '"><a class="evc-link" href="/event/?id=' + encodeURIComponent(e.id) + '">' +
      T.thumb(e, flyer(e, true), 56) +
      '<span class="evc-main"><b class="evc-title">' + esc(e.title) + '</b>' +
      '<span class="evc-meta"><span class="evc-when">' + esc((timeOnly ? timeRange(e) : whenText(e)) + countText(e)) + '</span>' + cardTags(e, past) + '</span>' + T.placeLine(e, esc) + '</span></a>' + right + '</div>';
  }
  // v0.45: the labels in one order on both sites: event type · audience · In person / Online, then ☆ to save it (signed in)
  function cardTags(e, past) {
    var fav = favLocal[e.id] !== undefined ? favLocal[e.id] : e.myFav;
    return '<span class="evc-tags"><span class="ev-type">' + esc(T.label(e.kind)) + '</span>' + T.audTag(e) + fmtChips(e) +
      (past || !S.valid() ? '' : '<button class="evc-fav' + (fav ? ' on' : '') + '" type="button" data-fav-ev="' + esc(e.id) + '" data-fav-kind="' + (fav || '') + '" aria-pressed="' + !!fav + '" aria-label="' + (fav ? 'In your favorites' : 'Save to your favorites') + '" title="' + (fav ? 'In your favorites' : 'Save to your favorites') + '">' + (fav ? '★' : '☆') + '</button>') + '</span>';
  }
  // "12 going" for people who are signed in and have RSVP'd at least once (remembered on this device)
  function countText(e) {
    if (!S.valid() || !e.going) return '';
    var k = 'sosmn:has-rsvpd', has = false; try { has = !!localStorage.getItem(k); } catch (x) {}
    if (!has && (e.myRsvp || Object.keys(rsvpLocal).length)) { has = true; try { localStorage.setItem(k, '1'); } catch (x) {} }
    return has ? ' · ' + e.going + ' going' : '';
  }
  var favLocal = {};
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest && ev.target.closest('[data-fav-ev]'); if (!b) return;
    ev.preventDefault(); ev.stopPropagation();
    var id = b.dataset.favEv, kind = b.dataset.favKind;
    if (kind === 'series') { toast('This is saved as a repeating event. Change it on the event page.', 4000); return; }
    var on = kind === 'event';
    S.api(on ? 'DELETE' : 'PUT', '/api/me/favorites/event/' + encodeURIComponent(id)).then(function () {
      favLocal[id] = on ? null : 'event'; toast(on ? 'Removed from your favorites.' : '★ Saved to your favorites.'); redrawLists();
    }).catch(function (x) { toast(x.message, 5000); });
  }, true);
  // RSVP from a card: sign in first if needed (and confirm contact details once), then Going / Tentative / Declined
  function closeRsvpMenu() { var m = document.querySelector('.rsvp-menu'); if (m) m.remove(); }
  function redrawLists() { cache = null; if (page === 'home') loadHome(); else if (page === 'calendar') loadCalendar(); }
  document.addEventListener('click', function (ev) {
    var pick = ev.target.closest && ev.target.closest('.rsvp-menu [data-rsvp-set]');
    if (pick) {
      var id = pick.parentNode.dataset.ev, st = pick.dataset.rsvpSet; closeRsvpMenu();
      signIn('Sign in to RSVP.').then(function () { return S.api('PUT', '/api/events/' + encodeURIComponent(id) + '/rsvp', { status: st }); }).then(function () {
        rsvpLocal[id] = st; toast(st === 'going' ? 'See you there! 🙏' : st === 'maybe' ? 'Marked as tentative.' : 'Thanks for letting us know.'); redrawLists();
      }).catch(function (x) { if (x && x.message && x.message !== 'cancelled') toast(x.message, 4000); });
      return;
    }
    var b = ev.target.closest && ev.target.closest('[data-rsvp-ev]');
    if (!b) { if (!(ev.target.closest && ev.target.closest('.rsvp-menu'))) closeRsvpMenu(); return; }
    ev.preventDefault();
    var open = document.querySelector('.rsvp-menu'); closeRsvpMenu();
    if (open && open.dataset.ev === b.dataset.rsvpEv) return;
    if (!S.valid()) { signIn('Sign in to RSVP.').then(redrawLists).catch(function () {}); return; }
    var cur = rsvpLocal[b.dataset.rsvpEv] !== undefined ? rsvpLocal[b.dataset.rsvpEv] : (b.classList.contains('rs-going') ? 'going' : b.classList.contains('rs-maybe') ? 'maybe' : b.classList.contains('rs-no') ? 'no' : null);
    var m = document.createElement('div'); m.className = 'rsvp-menu'; m.dataset.ev = b.dataset.rsvpEv; m.setAttribute('role', 'menu');
    m.innerHTML = ['going', 'maybe', 'no'].map(function (k) { return '<button type="button" role="menuitemradio" aria-checked="' + (cur === k) + '" data-rsvp-set="' + k + '"' + (cur === k ? ' class="on"' : '') + '>' + RSVP_LABEL[k] + '</button>'; }).join('');
    var r = b.getBoundingClientRect();
    m.style.top = (r.bottom + window.scrollY + 6) + 'px'; m.style.left = Math.max(8, r.right + window.scrollX - 160) + 'px';
    document.body.appendChild(m);
  });

  /* ---------- home: 4 upcoming events (★ featured first, then by date; the soonest featured is large) and 2 recent ones ---------- */
  function loadHome() {
    upcoming().then(function (ev) {
      var up = T.homeUpcoming(ev, 4), hero = up[0], rest = up.slice(1);
      $('upcoming').innerHTML = up.length ? heroCard(hero) + '<div class="up-rest">' + rest.map(function (e) { return smallCard(e); }).join('') + '</div>'
        : '<div class="card empty"><p>No upcoming events are scheduled right now.</p><p class="small muted">Check back soon, or see our page on sos.org: sos.org/location/Minneapolis.</p></div>';
    }).catch(function (x) { $('upcoming').innerHTML = '<div class="card empty"><p>' + esc(x.message) + '</p></div>'; });
    var t = Date.now();
    if ($('recent')) loadEvents(t - 120 * 86400000, t).then(function (ev) {
      var past = T.homeRecent(ev, 2, t);
      $('recentSec').hidden = !past.length;
      $('recent').innerHTML = past.map(function (e) { return smallCard(e, true); }).join('');
    }).catch(function () { $('recentSec').hidden = true; });
    loadTestimonials(); loadTipOfDay();
  }
  // What visitors say: notes people allowed us to share and an admin made public (first name only)
  function loadTestimonials() {
    if (!$('testi')) return;
    S.api('GET', '/api/testimonials').then(function (j) {
      var l = j.testimonials || []; $('testiSec').hidden = !l.length;
      $('testi').innerHTML = l.map(function (x) {
        return '<figure class="card testi"><blockquote>“' + esc(x.body) + '”</blockquote><figcaption><b>' + esc(x.firstName) + '</b> · <a href="/event/?id=' + encodeURIComponent(x.eventId) + '">' + esc(x.eventTitle) + '</a>, ' +
          esc(fmt(x.eventAt, { month: 'short', day: 'numeric', year: 'numeric' })) + '</figcaption></figure>';
      }).join('');
    }).catch(function () { $('testiSec').hidden = true; });
  }
  // Simple formatting for tips: blank line = paragraph, "- " = list, **bold**, [text](link)
  function mini(t) {
    var inl = function (x) { return esc(x).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\[([^\]]+)\]\(((?:https:\/\/|\/)[^\s)]*)\)/g, '<a href="$2">$1</a>'); };
    return String(t || '').split(/\n{2,}/).map(function (b) {
      var ls = b.split('\n').filter(function (l) { return l.trim(); });
      return ls.length && ls.every(function (l) { return /^\s*- /.test(l); }) ? '<ul>' + ls.map(function (l) { return '<li>' + inl(l.replace(/^\s*- /, '')) + '</li>'; }).join('') + '</ul>' : ls.map(function (l) { return '<p>' + inl(l) + '</p>'; }).join('');
    }).join('');
  }
  // Tip of the day: one sosmn.org tip a day, the same for everyone
  function loadTipOfDay() {
    if (!$('tipDay')) return;
    S.api('GET', '/api/tips/today').then(function (j) {
      var x = j.tip; $('tipSec').hidden = !x; if (!x) return;
      $('tipDay').innerHTML = '<h3>' + esc(x.title) + '</h3><p>' + esc(x.short) + '</p>' + ((x.detail || x.link) ? '<p class="tip-acts">' + (x.detail ? '<button class="linkbtn" type="button" id="tipHow" aria-expanded="false" aria-controls="tipMore">Show me how ▸</button>' : '') +
          (x.link ? '<a class="link" href="' + esc(x.link) + '">Try it ›</a>' : '') + '</p>' : '') + (x.detail ? '<div id="tipMore" hidden>' + mini(x.detail) + '</div>' : '');   // v0.31: both on one line
      if ($('tipHow')) $('tipHow').onclick = function () { var o = $('tipMore').hidden; $('tipMore').hidden = !o; this.setAttribute('aria-expanded', o); this.textContent = o ? 'Show me how ▾' : 'Show me how ▸'; };
    }).catch(function () { $('tipSec').hidden = true; });
  }

  /* ---------- calendar: month grid + list ---------- */
  var calMonth = null, calView = 'up', calEvents = [];
  // ★ Favorites: events and whole series the person saved (signed in)
  function loadFavorites() {
    document.querySelectorAll('.cal-bar, .page-head .seg').forEach(function (x) { x.hidden = true; });
    $('calMonth').hidden = true;
    var el = $('calList'), head = '<div class="sec-head"><h2>★ Your favorites</h2><a class="link" href="/calendar/">‹ All events</a></div>';
    if (!S.valid()) {
      el.innerHTML = head + '<div class="card empty"><p>Sign in to see the events and series you saved as favorites.</p><button class="btn btn-primary" id="favSignL" type="button">Sign in</button></div>';
      $('favSignL').onclick = function () { signIn('Sign in to see your favorites.').then(loadFavorites).catch(function () {}); };
      return;
    }
    el.innerHTML = head + '<div class="card skeleton"></div>';
    S.api('GET', '/api/me/favorites').then(function (j) {
      var t = Date.now(), list = j.events || [], up = list.filter(function (e) { return e.endsAt > t; }), past = list.filter(function (e) { return e.endsAt <= t; }).reverse().slice(0, 10);
      el.innerHTML = head + ((j.series || []).length ? '<p class="small muted">Series: ' + j.series.map(function (x) { return '<b>' + esc(x.title) + '</b>' + (x.freq ? ' (' + esc(x.freq) + ')' : ''); }).join(', ') + '. Every date of a favorite series is listed.</p>' : '') +
        (up.length ? up.map(function (e) { return smallCard(e); }).join('') : '<div class="card empty"><p>No upcoming favorites. Open an event and tap <b>☆ Favorite</b> to save it, or its whole series.</p></div>') +
        (past.length ? '<h3 class="small muted" style="margin-top:18px">Earlier</h3>' + past.map(function (e) { return smallCard(e, true); }).join('') : '');
    }).catch(function (x) { el.innerHTML = head + '<div class="card empty"><p>' + esc(x.message) + '</p></div>'; });
  }
  /* Calendar (v0.24): Upcoming = yesterday through the next 30 days, "Show the next 30 days" adds more;
   * Recent = 2 to 32 days ago (newest first), "Show earlier" goes back, up to 12 months; Month = the grid.
   * The address keeps the tab and how far you've loaded (?view=recent&from=2026-09-01 · ?to=2027-02-15), so Back and shared links work. */
  var DAY = 86400000, MAXBACK = 365;
  function dayStart(ms) { return centerDayEnd(ms) - DAY; }
  function isoDay(ms) { return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(ms)); }
  function fromIso(s) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? dayStart(Date.UTC(+m[1], +m[2] - 1, +m[3], 18)) : null; }
  function dayHead(ms, today) {
    var d = Math.round((dayStart(ms) - today) / DAY);
    return d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : d === -1 ? 'Yesterday' : fmt(ms, { weekday: 'long', month: 'short', day: 'numeric' });
  }
  function chunks(from, to) {   // fetch in 31-day pieces (the server returns up to 200 events per request)
    var parts = [];
    for (var a = from; a < to; a += 31 * DAY) parts.push(S.api('GET', '/api/events?from=' + a + '&to=' + Math.min(to, a + 31 * DAY) + '&edges=1'));
    return Promise.all(parts).then(function (rs) {
      var seen = {}, ev = [];
      rs.forEach(function (j) { (j.events || []).forEach(function (e) { if (!seen[e.id]) { seen[e.id] = 1; ev.push(e); } }); });
      return { events: ev, next: rs.length ? rs[rs.length - 1].next : null, prev: rs.length ? rs[0].prev : null };
    });
  }
  function setUrl(params) {
    var u = new URL(location.href);
    ['view', 'to', 'from'].forEach(function (k) { u.searchParams.delete(k); });
    Object.keys(params).forEach(function (k) { if (params[k]) u.searchParams.set(k, params[k]); });
    history.replaceState(null, '', u.pathname + (u.search || ''));
  }
  function loadCalendar() {
    var q = new URLSearchParams(location.search);
    var mine = q.get('mine') === '1';
    if (q.get('fav') === '1') return loadFavorites();
    calView = ['up', 'recent', 'month'].indexOf(q.get('view')) >= 0 ? q.get('view') : calView === 'list' ? 'up' : calView;
    document.querySelectorAll('[data-cv]').forEach(function (b) {
      b.classList.toggle('on', b.dataset.cv === calView);
      b.onclick = function () { calView = b.dataset.cv; setUrl({ view: calView === 'up' ? '' : calView }); loadCalendar(); };
    });
    document.querySelector('.cal-bar').hidden = calView !== 'month';
    $('calMore').innerHTML = '';
    var filt = function (ev) { return mine ? ev.filter(function (e) { return e.myRsvp && e.myRsvp !== 'no' || e.myCheckin; }) : ev; };
    var fail = function (x) { $('calList').innerHTML = '<div class="card empty"><p>' + esc(x.message) + '</p></div>'; };
    if (calView === 'month') {
      $('calList').classList.remove('cal-days');
      if (!calMonth) { var n = new Date(); calMonth = new Date(n.getFullYear(), n.getMonth(), 1); }
      var from = new Date(calMonth.getFullYear(), calMonth.getMonth(), 1).getTime() - 7 * DAY;
      var to = new Date(calMonth.getFullYear(), calMonth.getMonth() + 1, 1).getTime() + 7 * DAY;
      $('calTitle').textContent = calMonth.toLocaleString('en-US', { month: 'long', year: 'numeric' }) + (mine ? ' · my events' : '');
      $('calPrev').onclick = function () { calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() - 1, 1); loadCalendar(); };
      $('calNext').onclick = function () { calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() + 1, 1); loadCalendar(); };
      $('calToday').onclick = function () { calMonth = null; loadCalendar(); };
      loadEvents(from, to).then(function (ev) { calEvents = filt(ev); paintMonth(); paintList(); }).catch(fail);
      return;
    }
    $('calMonth').hidden = true;
    var today = dayStart(Date.now()), el = $('calList');
    el.classList.add('cal-days');
    el.innerHTML = '<div class="card skeleton"></div>';
    if (calView === 'up') {
      var upFrom = today - DAY, upTo = Math.max(fromIso(q.get('to')) || 0, today + 31 * DAY);   // through day 30 (end of that day)
      chunks(upFrom, upTo).then(function (r) {
        var list = filt(r.events).filter(function (e) { return e.startsAt >= upFrom || e.endsAt > Date.now(); }).sort(function (a, b) { return a.startsAt - b.startsAt; });
        el.innerHTML = list.length ? dayGroups(list, today) : '<div class="card empty"><p>No events in the next 30 days.</p></div>';
        var lastDay = upTo - DAY;
        if (r.next) {
          var gap = r.next - upTo > 30 * DAY;
          $('calMore').innerHTML = '<button class="btn btn-ghost btn-block" id="calMoreBtn" type="button">' + (gap ? 'Next event: ' + esc(fmt(r.next, { month: 'short', day: 'numeric' })) + ' ›' : 'Show the next 30 days') + '</button>';
          $('calMoreBtn').onclick = function () { var nt = gap ? dayStart(r.next) + 31 * DAY : upTo + 30 * DAY; setUrl({ to: isoDay(nt - DAY) }); loadCalendar(); };
        } else $('calMore').innerHTML = '<p class="small muted center">Nothing scheduled after ' + esc(fmt(lastDay, { month: 'short', day: 'numeric' })) + '.</p>';
      }).catch(fail);
    } else {
      var reTo = today - DAY, limit = today - MAXBACK * DAY, reFrom = Math.max(limit, Math.min(fromIso(q.get('from')) || Infinity, today - 32 * DAY));
      chunks(reFrom, reTo).then(function (r) {
        var list = filt(r.events).filter(function (e) { return e.startsAt < reTo && e.endsAt <= Date.now(); }).sort(function (a, b) { return b.startsAt - a.startsAt; });
        el.innerHTML = list.length ? dayGroups(list, today, true) : '<div class="card empty"><p>No events in the past month.</p></div>';
        if (r.prev && r.prev >= limit) {
          var gap = reFrom - r.prev > 30 * DAY;
          $('calMore').innerHTML = '<button class="btn btn-ghost btn-block" id="calMoreBtn" type="button">' + (gap ? 'Earlier event: ' + esc(fmt(r.prev, { month: 'short', day: 'numeric' })) + ' ›' : 'Show earlier') + '</button>';
          $('calMoreBtn').onclick = function () { var nf = Math.max(limit, gap ? dayStart(r.prev) - 30 * DAY : reFrom - 30 * DAY); setUrl({ view: 'recent', from: isoDay(nf) }); loadCalendar(); };
        } else $('calMore').innerHTML = '<p class="small muted center">' + (r.prev ? 'That’s the past 12 months.' : 'No earlier events.') + '</p>';
      }).catch(fail);
    }
  }
  // v0.40: one block per day (heading + its events). On a computer the day sits on the left and its events in two columns.
  function dayGroups(list, today, past) {
    var html = '', cur = null;
    list.forEach(function (e) {
      var k = isoDay(e.startsAt);
      if (k !== cur) { html += (cur ? '</div></section>' : '') + '<section class="cal-dg"><h3 class="cal-dayh">' + esc(dayHead(e.startsAt, today)) + '</h3><div class="cal-dg-cards">'; cur = k; }
      html += smallCard(e, past || e.endsAt <= Date.now(), true);
    });
    return html + (cur ? '</div></section>' : '');
  }
  function paintMonth() {
    var el = $('calMonth'); el.hidden = calView !== 'month';
    if (calView !== 'month') return;
    var y = calMonth.getFullYear(), m = calMonth.getMonth(), first = new Date(y, m, 1), start = new Date(y, m, 1 - first.getDay());
    var byDay = {};
    calEvents.forEach(function (e) { var k = dayKey(e.startsAt); (byDay[k] = byDay[k] || []).push(e); });
    var todayK = dayKey(Date.now()), html = '<div class="cal-dow">' + ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(function (d) { return '<span>' + d + '</span>'; }).join('') + '</div><div class="cal-grid">';
    for (var i = 0; i < 42; i++) {
      var d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      var k = dayKey(d.getTime() + 12 * 3600000), list = byDay[k] || [];
      html += '<div class="cal-day' + (d.getMonth() !== m ? ' out' : '') + (k === todayK ? ' today' : '') + '"><span class="dnum">' + d.getDate() + '</span>' +
        list.map(function (e) {
          return '<a class="cal-ev' + (e.status === 'cancelled' ? ' cx' : '') + (e.myRsvp === 'going' || e.myCheckin ? ' mine' : '') + '" style="--tc:' + T.color(e.kind) + '" href="/event/?id=' + encodeURIComponent(e.id) + '" title="' + esc(T.label(e.kind) + ': ' + e.title) + '">' +
            '<i>' + esc(fmt(e.startsAt, { hour: 'numeric', minute: '2-digit' }).replace(':00', '')) + '</i> ' + esc(e.title) + '</a>';
        }).join('') + '</div>';
      if (i === 34 && d.getMonth() !== m) break;
    }
    el.innerHTML = html + '</div>';
  }
  function paintList() {
    var el = $('calList');
    var mStart = new Date(calMonth.getFullYear(), calMonth.getMonth(), 1).getTime(), mEnd = new Date(calMonth.getFullYear(), calMonth.getMonth() + 1, 1).getTime();
    var list = calEvents.filter(function (e) { return e.startsAt >= mStart && e.startsAt < mEnd; });
    if (calView === 'month' && document.documentElement.classList.contains('mc-desktop')) { el.innerHTML = ''; return; }
    el.innerHTML = list.length ? list.map(function (e) { return smallCard(e, e.endsAt <= Date.now()); }).join('') : '<div class="card empty"><p>No events this month.</p></div>';
  }

  /* ---------- event page ---------- */
  var ev = null, guests = 0, savingT = null;
  function eventId() { return new URLSearchParams(location.search).get('id'); }
  // Self check-in: from 1 hour before the start until the end of that day (Minneapolis time)
  function inWindow(e) {
    var t = Date.now(), end = Math.max(e.endsAt, centerDayEnd(e.startsAt));
    return t >= e.startsAt - 3600000 && t <= end;
  }
  function centerDayEnd(ms) {
    // end of the event's day in Minneapolis time
    var p = {}; new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', hour: '2-digit', minute: '2-digit', second: '2-digit' })
      .formatToParts(new Date(ms)).forEach(function (x) { p[x.type] = Number(x.value); });
    return ms - ((p.hour * 60 + p.minute) * 60 + p.second) * 1000 + 86400000;
  }
  function loadEvent() {
    var id = eventId();
    if (!id) { $('event').innerHTML = '<div class="card empty"><p>No event selected.</p><a class="btn btn-primary" href="/calendar/">See the calendar</a></div>'; return; }
    S.api('GET', '/api/events/' + encodeURIComponent(id)).then(function (j) {
      ev = j.event; guests = ev.myGuests || 0;
      document.title = ev.title + ' · Science of Spirituality Minneapolis Meditation Center';
      paintEvent();
      try { if (!sessionStorage.getItem('sosmn.viewed.' + id)) { sessionStorage.setItem('sosmn.viewed.' + id, '1'); S.api('POST', '/api/events/' + encodeURIComponent(id) + '/view').catch(function () {}); } } catch (e) {}
    }).catch(function (x) {
      $('event').innerHTML = '<div class="card empty"><p>' + esc(x.status === 404 ? 'This event isn\u2019t available. It may have been removed, or it may be for members only.' : x.message) + '</p>' +
        (x.status === 404 && !S.valid() ? '<button class="btn btn-primary" id="evSign" type="button">Sign in</button> ' : '') + '<a class="btn btn-ghost" href="/calendar/">See the calendar</a></div>';
      if ($('evSign')) $('evSign').onclick = function () { signIn().then(loadEvent).catch(function () {}); };
    });
  }
  function paintEvent() {
    var e = ev, img = flyer(e, 'medium'), big = flyer(e), past = e.endsAt < Date.now(), cx = e.status === 'cancelled';
    var html = '<article class="card ev-page">' + (img ? '<a class="ev-flyer" href="' + esc(big) + '" target="_blank" rel="noopener" title="Open the full flyer"><img src="' + esc(img) + '" alt="Event flyer"></a>' : '') +
      '<div class="ev-page-body"><div class="ev-type">' + T.icon(e.kind, 40) + '<p class="kicker">' + kicker(e) + (e.repeats ? ' · repeats ' + esc(e.repeats) : '') + '</p></div>' +
      '<h1>' + esc(e.title) + '</h1>' + (cx ? '<p class="notice warn"><b>This event was cancelled.</b></p>' : '') +
      (e.access === 'satsang' ? '<p class="comm-line">' + T.commColour(30) + ' <span><b>Community program:</b> for Satsangis and Initiates, not open to the public. Please don\u2019t share it outside the satsang community.</span></p>' : '') +
      '<p class="free-line">' + FREE + ' <span>This program is free of charge, like all our programs. No registration fee, no donations expected.</span></p>' +
      '<p class="ev-when big">' + T.ui('calendar', 18) + ' ' + esc(fmtE(e, e.startsAt, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })) + '<br>' + T.ui('clock', 18) + ' ' +
        esc(fmtE(e, e.startsAt, { hour: 'numeric', minute: '2-digit' }) + ' – ' + fmtE(e, e.endsAt, { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })) + '</p>' +
      T.whereBlock(e, esc) +
      (e.description ? '<div class="ev-desc-full">' + esc(e.description).replace(/\n/g, '<br>') + '</div>' : '') +
      (e.format !== 'online' ? '<p class="ev-kids">' + (e.children ? T.ui('kids', 18) + ' <b>Children’s program available.</b> Children are welcome in their own program during this event.'
        : T.ui('kids', 18) + ' No separate children’s program at this event. Parents, please keep children with you.') + '</p>' : '') +
      (e.format !== 'online' ? '<p class="small muted">Please read our <a href="/guidelines/">visitor guidelines</a>: the center is monitored by video for safety and security, and photos and video may be taken at programs (<a href="/privacy/#photos">privacy notice</a>).</p>' : '') +
      '<p class="muted small">' + esc(headcount(e)) + (e.checkedIn ? ' · ' + (e.checkedIn + (e.checkedInGuests || 0)) + ' checked in' : '') + '</p>' +
      '<div class="fav-row">' + favButtons(e) + '</div></div></article>';

    // RSVP
    if (!cx && !past) {
      html += '<section class="card" aria-labelledby="rsvpH"><div class="rsvp-head"><h2 id="rsvpH">Will you join?</h2>' +
        (S.valid() && e.myRsvp ? '<span class="rsvp-note"><span class="rsvp-saved" id="rsvpNote"><span aria-hidden="true">✓</span> Saved</span> <small class="muted">· you can change this any time</small></span>' : '') + '</div>';
      if (!S.valid()) html += '<p class="small">Sign in with Google or Microsoft to RSVP. It takes a few seconds.</p><button class="btn btn-primary" id="rsvpSign" type="button">Sign in to RSVP</button>';
      else {
        html += '<div class="rsvp" role="group" aria-label="RSVP">' + [['going', 'Going'], ['maybe', 'Tentative'], ['no', 'Declined']].map(function (o) {   // v0.45: the same words as the event cards and Copilot
          return '<button type="button" class="rsvp-btn' + (e.myRsvp === o[0] ? ' on' : '') + '" data-rsvp="' + o[0] + '" aria-pressed="' + (e.myRsvp === o[0]) + '">' + o[1] + '</button>';
        }).join('') + '</div>' +
          '<div class="guests" id="guestsRow"' + (e.myRsvp === 'going' || e.myRsvp === 'maybe' ? '' : ' hidden') + '><span>Bringing anyone? <small class="muted">family or friends, not counting you</small></span>' +
          '<span class="stepper"><button type="button" class="step" data-g="-1" aria-label="One fewer guest">−</button><b id="gVal" aria-live="polite">' + guests + '</b><button type="button" class="step" data-g="1" aria-label="One more guest">+</button></span></div>';
      }
      html += calCard(e, true) + '</section>';
    }
    // Check-in
    if (!cx && (e.format !== 'online' || e.onlineUrl || !S.valid())) {
      var open = inWindow(e);
      html += '<section class="card" aria-labelledby="ckH"><h2 id="ckH">Check in</h2>';
      if (e.myCheckin) html += '<p class="notice ok">✓ You checked in at ' + esc(fmt(e.myCheckin, { hour: 'numeric', minute: '2-digit' })) + '. Thank you for coming!</p>' +
        // v0.39: the online link stays after checking in (to rejoin or switch devices), until the end of the event day
        (e.format !== 'in_person' && e.onlineUrl && open ? '<a class="btn btn-soft" id="ckRejoin" href="' + esc(e.onlineUrl) + '" target="_blank" rel="noopener">' + T.ui('monitor', 16) + ' Join the online session</a><p class="small muted" style="margin-top:6px">Use it again any time today to rejoin or switch devices.</p>' : '');
      else if (!open) html += '<p class="small muted">' + (Date.now() < e.startsAt ? 'Check-in opens 1 hour before the start, ' + esc(fmt(e.startsAt - 3600000, { weekday: 'short', hour: 'numeric', minute: '2-digit' })) + '.' : 'Check-in for this event has closed.') + '</p>';
      else if (!S.valid()) html += '<p class="small">Sign in to check in.</p><button class="btn btn-primary" id="ckSign" type="button">Sign in</button>';
      else {
        // v0.38: no code needed: one tap checks you in, from 1 hour before the start until the end of the day
        if (e.format !== 'online') html += '<p class="small">' + (e.format === 'hybrid' ? 'At the center?' : 'At the center? Tap to check in.') + '</p>' +
          '<button class="btn btn-primary" id="ckGo" type="button">\u2713 I\u2019m here, check me in</button>';
        if (e.format !== 'in_person') html += '<p class="small" style="margin-top:12px">Joining online?</p><button class="btn btn-soft" id="ckOnline" type="button">' + T.ui('monitor', 16) + ' Join online &amp; check in</button>';
        html += '<p class="small muted" id="ckGuestsNote">Checking in ' + (guests ? 'with ' + guests + (guests === 1 ? ' guest' : ' guests') + ' (change above)' : 'just yourself') + '.</p><p class="error" id="ckErr" role="alert"></p>';
      }
      html += '</section>';
    }
    // Visitor log: a private note for the center, after checking in (until 7 days after the event)
    if (e.myCheckin && Date.now() <= (e.noteUntil || e.endsAt + 7 * 86400000)) html += '<section class="card" id="noteCard" aria-labelledby="noteH"><h2 id="noteH">Leave a note for the center</h2><p class="small muted">Loading…</p></section>';
    // v0.31: add to calendar sits inside the RSVP card (above); share stays on its own
    $('event').innerHTML = html;
    wireEvent();
    if ($('noteCard')) loadNote();
  }
  function favButtons(e) {
    if (!S.valid()) return '<button class="btn btn-ghost btn-sm" id="favSign" type="button">☆ Favorite</button>';
    return '<button class="btn btn-ghost btn-sm' + (e.favEvent ? ' on' : '') + '" id="favEv" type="button" aria-pressed="' + !!e.favEvent + '">' + (e.favEvent ? '★ Favorite' : '☆ Favorite') + '</button>' +
      (e.seriesId ? '<button class="btn btn-ghost btn-sm' + (e.favSeries ? ' on' : '') + '" id="favSr" type="button" aria-pressed="' + !!e.favSeries + '">' + (e.favSeries ? '★ Whole series saved' : '☆ Save the whole series') + '</button>' : '') +
      '<a class="link small" href="/calendar/?fav=1">Your favorites ›</a>';
  }
  function toggleFav(kind, on) {
    var ref = kind === 'series' ? ev.seriesId : ev.id;
    S.api(on ? 'DELETE' : 'PUT', '/api/me/favorites/' + kind + '/' + encodeURIComponent(ref)).then(function () {
      if (kind === 'series') ev.favSeries = !on; else ev.favEvent = !on;
      toast(on ? 'Removed from your favorites.' : kind === 'series' ? '★ Every date of this series is in your favorites.' : '★ Saved to your favorites.');
      cache = null; paintEvent();
    }).catch(function (x) { toast(x.message, 5000); });
  }
  function loadNote() {
    S.api('GET', '/api/events/' + encodeURIComponent(ev.id) + '/note').then(function (j) {
      var box = $('noteCard'); if (!box) return;
      if (!j.canWrite) { box.hidden = true; return; }
      var n = j.note;
      box.innerHTML = '<h2 id="noteH">Leave a note for the center</h2><p class="small muted">How was it for you? Only the center team reads this. One note per event; you can change it until ' +
        esc(fmt(j.until, { weekday: 'short', month: 'short', day: 'numeric' })) + '.</p>' +
        '<textarea class="input" id="noteBody" rows="3" maxlength="500" placeholder="A few words for the center team">' + esc(n ? n.body : '') + '</textarea>' +
        '<label class="check small"><input type="checkbox" id="noteShare"' + (n && n.shareOk ? ' checked' : '') + '> The center may share this note publicly (first name only)</label>' +
        '<div class="ck-row" style="margin-top:8px"><button class="btn btn-primary" id="noteSave" type="button">' + (n ? 'Update note' : 'Send note') + '</button>' +
        (n ? '<button class="btn btn-ghost btn-sm" id="noteDel" type="button">Remove</button>' : '') + '</div><p class="error" id="noteErr" role="alert"></p>' +
        (n ? '<p class="small muted">Sent ' + esc(fmt(n.updatedAt, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })) + '. Thank you 🙏</p>' : '');
      $('noteSave').onclick = function () {
        S.api('PUT', '/api/events/' + encodeURIComponent(ev.id) + '/note', { body: $('noteBody').value, shareOk: $('noteShare').checked })
          .then(function () { toast('Thank you. Your note was sent to the center team. 🙏', 4000); loadNote(); }, function (x) { $('noteErr').textContent = x.message; });
      };
      if ($('noteDel')) $('noteDel').onclick = function () {
        if (!window.confirm('Remove your note?')) return;
        S.api('DELETE', '/api/events/' + encodeURIComponent(ev.id) + '/note').then(function () { toast('Note removed.'); loadNote(); }, function (x) { $('noteErr').textContent = x.message; });
      };
    }).catch(function () { if ($('noteCard')) $('noteCard').hidden = true; });
  }
  function wireEvent() {
    var e = ev;
    if ($('rsvpSign')) $('rsvpSign').onclick = function () { signIn().then(loadEvent).catch(function () {}); };
    if ($('ckSign')) $('ckSign').onclick = function () { signIn().then(loadEvent).catch(function () {}); };
    if ($('favSign')) $('favSign').onclick = function () { signIn('Sign in to save favorites.').then(loadEvent).catch(function () {}); };
    if ($('favEv')) $('favEv').onclick = function () { toggleFav('event', !!ev.favEvent); };
    if ($('favSr')) $('favSr').onclick = function () { toggleFav('series', !!ev.favSeries); };
    document.querySelectorAll('[data-rsvp]').forEach(function (b) { b.onclick = function () { saveRsvp(b.dataset.rsvp); }; });
    document.querySelectorAll('[data-g]').forEach(function (b) {
      b.onclick = function () {
        guests = Math.max(0, Math.min(20, guests + Number(b.dataset.g)));
        $('gVal').textContent = guests;
        if ($('ckGuestsNote')) $('ckGuestsNote').textContent = 'Checking in ' + (guests ? 'with ' + guests + (guests === 1 ? ' guest' : ' guests') : 'just yourself') + '.';
        clearTimeout(savingT); savingT = setTimeout(function () { if (ev.myRsvp && ev.myRsvp !== 'no') saveRsvp(ev.myRsvp, true); }, 600);
      };
    });
    if ($('ckGo')) $('ckGo').onclick = function () { checkIn(new URLSearchParams(location.search).get('code') ? 'qr' : 'direct'); };
    if ($('ckOnline')) $('ckOnline').onclick = function () { checkIn('online'); };
    bindCal(e);
    if ($('shareBtn')) $('shareBtn').onclick = function () {
      var url = location.origin + '/event/?id=' + encodeURIComponent(e.id);
      if (navigator.share) navigator.share({ title: e.title, text: e.title + ' · ' + whenText(e), url: url }).catch(function () {});
      else (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(function () { toast('Link copied.'); }, function () { window.prompt('Copy this link:', url); });
    };
  }
  function saveRsvp(st, quiet) {
    ensureContact().then(function () {
      return S.api('PUT', '/api/events/' + encodeURIComponent(ev.id) + '/rsvp', { status: st, guests: st === 'no' ? 0 : guests });
    }).then(function (j) {
      var was = ev.myRsvp;
      ev.myRsvp = j.status; ev.myGuests = j.guests;
      if (!quiet) { toast(st === 'going' ? 'See you there 🙏' : st === 'maybe' ? 'Marked as maybe.' : 'Thanks for letting us know.'); }
      else toast('Guests updated.');
      cache = null;
      if (!quiet || was !== j.status) S.api('GET', '/api/events/' + encodeURIComponent(ev.id)).then(function (k) { ev = k.event; guests = ev.myGuests || 0; paintEvent(); });
    }).catch(function (x) { if (x.message !== 'cancelled') toast(x.message, 5000); });
  }
  function checkIn(method) {
    ensureContact().then(function () {
      var body = { method: method, guests: guests };
      if (method === 'qr') body.code = new URLSearchParams(location.search).get('code') || '';   // the door QR still carries its code
      return S.api('POST', '/api/events/' + encodeURIComponent(ev.id) + '/checkin', body);
    }).then(function (j) {
      toast(j.already ? 'You were already checked in.' : 'Checked in. Welcome! 🙏', 4000);
      if (method === 'online' && j.onlineUrl) window.open(j.onlineUrl, '_blank', 'noopener');
      cache = null; loadEvent();
    }).catch(function (x) { if (x.message !== 'cancelled' && $('ckErr')) $('ckErr').textContent = x.message; });
  }

  /* ---------- add to calendar ---------- */
  function utc(ms) { return new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''); }
  function evUrl(e) { return location.origin + '/event/?id=' + encodeURIComponent(e.id); }
  function evPlace(e) { return e.format === 'online' ? 'Online' : e.locationKind === 'home' ? 'Private home' + (e.city ? ', ' + e.city : '') : [e.venue, e.address].filter(Boolean).join(', '); }   // v0.46: never a home's street
  function googleCal(e) {
    return 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent(e.title) + '&dates=' + utc(e.startsAt) + '/' + utc(e.endsAt) +
      '&details=' + encodeURIComponent((e.description ? e.description + '\n\n' : '') + 'Details & check-in: ' + evUrl(e)) + '&location=' + encodeURIComponent(evPlace(e));
  }
  function outlookCal(e) {
    return 'https://outlook.live.com/calendar/0/deeplink/compose?path=%2Fcalendar%2Faction%2Fcompose&rru=addevent&subject=' + encodeURIComponent(e.title) +
      '&startdt=' + encodeURIComponent(new Date(e.startsAt).toISOString()) + '&enddt=' + encodeURIComponent(new Date(e.endsAt).toISOString()) +
      '&body=' + encodeURIComponent('Details & check-in: ' + evUrl(e)) + '&location=' + encodeURIComponent(evPlace(e));
  }
  // v0.31: add this event, or the whole series (every upcoming date of a repeating event), to a calendar.
  // Shown right under "Bringing anyone?" in the RSVP card. Whole series: one .ics with each remaining date (exact, skipped dates left out),
  // or Google Calendar with a repeat rule (Outlook.com links can't repeat, so the .ics is offered instead).
  var calScope = 'one', seriesDates = null;
  var FREQ_TEXT = { weekly: 'every week', biweekly: 'every other week', monthly: 'every month' };
  function calCard(e) {
    var ser = !!(e.seriesId && e.repeats);
    return '<div class="cal-in"><h3 class="h-sm">Add to my calendar</h3>' +
      (ser ? '<div class="seg cal-scope" role="group" aria-label="What to add"><button type="button" data-scope="one" class="' + (calScope === 'one' ? 'on' : '') + '">This event</button>' +
        '<button type="button" data-scope="all" class="' + (calScope === 'all' ? 'on' : '') + '">Whole series (' + FREQ_TEXT[e.repeats] + ')</button></div>' : '') +
      '<div class="cal-btns" id="calBtns">' + calButtons(e) + '</div><p class="small muted" id="calNote">' + calNote(e) + '</p>' +
      '<div class="cal-btns"><button class="btn btn-ghost btn-sm" id="shareBtn" type="button">↗ Share</button></div></div>';
  }
  function calButtons(e) {
    var all = calScope === 'all';
    return '<a class="btn btn-ghost btn-sm" id="gcalBtn" href="' + esc(all ? googleSeries(e) : googleCal(e)) + '" target="_blank" rel="noopener">Google Calendar</a>' +
      (all ? '' : '<a class="btn btn-ghost btn-sm" href="' + esc(outlookCal(e)) + '" target="_blank" rel="noopener">Outlook.com</a>') +
      '<button class="btn btn-ghost btn-sm" id="icsBtn" type="button">Apple / Outlook (.ics)</button>';
  }
  function calNote(e) {
    if (calScope !== 'all') return '';
    var n = seriesDates ? seriesDates.length : 0;
    return seriesDates ? n + ' upcoming date' + (n === 1 ? '' : 's') + (n ? ', until ' + esc(fmt(seriesDates[n - 1].startsAt, { month: 'short', day: 'numeric', year: 'numeric' })) : '') +
      ' (the .ics file has the exact dates).' : 'Loading the dates…';
  }
  function bindCal(e) {
    box().querySelectorAll('[data-scope]').forEach(function (b) {
      b.onclick = function () {
        calScope = b.dataset.scope;
        box().querySelectorAll('[data-scope]').forEach(function (x) { x.classList.toggle('on', x === b); });
        var paint = function () { $('calBtns').innerHTML = calButtons(e); $('calNote').innerHTML = calNote(e); $('icsBtn').onclick = function () { calScope === 'all' ? downloadIcs(e, seriesDates) : downloadIcs(e); }; };
        paint();
        if (calScope === 'all' && !seriesDates) loadSeries(e).then(paint);
      };
    });
    if ($('icsBtn')) $('icsBtn').onclick = function () { calScope === 'all' ? downloadIcs(e, seriesDates) : downloadIcs(e); };
  }
  function box() { return $('event'); }
  function loadSeries(e) {
    return S.api('GET', '/api/events?series=' + encodeURIComponent(e.seriesId) + '&from=' + Date.now() + '&to=' + (Date.now() + 400 * 86400000))
      .then(function (j) { seriesDates = j.events.filter(function (x) { return x.status !== 'cancelled'; }); }).catch(function () { seriesDates = [e]; });
  }
  // Local time in Minneapolis for Google's repeat rule (so the time stays right across daylight saving)
  function localStamp(ms) {
    var p = {}; new Intl.DateTimeFormat('en-US', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date(ms)).forEach(function (x) { p[x.type] = x.value; });
    return p.year + p.month + p.day + 'T' + p.hour + p.minute + p.second;
  }
  function seriesRule(e, first, last) {
    var rule = e.repeats === 'monthly' ? 'FREQ=MONTHLY' : 'FREQ=WEEKLY' + (e.repeats === 'biweekly' ? ';INTERVAL=2' : '');
    if (e.repeats === 'monthly') {
      var d = new Date(localStamp(first.startsAt).replace(/^(\d{4})(\d{2})(\d{2}).*/, '$1-$2-$3T12:00:00Z'));
      var lastWeek = new Date(d.getTime() + 7 * 86400000).getUTCMonth() !== d.getUTCMonth(), nth = Math.floor((d.getUTCDate() - 1) / 7) + 1;
      rule += ';BYDAY=' + (lastWeek && nth > 4 ? '-1' : nth) + ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][d.getUTCDay()];
    }
    return 'RRULE:' + rule + ';UNTIL=' + utc(last.endsAt);
  }
  function googleSeries(e) {
    var l = seriesDates && seriesDates.length ? seriesDates : [e], first = l[0], last = l[l.length - 1];
    return 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent(e.title) + '&dates=' + localStamp(first.startsAt) + '/' + localStamp(first.endsAt) +
      '&ctz=' + encodeURIComponent(TZ) + '&recur=' + encodeURIComponent(seriesRule(e, first, last)) +
      '&details=' + encodeURIComponent((e.description ? e.description + '\n\n' : '') + 'Details & check-in: ' + evUrl(e)) + '&location=' + encodeURIComponent(evPlace(e));
  }
  function icsText(s) { return String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[,;]/g, function (c) { return '\\' + c; }); }
  function downloadIcs(e, list) {
    var ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//sosmn.org//Events//EN'];
    (list && list.length ? list : [e]).forEach(function (x) {
      ics.push('BEGIN:VEVENT', 'UID:' + x.id + '@sosmn.org', 'DTSTAMP:' + utc(Date.now()),
        'DTSTART:' + utc(x.startsAt), 'DTEND:' + utc(x.endsAt), 'SUMMARY:' + icsText(x.title), 'DESCRIPTION:' + icsText((x.description ? x.description + '\n\n' : '') + 'Details & check-in: ' + evUrl(x)),
        'LOCATION:' + icsText(evPlace(x)), 'URL:' + evUrl(x), 'END:VEVENT');
    });
    ics.push('END:VCALENDAR'); ics = ics.join('\r\n');
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
    a.download = e.title.replace(/[^\w]+/g, '-').slice(0, 40) + '.ics';
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  /* ---------- center QR poster check-in ---------- */
  function loadCheckin(eventId) {
    var box = $('checkin');
    if (!S.valid()) {
      box.innerHTML = '<div class="card"><p>Welcome! Sign in to check in to today\u2019s program.</p><button class="btn btn-primary" id="ciSign" type="button">Sign in</button></div>';
      $('ciSign').onclick = function () { signIn().then(function () { loadCheckin(); }).catch(function () {}); };
      return;
    }
    box.innerHTML = '<div class="card"><p class="muted small">Checking…</p></div>';
    ensureContact().then(function () {
      return S.api('POST', '/api/centers/' + S.CFG.center + '/checkin', eventId ? { eventId: eventId, guests: guests } : { guests: guests });
    }).then(function (j) {
      if (j.ok) {
        box.innerHTML = '<div class="card center"><p class="big-ok">✓</p><h2>' + (j.already ? 'You\u2019re already checked in' : 'Welcome!') + '</h2><p><b>' + esc(j.event.title) + '</b></p>' +
          '<div class="guests"><span>Anyone with you?</span><span class="stepper"><button type="button" class="step" data-g="-1" aria-label="One fewer guest">−</button><b id="gVal">' + guests + '</b><button type="button" class="step" data-g="1" aria-label="One more guest">+</button></span></div>' +
          '<p class="small muted">Guests are saved with your check-in.</p><a class="btn btn-ghost" href="/event/?id=' + encodeURIComponent(j.event.id) + '">Event details</a></div>';
        document.querySelectorAll('[data-g]').forEach(function (b) {
          b.onclick = function () {
            guests = Math.max(0, Math.min(20, guests + Number(b.dataset.g))); $('gVal').textContent = guests;
            clearTimeout(savingT); savingT = setTimeout(function () { S.api('POST', '/api/centers/' + S.CFG.center + '/checkin', { eventId: j.event.id, guests: guests }).then(function () { toast('Guests saved.'); }).catch(function () {}); }, 600);
          };
        });
      } else if (j.choose) {
        box.innerHTML = '<div class="card"><p>Which program are you here for?</p>' + j.choose.map(function (e) { return '<button class="btn btn-ghost btn-block" data-pick="' + esc(e.id) + '" type="button">' + esc(e.title) + ' · ' + esc(fmt(e.startsAt, { hour: 'numeric', minute: '2-digit' })) + '</button>'; }).join('') + '</div>';
        document.querySelectorAll('[data-pick]').forEach(function (b) { b.onclick = function () { loadCheckin(b.dataset.pick); }; });
      } else if (j.seeHost) box.innerHTML = '<div class="card"><p>Please see the host at the door to check in.</p></div>';
      else box.innerHTML = '<div class="card"><p>There\u2019s no program to check in to right now. Check-in opens 1 hour before a program starts.</p>' +
        (j.next ? '<p class="small">Next: <a href="/event/?id=' + encodeURIComponent(j.next.id) + '">' + esc(j.next.title) + '</a>, ' + esc(whenText(j.next)) + '</p>' : '') + '</div>';
    }).catch(function (x) { if (x.message !== 'cancelled') box.innerHTML = '<div class="card"><p>' + esc(x.message) + '</p></div>'; });
  }

  /* ---------- layout switch (phone / computer): "Layout" in the footer (v0.45; was an icon in the header) ---------- */
  function layoutSwitch() {
    var KEY = 'mc.layout', root = document.documentElement, btn = $('viewBtn');
    function pref() { try { return localStorage.getItem(KEY) || 'auto'; } catch (e) { return 'auto'; } }
    if (!btn) return;
    var m = root.getAttribute('data-layout') || 'mobile';
    // v0.45: the switch moved from the header to the footer ("Layout: Auto"); the layout follows the screen by default
    if (btn.hasAttribute('data-text')) btn.textContent = 'Layout: ' + (pref() === 'auto' ? 'Auto' : m === 'desktop' ? 'Computer' : 'Phone');
    else btn.innerHTML = T.ui(m === 'desktop' ? 'desktop' : 'phone', 18);
    btn.title = 'Layout: ' + (pref() === 'auto' ? 'Auto (' + (m === 'desktop' ? 'computer' : 'phone') + ')' : m === 'desktop' ? 'Computer' : 'Phone');
    btn.onclick = function () {
      var p = pref(), opt = function (v, label, hint) {
        return '<button type="button" class="btn btn-block ' + (p === v ? 'btn-primary' : 'btn-ghost') + '" data-view="' + v + '" style="margin-top:8px">' + label + (hint ? ' <span class="small" style="font-weight:400">' + hint + '</span>' : '') + '</button>'; };
      sheet('<h2 class="sheet-title">Layout</h2><p class="small muted">Choose how this site looks on this device.</p>' +
        opt('auto', 'Auto', '(recommended)') + opt('mobile', T.ui('phone', 16) + ' Phone') + opt('desktop', T.ui('desktop', 16) + ' Computer') +
        '<div class="actions"><button class="btn btn-ghost" data-close type="button">Close</button></div>');
      $('sheetBody').querySelectorAll('[data-view]').forEach(function (b) {
        b.onclick = function () { var u = new URL(location.href); u.searchParams.set('view', b.dataset.view); location.replace(u.toString()); };
      });
    };
  }

  /* ---------- theme (v0.45): Auto / Light / Dark, the same setting as Copilot (stored on sosmn.org, shared by both) ---------- */
  function themeSwitch() {
    var KEY = 'meditation-copilot:theme', btn = $('themeBtn'); if (!btn) return;
    function pref() { try { var t = JSON.parse(localStorage.getItem(KEY)); return t === 'light' || t === 'dark' ? t : 'auto'; } catch (e) { return 'auto'; } }
    function apply(t) { if (t === 'light' || t === 'dark') document.documentElement.setAttribute('data-theme', t); else document.documentElement.removeAttribute('data-theme'); }
    function label() { btn.textContent = 'Theme: ' + ({ auto: 'Auto', light: 'Light', dark: 'Dark' })[pref()]; }
    label();
    btn.onclick = function () {
      var p = pref(), opt = function (v, l) { return '<button type="button" class="btn btn-block ' + (p === v ? 'btn-primary' : 'btn-ghost') + '" data-theme-set="' + v + '" style="margin-top:8px">' + l + '</button>'; };
      sheet('<h2 class="sheet-title">Theme</h2><p class="small muted">The same setting as in Meditation Copilot.</p>' + opt('auto', 'Auto (follow this device)') + opt('light', 'Light') + opt('dark', 'Dark') +
        '<div class="actions"><button class="btn btn-ghost" data-close type="button">Close</button></div>');
      $('sheetBody').querySelectorAll('[data-theme-set]').forEach(function (b) {
        b.onclick = function () { var v = b.dataset.themeSet; try { if (v === 'auto') localStorage.removeItem(KEY); else localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) {} apply(v); label(); closeSheet(); };
      });
    };
  }

  /* ---------- start ---------- */
  document.querySelectorAll('[data-this-year]').forEach(function (s) { s.textContent = new Date().getFullYear(); });
  document.querySelectorAll('[data-nav="' + page + '"]').forEach(function (a) { a.setAttribute('aria-current', 'page'); });
  if (page === 'newsletter-archive') document.querySelectorAll('[data-nav="newsletter"]').forEach(function (a) { a.setAttribute('aria-current', 'page'); });
  if (page === 'event') document.querySelectorAll('[data-nav="calendar"]').forEach(function (a) { a.setAttribute('aria-current', 'page'); });
  // Slideshows (About us → Life at the center): photos listed in a JSON file [{src, alt, caption}]. Swipe, arrows, dots;
  // turns by itself every 6 seconds unless the visitor prefers less motion or is looking at a photo (pause on hover / focus).
  function slideshow(el, photos) {
    var album = el.dataset.album, i = 0, timer = null, calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!photos.length) {
      el.innerHTML = album ? '<a class="card learn" href="' + esc(album) + '" target="_blank" rel="noopener"><b>' + T.ui('camera', 18) + ' Photos from the center</b><span>See our photo album ↗</span></a>' : '';
      return;
    }
    el.innerHTML = '<div class="ss-frame" tabindex="0" role="region" aria-roledescription="carousel" aria-label="Photos from the center">' + photos.map(function (p, k) {
      return '<figure class="ss-slide' + (k ? '' : ' on') + '" aria-hidden="' + (k ? 'true' : 'false') + '"><img src="' + esc(p.src) + '" alt="' + esc(p.alt || '') + '"' + (k > 1 ? ' loading="lazy"' : '') + '>' +
        (p.caption ? '<figcaption>' + esc(p.caption) + '</figcaption>' : '') + '</figure>';
    }).join('') +
      '<button type="button" class="ss-nav ss-prev" aria-label="Previous photo">‹</button><button type="button" class="ss-nav ss-next" aria-label="Next photo">›</button></div>' +
      '<div class="ss-dots">' + photos.map(function (p, k) { return '<button type="button" class="ss-dot' + (k ? '' : ' on') + '" aria-label="Photo ' + (k + 1) + ' of ' + photos.length + '"></button>'; }).join('') + '</div>' +
      (album ? '<p class="small"><a href="' + esc(album) + '" target="_blank" rel="noopener">See the whole album ↗</a></p>' : '');
    var slides = el.querySelectorAll('.ss-slide'), dots = el.querySelectorAll('.ss-dot'), frame = el.querySelector('.ss-frame');
    var go = function (n) {
      i = (n + photos.length) % photos.length;
      slides.forEach(function (s, k) { s.classList.toggle('on', k === i); s.setAttribute('aria-hidden', k === i ? 'false' : 'true'); });
      dots.forEach(function (d, k) { d.classList.toggle('on', k === i); });
    };
    var play = function () { stop(); if (!calm && photos.length > 1) timer = setInterval(function () { go(i + 1); }, 6000); };
    var stop = function () { clearInterval(timer); timer = null; };
    el.querySelector('.ss-prev').onclick = function () { go(i - 1); play(); };
    el.querySelector('.ss-next').onclick = function () { go(i + 1); play(); };
    dots.forEach(function (d, k) { d.onclick = function () { go(k); play(); }; });
    frame.addEventListener('keydown', function (e) { if (e.key === 'ArrowLeft') { go(i - 1); play(); } if (e.key === 'ArrowRight') { go(i + 1); play(); } });
    var x0 = null;
    frame.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; }, { passive: true });
    frame.addEventListener('touchend', function (e) { if (x0 === null) return; var dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 40) { go(i + (dx < 0 ? 1 : -1)); play(); } x0 = null; });
    ['mouseenter', 'focusin'].forEach(function (ev) { el.addEventListener(ev, stop); });
    ['mouseleave', 'focusout'].forEach(function (ev) { el.addEventListener(ev, play); });
    play();
  }
  window.SOS_SLIDESHOW = slideshow;
  document.querySelectorAll('.slideshow[data-photos]').forEach(function (el) {
    fetch(el.dataset.photos, { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; }).then(function (l) { slideshow(el, Array.isArray(l) ? l : []); });
  });
  layoutSwitch(); themeSwitch();
  paintAccount();
  S.handleRedirect().catch(function (x) { toast(x.message, 5000); }).then(function (signedIn) {
    if (signedIn || S.valid()) ensureContact().catch(function () {});   // v0.31: also asks people already signed in to read the updated privacy notice
    if (page === 'home') loadHome();
    else if (page === 'calendar') loadCalendar();
    else if (page === 'event') loadEvent();
    else if (page === 'checkin') loadCheckin();
  });
})();
