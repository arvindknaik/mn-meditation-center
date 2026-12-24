/* sosmn.org/srm — the SRM portal for Host Admins (v0.48). Spec: docs/SRM-PORTAL.md (project doc SOSMN-SRM-PORTAL.md)
 * Pages (after #):  (none) Follow-ups · seekers · checkin · guide
 * v0.48: Check in (anyone, by search, at in-person and hybrid events until 7 days after); Check in and History (90 days) on each seeker card;
 *        an optional "what about" note when noting a contact.
 * A Host Admin sees only the seekers assigned to them (admin.sosmn.org → a person's page, or People → Assign Host Admins).
 * Messages open in the Host Admin's own email, Messages app or WhatsApp; they note it here when they've sent it (the contact log).
 * Same sign-in as sosmn.org and Copilot (Google or Microsoft, no Cloudflare Access). The server checks every request.
 */
(function () {
  'use strict';
  var S = window.SOS, T = window.SOS_TYPES, $ = function (id) { return document.getElementById(id); }, esc = S.esc;
  var box = $('srmBody'), me = null, everyone = false;
  var HOME = location.origin === 'https://sosmn.org' ? 'https://demo.sosmn.org' : location.origin;   // links in messages go through the way in, as in admin
  var STAGE = { potential: 'Potential', 'new': 'New', seeker: 'Seeker', satsangi: 'Satsangi', initiate: 'Initiate' };
  var STATUS = { active: 'Active', drifted: 'Drifted', dropped: 'Dropped', passive: 'Passive', declined: 'Asked for no messages' };
  var VIA = { email: 'email', text: 'text', whatsapp: 'WhatsApp' };
  var RS = { going: 'Going', maybe: 'Tentative' };

  function day(ms, o) { return ms ? new Date(ms).toLocaleDateString('en-US', o || { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'America/Chicago' }) : ''; }
  function ago(ms) { if (!ms) return 'never'; var d = Math.floor((Date.now() - ms) / 86400000); return d <= 0 ? 'today' : d === 1 ? 'yesterday' : d < 60 ? d + ' days ago' : Math.round(d / 30) + ' months ago'; }
  function toast(m) { var t = $('toast'); if (!t) { window.alert(m); return; } t.textContent = m; t.hidden = false; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(function () { t.classList.remove('show'); t.hidden = true; }, 3500); }
  function fail(x) { box.innerHTML = '<div class="card"><p>' + esc(x.message) + '</p></div>'; }
  function myFirst() { return T.srm.first((S.user() || {}).name); }
  function digitsOf(p) { var d = String(p || '').replace(/\D/g, ''); return d.length === 10 ? '1' + d : d; }
  function hello(x) { return { subject: 'Hello from the Minneapolis Meditation Center', body: 'Hi ' + T.srm.first(x.name) + ',\n\n\n\nWarm regards,\n' + myFirst() + '\nScience of Spirituality Minneapolis Meditation Center\n', short: 'Hi ' + T.srm.first(x.name) + ', ' }; }
  var TPLX = null;   // v0.49: the message templates edited in admin (over the starting ones in js/types.js)
  // The send buttons for one person: email always (unless they asked for no messages); text and WhatsApp only with their OK
  function sendButtons(x, m) {
    if (x.declined) return '<span class="small muted">Asked for no messages</span>';
    var d = digitsOf(x.phone), h = '';
    if (x.email) h += '<a class="btn btn-ghost btn-sm" data-via="email" href="mailto:' + esc(x.email) + '?subject=' + encodeURIComponent(m.subject) + '&body=' + encodeURIComponent(m.body) + '">✉ Email</a>';
    if (d && x.smsOk) h += '<a class="btn btn-ghost btn-sm" data-via="text" href="sms:+' + d + '?&body=' + encodeURIComponent(m.short || m.body) + '">Text</a>' +
      '<a class="btn btn-ghost btn-sm" data-via="whatsapp" target="_blank" rel="noopener" href="https://wa.me/' + d + '?text=' + encodeURIComponent(m.short || m.body) + '">WhatsApp</a>';
    h += '<button class="btn btn-ghost btn-sm" type="button" data-copy>Copy</button>';
    if (!(d && x.smsOk)) h += '<span class="small muted srm-why">' + (d ? 'No OK to texts yet' : 'No phone number') + '</span>';
    return h;
  }
  function who(c) { return c.byEmail && me && c.byEmail === String(me.email).toLowerCase() ? 'you' : T.srm.first(c.byName); }
  function lastLine(c) { return c ? 'Last contacted ' + esc(ago(c.at)) + ' by ' + esc(who(c)) + ' (' + esc(VIA[c.via] || c.via) + ')' : 'Not contacted yet from here'; }
  function recent(c) { return c && Date.now() - c.at < 7 * 86400000; }
  // Wire the send buttons in one row: a gentle check if someone was contacted in the last 7 days, then "Did you send it?" to note it
  function wire(row, x, m, after) {
    var warned = false;
    row.querySelectorAll('[data-via]').forEach(function (a) {
      a.addEventListener('click', function (ev) {
        if (recent(x.lastContact) && !warned) {
          ev.preventDefault();
          var w = row.querySelector('.srm-warn');
          w.innerHTML = '<p class="small"><b>' + esc(who(x.lastContact).replace(/^you$/, 'You')) + '</b> contacted ' + esc(T.srm.first(x.name)) + ' ' + esc(ago(x.lastContact.at)) + ' (' + esc(VIA[x.lastContact.via]) + '). Our best practice is about one message a week; a cancellation, a reply or something they asked for is fine. ' +
            '<button class="btn btn-ghost btn-sm" type="button" data-anyway>Send anyway</button></p>';
          w.hidden = false;
          w.querySelector('[data-anyway]').onclick = function () { warned = true; w.hidden = true; a.click(); };
          return;
        }
        var via = a.dataset.via, ask = row.querySelector('.srm-ask');
        ask.innerHTML = '<p class="small">Did you send it by ' + esc(VIA[via]) + '?</p>' +
          '<input class="input srm-note" maxlength="140" placeholder="What about? (optional, e.g. invited to Sunday satsang; nothing personal)" aria-label="What about (optional)">' +
          '<p class="small"><button class="btn btn-primary btn-sm" type="button" data-yes>Yes, note it</button> <button class="btn btn-ghost btn-sm" type="button" data-no>Not sent</button></p>';
        ask.hidden = false;
        ask.querySelector('[data-no]').onclick = function () { ask.hidden = true; };
        ask.querySelector('[data-yes]').onclick = function () {
          this.disabled = true;
          S.api('POST', '/api/srm/contacts', { userId: x.userId, via: via, kind: x.kind || null, note: ask.querySelector('.srm-note').value.trim() || null }).then(function (j) {
            x.lastContact = { at: j.at, via: via, byName: (S.user() || {}).name, byEmail: String(me.email).toLowerCase() };
            ask.hidden = true; row.querySelector('.srm-last').textContent = 'Last contacted today by you (' + VIA[via] + ')';
            toast('Noted. Thank you!'); if (after) after(via);
          }).catch(function (e) { toast(e.message); });
        };
      });
    });
    var c = row.querySelector('[data-copy]');
    if (c) c.onclick = function () { (navigator.clipboard ? navigator.clipboard.writeText(m.body) : Promise.reject()).then(function () { toast('Message copied.'); }, function () { window.prompt('Copy the message:', m.body); }); };
  }

  function head(active, counts) {
    var tab = function (k, label) { return '<a class="srm-tab' + (active === k ? ' on' : '') + '" href="#' + k + '">' + label + '</a>'; };
    return '<div class="sec-head page-head"><h1>My seekers</h1>' + (me.canSeeAll ? '<label class="chk small"><input type="checkbox" id="srmAll"' + (everyone ? ' checked' : '') + '> Everyone (admins)</label>' : '') + '</div>' +
      '<nav class="srm-tabs" aria-label="SRM">' + tab('', 'Follow-ups' + (counts != null ? ' <span class="count">' + counts + '</span>' : '')) + tab('seekers', 'Seekers') + tab('checkin', 'Check in') + tab('guide', 'How to reach out') + tab('new', 'What’s new') + '</nav>';
  }
  function bindAll() { var a = $('srmAll'); if (a) a.onchange = function () { everyone = a.checked; route(); }; }
  function q() { return everyone ? '?all=1' : ''; }
  function noneYet() {
    return '<div class="card"><p>No seekers are assigned to you yet.</p><p class="small muted">A Super Admin or Admin assigns seekers to their Host Admins in admin.sosmn.org (a person’s page, or People → Assign Host Admins). Once they do, the people you look after appear here.</p></div>';
  }

  /* ---------- Follow-ups: who to reach out to now ---------- */
  function drawFollowups() {
    box.innerHTML = '<div class="card skeleton"></div>';
    Promise.all([S.api('GET', '/api/srm/followups' + q()), TPLX ? null : S.api('GET', '/api/srm/templates').catch(function () { return { templates: {} }; })]).then(function (r) {
      var j = r[0]; if (r[1]) TPLX = r[1].templates || {};
      var items = j.items || [], FU = T.srm.FU;
      var h = head('', items.length) + '<p class="small muted page-intro">People you look after who could use a word from you now. Each message opens in your own email, Messages app or WhatsApp, so you can make it personal. Text and WhatsApp appear only for people who said OK to texts.</p>';
      if (!items.length) h += me.assigned || everyone ? '<div class="card"><p>Nothing to follow up right now. 🙏</p><p class="small muted">See all the people you look after under Seekers.</p></div>' : noneYet();
      Object.keys(FU).forEach(function (k) {
        var list = items.filter(function (x) { return x.kind === k; }); if (!list.length) return;
        h += '<section class="card"><div class="sec-head"><h2>' + esc(FU[k][0]) + ' <span class="count">' + list.length + '</span></h2><span class="small muted">' + esc(FU[k][1]) + '</span></div>' + list.map(function (x) {
          var i = items.indexOf(x);
          return '<div class="srm-row" data-i="' + i + '"><div class="srm-who"><b>' + esc(x.name) + '</b> <span class="tag">' + esc(STAGE[x.level] || x.level) + '</span>' +
            '<div class="small muted">' + (x.eventTitle ? esc(/^(no_show|getting_started|first_rsvp)$/.test(x.kind) ? 'Said Going to ' : 'Came to ') + esc(x.eventTitle) + ' · ' + esc(day(x.at)) : /^away/.test(x.kind) ? 'Last came ' + esc(ago(x.lastVisitAt)) + ' · ' + x.visits + ' check-ins' : x.visits + ' check-ins') + '</div>' +
            '<div class="small muted srm-last">' + lastLine(x.lastContact) + '</div></div>' +
            '<div class="srm-acts">' + sendButtons(x, T.srm.message(x, HOME, myFirst(), TPLX) || hello(x)) + '<button class="btn btn-soft btn-sm" type="button" data-done>✓ Done</button><button class="btn btn-ghost btn-sm" type="button" data-skip>Skip</button></div>' +
            '<div class="srm-warn" hidden></div><div class="srm-ask" hidden></div></div>';
        }).join('') + '</section>';
      });
      box.innerHTML = h; bindAll();
      box.querySelectorAll('.srm-row').forEach(function (row) {
        var x = items[Number(row.dataset.i)], m = T.srm.message(x, HOME, myFirst(), TPLX) || hello(x);
        var mark = function (st, via) {
          S.api('POST', '/api/srm/followups', { userId: x.userId, kind: x.kind, ref: x.ref, status: st, via: via || null, logged: !!via }).then(function () {
            row.remove(); toast(st === 'done' ? 'Done. Thank you!' : 'Skipped.');
          }).catch(function (e) { toast(e.message); });
        };
        wire(row, x, m, function (via) { mark('done', via); });   // noting that it was sent also completes the follow-up
        row.querySelector('[data-done]').onclick = function () { mark('done'); };
        row.querySelector('[data-skip]').onclick = function () { mark('skipped'); };
      });
    }).catch(fail);
  }

  /* ---------- Seekers: everyone I look after, with how engaged they are ---------- */
  function drawSeekers() {
    box.innerHTML = '<div class="card skeleton"></div>';
    S.api('GET', '/api/srm/seekers' + q()).then(function (j) {
      var list = j.seekers || [];
      var h = head('seekers') + '<p class="small muted page-intro">The people you look after' + (everyone ? ' (everyone, as an admin)' : '') + '. “Days active” counts the days they used sosmn.org or Copilot, from Dec 2026 on; what they do in Copilot (their meditation, reading) stays private.</p>';
      if (!list.length) h += everyone ? '<div class="card"><p class="muted">Nobody yet.</p></div>' : noneYet();
      else h += '<input type="search" class="input srm-find" id="srmFind" placeholder="Find by name" autocomplete="off">';
      h += list.map(function (x, i) {
        var d = x.days, lc = x.lastCheckin, others = (x.hosts || []).filter(function (o) { return o.email !== (me.email || '').toLowerCase(); });
        return '<section class="card srm-row srm-seeker" data-i="' + i + '" data-name="' + esc(String(x.name || '').toLowerCase()) + '">' +
          '<div class="srm-who"><h2>' + esc(x.name) + '</h2><span class="tag">' + esc(STAGE[x.stage] || x.stage) + '</span>' + (x.status ? ' <span class="tag' + (x.status === 'active' ? ' ok' : x.status === 'drifted' ? ' warn' : '') + '">' + esc(STATUS[x.status] || x.status) + '</span>' : '') + '</div>' +
          '<dl class="srm-facts">' +
            '<dt>Last check-in</dt><dd>' + (lc ? esc(day(lc.at)) + ' · ' + esc(T.label(lc.kind)) + ' · ' + esc(lc.title) : 'Not yet') + '</dd>' +
            '<dt>Check-ins</dt><dd>' + x.checkins30 + ' in 30 days · ' + x.checkins90 + ' in 90 days · ' + x.visits + ' in all</dd>' +
            '<dt>Coming up</dt><dd>' + (x.upcoming.length ? x.upcoming.slice(0, 3).map(function (u) { return esc(RS[u.status] || u.status) + ': ' + esc(u.title) + ' · ' + esc(day(u.startsAt)); }).join('<br>') : 'No RSVPs') + '</dd>' +
            '<dt>Days active</dt><dd>sosmn.org ' + d.site.d7 + ' / ' + d.site.d30 + ' / ' + d.site.d90 + ' · Copilot ' + d.copilot.d7 + ' / ' + d.copilot.d30 + ' / ' + d.copilot.d90 + ' <span class="muted">(last 7 / 30 / 90 days)</span></dd>' +
            '<dt>Last seen</dt><dd>' + esc(ago(x.lastSeenAt)) + '</dd>' +
            (x.mentorName ? '<dt>Mentor</dt><dd>' + esc(x.mentorName) + '</dd>' : '') +   // v0.49
            (others.length ? '<dt>Also looked after by</dt><dd>' + others.map(function (o) { return esc(o.name); }).join(', ') + '</dd>' : '') +
          '</dl><p class="small muted srm-last">' + lastLine(x.lastContact) + '</p>' +
          '<div class="srm-acts">' + sendButtons(x, hello(x)) + '</div><div class="srm-warn" hidden></div><div class="srm-ask" hidden></div>' +
          '<div class="srm-acts srm-more"><button class="btn btn-soft btn-sm" type="button" data-ci>✓ Check in</button><button class="btn btn-ghost btn-sm" type="button" data-hist>History (90 days)</button></div>' +
          '<div class="srm-panel" data-p="ci" hidden></div><div class="srm-panel" data-p="hist" hidden></div></section>';
      }).join('');
      box.innerHTML = h; bindAll();
      box.querySelectorAll('.srm-seeker').forEach(function (row) {
        var x = list[Number(row.dataset.i)]; wire(row, x, hello(x));
        row.querySelector('[data-ci]').onclick = function () { toggle(row, 'ci', function (pn) { cardCheckin(pn, x); }); };
        row.querySelector('[data-hist]').onclick = function () { toggle(row, 'hist', function (pn) { history(pn, x); }); };
      });
      if ($('srmFind')) $('srmFind').oninput = function () { var v = this.value.trim().toLowerCase(); box.querySelectorAll('.srm-seeker').forEach(function (r) { r.hidden = v && r.dataset.name.indexOf(v) < 0; }); };
    }).catch(fail);
  }

  function toggle(row, k, fill) {
    var pn = row.querySelector('[data-p="' + k + '"]'); pn.hidden = !pn.hidden;
    if (!pn.hidden) { pn.innerHTML = '<p class="small muted">Loading…</p>'; fill(pn); }
  }
  function evLine(e) { return esc(day(e.startsAt)) + ' · ' + esc(e.title); }
  // Check in one of my seekers: today's and last week's in-person and hybrid events they haven't checked in to
  function cardCheckin(pn, x) {
    S.api('GET', '/api/srm/checkin/events?userId=' + encodeURIComponent(x.userId)).then(function (j) {
      var evs = (j.events || []).filter(function (e) { return !e.checkedIn; });
      pn.innerHTML = '<p class="small muted">Check ' + esc(T.srm.first(x.name)) + ' in to a program from today or the last 7 days:</p>' + (evs.length ? evs.map(function (e) {
        return '<div class="srm-ev"><span>' + evLine(e) + '</span><button class="btn btn-primary btn-sm" type="button" data-e="' + esc(e.id) + '">Check in</button></div>'; }).join('')
        : '<p class="small">Nothing to check in to: they’re checked in to every in-person program of the last 7 days, or there were none.</p>');
      pn.querySelectorAll('[data-e]').forEach(function (b) { b.onclick = function () { doCheckin(b, b.dataset.e, x.userId, x.name); }; });
    }).catch(function (e) { pn.textContent = e.message; });
  }
  function doCheckin(btn, eventId, userId, name) {
    btn.disabled = true;
    S.api('POST', '/api/srm/checkin', { eventId: eventId, userId: userId }).then(function () {
      var w = btn.parentNode;
      w.querySelector('button').outerHTML = '<span class="srm-done">✓ Checked in</span> <button class="btn btn-ghost btn-sm" type="button" data-undo>Undo</button>';
      toast(T.srm.first(name) + ' is checked in.');
      w.querySelector('[data-undo]').onclick = function () {
        S.api('DELETE', '/api/srm/checkin', { eventId: eventId, userId: userId }).then(function () {
          w.querySelector('.srm-done').outerHTML = '';
          var u = w.querySelector('[data-undo]'); u.outerHTML = '<button class="btn btn-primary btn-sm" type="button">Check in</button>';
          var nb = w.querySelector('button'); nb.onclick = function () { doCheckin(nb, eventId, userId, name); };
          toast('Check-in undone.');
        }).catch(function (e) { toast(e.message); });
      };
    }).catch(function (e) { btn.disabled = false; toast(e.message); });
  }
  // Every contact with this person in the last 90 days, by anyone on the team
  function history(pn, x) {
    S.api('GET', '/api/srm/contacts?userId=' + encodeURIComponent(x.userId)).then(function (j) {
      var c = j.contacts || [], FU = T.srm.FU;
      pn.innerHTML = c.length ? '<ul class="srm-hist">' + c.map(function (h) {
        return '<li><b>' + esc(day(h.at)) + '</b> · ' + esc(who(h)) + ' · ' + esc(VIA[h.via] || h.via) + (h.kind && FU[h.kind] ? ' · <span class="muted">' + esc(FU[h.kind][0]) + '</span>' : '') + (h.note ? '<br><span class="small">“' + esc(h.note) + '”</span>' : '') + '</li>';
      }).join('') + '</ul>' : '<p class="small muted">No contacts noted in the last 90 days.</p>';
    }).catch(function (e) { pn.textContent = e.message; });
  }

  /* ---------- Check in: anyone, at the door or afterwards (until 7 days after the event day) ---------- */
  var ciEvent = '';
  function drawCheckin() {
    box.innerHTML = '<div class="card skeleton"></div>';
    S.api('GET', '/api/srm/checkin/events').then(function (j) {
      var evs = j.events || [];
      if (!evs.some(function (e) { return e.id === ciEvent; })) ciEvent = evs.length ? (evs.filter(function (e) { return e.startsAt <= Date.now() + 12 * 3600000; })[0] || evs[evs.length - 1]).id : '';
      var h = head('checkin') + '<p class="small muted page-intro">Check anyone in to an in-person or hybrid program, from the start of its day until 7 days after. Search by name or email; only part of each email is shown.</p>';
      if (!evs.length) { box.innerHTML = h + '<div class="card"><p>No in-person programs from today or the last 7 days.</p></div>'; bindAll(); return; }
      h += '<section class="card srm-ci"><label class="field" for="ciEv">Program</label><select class="input" id="ciEv">' + evs.map(function (e) { return '<option value="' + esc(e.id) + '"' + (e.id === ciEvent ? ' selected' : '') + '>' + evLine(e) + '</option>'; }).join('') + '</select>' +
        '<label class="field" for="ciQ">Find the person</label><input type="search" class="input" id="ciQ" placeholder="Name or email (2 letters or more)" autocomplete="off">' +
        '<div id="ciL" class="srm-ci-list"></div>' +
        '<details class="srm-add"><summary>Not found or walking-in new? Register as new visitor</summary><div class="grid2"><div><label class="field" for="ciN">Name</label><input class="input" id="ciN" maxlength="80" autocomplete="off"></div>' +
        '<div><label class="field" for="ciE">Email</label><input class="input" id="ciE" type="email" autocomplete="off"></div></div>' +
        '<label class="field" for="ciP">Phone (optional)</label><input class="input" id="ciP" type="tel" autocomplete="off">' +
        '<p><button class="btn btn-primary" type="button" id="ciAdd">Register and check in</button></p><p class="small muted">If they sign in later with this email, everything joins their account.</p></details></section>';
      box.innerHTML = h; bindAll();
      $('ciEv').onchange = function () { ciEvent = this.value; find(); };
      var tm; $('ciQ').oninput = function () { clearTimeout(tm); tm = setTimeout(find, 250); };
      $('ciAdd').onclick = function () {
        var nm = $('ciN').value.trim(), em = $('ciE').value.trim();
        if (!nm || !em) { toast('Add their name and email.'); return; }
        S.api('POST', '/api/srm/checkin', { eventId: ciEvent, email: em, name: nm, phone: $('ciP').value.trim() || null }).then(function (r) {
          toast(T.srm.first(r.name || nm) + ' is added and checked in.'); $('ciN').value = ''; $('ciE').value = ''; $('ciP').value = ''; $('ciQ').value = nm; find();
        }).catch(function (e) { toast(e.message); });
      };
      $('ciQ').focus();
    }).catch(fail);
    function find() {
      var q = $('ciQ').value.trim(), L = $('ciL');
      if (q.length < 2) { L.innerHTML = ''; return; }
      S.api('GET', '/api/srm/checkin/search?event=' + encodeURIComponent(ciEvent) + '&q=' + encodeURIComponent(q)).then(function (j) {
        if ($('ciQ').value.trim() !== q) return;
        L.innerHTML = (j.people || []).map(function (x) {
          return '<div class="srm-ev" data-u="' + esc(x.userId) + '" data-n="' + esc(x.name || '') + '"><span><b>' + esc(x.name || '(no name)') + '</b> <span class="small muted">' + esc(x.email) + (x.rsvp ? ' · RSVP ' + esc(RS[x.rsvp] || x.rsvp) : '') + '</span></span>' +
            (x.checkedInAt ? '<span class="srm-done">✓ Checked in</span>' : '<button class="btn btn-primary btn-sm" type="button">Check in</button>') + '</div>';
        }).join('') || '<p class="small muted">Nobody found. Register them as a new visitor below.</p>';
        L.querySelectorAll('.srm-ev button').forEach(function (b) { var w = b.parentNode; b.onclick = function () { doCheckin(b, ciEvent, w.dataset.u, w.dataset.n); }; });
      }).catch(function (e) { L.textContent = e.message; });
    }
  }

  /* ---------- How to reach out (our own guidance until the official SOS version) ---------- */
  function drawGuide() {
    box.innerHTML = head('guide') + '<section class="card srm-guide"><h2>How to reach out</h2>' +
      '<p class="small muted">Our center’s guidance for now. It will be replaced by the official SOS version.</p>' +
      '<ul>' +
      '<li><b>Serve, don’t sell.</b> You’re a friendly face at the center, not a recruiter. Offer the next step; never press. Everyone moves at their own pace.</li>' +
      '<li><b>Keep it short and warm.</b> A few lines in your own words: thank them, mention one thing that is coming up, and leave the door open. Edit the suggested message so it sounds like you.</li>' +
      '<li><b>About once a week at most</b> from the whole team. A cancellation, a change of time, a reply, or something they asked for is fine at any time. The portal shows who contacted them last.</li>' +
      '<li><b>Use the way they chose.</b> Text or WhatsApp only for people who said OK to it (the buttons appear only then). Nobody who asked for no messages is listed for a message.</li>' +
      '<li><b>Mind the hour.</b> Texts and WhatsApp between about 9 am and 8 pm.</li>' +
      '<li><b>Nothing sensitive.</b> Don’t ask about or write down health, family or personal matters, or their inner experiences in meditation. If they share something, listen; don’t record it here.</li>' +
      '<li><b>Keep their details private.</b> Never pass on someone’s email or phone number, never add them to a group chat without asking, and don’t forward their messages.</li>' +
      '<li><b>Questions about the teachings</b> you can’t answer: thank them and say you’ll find out, then ask an admin or a senior initiate.</li>' +
      '<li><b>Note it when you’ve sent it</b> (“Yes, note it”), so the team doesn’t contact the same person twice in a week.</li>' +
      '<li><b>If they’d rather not hear from us,</b> tell an admin: they mark the person “no messages”, or ask them to change it in Your details on sosmn.org.</li>' +
      '</ul></section>';
    bindAll();
  }

  /* ---------- What's new in the SRM portal (v0.49): the release notes' "## SRM" lines ---------- */
  function drawNew() {
    box.innerHTML = head('new') + '<section class="card srm-guide" id="srmNew"><p class="small muted">Loading…</p></section>'; bindAll();
    fetch('/whats-new/srm.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (j) {
      var rs = j.releases || [];
      $('srmNew').innerHTML = '<h2>What’s new for Host Admins</h2>' + (rs.length ? rs.map(function (r) {
        return '<h3 class="srm-rel">' + esc(r.label) + ' <small class="muted">' + esc(day(new Date(r.date + 'T12:00:00').getTime(), { month: 'short', day: 'numeric', year: 'numeric' })) + '</small></h3><ul>' + r.lines.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>';
      }).join('') : '<p class="muted">Nothing yet.</p>');
    }).catch(function () { $('srmNew').innerHTML = '<p class="muted">Couldn’t load What’s new. Please try again.</p>'; });
  }

  function route() {
    var h = (location.hash || '').slice(1);
    if (!S.valid()) {
      box.innerHTML = '<div class="sec-head page-head"><h1>My seekers</h1></div><div class="card"><p class="why-sign">This page is for the center’s Host Admins: the volunteers who look after the people who come to our programs. Sign in to see the people assigned to you.</p>' +
        '<p><button class="btn btn-primary" type="button" id="srmSign">Sign in</button></p></div>';
      $('srmSign').onclick = function () { var b = $('signInBtn'); if (b) b.click(); };
      return;
    }
    (me ? Promise.resolve(me) : S.api('GET', '/api/srm/me').then(function (j) { me = j; return j; })).then(function () {
      window.scrollTo(0, 0);
      if (h === 'seekers') drawSeekers(); else if (h === 'checkin') drawCheckin(); else if (h === 'guide') drawGuide(); else if (h === 'new') drawNew(); else drawFollowups();
    }).catch(function (x) {
      box.innerHTML = '<div class="sec-head page-head"><h1>My seekers</h1></div><div class="card"><p>' + (x.status === 403 ? 'This page is for the center’s Host Admins. If you’d like to help look after newcomers, please speak to an admin at the center.' : esc(x.message)) + '</p></div>';
    });
  }
  window.addEventListener('hashchange', route);
  var t; S.onChange(function () { clearTimeout(t); me = null; t = setTimeout(route, 50); });
  route();
})();
