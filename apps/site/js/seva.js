/* sosmn.org/seva — the Seva Portal (v0.27). Spec: project doc SOSMN-SEVA.md.
 * Pages (in the address after #):  (none) My seva · team/<id> · invite/<token>
 * Set-up (teams, people, job roles, trainings, typical tasks) is in the admin site → Seva, for the Seva Coordinator.
 * Same sign-in as sosmn.org and Copilot. Everything is checked again by the server.
 */
(function () {
  'use strict';
  var S = window.SOS, $ = function (id) { return document.getElementById(id); }, esc = S.esc;
  var box = $('svBody'), me = null, all = null;
  var KIND = { inreach: 'Inreach', outreach: 'Outreach', team: 'Team' };
  var ROLE = { tc: 'Coordinator', tm: 'Member', th: 'Temporary helper' };
  var OPEN = { open: '', invite: 'By invitation', full: 'Full for now' };
  // The admin site for this sosmn.org: sosmn.org → admin.sosmn.org, test.sosmn.org → test-admin.sosmn.org, localhost:8000 → :8001
  function adminSite() {
    var h = location.hostname;
    if (h === 'localhost' || h === '127.0.0.1') return location.protocol + '//' + h + ':8001';
    if (/^test\./.test(h)) return 'https://test-admin.' + h.slice(5);
    return 'https://admin.' + h.replace(/^www\./, '');
  }
  // Trainings: done date, and "due for renewal" after the team's renewal period
  function trainingState(tr, d) {
    if (!d) return { ok: false, text: 'not yet' };
    var due = tr.renewMonths && d.at + tr.renewMonths * 30.44 * 86400000 < Date.now();
    return { ok: !due, due: due, text: due ? 'due for renewal' : 'done ' + day(d.at) };
  }
  function asksFor(t) {
    var a = [];
    if (t.initiateOnly) a.push('Initiates only');
    if (t.requirements.some(function (q) { return q.key === 'adult'; })) a.push('Adults only (or a parent’s OK)');
    t.trainings.forEach(function (tr) { a.push(esc(tr.name) + ' training' + (tr.renewMonths ? ' (renewed every ' + tr.renewMonths + ' months)' : '')); });
    return a;
  }
  function day(ms) { return ms ? new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/Chicago' }) : ''; }
  function iso(ms) { return new Date(ms).toLocaleDateString('en-CA', { timeZone: 'America/Chicago' }); }
  function toast(m) { var t = $('toast'); if (!t) { window.alert(m); return; } t.textContent = m; t.hidden = false; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(function () { t.classList.remove('show'); t.hidden = true; }, 3500); }
  function fail(x) { box.innerHTML = '<div class="card"><p>' + esc(x.message) + '</p><p><a href="#">Back to My seva</a></p></div>'; }
  function loading() { box.innerHTML = '<div class="card skeleton"></div>'; }
  function where(t) { var s = t.satsangId && all ? all.satsangs.filter(function (x) { return x.id === t.satsangId; })[0] : null; return s ? s.name : 'Center'; }
  function roleTag(r, name, until) { return '<span class="tag' + (r === 'tc' ? ' ok' : '') + '">' + ROLE[r] + (name ? ' · ' + esc(name) : '') + (r === 'th' && until ? ' · until ' + esc(day(until)) : '') + '</span>'; }
  function signInCard(msg) {
    box.innerHTML = '<div class="sec-head page-head"><h1>Seva</h1></div><div class="card"><p>' + (msg || 'Seva is selfless service. Sign in to see your seva teams, answer an invitation, or offer to help.') + '</p>' +
      '<p><button class="btn btn-primary" type="button" id="svSign">Sign in</button></p></div>';
    $('svSign').onclick = function () { var b = $('signInBtn'); if (b) b.click(); };
  }
  function loadAll(force) { return all && !force ? Promise.resolve(all) : S.api('GET', '/api/seva/teams' + (me && me.isCoordinator ? '?all=1' : '')).then(function (j) { all = j; return j; }); }

  /* ---------- My seva ---------- */
  function drawHome() {
    loading();
    Promise.all([S.api('GET', '/api/seva/me'), loadAll(true)]).then(function (r) {
      me = r[0];
      var h = '<div class="sec-head page-head"><h1>Seva</h1>' + (me.isCoordinator ? '<a class="btn btn-ghost btn-sm" href="' + adminSite() + '/#seva" target="_blank" rel="noopener">Set up seva ↗</a>' : '') + '</div>';
      h += '<p class="muted sv-intro">Seva is selfless service. Thank you for helping our center serve everyone who comes.</p>';
      me.invites.forEach(function (i) {
        h += '<div class="card sv-invite"><p><b>' + esc(i.from || 'A coordinator') + '</b> invited you to join <b>' + esc(i.teamName) + '</b>' + (i.roleName ? ' as ' + esc(i.roleName) : '') + '.</p>' +
          '<p class="small muted">Open until ' + esc(day(i.expiresAt)) + '.</p><div class="sv-row"><a class="btn btn-primary btn-sm" href="#invite/' + esc(i.token) + '">See the invitation</a></div></div>';
      });
      h += '<section class="card"><h2>My seva</h2>' + (me.teams.length ? me.teams.map(function (t) {
        return '<a class="sv-team-row" href="#team/' + encodeURIComponent(t.id) + '"><b>' + esc(t.name) + '</b>' + roleTag(t.role, t.roleName, t.until) + '</a>';
      }).join('') : '<p class="muted">You’re not on a seva team yet. You can let a team know you’d like to help below; the Seva Coordinator adds people to teams.</p>') +
        (me.teams.length ? '<p class="small muted">On ' + me.limits.member + ' of ' + me.limits.maxMember + ' teams as a member · ' + me.limits.total + ' of ' + me.limits.maxTotal + ' in all.</p>' : '') + '</section>';
      h += '<h2 class="sv-h2">All seva</h2>' + groups(all.teams.filter(function (t) { return t.active; }), function (t) {
        var on = me.teams.some(function (x) { return x.id === t.id; }), want = me.interest.indexOf(t.id) >= 0;
        return '<article class="card sv-card"><a href="#team/' + encodeURIComponent(t.id) + '"><h3>' + esc(t.name) + '</h3></a><p class="small muted">' + esc(KIND[t.kind]) + ' · ' + esc(where(t)) +
          (t.coordinators.length ? ' · Coordinator: ' + esc(t.coordinators.join(', ')) : '') + '</p>' + (t.description ? '<p>' + esc(t.description) + '</p>' : '') +
          (t.initiateOnly ? '<span class="tag">Initiates only</span> ' : '') + (OPEN[t.openStatus] ? '<span class="tag">' + OPEN[t.openStatus] + '</span> ' : '') +
          (on ? '<span class="tag ok">You’re on this team</span>' : t.openStatus !== 'open' && !want ? '' : '<button class="btn ' + (want ? 'btn-ghost' : 'btn-soft') + ' btn-sm" type="button" data-want="' + esc(t.id) + '" data-on="' + (want ? 1 : 0) + '">' + (want ? '✓ You offered to help' : 'I’d like to help') + '</button>') + '</article>';
      });
      box.innerHTML = h;
      box.querySelectorAll('[data-want]').forEach(function (b) {
        b.onclick = function () {
          var on = b.dataset.on === '1';
          var note = on ? null : window.prompt('Anything the coordinator should know? (optional, e.g. when you’re free)', '');
          if (note === null && !on) return;
          S.api(on ? 'DELETE' : 'POST', '/api/seva/teams/' + encodeURIComponent(b.dataset.want) + '/interest', on ? undefined : { note: note }).then(function () {
            toast(on ? 'Withdrawn.' : 'Thank you! The coordinator will see you’d like to help.'); drawHome();
          }).catch(function (x) { toast(x.message); });
        };
      });
    }).catch(fail);
  }
  // Center first, then each satsang; within each, Inreach, Outreach, then the other teams
  function groups(teams, card) {
    var sec = [{ id: null, name: 'Center' }].concat(all.satsangs.filter(function (s) { return s.active; }));
    var order = { inreach: 0, outreach: 1, team: 2 };
    return sec.map(function (s) {
      var l = teams.filter(function (t) { return (t.satsangId || null) === s.id; }).sort(function (a, b) { return order[a.kind] - order[b.kind] || a.priority - b.priority || a.name.localeCompare(b.name); });
      return l.length ? '<section class="sv-group"><h3 class="sv-gh">' + esc(s.name) + '</h3><div class="sv-grid">' + l.map(card).join('') + '</div></section>' : '';
    }).join('');
  }

  /* ---------- an invitation ---------- */
  function drawInvite(token) {
    loading();
    S.api('GET', '/api/seva/invites/' + encodeURIComponent(token)).then(function (j) {
      var i = j.invite, open = i.status === 'open';
      box.innerHTML = '<p class="crumbs"><a href="#">‹ My seva</a></p><div class="card sv-invite"><h1>' + esc(i.teamName) + '</h1>' +
        '<p><b>' + esc(i.from || 'A coordinator') + '</b> invited you to join this seva team' + (i.roleName ? ' as <b>' + esc(i.roleName) + '</b>' : '') + '.</p>' +
        (i.description ? '<p>' + esc(i.description) + '</p>' : '') +
        (i.requirements.length ? '<p class="small"><b>This seva asks for:</b> ' + i.requirements.map(function (r) { return esc(r.label); }).join(' · ') + '. Your coordinator will check these with you.</p>' : '') +
        (open ? '<div class="sv-row"><button class="btn btn-primary" type="button" id="svYes">Accept</button><button class="btn btn-ghost" type="button" id="svNo">Not now</button></div><p class="small muted">Open until ' + esc(day(i.expiresAt)) + '.</p>'
          : '<p class="tag">' + (i.status === 'expired' ? 'This invitation has expired. Please ask your coordinator for a new one.' : i.status === 'accepted' ? 'You accepted this invitation.' : 'This invitation was already answered.') + '</p>') + '</div>';
      var answer = function (yes) {
        S.api('POST', '/api/seva/invites/' + encodeURIComponent(token), { accept: yes }).then(function (r) {
          toast(yes ? 'Welcome to the team! 🙏' : 'Thank you for letting us know.'); location.hash = yes ? '#team/' + encodeURIComponent(r.teamId) : '#';
        }).catch(function (x) { toast(x.message); });
      };
      if (open) { $('svYes').onclick = function () { answer(true); }; $('svNo').onclick = function () { answer(false); }; }
    }).catch(fail);
  }

  /* ---------- a team ---------- */
  function drawTeam(id) {
    loading();
    Promise.all([S.api('GET', '/api/seva/teams/' + encodeURIComponent(id)), loadAll(), me ? Promise.resolve(me) : S.api('GET', '/api/seva/me').then(function (x) { me = x; return x; })]).then(function (r) {
      var j = r[0], t = j.team, M = j.canManage, adult = t.requirements.some(function (q) { return q.key === 'adult'; }), asks = asksFor(t);
      var folder = t.folderUrl || j.rootFolder;
      var h = '<p class="crumbs"><a href="#">‹ My seva</a>' + (me.isCoordinator ? ' · <a href="' + adminSite() + '/#sv/' + encodeURIComponent(t.id) + '" target="_blank" rel="noopener">Set up this team ↗</a>' : '') + '</p>' +
        '<div class="sec-head page-head"><h1>' + esc(t.name) + '</h1>' + (t.active ? '' : '<span class="tag cx">Paused</span>') + '</div>' +
        '<p class="muted">' + esc(where(t)) + (j.myRole ? ' · ' + roleTag(j.myRole) : '') + (OPEN[t.openStatus] ? ' · ' + OPEN[t.openStatus] : '') + '</p>' + (t.description ? '<p>' + esc(t.description) + '</p>' : '') +
        (asks.length ? '<p class="small"><b>This seva asks for:</b> ' + asks.join(' · ') + '</p>' : '');
      if (j.roles.length) h += '<section class="card"><h2>Job roles</h2>' + j.roles.map(function (x) {
        return '<div class="sv-m"><div><b>' + esc(x.name) + '</b>' + (x.minStatus === 'initiate' ? ' <span class="tag">Initiates</span>' : '') + (x.description ? '<small class="muted">' + esc(x.description) + '</small>' : '') + '</div>' +
          (x.needed ? '<small class="muted">' + x.needed + ' needed</small>' : '') + '</div>';
      }).join('') + '</section>';
      if ((j.onTeam || M) && folder) h += '<section class="card"><h2>Documents</h2><p><a class="btn btn-soft btn-sm" href="' + esc(folder) + '" target="_blank" rel="noopener">📁 Open the team folder ↗</a></p>' +
        '<p class="small muted">Opens in OneDrive / SharePoint with your own Microsoft account. If it says you don’t have access, ask your coordinator.</p></section>';
      // Team: names for team-mates; for coordinators, contact details and the readiness ticks (adult, trainings)
      h += '<section class="card"><h2>Team</h2>' + (j.members.length ? '<div class="sv-roster">' + j.members.map(function (x, i) {
        if (!M) return '<div class="sv-m"><b>' + esc(x.name) + '</b>' + roleTag(x.role, x.roleName) + '</div>';
        var ticks = [];
        if (adult) ticks.push('<label class="sv-ready"><input type="checkbox" data-ready="' + i + '" value="adult"' + (x.ready.adult ? ' checked' : '') + '> Adult (or parent’s OK)</label>');
        t.trainings.forEach(function (tr) {
          var st = trainingState(tr, x.ready['tr:' + tr.id]);
          ticks.push('<label class="sv-ready"><input type="checkbox" data-ready="' + i + '" value="tr:' + esc(tr.id) + '"' + (x.ready['tr:' + tr.id] ? ' checked' : '') + '> ' + esc(tr.name) +
            ' <small class="' + (st.due ? 'sv-due' : 'muted') + '">' + esc(st.text) + '</small></label>');
        });
        var allReady = (!adult || x.ready.adult) && t.trainings.every(function (tr) { return trainingState(tr, x.ready['tr:' + tr.id]).ok; });
        return '<div class="sv-m sv-m-full"><div><b>' + esc(x.name) + '</b>' + roleTag(x.role, x.roleName, x.until) + (ticks.length ? (allReady ? ' <span class="tag ok">Ready</span>' : ' <span class="tag">Not ready yet</span>') : '') +
          '<small class="muted">' + esc(x.email || '') + (x.phone ? ' · ' + esc(x.phone) : '') + '</small>' + (ticks.length ? '<div class="sv-readies">' + ticks.join('') + '</div>' : '') + '</div></div>';
      }).join('') + '</div>' : '<p class="muted">Nobody on this team yet.</p>') +
        (M && (adult || t.trainings.length) ? '<p class="small muted">Tick a training when it’s done; tick it again after a refresher to renew it. The Seva Coordinator adds and removes people (admin site → Seva).</p>' : '') + '</section>';
      if (M) {
        if (j.interest.length) h += '<section class="card"><h2>Would like to help</h2>' + j.interest.map(function (x) {
          return '<div class="sv-m"><div><b>' + esc(x.name) + '</b><small class="muted">' + esc(x.email || '') + ' · ' + esc(day(x.at)) + (x.note ? ' · “' + esc(x.note) + '”' : '') + '</small></div></div>';
        }).join('') + '<p class="small muted">To bring someone onto the team, ask the Seva Coordinator.</p></section>';
        if (j.past.length) h += '<section class="card"><h2>Past members</h2>' + j.past.map(function (x) {
          return '<div class="sv-m"><div><b>' + esc(x.name) + '</b> <small class="muted">' + ROLE[x.role] + (x.removedAt ? ' · ' + esc(day(x.removedAt)) : '') + (x.note ? ' · ' + esc(x.note) : '') + '</small></div></div>';
        }).join('') + '</section>';
      }
      box.innerHTML = h;
      var mem = function (i) { return '/api/seva/teams/' + encodeURIComponent(t.id) + '/members/' + encodeURIComponent(j.members[i].userId); };
      box.querySelectorAll('[data-ready]').forEach(function (c) {
        c.onchange = function () { var o = {}; o[c.value] = c.checked; S.api('PATCH', mem(Number(c.dataset.ready)), { ready: o }).then(function () { drawTeam(t.id); }).catch(function (x) { toast(x.message); }); };
      });
    }).catch(fail);
  }
  /* ---------- router ---------- */
  function route() {
    var h = (location.hash || '').slice(1), p = h.split('/');
    if (!S.valid()) { signInCard(p[0] === 'invite' ? 'You’ve been invited to a seva team. Please sign in with the account your coordinator invited, to see the invitation.' : null); return; }
    window.scrollTo(0, 0);
    if (p[0] === 'team' && p[1]) drawTeam(decodeURIComponent(p[1]));
    else if (p[0] === 'invite' && p[1]) drawInvite(decodeURIComponent(p[1]));
    else if (p[0] === 'manage') { location.replace(adminSite() + '/#seva'); }
    else drawHome();
  }
  window.addEventListener('hashchange', route);
  var t; S.onChange(function () { clearTimeout(t); me = null; all = null; t = setTimeout(route, 50); });
  route();
})();
