/* sosmn.org — the weekly newsletter (v0.24).
 * NL.render(issue content) draws an issue; it's shared with admin.sosmn.org (preview) and the printable version.
 * Pages: /newsletter/ (latest issue, or ?id=…; ?v=initiate for the initiates' edition) and /newsletter/archive/.
 */
(function () {
  'use strict';
  var TZ = 'America/Chicago';
  // Filled in from centers/mpls.json when the site is built.
  var CONTACT = { email: '{{center.email}}', whatsapp: '{{center.whatsapp}}', website: 'https://sosmn.org' };
  function contactCard(site) {
    var ok = function (v) { return v && v.indexOf('{{') < 0; }, rows = [];
    if (ok(CONTACT.email)) rows.push('<li><span aria-hidden="true">✉️</span><span><b>Email</b><a href="mailto:' + esc(CONTACT.email) + '">' + esc(CONTACT.email) + '</a></span></li>');
    rows.push('<li><span aria-hidden="true">🌐</span><span><b>Website</b><a href="' + esc(site || CONTACT.website) + '/">sosmn.org</a></span></li>');
    if (ok(CONTACT.whatsapp)) {
      var d = CONTACT.whatsapp.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, ''), num = d.length === 10 ? d.slice(0, 3) + '-' + d.slice(3, 6) + '-' + d.slice(6) : '+' + d;
      rows.push('<li><span aria-hidden="true">💬</span><span><b>WhatsApp</b><a href="https://wa.me/' + esc(CONTACT.whatsapp) + '" target="_blank" rel="noopener">Message us on WhatsApp # <span class="nowrap">' + esc(num) + '</span></a></span></li>');
    }
    return '<section class="nl-sec nl-contact"><h2>📬 Contact us</h2><p>Questions, or would you like to visit or volunteer? We’d love to hear from you.</p><ul>' + rows.join('') + '</ul></section>';
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmt(ms, o) { return new Date(ms).toLocaleString('en-US', Object.assign({ timeZone: TZ }, o)); }
  function safeUrl(u) { u = String(u || ''); return /^(https:\/\/|\/)/.test(u) ? u : ''; }

  // Simple formatting: blank line = new paragraph, "- " = list, **bold**, [text](https://… or /…)
  function md(t) {
    var inline = function (s) {
      return esc(s).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\[([^\]]+)\]\(((?:https:\/\/|\/)[^\s)]*)\)/g, function (_, a, u) {
        return '<a href="' + u + '"' + (/^https:/.test(u) ? ' target="_blank" rel="noopener"' : '') + '>' + a + '</a>'; });
    };
    return String(t || '').split(/\n{2,}/).map(function (blk) {
      var lines = blk.split('\n').filter(function (l) { return l.trim(); });
      if (!lines.length) return '';
      if (lines.every(function (l) { return /^\s*- /.test(l); })) return '<ul>' + lines.map(function (l) { return '<li>' + inline(l.replace(/^\s*- /, '')) + '</li>'; }).join('') + '</ul>';
      var out = '', list = [];
      lines.forEach(function (l) {
        if (/^\s*- /.test(l)) { list.push('<li>' + inline(l.replace(/^\s*- /, '')) + '</li>'); return; }
        if (list.length) { out += '<ul>' + list.join('') + '</ul>'; list = []; }
        out += '<p>' + inline(l) + '</p>';
      });
      return out + (list.length ? '<ul>' + list.join('') + '</ul>' : '');
    }).join('');
  }

  function tipBox(x) {
    return '<div class="nl-box nl-tip-main"><small class="nl-kicker">Tip of the week</small><h3>' + esc(x.title) + '</h3>' + md(x.detail || x.short) +
      (x.link ? '<p><a href="' + (x.link[0] === '/' ? render.site : '') + esc(safeUrl(x.link)) + '">Try it →</a></p>' : '') + '</div>';
  }
  function tipList(l) {
    return '<ul class="nl-tips">' + l.map(function (x) { return '<li><b>' + esc(x.title) + ':</b> ' + esc(x.short) + (x.link ? ' <a href="' + (x.link[0] === '/' ? render.site : '') + esc(safeUrl(x.link)) + '">Open</a>' : '') + '</li>'; }).join('') + '</ul>';
  }
  function render(c, o) {
    o = o || {};
    var site = o.site || '', api = o.api || '';
    render.site = site;
    var abs = function (u) { u = safeUrl(u); return u && u[0] === '/' ? site + u : u; };
    var flyer = function (e, thumb) { return e.flyerId ? api + '/api/flyers/' + encodeURIComponent(e.flyerId) + (thumb ? '?size=thumb' : '') : ''; };
    var evLink = function (e) { return site + '/event/?id=' + encodeURIComponent(e.id); };
    var when = function (e) { return fmt(e.startsAt, { hour: 'numeric', minute: '2-digit' }) + '–' + fmt(e.endsAt, { hour: 'numeric', minute: '2-digit' }); };
    var sec = function (cls, title, body) { return body ? '<section class="nl-sec ' + cls + '"><h2>' + title + '</h2>' + body + '</section>' : ''; };
    var range = fmt(c.from, { month: 'short', day: 'numeric' }) + ' – ' + fmt(c.to - 86400000, { month: 'short', day: 'numeric' });
    var h = '';

    // Banner (top of every issue), then the page's own heading when the site passes one
    if (c.banner && safeUrl(c.banner.image)) h += '<div class="nl-banner"><img src="' + esc(abs(c.banner.image)) + '" alt="' + esc(c.banner.alt || 'Science of Spirituality Minneapolis Meditation Center') + '"></div>';
    h += o.head || '';

    // From the center (top)
    if (c.note) h += '<section class="nl-sec nl-note">' + (c.note.title ? '<h2>' + esc(c.note.title) + '</h2>' : '') + md(c.note.body) + '</section>';

    // This week and next: grouped by day
    var days = [], byDay = {};
    (c.events || []).forEach(function (e) { var k = fmt(e.startsAt, { weekday: 'long', month: 'long', day: 'numeric' }); if (!byDay[k]) { byDay[k] = []; days.push(k); } byDay[k].push(e); });
    h += sec('nl-events', '📅 This week and next <small>' + esc(range) + '</small>', days.length ? days.map(function (d) {
      return '<div class="nl-day"><h3>' + esc(d) + '</h3>' + byDay[d].map(function (e) {
        return '<a class="nl-ev" href="' + evLink(e) + '">' + (e.flyerId ? '<img src="' + flyer(e, true) + '" alt="" loading="lazy">' : '') +
          '<span><b>' + esc(e.title) + '</b><small>' + esc(when(e)) + (e.venue ? ' · ' + esc(e.venue) : '') + (e.access !== 'public' ? ' · ' + (e.access === 'initiates' ? 'Initiates' : 'Satsang') : '') + '</small>' +
          (e.description ? '<small class="nl-desc">' + esc(e.description) + '</small>' : '') + '</span></a>';
      }).join('') + '</div>';
    }).join('') + '<p class="nl-more"><a href="' + site + '/calendar/">See the full calendar →</a> · RSVP and check in on each event’s page.</p>' :
      '<p class="muted">No events are on the calendar for these two weeks yet. <a href="' + site + '/calendar/">See the calendar</a>.</p>');

    // Save the date: featured events up to 8 weeks ahead
    h += sec('nl-save', '⭐ Save the date', (c.saveDate || []).map(function (e) {
      return '<a class="nl-card" href="' + evLink(e) + '">' + (e.flyerId ? '<img src="' + flyer(e) + '" alt="Flyer: ' + esc(e.title) + '" loading="lazy">' : '') +
        '<span><small class="nl-kicker">' + esc(fmt(e.startsAt, { weekday: 'short', month: 'long', day: 'numeric' })) + ' · ' + esc(when(e)) + '</small><b>' + esc(e.title) + '</b>' +
        (e.description ? '<small class="nl-desc">' + esc(e.description) + '</small>' : '') + '<small class="nl-link">Details and RSVP →</small></span></a>';
    }).join(''));

    // Recent events: news and photos
    h += sec('nl-news', '📸 From recent events', (c.news || []).map(function (n) {
      var photos = (n.photos || []).slice(0, 6).map(function (p) {
        return '<a href="' + api + '/api/flyers/' + encodeURIComponent(p.id) + '" target="_blank" rel="noopener"><img src="' + api + '/api/flyers/' + encodeURIComponent(p.id) + '?size=thumb" alt="' + esc(p.caption || n.title) + '" loading="lazy"></a>';
      }).join('');
      return '<article class="nl-story"><h3>' + esc(n.title) + '</h3>' + (n.summary ? '<p>' + esc(n.summary) + '</p>' : '') + (photos ? '<div class="nl-photos">' + photos + '</div>' : '') +
        (n.body ? '<details><summary>Read the story</summary>' + md(n.body) + '</details>' : '') + '</article>';
    }).join(''));

    // Quote
    if (c.quote) h += '<section class="nl-sec nl-quote"><blockquote><p>“' + esc(c.quote.text) + '”</p><footer>— ' + esc(c.quote.author) + (c.quote.source ? '<cite>' + esc(c.quote.source) + '</cite>' : '') + '</footer></blockquote></section>';

    // Article and video
    var learn = '';
    if (c.article) learn += '<a class="nl-card" href="' + abs(c.article.link) + '"' + (/^https:/.test(c.article.link) ? ' target="_blank" rel="noopener"' : '') + '>' +
      (c.article.image ? '<img src="' + esc(safeUrl(c.article.image)) + '" alt="" loading="lazy">' : '<span class="nl-icon" aria-hidden="true">' + esc(c.article.icon || '📖') + '</span>') +
      '<span><small class="nl-kicker">Featured article</small><b>' + esc(c.article.title) + '</b>' + (c.article.summary ? '<small class="nl-desc">' + esc(c.article.summary) + '</small>' : '') + '<small class="nl-link">Read →</small></span></a>';
    if (c.video) learn += '<a class="nl-card nl-video" href="' + abs(c.video.link) + '"' + (/^https:/.test(c.video.link) ? ' target="_blank" rel="noopener"' : '') + '>' +
      (c.video.image ? '<span class="nl-thumb"><img src="' + esc(safeUrl(c.video.image)) + '" alt="" loading="lazy"><i aria-hidden="true">▶</i></span>' : '<span class="nl-icon" aria-hidden="true">🎬</span>') +
      '<span><small class="nl-kicker">Video talk</small><b>' + esc(c.video.title) + '</b>' + (c.video.summary ? '<small class="nl-desc">' + esc(c.video.summary) + '</small>' : '') + '<small class="nl-link">Watch →</small></span></a>';
    h += sec('nl-learn', '📚 Read and watch', learn);

    // Tips about sosmn.org
    var t = c.tips || {}, tips = '';
    if (t.main) tips += tipBox(t.main);
    if (t.more && t.more.length) tips += tipList(t.more);
    h += sec('nl-tipsec', '💡 Tips', tips);

    // Meditation Copilot (the editor can leave this section out): challenge of the week and Copilot tips
    var cp = c.copilot || (c.challenge ? { challenge: c.challenge } : null);
    if (cp && (cp.challenge || cp.tip || (cp.more && cp.more.length))) {
      var cb = '<p>Our free meditation app: a timer with bells, challenges, articles and talks, and the center’s events, on your phone or computer.</p>';
      if (cp.challenge) {
        var ch = cp.challenge, how = ch.kind === 'checkins' ? 'Attend ' + ch.target + ' center events in ' + ch.days + ' days.' : ch.minutes ? 'Meditate ' + ch.minutes + ' minutes a day for ' + ch.days + ' days.' : ch.days ? 'Runs for ' + ch.days + ' days.' : '';
        cb += '<div class="nl-box"><small class="nl-kicker">Challenge of the week</small><h3>' + esc(ch.title) + '</h3>' + (ch.description ? '<p>' + esc(ch.description) + '</p>' : '') + (how ? '<p><b>How it works:</b> ' + esc(how) + '</p>' : '') +
          '<p>Open <b>Roadmap</b> in Copilot, tap the challenge, choose your minutes and start. Copilot keeps track of your progress for you.</p>' +
          '<p><a class="btn btn-primary btn-sm" href="' + abs(ch.link || '/copilot/#roadmap') + '">Join in Copilot</a></p></div>';
      }
      if (cp.tip) cb += tipBox(cp.tip);
      if (cp.more && cp.more.length) cb += tipList(cp.more);
      cb += '<p class="nl-more"><a href="' + site + '/copilot/">Open Meditation Copilot →</a></p>';
      h += sec('nl-copilot', '📱 Meditation Copilot', cb);
    }

    // Initiates' edition: extra sections
    (c.extra || []).forEach(function (x) { h += '<section class="nl-sec nl-extra">' + (x.title ? '<h2>' + esc(x.title) + '</h2>' : '') + md(x.body) + '</section>'; });

    // Who we are (every issue)
    h += sec('nl-intros', '🙏 Who we are', '<div class="nl-intro-grid">' + (c.intros || []).map(function (x) {
      return '<div class="nl-intro' + (x.key === 'master' ? ' nl-intro-full' : '') + '">' + (x.image ? '<img src="' + esc(abs(x.image)) + '" alt="' + esc(x.imageAlt || x.title) + '">' : '') + '<h3>' + esc(x.title) + '</h3><p>' + esc(x.body) + '</p>' +
        (x.link ? '<p><a href="' + esc(abs(x.link)) + '"' + (/^https:/.test(x.link) ? ' target="_blank" rel="noopener"' : '') + '>' + esc(x.linkText || 'Learn more') + ' →</a></p>' : '') + '</div>';
    }).join('') + '</div><p class="nl-free"><span class="tag free">FREE</span> All our programs are free of charge and open to everyone.</p>');

    // Contact us: always the last card in every issue
    h += contactCard(site);
    return '<div class="nl">' + h + '</div>';
  }

  window.NL = { render: render, md: md };

  /* ---------- pages ---------- */
  var page = document.body.getAttribute('data-page');
  if (page !== 'newsletter' && page !== 'newsletter-archive') return;
  var S = window.SOS, $ = function (id) { return document.getElementById(id); };
  var q = new URLSearchParams(location.search), version = q.get('v') === 'initiate' ? 'initiate' : 'all', hit = {};
  function tabs(canInit) {
    if (!canInit) return '';
    var base = page === 'newsletter' ? '/newsletter/' : '/newsletter/archive/';
    return '<div class="seg nl-tabs" role="group" aria-label="Edition"><a href="' + base + '" class="' + (version === 'all' ? 'on' : '') + '">Everyone</a><a href="' + base + '?v=initiate" class="' + (version === 'initiate' ? 'on' : '') + '">Initiates</a></div>';
  }
  function qr(text) { try { var x = window.qrcode(0, 'M'); x.addData(text); x.make(); return x.createSvgTag({ cellSize: 4, margin: 1, scalable: true }); } catch (e) { return ''; } }
  function showIssue(j) {
    var box = $('nlBody'), iss = j.issue;
    if (!iss) { box.innerHTML = tabs(j.initiate) + '<div class="card"><p>The first newsletter is on its way. Meanwhile, see <a href="/">upcoming events</a>.</p></div>'; return; }
    var url = location.origin + '/newsletter/?id=' + encodeURIComponent(iss.id);
    document.title = iss.title + ' · Newsletter · Science of Spirituality Minneapolis';
    var head =
      '<div class="nl-head"><div><p class="eyebrow">' + (iss.version === 'initiate' ? 'Weekly newsletter · Initiates’ edition' : 'Weekly newsletter') + '</p><h1>' + S.esc(iss.title) + '</h1>' +
        '<p class="muted small">Science of Spirituality · Minneapolis Meditation Center</p></div>' +
        '<div class="nl-actions"><button class="btn btn-ghost btn-sm" id="nlPrint" type="button">🖨 Print</button><a class="btn btn-ghost btn-sm" href="/newsletter/archive/' + (iss.version === 'initiate' ? '?v=initiate' : '') + '">Past issues</a></div>' +
        '<div class="nl-qr print-only" aria-hidden="true">' + qr(url) + '<small>Read online</small></div></div>';
    box.innerHTML = tabs(j.initiate) + render(iss.content, { site: '', api: S.CFG.apiBase, head: head });
    $('nlPrint').onclick = function () { window.print(); };
    if (!hit[iss.id]) { hit[iss.id] = 1; S.api('POST', '/api/newsletter/hit', { id: iss.id }).catch(function () {}); }
  }
  function load() {
    var box = $('nlBody');
    if (page === 'newsletter') {
      var id = q.get('id');
      S.api('GET', id ? '/api/newsletter/' + encodeURIComponent(id) : '/api/newsletter?version=' + version).then(function (j) { if (j.issue) version = j.issue.version; showIssue(j); }).catch(function (x) {
        if (x.status === 403 && !id && version === 'initiate' && S.valid()) { version = 'all'; return load(); }   // not (yet) confirmed as an initiate: show everyone's edition
        box.innerHTML = '<div class="card"><p>' + S.esc(x.message) + '</p>' + (x.status === 403 && !S.valid() ? '<p><button class="btn btn-primary" type="button" onclick="document.getElementById(\'signInBtn\').click()">Sign in</button></p>' : '') + '<p><a href="/newsletter/">This week’s newsletter</a></p></div>';
      });
    } else {
      S.api('GET', '/api/newsletter/archive?version=' + version).then(function (j) {
        box.innerHTML = tabs(j.initiate) + '<div class="card">' + (j.issues.length ? j.issues.map(function (x) {
          return '<a class="nl-arch" href="/newsletter/?id=' + encodeURIComponent(x.id) + '"><b>' + S.esc(x.title) + '</b><small>Published ' + S.esc(fmt(x.publishedAt, { month: 'long', day: 'numeric', year: 'numeric' })) + '</small></a>';
        }).join('') : '<p class="muted">No past issues yet.</p>') + '</div>';
      }).catch(function (x) { box.innerHTML = '<div class="card"><p>' + S.esc(x.message) + '</p><p><a href="/newsletter/archive/">Past issues</a></p></div>'; });
    }
  }
  var t; S.onChange(function () { clearTimeout(t); t = setTimeout(load, 50); });
  load();
})();
