/* SMiLE for Families: phase 1 (v0.32) registration, phase 2 (v0.33) on the day, phase 3 (v0.34) The Light Path. School for Meditation & Life Skills Education — working name. Spec: docs/SMILE-FAMILIES.md.
 *
 * Who can do what
 *   Parent / guardian ...... sosmn.org/smile (not linked from the site yet): their family, children, other guardians, emergency contact,
 *                            guidelines ("I agree", each calendar year), orientation (once) and annual training, the yearly registration,
 *                            children's sign-ups for events with a children's program, asking to withdraw a child
 *   SMiLE Coordinator ...... (lead) admin.sosmn.org/smile, full control: approves each child once a program year, sees health and care details
 *                            (each view is recorded), approves withdrawals, writes and publishes the guidelines and training, marks events with a
 *                            children's program, appoints SMiLE Assistants
 *   SMiLE Assistant ........ (junior admin) reviews registrations (approve / ask for information), programs, children's details; not: declining,
 *                            withdrawals, publishing guidelines or training, appointing
 *   Children Team member ... (teacher or helper, v0.33) the on-the-day screen at sosmn.org/smile#team for their groups: check children in and out,
 *                            see allergies and care notes (each view recorded). Coordinators and Assistants can do the same for every group.
 *   Senior teen (16–17) .... with their own account, linked by a parent: checks themself in and out once a guardian is on site
 *   Owner / admins ......... everything, and appoint SMiLE Coordinators
 * Rules
 *   - children are 5–17; groups Juniors 5–8, Seniors 9–12, Teens 13–15, Senior Teens 16–17 (a coordinator can change a child's group)
 *   - a parent or designated guardian stays on site, for every age (the guidelines say so; the server doesn't check presence)
 *   - the program year is the calendar year; from November 1 families register (and agree, train) for the coming year
 *   - before the yearly registration: the published guidelines agreed for that year, orientation done once, that year's training done
 *   - once a child is approved for the year, event sign-ups are automatic
 *   - withdrawal: the parent asks, a coordinator approves, the child's record is deleted 14 days later
 *   - no registration or event for 12 months: the child is archived and health and care details are cleared
 *   - on the day (v0.33): a child is checked out only to a named guardian of the family (or a senior teen to themself);
 *     the team is warned when no guardian of the family is checked in to the program; children not approved for the year can be checked in, flagged
 *   - attendance: sessions held for the child's group since they were approved for the year; absences told in advance aren't counted (2023 Code: 70%)
 *   - The Light Path (v0.34): 13 levels (Spark to Sun), milestones by pillar written by the SMiLE Coordinator; any Children Team member ticks
 *     milestones for their groups; the coordinator sets each child's starting level and confirms each move up (after a mentor conversation),
 *     usually all together at the Diwali ceremony; older starters in levels 1–8 may move after 4 months; no one moves backward;
 *     parents see only the level and a progress bar
 *   - no fees, ever
 */
const DAY = 86400000;
const GRACE_DAYS = 14, ARCHIVE_DAYS = 365;
const ADMIN = ['owner', 'admin'];
export const GROUPS = [
  { key: 'juniors', name: 'Juniors', from: 5, to: 8 }, { key: 'seniors', name: 'Seniors', from: 9, to: 12 },
  { key: 'teens', name: 'Teens', from: 13, to: 15 }, { key: 'senior_teens', name: 'Senior Teens', from: 16, to: 17 }];
const GROUP_KEYS = GROUPS.map((g) => g.key);

const txt = (v, max) => String(v == null ? '' : v).replace(/\r\n/g, '\n').trim().slice(0, max);
const yearOf = (t) => Number(new Date(t).toLocaleString('en-US', { timeZone: 'America/Chicago', year: 'numeric' }));
// The program year families register for: the calendar year, or the coming one from November 1 (registration opens early)
export function programYear(t) {
  const y = yearOf(t), mo = Number(new Date(t).toLocaleString('en-US', { timeZone: 'America/Chicago', month: 'numeric' }));
  return mo >= 11 ? y + 1 : y;
}

// The Light Path: four pillars; pacing (a level takes about a year; older starters in levels 1–8 may move after 4 months)
export const PILLARS = [{ key: 'spirit', name: 'Spirit' }, { key: 'self', name: 'Self' }, { key: 'values', name: 'Values' }, { key: 'seva', name: 'Seva' }];
const PILLAR_KEYS = PILLARS.map((p) => p.key);
export const TOP_LEVEL = 13;
export const idealAge = (n) => n + 4;
// Where a child stands at their level: progress (milestones ticked), months at the level, and whether they look ready to move up
export function pathPace({ level, levelSince, age, done, total, t }) {
  if (!level) return null;
  const months = levelSince ? Math.floor((t - levelSince) / (30.44 * DAY)) : 0;
  const pct = total ? Math.round(100 * done / total) : null;
  if (level >= TOP_LEVEL) return { months, pct, top: true, ready: false, approaching: false, older: false, minMonths: null, canMoveNow: false };
  const older = age != null && age > idealAge(level);
  const minMonths = level <= 8 && older ? 4 : 10;          // about a year: Diwali to Diwali
  const timeOk = months >= minMonths, ready = timeOk && pct != null && pct >= 75;
  return { months, pct, top: false, older, minMonths, ready, approaching: !ready && ((pct != null && pct >= 50) || months >= minMonths - 2),
    canMoveNow: level <= 8 && older && months >= 4 };
}

// Age in whole years on a date (birth month known, day not: counts from the 1st of the month)
export function ageAt(birthYm, t) {
  const m = /^(\d{4})-(\d{2})$/.exec(birthYm || ''); if (!m) return null;
  const d = new Date(t), y = Number(d.toLocaleString('en-US', { timeZone: 'America/Chicago', year: 'numeric' })), mo = Number(d.toLocaleString('en-US', { timeZone: 'America/Chicago', month: 'numeric' }));
  return y - Number(m[1]) - (mo < Number(m[2]) ? 1 : 0);
}
export function groupFor(birthYm, t, override) {
  if (override && GROUP_KEYS.includes(override)) return override;
  const a = ageAt(birthYm, t); if (a == null) return null;
  const g = GROUPS.find((x) => a >= x.from && a <= x.to); return g ? g.key : a < 5 ? 'under5' : 'adult';
}
// What still stands between this family and the yearly registration ([] = ready)
export function readiness({ guidelinesOk, orientationOk, trainingOk, hasPublishedGuidelines }) {
  const l = [];
  if (!hasPublishedGuidelines) l.push('The guidelines aren’t published yet');
  else if (!guidelinesOk) l.push('Read and agree to the guidelines for this year');
  if (!orientationOk) l.push('Complete the parents’ orientation');
  if (!trainingOk) l.push('Complete this year’s refresher training');
  return l;
}

export async function smileRoutes(request, env, path, url, J, h) {
  if (!path.startsWith('/api/smile')) return null;
  const db = env.DB, method = request.method, bad = h.bad, t = h.now(), year = programYear(t);
  let m;
  await tidy(db, t);
  const s = await h.requireUser(request, env);
  const email = String(s.email || '').toLowerCase();
  s.role = await h.roleOf(env, s.email);
  const isAdmin = ADMIN.includes(s.role);
  const coordRow = await db.prepare('SELECT role FROM smile_coordinators WHERE email = ?1').bind(email).first();
  const isLead = isAdmin || !!(coordRow && coordRow.role === 'lead'), isCoord = isLead || !!coordRow;
  const mustLead = () => { if (!isLead) throw new h.HttpError(403, 'Only a SMiLE Coordinator can do that (SMiLE Assistants can’t)'); };
  const log = (action, target, detail) => h.logAdmin(env, s, action, target, detail);
  const mustCoord = () => { if (!isCoord) throw new h.HttpError(403, 'SMiLE Coordinators only'); };

  const teamRow = await db.prepare('SELECT groups FROM smile_team WHERE email = ?1').bind(email).first();
  const isTeam = isCoord || !!teamRow;
  const myGroups = isCoord ? GROUP_KEYS : String((teamRow && teamRow.groups) || '').split(',').filter((g) => GROUP_KEYS.includes(g));
  const mustTeam = () => { if (!isTeam) throw new h.HttpError(403, 'Children Team only'); };
  // A senior teen's own account, linked by a parent: joins when they sign in with that email
  await db.prepare("UPDATE smile_children SET teen_user_id = ?1 WHERE lower(teen_email) = ?2 AND (teen_user_id IS NULL OR teen_user_id != ?1)").bind(s.uid, email).run();
  // Accept guardian invitations for this email (they join when they first open SMiLE signed in)
  await db.prepare("UPDATE smile_guardians SET user_id = ?1, status = 'active' WHERE email = ?2 AND (user_id IS NULL OR status = 'invited')").bind(s.uid, email).run();

  /* ---------- helpers ---------- */
  const myFamily = async () => db.prepare("SELECT f.* FROM smile_families f JOIN smile_guardians g ON g.family_id = f.id WHERE g.user_id = ?1 AND g.status = 'active' ORDER BY f.created_at LIMIT 1").bind(s.uid).first();
  const mustFamily = async () => { const f = await myFamily(); if (!f) throw new h.HttpError(404, 'Set up your family first'); return f; };
  const childOf = async (fid, cid) => { const c = await db.prepare('SELECT * FROM smile_children WHERE id = ?1 AND family_id = ?2').bind(cid, fid).first(); if (!c) throw new h.HttpError(404, 'Child not found'); return c; };
  const guidelines = () => db.prepare("SELECT * FROM smile_docs WHERE kind = 'guidelines' AND status = 'published' ORDER BY version DESC LIMIT 1").first();
  const modules = (kind) => db.prepare("SELECT id, kind, title, body, version, sort FROM smile_docs WHERE kind = ?1 AND status = 'published' ORDER BY sort, title").bind(kind).all().then((r) => r.results);
  // A person's agreements and training for this year
  const statusOf = async (uid) => {
    const g = await guidelines(), rows = (await db.prepare('SELECT kind, year, version, ref, at FROM smile_consents WHERE user_id = ?1').bind(uid).all()).results;
    const ori = await modules('orientation'), tr = await modules('training');
    const done = (kind, ref, yr) => rows.find((r) => r.kind === kind && r.ref === ref && (yr == null || r.year === yr));
    return {
      hasPublishedGuidelines: !!g,
      guidelinesOk: !!(g && rows.find((r) => r.kind === 'guidelines' && r.year === year && r.version === g.version)),
      guidelinesAt: (rows.filter((r) => r.kind === 'guidelines' && r.year === year).sort((a, b) => b.at - a.at)[0] || {}).at || null,
      orientationOk: ori.every((x) => done('orientation', x.id, null)),
      trainingOk: tr.every((x) => done('training', x.id, year)),
      modules: [...ori.map((x) => ({ ...x, done: !!done('orientation', x.id, null), doneAt: (done('orientation', x.id, null) || {}).at || null })),
        ...tr.map((x) => ({ ...x, done: !!done('training', x.id, year), doneAt: (done('training', x.id, year) || {}).at || null }))]
    };
  };
  const childOut = (c, reg, full) => ({
    id: c.id, firstName: c.first_name, lastName: c.last_name, birthYm: c.birth_ym, age: ageAt(c.birth_ym, t), group: groupFor(c.birth_ym, t, c.group_override),
    groupOverride: c.group_override || null, initiated: !!c.initiated, photoOk: !!c.photo_ok, status: c.status,
    withdrawReason: c.withdraw_reason, withdrawRequestedAt: c.withdraw_requested_at, withdrawnAt: c.withdrawn_at, deleteAfter: c.delete_after,
    ...(full ? { allergies: c.allergies, careNeeds: c.care_needs, teacherNotes: c.teacher_notes } : {}),
    registration: reg ? { id: reg.id, year: reg.year, status: reg.status, note: reg.note, submittedAt: reg.submitted_at, decidedAt: reg.decided_at } : null
  });
  // v0.51: registration is closed until a SMiLE Coordinator opens it, and it can only be open while the guidelines are published.
  // While closed: no new families, children or registrations, and no health details (parents can still remove them, or withdraw).
  const regSetting = async () => { const r = await db.prepare("SELECT value FROM settings WHERE center_id = 'mpls' AND key = 'smileRegistration'").first(); return !!r && r.value === '"open"'; };
  const regOpen = async () => (await regSetting()) && !!(await guidelines());
  const mustOpen = async () => { if (!(await regOpen())) throw new h.HttpError(403, 'SMiLE registration is closed for now. We’ll share the news when it opens.'); };
  const HEALTH = { allergies: 'allergies', careNeeds: 'care_needs', teacherNotes: 'teacher_notes' };
  const noNewHealth = async (b, cur) => {
    if (await regOpen()) return;
    for (const k in HEALTH) { const v = b[k] === undefined ? '' : txt(b[k], 1000); if (v && v !== cur[HEALTH[k]]) throw new h.HttpError(403, 'We can’t take health or care details while SMiLE registration is closed.'); }
  };
  const childFields = (b, cur) => {
    const f = {};
    if (b.firstName !== undefined || !cur) { const v = txt(b.firstName, 60); if (!v) throw bad('First name is needed'); f.first_name = v; }
    if (b.lastName !== undefined) f.last_name = txt(b.lastName, 60);
    if (b.birthYm !== undefined || !cur) {
      const v = txt(b.birthYm, 7); if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(v)) throw bad('Birth month and year: choose a month');
      const a = ageAt(v, t); if (a == null || a < 0 || a > 17) throw bad('SMiLE is for children up to 17. Children under 5 stay with a parent at the program.');
      f.birth_ym = v;
    }
    if (b.allergies !== undefined) f.allergies = txt(b.allergies, 500);
    if (b.careNeeds !== undefined) f.care_needs = txt(b.careNeeds, 1000);
    if (b.teacherNotes !== undefined) f.teacher_notes = txt(b.teacherNotes, 1000);
    if (b.initiated !== undefined) f.initiated = b.initiated ? 1 : 0;
    if (b.photoOk !== undefined) f.photo_ok = b.photoOk ? 1 : 0;
    return f;
  };
  // Attendance for the program year: sessions held for the child's group (ended, since approval), present, excused (told in advance)
  const attendanceFor = async (kids, y) => {
    const out = {}; if (!kids.length) return out;
    const evs = (await db.prepare("SELECT id, starts_at, ends_at, children_groups FROM events WHERE children_program = 1 AND status != 'cancelled' AND ends_at < ?1 AND starts_at > ?2")
      .bind(t, t - 430 * DAY).all()).results.filter((e) => programYear(e.starts_at) === y);
    const ids = kids.map((c) => c.id), ph = ids.map((_, i) => '?' + (i + 2)).join(',');
    const regs = (await db.prepare(`SELECT child_id, decided_at FROM smile_registrations WHERE year = ?1 AND status = 'approved' AND child_id IN (${ph})`).bind(y, ...ids).all()).results;
    const att = (await db.prepare(`SELECT event_id, child_id FROM smile_attendance WHERE child_id IN (${ph.replace(/\?(\d+)/g, (m0, n) => '?' + (n - 1))})`).bind(...ids).all()).results;
    const exc = (await db.prepare(`SELECT event_id, child_id FROM smile_event_children WHERE notice = 'absent' AND child_id IN (${ph.replace(/\?(\d+)/g, (m0, n) => '?' + (n - 1))})`).bind(...ids).all()).results;
    for (const c of kids) {
      const r = regs.find((x) => x.child_id === c.id), since = r ? r.decided_at || 0 : null;
      if (since == null) { out[c.id] = null; continue; }
      let held = 0, present = 0, excused = 0;
      for (const e of evs) {
        const here = att.some((a) => a.event_id === e.id && a.child_id === c.id);
        if (here) { present++; held++; continue; }
        if (e.starts_at < since || !String(e.children_groups || '').split(',').includes(groupFor(c.birth_ym, e.starts_at, c.group_override))) continue;
        if (exc.some((x) => x.event_id === e.id && x.child_id === c.id)) { excused++; continue; }
        held++;
      }
      out[c.id] = { held, present, excused, pct: held ? Math.round(100 * present / held) : null };
    }
    return out;
  };
  // A family's guardians, and whether each is checked in to the (adult) program
  const familyAtEvent = async (familyId, eventId) => (await db.prepare(`SELECT g.email, g.user_id, g.role, g.relation, COALESCE(u.name, g.name) AS name,
      (SELECT 1 FROM checkins k WHERE k.event_id = ?2 AND k.user_id = g.user_id) AS here
      FROM smile_guardians g LEFT JOIN users u ON u.id = g.user_id WHERE g.family_id = ?1 ORDER BY g.role DESC, g.created_at`).bind(familyId, eventId).all()).results
    .map((g) => ({ email: g.email, userId: g.user_id || null, name: g.name || g.email, relation: g.relation, role: g.role, onSite: !!g.here }));
  // The Light Path: levels, active milestones, and each child's progress at their current level
  const levelsAll = async () => (await db.prepare('SELECT * FROM smile_levels ORDER BY n').all()).results;
  const milestonesAll = async () => (await db.prepare('SELECT * FROM smile_milestones WHERE active = 1 ORDER BY level, pillar, sort, created_at').all()).results;
  const pathFor = async (kids) => {
    const out = {}; if (!kids.length) return out;
    const lv = await levelsAll(), ms = await milestonesAll(), ids = kids.map((c) => c.id);
    const ticks = (await db.prepare(`SELECT child_id, milestone_id FROM smile_child_milestones WHERE child_id IN (${ids.map((_, i) => '?' + (i + 1)).join(',')})`).bind(...ids).all()).results;
    for (const c of kids) {
      if (!c.level) { out[c.id] = null; continue; }
      const mine = ms.filter((x) => x.level === c.level), done = mine.filter((x) => ticks.some((k) => k.child_id === c.id && k.milestone_id === x.id)).length;
      const L = lv.find((x) => x.n === c.level), N = lv.find((x) => x.n === c.level + 1);
      out[c.id] = { level: c.level, name: L ? L.name : '', phase: L ? L.phase : '', next: N ? N.name : null, since: c.level_since, done, total: mine.length,
        ...pathPace({ level: c.level, levelSince: c.level_since, age: ageAt(c.birth_ym, t), done, total: mine.length, t }) };
    }
    return out;
  };
  const upcomingEvents = async (u, from, to) => {
    const lv = h.levelsFor(u, false);
    return (await db.prepare(`SELECT id, title, starts_at, ends_at, status, access, children_groups FROM events WHERE children_program = 1 AND status != 'cancelled' AND ends_at >= ?1 AND starts_at <= ?2
      AND access IN ${h.sqlIn(lv)} ORDER BY starts_at LIMIT 60`).bind(from, to).all()).results;
  };

  /* =============== parents =============== */
  if (path === '/api/smile/me' && method === 'GET') {
    const f = await myFamily(), st = await statusOf(s.uid), g = await guidelines();
    const teenOf = (await db.prepare("SELECT c.id, c.first_name, c.family_id, c.birth_ym, c.group_override FROM smile_children c WHERE c.teen_user_id = ?1 AND c.status = 'active'").bind(s.uid).all()).results;
    const base = { year, registrationOpen: await regOpen(), groups: GROUPS, isCoordinator: isCoord, isTeam, teen: teenOf.map((c) => ({ childId: c.id, firstName: c.first_name })), guidelines: g ? { id: g.id, title: g.title, body: g.body, version: g.version } : null, ...st };
    if (!f) return J({ ...base, family: null, children: [], guardians: [], events: [] });
    const kids = (await db.prepare("SELECT * FROM smile_children WHERE family_id = ?1 AND status != 'archived' ORDER BY birth_ym").bind(f.id).all()).results;
    const regs = (await db.prepare(`SELECT * FROM smile_registrations WHERE year = ?1 AND child_id IN (SELECT id FROM smile_children WHERE family_id = ?2)`).bind(year, f.id).all()).results;
    const guardians = (await db.prepare('SELECT g.*, u.name AS uname FROM smile_guardians g LEFT JOIN users u ON u.id = g.user_id WHERE g.family_id = ?1 ORDER BY g.role DESC, g.created_at').bind(f.id).all()).results;
    const u = await h.loadUser(db, s.uid), evs = await upcomingEvents(u, t - 6 * 3600000, t + 90 * DAY);
    const ec = evs.length && kids.length ? (await db.prepare(`SELECT * FROM smile_event_children WHERE event_id IN (${evs.map((_, i) => '?' + (i + 1)).join(',')})`).bind(...evs.map((e) => e.id)).all()).results : [];
    const at = evs.length && kids.length ? (await db.prepare(`SELECT * FROM smile_attendance WHERE event_id IN (${evs.map((_, i) => '?' + (i + 1)).join(',')})`).bind(...evs.map((e) => e.id)).all()).results : [];
    const att = await attendanceFor(kids, year), path = await pathFor(kids);
    return J({
      ...base,
      family: { id: f.id, emergency: { name: f.emergency_name, relation: f.emergency_relation, phone: f.emergency_phone } },
      children: kids.map((c) => ({ ...childOut(c, regs.find((r) => r.child_id === c.id), true), attendance: att[c.id] || null, teenEmail: c.teen_email || '', teenLinked: !!c.teen_user_id,
        lightPath: path[c.id] ? { level: path[c.id].level, name: path[c.id].name, phase: path[c.id].phase, next: path[c.id].next, pct: path[c.id].top ? 100 : path[c.id].pct || 0 } : null })),   // parents see their own children's details
      guardians: guardians.map((x) => ({ email: x.email, name: x.uname || x.name, relation: x.relation, role: x.role, status: x.status, me: x.user_id === s.uid })),
      events: evs.map((e) => ({ id: e.id, title: e.title, startsAt: e.starts_at, endsAt: e.ends_at, groups: String(e.children_groups || '').split(','),
        children: kids.filter((c) => ec.some((x) => x.event_id === e.id && x.child_id === c.id && x.status === 'going')).map((c) => c.id),
        notices: Object.fromEntries(ec.filter((x) => x.event_id === e.id && x.notice && kids.some((c) => c.id === x.child_id)).map((x) => [x.child_id, { kind: x.notice, note: x.notice_note }])),
        attendance: Object.fromEntries(at.filter((x) => x.event_id === e.id && kids.some((c) => c.id === x.child_id)).map((x) => [x.child_id, { in: x.checked_in_at, out: x.checked_out_at || null, by: x.picked_up_name || null }])) }))
    });
  }
  if (path === '/api/smile/family' && method === 'POST') {
    if (await myFamily()) throw bad('You already have a family set up');
    await mustOpen();
    const b = await h.body(request), id = crypto.randomUUID(), u = await h.loadUser(db, s.uid);
    await db.batch([
      db.prepare('INSERT INTO smile_families (id, emergency_name, emergency_relation, emergency_phone, created_by, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)')
        .bind(id, txt(b.emergency && b.emergency.name, 80), txt(b.emergency && b.emergency.relation, 40), txt(b.emergency && b.emergency.phone, 30), s.uid, t),
      db.prepare("INSERT INTO smile_guardians (family_id, email, user_id, name, relation, role, status, invited_by, created_at) VALUES (?1, ?2, ?3, ?4, ?5, 'parent', 'active', ?3, ?6)")
        .bind(id, email, s.uid, (u && u.name) || '', txt(b.relation, 40), t)
    ]);
    return J({ familyId: id }, 201);
  }
  if (path === '/api/smile/family' && method === 'PATCH') {
    const f = await mustFamily(), b = await h.body(request), e = b.emergency || {};
    if (e.phone !== undefined && txt(e.phone, 30).replace(/\D/g, '').length < 7) throw bad('Emergency contact: a phone number');
    await db.prepare(`UPDATE smile_families SET emergency_name = COALESCE(?2, emergency_name), emergency_relation = COALESCE(?3, emergency_relation), emergency_phone = COALESCE(?4, emergency_phone), updated_at = ?5 WHERE id = ?1`)
      .bind(f.id, e.name === undefined ? null : txt(e.name, 80), e.relation === undefined ? null : txt(e.relation, 40), e.phone === undefined ? null : txt(e.phone, 30), t).run();
    return J({ ok: true });
  }
  // Invite another parent or a designated guardian (by email); remove one
  if (path === '/api/smile/guardians' && method === 'POST') {
    const f = await mustFamily(), b = await h.body(request), em = txt(b.email, 120).toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) throw bad('Please enter an email address');
    const role = b.role === 'parent' ? 'parent' : 'guardian', name = txt(b.name, 80); if (!name) throw bad('Name is needed');
    const other = await db.prepare('SELECT family_id FROM smile_guardians WHERE email = ?1 AND family_id != ?2').bind(em, f.id).first();
    if (other) throw bad('This person is already part of another family in SMiLE. Please contact the SMiLE Coordinator.');
    const known = await db.prepare("SELECT id, provider FROM users WHERE lower(email) = ?1 AND provider != 'manual' ORDER BY last_seen_at DESC LIMIT 1").bind(em).first();
    await db.prepare(`INSERT INTO smile_guardians (family_id, email, user_id, name, relation, role, status, invited_by, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
      ON CONFLICT(family_id, email) DO UPDATE SET name = ?4, relation = ?5, role = ?6`).bind(f.id, em, known && known.provider !== 'manual' ? known.id : null, name, txt(b.relation, 40), role,
      known && known.provider !== 'manual' ? 'active' : 'invited', s.uid, t).run();
    return J({ ok: true }, 201);
  }
  if ((m = /^\/api\/smile\/guardians\/(.+)$/.exec(path)) && method === 'DELETE') {
    const f = await mustFamily(), em = decodeURIComponent(m[1]).toLowerCase();
    if (em === email) throw bad('You can’t remove yourself');
    const parents = (await db.prepare("SELECT email FROM smile_guardians WHERE family_id = ?1 AND role = 'parent' AND status = 'active'").bind(f.id).all()).results;
    if (parents.length <= 1 && parents.some((p) => p.email === em)) throw bad('A family needs at least one parent');
    await db.prepare('DELETE FROM smile_guardians WHERE family_id = ?1 AND email = ?2').bind(f.id, em).run();
    return J({ ok: true });
  }
  // Children
  if (path === '/api/smile/children' && method === 'POST') {
    await mustOpen();
    const f = await mustFamily(), b = await h.body(request), c = childFields(b, null), id = crypto.randomUUID(), cols = Object.keys(c);
    await db.prepare(`INSERT INTO smile_children (id, family_id, ${cols.join(', ')}, created_by, created_at, updated_at, last_active_at) VALUES (?1, ?2, ${cols.map((_, i) => '?' + (i + 3)).join(', ')}, ?${cols.length + 3}, ?${cols.length + 4}, ?${cols.length + 4}, ?${cols.length + 4})`)
      .bind(id, f.id, ...cols.map((k) => c[k]), s.uid, t).run();
    return J({ childId: id }, 201);
  }
  if ((m = /^\/api\/smile\/children\/([\w-]+)$/.exec(path)) && method === 'PATCH') {
    const f = await mustFamily(), cur = await childOf(f.id, m[1]), b = await h.body(request), c = childFields(b, cur), cols = Object.keys(c);
    if (cur.status !== 'active') throw bad('This child is being withdrawn');
    await noNewHealth(b, cur);
    if (cols.length) await db.prepare(`UPDATE smile_children SET ${cols.map((k, i) => `${k} = ?${i + 2}`).join(', ')}, updated_at = ?${cols.length + 2} WHERE id = ?1`).bind(cur.id, ...cols.map((k) => c[k]), t).run();
    return J({ ok: true });
  }
  // Ask to withdraw a child (a coordinator approves; the record is deleted 14 days later). Or take the request back.
  if ((m = /^\/api\/smile\/children\/([\w-]+)\/withdraw$/.exec(path)) && (method === 'POST' || method === 'DELETE')) {
    const f = await mustFamily(), cur = await childOf(f.id, m[1]);
    if (method === 'DELETE') {
      if (cur.status !== 'withdraw_requested') throw bad('There’s no request to take back');
      await db.prepare("UPDATE smile_children SET status = 'active', withdraw_reason = '', withdraw_requested_at = NULL, withdraw_requested_by = NULL, updated_at = ?2 WHERE id = ?1").bind(cur.id, t).run();
      return J({ ok: true });
    }
    if (cur.status !== 'active') throw bad('This child is already being withdrawn');
    const reason = txt((await h.body(request)).reason, 300);
    await db.prepare("UPDATE smile_children SET status = 'withdraw_requested', withdraw_reason = ?2, withdraw_requested_at = ?3, withdraw_requested_by = ?4, updated_at = ?3 WHERE id = ?1").bind(cur.id, reason, t, s.uid).run();
    return J({ ok: true });
  }
  // Agree to the guidelines (this year) or mark a training module done
  if (path === '/api/smile/consents' && method === 'POST') {
    const f = await mustFamily(), b = await h.body(request);
    if (b.kind === 'guidelines') {
      const g = await guidelines(); if (!g) throw bad('The guidelines aren’t published yet');
      if (b.agree !== true || Number(b.version) !== g.version) throw bad('Please tick the box to agree to the guidelines');
      await db.prepare("INSERT OR REPLACE INTO smile_consents (user_id, family_id, kind, year, version, ref, at) VALUES (?1, ?2, 'guidelines', ?3, ?4, '', ?5)").bind(s.uid, f.id, year, g.version, t).run();
    } else if (b.kind === 'orientation' || b.kind === 'training') {
      const d = await db.prepare("SELECT * FROM smile_docs WHERE id = ?1 AND kind = ?2 AND status = 'published'").bind(txt(b.ref, 60), b.kind).first();
      if (!d) throw new h.HttpError(404, 'Module not found');
      await db.prepare('INSERT OR REPLACE INTO smile_consents (user_id, family_id, kind, year, version, ref, at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)').bind(s.uid, f.id, b.kind, year, d.version, d.id, t).run();
    } else throw bad('Unknown kind');
    return J({ ok: true, ...(await statusOf(s.uid)) });
  }
  // The yearly registration (calendar year) for one or more children
  if (path === '/api/smile/register' && method === 'POST') {
    await mustOpen();
    const f = await mustFamily(), b = await h.body(request), st = await statusOf(s.uid), need = readiness(st);
    if (need.length) throw bad(need.join('. ') + '.');
    if (!f.emergency_phone) throw bad('Please add an emergency contact first');
    const ids = Array.isArray(b.childIds) ? b.childIds.slice(0, 12) : []; if (!ids.length) throw bad('Choose a child');
    for (const cid of ids) {
      const c = await childOf(f.id, cid); if (c.status !== 'active') throw bad(c.first_name + ' is being withdrawn');
      const g = groupFor(c.birth_ym, t, c.group_override); if (!GROUP_KEYS.includes(g)) throw bad(c.first_name + ': SMiLE is for children aged 5 to 17');
      await db.prepare(`INSERT INTO smile_registrations (id, child_id, year, status, submitted_by, submitted_at) VALUES (?1, ?2, ?3, 'submitted', ?4, ?5)
        ON CONFLICT(child_id, year) DO UPDATE SET status = CASE WHEN status IN ('info_needed', 'withdrawn', 'declined') THEN 'submitted' ELSE status END, submitted_by = ?4, submitted_at = ?5`)
        .bind(crypto.randomUUID(), c.id, year, s.uid, t).run();
      await db.prepare('UPDATE smile_children SET last_active_at = ?2 WHERE id = ?1').bind(c.id, t).run();
    }
    return J({ ok: true });
  }
  // Children's sign-ups for one event: automatic for children approved this year, in the event's groups
  if ((m = /^\/api\/smile\/events\/([\w-]+)\/children$/.exec(path)) && method === 'PUT') {
    const f = await mustFamily(), b = await h.body(request), u = await h.loadUser(db, s.uid);
    const e = (await upcomingEvents(u, t - 6 * 3600000, t + 400 * DAY)).find((x) => x.id === m[1]); if (!e) throw new h.HttpError(404, 'This event has no children’s program');
    const groups = String(e.children_groups || '').split(','), want = new Set(Array.isArray(b.childIds) ? b.childIds : []), ey = programYear(e.starts_at);   // Nov–Dec programs count toward the coming year
    const kids = (await db.prepare("SELECT * FROM smile_children WHERE family_id = ?1 AND status = 'active'").bind(f.id).all()).results;
    for (const c of kids) {
      if (want.has(c.id)) {
        const reg = await db.prepare("SELECT 1 FROM smile_registrations WHERE child_id = ?1 AND year = ?2 AND status = 'approved'").bind(c.id, ey).first();
        if (!reg) throw bad(c.first_name + ' isn’t approved for ' + ey + ' yet. Register them for the year first; the SMiLE Coordinator approves once a year.');
        if (!groups.includes(groupFor(c.birth_ym, e.starts_at, c.group_override))) throw bad(c.first_name + '’s group doesn’t have a program at this event');
      }
      await db.prepare(`INSERT INTO smile_event_children (event_id, child_id, status, by_user, at) VALUES (?1, ?2, ?3, ?4, ?5)
        ON CONFLICT(event_id, child_id) DO UPDATE SET status = ?3, by_user = ?4, at = ?5`).bind(e.id, c.id, want.has(c.id) ? 'going' : 'not_going', s.uid, t).run();
      if (want.has(c.id)) await db.prepare('UPDATE smile_children SET last_active_at = ?2 WHERE id = ?1').bind(c.id, t).run();
    }
    return J({ ok: true });
  }

  // A notice for one program: not coming (excused, and taken off the list), arriving late, leaving early; '' clears it
  if ((m = /^\/api\/smile\/events\/([\w-]+)\/notice$/.exec(path)) && method === 'POST') {
    const f = await mustFamily(), b = await h.body(request), c = await childOf(f.id, txt(b.childId, 60));
    const kind = ['absent', 'late', 'early', ''].includes(b.kind) ? b.kind : null; if (kind === null) throw bad('Kind: absent, late or early');
    const e = await db.prepare('SELECT id, starts_at, ends_at, children_program FROM events WHERE id = ?1').bind(m[1]).first();
    if (!e || !e.children_program) throw new h.HttpError(404, 'This event has no children’s program');
    if (e.ends_at < t) throw bad('This program has ended');
    await db.prepare(`INSERT INTO smile_event_children (event_id, child_id, status, by_user, at, notice, notice_note) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
      ON CONFLICT(event_id, child_id) DO UPDATE SET status = CASE WHEN ?6 = 'absent' THEN 'not_going' ELSE status END, notice = ?6, notice_note = ?7, by_user = ?4, at = ?5`)
      .bind(e.id, c.id, kind === 'absent' ? 'not_going' : 'going', s.uid, t, kind, txt(b.note, 300)).run();
    return J({ ok: true });
  }
  // Link a senior teen's own account (16–17) for self check-in; or unlink
  if ((m = /^\/api\/smile\/children\/([\w-]+)\/teen$/.exec(path)) && (method === 'POST' || method === 'DELETE')) {
    const f = await mustFamily(), c = await childOf(f.id, m[1]);
    if (method === 'DELETE') { await db.prepare('UPDATE smile_children SET teen_email = NULL, teen_user_id = NULL WHERE id = ?1').bind(c.id).run(); return J({ ok: true }); }
    if (groupFor(c.birth_ym, t, null) !== 'senior_teens') throw bad('Self check-in is for teens aged 16 and 17');
    const em = txt((await h.body(request)).email, 120).toLowerCase(); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) throw bad('Please enter your teen’s email address');
    if (await db.prepare('SELECT 1 FROM smile_guardians WHERE email = ?1').bind(em).first()) throw bad('That email belongs to a parent or guardian. Please use the teen’s own email.');
    const known = await db.prepare("SELECT id FROM users WHERE lower(email) = ?1 AND provider != 'manual' ORDER BY last_seen_at DESC LIMIT 1").bind(em).first();
    await db.prepare('UPDATE smile_children SET teen_email = ?2, teen_user_id = ?3 WHERE id = ?1').bind(c.id, em, known ? known.id : null).run();
    return J({ ok: true });
  }
  // A senior teen's programs today (and whether a guardian is on site), for self check-in
  if (path === '/api/smile/teen' && method === 'GET') {
    const kids = (await db.prepare("SELECT * FROM smile_children WHERE teen_user_id = ?1 AND status = 'active'").bind(s.uid).all()).results;
    const evs = (await db.prepare("SELECT id, title, starts_at, ends_at, children_groups FROM events WHERE children_program = 1 AND status != 'cancelled' AND starts_at <= ?1 AND ends_at >= ?2 ORDER BY starts_at")
      .bind(t + 2 * 3600000, t - 3 * 3600000).all()).results;
    const out = [];
    for (const c of kids) for (const e of evs) {
      if (!String(e.children_groups || '').split(',').includes(groupFor(c.birth_ym, e.starts_at, c.group_override))) continue;
      const a = await db.prepare('SELECT * FROM smile_attendance WHERE event_id = ?1 AND child_id = ?2').bind(e.id, c.id).first();
      out.push({ childId: c.id, firstName: c.first_name, eventId: e.id, title: e.title, startsAt: e.starts_at, endsAt: e.ends_at,
        guardianOnSite: (await familyAtEvent(c.family_id, e.id)).some((g) => g.onSite), in: a ? a.checked_in_at : null, out: a ? a.checked_out_at : null });
    }
    return J({ programs: out });
  }
  // A senior teen checks themself in or out (a guardian, or an adult the guardian named, must be checked in to the program)
  if ((m = /^\/api\/smile\/teen\/events\/([\w-]+)\/(in|out)$/.exec(path)) && method === 'POST') {
    const b = await h.body(request), c = await db.prepare("SELECT * FROM smile_children WHERE id = ?1 AND teen_user_id = ?2 AND status = 'active'").bind(txt(b.childId, 60), s.uid).first();
    if (!c) throw new h.HttpError(403, 'Self check-in is for teens linked by a parent');
    const e = await db.prepare('SELECT * FROM events WHERE id = ?1').bind(m[1]).first(); if (!e || !e.children_program) throw new h.HttpError(404, 'This event has no children’s program');
    if (t < e.starts_at - 2 * 3600000 || t > e.ends_at + 3 * 3600000) throw bad('Check-in opens 2 hours before the program');
    const cur = await db.prepare('SELECT * FROM smile_attendance WHERE event_id = ?1 AND child_id = ?2').bind(e.id, c.id).first();
    if (m[2] === 'in') {
      if (!(await familyAtEvent(c.family_id, e.id)).some((g) => g.onSite)) throw bad('Your parent or guardian needs to check in to the program first.');
      const reg = await db.prepare("SELECT 1 FROM smile_registrations WHERE child_id = ?1 AND year = ?2 AND status = 'approved'").bind(c.id, programYear(e.starts_at)).first();
      if (!reg) throw bad('You aren’t approved for this year yet. Please ask your parent to register you.');
      if (!cur) await db.prepare('INSERT INTO smile_attendance (event_id, child_id, checked_in_at, checked_in_by, self) VALUES (?1, ?2, ?3, ?4, 1)').bind(e.id, c.id, t, s.uid).run();
    } else {
      if (!cur || cur.checked_out_at) throw bad('You aren’t checked in');
      await db.prepare("UPDATE smile_attendance SET checked_out_at = ?3, checked_out_by = ?4, picked_up_by = 'self', picked_up_name = ?5 WHERE event_id = ?1 AND child_id = ?2").bind(e.id, c.id, t, s.uid, c.first_name + ' (self)').run();
    }
    await db.prepare('UPDATE smile_children SET last_active_at = ?2 WHERE id = ?1').bind(c.id, t).run();
    return J({ ok: true });
  }

  /* =============== Children Team on the day (sosmn.org/smile#team) =============== */
  if (path.startsWith('/api/smile/team')) {
    mustTeam();
    const eventRow = async (id) => { const e = await db.prepare('SELECT * FROM events WHERE id = ?1').bind(id).first(); if (!e || !e.children_program) throw new h.HttpError(404, 'This event has no children’s program'); return e; };
    const mustGroup = (c, e) => { const g = groupFor(c.birth_ym, e.starts_at, c.group_override); if (!myGroups.includes(g)) throw new h.HttpError(403, 'This child isn’t in your group'); return g; };
    // Programs with a children's session: today first, the past week for corrections
    if (path === '/api/smile/team/events' && method === 'GET') {
      const rows = (await db.prepare("SELECT id, title, starts_at, ends_at, children_groups FROM events WHERE children_program = 1 AND status != 'cancelled' AND starts_at <= ?1 AND ends_at >= ?2 ORDER BY starts_at DESC LIMIT 20")
        .bind(t + 18 * 3600000, t - 7 * DAY).all()).results;
      return J({ groups: myGroups, events: rows.map((e) => ({ id: e.id, title: e.title, startsAt: e.starts_at, endsAt: e.ends_at, groups: String(e.children_groups || '').split(',').filter((g) => myGroups.includes(g)) })).filter((e) => e.groups.length) });
    }
    // One program: children signed up or checked in (in my groups), notices, guardians on site
    if ((m = /^\/api\/smile\/team\/events\/([\w-]+)$/.exec(path)) && method === 'GET') {
      const e = await eventRow(m[1]), py = programYear(e.starts_at), eg = String(e.children_groups || '').split(',');
      const rows = (await db.prepare(`SELECT c.*, x.status AS signup, x.notice, x.notice_note, a.checked_in_at, a.checked_out_at, a.picked_up_name, a.self, a.unapproved,
          (SELECT status FROM smile_registrations r WHERE r.child_id = c.id AND r.year = ?2) AS reg
        FROM smile_children c LEFT JOIN smile_event_children x ON x.event_id = ?1 AND x.child_id = c.id LEFT JOIN smile_attendance a ON a.event_id = ?1 AND a.child_id = c.id
        WHERE c.status != 'archived' AND (a.child_id IS NOT NULL OR x.child_id IS NOT NULL) ORDER BY c.first_name`).bind(e.id, py).all()).results
        .filter((c) => myGroups.includes(groupFor(c.birth_ym, e.starts_at, c.group_override)));
      const fams = {}; for (const c of rows) if (!fams[c.family_id]) fams[c.family_id] = await familyAtEvent(c.family_id, e.id);
      return J({ event: { id: e.id, title: e.title, startsAt: e.starts_at, endsAt: e.ends_at, groups: eg.filter((g) => myGroups.includes(g)), ended: e.ends_at < t },
        children: rows.map((c) => ({ id: c.id, name: c.first_name + ' ' + c.last_name, firstName: c.first_name, age: ageAt(c.birth_ym, e.starts_at), group: groupFor(c.birth_ym, e.starts_at, c.group_override),
          hasNeeds: !!(c.allergies || c.care_needs), photoOk: !!c.photo_ok, level: c.level || null, approved: c.reg === 'approved', signedUp: c.signup === 'going', notice: c.notice || '', noticeNote: c.notice_note || '',
          in: c.checked_in_at || null, out: c.checked_out_at || null, pickedUp: c.picked_up_name || null, self: !!c.self, unapproved: !!c.unapproved, teenSelf: !!c.teen_user_id,
          guardians: fams[c.family_id] })) });
    }
    // Find a child to add at the door (registered, any status; in my groups)
    if (path === '/api/smile/team/search' && method === 'GET') {
      const q = '%' + txt(url.searchParams.get('q'), 40).toLowerCase() + '%', py = programYear(t);
      const rows = (await db.prepare(`SELECT c.*, (SELECT status FROM smile_registrations r WHERE r.child_id = c.id AND r.year = ?2) AS reg FROM smile_children c
        WHERE c.status = 'active' AND lower(c.first_name || ' ' || c.last_name) LIKE ?1 ORDER BY c.first_name LIMIT 20`).bind(q, py).all()).results;
      return J({ children: rows.filter((c) => myGroups.includes(groupFor(c.birth_ym, t, c.group_override))).map((c) => ({ id: c.id, name: c.first_name + ' ' + c.last_name, age: ageAt(c.birth_ym, t), group: groupFor(c.birth_ym, t, c.group_override), approved: c.reg === 'approved' })) });
    }
    // A child's details for the teacher: allergies, care needs, notes, emergency contact, guardians (each view recorded)
    if ((m = /^\/api\/smile\/team\/children\/([\w-]+)$/.exec(path)) && method === 'GET') {
      const c = await db.prepare('SELECT * FROM smile_children WHERE id = ?1').bind(m[1]).first(); if (!c) throw new h.HttpError(404, 'Child not found');
      if (!myGroups.includes(groupFor(c.birth_ym, t, c.group_override))) throw new h.HttpError(403, 'This child isn’t in your group');
      const f = await db.prepare('SELECT * FROM smile_families WHERE id = ?1').bind(c.family_id).first();
      const guardians = (await db.prepare('SELECT g.email, g.relation, g.role, COALESCE(u.name, g.name) AS name, u.phone FROM smile_guardians g LEFT JOIN users u ON u.id = g.user_id WHERE g.family_id = ?1').bind(c.family_id).all()).results;
      await log('smile_child_view', c.id, c.first_name + ' ' + c.last_name + ' (Children Team)');
      return J({ child: { id: c.id, name: c.first_name + ' ' + c.last_name, age: ageAt(c.birth_ym, t), allergies: c.allergies, careNeeds: c.care_needs, teacherNotes: c.teacher_notes, photoOk: !!c.photo_ok },
        emergency: { name: f.emergency_name, relation: f.emergency_relation, phone: f.emergency_phone },
        guardians: guardians.map((g) => ({ name: g.name || g.email, relation: g.relation, role: g.role, phone: g.phone || '' })) });
    }
    // Check in at the children's room (optionally checking in a guardian to the adult program at the same time)
    if ((m = /^\/api\/smile\/team\/events\/([\w-]+)\/checkin$/.exec(path)) && method === 'POST') {
      const e = await eventRow(m[1]), b = await h.body(request);
      if (t < e.starts_at - 2 * 3600000) throw bad('Check-in opens 2 hours before the program');
      const c = await db.prepare("SELECT * FROM smile_children WHERE id = ?1 AND status = 'active'").bind(txt(b.childId, 60)).first(); if (!c) throw new h.HttpError(404, 'Child not found');
      mustGroup(c, e);
      let fam = await familyAtEvent(c.family_id, e.id);
      if (b.guardianEmail) {
        const g = fam.find((x) => x.email === String(b.guardianEmail).toLowerCase()); if (!g || !g.userId) throw bad('Choose a guardian of this family who has signed in to sosmn.org');
        await h.checkInUser(db, e, g.userId, 'host', t, undefined, s.uid);
        fam = await familyAtEvent(c.family_id, e.id);
      }
      const reg = await db.prepare("SELECT 1 FROM smile_registrations WHERE child_id = ?1 AND year = ?2 AND status = 'approved'").bind(c.id, programYear(e.starts_at)).first();
      await db.batch([
        db.prepare(`INSERT INTO smile_attendance (event_id, child_id, checked_in_at, checked_in_by, unapproved) VALUES (?1, ?2, ?3, ?4, ?5)
          ON CONFLICT(event_id, child_id) DO UPDATE SET checked_out_at = NULL, checked_out_by = NULL, picked_up_by = NULL, picked_up_name = NULL`).bind(e.id, c.id, t, s.uid, reg ? 0 : 1),
        db.prepare(`INSERT INTO smile_event_children (event_id, child_id, status, by_user, at) VALUES (?1, ?2, 'going', ?3, ?4) ON CONFLICT(event_id, child_id) DO UPDATE SET status = 'going', notice = CASE WHEN notice = 'absent' THEN '' ELSE notice END`).bind(e.id, c.id, s.uid, t),
        db.prepare('UPDATE smile_children SET last_active_at = ?2 WHERE id = ?1').bind(c.id, t)
      ]);
      if (!reg) await log('smile_unapproved_checkin', c.id, c.first_name + ' ' + c.last_name + ' at ' + e.title);
      return J({ ok: true, guardianOnSite: fam.some((g) => g.onSite), unapproved: !reg });
    }
    // Check out to a named guardian of the family (a senior teen may leave on their own)
    if ((m = /^\/api\/smile\/team\/events\/([\w-]+)\/checkout$/.exec(path)) && method === 'POST') {
      const e = await eventRow(m[1]), b = await h.body(request);
      const c = await db.prepare('SELECT * FROM smile_children WHERE id = ?1').bind(txt(b.childId, 60)).first(); if (!c) throw new h.HttpError(404, 'Child not found');
      const grp = mustGroup(c, e);
      const cur = await db.prepare('SELECT * FROM smile_attendance WHERE event_id = ?1 AND child_id = ?2').bind(e.id, c.id).first(); if (!cur || cur.checked_out_at) throw bad(c.first_name + ' isn’t checked in');
      let by, name;
      if (b.self) { if (grp !== 'senior_teens') throw bad('Only teens aged 16–17 may leave on their own'); by = 'self'; name = c.first_name + ' (self)'; }
      else {
        const g = (await familyAtEvent(c.family_id, e.id)).find((x) => x.email === String(b.guardianEmail || '').toLowerCase());
        if (!g) throw bad('Choose the parent or guardian who is picking ' + c.first_name + ' up');
        by = g.email; name = g.name + (g.relation ? ' (' + g.relation + ')' : '');
      }
      await db.prepare('UPDATE smile_attendance SET checked_out_at = ?3, checked_out_by = ?4, picked_up_by = ?5, picked_up_name = ?6 WHERE event_id = ?1 AND child_id = ?2').bind(e.id, c.id, t, s.uid, by, name).run();
      return J({ ok: true });
    }
    // Undo a check-in or a check-out (a mistake at the door)
    if ((m = /^\/api\/smile\/team\/events\/([\w-]+)\/undo$/.exec(path)) && method === 'POST') {
      const e = await eventRow(m[1]), b = await h.body(request);
      const c = await db.prepare('SELECT * FROM smile_children WHERE id = ?1').bind(txt(b.childId, 60)).first(); if (!c) throw new h.HttpError(404, 'Child not found');
      mustGroup(c, e);
      if (b.what === 'out') await db.prepare('UPDATE smile_attendance SET checked_out_at = NULL, checked_out_by = NULL, picked_up_by = NULL, picked_up_name = NULL WHERE event_id = ?1 AND child_id = ?2').bind(e.id, c.id).run();
      else await db.prepare('DELETE FROM smile_attendance WHERE event_id = ?1 AND child_id = ?2').bind(e.id, c.id).run();
      await log('smile_attendance_undo', c.id, (b.what === 'out' ? 'check-out' : 'check-in') + ': ' + c.first_name + ' at ' + e.title);
      return J({ ok: true });
    }
    // The Light Path for one child at their level: milestones by pillar, ticked or not (any Children Team member, for their groups)
    if ((m = /^\/api\/smile\/team\/children\/([\w-]+)\/path$/.exec(path)) && method === 'GET') {
      const c = await db.prepare('SELECT * FROM smile_children WHERE id = ?1').bind(m[1]).first(); if (!c) throw new h.HttpError(404, 'Child not found');
      if (!myGroups.includes(groupFor(c.birth_ym, t, c.group_override))) throw new h.HttpError(403, 'This child isn’t in your group');
      const p = (await pathFor([c]))[c.id];
      if (!p) return J({ child: { id: c.id, name: c.first_name + ' ' + c.last_name }, path: null, milestones: [] });
      const ms = (await milestonesAll()).filter((x) => x.level === c.level);
      const ticks = (await db.prepare('SELECT k.milestone_id, k.at, u.name FROM smile_child_milestones k LEFT JOIN users u ON u.id = k.by_user WHERE k.child_id = ?1').bind(c.id).all()).results;
      return J({ child: { id: c.id, name: c.first_name + ' ' + c.last_name }, path: { level: p.level, name: p.name, next: p.next, done: p.done, total: p.total, pct: p.pct },
        pillars: PILLARS, milestones: ms.map((x) => { const k = ticks.find((y) => y.milestone_id === x.id); return { id: x.id, pillar: x.pillar, text: x.text, done: !!k, at: k ? k.at : null, by: k ? k.name || '' : null }; }) });
    }
    if ((m = /^\/api\/smile\/team\/children\/([\w-]+)\/milestones\/([\w-]+)$/.exec(path)) && method === 'PUT') {
      const c = await db.prepare('SELECT * FROM smile_children WHERE id = ?1').bind(m[1]).first(); if (!c) throw new h.HttpError(404, 'Child not found');
      if (!myGroups.includes(groupFor(c.birth_ym, t, c.group_override))) throw new h.HttpError(403, 'This child isn’t in your group');
      const ms = await db.prepare('SELECT * FROM smile_milestones WHERE id = ?1 AND active = 1').bind(m[2]).first();
      if (!ms || ms.level !== c.level) throw bad('That milestone isn’t for ' + c.first_name + '’s level');
      if ((await h.body(request)).done) await db.prepare('INSERT OR IGNORE INTO smile_child_milestones (child_id, milestone_id, by_user, at) VALUES (?1, ?2, ?3, ?4)').bind(c.id, ms.id, s.uid, t).run();
      else await db.prepare('DELETE FROM smile_child_milestones WHERE child_id = ?1 AND milestone_id = ?2').bind(c.id, ms.id).run();
      return J({ ok: true, path: (await pathFor([c]))[c.id] });
    }
    throw new h.HttpError(404, 'Not found');
  }

  /* =============== SMiLE Coordinator (admin.sosmn.org/smile) =============== */
  if (!path.startsWith('/api/smile/admin')) throw new h.HttpError(404, 'Not found');
  mustCoord();

  if (path === '/api/smile/admin/overview' && method === 'GET') {
    const y = Number(url.searchParams.get('year')) || year;
    const kids = (await db.prepare(`SELECT c.id, c.family_id, c.first_name, c.last_name, c.birth_ym, c.group_override, c.initiated, c.photo_ok, c.status, c.withdraw_reason, c.withdraw_requested_at,
      c.withdrawn_at, c.delete_after, (c.allergies != '' OR c.care_needs != '') AS has_needs, r.id AS reg_id, r.status AS reg_status, r.note AS reg_note, r.submitted_at, r.decided_at, r.notified_at
      FROM smile_children c LEFT JOIN smile_registrations r ON r.child_id = c.id AND r.year = ?1 WHERE c.status != 'archived' ORDER BY c.last_name, c.first_name`).bind(y).all()).results;
    const fam = (await db.prepare(`SELECT g.family_id, g.email, g.role, g.status, g.relation, COALESCE(u.name, g.name) AS name, u.phone, g.user_id FROM smile_guardians g LEFT JOIN users u ON u.id = g.user_id`).all()).results;
    const cons = (await db.prepare('SELECT user_id, kind, year, version, ref FROM smile_consents').all()).results;
    const g = await guidelines(), ori = await modules('orientation'), tr = await modules('training');
    const ready = (uid) => !!uid && readiness({ hasPublishedGuidelines: !!g, guidelinesOk: !!(g && cons.find((c) => c.user_id === uid && c.kind === 'guidelines' && c.year === y && c.version === g.version)),
      orientationOk: ori.every((o) => cons.find((c) => c.user_id === uid && c.kind === 'orientation' && c.ref === o.id)),
      trainingOk: tr.every((o) => cons.find((c) => c.user_id === uid && c.kind === 'training' && c.ref === o.id && c.year === y)) }).length === 0;
    const familyOut = (fid) => fam.filter((x) => x.family_id === fid).map((x) => ({ email: x.email, name: x.name, role: x.role, status: x.status, relation: x.relation, phone: x.phone || '', ready: ready(x.user_id) }));
    const counts = {}; for (const gk of GROUP_KEYS) counts[gk] = { approved: 0, pending: 0 };
    const out = kids.map((c) => {
      const gr = groupFor(c.birth_ym, t, c.group_override);
      if (counts[gr] && c.reg_status === 'approved') counts[gr].approved++; else if (counts[gr] && c.reg_status === 'submitted') counts[gr].pending++;
      return { id: c.id, familyId: c.family_id, firstName: c.first_name, lastName: c.last_name, birthYm: c.birth_ym, age: ageAt(c.birth_ym, t), group: gr, groupOverride: c.group_override || null,
        initiated: !!c.initiated, photoOk: !!c.photo_ok, hasNeeds: !!c.has_needs, status: c.status, withdrawReason: c.withdraw_reason, withdrawRequestedAt: c.withdraw_requested_at,
        withdrawnAt: c.withdrawn_at, deleteAfter: c.delete_after,
        registration: c.reg_id ? { id: c.reg_id, status: c.reg_status, note: c.reg_note, submittedAt: c.submitted_at, decidedAt: c.decided_at, notifiedAt: c.notified_at } : null,
        family: familyOut(c.family_id) };
    });
    const approved = out.filter((c) => c.registration && c.registration.status === 'approved');
    return J({ year: y, groups: GROUPS, children: out, counts,
      totals: { children: out.length, approved: approved.length, pending: out.filter((c) => c.registration && c.registration.status === 'submitted').length,
        initiated: approved.filter((c) => c.initiated).length, families: new Set(approved.map((c) => c.familyId)).size, withdrawals: out.filter((c) => c.status === 'withdraw_requested').length },
      isAdmin, isLead });
  }
  // One child, with health and care details and the emergency contact (each view is recorded in Activity)
  if ((m = /^\/api\/smile\/admin\/children\/([\w-]+)$/.exec(path)) && method === 'GET') {
    const c = await db.prepare('SELECT * FROM smile_children WHERE id = ?1').bind(m[1]).first(); if (!c) throw new h.HttpError(404, 'Child not found');
    const f = await db.prepare('SELECT * FROM smile_families WHERE id = ?1').bind(c.family_id).first();
    const regs = (await db.prepare('SELECT * FROM smile_registrations WHERE child_id = ?1 ORDER BY year DESC').bind(c.id).all()).results;
    const sibs = (await db.prepare("SELECT id, first_name, last_name, birth_ym, status FROM smile_children WHERE family_id = ?1 AND id != ?2 AND status != 'archived'").bind(c.family_id, c.id).all()).results;
    await log('smile_child_view', c.id, c.first_name + ' ' + c.last_name);
    const moves = (await db.prepare('SELECT * FROM smile_level_moves WHERE child_id = ?1 AND status != \'cancelled\' ORDER BY decided_at DESC').bind(c.id).all()).results;
    return J({ child: childOut(c, regs.find((r) => r.year === year), true), lightPath: (await pathFor([c]))[c.id] || null,
      moves: moves.map((x) => ({ id: x.id, from: x.from_level, to: x.to_level, kind: x.kind, status: x.status, mentorNote: x.mentor_note, reflection: x.reflection, award: x.award, decidedAt: x.decided_at, doneAt: x.done_at })), registrations: regs.map((r) => ({ year: r.year, status: r.status, note: r.note, decidedAt: r.decided_at })),
      emergency: { name: f.emergency_name, relation: f.emergency_relation, phone: f.emergency_phone },
      siblings: sibs.map((x) => ({ id: x.id, name: x.first_name + ' ' + x.last_name, age: ageAt(x.birth_ym, t), group: groupFor(x.birth_ym, t, null), status: x.status })) });
  }
  if ((m = /^\/api\/smile\/admin\/children\/([\w-]+)$/.exec(path)) && method === 'PATCH') {
    const b = await h.body(request), c = await db.prepare('SELECT * FROM smile_children WHERE id = ?1').bind(m[1]).first(); if (!c) throw new h.HttpError(404, 'Child not found');
    if (b.groupOverride !== undefined) {
      const v = b.groupOverride || null; if (v && !GROUP_KEYS.includes(v)) throw bad('Group: juniors, seniors, teens or senior_teens');
      await db.prepare('UPDATE smile_children SET group_override = ?2, updated_at = ?3 WHERE id = ?1').bind(c.id, v, t).run();
      await log('smile_group', c.id, c.first_name + ': ' + (v || 'by age'));
    }
    return J({ ok: true });
  }
  // Approve / ask for more information / decline a yearly registration; record that the parents were emailed
  if ((m = /^\/api\/smile\/admin\/registrations\/([\w-]+)$/.exec(path)) && method === 'PATCH') {
    const b = await h.body(request), r = await db.prepare('SELECT r.*, c.first_name FROM smile_registrations r JOIN smile_children c ON c.id = r.child_id WHERE r.id = ?1').bind(m[1]).first();
    if (!r) throw new h.HttpError(404, 'Registration not found');
    if (b.notified) { await db.prepare('UPDATE smile_registrations SET notified_at = ?2 WHERE id = ?1').bind(r.id, t).run(); return J({ ok: true }); }
    if (!['approved', 'info_needed', 'declined'].includes(b.status)) throw bad('Status: approved, info_needed or declined');
    if (b.status === 'declined') mustLead();
    const note = txt(b.note, 500); if (b.status !== 'approved' && !note) throw bad('Please add a note for the parents');
    await db.prepare('UPDATE smile_registrations SET status = ?2, note = ?3, decided_by = ?4, decided_at = ?5, notified_at = NULL WHERE id = ?1').bind(r.id, b.status, note, s.uid, t).run();
    await log('smile_registration', r.child_id, `${r.first_name} ${r.year}: ${b.status}${note ? ' — ' + note : ''}`);
    return J({ ok: true });
  }
  // Withdrawal: approve (deleted after 14 days) or decline (stays active)
  if ((m = /^\/api\/smile\/admin\/children\/([\w-]+)\/withdraw$/.exec(path)) && method === 'POST') {
    mustLead();
    const b = await h.body(request), c = await db.prepare('SELECT * FROM smile_children WHERE id = ?1').bind(m[1]).first(); if (!c) throw new h.HttpError(404, 'Child not found');
    if (c.status !== 'withdraw_requested') throw bad('There’s no withdrawal request for this child');
    if (b.approve) {
      await db.batch([
        db.prepare("UPDATE smile_children SET status = 'withdrawn', withdrawn_at = ?2, withdrawn_by = ?3, delete_after = ?4, updated_at = ?2 WHERE id = ?1").bind(c.id, t, s.uid, t + GRACE_DAYS * DAY),
        db.prepare("UPDATE smile_registrations SET status = 'withdrawn' WHERE child_id = ?1 AND year >= ?2").bind(c.id, year)
      ]);
    } else await db.prepare("UPDATE smile_children SET status = 'active', withdraw_requested_at = NULL, updated_at = ?2 WHERE id = ?1").bind(c.id, t).run();
    await log('smile_withdraw_' + (b.approve ? 'approved' : 'declined'), c.id, c.first_name + ' ' + c.last_name + (c.withdraw_reason ? ' — ' + c.withdraw_reason : ''));
    return J({ ok: true });
  }
  // Undo an approved withdrawal during the grace period
  if ((m = /^\/api\/smile\/admin\/children\/([\w-]+)\/restore$/.exec(path)) && method === 'POST') {
    mustLead();
    const c = await db.prepare('SELECT * FROM smile_children WHERE id = ?1').bind(m[1]).first(); if (!c || c.status !== 'withdrawn') throw bad('Only a withdrawn child can be restored (within 14 days)');
    await db.prepare("UPDATE smile_children SET status = 'active', withdrawn_at = NULL, withdrawn_by = NULL, delete_after = NULL, withdraw_requested_at = NULL, updated_at = ?2 WHERE id = ?1").bind(c.id, t).run();
    await log('smile_restore', c.id, c.first_name + ' ' + c.last_name);
    return J({ ok: true });
  }
  // Open or close registration (v0.51). Opening needs the published guidelines.
  if (path === '/api/smile/admin/registration' && (method === 'GET' || method === 'PUT')) {
    if (method === 'PUT') {
      mustLead();
      const open = (await h.body(request)).open === true;
      if (open && !(await guidelines())) throw bad('Publish the guidelines first (Guidelines & training), once the organization has approved them.');
      await db.prepare("INSERT INTO settings (center_id, key, value, updated_at, updated_by) VALUES ('mpls', 'smileRegistration', ?1, ?2, ?3) ON CONFLICT(center_id, key) DO UPDATE SET value = ?1, updated_at = ?2, updated_by = ?3")
        .bind(JSON.stringify(open ? 'open' : 'closed'), t, s.uid).run();
      await log('smile_registration_' + (open ? 'open' : 'close'), 'smile');
    }
    return J({ isLead, open: await regOpen(), guidelinesPublished: !!(await guidelines()) });
  }
  // Guidelines and training modules
  if (path === '/api/smile/admin/docs' && method === 'GET') {
    const d = (await db.prepare("SELECT * FROM smile_docs WHERE status != 'retired' ORDER BY kind, sort, version DESC").all()).results;
    return J({ isLead, docs: d.map((x) => ({ id: x.id, kind: x.kind, title: x.title, body: x.body, version: x.version, status: x.status, sort: x.sort, publishedAt: x.published_at, updatedAt: x.updated_at })) });
  }
  if (path === '/api/smile/admin/docs' && method === 'POST') {
    mustLead();
    const b = await h.body(request); if (!['orientation', 'training'].includes(b.kind)) throw bad('Kind: orientation or training');
    const title = txt(b.title, 120); if (!title) throw bad('Title is needed');
    const id = crypto.randomUUID();
    await db.prepare("INSERT INTO smile_docs (id, kind, title, body, version, status, sort, updated_by, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, 1, 'draft', ?5, ?6, ?7, ?7)")
      .bind(id, b.kind, title, txt(b.body, 20000), Number(b.sort) || 100, s.uid, t).run();
    await log('smile_doc_add', id, b.kind + ': ' + title);
    return J({ id }, 201);
  }
  if ((m = /^\/api\/smile\/admin\/docs\/([\w-]+)$/.exec(path)) && method === 'PATCH') {
    mustLead();
    const b = await h.body(request), d = await db.prepare('SELECT * FROM smile_docs WHERE id = ?1').bind(m[1]).first(); if (!d) throw new h.HttpError(404, 'Not found');
    const title = b.title !== undefined ? txt(b.title, 120) : d.title, body = b.body !== undefined ? txt(b.body, 20000) : d.body;
    if (!title) throw bad('Title is needed');
    // Publishing a changed text raises the version: parents agree to the guidelines again, or redo that module this year
    const changed = body !== d.body || title !== d.title;
    let status = b.status || d.status; if (!['draft', 'published', 'retired'].includes(status)) throw bad('Status: draft, published or retired');
    const version = d.status === 'published' && changed ? d.version + 1 : b.status === 'published' && d.status !== 'published' && d.published_at ? d.version + 1 : d.version;
    await db.prepare('UPDATE smile_docs SET title = ?2, body = ?3, status = ?4, version = ?5, sort = COALESCE(?6, sort), published_at = CASE WHEN ?4 = \'published\' AND status != \'published\' THEN ?7 ELSE published_at END, updated_by = ?8, updated_at = ?7 WHERE id = ?1')
      .bind(d.id, title, body, status, version, b.sort === undefined ? null : Number(b.sort) || 100, t, s.uid).run();
    await log('smile_doc_edit', d.id, `${d.kind}: ${title} (${status}, v${version})`);
    return J({ ok: true, version });
  }
  // Events with a children's program (and for which groups)
  if (path === '/api/smile/admin/events' && method === 'GET') {
    const rows = (await db.prepare(`SELECT e.id, e.title, e.starts_at, e.ends_at, e.status, e.children_program, e.children_groups,
      (SELECT COUNT(*) FROM smile_event_children x WHERE x.event_id = e.id AND x.status = 'going') AS kids
      FROM events e WHERE e.ends_at >= ?1 AND e.starts_at <= ?2 AND e.status != 'cancelled' ORDER BY e.starts_at LIMIT 120`).bind(t - 6 * 3600000, t + 120 * DAY).all()).results;
    return J({ events: rows.map((e) => ({ id: e.id, title: e.title, startsAt: e.starts_at, endsAt: e.ends_at, childrenProgram: !!e.children_program, groups: String(e.children_groups || '').split(',').filter(Boolean), children: e.kids })) });
  }
  if ((m = /^\/api\/smile\/admin\/events\/([\w-]+)$/.exec(path)) && method === 'PATCH') {
    const b = await h.body(request), groups = (Array.isArray(b.groups) ? b.groups : GROUP_KEYS).filter((g) => GROUP_KEYS.includes(g));
    if (b.childrenProgram && !groups.length) throw bad('Choose at least one group');
    const r = await db.prepare('UPDATE events SET children_program = ?2, children_groups = ?3 WHERE id = ?1').bind(m[1], b.childrenProgram ? 1 : 0, groups.join(',')).run();
    if (!r.meta || !r.meta.changes) throw new h.HttpError(404, 'Event not found');
    await log('smile_event', m[1], (b.childrenProgram ? 'children’s program: ' + groups.join(', ') : 'no children’s program'));
    return J({ ok: true });
  }
  // Children coming to one event (names, group and an allergy flag; details on the child's page)
  if ((m = /^\/api\/smile\/admin\/events\/([\w-]+)\/children$/.exec(path)) && method === 'GET') {
    const e = await db.prepare('SELECT id, starts_at FROM events WHERE id = ?1').bind(m[1]).first(); if (!e) throw new h.HttpError(404, 'Event not found');
    const rows = (await db.prepare(`SELECT c.*, x.at FROM smile_event_children x JOIN smile_children c ON c.id = x.child_id WHERE x.event_id = ?1 AND x.status = 'going' ORDER BY c.first_name`).bind(e.id).all()).results;
    return J({ children: rows.map((c) => ({ id: c.id, name: c.first_name + ' ' + c.last_name, age: ageAt(c.birth_ym, e.starts_at), group: groupFor(c.birth_ym, e.starts_at, c.group_override), hasNeeds: !!(c.allergies || c.care_needs), photoOk: !!c.photo_ok })) });
  }
  // Children Team members (teachers and helpers) and their groups: the SMiLE Coordinator manages them
  if (path === '/api/smile/admin/team' && method === 'GET') {
    return J({ isLead, team: (await db.prepare('SELECT t.email, t.groups, u.name FROM smile_team t LEFT JOIN users u ON lower(u.email) = t.email GROUP BY t.email ORDER BY t.email').all()).results
      .map((x) => ({ email: x.email, name: x.name || '', groups: String(x.groups || '').split(',').filter(Boolean) })) });
  }
  if ((m = /^\/api\/smile\/admin\/team(?:\/(.+))?$/.exec(path)) && (method === 'POST' || method === 'DELETE')) {
    mustLead();
    const b = method === 'POST' ? await h.body(request) : {};
    const em = (method === 'POST' ? txt(b.email, 120) : decodeURIComponent(m[1] || '')).toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) throw bad('Please enter an email address');
    if (method === 'POST') {
      const groups = (Array.isArray(b.groups) ? b.groups : []).filter((g) => GROUP_KEYS.includes(g)); if (!groups.length) throw bad('Choose at least one group');
      await db.prepare('INSERT INTO smile_team (email, groups, added_by, added_at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(email) DO UPDATE SET groups = ?2').bind(em, groups.join(','), s.email, t).run();
      await log('smile_team_add', em, groups.join(', '));
    } else { await db.prepare('DELETE FROM smile_team WHERE email = ?1').bind(em).run(); await log('smile_team_remove', em, null); }
    return J({ ok: true });
  }
  // Attendance for the program year: each child (70% guide), each program, children not checked out yet
  if (path === '/api/smile/admin/attendance' && method === 'GET') {
    const y = Number(url.searchParams.get('year')) || year;
    const kids = (await db.prepare("SELECT c.* FROM smile_children c JOIN smile_registrations r ON r.child_id = c.id AND r.year = ?1 AND r.status = 'approved' WHERE c.status != 'archived' ORDER BY c.first_name").bind(y).all()).results;
    const att = await attendanceFor(kids, y);
    const evs = (await db.prepare(`SELECT e.id, e.title, e.starts_at, e.ends_at, (SELECT COUNT(*) FROM smile_attendance a WHERE a.event_id = e.id) AS came,
        (SELECT COUNT(*) FROM smile_event_children x WHERE x.event_id = e.id AND x.status = 'going') AS signed,
        (SELECT COUNT(*) FROM smile_attendance a WHERE a.event_id = e.id AND a.checked_out_at IS NULL) AS still_in
      FROM events e WHERE e.children_program = 1 AND e.status != 'cancelled' AND e.starts_at <= ?1 AND e.starts_at > ?2 ORDER BY e.starts_at DESC LIMIT 60`).bind(t, t - 430 * DAY).all()).results
      .filter((e) => programYear(e.starts_at) === y);
    const open = (await db.prepare(`SELECT a.event_id, e.title, e.ends_at, c.id, c.first_name, c.last_name FROM smile_attendance a JOIN events e ON e.id = a.event_id JOIN smile_children c ON c.id = a.child_id
      WHERE a.checked_out_at IS NULL AND e.ends_at < ?1 AND e.ends_at > ?2 ORDER BY e.ends_at DESC`).bind(t, t - 14 * DAY).all()).results;
    return J({ year: y,
      children: kids.map((c) => ({ id: c.id, name: c.first_name + ' ' + c.last_name, group: groupFor(c.birth_ym, t, c.group_override), ...(att[c.id] || { held: 0, present: 0, excused: 0, pct: null }) })),
      events: evs.map((e) => ({ id: e.id, title: e.title, startsAt: e.starts_at, signedUp: e.signed, came: e.came, stillIn: e.ends_at < t ? e.still_in : 0 })),
      notCheckedOut: open.map((x) => ({ eventId: x.event_id, title: x.title, endsAt: x.ends_at, childId: x.id, name: x.first_name + ' ' + x.last_name })) });
  }
  /* ---------- The Light Path ---------- */
  const moveOut = (x, kids) => { const c = kids.find((k) => k.id === x.child_id), p = x.pinned_by && kids.find((k) => k.id === x.pinned_by);
    return { id: x.id, childId: x.child_id, name: c ? c.first_name + ' ' + c.last_name : '', group: c ? groupFor(c.birth_ym, t, c.group_override) : null, from: x.from_level, to: x.to_level, kind: x.kind,
      status: x.status, mentorNote: x.mentor_note, reflection: x.reflection, award: x.award, pinnedBy: x.pinned_by || null, pinnedByName: p ? p.first_name + ' ' + p.last_name : '', decidedAt: x.decided_at }; };
  // Levels and milestones, each child's level and progress, who looks ready, and the ceremony list
  if (path === '/api/smile/admin/path' && method === 'GET') {
    const lv = await levelsAll(), ms = await milestonesAll();
    const kids = (await db.prepare(`SELECT c.*, r.status AS reg FROM smile_children c LEFT JOIN smile_registrations r ON r.child_id = c.id AND r.year = ?1 WHERE c.status = 'active' ORDER BY c.first_name, c.last_name`).bind(year).all()).results;
    const pth = await pathFor(kids), att = await attendanceFor(kids, year);
    const planned = (await db.prepare("SELECT * FROM smile_level_moves WHERE status = 'planned' ORDER BY decided_at").all()).results;
    const byLevel = lv.map((L) => ({ n: L.n, name: L.name, ...Object.fromEntries(GROUP_KEYS.map((g) => [g, kids.filter((c) => c.level === L.n && groupFor(c.birth_ym, t, c.group_override) === g).length])) }));
    return J({ isLead, pillars: PILLARS,
      levels: lv.map((L) => ({ n: L.n, name: L.name, phase: L.phase, idealAge: L.ideal_age, description: L.description,
        milestones: ms.filter((x) => x.level === L.n).map((x) => ({ id: x.id, pillar: x.pillar, text: x.text, sort: x.sort })) })),
      children: kids.map((c) => { const a = ageAt(c.birth_ym, t), p = pth[c.id], pl = planned.find((x) => x.child_id === c.id);
        return { id: c.id, name: c.first_name + ' ' + c.last_name, age: a, group: groupFor(c.birth_ym, t, c.group_override), approved: c.reg === 'approved',
          suggested: a == null ? null : Math.max(1, Math.min(TOP_LEVEL, a - 4)), path: p, attendancePct: att[c.id] ? att[c.id].pct : null, planned: pl ? moveOut(pl, kids) : null }; }),
      ceremony: planned.filter((x) => x.kind === 'ceremony').map((x) => moveOut(x, kids)), byLevel, notSet: kids.filter((c) => !c.level).length });
  }
  if ((m = /^\/api\/smile\/admin\/path\/levels\/(\d+)$/.exec(path)) && method === 'PATCH') {
    mustLead(); const b = await h.body(request), L = await db.prepare('SELECT * FROM smile_levels WHERE n = ?1').bind(Number(m[1])).first(); if (!L) throw new h.HttpError(404, 'Level not found');
    const name = b.name !== undefined ? txt(b.name, 40) : L.name; if (!name) throw bad('A level needs a name');
    await db.prepare('UPDATE smile_levels SET name = ?2, description = ?3, updated_at = ?4 WHERE n = ?1').bind(L.n, name, b.description !== undefined ? txt(b.description, 2000) : L.description, t).run();
    await log('smile_level_edit', String(L.n), name); return J({ ok: true });
  }
  if (path === '/api/smile/admin/path/milestones' && method === 'POST') {
    mustLead(); const b = await h.body(request), level = Number(b.level), text = txt(b.text, 300);
    if (!(level >= 1 && level <= TOP_LEVEL)) throw bad('Choose a level'); if (!PILLAR_KEYS.includes(b.pillar)) throw bad('Pillar: spirit, self, values or seva'); if (!text) throw bad('Write the milestone');
    const n = await db.prepare('SELECT COUNT(*) AS n FROM smile_milestones WHERE level = ?1 AND pillar = ?2').bind(level, b.pillar).first(), id = crypto.randomUUID();
    await db.prepare('INSERT INTO smile_milestones (id, level, pillar, text, sort, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)').bind(id, level, b.pillar, text, n.n, t).run();
    await log('smile_milestone_add', id, level + ' ' + b.pillar + ': ' + text); return J({ ok: true, id }, 201);
  }
  if ((m = /^\/api\/smile\/admin\/path\/milestones\/([\w-]+)$/.exec(path)) && (method === 'PATCH' || method === 'DELETE')) {
    mustLead(); const x = await db.prepare('SELECT * FROM smile_milestones WHERE id = ?1').bind(m[1]).first(); if (!x) throw new h.HttpError(404, 'Milestone not found');
    if (method === 'DELETE') { await db.prepare('UPDATE smile_milestones SET active = 0, updated_at = ?2 WHERE id = ?1').bind(x.id, t).run(); await log('smile_milestone_remove', x.id, x.text); return J({ ok: true }); }
    const b = await h.body(request), text = b.text !== undefined ? txt(b.text, 300) : x.text, pillar = b.pillar !== undefined ? b.pillar : x.pillar;
    if (!text) throw bad('Write the milestone'); if (!PILLAR_KEYS.includes(pillar)) throw bad('Pillar: spirit, self, values or seva');
    await db.prepare('UPDATE smile_milestones SET text = ?2, pillar = ?3, sort = ?4, updated_at = ?5 WHERE id = ?1').bind(x.id, text, pillar, b.sort !== undefined ? Number(b.sort) || 0 : x.sort, t).run();
    return J({ ok: true });
  }
  // A child's starting level (or a correction): set by the SMiLE Coordinator
  if ((m = /^\/api\/smile\/admin\/children\/([\w-]+)\/level$/.exec(path)) && method === 'PUT') {
    mustLead(); const c = await db.prepare("SELECT * FROM smile_children WHERE id = ?1 AND status = 'active'").bind(m[1]).first(); if (!c) throw new h.HttpError(404, 'Child not found');
    const lvl = Number((await h.body(request)).level); if (!(lvl >= 1 && lvl <= TOP_LEVEL)) throw bad('Choose a level from 1 (Spark) to 13 (Sun)');
    if (lvl === c.level) return J({ ok: true });
    await db.batch([
      db.prepare('UPDATE smile_children SET level = ?2, level_since = ?3, updated_at = ?3 WHERE id = ?1').bind(c.id, lvl, t),
      db.prepare("UPDATE smile_level_moves SET status = 'cancelled' WHERE child_id = ?1 AND status = 'planned'").bind(c.id),
      db.prepare("INSERT INTO smile_level_moves (id, child_id, from_level, to_level, kind, status, decided_by, decided_at, done_at) VALUES (?1, ?2, ?3, ?4, 'start', 'done', ?5, ?6, ?6)").bind(crypto.randomUUID(), c.id, c.level || null, lvl, s.uid, t)
    ]);
    await log('smile_level_set', c.id, c.first_name + ' ' + c.last_name + ': ' + (c.level ? c.level + ' → ' : '') + lvl); return J({ ok: true });
  }
  // Move a child up one level after the mentor conversation: at the Diwali ceremony (planned) or now (older starters in levels 1–8, after 4 months)
  if ((m = /^\/api\/smile\/admin\/children\/([\w-]+)\/move$/.exec(path)) && method === 'POST') {
    mustLead(); const c = await db.prepare("SELECT * FROM smile_children WHERE id = ?1 AND status = 'active'").bind(m[1]).first(); if (!c) throw new h.HttpError(404, 'Child not found');
    if (!c.level) throw bad('Set ' + c.first_name + '’s starting level first'); if (c.level >= TOP_LEVEL) throw bad(c.first_name + ' is at Sun, the last level');
    const b = await h.body(request), when = b.when === 'now' ? 'now' : 'ceremony';
    if (await db.prepare("SELECT 1 FROM smile_level_moves WHERE child_id = ?1 AND status = 'planned'").bind(c.id).first()) throw bad(c.first_name + ' is already on the ceremony list');
    const pace = pathPace({ level: c.level, levelSince: c.level_since, age: ageAt(c.birth_ym, t), done: 0, total: 0, t });
    if (when === 'now' && !pace.canMoveNow) throw bad('Moving up before the ceremony is for older starters in levels 1–8, after at least 4 months at their level');
    const id = crypto.randomUUID(), award = ['pin', 'pendant', 'card'].includes(b.award) ? b.award : '';
    const ops = [db.prepare(`INSERT INTO smile_level_moves (id, child_id, from_level, to_level, kind, status, mentor_note, reflection, award, decided_by, decided_at, done_at)
      VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)`).bind(id, c.id, c.level, c.level + 1, when, when === 'now' ? 'done' : 'planned', txt(b.mentorNote, 1000), txt(b.reflection, 1000), award, s.uid, t, when === 'now' ? t : null)];
    if (when === 'now') ops.push(db.prepare('UPDATE smile_children SET level = ?2, level_since = ?3, updated_at = ?3 WHERE id = ?1').bind(c.id, c.level + 1, t));
    await db.batch(ops);
    await log('smile_level_move', c.id, c.first_name + ' ' + c.last_name + ': ' + c.level + ' → ' + (c.level + 1) + (when === 'now' ? ' (now)' : ' (at the ceremony)'));
    return J({ ok: true, id }, 201);
  }
  // A planned move: the award and "passing the light" (an Illuminate child, levels 9–13, pins a Kindle child, levels 1–4); or take it off the list
  if ((m = /^\/api\/smile\/admin\/moves\/([\w-]+)$/.exec(path)) && (method === 'PATCH' || method === 'DELETE')) {
    mustLead(); const x = await db.prepare("SELECT * FROM smile_level_moves WHERE id = ?1 AND status = 'planned'").bind(m[1]).first(); if (!x) throw new h.HttpError(404, 'Not on the ceremony list');
    if (method === 'DELETE') { await db.prepare("UPDATE smile_level_moves SET status = 'cancelled' WHERE id = ?1").bind(x.id).run(); await log('smile_level_move_cancel', x.child_id, null); return J({ ok: true }); }
    const b = await h.body(request), sets = [], vals = [];
    if (b.award !== undefined) { if (!['', 'pin', 'pendant', 'card'].includes(b.award)) throw bad('Award: pin, pendant or card'); sets.push('award'); vals.push(b.award); }
    if (b.mentorNote !== undefined) { sets.push('mentor_note'); vals.push(txt(b.mentorNote, 1000)); }
    if (b.reflection !== undefined) { sets.push('reflection'); vals.push(txt(b.reflection, 1000)); }
    if (b.pinnedBy !== undefined) {
      if (b.pinnedBy) {
        if (x.to_level > 4) throw bad('Passing the light is for children moving within Kindle (levels 1–4)');
        const p = await db.prepare("SELECT level FROM smile_children WHERE id = ?1 AND status = 'active'").bind(b.pinnedBy).first();
        if (!p || !(p.level >= 9)) throw bad('Choose an Illuminate child (levels 9–13) to pass the light');
      }
      sets.push('pinned_by'); vals.push(b.pinnedBy || null);
    }
    if (sets.length) await db.prepare(`UPDATE smile_level_moves SET ${sets.map((k, i) => k + ' = ?' + (i + 2)).join(', ')} WHERE id = ?1`).bind(x.id, ...vals).run();
    return J({ ok: true });
  }
  // The Diwali ceremony was held: everyone on the list moves up together
  if (path === '/api/smile/admin/ceremony' && method === 'POST') {
    mustLead();
    const list = (await db.prepare("SELECT x.*, c.level AS cur FROM smile_level_moves x JOIN smile_children c ON c.id = x.child_id WHERE x.status = 'planned' AND x.kind = 'ceremony' AND c.status = 'active'").all()).results;
    const ops = [];
    for (const x of list) {
      if (x.cur !== x.from_level) { ops.push(db.prepare("UPDATE smile_level_moves SET status = 'cancelled' WHERE id = ?1").bind(x.id)); continue; }
      ops.push(db.prepare("UPDATE smile_level_moves SET status = 'done', done_at = ?2 WHERE id = ?1").bind(x.id, t), db.prepare('UPDATE smile_children SET level = ?2, level_since = ?3, updated_at = ?3 WHERE id = ?1').bind(x.child_id, x.to_level, t));
    }
    if (ops.length) await db.batch(ops);
    const moved = list.filter((x) => x.cur === x.from_level).length;
    await log('smile_ceremony', String(yearOf(t)), moved + ' moved up'); return J({ ok: true, moved });
  }
  // SMiLE Coordinators (owner and admins appoint them)
  if (path === '/api/smile/admin/coordinators' && method === 'GET') {
    return J({ isLead, isAdmin, coordinators: (await db.prepare("SELECT c.email, c.role, c.added_by AS addedBy, u.name FROM smile_coordinators c LEFT JOIN users u ON lower(u.email) = c.email GROUP BY c.email ORDER BY c.role DESC, c.email").all()).results });
  }
  if ((m = /^\/api\/smile\/admin\/coordinators(?:\/(.+))?$/.exec(path)) && (method === 'POST' || method === 'DELETE')) {
    // Admins appoint SMiLE Coordinators (lead) and Assistants; a SMiLE Coordinator appoints and removes Assistants
    mustLead();
    const b = method === 'POST' ? await h.body(request) : {};
    const em = (method === 'POST' ? txt(b.email, 120) : decodeURIComponent(m[1] || '')).toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) throw bad('Please enter an email address');
    const role = method === 'POST' ? (b.role === 'assistant' ? 'assistant' : 'lead') : null;
    const cur = await db.prepare('SELECT role FROM smile_coordinators WHERE email = ?1').bind(em).first();
    if (!isAdmin && (role === 'lead' || (cur && cur.role === 'lead'))) throw new h.HttpError(403, 'Only the Super Admin and admins appoint or remove SMiLE Coordinators; you can add SMiLE Assistants');
    if (method === 'POST') await db.prepare('INSERT INTO smile_coordinators (email, added_by, added_at, role) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(email) DO UPDATE SET role = ?4').bind(em, s.email, t, role).run();
    else await db.prepare('DELETE FROM smile_coordinators WHERE email = ?1').bind(em).run();
    await log(method === 'POST' ? 'smile_coordinator_add' : 'smile_coordinator_remove', em, role);
    return J({ ok: true });
  }
  throw new h.HttpError(404, 'Not found');
}

// Housekeeping (runs with SMiLE requests and the weekly cron): delete children 14 days after an approved withdrawal;
// archive children with no registration or event for 12 months (health and care details cleared).
export async function tidy(db, t) {
  const gone = (await db.prepare("SELECT id FROM smile_children WHERE status = 'withdrawn' AND delete_after <= ?1").bind(t).all().catch(() => ({ results: [] }))).results;
  for (const c of gone) {
    await db.batch([
      db.prepare('DELETE FROM smile_event_children WHERE child_id = ?1').bind(c.id),
      db.prepare('DELETE FROM smile_attendance WHERE child_id = ?1').bind(c.id),
      db.prepare('DELETE FROM smile_child_milestones WHERE child_id = ?1').bind(c.id),
      db.prepare('DELETE FROM smile_level_moves WHERE child_id = ?1').bind(c.id),
      db.prepare('DELETE FROM smile_registrations WHERE child_id = ?1').bind(c.id),
      db.prepare('DELETE FROM smile_children WHERE id = ?1').bind(c.id)
    ]);
  }
  await db.prepare(`UPDATE smile_children SET status = 'archived', allergies = '', care_needs = '', teacher_notes = '', teen_email = NULL, teen_user_id = NULL, updated_at = ?1
    WHERE status = 'active' AND COALESCE(last_active_at, created_at) < ?2`).bind(t, t - ARCHIVE_DAYS * DAY).run().catch(() => {});
}
