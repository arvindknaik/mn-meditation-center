/* Meditation Copilot — Home (Today) */
(function () {
  'use strict';
  var MC = window.MC, $ = MC.$;

  var THOUGHTS = [
    'The light you seek is already within you.',
    'Sit not to become someone else, but to remember who you are.',
    'Stillness is not the absence of life. It is life without hurry.',
    'Every time the mind wanders and you return, that return is the practice.',
    'A quiet mind hears what a busy one cannot.',
    'Begin where you are. The path meets you there.',
    'Small moments, offered daily, become a transformed life.',
    'Peace is not found somewhere else. It is uncovered here.',
    'Let today’s sitting be enough. Tomorrow will have its own.',
    'Gratitude opens the door; stillness walks you through it.',
    'The ocean is calm beneath its waves. So are you.',
    'Turn inward as gently as you would turn toward a friend.',
    'Consistency is devotion made visible.',
    'Love is the doorway, and attention is the key.'
  ];

  function greeting() {
    var h = new Date().getHours();
    if (h < 5) return 'Peaceful night';
    if (h < 12) return 'Good morning';
    if (h < 17) return 'Good afternoon';
    return 'Good evening';
  }

  // Where the daily commitment comes from, in a few words under the total
  function commitWhy(sitMin, chMin, n) {
    var c = MC.challenge && MC.challenge.current && MC.challenge.current(), chName = c && !c.ended && !c.done ? ((c.run && c.run.plan ? c.run.title : '42-Day Challenge') || 'your challenge') : '';
    var a = n ? 'your sitting' + (n > 1 ? 's' : '') + ' ' + MC.fmtMin(sitMin) + ' min' : '';
    var b = chName ? chName + ' ' + MC.fmtMin(chMin) + ' min a day' : MC.settings.dailyTarget ? 'your daily target ' + MC.fmtMin(chMin) + ' min' : '';
    return a && b ? 'The larger of ' + a + ' and ' + b + '.' : a ? 'From ' + a + '.' : b ? 'From ' + b + '.' : '';
  }
  function render() {
    if (MC.account) MC.account.renderBanner();
    if (MC.renderGettingStarted) MC.renderGettingStarted();
    var t = MC.today(), tomorrow = MC.addDays(t, 1);
    var today = MC.sumRange(t, tomorrow), week = MC.sumRange(MC.weekStart(t), tomorrow);
    var st = MC.streaks(), target = MC.dailyTarget();

    var fn = MC.firstName ? MC.firstName() : '';
    $('greet').textContent = greeting() + (fn ? ', ' + fn : '') + ' 🙏';
    if ($('topDate')) $('topDate').textContent = MC.fmtDate(new Date(), { weekday: 'short', month: 'short', day: 'numeric' });   // v0.37: the date sits in the header

    // v0.43: Meditation commitment today: "15 of 60", then each sitting and the daily total with ✓ (done), ○ (still ahead) or "missed"
    // v0.45: the commitment = the larger of today's planned sittings (all added up) and the challenge's daily minutes.
    // One sitting counts toward both, so they are not added together.
    var occs = MC.dayAgenda ? MC.dayAgenda(MC.today()) : [];
    var sitMin = occs.reduce(function (a, o) { return a + (Number(o.item.minutes) || 0); }, 0), chMin = target;
    target = Math.max(sitMin, chMin);
    var done = today.minutes, met = done >= target;
    $('todayMin').textContent = MC.fmtMin(done);
    $('cmTarget').textContent = MC.fmtMin(target);
    $('cmScore').className = 'cm-score' + (met ? ' met' : '');
    var nextSit = occs.filter(function (o) { return o.status === 'now' || o.status === 'upcoming'; })[0];
    var mark = function (st) {
      return st === 'done' ? '<span class="cm-mk ok" aria-label="Done">✓</span>'
        : st === 'missed' ? '<span class="cm-mk missed">missed</span>'
        : st === 'now' ? '<span class="cm-mk now">now</span>' : '<span class="cm-mk todo" aria-label="Still ahead">○</span>';
    };
    var STATE = { kept: 'done', now: 'now', upcoming: 'todo', missed: 'missed' };
    $('cmGoals').innerHTML = '<div class="cm-label">Goals today</div>' +
      occs.map(function (o) {
        return '<div class="cm-goal"><span><b>' + MC.esc(o.item.title || 'Meditation') + '</b> <span class="muted">(' + MC.esc(MC.fmtClockTime ? MC.fmtClockTime(o.item.time) : o.item.time) + ')</span> · ' + o.item.minutes + ' min</span>' + mark(STATE[o.status]) + '</div>';
      }).join('') +
      '<div class="cm-goal cm-total"><span><b>Total daily commitment</b> · ' + MC.esc(MC.fmtMin(target)) + ' min ' +
        '<button class="cm-edit" id="targetBtn" type="button" aria-label="' + (MC.targetLocked() ? 'Set by your challenge' : 'Change your daily commitment') + '" title="' + (MC.targetLocked() ? 'Set by your challenge' : 'Change') + '">✎</button>' +
        '<span class="cm-why">' + MC.esc(commitWhy(sitMin, chMin, occs.length)) + '</span></span>' + mark(met ? 'done' : 'todo') + '</div>' +
      (occs.length ? '' : '<button class="next-sit muted" type="button" data-add-sit>⏰ Set your daily sitting times ›</button>');
    $('cmStart').textContent = nextSit && nextSit.status === 'now' ? 'Start ' + (nextSit.item.title || 'meditation') + ' · ' + nextSit.item.minutes + ' min' : 'Start meditation';
    $('cmStart').onclick = function () { if (nextSit && nextSit.status === 'now' && MC.startPreset) MC.startPreset(nextSit.item.minutes); else MC.go('timer'); };
    renderStats(st, week);

    if (MC.renderPointsPill) MC.renderPointsPill();
    if (MC.renderFeatured) MC.renderFeatured();
    if (MC.renderPresence) MC.renderPresence();
    MC.renderShortTalks();
    // Upcoming SOS events (hero + next two) and the hero article
    if (MC.renderHomeEvents) MC.renderHomeEvents();
    if (MC.renderHeroArticle) MC.renderHeroArticle();

    // Seekers: their challenge · Initiates: the 10,000-hour journey once they've begun it (v0.23: optional), else their challenge
    var jc = $('journeyCard');
    if (MC.isInitiated() && MC.profile.journey && MC.hasProfile()) {
      var r = MC.compute(), pct = r.completed / MC.GOAL_HOURS * 100;
      var next = MC.MILESTONES.filter(function (m) { return m > r.completed; })[0];
      jc.innerHTML = '<div class="section-title">10,000-hour journey <a class="link" href="#roadmap" style="padding:0">Roadmap</a></div>' +
        // v0.39: the next milestone is marked on the bar itself, with a small label under its tick
        '<div class="meter-wrap"><div class="meter"><div style="width:' + Math.min(100, pct).toFixed(1) + '%"></div></div>' +
        (next ? '<span class="ms-tick" style="left:' + (next / MC.GOAL_HOURS * 100).toFixed(1) + '%" aria-hidden="true"></span>' +
          '<span class="ms-label' + (next / MC.GOAL_HOURS > 0.7 ? ' end' : next / MC.GOAL_HOURS < 0.3 ? ' start' : '') + '" style="left:' + (next / MC.GOAL_HOURS * 100).toFixed(1) + '%">Next milestone: ' + next.toLocaleString() + ' hrs</span>' : '') + '</div>' +
        '<div class="small" style="display:flex;justify-content:space-between;margin-top:8px"><b>' + MC.fmtHours(r.completed) + ' hrs</b><span class="muted">' +
        (pct < 10 ? pct.toFixed(1) : Math.round(pct)) + '% of 10,000</span></div>' +
        '<p class="small" style="margin:10px 0 0">' + (r.done ? '🎉 Goal achieved.' : r.ahead
          ? '✅ On track for your goal of ' + r.goalYear + '.'
          : '🌟 ' + MC.fmtDaily(MC.recommendedDaily(r)) + ' a day reaches your goal by ' + r.goalYear + '.') + '</p>';
    } else {
      jc.innerHTML = MC.challengeHomeCard() + (MC.isInitiated() && !MC.profile.journey ? '<p class="small" style="margin:10px 0 0">' + MC.ui('lotus', 16) + ' <a href="#roadmap">The 10,000-hour journey</a> is open to you as an initiate (optional).</p>' : '');
    }

    // Quote of the day (MC.thoughtFor), with "✓ I read it" for the Daily Quote challenge (js/library.js)
    var q = MC.thoughtFor(t), who = q.author || 'Unknown';
    $('thought').innerHTML = '<span class="qd-head"><span>Quote of the day</span>' + (MC.library ? MC.library.quoteButton(MC.toISO(t)) : '') + '</span>' +   // v0.37: "I read it" beside the label
      '\u201C' + MC.esc(q.text) + '\u201D<cite>\u2014 ' + MC.esc(who) + (q.source ? ', <i>' + MC.esc(q.source) + '</i>' : '') + '</cite>';
  }

  // Approved quotes (js/quotes.js) mixed with the app's own reflections (author unknown), one per day.
  // A fixed step that shares no factor with the list length visits every quote once per cycle, with authors mixed.
  MC.thoughtFor = function (day) {
    var doy = MC.daysBetween(new Date(2000, 0, 1), day);
    var mq = window.MC_QUOTES || {};
    var all = (mq.quotes || []).filter(function (q) { return q && q.text; })
      .concat(THOUGHTS.map(function (x) { return { text: x }; }));
    var n = all.length, step = 1;
    [37, 31, 29, 23, 19, 17, 13, 11, 7].some(function (k) { if (n % k) { step = k; return true; } return false; });
    var q = all[(doy * step) % n];
    return { text: q.text, author: q.author || mq.author || '', source: q.source || '' };
  };

  /* v0.36: Start with a short talk. The center's approved talks under 3 minutes, five at a time.
   * The five change each day and the whole list comes round in turn (23 talks: all of them in about five days).
   * v0.42: talks already watched aren't suggested; once all are watched, a new round starts with the longest-ago ones. */
  var SHORT_SECS = 180, SHOW = 5;
  function ytId(u) { var m = String(u || '').match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([\w-]{11})/); return m ? m[1] : ''; }
  function secsOf(x) { return Number(x.seconds) || (Number(x.minutes) || 0) * 60; }
  function mmss(s) { return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2); }
  MC.shortTalks = function (day) {
    if (!MC.library) return [];
    var list = MC.library.items('video').filter(function (x) { var s = secsOf(x); return s > 0 && s < SHORT_SECS && ytId(x.url) && !(MC.noSos && MC.noSos(x.url)); })
      .sort(function (a, b) { return (a.priority || 100) - (b.priority || 100) || String(a.id).localeCompare(String(b.id)); });
    var L = MC.library, seenAt = function (x) { return L.readAt ? L.readAt('video', x.id) : (L.has('video', x.id) ? 1 : 0); };
    var fresh = list.filter(function (x) { return !seenAt(x); });
    if (fresh.length) list = fresh;
    else list = list.slice().sort(function (a, b) { return seenAt(a) - seenAt(b); }).slice(0, SHOW);   // all watched: the longest-ago five
    var n = list.length, k = Math.min(SHOW, n); if (!n) return [];
    var start = (MC.daysBetween(new Date(2000, 0, 1), day || MC.today()) * k) % n, out = [];
    for (var i = 0; i < k; i++) out.push(list[(start + i) % n]);
    return out;
  };
  MC.renderShortTalks = function () {
    var el = $('shortTalks'); if (!el) return;
    var list = MC.shortTalks();
    if (!list.length) { el.innerHTML = ''; return; }
    el.innerHTML = '<div class="section-title" style="margin-bottom:10px"><span>Listen to short talks before meditation</span><a class="link small" href="#learn?list=video" style="padding:0">All talks ›</a></div>' +
      '<div class="talks" role="list">' + list.map(function (x) {
        var seen = MC.library.has('video', x.id);
        return '<button type="button" class="talk" role="listitem" data-talk="' + MC.esc(x.id) + '" aria-label="' + MC.esc(x.title + ', ' + mmss(secsOf(x)) + (seen ? ', watched' : '')) + '">' +
          '<span class="talk-img"><img class="vid-thumb" src="https://i.ytimg.com/vi/' + ytId(x.url) + '/mqdefault.jpg" alt="" loading="lazy"><span class="talk-play" aria-hidden="true">▶</span>' +
          '<span class="talk-len">' + (seen ? '✓ ' : '') + mmss(secsOf(x)) + '</span></span><b>' + MC.esc(x.title) + '</b></button>';
      }).join('') + '</div>';
  };
  $('shortTalks').addEventListener('click', function (e) {
    var b = e.target.closest('[data-talk]'); if (!b || !MC.library) return;
    var x = MC.library.item(b.dataset.talk); if (!x) return;
    MC.track('short_talk'); MC.library.hit(x.id, 'open'); MC.library.openLink(x);
  });
  MC.on('library', function () { if (MC.current === 'home') MC.renderShortTalks(); });

  // v0.37: Streak, this week and sessions are on the Timer
  function renderStats(st, week) {
    if (!$('hStreak')) return;
    st = st || MC.streaks();
    if (!week) { var t = MC.today(); week = MC.sumRange(MC.weekStart(t), MC.addDays(t, 1)); }
    $('hStreak').innerHTML = st.current + ' <small>' + (st.current === 1 ? 'day' : 'days') + '</small>';
    $('hWeek').textContent = MC.fmtDur(week.minutes);
    $('hWeekCount').textContent = week.count;
    // v0.38: the last sitting is on the Timer, under the stats
    var last = MC.sessions.all()[0];
    $('lastCard').hidden = !last;
    if (last) {
      $('lastSession').innerHTML = '<div><b>' + MC.fmtDur(last.minutes) + '</b> <span class="muted small">· ' + MC.esc(MC.relDay(last.start)) + ', ' + MC.esc(MC.fmtTime(last.start)) + '</span>' +
        (last.note ? '<div class="small muted">' + MC.esc(last.note) + '</div>' : '') + '</div>' +
        '<span class="small" style="color:var(--gold-ink);font-weight:600;white-space:nowrap">' + Math.round(last.quality) + '% ' + MC.qualityLabel(last.quality) + '</span>';
    }
  }
  MC.on('view', function (n) { if (n === 'timer') renderStats(); if (MC.renderPresence) MC.renderPresence(); });
  MC.on('data', function () { if (MC.current === 'timer') renderStats(); });

  /* Daily target sheet */
  var dlg = $('targetDlg');
  document.addEventListener('click', function (e) {   // v0.43: the ✎ sits on the total line, which is redrawn
    if (!(e.target.closest && e.target.closest('#targetBtn'))) return;
    if (MC.targetLocked()) { MC.go('roadmap'); return; }
    $('tdMin').value = MC.dailyTarget();
    $('tdHint').textContent = MC.settings.dailyTarget ? '' : 'Currently using the average from your roadmap answers.';
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
  });
  $('tdCancel').addEventListener('click', function () { dlg.close(); });
  $('targetForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var v = Number($('tdMin').value);
    if (!(v >= 1 && v <= 1440)) { $('tdHint').textContent = 'Please enter between 1 and 1,440 minutes.'; return; }
    MC.saveSettings({ dailyTarget: Math.round(v) });
    dlg.close(); render(); MC.toast('Daily target set to ' + Math.round(v) + ' min.');
  });

  MC.views.home = { show: render };
  MC.on('data', function () { if (MC.current === 'home') render(); });
  MC.on('profile', function () { if (MC.current === 'home') render(); });
})();
