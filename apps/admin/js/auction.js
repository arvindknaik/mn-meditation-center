/* admin.sosmn.org → Auction (v0.30), admins only. Spec: project doc SOSMN-AUCTION.md.
 * Pages: #auction (all auctions) · #au/<id> (one auction: settings, items, bids, bidders, payments, report)
 * Uses the admin site's shared helpers (window.ADMIN_KIT, set by admin.js). The server checks everything again.
 */
(function () {
  'use strict';
  var S = window.SOS, esc = S.esc, TZ = 'America/Chicago';
  var $ = function (id) { return document.getElementById(id); };
  var K = function () { return window.ADMIN_KIT; };
  var ST = { draft: 'Draft', upcoming: 'Opens soon', open: 'Open', closed: 'Closed' };
  var IST = { draft: 'Draft (hidden)', active: 'Active', withdrawn: 'Withdrawn', sold: 'Sold', unsold: 'Unsold' };
  var PAY = { unpaid: 'Unpaid', paid: 'Paid', waived: 'Waived' };
  var AUD = [['initiate', 'Initiates'], ['satsangi', 'Satsangis'], ['seeker', 'Seekers']];   // who can bid (v0.31)
  function audText(l) { return AUD.filter(function (x) { return l.indexOf(x[0]) >= 0; }).map(function (x) { return x[1]; }).join(', '); }
  // The group a person is in (the same rule as the server): confirmed initiate · Satsangi · everyone else is a Seeker
  function groupOf(u) { return u.category === 'initiate' && u.initiateConfirmedAt && !u.initiateRevokedAt ? 'initiate' : u.category === 'friend' ? 'satsangi' : 'seeker'; }

  function money(n) { return n == null ? '—' : '$' + Number(n).toLocaleString('en-US'); }
  function when(ms) { return ms ? new Date(ms).toLocaleString('en-US', { timeZone: TZ, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—'; }
  // <input type="datetime-local"> in Minneapolis time ↔ epoch ms
  function toLocal(ms) {
    var p = {}; new Intl.DateTimeFormat('en-US', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date(ms)).forEach(function (x) { p[x.type] = x.value; });
    return p.year + '-' + p.month + '-' + p.day + 'T' + p.hour + ':' + p.minute;
  }
  function fromLocal(v) {
    if (!v) return NaN;
    var g = Date.parse(v + ':00Z');                                   // the wall-clock time as if it were UTC…
    var off1 = Date.parse(toLocal(g) + ':00Z') - g, t = g - off1;     // …corrected by Minneapolis's offset (twice, for daylight-saving edges)
    return g - (Date.parse(toLocal(t) + ':00Z') - t);
  }
  function stTag(a) { return '<span class="tag' + (a.state === 'open' ? ' ok' : a.state === 'closed' ? '' : ' warn') + '">' + ST[a.state] + '</span>'; }
  function pic(id) { return S.CFG.apiBase + '/api/flyers/' + encodeURIComponent(id) + '?size=thumb'; }
  function siteUrl() { return (S.CFG.siteUrl || 'https://sosmn.org') + '/auction/'; }

  /* ---------- all auctions ---------- */
  function drawList() {
    var k = K(); k.loading();
    S.api('GET', '/api/admin/auctions').then(function (j) {
      k.app.innerHTML = '<div class="sec-head"><h1>Auction</h1><button class="btn btn-primary btn-sm" type="button" id="auNew">New auction</button></div>' +
        '<p class="small muted">Fundraising auctions for Satsangis and Initiates at <a href="' + esc(siteUrl()) + '" target="_blank" rel="noopener">' + esc(siteUrl().replace(/^https?:\/\//, '')) + '</a>. One auction is open at a time; all its items close together. Payment is collected offline.</p>' +
        (j.auctions.length ? '<div class="card tbl-wrap"><table class="tbl"><thead><tr><th>Auction</th><th>Status</th><th>Closes</th><th>Items</th><th>Bids</th><th>Raised</th></tr></thead><tbody>' +
          j.auctions.map(function (a) {
            return '<tr><td><a href="#au/' + encodeURIComponent(a.id) + '"><b>' + esc(a.title) + '</b></a></td><td>' + stTag(a) + '</td><td>' + esc(when(a.endsAt)) + '</td><td>' + a.items + '</td><td>' + a.bids + '</td><td>' + money(a.raised) + '</td></tr>';
          }).join('') + '</tbody></table></div>' : '<div class="card empty">No auctions yet.</div>');
      $('auNew').onclick = function () { editAuction(null); };
    }).catch(k.fail);
  }

  function editAuction(a) {
    var k = K(), day = function (n, hm) { return fromLocal(toLocal(Date.now() + n * 86400000).slice(0, 11) + hm); };   // new: tomorrow 9 am to a week later, 8 pm
    var start = a ? a.startsAt : day(1, '09:00'), end = a ? a.endsAt : day(8, '20:00');
    var locked = a && a.state === 'open', closed = a && a.status === 'closed';
    var b = k.sheet('<h2 class="sheet-title">' + (a ? 'Auction settings' : 'New auction') + '</h2><form id="auF">' +
      '<label class="field" for="auT">Title</label><input class="input" id="auT" maxlength="120" required value="' + esc(a ? a.title : '') + '" placeholder="e.g. Spring Fundraiser 2027">' +
      '<label class="field" for="auD">Description (shown at the top of the auction page)</label><textarea class="input" id="auD" rows="3" maxlength="2000">' + esc(a ? a.description : '') + '</textarea>' +
      '<label class="field" for="auN">Payment and pick-up notes (added to the guidelines bidders agree to)</label><textarea class="input" id="auN" rows="2" maxlength="600" placeholder="e.g. Pay by check to SOS at the center; pick up after Sunday satsang.">' + esc(a ? a.notes : '') + '</textarea>' +
      (closed ? '' : '<div class="row2"><div><label class="field" for="auS">Bidding opens (Minneapolis time)</label><input class="input" id="auS" type="datetime-local" value="' + toLocal(start) + '"' + (locked ? ' disabled' : '') + '></div>' +
        '<div><label class="field" for="auE">All items close</label><input class="input" id="auE" type="datetime-local" value="' + toLocal(end) + '"></div></div>' +
        '<label class="field" for="auI">Bid increment (whole dollars)' + (a && a.status === 'open' ? ' — can’t change once there are bids' : '') + '</label><input class="input" id="auI" type="number" min="1" step="1" value="' + (a ? a.increment : 5) + '">') +
      '<label class="field">Who can bid</label><div class="au-aud">' + AUD.map(function (x) {
        return '<label class="chk"><input type="checkbox" name="auAud" value="' + x[0] + '"' + ((a ? a.audiences : ['initiate', 'satsangi']).indexOf(x[0]) >= 0 ? ' checked' : '') + '> ' + x[1] + '</label>';
      }).join('') + '</div><p class="small muted">Initiates: confirmed by a Comms Admin. Seekers: everyone else who signs in. The number who can bid shows on the auction page.</p>' +
      '<div class="actions"><button class="btn btn-primary" type="submit">Save</button><button class="btn btn-ghost" type="button" data-close>Cancel</button></div></form>');
    b.querySelector('#auF').onsubmit = function (ev) {
      ev.preventDefault();
      var aud = [].map.call(document.querySelectorAll('input[name="auAud"]:checked'), function (c) { return c.value; });
      if (!aud.length) { k.toast('Choose at least one group who can bid.'); return; }
      var body = { title: $('auT').value, description: $('auD').value, notes: $('auN').value, audiences: aud };
      if (!closed) { if (!locked) body.startsAt = fromLocal($('auS').value); body.endsAt = fromLocal($('auE').value); body.increment = Number($('auI').value); }
      S.api(a ? 'PATCH' : 'POST', '/api/admin/auctions' + (a ? '/' + encodeURIComponent(a.id) : ''), body).then(function (j) {
        k.closeSheet(); k.toast('Saved.');
        if (a) drawAuction(a.id); else location.hash = '#au/' + encodeURIComponent(j.auction.id);
      }).catch(function (x) { k.toast(x.message); });
    };
  }

  /* ---------- one auction ---------- */
  var cur = null;
  function drawAuction(id) {
    var k = K(); k.loading();
    S.api('GET', '/api/admin/auctions/' + encodeURIComponent(id)).then(function (j) {
      cur = j; var a = j.auction, closed = a.status === 'closed';
      var live = j.items.filter(function (i) { return i.status !== 'withdrawn' && i.status !== 'draft'; });
      var total = live.reduce(function (n, i) { return n + (i.status === 'unsold' ? 0 : i.highBid || 0); }, 0);
      var h = '<p><a href="#auction">← All auctions</a></p><div class="sec-head"><h1>' + esc(a.title) + ' ' + stTag(a) + '</h1>' +
        '<div class="actions-inline"><button class="btn btn-ghost btn-sm" type="button" id="auEdit">Settings</button>' +
        (a.status === 'draft' ? '<button class="btn btn-primary btn-sm" type="button" id="auOpen">Open bidding</button><button class="btn btn-ghost btn-sm" type="button" id="auDel">Delete</button>' : '') +
        (a.status === 'open' ? '<button class="btn btn-ghost btn-sm" type="button" id="auExt">Extend</button><button class="btn btn-ghost btn-sm" type="button" id="auClose">Close now</button>' : '') +
        '<button class="btn btn-ghost btn-sm" type="button" id="auRep">Report</button></div></div>';
      h += '<div class="kpi-grid">' + k.tile(a.state === 'upcoming' ? 'Opens' : 'Closes', esc(when(a.state === 'upcoming' ? a.startsAt : a.endsAt))) + k.tile(closed ? 'Raised' : 'Current bids total', money(total)) +
        k.tile('Items', live.length) + k.tile('Bidders', j.bidders.length + ' of ' + j.canBid.total + ' who can bid') + '</div>';
      h += '<p class="small"><b>Who can bid:</b> ' + esc(audText(a.audiences)) + ' — ' + AUD.filter(function (x) { return a.audiences.indexOf(x[0]) >= 0; }).map(function (x) { return x[1] + ' ' + (j.canBid[x[0]] || 0); }).join(' · ') +
        ' · <b>' + j.canBid.total + ' people</b> <button class="linkbtn" type="button" id="auWho">Change</button></p>';
      h += '<p class="small muted">Bid increment ' + money(a.increment) + ' · Bidders: <a href="' + esc(siteUrl()) + '" target="_blank" rel="noopener">' + esc(siteUrl()) + '</a> <button class="btn btn-ghost btn-sm" type="button" id="auCopy">Copy link</button>' +
        (a.status === 'draft' ? ' · Draft: bidders can’t see it until you open bidding.' : '') + '</p>';
      // Items
      h += '<div class="sec-head"><h2>Items</h2>' + (closed ? '' : '<button class="btn btn-primary btn-sm" type="button" id="auAdd">Add item</button>') + '</div>';
      h += j.items.length ? '<div class="card tbl-wrap"><table class="tbl"><thead><tr><th></th><th>Item</th><th>Status</th><th>Start</th><th>' + (closed ? 'Sold for' : 'High bid') + '</th><th>' + (closed ? 'Winner' : 'Highest bidder') + '</th><th>Bids</th>' + (closed ? '<th>Payment</th>' : '') + '<th></th></tr></thead><tbody>' +
        j.items.map(function (i, n) {
          var who = closed ? i.winner : i.highBidder;
          return '<tr><td>' + (i.pictureId ? '<img class="au-th" alt="" src="' + esc(pic(i.pictureId)) + '">' : '') + '</td><td><b>' + esc(i.itemNo) + '</b> ' + esc(i.name) + (i.donor ? '<br><small class="muted">Donated by ' + esc(i.donor) + '</small>' : '') + '</td>' +
            '<td><span class="tag' + (i.status === 'sold' ? ' ok' : i.status === 'withdrawn' ? ' cx' : '') + '">' + IST[i.status] + '</span></td><td>' + money(i.minPrice) + '</td><td>' + money(i.status === 'sold' ? i.finalPrice : i.highBid) + '</td>' +
            '<td>' + (who ? esc(who.name || '') + (who.bidderNo ? ' <small class="muted">#' + who.bidderNo + '</small>' : '') + (closed && who.email ? '<br><small class="muted">' + esc(who.email) + (who.phone ? ' · ' + esc(k.phone(who.phone)) : '') + '</small>' : '') : '—') + '</td>' +
            '<td>' + (i.bidCount ? '<button class="linkbtn" type="button" data-bids="' + n + '">' + i.bidCount + '</button>' : '0') + '</td>' +
            (closed ? '<td>' + (i.status === 'sold' ? '<select class="input input-sm" data-pay="' + n + '">' + Object.keys(PAY).map(function (p) { return '<option value="' + p + '"' + (i.paymentStatus === p ? ' selected' : '') + '>' + PAY[p] + '</option>'; }).join('') + '</select>' + (i.paymentNote ? '<small class="muted">' + esc(i.paymentNote) + '</small>' : '') : '') + '</td>' : '') +
            '<td>' + (closed ? '' : '<button class="btn btn-ghost btn-sm" type="button" data-edit="' + n + '">Edit</button>') + (a.status === 'open' && i.status === 'active' ? ' <button class="btn btn-ghost btn-sm" type="button" data-enter="' + n + '">Enter bid</button>' : '') + '</td></tr>';
        }).join('') + '</tbody></table></div>' : '<div class="card empty">No items yet.</div>';
      // Bidders
      h += '<h2>Bidders</h2><p class="small muted">People who agreed to the guidelines for this auction. Bidders see only bidder numbers, never names.</p>' +
        (j.bidders.length ? '<div class="card tbl-wrap"><table class="tbl"><thead><tr><th>#</th><th>Name</th><th>Agreed</th><th>Bids</th><th>Status</th><th></th></tr></thead><tbody>' +
          j.bidders.map(function (x, n) {
            return '<tr><td>' + x.bidderNo + '</td><td><b>' + esc(x.name || '') + '</b><br><small class="muted">' + esc(x.email || '') + (x.phone ? ' · ' + esc(k.phone(x.phone)) : '') + '</small></td><td>' + esc(when(x.acceptedAt)) + '</td><td>' + x.bids + '</td>' +
              '<td>' + (x.status === 'blocked' ? '<span class="tag cx">Blocked</span>' + (x.note ? '<br><small class="muted">' + esc(x.note) + '</small>' : '') : '<span class="tag ok">Active</span>') + '</td>' +
              '<td>' + (closed ? '' : '<button class="btn btn-ghost btn-sm" type="button" data-block="' + n + '">' + (x.status === 'blocked' ? 'Unblock' : 'Block') + '</button>') + '</td></tr>';
          }).join('') + '</tbody></table></div>' : '<div class="card empty">No one has agreed to the guidelines yet.</div>');
      h += '<details class="card"><summary><b>Guidelines bidders agree to</b> (once per auction, with a check box)</summary><ol>' + j.guidelines.map(function (g) { return '<li>' + esc(g) + '</li>'; }).join('') + '</ol>' +
        '<p class="small muted">The payment and pick-up notes in Settings are added to point 7.</p></details>';
      k.app.innerHTML = h;
      bind(j);
    }).catch(K().fail);
  }

  function bind(j) {
    var k = K(), a = j.auction, again = function (msg) { if (msg) k.toast(msg); drawAuction(a.id); };
    var act = function (method, p, body, msg) { return S.api(method, p, body).then(function () { again(msg); }).catch(function (x) { k.toast(x.message, 5000); }); };
    $('auEdit').onclick = function () { editAuction(a); };
    $('auWho').onclick = function () { editAuction(a); };
    $('auCopy').onclick = function () { k.copy(siteUrl(), 'Link copied.'); };
    $('auRep').onclick = function () { report(a); };
    if ($('auAdd')) $('auAdd').onclick = function () { editItem(null); };
    if ($('auOpen')) $('auOpen').onclick = function () {
      if (!window.confirm('Open bidding for “' + a.title + '”?\n\nSatsangis and Initiates can bid from ' + when(a.startsAt) + ' until ' + when(a.endsAt) + '. Make sure every item is ready.')) return;
      act('POST', '/api/admin/auctions/' + encodeURIComponent(a.id) + '/open', undefined, 'Bidding is open.');
    };
    if ($('auDel')) $('auDel').onclick = function () { if (window.confirm('Delete this draft auction and its items?')) S.api('DELETE', '/api/admin/auctions/' + encodeURIComponent(a.id)).then(function () { k.toast('Deleted.'); location.hash = '#auction'; }).catch(function (x) { k.toast(x.message); }); };
    if ($('auClose')) $('auClose').onclick = function () {
      if (!window.confirm('Close bidding now for all items?\n\nThe highest bidder on each item wins. This can’t be undone.')) return;
      act('POST', '/api/admin/auctions/' + encodeURIComponent(a.id) + '/close', undefined, 'Closed. Winners are listed below.');
    };
    if ($('auExt')) $('auExt').onclick = function () {
      var b = k.sheet('<h2 class="sheet-title">Extend the auction</h2><p class="small muted">Now closes ' + esc(when(a.endsAt)) + '. Please let bidders know about the new time.</p>' +
        '<label class="field" for="auNE">New closing time (Minneapolis time)</label><input class="input" id="auNE" type="datetime-local" value="' + toLocal(a.endsAt + 86400000) + '">' +
        '<div class="actions"><button class="btn btn-primary" type="button" id="auNEok">Extend</button><button class="btn btn-ghost" type="button" data-close>Cancel</button></div>');
      b.querySelector('#auNEok').onclick = function () { k.closeSheet(); act('PATCH', '/api/admin/auctions/' + encodeURIComponent(a.id), { endsAt: fromLocal($('auNE').value) }, 'Extended.'); };
    };
    document.querySelectorAll('[data-edit]').forEach(function (el) { el.onclick = function () { editItem(j.items[Number(el.dataset.edit)]); }; });
    document.querySelectorAll('[data-bids]').forEach(function (el) { el.onclick = function () { bids(j.items[Number(el.dataset.bids)]); }; });
    document.querySelectorAll('[data-enter]').forEach(function (el) { el.onclick = function () { enterBid(j.items[Number(el.dataset.enter)]); }; });
    document.querySelectorAll('[data-pay]').forEach(function (el) {
      el.onchange = function () {
        var i = j.items[Number(el.dataset.pay)], note = window.prompt('Note (optional, e.g. check number):', i.paymentNote || '');
        if (note === null) { el.value = i.paymentStatus; return; }
        act('PATCH', '/api/admin/auction-items/' + encodeURIComponent(i.id), { paymentStatus: el.value, paymentNote: note }, 'Payment updated.');
      };
    });
    document.querySelectorAll('[data-block]').forEach(function (el) {
      el.onclick = function () {
        var x = j.bidders[Number(el.dataset.block)], block = x.status !== 'blocked';
        var note = block ? window.prompt('Block ' + x.name + ' from bidding in this auction? Reason (kept in Activity):', '') : '';
        if (note === null) return;
        act('PATCH', '/api/admin/auctions/' + encodeURIComponent(a.id) + '/bidders/' + encodeURIComponent(x.userId), { status: block ? 'blocked' : 'active', note: note }, block ? 'Blocked.' : 'Unblocked.');
      };
    });
  }

  function editItem(i) {
    var k = K(), a = cur.auction, hasBids = i && i.bidCount > 0, picId = i ? i.pictureId : null;
    var b = k.sheet('<h2 class="sheet-title">' + (i ? 'Edit ' + esc(i.itemNo) : 'Add an item') + '</h2><form id="itF">' +
      '<div class="row2"><div><label class="field" for="itNo">Item number</label><input class="input" id="itNo" maxlength="12" value="' + esc(i ? i.itemNo : '') + '" placeholder="automatic (A-01…)"></div>' +
      '<div><label class="field" for="itOrd">Order</label><input class="input" id="itOrd" type="number" step="1" value="' + (i ? i.displayOrder : '') + '" placeholder="automatic"></div></div>' +
      '<label class="field" for="itN">Name</label><input class="input" id="itN" maxlength="120" required value="' + esc(i ? i.name : '') + '">' +
      '<label class="field" for="itD">Description</label><textarea class="input" id="itD" rows="4" maxlength="3000">' + esc(i ? i.description : '') + '</textarea>' +
      '<label class="field">Picture</label><div class="au-pic" id="itPrev">' + (picId ? '<img alt="" src="' + esc(pic(picId)) + '">' : '') + '</div>' +
      '<input type="file" id="itFile" accept="image/jpeg,image/png"> ' + (picId ? '<button class="btn btn-ghost btn-sm" type="button" id="itNoPic">Remove picture</button>' : '') + '<p class="small muted" id="itMsg">JPG or PNG; resized on this computer, with a thumbnail.</p>' +
      '<div class="row2"><div><label class="field" for="itP">Starting price ($)</label><input class="input" id="itP" type="number" min="1" step="1" required value="' + (i ? i.minPrice : '') + '"' + (hasBids ? ' disabled title="There are bids already"' : '') + '></div>' +
      '<div><label class="field" for="itV">Estimated value ($, optional, for the treasurer)</label><input class="input" id="itV" type="number" min="0" step="1" value="' + (i && i.estValue != null ? i.estValue : '') + '"></div></div>' +
      '<label class="field" for="itDo">Donated by (optional; admins only)</label><input class="input" id="itDo" maxlength="120" value="' + esc(i ? i.donor : '') + '">' +
      '<label class="field" for="itS">Status</label><select class="input" id="itS">' + ['active', 'draft', 'withdrawn'].map(function (s) { return '<option value="' + s + '"' + ((i ? i.status : 'active') === s ? ' selected' : '') + (hasBids && s === 'draft' ? ' disabled' : '') + '>' + IST[s] + '</option>'; }).join('') + '</select>' +
      '<div class="actions"><button class="btn btn-primary" type="submit">Save</button>' + (i && !hasBids ? '<button class="btn btn-ghost" type="button" id="itDel">Delete</button>' : '') + '<button class="btn btn-ghost" type="button" data-close>Cancel</button></div></form>');
    b.querySelector('#itFile').onchange = function () {
      var f = this.files && this.files[0]; if (!f) return;
      $('itMsg').textContent = 'Uploading…';
      k.uploadPicture(f).then(function (id) { picId = id; $('itPrev').innerHTML = '<img alt="" src="' + esc(pic(id)) + '">'; $('itMsg').textContent = 'Uploaded.'; }).catch(function (x) { $('itMsg').textContent = x.message; });
    };
    if (b.querySelector('#itNoPic')) b.querySelector('#itNoPic').onclick = function () { picId = null; $('itPrev').innerHTML = ''; };
    if (b.querySelector('#itDel')) b.querySelector('#itDel').onclick = function () {
      if (!window.confirm('Delete ' + i.itemNo + '?')) return;
      S.api('DELETE', '/api/admin/auction-items/' + encodeURIComponent(i.id)).then(function () { k.closeSheet(); k.toast('Deleted.'); drawAuction(a.id); }).catch(function (x) { k.toast(x.message); });
    };
    b.querySelector('#itF').onsubmit = function (ev) {
      ev.preventDefault();
      var body = { itemNo: $('itNo').value, name: $('itN').value, description: $('itD').value, pictureId: picId, estValue: $('itV').value === '' ? null : Number($('itV').value),
        donor: $('itDo').value, status: $('itS').value };
      if ($('itOrd').value !== '') body.displayOrder = Number($('itOrd').value);
      if (!hasBids) body.minPrice = Number($('itP').value);
      if (i && i.status === 'withdrawn' && body.status === 'withdrawn') delete body.status;
      if (i && body.status === 'withdrawn' && i.status !== 'withdrawn' && !window.confirm('Withdraw ' + i.itemNo + '? Bidders won’t see it and it can’t be won.')) return;
      S.api(i ? 'PATCH' : 'POST', i ? '/api/admin/auction-items/' + encodeURIComponent(i.id) : '/api/admin/auctions/' + encodeURIComponent(a.id) + '/items', body)
        .then(function () { k.closeSheet(); k.toast('Saved.'); drawAuction(a.id); }).catch(function (x) { k.toast(x.message, 5000); });
    };
  }

  // Full history (admins only), with retract
  function bids(i) {
    var k = K();
    S.api('GET', '/api/admin/auction-items/' + encodeURIComponent(i.id) + '/bids').then(function (j) {
      var b = k.sheet('<h2 class="sheet-title">Bids · ' + esc(i.itemNo + ' ' + i.name) + '</h2><div class="tbl-wrap"><table class="tbl"><thead><tr><th>When</th><th>Who</th><th>Amount</th><th></th></tr></thead><tbody>' +
        j.bids.map(function (x, n) {
          return '<tr' + (x.status === 'retracted' ? ' class="muted"' : '') + '><td>' + esc(when(x.at)) + '</td><td>' + esc(x.name || '') + (x.bidderNo ? ' <small>#' + x.bidderNo + '</small>' : '') +
            (x.source === 'admin' ? '<br><small class="muted">entered by ' + esc(x.enteredBy || 'an admin') + '</small>' : '') + '</td>' +
            '<td>' + (x.status === 'retracted' ? '<s>' + money(x.amount) + '</s><br><small>Retracted: ' + esc(x.retractReason) + '</small>' : '<b>' + money(x.amount) + '</b>') + '</td>' +
            '<td>' + (x.status === 'valid' ? '<button class="btn btn-ghost btn-sm" type="button" data-retract="' + n + '">Retract</button>' : '') + '</td></tr>';
        }).join('') + '</tbody></table></div><div class="actions"><button class="btn btn-ghost" type="button" data-close>Close</button></div>');
      b.querySelectorAll('[data-retract]').forEach(function (el) {
        el.onclick = function () {
          var x = j.bids[Number(el.dataset.retract)];
          var reason = window.prompt('Retract ' + money(x.amount) + ' by ' + x.name + '?\nThe next highest bid ' + (cur.auction.status === 'closed' ? 'wins' : 'leads') + '. Reason (kept in Activity):', '');
          if (!reason) return;
          S.api('POST', '/api/admin/auction-bids/' + encodeURIComponent(x.id) + '/retract', { reason: reason }).then(function () { k.closeSheet(); k.toast('Retracted.'); drawAuction(cur.auction.id); }).catch(function (e) { k.toast(e.message); });
        };
      });
    }).catch(function (x) { k.toast(x.message); });
  }

  // A bid someone gave by phone or in person
  function enterBid(i) {
    var k = K(), pick = null;
    var b = k.sheet('<h2 class="sheet-title">Enter a bid · ' + esc(i.itemNo) + '</h2><p class="small muted">For someone who can bid in this auction and gave you their bid (e.g. by phone). Please confirm they know the guidelines. Same rules as online.</p>' +
      '<label class="field" for="ebQ">Person</label><input class="input" id="ebQ" placeholder="Name or email"><div id="ebL" class="ag-list"></div>' +
      '<label class="field" for="ebA">Amount (at least ' + money(i.nextMin) + ')</label><input class="input" id="ebA" type="number" min="' + i.nextMin + '" step="1" value="' + i.nextMin + '">' +
      '<div class="actions"><button class="btn btn-primary" type="button" id="ebOk" disabled>Enter bid</button><button class="btn btn-ghost" type="button" data-close>Cancel</button></div>');
    var q = b.querySelector('#ebQ');
    q.oninput = function () {
      clearTimeout(q.t); q.t = setTimeout(function () {
        if (q.value.trim().length < 2) { $('ebL').innerHTML = ''; return; }
        S.api('GET', '/api/admin/users?q=' + encodeURIComponent(q.value.trim())).then(function (j) {
          var l = j.users.filter(function (u) { return !u.blockedAt && cur.auction.audiences.indexOf(groupOf(u)) >= 0; }).slice(0, 8);
          $('ebL').innerHTML = l.length ? l.map(function (u, n) { return '<button type="button" class="btn btn-ghost btn-sm btn-block" data-u="' + n + '">' + esc(u.name || '') + ' · ' + esc(u.email || '') + '</button>'; }).join('') : '<p class="small muted">No one found who can bid in this auction.</p>';
          $('ebL').querySelectorAll('[data-u]').forEach(function (el) { el.onclick = function () { pick = l[Number(el.dataset.u)]; q.value = pick.name + ' · ' + pick.email; $('ebL').innerHTML = ''; $('ebOk').disabled = false; }; });
        }).catch(function () {});
      }, 300);
    };
    b.querySelector('#ebOk').onclick = function () {
      var amt = Number($('ebA').value);
      if (!window.confirm('Enter ' + money(amt) + ' for ' + pick.name + ' on ' + i.itemNo + '?')) return;
      S.api('POST', '/api/admin/auction-items/' + encodeURIComponent(i.id) + '/bids', { userId: pick.userId, amount: amt })
        .then(function () { k.closeSheet(); k.toast('Bid entered.'); drawAuction(cur.auction.id); }).catch(function (x) { k.toast(x.message, 5000); });
    };
  }

  // Report: totals, items with winners and contacts, CSV downloads (items, bid log), print
  function report(a) {
    var k = K();
    if (!window.confirm('Open the report? It includes winners’ names, emails and phone numbers.\n\nKeep downloads safe, share them only with the center team and the treasurer, and delete them when done. Opening it is recorded in Activity.')) return;
    S.api('GET', '/api/admin/auctions/' + encodeURIComponent(a.id) + '/report').then(function (r) {
      var T = r.totals, closed = r.auction.status === 'closed';
      var rows = r.items.map(function (i) {
        return '<tr><td>' + esc(i.itemNo) + '</td><td>' + esc(i.name) + '</td><td>' + IST[i.status] + '</td><td>' + money(i.price) + '</td><td>' + money(i.estValue) + '</td><td>' + esc(i.person) + (i.bidderNo ? ' #' + i.bidderNo : '') +
          '<br><small>' + esc(i.email) + (i.phone ? ' · ' + esc(k.phone(i.phone)) : '') + '</small></td><td>' + (PAY[i.paymentStatus] || '') + (i.paymentNote ? '<br><small>' + esc(i.paymentNote) + '</small>' : '') + '</td></tr>';
      }).join('');
      var b = k.sheet('<h2 class="sheet-title">Report · ' + esc(r.auction.title) + '</h2>' + (closed ? '' : '<p class="notice small">Bidding is still open: amounts are current high bids, not final.</p>') +
        '<div class="kpi-grid">' + k.tile('Raised', money(closed ? T.raised : T.leadingNow)) + k.tile('Paid', money(T.paid)) + k.tile('Outstanding', money(T.outstanding)) + k.tile('Sold / unsold', T.sold + ' / ' + T.unsold) +
        k.tile('Bidders', T.bidders) + k.tile('Bids', T.bids) + k.tile('Est. value of sold items', money(T.estValue)) + '</div>' +
        '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>#</th><th>Item</th><th>Status</th><th>' + (closed ? 'Price' : 'High bid') + '</th><th>Est. value</th><th>' + (closed ? 'Winner' : 'Leading') + '</th><th>Payment</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
        '<div class="actions"><button class="btn btn-primary" type="button" id="rpCsv">Items CSV</button><button class="btn btn-ghost" type="button" id="rpTr">Treasurer CSV</button><button class="btn btn-ghost" type="button" id="rpBids">Bid log CSV</button><button class="btn btn-ghost" type="button" id="rpPrint">Print</button><button class="btn btn-ghost" type="button" data-close>Close</button></div>');
      var slug = r.auction.title.replace(/[^\w]+/g, '-').slice(0, 40);
      b.querySelector('#rpCsv').onclick = function () {
        k.saveFile(slug + '-items.csv', csv([['Item', 'Name', 'Donor', 'Status', 'Starting price', 'Est. value', closed ? 'Price' : 'High bid', 'Bids', 'Bidder #', 'Name', 'Email', 'Phone', 'Payment', 'Payment note']]
          .concat(r.items.map(function (i) { return [i.itemNo, i.name, i.donor, IST[i.status], i.minPrice, i.estValue, i.price, i.bidCount, i.bidderNo, i.person, i.email, i.phone, PAY[i.paymentStatus] || '', i.paymentNote]; }))), 'text/csv;charset=utf-8');
      };
      // For donation records: winners, amount paid and the item's estimated value (the treasurer works out receipts)
      b.querySelector('#rpTr').onclick = function () {
        k.saveFile(slug + '-treasurer.csv', csv([['Name', 'Email', 'Phone', 'Item', 'Item name', 'Amount', 'Est. value', 'Payment', 'Note']]
          .concat(r.items.filter(function (i) { return i.status === 'sold'; }).map(function (i) { return [i.person, i.email, i.phone, i.itemNo, i.name, i.price, i.estValue, PAY[i.paymentStatus] || '', i.paymentNote]; }))), 'text/csv;charset=utf-8');
      };
      b.querySelector('#rpBids').onclick = function () {
        k.saveFile(slug + '-bids.csv', csv([['Time (Minneapolis)', 'Item', 'Bidder #', 'Name', 'Amount', 'Status', 'Entered', 'Retract reason']]
          .concat(r.bids.map(function (x) { return [when(x.at), x.itemNo, x.bidderNo, x.name, x.amount, x.status, x.source === 'admin' ? 'by admin' : 'online', x.reason]; }))), 'text/csv;charset=utf-8');
      };
      b.querySelector('#rpPrint').onclick = function () {
        var w = window.open('', '_blank'); if (!w) { k.toast('Please allow pop-ups to print.'); return; }
        w.document.write('<!doctype html><meta charset="utf-8"><title>' + esc(r.auction.title) + ' report</title><style>body{font:14px system-ui,sans-serif;padding:24px;color:#222}h1{font-family:Georgia,serif;color:#043a5b}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #ccc;padding:6px;text-align:left;vertical-align:top}small{color:#666}@media print{button{display:none}}</style>' +
          '<h1>' + esc(r.auction.title) + '</h1><p>Closed ' + esc(when(r.auction.endsAt)) + ' · Raised ' + money(closed ? T.raised : T.leadingNow) + ' · Paid ' + money(T.paid) + ' · Outstanding ' + money(T.outstanding) + '</p>' +
          '<table><thead><tr><th>#</th><th>Item</th><th>Status</th><th>Price</th><th>Est. value</th><th>Winner</th><th>Payment</th></tr></thead><tbody>' + rows + '</tbody></table>' +
          '<p><small>Science of Spirituality Minneapolis Meditation Center · private: center team and treasurer only</small></p><button onclick="window.print()">Print</button>');
        w.document.close();
      };
    }).catch(function (x) { k.toast(x.message); });
  }
  function csv(rows) { return '﻿' + rows.map(function (r) { return r.map(function (v) { v = v == null ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(','); }).join('\r\n') + '\r\n'; }

  window.ADMIN_AUCTION = { drawList: drawList, drawAuction: drawAuction };
})();
