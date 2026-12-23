/* app.js — UI flow + glue between Net and the game engine (Game) + modes. */
(function () {
  'use strict';

  var MODE = /[?&]debug=1/.test(location.search) ? 'debug' : 'ar';
  var LAPS = 3, GTYPE = 'race';
  var $ = function (id) { return document.getElementById(id); };
  var built = false, raceStart = 0, rafId = 0, resultsShown = false;

  function show(id) { ['home', 'lobby', 'hud'].forEach(function (s) { $(s).classList.toggle('on', s === id); }); }
  function toast(m, ms) { var t = $('toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove('on'); }, ms || 1500); }
  function bigcount(v) {
    var el = $('count');
    if (v === 0) { el.textContent = 'GİT!'; el.classList.add('on'); setTimeout(function () { el.classList.remove('on'); }, 700); }
    else { el.textContent = v; el.classList.add('on'); el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
  }
  function esc(s) { return (s || '').replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); }

  // ---------- Net ----------
  Net.init();
  Net.on({
    ready: function (info) {
      ensureScene();
      $('roomcode').textContent = info.code;
      $('hostctrls').style.display = info.host ? 'flex' : 'none';
      $('waithost').style.display = info.host ? 'none' : 'block';
      setPickerEnabled(info.host);
      show('lobby');
    },
    roster: function (list) { Game.setPlayers(list, Net.myId); renderRoster(list); },
    data: onNet,
    join: function (p) { toast(p.name + ' katıldı'); },
    leave: function (p) { toast(p.name + ' ayrıldı'); },
    error: function (m) { toast(m, 2600); setBusy(false); },
    closed: function () { toast('Bağlantı kapandı', 2600); }
  });

  function onNet(msg) {
    if (!msg || !msg.t) return;
    switch (msg.t) {
      case 'gametype': setGame(msg.g, false); break;
      case 'startrace': LAPS = msg.laps || LAPS; setGame(msg.g || GTYPE, false); Game.setPlayers(msg.players || Net.list(), Net.myId); startStage(); Game.beginCountdown(LAPS); break;
      case 'reset': backToLobby(); break;
      default: Game.onMsg(msg);
    }
  }

  // ---------- scene ----------
  function ensureScene() {
    if (built) return; built = true;
    Game.gameType = GTYPE;
    Game.build(MODE);
    Game.onLocal = function (o) { Net.send(o); };
    Game.onEvent = onGameEvent;
    if (MODE === 'ar') watchCamera();
  }

  // The #1 confusion on real phones is a black screen = the camera never showed.
  // Instead of leaving it mysterious, tell the user what to do; once AR.js's
  // <video> is actually playing, clear the note and let the game run.
  function camnote(html, withReload) {
    var n = $('camnote'); if (!n) return;
    n.innerHTML = html + (withReload ? '<br><button id="camreload">Yenile</button>' : '');
    n.classList.add('on'); var r = $('camreload'); if (r) r.onclick = function () { location.reload(); };
  }
  function hideCamnote() { var n = $('camnote'); if (n) n.classList.remove('on'); }
  function watchCamera() {
    camnote('📷 <b>Kamera başlatılıyor…</b>\nİzin sorulursa “İzin ver”e dokun.');
    var t0 = Date.now();
    var iv = setInterval(function () {
      var v = document.getElementById('arjs-video');
      if (v && v.readyState >= 2 && v.videoWidth > 0) { clearInterval(iv); hideCamnote(); }
      else if (Date.now() - t0 > 8000) { clearInterval(iv); diagnoseCamera(); }
    }, 400);
  }
  // When AR.js never shows video, probe the camera ourselves to surface the real reason.
  function diagnoseCamera() {
    var h = location.hostname, secure = location.protocol === 'https:' || h === 'localhost' || h === '127.0.0.1';
    if (!secure) { camnote('📷 <b>Sayfa HTTPS değil.</b>\nKamera yalnız https:// adreste açılır.', true); return; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { camnote('📷 <b>Tarayıcı kamerayı desteklemiyor.</b>\niPhone’da Safari, Android’da Chrome dene.', true); return; }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
      .then(function (s) { s.getTracks().forEach(function (t) { t.stop(); }); camnote('📷 <b>Kamera izni VAR, görüntü gelmedi.</b>\nSayfayı yenile. Sürerse bana bunu söyle.', true); })
      .catch(function (e) { camnote('📷 <b>Kamera açılamadı</b> (' + e.name + ')\n' + camHint(e.name), true); });
  }
  function camHint(n) {
    if (n === 'NotAllowedError' || n === 'SecurityError') return 'İzin reddedilmiş. iPhone: Ayarlar → Safari → Kamera → “Sor/İzin ver”. Android: adres çubuğundaki 🔒 → İzinler → Kamera → İzin ver. Sonra sayfayı yenile.';
    if (n === 'NotFoundError' || n === 'OverconstrainedError') return 'Arka kamera bulunamadı. Başka tarayıcı/cihaz dene.';
    if (n === 'NotReadableError') return 'Kamera başka uygulamada açık. Kamerayı kullanan uygulamaları kapat ve yenile.';
    return 'Sayfayı yenile ve izin ver. Sürerse bana hata adını (' + n + ') söyle.';
  }

  function onGameEvent(type, data) {
    if (type === 'count') bigcount(data);
    else if (type === 'go') { raceStart = performance.now(); resultsShown = false; FX.banner('BAŞLA!', '', '#34c759'); loop(); }
    else if (type === 'lap') { var l = data.lap + 1; if (l >= LAPS) FX.banner('SON TUR!', '', '#ff3b30'); else FX.banner('TUR ' + l + '/' + LAPS); }
    else if (type === 'finish') { if (data.id === Net.myId) FX.banner('BİTİRDİN! 🏁', '', '#34c759'); }
    else if (type === 'pickup') { if (data.id === Net.myId) FX.popup('+1 ⭐'); }
    else if (type === 'hit') FX.popup('+1 💀', '#ff5a4d');
    else if (type === 'died') { FX.flash('rgba(255,55,55,.42)'); FX.shake(9); FX.banner('VURULDUN!', '', '#ff3b30'); }
    else if (type === 'hurt') { FX.flash('rgba(255,55,55,.26)'); FX.shake(5); FX.popup('-34', '#ff5a4d'); }
    else if (type === 'out') { if (data.id === Net.myId) { FX.flash('rgba(255,140,40,.4)'); FX.shake(9); FX.banner('DÜŞTÜN! 💥', '', '#ff9f0a'); } }
    else if (type === 'boost') { FX.flash('rgba(60,170,255,.22)'); FX.popup('BOOST!', '#39b6ff'); }
    else if (type === 'crash') { if (data && data.me) FX.shake(5); }
    else if (type === 'marker') $('markerhint').style.display = data ? 'none' : 'flex';
  }

  // ---------- game picker ----------
  function setPickerEnabled(host) { $('gamepick').classList.toggle('locked', !host); }
  function setGame(g, broadcast) {
    if (!g) return; GTYPE = g;
    [].forEach.call(document.querySelectorAll('.gp'), function (b) { b.classList.toggle('sel', b.dataset.g === g); });
    $('laprow').style.display = (g === 'race') ? 'flex' : 'none';
    if (built) Game.setGameType(g);
    if (broadcast) Net.send({ t: 'gametype', g: g });
  }
  [].forEach.call(document.querySelectorAll('.gp'), function (b) {
    b.addEventListener('click', function () { if (!Net.isHost) return; setGame(b.dataset.g, true); });
  });

  // ---------- lobby ----------
  function renderRoster(list) {
    var box = $('players'); box.innerHTML = '';
    list.forEach(function (p) {
      var d = document.createElement('div'); d.className = 'pl';
      d.innerHTML = '<span class="dot" style="background:' + p.color + '"></span><span>' + esc(p.name) +
        (p.host ? ' <b>(host)</b>' : '') + (p.id === Net.myId ? ' <i>(sen)</i>' : '') + '</span>';
      box.appendChild(d);
    });
    $('pcount').textContent = list.length + '/' + Net.MAX_PLAYERS;
    if ($('startbtn')) $('startbtn').disabled = list.length < 1;
  }

  function startStage() { show('hud'); $('markerhint').style.display = (MODE === 'ar') ? 'flex' : 'none'; resultsShown = false; hideResults(); updateFireBtn(); }
  function backToLobby() { cancelAnimationFrame(rafId); Game.reset(); show('lobby'); hideResults(); resultsShown = false; }

  function updateFireBtn() {
    var lbl = Game.actionLabel ? Game.actionLabel() : null;
    var f = $('fire'); if (!f) return;
    if (lbl) { f.style.display = 'flex'; f.textContent = lbl; } else { f.style.display = 'none'; }
    var ch = $('crosshair'); if (ch) ch.style.display = (GTYPE === 'fps') ? 'flex' : 'none';
    var mm = $('minimap'); if (mm) mm.style.display = (GTYPE === 'fps') ? 'none' : 'block';
  }

  // ---------- play loop ----------
  function loop() {
    cancelAnimationFrame(rafId);
    updateFireBtn();
    (function frame() {
      var sec = (performance.now() - raceStart) / 1000; Game.setClock(sec);
      var local = Game.cars[Net.myId];
      var hud = Game.cur().hud(local) || [];
      for (var i = 0; i < 4; i++) {
        var vv = $('s' + i + 'v'), ll = $('s' + i + 'l');
        if (hud[i]) { vv.textContent = hud[i].v; ll.textContent = hud[i].l; $('s' + i + 'v').parentNode.style.visibility = 'visible'; }
        else { if (i === 3) $('s3').style.visibility = 'hidden'; else vv.parentNode.style.visibility = 'hidden'; }
      }
      renderMini(Game.standings());
      drawMinimap();
      if (!resultsShown && Game.state === 'playing' && Game.over()) showResults();
      rafId = requestAnimationFrame(frame);
    })();
  }

  function renderMini(st) {
    var box = $('mini'); if (!box) return;
    box.innerHTML = st.map(function (p, i) {
      return '<div class="mrow' + (p.me ? ' me' : '') + '"><span>' + (i + 1) + '</span>' +
        '<span class="dot" style="background:' + p.color + '"></span><span class="nm">' + esc(p.name) + '</span>' +
        '<span class="lp">' + (p.label || '') + '</span></div>';
    }).join('');
  }

  // Top-down radar of the current arena + all cars. One indicator that reads
  // position/standing for every mode, drawn from the same st coords the sim uses.
  var MHR = 1.95;
  function drawMinimap() {
    var cv = $('minimap'); if (!cv) return; var g = cv.getContext('2d'), W = cv.width, H = cv.height;
    g.clearRect(0, 0, W, H);
    function P(x, z) { return [(x / (2 * MHR) + 0.5) * W, (z / (2 * MHR) + 0.5) * H]; }
    var m = Game.cur(), gt = m.getTrack && m.getTrack();
    if (GTYPE === 'race' && gt) {
      g.lineJoin = 'round'; g.strokeStyle = 'rgba(255,255,255,.28)'; g.lineWidth = W * 0.14;
      g.beginPath(); gt.samples.forEach(function (p, i) { var c = P(p.x, p.z); i ? g.lineTo(c[0], c[1]) : g.moveTo(c[0], c[1]); }); g.closePath(); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 1; g.setLineDash([3, 4]); g.stroke(); g.setLineDash([]);
    } else {
      var R = { collect: 1.5, arena: 1.6, sumo: (m._r || 1.5), snake: 1.6 }[GTYPE] || 1.6;
      var c0 = P(0, 0), r = (R / (2 * MHR)) * W;
      g.strokeStyle = 'rgba(255,255,255,.4)'; g.lineWidth = 2; g.beginPath(); g.arc(c0[0], c0[1], r, 0, 6.283); g.stroke();
    }
    if (GTYPE === 'collect' && m._coins) m._coins.forEach(function (cn) { var c = P(cn.x, cn.z); g.fillStyle = '#ffd60a'; g.beginPath(); g.arc(c[0], c[1], 2.4, 0, 6.283); g.fill(); });
    Game.eachCar(function (c) { if (c.st.x == null) return; var me = c.id === Net.myId, p = P(c.st.x, c.st.z); g.fillStyle = c.color; g.beginPath(); g.arc(p[0], p[1], me ? 4.5 : 3, 0, 6.283); g.fill(); if (me) { g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.stroke(); } });
  }

  function showResults() {
    resultsShown = true; Game.state = 'done'; cancelAnimationFrame(rafId);
    var m = Game.cur();
    $('restitle').textContent = (m.icon || '🏁') + ' ' + m.name + ' — Sonuçlar';
    var st = Game.standings(), box = $('resrows'); box.innerHTML = '';
    st.forEach(function (p, i) {
      var medal = ['🥇', '🥈', '🥉'][i] || (i + 1 + '.');
      var row = document.createElement('div'); row.className = 'resrow' + (p.me ? ' me' : '');
      row.innerHTML = '<span class="pl-pos">' + medal + '</span><span class="dot" style="background:' + p.color + '"></span>' +
        '<span class="nm">' + esc(p.name) + '</span><span class="tm">' + (p.label || '') + '</span>';
      box.appendChild(row);
    });
    $('results').classList.add('on');
    $('rematch').style.display = Net.isHost ? 'inline-block' : 'none';
  }
  function hideResults() { $('results').classList.remove('on'); }

  // ---------- controls ----------
  function bindHold(el, on, off) {
    if (!el) return; var active = false;
    function dn(e) { e.preventDefault(); active = true; on(); }
    function up() { if (!active) return; active = false; off(); }
    el.addEventListener('touchstart', dn, { passive: false }); el.addEventListener('touchend', up); el.addEventListener('touchcancel', up);
    el.addEventListener('mousedown', dn); window.addEventListener('mouseup', up);
  }
  bindHold($('left'), function () { Game.setSteer(-1); }, function () { Game.setSteer(0); });
  bindHold($('right'), function () { Game.setSteer(1); }, function () { Game.setSteer(0); });
  (function () {
    var f = $('fire'); if (!f) return;
    function dn(e) { e.preventDefault(); Game.pressAction(true); }
    function up() { Game.pressAction(false); }
    f.addEventListener('touchstart', dn, { passive: false }); f.addEventListener('touchend', up);
    f.addEventListener('mousedown', dn); window.addEventListener('mouseup', up);
  })();
  var keys = {};
  window.addEventListener('keydown', function (e) { keys[e.key] = true; ks(); if (e.key === ' ' || e.key === 'Shift') Game.pressAction(true); });
  window.addEventListener('keyup', function (e) { keys[e.key] = false; ks(); if (e.key === ' ' || e.key === 'Shift') Game.pressAction(false); });
  function ks() { var s = 0; if (keys['ArrowLeft'] || keys['a']) s -= 1; if (keys['ArrowRight'] || keys['d']) s += 1; Game.setSteer(s); }

  // ---------- home / lobby buttons ----------
  function setBusy(b) { $('home').classList.toggle('busy', b); }
  function nick() { return ($('nick').value || '').trim().slice(0, 12) || 'Oyuncu'; }
  $('createbtn').addEventListener('click', function () { setBusy(true); Net.host(nick()); });
  $('joinbtn').addEventListener('click', function () { var c = ($('joincode').value || '').toUpperCase().trim(); if (c.length < 3) { toast('Oda kodu gir'); return; } setBusy(true); Net.join(c, nick()); });
  var BOTPAL = ['#ff9f0a', '#bf5af2', '#5ac8fa', '#ff2d55', '#30d158', '#ffd60a'];
  function fullPlayers() {
    var reals = Net.list(), want = parseInt(($('botsel') || {}).value, 10) || 0;
    var list = reals.slice(), n = Math.min(want, Net.MAX_PLAYERS - reals.length);
    for (var i = 0; i < n; i++) list.push({ id: 'bot' + (i + 1), name: '🤖 Bot ' + (i + 1), color: BOTPAL[(reals.length + i) % BOTPAL.length], bot: true });
    return list;
  }
  $('startbtn') && $('startbtn').addEventListener('click', function () { Net.send({ t: 'startrace', laps: LAPS, g: GTYPE, players: fullPlayers() }); });
  $('rematch') && $('rematch').addEventListener('click', function () { Net.send({ t: 'reset' }); });
  $('leavebtn') && $('leavebtn').addEventListener('click', function () { location.reload(); });
  $('lapsel') && $('lapsel').addEventListener('change', function () { LAPS = parseInt(this.value, 10) || 3; });

  // debug quick solo
  if (MODE === 'debug' && /[?&]solo=1/.test(location.search)) {
    window.addEventListener('load', function () { $('nick').value = 'Debug'; setTimeout(function () { $('createbtn').click(); }, 300); });
  }
})();
