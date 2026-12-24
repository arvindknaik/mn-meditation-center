/* What's new in Meditation Copilot (v0.49, backlog B-001)
 * The list comes from sosmn.org/whats-new/copilot.json, built from the release notes' "## Copilot" sections
 * (plain words, only what meditators notice). Account → What's new opens it in a sheet.
 * A card on Today shows the newest lines once, the first time someone opens Copilot after an update that has Copilot changes.
 * Someone opening Copilot for the very first time doesn't get the card (everything is new to them).
 */
(function () {
  'use strict';
  var MC = window.MC, esc = MC.esc, SEEN = 'meditation-copilot:whatsnew-seen', list = null;
  var $ = function (id) { return document.getElementById(id); };
  function num(v) { var m = /(\d+)\.(\d+)/.exec(String(v)); return m ? Number(m[1]) * 1000 + Number(m[2]) : 0; }
  function day(d) { return new Date(d + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); }
  function load() {
    if (list) return Promise.resolve(list);
    return fetch(MC.siteUrl('/whats-new/copilot.json'), { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : { releases: [] }; })
      .then(function (j) { list = (j.releases || []).filter(function (r) { return num(r.version) <= num(MC.VERSION) || !num(MC.VERSION); }); return list; })
      .catch(function () { return []; });
  }
  function usedBefore() {   // Copilot was used on this device before: a profile, sittings or settings
    try { return ['meditation-copilot:v1', 'meditation-copilot:sessions', 'meditation-copilot:settings'].some(function (k) { return localStorage.getItem(k) != null; }); } catch (e) { return false; }
  }
  function openSheet() {
    var d = $('wnDlg'), b = $('wnBody');
    b.innerHTML = '<p class="muted small">Loading…</p>';
    if (d.showModal) d.showModal(); else d.setAttribute('open', '');
    load().then(function (rs) {
      b.innerHTML = rs.length ? rs.map(function (r) {
        return '<section class="wn-rel"><h3>' + esc(r.label) + ' <small class="muted">' + esc(day(r.date)) + '</small></h3><ul>' + r.lines.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></section>';
      }).join('') : '<p class="muted">Nothing to show right now. Please try again when you’re online.</p>';
    });
  }
  function card() {
    var box = $('wnCard'); if (!box) return;
    load().then(function (rs) {
      var r = rs[0]; if (!r) return;
      var seen = MC.store.get(SEEN, null);
      if (seen === null && !usedBefore()) { MC.store.set(SEEN, r.version); return; }   // a first visit: no card
      if (seen && num(seen) >= num(r.version)) return;
      box.innerHTML = '<div class="card wn-card" role="status"><h2 class="wn-t">New in Copilot <small class="muted">' + esc(r.label) + '</small></h2><ul>' +
        r.lines.slice(0, 3).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' +
        '<div class="wn-acts"><button class="btn btn-ghost btn-sm" type="button" id="wnAll">See all</button><button class="btn btn-primary btn-sm" type="button" id="wnOk">Got it</button></div></div>';
      var done = function () { MC.store.set(SEEN, r.version); box.innerHTML = ''; };
      $('wnOk').onclick = done;
      $('wnAll').onclick = function () { done(); openSheet(); };
    });
  }
  MC.whatsNew = { open: openSheet, card: card };
  document.addEventListener('DOMContentLoaded', function () {
    var a = $('cpWhatsNew'); if (a) a.onclick = function (e) { e.preventDefault(); openSheet(); };
    var c = $('wnClose'); if (c) c.onclick = function () { var d = $('wnDlg'); if (d.close) d.close(); else d.removeAttribute('open'); };
    setTimeout(card, 600);
  });
})();
