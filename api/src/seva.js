/* Seva Portal, phase 1: teams and people (v0.27). Spec: project doc SOSMN-SEVA.md.
 *
 * Who can do what
 *   Owner / admins ........ everything, and appoint Seva Coordinators
 *   Seva Coordinator ...... runs the portal: satsangs, teams, team coordinators, exceptions to the 3/5 rule, everyone's seva
 *   Team coordinator (TC) . their own team: invitations, temporary helpers, role names, requirements, removing members (with a note)
 *   Member (TM) / helper .. sees their teams and team-mates' names; accepts or declines invitations; "I'd like to help"
 * Rules: up to 3 teams as a member (TC counts), 5 in all with temporary-helper spots, unless an exception is set.
 * Every change is recorded in Activity (admin_log).
 */
const DAY = 86400000;
const INVITE_DAYS = 30, HELPER_DAYS = 30;
const ADMIN = ['owner', 'admin'];
// Requirements ticked per member: adults (or a parent's OK), and each named training of the team (renewed every N months).
// "Initiates only" is a team setting checked by the server; background checks aren't part of the process yet.
const REQS = { adult: 'Adults only (or a parent’s OK)' };
const OPEN = ['open', 'invite', 'full'];
const EVERY = ['daily', 'weekly', 'monthly', 'quarterly', 'yearly'];
// Status for seva: New seeker → Helper only; Satsangi (approved) → member of teams and roles that aren't initiate-only;
// Initiate (confirmed by a Comms Admin) → any team. A self-declared initiate who isn't confirmed yet counts as a New seeker.
export function sevaStatus(u) {
  if (!u) return 'guest';
  if (u.category === 'initiate' && u.initiate_confirmed_at && !u.initiate_revoked_at) return 'initiate';
  if (u.category === 'friend') return 'satsangi';
  return 'seeker';
}
const STATUS_NAME = { seeker: 'a New seeker', satsangi: 'a Satsangi', initiate: 'an Initiate' };
const KINDS = ['inreach', 'outreach', 'team'];

const txt = (v, max) => String(v == null ? '' : v).replace(/\r\n/g, '\n').trim().slice(0, max);
const first = (n) => String(n || '').trim().split(/\s+/)[0] || '';
const maskEmail = (e) => { const m = /^([^@]{1,2})[^@]*(@.+)$/.exec(e || ''); return m ? m[1] + '…' + m[2] : ''; };
const slug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'team';
const J2 = (s) => { try { return JSON.parse(s || ''); } catch { return null; } };

export async function sevaRoutes(request, env, path, url, J, h) {
  if (!path.startsWith('/api/seva')) return null;
  const db = env.DB, method = request.method, bad = h.bad, t = h.now();
  const s = await h.requireUser(request, env);
  s.role = await h.roleOf(env, s.email);
  const isAdmin = ADMIN.includes(s.role);
  const isCoord = isAdmin || !!(await db.prepare('SELECT 1 FROM seva_coordinators WHERE email = ?1').bind(String(s.email || '').toLowerCase()).first());
  const deny = (msg) => { throw new h.HttpError(403, msg || 'Only the team coordinator or the Seva Coordinator can do that'); };
  let m;

  /* ---------- helpers ---------- */
  const team = async (id) => { const r = await db.prepare('SELECT * FROM seva_teams WHERE id = ?1').bind(id).first(); if (!r) throw new h.HttpError(404, 'Team not found'); return r; };
  const memberRow = (tid, uid) => db.prepare('SELECT * FROM seva_members WHERE team_id = ?1 AND user_id = ?2').bind(tid, uid).first();
  // Active on a team: not removed, and a temporary-helper spot that hasn't ended. p = table prefix, e.g. 'm.'
  const act = (p = '') => `${p}status = 'active' AND (${p}role != 'th' OR ${p}until IS NULL OR ${p}until > ${t})`;
  const activeSql = act();
  const isTC = async (tid) => !!(await db.prepare(`SELECT 1 FROM seva_members WHERE team_id = ?1 AND user_id = ?2 AND role = 'tc' AND ${activeSql}`).bind(tid, s.uid).first());
  const canManage = async (tid) => isCoord || (await isTC(tid));
  const mustManage = async (tid) => { if (!(await canManage(tid))) deny(); };
  const limitsOf = async (uid) => {
    const l = await db.prepare('SELECT max_member, max_total, note FROM seva_limits WHERE user_id = ?1').bind(uid).first();
    const c = await db.prepare(`SELECT SUM(CASE WHEN role IN ('tc','tm') THEN 1 ELSE 0 END) AS member, COUNT(*) AS total FROM seva_members WHERE user_id = ?1 AND ${activeSql}`).bind(uid).first();
    return { member: c.member || 0, total: c.total || 0, maxMember: l ? l.max_member : 3, maxTotal: l ? l.max_total : 5, exception: l ? l.note : '' };
  };
  // Is there room for this person on one more team (in this role)? Changing role on a team they're already on doesn't count again.
  const checkRoom = async (uid, tid, role, who) => {
    const cur = await memberRow(tid, uid), L = await limitsOf(uid);
    const already = cur && cur.status === 'active' && (cur.role !== 'th' || !cur.until || cur.until > t);
    const name = who || 'This person';
    if (already) { if (role !== 'th' && cur.role === 'th' && L.member + 1 > L.maxMember) throw bad(`${name} is already a member of ${L.member} teams (the most is ${L.maxMember}). The Seva Coordinator can make an exception.`); return; }
    if (role !== 'th' && L.member + 1 > L.maxMember) throw bad(`${name} is already a member of ${L.member} teams (the most is ${L.maxMember}). The Seva Coordinator can make an exception.`);
    if (L.total + 1 > L.maxTotal) throw bad(`${name} already helps ${L.total} teams (the most is ${L.maxTotal}, counting temporary help). The Seva Coordinator can make an exception.`);
  };
  // start: the day they start in the role (YYYY-MM-DD; past or future), empty = today. Re-joining after leaving asks them to accept again.
  const join = async (tid, uid, role, roleName, until, by, start) => {
    await db.batch([
      db.prepare(`INSERT INTO seva_members (team_id, user_id, role, role_name, status, until, joined_at, added_by, start_date) VALUES (?1, ?2, ?3, ?4, 'active', ?5, ?6, ?7, ?8)
        ON CONFLICT(team_id, user_id) DO UPDATE SET role = ?3, role_name = CASE WHEN ?4 != '' THEN ?4 ELSE role_name END, status = 'active', until = ?5,
          accepted_at = CASE WHEN status = 'active' THEN accepted_at ELSE NULL END, start_date = CASE WHEN status = 'active' THEN COALESCE(?8, start_date) ELSE ?8 END,
          joined_at = CASE WHEN status = 'active' THEN joined_at ELSE ?6 END, added_by = ?7, removed_at = NULL, removed_by = NULL, removed_note = NULL`).bind(tid, uid, role, roleName || '', until || null, t, by, start || null),
      db.prepare('UPDATE users SET sevadar = 1 WHERE id = ?1').bind(uid),   // stays on after leaving a team, until removed from all seva
      db.prepare('DELETE FROM seva_interest WHERE team_id = ?1 AND user_id = ?2').bind(tid, uid)
    ]);
  };
  const startOk = (v) => { if (v === undefined || v === null || v === '') return null; v = String(v); if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || isNaN(Date.parse(v))) throw bad('Start date: choose a date'); return v; };
  const userOf = async (uid) => { const u = await h.loadUser(db, uid); if (!u) throw new h.HttpError(404, 'Person not found'); return u; };
  const teamOut = (r, extra) => ({ id: r.id, name: r.name, satsangId: r.satsang_id || null, kind: r.kind, description: r.description, requirements: J2(r.requirements) || [],
    trainings: J2(r.trainings) || [], initiateOnly: !!r.initiate_only, openStatus: r.open_status || 'open',
    active: !!r.active, priority: r.priority, ...(extra || {}) });
  // v0.51: links to the documents only go to people who are on the team now, and to those who manage it
  const folderOut = (r) => ({ folderUrl: r.folder_url || '' });
  const roleOut = (r) => ({ id: r.id, teamId: r.team_id, name: r.name, description: r.description, minStatus: r.min_status, tcOnly: !!r.tc_only, needed: r.needed, openSignup: !!r.open_signup, priority: r.priority });
  const tplOut = (r) => ({ id: r.id, teamId: r.team_id, kind: r.kind, title: r.title, description: r.description, minutes: r.minutes, people: r.people, roleId: r.role_id || null,
    seriesId: r.series_id || null, offsetMin: r.offset_min, every: r.every || null, startDate: r.start_date || null, endDate: r.end_date || null, active: !!r.active });
  const rootFolder = async () => { const r = await db.prepare("SELECT value FROM settings WHERE center_id = 'mpls' AND key = 'sevaRootFolder'").first().catch(() => null); return (r && J2(r.value)) || ''; };
  const mustCoord = () => { if (!isCoord) deny('Only the Seva Coordinator can do that (admin site → Seva)'); };
  // Can this person be on this team in this role? Throws a clear message; the Seva Coordinator can override with a reason.
  const checkEligible = async (u, tm, role, jobRoleName, override) => {
    const st = sevaStatus(u), name = u.name || 'This person';
    let why = '';
    if (role !== 'th' && st === 'seeker') why = `${name} is ${STATUS_NAME[st]}, so they can help as a Helper but can’t be a team member yet (a Comms Admin approves Satsangi status).`;
    else if (tm.initiate_only && st !== 'initiate') why = `${tm.name} is for initiates only, and ${name} isn’t a confirmed initiate.`;
    else if (role !== 'th' && jobRoleName) {
      const jr = await db.prepare('SELECT min_status, tc_only FROM seva_roles WHERE team_id = ?1 AND name = ?2').bind(tm.id, jobRoleName).first();
      if (jr && jr.tc_only && role !== 'tc') why = `The ${jobRoleName} role is for team coordinators only. Make ${name} a coordinator first.`;
      else if (jr && jr.min_status === 'initiate' && st !== 'initiate') why = `The ${jobRoleName} role is for initiates, and ${name} isn’t a confirmed initiate.`;
    }
    if (!why) return '';
    if (override && isCoord) return why;   // allowed, recorded in Activity with the reason
    throw bad(why + (isCoord ? ' To make an exception, add a reason.' : ''));
  };
  const inviteState = (r) => (r.status === 'open' && r.expires_at < t ? 'expired' : r.status);
  const log = (action, target, detail) => h.logAdmin(env, s, action, target, detail);
  // Tasks: an assigned task shows Overdue 7 days after its date and Not done after 30 (the coordinator can still confirm it)
  const today = h.centerDay(t), dayAdd = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const stateOf = (p, date) => p.status !== 'assigned' ? p.status : date < dayAdd(today, -30) ? 'not_done' : date < dayAdd(today, -7) ? 'overdue' : 'assigned';
  const tasksOf = async (tid, manage) => {
    const from = dayAdd(today, -45);
    const rows = (await db.prepare(`SELECT * FROM seva_tasks WHERE team_id = ?1 AND status = 'open' AND (task_date >= ?2 OR id IN (SELECT task_id FROM seva_task_people WHERE status IN ('assigned','done')))
      ORDER BY task_date, task_time LIMIT 200`).bind(tid, from).all()).results;
    if (!rows.length) return [];
    const ppl = (await db.prepare(`SELECT p.*, u.name FROM seva_task_people p JOIN users u ON u.id = p.user_id WHERE p.task_id IN (${rows.map((_, i) => '?' + (i + 1)).join(',')}) ORDER BY u.name`)
      .bind(...rows.map((x) => x.id)).all()).results;
    return rows.map((x) => ({ id: x.id, title: x.title, description: x.description, date: x.task_date, time: x.task_time || '', minutes: x.minutes, people: x.people, roleId: x.role_id || null, templateId: x.template_id || null,
      assigned: ppl.filter((p) => p.task_id === x.id).map((p) => ({ userId: (manage || p.user_id === s.uid) ? p.user_id : undefined, name: p.name, mine: p.user_id === s.uid,
        status: stateOf(p, x.task_date), minutes: p.minutes, note: (manage || p.user_id === s.uid) ? p.note : undefined })) }));
  };
  const taskRow = async (id) => { const x = await db.prepare('SELECT * FROM seva_tasks WHERE id = ?1').bind(id).first(); if (!x) throw new h.HttpError(404, 'Task not found'); return x; };
  const onTeamNow = async (tid, uid) => !!(await db.prepare(`SELECT 1 FROM seva_members WHERE team_id = ?1 AND user_id = ?2 AND ${activeSql}`).bind(tid, uid).first());

  /* ---------- me ---------- */
  if (path === '/api/seva/me' && method === 'GET') {
    const mine = (await db.prepare(`SELECT m.*, t.name, t.kind, t.satsang_id, t.description, t.requirements, t.trainings, t.initiate_only FROM seva_members m JOIN seva_teams t ON t.id = m.team_id
      WHERE m.user_id = ?1 AND ${act('m.')} ORDER BY t.priority, t.name`).bind(s.uid).all()).results;
    const roleDesc = mine.length ? (await db.prepare(`SELECT team_id, name, description FROM seva_roles WHERE team_id IN (${mine.map((_, i) => '?' + (i + 1)).join(',')})`).bind(...mine.map((x) => x.team_id)).all()).results : [];
    const me = await h.loadUser(db, s.uid);
    const inv = (await db.prepare(`SELECT i.*, t.name AS team_name, u.name AS by_name FROM seva_invites i JOIN seva_teams t ON t.id = i.team_id LEFT JOIN users u ON u.id = i.created_by
      WHERE i.status = 'open' AND i.expires_at > ?3 AND (i.user_id = ?1 OR lower(i.email) = ?2) ORDER BY i.created_at DESC`).bind(s.uid, String(s.email || '').toLowerCase(), t).all()).results;
    const interest = (await db.prepare('SELECT team_id FROM seva_interest WHERE user_id = ?1').bind(s.uid).all()).results.map((r) => r.team_id);
    const myTasks = (await db.prepare(`SELECT x.*, p.status AS pstatus, p.minutes AS pmin, p.note, tm.name AS team_name FROM seva_task_people p JOIN seva_tasks x ON x.id = p.task_id JOIN seva_teams tm ON tm.id = x.team_id
      WHERE p.user_id = ?1 AND x.status = 'open' AND (p.status IN ('assigned','done') OR x.task_date >= ?2) ORDER BY x.task_date, x.task_time LIMIT 100`).bind(s.uid, dayAdd(today, -14)).all()).results;
    return J({
      tasks: myTasks.map((x) => ({ id: x.id, teamId: x.team_id, teamName: x.team_name, title: x.title, description: x.description, date: x.task_date, time: x.task_time || '', minutes: x.minutes,
        status: stateOf({ status: x.pstatus }, x.task_date), myMinutes: x.pmin, note: x.note })),
      name: me ? me.name : '', isAdmin, isCoordinator: isCoord, sevadar: !!(me && me.sevadar),
      teams: mine.map((r) => ({ id: r.team_id, name: r.name, kind: r.kind, satsangId: r.satsang_id || null, role: r.role, roleName: r.role_name, until: r.until || null, joinedAt: r.joined_at,
        startDate: r.start_date || h.centerDay(r.joined_at), acceptedAt: r.accepted_at || null,
        // What they're asked to read before accepting
        description: r.description || '', requirements: J2(r.requirements) || [], trainings: J2(r.trainings) || [], initiateOnly: !!r.initiate_only,
        roleDescription: (roleDesc.find((x) => x.team_id === r.team_id && x.name === r.role_name) || {}).description || '' })),
      invites: inv.map((r) => ({ token: r.id, teamId: r.team_id, teamName: r.team_name, roleName: r.role_name, from: first(r.by_name), expiresAt: r.expires_at })),
      interest, limits: await limitsOf(s.uid)
    });
  }

  /* ---------- accepting a seva role (the person, in the portal) ---------- */
  if ((m = /^\/api\/seva\/teams\/([\w-]+)\/accept$/.exec(path)) && method === 'POST') {
    const r = await team(m[1]), cur = await memberRow(r.id, s.uid);
    if (!cur || cur.status !== 'active') throw new h.HttpError(404, 'You’re not on this team');
    if (!cur.accepted_at) await db.prepare('UPDATE seva_members SET accepted_at = ?3 WHERE team_id = ?1 AND user_id = ?2').bind(r.id, s.uid, t).run();
    return J({ ok: true, acceptedAt: cur.accepted_at || t });
  }

  /* ---------- the Seva Coordinator adds someone by email who hasn't signed in yet ---------- */
  if (path === '/api/seva/people' && method === 'POST') {
    mustCoord();
    const b = await h.body(request), name = txt(b.name, 80);
    if (!name) throw bad('Please enter their name');
    const had = await db.prepare('SELECT id FROM users WHERE lower(email) = ?1 LIMIT 1').bind(String(b.email || '').trim().toLowerCase()).first();
    const uid = await h.personByEmail(db, b.email, name);
    const u = await userOf(uid);
    if (!had) await log('people_add', '1', u.email + ' (from Seva)');
    return J({ ok: true, person: { userId: u.id, name: u.name, email: u.email, signedIn: u.provider !== 'manual', initiate: u.category === 'initiate', teams: 0 }, added: !had }, had ? 200 : 201);
  }

  /* ---------- tasks (team coordinators in the portal) ---------- */
  const dateOk = (v) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) || isNaN(Date.parse(v))) throw bad('Choose the date'); return v; };
  if ((m = /^\/api\/seva\/teams\/([\w-]+)\/tasks$/.exec(path)) && method === 'POST') {
    const r = await team(m[1]); await mustManage(r.id);
    const b = await h.body(request);
    const tpl = b.templateId ? await db.prepare('SELECT * FROM seva_task_templates WHERE id = ?1 AND team_id = ?2').bind(String(b.templateId), r.id).first() : null;
    if (b.templateId && !tpl) throw bad('Unknown typical task for this team');
    const title = txt(b.title !== undefined ? b.title : tpl && tpl.title, 120); if (!title) throw bad('Give the task a name');
    const minutes = Math.round(Number(b.minutes !== undefined ? b.minutes : tpl ? tpl.minutes : 60));
    if (!(minutes >= 5 && minutes <= 24 * 60)) throw bad('Estimated time: between 5 minutes and 24 hours');
    const people = Math.max(1, Math.min(100, Math.round(Number(b.people !== undefined ? b.people : tpl ? tpl.people : 1)) || 1));
    const roleId = (b.roleId !== undefined ? b.roleId : tpl && tpl.role_id) || null;
    if (roleId && !(await db.prepare('SELECT 1 FROM seva_roles WHERE id = ?1 AND team_id = ?2').bind(roleId, r.id).first())) throw bad('Unknown job role for this team');
    const time = txt(b.time, 5); if (time && !/^\d{2}:\d{2}$/.test(time)) throw bad('Time is HH:MM');
    const id = 'st-' + crypto.randomUUID().slice(0, 12);
    const assign = [...new Set((Array.isArray(b.assign) ? b.assign : []).map(String))].slice(0, 100);
    for (const uid of assign) if (!(await onTeamNow(r.id, uid))) throw bad('Everyone assigned must be on the team (a member, coordinator or current helper)');
    await db.batch([db.prepare(`INSERT INTO seva_tasks (id, team_id, template_id, title, description, task_date, task_time, minutes, people, role_id, created_by, created_at, updated_at)
      VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?12)`).bind(id, r.id, tpl ? tpl.id : null, title, txt(b.description !== undefined ? b.description : tpl && tpl.description, 1000), dateOk(b.date), time || null, minutes, people, roleId, s.uid, t)]
      .concat(assign.map((uid) => db.prepare('INSERT INTO seva_task_people (task_id, user_id, assigned_by, assigned_at) VALUES (?1, ?2, ?3, ?4)').bind(id, uid, s.uid, t))));
    await log('seva_tasks_add', r.id, title + ' · ' + b.date + (assign.length ? ' · ' + assign.length + ' assigned' : ''));
    return J({ ok: true, id }, 201);
  }
  if ((m = /^\/api\/seva\/tasks\/([\w-]+)$/.exec(path)) && method === 'PATCH') {
    const x = await taskRow(m[1]); await mustManage(x.team_id);
    const b = await h.body(request), o = {};
    if (b.title !== undefined) { o.title = txt(b.title, 120); if (!o.title) throw bad('Give the task a name'); }
    if (b.description !== undefined) o.description = txt(b.description, 1000);
    if (b.date !== undefined) o.task_date = dateOk(b.date);
    if (b.time !== undefined) { o.task_time = txt(b.time, 5) || null; if (o.task_time && !/^\d{2}:\d{2}$/.test(o.task_time)) throw bad('Time is HH:MM'); }
    if (b.minutes !== undefined) { o.minutes = Math.round(Number(b.minutes)); if (!(o.minutes >= 5 && o.minutes <= 24 * 60)) throw bad('Estimated time: between 5 minutes and 24 hours'); }
    if (b.people !== undefined) o.people = Math.max(1, Math.min(100, Math.round(Number(b.people)) || 1));
    if (b.status !== undefined) { if (!['open', 'cancelled'].includes(b.status)) throw bad('Status: open or cancelled'); o.status = b.status; }
    o.updated_at = t;
    const k = Object.keys(o);
    await db.prepare(`UPDATE seva_tasks SET ${k.map((y, i) => y + ' = ?' + (i + 2)).join(', ')} WHERE id = ?1`).bind(x.id, ...k.map((y) => o[y])).run();
    await log(o.status === 'cancelled' ? 'seva_tasks_cancel' : 'seva_tasks_edit', x.team_id, o.title || x.title);
    return J({ ok: true });
  }
  // Assign someone (team coordinator), or take them off a task
  if ((m = /^\/api\/seva\/tasks\/([\w-]+)\/people(?:\/([^/]+))?$/.exec(path)) && (method === 'POST' || method === 'DELETE')) {
    const x = await taskRow(m[1]); await mustManage(x.team_id);
    const uid = method === 'POST' ? String((await h.body(request)).userId || '') : decodeURIComponent(m[2] || '');
    const u = await userOf(uid);
    if (method === 'POST') {
      if (!(await onTeamNow(x.team_id, uid))) throw bad(`${u.name} isn’t on this team. The Seva Coordinator can add them (or add them as a helper).`);
      await db.prepare('INSERT OR IGNORE INTO seva_task_people (task_id, user_id, assigned_by, assigned_at) VALUES (?1, ?2, ?3, ?4)').bind(x.id, uid, s.uid, t).run();
      await log('seva_task_assign', x.team_id, x.title + ' → ' + u.name);
    } else {
      const p = await db.prepare('SELECT status FROM seva_task_people WHERE task_id = ?1 AND user_id = ?2').bind(x.id, uid).first();
      if (p && p.status === 'confirmed') throw bad('This is confirmed already, so it stays.');
      await db.prepare('DELETE FROM seva_task_people WHERE task_id = ?1 AND user_id = ?2').bind(x.id, uid).run();
      await log('seva_task_unassign', x.team_id, x.title + ' · ' + u.name);
    }
    return J({ ok: true });
  }
  // The person marks their task done (with the time spent and a note), or undoes it
  if ((m = /^\/api\/seva\/tasks\/([\w-]+)\/done$/.exec(path)) && method === 'POST') {
    const x = await taskRow(m[1]), b = await h.body(request);
    const p = await db.prepare('SELECT * FROM seva_task_people WHERE task_id = ?1 AND user_id = ?2').bind(x.id, s.uid).first();
    if (!p) throw new h.HttpError(403, 'This task isn’t assigned to you');
    if (p.status === 'confirmed') throw bad('Your coordinator has already confirmed this one. Thank you!');
    if (b.undo) await db.prepare("UPDATE seva_task_people SET status = 'assigned', done_at = NULL WHERE task_id = ?1 AND user_id = ?2").bind(x.id, s.uid).run();
    else {
      const mins = b.minutes === undefined || b.minutes === '' ? x.minutes : Math.round(Number(b.minutes));
      if (!(mins >= 1 && mins <= 24 * 60)) throw bad('Time spent: between 1 minute and 24 hours');
      await db.prepare("UPDATE seva_task_people SET status = 'done', minutes = ?3, note = ?4, done_at = ?5 WHERE task_id = ?1 AND user_id = ?2").bind(x.id, s.uid, mins, txt(b.note, 500), t).run();
    }
    return J({ ok: true });
  }
  // The team coordinator confirms (hours count) or closes it as not done
  if ((m = /^\/api\/seva\/tasks\/([\w-]+)\/confirm$/.exec(path)) && method === 'POST') {
    const x = await taskRow(m[1]); await mustManage(x.team_id);
    const b = await h.body(request), uid = String(b.userId || '');
    const p = await db.prepare('SELECT * FROM seva_task_people WHERE task_id = ?1 AND user_id = ?2').bind(x.id, uid).first();
    if (!p) throw bad('That person isn’t on this task');
    const u = await userOf(uid);
    if (b.done === false) {
      await db.prepare("UPDATE seva_task_people SET status = 'not_done', minutes = 0, confirmed_by = ?3, confirmed_at = ?4 WHERE task_id = ?1 AND user_id = ?2").bind(x.id, uid, s.uid, t).run();
      await log('seva_task_notdone', x.team_id, x.title + ' · ' + u.name);
    } else {
      const mins = b.minutes === undefined || b.minutes === '' ? (p.minutes || x.minutes) : Math.round(Number(b.minutes));
      if (!(mins >= 1 && mins <= 24 * 60)) throw bad('Time: between 1 minute and 24 hours');
      await db.prepare("UPDATE seva_task_people SET status = 'confirmed', minutes = ?3, done_at = COALESCE(done_at, ?5), confirmed_by = ?4, confirmed_at = ?5 WHERE task_id = ?1 AND user_id = ?2").bind(x.id, uid, mins, s.uid, t).run();
      await log('seva_task_confirm', x.team_id, x.title + ' · ' + u.name + ' · ' + mins + ' min');
    }
    return J({ ok: true });
  }

  /* ---------- browse ---------- */
  if (path === '/api/seva/teams' && method === 'GET') {
    const all = isCoord && url.searchParams.get('all') === '1';
    const meU = await h.loadUser(db, s.uid), myStatus = sevaStatus(meU);
    const mineIds = (await db.prepare(`SELECT team_id FROM seva_members WHERE user_id = ?1 AND ${activeSql}`).bind(s.uid).all()).results.map((r) => r.team_id);
    const teams = (await db.prepare(`SELECT * FROM seva_teams ${all ? '' : 'WHERE active = 1'} ORDER BY priority, name`).all()).results
      .filter((r) => isCoord || !r.initiate_only || myStatus === 'initiate' || mineIds.includes(r.id));   // initiate-only teams: only initiates see them
    const sat = (await db.prepare(`SELECT * FROM seva_satsangs ${all ? '' : 'WHERE active = 1'} ORDER BY priority, name`).all()).results;
    const tcs = (await db.prepare(`SELECT m.team_id, u.name FROM seva_members m JOIN users u ON u.id = m.user_id WHERE m.role = 'tc' AND m.status = 'active' ORDER BY u.name`).all()).results;
    const counts = (await db.prepare(`SELECT team_id, COUNT(*) AS n FROM seva_members WHERE ${activeSql} GROUP BY team_id`).all()).results;
    const interest = isCoord ? (await db.prepare('SELECT team_id, COUNT(*) AS n FROM seva_interest GROUP BY team_id').all()).results : [];
    return J({
      status: myStatus, ...(isCoord ? { rootFolder: await rootFolder() } : {}),
      satsangs: sat.map((r) => ({ id: r.id, name: r.name, priority: r.priority, active: !!r.active })),
      teams: teams.map((r) => teamOut(r, { ...(isCoord ? folderOut(r) : {}), coordinators: tcs.filter((x) => x.team_id === r.id).map((x) => x.name), members: (counts.find((x) => x.team_id === r.id) || {}).n || 0,
        interested: isCoord ? (interest.find((x) => x.team_id === r.id) || {}).n || 0 : undefined }))
    });
  }

  /* ---------- one team ---------- */
  if ((m = /^\/api\/seva\/teams\/([\w-]+)$/.exec(path)) && method === 'GET') {
    const r = await team(m[1]), manage = await canManage(r.id);
    const mine = await memberRow(r.id, s.uid), onTeam = !!(mine && mine.status === 'active');
    if (r.initiate_only && !manage && !onTeam && sevaStatus(await h.loadUser(db, s.uid)) !== 'initiate') throw new h.HttpError(404, 'Team not found');
    const rows = (await db.prepare(`SELECT m.*, u.name, u.email, u.phone, u.category, u.provider FROM seva_members m JOIN users u ON u.id = m.user_id WHERE m.team_id = ?1 ORDER BY CASE m.role WHEN 'tc' THEN 0 WHEN 'tm' THEN 1 ELSE 2 END, u.name`).bind(r.id).all()).results;
    const live = (x) => x.status === 'active' && (x.role !== 'th' || !x.until || x.until > t);
    // Names only for team-mates; contact details, requirements and history for those who manage the team
    const members = rows.filter(live).filter((x) => onTeam || manage || x.role === 'tc').map((x) => manage
      ? { userId: x.user_id, name: x.name, email: x.email, phone: x.phone, initiate: x.category === 'initiate', role: x.role, roleName: x.role_name, until: x.until, joinedAt: x.joined_at, ready: J2(x.ready) || {},
          startDate: x.start_date || h.centerDay(x.joined_at), acceptedAt: x.accepted_at || null, signedIn: x.provider !== 'manual' }
      : { name: x.name, role: x.role, roleName: x.role_name });
    const roles = (await db.prepare('SELECT * FROM seva_roles WHERE team_id = ?1 ORDER BY priority, name').bind(r.id).all()).results.map(roleOut);
    const docs = manage || (onTeam && live(mine));
    const out = { team: teamOut(r, docs ? folderOut(r) : {}), canManage: manage, isSevaCoordinator: isCoord, onTeam, myRole: onTeam ? mine.role : null, members,
      mine: onTeam ? { role: mine.role, roleName: mine.role_name, startDate: mine.start_date || h.centerDay(mine.joined_at), acceptedAt: mine.accepted_at || null } : null, roles, ...(docs ? { rootFolder: await rootFolder() } : {}) };
    if (manage) out.templates = (await db.prepare('SELECT * FROM seva_task_templates WHERE team_id = ?1 ORDER BY kind, title').bind(r.id).all()).results.map(tplOut);
    if (onTeam || manage) out.tasks = await tasksOf(r.id, manage);
    if (manage) {
      out.past = rows.filter((x) => !live(x)).map((x) => ({ userId: x.user_id, name: x.name, role: x.role, removedAt: x.removed_at || x.until, note: x.removed_note || (x.role === 'th' && x.status === 'active' ? 'Temporary help ended' : '') }));
      out.invites = (await db.prepare(`SELECT i.*, u.name AS uname FROM seva_invites i LEFT JOIN users u ON u.id = i.user_id WHERE i.team_id = ?1 ORDER BY i.created_at DESC LIMIT 100`).bind(r.id).all()).results
        .map((i) => ({ token: i.id, name: i.uname || i.name || i.email, email: i.email, roleName: i.role_name, status: inviteState(i), createdAt: i.created_at, expiresAt: i.expires_at, respondedAt: i.responded_at }));
      out.interest = (await db.prepare(`SELECT x.*, u.name, u.email FROM seva_interest x JOIN users u ON u.id = x.user_id WHERE x.team_id = ?1 ORDER BY x.created_at`).bind(r.id).all()).results
        .map((x) => ({ userId: x.user_id, name: x.name, email: x.email, note: x.note, at: x.created_at }));
    }
    return J(out);
  }

  /* ---------- interest ---------- */
  if ((m = /^\/api\/seva\/teams\/([\w-]+)\/interest$/.exec(path)) && (method === 'POST' || method === 'DELETE')) {
    const r = await team(m[1]);
    if (method === 'DELETE') await db.prepare('DELETE FROM seva_interest WHERE team_id = ?1 AND user_id = ?2').bind(r.id, s.uid).run();
    else {
      const cur = await memberRow(r.id, s.uid);
      if (cur && cur.status === 'active') throw bad('You’re already on this team.');
      if ((r.open_status || 'open') !== 'open') throw bad(r.open_status === 'full' ? 'This team is full for now.' : 'This team takes new members by invitation only.');
      if (r.initiate_only && sevaStatus(await h.loadUser(db, s.uid)) !== 'initiate') throw new h.HttpError(404, 'Team not found');
      await db.prepare('INSERT INTO seva_interest (team_id, user_id, note, created_at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(team_id, user_id) DO UPDATE SET note = ?3')
        .bind(r.id, s.uid, txt((await h.body(request)).note, 300), t).run();
      await log('seva_interest', r.id);
    }
    return J({ ok: true });
  }

  /* ---------- invitations ---------- */
  if ((m = /^\/api\/seva\/invites\/([\w-]{16,64})$/.exec(path)) && (method === 'GET' || method === 'POST')) {
    const i = await db.prepare('SELECT i.*, t.name AS team_name, t.description, t.requirements, u.name AS by_name FROM seva_invites i JOIN seva_teams t ON t.id = i.team_id LEFT JOIN users u ON u.id = i.created_by WHERE i.id = ?1').bind(m[1]).first();
    if (!i) throw new h.HttpError(404, 'This invitation link isn’t valid. Please ask your team coordinator for a new one.');
    const forMe = i.user_id ? i.user_id === s.uid : String(i.email || '').toLowerCase() === String(s.email || '').toLowerCase();
    if (!forMe) throw new h.HttpError(403, 'This invitation is for someone else. If it’s for you, sign in with the account the coordinator invited (' + maskEmail(i.email || (await h.loadUser(db, i.user_id) || {}).email) + ').');
    const st = inviteState(i);
    if (method === 'GET') return J({ invite: { token: i.id, teamId: i.team_id, teamName: i.team_name, description: i.description, requirements: J2(i.requirements) || [], roleName: i.role_name, from: first(i.by_name), status: st, expiresAt: i.expires_at } });
    if (st !== 'open') throw bad(st === 'expired' ? 'This invitation has expired. Please ask your team coordinator for a new one.' : 'This invitation was already answered.');
    const accept = !!(await h.body(request)).accept;
    if (accept) {
      const tmRow = await team(i.team_id), meU = await h.loadUser(db, s.uid);
      const st = sevaStatus(meU);
      if (st === 'seeker') throw bad('Thank you! Team members are Satsangis or Initiates. Please ask the center to approve your Satsangi status first; until then you’re welcome to help as a Helper.');
      if (tmRow.initiate_only && st !== 'initiate') throw bad('This team is for initiates only.');
      await checkRoom(s.uid, i.team_id, 'tm', 'You');
      const cur = await memberRow(i.team_id, s.uid);
      await join(i.team_id, s.uid, cur && cur.status === 'active' && cur.role === 'tc' ? 'tc' : 'tm', i.role_name, null, i.created_by);
    }
    await db.prepare("UPDATE seva_invites SET status = ?2, responded_at = ?3, user_id = COALESCE(user_id, ?4) WHERE id = ?1").bind(i.id, accept ? 'accepted' : 'declined', t, s.uid).run();
    await log(accept ? 'seva_join' : 'seva_decline', i.team_id, i.team_name);
    return J({ ok: true, teamId: i.team_id });
  }
  if ((m = /^\/api\/seva\/teams\/([\w-]+)\/invites$/.exec(path)) && method === 'POST') {
    const r = await team(m[1]); mustCoord();   // v0.27: only the Seva Coordinator brings people onto a team
    if (!r.active) throw bad('This team is paused.');
    const b = await h.body(request);
    let uid = null, email = txt(b.email, 200).toLowerCase(), name = txt(b.name, 120), phone = null;
    if (b.userId) {
      const u = await userOf(String(b.userId)); uid = u.id; email = String(u.email || '').toLowerCase(); name = u.name || name; phone = u.phone || null;
      const cur = await memberRow(r.id, uid);
      if (cur && cur.status === 'active' && cur.role !== 'th') throw bad(`${name} is already on this team.`);
      await checkRoom(uid, r.id, 'tm', name);
    } else {
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw bad('Choose a person, or enter their email address');
      const u = await db.prepare('SELECT id, name, phone FROM users WHERE lower(email) = ?1 ORDER BY last_seen_at DESC LIMIT 1').bind(email).first();
      if (u) { uid = u.id; name = u.name || name; phone = u.phone || null; await checkRoom(uid, r.id, 'tm', name); }
    }
    // One open invitation per person per team: a new one replaces the old
    await db.prepare("UPDATE seva_invites SET status = 'cancelled' WHERE team_id = ?1 AND status = 'open' AND (user_id = ?2 OR lower(email) = ?3)").bind(r.id, uid || '', email).run();
    const token = Array.from(crypto.getRandomValues(new Uint8Array(18)), (x) => x.toString(16).padStart(2, '0')).join('');
    await db.prepare('INSERT INTO seva_invites (id, team_id, user_id, email, name, role_name, created_by, created_at, expires_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)')
      .bind(token, r.id, uid, email || null, name, txt(b.roleName, 60), s.uid, t, t + INVITE_DAYS * DAY).run();
    await log('seva_invite', r.id, name || email);
    const me = await h.loadUser(db, s.uid);
    return J({ token, teamName: r.name, roleName: txt(b.roleName, 60), name, firstName: first(name), email, phone, from: first(me && me.name), expiresAt: t + INVITE_DAYS * DAY }, 201);
  }
  if ((m = /^\/api\/seva\/invites\/([\w-]{16,64})\/cancel$/.exec(path)) && method === 'POST') {
    const i = await db.prepare('SELECT * FROM seva_invites WHERE id = ?1').bind(m[1]).first();
    if (!i) throw new h.HttpError(404, 'Invitation not found');
    await mustManage(i.team_id);
    await db.prepare("UPDATE seva_invites SET status = 'cancelled', responded_at = ?2 WHERE id = ?1 AND status = 'open'").bind(i.id, t).run();
    await log('seva_invite_cancel', i.team_id, i.name || i.email);
    return J({ ok: true });
  }

  /* ---------- people search (for invitations, helpers and coordinators) ---------- */
  if (path === '/api/seva/people' && method === 'GET') {
    const tid = url.searchParams.get('team') || '';
    if (!(isCoord || (tid && (await isTC(tid))))) deny();
    const q = (url.searchParams.get('q') || '').trim().toLowerCase();
    if (q.length < 2) return J({ people: [] });
    const rows = (await db.prepare(`SELECT u.id, u.name, u.email, u.sevadar, u.category, u.provider,
        (SELECT COUNT(*) FROM seva_members x WHERE x.user_id = u.id AND x.status = 'active' AND x.role IN ('tc','tm')) AS teams
      FROM users u WHERE u.blocked_at IS NULL AND (lower(u.name) LIKE ?1 OR lower(u.email) LIKE ?1) ORDER BY u.name COLLATE NOCASE LIMIT 20`).bind('%' + q + '%').all()).results;
    // Coordinators see the email; team coordinators see a shortened one (enough to pick the right person)
    return J({ people: rows.map((r) => ({ userId: r.id, name: r.name, email: isCoord ? r.email : maskEmail(r.email), sevadar: !!r.sevadar, initiate: r.category === 'initiate', teams: r.teams, signedIn: r.provider !== 'manual' })) });
  }

  /* ---------- members: temporary helpers, role names, requirements, removing ---------- */
  if ((m = /^\/api\/seva\/teams\/([\w-]+)\/helpers$/.exec(path)) && method === 'POST') {
    const r = await team(m[1]); mustCoord();
    const b = await h.body(request), u = await userOf(String(b.userId || ''));
    const exc = await checkEligible(u, r, 'th', '', txt(b.override, 300));
    const cur = await memberRow(r.id, u.id);
    if (cur && cur.status === 'active' && cur.role !== 'th') throw bad(`${u.name} is already a member of this team.`);
    const until = b.until ? Date.parse(String(b.until) + 'T23:59:59') : t + HELPER_DAYS * DAY;
    if (!until || until < t || until > t + 366 * DAY) throw bad('Choose an end date within the next year');
    await checkRoom(u.id, r.id, 'th', u.name);
    await join(r.id, u.id, 'th', txt(b.roleName, 60), until, s.uid);
    await log('seva_helper', r.id, u.name + ' until ' + h.centerDay(until) + (exc ? ' · exception: ' + txt(b.override, 300) : ''));
    return J({ ok: true }, 201);
  }
  if ((m = /^\/api\/seva\/teams\/([\w-]+)\/members\/([^/]+)$/.exec(path)) && (method === 'PATCH' || method === 'DELETE')) {
    const r = await team(m[1]), uid = decodeURIComponent(m[2]); await mustManage(r.id);
    const cur = await memberRow(r.id, uid);
    const pre = method === 'PATCH' ? await request.clone().json().catch(() => ({})) : {};
    if (!isCoord && (method === 'DELETE' || Object.keys(pre).some((k) => k !== 'ready'))) deny('Only the Seva Coordinator can change or remove team members (admin site → Seva). Team coordinators can tick requirements and trainings.');
    if (!cur || cur.status !== 'active') throw new h.HttpError(404, 'Not on this team');
    const u = await userOf(uid), b = await h.body(request);
    if (method === 'DELETE') {
      const note = txt(b.note, 500);
      if (!note) throw bad('Please add a short note saying why');
      await db.prepare("UPDATE seva_members SET status = 'removed', removed_at = ?3, removed_by = ?4, removed_note = ?5 WHERE team_id = ?1 AND user_id = ?2").bind(r.id, uid, t, s.uid, note).run();
      await log('seva_remove', r.id, u.name + ': ' + note);
      return J({ ok: true });
    }
    const o = {}, newRole = b.role !== undefined ? b.role : cur.role;
    let exc = '';
    if (b.roleName !== undefined) {
      o.role_name = txt(b.roleName, 60);
      if (o.role_name && cur.role !== 'th') exc = await checkEligible(u, r, newRole, o.role_name, txt(b.override, 300));
    }
    // Stepping down from coordinator: a coordinators-only job role doesn't carry over
    if (b.role === 'tm' && b.roleName === undefined && cur.role_name) {
      const jr = await db.prepare('SELECT tc_only FROM seva_roles WHERE team_id = ?1 AND name = ?2').bind(r.id, cur.role_name).first();
      if (jr && jr.tc_only) o.role_name = '';
    }
    if (b.startDate !== undefined) o.start_date = startOk(b.startDate);
    if (b.until !== undefined && cur.role === 'th') { const un = Date.parse(String(b.until) + 'T23:59:59'); if (!un || un < t) throw bad('Choose a future end date'); o.until = un; }
    if (b.ready !== undefined) {
      const reqs = (J2(r.requirements) || []).map((x) => x.key).concat((J2(r.trainings) || []).map((x) => 'tr:' + x.id)), ready = J2(cur.ready) || {};
      // A tick records when; trainings are "due for renewal" after the team's renewal period (ticking again renews it)
      for (const [k, v] of Object.entries(b.ready || {})) { if (!reqs.includes(k)) continue; if (v) ready[k] = { at: typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? Date.parse(v + 'T12:00:00Z') : t, by: s.uid }; else delete ready[k]; }
      o.ready = JSON.stringify(ready);
    }
    if (b.role !== undefined) {   // the Seva Coordinator appoints or steps down team coordinators
      if (!isCoord) deny('Only the Seva Coordinator can appoint team coordinators');
      if (!['tc', 'tm'].includes(b.role)) throw bad('Role must be coordinator or member');
      if (b.role === 'tc') await checkEligible(u, r, 'tc', '', txt(b.override, 300));
      if (b.role === 'tc' && cur.role === 'th') await checkRoom(uid, r.id, 'tc', u.name);
      o.role = b.role;
      if (cur.role === 'th') o.until = null;
    }
    const k = Object.keys(o);
    if (k.length) await db.prepare(`UPDATE seva_members SET ${k.map((x, i) => x + ' = ?' + (i + 3)).join(', ')} WHERE team_id = ?1 AND user_id = ?2`).bind(r.id, uid, ...k.map((x) => o[x])).run();
    await log('seva_member_edit', r.id, u.name + (b.role ? ' → ' + (b.role === 'tc' ? 'coordinator' : 'member') : '') + (o.role_name ? ' · ' + o.role_name : '') + (o.start_date ? ' · starts ' + o.start_date : '') + (exc ? ' · exception: ' + txt(b.override, 300) : ''));
    return J({ ok: true });
  }
  // Seva Coordinator: appoint a team coordinator directly (no invitation needed)
  if ((m = /^\/api\/seva\/teams\/([\w-]+)\/coordinators$/.exec(path)) && method === 'POST') {
    if (!isCoord) deny('Only the Seva Coordinator can appoint team coordinators');
    const r = await team(m[1]), b = await h.body(request), u = await userOf(String(b.userId || ''));
    const exc = await checkEligible(u, r, 'tc', '', txt(b.override, 300));
    await checkRoom(u.id, r.id, 'tc', u.name);
    // Change the coordinator: the one being replaced becomes a member, or leaves the team (with a note)
    let old = null;
    if (b.replace) {
      old = await memberRow(r.id, String(b.replace));
      if (!old || old.status !== 'active' || old.role !== 'tc') throw bad('The coordinator being replaced isn’t on this team');
      if (b.oldTo === 'remove' && !txt(b.note, 500)) throw bad('Please add a short note saying why');
    }
    await join(r.id, u.id, 'tc', txt(b.roleName, 60), null, s.uid);
    if (old) {
      if (b.oldTo === 'remove') await db.prepare("UPDATE seva_members SET status = 'removed', removed_at = ?3, removed_by = ?4, removed_note = ?5 WHERE team_id = ?1 AND user_id = ?2").bind(r.id, old.user_id, t, s.uid, txt(b.note, 500)).run();
      else await db.prepare("UPDATE seva_members SET role = 'tm' WHERE team_id = ?1 AND user_id = ?2").bind(r.id, old.user_id).run();
    }
    await log(old ? 'seva_tc_change' : 'seva_tc', r.id, u.name + (old ? ' replaces ' + ((await h.loadUser(db, old.user_id)) || {}).name : '') + (exc ? ' · exception: ' + txt(b.override, 300) : ''));
    return J({ ok: true }, 201);
  }
  // Seva Coordinator: add a team member directly (with a job role)
  if ((m = /^\/api\/seva\/teams\/([\w-]+)\/members$/.exec(path)) && method === 'POST') {
    mustCoord();
    const r = await team(m[1]), b = await h.body(request), u = await userOf(String(b.userId || ''));
    const cur = await memberRow(r.id, u.id);
    if (cur && cur.status === 'active' && cur.role !== 'th') throw bad(`${u.name} is already on this team.`);
    const roleName = txt(b.roleName, 60), override = txt(b.override, 300);
    const exc = await checkEligible(u, r, 'tm', roleName, override);
    if ((r.open_status || 'open') === 'full' && !override) throw bad(`${r.name} is set to “Full for now”. Add a reason to add someone anyway.`);
    await checkRoom(u.id, r.id, 'tm', u.name);
    await join(r.id, u.id, 'tm', roleName, null, s.uid, startOk(b.startDate));
    await log('seva_add', r.id, u.name + (roleName ? ' as ' + roleName : '') + (exc || override ? ' · exception: ' + override : ''));
    return J({ ok: true }, 201);
  }
  // Job roles on a team
  if ((m = /^\/api\/seva\/(?:teams\/([\w-]+)\/roles|roles\/([\w-]+))$/.exec(path)) && ['POST', 'PATCH', 'DELETE'].includes(method)) {
    mustCoord();
    const cur = m[2] ? await db.prepare('SELECT * FROM seva_roles WHERE id = ?1').bind(m[2]).first() : null;
    if (m[2] && !cur) throw new h.HttpError(404, 'Role not found');
    const r = await team(m[1] || cur.team_id);
    if (method === 'DELETE') { await db.prepare('DELETE FROM seva_roles WHERE id = ?1').bind(cur.id).run(); await log('seva_role_delete', r.id, cur.name); return J({ ok: true }); }
    const b = await h.body(request), o = {};
    if (b.name !== undefined || !cur) { o.name = txt(b.name, 60); if (!o.name) throw bad('Give the role a name, e.g. Server'); }
    if (b.description !== undefined) o.description = txt(b.description, 500);
    if (b.minStatus !== undefined) { if (!['satsangi', 'initiate'].includes(b.minStatus)) throw bad('Minimum status must be Satsangi or Initiate'); o.min_status = b.minStatus; }
    if (b.needed !== undefined) o.needed = Math.max(0, Math.min(200, Math.round(Number(b.needed)) || 0));
    if (b.openSignup !== undefined) o.open_signup = b.openSignup ? 1 : 0;
    if (b.tcOnly !== undefined) o.tc_only = b.tcOnly ? 1 : 0;
    if (b.priority !== undefined) o.priority = Math.max(0, Math.min(10000, Math.round(Number(b.priority)) || 0));
    o.updated_at = t;
    if (cur) { const k = Object.keys(o); await db.prepare(`UPDATE seva_roles SET ${k.map((x, i) => x + ' = ?' + (i + 2)).join(', ')} WHERE id = ?1`).bind(cur.id, ...k.map((x) => o[x])).run(); }
    else { o.id = 'role-' + crypto.randomUUID().slice(0, 8); o.team_id = r.id; o.created_at = t; const k = Object.keys(o); await db.prepare(`INSERT INTO seva_roles (${k.join(', ')}) VALUES (${k.map((_, i) => '?' + (i + 1)).join(', ')})`).bind(...k.map((x) => o[x])).run(); }
    await log(cur ? 'seva_role_edit' : 'seva_role_add', r.id, o.name || cur.name);
    return J({ ok: true, id: cur ? cur.id : o.id }, cur ? 200 : 201);
  }
  // Task templates: for every event of a series, repeating by date, or one-time
  if ((m = /^\/api\/seva\/(?:teams\/([\w-]+)\/templates|templates\/([\w-]+))$/.exec(path)) && ['POST', 'PATCH', 'DELETE'].includes(method)) {
    mustCoord();
    const cur = m[2] ? await db.prepare('SELECT * FROM seva_task_templates WHERE id = ?1').bind(m[2]).first() : null;
    if (m[2] && !cur) throw new h.HttpError(404, 'Task not found');
    const r = await team(m[1] || cur.team_id);
    if (method === 'DELETE') { await db.prepare('DELETE FROM seva_task_templates WHERE id = ?1').bind(cur.id).run(); await log('seva_task_delete', r.id, cur.title); return J({ ok: true }); }
    const b = await h.body(request), kind = cur ? cur.kind : b.kind, o = {};
    if (!['event', 'repeat', 'once'].includes(kind)) throw bad('Choose: for every event, repeating, or one-time');
    if (b.title !== undefined || !cur) { o.title = txt(b.title, 120); if (!o.title) throw bad('Give the task a name'); }
    if (b.description !== undefined) o.description = txt(b.description, 1000);
    if (b.minutes !== undefined) { o.minutes = Math.round(Number(b.minutes)); if (!(o.minutes >= 5 && o.minutes <= 24 * 60)) throw bad('Estimated time: between 5 minutes and 24 hours'); }
    if (b.people !== undefined) o.people = Math.max(1, Math.min(100, Math.round(Number(b.people)) || 1));
    if (b.roleId !== undefined) { o.role_id = b.roleId || null; if (o.role_id && !(await db.prepare('SELECT 1 FROM seva_roles WHERE id = ?1 AND team_id = ?2').bind(o.role_id, r.id).first())) throw bad('Unknown role for this team'); }
    if (b.active !== undefined) o.active = b.active ? 1 : 0;
    const day = (v) => { if (v === '' || v == null) return null; if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || isNaN(Date.parse(v))) throw bad('Dates are YYYY-MM-DD'); return v; };
    if (kind === 'event') {
      if (b.seriesId !== undefined || !cur) { o.series_id = String(b.seriesId || ''); if (!(await db.prepare('SELECT 1 FROM series WHERE id = ?1').bind(o.series_id).first())) throw bad('Choose the event series this task goes with'); }
      if (b.offsetMin !== undefined) o.offset_min = Math.max(-7 * 1440, Math.min(7 * 1440, Math.round(Number(b.offsetMin)) || 0));
    } else if (kind === 'repeat') {
      if (b.every !== undefined || !cur) { if (!EVERY.includes(b.every)) throw bad('Choose how often: daily, weekly, monthly, quarterly or yearly'); o.every = b.every; }
      if (b.startDate !== undefined || !cur) { o.start_date = day(b.startDate) || h.centerDay(t); }
      if (b.endDate !== undefined) o.end_date = day(b.endDate);
      if (o.end_date && o.end_date < (o.start_date || cur.start_date)) throw bad('The end date is before the start date');
    } else if (b.startDate !== undefined || !cur) { o.start_date = day(b.startDate); if (!o.start_date) throw bad('Choose the date'); }
    o.updated_at = t;
    if (cur) { const k = Object.keys(o); await db.prepare(`UPDATE seva_task_templates SET ${k.map((x, i) => x + ' = ?' + (i + 2)).join(', ')} WHERE id = ?1`).bind(cur.id, ...k.map((x) => o[x])).run(); }
    else { o.id = 'task-' + crypto.randomUUID().slice(0, 8); o.team_id = r.id; o.kind = kind; o.created_by = s.uid; o.created_at = t; const k = Object.keys(o); await db.prepare(`INSERT INTO seva_task_templates (${k.join(', ')}) VALUES (${k.map((_, i) => '?' + (i + 1)).join(', ')})`).bind(...k.map((x) => o[x])).run(); }
    await log(cur ? 'seva_task_edit' : 'seva_task_add', r.id, o.title || cur.title);
    return J({ ok: true, id: cur ? cur.id : o.id }, cur ? 200 : 201);
  }
  // Event series (for "for every event" tasks)
  if (path === '/api/seva/series' && method === 'GET') {
    mustCoord();
    const rows = (await db.prepare(`SELECT sr.id, sr.freq, sr.until_at, (SELECT title FROM events e WHERE e.series_id = sr.id ORDER BY e.starts_at DESC LIMIT 1) AS title,
      (SELECT MIN(starts_at) FROM events e WHERE e.series_id = sr.id AND e.starts_at >= ?1) AS next FROM series sr ORDER BY next IS NULL, next`).bind(t).all()).results;
    return J({ series: rows.filter((x) => x.title).map((x) => ({ id: x.id, title: x.title, freq: x.freq, next: x.next || null, ended: !x.next })) });
  }
  // Seva settings: the root folder for documents
  if (path === '/api/seva/settings' && (method === 'GET' || method === 'PUT')) {
    mustCoord();
    if (method === 'PUT') {
      const v = txt((await h.body(request)).rootFolder, 800);
      if (v && !/^https:\/\/\S+$/.test(v)) throw bad('The folder link must start with https://');
      await db.prepare("INSERT INTO settings (center_id, key, value, updated_at, updated_by) VALUES ('mpls', 'sevaRootFolder', ?1, ?2, ?3) ON CONFLICT(center_id, key) DO UPDATE SET value = ?1, updated_at = ?2, updated_by = ?3")
        .bind(JSON.stringify(v), t, s.uid).run();
      await log('seva_settings', 'rootFolder');
    }
    return J({ rootFolder: await rootFolder() });
  }

  /* ---------- team settings ---------- */
  if ((m = /^\/api\/seva\/teams\/([\w-]+)$/.exec(path)) && method === 'PATCH') {
    const r = await team(m[1]); mustCoord();   // v0.27: team set-up is in the admin site (Seva tab)
    const b = await h.body(request), o = {};
    if (b.initiateOnly !== undefined) o.initiate_only = b.initiateOnly ? 1 : 0;
    if (b.openStatus !== undefined) { if (!OPEN.includes(b.openStatus)) throw bad('Open to new members: open, invite or full'); o.open_status = b.openStatus; }
    if (b.trainings !== undefined) {
      const seen = new Set();
      o.trainings = JSON.stringify((Array.isArray(b.trainings) ? b.trainings : []).slice(0, 12).map((x) => {
        const name = txt(x && x.name, 80); if (!name) return null;
        let id = (x.id && /^[\w-]{1,40}$/.test(x.id)) ? x.id : slug(name); while (seen.has(id)) id += '-2'; seen.add(id);
        const rm = Math.round(Number(x.renewMonths)); return { id, name, renewMonths: rm >= 0 && rm <= 60 ? rm : 12 };
      }).filter(Boolean));
    }
    if (b.description !== undefined) o.description = txt(b.description, 2000);
    if (b.requirements !== undefined) {
      o.requirements = JSON.stringify((Array.isArray(b.requirements) ? b.requirements : []).filter((x) => x && REQS[x.key]).slice(0, 8)
        .map((x) => ({ key: x.key, label: txt(x.label, 80) || REQS[x.key] })).filter((x, i, a) => a.findIndex((y) => y.key === x.key) === i));
    }
    if (b.folderUrl !== undefined) { o.folder_url = txt(b.folderUrl, 600); if (o.folder_url && !/^https:\/\/\S+$/.test(o.folder_url)) throw bad('The folder link must start with https://'); }

    if (b.name !== undefined) { o.name = txt(b.name, 80); if (!o.name) throw bad('Give the team a name'); }
    if (b.satsangId !== undefined) o.satsang_id = b.satsangId ? String(b.satsangId) : null;
    if (b.kind !== undefined) { if (!KINDS.includes(b.kind)) throw bad('Unknown kind'); o.kind = b.kind; }
    if (b.active !== undefined) o.active = b.active ? 1 : 0;
    if (b.priority !== undefined) o.priority = Math.max(0, Math.min(10000, Math.round(Number(b.priority)) || 0));
    if (o.satsang_id && !(await db.prepare('SELECT 1 FROM seva_satsangs WHERE id = ?1').bind(o.satsang_id).first())) throw bad('Unknown satsang');
    o.updated_at = t;
    const k = Object.keys(o);
    await db.prepare(`UPDATE seva_teams SET ${k.map((x, i) => x + ' = ?' + (i + 2)).join(', ')} WHERE id = ?1`).bind(r.id, ...k.map((x) => o[x])).run();
    await log('seva_team_edit', r.id, r.name);
    return J({ ok: true });
  }
  // Delete a team: only when nobody is on it now (no coordinator, member or current helper). Past members go with it; Activity keeps the record.
  if ((m = /^\/api\/seva\/teams\/([\w-]+)$/.exec(path)) && method === 'DELETE') {
    mustCoord();
    const r = await team(m[1]);
    const n = (await db.prepare(`SELECT COUNT(*) AS n FROM seva_members WHERE team_id = ?1 AND ${activeSql}`).bind(r.id).first()).n;
    if (n) throw bad(`${r.name} still has ${n} ${n === 1 ? 'person' : 'people'} on it. Remove them first, or pause the team instead.`);
    await db.batch(['seva_task_templates', 'seva_roles', 'seva_invites', 'seva_interest', 'seva_members'].map((tb) => db.prepare(`DELETE FROM ${tb} WHERE team_id = ?1`).bind(r.id))
      .concat([db.prepare('DELETE FROM seva_teams WHERE id = ?1').bind(r.id)]));
    await log('seva_team_delete', r.id, r.name);
    return J({ ok: true });
  }
  if (path === '/api/seva/teams' && method === 'POST') {
    if (!isCoord) deny('Only the Seva Coordinator can add teams');
    const b = await h.body(request), name = txt(b.name, 80);
    if (!name) throw bad('Give the team a name');
    if (b.kind && !KINDS.includes(b.kind)) throw bad('Unknown kind');
    const sat = b.satsangId ? String(b.satsangId) : null;
    if (sat && !(await db.prepare('SELECT 1 FROM seva_satsangs WHERE id = ?1').bind(sat).first())) throw bad('Unknown satsang');
    let id = slug((sat ? sat + '-' : '') + name), n = 2; const base = id;
    while (await db.prepare('SELECT 1 FROM seva_teams WHERE id = ?1').bind(id).first()) id = base + '-' + n++;
    await db.prepare('INSERT INTO seva_teams (id, name, satsang_id, kind, description, created_by, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)')
      .bind(id, name, sat, b.kind || 'team', txt(b.description, 2000), s.uid, t).run();
    await log('seva_team_add', id, name);
    return J({ id }, 201);
  }

  /* ---------- satsangs ---------- */
  if ((m = /^\/api\/seva\/satsangs(?:\/([\w-]+))?$/.exec(path)) && (method === 'POST' || method === 'PATCH')) {
    if (!isCoord) deny('Only the Seva Coordinator can change satsangs');
    const b = await h.body(request), name = txt(b.name, 80);
    if (method === 'POST') {
      if (!name) throw bad('Give the satsang a name');
      let id = slug(name), n = 2; const base = id;
      while (await db.prepare('SELECT 1 FROM seva_satsangs WHERE id = ?1').bind(id).first()) id = base + '-' + n++;
      await db.prepare('INSERT INTO seva_satsangs (id, name, priority, created_at) VALUES (?1, ?2, ?3, ?4)').bind(id, name, Math.round(Number(b.priority)) || 100, t).run();
      await log('seva_satsang_add', id, name);
      return J({ id }, 201);
    }
    if (!m[1]) throw bad('Which satsang?');
    if (name) await db.prepare('UPDATE seva_satsangs SET name = ?2 WHERE id = ?1').bind(m[1], name).run();
    if (b.active !== undefined) await db.prepare('UPDATE seva_satsangs SET active = ?2 WHERE id = ?1').bind(m[1], b.active ? 1 : 0).run();
    await log('seva_satsang_edit', m[1], name);
    return J({ ok: true });
  }

  /* ---------- everyone in seva (Seva Coordinator) ---------- */
  if (path === '/api/seva/people/all' && method === 'GET') {
    if (!isCoord) deny();
    const rows = (await db.prepare(`SELECT u.id, u.name, u.email, u.phone, u.sevadar, u.provider, m.team_id, m.role, m.role_name, m.until, m.status, m.accepted_at, t.name AS team_name, l.max_member, l.max_total, l.note AS lnote
      FROM users u LEFT JOIN seva_members m ON m.user_id = u.id AND ${act('m.')} LEFT JOIN seva_teams t ON t.id = m.team_id
      LEFT JOIN seva_limits l ON l.user_id = u.id WHERE u.sevadar = 1 OR m.team_id IS NOT NULL OR l.user_id IS NOT NULL ORDER BY u.name COLLATE NOCASE`).all()).results;
    const by = new Map();
    for (const r of rows) {
      if (!by.has(r.id)) by.set(r.id, { userId: r.id, name: r.name, email: r.email, phone: r.phone, sevadar: !!r.sevadar, signedIn: r.provider !== 'manual', teams: [], maxMember: r.max_member || 3, maxTotal: r.max_total || 5, exception: r.lnote || '' });
      if (r.team_id) by.get(r.id).teams.push({ id: r.team_id, name: r.team_name, role: r.role, roleName: r.role_name, until: r.until, accepted: !!r.accepted_at });
    }
    const coords = (await db.prepare('SELECT c.email, c.added_at, u.name FROM seva_coordinators c LEFT JOIN users u ON lower(u.email) = c.email ORDER BY c.email').all()).results;
    return J({ people: [...by.values()], coordinators: coords.map((c) => ({ email: c.email, name: c.name || '', addedAt: c.added_at })), canAppoint: isAdmin });
  }
  if ((m = /^\/api\/seva\/people\/([^/]+)\/(limits|retire)$/.exec(path)) && (method === 'PUT' || method === 'POST')) {
    if (!isCoord) deny('Only the Seva Coordinator can do that');
    const uid = decodeURIComponent(m[1]), u = await userOf(uid), b = await h.body(request), note = txt(b.note, 300);
    if (!note) throw bad('Please add a short note saying why');
    if (m[2] === 'limits') {
      const mm = Math.max(1, Math.min(10, Math.round(Number(b.maxMember)) || 3)), mt = Math.max(mm, Math.min(15, Math.round(Number(b.maxTotal)) || 5));
      if (mm === 3 && mt === 5) await db.prepare('DELETE FROM seva_limits WHERE user_id = ?1').bind(uid).run();
      else await db.prepare('INSERT INTO seva_limits (user_id, max_member, max_total, note, set_by, set_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6) ON CONFLICT(user_id) DO UPDATE SET max_member = ?2, max_total = ?3, note = ?4, set_by = ?5, set_at = ?6')
        .bind(uid, mm, mt, note, s.uid, t).run();
      await log('seva_limits', uid, u.name + ': ' + mm + '/' + mt + ' · ' + note);
    } else {   // remove from all seva: leaves every team, and is no longer a sevadar
      await db.batch([
        db.prepare("UPDATE seva_members SET status = 'removed', removed_at = ?2, removed_by = ?3, removed_note = ?4 WHERE user_id = ?1 AND status = 'active'").bind(uid, t, s.uid, note),
        db.prepare("UPDATE seva_invites SET status = 'cancelled' WHERE user_id = ?1 AND status = 'open'").bind(uid),
        db.prepare('UPDATE users SET sevadar = 0 WHERE id = ?1').bind(uid)
      ]);
      await log('seva_retire', uid, u.name + ': ' + note);
    }
    return J({ ok: true });
  }

  /* ---------- Seva Coordinators (owner / admins appoint them) ---------- */
  if ((m = /^\/api\/seva\/coordinators(?:\/(.+))?$/.exec(path)) && (method === 'POST' || method === 'DELETE')) {
    if (!isAdmin) deny('Only an admin can appoint Seva Coordinators');
    const email = (method === 'POST' ? txt((await h.body(request)).email, 200) : decodeURIComponent(m[1] || '')).toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw bad('Enter their email address (the one they sign in with)');
    if (method === 'POST') await db.prepare('INSERT OR IGNORE INTO seva_coordinators (email, added_by, added_at) VALUES (?1, ?2, ?3)').bind(email, s.email, t).run();
    else await db.prepare('DELETE FROM seva_coordinators WHERE email = ?1').bind(email).run();
    await log(method === 'POST' ? 'seva_coordinator_add' : 'seva_coordinator_remove', email);
    return J({ ok: true });
  }

  throw new h.HttpError(404, 'Not found');
}
