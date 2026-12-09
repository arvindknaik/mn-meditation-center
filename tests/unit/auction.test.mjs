// [auction] v0.30: the bid rules and the guidelines (api/src/auction.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bidError, nextMin, stateOf, whyNot, guidelines, TERMS_VERSION, audiencesOf, normAudiences } from '../../api/src/auction.js';

const T = Date.UTC(2027, 3, 10, 18, 0);
const A = { status: 'open', starts_at: T - 3600000, ends_at: T + 3600000, bid_increment: 5, notes: '' };
const item = (o) => ({ status: 'active', min_price: 20, high_bid: null, high_bidder_id: null, ...o });

test('[auction] next bid: the starting price first, then the high bid plus the increment', () => {
  assert.equal(nextMin(item(), 5), 20);
  assert.equal(nextMin(item({ high_bid: 20 }), 5), 25);
});
test('[auction] state: draft, opens soon, open, closed (an open auction past its end counts as closed)', () => {
  assert.equal(stateOf({ ...A, status: 'draft' }, T), 'draft');
  assert.equal(stateOf(A, A.starts_at - 1), 'upcoming');
  assert.equal(stateOf(A, T), 'open');
  assert.equal(stateOf(A, A.ends_at), 'closed', 'closes exactly at the end time');
  assert.equal(stateOf({ ...A, status: 'closed' }, T), 'closed');
});
test('[auction] bid rules: whole dollars, the minimum, the highest bidder can’t bid again, only while open', () => {
  assert.equal(bidError(A, item(), 'u1', 20, T), '');
  assert.match(bidError(A, item(), 'u1', 19, T), /at least \$20/);
  assert.match(bidError(A, item(), 'u1', 20.5, T), /whole dollar/);
  assert.match(bidError(A, item(), 'u1', 0, T), /whole dollar/);
  assert.match(bidError(A, item({ high_bid: 20, high_bidder_id: 'u2' }), 'u1', 24, T), /at least \$25/);
  assert.equal(bidError(A, item({ high_bid: 20, high_bidder_id: 'u2' }), 'u1', 25, T), '');
  assert.match(bidError(A, item({ high_bid: 20, high_bidder_id: 'u1' }), 'u1', 100, T), /already have the highest bid/);
  assert.match(bidError(A, item(), 'u1', 20, A.ends_at), /closed/);
  assert.match(bidError(A, item(), 'u1', 20, A.starts_at - 1), /hasn’t started/);
  assert.match(bidError(A, item({ status: 'withdrawn' }), 'u1', 20, T), /isn’t open/);
});
test('[auction] who can bid (default): Satsangis and confirmed Initiates; not New seekers, unconfirmed initiates or blocked accounts', () => {
  assert.equal(whyNot({ category: 'friend' }), '');
  assert.equal(whyNot({ category: 'initiate', initiate_confirmed_at: 1 }), '');
  assert.match(whyNot({ category: 'initiate' }), /initiate status hasn’t been confirmed yet\. Please contact the center admin/, 'v0.31: a clearer message');
  assert.match(whyNot({ category: 'initiate', initiate_confirmed_at: 1, initiate_revoked_at: 2 }), /hasn’t been confirmed/);
  assert.match(whyNot({ category: 'seeker' }), /for Initiates and Satsangis/);
  assert.match(whyNot({ category: 'friend', blocked_at: 1 }), /can’t take part/);
  assert.match(whyNot(null), /sign in/);
});
test('[auction] guidelines: ten plain points with the increment, the closing time and the pick-up notes', () => {
  const g = guidelines({ ...A, notes: 'Pick up on Sunday.' });
  assert.equal(g.length, 10); assert.equal(TERMS_VERSION, 1);
  assert.ok(g.some((x) => x.includes('plus $5')));
  assert.ok(g.some((x) => x.includes('Saturday, April 10') && x.includes('Minneapolis time')));
  assert.ok(g.some((x) => x.includes('promise to pay')) && g.some((x) => x.includes('not on this website')));
  assert.ok(g[6].endsWith('Pick up on Sunday.'));
});
test('[auction] v0.31: who can bid is chosen per auction (Initiates, Satsangis, Seekers)', () => {
  assert.deepEqual(audiencesOf({}), ['initiate', 'satsangi'], 'default');
  assert.deepEqual(audiencesOf({ audiences: 'seeker,initiate' }), ['seeker', 'initiate']);
  assert.equal(normAudiences(['seeker', 'initiate', 'x']), 'initiate,seeker');
  assert.equal(normAudiences([]), null);
  assert.equal(whyNot({ category: 'seeker' }, ['initiate', 'satsangi', 'seeker']), '', 'everyone signed in');
  assert.equal(whyNot({ category: 'initiate' }, ['seeker']), '', 'an unconfirmed initiate counts as a Seeker');
  assert.match(whyNot({ category: 'friend' }, ['initiate']), /for Initiates\./);
  assert.match(whyNot({ category: 'initiate' }, ['initiate']), /hasn’t been confirmed/);
  assert.match(whyNot({ category: 'seeker', blocked_at: 1 }, ['seeker']), /can’t take part/);
});

// [smile] v0.32: the program year and groups (api/src/smile.js)
import { programYear, groupFor, ageAt } from '../../api/src/smile.js';
test('[smile] program year: the calendar year, or the coming one from November 1 (Minneapolis time)', () => {
  assert.equal(programYear(Date.UTC(2026, 11, 8, 18)), 2027);
  assert.equal(programYear(Date.UTC(2026, 10, 1, 12)), 2027);
  assert.equal(programYear(Date.UTC(2026, 9, 31, 12)), 2026);
  assert.equal(programYear(Date.UTC(2027, 1, 1, 12)), 2027);
  assert.equal(programYear(Date.UTC(2027, 0, 1, 3)), 2027, 'Dec 31 evening in Minneapolis: already registering for 2027');
});
test('[smile] groups from the birth month and year; a coordinator can set one', () => {
  const t = Date.UTC(2027, 1, 15, 18);
  assert.equal(ageAt('2020-03', t), 6); assert.equal(groupFor('2020-03', t), 'juniors');
  assert.equal(groupFor('2017-01', t), 'seniors'); assert.equal(groupFor('2013-06', t), 'teens'); assert.equal(groupFor('2010-01', t), 'senior_teens');
  assert.equal(groupFor('2023-01', t), 'under5'); assert.equal(groupFor('2020-03', t, 'seniors'), 'seniors');
});

// [smile] v0.34: The Light Path pacing (api/src/smile.js)
import { pathPace, idealAge, TOP_LEVEL } from '../../api/src/smile.js';
test('[smile] Light Path: about a year a level, older starters in levels 1–8 after 4 months, ready at 75% of the milestones', () => {
  const t = Date.UTC(2027, 9, 20), mo = (n) => t - n * 30.44 * 86400000 - 3600000;
  assert.equal(pathPace({ level: null, t }), null, 'no level yet');
  assert.equal(idealAge(1), 5); assert.equal(idealAge(TOP_LEVEL), 17);
  let p = pathPace({ level: 3, levelSince: mo(11), age: 7, done: 6, total: 8, t });   // Glow at 7: on pace
  assert.equal(p.months, 11); assert.equal(p.pct, 75); assert.equal(p.ready, true); assert.equal(p.canMoveNow, false);
  p = pathPace({ level: 3, levelSince: mo(5), age: 7, done: 8, total: 8, t });
  assert.equal(p.ready, false, 'a year at the level'); assert.equal(p.approaching, true);
  p = pathPace({ level: 2, levelSince: mo(5), age: 10, done: 3, total: 4, t });       // an older starter
  assert.equal(p.older, true); assert.equal(p.minMonths, 4); assert.equal(p.ready, true); assert.equal(p.canMoveNow, true);
  p = pathPace({ level: 9, levelSince: mo(5), age: 16, done: 4, total: 4, t });       // Illuminate: a full year each
  assert.equal(p.minMonths, 10); assert.equal(p.ready, false); assert.equal(p.canMoveNow, false);
  p = pathPace({ level: 4, levelSince: mo(12), age: 8, done: 0, total: 0, t });
  assert.equal(p.pct, null); assert.equal(p.ready, false, 'no milestones written yet: not ready by time alone');
  p = pathPace({ level: 13, levelSince: mo(12), age: 17, done: 1, total: 2, t }); assert.equal(p.top, true); assert.equal(p.ready, false);
});
