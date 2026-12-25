/* Meditation Copilot — events API (Cloudflare Worker + D1)
 *
 * Portability: plain JavaScript + standard SQL behind simple JSON endpoints. To move to Azure
 * Functions later, keep `handle(request, env)` and swap the D1 calls for an Azure SQL client.
 *
 * Environment (wrangler.toml [vars] and secrets):
 *   DB                  D1 binding
 *   ALLOWED_ORIGINS     comma-separated web origins allowed to call the API
 *   GOOGLE_CLIENT_ID    Google OAuth client id (token audience check)
 *   MS_CLIENT_ID        Microsoft app (client) id (ID token audience check)
 *   SESSION_SECRET      secret  — signs our own session tokens (wrangler secret put SESSION_SECRET)
 *   ADMIN_EMAILS        secret  — comma-separated OWNER emails (wrangler secret put ADMIN_EMAILS).
 *                       Owners add other admins and hosts from the app (Admin → Team; table `staff`).
 *
 * Sign-in: the app sends the Google access token or Microsoft ID token it already has; we verify it
 * with Google / Microsoft, then issue our own signed session token (30 days). No passwords stored.
 */

import { newsletterRoutes, weeklyDrafts, COMMS_ROLES } from './newsletter.js';
import { sevaRoutes } from './seva.js';
import { auctionRoutes } from './auction.js';
import { smileRoutes, tidy as smileTidy } from './smile.js';

const SESSION_DAYS = 30;
// "Test as" roles (local and test only): see /api/test/as
const TEST_ROLES = [
  { key: 'guest', label: 'Guest' }, { key: 'seeker', label: 'New seeker' }, { key: 'satsangi', label: 'Satsangi' }, { key: 'initiate', label: 'Initiate' },
  { key: 'tc', label: 'Team Coordinator' }, { key: 'seva', label: 'Seva Coordinator' }, { key: 'host', label: 'Host Admin' }, { key: 'comms', label: 'Comms Admin' },
  { key: 'social', label: 'Social Admin' }, { key: 'smile', label: 'SMiLE Coordinator' }, { key: 'smile_asst', label: 'SMiLE Assistant' }, { key: 'smile_team', label: 'Children Team' }, { key: 'super', label: 'Super Admin' }];
const TEST_PERSONA_OWNER = 'test-super@example.test';
const testRolesOn = (env) => env.DEV_LOGIN === 'true' || env.TEST_ROLES === 'on';
// The center team (Super Admin, admins, hosts, Comms Admins, Seva Coordinators): a session stays open while they use it,
// ends after 4 hours without use, and after 7 days at most. Everyone else: 30 days.
const TEAM_IDLE_MS = 4 * 3600000, TEAM_MAX_MS = 7 * 86400000;
async function isTeam(env, email, role) {
  if ([...STAFF_ROLES, 'comms', 'social'].includes(role)) return true;
  const e = String(email || '').toLowerCase();
  return !!(await env.DB.prepare('SELECT 1 FROM seva_coordinators WHERE lower(email) = ?1 UNION SELECT 1 FROM smile_coordinators WHERE email = ?1').bind(e).first().catch(() => null));
}
const MS_ISSUER = 'https://login.microsoftonline.com/9188040d-6c67-4c5b-b112-36a304b66dad/v2.0'; // personal accounts
const MIN = 60000;

export default {
  async fetch(request, env, ctx) {
    try {
      return await handle(request, env);
    } catch (e) {
      const status = e.status || 500;
      if (status === 500) console.error(e && e.stack || e);
      return json(request, env, { error: status === 500 ? 'Server error' : e.message }, status);
    }
  },
  // Cron trigger (Thursdays, see wrangler.toml): next week's newsletter drafts. Email reminders arrive in a later phase.
  async scheduled(event, env, ctx) {
    ctx.waitUntil(weeklyDrafts(env, H).catch((e) => console.error('newsletter cron', e && e.stack || e)));
    ctx.waitUntil(smileTidy(env.DB, Date.now()).catch((e) => console.error('smile tidy', e && e.stack || e)));   // v0.32: withdrawals and archiving
  }
};

/* ---------------- helpers ---------------- */
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const bad = (m) => new HttpError(400, m);

function cors(request, env) {
  const origin = request.headers.get('Origin') || '';
  const allowed = (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  const h = { 'Vary': 'Origin' };
  if (allowed.includes(origin)) {
    h['Access-Control-Allow-Origin'] = origin;
    h['Access-Control-Allow-Headers'] = 'Content-Type, Authorization';
    h['Access-Control-Allow-Methods'] = 'GET, POST, PUT, PATCH, DELETE, OPTIONS';
    h['Access-Control-Max-Age'] = '86400';
  }
  return h;
}
function json(request, env, body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...cors(request, env) } });
}
async function body(request) {
  try { return await request.json(); } catch { throw bad('Invalid JSON body'); }
}
const now = () => Date.now();
const str = (v, max) => (v == null ? null : String(v).trim().slice(0, max)) || null;

function b64url(bytes) {
  let s = ''; for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64urlDecode(s) {
  s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '=';
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
}
const enc = new TextEncoder();
// v0.37: WebP (or JPEG, where a browser can't make WebP) versions of a picture, made in the admin's browser
const FLYER_MAX = { full: 700000, medium: 300000, thumb: 80000 };
function flyerVersions(v) {
  if (!v || typeof v !== 'object') return [];
  return ['full', 'medium', 'thumb'].filter((k) => v[k] && v[k].data).map((k) => {
    const mime = String(v[k].mime || ''), data = b64urlDecode(String(v[k].data));
    if (!['image/webp', 'image/jpeg'].includes(mime)) throw bad('Picture versions must be WebP or JPEG');
    if (data.length < 100) throw bad('A picture version could not be read');
    if (data.length > FLYER_MAX[k]) throw bad('The ' + k + ' version is too large');
    return { variant: k, mime, data };
  });
}
const flyerFileInsert = (db, id, v, t) => db.prepare('INSERT OR REPLACE INTO flyer_files (flyer_id, variant, mime, data, bytes, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)')
  .bind(id, v.variant, v.mime, v.data.buffer, v.data.length, t);

/* ---- our session tokens (HS256 JWT) ---- */
async function hmacKey(secret) {
  return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}
async function signSession(env, payload) {
  if (!env.SESSION_SECRET) throw new HttpError(500, 'SESSION_SECRET not set');
  const head = b64url(enc.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const pay = b64url(enc.encode(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(env.SESSION_SECRET), enc.encode(head + '.' + pay));
  return head + '.' + pay + '.' + b64url(sig);
}
async function readSession(request, env) {
  const auth = request.headers.get('Authorization') || '';
  const m = /^Bearer (.+)$/.exec(auth);
  if (!m || !env.SESSION_SECRET) return null;
  const [h, p, s] = m[1].split('.');
  if (!h || !p || !s) return null;
  const ok = await crypto.subtle.verify('HMAC', await hmacKey(env.SESSION_SECRET), b64urlDecode(s), enc.encode(h + '.' + p));
  if (!ok) return null;
  const claims = JSON.parse(new TextDecoder().decode(b64urlDecode(p)));
  if (!claims.exp || claims.exp < now()) return null;
  return claims;
}
/* ---- roles: owner (ADMIN_EMAILS secret) > admin > host (staff table) ---- */
async function roleOf(env, email) {
  if (!email) return null;
  const e = email.toLowerCase();
  if ((env.ADMIN_EMAILS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean).includes(e)) return 'owner';
  if (e === TEST_PERSONA_OWNER && testRolesOn(env)) return 'owner';   // "Test as Super Admin" (local and test only)
  try {
    const r = await env.DB.prepare('SELECT role FROM staff WHERE email = ?1').bind(e).first();
    return r ? r.role : null;
  } catch { return null; }   // before migration 0006
}
const ADMIN_ROLES = ['owner', 'admin'], STAFF_ROLES = ['owner', 'admin', 'host'];
// v0.31 admin tabs: Events (attendees, check-in) for hosts and Comms Admins; Follow-ups for hosts; Overview for Comms Admins
const EVENT_ROLES = [...STAFF_ROLES, 'comms'], FOLLOWUP_ROLES = [...STAFF_ROLES], OVERVIEW_ROLES = [...ADMIN_ROLES, 'comms'];
async function isAdmin(env, email) { return ADMIN_ROLES.includes(await roleOf(env, email)); }
// Record an admin action (never blocks the action itself)
async function logAdmin(env, s, action, target, detail) {
  try {
    await env.DB.prepare('INSERT INTO admin_log (at, by_user, by_email, action, target, detail) VALUES (?1, ?2, ?3, ?4, ?5, ?6)')
      .bind(now(), s && s.uid, s && s.email, action, target == null ? null : String(target).slice(0, 200), detail == null ? null : String(detail).slice(0, 500)).run();
  } catch (e) { console.error('admin_log', e && e.message); }
}
async function requireUser(request, env) {
  const s = await readSession(request, env);
  if (!s) throw new HttpError(401, 'Please sign in');
  return s;
}
async function requireRole(request, env, roles, msg) {
  const s = await requireUser(request, env);
  s.role = await roleOf(env, s.email);
  if (!roles.includes(s.role)) throw new HttpError(403, msg);
  return s;
}
const requireAdmin = (request, env) => requireRole(request, env, ADMIN_ROLES, 'Admins only');
const requireStaff = (request, env) => requireRole(request, env, STAFF_ROLES, 'Admins and hosts only');
const requireComms = (request, env) => requireRole(request, env, COMMS_ROLES, 'Communications team and admins only');
const requireEvents = (request, env) => requireRole(request, env, EVENT_ROLES, 'Admins, hosts and Comms Admins only');
const requireOwner = (request, env) => requireRole(request, env, ['owner'], 'Only the owner can change the team');

/* ---- verify identity with Google / Microsoft ---- */
async function verifyGoogle(env, accessToken) {
  const r = await fetch('https://oauth2.googleapis.com/tokeninfo?access_token=' + encodeURIComponent(accessToken));
  if (!r.ok) throw new HttpError(401, 'Google sign-in could not be verified');
  const t = await r.json();
  if (t.aud !== env.GOOGLE_CLIENT_ID && t.azp !== env.GOOGLE_CLIENT_ID) throw new HttpError(401, 'Token was not issued to this app');
  if (!t.sub || !t.email) throw new HttpError(401, 'Google account email is required');
  let name = '';
  try {
    const u = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: 'Bearer ' + accessToken } });
    if (u.ok) name = (await u.json()).name || '';
  } catch {}
  return { id: 'google:' + t.sub, provider: 'google', email: t.email.toLowerCase(), name: name || t.email.split('@')[0] };
}
let msKeys = null, msKeysAt = 0;
async function verifyMicrosoft(env, idToken) {
  const parts = String(idToken).split('.');
  if (parts.length !== 3) throw new HttpError(401, 'Invalid Microsoft token');
  const header = JSON.parse(new TextDecoder().decode(b64urlDecode(parts[0])));
  const claims = JSON.parse(new TextDecoder().decode(b64urlDecode(parts[1])));
  if (!msKeys || now() - msKeysAt > 6 * 3600000) {
    const r = await fetch('https://login.microsoftonline.com/consumers/discovery/v2.0/keys');
    msKeys = (await r.json()).keys || []; msKeysAt = now();
  }
  const jwk = msKeys.find((k) => k.kid === header.kid);
  if (!jwk || header.alg !== 'RS256') throw new HttpError(401, 'Unknown Microsoft signing key');
  const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlDecode(parts[2]), enc.encode(parts[0] + '.' + parts[1]));
  if (!ok) throw new HttpError(401, 'Microsoft token signature is invalid');
  if (claims.aud !== env.MS_CLIENT_ID) throw new HttpError(401, 'Token was not issued to this app');
  if (claims.iss !== MS_ISSUER) throw new HttpError(401, 'Only personal Microsoft accounts are supported');
  if (!claims.exp || claims.exp * 1000 < now() - 5 * MIN) throw new HttpError(401, 'Microsoft sign-in has expired');
  const email = (claims.email || claims.preferred_username || '').toLowerCase();
  if (!email) throw new HttpError(401, 'Microsoft account email is required');
  return { id: 'microsoft:' + (claims.oid || claims.sub), provider: 'microsoft', email, name: claims.name || email.split('@')[0] };
}

/* ---------------- access levels and categories ---------------- */
const ACCESS_RANK = { public: 0, satsang: 1, initiates: 2 };
const CATEGORY_RANK = { seeker: 0, friend: 1, initiate: 2 };
const ACCESS_LEVELS = Object.keys(ACCESS_RANK), CATEGORIES = Object.keys(CATEGORY_RANK);
// Which access levels a person may see / attend. Admins see everything; guests only public events.
function levelsFor(u, admin) {
  if (admin) return ACCESS_LEVELS;
  const r = u ? CATEGORY_RANK[u.category] || 0 : 0;
  return ACCESS_LEVELS.filter((a) => ACCESS_RANK[a] <= r);
}
const sqlIn = (list) => '(' + list.map((x) => "'" + x + "'").join(',') + ')';
async function loadUser(db, uid) { return uid ? db.prepare('SELECT * FROM users WHERE id = ?1').bind(uid).first() : null; }
const BLOCKED_MSG = 'Your account can\u2019t take part in center events. Please contact MinneapolisCenter@sos.org.';
// A signed-in member who may take part in events (not blocked). Returns the user row.
async function requireMember(request, env, db) {
  const s = await requireUser(request, env);
  const u = await loadUser(db, s.uid);
  if (!u) throw new HttpError(401, 'Please sign in again');
  if (u.blocked_at) throw new HttpError(403, BLOCKED_MSG);
  return { s, u, admin: await isAdmin(env, s.email) };
}
function canAttend(e, u, admin) { return levelsFor(u, admin).includes(e.access || 'public'); }
async function meOf(s, u, env) {
  const role = await roleOf(env, s.email);
  let sevaCoord = ADMIN_ROLES.includes(role);
  if (!sevaCoord && s.email) sevaCoord = !!(await env.DB.prepare('SELECT 1 FROM seva_coordinators WHERE email = ?1').bind(String(s.email).toLowerCase()).first().catch(() => null));
  let smileCoord = ADMIN_ROLES.includes(role);   // v0.32: SMiLE Coordinator (admin.sosmn.org/smile)
  if (!smileCoord && s.email) smileCoord = !!(await env.DB.prepare('SELECT 1 FROM smile_coordinators WHERE email = ?1').bind(String(s.email).toLowerCase()).first().catch(() => null));
  return { id: s.uid, email: s.email, name: (u && u.name) || s.name, role: role || null, isAdmin: ADMIN_ROLES.includes(role), isStaff: STAFF_ROLES.includes(role), isComms: COMMS_ROLES.includes(role), isSocial: role === 'social',
    isSevaCoordinator: sevaCoord, isSmileCoordinator: smileCoord,
    category: (u && u.category) || 'seeker', blocked: !!(u && u.blocked_at),
    initiateConfirmed: !!(u && u.initiate_confirmed_at), initiateRevoked: !!(u && u.initiate_revoked_at) };
}
const esc = (v) => String(v == null ? '' : v);
// Plain-text message: collapse whitespace, strip control characters, cap length
function cleanMessage(v) {
  const t = esc(v).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  if (!t) throw bad('Write a short message first.');
  if (t.length > 280) throw bad('Messages can be up to 280 characters.');
  return t;
}
// YouTube link → video id (watch, youtu.be, shorts, embed, live)
function youtubeId(url) {
  const m = /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/.exec(esc(url));
  return m ? m[1] : null;
}

/* ---------------- presence and buddies ---------------- */
const PRESENCE_WINDOW = 3 * 60 * 1000;      // seen within 3 minutes = on the app now
const MAX_BUDDIES = 10, INVITE_DAYS = 30;
function centerDay(t) {   // YYYY-MM-DD in the center's time zone
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t));
}
// Midnight today in the center's time zone, as epoch ms
function centerDayStart(t) {
  const p = {};
  new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    .formatToParts(new Date(t)).forEach((x) => { p[x.type] = x.value; });
  const sinceMidnight = ((Number(p.hour) * 60 + Number(p.minute)) * 60 + Number(p.second)) * 1000 + (t % 1000);
  return t - sinceMidnight;
}
async function presenceCounts(db) {
  const t = now(), since = t - PRESENCE_WINDOW, day = centerDay(t);
  const r = await db.prepare(`SELECT SUM(CASE WHEN seen_at >= ?1 THEN 1 ELSE 0 END) AS active,
    SUM(CASE WHEN seen_at >= ?1 AND state = 'meditating' THEN 1 ELSE 0 END) AS meditating,
    SUM(CASE WHEN meditated_on = ?2 THEN 1 ELSE 0 END) AS meditatedToday,
    SUM(CASE WHEN seen_at >= ?3 THEN 1 ELSE 0 END) AS activeToday FROM presence`).bind(since, day, centerDayStart(t)).first();
  return { active: r.active || 0, meditating: r.meditating || 0, meditatedToday: r.meditatedToday || 0, activeToday: r.activeToday || 0, at: t };
}
function presenceOf(p, t) {
  if (!p) return { state: 'offline', lastSeenAt: null };
  const on = t - p.seen_at <= PRESENCE_WINDOW;
  return { state: on ? p.state : 'offline', lastSeenAt: p.seen_at };
}
async function buddyLists(db, uid, email) {
  const t = now(), cutoff = t - INVITE_DAYS * 86400000;
  // Attach invites sent to my email before I first signed in
  await db.prepare('UPDATE buddies SET invitee_id = ?1 WHERE invitee_email = ?2 AND invitee_id IS NULL').bind(uid, email).run();
  const rows = (await db.prepare(`SELECT b.*, ui.name AS inviter_name, ui.email AS inviter_email, ue.name AS invitee_name,
      pi.state AS i_state, pi.seen_at AS i_seen, pe.state AS e_state, pe.seen_at AS e_seen
    FROM buddies b JOIN users ui ON ui.id = b.inviter_id LEFT JOIN users ue ON ue.id = b.invitee_id
    LEFT JOIN presence pi ON pi.user_id = b.inviter_id LEFT JOIN presence pe ON pe.user_id = b.invitee_id
    WHERE (b.inviter_id = ?1 OR b.invitee_id = ?1) AND b.status IN ('pending', 'accepted', 'declined') AND ui.blocked_at IS NULL AND (ue.id IS NULL OR ue.blocked_at IS NULL)
    ORDER BY b.created_at`).bind(uid).all()).results;
  const buddies = [], invitesIn = [], invitesOut = [];
  for (const b of rows) {
    const mineOut = b.inviter_id === uid;
    if (b.status === 'accepted') {
      const other = mineOut ? { id: b.invitee_id, name: b.invitee_name, state: b.e_state, seen: b.e_seen } : { id: b.inviter_id, name: b.inviter_name, state: b.i_state, seen: b.i_seen };
      buddies.push({ id: b.id, userId: other.id, name: other.name, ...presenceOf(other.seen ? { state: other.state, seen_at: other.seen } : null, t), since: b.updated_at });
    } else if (mineOut) {
      if (b.created_at >= cutoff) invitesOut.push({ id: b.id, email: b.invitee_email, status: 'waiting', sentAt: b.created_at });   // declined looks the same as waiting
    } else if (b.status === 'pending' && b.created_at >= cutoff) {
      invitesIn.push({ id: b.id, name: b.inviter_name, email: b.inviter_email, sentAt: b.created_at });
    }
  }
  return { buddies, invitesIn, invitesOut, max: MAX_BUDDIES };
}

/* ---------------- events helpers ---------------- */
// Self check-in: from 1 hour before the start until the end of that day (center time).
function windowFor(ev) {
  return [ev.starts_at - 60 * MIN, Math.max(ev.ends_at, centerDayStart(ev.starts_at) + 24 * 3600000)];
}
// Admin/host check-in: any time on the event day and the day after.
function hostWindowFor(ev) {
  const d = centerDayStart(ev.starts_at);
  return [d, d + 48 * 3600000];
}
const MAX_GUESTS = 20;
function guestsOf(v) { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(MAX_GUESTS, Math.max(0, n)) : 0; }
function publicEvent(ev, opts = {}) {
  const out = {
    id: ev.id, centerId: ev.center_id, title: ev.title, description: ev.description, format: ev.format,
    venue: ev.venue, address: ev.location_kind === 'home' ? null : ev.address, startsAt: ev.starts_at, endsAt: ev.ends_at, timezone: ev.timezone,
    access: ev.access || 'public', status: ev.status, going: ev.going || 0, checkedIn: ev.checked_in || 0,
    seriesId: ev.series_id || null, repeats: ev.series_freq || null, flyerId: ev.flyer_id || null,
    likes: ev.likes || 0, messages: 0, hero: !!ev.is_hero, featured: !!ev.is_hero,
    kind: ev.kind === 'intro' ? 'talk' : ev.kind || 'workshop', children: !!ev.children,
    locationKind: ev.format === 'online' ? null : ev.location_kind || 'center', city: ev.location_kind === 'home' ? ev.place_city || null : null
  };
  if (opts.admin) out.placeId = ev.place_id || null;
  if (opts.signedIn) out.onlineUrl = ev.online_url || null;
  if (opts.admin) out.checkinCode = ev.checkin_code;
  out.guests = ev.going_guests || 0;                       // people coming with those who said Going
  out.headcount = (ev.going || 0) + (ev.going_guests || 0);
  out.checkedInGuests = ev.checked_in_guests || 0;
  if (opts.admin) out.views = ev.view_count || 0;
  if (opts.myGuests !== undefined) out.myGuests = opts.myGuests;
  if (opts.myRsvp !== undefined) out.myRsvp = opts.myRsvp;
  if (opts.myCheckin !== undefined) out.myCheckin = opts.myCheckin;
  return out;
}
const EVENT_COLS = `e.*, (SELECT COUNT(*) FROM rsvps r WHERE r.event_id = e.id AND r.status = 'going') AS going,
  (SELECT COALESCE(SUM(r.guests), 0) FROM rsvps r WHERE r.event_id = e.id AND r.status = 'going') AS going_guests,
  (SELECT COUNT(*) FROM checkins c WHERE c.event_id = e.id) AS checked_in,
  (SELECT COALESCE(SUM(c.guests), 0) FROM checkins c WHERE c.event_id = e.id) AS checked_in_guests,
  (SELECT freq FROM series sr WHERE sr.id = e.series_id) AS series_freq,
  (SELECT COUNT(*) FROM likes l WHERE l.event_id = e.id) AS likes`;
async function favsOf(db, uid) {
  const out = { event: new Set(), series: new Set() };
  try { (await db.prepare('SELECT kind, ref_id FROM favorites WHERE user_id = ?1').bind(uid).all()).results.forEach((f) => out[f.kind] && out[f.kind].add(f.ref_id)); } catch { /* before migration 0013 */ }
  return out;
}
const MAX_OCCURRENCES = 120;   // about two years of weekly events

/* ---- contact details ---- */
// Phone: optional. US numbers may be typed any way (612-555-1234); others need a leading +.
function normPhone(v) {
  const raw = String(v == null ? '' : v).trim();
  if (!raw) return null;
  const d = raw.replace(/\D/g, '');
  if (raw.startsWith('+')) { if (d.length >= 8 && d.length <= 15) return '+' + d; }
  else if (d.length === 10) return '+1' + d;
  else if (d.length === 11 && d[0] === '1') return '+' + d;
  throw bad('Please enter a valid phone number (e.g. 612-555-1234).');
}
// The privacy notice (sosmn.org/privacy) people confirm they have read (v0.31). Raise it when the notice changes in meaning: everyone is asked again.
const PRIVACY_VERSION = 3;
// v0.51: the only center settings anyone may read without signing in (GET /api/centers/…/settings). Everything else, such as the
// seva documents folder, stays on the server. Add a key here only if it is meant for the public.
const PUBLIC_SETTINGS = ['featuredVideos', 'featuredVideo', 'heroArticle'];   // featuredVideo: the older single item, which Copilot still reads
function contactOf(u) {
  return { email: u.email, phone: u.phone || null, smsOk: !!u.sms_ok, confirmedAt: u.contact_ack_at || null,
    privacyOk: (u.privacy_version || 0) >= PRIVACY_VERSION, privacyVersion: PRIVACY_VERSION, privacyAgreedAt: u.privacy_ack_at || null,
    name: u.name, providerName: u.provider_name || u.name, zip: u.zip || null, noMessages: !!u.declined_at };
}
function normZip(v) {
  const z = String(v == null ? '' : v).trim();
  if (!z) return null;
  if (!/^\d{5}(-\d{4})?$/.test(z)) throw bad('ZIP code should be 5 digits, e.g. 55421');
  return z.slice(0, 5);
}
// RSVP and check-in need the contact details confirmed once (shows the notice; email is required, phone optional)
async function requireContact(db, uid) {
  const u = await db.prepare('SELECT contact_ack_at FROM users WHERE id = ?1').bind(uid).first();
  if (!u || !u.contact_ack_at) throw new HttpError(428, 'Please confirm your contact details first.');
}
// guests: people who came along; when not given, the number from the person's RSVP is used
async function checkInUser(db, e, uid, method, t, guests, byUser) {
  const existing = await db.prepare('SELECT checked_in_at FROM checkins WHERE event_id = ?1 AND user_id = ?2').bind(e.id, uid).first();
  if (guests === undefined || guests === null) {
    const r = await db.prepare('SELECT guests FROM rsvps WHERE event_id = ?1 AND user_id = ?2').bind(e.id, uid).first();
    guests = r ? r.guests || 0 : 0;
  } else guests = guestsOf(guests);
  if (!existing) {
    // v0.33: a walk-in = no Going/Maybe RSVP before checking in (the check-in records a Going RSVP below, so note it now)
    const before = await db.prepare("SELECT 1 FROM rsvps WHERE event_id = ?1 AND user_id = ?2 AND status IN ('going', 'maybe')").bind(e.id, uid).first();
    await db.batch([
      db.prepare('INSERT INTO checkins (event_id, user_id, method, checked_in_at, by_user, guests, walk_in) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)').bind(e.id, uid, method, t, byUser || null, guests, before ? 0 : 1),
      db.prepare(`INSERT INTO rsvps (event_id, user_id, status, updated_at, guests) VALUES (?1, ?2, 'going', ?3, ?4)
        ON CONFLICT(event_id, user_id) DO UPDATE SET status = 'going', updated_at = ?3`).bind(e.id, uid, t, guests)
    ]);
  } else await db.prepare('UPDATE checkins SET guests = ?3 WHERE event_id = ?1 AND user_id = ?2').bind(e.id, uid, guests).run();
  return existing;
}
const CULTURES = ['english', 'indian', 'spanish', 'other'];   // primary culture (optional)
function normCulture(v) { if (v === null || v === '') return null; if (!CULTURES.includes(v)) throw bad('Culture must be English, Indian, Spanish or Other'); return v; }

// Move everything of one person (from) onto another (into), then remove "from". Used when someone an admin added by email
// signs in, and by "Merge two people" in admin → People. "into" keeps its own name, email and sign-in; empty details come from "from",
// and the higher status (Satsangi, Initiate) is kept.
async function mergeUser(db, from, into) {
  if (!from || !into || from === into) return;
  const a = await db.prepare('SELECT * FROM users WHERE id = ?1').bind(from).first(), b = await db.prepare('SELECT * FROM users WHERE id = ?1').bind(into).first();
  if (!a || !b) return;
  const keyed = ['rsvps', 'checkins', 'likes', 'event_views', 'milestones', 'followups', 'challenge_shares', 'favorites', 'event_notes', 'presence',
    'seva_members', 'seva_interest', 'seva_limits', 'seva_task_people', 'user_hosts', 'user_days'];   // v0.48: + Host Admins, days active   // tables where a person has at most one row per thing: theirs wins if both have one
  const plain = ['messages', 'feedback', 'person_notes', 'seva_invites', 'contacts'];
  const up = (CATEGORY_RANK[a.category] || 0) > (CATEGORY_RANK[b.category] || 0) && !(a.category === 'initiate' && b.initiate_revoked_at);
  await db.batch([
    ...keyed.map((x) => db.prepare(`UPDATE OR IGNORE ${x} SET user_id = ?2 WHERE user_id = ?1`).bind(from, into)),
    ...keyed.map((x) => db.prepare(`DELETE FROM ${x} WHERE user_id = ?1`).bind(from)),
    ...plain.map((x) => db.prepare(`UPDATE ${x} SET user_id = ?2 WHERE user_id = ?1`).bind(from, into)),
    db.prepare('UPDATE checkins SET by_user = ?2 WHERE by_user = ?1').bind(from, into),
    db.prepare('UPDATE buddies SET inviter_id = ?2 WHERE inviter_id = ?1').bind(from, into),
    db.prepare('UPDATE buddies SET invitee_id = ?2 WHERE invitee_id = ?1').bind(from, into),
    db.prepare('UPDATE users SET mentor_id = ?2 WHERE mentor_id = ?1').bind(from, into),
    db.prepare('UPDATE user_aliases SET user_id = ?2 WHERE user_id = ?1').bind(from, into),
    db.prepare(`UPDATE users SET phone = COALESCE(phone, ?2), zip = COALESCE(zip, ?3), culture = COALESCE(culture, ?4), mentor_id = COALESCE(mentor_id, ?5),
      journey_level = COALESCE(journey_level, ?6), sevadar = MAX(sevadar, ?7), declined_at = COALESCE(declined_at, ?8), created_at = MIN(created_at, ?9),
      initiate_confirmed_at = COALESCE(initiate_confirmed_at, ?10) WHERE id = ?1`)
      .bind(into, a.phone, a.zip, a.culture, a.mentor_id === into ? null : a.mentor_id, a.journey_level, a.sevadar || 0, a.declined_at, a.created_at, a.initiate_confirmed_at),
    ...(up ? [db.prepare('UPDATE users SET category = ?2, category_at = ?3 WHERE id = ?1').bind(into, a.category, now())] : []),
    db.prepare('DELETE FROM users WHERE id = ?1').bind(from)
  ]);
}

// Find a person by email, or add them (manual RSVP / check-in by an admin). Merged into their account when they sign in.
async function personByEmail(db, email, name, phone) {
  email = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw bad('Please enter a valid email address.');
  const u = await db.prepare('SELECT id FROM users WHERE lower(email) = ?1 ORDER BY (provider = \'manual\'), last_seen_at DESC LIMIT 1').bind(email).first();
  if (u) return u.id;
  const id = 'manual:' + email, t = now();
  await db.prepare('INSERT INTO users (id, provider, email, name, phone, created_at, last_seen_at) VALUES (?1, \'manual\', ?2, ?3, ?4, ?5, ?5)')
    .bind(id, email, str(name, 80) || email.split('@')[0], normPhone(phone), t).run();
  return id;
}

function validateEvent(b, partial) {
  const o = {};
  if (!partial || b.title !== undefined) { o.title = str(b.title, 120); if (!o.title) throw bad('Title is required'); }
  if (b.description !== undefined) o.description = str(b.description, 4000);
  if (!partial || b.format !== undefined) {
    if (!['in_person', 'online', 'hybrid'].includes(b.format)) throw bad('Format must be in_person, online or hybrid');
    o.format = b.format;
  }
  if (b.venue !== undefined) o.venue = str(b.venue, 120);
  if (b.address !== undefined) o.address = str(b.address, 300);
  if (b.onlineUrl !== undefined) {
    o.online_url = str(b.onlineUrl, 500);
    if (o.online_url && !/^https:\/\//i.test(o.online_url)) throw bad('Online link must start with https://');
  }
  if (!partial || b.startsAt !== undefined) { o.starts_at = Number(b.startsAt); if (!Number.isFinite(o.starts_at)) throw bad('Start time is required'); }
  if (!partial || b.endsAt !== undefined) { o.ends_at = Number(b.endsAt); if (!Number.isFinite(o.ends_at)) throw bad('End time is required'); }
  if (o.starts_at && o.ends_at && o.ends_at <= o.starts_at) throw bad('End time must be after the start time');
  if (b.timezone !== undefined) o.timezone = str(b.timezone, 60) || 'America/Chicago';
  if (b.access !== undefined) { if (!ACCESS_LEVELS.includes(b.access)) throw bad('Access must be public, satsang or initiates'); o.access = b.access; }
  if (b.kind !== undefined) {
    const k = b.kind === 'intro' ? 'talk' : b.kind;   // v0.46: "Public Intro" is now a Talk
    if (!EVENT_KINDS.includes(k)) throw bad('Type must be one of: ' + EVENT_KINDS.join(', ')); o.kind = k;
  }
  if (b.children !== undefined) o.children = b.children ? 1 : 0;
  if (b.locationKind !== undefined) { if (!LOCATION_KINDS.includes(b.locationKind)) throw bad('Location must be center, home, partner or other'); o.location_kind = b.locationKind; }
  if (b.city !== undefined) o.place_city = str(b.city, 60);
  if (b.placeId !== undefined) o.place_id = str(b.placeId, 60) || null;
  return o;
}
/* v0.46: the event model (docs/EVENT-MODEL.md). Applied to the event as it will be after the change (cur = the stored event, if any).
 * Channel: online and hybrid need a join link; in person never keeps one. Location (in person and hybrid):
 * center = the center's name and address; home = the city only, never a street address, never Public;
 * partner / other = a name and an address (copied from a saved place when one is picked). */
const LOCATION_KINDS = ['center', 'home', 'partner', 'other'];
const CENTER_PLACE = { name: 'SOS Minneapolis Meditation Center', address: '4054 Van Buren St NE, Columbia Heights, MN 55421' };
async function applyEventModel(db, o, cur) {
  const v = (k, d) => (o[k] !== undefined ? o[k] : cur && cur[k] !== undefined && cur[k] !== null ? cur[k] : d);
  const format = v('format', 'in_person'), access = v('access', 'public');
  let lk = v('location_kind', 'center');
  if (format === 'in_person') o.online_url = null;
  else if (!v('online_url', '')) throw bad(format === 'online' ? 'Add the join link for this online event (https://…).' : 'Add the join link for the online part of this hybrid event (https://…).');
  if (format === 'online') { o.venue = null; o.address = null; o.place_city = null; o.place_id = null; o.location_kind = 'center'; return o; }
  if (o.place_id) {   // picked from the saved places: copy its kind, name and address
    const pl = await db.prepare('SELECT * FROM places WHERE id = ?1').bind(o.place_id).first();
    if (!pl) throw bad('That saved place was not found. Choose another or type the place.');
    lk = o.location_kind = pl.kind; o.venue = pl.name; o.address = pl.address;
  }
  if (lk === 'center') { o.location_kind = 'center'; o.venue = CENTER_PLACE.name; o.address = CENTER_PLACE.address; o.place_city = null; o.place_id = null; }
  else if (lk === 'home') {
    if (access === 'public') throw bad('A program in a private home can\u2019t be Public. Choose the audience Community or Initiates.');
    const city = v('place_city', '');
    if (!city) throw bad('Add the city of the private home (only the city is shown; share the address privately).');
    o.location_kind = 'home'; o.place_city = city; o.venue = 'Private home'; o.address = null; o.place_id = null;
  } else {
    const nm = v('venue', ''), ad = v('address', '');
    if (!nm || nm === CENTER_PLACE.name || nm === 'Private home') throw bad(lk === 'partner' ? 'Add the partner organization\u2019s name.' : 'Add the name of the place.');
    if (!ad) throw bad('Add the address of ' + nm + '.');
    o.location_kind = lk; o.place_city = null;
  }
  return o;
}
/* ---------- SRM: event types, people stages and status (see SOSMN-SRM.md) ---------- */
// v0.46: ten program types (docs/EVENT-MODEL.md). "intro" (Public Intro) became "talk".
const EVENT_KINDS = ['talk', 'symposium', 'workshop', 'satsang', 'darshan', 'celebration', 'retreat', 'camp', 'cooking', 'festival'];
const STAGES = ['potential', 'new', 'seeker', 'satsangi', 'initiate'];
const SET_STAGES = ['potential', 'new', 'seeker'];         // the stages an admin can hand-set; Satsangi / Initiate come from category
const STATUSES = ['active', 'drifted', 'dropped', 'passive', 'declined'];
const MILESTONES = ['challenge_done', 'questions_clear', 'met_master'];
const ORIENTATION = { workshops: 5, challenges: 2 };        // a Seeker's orientation: 5 workshops and 2 challenges
const SATSANGI_HINT = 6;                                     // satsangs in 90 days that suggest flagging someone as Satsangi
const DAY_MS = 86400000;
const NOTE_DAYS = 7;                                         // visitor log: notes can be left until 7 days after the event
// Stage (only moves up): Potential = we only have their details · New = signed up for an event, not come yet ·
// Seeker = has come · Satsangi = flagged by an admin (sees Community events) · Initiate = permanent
function calcStage(r) {
  if (r.category === 'initiate') return 'initiate';
  if (r.category === 'friend') return 'satsangi';
  if (r.visits) return 'seeker';
  if (r.rsvps) return 'new';
  return 'potential';
}
// Status: Declined and Passive are chosen; the others follow the last visit
function calcStatus(r, t) {
  if (r.declinedAt) return 'declined';
  if (r.passiveAt) return 'passive';
  if (!r.lastVisitAt) return null;
  if (r.lastVisitAt >= t - 60 * DAY_MS) return 'active';
  if (r.lastVisitAt >= t - 365 * DAY_MS) return 'drifted';
  return 'dropped';
}
const calcJourney = calcStage;   // older name, kept for tests and callers
async function journeyRows(db, t, userId) {
  const res = await db.prepare(`SELECT u.id AS userId, u.name, u.email, u.phone, u.sms_ok AS smsOk, u.category, u.created_at AS createdAt, u.last_seen_at AS lastSeenAt,
      u.blocked_at AS blockedAt, u.journey_level AS override, u.mentor_id AS mentorId, (SELECT m.name FROM users m WHERE m.id = u.mentor_id) AS mentorName,
      u.provider_name AS providerName, u.name_edited AS nameEdited, u.zip, u.declined_at AS declinedAt, u.passive_at AS passiveAt, u.passive_reason AS passiveReason, u.sevadar,
      u.initiate_confirmed_at AS initiateConfirmedAt, u.initiate_revoked_at AS initiateRevokedAt,
      (SELECT COUNT(*) FROM challenge_shares cs WHERE cs.user_id = u.id) AS shares,
      COUNT(c.event_id) AS visits, MIN(c.checked_in_at) AS firstVisitAt, MAX(c.checked_in_at) AS lastVisitAt,
      COALESCE(SUM(c.guests), 0) AS guestsBrought,
      COALESCE(SUM(e.kind IN ('intro', 'talk', 'workshop')), 0) AS intros, /* v0.46: a Talk or a Workshop counts as an intro */ COALESCE(SUM(e.kind = 'workshop'), 0) AS workshops,
      COALESCE(SUM(e.kind = 'workshop' AND c.checked_in_at >= ?1), 0) AS workshops90,
      COALESCE(SUM(e.kind = 'satsang'), 0) AS satsangs, COALESCE(SUM(e.kind = 'satsang' AND c.checked_in_at >= ?1), 0) AS satsangs90,
      COALESCE(SUM(e.kind = 'darshan'), 0) AS darshans, COALESCE(SUM(e.kind = 'retreat'), 0) AS retreats,
      (SELECT group_concat(ms.kind) FROM milestones ms WHERE ms.user_id = u.id) AS milestones,
      (SELECT COUNT(*) FROM rsvps r WHERE r.user_id = u.id AND r.status IN ('going', 'maybe')) AS rsvps,
      (SELECT COUNT(*) FROM event_views v WHERE v.user_id = u.id) AS viewed
    FROM users u LEFT JOIN checkins c ON c.user_id = u.id LEFT JOIN events e ON e.id = c.event_id
    ${userId ? 'WHERE u.id = ?2' : ''} GROUP BY u.id`).bind(...(userId ? [t - 90 * DAY_MS, userId] : [t - 90 * DAY_MS])).all();
  return res.results.map((r) => {
    r.milestones = String(r.milestones || '').split(',').filter(Boolean);
    r.computed = calcStage(r);
    // A hand-set Potential / New / Seeker is used until the calculated stage goes past it (stages only move up)
    r.level = SET_STAGES.includes(r.override) && STAGES.indexOf(r.override) > STAGES.indexOf(r.computed) ? r.override : r.computed;
    r.stage = r.level;
    r.status = calcStatus(r, t);
    r.drifting = r.status === 'drifted';
    r.challenges = (r.shares || 0) + (r.milestones.includes('challenge_done') && !r.shares ? 1 : 0);
    r.orientationDone = r.workshops >= ORIENTATION.workshops && r.challenges >= ORIENTATION.challenges;
    return r;
  });
}
/* ---------- v0.48: the SRM portal (sosmn.org/srm) for Host Admins. Spec: docs/SRM-PORTAL.md ---------- */
// The seekers assigned to a Host Admin (a Set of user ids)
async function hostSeekers(db, email) {
  return new Set((await db.prepare('SELECT user_id FROM user_hosts WHERE host_email = ?1').bind(String(email).toLowerCase()).all()).results.map((x) => x.user_id));
}
// Who may open a seeker in the portal: their own Host Admins; Admins and Super Admins anyone
async function srmCanSee(db, s, uid) {
  if (ADMIN_ROLES.includes(s.role)) return true;
  return !!(await db.prepare('SELECT 1 FROM user_hosts WHERE user_id = ?1 AND host_email = ?2').bind(uid, s.email.toLowerCase()).first());
}
// A day someone used sosmn.org or Copilot (one row a day per app)
function noteDay(db, uid, app, t) { return db.prepare('INSERT OR IGNORE INTO user_days (user_id, day, app) VALUES (?1, ?2, ?3)').bind(uid, centerDay(t), app); }
// Engagement for a set of seekers: check-ins, upcoming RSVPs, days active, the last contact, their Host Admins
async function engagement(db, rows, t) {
  const ids = new Set(rows.map((r) => r.userId)), mine = (x) => ids.has(x.user_id);
  const d = (n) => centerDay(t - n * DAY_MS);
  const [ci, last, up, days, con, hosts] = await Promise.all([
    db.prepare('SELECT user_id, SUM(checked_in_at >= ?1) AS c30, COUNT(*) AS c90 FROM checkins WHERE checked_in_at >= ?2 GROUP BY user_id').bind(t - 30 * DAY_MS, t - 90 * DAY_MS).all(),
    db.prepare(`SELECT c.user_id, c.checked_in_at AS at, e.title, e.kind FROM checkins c JOIN events e ON e.id = c.event_id
      WHERE c.checked_in_at = (SELECT MAX(c2.checked_in_at) FROM checkins c2 WHERE c2.user_id = c.user_id)`).all(),
    db.prepare(`SELECT r.user_id, r.status, e.id AS eventId, e.title, e.starts_at AS startsAt FROM rsvps r JOIN events e ON e.id = r.event_id
      WHERE r.status IN ('going', 'maybe') AND e.ends_at >= ?1 AND e.status != 'cancelled' ORDER BY e.starts_at`).bind(t).all(),
    db.prepare(`SELECT user_id, app, SUM(day >= ?1) AS d7, SUM(day >= ?2) AS d30, COUNT(*) AS d90 FROM user_days WHERE day >= ?3 GROUP BY user_id, app`).bind(d(6), d(29), d(89)).all(),
    db.prepare(`SELECT c.user_id, c.by_email, c.via, c.at, u.name FROM contacts c LEFT JOIN users u ON lower(u.email) = c.by_email
      WHERE c.at = (SELECT MAX(c2.at) FROM contacts c2 WHERE c2.user_id = c.user_id)`).all(),
    db.prepare(`SELECT h.user_id, h.host_email, u.name FROM user_hosts h LEFT JOIN users u ON lower(u.email) = h.host_email`).all()]);
  const E = {};
  rows.forEach((r) => { E[r.userId] = { checkins30: 0, checkins90: 0, lastCheckin: null, upcoming: [], days: { site: { d7: 0, d30: 0, d90: 0 }, copilot: { d7: 0, d30: 0, d90: 0 } }, lastContact: null, hosts: [] }; });
  ci.results.filter(mine).forEach((x) => { E[x.user_id].checkins30 = x.c30 || 0; E[x.user_id].checkins90 = x.c90 || 0; });
  last.results.filter(mine).forEach((x) => { E[x.user_id].lastCheckin = { at: x.at, title: x.title, kind: x.kind === 'intro' ? 'talk' : x.kind }; });
  up.results.filter(mine).forEach((x) => { E[x.user_id].upcoming.push({ eventId: x.eventId, title: x.title, startsAt: x.startsAt, status: x.status }); });
  days.results.filter(mine).forEach((x) => { if (E[x.user_id].days[x.app]) E[x.user_id].days[x.app] = { d7: x.d7 || 0, d30: x.d30 || 0, d90: x.d90 || 0 }; });
  con.results.filter(mine).forEach((x) => { E[x.user_id].lastContact = { at: x.at, via: x.via, byEmail: x.by_email, byName: x.name || x.by_email }; });
  hosts.results.filter(mine).forEach((x) => { E[x.user_id].hosts.push({ email: x.host_email, name: x.name || x.host_email }); });
  return E;
}
// The people who can be a seeker's Host Admin: the center team (Host Admins, Admins, Super Admins)
async function hostChoices(env, db) {
  const st = (await db.prepare(`SELECT s.email, s.role, u.name FROM staff s LEFT JOIN users u ON lower(u.email) = s.email WHERE s.role IN ('host', 'admin')`).all()).results;
  const owners = (env.ADMIN_EMAILS || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean).filter((e) => !st.some((x) => x.email === e));
  const on = owners.length ? (await Promise.all(owners.map((e) => db.prepare('SELECT name FROM users WHERE lower(email) = ?1').bind(e).first()))) : [];
  return st.map((x) => ({ email: x.email, name: x.name || x.email, role: x.role })).concat(owners.map((e, i) => ({ email: e, name: (on[i] && on[i].name) || e, role: 'owner' })))
    .sort((a, b) => a.name.localeCompare(b.name));
}
const VIA = ['email', 'text', 'whatsapp'];
const TEMPLATE_KINDS = ['first_rsvp', 'getting_started', 'first_visit', 'no_show', 'welcome_back', 'orientation', 'keep_it_up', 'away1', 'away2', 'away3'];
/* v0.49 (B-035): the Host Admin as a seeker's mentor. Mentor and Host Admins stay separate; only for seekers they're linked:
 * - assigning a Host Admin to a seeker (not Satsangi or Initiate) who has no mentor makes that Host Admin their mentor (mentor_auto = 1);
 * - a mentor set by hand (mentor_auto = 0) always wins; Satsangis and Initiates get a mentor separately;
 * - removing the Host Admin who is the automatic mentor moves the mentor to the next Host Admin (or none). */
async function syncAutoMentors(db, ids, hostEmail, removed) {
  const hu = await db.prepare('SELECT id FROM users WHERE lower(email) = ?1 ORDER BY (provider = \'manual\'), created_at LIMIT 1').bind(hostEmail).first();
  for (const uid of ids) {
    const u = await db.prepare('SELECT mentor_id, mentor_auto, category, journey_level FROM users WHERE id = ?1').bind(uid).first();
    if (!u) continue;
    if (!removed) {
      const seeker = !['friend', 'initiate'].includes(u.category);   // category friend = Satsangi (stage comes from category)
      if (!u.mentor_id && seeker && hu && hu.id !== uid) await db.prepare('UPDATE users SET mentor_id = ?2, mentor_auto = 1 WHERE id = ?1').bind(uid, hu.id).run();
    } else if (u.mentor_auto === 1 && hu && u.mentor_id === hu.id) {
      const next = await db.prepare(`SELECT u2.id FROM user_hosts h JOIN users u2 ON lower(u2.email) = h.host_email WHERE h.user_id = ?1 AND u2.id != ?1
        ORDER BY h.assigned_at, h.host_email LIMIT 1`).bind(uid).first();
      await db.prepare('UPDATE users SET mentor_id = ?2, mentor_auto = ?3 WHERE id = ?1').bind(uid, next ? next.id : null, next ? 1 : null).run();
    }
  }
}
// Host Admins check people in from the start of the event day until 7 days after the event day (as in admin since v0.38)
function srmCheckinOpen(ev, t) { return t >= hostWindowFor(ev)[0] && t <= centerDayStart(ev.ends_at) + 8 * DAY_MS; }
function maskEmail(e) { const [a, d] = String(e || '').split('@'); return d ? a.slice(0, 2) + '•••@' + d : ''; }
// Possible duplicates (v0.48): same name, or the same phone number (last 10 digits)
async function possibleDuplicates(db) {
  const rows = (await db.prepare(`SELECT id, name, email, provider, phone, last_seen_at, created_at, (SELECT COUNT(*) FROM checkins c WHERE c.user_id = users.id) AS visits FROM users`).all()).results;
  const gone = new Set((await db.prepare('SELECT a, b FROM dup_dismissed').all()).results.map((x) => x.a + '|' + x.b));
  const by = {}, pairs = [], seen = new Set();
  rows.forEach((x) => {
    const n = String(x.name || '').trim().toLowerCase().replace(/\s+/g, ' '), p = String(x.phone || '').replace(/\D/g, '').slice(-10);
    if (n.length >= 4 && n.includes(' ')) (by['n:' + n] = by['n:' + n] || []).push(x);
    if (p.length === 10) (by['p:' + p] = by['p:' + p] || []).push(x);
  });
  Object.keys(by).forEach((k) => {
    const g = by[k]; if (g.length < 2 || g.length > 5) return;
    for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) {
      const [a, b] = [g[i], g[j]].sort((x, y) => (x.id < y.id ? -1 : 1)), id = a.id + '|' + b.id;
      if (gone.has(id) || seen.has(id)) continue;
      seen.add(id);
      const one = (x) => ({ userId: x.id, name: x.name, email: x.email, signedIn: x.provider !== 'manual', lastSeenAt: x.last_seen_at, createdAt: x.created_at, visits: x.visits });
      pairs.push({ why: k.startsWith('n:') ? 'Same name' : 'Same phone number', a: one(a), b: one(b) });
    }
  });
  return pairs.slice(0, 100);
}

// The follow-ups list (admin → Follow-ups, and the SRM portal for the seekers assigned to a Host Admin)
async function buildFollowups(db, t, canSend, onlyUids) {
    const rows = (await journeyRows(db, t)).filter((r) => !r.blockedAt && (!onlyUids || onlyUids.has(r.userId))), by = Object.fromEntries(rows.map((r) => [r.userId, r]));
    const handled = new Set((await db.prepare('SELECT user_id, kind, ref FROM followups').all()).results.map((x) => x.user_id + '|' + x.kind + '|' + x.ref));
    const items = [];
    const add = (kind, ref, uid, extra) => { const r = by[uid]; if (!r || handled.has(uid + '|' + kind + '|' + ref)) return;
      items.push({ kind, ref: String(ref), userId: uid, name: r.name, email: canSend ? r.email : null, phone: canSend ? r.phone || null : null, smsOk: canSend && !!r.smsOk, level: r.level, status: r.status, visits: r.visits, lastVisitAt: r.lastVisitAt, mentorName: r.mentorName || null,
        workshops: r.workshops, challenges: r.challenges, satsangs90: r.satsangs90, ...extra }); };
    // v0.49 (B-036): the follow-ups, agreed with Arvind on Dec 24, 2026 (project doc SOSMN-FOLLOWUP-TEMPLATES.md)
    const W = 7 * DAY_MS;
    const goingSoon = new Set((await db.prepare(`SELECT DISTINCT r.user_id FROM rsvps r JOIN events e ON e.id = r.event_id
        WHERE r.status = 'going' AND e.ends_at >= ?1 AND e.status != 'cancelled'`).bind(t).all()).results.map((x) => x.user_id));
    const recent5w = Object.fromEntries((await db.prepare('SELECT user_id, COUNT(*) AS n FROM checkins WHERE checked_in_at >= ?1 GROUP BY user_id').bind(t - 5 * W).all()).results.map((x) => [x.user_id, x.n]));
    const contacted4w = new Set((await db.prepare('SELECT DISTINCT user_id FROM contacts WHERE at >= ?1').bind(t - 4 * W).all()).results.map((x) => x.user_id));
    // A. Coming for the first time: someone who has never checked in says Going to an upcoming program
    (await db.prepare(`SELECT r.user_id, e.id AS event_id, e.title, e.starts_at FROM rsvps r JOIN events e ON e.id = r.event_id
        WHERE r.status = 'going' AND e.status != 'cancelled' AND e.starts_at > ?1 AND e.starts_at <= ?2
        AND NOT EXISTS (SELECT 1 FROM checkins c WHERE c.user_id = r.user_id) ORDER BY e.starts_at`).bind(t, t + 30 * DAY_MS).all()).results
      .forEach((x) => add('first_rsvp', x.event_id, x.user_id, { eventId: x.event_id, eventTitle: x.title, at: x.starts_at, eventStart: x.starts_at }));
    // 2. Welcome: first check-in in the last 14 days
    (await db.prepare(`SELECT c.user_id, c.event_id, c.checked_in_at, e.title, e.starts_at FROM checkins c JOIN events e ON e.id = c.event_id
        WHERE c.checked_in_at >= ?1 AND c.checked_in_at = (SELECT MIN(c2.checked_in_at) FROM checkins c2 WHERE c2.user_id = c.user_id)`).bind(t - 14 * DAY_MS).all()).results
      .forEach((x) => add('first_visit', x.event_id, x.user_id, { eventId: x.event_id, eventTitle: x.title, at: x.checked_in_at, eventStart: x.starts_at }));
    // 1 and 3. Said Going but didn't come (programs that ended in the last 14 days): never been → "trouble getting started?"; been before → "missed you"
    (await db.prepare(`SELECT r.user_id, e.id AS event_id, e.title, e.starts_at,
        (SELECT COUNT(*) FROM checkins c3 WHERE c3.user_id = r.user_id AND c3.checked_in_at < e.starts_at) AS before FROM rsvps r JOIN events e ON e.id = r.event_id
        LEFT JOIN checkins c ON c.event_id = r.event_id AND c.user_id = r.user_id
        WHERE r.status = 'going' AND c.user_id IS NULL AND e.status != 'cancelled' AND e.ends_at < ?1 AND e.ends_at >= ?2`).bind(t, t - 14 * DAY_MS).all()).results
      .forEach((x) => add(x.before ? 'no_show' : 'getting_started', x.event_id, x.user_id, { eventId: x.event_id, eventTitle: x.title, at: x.starts_at, eventStart: x.starts_at }));
    // 7. Welcome back: checked in (in the last 14 days) after 5 or more weeks away
    (await db.prepare(`SELECT c.user_id, c.event_id, c.checked_in_at, e.title, e.starts_at FROM checkins c JOIN events e ON e.id = c.event_id
        WHERE c.checked_in_at >= ?1 AND (SELECT MAX(c2.checked_in_at) FROM checkins c2 WHERE c2.user_id = c.user_id AND c2.checked_in_at < c.checked_in_at) <= c.checked_in_at - ?2`).bind(t - 14 * DAY_MS, 5 * W).all()).results
      .forEach((x) => add('welcome_back', x.event_id, x.user_id, { eventId: x.event_id, eventTitle: x.title, at: x.checked_in_at, eventStart: x.starts_at }));
    rows.forEach((r) => {
      // 4–6. Reminders for people who came 2+ times: 3–5, 5–10, 10+ weeks away (up to 12 months). Once per absence (ref = their last visit);
      //      only the step they're at now; none when they've said Going to an upcoming program.
      const away = r.lastVisitAt ? t - r.lastVisitAt : 0;
      if (r.visits >= 2 && away >= 3 * W && away <= 365 * DAY_MS && !goingSoon.has(r.userId)) add(away < 5 * W ? 'away1' : away < 10 * W ? 'away2' : 'away3', r.lastVisitAt, r.userId, { at: r.lastVisitAt });
      // 8. Keep it up: 3+ check-ins in the last 5 weeks and nobody on the team contacted them in 4 weeks (ref = the 4-week period)
      if ((recent5w[r.userId] || 0) >= 3 && !contacted4w.has(r.userId)) add('keep_it_up', Math.floor(t / (4 * W)), r.userId, { at: r.lastVisitAt });
      // 9. Finished the Seeker orientation (5 workshops, 2 challenges) → congratulate, talk about satsang
      if (r.level === 'seeker' && r.orientationDone && r.status === 'active') add('orientation', '', r.userId, { at: r.lastVisitAt });
      // Admin tasks: comes to satsang regularly but isn't flagged Satsangi yet; coming regularly but has no mentor yet
      if (r.level === 'seeker' && r.satsangs90 >= SATSANGI_HINT) add('satsangi', '', r.userId, { at: r.lastVisitAt });
      if (r.visits >= 2 && !r.mentorId && r.level !== 'initiate' && r.status === 'active') add('mentor', '', r.userId, { at: r.lastVisitAt });
    });
    for (let i = items.length - 1; i >= 0; i--) { const r = by[items[i].userId]; if (r.declinedAt || (r.passiveAt && items[i].kind !== 'first_visit')) items.splice(i, 1); }
    const order = Object.fromEntries(['first_rsvp', 'getting_started', 'first_visit', 'no_show', 'welcome_back', 'orientation', 'keep_it_up', 'away1', 'away2', 'away3', 'satsangi', 'mentor'].map((k, i) => [k, i]));
    items.sort((a, b) => order[a.kind] - order[b.kind] || (b.at || 0) - (a.at || 0));
    const counts = {}; items.forEach((x) => { counts[x.kind] = (counts[x.kind] || 0) + 1; });
    return { items, counts, at: t };
}
function validateChallenge(b, partial) {
  const o = {};
  const int = (v, lo, hi, name) => { const n = Math.round(Number(v)); if (!Number.isFinite(n) || n < lo || n > hi) throw bad(name + ' must be between ' + lo + ' and ' + hi); return n; };
  if (!partial || b.title !== undefined) { o.title = str(b.title, 100); if (!o.title) throw bad('Title is required'); }
  if (b.description !== undefined) o.description = str(b.description, 600);
  if (!partial || b.kind !== undefined) { if (!['daily_sitting', 'checkins', 'education'].includes(b.kind)) throw bad('Type must be daily_sitting, checkins or education'); o.kind = b.kind; }
  if (b.minutesChoices !== undefined) {
    const ch = String(b.minutesChoices || '').split(/[,\s]+/).filter(Boolean).map((x) => Math.round(Number(x)));
    if (ch.some((x) => !(x >= 1 && x <= 180))) throw bad('Minute choices must be numbers between 1 and 180, e.g. 10, 15, 20');
    o.minutes_choices = [...new Set(ch)].sort((a, c) => a - c).join(',');
  }
  if (b.rampTo !== undefined) o.ramp_to = int(b.rampTo || 0, 0, 180, 'Grow to (minutes)');
  if (b.material !== undefined) { if (!['', 'quote', 'article', 'book', 'video', 'quiz'].includes(b.material)) throw bad('Material must be quote, article, book, video or quiz'); o.material = b.material; }
  if (b.cadence !== undefined) { if (!['', 'day', 'week', 'month'].includes(b.cadence)) throw bad('How often must be day, week or month'); o.cadence = b.cadence; }
  if (b.perPeriod !== undefined) o.per_period = int(b.perPeriod || 0, 0, 50, 'Items per period');
  if (b.itemPoints !== undefined) o.item_points = int(b.itemPoints || 0, 0, 1000, 'Points per item');
  if (b.signup !== undefined) o.signup = b.signup ? 1 : 0;
  if (b.nextOf !== undefined) o.next_of = b.nextOf ? str(b.nextOf, 60) : null;
  if (b.days !== undefined) o.days = int(b.days, 1, 365, 'Days');
  if (b.minutes !== undefined) o.minutes = int(b.minutes, 0, 600, 'Minutes');
  if (b.target !== undefined) o.target = int(b.target, 0, 1000, 'Target');
  if (b.audience !== undefined) { if (!['all', 'seeker', 'initiate'].includes(b.audience)) throw bad('Audience must be all, seeker or initiate'); o.audience = b.audience; }
  if (b.points !== undefined) o.points = int(b.points, 0, 10000, 'Points');
  if (b.priority !== undefined) o.priority = int(b.priority, 0, 10000, 'Priority');
  if (b.active !== undefined) o.active = b.active ? 1 : 0;
  return o;
}
function challengeOut(r) {
  return { id: r.id, title: r.title, description: r.description, kind: r.kind, days: r.days, minutes: r.minutes, target: r.target,
    minutesChoices: r.minutes_choices ? String(r.minutes_choices).split(',').map(Number) : [], rampTo: r.ramp_to || 0,
    material: r.material || '', cadence: r.cadence || '', perPeriod: r.per_period || 0, itemPoints: r.item_points || 0,
    signup: !!r.signup, nextOf: r.next_of || null,
    audience: r.audience, points: r.points, priority: r.priority, active: !!r.active, updatedAt: r.updated_at };
}
/* ---------------- Library (v0.20): the center's approved articles, books and videos ---------------- */
// Topics for the knowledge library (Learn): filters, related items and search
const TOPICS = { basics: 'Meditation basics', science: 'The science of meditation', masters: 'The Masters', satsang: 'Satsang & community', ethics: 'Ethical living',
  health: 'Health & wellbeing', peace: 'Inner & outer peace', seva: 'Seva', family: 'Family & youth' };
// A quiz: 5–20 questions (10 recommended), each with 2–4 options (yes/no is just two options), the right answer and a short explanation
function validateQuiz(raw) {
  let z = raw; if (typeof z === 'string') { try { z = JSON.parse(z || '{}'); } catch { throw bad('The quiz could not be read'); } }
  const qs = Array.isArray(z && z.questions) ? z.questions : [];
  if (qs.length > 20) throw bad('A quiz can have up to 20 questions');
  const questions = qs.map((x, i) => {
    const q = str(x && x.q, 300), options = (Array.isArray(x && x.options) ? x.options : []).map((o) => str(o, 160)).filter(Boolean), answer = Number(x && x.answer);
    if (!q) throw bad('Question ' + (i + 1) + ' has no text');
    if (options.length < 2 || options.length > 4) throw bad('Question ' + (i + 1) + ' needs 2 to 4 options');
    if (!Number.isInteger(answer) || answer < 0 || answer >= options.length) throw bad('Question ' + (i + 1) + ': choose the correct option');
    return { q, options, answer, explain: str(x.explain, 400) || '', source: str(x.source, 200) || '' };
  });
  const related = (Array.isArray(z && z.related) ? z.related : []).map((r) => str(r, 80)).filter(Boolean).slice(0, 6);
  return { questions, related, reviewNote: str(z && z.reviewNote, 300) || '' };
}
function validateLibrary(b, partial) {
  const o = {};
  const int = (v, lo, hi, name) => { const n = Math.round(Number(v)); if (!Number.isFinite(n) || n < lo || n > hi) throw bad(name + ' must be between ' + lo + ' and ' + hi); return n; };
  if (!partial || b.kind !== undefined) { if (!['article', 'book', 'video', 'quiz'].includes(b.kind)) throw bad('Type must be article, book, video or quiz'); o.kind = b.kind; }
  if (!partial || b.title !== undefined) { o.title = str(b.title, 200); if (!o.title) throw bad('Title is required'); }
  if (b.author !== undefined) o.author = str(b.author, 120) || '';
  if (b.url !== undefined) {
    const u = str(b.url, 600) || '';
    if (u && !/^https:\/\/[^\s]+$/i.test(u)) throw bad('Links must start with https://');
    const yt = u && youtubeId(u); o.url = yt ? 'https://www.youtube.com/watch?v=' + yt : u;
  }
  if (b.summary !== undefined) o.summary = str(b.summary, 800) || '';
  if (b.image !== undefined) { const im = (str(b.image, 600) || '').replace(/^http:\/\//i, 'https://'); if (im && !/^https:\/\//i.test(im)) throw bad('The picture link must start with https://'); o.image = im; }
  if (b.isbn !== undefined) { const i = String(b.isbn || '').replace(/[^0-9Xx]/g, '').toUpperCase(); if (i && i.length !== 10 && i.length !== 13) throw bad('ISBN must have 10 or 13 digits'); o.isbn = i; }
  if (b.chapters !== undefined) o.chapters = int(b.chapters || 0, 0, 300, 'Chapters');
  if (b.minutes !== undefined) o.minutes = int(b.minutes || 0, 0, 1000, 'Minutes');
  // v0.36: a video's exact length (Today shows talks under 3 minutes); minutes follow it when not given
  if (b.seconds !== undefined) { o.seconds = int(b.seconds || 0, 0, 60000, 'Seconds'); if (b.minutes === undefined) o.minutes = o.seconds ? Math.max(1, Math.round(o.seconds / 60)) : 0; }
  if (b.status !== undefined) { if (!['draft', 'approved'].includes(b.status)) throw bad('Status must be draft or approved'); o.status = b.status; }
  if (b.priority !== undefined) o.priority = int(b.priority, 0, 10000, 'Priority');
  if (b.body !== undefined) o.body = String(b.body == null ? '' : b.body).replace(/\r\n/g, '\n').slice(0, 30000);
  if (b.icon !== undefined) o.icon = str(b.icon, 8) || '';
  if (b.topics !== undefined) {
    const t = (Array.isArray(b.topics) ? b.topics : String(b.topics || '').split(',')).map((x) => String(x).trim()).filter(Boolean);
    const badT = t.find((x) => !TOPICS[x]); if (badT) throw bad('Unknown topic: ' + badT);
    o.topics = [...new Set(t)].slice(0, 3).join(',');
  }
  if (b.pinned !== undefined) o.pinned = b.pinned ? 1 : 0;
  if (b.audience !== undefined) { if (!['all', 'seeker', 'initiate'].includes(b.audience)) throw bad('“For” must be everyone, not yet initiated, or initiates only'); o.audience = b.audience; }
  if (b.quiz !== undefined) o.quiz = JSON.stringify(validateQuiz(b.quiz));
  if (b.passMark !== undefined) o.pass_mark = int(b.passMark, 1, 20, 'Pass mark');
  if (b.retryMinutes !== undefined) o.retry_minutes = int(b.retryMinutes, 0, 1440, 'Minutes before trying again');
  return o;
}
function checkApproval(row) {   // what an item needs before seekers can see it
  if (row.status !== 'approved') return;
  if (row.kind === 'book' && !row.chapters) throw bad('Add the number of chapters before approving a book');
  if (row.kind === 'video' && !row.url) throw bad('Add the link before approving');
  if (row.kind === 'article' && !row.url && !String(row.body || '').trim()) throw bad('Add the article text or a link before approving');
  if (row.kind === 'quiz') {
    const n = (validateQuiz(row.quiz || '{}').questions || []).length;
    if (n < 5) throw bad('A quiz needs at least 5 questions before approving (10 recommended)');
    if ((row.pass_mark || 8) > n) throw bad('The pass mark is higher than the number of questions');
  }
}
function libraryOut(r, admin, stats) {
  let quiz = null; if (r.kind === 'quiz') { try { quiz = JSON.parse(r.quiz || '{}'); } catch { quiz = { questions: [] }; } }
  const o = { id: r.id, kind: r.kind, title: r.title, author: r.author || '', url: r.url || '', summary: r.summary || '', image: r.image || '',
    isbn: r.isbn || '', chapters: r.chapters || 0, minutes: r.minutes || 0, seconds: r.seconds || 0, priority: r.priority, updatedAt: r.updated_at,
    body: r.body || '', icon: r.icon || '', topics: String(r.topics || '').split(',').filter(Boolean), pinned: !!r.pinned, audience: r.audience || 'all' };
  if (quiz) { o.quiz = admin ? quiz : { questions: quiz.questions || [], related: quiz.related || [] }; o.passMark = r.pass_mark || 8; o.retryMinutes = r.retry_minutes ?? 10; }
  if (admin) { o.status = r.status; o.stats = stats || { open: 0, done: 0, pass: 0 }; }
  return o;
}
// Book look-up: a purchase link (Amazon and others), an ISBN or a title → details from Google Books / Open Library.
// Amazon pages can't be read automatically, but their links carry the ISBN-10 (the "/dp/" number) and usually the title.
function isbn10ok(x) { if (!/^\d{9}[\dX]$/.test(x)) return false; let s = 0; for (let i = 0; i < 10; i++) s += (x[i] === 'X' ? 10 : Number(x[i])) * (10 - i); return s % 11 === 0; }
function isbn13ok(x) { if (!/^97[89]\d{10}$/.test(x)) return false; let s = 0; for (let i = 0; i < 13; i++) s += Number(x[i]) * (i % 2 ? 3 : 1); return s % 10 === 0; }
function bookRef(input) {
  const raw = String(input || '').trim(), out = { isbn: '', title: '' };
  const digits = raw.replace(/[-\s]/g, '').toUpperCase();
  if (isbn13ok(digits) || isbn10ok(digits)) { out.isbn = digits; return out; }
  let u = null; try { u = new URL(raw); } catch { /* not a link */ }
  if (!u) { out.title = raw.slice(0, 200); return out; }
  const p = decodeURIComponent(u.pathname);
  const cands = [...p.matchAll(/(?:^|\/)(97[89]\d{10}|\d{9}[\dX])(?=\/|$|\?)/gi)].map((m) => m[1].toUpperCase())
    .concat([...p.matchAll(/\/(?:dp|gp\/product|product|ASIN)\/([0-9X]{10})/gi)].map((m) => m[1].toUpperCase()));
  const q = u.searchParams.get('isbn') || u.searchParams.get('ean'); if (q) cands.unshift(q.replace(/[^0-9X]/gi, '').toUpperCase());
  out.isbn = cands.find((c) => isbn13ok(c) || isbn10ok(c)) || '';
  const slug = p.split('/').filter(Boolean).find((x) => /[a-z].*-.*[a-z]/i.test(x) && !/^(dp|gp|product|books?|ref=)/i.test(x));
  if (slug) out.title = slug.replace(/\.html?$/i, '').replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
  return out;
}
function fromGoogleBooks(j) {
  const v = j && j.items && j.items[0] && j.items[0].volumeInfo; if (!v) return null;
  const ids = v.industryIdentifiers || [], isbn = ((ids.find((x) => x.type === 'ISBN_13') || ids.find((x) => x.type === 'ISBN_10') || {}).identifier) || '';
  const img = (v.imageLinks && (v.imageLinks.thumbnail || v.imageLinks.smallThumbnail)) || '';
  return { title: [v.title, v.subtitle].filter(Boolean).join(': '), author: (v.authors || []).join(', '), isbn,
    image: img.replace(/^http:\/\//, 'https://').replace(/&edge=curl/, ''), pages: v.pageCount || 0, about: String(v.description || '').replace(/<[^>]+>/g, '').slice(0, 600), source: 'Google Books' };
}
function fromOpenLibrary(j) {
  const d = j && j.docs && j.docs[0]; if (!d) return null;
  const isbn = (d.isbn || []).find((x) => x.length === 13) || (d.isbn || [])[0] || '';
  return { title: d.title || '', author: (d.author_name || []).join(', '), isbn,
    image: d.cover_i ? 'https://covers.openlibrary.org/b/id/' + d.cover_i + '-M.jpg' : '', pages: d.number_of_pages_median || 0, about: '', source: 'Open Library' };
}
async function lookupBook(input) {
  const ref = bookRef(input);
  if (!ref.isbn && !ref.title) throw bad('Paste a book link, an ISBN or a title');
  const get = async (u) => { try { const r = await fetch(u, { headers: { 'User-Agent': 'sosmn.org library (MinneapolisCenter@sos.org)' } }); return r.ok ? await r.json() : null; } catch { return null; } };
  const q = ref.isbn ? 'isbn:' + ref.isbn : 'intitle:' + ref.title;
  let found = fromGoogleBooks(await get('https://www.googleapis.com/books/v1/volumes?maxResults=1&q=' + encodeURIComponent(q)));
  if (!found) found = fromOpenLibrary(await get('https://openlibrary.org/search.json?limit=1&' + (ref.isbn ? 'isbn=' + ref.isbn : 'title=' + encodeURIComponent(ref.title))));
  if (found && !found.image && (found.isbn || ref.isbn)) found.image = 'https://covers.openlibrary.org/b/isbn/' + (found.isbn || ref.isbn) + '-M.jpg?default=false';   // 404 (not a blank picture) when there's no cover
  return { ref, found };
}
const code4 = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 10000).padStart(4, '0');
// Which events an admin change applies to: this one, this and following in the series, or the whole series
function scopeWhere(url, cur) {
  const sc = url.searchParams.get('scope');
  if (cur.series_id && sc === 'all') return { where: 'series_id = ?1', args: [cur.series_id] };
  if (cur.series_id && sc === 'future') return { where: 'series_id = ?1 AND starts_at >= ?2', args: [cur.series_id, cur.starts_at] };
  return { where: 'id = ?1', args: [cur.id] };
}
function csvCell(v) { v = v == null ? '' : String(v); return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }

/* ---------------- router ---------------- */
async function handle(request, env) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(request, env) });
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '');
  const db = env.DB;
  const J = (b, s) => json(request, env, b, s);
  let m;

  if (path === '/api/health') return J({ ok: true, time: now(), version: env.APP_VERSION || 'dev' });

  /* ---- "Test as" (local computer and test site only; production never turns this on) ----
   * Each role is a made-up test account set up exactly like a real person in that role, so the server checks are the real ones.
   * Locally anyone can switch; on the test site only a real admin can. */
  if (path === '/api/test/as') {
    if (!testRolesOn(env)) throw new HttpError(404, 'Not found');
    const local = env.DEV_LOGIN === 'true';
    const teams = (await db.prepare('SELECT id, name FROM seva_teams WHERE active = 1 ORDER BY priority, name').all().catch(() => ({ results: [] }))).results;
    if (request.method === 'GET') return J({ enabled: true, roles: TEST_ROLES, teams });
    if (request.method !== 'POST') throw new HttpError(405, 'Method not allowed');
    if (!local) { const me = await readSession(request, env); if (!me || !ADMIN_ROLES.includes(await roleOf(env, me.email))) throw new HttpError(403, 'Only an admin can use Test as on the test site. Sign in with your own account first.'); }
    const b = await body(request), r = TEST_ROLES.find((x) => x.key === b.role);
    if (!r || r.key === 'guest') throw bad('Choose a role');
    const t = now(), email = r.key === 'super' ? TEST_PERSONA_OWNER : 'test-' + r.key + '@example.test', uid = 'test:' + email;
    const cat = { seeker: 'seeker', satsangi: 'friend' }[r.key] || 'initiate';
    const ops = [
      db.prepare(`INSERT INTO users (id, provider, email, name, provider_name, created_at, last_seen_at, category, contact_ack_at) VALUES (?1, 'test', ?2, ?3, ?3, ?4, ?4, ?5, ?4)
        ON CONFLICT(id) DO UPDATE SET name = ?3, category = ?5, last_seen_at = ?4, blocked_at = NULL`).bind(uid, email, 'Test ' + r.label, t, cat),
      db.prepare('UPDATE users SET initiate_confirmed_at = ?2, initiate_revoked_at = NULL, privacy_version = ?3, privacy_ack_at = ?4 WHERE id = ?1').bind(uid, cat === 'initiate' ? t : null, PRIVACY_VERSION, t),
      db.prepare('DELETE FROM staff WHERE email = ?1').bind(email),
      db.prepare('DELETE FROM seva_coordinators WHERE email = ?1').bind(email),
      db.prepare("UPDATE seva_members SET role = 'tm' WHERE user_id = ?1 AND role = 'tc'").bind(uid)
    ];
    if (['host', 'comms', 'social'].includes(r.key)) ops.push(db.prepare("INSERT INTO staff (email, role, added_by, added_at) VALUES (?1, ?3, 'test-as', ?2)").bind(email, t, r.key));
    if (r.key === 'seva') ops.push(db.prepare("INSERT INTO seva_coordinators (email, added_by, added_at) VALUES (?1, 'test-as', ?2)").bind(email, t));
    ops.push(db.prepare('DELETE FROM smile_coordinators WHERE email = ?1').bind(email));
    ops.push(db.prepare('DELETE FROM smile_team WHERE email = ?1').bind(email));
    if (r.key === 'smile_team') ops.push(db.prepare("INSERT INTO smile_team (email, added_by, added_at) VALUES (?1, 'test-as', ?2)").bind(email, t));
    if (r.key === 'smile' || r.key === 'smile_asst') ops.push(db.prepare("INSERT INTO smile_coordinators (email, added_by, added_at, role) VALUES (?1, 'test-as', ?2, ?3)").bind(email, t, r.key === 'smile' ? 'lead' : 'assistant'));
    if (r.key === 'tc') {
      const team = teams.find((x) => x.id === b.team) || teams[0];
      if (!team) throw bad('There are no seva teams yet');
      ops.push(db.prepare(`INSERT INTO seva_members (team_id, user_id, role, status, joined_at, added_by) VALUES (?1, ?2, 'tc', 'active', ?3, 'test-as')
        ON CONFLICT(team_id, user_id) DO UPDATE SET role = 'tc', status = 'active', until = NULL, removed_at = NULL, removed_note = NULL`).bind(team.id, uid, t));
      ops.push(db.prepare('UPDATE users SET sevadar = 1 WHERE id = ?1').bind(uid));
    }
    await db.batch(ops);
    const exp = t + 12 * 3600000;
    const token = await signSession(env, { uid, email, name: 'Test ' + r.label, exp });
    const row = await db.prepare('SELECT * FROM users WHERE id = ?1').bind(uid).first();
    return J({ token, exp, user: await meOf({ uid, email, name: row.name }, row, env), contact: contactOf(row), role: r.key, team: r.key === 'tc' ? (teams.find((x) => x.id === b.team) || teams[0]).id : null });
  }

  /* ---- sign in: exchange a Google/Microsoft token for our session ---- */
  if (path === '/api/session' && request.method === 'POST') {
    const b = await body(request);
    let u;
    if (b.provider === 'google') u = await verifyGoogle(env, b.accessToken);
    else if (b.provider === 'microsoft') u = await verifyMicrosoft(env, b.idToken);
    // Local development only: enabled solely by DEV_LOGIN=true in .dev.vars (never set in production)
    else if (b.provider === 'dev' && env.DEV_LOGIN === 'true') u = { id: 'dev:' + String(b.email).toLowerCase(), provider: 'dev', email: String(b.email).toLowerCase(), name: str(b.name, 80) || String(b.email).split('@')[0] };
    else throw bad('Unknown provider');
    const t = now();
    // v0.48: an account a Super Admin merged into another one signs in to that main account
    const alias = await db.prepare('SELECT user_id FROM user_aliases WHERE alias_id = ?1').bind(u.id).first();
    if (alias && await loadUser(db, alias.user_id)) { u.id = alias.user_id; await db.prepare('UPDATE users SET last_seen_at = ?2 WHERE id = ?1').bind(u.id, t).run(); }
    else await db.prepare(`INSERT INTO users (id, provider, email, name, provider_name, created_at, last_seen_at) VALUES (?1, ?2, ?3, ?4, ?4, ?5, ?5)
      ON CONFLICT(id) DO UPDATE SET email = ?3, name = CASE WHEN name_edited = 1 THEN name ELSE ?4 END, provider_name = ?4, last_seen_at = ?5`).bind(u.id, u.provider, u.email, u.name, t).run();
    // An admin may have added this person by email before they ever signed in: move everything over
    // (RSVPs, check-ins, status, culture, seva teams and tasks), so they arrive with it all in place
    const manual = 'manual:' + u.email;
    if (u.id !== manual && await db.prepare('SELECT 1 FROM users WHERE id = ?1').bind(manual).first()) await mergeUser(db, manual, u.id);
    const role = await roleOf(env, u.email), team = await isTeam(env, u.email, role);
    const exp = t + (team ? TEAM_IDLE_MS : SESSION_DAYS * 86400000);
    const row = await db.prepare('SELECT * FROM users WHERE id = ?1').bind(u.id).first();
    if (alias) u.name = row.name;
    const token = await signSession(env, team ? { uid: u.id, email: u.email, name: u.name, exp, iat: t, team: 1 } : { uid: u.id, email: u.email, name: u.name, exp });
    if (role) await logAdmin(env, { uid: u.id, email: u.email }, 'sign_in', role);
    return J({ token, exp, renew: team || undefined, maxAt: team ? t + TEAM_MAX_MS : undefined, user: await meOf({ uid: u.id, email: u.email, name: u.name }, row, env), contact: contactOf(row) });
  }
  // The center team: keep the session open while they're using the site (4 hours more each time, up to 7 days from signing in)
  if (path === '/api/session/renew' && request.method === 'POST') {
    const s = await requireUser(request, env), t = now();
    if (!s.team || !(await isTeam(env, s.email, await roleOf(env, s.email)))) return J({ renew: false });   // no longer on the center team: the session just runs out
    if (t - s.iat >= TEAM_MAX_MS) throw new HttpError(401, 'For your security, please sign in again (it’s been 7 days).');
    const exp = Math.min(t + TEAM_IDLE_MS, s.iat + TEAM_MAX_MS);
    return J({ token: await signSession(env, { uid: s.uid, email: s.email, name: s.name, exp, iat: s.iat, team: 1 }), exp, maxAt: s.iat + TEAM_MAX_MS, renew: true });
  }

  if (path === '/api/me' && request.method === 'GET') {
    const s = await requireUser(request, env);
    const rows = await db.prepare(`SELECT c.event_id AS eventId, c.method, c.checked_in_at AS checkedInAt, e.format, e.title, e.starts_at AS startsAt
      FROM checkins c JOIN events e ON e.id = c.event_id WHERE c.user_id = ?1 ORDER BY c.checked_in_at`).bind(s.uid).all();
    const row = await db.prepare('SELECT * FROM users WHERE id = ?1').bind(s.uid).first();
    const notes = (await db.prepare('SELECT event_id AS eventId FROM event_notes WHERE user_id = ?1').bind(s.uid).all()).results;
    return J({ user: await meOf(s, row, env), contact: row ? contactOf(row) : null, checkins: rows.results, noteEvents: notes.map((x) => x.eventId), messageEvents: [] });
  }

  // Self-declared Seeker / Initiate from the phone's profile (only the word; initiation details never come here).
  // Seeker Friend is set by an admin and is kept when the phone says 'seeker'.
  // v0.23: becoming an Initiate is one way (the phone can't switch back); an admin can revoke it, and after that only an admin can set it again.
  if (path === '/api/me/category' && request.method === 'PUT') {
    const s = await requireUser(request, env);
    const c = (await body(request)).category;
    if (!['seeker', 'initiate'].includes(c)) throw bad('Category must be seeker or initiate');
    const u = await loadUser(db, s.uid);
    if (!u) throw new HttpError(401, 'Please sign in again');
    if (c === 'initiate' && u.category !== 'initiate' && u.initiate_revoked_at) throw new HttpError(403, 'Please speak with the center team about your initiation details.');
    const next = u.category === 'initiate' ? 'initiate' : (c === 'seeker' && u.category === 'friend') ? 'friend' : c;
    if (next !== u.category) await db.prepare('UPDATE users SET category = ?2, category_at = ?3 WHERE id = ?1').bind(s.uid, next, now()).run();
    return J({ category: next, initiateRevoked: !!u.initiate_revoked_at && next !== 'initiate' });
  }

  /* ---- favorites: events and whole series (personal) ---- */
  if (path === '/api/me/favorites' && request.method === 'GET') {
    const { s, u, admin } = await requireMember(request, env, db);
    const favs = (await db.prepare('SELECT kind, ref_id AS refId, created_at AS createdAt FROM favorites WHERE user_id = ?1').bind(s.uid).all()).results;
    const evIds = favs.filter((f) => f.kind === 'event').map((f) => f.refId), srIds = favs.filter((f) => f.kind === 'series').map((f) => f.refId);
    const vis = sqlIn(levelsFor(u, admin)), t = now();
    const list = [];
    if (evIds.length) {
      const rows = (await db.prepare(`SELECT ${EVENT_COLS} FROM events e WHERE e.id IN (SELECT value FROM json_each(?1)) AND e.access IN ${vis} ORDER BY e.starts_at`).bind(JSON.stringify(evIds)).all()).results;
      rows.forEach((e) => list.push(e));
    }
    const series = [];
    for (const sid of srIds) {
      const sr = await db.prepare('SELECT id, freq FROM series WHERE id = ?1').bind(sid).first();
      if (!sr) continue;
      const rows = (await db.prepare(`SELECT ${EVENT_COLS} FROM events e WHERE e.series_id = ?1 AND e.ends_at >= ?2 AND e.access IN ${vis} ORDER BY e.starts_at LIMIT 6`).bind(sid, t).all()).results;
      const first = rows[0] || await db.prepare('SELECT title FROM events WHERE series_id = ?1 ORDER BY starts_at DESC LIMIT 1').bind(sid).first();
      series.push({ id: sid, freq: sr.freq, title: first ? first.title : 'Repeating event', next: rows[0] ? rows[0].starts_at : null });
      rows.forEach((e) => { if (!list.some((x) => x.id === e.id)) list.push(e); });
    }
    const myCk = {}, myRs = {};
    (await db.prepare('SELECT event_id, checked_in_at FROM checkins WHERE user_id = ?1').bind(s.uid).all()).results.forEach((r) => { myCk[r.event_id] = r.checked_in_at; });
    // v0.45: the person's RSVP too, so favorites show the same status as the other event lists
    (await db.prepare('SELECT event_id, status FROM rsvps WHERE user_id = ?1').bind(s.uid).all()).results.forEach((r) => { myRs[r.event_id] = r.status; });
    list.sort((a, b) => a.starts_at - b.starts_at);
    return J({ favorites: favs, series, events: list.map((e) => ({ ...publicEvent(e, { signedIn: true, admin, myCheckin: myCk[e.id] || null, myRsvp: myRs[e.id] || null }), fav: evIds.includes(e.id) ? 'event' : 'series' })) });
  }
  if ((m = /^\/api\/me\/favorites\/(event|series)\/([\w-]+)$/.exec(path)) && (request.method === 'PUT' || request.method === 'DELETE')) {
    const { s, u, admin } = await requireMember(request, env, db);
    if (request.method === 'PUT') {
      const e = m[1] === 'event' ? await db.prepare('SELECT id, access FROM events WHERE id = ?1').bind(m[2]).first()
        : await db.prepare('SELECT e.id, e.access FROM events e WHERE e.series_id = ?1 ORDER BY e.starts_at DESC LIMIT 1').bind(m[2]).first();
      if (!e || !canAttend(e, u, admin)) throw new HttpError(404, m[1] === 'event' ? 'Event not found' : 'Series not found');
      const n = (await db.prepare('SELECT COUNT(*) AS n FROM favorites WHERE user_id = ?1').bind(s.uid).first()).n;
      if (n >= 200) throw bad('You have 200 favorites. Remove some first.');
      await db.prepare('INSERT OR IGNORE INTO favorites (user_id, kind, ref_id, created_at) VALUES (?1, ?2, ?3, ?4)').bind(s.uid, m[1], m[2], now()).run();
    } else await db.prepare('DELETE FROM favorites WHERE user_id = ?1 AND kind = ?2 AND ref_id = ?3').bind(s.uid, m[1], m[2]).run();
    return J({ ok: true, fav: request.method === 'PUT' });
  }

  /* ---- visitor log: one private note per event, after checking in (until 7 days after the event) ---- */
  if ((m = /^\/api\/events\/([\w-]+)\/note$/.exec(path)) && request.method === 'GET') {
    const { s } = await requireMember(request, env, db);
    const e = await db.prepare('SELECT id, ends_at FROM events WHERE id = ?1').bind(m[1]).first();
    if (!e) throw new HttpError(404, 'Event not found');
    const ck = await db.prepare('SELECT checked_in_at FROM checkins WHERE event_id = ?1 AND user_id = ?2').bind(e.id, s.uid).first();
    const n = await db.prepare('SELECT body, share_ok, updated_at FROM event_notes WHERE event_id = ?1 AND user_id = ?2').bind(e.id, s.uid).first();
    const until = e.ends_at + NOTE_DAYS * DAY_MS;
    return J({ note: n ? { body: n.body, shareOk: !!n.share_ok, updatedAt: n.updated_at } : null, checkedIn: !!ck, until, canWrite: !!ck && now() <= until });
  }
  if ((m = /^\/api\/events\/([\w-]+)\/note$/.exec(path)) && (request.method === 'PUT' || request.method === 'DELETE')) {
    const { s } = await requireMember(request, env, db);
    const e = await db.prepare('SELECT id, ends_at FROM events WHERE id = ?1').bind(m[1]).first();
    if (!e) throw new HttpError(404, 'Event not found');
    if (!(await db.prepare('SELECT 1 FROM checkins WHERE event_id = ?1 AND user_id = ?2').bind(e.id, s.uid).first())) throw new HttpError(403, 'You can leave a note after checking in to this event.');
    if (now() > e.ends_at + NOTE_DAYS * DAY_MS) throw bad('Notes can be left until ' + NOTE_DAYS + ' days after the event.');
    if (request.method === 'DELETE') { await db.prepare('DELETE FROM event_notes WHERE event_id = ?1 AND user_id = ?2').bind(e.id, s.uid).run(); return J({ ok: true, note: null }); }
    const b = await body(request);
    const text = esc(b.body).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
    if (!text) throw bad('Write your note first.');
    if (text.length > 500) throw bad('Notes can be up to 500 characters.');
    const t = now(), shareOk = b.shareOk ? 1 : 0;
    await db.prepare(`INSERT INTO event_notes (id, event_id, user_id, body, share_ok, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)
      ON CONFLICT(event_id, user_id) DO UPDATE SET body = ?4, share_ok = ?5, is_public = CASE WHEN ?5 = 1 THEN is_public ELSE 0 END, reviewed_at = NULL, reviewed_by = NULL, updated_at = ?6`)
      .bind(crypto.randomUUID(), e.id, s.uid, text, shareOk, t).run();
    return J({ ok: true, note: { body: text, shareOk: !!shareOk, updatedAt: t } });
  }

  // Copilot: the person chose to let the center know they finished a challenge (title and date only)
  if (path === '/api/me/challenge-done' && request.method === 'POST') {
    const s = await requireUser(request, env);
    const b = await body(request), ref = str(b.ref, 80), title = str(b.title, 100);
    if (!ref || !title) throw bad('Which challenge?');
    const on = /^\d{4}-\d{2}-\d{2}$/.test(String(b.finishedOn || '')) ? b.finishedOn : null;
    await db.prepare('INSERT OR IGNORE INTO challenge_shares (user_id, ref, title, finished_on, at) VALUES (?1, ?2, ?3, ?4, ?5)').bind(s.uid, ref, title, on, now()).run();
    return J({ ok: true });
  }

  /* ---- presence: counts only (names are never shown) ---- */
  if (path === '/api/presence/counts' && request.method === 'GET') {
    return new Response(JSON.stringify(await presenceCounts(db)), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=30', ...cors(request, env) } });
  }
  // v0.48: sosmn.org says once a day that a signed-in person used it (for "days active" in the SRM portal)
  if (path === '/api/visit' && request.method === 'POST') {
    const s = await requireUser(request, env), t = now();
    await db.batch([noteDay(db, s.uid, 'site', t), db.prepare('UPDATE users SET last_seen_at = ?2 WHERE id = ?1').bind(s.uid, t)]);
    return J({ ok: true });
  }
  /* ---- v0.48: the SRM portal (sosmn.org/srm): Host Admins see and reach out to the seekers assigned to them ---- */
  if (path === '/api/srm/me' && request.method === 'GET') {
    const s = await requireRole(request, env, FOLLOWUP_ROLES, 'The SRM portal is for the center’s Host Admins');
    const n = (await hostSeekers(db, s.email)).size;
    return J({ role: s.role, email: s.email, canSeeAll: ADMIN_ROLES.includes(s.role), assigned: n });
  }
  if (path === '/api/srm/seekers' && request.method === 'GET') {
    const s = await requireRole(request, env, FOLLOWUP_ROLES, 'The SRM portal is for the center’s Host Admins');
    const all = url.searchParams.get('all') === '1' && ADMIN_ROLES.includes(s.role), t = now();
    const only = all ? null : await hostSeekers(db, s.email);
    const rows = (await journeyRows(db, t)).filter((r) => !r.blockedAt && (all ? r.level !== 'potential' || r.visits > 0 : only.has(r.userId)));
    const E = await engagement(db, rows, t);
    const seekers = rows.map((r) => ({ userId: r.userId, name: r.name, email: r.email, phone: r.phone || null, smsOk: !!r.smsOk && !r.declinedAt, declined: !!r.declinedAt,
      stage: r.level, status: r.status, visits: r.visits, lastVisitAt: r.lastVisitAt, lastSeenAt: r.lastSeenAt || null, mentorName: r.mentorName || null, ...E[r.userId] }))
      .sort((a, b) => (b.lastVisitAt || 0) - (a.lastVisitAt || 0) || String(a.name).localeCompare(String(b.name)));
    return J({ seekers, all, at: t });
  }
  if (path === '/api/srm/followups' && request.method === 'GET') {
    const s = await requireRole(request, env, FOLLOWUP_ROLES, 'The SRM portal is for the center’s Host Admins');
    const all = url.searchParams.get('all') === '1' && ADMIN_ROLES.includes(s.role), t = now();
    const f = await buildFollowups(db, t, true, all ? null : await hostSeekers(db, s.email));
    f.items = f.items.filter((x) => x.kind !== 'mentor' && x.kind !== 'satsangi');   // pairing a mentor and flagging Satsangis are admins' jobs
    const last = Object.fromEntries((await db.prepare(`SELECT c.user_id, c.by_email, c.via, c.at, u.name FROM contacts c LEFT JOIN users u ON lower(u.email) = c.by_email
      WHERE c.at = (SELECT MAX(c2.at) FROM contacts c2 WHERE c2.user_id = c.user_id)`).all()).results.map((x) => [x.user_id, { at: x.at, via: x.via, byEmail: x.by_email, byName: x.name || x.by_email }]));
    f.items.forEach((x) => { x.lastContact = last[x.userId] || null; });
    delete f.counts.mentor; delete f.counts.satsangi;
    return J(f);
  }
  // The contact log: a Host Admin notes that they reached out (after sending from their own email or phone)
  if (path === '/api/srm/contacts' && request.method === 'POST') {
    const s = await requireRole(request, env, FOLLOWUP_ROLES, 'The SRM portal is for the center’s Host Admins');
    const b = await body(request);
    if (!b.userId || !VIA.includes(b.via)) throw bad('Say who you contacted and how (email, text or WhatsApp)');
    if (!(await srmCanSee(db, s, b.userId))) throw new HttpError(403, 'This person isn’t assigned to you');
    const u = await db.prepare('SELECT declined_at, sms_ok FROM users WHERE id = ?1').bind(b.userId).first();
    if (!u) throw new HttpError(404, 'Person not found');
    if (u.declined_at) throw bad('They asked for no messages');
    if (b.via !== 'email' && !u.sms_ok) throw bad('They haven’t said OK to texts or WhatsApp');
    const t = now(), kind = str(b.kind || '', 30) || null, note = str(b.note || '', 140) || null;   // v0.48: what it was about (optional)
    await db.prepare('INSERT INTO contacts (user_id, by_email, via, kind, at, note) VALUES (?1, ?2, ?3, ?4, ?5, ?6)').bind(b.userId, s.email.toLowerCase(), b.via, kind, t, note).run();
    await logAdmin(env, s, 'contact_' + b.via, b.userId, kind || '');
    return J({ ok: true, at: t });
  }
  if (path === '/api/srm/contacts' && request.method === 'GET') {
    const s = await requireRole(request, env, FOLLOWUP_ROLES, 'The SRM portal is for the center’s Host Admins');
    const uid = url.searchParams.get('userId') || '';
    if (!(await srmCanSee(db, s, uid))) throw new HttpError(403, 'This person isn’t assigned to you');
    // v0.48: the last 90 days, by anyone on the team (Host Admins change; the new one sees what came before)
    const list = (await db.prepare(`SELECT c.via, c.kind, c.at, c.note, c.by_email AS byEmail, u.name AS byName FROM contacts c LEFT JOIN users u ON lower(u.email) = c.by_email
      WHERE c.user_id = ?1 AND c.at >= ?2 ORDER BY c.at DESC LIMIT 200`).bind(uid, now() - 90 * DAY_MS).all()).results;
    return J({ contacts: list.map((x) => ({ ...x, byName: x.byName || x.byEmail })) });
  }
  /* ---- v0.48: check-in from the SRM portal (Host Admins: in-person and hybrid events, until 7 days after the event day) ---- */
  if (path === '/api/srm/checkin/events' && request.method === 'GET') {
    const s = await requireRole(request, env, FOLLOWUP_ROLES, 'The SRM portal is for the center’s Host Admins');
    const t = now(), uid = url.searchParams.get('userId');
    if (uid && !(await srmCanSee(db, s, uid))) throw new HttpError(403, 'This person isn’t assigned to you');
    const evs = (await db.prepare(`SELECT id, title, kind, format, starts_at, ends_at FROM events WHERE status != 'cancelled' AND format != 'online'
      AND starts_at <= ?1 AND ends_at >= ?2 ORDER BY starts_at DESC`).bind(t + 2 * DAY_MS, t - 9 * DAY_MS).all()).results
      .filter((e) => srmCheckinOpen(e, t));
    const mine = uid ? new Set((await db.prepare('SELECT event_id FROM checkins WHERE user_id = ?1').bind(uid).all()).results.map((x) => x.event_id)) : null;
    return J({ events: evs.map((e) => ({ id: e.id, title: e.title, kind: e.kind === 'intro' ? 'talk' : e.kind, format: e.format, startsAt: e.starts_at, endsAt: e.ends_at, checkedIn: mine ? mine.has(e.id) : undefined })) });
  }
  if (path === '/api/srm/checkin/search' && request.method === 'GET') {
    await requireRole(request, env, FOLLOWUP_ROLES, 'The SRM portal is for the center’s Host Admins');
    const q = (url.searchParams.get('q') || '').trim().toLowerCase(), ev = url.searchParams.get('event') || '';
    if (q.length < 2) return J({ people: [] });
    const rows = (await db.prepare(`SELECT u.id, u.name, u.email, r.status AS rsvp, c.checked_in_at AS checkedInAt FROM users u
      LEFT JOIN rsvps r ON r.event_id = ?2 AND r.user_id = u.id LEFT JOIN checkins c ON c.event_id = ?2 AND c.user_id = u.id
      WHERE u.blocked_at IS NULL AND (lower(u.name) LIKE ?1 OR lower(u.email) LIKE ?1) ORDER BY (r.status IS NULL), u.name COLLATE NOCASE LIMIT 20`).bind('%' + q + '%', ev).all()).results;
    // Only part of the email: enough to tell two people with the same name apart
    return J({ people: rows.map((x) => ({ userId: x.id, name: x.name, email: maskEmail(x.email), rsvp: x.rsvp || null, checkedInAt: x.checkedInAt || null })) });
  }
  if (path === '/api/srm/checkin' && (request.method === 'POST' || request.method === 'DELETE')) {
    const s = await requireRole(request, env, FOLLOWUP_ROLES, 'The SRM portal is for the center’s Host Admins');
    const b = await body(request), t = now();
    const ev = await db.prepare('SELECT * FROM events WHERE id = ?1').bind(String(b.eventId || '')).first();
    if (!ev) throw new HttpError(404, 'Event not found');
    if (ev.format === 'online') throw bad('People check themselves in to online events.');
    if (ev.status === 'cancelled') throw bad('This event was cancelled.');
    if (!srmCheckinOpen(ev, t) && !ADMIN_ROLES.includes(s.role)) throw bad('Host Admins can check people in from the start of the event day until 7 days after it. Please ask an admin.');
    let uid = String(b.userId || '');
    if (request.method === 'DELETE') {
      const c = await db.prepare('SELECT by_user FROM checkins WHERE event_id = ?1 AND user_id = ?2').bind(ev.id, uid).first();
      if (!c) return J({ ok: true });
      if (c.by_user !== s.uid && !ADMIN_ROLES.includes(s.role)) throw new HttpError(403, 'Only the person who checked them in (or an admin) can undo it.');
      await db.prepare('DELETE FROM checkins WHERE event_id = ?1 AND user_id = ?2').bind(ev.id, uid).run();
      await logAdmin(env, s, 'checkin_undo', ev.id, uid);
      return J({ ok: true });
    }
    if (!uid && b.email) uid = await personByEmail(db, b.email, str(b.name || '', 80) || null, str(b.phone || '', 30) || null);
    const u = await loadUser(db, uid);
    if (!u) throw new HttpError(404, 'Person not found');
    if (u.blocked_at) throw bad('This person can’t be checked in. Please ask an admin.');
    // v0.49: a check-in recorded after the program ended counts at the program's start (so "first visit", "welcome back" and the reminders see when they really came)
    await checkInUser(db, ev, uid, 'host', ev.ends_at < t ? ev.starts_at : t, b.guests, s.uid);
    await logAdmin(env, s, 'checkin', ev.id, uid);
    return J({ ok: true, userId: uid, name: u.name });
  }
  /* ---- v0.49 (B-036): follow-up message templates. Edited ones replace the starting texts in js/types.js ---- */
  if (path === '/api/srm/templates' && request.method === 'GET') {
    await requireRole(request, env, FOLLOWUP_ROLES, 'The SRM portal is for the center’s Host Admins');
    const rows = (await db.prepare('SELECT kind, subject, body, short, updated_at AS updatedAt, updated_by AS updatedBy FROM msg_templates').all()).results;
    return J({ templates: Object.fromEntries(rows.map((x) => [x.kind, x])) });
  }
  if ((m = /^\/api\/admin\/templates\/([a-z_0-9]+)$/.exec(path)) && (request.method === 'PUT' || request.method === 'DELETE')) {
    const s = await requireAdmin(request, env), kind = m[1];
    if (!TEMPLATE_KINDS.includes(kind)) throw new HttpError(404, 'No such follow-up');
    if (request.method === 'DELETE') { await db.prepare('DELETE FROM msg_templates WHERE kind = ?1').bind(kind).run(); await logAdmin(env, s, 'template_reset', kind, ''); return J({ ok: true }); }
    const b = await body(request);
    const subject = str(b.subject || '', 150), mail = String(b.body || '').trim().slice(0, 4000), short = String(b.short || '').trim().slice(0, 600);
    if (!subject || !mail || !short) throw bad('Fill in the subject, the email and the short text');
    await db.prepare(`INSERT INTO msg_templates (kind, subject, body, short, updated_at, updated_by) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
      ON CONFLICT(kind) DO UPDATE SET subject = ?2, body = ?3, short = ?4, updated_at = ?5, updated_by = ?6`).bind(kind, subject, mail, short, now(), s.email).run();
    await logAdmin(env, s, 'template_edit', kind, '');
    return J({ ok: true });
  }
  /* ---- v0.48: assigning Host Admins (Super Admins and Admins) ---- */
  if (path === '/api/admin/hosts' && request.method === 'GET') {
    await requireAdmin(request, env);
    return J({ hosts: await hostChoices(env, db) });
  }
  if (path === '/api/admin/hosts/assign' && request.method === 'POST') {
    const s = await requireAdmin(request, env);
    const b = await body(request), host = String(b.host || '').toLowerCase().trim();
    const ids = Array.isArray(b.userIds) ? b.userIds.filter((x) => typeof x === 'string').slice(0, 500) : [];
    if (!ids.length) throw bad('Choose the people first');
    if (!(await hostChoices(env, db)).some((h) => h.email === host)) throw bad('Choose someone on the center team (Host Admin, Admin or Super Admin)');
    const t = now();
    await db.batch(ids.map((uid) => b.remove
      ? db.prepare('DELETE FROM user_hosts WHERE user_id = ?1 AND host_email = ?2').bind(uid, host)
      : db.prepare('INSERT OR IGNORE INTO user_hosts (user_id, host_email, assigned_by, assigned_at) VALUES (?1, ?2, ?3, ?4)').bind(uid, host, s.email, t)));
    await syncAutoMentors(db, ids, host, !!b.remove);
    await logAdmin(env, s, b.remove ? 'hosts_unassign' : 'hosts_assign', host, ids.length + (ids.length === 1 ? ' person' : ' people'));
    return J({ ok: true, count: ids.length });
  }
  if ((m = /^\/api\/admin\/users\/([^/]+)\/hosts$/.exec(path)) && request.method === 'GET') {
    await requireAdmin(request, env);
    const uid = decodeURIComponent(m[1]);
    const list = (await db.prepare('SELECT h.host_email AS email, u.name, h.assigned_at AS assignedAt FROM user_hosts h LEFT JOIN users u ON lower(u.email) = h.host_email WHERE h.user_id = ?1').bind(uid).all()).results;
    return J({ hosts: list.map((x) => ({ ...x, name: x.name || x.email })), choices: await hostChoices(env, db) });
  }

  if (path === '/api/presence' && request.method === 'POST') {
    const { s, u } = await requireMember(request, env, db);
    const pb = await body(request);
    const st = pb.state === 'meditating' ? 'meditating' : 'active';
    const t = now();
    const pts = Number(pb.points);
    const ptsStmt = Number.isFinite(pts) && pts >= 0 && pts <= 10000000
      ? [db.prepare('UPDATE users SET points = ?2, points_level = ?3, points_at = ?4 WHERE id = ?1').bind(s.uid, Math.round(pts), str(pb.level, 40), t)] : [];
    await db.batch([...ptsStmt,
      db.prepare(`INSERT INTO presence (user_id, state, seen_at, meditated_on) VALUES (?1, ?2, ?3, ?4)
        ON CONFLICT(user_id) DO UPDATE SET state = ?2, seen_at = ?3, meditated_on = COALESCE(?4, meditated_on)`).bind(s.uid, st, t, st === 'meditating' ? centerDay(t) : null),
      db.prepare('UPDATE users SET last_seen_at = ?2 WHERE id = ?1').bind(s.uid, t), noteDay(db, s.uid, 'copilot', t),
      db.prepare('DELETE FROM presence WHERE seen_at < ?1 AND (meditated_on IS NULL OR meditated_on < ?2)').bind(t - 7 * 86400000, centerDay(t))   // tidy old rows
    ]);
    const counts = await presenceCounts(db);
    const pend = (await db.prepare(`SELECT COUNT(*) AS n FROM buddies WHERE status = 'pending' AND (invitee_id = ?1 OR invitee_email = ?2) AND created_at >= ?3`).bind(s.uid, u.email, t - INVITE_DAYS * 86400000).first()).n;
    return J({ ...counts, invitesIn: pend });
  }

  /* ---- meditation buddies ---- */
  if (path === '/api/buddies' && request.method === 'GET') {
    const { s, u } = await requireMember(request, env, db);
    return J(await buddyLists(db, s.uid, u.email));
  }
  if (path === '/api/buddies/invite' && request.method === 'POST') {
    const { s, u } = await requireMember(request, env, db);
    const email = esc((await body(request)).email).trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw bad('Please enter a valid email address.');
    if (email === (u.email || '').toLowerCase()) throw bad('That\u2019s your own email.');
    const lists = await buddyLists(db, s.uid, u.email);
    if (lists.buddies.length >= MAX_BUDDIES) throw bad(`You can have up to ${MAX_BUDDIES} buddies.`);
    if (lists.invitesOut.some((i) => i.email === email)) throw bad('You\u2019ve already invited them.');
    const other = await db.prepare('SELECT id, blocked_at FROM users WHERE lower(email) = ?1').bind(email).first();
    if (other && other.blocked_at) throw bad('That person can\u2019t be invited.');
    if (other) {
      const existing = await db.prepare(`SELECT id, status, inviter_id FROM buddies WHERE status IN ('pending','accepted') AND ((inviter_id = ?1 AND invitee_id = ?2) OR (inviter_id = ?2 AND invitee_id = ?1))`).bind(s.uid, other.id).first();
      if (existing && existing.status === 'accepted') throw bad('You\u2019re already buddies.');
      if (existing && existing.inviter_id === other.id) {   // they invited me first: accept it
        await db.prepare('UPDATE buddies SET status = ?2, updated_at = ?3 WHERE id = ?1').bind(existing.id, 'accepted', now()).run();
        return J({ accepted: true, ...(await buddyLists(db, s.uid, u.email)) });
      }
      if (existing) throw bad('You\u2019ve already invited them.');
      const theirs = (await db.prepare(`SELECT COUNT(*) AS n FROM buddies WHERE status = 'accepted' AND (inviter_id = ?1 OR invitee_id = ?1)`).bind(other.id).first()).n;
      if (theirs >= MAX_BUDDIES) throw bad('They already have the maximum number of buddies.');
    }
    const t = now();
    await db.prepare('INSERT INTO buddies (id, inviter_id, invitee_email, invitee_id, status, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)')
      .bind(crypto.randomUUID(), s.uid, email, other ? other.id : null, 'pending', t).run();
    return J({ accepted: false, ...(await buddyLists(db, s.uid, u.email)) }, 201);
  }
  if ((m = /^\/api\/buddies\/([\w-]+)\/(accept|decline)$/.exec(path)) && request.method === 'POST') {
    const { s, u } = await requireMember(request, env, db);
    const b = await db.prepare(`SELECT * FROM buddies WHERE id = ?1 AND status = 'pending' AND (invitee_id = ?2 OR invitee_email = ?3)`).bind(m[1], s.uid, (u.email || '').toLowerCase()).first();
    if (!b) throw new HttpError(404, 'Invite not found');
    if (m[2] === 'accept') {
      const mine = (await db.prepare(`SELECT COUNT(*) AS n FROM buddies WHERE status = 'accepted' AND (inviter_id = ?1 OR invitee_id = ?1)`).bind(s.uid).first()).n;
      if (mine >= MAX_BUDDIES) throw bad(`You can have up to ${MAX_BUDDIES} buddies. Remove one first.`);
    }
    await db.prepare('UPDATE buddies SET status = ?2, invitee_id = ?3, updated_at = ?4 WHERE id = ?1').bind(b.id, m[2] === 'accept' ? 'accepted' : 'declined', s.uid, now()).run();
    return J(await buddyLists(db, s.uid, u.email));
  }
  if ((m = /^\/api\/buddies\/([\w-]+)$/.exec(path)) && request.method === 'DELETE') {   // remove a buddy or withdraw an invite
    const { s, u } = await requireMember(request, env, db);
    const b = await db.prepare('SELECT * FROM buddies WHERE id = ?1 AND (inviter_id = ?2 OR invitee_id = ?2)').bind(m[1], s.uid).first();
    if (!b) throw new HttpError(404, 'Not found');
    await db.prepare('UPDATE buddies SET status = ?2, updated_at = ?3 WHERE id = ?1').bind(b.id, 'removed', now()).run();
    return J(await buddyLists(db, s.uid, u.email));
  }

  /* ---- feedback: suggestions and ratings (guests allowed) ---- */
  if (path === '/api/feedback' && request.method === 'POST') {
    const sess = await readSession(request, env);
    const b = await body(request);
    const kind = b.kind === 'rating' ? 'rating' : 'suggestion';
    const rating = kind === 'rating' ? Number(b.rating) : null;
    if (kind === 'rating' && !(rating >= 1 && rating <= 5)) throw bad('Rating must be 1 to 5');
    const text = esc(b.body).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, 1000);
    if (kind === 'suggestion' && !text) throw bad('Please write your suggestion first.');
    const contact = str(b.contact, 120);
    const ua = request.headers.get('User-Agent') || '';
    const platform = /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'Mac' : 'other';
    // Light limits: 10 an hour per signed-in person; guests share a pool of 30 an hour (no IP addresses are stored)
    const recent = sess
      ? (await db.prepare('SELECT COUNT(*) AS n FROM feedback WHERE user_id = ?1 AND created_at > ?2').bind(sess.uid, now() - 3600000).first()).n
      : (await db.prepare('SELECT COUNT(*) AS n FROM feedback WHERE user_id IS NULL AND created_at > ?1').bind(now() - 3600000).first()).n;
    if (recent >= (sess ? 10 : 30)) throw bad('Thank you! Please wait a little before sending more.');
    await db.prepare('INSERT INTO feedback (id, user_id, kind, rating, body, contact, version, platform, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)')
      .bind(crypto.randomUUID(), sess ? sess.uid : null, kind, rating, text || null, contact || null, str(b.version, 20) || null, platform, now()).run();
    return J({ ok: true }, 201);
  }
  if (path === '/api/admin/feedback' && request.method === 'GET') {
    await requireAdmin(request, env);   // v0.31: Suggestions is an admin tab
    const rows = (await db.prepare(`SELECT f.id, f.kind, f.rating, f.body, f.contact, f.version, f.platform, f.created_at AS createdAt, f.reviewed_at AS reviewedAt, u.name, u.email
      FROM feedback f LEFT JOIN users u ON u.id = f.user_id ORDER BY f.created_at DESC LIMIT 500`).all()).results;
    const avg = await db.prepare(`SELECT AVG(rating) AS avg, COUNT(*) AS n FROM feedback WHERE kind = 'rating'`).first();
    if (url.searchParams.get('format') === 'csv') {
      const lines = [['date', 'kind', 'rating', 'comment', 'name', 'email', 'contact', 'version', 'platform']].concat(rows.map((r) =>
        [new Date(r.createdAt).toISOString(), r.kind, r.rating || '', r.body || '', r.name || '', r.email || '', r.contact || '', r.version || '', r.platform || '']));
      return new Response(lines.map((l) => l.map(csvCell).join(',')).join('\r\n'), { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="feedback.csv"', ...cors(request, env) } });
    }
    return J({ feedback: rows, averageRating: avg.avg ? Math.round(avg.avg * 10) / 10 : null, ratings: avg.n });
  }
  if ((m = /^\/api\/admin\/feedback\/([\w-]+)$/.exec(path)) && request.method === 'PATCH') {
    const s = await requireAdmin(request, env);
    const b = await body(request);
    if (!(await db.prepare('SELECT 1 FROM feedback WHERE id = ?1').bind(m[1]).first())) throw new HttpError(404, 'Suggestion not found');
    await db.prepare('UPDATE feedback SET reviewed_at = ?2 WHERE id = ?1').bind(m[1], b.reviewed ? now() : null).run();
    await logAdmin(env, s, 'suggestion_review', m[1], b.reviewed ? 'reviewed' : 'not reviewed');
    return J({ ok: true });
  }

  /* ---- visitor log (admins): notes people left after checking in ---- */
  if (path === '/api/admin/visitor-log' && request.method === 'GET') {
    await requireAdmin(request, env);
    const q = (url.searchParams.get('q') || '').trim().toLowerCase(), show = url.searchParams.get('show') || '';
    let rows = (await db.prepare(`SELECT n.id, n.body, n.share_ok AS shareOk, n.is_public AS isPublic, n.source, n.reviewed_at AS reviewedAt, n.reviewed_by AS reviewedBy,
        n.created_at AS createdAt, n.updated_at AS updatedAt, u.id AS userId, u.name, u.email, e.id AS eventId, e.title AS eventTitle, e.starts_at AS eventAt
      FROM event_notes n JOIN users u ON u.id = n.user_id JOIN events e ON e.id = n.event_id ORDER BY n.updated_at DESC LIMIT 1000`).all()).results;
    const unreviewed = rows.filter((r) => !r.reviewedAt).length;
    if (show === 'new') rows = rows.filter((r) => !r.reviewedAt);
    if (show === 'public') rows = rows.filter((r) => r.isPublic);
    if (show === 'shareable') rows = rows.filter((r) => r.shareOk);
    if (q) rows = rows.filter((r) => [r.name, r.email, r.eventTitle, r.body].some((v) => String(v || '').toLowerCase().includes(q)));
    rows = rows.map((r) => ({ ...r, shareOk: !!r.shareOk, isPublic: !!r.isPublic }));
    if (url.searchParams.get('format') === 'csv') {
      const lines = [['date', 'event', 'event date', 'name', 'email', 'note', 'may share', 'public', 'reviewed', 'source']].concat(rows.map((r) =>
        [new Date(r.updatedAt).toISOString(), r.eventTitle, new Date(r.eventAt).toISOString().slice(0, 10), r.name || '', r.email || '', r.body, r.shareOk ? 'yes' : '', r.isPublic ? 'yes' : '', r.reviewedAt ? 'yes' : '', r.source]));
      return new Response(lines.map((l) => l.map(csvCell).join(',')).join('\r\n'), { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="visitor-log.csv"', ...cors(request, env) } });
    }
    return J({ notes: rows.slice(0, 500), total: rows.length, unreviewed });
  }
  if ((m = /^\/api\/admin\/visitor-log\/([\w-]+)$/.exec(path)) && request.method === 'PATCH') {
    const s = await requireAdmin(request, env);
    const b = await body(request), t = now();
    const n = await db.prepare('SELECT id, share_ok FROM event_notes WHERE id = ?1').bind(m[1]).first();
    if (!n) throw new HttpError(404, 'Note not found');
    const st = [], what = [];
    if (b.reviewed !== undefined) { st.push(db.prepare('UPDATE event_notes SET reviewed_at = ?2, reviewed_by = ?3 WHERE id = ?1').bind(n.id, b.reviewed ? t : null, b.reviewed ? s.email : null)); what.push(b.reviewed ? 'reviewed' : 'not reviewed'); }
    if (b.public !== undefined) {
      if (b.public && !n.share_ok) throw bad('This person didn’t allow the center to share their note.');
      st.push(db.prepare('UPDATE event_notes SET is_public = ?2 WHERE id = ?1').bind(n.id, b.public ? 1 : 0)); what.push(b.public ? 'public' : 'not public');
    }
    if (st.length) { await db.batch(st); await logAdmin(env, s, 'note_review', n.id, what.join(', ')); }
    return J({ ok: true });
  }

  /* ---- center settings (featured content on Today) ---- */
  if ((m = /^\/api\/centers\/([\w-]+)\/settings$/.exec(path)) && request.method === 'GET') {
    const rows = (await db.prepare('SELECT key, value FROM settings WHERE center_id = ?1').bind(m[1]).all()).results;
    const out = {}; rows.filter((r) => PUBLIC_SETTINGS.includes(r.key)).forEach((r) => { try { out[r.key] = JSON.parse(r.value); } catch { out[r.key] = null; } });
    return new Response(JSON.stringify({ settings: out }), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300', ...cors(request, env) } });
  }
  if ((m = /^\/api\/admin\/centers\/([\w-]+)\/settings$/.exec(path)) && request.method === 'PUT') {
    const s = await requireAdmin(request, env);
    const b = await body(request);
    const stmts = [];
    // Featured content: a short list; the app shows a different item each day. YouTube links get a thumbnail; sos.org pages are allowed too.
    if (b.featuredVideos !== undefined) {
      if (!Array.isArray(b.featuredVideos) || b.featuredVideos.length > 14) throw bad('Up to 14 featured items');
      const list = b.featuredVideos.map((x) => {
        const raw = esc(x.url).trim(), id = youtubeId(raw);
        let url, host = null;
        if (id) url = 'https://www.youtube.com/watch?v=' + id;
        else {
          try { const u = new URL(raw); host = u.hostname.toLowerCase(); if (u.protocol !== 'https:' || !(host === 'sos.org' || host.endsWith('.sos.org'))) throw 0; url = u.toString(); }
          catch { throw bad('Use a YouTube link or a page on sos.org.'); }
        }
        return { url, videoId: id || null, title: str(x.title, 120) || 'Featured today', caption: str(x.caption, 200) };
      });
      stmts.push(db.prepare('INSERT INTO settings (center_id, key, value, updated_at, updated_by) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(center_id, key) DO UPDATE SET value = ?3, updated_at = ?4, updated_by = ?5')
        .bind(m[1], 'featuredVideos', JSON.stringify(list), now(), s.uid));
    }
    // Hero article on Today: a page on sosmn.org (News & Archive)
    if (b.heroArticle !== undefined) {
      const a = b.heroArticle || null;
      let val = null;
      if (a) {
        const okUrl = (v) => { v = esc(v).trim(); if (/^\/news\//.test(v)) return v; try { const u = new URL(v); if (u.protocol === 'https:' && /(^|\.)sosmn\.org$/.test(u.hostname)) return u.toString(); } catch {} return null; };
        const url = okUrl(a.url);
        if (!url) throw bad('The article must be a page on sosmn.org (for example /news/ten-year-anniversary-2025/).');
        const title = str(a.title, 160);
        if (!title) throw bad('The article needs a title.');
        val = { url, title, image: a.image ? okUrl(a.image) : null, summary: str(a.summary, 300), date: str(a.date, 40) };
      }
      stmts.push(db.prepare('INSERT INTO settings (center_id, key, value, updated_at, updated_by) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(center_id, key) DO UPDATE SET value = ?3, updated_at = ?4, updated_by = ?5')
        .bind(m[1], 'heroArticle', JSON.stringify(val), now(), s.uid));
    }
    if (stmts.length) { await db.batch(stmts); await logAdmin(env, s, 'settings', m[1], Object.keys(b).join(', ')); }
    const rows = (await db.prepare('SELECT key, value FROM settings WHERE center_id = ?1').bind(m[1]).all()).results;
    const out = {}; rows.filter((r) => PUBLIC_SETTINGS.includes(r.key)).forEach((r) => { try { out[r.key] = JSON.parse(r.value); } catch { out[r.key] = null; } });
    return J({ settings: out });
  }

  /* ---- flyer images (public; flyers follow the event's access level, so the id is unguessable) ---- */
  if ((m = /^\/api\/flyers\/([\w-]+)$/.exec(path)) && request.method === 'GET') {
    // v0.37: ?size=thumb (320 px) | medium (800 px) | full (1600 px, the default). Browsers that take WebP get the WebP version when
    // there is one; ?fmt=jpg (emails, conversion) always gets the original JPEG. A picture not yet converted falls back to its JPEGs.
    const size = ['thumb', 'medium'].includes(url.searchParams.get('size')) ? url.searchParams.get('size') : 'full';
    const webp = url.searchParams.get('fmt') !== 'jpg' && /image\/webp/.test(request.headers.get('Accept') || '');
    let f = webp ? await db.prepare('SELECT mime, data FROM flyer_files WHERE flyer_id = ?1 AND variant = ?2').bind(m[1], size).first() : null;
    if (!f) f = await db.prepare(`SELECT mime, ${size === 'thumb' ? 'thumb' : 'full'} AS data FROM flyers WHERE id = ?1`).bind(m[1]).first();
    if (!f) throw new HttpError(404, 'Not found');
    const data = Array.isArray(f.data) ? Uint8Array.from(f.data) : f.data;   // D1 returns BLOBs as ArrayBuffer (or an array locally)
    const h = cors(request, env);
    return new Response(data, { headers: { 'Content-Type': f.mime, 'Cache-Control': 'public, max-age=31536000, immutable', ...h, 'Vary': (h.Vary ? h.Vary + ', ' : '') + 'Accept' } });
  }

  // Contact details: email comes from sign-in (required); phone and text reminders are optional
  if (path === '/api/me/contact' && request.method === 'PUT') {
    const s = await requireUser(request, env);
    const b = await body(request);
    const phone = normPhone(b.phone);
    const noMessages = b.noMessages === undefined ? undefined : !!b.noMessages;
    const smsOk = !!b.smsOk && !noMessages;
    const zip = b.zip === undefined ? undefined : normZip(b.zip);
    const name = b.name === undefined ? undefined : str(b.name, 80);
    if (name !== undefined && !name) throw bad('Please enter your name');
    if (smsOk && !phone) throw bad('Add a phone number to get text reminders.');
    const u = await db.prepare('SELECT * FROM users WHERE id = ?1').bind(s.uid).first();
    if (!u) throw new HttpError(404, 'Please sign in again');
    const t = now();
    const consentAt = smsOk ? (u.sms_ok && u.phone === phone ? u.sms_consent_at : t) : null;
    const st = [db.prepare('UPDATE users SET phone = ?2, sms_ok = ?3, sms_consent_at = ?4, contact_ack_at = ?5 WHERE id = ?1')
      .bind(s.uid, phone, smsOk ? 1 : 0, consentAt, u.contact_ack_at || t)];
    if (zip !== undefined) st.push(db.prepare('UPDATE users SET zip = ?2 WHERE id = ?1').bind(s.uid, zip));
    // v0.31: primary culture is set by the center team only (People), and isn't shown to the person
    // v0.31: "I have read the privacy notice" (the site asks at first sign-in, and again when the notice changes)
    if (b.privacyAgree === true) st.push(db.prepare('UPDATE users SET privacy_version = ?2, privacy_ack_at = ?3 WHERE id = ?1').bind(s.uid, PRIVACY_VERSION, t));
    if (noMessages !== undefined) st.push(db.prepare('UPDATE users SET declined_at = ?2 WHERE id = ?1').bind(s.uid, noMessages ? (u.declined_at || t) : null));
    if (name !== undefined && name !== u.name) st.push(db.prepare('UPDATE users SET name = ?2, name_edited = CASE WHEN ?2 = COALESCE(provider_name, name) THEN 0 ELSE 1 END WHERE id = ?1').bind(s.uid, name));
    await db.batch(st);
    const row = await db.prepare('SELECT * FROM users WHERE id = ?1').bind(s.uid).first();
    return J({ contact: contactOf(row) });
  }

  if (path === '/api/me/name' && request.method === 'PUT') {
    const s = await requireUser(request, env);
    const name = str((await body(request)).name, 80);
    if (!name) throw bad('Name is required');
    await db.prepare('UPDATE users SET name = ?2, name_edited = CASE WHEN ?2 = COALESCE(provider_name, name) THEN 0 ELSE 1 END WHERE id = ?1').bind(s.uid, name).run();
    const token = await signSession(env, { ...s, name });
    return J({ ok: true, token });
  }

  /* ---- public: list and view events ---- */
  /* ---- Public event pages (sosmn.org/public/...): public events only, no sign-in. RSVP and check in with an email.
     Nothing about a person is ever shown back, and existing people's details are only filled in where empty. ---- */
  if (path.startsWith('/api/public/')) {
    const pubOut = (e) => ({ id: e.id, title: e.title, description: e.description, format: e.format, venue: e.venue, address: e.location_kind === 'home' ? null : e.address, startsAt: e.starts_at, endsAt: e.ends_at,
      locationKind: e.format === 'online' ? null : e.location_kind || 'center', timezone: e.timezone, status: e.status, kind: e.kind || 'workshop', children: !!e.children, flyerId: e.flyer_id || null, repeats: e.series_freq || null });
    const pubEvent = async (id) => {
      const e = await db.prepare(`SELECT e.*, (SELECT freq FROM series sr WHERE sr.id = e.series_id) AS series_freq FROM events e WHERE e.id = ?1`).bind(id).first();
      if (!e || (e.access || 'public') !== 'public') throw new HttpError(404, 'Event not found');
      return e;
    };
    // A few sends per device, so the forms can't be flooded
    const limit = async () => {
      const ip = request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For') || 'local', t = now();
      const k = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('sosmn-public:' + ip)))].slice(0, 12).map((x) => x.toString(16).padStart(2, '0')).join('');
      await db.prepare('DELETE FROM public_hits WHERE at < ?1').bind(t - 3600000).run();
      const n = (await db.prepare('SELECT COUNT(*) AS n FROM public_hits WHERE k = ?1 AND at > ?2').bind(k, t - 10 * MIN).first()).n;
      if (n >= 20) throw new HttpError(429, 'Too many tries. Please wait a few minutes and try again.');
      await db.prepare('INSERT INTO public_hits (k, at) VALUES (?1, ?2)').bind(k, t).run();
    };
    // The person: found by email or added as "Never signed in". Details are filled in (where empty) only for people
    // who have never signed in; someone who has signed in keeps their own details, whatever is typed here.
    const pubPerson = async (b) => {
      const email = String(b.email || '').trim().toLowerCase();
      const uid = await personByEmail(db, email, b.name);
      const u = await loadUser(db, uid);
      const phone = b.phone ? normPhone(b.phone) : null, zip = b.zip ? normZip(b.zip) : null;
      if ((phone || zip) && u.provider === 'manual') await db.prepare('UPDATE users SET phone = COALESCE(phone, ?2), zip = COALESCE(zip, ?3) WHERE id = ?1').bind(uid, phone, zip).run();
      if (b.noMessages && u.provider === 'manual') await db.prepare('UPDATE users SET declined_at = COALESCE(declined_at, ?2) WHERE id = ?1').bind(uid, now()).run();
      return u;
    };
    if (path === '/api/public/events' && request.method === 'GET') {
      const t = now();
      const rows = (await db.prepare(`SELECT e.*, (SELECT freq FROM series sr WHERE sr.id = e.series_id) AS series_freq FROM events e
        WHERE COALESCE(e.access, 'public') = 'public' AND e.ends_at >= ?1 AND e.starts_at <= ?2 ORDER BY e.starts_at LIMIT 200`).bind(t, t + 120 * 86400000).all()).results;
      return J({ events: rows.map(pubOut) });
    }
    if ((m = /^\/api\/public\/events\/([\w-]+)$/.exec(path)) && request.method === 'GET') {
      const e = await pubEvent(m[1]), [a, z] = windowFor(e);
      return J({ event: pubOut(e), checkin: { opensAt: a, closesAt: z, needsCode: false } });   // v0.38: no code needed to check in
    }
    if ((m = /^\/api\/public\/events\/([\w-]+)\/rsvp$/.exec(path)) && request.method === 'POST') {
      const b = await body(request);
      if (b.website) return J({ ok: true, status: 'going' });                    // a robot filled the hidden field
      await limit();
      const e = await pubEvent(m[1]), st = b.status, guests = st === 'no' ? 0 : guestsOf(b.guests);
      if (!['going', 'maybe', 'no'].includes(st)) throw bad('Please choose Going, Maybe or Can’t go.');
      if (!str(b.name, 80)) throw bad('Please enter your name.');
      if (b.privacyAgree !== true) throw bad('Please tick that you have read the privacy notice.');
      if (e.status === 'cancelled') throw bad('This event was cancelled.');
      if (e.ends_at < now()) throw bad('This event has ended.');
      const u = await pubPerson(b);
      await db.prepare('UPDATE users SET privacy_version = ?2, privacy_ack_at = ?3 WHERE id = ?1').bind(u.id, PRIVACY_VERSION, now()).run();
      if (!u.blocked_at) await db.prepare(`INSERT INTO rsvps (event_id, user_id, status, updated_at, guests, source) VALUES (?1, ?2, ?3, ?4, ?5, 'public')
        ON CONFLICT(event_id, user_id) DO UPDATE SET status = ?3, updated_at = ?4, guests = ?5, source = 'public'`).bind(e.id, u.id, st, now(), guests).run();
      return J({ ok: true, status: st, guests });
    }
    if ((m = /^\/api\/public\/events\/([\w-]+)\/checkin$/.exec(path)) && request.method === 'POST') {
      const b = await body(request);
      if (b.website) return J({ ok: true });
      await limit();
      const e = await pubEvent(m[1]), [a, z] = windowFor(e), t = now();
      if (e.status === 'cancelled') throw bad('This event was cancelled.');
      if (t < a) throw bad('Check-in opens 1 hour before the start.');
      if (t > z) throw bad('Check-in for this event closed at the end of the day.');
      // v0.38: no code needed. In person: checked in at the center ('code' in the records). Online: they get the link.
      // A hybrid event asks where they are (where: 'center' | 'online'); an old page that sends a code means the center.
      const online = e.format === 'online' || (e.format === 'hybrid' && b.where !== 'center' && !String(b.code || '').trim());
      const method = online ? 'online' : 'code';
      const u = await pubPerson(b);
      let already = false;
      if (!u.blocked_at) {
        already = !!(await checkInUser(db, e, u.id, method, t, b.guests));
        if (!already) await db.prepare("UPDATE checkins SET source = 'public' WHERE event_id = ?1 AND user_id = ?2").bind(e.id, u.id).run();
      }
      return J({ ok: true, onlineUrl: method === 'online' ? e.online_url || null : undefined });   // the same answer whether or not they were checked in already
    }
    throw new HttpError(404, 'Not found');
  }

  if (path === '/api/events' && request.method === 'GET') {
    const s = await readSession(request, env);
    const u = s ? await loadUser(db, s.uid) : null;
    const admin = !!(s && await isAdmin(env, s.email));
    if (u && u.blocked_at) return J({ events: [], blocked: true, message: BLOCKED_MSG });
    const from = Number(url.searchParams.get('from')) || now() - 86400000;
    const to = Number(url.searchParams.get('to')) || now() + 120 * 86400000;
    // People see only events they can attend (seekers: public; seeker friends: + satsang; initiates: all)
    const vis = sqlIn(levelsFor(u, admin));
    const series = url.searchParams.get('series');   // v0.31: every date of one repeating event (add the whole series to a calendar)
    const rows = await db.prepare(`SELECT ${EVENT_COLS} FROM events e WHERE e.ends_at >= ?1 AND e.starts_at <= ?2 AND e.access IN ${vis}${series ? ' AND e.series_id = ?3' : ''} ORDER BY e.starts_at LIMIT 200`)
      .bind(...(series ? [from, to, series] : [from, to])).all();
    let mine = {}, myCk = {}, myG = {};
    if (s) {
      (await db.prepare('SELECT event_id, status, guests FROM rsvps WHERE user_id = ?1').bind(s.uid).all()).results.forEach((r) => { mine[r.event_id] = r.status; myG[r.event_id] = r.guests || 0; });
      (await db.prepare('SELECT event_id, checked_in_at FROM checkins WHERE user_id = ?1').bind(s.uid).all()).results.forEach((r) => { myCk[r.event_id] = r.checked_in_at; });
    }
    const fav = s ? await favsOf(db, s.uid) : null;
    const out = { events: rows.results.map((e) => {
      const o = publicEvent(e, { signedIn: !!s, admin, myRsvp: s ? mine[e.id] || null : undefined, myCheckin: s ? myCk[e.id] || null : undefined, myGuests: s ? myG[e.id] || 0 : undefined });
      if (fav) o.myFav = fav.event.has(e.id) ? 'event' : e.series_id && fav.series.has(e.series_id) ? 'series' : null;
      return o;
    }) };
    // v0.24 calendar lists: the nearest event after the window and before it, so "Show more" can jump over empty weeks
    if (url.searchParams.get('edges') === '1') {
      out.next = (await db.prepare(`SELECT MIN(e.starts_at) AS t FROM events e WHERE e.starts_at > ?1 AND e.status != 'cancelled' AND e.access IN ${vis}`).bind(to).first()).t || null;
      out.prev = (await db.prepare(`SELECT MAX(e.starts_at) AS t FROM events e WHERE e.ends_at < ?1 AND e.status != 'cancelled' AND e.access IN ${vis}`).bind(from).first()).t || null;
    }
    return J(out);
  }

  if ((m = /^\/api\/events\/([\w-]+)$/.exec(path)) && request.method === 'GET') {
    const s = await readSession(request, env);
    const u = s ? await loadUser(db, s.uid) : null;
    const admin = !!(s && await isAdmin(env, s.email));
    if (u && u.blocked_at) throw new HttpError(403, BLOCKED_MSG);
    const e = await db.prepare(`SELECT ${EVENT_COLS} FROM events e WHERE e.id = ?1`).bind(m[1]).first();
    if (!e || !canAttend(e, u, admin)) throw new HttpError(404, 'Event not found');
    let myRsvp, myCheckin, myLike, myGuests;
    if (s) {
      const rv = await db.prepare('SELECT status, guests FROM rsvps WHERE event_id = ?1 AND user_id = ?2').bind(e.id, s.uid).first();
      myRsvp = rv ? rv.status : null; myGuests = rv ? rv.guests || 0 : 0;
      myCheckin = (await db.prepare('SELECT checked_in_at FROM checkins WHERE event_id = ?1 AND user_id = ?2').bind(e.id, s.uid).first())?.checked_in_at || null;
      myLike = !!(await db.prepare('SELECT 1 FROM likes WHERE event_id = ?1 AND user_id = ?2').bind(e.id, s.uid).first());
    }
    const out = publicEvent(e, { signedIn: !!s, admin, myRsvp, myCheckin, myGuests });
    if (s) {
      out.myLike = myLike;
      const fav = await favsOf(db, s.uid);
      out.myFav = fav.event.has(e.id) ? 'event' : e.series_id && fav.series.has(e.series_id) ? 'series' : null;
      out.favEvent = fav.event.has(e.id); out.favSeries = !!(e.series_id && fav.series.has(e.series_id));
      out.noteUntil = e.ends_at + NOTE_DAYS * DAY_MS;
    }
    return J({ event: out });
  }

  /* ---- likes and messages (signed-in members who can see the event) ---- */
  // v0.23: public reflections are retired (they moved into the visitor log). Older apps still ask: likes only, posting is refused.
  if ((m = /^\/api\/events\/([\w-]+)\/messages$/.exec(path)) && request.method === 'GET') {
    const { s, u, admin } = await requireMember(request, env, db);
    const e = await db.prepare('SELECT id, access FROM events WHERE id = ?1').bind(m[1]).first();
    if (!e || !canAttend(e, u, admin)) throw new HttpError(404, 'Event not found');
    const likes = (await db.prepare('SELECT COUNT(*) AS n FROM likes WHERE event_id = ?1').bind(e.id).first()).n;
    const myLike = !!(await db.prepare('SELECT 1 FROM likes WHERE event_id = ?1 AND user_id = ?2').bind(e.id, s.uid).first());
    return J({ messages: [], likes, myLike });
  }
  if ((m = /^\/api\/events\/([\w-]+)\/messages$/.exec(path)) && request.method === 'POST') {
    throw new HttpError(410, 'Reflections have moved: after checking in you can leave a note for the center on the event page.');
  }
  if ((m = /^\/api\/events\/([\w-]+)\/messages\/([\w-]+)$/.exec(path)) && request.method === 'DELETE') {
    const { s, admin } = await requireMember(request, env, db);
    const mg = await db.prepare('SELECT id, user_id FROM messages WHERE id = ?1 AND event_id = ?2').bind(m[2], m[1]).first();
    if (!mg) throw new HttpError(404, 'Message not found');
    if (mg.user_id !== s.uid && !admin) throw new HttpError(403, 'You can only delete your own messages');
    await db.prepare('UPDATE messages SET deleted_at = ?2, deleted_by = ?3 WHERE id = ?1').bind(mg.id, now(), s.uid).run();
    return J({ ok: true });
  }
  if ((m = /^\/api\/events\/([\w-]+)\/like$/.exec(path)) && (request.method === 'PUT' || request.method === 'DELETE')) {
    const { s, u, admin } = await requireMember(request, env, db);
    const e = await db.prepare('SELECT id, access FROM events WHERE id = ?1').bind(m[1]).first();
    if (!e || !canAttend(e, u, admin)) throw new HttpError(404, 'Event not found');
    if (request.method === 'PUT') await db.prepare('INSERT OR IGNORE INTO likes (event_id, user_id, created_at) VALUES (?1, ?2, ?3)').bind(e.id, s.uid, now()).run();
    else await db.prepare('DELETE FROM likes WHERE event_id = ?1 AND user_id = ?2').bind(e.id, s.uid).run();
    const likes = (await db.prepare('SELECT COUNT(*) AS n FROM likes WHERE event_id = ?1').bind(e.id).first()).n;
    return J({ likes, myLike: request.method === 'PUT' });
  }

  /* ---- members: RSVP and check in ---- */
  if ((m = /^\/api\/events\/([\w-]+)\/rsvp$/.exec(path)) && request.method === 'PUT') {
    const { s, u, admin } = await requireMember(request, env, db);
    const rb = await body(request);
    const st = rb.status, guests = st === 'no' ? 0 : guestsOf(rb.guests);
    if (!['going', 'maybe', 'no'].includes(st)) throw bad('Status must be going, maybe or no');
    const e = await db.prepare('SELECT id, status, ends_at, access FROM events WHERE id = ?1').bind(m[1]).first();
    if (!e || !canAttend(e, u, admin)) throw new HttpError(404, 'Event not found');
    await requireContact(db, s.uid);
    if (e.status === 'cancelled') throw bad('This event was cancelled');
    if (e.ends_at < now()) throw bad('This event has ended');
    await db.prepare(`INSERT INTO rsvps (event_id, user_id, status, updated_at, guests) VALUES (?1, ?2, ?3, ?4, ?5)
      ON CONFLICT(event_id, user_id) DO UPDATE SET status = ?3, updated_at = ?4, guests = ?5`).bind(e.id, s.uid, st, now(), guests).run();
    return J({ ok: true, status: st, guests });
  }

  if ((m = /^\/api\/events\/([\w-]+)\/checkin$/.exec(path)) && request.method === 'POST') {
    const { s, u, admin } = await requireMember(request, env, db);
    const b = await body(request);
    const method = b.method;
    if (!['code', 'qr', 'online', 'direct'].includes(method)) throw bad('Unknown check-in method');
    const e = await db.prepare('SELECT * FROM events WHERE id = ?1').bind(m[1]).first();
    if (!e || !canAttend(e, u, admin)) throw new HttpError(404, 'Event not found');
    if (e.status === 'cancelled') throw bad('This event was cancelled');
    if (method === 'online' && e.format === 'in_person') throw bad('This is an in-person event. Please use the code at the venue.');
    if (method !== 'online' && e.format === 'online') throw bad('This is an online event. Tap Join to check in.');
    const [a, z] = windowFor(e), t = now();
    if (t < a) throw bad('Check-in opens 1 hour before the start.');
    if (t > z) throw bad('Check-in for this event closed at the end of the day.');
    // v0.38: no code needed within the window: 'direct' = "I'm here". The door code and QR still work (an old page, the poster).
    if ((method === 'code' || method === 'qr') && String(b.code || '').trim() && String(b.code || '').trim() !== e.checkin_code) throw bad('That check-in code is not correct.');
    await requireContact(db, s.uid);
    const existing = await checkInUser(db, e, s.uid, method === 'direct' ? 'code' : method, t, b.guests);   // stored as 'code' = checked themselves in at the center
    return J({ ok: true, checkedInAt: existing ? existing.checked_in_at : t, already: !!existing, format: e.format, onlineUrl: method === 'online' ? e.online_url : undefined });
  }

  /* ---- center QR (printed poster): check in to whichever in-person event is open now ---- */
  if ((m = /^\/api\/centers\/([\w-]+)\/checkin$/.exec(path)) && request.method === 'POST') {
    const { s, u, admin } = await requireMember(request, env, db);
    const b = await body(request);
    const t = now();
    const all = (await db.prepare(`SELECT ${EVENT_COLS} FROM events e WHERE e.center_id = ?1 AND e.status = 'scheduled'
      AND e.format IN ('in_person', 'hybrid') AND e.starts_at - ?3 <= ?2 AND (e.ends_at >= ?2 OR e.starts_at >= ?4) ORDER BY e.starts_at`).bind(m[1], t, 60 * MIN, centerDayStart(t)).all()).results;
    const open = all.filter((e) => canAttend(e, u, admin));
    if (!open.length) {
      if (all.length) return J({ open: false, seeHost: true });    // an event is on, but not one this person can attend
      const vis = sqlIn(levelsFor(u, admin));
      const next = await db.prepare(`SELECT ${EVENT_COLS} FROM events e WHERE e.center_id = ?1 AND e.status = 'scheduled' AND e.format IN ('in_person', 'hybrid')
        AND e.starts_at > ?2 AND e.access IN ${vis} ORDER BY e.starts_at LIMIT 1`).bind(m[1], t).first();
      return J({ open: false, next: next ? publicEvent(next, {}) : null });
    }
    let e = open.length === 1 ? open[0] : open.find((x) => x.id === b.eventId);
    if (!e) return J({ open: true, choose: open.map((x) => publicEvent(x, {})) });
    await requireContact(db, s.uid);
    const existing = await checkInUser(db, e, s.uid, 'qr', t, b.guests);
    return J({ open: true, ok: true, already: !!existing, checkedInAt: existing ? existing.checked_in_at : t, event: publicEvent(e, { signedIn: true }) });
  }

  /* ---- admins ---- */
  if (path === '/api/admin/events' && request.method === 'POST') {
    const s = await requireAdmin(request, env);
    const b = await body(request);
    const o = await applyEventModel(db, validateEvent(b, false), null);
    const t = now();
    // Repeating: the app works out the dates in the center's local time (so daylight saving is right)
    // and sends them as `occurrences`; skipped dates are simply left out.
    let occ = [{ startsAt: o.starts_at, endsAt: o.ends_at }], seriesId = null;
    if (b.repeat) {
      if (!['weekly', 'biweekly', 'monthly'].includes(b.repeat.freq)) throw bad('Repeat must be weekly, biweekly or monthly');
      if (!Array.isArray(b.occurrences) || !b.occurrences.length) throw bad('Pick at least one date');
      if (b.occurrences.length > MAX_OCCURRENCES) throw bad(`At most ${MAX_OCCURRENCES} dates at a time. Choose an earlier end date.`);
      occ = b.occurrences.map((x) => ({ startsAt: Number(x.startsAt), endsAt: Number(x.endsAt) }));
      if (occ.some((x) => !Number.isFinite(x.startsAt) || !Number.isFinite(x.endsAt) || x.endsAt <= x.startsAt)) throw bad('One of the dates has an invalid time');
      occ.sort((a, z) => a.startsAt - z.startsAt);
      seriesId = crypto.randomUUID();
    }
    const ins = db.prepare(`INSERT INTO events (id, center_id, title, description, format, venue, address, online_url, starts_at, ends_at, timezone, access, status, checkin_code, created_by, created_at, updated_at, location_kind, place_city, place_id, series_id, flyer_id, kind, children)
      VALUES (?1, 'mpls', ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, 'scheduled', ?12, ?13, ?14, ?14, ?19, ?20, ?21, ?15, ?16, ?17, ?18)`);
    const ids = occ.map(() => crypto.randomUUID());
    const flyerId = b.flyerId ? str(b.flyerId, 60) : null;
    const stmts = occ.map((x, i) => ins.bind(ids[i], o.title, o.description || null, o.format, o.venue || null, o.address || null, o.online_url || null,
      x.startsAt, x.endsAt, o.timezone || 'America/Chicago', o.access || 'public', code4(), s.uid, t, seriesId, flyerId, o.kind || 'workshop', o.children || 0,
      o.location_kind || 'center', o.place_city || null, o.place_id || null));
    if (seriesId) stmts.unshift(db.prepare('INSERT INTO series (id, center_id, freq, until_at, created_by, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)')
      .bind(seriesId, 'mpls', b.repeat.freq, occ[occ.length - 1].startsAt, s.uid, t));
    await db.batch(stmts);
    await logAdmin(env, s, 'event_create', ids[0], o.title + (ids.length > 1 ? ' (' + ids.length + ' dates)' : ''));
    const e = await db.prepare(`SELECT ${EVENT_COLS} FROM events e WHERE e.id = ?1`).bind(ids[0]).first();
    return J({ event: publicEvent(e, { signedIn: true, admin: true }), count: ids.length }, 201);
  }

  // v0.46: saved places (partner organizations and other places) to pick from when adding an event
  if (path === '/api/admin/places' && request.method === 'GET') {
    await requireAdmin(request, env);
    const rows = (await db.prepare('SELECT id, kind, name, address FROM places ORDER BY kind, name').all()).results;
    return J({ places: rows, center: CENTER_PLACE });
  }
  if ((path === '/api/admin/places' && request.method === 'POST') || ((m = /^\/api\/admin\/places\/([\w-]+)$/.exec(path)) && request.method === 'PUT')) {
    const s = await requireAdmin(request, env), b = await body(request), t = now();
    const kind = b.kind === 'partner' ? 'partner' : b.kind === 'other' ? 'other' : null;
    const name = str(b.name, 120), address = str(b.address, 300);
    if (!kind) throw bad('Choose Partner organization or Other place');
    if (!name) throw bad('Add the name of the place'); if (!address) throw bad('Add the address');
    if (request.method === 'POST') {
      const id = crypto.randomUUID();
      await db.prepare('INSERT INTO places (id, kind, name, address, created_by, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)').bind(id, kind, name, address, s.uid, t).run();
      await logAdmin(env, s, 'place_add', id, name);
      return J({ place: { id, kind, name, address } }, 201);
    }
    const r = await db.prepare('UPDATE places SET kind = ?2, name = ?3, address = ?4, updated_at = ?5 WHERE id = ?1').bind(m[1], kind, name, address, t).run();
    if (!r.meta || !r.meta.changes) throw new HttpError(404, 'Place not found');
    await logAdmin(env, s, 'place_edit', m[1], name);
    return J({ place: { id: m[1], kind, name, address } });
  }
  if ((m = /^\/api\/admin\/places\/([\w-]+)$/.exec(path)) && request.method === 'DELETE') {
    const s = await requireAdmin(request, env);
    await db.prepare('DELETE FROM places WHERE id = ?1').bind(m[1]).run();   // events keep their copied name and address
    await logAdmin(env, s, 'place_delete', m[1], '');
    return J({ ok: true });
  }

  if ((m = /^\/api\/admin\/events\/([\w-]+)$/.exec(path)) && request.method === 'PATCH') {
    const sAdm = await requireAdmin(request, env);
    const o0 = validateEvent(await body(request), true);
    const cur = await db.prepare('SELECT * FROM events WHERE id = ?1').bind(m[1]).first();
    if (!cur) throw new HttpError(404, 'Event not found');
    // v0.46: the event model rules, when the change touches the channel, link, place or audience
    const MODEL_KEYS = ['format', 'online_url', 'venue', 'address', 'location_kind', 'place_city', 'place_id', 'access'];
    const o = Object.keys(o0).some((k) => MODEL_KEYS.includes(k)) ? await applyEventModel(db, o0, cur) : o0;
    const st = o.starts_at !== undefined ? o.starts_at : cur.starts_at, en = o.ends_at !== undefined ? o.ends_at : cur.ends_at;
    if (en <= st) throw bad('End time must be after the start time');
    // Series scope: same field changes on each event; a time change moves each by the same amount
    const dS = st - cur.starts_at, dE = en - cur.ends_at;
    delete o.starts_at; delete o.ends_at;
    const keys = Object.keys(o), t = now();
    const sw = scopeWhere(url, cur), where = sw.where, whereArgs = sw.args;
    const n = whereArgs.length;
    const sets = keys.map((k, i) => `${k} = ?${n + i + 1}`).concat([`starts_at = starts_at + ?${n + keys.length + 1}`, `ends_at = ends_at + ?${n + keys.length + 2}`, `updated_at = ?${n + keys.length + 3}`]).join(', ');
    const res = await db.prepare(`UPDATE events SET ${sets} WHERE ${where}`).bind(...whereArgs, ...keys.map((k) => o[k]), dS, dE, t).run();
    await logAdmin(env, sAdm, 'event_edit', m[1], (url.searchParams.get('scope') || 'this') + ': ' + keys.concat(dS || dE ? ['time'] : []).join(', '));
    const e = await db.prepare(`SELECT ${EVENT_COLS} FROM events e WHERE e.id = ?1`).bind(m[1]).first();
    return J({ event: publicEvent(e, { signedIn: true, admin: true }), count: res.meta ? res.meta.changes : 1 });
  }

  // Flyer: upload once, then attach to the event (or this and following).  Body: { mime, full, thumb } base64 (resized on the phone).
  if (path === '/api/admin/flyers' && request.method === 'POST') {
    const s = await requireRole(request, env, [...COMMS_ROLES, 'social'], 'Communications team and admins only');   // flyers, book covers, news photos
    const b = await body(request);
    if (!['image/jpeg', 'image/png'].includes(b.mime)) throw bad('Pictures must be JPG or PNG images');
    const full = b64urlDecode(esc(b.full)), thumb = b64urlDecode(esc(b.thumb));
    if (full.length < 100 || thumb.length < 100) throw bad('The image could not be read');
    if (full.length > 900000) throw bad('The picture is too large (max 900 KB after resizing)');
    const id = crypto.randomUUID(), t = now(), vs = flyerVersions(b.versions);
    await db.batch([db.prepare('INSERT INTO flyers (id, mime, full, thumb, bytes, created_by, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)')
      .bind(id, b.mime, full.buffer, thumb.buffer, full.length, s.uid, t), ...vs.map((v) => flyerFileInsert(db, id, v, t))]);
    return J({ flyerId: id, versions: vs.length }, 201);
  }
  // v0.37: converting existing pictures, done in an admin's browser: which ones still need WebP versions, and saving them
  if (path === '/api/admin/flyers/status' && request.method === 'GET') {
    await requireRole(request, env, [...COMMS_ROLES, 'social'], 'Communications team and admins only');
    const rows = (await db.prepare("SELECT f.id, (SELECT COUNT(*) FROM flyer_files v WHERE v.flyer_id = f.id) AS n FROM flyers f ORDER BY f.created_at DESC").all()).results;
    const pending = rows.filter((r) => r.n < 3).map((r) => r.id);
    return J({ total: rows.length, done: rows.length - pending.length, pending });
  }
  if ((m = /^\/api\/admin\/flyers\/([\w-]+)\/versions$/.exec(path)) && request.method === 'PUT') {
    await requireRole(request, env, [...COMMS_ROLES, 'social'], 'Communications team and admins only');
    if (!(await db.prepare('SELECT 1 FROM flyers WHERE id = ?1').bind(m[1]).first())) throw new HttpError(404, 'Picture not found');
    const vs = flyerVersions((await body(request)).versions), t = now();
    if (vs.length !== 3) throw bad('Send the full, medium and thumb versions');
    await db.batch(vs.map((v) => flyerFileInsert(db, m[1], v, t)));
    return J({ ok: true, bytes: vs.reduce((n, v) => n + v.data.length, 0) });
  }
  if ((m = /^\/api\/admin\/events\/([\w-]+)\/flyer$/.exec(path)) && (request.method === 'PUT' || request.method === 'DELETE')) {
    await requireAdmin(request, env);
    const cur = await db.prepare('SELECT id, series_id, starts_at FROM events WHERE id = ?1').bind(m[1]).first();
    if (!cur) throw new HttpError(404, 'Event not found');
    let flyerId = null;
    if (request.method === 'PUT') {
      flyerId = str((await body(request)).flyerId, 60);
      if (!flyerId || !(await db.prepare('SELECT 1 FROM flyers WHERE id = ?1').bind(flyerId).first())) throw bad('Upload the flyer first');
    }
    const sw = scopeWhere(url, cur), n = sw.args.length;
    const res = await db.prepare(`UPDATE events SET flyer_id = ?${n + 1}, updated_at = ?${n + 2} WHERE ${sw.where}`).bind(...sw.args, flyerId, now()).run();
    return J({ ok: true, flyerId, count: res.meta ? res.meta.changes : 1 });
  }

  if ((m = /^\/api\/admin\/events\/([\w-]+)\/(cancel|restore|new-code)$/.exec(path)) && request.method === 'POST') {
    const sAdm = await requireAdmin(request, env);
    await logAdmin(env, sAdm, 'event_' + m[2].replace('-', '_'), m[1], url.searchParams.get('scope') || 'this');
    const cur = await db.prepare('SELECT id, series_id, starts_at FROM events WHERE id = ?1').bind(m[1]).first();
    if (!cur) throw new HttpError(404, 'Event not found');
    if (m[2] === 'new-code') await db.prepare('UPDATE events SET checkin_code = ?2, updated_at = ?3 WHERE id = ?1').bind(m[1], code4(), now()).run();
    else {   // cancelled events stay on the calendar, marked Cancelled
      const sw = scopeWhere(url, cur), n = sw.args.length;
      await db.prepare(`UPDATE events SET status = ?${n + 1}, updated_at = ?${n + 2} WHERE ${sw.where}`).bind(...sw.args, m[2] === 'cancel' ? 'cancelled' : 'scheduled', now()).run();
    }
    const e = await db.prepare(`SELECT ${EVENT_COLS} FROM events e WHERE e.id = ?1`).bind(m[1]).first();
    if (!e) throw new HttpError(404, 'Event not found');
    return J({ event: publicEvent(e, { signedIn: true, admin: true }) });
  }

  if ((m = /^\/api\/admin\/events\/([\w-]+)\/attendees$/.exec(path)) && request.method === 'GET') {
    const sSt = await requireEvents(request, env);
    const hostOnly = sSt.role === 'host';
    const rows = await db.prepare(`SELECT u.id AS userId, u.name, u.email, u.phone, u.sms_ok AS smsOk, u.category, u.provider, r.status AS rsvp, r.updated_at AS rsvpAt, r.source AS rsvpSource,
        COALESCE(r.guests, 0) AS guests, c.checked_in_at AS checkedInAt, c.method, c.source AS checkinSource, COALESCE(c.guests, 0) AS checkedInGuests,
        v.first_at AS viewedAt, v.views
      FROM users u
      LEFT JOIN event_views v ON v.user_id = u.id AND v.event_id = ?1
      LEFT JOIN rsvps r ON r.user_id = u.id AND r.event_id = ?1
      LEFT JOIN checkins c ON c.user_id = u.id AND c.event_id = ?1
      WHERE r.event_id IS NOT NULL OR c.event_id IS NOT NULL
      ORDER BY (c.checked_in_at IS NULL), u.name COLLATE NOCASE`).bind(m[1]).all();
    if (hostOnly) rows.results.forEach((r) => { r.email = null; r.phone = null; r.smsOk = 0; });
    if (url.searchParams.get('purpose')) await logAdmin(env, sSt, 'contact_list', m[1], url.searchParams.get('purpose'));
    if (url.searchParams.get('format') === 'csv') {
      if (hostOnly) throw new HttpError(403, 'Admins only');
      await logAdmin(env, sSt, 'export_csv', m[1], 'attendees');
      const lines = [['name', 'email', 'phone', 'texts_ok', 'category', 'rsvp', 'guests', 'rsvp_at', 'checked_in_at', 'guests_checked_in', 'method']].concat(rows.results.map((r) =>
        [r.name, r.email, r.phone || '', r.smsOk ? 'yes' : 'no', r.category || 'seeker', r.rsvp || '', r.guests || 0, r.rsvpAt ? new Date(r.rsvpAt).toISOString() : '', r.checkedInAt ? new Date(r.checkedInAt).toISOString() : '', r.checkedInAt ? r.checkedInGuests || 0 : '', r.method || '']));
      return new Response('﻿' + lines.map((l) => l.map(csvCell).join(',')).join('\r\n') + '\r\n',
        { headers: { 'Content-Type': 'text/csv; charset=utf-8', ...cors(request, env) } });
    }
    return J({ attendees: rows.results });
  }

  // Host check-in / undo:  POST|DELETE /api/admin/events/:id/checkin?user=<user id>
  if ((m = /^\/api\/admin\/events\/([\w-]+)\/checkin$/.exec(path)) && (request.method === 'POST' || request.method === 'DELETE')) {
    const s = await requireEvents(request, env);
    let userId = url.searchParams.get('user') || '';
    const ev = await db.prepare('SELECT * FROM events WHERE id = ?1').bind(m[1]).first();
    if (!ev) throw new HttpError(404, 'Event not found');
    if (request.method === 'DELETE') {
      await db.prepare('DELETE FROM checkins WHERE event_id = ?1 AND user_id = ?2').bind(m[1], userId).run();
    } else {
      let hb = {}; try { hb = await request.json(); } catch {}
      // From the start of the event day. v0.38: Host Admins until 7 days after the event day; Admins and the Super Admin any time after
      const [a] = hostWindowFor(ev), t = now(), z = s.role === 'host' ? centerDayStart(ev.ends_at) + 8 * 86400000 : Infinity;
      if (t < a) throw bad('People can be checked in from the start of the event day.');
      if (t > z) throw bad('Host Admins can check people in until 7 days after the event. Please ask an admin.');
      if (!userId && hb.email) userId = await personByEmail(db, hb.email, hb.name, hb.phone);
      const u = await db.prepare('SELECT id FROM users WHERE id = ?1').bind(userId).first();
      if (!u) throw new HttpError(404, 'Person not found');
      await checkInUser(db, ev, userId, 'host', t, hb.guests, s.uid);
    }
    await logAdmin(env, s, request.method === 'DELETE' ? 'checkin_undo' : 'checkin', m[1], userId);
    return J({ ok: true });
  }

  // Find registered people by name/email (for manual check-in of walk-ins who registered on the spot)
  if (path === '/api/admin/users' && request.method === 'GET') {
    const sSt = await requireRole(request, env, [...STAFF_ROLES, ...COMMS_ROLES], 'Center team only');
    const q = '%' + (url.searchParams.get('q') || '').trim().toLowerCase() + '%', never = url.searchParams.get('never') === '1';
    // People tab (v0.29): sort and pages. Without "sort" (people pickers elsewhere): by name, the first 30.
    const SORTS = { new: 'u.created_at DESC', old: 'u.created_at ASC', name: 'u.name COLLATE NOCASE', seen: 'COALESCE(u.last_seen_at, 0) DESC' };
    const sortKey = url.searchParams.get('sort'), paged = !!SORTS[sortKey];
    const per = paged ? Math.max(10, Math.min(200, Number(url.searchParams.get('per')) || 50)) : (never ? 500 : 30);
    const page = paged ? Math.max(1, Math.floor(Number(url.searchParams.get('page')) || 1)) : 1;
    // Stage, worked out in the database the same way as calcStage (+ a hand-set New / Seeker; stages only move up)
    const STAGE_SQL = `MAX(CASE WHEN u.category = 'initiate' THEN 4 WHEN u.category = 'friend' THEN 3
        WHEN EXISTS (SELECT 1 FROM checkins c WHERE c.user_id = u.id) THEN 2
        WHEN EXISTS (SELECT 1 FROM rsvps r WHERE r.user_id = u.id AND r.status IN ('going', 'maybe')) THEN 1 ELSE 0 END,
      CASE u.journey_level WHEN 'seeker' THEN 2 WHEN 'new' THEN 1 ELSE 0 END)`;
    const stageIx = paged ? STAGES.indexOf(url.searchParams.get('stage') || '') : -1;
    const cult = paged ? url.searchParams.get('culture') || '' : '';   // v0.30: culture filter; "none" = not set
    const cultSql = CULTURES.includes(cult) ? `AND u.culture = '${cult}'` : cult === 'none' ? 'AND u.culture IS NULL' : '';
    const where = `(lower(u.name) LIKE ?1 OR lower(u.email) LIKE ?1 OR u.phone LIKE ?2) ${never ? "AND u.provider = 'manual'" : ''} ${stageIx >= 0 ? `AND ${STAGE_SQL} = ${stageIx}` : ''} ${cultSql}`;
    const digits = (() => { const d = (url.searchParams.get('q') || '').replace(/\D/g, '').slice(-10); return d.length >= 4 ? '%' + d + '%' : '\u0000'; })();
    const total = paged ? (await db.prepare(`SELECT COUNT(*) AS n FROM users u WHERE ${where}`).bind(q, digits).first()).n : undefined;
    const rows = await db.prepare(`SELECT u.id AS userId, u.name, u.email, u.phone, u.category, u.blocked_at AS blockedAt, u.block_reason AS blockReason, u.created_at AS createdAt, u.last_seen_at AS lastSeenAt,
        u.provider, u.culture, u.initiate_confirmed_at AS initiateConfirmedAt, ${STAGE_SQL} AS stageIx,
        (SELECT COUNT(*) FROM checkins c WHERE c.user_id = u.id) AS visits,
        (SELECT MAX(checked_in_at) FROM checkins c WHERE c.user_id = u.id) AS lastVisitAt
      FROM users u WHERE ${where} ORDER BY ${paged ? SORTS[sortKey] + ', u.name COLLATE NOCASE' : 'u.name COLLATE NOCASE'} LIMIT ${per} OFFSET ${(page - 1) * per}`)
      .bind(q, digits).all();
    rows.results.forEach((r) => { r.stage = STAGES[r.stageIx] || 'potential'; delete r.stageIx; });
    if (sSt.role === 'host') rows.results.forEach((r) => { r.email = null; r.phone = null; r.blockReason = null; });
    return J({ users: rows.results, total, page: paged ? page : undefined, per: paged ? per : undefined });
  }

  // People: download everyone as a spreadsheet (CSV), admins only. Every download is recorded in Activity.
  if (path === '/api/admin/people/export' && request.method === 'GET') {
    const s = await requireComms(request, env);
    const rows = (await db.prepare(`SELECT name, email, zip, phone, provider, created_at, last_seen_at, points, declined_at, blocked_at, category, initiate_confirmed_at, culture FROM users ORDER BY name COLLATE NOCASE`).all()).results;
    const dayOf = (ms) => (ms ? centerDay(ms) : '');
    const phone = (p) => { const d = String(p || '').replace(/\D/g, ''); return /^1\d{10}$/.test(d) ? d.slice(1, 4) + '-' + d.slice(4, 7) + '-' + d.slice(7) : p || ''; };
    // Quote every value; a value starting with = + - @ gets a leading ' so a spreadsheet never runs it as a formula
    const cell = (v) => { v = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
    const head = ['Name', 'Email', 'Zip code', 'Phone number', 'Join date', 'Last login date', 'Reward points', 'OK to send messages', 'Status', 'Culture'];
    const status = (r) => r.category === 'initiate' ? (r.initiate_confirmed_at ? 'Initiate' : 'Initiate (not confirmed)') : r.category === 'friend' ? 'Satsangi' : 'New seeker';
    const CULT = { english: 'English', indian: 'Indian', spanish: 'Spanish', other: 'Other' };
    const lines = [head.map(cell).join(',')].concat(rows.map((r) => [r.name, r.email, r.zip, phone(r.phone), dayOf(r.created_at),
      r.provider === 'manual' ? '' : dayOf(r.last_seen_at), r.points ?? 0, r.declined_at || r.blocked_at ? 'No' : 'Yes', status(r), CULT[r.culture] || ''].map(cell).join(',')));
    await logAdmin(env, s, 'people_export', String(rows.length));
    return J({ filename: 'sosmn-people-' + centerDay(now()) + '.csv', rows: rows.length, csv: '\ufeff' + lines.join('\r\n') + '\r\n' });
  }

  // People: add people by email before they sign in (one, or a pasted list), with their status and culture.
  // They show as "Never signed in" until they sign in with that email; then everything moves to their account.
  if (path === '/api/admin/people' && request.method === 'POST') {
    const s = await requireComms(request, env);
    const list = (await body(request)).people;
    if (!Array.isArray(list) || !list.length) throw bad('Add at least one person');
    if (list.length > 300) throw bad('Up to 300 people at a time');
    const STATUS_CAT = { seeker: 'seeker', satsangi: 'friend', initiate: 'initiate' }, t = now(), out = [];
    for (const x of list) {
      const email = String(x.email || '').trim().toLowerCase();
      try {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw bad('not a valid email address');
        const status = x.status ? String(x.status).toLowerCase() : '';
        if (status && !STATUS_CAT[status]) throw bad('status must be New seeker, Satsangi or Initiate');
        const culture = x.culture === undefined || x.culture === '' ? undefined : normCulture(String(x.culture).toLowerCase());
        const had = await db.prepare('SELECT id FROM users WHERE lower(email) = ?1 LIMIT 1').bind(email).first();
        const uid = await personByEmail(db, email, x.name);
        const u = await loadUser(db, uid), st = [], notes = [];
        if (status) {
          const cat = STATUS_CAT[status];
          // Status only goes up here (an Initiate in the list confirms it); lowering it is done on the person's page
          if ((CATEGORY_RANK[cat] || 0) > (CATEGORY_RANK[u.category] || 0)) st.push(db.prepare('UPDATE users SET category = ?2, category_at = ?3 WHERE id = ?1').bind(uid, cat, t));
          else if (cat !== u.category) notes.push('kept ' + (u.category === 'initiate' ? 'Initiate' : u.category === 'friend' ? 'Satsangi' : 'New seeker'));
          if (cat === 'initiate') st.push(db.prepare('UPDATE users SET initiate_confirmed_at = COALESCE(initiate_confirmed_at, ?2), initiate_revoked_at = NULL WHERE id = ?1').bind(uid, t));
        }
        if (culture !== undefined) st.push(db.prepare('UPDATE users SET culture = ?2 WHERE id = ?1').bind(uid, culture));
        if (st.length) await db.batch(st);
        out.push({ email, userId: uid, name: u.name, added: !had, signedIn: u.provider !== 'manual', note: notes.join('; ') });
      } catch (e) { out.push({ email: email || String(x.email || ''), error: e.message }); }
    }
    await logAdmin(env, s, 'people_add', String(out.filter((x) => x.added).length), out.filter((x) => !x.error).map((x) => x.email).join(', ').slice(0, 500));
    return J({ results: out, added: out.filter((x) => x.added).length, found: out.filter((x) => !x.error && !x.added).length, errors: out.filter((x) => x.error).length });
  }
  // Merge two people: someone an admin added by email signed in with a different email. Everything moves to the person who signed in.
  // v0.48: Possible duplicates (Super Admins and Admins review; only a Super Admin merges two signed-in accounts)
  if (path === '/api/admin/people/duplicates' && request.method === 'GET') {
    await requireAdmin(request, env);
    return J({ pairs: await possibleDuplicates(db) });
  }
  if (path === '/api/admin/people/duplicates' && request.method === 'POST') {
    const s = await requireAdmin(request, env);
    const b = await body(request), [a, c] = [String(b.a || ''), String(b.b || '')].sort();
    if (!a || !c || a === c) throw bad('Choose two different people');
    await db.prepare('INSERT OR REPLACE INTO dup_dismissed (a, b, at, by_email) VALUES (?1, ?2, ?3, ?4)').bind(a, c, now(), s.email).run();
    await logAdmin(env, s, 'people_not_duplicate', a, c);
    return J({ ok: true });
  }
  if (path === '/api/admin/people/merge' && request.method === 'POST') {
    const s = await requireComms(request, env);
    const b = await body(request), from = str(b.from, 200), into = str(b.into, 200);
    if (!from || !into || from === into) throw bad('Choose two different people');
    const a = await loadUser(db, from), c = await loadUser(db, into);
    if (!a || !c) throw new HttpError(404, 'Person not found');
    // v0.48: two accounts that have both signed in: the Super Admin only, after confirming; the merged one becomes a way in to the main one
    if (a.provider !== 'manual') {
      if (s.role !== 'owner') throw new HttpError(403, `${a.name} has signed in with this account, so only a Super Admin can merge it.`);
      if (b.confirm !== true) throw bad('Please confirm the merge');
    }
    await mergeUser(db, from, into);
    if (a.provider !== 'manual') await db.prepare('INSERT OR REPLACE INTO user_aliases (alias_id, user_id, email, merged_at, merged_by) VALUES (?1, ?2, ?3, ?4, ?5)').bind(from, into, a.email, now(), s.email).run();
    await logAdmin(env, s, 'people_merge', into, `${a.name} <${a.email}> → ${c.name} <${c.email}>`);
    return J({ ok: true, userId: into });
  }

  // People admin: set category (seeker ↔ friend; initiate is self-declared but can be corrected) and block / unblock
  if (path === '/api/admin/users' && request.method === 'PATCH') {
    const s = await requireComms(request, env);
    const userId = url.searchParams.get('user') || '';
    const u = await loadUser(db, userId);
    if (!u) throw new HttpError(404, 'Person not found');
    if (userId === s.uid) throw bad('You can\u2019t change your own account here');
    const b = await body(request), t = now(), stmts = [];
    if (b.category !== undefined) {
      if (!CATEGORIES.includes(b.category)) throw bad('Category must be seeker, friend or initiate');
      stmts.push(db.prepare('UPDATE users SET category = ?2, category_at = ?3 WHERE id = ?1').bind(userId, b.category, t));
    }
    if (b.blocked !== undefined) {
      if (b.blocked) stmts.push(db.prepare('UPDATE users SET blocked_at = ?2, block_reason = ?3 WHERE id = ?1').bind(userId, t, str(b.reason, 200)));
      else stmts.push(db.prepare('UPDATE users SET blocked_at = NULL, block_reason = NULL WHERE id = ?1').bind(userId));
    }
    if (stmts.length) { await db.batch(stmts); await logAdmin(env, s, 'person_edit', userId, Object.keys(b).filter((k) => k !== 'reason').join(', ')); }
    const row = await loadUser(db, userId);
    return J({ user: { userId: row.id, name: row.name, email: row.email, category: row.category, blockedAt: row.blocked_at, blockReason: row.block_reason } });
  }

  /* ---------------- v0.16: events site + admin site ---------------- */

  // Someone opened an event's details (anyone: a count; signed-in people: who and when)
  if ((m = /^\/api\/events\/([\w-]+)\/view$/.exec(path)) && request.method === 'POST') {
    const s = await readSession(request, env);
    const t = now();
    const stmts = [db.prepare('UPDATE events SET view_count = view_count + 1 WHERE id = ?1').bind(m[1])];
    if (s) stmts.push(db.prepare(`INSERT INTO event_views (event_id, user_id, first_at, last_at, views) VALUES (?1, ?2, ?3, ?3, 1)
      ON CONFLICT(event_id, user_id) DO UPDATE SET last_at = ?3, views = views + 1`).bind(m[1], s.uid, t));
    await db.batch(stmts);
    return J({ ok: true });
  }
  if ((m = /^\/api\/admin\/events\/([\w-]+)\/views$/.exec(path)) && request.method === 'GET') {
    await requireAdmin(request, env);
    const ev = await db.prepare('SELECT view_count FROM events WHERE id = ?1').bind(m[1]).first();
    if (!ev) throw new HttpError(404, 'Event not found');
    const rows = (await db.prepare(`SELECT u.id AS userId, u.name, u.email, v.first_at AS firstAt, v.last_at AS lastAt, v.views, r.status AS rsvp
      FROM event_views v JOIN users u ON u.id = v.user_id LEFT JOIN rsvps r ON r.event_id = v.event_id AND r.user_id = v.user_id
      WHERE v.event_id = ?1 ORDER BY v.last_at DESC LIMIT 500`).bind(m[1]).all()).results;
    return J({ total: ev.view_count || 0, viewers: rows });
  }

  // Admin adds a person to an event (Going or Maybe, with guests); people are found or added by email
  if ((m = /^\/api\/admin\/events\/([\w-]+)\/rsvp$/.exec(path)) && request.method === 'PUT') {
    const s = await requireAdmin(request, env);
    const b = await body(request);
    if (!['going', 'maybe', 'no'].includes(b.status)) throw bad('Status must be going, maybe or no');
    const ev = await db.prepare('SELECT id, title, status FROM events WHERE id = ?1').bind(m[1]).first();
    if (!ev) throw new HttpError(404, 'Event not found');
    if (ev.status === 'cancelled') throw bad('This event was cancelled');
    const uid = b.userId ? str(b.userId, 200) : await personByEmail(db, b.email, b.name, b.phone);
    if (!await db.prepare('SELECT 1 FROM users WHERE id = ?1').bind(uid).first()) throw new HttpError(404, 'Person not found');
    const guests = b.status === 'no' ? 0 : guestsOf(b.guests);
    await db.prepare(`INSERT INTO rsvps (event_id, user_id, status, updated_at, guests) VALUES (?1, ?2, ?3, ?4, ?5)
      ON CONFLICT(event_id, user_id) DO UPDATE SET status = ?3, updated_at = ?4, guests = ?5`).bind(ev.id, uid, b.status, now(), guests).run();
    await logAdmin(env, s, 'rsvp_manual', ev.id, uid + ' · ' + b.status + (guests ? ' +' + guests : ''));
    return J({ ok: true, userId: uid });
  }

  // Remove an event completely (only when nobody has responded; otherwise cancel it so people are not left wondering)
  if ((m = /^\/api\/admin\/events\/([\w-]+)$/.exec(path)) && request.method === 'DELETE') {
    const s = await requireAdmin(request, env);
    const cur = await db.prepare('SELECT * FROM events WHERE id = ?1').bind(m[1]).first();
    if (!cur) throw new HttpError(404, 'Event not found');
    const { where, args } = scopeWhere(url, cur);
    const ids = (await db.prepare(`SELECT id FROM events WHERE ${where}`).bind(...args).all()).results.map((r) => r.id);
    const inList = sqlIn(ids);
    const used = await db.prepare(`SELECT (SELECT COUNT(*) FROM rsvps WHERE event_id IN ${inList}) + (SELECT COUNT(*) FROM checkins WHERE event_id IN ${inList}) AS n`).first();
    if (used.n) throw new HttpError(409, 'People have already responded to this event. Cancel it instead, so they can see it is not happening.');
    await db.batch([
      db.prepare(`DELETE FROM likes WHERE event_id IN ${inList}`), db.prepare(`DELETE FROM messages WHERE event_id IN ${inList}`),
      db.prepare(`DELETE FROM event_views WHERE event_id IN ${inList}`), db.prepare(`DELETE FROM events WHERE id IN ${inList}`)
    ]);
    await logAdmin(env, s, 'event_delete', cur.id, cur.title + (ids.length > 1 ? ' (' + ids.length + ' dates)' : ''));
    return J({ ok: true, deleted: ids.length });
  }

  // Challenges for Meditation Copilot: anyone can read the active ones; admins manage them
  if (path === '/api/challenges' && request.method === 'GET') {
    const rows = (await db.prepare('SELECT * FROM challenges WHERE active = 1 ORDER BY priority, created_at').all()).results;
    return J({ challenges: rows.map(challengeOut) });
  }
  if (path === '/api/admin/challenges' && request.method === 'GET') {
    await requireAdmin(request, env);
    const rows = (await db.prepare('SELECT * FROM challenges ORDER BY active DESC, priority, created_at').all()).results;
    return J({ challenges: rows.map(challengeOut) });
  }
  if ((path === '/api/admin/challenges' && request.method === 'POST') || ((m = /^\/api\/admin\/challenges\/([\w-]+)$/.exec(path)) && request.method === 'PATCH')) {
    const s = await requireAdmin(request, env);
    const b = await body(request), t = now();
    const c = validateChallenge(b, request.method === 'PATCH');
    if (c.kind === 'education' && !c.material) throw bad('Choose what is read or watched: quote, article, book or video');
    if (request.method === 'POST') {
      const id = crypto.randomUUID();
      await db.prepare(`INSERT INTO challenges (id, title, description, kind, days, minutes, minutes_choices, ramp_to, target, material, cadence, per_period, item_points,
          audience, points, priority, signup, next_of, active, created_by, created_at, updated_at)
        VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21, ?21)`).bind(id, c.title, c.description || null, c.kind, c.days ?? 7,
        c.minutes ?? 0, c.minutes_choices || '', c.ramp_to ?? 0, c.target ?? 0, c.material || '', c.cadence || '', c.per_period ?? 0, c.item_points ?? 0,
        c.audience || 'all', c.points ?? 50, c.priority ?? 100, c.signup ?? 0, c.next_of ?? null, c.active ?? 1, s.uid, t).run();
      await logAdmin(env, s, 'challenge_create', id, c.title);
      return J({ challenge: challengeOut(await db.prepare('SELECT * FROM challenges WHERE id = ?1').bind(id).first()) }, 201);
    }
    const keys = Object.keys(c);
    if (keys.length) await db.prepare(`UPDATE challenges SET ${keys.map((k, i) => k + ' = ?' + (i + 2)).join(', ')}, updated_at = ?${keys.length + 2} WHERE id = ?1`).bind(m[1], ...keys.map((k) => c[k]), t).run();
    await logAdmin(env, s, 'challenge_edit', m[1], keys.join(', '));
    const row = await db.prepare('SELECT * FROM challenges WHERE id = ?1').bind(m[1]).first();
    if (!row) throw new HttpError(404, 'Challenge not found');
    return J({ challenge: challengeOut(row) });
  }
  if ((m = /^\/api\/admin\/challenges\/([\w-]+)$/.exec(path)) && request.method === 'DELETE') {
    const s = await requireAdmin(request, env);
    await db.prepare('DELETE FROM challenges WHERE id = ?1').bind(m[1]).run();
    await logAdmin(env, s, 'challenge_delete', m[1]);
    return J({ ok: true });
  }

  /* ---- Library (v0.20): approved items for Copilot; admins manage and look up books ---- */
  if (path === '/api/library' && request.method === 'GET') {
    const rows = (await db.prepare("SELECT * FROM library WHERE status = 'approved' ORDER BY kind, pinned DESC, priority, created_at").all()).results;
    return J({ items: rows.map((r) => libraryOut(r)), topics: TOPICS });
  }
  // Anonymous counts (no person, device or address is stored): opened, finished, quiz passed
  if (path === '/api/library/hit' && request.method === 'POST') {
    const b = await body(request), id = str(b.id, 80), action = String(b.action || '');
    if (!id || !['open', 'done', 'pass'].includes(action)) throw bad('Which item and what happened?');
    const ok = await db.prepare("SELECT 1 FROM library WHERE id = ?1 AND status = 'approved'").bind(id).first();
    if (ok) await db.prepare('INSERT INTO library_stats (item_id, action, day, n) VALUES (?1, ?2, ?3, 1) ON CONFLICT(item_id, action, day) DO UPDATE SET n = n + 1').bind(id, action, centerDay(now())).run();
    return J({ ok: true });
  }
  if (path === '/api/admin/library' && request.method === 'GET') {
    await requireAdmin(request, env);
    const rows = (await db.prepare('SELECT * FROM library ORDER BY kind, pinned DESC, priority, created_at').all()).results;
    const st = {}; (await db.prepare('SELECT item_id, action, SUM(n) AS n FROM library_stats GROUP BY item_id, action').all()).results
      .forEach((x) => { (st[x.item_id] = st[x.item_id] || { open: 0, done: 0, pass: 0 })[x.action] = x.n; });
    return J({ items: rows.map((r) => libraryOut(r, true, st[r.id])), topics: TOPICS });
  }
  if (path === '/api/admin/library/lookup' && request.method === 'POST') {
    await requireAdmin(request, env);
    const b = await body(request);
    return J(await lookupBook(b.query || b.url || b.isbn || b.title));
  }
  if ((path === '/api/admin/library' && request.method === 'POST') || ((m = /^\/api\/admin\/library\/([\w-]+)$/.exec(path)) && request.method === 'PATCH')) {
    const s = await requireAdmin(request, env);
    const b = await body(request), t = now(), patch = request.method === 'PATCH';
    if (patch) {
      const cur = await db.prepare('SELECT * FROM library WHERE id = ?1').bind(m[1]).first();
      if (!cur) throw new HttpError(404, 'Item not found');
      const c = validateLibrary(b, true); checkApproval({ ...cur, ...c });
      // v0.36: a new length in minutes from the admin form replaces the exact seconds
      if (c.minutes !== undefined && c.seconds === undefined && cur.seconds && Math.max(1, Math.round(cur.seconds / 60)) !== c.minutes) c.seconds = 0;
      const keys = Object.keys(c);
      if (keys.length) await db.prepare(`UPDATE library SET ${keys.map((k, i) => k + ' = ?' + (i + 2)).join(', ')}, updated_at = ?${keys.length + 2} WHERE id = ?1`).bind(m[1], ...keys.map((k) => c[k]), t).run();
      await logAdmin(env, s, 'library_edit', m[1], keys.join(', '));
      return J({ item: libraryOut(await db.prepare('SELECT * FROM library WHERE id = ?1').bind(m[1]).first(), true) });
    }
    const c = validateLibrary(b), id = crypto.randomUUID(); checkApproval({ chapters: 0, url: '', ...c });
    await db.prepare(`INSERT INTO library (id, kind, title, author, url, summary, image, isbn, chapters, minutes, status, priority, created_by, created_at, updated_at,
      body, icon, topics, pinned, quiz, pass_mark, retry_minutes, audience, seconds)
      VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21, ?22, ?23)`).bind(id, c.kind, c.title, c.author || '', c.url || '', c.summary || '', c.image || '', c.isbn || '',
      c.chapters || 0, c.minutes || 0, c.status || 'draft', c.priority ?? 100, s.uid, t, c.body || '', c.icon || '', c.topics || '', c.pinned || 0, c.quiz || '', c.pass_mark || 8, c.retry_minutes ?? 10, c.audience || 'all', c.seconds || 0).run();
    await logAdmin(env, s, 'library_create', id, c.title);
    return J({ item: libraryOut(await db.prepare('SELECT * FROM library WHERE id = ?1').bind(id).first(), true) }, 201);
  }
  if ((m = /^\/api\/admin\/library\/([\w-]+)$/.exec(path)) && request.method === 'DELETE') {
    const s = await requireAdmin(request, env);
    await db.prepare('DELETE FROM library WHERE id = ?1').bind(m[1]).run();
    await logAdmin(env, s, 'library_delete', m[1]);
    return J({ ok: true });
  }

  /* ---------------- admin area (v0.15) ---------------- */

  // Featured events (v0.23: several at a time). They stay featured after they're over (shown under Recent events) until an admin removes them.
  if ((m = /^\/api\/admin\/events\/([\w-]+)\/hero$/.exec(path)) && (request.method === 'POST' || request.method === 'DELETE')) {
    const s = await requireAdmin(request, env);
    const ev = await db.prepare('SELECT id, center_id, title FROM events WHERE id = ?1').bind(m[1]).first();
    if (!ev) throw new HttpError(404, 'Event not found');
    await db.prepare('UPDATE events SET is_hero = ?2 WHERE id = ?1').bind(ev.id, request.method === 'POST' ? 1 : 0).run();
    await logAdmin(env, s, request.method === 'POST' ? 'hero_set' : 'hero_clear', ev.id, ev.title);
    return J({ ok: true, hero: request.method === 'POST' });
  }

  // Analytics from the events server (personal sittings are never on the server)
  if (path === '/api/admin/stats' && request.method === 'GET') {
    await requireRole(request, env, OVERVIEW_ROLES, 'Admins and Comms Admins only');
    const t = now(), D = 86400000, dayStart = centerDayStart(t);
    const people = await db.prepare(`SELECT COUNT(*) AS total,
        SUM(CASE WHEN created_at >= ?1 THEN 1 ELSE 0 END) AS new7, SUM(CASE WHEN created_at >= ?2 THEN 1 ELSE 0 END) AS new30,
        SUM(CASE WHEN last_seen_at >= ?3 THEN 1 ELSE 0 END) AS activeToday, SUM(CASE WHEN last_seen_at >= ?1 THEN 1 ELSE 0 END) AS active7,
        SUM(CASE WHEN last_seen_at >= ?2 THEN 1 ELSE 0 END) AS active30,
        SUM(CASE WHEN category = 'seeker' THEN 1 ELSE 0 END) AS seekers, SUM(CASE WHEN category = 'friend' THEN 1 ELSE 0 END) AS friends,
        SUM(CASE WHEN category = 'initiate' THEN 1 ELSE 0 END) AS initiates, SUM(CASE WHEN blocked_at IS NOT NULL THEN 1 ELSE 0 END) AS blocked,
        SUM(CASE WHEN phone IS NOT NULL THEN 1 ELSE 0 END) AS withPhone, SUM(CASE WHEN sms_ok = 1 THEN 1 ELSE 0 END) AS messagesOk
      FROM users`).bind(t - 7 * D, t - 30 * D, dayStart).first();
    const weeks = (await db.prepare(`SELECT CAST((?1 - created_at) / ?2 AS INTEGER) AS ago, COUNT(*) AS n FROM users WHERE created_at >= ?1 - 8 * ?2 GROUP BY ago`).bind(t, 7 * D).all()).results;
    const signups = Array.from({ length: 8 }, (_, i) => { const w = weeks.find((x) => x.ago === 7 - i); return w ? w.n : 0; });
    const activity = await db.prepare(`SELECT
        (SELECT COUNT(*) FROM rsvps WHERE updated_at >= ?1 AND status = 'going') AS rsvps30,
        (SELECT COUNT(*) FROM checkins WHERE checked_in_at >= ?1) AS checkins30,
        (SELECT COUNT(*) FROM events WHERE starts_at >= ?2 AND status = 'scheduled') AS upcoming,
        (SELECT COUNT(*) FROM event_notes WHERE created_at >= ?1) AS messages30,
        (SELECT COUNT(*) FROM buddies WHERE status = 'accepted') AS buddyPairs,
        (SELECT ROUND(AVG(rating), 1) FROM feedback WHERE kind = 'rating') AS rating,
        (SELECT COUNT(*) FROM feedback WHERE created_at >= ?1) AS feedback30`).bind(t - 30 * D, t).first();
    const recent = (await db.prepare(`SELECT ${EVENT_COLS} FROM events e WHERE e.starts_at < ?1 AND e.starts_at >= ?2 AND e.status = 'scheduled' ORDER BY e.starts_at DESC LIMIT 12`).bind(t, t - 120 * D).all()).results
      .map((e) => ({ id: e.id, title: e.title, startsAt: e.starts_at, format: e.format, going: e.going || 0, checkedIn: e.checked_in || 0 }));
    const points = await db.prepare(`SELECT COUNT(*) AS n, ROUND(AVG(points)) AS avg, MAX(points) AS max FROM users WHERE points_at >= ?1`).bind(t - 30 * D).first();
    return J({ people, signups, activity, recent, points, presence: await presenceCounts(db), at: t });
  }

  // One person: contact, reward points, event history (viewing is logged)
  if ((m = /^\/api\/admin\/users\/([^/]+)$/.exec(path)) && request.method === 'GET') {
    const s = await requireComms(request, env);
    const uid = decodeURIComponent(m[1]);
    const u = await loadUser(db, uid);
    if (!u) throw new HttpError(404, 'Person not found');
    const history = (await db.prepare(`SELECT e.id, e.title, e.starts_at AS startsAt, e.format, e.status, r.status AS rsvp, r.updated_at AS rsvpAt, c.checked_in_at AS checkedInAt, c.method
      FROM events e LEFT JOIN rsvps r ON r.event_id = e.id AND r.user_id = ?1 LEFT JOIN checkins c ON c.event_id = e.id AND c.user_id = ?1
      WHERE r.user_id IS NOT NULL OR c.user_id IS NOT NULL ORDER BY e.starts_at DESC LIMIT 200`).bind(uid).all()).results;
    const extra = await db.prepare(`SELECT (SELECT COUNT(*) FROM event_notes WHERE user_id = ?1) AS messages,
        (SELECT COUNT(*) FROM feedback WHERE user_id = ?1) AS feedback,
        (SELECT COUNT(*) FROM buddies WHERE status = 'accepted' AND (inviter_id = ?1 OR invitee_id = ?1)) AS buddies`).bind(uid).first();
    await logAdmin(env, s, 'person_view', uid, u.name);
    const aliases = (await db.prepare('SELECT email, merged_at AS mergedAt FROM user_aliases WHERE user_id = ?1 ORDER BY merged_at').bind(uid).all()).results;
    return J({ person: { userId: u.id, name: u.name, email: u.email, aliases, phone: u.phone || null, smsOk: !!u.sms_ok, provider: u.provider, culture: u.culture || null,
      privacyAgreedAt: (u.privacy_version || 0) >= PRIVACY_VERSION ? u.privacy_ack_at : null, privacyOlderAt: (u.privacy_version || 0) < PRIVACY_VERSION ? u.privacy_ack_at || null : null,
      category: u.category, createdAt: u.created_at, lastSeenAt: u.last_seen_at, blockedAt: u.blocked_at, blockReason: u.block_reason,
      points: u.points, pointsLevel: u.points_level, pointsAt: u.points_at, role: await roleOf(env, u.email), ...extra }, history });
  }

  /* ---------------- v0.17: Seeker Relationship Management (admins only) ---------------- */
  const pubJ = (r) => ({ userId: r.userId, name: r.name, providerName: r.nameEdited && r.providerName !== r.name ? r.providerName : null, email: r.email, phone: r.phone || null, zip: r.zip || null,
    category: r.category, level: r.level, stage: r.stage, computed: r.computed, status: r.status, sevadar: !!r.sevadar, passiveReason: r.passiveReason || null, declined: !!r.declinedAt,
    override: r.override || null, drifting: r.drifting, visits: r.visits, firstVisitAt: r.firstVisitAt, lastVisitAt: r.lastVisitAt, guestsBrought: r.guestsBrought,
    intros: r.intros, workshops: r.workshops, workshops90: r.workshops90, satsangs: r.satsangs, satsangs90: r.satsangs90, darshans: r.darshans, retreats: r.retreats,
    challenges: r.challenges, orientationDone: r.orientationDone, orientation: ORIENTATION,
    rsvps: r.rsvps, viewed: r.viewed, milestones: r.milestones, mentorId: r.mentorId || null, mentorName: r.mentorName || null,
    createdAt: r.createdAt, lastSeenAt: r.lastSeenAt, blocked: !!r.blockedAt,
    initiateConfirmed: !!r.initiateConfirmedAt, initiateConfirmedAt: r.initiateConfirmedAt || null, initiateRevoked: !!r.initiateRevokedAt });

  // Journey overview: how many people at each level, who is drifting; optional filtered list
  if (path === '/api/admin/journey' && request.method === 'GET') {
    await requireAdmin(request, env);
    const t = now(), rows = (await journeyRows(db, t)).filter((r) => !r.blockedAt);
    const counts = Object.fromEntries(STAGES.map((k) => [k, 0])), statusCounts = Object.fromEntries(STATUSES.map((k) => [k, 0]));
    rows.forEach((r) => { counts[r.level]++; if (r.status) statusCounts[r.status]++; });
    const monthStart = (() => { const d = centerDayStart(t); const dt = new Date(d + 12 * 3600000); return d - (Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', day: 'numeric' }).format(dt)) - 1) * DAY_MS; })();
    const lv = url.searchParams.get('level') || url.searchParams.get('stage') || '', st = url.searchParams.get('status') || '', q = (url.searchParams.get('q') || '').trim().toLowerCase(),
      dr = url.searchParams.get('drifting') === '1', nm = url.searchParams.get('nomentor') === '1', sv = url.searchParams.get('sevadar') === '1';
    let list = rows;
    if (STAGES.includes(lv)) list = list.filter((r) => r.level === lv);
    if (STATUSES.includes(st)) list = list.filter((r) => r.status === st);
    if (sv) list = list.filter((r) => r.sevadar);
    if (dr) list = list.filter((r) => r.drifting);
    if (nm) list = list.filter((r) => !r.mentorId && r.level !== 'initiate');
    if (q) list = list.filter((r) => (r.name || '').toLowerCase().includes(q) || (r.email || '').toLowerCase().includes(q) || (r.providerName || '').toLowerCase().includes(q) || (r.zip || '') === q);
    list.sort((a, b) => (b.lastVisitAt || b.createdAt || 0) - (a.lastVisitAt || a.createdAt || 0));
    return J({ counts, statusCounts, total: rows.length, drifting: rows.filter((r) => r.drifting).length, sevadars: rows.filter((r) => r.sevadar).length,
      firstVisitsThisMonth: rows.filter((r) => r.firstVisitAt >= monthStart).length,
      noMentor: rows.filter((r) => !r.mentorId && r.visits >= 2 && r.level !== 'initiate').length,
      people: list.slice(0, 500).map(pubJ), at: t });
  }

  // One person's journey: signals, milestones, mentor, notes and a timeline of everything they did
  if ((m = /^\/api\/admin\/users\/([^/]+)\/journey$/.exec(path)) && request.method === 'GET') {
    await requireComms(request, env);
    const uid = decodeURIComponent(m[1]), t = now();
    const r = (await journeyRows(db, t, uid))[0];
    if (!r) throw new HttpError(404, 'Person not found');
    const ms = (await db.prepare('SELECT kind, at, by_email AS byEmail FROM milestones WHERE user_id = ?1').bind(uid).all()).results;
    const notes = (await db.prepare('SELECT id, body, by_email AS byEmail, at FROM person_notes WHERE user_id = ?1 AND deleted_at IS NULL ORDER BY at DESC LIMIT 100').bind(uid).all()).results;
    const ev = (sql) => db.prepare(sql).bind(uid).all().then((x) => x.results);
    const [views, rsvps, checks, shares] = await Promise.all([
      ev(`SELECT v.first_at AS at, v.views, e.id AS eventId, e.title, e.kind, e.starts_at AS startsAt FROM event_views v JOIN events e ON e.id = v.event_id WHERE v.user_id = ?1`),
      ev(`SELECT r.updated_at AS at, r.status, r.guests, e.id AS eventId, e.title, e.kind, e.starts_at AS startsAt FROM rsvps r JOIN events e ON e.id = r.event_id WHERE r.user_id = ?1`),
      ev(`SELECT c.checked_in_at AS at, c.method, c.guests, e.id AS eventId, e.title, e.kind, e.starts_at AS startsAt FROM checkins c JOIN events e ON e.id = c.event_id WHERE c.user_id = ?1`),
      ev(`SELECT at, title, finished_on AS finishedOn FROM challenge_shares WHERE user_id = ?1`)]);
    const timeline = [{ type: 'joined', at: r.createdAt }]
      .concat(views.map((x) => ({ type: 'viewed', ...x })), rsvps.map((x) => ({ type: 'rsvp', ...x })), checks.map((x) => ({ type: 'checkin', ...x })), shares.map((x) => ({ type: 'challenge', ...x })),
        ms.map((x) => ({ type: 'milestone', kind: x.kind, at: x.at, byEmail: x.byEmail })))
      .filter((x) => x.at).sort((a, b) => b.at - a.at).slice(0, 300);
    return J({ journey: { ...pubJ(r), milestoneDetail: ms }, notes, timeline });
  }

  // Set level override, mentor or a milestone
  if ((m = /^\/api\/admin\/users\/([^/]+)\/journey$/.exec(path)) && request.method === 'PATCH') {
    const s = await requireComms(request, env);
    const uid = decodeURIComponent(m[1]), b = await body(request), t = now(), stmts = [], what = [];
    if (!(await loadUser(db, uid))) throw new HttpError(404, 'Person not found');
    const stage = b.stage !== undefined ? b.stage : b.level;
    if (stage !== undefined) {
      // Satsangi and Initiate are the person's category (they decide which events they see); the others are a hand-set stage
      if (stage !== null && !STAGES.includes(stage)) throw bad('Stage must be one of: ' + STAGES.join(', '));
      const cat = stage === 'satsangi' ? 'friend' : stage === 'initiate' ? 'initiate' : 'seeker';
      const cur = await loadUser(db, uid);
      stmts.push(db.prepare('UPDATE users SET category = ?2, category_at = ?3 WHERE id = ?1 AND category != ?2').bind(uid, cat, t));
      // An admin setting Initiate confirms it; moving an Initiate to another stage revokes it (they can't declare it again on their phone)
      if (cat === 'initiate') stmts.push(db.prepare('UPDATE users SET initiate_confirmed_at = COALESCE(initiate_confirmed_at, ?2), initiate_revoked_at = NULL WHERE id = ?1').bind(uid, t));
      else if (cur.category === 'initiate') { stmts.push(db.prepare('UPDATE users SET initiate_confirmed_at = NULL, initiate_revoked_at = ?2 WHERE id = ?1').bind(uid, t)); what.push('initiate revoked'); }
      stmts.push(db.prepare('UPDATE users SET journey_level = ?2, journey_set_by = ?3, journey_set_at = ?4 WHERE id = ?1').bind(uid, SET_STAGES.includes(stage) ? stage : null, s.email, t));
      what.push('stage ' + (stage || 'auto'));
    }
    if (b.confirmInitiate !== undefined) {
      const cur = await loadUser(db, uid);
      if (b.confirmInitiate && cur.category !== 'initiate') throw bad('Only an Initiate can be confirmed');
      stmts.push(db.prepare('UPDATE users SET initiate_confirmed_at = ?2 WHERE id = ?1').bind(uid, b.confirmInitiate ? t : null)); what.push(b.confirmInitiate ? 'initiate confirmed' : 'initiate not confirmed');
    }
    if (b.passive !== undefined) {
      const reason = b.passive ? str(b.passiveReason || '', 200) : null;
      stmts.push(db.prepare('UPDATE users SET passive_at = ?2, passive_reason = ?3 WHERE id = ?1').bind(uid, b.passive ? t : null, reason)); what.push(b.passive ? 'passive' : 'not passive');
    }
    if (b.sevadar !== undefined) { stmts.push(db.prepare('UPDATE users SET sevadar = ?2 WHERE id = ?1').bind(uid, b.sevadar ? 1 : 0)); what.push(b.sevadar ? 'sevadar' : 'not sevadar'); }
    if (b.culture !== undefined) { stmts.push(db.prepare('UPDATE users SET culture = ?2 WHERE id = ?1').bind(uid, normCulture(b.culture))); what.push('culture ' + (b.culture || 'none')); }
    if (b.declined !== undefined) {   // e.g. they asked in person or by email to receive nothing
      stmts.push(db.prepare('UPDATE users SET declined_at = ?2, sms_ok = CASE WHEN ?2 IS NULL THEN sms_ok ELSE 0 END WHERE id = ?1').bind(uid, b.declined ? t : null)); what.push(b.declined ? 'declined' : 'not declined');
    }
    if (b.mentorId !== undefined) {
      if (b.mentorId !== null) { if (b.mentorId === uid) throw bad('A person can’t be their own mentor'); if (!(await loadUser(db, b.mentorId))) throw bad('Mentor not found'); }
      stmts.push(db.prepare('UPDATE users SET mentor_id = ?2, mentor_auto = 0 WHERE id = ?1').bind(uid, b.mentorId)); what.push('mentor');   // v0.49: set by hand: always wins
    }
    if (b.milestone !== undefined) {
      if (!MILESTONES.includes(b.milestone)) throw bad('Milestone must be one of: ' + MILESTONES.join(', '));
      stmts.push(b.done ? db.prepare('INSERT OR REPLACE INTO milestones (user_id, kind, at, by_email) VALUES (?1, ?2, ?3, ?4)').bind(uid, b.milestone, t, s.email)
        : db.prepare('DELETE FROM milestones WHERE user_id = ?1 AND kind = ?2').bind(uid, b.milestone));
      what.push(b.milestone + (b.done ? '' : ' (removed)'));
    }
    if (stmts.length) { await db.batch(stmts); await logAdmin(env, s, 'journey_edit', uid, what.join(', ')); }
    const r = (await journeyRows(db, t, uid))[0];
    return J({ journey: pubJ(r) });
  }

  // Notes (short, never sensitive)
  if ((m = /^\/api\/admin\/users\/([^/]+)\/notes$/.exec(path)) && request.method === 'POST') {
    const s = await requireComms(request, env);
    const uid = decodeURIComponent(m[1]), b = await body(request), txt = str(b.body, 500);
    if (!txt) throw bad('Write a note first');
    if (!(await loadUser(db, uid))) throw new HttpError(404, 'Person not found');
    const id = crypto.randomUUID(), t = now();
    await db.prepare('INSERT INTO person_notes (id, user_id, body, by_email, at) VALUES (?1, ?2, ?3, ?4, ?5)').bind(id, uid, txt, s.email, t).run();
    await logAdmin(env, s, 'note_add', uid, null);
    return J({ note: { id, body: txt, byEmail: s.email, at: t } });
  }
  if ((m = /^\/api\/admin\/notes\/([\w-]+)$/.exec(path)) && request.method === 'DELETE') {
    const s = await requireComms(request, env);
    const n = await db.prepare('SELECT user_id FROM person_notes WHERE id = ?1 AND deleted_at IS NULL').bind(m[1]).first();
    if (!n) throw new HttpError(404, 'Note not found');
    await db.prepare('UPDATE person_notes SET deleted_at = ?2 WHERE id = ?1').bind(m[1], now()).run();
    await logAdmin(env, s, 'note_delete', n.user_id, null);
    return J({ ok: true });
  }

  // Follow-ups: who to reach out to, worked out from what people did; handled ones drop off
  if (path === '/api/admin/followups' && request.method === 'GET') {
    const fs0 = await requireRole(request, env, FOLLOWUP_ROLES, 'Admins and hosts only');
    const canSend = ADMIN_ROLES.includes(fs0.role);   // v0.47: Host Admins see the list; only Super Admins and Admins send (and get contact details)
    // v0.48: a Host Admin only ever gets their own seekers (they work in the SRM portal now)
    return J(await buildFollowups(db, now(), canSend, canSend ? null : await hostSeekers(db, fs0.email)));
  }
  if ((path === '/api/admin/followups' || path === '/api/srm/followups') && (request.method === 'POST' || request.method === 'DELETE')) {   // v0.48: also from the SRM portal
    const s = await requireRole(request, env, FOLLOWUP_ROLES, 'Admins and hosts only');
    const b = request.method === 'POST' ? await body(request) : { userId: url.searchParams.get('userId'), kind: url.searchParams.get('kind'), ref: url.searchParams.get('ref') };
    const kinds = [...TEMPLATE_KINDS, 'drifting', 'satsangi', 'mentor', 'level_up'];   // v0.49: the new follow-ups (drifting and level_up kept for old records)
    if (!kinds.includes(b.kind) || !b.userId) throw bad('Unknown follow-up');
    const ref = str(b.ref == null ? '' : String(b.ref), 100) || '';
    if (!(await srmCanSee(db, s, b.userId))) throw new HttpError(403, 'This person isn’t assigned to you');
    if (request.method === 'DELETE') { await db.prepare('DELETE FROM followups WHERE user_id = ?1 AND kind = ?2 AND ref = ?3').bind(b.userId, b.kind, ref).run(); return J({ ok: true }); }
    const st = b.status === 'skipped' ? 'skipped' : 'done';
    const via = st === 'done' && VIA.includes(b.via) ? b.via : null, t = now();
    await db.batch([db.prepare('INSERT OR REPLACE INTO followups (user_id, kind, ref, status, at, by_email, via) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)').bind(b.userId, b.kind, ref, st, t, s.email, via),
      ...(via && !b.logged ? [db.prepare('INSERT INTO contacts (user_id, by_email, via, kind, at) VALUES (?1, ?2, ?3, ?4, ?5)').bind(b.userId, s.email.toLowerCase(), via, b.kind, t)] : [])]);
    await logAdmin(env, s, 'followup_' + st, b.userId, b.kind + (via ? ' by ' + via : ''));
    return J({ ok: true });
  }

  // Event insight: opened → RSVP → came, first-timers, came back within 30 days, who came by level
  if ((m = /^\/api\/admin\/events\/([\w-]+)\/insight$/.exec(path)) && request.method === 'GET') {
    await requireAdmin(request, env);
    const e = await db.prepare('SELECT * FROM events WHERE id = ?1').bind(m[1]).first();
    if (!e) throw new HttpError(404, 'Event not found');
    const t = now();
    const one = (sql, ...a) => db.prepare(sql).bind(m[1], ...a).first();
    const f = await one(`SELECT (SELECT COUNT(*) FROM event_views WHERE event_id = ?1) AS viewers,
        (SELECT COALESCE(SUM(views), 0) FROM event_views WHERE event_id = ?1) AS views,
        (SELECT COUNT(*) FROM rsvps r WHERE r.event_id = ?1 AND r.status = 'going' AND NOT EXISTS (SELECT 1 FROM checkins c WHERE c.event_id = ?1 AND c.user_id = r.user_id AND c.walk_in = 1)) AS going,   -- v0.33: not walk-ins
        (SELECT COUNT(*) FROM rsvps WHERE event_id = ?1 AND status = 'maybe') AS maybe,
        (SELECT COUNT(*) FROM rsvps WHERE event_id = ?1 AND status = 'no') AS cant,
        (SELECT COUNT(*) FROM checkins WHERE event_id = ?1) AS came,
        (SELECT COALESCE(SUM(guests), 0) FROM checkins WHERE event_id = ?1) AS guests,
        (SELECT COUNT(*) FROM rsvps r WHERE r.event_id = ?1 AND r.status = 'going' AND NOT EXISTS (SELECT 1 FROM checkins c WHERE c.event_id = ?1 AND c.user_id = r.user_id)) AS noShows,
        (SELECT COUNT(*) FROM checkins c WHERE c.event_id = ?1 AND (c.walk_in = 1 OR (c.walk_in IS NULL AND NOT EXISTS (SELECT 1 FROM rsvps r WHERE r.event_id = ?1 AND r.user_id = c.user_id AND r.status IN ('going','maybe'))))) AS walkIns,
        (SELECT COUNT(*) FROM checkins c WHERE c.event_id = ?1 AND NOT EXISTS (SELECT 1 FROM checkins c2 WHERE c2.user_id = c.user_id AND c2.checked_in_at < c.checked_in_at)) AS firstTimers,
        (SELECT COUNT(DISTINCT c.user_id) FROM checkins c WHERE c.event_id = ?1 AND EXISTS (SELECT 1 FROM checkins c2 JOIN events e2 ON e2.id = c2.event_id
            WHERE c2.user_id = c.user_id AND e2.id != ?1 AND e2.starts_at > ?2 AND e2.starts_at <= ?2 + 30 * 86400000)) AS returned30`, e.starts_at);
    const attendees = new Set((await db.prepare('SELECT user_id FROM checkins WHERE event_id = ?1').bind(m[1]).all()).results.map((x) => x.user_id));
    const byLevel = Object.fromEntries(STAGES.map((k) => [k, 0]));
    if (attendees.size) (await journeyRows(db, t)).forEach((r) => { if (attendees.has(r.userId)) byLevel[r.level]++; });
    return J({ insight: { ...f, byLevel, kind: e.kind, access: e.access, ended: e.ends_at < t, returnWindowOpen: t < e.starts_at + 30 * DAY_MS } });
  }

  // Team (owner only): admins and hosts
  if (path === '/api/admin/staff' && request.method === 'GET') {
    const s = await requireAdmin(request, env);
    const rows = (await db.prepare(`SELECT s.email, s.role, s.added_at AS addedAt, u.name, u.last_seen_at AS lastSeenAt FROM staff s LEFT JOIN users u ON lower(u.email) = s.email ORDER BY s.role, s.email`).all()).results;
    const owners = (env.ADMIN_EMAILS || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
    return J({ owners, staff: rows, canEdit: s.role === 'owner' });
  }
  if (path === '/api/admin/staff' && request.method === 'POST') {
    const s = await requireOwner(request, env);
    const b = await body(request);
    const email = esc(b.email).trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw bad('Please enter a valid email address.');
    if (!['admin', 'host', 'comms', 'social'].includes(b.role)) throw bad('Role must be admin, host, comms (communications) or social (news)');
    if ((await roleOf(env, email)) === 'owner') throw bad('That person is already an owner.');
    await db.prepare(`INSERT INTO staff (email, role, added_by, added_at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(email) DO UPDATE SET role = ?2, added_by = ?3, added_at = ?4`).bind(email, b.role, s.uid, now()).run();
    await logAdmin(env, s, 'team_add', email, b.role);
    return J({ ok: true });
  }
  if (path === '/api/admin/staff' && request.method === 'DELETE') {
    const s = await requireOwner(request, env);
    const email = (url.searchParams.get('email') || '').trim().toLowerCase();
    await db.prepare('DELETE FROM staff WHERE email = ?1').bind(email).run();
    await logAdmin(env, s, 'team_remove', email);
    return J({ ok: true });
  }

  // Activity log: read (admins); the app also reports actions done outside the server (opening an email to RSVPs)
  if (path === '/api/admin/log' && request.method === 'GET') {
    await requireAdmin(request, env);
    const rows = (await db.prepare('SELECT id, at, by_email AS byEmail, action, target, detail FROM admin_log ORDER BY at DESC LIMIT 300').all()).results;
    return J({ log: rows });
  }
  if (path === '/api/admin/log' && request.method === 'POST') {
    const s = await requireRole(request, env, [...EVENT_ROLES, 'social'], 'Center team only');
    const b = await body(request);
    const action = esc(b.action);
    if (!['email_rsvps', 'copy_emails', 'whatsapp_demo', 'invite_email', 'invite_copy', 'welcome_email', 'welcome_copy'].includes(action)) throw bad('Unknown action');
    await logAdmin(env, s, action, str(b.target, 100), str(b.detail, 300));
    return J({ ok: true });
  }

  // v0.24: newsletter, news posts, quotes and tips (api/src/newsletter.js)
  const nl = await newsletterRoutes(request, env, path, url, J, H);
  if (nl) return nl;
  // v0.27: Seva Portal (api/src/seva.js)
  const sv = await sevaRoutes(request, env, path, url, J, H);
  if (sv) return sv;
  // v0.30: Online Auction (api/src/auction.js)
  const au = await auctionRoutes(request, env, path, url, J, H);
  if (au) return au;
  // v0.32: SMiLE for Families (api/src/smile.js)
  const sm = await smileRoutes(request, env, path, url, J, H);
  if (sm) return sm;

  throw new HttpError(404, 'Not found');
}
// Helpers shared with api/src/newsletter.js
const H = { personByEmail, bad, HttpError, body, now, str, requireUser, readSession, roleOf, loadUser, logAdmin, centerDay, centerDayStart, youtubeId, levelsFor, sqlIn, checkInUser };

// For unit tests (tests/unit). Not used by the Worker runtime.
export { calcJourney, calcStage, calcStatus, validateChallenge, challengeOut, validateEvent, centerDayStart, windowFor, validateLibrary, validateQuiz, checkApproval, libraryOut, TOPICS, bookRef, fromGoogleBooks, fromOpenLibrary };
