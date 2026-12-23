/* modes.js — the five game modules that plug into the engine (game.js).
 *
 * Each frame the engine calls mode.step(); we drive the "controlled" cars —
 * the local player's car plus, on the HOST, every AI bot — using human input or
 * the mode's ai(), then broadcast them in one batched {t:'st'} message. Other
 * clients just smooth-move the cars they don't control. This one pattern gives
 * every mode networking AND bots for free.
 */
(function () {
  'use strict';
  var G = window.Game, mk = G.mk, P2 = Math.PI * 2;
  function clampAngle(a) { return ((a + Math.PI) % P2 + P2) % P2 - Math.PI; }
  function dist(ax, az, bx, bz) { return Math.hypot(ax - bx, az - bz); }
  function spread(i, n, r) { var a = (i / Math.max(1, n)) * P2; return { x: Math.cos(a) * r, z: Math.sin(a) * r, h: Math.atan2(-Math.cos(a), -Math.sin(a)) }; }
  function isHost() { return window.Net && window.Net.isHost; }
  function round(n) { return Math.round(n * 1000) / 1000; }

  var O = { TURN: 3.2, ACC: 1.7, DEC: 2.5, SPD: 0.95 };
  function drive(s, dt, inp, spd, turnScale) {
    s.h += inp.steer * O.TURN * (turnScale || 1) * dt;
    var cap = (spd || O.SPD) * (1 - 0.34 * Math.abs(inp.steer));
    if (inp.gas > 0 && s.spd < cap) s.spd += O.ACC * dt; if (s.spd > cap) s.spd -= O.DEC * dt; if (s.spd < 0) s.spd = 0;
    s.x += Math.sin(s.h) * s.spd * dt; s.z += Math.cos(s.h) * s.spd * dt;
  }
  function clampDisc(s, R) { var d = Math.hypot(s.x, s.z); if (d > R) { s.x *= R / d; s.z *= R / d; s.spd *= 0.4; } }
  function evL(car, t, d) { if (car.id === G.localId) G.ev(t, d); }

  // ---- shared engine loop (controlled cars + batched broadcast) ----
  function controlled() { var a = [], l = G.cars[G.localId]; if (l) a.push(l); if (isHost()) G.eachCar(function (c) { if (c.bot) a.push(c); }); return a; }
  function human() { return { steer: G._steer, gas: G._gas, action: G._action, edge: G._actionEdge }; }
  function baseStep(M, dt, time) {
    var ctrl = controlled();
    if (G.state === 'playing') {
      for (var i = 0; i < ctrl.length; i++) { var car = ctrl[i]; var inp = car.bot ? M.ai(car, dt, time) : human(); M.sim(car, dt, inp, time); }
      G.maybeSend(time, function () { return { t: 'st', list: ctrl.map(function (c) { return M.pack(c); }) }; });
    } else { ctrl.forEach(function (c) { if (c.st && c.st.x != null) G.place(c); }); }
    if (M.world) M.world(dt, time, ctrl);
    G.eachCar(function (c) { if (ctrl.indexOf(c) === -1) G.lerpRemote(c, dt); });
  }
  function baseMsg(M, msg) {
    if (msg.t === 'st') { var ctrl = controlled(); for (var i = 0; i < msg.list.length; i++) { var d = msg.list[i], c = G.cars[d.id]; if (!c || ctrl.indexOf(c) !== -1) continue; M.unpack(c, d); } }
    else if (M.msg) M.msg(msg);
  }
  function arenaRing(root, r, color) {
    var ring = mk('a-ring', { 'radius-inner': String(r - 0.03), 'radius-outer': String(r), rotation: '-90 0 0', position: '0 0.002 0', material: 'shader: flat; color: ' + color + '; side: double' });
    ring.setAttribute('data-arena', '1'); root.appendChild(ring);
    var disc = mk('a-circle', { radius: String(r), rotation: '-90 0 0', position: '0 0.001 0', material: 'shader: flat; color: #11141c; transparent: true; opacity: 0.35; side: double' });
    disc.setAttribute('data-arena', '1'); root.appendChild(disc); return ring;
  }
  function fmt(s) { var m = Math.floor(s / 60), ss = s % 60; return m + ':' + (ss < 10 ? '0' : '') + ss.toFixed(2); }
  function myPos(list) { for (var i = 0; i < list.length; i++) if (list[i].me) return i + 1; return 1; }

  // =======================================================================
  // RACE  (drift + mini-turbo + boost pads + bots)
  // =======================================================================
  var CTRL = [[1.60, 0.00], [1.50, 0.60], [1.00, 0.92], [0.30, 0.74], [-0.20, 0.96], [-1.00, 0.92],
    [-1.62, 0.48], [-1.66, -0.22], [-1.08, -0.76], [-0.30, -0.70], [0.22, -0.96], [0.92, -0.80], [1.50, -0.48]];
  var TRACK = null, HALF = 0.22, PADS = [];
  var RACE = { MAX: 0.95, OFF: 0.38, ACC: 1.5, DEC: 2.2, TURN: 3.4, BOOST: 1.7 };
  function track() { if (!TRACK) { TRACK = G.makeTrack(CTRL); PADS = [0.17, 0.46, 0.79].map(function (f) { var p = TRACK.atS(f * TRACK.length); return { x: p.x, z: p.z }; }); } return TRACK; }

  G.modes.race = {
    id: 'race', name: 'Yarış', icon: '🏁', actionLabel: 'DRİFT', getTrack: track,
    buildArena: function (root, assets, EXT) {
      track(); var cv = document.getElementById('racetex'); if (!cv) { cv = document.createElement('canvas'); cv.id = 'racetex'; assets.appendChild(cv); }
      cv.width = cv.height = 2048; drawTrack(cv, EXT);
      var plane = mk('a-plane', { rotation: '-90 0 0', width: String(EXT), height: String(EXT), material: 'shader: flat; transparent: true; side: double; src: #racetex' });
      plane.setAttribute('data-arena', '1'); root.appendChild(plane);
      plane.addEventListener('loaded', function () { var m = plane.getObject3D('mesh'); if (m && m.material.map) { m.material.map.image = cv; m.material.map.needsUpdate = true; } });
    },
    reset: function (players) { track(); players.forEach(function (p, i) { var c = G.cars[p.id]; if (c) { c.st = fresh(i); G.place(c); } }); },
    step: function (dt, time) { baseStep(this, dt, time); },
    onMsg: function (msg) { baseMsg(this, msg); },
    ai: function (car, dt) { var s = car.st, T = track(), sm = T.samples, nr = T.nearest(s.x, s.z), tg = sm[(nr.i + 18) % sm.length]; var want = Math.atan2(tg.x - s.x, tg.z - s.z); return { steer: Math.max(-1, Math.min(1, clampAngle(want - s.h) * 3)), gas: 1, action: false }; },
    sim: function (car, dt, inp) { stepRace(car, dt, inp); },
    pack: function (c) { var s = c.st; return { id: c.id, x: round(s.x), z: round(s.z), h: round(s.h), prog: round(s.prog), cr: s.crossings, fin: s.fin, dr: s.drifting ? 1 : 0, bo: s.boost > 0 ? 1 : 0 }; },
    unpack: function (c, d) { c.target = { x: d.x, z: d.z, h: d.h }; c.st.x = d.x; c.st.z = d.z; c.st.h = d.h; c.st.prog = d.prog; c.st.crossings = d.cr; c.st.fin = d.fin; },
    standings: function () {
      var a = G._players.map(function (p) { var c = G.cars[p.id], s = c ? c.st : {}; return { id: p.id, name: p.name, color: p.color, prog: s.prog || 0, fin: !!s.fin, ft: s.ft || 0, cr: s.crossings || 0, me: p.id === G.localId }; });
      a.sort(function (x, y) { if (x.fin && y.fin) return x.ft - y.ft; if (x.fin) return -1; if (y.fin) return 1; return y.prog - x.prog; });
      return a.map(function (r) { r.label = r.fin ? '🏁 ' + fmt(r.ft) : 'Tur ' + Math.min((r.cr || 0) + 1, G.laps); return r; });
    },
    hud: function (local) {
      var st = this.standings(), s = local ? local.st : {};
      return [{ v: Math.min((s.crossings || 0) + 1, G.laps) + '/' + G.laps, l: 'TUR' }, { v: myPos(st) + '/' + st.length, l: 'SIRA' },
        { v: fmt(G.clock()), l: 'SÜRE' }, { v: (s.boost > 0 ? '🔥' : Math.round((s.spd || 0) / RACE.MAX * 180)), l: 'KM/S' }];
    },
    over: function () { return G._players.length > 0 && G._players.every(function (p) { var c = G.cars[p.id]; return c && c.st.fin; }); }
  };

  function fresh(i) { var T = track(), row = Math.floor(i / 2), col = i % 2, sS = 0.03 * T.length + row * 0.05 * T.length, b = T.atS(sS), lane = (col === 0 ? -1 : 1) * 0.085; return { x: b.x + b.nx * lane, z: b.z + b.nz * lane, h: Math.atan2(b.tx, b.tz), spd: 0, prevS: b.s, prog: sS, crossings: 0, lap: 0, fin: false, ft: 0, y: 0, drifting: 0, driftT: 0, boost: 0 }; }
  function setBoost(c, v) { var s = c.st; if (v > (s.boost || 0)) { if ((s.boost || 0) <= 0) evL(c, 'boost'); s.boost = v; } }
  function stepRace(c, dt, inp) {
    var s = c.st, T = track(), turn = RACE.TURN;
    // drift: hold action while turning at speed -> tighter turn, charges a boost; release -> mini-turbo
    if (inp.action && Math.abs(inp.steer) > 0.3 && s.spd > 0.4) { if (!s.drifting) s.drifting = Math.sign(inp.steer) || 1; }
    if (s.drifting) { turn = RACE.TURN * 1.35; s.driftT += dt; if (!inp.action) { var ch = s.driftT; s.drifting = 0; s.driftT = 0; if (ch > 0.35) setBoost(c, ch > 0.8 ? 0.9 : 0.55); } }
    s.h += inp.steer * turn * dt;
    var nr = T.nearest(s.x, s.z), onT = nr.d <= HALF * 1.1;
    var base = onT ? RACE.MAX : RACE.OFF;
    if (s.boost > 0) { base = RACE.MAX * RACE.BOOST; s.boost -= dt; }
    var cap = base * (1 - 0.4 * Math.abs(inp.steer) * (s.drifting ? 0.35 : 1));
    if (inp.gas > 0 && s.spd < cap) s.spd += RACE.ACC * dt; if (s.spd > cap) s.spd -= RACE.DEC * dt; if (s.spd < 0) s.spd = 0;
    s.x += Math.sin(s.h) * s.spd * dt; s.z += Math.cos(s.h) * s.spd * dt;
    for (var pi = 0; pi < PADS.length; pi++) if (dist(s.x, s.z, PADS[pi].x, PADS[pi].z) < 0.15) setBoost(c, 0.5);
    // car-to-car bumps ("kazalar"): push apart, bleed speed, spark
    G.eachCar(function (o, id) {
      if (id === c.id || o.st.x == null) return; var dx = s.x - o.st.x, dz = s.z - o.st.z, d = Math.hypot(dx, dz);
      if (d < 0.16 && d > 1e-3) { var push = (0.16 - d); s.x += dx / d * push; s.z += dz / d * push; s.spd *= 0.7;
        if (!s._ct || G.clock() - s._ct > 0.4) { s._ct = G.clock(); var mx = (s.x + o.st.x) / 2, mz = (s.z + o.st.z) / 2; G.spark(mx, mz, '#ffd60a', 7, { life: 0.4 }); evL(c, 'crash', { x: mx, z: mz, me: true }); } }
    });
    var cs = nr.s, dS = cs - s.prevS; if (dS > T.length / 2) dS -= T.length; else if (dS < -T.length / 2) dS += T.length;
    if (Math.abs(dS) > T.length * 0.15) { s.prevS = cs; G.place(c); return; }
    if (s.prevS > T.length * 0.7 && cs < T.length * 0.3 && dS > 0) {
      s.crossings++;
      if (s.crossings < G.laps) evL(c, 'lap', { lap: s.crossings });
      if (s.crossings >= G.laps && !s.fin) { s.fin = true; s.ft = G.clock(); evL(c, 'finish', { id: c.id, time: s.ft }); }
    }
    s.prog = s.crossings * T.length + cs; s.prevS = cs; G.place(c);
  }
  function drawTrack(cv, EXT) {
    var S = cv.width, g = cv.getContext('2d'), T = track(), SM = T.samples; g.clearRect(0, 0, S, S);
    function W(x, z) { return G.worldToPx(x, z, S); }
    function edge(off) { g.beginPath(); for (var k = 0; k <= SM.length; k++) { var p = SM[k % SM.length], c = W(p.x + p.nx * off, p.z + p.nz * off); k === 0 ? g.moveTo(c[0], c[1]) : g.lineTo(c[0], c[1]); } g.closePath(); }
    g.beginPath(); edge(HALF); edge(-HALF); var ag = g.createLinearGradient(0, 0, S, S); ag.addColorStop(0, '#363c47'); ag.addColorStop(.5, '#2b303a'); ag.addColorStop(1, '#23272f'); g.fillStyle = ag; g.fill('evenodd');
    g.save(); g.beginPath(); edge(HALF); edge(-HALF); g.clip('evenodd');
    for (var n = 0; n < 3200; n++) { g.fillStyle = Math.random() > .5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.12)'; g.beginPath(); g.arc(Math.random() * S, Math.random() * S, Math.random() * 2.2, 0, 6.283); g.fill(); }
    // boost pad chevrons
    PADS.forEach(function (p) { var c = W(p.x, p.z); g.save(); g.translate(c[0], c[1]); g.fillStyle = '#39b6ff'; for (var i = 0; i < 3; i++) { g.beginPath(); g.moveTo(-18, -22 + i * 16); g.lineTo(0, -10 + i * 16); g.lineTo(18, -22 + i * 16); g.lineTo(18, -14 + i * 16); g.lineTo(0, -2 + i * 16); g.lineTo(-18, -14 + i * 16); g.closePath(); g.fill(); } g.restore(); });
    g.restore();
    function kerb(off) { var seg = 5; for (var k = 0; k < SM.length; k += seg) { g.beginPath(); for (var j = 0; j <= seg; j++) { var p = SM[(k + j) % SM.length], c = W(p.x + p.nx * off, p.z + p.nz * off); j === 0 ? g.moveTo(c[0], c[1]) : g.lineTo(c[0], c[1]); } g.strokeStyle = ((k / seg) % 2 === 0) ? '#d7263d' : '#f4f4f4'; g.lineWidth = (HALF * 0.52 / EXT) * S; g.lineCap = 'butt'; g.stroke(); } }
    kerb(HALF); kerb(-HALF);
    g.setLineDash([24, 28]); g.lineWidth = 6; g.strokeStyle = 'rgba(255,214,10,0.8)'; g.beginPath(); for (var m = 0; m <= SM.length; m++) { var pp = SM[m % SM.length], cc = W(pp.x, pp.z); m === 0 ? g.moveTo(cc[0], cc[1]) : g.lineTo(cc[0], cc[1]); } g.stroke(); g.setLineDash([]);
    var cols = 2, rows = 7; for (var c2 = 0; c2 < cols; c2++) { var b = SM[(c2 * 3) % SM.length], nb = SM[(c2 * 3 + 3) % SM.length]; for (var r2 = 0; r2 < rows; r2++) { var o0 = -HALF + 2 * HALF * (r2 / rows), o1 = -HALF + 2 * HALF * ((r2 + 1) / rows); var A = W(b.x + b.nx * o0, b.z + b.nz * o0), B = W(b.x + b.nx * o1, b.z + b.nz * o1), C = W(nb.x + nb.nx * o1, nb.z + nb.nz * o1), D = W(nb.x + nb.nx * o0, nb.z + nb.nz * o0); g.fillStyle = ((r2 + c2) % 2 === 0) ? '#f6f6f6' : '#14161c'; g.beginPath(); g.moveTo(A[0], A[1]); g.lineTo(B[0], B[1]); g.lineTo(C[0], C[1]); g.lineTo(D[0], D[1]); g.closePath(); g.fill(); } }
  }

  // =======================================================================
  // COLLECT  (host-authoritative coins, bots seek coins)
  // =======================================================================
  var CR = 1.5, NCOINS = 6, CTIME = 60;
  G.modes.collect = {
    id: 'collect', name: 'Toplama', icon: '⭐', actionLabel: null, _coins: [], _coinEls: [], _scores: {}, _end: 0, _wt: 0,
    buildArena: function (root) { arenaRing(root, CR, '#ffd60a'); this._coinEls = []; for (var i = 0; i < NCOINS; i++) { var e = mk('a-cylinder', { radius: '0.07', height: '0.02', rotation: '-90 0 0', position: '0 0.05 0', material: 'shader: flat; color: #ffd60a; side: double' }); e.setAttribute('data-arena', '1'); root.appendChild(e); this._coinEls.push(e); } },
    reset: function (players) { this._scores = {}; var m = this; players.forEach(function (p, i) { var c = G.cars[p.id]; m._scores[p.id] = 0; if (c) { var sp = spread(i, players.length, 0.7); c.st = { x: sp.x, z: sp.z, h: sp.h, spd: 0, y: 0 }; G.place(c); } }); },
    onGo: function () { this._end = G.clock() + CTIME; if (isHost()) { this._coins = []; for (var i = 0; i < NCOINS; i++) this._coins.push(this._rand()); this._bc(); } },
    _rand: function () { var a = Math.random() * P2, r = 0.2 + Math.random() * (CR - 0.35); return { x: Math.cos(a) * r, z: Math.sin(a) * r }; },
    _bc: function () { G.send({ t: 'cworld', coins: this._coins, scores: this._scores, end: this._end }); },
    step: function (dt, time) { baseStep(this, dt, time); },
    onMsg: function (msg) { baseMsg(this, msg); },
    ai: function (car) { var s = car.st, best = null, bd = 1e9; this._coins.forEach(function (cn) { var d = dist(s.x, s.z, cn.x, cn.z); if (d < bd) { bd = d; best = cn; } }); if (!best) return { steer: 0, gas: 1 }; return { steer: Math.max(-1, Math.min(1, clampAngle(Math.atan2(best.x - s.x, best.z - s.z) - s.h) * 3)), gas: 1 }; },
    sim: function (car, dt, inp) { drive(car.st, dt, inp, O.SPD); clampDisc(car.st, CR - 0.05); G.place(car); },
    pack: function (c) { var s = c.st; return { id: c.id, x: round(s.x), z: round(s.z), h: round(s.h) }; },
    unpack: function (c, d) { c.target = { x: d.x, z: d.z, h: d.h }; c.st.x = d.x; c.st.z = d.z; c.st.h = d.h; },
    world: function (dt, time) {
      for (var i = 0; i < this._coinEls.length; i++) { var e = this._coinEls[i], cn = this._coins[i]; if (cn) { e.object3D.visible = true; e.object3D.position.set(cn.x, 0.05 + 0.02 * Math.sin(time / 300 + i), cn.z); e.object3D.rotation.z += dt * 3; } else e.object3D.visible = false; }
      if (isHost() && G.state === 'playing') {
        var m = this; G.eachCar(function (c, id) { if (c.st.x == null) return; for (var i = 0; i < m._coins.length; i++) if (dist(c.st.x, c.st.z, m._coins[i].x, m._coins[i].z) < 0.17) { var cp = m._coins[i]; m._scores[id] = (m._scores[id] || 0) + 1; G.spark(cp.x, cp.z, '#ffd60a', 9, { up: 1.8, life: 0.5 }); if (id === G.localId) G.ev('pickup', { id: id, x: cp.x, z: cp.z }); m._coins[i] = m._rand(); m._bc(); } });
        this._wt += dt; if (this._wt > 0.25) { this._wt = 0; this._bc(); }
      }
    },
    msg: function (msg) { if (msg.t === 'cworld') { this._coins = msg.coins || []; this._scores = msg.scores || {}; this._end = msg.end || this._end; } },
    standings: function () { var m = this, a = G._players.map(function (p) { return { id: p.id, name: p.name, color: p.color, score: m._scores[p.id] || 0, me: p.id === G.localId }; }); a.sort(function (x, y) { return y.score - x.score; }); return a.map(function (r) { r.label = r.score + ' ⭐'; return r; }); },
    hud: function () { var st = this.standings(); return [{ v: (this._scores[G.localId] || 0) + '', l: 'YILDIZ' }, { v: myPos(st) + '/' + st.length, l: 'SIRA' }, { v: Math.max(0, Math.ceil(this._end - G.clock())) + 's', l: 'SÜRE' }]; },
    over: function () { return G.state === 'playing' && G.clock() >= this._end; }
  };

  // =======================================================================
  // ARENA  (hitscan shooter, bots aim + fire)
  // =======================================================================
  var ARAD = 1.6, KILLS = 5;
  G.modes.arena = {
    id: 'arena', name: 'Arena', icon: '🔫', actionLabel: 'ATEŞ', _kills: {}, _tracers: [], _fp: {},
    buildArena: function (root) { arenaRing(root, ARAD, '#ff3b30'); },
    reset: function (players) { this._kills = {}; this._fp = {}; var m = this; players.forEach(function (p, i) { var c = G.cars[p.id]; m._kills[p.id] = 0; if (c) { var sp = spread(i, players.length, 1.0); c.st = { x: sp.x, z: sp.z, h: sp.h, spd: 0, y: 0, dead: 0 }; G.place(c); } }); },
    step: function (dt, time) { baseStep(this, dt, time); },
    onMsg: function (msg) { baseMsg(this, msg); },
    ai: function (car, dt, time) { var s = car.st, tgt = null, bd = 1e9; G.eachCar(function (c, id) { if (id === car.id || c.st.dead > 0) return; var d = dist(s.x, s.z, c.st.x, c.st.z); if (d < bd) { bd = d; tgt = c; } }); var steer = 0, action = false; if (tgt) { var want = Math.atan2(tgt.st.x - s.x, tgt.st.z - s.z); steer = Math.max(-1, Math.min(1, clampAngle(want - s.h) * 2.5)); action = bd < 1.7 && Math.abs(clampAngle(want - s.h)) < 0.3; } return { steer: steer, gas: 1, action: action }; },
    sim: function (car, dt, inp, time) {
      var s = car.st;
      if (s.dead > 0) { s.dead -= dt; if (s.dead <= 0) { var sp = spread((Math.random() * 9) | 0, 6, 1.0); s.x = sp.x; s.z = sp.z; s.h = sp.h; s.spd = 0; } G.place(car); return; }
      drive(s, dt, inp, O.SPD); clampDisc(s, ARAD - 0.05); G.place(car);
      if (inp.action) this._fire(car, time);
    },
    _fire: function (car, time) {
      if (time - (this._fp[car.id] || 0) < 350) return; this._fp[car.id] = time;
      var s = car.st, m = this, hit = null, hd = 1e9;
      G.eachCar(function (c, id) { if (id === car.id || c.st.dead > 0) return; var dx = c.st.x - s.x, dz = c.st.z - s.z, d = Math.hypot(dx, dz); if (d > 1.8) return; if (Math.abs(clampAngle(Math.atan2(dx, dz) - s.h)) < 0.28 && d < hd) { hd = d; hit = id; } });
      this._tracer(s); evL(car, 'shot');
      if (hit) { this._kills[car.id] = (this._kills[car.id] || 0) + 1; var tc = G.cars[hit]; if (tc) { tc.st.dead = 1.4; G.spark(tc.st.x, tc.st.z, '#ff5a4d', 11, { life: 0.4, up: 1.6 }); } G.send({ t: 'kill', by: car.id, target: hit, k: this._kills[car.id] }); evL(car, 'hit', { x: tc ? tc.st.x : s.x, z: tc ? tc.st.z : s.z }); if (hit === G.localId) G.ev('died'); }
    },
    _tracer: function (s) { var len = 1.6, e = mk('a-box', { depth: String(len), height: '0.01', width: '0.015', material: 'shader: flat; color: #ffe23a', position: (s.x + Math.sin(s.h) * len / 2) + ' 0.08 ' + (s.z + Math.cos(s.h) * len / 2), rotation: '0 ' + (s.h * 180 / Math.PI) + ' 0' }); e.setAttribute('data-arena', '1'); G._root.appendChild(e); this._tracers.push({ el: e, life: 0.12 }); },
    pack: function (c) { var s = c.st; return { id: c.id, x: round(s.x), z: round(s.z), h: round(s.h), dead: s.dead > 0 ? 1 : 0 }; },
    unpack: function (c, d) { c.target = { x: d.x, z: d.z, h: d.h }; c.st.x = d.x; c.st.z = d.z; c.st.h = d.h; if (!c.bot) c.st.dead = d.dead ? 1 : 0; },
    world: function (dt) { for (var i = this._tracers.length - 1; i >= 0; i--) { var t = this._tracers[i]; t.life -= dt; if (t.life <= 0) { if (t.el.parentNode) t.el.parentNode.removeChild(t.el); this._tracers.splice(i, 1); } } },
    msg: function (msg) { if (msg.t === 'kill') { this._kills[msg.by] = msg.k; var tc = G.cars[msg.target]; if (tc && (msg.target === G.localId || (isHost() && tc.bot))) { tc.st.dead = 1.4; if (msg.target === G.localId) G.ev('died'); } } },
    standings: function () { var m = this, a = G._players.map(function (p) { return { id: p.id, name: p.name, color: p.color, score: m._kills[p.id] || 0, me: p.id === G.localId }; }); a.sort(function (x, y) { return y.score - x.score; }); return a.map(function (r) { r.label = r.score + ' 💀'; return r; }); },
    hud: function (local) { var st = this.standings(); return [{ v: (this._kills[G.localId] || 0) + '/' + KILLS, l: 'VURUŞ' }, { v: myPos(st) + '/' + st.length, l: 'SIRA' }, { v: (local && local.st.dead > 0) ? 'YOK' : 'HAZIR', l: 'DURUM' }]; },
    over: function () { var m = this; return G.state === 'playing' && G._players.some(function (p) { return (m._kills[p.id] || 0) >= KILLS; }); }
  };

  // =======================================================================
  // SUMO  (shrinking platform, bots ram, knockback)
  // =======================================================================
  var SR0 = 1.5, SRMIN = 0.5, SHRINK = 0.02;
  G.modes.sumo = {
    id: 'sumo', name: 'Sumo', icon: '🤼', actionLabel: null, _r: SR0, _ring: null,
    buildArena: function (root) { this._ring = arenaRing(root, SR0, '#34c759'); },
    reset: function (players) { this._r = SR0; players.forEach(function (p, i) { var c = G.cars[p.id]; if (c) { var sp = spread(i, players.length, 0.7); c.st = { x: sp.x, z: sp.z, h: sp.h, spd: 0, y: 0, out: false }; G.place(c); } }); },
    onGo: function () { this._r = SR0; },
    step: function (dt, time) { baseStep(this, dt, time); },
    onMsg: function (msg) { baseMsg(this, msg); },
    ai: function (car) { var s = car.st, tgt = null, bd = 1e9; G.eachCar(function (c, id) { if (id === car.id || c.st.out) return; var d = dist(s.x, s.z, c.st.x, c.st.z); if (d < bd) { bd = d; tgt = c; } }); var want = tgt ? Math.atan2(tgt.st.x - s.x, tgt.st.z - s.z) : Math.atan2(-s.x, -s.z); if (Math.hypot(s.x, s.z) > this._r - 0.25) want = Math.atan2(-s.x, -s.z); return { steer: Math.max(-1, Math.min(1, clampAngle(want - s.h) * 2.4)), gas: 1 }; },
    sim: function (car, dt, inp, time) {
      var s = car.st, m = this; if (s.out) { s.y = -0.3; G.place(car); return; }
      drive(s, dt, inp, 1.05);
      G.eachCar(function (c, id) { if (id === car.id || c.st.x == null) return; var dx = s.x - c.st.x, dz = s.z - c.st.z, d = Math.hypot(dx, dz); if (d < 0.26 && d > 1e-3) { var push = (0.26 - d) * 9; s.x += dx / d * push * dt * 10; s.z += dz / d * push * dt * 10; s.spd *= 0.85; } });
      if (Math.hypot(s.x, s.z) > m._r + 0.02) { s.out = true; s.y = -0.3; G.spark(s.x, s.z, '#ff9f0a', 12, { life: 0.5 }); evL(car, 'out', { id: car.id, x: s.x, z: s.z }); }
      G.place(car);
    },
    pack: function (c) { var s = c.st; return { id: c.id, x: round(s.x), z: round(s.z), h: round(s.h), out: s.out ? 1 : 0 }; },
    unpack: function (c, d) { c.target = { x: d.x, z: d.z, h: d.h, y: d.out ? -0.3 : 0 }; c.st.x = d.x; c.st.z = d.z; c.st.h = d.h; var wasOut = c.st.out; c.st.out = !!d.out; if (!wasOut && c.st.out) G.spark(d.x, d.z, '#ff9f0a', 12, { life: 0.5 }); },
    world: function (dt) { if (G.state === 'playing') { this._r = Math.max(SRMIN, SR0 - SHRINK * G.clock()); if (this._ring) { this._ring.setAttribute('radius-inner', (this._r - 0.03).toFixed(3)); this._ring.setAttribute('radius-outer', this._r.toFixed(3)); } } },
    standings: function () { var a = G._players.map(function (p) { var c = G.cars[p.id]; return { id: p.id, name: p.name, color: p.color, out: c ? c.st.out : true, me: p.id === G.localId }; }); a.sort(function (x, y) { return (x.out === y.out) ? 0 : (x.out ? 1 : -1); }); return a.map(function (r) { r.label = r.out ? '💥 elendi' : '✅ ayakta'; return r; }); },
    hud: function (local) { var alive = G._players.filter(function (p) { var c = G.cars[p.id]; return c && !c.st.out; }).length; return [{ v: alive + '', l: 'AYAKTA' }, { v: (local && local.st.out) ? 'ELENDİ' : 'AYAKTA', l: 'SEN' }, { v: this._r.toFixed(1), l: 'ALAN' }]; },
    over: function () { var alive = G._players.filter(function (p) { var c = G.cars[p.id]; return c && !c.st.out; }); return G.state === 'playing' && G._players.length > 1 && alive.length <= 1; }
  };

  // =======================================================================
  // SNAKE  (Tron trails, bots avoid walls/trails)
  // =======================================================================
  var NR = 1.6, SNK = 0.62, GAP = 6;
  G.modes.snake = {
    id: 'snake', name: 'Yılan', icon: '🐍', actionLabel: null, _trail: {}, _els: {},
    buildArena: function (root) { arenaRing(root, NR, '#0a84ff'); },
    makeModel: function (car, p) { car.el.appendChild(mk('a-sphere', { radius: '0.07', position: '0 0.07 0', material: 'shader: flat; color: ' + p.color })); car.el.appendChild(mk('a-cone', { 'radius-bottom': '0.05', 'radius-top': '0', height: '0.09', rotation: '90 0 0', position: '0 0.07 0.08', material: 'shader: flat; color: #fff' })); },
    reset: function (players) { var m = this; Object.keys(this._els).forEach(function (id) { m._els[id].forEach(function (e) { if (e.parentNode) e.parentNode.removeChild(e); }); }); this._trail = {}; this._els = {}; players.forEach(function (p, i) { var c = G.cars[p.id]; m._trail[p.id] = []; m._els[p.id] = []; if (c) { var sp = spread(i, players.length, 0.9); c.st = { x: sp.x, z: sp.z, h: Math.atan2(-sp.x, -sp.z), spd: SNK, y: 0, alive: true, bt: 0 }; G.place(c); } }); },
    step: function (dt, time) { baseStep(this, dt, time); },
    onMsg: function (msg) { baseMsg(this, msg); },
    ai: function (car, dt) { var s = car.st, m = this; var ax = s.x + Math.sin(s.h) * 0.3, az = s.z + Math.cos(s.h) * 0.3; var danger = Math.hypot(ax, az) > NR - 0.08; if (!danger) G.eachCar(function (c, id) { var t = m._trail[id] || []; var skip = id === car.id ? GAP : 0; for (var i = 0; i < t.length - skip; i++) if (dist(ax, az, t[i].x, t[i].z) < 0.1) { danger = true; break; } }); if (danger) { if (!s.bt) s.bt = Math.random() > .5 ? 1 : -1; } else s.bt = 0; return { steer: s.bt, gas: 1 }; },
    sim: function (car, dt, inp, time) {
      var s = car.st, m = this; if (!s.alive) { G.place(car); return; }
      s.h += inp.steer * 2.6 * dt; s.x += Math.sin(s.h) * SNK * dt; s.z += Math.cos(s.h) * SNK * dt; G.place(car);
      var tr = m._trail[car.id], last = tr[tr.length - 1]; if (!last || dist(last.x, last.z, s.x, s.z) > 0.05) { tr.push({ x: s.x, z: s.z }); m._crumb(car.id, s.x, s.z, car.color); }
      var dead = Math.hypot(s.x, s.z) > NR;
      G.eachCar(function (c, id) { var t = m._trail[id] || []; var skip = id === car.id ? GAP : 0; for (var i = 0; i < t.length - skip; i++) if (dist(s.x, s.z, t[i].x, t[i].z) < 0.06) { dead = true; break; } });
      if (dead) { s.alive = false; G.spark(s.x, s.z, car.color, 14, { life: 0.5, spd: 1.1 }); evL(car, 'died'); G.send({ t: 'ndead', id: car.id }); }
    },
    _crumb: function (id, x, z, col) { var pool = this._els[id] || (this._els[id] = []); var e = mk('a-sphere', { radius: '0.035', position: x + ' 0.035 ' + z, material: 'shader: flat; color: ' + col }); e.setAttribute('data-arena', '1'); G._root.appendChild(e); pool.push(e); if (pool.length > 400) { var old = pool.shift(); if (old.parentNode) old.parentNode.removeChild(old); } },
    pack: function (c) { var s = c.st; return { id: c.id, x: round(s.x), z: round(s.z), h: round(s.h), a: s.alive ? 1 : 0 }; },
    unpack: function (c, d) { c.target = { x: d.x, z: d.z, h: d.h }; c.st.x = d.x; c.st.z = d.z; c.st.h = d.h; if (!c.bot) c.st.alive = !!d.a; var tr = this._trail[c.id] || (this._trail[c.id] = []); var last = tr[tr.length - 1]; if (!last || dist(last.x, last.z, d.x, d.z) > 0.05) { tr.push({ x: d.x, z: d.z }); this._crumb(c.id, d.x, d.z, c.color); } },
    msg: function (msg) { if (msg.t === 'ndead') { var c = G.cars[msg.id]; if (c) { if (c.st.alive && c.st.x != null) G.spark(c.st.x, c.st.z, c.color, 14, { life: 0.5, spd: 1.1 }); c.st.alive = false; } } },
    standings: function () { var a = G._players.map(function (p) { var c = G.cars[p.id]; return { id: p.id, name: p.name, color: p.color, alive: c ? c.st.alive : false, me: p.id === G.localId }; }); a.sort(function (x, y) { return (x.alive === y.alive) ? 0 : (x.alive ? -1 : 1); }); return a.map(function (r) { r.label = r.alive ? '🟢 canlı' : '💀 öldü'; return r; }); },
    hud: function (local) { var alive = G._players.filter(function (p) { var c = G.cars[p.id]; return c && c.st.alive; }).length; return [{ v: alive + '', l: 'CANLI' }, { v: (local && local.st.alive) ? 'CANLI' : 'ÖLÜ', l: 'SEN' }]; },
    over: function () { var alive = G._players.filter(function (p) { var c = G.cars[p.id]; return c && c.st.alive; }); return G.state === 'playing' && G._players.length > 1 && alive.length <= 1; }
  };

  // =======================================================================
  // FPS  (first-person shooter — the video's concept)
  //
  // In AR the phone's camera IS the player's eye: each frame we read the camera
  // pose in marker space (readCamPose) so everyone shares one coordinate frame,
  // broadcast it, and render every OTHER player as a billboard-ish avatar at
  // their position. A tap raycasts straight ahead; an opponent inside a tight
  // cone within range loses HP. In debug there's no phone, so the local player
  // is a normal ground-mover and we drive a first-person camera to follow them,
  // which lets the shoot / HP / kill logic be verified head-less.
  // =======================================================================
  var FR = 1.7, FHP = 100, FDMG = 34, FKILLS = 6, EYE_D = 0.22;
  var T = (window.AFRAME && AFRAME.THREE) || window.THREE;
  var _v = new T.Vector3(), _v2 = new T.Vector3(), _q = new T.Quaternion(), _rq = new T.Quaternion();
  function readCamPose(car) {
    if (!G._markerVisible) return; // keep last known pose while the marker is out of view
    var cam = G._camEl && G._camEl.object3D, root = G._root && G._root.object3D; if (!cam || !root) return;
    cam.updateMatrixWorld(); root.updateMatrixWorld();
    cam.getWorldPosition(_v); root.worldToLocal(_v); car.st.x = _v.x; car.st.z = _v.z;
    cam.getWorldQuaternion(_q); _v2.set(0, 0, -1).applyQuaternion(_q);
    root.getWorldQuaternion(_rq); _rq.invert(); _v2.applyQuaternion(_rq);
    car.st.h = Math.atan2(_v2.x, _v2.z);
  }
  function fpCam(st) {
    var e = G._camEl; if (!e) return;
    e.setAttribute('position', st.x.toFixed(3) + ' ' + EYE_D + ' ' + st.z.toFixed(3));
    e.setAttribute('rotation', '-4 ' + (-st.h * 180 / Math.PI + 180).toFixed(1) + ' 0');
  }

  G.modes.fps = {
    id: 'fps', name: 'FPS', icon: '🎯', actionLabel: 'ATEŞ', _hp: {}, _kills: {}, _fp: {}, _tr: [],
    buildArena: function (root) {
      arenaRing(root, FR, '#ff2d55');
      for (var i = 0; i < 4; i++) { var a = i / 4 * P2 + 0.4; var e = mk('a-box', { width: '0.26', height: '0.34', depth: '0.26', position: (Math.cos(a) * 0.95).toFixed(2) + ' 0.17 ' + (Math.sin(a) * 0.95).toFixed(2), material: 'shader: flat; color: #263042' }); e.setAttribute('data-arena', '1'); root.appendChild(e); }
    },
    makeModel: function (car, p) {
      car.el.appendChild(mk('a-cylinder', { radius: '0.08', height: '0.3', position: '0 0.15 0', material: 'shader: flat; color: ' + p.color }));
      car.el.appendChild(mk('a-sphere', { radius: '0.09', position: '0 0.36 0', material: 'shader: flat; color: ' + p.color }));
      car.el.appendChild(mk('a-cone', { 'radius-bottom': '0.05', 'radius-top': '0', height: '0.1', rotation: '90 0 0', position: '0 0.36 0.1', material: 'shader: flat; color: #fff' }));
      car.el.object3D.visible = (p.id !== G.localId);
    },
    reset: function (players) {
      var m = this; m._hp = {}; m._kills = {}; m._fp = {};
      players.forEach(function (p, i) { var c = G.cars[p.id]; m._hp[p.id] = FHP; m._kills[p.id] = 0; if (c) { var sp = spread(i, players.length, 1.15); c.st = { x: sp.x, z: sp.z, h: sp.h, spd: 0, y: 0, dead: 0 }; c.el.object3D.visible = (p.id !== G.localId); G.place(c); } });
      if (G.mode !== 'ar') { var l = G.cars[G.localId]; if (l) fpCam(l.st); }
    },
    onGo: function () { if (G.mode !== 'ar') { var l = G.cars[G.localId]; if (l) fpCam(l.st); } },
    step: function (dt, time) {
      var local = G.cars[G.localId];
      if (local && local.st && G.mode === 'ar' && G.state === 'playing') readCamPose(local);
      baseStep(this, dt, time);
      if (local && local.st && G.mode !== 'ar') fpCam(local.st);
    },
    onMsg: function (msg) { baseMsg(this, msg); },
    ai: function (car) {
      var s = car.st, tgt = null, bd = 1e9;
      G.eachCar(function (c, id) { if (id === car.id || c.st.dead > 0) return; var d = dist(s.x, s.z, c.st.x, c.st.z); if (d < bd) { bd = d; tgt = c; } });
      var steer = 0, action = false; if (tgt) { var dh = clampAngle(Math.atan2(tgt.st.x - s.x, tgt.st.z - s.z) - s.h); steer = Math.max(-1, Math.min(1, dh * 2.2)); action = bd < FR * 1.4 && Math.abs(dh) < 0.16; }
      return { steer: steer, gas: bd > 0.8 ? 1 : 0.2, action: action };
    },
    sim: function (car, dt, inp, time) {
      var s = car.st, me = car.id === G.localId;
      if (s.dead > 0) { s.dead -= dt; if (s.dead <= 0) this._respawn(car); G.place(car); return; }
      if (!(me && G.mode === 'ar')) { drive(s, dt, inp, 1.0); clampDisc(s, FR - 0.08); }
      G.place(car);
      if (inp.action) this._fire(car, time);
    },
    _respawn: function (car) { var sp = spread((Math.random() * 9) | 0, 6, 1.15); car.st.x = sp.x; car.st.z = sp.z; car.st.h = sp.h; car.st.spd = 0; car.st.dead = 0; this._hp[car.id] = FHP; if (car.id !== G.localId && car.el) car.el.object3D.visible = true; },
    _fire: function (car, time) {
      if (time - (this._fp[car.id] || 0) < 300) return; this._fp[car.id] = time;
      var s = car.st, m = this, hit = null, hd = 1e9;
      G.eachCar(function (c, id) { if (id === car.id || c.st.dead > 0) return; var dx = c.st.x - s.x, dz = c.st.z - s.z, d = Math.hypot(dx, dz); if (d > FR * 1.6) return; if (Math.abs(clampAngle(Math.atan2(dx, dz) - s.h)) < 0.14 && d < hd) { hd = d; hit = id; } });
      this._tracer(s); evL(car, 'shot');
      if (hit) {
        var tc = G.cars[hit]; m._hp[hit] = Math.max(0, (m._hp[hit] || FHP) - FDMG); if (tc) G.spark(tc.st.x, tc.st.z, '#ffd60a', 8, { y: 0.3, life: 0.3 });
        evL(car, 'hit', { x: tc ? tc.st.x : s.x, z: tc ? tc.st.z : s.z });
        if (m._hp[hit] <= 0) { m._kills[car.id] = (m._kills[car.id] || 0) + 1; if (tc) { tc.st.dead = 2.0; if (hit !== G.localId) tc.el.object3D.visible = false; } if (hit === G.localId) G.ev('died'); }
        else if (hit === G.localId) G.ev('hurt');
        G.send({ t: 'fhit', by: car.id, target: hit, hp: m._hp[hit], k: m._kills[car.id] });
      }
    },
    _tracer: function (s) { var len = FR * 1.6, e = mk('a-box', { depth: String(len), height: '0.012', width: '0.012', material: 'shader: flat; color: #ffe23a', position: (s.x + Math.sin(s.h) * len / 2).toFixed(2) + ' 0.2 ' + (s.z + Math.cos(s.h) * len / 2).toFixed(2), rotation: '0 ' + (s.h * 180 / Math.PI) + ' 0' }); e.setAttribute('data-arena', '1'); G._root.appendChild(e); this._tr.push({ el: e, life: 0.1 }); },
    msg: function (msg) { if (msg.t === 'fhit') { this._hp[msg.target] = msg.hp; this._kills[msg.by] = msg.k; var tc = G.cars[msg.target]; if (msg.hp <= 0) { if (tc) { tc.st.dead = 2.0; if (msg.target !== G.localId) tc.el.object3D.visible = false; } if (msg.target === G.localId) G.ev('died'); } else if (msg.target === G.localId) G.ev('hurt'); } },
    world: function (dt) { for (var i = this._tr.length - 1; i >= 0; i--) { var t = this._tr[i]; t.life -= dt; if (t.life <= 0) { if (t.el.parentNode) t.el.parentNode.removeChild(t.el); this._tr.splice(i, 1); } } },
    pack: function (c) { var s = c.st; return { id: c.id, x: round(s.x), z: round(s.z), h: round(s.h), dead: s.dead > 0 ? 1 : 0 }; },
    unpack: function (c, d) { c.target = { x: d.x, z: d.z, h: d.h }; c.st.x = d.x; c.st.z = d.z; c.st.h = d.h; if (!c.bot) { var wasDead = c.st.dead > 0; c.st.dead = d.dead ? 1 : 0; if (c.el) { if (d.dead && !wasDead) c.el.object3D.visible = false; else if (!d.dead && wasDead) c.el.object3D.visible = true; } } },
    standings: function () { var m = this, a = G._players.map(function (p) { return { id: p.id, name: p.name, color: p.color, score: m._kills[p.id] || 0, me: p.id === G.localId }; }); a.sort(function (x, y) { return y.score - x.score; }); return a.map(function (r) { r.label = r.score + ' 💀'; return r; }); },
    hud: function (local) { var st = this.standings(), hp = this._hp[G.localId]; if (hp == null) hp = FHP; return [{ v: Math.max(0, hp) + '', l: 'CAN' }, { v: (this._kills[G.localId] || 0) + '/' + FKILLS, l: 'VURUŞ' }, { v: myPos(st) + '/' + st.length, l: 'SIRA' }, { v: (local && local.st.dead > 0) ? 'YOK' : 'HAZIR', l: 'DURUM' }]; },
    over: function () { var m = this; return G.state === 'playing' && G._players.some(function (p) { return (m._kills[p.id] || 0) >= FKILLS; }); }
  };

})();
