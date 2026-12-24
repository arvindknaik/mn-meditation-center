/* admin.sosmn.org — admin for the SOS Minneapolis Meditation Center events site.
 * Events (add, edit, cancel, remove, feature), RSVPs with guests, who opened an event, check-in (event day and the day after),
 * add people to an event, reminders, invitations, people, Meditation Copilot challenges, overview, team, activity.
 * The events server checks the person's role on every request; this page only decides what to show.
 */
(function () {
  'use strict';
  var S = window.SOS, esc = S.esc, TZ = 'America/Chicago', SITE = S.CFG.siteUrl, COPILOT = S.CFG.copilotUrl;
  var HOME = SITE === 'https://sosmn.org' ? 'https://demo.sosmn.org' : SITE;   // v0.35: links to the Home page go through demo.sosmn.org (the way in)
  // A page still loading must not draw over the page someone has since opened: data asked for (GET) before they
  // moved to another page is dropped. Saves (POST, PATCH…) always finish.
  var navSeq = 0, rawApi = S.api;
  S.api = function (method) {
    var seq = navSeq, pr = rawApi.apply(S, arguments), stale = function () { return new Promise(function () {}); };
    return method !== 'GET' ? pr : pr.then(function (v) { return seq === navSeq ? v : stale(); }, function (e) { if (seq === navSeq) throw e; return stale(); });
  };
  var $ = function (id) { return document.getElementById(id); };
  var app = $('app');
  var FORMAT = { in_person: 'In person', online: 'Online', hybrid: 'In person & online' };
  var T = window.SOS_TYPES;                                   // event types and audiences (js/types.js, shared with sosmn.org)
  var ACCESS = T.AUDIENCE;                                     // public · satsang = Community (Satsangis and Initiates) · initiates
  var LOC = { center: 'Meditation Center', home: 'Private home', partner: 'Partner organization', other: 'Other place' };   // v0.46
  var CENTER_ADDR = 'SOS Minneapolis Meditation Center · 4054 Van Buren St NE, Columbia Heights, MN 55421';
  var KIND = {}; T.order.forEach(function (k) { KIND[k] = T.label(k); });
  var CATEGORY = { seeker: 'Seeker', friend: 'Satsangi', initiate: 'Initiate' };
  var CULTURE = { english: 'English', indian: 'Indian', spanish: 'Spanish', other: 'Other' };
  // People: stage (only moves up) and status (see SOSMN-SRM.md)
  var LEVEL = { potential: 'Potential', 'new': 'New', seeker: 'Seeker', satsangi: 'Satsangi', initiate: 'Initiate' };
  var LEVEL_HINT = { potential: 'We have their details; announcements only if they agreed', 'new': 'Interested: signed up for an event, hasn’t come yet',
    seeker: 'Has come. Orientation: 5 workshops and 2 challenges', satsangi: 'Attends satsang regularly (set by an admin); sees Satsang events', initiate: 'Initiated (permanent): steady progress in meditation and seva' };
  var STATUS = { active: ['Active', 'came in the last 60 days'], drifted: ['Drifted', 'came in the last 12 months, not in 60 days'], dropped: ['Dropped', 'last came over 12 months ago'],
    passive: ['Passive', 'away for a known reason; staying gently in touch'], declined: ['Declined', 'asked for no messages'] };
  var MILESTONE = { challenge_done: 'Finished a challenge (told us in person)', questions_clear: 'No open questions on the teachings', met_master: 'Met Sant Rajinder Singh Ji in person' };
  function flyerThumb(e) { return e.flyerId ? S.CFG.apiBase + '/api/flyers/' + encodeURIComponent(e.flyerId) + '?size=thumb' : null; }
  function stTag(st) { return st ? '<span class="tag st st-' + esc(st) + '" title="' + esc(STATUS[st][1]) + '">' + esc(STATUS[st][0]) + '</span>' : ''; }
  // v0.31: menu order, and who sees each tab besides the Super Admin and admins (who see every tab):
  //   host (Host Admin) → Events, Follow-ups, Invite · comms (Comms Admin) → Overview, Events, People, Invite, Newsletter, News
  //   seva (Seva Coordinator) → Seva · social (Social Admin) → News · smile (SMiLE Coordinator, v0.32) → SMiLE. The server checks the same rules.
  var TABS = [['overview', 'Overview', ['comms']], ['events', 'Events', ['host', 'comms']], ['visitors', 'Visitor log', []], ['suggestions', 'Suggestions', []],
    ['people', 'People', ['comms']], ['followups', 'Follow-ups', ['host']], ['invite', 'Invite', ['host', 'comms']], ['newsletter', 'Newsletter', ['comms']],
    ['news', 'News', ['comms', 'social']], ['seva', 'Seva', ['seva']], ['smile', 'SMiLE', ['smile']], ['auction', 'Auction', []], ['team', 'Team', []], ['journey', 'Journey', []],
    ['library', 'Library', []], ['quotes', 'Quotes & tips', []], ['challenges', 'Challenges', []], ['log', 'Activity', []], ['settings', 'Settings', []]];
  var ACTIONS = {
    sign_in: 'Signed in', checkin: 'Checked someone in', checkin_undo: 'Undid a check-in', event_create: 'Created an event', event_edit: 'Edited an event',
    event_cancel: 'Cancelled an event', event_restore: 'Restored an event', event_new_code: 'New check-in code', event_delete: 'Removed an event', hero_set: 'Featured an event', hero_clear: 'Unfeatured an event',
    rsvp_manual: 'Added a person to an event', person_view: 'Viewed a person', person_edit: 'Changed a person', settings: 'Changed settings', team_add: 'Added to team', team_remove: 'Removed from team',
    export_csv: 'Downloaded attendee CSV', contact_list: 'Opened a contact list', email_rsvps: 'Opened reminder email', copy_emails: 'Copied email addresses', whatsapp_demo: 'Opened WhatsApp reminder',
    invite_email: 'Opened invitation email', invite_copy: 'Copied invitation', welcome_email: 'Downloaded the welcome email', welcome_copy: 'Copied the welcome message', journey_edit: 'Changed a journey', note_add: 'Added a note', note_delete: 'Removed a note',
    followup_done: 'Did a follow-up', followup_skipped: 'Skipped a follow-up', challenge_create: 'Created a challenge', challenge_edit: 'Changed a challenge', challenge_delete: 'Removed a challenge',
    note_review: 'Reviewed a visitor note', suggestion_review: 'Reviewed a suggestion', library_create: 'Added to the library', library_edit: 'Changed the library', library_delete: 'Removed from the library',
    newsletter_draft: 'Made newsletter drafts', newsletter_edit: 'Changed a newsletter', newsletter_publish: 'Published a newsletter', newsletter_unpublish: 'Unpublished a newsletter',
    newsletter_rebuild: 'Started a newsletter over', newsletter_delete: 'Removed a newsletter draft', news_create: 'Added a news story', news_edit: 'Changed a news story', news_delete: 'Removed a news story',
    people_export: 'Downloaded everyone (CSV)', people_add: 'Added people by email', people_merge: 'Merged two people', people_not_duplicate: 'Marked two people as not the same person', template_edit: 'Edited a message template', template_reset: 'Reset a message template', hosts_assign: 'Assigned people to a Host Admin', hosts_unassign: 'Removed people from a Host Admin', contact_email: 'Contacted someone by email', contact_text: 'Contacted someone by text', contact_whatsapp: 'Contacted someone on WhatsApp',
    seva_tasks_add: 'Seva: created a task', seva_tasks_edit: 'Seva: changed a task', seva_tasks_cancel: 'Seva: cancelled a task', seva_task_assign: 'Seva: assigned a task',
    seva_task_unassign: 'Seva: took someone off a task', seva_task_confirm: 'Seva: confirmed a task (hours)', seva_task_notdone: 'Seva: closed a task as not done',
    seva_join: 'Seva: joined a team', seva_decline: 'Seva: declined an invitation', seva_invite: 'Seva: invited someone', seva_invite_cancel: 'Seva: cancelled an invitation', seva_interest: 'Seva: offered to help',
    seva_helper: 'Seva: added a temporary helper', seva_member_edit: 'Seva: changed a team member', seva_remove: 'Seva: removed someone from a team', seva_tc: 'Seva: appointed a team coordinator',
    seva_team_edit: 'Seva: changed a team', seva_team_add: 'Seva: added a team', seva_satsang_add: 'Seva: added a satsang', seva_satsang_edit: 'Seva: changed a satsang',
    seva_limits: 'Seva: set an exception to the 3/5 rule', seva_add: 'Seva: added a team member', seva_tc_change: 'Seva: changed a team coordinator', seva_team_delete: 'Seva: deleted a team',
    seva_role_add: 'Seva: added a job role', seva_role_edit: 'Seva: changed a job role', seva_role_delete: 'Seva: deleted a job role', seva_task_add: 'Seva: added a typical task',
    seva_task_edit: 'Seva: changed a typical task', seva_task_delete: 'Seva: deleted a typical task', seva_settings: 'Seva: changed settings', seva_retire: 'Seva: removed someone from all seva', seva_coordinator_add: 'Seva: added a Seva Coordinator', seva_coordinator_remove: 'Seva: removed a Seva Coordinator', auction_create: 'Auction: created an auction', auction_edit: 'Auction: changed settings', auction_delete: 'Auction: deleted a draft', auction_open: 'Auction: opened bidding', auction_close: 'Auction: closed bidding',
    auction_item_add: 'Auction: added an item', auction_item_edit: 'Auction: changed an item', auction_item_delete: 'Auction: deleted an item', auction_bid_entered: 'Auction: entered a bid for someone',
    auction_bid_retract: 'Auction: retracted a bid', auction_bidder_blocked: 'Auction: blocked a bidder', auction_bidder_active: 'Auction: unblocked a bidder', auction_payment: 'Auction: updated a payment', auction_report: 'Auction: opened the report',
    quotes_create: 'Added a quote', quotes_edit: 'Changed a quote', quotes_delete: 'Removed a quote', tips_create: 'Added a tip', tips_edit: 'Changed a tip', tips_delete: 'Removed a tip'
  };
  var me = null, role = null;

  /* ---------- helpers ---------- */
  function fmt(ms, o) { return new Date(ms).toLocaleString('en-US', Object.assign({ timeZone: TZ }, o)); }
  function whenText(e) { return fmt(e.startsAt, { weekday: 'short', month: 'short', day: 'numeric' }) + ' · ' + fmt(e.startsAt, { hour: 'numeric', minute: '2-digit' }) + '–' + fmt(e.endsAt, { hour: 'numeric', minute: '2-digit' }); }
  function when(ms) { return ms ? fmt(ms, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—'; }
  function day(ms) { return ms ? fmt(ms, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) : '—'; }
  function n(x) { return (x || 0).toLocaleString(); }
  function people(k, g) { return k + (g ? ' + ' + g + (g === 1 ? ' guest' : ' guests') : ''); }
  function phone(p) { var d = String(p || '').replace(/\D/g, ''); if (d.length === 11 && d[0] === '1') d = d.slice(1); return d.length === 10 ? d.slice(0, 3) + '-' + d.slice(3, 6) + '-' + d.slice(6) : (p || ''); }
  function toast(msg, ms) { var t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(function () { t.hidden = true; }, ms || 3200); }
  function sheet(html) { var d = $('sheet'); $('sheetBody').innerHTML = html; if (d.showModal && !d.open) d.showModal(); return $('sheetBody'); }
  function closeSheet() { if ($('sheet').open) $('sheet').close(); }
  $('sheet').addEventListener('click', function (e) { if (e.target === $('sheet') || e.target.closest('[data-close]')) closeSheet(); });
  function copy(text, msg) { (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(function () { toast(msg); }, function () { window.prompt('Copy this:', text); }); }
  function report(action, target, detail) { S.api('POST', '/api/admin/log', { action: action, target: target, detail: detail }).catch(function () {}); }
  function fail(x) { app.innerHTML = '<div class="card"><p>' + esc(x.message || 'Something went wrong.') + '</p><a class="btn btn-ghost" href="#events">Back</a></div>'; }
  function loading() { app.innerHTML = '<div class="card skeleton"></div>'; }
  function qrSvg(text) { try { var q = window.qrcode(0, 'M'); q.addData(text); q.make(); return q.createSvgTag({ cellSize: 6, margin: 2, scalable: true }); } catch (x) { return ''; } }
  function eventLink(e, extra) { return SITE + '/event/?id=' + encodeURIComponent(e.id) + (extra || ''); }
  var sevaCoord = false, smileCoord = false;
  function isAdmin() { return role === 'owner' || role === 'admin'; }
  // Which tabs a role sees: hosts → events; communications team → newsletter, news, quotes & tips, library; admins → everything
  function canSee(who) { return isAdmin() || who.some(function (r) { return r === 'seva' ? sevaCoord : r === 'smile' ? smileCoord : r === role; }); }
  function tabSeen(key) { var t = TABS.filter(function (x) { return x[0] === key; })[0]; return !!(t && canSee(t[2])); }
  function homeTab() { var t = TABS.filter(function (x) { return x[0] !== 'overview' && canSee(x[2]); })[0]; return isAdmin() ? 'events' : t ? t[0] : 'events'; }
  // Wall-clock time in Minneapolis → epoch ms (works whatever time zone this computer is in)
  function centerTime(y, mo, d, h, mi) {
    var guess = Date.UTC(y, mo, d, h, mi);
    function off(t) { var p = {}; new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' })
      .formatToParts(new Date(t)).forEach(function (x) { p[x.type] = Number(x.value); }); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - t; }
    var t = guess - off(guess); return guess - off(t);
  }
  function parts(ms) { var p = {}; new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    .formatToParts(new Date(ms)).forEach(function (x) { p[x.type] = x.value; }); return { date: p.year + '-' + p.month + '-' + p.day, time: p.hour + ':' + p.minute }; }

  /* ---------- sign-in gate ---------- */
  function gate(msg) {
    $('admNav').hidden = true; $('admAcct').innerHTML = '';
    app.innerHTML = '<div class="card gate"><h1>Admin</h1><p>' + (msg || 'Sign in with the Google or Microsoft account your admin access is linked to.') + '</p>' +
      '<div class="signin-btns"><button class="btn btn-block prov" id="gBtn" type="button"><span class="g-logo" aria-hidden="true">G</span> Continue with Google</button>' +
      '<button class="btn btn-block prov" id="mBtn" type="button"><span class="m-logo" aria-hidden="true"><i></i><i></i><i></i><i></i></span> Continue with Microsoft</button></div>' +
      (S.isLocal ? '<p class="small" style="margin-top:14px"><b>Local test sign-in</b> (this computer only). The owner is the first email in ADMIN_EMAILS in api/.dev.vars (owner@example.com).<br><input class="input" id="tEmail" value="owner@example.com" style="margin:6px 0"><button class="btn btn-soft btn-sm" id="tBtn" type="button">Sign in as test user</button></p>' : '') +
      '<p class="error" id="gErr"></p></div>';
    S.prepareGoogle().catch(function () {});
    $('gBtn').onclick = function () { S.signInGoogle().then(start, function (x) { $('gErr').textContent = x.message; }); };
    $('mBtn').onclick = function () { S.signInMicrosoft(); };
    if ($('tBtn')) $('tBtn').onclick = function () { var e = $('tEmail').value.trim(); S.signInTest(e, e.split('@')[0]).then(start, function (x) { $('gErr').textContent = x.message; }); };
  }
  function start() {
    if (!S.valid()) return gate();
    loading();
    S.api('GET', '/api/me').then(function (j) {
      me = j.user || {};
      sevaCoord = !!me.isSevaCoordinator; smileCoord = !!me.isSmileCoordinator;
      if (!(me.isStaff || me.isAdmin || me.isComms || me.isSocial || me.isSevaCoordinator || me.isSmileCoordinator)) { S.signOut(); return gate('<b>' + esc(me.email || '') + '</b> isn’t on the center’s team (admin, host, comms, social, seva or SMiLE coordinator). Sign in with a different account, or ask the owner to add you in Team.'); }
      role = me.role || (me.isAdmin ? 'admin' : me.isStaff ? 'host' : null);
      $('admAcct').innerHTML = '<span class="tag role">' + esc({ owner: 'Super Admin', admin: 'Admin', host: 'Host Admin', comms: 'Comms Admin', social: 'Social Admin' }[role] || (sevaCoord ? 'Seva Coordinator' : smileCoord ? 'SMiLE Coordinator' : role)) + '</span> <button class="btn btn-ghost btn-sm" id="outBtn" type="button">Sign out</button>';
      $('outBtn').onclick = function () { S.signOut(); gate('Signed out.'); };
      var nav = $('admNav'); nav.hidden = false;
      nav.innerHTML = TABS.filter(function (t) { return canSee(t[2]); }).map(function (t) { return '<a href="#' + t[0] + '" data-nav="' + t[0] + '">' + t[1] + '</a>'; }).join('');
      route();
    }).catch(function (x) { if (x.status === 401) gate('Your sign-in expired. Please sign in again.'); else fail(x); });
  }

  /* ---------- router ---------- */
  function route() {
    if (!me) return;   // still signing in: nothing is drawn yet
    navSeq++;
    var h = (location.hash || '#' + homeTab()).slice(1), p = h.split('/');
    document.querySelectorAll('[data-nav]').forEach(function (a) { a.setAttribute('aria-current', a.dataset.nav === p[0] || (p[0] === 'event' && a.dataset.nav === 'events') || (p[0] === 'person' && a.dataset.nav === 'journey') || (p[0] === 'au' && a.dataset.nav === 'auction') ? 'page' : 'false'); });
    var tab = TABS.filter(function (t) { return t[0] === (p[0] === 'event' ? 'events' : p[0] === 'person' ? 'people' : p[0] === 'nl' ? 'newsletter' : p[0] === 'sv' ? 'seva' : p[0] === 'au' ? 'auction' : p[0]); })[0];
    if (!isAdmin() && !(tab && canSee(tab[2]))) { location.hash = '#' + homeTab(); return; }
    window.scrollTo(0, 0);
    ({ events: drawEvents, event: function () { drawEvent(decodeURIComponent(p[1] || ''), p[2]); }, people: drawPeople, person: function () { drawPerson(decodeURIComponent(p[1] || '')); },
      followups: drawFollowups, journey: function () { drawJourney(p[1] || ''); },
      invite: drawInvite, challenges: drawChallenges, library: drawLibrary, newsletter: drawNewsletters, nl: function () { drawNewsletter(decodeURIComponent(p[1] || '')); },
      news: drawNews, quotes: function () { drawQuotes(p[1] || 'quotes'); }, seva: function () { drawSeva(p[1]); }, sv: function () { drawSevaTeam(decodeURIComponent(p[1] || '')); },
      smile: function () { window.ADMIN_SMILE.draw(p[1], decodeURIComponent(p[2] || '')); },
      auction: function () { window.ADMIN_AUCTION.drawList(); }, au: function () { window.ADMIN_AUCTION.drawAuction(decodeURIComponent(p[1] || '')); }, visitors: drawVisitors, suggestions: drawSuggestions, settings: drawSettings, templates: drawTemplates, overview: drawOverview, team: drawTeam, log: drawLog }[p[0]] || drawEvents)();
  }
  window.addEventListener('hashchange', route);

  /* =====================================================================
   * Events
   * ===================================================================== */
  var evRange = 'upcoming', evCache = [];
  function drawEvents() {
    loading();
    var t = Date.now(), from = evRange === 'past' ? t - 90 * 86400000 : t - 12 * 3600000, to = evRange === 'past' ? t : t + 240 * 86400000;
    S.api('GET', '/api/events?from=' + from + '&to=' + to).then(function (j) {
      var list = j.events || [];
      if (evRange === 'past') list = list.filter(function (e) { return e.startsAt < t; }).reverse();
      evCache = list;
      var top = evRange === 'upcoming' ? T.homeUpcoming(list, 4, t) : [];
      var heroId = top.length ? top[0].id : null;
      app.innerHTML = '<div class="sec-head page-head"><h1>Events</h1>' + (isAdmin() ? '<span class="ad-acts"><button class="btn btn-ghost" id="placesBtn" type="button">Saved places</button> <button class="btn btn-primary" id="newEv" type="button">+ New event</button></span>' : '') + '</div>' +
        '<div class="seg" role="group" aria-label="Show"><button type="button" data-r="upcoming" class="' + (evRange === 'upcoming' ? 'on' : '') + '">Upcoming</button><button type="button" data-r="past" class="' + (evRange === 'past' ? 'on' : '') + '">Past 90 days</button></div>' +
        (isAdmin() ? '<p class="small muted">' + (evRange === 'upcoming' ? 'Four upcoming events appear on the sosmn.org home page and on Copilot’s Today screen: ★ featured events first, then the rest by date. The soonest featured event is shown large.'
          : 'Featured past events stay at the top of “Recent events” on the home page until you remove the ★.') + '</p>' : '') +
        '<div class="adm-list">' + (list.length ? list.map(function (e) {
          var cx = e.status === 'cancelled', onHome = top.indexOf(e) >= 0;
          return '<a class="card adm-ev' + (cx ? ' cx' : '') + '" href="#event/' + encodeURIComponent(e.id) + '">' +
            T.thumb(e, flyerThumb(e), 48) +
            '<span class="ev-body"><b class="ev-title">' + esc(e.title) + '</b><span class="small">' + esc(KIND[e.kind] || '') + ' · ' + esc(whenText(e)) + ' · ' + esc(FORMAT[e.format]) + (e.access !== 'public' ? ' · ' + esc(ACCESS[e.access]) : '') + (e.children ? ' · 👧 children’s program' : '') + '</span>' +
            '<span class="ev-foot"><span class="small"><b>' + n(e.headcount) + '</b> going' + (e.guests ? ' (incl. ' + e.guests + ' guests)' : '') + ' · <b>' + n(e.checkedIn + (e.checkedInGuests || 0)) + '</b> checked in · ' + n(e.views) + ' views</span>' +
            (cx ? '<span class="tag cx">Cancelled</span>' : '') + (e.hero ? '<span class="tag gold">★ Featured</span>' : '') + (onHome ? '<span class="tag">' + (e.id === heroId ? 'Shown large on home page' : 'On home page') + '</span>' : '') +
            (e.repeats ? '<span class="tag">Repeats ' + esc(e.repeats) + '</span>' : '') + '</span></span></a>';
        }).join('') : '<div class="card empty"><p>No events.</p></div>') + '</div>';
      app.querySelectorAll('[data-r]').forEach(function (b) { b.onclick = function () { evRange = b.dataset.r; drawEvents(); }; });
      if ($('newEv')) $('newEv').onclick = function () { eventForm(null); };
      if ($('placesBtn')) $('placesBtn').onclick = placesSheet;
    }).catch(fail);
  }

  var cur = null, rows = [], filter = 'all', sub = 'rsvps';
  function drawEvent(id, tab) {
    if (tab) sub = tab;
    loading();
    Promise.all([S.api('GET', '/api/events/' + encodeURIComponent(id)), S.api('GET', '/api/admin/events/' + encodeURIComponent(id) + '/attendees')]).then(function (r) {
      cur = r[0].event; rows = r[1].attendees || [];
      paintEvent();
    }).catch(fail);
  }
  function paintEvent() {
    var e = cur, cx = e.status === 'cancelled', admin = isAdmin();
    var going = rows.filter(function (x) { return x.rsvp === 'going'; }), maybe = rows.filter(function (x) { return x.rsvp === 'maybe'; });
    var inRows = rows.filter(function (x) { return x.checkedInAt; });
    var sum = function (l, k) { return l.reduce(function (a, x) { return a + (x[k] || 0); }, 0); };
    app.innerHTML = '<p class="crumbs"><a href="#events">‹ Events</a></p>' +
      '<div class="card adm-head-card"><div class="adm-head-main">' + (e.flyerId ? '<a class="adm-flyer" href="' + esc(S.CFG.apiBase + '/api/flyers/' + encodeURIComponent(e.flyerId)) + '" target="_blank" rel="noopener" title="Open the flyer"><img src="' + esc(flyerThumb(e)) + '" alt="Event flyer"></a>' : '') +
        '<div class="ev-type">' + T.icon(e.kind, 36) + '<p class="kicker">' + esc(KIND[e.kind] || '') + ' · ' + esc(FORMAT[e.format]) + ' · ' + esc(ACCESS[e.access]) + (e.children ? ' · 👧 Children’s program' : '') + (e.repeats ? ' · repeats ' + esc(e.repeats) : '') + '</p></div>' +
        '<h1>' + esc(e.title) + '</h1>' + (cx ? '<p class="notice warn"><b>Cancelled.</b> People can still see it, marked as cancelled.</p>' : '') +
        '<p><b>' + esc(day(e.startsAt)) + '</b> · ' + esc(fmt(e.startsAt, { hour: 'numeric', minute: '2-digit' })) + '–' + esc(fmt(e.endsAt, { hour: 'numeric', minute: '2-digit' })) +
        (e.venue && e.format !== 'online' ? ' · ' + esc(e.venue) : '') + '</p>' +
        '<div class="kpis"><span><b>' + n(e.headcount) + '</b>going<small>' + people(going.length, sum(going, 'guests')) + '</small></span><span><b>' + n(maybe.length + sum(maybe, 'guests')) + '</b>maybe</span>' +
        '<span><b>' + n(inRows.length + sum(inRows, 'checkedInGuests')) + '</b>checked in<small>' + people(inRows.length, sum(inRows, 'checkedInGuests')) + '</small></span><span><b>' + n(e.views) + '</b>page views</span></div></div>' +
        '<div class="adm-actions">' +
          (admin ? '<button class="btn btn-ghost btn-sm" id="aEdit" type="button">✎ Edit</button><button class="btn btn-ghost btn-sm" id="aDup" type="button">⧉ Duplicate</button>' : '') +
          ((e.access || 'public') === 'public' ? '<button class="btn btn-ghost btn-sm" id="aPub" type="button" title="A page without sign-in or menus, for sharing on other sites">🔗 Copy public link</button>' : '') +
          (admin && !cx ? '<button class="btn btn-ghost btn-sm" id="aHero" type="button">' + (e.hero ? '★ Featured' : '☆ Feature') + '</button>' : '') +
          '<a class="btn btn-ghost btn-sm" href="' + esc(eventLink(e)) + '" target="_blank" rel="noopener">View on sosmn.org ↗</a>' +
          '<button class="btn btn-ghost btn-sm" id="aDoor" type="button">🔢 Door code &amp; QR</button>' +
          (admin ? '<button class="btn btn-ghost btn-sm" id="aCsv" type="button">⬇ CSV</button>' : '') +
          (admin ? (cx ? '<button class="btn btn-ghost btn-sm" id="aRestore" type="button">Restore</button>' : '<button class="btn btn-ghost btn-sm danger" id="aCancel" type="button">Cancel event</button>') : '') +
          (admin ? '<button class="btn btn-ghost btn-sm danger" id="aDelete" type="button">Remove</button>' : '') + '</div></div>' +
      '<div class="seg sub-tabs" role="tablist">' + [['rsvps', 'RSVPs'], ['checkin', 'Check-in'], ['add', 'Add a person'], ['views', 'Who opened it'], ['insight', 'Insight'], ['remind', 'Reminders']]
        .filter(function (t) { return admin || t[0] === 'checkin'; })
        .map(function (t) { return '<button type="button" data-sub="' + t[0] + '" class="' + (sub === t[0] ? 'on' : '') + '">' + t[1] + '</button>'; }).join('') + '</div>' +
      '<div id="subBody"></div>';
    if (!admin) sub = 'checkin';
    app.querySelectorAll('[data-sub]').forEach(function (b) { b.onclick = function () { sub = b.dataset.sub; history.replaceState(null, '', '#event/' + encodeURIComponent(e.id) + '/' + sub); paintEvent(); }; });
    if ($('aEdit')) $('aEdit').onclick = function () { eventForm(e); };
    if ($('aDup')) $('aDup').onclick = function () { eventForm(e, true); };
    if ($('aPub')) $('aPub').onclick = function () { copy(SITE + '/public/event/?id=' + encodeURIComponent(e.id), 'Public link copied. All public programs: ' + SITE.replace('https://', '') + '/public/calendar/'); };
    if ($('aHero')) $('aHero').onclick = function () {
      S.api(e.hero ? 'DELETE' : 'POST', '/api/admin/events/' + encodeURIComponent(e.id) + '/hero').then(function () { toast(e.hero ? 'No longer featured.' : '★ Featured: shown first on the home page and Today, and under Recent events after it’s over, until you remove it.', 5000); drawEvent(e.id); }).catch(function (x) { toast(x.message); });
    };
    $('aDoor').onclick = doorSheet;
    if ($('aCsv')) $('aCsv').onclick = downloadCsv;
    if ($('aCancel')) $('aCancel').onclick = function () { seriesAction('cancel'); };
    if ($('aRestore')) $('aRestore').onclick = function () { seriesAction('restore'); };
    if ($('aDelete')) $('aDelete').onclick = function () { seriesAction('delete'); };
    ({ rsvps: subRsvps, checkin: subCheckin, add: subAdd, views: subViews, insight: subInsight, remind: subRemind }[sub] || subRsvps)();
  }
  function seriesAction(kind) {
    var e = cur, label = { cancel: 'Cancel', restore: 'Restore', delete: 'Remove' }[kind];
    var b = sheet('<h2 class="sheet-title">' + label + ' “' + esc(e.title) + '”?</h2>' +
      (kind === 'delete' ? '<p class="small">Removing deletes the event completely. It only works if nobody has responded yet; otherwise cancel it, so people can see it isn’t happening.</p>' :
        kind === 'cancel' ? '<p class="small">People who RSVP’d will see it marked as cancelled. Consider emailing them from Reminders.</p>' : '') +
      (e.seriesId ? '<div class="radio-list"><label><input type="radio" name="sc" value="this" checked> This date only</label><label><input type="radio" name="sc" value="future"> This and later dates</label><label><input type="radio" name="sc" value="all"> Every date in the series</label></div>' : '') +
      '<p class="error" id="saErr"></p><div class="actions"><button class="btn btn-ghost" data-close type="button">Back</button><button class="btn btn-primary" id="saGo" type="button">' + label + '</button></div>');
    $('saGo').onclick = function () {
      var sc = (b.querySelector('input[name="sc"]:checked') || {}).value || 'this';
      var q = sc !== 'this' ? '?scope=' + sc : '';
      var req = kind === 'delete' ? S.api('DELETE', '/api/admin/events/' + encodeURIComponent(e.id) + q) : S.api('POST', '/api/admin/events/' + encodeURIComponent(e.id) + '/' + kind + q);
      req.then(function () { closeSheet(); toast(label + 'd.'); if (kind === 'delete') location.hash = '#events'; else drawEvent(e.id); }, function (x) { $('saErr').textContent = x.message; });
    };
  }
  function doorSheet() {
    var e = cur, link = eventLink(e, '&code=' + (e.checkinCode || ''));
    sheet('<h2 class="sheet-title">Door code &amp; QR</h2><p class="small muted">' + esc(e.title) + ' · ' + esc(whenText(e)) + '</p>' +
      '<div class="door"><div class="door-code">' + esc(e.checkinCode || '----') + '</div><div class="door-qr">' + qrSvg(link) + '</div>' +
      '<p class="small">Show this at the door. People scan it to open the event, then tap I’m here. No code is needed: anyone can check themselves in from 1 hour before the start until the end of the day.</p></div>' +
      '<div class="actions"><button class="btn btn-ghost" id="dNew" type="button">New code</button><button class="btn btn-ghost" id="dPrint" type="button">🖨 Print</button><button class="btn btn-primary" data-close type="button">Done</button></div>');
    $('dNew').onclick = function () { S.api('POST', '/api/admin/events/' + encodeURIComponent(e.id) + '/new-code').then(function () { closeSheet(); toast('New code made.'); drawEvent(e.id); }).catch(function (x) { toast(x.message); }); };
    $('dPrint').onclick = function () { printPage('Check in: ' + e.title, '<h1>' + esc(e.title) + '</h1><p>' + esc(whenText(e)) + '</p><div class="qr">' + qrSvg(link) + '</div><p class="code">Code: <b>' + esc(e.checkinCode) + '</b></p><p class="small">' + esc(SITE.replace('https://', '')) + '/event</p>'); };
  }
  function printPage(title, inner) {
    var w = window.open('', '_blank'); if (!w) { toast('Please allow pop-ups to print.'); return; }
    w.document.write('<!doctype html><html><head><meta charset="utf-8"><title>' + esc(title) + '</title><style>body{font-family:Georgia,serif;text-align:center;color:#043a5b;padding:40px 24px}h1{font-size:40px;margin:8px 0}' +
      'p{font-family:system-ui,sans-serif;font-size:20px;color:#333}.qr{width:360px;height:360px;margin:20px auto}.qr svg{width:100%;height:100%}.code b{font-size:44px;letter-spacing:.2em}.small{font-size:14px;color:#777}@media print{button{display:none}}</style></head><body>' +
      inner + '<p class="small">Science of Spirituality Minneapolis Meditation Center</p><button onclick="window.print()" style="font-size:18px;padding:10px 24px">Print</button></body></html>');
    w.document.close();
  }
  function downloadCsv() {
    S.api('GET', '/api/admin/events/' + encodeURIComponent(cur.id) + '/attendees?format=csv', undefined, { raw: true }).then(function (r) {
      if (!r.ok) throw new Error('Could not download (' + r.status + ')');
      return r.blob();
    }).then(function (b) {
      var a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = cur.title.replace(/[^\w]+/g, '-').slice(0, 40) + '-attendees.csv';
      document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    }).catch(function (x) { toast(x.message); });
  }

  function personLine(x, extra) {
    return '<span class="ag-main"><b>' + esc(x.name || x.email || '(no name)') + '</b>' + (x.provider === 'manual' ? ' <span class="tag">added by admin</span>' : '') +
      ' <span class="tag">' + esc(LEVEL[x.stage] || CATEGORY[x.category] || 'Seeker') + '</span><small>' + extra + (x.email ? '<br>' + esc(x.email) + (x.phone ? ' · ' + esc(phone(x.phone)) : '') : '') + '</small></span>';
  }
  function subRsvps() {
    var list = rows.filter(function (x) { return x.rsvp; });
    var order = { going: 0, maybe: 1, no: 2 };
    list.sort(function (a, b) { return (order[a.rsvp] - order[b.rsvp]) || (a.rsvpAt - b.rsvpAt); });
    $('subBody').innerHTML = '<div class="card">' + (list.length ? list.map(function (x) {
      return '<div class="ad-row">' + personLine(x, '<b>' + { going: 'Going', maybe: 'Tentative', no: 'Declined' }[x.rsvp] + '</b>' + (x.guests ? ' + ' + x.guests + (x.guests === 1 ? ' guest' : ' guests') : '') +
        ' · RSVP’d ' + esc(when(x.rsvpAt)) + (x.rsvpSource === 'public' ? ' on the public page' : '') + (x.checkedInAt ? ' · ✓ checked in' + (x.checkinSource === 'public' ? ' (public page)' : '') : '')) + '<a class="btn btn-ghost btn-sm" href="#person/' + encodeURIComponent(x.userId) + '">Profile</a></div>';
    }).join('') : '<p class="muted">No RSVPs yet.</p>') + '</div>';
  }
  function subCheckin() {
    var e = cur, d0 = e.startsAt, open = canHostCheckin(e), late = dayStart(e.startsAt) + 48 * 3600000;   // after the day after the event: "added later"
    var list = rows.filter(function (x) { return x.rsvp !== 'no' || x.checkedInAt; }).filter(function (x) {
      return filter === 'all' || (filter === 'in' ? x.checkedInAt : !x.checkedInAt);
    });
    $('subBody').innerHTML = '<div class="card">' +
      (open ? '' : '<p class="notice">' + (Date.now() < d0 ? 'Check-in opens on ' + esc(day(d0)) + '.' : 'Host Admins can check people in until 7 days after the event. Please ask an admin.') + '</p>') +
      // Walk-ins: anyone, with or without an RSVP, found by name / email / phone, or added by email
      (open ? '<details class="how ck-walkin" id="ckWalk"><summary><b>+ Check in someone who isn’t listed</b> (no RSVP, walk-in)</summary>' +
        '<input type="search" class="input" id="wkFind" placeholder="Search name, email or phone" autocomplete="off" style="margin-top:8px"><div id="wkFound"></div>' +
        '<form id="wkNew" class="ap-form"><p class="small muted">Not found? Add them by email (they show as “Never signed in” until they sign in with it):</p><div class="grid2">' +
        '<div><label class="field" for="wkName">Name</label><input class="input" id="wkName" required maxlength="80"></div><div><label class="field" for="wkEmail">Email</label><input class="input" id="wkEmail" type="email" required></div></div>' +
        '<p class="error" id="wkErr"></p><button class="btn btn-primary btn-sm" type="submit">Check in</button></form></details>' : '') +
      '<div class="seg" role="group" aria-label="Show"><button type="button" data-f="all" class="' + (filter === 'all' ? 'on' : '') + '">All</button><button type="button" data-f="waiting" class="' + (filter === 'waiting' ? 'on' : '') + '">Not yet in</button><button type="button" data-f="in" class="' + (filter === 'in' ? 'on' : '') + '">Checked in</button></div>' +
      '<input type="search" class="input" id="ckFind" placeholder="Filter by name" style="margin:10px 0">' +
      '<div id="ckList">' + (list.length ? list.map(function (x) {
        var g = x.checkedInAt ? x.checkedInGuests : x.guests;
        return '<div class="ad-row" data-name="' + esc((x.name || '') + ' ' + (x.email || '')).toLowerCase() + '">' +
          personLine(x, (x.rsvp ? { going: 'Going', maybe: 'Tentative', no: 'Declined' }[x.rsvp] : 'No RSVP') + (x.checkedInAt ? (x.checkedInAt > late ? ' · ✓ checked in later, on ' + esc(day(x.checkedInAt)) : ' · ✓ in at ' + esc(fmt(x.checkedInAt, { hour: 'numeric', minute: '2-digit' }))) +
            ' (' + esc({ qr: 'QR', code: 'self', host: 'by admin', online: 'online' }[x.method] || x.method) + (x.checkinSource === 'public' ? ', public page' : '') + ')' : '')) +
          '<span class="ck-act"><span class="stepper sm" aria-label="Guests"><button type="button" class="step" data-gs="-1" data-u="' + esc(x.userId) + '">−</button><b data-gv="' + esc(x.userId) + '">' + (g || 0) + '</b><button type="button" class="step" data-gs="1" data-u="' + esc(x.userId) + '">+</button></span>' +
          (x.checkedInAt ? '<button class="btn btn-ghost btn-sm" data-undo="' + esc(x.userId) + '" type="button">Undo</button>' : '<button class="btn btn-primary btn-sm" data-ck="' + esc(x.userId) + '" type="button"' + (open ? '' : ' disabled') + '>Check in</button>') + '</span></div>';
      }).join('') : '<p class="muted">Nobody in this list.</p>') + '</div>' +
      '<p class="small muted">Guests: people who came with them (− / +).</p></div>';
    $('subBody').querySelectorAll('[data-f]').forEach(function (b) { b.onclick = function () { filter = b.dataset.f; subCheckin(); }; });
    $('ckFind').oninput = function () { var q = this.value.toLowerCase(); $('ckList').querySelectorAll('.ad-row').forEach(function (r) { r.hidden = q && r.dataset.name.indexOf(q) < 0; }); };
    $('subBody').querySelectorAll('[data-gs]').forEach(function (b) {
      b.onclick = function () {
        var v = $('subBody').querySelector('[data-gv="' + CSS.escape(b.dataset.u) + '"]'); v.textContent = Math.max(0, Math.min(20, Number(v.textContent) + Number(b.dataset.gs)));
        var x = rows.filter(function (r) { return r.userId === b.dataset.u; })[0];
        if (x && x.checkedInAt) hostCheckin(b.dataset.u, Number(v.textContent), true);
      };
    });
    if ($('wkFind')) {
      var wt = null;
      $('wkFind').oninput = function () {
        clearTimeout(wt); var q = this.value.trim(); if (q.length < 2) { $('wkFound').innerHTML = ''; return; }
        wt = setTimeout(function () {
          S.api('GET', '/api/admin/users?q=' + encodeURIComponent(q)).then(function (j) {
            if (!$('wkFound')) return;
            $('wkFound').innerHTML = (j.users || []).slice(0, 8).map(function (u) {
              var r = rows.filter(function (x) { return x.userId === u.userId; })[0];
              return '<div class="ad-row"><span class="ag-main"><b>' + esc(u.name || '(no name)') + '</b><small>' + esc(u.email || '') + (u.provider === 'manual' ? ' · never signed in' : '') + '</small></span>' +
                (r && r.checkedInAt ? '<span class="tag ok">✓ Checked in</span>' : '<button class="btn btn-primary btn-sm" type="button" data-wk="' + esc(u.userId) + '">Check in</button>') + '</div>';
            }).join('') || '<p class="small muted">Nobody found. Add them by email below.</p>';
            $('wkFound').querySelectorAll('[data-wk]').forEach(function (b) { b.onclick = function () { hostCheckin(b.dataset.wk, 0); }; });
          }).catch(function () {});
        }, 250);
      };
      $('wkNew').onsubmit = function (ev) {
        ev.preventDefault(); $('wkErr').textContent = '';
        S.api('POST', '/api/admin/events/' + encodeURIComponent(cur.id) + '/checkin', { email: $('wkEmail').value.trim(), name: $('wkName').value.trim() })
          .then(function () { toast('Checked in.'); drawEvent(cur.id); }).catch(function (x) { $('wkErr').textContent = x.message; });
      };
    }
    $('subBody').querySelectorAll('[data-ck]').forEach(function (b) { b.onclick = function () { hostCheckin(b.dataset.ck, Number($('subBody').querySelector('[data-gv="' + CSS.escape(b.dataset.ck) + '"]').textContent)); }; });
    $('subBody').querySelectorAll('[data-undo]').forEach(function (b) {
      b.onclick = function () { S.api('DELETE', '/api/admin/events/' + encodeURIComponent(cur.id) + '/checkin?user=' + encodeURIComponent(b.dataset.undo)).then(function () { toast('Check-in undone.'); drawEvent(cur.id); }).catch(function (x) { toast(x.message); }); };
    });
  }
  // Check-in by the center team: from the start of the event day; v0.38: Host Admins until 7 days after, Admins and the Super Admin any time after
  function dayStart(ms) { var p = parts(ms).date.split('-').map(Number); return centerTime(p[0], p[1] - 1, p[2], 0, 0); }
  function canHostCheckin(e) {
    var t = Date.now();
    return t >= dayStart(e.startsAt) && (isAdmin() || t < dayStart(e.endsAt) + 8 * 86400000);
  }
  function hostCheckin(uid, guests, quiet) {
    S.api('POST', '/api/admin/events/' + encodeURIComponent(cur.id) + '/checkin?user=' + encodeURIComponent(uid), { guests: guests }).then(function () {
      toast(quiet ? 'Guests updated.' : 'Checked in.'); drawEvent(cur.id);
    }).catch(function (x) { toast(x.message, 5000); });
  }
  function subAdd() {
    $('subBody').innerHTML = '<div class="card"><h2>Add a person to this event</h2><p class="small muted">For people who told you they’re coming, or walk-ins. Find someone who’s signed in before, or add them by email. If they sign in later with that email, it all joins their account.</p>' +
      '<input type="search" class="input" id="apFind" placeholder="Search name, email or phone"><div id="apFound"></div>' +
      '<form id="apForm" class="ap-form"><div class="grid2"><div><label class="field" for="apEmail">Email</label><input class="input" id="apEmail" type="email" required></div>' +
      '<div><label class="field" for="apName">Name</label><input class="input" id="apName" required></div>' +
      '<div><label class="field" for="apPhone">Phone <span class="muted">(optional)</span></label><input class="input" id="apPhone" type="tel"></div>' +
      '<div><label class="field" for="apGuests">Guests</label><input class="input" id="apGuests" type="number" min="0" max="20" value="0"></div></div>' +
      '<input type="hidden" id="apUser"><div class="radio-row"><label><input type="radio" name="apSt" value="going" checked> Going</label><label><input type="radio" name="apSt" value="maybe"> Tentative</label>' +
      '<label><input type="checkbox" id="apCk"> Check them in now</label></div>' +
      '<p class="error" id="apErr"></p><button class="btn btn-primary" type="submit">Add to event</button></form></div>';
    var t = null;
    $('apFind').oninput = function () {
      clearTimeout(t); var q = this.value.trim(); if (q.length < 2) { $('apFound').innerHTML = ''; return; }
      t = setTimeout(function () {
        S.api('GET', '/api/admin/users?q=' + encodeURIComponent(q)).then(function (j) {
          $('apFound').innerHTML = (j.users || []).slice(0, 8).map(function (u) {
            return '<button type="button" class="pick" data-u="' + esc(u.userId) + '" data-e="' + esc(u.email || '') + '" data-n="' + esc(u.name || '') + '" data-p="' + esc(u.phone || '') + '"><b>' + esc(u.name || '') + '</b> <span class="muted small">' + esc(u.email || '') + '</span></button>';
          }).join('') || '<p class="small muted">Nobody found. Fill in the form below.</p>';
          $('apFound').querySelectorAll('.pick').forEach(function (b) {
            b.onclick = function () { $('apUser').value = b.dataset.u; $('apEmail').value = b.dataset.e; $('apName').value = b.dataset.n; $('apPhone').value = phone(b.dataset.p); $('apFound').innerHTML = ''; $('apFind').value = ''; };
          });
        }).catch(function () {});
      }, 250);
    };
    ['apEmail', 'apName'].forEach(function (id) { $(id).oninput = function () { $('apUser').value = ''; }; });
    $('apForm').onsubmit = function (ev) {
      ev.preventDefault();
      var body = { status: (app.querySelector('input[name="apSt"]:checked') || {}).value, guests: Number($('apGuests').value) || 0 };
      if ($('apUser').value) body.userId = $('apUser').value; else { body.email = $('apEmail').value.trim(); body.name = $('apName').value.trim(); body.phone = $('apPhone').value.trim() || null; }
      S.api('PUT', '/api/admin/events/' + encodeURIComponent(cur.id) + '/rsvp', body).then(function (j) {
        if (!$('apCk').checked) return j;
        return S.api('POST', '/api/admin/events/' + encodeURIComponent(cur.id) + '/checkin?user=' + encodeURIComponent(j.userId), { guests: body.guests }).then(function () { return j; });
      }).then(function () { toast('Added.'); sub = $('apCk').checked ? 'checkin' : 'rsvps'; drawEvent(cur.id); }).catch(function (x) { $('apErr').textContent = x.message; });
    };
  }
  function subViews() {
    $('subBody').innerHTML = '<div class="card skeleton"></div>';
    S.api('GET', '/api/admin/events/' + encodeURIComponent(cur.id) + '/views').then(function (j) {
      $('subBody').innerHTML = '<div class="card"><p><b>' + n(j.total) + '</b> page views in total. Signed-in people who opened it:</p>' + ((j.viewers || []).length ? '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Name</th><th>First opened</th><th>Last opened</th><th>Times</th><th>RSVP</th></tr></thead><tbody>' +
        j.viewers.map(function (v) {
          return '<tr><td><a href="#person/' + encodeURIComponent(v.userId) + '">' + esc(v.name || v.email) + '</a><br><small class="muted">' + esc(v.email || '') + '</small></td><td>' + esc(when(v.firstAt)) + '</td><td>' + esc(when(v.lastAt)) + '</td><td>' + v.views + '</td><td>' + esc({ going: 'Going', maybe: 'Tentative', no: 'Declined' }[v.rsvp] || '—') + '</td></tr>';
        }).join('') + '</tbody></table></div>' : '<p class="muted">Nobody signed in has opened it yet.</p>') +
        '<p class="small muted">Visitors who aren’t signed in are counted but not named. Opening an invitation email can’t be seen.</p></div>';
    }).catch(function (x) { $('subBody').innerHTML = '<div class="card"><p>' + esc(x.message) + '</p></div>'; });
  }
  function reminderText(e) {
    var place = e.format === 'online' ? 'online (the join link is on the event page once you RSVP)' : (e.venue || 'the Minneapolis Meditation Center') + (e.address ? ', ' + e.address : '') + (e.format === 'hybrid' ? ', or online' : '');
    return { subject: 'Reminder: ' + e.title + ' · ' + fmt(e.startsAt, { weekday: 'short', month: 'short', day: 'numeric' }),
      body: 'Namaste,\n\nA friendly reminder that you signed up for ' + e.title + ' on ' + whenText(e) + ', ' + place + '.\n\nDetails, changes and check-in: ' + eventLink(e) +
        '\n\nWe look forward to meditating with you.\n\nScience of Spirituality Minneapolis Meditation Center\nMinneapolisCenter@sos.org · WhatsApp: https://wa.me/16122164444' };
  }
  function subRemind() {
    var e = cur, t = reminderText(e);
    var list = rows.filter(function (x) { return x.rsvp === 'going' || x.rsvp === 'maybe'; });
    $('subBody').innerHTML = '<div class="grid2 top"><div class="card"><h2>✉️ Email</h2>' +
      '<div class="radio-row"><label><input type="checkbox" class="emWho" value="going" checked> Going (' + list.filter(function (x) { return x.rsvp === 'going'; }).length + ')</label><label><input type="checkbox" class="emWho" value="maybe"> Tentative (' + list.filter(function (x) { return x.rsvp === 'maybe'; }).length + ')</label></div>' +
      '<label class="field" for="emSubj">Subject</label><input class="input" id="emSubj" value="' + esc(t.subject) + '">' +
      '<label class="field" for="emBody">Message</label><textarea class="input" id="emBody" rows="10">' + esc(t.body) + '</textarea>' +
      '<p class="small muted" id="emCount"></p><div class="adm-actions"><button class="btn btn-primary" id="emOpen" type="button">Open in my email app</button><button class="btn btn-ghost" id="emCopy" type="button">Copy addresses</button></div>' +
      '<p class="small muted">Recipients go in Bcc, so nobody sees the others’ addresses. It’s sent from your own email account.</p></div>' +
      '<div class="card"><h2>💬 WhatsApp</h2><p class="small">No automatic sending yet. Copy the message, then send it one by one or to a broadcast list on the center’s phone.</p>' +
      '<div class="wa-preview"><div class="wa-bubble" id="waMsg"></div></div>' +
      '<div class="adm-actions"><button class="btn btn-ghost btn-sm" id="waCopy" type="button">Copy message</button><button class="btn btn-ghost btn-sm" id="waNums" type="button">Copy phone numbers</button></div>' +
      '<div id="waList"></div></div></div>';
    function picked() { var on = []; app.querySelectorAll('.emWho').forEach(function (i) { if (i.checked) on.push(i.value); }); return list.filter(function (x) { return on.indexOf(x.rsvp) >= 0; }); }
    function sync() {
      var p = picked(), emails = p.filter(function (x) { return x.email; });
      $('emCount').textContent = emails.length + (emails.length === 1 ? ' recipient' : ' recipients');
      var msg = '🙏 ' + $('emBody').value.replace(/^Namaste,\n\n/, 'Namaste! ');
      $('waMsg').innerHTML = esc(msg).replace(/\n/g, '<br>');
      var ok = p.filter(function (x) { return x.phone && x.smsOk; });
      $('waList').innerHTML = '<p class="small" style="margin-top:10px"><b>' + ok.length + '</b> of ' + p.length + ' allowed messages and gave a phone number.</p>' + ok.map(function (x) {
        return '<div class="ad-row"><span class="ag-main"><b>' + esc(x.name) + '</b><small>' + esc(phone(x.phone)) + '</small></span><a class="btn btn-whatsapp btn-sm" target="_blank" rel="noopener" href="https://wa.me/' + String(x.phone).replace(/\D/g, '') + '?text=' + encodeURIComponent(msg) + '">Open chat</a></div>';
      }).join('');
      $('waNums').onclick = function () { copy(ok.map(function (x) { return x.phone; }).join('\n'), ok.length + ' numbers copied.'); report('whatsapp_demo', e.id, ok.length + ' numbers'); };
      $('waCopy').onclick = function () { copy(msg, 'Message copied.'); };
    }
    app.querySelectorAll('.emWho').forEach(function (i) { i.onchange = sync; });
    $('emBody').oninput = sync; sync();
    $('emCopy').onclick = function () { var em = picked().map(function (x) { return x.email; }).filter(Boolean); copy(em.join(', '), em.length + ' addresses copied.'); report('copy_emails', e.id, em.length + ' addresses'); };
    $('emOpen').onclick = function () {
      var em = picked().map(function (x) { return x.email; }).filter(Boolean);
      if (!em.length) { toast('Nobody to email.'); return; }
      var href = 'mailto:' + encodeURIComponent(me.email || 'MinneapolisCenter@sos.org') + '?bcc=' + encodeURIComponent(em.join(',')) + '&subject=' + encodeURIComponent($('emSubj').value) + '&body=' + encodeURIComponent($('emBody').value);
      if (href.length > 1900) toast('Long list: if your email app drops addresses, use “Copy addresses” and paste them into Bcc.', 6000);
      report('email_rsvps', e.id, em.length + ' recipients'); location.href = href;
    };
  }

  /* ---------- event form ---------- */
  // e: the event to edit; with dup, a copy of e is opened as a new draft (nothing is saved until Create), a week later by default
  function eventForm(e, dup) {
    var ed = e && !dup;
    var locKind = (e && e.locationKind) || 'center';
    var st = e ? parts(e.startsAt) : null, en = e ? parts(e.endsAt) : null;
    if (dup) { var nd = new Date(st.date + 'T12:00:00Z'); nd.setUTCDate(nd.getUTCDate() + 7); st.date = nd.toISOString().slice(0, 10); }   // same time, a week later
    var d0 = new Date(Date.now() + 86400000), defDate = d0.getFullYear() + '-' + String(d0.getMonth() + 1).padStart(2, '0') + '-' + String(d0.getDate()).padStart(2, '0');
    var b = sheet('<h2 class="sheet-title">' + (ed ? 'Edit event' : dup ? 'New event (copy of “' + esc(e.title) + '”)' : 'New event') + '</h2><form id="ef">' +
      '<label class="field" for="fTitle">Title</label><input class="input" id="fTitle" required maxlength="120" value="' + esc(e ? e.title : '') + '">' +
      '<div class="grid2"><div><label class="field" for="fFormat">Format</label><select class="input" id="fFormat">' + Object.keys(FORMAT).map(function (k) { return '<option value="' + k + '"' + ((e ? e.format : 'in_person') === k ? ' selected' : '') + '>' + FORMAT[k] + '</option>'; }).join('') + '</select></div>' +
      '<div><label class="field" for="fKind">Type</label><select class="input" id="fKind">' + T.order.map(function (k) { return '<option value="' + k + '"' + ((e ? e.kind : 'workshop') === k ? ' selected' : '') + '>' + KIND[k] + '</option>'; }).join('') + '</select></div></div>' +
      '<div class="grid2"><div><label class="field" for="fAccess">Audience</label><select class="input" id="fAccess">' + Object.keys(ACCESS).map(function (k) { return '<option value="' + k + '"' + ((e ? e.access : 'public') === k ? ' selected' : '') + '>' + ACCESS[k] + '</option>'; }).join('') + '</select></div>' +
      '<div><label class="field">&nbsp;</label><label class="check"><input type="checkbox" id="fKids"' + (e && e.children ? ' checked' : '') + '> 👧 Children’s program available</label></div></div>' +
      '<p class="small muted"><b>Public</b>: everyone. <b>Community</b>: people flagged Satsangi, and Initiates. <b>Initiates</b>: initiates only. Without a children’s program, the event page asks parents to keep children with them. Workshops and satsangs count toward each person’s stage.</p>' +
      '<div class="grid3"><div><label class="field" for="fDate">Date <span class="muted" id="fDateHint"></span></label><input class="input" id="fDate" type="date" required value="' + (st ? st.date : defDate) + '"></div>' +
      '<div><label class="field" for="fStart">Starts</label><input class="input" id="fStart" type="time" required value="' + (st ? st.time : '18:00') + '"></div>' +
      '<div><label class="field" for="fEnd">Ends</label><input class="input" id="fEnd" type="time" required value="' + (en ? en.time : '19:30') + '"></div></div>' +
      '<p class="small muted">Times are Minneapolis time.</p>' +
      // v0.46: where it happens (docs/EVENT-MODEL.md). A private home keeps only the city: no street address is asked for or stored.
      '<div id="fPlace"><div class="grid2"><div><label class="field" for="fLoc">Location</label><select class="input" id="fLoc">' +
        Object.keys(LOC).map(function (k) { return '<option value="' + k + '"' + (locKind === k ? ' selected' : '') + '>' + LOC[k] + '</option>'; }).join('') + '</select></div>' +
        '<div id="fSavedW"><label class="field" for="fSaved">Saved place</label><select class="input" id="fSaved"><option value="">New place…</option></select></div>' +
        '<div id="fCityW"><label class="field" for="fCity">City</label><input class="input" id="fCity" maxlength="60" placeholder="e.g. Plymouth" value="' + esc(e && e.locationKind === 'home' ? e.city || '' : '') + '"></div></div>' +
      '<p class="small muted" id="fLocHint"></p>' +
      '<div id="fNewPl" class="grid2"><div><label class="field" for="fVenue">Place name</label><input class="input" id="fVenue" maxlength="120" value="' + esc(e && (e.locationKind === 'partner' || e.locationKind === 'other') ? e.venue || '' : '') + '"></div>' +
      '<div><label class="field" for="fAddr">Address</label><input class="input" id="fAddr" maxlength="200" value="' + esc(e && (e.locationKind === 'partner' || e.locationKind === 'other') ? e.address || '' : '') + '"></div>' +
      '<label class="check"><input type="checkbox" id="fKeepPl"> Save this place for next time</label></div></div>' +
      '<div id="fOnline"><label class="field" for="fUrl">Online link (Zoom, Meet…)</label><input class="input" id="fUrl" type="url" placeholder="https://" value="' + esc(e ? e.onlineUrl || '' : '') + '"><p class="small muted">Shown only to signed-in people.</p></div>' +
      '<label class="field" for="fDesc">Description</label><textarea class="input" id="fDesc" rows="5" maxlength="4000">' + esc(e ? e.description || '' : '') + '</textarea>' +
      '<label class="field" for="fFlyer">Flyer image <span class="muted">(optional, JPG or PNG)</span></label><input class="input" id="fFlyer" type="file" accept="image/jpeg,image/png">' +
      '<div id="fFlyerPrev"' + (e && e.flyerId ? '' : ' hidden') + '><img id="fFlyerImg" alt="" src="' + (e && e.flyerId ? esc(S.CFG.apiBase + '/api/flyers/' + encodeURIComponent(e.flyerId) + '?size=thumb') : '') + '"><button type="button" class="btn btn-ghost btn-sm" id="fFlyerRm">Remove flyer</button></div>' +
      (dup ? '<p class="small muted">A copy, as a draft: change what you need (the date is a week later), then Create. RSVPs, check-ins and the door code aren’t copied.</p>' : '') +
      (ed ? '' : '<label class="field" for="fRepeat">Repeats</label><select class="input" id="fRepeat"><option value="">Does not repeat</option><option value="weekly">Every week</option><option value="biweekly">Every other week</option><option value="monthly">Monthly (same weekday)</option></select>' +
        '<div id="fRepeatMore" hidden><label class="field" for="fUntil">Until</label><input class="input" id="fUntil" type="date"><p class="small" id="fRepSum"></p><div class="chips" id="fDates"></div></div>') +
      (ed && e.seriesId ? '<label class="field">Apply changes to</label><div class="radio-row"><label><input type="radio" name="fScope" value="this" checked> This date</label><label><input type="radio" name="fScope" value="future"> This and later</label><label><input type="radio" name="fScope" value="all"> All dates</label></div>' : '') +
      '<p class="error" id="fErr"></p><div class="actions"><button class="btn btn-ghost" data-close type="button">Cancel</button><button class="btn btn-primary" type="submit">' + (ed ? 'Save' : 'Create') + '</button></div></form>');
    function syncFormat() { var f = $('fFormat').value; $('fPlace').hidden = f === 'online'; $('fOnline').hidden = f === 'in_person'; syncLoc(); }
    var places = [];
    function syncLoc() {
      var k = $('fLoc').value, named = k === 'partner' || k === 'other';
      var mine = places.filter(function (p) { return p.kind === k; }), cur = $('fSaved').value || (e && e.placeId) || '';
      $('fSaved').innerHTML = '<option value="">New place…</option>' + mine.map(function (p) { return '<option value="' + esc(p.id) + '"' + (p.id === cur ? ' selected' : '') + '>' + esc(p.name) + '</option>'; }).join('');
      $('fSavedW').hidden = !named || !mine.length; $('fCityW').hidden = k !== 'home';
      $('fNewPl').hidden = !named || !!$('fSaved').value;
      $('fLocHint').textContent = k === 'center' ? CENTER_ADDR : k === 'home' ? 'Only “Private home · city” is shown. Never type a street address here; share it with the people you invite. A home program can’t be Public.' : '';
    }
    $('fLoc').onchange = syncLoc; $('fSaved').onchange = syncLoc;
    S.api('GET', '/api/admin/places').then(function (r) { places = r.places || []; syncLoc(); }, function () {});
    $('fFormat').onchange = syncFormat; syncFormat();
    var flyer = null, flyerRemove = false, skipped = {};
    $('fFlyer').onchange = function () {
      var f = this.files && this.files[0]; if (!f) return;
      $('fErr').textContent = 'Preparing image…';
      prepareFlyer(f).then(function (p) { flyer = p; flyerRemove = false; $('fFlyerImg').src = 'data:image/jpeg;base64,' + p.thumbData; $('fFlyerPrev').hidden = false; $('fErr').textContent = ''; },
        function (x) { $('fErr').textContent = x.message; });
    };
    $('fFlyerRm').onclick = function () { flyer = null; flyerRemove = true; $('fFlyer').value = ''; $('fFlyerPrev').hidden = true; };
    function ymd(s) { var p = s.split('-').map(Number); return { y: p[0], m: p[1] - 1, d: p[2] }; }
    function addDays(o, k) { var t = new Date(Date.UTC(o.y, o.m, o.d + k)); return { y: t.getUTCFullYear(), m: t.getUTCMonth(), d: t.getUTCDate() }; }
    function key(o) { return o.y + '-' + String(o.m + 1).padStart(2, '0') + '-' + String(o.d).padStart(2, '0'); }
    function dow(o) { return new Date(Date.UTC(o.y, o.m, o.d)).getUTCDay(); }
    function dates() {
      var freq = $('fRepeat') && $('fRepeat').value; if (!freq || !$('fUntil').value || !$('fDate').value) return [];
      var first = ymd($('fDate').value), until = key(ymd($('fUntil').value)), out = [];
      if (freq === 'monthly') {
        var wd = dow(first), nth = Math.floor((first.d - 1) / 7), last = addDays(first, 7).m !== first.m;
        for (var i = 0; out.length < 120 && i < 60; i++) {
          var m = first.m + i, y = first.y + Math.floor(m / 12); m = ((m % 12) + 12) % 12;
          var d;
          if (last) { var ld = new Date(Date.UTC(y, m + 1, 0)); while (ld.getUTCDay() !== wd) ld.setUTCDate(ld.getUTCDate() - 1); d = { y: y, m: m, d: ld.getUTCDate() }; }
          else { var fd = new Date(Date.UTC(y, m, 1)); while (fd.getUTCDay() !== wd) fd.setUTCDate(fd.getUTCDate() + 1); fd.setUTCDate(fd.getUTCDate() + 7 * nth); if (fd.getUTCMonth() !== m) continue; d = { y: y, m: m, d: fd.getUTCDate() }; }
          if (key(d) > until) break; out.push(d);
        }
      } else for (var o = first; key(o) <= until && out.length < 120; o = addDays(o, freq === 'weekly' ? 7 : 14)) out.push(o);
      return out;
    }
    function syncRepeat() {
      if (!$('fRepeat')) return;
      var on = !!$('fRepeat').value; $('fRepeatMore').hidden = !on; $('fDateHint').textContent = on ? '(first)' : '';
      if (!on) return;
      if (!$('fUntil').value) { var u = addDays(ymd($('fDate').value), 7 * 12); $('fUntil').value = key(u); }
      var ds = dates(), count = ds.filter(function (d) { return !skipped[key(d)]; }).length;
      $('fRepSum').textContent = count + (count === 1 ? ' event' : ' events') + '. Tap a date to skip it.';
      $('fDates').innerHTML = ds.map(function (d) { var k = key(d); return '<button type="button" class="chip' + (skipped[k] ? '' : ' on') + '" data-k="' + k + '">' + esc(new Date(Date.UTC(d.y, d.m, d.d)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })) + '</button>'; }).join('');
    }
    if ($('fRepeat')) {
      $('fRepeat').onchange = syncRepeat; $('fUntil').onchange = syncRepeat; $('fDate').onchange = syncRepeat;
      $('fDates').onclick = function (ev) { var c = ev.target.closest('[data-k]'); if (c) { skipped[c.dataset.k] = !skipped[c.dataset.k]; syncRepeat(); } };
    }
    $('ef').onsubmit = function (ev) {
      ev.preventDefault();
      var d = ymd($('fDate').value), s = $('fStart').value.split(':').map(Number), z = $('fEnd').value.split(':').map(Number);
      var startsAt = centerTime(d.y, d.m, d.d, s[0], s[1]), endsAt = centerTime(d.y, d.m, d.d, z[0], z[1]);
      if (endsAt <= startsAt) endsAt += 86400000;
      var f = $('fFormat').value;
      var lk = $('fLoc').value, pid = $('fSaved').value;
      if (f !== 'in_person' && !/^https:\/\//.test($('fUrl').value.trim())) { $('fErr').textContent = 'Add the join link (https://…) for an online or hybrid event.'; return; }
      if (f !== 'online' && lk === 'home' && $('fAccess').value === 'public') { $('fErr').textContent = 'A program in a private home can’t be Public. Choose the audience Community or Initiates.'; return; }
      if (f !== 'online' && lk === 'home' && !$('fCity').value.trim()) { $('fErr').textContent = 'Add the city of the private home.'; return; }
      var payload = { title: $('fTitle').value, format: f, access: $('fAccess').value, kind: $('fKind').value, children: $('fKids').checked, startsAt: startsAt, endsAt: endsAt, timezone: TZ,
        onlineUrl: f === 'in_person' ? '' : $('fUrl').value, description: $('fDesc').value };
      if (f !== 'online') {
        payload.locationKind = lk;
        if (lk === 'home') payload.city = $('fCity').value.trim();
        else if ((lk === 'partner' || lk === 'other') && pid) payload.placeId = pid;
        else if (lk === 'partner' || lk === 'other') { payload.venue = $('fVenue').value; payload.address = $('fAddr').value; payload.placeId = null; }
      }
      var freq = !ed && $('fRepeat') && $('fRepeat').value;
      if (freq) {
        var dur = endsAt - startsAt;
        payload.repeat = { freq: freq };
        payload.occurrences = dates().filter(function (o) { return !skipped[key(o)]; }).map(function (o) { var t = centerTime(o.y, o.m, o.d, s[0], s[1]); return { startsAt: t, endsAt: t + dur }; });
        if (!payload.occurrences.length) { $('fErr').textContent = 'Every date is skipped.'; return; }
        payload.startsAt = payload.occurrences[0].startsAt; payload.endsAt = payload.occurrences[0].endsAt;
      }
      var scopeEl = b.querySelector('input[name="fScope"]:checked'), scope = scopeEl && scopeEl.value !== 'this' ? '?scope=' + scopeEl.value : '';
      $('fErr').textContent = flyer ? 'Uploading flyer…' : 'Saving…';
      var keep = payload.venue && $('fKeepPl').checked ? S.api('POST', '/api/admin/places', { kind: lk, name: payload.venue, address: payload.address }).then(function (j) { payload.placeId = j.place.id; }) : Promise.resolve();
      var up = keep.then(function () { return flyer ? S.api('POST', '/api/admin/flyers', { mime: 'image/jpeg', full: flyer.full, thumb: flyer.thumb, versions: flyer.versions }).then(function (j) { return j.flyerId; }) : null; });
      up.then(function (flyerId) {
        if (!ed) { var fid = flyerId || (dup && !flyerRemove && e.flyerId) || null; if (fid) payload.flyerId = fid; return S.api('POST', '/api/admin/events', payload); }
        return S.api('PATCH', '/api/admin/events/' + encodeURIComponent(e.id) + scope, payload).then(function (j) {
          var fl = flyerId ? S.api('PUT', '/api/admin/events/' + encodeURIComponent(e.id) + '/flyer' + scope, { flyerId: flyerId })
            : flyerRemove && e.flyerId ? S.api('DELETE', '/api/admin/events/' + encodeURIComponent(e.id) + '/flyer' + scope) : Promise.resolve();
          return fl.then(function () { return j; });
        });
      }).then(function (j) {
        closeSheet();
        toast(ed ? 'Saved.' : (j.count > 1 ? j.count + ' events created.' : 'Event created.'));
        location.hash = '#event/' + encodeURIComponent((j.event && j.event.id) || e.id);
        if (ed) drawEvent(e.id);
      }).catch(function (x) { $('fErr').textContent = x.message; });
    };
  }
  /* ---------- Message templates (v0.49, B-036): Settings → Message templates (Super Admins and Admins) ---------- */
  function drawTemplates() {
    loading();
    S.api('GET', '/api/srm/templates').then(function (j) {
      var ed = j.templates || {}, FU = T.srm.FU, DEF = T.srm.TPL;
      var sample = { name: 'Priya Sample', eventTitle: 'Sunday Satsang', eventId: 'sample', eventStart: Date.now() + 3 * 86400000, lastVisitAt: Date.now() - 6 * 7 * 86400000 };
      app.innerHTML = '<div class="sec-head page-head"><h1>Message templates</h1><a class="btn btn-ghost btn-sm" href="#settings">← Settings</a></div>' +
        '<p class="small muted page-intro">The messages Host Admins and admins start from in Follow-ups and the SRM portal. Each has an email (with a subject) and a short text for Text and WhatsApp. ' +
        'Fill-ins in curly brackets are replaced for each person: {first name} {program} {program date} {program link} {weeks} {upcoming link} {my name}. The signature is added for you.</p>' +
        Object.keys(DEF).map(function (k) {
          var t = ed[k] || DEF[k];
          return '<div class="card tpl" data-k="' + k + '"><div class="sec-head"><h2>' + esc(FU[k][0]) + '</h2><span class="small muted">' + esc(FU[k][1]) + (ed[k] ? ' · edited ' + esc(day(ed[k].updatedAt)) : ' · starting text') + '</span></div>' +
            '<label class="field">Subject</label><input class="input" data-f="subject" maxlength="150" value="' + esc(t.subject) + '">' +
            '<label class="field">Email</label><textarea class="input" data-f="body" rows="9" maxlength="4000">' + esc(t.body) + '</textarea>' +
            '<label class="field">Short text (Text and WhatsApp)</label><textarea class="input" data-f="short" rows="3" maxlength="600">' + esc(t.short) + '</textarea>' +
            '<div class="actions-inline"><button class="btn btn-primary btn-sm" type="button" data-save>Save</button><button class="btn btn-ghost btn-sm" type="button" data-prev>Preview</button>' +
            (ed[k] ? '<button class="btn btn-ghost btn-sm" type="button" data-reset>Back to the starting text</button>' : '') + '</div><pre class="tpl-prev" hidden></pre></div>';
        }).join('');
      app.querySelectorAll('.tpl').forEach(function (c) {
        var k = c.dataset.k, val = function (f) { return c.querySelector('[data-f="' + f + '"]').value; };
        c.querySelector('[data-save]').onclick = function () {
          S.api('PUT', '/api/admin/templates/' + k, { subject: val('subject'), body: val('body'), short: val('short') }).then(function () { toast('Saved.'); drawTemplates(); }, function (x) { toast(x.message); });
        };
        c.querySelector('[data-prev]').onclick = function () {
          var o = {}; o[k] = { subject: val('subject'), body: val('body'), short: val('short') };
          var m = T.srm.message(Object.assign({ kind: k }, sample), HOME, first((S.user() || {}).name), o), pr = c.querySelector('.tpl-prev');
          pr.textContent = 'Subject: ' + m.subject + '\n\n' + m.body + '\n— Short text —\n' + m.short; pr.hidden = false;
        };
        var r = c.querySelector('[data-reset]');
        if (r) r.onclick = function () { S.api('DELETE', '/api/admin/templates/' + k).then(function () { toast('Back to the starting text.'); drawTemplates(); }, function (x) { toast(x.message); }); };
      });
    }).catch(fail);
  }
  /* ---------- Possible duplicates (v0.48): same name or same phone; a Super Admin merges, anyone can say "not the same person" ---------- */
  function dupSheet() {
    var b = sheet('<h2 class="sheet-title">Possible duplicates</h2><p class="small muted">People with the same name or the same phone number. Merging moves everything into the account you keep; the other sign-in then opens it. ' +
      (role === 'owner' ? '' : 'Only a Super Admin can merge two accounts that have both signed in.') + '</p><div id="dupL"><p class="muted">Looking…</p></div><div class="actions"><button class="btn btn-ghost" data-close type="button">Close</button></div>');
    var one = function (x) { return '<b>' + esc(x.name || '(no name)') + '</b><br><small>' + esc(x.email || '') + '<br>' + (x.signedIn ? 'Signed in · last seen ' + esc(day(x.lastSeenAt)) : 'Never signed in') + ' · ' + x.visits + (x.visits === 1 ? ' check-in' : ' check-ins') + '</small>'; };
    var draw = function () {
      S.api('GET', '/api/admin/people/duplicates').then(function (j) {
        var pairs = j.pairs || [];
        $('dupL').innerHTML = pairs.length ? pairs.map(function (d, i) {
          var can = function (from) { return !from.signedIn || role === 'owner'; };
          return '<div class="ad-row dup-row" data-i="' + i + '"><div class="dup-pair"><div>' + one(d.a) + '</div><div>' + one(d.b) + '</div></div><small class="muted">' + esc(d.why) + '</small>' +
            '<div class="actions-inline">' + (can(d.b) ? '<button class="btn btn-ghost btn-sm" data-keep="a">Keep the first, merge the second</button>' : '') +
            (can(d.a) ? '<button class="btn btn-ghost btn-sm" data-keep="b">Keep the second, merge the first</button>' : '') +
            '<button class="btn btn-ghost btn-sm" data-not>Not the same person</button></div></div>';
        }).join('') : '<p class="muted">No possible duplicates. 🙏</p>';
        b.querySelectorAll('.dup-row').forEach(function (row) {
          var d = pairs[Number(row.dataset.i)];
          row.querySelectorAll('[data-keep]').forEach(function (k) { k.onclick = function () {
            var keep = d[k.dataset.keep], from = d[k.dataset.keep === 'a' ? 'b' : 'a'];
            if (!window.confirm('Merge ' + from.name + ' (' + from.email + ') into ' + keep.name + ' (' + keep.email + ')? This can’t be undone.')) return;
            S.api('POST', '/api/admin/people/merge', { from: from.userId, into: keep.userId, confirm: true }).then(function () { toast('Merged.'); draw(); }, function (x) { toast(x.message); });
          }; });
          row.querySelector('[data-not]').onclick = function () { S.api('POST', '/api/admin/people/duplicates', { a: d.a.userId, b: d.b.userId }).then(function () { row.remove(); }, function (x) { toast(x.message); }); };
        });
      }, function (x) { $('dupL').textContent = x.message; });
    };
    draw();
  }
  /* ---------- Host Admins of a person (v0.48): who looks after them in the SRM portal ---------- */
  function hostsBox(uid, nm) {
    var draw = function () {
      S.api('GET', '/api/admin/users/' + encodeURIComponent(uid) + '/hosts').then(function (j) {
        if (!$('pHosts')) return;
        var mine = j.hosts.map(function (h) { return h.email; });
        $('pHosts').innerHTML = (j.hosts.length ? j.hosts.map(function (h) { return '<span class="tag">' + esc(h.name) + '</span>'; }).join(' ') : 'Nobody yet') +
          ' <button class="btn btn-ghost btn-sm" type="button" id="hEdit">Change</button>';
        $('hEdit').onclick = function () {
          var b = sheet('<h2 class="sheet-title">Host Admins for ' + esc(nm) + '</h2><p class="small muted">The center team members who look after ' + esc(nm) + ' in the SRM portal (sosmn.org/srm). One or more.</p>' +
            '<div id="hList">' + j.choices.map(function (c) { return '<label class="chk block"><input type="checkbox" value="' + esc(c.email) + '"' + (mine.indexOf(c.email) >= 0 ? ' checked' : '') + '> ' + esc(c.name) + ' <span class="muted small">' + esc(c.email) + '</span></label>'; }).join('') + '</div>' +
            (j.choices.length ? '' : '<p class="muted">Add Host Admins in Team first.</p>') +
            '<div class="actions"><button class="btn btn-ghost" data-close type="button">Cancel</button><button class="btn btn-primary" type="button" id="hSave">Save</button></div>');
          $('hSave').onclick = function () {
            var want = [].map.call(b.querySelectorAll('#hList input:checked'), function (c) { return c.value; });
            var add = want.filter(function (e) { return mine.indexOf(e) < 0; }), rem = mine.filter(function (e) { return want.indexOf(e) < 0; });
            Promise.all(add.map(function (e) { return S.api('POST', '/api/admin/hosts/assign', { userIds: [uid], host: e }); })
              .concat(rem.map(function (e) { return S.api('POST', '/api/admin/hosts/assign', { userIds: [uid], host: e, remove: true }); })))
              .then(function () { closeSheet(); toast('Host Admins saved.'); draw(); }, function (x) { toast(x.message); });
          };
        };
      }, function (x) { if ($('pHosts')) $('pHosts').textContent = x.message; });
    };
    draw();
  }
  /* ---------- saved places (v0.46): partner organizations and other places used again and again ---------- */
  function placesSheet() {
    var b = sheet('<h2 class="sheet-title">Saved places</h2><p class="small muted">Partner organizations and other places you use again. The Meditation Center is built in. Private homes are never saved.</p><div id="plList"><p class="muted">Loading…</p></div>' +
      '<form id="plForm"><input type="hidden" id="plId"><div class="grid2"><div><label class="field" for="plKind">Kind</label><select class="input" id="plKind"><option value="partner">Partner organization</option><option value="other">Other place</option></select></div>' +
      '<div><label class="field" for="plName">Name</label><input class="input" id="plName" required maxlength="120"></div></div>' +
      '<label class="field" for="plAddr">Address</label><input class="input" id="plAddr" required maxlength="200">' +
      '<p class="error" id="plErr"></p><div class="actions"><button class="btn btn-ghost" data-close type="button">Close</button><button class="btn btn-primary" type="submit" id="plSave">Add place</button></div></form>');
    var list = [];
    function draw() {
      S.api('GET', '/api/admin/places').then(function (r) {
        list = r.places || [];
        $('plList').innerHTML = list.length ? list.map(function (p) { return '<div class="ad-row"><div><b>' + esc(p.name) + '</b> <span class="muted small">' + (p.kind === 'partner' ? 'Partner' : 'Other') + '</span><div class="small muted">' + esc(p.address) + '</div></div>' +
          '<span><button class="btn btn-ghost btn-sm" type="button" data-ed="' + esc(p.id) + '">Edit</button> <button class="btn btn-ghost btn-sm" type="button" data-rm="' + esc(p.id) + '">Remove</button></span></div>'; }).join('') : '<p class="muted">No saved places yet.</p>';
      }, function (x) { $('plList').textContent = x.message; });
    }
    $('plList').onclick = function (ev) {
      var t = ev.target.closest('[data-ed],[data-rm]'); if (!t) return;
      if (t.dataset.rm) { S.api('DELETE', '/api/admin/places/' + encodeURIComponent(t.dataset.rm)).then(function () { toast('Removed. Events already set there keep their place.'); draw(); }, function (x) { $('plErr').textContent = x.message; }); return; }
      var p = list.filter(function (x) { return x.id === t.dataset.ed; })[0]; if (!p) return;
      $('plId').value = p.id; $('plKind').value = p.kind; $('plName').value = p.name; $('plAddr').value = p.address; $('plSave').textContent = 'Save place';
    };
    $('plForm').onsubmit = function (ev) {
      ev.preventDefault();
      var id = $('plId').value, body = { kind: $('plKind').value, name: $('plName').value, address: $('plAddr').value };
      S.api(id ? 'PUT' : 'POST', '/api/admin/places' + (id ? '/' + encodeURIComponent(id) : ''), body).then(function () {
        $('plId').value = ''; $('plName').value = ''; $('plAddr').value = ''; $('plSave').textContent = 'Add place'; $('plErr').textContent = ''; toast('Saved.'); draw();
      }, function (x) { $('plErr').textContent = x.message; });
    };
    draw();
    return b;
  }
  function prepareFlyer(file) {
    if (file.size > 25 * 1024 * 1024) return Promise.reject(new Error('That image is too large (over 25 MB).'));
    return new Promise(function (res, rej) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () { URL.revokeObjectURL(url); res(img); };
      img.onerror = function () { URL.revokeObjectURL(url); rej(new Error('That file isn’t an image this browser can read. Use JPG or PNG.')); };
      img.src = url;
    }).then(function (img) {
      function scaled(max, q) {
        var w = img.naturalWidth, h = img.naturalHeight, k = Math.min(1, max / Math.max(w, h)), c = document.createElement('canvas');
        c.width = Math.round(w * k); c.height = Math.round(h * k);
        var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
        return c.toDataURL('image/jpeg', q).split(',')[1];
      }
      var full = scaled(1600, 0.82); if (full.length > 1100000) full = scaled(1200, 0.72);
      var thumb = scaled(320, 0.8);
      return { full: b64u(full), thumb: b64u(thumb), thumbData: thumb, versions: picVersions(img) };
    });
  }
  // v0.37: the WebP versions the site shows (full 1600 px, medium 800 px for cards and the event page, thumb 320 px).
  // A browser that can't make WebP (older Safari) makes JPEGs instead; the server takes either.
  var PIC_SIZES = { full: [1600, 0.8, 560000], medium: [800, 0.78, 240000], thumb: [320, 0.75, 64000] };
  function b64u(s) { return s.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function picVersions(img) {
    var out = {};
    Object.keys(PIC_SIZES).forEach(function (k) {
      var max = PIC_SIZES[k][0], q = PIC_SIZES[k][1], limit = PIC_SIZES[k][2], w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
      var r = Math.min(1, max / Math.max(w, h)), c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(w * r)); c.height = Math.max(1, Math.round(h * r));
      var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, c.width, c.height);
      var url, mime;
      for (var tries = 0; tries < 4; tries++, q -= 0.1) {
        url = c.toDataURL('image/webp', q); mime = 'image/webp';
        if (url.indexOf('data:image/webp') !== 0) { url = c.toDataURL('image/jpeg', q); mime = 'image/jpeg'; }
        if (url.length * 0.75 < limit) break;
      }
      out[k] = { mime: mime, data: b64u(url.split(',')[1]) };
    });
    return out;
  }
  // Converts pictures uploaded before v0.37: each one is fetched as JPEG, re-made in the sizes above and saved back. The JPEGs stay.
  function convertPictures(ids, onStep) {
    var done = 0, failed = 0, saved = 0;
    var one = function (id) {
      return fetch(S.CFG.apiBase + '/api/flyers/' + encodeURIComponent(id) + '?fmt=jpg', { mode: 'cors' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.blob(); })
        .then(function (b) { return new Promise(function (res, rej) { var u = URL.createObjectURL(b), im = new Image(); im.onload = function () { URL.revokeObjectURL(u); res(im); }; im.onerror = function () { URL.revokeObjectURL(u); rej(new Error('unreadable')); }; im.src = u; }); })
        .then(function (im) { return S.api('PUT', '/api/admin/flyers/' + encodeURIComponent(id) + '/versions', { versions: picVersions(im) }); })
        .then(function (j) { saved += j.bytes || 0; }, function () { failed++; })
        .then(function () { done++; onStep(done, failed, saved); });
    };
    return ids.reduce(function (p, id) { return p.then(function () { return one(id); }); }, Promise.resolve()).then(function () { return { done: done, failed: failed, bytes: saved }; });
  }

  /* =====================================================================
   * Invite
   * ===================================================================== */
  // The welcome email: one HTML file with built-in styles for iContact (or any email service). Plain and readable on phones.
  function welcomeEmailHtml(link) {
    var navy = '#043a5b', gold = '#b8860b';
    var step = function (n, title, txt) { return '<tr><td style="padding:8px 0;vertical-align:top;width:36px"><div style="width:28px;height:28px;border-radius:14px;background:' + navy + ';color:#fff;font:bold 14px/28px Arial,sans-serif;text-align:center">' + n + '</div></td>' +
      '<td style="padding:8px 0 8px 8px;font:16px/1.5 Arial,sans-serif;color:#222"><b>' + title + '</b><br>' + txt + '</td></tr>'; };
    return '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Welcome to sosmn.org</title></head>' +
      '<body style="margin:0;padding:0;background:#f6f1e7"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f1e7"><tr><td align="center" style="padding:24px 12px">' +
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:12px">' +
      '<tr><td style="padding:28px 28px 8px;text-align:center"><img src="' + SITE + '/img/sos-logo-192.png" width="96" height="60" alt="Science of Spirituality" style="display:inline-block">' +
        '<h1 style="font:bold 26px/1.3 Georgia,serif;color:' + navy + ';margin:12px 0 4px">Welcome to sosmn.org</h1><p style="font:15px/1.5 Arial,sans-serif;color:#555;margin:0">Science of Spirituality · Minneapolis Meditation Center</p></td></tr>' +
      '<tr><td style="padding:16px 28px;font:16px/1.6 Arial,sans-serif;color:#222"><p style="margin:0 0 12px">Namaste,</p>' +
        '<p style="margin:0 0 12px">Our center now has its own site for programs and satsangs, the weekly newsletter, seva teams and Meditation Copilot. Please sign in once so we can stay in touch and, if you do seva, so you can see your team.</p>' +
        '<table role="presentation" cellpadding="0" cellspacing="0" width="100%">' +
          step(1, 'Sign in with this email address', 'Use the email this message came to, with Google or Microsoft. (Not Gmail or Outlook? Google lets you sign in with your current email address too.)') +
          step(2, 'Check your details', 'Your name, phone and ZIP code. Kept confidential by the center’s volunteers.') +
          step(3, 'See your seva', 'If you’re on a seva team, read your role and press <i>Accept</i>.') +
        '</table></td></tr>' +
      '<tr><td align="center" style="padding:8px 28px 24px"><a href="' + link + '" style="display:inline-block;background:' + navy + ';color:#ffffff;font:bold 17px Arial,sans-serif;text-decoration:none;padding:14px 32px;border-radius:30px">Sign in to sosmn.org</a>' +
        '<p style="font:13px/1.5 Arial,sans-serif;color:#777;margin:10px 0 0">Or open ' + link.replace(/\?.*$/, '') + '</p></td></tr>' +
      '<tr><td style="padding:16px 28px 28px;border-top:3px solid ' + gold + ';font:14px/1.6 Arial,sans-serif;color:#555">Questions? Reply to this email, write to <a href="mailto:MinneapolisCenter@sos.org" style="color:' + navy + '">MinneapolisCenter@sos.org</a>, or message us on WhatsApp # 612-216-4444.<br><br>' +
        'With warm regards,<br>Science of Spirituality Minneapolis Meditation Center<br>4054 Van Buren St NE, Columbia Heights, MN 55421<br><a href="' + HOME + '/" style="color:' + navy + '">sosmn.org</a> · www.sos.org</td></tr>' +
      '</table></td></tr></table></body></html>';
  }
  function drawInvite() {
    loading();
    S.api('GET', '/api/events?from=' + Date.now() + '&to=' + (Date.now() + 120 * 86400000)).then(function (j) {
      var list = (j.events || []).filter(function (e) { return e.status !== 'cancelled' && e.access === 'public'; });
      app.innerHTML = '<div class="sec-head page-head"><h1>Invite</h1></div><div class="grid2 top"><div class="card">' +
        '<p class="small">Invite seekers to sosmn.org, to a specific event, and optionally to Meditation Copilot. Invitation links open sosmn.org directly, even from outside Minnesota.</p>' +
        '<label class="field" for="ivEvent">Event <span class="muted">(optional)</span></label><select class="input" id="ivEvent"><option value="">No specific event: the events home page</option>' +
          list.map(function (e) { return '<option value="' + esc(e.id) + '">' + esc(fmt(e.startsAt, { month: 'short', day: 'numeric' }) + ' · ' + e.title) + '</option>'; }).join('') + '</select>' +
        '<label class="check"><input type="checkbox" id="ivCopilot"> Also invite them to try Meditation Copilot (prototype)</label>' +
        '<label class="field" for="ivNote">Personal note <span class="muted">(optional)</span></label><textarea class="input" id="ivNote" rows="2" placeholder="It was lovely to meet you at…"></textarea>' +
        '<label class="field" for="ivTo">Email addresses</label><textarea class="input" id="ivTo" rows="3" placeholder="one@example.com, two@example.com"></textarea><p class="small muted" id="ivCount"></p>' +
        '<label class="field" for="ivSubj">Subject</label><input class="input" id="ivSubj">' +
        '<label class="field" for="ivBody">Message</label><textarea class="input" id="ivBody" rows="11"></textarea>' +
        '<div class="adm-actions"><button class="btn btn-primary" id="ivEmail" type="button">Open in my email app</button><button class="btn btn-ghost" id="ivCopy" type="button">Copy message (WhatsApp, text)</button></div>' +
        '<p class="small muted">Addresses go in Bcc and the email is sent from your own account. Only invite people who are happy to hear from the center.</p></div>' +
        '<div class="card"><h2>Preview</h2><div class="wa-preview"><div class="wa-bubble" id="ivPrev"></div></div></div></div>' +
        // First sign-in for satsang members, initiates and sevadars
        '<div class="card"><h2>Welcome satsang members to sosmn.org</h2><p class="small">For people who come to satsang or do seva but haven’t signed in yet. ' +
          '<b>1.</b> Add them in <a href="#people">People → Add people</a> (status, culture, teams) so everything is ready. <b>2.</b> Send the welcome: they sign in with <b>the same email</b> at ' + esc(SITE.replace('https://', '')) + '/welcome. ' +
          '<b>3.</b> A week later, filter People by <i>Never signed in</i> and remind them.</p>' +
          '<div class="adm-actions"><button class="btn btn-primary btn-sm" id="wlHtml" type="button">⬇ Welcome email (HTML for iContact)</button><button class="btn btn-ghost btn-sm" id="wlWa" type="button">Copy WhatsApp message</button>' +
          '<button class="btn btn-ghost btn-sm" id="wlPoster" type="button">🖨 Sign-in poster (QR)</button></div>' +
          '<p class="small muted">In iContact: create a message from the HTML file and send it to your satsang list (iContact adds the unsubscribe link). Use the same email list you added in People, so the emails match.</p></div>';
      var byId = {}; list.forEach(function (e) { byId[e.id] = e; });
      var touched = false;
      function build() {
        var e = byId[$('ivEvent').value], cp = $('ivCopilot').checked, note = $('ivNote').value.trim();
        var link = e ? eventLink(e, '&ref=invite') : SITE + '/?ref=invite';
        var subj = e ? 'Invitation: ' + e.title + ' · ' + fmt(e.startsAt, { weekday: 'short', month: 'short', day: 'numeric' }) : 'An invitation to meditate with us in Minneapolis';
        var bodyTxt = 'Namaste,\n\n' + (note ? note + '\n\n' : '') +
          (e ? 'You’re warmly invited to ' + e.title + ' on ' + whenText(e) + (e.format !== 'online' ? ' at ' + (e.venue || 'the Minneapolis Meditation Center') : ' (online)') + '. It’s free and open to all.\n\nDetails and RSVP: ' + link
            : 'You’re warmly invited to the free meditation programs at the Science of Spirituality Minneapolis Meditation Center in Columbia Heights.\n\nSee upcoming events and RSVP: ' + link) +
          (cp ? '\n\nTo build a daily practice at home, you’re also welcome to try Meditation Copilot, a prototype app our volunteers are testing (not officially approved): ' + COPILOT : '') +
          '\n\nWith warm regards,\nScience of Spirituality Minneapolis Meditation Center\nMinneapolisCenter@sos.org · WhatsApp: https://wa.me/16122164444';
        if (!touched) { $('ivSubj').value = subj; $('ivBody').value = bodyTxt; }
        $('ivPrev').innerHTML = esc($('ivBody').value).replace(/\n/g, '<br>');
        var to = emails(); $('ivCount').textContent = to.length + (to.length === 1 ? ' address' : ' addresses');
      }
      function emails() { return ($('ivTo').value.match(/[^\s,;<>"]+@[^\s,;<>"]+\.[^\s,;<>"]+/g) || []).filter(function (x, i, a) { return a.indexOf(x) === i; }); }
      ['ivEvent', 'ivCopilot', 'ivNote'].forEach(function (id) { $(id).oninput = $(id).onchange = function () { touched = false; build(); }; });
      $('ivTo').oninput = build;
      $('ivBody').oninput = $('ivSubj').oninput = function () { touched = true; build(); };
      build();
      $('ivEmail').onclick = function () {
        var to = emails(); if (!to.length) { toast('Add at least one email address.'); return; }
        var href = 'mailto:' + encodeURIComponent(me.email || 'MinneapolisCenter@sos.org') + '?bcc=' + encodeURIComponent(to.join(',')) + '&subject=' + encodeURIComponent($('ivSubj').value) + '&body=' + encodeURIComponent($('ivBody').value);
        report('invite_email', $('ivEvent').value || 'site', to.length + ' addresses' + ($('ivCopilot').checked ? ' + Copilot' : ''));
        location.href = href;
      };
      $('ivCopy').onclick = function () { copy($('ivBody').value, 'Invitation copied. Paste it into WhatsApp or a text.'); report('invite_copy', $('ivEvent').value || 'site', $('ivCopilot').checked ? 'with Copilot' : ''); };
      var wl = SITE + '/welcome/?ref=welcome';
      $('wlHtml').onclick = function () { saveFile('sosmn-welcome-email.html', welcomeEmailHtml(wl), 'text/html;charset=utf-8'); report('welcome_email', 'site', 'downloaded'); };
      $('wlWa').onclick = function () {
        copy('Namaste 🙏\n\nThe Minneapolis Meditation Center now has its own site for programs, satsangs, the newsletter and seva: sosmn.org.\n\n' +
          'Please sign in once, using the email address the center sends you messages to (with Google or Microsoft), and check your details:\n' + wl + '\n\n' +
          'If you do seva, you’ll see your team there. Questions? Reply here or write to MinneapolisCenter@sos.org.\n\nWith warm regards,\nScience of Spirituality Minneapolis Meditation Center\nsosmn.org · www.sos.org', 'Copied. Paste it into the WhatsApp group.');
        report('welcome_copy', 'site', 'WhatsApp');
      };
      $('wlPoster').onclick = function () { printPage('Sign in to sosmn.org', '<div style="font-size:48px">🙏</div><h1>Welcome to sosmn.org</h1><p>Scan to sign in, check your details and see your seva teams</p><div class="qr">' + qrSvg(wl) + '</div>' +
        '<p>Sign in with the email the center sends you messages to.</p><p class="small">' + esc(SITE.replace('https://', '')) + '/welcome</p>'); };
    }).catch(fail);
  }

  /* =====================================================================
   * People
   * ===================================================================== */
  var pq = '', pNever = false, pSort = 'new', pPage = 1, pStage = '', pCult = '';
  var pPick = false, pSel = {}, pHostList = null;   // v0.48: choosing people to assign to a Host Admin
  // Add people by email before they sign in: one person, or a pasted list (from a spreadsheet: name, email, status, culture, team, job role).
  // Status and culture are set here; teams (Seva Coordinator) are added in the Seva section's way, with its rules.
  var ST_IN = { 'new seeker': 'seeker', seeker: 'seeker', satsangi: 'satsangi', initiate: 'initiate' };
  function addPeople() {
    var b = sheet('<h2 class="sheet-title">Add people</h2><p class="small muted">Add people by email before they sign in. They show as <b>Never signed in</b> until they sign in to sosmn.org with <b>that email</b>; then their status, culture and seva teams are all there.</p>' +
      '<div class="grid2"><div><label class="field" for="apN">Name</label><input class="input" id="apN" maxlength="80"></div><div><label class="field" for="apE">Email</label><input class="input" id="apE" type="email"></div></div>' +
      '<div class="grid2"><div><label class="field" for="apS">Status</label><select class="input" id="apS"><option value="">New seeker</option><option value="satsangi">Satsangi</option><option value="initiate">Initiate (confirmed)</option></select></div>' +
      '<div><label class="field" for="apC">Primary culture</label><select class="input" id="apC"><option value="">—</option>' + Object.keys(CULTURE).map(function (k) { return '<option value="' + k + '">' + CULTURE[k] + '</option>'; }).join('') + '</select></div></div>' +
      '<details class="how" id="apMore"><summary>Or paste a list</summary><p class="small muted">One person per line, from a spreadsheet or typed with commas: <b>name, email, status, culture, team, job role</b>. Only name and email are needed. ' +
      'Status: New seeker, Satsangi or Initiate. Culture: English, Indian, Spanish or Other.' + (sevaCoord ? ' Team: as named in Seva (they join as a member).' : ' (Teams are added by the Seva Coordinator.)') + '</p>' +
      '<textarea class="input" id="apL" rows="7" placeholder="Gita Sharma, gita@example.com, Initiate, Indian, Langar, Cook&#10;Raul Diaz, raul@example.com, Satsangi, Spanish"></textarea></details>' +
      '<div id="apOut"></div><p class="error" id="apErr"></p>' +
      '<div class="actions"><button class="btn btn-ghost" data-close type="button">Close</button><button class="btn btn-primary" id="apGo" type="button">Add</button></div>');
    var teams = null;
    var parse = function () {
      var rows = [];
      if ($('apL').value.trim()) $('apL').value.split(/\r?\n/).forEach(function (line) {
        var c = line.split(line.indexOf('\t') >= 0 ? '\t' : ',').map(function (x) { return x.trim(); });
        if (!c.join('') || /^name$/i.test(c[0]) && /mail/i.test(c[1] || '')) return;   // empty line or a header row
        var st = ST_IN[(c[2] || '').toLowerCase()];
        rows.push({ name: c[0], email: c[1] || '', status: st === 'seeker' ? '' : st || '', statusText: c[2] || '', culture: (c[3] || '').toLowerCase(), team: c[4] || '', jobRole: c[5] || '' });
      });
      else if ($('apE').value.trim()) rows.push({ name: $('apN').value.trim(), email: $('apE').value.trim(), status: $('apS').value, culture: $('apC').value, team: '', jobRole: '' });
      return rows;
    };
    b.querySelector('#apGo').onclick = function () {
      var rows = parse(), go = this; $('apErr').textContent = '';
      if (!rows.length) { $('apErr').textContent = 'Enter a name and email, or paste a list.'; return; }
      var bad = rows.filter(function (r) { return r.statusText && !ST_IN[r.statusText.toLowerCase()] || r.culture && !CULTURE[r.culture]; });
      if (bad.length) { $('apErr').textContent = 'Check status / culture on: ' + bad.map(function (r) { return r.email || r.name; }).join(', '); return; }
      go.disabled = true;
      var withTeam = rows.filter(function (r) { return r.team; });
      (withTeam.length && sevaCoord ? S.api('GET', '/api/seva/teams?all=1').then(function (j) { teams = j.teams; }) : Promise.resolve()).then(function () {
        return S.api('POST', '/api/admin/people', { people: rows.map(function (r) { return { name: r.name, email: r.email, status: r.status, culture: r.culture }; }) });
      }).then(function (j) {
        // Then the teams, one by one (the Seva rules apply: e.g. a New seeker can only help)
        var res = j.results, chain = Promise.resolve();
        rows.forEach(function (r, i) {
          var x = res[i]; x.teamNote = '';
          if (!r.team || x.error) return;
          if (!sevaCoord) { x.teamNote = 'team not added (Seva Coordinator only)'; return; }
          var tm = (teams || []).filter(function (t) { return t.name.toLowerCase() === r.team.toLowerCase(); })[0];
          if (!tm) { x.teamNote = 'no team called “' + r.team + '”'; return; }
          chain = chain.then(function () { return S.api('POST', '/api/seva/teams/' + encodeURIComponent(tm.id) + '/members', { userId: x.userId, roleName: r.jobRole })
            .then(function () { x.teamNote = 'on ' + tm.name + (r.jobRole ? ' as ' + r.jobRole : ''); }, function (e) { x.teamNote = tm.name + ': ' + e.message; }); });
        });
        return chain.then(function () {
          $('apOut').innerHTML = '<div class="notice small"><b>' + j.added + ' added</b>' + (j.found ? ', ' + j.found + ' already here' : '') + (j.errors ? ', <b>' + j.errors + ' not added</b>' : '') + '.</div>' +
            '<div class="tbl-wrap"><table class="tbl"><tbody>' + res.map(function (x) {
              return '<tr><td>' + (x.userId ? '<a href="#person/' + encodeURIComponent(x.userId) + '">' + esc(x.name || x.email) + '</a>' : esc(x.email)) + '<br><small class="muted">' + esc(x.email) + '</small></td><td>' +
                (x.error ? '<span class="tag cx">' + esc(x.error) + '</span>' : (x.added ? 'Added' : x.signedIn ? 'Already here (signed in)' : 'Already added') + (x.note ? ' · ' + esc(x.note) : '')) +
                (x.teamNote ? '<br><small>' + esc(x.teamNote) + '</small>' : '') + '</td></tr>';
            }).join('') + '</tbody></table></div><p class="small muted">Next: send them the welcome message (Invite tab).</p>';
          $('apN').value = $('apE').value = $('apL').value = '';
          if ($('pList')) search();
        });
      }).catch(function (x) { $('apErr').textContent = x.message; }).then(function () { go.disabled = false; });
    };
  }
  function drawPeople() { personFrom = 'people';
    var cm = isAdmin() || role === 'comms';
    app.innerHTML = '<div class="sec-head page-head"><h1>People</h1><span class="adm-actions">' + (cm ? '<button class="btn btn-primary btn-sm" id="pAdd" type="button">+ Add people</button><button class="btn btn-soft btn-sm" id="pCsv" type="button">⬇ Download all (CSV)</button>' : '') +
      (isAdmin() ? '<button class="btn btn-ghost btn-sm" id="pDupBtn" type="button">Possible duplicates</button>' : '') +
      (isAdmin() ? '<button class="btn btn-soft btn-sm" id="pHostsBtn" type="button">' + (pPick ? 'Done assigning' : 'Assign Host Admins') + '</button>' : '') + '</span></div>' +
      (pPick ? '<div class="card notice" id="pPickBar"><p class="small"><b>Assign Host Admins:</b> tick people (on any page), choose a Host Admin, then Assign. <span id="pSelN">' + Object.keys(pSel).length + ' chosen</span></p>' +
        '<div class="filters"><select class="input" id="pHost" style="max-width:280px"><option value="">Choose a Host Admin…</option>' + (pHostList || []).map(function (h) { return '<option value="' + esc(h.email) + '">' + esc(h.name) + '</option>'; }).join('') + '</select>' +
        '<button class="btn btn-primary btn-sm" id="pAssign" type="button">Assign</button><button class="btn btn-ghost btn-sm" id="pUnassign" type="button">Remove from them</button><button class="btn btn-ghost btn-sm" id="pClear" type="button">Clear choice</button></div></div>' : '') +
      '<div class="card"><div class="filters"><input type="search" class="input" id="pFind" placeholder="Search by name, email or phone" value="' + esc(pq) + '" autocomplete="off">' +
      '<select class="input" id="pSort" aria-label="Sort by" style="max-width:220px">' + [['new', 'Newest first'], ['old', 'Oldest first'], ['name', 'Name A–Z'], ['seen', 'Last seen']].map(function (o) {
        return '<option value="' + o[0] + '"' + (pSort === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>' +
      '<select class="input" id="pStage" aria-label="Stage" style="max-width:200px"><option value="">Everyone</option>' + [['potential', 'Potential'], ['new', 'New'], ['seeker', 'Seekers'], ['satsangi', 'Satsangis'], ['initiate', 'Initiates']].map(function (o) {
        return '<option value="' + o[0] + '"' + (pStage === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>' +
      '<select class="input" id="pCult" aria-label="Culture" style="max-width:200px"><option value="">Any culture</option>' + Object.keys(CULTURE).concat('none').map(function (k) {
        return '<option value="' + k + '"' + (pCult === k ? ' selected' : '') + '>' + (k === 'none' ? 'Culture not set' : CULTURE[k]) + '</option>'; }).join('') + '</select>' +
      (cm ? '<label class="chk"><input type="checkbox" id="pNever"' + (pNever ? ' checked' : '') + '> Never signed in</label>' : '') + '</div><div id="pList" style="margin-top:10px"></div></div>';
    if ($('pNever')) $('pNever').onchange = function () { pNever = this.checked; pPage = 1; search(); };
    $('pSort').onchange = function () { pSort = this.value; pPage = 1; search(); };
    $('pStage').onchange = function () { pStage = this.value; pPage = 1; search(); };
    $('pCult').onchange = function () { pCult = this.value; pPage = 1; search(); };
    if ($('pAdd')) $('pAdd').onclick = addPeople;
    if ($('pDupBtn')) $('pDupBtn').onclick = dupSheet;
    if ($('pHostsBtn')) $('pHostsBtn').onclick = function () {
      if (pPick) { pPick = false; pSel = {}; drawPeople(); return; }
      S.api('GET', '/api/admin/hosts').then(function (j) { pHostList = j.hosts; pPick = true; drawPeople(); }, function (x) { toast(x.message); });
    };
    if (pPick) {
      var bulk = function (remove) {
        var ids = Object.keys(pSel), host = $('pHost').value;
        if (!ids.length) { toast('Tick the people first.'); return; }
        if (!host) { toast('Choose a Host Admin.'); return; }
        S.api('POST', '/api/admin/hosts/assign', { userIds: ids, host: host, remove: remove }).then(function (j) {
          toast((remove ? 'Removed from ' : 'Assigned to ') + $('pHost').selectedOptions[0].textContent + ': ' + j.count + (j.count === 1 ? ' person.' : ' people.'));
          pSel = {}; search(); $('pSelN').textContent = '0 chosen';
        }, function (x) { toast(x.message); });
      };
      $('pAssign').onclick = function () { bulk(false); };
      $('pUnassign').onclick = function () { bulk(true); };
      $('pClear').onclick = function () { pSel = {}; search(); $('pSelN').textContent = '0 chosen'; };
    }
    var t = null;
    $('pFind').oninput = function () { clearTimeout(t); t = setTimeout(function () { pq = $('pFind').value.trim(); pPage = 1; search(); }, 250); };
    if ($('pCsv')) $('pCsv').onclick = function () {
      if (!window.confirm('Download everyone’s name, email, ZIP code, phone, dates and points as a spreadsheet?\n\nThis is private information: keep the file safe, share it only with the center team, and delete it when you’re done. The download is recorded in Activity.')) return;
      var b = this; b.disabled = true;
      S.api('GET', '/api/admin/people/export').then(function (j) {
        saveFile(j.filename, j.csv, 'text/csv;charset=utf-8'); toast(j.rows + ' people downloaded.');
      }).catch(function (x) { toast(x.message); }).then(function () { b.disabled = false; });
    };
    search(); $('pFind').focus();
  }
  // Save text as a file on this computer
  function saveFile(name, text, type) {
    var u = URL.createObjectURL(new Blob([text], { type: type })), a = document.createElement('a');
    a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 2000);
  }
  // The People list: newest first by default (when they first signed in, or were added), 50 a page
  function search() {
    var page = pPage;
    S.api('GET', '/api/admin/users?q=' + encodeURIComponent(pq) + (pNever ? '&never=1' : '') + (pStage ? '&stage=' + pStage : '') + (pCult ? '&culture=' + pCult : '') + '&sort=' + pSort + '&page=' + page + '&per=50').then(function (j) {
      if (!$('pList')) return;   // they've moved on meanwhile
      var u = j.users || [], total = j.total || 0, pages = Math.max(1, Math.ceil(total / j.per)), from = (j.page - 1) * j.per;
      var when = function (ms) { return ms ? fmt(ms, { month: 'short', day: 'numeric', year: 'numeric' }) + ', ' + fmt(ms, { hour: 'numeric', minute: '2-digit' }) : '—'; };
      var pager = total > j.per ? '<div class="pager"><button class="btn btn-ghost btn-sm" type="button" data-pg="' + (j.page - 1) + '"' + (j.page <= 1 ? ' disabled' : '') + '>‹ Previous</button>' +
        '<span class="small muted">' + (from + 1) + '–' + (from + u.length) + ' of ' + total + '</span>' +
        '<button class="btn btn-ghost btn-sm" type="button" data-pg="' + (j.page + 1) + '"' + (j.page >= pages ? ' disabled' : '') + '>Next ›</button></div>' : '';
      $('pList').innerHTML = (pNever ? '<p class="small muted">' + total + ' added by email who haven’t signed in yet. Send them the welcome message (Invite tab), or merge someone who signed in with another email (open their page).</p>'
          : '<p class="small muted">' + total + (total === 1 ? ' person' : ' people') + (pStage ? ' · ' + LEVEL[pStage] : '') + (pCult ? ' · ' + (pCult === 'none' ? 'culture not set' : CULTURE[pCult]) : '') + (pq ? ' found' : '') + '</p>') +
        (u.length ? u.map(function (x) {
          var never = x.provider === 'manual';
          if (pPick) return '<label class="ad-row link-row pick-row"><input type="checkbox" data-pick="' + esc(x.userId) + '"' + (pSel[x.userId] ? ' checked' : '') + '> <span class="ag-main"><span class="ag-line"><b>' + esc(x.name || '(no name)') + '</b><span class="tag">' + esc(LEVEL[x.stage] || CATEGORY[x.category] || '') + '</span></span><small>' + esc(x.email || '') + ' · ' + x.visits + (x.visits === 1 ? ' check-in' : ' check-ins') + '</small></span></label>';
          return '<a class="ad-row link-row" href="#person/' + encodeURIComponent(x.userId) + '"><span class="ag-main"><span class="ag-line"><b>' + esc(x.name || '(no name)') + '</b><span class="tag">' + esc(LEVEL[x.stage] || CATEGORY[x.category] || 'Seeker') + '</span>' +
            (never ? '<span class="tag warn">Never signed in</span>' : '') + (x.culture ? '<span class="tag">' + esc(CULTURE[x.culture]) + '</span>' : '') +
            (x.blockedAt ? '<span class="tag cx">Blocked</span>' : '') + '</span><small>' + esc(x.email || '') + ' · ' + x.visits + (x.visits === 1 ? ' check-in' : ' check-ins') + '</small>' +
            '<small>' + (never ? 'Added ' : 'First signed in ') + esc(when(x.createdAt)) + (never ? '' : ' · last seen ' + esc(day(x.lastSeenAt))) + '</small></span><span class="muted">›</span></a>';
        }).join('') + pager : '<p class="muted">Nobody found.</p>');
      $('pList').querySelectorAll('[data-pick]').forEach(function (c) { c.onchange = function () { if (c.checked) pSel[c.dataset.pick] = 1; else delete pSel[c.dataset.pick]; if ($('pSelN')) $('pSelN').textContent = Object.keys(pSel).length + ' chosen'; }; });
      $('pList').querySelectorAll('[data-pg]').forEach(function (b) { b.onclick = function () { pPage = Number(b.dataset.pg); search(); $('pList').scrollIntoView({ block: 'start' }); }; });
    }).catch(function (x) { if ($('pList')) $('pList').innerHTML = '<p>' + esc(x.message) + '</p>'; });
  }
  /* =====================================================================
   * Seeker Relationship Management (admins only) — see SOSMN-SRM.md
   * ===================================================================== */
  function first(name) { return String(name || '').trim().split(/\s+/)[0] || 'friend'; }
  function lvTag(lv) { return '<span class="tag lv lv-' + esc(lv) + '">' + esc(LEVEL[lv] || lv) + '</span>'; }
  function ago(ms) { if (!ms) return '—'; var d = Math.round((Date.now() - ms) / 86400000); return d <= 0 ? 'today' : d === 1 ? 'yesterday' : d < 60 ? d + ' days ago' : Math.round(d / 30) + ' months ago'; }
  // v0.48: the ready-to-send messages and follow-up kinds are shared with the SRM portal (sosmn.org/srm): js/types.js → SOS_TYPES.srm
  var TPLX = null;   // v0.49: the edited templates (from the server), over the starting ones
  function message(it) { return T.srm.message(it, HOME, first((S.user() || {}).name), TPLX); }
  var FU = T.srm.FU;

  function drawFollowups() { personFrom = 'followups';
    loading();
    Promise.all([S.api('GET', '/api/admin/followups'), S.api('GET', '/api/srm/templates').catch(function () { return { templates: {} }; })]).then(function (r) {
      var j = r[0]; TPLX = r[1].templates || {};
      var items = j.items || [], send = isAdmin();
      var groups = Object.keys(FU).map(function (k) {
        var list = items.filter(function (x) { return x.kind === k; }); if (!list.length) return '';
        return '<div class="card"><div class="sec-head"><h2>' + esc(FU[k][0]) + ' <span class="count">' + list.length + '</span></h2><span class="small muted">' + esc(FU[k][1]) + '</span></div>' + list.map(function (it, i) {
          var m = message(it), digits = String(it.phone || '').replace(/\D/g, ''); if (digits.length === 10) digits = '1' + digits;
          var detail = it.kind === 'first_visit' || it.kind === 'welcome_back' ? 'Came to ' + esc(it.eventTitle) + ' · ' + esc(day(it.at)) : it.kind === 'no_show' || it.kind === 'getting_started' || it.kind === 'first_rsvp' ? 'Said Going to ' + esc(it.eventTitle) + ' · ' + esc(day(it.at))
            : it.kind === 'orientation' ? it.workshops + ' workshops · ' + it.challenges + ' challenges' : it.kind === 'satsangi' ? it.satsangs90 + ' satsangs in 3 months'
            : it.visits + ' visits · last ' + esc(ago(it.lastVisitAt));
          return '<div class="ad-row fu-row" data-i="' + items.indexOf(it) + '"><span class="ag-main">' + (tabSeen('people') ? '<a href="#person/' + encodeURIComponent(it.userId) + '"><b>' + esc(it.name || '(no name)') + '</b></a> ' : '<b>' + esc(it.name || '(no name)') + '</b> ') + lvTag(it.level) +
            '<small>' + detail + (it.mentorName ? ' · mentor ' + esc(it.mentorName) : '') + '</small></span><span class="fu-acts">' +
            // v0.47: only Super Admins and Admins send (the server gives hosts no contact details); text and WhatsApp only with the person's OK
            (send && m && it.email ? '<a class="btn btn-ghost btn-sm" data-act="mail" href="mailto:' + esc(it.email) + '?subject=' + encodeURIComponent(m.subject) + '&body=' + encodeURIComponent(m.body) + '">✉ Email</a>' : '') +
            (send && m && digits && it.smsOk ? '<a class="btn btn-ghost btn-sm" data-act="sms" href="sms:+' + digits + '?&body=' + encodeURIComponent(m.short) + '">Text</a>' : '') +   // v0.49: the short version
            (send && m && digits && it.smsOk ? '<a class="btn btn-ghost btn-sm" data-act="wa" target="_blank" rel="noopener" href="https://wa.me/' + digits + '?text=' + encodeURIComponent(m.short) + '">WhatsApp</a>' : '') +
            (send && m ? '<button class="btn btn-ghost btn-sm" type="button" data-act="copy">Copy</button>' : '') + (tabSeen('people') && (it.kind === 'mentor' || it.kind === 'satsangi') ? '<a class="btn btn-ghost btn-sm" href="#person/' + encodeURIComponent(it.userId) + '">' + (it.kind === 'mentor' ? 'Assign mentor ›' : 'Open their page ›') + '</a>' : '') +
            '<button class="btn btn-soft btn-sm" type="button" data-act="done">✓ Done</button><button class="btn btn-ghost btn-sm" type="button" data-act="skip" title="Not needed">Skip</button></span></div>';
        }).join('') + '</div>';
      }).join('');
      app.innerHTML = '<div class="sec-head page-head"><h1>Follow-ups</h1><span class="small muted">Admins only</span></div>' +
        '<p class="small muted page-intro">People to reach out to, worked out from what they did. ' + (send ? 'Messages open in your own email, Messages app or WhatsApp so you can make them personal before sending. Text and WhatsApp appear only for people who said OK to texts. Mark each one done (or skip it) and it drops off.' : 'These are the people assigned to you. To reach out to them, with email, text or WhatsApp, use <a href="' + SITE + '/srm/" target="_blank" rel="noopener"><b>My seekers</b> on sosmn.org/srm ↗</a> (Google sign-in only). You can mark one done (or skip it) here when it has been handled.') + '</p>' +
        (send ? '<p class="small muted page-intro">WhatsApp opens on this device. To send from the center’s number, link WhatsApp Business (612-216-4444) on this computer: in WhatsApp Business on the center phone, Settings → Linked devices → Link a device, and scan the code at web.whatsapp.com.</p>' : '') +
        (groups || '<div class="card"><p class="muted">Nothing to follow up right now. 🙏</p></div>');
      app.querySelectorAll('.fu-row').forEach(function (row) {
        var it = items[Number(row.dataset.i)], via = null;   // how it was sent (the last send button used), kept with Done
        var mark = function (st) { S.api('POST', '/api/admin/followups', { userId: it.userId, kind: it.kind, ref: it.ref, status: st, via: st === 'done' ? via : null }).then(function () {
          row.classList.add('gone'); toast(st === 'done' ? 'Marked done.' : 'Skipped.'); setTimeout(drawFollowups, 500); }).catch(function (x) { toast(x.message); }); };
        row.querySelectorAll('[data-act]').forEach(function (b) {
          b.addEventListener('click', function () {
            var act = b.dataset.act, m = message(it);
            if (act === 'mail' || act === 'sms' || act === 'wa') via = { mail: 'email', sms: 'text', wa: 'whatsapp' }[act];
            if (act === 'copy') copy(m.body, 'Message copied.');
            if (act === 'done') mark('done');
            if (act === 'skip') mark('skipped');
          });
        });
      });
    }).catch(fail);
  }

  var jFilter = { level: '', status: '', sevadar: false, nomentor: false, q: '' };
  function drawJourney(lv) { personFrom = 'journey';
    if (lv !== undefined && lv !== '') jFilter.level = lv === 'all' ? '' : lv;
    loading();
    var qs = '?stage=' + encodeURIComponent(jFilter.level) + '&status=' + encodeURIComponent(jFilter.status) + (jFilter.sevadar ? '&sevadar=1' : '') + (jFilter.nomentor ? '&nomentor=1' : '') + (jFilter.q ? '&q=' + encodeURIComponent(jFilter.q) : '');
    S.api('GET', '/api/admin/journey' + qs).then(function (j) {
      var c = j.counts || {}, sc = j.statusCounts || {}, list = j.people || [];
      var lvTile = function (k) { return '<button type="button" class="kpi kpi-btn' + (jFilter.level === k ? ' on' : '') + '" data-lv="' + k + '"><small>' + esc(LEVEL[k]) + '</small><b>' + n(c[k]) + '</b><span>' + esc(LEVEL_HINT[k]) + '</span></button>'; };
      var stTile = function (k) { return '<button type="button" class="kpi kpi-btn st-' + k + (jFilter.status === k ? ' on' : '') + '" data-st="' + k + '"><small>' + esc(STATUS[k][0]) + '</small><b>' + n(sc[k]) + '</b><span>' + esc(STATUS[k][1]) + '</span></button>'; };
      app.innerHTML = '<div class="sec-head page-head"><h1>People’s journey</h1><span class="small muted">Admins only</span></div>' +
        '<div class="card"><h2 class="h-sm">Stage</h2><div class="kpi-grid kpi-5">' + Object.keys(LEVEL).map(lvTile).join('') + '</div>' +
        '<h2 class="h-sm" style="margin-top:14px">Status</h2><div class="kpi-grid kpi-5">' + Object.keys(STATUS).map(stTile).join('') + '</div>' +
        '<div class="kpi-grid" style="margin-top:12px">' + tile('First visits this month', n(j.firstVisitsThisMonth)) + tile('No mentor yet', n(j.noMentor), 'coming regularly') + tile('Sevadars', n(j.sevadars)) + tile('Everyone', n(j.total)) + '</div>' +
        '<details class="how"><summary>How stages and status are worked out</summary><ul class="small">' +
          '<li><b>Potential</b>: we have their details but they haven’t signed up for an event. <b>New</b>: signed up for an event, hasn’t come yet. <b>Seeker</b>: has come at least once; orientation = 5 workshops and 2 challenges (shared from Copilot or ticked here).</li>' +
          '<li><b>Satsangi</b>: set by an admin on the person’s page (Follow-ups suggests people with 6+ satsangs in 3 months); they see <b>Satsang</b> events. <b>Initiate</b>: permanent.</li>' +
          '<li>Stages only move up. <b>Status</b> follows the last visit: Active (60 days), Drifted (12 months), Dropped (longer). <b>Passive</b> is set by an admin with a reason; <b>Declined</b> means they asked for no messages (they chose it in their details, or an admin set it).</li></ul></details></div>' +
        '<div class="card"><div class="filters"><input type="search" class="input" id="jq" placeholder="Search name, email or ZIP" value="' + esc(jFilter.q) + '">' +
          '<label class="chk"><input type="checkbox" id="jSv"' + (jFilter.sevadar ? ' checked' : '') + '> Sevadars</label><label class="chk"><input type="checkbox" id="jNm"' + (jFilter.nomentor ? ' checked' : '') + '> No mentor</label>' +
          (jFilter.level || jFilter.status ? '<button class="btn btn-ghost btn-sm" id="jAll" type="button">Show everyone</button>' : '') + '</div>' +
          (list.length ? '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Person</th><th>Stage · Status</th><th>Visits</th><th>Workshops · Satsangs</th><th>Last visit</th><th>Mentor</th></tr></thead><tbody>' + list.map(function (r) {
            return '<tr><td><a href="#person/' + encodeURIComponent(r.userId) + '"><b>' + esc(r.name || '(no name)') + '</b></a>' + (r.sevadar ? ' <span class="tag gold" title="Sevadar">Sevadar</span>' : '') + '<br><small class="muted">' + esc(r.email || '') + (r.zip ? ' · ' + esc(r.zip) : '') + '</small></td>' +
              '<td>' + lvTag(r.level) + (r.override ? ' <small class="muted" title="Set by hand">✎</small>' : '') + ' ' + stTag(r.status) + '</td>' +
              '<td>' + n(r.visits) + (r.guestsBrought ? '<br><small class="muted">+' + r.guestsBrought + ' guests</small>' : '') + '</td><td>' + n(r.workshops) + ' · ' + n(r.satsangs) + '</td><td>' + esc(r.lastVisitAt ? day(r.lastVisitAt) : '—') + '</td><td>' + esc(r.mentorName || '—') + '</td></tr>';
          }).join('') + '</tbody></table></div>' + (list.length >= 500 ? '<p class="small muted">Showing 500. Search or filter to narrow down.</p>' : '') : '<p class="muted">Nobody here.</p>') + '</div>';
      app.querySelectorAll('[data-lv]').forEach(function (b) { b.onclick = function () { jFilter.level = jFilter.level === b.dataset.lv ? '' : b.dataset.lv; drawJourney(); }; });
      app.querySelectorAll('[data-st]').forEach(function (b) { b.onclick = function () { jFilter.status = jFilter.status === b.dataset.st ? '' : b.dataset.st; drawJourney(); }; });
      var t; $('jq').oninput = function () { clearTimeout(t); t = setTimeout(function () { jFilter.q = $('jq').value.trim(); drawJourney(); }, 350); };
      $('jSv').onchange = function () { jFilter.sevadar = this.checked; drawJourney(); };
      $('jNm').onchange = function () { jFilter.nomentor = this.checked; drawJourney(); };
      if ($('jAll')) $('jAll').onclick = function () { jFilter.level = ''; jFilter.status = ''; drawJourney(); };
      if (jFilter.q) { var q = $('jq'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }
    }).catch(fail);
  }

  function nextSteps(J) {
    var ms = {}; (J.milestones || []).forEach(function (k) { ms[k] = true; });
    var ck = function (ok, txt) { return '<li class="' + (ok ? 'ok' : '') + '">' + (ok ? '✓ ' : '○ ') + txt + '</li>'; };
    var O = J.orientation || { workshops: 5, challenges: 2 };
    switch (J.level) {
      case 'potential': return ck(false, 'Come to a Talk or Workshop');
      case 'new': return ck(J.visits > 0, 'First visit to the center');
      case 'seeker': return ck(J.workshops >= O.workshops, 'Orientation workshops: ' + J.workshops + ' of ' + O.workshops) + ck(J.challenges >= O.challenges, 'Challenges finished: ' + J.challenges + ' of ' + O.challenges + ' <small class="muted">(shared from Copilot, or ticked below)</small>') +
        ck(ms.questions_clear, MILESTONE.questions_clear) + ck(J.satsangs90 >= 6, 'Satsangs in the last 3 months: ' + J.satsangs90 + ' (regular attendance → Satsangi)');
      case 'satsangi': return ck(J.satsangs90 >= 6, 'Satsangs in the last 3 months: ' + J.satsangs90) + ck(ms.met_master, MILESTONE.met_master) + ck(J.darshans + J.retreats > 0, 'Darshan or retreat attended');
      default: return ck(J.satsangs90 > 0, 'Satsang in the last 3 months') + ck(J.sevadar, 'Sevadar: helps run the center') + ck(false, 'Steady progress in meditation time and quality (shared only through their Roadmap report)');
    }
  }
  var TL = { joined: 'Signed up', viewed: 'Opened', rsvp: 'RSVP', checkin: 'Came to', milestone: 'Milestone', challenge: 'Finished a challenge' };
  // v0.33: the person page's breadcrumb goes back to the list it was opened from (People, Journey or Follow-ups)
  var personFrom = 'people';
  function personCrumb() {
    var L = { people: 'People', journey: 'Journey', followups: 'Follow-ups' }, back = tabSeen(personFrom) ? personFrom : 'people';
    return '<a href="#' + back + '">‹ ' + L[back] + '</a>';
  }
  function drawPerson(uid) {
    loading();
    Promise.all([S.api('GET', '/api/admin/users/' + encodeURIComponent(uid)), S.api('GET', '/api/admin/users/' + encodeURIComponent(uid) + '/journey')]).then(function (r) {
      var p = r[0].person, J = r[1].journey, notes = r[1].notes || [], tl = r[1].timeline || [], digits = String(p.phone || '').replace(/\D/g, '');
      var auto = J.computed === 'satsangi' || J.computed === 'initiate' ? null : J.computed;
      var lvOpts = Object.keys(LEVEL).map(function (k) { var sel = J.override ? J.override === k : J.level === k;
        return '<option value="' + k + '"' + (sel ? ' selected' : '') + '>' + esc(LEVEL[k]) + (k === auto && !J.override ? ' (automatic)' : '') + '</option>'; }).join('');
      app.innerHTML = '<p class="crumbs">' + personCrumb() + '</p><div class="grid2 top"><div>' +
        '<div class="card"><h1 class="h-person">' + esc(p.name || '(no name)') + ' ' + lvTag(J.level) + ' ' + stTag(J.status) + (J.sevadar ? ' <span class="tag gold">Sevadar</span>' : '') + '</h1>' +
        (J.providerName ? '<p class="small muted" style="margin-top:-6px">Name from sign-in: ' + esc(J.providerName) + '</p>' : '') +
        (J.declined ? '<p class="small notice warn">Asked for <b>no messages</b> from the center. Don’t send announcements or reminders.</p>' : '') +
        '<div class="kv"><span>Email</span><a href="mailto:' + esc(p.email) + '">' + esc(p.email) + '</a>' +
        ((p.aliases || []).length ? '<span>Also signs in with</span><span>' + p.aliases.map(function (a) { return esc(a.email) + ' <small class="muted">(merged ' + esc(day(a.mergedAt)) + ')</small>'; }).join('<br>') + '</span>' : '') +   // v0.48
        '<span>ZIP code</span><span>' + esc(J.zip || '—') + '</span>' +
        '<span>Phone</span><span>' + (p.phone ? '<a href="tel:' + esc(p.phone) + '">' + esc(phone(p.phone)) + '</a>' + (p.smsOk ? ' · <a href="sms:+' + digits + '">Text</a> · <a href="https://wa.me/' + digits + '" target="_blank" rel="noopener">WhatsApp</a> <small class="muted">(allowed messages)</small>' : ' <small class="muted">(no messages)</small>') : '—') + '</span>' +

        '<span>Account</span><span>' + esc({ google: 'Google', microsoft: 'Microsoft', manual: 'Added by an admin: never signed in' }[p.provider] || p.provider) +
          (p.provider === 'manual' ? ' <button class="btn btn-ghost btn-sm" id="pMerge" type="button">Signed in with another email? Merge…</button>' :
            role === 'owner' ? ' <button class="btn btn-ghost btn-sm" id="pMerge" type="button">Same person as another account? Merge…</button>' : '') + '</span>' +
        '<span>Primary culture</span><span><select class="input sv-sel" id="pCult" aria-label="Primary culture"><option value="">—</option>' + Object.keys(CULTURE).map(function (k) { return '<option value="' + k + '"' + (p.culture === k ? ' selected' : '') + '>' + CULTURE[k] + '</option>'; }).join('') + '</select></span>' +
        '<span>Privacy notice</span><span>' + (p.privacyAgreedAt ? 'Read and agreed ' + esc(day(p.privacyAgreedAt)) : p.privacyOlderAt ? 'Agreed to an earlier version (' + esc(day(p.privacyOlderAt)) + '); asked again at next sign-in' : 'Not yet (asked at sign-in)') + '</span>' +
        '<span>Joined</span><span>' + esc(day(p.createdAt)) + '</span><span>Last seen</span><span>' + esc(when(p.lastSeenAt)) + '</span>' +
        '<span>Copilot points</span><span>' + (p.points == null ? '—' : n(p.points) + (p.pointsLevel ? ' · ' + esc(p.pointsLevel) : '')) + '</span></div>' +
        '<div class="adm-actions"><button class="btn btn-ghost btn-sm' + (p.blockedAt ? '' : ' danger') + '" id="pBlock" type="button">' + (p.blockedAt ? 'Unblock' : 'Block from events') + '</button></div>' +
        (p.blockedAt ? '<p class="small notice warn">Blocked ' + esc(day(p.blockedAt)) + (p.blockReason ? ': ' + esc(p.blockReason) : '') + '</p>' : '') + '</div>' +
        '<div class="card"><h2>Journey</h2><p class="small muted">' + esc(LEVEL_HINT[J.level]) + (J.status ? ' · ' + esc(STATUS[J.status][0]) + ': ' + esc(STATUS[J.status][1]) : '') + (J.passiveReason ? ' (' + esc(J.passiveReason) + ')' : '') + '</p>' +
          '<div class="kpi-grid kpi-4">' + tile('Visits', n(J.visits), J.guestsBrought ? '+' + J.guestsBrought + ' guests brought' : '') + tile('Workshops', n(J.workshops), J.workshops90 + ' in 3 months') + tile('Satsangs', n(J.satsangs), J.satsangs90 + ' in 3 months') + tile('Last visit', J.lastVisitAt ? esc(ago(J.lastVisitAt)) : '—', J.firstVisitAt ? 'first ' + esc(day(J.firstVisitAt)) : '') + '</div>' +
          '<h3>Next steps</h3><ul class="steps">' + nextSteps(J) + '</ul>' +
          '<h3>Milestones <small class="muted">(ticked by an admin)</small></h3>' + Object.keys(MILESTONE).map(function (k) { return '<label class="chk block"><input type="checkbox" data-ms="' + k + '"' + (J.milestones.indexOf(k) >= 0 ? ' checked' : '') + '> ' + esc(MILESTONE[k]) + '</label>'; }).join('') +
          '<div class="grid2" style="margin-top:12px"><div><label class="field" for="pLv">Stage</label><select class="input" id="pLv">' + lvOpts + '</select></div>' +
          '<div><label class="field">Mentor</label><div id="pMentor">' + (J.mentorId ? '<a href="#person/' + encodeURIComponent(J.mentorId) + '">' + esc(J.mentorName || 'Mentor') + '</a> <button class="btn btn-ghost btn-sm" id="mClear" type="button">Change</button>' : '<button class="btn btn-soft btn-sm" id="mPick" type="button">Assign a mentor</button>') + '</div></div></div>' +
          (J.level === 'initiate' ? '<p class="small" style="margin:10px 0 0">' + (J.initiateConfirmed ? '✓ Initiate status <b>confirmed</b> ' + esc(day(J.initiateConfirmedAt)) + ' · <a href="#" id="pIniUn">undo</a>' :
            'Initiate status is <b>self-declared</b> in Copilot (trusted). <button class="btn btn-soft btn-sm" id="pIniOk" type="button">✓ Confirm</button>') +
            ' · <a href="#" id="pIniRev" class="danger">Revoke</a></p>' : J.initiateRevoked ? '<p class="small notice warn" style="margin-top:10px">Initiate status was <b>revoked</b>. They can’t declare it again in Copilot; set the stage to Initiate if that was a mistake.</p>' : '') +
          (isAdmin() ? '<div style="margin-top:12px"><label class="field">Host Admins <small class="muted">(see this person in the SRM portal, sosmn.org/srm)</small></label><div id="pHosts" class="small muted">Loading…</div></div>' : '') +
          '<div class="flags"><label class="chk block"><input type="checkbox" id="pSev"' + (J.sevadar ? ' checked' : '') + '> <b>Sevadar</b>: contributes to running the center</label>' +
          '<label class="chk block"><input type="checkbox" id="pPas"' + (J.status === 'passive' ? ' checked' : '') + (J.declined ? ' disabled' : '') + '> <b>Passive</b>: away for a known reason, staying gently in touch (left out of “Drifted” follow-ups)</label>' +
          '<label class="chk block"><input type="checkbox" id="pDec"' + (J.declined ? ' checked' : '') + '> <b>Declined</b>: no messages at all (they can also choose this in their details)</label></div></div>' +
        '</div><div>' +
        '<div class="card"><h2>Notes <small class="muted">admins only</small></h2><form id="nForm" class="note-form"><textarea class="input" id="nBody" rows="2" maxlength="500" placeholder="Short and practical, e.g. “came with her sister; interested in the kids’ program”. No health, family or spiritual details."></textarea><button class="btn btn-primary btn-sm" type="submit">Add note</button></form>' +
          (notes.length ? notes.map(function (x) { return '<div class="note"><p>' + esc(x.body) + '</p><small class="muted">' + esc(x.byEmail || '') + ' · ' + esc(when(x.at)) + ' · <a href="#" data-del="' + esc(x.id) + '">remove</a></small></div>'; }).join('') : '<p class="small muted">No notes yet.</p>') + '</div>' +
        '<div class="card"><h2>Timeline</h2>' + (tl.length ? '<ul class="timeline">' + tl.map(function (x) {
          var what = x.type === 'joined' ? 'Signed up' : x.type === 'milestone' ? 'Milestone: ' + esc(MILESTONE[x.kind] || x.kind) : x.type === 'challenge' ? '🏅 Finished a challenge: ' + esc(x.title) :
            TL[x.type] + ' <a href="#event/' + encodeURIComponent(x.eventId) + '">' + esc(x.title) + '</a>' + (KIND[x.kind] ? ' <span class="tag">' + esc(KIND[x.kind]) + '</span>' : '') +
            (x.type === 'rsvp' ? ' · ' + esc({ going: 'Going', maybe: 'Tentative', no: 'Declined' }[x.status] || x.status) : '') + (x.guests ? ' · +' + x.guests + ' guests' : '') + (x.type === 'viewed' && x.views > 1 ? ' · ' + x.views + ' times' : '');
          return '<li class="tl-' + esc(x.type) + '"><span class="tl-when">' + esc(when(x.at)) + '</span><span>' + what + '</span></li>';
        }).join('') + '</ul>' : '<p class="muted">Nothing yet.</p>') + '</div></div></div>';
      var patch = function (body, msg) { return S.api('PATCH', '/api/admin/users/' + encodeURIComponent(uid) + '/journey', body).then(function () { toast(msg); drawPerson(uid); }).catch(function (x) { toast(x.message); }); };
      $('pLv').onchange = function () {
        var v = this.value, msg = v === 'satsangi' ? 'Flag ' + first(p.name) + ' as Satsangi? They will see Satsang events.' : v === 'initiate' ? 'Mark ' + first(p.name) + ' as Initiate? This confirms their initiation.' : J.level === 'initiate' ? 'This revokes ' + first(p.name) + '’s Initiate status (they can’t declare it again in Copilot). Continue?' : '';
        if (msg && !window.confirm(msg)) { this.value = J.level; return; }
        patch({ stage: v === auto ? null : v }, 'Stage updated.'); };
      if ($('pIniOk')) $('pIniOk').onclick = function () { patch({ confirmInitiate: true }, 'Initiate status confirmed.'); };
      if ($('pIniUn')) $('pIniUn').onclick = function (ev) { ev.preventDefault(); patch({ confirmInitiate: false }, 'Confirmation removed.'); };
      if ($('pIniRev')) $('pIniRev').onclick = function (ev) { ev.preventDefault();
        if (!window.confirm('Revoke ' + first(p.name) + '’s Initiate status? They become a Seeker again (Initiates-only events and the 10,000-hour journey are hidden), and they can’t declare it again in Copilot.')) return;
        patch({ stage: 'seeker' }, 'Initiate status revoked.'); };
      $('pSev').onchange = function () { patch({ sevadar: this.checked }, this.checked ? 'Marked as Sevadar.' : 'Sevadar removed.'); };
      $('pCult').onchange = function () { patch({ culture: this.value || null }, 'Culture saved.'); };
      // Someone added by email signed in with a different email: move everything to the account they use
      if ($('pMerge')) $('pMerge').onclick = function () {
        var signed = p.provider !== 'manual';   // v0.48: two signed-in accounts (Super Admin): this one becomes a way in to the main one
        var b = sheet('<h2 class="sheet-title">Merge ' + esc(p.name) + ' into…</h2><p class="small muted">' + (signed
          ? 'Find ' + esc(first(p.name)) + '’s main account (usually the one they use most). Everything moves there: RSVPs, check-ins, follow-ups, contacts, Host Admins, seva, status. From then on, signing in with ' + esc(p.email) + ' opens the main account. Copilot keeps their practice in the cloud drive of the account they use in Copilot, so ask them to keep using one account there.'
          : 'If ' + esc(first(p.name)) + ' signed in with another email, find that account. Their status, culture, seva teams, RSVPs and check-ins move there, and this entry (' + esc(p.email) + ') goes away.') + '</p>' +
          '<input type="search" class="input" id="mgQ" placeholder="Search by name or email" autocomplete="off"><div id="mgL" style="margin-top:10px"></div><div class="actions"><button class="btn btn-ghost" data-close type="button">Cancel</button></div>');
        var go = function () { S.api('GET', '/api/admin/users?q=' + encodeURIComponent($('mgQ').value.trim())).then(function (j) {
          $('mgL').innerHTML = (j.users || []).filter(function (u) { return u.userId !== uid && u.provider !== 'manual'; }).slice(0, 12).map(function (u) {
            return '<button type="button" class="ad-row link-row pick" data-u="' + esc(u.userId) + '"><span class="ag-main"><b>' + esc(u.name || '(no name)') + '</b><small>' + esc(u.email || '') + ' · last seen ' + esc(day(u.lastSeenAt)) + '</small></span></button>'; }).join('') || '<p class="small muted">Nobody who has signed in matches.</p>';
          b.querySelectorAll('[data-u]').forEach(function (x) { x.onclick = function () {
            if (!window.confirm('Merge ' + p.name + ' (' + p.email + ') into ' + x.querySelector('b').textContent + '? This can’t be undone.')) return;
            S.api('POST', '/api/admin/people/merge', { from: uid, into: x.dataset.u, confirm: true }).then(function () { closeSheet(); toast('Merged.'); location.hash = '#person/' + encodeURIComponent(x.dataset.u); }).catch(function (e) { toast(e.message); }); }; });
        }); };
        var t; $('mgQ').oninput = function () { clearTimeout(t); t = setTimeout(go, 250); }; $('mgQ').value = first(p.name); go(); $('mgQ').focus();
      };
      $('pPas').onchange = function () {
        if (!this.checked) { patch({ passive: false }, 'No longer Passive.'); return; }
        var r = window.prompt('Why is ' + first(p.name) + ' away? (short, admins only, no health or personal details)', '');
        if (r === null) { this.checked = false; return; }
        patch({ passive: true, passiveReason: r }, 'Marked Passive.'); };
      $('pDec').onchange = function () { if (this.checked && !window.confirm('Record that ' + first(p.name) + ' asked for no messages from the center?')) { this.checked = false; return; }
        patch({ declined: this.checked }, this.checked ? 'Recorded: no messages.' : 'Messages allowed again.'); };
      app.querySelectorAll('[data-ms]').forEach(function (c) { c.onchange = function () { patch({ milestone: c.dataset.ms, done: c.checked }, c.checked ? 'Milestone recorded.' : 'Milestone removed.'); }; });
      var pick = function () {
        var b = sheet('<h2 class="sheet-title">Assign a mentor for ' + esc(first(p.name)) + '</h2><p class="small muted">Usually an initiate who can welcome them, answer questions and check in now and then.</p>' +
          '<input type="search" class="input" id="mq" placeholder="Search by name or email" autocomplete="off"><div id="mList" style="margin-top:10px"></div>' + (J.mentorId ? '<p><button class="btn btn-ghost btn-sm" id="mNone" type="button">Remove mentor</button></p>' : '') +
          '<div class="actions"><button class="btn btn-ghost" data-close type="button">Cancel</button></div>');
        var go = function () { S.api('GET', '/api/admin/users?q=' + encodeURIComponent($('mq').value.trim())).then(function (j) {
          $('mList').innerHTML = (j.users || []).filter(function (u) { return u.userId !== uid; }).slice(0, 12).map(function (u) { return '<button type="button" class="ad-row link-row pick" data-u="' + esc(u.userId) + '"><span class="ag-main"><b>' + esc(u.name || '(no name)') + '</b> <span class="tag">' + esc(CATEGORY[u.category] || 'Seeker') + '</span><small>' + esc(u.email || '') + '</small></span></button>'; }).join('') || '<p class="muted small">Nobody found.</p>';
          b.querySelectorAll('[data-u]').forEach(function (x) { x.onclick = function () { closeSheet(); patch({ mentorId: x.dataset.u }, 'Mentor assigned.'); }; });
        }); };
        var t; $('mq').oninput = function () { clearTimeout(t); t = setTimeout(go, 250); }; go(); $('mq').focus();
        if ($('mNone')) $('mNone').onclick = function () { closeSheet(); patch({ mentorId: null }, 'Mentor removed.'); };
      };
      if ($('pHosts')) hostsBox(uid, first(p.name));
      if ($('mPick')) $('mPick').onclick = pick;
      if ($('mClear')) $('mClear').onclick = pick;
      $('nForm').onsubmit = function (ev) { ev.preventDefault(); var v = $('nBody').value.trim(); if (!v) return;
        S.api('POST', '/api/admin/users/' + encodeURIComponent(uid) + '/notes', { body: v }).then(function () { toast('Note added.'); drawPerson(uid); }).catch(function (x) { toast(x.message); }); };
      app.querySelectorAll('[data-del]').forEach(function (a) { a.onclick = function (ev) { ev.preventDefault(); if (!window.confirm('Remove this note?')) return;
        S.api('DELETE', '/api/admin/notes/' + encodeURIComponent(a.dataset.del)).then(function () { toast('Note removed.'); drawPerson(uid); }).catch(function (x) { toast(x.message); }); }; });
      $('pBlock').onclick = function () {
        var block = !p.blockedAt, reason = '';
        if (block) { reason = window.prompt('Block ' + (p.name || 'this person') + ' from center events? Optional reason (admins only):', ''); if (reason === null) return; }
        S.api('PATCH', '/api/admin/users?user=' + encodeURIComponent(p.userId), { blocked: block, reason: reason }).then(function () { toast(block ? 'Blocked.' : 'Unblocked.'); drawPerson(uid); }).catch(function (x) { toast(x.message); });
      };
    }).catch(fail);
  }

  // Event insight: how the event did, and who it reached
  function subInsight() {
    var box = $('subBody'); box.innerHTML = '<div class="card skeleton"></div>';
    S.api('GET', '/api/admin/events/' + encodeURIComponent(cur.id) + '/insight').then(function (j) {
      var x = j.insight, pct = function (a, b) { return b ? Math.round(100 * a / b) + '%' : '—'; };
      var bl = x.byLevel || {}, total = Object.keys(bl).reduce(function (a, k) { return a + bl[k]; }, 0);
      box.innerHTML = '<div class="card"><h2>From interest to attendance</h2><div class="funnel">' +
          '<div><b>' + n(x.viewers) + '</b><span>opened the page</span><small>' + n(x.views) + ' views</small></div><div><b>' + n(x.going) + '</b><span>said Going</span><small>' + n(x.maybe) + ' maybe · ' + n(x.cant) + ' can’t</small></div>' +
          '<div><b>' + n(x.came) + '</b><span>came</span><small>+' + n(x.guests) + ' guests</small></div></div>' +
        '<div class="kpi-grid" style="margin-top:14px">' + tile('First-timers', n(x.firstTimers), pct(x.firstTimers, x.came) + ' of those who came') +
          tile('Came back within 30 days', x.ended ? n(x.returned30) : '—', x.ended ? pct(x.returned30, x.came) + (x.returnWindowOpen ? ' so far (still counting)' : '') : 'after the event') +
          tile('Said Going, didn’t come', x.ended ? n(x.noShows) : '—', x.ended ? pct(x.noShows, x.going) + ' of Going' : 'after the event') + tile('Walk-ins', n(x.walkIns), 'came without an RSVP') + '</div></div>' +
        '<div class="card"><h2>Who came, by stage</h2>' + (total ? '<div class="lvbars">' + Object.keys(LEVEL).map(function (k) { var v = bl[k] || 0;
          return '<div class="bar-row"><span>' + esc(LEVEL[k]) + '</span><span class="lvbar"><i style="width:' + (total ? Math.round(100 * v / total) : 0) + '%"></i></span><b>' + v + '</b></div>'; }).join('') + '</div>' : '<p class="muted">No check-ins yet.</p>') +
          '<p class="small muted">Type: <b>' + esc(KIND[x.kind] || '') + '</b> · audience: <b>' + esc(ACCESS[x.access] || 'Public') + '</b>. Change these with ✎ Edit.</p></div>';
    }).catch(function (x2) { box.innerHTML = '<div class="card"><p>' + esc(x2.message) + '</p></div>'; });
  }

  /* =====================================================================
   * Challenges (Meditation Copilot)
   * ===================================================================== */
  function drawChallenges() {
    loading();
    S.api('GET', '/api/admin/challenges').then(function (j) {
      var list = j.challenges || [];
      app.innerHTML = '<div class="sec-head page-head"><h1>Challenges</h1><button class="btn btn-primary" id="chNew" type="button">+ New challenge</button></div>' +
        '<p class="small muted">Shown in Meditation Copilot. The first active challenge for a person’s path is recommended; use ↑ ↓ to set the order. “At sign-up” challenges are offered when someone starts using Copilot (they must choose at least one).</p>' +
        '<div class="card">' + (list.length ? list.map(function (c, i) {
          return '<div class="ad-row ch-row' + (c.active ? '' : ' off') + '"><span class="ag-main"><b>' + esc(c.title) + '</b>' + (c.active ? '' : ' <span class="tag">Paused</span>') +
            ' <span class="tag">' + esc({ all: 'Everyone', seeker: 'Not yet initiated', initiate: 'Initiates only' }[c.audience]) + '</span>' + (c.signup ? ' <span class="tag lv lv-new">At sign-up</span>' : '') +
            '<small>' + esc(chSummary(c)) + ' · ' + c.points + ' bonus points' + (c.nextOf ? ' · next step after ' + esc((list.filter(function (x) { return x.id === c.nextOf; })[0] || {}).title || 'another challenge') : '') + '</small></span>' +
            '<span class="ck-act"><button class="btn btn-ghost btn-sm" data-up="' + i + '" type="button" aria-label="Move up"' + (i ? '' : ' disabled') + '>↑</button><button class="btn btn-ghost btn-sm" data-down="' + i + '" type="button" aria-label="Move down"' + (i < list.length - 1 ? '' : ' disabled') + '>↓</button>' +
            '<button class="btn btn-ghost btn-sm" data-edit="' + i + '" type="button">Edit</button></span></div>';
        }).join('') : '<p class="muted">No challenges yet.</p>') + '</div>';
      $('chNew').onclick = function () { chForm(null, list.length, list); };
      app.querySelectorAll('[data-edit]').forEach(function (b) { b.onclick = function () { chForm(list[Number(b.dataset.edit)], 0, list); }; });
      function move(i, k) {
        var a = list[i], b = list[i + k]; if (!a || !b) return;
        var arr = list.slice(); arr[i] = b; arr[i + k] = a;
        Promise.all(arr.map(function (c, idx) { return c.priority === (idx + 1) * 10 ? null : S.api('PATCH', '/api/admin/challenges/' + c.id, { priority: (idx + 1) * 10 }); })).then(drawChallenges).catch(function (x) { toast(x.message); });
      }
      app.querySelectorAll('[data-up]').forEach(function (b) { b.onclick = function () { move(Number(b.dataset.up), -1); }; });
      app.querySelectorAll('[data-down]').forEach(function (b) { b.onclick = function () { move(Number(b.dataset.down), 1); }; });
    }).catch(fail);
  }
  function chSummary(c) {
    if (c.kind === 'daily_sitting') {
      var m = c.minutesChoices && c.minutesChoices.length ? c.minutesChoices.join('/') + ' min (their choice)' : c.minutes + ' min';
      return c.rampTo ? 'Grow from their minutes to ' + c.rampTo + ' min over ' + c.days + ' days' : 'Sit ' + m + ' a day for ' + c.days + ' days';
    }
    if (c.kind === 'checkins') return 'Attend ' + c.target + ' center programs within ' + c.days + ' days';
    var what = { quote: ['quote', 'quotes'], article: ['article', 'articles'], book: ['chapter', 'chapters'], video: ['video', 'videos'], quiz: ['quiz', 'quizzes'] }[c.material] || ['item', 'items'];
    var per = c.perPeriod ? c.perPeriod + ' ' + what[c.perPeriod === 1 ? 0 : 1] + ' a ' + (c.cadence || 'week') : '';
    var total = c.material === 'book' && !c.target ? 'a whole book' : c.target + ' ' + what[1];
    return 'Read/watch ' + total + (per ? ' (' + per + ')' : '') + ' within ' + c.days + ' days · ' + (c.itemPoints || 0) + ' points each';
  }
  function chForm(c, count, list) {
    list = list || [];
    var nextOpts = '<option value="">— (not linked)</option>' + list.filter(function (x) { return !c || x.id !== c.id; }).map(function (x) { return '<option value="' + esc(x.id) + '"' + (c && c.nextOf === x.id ? ' selected' : '') + '>' + esc(x.title) + '</option>'; }).join('');
    sheet('<h2 class="sheet-title">' + (c ? 'Edit challenge' : 'New challenge') + '</h2><form id="cf">' +
      '<label class="field" for="cTitle">Title</label><input class="input" id="cTitle" required maxlength="100" value="' + esc(c ? c.title : '') + '">' +
      '<label class="field" for="cDesc">Description</label><textarea class="input" id="cDesc" rows="3" maxlength="600">' + esc(c ? c.description || '' : '') + '</textarea>' +
      '<div class="grid2"><div><label class="field" for="cKind">Type</label><select class="input" id="cKind"><option value="daily_sitting">Meditation (daily sitting)</option><option value="checkins">Attend center programs</option><option value="education">Education (read or watch)</option></select></div>' +
      '<div><label class="field" for="cAud">For</label><select class="input" id="cAud"><option value="all">Everyone</option><option value="seeker">Not yet initiated</option><option value="initiate">Initiates only</option></select></div>' +
      '<div><label class="field" for="cDays">Length (days)</label><input class="input" id="cDays" type="number" min="1" max="365" value="' + (c ? c.days : 21) + '"></div>' +
      '<div><label class="field" for="cPts">Bonus points when completed</label><input class="input" id="cPts" type="number" min="0" max="10000" value="' + (c ? c.points : 100) + '"></div></div>' +
      '<div id="cSitBox"><div class="grid2"><div><label class="field" for="cMin">Minutes a day (default)</label><input class="input" id="cMin" type="number" min="1" max="180" value="' + (c ? c.minutes || 15 : 15) + '"></div>' +
        '<div><label class="field" for="cChoices">Let them choose (optional)</label><input class="input" id="cChoices" placeholder="e.g. 10, 15, 20" value="' + esc(c && c.minutesChoices ? c.minutesChoices.join(', ') : '') + '"></div>' +
        '<div><label class="field" for="cRamp">Grow to (minutes, optional)</label><input class="input" id="cRamp" type="number" min="0" max="180" placeholder="e.g. 30" value="' + (c && c.rampTo ? c.rampTo : '') + '"></div></div>' +
        '<p class="small muted">With “grow to”, the daily target rises a little each day from their current minutes to this number by the last day (like 21-Day Advance). Missed days allowed: 1 for every 10 days.</p></div>' +
      '<div id="cTgtBox"><label class="field" for="cTgt">Programs to attend</label><input class="input" id="cTgt" type="number" min="1" max="100" value="' + (c ? c.target || 6 : 6) + '"><p class="small muted">Catch-up is allowed: any check-ins before the end date count.</p></div>' +
      '<div id="cEduBox"><div class="grid2"><div><label class="field" for="cMat">Read or watch</label><select class="input" id="cMat"><option value="quote">Quote of the day</option><option value="article">Articles</option><option value="book">A book (chapters)</option><option value="video">Videos</option><option value="quiz">Quizzes (passed)</option></select></div>' +
        '<div><label class="field" for="cCad">Pace</label><select class="input" id="cCad"><option value="day">per day</option><option value="week">per week</option><option value="month">per month</option></select></div>' +
        '<div><label class="field" for="cPer">How many each time</label><input class="input" id="cPer" type="number" min="1" max="50" value="' + (c && c.perPeriod ? c.perPeriod : 1) + '"></div>' +
        '<div><label class="field" for="cTot">Total to finish</label><input class="input" id="cTot" type="number" min="0" max="1000" value="' + (c && c.kind === 'education' ? c.target : 12) + '"></div>' +
        '<div><label class="field" for="cItemPts">Points for each one</label><input class="input" id="cItemPts" type="number" min="0" max="1000" value="' + (c && c.kind === 'education' ? c.itemPoints : 10) + '"></div></div>' +
        '<p class="small muted">Catch-up is allowed: anything read or watched before the end date counts, so there are no missed days. For a book, set the total to 0 to mean “the whole book” (its chapters come from the Library). Finishing a book always earns 100 points on top.</p></div>' +
      '<label class="field" for="cNext">Offer as the next step after</label><select class="input" id="cNext">' + nextOpts + '</select>' +
      '<label class="check"><input type="checkbox" id="cSignup"' + (c && c.signup ? ' checked' : '') + '> Offer at sign-up (“choose your first challenge”)</label>' +
      '<label class="check"><input type="checkbox" id="cAct"' + (!c || c.active ? ' checked' : '') + '> Active (shown in Copilot)</label>' +
      '<p class="error" id="cErr"></p><div class="actions">' + (c ? '<button class="btn btn-ghost danger" id="cDel" type="button">Remove</button>' : '') + '<button class="btn btn-ghost" data-close type="button">Cancel</button><button class="btn btn-primary" type="submit">Save</button></div></form>');
    $('cKind').value = c ? c.kind : 'daily_sitting'; $('cAud').value = c ? c.audience : 'all';
    $('cMat').value = c && c.material ? c.material : 'article'; $('cCad').value = c && c.cadence ? c.cadence : 'week';
    function sync() { var k = $('cKind').value; $('cSitBox').hidden = k !== 'daily_sitting'; $('cTgtBox').hidden = k !== 'checkins'; $('cEduBox').hidden = k !== 'education'; }
    $('cKind').onchange = sync; sync();
    if ($('cDel')) $('cDel').onclick = function () { if (!window.confirm('Remove “' + c.title + '”? People who started it keep their points.')) return; S.api('DELETE', '/api/admin/challenges/' + c.id).then(function () { closeSheet(); drawChallenges(); }).catch(function (x) { $('cErr').textContent = x.message; }); };
    $('cf').onsubmit = function (ev) {
      ev.preventDefault();
      var sit = $('cKind').value === 'daily_sitting', edu = $('cKind').value === 'education';
      var body = { title: $('cTitle').value, description: $('cDesc').value, kind: $('cKind').value, audience: $('cAud').value, days: Number($('cDays').value),
        minutes: sit ? Number($('cMin').value) : 0, minutesChoices: sit ? $('cChoices').value : '', rampTo: sit ? Number($('cRamp').value || 0) : 0,
        material: edu ? $('cMat').value : '', cadence: edu ? $('cCad').value : '', perPeriod: edu ? Number($('cPer').value || 0) : 0, itemPoints: edu ? Number($('cItemPts').value || 0) : 0,
        target: sit ? 0 : edu ? Number($('cTot').value || 0) : Number($('cTgt').value), points: Number($('cPts').value), nextOf: $('cNext').value || null, signup: $('cSignup').checked, active: $('cAct').checked };
      if (!c) body.priority = (count + 1) * 10;
      S.api(c ? 'PATCH' : 'POST', '/api/admin/challenges' + (c ? '/' + c.id : ''), body).then(function () { closeSheet(); toast('Saved.'); drawChallenges(); }).catch(function (x) { $('cErr').textContent = x.message; });
    };
  }

  /* =====================================================================
   * Library (v0.20): the center's reading and watching list for Copilot
   * ===================================================================== */
  var libKind = 'article';
  var LIBK = { article: ['Articles', 'article', '📰'], video: ['Videos', 'video', '▶'], book: ['Books', 'book', '📖'], quiz: ['Quizzes', 'quiz', '🧩'] };
  var LTOPICS = {};
  function drawLibrary() {
    loading();
    S.api('GET', '/api/admin/library').then(function (j) {
      LTOPICS = j.topics || {};
      var all = j.items || [], list = all.filter(function (x) { return x.kind === libKind; });
      app.innerHTML = '<div class="sec-head page-head"><h1>Library</h1><button class="btn btn-primary" id="libNew" type="button">+ Add ' + LIBK[libKind][1] + '</button></div>' +
        '<p class="small muted">Everything in Copilot’s Learn: articles, talks, books by the Masters, and quizzes. Seekers only see items marked <b>Approved</b>. ' +
        '<b>Pinned</b> items always show in the top 5. Counts are anonymous (no names): opened · finished · passed.</p>' +
        '<div class="seg" role="group" aria-label="Show">' + Object.keys(LIBK).map(function (k) {
          var c = all.filter(function (x) { return x.kind === k; }), d = c.filter(function (x) { return x.status !== 'approved'; }).length;
          return '<button type="button" data-lk="' + k + '" class="' + (k === libKind ? 'on' : '') + '">' + LIBK[k][0] + ' (' + c.length + (d ? ', ' + d + ' draft' : '') + ')</button>'; }).join('') + '</div>' +
        '<div class="card" style="margin-top:12px">' + (list.length ? list.map(function (x, i) {
          var st = x.stats || {}, nq = x.quiz && x.quiz.questions ? x.quiz.questions.length : 0;
          var pic = x.image || (x.kind === 'video' ? ytThumb(x.url) : '');
          return '<div class="ad-row lib-row"><span class="lib-pic">' + (pic ? '<img src="' + esc(pic) + '" alt="" loading="lazy" onerror="this.replaceWith(document.createTextNode(\u0027📖\u0027))">' : '<span aria-hidden="true">' + esc(x.icon || LIBK[x.kind][2]) + '</span>') + '</span>' +
            '<span class="ag-main"><b>' + esc(x.title) + '</b>' + (x.status === 'approved' ? ' <span class="tag gold">Approved</span>' : ' <span class="tag">Draft</span>') + (x.pinned ? ' <span class="tag">📌 Pinned</span>' : '') +
            (x.audience === 'initiate' ? ' <span class="tag">Initiates only</span>' : x.audience === 'seeker' ? ' <span class="tag">Not yet initiated</span>' : '') +
            '<small>' + esc([x.kind === 'quiz' ? nq + ' questions · pass ' + x.passMark + ' · retry after ' + x.retryMinutes + ' min' : x.author,
              x.kind === 'book' ? (x.chapters ? x.chapters + ' chapters' : 'chapters not set') : '', x.kind === 'article' ? (x.body ? 'full text' : x.url ? 'link' : 'no text or link') : '',
              (x.topics || []).map(function (t) { return LTOPICS[t]; }).join(', ')].filter(Boolean).join(' · ')) + '</small>' +
            '<small class="muted">👁 ' + n(st.open) + ' · ✓ ' + n(st.done) + (x.kind === 'quiz' ? ' · 🏅 ' + n(st.pass) : '') + '</small></span>' +
            '<span class="ck-act">' + (x.kind === 'quiz' ? '<button class="btn btn-soft btn-sm" data-lr="' + i + '" type="button">Review</button>' : '') + '<button class="btn btn-ghost btn-sm" data-le="' + i + '" type="button">Edit</button></span></div>';
        }).join('') : '<p class="muted">No ' + LIBK[libKind][0].toLowerCase() + ' yet.</p>') + '</div>';
      app.querySelectorAll('[data-lk]').forEach(function (b) { b.onclick = function () { libKind = b.dataset.lk; drawLibrary(); }; });
      $('libNew').onclick = function () { libForm(null, list.length); };
      app.querySelectorAll('[data-le]').forEach(function (b) { b.onclick = function () { libForm(list[Number(b.dataset.le)], 0); }; });
      app.querySelectorAll('[data-lr]').forEach(function (b) { b.onclick = function () { quizReview(list[Number(b.dataset.lr)]); }; });
    }).catch(fail);
  }
  // A quiz as reviewers see it: every question, the correct answer, the explanation and the source
  function quizReview(x) {
    var z = x.quiz || { questions: [] };
    sheet('<h2 class="sheet-title">' + esc(x.title) + '</h2><p class="small muted">' + (x.status === 'approved' ? 'Approved' : 'Draft') + ' · ' + z.questions.length + ' questions · pass with ' + x.passMark + '</p>' +
      (z.reviewNote ? '<p class="notice warn small">' + esc(z.reviewNote) + '</p>' : '') +
      '<ol class="q-rev">' + z.questions.map(function (q) {
        return '<li><b>' + esc(q.q) + '</b><ul>' + q.options.map(function (o, k) { return '<li class="' + (k === q.answer ? 'ok' : '') + '">' + (k === q.answer ? '✓ ' : '') + esc(o) + '</li>'; }).join('') + '</ul>' +
          (q.explain ? '<p class="small">' + esc(q.explain) + '</p>' : '') + (q.source ? '<p class="small muted">Source: ' + esc(q.source) + '</p>' : '') + '</li>';
      }).join('') + '</ol>' +
      '<div class="actions"><button class="btn btn-ghost" data-close type="button">Close</button><button class="btn btn-soft" id="qrEdit" type="button">Edit</button>' +
      (x.status !== 'approved' ? '<button class="btn btn-primary" id="qrOk" type="button">Approve</button>' : '') + '</div>');
    $('qrEdit').onclick = function () { closeSheet(); libForm(x, 0); };
    if ($('qrOk')) $('qrOk').onclick = function () {
      S.api('PATCH', '/api/admin/library/' + x.id, { status: 'approved' }).then(function () { closeSheet(); toast('Approved. It now shows in Copilot.'); drawLibrary(); }).catch(function (e) { toast(e.message); });
    };
  }
  function qRowHTML(q, i) {
    q = q || { q: '', options: ['', ''], answer: 0, explain: '', source: '' };
    var opts = q.options.concat(['', '', '', '']).slice(0, 4);
    return '<fieldset class="q-edit" data-qi="' + i + '"><legend>Question ' + (i + 1) + ' <button class="link small danger" type="button" data-qdel="' + i + '">Remove</button></legend>' +
      '<input class="input" data-f="q" maxlength="300" placeholder="Question" value="' + esc(q.q) + '">' +
      opts.map(function (o, k) { return '<label class="q-opt-row"><input type="radio" name="qa' + i + '" value="' + k + '"' + (q.answer === k ? ' checked' : '') + ' title="Correct answer"><input class="input" data-f="o' + k + '" maxlength="160" placeholder="Option ' + (k + 1) + (k > 1 ? ' (optional)' : '') + '" value="' + esc(o) + '"></label>'; }).join('') +
      '<input class="input" data-f="explain" maxlength="400" placeholder="Short explanation (shown with the answer)" value="' + esc(q.explain) + '">' +
      '<input class="input" data-f="source" maxlength="200" placeholder="Source (e.g. sos.org page)" value="' + esc(q.source) + '"></fieldset>';
  }
  function readQuestions() {
    return [].map.call(document.querySelectorAll('.q-edit'), function (f) {
      var g = function (k) { var el = f.querySelector('[data-f="' + k + '"]'); return el ? el.value.trim() : ''; };
      var opts = [g('o0'), g('o1'), g('o2'), g('o3')], keep = [], map = {};
      opts.forEach(function (o, k) { if (o) { map[k] = keep.length; keep.push(o); } });
      var a = f.querySelector('input[type=radio]:checked');
      return { q: g('q'), options: keep, answer: a && map[a.value] != null ? map[a.value] : -1, explain: g('explain'), source: g('source') };
    }).filter(function (q) { return q.q || q.options.length; });
  }
  function libForm(x, count) {
    var kind = x ? x.kind : libKind, book = kind === 'book', quiz = kind === 'quiz', art = kind === 'article';
    var v = function (k, d) { return esc(x && x[k] != null && x[k] !== 0 ? x[k] : (d == null ? '' : d)); };
    var topics = (x && x.topics) || [];
    sheet('<h2 class="sheet-title">' + (x ? 'Edit ' : 'Add ') + LIBK[kind][1] + '</h2><form id="lf">' +
      (quiz ? '' : '<label class="field" for="lUrl">' + (book ? 'Where to buy it (Amazon or any bookseller link)' : kind === 'video' ? 'Video link (YouTube or sos.org)' : 'Link (optional if you add the full text below)') + '</label>' +
        '<div class="row-inline"><input class="input" id="lUrl" type="url" placeholder="https://" value="' + v('url') + '">' + (book ? '<button class="btn btn-soft" id="lLook" type="button">Look up</button>' : '') + '</div>' +
        (book ? '<p class="small muted" id="lLookMsg">Paste the link (or type an ISBN or the title) and press Look up to fill in the title, author and cover. Always check them.</p>' : '')) +
      '<label class="field" for="lTitle">Title</label><input class="input" id="lTitle" required maxlength="200" value="' + v('title') + '">' +
      (quiz ? '' : '<label class="field" for="lAuthor">' + (kind === 'video' ? 'Speaker' : 'Author') + '</label><input class="input" id="lAuthor" maxlength="120" value="' + v('author') + '">') +
      '<label class="field" for="lSum">Short summary, in your own words</label><textarea class="input" id="lSum" rows="2" maxlength="800">' + v('summary') + '</textarea>' +
      (art ? '<label class="field" for="lBody">Full text <span class="muted">(optional)</span></label><textarea class="input mono" id="lBody" rows="10">' + v('body') + '</textarea>' +
        '<p class="small muted">Leave a blank line between paragraphs. <code>## Heading</code> · <code>- list item</code> · <code>**bold**</code> · <code>[link text](https://…)</code></p>' : '') +
      '<div id="lAbout"></div>' +
      '<label class="field">Topics <span class="muted">(up to 3)</span></label><div class="topic-chks">' + Object.keys(LTOPICS).map(function (t) {
        return '<label class="chk"><input type="checkbox" name="lTopic" value="' + t + '"' + (topics.indexOf(t) >= 0 ? ' checked' : '') + '> ' + esc(LTOPICS[t]) + '</label>'; }).join('') + '</div>' +
      '<div class="grid2">' + (book ? '<div><label class="field" for="lCh">Number of chapters</label><input class="input" id="lCh" type="number" min="0" max="300" value="' + v('chapters') + '"></div>' +
        '<div><label class="field" for="lIsbn">ISBN</label><input class="input" id="lIsbn" maxlength="17" value="' + v('isbn') + '"></div>' : '') +
        (quiz ? '<div><label class="field" for="lPass">Correct answers to pass</label><input class="input" id="lPass" type="number" min="1" max="20" value="' + (x ? x.passMark : 8) + '"></div>' +
          '<div><label class="field" for="lRetry">Minutes before trying again</label><input class="input" id="lRetry" type="number" min="0" max="1440" value="' + (x ? x.retryMinutes : 10) + '"></div>' :
          '<div><label class="field" for="lMin">' + (kind === 'video' ? 'Length (minutes)' : 'Reading time (minutes)') + '</label><input class="input" id="lMin" type="number" min="0" max="1000" value="' + v('minutes') + '"></div>') +
        (book || kind === 'video' ? '' : '<div><label class="field" for="lIcon">Icon (one emoji)</label><input class="input" id="lIcon" maxlength="8" value="' + v('icon', quiz ? '🧩' : '') + '"></div>') +
        '<div><label class="field" for="lPri">Order (lower shows first)</label><input class="input" id="lPri" type="number" min="0" max="10000" value="' + (x ? x.priority : (count + 1) * 10) + '"></div></div>' +
      (quiz ? '' : '<label class="field" for="lImg">Picture (cover or thumbnail, optional)</label><input class="input" id="lImg" type="url" placeholder="https:// a link to the picture itself" value="' + v('image') + '">' +
        '<div class="pic-row"><label class="btn btn-soft btn-sm">⬆ Upload a picture<input type="file" accept="image/*" id="lImgFile" hidden></label><span class="small muted" id="lImgMsg"></span></div>' +
        '<div class="pic-prev" id="lImgPrev"></div>') +
      (quiz ? '<h3 class="h-sm" style="margin-top:16px">Questions <span class="muted small">(10 recommended; 2–4 options each; tick the correct one. For yes/no, use “Yes” and “No”.)</span></h3>' +
        '<div id="qList">' + ((x && x.quiz && x.quiz.questions) || []).map(qRowHTML).join('') + '</div><button class="btn btn-soft btn-sm" id="qAdd" type="button">+ Add a question</button>' : '') +
      '<label class="field" for="lAud">For</label><select class="input" id="lAud">' + [['all', 'Everyone'], ['seeker', 'Not yet initiated'], ['initiate', 'Initiates only']].map(function (o) {
        return '<option value="' + o[0] + '"' + ((x ? x.audience || 'all' : 'all') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>' +
      '<p class="muted small" style="margin:4px 0 0">Copilot shows it only to that group. The library list is public, so do not put private material here.</p>' +
      '<label class="check"><input type="checkbox" id="lPin"' + (x && x.pinned ? ' checked' : '') + '> 📌 Pin: always in the top 5 of ' + LIBK[kind][0].toLowerCase() + '</label>' +
      '<label class="check"><input type="checkbox" id="lApp"' + (x && x.status === 'approved' ? ' checked' : '') + '> Approved: show it in Copilot</label>' +
      '<p class="error" id="lErr"></p><div class="actions">' + (x ? '<button class="btn btn-ghost danger" id="lDel" type="button">Remove</button>' : '') +
      '<button class="btn btn-ghost" data-close type="button">Cancel</button><button class="btn btn-primary" type="submit">Save</button></div></form>');
    if (quiz) {
      $('qAdd').onclick = function () { var l = $('qList'), n = l.querySelectorAll('.q-edit').length; l.insertAdjacentHTML('beforeend', qRowHTML(null, n)); };
      $('qList').addEventListener('click', function (e) { var d = e.target.closest('[data-qdel]'); if (d && window.confirm('Remove this question?')) d.closest('.q-edit').remove(); });
    }
    if ($('lImg')) picField('lImg', 'lImgFile', 'lImgPrev', 'lImgMsg', kind === 'video' ? function () { return ytThumb($('lUrl').value); } : null);
    if ($('lLook')) $('lLook').onclick = function () {
      var q = $('lUrl').value.trim() || $('lIsbn').value.trim() || $('lTitle').value.trim();
      if (!q) { $('lLookMsg').textContent = 'Paste a link, an ISBN or a title first.'; return; }
      $('lLook').disabled = true; $('lLookMsg').textContent = 'Looking up…';
      S.api('POST', '/api/admin/library/lookup', { query: q }).then(function (r) {
        var f = r.found;
        if (!f) { $('lLookMsg').textContent = 'Nothing found' + (r.ref && r.ref.isbn ? ' for ISBN ' + r.ref.isbn : '') + '. Please type the details.'; if (r.ref && r.ref.isbn && !$('lIsbn').value) $('lIsbn').value = r.ref.isbn; return; }
        if (!$('lTitle').value) $('lTitle').value = f.title; if (!$('lAuthor').value) $('lAuthor').value = f.author;
        if (!$('lIsbn').value) $('lIsbn').value = f.isbn || (r.ref && r.ref.isbn) || ''; if (!$('lImg').value && f.image) $('lImg').value = f.image;
        $('lLookMsg').textContent = 'Found on ' + f.source + (f.pages ? ' · ' + f.pages + ' pages' : '') + '. Please check the details and add the number of chapters.';
        $('lAbout').innerHTML = (f.image ? '<img class="lib-cover" src="' + esc(f.image) + '" alt="Cover">' : '') +
          (f.about ? '<details class="small"><summary>Publisher’s description (for reference only)</summary><p>' + esc(f.about) + '</p></details>' : '');
      }).catch(function (e) { $('lLookMsg').textContent = e.message; }).then(function () { $('lLook').disabled = false; });
    };
    if ($('lDel')) $('lDel').onclick = function () { if (!window.confirm('Remove “' + x.title + '” from the library? People who read it keep their points.')) return; S.api('DELETE', '/api/admin/library/' + x.id).then(function () { closeSheet(); drawLibrary(); }).catch(function (e) { $('lErr').textContent = e.message; }); };
    $('lf').onsubmit = function (ev) {
      ev.preventDefault();
      var tp = [].map.call(document.querySelectorAll('input[name=lTopic]:checked'), function (c) { return c.value; });
      if (tp.length > 3) { $('lErr').textContent = 'Choose up to 3 topics.'; return; }
      var b = { kind: kind, title: $('lTitle').value, summary: $('lSum').value, topics: tp, pinned: $('lPin').checked, audience: $('lAud').value, priority: Number($('lPri').value || 100), status: $('lApp').checked ? 'approved' : 'draft' };
      if (!quiz) { b.url = $('lUrl').value.trim(); b.author = $('lAuthor').value; b.image = $('lImg').value.trim(); b.minutes = Number($('lMin').value || 0); }
      if ($('lIcon')) b.icon = $('lIcon').value.trim();
      if (art) b.body = $('lBody').value;
      if (book) { b.chapters = Number($('lCh').value || 0); b.isbn = $('lIsbn').value; }
      if (quiz) {
        var qs = readQuestions(), badQ = qs.findIndex(function (q) { return q.answer < 0; });
        if (badQ >= 0) { $('lErr').textContent = 'Question ' + (badQ + 1) + ': tick the correct option.'; return; }
        b.quiz = { questions: qs, related: (x && x.quiz && x.quiz.related) || [], reviewNote: (x && x.quiz && x.quiz.reviewNote) || '' };
        b.passMark = Number($('lPass').value || 8); b.retryMinutes = Number($('lRetry').value || 0);
      }
      S.api(x ? 'PATCH' : 'POST', '/api/admin/library' + (x ? '/' + x.id : ''), b).then(function () { closeSheet(); toast('Saved.'); drawLibrary(); }).catch(function (e) { $('lErr').textContent = e.message; });
    };
  }

  /* =====================================================================
   * Overview, Team, Activity
   * ===================================================================== */
  function tile(k, v, s) { return '<div class="kpi"><small>' + k + '</small><b>' + v + '</b>' + (s ? '<span>' + s + '</span>' : '') + '</div>'; }
  function drawOverview() {
    loading();
    S.api('GET', '/api/admin/stats').then(function (j) {
      var p = j.people || {}, a = j.activity || {}, max = Math.max.apply(null, (j.signups || [0]).concat([1]));
      app.innerHTML = '<div class="sec-head page-head"><h1>Overview</h1></div><div class="grid2 top">' +
        '<div class="card"><h2>People</h2><div class="kpi-grid">' + tile('Registered', n(p.total)) + tile('New · 7 days', n(p.new7), n(p.new30) + ' in 30 days') + tile('Active · 7 days', n(p.active7), n(p.active30) + ' in 30 days') +
          tile('Initiates', n(p.initiates), n(p.friends) + ' satsangis · ' + n(p.seekers) + ' seekers') + '</div>' +
          '<p class="small muted" style="margin:14px 0 4px">New sign-ups by week</p><div class="bars">' + (j.signups || []).map(function (v) { return '<span class="bar" style="height:' + Math.max(4, v / max * 100) + '%" title="' + v + '"><i>' + (v || '') + '</i></span>'; }).join('') + '</div>' +
          '<div class="small muted bars-x"><span>8 weeks ago</span><span>this week</span></div></div>' +
        '<div class="card"><h2>Events · last 30 days</h2><div class="kpi-grid">' + tile('Upcoming events', n(a.upcoming)) + tile('RSVPs (going)', n(a.rsvps30)) + tile('Check-ins', n(a.checkins30)) + tile('Can be messaged', n(p.messagesOk), n(p.withPhone) + ' gave a phone') + '</div></div></div>' +
        '<div class="card"><h2>Attendance at recent events</h2>' + ((j.recent || []).length ? '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Date</th><th>Event</th><th>Going</th><th>Checked in</th><th>Turnout</th></tr></thead><tbody>' +
          j.recent.map(function (e) { return '<tr><td>' + esc(day(e.startsAt)) + '</td><td><a href="#event/' + encodeURIComponent(e.id) + '">' + esc(e.title) + '</a></td><td>' + e.going + '</td><td>' + e.checkedIn + '</td><td>' + (e.going ? Math.round(e.checkedIn / e.going * 100) + '%' : '—') + '</td></tr>'; }).join('') +
          '</tbody></table></div><p class="small muted">People with accounts; guests are shown on each event.</p>' : '<p class="muted">No past events yet.</p>') + '</div>';
    }).catch(fail);
  }
  function drawTeam() {
    loading();
    S.api('GET', '/api/admin/staff').then(function (j) {
      app.innerHTML = '<div class="sec-head page-head"><h1>Team</h1></div><div class="grid2 top"><div class="card">' +
        j.owners.map(function (o) { return '<div class="ad-row"><span class="ag-main"><b>' + esc(o) + '</b><small>Owner · set on the server</small></span><span class="tag role">owner</span></div>'; }).join('') +
        (j.staff || []).map(function (s) {
          return '<div class="ad-row"><span class="ag-main"><b>' + esc(s.name || s.email) + '</b><small>' + esc(s.email) + ' · added ' + esc(day(s.addedAt)) + '</small></span><span class="tag role">' + esc({ host: 'Host Admin', comms: 'Comms Admin', social: 'Social Admin', admin: 'Admin' }[s.role] || s.role) + '</span>' +
            (j.canEdit ? '<button class="btn btn-ghost btn-sm" data-rm="' + esc(s.email) + '" type="button">Remove</button>' : '') + '</div>';
        }).join('') +
        (j.canEdit ? '<form id="tm"><label class="field" for="tmE">Add a person (their Google or Microsoft sign-in email)</label><input class="input" id="tmE" type="email" required>' +
          '<div class="radio-row"><label><input type="radio" name="tmR" value="host" checked> Host Admin: Events (check-in), Follow-ups, Invite</label><label><input type="radio" name="tmR" value="comms"> Comms Admin: Overview, Events, People, Invite, Newsletter, News</label><label><input type="radio" name="tmR" value="social"> Social Admin: News</label><label><input type="radio" name="tmR" value="admin"> Admin: everything except Team</label></div>' +
          '<p class="error" id="tmErr"></p><button class="btn btn-primary" type="submit">Add</button></form>' : '<p class="small muted">Only the owner can change the team.</p>') + '</div>' +
        '<div class="card"><h2>Protecting this site</h2><p class="small">admin.sosmn.org is linked from nowhere, and the events server refuses anyone who isn’t on this team. Cloudflare Access adds an email check before this page even loads: add new admins there too.</p></div></div>';
      app.querySelectorAll('[data-rm]').forEach(function (b) { b.onclick = function () { if (window.confirm('Remove ' + b.dataset.rm + '?')) S.api('DELETE', '/api/admin/staff?email=' + encodeURIComponent(b.dataset.rm)).then(drawTeam).catch(function (x) { toast(x.message); }); }; });
      if ($('tm')) $('tm').onsubmit = function (ev) {
        ev.preventDefault();
        S.api('POST', '/api/admin/staff', { email: $('tmE').value.trim(), role: (app.querySelector('input[name="tmR"]:checked') || {}).value }).then(function () { toast('Added.'); drawTeam(); }).catch(function (x) { $('tmErr').textContent = x.message; });
      };
    }).catch(fail);
  }
  function drawLog() {
    loading();
    S.api('GET', '/api/admin/log').then(function (j) {
      var r = j.log || [];
      app.innerHTML = '<div class="sec-head page-head"><h1>Activity</h1></div><div class="card">' + (r.length ? '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>When</th><th>Who</th><th>What</th><th>Details</th></tr></thead><tbody>' +
        r.map(function (x) { return '<tr><td>' + esc(when(x.at)) + '</td><td>' + esc(x.byEmail || '') + '</td><td>' + esc(ACTIONS[x.action] || x.action) + '</td><td class="small">' + esc([x.detail, x.target].filter(Boolean).join(' · ')) + '</td></tr>'; }).join('') +
        '</tbody></table></div>' : '<p class="muted">Nothing yet.</p>') + '</div>';
    }).catch(fail);
  }

  /* =====================================================================
   * Visitor log (v0.23): one private note per person per event, after checking in
   * ===================================================================== */
  var vlShow = 'new', vlQ = '';
  function csvDownload(pathq, name) {
    S.api('GET', pathq, undefined, { raw: true }).then(function (r) { if (!r.ok) throw new Error('Could not download (' + r.status + ')'); return r.blob(); }).then(function (b) {
      var a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name;
      document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    }).catch(function (x) { toast(x.message); });
  }
  function drawVisitors() {
    loading();
    var qs = '?show=' + encodeURIComponent(vlShow) + (vlQ ? '&q=' + encodeURIComponent(vlQ) : '');
    S.api('GET', '/api/admin/visitor-log' + qs).then(function (j) {
      var list = j.notes || [];
      app.innerHTML = '<div class="sec-head page-head"><h1>Visitor log</h1><button class="btn btn-ghost btn-sm" id="vlCsv" type="button">⬇ CSV</button></div>' +
        '<p class="small muted">Notes people leave on an event after checking in (one each, until 7 days after the event). Only admins can read them. ' +
        '<b>Public</b> is possible only when the person allowed the center to share their note (first name only); where public notes appear is still to be decided.</p>' +
        '<div class="filters"><div class="seg" role="group" aria-label="Show">' + [['new', 'To review' + (j.unreviewed ? ' (' + j.unreviewed + ')' : '')], ['', 'All'], ['shareable', 'May share'], ['public', 'Public']].map(function (o) {
          return '<button type="button" data-vs="' + o[0] + '" class="' + (vlShow === o[0] ? 'on' : '') + '">' + esc(o[1]) + '</button>'; }).join('') + '</div>' +
        '<input type="search" class="input" id="vlQ" placeholder="Search name, event or text" value="' + esc(vlQ) + '" style="max-width:280px"></div>' +
        (list.length ? list.map(function (x) {
          return '<div class="card vl-note' + (x.reviewedAt ? ' reviewed' : '') + '"><div class="vl-head"><span><a href="#person/' + encodeURIComponent(x.userId) + '"><b>' + esc(x.name || '(no name)') + '</b></a> · ' +
            '<a href="#event/' + encodeURIComponent(x.eventId) + '">' + esc(x.eventTitle) + '</a> <span class="muted small">' + esc(day(x.eventAt)) + '</span></span>' +
            '<span class="small muted">' + esc(when(x.updatedAt)) + (x.source === 'reflection' ? ' · <span class="tag">old reflection</span>' : '') + '</span></div>' +
            '<p class="vl-body">' + esc(x.body) + '</p><div class="vl-foot">' +
            '<label class="chk"><input type="checkbox" data-rev="' + esc(x.id) + '"' + (x.reviewedAt ? ' checked' : '') + '> Reviewed' + (x.reviewedBy ? ' <small class="muted">by ' + esc(x.reviewedBy) + '</small>' : '') + '</label>' +
            (x.shareOk ? '<label class="chk"><input type="checkbox" data-pub="' + esc(x.id) + '"' + (x.isPublic ? ' checked' : '') + '> Public <small class="muted">(they allowed sharing)</small></label>' : '<span class="small muted">Private: not to be shared</span>') +
            '</div></div>';
        }).join('') + (j.total > list.length ? '<p class="small muted">Showing ' + list.length + ' of ' + j.total + '. Use search or CSV for the rest.</p>' : '') :
          '<div class="card empty"><p>' + (vlShow === 'new' ? 'Nothing to review. 🙏' : 'No notes.') + '</p></div>');
      app.querySelectorAll('[data-vs]').forEach(function (b) { b.onclick = function () { vlShow = b.dataset.vs; drawVisitors(); }; });
      var qT = null; $('vlQ').oninput = function () { var v = this.value; clearTimeout(qT); qT = setTimeout(function () { vlQ = v.trim(); drawVisitors(); }, 400); };
      $('vlCsv').onclick = function () { csvDownload('/api/admin/visitor-log?format=csv' + (vlQ ? '&q=' + encodeURIComponent(vlQ) : '') + (vlShow ? '&show=' + vlShow : ''), 'visitor-log.csv'); };
      var set = function (id, b) { return S.api('PATCH', '/api/admin/visitor-log/' + encodeURIComponent(id), b).catch(function (x) { toast(x.message); drawVisitors(); }); };
      app.querySelectorAll('[data-rev]').forEach(function (c) { c.onchange = function () { set(c.dataset.rev, { reviewed: c.checked }).then(function () { c.closest('.vl-note').classList.toggle('reviewed', c.checked); }); }; });
      app.querySelectorAll('[data-pub]').forEach(function (c) { c.onchange = function () { set(c.dataset.pub, { public: c.checked }).then(function () { toast(c.checked ? 'Marked public.' : 'Private again.'); }); }; });
    }).catch(fail);
  }

  /* ---------- Suggestions (from Copilot; older ratings are kept here too) ---------- */
  var sgShow = 'new';
  function drawSuggestions() {
    loading();
    S.api('GET', '/api/admin/feedback').then(function (j) {
      var all = j.feedback || [], open = all.filter(function (r) { return !r.reviewedAt; }).length;
      var list = sgShow === 'new' ? all.filter(function (r) { return !r.reviewedAt; }) : all;
      app.innerHTML = '<div class="sec-head page-head"><h1>Suggestions</h1><button class="btn btn-ghost btn-sm" id="sgCsv" type="button">⬇ CSV</button></div>' +
        '<p class="small muted">Sent from Copilot (Account → Send a suggestion). Notes about events are in the <a href="#visitors">Visitor log</a>.' + (j.ratings ? ' Earlier app ratings: <b>' + j.averageRating + ' ★</b> from ' + j.ratings + '.' : '') + '</p>' +
        '<div class="seg" role="group" aria-label="Show"><button type="button" data-sg="new" class="' + (sgShow === 'new' ? 'on' : '') + '">To review' + (open ? ' (' + open + ')' : '') + '</button><button type="button" data-sg="all" class="' + (sgShow === 'all' ? 'on' : '') + '">All</button></div>' +
        (list.length ? list.map(function (r) {
          return '<div class="card vl-note' + (r.reviewedAt ? ' reviewed' : '') + '"><div class="vl-head"><span>' + (r.kind === 'rating' ? '<b>' + '★'.repeat(r.rating || 0) + '</b> ' : '💡 ') + '<b>' + esc(r.name || 'Guest') + '</b>' +
            (r.email ? ' · <a href="mailto:' + esc(r.email) + '">' + esc(r.email) + '</a>' : r.contact ? ' · ' + esc(r.contact) : '') + '</span><span class="small muted">' + esc(when(r.createdAt)) + ' · v' + esc(r.version || '?') + ' · ' + esc(r.platform || '') + '</span></div>' +
            (r.body ? '<p class="vl-body">' + esc(r.body) + '</p>' : '') +
            '<div class="vl-foot"><label class="chk"><input type="checkbox" data-sr="' + esc(r.id) + '"' + (r.reviewedAt ? ' checked' : '') + '> Reviewed</label></div></div>';
        }).join('') : '<div class="card empty"><p>' + (sgShow === 'new' ? 'Nothing to review.' : 'No suggestions yet.') + '</p></div>');
      app.querySelectorAll('[data-sg]').forEach(function (b) { b.onclick = function () { sgShow = b.dataset.sg; drawSuggestions(); }; });
      $('sgCsv').onclick = function () { csvDownload('/api/admin/feedback?format=csv', 'suggestions.csv'); };
      app.querySelectorAll('[data-sr]').forEach(function (c) { c.onchange = function () {
        S.api('PATCH', '/api/admin/feedback/' + encodeURIComponent(c.dataset.sr), { reviewed: c.checked }).then(function () { c.closest('.vl-note').classList.toggle('reviewed', c.checked); }).catch(function (x) { toast(x.message); });
      }; });
    }).catch(fail);
  }

  /* ---------- Settings: Copilot's Today screen and the center check-in poster (moved from the old in-app admin) ---------- */
  function drawSettings() {
    loading();
    var center = S.CFG.center || 'mpls';
    S.api('GET', '/api/centers/' + center + '/settings?t=' + Date.now()).then(function (j) {
      var st = j.settings || {}, vids = (st.featuredVideos || []).slice();
      var ytId = function (u) { var m = /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/.exec(u || ''); return m ? m[1] : null; };
      app.innerHTML = '<div class="sec-head page-head"><h1>Settings</h1></div>' +
        '<div class="card"><h2>Message templates</h2><p class="small muted">The ready-to-send messages for each follow-up (an email and a short text), used in Follow-ups and in the SRM portal. Host Admins can still change any message before sending.</p><a class="btn btn-soft btn-sm" href="#templates">Edit message templates</a></div>' +   // v0.49
        '<div class="grid2 top">' +
        '<div class="card"><h2>Featured on Copilot’s Today</h2><p class="small muted">A short list of talks or sos.org pages (up to 14). Copilot shows a different one each day.</p>' +
          '<div id="fvList">' + (vids.length ? vids.map(function (v, i) { var id = v.videoId || ytId(v.url);
            return '<div class="ad-row">' + (id ? '<img src="https://i.ytimg.com/vi/' + esc(id) + '/default.jpg" alt="" width="64" height="48" style="border-radius:6px;object-fit:cover">' : '<span class="tag">sos.org</span>') +
              '<span class="ag-main"><b>' + esc(v.title) + '</b><small>' + esc(v.caption || v.url) + '</small></span>' +
              '<button class="btn btn-ghost btn-sm" data-fup="' + i + '" type="button"' + (i ? '' : ' disabled') + ' aria-label="Move up">↑</button><button class="btn btn-ghost btn-sm" data-frm="' + i + '" type="button">Remove</button></div>'; }).join('') : '<p class="muted small">Nothing featured yet.</p>') + '</div>' +
          '<form id="fvForm" style="margin-top:12px"><label class="field" for="fvUrl">YouTube link or a page on sos.org</label><input class="input" id="fvUrl" type="url" placeholder="https://" required>' +
          '<div class="grid2"><div><label class="field" for="fvTitle">Title</label><input class="input" id="fvTitle" maxlength="120"></div><div><label class="field" for="fvCap">Caption (optional)</label><input class="input" id="fvCap" maxlength="200"></div></div>' +
          '<p class="error" id="fvErr"></p><button class="btn btn-primary" type="submit">Add</button></form></div>' +
        '<div class="card"><h2>Center check-in poster</h2><p class="small">A QR code for the center’s door: people scan it, sign in once, and are checked in to whichever event is on. It prints on one letter page in landscape.</p>' +
          '<div class="qr-box" style="max-width:220px">' + qrSvg(SITE + '/checkin/') + '</div><p class="small muted">' + esc(SITE + '/checkin/') + '</p>' +
          '<button class="btn btn-soft" id="posterBtn" type="button">🖨 Open the poster to print</button>' +
          '<p class="small muted" style="margin-top:10px">Each event also has its own code and QR: Events → an event → Door code &amp; QR.</p></div>' +
        '<div class="card" id="picCard"><h2>Pictures</h2><p class="small">Flyers, book covers and news and auction photos are kept in light WebP sizes for the site: 1600, 800 and 320 px. New uploads get them automatically.</p>' +
          '<p class="small" id="picStatus">Checking…</p><button class="btn btn-soft" id="picBtn" type="button" hidden>Convert existing pictures</button>' +
          '<p class="small muted" style="margin-top:10px">Runs in this browser and takes about a second per picture; keep this page open. The original JPEGs are kept for emails.</p></div></div>';
      var save = function (list, msg) {
        return S.api('PUT', '/api/admin/centers/' + center + '/settings', { featuredVideos: list }).then(function () { toast(msg); drawSettings(); }).catch(function (x) { if ($('fvErr')) $('fvErr').textContent = x.message; else toast(x.message); });
      };
      app.querySelectorAll('[data-frm]').forEach(function (b) { b.onclick = function () { var l = vids.slice(); l.splice(Number(b.dataset.frm), 1); save(l, 'Removed.'); }; });
      app.querySelectorAll('[data-fup]').forEach(function (b) { b.onclick = function () { var i = Number(b.dataset.fup), l = vids.slice(), x = l[i]; l[i] = l[i - 1]; l[i - 1] = x; save(l, 'Moved up.'); }; });
      $('fvForm').onsubmit = function (ev) {
        ev.preventDefault();
        if (vids.length >= 14) { $('fvErr').textContent = 'Up to 14 items. Remove one first.'; return; }
        save(vids.concat([{ url: $('fvUrl').value.trim(), title: $('fvTitle').value.trim() || 'Featured today', caption: $('fvCap').value.trim() }]), 'Added.');
      };
      var picStatus = function () {
        S.api('GET', '/api/admin/flyers/status').then(function (k) {
          if (!$('picStatus')) return;
          $('picStatus').textContent = k.pending.length ? k.done + ' of ' + k.total + ' pictures converted. ' + k.pending.length + ' to go.' : 'All ' + k.total + ' pictures are converted. ✓';
          $('picBtn').hidden = !k.pending.length;
          $('picBtn').onclick = function () {
            $('picBtn').disabled = true;
            convertPictures(k.pending, function (n, bad) { if ($('picStatus')) $('picStatus').textContent = 'Converting… ' + n + ' of ' + k.pending.length + (bad ? ' (' + bad + ' could not be read)' : ''); })
              .then(function (r) { toast(r.done - r.failed + ' pictures converted' + (r.failed ? '; ' + r.failed + ' could not be read' : '') + '.'); $('picBtn').disabled = false; picStatus(); });
          };
        }).catch(function (x) { if ($('picStatus')) $('picStatus').textContent = x.message; });
      };
      picStatus();
      $('posterBtn').onclick = function () {
        var url = SITE + '/checkin/', w = window.open('', '_blank');
        if (!w) { toast('Please allow pop-ups to print the poster.'); return; }
        // v0.50: one letter page in landscape: words on the left, the code on the right
        w.document.write('<!doctype html><html><head><meta charset="utf-8"><title>Check in · Minneapolis Center</title><style>' +
          '@page{size:letter landscape;margin:0}*{box-sizing:border-box}html,body{margin:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}' +
          'body{font-family:system-ui,-apple-system,"Segoe UI",sans-serif;color:#2a1f45;background:#fff}' +
          '.page{width:11in;height:8.5in;display:flex;flex-direction:column;overflow:hidden;margin:0 auto}' +
          '.bar{height:.22in;background:#5b2d90}.bar.gold{background:#c9a227}' +
          '.main{flex:1;display:flex;align-items:center;gap:.45in;padding:.3in .6in}' +
          '.words{flex:1;min-width:0}.org{font-size:15px;letter-spacing:.14em;font-weight:700;color:#5b2d90;margin:0 0 14px;line-height:1.5}' +
          'h1{font-family:Georgia,serif;font-size:56px;line-height:1.05;margin:0 0 10px;color:#3b2466}.sub{font-size:22px;color:#444;margin:0 0 26px}' +
          'ol{list-style:none;padding:0;margin:0 0 26px}li{display:flex;align-items:center;gap:14px;font-size:22px;margin:0 0 14px}' +
          'li b{flex:none;width:40px;height:40px;border-radius:50%;background:#5b2d90;color:#fff;display:flex;align-items:center;justify-content:center;font-size:20px}' +
          'li small{display:block;color:#666;font-size:16px}.help{font-size:17px;color:#555;line-height:1.5;margin:0}' +
          '.qrbox{flex:none;width:5.1in;height:5.1in;border:5px solid #5b2d90;border-radius:28px;padding:.3in;display:flex;align-items:center;justify-content:center}' +
          '.qrbox svg{width:100%;height:100%}.foot{text-align:center;font-size:14px;color:#777;padding:0 0 .14in}' +
          '.print{position:fixed;top:12px;right:12px;font-size:16px;padding:8px 18px}@media print{.print{display:none}}</style></head><body><div class="page">' +
          '<div class="bar"></div><div class="main"><div class="words">' +
          '<p class="org">SCIENCE OF SPIRITUALITY<br>MINNEAPOLIS CENTER</p><h1>Welcome!<br>Please check in</h1><p class="sub">Scan with your phone camera</p>' +
          '<ol><li><b>1</b><span>Scan the code</span></li><li><b>2</b><span>Sign in with Google or Microsoft<small>(first time only)</small></span></li><li><b>3</b><span>You’re checked in</span></li></ol>' +
          '<p class="help">Each adult checks in on their own phone.<br>No phone or need help? Please ask the host at the welcome table.</p></div>' +
          '<div class="qrbox">' + qrSvg(url) + '</div></div>' +
          '<p class="foot">' + esc(url) + ' · Questions: 612-216-4444 · MinneapolisCenter@sos.org</p><div class="bar gold"></div></div>' +
          '<button class="print" onclick="window.print()">Print</button></body></html>');
        w.document.close();
      };
    }).catch(fail);
  }

  /* =====================================================================
   * Communications (v0.24): newsletter, news, quotes & tips, pictures
   * ===================================================================== */
  function ytThumb(u) { var m = /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/.exec(u || ''); return m ? 'https://i.ytimg.com/vi/' + m[1] + '/hqdefault.jpg' : ''; }
  function picUrl(id, thumb) { return S.CFG.apiBase + '/api/flyers/' + encodeURIComponent(id) + (thumb ? '?size=thumb' : ''); }
  // Resize on this computer, then store with the flyers. Returns the picture id.
  function uploadPicture(file) {
    return prepareFlyer(file).then(function (p) { return S.api('POST', '/api/admin/flyers', { mime: 'image/jpeg', full: p.full, thumb: p.thumb, versions: p.versions }); }).then(function (j) { return j.flyerId; });
  }
  // A picture field: a link or an upload, with a preview and a warning when the link isn't a picture
  function picField(inputId, fileId, prevId, msgId, auto) {
    var inp = $(inputId), prev = $(prevId), msg = $(msgId);
    function show() {
      var u = inp.value.trim(), a = !u && auto ? auto() : '';
      msg.textContent = a ? 'No picture link: the video’s own thumbnail is used.' : '';
      if (!u && !a) { prev.innerHTML = ''; return; }
      var src = u || a; if (/^\//.test(src)) src = SITE + src;   // a picture on sosmn.org (e.g. /news/media/…)
      prev.innerHTML = '<img alt="Preview" src="' + esc(src) + '">';
      prev.firstChild.onerror = function () {
        prev.innerHTML = '';
        msg.innerHTML = '⚠ This link doesn’t open a picture (it may be a web page). On Amazon or any page: right-click the picture → <b>Copy image address</b>, or use <b>Upload a picture</b>.';
      };
    }
    inp.addEventListener('change', show); inp.addEventListener('input', function () { clearTimeout(show.t); show.t = setTimeout(show, 500); });
    $(fileId).onchange = function () {
      var f = this.files && this.files[0]; if (!f) return;
      msg.textContent = 'Uploading…';
      uploadPicture(f).then(function (id) { inp.value = picUrl(id); show(); msg.textContent = 'Uploaded.'; }).catch(function (x) { msg.textContent = x.message; });
    };
    show();
  }
  var FOR = { all: 'Everyone', seeker: 'Not yet initiated', initiate: 'Initiates only' };
  function forSelect(id, val, opts) {
    return '<label class="field" for="' + id + '">For</label><select class="input" id="' + id + '">' + (opts || ['all', 'seeker', 'initiate']).map(function (k) {
      return '<option value="' + k + '"' + ((val || 'all') === k ? ' selected' : '') + '>' + FOR[k] + '</option>'; }).join('') + '</select>';
  }
  function cut(s, n) { s = String(s || ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; }

  /* ---------- Newsletter: list ---------- */
  function drawNewsletters() {
    loading();
    S.api('GET', '/api/admin/newsletters').then(function (j) {
      var weeks = [], by = {};
      j.newsletters.forEach(function (x) { if (!by[x.week]) { by[x.week] = []; weeks.push(x.week); } by[x.week].push(x); });
      var hasNext = !!by[j.nextWeek], hasThis = !!by[j.thisWeek];
      var wk = function (w) { return new Date(w + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' }); };
      app.innerHTML = '<div class="sec-head page-head"><h1>Newsletter</h1><a class="btn btn-ghost btn-sm" href="' + SITE + '/newsletter/" target="_blank" rel="noopener">Open on sosmn.org ↗</a></div>' +
        '<div class="grid2 top"><div class="card"><h2>Weekly issues</h2>' +
        '<p class="small muted">Drafts for next week are made every Thursday morning: one for everyone and one for initiates. Check them, add a note from the center, and publish.</p>' +
        '<p class="pic-row">' + (hasThis ? '' : '<button class="btn btn-primary" id="nlThis" type="button">Make this week’s drafts (week of ' + esc(wk(j.thisWeek)) + ')</button>') +
          (hasNext ? '' : '<button class="btn ' + (hasThis ? 'btn-primary' : 'btn-soft') + '" id="nlNext" type="button">Make next week’s drafts (week of ' + esc(wk(j.nextWeek)) + ')</button>') + '</p>' +
        (weeks.length ? weeks.map(function (w) {
          return '<h3 class="h-sm" style="margin-top:14px">Week of ' + esc(new Date(w + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })) + '</h3>' +
            by[w].map(function (x) {
              return '<a class="ad-row" href="#nl/' + encodeURIComponent(x.id) + '" style="text-decoration:none;color:inherit"><span class="ag-main"><b>' + esc(x.title) + '</b><small>' +
                (x.version === 'initiate' ? 'Initiates’ edition' : 'Everyone') + (x.status === 'published' ? ' · published ' + esc(when(x.publishedAt)) + ' · 👁 ' + n(x.opens) : ' · last changed ' + esc(when(x.updatedAt))) + '</small></span>' +
                (x.status === 'published' ? '<span class="tag gold">Published</span>' : '<span class="tag">Draft</span>') + '</a>';
            }).join('');
        }).join('') : '<p class="muted">No issues yet.</p>') +
        '<details style="margin-top:14px"><summary class="small">Make drafts for a later week</summary><form id="nlWeekF" class="pic-row"><input class="input" type="date" id="nlWeek" style="max-width:200px"><button class="btn btn-soft btn-sm" type="submit">Make drafts</button></form><p class="small muted">Pick any day; the issue starts on that week’s Monday.</p><p class="error" id="nlErr"></p></details>' +
        '</div><div class="card"><h2>“Who we are” (in every issue)</h2><p class="small muted">Three short introductions with pictures: Science of Spirituality, Sant Rajinder Singh Ji Maharaj and our center.</p>' +
        '<div id="nlIntros" class="small muted">Loading…</div><button class="btn btn-soft btn-sm" id="nlIntroEdit" type="button">Edit</button>' +
        '<h2 style="margin-top:18px">Banner (top of every issue)</h2><div id="nlBanner" class="small muted">Loading…</div>' +
        '<h2 style="margin-top:18px">How picks work</h2><ul class="small"><li><b>This week and next:</b> every event in the 14 days from Monday (uncheck any you want to leave out).</li>' +
        '<li><b>Save the date:</b> featured events 2 to 8 weeks ahead. Feature an event from Events → the event → ★ Feature.</li>' +
        '<li><b>Quote, article, video, challenge, tip:</b> chosen automatically so nothing repeats within 13 weeks. You can change any of them.</li>' +
        '<li>The initiates’ edition starts as a copy, with initiate-only items where there are some, plus your own extra sections.</li></ul></div></div>';
      var make = function (week) {
        return S.api('POST', '/api/admin/newsletters', { week: week }).then(function () { toast('Drafts are ready.'); drawNewsletters(); }).catch(function (x) { toast(x.message); if ($('nlErr')) $('nlErr').textContent = x.message; });
      };
      if ($('nlThis')) $('nlThis').onclick = function () { make(j.thisWeek); };
      if ($('nlNext')) $('nlNext').onclick = function () { make(j.nextWeek); };
      $('nlWeekF').onsubmit = function (ev) {
        ev.preventDefault(); var v = $('nlWeek').value; if (!v) return;
        var d = new Date(v + 'T12:00:00Z'), back = (d.getUTCDay() + 6) % 7; make(new Date(d.getTime() - back * 86400000).toISOString().slice(0, 10));
      };
      // These finish after the page is drawn: skip them if the person has already moved to another tab
      S.api('GET', '/api/admin/newsletter-banner').then(function (r) {
        if (!$('nlBanner')) return;
        var src = function (u) { return /^\//.test(u) ? SITE + u : u; };
        $('nlBanner').innerHTML = '<img src="' + esc(src(r.banner.image)) + '" alt="" style="width:100%;border-radius:10px;display:block;margin:6px 0">' +
          '<form id="nlBanF"><input class="input" id="nbI" type="text" inputmode="url" value="' + esc(r.banner.image) + '" aria-label="Banner picture link"><div class="pic-row"><label class="btn btn-soft btn-sm">⬆ Upload a new banner<input type="file" accept="image/*" id="nbF" hidden></label>' +
          '<button class="btn btn-ghost btn-sm" type="button" id="nbReset">Use the original</button><button class="btn btn-primary btn-sm" type="submit">Save</button><span class="small muted" id="nbM"></span></div>' +
          '<label class="field" for="nbA">Description (for screen readers)</label><input class="input" id="nbA" maxlength="300" value="' + esc(r.banner.alt || '') + '"></form>';
        var put = function (b) { S.api('PUT', '/api/admin/newsletter-banner', b).then(function () { toast('Banner saved. New and draft issues use it.'); drawNewsletters(); }).catch(function (e) { $('nbM').textContent = e.message; }); };
        $('nbF').onchange = function () { var f = this.files && this.files[0]; if (!f) return; $('nbM').textContent = 'Uploading…';
          uploadPicture(f, 1600).then(function (id) { $('nbI').value = picUrl(id); $('nbM').textContent = 'Uploaded. Press Save.'; }).catch(function (e) { $('nbM').textContent = e.message; }); };
        $('nbReset').onclick = function () { put(r.defaults); };
        $('nlBanF').onsubmit = function (ev) { ev.preventDefault(); put({ image: $('nbI').value.trim(), alt: $('nbA').value }); };
      }).catch(function (x) { if ($('nlBanner')) $('nlBanner').textContent = x.message; });
      S.api('GET', '/api/admin/newsletter-intros').then(function (r) {
        if (!$('nlIntros')) return;
        $('nlIntros').innerHTML = r.intros.map(function (x) { return '<div class="ad-row">' + (x.image ? '<img src="' + esc(/^\//.test(x.image) ? SITE + x.image : x.image) + '" alt="" width="56" height="56" style="object-fit:cover;border-radius:8px">' : '') + '<span class="ag-main"><b>' + esc(x.title) + '</b><small>' + esc(cut(x.body, 110)) + '</small></span></div>'; }).join('');
        $('nlIntroEdit').onclick = function () { editIntros(r.intros, r.defaults); };
      }).catch(function (x) { if ($('nlIntros')) $('nlIntros').textContent = x.message; });
    }).catch(fail);
  }
  function editIntros(list, defaults) {
    var row = function (x, i) {
      return '<fieldset class="nl-intro-edit"><legend>' + (i + 1) + '. ' + esc(x.title) + '</legend><input type="hidden" id="inK' + i + '" value="' + esc(x.key) + '">' +
        '<label class="field" for="inT' + i + '">Title</label><input class="input" id="inT' + i + '" maxlength="120" value="' + esc(x.title) + '">' +
        '<label class="field" for="inB' + i + '">Short paragraph</label><textarea class="input" id="inB' + i + '" rows="4" maxlength="1200">' + esc(x.body) + '</textarea>' +
        '<div class="grid2"><div><label class="field" for="inI' + i + '">Picture (link or /img/…)</label><input class="input" id="inI' + i + '" value="' + esc(x.image) + '"></div>' +
        '<div><label class="field" for="inA' + i + '">Picture description (for screen readers)</label><input class="input" id="inA' + i + '" maxlength="200" value="' + esc(x.imageAlt || '') + '"></div></div>' +
        '<div class="pic-row"><label class="btn btn-soft btn-sm">⬆ Upload a picture<input type="file" accept="image/*" id="inF' + i + '" hidden></label><span class="small muted" id="inM' + i + '"></span></div><div class="pic-prev" id="inP' + i + '"></div>' +
        '<div class="grid2"><div><label class="field" for="inL' + i + '">Link</label><input class="input" id="inL' + i + '" value="' + esc(x.link || '') + '"></div>' +
        '<div><label class="field" for="inX' + i + '">Link text</label><input class="input" id="inX' + i + '" maxlength="60" value="' + esc(x.linkText || '') + '"></div></div></fieldset>';
    };
    sheet('<h2 class="sheet-title">“Who we are”</h2><p class="small muted">Shown at the end of every issue. Keep each to two or three sentences, using approved wording.</p>' + list.map(row).join('') +
      '<p class="error" id="inErr"></p><div class="actions"><button class="btn btn-ghost" id="inReset" type="button">Back to the original wording</button><button class="btn btn-ghost" data-close type="button">Cancel</button><button class="btn btn-primary" id="inSave" type="button">Save</button></div>');
    list.forEach(function (x, i) {
      var inp = $('inI' + i), prev = $('inP' + i);
      var show = function () { var u = inp.value.trim(); prev.innerHTML = u ? '<img alt="" src="' + esc(/^\//.test(u) ? SITE + u : u) + '">' : ''; };
      inp.onchange = show; show();
      $('inF' + i).onchange = function () { var f = this.files && this.files[0]; if (!f) return; $('inM' + i).textContent = 'Uploading…';
        uploadPicture(f).then(function (id) { inp.value = picUrl(id); show(); $('inM' + i).textContent = 'Uploaded.'; }).catch(function (e) { $('inM' + i).textContent = e.message; }); };
    });
    var save = function (intros) { S.api('PUT', '/api/admin/newsletter-intros', { intros: intros }).then(function () { closeSheet(); toast('Saved. New issues use it; published ones keep theirs.'); drawNewsletters(); }).catch(function (e) { $('inErr').textContent = e.message; }); };
    $('inSave').onclick = function () {
      save(list.map(function (x, i) { return { key: $('inK' + i).value, title: $('inT' + i).value, body: $('inB' + i).value, image: $('inI' + i).value.trim(), imageAlt: $('inA' + i).value, link: $('inL' + i).value.trim(), linkText: $('inX' + i).value }; }));
    };
    $('inReset').onclick = function () { if (window.confirm('Use the original wording and pictures again?')) save(defaults); };
  }

  /* ---------- Newsletter: one issue (editor + preview) ---------- */
  function drawNewsletter(id) {
    loading();
    S.api('GET', '/api/admin/newsletters/' + encodeURIComponent(id)).then(function (j) {
      var x = j.newsletter, p = x.plan || {}, o = x.options, pub = x.status === 'published', rep = x.repeats || {};
      var warn = function (k) { return rep[k] ? '<p class="small warn">⚠ Also featured in the week of ' + esc(rep[k]) + ' (within 13 weeks).</p>' : ''; };
      var lastF = function (y) { return y.lastFeatured ? ' (featured ' + y.lastFeatured + ')' : ''; };
      var pick = function (key, label, list, text) {
        return '<label class="field" for="np_' + key + '">' + label + '</label><select class="input" id="np_' + key + '"><option value="">— None —</option>' + list.map(function (y) {
          return '<option value="' + esc(y.id) + '"' + (p[key] === y.id ? ' selected' : '') + '>' + esc(cut(text(y), 90) + lastF(y)) + (y.audience === 'initiate' ? ' · initiates' : '') + '</option>'; }).join('') + '</select>' + warn(key);
      };
      var checks = function (key, list, on, text) {
        return list.length ? list.map(function (y) { return '<label class="check"><input type="checkbox" name="nc_' + key + '" value="' + esc(y.id) + '"' + (on(y) ? ' checked' : '') + '> <span>' + text(y) + '</span></label>'; }).join('') : '<p class="small muted">None.</p>';
      };
      // Events: every upcoming event can be added. Ticked by default: the 14 days from Monday / featured events 2–8 weeks ahead.
      var evChecks = function (key, list) {
        var on = function (e) { return p[key] ? p[key].indexOf(e.id) >= 0 : e.auto; };
        var first = list.filter(function (e) { return e.auto || on(e); }), later = list.filter(function (e) { return !(e.auto || on(e)); });
        return checks(key, first, on, evText) + (later.length ? '<details class="ev-more"><summary class="small">More upcoming events you can add (' + later.length + ')</summary>' + checks(key, later, on, evText) + '</details>' : '');
      };
      var evText = function (e) { return esc(fmt(e.startsAt, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })) + ' · <b>' + esc(e.title) + '</b>' + (e.access !== 'public' ? ' <span class="tag">' + esc(e.access) + '</span>' : ''); };
      var extra = (p.extra || []).concat([{ title: '', body: '' }, { title: '', body: '' }]).slice(0, Math.max(2, (p.extra || []).length + 1));
      var editor = pub ? '<div class="card"><p><b>Published ' + esc(when(x.publishedAt)) + '.</b> This is the issue as readers see it. To change it, unpublish it first (it disappears from sosmn.org until you publish again).</p>' +
          '<div class="actions" style="justify-content:flex-start"><button class="btn btn-ghost" id="nlUnpub" type="button">Unpublish</button><button class="btn btn-soft" id="nlHtml" type="button">⬇ Download HTML (for email)</button><a class="btn btn-soft" href="' + SITE + '/newsletter/?id=' + encodeURIComponent(x.id) + '" target="_blank" rel="noopener">Open on sosmn.org ↗</a></div></div>' :
        '<form class="card" id="nlF"><label class="field" for="nlTitle">Title</label><input class="input" id="nlTitle" maxlength="140" value="' + esc(x.title) + '">' +
        '<h3 class="h-sm">From the center (at the top)</h3><input class="input" id="nlNoteT" maxlength="120" placeholder="Heading (optional)" value="' + esc(p.note && p.note.title || '') + '">' +
        '<textarea class="input" id="nlNoteB" rows="4" maxlength="4000" placeholder="A short welcome, a thank-you, a seva need… (blank = no note)">' + esc(p.note && p.note.body || '') + '</textarea>' +
        '<h3 class="h-sm">This week and next</h3>' + evChecks('events', o.events) +
        '<h3 class="h-sm">Save the date <span class="muted small">(featured events 2–8 weeks ahead are ticked; add any later event)</span></h3>' + evChecks('saveDate', o.saveDate) +
        '<h3 class="h-sm">From recent events <span class="muted small">(News)</span></h3>' + checks('news', o.news.slice(0, 12), function (y) { return (p.news || []).indexOf(y.id) >= 0; }, function (y) { return '<b>' + esc(y.title) + '</b> <span class="muted small">' + esc(day(y.publishedAt)) + (y.photos.length ? ' · ' + y.photos.length + ' photos' : '') + '</span>'; }) +
        '<h3 class="h-sm">Featured</h3>' +
        pick('quote', 'Quote', o.quotes, function (y) { return y.text + ' (' + y.author.replace('Sant Rajinder Singh Ji Maharaj', 'Sant Rajinder Singh Ji') + ')'; }) +
        pick('article', 'Article', o.articles, function (y) { return y.title; }) + pick('video', 'Video talk', o.videos, function (y) { return y.title; }) +
        '<h3 class="h-sm">Tips about sosmn.org</h3>' +
        pick('tipMain', 'sosmn.org tip of the week (explained in detail)', o.tips.filter(function (t) { return t.detail && t.app !== 'copilot'; }), function (y) { return y.title; }) +
        '<label class="field">More sosmn.org tips (one line each)</label>' + checks('tips', o.tips.filter(function (t) { return t.app !== 'copilot'; }), function (y) { return (p.tips || []).indexOf(y.id) >= 0; }, function (y) { return esc(y.title); }) +
        '<h3 class="h-sm">Meditation Copilot section</h3><label class="check"><input type="checkbox" id="nlCop"' + (p.copilot === false ? '' : ' checked') + '> Include the Copilot section (challenge and Copilot tips)</label>' +
        '<div id="nlCopBox"' + (p.copilot === false ? ' hidden' : '') + '>' + pick('challenge', 'Challenge of the week', o.challenges, function (y) { return y.title; }) +
        pick('tipCopilot', 'Copilot tip of the week (explained in detail)', o.tips.filter(function (t) { return t.detail && t.app === 'copilot'; }), function (y) { return y.title; }) +
        '<label class="field">More Copilot tips (one line each)</label>' + checks('tips', o.tips.filter(function (t) { return t.app === 'copilot'; }), function (y) { return (p.tips || []).indexOf(y.id) >= 0; }, function (y) { return esc(y.title); }) + '</div>' +
        '<h3 class="h-sm">Banner</h3><input class="input" id="nlBan" type="text" inputmode="url" placeholder="Leave empty to use the usual banner" value="' + esc(p.banner || '') + '">' +
        '<div class="pic-row"><label class="btn btn-soft btn-sm">⬆ Upload a banner for this issue<input type="file" accept="image/*" id="nlBanFile" hidden></label><span class="small muted" id="nlBanMsg"></span></div><div class="pic-prev" id="nlBanPrev"></div>' +
        (x.version === 'initiate' ? '<h3 class="h-sm">Extra for initiates</h3>' + extra.map(function (e, i) {
          return '<input class="input nl-xt" maxlength="120" placeholder="Section heading" value="' + esc(e.title) + '"><textarea class="input nl-xb" rows="3" maxlength="4000" placeholder="Text (blank line = new paragraph, - for a list)">' + esc(e.body) + '</textarea>'; }).join('') : '') +
        '<p class="small muted">Formatting: blank line = new paragraph, lines starting with “- ” make a list, **bold**, [link text](https://…).</p>' +
        '<p class="error" id="nlErr"></p><div class="actions"><button class="btn btn-ghost danger" id="nlDel" type="button">Remove draft</button><button class="btn btn-ghost" id="nlRebuild" type="button">Start over</button>' +
        '<button class="btn btn-soft" type="submit">Save and preview</button><button class="btn btn-primary" id="nlPub" type="button">Publish</button></div>' +
        '<p class="small muted" style="margin-top:10px">To send it by email (iContact or similar): save, then <button class="btn btn-ghost btn-sm" id="nlHtml" type="button">⬇ Download HTML</button> and import the file as a new message. Your email service adds the unsubscribe link.</p></form>';
      app.innerHTML = '<p class="crumbs"><a href="#newsletter">‹ Newsletter</a></p><div class="sec-head page-head"><h1>' + esc(x.title) + '</h1><span class="tag' + (pub ? ' gold' : '') + '">' + (pub ? 'Published' : 'Draft') + ' · ' + (x.version === 'initiate' ? 'Initiates’ edition' : 'Everyone') + '</span></div>' +
        '<div class="nl-edit">' + editor + '<div class="nl-preview"><div class="card" style="padding:10px 14px"><b>Preview</b> <span class="small muted">' + (pub ? 'as published' : 'with the events and items as they are now; saved changes show here') + '</span></div>' +
        window.NL.render(x.preview, { site: SITE, api: S.CFG.apiBase }) + '</div></div>';
      // The email version: one HTML file with built-in styles, for iContact or any email service (what's saved now)
      $('nlHtml').onclick = function () {
        var html = window.NL.email(x.preview, { site: SITE, api: S.CFG.apiBase, title: x.title, url: SITE + '/newsletter/?id=' + encodeURIComponent(x.id) });
        saveFile('sosmn-newsletter-' + x.week + (x.version === 'initiate' ? '-initiates' : '') + '.html', html, 'text/html;charset=utf-8');
        toast(pub ? 'Downloaded.' : 'Downloaded the saved draft. The “Read online” link works once it’s published.');
      };
      if (pub) { $('nlUnpub').onclick = function () { if (window.confirm('Unpublish this issue? It disappears from sosmn.org and the archive until you publish it again.')) act('unpublish'); }; return; }
      function collect() {
        var vals = function (k) { return [].map.call(app.querySelectorAll('input[name="nc_' + k + '"]:checked'), function (c) { return c.value; }); };
        // Exactly the default ticks = automatic (events added to the calendar later are picked up until you publish)
        var all = function (k, list) { var v = vals(k), d = list.filter(function (e) { return e.auto; }).map(function (e) { return e.id; });
          return v.length === d.length && d.every(function (id) { return v.indexOf(id) >= 0; }) ? null : v; };
        var plan = { note: { title: $('nlNoteT').value, body: $('nlNoteB').value }, events: all('events', o.events), saveDate: all('saveDate', o.saveDate), news: vals('news'),
          quote: $('np_quote').value, article: $('np_article').value, video: $('np_video').value, challenge: $('np_challenge').value, tipMain: $('np_tipMain').value,
          copilot: $('nlCop').checked, tipCopilot: $('np_tipCopilot').value, banner: $('nlBan').value.trim(), tips: vals('tips').slice(0, 4), extra: [] };
        if (x.version === 'initiate') { var t = app.querySelectorAll('.nl-xt'), b = app.querySelectorAll('.nl-xb'); for (var i = 0; i < t.length; i++) plan.extra.push({ title: t[i].value, body: b[i].value }); }
        return { title: $('nlTitle').value, plan: plan };
      }
      function save() { return S.api('PATCH', '/api/admin/newsletters/' + encodeURIComponent(x.id), collect()); }
      function act(a) { return S.api('POST', '/api/admin/newsletters/' + encodeURIComponent(x.id) + '/' + a).then(function () { toast(a === 'publish' ? 'Published. It’s on sosmn.org and in Copilot now.' : a === 'unpublish' ? 'Unpublished.' : 'Started over with fresh picks.'); drawNewsletter(x.id); }); }
      $('nlCop').onchange = function () { $('nlCopBox').hidden = !this.checked; };
      picField('nlBan', 'nlBanFile', 'nlBanPrev', 'nlBanMsg', null, 1600);
      $('nlF').onsubmit = function (ev) { ev.preventDefault(); save().then(function () { toast('Saved.'); drawNewsletter(x.id); }).catch(function (e) { $('nlErr').textContent = e.message; }); };
      $('nlPub').onclick = function () {
        if (!window.confirm('Publish “' + $('nlTitle').value + '”? ' + (x.version === 'initiate' ? 'Initiates will see it in Copilot and on sosmn.org.' : 'Everyone will see it on sosmn.org and in Copilot.'))) return;
        save().then(function () { return act('publish'); }).catch(function (e) { $('nlErr').textContent = e.message; });
      };
      $('nlRebuild').onclick = function () { if (window.confirm('Replace your picks and note with fresh automatic picks?')) act('rebuild').catch(function (e) { $('nlErr').textContent = e.message; }); };
      $('nlDel').onclick = function () { if (window.confirm('Remove this draft?')) S.api('DELETE', '/api/admin/newsletters/' + encodeURIComponent(x.id)).then(function () { location.hash = '#newsletter'; }).catch(function (e) { $('nlErr').textContent = e.message; }); };
    }).catch(fail);
  }

  /* ---------- News stories (new ones, and the old site's archive) ---------- */
  var NEWS_CATS = ['Center News', 'Talks & Retreats', 'Youth & Family', 'Peace Fest', 'Interfaith', 'Celebrations', 'Press'];
  var newsShow = 'all', newsQ = '';
  function drawNews() {
    loading();
    S.api('GET', '/api/admin/news').then(function (j) {
      var all = j.news, need = all.filter(function (x) { return x.review === 'needs_review'; }).length;
      var l = all.filter(function (x) {
        return (newsShow === 'all' || (newsShow === 'review' ? x.review === 'needs_review' : newsShow === 'draft' ? x.status === 'draft' : true)) &&
          (!newsQ || (x.title + ' ' + x.summary + ' ' + x.category).toLowerCase().indexOf(newsQ) >= 0);
      });
      var th = function (x) { return x.photos[0] ? picUrl(x.photos[0].id, true) : x.thumb ? (/^\//.test(x.thumb) ? SITE + x.thumb : x.thumb) : ''; };
      app.innerHTML = '<div class="sec-head page-head"><h1>News</h1><button class="btn btn-primary btn-sm" id="nwAdd" type="button">+ Add a story</button></div>' +
        '<div class="pic-row"><div class="seg" role="group" aria-label="Show">' + [['all', 'All ' + all.length], ['review', 'Needs review ' + need], ['draft', 'Drafts']].map(function (o) {
          return '<button type="button" data-ns="' + o[0] + '" class="' + (newsShow === o[0] ? 'on' : '') + '">' + o[1] + '</button>'; }).join('') + '</div>' +
        '<input class="input" id="nwQ" type="search" placeholder="Search…" value="' + esc(newsQ) + '" style="max-width:260px"></div>' +
        '<div class="card">' + (l.length ? l.map(function (x) {
          var t = th(x);
          return '<div class="ad-row"><span class="lib-pic">' + (t ? '<img src="' + esc(t) + '" alt="" onerror="this.replaceWith(document.createTextNode(\u0027📰\u0027))">' : '<span aria-hidden="true">📰</span>') + '</span><span class="ag-main"><b>' + esc(x.title) + '</b><small>' +
            esc(x.storyDate || '') + ' · ' + esc(x.category) + (x.status === 'published' ? '' : ' · Draft') + (x.audience === 'initiate' ? ' · Initiates only' : '') + (x.kind === 'external' ? ' · link to ' + esc(x.source || 'another site') : '') + (x.legacy ? ' · from the old site' : '') + '</small></span>' +
            (x.review === 'needs_review' ? '<span class="tag gold">Needs review</span>' : '') + '<button class="btn btn-ghost btn-sm" data-nw="' + esc(x.id) + '" type="button">Edit</button></div>';
        }).join('') : '<p class="muted">Nothing here.</p>') + '</div>' +
        '<p class="small muted">Published stories appear on sosmn.org/news (newest date first) and can be picked for the newsletter. Articles from the old site keep their addresses; each starts as “Needs review” until you check it. Add historic stories with their original date. Photos are published only after you confirm the people shown agreed, and a parent agreed for any child.</p>';
      $('nwAdd').onclick = function () { editNews(null); };
      app.querySelectorAll('[data-ns]').forEach(function (b) { b.onclick = function () { newsShow = b.dataset.ns; drawNews(); }; });
      $('nwQ').oninput = function () { clearTimeout(drawNews.t); var v = this.value; drawNews.t = setTimeout(function () { newsQ = v.trim().toLowerCase(); drawNews(); setTimeout(function () { var q = $('nwQ'); if (q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }, 0); }, 400); };
      app.querySelectorAll('[data-nw]').forEach(function (b) { b.onclick = function () { editNews(all.filter(function (x) { return x.id === b.dataset.nw; })[0]); }; });
    }).catch(fail);
  }
  function editNews(x) {
    var photos = x ? x.photos.slice() : [], html = x && x.format === 'html', related = x && x.related ? x.related.slice() : [];
    var today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
    function photoRows() {
      return photos.map(function (ph, i) { return '<div class="ad-row"><img src="' + esc(picUrl(ph.id, true)) + '" alt="" width="64" height="64" style="object-fit:cover;border-radius:8px"><input class="input nw-cap" data-i="' + i + '" maxlength="200" placeholder="Caption (optional)" value="' + esc(ph.caption || '') + '"><button class="btn btn-ghost btn-sm" data-prm="' + i + '" type="button">Remove</button></div>'; }).join('');
    }
    var ext = x && x.kind === 'external';
    sheet('<h2 class="sheet-title">' + (x ? 'Edit story' : 'New story') + '</h2>' + (x && x.legacy ? '<p class="small muted">From the old website. Its address stays the same: <a href="' + SITE + esc(x.link) + '" target="_blank" rel="noopener">' + esc(x.link) + ' ↗</a></p>' : x && x.status === 'published' && !ext ? '<p class="small"><a href="' + SITE + esc(x.link) + '" target="_blank" rel="noopener">View on sosmn.org ↗</a></p>' : '') +
      '<form id="nwF"><label class="field" for="nwT">Title</label><input class="input" id="nwT" maxlength="160" required value="' + esc(x ? x.title : '') + '">' +
      '<div class="grid2"><div><label class="field" for="nwD">Date of the story</label><input class="input" id="nwD" type="date" required value="' + esc(x && x.storyDate || today) + '"></div>' +
      '<div><label class="field" for="nwC">Topic</label><select class="input" id="nwC">' + NEWS_CATS.map(function (c) { return '<option' + ((x ? x.category : 'Center News') === c ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select></div></div>' +
      (x && x.legacy ? '' : '<label class="check"><input type="checkbox" id="nwExt"' + (ext ? ' checked' : '') + '> This is a link to a story on another website (press coverage, a PDF…)</label>') +
      '<div id="nwExtBox"' + (ext ? '' : ' hidden') + '><div class="grid2"><div><label class="field" for="nwU">Link</label><input class="input" id="nwU" type="url" placeholder="https://" value="' + esc(x ? x.url : '') + '"></div>' +
      '<div><label class="field" for="nwSrc">Published by</label><input class="input" id="nwSrc" maxlength="120" placeholder="e.g. Star Tribune" value="' + esc(x ? x.source : '') + '"></div></div></div>' +
      '<label class="field" for="nwS">Short summary (one or two sentences, shown on the News list)</label><textarea class="input" id="nwS" rows="2" maxlength="400">' + esc(x ? x.summary : '') + '</textarea>' +
      '<div id="nwBodyBox"' + (ext ? ' hidden' : '') + '><label class="field" for="nwB">' + (html ? 'The article (HTML from the old site: edit the words between the &lt;tags&gt;)' : 'The story (optional)') + '</label><textarea class="input' + (html ? ' mono' : '') + '" id="nwB" rows="' + (html ? 16 : 8) + '" maxlength="80000">' + esc(x ? x.body : '') + '</textarea>' +
      (html ? '' : '<p class="small muted">Blank line = new paragraph, “- ” = list, **bold**, [link text](https://…).</p>') +
      (related.length ? '<h3 class="h-sm">Related pages (“More from this event”)</h3>' + related.map(function (r, i) { return '<fieldset class="nl-intro-edit"><legend>' + (i + 1) + '</legend><input class="input nw-rt" data-i="' + i + '" maxlength="200" value="' + esc(r.title) + '"><textarea class="input mono nw-rb" data-i="' + i + '" rows="6">' + esc(r.body) + '</textarea></fieldset>'; }).join('') : '') +
      '</div>' +
      '<label class="field" for="nwTh">Picture on the News list (optional)</label><input class="input" id="nwTh" type="text" inputmode="url" placeholder="https:// or /news/media/…" value="' + esc(x ? x.thumb : '') + '">' +
      '<div class="pic-row"><label class="btn btn-soft btn-sm">⬆ Upload a picture<input type="file" accept="image/*" id="nwThF" hidden></label><span class="small muted" id="nwThM"></span></div><div class="pic-prev" id="nwThP"></div>' +
      '<label class="field">Photos (up to 12)</label><div id="nwPh">' + photoRows() + '</div><div class="pic-row"><label class="btn btn-soft btn-sm">⬆ Add photos<input type="file" accept="image/*" multiple id="nwFile" hidden></label><span class="small muted" id="nwMsg"></span></div>' +
      '<label class="check"><input type="checkbox" id="nwOk"' + (x && x.photoConsent ? ' checked' : '') + '> The people shown agreed to be photographed and shared, and a parent agreed for any child.</label>' +
      forSelect('nwFor', x && x.audience, ['all', 'initiate']) +
      '<label class="check"><input type="checkbox" id="nwRev"' + (!x || x.review !== 'needs_review' ? ' checked' : '') + '> Reviewed: the facts, names, dates and wording are checked</label>' +
      '<label class="check"><input type="checkbox" id="nwPub"' + (x && x.status === 'published' ? ' checked' : '') + '> Published: show it on sosmn.org</label>' +
      '<p class="error" id="nwErr"></p><div class="actions">' + (x ? '<button class="btn btn-ghost danger" id="nwDel" type="button">Remove</button>' : '') + '<button class="btn btn-ghost" data-close type="button">Cancel</button><button class="btn btn-primary" type="submit">Save</button></div></form>');
    picField('nwTh', 'nwThF', 'nwThP', 'nwThM', null);
    if ($('nwExt')) $('nwExt').onchange = function () { $('nwExtBox').hidden = !this.checked; $('nwBodyBox').hidden = this.checked; };
    function bindPhotos() {
      $('nwPh').querySelectorAll('[data-prm]').forEach(function (b) { b.onclick = function () { readCaps(); photos.splice(Number(b.dataset.prm), 1); $('nwPh').innerHTML = photoRows(); bindPhotos(); }; });
    }
    function readCaps() { $('nwPh').querySelectorAll('.nw-cap').forEach(function (c) { photos[Number(c.dataset.i)].caption = c.value; }); }
    bindPhotos();
    $('nwFile').onchange = function () {
      var files = [].slice.call(this.files || []).slice(0, 12 - photos.length); if (!files.length) return;
      readCaps(); $('nwMsg').textContent = 'Uploading ' + files.length + '…';
      files.reduce(function (pr, f) { return pr.then(function () { return uploadPicture(f).then(function (id) { photos.push({ id: id, caption: '' }); }); }); }, Promise.resolve())
        .then(function () { $('nwMsg').textContent = 'Uploaded.'; }, function (e) { $('nwMsg').textContent = e.message; })
        .then(function () { $('nwPh').innerHTML = photoRows(); bindPhotos(); });
    };
    if ($('nwDel')) $('nwDel').onclick = function () { if (window.confirm(x.legacy ? 'Remove this old-site article? Its page will say it isn’t available. (To hide it for now, untick Published instead.)' : 'Remove this story?')) S.api('DELETE', '/api/admin/news/' + x.id).then(function () { closeSheet(); drawNews(); }).catch(function (e) { $('nwErr').textContent = e.message; }); };
    $('nwF').onsubmit = function (ev) {
      ev.preventDefault(); readCaps();
      var isExt = $('nwExt') ? $('nwExt').checked : ext;
      var b = { title: $('nwT').value, storyDate: $('nwD').value, category: $('nwC').value, summary: $('nwS').value, body: $('nwB').value, thumb: $('nwTh').value.trim(), photos: photos, photoConsent: $('nwOk').checked,
        audience: $('nwFor').value, review: $('nwRev').checked ? 'reviewed' : 'needs_review', status: $('nwPub').checked ? 'published' : 'draft' };
      if (!(x && x.legacy)) { b.kind = isExt ? 'external' : 'story'; b.url = $('nwU').value.trim(); b.source = $('nwSrc').value; }
      if (related.length) b.related = related.map(function (r, i) { return { anchor: r.anchor, title: app.ownerDocument.querySelector('.nw-rt[data-i="' + i + '"]').value, body: app.ownerDocument.querySelector('.nw-rb[data-i="' + i + '"]').value }; });
      S.api(x ? 'PATCH' : 'POST', '/api/admin/news' + (x ? '/' + x.id : ''), b).then(function () { closeSheet(); toast('Saved.'); drawNews(); }).catch(function (e) { $('nwErr').textContent = e.message; });
    };
  }

  /* ---------- Quotes & tips ---------- */
  function drawQuotes(sub) {
    loading();
    var tips = sub === 'tips';
    S.api('GET', '/api/admin/' + (tips ? 'tips' : 'quotes')).then(function (j) {
      var list = tips ? j.tips : j.quotes;
      app.innerHTML = '<div class="sec-head page-head"><h1>Quotes &amp; tips</h1><button class="btn btn-primary btn-sm" id="qtAdd" type="button">+ Add ' + (tips ? 'a tip' : 'a quote') + '</button></div>' +
        '<div class="seg" role="group" aria-label="Show"><a href="#quotes/quotes" class="' + (tips ? '' : 'on') + '">Quotes</a><a href="#quotes/tips" class="' + (tips ? 'on' : '') + '">Tips</a></div>' +
        '<p class="small muted">' + (tips ? 'Tips about sosmn.org and Copilot. One is explained in detail in each issue; two more appear as one-liners.' :
          'Short quotes only (60 words at most), each with its source: the book, talk or page it comes from. The newsletter uses Sant Rajinder Singh Ji Maharaj’s quotes.') + '</p>' +
        (tips ? [['site', 'Tips about sosmn.org', 'For the newsletter’s Tips section and the website’s Tip of the day.'], ['copilot', 'Tips about Meditation Copilot', 'For the newsletter’s Meditation Copilot section.']] : [[null, '', '']]).map(function (g) {
          var l = list.map(function (x, i) { return { x: x, i: i }; }).filter(function (y) { return !g[0] || (g[0] === 'copilot') === (y.x.app === 'copilot'); });
          return '<div class="card" style="margin-top:12px">' + (g[1] ? '<h2>' + g[1] + ' <span class="muted small">(' + l.length + ')</span></h2><p class="small muted">' + g[2] + '</p>' : '') + (l.length ? l.map(function (y) {
            var x = y.x;
            return '<div class="ad-row"><span class="ag-main"><b>' + esc(tips ? x.title : '“' + cut(x.text, 140) + '”') + '</b><small>' + esc(tips ? cut(x.short, 110) : x.author + ' · ' + x.source) + '</small></span>' +
              (x.audience !== 'all' ? '<span class="tag">' + esc(FOR[x.audience]) + '</span>' : '') + (x.active ? '' : '<span class="tag">Paused</span>') + '<button class="btn btn-ghost btn-sm" data-qe="' + y.i + '" type="button">Edit</button></div>';
          }).join('') : '<p class="muted">Nothing here yet.</p>') + '</div>';
        }).join('');
      $('qtAdd').onclick = function () { (tips ? editTip : editQuote)(null); };
      app.querySelectorAll('[data-qe]').forEach(function (b) { b.onclick = function () { (tips ? editTip : editQuote)(list[Number(b.dataset.qe)]); }; });
    }).catch(fail);
  }
  function saveItem(kind, x, b, back) {
    S.api(x ? 'PATCH' : 'POST', '/api/admin/' + kind + (x ? '/' + x.id : ''), b).then(function () { closeSheet(); toast('Saved.'); drawQuotes(back); }).catch(function (e) { $('qErr').textContent = e.message; });
  }
  function delItem(kind, x, back) { if (window.confirm('Remove it? Published newsletters keep their copy.')) S.api('DELETE', '/api/admin/' + kind + '/' + x.id).then(function () { closeSheet(); drawQuotes(back); }).catch(function (e) { $('qErr').textContent = e.message; }); }
  function editQuote(x) {
    sheet('<h2 class="sheet-title">' + (x ? 'Edit quote' : 'New quote') + '</h2><form id="qF"><label class="field" for="qT">Quote (exactly as published)</label><textarea class="input" id="qT" rows="4" maxlength="400" required>' + esc(x ? x.text : '') + '</textarea>' +
      '<label class="field" for="qA">Author</label><input class="input" id="qA" maxlength="120" value="' + esc(x ? x.author : 'Sant Rajinder Singh Ji Maharaj') + '">' +
      '<label class="field" for="qS">Source (book and page, talk, or web page)</label><input class="input" id="qS" maxlength="200" required value="' + esc(x ? x.source : '') + '">' +
      forSelect('qFor', x && x.audience) + '<label class="check"><input type="checkbox" id="qOn"' + (!x || x.active ? ' checked' : '') + '> Active: may be picked</label>' +
      '<p class="error" id="qErr"></p><div class="actions">' + (x ? '<button class="btn btn-ghost danger" id="qDel" type="button">Remove</button>' : '') + '<button class="btn btn-ghost" data-close type="button">Cancel</button><button class="btn btn-primary" type="submit">Save</button></div></form>');
    if ($('qDel')) $('qDel').onclick = function () { delItem('quotes', x, 'quotes'); };
    $('qF').onsubmit = function (ev) { ev.preventDefault(); saveItem('quotes', x, { text: $('qT').value, author: $('qA').value, source: $('qS').value, audience: $('qFor').value, active: $('qOn').checked }, 'quotes'); };
  }
  function editTip(x) {
    sheet('<h2 class="sheet-title">' + (x ? 'Edit tip' : 'New tip') + '</h2><form id="qF"><label class="field" for="tT">Title</label><input class="input" id="tT" maxlength="120" required value="' + esc(x ? x.title : '') + '">' +
      '<label class="field" for="tS">One line</label><input class="input" id="tS" maxlength="240" required value="' + esc(x ? x.short : '') + '">' +
      '<label class="field" for="tD">Explained in detail (when it’s the tip of the week)</label><textarea class="input" id="tD" rows="7" maxlength="3000">' + esc(x ? x.detail : '') + '</textarea>' +
      '<div class="grid2"><div><label class="field" for="tApp">About</label><select class="input" id="tApp"><option value="site"' + (x && x.app === 'copilot' ? '' : ' selected') + '>sosmn.org</option><option value="copilot"' + (x && x.app === 'copilot' ? ' selected' : '') + '>Meditation Copilot</option></select></div>' +
      '<div><label class="field" for="tL">Link (e.g. /calendar/ or /copilot/#timer)</label><input class="input" id="tL" maxlength="400" value="' + esc(x ? x.link : '') + '"></div></div>' +
      '<div class="grid2"><div>' + forSelect('tFor', x && x.audience) + '</div><div><label class="field" for="tP">Order</label><input class="input" id="tP" type="number" min="0" max="10000" value="' + (x ? x.priority : 100) + '"></div></div>' +
      '<label class="check"><input type="checkbox" id="tOn"' + (!x || x.active ? ' checked' : '') + '> Active: may be picked</label>' +
      '<p class="error" id="qErr"></p><div class="actions">' + (x ? '<button class="btn btn-ghost danger" id="qDel" type="button">Remove</button>' : '') + '<button class="btn btn-ghost" data-close type="button">Cancel</button><button class="btn btn-primary" type="submit">Save</button></div></form>');
    if ($('qDel')) $('qDel').onclick = function () { delItem('tips', x, 'tips'); };
    $('qF').onsubmit = function (ev) { ev.preventDefault(); saveItem('tips', x, { title: $('tT').value, short: $('tS').value, detail: $('tD').value, app: $('tApp').value, link: $('tL').value.trim(), audience: $('tFor').value, priority: Number($('tP').value || 100), active: $('tOn').checked }, 'tips'); };
  }

  /* ---------- Seva (Seva Coordinator and admins): set-up of teams, people, job roles, trainings and task templates ---------- */
  var SV_KIND = { inreach: 'Inreach', outreach: 'Outreach', team: 'Team' }, SV_ROLE = { tc: 'Coordinator', tm: 'Member', th: 'Helper' };
  var SV_OPEN = { open: 'Open to new members', invite: 'By invitation only', full: 'Full for now' };
  var SV_EVERY = ['daily', 'weekly', 'monthly', 'quarterly', 'yearly'];
  function svIso(ms) { return new Date(ms).toLocaleDateString('en-CA', { timeZone: 'America/Chicago' }); }
  function svMin(m) { m = Number(m) || 0; return m >= 60 ? (Math.round(m / 6) / 10) + ' h' : m + ' min'; }
  // Find a person (name or email); the Seva Coordinator sees full emails
  function svPicker(elId, onPick) {
    var el = $(elId); el.innerHTML = '<input class="input" type="search" placeholder="Type a name or email…" autocomplete="off"><div class="sv-found"></div>';
    var inp = el.firstChild, out = el.lastChild, t;
    inp.oninput = function () {
      clearTimeout(t); var q = inp.value.trim(); onPick(null); if (q.length < 2) { out.innerHTML = ''; return; }
      t = setTimeout(function () {
        S.api('GET', '/api/seva/people?q=' + encodeURIComponent(q)).then(function (j) {
          out.innerHTML = j.people.length ? j.people.map(function (p, i) {
            return '<button type="button" class="sv-pick" data-i="' + i + '"><b>' + esc(p.name || '(no name)') + '</b> <small>' + esc(p.email || '') + (p.initiate ? ' · initiate' : '') + (p.signedIn === false ? ' · never signed in' : '') + (p.teams ? ' · on ' + p.teams + ' team' + (p.teams === 1 ? '' : 's') : '') + '</small></button>';
          }).join('') + '<button type="button" class="btn btn-ghost btn-sm sv-addmail">Not here? Add someone by email</button>' : '<p class="small muted">Nobody found.</p><button type="button" class="btn btn-soft btn-sm sv-addmail">Add someone by email</button>';
          out.querySelectorAll('.sv-pick').forEach(function (b) { b.onclick = function () { var p = j.people[Number(b.dataset.i)]; out.innerHTML = ''; inp.value = p.name; onPick(p); }; });
          // Add someone who hasn't signed in yet: they show as "Never signed in" until they sign in with that email
          out.querySelector('.sv-addmail').onclick = function () {
            var isMail = /@/.test(q);
            out.innerHTML = '<div class="sv-new"><p class="small muted">They’ll show as <b>Never signed in</b> until they sign in to sosmn.org with this email. A Comms Admin confirms their status (Satsangi / Initiate) in People.</p>' +
              '<div class="pic-row"><input class="input" placeholder="Name" maxlength="80" value="' + esc(isMail ? '' : q) + '"><input class="input" type="email" placeholder="Email" value="' + esc(isMail ? q : '') + '">' +
              '<button class="btn btn-soft btn-sm" type="button">Add</button></div><p class="error"></p></div>';
            var f = out.querySelectorAll('input');
            out.querySelector('button').onclick = function () {
              S.api('POST', '/api/seva/people', { name: f[0].value, email: f[1].value }).then(function (r) {
                out.innerHTML = '<p class="small">' + (r.added ? 'Added ' : 'Found ') + '<b>' + esc(r.person.name) + '</b>. Now press the button below.</p>'; inp.value = r.person.name; onPick(r.person);
              }).catch(function (e) { out.querySelector('.error').textContent = e.message; });
            };
          };
        }).catch(function (x) { out.innerHTML = '<p class="small">' + esc(x.message) + '</p>'; });
      }, 300);
    };
  }
  // A seva action that may need an exception: if the server explains why not, offer to go ahead with a reason
  // undo: called when it didn't happen (e.g. to put a dropdown back)
  function svTry(method, path, body, done, undo) {
    undo = undo || function () {};
    S.api(method, path, body).then(done).catch(function (x) {
      if (/add a reason/i.test(x.message)) {
        var why = window.prompt(x.message.replace(/ ?(To make an exception, add a reason\.|Add a reason to add someone anyway\.)/, '') + '\n\nTo make an exception, write the reason (it’s kept in Activity):', '');
        if (why && why.trim()) { body.override = why.trim(); S.api(method, path, body).then(done).catch(function (y) { toast(y.message, 6000); undo(); }); } else undo();
      } else { toast(x.message, 6000); undo(); }
    });
  }
  function drawSeva(sub) {
    sub = sub || 'teams'; loading();
    var seg = '<div class="seg" role="group" aria-label="Show">' + [['teams', 'Teams'], ['people', 'People'], ['settings', 'Settings']].map(function (o) {
      return '<a href="#seva/' + o[0] + '" class="' + (sub === o[0] ? 'on' : '') + '">' + o[1] + '</a>'; }).join('') + '</div>';
    var head = '<div class="sec-head page-head"><h1>Seva</h1><a class="btn btn-ghost btn-sm" href="' + SITE + '/seva/" target="_blank" rel="noopener">Seva Portal ↗</a></div>' + seg;
    if (sub === 'people') return S.api('GET', '/api/seva/people/all').then(function (P) { svPeople(head, P); }).catch(fail);
    if (sub === 'settings') return Promise.all([S.api('GET', '/api/seva/settings'), S.api('GET', '/api/seva/people/all'), S.api('GET', '/api/seva/teams?all=1')]).then(function (r) { svSettings(head, r[0], r[1], r[2]); }).catch(fail);
    S.api('GET', '/api/seva/teams?all=1').then(function (all) {
      if (location.hash && location.hash.indexOf('#seva') !== 0) return;   // they've moved on meanwhile
      var sec = [{ id: null, name: 'Center' }].concat(all.satsangs);
      app.innerHTML = head + '<div class="card" style="margin-top:12px">' + sec.map(function (g) {
        var l = all.teams.filter(function (t) { return (t.satsangId || null) === g.id; });
        return '<h3 class="h-sm" style="margin-top:12px">' + esc(g.name) + (g.active === false ? ' <span class="tag">Paused</span>' : '') + '</h3>' + (l.length ? l.map(function (t) {
          return '<a class="ad-row" href="#sv/' + encodeURIComponent(t.id) + '" style="text-decoration:none;color:inherit"><span class="ag-main"><b>' + esc(t.name) + '</b><small>' +
            t.members + ' on the team · ' + (t.coordinators.length ? 'Coordinator: ' + esc(t.coordinators.join(', ')) : '<b>no coordinator</b>') + (t.interested ? ' · ' + t.interested + ' would like to help' : '') + '</small></span>' +
            (t.initiateOnly ? '<span class="tag lv lv-initiate">Initiates only</span>' : '') + (t.openStatus !== 'open' ? '<span class="tag">' + esc(SV_OPEN[t.openStatus]) + '</span>' : '') + (t.active ? '' : '<span class="tag">Paused</span>') + '</a>';
        }).join('') : '<p class="small muted">No teams.</p>');
      }).join('') + '</div>' +
        '<form class="card" id="svNew"><h2>Add a team</h2><div class="grid2"><div><label class="field" for="svNN">Name</label><input class="input" id="svNN" maxlength="80" required></div>' +
        '<div><label class="field" for="svNS">Belongs to</label><select class="input" id="svNS"><option value="">Center</option>' + all.satsangs.map(function (x) { return '<option value="' + esc(x.id) + '">' + esc(x.name) + '</option>'; }).join('') + '</select></div></div>' +
        '<div class="actions" style="justify-content:flex-start"><button class="btn btn-primary btn-sm" type="submit">Add team</button></div></form>';
      $('svNew').onsubmit = function (ev) { ev.preventDefault(); S.api('POST', '/api/seva/teams', { name: $('svNN').value, satsangId: $('svNS').value, kind: 'team' }).then(function (j) { location.hash = '#sv/' + encodeURIComponent(j.id); }).catch(function (x) { toast(x.message); }); };
    }).catch(fail);
  }
  function svPeople(head, P) {
    app.innerHTML = head + '<div class="card" style="margin-top:12px"><h2>Everyone in seva (' + P.people.length + ')</h2><input class="input" id="svPQ" type="search" placeholder="Search…"><div id="svPL"></div></div>';
    var draw = function () {
      var q = ($('svPQ').value || '').toLowerCase();
      $('svPL').innerHTML = P.people.filter(function (p) { return !q || (p.name + ' ' + p.email).toLowerCase().indexOf(q) >= 0; }).map(function (p) {
        var mem = p.teams.filter(function (x) { return x.role !== 'th'; }).length;
        return '<div class="ad-row"><span class="ag-main"><b>' + esc(p.name) + '</b>' + (p.signedIn === false ? ' <span class="tag warn">Never signed in</span>' : '') + '<small>' + esc(p.email || '') + (p.phone ? ' · ' + esc(p.phone) : '') + ' · ' + mem + ' of ' + p.maxMember + ' as member · ' + p.teams.length + ' of ' + p.maxTotal + ' in all</small>' +
          (p.teams.length ? '<small>' + p.teams.map(function (x) { return '<a href="#sv/' + encodeURIComponent(x.id) + '">' + esc(x.name) + '</a> (' + SV_ROLE[x.role] + (x.roleName ? ', ' + esc(x.roleName) : '') + ')'; }).join(' · ') + '</small>' : '<small>Sevadar, not on a team now</small>') +
          (p.exception ? '<small>Exception ' + p.maxMember + ' / ' + p.maxTotal + ': ' + esc(p.exception) + '</small>' : '') + '</span>' +
          '<button class="btn btn-ghost btn-sm" type="button" data-lim="' + esc(p.userId) + '">Exception</button><button class="btn btn-ghost btn-sm danger" type="button" data-ret="' + esc(p.userId) + '">Remove from all seva</button></div>';
      }).join('') || '<p class="muted">Nobody yet.</p>';
      $('svPL').querySelectorAll('[data-lim]').forEach(function (b) {
        b.onclick = function () {
          var p = P.people.filter(function (x) { return x.userId === b.dataset.lim; })[0];
          var v = window.prompt('Most teams for ' + p.name + ', as "member / in all" (usually 3 / 5):', p.maxMember + ' / ' + p.maxTotal); if (!v) return;
          var n = v.split('/').map(function (x) { return Number(x.trim()); }), note = window.prompt('Why? (kept with the exception)', p.exception || ''); if (!note) return;
          S.api('PUT', '/api/seva/people/' + encodeURIComponent(p.userId) + '/limits', { maxMember: n[0], maxTotal: n[1] || n[0] + 2, note: note }).then(function () { toast('Saved.'); drawSeva('people'); }).catch(function (x) { toast(x.message); });
        };
      });
      $('svPL').querySelectorAll('[data-ret]').forEach(function (b) {
        b.onclick = function () {
          var p = P.people.filter(function (x) { return x.userId === b.dataset.ret; })[0];
          var note = window.prompt('Remove ' + p.name + ' from every seva team? They will no longer be a sevadar. Please write why.', ''); if (!note) return;
          S.api('POST', '/api/seva/people/' + encodeURIComponent(p.userId) + '/retire', { note: note }).then(function () { toast('Done.'); drawSeva('people'); }).catch(function (x) { toast(x.message); });
        };
      });
    };
    $('svPQ').oninput = draw; draw();
  }
  function svSettings(head, st, P, all) {
    app.innerHTML = head + '<form class="card" id="svRootF" style="margin-top:12px"><h2>Documents</h2><p class="small muted">All seva documents live under one root folder, with a subfolder for each team (named like the team). Create the subfolders in OneDrive / SharePoint, share each with its team (specific people, never “Anyone with the link”), and paste each team’s folder link into the team. Until then, a team shows the root folder.</p>' +
      '<label class="field" for="svRoot">Root folder link</label><input class="input" id="svRoot" type="url" value="' + esc(st.rootFolder || '') + '">' +
      '<div class="actions" style="justify-content:flex-start"><button class="btn btn-primary btn-sm" type="submit">Save</button>' + (st.rootFolder ? '<a class="btn btn-ghost btn-sm" href="' + esc(st.rootFolder) + '" target="_blank" rel="noopener">Open ↗</a>' : '') + '</div>' +
      '<p class="small"><b>Subfolder names:</b> ' + all.teams.map(function (t) { return esc(t.name) + (t.folderUrl ? ' ✓' : ''); }).join(' · ') + '</p></form>' +
      '<div class="card"><h2>Satsang groups</h2><p class="small muted">Teams belong to the center or to a satsang group, so reports can show seva per satsang.</p>' + all.satsangs.map(function (x) {
        return '<div class="ad-row"><span class="ag-main"><b>' + esc(x.name) + '</b>' + (x.active ? '' : '<small>Paused</small>') + '</span><button class="btn btn-ghost btn-sm" type="button" data-sren="' + esc(x.id) + '">Rename</button>' +
          '<button class="btn btn-ghost btn-sm" type="button" data-sact="' + esc(x.id) + '" data-on="' + (x.active ? 0 : 1) + '">' + (x.active ? 'Pause' : 'Restart') + '</button></div>';
      }).join('') + '<button class="btn btn-soft btn-sm" type="button" id="svSAdd">+ Add a satsang group</button></div>' +
      (P.canAppoint ? '<div class="card"><h2>Seva Coordinators</h2><p class="small muted">They see only the Seva tab here, and run seva day to day.</p>' + P.coordinators.map(function (x) {
        return '<div class="ad-row"><span class="ag-main"><b>' + esc(x.name || x.email) + '</b><small>' + esc(x.email) + '</small></span><button class="btn btn-ghost btn-sm danger" type="button" data-unco="' + esc(x.email) + '">Remove</button></div>';
      }).join('') + '<form id="svCoF" class="pic-row"><input class="input" id="svCoE" type="email" placeholder="Their sign-in email" required style="max-width:320px"><button class="btn btn-soft btn-sm" type="submit">Add</button></form></div>' : '');
    var err = function (x) { toast(x.message); }, again = function () { drawSeva('settings'); };
    $('svRootF').onsubmit = function (ev) { ev.preventDefault(); S.api('PUT', '/api/seva/settings', { rootFolder: $('svRoot').value.trim() }).then(function () { toast('Saved.'); again(); }).catch(err); };
    $('svSAdd').onclick = function () { var n = window.prompt('Name (e.g. Hindi Satsang)'); if (n) S.api('POST', '/api/seva/satsangs', { name: n }).then(again).catch(err); };
    app.querySelectorAll('[data-sren]').forEach(function (b) { b.onclick = function () { var n = window.prompt('New name'); if (n) S.api('PATCH', '/api/seva/satsangs/' + b.dataset.sren, { name: n }).then(again).catch(err); }; });
    app.querySelectorAll('[data-sact]').forEach(function (b) { b.onclick = function () { S.api('PATCH', '/api/seva/satsangs/' + b.dataset.sact, { active: b.dataset.on === '1' }).then(again).catch(err); }; });
    if ($('svCoF')) {
      $('svCoF').onsubmit = function (ev) { ev.preventDefault(); S.api('POST', '/api/seva/coordinators', { email: $('svCoE').value }).then(function () { toast('Added.'); again(); }).catch(err); };
      app.querySelectorAll('[data-unco]').forEach(function (b) { b.onclick = function () { if (window.confirm('Remove ' + b.dataset.unco + ' as Seva Coordinator?')) S.api('DELETE', '/api/seva/coordinators/' + encodeURIComponent(b.dataset.unco)).then(again).catch(err); }; });
    }
  }

  /* ---------- One seva team ---------- */
  function drawSevaTeam(id) {
    loading();
    Promise.all([S.api('GET', '/api/seva/teams/' + encodeURIComponent(id)), S.api('GET', '/api/seva/teams?all=1'), S.api('GET', '/api/seva/series')]).then(function (r) {
      if (location.hash.indexOf('#sv/') !== 0) return;   // they've moved on to another page meanwhile
      var j = r[0], all = r[1], series = r[2].series, t = j.team, path = '/api/seva/teams/' + encodeURIComponent(t.id);
      var tcs = j.members.filter(function (x) { return x.role === 'tc'; }), mem = j.members.filter(function (x) { return x.role === 'tm'; }), hel = j.members.filter(function (x) { return x.role === 'th'; });
      var adult = t.requirements.some(function (q) { return q.key === 'adult'; });
      var now = Date.now();
      var readyTag = function (x) {
        var parts = [];
        if (adult) parts.push('<label class="sv-ready"><input type="checkbox" data-rd="' + esc(x.userId) + '" value="adult"' + (x.ready.adult ? ' checked' : '') + '> Adult (or parent’s OK)</label>');
        t.trainings.forEach(function (tr) {
          var k = 'tr:' + tr.id, d = x.ready[k], due = d && tr.renewMonths && d.at + tr.renewMonths * 30.44 * 86400000 < now;
          parts.push('<label class="sv-ready"><input type="checkbox" data-rd="' + esc(x.userId) + '" value="' + esc(k) + '"' + (d ? ' checked' : '') + '> ' + esc(tr.name) +
            (d ? ' <small class="' + (due ? 'warn' : 'muted') + '">' + (due ? 'due for renewal' : 'done ' + esc(svIso(d.at))) + '</small>' : '') + '</label>');
        });
        return parts.length ? '<div class="sv-readies">' + parts.join('') + '</div>' : '';
      };
      var row = function (x) {
        return '<div class="ad-row sv-mrow"><span class="ag-main"><b>' + esc(x.name) + '</b> <span class="tag">' + SV_ROLE[x.role] + (x.roleName ? ' · ' + esc(x.roleName) : '') + (x.role === 'th' && x.until ? ' · until ' + esc(svIso(x.until)) : '') + '</span>' +
          (x.signedIn === false ? ' <span class="tag warn">Never signed in</span>' : '') +
          (x.role !== 'th' ? (x.acceptedAt ? ' <span class="tag ok" title="Accepted in the Seva Portal">Accepted ' + esc(svIso(x.acceptedAt)) + '</span>' : ' <span class="tag">Not accepted yet</span>') : '') +
          '<small>' + esc(x.email || '') + (x.phone ? ' · ' + esc(x.phone) : '') + '</small>' +
          (x.role !== 'th' ? '<label class="sv-start small">' + (x.startDate > svIso(Date.now()) ? 'Starts' : 'Started') + ' <input class="input sv-sel" type="date" data-start="' + esc(x.userId) + '" value="' + esc(x.startDate || '') + '" aria-label="Start date for ' + esc(x.name) + '"></label>' : '<small>since ' + esc(svIso(x.joinedAt)) + '</small>') +
          readyTag(x) + '</span>' +
          '<span class="sv-acts">' + (x.role !== 'th'
            ? '<select class="input sv-sel" data-trole="' + esc(x.userId) + '" aria-label="Team role for ' + esc(x.name) + '"><option value="tm"' + (x.role === 'tm' ? ' selected' : '') + '>Member</option><option value="tc"' + (x.role === 'tc' ? ' selected' : '') + '>Coordinator</option></select>' +
              '<select class="input sv-sel" data-jrole="' + esc(x.userId) + '" aria-label="Job role for ' + esc(x.name) + '">' + jobOpts(x) + '</select>'
            : '<button class="btn btn-ghost btn-sm" type="button" data-until="' + esc(x.userId) + '">End date</button><button class="btn btn-ghost btn-sm" type="button" data-to="tm" data-u="' + esc(x.userId) + '">Make member</button>') +
          '<button class="btn btn-ghost btn-sm danger" type="button" data-rm="' + esc(x.userId) + '">Remove</button></span></div>';
      };
      // Job roles for one person: coordinators-only roles are offered to coordinators
      var jobOpts = function (x) {
        var l = j.roles.filter(function (y) { return !y.tcOnly || x.role === 'tc' || y.name === x.roleName; });
        var known = l.some(function (y) { return y.name === x.roleName; });
        return '<option value="">No job role</option>' + l.map(function (y) { return '<option' + (y.name === x.roleName ? ' selected' : '') + '>' + esc(y.name) + '</option>'; }).join('') +
          (x.roleName && !known ? '<option selected>' + esc(x.roleName) + '</option>' : '');
      };
      var tpl = function (kind) { return (j.templates || []).filter(function (x) { return x.kind === kind; }); };
      var seriesName = function (sid) { var x = series.filter(function (y) { return y.id === sid; })[0]; return x ? x.title : 'a series that ended'; };
      var roleName = function (rid) { var x = j.roles.filter(function (y) { return y.id === rid; })[0]; return x ? x.name : ''; };
      var tplRow = function (x) {
        var when = x.kind === 'event' ? 'Every “' + esc(seriesName(x.seriesId)) + '”' + (x.offsetMin ? ' (' + (x.offsetMin < 0 ? Math.abs(x.offsetMin) + ' min before' : x.offsetMin + ' min after') + ')' : '')
          : x.kind === 'repeat' ? esc(x.every.charAt(0).toUpperCase() + x.every.slice(1)) + ' from ' + esc(x.startDate) + (x.endDate ? ' to ' + esc(x.endDate) : '') : 'On ' + esc(x.startDate);
        return '<div class="ad-row"><span class="ag-main"><b>' + esc(x.title) + '</b><small>' + when + ' · ' + x.people + ' ' + (x.people === 1 ? 'person' : 'people') + (x.roleId ? ' (' + esc(roleName(x.roleId)) + ')' : '') + ' · ' + svMin(x.minutes) + ' each' + (x.active ? '' : ' · paused') + '</small>' +
          (x.description ? '<small class="muted">' + esc(x.description) + '</small>' : '') + '</span><button class="btn btn-ghost btn-sm" type="button" data-tpl="' + esc(x.id) + '">Edit</button></div>';
      };
      var noPeople = !j.members.length;   // nobody on the team now
      app.innerHTML = '<p class="crumbs"><a href="#seva">‹ Seva</a></p><div class="sec-head page-head"><h1>' + esc(t.name) + '</h1><a class="btn btn-ghost btn-sm" href="' + SITE + '/seva/#team/' + encodeURIComponent(t.id) + '" target="_blank" rel="noopener">In the portal ↗</a></div>' +
        '<div class="grid2 top"><div>' +
        // Team details
        '<form class="card" id="svTF"><h2>Team</h2><label class="field" for="svTN">Name</label><input class="input" id="svTN" maxlength="80" value="' + esc(t.name) + '">' +
        '<label class="field" for="svTD">What this seva is about</label><textarea class="input" id="svTD" rows="3" maxlength="2000">' + esc(t.description) + '</textarea>' +
        '<div class="grid2"><div><label class="field" for="svTS">Belongs to</label><select class="input" id="svTS"><option value="">Center</option>' + all.satsangs.map(function (x) { return '<option value="' + esc(x.id) + '"' + (t.satsangId === x.id ? ' selected' : '') + '>' + esc(x.name) + '</option>'; }).join('') + '</select></div>' +
        '<div><label class="field" for="svTO">New members</label><select class="input" id="svTO">' + Object.keys(SV_OPEN).map(function (k) { return '<option value="' + k + '"' + (t.openStatus === k ? ' selected' : '') + '>' + SV_OPEN[k] + '</option>'; }).join('') + '</select></div></div>' +
        '<label class="check"><input type="checkbox" id="svTI"' + (t.initiateOnly ? ' checked' : '') + '> Initiates only (hidden from everyone else; only confirmed initiates can join)</label>' +
        '<label class="check"><input type="checkbox" id="svTA"' + (adult ? ' checked' : '') + '> Adults only (or a parent’s OK), ticked per member</label>' +
        '<label class="check"><input type="checkbox" id="svTP"' + (t.active ? ' checked' : '') + '> Active (shown in the portal)</label>' +
        '<label class="field">Required trainings (ticked per member; renewed after the months shown, 0 = never)</label><div id="svTrs">' + t.trainings.concat([{ id: '', name: '', renewMonths: 12 }]).map(function (tr) {
          return '<div class="pic-row sv-tr"><input class="input sv-trn" maxlength="80" placeholder="e.g. Food safety" value="' + esc(tr.name) + '" data-id="' + esc(tr.id) + '"><input class="input sv-trm" type="number" min="0" max="60" value="' + tr.renewMonths + '" style="max-width:90px" aria-label="Renew every (months)"> months</div>';
        }).join('') + '</div><button class="btn btn-ghost btn-sm" type="button" id="svTrAdd">+ Another training</button>' +
        '<label class="field" for="svTF2">Team folder (its subfolder in the seva documents folder)</label><input class="input" id="svTF2" type="url" placeholder="Paste the link to the “' + esc(t.name) + '” folder" value="' + esc(t.folderUrl) + '">' +
        (!t.folderUrl && j.rootFolder ? '<p class="small muted">Until it’s set, the team sees the <a href="' + esc(j.rootFolder) + '" target="_blank" rel="noopener">root folder ↗</a>. Create a subfolder named “' + esc(t.name) + '”.</p>' : '') +
        '<div class="actions" style="justify-content:flex-start"><button class="btn btn-primary btn-sm" type="submit">Save</button>' +
        (noPeople ? '<button class="btn btn-ghost btn-sm danger" type="button" id="svTDel">Delete team</button>' : '<span class="small muted">To delete the team, first remove everyone on it. Or pause it (untick Active).</span>') + '</div></form>' +
        // Job roles
        '<div class="card"><h2>Job roles</h2>' + (j.roles.length ? j.roles.map(function (x) {
          return '<div class="ad-row"><span class="ag-main"><b>' + esc(x.name) + '</b><small>' + (x.tcOnly ? 'Team coordinators only' : x.minStatus === 'initiate' ? 'Initiates' : 'Satsangis and initiates') + (x.needed ? ' · needs ' + x.needed : '') + (x.openSignup ? ' · open for sign-up' : '') + '</small>' + (x.description ? '<small class="muted">' + esc(x.description) + '</small>' : '') + '</span>' +
            '<button class="btn btn-ghost btn-sm" type="button" data-role="' + esc(x.id) + '">Edit</button></div>';
        }).join('') : '<p class="small muted">None yet, e.g. Server, Cook, Greeter.</p>') + '<button class="btn btn-soft btn-sm" type="button" data-role="">+ Add a job role</button></div>' +
        // Task templates
        '<div class="card"><h2>Typical tasks</h2>' +
        '<h3 class="h-sm">For every event</h3>' + (tpl('event').map(tplRow).join('') || '<p class="small muted">None.</p>') + '<button class="btn btn-soft btn-sm" type="button" data-newtpl="event">+ For every event of a series</button>' +
        '<h3 class="h-sm">Repeating</h3>' + (tpl('repeat').map(tplRow).join('') || '<p class="small muted">None.</p>') + '<button class="btn btn-soft btn-sm" type="button" data-newtpl="repeat">+ Daily, weekly, monthly…</button>' +
        '<h3 class="h-sm">One-time</h3>' + (tpl('once').map(tplRow).join('') || '<p class="small muted">None.</p>') + '<button class="btn btn-soft btn-sm" type="button" data-newtpl="once">+ One-time task</button>' +
        '<p class="small muted">Team coordinators create each week’s tasks from these and assign them in the portal.</p></div>' +
        '</div><div>' +
        // People
        '<div class="card"><h2>Team (' + (tcs.length + mem.length) + ')</h2>' + (tcs.length ? '' : '<p class="notice warn small">No coordinator yet: choose “Coordinator” for someone below.</p>') +
        (tcs.concat(mem).map(row).join('') || '<p class="small muted">Nobody yet.</p>') +
        '<h3 class="h-sm">Add to the team</h3><div id="svMPick"></div><button class="btn btn-soft btn-sm" type="button" id="svMGo">Add</button>' +
        '<p class="small muted">Add people first, then choose each one’s team role (Member or Coordinator; a team can have several coordinators) and job role. Team members are Satsangis or Initiates' + (t.initiateOnly ? ' (initiates only here)' : '') + '; New seekers can be helpers. Up to 3 teams each, 5 with helper spots.</p></div>' +
        '<div class="card"><h2>Helpers (' + hel.length + ')</h2>' + (hel.map(row).join('') || '<p class="small muted">Nobody now.</p>') +
        '<h3 class="h-sm">Add a helper</h3><div id="svHPick"></div><div class="pic-row"><input class="input" id="svHU" type="date" value="' + svIso(now + 30 * 86400000) + '" style="max-width:180px" aria-label="Until"><button class="btn btn-soft btn-sm" type="button" id="svHGo">Add helper</button></div>' +
        '<p class="small muted">Anyone signed in can help, New seekers too' + (t.initiateOnly ? ' (initiates only here)' : '') + '. The spot ends on its own.</p></div>' +
        (j.interest && j.interest.length ? '<div class="card"><h2>Would like to help</h2>' + j.interest.map(function (x) { return '<div class="ad-row"><span class="ag-main"><b>' + esc(x.name) + '</b><small>' + esc(x.email || '') + ' · ' + esc(svIso(x.at)) + (x.note ? ' · “' + esc(x.note) + '”' : '') + '</small></span></div>'; }).join('') + '</div>' : '') +
        ((j.past || []).length ? '<div class="card"><h2>Past</h2>' + j.past.map(function (x) { return '<div class="ad-row"><span class="ag-main"><b>' + esc(x.name) + '</b> <small>' + SV_ROLE[x.role] + ' · ' + esc(x.removedAt ? svIso(x.removedAt) : '') + (x.note ? ' · ' + esc(x.note) : '') + '</small></span></div>'; }).join('') + '</div>' : '') +
        '</div></div>';
      var err = function (x) { toast(x.message, 6000); }, again = function (m) { if (m) toast(m); drawSevaTeam(t.id); };
      var mpath = function (uid) { return path + '/members/' + encodeURIComponent(uid); }, byId = function (uid) { return j.members.filter(function (x) { return x.userId === uid; })[0]; };
      $('svTrAdd').onclick = function () { var d = document.createElement('div'); d.className = 'pic-row sv-tr'; d.innerHTML = '<input class="input sv-trn" maxlength="80" placeholder="Training name" data-id=""><input class="input sv-trm" type="number" min="0" max="60" value="12" style="max-width:90px" aria-label="Renew every (months)"> months'; $('svTrs').appendChild(d); };
      $('svTF').onsubmit = function (ev) {
        ev.preventDefault();
        var trs = [].map.call(app.querySelectorAll('.sv-tr'), function (d) { var n = d.querySelector('.sv-trn'); return { id: n.dataset.id || '', name: n.value.trim(), renewMonths: Number(d.querySelector('.sv-trm').value) }; }).filter(function (x) { return x.name; });
        S.api('PATCH', path, { name: $('svTN').value, description: $('svTD').value, satsangId: $('svTS').value, openStatus: $('svTO').value, initiateOnly: $('svTI').checked, active: $('svTP').checked,
          requirements: $('svTA').checked ? [{ key: 'adult' }] : [], trainings: trs, folderUrl: $('svTF2').value.trim() }).then(function () { again('Saved.'); }).catch(err);
      };
      if ($('svTDel')) $('svTDel').onclick = function () { if (window.confirm('Delete the team “' + t.name + '” with its job roles, typical tasks and past-member list? This can’t be undone (Activity keeps a record).')) S.api('DELETE', path).then(function () { toast('Deleted.'); location.hash = '#seva'; }).catch(err); };
      var mP = null, hP = null;
      svPicker('svMPick', function (p) { mP = p; }); svPicker('svHPick', function (p) { hP = p; });
      $('svMGo').onclick = function () { if (!mP) { toast('Find the person first.'); return; } svTry('POST', path + '/members', { userId: mP.userId }, function () { again(mP.name + ' added. Now choose their team role and job role.'); }); };
      app.querySelectorAll('[data-trole]').forEach(function (c) { c.onchange = function () { svTry('PATCH', mpath(c.dataset.trole), { role: c.value }, function () { again(c.value === 'tc' ? 'Now a coordinator.' : 'Now a member.'); }, function () { again(); }); }; });
      app.querySelectorAll('[data-start]').forEach(function (c) { c.onchange = function () { if (c.value) svTry('PATCH', mpath(c.dataset.start), { startDate: c.value }, function () { again('Start date saved.'); }, function () { again(); }); }; });
      app.querySelectorAll('[data-jrole]').forEach(function (c) { c.onchange = function () { svTry('PATCH', mpath(c.dataset.jrole), { roleName: c.value }, function () { again('Saved.'); }, function () { again(); }); }; });
      $('svHGo').onclick = function () { if (!hP) { toast('Find the person first.'); return; } svTry('POST', path + '/helpers', { userId: hP.userId, until: $('svHU').value }, function () { again('Added as a helper.'); }); };
      app.querySelectorAll('[data-rd]').forEach(function (c) { c.onchange = function () { var o = {}; o[c.value] = c.checked; S.api('PATCH', mpath(c.dataset.rd), { ready: o }).then(function () { again(); }).catch(err); }; });
      app.querySelectorAll('[data-until]').forEach(function (b) { b.onclick = function () { var x = byId(b.dataset.until), v = window.prompt('Helping until (YYYY-MM-DD)', x.until ? svIso(x.until) : ''); if (v) S.api('PATCH', mpath(x.userId), { until: v }).then(function () { again('Saved.'); }).catch(err); }; });
      app.querySelectorAll('[data-to]').forEach(function (b) { b.onclick = function () { svTry('PATCH', mpath(b.dataset.u), { role: b.dataset.to }, function () { again('Saved.'); }); }; });
      app.querySelectorAll('[data-rm]').forEach(function (b) {
        b.onclick = function () {
          var x = byId(b.dataset.rm), note = window.prompt('Remove ' + x.name + ' from ' + t.name + '? Please write why (kept in the team’s history).', ''); if (note === null) return;
          if (!note.trim()) { toast('Please write why.'); return; }
          S.api('DELETE', mpath(x.userId), { note: note }).then(function () { again('Removed.'); }).catch(err);
        };
      });
      // Job role sheet
      app.querySelectorAll('[data-role]').forEach(function (b) {
        b.onclick = function () {
          var x = j.roles.filter(function (y) { return y.id === b.dataset.role; })[0];
          var body = sheet('<h2 class="sheet-title">' + (x ? 'Edit job role' : 'New job role') + '</h2><label class="field" for="jrN">Name</label><input class="input" id="jrN" maxlength="60" value="' + esc(x ? x.name : '') + '" placeholder="e.g. Server">' +
            '<label class="field" for="jrD">Description</label><textarea class="input" id="jrD" rows="2" maxlength="500">' + esc(x ? x.description : '') + '</textarea>' +
            '<div class="grid2"><div><label class="field" for="jrS">Who can take it</label><select class="input" id="jrS"><option value="satsangi">Satsangis and initiates</option><option value="initiate"' + (x && x.minStatus === 'initiate' && !x.tcOnly ? ' selected' : '') + '>Initiates only</option><option value="tc"' + (x && x.tcOnly ? ' selected' : '') + '>Team coordinators only</option></select></div>' +
            '<div><label class="field" for="jrK">How many needed</label><input class="input" id="jrK" type="number" min="0" max="200" value="' + (x ? x.needed : 0) + '"></div></div>' +
            '<label class="check"><input type="checkbox" id="jrO"' + (x && x.openSignup ? ' checked' : '') + '> Open for sign-up in the portal</label><p class="error" id="jrErr"></p>' +
            '<div class="actions">' + (x ? '<button class="btn btn-ghost danger" id="jrDel" type="button">Delete</button>' : '') + '<button class="btn btn-ghost" data-close type="button">Cancel</button><button class="btn btn-primary" id="jrGo" type="button">Save</button></div>');
          if (x) body.querySelector('#jrDel').onclick = function () { if (window.confirm('Delete the job role “' + x.name + '”?')) S.api('DELETE', '/api/seva/roles/' + x.id).then(function () { closeSheet(); again('Deleted.'); }).catch(err); };
          body.querySelector('#jrGo').onclick = function () {
            S.api(x ? 'PATCH' : 'POST', x ? '/api/seva/roles/' + x.id : path + '/roles', { name: $('jrN').value, description: $('jrD').value, minStatus: $('jrS').value === 'tc' ? (x && x.minStatus || 'satsangi') : $('jrS').value, tcOnly: $('jrS').value === 'tc', needed: Number($('jrK').value), openSignup: $('jrO').checked })
              .then(function () { closeSheet(); again('Saved.'); }).catch(function (e) { $('jrErr').textContent = e.message; });
          };
        };
      });
      // Task template sheet
      var tplSheet = function (kind, x) {
        var seriesOpts = series.filter(function (y) { return !y.ended || (x && x.seriesId === y.id); }).map(function (y) { return '<option value="' + esc(y.id) + '"' + (x && x.seriesId === y.id ? ' selected' : '') + '>' + esc(y.title) + ' (' + esc(y.freq || 'repeats') + ')</option>'; }).join('');
        var body = sheet('<h2 class="sheet-title">' + (x ? 'Edit task' : { event: 'Task for every event', repeat: 'Repeating task', once: 'One-time task' }[kind]) + '</h2>' +
          '<label class="field" for="tkT">Task</label><input class="input" id="tkT" maxlength="120" value="' + esc(x ? x.title : '') + '" placeholder="' + { event: 'e.g. Serve langar', repeat: 'e.g. Restock the first-aid kit', once: 'e.g. Deep-clean the kitchen' }[kind] + '">' +
          '<label class="field" for="tkD">Details</label><textarea class="input" id="tkD" rows="2" maxlength="1000">' + esc(x ? x.description : '') + '</textarea>' +
          (kind === 'event' ? '<label class="field" for="tkS">For every event of</label><select class="input" id="tkS">' + (seriesOpts || '<option value="">No repeating events on the calendar yet</option>') + '</select>' +
            '<label class="field" for="tkO">Starts (minutes before − or after + the event starts)</label><input class="input" id="tkO" type="number" step="15" value="' + (x ? x.offsetMin : 0) + '" style="max-width:140px">' : '') +
          (kind === 'repeat' ? '<div class="grid2"><div><label class="field" for="tkE">How often</label><select class="input" id="tkE">' + SV_EVERY.map(function (e) { return '<option' + (x && x.every === e ? ' selected' : '') + '>' + e + '</option>'; }).join('') + '</select></div>' +
            '<div><label class="field" for="tkF">From</label><input class="input" id="tkF" type="date" value="' + esc(x ? x.startDate : svIso(now)) + '"></div></div><label class="field" for="tkU">Until (optional)</label><input class="input" id="tkU" type="date" value="' + esc(x && x.endDate || '') + '" style="max-width:200px">' : '') +
          (kind === 'once' ? '<label class="field" for="tkF">Date</label><input class="input" id="tkF" type="date" value="' + esc(x ? x.startDate : '') + '" style="max-width:200px">' : '') +
          '<div class="grid2"><div><label class="field" for="tkM">Estimated time per person (minutes)</label><input class="input" id="tkM" type="number" min="5" max="1440" step="5" value="' + (x ? x.minutes : 60) + '"></div>' +
          '<div><label class="field" for="tkP">People needed</label><input class="input" id="tkP" type="number" min="1" max="100" value="' + (x ? x.people : 1) + '"></div></div>' +
          '<label class="field" for="tkR">Job role (optional)</label><select class="input" id="tkR"><option value="">Anyone on the team</option>' + j.roles.map(function (y) { return '<option value="' + esc(y.id) + '"' + (x && x.roleId === y.id ? ' selected' : '') + '>' + esc(y.name) + '</option>'; }).join('') + '</select>' +
          (x ? '<label class="check"><input type="checkbox" id="tkA"' + (x.active ? ' checked' : '') + '> Active</label>' : '') + '<p class="error" id="tkErr"></p>' +
          '<div class="actions">' + (x ? '<button class="btn btn-ghost danger" id="tkDel" type="button">Delete</button>' : '') + '<button class="btn btn-ghost" data-close type="button">Cancel</button><button class="btn btn-primary" id="tkGo" type="button">Save</button></div>');
        if (x) body.querySelector('#tkDel').onclick = function () { if (window.confirm('Delete “' + x.title + '”?')) S.api('DELETE', '/api/seva/templates/' + x.id).then(function () { closeSheet(); again('Deleted.'); }).catch(err); };
        body.querySelector('#tkGo').onclick = function () {
          var b2 = { kind: kind, title: $('tkT').value, description: $('tkD').value, minutes: Number($('tkM').value), people: Number($('tkP').value), roleId: $('tkR').value };
          if (kind === 'event') { b2.seriesId = $('tkS').value; b2.offsetMin = Number($('tkO').value); }
          if (kind === 'repeat') { b2.every = $('tkE').value; b2.startDate = $('tkF').value; b2.endDate = $('tkU').value; }
          if (kind === 'once') b2.startDate = $('tkF').value;
          if (x) b2.active = $('tkA').checked;
          S.api(x ? 'PATCH' : 'POST', x ? '/api/seva/templates/' + x.id : path + '/templates', b2).then(function () { closeSheet(); again('Saved.'); }).catch(function (e) { $('tkErr').textContent = e.message; });
        };
      };
      app.querySelectorAll('[data-newtpl]').forEach(function (b) { b.onclick = function () { tplSheet(b.dataset.newtpl, null); }; });
      app.querySelectorAll('[data-tpl]').forEach(function (b) { b.onclick = function () { var x = j.templates.filter(function (y) { return y.id === b.dataset.tpl; })[0]; tplSheet(x.kind, x); }; });
    }).catch(fail);
  }

  /* ---------- layout switch + start ---------- */
  function layoutSwitch() {
    var m = document.documentElement.getAttribute('data-layout'), btn = $('viewBtn'), p = null;
    try { p = localStorage.getItem('mc.layout'); } catch (x) {}
    if (!btn) return;
    btn.firstElementChild.textContent = m === 'desktop' ? '🖥️' : '📱';
    btn.onclick = function () {
      var opt = function (v, label) { return '<button type="button" class="btn btn-block ' + ((p || 'auto') === v ? 'btn-primary' : 'btn-ghost') + '" data-view="' + v + '" style="margin-top:8px">' + label + '</button>'; };
      sheet('<h2 class="sheet-title">Layout</h2>' + opt('auto', 'Auto (recommended)') + opt('mobile', '📱 Phone') + opt('desktop', '🖥️ Computer') +
        '<div class="actions"><button class="btn btn-ghost" data-close type="button">Close</button></div>');
      $('sheetBody').querySelectorAll('[data-view]').forEach(function (b) {
        b.onclick = function () { try { if (b.dataset.view === 'auto') localStorage.removeItem('mc.layout'); else localStorage.setItem('mc.layout', b.dataset.view); } catch (x) {} location.reload(); };
      });
    };
  }
  // Shared with js/auction.js (Auction tab)
  window.ADMIN_KIT = { app: app, sheet: sheet, closeSheet: closeSheet, toast: toast, copy: copy, fail: fail, loading: loading, phone: phone, tile: tile, saveFile: saveFile, uploadPicture: uploadPicture };
  layoutSwitch();
  S.handleRedirect().catch(function (x) { toast(x.message, 5000); }).then(start);
})();
