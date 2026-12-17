/* Meditation Copilot — meditation instructions before the timer (v0.39)
 *
 *  SOS meditation instructions by Sant Rajinder Singh Ji Maharaj, offered on the Timer before a sitting:
 *    off     start the timer straight away (the default)
 *    audio   read aloud by the device's own voice (speech synthesis), with the words on screen
 *    slides  a quiet slide show, one paragraph at a time; moves on by itself, or tap Next / Back
 *  Either way, "Skip" or the last slide's "Begin sitting" goes on to the timer (with its 10-second settling moment).
 *  The choice is remembered (settings.instr). The text is the center's, word for word; only the reading voice is the device's.
 */
(function () {
  'use strict';
  var MC = window.MC, $ = MC.$;

  var TITLE = 'Meditation instructions', BY = 'Sant Rajinder Singh Ji Maharaj';
  var PARAS = [
    'Meditation is a process whereby we withdraw our attention from the outer world and concentrate it at the seat of the soul. Through this method of concentration, we can transcend physical consciousness, experience ourselves as soul, and explore higher spiritual regions.',
    'To practice meditation, we sit in any pose that we find most comfortable in which we can sit for a long time without moving. We should sit with enough distance between us so that no part of our body touches anyone, as this would disturb our concentration.',
    'We should close our eyes gently and look straight ahead, focusing our attention in the middle of the darkness lying in front of us. That which sees the darkness is not our physical eyes, but is the third or single eye located between and behind the eyebrows.',
    'Continue to gaze into the middle of whatever lies in front of you. Those of you who are initiated should mentally repeat the five Charged Names given to you at the time of initiation. Repeat those names slowly, with the tongue of thought.',
    'For those of you who are new here, please repeat any name of God with which you feel comfortable. Mentally repeat the name slowly while gazing in front of you. This repetition will keep the mind occupied and prevent it from wandering.',
    'When light or inner vistas appear, continue focusing your attention into the middle of what you see and continue repeating the Names of God.',
    'We hope you enjoy this meditation sitting.'
  ];
  var MODES = { off: 'Off', audio: 'Audio', slides: 'Slides' };
  var WPS = 2.3;   // slide show reading pace, words per second (unhurried)

  function mode() { var m = MC.settings.instr; return MODES[m] ? m : 'off'; }
  function canSpeak() { return 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function'; }
  // A calm English voice: prefer an Indian English or a natural/neural voice when the device has one
  function pickVoice() {
    var vs = canSpeak() ? speechSynthesis.getVoices() : [];
    var en = vs.filter(function (v) { return /^en/i.test(v.lang); });
    return en.filter(function (v) { return /en-IN/i.test(v.lang); })[0] || en.filter(function (v) { return /natural|neural|enhanced|premium/i.test(v.name); })[0] ||
      en.filter(function (v) { return v.default; })[0] || en[0] || null;
  }

  /* ---------- the player (full screen, over the Timer) ---------- */
  var view = null, st = null;
  function build() {
    if (view) return;
    view = document.createElement('div');
    view.className = 'instr'; view.id = 'instrView'; view.hidden = true;
    view.setAttribute('role', 'dialog'); view.setAttribute('aria-modal', 'true'); view.setAttribute('aria-label', TITLE);
    view.innerHTML = '<div class="instr-in">' +
      '<div class="instr-head"><span>' + TITLE + '</span><small>' + BY + '</small></div>' +
      '<p class="instr-text" id="instrText" aria-live="polite"></p>' +
      '<div class="instr-dots" id="instrDots" aria-hidden="true"></div>' +
      '<div class="instr-bar"><button class="btn btn-ghost btn-sm" id="instrBack" type="button">‹ Back</button>' +
      '<button class="btn btn-soft btn-sm" id="instrPause" type="button">Pause</button>' +
      '<button class="btn btn-primary btn-sm" id="instrNext" type="button">Next ›</button></div>' +
      '<button class="instr-skip" id="instrSkip" type="button">Skip to the timer</button>' +
      '<p class="instr-note small" id="instrNote"></p></div>';
    document.body.appendChild(view);
    $('instrBack').onclick = function () { go(st.i - 1); };
    $('instrNext').onclick = function () { if (st.i >= PARAS.length - 1) finish(); else go(st.i + 1); };
    $('instrPause').onclick = function () { st.paused ? resume() : pause(); };
    $('instrSkip').onclick = function () { MC.track('instructions_skip', { at: st.i }); finish(); };
    view.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { e.preventDefault(); finish(); }
      else if (e.key === 'ArrowRight') $('instrNext').click();
      else if (e.key === 'ArrowLeft') $('instrBack').click();
    });
  }
  function clearTimers() { clearTimeout(st.timer); st.timer = null; if (canSpeak()) { try { speechSynthesis.cancel(); } catch (e) {} } }
  function show(i) {
    $('instrText').textContent = PARAS.at(i);
    $('instrDots').innerHTML = PARAS.map(function (_, k) { return '<span class="' + (k === i ? 'on' : k < i ? 'past' : '') + '"></span>'; }).join('');
    $('instrBack').disabled = i === 0;
    $('instrNext').textContent = i >= PARAS.length - 1 ? 'Begin sitting ›' : 'Next ›';
  }
  function go(i) {
    if (i < 0 || i >= PARAS.length) return;
    clearTimers(); st.i = i; show(i);
    if (!st.paused) play();
  }
  function play() {
    var i = st.i, text = PARAS.at(i);
    if (st.mode === 'audio') {
      var u = new SpeechSynthesisUtterance(text), v = pickVoice(), myRun = ++st.run;
      if (v) u.voice = v;
      u.lang = (v && v.lang) || 'en-US'; u.rate = 0.86; u.pitch = 1;
      u.onend = function () { if (myRun !== st.run || st.paused || !st.open) return; st.timer = setTimeout(function () { if (st.i >= PARAS.length - 1) finish(); else go(st.i + 1); }, 900); };
      u.onerror = function (e) { if (myRun !== st.run || !st.open || (e && /interrupted|canceled/.test(e.error))) return; $('instrNote').textContent = 'This device could not read aloud, so the slides move on by themselves.'; st.mode = 'slides'; play(); };
      speechSynthesis.speak(u);
    } else {
      var secs = Math.max(6, text.split(/\s+/).length / WPS + 2);
      st.timer = setTimeout(function () { if (!st.open || st.paused) return; if (st.i >= PARAS.length - 1) { $('instrNext').focus(); return; } go(st.i + 1); }, secs * 1000);   // the last slide waits for "Begin sitting"
    }
  }
  function pause() { st.paused = true; clearTimers(); st.run++; $('instrPause').textContent = 'Resume'; }
  function resume() { st.paused = false; $('instrPause').textContent = 'Pause'; play(); }
  function finish() {
    if (!st || !st.open) return;
    clearTimers(); st.run++; st.open = false;
    view.hidden = true; document.body.classList.remove('instr-open');
    var done = st.done; st = null;
    if (done) done();
  }

  // Plays the instructions in the chosen way, then calls done() (also after Skip or Escape)
  function playInstructions(m, done) {
    build();
    if (m === 'audio' && !canSpeak()) m = 'slides';
    st = { mode: m, i: 0, paused: false, open: true, done: done, run: 0, timer: null };
    $('instrNote').textContent = m === 'audio' ? 'Read aloud by your device’s voice. The words are Sant Rajinder Singh Ji Maharaj’s.' : 'The slides move on by themselves. Tap Next to go faster.';
    view.hidden = false; document.body.classList.add('instr-open');
    show(0); $('instrNext').focus();
    MC.track('instructions_play', { mode: m });
    play();
  }

  /* ---------- the choice on the Timer ---------- */
  function syncChoice() {
    var m = mode();
    document.querySelectorAll('#instrSeg [data-instr]').forEach(function (b) { var on = b.dataset.instr === m; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    $('instrHint').textContent = m === 'off' ? 'The timer starts after 10 seconds to settle in.' :
      m === 'audio' ? 'Before the timer: the instructions read aloud, about 2 minutes.' : 'Before the timer: the instructions as slides, about 2 minutes.';
  }
  if ($('instrSeg')) {
    $('instrSeg').addEventListener('click', function (e) { var b = e.target.closest('[data-instr]'); if (!b) return; MC.saveSettings({ instr: b.dataset.instr }); syncChoice(); });
    $('instrPreview').addEventListener('click', function () { playInstructions(mode() === 'off' ? 'slides' : mode(), null); });
    if (canSpeak()) { try { speechSynthesis.getVoices(); speechSynthesis.onvoiceschanged = function () {}; } catch (e) {} }   // load the voice list early
    syncChoice();
    MC.on('view', function (n) { if (n === 'timer') syncChoice(); });
  }

  MC.instructions = { mode: mode, play: playInstructions, text: PARAS.slice(), title: TITLE, by: BY };
})();
