/* Bloom Planner: simple password screen.
   A front door only: it stops casual forwarding of the link. It is not strong security. */
(function () {
  var C = window.BLOOM_GATE;
  if (!C || !C.hash) return;                       // no password set: app opens normally
  var KEY = 'bloom.gate.' + C.hash.slice(0, 16);   // changing the password changes the key, so everyone is asked again
  try { if (localStorage.getItem(KEY) === '1') return; } catch (e) { }

  var st = document.createElement('style');
  st.id = 'gatecss';
  st.textContent = 'body>*:not(#gate){visibility:hidden!important}';
  document.head.appendChild(st);

  function hex(b) { return Array.prototype.map.call(new Uint8Array(b), function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); }
  function derive(pw) {
    var enc = new TextEncoder();
    return crypto.subtle.importKey('raw', enc.encode(pw.normalize('NFKC')), 'PBKDF2', false, ['deriveBits'])
      .then(function (k) { return crypto.subtle.deriveBits({ name: 'PBKDF2', salt: enc.encode(C.salt), iterations: C.iter, hash: 'SHA-256' }, k, 256); })
      .then(hex);
  }
  window.__bloomDerive = derive;

  function open() {
    var g = document.createElement('div');
    g.id = 'gate';
    g.style.cssText = 'position:fixed;inset:0;z-index:2147483000;background:#FBF4E6;display:flex;align-items:center;justify-content:center;padding:20px;font-family:"DM Sans",system-ui,sans-serif;color:#3a1a24';
    g.innerHTML =
      '<form id="gf" style="background:#FFFBF2;border:2px solid #7A0C2B;border-radius:16px;padding:22px;width:100%;max-width:380px;text-align:center">' +
      '<svg width="64" height="64" viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" rx="22" fill="#7A0C2B"/><g fill="#BBD5F0" transform="translate(18 17) scale(.64)"><circle cx="50" cy="24" r="22"/><circle cx="76" cy="43" r="22"/><circle cx="66" cy="74" r="22"/><circle cx="34" cy="74" r="22"/><circle cx="24" cy="43" r="22"/></g><circle cx="50" cy="45" r="6" fill="#7A0C2B"/></svg>' +
      '<h1 style="font:900 26px \'League Spartan\',sans-serif;text-transform:uppercase;color:#7A0C2B;margin:10px 0 4px">Bloom Planner</h1>' +
      '<p style="margin:0 0 16px;color:#8a6a74">Enter your password to open the planner.</p>' +
      '<input id="gp" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Password" style="width:100%;font:inherit;font-size:16px;border:1.5px solid #e9d9d0;border-radius:10px;padding:12px;background:#fff;color:#3a1a24;margin-bottom:8px">' +
      '<p id="gm" style="min-height:20px;margin:0 0 8px;font-size:13px;color:#7A0C2B"></p>' +
      '<button id="gb" style="width:100%;min-height:46px;border:0;border-radius:999px;background:#7A0C2B;color:#fff;font:700 16px inherit;font-family:inherit;cursor:pointer">Open</button>' +
      '<p style="margin:14px 0 0;font-size:12px;color:#8a6a74">Your planner is saved only on this device.</p></form>';
    document.body.appendChild(g);
    var f = g.querySelector('#gf'), inp = g.querySelector('#gp'), msg = g.querySelector('#gm'), btn = g.querySelector('#gb'), fails = 0;
    if (!window.crypto || !crypto.subtle) { msg.textContent = 'This page needs a secure (https) connection to check the password.'; btn.disabled = true; return; }
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      if (btn.disabled || !inp.value) return;
      btn.disabled = true; msg.textContent = 'Checking…';
      derive(inp.value).then(function (h) {
        if (h === C.hash) {
          try { localStorage.setItem(KEY, '1'); } catch (e) { }
          var s = document.getElementById('gatecss'); if (s) s.remove();
          g.remove();
          window.dispatchEvent(new Event('resize'));
          return;
        }
        fails++;
        var wait = fails < 3 ? 0 : Math.min(30, 3 * (fails - 2));
        msg.textContent = 'That password is not right.' + (wait ? ' Try again in ' + wait + 's.' : '');
        inp.select();
        setTimeout(function () { btn.disabled = false; }, wait * 1000);
      }).catch(function () { msg.textContent = 'Could not check the password. Please try again.'; btn.disabled = false; });
    });
    inp.focus();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', open); else open();
})();
