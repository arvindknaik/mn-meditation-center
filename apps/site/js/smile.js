/* sosmn.org/smile — SMiLE for Families, the parents' portal (v0.32). Not linked from the site yet. Spec: docs/SMILE-FAMILIES.md.
 * Pages (after #):  (none) My family · guidelines · training · events
 * Steps for a family: set up the family and an emergency contact → add children → agree to the guidelines (each year) →
 * orientation (once) and this year's refresher → register for the year (the SMiLE Coordinator approves once a year) →
 * sign children up for events with a children's program (automatic once approved). Everything is checked again by the server.
 */
(function () {
  'use strict';
  var S = window.SOS, $ = function (id) { return document.getElementById(id); }, esc = S.esc;
  var box = $('smBody'), me = null, TZ = 'America/Chicago';
  var GROUP = { juniors: 'Juniors (5–8)', seniors: 'Seniors (9–12)', teens: 'Teens (13–15)', senior_teens: 'Senior Teens (16–17)', under5: 'Under 5: stays with a parent', adult: '18+' };
  var REG = { submitted: ['Waiting for approval', ''], approved: ['Approved ✓', 'ok'], info_needed: ['More information needed', 'warn'], declined: ['Not approved', 'cx'], withdrawn: ['Withdrawn', ''] };

  function toast(m) { var t = $('toast'); if (!t) { window.alert(m); return; } t.textContent = m; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(function () { t.hidden = true; }, 4000); }
  function sheet(html) { var d = $('sheet'); $('sheetBody').innerHTML = html; if (d.showModal && !d.open) d.showModal(); return $('sheetBody'); }
  function closeSheet() { var d = $('sheet'); if (d && d.open) d.close(); }
  function day(ms) { return new Date(ms).toLocaleDateString('en-US', { timeZone: TZ, weekday: 'short', month: 'short', day: 'numeric' }); }
  function time(ms) { return new Date(ms).toLocaleTimeString('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' }); }
  function fail(x) { box.innerHTML = '<div class="card"><p>' + esc(x.message || 'Something went wrong.') + '</p><p><a href="#">Back</a></p></div>'; }
  function para(t) { return esc(t || '').split(/\n{2,}/).map(function (p) { return '<p>' + p.replace(/\n/g, '<br>').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>') + '</p>'; }).join(''); }
  function call(method, path, body, msg) { return S.api(method, path, body).then(function (j) { if (msg) toast(msg); return load().then(route); }).catch(function (x) { toast(x.message); }); }
  function load() { return S.api('GET', '/api/smile/me').then(function (j) { me = j; return j; }); }
  function head(sub) { return '<div class="sec-head page-head"><h1>SMiLE for Families</h1>' + (me && me.isCoordinator ? '<a class="btn btn-ghost btn-sm" href="' + adminSite() + '/smile/" target="_blank" rel="noopener">Coordinator ↗</a>' : '') + '</div>' + (sub || ''); }
  function adminSite() { var h = location.hostname; if (h === 'localhost' || h === '127.0.0.1') return location.protocol + '//' + h + ':8001'; if (/^test\./.test(h)) return 'https://test-admin.' + h.slice(5); return 'https://admin.' + h.replace(/^www\./, ''); }

  /* ---------- My family (steps) ---------- */
  function drawHome() {
    var f = me.family, kids = me.children || [], active = kids.filter(function (c) { return c.status === 'active'; });
    var guideOk = me.guidelinesOk, trainOk = me.orientationOk && me.trainingOk;
    var approved = active.filter(function (c) { return c.registration && c.registration.status === 'approved'; });
    function step(n, done, title, body) { return '<section class="card sm-step' + (done ? ' done' : '') + '"><h2><span class="sm-n">' + (done ? '✓' : n) + '</span>' + title + '</h2>' + body + '</section>'; }
    var h = head('<p class="sm-intro">School for Meditation &amp; Life Skills Education: meditation, values and life skills for children and teens aged 5–17, offered free by seva volunteers. ' +
      '<b>A parent or a guardian you name stays at the center during the program.</b> Children under 5 stay with a parent.</p>');
    if (!f) {
      h += step(1, false, 'Set up your family', '<p class="small muted">You can add your children, another parent or guardian, and an emergency contact.</p>' + famForm(null, true));
      box.innerHTML = h; bindFam(true); return;
    }
    // 1. Family and emergency contact
    h += step(1, !!f.emergency.phone, 'Family and emergency contact',
      '<div class="sm-people">' + me.guardians.map(function (g) {
        return '<span class="sm-person"><b>' + esc(g.name || g.email) + '</b> <small class="muted">' + esc((g.relation || (g.role === 'parent' ? 'Parent' : 'Guardian')) + (g.status === 'invited' ? ' · invited' : '')) + '</small>' +
          (g.me ? '' : ' <button class="linkbtn small" type="button" data-rmg="' + esc(g.email) + '">Remove</button>') + '</span>';
      }).join('') + '</div><p class="small">Emergency contact: ' + (f.emergency.phone ? '<b>' + esc(f.emergency.name) + '</b> (' + esc(f.emergency.relation) + ') · ' + esc(f.emergency.phone) : '<span class="tag warn">Please add one</span>') + '</p>' +
      '<div class="sm-row"><button class="btn btn-ghost btn-sm" type="button" id="smEm">Emergency contact</button><button class="btn btn-ghost btn-sm" type="button" id="smGuard">Add a parent or guardian</button></div>');
    // 2. Children
    h += step(2, active.length > 0, 'Your children', (kids.length ? kids.map(function (c) {
      var r = c.registration, st = c.status === 'withdraw_requested' ? '<span class="tag warn">Withdrawal requested</span>' : c.status === 'withdrawn' ? '<span class="tag">Withdrawn</span>' : r ? '<span class="tag ' + REG[r.status][1] + '">' + REG[r.status][0] + '</span>' : '<span class="tag">Not registered for ' + me.year + '</span>';
      return '<div class="sm-child"><div><b>' + esc(c.firstName + ' ' + c.lastName) + '</b> <small class="muted">' + esc(c.age + ' · ' + (GROUP[c.group] || '')) + '</small><br>' + st +
        (r && r.note && r.status !== 'approved' ? '<small class="sm-note">' + esc(r.note) + '</small>' : '') + '</div>' +
        (c.status === 'active' ? '<button class="btn btn-ghost btn-sm" type="button" data-edit="' + esc(c.id) + '">Edit</button>' : c.status === 'withdraw_requested' ? '<button class="btn btn-ghost btn-sm" type="button" data-unw="' + esc(c.id) + '">Cancel request</button>' : '') + '</div>';
    }).join('') : '<p class="muted">No children added yet.</p>') + '<div class="sm-row"><button class="btn btn-soft btn-sm" type="button" id="smAdd">Add a child</button></div>');
    // 3. Guidelines
    h += step(3, guideOk, 'Guidelines for ' + me.year, !me.guidelines ? '<p class="muted">The guidelines are being reviewed. You’ll be able to read and agree to them here soon.</p>' :
      (guideOk ? '<p class="small">You agreed to the guidelines for ' + me.year + '. <a href="#guidelines">Read them again</a></p>' : '<p>Please read the guidelines and agree to them. You agree once each year, and again if they change.</p><a class="btn btn-primary btn-sm" href="#guidelines">Read the guidelines</a>'));
    // 4. Orientation and training
    h += step(4, trainOk, 'Parents’ orientation and training', '<ul class="sm-mods">' + me.modules.map(function (x) {
      return '<li><a href="#training/' + esc(x.id) + '">' + esc(x.title) + '</a> ' + (x.done ? '<span class="tag ok">Done</span>' : '<span class="tag">To do</span>') + ' <small class="muted">' + (x.kind === 'orientation' ? 'once' : 'every year') + '</small></li>';
    }).join('') + '</ul>');
    // 5. Register for the year
    var canReg = active.filter(function (c) { return !c.registration || ['info_needed', 'withdrawn', 'declined'].indexOf(c.registration.status) >= 0; });
    var ready = guideOk && trainOk && !!f.emergency.phone;
    h += step(5, active.length > 0 && !canReg.length, 'Register for ' + me.year, '<p class="small muted">One registration a year (January–December). The SMiLE Coordinator reviews it; after that, you sign your children up for each program yourself.</p>' +
      (canReg.length ? (ready ? '<div class="sm-pick" id="smRegPick">' + canReg.map(function (c) { return '<label class="chk"><input type="checkbox" value="' + esc(c.id) + '" checked> ' + esc(c.firstName) + '</label>'; }).join('') + '</div>' +
        '<button class="btn btn-primary btn-sm" type="button" id="smReg">Register for ' + me.year + '</button>' : '<p class="notice small">First: ' + [!f.emergency.phone ? 'an emergency contact' : '', !guideOk ? 'the guidelines' : '', !trainOk ? 'orientation and training' : ''].filter(Boolean).join(', ') + '.</p>') :
        (active.length ? '<p class="small">All your children are registered for ' + me.year + '.</p>' : '<p class="small muted">Add a child first.</p>')));
    // 6. Programs
    h += step(6, false, 'Children’s programs', approved.length ? (me.events.length ? '<p class="small muted">Programs with a children’s session in the next 3 months. Tick who’s coming.</p>' + me.events.map(function (e) {
      var fit = approved.filter(function (c) { return e.groups.indexOf(c.group) >= 0; });
      return '<div class="sm-ev"><div><b>' + esc(e.title) + '</b><small class="muted">' + esc(day(e.startsAt) + ' · ' + time(e.startsAt)) + ' · ' + esc(e.groups.map(function (g) { return (GROUP[g] || g).replace(/ \(.*/, ''); }).join(', ')) + '</small></div>' +
        '<div class="sm-pick" data-ev="' + esc(e.id) + '">' + (fit.length ? fit.map(function (c) { return '<label class="chk"><input type="checkbox" value="' + esc(c.id) + '"' + (e.children.indexOf(c.id) >= 0 ? ' checked' : '') + '> ' + esc(c.firstName) + '</label>'; }).join('') : '<small class="muted">No session for your children’s groups</small>') + '</div></div>';
    }).join('') : '<p class="muted">No programs with a children’s session in the next 3 months yet.</p>') : '<p class="muted">Once a child is approved for ' + me.year + ', programs with a children’s session appear here.</p>');
    h += '<p class="small muted sm-foot">Questions? The SMiLE Coordinator: <a href="mailto:MinneapolisCenter@sos.org">MinneapolisCenter@sos.org</a> · SMiLE is free; no fees are ever asked.</p>';
    box.innerHTML = h;
    $('smEm').onclick = function () { var b = sheet('<h2 class="sheet-title">Emergency contact</h2><p class="small muted">Someone other than the parents we can call in an emergency.</p>' + famForm(f, false) + '<div class="actions"><button class="btn btn-ghost" type="button" data-close>Cancel</button><button class="btn btn-primary" type="button" id="fmSave">Save</button></div>'); bindFam(false, b); };
    $('smGuard').onclick = guardianSheet;
    $('smAdd').onclick = function () { childSheet(null); };
    box.querySelectorAll('[data-edit]').forEach(function (b) { b.onclick = function () { childSheet(kids.filter(function (c) { return c.id === b.dataset.edit; })[0]); }; });
    box.querySelectorAll('[data-unw]').forEach(function (b) { b.onclick = function () { call('DELETE', '/api/smile/children/' + encodeURIComponent(b.dataset.unw) + '/withdraw', undefined, 'Request cancelled.'); }; });
    box.querySelectorAll('[data-rmg]').forEach(function (b) { b.onclick = function () { if (window.confirm('Remove ' + b.dataset.rmg + ' from your family?')) call('DELETE', '/api/smile/guardians/' + encodeURIComponent(b.dataset.rmg), undefined, 'Removed.'); }; });
    if ($('smReg')) $('smReg').onclick = function () {
      var ids = [].map.call(box.querySelectorAll('#smRegPick input:checked'), function (x) { return x.value; });
      if (!ids.length) { toast('Choose a child.'); return; }
      call('POST', '/api/smile/register', { childIds: ids }, 'Thank you! The SMiLE Coordinator will review your registration. 🙏');
    };
    box.querySelectorAll('[data-ev]').forEach(function (p) {
      p.onchange = function () { call('PUT', '/api/smile/events/' + encodeURIComponent(p.dataset.ev) + '/children', { childIds: [].map.call(p.querySelectorAll('input:checked'), function (x) { return x.value; }) }, 'Saved.'); };
    });
  }
  function famForm(f, first) {
    var e = f ? f.emergency : { name: '', relation: '', phone: '' };
    return (first ? '<label class="field" for="fmRel">You are the child’s…</label><input class="input" id="fmRel" placeholder="e.g. Mother, Father, Grandparent" maxlength="40">' : '') +
      '<label class="field" for="fmEN">Emergency contact name</label><input class="input" id="fmEN" maxlength="80" value="' + esc(e.name) + '">' +
      '<div class="sm-2"><div><label class="field" for="fmER">Relationship</label><input class="input" id="fmER" maxlength="40" value="' + esc(e.relation) + '" placeholder="e.g. Aunt, Neighbor"></div>' +
      '<div><label class="field" for="fmEP">Phone</label><input class="input" id="fmEP" type="tel" maxlength="30" value="' + esc(e.phone) + '"></div></div>' +
      (first ? '<div class="sm-row"><button class="btn btn-primary" type="button" id="fmSave">Set up my family</button></div>' : '');
  }
  function bindFam(first) {
    $('fmSave').onclick = function () {
      var em = { name: $('fmEN').value, relation: $('fmER').value, phone: $('fmEP').value };
      (first ? S.api('POST', '/api/smile/family', { relation: $('fmRel').value, emergency: em }) : S.api('PATCH', '/api/smile/family', { emergency: em }))
        .then(function () { closeSheet(); toast('Saved.'); return load().then(route); }).catch(function (x) { toast(x.message); });
    };
  }
  function guardianSheet() {
    var b = sheet('<h2 class="sheet-title">Add a parent or guardian</h2><p class="small muted">They can sign your children up and bring them. They join when they sign in to sosmn.org with this email.</p>' +
      '<label class="field" for="gdN">Name</label><input class="input" id="gdN" maxlength="80"><label class="field" for="gdE">Email</label><input class="input" id="gdE" type="email" maxlength="120">' +
      '<label class="field" for="gdR">Relationship</label><input class="input" id="gdR" maxlength="40" placeholder="e.g. Father, Grandmother">' +
      '<label class="chk"><input type="checkbox" id="gdP"> A parent (otherwise a designated guardian)</label>' +
      '<div class="actions"><button class="btn btn-ghost" type="button" data-close>Cancel</button><button class="btn btn-primary" type="button" id="gdOk">Add</button></div>');
    b.querySelector('#gdOk').onclick = function () {
      S.api('POST', '/api/smile/guardians', { name: $('gdN').value, email: $('gdE').value, relation: $('gdR').value, role: $('gdP').checked ? 'parent' : 'guardian' })
        .then(function () { closeSheet(); toast('Added. Let them know to sign in at sosmn.org/smile with that email.'); return load().then(route); }).catch(function (x) { toast(x.message); });
    };
  }
  function childSheet(c) {
    var b = sheet('<h2 class="sheet-title">' + (c ? esc(c.firstName) : 'Add a child') + '</h2>' +
      '<div class="sm-2"><div><label class="field" for="chF">First name</label><input class="input" id="chF" maxlength="60" value="' + esc(c ? c.firstName : '') + '"></div>' +
      '<div><label class="field" for="chL">Last name</label><input class="input" id="chL" maxlength="60" value="' + esc(c ? c.lastName : '') + '"></div></div>' +
      '<label class="field" for="chB">Birth month and year</label><input class="input" id="chB" type="month" value="' + esc(c ? c.birthYm : '') + '">' +
      '<label class="field" for="chA">Food allergies</label><input class="input" id="chA" maxlength="500" value="' + esc(c ? c.allergies : '') + '" placeholder="None, or e.g. peanuts">' +
      '<label class="field" for="chC">Health or care needs</label><textarea class="input" id="chC" rows="2" maxlength="1000" placeholder="Anything the teachers should know to care for your child">' + esc(c ? c.careNeeds : '') + '</textarea>' +
      '<label class="field" for="chT">Notes for the teachers (optional)</label><textarea class="input" id="chT" rows="2" maxlength="1000">' + esc(c ? c.teacherNotes : '') + '</textarea>' +
      '<label class="chk"><input type="checkbox" id="chI"' + (c && c.initiated ? ' checked' : '') + '> Initiated</label>' +
      '<label class="chk"><input type="checkbox" id="chP"' + (c && c.photoOk ? ' checked' : '') + '> OK to feature in center photos (never with their name)</label>' +
      '<p class="small muted">Health and care details are seen only by the SMiLE Coordinator and your child’s teachers.</p>' +
      '<div class="actions">' + (c ? '<button class="btn btn-ghost" type="button" id="chW">Withdraw…</button>' : '') + '<button class="btn btn-ghost" type="button" data-close>Cancel</button><button class="btn btn-primary" type="button" id="chOk">Save</button></div>');
    b.querySelector('#chOk').onclick = function () {
      var body = { firstName: $('chF').value, lastName: $('chL').value, birthYm: $('chB').value, allergies: $('chA').value, careNeeds: $('chC').value, teacherNotes: $('chT').value, initiated: $('chI').checked, photoOk: $('chP').checked };
      S.api(c ? 'PATCH' : 'POST', '/api/smile/children' + (c ? '/' + encodeURIComponent(c.id) : ''), body).then(function () { closeSheet(); toast('Saved.'); return load().then(route); }).catch(function (x) { toast(x.message); });
    };
    if (b.querySelector('#chW')) b.querySelector('#chW').onclick = function () {
      var r = window.prompt('Withdraw ' + c.firstName + ' from SMiLE? The SMiLE Coordinator will contact you, and ' + c.firstName + '’s details are deleted 14 days after the Coordinator approves.\n\nReason (optional, e.g. moving):', '');
      if (r === null) return;
      S.api('POST', '/api/smile/children/' + encodeURIComponent(c.id) + '/withdraw', { reason: r }).then(function () { closeSheet(); toast('Request sent to the SMiLE Coordinator.'); return load().then(route); }).catch(function (x) { toast(x.message); });
    };
  }

  /* ---------- Guidelines ---------- */
  function drawGuidelines() {
    var g = me.guidelines;
    if (!g) { box.innerHTML = head('<div class="card"><p>The guidelines are being reviewed.</p><p><a href="#">← Back</a></p></div>'); return; }
    box.innerHTML = head('<p><a href="#">← My family</a></p><article class="card sm-doc"><h2>' + esc(g.title) + '</h2>' + para(g.body) +
      (me.guidelinesOk ? '<p class="tag ok">✓ You agreed for ' + me.year + '</p>' : (me.family ? '<label class="check priv-agree"><input type="checkbox" id="gAgree"> <span>I have read these guidelines and agree to them for ' + me.year + ', for my family.</span></label>' +
        '<div class="sm-row"><button class="btn btn-primary" type="button" id="gOk" disabled>Agree</button></div>' : '<p class="muted">Set up your family first.</p>')) + '</article>');
    if ($('gAgree')) { $('gAgree').onchange = function () { $('gOk').disabled = !this.checked; }; $('gOk').onclick = function () { call('POST', '/api/smile/consents', { kind: 'guidelines', agree: true, version: g.version }, 'Thank you.').then(function () { location.hash = ''; }); }; }
  }
  /* ---------- Orientation and training ---------- */
  function drawTraining(id) {
    var x = me.modules.filter(function (m) { return m.id === id; })[0];
    if (!x) { fail({ message: 'Not found.' }); return; }
    box.innerHTML = head('<p><a href="#">← My family</a></p><article class="card sm-doc"><span class="kicker">' + (x.kind === 'orientation' ? 'Orientation · once' : 'Refresher · every year') + '</span><h2>' + esc(x.title) + '</h2>' + para(x.body) +
      (x.done ? '<p class="tag ok">✓ Done</p>' : me.family ? '<div class="sm-row"><button class="btn btn-primary" type="button" id="tDone">I’ve completed this</button></div>' : '<p class="muted">Set up your family first.</p>') + '</article>');
    if ($('tDone')) $('tDone').onclick = function () { call('POST', '/api/smile/consents', { kind: x.kind, ref: x.id }, 'Thank you!').then(function () { location.hash = ''; }); };
  }

  /* ---------- router ---------- */
  function route() {
    var p = (location.hash || '').slice(1).split('/');
    window.scrollTo(0, 0);
    if (!S.valid()) {
      box.innerHTML = head('<div class="card"><p>SMiLE: meditation and life skills for children and teens. Please sign in to register your children.</p><p><button class="btn btn-primary" type="button" id="smSign">Sign in</button></p></div>');
      $('smSign').onclick = function () { var b = $('signInBtn'); if (b) b.click(); };
      return;
    }
    if (!me) { box.innerHTML = '<div class="card skeleton"></div>'; load().then(route).catch(fail); return; }
    if (p[0] === 'guidelines') drawGuidelines();
    else if (p[0] === 'training' && p[1]) drawTraining(decodeURIComponent(p[1]));
    else drawHome();
  }
  window.addEventListener('hashchange', route);
  var t; S.onChange(function () { clearTimeout(t); me = null; t = setTimeout(route, 50); });
  route();
})();
