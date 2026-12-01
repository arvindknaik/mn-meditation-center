/* sosmn.org/seva — the Seva Portal, phase 1: teams and people (v0.27). Spec: project doc SOSMN-SEVA.md.
 * Pages (in the address after #):  (none) My seva · team/<id> · invite/<token> · manage
 * Same sign-in as sosmn.org and Copilot. Everything is checked again by the server.
 */
(function () {
  'use strict';
  var S = window.SOS, $ = function (id) { return document.getElementById(id); }, esc = S.esc;
  var box = $('svBody'), me = null, all = null;
  var KIND = { inreach: 'Inreach', outreach: 'Outreach', team: 'Team' };
  var ROLE = { tc: 'Coordinator', tm: 'Member', th: 'Temporary helper' };
  var REQS = [['initiate', 'Initiates only'], ['adult', 'Adults only (or a parent’s OK)'], ['background', 'Background check'], ['training', 'Training']];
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

  /* ---------- people search (for inviting, helpers, coordinators) ---------- */
  function picker(id, teamId, onPick) {
    var el = $(id); el.innerHTML = '<input class="input" type="search" placeholder="Type a name or email…" autocomplete="off"><div class="sv-found"></div>';
    var inp = el.firstChild, out = el.lastChild, t;
    inp.oninput = function () {
      clearTimeout(t); var q = inp.value.trim(); if (q.length < 2) { out.innerHTML = ''; return; }
      t = setTimeout(function () {
        S.api('GET', '/api/seva/people?q=' + encodeURIComponent(q) + (teamId ? '&team=' + encodeURIComponent(teamId) : '')).then(function (j) {
          out.innerHTML = j.people.length ? j.people.map(function (p, i) {
            return '<button type="button" class="sv-pick" data-i="' + i + '"><b>' + esc(p.name || '(no name)') + '</b> <small>' + esc(p.email || '') + (p.teams ? ' · on ' + p.teams + ' team' + (p.teams === 1 ? '' : 's') : '') + (p.initiate ? ' · initiate' : '') + '</small></button>';
          }).join('') : '<p class="small muted">Nobody found. They may need to sign in to sosmn.org once, or invite them by email below.</p>';
          out.querySelectorAll('.sv-pick').forEach(function (b) { b.onclick = function () { var p = j.people[Number(b.dataset.i)]; out.innerHTML = ''; inp.value = p.name; onPick(p); }; });
        }).catch(function (x) { out.innerHTML = '<p class="small">' + esc(x.message) + '</p>'; });
      }, 300);
    };
  }

  /* ---------- the invitation message (sent by the coordinator from their own email or WhatsApp) ---------- */
  function shareInvite(j) {
    var link = location.origin + '/seva/#invite/' + j.token;
    var msg = 'Hi ' + (j.firstName || 'there') + ',\n\nI’d like to invite you to join the ' + j.teamName + ' seva team at the Science of Spirituality Minneapolis Meditation Center' +
      (j.roleName ? ' (as ' + j.roleName + ')' : '') + '.\n\nPlease open this link and sign in to accept. It’s valid for 30 days:\n' + link + '\n\nWith gratitude,\n' + (j.from || '');
    var wa = String(j.phone || '').replace(/\D/g, '');
    return '<div class="card sv-share"><h3>Invitation ready</h3><p class="small muted">Send it from your own email or WhatsApp. The link only works for ' + esc(j.name || j.email) + '.</p>' +
      '<textarea class="input" rows="9" readonly id="svMsg">' + esc(msg) + '</textarea><div class="sv-row">' +
      '<button class="btn btn-soft btn-sm" type="button" id="svCopy">Copy message</button>' +
      (j.email ? '<a class="btn btn-soft btn-sm" href="mailto:' + esc(j.email) + '?subject=' + encodeURIComponent('Invitation to join ' + j.teamName + ' seva') + '&body=' + encodeURIComponent(msg) + '">✉️ Email</a>' : '') +
      '<a class="btn btn-soft btn-sm" target="_blank" rel="noopener" href="https://wa.me/' + wa + '?text=' + encodeURIComponent(msg) + '">💬 WhatsApp' + (wa ? '' : ' (choose the chat)') + '</a></div></div>';
  }
  function bindShare() {
    if ($('svCopy')) $('svCopy').onclick = function () { var t = $('svMsg'); t.select(); try { navigator.clipboard.writeText(t.value).then(function () { toast('Copied.'); }); } catch (e) { document.execCommand('copy'); toast('Copied.'); } };
  }

  /* ---------- My seva ---------- */
  function drawHome() {
    loading();
    Promise.all([S.api('GET', '/api/seva/me'), loadAll(true)]).then(function (r) {
      me = r[0];
      var h = '<div class="sec-head page-head"><h1>Seva</h1>' + (me.isCoordinator ? '<a class="btn btn-ghost btn-sm" href="#manage">Manage seva</a>' : '') + '</div>';
      h += '<p class="muted sv-intro">Seva is selfless service. Thank you for helping our center serve everyone who comes.</p>';
      me.invites.forEach(function (i) {
        h += '<div class="card sv-invite"><p><b>' + esc(i.from || 'A coordinator') + '</b> invited you to join <b>' + esc(i.teamName) + '</b>' + (i.roleName ? ' as ' + esc(i.roleName) : '') + '.</p>' +
          '<p class="small muted">Open until ' + esc(day(i.expiresAt)) + '.</p><div class="sv-row"><a class="btn btn-primary btn-sm" href="#invite/' + esc(i.token) + '">See the invitation</a></div></div>';
      });
      h += '<section class="card"><h2>My seva</h2>' + (me.teams.length ? me.teams.map(function (t) {
        return '<a class="sv-team-row" href="#team/' + encodeURIComponent(t.id) + '"><b>' + esc(t.name) + '</b>' + roleTag(t.role, t.roleName, t.until) + '</a>';
      }).join('') : '<p class="muted">You’re not on a seva team yet. Teams invite people to join; you can let a team know you’d like to help below.</p>') +
        (me.teams.length ? '<p class="small muted">On ' + me.limits.member + ' of ' + me.limits.maxMember + ' teams as a member · ' + me.limits.total + ' of ' + me.limits.maxTotal + ' in all.</p>' : '') + '</section>';
      h += '<h2 class="sv-h2">All seva</h2>' + groups(all.teams.filter(function (t) { return t.active; }), function (t) {
        var on = me.teams.some(function (x) { return x.id === t.id; }), want = me.interest.indexOf(t.id) >= 0;
        return '<article class="card sv-card"><a href="#team/' + encodeURIComponent(t.id) + '"><h3>' + esc(t.name) + '</h3></a><p class="small muted">' + esc(KIND[t.kind]) + ' · ' + esc(where(t)) +
          (t.coordinators.length ? ' · Coordinator: ' + esc(t.coordinators.join(', ')) : '') + '</p>' + (t.description ? '<p>' + esc(t.description) + '</p>' : '') +
          (on ? '<span class="tag ok">You’re on this team</span>' : '<button class="btn ' + (want ? 'btn-ghost' : 'btn-soft') + ' btn-sm" type="button" data-want="' + esc(t.id) + '" data-on="' + (want ? 1 : 0) + '">' + (want ? '✓ You offered to help' : 'I’d like to help') + '</button>') + '</article>';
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
      var j = r[0], t = j.team, M = j.canManage, reqs = t.requirements;
      var h = '<p class="crumbs"><a href="#">‹ My seva</a>' + (me.isCoordinator ? ' · <a href="#manage">Manage seva</a>' : '') + '</p>' +
        '<div class="sec-head page-head"><h1>' + esc(t.name) + '</h1>' + (t.active ? '' : '<span class="tag cx">Paused</span>') + '</div>' +
        '<p class="muted">' + esc(KIND[t.kind]) + ' · ' + esc(where(t)) + (j.myRole ? ' · ' + roleTag(j.myRole) : '') + '</p>' + (t.description ? '<p>' + esc(t.description) + '</p>' : '') +
        (reqs.length ? '<p class="small"><b>This seva asks for:</b> ' + reqs.map(function (q) { return esc(q.label); }).join(' · ') + '</p>' : '');
      // Team (names only for team-mates)
      h += '<section class="card"><h2>Team</h2>' + (j.members.length ? '<div class="sv-roster">' + j.members.map(function (x, i) {
        if (!M) return '<div class="sv-m"><b>' + esc(x.name) + '</b>' + roleTag(x.role, x.roleName) + '</div>';
        var ready = reqs.map(function (q) { return '<label class="sv-ready"><input type="checkbox" data-ready="' + i + '" value="' + esc(q.key) + '"' + (x.ready[q.key] ? ' checked' : '') + '> ' + esc(q.label) + '</label>'; }).join('');
        var allReady = reqs.every(function (q) { return x.ready[q.key]; });
        return '<div class="sv-m sv-m-full"><div><b>' + esc(x.name) + '</b>' + roleTag(x.role, x.roleName, x.until) + (reqs.length ? (allReady ? ' <span class="tag ok">Ready</span>' : ' <span class="tag cx">Not ready yet</span>') : '') +
          '<small class="muted">' + esc(x.email || '') + (x.phone ? ' · ' + esc(x.phone) : '') + ' · joined ' + esc(day(x.joinedAt)) + '</small></div>' + (ready ? '<div class="sv-readies">' + ready + '</div>' : '') +
          '<div class="sv-row"><button class="btn btn-ghost btn-sm" type="button" data-rn="' + i + '">Role name</button>' +
          (x.role === 'th' ? '<button class="btn btn-ghost btn-sm" type="button" data-until="' + i + '">Change end date</button>' : '') +
          (me.isCoordinator ? (x.role === 'tc' ? '<button class="btn btn-ghost btn-sm" type="button" data-role="' + i + '" data-to="tm">Make member</button>' : '<button class="btn btn-ghost btn-sm" type="button" data-role="' + i + '" data-to="tc">Make coordinator</button>') : '') +
          (x.role !== 'tc' || me.isCoordinator ? '<button class="btn btn-ghost btn-sm danger" type="button" data-rm="' + i + '">Remove</button>' : '') + '</div></div>';
      }).join('') + '</div>' : '<p class="muted">Nobody yet.</p>') + '</section>';
      if (M) {
        h += '<section class="card"><h2>Invite someone</h2><p class="small muted">They join only when they accept. You send the invitation yourself, by email or WhatsApp.</p><div id="svInvPick"></div>' +
          '<label class="field" for="svInvEmail">…or invite by email (if they haven’t signed in to sosmn.org yet)</label><input class="input" id="svInvEmail" type="email" placeholder="name@example.com">' +
          '<label class="field" for="svInvRole">Role name (optional)</label><input class="input" id="svInvRole" maxlength="60" placeholder="e.g. Server">' +
          '<div class="sv-row"><button class="btn btn-primary btn-sm" type="button" id="svInvGo">Create invitation</button></div><div id="svShare"></div></section>';
        h += '<section class="card"><h2>Add a temporary helper</h2><p class="small muted">For a short time, no invitation needed. The spot ends on its own.</p><div id="svThPick"></div>' +
          '<label class="field" for="svThUntil">Until</label><input class="input" id="svThUntil" type="date" value="' + iso(Date.now() + 30 * 86400000) + '" style="max-width:200px">' +
          '<div class="sv-row"><button class="btn btn-soft btn-sm" type="button" id="svThGo">Add helper</button></div></section>';
        if (j.interest.length) h += '<section class="card"><h2>Would like to help</h2>' + j.interest.map(function (x, i) {
          return '<div class="sv-m"><div><b>' + esc(x.name) + '</b><small class="muted">' + esc(x.email || '') + ' · ' + esc(day(x.at)) + (x.note ? ' · “' + esc(x.note) + '”' : '') + '</small></div><button class="btn btn-soft btn-sm" type="button" data-invite-int="' + i + '">Invite</button></div>';
        }).join('') + '</section>';
        h += '<section class="card"><h2>Invitations</h2>' + (j.invites.length ? j.invites.map(function (x) {
          return '<div class="sv-m"><div><b>' + esc(x.name) + '</b> <span class="tag' + (x.status === 'accepted' ? ' ok' : x.status === 'open' ? '' : ' cx') + '">' + esc(x.status) + '</span><small class="muted">Sent ' + esc(day(x.createdAt)) +
            (x.status === 'open' ? ' · open until ' + esc(day(x.expiresAt)) : x.respondedAt ? ' · answered ' + esc(day(x.respondedAt)) : '') + '</small></div>' +
            (x.status === 'open' ? '<button class="btn btn-ghost btn-sm" type="button" data-cancel="' + esc(x.token) + '">Cancel</button>' : '') + '</div>';
        }).join('') : '<p class="muted">None yet.</p>') + '</section>';
        h += '<section class="card"><h2>Team settings</h2><form id="svTF">' +
          (me.isCoordinator ? '<label class="field" for="svTN">Name</label><input class="input" id="svTN" maxlength="80" value="' + esc(t.name) + '">' +
            '<div class="sv-2"><div><label class="field" for="svTS">Belongs to</label><select class="input" id="svTS"><option value="">Center</option>' + all.satsangs.map(function (s) { return '<option value="' + esc(s.id) + '"' + (t.satsangId === s.id ? ' selected' : '') + '>' + esc(s.name) + '</option>'; }).join('') + '</select></div>' +
            '<div><label class="field" for="svTK">Kind</label><select class="input" id="svTK">' + Object.keys(KIND).map(function (k) { return '<option value="' + k + '"' + (t.kind === k ? ' selected' : '') + '>' + KIND[k] + '</option>'; }).join('') + '</select></div></div>' +
            '<label class="check"><input type="checkbox" id="svTA"' + (t.active ? ' checked' : '') + '> Active (shown in All seva)</label>' : '') +
          '<label class="field" for="svTD">What this seva is about</label><textarea class="input" id="svTD" rows="3" maxlength="2000">' + esc(t.description) + '</textarea>' +
          '<label class="field">This seva asks for</label>' + REQS.map(function (q) {
            var cur = reqs.filter(function (x) { return x.key === q[0]; })[0];
            return '<label class="check"><input type="checkbox" data-req="' + q[0] + '"' + (cur ? ' checked' : '') + '> ' + esc(q[1]) + '</label>' +
              (q[0] === 'training' ? '<input class="input sv-req-label" id="svReqTrain" maxlength="80" placeholder="Which training? e.g. First aid / CPR" value="' + esc(cur ? cur.label : '') + '">' : '');
          }).join('') +
          '<label class="field" for="svTF2">Team folder (SharePoint link, optional)</label><input class="input" id="svTF2" type="url" placeholder="https://…sharepoint.com/…" value="' + esc(t.folderUrl) + '">' +
          '<div class="sv-row"><button class="btn btn-primary btn-sm" type="submit">Save</button></div></form></section>';
        if (j.past.length) h += '<section class="card"><h2>Past members</h2>' + j.past.map(function (x) {
          return '<div class="sv-m"><div><b>' + esc(x.name) + '</b> <span class="tag">' + ROLE[x.role] + '</span><small class="muted">' + esc(day(x.removedAt)) + (x.note ? ' · ' + esc(x.note) : '') + '</small></div></div>'; }).join('') + '</section>';
      }
      box.innerHTML = h;
      if (!M) return;
      var path = '/api/seva/teams/' + encodeURIComponent(t.id), mem = function (i) { return path + '/members/' + encodeURIComponent(j.members[i].userId); };
      var again = function (msg) { if (msg) toast(msg); drawTeam(t.id); };
      var err = function (x) { toast(x.message); };
      var invitee = null, helper = null;
      picker('svInvPick', t.id, function (p) { invitee = p; $('svInvEmail').value = ''; });
      picker('svThPick', t.id, function (p) { helper = p; });
      var invite = function (body) {
        S.api('POST', path + '/invites', body).then(function (r) { $('svShare').innerHTML = shareInvite(r); bindShare(); $('svShare').scrollIntoView({ behavior: 'smooth', block: 'center' }); }).catch(err);
      };
      $('svInvGo').onclick = function () {
        var em = $('svInvEmail').value.trim(), rn = $('svInvRole').value.trim();
        if (em) invite({ email: em, roleName: rn }); else if (invitee) invite({ userId: invitee.userId, roleName: rn }); else toast('Choose a person, or enter their email.');
      };
      box.querySelectorAll('[data-invite-int]').forEach(function (b) { b.onclick = function () { var x = j.interest[Number(b.dataset.inviteInt)]; invite({ userId: x.userId }); }; });
      $('svThGo').onclick = function () { if (!helper) { toast('Choose a person first.'); return; } S.api('POST', path + '/helpers', { userId: helper.userId, until: $('svThUntil').value }).then(function () { again('Added as a temporary helper.'); }).catch(err); };
      box.querySelectorAll('[data-cancel]').forEach(function (b) { b.onclick = function () { S.api('POST', '/api/seva/invites/' + b.dataset.cancel + '/cancel').then(function () { again('Cancelled.'); }).catch(err); }; });
      box.querySelectorAll('[data-ready]').forEach(function (c) { c.onchange = function () { var o = {}; o[c.value] = c.checked; S.api('PATCH', mem(Number(c.dataset.ready)), { ready: o }).then(function () { again(); }).catch(err); }; });
      box.querySelectorAll('[data-rn]').forEach(function (b) { b.onclick = function () { var x = j.members[Number(b.dataset.rn)], v = window.prompt('Role name for ' + x.name + ' (e.g. Server). Leave empty for none.', x.roleName || ''); if (v === null) return; S.api('PATCH', mem(Number(b.dataset.rn)), { roleName: v }).then(function () { again('Saved.'); }).catch(err); }; });
      box.querySelectorAll('[data-until]').forEach(function (b) { b.onclick = function () { var x = j.members[Number(b.dataset.until)], v = window.prompt('Helping until (YYYY-MM-DD)', x.until ? iso(x.until) : ''); if (!v) return; S.api('PATCH', mem(Number(b.dataset.until)), { until: v }).then(function () { again('Saved.'); }).catch(err); }; });
      box.querySelectorAll('[data-role]').forEach(function (b) { b.onclick = function () { S.api('PATCH', mem(Number(b.dataset.role)), { role: b.dataset.to }).then(function () { again('Saved.'); }).catch(err); }; });
      box.querySelectorAll('[data-rm]').forEach(function (b) {
        b.onclick = function () {
          var x = j.members[Number(b.dataset.rm)], note = window.prompt('Remove ' + x.name + ' from ' + t.name + '? Please add a short note saying why (only coordinators see it).', '');
          if (note === null) return; if (!note.trim()) { toast('Please add a short note.'); return; }
          S.api('DELETE', mem(Number(b.dataset.rm)), { note: note }).then(function () { again('Removed. It’s recorded in Activity.'); }).catch(err);
        };
      });
      $('svTF').onsubmit = function (ev) {
        ev.preventDefault();
        var req = [].map.call(box.querySelectorAll('[data-req]:checked'), function (c) { return { key: c.dataset.req, label: c.dataset.req === 'training' ? $('svReqTrain').value.trim() : '' }; });
        var b = { description: $('svTD').value, requirements: req, folderUrl: $('svTF2').value.trim() };
        if (me.isCoordinator) { b.name = $('svTN').value; b.satsangId = $('svTS').value; b.kind = $('svTK').value; b.active = $('svTA').checked; }
        S.api('PATCH', path, b).then(function () { all = null; again('Saved.'); }).catch(err);
      };
    }).catch(fail);
  }

  /* ---------- Manage seva (Seva Coordinator) ---------- */
  function drawManage() {
    loading();
    Promise.all([S.api('GET', '/api/seva/me'), S.api('GET', '/api/seva/people/all'), loadAll(true)]).then(function (r) {
      me = r[0]; var P = r[1];
      var h = '<p class="crumbs"><a href="#">‹ My seva</a></p><div class="sec-head page-head"><h1>Manage seva</h1></div>';
      h += '<section class="card"><h2>Teams</h2>' + groups(all.teams, function (t) {
        return '<a class="sv-team-row" href="#team/' + encodeURIComponent(t.id) + '"><b>' + esc(t.name) + '</b><small class="muted">' + esc(KIND[t.kind]) + ' · ' + t.members + ' on the team' +
          (t.coordinators.length ? ' · ' + esc(t.coordinators.join(', ')) : ' · <b>no coordinator</b>') + (t.interested ? ' · ' + t.interested + ' would like to help' : '') + '</small>' + (t.active ? '' : '<span class="tag cx">Paused</span>') + '</a>';
      }) + '<form id="svNewT" class="sv-new"><h3>Add a team</h3><div class="sv-2"><div><label class="field" for="svNN">Name</label><input class="input" id="svNN" maxlength="80" required></div>' +
        '<div><label class="field" for="svNS">Belongs to</label><select class="input" id="svNS"><option value="">Center</option>' + all.satsangs.map(function (s) { return '<option value="' + esc(s.id) + '">' + esc(s.name) + '</option>'; }).join('') + '</select></div></div>' +
        '<label class="field" for="svNK">Kind</label><select class="input" id="svNK" style="max-width:220px">' + Object.keys(KIND).map(function (k) { return '<option value="' + k + '"' + (k === 'team' ? ' selected' : '') + '>' + KIND[k] + '</option>'; }).join('') + '</select>' +
        '<div class="sv-row"><button class="btn btn-primary btn-sm" type="submit">Add team</button></div></form></section>';
      h += '<section class="card"><h2>Appoint a team coordinator</h2><div class="sv-2"><div><label class="field" for="svTcT">Team</label><select class="input" id="svTcT">' + all.teams.map(function (t) { return '<option value="' + esc(t.id) + '">' + esc(t.name) + '</option>'; }).join('') + '</select></div>' +
        '<div><label class="field">Person</label><div id="svTcPick"></div></div></div><div class="sv-row"><button class="btn btn-soft btn-sm" type="button" id="svTcGo">Appoint</button></div></section>';
      h += '<section class="card"><h2>Satsangs</h2>' + all.satsangs.map(function (s) {
        return '<div class="sv-m"><div><b>' + esc(s.name) + '</b>' + (s.active ? '' : ' <span class="tag cx">Paused</span>') + '</div><div class="sv-row"><button class="btn btn-ghost btn-sm" type="button" data-sren="' + esc(s.id) + '">Rename</button>' +
          '<button class="btn btn-ghost btn-sm" type="button" data-sact="' + esc(s.id) + '" data-on="' + (s.active ? 0 : 1) + '">' + (s.active ? 'Pause' : 'Restart') + '</button></div></div>';
      }).join('') + '<div class="sv-row"><button class="btn btn-soft btn-sm" type="button" id="svSAdd">+ Add a satsang</button></div></section>';
      h += '<section class="card"><h2>Everyone in seva (' + P.people.length + ')</h2><input class="input" id="svPQ" type="search" placeholder="Search…"><div id="svPL"></div></section>';
      if (P.canAppoint) h += '<section class="card"><h2>Seva Coordinators</h2><p class="small muted">They run the portal day to day. They don’t get access to the admin site.</p>' + P.coordinators.map(function (c) {
        return '<div class="sv-m"><div><b>' + esc(c.name || c.email) + '</b><small class="muted">' + esc(c.email) + '</small></div><button class="btn btn-ghost btn-sm danger" type="button" data-unco="' + esc(c.email) + '">Remove</button></div>';
      }).join('') + '<form id="svCoF" class="sv-row"><input class="input" id="svCoE" type="email" placeholder="Their sign-in email" required style="max-width:320px"><button class="btn btn-soft btn-sm" type="submit">Add</button></form></section>';
      box.innerHTML = h;
      var err = function (x) { toast(x.message); };
      var people = function () {
        var q = ($('svPQ').value || '').toLowerCase();
        $('svPL').innerHTML = P.people.filter(function (p) { return !q || (p.name + ' ' + p.email).toLowerCase().indexOf(q) >= 0; }).map(function (p) {
          var mem = p.teams.filter(function (x) { return x.role !== 'th'; }).length;
          return '<div class="sv-m sv-m-full"><div><b>' + esc(p.name) + '</b>' + (p.exception ? ' <span class="tag">Exception: ' + p.maxMember + ' / ' + p.maxTotal + '</span>' : '') + (p.teams.length ? '' : ' <span class="tag">Sevadar, no team now</span>') +
            '<small class="muted">' + esc(p.email || '') + (p.phone ? ' · ' + esc(p.phone) : '') + ' · ' + mem + ' of ' + p.maxMember + ' as member · ' + p.teams.length + ' of ' + p.maxTotal + ' in all</small>' +
            (p.teams.length ? '<small>' + p.teams.map(function (x) { return esc(x.name) + ' (' + ROLE[x.role] + (x.roleName ? ', ' + esc(x.roleName) : '') + ')'; }).join(' · ') + '</small>' : '') + (p.exception ? '<small class="muted">Why: ' + esc(p.exception) + '</small>' : '') + '</div>' +
            '<div class="sv-row"><button class="btn btn-ghost btn-sm" type="button" data-lim="' + esc(p.userId) + '">Exception</button><button class="btn btn-ghost btn-sm danger" type="button" data-ret="' + esc(p.userId) + '">Remove from all seva</button></div></div>';
        }).join('') || '<p class="muted">Nobody yet.</p>';
        $('svPL').querySelectorAll('[data-lim]').forEach(function (b) {
          b.onclick = function () {
            var p = P.people.filter(function (x) { return x.userId === b.dataset.lim; })[0];
            var v = window.prompt('Most teams for ' + p.name + ', as "member / in all" (usually 3 / 5):', p.maxMember + ' / ' + p.maxTotal); if (!v) return;
            var n = v.split('/').map(function (x) { return Number(x.trim()); }), note = window.prompt('Why? (a short note, kept with the exception)', p.exception || ''); if (!note) return;
            S.api('PUT', '/api/seva/people/' + encodeURIComponent(p.userId) + '/limits', { maxMember: n[0], maxTotal: n[1] || n[0] + 2, note: note }).then(function () { toast('Saved.'); drawManage(); }).catch(err);
          };
        });
        $('svPL').querySelectorAll('[data-ret]').forEach(function (b) {
          b.onclick = function () {
            var p = P.people.filter(function (x) { return x.userId === b.dataset.ret; })[0];
            var note = window.prompt('Remove ' + p.name + ' from every seva team? They will no longer be a sevadar. Please add a short note saying why.', ''); if (!note) return;
            S.api('POST', '/api/seva/people/' + encodeURIComponent(p.userId) + '/retire', { note: note }).then(function () { toast('Done. It’s recorded in Activity.'); drawManage(); }).catch(err);
          };
        });
      };
      $('svPQ').oninput = people; people();
      $('svNewT').onsubmit = function (ev) { ev.preventDefault(); S.api('POST', '/api/seva/teams', { name: $('svNN').value, satsangId: $('svNS').value, kind: $('svNK').value }).then(function (j) { all = null; location.hash = '#team/' + encodeURIComponent(j.id); }).catch(err); };
      var tcPerson = null; picker('svTcPick', null, function (p) { tcPerson = p; });
      $('svTcGo').onclick = function () { if (!tcPerson) { toast('Choose a person first.'); return; } S.api('POST', '/api/seva/teams/' + encodeURIComponent($('svTcT').value) + '/coordinators', { userId: tcPerson.userId }).then(function () { toast('Appointed.'); drawManage(); }).catch(err); };
      $('svSAdd').onclick = function () { var n = window.prompt('Name of the satsang (e.g. Hindi Satsang)'); if (n) S.api('POST', '/api/seva/satsangs', { name: n }).then(function () { all = null; drawManage(); }).catch(err); };
      box.querySelectorAll('[data-sren]').forEach(function (b) { b.onclick = function () { var n = window.prompt('New name'); if (n) S.api('PATCH', '/api/seva/satsangs/' + b.dataset.sren, { name: n }).then(function () { all = null; drawManage(); }).catch(err); }; });
      box.querySelectorAll('[data-sact]').forEach(function (b) { b.onclick = function () { S.api('PATCH', '/api/seva/satsangs/' + b.dataset.sact, { active: b.dataset.on === '1' }).then(function () { all = null; drawManage(); }).catch(err); }; });
      if ($('svCoF')) {
        $('svCoF').onsubmit = function (ev) { ev.preventDefault(); S.api('POST', '/api/seva/coordinators', { email: $('svCoE').value }).then(function () { toast('Added.'); drawManage(); }).catch(err); };
        box.querySelectorAll('[data-unco]').forEach(function (b) { b.onclick = function () { if (window.confirm('Remove ' + b.dataset.unco + ' as Seva Coordinator?')) S.api('DELETE', '/api/seva/coordinators/' + encodeURIComponent(b.dataset.unco)).then(function () { drawManage(); }).catch(err); }; });
      }
    }).catch(fail);
  }

  /* ---------- router ---------- */
  function route() {
    var h = (location.hash || '').slice(1), p = h.split('/');
    if (!S.valid()) { signInCard(p[0] === 'invite' ? 'You’ve been invited to a seva team. Please sign in with the account your coordinator invited, to see the invitation.' : null); return; }
    window.scrollTo(0, 0);
    if (p[0] === 'team' && p[1]) drawTeam(decodeURIComponent(p[1]));
    else if (p[0] === 'invite' && p[1]) drawInvite(decodeURIComponent(p[1]));
    else if (p[0] === 'manage') drawManage();
    else drawHome();
  }
  window.addEventListener('hashchange', route);
  var t; S.onChange(function () { clearTimeout(t); me = null; all = null; t = setTimeout(route, 50); });
  route();
})();
