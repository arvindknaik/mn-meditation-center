/* Weekly newsletter, news posts, quotes and tips (v0.24).
 *
 * Two versions each week: 'all' (public on sosmn.org and in Copilot) and 'initiate' (Copilot and sosmn.org,
 * signed-in initiates only; the server checks before sending it). A draft is made every Thursday for the
 * following week (Cron) or from admin → Newsletter; the editor changes it and publishes. Publishing keeps a copy
 * of the issue as it was (content), so the archive doesn't change when events or articles change later.
 * The same quote, article, video, challenge or featured tip isn't picked again within 13 weeks (the editor can override).
 */

export const COMMS_ROLES = ['owner', 'admin', 'comms'];
const DAY = 86400000;
const NO_REPEAT_WEEKS = 13;
const NEXT_DAYS = 14, SAVE_DATE_DAYS = 56, PICK_DAYS = 84;   // "This week and next", then "Save the date" for featured events up to 8 weeks ahead
const VERSIONS = ['all', 'initiate'];
const AUD = { all: ['all'], initiate: ['all', 'initiate'] };            // library, quotes, tips, challenges
const LEVELS = { all: ['public'], initiate: ['public', 'satsang', 'initiates'] };  // event access levels

export const DEFAULT_BANNER = { image: '/img/nl/banner.jpg', alt: 'Science of Spirituality Minneapolis Meditation Center. Meditate for Bliss in 2026, Sant Rajinder Singh Ji Maharaj' };
export const DEFAULT_INTROS = [
  { key: 'sos', title: 'About Science of Spirituality', image: '/img/nl/imc-lisle-sunset.jpg', imageAlt: 'The Science of Spirituality International Meditation Center in Lisle, Illinois, with its lotus sculpture and reflecting pool',
    body: 'Science of Spirituality is a nonprofit organization that teaches meditation on the inner Light and Sound. Its programs are free and offered in more than 50 countries. The international headquarters is the Meditation Center in Lisle, Illinois.',
    link: 'https://www.sos.org/about-us', linkText: 'About SOS' },
  { key: 'master', title: 'Sant Rajinder Singh Ji Maharaj', image: '/img/nl/sant-rajinder-singh.jpg', imageAlt: 'Sant Rajinder Singh Ji Maharaj',
    body: 'Sant Rajinder Singh Ji Maharaj is the spiritual head of Science of Spirituality. Through talks, books and meditation programs around the world, he shows how anyone can find peace and happiness within through meditation.',
    link: 'https://www.sos.org/sant-rajinder-singh', linkText: 'About Sant Rajinder Singh Ji' },
  { key: 'center', title: 'The Minneapolis Meditation Center', image: '/img/center-front-800.jpg', imageAlt: 'The Science of Spirituality Meditation Center building in Columbia Heights',
    body: 'Just north of downtown Minneapolis, in the welcoming, multicultural city of Columbia Heights, our center is a spiritual home for people of every background, faith and culture. It has a peaceful meditation hall, a dining hall where the community shares meals and fellowship, and ample free parking: a family-friendly place for children, teens and parents. Buses, shops and restaurants on Central Avenue are half a block away. The center is run by volunteers, and all programs are free.',
    link: '/about/', linkText: 'About the center and directions' }
];
// The center's earlier text (v0.24–v0.28): if an editor saved the introductions without changing it, the new text is used instead
const OLD_CENTER_BODY = 'Our center in Columbia Heights is run by volunteers. Everyone is welcome at our meditation programs, talks and family events, and all of them are free.';

/* ---------- dates (center time) ---------- */
const ymd = (ms) => new Date(ms).toISOString().slice(0, 10);
export function addDays(day, n) { return ymd(Date.parse(day + 'T12:00:00Z') + n * DAY); }
export function weekOf(t, h) {          // Monday of the week containing t, as YYYY-MM-DD (center time)
  const day = h.centerDay(t), dow = new Date(day + 'T12:00:00Z').getUTCDay();
  return addDays(day, -((dow + 6) % 7));
}
export function weekStart(week, h) { return h.centerDayStart(Date.parse(week + 'T12:00:00Z')); }
export function weekTitle(week) {
  return 'Week of ' + new Date(week + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}
const okWeek = (w) => /^\d{4}-\d{2}-\d{2}$/.test(w || '') && new Date(w + 'T12:00:00Z').getUTCDay() === 1;

/* ---------- picking without repeats ---------- */
const PICKS = ['quote', 'article', 'video', 'challenge', 'tipMain', 'tipCopilot'];
// id → most recent week it was featured, per kind, in published issues of this version in the 13 weeks before `week`
export async function history(db, version, week) {
  const from = addDays(week, -7 * NO_REPEAT_WEEKS);
  const rows = (await db.prepare("SELECT week, plan FROM newsletters WHERE version = ?1 AND status = 'published' AND week >= ?2 AND week < ?3 ORDER BY week")
    .bind(version, from, week).all()).results;
  const h = Object.fromEntries(PICKS.map((k) => [k, {}]));
  for (const r of rows) { let p = {}; try { p = JSON.parse(r.plan); } catch { /* skip */ } PICKS.forEach((k) => { if (p[k]) h[k][p[k]] = r.week; }); }
  return h;
}
function hashWeek(week) { let x = 0; for (const c of week) x = (x * 31 + c.charCodeAt(0)) >>> 0; return x; }
// First choice: not featured in the last 13 weeks (rotating through the list week by week); otherwise the one featured longest ago
export function pickFresh(list, used, week, prefer) {
  if (!list.length) return null;
  const pool = prefer ? list.filter(prefer) : [];
  const from = (l) => { const fresh = l.filter((x) => !used[x.id]); if (fresh.length) return fresh[hashWeek(week) % fresh.length].id; return null; };
  return (pool.length && from(pool)) || from(list) || list.slice().sort((a, b) => String(used[a.id]).localeCompare(String(used[b.id])))[0].id;
}

/* ---------- candidates ---------- */
const inList = (l) => '(' + l.map((x) => "'" + x + "'").join(',') + ')';
async function candidates(db, version) {
  const a = inList(AUD[version]);
  const all = (sql) => db.prepare(sql).all().then((r) => r.results);
  const [quotes, lib, challenges, tips] = await Promise.all([
    all(`SELECT id, text, author, source, audience FROM quotes WHERE active = 1 AND audience IN ${a} ORDER BY id`),
    all(`SELECT id, kind, title, author, url, summary, image, icon, audience FROM library WHERE status = 'approved' AND kind IN ('article', 'video') AND audience IN ${a} ORDER BY pinned DESC, priority, created_at`),
    all(`SELECT id, title, description, kind, days, minutes, target, audience FROM challenges WHERE active = 1 AND audience IN ${a} ORDER BY priority, created_at`),
    all(`SELECT id, title, short, detail, app, link, audience FROM tips WHERE active = 1 AND audience IN ${a} ORDER BY priority, created_at`)
  ]);
  return { quotes, articles: lib.filter((x) => x.kind === 'article'), videos: lib.filter((x) => x.kind === 'video'), challenges, tips };
}

export async function buildPlan(db, week, version, h, base) {
  const c = await candidates(db, version), used = await history(db, version, week);
  const ws = weekStart(week, h);
  const news = (await db.prepare(`SELECT id FROM news WHERE status = 'published' AND audience IN ${inList(version === 'initiate' ? ['all', 'initiate'] : ['all'])}
    AND published_at >= ?1 ORDER BY published_at DESC LIMIT 3`).bind(ws - NEXT_DAYS * DAY).all()).results.map((r) => r.id);
  const isInit = (x) => x.audience === 'initiate';
  const siteTips = c.tips.filter((x) => x.app === 'site'), copTips = c.tips.filter((x) => x.app === 'copilot');
  const plan = base ? JSON.parse(JSON.stringify(base)) : {
    banner: '', note: { title: '', body: '' }, events: null, saveDate: null, news,
    quote: pickFresh(c.quotes.filter((x) => /Rajinder/.test(x.author)), used.quote, week),
    article: pickFresh(c.articles, used.article, week),
    video: pickFresh(c.videos, used.video, week),
    tipMain: pickFresh(siteTips.filter((x) => x.detail), used.tipMain, week),
    copilot: true,   // the Meditation Copilot section (challenge + Copilot tips); the editor can leave it out
    challenge: pickFresh(c.challenges, used.challenge, week),
    tipCopilot: pickFresh(copTips.filter((x) => x.detail), used.tipCopilot, week),
    tips: [], extra: []
  };
  if (version === 'initiate') {   // the initiates' issue starts as a copy of the public one, with initiate-only picks where there are some
    plan.news = news;
    plan.challenge = pickFresh(c.challenges, used.challenge, week, isInit) || plan.challenge;
    plan.tipCopilot = pickFresh(copTips.filter((x) => x.detail), used.tipCopilot, week, isInit) || plan.tipCopilot;
    plan.extra = plan.extra || [];
  }
  // Short tips: one more about sosmn.org (Tips section) and one more about Copilot (Copilot section)
  const next = (l, not) => { const r = l.filter((x) => x.id !== not); return r.length ? r[hashWeek(week + version) % r.length] : null; };
  plan.tips = [next(siteTips, plan.tipMain), next(copTips, plan.tipCopilot)].filter(Boolean).map((x) => x.id);
  return plan;
}

/* ---------- validation ---------- */
const idOf = (v) => (v == null || v === '' ? null : /^[\w:-]{1,80}$/.test(String(v)) ? String(v) : (() => { throw Object.assign(new Error('Invalid id'), { status: 400 }); })());
const ids = (v, max = 40) => (v == null ? null : (Array.isArray(v) ? v : []).slice(0, max).map(idOf).filter(Boolean));
const txt = (v, max) => String(v == null ? '' : v).replace(/\r\n/g, '\n').trim().slice(0, max);
export function validatePlan(p) {
  p = p || {};
  const extra = (Array.isArray(p.extra) ? p.extra : []).slice(0, 6).map((x) => ({ title: txt(x && x.title, 120), body: txt(x && x.body, 4000) })).filter((x) => x.title || x.body);
  const banner = txt(p.banner, 600);
  if (banner && !/^(https:\/\/|\/)[^\s]*$/.test(banner)) throw Object.assign(new Error('The banner must be a picture link starting with https:// or /'), { status: 400 });
  return {
    banner, copilot: p.copilot !== false, tipCopilot: idOf(p.tipCopilot),
    note: { title: txt(p.note && p.note.title, 120), body: txt(p.note && p.note.body, 4000) },
    events: ids(p.events, 60), saveDate: ids(p.saveDate, 20), news: ids(p.news, 6) || [],
    quote: idOf(p.quote), article: idOf(p.article), video: idOf(p.video), challenge: idOf(p.challenge), tipMain: idOf(p.tipMain),
    tips: ids(p.tips, 4) || [], extra
  };
}

/* ---------- the issue as readers see it ---------- */
function evOut(e) {
  return { id: e.id, title: e.title, startsAt: e.starts_at, endsAt: e.ends_at, venue: e.venue || '', format: e.format, kind: e.kind || '', access: e.access || 'public',
    flyerId: e.flyer_id || null, featured: !!e.is_hero, description: String(e.description || '').replace(/\s+/g, ' ').trim().slice(0, 240) };
}
export const NEWS_CATS = ['Center News', 'Talks & Retreats', 'Youth & Family', 'Peace Fest', 'Interfaith', 'Celebrations', 'Press'];
export function newsLink(r) { return r.kind === 'external' ? r.url : r.legacy ? '/news/' + r.slug + '/' : '/news/story/?s=' + encodeURIComponent(r.slug || r.id); }
function newsOut(r, full = true) {
  let photos = [], related = []; try { photos = JSON.parse(r.photos || '[]'); } catch { /* none */ } try { related = JSON.parse(r.related || '[]'); } catch { /* none */ }
  const o = { id: r.id, slug: r.slug || r.id, title: r.title, summary: r.summary, category: r.category || 'Center News', kind: r.kind || 'story', url: r.url || '', source: r.source || '',
    thumb: r.thumb || '', format: r.format || 'text', storyDate: r.story_date || null, legacy: !!r.legacy, review: r.review || 'reviewed', link: newsLink(r),
    eventId: r.event_id || null, audience: r.audience, status: r.status, publishedAt: r.published_at,
    photos: r.photo_consent ? photos : [], photoConsent: !!r.photo_consent, updatedAt: r.updated_at };
  if (full) { o.body = r.body; o.related = related; } else o.photoCount = o.photos.length;
  return o;
}
const slugify = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'story';
export async function banner(db) {
  const r = await db.prepare("SELECT value FROM settings WHERE center_id = 'mpls' AND key = 'newsletterBanner'").first().catch(() => null);
  try { const v = r && JSON.parse(r.value); if (v && v.image) return v; } catch { /* default */ }
  return DEFAULT_BANNER;
}
export async function intros(db) {
  const r = await db.prepare("SELECT value FROM settings WHERE center_id = 'mpls' AND key = 'newsletterIntros'").first().catch(() => null);
  try {
    const v = r && JSON.parse(r.value);
    if (Array.isArray(v) && v.length) {
      const nu = DEFAULT_INTROS.find((x) => x.key === 'center');
      return v.map((x) => x.key === 'center' && x.body === OLD_CENTER_BODY ? { ...x, body: nu.body, imageAlt: nu.imageAlt, linkText: x.linkText === 'Visit us' ? nu.linkText : x.linkText } : x);
    }
  } catch { /* default */ }
  return DEFAULT_INTROS;
}
export async function resolve(db, plan, version, week, h) {
  const ws = weekStart(week, h), lv = inList(LEVELS[version]);
  // null = automatic (the 14 days from Monday; featured events 2–8 weeks ahead); a list = the editor's own picks, any upcoming event
  const picked = async (list) => (list.length ? (await db.prepare(`SELECT * FROM events WHERE status != 'cancelled' AND access IN ${lv} AND starts_at >= ?1
    AND id IN ${inList(list.map((x) => x.replace(/'/g, '')))} ORDER BY starts_at LIMIT 80`).bind(ws).all()).results : []);
  const ev = plan.events ? await picked(plan.events) : (await db.prepare(`SELECT * FROM events WHERE status != 'cancelled' AND access IN ${lv} AND starts_at >= ?1 AND starts_at < ?2 ORDER BY starts_at LIMIT 80`)
    .bind(ws, ws + NEXT_DAYS * DAY).all()).results;
  const sd = plan.saveDate ? await picked(plan.saveDate) : (await db.prepare(`SELECT * FROM events WHERE status != 'cancelled' AND is_hero = 1 AND access IN ${lv} AND starts_at >= ?1 AND starts_at < ?2 ORDER BY starts_at LIMIT 20`)
    .bind(ws + NEXT_DAYS * DAY, ws + SAVE_DATE_DAYS * DAY).all()).results;
  const one = (sql, id) => (id ? db.prepare(sql).bind(id).first() : null);
  const a = inList(AUD[version]);
  const [quote, article, video, challenge, tipMain, tipCopilot] = await Promise.all([
    one(`SELECT text, author, source FROM quotes WHERE id = ?1 AND audience IN ${a}`, plan.quote),
    one(`SELECT id, title, author, url, summary, image, icon FROM library WHERE id = ?1 AND kind = 'article' AND audience IN ${a}`, plan.article),
    one(`SELECT id, title, author, url, summary, image FROM library WHERE id = ?1 AND kind = 'video' AND audience IN ${a}`, plan.video),
    one(`SELECT id, title, description, kind, days, minutes, target, audience FROM challenges WHERE id = ?1 AND audience IN ${a}`, plan.challenge),
    one(`SELECT id, title, short, detail, app, link FROM tips WHERE id = ?1 AND audience IN ${a}`, plan.tipMain),
    one(`SELECT id, title, short, detail, app, link FROM tips WHERE id = ?1 AND audience IN ${a}`, plan.tipCopilot)
  ]);
  const tipRows = plan.tips && plan.tips.length ? (await db.prepare(`SELECT id, title, short, app, link FROM tips WHERE audience IN ${a} AND id IN ${inList(plan.tips.map((x) => x.replace(/'/g, '')))}`).all()).results : [];
  const newsRows = plan.news && plan.news.length ? (await db.prepare(`SELECT * FROM news WHERE status = 'published' AND audience IN ${inList(version === 'initiate' ? ['all', 'initiate'] : ['all'])}
    AND id IN ${inList(plan.news.map((x) => x.replace(/'/g, '')))} ORDER BY published_at DESC`).all()).results : [];
  const yt = video && h.youtubeId(video.url);
  if (video && !video.image && yt) video.image = 'https://i.ytimg.com/vi/' + yt + '/hqdefault.jpg';
  if (article) article.link = article.url || '/copilot/#learn?a=' + encodeURIComponent(article.id);
  if (video) video.link = video.url || '/copilot/#learn?v=' + encodeURIComponent(video.id);
  if (challenge) challenge.link = '/copilot/#roadmap';
  const more = plan.tips.map((id) => tipRows.find((t) => t.id === id)).filter(Boolean);
  const withCopilot = plan.copilot !== false;
  const b = await banner(db);
  return {
    week, version, from: ws, to: ws + NEXT_DAYS * DAY,
    banner: plan.banner ? { image: plan.banner, alt: b.alt } : b,
    note: plan.note && (plan.note.title || plan.note.body) ? plan.note : null,
    events: ev.map(evOut), saveDate: sd.map(evOut),
    news: newsRows.map((r) => newsOut(r)).map(({ status, audience, photoConsent, updatedAt, related, review, ...x }) => (x.format === 'html' ? { ...x, body: '' } : x)),
    quote: quote || null, article: article || null, video: video || null,
    tips: { main: tipMain && tipMain.app !== 'copilot' ? tipMain : null, more: more.filter((t) => t.app !== 'copilot') },
    copilot: withCopilot ? { challenge: challenge || null, tip: tipCopilot || null, more: more.filter((t) => t.app === 'copilot') } : null,
    extra: version === 'initiate' ? plan.extra || [] : [],
    intros: await intros(db)
  };
}

/* ---------- drafts ---------- */
export async function ensureDrafts(db, week, h, by) {
  const t = h.now(), out = {};
  const get = (v) => db.prepare('SELECT * FROM newsletters WHERE week = ?1 AND version = ?2').bind(week, v).first();
  let all = await get('all');
  if (!all) {
    const plan = await buildPlan(db, week, 'all', h);
    await db.prepare('INSERT OR IGNORE INTO newsletters (id, week, version, title, status, plan, created_by, updated_by, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, \'draft\', ?5, ?6, ?6, ?7, ?7)')
      .bind(crypto.randomUUID(), week, 'all', weekTitle(week), JSON.stringify(plan), by || null, t).run();
    all = await get('all'); out.all = 'created';
  }
  if (!(await get('initiate'))) {
    const plan = await buildPlan(db, week, 'initiate', h, JSON.parse(all.plan));
    await db.prepare('INSERT OR IGNORE INTO newsletters (id, week, version, title, status, plan, created_by, updated_by, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, \'draft\', ?5, ?6, ?6, ?7, ?7)')
      .bind(crypto.randomUUID(), week, 'initiate', weekTitle(week) + ' · Initiates', JSON.stringify(plan), by || null, t).run();
    out.initiate = 'created';
  }
  return out;
}
// Cron (Thursdays): make next week's drafts if they don't exist yet
export async function weeklyDrafts(env, h) { return ensureDrafts(env.DB, addDays(weekOf(h.now(), h), 7), h, 'cron'); }

function nlOut(r, withPlan) {
  const o = { id: r.id, week: r.week, version: r.version, title: r.title, status: r.status, publishedAt: r.published_at || null, updatedAt: r.updated_at };
  if (withPlan) { try { o.plan = JSON.parse(r.plan); } catch { o.plan = {}; } }
  return o;
}
function quoteOut(r) { return { id: r.id, text: r.text, author: r.author, source: r.source, audience: r.audience, active: !!r.active, updatedAt: r.updated_at }; }
function tipOut(r) { return { id: r.id, title: r.title, short: r.short, detail: r.detail, app: r.app, link: r.link, audience: r.audience, active: !!r.active, priority: r.priority, updatedAt: r.updated_at }; }

/* ---------- routes ---------- */
// Returns a Response, or null when the path isn't one of ours.
export async function newsletterRoutes(request, env, path, url, J, h) {
  const db = env.DB, method = request.method, bad = h.bad;
  let m;
  const requireComms = async () => {
    const s = await h.requireUser(request, env); s.role = await h.roleOf(env, s.email);
    if (!COMMS_ROLES.includes(s.role)) throw new h.HttpError(403, 'Communications team and admins only'); return s;
  };
  // Who may read the initiates' issue: signed-in initiates, and the communications team / admins
  const canInitiate = async () => {
    const s = await h.readSession(request, env); if (!s) return false;
    if (COMMS_ROLES.includes(await h.roleOf(env, s.email))) return true;
    const u = await h.loadUser(db, s.uid); return !!(u && !u.blocked_at && u.category === 'initiate');
  };
  const versionParam = async () => {
    const v = url.searchParams.get('version') || 'all';
    if (!VERSIONS.includes(v)) throw bad('Version must be all or initiate');
    if (v === 'initiate' && !(await canInitiate())) throw new h.HttpError(403, 'The initiates’ edition is for initiates. Please sign in.');
    return v;
  };
  const issueOut = (r) => { let c = null; try { c = JSON.parse(r.content); } catch { /* none */ } return { ...nlOut(r), content: c }; };

  /* ---- public: the newsletter ---- */
  if (path === '/api/newsletter' && method === 'GET') {
    const v = await versionParam();
    const r = await db.prepare("SELECT * FROM newsletters WHERE version = ?1 AND status = 'published' ORDER BY week DESC, published_at DESC LIMIT 1").bind(v).first();
    return J({ issue: r ? issueOut(r) : null, initiate: await canInitiate() });
  }
  if (path === '/api/newsletter/archive' && method === 'GET') {
    const v = await versionParam();
    const rows = (await db.prepare("SELECT * FROM newsletters WHERE version = ?1 AND status = 'published' ORDER BY week DESC LIMIT 200").bind(v).all()).results;
    return J({ issues: rows.map((r) => nlOut(r)), initiate: await canInitiate() });
  }
  if ((m = /^\/api\/newsletter\/([\w-]+)$/.exec(path)) && method === 'GET' && m[1] !== 'archive') {
    const r = await db.prepare("SELECT * FROM newsletters WHERE id = ?1 AND status = 'published'").bind(m[1]).first();
    if (!r) throw new h.HttpError(404, 'Newsletter not found');
    if (r.version === 'initiate' && !(await canInitiate())) throw new h.HttpError(403, 'The initiates’ edition is for initiates. Please sign in.');
    return J({ issue: issueOut(r), initiate: await canInitiate() });
  }
  if (path === '/api/newsletter/hit' && method === 'POST') {   // anonymous count of opens: only the issue id, never who
    const id = idOf((await h.body(request)).id);
    if (id && (await db.prepare("SELECT 1 FROM newsletters WHERE id = ?1 AND status = 'published'").bind(id).first()))
      await db.prepare("INSERT INTO library_stats (item_id, action, day, n) VALUES (?1, 'open', ?2, 1) ON CONFLICT(item_id, action, day) DO UPDATE SET n = n + 1").bind('nl:' + id, h.centerDay(h.now())).run();
    return J({ ok: true });
  }

  /* ---- public: home page (sosmn.org) ---- */
  if (path === '/api/testimonials' && method === 'GET') {   // notes visitors allowed us to share, that an admin made public: first name only
    const rows = (await db.prepare(`SELECT n.body, n.updated_at, u.name, e.id AS eid, e.title, e.starts_at FROM event_notes n JOIN users u ON u.id = n.user_id JOIN events e ON e.id = n.event_id
      WHERE n.is_public = 1 AND n.share_ok = 1 AND u.blocked_at IS NULL AND e.access = 'public' ORDER BY e.starts_at DESC, n.updated_at DESC LIMIT 6`).all()).results;
    return J({ testimonials: rows.map((r) => ({ body: r.body, firstName: String(r.name || '').trim().split(/\s+/)[0] || 'A visitor', eventId: r.eid, eventTitle: r.title, eventAt: r.starts_at })) });
  }
  if (path === '/api/tips/today' && method === 'GET') {   // one sosmn.org tip a day, the same for everyone that day (center time)
    const l = (await db.prepare("SELECT id, title, short, detail, link FROM tips WHERE active = 1 AND app = 'site' AND audience = 'all' ORDER BY priority, created_at").all()).results;
    const day = Math.floor(Date.parse(h.centerDay(h.now()) + 'T12:00:00Z') / DAY);
    return J({ tip: l.length ? l[day % l.length] : null });
  }

  /* ---- public: news posts ---- */
  if (path === '/api/news' && method === 'GET') {   // the News list (no story text)
    const aud = (await canInitiate()) ? ['all', 'initiate'] : ['all'];
    const rows = (await db.prepare(`SELECT * FROM news WHERE status = 'published' AND audience IN ${inList(aud)} ORDER BY COALESCE(story_date, '') DESC, published_at DESC LIMIT 1000`).all()).results;
    return J({ news: rows.map((r) => newsOut(r, false)).map(({ photoConsent, status, review, ...x }) => x), categories: NEWS_CATS });
  }
  if (path === '/api/news/item' && method === 'GET') {   // one story, by its address name (slug)
    const slug = String(url.searchParams.get('s') || '').slice(0, 100);
    const r = await db.prepare("SELECT * FROM news WHERE slug = ?1 AND status = 'published'").bind(slug).first();
    if (!r || (r.audience === 'initiate' && !(await canInitiate()))) throw new h.HttpError(404, 'This story isn’t available.');
    const near = async (op, dir) => db.prepare(`SELECT title, slug, kind, url, legacy FROM news WHERE status = 'published' AND audience = 'all' AND kind != 'external' AND (COALESCE(story_date, '') ${op} ?1 OR (COALESCE(story_date, '') = ?1 AND id ${op} ?2)) ORDER BY COALESCE(story_date, '') ${dir}, id ${dir} LIMIT 1`).bind(r.story_date || '', r.id).first();
    const [newer, older] = await Promise.all([near('>', 'ASC'), near('<', 'DESC')]);
    const nav = (x) => (x ? { title: x.title, link: newsLink(x) } : null);
    const { photoConsent, status, review, ...item } = newsOut(r);
    return J({ item, newer: nav(newer), older: nav(older) });
  }

  /* ---- admin: newsletters ---- */
  if (path === '/api/admin/newsletters' && method === 'GET') {
    await requireComms();
    const rows = (await db.prepare('SELECT * FROM newsletters ORDER BY week DESC, version LIMIT 400').all()).results;
    const opens = {}; (await db.prepare("SELECT item_id, SUM(n) AS n FROM library_stats WHERE item_id LIKE 'nl:%' GROUP BY item_id").all()).results.forEach((r) => { opens[r.item_id.slice(3)] = r.n; });
    const next = addDays(weekOf(h.now(), h), 7);
    return J({ newsletters: rows.map((r) => ({ ...nlOut(r), opens: opens[r.id] || 0 })), thisWeek: weekOf(h.now(), h), nextWeek: next });
  }
  if (path === '/api/admin/newsletters' && method === 'POST') {   // make the drafts for a week (both versions)
    const s = await requireComms();
    const week = String((await h.body(request)).week || '');
    if (!okWeek(week)) throw bad('Choose the Monday of the week (YYYY-MM-DD)');
    const res = await ensureDrafts(db, week, h, s.uid);
    await h.logAdmin(env, s, 'newsletter_draft', week);
    return J({ ok: true, week, ...res }, 201);
  }
  if ((m = /^\/api\/admin\/newsletters\/([\w-]+)$/.exec(path)) && method === 'GET') {
    await requireComms();
    const r = await db.prepare('SELECT * FROM newsletters WHERE id = ?1').bind(m[1]).first();
    if (!r) throw new h.HttpError(404, 'Newsletter not found');
    const o = nlOut(r, true), c = await candidates(db, r.version), used = await history(db, r.version, r.week);
    const ws = weekStart(r.week, h), lv = inList(LEVELS[r.version]);
    // Every upcoming event can be picked: from Monday of the issue week up to 12 weeks ahead. "auto" marks what's ticked by default.
    const up = (await db.prepare(`SELECT * FROM events WHERE status != 'cancelled' AND access IN ${lv} AND starts_at >= ?1 AND starts_at < ?2 ORDER BY starts_at LIMIT 300`)
      .bind(ws, ws + PICK_DAYS * DAY).all()).results.map(evOut);
    const evs = up.map((e) => ({ ...e, auto: e.startsAt < ws + NEXT_DAYS * DAY }));
    const sd = up.filter((e) => e.startsAt >= ws + NEXT_DAYS * DAY).map((e) => ({ ...e, auto: e.featured && e.startsAt < ws + SAVE_DATE_DAYS * DAY }));
    const news = (await db.prepare(`SELECT * FROM news WHERE status = 'published' AND audience IN ${inList(r.version === 'initiate' ? ['all', 'initiate'] : ['all'])} ORDER BY published_at DESC LIMIT 30`).all()).results.map((r) => newsOut(r, false));
    const mark = (k, l) => l.map((x) => ({ ...x, lastFeatured: used[k][x.id] || null }));
    o.options = { quotes: mark('quote', c.quotes), articles: mark('article', c.articles), videos: mark('video', c.videos), challenges: mark('challenge', c.challenges),
      tips: c.tips.map((x) => ({ ...x, lastFeatured: used[x.app === 'copilot' ? 'tipCopilot' : 'tipMain'][x.id] || null })), events: evs, saveDate: sd, news };
    o.repeats = Object.fromEntries(PICKS.filter((k) => o.plan[k] && used[k][o.plan[k]]).map((k) => [k, used[k][o.plan[k]]]));
    o.preview = r.status === 'published' && r.content ? JSON.parse(r.content) : await resolve(db, o.plan, r.version, r.week, h);
    return J({ newsletter: o });
  }
  if ((m = /^\/api\/admin\/newsletters\/([\w-]+)$/.exec(path)) && method === 'PATCH') {
    const s = await requireComms();
    const r = await db.prepare('SELECT * FROM newsletters WHERE id = ?1').bind(m[1]).first();
    if (!r) throw new h.HttpError(404, 'Newsletter not found');
    if (r.status === 'published') throw bad('This issue is published. Unpublish it first to make changes.');
    const b = await h.body(request);
    const title = b.title !== undefined ? txt(b.title, 140) || weekTitle(r.week) : r.title;
    const plan = b.plan !== undefined ? JSON.stringify(validatePlan(b.plan)) : r.plan;
    await db.prepare('UPDATE newsletters SET title = ?2, plan = ?3, updated_by = ?4, updated_at = ?5 WHERE id = ?1').bind(r.id, title, plan, s.uid, h.now()).run();
    await h.logAdmin(env, s, 'newsletter_edit', r.id, r.week + ' ' + r.version);
    return J({ ok: true });
  }
  if ((m = /^\/api\/admin\/newsletters\/([\w-]+)\/(publish|unpublish|rebuild)$/.exec(path)) && method === 'POST') {
    const s = await requireComms();
    const r = await db.prepare('SELECT * FROM newsletters WHERE id = ?1').bind(m[1]).first();
    if (!r) throw new h.HttpError(404, 'Newsletter not found');
    const t = h.now();
    if (m[2] === 'publish') {
      const content = await resolve(db, JSON.parse(r.plan), r.version, r.week, h);
      await db.prepare("UPDATE newsletters SET status = 'published', content = ?2, published_at = ?3, updated_by = ?4, updated_at = ?3 WHERE id = ?1").bind(r.id, JSON.stringify(content), t, s.uid).run();
    } else if (m[2] === 'unpublish') {
      await db.prepare("UPDATE newsletters SET status = 'draft', content = NULL, published_at = NULL, updated_by = ?2, updated_at = ?3 WHERE id = ?1").bind(r.id, s.uid, t).run();
    } else {   // start over from fresh automatic picks (drafts only)
      if (r.status === 'published') throw bad('Unpublish it first.');
      const base = r.version === 'initiate' ? await db.prepare("SELECT plan FROM newsletters WHERE week = ?1 AND version = 'all'").bind(r.week).first() : null;
      const plan = await buildPlan(db, r.week, r.version, h, base ? JSON.parse(base.plan) : undefined);
      await db.prepare('UPDATE newsletters SET plan = ?2, updated_by = ?3, updated_at = ?4 WHERE id = ?1').bind(r.id, JSON.stringify(plan), s.uid, t).run();
    }
    await h.logAdmin(env, s, 'newsletter_' + m[2], r.id, r.week + ' ' + r.version);
    return J({ ok: true });
  }
  if ((m = /^\/api\/admin\/newsletters\/([\w-]+)$/.exec(path)) && method === 'DELETE') {
    const s = await requireComms();
    const r = await db.prepare('SELECT * FROM newsletters WHERE id = ?1').bind(m[1]).first();
    if (!r) throw new h.HttpError(404, 'Newsletter not found');
    if (r.status === 'published') throw bad('Published issues stay in the archive. Unpublish it first if it must go.');
    await db.prepare('DELETE FROM newsletters WHERE id = ?1').bind(r.id).run();
    await h.logAdmin(env, s, 'newsletter_delete', r.id, r.week + ' ' + r.version);
    return J({ ok: true });
  }
  if (path === '/api/admin/newsletter-banner' && (method === 'GET' || method === 'PUT')) {
    const s = await requireComms();
    if (method === 'PUT') {
      const b = await h.body(request), o = { image: txt(b.image, 600), alt: txt(b.alt, 300) };
      if (!o.image || !/^(https:\/\/|\/)[^\s]*$/.test(o.image)) throw bad('The banner must be a picture link starting with https:// or /');
      await db.prepare("INSERT INTO settings (center_id, key, value, updated_at, updated_by) VALUES ('mpls', 'newsletterBanner', ?1, ?2, ?3) ON CONFLICT(center_id, key) DO UPDATE SET value = ?1, updated_at = ?2, updated_by = ?3")
        .bind(JSON.stringify(o), h.now(), s.uid).run();
      await h.logAdmin(env, s, 'settings', 'newsletterBanner');
    }
    return J({ banner: await banner(db), defaults: DEFAULT_BANNER });
  }
  if (path === '/api/admin/newsletter-intros' && (method === 'GET' || method === 'PUT')) {
    const s = await requireComms();
    if (method === 'PUT') {
      const b = await h.body(request);
      const list = (Array.isArray(b.intros) ? b.intros : []).slice(0, 4).map((x, i) => {
        const o = { key: txt(x.key, 20) || 'intro' + i, title: txt(x.title, 120), body: txt(x.body, 1200), image: txt(x.image, 600), imageAlt: txt(x.imageAlt, 200), link: txt(x.link, 600), linkText: txt(x.linkText, 60) };
        if (!o.title || !o.body) throw bad('Each introduction needs a title and a short paragraph');
        for (const u of [o.image, o.link]) if (u && !/^(https:\/\/|\/)[^\s]*$/.test(u)) throw bad('Links and pictures must start with https:// or /');
        return o;
      });
      if (!list.length) throw bad('Add at least one introduction');
      await db.prepare("INSERT INTO settings (center_id, key, value, updated_at, updated_by) VALUES ('mpls', 'newsletterIntros', ?1, ?2, ?3) ON CONFLICT(center_id, key) DO UPDATE SET value = ?1, updated_at = ?2, updated_by = ?3")
        .bind(JSON.stringify(list), h.now(), s.uid).run();
      await h.logAdmin(env, s, 'settings', 'newsletterIntros');
    }
    return J({ intros: await intros(db), defaults: DEFAULT_INTROS });
  }

  /* ---- admin: quotes, tips, news ---- */
  const TABLES = {
    quotes: { out: quoteOut, order: 'active DESC, author, id', fields: (b, p) => {
      const o = {};
      if (!p || b.text !== undefined) { o.text = txt(b.text, 400); if (!o.text) throw bad('Write the quote'); if (o.text.split(/\s+/).length > 60) throw bad('Please keep quotes short (60 words at most)'); }
      if (!p || b.source !== undefined) { o.source = txt(b.source, 200); if (!o.source) throw bad('Every quote needs its source (book, talk or page)'); }
      if (b.author !== undefined || !p) o.author = txt(b.author, 120) || 'Sant Rajinder Singh Ji Maharaj';
      return o;
    } },
    tips: { out: tipOut, order: 'active DESC, priority, created_at', fields: (b, p) => {
      const o = {};
      if (!p || b.title !== undefined) { o.title = txt(b.title, 120); if (!o.title) throw bad('Give the tip a title'); }
      if (!p || b.short !== undefined) { o.short = txt(b.short, 240); if (!o.short) throw bad('Write the one-line version'); }
      if (b.detail !== undefined) o.detail = txt(b.detail, 3000);
      if (b.app !== undefined) { if (!['site', 'copilot'].includes(b.app)) throw bad('App must be site or copilot'); o.app = b.app; }
      if (b.link !== undefined) { o.link = txt(b.link, 400); if (o.link && !/^(https:\/\/|\/)[^\s]*$/.test(o.link)) throw bad('Links must start with https:// or /'); }
      if (b.priority !== undefined) o.priority = Math.max(0, Math.min(10000, Math.round(Number(b.priority)) || 0));
      return o;
    } },
    news: { out: newsOut, order: "CASE status WHEN 'draft' THEN 0 ELSE 1 END, COALESCE(story_date, '') DESC, COALESCE(published_at, updated_at) DESC", fields: (b, p) => {
      const o = {};
      if (!p || b.title !== undefined) { o.title = txt(b.title, 160); if (!o.title) throw bad('Give the story a title'); }
      if (b.summary !== undefined) o.summary = txt(b.summary, 400);
      if (b.body !== undefined) o.body = txt(b.body, 80000);
      if (b.eventId !== undefined) o.event_id = idOf(b.eventId);
      if (b.slug !== undefined) { o.slug = String(b.slug || '').trim().toLowerCase(); if (!/^[a-z0-9][a-z0-9-]{1,78}[a-z0-9]$/.test(o.slug)) throw bad('The address name may use a–z, 0–9 and dashes (3 to 80 characters)'); }
      if (b.category !== undefined) { if (!NEWS_CATS.includes(b.category)) throw bad('Choose a topic'); o.category = b.category; }
      if (b.storyDate !== undefined) { if (!/^\d{4}-\d{2}-\d{2}$/.test(b.storyDate || '') || isNaN(Date.parse(b.storyDate))) throw bad('Choose the story’s date'); o.story_date = b.storyDate; }
      if (b.kind !== undefined) { if (!['story', 'article', 'external'].includes(b.kind)) throw bad('Unknown kind'); o.kind = b.kind; }
      if (b.url !== undefined) { o.url = txt(b.url, 600); if (o.url && !/^https:\/\/[^\s]+$/.test(o.url)) throw bad('The link must start with https://'); }
      if (b.source !== undefined) o.source = txt(b.source, 120);
      if (b.thumb !== undefined) { o.thumb = txt(b.thumb, 600); if (o.thumb && !/^(https:\/\/|\/)[^\s]*$/.test(o.thumb)) throw bad('The picture must start with https:// or /'); }
      if (b.related !== undefined) o.related = JSON.stringify((Array.isArray(b.related) ? b.related : []).slice(0, 20).map((x, i) => ({ anchor: txt(x && x.anchor, 120) || 'related-' + (i + 1), title: txt(x && x.title, 200), body: txt(x && x.body, 40000) })).filter((x) => x.title || x.body));
      if (b.review !== undefined) { if (!['needs_review', 'reviewed'].includes(b.review)) throw bad('Unknown review state'); o.review = b.review; }
      if (b.photos !== undefined) o.photos = JSON.stringify((Array.isArray(b.photos) ? b.photos : []).slice(0, 12).map((x) => ({ id: idOf(x && x.id), caption: txt(x && x.caption, 200) })).filter((x) => x.id));
      if (b.photoConsent !== undefined) o.photo_consent = b.photoConsent ? 1 : 0;
      return o;
    } }
  };
  if ((m = /^\/api\/admin\/(quotes|tips|news)(?:\/([\w-]+))?$/.exec(path))) {
    // Quotes and tips are spiritual content: Super Admin / admins only (v0.27). News: also Comms Admins and Social Admins (v0.31).
    const s = await h.requireUser(request, env); s.role = await h.roleOf(env, s.email);
    const T = TABLES[m[1]], tb = m[1], t = h.now();
    if (!(['owner', 'admin'].includes(s.role) || (tb === 'news' && ['comms', 'social'].includes(s.role)))) throw new h.HttpError(403, tb === 'news' ? 'Admins, Comms Admins and Social Admins only' : 'Admins only');
    if (method === 'GET' && !m[2]) return J({ [tb]: (await db.prepare(`SELECT * FROM ${tb} ORDER BY ${T.order} LIMIT 1000`).all()).results.map((r) => T.out(r)) });
    if (method === 'DELETE' && m[2]) {
      await db.prepare(`DELETE FROM ${tb} WHERE id = ?1`).bind(m[2]).run();
      await h.logAdmin(env, s, tb + '_delete', m[2]); return J({ ok: true });
    }
    if (method === 'POST' || method === 'PATCH') {
      const b = await h.body(request), patch = method === 'PATCH';
      const cur = patch ? await db.prepare(`SELECT * FROM ${tb} WHERE id = ?1`).bind(m[2] || '').first() : null;
      if (patch && !cur) throw new h.HttpError(404, 'Not found');
      const o = T.fields(b, patch);
      if (b.audience !== undefined) { if (!(tb === 'news' ? ['all', 'initiate'] : ['all', 'seeker', 'initiate']).includes(b.audience)) throw bad('Unknown “For”'); o.audience = b.audience; }
      if (b.active !== undefined && tb !== 'news') o.active = b.active ? 1 : 0;
      if (tb === 'news' && b.status !== undefined) {
        if (!['draft', 'published'].includes(b.status)) throw bad('Status must be draft or published');
        o.status = b.status;
        if (b.status === 'published' && !(cur && cur.published_at)) o.published_at = t;
      }
      if (tb === 'news') {
        if ((o.kind || (cur && cur.kind)) === 'external' && !(o.url || (cur && cur.url))) throw bad('A link to another site needs its address');
        if (!patch) {   // a new story: its address name and date
          o.kind = o.kind || 'story'; o.story_date = o.story_date || h.centerDay(t);
          let base = o.slug || slugify(o.title + '-' + o.story_date.slice(0, 4)), slug = base, n = 2;
          while (await db.prepare('SELECT 1 FROM news WHERE slug = ?1').bind(slug).first()) slug = base + '-' + n++;
          o.slug = slug;
        } else if (o.slug && o.slug !== cur.slug) {
          if (cur.legacy) throw bad('Old-site articles keep their address, so existing links keep working.');
          if (await db.prepare('SELECT 1 FROM news WHERE slug = ?1 AND id != ?2').bind(o.slug, cur.id).first()) throw bad('Another story already uses that address name');
        }
        if (patch && cur.legacy && o.kind && o.kind !== cur.kind) throw bad('Old-site articles keep their kind');
        const photos = JSON.parse(o.photos || (cur && cur.photos) || '[]'), consent = o.photo_consent !== undefined ? o.photo_consent : cur ? cur.photo_consent : 0;
        if ((o.status || (cur && cur.status)) === 'published' && photos.length && !consent) throw bad('Tick that the people in the photos agreed (and a parent for any child) before publishing photos.');
      }
      o.updated_at = t;
      const keys = Object.keys(o);
      if (patch) {
        await db.prepare(`UPDATE ${tb} SET ${keys.map((k, i) => k + ' = ?' + (i + 2)).join(', ')} WHERE id = ?1`).bind(cur.id, ...keys.map((k) => o[k])).run();
      } else {
        o.id = (tb === 'quotes' ? 'qt-' : tb === 'tips' ? 'tip-' : 'news-') + crypto.randomUUID().slice(0, 8); o.created_by = s.uid; o.created_at = t;
        const k2 = Object.keys(o);
        await db.prepare(`INSERT INTO ${tb} (${k2.join(', ')}) VALUES (${k2.map((_, i) => '?' + (i + 1)).join(', ')})`).bind(...k2.map((k) => o[k])).run();
      }
      const id = patch ? cur.id : o.id;
      await h.logAdmin(env, s, tb + (patch ? '_edit' : '_create'), id);
      return J({ item: T.out(await db.prepare(`SELECT * FROM ${tb} WHERE id = ?1`).bind(id).first()) }, patch ? 200 : 201);
    }
  }
  return null;
}
