/* sosmn.org/smile — SMiLE for Families, the parents' portal (v0.32) and the Children Team's screen for the day (v0.33).
 * Not linked from the site yet. Spec: docs/SMILE-FAMILIES.md.
 * Pages (after #):  (none) My family · guidelines · training/<id> · team (Children Team: programs) · team/<eventId> (one program)
 * Senior teens (16–17) linked by a parent see their own check-in card on the first page.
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
  function head(sub) {
    return '<div class="sec-head page-head"><h1>SMiLE for Families</h1><span class="sm-row" style="margin:0">' + (me && me.isTeam ? '<a class="btn btn-soft btn-sm" href="#team">Children Team</a>' : '') +
      (me && me.isCoordinator ? '<a class="btn btn-ghost btn-sm" href="' + adminSite() + '/smile/" target="_blank" rel="noopener">Coordinator ↗</a>' : '') + '</span></div>' + (sub || '');
  }
  function attText(a) { return a && a.held ? 'Attended ' + a.present + ' of ' + a.held + (a.excused ? ' (' + a.excused + ' excused)' : '') : ''; }
  var NOTICE = { absent: 'Not coming', late: 'Arriving late', early: 'Leaving early' };
  var LEVELS = ['', 'Spark', 'Ember', 'Glow', 'Candle', 'Diya', 'Lamp', 'Lantern', 'Torch', 'Beacon', 'Star', 'Moon', 'Dawn', 'Sun'];
  // The Light Path for parents: the level and a progress bar toward the next one (v0.34)
  function lightBar(lp) {
    if (!lp) return '';
    var lab = lp.next ? esc(lp.name) + ' · on the way to ' + esc(lp.next) : esc(lp.name) + ' · the last level';
    return '<div class="sm-light" title="The Light Path"><span class="sm-light-lab">✦ ' + lab + '</span><span class="sm-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + lp.pct + '" aria-label="Progress toward the next level"><i style="width:' + Math.max(3, lp.pct) + '%"></i></span></div>';
  }
  function adminSite() { var h = location.hostname; if (h === 'localhost' || h === '127.0.0.1') return location.protocol + '//' + h + ':8001'; if (/^test\./.test(h)) return 'https://test-admin.' + h.slice(5); return 'https://admin.' + h.replace(/^www\./, ''); }

  /* ---------- My family (steps) ---------- */
  function drawHome() {
    var f = me.family, kids = me.children || [], active = kids.filter(function (c) { return c.status === 'active'; });
    var guideOk = me.guidelinesOk, trainOk = me.orientationOk && me.trainingOk;
    var approved = active.filter(function (c) { return c.registration && c.registration.status === 'approved'; });
    function step(n, done, title, body) { return '<section class="card sm-step' + (done ? ' done' : '') + '"><h2><span class="sm-n">' + (done ? '✓' : n) + '</span>' + title + '</h2>' + body + '</section>'; }
    var h = head('<p class="sm-intro">School for Meditation &amp; Life Skills Education: meditation, values and life skills for children and teens aged 5–17, offered free by seva volunteers. ' +
      '<b>A parent or a guardian you name stays at the center during the program.</b> Children under 5 stay with a parent.</p>');
    if ((me.teen || []).length) h += '<section class="card sm-teen" id="smTeen"><h2>Your check-in</h2><p class="small muted">Loading today’s programs…</p></section>';
    if (!f && (me.teen || []).length) { box.innerHTML = h; drawTeen(); return; }
    var open = me.registrationOpen;
    if (!open) h += '<div class="notice" id="smClosed"><b>Registration is closed for now.</b> We’ll share the news when it opens. ' + (f ? 'You can still see your family’s details, change them, or withdraw a child.' : 'There’s nothing you need to do yet.') + '</div>';
    if (!f && !open) { box.innerHTML = h; if ((me.teen || []).length) drawTeen(); return; }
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
      var teen = c.status === 'active' && c.group === 'senior_teens' ? '<br><small class="muted">Self check-in: ' + (c.teenEmail ? esc(c.teenEmail) + (c.teenLinked ? ' ✓' : ' (when they sign in)') : 'not set up') + '</small> <button class="linkbtn small" type="button" data-teen="' + esc(c.id) + '">' + (c.teenEmail ? 'Change' : 'Set up') + '</button>' : '';
      return '<div class="sm-child"><div><b>' + esc(c.firstName + ' ' + c.lastName) + '</b> <small class="muted">' + esc(c.age + ' · ' + (GROUP[c.group] || '')) + '</small><br>' + st +
        (attText(c.attendance) ? ' <small class="muted">' + attText(c.attendance) + '</small>' : '') + teen + lightBar(c.lightPath) +
        (r && r.note && r.status !== 'approved' ? '<small class="sm-note">' + esc(r.note) + '</small>' : '') + '</div>' +
        (c.status === 'active' ? '<button class="btn btn-ghost btn-sm" type="button" data-edit="' + esc(c.id) + '">Edit</button>' : c.status === 'withdraw_requested' ? '<button class="btn btn-ghost btn-sm" type="button" data-unw="' + esc(c.id) + '">Cancel request</button>' : '') + '</div>';
    }).join('') : '<p class="muted">No children added yet.</p>') + (open ? '<div class="sm-row"><button class="btn btn-soft btn-sm" type="button" id="smAdd">Add a child</button></div>' : ''));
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
      (!open ? '<p class="small">Registration is closed for now.</p>' : canReg.length ? (ready ? '<div class="sm-pick" id="smRegPick">' + canReg.map(function (c) { return '<label class="chk"><input type="checkbox" value="' + esc(c.id) + '" checked> ' + esc(c.firstName) + '</label>'; }).join('') + '</div>' +
        '<button class="btn btn-primary btn-sm" type="button" id="smReg">Register for ' + me.year + '</button>' : '<p class="notice small">First: ' + [!f.emergency.phone ? 'an emergency contact' : '', !guideOk ? 'the guidelines' : '', !trainOk ? 'orientation and training' : ''].filter(Boolean).join(', ') + '.</p>') :
        (active.length ? '<p class="small">All your children are registered for ' + me.year + '.</p>' : '<p class="small muted">Add a child first.</p>')));
    // 6. Programs
    h += step(6, false, 'Children’s programs', approved.length ? (me.events.length ? '<p class="small muted">Programs with a children’s session in the next 3 months. Tick who’s coming.</p>' + me.events.map(function (e) {
      var fit = approved.filter(function (c) { return e.groups.indexOf(c.group) >= 0; });
      var notes = fit.map(function (c) {
        var n = (e.notices || {})[c.id], a = (e.attendance || {})[c.id];
        return a ? esc(c.firstName) + ': ' + (a.out ? 'picked up ' + time(a.out) + (a.by ? ' by ' + esc(a.by) : '') : 'checked in ' + time(a.in)) : n ? esc(c.firstName) + ': ' + NOTICE[n.kind] + (n.note ? ' (' + esc(n.note) + ')' : '') : '';
      }).filter(Boolean);
      return '<div class="sm-ev"><div><b>' + esc(e.title) + '</b><small class="muted">' + esc(day(e.startsAt) + ' · ' + time(e.startsAt)) + ' · ' + esc(e.groups.map(function (g) { return (GROUP[g] || g).replace(/ \(.*/, ''); }).join(', ')) + '</small>' +
        (notes.length ? '<small class="sm-note">' + notes.join(' · ') + '</small>' : '') + '</div>' +
        '<div class="sm-pick" data-ev="' + esc(e.id) + '">' + (fit.length ? fit.map(function (c) { return '<label class="chk"><input type="checkbox" value="' + esc(c.id) + '"' + (e.children.indexOf(c.id) >= 0 ? ' checked' : '') + '> ' + esc(c.firstName) + '</label>'; }).join('') +
          '<button class="linkbtn small" type="button" data-tell="' + esc(e.id) + '">Late, leaving early or not coming?</button>' : '<small class="muted">No session for your children’s groups</small>') + '</div></div>';
    }).join('') : '<p class="muted">No programs with a children’s session in the next 3 months yet.</p>') : '<p class="muted">Once a child is approved for ' + me.year + ', programs with a children’s session appear here.</p>');
    h += '<p class="small muted sm-foot">Questions? The SMiLE Coordinator: <a href="mailto:MinneapolisCenter@sos.org">MinneapolisCenter@sos.org</a> · SMiLE is free; no fees are ever asked.</p>';
    box.innerHTML = h;
    $('smEm').onclick = function () { var b = sheet('<h2 class="sheet-title">Emergency contact</h2><p class="small muted">Someone other than the parents we can call in an emergency.</p>' + famForm(f, false) + '<div class="actions"><button class="btn btn-ghost" type="button" data-close>Cancel</button><button class="btn btn-primary" type="button" id="fmSave">Save</button></div>'); bindFam(false, b); };
    $('smGuard').onclick = guardianSheet;
    if ($('smAdd')) $('smAdd').onclick = function () { childSheet(null); };
    box.querySelectorAll('[data-edit]').forEach(function (b) { b.onclick = function () { childSheet(kids.filter(function (c) { return c.id === b.dataset.edit; })[0]); }; });
    box.querySelectorAll('[data-unw]').forEach(function (b) { b.onclick = function () { call('DELETE', '/api/smile/children/' + encodeURIComponent(b.dataset.unw) + '/withdraw', undefined, 'Request cancelled.'); }; });
    box.querySelectorAll('[data-rmg]').forEach(function (b) { b.onclick = function () { if (window.confirm('Remove ' + b.dataset.rmg + ' from your family?')) call('DELETE', '/api/smile/guardians/' + encodeURIComponent(b.dataset.rmg), undefined, 'Removed.'); }; });
    if ($('smReg')) $('smReg').onclick = function () {
      var ids = [].map.call(box.querySelectorAll('#smRegPick input:checked'), function (x) { return x.value; });
      if (!ids.length) { toast('Choose a child.'); return; }
      call('POST', '/api/smile/register', { childIds: ids }, 'Thank you! The SMiLE Coordinator will review your registration. 🙏');
    };
    box.querySelectorAll('[data-tell]').forEach(function (b) { b.onclick = function () { noticeSheet(me.events.filter(function (e) { return e.id === b.dataset.tell; })[0], approved); }; });
    box.querySelectorAll('[data-teen]').forEach(function (b) { b.onclick = function () { teenSheet(kids.filter(function (c) { return c.id === b.dataset.teen; })[0]); }; });
    if ((me.teen || []).length) drawTeen();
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
  // Tell the teachers: not coming (excused), arriving late, leaving early
  function noticeSheet(e, approved) {
    var fit = approved.filter(function (c) { return e.groups.indexOf(c.group) >= 0; });
    var b = sheet('<h2 class="sheet-title">' + esc(e.title) + '</h2><p class="small muted">' + esc(day(e.startsAt) + ' · ' + time(e.startsAt)) + '. The teachers see this on the day. “Not coming” isn’t counted as an absence.</p>' +
      '<label class="field" for="ntC">Child</label><select class="input" id="ntC">' + fit.map(function (c) { return '<option value="' + esc(c.id) + '">' + esc(c.firstName) + '</option>'; }).join('') + '</select>' +
      '<label class="field" for="ntK">What’s happening</label><select class="input" id="ntK"><option value="absent">Not coming</option><option value="late">Arriving late</option><option value="early">Leaving early</option><option value="">Clear (coming as usual)</option></select>' +
      '<label class="field" for="ntN">Note (optional)</label><input class="input" id="ntN" maxlength="300" placeholder="e.g. arriving about 10:30">' +
      '<div class="actions"><button class="btn btn-ghost" type="button" data-close>Cancel</button><button class="btn btn-primary" type="button" id="ntOk">Send</button></div>');
    function fill() { var n = (e.notices || {})[b.querySelector('#ntC').value]; b.querySelector('#ntK').value = n ? n.kind : 'absent'; b.querySelector('#ntN').value = n ? n.note || '' : ''; }
    b.querySelector('#ntC').onchange = fill; fill();
    b.querySelector('#ntOk').onclick = function () {
      S.api('POST', '/api/smile/events/' + encodeURIComponent(e.id) + '/notice', { childId: b.querySelector('#ntC').value, kind: b.querySelector('#ntK').value, note: b.querySelector('#ntN').value })
        .then(function () { closeSheet(); toast('Thank you. The teachers will know.'); return load().then(route); }).catch(function (x) { toast(x.message); });
    };
  }
  // A senior teen's own sign-in, for self check-in (16–17)
  function teenSheet(c) {
    var b = sheet('<h2 class="sheet-title">Self check-in for ' + esc(c.firstName) + '</h2><p class="small">Teens aged 16 and 17 can check themselves in and out with their own sign-in at sosmn.org/smile. ' +
      '<b>A parent, or an adult you name, still needs to be at the center</b> and checked in to the program first.</p>' +
      '<label class="field" for="tnE">' + esc(c.firstName) + '’s own email (the one they sign in with)</label><input class="input" id="tnE" type="email" maxlength="120" value="' + esc(c.teenEmail || '') + '">' +
      '<div class="actions">' + (c.teenEmail ? '<button class="btn btn-ghost" type="button" id="tnOff">Turn off</button>' : '') + '<button class="btn btn-ghost" type="button" data-close>Cancel</button><button class="btn btn-primary" type="button" id="tnOk">Save</button></div>');
    function done(m) { return function () { closeSheet(); toast(m); return load().then(route); }; }
    b.querySelector('#tnOk').onclick = function () { S.api('POST', '/api/smile/children/' + encodeURIComponent(c.id) + '/teen', { email: b.querySelector('#tnE').value }).then(done('Saved. ' + c.firstName + ' can sign in at sosmn.org/smile.')).catch(function (x) { toast(x.message); }); };
    if (b.querySelector('#tnOff')) b.querySelector('#tnOff').onclick = function () { S.api('DELETE', '/api/smile/children/' + encodeURIComponent(c.id) + '/teen').then(done('Self check-in turned off.')).catch(function (x) { toast(x.message); }); };
  }
  // A senior teen's check-in card (their own account)
  function drawTeen() {
    S.api('GET', '/api/smile/teen').then(function (j) {
      var el = $('smTeen'); if (!el) return;
      el.innerHTML = '<h2>Your check-in</h2>' + (j.programs.length ? j.programs.map(function (p) {
        var st = p.out ? '<span class="tag">Checked out ' + time(p.out) + '</span>' : p.in ? '<span class="tag ok">Checked in ' + time(p.in) + '</span>' : '';
        var btn = p.out ? '' : p.in ? '<button class="btn btn-ghost btn-sm" type="button" data-tio="' + esc(p.eventId) + '|' + esc(p.childId) + '|out">Check out</button>' :
          p.guardianOnSite ? '<button class="btn btn-primary btn-sm" type="button" data-tio="' + esc(p.eventId) + '|' + esc(p.childId) + '|in">Check in</button>' : '<small class="sm-note">Your parent or guardian needs to check in to the program first.</small>';
        return '<div class="sm-ev"><div><b>' + esc(p.title) + '</b><small class="muted">' + esc(p.firstName + ' · ' + time(p.startsAt) + '–' + time(p.endsAt)) + '</small> ' + st + '</div><div>' + btn + '</div></div>';
      }).join('') : '<p class="muted small">No children’s program for you right now. Check-in opens 2 hours before a program.</p>');
      el.querySelectorAll('[data-tio]').forEach(function (b) {
        b.onclick = function () { var x = b.dataset.tio.split('|'); S.api('POST', '/api/smile/teen/events/' + encodeURIComponent(x[0]) + '/' + x[2], { childId: x[1] }).then(function () { toast(x[2] === 'in' ? 'Checked in. Welcome!' : 'Checked out. See you next time!'); drawTeen(); }).catch(function (e) { toast(e.message); }); };
      });
    }).catch(function () {});
  }

  /* ---------- Children Team: on the day ---------- */
  function drawTeamList() {
    box.innerHTML = head('<p><a href="#">← My family</a></p><div class="card skeleton"></div>');
    S.api('GET', '/api/smile/team/events').then(function (j) {
      var now = Date.now();
      box.innerHTML = head('<p class="small"><a href="#">← My family</a></p><h2>Children Team</h2><p class="small muted">Programs with a children’s session today, and the past week for corrections. Your groups: ' +
        esc(j.groups.map(function (g) { return GROUP[g].replace(/ \(.*/, ''); }).join(', ')) + '.</p>' +
        (j.events.length ? j.events.map(function (e) {
          var live = e.startsAt - 2 * 3600000 <= now && now <= e.endsAt + 3 * 3600000;
          return '<a class="card sm-tev' + (live ? ' live' : '') + '" href="#team/' + encodeURIComponent(e.id) + '"><b>' + esc(e.title) + '</b><small class="muted">' + esc(day(e.startsAt) + ' · ' + time(e.startsAt) + '–' + time(e.endsAt)) + (live ? ' · now' : '') + '</small></a>';
        }).join('') : '<div class="card"><p class="muted">No children’s programs today.</p></div>'));
    }).catch(fail);
  }
  function drawTeam(id) {
    if (!box.querySelector('.sm-room')) box.innerHTML = head('<div class="card skeleton"></div>');
    S.api('GET', '/api/smile/team/events/' + encodeURIComponent(id)).then(function (j) {
      var e = j.event, kids = j.children, inRoom = kids.filter(function (c) { return c.in && !c.out; });
      function card(c) {
        var g = c.guardians.filter(function (x) { return x.onSite; });
        var flags = (c.hasNeeds ? '<span class="tag warn">Allergy or care note</span> ' : '') + (c.unapproved || (!c.approved && !c.in) ? '<span class="tag cx">Not approved for this year</span> ' : '') + (!c.photoOk ? '<span class="tag">No photos</span> ' : '') +
          (c.notice ? '<span class="tag">' + NOTICE[c.notice] + (c.noticeNote ? ': ' + esc(c.noticeNote) : '') + '</span> ' : '');
        var state = c.out ? 'Picked up ' + time(c.out) + (c.pickedUp ? ' by ' + esc(c.pickedUp) : '') : c.in ? 'In since ' + time(c.in) + (c.self ? ' (self)' : '') : c.signedUp ? 'Signed up' : '';
        var guard = g.length ? '<small class="muted">On site: ' + g.map(function (x) { return esc(x.name); }).join(', ') + '</small>' : '<small class="sm-warn">No guardian checked in yet</small>';
        var btns = c.out ? '<button class="linkbtn small" type="button" data-undo="' + esc(c.id) + '|out">Undo check-out</button>' :
          c.in ? '<button class="btn btn-ghost btn-sm" type="button" data-out="' + esc(c.id) + '">Check out</button><button class="linkbtn small" type="button" data-undo="' + esc(c.id) + '|in">Undo</button>' :
          c.notice === 'absent' ? '<button class="btn btn-ghost btn-sm" type="button" data-in="' + esc(c.id) + '">Came anyway</button>' : '<button class="btn btn-primary btn-sm" type="button" data-in="' + esc(c.id) + '">Check in</button>';
        return '<div class="sm-kid' + (c.in && !c.out ? ' here' : '') + (c.out ? ' gone' : '') + '"><div><b>' + esc(c.name) + '</b> <small class="muted">' + esc(c.age + ' · ' + GROUP[c.group].replace(/ \(.*/, '')) + '</small>' +
          ' <button class="linkbtn small" type="button" data-info="' + esc(c.id) + '">Details</button>' +
          (c.level ? ' <button class="linkbtn small" type="button" data-path="' + esc(c.id) + '">✦ ' + LEVELS[c.level] + '</button>' : '') + '<br>' + flags + (state ? '<small>' + state + '</small><br>' : '') + guard + '</div><div class="sm-kbtn">' + btns + '</div></div>';
      }
      var byGroup = e.groups.map(function (gk) {
        var list = kids.filter(function (c) { return c.group === gk; });
        return '<section class="card"><h2>' + esc(GROUP[gk]) + ' <small class="muted">' + list.filter(function (c) { return c.in && !c.out; }).length + ' in the room</small></h2>' + (list.length ? list.map(card).join('') : '<p class="muted small">No one signed up yet.</p>') + '</section>';
      }).join('');
      var other = kids.filter(function (c) { return e.groups.indexOf(c.group) < 0; });
      box.innerHTML = head('<p class="small"><a href="#team">← Programs</a></p><div class="sm-room"><h2>' + esc(e.title) + '</h2><p class="small muted">' + esc(day(e.startsAt) + ' · ' + time(e.startsAt) + '–' + time(e.endsAt)) +
        ' · ' + inRoom.length + ' in the room · ' + kids.filter(function (c) { return c.out; }).length + ' picked up</p>' +
        (e.ended && inRoom.length ? '<p class="notice sm-alert">The program has ended and ' + inRoom.length + (inRoom.length === 1 ? ' child is' : ' children are') + ' still checked in: ' + inRoom.map(function (c) { return esc(c.firstName); }).join(', ') + '.</p>' : '') +
        '<div class="sm-row"><input class="input" id="tmQ" placeholder="Child not on the list? Name" style="flex:1;min-width:180px"><button class="btn btn-ghost btn-sm" type="button" id="tmFind">Find</button></div><div id="tmRes"></div>' +
        byGroup + (other.length ? '<section class="card"><h2>Other</h2>' + other.map(card).join('') + '</section>' : '') + '</div>');
      function act(path, body, msg) { return S.api('POST', '/api/smile/team/events/' + encodeURIComponent(e.id) + '/' + path, body).then(function (r) { toast(msg + (r && r.unapproved ? ' Flagged for the SMiLE Coordinator: not approved for this year.' : '') + (r && r.guardianOnSite === false ? ' No guardian is checked in yet.' : '')); drawTeam(id); }).catch(function (x) { toast(x.message); }); }
      function kid(cid) { return kids.filter(function (c) { return c.id === cid; })[0]; }
      function checkIn(c) {
        if (c.guardians.some(function (g) { return g.onSite; })) return act('checkin', { childId: c.id }, c.firstName + ' is checked in.');
        var ok = c.guardians.filter(function (g) { return g.userId; });
        var b = sheet('<h2 class="sheet-title">Check in ' + esc(c.firstName) + '</h2><p class="small">A parent or guardian must stay at the center. No one from ' + esc(c.firstName) + '’s family is checked in to the program yet.</p>' +
          (ok.length ? '<label class="field" for="ciG">Check in a guardian at the same time</label><select class="input" id="ciG"><option value="">Not now</option>' + ok.map(function (g) { return '<option value="' + esc(g.email) + '">' + esc(g.name + (g.relation ? ' (' + g.relation + ')' : '')) + '</option>'; }).join('') + '</select>' : '') +
          '<div class="actions"><button class="btn btn-ghost" type="button" data-close>Cancel</button><button class="btn btn-primary" type="button" id="ciOk">Check in</button></div>');
        b.querySelector('#ciOk').onclick = function () { var gs = b.querySelector('#ciG'); closeSheet(); act('checkin', { childId: c.id, guardianEmail: gs && gs.value ? gs.value : undefined }, c.firstName + ' is checked in.'); };
      }
      function checkOut(c) {
        var b = sheet('<h2 class="sheet-title">Who is picking up ' + esc(c.firstName) + '?</h2><p class="small muted">Only a parent or guardian of the family. If someone else comes, please call a parent and the SMiLE Coordinator.</p><div class="sm-pickup">' +
          c.guardians.map(function (g) { return '<button class="btn btn-ghost" type="button" data-g="' + esc(g.email) + '">' + esc(g.name) + ' <small class="muted">' + esc(g.relation || (g.role === 'parent' ? 'Parent' : 'Guardian')) + (g.onSite ? ' · on site' : '') + '</small></button>'; }).join('') +
          (c.group === 'senior_teens' ? '<button class="btn btn-ghost" type="button" data-g="self">' + esc(c.firstName) + ' leaves on their own <small class="muted">16–17</small></button>' : '') +
          '</div><div class="actions"><button class="btn btn-ghost" type="button" data-close>Cancel</button></div>');
        b.querySelectorAll('[data-g]').forEach(function (x) { x.onclick = function () { closeSheet(); act('checkout', x.dataset.g === 'self' ? { childId: c.id, self: true } : { childId: c.id, guardianEmail: x.dataset.g }, c.firstName + ' is checked out.'); }; });
      }
      box.querySelectorAll('[data-in]').forEach(function (b) { b.onclick = function () { checkIn(kid(b.dataset.in)); }; });
      box.querySelectorAll('[data-out]').forEach(function (b) { b.onclick = function () { checkOut(kid(b.dataset.out)); }; });
      box.querySelectorAll('[data-undo]').forEach(function (b) { b.onclick = function () { var x = b.dataset.undo.split('|'); act('undo', { childId: x[0], what: x[1] }, 'Undone.'); }; });
      box.querySelectorAll('[data-info]').forEach(function (b) { b.onclick = function () { childInfo(b.dataset.info); }; });
      box.querySelectorAll('[data-path]').forEach(function (b) { b.onclick = function () { pathSheet(b.dataset.path); }; });
      function find() {
        var q = $('tmQ').value.trim(); if (q.length < 2) return;
        S.api('GET', '/api/smile/team/search?q=' + encodeURIComponent(q)).then(function (r) {
          $('tmRes').innerHTML = r.children.length ? r.children.map(function (c) {
            return '<div class="sm-kid"><div><b>' + esc(c.name) + '</b> <small class="muted">' + esc(c.age + ' · ' + GROUP[c.group].replace(/ \(.*/, '')) + '</small>' + (c.approved ? '' : ' <span class="tag cx">Not approved for this year</span>') + '</div><div><button class="btn btn-soft btn-sm" type="button" data-add="' + esc(c.id) + '">Check in</button></div></div>';
          }).join('') : '<p class="small muted">No registered child found. New families register at sosmn.org/smile; please tell the SMiLE Coordinator.</p>';
          $('tmRes').querySelectorAll('[data-add]').forEach(function (b) { b.onclick = function () { act('checkin', { childId: b.dataset.add }, 'Checked in.'); }; });
        }).catch(function (x) { toast(x.message); });
      }
      $('tmFind').onclick = find; $('tmQ').onkeydown = function (ev) { if (ev.key === 'Enter') find(); };
    }).catch(fail);
  }
  // A child's details for the teachers (each view is recorded)
  // The Light Path for one child: tick the milestones they've shown at their level (any Children Team member)
  function pathSheet(cid) {
    S.api('GET', '/api/smile/team/children/' + encodeURIComponent(cid) + '/path').then(function (j) {
      var p = j.path;
      if (!p) { toast('The SMiLE Coordinator hasn’t set ' + j.child.name + '’s level yet.'); return; }
      var b = sheet('<h2 class="sheet-title">' + esc(j.child.name) + '</h2><p class="small muted">✦ ' + esc(p.name) + (p.next ? ' · on the way to ' + esc(p.next) : '') + ' · <span id="pmCount">' + p.done + ' of ' + p.total + '</span> milestones</p>' +
        (j.milestones.length ? j.pillars.map(function (pl) {
          var list = j.milestones.filter(function (x) { return x.pillar === pl.key; }); if (!list.length) return '';
          return '<h3 class="sm-pillar">' + esc(pl.name) + '</h3>' + list.map(function (x) {
            return '<label class="chk sm-ms"><input type="checkbox" data-ms="' + esc(x.id) + '"' + (x.done ? ' checked' : '') + '> <span>' + esc(x.text) + (x.done && x.by ? ' <small class="muted">· ' + esc(x.by) + '</small>' : '') + '</span></label>';
          }).join('');
        }).join('') : '<p class="muted">No milestones written for ' + esc(p.name) + ' yet. The SMiLE Coordinator adds them.</p>') +
        '<p class="small muted">Tick what ' + esc(j.child.name.split(' ')[0]) + ' has shown. The SMiLE Coordinator confirms moving up, after a short talk with the child.</p><div class="actions"><button class="btn btn-primary" type="button" data-close>Done</button></div>');
      b.querySelectorAll('[data-ms]').forEach(function (x) {
        x.onchange = function () {
          S.api('PUT', '/api/smile/team/children/' + encodeURIComponent(cid) + '/milestones/' + encodeURIComponent(x.dataset.ms), { done: x.checked })
            .then(function (r) { if (r.path && $('pmCount')) $('pmCount').textContent = r.path.done + ' of ' + r.path.total; }).catch(function (e) { x.checked = !x.checked; toast(e.message); });
        };
      });
    }).catch(function (x) { toast(x.message); });
  }
  function childInfo(cid) {
    S.api('GET', '/api/smile/team/children/' + encodeURIComponent(cid)).then(function (j) {
      var c = j.child, em = j.emergency;
      sheet('<h2 class="sheet-title">' + esc(c.name) + '</h2><p class="small muted">' + esc(String(c.age)) + ' years' + (c.photoOk ? '' : ' · <b>no photos</b>') + '</p>' +
        '<dl class="sm-dl"><dt>Allergies</dt><dd>' + (c.allergies ? '<b>' + esc(c.allergies) + '</b>' : 'None') + '</dd><dt>Care needs</dt><dd>' + (esc(c.careNeeds) || 'None') + '</dd>' +
        (c.teacherNotes ? '<dt>Notes from the parents</dt><dd>' + esc(c.teacherNotes) + '</dd>' : '') +
        '<dt>Parents and guardians</dt><dd>' + j.guardians.map(function (g) { return esc(g.name) + ' <small class="muted">' + esc(g.relation || g.role) + '</small>' + (g.phone ? ' · <a href="tel:' + esc(g.phone) + '">' + esc(g.phone) + '</a>' : ''); }).join('<br>') + '</dd>' +
        '<dt>Emergency contact</dt><dd>' + (em.phone ? esc(em.name) + ' (' + esc(em.relation) + ') · <a href="tel:' + esc(em.phone) + '">' + esc(em.phone) + '</a>' : '—') + '</dd></dl>' +
        '<p class="small muted">Private to the SMiLE team. Please don’t share or write these details down.</p><div class="actions"><button class="btn btn-primary" type="button" data-close>Close</button></div>');
    }).catch(function (x) { toast(x.message); });
  }

  function childSheet(c) {
    var b = sheet('<h2 class="sheet-title">' + (c ? esc(c.firstName) : 'Add a child') + '</h2>' +
      '<div class="sm-2"><div><label class="field" for="chF">First name</label><input class="input" id="chF" maxlength="60" value="' + esc(c ? c.firstName : '') + '"></div>' +
      '<div><label class="field" for="chL">Last name</label><input class="input" id="chL" maxlength="60" value="' + esc(c ? c.lastName : '') + '"></div></div>' +
      '<label class="field" for="chB">Birth month and year</label><input class="input" id="chB" type="month" value="' + esc(c ? c.birthYm : '') + '">' +
      (me.registrationOpen ? '<label class="field" for="chA">Food allergies</label><input class="input" id="chA" maxlength="500" value="' + esc(c ? c.allergies : '') + '" placeholder="None, or e.g. peanuts">' +
      '<label class="field" for="chC">Health or care needs</label><textarea class="input" id="chC" rows="2" maxlength="1000" placeholder="Anything the teachers should know to care for your child">' + esc(c ? c.careNeeds : '') + '</textarea>' +
      '<label class="field" for="chT">Notes for the teachers (optional)</label><textarea class="input" id="chT" rows="2" maxlength="1000">' + esc(c ? c.teacherNotes : '') + '</textarea>'
        // v0.51: while registration is closed no health details are taken; what was given before can be removed
        : c && (c.allergies || c.careNeeds || c.teacherNotes) ? '<p class="small"><b>Health and care details you gave earlier:</b> ' + esc([c.allergies, c.careNeeds, c.teacherNotes].filter(Boolean).join(' · ')) + '</p><label class="chk"><input type="checkbox" id="chX"> Delete these health and care details</label>'
        : '<p class="small muted">We don’t take health or care details while registration is closed.</p>') +
      '<label class="chk"><input type="checkbox" id="chI"' + (c && c.initiated ? ' checked' : '') + '> Initiated</label>' +
      '<label class="chk"><input type="checkbox" id="chP"' + (c && c.photoOk ? ' checked' : '') + '> OK to feature in center photos (never with their name)</label>' +
      '<p class="small muted">Health and care details are seen only by the SMiLE Coordinator and your child’s teachers.</p>' +
      '<div class="actions">' + (c ? '<button class="btn btn-ghost" type="button" id="chW">Withdraw…</button>' : '') + '<button class="btn btn-ghost" type="button" data-close>Cancel</button><button class="btn btn-primary" type="button" id="chOk">Save</button></div>');
    b.querySelector('#chOk').onclick = function () {
      var body = { firstName: $('chF').value, lastName: $('chL').value, birthYm: $('chB').value, initiated: $('chI').checked, photoOk: $('chP').checked };
      if ($('chA')) { body.allergies = $('chA').value; body.careNeeds = $('chC').value; body.teacherNotes = $('chT').value; }
      else if ($('chX') && $('chX').checked) { body.allergies = ''; body.careNeeds = ''; body.teacherNotes = ''; }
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
      box.innerHTML = head('<div class="card"><p class="why-sign">SMiLE is the center\u2019s program for children and teens, ages 5 to 17: meditation, kindness and life skills, in small groups by age during center programs. Sign in to register your children and see their classes.</p><p class="small muted">Sign in with Google or Microsoft, using the email address the center sends you messages at.</p><p><button class="btn btn-primary" type="button" id="smSign">Sign in</button></p></div>');
      $('smSign').onclick = function () { var b = $('signInBtn'); if (b) b.click(); };
      return;
    }
    if (!me) { box.innerHTML = '<div class="card skeleton"></div>'; load().then(route).catch(fail); return; }
    if (p[0] === 'team' && me.isTeam) { if (p[1]) drawTeam(decodeURIComponent(p[1])); else drawTeamList(); }
    else if (p[0] === 'guidelines') drawGuidelines();
    else if (p[0] === 'training' && p[1]) drawTraining(decodeURIComponent(p[1]));
    else drawHome();
  }
  window.addEventListener('hashchange', route);
  var t; S.onChange(function () { clearTimeout(t); me = null; t = setTimeout(route, 50); });
  route();
})();
