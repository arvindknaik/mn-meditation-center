/* sosmn.org — News & Archive (v0.24).
 * The pages are built from the old site's archive, then brought up to date from the database (admin → News):
 * the list shows every published story; an article page shows its latest text; /news/story/?s=<slug> shows stories added in admin.
 * Search and topic filter work on the list; a related page opens from its #anchor.
 */
(function () {
  'use strict';
  var S = window.SOS, $ = function (id) { return document.getElementById(id); };
  var ICON = { 'Center News': '🏛️', 'Talks & Retreats': '🪷', 'Youth & Family': '👨‍👩‍👧', 'Peace Fest': '🕊️', Interfaith: '🤝', Celebrations: '🪔', Press: '📰' };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function when(d) { return d ? new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : ''; }
  function api(p) { return S && S.api ? S.api('GET', p) : Promise.reject(new Error('offline')); }

  // Text from the old site is HTML: keep only safe tags and links (the team edits it in admin)
  var OK = { P: 1, BR: 1, B: 1, STRONG: 1, I: 1, EM: 1, U: 1, A: 1, UL: 1, OL: 1, LI: 1, H2: 1, H3: 1, H4: 1, IMG: 1, BLOCKQUOTE: 1, FIGURE: 1, FIGCAPTION: 1, HR: 1, DIV: 1, SPAN: 1, TABLE: 1, TBODY: 1, THEAD: 1, TR: 1, TD: 1, TH: 1, SMALL: 1 };
  var ATTR = { href: 1, src: 1, alt: 1, title: 1, colspan: 1, rowspan: 1, width: 1, height: 1 };
  function clean(html) {
    var doc = new DOMParser().parseFromString('<div>' + (html || '') + '</div>', 'text/html'), root = doc.body.firstChild;
    (function walk(n) {
      [].slice.call(n.childNodes).forEach(function (c) {
        if (c.nodeType === 3) return;
        if (c.nodeType !== 1 || /^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED|FORM|INPUT|BUTTON|TEXTAREA|SELECT|LINK|META)$/.test(c.tagName)) { c.remove(); return; }
        walk(c);
        if (!OK[c.tagName]) { while (c.firstChild) c.parentNode.insertBefore(c.firstChild, c); c.remove(); return; }
        [].slice.call(c.attributes).forEach(function (a) {
          var k = a.name.toLowerCase(), v = a.value.trim();
          if (!ATTR[k] || ((k === 'href' || k === 'src') && !/^(https?:\/\/|\/|#|mailto:)/i.test(v))) c.removeAttribute(a.name);
        });
        if (c.tagName === 'A' && /^https?:/i.test(c.getAttribute('href') || '')) { c.setAttribute('target', '_blank'); c.setAttribute('rel', 'noopener'); }
        if (c.tagName === 'IMG') c.setAttribute('loading', 'lazy');
      });
    })(root);
    return root.innerHTML;
  }
  // Text written in admin: blank line = paragraph, "- " = list, **bold**, [text](link)
  function md(t) {
    var inl = function (x) { return esc(x).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\[([^\]]+)\]\(((?:https:\/\/|\/)[^\s)]*)\)/g, '<a href="$2">$1</a>'); };
    return String(t || '').split(/\n{2,}/).map(function (b) {
      var ls = b.split('\n').filter(function (l) { return l.trim(); });
      return ls.length && ls.every(function (l) { return /^\s*- /.test(l); }) ? '<ul>' + ls.map(function (l) { return '<li>' + inl(l.replace(/^\s*- /, '')) + '</li>'; }).join('') + '</ul>' : ls.map(function (l) { return '<p>' + inl(l) + '</p>'; }).join('');
    }).join('');
  }
  function body(x) { return x.format === 'html' ? clean(x.body) : md(x.body); }
  function pic(u) { return u && /^(https:\/\/|\/)/.test(u) ? u : ''; }
  function photoUrl(id, thumb) { return S.CFG.apiBase + '/api/flyers/' + encodeURIComponent(id) + (thumb ? '?size=thumb' : ''); }

  /* ---------- the list ---------- */
  var cat = '';
  function apply() {
    var q = $('q'), term = (q && q.value || '').trim().toLowerCase(), shown = 0;
    document.querySelectorAll('#newsList .card').forEach(function (c) {
      var ok = (!cat || c.getAttribute('data-cat') === cat) && (!term || c.textContent.toLowerCase().indexOf(term) !== -1);
      c.hidden = !ok; if (ok) shown++;
    });
    document.querySelectorAll('#newsList .year').forEach(function (y) { y.hidden = !y.querySelector('.card:not([hidden])'); });
    if ($('count')) $('count').textContent = shown + (shown === 1 ? ' article' : ' articles');
    if ($('empty')) $('empty').hidden = shown !== 0;
  }
  function wireChips() {
    document.querySelectorAll('.chip').forEach(function (b) {
      b.onclick = function () {
        cat = b.getAttribute('data-cat') || '';
        document.querySelectorAll('.chip').forEach(function (x) { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
        apply();
      };
    });
  }
  function card(x) {
    var y = (x.storyDate || '').slice(0, 4), ext = x.kind === 'external', th = pic(x.thumb) || (x.photos && x.photos[0] ? photoUrl(x.photos[0].id, true) : '');
    return '<article class="card' + (ext ? ' ext' : '') + '" data-cat="' + esc(x.category) + '" data-year="' + y + '"><a class="card-link" href="' + esc(x.link) + '"' + (ext ? ' target="_blank" rel="noopener"' : '') + '>' +
      '<div class="thumb">' + (th ? '<img src="' + esc(th) + '" alt="" loading="lazy">' : '<span class="ph" aria-hidden="true">' + (ICON[x.category] || '🪷') + '</span>') + '</div>' +
      '<div class="card-body"><p class="meta"><time datetime="' + esc(x.storyDate || '') + '">' + esc(when(x.storyDate)) + '</time> · <span class="tag">' + esc(ext ? (x.source || 'Link') + ' ↗' : x.category) + '</span></p>' +
      '<h3>' + esc(x.title) + '</h3>' + (x.summary ? '<p class="excerpt">' + esc(x.summary) + '</p>' : '') + '</div></a></article>';
  }
  function list() {
    api('/api/news').then(function (j) {
      var items = j.news || []; if (!items.length) return;   // keep the built archive if the database is empty
      var years = [];
      items.forEach(function (x) { var y = (x.storyDate || '').slice(0, 4) || '—'; if (!years.length || years[years.length - 1][0] !== y) years.push([y, []]); years[years.length - 1][1].push(x); });
      $('newsList').innerHTML = years.map(function (g) { return '<section class="year" id="y' + g[0] + '" data-year="' + g[0] + '"><h2 class="year-h">' + g[0] + '</h2><div class="cards">' + g[1].map(card).join('') + '</div></section>'; }).join('');
      if ($('jump')) $('jump').innerHTML = years.map(function (g) { return '<a href="#y' + g[0] + '">' + g[0] + '</a>'; }).join(' ');
      if ($('chips')) {
        var cats = (j.categories || Object.keys(ICON)).filter(function (c) { return items.some(function (x) { return x.category === c; }); });
        $('chips').innerHTML = '<button class="chip' + (cat ? '' : ' on') + '" data-cat="">All</button>' + cats.map(function (c) { return '<button class="chip' + (cat === c ? ' on' : '') + '" data-cat="' + esc(c) + '">' + (ICON[c] || '') + ' ' + esc(c) + '</button>'; }).join('');
        wireChips();
      }
      apply();
      if (location.hash) { var el = document.getElementById(location.hash.slice(1)); if (el) el.scrollIntoView(); }
    }).catch(function () { /* the built archive stays */ });
  }

  /* ---------- one story ---------- */
  function story(slug, isNew) {
    api('/api/news/item?s=' + encodeURIComponent(slug)).then(function (j) {
      var x = j.item;
      document.title = x.title + ' · News · Science of Spirituality Minneapolis Meditation Center';
      $('postTitle').textContent = x.title;
      $('postMeta').innerHTML = '<time datetime="' + esc(x.storyDate || '') + '">' + esc(when(x.storyDate)) + '</time> · <span class="tag">' + esc(x.category) + '</span>';
      $('postBody').innerHTML = (isNew && x.summary && x.format !== 'html' ? '<p class="lead">' + esc(x.summary) + '</p>' : '') + body(x);
      if ($('postPhotos')) $('postPhotos').innerHTML = x.photos && x.photos.length ? '<div class="nl-photos story-photos">' + x.photos.map(function (p) {
        return '<figure><a href="' + photoUrl(p.id) + '" target="_blank" rel="noopener"><img src="' + photoUrl(p.id, true) + '" alt="' + esc(p.caption || x.title) + '" loading="lazy"></a>' + (p.caption ? '<figcaption>' + esc(p.caption) + '</figcaption>' : '') + '</figure>';
      }).join('') + '</div>' : '';
      $('postRel').innerHTML = x.related && x.related.length ? '<section class="related"><h2>More from this event</h2>' + x.related.map(function (r) {
        return '<details id="' + esc(r.anchor) + '"><summary>' + esc(r.title) + '</summary><div class="prose">' + clean(r.body) + '</div></details>'; }).join('') + '</section>' : '';
      var nav = function (n, cls, lab) { return n ? '<a class="' + cls + '" href="' + esc(n.link) + '"><small>' + lab + '</small>' + esc(n.title) + '</a>' : '<span></span>'; };
      $('postNav').innerHTML = '<nav class="pager" aria-label="More articles">' + nav(j.newer, 'newer', '← Newer') + nav(j.older, 'older', 'Older →') + '</nav>';
      openHash();
    }).catch(function (e) {
      if (e && e.status === 404) {
        $('postTitle').textContent = 'This story isn’t available';
        $('postBody').innerHTML = '<p>It may have been removed or is being updated. See <a href="/news/">all news</a>.</p>';
        $('postMeta').innerHTML = ''; $('postRel').innerHTML = ''; if ($('postPhotos')) $('postPhotos').innerHTML = '';
      } else if (isNew) $('postTitle').textContent = 'Couldn’t load this story. Please try again.';
    });
  }
  function openHash() {
    if (!location.hash) return;
    var el = document.getElementById(location.hash.slice(1));
    if (el && el.tagName === 'DETAILS') { el.open = true; el.scrollIntoView(); }
  }

  if ($('q')) $('q').addEventListener('input', apply);
  wireChips();
  var post = $('post');
  if ($('newsList')) list();
  else if (post && post.getAttribute('data-story')) { var s = new URLSearchParams(location.search).get('s'); if (s) story(s, true); else $('postTitle').textContent = 'Story not found'; }
  else if (post && post.getAttribute('data-slug')) story(post.getAttribute('data-slug'), false);
  openHash();
  window.addEventListener('hashchange', openHash);
})();
