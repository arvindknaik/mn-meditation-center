/* v0.50.1: a holiday greeting on sosmn.org's Home and Copilot's Today page. One file for both: it fills <div id="holiday">.
 * It takes itself down: nothing shows from UNTIL on (midnight in Minneapolis after New Year's Day), with no release needed.
 * To use it again another year, change the words and UNTIL. */
(function () {
  var UNTIL = Date.parse('2027-01-02T00:00:00-06:00');
  var box = document.getElementById('holiday'), left = UNTIL - Date.now();
  if (!box || !(left > 0)) return;

  // A string of lights, drawn once and repeated across: the wire, then the bulbs in two sets that take turns glowing
  var bulbs = [[15, 12, '#e5484d'], [45, 19, '#f6c445'], [75, 19, '#4cc38a'], [105, 12, '#6cb6ff']];
  function tile(inner) { return 'url("data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="120" height="34">' + inner + '</svg>') + '")'; }
  function bulb(b, glow) {
    return (glow ? '<circle cx="' + b[0] + '" cy="' + (b[1] + 6) + '" r="8.5" fill="' + b[2] + '" opacity=".35"/>' : '') +
      '<rect x="' + (b[0] - 2) + '" y="' + (b[1] - 2) + '" width="4" height="4" rx="1" fill="#c9d6c4"/>' +
      '<ellipse cx="' + b[0] + '" cy="' + (b[1] + 6) + '" rx="3.6" ry="5" fill="' + b[2] + '"/>';
  }
  var wire = tile('<path d="M0 2Q60 36 120 2" fill="none" stroke="#7fa08c" stroke-width="1.4"/>' + bulbs.map(function (b) { return bulb(b); }).join(''));
  var setA = tile(bulb(bulbs[0], 1) + bulb(bulbs[2], 1)), setB = tile(bulb(bulbs[1], 1) + bulb(bulbs[3], 1));

  var css = document.createElement('style');
  css.textContent =
    '.hol{position:relative;overflow:hidden;isolation:isolate;text-align:center;color:#fdf6e3;padding:42px 16px 16px;' +
      'background:radial-gradient(420px 150px at 50% 0,rgba(246,196,69,.22),transparent 70%),linear-gradient(100deg,#7d1d2b 0%,#17503b 28%,#0f3d2e 50%,#17503b 72%,#7d1d2b 100%)}' +
    '.hol p{margin:0;position:relative;text-wrap:balance}' +
    '.hol .hol-t{font-family:var(--serif);font-weight:600;font-size:clamp(1.25rem,5.2vw,1.8rem);line-height:1.2;color:#ffe3a0;text-shadow:0 1px 10px rgba(0,0,0,.35)}' +
    '.hol .hol-s{margin-top:4px;font-size:.95rem;line-height:1.4}' +
    '.hol-l{position:absolute;left:0;right:0;top:0;height:34px;background-repeat:repeat-x;background-position:50% 0}' +
    '.hol-a{animation:hol-tw 2.8s ease-in-out infinite}.hol-b{animation:hol-tw 2.8s ease-in-out -1.4s infinite}' +
    '.hol-f{position:absolute;top:-14px;z-index:-1;color:#fff;opacity:.4;line-height:1;animation:hol-fall linear infinite}' +
    '#v-home .hol{border-radius:var(--radius);margin:0 0 16px;box-shadow:var(--shadow)}' +
    '@keyframes hol-tw{0%,100%{opacity:1}50%{opacity:.1}}' +
    '@keyframes hol-fall{to{transform:translate(14px,190px) rotate(160deg)}}' +
    // People who ask their device for less motion: the lights stay on and the snow stays still
    '@media (prefers-reduced-motion:reduce){.hol-a,.hol-b,.hol-f{animation:none}.hol-f{top:var(--y)}}' +
    '@media print{.hol{display:none}}';
  document.head.appendChild(css);

  var snow = '';
  for (var i = 0; i < 14; i++) snow += '<span class="hol-f" style="left:' + (3 + i * 7) + '%;--y:' + (34 + (i * 37) % 60) + 'px;font-size:' + (9 + (i * 5) % 9) + 'px;animation-duration:' + (8 + (i * 3) % 7) + 's;animation-delay:-' + (i * 5) % 13 + 's">❄\uFE0E</span>';
  box.innerHTML = '<div class="hol" role="note" aria-label="Holiday greeting"><div aria-hidden="true">' + snow +
    '<span class="hol-l hol-w"></span><span class="hol-l hol-a"></span><span class="hol-l hol-b"></span></div>' +
    '<p class="hol-t">Merry Christmas and Happy Holidays</p>' +
    '<p class="hol-s">Wishing you peace, love and light, now and in the New Year.</p></div>';
  box.querySelector('.hol-w').style.backgroundImage = wire;
  box.querySelector('.hol-a').style.backgroundImage = setA;
  box.querySelector('.hol-b').style.backgroundImage = setB;

  // Copilot can stay open for days: take it down on time there too
  function end() { if (Date.now() >= UNTIL) box.innerHTML = ''; }
  setTimeout(end, left + 1000);
  document.addEventListener('visibilitychange', end);
})();
