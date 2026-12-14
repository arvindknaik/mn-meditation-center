/* sosmn.org/auction — the fundraising auction (v0.30). Spec: project doc SOSMN-AUCTION.md.
 * Pages (in the address after #):  (none) all items · item/<id> · mine (My bids)
 * Only the groups the admin chose for the auction (Initiates, Satsangis, Seekers) can see items and bid. Before the first bid in each auction, a bidder reads the
 * guidelines and ticks "I agree" (stored per auction by the server). Everything is checked again by the server.
 */
(function () {
  'use strict';
  var S = window.SOS, $ = function (id) { return document.getElementById(id); }, esc = S.esc;
  var box = $('auBody'), data = null, timer = null, TZ = 'America/Chicago';

  function money(n) { return '$' + Number(n || 0).toLocaleString('en-US'); }
  function endText(ms) { return new Date(ms).toLocaleString('en-US', { timeZone: TZ, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); }
  function pic(id, size) { return S.CFG.apiBase + '/api/flyers/' + encodeURIComponent(id) + (size ? '?size=' + (size === true ? 'thumb' : size) : ''); }
  function toast(m) { var t = $('toast'); if (!t) { window.alert(m); return; } t.textContent = m; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(function () { t.hidden = true; }, 4000); }
  function sheet(html) { var d = $('sheet'); $('sheetBody').innerHTML = html; if (d.showModal && !d.open) d.showModal(); return $('sheetBody'); }
  function closeSheet() { var d = $('sheet'); if (d && d.open) d.close(); }
  function head(sub) { return '<div class="sec-head page-head"><h1>' + esc(data && data.auction ? data.auction.title : 'Auction') + '</h1></div>' + (sub || ''); }
  function fail(x) { box.innerHTML = '<div class="card"><p>' + esc(x.message || 'Something went wrong.') + '</p><p><a href="#">Back to the auction</a></p></div>'; }

  // Time left, updated every second while the page is open
  function left(ms) {
    if (ms <= 0) return 'Closed';
    var s = Math.floor(ms / 1000), d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
    return d ? d + 'd ' + h + 'h left' : h ? h + 'h ' + m + 'm left' : m + 'm ' + (s % 60) + 's left';
  }
  var skew = 0;   // server clock − this device's clock
  function tick() {
    var a = data && data.auction; if (!a) return;
    var now = Date.now() + skew;
    document.querySelectorAll('[data-left]').forEach(function (el) {
      if (a.state === 'upcoming') el.textContent = 'Opens ' + endText(a.startsAt);
      else el.textContent = a.state === 'open' ? left(a.endsAt - now) : 'Closed';
    });
    if ((a.state === 'open' && now >= a.endsAt) || (a.state === 'upcoming' && now >= a.startsAt)) { clearInterval(timer); timer = null; setTimeout(function () { load().then(route); }, 1500); }
  }
  function startClock() { if (!timer) timer = setInterval(tick, 1000); tick(); }

  function load() { return S.api('GET', '/api/auction').then(function (j) { data = j; if (j.now) skew = j.now - Date.now(); return j; }); }

  function status(i) {
    var a = data.auction;
    if (i.status === 'sold' || i.status === 'unsold') return i.won ? '<span class="tag ok">You won · ' + money(i.finalPrice) + '</span>' : '<span class="tag">' + (i.status === 'sold' ? 'Sold' : 'Closed') + '</span>';
    if (i.leading) return '<span class="tag ok">You’re the highest bidder</span>';
    if (i.myBid) return '<span class="tag warn">Outbid</span>';
    return a.state === 'open' ? '' : '';
  }
  function price(i) { return i.highBid != null ? '<b>' + money(i.highBid) + '</b> <small class="muted">current bid</small>' : '<b>' + money(i.minPrice) + '</b> <small class="muted">starting bid</small>'; }

  /* ---------- all items ---------- */
  function drawHome() {
    var a = data.auction;
    var mine = data.items.filter(function (i) { return i.myBid || i.won; }).length;
    var h = head('<p class="au-bar"><span class="tag" data-left></span>' + (data.bidder && data.bidder.bidderNo ? ' <span class="tag">Bidder #' + data.bidder.bidderNo + '</span>' : '') +
      ' <a class="btn btn-ghost btn-sm" href="#mine">My bids' + (mine ? ' (' + mine + ')' : '') + '</a> <button class="btn btn-ghost btn-sm" type="button" id="auRules">Guidelines</button></p>');
    if (a.description) h += '<p class="au-intro">' + esc(a.description).replace(/\n/g, '<br>') + '</p>';
    if (a.state === 'closed') h += '<div class="notice">This auction has closed. Thank you to everyone who took part! 🙏' + (data.items.some(function (i) { return i.won; }) ? ' See <a href="#mine">My bids</a> for what you won and how to pay.' : '') + '</div>';
    else if (a.state === 'upcoming') h += '<div class="notice">Bidding opens ' + esc(endText(a.startsAt)) + '. You can look at the items now.</div>';
    h += '<p class="small muted">All items close together on ' + esc(endText(a.endsAt)) + ' (Minneapolis time).</p>';
    h += '<div class="au-grid">' + data.items.map(function (i) {
      return '<a class="card au-card" href="#item/' + encodeURIComponent(i.id) + '">' +
        (i.pictureId ? '<img loading="lazy" alt="" src="' + esc(pic(i.pictureId, true)) + '">' : '<div class="au-nopic" aria-hidden="true">🎁</div>') +
        '<span class="au-no">' + esc(i.itemNo) + '</span><h3>' + esc(i.name) + '</h3><p class="au-price">' + price(i) + '</p>' + status(i) + '</a>';
    }).join('') + '</div>';
    if (!data.items.length) h += '<div class="card empty">Items will appear here soon.</div>';
    box.innerHTML = h;
    $('auRules').onclick = function () { showGuidelines(false); };
    startClock();
  }

  /* ---------- one item ---------- */
  function drawItem(id) {
    var a = data.auction, i = data.items.filter(function (x) { return x.id === id; })[0];
    if (!i) { fail({ message: 'That item isn’t in this auction.' }); return; }
    var open = a.state === 'open' && i.status === 'active', blocked = data.bidder && data.bidder.blocked;
    var h = head('<p class="au-bar"><a class="btn btn-ghost btn-sm" href="#">← All items</a> <span class="tag" data-left></span></p>');
    h += '<article class="card au-item">' + (i.pictureId ? '<a href="' + esc(pic(i.pictureId)) + '" target="_blank" rel="noopener"><img alt="' + esc(i.name) + '" src="' + esc(pic(i.pictureId, 'medium')) + '"></a>' : '') +
      '<div><span class="au-no">' + esc(i.itemNo) + '</span><h2>' + esc(i.name) + '</h2>' +
      (i.description ? '<p>' + esc(i.description).replace(/\n/g, '<br>') + '</p>' : '') +
      '<p class="au-price big">' + price(i) + '</p>' + status(i) + (i.myBid && !i.won ? ' <small class="muted">Your highest bid: ' + money(i.myBid) + '</small>' : '');
    if (open && blocked) h += '<p class="notice">Bidding isn’t available on your account for this auction. Please contact ' + esc(data.contact) + '.</p>';
    else if (open && i.leading) h += '<p class="small muted">You have the highest bid. We’ll show here if someone bids more.</p>';
    else if (open) h += '<form class="au-bid" id="auBid"><label class="field" for="auAmt">Your bid (at least ' + money(i.nextMin) + ')</label>' +
      '<div class="au-row"><span class="au-dollar">$</span><input class="input" id="auAmt" type="number" inputmode="numeric" min="' + i.nextMin + '" step="1" value="' + i.nextMin + '" required>' +
      '<button class="btn btn-primary" type="submit">Bid</button></div>' +
      '<p class="small muted">A bid is a promise to pay. Bids can’t be taken back.</p></form>';
    else if (a.state === 'upcoming') h += '<p class="notice">Bidding opens ' + esc(endText(a.startsAt)) + '.</p>';
    h += '</div></article>';
    box.innerHTML = h;
    if ($('auBid')) $('auBid').onsubmit = function (ev) { ev.preventDefault(); bid(i, Number($('auAmt').value)); };
    startClock();
  }

  // Guidelines first (once per auction), then confirm the amount, then bid
  function bid(i, amt) {
    if (!Number.isInteger(amt) || amt < i.nextMin) { toast('Please bid at least ' + money(i.nextMin) + ' (whole dollars).'); return; }
    if (!data.bidder || !data.bidder.accepted) { showGuidelines(true, function () { bid(i, amt); }); return; }
    var b = sheet('<h2 class="sheet-title">Confirm your bid</h2><p>Bid <b>' + money(amt) + '</b> on <b>' + esc(i.itemNo + ' · ' + i.name) + '</b>?</p>' +
      '<p class="small muted">If yours is the highest bid when the auction closes, you agree to pay this amount. Bids can’t be taken back.</p>' +
      '<div class="actions au-row"><button class="btn btn-primary" type="button" id="auYes">Yes, bid ' + money(amt) + '</button><button class="btn btn-ghost" type="button" data-close>Cancel</button></div>');
    b.querySelector('#auYes').onclick = function () {
      this.disabled = true;
      S.api('POST', '/api/auction/items/' + encodeURIComponent(i.id) + '/bid', { amount: amt }).then(function () {
        closeSheet(); toast('Thank you! You’re the highest bidder on ' + i.itemNo + '. 🙏');
      }).catch(function (x) { closeSheet(); toast(x.message); }).then(function () { return load(); }).then(route);
    };
  }
  function showGuidelines(mustAgree, then) {
    var a = data.auction, agreed = data.bidder && data.bidder.accepted;
    var b = sheet('<h2 class="sheet-title">Auction guidelines</h2><p class="small muted">' + esc(a.title) + ' · please read before you bid</p>' +
      '<ol class="au-rules">' + data.guidelines.map(function (g) { return '<li>' + esc(g) + '</li>'; }).join('') + '</ol>' +
      '<p class="small">Questions? <a href="mailto:' + esc(data.contact) + '">' + esc(data.contact) + '</a></p>' +
      (agreed ? '<p class="tag ok">✓ You agreed to these guidelines' + (data.bidder.bidderNo ? ' · Bidder #' + data.bidder.bidderNo : '') + '</p><div class="actions"><button class="btn btn-ghost" type="button" data-close>Close</button></div>'
        : '<label class="au-agree"><input type="checkbox" id="auAgree"> <span>I have read these guidelines and agree to them for this auction.</span></label>' +
          '<div class="actions au-row"><button class="btn btn-primary" type="button" id="auOk" disabled>' + (mustAgree ? 'Agree and continue' : 'Agree') + '</button><button class="btn btn-ghost" type="button" data-close>Not now</button></div>'));
    var cb = b.querySelector('#auAgree'), ok = b.querySelector('#auOk');
    if (!cb) return;
    cb.onchange = function () { ok.disabled = !cb.checked; };
    ok.onclick = function () {
      ok.disabled = true;
      S.api('POST', '/api/auction/' + encodeURIComponent(a.id) + '/accept', { agree: true, version: data.termsVersion }).then(function (j) {
        data.bidder = { accepted: true, bidderNo: j.bidderNo, blocked: false };
        closeSheet(); toast('Thank you. You’re Bidder #' + j.bidderNo + '.');
        if (then) then(); else route();
      }).catch(function (x) { ok.disabled = false; toast(x.message); });
    };
  }

  /* ---------- my bids ---------- */
  function drawMine() {
    var l = data.items.filter(function (i) { return i.myBid || i.won; });
    var won = l.filter(function (i) { return i.won; }), due = won.filter(function (i) { return i.payment === 'unpaid'; }).reduce(function (n, i) { return n + i.finalPrice; }, 0);
    var h = head('<p class="au-bar"><a class="btn btn-ghost btn-sm" href="#">← All items</a> <span class="tag" data-left></span></p>') + '<section class="card"><h2>My bids</h2>';
    if (won.length) h += '<div class="notice">You won ' + won.length + (won.length === 1 ? ' item' : ' items') + '. ' + (due ? 'Amount to pay: <b>' + money(due) + '</b>. ' : '') +
      'Payment is made after the auction, not on this website — the center will contact you about payment and pick-up.' + (data.auction.notes ? ' ' + esc(data.auction.notes) : '') + '</div>';
    h += l.length ? l.map(function (i) {
      return '<a class="au-mine" href="#item/' + encodeURIComponent(i.id) + '"><span><b>' + esc(i.itemNo + ' · ' + i.name) + '</b><small class="muted">Your bid ' + money(i.myBid || i.finalPrice) +
        (i.highBid != null && !i.won ? ' · current ' + money(i.highBid) : '') + (i.won ? ' · ' + (i.payment === 'paid' ? 'paid ✓' : i.payment === 'waived' ? 'settled' : 'to pay') : '') + '</small></span>' + status(i) + '</a>';
    }).join('') : '<p class="muted">You haven’t bid yet. <a href="#">See the items</a>.</p>';
    box.innerHTML = h + '</section>';
    startClock();
  }

  /* ---------- router ---------- */
  function route() {
    var p = (location.hash || '').slice(1).split('/');
    window.scrollTo(0, 0);
    if (!S.valid()) {
      box.innerHTML = '<div class="sec-head page-head"><h1>Auction</h1></div><div class="card"><p class="why-sign">The center\u2019s fundraising auction: browse the donated items and bid while bidding is open. Sign in to see the items and place a bid.</p><p class="small muted">Sign in with Google or Microsoft, using the email address the center sends you messages at.</p>' +
        '<p><button class="btn btn-primary" type="button" id="auSign">Sign in</button></p></div>';
      $('auSign').onclick = function () { var b = $('signInBtn'); if (b) b.click(); };
      return;
    }
    if (!data) { box.innerHTML = '<div class="card skeleton"></div>'; load().then(route).catch(fail); return; }
    if (!data.auction) { box.innerHTML = '<div class="sec-head page-head"><h1>Auction</h1></div><div class="card empty">There’s no auction right now. Thank you for your interest! 🙏</div>'; return; }
    if (!data.eligible) { box.innerHTML = head('<div class="card"><p>' + esc(data.reason) + '</p></div>'); return; }
    if (p[0] === 'item' && p[1]) drawItem(decodeURIComponent(p[1]));
    else if (p[0] === 'mine') drawMine();
    else drawHome();
  }
  window.addEventListener('hashchange', route);
  $('sheet').addEventListener('click', function (e) { if (e.target === $('sheet') || e.target.closest('[data-close]')) closeSheet(); });
  // Fresh numbers when the person comes back to the tab
  document.addEventListener('visibilitychange', function () { if (!document.hidden && data && data.auction && data.auction.state !== 'closed') load().then(route).catch(function () {}); });
  var t; S.onChange(function () { clearTimeout(t); data = null; t = setTimeout(route, 50); });
  route();
})();
