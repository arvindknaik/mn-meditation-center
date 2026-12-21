/* sosmn.org and admin — event types, audiences and their icons (one place for both sites).
 * Icons are simple line drawings in a coloured tile, so each type is easy to recognise in a list.
 * If an event has a flyer, lists show a small picture of the flyer instead of the icon. */
(function () {
  'use strict';
  var I = {
    intro: { label: 'Public Intro', color: '#0f766e',
      svg: '<path d="M3 18h18"/><path d="M6.5 18a5.5 5.5 0 0 1 11 0"/><path d="M12 5v3M5.2 9.2l2 2M18.8 9.2l-2 2"/>' },
    workshop: { label: 'Workshop', color: '#1d4ed8',
      svg: '<circle cx="9" cy="8" r="3"/><path d="M3.5 20a5.5 5.5 0 0 1 11 0"/><circle cx="17" cy="9" r="2.3"/><path d="M15.6 14a4.6 4.6 0 0 1 5.4 5"/>' },
    satsang: { label: 'Satsang program', color: '#6d28d9',   // v0.45: "Satsang" alone now names the audience (the satsang community)
      svg: '<path d="M12 19.5c-2.6-1.9-3.6-4.6-3.6-7.6 2 .9 3.2 2.6 3.6 4.6.4-2 1.6-3.7 3.6-4.6 0 3-1 5.7-3.6 7.6z"/><path d="M12 16.5c-1.3-2.8-1.3-6.3 0-9.9 1.3 3.6 1.3 7.1 0 9.9"/><path d="M8.4 18.6c-2.9 0-4.9-1.7-5.9-3.7 1.9-.1 3.9.4 5.6 1.8M15.6 18.6c2.9 0 4.9-1.7 5.9-3.7-1.9-.1-3.9.4-5.6 1.8"/>' },
    retreat: { label: 'Retreat', color: '#15803d',
      svg: '<path d="M2.5 19.5l6.5-10 4 6 2.8-3.8 5.7 7.8z"/><circle cx="17" cy="6.5" r="2"/>' },
    darshan: { label: 'Darshan', color: '#b45309',
      svg: '<circle cx="12" cy="12" r="3.4"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>' },
    festival: { label: 'Festival', color: '#c2410c',
      svg: '<path d="M3.5 14h17c0 3-3.8 5.5-8.5 5.5S3.5 17 3.5 14z"/><path d="M12 3.5c1.6 2.1 2.2 3.4 2.2 4.5a2.2 2.2 0 0 1-4.4 0c0-1.1.6-2.4 2.2-4.5z"/><path d="M12 10.5V14"/>' },
    celebration: { label: 'Celebration', color: '#be185d',
      svg: '<path d="M4 20l4.2-11.3 7.1 7.1z"/><path d="M13.5 4.5l.8 1.8M19.5 7.3l-1.9.7M18.5 12.5h2M10.8 3v2M16.8 3.2l-1 1.7"/>' }
  };
  var ORDER = ['intro', 'workshop', 'satsang', 'retreat', 'darshan', 'festival', 'celebration'];
  var AUDIENCE = { 'public': 'Public', satsang: 'Satsang', initiates: 'Initiates' };   // v0.45: the same words as Copilot (was Community)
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
  window.SOS_TYPES = { ui: ui, order: ORDER, label: function (k) { return type(k).label; }, color: function (k) { return type(k).color; }, icon: icon, thumb: thumb, AUDIENCE: AUDIENCE,
    homeUpcoming: homeUpcoming, homeRecent: homeRecent };
})();
