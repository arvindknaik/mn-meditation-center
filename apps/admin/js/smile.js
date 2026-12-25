/* admin.sosmn.org/smile → SMiLE for Families, the SMiLE Coordinator's realm (v0.32). Spec: docs/SMILE-FAMILIES.md.
 * Pages: #smile (registrations to review, children by group) · #smile/child/<id> (health and care details: each view is recorded)
 *        #smile/events (which programs have a children's session) · #smile/attendance (v0.33: each child against the 70% guide, each program,
 *        children not checked out) · #smile/docs (guidelines, orientation, training) · #smile/team (coordinators, and the Children Team with their groups)
 *        #smile/path (v0.34, The Light Path: each child's level and progress, who looks ready, moving up) · #smile/path/milestones (levels and
 *        milestones by pillar) · #smile/path/ceremony (the Diwali ceremony list: awards, passing the light, "ceremony held")
 * Uses the admin site's shared helpers (window.ADMIN_KIT). The server checks everything again.
 */
(function () {
  'use strict';
  var S = window.SOS, esc = S.esc, TZ = 'America/Chicago';
  var $ = function (id) { return document.getElementById(id); };
  var K = function () { return window.ADMIN_KIT; };
  var GROUP = { juniors: 'Juniors', seniors: 'Seniors', teens: 'Teens', senior_teens: 'Senior Teens', under5: 'Under 5', adult: '18+' };
  var GKEYS = ['juniors', 'seniors', 'teens', 'senior_teens'];
  var REG = { submitted: ['Waiting', 'warn'], approved: ['Approved', 'ok'], info_needed: ['Info needed', 'warn'], declined: ['Not approved', 'cx'], withdrawn: ['Withdrawn', ''] };
  var SITE_SMILE = function () { return (S.CFG.siteUrl || 'https://sosmn.org') + '/smile/'; };
  function day(ms) { return ms ? new Date(ms).toLocaleDateString('en-US', { timeZone: TZ, month: 'short', day: 'numeric', year: 'numeric' }) : '—'; }
  function when(ms) { return new Date(ms).toLocaleString('en-US', { timeZone: TZ, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); }
  function nav(cur) {
    return '<div class="sec-head"><h1>SMiLE for Families</h1></div><div class="seg sm-nav">' + [['', 'Children'], ['events', 'Programs'], ['attendance', 'Attendance'], ['path', 'Light Path'], ['docs', 'Guidelines & training'], ['team', 'Team']].map(function (x) {
      return '<a href="#smile' + (x[0] ? '/' + x[0] : '') + '" class="' + (cur === x[0] ? 'on' : '') + '">' + x[1] + '</a>';
    }).join('') + '</div>';
  }

  /* ---------- children and registrations ---------- */
  // v0.51: registration open or closed. Closed: no new families, children, registrations or health details.
  function drawRegOpen() {
    var k = K();
    S.api('GET', '/api/smile/admin/registration').then(function (r) {
      var el = $('smRegOpen'); if (!el) return;
      el.innerHTML = '<div class="card"><b>Registration is ' + (r.open ? 'open' : 'closed') + '</b><p class="small muted">' + (r.open ? 'Parents can set up a family, add children with health and care details, and register.' :
        'Parents can’t set up a family, add a child or register, and no health details are taken. Families already here can still change or remove details and withdraw.') + '</p>' +
        (r.isLead ? (r.open || r.guidelinesPublished ? '<button class="btn btn-ghost btn-sm" type="button" id="smRegBtn">' + (r.open ? 'Close registration' : 'Open registration') + '</button>' : '<p class="small">To open it, first publish the approved guidelines in <a href="#smile/docs">Guidelines & training</a>.</p>') : '') + '</div>';
      if ($('smRegBtn')) $('smRegBtn').onclick = function () {
        if (!r.open && !window.confirm('Open registration? Parents will be able to add children and their health details.')) return;
        S.api('PUT', '/api/smile/admin/registration', { open: !r.open }).then(function () { k.toast('Saved.'); drawRegOpen(); }).catch(function (x) { k.toast(x.message); });
      };
    }).catch(function () {});
  }
  var filter = { group: '', status: '' };
  function drawHome() {
    var k = K(); k.loading();
    S.api('GET', '/api/smile/admin/overview').then(function (j) {
      var T = j.totals, wait = j.children.filter(function (c) { return c.registration && c.registration.status === 'submitted'; });
      var wd = j.children.filter(function (c) { return c.status === 'withdraw_requested'; });
      var h = nav('') + '<p class="small muted">Parents’ portal (not linked from the site yet): <a href="' + esc(SITE_SMILE()) + '" target="_blank" rel="noopener">' + esc(SITE_SMILE()) + '</a> <button class="linkbtn" type="button" id="smCopy">Copy link</button></p><div id="smRegOpen"></div>';
      h += '<div class="kpi-grid">' + k.tile('Approved for ' + j.year, T.approved, T.families + ' families') + k.tile('Waiting for review', T.pending) + k.tile('Withdrawal requests', T.withdrawals) + k.tile('Initiated (approved)', T.initiated) + '</div>';
      h += '<div class="card tbl-wrap"><table class="tbl"><thead><tr><th>Group</th><th>Approved</th><th>Waiting</th></tr></thead><tbody>' + GKEYS.map(function (g) { return '<tr><td>' + GROUP[g] + '</td><td>' + j.counts[g].approved + '</td><td>' + j.counts[g].pending + '</td></tr>'; }).join('') + '</tbody></table></div>';
      if (wd.length) h += '<h2>Withdrawal requests</h2>' + wd.map(function (c) {
        return '<div class="card sm-q"><b>' + esc(c.firstName + ' ' + c.lastName) + '</b> <small class="muted">' + esc(GROUP[c.group] || '') + ' · asked ' + day(c.withdrawRequestedAt) + '</small>' + (c.withdrawReason ? '<p class="small">“' + esc(c.withdrawReason) + '”</p>' : '') + parents(c) +
          (j.isLead ? '<p class="small muted">Please talk with the family first. Approving deletes ' + esc(c.firstName) + '’s record after 14 days.</p><div class="actions-inline"><button class="btn btn-primary btn-sm" data-wd="' + esc(c.id) + '" data-ok="1" type="button">Approve withdrawal</button><button class="btn btn-ghost btn-sm" data-wd="' + esc(c.id) + '" type="button">Keep registered</button></div>' : '<p class="small muted">The SMiLE Coordinator handles withdrawals.</p>') + '</div>';
      }).join('');
      if (wait.length) h += '<h2>Registrations to review (' + wait.length + ')</h2>' + wait.map(function (c) {
        return '<div class="card sm-q"><a href="#smile/child/' + encodeURIComponent(c.id) + '"><b>' + esc(c.firstName + ' ' + c.lastName) + '</b></a> <small class="muted">' + esc(c.age + ' · ' + (GROUP[c.group] || '')) + (c.initiated ? ' · initiated' : '') + '</small>' +
          (c.hasNeeds ? ' <span class="tag warn" title="Open the child to see allergies and care needs">Allergies / care needs</span>' : '') + parents(c) + sibs(j, c) +
          '<div class="actions-inline"><button class="btn btn-primary btn-sm" type="button" data-dec="approved" data-r="' + esc(c.registration.id) + '">Approve</button><button class="btn btn-ghost btn-sm" type="button" data-dec="info_needed" data-r="' + esc(c.registration.id) + '">Ask for more information</button>' + (j.isLead ? '<button class="btn btn-ghost btn-sm" type="button" data-dec="declined" data-r="' + esc(c.registration.id) + '">Decline</button>' : '') + '</div></div>';
      }).join('');
      // Everyone
      var list = j.children.filter(function (c) { return (!filter.group || c.group === filter.group) && (!filter.status || (filter.status === 'none' ? !c.registration : c.registration && c.registration.status === filter.status)); });
      h += '<h2>All children</h2><div class="filters"><select class="input input-sm" id="fG"><option value="">All groups</option>' + GKEYS.map(function (g) { return '<option value="' + g + '"' + (filter.group === g ? ' selected' : '') + '>' + GROUP[g] + '</option>'; }).join('') + '</select>' +
        '<select class="input input-sm" id="fS"><option value="">Any status</option>' + Object.keys(REG).concat(['none']).map(function (r) { return '<option value="' + r + '"' + (filter.status === r ? ' selected' : '') + '>' + (REG[r] ? REG[r][0] : 'Not registered for ' + j.year) + '</option>'; }).join('') + '</select></div>' +
        '<div class="card tbl-wrap"><table class="tbl"><thead><tr><th>Child</th><th>Group</th><th>' + j.year + '</th><th>Parents</th><th></th></tr></thead><tbody>' + list.map(function (c) {
          var r = c.registration;
          return '<tr><td><a href="#smile/child/' + encodeURIComponent(c.id) + '"><b>' + esc(c.firstName + ' ' + c.lastName) + '</b></a><br><small class="muted">' + c.age + (c.initiated ? ' · initiated' : '') + (c.photoOk ? '' : ' · no photos') + '</small></td>' +
            '<td>' + esc(GROUP[c.group] || '') + (c.groupOverride ? ' <small class="muted">(set)</small>' : '') + '</td><td>' + (c.status === 'withdrawn' ? '<span class="tag">Withdrawn · deleted ' + day(c.deleteAfter) + '</span>' : r ? '<span class="tag ' + REG[r.status][1] + '">' + REG[r.status][0] + '</span>' : '<small class="muted">—</small>') + '</td>' +
            '<td><small>' + c.family.filter(function (g) { return g.role === 'parent'; }).map(function (g) { return esc(g.name || g.email); }).join(', ') + '</small></td>' +
            '<td>' + (r && ['approved', 'info_needed', 'declined'].indexOf(r.status) >= 0 ? '<button class="btn btn-ghost btn-sm" type="button" data-mail="' + esc(c.id) + '">' + (r.notifiedAt ? 'Emailed ✓' : 'Email parents') + '</button>' : '') +
            (c.status === 'withdrawn' && j.isLead ? '<button class="btn btn-ghost btn-sm" type="button" data-restore="' + esc(c.id) + '">Restore</button>' : '') + '</td></tr>';
        }).join('') + '</tbody></table></div>' + (list.length ? '' : '<p class="muted">No children here.</p>');
      k.app.innerHTML = h;
      drawRegOpen();
      $('smCopy').onclick = function () { k.copy(SITE_SMILE(), 'Link copied.'); };
      $('fG').onchange = function () { filter.group = this.value; drawHome(); };
      $('fS').onchange = function () { filter.status = this.value; drawHome(); };
      k.app.querySelectorAll('[data-dec]').forEach(function (b) {
        b.onclick = function () {
          var st = b.dataset.dec, note = st === 'approved' ? window.prompt('Approve. A note for the parents (optional):', '') : window.prompt(st === 'declined' ? 'Decline. Please explain to the parents why:' : 'What information do you need from the parents?', '');
          if (note === null) return;
          S.api('PATCH', '/api/smile/admin/registrations/' + encodeURIComponent(b.dataset.r), { status: st, note: note }).then(function () { k.toast('Saved. Remember to email the parents.'); drawHome(); }).catch(function (x) { k.toast(x.message, 5000); });
        };
      });
      k.app.querySelectorAll('[data-wd]').forEach(function (b) {
        b.onclick = function () {
          if (b.dataset.ok && !window.confirm('Approve the withdrawal? The child’s record is deleted after 14 days (you can restore it until then).')) return;
          S.api('POST', '/api/smile/admin/children/' + encodeURIComponent(b.dataset.wd) + '/withdraw', { approve: !!b.dataset.ok }).then(function () { k.toast('Saved.'); drawHome(); }).catch(function (x) { k.toast(x.message); });
        };
      });
      k.app.querySelectorAll('[data-restore]').forEach(function (b) { b.onclick = function () { S.api('POST', '/api/smile/admin/children/' + encodeURIComponent(b.dataset.restore) + '/restore').then(function () { k.toast('Restored.'); drawHome(); }).catch(function (x) { k.toast(x.message); }); }; });
      k.app.querySelectorAll('[data-mail]').forEach(function (b) { b.onclick = function () { emailParents(j, j.children.filter(function (c) { return c.id === b.dataset.mail; })[0]); }; });
    }).catch(K().fail);
  }
  function parents(c) {
    return '<p class="small">' + c.family.map(function (g) {
      return esc((g.name || g.email) + ' (' + (g.relation || (g.role === 'parent' ? 'parent' : 'guardian')) + ')') + (g.role === 'parent' ? (g.ready ? ' <span class="tag ok" title="Guidelines, orientation and this year’s training">ready</span>' : ' <span class="tag warn" title="Guidelines, orientation or this year’s training missing">not ready</span>') : '') + (g.status === 'invited' ? ' <small class="muted">invited</small>' : '');
    }).join(' · ') + '</p>';
  }
  function sibs(j, c) {
    var l = j.children.filter(function (x) { return x.familyId === c.familyId && x.id !== c.id; });
    return l.length ? '<p class="small muted">Siblings: ' + l.map(function (x) { return esc(x.firstName) + ' (' + (x.registration ? REG[x.registration.status][0].toLowerCase() : 'not registered') + ')'; }).join(', ') + '</p>' : '';
  }
  // One-click email to the parents (opens the coordinator's email); recorded as notified
  function emailParents(j, c) {
    var k = K(), r = c.registration, to = c.family.filter(function (g) { return g.role === 'parent'; }).map(function (g) { return g.email; }).join(',');
    var subj = { approved: c.firstName + ' is approved for SMiLE ' + j.year, info_needed: 'SMiLE registration for ' + c.firstName + ': more information needed', declined: 'SMiLE registration for ' + c.firstName }[r.status];
    var body = 'Namaste 🙏\n\n' + ({ approved: c.firstName + ' is approved for SMiLE (children’s meditation and life skills) for ' + j.year + '. You can now sign ' + c.firstName + ' up for programs with a children’s session at ' + SITE_SMILE() + '\n\nPlease remember: a parent or a guardian you named stays at the center during the program.',
      info_needed: 'Thank you for registering ' + c.firstName + ' for SMiLE. Before we can approve it, we need a little more information:\n\n' + (r.note || '') + '\n\nYou can update it at ' + SITE_SMILE(),
      declined: 'Thank you for registering ' + c.firstName + ' for SMiLE. We aren’t able to approve it at this time:\n\n' + (r.note || '') + '\n\nPlease reply if you have any questions.' }[r.status]) +
      (r.status === 'approved' && r.note ? '\n\n' + r.note : '') + '\n\nWith warm regards,\nSMiLE Coordinator\nScience of Spirituality Minneapolis Meditation Center\nsosmn.org · www.sos.org';
    location.href = 'mailto:' + encodeURIComponent(to).replace(/%2C/g, ',') + '?subject=' + encodeURIComponent(subj) + '&body=' + encodeURIComponent(body);
    S.api('PATCH', '/api/smile/admin/registrations/' + encodeURIComponent(r.id), { notified: true }).then(function () { setTimeout(drawHome, 800); }).catch(function () {});
    k.toast('Your email app opens with the message.');
  }

  /* ---------- one child (health and care details: each view recorded) ---------- */
  function drawChild(id) {
    var k = K(); k.loading();
    S.api('GET', '/api/smile/admin/children/' + encodeURIComponent(id)).then(function (j) {
      var c = j.child;
      k.app.innerHTML = '<p><a href="#smile">← Children</a></p><div class="card"><h1 class="h-person">' + esc(c.firstName + ' ' + c.lastName) + '</h1>' +
        '<p class="small muted">' + c.age + ' · born ' + esc(c.birthYm) + (c.initiated ? ' · initiated' : '') + ' · ' + (c.photoOk ? 'photos OK (never named)' : 'no photos') + '</p>' +
        '<label class="field" for="cG">Group</label><select class="input input-sm" id="cG"><option value="">By age (' + esc(GROUP[c.group] || '') + ')</option>' + GKEYS.map(function (g) { return '<option value="' + g + '"' + (c.groupOverride === g ? ' selected' : '') + '>' + GROUP[g] + '</option>'; }).join('') + '</select>' +
        '<div class="sm-kv"><span>Food allergies</span><span>' + (esc(c.allergies) || '<span class="muted">None given</span>') + '</span><span>Health and care needs</span><span>' + (esc(c.careNeeds).replace(/\n/g, '<br>') || '<span class="muted">None given</span>') + '</span>' +
        '<span>Notes for teachers</span><span>' + (esc(c.teacherNotes).replace(/\n/g, '<br>') || '<span class="muted">—</span>') + '</span>' +
        '<span>Emergency contact</span><span>' + esc(j.emergency.name + (j.emergency.relation ? ' (' + j.emergency.relation + ')' : '')) + ' · ' + esc(j.emergency.phone) + '</span>' +
        '<span>Siblings</span><span>' + (j.siblings.length ? j.siblings.map(function (x) { return '<a href="#smile/child/' + encodeURIComponent(x.id) + '">' + esc(x.name) + '</a> (' + x.age + ')'; }).join(', ') : '—') + '</span>' +
        '<span>Registrations</span><span>' + (j.registrations.map(function (r) { return r.year + ': ' + REG[r.status][0] + (r.note ? ' — ' + esc(r.note) : ''); }).join('<br>') || '—') + '</span></div>' +
        '<p class="small muted">Private: seen only by SMiLE Coordinators and the child’s teachers. This view is recorded in Activity.</p></div>' +
        '<div class="card"><h2>The Light Path</h2>' + (j.lightPath ? '<p><b>✦ ' + esc(j.lightPath.name) + '</b> <small class="muted">level ' + j.lightPath.level + ' · ' + esc(j.lightPath.phase) + ' · since ' + day(j.lightPath.since) + ' · ' +
          j.lightPath.done + ' of ' + j.lightPath.total + ' milestones' + (j.lightPath.ready ? ' · <span class="tag ok">Looks ready</span>' : '') + '</small></p>' : '<p class="muted">Level not set yet.</p>') +
        (j.moves.length ? '<div class="sm-kv">' + j.moves.map(function (x) {
          return '<span>' + day(x.doneAt || x.decidedAt) + '</span><span>' + (x.kind === 'start' ? 'Level set: ' + LV(x.to) : LV(x.from) + ' → ' + LV(x.to) + (x.status === 'planned' ? ' <span class="tag warn">at the ceremony</span>' : '')) +
            (x.mentorNote ? '<br><small>Mentor: ' + esc(x.mentorNote) + '</small>' : '') + (x.reflection ? '<br><small>' + esc(c.firstName) + ': “' + esc(x.reflection) + '”</small>' : '') + '</span>';
        }).join('') + '</div>' : '') + '<p><a href="#smile/path">Open the Light Path →</a></p></div>';
      $('cG').onchange = function () { S.api('PATCH', '/api/smile/admin/children/' + encodeURIComponent(c.id), { groupOverride: this.value || null }).then(function () { k.toast('Group saved.'); }).catch(function (x) { k.toast(x.message); }); };
    }).catch(K().fail);
  }

  /* ---------- programs with a children's session ---------- */
  function drawEvents() {
    var k = K(); k.loading();
    S.api('GET', '/api/smile/admin/events').then(function (j) {
      k.app.innerHTML = nav('events') + '<p class="small muted">Tick the programs that have a children’s session, and which groups. Families with approved children sign them up on sosmn.org/smile.</p>' +
        '<div class="card tbl-wrap"><table class="tbl"><thead><tr><th>Program</th><th>Children’s session</th><th>Groups</th><th>Children</th></tr></thead><tbody>' + j.events.map(function (e, n) {
          return '<tr data-n="' + n + '"><td><b>' + esc(e.title) + '</b><br><small class="muted">' + esc(when(e.startsAt)) + '</small></td><td><label class="chk"><input type="checkbox" data-on' + (e.childrenProgram ? ' checked' : '') + '> Yes</label></td>' +
            '<td>' + GKEYS.map(function (g) { return '<label class="chk"><input type="checkbox" data-g="' + g + '"' + (e.groups.indexOf(g) >= 0 ? ' checked' : '') + (e.childrenProgram ? '' : ' disabled') + '> ' + GROUP[g] + '</label>'; }).join(' ') + '</td>' +
            '<td>' + (e.children ? '<button class="linkbtn" type="button" data-kids="' + n + '">' + e.children + '</button>' : '0') + '</td></tr>';
        }).join('') + '</tbody></table></div>' + (j.events.length ? '' : '<p class="muted">No programs in the next 4 months.</p>');
      k.app.querySelectorAll('tr[data-n]').forEach(function (tr) {
        var e = j.events[Number(tr.dataset.n)];
        tr.onchange = function () {
          var on = tr.querySelector('[data-on]').checked, groups = [].map.call(tr.querySelectorAll('[data-g]:checked'), function (x) { return x.dataset.g; });
          S.api('PATCH', '/api/smile/admin/events/' + encodeURIComponent(e.id), { childrenProgram: on, groups: groups.length ? groups : GKEYS }).then(function () { k.toast('Saved.'); drawEvents(); }).catch(function (x) { k.toast(x.message); drawEvents(); });
        };
      });
      k.app.querySelectorAll('[data-kids]').forEach(function (b) {
        b.onclick = function () {
          var e = j.events[Number(b.dataset.kids)];
          S.api('GET', '/api/smile/admin/events/' + encodeURIComponent(e.id) + '/children').then(function (r) {
            k.sheet('<h2 class="sheet-title">Children · ' + esc(e.title) + '</h2><p class="small muted">' + esc(when(e.startsAt)) + '</p>' + GKEYS.map(function (g) {
              var l = r.children.filter(function (c) { return c.group === g; });
              return l.length ? '<h3>' + GROUP[g] + ' (' + l.length + ')</h3><ul>' + l.map(function (c) { return '<li><a href="#smile/child/' + encodeURIComponent(c.id) + '" data-close>' + esc(c.name) + '</a> <small class="muted">' + c.age + '</small>' + (c.hasNeeds ? ' <span class="tag warn">allergies / care</span>' : '') + (c.photoOk ? '' : ' <span class="tag">no photos</span>') + '</li>'; }).join('') + '</ul>' : '';
            }).join('') + '<div class="actions"><button class="btn btn-ghost" type="button" data-close>Close</button></div>');
          }).catch(function (x) { k.toast(x.message); });
        };
      });
    }).catch(K().fail);
  }

  /* ---------- guidelines, orientation and training ---------- */
  var KIND = { guidelines: 'Guidelines', orientation: 'Orientation (once)', training: 'Annual refresher' };
  function drawDocs() {
    var k = K(); k.loading();
    S.api('GET', '/api/smile/admin/docs').then(function (j) {
      k.app.innerHTML = nav('docs') + '<p class="small muted">Parents agree to the published guidelines each year, complete the orientation once and the refresher every year. Publishing a changed text raises its version: parents agree again (guidelines) or redo it this year (training). <b>Publish the guidelines only after the organization has approved them.</b></p>' +
        j.docs.map(function (d) {
          return '<div class="card"><span class="kicker">' + KIND[d.kind] + ' · v' + d.version + '</span> <span class="tag ' + (d.status === 'published' ? 'ok' : 'warn') + '">' + (d.status === 'published' ? 'Published' : 'Draft') + '</span><h3>' + esc(d.title) + '</h3>' +
            '<p class="small muted">' + esc(d.body.slice(0, 180)) + (d.body.length > 180 ? '…' : '') + '</p>' + (j.isLead ? '<button class="btn btn-ghost btn-sm" type="button" data-doc="' + esc(d.id) + '">Edit</button>' : '') + '</div>';
        }).join('') + (j.isLead ? '<div class="actions-inline"><button class="btn btn-soft btn-sm" type="button" data-new="orientation">Add an orientation module</button><button class="btn btn-soft btn-sm" type="button" data-new="training">Add a refresher module</button></div>' : '<p class="small muted">The SMiLE Coordinator edits and publishes these.</p>');
      k.app.querySelectorAll('[data-doc]').forEach(function (b) { b.onclick = function () { editDoc(j.docs.filter(function (d) { return d.id === b.dataset.doc; })[0]); }; });
      k.app.querySelectorAll('[data-new]').forEach(function (b) { b.onclick = function () { editDoc({ kind: b.dataset.new, title: '', body: '', status: 'draft' }); }; });
    }).catch(K().fail);
  }
  function editDoc(d) {
    var k = K(), b = k.sheet('<h2 class="sheet-title">' + KIND[d.kind] + '</h2><label class="field" for="dT">Title</label><input class="input" id="dT" maxlength="120" value="' + esc(d.title) + '">' +
      '<label class="field" for="dB">Text (blank line between paragraphs; **bold**)</label><textarea class="input" id="dB" rows="14" maxlength="20000">' + esc(d.body) + '</textarea>' +
      '<label class="chk"><input type="checkbox" id="dP"' + (d.status === 'published' ? ' checked' : '') + '> Published (parents see it)</label>' +
      '<div class="actions"><button class="btn btn-ghost" type="button" data-close>Cancel</button><button class="btn btn-primary" type="button" id="dOk">Save</button></div>');
    b.querySelector('#dOk').onclick = function () {
      var pub = $('dP').checked;
      if (pub && d.kind === 'guidelines' && d.status !== 'published' && !window.confirm('Publish the guidelines? Only after the organization has approved them. Parents will be asked to agree.')) return;
      var body = { title: $('dT').value, body: $('dB').value, status: pub ? 'published' : 'draft' };
      (d.id ? S.api('PATCH', '/api/smile/admin/docs/' + encodeURIComponent(d.id), body) : S.api('POST', '/api/smile/admin/docs', { kind: d.kind, title: body.title, body: body.body }).then(function (r) { return pub ? S.api('PATCH', '/api/smile/admin/docs/' + encodeURIComponent(r.id), { status: 'published' }) : r; }))
        .then(function () { k.closeSheet(); k.toast('Saved.'); drawDocs(); }).catch(function (x) { k.toast(x.message); });
    };
  }

  /* ---------- coordinators ---------- */
  var ROLE = { lead: 'SMiLE Coordinator', assistant: 'SMiLE Assistant' };
  function drawTeam() {
    var k = K(); k.loading();
    S.api('GET', '/api/smile/admin/coordinators').then(function (j) {
      k.app.innerHTML = nav('team') + '<div class="card"><p class="small muted"><b>SMiLE Coordinators</b> have full control of SMiLE. <b>SMiLE Assistants</b> (junior admins) review registrations and programs and see children’s details, ' +
        'but can’t decline, approve withdrawals, publish guidelines or training, or appoint people. The Super Admin and admins appoint Coordinators; Coordinators appoint Assistants. ' +
        'Everyone here also needs access to admin.sosmn.org (Cloudflare Access → the Admins application).</p>' + (j.coordinators.length ? '<ul class="sm-team">' + j.coordinators.map(function (c) {
          var canRm = j.isAdmin || (j.isLead && c.role === 'assistant');
          return '<li><span class="tag' + (c.role === 'lead' ? ' ok' : '') + '">' + ROLE[c.role] + '</span> ' + esc(c.name ? c.name + ' · ' : '') + esc(c.email) + (canRm ? ' <button class="linkbtn small" type="button" data-rm="' + esc(c.email) + '">Remove</button>' : '') + '</li>';
        }).join('') + '</ul>' : '<p class="muted">None yet: admins can do everything here.</p>') +
        (j.isLead ? '<div class="actions-inline"><input class="input input-sm" id="ccE" type="email" placeholder="Email" style="width:260px">' +
          (j.isAdmin ? '<select class="input input-sm" id="ccR"><option value="lead">SMiLE Coordinator</option><option value="assistant">SMiLE Assistant</option></select>' : '<input type="hidden" id="ccR" value="assistant">') +
          '<button class="btn btn-primary btn-sm" type="button" id="ccAdd">Add</button></div>' : '') + '</div><div id="smCt"></div>';
      drawChildrenTeam();
      if ($('ccAdd')) $('ccAdd').onclick = function () { S.api('POST', '/api/smile/admin/coordinators', { email: $('ccE').value, role: $('ccR').value }).then(function () { k.toast('Added. Remember Cloudflare Access for admin.sosmn.org.', 5000); drawTeam(); }).catch(function (x) { k.toast(x.message); }); };
      k.app.querySelectorAll('[data-rm]').forEach(function (b) { b.onclick = function () { if (window.confirm('Remove ' + b.dataset.rm + '?')) S.api('DELETE', '/api/smile/admin/coordinators/' + encodeURIComponent(b.dataset.rm)).then(function () { k.toast('Removed.'); drawTeam(); }).catch(function (x) { k.toast(x.message); }); }; });
    }).catch(K().fail);
  }

  // Children Team: teachers and helpers, and the groups they look after (they work at sosmn.org/smile#team, no admin access needed)
  function drawChildrenTeam() {
    var k = K();
    S.api('GET', '/api/smile/admin/team').then(function (j) {
      var gsel = function (pre, on) { return GKEYS.map(function (g) { return '<label class="chk"><input type="checkbox" data-' + pre + '="' + g + '"' + (!on || on.indexOf(g) >= 0 ? ' checked' : '') + '> ' + GROUP[g].replace(/ \(.*/, '') + '</label>'; }).join(' '); };
      $('smCt').innerHTML = '<h2>Children Team</h2><div class="card"><p class="small muted">Teachers and helpers. On the day they open <b>sosmn.org/smile</b> → Children Team to check children in and out for their groups and see allergies and care notes (each view is recorded). ' +
        'They don’t need access to admin.sosmn.org. Coordinators and Assistants can do the same for every group.</p>' +
        (j.team.length ? '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Member</th><th>Groups</th><th></th></tr></thead><tbody>' + j.team.map(function (m) {
          return '<tr><td>' + esc(m.name ? m.name + ' · ' : '') + esc(m.email) + '</td><td>' + (j.isLead ? '<span class="sm-gs" data-who="' + esc(m.email) + '">' + gsel('g', m.groups) + '</span>' : esc(m.groups.map(function (g) { return GROUP[g].replace(/ \(.*/, ''); }).join(', '))) + '</td>' +
            '<td>' + (j.isLead ? '<button class="linkbtn small" type="button" data-trm="' + esc(m.email) + '">Remove</button>' : '') + '</td></tr>';
        }).join('') + '</tbody></table></div>' : '<p class="muted">No one yet.</p>') +
        (j.isLead ? '<div class="actions-inline"><input class="input input-sm" id="ctE" type="email" placeholder="Email (the one they sign in with)" style="width:260px"><span>' + gsel('n') + '</span><button class="btn btn-primary btn-sm" type="button" id="ctAdd">Add</button></div>' : '') + '</div>';
      function save(email, groups, msg) { return S.api('POST', '/api/smile/admin/team', { email: email, groups: groups }).then(function () { k.toast(msg); drawChildrenTeam(); }).catch(function (x) { k.toast(x.message); }); }
      if ($('ctAdd')) $('ctAdd').onclick = function () { save($('ctE').value, [].map.call(k.app.querySelectorAll('[data-n]:checked'), function (x) { return x.dataset.n; }), 'Added. They’ll see Children Team at sosmn.org/smile once signed in.'); };
      k.app.querySelectorAll('.sm-gs').forEach(function (w) { w.onchange = function () { save(w.dataset.who, [].map.call(w.querySelectorAll('[data-g]:checked'), function (x) { return x.dataset.g; }), 'Groups saved.'); }; });
      k.app.querySelectorAll('[data-trm]').forEach(function (b) { b.onclick = function () { if (window.confirm('Remove ' + b.dataset.trm + ' from the Children Team?')) S.api('DELETE', '/api/smile/admin/team/' + encodeURIComponent(b.dataset.trm)).then(function () { k.toast('Removed.'); drawChildrenTeam(); }).catch(function (x) { k.toast(x.message); }); }; });
    }).catch(function () {});
  }

  /* ---------- attendance ---------- */
  function drawAttendance() {
    var k = K(); k.loading();
    S.api('GET', '/api/smile/admin/attendance').then(function (j) {
      var low = j.children.filter(function (c) { return c.held >= 3 && c.pct != null && c.pct < 70; });
      var h = nav('attendance') + '<div class="card"><p class="small muted">For ' + j.year + '. A child’s sessions are the programs held for their group since they were approved; absences the parents told us about in advance aren’t counted. ' +
        'The Code of Conduct asks for at least 70% attendance in the year: this is a guide for a kind conversation with the parents, nothing happens automatically.</p></div>';
      if (j.notCheckedOut.length) h += '<div class="card sm-alert"><b>Not checked out</b> (past 2 weeks): ' + j.notCheckedOut.map(function (x) { return '<a href="#smile/child/' + encodeURIComponent(x.childId) + '">' + esc(x.name) + '</a> <small class="muted">' + esc(x.title + ', ' + day(x.endsAt)) + '</small>'; }).join(' · ') +
        '<p class="small muted">Usually a missed tap at pick-up. A teacher can check them out at sosmn.org/smile → Children Team (past week).</p></div>';
      h += '<h2>Below 70%' + (low.length ? ' (' + low.length + ')' : '') + '</h2>' + (low.length ? '<div class="card"><p>' + low.map(function (c) { return '<a href="#smile/child/' + encodeURIComponent(c.id) + '">' + esc(c.name) + '</a> <small class="muted">' + c.present + '/' + c.held + ' · ' + c.pct + '%</small>'; }).join(' · ') + '</p></div>' : '<p class="muted small">No one (children with at least 3 sessions are counted).</p>');
      h += '<h2>Children</h2><div class="card tbl-wrap"><table class="tbl"><thead><tr><th>Child</th><th>Group</th><th>Came</th><th>Sessions</th><th>Excused</th><th>%</th></tr></thead><tbody>' + j.children.map(function (c) {
        return '<tr><td><a href="#smile/child/' + encodeURIComponent(c.id) + '">' + esc(c.name) + '</a></td><td>' + esc((GROUP[c.group] || '').replace(/ \(.*/, '')) + '</td><td>' + c.present + '</td><td>' + c.held + '</td><td>' + c.excused + '</td><td>' + (c.pct == null ? '—' : c.pct + '%') + '</td></tr>';
      }).join('') + '</tbody></table></div>';
      h += '<h2>Programs</h2><div class="card tbl-wrap"><table class="tbl"><thead><tr><th>Program</th><th>Signed up</th><th>Came</th><th></th></tr></thead><tbody>' + (j.events.map(function (e) {
        return '<tr><td>' + esc(e.title) + '<br><small class="muted">' + esc(when(e.startsAt)) + '</small></td><td>' + e.signedUp + '</td><td>' + e.came + '</td><td>' + (e.stillIn ? '<span class="tag warn">' + e.stillIn + ' not checked out</span>' : '') + '</td></tr>';
      }).join('') || '<tr><td colspan="4" class="muted">No programs yet this year.</td></tr>') + '</tbody></table></div>';
      k.app.innerHTML = h;
    }).catch(K().fail);
  }

  /* ---------- The Light Path ---------- */
  var LVN = ['', 'Spark', 'Ember', 'Glow', 'Candle', 'Diya', 'Lamp', 'Lantern', 'Torch', 'Beacon', 'Star', 'Moon', 'Dawn', 'Sun'];
  function LV(n) { return n ? LVN[n] + ' (' + n + ')' : '—'; }
  var AWARD = { '': '—', pin: 'Pin', pendant: 'Pendant', card: 'Card' };
  function pathNav(cur) {
    return nav('path') + '<div class="seg sm-nav sm-sub">' + [['', 'Children'], ['milestones', 'Levels & milestones'], ['ceremony', 'Diwali ceremony']].map(function (x) {
      return '<a href="#smile/path' + (x[0] ? '/' + x[0] : '') + '" class="' + (cur === x[0] ? 'on' : '') + '">' + x[1] + '</a>';
    }).join('') + '</div>';
  }
  var pathFilter = { group: '', show: '' };
  function drawPath(sub) {
    var k = K(); k.loading();
    S.api('GET', '/api/smile/admin/path').then(function (j) {
      if (sub === 'milestones') return drawMilestones(j);
      if (sub === 'ceremony') return drawCeremony(j);
      var kids = j.children.filter(function (c) {
        return (!pathFilter.group || c.group === pathFilter.group) && (!pathFilter.show || (pathFilter.show === 'notset' ? !c.path : pathFilter.show === 'ready' ? c.path && (c.path.ready || c.path.approaching) : true));
      });
      var nMs = j.levels.reduce(function (a, L) { return a + L.milestones.length; }, 0);
      var h = pathNav('') + '<div class="card"><p class="small muted">Thirteen levels from Spark to Sun. Teachers tick milestones on the Children Team screen; you confirm each move up after a short mentor conversation, usually all together at the Diwali ceremony. ' +
        'Older starters in levels 1–8 can move up after 4 months. No one moves backward. Parents see only the level and a progress bar.</p>' +
        (j.notSet ? '<p><span class="tag warn">' + j.notSet + ' without a level</span> Set each child’s starting level (the suggestion is from their age).</p>' : '') +
        (nMs ? '' : '<p><span class="tag warn">No milestones yet</span> <a href="#smile/path/milestones">Add them in Levels & milestones</a>.</p>') + '</div>';
      h += '<div class="actions-inline"><select class="input input-sm" id="pfG"><option value="">All groups</option>' + GKEYS.map(function (g) { return '<option value="' + g + '"' + (pathFilter.group === g ? ' selected' : '') + '>' + GROUP[g] + '</option>'; }).join('') + '</select>' +
        '<select class="input input-sm" id="pfS"><option value="">Everyone</option><option value="notset"' + (pathFilter.show === 'notset' ? ' selected' : '') + '>Level not set</option><option value="ready"' + (pathFilter.show === 'ready' ? ' selected' : '') + '>Ready or approaching</option></select></div>';
      h += '<div class="card tbl-wrap"><table class="tbl"><thead><tr><th>Child</th><th>Level</th><th>Progress</th><th>At level</th><th>Attendance</th><th></th></tr></thead><tbody>' + (kids.map(function (c) {
        var p = c.path, lvl = j.isLead ? '<select class="input input-sm" data-lvl="' + esc(c.id) + '"><option value="">Set level…</option>' + LVN.slice(1).map(function (n, i) { return '<option value="' + (i + 1) + '"' + (p && p.level === i + 1 ? ' selected' : '') + '>' + (i + 1) + ' ' + n + (!p && c.suggested === i + 1 ? ' (suggested)' : '') + '</option>'; }).join('') + '</select>' : (p ? LV(p.level) : '<span class="muted">Not set</span>');
        var st = !p ? '' : p.top ? '<span class="tag ok">Sun</span>' : c.planned ? '<span class="tag warn">' + (c.planned.kind === 'ceremony' ? 'On the ceremony list' : 'Planned') + '</span>' : p.ready ? '<span class="tag ok">Looks ready</span>' : p.approaching ? '<span class="tag">Approaching</span>' : '';
        return '<tr><td><a href="#smile/child/' + encodeURIComponent(c.id) + '">' + esc(c.name) + '</a><br><small class="muted">' + esc((c.age == null ? '' : c.age + ' · ') + (GROUP[c.group] || '')) + (c.approved ? '' : ' · not approved') + '</small></td><td>' + lvl + '</td>' +
          '<td>' + (p ? (p.total ? p.done + ' / ' + p.total + ' <small class="muted">(' + p.pct + '%)</small>' : '<span class="muted">no milestones</span>') : '') + '</td><td>' + (p ? p.months + ' mo' : '') + '</td><td>' + (c.attendancePct == null ? '—' : c.attendancePct + '%') + '</td>' +
          '<td>' + st + (j.isLead && p && !p.top && !c.planned ? ' <button class="linkbtn small" type="button" data-move="' + esc(c.id) + '">Move up…</button>' : '') + '</td></tr>';
      }).join('') || '<tr><td colspan="6" class="muted">No children.</td></tr>') + '</tbody></table></div>';
      h += '<h2>Children by level</h2><div class="card tbl-wrap"><table class="tbl"><thead><tr><th>Level</th>' + GKEYS.map(function (g) { return '<th>' + GROUP[g] + '</th>'; }).join('') + '<th>All</th></tr></thead><tbody>' + j.byLevel.map(function (r) {
        var all = GKEYS.reduce(function (a, g) { return a + r[g]; }, 0); return '<tr><td>' + r.n + ' ' + esc(r.name) + '</td>' + GKEYS.map(function (g) { return '<td>' + (r[g] || '') + '</td>'; }).join('') + '<td>' + (all || '') + '</td></tr>';
      }).join('') + '</tbody></table></div>';
      k.app.innerHTML = h;
      $('pfG').onchange = function () { pathFilter.group = this.value; drawPath(''); }; $('pfS').onchange = function () { pathFilter.show = this.value; drawPath(''); };
      k.app.querySelectorAll('[data-lvl]').forEach(function (x) {
        x.onchange = function () { if (!x.value) return; S.api('PUT', '/api/smile/admin/children/' + encodeURIComponent(x.dataset.lvl) + '/level', { level: Number(x.value) }).then(function () { k.toast('Level set: ' + LVN[x.value] + '.'); drawPath(''); }).catch(function (e) { k.toast(e.message); }); };
      });
      k.app.querySelectorAll('[data-move]').forEach(function (b) { b.onclick = function () { moveSheet(j.children.filter(function (c) { return c.id === b.dataset.move; })[0]); }; });
    }).catch(K().fail);
  }
  function moveSheet(c) {
    var k = K(), p = c.path, first = c.name.split(' ')[0];
    var b = k.sheet('<h2 class="sheet-title">' + esc(c.name) + ': ' + esc(LVN[p.level]) + ' → ' + esc(LVN[p.level + 1]) + '</h2>' +
      '<p class="small muted">' + p.months + ' months at ' + esc(LVN[p.level]) + ' · ' + (p.total ? p.done + ' of ' + p.total + ' milestones' : 'no milestones written') + (c.attendancePct == null ? '' : ' · attendance ' + c.attendancePct + '%') + '. No tests: moving up follows a short mentor conversation and the child’s own reflection.</p>' +
      '<label class="field" for="mvN">Mentor conversation (notes)</label><textarea class="input" id="mvN" rows="3" maxlength="1000"></textarea>' +
      '<label class="field" for="mvR">' + esc(first) + '’s own reflection</label><textarea class="input" id="mvR" rows="2" maxlength="1000"></textarea>' +
      '<label class="field" for="mvA">Award</label><select class="input" id="mvA"><option value="">Choose later</option><option value="pin">Pin</option><option value="pendant">Pendant</option><option value="card">Card</option></select>' +
      '<label class="field">When</label><label class="chk"><input type="radio" name="mvW" value="ceremony" checked> At the Diwali ceremony, with everyone</label>' +
      (p.canMoveNow ? '<label class="chk"><input type="radio" name="mvW" value="now"> Now (an older starter, ' + p.months + ' months at this level)</label>' : '') +
      '<div class="actions"><button class="btn btn-ghost" type="button" data-close>Cancel</button><button class="btn btn-primary" type="button" id="mvOk">Confirm</button></div>');
    b.querySelector('#mvOk').onclick = function () {
      var w = b.querySelector('[name="mvW"]:checked').value;
      S.api('POST', '/api/smile/admin/children/' + encodeURIComponent(c.id) + '/move', { when: w, mentorNote: b.querySelector('#mvN').value, reflection: b.querySelector('#mvR').value, award: b.querySelector('#mvA').value })
        .then(function () { k.closeSheet(); k.toast(w === 'now' ? first + ' is now ' + LVN[p.level + 1] + '.' : first + ' is on the ceremony list.'); drawPath(''); }).catch(function (e) { k.toast(e.message); });
    };
  }
  function drawMilestones(j) {
    var k = K(), PN = {}; j.pillars.forEach(function (p) { PN[p.key] = p.name; });
    var h = pathNav('milestones') + '<div class="card"><p class="small muted">Write the milestones for each level under the four pillars: <b>Spirit</b> (meditation and prayer), <b>Self</b> (personal growth), <b>Values</b> (non-violence, truthfulness, humility, purity, selfless service) and <b>Seva</b>. ' +
      'Teachers tick them on the Children Team screen. A child looks ready to move up after about a year at the level and 75% of its milestones. Meditation times are still to be set by the children’s program guidance.</p></div>';
    h += j.levels.map(function (L) {
      return '<details class="card sm-lvl"' + (L.milestones.length ? '' : '') + '><summary><b>' + L.n + ' · ' + esc(L.name) + '</b> <small class="muted">' + esc(L.phase) + ' · ideal age ' + L.idealAge + ' · ' + L.milestones.length + ' milestones</small></summary>' +
        (j.isLead ? '<div class="actions-inline"><input class="input input-sm" data-lname="' + L.n + '" value="' + esc(L.name) + '" maxlength="40" style="width:140px"><input class="input input-sm" data-ldesc="' + L.n + '" value="' + esc(L.description) + '" maxlength="2000" placeholder="Short description (optional)" style="flex:1;min-width:200px"><button class="btn btn-ghost btn-sm" type="button" data-lsave="' + L.n + '">Save</button></div>' : (L.description ? '<p>' + esc(L.description) + '</p>' : '')) +
        j.pillars.map(function (pl) {
          var list = L.milestones.filter(function (x) { return x.pillar === pl.key; });
          return '<h3 class="sm-pillar">' + esc(pl.name) + '</h3>' + (list.length ? '<ul class="sm-mlist">' + list.map(function (x) {
            return '<li>' + (j.isLead ? '<input class="input input-sm" data-mtext="' + esc(x.id) + '" value="' + esc(x.text) + '" maxlength="300"> <button class="linkbtn small" type="button" data-mrm="' + esc(x.id) + '">Remove</button>' : esc(x.text)) + '</li>';
          }).join('') + '</ul>' : '<p class="small muted">None yet.</p>') +
            (j.isLead ? '<div class="actions-inline"><input class="input input-sm" data-mnew="' + L.n + '|' + pl.key + '" placeholder="Add a ' + esc(pl.name) + ' milestone for ' + esc(L.name) + '" maxlength="300" style="flex:1;min-width:220px"><button class="btn btn-soft btn-sm" type="button" data-madd="' + L.n + '|' + pl.key + '">Add</button></div>' : '');
        }).join('') + '</details>';
    }).join('');
    k.app.innerHTML = h;
    var open = sessionStorage.getItem('smLvlOpen'); if (open) { var d = k.app.querySelectorAll('.sm-lvl')[Number(open) - 1]; if (d) d.open = true; }
    k.app.querySelectorAll('.sm-lvl').forEach(function (d, i) { d.ontoggle = function () { if (d.open) try { sessionStorage.setItem('smLvlOpen', String(i + 1)); } catch (e) {} }; });
    function again(msg) { return function () { k.toast(msg); drawPath('milestones'); }; }
    function err(e) { k.toast(e.message); }
    k.app.querySelectorAll('[data-lsave]').forEach(function (b) { var n = b.dataset.lsave; b.onclick = function () { S.api('PATCH', '/api/smile/admin/path/levels/' + n, { name: k.app.querySelector('[data-lname="' + n + '"]').value, description: k.app.querySelector('[data-ldesc="' + n + '"]').value }).then(again('Level saved.')).catch(err); }; });
    k.app.querySelectorAll('[data-madd]').forEach(function (b) {
      var x = b.dataset.madd.split('|'), inp = k.app.querySelector('[data-mnew="' + b.dataset.madd + '"]');
      var add = function () { if (!inp.value.trim()) return; S.api('POST', '/api/smile/admin/path/milestones', { level: Number(x[0]), pillar: x[1], text: inp.value }).then(again('Milestone added.')).catch(err); };
      b.onclick = add; inp.onkeydown = function (ev) { if (ev.key === 'Enter') add(); };
    });
    k.app.querySelectorAll('[data-mtext]').forEach(function (inp) { inp.onchange = function () { S.api('PATCH', '/api/smile/admin/path/milestones/' + encodeURIComponent(inp.dataset.mtext), { text: inp.value }).then(function () { k.toast('Saved.'); }).catch(err); }; });
    k.app.querySelectorAll('[data-mrm]').forEach(function (b) { b.onclick = function () { if (window.confirm('Remove this milestone? Ticks already given stay in the history.')) S.api('DELETE', '/api/smile/admin/path/milestones/' + encodeURIComponent(b.dataset.mrm)).then(again('Removed.')).catch(err); }; });
  }
  function drawCeremony(j) {
    var k = K(), list = j.ceremony, illum = j.children.filter(function (c) { return c.path && c.path.level >= 9; });
    var h = pathNav('ceremony') + '<div class="card"><p class="small muted">Everyone moves up together at the yearly Diwali “Festival of Lights” ceremony. Each child receives a pin, pendant or card showing their light. ' +
      'Illuminate youth (levels 9–13) pin Kindle children (levels 1–4): “passing the light”. Celebrations are together, not in rank order.</p></div>';
    h += '<div class="card tbl-wrap"><table class="tbl"><thead><tr><th>Child</th><th>Moving up</th><th>Award</th><th>Passing the light</th><th></th></tr></thead><tbody>' + (list.map(function (x) {
      return '<tr><td><a href="#smile/child/' + encodeURIComponent(x.childId) + '">' + esc(x.name) + '</a><br><small class="muted">' + esc(GROUP[x.group] || '') + '</small></td><td>' + esc(LVN[x.from]) + ' → <b>' + esc(LVN[x.to]) + '</b></td>' +
        '<td>' + (j.isLead ? '<select class="input input-sm" data-aw="' + esc(x.id) + '">' + Object.keys(AWARD).map(function (a) { return '<option value="' + a + '"' + (x.award === a ? ' selected' : '') + '>' + AWARD[a] + '</option>'; }).join('') + '</select>' : AWARD[x.award]) + '</td>' +
        '<td>' + (x.to <= 4 ? (j.isLead ? '<select class="input input-sm" data-pin="' + esc(x.id) + '"><option value="">—</option>' + illum.map(function (c) { return '<option value="' + esc(c.id) + '"' + (x.pinnedBy === c.id ? ' selected' : '') + '>' + esc(c.name) + ' (' + esc(LVN[c.path.level]) + ')</option>'; }).join('') + '</select>' : esc(x.pinnedByName || '—')) : '<span class="muted">—</span>') + '</td>' +
        '<td>' + (j.isLead ? '<button class="linkbtn small" type="button" data-rmv="' + esc(x.id) + '">Take off the list</button>' : '') + '</td></tr>';
    }).join('') || '<tr><td colspan="5" class="muted">No one yet. Choose “Move up…” for a child on the Children page.</td></tr>') + '</tbody></table></div>';
    if (list.length) {
      var awards = { pin: 0, pendant: 0, card: 0 }; list.forEach(function (x) { if (awards[x.award] != null) awards[x.award]++; });
      h += '<p class="small">To prepare: ' + awards.pin + ' pins, ' + awards.pendant + ' pendants, ' + awards.card + ' cards' + (list.some(function (x) { return !x.award; }) ? ' · <span class="tag warn">' + list.filter(function (x) { return !x.award; }).length + ' not chosen</span>' : '') + '.</p>' +
        '<div class="actions-inline"><button class="btn btn-ghost btn-sm" type="button" id="cerPrint">Print the list</button>' + (j.isLead ? '<button class="btn btn-primary btn-sm" type="button" id="cerHeld">Ceremony held: move everyone up</button>' : '') + '</div>';
    }
    k.app.innerHTML = h;
    function err(e) { k.toast(e.message); }
    k.app.querySelectorAll('[data-aw]').forEach(function (x) { x.onchange = function () { S.api('PATCH', '/api/smile/admin/moves/' + encodeURIComponent(x.dataset.aw), { award: x.value }).then(function () { k.toast('Saved.'); }).catch(err); }; });
    k.app.querySelectorAll('[data-pin]').forEach(function (x) { x.onchange = function () { S.api('PATCH', '/api/smile/admin/moves/' + encodeURIComponent(x.dataset.pin), { pinnedBy: x.value || null }).then(function () { k.toast('Saved.'); }).catch(err); }; });
    k.app.querySelectorAll('[data-rmv]').forEach(function (b) { b.onclick = function () { S.api('DELETE', '/api/smile/admin/moves/' + encodeURIComponent(b.dataset.rmv)).then(function () { k.toast('Taken off the list.'); drawPath('ceremony'); }).catch(err); }; });
    if ($('cerPrint')) $('cerPrint').onclick = function () { window.print(); };
    if ($('cerHeld')) $('cerHeld').onclick = function () {
      if (!window.confirm('Move all ' + list.length + ' children on the list up one level now?')) return;
      S.api('POST', '/api/smile/admin/ceremony').then(function (r) { k.toast(r.moved + ' children moved up. Happy Diwali! 🪔'); drawPath('ceremony'); }).catch(err);
    };
  }

  window.ADMIN_SMILE = {
    draw: function (sub, id) {
      if (sub === 'child' && id) drawChild(id); else if (sub === 'events') drawEvents(); else if (sub === 'attendance') drawAttendance(); else if (sub === 'path') drawPath(id || ''); else if (sub === 'docs') drawDocs(); else if (sub === 'team') drawTeam(); else drawHome();
    }
  };
})();
