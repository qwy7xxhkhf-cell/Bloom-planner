/* Bloom Planner: private sync with a sync code. No accounts.
   The planner is encrypted on the device with a key made from the code. The server only ever stores locked text. */
(function () {
  'use strict';
  var CFG = window.BLOOM_SYNC || {};
  if (!CFG.url || !CFG.key) return;                                   // not set up: the sync card stays hidden
  var K = { code: 'planner2027.synccode', ver: 'planner2027.syncver', phver: 'planner2027.syncphver', phhash: 'planner2027.syncphhash', dirty: 'planner2027.syncdirty' };
  var SKIP = ['ui', 'sync', 'ph', 'img'];                              // device-only; photo walls travel in their own part
  var ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';                      // no I, O, 0 or 1
  var enabled = false, D = null, busy = false, again = false, timer = null, applying = false, msg = '', mode = '', newCode = '', showCode = false;
  var TEST = window.__BLOOM_TEST || null;

  /* ---------- small helpers ---------- */
  var ls = function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } };
  var lset = function (k, v) { try { localStorage.setItem(k, v); } catch (e) { } };
  var ldel = function (k) { try { localStorage.removeItem(k); } catch (e) { } };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var hex = function (u) { return Array.prototype.map.call(u, function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); };
  var b64 = function (u) { var t = ''; for (var i = 0; i < u.length; i += 0x8000) t += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(t); };
  var unb64 = function (t) { return Uint8Array.from(atob(t), function (c) { return c.charCodeAt(0); }); };
  function h53(str) { var h1 = 0xdeadbeef, h2 = 0x41c6ce57; for (var i = 0; i < str.length; i++) { var c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); } h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909); h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909); return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36); }
  function fmtT(d) { return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); }

  /* ---------- sync code (16 characters, the last one is a typo check) ---------- */
  function check(s) { var t = 0; for (var i = 0; i < s.length; i++) t += (ALPHA.indexOf(s[i]) + 1) * (2 * i + 3); return ALPHA[t % 32]; }
  function genCode() { var a = new Uint8Array(15); crypto.getRandomValues(a); var s = ''; for (var i = 0; i < 15; i++) s += ALPHA[a[i] % 32]; return s + check(s); }
  function normCode(x) { return String(x || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
  function validCode(c) { if (c.length !== 16) return false; for (var i = 0; i < 16; i++) if (ALPHA.indexOf(c[i]) < 0) return false; return check(c.slice(0, 15)) === c[15]; }
  var pretty = function (c) { return c.match(/.{1,4}/g).join('-'); };

  /* ---------- crypto ---------- */
  async function derive(code) {
    var enc = new TextEncoder();
    var km = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveBits']);
    var bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: enc.encode('bloom-planner/sync/v1'), iterations: 200000, hash: 'SHA-256' }, km, 512));
    var key = await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']);
    return { key: key, id: hex(bits.slice(32, 48)), token: hex(bits.slice(48, 64)) };
  }
  async function gz(u, c) { var s = new (c ? CompressionStream : DecompressionStream)('gzip'), w = s.writable.getWriter(); w.write(u); w.close(); return new Uint8Array(await new Response(s.readable).arrayBuffer()); }
  async function seal(plain) {
    var body = new TextEncoder().encode(plain), flag = 0;
    if (window.CompressionStream) { try { body = await gz(body, true); flag = 1; } catch (e) { body = new TextEncoder().encode(plain); flag = 0; } }
    var pt = new Uint8Array(body.length + 1); pt[0] = flag; pt.set(body, 1);
    var iv = crypto.getRandomValues(new Uint8Array(12));
    var ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, D.key, pt));
    var o = new Uint8Array(12 + ct.length); o.set(iv); o.set(ct, 12); return b64(o);
  }
  async function unseal(t) {
    try {
      var u = unb64(t), pt = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.slice(0, 12) }, D.key, u.slice(12))), b = pt.slice(1);
      if (pt[0] === 1) b = await gz(b, false);
      return new TextDecoder().decode(b);
    } catch (e) { return null; }
  }

  /* ---------- server (plain fetch to Supabase RPC functions, no library) ---------- */
  function rpc(fn, args) {
    var h = { 'Content-Type': 'application/json', apikey: CFG.key };
    if (String(CFG.key).indexOf('eyJ') === 0) h.Authorization = 'Bearer ' + CFG.key;
    return fetch(String(CFG.url).replace(/\/+$/, '') + '/rest/v1/rpc/' + fn, { method: 'POST', headers: h, body: JSON.stringify(args) }).then(function (r) {
      return r.text().then(function (t) {
        var j = null; try { j = t ? JSON.parse(t) : null; } catch (e) { }
        if (!r.ok) { var e = new Error((j && (j.message || j.hint)) || ('HTTP ' + r.status)); e.status = r.status; throw e; }
        return j;
      });
    });
  }
  var buildCore = function () { var o = {}; Object.keys(S).forEach(function (k) { if (SKIP.indexOf(k) < 0) o[k] = S[k]; }); return o; };
  async function putPart(part, obj, expected) { return rpc('sync_put', { p_id: D.id, p_part: part, p_token: D.token, p_data: await seal(JSON.stringify(obj)), p_expected: expected }); }
  async function getPart(part) {
    var r = await rpc('sync_get', { p_id: D.id, p_part: part });
    if (!r || !r.length) return null;
    var plain = await unseal(r[0].data); if (plain == null) throw new Error('Could not open the saved copy');
    return { obj: JSON.parse(plain), version: r[0].version };
  }
  async function putAll(expected) {
    var v = await putPart('core', buildCore(), expected);
    var phObj = { ph: S.ph || {}, img: S.img || {} }, hh = h53(JSON.stringify(phObj));
    if (hh !== ls(K.phhash)) { var pv = await putPart('photos', phObj, null); lset(K.phver, pv); lset(K.phhash, hh); }
    lset(K.ver, v); ldel(K.dirty);
  }
  async function applyRemote(phMeta) {
    var c = await getPart('core'); if (!c) throw new Error('The cloud copy is missing');
    var phObj = null;
    if (phMeta && String(phMeta.version) !== ls(K.phver)) { var p = await getPart('photos'); if (p) { phObj = p.obj; lset(K.phver, p.version); } }
    var keep = { ui: S.ui, sync: S.sync };
    S = Object.assign({}, c.obj, { ph: phObj ? (phObj.ph || {}) : (S.ph || {}), img: phObj ? (phObj.img || {}) : (S.img || {}) }, keep);
    lset(K.phhash, h53(JSON.stringify({ ph: S.ph, img: S.img })));
    lset(K.ver, c.version); ldel(K.dirty);
    try { lset(KEY, JSON.stringify(S)); } catch (e) { }
    applying = true; try { render(); } finally { applying = false; }
  }

  /* ---------- the sync cycle ---------- */
  async function cycle() {
    if (!enabled || !D) return;
    if (busy) { again = true; return; }
    busy = true; again = false; msg = 'Syncing…'; stat();
    try {
      var meta = await rpc('sync_meta', { p_id: D.id }) || [];
      var core = meta.filter(function (m) { return m.part === 'core'; })[0], ph = meta.filter(function (m) { return m.part === 'photos'; })[0];
      var dirty = ls(K.dirty) === '1', lv = +(ls(K.ver) || 0);
      if (!core) { await putAll(0); }
      else if (core.version > lv) {
        if (dirty) { busy = false; conflict(core, ph); return; }
        await applyRemote(ph);
      } else if (dirty) { await putAll(lv); }
      msg = 'Synced ' + fmtT(new Date());
    } catch (e) {
      if (e.message === 'conflict') { busy = false; msg = ''; setTimeout(cycle, 300); return; }
      msg = e.message === 'Failed to fetch' ? 'Offline. Changes are saved on this device and will sync later.' : 'Not synced yet: ' + e.message;
      if (ls(K.dirty) === '1') { clearTimeout(timer); timer = setTimeout(cycle, 30000); }
    }
    busy = false; stat(); if (again) setTimeout(cycle, 500);
  }
  function conflict(core, ph) {
    msg = 'Choose which copy to keep';
    ask('Two versions found', 'This device has changes that are not synced yet, and another device saved newer changes. The one you do not choose is replaced.', [
      ['Use the other device\'s copy', function () { run(function () { return applyRemote(ph); }); }],
      ['Keep this device\'s copy', function () { run(function () { return putAll(core.version); }); }, true]]);
    render();
  }
  function run(fn) { busy = true; msg = 'Syncing…'; stat(); fn().then(function () { msg = 'Synced ' + fmtT(new Date()); }).catch(function (e) { msg = 'Not synced yet: ' + e.message; }).then(function () { busy = false; stat(); }); }

  window.syncDirty = function () {                                     // the planner calls this after every save()
    if (!enabled || applying) return;
    lset(K.dirty, '1'); msg = 'Waiting to sync…'; stat();
    clearTimeout(timer); timer = setTimeout(cycle, 3000);
  };
  document.addEventListener('visibilitychange', function () { if (!document.hidden && enabled) cycle(); });
  window.addEventListener('online', function () { if (enabled) cycle(); });
  setInterval(function () { if (enabled && !document.hidden && ls(K.dirty) !== '1') cycle(); }, 90000);

  /* ---------- turning sync on / off ---------- */
  async function turnOn(code, existing) {
    D = await derive(code); lset(K.code, code); enabled = true;
    if (!existing) { lset(K.dirty, '1'); ldel(K.ver); ldel(K.phver); ldel(K.phhash); cycle(); return ''; }
    var meta = await rpc('sync_meta', { p_id: D.id }) || [];
    var core = meta.filter(function (m) { return m.part === 'core'; })[0], ph = meta.filter(function (m) { return m.part === 'photos'; })[0];
    if (!core) { enabled = false; D = null; ldel(K.code); return 'No planner found for that code. Check every character, or create a new code on your other device first.'; }
    ldel(K.ver); ldel(K.phver); ldel(K.phhash); ldel(K.dirty);
    var hadLocal = typeof FIRSTRUN !== 'undefined' && !FIRSTRUN;
    if (!hadLocal) { await applyRemote(ph); msg = 'Synced ' + fmtT(new Date()); return ''; }
    ask('Two versions found', 'This device already has a planner, and the code you typed has one saved in the cloud. The one you do not choose is replaced.', [
      ['Use the cloud copy', function () { run(function () { return applyRemote(ph); }); }],
      ['Keep this device\'s copy', function () { run(function () { return putAll(core.version); }); }, true]]);
    return '';
  }
  function turnOff() { enabled = false; D = null; clearTimeout(timer); [K.code, K.ver, K.phver, K.phhash, K.dirty].forEach(ldel); mode = ''; showCode = false; msg = ''; }

  /* ---------- settings card ---------- */
  var stat = function () { var e = document.querySelector('#bs-msg'); if (e) e.textContent = msg; };
  function ask(title, text, buttons) {
    if (TEST && TEST.ask) return TEST.ask(title, text, buttons);
    var m = document.getElementById('syncmodal'); if (m) m.remove();
    m = document.createElement('div'); m.id = 'syncmodal';
    m.style.cssText = 'position:fixed;inset:0;z-index:2147482000;background:rgba(40,10,20,.5);display:flex;align-items:center;justify-content:center;padding:20px';
    m.innerHTML = '<div class="card" style="max-width:380px;width:100%"><h2>' + esc(title) + '</h2><p style="font-size:14px;margin:0 0 14px">' + esc(text) + '</p><div class="bsb"></div></div>';
    buttons.forEach(function (b) { var el = document.createElement('button'); el.className = 'btn' + (b[2] ? ' ghost' : ''); el.style.cssText = 'width:100%;margin-bottom:8px'; el.textContent = b[0]; el.onclick = function () { m.remove(); b[1](); }; m.querySelector('.bsb').appendChild(el); });
    document.body.appendChild(m);
  }
  function card() {
    var intro = '<p class=mut style="margin:0 0 12px;font-size:13px">Use the same planner on your phone, tablet and computer. No account needed. Your planner is locked with a sync code before it leaves this device, so nobody else can read it, including the person who made this planner.</p>';
    var foot = '<p class=mut style="font-size:12px;margin:12px 0 0">If you lose the code, the cloud copy cannot be recovered. Your planner on each device stays as it is.</p>';
    var inner;
    if (enabled) {
      var c = ls(K.code) || '';
      inner = '<p style="margin:0 0 4px"><b id="bs-msg">' + esc(msg || 'Sync is on') + '</b></p>' +
        '<div class=row style="margin:10px 0;flex-wrap:wrap"><span style="font:700 18px ui-monospace,Menlo,monospace;letter-spacing:.06em">' + (showCode ? esc(pretty(c)) : '••••-••••-••••-••••') + '</span><button class="btn sm ghost" data-act=bsshow>' + (showCode ? 'Hide' : 'Show my code') + '</button>' + (showCode ? '<button class="btn sm ghost" data-act=bscopy>Copy</button>' : '') + '</div>' +
        '<div class=row style="flex-wrap:wrap"><button class=btn data-act=bsnow>Sync now</button><button class="btn ghost" data-act=bsoff>Turn off on this device</button></div>' +
        (mode === 'del' ? '<div class="alert warn" style="margin:12px 0 0"><b>Delete the cloud copy?</b> Other devices stop syncing. This device keeps its planner.<div class=row style="margin-top:8px"><button class=btn data-act=bsdel2>Yes, delete it</button><button class="btn ghost" data-act=bsno>Cancel</button></div></div>' : '<p style="margin:12px 0 0"><button class=x style="font-size:13px;text-decoration:underline" data-act=bsdel>Delete my cloud copy</button></p>') +
        '<p class=mut style="font-size:12px;margin:12px 0 0">On your other device: open the planner, go to Settings, choose “I already have a code” and type it in.</p>';
    } else if (mode === 'new') {
      inner = '<p style="margin:0 0 8px"><b>Your sync code</b></p><div style="font:700 22px ui-monospace,Menlo,monospace;letter-spacing:.08em;margin:4px 0 10px;word-break:break-all">' + esc(pretty(newCode)) + '</div>' +
        '<div class=row style="flex-wrap:wrap;margin-bottom:10px"><button class="btn sm ghost" data-act=bscopynew>Copy</button></div>' +
        '<div class="alert warn" style="margin:0 0 12px"><b>Write this code down now.</b> It is the only way to open your planner on another device. We cannot recover it.</div>' +
        '<div class=row style="flex-wrap:wrap"><button class=btn data-act=bsconfirm>I have saved my code</button><button class="btn ghost" data-act=bsno>Cancel</button></div>';
    } else if (mode === 'join') {
      inner = '<p style="margin:0 0 8px">Type the sync code from your other device.</p><input type=text id=bs-code placeholder="XXXX-XXXX-XXXX-XXXX" autocomplete=off autocapitalize=characters spellcheck=false style="font-family:ui-monospace,Menlo,monospace;letter-spacing:.06em"><p id=bs-msg class=mut style="font-size:13px;min-height:18px;margin:8px 0">' + esc(msg) + '</p>' +
        '<div class=row style="flex-wrap:wrap"><button class=btn data-act=bsconnect>Connect</button><button class="btn ghost" data-act=bsno>Cancel</button></div>';
    } else {
      inner = intro + '<div class=row style="flex-wrap:wrap"><button class=btn data-act=bsnew>Turn on sync</button><button class="btn ghost" data-act=bsjoin>I already have a code</button></div>' + (msg ? '<p class=mut id=bs-msg style="font-size:13px;margin:10px 0 0">' + esc(msg) + '</p>' : '');
    }
    return '<div class=card style="margin-bottom:16px"><h2>Sync across devices</h2>' + inner + (enabled || mode ? foot : '') + '</div>';
  }
  var f0 = P.settings.fn; P.settings.fn = function () { return card() + f0(); };

  var A = {
    bsnew: function () { if (!window.crypto || !crypto.subtle) { msg = 'Sync needs a secure (https) page.'; render(); return; } newCode = genCode(); mode = 'new'; render(); },
    bsjoin: function () { mode = 'join'; msg = ''; render(); },
    bsno: function () { mode = ''; newCode = ''; msg = ''; render(); },
    bsconfirm: function () { var c = newCode; newCode = ''; mode = ''; turnOn(c, false).then(function () { render(); }).catch(function (e) { msg = e.message; render(); }); },
    bsconnect: function () {
      var c = normCode((document.getElementById('bs-code') || {}).value);
      if (!validCode(c)) { msg = 'That code does not look right. Check each character. The letters I and O and the numbers 0 and 1 are never used.'; stat(); return; }
      msg = 'Connecting…'; stat();
      turnOn(c, true).then(function (err) { if (err) { msg = err; stat(); } else { mode = ''; render(); } }).catch(function (e) { enabled = false; ldel(K.code); msg = e.message === 'Failed to fetch' ? 'Could not reach the sync server. Check your connection.' : e.message; stat(); });
    },
    bsnow: function () { lset(K.dirty, '1'); cycle(); },
    bsshow: function () { showCode = !showCode; render(); },
    bscopy: function () { try { navigator.clipboard.writeText(pretty(ls(K.code) || '')); if (typeof toast === 'function') toast('Code copied'); } catch (e) { } },
    bscopynew: function () { try { navigator.clipboard.writeText(pretty(newCode)); if (typeof toast === 'function') toast('Code copied'); } catch (e) { } },
    bsoff: function () { turnOff(); render(); },
    bsdel: function () { mode = 'del'; render(); },
    bsdel2: function () { var d = D; rpc('sync_delete', { p_id: d.id, p_token: d.token }).then(function () { turnOff(); if (typeof toast === 'function') toast('Cloud copy deleted'); render(); }).catch(function (e) { mode = ''; msg = e.message; render(); }); }
  };
  Object.keys(A).forEach(function (n) { act[n.toLowerCase()] = function (b) { A[n](b); return 2; }; });
  ['sfgo', 'reset2'].forEach(function (n) { var o = act[n]; if (o) act[n] = function () { if (enabled) lset(K.dirty, '1'); return o.apply(this, arguments); }; });

  /* ---------- start ---------- */
  if (TEST) TEST.api = { cycle: cycle, derive: derive, genCode: genCode, validCode: validCode, normCode: normCode, turnOn: turnOn, turnOff: turnOff, A: A, state: function () { return { enabled: enabled, msg: msg, busy: busy }; }, setMode: function (m) { mode = m; } };
  var saved = ls(K.code);
  if (saved && window.crypto && crypto.subtle) { derive(saved).then(function (d) { D = d; enabled = true; setTimeout(cycle, 800); }).catch(function () { }); }
})();
