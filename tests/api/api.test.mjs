// [srm] [challenges] [events] [admin] [library] events server with a throw-away database of made-up people
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, client } from './_server.mjs';

let srv, c, owner, host, seeker;
before(async () => {
  srv = await startServer(); c = client(srv.base);
  owner = await c.login('owner@example.com', 'Arvind Owner'); host = await c.login('host@example.com', 'Host Test'); seeker = await c.login('priya@example.com', 'Priya Test');
});
after(() => srv && srv.stop());

test('[release] health check answers with a version', async () => {
  const r = await c.call('GET', '/api/health'); assert.equal(r.ok, true); assert.ok(r.version);
});
test('[challenges] starter program is listed in priority order', async () => {
  const r = await c.call('GET', '/api/challenges');
  assert.equal(JSON.stringify(r.challenges.map((x) => x.id)), JSON.stringify(['c21-foundation', 'c21-advance', 'c-attend6', 'e-quote30', 'e-article12', 'e-book', 'e-video4', 'e-quiz5']));
  assert.equal(r.challenges[0].signup, true); assert.equal(r.challenges[1].rampTo, 30);
});
test('[challenges] admins can change a challenge; others are refused', async () => {
  assert.equal((await c.call('PATCH', '/api/admin/challenges/c21-advance', seeker, { rampTo: 35 })).status, 403);
  const r = await c.call('PATCH', '/api/admin/challenges/c21-advance', owner, { rampTo: 35 }); assert.equal(r.status, 200);
  assert.equal((await c.call('GET', '/api/challenges')).challenges.find((x) => x.id === 'c21-advance').rampTo, 35);
});
test('[srm] stages and status for each person', async () => {
  const j = await c.call('GET', '/api/admin/journey', owner);
  const P = Object.fromEntries(j.people.map((p) => [p.email, p]));
  assert.equal(P['dev@example.com'].stage, 'potential'); assert.equal(P['sara@example.com'].stage, 'new');
  assert.equal(P['mark@example.com'].stage, 'seeker'); assert.equal(P['asha@example.com'].stage, 'satsangi'); assert.equal(P['kim@example.com'].stage, 'initiate');
  assert.equal(P['priya@example.com'].status, 'active'); assert.equal(P['omar@example.com'].status, 'drifted'); assert.equal(P['ravi@example.com'].status, 'dropped');
  assert.equal(P['dev@example.com'].status, null);
  assert.ok(P['mark@example.com'].orientationDone, 'Mark: 7 workshops and 2 shared challenges'); assert.equal(P['priya@example.com'].zip, '55421');
  assert.equal(j.statusCounts.dropped, 1);
});
test('[srm] follow-ups list the right people', async () => {
  const f = await c.call('GET', '/api/admin/followups', owner);
  const has = (kind, email) => f.items.some((i) => i.kind === kind && i.email === email);
  // v0.49: Sara said Going but has never been → "trouble getting started?"; Omar came 3 times, weeks ago → a reminder (drifting is gone)
  assert.ok(has('first_visit', 'priya@example.com')); assert.ok(has('getting_started', 'sara@example.com'));
  assert.ok(has('orientation', 'mark@example.com')); assert.ok(has('satsangi', 'lena@example.com'));
  assert.ok(['away1', 'away2', 'away3'].some((k) => has(k, 'omar@example.com')), 'a reminder for Omar');
  assert.equal(f.items.filter((i) => i.email === 'omar@example.com' && /^away/.test(i.kind)).length, 1, 'only the step he is at now');
  const it = f.items.find((i) => i.kind === 'first_visit');
  await c.call('POST', '/api/admin/followups', owner, { userId: it.userId, kind: it.kind, ref: it.ref, status: 'done' });
  assert.ok(!(await c.call('GET', '/api/admin/followups', owner)).items.some((i) => i.kind === 'first_visit' && i.userId === it.userId), 'done follow-ups drop off');
});
test('[admin] hosts cannot see journeys or notes; v0.31: they can see follow-ups', async () => {
  assert.equal((await c.call('GET', '/api/admin/journey', host)).status, 403);
  assert.equal((await c.call('GET', '/api/admin/followups', host)).status, 200);
});
test('[srm] notes, mentor, stage, Passive and Sevadar on a person', async () => {
  const j = await c.call('GET', '/api/admin/journey?q=lena', owner); const uid = j.people[0].userId, U = `/api/admin/users/${encodeURIComponent(uid)}/journey`;
  const kim = (await c.call('GET', '/api/admin/journey?q=kim', owner)).people[0].userId;
  const r = await c.call('PATCH', U, owner, { mentorId: kim, milestone: 'met_master', done: true, stage: 'satsangi', sevadar: true });
  assert.equal(r.journey.stage, 'satsangi'); assert.equal(r.journey.sevadar, true); assert.equal(r.journey.category, 'friend', 'Satsangi sees Community events');
  assert.equal((await c.call('PATCH', U, owner, { passive: true, passiveReason: 'Caring for family' })).journey.status, 'passive');
  assert.ok(!(await c.call('GET', '/api/admin/followups', owner)).items.some((i) => i.userId === uid && /^away/.test(i.kind)));
  assert.equal((await c.call('POST', `/api/admin/users/${encodeURIComponent(uid)}/notes`, owner, { body: 'Interested in the kids program' })).status, 200);
  const p = await c.call('GET', U, owner);
  assert.equal(p.notes.length, 1); assert.equal(p.journey.mentorName, 'Kim Test'); assert.equal(p.journey.passiveReason, 'Caring for family'); assert.ok(p.timeline.length > 2);
});
test('[srm] profile: edited name, ZIP, no messages; challenges shared from Copilot', async () => {
  const r = await c.call('PUT', '/api/me/contact', seeker, { phone: '612-555-0100', smsOk: true, zip: '55421', name: 'Pri' });
  assert.equal(r.contact.zip, '55421'); assert.equal(r.contact.name, 'Pri'); assert.equal(r.contact.providerName, 'Priya Test');
  assert.equal((await c.call('PUT', '/api/me/contact', seeker, { zip: '554' })).status, 400);
  await c.call('POST', '/api/me/challenge-done', seeker, { ref: 'run-1', title: '21-Day Foundation', finishedOn: '2026-11-20' });
  let p = (await c.call('GET', '/api/admin/journey?q=priya', owner)).people[0];
  assert.equal(p.name, 'Pri'); assert.equal(p.providerName, 'Priya Test'); assert.equal(p.challenges, 1);
  const n = await c.call('PUT', '/api/me/contact', seeker, { phone: '612-555-0100', smsOk: true, noMessages: true });
  assert.equal(n.contact.smsOk, false, 'no messages also stops texts'); assert.equal(n.contact.noMessages, true);
  p = (await c.call('GET', '/api/admin/journey?q=priya', owner)).people[0]; assert.equal(p.status, 'declined');
  await c.call('PUT', '/api/me/contact', seeker, { phone: '612-555-0100', smsOk: true, noMessages: false, name: 'Priya Test' });
});
test('[events] new events keep their type, audience and children’s program', async () => {
  const st = Date.now() + 5 * 86400000;
  const r = await c.call('POST', '/api/admin/events', owner, { title: 'Test Festival', format: 'in_person', access: 'satsang', kind: 'festival', children: true, startsAt: st, endsAt: st + 3600000, timezone: 'America/Chicago' });
  assert.ok(r.status === 200 || r.status === 201, JSON.stringify(r));
  const id = (r.events || [r.event])[0].id;
  const e = await c.call('GET', '/api/events/' + id, owner);
  assert.equal(e.event.kind, 'festival'); assert.equal(e.event.children, true); assert.equal(e.event.access, 'satsang');
  assert.equal((await c.call('GET', '/api/events/' + id, seeker)).status, 404, 'Community events are hidden from Seekers');
});

test('[library] only approved items reach Copilot; admins add, approve and remove', async () => {
  assert.equal((await c.call('GET', '/api/admin/library', host)).status, 403, 'hosts cannot manage the library');
  const all = await c.call('GET', '/api/admin/library', owner);
  assert.ok(all.items.some((x) => x.kind === 'book' && x.status === 'draft'), 'starter books arrive as drafts');
  assert.ok(!(await c.call('GET', '/api/library')).items.some((x) => x.id === 'b-empowering-soul'), 'drafts are hidden');
  assert.equal((await c.call('PATCH', '/api/admin/library/b-empowering-soul', owner, { status: 'approved' })).status, 400, 'a book needs its chapters first');
  assert.equal((await c.call('PATCH', '/api/admin/library/b-empowering-soul', owner, { chapters: 12, status: 'approved' })).status, 200);
  const v = await c.call('POST', '/api/admin/library', owner, { kind: 'video', title: 'Test talk', url: 'https://youtu.be/dQw4w9WgXcQ', status: 'approved' });
  assert.equal(v.status, 201);
  const pub = (await c.call('GET', '/api/library')).items;
  assert.ok(pub.some((x) => x.id === 'b-empowering-soul' && x.chapters === 12)); assert.ok(pub.some((x) => x.title === 'Test talk'));
  assert.equal(pub[0].status, undefined);
  await c.call('DELETE', '/api/admin/library/' + v.item.id, owner);
  assert.ok(!(await c.call('GET', '/api/library')).items.some((x) => x.title === 'Test talk'));
});
test('[library] v0.36: 87 approved talks with exact lengths; 23 short ones for Today; a new length in minutes replaces the seconds', async () => {
  const talks = (await c.call('GET', '/api/library')).items.filter((x) => x.id.startsWith('yt-'));
  assert.equal(talks.length, 87); assert.ok(talks.every((x) => x.kind === 'video' && x.audience === 'all' && x.seconds > 0 && x.author === 'Sant Rajinder Singh Ji Maharaj'));
  assert.equal(talks.filter((x) => x.seconds < 180).length, 23, 'talks under 3 minutes');
  const t = talks.find((x) => x.id === 'yt-aGFOCXuSrGQ'); assert.equal(t.seconds, 43); assert.equal(t.minutes, 1);
  let r = await c.call('PATCH', '/api/admin/library/yt-aGFOCXuSrGQ', owner, { minutes: 1, title: t.title });
  assert.equal(r.item.seconds, 43, 'same minutes keep the exact length');
  r = await c.call('PATCH', '/api/admin/library/yt-aGFOCXuSrGQ', owner, { minutes: 5 });
  assert.equal(r.item.seconds, 0, 'a new length from the admin form replaces the seconds');
  r = await c.call('PATCH', '/api/admin/library/yt-aGFOCXuSrGQ', owner, { seconds: 43 });
  assert.equal(r.item.seconds, 43); assert.equal(r.item.minutes, 1);
});
test('[library] v0.37: in quizzes the right answer is not usually the longest (or the shortest) one', async () => {
  const qs = (await c.call('GET', '/api/admin/library', owner)).items.filter((x) => x.kind === 'quiz').flatMap((x) => x.quiz.questions);
  const share = (f) => qs.filter((q) => { const o = q.options.map((x) => x.length), r = o[q.answer], rest = o.filter((_, k) => k !== q.answer); return f(r, rest); }).length / qs.length;
  const longest = share((r, rest) => r > Math.max(...rest)), shortest = share((r, rest) => r < Math.min(...rest));
  assert.ok(qs.length >= 220); assert.ok(longest <= 0.32, 'right answer longest in ' + Math.round(longest * 100) + '%'); assert.ok(shortest <= 0.32, 'right answer shortest in ' + Math.round(shortest * 100) + '%');
});
test('[pictures] v0.37: WebP versions for browsers, JPEG for emails, and converting older pictures', async () => {
  const b64 = (bytes) => Buffer.from(bytes).toString('base64url');
  const fake = (tag, n) => b64(Buffer.concat([Buffer.from(tag), Buffer.alloc(n, 7)]));
  const v = { full: { mime: 'image/webp', data: fake('WFULL', 400) }, medium: { mime: 'image/webp', data: fake('WMED', 300) }, thumb: { mime: 'image/webp', data: fake('WTHUMB', 200) } };
  const up = await c.call('POST', '/api/admin/flyers', owner, { mime: 'image/jpeg', full: fake('JFULL', 300), thumb: fake('JTHUMB', 200), versions: v });
  assert.equal(up.status, 201); assert.equal(up.versions, 3);
  const get = async (q, accept) => { const r = await fetch(srv.base + '/api/flyers/' + up.flyerId + q, { headers: accept ? { Accept: accept } : {} }); return { type: r.headers.get('content-type'), vary: r.headers.get('vary') || '', head: Buffer.from(await r.arrayBuffer()).subarray(0, 6).toString() }; };
  let r = await get('?size=medium', 'image/avif,image/webp,*/*'); assert.equal(r.type, 'image/webp'); assert.equal(r.head.slice(0, 4), 'WMED'); assert.match(r.vary, /Accept/);
  r = await get('?size=thumb', 'image/webp'); assert.equal(r.head, 'WTHUMB');
  r = await get('', 'image/webp'); assert.equal(r.head.slice(0, 5), 'WFULL');
  r = await get('?size=thumb&fmt=jpg', 'image/webp'); assert.equal(r.type, 'image/jpeg'); assert.equal(r.head, 'JTHUMB', 'emails always get the JPEG');
  r = await get('?size=medium', '*/*'); assert.equal(r.head.slice(0, 5), 'JFULL', 'no WebP support: the JPEG');
  const old = (await c.call('POST', '/api/admin/flyers', owner, { mime: 'image/jpeg', full: fake('JOLD', 300), thumb: fake('JOLDT', 200) })).flyerId;
  r = await get('?size=medium', 'image/webp'); // the converted one still answers WebP
  let st = await c.call('GET', '/api/admin/flyers/status', owner); assert.ok(st.pending.includes(old)); assert.ok(!st.pending.includes(up.flyerId));
  assert.equal((await c.call('GET', '/api/admin/flyers/status', seeker)).status, 403);
  assert.equal((await c.call('PUT', '/api/admin/flyers/' + old + '/versions', owner, { versions: { full: v.full } })).status, 400, 'all three versions are needed');
  assert.equal((await c.call('PUT', '/api/admin/flyers/' + old + '/versions', owner, { versions: { ...v, thumb: { mime: 'image/gif', data: fake('G', 200) } } })).status, 400);
  assert.equal((await c.call('PUT', '/api/admin/flyers/' + old + '/versions', owner, { versions: v })).status, 200);
  st = await c.call('GET', '/api/admin/flyers/status', owner); assert.ok(!st.pending.includes(old));
});
test('[checkin] v0.38: people check themselves in without a code, from 1 hour before the start to the end of the day', async () => {
  const H = 3600000, mk = async (title, startIn, format) => (await c.call('POST', '/api/admin/events', owner, { title, format: format || 'in_person', onlineUrl: format === 'hybrid' ? 'https://zoom.example.com/j/1' : undefined, access: 'public', kind: 'satsang', startsAt: Date.now() + startIn, endsAt: Date.now() + startIn + H, timezone: 'America/Chicago' })).event;
  const soon = await mk('Satsang in 30 minutes (test)', 30 * 60000), later = await mk('Satsang in 3 hours (test)', 3 * H), hyb = await mk('Hybrid in 10 minutes (test)', 10 * 60000, 'hybrid');
  const kim = await c.login('kim@example.com', 'Kim');
  await c.call('PUT', '/api/me/contact', kim, { phone: '6125550100', zip: '55421' });
  const r = await c.call('POST', '/api/events/' + soon.id + '/checkin', kim, { method: 'direct' });
  assert.equal(r.ok, true, 'one tap, no code: ' + JSON.stringify(r));
  assert.match((await c.call('POST', '/api/events/' + later.id + '/checkin', kim, { method: 'direct' })).error, /1 hour before/);
  assert.match((await c.call('POST', '/api/events/' + hyb.id + '/checkin', kim, { method: 'code', code: '0000' })).error, /not correct/, 'a wrong door code is still refused');
  assert.equal((await c.call('POST', '/api/events/' + hyb.id + '/checkin', kim, { method: 'direct' })).ok, true);
  const people = (await c.call('GET', '/api/admin/events/' + soon.id + '/attendees', owner)).attendees;
  assert.equal(people.find((x) => x.email === 'kim@example.com').checkinMethod || 'code', 'code', 'recorded as checked in at the center');
  // Public page: hybrid, joining online gets the link; at the center does not
  const on = await c.call('POST', '/api/public/events/' + hyb.id + '/checkin', null, { name: 'Lee', email: 'lee.public@example.com', where: 'online' });
  assert.equal(on.ok, true); assert.ok('onlineUrl' in on);
  const at = await c.call('POST', '/api/public/events/' + hyb.id + '/checkin', null, { name: 'Max', email: 'max.public@example.com', where: 'center' });
  assert.equal(at.ok, true); assert.equal(at.onlineUrl, undefined);
});
test('[challenges] education challenges need something to read or watch', async () => {
  assert.equal((await c.call('POST', '/api/admin/challenges', owner, { title: 'Read', kind: 'education', days: 28, target: 4 })).status, 400);
  const r = await c.call('POST', '/api/admin/challenges', owner, { title: 'Read', kind: 'education', days: 28, target: 4, material: 'article', cadence: 'week', perPeriod: 1, itemPoints: 10 });
  assert.equal(r.status, 201); assert.equal(r.challenge.material, 'article'); assert.equal(r.challenge.perPeriod, 1);
  await c.call('DELETE', '/api/admin/challenges/' + r.challenge.id, owner);
});

test('[library] knowledge: Learn articles moved in, quizzes arrive as drafts, anonymous counts', async () => {
  let pub = (await c.call('GET', '/api/library')).items;
  const art = pub.find((x) => x.id === 'learn-to-meditate');
  assert.ok(art && art.kind === 'article' && art.body.length > 100, 'built-in Learn articles are now in the library, same id');
  assert.ok(!pub.some((x) => x.kind === 'quiz' && x.id !== 'q-center'), 'quizzes start as drafts (the made-up test data approves one)');
  const all = (await c.call('GET', '/api/admin/library', owner)).items, qz = all.filter((x) => x.kind === 'quiz');
  assert.equal(qz.length, 22, '11 from v0.22, 5 from v0.24 and 6 from v0.36 (life at the center)'); assert.deepEqual(qz.filter((x) => x.audience === 'initiate').map((x) => x.id).sort(), ['q-darshan', 'q-donations', 'q-kirpal', 'q-lisle', 'q-sawan'], 'v0.36: financial donations are for initiates only'); assert.ok(qz.every((x) => x.quiz.questions.length >= 10 && x.passMark <= x.quiz.questions.length));
  assert.equal((await c.call('PATCH', '/api/admin/library/q-benefits', owner, { status: 'approved', retryMinutes: 1 })).status, 200);
  pub = (await c.call('GET', '/api/library')).items;
  const q = pub.find((x) => x.id === 'q-benefits'); assert.equal(q.retryMinutes, 1); assert.equal(q.quiz.questions.length, 10); assert.equal(q.quiz.reviewNote, undefined);
  assert.equal((await c.call('PATCH', '/api/admin/library/q-tips', owner, { quiz: { questions: [{ q: 'x', options: ['a'], answer: 0 }] } })).status, 400, 'each question needs 2–4 options');
  await c.call('POST', '/api/library/hit', null, { id: 'q-benefits', action: 'pass' });
  await c.call('POST', '/api/library/hit', null, { id: 'q-benefits', action: 'open' });
  const st = (await c.call('GET', '/api/admin/library', owner)).items.find((x) => x.id === 'q-benefits').stats;
  assert.equal(st.pass, 1); assert.equal(st.open, 1);
});

test('[visitors] v0.23: several featured events, favourites, one note per check-in, visitor log and suggestions', async () => {
  // featured: several at a time, an admin sets and clears them
  const up = (await c.call('GET', '/api/events?from=' + Date.now() + '&to=' + (Date.now() + 30 * 86400000), seeker)).events;
  const a = up[0].id, b = up[up.length - 1].id;
  assert.equal((await c.call('POST', '/api/admin/events/' + a + '/hero', owner)).status, 200);
  assert.equal((await c.call('POST', '/api/admin/events/' + b + '/hero', owner)).status, 200);
  const feat = (await c.call('GET', '/api/events?from=' + (Date.now() - 30 * 86400000) + '&to=' + (Date.now() + 30 * 86400000), seeker)).events.filter((e) => e.hero).map((e) => e.id);
  assert.ok(feat.includes(a) && feat.includes(b) && feat.includes('seed-20'), 'several featured, including a past one: ' + feat);
  assert.equal((await c.call('POST', '/api/admin/events/' + a + '/hero', seeker)).status, 403);
  await c.call('DELETE', '/api/admin/events/' + a + '/hero', owner);

  // favourites: an event and a whole series
  const st = Date.now() + 2 * 86400000, H = 3600000;
  const sr = await c.call('POST', '/api/admin/events', owner, { title: 'Weekly Satsang (test)', format: 'in_person', kind: 'satsang', startsAt: st, endsAt: st + H, timezone: 'America/Chicago',
    repeat: { freq: 'weekly' }, occurrences: [0, 7, 14].map((d) => ({ startsAt: st + d * 86400000, endsAt: st + d * 86400000 + H })) });
  const sid = sr.event.seriesId; assert.ok(sid);
  assert.equal((await c.call('PUT', '/api/me/favorites/event/' + b, seeker)).status, 200);
  assert.equal((await c.call('PUT', '/api/me/favorites/series/' + sid, seeker)).status, 200);
  assert.equal((await c.call('PUT', '/api/me/favorites/event/nope', seeker)).status, 404);
  let f = await c.call('GET', '/api/me/favorites', seeker);
  assert.equal(f.series.length, 1); assert.equal(f.events.filter((e) => e.seriesId === sid).length, 3, 'every date of the series');
  assert.ok(f.events.some((e) => e.id === b && e.fav === 'event'));
  assert.equal((await c.call('GET', '/api/events/' + sr.event.id, seeker)).event.myFav, 'series');
  await c.call('DELETE', '/api/me/favorites/series/' + sid, seeker);
  f = await c.call('GET', '/api/me/favorites', seeker); assert.equal(f.series.length, 0);
  assert.equal((await c.call('GET', '/api/me/favorites')).status, 401);

  // visitor note: only after checking in, until 7 days after the event; one per event (updates replace it)
  assert.equal((await c.call('PUT', '/api/events/seed-27/note', seeker, { body: 'hi' })).status, 403, 'not checked in');
  const mark = await c.login('mark@example.com', 'Mark Test');
  assert.equal((await c.call('PUT', '/api/events/seed-21/note', mark, { body: 'late' })).status, 400, 'more than 7 days after the event');
  let n = await c.call('GET', '/api/events/seed-23/note', seeker); assert.equal(n.canWrite, true); assert.ok(n.note, 'seeded note');
  assert.equal((await c.call('PUT', '/api/events/seed-23/note', seeker, { body: 'Updated: thank you! (test)', shareOk: false })).status, 200);
  assert.equal((await c.call('PUT', '/api/events/seed-23/note', seeker, { body: 'x'.repeat(501) })).status, 400);
  n = await c.call('GET', '/api/events/seed-23/note', seeker); assert.equal(n.note.body, 'Updated: thank you! (test)'); assert.equal(n.note.shareOk, false);
  assert.equal((await c.call('POST', '/api/events/seed-23/messages', seeker, { body: 'old reflections are retired' })).status, 410);

  // visitor log (admins): review; public only when the person allowed sharing
  assert.equal((await c.call('GET', '/api/admin/visitor-log', seeker)).status, 403);
  const log = await c.call('GET', '/api/admin/visitor-log', owner);
  const mine = log.notes.find((x) => x.eventId === 'seed-23'); assert.ok(mine && !mine.reviewedAt);
  assert.equal((await c.call('PATCH', '/api/admin/visitor-log/' + mine.id, owner, { public: true })).status, 400, 'not shareable');
  assert.equal((await c.call('PATCH', '/api/admin/visitor-log/' + mine.id, owner, { reviewed: true })).status, 200);
  await c.call('PUT', '/api/events/seed-23/note', seeker, { body: 'Updated again (test)', shareOk: true });
  const again = (await c.call('GET', '/api/admin/visitor-log?show=new', owner)).notes.find((x) => x.id === mine.id);
  assert.ok(again, 'an edited note needs reviewing again');
  assert.equal((await c.call('PATCH', '/api/admin/visitor-log/' + mine.id, owner, { public: true })).status, 200);
  assert.equal((await c.call('GET', '/api/admin/visitor-log?show=public', owner)).notes.length, 1);
  assert.ok((await c.call('GET', '/api/me', seeker)).noteEvents.includes('seed-23'));

  // suggestions: reviewed mark
  const sg = (await c.call('GET', '/api/admin/feedback', owner)).feedback.find((x) => x.id === 'seed-sug-1');
  assert.ok(sg && !sg.reviewedAt);
  await c.call('PATCH', '/api/admin/feedback/seed-sug-1', owner, { reviewed: true });
  assert.ok((await c.call('GET', '/api/admin/feedback', owner)).feedback.find((x) => x.id === 'seed-sug-1').reviewedAt);
});

test('[visitors] v0.23: Initiate is one way; an admin confirms or revokes it', async () => {
  const lena = await c.login('lena@example.com', 'Lena Test');
  assert.equal((await c.call('PUT', '/api/me/category', lena, { category: 'initiate' })).category, 'initiate');
  assert.equal((await c.call('PUT', '/api/me/category', lena, { category: 'seeker' })).category, 'initiate', 'the phone can’t switch back');
  const me = (await c.call('GET', '/api/me', lena)).user; assert.equal(me.initiateConfirmed, false);
  await c.call('PATCH', '/api/admin/users/' + encodeURIComponent('dev:lena@example.com') + '/journey', owner, { confirmInitiate: true });
  assert.equal((await c.call('GET', '/api/me', lena)).user.initiateConfirmed, true);
  // revoke: back to Seeker, and the phone can't declare it again
  await c.call('PATCH', '/api/admin/users/' + encodeURIComponent('dev:lena@example.com') + '/journey', owner, { stage: 'seeker' });
  const u = (await c.call('GET', '/api/me', lena)).user; assert.equal(u.category, 'seeker'); assert.equal(u.initiateRevoked, true);
  assert.equal((await c.call('PUT', '/api/me/category', lena, { category: 'initiate' })).status, 403);
  // setting Initiate again (admin) clears the revoke
  await c.call('PATCH', '/api/admin/users/' + encodeURIComponent('dev:lena@example.com') + '/journey', owner, { stage: 'initiate' });
  const v = (await c.call('GET', '/api/me', lena)).user; assert.equal(v.category, 'initiate'); assert.equal(v.initiateRevoked, false); assert.equal(v.initiateConfirmed, true);
});

test('[calendar] v0.24: the next and previous event around a window (for "Show more")', async () => {
  const t = Date.now(), D = 86400000;
  const j = await c.call('GET', '/api/events?from=' + (t - D) + '&to=' + (t + 2 * D) + '&edges=1');
  assert.ok('next' in j && 'prev' in j);
  assert.ok(j.prev < t - D, 'previous is before the window');
  if (j.next) assert.ok(j.next > t + 2 * D, 'next is after the window');
  const none = await c.call('GET', '/api/events?from=' + (t - D) + '&to=' + (t + 2 * D));
  assert.ok(!('next' in none), 'only when asked');
});

test('[newsletter] v0.24: comms role, quotes, news with photo consent, weekly drafts in two versions, publish and archive', async () => {
  // Communications role: Library and newsletter yes; people no
  assert.equal((await c.call('POST', '/api/admin/staff', owner, { email: 'comms@example.com', role: 'comms' })).status, 200);
  const comms = await c.login('comms@example.com', 'Comms Test');
  assert.equal((await c.call('GET', '/api/me', comms)).user.isComms, true);
  // v0.27: Comms Admin = member communications and People; not site or spiritual content
  assert.equal((await c.call('GET', '/api/admin/library', comms)).status, 403);
  assert.equal((await c.call('GET', '/api/admin/quotes', comms)).status, 403);
  assert.equal((await c.call('GET', '/api/admin/journey', comms)).status, 403);
  assert.equal((await c.call('GET', '/api/admin/users?q=kim', comms)).status, 200, 'People');
  assert.equal((await c.call('GET', '/api/admin/feedback', comms)).status, 403, 'v0.31: Suggestions is an admin tab');
  assert.equal((await c.call('GET', '/api/admin/people/export', comms)).status, 200, 'People download');
  assert.equal((await c.call('GET', '/api/admin/newsletters', seeker)).status, 403);

  // Quotes: seeded from Copilot, and every quote needs its source
  assert.ok((await c.call('GET', '/api/admin/quotes', owner)).quotes.length >= 20);
  assert.equal((await c.call('POST', '/api/admin/quotes', owner, { text: 'A made-up test quote.' })).status, 400);
  assert.equal((await c.call('POST', '/api/admin/quotes', owner, { text: 'A made-up test quote.', source: 'Test book, p. 1' })).status, 201);
  assert.ok((await c.call('GET', '/api/admin/tips', owner)).tips.length >= 10);

  // News: photos need the consent tick before publishing
  const photo = (await c.call('POST', '/api/admin/flyers', comms, { mime: 'image/png', full: 'A'.repeat(200), thumb: 'A'.repeat(200) })).flyerId;
  const n = (await c.call('POST', '/api/admin/news', owner, { title: 'Made-up family picnic', summary: 'Test story.', photos: [{ id: photo, caption: 'Picnic' }] })).item;
  assert.equal((await c.call('PATCH', '/api/admin/news/' + n.id, owner, { status: 'published' })).status, 400);
  assert.equal((await c.call('PATCH', '/api/admin/news/' + n.id, owner, { status: 'published', photoConsent: true })).status, 200);
  assert.equal((await c.call('GET', '/api/news')).news[0].photos.length, 1);

  // Drafts for next week, both versions
  const list = await c.call('GET', '/api/admin/newsletters', owner);
  const week = list.nextWeek;
  assert.equal((await c.call('POST', '/api/admin/newsletters', owner, { week: '2026-12-02' })).status, 400, 'must be a Monday');
  assert.equal((await c.call('POST', '/api/admin/newsletters', owner, { week })).status, 201);
  const mine = (await c.call('GET', '/api/admin/newsletters', owner)).newsletters.filter((x) => x.week === week);
  assert.deepEqual(mine.map((x) => x.version).sort(), ['all', 'initiate']);
  const all = mine.find((x) => x.version === 'all'), ini = mine.find((x) => x.version === 'initiate');
  const d = (await c.call('GET', '/api/admin/newsletters/' + all.id, owner)).newsletter;
  assert.ok(d.plan.quote && d.plan.tipMain, 'a quote and a featured tip are picked'); assert.equal(d.preview.intros.length, 3);
  assert.ok(d.preview.news.some((x) => x.id === n.id), 'recent news is included');
  assert.equal((await c.call('PATCH', '/api/admin/newsletters/' + all.id, owner, { plan: { ...d.plan, note: { title: 'From the center', body: 'Welcome!' } } })).status, 200);

  // Publish; readers see it; the initiates' edition is only for initiates
  assert.equal((await c.call('GET', '/api/newsletter')).issue, null);
  assert.equal((await c.call('POST', `/api/admin/newsletters/${all.id}/publish`, comms)).status, 200);
  const pub = (await c.call('GET', '/api/newsletter')).issue;
  assert.equal(pub.content.note.body, 'Welcome!'); assert.equal(pub.content.quote.author, 'Sant Rajinder Singh Ji Maharaj'); assert.ok(pub.content.quote.source);
  assert.equal((await c.call('PATCH', '/api/admin/newsletters/' + all.id, owner, { title: 'x' })).status, 400, 'published issues are locked');
  await c.call('POST', `/api/admin/newsletters/${ini.id}/publish`, comms);
  const kim = await c.login('kim@example.com', 'Kim Test');
  assert.equal((await c.call('GET', '/api/newsletter?version=initiate', seeker)).status, 403);
  assert.equal((await c.call('GET', '/api/newsletter/' + ini.id)).status, 403);
  assert.equal((await c.call('GET', '/api/newsletter?version=initiate', kim)).issue.id, ini.id);
  assert.equal((await c.call('GET', '/api/newsletter/archive')).issues.length, 1);
  assert.equal((await c.call('POST', '/api/newsletter/hit', null, { id: all.id })).ok, true);

  // No repeats: the following week picks a different quote
  const w2 = new Date(Date.parse(week + 'T12:00:00Z') + 7 * 86400000).toISOString().slice(0, 10);
  await c.call('POST', '/api/admin/newsletters', owner, { week: w2 });
  const a2 = (await c.call('GET', '/api/admin/newsletters', owner)).newsletters.find((x) => x.week === w2 && x.version === 'all');
  assert.notEqual((await c.call('GET', '/api/admin/newsletters/' + a2.id, owner)).newsletter.plan.quote, d.plan.quote);
});

test('[newsletter] v0.24b: Copilot section, banner, tip of the day, testimonials, the news archive in the database', async () => {
  const comms = await c.login('comms@example.com', 'Comms Test');
  // Tip of the day: one sosmn.org tip
  const td = (await c.call('GET', '/api/tips/today')).tip; assert.ok(td && td.title); 
  assert.equal((await c.call('GET', '/api/admin/tips', owner)).tips.find((t) => t.id === td.id).app, 'site');
  // Testimonials: only public notes the person allowed to share
  assert.ok(Array.isArray((await c.call('GET', '/api/testimonials')).testimonials));
  // News archive: 31 old-site articles, needing review; editing keeps the address
  const all = (await c.call('GET', '/api/admin/news', owner)).news;
  const old = all.filter((x) => x.legacy); assert.equal(old.length, 31); assert.ok(old.every((x) => x.review === 'needs_review'));
  const ten = old.find((x) => x.slug === 'ten-year-anniversary-2025'); assert.equal(ten.link, '/news/ten-year-anniversary-2025/'); assert.equal(ten.format, 'html');
  assert.equal((await c.call('PATCH', '/api/admin/news/' + ten.id, owner, { slug: 'new-address' })).status, 400, 'old addresses stay');
  assert.equal((await c.call('PATCH', '/api/admin/news/' + ten.id, owner, { summary: 'Fixed summary.', review: 'reviewed' })).status, 200);
  const item = (await c.call('GET', '/api/news/item?s=ten-year-anniversary-2025')).item; assert.equal(item.summary, 'Fixed summary.'); assert.ok(item.related.length);
  // A historic story added now, with its original date
  const hist = (await c.call('POST', '/api/admin/news', owner, { title: 'Made-up first satsang', storyDate: '2005-03-12', category: 'Center News', summary: 'Test.', status: 'published' })).item;
  assert.equal(hist.slug, 'made-up-first-satsang-2005'); assert.equal(hist.link, '/news/story/?s=made-up-first-satsang-2005');
  const list = (await c.call('GET', '/api/news')).news; assert.equal(list[list.length - 1].id, hist.id, 'oldest date last'); assert.equal(list[0].body, undefined, 'the list has no story text');
  assert.equal((await c.call('PATCH', '/api/admin/news/' + hist.id, owner, { status: 'draft' })).status, 200);
  assert.equal((await c.call('GET', '/api/news/item?s=made-up-first-satsang-2005')).status, 404);
  // Newsletter: Copilot section on by default, can be left out; banner setting
  const w = (await c.call('GET', '/api/admin/newsletters', owner)).nextWeek;
  const w3 = new Date(Date.parse(w + 'T12:00:00Z') + 21 * 86400000).toISOString().slice(0, 10);
  await c.call('POST', '/api/admin/newsletters', owner, { week: w3 });
  const n3 = (await c.call('GET', '/api/admin/newsletters', owner)).newsletters.find((x) => x.week === w3 && x.version === 'all');
  let d = (await c.call('GET', '/api/admin/newsletters/' + n3.id, owner)).newsletter;
  assert.equal(d.plan.copilot, true); assert.ok(d.preview.copilot); assert.equal(d.preview.banner.image, '/img/nl/banner.jpg');
  assert.ok(!d.preview.tips.main || d.preview.tips.main.app === 'site');
  // Any upcoming event can be added: options run 12 weeks ahead; the default ticks are the 14 days from Monday
  const tw = (await c.call('GET', '/api/admin/newsletters', owner)).thisWeek;
  await c.call('POST', '/api/admin/newsletters', owner, { week: tw });
  const nt = (await c.call('GET', '/api/admin/newsletters', owner)).newsletters.find((x) => x.week === tw && x.version === 'all');
  const dt = (await c.call('GET', '/api/admin/newsletters/' + nt.id, owner)).newsletter;
  const later = dt.options.events.find((e) => !e.auto); assert.ok(later, 'events after the first two weeks can be picked');
  assert.ok(dt.options.events.filter((e) => e.auto).every((e) => dt.preview.events.some((x) => x.id === e.id)));
  await c.call('PATCH', '/api/admin/newsletters/' + nt.id, owner, { plan: { ...dt.plan, events: [later.id] } });
  assert.deepEqual((await c.call('GET', '/api/admin/newsletters/' + nt.id, owner)).newsletter.preview.events.map((e) => e.id), [later.id]);
  await c.call('PATCH', '/api/admin/newsletters/' + n3.id, owner, { plan: { ...d.plan, copilot: false } });
  d = (await c.call('GET', '/api/admin/newsletters/' + n3.id, owner)).newsletter; assert.equal(d.preview.copilot, null);
  assert.equal((await c.call('PUT', '/api/admin/newsletter-banner', comms, { image: 'javascript:alert(1)' })).status, 400);
});

test('[people] v0.25: admins can download everyone as CSV; others can’t', async () => {
  const comms = await c.login('comms@example.com', 'Comms Test');
  assert.equal((await c.call('GET', '/api/admin/people/export', comms)).status, 200, 'v0.27: Comms Admins have all People features');
  assert.equal((await c.call('GET', '/api/admin/people/export', seeker)).status, 403);
  await c.call('PUT', '/api/me/contact', seeker, { name: '=HYPERLINK("x")', zip: '55421' }).catch(() => {});
  const r = await c.call('GET', '/api/admin/people/export', owner);
  assert.match(r.filename, /^sosmn-people-\d{4}-\d{2}-\d{2}\.csv$/);
  const lines = r.csv.replace(/^\ufeff/, '').trim().split('\r\n');
  assert.equal(lines[0], '"Name","Email","Zip code","Phone number","Join date","Last login date","Reward points","OK to send messages","Status","Culture"');
  assert.equal(lines.length, r.rows + 1);
  assert.ok(lines.slice(1).every((l) => /^"[^"]*(""[^"]*)*",/.test(l)), 'every value quoted');
  assert.ok(!lines.some((l) => /^"=/.test(l)), 'no value starts a formula');
  const act = await c.call('GET', '/api/admin/log', owner);
  assert.ok(JSON.stringify(act).includes('people_export'), 'the download is recorded');
});


test('[people] v0.27: add people by email before they sign in; status, culture and seva carry over; merge two people; accept a seva role', async () => {
  const lena = await c.login('lena@example.com', 'Lena Test'), comms = await c.login('comms@example.com', 'Comms Test');
  // Comms Admins add people (one or a list); seekers can't
  assert.equal((await c.call('POST', '/api/admin/people', seeker, { people: [{ email: 'x@example.com' }] })).status, 403);
  const add = await c.call('POST', '/api/admin/people', comms, { people: [
    { name: 'Gita New', email: 'Gita.New@Example.com', status: 'initiate', culture: 'indian' },
    { name: 'Raul New', email: 'raul.new@example.com', status: 'satsangi', culture: 'spanish' },
    { name: 'Owner again', email: 'owner@example.com', status: 'satsangi' },
    { name: 'Bad', email: 'not-an-email' }] });
  assert.equal(add.added, 2); assert.equal(add.found, 1); assert.equal(add.errors, 1);
  assert.match(add.results.find((x) => x.email === 'owner@example.com').note, /kept Initiate/, 'status only goes up here');
  const gita = add.results.find((x) => x.email === 'gita.new@example.com');
  assert.equal(gita.userId, 'manual:gita.new@example.com'); assert.equal(gita.signedIn, false);
  const never = (await c.call('GET', '/api/admin/users?never=1&q=', comms)).users;
  assert.ok(never.some((x) => x.email === 'gita.new@example.com' && x.provider === 'manual' && x.culture === 'indian' && x.category === 'initiate' && x.initiateConfirmedAt));
  // The Seva Coordinator puts her on a team (an initiate-only one), with a start date in the past
  await c.call('PATCH', '/api/seva/teams/first-aid', lena, { initiateOnly: true });
  assert.equal((await c.call('POST', '/api/seva/teams/first-aid/members', lena, { userId: gita.userId, roleName: 'Responder', startDate: '2024-03-01' })).status, 201);
  let row = (await c.call('GET', '/api/seva/teams/first-aid', lena)).members.find((x) => x.userId === gita.userId);
  assert.equal(row.signedIn, false); assert.equal(row.startDate, '2024-03-01'); assert.equal(row.acceptedAt, null);
  // The Seva Coordinator can also add someone by email from the Seva tab
  const sp = await c.call('POST', '/api/seva/people', lena, { name: 'Tom New', email: 'tom.new@example.com' });
  assert.equal(sp.status, 201); assert.equal(sp.person.signedIn, false);
  assert.equal((await c.call('POST', '/api/seva/people', seeker, { name: 'x', email: 'y@example.com' })).status, 403);
  // She signs in with that email: status, culture and her team are there
  const g = await c.login('gita.new@example.com', 'Gita N');
  assert.equal((await c.call('GET', '/api/admin/users?never=1&q=gita', comms)).users.length, 0, 'no longer "never signed in"');
  const me = await c.call('GET', '/api/me', g);
  assert.equal(me.user.category, 'initiate'); assert.equal(me.user.initiateConfirmed, true); assert.equal(me.contact.culture, undefined, 'v0.31: culture is not shown to the person');
  const sm = await c.call('GET', '/api/seva/me', g), ft = sm.teams.find((x) => x.id === 'first-aid');
  assert.ok(ft, 'her team is there'); assert.equal(ft.acceptedAt, null); assert.equal(ft.startDate, '2024-03-01'); assert.ok(ft.trainings.length, 'what to read before accepting');
  // She accepts the role
  assert.equal((await c.call('POST', '/api/seva/teams/first-aid/accept', g)).ok, true);
  assert.ok((await c.call('GET', '/api/seva/me', g)).teams.find((x) => x.id === 'first-aid').acceptedAt);
  assert.equal((await c.call('POST', '/api/seva/teams/langar/accept', g)).status, 404, 'only your own teams');
  // v0.31: culture is set by the center team only; the person can't change it (it's ignored)
  await c.call('PUT', '/api/me/contact', g, { name: 'Gita New', culture: 'english' });
  const gid = me.user.id || 'dev:gita.new@example.com';
  assert.equal((await c.call('GET', '/api/admin/users/' + encodeURIComponent(gid), comms)).person.culture, 'indian', 'unchanged by the person');
  assert.equal((await c.call('PATCH', '/api/admin/users/' + encodeURIComponent(gid) + '/journey', comms, { culture: 'indian' })).journey ? true : false, true);
  assert.equal((await c.call('GET', '/api/admin/users/' + encodeURIComponent(gid), comms)).person.culture, 'indian');
  // Raul signs in with a different email: merge the one added by an admin into the one who signed in
  const r2 = await c.login('raul.personal@example.com', 'Raul P');
  const rid = 'dev:raul.personal@example.com';
  assert.equal((await c.call('POST', '/api/admin/people/merge', comms, { from: rid, into: 'manual:raul.new@example.com' })).status, 403, 'only a Super Admin can merge away someone who signed in (v0.48)');
  assert.equal((await c.call('POST', '/api/admin/people/merge', comms, { from: 'manual:raul.new@example.com', into: rid })).ok, true);
  const rm = await c.call('GET', '/api/me', r2);
  assert.equal(rm.user.category, 'friend', 'Satsangi carried over'); assert.equal((await c.call('GET', '/api/admin/users/' + encodeURIComponent(rid), comms)).person.culture, 'spanish', 'culture carried over (admins see it)');
  assert.equal((await c.call('GET', '/api/admin/users/' + encodeURIComponent('manual:raul.new@example.com'), comms)).status, 404);
  const log = JSON.stringify(await c.call('GET', '/api/admin/log', owner));
  assert.ok(log.includes('people_add') && log.includes('people_merge'), 'recorded in Activity');
});

test('[people] v0.29: the People list sorts (newest first by default) and comes in pages; newsletter center text updated', async () => {
  const all = await c.call('GET', '/api/admin/users?q=&sort=new&page=1&per=10', owner);
  assert.ok(all.total >= 10, 'a total for the pages'); assert.equal(all.users.length, 10); assert.equal(all.page, 1); assert.equal(all.per, 10);
  for (let k = 1; k < all.users.length; k++) assert.ok(all.users[k - 1].createdAt >= all.users[k].createdAt, 'newest first');
  const p2 = await c.call('GET', '/api/admin/users?q=&sort=new&page=2&per=10', owner);
  assert.ok(!p2.users.some((x) => all.users.some((y) => y.userId === x.userId)), 'page 2 has different people');
  const old = await c.call('GET', '/api/admin/users?q=&sort=old&page=1&per=10', owner);
  assert.ok(old.users[0].createdAt <= old.users[old.users.length - 1].createdAt, 'oldest first');
  const byName = await c.call('GET', '/api/admin/users?q=&sort=name&page=1&per=10', owner);
  const names = byName.users.map((x) => (x.name || '').toLowerCase()); assert.deepEqual(names, [...names].sort());
  assert.equal((await c.call('GET', '/api/admin/users?q=kim', owner)).total, undefined, 'people pickers elsewhere are unchanged');
  // v0.29: filter by stage; every row carries its stage
  const everyone = await c.call('GET', '/api/admin/users?q=&sort=name&page=1&per=200', owner);
  assert.ok(everyone.users.every((x) => ['potential', 'new', 'seeker', 'satsangi', 'initiate'].includes(x.stage)), 'each row has a stage');
  const counts = (await c.call('GET', '/api/admin/journey', owner)).counts;
  let sum = 0;
  for (const st of ['potential', 'new', 'seeker', 'satsangi', 'initiate']) {
    const f = await c.call('GET', '/api/admin/users?q=&sort=name&page=1&per=200&stage=' + st, owner);
    assert.ok(f.users.every((x) => x.stage === st), 'only ' + st); sum += f.total;
    assert.equal(f.total, counts[st], st + ': same number as the Journey tab');
  }
  assert.equal(sum, everyone.total, 'the stages add up to everyone');
  // v0.30: filter by culture ("none" = not set); works with the stage filter
  let csum = 0;
  for (const cu of ['english', 'indian', 'spanish', 'other', 'none']) {
    const f = await c.call('GET', '/api/admin/users?q=&sort=name&page=1&per=200&culture=' + cu, owner);
    assert.ok(f.users.every((x) => (x.culture || 'none') === cu), 'only ' + cu); csum += f.total;
  }
  assert.equal(csum, everyone.total, 'the cultures add up to everyone');
  const both = await c.call('GET', '/api/admin/users?q=&sort=name&page=1&per=200&culture=indian&stage=initiate', owner);
  assert.ok(both.users.every((x) => x.culture === 'indian' && x.stage === 'initiate'));
  assert.equal((await c.call('GET', '/api/admin/users?q=&sort=name&page=1&per=200&culture=x%27%20OR%201%3D1', owner)).total, everyone.total, 'an unknown culture is ignored');
  const intro = (await c.call('GET', '/api/admin/newsletter-intros', owner)).intros.find((x) => x.key === 'center');
  assert.match(intro.body, /Columbia Heights[\s\S]*Central Avenue/);
});

test('[session] v0.29: the center team stays signed in while active (4 hours without use, 7 days at most); others get 30 days', async () => {
  const start = (email) => c.call('POST', '/api/session', null, { provider: 'dev', email, name: email.split('@')[0] });
  const H = 3600000, D = 86400000, t = Date.now();
  for (const email of ['owner@example.com', 'host@example.com', 'comms@example.com', 'lena@example.com']) {
    const j = await start(email);
    assert.equal(j.renew, true, email + ' is on the center team');
    assert.ok(j.exp > t + 3.9 * H && j.exp < t + 4.1 * H, email + ': 4 hours'); assert.ok(j.maxAt > t + 6.9 * D && j.maxAt < t + 7.1 * D);
    const r = await c.call('POST', '/api/session/renew', j.token);
    assert.equal(r.renew, true); assert.ok(r.token && r.exp >= j.exp); assert.equal(r.maxAt, j.maxAt, 'the 7 days count from signing in');
    assert.equal((await c.call('GET', '/api/me', r.token)).user.email, email, 'the renewed session works');
  }
  const seeker = await start('mark@example.com');
  assert.equal(seeker.renew, undefined); assert.ok(seeker.exp > t + 29 * D, 'everyone else: 30 days');
  assert.equal((await c.call('POST', '/api/session/renew', seeker.token)).renew, false);
  assert.equal((await c.call('POST', '/api/session/renew', null)).status, 401);
});

test('[checkin] v0.28: walk-ins checked in by the center team with an email, without an RSVP; admins any time after, v0.38: Host Admins up to 7 days', async () => {
  const host = await c.login('host@example.com', 'Host Test'), D = 86400000, H = 3600000;
  const mk = async (title, ago) => (await c.call('POST', '/api/admin/events', owner, { title, format: 'in_person', access: 'public', kind: 'satsang', startsAt: Date.now() - ago, endsAt: Date.now() - ago + H, timezone: 'America/Chicago' })).event;
  const old = await mk('Satsang 9 days ago (test)', 9 * D), recent = await mk('Satsang 6 days ago (test)', 6 * D);
  assert.ok(old && recent, 'past events can be entered');
  // A walk-in with no RSVP, by email: added as "Never signed in", checked in, no RSVP made up
  assert.equal((await c.call('POST', '/api/admin/events/' + old.id + '/checkin', owner, { email: 'walkin.one@example.com', name: 'Walk In' })).ok, true, 'admins: any time after');
  const a = (await c.call('GET', '/api/admin/events/' + old.id + '/attendees', owner)).attendees.find((x) => x.email === 'walkin.one@example.com');
  assert.ok(a.checkedInAt); assert.equal(a.provider, 'manual');
  assert.match((await c.call('POST', '/api/admin/events/' + old.id + '/checkin', host, { email: 'walkin.two@example.com', name: 'Walk Two' })).error, /7 days/, 'Host Admins: up to 7 days after');
  assert.equal((await c.call('POST', '/api/admin/events/' + recent.id + '/checkin', host, { email: 'walkin.two@example.com', name: 'Walk Two' })).ok, true);
  // Someone already known, found by search, with no RSVP
  assert.equal((await c.call('POST', '/api/admin/events/' + recent.id + '/checkin?user=' + encodeURIComponent('dev:kim@example.com'), owner, {})).ok, true);
  // v0.32: the person sees "✓ Checked in" for a check-in made by an admin (Copilot's recent events and sosmn.org use this list)
  const kimT = await c.login('kim@example.com', 'Kim Test');
  const kl = await c.call('GET', `/api/events?from=${recent.startsAt - 86400000}&to=${Date.now() + 86400000}`, kimT);
  assert.ok(kl.events.find((e) => e.id === recent.id).myCheckin, 'admin check-in shows for the person');
});

test('[public] v0.28: public event pages — public programs only, RSVP and check-in with an email, nothing shown back', async () => {
  const H = 3600000, st = Date.now() + 30 * 60000;
  const pub = (await c.call('POST', '/api/admin/events', owner, { title: 'Public Intro (test)', format: 'in_person', access: 'public', kind: 'intro', startsAt: st, endsAt: st + H, timezone: 'America/Chicago' })).event;
  const priv = (await c.call('POST', '/api/admin/events', owner, { title: 'Initiates Only (test)', format: 'in_person', access: 'initiates', kind: 'satsang', startsAt: st, endsAt: st + H, timezone: 'America/Chicago' })).event;
  const list = (await c.call('GET', '/api/public/events')).events;
  assert.ok(list.some((x) => x.id === pub.id)); assert.ok(!list.some((x) => x.id === priv.id), 'public programs only');
  const one = list.find((x) => x.id === pub.id);
  assert.equal(one.going, undefined); assert.equal(one.checkinCode, undefined, 'no counts, no code');
  assert.equal((await c.call('GET', '/api/public/events/' + priv.id)).status, 404);
  const ev = await c.call('GET', '/api/public/events/' + pub.id);
  assert.equal(ev.event.title, 'Public Intro (test)'); assert.equal(ev.checkin.needsCode, false, 'v0.38: no code needed');
  // RSVP with an email: a new person is added as "Never signed in"
  const r1 = await c.call('POST', '/api/public/events/' + pub.id + '/rsvp', null, { privacyAgree: true, name: 'Pat Public', email: 'Pat.Public@example.com', phone: '612-555-0199', zip: '55421', status: 'going', guests: 2 });
  assert.equal(r1.ok, true); assert.equal(r1.guests, 2);
  const pat = await c.call('GET', '/api/admin/users/' + encodeURIComponent('manual:pat.public@example.com'), owner);
  assert.equal(pat.person.provider, 'manual'); assert.ok(pat.person.phone, 'phone kept');
  let people = (await c.call('GET', '/api/admin/events/' + pub.id + '/attendees', owner)).attendees;
  const pp = people.find((x) => x.email === 'pat.public@example.com'); assert.equal(pp.rsvp, 'going'); assert.equal(pp.rsvpSource, 'public');
  // Changing the answer: same email again
  assert.equal((await c.call('POST', '/api/public/events/' + pub.id + '/rsvp', null, { privacyAgree: true, name: 'Pat', email: 'pat.public@example.com', status: 'no' })).status, 'no');
  // An existing member's email: RSVP is added, but their details aren't changed
  const before = (await c.call('GET', '/api/admin/users/' + encodeURIComponent('dev:kim@example.com'), owner)).person;
  await c.call('POST', '/api/public/events/' + pub.id + '/rsvp', null, { privacyAgree: true, name: 'Someone Else', email: 'kim@example.com', phone: '999-999-9999', status: 'maybe', noMessages: true });
  const after = (await c.call('GET', '/api/admin/users/' + encodeURIComponent('dev:kim@example.com'), owner)).person;
  assert.equal(after.name, before.name); assert.equal(after.phone, before.phone); assert.equal(after.category, before.category);
  // Bad input, robots, ended / members-only events
  assert.match((await c.call('POST', '/api/public/events/' + pub.id + '/rsvp', null, { name: 'Pat', email: 'pat.public@example.com', status: 'going' })).error, /privacy notice/, 'v0.31: must tick the privacy notice');
  assert.equal((await c.call('POST', '/api/public/events/' + pub.id + '/rsvp', null, { name: 'x', email: 'nope', status: 'going' })).status, 400);
  assert.equal((await c.call('POST', '/api/public/events/' + pub.id + '/rsvp', null, { name: '', email: 'a@example.com', status: 'going' })).status, 400);
  assert.equal((await c.call('POST', '/api/public/events/' + pub.id + '/rsvp', null, { name: 'Bot', email: 'bot@example.com', status: 'going', website: 'http://spam' })).ok, true);
  assert.equal((await c.call('GET', '/api/admin/users/' + encodeURIComponent('manual:bot@example.com'), owner)).status, 404, 'the hidden field catches robots');
  assert.equal((await c.call('POST', '/api/public/events/' + priv.id + '/rsvp', null, { name: 'x', email: 'x@example.com', status: 'going' })).status, 404);
  // Check-in: v0.38: no code needed, just name and email, within the window
  const ck = await c.call('POST', '/api/public/events/' + pub.id + '/checkin', null, { name: 'Pat', email: 'pat.public@example.com', where: 'center' });
  assert.equal(ck.ok, true);
  people = (await c.call('GET', '/api/admin/events/' + pub.id + '/attendees', owner)).attendees;
  const pc = people.find((x) => x.email === 'pat.public@example.com'); assert.ok(pc.checkedInAt); assert.equal(pc.checkinSource, 'public'); assert.equal(pc.rsvp, 'going');
  // Later she signs in with that email: it's all hers
  const p2 = await c.login('pat.public@example.com', 'Pat P');
  assert.equal((await c.call('GET', '/api/events/' + pub.id, p2)).event.myCheckin ? true : false, true);
});

test('[seva] v0.27: set-up by the Seva Coordinator; status rules (seeker = helper only, initiate-only teams); coordinators; roles; trainings; task templates', async () => {
  const kim = await c.login('kim@example.com', 'Kim Test'), lena = await c.login('lena@example.com', 'Lena Test'), asha = await c.login('asha@example.com', 'Asha Test');
  const priya = await c.login('priya@example.com', 'Priya Test');
  const id = (e) => encodeURIComponent('dev:' + e);
  assert.equal((await c.call('GET', '/api/seva/me')).status, 401, 'sign-in needed');
  // Seva Coordinators are appointed by admins
  assert.equal((await c.call('POST', '/api/seva/coordinators', lena, { email: 'x@example.com' })).status, 403);
  assert.equal((await c.call('GET', '/api/seva/me', lena)).isCoordinator, true);
  // v0.51: the Seva Coordinator sets the documents folder in admin; its link only reaches people on the team
  const root = 'https://docs.example.com/seva', sub = 'https://docs.example.com/seva/langar';
  assert.equal((await c.call('GET', '/api/seva/settings', lena)).rootFolder, '', 'no link in the source');
  assert.equal((await c.call('PUT', '/api/seva/settings', kim, { rootFolder: root })).status, 403);
  assert.match((await c.call('PUT', '/api/seva/settings', lena, { rootFolder: 'http://x' })).error, /https/);
  assert.equal((await c.call('PUT', '/api/seva/settings', lena, { rootFolder: root })).rootFolder, root);
  assert.equal((await c.call('PATCH', '/api/seva/teams/langar', lena, { folderUrl: sub })).ok, true);
  for (const p of ['/api/seva/teams', '/api/seva/teams/langar', '/api/seva/me']) assert.ok(!JSON.stringify(await c.call('GET', p, priya)).includes('docs.example.com'), 'no folder link for others: ' + p);
  assert.ok(!JSON.stringify(await c.call('GET', '/api/seva/teams', kim)).includes('docs.example.com'));
  const kt = await c.call('GET', '/api/seva/teams/langar', kim); assert.equal(kt.rootFolder, root); assert.equal(kt.team.folderUrl, sub);
  assert.equal((await c.call('GET', '/api/seva/teams', lena)).teams.find((x) => x.id === 'langar').folderUrl, sub);
  // The center settings anyone can read (no sign-in) never include it, or any other private setting
  const pub = await c.call('GET', '/api/centers/mpls/settings'); assert.equal(pub.status, 200);
  assert.deepEqual(Object.keys(pub.settings).filter((k) => !['featuredVideos', 'featuredVideo', 'heroArticle'].includes(k)), []);
  // Team set-up is for the Seva Coordinator only (a team coordinator can't change it)
  assert.equal((await c.call('PATCH', '/api/seva/teams/langar', kim, { description: 'x' })).status, 403);
  assert.equal((await c.call('PATCH', '/api/seva/teams/langar', lena, { trainings: [{ name: 'Food safety' }], openStatus: 'open' })).ok, true);
  assert.deepEqual((await c.call('GET', '/api/seva/teams/langar', lena)).team.trainings, [{ id: 'food-safety', name: 'Food safety', renewMonths: 12 }]);
  // Status rules: a New seeker can be a Helper, not a member; a Satsangi can be a member
  const r1 = await c.call('POST', '/api/seva/teams/langar/members', lena, { userId: 'dev:priya@example.com' }); assert.equal(r1.status, 400); assert.match(r1.error, /New seeker/);
  assert.equal((await c.call('POST', '/api/seva/teams/langar/helpers', lena, { userId: 'dev:priya@example.com' })).status, 201);
  assert.equal((await c.call('POST', '/api/seva/teams/langar/members', lena, { userId: 'dev:asha@example.com', roleName: 'Server' })).status, 201);
  assert.equal((await c.call('POST', '/api/seva/teams/langar/members', kim, { userId: 'dev:omar@example.com' })).status, 403, 'team coordinators don’t add people');
  // Team coordinators tick requirements and trainings; nothing else
  assert.equal((await c.call('PATCH', '/api/seva/teams/langar/members/' + id('asha@example.com'), kim, { ready: { 'tr:food-safety': true } })).ok, true);
  assert.equal((await c.call('PATCH', '/api/seva/teams/langar/members/' + id('asha@example.com'), kim, { roleName: 'Cook' })).status, 403);
  assert.equal((await c.call('DELETE', '/api/seva/teams/langar/members/' + id('asha@example.com'), kim, { note: 'x' })).status, 403);
  assert.ok((await c.call('GET', '/api/seva/teams/langar', kim)).members.find((x) => x.userId === 'dev:asha@example.com').ready['tr:food-safety']);
  // Initiate-only teams: hidden from non-initiates; only confirmed initiates can join (an exception needs a reason)
  await c.call('PATCH', '/api/seva/teams/security', lena, { initiateOnly: true });
  assert.ok(!(await c.call('GET', '/api/seva/teams', asha)).teams.some((t) => t.id === 'security'));
  assert.ok((await c.call('GET', '/api/seva/teams', kim)).teams.some((t) => t.id === 'security'));
  assert.equal((await c.call('GET', '/api/seva/teams/security', asha)).status, 404);
  assert.match((await c.call('POST', '/api/seva/teams/security/members', lena, { userId: 'dev:asha@example.com' })).error, /initiates only/);
  assert.equal((await c.call('POST', '/api/seva/teams/security/members', lena, { userId: 'dev:asha@example.com', override: 'Helping train new initiates' })).status, 201);
  // Job roles with a minimum status
  const role = await c.call('POST', '/api/seva/teams/operations/roles', lena, { name: 'Satsang host', minStatus: 'initiate', needed: 2, openSignup: true });
  assert.equal(role.status, 201);
  assert.match((await c.call('POST', '/api/seva/teams/operations/members', lena, { userId: 'dev:asha@example.com', roleName: 'Satsang host' })).error, /for initiates/);
  assert.equal((await c.call('GET', '/api/seva/teams/operations', lena)).roles[0].name, 'Satsang host');
  // Coordinators: several per team; change one (the old one stays as a member); remove one with a note
  assert.equal((await c.call('POST', '/api/seva/teams/operations/coordinators', lena, { userId: 'dev:asha@example.com' })).status, 201);
  assert.equal((await c.call('POST', '/api/seva/teams/operations/coordinators', lena, { userId: 'dev:owner@example.com' })).status, 201);
  let ops = await c.call('GET', '/api/seva/teams/operations', lena); assert.equal(ops.members.filter((x) => x.role === 'tc').length, 2);
  assert.equal((await c.call('POST', '/api/seva/teams/operations/coordinators', lena, { userId: 'dev:kim@example.com', replace: 'dev:asha@example.com', oldTo: 'member' })).status, 201);
  ops = await c.call('GET', '/api/seva/teams/operations', lena);
  assert.equal(ops.members.find((x) => x.userId === 'dev:asha@example.com').role, 'tm'); assert.equal(ops.members.find((x) => x.userId === 'dev:kim@example.com').role, 'tc');
  assert.equal((await c.call('DELETE', '/api/seva/teams/operations/members/' + id('owner@example.com'), lena, { note: 'Too busy this year' })).ok, true);
  // Task templates: every event of a series, repeating, one-time
  const series = (await c.call('GET', '/api/seva/series', lena)).series; assert.ok(series.length, 'seed has series');
  assert.equal((await c.call('POST', '/api/seva/teams/langar/templates', lena, { kind: 'event', title: 'Serve langar', seriesId: series[0].id, minutes: 120, people: 3 })).status, 201);
  assert.equal((await c.call('POST', '/api/seva/teams/langar/templates', lena, { kind: 'repeat', title: 'Check the pantry', every: 'monthly', minutes: 30 })).status, 201);
  assert.equal((await c.call('POST', '/api/seva/teams/langar/templates', lena, { kind: 'once', title: 'Deep-clean the kitchen' })).status, 400, 'one-time needs a date');
  assert.equal((await c.call('POST', '/api/seva/teams/langar/templates', lena, { kind: 'once', title: 'Deep-clean the kitchen', startDate: '2027-01-10' })).status, 201);
  assert.equal((await c.call('GET', '/api/seva/teams/langar', lena)).templates.length, 3);
  assert.equal((await c.call('GET', '/api/seva/teams/langar', kim)).templates.length, 3, 'team coordinators see typical tasks (to make tasks from them)');
  assert.equal((await c.call('GET', '/api/seva/teams/langar', asha)).templates, undefined, 'members don’t');
  // Job roles for team coordinators only; stepping down drops it
  assert.equal((await c.call('POST', '/api/seva/teams/langar/roles', lena, { name: 'Kitchen lead', tcOnly: true })).status, 201);
  assert.equal((await c.call('GET', '/api/seva/teams/langar', lena)).roles.find((x) => x.name === 'Kitchen lead').tcOnly, true);
  assert.match((await c.call('PATCH', '/api/seva/teams/langar/members/' + id('asha@example.com'), lena, { roleName: 'Kitchen lead' })).error, /team coordinators only/);
  assert.equal((await c.call('PATCH', '/api/seva/teams/langar/members/' + id('kim@example.com'), lena, { roleName: 'Kitchen lead' })).ok, true);
  assert.equal((await c.call('PATCH', '/api/seva/teams/langar/members/' + id('kim@example.com'), lena, { role: 'tm' })).ok, true);
  let kimRow = (await c.call('GET', '/api/seva/teams/langar', lena)).members.find((x) => x.userId === 'dev:kim@example.com');
  assert.equal(kimRow.role, 'tm'); assert.equal(kimRow.roleName, '', 'coordinators-only job role dropped');
  assert.equal((await c.call('PATCH', '/api/seva/teams/langar/members/' + id('kim@example.com'), lena, { role: 'tc' })).ok, true);
  // Add first, then set the job role
  assert.equal((await c.call('PATCH', '/api/seva/teams/langar/members/' + id('asha@example.com'), lena, { roleName: 'Server' })).ok, true);
  // Tasks: the team coordinator creates and assigns (members and helpers); the person marks done; the coordinator confirms the hours
  const sara = await c.login('sara@example.com', 'Sara Test');
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
  const ago = (n) => { const d = new Date(today + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
  assert.equal((await c.call('POST', '/api/seva/teams/langar/tasks', asha, { title: 'x', date: today })).status, 403, 'members don’t create tasks');
  assert.equal((await c.call('POST', '/api/seva/teams/langar/tasks', kim, { title: 'Serve', date: today, assign: ['dev:mark@example.com'] })).status, 400, 'only people on the team');
  const tk = await c.call('POST', '/api/seva/teams/langar/tasks', kim, { title: 'Serve langar (test)', date: today, time: '11:30', minutes: 120, people: 2, assign: ['dev:sara@example.com'] });
  assert.equal(tk.status, 201);
  assert.equal((await c.call('POST', '/api/seva/tasks/' + tk.id + '/people', kim, { userId: 'dev:priya@example.com' })).ok, true, 'helpers can be assigned');
  assert.equal((await c.call('DELETE', '/api/seva/tasks/' + tk.id + '/people/' + id('priya@example.com'), kim)).ok, true);
  const mine = (await c.call('GET', '/api/seva/me', sara)).tasks; assert.equal(mine.length, 1); assert.equal(mine[0].status, 'assigned');
  assert.equal((await c.call('POST', '/api/seva/tasks/' + tk.id + '/done', asha, {})).status, 403, 'only the person assigned');
  assert.equal((await c.call('POST', '/api/seva/tasks/' + tk.id + '/done', sara, { minutes: 90, note: 'Left early' })).ok, true);
  assert.equal((await c.call('POST', '/api/seva/tasks/' + tk.id + '/confirm', asha, { userId: 'dev:sara@example.com' })).status, 403);
  assert.equal((await c.call('POST', '/api/seva/tasks/' + tk.id + '/confirm', kim, { userId: 'dev:sara@example.com' })).ok, true);
  let tasks = (await c.call('GET', '/api/seva/teams/langar', sara)).tasks, me1 = tasks.find((x) => x.id === tk.id).assigned[0];
  assert.equal(me1.status, 'confirmed'); assert.equal(me1.minutes, 90); assert.equal(me1.mine, true);
  // Overdue after 7 days; from a typical task
  const tpl = (await c.call('GET', '/api/seva/teams/langar', kim)).templates.find((x) => x.kind === 'repeat');
  const old = await c.call('POST', '/api/seva/teams/langar/tasks', kim, { templateId: tpl.id, date: ago(10), assign: ['dev:sara@example.com'] });
  assert.equal(old.status, 201);
  const o2 = (await c.call('GET', '/api/seva/me', sara)).tasks.find((x) => x.id === old.id); assert.equal(o2.status, 'overdue'); assert.equal(o2.title, 'Check the pantry'); assert.equal(o2.minutes, 30);
  assert.equal((await c.call('PATCH', '/api/seva/tasks/' + old.id, kim, { status: 'cancelled' })).ok, true);
  assert.ok(!(await c.call('GET', '/api/seva/me', sara)).tasks.some((x) => x.id === old.id), 'cancelled tasks disappear');
  // Delete a team once nobody is on it now (its only coordinator was removed)
  const nt = await c.call('POST', '/api/seva/teams', lena, { name: 'Made-up Parking' });
  assert.equal((await c.call('POST', '/api/seva/teams/' + nt.id + '/coordinators', lena, { userId: 'dev:mark@example.com', override: 'test' })).status, 201);
  assert.match((await c.call('DELETE', '/api/seva/teams/' + nt.id, lena)).error, /still has 1 person/);
  assert.equal((await c.call('DELETE', '/api/seva/teams/' + nt.id + '/members/' + id('mark@example.com'), lena, { note: 'Team not needed' })).ok, true);
  assert.equal((await c.call('DELETE', '/api/seva/teams/' + nt.id, lena)).ok, true);
  assert.equal((await c.call('GET', '/api/seva/teams/' + nt.id, lena)).status, 404);
  assert.match((await c.call('DELETE', '/api/seva/teams/langar', lena)).error, /still has \d+ (person|people) on it/);
  // Remove from all seva
  assert.equal((await c.call('POST', '/api/seva/people/' + id('asha@example.com') + '/retire', lena, { note: 'Moved away' })).ok, true);
  assert.equal((await c.call('GET', '/api/seva/me', asha)).sevadar, false);
  const log = JSON.stringify(await c.call('GET', '/api/admin/log', owner)); assert.ok(log.includes('seva_add') && log.includes('seva_tc_change') && log.includes('seva_task_add'));
});

test('[test-as] v0.27: local and test only; each role is a real test account with that role', async () => {
  const info = await c.call('GET', '/api/test/as'); assert.equal(info.enabled, true);
  assert.deepEqual(info.roles.map((r) => r.key), ['guest', 'seeker', 'satsangi', 'initiate', 'tc', 'seva', 'host', 'comms', 'social', 'smile', 'smile_asst', 'smile_team', 'super']);
  const as = async (role, team) => { const r = await c.call('POST', '/api/test/as', null, { role, team }); assert.ok(r.token, role); return r; };
  const seeker = await as('seeker'), sats = await as('satsangi'), ini = await as('initiate'), tc = await as('tc', 'langar'), seva = await as('seva'), comms = await as('comms'), sup = await as('super');
  assert.equal(seeker.user.category, 'seeker'); assert.equal(sats.user.category, 'friend');
  assert.equal(ini.user.category, 'initiate'); assert.equal(ini.user.initiateConfirmed, true);
  assert.equal(seva.user.isSevaCoordinator, true); assert.equal(seva.user.isAdmin, false); assert.equal(seva.user.role, null);
  assert.equal(comms.user.role, 'comms'); assert.equal(sup.user.role, 'owner');
  assert.equal((await c.call('GET', '/api/admin/users?q=a', seva.token)).status, 403, 'Seva Coordinator sees only seva');
  assert.equal((await c.call('GET', '/api/seva/people/all', seva.token)).people !== undefined, true);
  assert.equal((await c.call('GET', '/api/admin/users?q=a', comms.token)).status, 200);
  assert.equal((await c.call('GET', '/api/admin/staff', sup.token)).status, 200, 'Super Admin: everything');
  assert.equal((await c.call('GET', '/api/seva/teams/langar', tc.token)).canManage, true, 'TC of the chosen team');
  assert.equal((await c.call('GET', '/api/seva/teams/safety', tc.token)).canManage, false);
  // Switching role again resets the test account
  const back = await as('initiate'); assert.equal((await c.call('GET', '/api/me', back.token)).user.isSevaCoordinator, false);
});


test('[auction] v0.30: Satsangis and Initiates only; guidelines once per auction; bid rules; one wins a tie; retract; close; report', async () => {
  const asha = await c.login('asha@example.com', 'Asha Test'), kim = await c.login('kim@example.com', 'Kim Test');   // Satsangi, confirmed Initiate (seed)
  const id = (e) => 'dev:' + e;
  const t = Date.now();
  // Admin: create, add items, open
  assert.equal((await c.call('POST', '/api/admin/auctions', seeker, { title: 'x', startsAt: t, endsAt: t + 3600000 })).status, 403, 'admins only');
  const A = (await c.call('POST', '/api/admin/auctions', owner, { title: 'Made-up Spring Fundraiser', startsAt: t - 60000, endsAt: t + 3600000, increment: 5, notes: 'Pick up at the center on Sunday.' })).auction;
  assert.equal(A.status, 'draft');
  assert.match((await c.call('POST', `/api/admin/auctions/${A.id}/open`, owner)).error, /at least one active item/);
  const i1 = await c.call('POST', `/api/admin/auctions/${A.id}/items`, owner, { name: 'Made-up quilt', description: 'Hand made', minPrice: 20, estValue: 80 });
  const i2 = await c.call('POST', `/api/admin/auctions/${A.id}/items`, owner, { name: 'Made-up book set', minPrice: 10 });
  assert.equal(i1.itemNo, 'A-01'); assert.equal(i2.itemNo, 'A-02');
  assert.match((await c.call('POST', `/api/admin/auctions/${A.id}/items`, owner, { name: 'No price' })).error, /Starting price/);
  // Not open yet: bidders see nothing to bid on
  assert.equal((await c.call('GET', '/api/auction', asha)).auction, null);
  assert.equal((await c.call('POST', `/api/admin/auctions/${A.id}/open`, owner)).auction.state, 'open');
  // Who can bid
  const g = await c.call('GET', '/api/auction', seeker);
  assert.equal(g.eligible, false); assert.match(g.reason, /for Initiates and Satsangis/); assert.equal(g.items, undefined, 'no items for others');
  assert.equal((await c.call('GET', '/api/auction')).signedIn, false);
  let v = await c.call('GET', '/api/auction', asha);
  assert.equal(v.eligible, true); assert.equal(v.bidder.accepted, false); assert.equal(v.items.length, 2); assert.equal(v.guidelines.length, 10);
  assert.ok(v.guidelines.some((x) => x.includes('Pick up at the center')), 'payment and pick-up notes are in the guidelines');
  // Guidelines first
  assert.match((await c.call('POST', `/api/auction/items/${i1.itemId}/bid`, asha, { amount: 20 })).error, /agree to the auction guidelines/);
  assert.equal((await c.call('POST', `/api/auction/${A.id}/accept`, asha, { agree: false, version: 1 })).status, 400);
  assert.equal((await c.call('POST', `/api/auction/${A.id}/accept`, seeker, { agree: true, version: 1 })).status, 403);
  const na = await c.call('POST', `/api/auction/${A.id}/accept`, asha, { agree: true, version: v.termsVersion });
  const nk = await c.call('POST', `/api/auction/${A.id}/accept`, kim, { agree: true, version: 1 });
  assert.equal(na.bidderNo, 101); assert.equal(nk.bidderNo, 102);
  // Amount rules
  assert.match((await c.call('POST', `/api/auction/items/${i1.itemId}/bid`, asha, { amount: 19 })).error, /at least \$20/);
  assert.match((await c.call('POST', `/api/auction/items/${i1.itemId}/bid`, asha, { amount: 20.5 })).error, /whole dollar/);
  // Two bids at the same moment for the same amount: exactly one wins
  const both = await Promise.all([c.call('POST', `/api/auction/items/${i1.itemId}/bid`, asha, { amount: 20 }), c.call('POST', `/api/auction/items/${i1.itemId}/bid`, kim, { amount: 20 })]);
  assert.equal(both.filter((r) => r.ok).length, 1, 'only one of two equal bids at once');
  const leader = both[0].ok ? asha : kim, other = both[0].ok ? kim : asha;
  assert.match((await c.call('POST', `/api/auction/items/${i1.itemId}/bid`, leader, { amount: 50 })).error, /already have the highest bid/);
  assert.match((await c.call('POST', `/api/auction/items/${i1.itemId}/bid`, other, { amount: 24 })).error, /at least \$25/);
  assert.equal((await c.call('POST', `/api/auction/items/${i1.itemId}/bid`, other, { amount: 30 })).ok, true);
  // What bidders see: high bid and whether they lead; no names, no history
  const lv = await c.call('GET', '/api/auction', leader), ov = await c.call('GET', '/api/auction', other);
  const li = lv.items.find((x) => x.id === i1.itemId), oi = ov.items.find((x) => x.id === i1.itemId);
  assert.equal(li.highBid, 30); assert.equal(li.leading, false); assert.equal(li.myBid, 20); assert.equal(li.nextMin, 35);
  assert.equal(oi.leading, true); assert.equal(oi.myBid, 30);
  assert.ok(!JSON.stringify(lv).includes('Test'), 'no other bidder names');
  // Admin sees the full history and can retract with a reason
  const h1 = await c.call('GET', `/api/admin/auction-items/${i1.itemId}/bids`, owner);
  assert.equal(h1.bids.length, 2); assert.equal(h1.bids[0].amount, 30);
  assert.equal((await c.call('GET', `/api/admin/auction-items/${i1.itemId}/bids`, asha)).status, 403);
  assert.match((await c.call('POST', `/api/admin/auction-bids/${h1.bids[0].id}/retract`, owner, {})).error, /reason/);
  assert.equal((await c.call('POST', `/api/admin/auction-bids/${h1.bids[0].id}/retract`, owner, { reason: 'Typed 30 instead of 3 (made up)' })).ok, true);
  assert.equal((await c.call('GET', '/api/auction', leader)).items.find((x) => x.id === i1.itemId).leading, true, 'back to the earlier bid');
  // Admin enters a phoned-in bid; can't for a New seeker
  assert.match((await c.call('POST', `/api/admin/auction-items/${i2.itemId}/bids`, owner, { userId: id('priya@example.com'), amount: 10 })).error, /it’s for Initiates and Satsangis/);
  assert.equal((await c.call('POST', `/api/admin/auction-items/${i2.itemId}/bids`, owner, { userId: id('kim@example.com'), amount: 15 })).ok, true);
  // v0.31: who can bid is chosen per auction; the admin sees how many people can bid
  const d0 = await c.call('GET', `/api/admin/auctions/${A.id}`, owner);
  assert.deepEqual(d0.auction.audiences, ['initiate', 'satsangi']); assert.ok(d0.canBid.total >= 2 && d0.canBid.seeker === undefined);
  assert.match((await c.call('PATCH', `/api/admin/auctions/${A.id}`, owner, { audiences: [] })).error, /at least one group/);
  assert.deepEqual((await c.call('PATCH', `/api/admin/auctions/${A.id}`, owner, { audiences: ['initiate', 'satsangi', 'seeker'] })).auction.audiences, ['initiate', 'satsangi', 'seeker']);
  assert.equal((await c.call('GET', '/api/auction', seeker)).eligible, true, 'Seekers too, once chosen');
  const d1 = await c.call('GET', `/api/admin/auctions/${A.id}`, owner); assert.ok(d1.canBid.seeker > 0 && d1.canBid.total > d0.canBid.total);
  await c.call('PATCH', `/api/admin/auctions/${A.id}`, owner, { audiences: ['initiate'] });
  assert.match((await c.call('POST', `/api/auction/items/${i2.itemId}/bid`, asha, { amount: 50 })).error, /for Initiates\./, 'a Satsangi can no longer bid');
  await c.call('PATCH', `/api/admin/auctions/${A.id}`, owner, { audiences: ['initiate', 'satsangi'] });
  // Block a bidder
  assert.equal((await c.call('PATCH', `/api/admin/auctions/${A.id}/bidders/${encodeURIComponent(id('asha@example.com'))}`, owner, { status: 'blocked', note: 'made up' })).ok, true);
  assert.equal((await c.call('POST', `/api/auction/items/${i2.itemId}/bid`, asha, { amount: 40 })).status, 403);
  // Starting price and increment are locked once there are bids
  assert.match((await c.call('PATCH', `/api/admin/auction-items/${i1.itemId}`, owner, { minPrice: 5 })).error, /starting price can’t change/);
  assert.match((await c.call('PATCH', `/api/admin/auctions/${A.id}`, owner, { increment: 10 })).error, /increment can’t change/);
  // Close: all items together; winners; no more bids
  const cl = await c.call('POST', `/api/admin/auctions/${A.id}/close`, owner); assert.equal(cl.auction.status, 'closed');
  assert.match((await c.call('POST', `/api/auction/items/${i2.itemId}/bid`, other, { amount: 100 })).error, /closed/);
  const d = await c.call('GET', `/api/admin/auctions/${A.id}`, owner);
  const s1 = d.items.find((x) => x.id === i1.itemId), s2 = d.items.find((x) => x.id === i2.itemId);
  assert.equal(s1.status, 'sold'); assert.equal(s1.finalPrice, 20); assert.equal(s2.status, 'sold'); assert.equal(s2.winner.name, 'Kim Test');
  const won = (await c.call('GET', '/api/auction', kim)).items.filter((x) => x.won);
  assert.ok(won.some((x) => x.id === i2.itemId && x.finalPrice === 15 && x.payment === 'unpaid'));
  // Payment and report
  assert.equal((await c.call('PATCH', `/api/admin/auction-items/${i2.itemId}`, owner, { paymentStatus: 'paid', paymentNote: 'Check #12 (made up)' })).ok, true);
  const rep = await c.call('GET', `/api/admin/auctions/${A.id}/report`, owner);
  assert.equal(rep.totals.raised, 35); assert.equal(rep.totals.paid, 15); assert.equal(rep.totals.outstanding, 20); assert.equal(rep.totals.sold, 2); assert.equal(rep.bids.length, 3, "20, 30 (retracted), 15: the second equal bid was refused");
  // One open auction at a time; a closed auction can't reopen
  assert.match((await c.call('POST', `/api/admin/auctions/${A.id}/open`, owner)).error, /already closed/);
  const log = JSON.stringify(await c.call('GET', '/api/admin/log', owner)); assert.ok(log.includes('auction_bid_retract') && log.includes('auction_close') && log.includes('auction_payment'));
});

test('[admin] v0.31: tabs by role — Host Admin, Comms Admin, Social Admin (the server checks the same rules)', async () => {
  const as = async (role) => (await c.call('POST', '/api/test/as', null, { role })).token;
  const hostT = await as('host'), comms = await as('comms'), social = await as('social');
  const ok = async (tok, method, p, body) => (await c.call(method, p, tok, body)).status;
  // Host Admin: Events (check-in), Follow-ups, Invite
  assert.equal(await ok(hostT, 'GET', '/api/admin/followups'), 200);
  assert.equal(await ok(hostT, 'GET', '/api/admin/stats'), 403); assert.equal(await ok(hostT, 'GET', '/api/admin/news'), 403); assert.equal(await ok(hostT, 'GET', '/api/admin/feedback'), 403);
  // Comms Admin: Overview, Events, People, Invite, Newsletter, News — not Follow-ups, Suggestions, Quotes & tips
  assert.equal(await ok(comms, 'GET', '/api/admin/stats'), 200); assert.equal(await ok(comms, 'GET', '/api/admin/news'), 200);
  assert.equal(await ok(comms, 'GET', '/api/admin/users?q=a'), 200);
  assert.equal(await ok(comms, 'GET', '/api/admin/followups'), 403); assert.equal(await ok(comms, 'GET', '/api/admin/feedback'), 403);
  assert.equal(await ok(comms, 'GET', '/api/admin/quotes'), 403);
  const ev = (await c.call('GET', '/api/events?from=0&to=' + (Date.now() + 90 * 86400000), comms)).events[0];
  assert.equal(await ok(comms, 'GET', `/api/admin/events/${ev.id}/attendees`), 200, 'Comms Admin sees Events');
  // Social Admin: News only
  const me = (await c.call('GET', '/api/me', social)).user; assert.equal(me.isSocial, true); assert.equal(me.role, 'social');
  assert.equal(await ok(social, 'GET', '/api/admin/news'), 200);
  assert.equal(await ok(social, 'GET', '/api/admin/users?q=a'), 403); assert.equal(await ok(social, 'GET', '/api/admin/stats'), 403);
  assert.equal(await ok(social, 'GET', '/api/admin/tips'), 403); assert.equal(await ok(social, 'GET', `/api/admin/events/${ev.id}/attendees`), 403);
  // The owner can add a Social Admin on the Team tab
  assert.equal((await c.call('POST', '/api/admin/staff', owner, { email: 'news.helper@example.com', role: 'social' })).ok, true);
  assert.equal((await c.call('GET', '/api/admin/staff', owner)).staff.find((x) => x.email === 'news.helper@example.com').role, 'social');
});

test('[privacy] v0.31: people confirm the privacy notice at first sign-in; it is stored with the date; admins see it', async () => {
  const t = await c.login('new.privacy@example.com', 'New Privacy');
  let me = await c.call('GET', '/api/me', t);
  assert.equal(me.contact.privacyOk, false); assert.equal(me.contact.privacyVersion, 3);
  me = await c.call('PUT', '/api/me/contact', t, { name: 'New Privacy', privacyAgree: true });
  assert.equal(me.contact.privacyOk, true); assert.ok(me.contact.privacyAgreedAt);
  const comms = (await c.call('POST', '/api/test/as', null, { role: 'comms' })).token;
  const p = (await c.call('GET', '/api/admin/users/' + encodeURIComponent('dev:new.privacy@example.com'), comms)).person;
  assert.ok(p.privacyAgreedAt); assert.equal(p.privacyOlderAt, null);
  assert.equal((await c.call('GET', '/api/me', seeker)).contact.privacyOk, true, 'seeded people agreed already');
});

test('[events] v0.31: every upcoming date of one series (to add the whole series to a calendar)', async () => {
  const st = Date.now() + 3 * 86400000, H = 3600000;
  const sr = await c.call('POST', '/api/admin/events', owner, { title: 'Series for calendar (test)', format: 'in_person', kind: 'satsang', startsAt: st, endsAt: st + H, timezone: 'America/Chicago',
    repeat: { freq: 'biweekly' }, occurrences: [0, 14, 28].map((d) => ({ startsAt: st + d * 86400000, endsAt: st + d * 86400000 + H })) });
  const sid = sr.event.seriesId; assert.ok(sid);
  const j = await c.call('GET', `/api/events?series=${sid}&from=${Date.now()}&to=${Date.now() + 400 * 86400000}`, seeker);
  assert.equal(j.events.length, 3); assert.ok(j.events.every((e) => e.seriesId === sid && e.repeats === 'biweekly'));
});

test('[smile] v0.32: a family registers a child; the SMiLE Coordinator approves once a year; event sign-ups are then automatic; withdrawal needs approval', async () => {
  const parent = await c.login('sara@example.com', 'Sara Test'), other = await c.login('omar@example.com', 'Omar Test');
  const coord = (await c.call('POST', '/api/test/as', null, { role: 'smile' })).token;
  assert.equal((await c.call('GET', '/api/smile/admin/overview', parent)).status, 403, 'coordinators only');
  let me = await c.call('GET', '/api/smile/me', parent);
  assert.equal(me.family, null); assert.equal(me.hasPublishedGuidelines, false);
  // v0.51: registration is closed until it's opened, and it can't be opened before the guidelines are published
  const fam = { relation: 'Mother', emergency: { name: 'Aunt May', relation: 'Aunt', phone: '612-555-0101' } };
  assert.equal(me.registrationOpen, false);
  const shut = await c.call('POST', '/api/smile/family', parent, fam); assert.equal(shut.status, 403); assert.match(shut.error, /closed for now/);
  assert.equal((await c.call('PUT', '/api/smile/admin/registration', parent, { open: true })).status, 403);
  assert.match((await c.call('PUT', '/api/smile/admin/registration', coord, { open: true })).error, /Publish the guidelines first/);
  assert.equal((await c.call('PATCH', '/api/smile/admin/docs/smile-guidelines', coord, { body: 'First text (made up).', status: 'published' })).ok, true);
  assert.equal((await c.call('GET', '/api/smile/me', parent)).registrationOpen, false, 'publishing alone doesn’t open it');
  assert.equal((await c.call('PUT', '/api/smile/admin/registration', coord, { open: true })).open, true);
  // Family, emergency contact, a child, a second guardian
  assert.equal((await c.call('POST', '/api/smile/family', parent, { relation: 'Mother', emergency: { name: 'Aunt May', relation: 'Aunt', phone: '612-555-0101' } })).status, 201);
  const y = new Date().getFullYear(), ym = (age) => `${y - age}-01`;
  assert.match((await c.call('POST', '/api/smile/children', parent, { firstName: 'Old', birthYm: ym(19) })).error, /up to 17/);
  const kid = (await c.call('POST', '/api/smile/children', parent, { firstName: 'Mira', lastName: 'Test', birthYm: ym(7), allergies: 'Peanuts', careNeeds: 'Inhaler', initiated: false, photoOk: false })).childId;
  assert.equal((await c.call('POST', '/api/smile/guardians', parent, { email: 'omar@example.com', name: 'Omar Test', relation: 'Uncle' })).status, 201);
  me = await c.call('GET', '/api/smile/me', other);
  assert.equal(me.family.id !== undefined, true, 'the guardian sees the family'); assert.equal(me.children[0].group, 'juniors');
  // v0.51: closed again: no new child, registration or health details; what was given can be removed, other details changed
  assert.equal((await c.call('PUT', '/api/smile/admin/registration', coord, { open: false })).open, false);
  assert.equal((await c.call('POST', '/api/smile/children', parent, { firstName: 'New', birthYm: ym(8) })).status, 403);
  assert.equal((await c.call('POST', '/api/smile/register', parent, { childIds: [kid] })).status, 403);
  assert.match((await c.call('PATCH', `/api/smile/children/${kid}`, parent, { allergies: 'Peanuts and milk' })).error, /health or care details/);
  assert.match((await c.call('PATCH', `/api/smile/children/${kid}`, parent, { teacherNotes: 'Asthma' })).error, /health or care details/);
  assert.equal((await c.call('PATCH', `/api/smile/children/${kid}`, parent, { lastName: 'Test', careNeeds: '' })).ok, true);
  const kept = (await c.call('GET', '/api/smile/me', parent)).children[0]; assert.equal(kept.careNeeds, ''); assert.equal(kept.allergies, 'Peanuts');
  assert.equal((await c.call('PUT', '/api/smile/admin/registration', coord, { open: true })).open, true);
  assert.equal((await c.call('PATCH', `/api/smile/children/${kid}`, parent, { careNeeds: 'Inhaler' })).ok, true);
  // Registration needs the guidelines, orientation and this year's training
  const docs = (await c.call('GET', '/api/smile/admin/docs', coord)).docs;
  assert.equal((await c.call('PATCH', '/api/smile/admin/docs/smile-guidelines', coord, { body: 'Approved guidelines (made up). A parent or guardian stays on site.', status: 'published' })).ok, true);
  me = await c.call('GET', '/api/smile/me', parent);
  assert.match((await c.call('POST', '/api/smile/register', parent, { childIds: [kid] })).error, /agree to the guidelines.*orientation.*refresher/);
  assert.equal((await c.call('POST', '/api/smile/consents', parent, { kind: 'guidelines', agree: true, version: me.guidelines.version })).guidelinesOk, true);
  for (const d of docs.filter((x) => x.kind !== 'guidelines' && x.status === 'published')) await c.call('POST', '/api/smile/consents', parent, { kind: d.kind, ref: d.id });
  assert.equal((await c.call('POST', '/api/smile/register', parent, { childIds: [kid] })).ok, true);
  // The coordinator sees health details only on the child's page (recorded), and approves
  let ov = await c.call('GET', '/api/smile/admin/overview', coord);
  const row = ov.children.find((x) => x.id === kid);
  assert.equal(row.registration.status, 'submitted'); assert.equal(row.hasNeeds, true); assert.equal(row.allergies, undefined); assert.equal(row.family.find((f) => f.role === 'parent').ready, true);
  const cd = await c.call('GET', '/api/smile/admin/children/' + kid, coord);
  assert.equal(cd.child.allergies, 'Peanuts'); assert.equal(cd.emergency.phone, '612-555-0101');
  // An event with a children's program: sign-up refused before approval, automatic after
  const st = Date.now() + 5 * 86400000;
  const ev = (await c.call('POST', '/api/admin/events', owner, { title: 'Satsang with SMiLE (test)', format: 'in_person', kind: 'satsang', access: 'public', startsAt: st, endsAt: st + 5400000, timezone: 'America/Chicago' })).event;
  assert.equal((await c.call('PATCH', `/api/smile/admin/events/${ev.id}`, coord, { childrenProgram: true, groups: ['juniors', 'seniors'] })).ok, true);
  assert.match((await c.call('PUT', `/api/smile/events/${ev.id}/children`, parent, { childIds: [kid] })).error, /isn’t approved/);
  assert.match((await c.call('PATCH', `/api/smile/admin/registrations/${row.registration.id}`, coord, { status: 'info_needed' })).error, /note/);
  assert.equal((await c.call('PATCH', `/api/smile/admin/registrations/${row.registration.id}`, coord, { status: 'approved' })).ok, true);
  assert.equal((await c.call('PUT', `/api/smile/events/${ev.id}/children`, other, { childIds: [kid] })).ok, true, 'the guardian can sign the child up');
  assert.deepEqual((await c.call('GET', '/api/smile/me', parent)).events.find((e) => e.id === ev.id).children, [kid]);
  assert.equal((await c.call('GET', `/api/smile/admin/events/${ev.id}/children`, coord)).children[0].hasNeeds, true);
  ov = await c.call('GET', '/api/smile/admin/overview', coord);
  assert.equal(ov.counts.juniors.approved, 1); assert.equal(ov.totals.families, 1);
  // Withdrawal: the parent asks, the coordinator approves, deleted after 14 days (restorable until then)
  assert.equal((await c.call('POST', `/api/smile/children/${kid}/withdraw`, parent, { reason: 'Moving to Chicago (made up)' })).ok, true);
  assert.equal((await c.call('POST', `/api/smile/admin/children/${kid}/withdraw`, coord, { approve: true })).ok, true);
  const w = (await c.call('GET', '/api/smile/admin/overview', coord)).children.find((x) => x.id === kid);
  assert.equal(w.status, 'withdrawn'); assert.ok(w.deleteAfter - Date.now() > 13 * 86400000);
  assert.equal((await c.call('POST', `/api/smile/admin/children/${kid}/restore`, coord)).ok, true);
  const log = JSON.stringify(await c.call('GET', '/api/admin/log', owner)); assert.ok(log.includes('smile_child_view') && log.includes('smile_registration'));
});

test('[smile] v0.32: registration opens for the coming year on November 1; SMiLE Coordinators have full control, SMiLE Assistants have limits', async () => {
  const lead = (await c.call('POST', '/api/test/as', null, { role: 'smile' })).token, asst = (await c.call('POST', '/api/test/as', null, { role: 'smile_asst' })).token;
  const now = new Date(), mo = Number(now.toLocaleString('en-US', { timeZone: 'America/Chicago', month: 'numeric' })), y = Number(now.toLocaleString('en-US', { timeZone: 'America/Chicago', year: 'numeric' }));
  assert.equal((await c.call('GET', '/api/smile/me', asst)).year, mo >= 11 ? y + 1 : y);
  // An Assistant reviews but doesn't publish, appoint or handle withdrawals
  const ov = await c.call('GET', '/api/smile/admin/overview', asst); assert.equal(ov.isLead, false);
  assert.equal((await c.call('PATCH', '/api/smile/admin/docs/smile-orientation', asst, { body: 'x' })).status, 403);
  assert.equal((await c.call('POST', '/api/smile/admin/coordinators', asst, { email: 'helper@example.com', role: 'assistant' })).status, 403);
  // A Coordinator appoints Assistants (not Coordinators); admins appoint both
  assert.equal((await c.call('POST', '/api/smile/admin/coordinators', lead, { email: 'helper@example.com', role: 'assistant' })).ok, true);
  assert.equal((await c.call('POST', '/api/smile/admin/coordinators', lead, { email: 'other.lead@example.com', role: 'lead' })).status, 403);
  assert.equal((await c.call('POST', '/api/smile/admin/coordinators', owner, { email: 'children.lead@example.com', role: 'lead' })).ok, true);
  const team = (await c.call('GET', '/api/smile/admin/coordinators', owner)).coordinators;
  assert.equal(team.find((x) => x.email === 'helper@example.com').role, 'assistant'); assert.equal(team.find((x) => x.email === 'children.lead@example.com').role, 'lead');
  assert.equal((await c.call('DELETE', '/api/smile/admin/coordinators/children.lead%40example.com', lead)).status, 403);
  assert.equal((await c.call('DELETE', '/api/smile/admin/coordinators/helper%40example.com', lead)).ok, true);
});

test('[smile] v0.33: on the day — Children Team check-in and check-out to a named guardian, notices, teen self check-in, attendance', async () => {
  const parent = await c.login('nina@example.com', 'Nina Test'), uncle = await c.login('raj@example.com', 'Raj Test');
  const coord = (await c.call('POST', '/api/test/as', null, { role: 'smile' })).token, asst = (await c.call('POST', '/api/test/as', null, { role: 'smile_asst' })).token;
  const y = new Date().getFullYear(), ym = (age) => `${y - age}-01`, H = 3600000, t = Date.now();
  // A family with a junior and a senior teen, both approved for the year
  assert.equal((await c.call('POST', '/api/smile/family', parent, { relation: 'Mother', emergency: { name: 'Aunt Lee', relation: 'Aunt', phone: '612-555-0102' } })).status, 201);
  const leo = (await c.call('POST', '/api/smile/children', parent, { firstName: 'Leo', lastName: 'Test', birthYm: ym(7), allergies: 'Tree nuts', photoOk: true })).childId;
  const tara = (await c.call('POST', '/api/smile/children', parent, { firstName: 'Tara', lastName: 'Test', birthYm: ym(16) })).childId;
  assert.equal((await c.call('POST', '/api/smile/guardians', parent, { email: 'raj@example.com', name: 'Raj Test', relation: 'Uncle' })).status, 201);
  await c.call('PATCH', '/api/smile/admin/docs/smile-guidelines', coord, { body: 'Approved guidelines (made up).', status: 'published' });
  const docs = (await c.call('GET', '/api/smile/admin/docs', coord)).docs, me0 = await c.call('GET', '/api/smile/me', parent);
  await c.call('POST', '/api/smile/consents', parent, { kind: 'guidelines', agree: true, version: me0.guidelines.version });
  for (const d of docs.filter((x) => x.kind !== 'guidelines' && x.status === 'published')) await c.call('POST', '/api/smile/consents', parent, { kind: d.kind, ref: d.id });
  assert.equal((await c.call('POST', '/api/smile/register', parent, { childIds: [leo, tara] })).ok, true);
  for (const ch of (await c.call('GET', '/api/smile/admin/overview', coord)).children.filter((x) => x.id === leo || x.id === tara))
    assert.equal((await c.call('PATCH', `/api/smile/admin/registrations/${ch.registration.id}`, coord, { status: 'approved' })).ok, true);
  // Programs: one on now, one tomorrow, one that ended an hour ago
  const mk = async (title, s0, e0) => { const e = (await c.call('POST', '/api/admin/events', owner, { title, format: 'in_person', kind: 'satsang', access: 'public', startsAt: s0, endsAt: e0, timezone: 'America/Chicago' })).event;
    assert.equal((await c.call('PATCH', `/api/smile/admin/events/${e.id}`, coord, { childrenProgram: true, groups: ['juniors', 'senior_teens'] })).ok, true); return e; };
  const live = await mk('SMiLE now (test)', t - H / 2, t + H), next = await mk('SMiLE tomorrow (test)', t + 24 * H, t + 25 * H), past = await mk('SMiLE earlier (test)', t - 3 * H, t - H);
  assert.equal((await c.call('PUT', `/api/smile/events/${live.id}/children`, parent, { childIds: [leo, tara] })).ok, true);
  assert.equal((await c.call('PUT', `/api/smile/events/${next.id}/children`, parent, { childIds: [leo] })).ok, true);
  // The Children Team: a coordinator adds a juniors teacher; an assistant can't
  assert.equal((await c.call('POST', '/api/smile/admin/team', asst, { email: 'teacher.jr@example.com', groups: ['juniors'] })).status, 403);
  assert.equal((await c.call('POST', '/api/smile/admin/team', coord, { email: 'teacher.jr@example.com', groups: ['juniors'] })).ok, true);
  assert.deepEqual((await c.call('GET', '/api/smile/admin/team', asst)).team.find((x) => x.email === 'teacher.jr@example.com').groups, ['juniors']);
  const teacher = await c.login('teacher.jr@example.com', 'Jr Teacher');
  assert.equal((await c.call('GET', '/api/smile/team/events', parent)).status, 403, 'parents are not on the team');
  assert.equal((await c.call('GET', '/api/smile/me', teacher)).isTeam, true);
  assert.ok((await c.call('GET', '/api/smile/team/events', teacher)).events.some((e) => e.id === live.id));
  let room = await c.call('GET', `/api/smile/team/events/${live.id}`, teacher);
  assert.deepEqual(room.children.map((x) => x.id), [leo], 'only the teacher’s groups'); assert.equal(room.children[0].hasNeeds, true); assert.equal(room.children[0].allergies, undefined);
  assert.equal(room.children[0].guardians.some((g) => g.onSite), false);
  assert.equal((await c.call('POST', `/api/smile/team/events/${live.id}/checkin`, teacher, { childId: tara })).status, 403);
  assert.equal((await c.call('GET', `/api/smile/team/children/${tara}`, teacher)).status, 403);
  assert.equal((await c.call('GET', `/api/smile/team/children/${leo}`, teacher)).child.allergies, 'Tree nuts');
  // Check Leo in, and his mother to the program at the same time
  const ci = await c.call('POST', `/api/smile/team/events/${live.id}/checkin`, teacher, { childId: leo, guardianEmail: 'nina@example.com' });
  assert.equal(ci.ok, true); assert.equal(ci.guardianOnSite, true); assert.equal(ci.unapproved, false);
  // Teen self check-in: linked by the parent; allowed now that a guardian is on site
  assert.match((await c.call('POST', `/api/smile/children/${leo}/teen`, parent, { email: 'leo@example.com' })).error, /16 and 17/);
  assert.match((await c.call('POST', `/api/smile/children/${tara}/teen`, parent, { email: 'raj@example.com' })).error, /parent or guardian/);
  assert.equal((await c.call('POST', `/api/smile/children/${tara}/teen`, parent, { email: 'tara@example.com' })).ok, true);
  const teen = await c.login('tara@example.com', 'Tara Test');
  assert.equal((await c.call('GET', '/api/smile/me', teen)).teen[0].childId, tara);
  const tp = (await c.call('GET', '/api/smile/teen', teen)).programs.find((x) => x.eventId === live.id); assert.equal(tp.guardianOnSite, true);
  assert.equal((await c.call('POST', `/api/smile/teen/events/${live.id}/in`, teen, { childId: tara })).ok, true);
  assert.equal((await c.call('POST', `/api/smile/teen/events/${live.id}/in`, uncle, { childId: tara })).status, 403, 'only the teen themself');
  assert.equal((await c.call('POST', `/api/smile/teen/events/${live.id}/out`, teen, { childId: tara })).ok, true);
  // Check-out only to a named guardian of the family
  assert.match((await c.call('POST', `/api/smile/team/events/${live.id}/checkout`, teacher, { childId: leo })).error, /picking Leo up/);
  assert.match((await c.call('POST', `/api/smile/team/events/${live.id}/checkout`, teacher, { childId: leo, guardianEmail: 'stranger@example.com' })).error, /picking Leo up/);
  assert.match((await c.call('POST', `/api/smile/team/events/${live.id}/checkout`, teacher, { childId: leo, self: true })).error, /16–17/);
  assert.equal((await c.call('POST', `/api/smile/team/events/${live.id}/checkout`, teacher, { childId: leo, guardianEmail: 'raj@example.com' })).ok, true);
  let me = await c.call('GET', '/api/smile/me', parent);
  const at = me.events.find((e) => e.id === live.id).attendance;
  assert.match(at[leo].by, /Raj Test \(Uncle\)/); assert.match(at[tara].by, /self/);
  assert.equal((await c.call('POST', `/api/smile/team/events/${live.id}/undo`, teacher, { childId: leo, what: 'out' })).ok, true);
  room = await c.call('GET', `/api/smile/team/events/${live.id}`, teacher); assert.equal(room.children[0].out, null);
  assert.equal((await c.call('POST', `/api/smile/team/events/${live.id}/checkout`, teacher, { childId: leo, guardianEmail: 'nina@example.com' })).ok, true);
  // A child at the door who isn't approved: checked in, flagged
  const zoe = await c.login('zoe@example.com', 'Zoe Test');
  await c.call('POST', '/api/smile/family', zoe, { relation: 'Mother', emergency: { name: 'Sam', relation: 'Friend', phone: '612-555-0103' } });
  const ben = (await c.call('POST', '/api/smile/children', zoe, { firstName: 'Benji', lastName: 'Test', birthYm: ym(8) })).childId;
  const found = (await c.call('GET', '/api/smile/team/search?q=benji', teacher)).children; assert.equal(found[0].id, ben); assert.equal(found[0].approved, false);
  assert.equal((await c.call('POST', `/api/smile/team/events/${live.id}/checkin`, teacher, { childId: ben })).unapproved, true);
  // Parents' notice: not coming tomorrow (excused, off the list)
  assert.equal((await c.call('POST', `/api/smile/events/${next.id}/notice`, parent, { childId: leo, kind: 'absent', note: 'Cold (made up)' })).ok, true);
  me = await c.call('GET', '/api/smile/me', parent);
  const ne = me.events.find((e) => e.id === next.id); assert.equal(ne.notices[leo].kind, 'absent'); assert.deepEqual(ne.children, []);
  assert.match((await c.call('POST', `/api/smile/events/${past.id}/notice`, parent, { childId: leo, kind: 'late' })).error, /ended/);
  // Corrections for an earlier program; attendance and the not-checked-out list
  assert.equal((await c.call('POST', `/api/smile/team/events/${past.id}/checkin`, teacher, { childId: leo })).ok, true);
  const rep = await c.call('GET', '/api/smile/admin/attendance', asst);
  const lr = rep.children.find((x) => x.id === leo); assert.equal(lr.present, 1); assert.equal(lr.held, 1); assert.equal(lr.pct, 100);
  assert.ok(rep.notCheckedOut.some((x) => x.childId === leo && x.eventId === past.id));
  assert.equal(rep.events.find((e) => e.id === past.id).stillIn, 1);
  me = await c.call('GET', '/api/smile/me', parent); assert.equal(me.children.find((x) => x.id === leo).attendance.present, 1);
  const log = JSON.stringify(await c.call('GET', '/api/admin/log', owner)); assert.ok(log.includes('smile_unapproved_checkin') && log.includes('smile_attendance_undo') && log.includes('Children Team'));
});

test('[smile] v0.34: The Light Path — milestones, starting levels, teachers tick, the ceremony; parents see only a progress bar', async () => {
  const parent = await c.login('lena@example.com', 'Lena Test');
  const coord = (await c.call('POST', '/api/test/as', null, { role: 'smile' })).token, asst = (await c.call('POST', '/api/test/as', null, { role: 'smile_asst' })).token;
  const y = new Date().getFullYear(), ym = (age) => `${y - age}-01`;
  await c.call('POST', '/api/smile/family', parent, { relation: 'Mother', emergency: { name: 'Gran', relation: 'Grandmother', phone: '612-555-0140' } });
  const mia = (await c.call('POST', '/api/smile/children', parent, { firstName: 'Mia', lastName: 'Path', birthYm: ym(6) })).childId;   // Ember by age
  const omar = (await c.call('POST', '/api/smile/children', parent, { firstName: 'Omar', lastName: 'Path', birthYm: ym(14) })).childId; // Star by age
  // Levels are seeded; the coordinator writes milestones (assistants can't)
  let pth = await c.call('GET', '/api/smile/admin/path', asst);
  assert.equal(pth.levels.length, 13); assert.equal(pth.levels[0].name, 'Spark'); assert.equal(pth.levels[12].name, 'Sun'); assert.equal(pth.isLead, false);
  assert.equal(pth.children.find((x) => x.id === mia).suggested, 2); assert.equal(pth.children.find((x) => x.id === mia).path, null);
  assert.equal((await c.call('POST', '/api/smile/admin/path/milestones', asst, { level: 1, pillar: 'spirit', text: 'x' })).status, 403);
  const ms = [];
  for (const [pillar, text] of [['spirit', 'Sits quietly for a short meditation (made up)'], ['self', 'Shares one thing they learned (made up)'], ['values', 'Speaks kindly to others (made up)'], ['seva', 'Helps tidy the room (made up)']])
    ms.push((await c.call('POST', '/api/smile/admin/path/milestones', coord, { level: 1, pillar, text })).id);
  assert.match((await c.call('POST', '/api/smile/admin/path/milestones', coord, { level: 1, pillar: 'joy', text: 'x' })).error, /Pillar/);
  assert.equal((await c.call('PATCH', '/api/smile/admin/path/levels/1', coord, { name: 'Spark', description: 'Receiving the light (made up)' })).ok, true);
  // Starting levels: set by the coordinator (Mia starts at Spark though she's 6)
  assert.equal((await c.call('PUT', `/api/smile/admin/children/${mia}/level`, asst, { level: 1 })).status, 403);
  assert.equal((await c.call('PUT', `/api/smile/admin/children/${mia}/level`, coord, { level: 1 })).ok, true);
  assert.equal((await c.call('PUT', `/api/smile/admin/children/${omar}/level`, coord, { level: 10 })).ok, true);
  assert.match((await c.call('PUT', `/api/smile/admin/children/${omar}/level`, coord, { level: 14 })).error, /1 \(Spark\) to 13/);
  // A teacher (Children Team, juniors) ticks Mia's milestones; not Omar's (teens)
  await c.call('POST', '/api/smile/admin/team', coord, { email: 'path.teacher@example.com', groups: ['juniors'] });
  const teacher = await c.login('path.teacher@example.com', 'Path Teacher');
  let tp = await c.call('GET', `/api/smile/team/children/${mia}/path`, teacher);
  assert.equal(tp.path.name, 'Spark'); assert.equal(tp.path.next, 'Ember'); assert.equal(tp.milestones.length, 4); assert.equal(tp.milestones.every((x) => !x.done), true);
  assert.equal((await c.call('GET', `/api/smile/team/children/${omar}/path`, teacher)).status, 403);
  for (const id of ms.slice(0, 3)) assert.equal((await c.call('PUT', `/api/smile/team/children/${mia}/milestones/${id}`, teacher, { done: true })).ok, true);
  const r = await c.call('PUT', `/api/smile/team/children/${mia}/milestones/${ms[3]}`, teacher, { done: true }); assert.equal(r.path.done, 4); assert.equal(r.path.pct, 100);
  await c.call('PUT', `/api/smile/team/children/${mia}/milestones/${ms[3]}`, teacher, { done: false });
  tp = await c.call('GET', `/api/smile/team/children/${mia}/path`, teacher); assert.equal(tp.path.done, 3); assert.equal(tp.milestones.find((x) => x.id === ms[0]).by, 'Path Teacher');
  // Parents see only the level and a progress bar
  const me = await c.call('GET', '/api/smile/me', parent), lp = me.children.find((x) => x.id === mia).lightPath;
  assert.deepEqual(Object.keys(lp).sort(), ['level', 'name', 'next', 'pct', 'phase']); assert.equal(lp.name, 'Spark'); assert.equal(lp.pct, 75);
  // Moving up: Mia (older starter, but only just set) can't move now; she goes on the ceremony list
  assert.match((await c.call('POST', `/api/smile/admin/children/${mia}/move`, coord, { when: 'now' })).error, /4 months/);
  assert.equal((await c.call('POST', `/api/smile/admin/children/${mia}/move`, asst, { when: 'ceremony' })).status, 403);
  const mv = await c.call('POST', `/api/smile/admin/children/${mia}/move`, coord, { when: 'ceremony', mentorNote: 'Talked about kindness (made up)', reflection: 'I like the quiet time (made up)', award: 'pin' });
  assert.equal(mv.status, 201);
  assert.match((await c.call('POST', `/api/smile/admin/children/${mia}/move`, coord, { when: 'ceremony' })).error, /already/);
  const mv2 = await c.call('POST', `/api/smile/admin/children/${omar}/move`, coord, { when: 'ceremony' });
  assert.match((await c.call('PATCH', `/api/smile/admin/moves/${mv2.id}`, coord, { pinnedBy: mia })).error, /Kindle/);
  assert.match((await c.call('PATCH', `/api/smile/admin/moves/${mv.id}`, coord, { pinnedBy: mia })).error, /Illuminate/);
  assert.equal((await c.call('PATCH', `/api/smile/admin/moves/${mv.id}`, coord, { pinnedBy: omar, award: 'card' })).ok, true);
  pth = await c.call('GET', '/api/smile/admin/path', coord);
  const cm = pth.ceremony.find((x) => x.childId === mia); assert.equal(cm.pinnedByName, 'Omar Path'); assert.equal(cm.award, 'card'); assert.equal(cm.to, 2);
  assert.equal(pth.byLevel.find((x) => x.n === 1).juniors >= 1, true);
  assert.equal((await c.call('DELETE', `/api/smile/admin/moves/${mv2.id}`, coord)).ok, true);
  // The ceremony: everyone on the list moves up together
  const held = await c.call('POST', '/api/smile/admin/ceremony', coord); assert.ok(held.moved >= 1);
  pth = await c.call('GET', '/api/smile/admin/path', coord);
  assert.equal(pth.children.find((x) => x.id === mia).path.name, 'Ember'); assert.equal(pth.children.find((x) => x.id === omar).path.name, 'Star', 'taken off the list: stays');
  assert.equal(pth.children.find((x) => x.id === mia).path.done, 0, 'a new level starts fresh');
  const child = await c.call('GET', `/api/smile/admin/children/${mia}`, coord);
  assert.deepEqual(child.moves.map((x) => [x.kind, x.from, x.to, x.status]), [['ceremony', 1, 2, 'done'], ['start', null, 1, 'done']]);
  assert.equal(child.moves[0].reflection, 'I like the quiet time (made up)');
  // A removed milestone drops out of the count
  assert.equal((await c.call('DELETE', `/api/smile/admin/path/milestones/${ms[0]}`, coord)).ok, true);
  assert.equal((await c.call('GET', '/api/smile/admin/path', coord)).levels[0].milestones.length, 3);
  const log = JSON.stringify(await c.call('GET', '/api/admin/log', owner)); assert.ok(log.includes('smile_level_set') && log.includes('smile_ceremony'));
});

test('[events] v0.33: walk-ins are counted (a check-in also records a Going RSVP, so it is noted at check-in)', async () => {
  const t = Date.now(), ev = (await c.call('POST', '/api/admin/events', owner, { title: 'Walk-in count (test)', format: 'in_person', kind: 'satsang', access: 'public', startsAt: t - 3 * 3600000, endsAt: t - 3600000, timezone: 'America/Chicago' })).event;
  assert.equal((await c.call('PUT', `/api/admin/events/${ev.id}/rsvp`, owner, { userId: 'dev:kim@example.com', status: 'going' })).ok, true);
  for (const e of ['kim@example.com', 'priya@example.com', 'asha@example.com']) assert.equal((await c.call('POST', `/api/admin/events/${ev.id}/checkin?user=${encodeURIComponent('dev:' + e)}`, owner, {})).ok, true);
  const x = (await c.call('GET', `/api/admin/events/${ev.id}/insight`, owner)).insight;
  assert.equal(x.came, 3); assert.equal(x.walkIns, 2, 'Priya and Asha had no RSVP'); assert.equal(x.going, 1, 'Going counts only those who said Going before');
});

test('[events] v0.46 event model: types, channel rules, locations (center, private home, partner, other), saved places', async () => {
  const st = Date.now() + 9 * 86400000, H = 3600000;
  const base = { title: 'Model (test)', startsAt: st, endsAt: st + H, timezone: 'America/Chicago' };
  const mk = (b) => c.call('POST', '/api/admin/events', owner, { ...base, ...b });
  // types: old "intro" is saved as a Talk; the new types are accepted
  assert.equal((await mk({ format: 'in_person', kind: 'intro' })).event.kind, 'talk');
  for (const k of ['symposium', 'cooking', 'camp', 'darshan', 'celebration']) assert.equal((await mk({ format: 'in_person', kind: k })).event.kind, k);
  // channel: online and hybrid need a join link; in person drops one
  assert.match((await mk({ format: 'online', kind: 'satsang' })).error, /join link/);
  assert.match((await mk({ format: 'hybrid', kind: 'satsang' })).error, /join link/);
  const ip = (await mk({ format: 'in_person', kind: 'satsang', onlineUrl: 'https://zoom.example.com/j/9' })).event;
  assert.equal(ip.onlineUrl, null, 'in person never keeps a link');
  assert.equal(ip.locationKind, 'center'); assert.equal(ip.venue, 'SOS Minneapolis Meditation Center'); assert.match(ip.address, /Van Buren/);
  const on = (await mk({ format: 'online', kind: 'satsang', onlineUrl: 'https://zoom.example.com/j/9' })).event;
  assert.equal(on.locationKind, null); assert.equal(on.venue, null);
  // private home: city only, never Public, no street address kept
  assert.match((await mk({ format: 'in_person', kind: 'satsang', access: 'public', locationKind: 'home', city: 'Plymouth' })).error, /can.t be Public/);
  assert.match((await mk({ format: 'in_person', kind: 'satsang', access: 'satsang', locationKind: 'home' })).error, /city/);
  const home = (await mk({ format: 'in_person', kind: 'satsang', access: 'satsang', locationKind: 'home', city: 'Plymouth', address: '123 Secret Ln' })).event;
  assert.equal(home.locationKind, 'home'); assert.equal(home.city, 'Plymouth'); assert.equal(home.venue, 'Private home'); assert.equal(home.address, null);
  assert.match((await c.call('PATCH', `/api/admin/events/${home.id}`, owner, { access: 'public' })).error, /can.t be Public/, 'changing a home event to Public is refused too');
  // partner / other: a name and an address; a saved place fills them in
  assert.match((await mk({ format: 'in_person', kind: 'talk', locationKind: 'partner' })).error, /partner organization/);
  const pl = (await c.call('POST', '/api/admin/places', owner, { kind: 'partner', name: 'Hindu Temple, Maple Grove (test)', address: '10530 Troy Ln N, Maple Grove, MN' })).place;
  assert.ok(pl.id);
  const pe = (await mk({ format: 'hybrid', kind: 'talk', onlineUrl: 'https://zoom.example.com/j/7', placeId: pl.id })).event;
  assert.equal(pe.locationKind, 'partner'); assert.equal(pe.venue, 'Hindu Temple, Maple Grove (test)'); assert.match(pe.address, /Troy Ln/);
  const oth = (await mk({ format: 'in_person', kind: 'festival', locationKind: 'other', venue: 'Nokomis Community Center', address: '2401 E Minnehaha Pkwy, Minneapolis' })).event;
  assert.equal(oth.locationKind, 'other');
  assert.ok((await c.call('GET', '/api/admin/places', owner)).places.some((p) => p.id === pl.id));
  // what a visitor gets: no street address for a home event (signed-in Community member)
  const list = (await c.call('GET', `/api/events?from=${st - H}&to=${st + 2 * H}`, owner)).events;
  const h2 = list.find((e) => e.id === home.id); assert.equal(h2.address, null); assert.equal(h2.city, 'Plymouth');
  for (const id of [ip.id, on.id, home.id, pe.id, oth.id]) await c.call('DELETE', `/api/admin/events/${id}`, owner);
  await c.call('DELETE', `/api/admin/places/${pl.id}`, owner);
});

test('[srm] v0.47: follow-ups — only Super Admins and Admins get contact details; text and WhatsApp need the person’s OK; Done keeps how it was sent', async () => {
  const r = await c.call('PUT', '/api/me/contact', seeker, { phone: '612-555-0147', smsOk: true });
  assert.ok(!r.error, JSON.stringify(r));
  const mine = (await c.call('GET', '/api/admin/followups', owner)).items.filter((i) => i.email === 'priya@example.com');
  assert.ok(mine.length && mine.every((i) => i.smsOk && /5550147/.test(i.phone)), 'admins see the phone and the OK');
  const priyaId = mine[0].userId;
  await c.call('POST', '/api/admin/hosts/assign', owner, { userIds: [priyaId], host: 'host@example.com' });   // v0.48: hosts see only their own seekers
  const hostItems = (await c.call('GET', '/api/admin/followups', host)).items;
  assert.ok(hostItems.every((i) => i.userId === priyaId), 'hosts see the list, of their own seekers only');
  // v0.49: assigning the Host Admin made them Priya's mentor (a seeker with no mentor), so "No mentor yet" is gone
  assert.equal(hostItems.length, mine.filter((i) => i.kind !== 'mentor').length);
  await c.call('POST', '/api/admin/hosts/assign', owner, { userIds: [priyaId], host: 'host@example.com', remove: true });
  assert.ok(hostItems.every((i) => i.email === null && i.phone === null && i.smsOk === false), 'hosts get no contact details');
  await c.call('PUT', '/api/me/contact', seeker, { phone: '612-555-0147', smsOk: false });
  assert.ok((await c.call('GET', '/api/admin/followups', owner)).items.filter((i) => i.email === 'priya@example.com').every((i) => !i.smsOk), 'no OK, no texts');
  const it = (await c.call('GET', '/api/admin/followups', owner)).items.find((i) => i.kind === 'getting_started' || i.kind === 'no_show');
  await c.call('POST', '/api/admin/followups', owner, { userId: it.userId, kind: it.kind, ref: it.ref, status: 'done', via: 'text' });
  await c.call('DELETE', `/api/admin/followups?userId=${encodeURIComponent(it.userId)}&kind=${it.kind}&ref=${encodeURIComponent(it.ref)}`, owner);
});

test('[srm] v0.48: the SRM portal — Host Admins see only their seekers, with engagement; the contact log; assigning Host Admins', async () => {
  assert.equal((await c.call('GET', '/api/srm/me', seeker)).status, 403, 'not for seekers');
  assert.equal((await c.call('GET', '/api/srm/me', host)).assigned, 0);
  assert.deepEqual((await c.call('GET', '/api/srm/seekers', host)).seekers, [], 'nobody until assigned');
  assert.deepEqual((await c.call('GET', '/api/srm/seekers?all=1', host)).seekers, [], '"everyone" is for admins only');
  assert.ok((await c.call('GET', '/api/srm/seekers?all=1', owner)).seekers.length > 3, 'admins can see everyone');
  // assign two people (one or more Host Admins each)
  const people = (await c.call('GET', '/api/admin/journey', owner)).people;
  const priya = people.find((p) => p.email === 'priya@example.com').userId, sara = people.find((p) => p.email === 'sara@example.com').userId;
  assert.ok((await c.call('GET', '/api/admin/hosts', owner)).hosts.some((h) => h.email === 'host@example.com'));
  assert.equal((await c.call('POST', '/api/admin/hosts/assign', host, { userIds: [priya], host: 'host@example.com' })).status, 403, 'only admins assign');
  assert.match((await c.call('POST', '/api/admin/hosts/assign', owner, { userIds: [priya], host: 'priya@example.com' })).error, /center team/);
  assert.equal((await c.call('POST', '/api/admin/hosts/assign', owner, { userIds: [priya, sara], host: 'host@example.com' })).count, 2);
  await c.call('POST', '/api/admin/hosts/assign', owner, { userIds: [priya], host: 'owner@example.com' });
  assert.deepEqual((await c.call('GET', `/api/admin/users/${encodeURIComponent(priya)}/hosts`, owner)).hosts.map((h) => h.email).sort(), ['host@example.com', 'owner@example.com']);
  // days active: sosmn.org once a day, Copilot through its presence
  await c.call('POST', '/api/visit', seeker); await c.call('POST', '/api/visit', seeker);
  await c.call('POST', '/api/presence', seeker, { state: 'active' });
  const list = (await c.call('GET', '/api/srm/seekers', host)).seekers;
  assert.deepEqual(list.map((x) => x.userId).sort(), [priya, sara].sort(), 'only their own seekers');
  const P = list.find((x) => x.userId === priya);
  assert.deepEqual(P.days.site, { d7: 1, d30: 1, d90: 1 }); assert.deepEqual(P.days.copilot, { d7: 1, d30: 1, d90: 1 });
  assert.ok(P.lastCheckin && P.lastCheckin.title, 'last check-in'); assert.ok(P.checkins90 >= 1); assert.ok(Array.isArray(P.upcoming));
  assert.ok(P.hosts.some((h) => h.email === 'owner@example.com'), 'also looked after by');
  assert.equal(P.email, 'priya@example.com', 'contact details for their own seekers');
  assert.equal(P.notes, undefined); assert.equal(P.milestones, undefined, 'no notes or milestones');
  // follow-ups: their seekers only, no "assign a mentor"
  const f = await c.call('GET', '/api/srm/followups', host);
  assert.ok(f.items.length && f.items.every((i) => [priya, sara].includes(i.userId) && i.kind !== 'mentor'));
  // the contact log
  const other = people.find((p) => p.email === 'omar@example.com').userId;
  assert.equal((await c.call('POST', '/api/srm/contacts', host, { userId: other, via: 'email' })).status, 403, 'not assigned to them');
  await c.call('PUT', '/api/me/contact', seeker, { phone: '612-555-0147', smsOk: false });
  assert.match((await c.call('POST', '/api/srm/contacts', host, { userId: priya, via: 'whatsapp' })).error, /OK to texts/);
  const nContacts = async (uid) => (await c.call('GET', `/api/srm/contacts?userId=${encodeURIComponent(uid)}`, host)).contacts.length;
  const before = await nContacts(priya);
  assert.ok((await c.call('POST', '/api/srm/contacts', host, { userId: priya, via: 'email', kind: 'first_visit' })).ok);
  const P2 = (await c.call('GET', '/api/srm/seekers', host)).seekers.find((x) => x.userId === priya);
  assert.equal(P2.lastContact.via, 'email'); assert.equal(P2.lastContact.byEmail, 'host@example.com');
  assert.equal(await nContacts(priya), before + 1);
  // a follow-up done after sending is logged once
  const it = f.items.find((i) => i.userId === sara);
  if (it) {
    const b2 = await nContacts(sara);
    await c.call('POST', '/api/srm/followups', host, { userId: sara, kind: it.kind, ref: it.ref, status: 'done', via: 'email' });
    assert.equal(await nContacts(sara), b2 + 1, 'logged once');
    await c.call('DELETE', `/api/admin/followups?userId=${encodeURIComponent(sara)}&kind=${it.kind}&ref=${encodeURIComponent(it.ref)}`, owner);
  }
  assert.equal((await c.call('POST', '/api/srm/followups', host, { userId: other, kind: 'drifting', ref: '1', status: 'done' })).status, 403);
  // unassign
  await c.call('POST', '/api/admin/hosts/assign', owner, { userIds: [priya, sara], host: 'host@example.com', remove: true });
  await c.call('POST', '/api/admin/hosts/assign', owner, { userIds: [priya], host: 'owner@example.com', remove: true });
  assert.deepEqual((await c.call('GET', '/api/srm/seekers', host)).seekers, []);
});

test('[srm] v0.48: check-in from the portal (in person, until 7 days after), contact history with notes (90 days)', async () => {
  const t = Date.now(), H = 3600000;
  const mk = async (b) => (await c.call('POST', '/api/admin/events', owner, { kind: 'satsang', access: 'public', timezone: 'America/Chicago', ...b })).event;
  const today = await mk({ title: 'Portal check-in (test)', format: 'in_person', startsAt: t - H, endsAt: t + H });
  const online = await mk({ title: 'Online (test)', format: 'online', onlineUrl: 'https://zoom.example.com/j/2', startsAt: t - H, endsAt: t + H });
  const old = await mk({ title: 'Ten days ago (test)', format: 'in_person', startsAt: t - 10 * 86400000, endsAt: t - 10 * 86400000 + H });
  try {
    const evs = (await c.call('GET', '/api/srm/checkin/events', host)).events.map((e) => e.id);
    assert.ok(evs.includes(today.id)); assert.ok(!evs.includes(online.id), 'not online events'); assert.ok(!evs.includes(old.id), 'not after 7 days');
    assert.equal((await c.call('GET', '/api/srm/checkin/events', seeker)).status, 403);
    // search anyone; only part of the email
    const found = (await c.call('GET', `/api/srm/checkin/search?event=${today.id}&q=omar`, host)).people;
    assert.equal(found.length, 1); assert.match(found[0].email, /^om•••@example\.com$/); assert.equal(found[0].checkedInAt, null);
    const omar = found[0].userId;
    assert.ok((await c.call('POST', '/api/srm/checkin', host, { eventId: today.id, userId: omar })).ok);
    assert.ok((await c.call('GET', `/api/srm/checkin/search?event=${today.id}&q=omar`, host)).people[0].checkedInAt);
    assert.match((await c.call('POST', '/api/srm/checkin', host, { eventId: online.id, userId: omar })).error, /themselves/);
    assert.match((await c.call('POST', '/api/srm/checkin', host, { eventId: old.id, userId: omar })).error, /7 days/);
    assert.ok((await c.call('POST', '/api/srm/checkin', owner, { eventId: old.id, userId: omar })).ok, 'admins any time');
    // a walk-in added by email
    const w = await c.call('POST', '/api/srm/checkin', host, { eventId: today.id, email: 'walkin.v048@example.com', name: 'Walk In' });
    assert.ok(w.ok && w.userId);
    // undo: the one who checked them in, or an admin
    const host2 = await c.login('host2.v048@example.com', 'Second Host');
    await c.call('POST', '/api/admin/staff', owner, { email: 'host2.v048@example.com', role: 'host' });
    const h2 = await c.login('host2.v048@example.com', 'Second Host'); void host2;
    assert.equal((await c.call('DELETE', '/api/srm/checkin', h2, { eventId: today.id, userId: omar })).status, 403);
    assert.ok((await c.call('DELETE', '/api/srm/checkin', host, { eventId: today.id, userId: omar })).ok);
    // a seeker card: which events they still need
    await c.call('POST', '/api/admin/hosts/assign', owner, { userIds: [omar], host: 'host@example.com' });
    assert.equal((await c.call('GET', `/api/srm/checkin/events?userId=${encodeURIComponent(omar)}`, host)).events.find((e) => e.id === today.id).checkedIn, false);
    assert.equal((await c.call('GET', `/api/srm/checkin/events?userId=${encodeURIComponent(omar)}`, h2)).status, 403, 'not their seeker');
    // history: by anyone, with notes, 90 days; a new Host Admin sees it
    assert.ok((await c.call('POST', '/api/srm/contacts', host, { userId: omar, via: 'email', note: 'Invited to Sunday satsang; he’ll try' })).ok);
    await c.call('POST', '/api/admin/hosts/assign', owner, { userIds: [omar], host: 'host2.v048@example.com' });
    const hist = (await c.call('GET', `/api/srm/contacts?userId=${encodeURIComponent(omar)}`, h2)).contacts;
    assert.ok(hist.some((x) => x.note === 'Invited to Sunday satsang; he’ll try' && x.byEmail === 'host@example.com'));
    assert.equal((await c.call('POST', '/api/srm/contacts', host, { userId: omar, via: 'email', note: 'x'.repeat(300) })).ok, true);
    assert.equal((await c.call('GET', `/api/srm/contacts?userId=${encodeURIComponent(omar)}`, host)).contacts[0].note.length, 140);
    await c.call('POST', '/api/admin/hosts/assign', owner, { userIds: [omar], host: 'host@example.com', remove: true });
    await c.call('POST', '/api/admin/hosts/assign', owner, { userIds: [omar], host: 'host2.v048@example.com', remove: true });
    await c.call('DELETE', '/api/admin/staff?email=host2.v048%40example.com', owner);
  } finally {
    for (const e of [today, online, old]) await c.call('DELETE', `/api/admin/events/${e.id}`, owner);
  }
});

test('[people] v0.48: possible duplicates; a Super Admin merges two signed-in accounts and the old sign-in opens the main account', async () => {
  const a = await c.login('dana.one@example.com', 'Dana Double'), b = await c.login('dana.two@example.com', 'Dana Double');
  const ida = (await c.call('GET', '/api/me', a)).user.id, idb = (await c.call('GET', '/api/me', b)).user.id;
  assert.ok(ida && idb && ida !== idb);
  await c.call('PUT', '/api/me/contact', b, { phone: '612-555-0199', smsOk: true });
  const pair = (await c.call('GET', '/api/admin/people/duplicates', owner)).pairs.find((p) => [p.a.userId, p.b.userId].sort().join() === [ida, idb].sort().join());
  assert.ok(pair, 'the pair is suggested'); assert.equal(pair.why, 'Same name');
  assert.equal((await c.call('GET', '/api/admin/people/duplicates', host)).status, 403);
  // an Admin (not Super Admin) can't merge two signed-in accounts
  await c.call('POST', '/api/admin/staff', owner, { email: 'admin.v048@example.com', role: 'admin' });
  const adm = await c.login('admin.v048@example.com', 'Admin Test');
  assert.equal((await c.call('POST', '/api/admin/people/merge', adm, { from: idb, into: ida, confirm: true })).status, 403);
  assert.match((await c.call('POST', '/api/admin/people/merge', owner, { from: idb, into: ida })).error, /confirm/);
  // data that moves: a contact, a Host Admin, a day active
  await c.call('POST', '/api/visit', b);
  await c.call('POST', '/api/admin/hosts/assign', owner, { userIds: [idb], host: 'host@example.com' });
  await c.call('POST', '/api/srm/contacts', host, { userId: idb, via: 'text', note: 'before the merge' });
  assert.ok((await c.call('POST', '/api/admin/people/merge', owner, { from: idb, into: ida, confirm: true })).ok);
  const p = (await c.call('GET', `/api/admin/users/${encodeURIComponent(ida)}`, owner)).person;
  assert.deepEqual(p.aliases.map((x) => x.email), ['dana.two@example.com']);
  assert.match(p.phone, /5550199/, 'phone carried over');
  const S = (await c.call('GET', '/api/srm/seekers', host)).seekers.find((x) => x.userId === ida);
  assert.ok(S, 'Host Admin moved'); assert.equal(S.days.site.d7, 1, 'days active moved');
  assert.ok((await c.call('GET', `/api/srm/contacts?userId=${encodeURIComponent(ida)}`, host)).contacts.some((x) => x.note === 'before the merge'));
  // signing in again with the merged account opens the main one
  const again = await c.login('dana.two@example.com', 'Dana Double');
  assert.equal((await c.call('GET', '/api/me', again)).user.id, ida);
  assert.equal((await c.call('GET', `/api/admin/users/${encodeURIComponent(idb)}`, owner)).status, 404, 'the merged account is gone');
  // "not the same person" hides a pair
  const c1 = await c.login('sam.same@example.com', 'Sam Same'), c2 = await c.login('sam.same2@example.com', 'Sam Same');
  const [s1, s2] = [(await c.call('GET', '/api/me', c1)).user.id, (await c.call('GET', '/api/me', c2)).user.id];
  assert.ok((await c.call('POST', '/api/admin/people/duplicates', owner, { a: s1, b: s2 })).ok);
  assert.ok(!(await c.call('GET', '/api/admin/people/duplicates', owner)).pairs.some((x) => [x.a.userId, x.b.userId].includes(s1)));
  await c.call('POST', '/api/admin/hosts/assign', owner, { userIds: [ida], host: 'host@example.com', remove: true });
  await c.call('DELETE', '/api/admin/staff?email=admin.v048%40example.com', owner);
});

test('[srm] v0.49: the new follow-ups (first RSVP, welcome back, keep it up, reminders), message templates, and the Host Admin as a seeker’s mentor', async () => {
  const t = Date.now(), H = 3600000, D = 86400000, W = 7 * D;
  const mk = async (b) => (await c.call('POST', '/api/admin/events', owner, { kind: 'satsang', access: 'public', format: 'in_person', timezone: 'America/Chicago', ...b })).event;
  const evs = [];
  try {
    // A. Coming for the first time: a brand-new person says Going to an upcoming program
    const nt = await c.login('newbie.v049@example.com', 'Nina Newbie'), nid = (await c.call('GET', '/api/me', nt)).user.id;
    const up = await mk({ title: 'Upcoming (v049)', startsAt: t + 3 * D, endsAt: t + 3 * D + H }); evs.push(up);
    await c.call('PUT', `/api/admin/events/${up.id}/rsvp`, owner, { userId: nid, status: 'going' });
    let f = (await c.call('GET', '/api/admin/followups', owner)).items;
    const fr = f.find((i) => i.userId === nid && i.kind === 'first_rsvp');
    assert.ok(fr, 'Coming for the first time'); assert.equal(fr.eventId, up.id); assert.ok(fr.eventStart);
    // 7. Welcome back after 5+ weeks; 8. Keep it up for a regular nobody contacted
    const old = await mk({ title: 'Long ago (v049)', startsAt: t - 8 * W, endsAt: t - 8 * W + H }); evs.push(old);
    const now1 = await mk({ title: 'Today (v049)', startsAt: t - 2 * H, endsAt: t - H }); evs.push(now1);
    await c.call('POST', '/api/srm/checkin', owner, { eventId: old.id, userId: nid });
    await c.call('POST', '/api/srm/checkin', owner, { eventId: now1.id, userId: nid });
    f = (await c.call('GET', '/api/admin/followups', owner)).items;
    assert.ok(f.some((i) => i.userId === nid && i.kind === 'welcome_back' && i.eventId === now1.id), 'Welcome back');
    assert.ok(!f.some((i) => i.userId === nid && /^away/.test(i.kind)), 'no reminder right after coming back');
    const e2 = await mk({ title: 'Last week (v049)', startsAt: t - W, endsAt: t - W + H }); evs.push(e2);
    const e3 = await mk({ title: 'Two weeks ago (v049)', startsAt: t - 2 * W, endsAt: t - 2 * W + H }); evs.push(e3);
    for (const e of [e2, e3]) await c.call('POST', '/api/srm/checkin', owner, { eventId: e.id, userId: nid });
    assert.ok((await c.call('GET', '/api/admin/followups', owner)).items.some((i) => i.userId === nid && i.kind === 'keep_it_up'), 'Keep it up: 3 in 5 weeks');
    await c.call('POST', '/api/srm/contacts', owner, { userId: nid, via: 'email' });
    assert.ok(!(await c.call('GET', '/api/admin/followups', owner)).items.some((i) => i.userId === nid && i.kind === 'keep_it_up'), 'not when someone contacted them in 4 weeks');
    // reminders are skipped for someone who said Going to an upcoming program
    const rt = await c.login('rita.away.v049@example.com', 'Rita Away'), oid = (await c.call('GET', '/api/me', rt)).user.id;
    const w6 = await mk({ title: '6 weeks ago (v049)', startsAt: t - 6 * W, endsAt: t - 6 * W + H }); evs.push(w6);
    const w7 = await mk({ title: '7 weeks ago (v049)', startsAt: t - 7 * W, endsAt: t - 7 * W + H }); evs.push(w7);
    for (const e of [w6, w7]) await c.call('POST', '/api/srm/checkin', owner, { eventId: e.id, userId: oid });
    const rr = (await c.call('GET', '/api/admin/followups', owner)).items.filter((i) => i.userId === oid && /^away/.test(i.kind));
    assert.deepEqual(rr.map((i) => i.kind), ['away2'], 'second reminder at 6 weeks, and only that one');
    await c.call('PUT', `/api/admin/events/${up.id}/rsvp`, owner, { userId: oid, status: 'going' });
    assert.ok(!(await c.call('GET', '/api/admin/followups', owner)).items.some((i) => i.userId === oid && /^away/.test(i.kind)), 'skipped: said Going');
    await c.call('PUT', `/api/admin/events/${up.id}/rsvp`, owner, { userId: oid, status: 'no' });
    // templates: hosts read, admins edit and reset
    assert.deepEqual((await c.call('GET', '/api/srm/templates', host)).templates, {});
    assert.equal((await c.call('PUT', '/api/admin/templates/away1', host, { subject: 'x', body: 'y', short: 'z' })).status, 403);
    assert.equal((await c.call('PUT', '/api/admin/templates/nope', owner, { subject: 'x', body: 'y', short: 'z' })).status, 404);
    assert.match((await c.call('PUT', '/api/admin/templates/away1', owner, { subject: 'Hello {first name}', body: '' , short: 'z' })).error, /Fill in/);
    assert.ok((await c.call('PUT', '/api/admin/templates/away1', owner, { subject: 'Hello {first name}', body: 'We miss you, {first name}.', short: 'Miss you {first name}' })).ok);
    assert.equal((await c.call('GET', '/api/srm/templates', host)).templates.away1.subject, 'Hello {first name}');
    assert.ok((await c.call('DELETE', '/api/admin/templates/away1', owner)).ok);
    assert.deepEqual((await c.call('GET', '/api/srm/templates', host)).templates, {});
    // B-035: assigning a Host Admin to a seeker with no mentor makes them the mentor; removing moves it to the next Host Admin
    await c.call('POST', '/api/admin/staff', owner, { email: 'host3.v049@example.com', role: 'host' });
    const h3 = await c.login('host3.v049@example.com', 'Hari Host'), h3id = (await c.call('GET', '/api/me', h3)).user.id;
    const hostId = (await c.call('GET', '/api/me', host)).user.id;
    const J = async () => (await c.call('GET', `/api/admin/users/${encodeURIComponent(nid)}/journey`, owner)).journey;
    await c.call('POST', '/api/admin/hosts/assign', owner, { userIds: [nid], host: 'host@example.com' });
    assert.equal((await J()).mentorId, hostId, 'the Host Admin became the mentor');
    await c.call('POST', '/api/admin/hosts/assign', owner, { userIds: [nid], host: 'host3.v049@example.com' });
    assert.equal((await J()).mentorId, hostId, 'the first Host Admin stays the mentor');
    assert.equal((await c.call('GET', '/api/srm/seekers', h3)).seekers.find((x) => x.userId === nid).mentorName !== null, true, 'Host Admins see the mentor');
    await c.call('POST', '/api/admin/hosts/assign', owner, { userIds: [nid], host: 'host@example.com', remove: true });
    assert.equal((await J()).mentorId, h3id, 'moved to the next Host Admin');
    // a mentor set by hand always wins
    const kim = (await c.call('GET', '/api/admin/journey?q=kim', owner)).people[0].userId;
    await c.call('PATCH', `/api/admin/users/${encodeURIComponent(nid)}/journey`, owner, { mentorId: kim });
    await c.call('POST', '/api/admin/hosts/assign', owner, { userIds: [nid], host: 'host3.v049@example.com', remove: true });
    assert.equal((await J()).mentorId, kim, 'a mentor set by hand stays');
    // Satsangis and Initiates: no automatic mentor
    const asha = (await c.call('GET', '/api/admin/journey?q=asha', owner)).people[0];
    if (!asha.mentorId) {
      await c.call('POST', '/api/admin/hosts/assign', owner, { userIds: [asha.userId], host: 'host@example.com' });
      assert.equal((await c.call('GET', `/api/admin/users/${encodeURIComponent(asha.userId)}/journey`, owner)).journey.mentorId, null, 'not for a Satsangi');
      await c.call('POST', '/api/admin/hosts/assign', owner, { userIds: [asha.userId], host: 'host@example.com', remove: true });
    }
    await c.call('DELETE', '/api/admin/staff?email=host3.v049%40example.com', owner);
  } finally {
    for (const e of evs) await c.call('DELETE', `/api/admin/events/${e.id}`, owner);
  }
});
