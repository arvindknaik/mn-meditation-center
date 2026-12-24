/* sosmn.org and admin — event types, audiences and their icons (one place for both sites).
 * Icons are simple line drawings in a coloured tile, so each type is easy to recognise in a list.
 * If an event has a flyer, lists show a small picture of the flyer instead of the icon. */
(function () {
  'use strict';
  var I = {
    // v0.46: ten program types (docs/EVENT-MODEL.md). "intro" (Public Intro) became Talk.
    talk: { label: 'Talk', color: '#0f766e',
      svg: '<rect x="9.5" y="3" width="5" height="9" rx="2.5"/><path d="M6.5 10.5a5.5 5.5 0 0 0 11 0M12 16v4.5M8.5 20.5h7"/>' },
    symposium: { label: 'Symposium', color: '#0e7490',
      svg: '<circle cx="6" cy="8" r="2.2"/><circle cx="12" cy="6.5" r="2.2"/><circle cx="18" cy="8" r="2.2"/><path d="M2.5 17.5a3.6 3.6 0 0 1 7 0M8.5 15.5a3.6 3.6 0 0 1 7 0M14.5 17.5a3.6 3.6 0 0 1 7 0"/><path d="M3 20.5h18"/>' },
    workshop: { label: 'Workshop', color: '#1d4ed8',
      svg: '<circle cx="9" cy="8" r="3"/><path d="M3.5 20a5.5 5.5 0 0 1 11 0"/><circle cx="17" cy="9" r="2.3"/><path d="M15.6 14a4.6 4.6 0 0 1 5.4 5"/>' },
    satsang: { label: 'Satsang', color: '#6d28d9',
      svg: '<path d="M12 19.5c-2.6-1.9-3.6-4.6-3.6-7.6 2 .9 3.2 2.6 3.6 4.6.4-2 1.6-3.7 3.6-4.6 0 3-1 5.7-3.6 7.6z"/><path d="M12 16.5c-1.3-2.8-1.3-6.3 0-9.9 1.3 3.6 1.3 7.1 0 9.9"/><path d="M8.4 18.6c-2.9 0-4.9-1.7-5.9-3.7 1.9-.1 3.9.4 5.6 1.8M15.6 18.6c2.9 0 4.9-1.7 5.9-3.7-1.9-.1-3.9.4-5.6 1.8"/>' },
    retreat: { label: 'Retreat', color: '#15803d',
      svg: '<path d="M2.5 19.5l6.5-10 4 6 2.8-3.8 5.7 7.8z"/><circle cx="17" cy="6.5" r="2"/>' },
    darshan: { label: 'Darshan', color: '#b45309',
      svg: '<circle cx="12" cy="12" r="3.4"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>' },
    festival: { label: 'Festival', color: '#c2410c',
      svg: '<path d="M3.5 14h17c0 3-3.8 5.5-8.5 5.5S3.5 17 3.5 14z"/><path d="M12 3.5c1.6 2.1 2.2 3.4 2.2 4.5a2.2 2.2 0 0 1-4.4 0c0-1.1.6-2.4 2.2-4.5z"/><path d="M12 10.5V14"/>' },
    camp: { label: 'Camp', color: '#4d7c0f',
      svg: '<path d="M3 20L12 5l9 15z"/><path d="M12 20l-3-6h6z"/><path d="M2 20h20"/>' },
    cooking: { label: 'Cooking', color: '#a16207',
      svg: '<path d="M4 11h16v3a6 6 0 0 1-6 6h-4a6 6 0 0 1-6-6z"/><path d="M2.5 11h19"/><path d="M9 4.5c0 1.2 1 1.2 1 2.5M13.5 4.5c0 1.2 1 1.2 1 2.5"/>' },
    celebration: { label: 'Celebration', color: '#be185d',
      svg: '<path d="M4 20l4.2-11.3 7.1 7.1z"/><path d="M13.5 4.5l.8 1.8M19.5 7.3l-1.9.7M18.5 12.5h2M10.8 3v2M16.8 3.2l-1 1.7"/>' }
  };
  var ORDER = ['talk', 'symposium', 'workshop', 'satsang', 'darshan', 'celebration', 'retreat', 'camp', 'cooking', 'festival'];
  // v0.46: Public (everyone) · Community (Satsangis and Initiates; stored as "satsang") · Initiates
  var AUDIENCE = { 'public': 'Public', satsang: 'Community', initiates: 'Initiates' };
  /* v0.50 (B-063): Community programs show a small icon (a few people holding hands inside a closed circle) instead of
     the word; tapping it explains. "Initiates" stays a clear text tag. Drawn for us; one colour on cards, full colour in the note. */
  var COMM = '<circle cx="12" cy="12" r="10.2"/><circle cx="12" cy="7.9" r="1.6"/><circle cx="7.2" cy="10.3" r="1.4"/><circle cx="16.8" cy="10.3" r="1.4"/>' +
    '<path d="M9.6 17.4v-2.6c0-1.4 1.1-2.5 2.4-2.5s2.4 1.1 2.4 2.5v2.6"/><path d="M5.2 16.6v-1.9c0-1.2.9-2.2 2-2.2.7 0 1.2.3 1.6.8"/><path d="M18.8 16.6v-1.9c0-1.2-.9-2.2-2-2.2-.7 0-1.2.3-1.6.8"/>';
  function commIcon(size) {
    var n = size || 16;
    return '<svg class="comm-ico" viewBox="0 0 24 24" width="' + n + '" height="' + n + '" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + COMM + '</svg>';
  }
  function commColour(size) {
    var n = size || 56;
    return '<svg class="comm-ico-c" viewBox="0 0 24 24" width="' + n + '" height="' + n + '" aria-hidden="true" focusable="false" fill="none" stroke-linecap="round" stroke-linejoin="round">' +
      '<circle cx="12" cy="12" r="10.2" stroke="#5b2d90" stroke-width="1.4"/>' +
      '<path d="M5.2 16.6v-1.9c0-1.2.9-2.2 2-2.2.7 0 1.2.3 1.6.8" stroke="#0f9d8a" stroke-width="2"/><path d="M18.8 16.6v-1.9c0-1.2-.9-2.2-2-2.2-.7 0-1.2.3-1.6.8" stroke="#e0567a" stroke-width="2"/>' +
      '<path d="M9.6 17.4v-2.6c0-1.4 1.1-2.5 2.4-2.5s2.4 1.1 2.4 2.5v2.6" stroke="#3f8fd6" stroke-width="2"/>' +
      '<circle cx="12" cy="7.9" r="1.6" fill="#e9a96b"/><circle cx="7.2" cy="10.3" r="1.4" fill="#e9a96b"/><circle cx="16.8" cy="10.3" r="1.4" fill="#e9a96b"/>' +
      '<path d="M8.8 13.2l1.2-.4M15.2 13.2l-1.2-.4" stroke="#c9a227" stroke-width="1.4"/></svg>';
  }
  var COMM_LABEL = 'Community program, not open to the public';
  // The audience on a card: nothing for Public, the icon for Community, the word for Initiates
  function audTag(e, cls) {
    var a = (e && e.access) || 'public';
    if (a === 'satsang') return '<button type="button" class="ev-comm" data-comm aria-label="' + COMM_LABEL + '" title="Community program: not open to the public">' + commIcon(17) + '</button>';
    if (a === 'initiates') return '<span class="' + (cls || 'ev-aud') + ' aud-init">Initiates</span>';
    return '';
  }
  var noteDlg = null;
  (function () {   // base look for the icon and the note (the sites' own CSS can change it: these rules have no weight)
    var st = document.createElement('style');
    st.textContent = ':where(.ev-comm){display:inline-flex;align-items:center;justify-content:center;border:1px solid currentColor;border-radius:99px;padding:1px 6px;background:transparent;color:inherit;cursor:pointer;line-height:1;vertical-align:middle;min-height:22px;opacity:.85}' +
      ':where(.ev-comm):hover{opacity:1}:where(.comm-note){border:0;border-radius:20px;padding:0;max-width:340px;width:calc(100% - 40px);background:var(--card,var(--surface,#fff));color:var(--text,#222);box-shadow:0 10px 40px rgba(0,0,0,.25)}' +
      '.comm-note::backdrop{background:rgba(18,10,31,.45)}.comm-note div{padding:22px 22px 18px;text-align:center}.comm-note h2{font-size:1.15rem;margin:8px 0 6px}.comm-note p{margin:0 0 14px;line-height:1.45;font-size:.95rem}' +
      '.comm-note button{font:inherit;border:0;border-radius:99px;padding:9px 22px;background:#5b2d90;color:#fff;cursor:pointer}';
    (document.head || document.documentElement).appendChild(st);
  })();
  function commNote() {
    if (!noteDlg) {
      noteDlg = document.createElement('dialog'); noteDlg.className = 'comm-note'; noteDlg.setAttribute('aria-labelledby', 'commNoteT');
      noteDlg.innerHTML = '<div>' + commColour(64) + '<h2 id="commNoteT">Community program</h2><p>For Satsangis and Initiates, not open to the public. Please don\u2019t share it outside the satsang community.</p>' +
        '<button type="button">OK</button></div>';
      noteDlg.querySelector('button').addEventListener('click', function () { noteDlg.close(); });
      noteDlg.addEventListener('click', function (ev) { if (ev.target === noteDlg) noteDlg.close(); });
      document.body.appendChild(noteDlg);
    }
    if (noteDlg.showModal) noteDlg.showModal(); else noteDlg.setAttribute('open', '');
  }
  // One listener for every card on both sites: the icon sits inside the card's link, so stop the link opening
  document.addEventListener('click', function (ev) {
    var b = ev.target && ev.target.closest && ev.target.closest('[data-comm]'); if (!b) return;
    ev.preventDefault(); ev.stopPropagation(); commNote();
  }, true);
  I.intro = I.talk;   // older events and links
  function type(k) { return I[k] || I.workshop; }
  // A coloured tile with the type's icon; size in px (default 44)
  function icon(kind, size) {
    var t = type(kind), s = size || 44;
    return '<span class="type-ico" style="--tc:' + t.color + ';width:' + s + 'px;height:' + s + 'px" title="' + t.label + '" aria-hidden="true">' +
      '<svg viewBox="0 0 24 24" width="' + Math.round(s * 0.58) + '" height="' + Math.round(s * 0.58) + '" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + t.svg + '</svg></span>';
  }
  // The flyer's small picture if there is one, otherwise the type icon
  function thumb(e, flyerThumbUrl, size) {
    var s = size || 44;
    return flyerThumbUrl ? '<img class="type-ico flyer-thumb" src="' + flyerThumbUrl + '" alt="" loading="lazy" width="' + s + '" height="' + s + '" style="width:' + s + 'px;height:' + s + 'px">' : icon(e.kind, s);
  }
  // Home page and Copilot's Today (v0.23): upcoming = ★ featured events first (by date), then the rest by date;
  // recent = featured past events first (most recent first), then the latest. Cancelled events are left out.
  // (Copilot has its own copy of these two rules in js/events.js.)
  function byStart(a, b) { return a.startsAt - b.startsAt; }
  function homeUpcoming(list, n, t) {
    t = t || Date.now();
    var up = (list || []).filter(function (e) { return e.status !== 'cancelled' && e.endsAt > t; }).sort(byStart);
    return up.filter(function (e) { return e.hero; }).concat(up.filter(function (e) { return !e.hero; })).slice(0, n || 4);
  }
  function homeRecent(list, n, t) {
    t = t || Date.now();
    var past = (list || []).filter(function (e) { return e.status !== 'cancelled' && e.endsAt <= t; }).sort(byStart).reverse();
    return past.filter(function (e) { return e.hero; }).concat(past.filter(function (e) { return !e.hero; })).slice(0, n || 2);
  }
  // v0.40: small line icons for the site (instead of emoji, which look different on every phone). 24-unit drawings, stroke = text colour.
  var UI = {
    pin: '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.4"/>',
    monitor: '<rect x="3" y="4.5" width="18" height="12" rx="2"/><path d="M8.5 20h7M12 16.5V20"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    star: '<path d="M12 3.6l2.5 5.2 5.7.8-4.1 4 1 5.6L12 16.5l-5.1 2.7 1-5.6-4.1-4 5.7-.8z"/>',
    bulb: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.2h5c0-.9.4-1.7 1.1-2.2A6 6 0 0 0 12 3z"/>',
    lock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3"/>',
    kids: '<circle cx="8" cy="7" r="2.6"/><circle cx="16.5" cy="9" r="2"/><path d="M3.5 20a4.5 4.5 0 0 1 9 0M13 20a3.5 3.5 0 0 1 7 0"/>',
    user: '<circle cx="12" cy="8" r="3.6"/><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0"/>',
    phone: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
    desktop: '<rect x="2.5" y="4" width="19" height="12.5" rx="2"/><path d="M8 20.5h8M12 16.5v4"/>',
    camera: '<path d="M4 8h3l1.6-2.5h6.8L17 8h3a1 1 0 0 1 1 1v9.5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.2" r="3.4"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>'
  };
  function ui(name, size, cls) {
    var s = size || 16;
    return '<svg class="ui-ico' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" width="' + s + '" height="' + s + '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + (UI[name] || '') + '</svg>';
  }
  // v0.46 (option A): where it happens, on a line of its own, only when it isn't at the Meditation Center.
  // A private home shows only "Private home · City", never a street address.
  function placeText(e) {
    if (!e || e.format === 'online' || !e.locationKind || e.locationKind === 'center') return '';
    if (e.locationKind === 'home') return 'Private home' + (e.city ? ' · ' + e.city : '');
    return e.venue || '';
  }
  function placeLine(e, esc) {
    var t = placeText(e); return t ? '<span class="evc-place">' + ui('pin', 13) + '<span>' + esc(t) + '</span></span>' : '';
  }
  // The "where" block of an event page. A private home: the city only, with no address and no map.
  function whereBlock(e, esc) {
    if (e.format === 'online') return '';
    if (e.locationKind === 'home') return '<p class="ev-where">' + ui('pin', 18) + ' <b>Private home' + (e.city ? ' · ' + esc(e.city) : '') + '</b><br><span class="muted">The host shares the address with the people invited.</span></p>';
    var name = e.venue || 'SOS Minneapolis Meditation Center', addr = e.address || (!e.locationKind || e.locationKind === 'center' ? '4054 Van Buren St NE, Columbia Heights, MN 55421' : '');
    var q = encodeURIComponent(addr ? name + ', ' + addr : name);
    return '<p class="ev-where">' + ui('pin', 18) + ' <b>' + esc(name) + '</b>' + (addr ? '<br>' + esc(addr) : '') +
      ' · <a href="https://www.google.com/maps/search/?api=1&query=' + q + '" target="_blank" rel="noopener">Map ↗</a></p>';
  }
  /* ---------- v0.48: follow-ups (admin.sosmn.org → Follow-ups, and the SRM portal sosmn.org/srm) ---------- */
  function first(name) { return String(name || '').trim().split(/\s+/)[0] || 'friend'; }

  // Ready-to-send messages: the admin always reads and edits them in their own email or WhatsApp before sending
  /* v0.49 (backlog B-036): the follow-up templates. These are the starting texts; Super Admins and Admins edit them in
   * admin → Settings → Message templates (stored on the server; an edited one replaces the one here). Project doc SOSMN-FOLLOWUP-TEMPLATES.md.
   * Fill-ins: {first name} {program} {program date} {program link} {weeks} {upcoming link} {my name}. */
  var SRM_TPL = {
    first_rsvp: { subject: 'Looking forward to seeing you on {program date}',
      body: 'Hi {first name},\n\nThank you for signing up for {program} on {program date}. We’re glad you’re coming!\n\nA few things that may help on your first visit:\n- Please come about 5 minutes early, so there’s time to settle in.\n- The address, map and parking directions are here: https://sosmn.org/about/\n- No experience is needed, and every program is free.\n- Comfortable clothes are recommended; bring your smartphone if you have one.\n\nIf you have any questions before then, just reply to this message.',
      short: 'Hi {first name}, glad you’re joining us for {program} on {program date}! Please come about 5 min early. Address, map and parking: https://sosmn.org/about/. Any questions, just reply.' },
    getting_started: { subject: 'Can we help you get started?',
      body: 'Hi {first name},\n\nWe were sorry not to see you at {program}. Starting something new can be hard to fit in, and that’s completely okay.\n\nIf the time, the day or finding us was the difficulty, please let me know and I’d be happy to help. There may be another program that suits you better: {upcoming link}\n\nWe’d love to welcome you whenever you’re ready.',
      short: 'Hi {first name}, sorry we missed you at {program}. If the time or finding us was hard, I’m happy to help, or there may be a program that suits you better: {upcoming link}' },
    first_visit: { subject: 'Thank you for coming to {program}',
      body: 'Hi {first name},\n\nThank you for joining us at {program}. It was lovely to have you at the center.\n\nMany people find that a few weekly sessions make a real difference. Our upcoming programs are here: {upcoming link}\n\nIf you have any questions about meditation or the center, just reply. I’m glad to help.',
      short: 'Hi {first name}, thank you for coming to {program}! It was lovely to have you. Here’s what’s coming up: {upcoming link}. Any questions, just ask.' },
    no_show: { subject: 'We missed you at {program}',
      body: 'Hi {first name},\n\nWe missed you at {program}, and hope all is well.\n\nHere’s what’s coming up next: {upcoming link}\n\nHope to see you soon.',
      short: 'Hi {first name}, we missed you at {program} and hope all is well. What’s coming up: {upcoming link}' },
    away1: { subject: 'Thinking of you',
      body: 'Hi {first name},\n\nIt’s been a few weeks since we saw you at the center, and I wanted to say hello.\n\nIf you’d like to join us again, here’s what’s coming up: {upcoming link}\n\nWishing you a peaceful week.',
      short: 'Hi {first name}, it’s been a few weeks and I wanted to say hello. If you’d like to join us again, here’s what’s coming up: {upcoming link}' },
    away2: { subject: 'We’d love to see you again',
      body: 'Hi {first name},\n\nWe haven’t seen you at the center for a little while. Life gets busy, and the door is always open.\n\nIf a different day or time would work better, or if there’s anything I can help with, just let me know. Upcoming programs: {upcoming link}',
      short: 'Hi {first name}, we haven’t seen you for a little while; the door is always open. If another day or time works better, let me know: {upcoming link}' },
    away3: { subject: 'You’re always welcome',
      body: 'Hi {first name},\n\nI just wanted to let you know that you’re always welcome at the center, whenever the time is right for you.\n\nYou can find our programs at any time here: {upcoming link}. Every program is free.\n\nI won’t keep sending reminders, but please reach out if there’s ever anything I can do.',
      short: 'Hi {first name}, just a note that you’re always welcome at the center, whenever the time is right: {upcoming link}. I won’t keep reminding you; reach out any time.' },
    welcome_back: { subject: 'So good to see you again',
      body: 'Hi {first name},\n\nIt was so good to see you back at {program}! Welcome back.\n\nIf you’d like to keep the momentum going, here’s what’s coming up: {upcoming link}',
      short: 'Hi {first name}, so good to see you back at {program}! Welcome back. What’s coming up: {upcoming link}' },
    keep_it_up: { subject: 'It’s wonderful to see you so often',
      body: 'Hi {first name},\n\nIt’s wonderful to see you at the center so regularly. Thank you for being part of our programs.\n\nIf you have any questions about your meditation, or would like to know more about what’s coming up, just let me know: {upcoming link}',
      short: 'Hi {first name}, it’s wonderful to see you so regularly. Thank you! Any questions about your meditation, just ask.' },
    orientation: { subject: 'Congratulations, and a next step',
      body: 'Hi {first name},\n\nCongratulations on completing your workshops and challenges. It has been wonderful to see you at the center so regularly.\n\nYou may enjoy our regular satsang programs next, where we meditate together and hear a talk on the teachings: {upcoming link}',
      short: 'Hi {first name}, congratulations on completing your workshops and challenges! You may enjoy our satsangs next: {upcoming link}' }
  };
  function fill(t, v) { return String(t || '').replace(/\{(first name|program date|program link|program|weeks|upcoming link|my name)\}/g, function (m, k) { return v[k] != null ? v[k] : m; }); }
  // A ready-to-send message for one follow-up: { subject, body (email, signed), short (text/WhatsApp, signed) }. null when the follow-up has no message.
  function srmMessage(it, home, signer, edited) {
    var tp = (edited && edited[it.kind]) || SRM_TPL[it.kind]; if (!tp) return null;
    var d = it.eventStart || it.at;
    var v = { 'first name': first(it.name), program: it.eventTitle || 'our program', 'program link': it.eventId ? home + '/event/?id=' + encodeURIComponent(it.eventId) : home + '/',
      'program date': d ? new Date(d).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'America/Chicago' }) : 'the day',
      weeks: it.lastVisitAt ? String(Math.max(1, Math.round((Date.now() - it.lastVisitAt) / (7 * 86400000)))) : 'a few', 'upcoming link': home + '/', 'my name': signer || '' };
    var who = signer ? signer + '\n' : '';
    return { subject: fill(tp.subject, v), body: fill(tp.body, v) + '\n\nWarm regards,\n' + who + 'Science of Spirituality Minneapolis Meditation Center\n',
      short: fill(tp.short, v) + ' – ' + (signer ? signer + ', ' : '') + 'SOS Minneapolis Meditation Center' };
  }
  // The follow-ups, in the order they're shown: [title, when it appears]
  var SRM_FU = {
    first_rsvp: ['Coming for the first time', 'Said Going to their first program; a note before it starts'],
    getting_started: ['Trouble getting started?', 'Said Going to their first program and didn’t come'],
    first_visit: ['Welcome', 'Checked in for the first time'],
    no_show: ['Missed you', 'Said Going and didn’t come (has been before)'],
    welcome_back: ['Welcome back', 'Came again after 5 or more weeks away'],
    orientation: ['Orientation done', '5+ workshops and 2 challenges: congratulate, suggest satsang'],
    keep_it_up: ['Keep it up', 'Comes regularly (3+ times in 5 weeks); nobody contacted them in 4 weeks'],
    away1: ['Gentle reminder', 'Came 2+ times; not seen for 3–5 weeks'],
    away2: ['Second reminder', 'Came 2+ times; not seen for 5–10 weeks'],
    away3: ['Third and last reminder', 'Came 2+ times; not seen for over 10 weeks. No more reminders after this until they come again'],
    satsangi: ['Ready to be Satsangi?', 'Comes to satsang regularly (6+ in 3 months). Flag them on their page if right (admins)'],
    mentor: ['No mentor yet', 'Comes regularly; pair them with a mentor (admins)']
  };
  window.SOS_TYPES = { srm: { message: srmMessage, FU: SRM_FU, TPL: SRM_TPL, fill: fill, first: first }, ui: ui, whereBlock: whereBlock, placeText: placeText, placeLine: placeLine, order: ORDER, label: function (k) { return type(k).label; }, color: function (k) { return type(k).color; }, icon: icon, thumb: thumb, AUDIENCE: AUDIENCE,
    homeUpcoming: homeUpcoming, homeRecent: homeRecent, audTag: audTag, commIcon: commIcon, commColour: commColour, commNote: commNote, COMM_LABEL: COMM_LABEL };
})();
