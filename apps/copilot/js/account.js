/* Meditation Copilot — account: welcome / sign-in (required from v0.23; guest mode was retired: data already on
   a phone in guest mode is added to the account at the first sign-in), Account & settings sheet, reconnect */
(function () {
  'use strict';
  var MC = window.MC, $ = MC.$, CFG = window.MC_CONFIG || {};
  var DAY = 86400000;
  var acct = Object.assign({ mode: null, email: '', guestAckAt: 0, lastExportAt: 0, snoozeUntil: 0, persisted: null },
    MC.store.get(MC.KEYS.account, {}));
  function save() { MC.store.set(MC.KEYS.account, acct); }
  function open(d) { if (d.showModal) d.showModal(); else d.setAttribute('open', ''); }
  function close(d) { if (d.close) d.close(); else d.removeAttribute('open'); }
  function signedIn() { return acct.mode === 'google' || acct.mode === 'microsoft' || acct.mode === 'test'; }
  function prov(id) { return MC.sync && MC.sync.providers[id]; }

  MC.account = {
    mode: function () { return acct.mode || 'none'; },
    email: function () { return acct.email || ''; },
    isGuest: function () { return acct.mode === 'guest'; },
    signedIn: signedIn,
    setMode: function (mode, email) {
      acct.mode = mode; acct.email = email || ''; save();
      hideWelcome(); renderBadge(); renderBanner();
    },
    noteExport: function () { acct.lastExportAt = Date.now(); save(); renderBadge(); },
    showWelcome: showWelcome,
    renderBanner: renderBanner
  };

  /* ---------- Sign-in buttons ---------- */
  function providerButtons() {
    return ['google', 'microsoft'].map(function (k) {
      var p = prov(k), ready = p && p.ready;
      return '<button class="btn btn-signin" data-provider="' + k + '"' + (ready ? '' : ' disabled aria-disabled="true"') + '>' +
        (k === 'google' ? '<span class="g-logo" aria-hidden="true">G</span>' : '<span class="ms-logo" aria-hidden="true"><i></i><i></i><i></i><i></i></span>') +
        'Continue with ' + (k === 'google' ? 'Google' : 'Microsoft') + (ready ? '' : ' <small>coming soon</small>') + '</button>';
    }).join('') +
      (prov('test') && prov('test').ready ? '<div class="small test-signin"><b>Local test sign-in</b> (this computer only)<input type="email" class="text-input" data-test-email placeholder="any email, e.g. priya@example.com" style="margin:6px 0">' +
        '<button class="btn btn-ghost btn-sm btn-block" data-provider="test" type="button">Sign in as test user</button></div>' : '');
  }
  function onProvider(e) {
    var b = e.target.closest('[data-provider]'); if (!b || b.disabled) return;
    var id = b.dataset.provider, wasGuest = acct.mode === 'guest' && MC.sessions.count() > 0;
    var opts = id === 'test' ? { email: (b.parentNode.querySelector('[data-test-email]') || {}).value } : undefined;
    b.disabled = true;
    MC.sync.signIn(id, opts).then(function () {
      close($('accountDlg'));
      MC.toast('Signed in. ' + (wasGuest ? 'Your guest data was added to ' : 'Your data is saved in ') + prov(id).storeName + '.', 4000);
      MC.route();
      MC.maybeAskUserType();
    }).catch(function (er) {
      MC.toast(er.message || 'Sign-in failed.', 4500);
      MC.diag.add('signin_error', { provider: id, msg: String(er.message || er) });
    }).then(function () { b.disabled = false; });
  }

  /* ---------- Welcome: sign-in is required (v0.23) ---------- */
  function showWelcome() {
    $('welcomeProviders').innerHTML = providerButtons();
    var g = acct.mode === 'guest';
    $('welcomeLead').innerHTML = g
      ? '<b>Copilot now asks everyone to sign in.</b> Your sittings and roadmap on this phone are kept and added to your account when you sign in. Your data is saved privately in your own Google Drive or OneDrive.'
      : 'Sign in to start. Your sittings and reflections are saved privately in your own Google Drive or OneDrive, in a folder only this app can use.';
    $('welcome').hidden = false;
    document.body.classList.add('welcome-open');
  }
  function hideWelcome() { $('welcome').hidden = true; document.body.classList.remove('welcome-open'); }
  $('welcomeProviders').addEventListener('click', onProvider);

  /* ---------- Header badge ---------- */
  var ICON = { ok: '✓', syncing: '⟳', connecting: '⟳', waiting: '⟳', 'needs-auth': '!', error: '⚠', offline: '⦸', idle: '' };
  function renderBadge() {
    var b = $('accountBtn'), st = MC.sync ? MC.sync.state().status : 'idle';
    // v0.31: the person's first name (the sign-in provider only if we don't know their name yet)
    var first = signedIn() ? (MC.displayName() || '').split(/\s+/)[0] : '';
    var label = first ? first.slice(0, 14) : acct.mode === 'google' ? 'Google' : acct.mode === 'microsoft' ? 'Microsoft' : acct.mode === 'test' ? 'Test' : 'Account';
    var icon = signedIn() ? (ICON[st] || '') : '';
    var dot = needsBackup() || (signedIn() && (st === 'needs-auth' || st === 'error'));
    // v0.42: just the person (or their photo, when we have one) with a small mark: ✓ signed in, ! signed out (timed out), ? never signed in
    var mark = !signedIn() ? 'never' : (st === 'needs-auth' || st === 'error') ? 'expired' : 'ok';
    var face = acct.picture ? '<img class="acct-photo" src="' + MC.esc(acct.picture) + '" alt="" referrerpolicy="no-referrer">' : MC.ui('user', 22);
    b.innerHTML = '<span class="acct-ic" aria-hidden="true">' + face + '<span class="acct-mark mk-' + mark + '">' + ({ ok: '✓', expired: '!', never: '?' })[mark] + '</span></span>' +
      (first && mark !== 'never' ? '<span class="acct-name" aria-hidden="true">' + MC.esc(first) + '</span>' : '') +   // v0.45: the first name under the icon, when there is room
      (dot && mark === 'ok' ? '<span class="dot" aria-hidden="true"></span>' : '');
    b.classList.add('icon-only');
    b.title = mark === 'ok' ? 'Signed in' + (first ? ' as ' + first : '') : mark === 'expired' ? 'Signed out: tap to sign in again' : 'Not signed in: tap to sign in';
    b.setAttribute('aria-label', 'Account: ' + label + (mark === 'expired' ? ', signed out' : mark === 'never' ? ', not signed in' : '') + (first ? ' (' + (acct.mode === 'google' ? 'Google' : acct.mode === 'microsoft' ? 'Microsoft' : acct.mode) + ')' : '') + (signedIn() ? ', sync ' + st : ''));
  }

  /* ---------- Today banners: reconnect (signed in) or backup reminder (guest) ---------- */
  function needsBackup() {
    if (acct.mode !== 'guest' || MC.sessions.count() < 3) return false;
    return !acct.lastExportAt || Date.now() - acct.lastExportAt > 30 * DAY;
  }
  function renderBanner() {
    var el = $('backupBanner');
    if (!el) return;
    var st = MC.sync ? MC.sync.state().status : 'idle';
    // v0.33: Google's sign-in for saving to Drive lasts about an hour, so "Reconnect" used to appear almost every time the app was opened.
    // Nothing is lost (it all stays on this device), so ask only when nothing has been saved for 2 days. The ! on the account button still shows.
    if (signedIn() && st === 'needs-auth' && Date.now() - (MC.sync.lastSyncAt() || 0) > 2 * DAY) {
      var p = prov(acct.mode);
      el.innerHTML = '<b>🔄 Reconnect to ' + MC.esc(p.storeName) + '</b><p class="small" style="margin:4px 0 10px">For your security, ' + MC.esc(p.name) +
        ' sign-in expires after a while. Reconnect to save your latest sittings. Nothing is lost in the meantime; everything stays on this device until then.</p>' +
        '<button class="btn btn-gold btn-sm btn-block" id="bbReconnect">Reconnect ' + MC.esc(p.name) + '</button>';
      el.hidden = false;
      $('bbReconnect').addEventListener('click', function () { reconnect().catch(function () {}); });
      return;
    }
    if (!needsBackup() || Date.now() < acct.snoozeUntil) { el.hidden = true; return; }
    var days = acct.lastExportAt ? Math.floor((Date.now() - acct.lastExportAt) / DAY) : null;
    el.innerHTML = '<b>💾 Keep your sittings safe</b><p class="small" style="margin:4px 0 10px">You are using guest mode, so your ' +
      MC.sessions.count() + ' sittings live only on this device. ' + (days ? 'Your last export was ' + days + ' days ago.' : 'You have not exported a backup yet.') +
      ' Or sign in to keep them in your own drive.</p>' +
      '<div class="tool-row two" style="margin-top:0"><button class="btn btn-gold btn-sm" id="bbExport">Export CSV</button><button class="btn btn-ghost btn-sm" id="bbLater">Remind me later</button></div>';
    el.hidden = false;
    $('bbExport').addEventListener('click', function () { MC.exportCSV(); renderBanner(); });
    $('bbLater').addEventListener('click', function () { acct.snoozeUntil = Date.now() + 7 * DAY; save(); renderBanner(); });
  }
  function reconnect() {
    return MC.sync.reconnect().then(function () { close($('accountDlg')); MC.toast('Reconnected. Your data is in sync.'); })
      .catch(function (e) { MC.toast(e.message || 'Could not reconnect.', 4500); throw e; });
  }

  /* ---------- Account sheet ---------- */
  function ago(ms) {
    if (!ms) return 'not yet';
    var m = Math.round((Date.now() - ms) / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return m + ' min ago';
    var h = Math.round(m / 60);
    if (h < 24) return h + ' hr ago';
    return Math.round(h / 24) + ' days ago';
  }
  var STATUS_TEXT = {
    ok: 'Up to date', syncing: 'Syncing…', connecting: 'Connecting…', 'needs-auth': 'Reconnect needed',
    error: 'Sync problem', offline: 'Offline, will sync when back online', idle: 'Waiting to sync', waiting: 'Will sync when it can'
  };
  function renderSheet() {
    var st = MC.sync.state(), html = '';
    var days = acct.lastExportAt ? Math.floor((Date.now() - acct.lastExportAt) / DAY) : null;

    if (signedIn()) {
      var p = prov(acct.mode);
      html += '<div class="signed-card"><div><b>Signed in with ' + MC.esc(p.name) + '</b>' +
        (acct.email ? '<div class="small muted">' + MC.esc(acct.email) + '</div>' : '') + '</div>' +
        '<div class="small" style="margin-top:8px">' + (acct.mode === 'test' ? 'Local test only: saved in this browser.' : 'Saved privately in your ' + MC.esc(p.storeName) +
        (acct.mode === 'microsoft' ? ' (Apps › Meditation Copilot)' : ' (hidden app folder)') + '.') + '</div>' +
        '<div class="small" style="margin-top:4px"><b>Sync:</b> ' + MC.esc(STATUS_TEXT[st.status] || st.status) + ' · last synced ' + ago(MC.sync.lastSyncAt()) + '</div>' +
        (st.status === 'error' && st.error ? '<div class="small" style="color:var(--danger);margin-top:4px">' + MC.esc(st.error) + '</div>' : '') +
        // v0.50 (B-060): a dropped connection is not a problem: say so calmly
        (st.status === 'waiting' ? '<div class="small muted" style="margin-top:4px">Couldn\u2019t reach ' + MC.esc(p.storeName) + ' just now. Your sittings are safe on this phone and will sync when it can.</div>' : '') +
        '<div class="tool-row two" style="margin-top:12px">' +
        (st.status === 'needs-auth'
          ? '<button class="btn btn-gold btn-sm" id="acReconnect">Reconnect</button>'
          : '<button class="btn btn-soft btn-sm" id="acSync">⟳ Sync now</button>') +
        '<button class="btn btn-ghost btn-sm" id="acSignOut">Sign out</button></div></div>';
    } else {
      html += '<div class="section-title" style="margin-top:16px">Sign in to keep your data safe</div>' +
        '<p class="small muted" style="margin:-6px 0 10px">Your data is saved privately in your own drive, in a folder only this app can use. We never see it.</p>' +
        '<div class="stack" style="margin-top:0" id="sheetProviders">' + providerButtons() + '</div>';
    }

    html += MC.nameSheetHTML ? MC.nameSheetHTML() : '';
    if (MC.events && MC.events.accountHTML) html += MC.events.accountHTML();
    if (MC.buddiesAccountHTML) html += MC.buddiesAccountHTML();

    html += '<div class="section-title" style="margin-top:20px">Your data</div>' +
      '<p class="small" style="margin:-6px 0 10px">' + MC.sessions.count() + ' sittings · last CSV export: ' +
      (days === null ? 'never' : days === 0 ? 'today' : days + ' day' + (days === 1 ? '' : 's') + ' ago') + '</p>' +
      '<div class="tool-row two" style="margin-top:0"><button class="btn btn-ghost btn-sm" id="acExport">⬇ Export CSV</button><a class="btn btn-ghost btn-sm" href="#insights" id="acImport">⬆ Import (Insights)</a></div>';

    html += '<div class="section-title" style="margin-top:20px">Appearance</div>' +
      '<div class="seg" id="themeSeg" role="radiogroup" aria-label="Theme">' +
      ['auto', 'light', 'dark'].map(function (t) {
        var on = MC.themePref() === t;
        return '<button role="radio" aria-checked="' + on + '" class="' + (on ? 'on' : '') + '" data-theme="' + t + '">' + { auto: 'Automatic', light: 'Light', dark: 'Dark' }[t] + '</button>';
      }).join('') + '</div>';

    html += '<div class="section-title" style="margin-top:20px">Privacy &amp; support</div>' +
      '<div class="toggle" style="border-top:0;margin-top:0;padding-top:0"><div><b>Share anonymous usage statistics</b><div class="small muted">Counts like "sitting saved". No personal data. Helps improve the app.</div></div>' +
      '<label class="switch"><input type="checkbox" id="acStats"' + (MC.settings.analyticsOptOut ? '' : ' checked') + ' aria-label="Share anonymous usage statistics"><span></span></label></div>' +
      (MC.openFeedback ? '<button class="btn btn-soft btn-sm btn-block" id="acSuggest" style="margin:0 0 10px">' + MC.ui('bulb', 16) + ' Send a suggestion to the center</button><div class="tool-row two" style="margin:0 0 10px"><button class="btn btn-ghost btn-sm" id="acTour" type="button">🧭 Take the tour</button><button class="btn btn-ghost btn-sm" id="acStart" type="button">✓ Getting started</button></div>' : '') +
      '<button class="btn btn-soft btn-sm btn-block" id="acDiag">🩺 Send diagnostics to support</button>' +
      '<p class="small muted" style="margin:8px 0 0">Shares a technical log (' + MC.diag.all().length + ' events, no reflections or personal details) only when you tap this.</p>' +
      '<p class="small" style="margin:14px 0 0"><a href="' + MC.esc(CFG.privacyPolicyUrl || 'privacy.html') + '" target="_blank" rel="noopener">Privacy notice</a> · ' +
      '<a href="https://wa.me/16122164444" target="_blank" rel="noopener">WhatsApp</a> · <a href="mailto:' + MC.esc(CFG.support.email) + '">' + MC.esc(CFG.support.email) + '</a></p>' +
      '<p class="small muted" style="margin:10px 0 0">Version ' + MC.esc(MC.VERSION) + ' · Prototype only. Not an official or approved Science of Spirituality app.</p>';
    $('accountBody').innerHTML = html;

    if ($('sheetProviders')) $('sheetProviders').addEventListener('click', onProvider);
    if ($('acSuggest')) $('acSuggest').addEventListener('click', function () { close($('accountDlg')); MC.openFeedback('suggestion'); });
    if ($('acTour')) $('acTour').addEventListener('click', function () { close($('accountDlg')); MC.tour(); });
    if ($('acStart')) $('acStart').addEventListener('click', function () { close($('accountDlg')); MC.gettingStarted.show(); });
    if ($('acName')) $('acName').addEventListener('click', function () { var n = window.prompt('What should we call you?', MC.displayName() || ''); if (n === null) return; MC.profile.name = n.trim().slice(0, 40); MC.saveProfile(); close($('accountDlg')); MC.toast(n.trim() ? 'Nice to meet you, ' + MC.firstName() + ' 🙏' : 'Name cleared.'); });
    if (MC.events && MC.events.bindAccount) MC.events.bindAccount(function () { close($('accountDlg')); });
    if (MC.bindBuddiesAccount) MC.bindBuddiesAccount(function () { close($('accountDlg')); });
    if ($('acSync')) $('acSync').addEventListener('click', function () { MC.sync.run(); });
    if ($('acReconnect')) $('acReconnect').addEventListener('click', function () { reconnect().catch(function () {}); });
    if ($('acSignOut')) $('acSignOut').addEventListener('click', signOut);
    $('acExport').addEventListener('click', function () { MC.exportCSV(); renderSheet(); });
    $('acImport').addEventListener('click', function () { close($('accountDlg')); });
    $('themeSeg').addEventListener('click', function (e) {
      var b = e.target.closest('[data-theme]'); if (!b) return;
      MC.setTheme(b.dataset.theme); renderSheet();
    });
    $('acStats').addEventListener('change', function () { MC.saveSettings({ analyticsOptOut: !$('acStats').checked }); });
    $('acDiag').addEventListener('click', sendDiagnostics);
  }
  // v0.50 (B-061): when the sign-in has expired, one tap signs in again and syncs, without opening the Account sheet.
  // If that's cancelled or fails, the sheet opens. When signed in, the button opens the sheet as before.
  var quick = false;
  $('accountBtn').addEventListener('click', function () {
    var st = MC.sync ? MC.sync.state().status : 'idle';
    if (signedIn() && acct.mode !== 'test' && st === 'needs-auth' && !quick) {
      quick = true; MC.diag.add('quick_reconnect', { provider: acct.mode });
      MC.sync.reconnect().then(function () { MC.toast('Signed in again. Your data is in sync. Tap your name for account details.', 4000); })
        .catch(function (e) { MC.toast(e.message || 'Could not sign in.', 4000); renderSheet(); open($('accountDlg')); })
        .then(function () { quick = false; });
      return;
    }
    renderSheet(); open($('accountDlg'));
  });
  $('accountClose').addEventListener('click', function () { close($('accountDlg')); });

  function signOut() {
    var p = prov(acct.mode);
    if (!window.confirm('Sign out of ' + p.name + '? Your data stays safe in your ' + p.storeName + '.')) return;
    var remove = window.confirm('Also remove your sittings and reflections from this device?\n\nOK = remove from this device (recommended on shared devices)\nCancel = keep a copy on this device');
    MC.sync.signOut(remove).then(function () {
      acct.mode = null; acct.email = ''; save();
      close($('accountDlg')); renderBadge();
      MC.toast('Signed out.');
      showWelcome(); MC.route();
    });
  }

  /* ---------- Send diagnostics ---------- */
  function sendDiagnostics() {
    var text = MC.diag.report();
    MC.diag.add('diagnostics_shared');
    var subject = 'Meditation Copilot diagnostics (' + MC.VERSION + ')';
    var file = null;
    try { file = new File([text], 'meditation-copilot-diagnostics.txt', { type: 'text/plain' }); } catch (e) {}
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: subject, text: 'Diagnostics for ' + CFG.support.email }).catch(function () {});
      return;
    }
    var url = URL.createObjectURL(new Blob([text], { type: 'text/plain' })), a = document.createElement('a');
    a.href = url; a.download = 'meditation-copilot-diagnostics.txt'; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 500);
    var body = 'Hello,\n\nI need help with Meditation Copilot. Describe the problem here:\n\n\n' +
      '(Please attach the file "meditation-copilot-diagnostics.txt" that was just downloaded.)\n\n' +
      'App version ' + MC.VERSION + ' · ' + navigator.userAgent;
    location.href = 'mailto:' + CFG.support.email + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
    MC.toast('Diagnostics file downloaded. Please attach it to the email.', 4500);
  }

  MC.on('data', function () { renderBadge(); if (MC.current === 'home') renderBanner(); });
  MC.on('sync', function () {
    renderBadge();
    if (MC.current === 'home') renderBanner();
    var d = $('accountDlg'); if (d && d.open) renderSheet();
  });
  renderBadge();
})();
