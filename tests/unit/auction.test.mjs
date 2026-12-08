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
