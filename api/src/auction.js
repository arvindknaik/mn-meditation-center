/* Online Auction (v0.30). Spec: project doc SOSMN-AUCTION.md.
 *
 * Who can do what
 *   Owner / admins ........ create auctions and items, open and close bidding, enter or retract bids, block a bidder, payments, report
 *   Bidders ............... the groups the admin picks for each auction (v0.31): Initiates (confirmed by a Comms Admin), Satsangis,
 *                           Seekers (everyone else who is signed in). They agree to the guidelines once per auction, then bid.
 *   Everyone else ......... sees a short note saying who the auction is for, no items
 * Rules (checked here, never only in the browser):
 *   - bidding only while the auction is open (starts_at ≤ now < ends_at) and the item is active
 *   - a bid ≥ the starting price (first bid), otherwise ≥ the current high bid + the increment; whole dollars
 *   - the highest bidder can't bid again on that item
 *   - the check and the save are one transaction, so of two bids at the same moment only one can win
 *   - all items close together; after ends_at the server closes the auction (Sold / Unsold) on the next request
 * Bidders see the current high bid and whether they lead — never other bidders or the history. Admins see everything.
 * Every admin change is recorded in Activity (admin_log).
 */
import { sevaStatus } from './seva.js';

export const TERMS_VERSION = 1;
const ADMIN = ['owner', 'admin'];
const MAX_BID = 1000000;
const TZ = 'America/Chicago';
const CONTACT = 'MinneapolisCenter@sos.org';

const txt = (v, max) => String(v == null ? '' : v).replace(/\r\n/g, '\n').trim().slice(0, max);
const dollars = (v) => { if (v === null || v === undefined || v === '') return NaN; const n = Number(v); return Number.isInteger(n) ? n : NaN; };
const endText = (ms) => new Date(ms).toLocaleString('en-US', { timeZone: TZ, weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });

// The guidelines every bidder agrees to (check box) before their first bid in each auction.
// Plain language. If the meaning changes, raise TERMS_VERSION so everyone agrees again.
export function guidelines(a) {
  return [
    'This auction raises funds for the Science of Spirituality Minneapolis Meditation Center. Thank you for taking part!',
    'A bid is a promise to pay. If yours is the highest bid when the auction closes, you win the item and agree to pay the amount you bid.',
    'Bids can’t be changed or taken back. Please check the amount before you confirm. If you made a mistake, contact the center right away at ' + CONTACT + '.',
    'Each bid must be at least the amount shown: the starting price, or the current high bid plus $' + a.bid_increment + '. Whole dollars only.',
    'You’ll see the current high bid and whether you are the highest bidder. Other bidders’ names and bids are never shown.',
    'All items close together on ' + endText(a.ends_at) + ' (Minneapolis time). Bids that reach us after that aren’t accepted — the website’s clock decides, so please don’t wait for the last second.',
    'Payment is made after the auction, not on this website. The center will contact winners about payment and pick-up.' + (a.notes ? ' ' + a.notes : ''),
    'Items are as described and pictured. If you have a question about an item, please ask before you bid. All sales are final.',
    'For questions about donation receipts, please ask the center treasurer.',
    'Please bid in a spirit of seva and joy. There’s never any pressure to bid.'
  ];
}

// The least the next bid can be
export function nextMin(item, increment) { return item.high_bid == null ? item.min_price : item.high_bid + increment; }
// Where an auction stands right now (an open auction past its end time counts as closed until it is settled)
export function stateOf(a, t) { return a.status === 'draft' ? 'draft' : a.status === 'closed' || t >= a.ends_at ? 'closed' : t < a.starts_at ? 'upcoming' : 'open'; }
// Who can bid (v0.31): the admin picks one or more groups per auction
export const AUDIENCES = ['initiate', 'satsangi', 'seeker'];
const AUD_NAME = { initiate: 'Initiates', satsangi: 'Satsangis', seeker: 'Seekers' };
export function audiencesOf(a) { const l = String((a && a.audiences) || 'initiate,satsangi').split(',').filter((x) => AUDIENCES.includes(x)); return l.length ? l : ['initiate', 'satsangi']; }
export function normAudiences(v) {
  const l = AUDIENCES.filter((x) => (Array.isArray(v) ? v : String(v || '').split(',')).includes(x));
  return l.length ? l.join(',') : null;
}
const listText = (l) => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1];
// May this person bid at all? '' = yes, otherwise the reason
export function whyNot(u, aud) {
  aud = aud || ['initiate', 'satsangi'];
  if (!u) return 'Please sign in.';
  if (u.blocked_at) return 'Your account can’t take part. Please contact ' + CONTACT + '.';
  if (aud.includes(sevaStatus(u))) return '';
  // A self-declared initiate whom a Comms Admin hasn't confirmed (yet) counts as a Seeker
  if (u.category === 'initiate' && aud.includes('initiate')) return 'Your initiate status hasn’t been confirmed yet. Please contact the center admin (' + CONTACT + ').';
  return 'This auction is for ' + listText(AUDIENCES.filter((x) => aud.includes(x)).map((x) => AUD_NAME[x])) + '. Questions? Please contact ' + CONTACT + '.';
}
// The friendly check before the transaction (the transaction checks the same again). '' = OK.
export function bidError(a, item, uid, amount, t) {
  if (!Number.isInteger(amount) || amount <= 0) return 'Please enter a whole dollar amount.';
  if (amount > MAX_BID) return 'That amount is too large.';
  const st = stateOf(a, t);
  if (st === 'upcoming') return 'Bidding hasn’t started yet.';
  if (st !== 'open') return 'Bidding has closed.';
  if (item.status !== 'active') return 'This item isn’t open for bids.';
  if (item.high_bidder_id === uid) return 'You already have the highest bid on this item.';
  const min = nextMin(item, a.bid_increment);
  if (amount < min) return 'Your bid must be at least $' + min + '.';
  return '';
}

export async function auctionRoutes(request, env, path, url, J, h) {
  if (!path.startsWith('/api/auction') && !path.startsWith('/api/admin/auction')) return null;
  const db = env.DB, method = request.method, bad = h.bad, t = h.now();
  let m;
  await settle(db, t);

  /* ---------- helpers ---------- */
  const auctionRow = async (id) => { const a = await db.prepare('SELECT * FROM auctions WHERE id = ?1').bind(id).first(); if (!a) throw new h.HttpError(404, 'Auction not found'); return a; };
  const itemRow = async (id) => { const i = await db.prepare('SELECT * FROM auction_items WHERE id = ?1').bind(id).first(); if (!i) throw new h.HttpError(404, 'Item not found'); return i; };
  const bidderRow = (aid, uid) => db.prepare('SELECT * FROM auction_bidders WHERE auction_id = ?1 AND user_id = ?2').bind(aid, uid).first();
  const auctionOut = (a) => ({ id: a.id, title: a.title, description: a.description, notes: a.notes, startsAt: a.starts_at, endsAt: a.ends_at, increment: a.bid_increment,
    status: a.status, state: stateOf(a, t), closedAt: a.closed_at || null, audiences: audiencesOf(a) });
  // Agreed to the guidelines (or an admin entered a bid on someone's behalf): give them the next bidder number
  const addBidder = async (aid, uid) => {
    for (let i = 0; i < 3; i++) {
      try {
        await db.prepare(`INSERT INTO auction_bidders (auction_id, user_id, bidder_no, terms_version, accepted_at)
          SELECT ?1, ?2, COALESCE(MAX(bidder_no), 100) + 1, ?3, ?4 FROM auction_bidders WHERE auction_id = ?1
          ON CONFLICT(auction_id, user_id) DO UPDATE SET terms_version = ?3, accepted_at = ?4`).bind(aid, uid, TERMS_VERSION, t).run();
        return;
      } catch (e) { if (!/UNIQUE/i.test(String(e && e.message))) throw e; }   // two people at once: try the next number
    }
    throw bad('Please try again');
  };
  // One transaction: the bid is saved only if it still beats the current high bid, and the item's high bid moves with it
  const placeBid = async (item, uid, amount, source, by) => {
    const id = crypto.randomUUID();
    const r = await db.batch([
      db.prepare(`INSERT INTO auction_bids (id, auction_id, item_id, user_id, amount, status, source, entered_by, created_at)
        SELECT ?1, i.auction_id, i.id, ?2, ?3, 'valid', ?4, ?5, ?6 FROM auction_items i JOIN auctions a ON a.id = i.auction_id
        WHERE i.id = ?7 AND a.status = 'open' AND ?6 >= a.starts_at AND ?6 < a.ends_at AND i.status = 'active'
          AND ?3 >= CASE WHEN i.high_bid IS NULL THEN i.min_price ELSE i.high_bid + a.bid_increment END
          AND COALESCE(i.high_bidder_id, '') != ?2`).bind(id, uid, amount, source, by || null, t, item.id),
      db.prepare(`UPDATE auction_items SET high_bid = ?2, high_bidder_id = ?3, bid_count = bid_count + 1, updated_at = ?4
        WHERE id = ?1 AND EXISTS (SELECT 1 FROM auction_bids WHERE id = ?5)`).bind(item.id, amount, uid, t, id)
    ]);
    return r[0].meta && r[0].meta.changes ? id : null;
  };
  // After a retraction: the highest remaining valid bid leads (or wins, if the auction has closed)
  const recalc = async (itemId) => {
    const i = await itemRow(itemId);
    const top = await db.prepare("SELECT user_id, amount FROM auction_bids WHERE item_id = ?1 AND status = 'valid' ORDER BY amount DESC, created_at ASC LIMIT 1").bind(itemId).first();
    const cnt = await db.prepare("SELECT COUNT(*) AS n FROM auction_bids WHERE item_id = ?1 AND status = 'valid'").bind(itemId).first();
    const closed = i.status === 'sold' || i.status === 'unsold';
    const winner = closed && top ? top.user_id : null, changed = closed && winner !== i.winner_id;
    await db.prepare(`UPDATE auction_items SET high_bid = ?2, high_bidder_id = ?3, bid_count = ?4, updated_at = ?5,
      status = CASE WHEN ?6 = 1 THEN (CASE WHEN ?3 IS NULL THEN 'unsold' ELSE 'sold' END) ELSE status END,
      winner_id = CASE WHEN ?6 = 1 THEN ?3 ELSE winner_id END, final_price = CASE WHEN ?6 = 1 THEN ?2 ELSE final_price END,
      payment_status = CASE WHEN ?7 = 1 THEN 'unpaid' ELSE payment_status END WHERE id = ?1`)
      .bind(itemId, top ? top.amount : null, top ? top.user_id : null, cnt.n, t, closed ? 1 : 0, changed ? 1 : 0).run();
  };

  /* =============== bidders =============== */
  // The current auction (open or upcoming; otherwise the last one that closed in the past 60 days)
  if (path === '/api/auction' && method === 'GET') {
    const s = await h.readSession(request, env);
    let a = await db.prepare("SELECT * FROM auctions WHERE status = 'open' ORDER BY starts_at LIMIT 1").first();
    if (!a) a = await db.prepare("SELECT * FROM auctions WHERE status = 'closed' AND ends_at > ?1 ORDER BY ends_at DESC LIMIT 1").bind(t - 60 * 86400000).first();
    if (!s) return J({ signedIn: false, auction: a ? { title: a.title, state: stateOf(a, t), endsAt: a.ends_at } : null });
    const u = await h.loadUser(db, s.uid);
    if (!a) return J({ signedIn: true, auction: null });
    const why = whyNot(u, audiencesOf(a));
    if (why) return J({ signedIn: true, eligible: false, reason: why, auction: { title: a.title, state: stateOf(a, t), endsAt: a.ends_at } });
    const b = await bidderRow(a.id, s.uid);
    const mine = Object.fromEntries((await db.prepare("SELECT item_id, MAX(amount) AS amt FROM auction_bids WHERE auction_id = ?1 AND user_id = ?2 AND status = 'valid' GROUP BY item_id")
      .bind(a.id, s.uid).all()).results.map((r) => [r.item_id, r.amt]));
    const items = (await db.prepare("SELECT * FROM auction_items WHERE auction_id = ?1 AND status IN ('active', 'sold', 'unsold') ORDER BY display_order, item_no").bind(a.id).all()).results;
    return J({
      signedIn: true, eligible: true, now: t, termsVersion: TERMS_VERSION, guidelines: guidelines(a), contact: CONTACT,
      auction: auctionOut(a),
      bidder: b ? { bidderNo: b.bidder_no, accepted: b.terms_version === TERMS_VERSION, blocked: b.status === 'blocked' } : { accepted: false },
      items: items.map((i) => {
        const won = i.status === 'sold' && i.winner_id === s.uid;
        return { id: i.id, itemNo: i.item_no, name: i.name, description: i.description, pictureId: i.picture_id || null, minPrice: i.min_price,
          highBid: i.high_bid, nextMin: nextMin(i, a.bid_increment), leading: i.high_bid != null && i.high_bidder_id === s.uid, myBid: mine[i.id] || null, status: i.status,
          won, finalPrice: won ? i.final_price : undefined, payment: won ? i.payment_status : undefined };
      })
    });
  }
  // Agree to the guidelines (once per auction)
  if ((m = /^\/api\/auction\/([\w-]+)\/accept$/.exec(path)) && method === 'POST') {
    const s = await h.requireUser(request, env), b = await h.body(request);
    const a = await auctionRow(m[1]);
    const why = whyNot(await h.loadUser(db, s.uid), audiencesOf(a)); if (why) throw new h.HttpError(403, why);
    if (!['open', 'upcoming'].includes(stateOf(a, t))) throw bad('This auction isn’t open');
    if (b.agree !== true || Number(b.version) !== TERMS_VERSION) throw bad('Please tick the box to agree to the guidelines');
    await addBidder(a.id, s.uid);
    const r = await bidderRow(a.id, s.uid);
    return J({ ok: true, bidderNo: r.bidder_no });
  }
  // Bid
  if ((m = /^\/api\/auction\/items\/([\w-]+)\/bid$/.exec(path)) && method === 'POST') {
    const s = await h.requireUser(request, env), b = await h.body(request);
    const item = await itemRow(m[1]), a = await auctionRow(item.auction_id);
    const why = whyNot(await h.loadUser(db, s.uid), audiencesOf(a)); if (why) throw new h.HttpError(403, why);
    const br = await bidderRow(a.id, s.uid);
    if (!br || br.terms_version !== TERMS_VERSION) throw new h.HttpError(403, 'Please read and agree to the auction guidelines first');
    if (br.status === 'blocked') throw new h.HttpError(403, 'Bidding isn’t available on your account for this auction. Please contact ' + CONTACT + '.');
    const amount = dollars(b.amount), err = bidError(a, item, s.uid, amount, t);
    if (err) throw bad(err);
    const id = await placeBid(item, s.uid, amount, 'online');
    if (!id) {   // someone else's bid got there first (or bidding just closed)
      const fresh = await itemRow(item.id), fa = await auctionRow(a.id);
      throw new h.HttpError(409, bidError(fa, fresh, s.uid, amount, h.now()) || 'Someone else just bid. Please try again.');
    }
    return J({ ok: true, bidId: id, highBid: amount, nextMin: amount + a.bid_increment });
  }

  /* =============== admin =============== */
  if (!path.startsWith('/api/admin/auction')) throw new h.HttpError(404, 'Not found');
  const s = await h.requireUser(request, env);
  if (!ADMIN.includes(await h.roleOf(env, s.email))) throw new h.HttpError(403, 'Admins only');
  const log = (action, target, detail) => h.logAdmin(env, s, action, target, detail);
  const when = (v, name) => { const n = Number(v); if (!Number.isFinite(n) || n < 946684800000) throw bad(name + ': choose a date and time'); return n; };

  if (path === '/api/admin/auctions' && method === 'GET') {
    const rows = (await db.prepare(`SELECT a.*, (SELECT COUNT(*) FROM auction_items i WHERE i.auction_id = a.id AND i.status != 'withdrawn') AS items,
      (SELECT COUNT(*) FROM auction_bids b WHERE b.auction_id = a.id AND b.status = 'valid') AS bids,
      (SELECT COALESCE(SUM(high_bid), 0) FROM auction_items i WHERE i.auction_id = a.id AND i.status IN ('active', 'sold')) AS raised
      FROM auctions a ORDER BY a.starts_at DESC LIMIT 50`).all()).results;
    return J({ auctions: rows.map((a) => ({ ...auctionOut(a), items: a.items, bids: a.bids, raised: a.raised })) });
  }
  if (path === '/api/admin/auctions' && method === 'POST') {
    const b = await h.body(request);
    const title = txt(b.title, 120); if (!title) throw bad('Title is needed');
    const st = when(b.startsAt, 'Start'), en = when(b.endsAt, 'End'); if (en <= st) throw bad('The end must be after the start');
    const inc = b.increment == null || b.increment === '' ? 5 : dollars(b.increment); if (!(inc >= 1 && inc <= 10000)) throw bad('Bid increment: a whole dollar amount');
    const aud = b.audiences === undefined ? 'initiate,satsangi' : normAudiences(b.audiences); if (!aud) throw bad('Who can bid: choose at least one group');
    const id = crypto.randomUUID();
    await db.prepare(`INSERT INTO auctions (id, title, description, notes, starts_at, ends_at, bid_increment, status, created_by, created_at, updated_at, audiences)
      VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'draft', ?8, ?9, ?9, ?10)`).bind(id, title, txt(b.description, 2000), txt(b.notes, 600), st, en, inc, s.uid, t, aud).run();
    await log('auction_create', id, title);
    return J({ auction: auctionOut(await auctionRow(id)) }, 201);
  }
  if ((m = /^\/api\/admin\/auctions\/([\w-]+)$/.exec(path)) && method === 'GET') {
    const a = await auctionRow(m[1]);
    const items = (await db.prepare(`SELECT i.*, hb.name AS high_name, w.name AS winner_name, w.email AS winner_email, w.phone AS winner_phone,
      (SELECT bidder_no FROM auction_bidders x WHERE x.auction_id = i.auction_id AND x.user_id = i.high_bidder_id) AS high_no
      FROM auction_items i LEFT JOIN users hb ON hb.id = i.high_bidder_id LEFT JOIN users w ON w.id = i.winner_id
      WHERE i.auction_id = ?1 ORDER BY i.display_order, i.item_no`).bind(a.id).all()).results;
    const bidders = (await db.prepare(`SELECT x.*, u.name, u.email, u.phone, (SELECT COUNT(*) FROM auction_bids b WHERE b.auction_id = x.auction_id AND b.user_id = x.user_id AND b.status = 'valid') AS bids
      FROM auction_bidders x JOIN users u ON u.id = x.user_id WHERE x.auction_id = ?1 ORDER BY x.bidder_no`).bind(a.id).all()).results;
    return J({
      auction: auctionOut(a), guidelines: guidelines(a), canBid: await eligibleCount(db, audiencesOf(a)),
      items: items.map((i) => ({ id: i.id, itemNo: i.item_no, name: i.name, description: i.description, pictureId: i.picture_id || null, minPrice: i.min_price, estValue: i.est_value,
        donor: i.donor, displayOrder: i.display_order, status: i.status, highBid: i.high_bid, bidCount: i.bid_count, nextMin: nextMin(i, a.bid_increment),
        highBidder: i.high_bidder_id ? { userId: i.high_bidder_id, name: i.high_name, bidderNo: i.high_no } : null,
        winner: i.winner_id ? { userId: i.winner_id, name: i.winner_name, email: i.winner_email, phone: i.winner_phone || '' } : null, finalPrice: i.final_price,
        paymentStatus: i.payment_status, paymentNote: i.payment_note })),
      bidders: bidders.map((x) => ({ userId: x.user_id, bidderNo: x.bidder_no, name: x.name, email: x.email, phone: x.phone || '', acceptedAt: x.accepted_at, status: x.status, note: x.status_note, bids: x.bids }))
    });
  }
  if ((m = /^\/api\/admin\/auctions\/([\w-]+)$/.exec(path)) && method === 'PATCH') {
    const a = await auctionRow(m[1]), b = await h.body(request), st = stateOf(a, t), sets = [], args = [], what = [];
    const set = (col, v, name) => { args.push(v); sets.push(`${col} = ?${args.length + 1}`); what.push(name); };
    if (b.title !== undefined) { const v = txt(b.title, 120); if (!v) throw bad('Title is needed'); set('title', v, 'title'); }
    if (b.description !== undefined) set('description', txt(b.description, 2000), 'description');
    if (b.notes !== undefined) set('notes', txt(b.notes, 600), 'payment and pick-up notes');
    if (b.audiences !== undefined) { const v = normAudiences(b.audiences); if (!v) throw bad('Who can bid: choose at least one group'); if (v !== audiencesOf(a).join(',')) set('audiences', v, 'who can bid: ' + v); }
    if (a.status === 'closed' && (b.startsAt !== undefined || b.endsAt !== undefined || b.increment !== undefined)) throw bad('This auction has closed');
    const ns = b.startsAt !== undefined ? when(b.startsAt, 'Start') : a.starts_at, ne = b.endsAt !== undefined ? when(b.endsAt, 'End') : a.ends_at;
    if (b.startsAt !== undefined && ns !== a.starts_at) { if (st === 'open') throw bad('Bidding has started: the start can’t change'); set('starts_at', ns, 'start'); }
    if (b.endsAt !== undefined && ne !== a.ends_at) { if (a.status === 'open' && ne <= t) throw bad('Choose an end time in the future (or use Close now)'); set('ends_at', ne, 'end'); }
    if (ne <= ns) throw bad('The end must be after the start');
    if (b.increment !== undefined) {
      const inc = dollars(b.increment); if (!(inc >= 1 && inc <= 10000)) throw bad('Bid increment: a whole dollar amount');
      if (inc !== a.bid_increment) {
        if (await db.prepare('SELECT 1 FROM auction_bids WHERE auction_id = ?1 LIMIT 1').bind(a.id).first()) throw bad('There are bids already: the increment can’t change');
        set('bid_increment', inc, 'increment');
      }
    }
    if (!sets.length) return J({ auction: auctionOut(a) });
    await db.prepare(`UPDATE auctions SET ${sets.join(', ')}, updated_at = ${t} WHERE id = ?1`).bind(a.id, ...args).run();
    await log('auction_edit', a.id, what.join(', '));
    return J({ auction: auctionOut(await auctionRow(a.id)) });
  }
  if ((m = /^\/api\/admin\/auctions\/([\w-]+)$/.exec(path)) && method === 'DELETE') {
    const a = await auctionRow(m[1]);
    if (a.status !== 'draft' || (await db.prepare('SELECT 1 FROM auction_bids WHERE auction_id = ?1 LIMIT 1').bind(a.id).first())) throw bad('Only a draft auction with no bids can be deleted');
    await db.batch([db.prepare('DELETE FROM auction_bidders WHERE auction_id = ?1').bind(a.id), db.prepare('DELETE FROM auction_items WHERE auction_id = ?1').bind(a.id), db.prepare('DELETE FROM auctions WHERE id = ?1').bind(a.id)]);
    await log('auction_delete', a.id, a.title);
    return J({ ok: true });
  }
  // Open bidding (from the start time) · Close now · (extend = PATCH endsAt)
  if ((m = /^\/api\/admin\/auctions\/([\w-]+)\/(open|close)$/.exec(path)) && method === 'POST') {
    const a = await auctionRow(m[1]);
    if (m[2] === 'open') {
      if (a.status !== 'draft') throw bad('This auction is already ' + a.status);
      if (a.ends_at <= t) throw bad('The end time has passed: choose a new end time first');
      if (await db.prepare("SELECT 1 FROM auctions WHERE status = 'open' AND id != ?1").bind(a.id).first()) throw bad('Another auction is open. Close it first (one auction at a time for now).');
      if (!(await db.prepare("SELECT 1 FROM auction_items WHERE auction_id = ?1 AND status = 'active'").bind(a.id).first())) throw bad('Add at least one active item first');
      await db.prepare("UPDATE auctions SET status = 'open', updated_at = ?2 WHERE id = ?1").bind(a.id, t).run();
    } else {
      if (a.status !== 'open') throw bad('This auction isn’t open');
      await db.prepare('UPDATE auctions SET ends_at = MIN(ends_at, ?2), starts_at = MIN(starts_at, ?2), updated_at = ?2 WHERE id = ?1').bind(a.id, t).run();
      await settle(db, t);
    }
    await log('auction_' + m[2], a.id, a.title);
    return J({ auction: auctionOut(await auctionRow(a.id)) });
  }
  // Items
  const itemFields = async (b, cur, a) => {
    const f = {}, hasBids = !!(cur && cur.bid_count > 0);
    if (b.name !== undefined || !cur) { const v = txt(b.name, 120); if (!v) throw bad('Item name is needed'); f.name = v; }
    if (b.description !== undefined) f.description = txt(b.description, 3000);
    if (b.itemNo !== undefined) { const v = txt(b.itemNo, 12); if (v) f.item_no = v; }
    if (b.donor !== undefined) f.donor = txt(b.donor, 120);
    if (b.displayOrder !== undefined) { const v = dollars(b.displayOrder); if (Number.isInteger(v)) f.display_order = v; }
    if (b.pictureId !== undefined) {
      const v = b.pictureId ? txt(b.pictureId, 60) : null;
      if (v && !(await db.prepare('SELECT 1 FROM flyers WHERE id = ?1').bind(v).first())) throw bad('Upload the picture first');
      f.picture_id = v;
    }
    if (b.minPrice !== undefined || !cur) {
      const v = dollars(b.minPrice); if (!(v >= 1 && v <= MAX_BID)) throw bad('Starting price: a whole dollar amount');
      if (hasBids && v !== cur.min_price) throw bad('There are bids already: the starting price can’t change');
      if (!cur || v !== cur.min_price) f.min_price = v;
    }
    if (b.estValue !== undefined) { const v = b.estValue === null || b.estValue === '' ? null : dollars(b.estValue); if (v !== null && !(v >= 0 && v <= MAX_BID)) throw bad('Estimated value: a whole dollar amount'); f.est_value = v; }
    if (b.status !== undefined && (!cur || b.status !== cur.status)) {
      if (!['draft', 'active', 'withdrawn'].includes(b.status)) throw bad('Status: draft, active or withdrawn');
      if (a.status === 'closed') throw bad('The auction has closed');
      if (hasBids && b.status === 'draft') throw bad('There are bids already: withdraw the item instead');
      f.status = b.status;
    }
    if (b.paymentStatus !== undefined || b.paymentNote !== undefined) {
      if (!cur || cur.status !== 'sold') throw bad('Payment applies to sold items');
      if (b.paymentStatus !== undefined) { if (!['unpaid', 'paid', 'waived'].includes(b.paymentStatus)) throw bad('Payment: unpaid, paid or waived'); f.payment_status = b.paymentStatus; }
      if (b.paymentNote !== undefined) f.payment_note = txt(b.paymentNote, 300);
    }
    return f;
  };
  if ((m = /^\/api\/admin\/auctions\/([\w-]+)\/items$/.exec(path)) && method === 'POST') {
    const a = await auctionRow(m[1]); if (a.status === 'closed') throw bad('This auction has closed');
    const b = await h.body(request), f = await itemFields(b, null, a);
    if (!f.item_no) { const c = await db.prepare('SELECT COUNT(*) AS n FROM auction_items WHERE auction_id = ?1').bind(a.id).first(); f.item_no = 'A-' + String(c.n + 1).padStart(2, '0'); }
    if (f.display_order === undefined) { const c = await db.prepare('SELECT COALESCE(MAX(display_order), 0) AS n FROM auction_items WHERE auction_id = ?1').bind(a.id).first(); f.display_order = c.n + 10; }
    const id = crypto.randomUUID(), cols = Object.keys(f);
    await db.prepare(`INSERT INTO auction_items (id, auction_id, ${cols.join(', ')}, created_at, updated_at) VALUES (?1, ?2, ${cols.map((_, i) => '?' + (i + 3)).join(', ')}, ?${cols.length + 3}, ?${cols.length + 3})`)
      .bind(id, a.id, ...cols.map((c) => f[c]), t).run();
    await log('auction_item_add', a.id, f.item_no + ' ' + f.name);
    return J({ itemId: id, itemNo: f.item_no }, 201);
  }
  if ((m = /^\/api\/admin\/auction-items\/([\w-]+)$/.exec(path)) && method === 'PATCH') {
    const cur = await itemRow(m[1]), a = await auctionRow(cur.auction_id), b = await h.body(request), f = await itemFields(b, cur, a), cols = Object.keys(f);
    if (!cols.length) return J({ ok: true });
    await db.prepare(`UPDATE auction_items SET ${cols.map((c, i) => `${c} = ?${i + 2}`).join(', ')}, updated_at = ?${cols.length + 2} WHERE id = ?1`).bind(cur.id, ...cols.map((c) => f[c]), t).run();
    const pay = f.payment_status !== undefined || f.payment_note !== undefined;
    await log(pay ? 'auction_payment' : 'auction_item_edit', cur.auction_id, cur.item_no + ': ' + cols.join(', ') + (f.payment_status ? ' → ' + f.payment_status : f.status ? ' → ' + f.status : ''));
    return J({ ok: true });
  }
  if ((m = /^\/api\/admin\/auction-items\/([\w-]+)$/.exec(path)) && method === 'DELETE') {
    const cur = await itemRow(m[1]);
    if (await db.prepare('SELECT 1 FROM auction_bids WHERE item_id = ?1 LIMIT 1').bind(cur.id).first()) throw bad('This item has bids: withdraw it instead');
    await db.prepare('DELETE FROM auction_items WHERE id = ?1').bind(cur.id).run();
    await log('auction_item_delete', cur.auction_id, cur.item_no + ' ' + cur.name);
    return J({ ok: true });
  }
  // Full bid history of an item (admins only)
  if ((m = /^\/api\/admin\/auction-items\/([\w-]+)\/bids$/.exec(path)) && method === 'GET') {
    const cur = await itemRow(m[1]);
    const rows = (await db.prepare(`SELECT b.*, u.name, u.email, x.bidder_no, e.name AS entered_name FROM auction_bids b JOIN users u ON u.id = b.user_id
      LEFT JOIN auction_bidders x ON x.auction_id = b.auction_id AND x.user_id = b.user_id LEFT JOIN users e ON e.id = b.entered_by
      WHERE b.item_id = ?1 ORDER BY b.created_at DESC`).bind(cur.id).all()).results;
    return J({ bids: rows.map((r) => ({ id: r.id, userId: r.user_id, name: r.name, email: r.email, bidderNo: r.bidder_no, amount: r.amount, at: r.created_at, status: r.status,
      source: r.source, enteredBy: r.entered_name || null, retractReason: r.retract_reason || '', retractedAt: r.retracted_at || null })) });
  }
  // A bid entered by an admin for someone (e.g. they phoned it in): same rules; they're added as a bidder if needed
  if ((m = /^\/api\/admin\/auction-items\/([\w-]+)\/bids$/.exec(path)) && method === 'POST') {
    const cur = await itemRow(m[1]), a = await auctionRow(cur.auction_id), b = await h.body(request);
    const u = await h.loadUser(db, txt(b.userId, 120)); if (!u) throw new h.HttpError(404, 'Person not found');
    if (whyNot(u, audiencesOf(a))) throw bad((u.name || 'This person') + ' can’t bid in this auction: it’s for ' + listText(audiencesOf(a).map((x) => AUD_NAME[x])) + '.');
    const br = await bidderRow(a.id, u.id); if (br && br.status === 'blocked') throw bad((u.name || 'This person') + ' is blocked for this auction');
    const amount = dollars(b.amount), err = bidError(a, cur, u.id, amount, t); if (err) throw bad(err);
    if (!br) await addBidder(a.id, u.id);
    const id = await placeBid(cur, u.id, amount, 'admin', s.uid);
    if (!id) throw new h.HttpError(409, 'Someone else just bid. Please check the item and try again.');
    await log('auction_bid_entered', a.id, `${cur.item_no}: $${amount} for ${u.name || u.email}`);
    return J({ ok: true, bidId: id }, 201);
  }
  if ((m = /^\/api\/admin\/auction-bids\/([\w-]+)\/retract$/.exec(path)) && method === 'POST') {
    const bid = await db.prepare('SELECT * FROM auction_bids WHERE id = ?1').bind(m[1]).first(); if (!bid) throw new h.HttpError(404, 'Bid not found');
    if (bid.status !== 'valid') throw bad('This bid was already retracted');
    const reason = txt((await h.body(request)).reason, 300); if (!reason) throw bad('Please give a reason');
    await db.prepare("UPDATE auction_bids SET status = 'retracted', retracted_by = ?2, retracted_at = ?3, retract_reason = ?4 WHERE id = ?1").bind(bid.id, s.uid, t, reason).run();
    await recalc(bid.item_id);
    const it = await itemRow(bid.item_id);
    await log('auction_bid_retract', bid.auction_id, `${it.item_no}: $${bid.amount} — ${reason}`);
    return J({ ok: true });
  }
  if ((m = /^\/api\/admin\/auctions\/([\w-]+)\/bidders\/([^/]+)$/.exec(path)) && method === 'PATCH') {
    const a = await auctionRow(m[1]), uid = decodeURIComponent(m[2]), b = await h.body(request);
    if (!['active', 'blocked'].includes(b.status)) throw bad('Status: active or blocked');
    const r = await db.prepare('UPDATE auction_bidders SET status = ?3, status_note = ?4 WHERE auction_id = ?1 AND user_id = ?2').bind(a.id, uid, b.status, txt(b.note, 300)).run();
    if (!r.meta || !r.meta.changes) throw new h.HttpError(404, 'Bidder not found');
    await log('auction_bidder_' + b.status, a.id, uid + (b.note ? ' — ' + txt(b.note, 300) : ''));
    return J({ ok: true });
  }
  // Report: every item, winners with contact details, totals and the full bid log (admins only; recorded in Activity)
  if ((m = /^\/api\/admin\/auctions\/([\w-]+)\/report$/.exec(path)) && method === 'GET') {
    const a = await auctionRow(m[1]);
    const items = (await db.prepare(`SELECT i.*, w.name AS who_name, w.email AS who_email, w.phone AS who_phone,
      (SELECT bidder_no FROM auction_bidders x WHERE x.auction_id = i.auction_id AND x.user_id = COALESCE(i.winner_id, i.high_bidder_id)) AS bidder_no
      FROM auction_items i LEFT JOIN users w ON w.id = COALESCE(i.winner_id, i.high_bidder_id) WHERE i.auction_id = ?1 AND i.status != 'draft' ORDER BY i.display_order, i.item_no`).bind(a.id).all()).results;
    const bids = (await db.prepare(`SELECT b.*, i.item_no, u.name, x.bidder_no FROM auction_bids b JOIN auction_items i ON i.id = b.item_id JOIN users u ON u.id = b.user_id
      LEFT JOIN auction_bidders x ON x.auction_id = b.auction_id AND x.user_id = b.user_id WHERE b.auction_id = ?1 ORDER BY b.created_at`).bind(a.id).all()).results;
    const sold = items.filter((i) => i.status === 'sold'), sum = (l, f) => l.reduce((n, i) => n + (f(i) || 0), 0), valid = bids.filter((b) => b.status === 'valid');
    await log('auction_report', a.id, a.title);
    return J({
      auction: auctionOut(a),
      totals: { items: items.filter((i) => i.status !== 'withdrawn').length, sold: sold.length, unsold: items.filter((i) => i.status === 'unsold').length,
        raised: sum(sold, (i) => i.final_price), paid: sum(sold.filter((i) => i.payment_status === 'paid'), (i) => i.final_price),
        outstanding: sum(sold.filter((i) => i.payment_status === 'unpaid'), (i) => i.final_price), estValue: sum(sold, (i) => i.est_value),
        leadingNow: sum(items.filter((i) => i.status === 'active'), (i) => i.high_bid),
        bidders: new Set(valid.map((b) => b.user_id)).size, bids: valid.length },
      items: items.map((i) => ({ itemNo: i.item_no, name: i.name, donor: i.donor, status: i.status, minPrice: i.min_price, estValue: i.est_value,
        price: i.status === 'sold' ? i.final_price : i.high_bid, bidCount: i.bid_count, bidderNo: i.bidder_no || null,
        person: i.who_name || '', email: i.who_email || '', phone: i.who_phone || '',
        paymentStatus: i.status === 'sold' ? i.payment_status : '', paymentNote: i.payment_note })),
      bids: bids.map((b) => ({ at: b.created_at, itemNo: b.item_no, bidderNo: b.bidder_no, name: b.name, amount: b.amount, status: b.status, source: b.source, reason: b.retract_reason || '' }))
    });
  }
  throw new h.HttpError(404, 'Not found');
}

// How many people can bid: not blocked, in one of the chosen groups (same rule as sevaStatus in seva.js)
export async function eligibleCount(db, aud) {
  const INI = "u.category = 'initiate' AND u.initiate_confirmed_at IS NOT NULL AND u.initiate_revoked_at IS NULL", SAT = "u.category = 'friend'";
  const w = { initiate: `(${INI})`, satsangi: `(${SAT})`, seeker: `(NOT (${INI}) AND NOT (${SAT}))` };
  const r = await db.prepare(`SELECT ${aud.map((x) => `SUM(CASE WHEN ${w[x]} THEN 1 ELSE 0 END) AS ${x}`).join(', ')} FROM users u WHERE u.blocked_at IS NULL`).first();
  const by = Object.fromEntries(aud.map((x) => [x, (r && r[x]) || 0]));
  return { total: aud.reduce((n, x) => n + by[x], 0), ...by };
}

// Close every open auction whose end time has passed: items with a valid bid are Sold to the highest bidder, the rest Unsold.
export async function settle(db, t) {
  const due = (await db.prepare("SELECT id, ends_at FROM auctions WHERE status = 'open' AND ends_at <= ?1").bind(t).all().catch(() => ({ results: [] }))).results;
  for (const a of due) {
    await db.batch([
      db.prepare("UPDATE auctions SET status = 'closed', closed_at = ?2, updated_at = ?3 WHERE id = ?1 AND status = 'open'").bind(a.id, a.ends_at, t),
      db.prepare(`UPDATE auction_items SET status = CASE WHEN high_bid IS NOT NULL THEN 'sold' ELSE 'unsold' END, winner_id = high_bidder_id, final_price = high_bid, updated_at = ?2
        WHERE auction_id = ?1 AND status = 'active'`).bind(a.id, t)
    ]);
  }
}
