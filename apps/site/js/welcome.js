/* sosmn.org/welcome — the first sign-in for satsang members, initiates and sevadars (v0.27).
 * The center sends this link (email, WhatsApp, a poster at satsang). People an admin added by email
 * find their status and seva teams already in place when they sign in with that same email.
 */
(function () {
  'use strict';
  var S = window.SOS, $ = function (id) { return document.getElementById(id); }, esc = S.esc, box = $('wBody');

  function signedOut() {
    box.innerHTML = '<section class="card welcome-card"><p class="welcome-om" aria-hidden="true">🙏</p><h1>Welcome to sosmn.org</h1>' +
      '<p>The Minneapolis Meditation Center’s site for programs and satsangs, the newsletter, your seva teams and Meditation Copilot.</p>' +
      '<ol class="welcome-steps"><li><b>Sign in once</b> with <b>the email address the center sends messages to</b>, using Google or Microsoft.</li>' +
      '<li><b>Check your details</b> (name, phone, ZIP code, primary culture).</li><li>See <b>your seva teams</b> and upcoming programs.</li></ol>' +
      '<p><button class="btn btn-primary" type="button" id="wSign">Sign in</button></p>' +
      '<details class="how"><summary>My email isn’t Gmail or Outlook</summary><p class="small">You can still sign in with Google: on the Google sign-in page choose <b>Create account → Use my current email address instead</b>. ' +
      'It’s free, and you keep using your own email. Or ask us to note another email for you: <a href="mailto:MinneapolisCenter@sos.org">MinneapolisCenter@sos.org</a>.</p></details>' +
      '<p class="small muted">🔒 Your details are kept confidential by the center’s volunteers and never shared. <a href="/privacy/">Privacy notice</a></p></section>';
    $('wSign').onclick = function () { var b = $('signInBtn'); if (b) b.click(); };
  }

  function signedIn() {
    var s = S.session(), c = s.contact || {}, u = s.user || {};
    box.innerHTML = '<div class="card skeleton"></div>';
    S.api('GET', '/api/seva/me').catch(function () { return { teams: [] }; }).then(function (sv) {
      var teams = sv.teams || [], toAccept = teams.filter(function (t) { return t.role !== 'th' && !t.acceptedAt; });
      var ok = function (done) { return '<span class="welcome-tick' + (done ? ' on' : '') + '" aria-hidden="true">' + (done ? '✓' : '○') + '</span>'; };
      var status = u.category === 'initiate' ? 'Initiate' : u.category === 'friend' ? 'Satsangi' : '';
      box.innerHTML = '<section class="card welcome-card"><h1>Welcome, ' + esc(String(u.name || '').split(' ')[0] || 'friend') + ' 🙏</h1>' +
        '<p class="muted">Signed in as ' + esc(u.email || '') + (status ? ' · ' + status : '') + '</p>' +
        '<ul class="welcome-list">' +
          '<li>' + ok(true) + '<div><b>Signed in</b><small>Use this same account next time, on any device.</small></div></li>' +
          '<li>' + ok(!!c.confirmedAt && !!c.culture) + '<div><b>Your details</b><small>' + (c.confirmedAt ? 'Name, phone, ZIP code' + (c.culture ? '' : ' (add your primary culture if you like)') : 'Please confirm your name and contact details.') + '</small>' +
            '<button class="btn btn-ghost btn-sm" type="button" id="wDetails">Review your details</button></div></li>' +
          '<li>' + ok(teams.length && !toAccept.length) + '<div><b>Seva</b><small>' + (teams.length ? 'You’re on ' + teams.length + ' seva team' + (teams.length === 1 ? '' : 's') + ': ' + teams.map(function (t) { return esc(t.name); }).join(', ') + '.' +
              (toAccept.length ? ' <b>Please review and accept ' + (toAccept.length === 1 ? 'your role' : 'your roles') + '.</b>' : '') : 'Not on a seva team yet. You can see the teams and offer to help.') + '</small>' +
            '<a class="btn ' + (toAccept.length ? 'btn-primary' : 'btn-ghost') + ' btn-sm" href="/seva/">' + (toAccept.length ? 'Review and accept' : 'Open the Seva Portal') + '</a></div></li>' +
          '<li>' + ok(false) + '<div><b>Explore</b><small>Programs and satsangs, this week’s newsletter, and Meditation Copilot for your daily practice.</small>' +
            '<span class="sv-row"><a class="btn btn-ghost btn-sm" href="/calendar/">Calendar</a><a class="btn btn-ghost btn-sm" href="/newsletter/">Newsletter</a><a class="btn btn-ghost btn-sm" href="/copilot/">Meditation Copilot</a></span></div></li>' +
        '</ul></section>';
      $('wDetails').onclick = function () { if (S.editContact) S.editContact().then(signedIn, function () {}); };
    });
  }

  function route() { if (S.valid()) signedIn(); else signedOut(); }
  var t; S.onChange(function () { clearTimeout(t); t = setTimeout(route, 50); });
  route();
})();
