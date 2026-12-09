/* admin.sosmn.org/smile → SMiLE for Families, the SMiLE Coordinator's realm (v0.32). Spec: docs/SMILE-FAMILIES.md.
 * Pages: #smile (registrations to review, children by group) · #smile/child/<id> (health and care details: each view is recorded)
 *        #smile/events (which programs have a children's session) · #smile/attendance (v0.33: each child against the 70% guide, each program,
 *        children not checked out) · #smile/docs (guidelines, orientation, training) · #smile/team (coordinators, and the Children Team with their groups)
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
    return '<div class="sec-head"><h1>SMiLE for Families</h1></div><div class="seg sm-nav">' + [['', 'Children'], ['events', 'Programs'], ['attendance', 'Attendance'], ['docs', 'Guidelines & training'], ['team', 'Team']].map(function (x) {
      return '<a href="#smile' + (x[0] ? '/' + x[0] : '') + '" class="' + (cur === x[0] ? 'on' : '') + '">' + x[1] + '</a>';
    }).join('') + '</div>';
  }

  /* ---------- children and registrations ---------- */
  var filter = { group: '', status: '' };
  function drawHome() {
    var k = K(); k.loading();
    S.api('GET', '/api/smile/admin/overview').then(function (j) {
      var T = j.totals, wait = j.children.filter(function (c) { return c.registration && c.registration.status === 'submitted'; });
      var wd = j.children.filter(function (c) { return c.status === 'withdraw_requested'; });
      var h = nav('') + '<p class="small muted">Parents’ portal (not linked from the site yet): <a href="' + esc(SITE_SMILE()) + '" target="_blank" rel="noopener">' + esc(SITE_SMILE()) + '</a> <button class="linkbtn" type="button" id="smCopy">Copy link</button></p>';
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
        '<p class="small muted">Private: seen only by SMiLE Coordinators (and, from phase 2, the child’s teachers). This view is recorded in Activity.</p></div>';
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

  window.ADMIN_SMILE = {
    draw: function (sub, id) {
      if (sub === 'child' && id) drawChild(id); else if (sub === 'events') drawEvents(); else if (sub === 'attendance') drawAttendance(); else if (sub === 'docs') drawDocs(); else if (sub === 'team') drawTeam(); else drawHome();
    }
  };
})();
