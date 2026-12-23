/* game.js — thin AR game ENGINE shared by every mode.
 *
 * Responsibilities: build the AR/debug scene (marker, floor, lights, assets),
 * manage car entities, hold control state, run the per-frame tick and hand it
 * to the active mode, route network messages to the mode, and expose helpers
 * (kart model, text, transforms, remote smoothing, a reusable spline-track
 * sampler). All actual gameplay lives in js/modes.js.
 *
 * Coordinates are MARKER-LOCAL units (1 unit ≈ marker width); everything is a
 * child of the marker, so AR.js anchors it and all phones share one world.
 */
(function () {
  'use strict';

  var EXT = 4.0; // texture / floor plane world extent (±2 units)

  var Game = {
    mode: 'ar',            // 'ar' | 'debug' (render mode)
    gameType: 'race',      // which game module is active
    modes: {},             // registered by modes.js
    totalLaps: 3, laps: 3,
    localId: null,
    cars: {},              // id -> {id, el, color, name, st, remote, target}
    state: 'lobby',        // lobby | countdown | playing | done
    onLocal: null, onEvent: null,
    _players: [], _scene: null, _root: null, _assets: null,
    _markerVisible: false, _lastSend: 0, _clock: 0,
    _steer: 0, _gas: 1, _action: false, _actionEdge: false
  };
  function ev(t, d) { if (Game.onEvent) Game.onEvent(t, d); }
  Game.ev = ev;
  Game.cur = function () { return Game.modes[Game.gameType] || Game.modes.race; };
  Game.send = function (o) { if (Game.onLocal) Game.onLocal(o); };

  // ---------------- reusable spline-track sampler (used by race) -----------
  function catmull(p0, p1, p2, p3, t) {
    var t2 = t * t, t3 = t2 * t, o = [];
    for (var a = 0; a < 2; a++)
      o[a] = 0.5 * ((2 * p1[a]) + (-p0[a] + p2[a]) * t + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t2 + (-p0[a] + 3 * p1[a] - 3 * p2[a] + p3[a]) * t3);
    return o;
  }
  Game.makeTrack = function (ctrl, M) {
    M = M || 44; var S = [], n = ctrl.length, LEN = 0;
    for (var i = 0; i < n; i++) {
      var p0 = ctrl[(i - 1 + n) % n], p1 = ctrl[i], p2 = ctrl[(i + 1) % n], p3 = ctrl[(i + 2) % n];
      for (var j = 0; j < M; j++) { var q = catmull(p0, p1, p2, p3, j / M); S.push({ x: q[0], z: q[1] }); }
    }
    for (var k = 0; k < S.length; k++) {
      var a = S[k], b = S[(k + 1) % S.length]; a.s = LEN;
      var dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) || 1e-6;
      a.tx = dx / d; a.tz = dz / d; a.nx = -a.tz; a.nz = a.tx; LEN += d;
    }
    return {
      samples: S, length: LEN,
      nearest: function (x, z) {
        var best = 0, bd = Infinity;
        for (var k = 0; k < S.length; k++) { var p = S[k], ex = x - p.x, ez = z - p.z, dd = ex * ex + ez * ez; if (dd < bd) { bd = dd; best = k; } }
        var p = S[best]; return { i: best, d: Math.sqrt(bd), s: p.s, cx: p.x, cz: p.z, tx: p.tx, tz: p.tz, nx: p.nx, nz: p.nz };
      },
      atS: function (s) { s = ((s % LEN) + LEN) % LEN; var idx = 0; for (var k = 0; k < S.length; k++) { if (S[k].s <= s) idx = k; else break; } return S[idx]; }
    };
  };

  // ---------------- scene ----------------
  Game.build = function (mode) {
    Game.mode = mode;
    var scene = document.createElement('a-scene');
    scene.setAttribute('vr-mode-ui', 'enabled: false');
    scene.setAttribute('renderer', 'colorManagement: true; alpha: true; antialias: true; physicallyCorrectLights: true');
    scene.setAttribute('embedded', '');
    scene.classList.add('ar-scene');

    var assets = document.createElement('a-assets'); scene.appendChild(assets);
    Game._assets = assets;
    var csh = document.createElement('canvas'); csh.id = 'carshadow'; csh.width = csh.height = 128; assets.appendChild(csh); buildShadowTexture(csh);
    var cfl = document.createElement('canvas'); cfl.id = 'floortex'; cfl.width = cfl.height = 1024; assets.appendChild(cfl); buildFloorTexture(cfl);

    var root;
    if (mode === 'ar') {
      scene.setAttribute('arjs', 'sourceType: webcam; detectionMode: mono; debugUIEnabled: false; trackingMethod: best;');
      var marker = document.createElement('a-marker');
      marker.setAttribute('preset', 'hiro'); marker.setAttribute('smooth', 'true');
      marker.setAttribute('smoothCount', '6'); marker.setAttribute('smoothTolerance', '0.01');
      marker.addEventListener('markerFound', function () { Game._markerVisible = true; ev('marker', true); });
      marker.addEventListener('markerLost', function () { Game._markerVisible = false; ev('marker', false); });
      root = document.createElement('a-entity'); marker.appendChild(root); scene.appendChild(marker);
      var cam = document.createElement('a-entity'); cam.setAttribute('camera', ''); scene.appendChild(cam);
      Game._camEl = cam; Game._markerEl = marker;
      addLights(scene);
    } else {
      scene.setAttribute('background', 'color: #080b11');
      root = document.createElement('a-entity'); scene.appendChild(root);
      var floor = document.createElement('a-plane');
      floor.setAttribute('rotation', '-90 0 0'); floor.setAttribute('width', '8'); floor.setAttribute('height', '8');
      floor.setAttribute('position', '0 -0.013 0'); floor.setAttribute('material', 'shader: flat; src: #floortex');
      root.appendChild(floor);
      var dcam = document.createElement('a-entity'); dcam.setAttribute('camera', '');
      dcam.setAttribute('position', '0 3.5 2.3'); dcam.setAttribute('rotation', '-60 0 0'); scene.appendChild(dcam);
      Game._camEl = dcam; Game._camHome = { pos: '0 3.5 2.3', rot: '-60 0 0' };
      addLights(scene);
    }
    root.setAttribute('game-loop', '');
    Game._scene = scene; Game._root = root;
    document.body.appendChild(scene);

    buildArena();
    scene.addEventListener('loaded', function () { buildArena(); });
    return scene;
  };

  function buildArena() {
    // clear previous arena visuals (tagged)
    if (!Game._root) return;
    var old = Game._root.querySelectorAll('[data-arena]');
    old.forEach(function (e) { e.parentNode.removeChild(e); });
    var m = Game.cur();
    if (m && m.buildArena) m.buildArena(Game._root, Game._assets, EXT);
  }
  Game.rebuildArena = buildArena;
  Game.EXT = EXT;

  function addLights(scene) {
    var amb = document.createElement('a-entity'); amb.setAttribute('light', 'type: ambient; color: #c9d7ff; intensity: 0.8'); scene.appendChild(amb);
    var dir = document.createElement('a-entity'); dir.setAttribute('light', 'type: directional; color: #ffffff; intensity: 0.95'); dir.setAttribute('position', '0.7 1.4 0.5'); scene.appendChild(dir);
    var rim = document.createElement('a-entity'); rim.setAttribute('light', 'type: point; color: #ffd7a0; intensity: 0.35; distance: 8'); rim.setAttribute('position', '-1.4 1 -1'); scene.appendChild(rim);
  }

  // ---------------- texture helpers (shared + exposed) ----------------
  function buildShadowTexture(cv) {
    var g = cv.getContext('2d'), s = cv.width;
    var grd = g.createRadialGradient(s / 2, s / 2, 2, s / 2, s / 2, s / 2);
    grd.addColorStop(0, 'rgba(0,0,0,0.55)'); grd.addColorStop(0.55, 'rgba(0,0,0,0.3)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.fillRect(0, 0, s, s);
  }
  function buildFloorTexture(cv) {
    var g = cv.getContext('2d'), s = cv.width;
    var grd = g.createRadialGradient(s / 2, s / 2, s * 0.04, s / 2, s / 2, s * 0.62);
    grd.addColorStop(0, '#1b2334'); grd.addColorStop(1, '#070a10');
    g.fillStyle = grd; g.fillRect(0, 0, s, s);
    g.strokeStyle = 'rgba(150,180,255,0.05)'; g.lineWidth = 2; var step = s / 20;
    for (var i = 0; i <= 20; i++) { g.beginPath(); g.moveTo(i * step, 0); g.lineTo(i * step, s); g.stroke(); g.beginPath(); g.moveTo(0, i * step); g.lineTo(s, i * step); g.stroke(); }
  }
  // map world (x,z) -> canvas px for a canvas of size S covering ±EXT/2
  Game.worldToPx = function (x, z, S) { return [(x / EXT + 0.5) * S, (0.5 - z / EXT) * S]; };

  // ---------------- entities / models ----------------
  Game.mk = function (tag, attrs) { var e = document.createElement(tag); for (var k in attrs) e.setAttribute(k, attrs[k]); return e; };

  Game.newEntity = function () { var el = document.createElement('a-entity'); Game._root.appendChild(el); return el; };

  Game.buildKart = function (el, col) {
    var dark = '#121520', wheel = '#0b0d12', mk = Game.mk;
    el.appendChild(mk('a-plane', { rotation: '-90 0 0', width: '0.26', height: '0.17', position: '0 0.004 0', material: 'shader: flat; src: #carshadow; transparent: true; opacity: 0.9; depthWrite: false' }));
    el.appendChild(mk('a-box', { width: '0.1', height: '0.018', depth: '0.17', position: '0 0.02 0', material: 'color: ' + dark + '; metalness: 0.2; roughness: 0.6' }));
    el.appendChild(mk('a-box', { width: '0.086', height: '0.032', depth: '0.14', position: '0 0.04 -0.004', material: 'color: ' + col + '; metalness: 0.4; roughness: 0.32' }));
    el.appendChild(mk('a-cone', { 'radius-bottom': '0.043', 'radius-top': '0', height: '0.06', rotation: '90 0 0', position: '0 0.038 0.1', material: 'color: ' + col + '; metalness: 0.4; roughness: 0.32' }));
    el.appendChild(mk('a-box', { width: '0.11', height: '0.02', depth: '0.07', position: '0 0.034 0', material: 'color: ' + col + '; metalness: 0.35; roughness: 0.4' }));
    el.appendChild(mk('a-box', { width: '0.05', height: '0.03', depth: '0.058', position: '0 0.064 -0.012', material: 'color: ' + dark + '; metalness: 0.1; roughness: 0.3' }));
    el.appendChild(mk('a-sphere', { radius: '0.016', position: '0 0.078 -0.012', material: 'color: #ece2d0' }));
    el.appendChild(mk('a-box', { width: '0.1', height: '0.006', depth: '0.02', position: '0 0.072 -0.082', material: 'color: ' + dark }));
    [[0.056, 0.058], [-0.056, 0.058], [0.056, -0.06], [-0.056, -0.06]].forEach(function (w) {
      el.appendChild(mk('a-cylinder', { radius: '0.026', height: '0.02', rotation: '0 0 90', position: w[0] + ' 0.026 ' + w[1], material: 'color: ' + wheel + '; metalness: 0.1; roughness: 0.85' }));
    });
  };

  Game.addLabel = function (el, name) {
    el.appendChild(Game.mk('a-text', { value: name || '', align: 'center', color: '#ffffff', width: '0.9', position: '0 0.14 0', rotation: '-90 0 0', material: 'shader: flat' }));
  };

  Game.place = function (car) {
    var s = car.st; car.el.object3D.position.set(s.x, s.y || 0, s.z); car.el.object3D.rotation.set(0, s.h || 0, 0);
  };
  Game.lerpRemote = function (car, dt) {
    if (!car.target) { return; }
    var o = car.el.object3D, t = car.target, k = Math.min(1, dt * 10);
    o.position.x += (t.x - o.position.x) * k; o.position.z += (t.z - o.position.z) * k; o.position.y = (t.y || 0);
    if (t.h != null) { var dh = ((t.h - o.rotation.y + Math.PI) % (Math.PI * 2)) - Math.PI; o.rotation.y += dh * k; }
  };

  // ---------------- players ----------------
  Game.setPlayers = function (list, localId) {
    Game._players = list.slice(); Game.localId = localId;
    list.forEach(function (p) {
      if (!Game.cars[p.id]) {
        var el = Game.newEntity();
        var car = { id: p.id, el: el, color: p.color, name: p.name, bot: !!p.bot, remote: (p.id !== localId), st: {}, target: null };
        Game.cars[p.id] = car;
        var m = Game.cur(); (m.makeModel ? m.makeModel(car, p) : Game.buildKart(el, p.color));
        Game.addLabel(el, p.name);
      } else { Game.cars[p.id].color = p.color; Game.cars[p.id].bot = !!p.bot; Game.cars[p.id].remote = (p.id !== localId); }
    });
    Object.keys(Game.cars).forEach(function (id) {
      if (!list.some(function (p) { return p.id === id; })) { var c = Game.cars[id]; if (c.el.parentNode) c.el.parentNode.removeChild(c.el); delete Game.cars[id]; }
    });
    Game.cur().reset(Game._players, Game.localId);
  };
  Game.eachCar = function (fn) { Object.keys(Game.cars).forEach(function (id) { fn(Game.cars[id], id); }); };

  // ---------------- controls ----------------
  Game.setSteer = function (v) { Game._steer = Math.max(-1, Math.min(1, v)); };
  Game.setGas = function (v) { Game._gas = Math.max(0, Math.min(1, v)); };
  Game.pressAction = function (down) { if (down && !Game._action) Game._actionEdge = true; Game._action = down; };

  // ---------------- flow ----------------
  Game.beginCountdown = function (laps) {
    Game.laps = Game.totalLaps = laps || Game.laps;
    Game.cur().reset(Game._players, Game.localId);
    Game.state = 'countdown';
    if (Game.cur().onArm) Game.cur().onArm();
    var n = 3; ev('count', n);
    var iv = setInterval(function () { n--; if (n > 0) ev('count', n); else { clearInterval(iv); Game.state = 'playing'; ev('count', 0); ev('go'); if (Game.cur().onGo) Game.cur().onGo(); } }, 1000);
  };
  Game.reset = function () { Game.state = 'lobby'; Game.cur().reset(Game._players, Game.localId); };
  Game.setClock = function (s) { Game._clock = s; };
  Game.clock = function () { return Game._clock; };

  // ---------------- net ----------------
  Game.onMsg = function (msg) { var m = Game.cur(); if (m.onMsg) m.onMsg(msg); };
  Game.standings = function () { return Game.cur().standings(); };
  Game.over = function () { var m = Game.cur(); return m.over ? m.over() : false; };
  Game.actionLabel = function () { return Game.cur().actionLabel || null; };

  // Put the debug camera back to its top-down home (FPS mode hijacks it for
  // first-person; every other mode wants the overhead view).
  Game.resetCam = function () {
    if (Game.mode === 'ar' || !Game._camEl || !Game._camHome) return;
    Game._camEl.setAttribute('position', Game._camHome.pos);
    Game._camEl.setAttribute('rotation', Game._camHome.rot);
  };

  // live game-type switch (host picks in lobby, everyone follows)
  Game.setGameType = function (t) {
    if (!Game.modes[t]) return; Game.gameType = t;
    if (t !== 'fps') Game.resetCam();
    if (Game._root) { rebuildCars(); buildArena(); Game.cur().reset(Game._players, Game.localId); }
  };
  function rebuildCars() {
    Object.keys(Game.cars).forEach(function (id) { var c = Game.cars[id]; if (c.el && c.el.parentNode) c.el.parentNode.removeChild(c.el); delete Game.cars[id]; });
    Game.setPlayers(Game._players, Game.localId);
  }

  // ---------------- particles / sparks (juice) ----------------
  Game._particles = [];
  // Burst of little cubes at marker-space (x,z). Used for crashes, hits, pickups.
  Game.spark = function (x, z, color, count, opts) {
    opts = opts || {}; count = count || 8; if (Game._particles.length > 260) return;
    var y0 = opts.y != null ? opts.y : 0.12, sz = opts.size || 0.03, life = opts.life || 0.5;
    for (var i = 0; i < count; i++) {
      var el = document.createElement('a-box');
      el.setAttribute('width', sz); el.setAttribute('height', sz); el.setAttribute('depth', sz);
      el.setAttribute('material', 'shader: flat; color: ' + (color || '#ffd60a'));
      Game._root.appendChild(el);
      var a = Math.random() * Math.PI * 2, sp = (opts.spd || 0.9) * (0.4 + Math.random());
      Game._particles.push({ el: el, x: x, y: y0, z: z, vx: Math.cos(a) * sp, vy: (opts.up != null ? opts.up : 1.4) * (0.5 + Math.random()), vz: Math.sin(a) * sp, life: life, max: life });
    }
  };
  function updateParticles(dt) {
    for (var i = Game._particles.length - 1; i >= 0; i--) {
      var p = Game._particles[i]; p.life -= dt;
      if (p.life <= 0) { if (p.el.parentNode) p.el.parentNode.removeChild(p.el); Game._particles.splice(i, 1); continue; }
      p.vy -= 4 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.y < 0.01) { p.y = 0.01; p.vy *= -0.4; }
      var o = p.el.object3D; o.position.set(p.x, p.y, p.z); var s = Math.max(0.01, p.life / p.max); o.scale.set(s, s, s);
    }
  }

  // ---------------- tick ----------------
  AFRAME.registerComponent('game-loop', {
    tick: function (time, dt) {
      dt = Math.min(dt || 16, 50) / 1000;
      var m = Game.cur();
      if (m && m.step) m.step(dt, time);
      updateParticles(dt);
      Game._actionEdge = false;
    }
  });

  // throttled broadcast helper for modes
  Game.maybeSend = function (time, fn) {
    if (!Game._lastSend || time - Game._lastSend > 66) { Game._lastSend = time; var o = fn(); if (o) Game.send(o); }
  };

  window.Game = Game;
})();
