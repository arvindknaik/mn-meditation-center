/* "Test as" — try the site, Copilot, the Seva Portal and the admin site as any role (v0.27).
 * Only on this computer (localhost) and the test site (test.sosmn.org, test-admin.sosmn.org); the server refuses it everywhere else.
 * Each role is a made-up test account set up like a real person in that role, so what you see is what the server really allows.
 * Your own sign-in is kept and comes back with "Me (my own account)".
 */
(function () {
  'use strict';
  var host = location.hostname;
  if (!(host === 'localhost' || host === '127.0.0.1' || /^test[.-]/.test(host))) return;
  var KEY = 'meditation-copilot:events-session', ORIG = 'sosmn:test-as:original', STATE = 'sosmn:test-as';
  function get(k) { try { var v = localStorage.getItem(k); return v == null ? null : JSON.parse(v); } catch (e) { return null; } }
  function set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function del(k) { try { localStorage.removeItem(k); } catch (e) {} }
  function base() {
    var o = get('meditation-copilot:api-override');
    if (o && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o)) return o;
    return String((window.SOS && window.SOS.CFG && window.SOS.CFG.apiBase) || (window.MC_CONFIG && window.MC_CONFIG.apiBase) || '').replace(/\/+$/, '');
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  fetch(base() + '/api/test/as').then(function (r) { return r.ok ? r.json() : null; }).then(function (info) {
    if (!info || !info.enabled) return;
    var st = get(STATE) || { role: 'me' };
    var bar = document.createElement('div');
    bar.id = 'testAs';
    bar.setAttribute('role', 'region'); bar.setAttribute('aria-label', 'Test as (test only)');
    bar.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:9999;background:#ffe27a;color:#3a2e00;border:1px solid #c9a400;border-radius:12px;padding:6px 8px;font:600 13px/1.3 system-ui,sans-serif;box-shadow:0 2px 10px rgba(0,0,0,.25);display:flex;gap:6px;align-items:center;flex-wrap:wrap;max-width:calc(100% - 16px)';
    var opts = '<option value="me">Me (my own account)</option>' + info.roles.map(function (r) { return '<option value="' + r.key + '">' + esc(r.label) + '</option>'; }).join('');
    bar.innerHTML = '<span>🧪 Test as</span><select id="taRole" style="font:inherit;padding:2px 4px;border-radius:6px">' + opts + '</select>' +
      '<select id="taTeam" style="font:inherit;padding:2px 4px;border-radius:6px;max-width:170px" hidden>' + (info.teams || []).map(function (t) { return '<option value="' + esc(t.id) + '">' + esc(t.name) + '</option>'; }).join('') + '</select>' +
      '<span id="taMsg" style="font-weight:400"></span>';
    document.body.appendChild(bar);
    var role = document.getElementById('taRole'), team = document.getElementById('taTeam'), msg = document.getElementById('taMsg');
    role.value = st.role; if (st.team) team.value = st.team; team.hidden = st.role !== 'tc';
    function go() {
      var r = role.value; team.hidden = r !== 'tc';
      if (r === 'me') { var o = get(ORIG); if (o) set(KEY, o); else del(KEY); del(ORIG); del(STATE); location.reload(); return; }
      if (!get(STATE) || get(STATE).role === 'me') { var cur = get(KEY); if (cur) set(ORIG, cur); else del(ORIG); }   // keep your own sign-in to come back to
      if (r === 'guest') { del(KEY); set(STATE, { role: 'guest' }); location.reload(); return; }
      var orig = get(ORIG), headers = { 'Content-Type': 'application/json' };
      if (orig && orig.token) headers.Authorization = 'Bearer ' + orig.token;
      msg.textContent = '…';
      fetch(base() + '/api/test/as', { method: 'POST', headers: headers, body: JSON.stringify({ role: r, team: team.value }) }).then(function (x) {
        return x.json().then(function (j) { if (!x.ok) throw new Error(j.error || 'Couldn’t switch'); return j; });
      }).then(function (j) {
        set(KEY, { token: j.token, user: j.user, contact: j.contact || null, exp: j.exp - 60000, provider: 'test-as' });
        set(STATE, { role: r, team: j.team || null }); location.reload();
      }).catch(function (e) { msg.textContent = e.message; role.value = st.role; });
    }
    role.onchange = go; team.onchange = go;
  }).catch(function () { /* not a test server */ });
})();
