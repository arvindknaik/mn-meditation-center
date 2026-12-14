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
  // Tasks
  var TST = { assigned: 'Assigned', done: 'Done · waiting for the coordinator', confirmed: 'Confirmed ✓', overdue: 'Overdue', not_done: 'Not done' };
  function todayIso() { return iso(Date.now()); }
  function when(x) { return new Date(x.date + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }) + (x.time ? ' · ' + tm12(x.time) : ''); }
  function tm12(hm) { var p = hm.split(':').map(Number); return ((p[0] + 11) % 12 + 1) + ':' + String(p[1]).padStart(2, '0') + (p[0] < 12 ? ' am' : ' pm'); }
  function mins(m) { m = Number(m) || 0; return m >= 60 ? (Math.round(m / 6) / 10) + ' h' : m + ' min'; }
  function stTag(st) { return '<span class="tag' + (st === 'confirmed' ? ' ok' : st === 'overdue' || st === 'not_done' ? ' cx' : '') + '">' + TST[st] + '</span>'; }
  // Mark my task done (time spent, a note), or undo
  function markDone(x, undo, then) {
    var body = { undo: !!undo };
    if (!undo) {
      var v = window.prompt('Thank you! How long did it take (minutes)? The estimate was ' + x.minutes + '.', String(x.myMinutes || x.minutes)); if (v === null) return;
      var note = window.prompt('Anything the coordinator should know? (optional)', ''); if (note === null) return;
      body.minutes = v; body.note = note;
    }
    S.api('POST', '/api/seva/tasks/' + encodeURIComponent(x.id) + '/done', body).then(function () { toast(undo ? 'Marked as not done yet.' : 'Marked done. Your coordinator will confirm it. 🙏'); then(); }).catch(function (e) { toast(e.message); });
  }
  // A seva role to read and accept: team and job role descriptions, what the seva asks for, the start date
  function acceptCard(t) {
    var asks = asksFor({ initiateOnly: t.initiateOnly, requirements: t.requirements || [], trainings: t.trainings || [] });
    var start = t.startDate, future = start > todayIso();
    return '<div class="card sv-accept" data-acc="' + esc(t.id) + '"><h3>Please review and accept: ' + esc(t.name) + '</h3>' +
      '<p class="small muted">' + (t.role === 'tc' ? 'Team coordinator' : 'Team member') + (t.roleName ? ' · ' + esc(t.roleName) : '') + ' · ' + (future ? 'starts ' : 'since ') + esc(dayIso(start)) + '</p>' +
      (t.description ? '<p>' + esc(t.description) + '</p>' : '') +
      (t.roleName && t.roleDescription ? '<p><b>' + esc(t.roleName) + ':</b> ' + esc(t.roleDescription) + '</p>' : '') +
      (asks.length ? '<p class="small"><b>This seva asks for:</b></p><ul class="small sv-asks">' + asks.map(function (a) { return '<li>' + a + '</li>'; }).join('') + '</ul>' +
        (t.trainings && t.trainings.length ? '<p class="small muted">Your coordinator will help you with the trainings and tick them when they’re done.</p>' : '') : '') +
      '<div class="sv-row"><button class="btn btn-primary btn-sm" type="button" data-accept="' + esc(t.id) + '">I’ve read this and accept</button>' +
      '<span class="small muted">Questions? Ask your team coordinator or the Seva Coordinator before accepting.</span></div></div>';
  }
  function dayIso(d) { return d ? new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : ''; }
  function bindAccept(then) {
    box.querySelectorAll('[data-accept]').forEach(function (b) {
      b.onclick = function () { b.disabled = true; S.api('POST', '/api/seva/teams/' + encodeURIComponent(b.dataset.accept) + '/accept').then(function () { toast('Thank you! 🙏 Welcome to the team.'); then(); }).catch(function (x) { b.disabled = false; toast(x.message); }); };
    });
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
    box.innerHTML = '<div class="sec-head page-head"><h1>Seva</h1></div><div class="card"><p class="why-sign">' + (msg || 'Seva is selfless service: the volunteers who greet visitors, cook, clean, teach the children and run every program. Sign in to see your seva teams, answer an invitation, or offer to help.') + '</p>' + (msg ? '' : '<p class="small muted">Sign in with Google or Microsoft, using the email address the center sends you messages at.</p>') +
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
      me.teams.filter(function (t) { return t.role !== 'th' && !t.acceptedAt; }).forEach(function (t) { h += acceptCard(t); });
      h += '<section class="card"><h2>My seva</h2>' + (me.teams.length ? me.teams.map(function (t) {
        return '<a class="sv-team-row" href="#team/' + encodeURIComponent(t.id) + '"><b>' + esc(t.name) + '</b>' + roleTag(t.role, t.roleName, t.until) +
          (t.role !== 'th' && !t.acceptedAt ? ' <span class="tag warn">Please accept</span>' : '') + (t.startDate > todayIso() ? ' <span class="tag">Starts ' + esc(dayIso(t.startDate)) + '</span>' : '') + '</a>';
      }).join('') : '<p class="muted">You’re not on a seva team yet. You can let a team know you’d like to help below; the Seva Coordinator adds people to teams.</p>') +
        (me.teams.length ? '<p class="small muted">On ' + me.limits.member + ' of ' + me.limits.maxMember + ' teams as a member · ' + me.limits.total + ' of ' + me.limits.maxTotal + ' in all.</p>' : '') + '</section>';
      if (me.tasks && me.tasks.length) h += '<section class="card"><h2>My tasks</h2>' + me.tasks.map(function (x, i) {
        var open = x.status === 'assigned' || x.status === 'overdue';
        return '<div class="sv-task"><div><b>' + esc(x.title) + '</b> ' + stTag(x.status) + '<small class="muted">' + esc(when(x)) + ' · ' + esc(x.teamName) + ' · about ' + mins(x.minutes) + '</small>' +
          (x.description ? '<small>' + esc(x.description) + '</small>' : '') + '</div>' +
          (open ? '<button class="btn btn-soft btn-sm" type="button" data-mydone="' + i + '">Mark done</button>' : x.status === 'done' ? '<button class="btn btn-ghost btn-sm" type="button" data-myundo="' + i + '">Undo</button>' : '') + '</div>';
      }).join('') + '</section>';
      h += '<h2 class="sv-h2">All seva</h2>' + groups(all.teams.filter(function (t) { return t.active; }), function (t) {
        var on = me.teams.some(function (x) { return x.id === t.id; }), want = me.interest.indexOf(t.id) >= 0;
        return '<article class="card sv-card"><a href="#team/' + encodeURIComponent(t.id) + '"><h3>' + esc(t.name) + '</h3></a><p class="small muted">' + esc(KIND[t.kind]) + ' · ' + esc(where(t)) +
          (t.coordinators.length ? ' · Coordinator: ' + esc(t.coordinators.join(', ')) : '') + '</p>' + (t.description ? '<p>' + esc(t.description) + '</p>' : '') +
          (t.initiateOnly ? '<span class="tag">Initiates only</span> ' : '') + (OPEN[t.openStatus] ? '<span class="tag">' + OPEN[t.openStatus] + '</span> ' : '') +
          (on ? '<span class="tag ok">You’re on this team</span>' : t.openStatus !== 'open' && !want ? '' : '<button class="btn ' + (want ? 'btn-ghost' : 'btn-soft') + ' btn-sm" type="button" data-want="' + esc(t.id) + '" data-on="' + (want ? 1 : 0) + '">' + (want ? '✓ You offered to help' : 'I’d like to help') + '</button>') + '</article>';
      });
      box.innerHTML = h;
      bindAccept(drawHome);
      box.querySelectorAll('[data-mydone]').forEach(function (b) { b.onclick = function () { markDone(me.tasks[Number(b.dataset.mydone)], false, drawHome); }; });
      box.querySelectorAll('[data-myundo]').forEach(function (b) { b.onclick = function () { markDone(me.tasks[Number(b.dataset.myundo)], true, drawHome); }; });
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
      if (j.mine && j.mine.role !== 'th' && !j.mine.acceptedAt) h += acceptCard({ id: t.id, name: t.name, role: j.mine.role, roleName: j.mine.roleName, startDate: j.mine.startDate, description: '',
        roleDescription: ((j.roles.filter(function (r) { return r.name === j.mine.roleName; })[0]) || {}).description || '', requirements: [], trainings: [], initiateOnly: false });
      if (j.roles.length) h += '<section class="card"><h2>Job roles</h2>' + j.roles.map(function (x) {
        return '<div class="sv-m"><div><b>' + esc(x.name) + '</b>' + (x.minStatus === 'initiate' ? ' <span class="tag">Initiates</span>' : '') + (x.description ? '<small class="muted">' + esc(x.description) + '</small>' : '') + '</div>' +
          (x.needed ? '<small class="muted">' + x.needed + ' needed</small>' : '') + '</div>';
      }).join('') + '</section>';
      if ((j.onTeam || M) && folder) h += '<section class="card"><h2>Documents</h2><p><a class="btn btn-soft btn-sm" href="' + esc(folder) + '" target="_blank" rel="noopener">📁 Open the team folder ↗</a></p>' +
        '<p class="small muted">Opens in OneDrive / SharePoint with your own Microsoft account. If it says you don’t have access, ask your coordinator.</p></section>';
      // Tasks: everyone on the team sees them; coordinators create, assign and confirm
      if (j.tasks) {
        var td = todayIso(), up = j.tasks.filter(function (x) { return x.date >= td; }), past = j.tasks.filter(function (x) { return x.date < td; }).reverse();
        var taskHtml = function (x) {
          var free = M ? j.members.filter(function (p) { return !x.assigned.some(function (a) { return a.userId === p.userId; }); }) : [];
          return '<div class="sv-task" data-task="' + esc(x.id) + '"><div><b>' + esc(x.title) + '</b><small class="muted">' + esc(when(x)) + ' · about ' + mins(x.minutes) + ' each · ' + x.assigned.length + ' of ' + x.people + ' assigned' +
            (x.roleId ? ' · ' + esc((j.roles.filter(function (r) { return r.id === x.roleId; })[0] || {}).name || '') : '') + '</small>' + (x.description ? '<small>' + esc(x.description) + '</small>' : '') +
            '<div class="sv-who">' + (x.assigned.length ? x.assigned.map(function (a) {
              var mine = a.mine && (a.status === 'assigned' || a.status === 'overdue');
              return '<span class="sv-person">' + esc(a.name) + ' ' + stTag(a.status) + (a.minutes && (a.status === 'done' || a.status === 'confirmed') ? ' <small class="muted">' + mins(a.minutes) + '</small>' : '') +
                (a.note && M ? ' <small class="muted">“' + esc(a.note) + '”</small>' : '') +
                (mine ? ' <button class="btn btn-soft btn-sm" type="button" data-tdone="' + esc(x.id) + '">Mark done</button>' : a.mine && a.status === 'done' ? ' <button class="btn btn-ghost btn-sm" type="button" data-tundo="' + esc(x.id) + '">Undo</button>' : '') +
                (M && a.status !== 'confirmed' && (a.status === 'done' || x.date <= td) ? ' <button class="btn btn-ghost btn-sm" type="button" data-conf="' + esc(x.id) + '" data-u="' + esc(a.userId) + '">Confirm</button><button class="btn btn-ghost btn-sm" type="button" data-nd="' + esc(x.id) + '" data-u="' + esc(a.userId) + '">Not done</button>' : '') +
                (M && a.status !== 'confirmed' ? ' <button class="sv-x" type="button" title="Take off this task" aria-label="Take ' + esc(a.name) + ' off this task" data-unas="' + esc(x.id) + '" data-u="' + esc(a.userId) + '">×</button>' : '') + '</span>';
            }).join('') : '<span class="muted small">Nobody assigned yet.</span>') + '</div>' +
            (M ? '<div class="sv-row">' + (free.length ? '<select class="input sv-sel" data-aspick="' + esc(x.id) + '" aria-label="Assign someone"><option value="">Assign…</option>' + free.map(function (p) { return '<option value="' + esc(p.userId) + '">' + esc(p.name) + (p.role === 'th' ? ' (helper)' : p.roleName ? ' (' + esc(p.roleName) + ')' : '') + '</option>'; }).join('') + '</select>' : '') +
              '<button class="btn btn-ghost btn-sm danger" type="button" data-tcancel="' + esc(x.id) + '">Cancel task</button></div>' : '') + '</div></div>';
        };
        h += '<section class="card" id="svTasks"><h2>Tasks</h2>' + (M ? '<button class="btn btn-soft btn-sm" type="button" id="svNewTask">+ New task</button><div id="svTaskForm"></div>' : '') +
          (up.length ? '<h3 class="sv-gh">Coming up</h3>' + up.map(taskHtml).join('') : '<p class="muted">No tasks coming up.</p>') +
          (past.length ? '<h3 class="sv-gh">Recent</h3>' + past.map(taskHtml).join('') : '') + '</section>';
      }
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
          (x.signedIn === false ? ' <span class="tag warn">Never signed in</span>' : x.role !== 'th' && !x.acceptedAt ? ' <span class="tag warn">Not accepted yet</span>' : '') +
          (x.startDate > todayIso() ? ' <span class="tag">Starts ' + esc(dayIso(x.startDate)) + '</span>' : '') +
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
      bindAccept(function () { drawTeam(t.id); });
      box.querySelectorAll('[data-ready]').forEach(function (c) {
        c.onchange = function () { var o = {}; o[c.value] = c.checked; S.api('PATCH', mem(Number(c.dataset.ready)), { ready: o }).then(function () { drawTeam(t.id); }).catch(function (x) { toast(x.message); }); };
      });
      var again = function (msg) { if (msg) toast(msg); drawTeam(t.id); }, err = function (x) { toast(x.message); drawTeam(t.id); };
      var task = function (id) { return j.tasks.filter(function (x) { return x.id === id; })[0]; }, tp = function (id) { return '/api/seva/tasks/' + encodeURIComponent(id); };
      box.querySelectorAll('[data-tdone]').forEach(function (b) { b.onclick = function () { var x = task(b.dataset.tdone); markDone({ id: x.id, minutes: x.minutes }, false, again); }; });
      box.querySelectorAll('[data-tundo]').forEach(function (b) { b.onclick = function () { markDone({ id: b.dataset.tundo }, true, again); }; });
      box.querySelectorAll('[data-aspick]').forEach(function (c) { c.onchange = function () { if (c.value) S.api('POST', tp(c.dataset.aspick) + '/people', { userId: c.value }).then(function () { again('Assigned.'); }).catch(err); }; });
      box.querySelectorAll('[data-unas]').forEach(function (b) { b.onclick = function () { S.api('DELETE', tp(b.dataset.unas) + '/people/' + encodeURIComponent(b.dataset.u)).then(function () { again('Taken off the task.'); }).catch(err); }; });
      box.querySelectorAll('[data-conf]').forEach(function (b) {
        b.onclick = function () {
          var x = task(b.dataset.conf), a = x.assigned.filter(function (y) { return y.userId === b.dataset.u; })[0];
          var v = window.prompt('Confirm ' + a.name + ' did “' + x.title + '”. Time to count (minutes):', String(a.minutes || x.minutes)); if (v === null) return;
          S.api('POST', tp(x.id) + '/confirm', { userId: a.userId, minutes: v }).then(function () { again('Confirmed. Thank you!'); }).catch(err);
        };
      });
      box.querySelectorAll('[data-nd]').forEach(function (b) {
        b.onclick = function () { if (window.confirm('Close this as not done for this person? No hours count.')) S.api('POST', tp(b.dataset.nd) + '/confirm', { userId: b.dataset.u, done: false }).then(function () { again('Closed as not done.'); }).catch(err); };
      });
      box.querySelectorAll('[data-tcancel]').forEach(function (b) { b.onclick = function () { if (window.confirm('Cancel this task? It disappears from everyone’s list.')) S.api('PATCH', tp(b.dataset.tcancel), { status: 'cancelled' }).then(function () { again('Task cancelled.'); }).catch(err); }; });
      if ($('svNewTask')) $('svNewTask').onclick = function () {
        var tpl = j.templates || [];
        $('svNewTask').hidden = true;
        $('svTaskForm').innerHTML = '<form class="sv-new" id="svTF"><h3>New task</h3>' +
          (tpl.length ? '<label class="field" for="tkTpl">From a typical task</label><select class="input" id="tkTpl"><option value="">— Something else —</option>' + tpl.filter(function (x) { return x.active; }).map(function (x) { return '<option value="' + esc(x.id) + '">' + esc(x.title) + '</option>'; }).join('') + '</select>' : '') +
          '<label class="field" for="tkT">Task</label><input class="input" id="tkT" maxlength="120" required>' +
          '<label class="field" for="tkD">Details (optional)</label><textarea class="input" id="tkD" rows="2" maxlength="1000"></textarea>' +
          '<div class="sv-2"><div><label class="field" for="tkDate">Date</label><input class="input" id="tkDate" type="date" required value="' + todayIso() + '"></div><div><label class="field" for="tkTime">Time (optional)</label><input class="input" id="tkTime" type="time"></div></div>' +
          '<div class="sv-2"><div><label class="field" for="tkM">Minutes per person</label><input class="input" id="tkM" type="number" min="5" max="1440" step="5" value="60"></div><div><label class="field" for="tkP">People needed</label><input class="input" id="tkP" type="number" min="1" max="100" value="1"></div></div>' +
          '<label class="field">Assign (team members and helpers)</label><div class="sv-assign">' + j.members.map(function (p) { return '<label class="sv-ready"><input type="checkbox" value="' + esc(p.userId) + '"> ' + esc(p.name) + (p.role === 'th' ? ' <small class="muted">helper</small>' : p.roleName ? ' <small class="muted">' + esc(p.roleName) + '</small>' : '') + '</label>'; }).join('') + '</div>' +
          '<div class="sv-row"><button class="btn btn-primary btn-sm" type="submit">Create task</button><button class="btn btn-ghost btn-sm" type="button" id="tkX">Cancel</button></div></form>';
        if ($('tkTpl')) $('tkTpl').onchange = function () {
          var x = tpl.filter(function (y) { return y.id === $('tkTpl').value; })[0]; if (!x) return;
          $('tkT').value = x.title; $('tkD').value = x.description || ''; $('tkM').value = x.minutes; $('tkP').value = x.people;
          if (x.kind === 'once' && x.startDate) $('tkDate').value = x.startDate;
        };
        $('tkX').onclick = function () { drawTeam(t.id); };
        $('svTF').onsubmit = function (ev) {
          ev.preventDefault();
          var tid = $('tkTpl') ? $('tkTpl').value : '', x = tid ? tpl.filter(function (y) { return y.id === tid; })[0] : null;
          S.api('POST', '/api/seva/teams/' + encodeURIComponent(t.id) + '/tasks', { templateId: tid || undefined, title: $('tkT').value, description: $('tkD').value, date: $('tkDate').value, time: $('tkTime').value,
            minutes: Number($('tkM').value), people: Number($('tkP').value), roleId: x ? x.roleId : null, assign: [].map.call(box.querySelectorAll('.sv-assign input:checked'), function (c) { return c.value; }) })
            .then(function () { again('Task created.'); }).catch(function (x) { toast(x.message); });
        };
      };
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
