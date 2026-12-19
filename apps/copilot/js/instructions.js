/* Meditation Copilot — meditation instructions before the timer (v0.39)
 *
 *  SOS meditation instructions by Sant Rajinder Singh Ji Maharaj, offered on the Timer before a sitting:
 *    off     start the timer straight away (the default)
 *    audio   v0.42: a recorded, AI-read voice (audio/instructions.mp3, Kokoro "voice D"), with the words on screen.
 *            The slides follow the recording and it goes straight on to the timer, so eyes can stay closed.
 *            If the file can't play, the device's own voice reads the words instead.
 *    slides  a quiet slide show, one paragraph at a time; moves on by itself, or tap Next / Back
 *  Either way, "Skip" or the last slide's "Begin sitting" goes on to the timer (with its 10-second settling moment).
 *  The choice is remembered (settings.instr). v0.42: a shorter text, adapted from Sant Ji's instructions and approved by Arvind (Dec 18, 2026).
 */
(function () {
  'use strict';
  var MC = window.MC, $ = MC.$;

  var TITLE = 'Meditation instructions', BY = 'Adapted from the instructions of Sant Rajinder Singh Ji Maharaj';
  var PARAS = [
    'In this meditation, we withdraw our attention from the outer world and concentrate it at the seat of the soul.',
    'First, sit in any pose that is comfortable, one in which you can sit for a long time without moving. Leave enough space so that no part of your body touches anyone.',
    'Close your eyes gently and look straight ahead, into the middle of the darkness about eight to ten inches in front of you. What sees the darkness is not our physical eyes, but the single eye, between and behind the eyebrows.',
    'If you are initiated, mentally repeat the five Charged Names slowly, with the tongue of thought. If you are new, repeat any name of God, or a calming word, that you feel comfortable with. This keeps the mind from wandering.',
    'When light or inner vistas appear, keep gazing into the middle of what you see, and keep repeating the Names, or your word.',
    'We hope you enjoy this meditation sitting.'
  ];
  // v0.42: the recording, and when each paragraph starts in it (seconds). Re-record = new file + new cues (tools: Kokoro, voice D).
  var AUDIO_SRC = 'audio/instructions.mp3';
  var CUES = [0.8, 9.87, 23.48, 40.54, 57.95, 68.3];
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
  // ---- the recording: one file for all paragraphs, so it keeps playing with the screen off ----
  var rec = null;
  function recEl() {
    if (rec) return rec;
    rec = new Audio(); rec.preload = 'auto'; rec.src = AUDIO_SRC;
    rec.addEventListener('timeupdate', function () {
      if (!st || !st.open || st.mode !== 'rec') return;
      var t = rec.currentTime, i = 0;
      for (var k = 0; k < CUES.length; k++) if (t >= CUES[k] - 0.15) i = k;
      if (i !== st.i) { st.i = i; show(i); }
    });
    rec.addEventListener('ended', function () { if (st && st.open && st.mode === 'rec') st.timer = setTimeout(finish, 1200); });
    rec.addEventListener('error', function () { if (st && st.open && st.mode === 'rec') toSpeech(); });
    return rec;
  }
  function toSpeech() {   // the recording could not play: fall back to the device's voice, or slides
    try { rec.pause(); } catch (e) {}
    st.mode = canSpeak() ? 'audio' : 'slides';
    $('instrNote').textContent = st.mode === 'audio' ? 'Read aloud by your device’s voice.' : 'This device could not play the audio, so the slides move on by themselves.';
    if (!st.paused) play();
  }
  function show(i) {
    $('instrText').textContent = PARAS.at(i);
    $('instrDots').innerHTML = PARAS.map(function (_, k) { return '<span class="' + (k === i ? 'on' : k < i ? 'past' : '') + '"></span>'; }).join('');
    $('instrBack').disabled = i === 0;
    $('instrNext').textContent = i >= PARAS.length - 1 ? 'Begin sitting ›' : 'Next ›';
  }
  function go(i) {
    if (i < 0 || i >= PARAS.length) return;
    clearTimers(); st.i = i; show(i);
    if (st.mode === 'rec') { try { rec.currentTime = CUES[i]; } catch (e) {} if (!st.paused) play(); return; }
    if (!st.paused) play();
  }
  function play() {
    var i = st.i, text = PARAS.at(i);
    if (st.mode === 'rec') {
      var pr = rec.play();
      if (pr && pr.catch) pr.catch(function (e) { if (st && st.open && st.mode === 'rec' && !(e && e.name === 'AbortError')) toSpeech(); });
      return;
    }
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
  function pause() { st.paused = true; clearTimers(); st.run++; if (st.mode === 'rec') { try { rec.pause(); } catch (e) {} } $('instrPause').textContent = 'Resume'; }
  function resume() { st.paused = false; $('instrPause').textContent = 'Pause'; play(); }
  function finish() {
    if (!st || !st.open) return;
    clearTimers(); st.run++; st.open = false;
    if (rec) { try { rec.pause(); rec.currentTime = 0; } catch (e) {} }
    view.hidden = true; document.body.classList.remove('instr-open');
    var done = st.done; st = null;
    if (done) done();
  }

  // Plays the instructions in the chosen way, then calls done() (also after Skip or Escape)
  function playInstructions(m, done) {
    build();
    if (m === 'audio') { m = 'rec'; recEl(); try { rec.currentTime = 0; } catch (e) {} }   // the recorded voice (started inside the tap, so phones allow it)
    st = { mode: m, i: 0, paused: false, open: true, done: done, run: 0, timer: null };
    $('instrNote').textContent = m === 'rec' ? 'AI-read voice. Keep your eyes closed: the timer starts by itself at the end.' : 'The slides move on by themselves. Tap Next to go faster.';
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
      m === 'audio' ? 'Before the timer: the instructions read aloud, about 1 minute; the timer then starts by itself.' : 'Before the timer: the instructions as slides, about 1 minute.';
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
