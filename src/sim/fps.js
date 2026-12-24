// Nişancı: raunt, ekonomi, silahlar, bomba ve askerlerin yapay zekâsı. Ölçü: 10 birim = 1 m.
import { base, clamp, range, rnd, wrap } from './core.js';
import { GUNS, GEAR, MAPS, rayWorld, sees, flow } from './fpsdata.js';
export { GUNS, GEAR, MAPS };

export const FIRE = 1, RELOAD = 2, JUMP = 4, DUCK = 8, SCOPE = 16, USE = 32, HE = 64, FLASH = 128;
export const EYE = 16.4, CROUCH = 11, CT = 0, TR = 1;
const BODY = 2.9, FREEZE = 5, BUYTIME = 20, ROUND = 105, FUSE = 35, PLANT = 3, WINS = { bomba: 5, takim: 5 };
export const isBot = e => e.id.startsWith('bot');
export const gun = e => GUNS[e.w[e.cur]];
export const aimDir = (h, p) => [-Math.sin(h) * Math.cos(p), Math.sin(p), -Math.cos(h) * Math.cos(p)];
const inZone = (z, e) => z && e.x > z.x0 && e.x < z.x1 && e.z > z.z0 && e.z < z.z1;
export const siteAt = (s, e) => { const M = MAPS[s.map]; return inZone(M.A, e) ? 'A' : inZone(M.B, e) ? 'B' : ''; };
export const canBuy = (s, e) => !e.dead && (s.mode === 'dm' || (s.sub !== 'over' && s.live < BUYTIME));
export const foes = (s, a, b) => a !== b && (s.mode === 'dm' || a.team !== b.team);

// Işın ile dikey doğru parçası (x,z; y0..y1) arasındaki en yakın nokta r içindeyse ışın uzaklığı.
function rayPole(o, d, x, z, y0, y1, r) {
  const wx = o.x - x, wz = o.z - z, a = d[0] * d[0] + d[2] * d[2]; if (a < 1e-6) return Infinity;
  let t = -(wx * d[0] + wz * d[2]) / a, y = clamp(o.y + d[1] * t, y0, y1);
  t = -(wx * d[0] + (o.y - y) * d[1] + wz * d[2]); if (t <= 0) return Infinity;
  y = clamp(o.y + d[1] * t, y0, y1);
  return Math.hypot(wx + d[0] * t, o.y + d[1] * t - y, wz + d[2] * t) < r ? t : Infinity;
}
/** @returns {{t:number, part:'kafa'|'govde'|'bacak'}|null} */
export function hitBody(o, d, e, grow = 0) {
  const top = e.y, foot = e.f; let best = null;
  for (const [part, a, b, r] of [['kafa', top - 0.1, top + 0.7, 1.35], ['govde', foot + (top - foot) * 0.48, top - 3.1, 2.3], ['bacak', foot + 1, foot + (top - foot) * 0.48, 1.9]]) {
    const t = rayPole(o, d, e.x, e.z, a, Math.max(a + 0.1, b), r + grow); if (t < (best ? best.t - (part === 'kafa' ? 0 : 0.8) : Infinity)) best = { t, part };
  }
  return best;
}

/**
 * Nişan yardımı: nişangâha yatayda yakın ve görünen düşmanı seçer. Tam yardımda dikey nişan oyundan çıkar.
 * @returns {{o:object,h:number,p:number,a:number}|null}
 */
export function lockOn(s, M, e, lvl) {
  let best = null, bv = Infinity; const wide = lvl > 1 ? 0.17 : 0.05;
  for (const o of s.ents) {
    if (o.dead || !foes(s, e, o)) continue;
    const dx = o.x - e.x, dz = o.z - e.z, d = Math.hypot(dx, dz) || 1, h = Math.atan2(-dx, -dz), a = Math.abs(wrap(h - e.h)), y = o.y - 3.6, p = Math.atan2(y - e.y, d);
    if (d > 420 || a > wide + (lvl > 1 ? 4.5 : 2.5) / d || Math.abs(p - e.p) > (lvl > 1 ? 1.1 : 0.14)) continue;
    const v = a + d / 1500 - (o.id === e.tg ? 0.05 : 0); if (v >= bv) continue;
    if (sees(M, e, { x: o.x, y, z: o.z })) { bv = v; best = { o, h, p, a, d }; } else if (sees(M, e, o)) { bv = v; best = { o, h, p: Math.atan2(o.y - e.y, d), a, d }; }
  }
  return best;
}

/** Otomatik alışveriş: paranın yettiği en iyi tüfek, sonra zırh ve bomba. */
function autoBuy(s, e, emit) {
  const rich = s.mode === 'dm' ? 1e5 : e.$, L = [];
  if (!e.w[0]) L.push(rich >= 3750 ? e.team === CT ? 'm4' : 'ak' : rich >= 3350 && e.team === TR ? 'ak' : rich >= 2150 ? 'mp5' : '');
  for (const id of L) if (id) buy(s, e, id, emit);
  const cash = s.mode === 'dm' ? 1e5 : e.$; if (e.ar < 70) buy(s, e, cash >= 1000 ? 'kask' : 'kevlar', cash >= 650 ? emit : () => {});
  if (!e.he && (s.mode === 'dm' || e.$ >= 1200)) buy(s, e, 'he', emit);
}

function outfit(e, keep) {
  if (!keep) Object.assign(e, { w: ['', 'p9', 'bicak'], cur: 1, mag: [0, 15, 0], res: [0, 45, 0], ar: 0, hm: 0, he: 0, fl: 0, kit: 0 });
  else for (let i = 0; i < 2; i++) if (e.w[i]) { e.mag[i] = GUNS[e.w[i]].mag; e.res[i] = GUNS[e.w[i]].res; }
  Object.assign(e, { hp: 100, dead: 0, vx: 0, vz: 0, vy: 0, cd: 0, rl: 0, draw: 0.3, heat: 0, sc: 0, act: 0, blind: 0, inv: 0, pb: 0, seen: 0 });
  if (e.w[0]) e.cur = 0;
}

function spawn(s, e, n) {
  const M = MAPS[s.map]; let p;
  if (s.mode === 'dm') {
    const all = M.ct.concat(M.t), free = M.open ? all : [...M.walk.keys()].filter(k => M.walk[k]).map(M.at); let bd = -1;
    for (let i = 0; i < 14; i++) { const q = free[rnd(s) * free.length | 0], d = s.ents.reduce((m, o) => o === e || o.dead ? m : Math.min(m, Math.hypot(o.x - q.x, o.z - q.z)), 999); if (d > bd) { bd = d; p = q; } }
  } else { const L = e.team === CT ? M.ct : M.t; p = L[(n * 5 + 2) % L.length]; }
  Object.assign(e, { x: p.x, z: p.z, f: 0, y: EYE, h: Math.atan2(p.x, p.z), p: 0 });
}

function newRound(s, emit) {
  s.round++; s.sub = s.round === 1 ? 'buy' : 'buy'; s.live = 0; s.st = FREEZE; s.nades = []; s.win = -1; s.plan = rnd(s) < 0.5 ? 'A' : 'B';
  const n = [0, 0];
  for (const e of s.ents) { outfit(e, !e.dead && s.round > 1); spawn(s, e, n[e.team]++); e.c4 = 0; }
  s.bomb = null;
  if (s.mode === 'bomba') { const T = s.ents.filter(e => e.team === TR); if (T.length) { const c = T[rnd(s) * T.length | 0]; c.c4 = 1; } s.bomb = { st: 'el', x: 0, z: 0, tm: 0, site: '' }; }
  emit('fround', { n: s.round });
}

function endRound(s, team, why, emit) {
  if (s.sub === 'over') return;
  s.sub = 'over'; s.st = 4.5; s.win = team; s.sc[team]++;
  for (const e of s.ents) { const w = e.team === team; s.loss[e.team] = w ? 0 : s.loss[e.team]; e.$ = Math.min(16000, e.$ + (w ? 3000 : 1400 + Math.min(3, s.loss[e.team]) * 500)); }
  s.loss[1 - team]++;
  emit('rover', { team, why });
}

function buy(s, e, id, emit) {
  const g = GUNS[id], it = g || GEAR[id]; if (!it || it.price == null || !canBuy(s, e)) return;
  const free = s.mode === 'dm';
  if (!free && e.$ < it.price) { emit('nobuy', { id: e.id }); return; }
  if (g) { if (e.w[g.slot] === id && e.res[g.slot] === g.res) return; e.w[g.slot] = id; e.mag[g.slot] = g.mag; e.res[g.slot] = g.res; e.cur = g.slot; e.draw = 0.4; e.rl = 0; e.sc = 0; }
  else if (id === 'kevlar') { if (e.ar >= 100) return; e.ar = 100; } else if (id === 'kask') { if (e.ar >= 100 && e.hm) return; e.ar = 100; e.hm = 1; }
  else if (id === 'he') { if (e.he) return; e.he = 1; } else if (id === 'flas') { if (e.fl >= 2) return; e.fl++; } else if (id === 'kit') { if (e.kit || e.team !== CT) return; e.kit = 1; }
  if (!free) e.$ -= it.price;
  emit('buy', { id: e.id, it: id });
}

export default {
  id: 'fps', name: 'Nişancı', icon: '🎯', stick: true, buttons: { A: 'ATEŞ' }, minPlayers: 1,
  blurb: 'Para kazan, silah al, bombayı kur ya da durdur. Telefonun silahındır.',

  create(players, o, seed) {
    const s = base(players, seed, { map: o.map in MAPS ? o.map : 'tozlu', mode: o.mode || 'bomba', diff: o.diff ?? 1, real: o.move === 'gercek' ? 1 : 0, round: 0, sc: [0, 0], loss: [0, 0], nades: [], uid: 1, bomb: null, left: 180, sub: 'buy', st: 0, live: 0, win: -1, plan: 'A' });
    if (!MAPS[s.map].A && s.mode === 'bomba') s.mode = 'takim';
    s.phase = 'play';
    // Takımlar: insanlar sırayla dağılır, botlar az olan takımı tamamlar.
    const n = [0, 0];
    s.ents.sort((a, b) => isBot(a) - isBot(b));
    s.ents.forEach((e, i) => { e.i = i; const want = players.find(p => p.id === e.id).team; e.team = want === 0 || want === 1 ? want : n[0] <= n[1] ? 0 : 1; n[e.team]++; Object.assign(e, { $: 800, k: 0, d: 0, a: 0, score: 0, dead: 1, hits: {}, y: EYE, f: 0, p: 0, c4: 0 }); outfit(e, false); });
    if (s.mode === 'dm') { s.round = 1; s.sub = 'live'; s.ents.forEach(e => { spawn(s, e, 0); e.inv = 2; }); } else newRound(s, () => {});
    return s;
  },

  step(s, inputs, dt, emit) {
    if (s.phase === 'end') return;
    const M = MAPS[s.map]; s.t += dt;
    if (s.mode === 'dm') {
      const was = s.left; s.left = Math.max(0, s.left - dt); s.live += dt;
      if (Math.ceil(s.left) < Math.ceil(was) && s.left < 5 && s.left > 0) emit('tick', { n: Math.ceil(s.left) });
      if (!s.left || s.ents.some(e => e.k >= 25)) { s.phase = 'end'; emit('end', {}); return; }
    } else {
      s.st -= dt;
      if (s.sub === 'buy' && s.st <= 0) { s.sub = 'live'; s.st = ROUND; emit('go', {}); }
      else if (s.sub === 'live') { s.live += dt; if (s.st <= 0 && s.bomb?.st !== 'kurulu') endRound(s, CT, 'sure', emit); }
      else if (s.sub === 'over' && s.st <= 0) {
        if (Math.max(...s.sc) >= WINS[s.mode]) { s.phase = 'end'; emit('end', {}); return; }
        newRound(s, emit);
      }
    }
    for (const e of s.ents) {
      const inp = inputs[e.id] || { x: 0, y: 0, b: 0 };
      if (e.dead) { e.dead += dt; if (s.mode === 'dm' && e.dead > 3.5) { outfit(e, true); spawn(s, e, 0); e.inv = 2; emit('spawn', { id: e.id, x: e.x, y: 8, z: e.z }); } e.pb = inp.b; continue; }
      if (inp.auto & 2 && e.ab !== s.round * 100 + e.d && canBuy(s, e)) { e.ab = s.round * 100 + e.d; autoBuy(s, e, emit); }
      if (inp.c) this.command(s, e, inp.c, emit);
      this.move(s, M, e, inp, dt, emit); this.arms(s, M, e, inp, dt, emit);
      if (s.mode === 'bomba') this.c4(s, M, e, inp, dt, emit);
      e.pb = inp.b;
    }
    // Askerler birbirinin içinden geçemez.
    const up = s.ents.filter(e => !e.dead); for (let i = 0; i < up.length; i++) for (let j = i + 1; j < up.length; j++) { const a = up[i], b = up[j], dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) || 0.01; if (d < 6 && Math.abs(a.f - b.f) < 12) { const k = (6 - d) / 2 / d * Math.min(1, dt * 14); a.x -= dx * k; a.z -= dz * k; b.x += dx * k; b.z += dz * k; } }
    this.throwables(s, M, dt, emit);
    if (s.mode === 'bomba') this.fuse(s, dt, emit);
    if (s.mode !== 'dm' && s.sub === 'live') {
      const live = [0, 0]; s.ents.forEach(e => { if (!e.dead) live[e.team]++; });
      if (!live[CT]) endRound(s, TR, 'yok', emit); else if (!live[TR] && s.bomb?.st !== 'kurulu') endRound(s, CT, 'yok', emit);
    }
  },

  command(s, e, c, emit) {
    const [k, v] = String(c).split(':');
    if (k === 'b') buy(s, e, v, emit);
    if (k === 'w') { const n = +v; if (n !== e.cur && e.w[n]) { e.cur = n; e.draw = 0.45; e.rl = 0; e.sc = 0; e.heat = 0; emit('draw', { id: e.id }); } }
  },

  move(s, M, e, inp, dt, emit) {
    if (inp.h != null) { e.h = wrap(inp.h); e.p = clamp(inp.p, -1.5, 1.5); }
    e.blind = Math.max(0, e.blind - dt); e.inv = Math.max(0, e.inv - dt);
    const g = gun(e), duck = inp.eye ? inp.eye < 12.5 : !!(inp.b & DUCK), frozen = s.sub === 'buy' || e.act > 0;
    if (inp.abs) { e.x = inp.abs[0]; e.z = inp.abs[1]; e.f = 0; e.vx = e.vz = 0; } else {
      const sn = Math.sin(e.h), cs = Math.cos(e.h), L = Math.max(1, Math.hypot(inp.x, inp.y));
      const max = frozen ? 0 : (inp.eye ? 30 : 41) * g.spd * (duck && !inp.eye ? 0.5 : 1) * (e.sc ? 0.45 : 1), tx = (inp.x * cs - inp.y * sn) / L * max, tz = (-inp.x * sn - inp.y * cs) / L * max;
      const k = 1 - Math.exp(-dt * (e.f > 0.01 && e.vy ? 2.5 : 11)); e.vx += (tx - e.vx) * k; e.vz += (tz - e.vz) * k;
      e.x += e.vx * dt + (frozen ? 0 : inp.dx || 0); e.z += e.vz * dt + (frozen ? 0 : inp.dz || 0);
      // Zıplama ve sandık üstüne çıkma
      let ground = 0; for (const b of M.boxes) if (e.x > b.x0 - 1 && e.x < b.x1 + 1 && e.z > b.z0 - 1 && e.z < b.z1 + 1 && b.h <= e.f + 1.6) ground = Math.max(ground, b.h);
      if ((inp.b & JUMP) && !(e.pb & JUMP) && e.f <= ground + 0.05 && !frozen) { e.vy = 47; emit('jump', { id: e.id }); }
      e.vy -= 128 * dt; e.f += e.vy * dt; if (e.f <= ground) { e.f = ground; e.vy = 0; }
      for (const b of M.boxes) {
        if (e.f > b.h - 1.6) continue;
        const cx = clamp(e.x, b.x0, b.x1), cz = clamp(e.z, b.z0, b.z1), dx = e.x - cx, dz = e.z - cz, d = Math.hypot(dx, dz);
        if (d >= BODY) continue;
        if (d > 1e-4) { e.x = cx + dx / d * BODY; e.z = cz + dz / d * BODY; } else { const o = [[e.x - b.x0, -1, 0], [b.x1 - e.x, 1, 0], [e.z - b.z0, 0, -1], [b.z1 - e.z, 0, 1]].sort((p, q) => p[0] - q[0])[0]; e.x += o[1] * (o[0] + BODY); e.z += o[2] * (o[0] + BODY); }
      }
      e.x = clamp(e.x, -M.sx + 3, M.sx - 3); e.z = clamp(e.z, -M.sz + 3, M.sz - 3);
    }
    const eye = inp.eye ? clamp(inp.eye, 5, 21) : duck ? CROUCH : EYE, cur = e.y - e.f; e.y = e.f + cur + (eye - cur) * Math.min(1, dt * 12);
    const sp = Math.hypot(e.vx, e.vz); e.stp = (e.stp || 0) + sp * dt; if (e.stp > 17 && sp > 22) { e.stp = 0; emit('step', { id: e.id, x: e.x, z: e.z }); }
  },

  arms(s, M, e, inp, dt, emit) {
    const T = inp.assist && s.sub !== 'buy' && !e.blind ? lockOn(s, M, e, inp.assist) : null; e.lk = T ? (T.o.id === e.tg ? (e.lk || 0) + dt : 0) : 0; e.tg = T ? T.o.id : '';
    const g = gun(e), c = e.cur, self = !!(inp.auto & 1) && !!T && e.lk > 0.1 && (!g.melee || T.d < g.melee), hot = !!(inp.b & FIRE) || self, edge = hot && !(e.pb & FIRE);
    e.cd = Math.max(0, e.cd - dt); e.draw = Math.max(0, e.draw - dt); e.heat = Math.max(0, e.heat - dt * (g.rec || 0.1) * (hot ? 0.35 : 1.6));
    if ((inp.b & SCOPE) && !(e.pb & SCOPE) && g.zoom && !e.rl) e.sc = e.sc ? 0 : 1;
    if (e.rl > 0) { e.rl -= dt; if (e.rl <= 0) { e.rl = 0; const n = Math.min(g.mag - e.mag[c], e.res[c]); e.mag[c] += n; e.res[c] -= s.mode === 'dm' ? 0 : n; emit('loaded', { id: e.id }); } }
    e.calm = T ? 0 : (e.calm || 0) + dt; const lazy = inp.auto & 1 && e.calm > 1.3 && e.mag[c] < g.mag * 0.5;
    if (!e.rl && g.mag && e.res[c] > 0 && (lazy || (e.mag[c] < g.mag && (inp.b & RELOAD) && !(e.pb & RELOAD)) || (!e.mag[c] && !e.cd))) { e.rl = g.rl; e.sc = 0; emit('reload', { id: e.id }); }
    if (s.sub === 'buy' || e.act > 0) return;
    for (const [bit, key, k] of [[HE, 'he', 'he'], [FLASH, 'fl', 'fl']]) if ((inp.b & bit) && !(e.pb & bit) && e[key] > 0) {
      e[key]--; const d = aimDir(e.h, e.p + 0.14); s.nades.push({ id: s.uid++, k, by: e.id, x: e.x + d[0] * 4, y: e.y - 1, z: e.z + d[2] * 4, vx: d[0] * 105 + e.vx * 0.5, vy: d[1] * 105 + 22, vz: d[2] * 105 + e.vz * 0.5, tm: 1.7 }); emit('toss', { id: e.id, k });
    }
    if (e.rl || e.cd || e.draw || !(g.semi || g.melee ? edge || self || (hot && e.held > 0.32) : hot)) { e.held = hot ? (e.held || 0) + dt : 0; return; }
    e.held = 0; const slow = self && g.semi ? Math.max(g.cd, 0.24) : g.cd;
    if (g.melee) {
      e.cd = g.cd; const d = T && T.d < g.melee ? aimDir(T.h, T.p) : aimDir(e.h, e.p); let best = null, who = null;
      for (const o of s.ents) if (!o.dead && foes(s, e, o)) { const t = hitBody(e, d, o, 2.5); if (t && t.t < g.melee && (!best || t.t < best.t)) { best = t; who = o; } }
      emit('slash', { id: e.id, hit: who ? 1 : 0 }); if (who) { const back = Math.cos(who.h - e.h) > 0.6; this.hurt(s, who, back ? 180 : g.dmg, e, 'bicak', 'govde', emit, { x: who.x, y: who.y - 3, z: who.z }); }
      return;
    }
    if (!e.mag[c]) { if (edge) emit('dry', { id: e.id }); return; }
    e.cd = slow; e.mag[c]--; e.inv = 0;
    const sp = Math.hypot(e.vx, e.vz) / 40, air = e.vy ? 0.05 : 0, spread = (g.zoom && e.sc ? g.scope : g.spr) * (1 + sp * (g.mv || 1)) * (e.y - e.f < 13 ? 0.75 : 1) + e.heat * 0.55 + air;
    // Nişan zaten düşmanın üstündeyse oyuncunun nişanı geçerli; değilse mermi kilitli düşmana gider.
    const raw = aimDir(e.h, e.p + e.heat * 0.4), own = T && s.ents.some(o => !o.dead && foes(s, e, o) && (hitBody(e, raw, o)?.t ?? 1e9) < rayWorld(M, e.x, e.y, e.z, ...raw, 900)), aid = T && !own, ah = aid ? T.h : e.h, ap = aid ? T.p : e.p + e.heat * 0.4;
    const wob = inp.assist > 1 ? (g.zoom && T ? 0.08 : 0.5) : 1, dmg = {}, L = []; let end = null;
    for (let i = 0; i < (g.pellets || 1); i++) {
      const a = range(s, 0, 6.283), r = Math.sqrt(rnd(s)) * spread * wob, d = aimDir(ah + Math.cos(a) * r, ap + Math.sin(a) * r);
      let t = rayWorld(M, e.x, e.y, e.z, d[0], d[1], d[2], 900), who = null, part = '';
      for (const o of s.ents) if (!o.dead && foes(s, e, o)) { const q = hitBody(e, d, o, isBot(e) ? 0 : inp.assist ? 0.35 : 0); if (q && q.t < t) { t = q.t; who = o; part = q.part; } }
      L.push([+d[0].toFixed(3), +d[1].toFixed(3), +d[2].toFixed(3), +t.toFixed(1), who ? 1 : 0]);
      if (who) { const n = g.dmg * (1 - g.fall * Math.min(1, t / 320)) * (part === 'kafa' ? 3.8 : part === 'bacak' ? 0.75 : 1), q = dmg[who.id] ||= { who, n: 0, part }; q.n += n; if (part === 'kafa') q.part = part; q.at = { x: e.x + d[0] * t, y: e.y + d[1] * t, z: e.z + d[2] * t }; }
    }
    e.heat = Math.min(0.13, e.heat + g.bloom + 0.0001); if (g.zoom) e.sc = e.sc ? 2 : 0;
    emit('shot', { id: e.id, w: e.w[c], x: +e.x.toFixed(1), y: +e.y.toFixed(1), z: +e.z.toFixed(1), r: L, up: g.up });
    if (e.sc === 2) e.sc = 0;
    for (const k in dmg) this.hurt(s, dmg[k].who, dmg[k].n, e, e.w[c], dmg[k].part, emit, dmg[k].at, g.pen);
  },

  hurt(s, o, n, by, w, part, emit, at, pen = 0.55) {
    if (o.dead || o.inv > 0 || s.sub === 'over' && s.mode !== 'dm' && by !== o && !s.bomb) return;
    if (o.ar > 0 && (part !== 'kafa' || o.hm) && part !== 'bacak') { const soak = n * (1 - pen); o.ar = Math.max(0, Math.round(o.ar - soak)); n *= pen; }
    n = Math.max(1, Math.round(n)); const real = Math.min(o.hp, n); o.hp -= n; if (by) { o.hits[by.id] = (o.hits[by.id] || 0) + real; o.from = [by.x, by.z]; o.hurtAt = s.t; }
    const ev = { id: o.id, by: by?.id || '', n: real, part, w, x: +at.x.toFixed(1), y: +at.y.toFixed(1), z: +at.z.toFixed(1) };
    if (o.hp > 0) { emit('hurt', ev); return; }
    o.hp = 0; o.dead = 0.01; o.d++; o.sc = 0; o.act = 0;
    if (o.c4) { o.c4 = 0; Object.assign(s.bomb, { st: 'yerde', x: o.x, z: o.z }); emit('c4drop', { x: o.x, z: o.z }); }
    let help = '';
    for (const k in o.hits) if (k !== by?.id && o.hits[k] >= 40) { const a = s.ents.find(e => e.id === k); if (a && foes(s, a, o)) { a.a++; help = a.id; } }
    o.hits = {};
    if (by && by !== o) { by.k++; by.$ = Math.min(16000, by.$ + (GUNS[w]?.reward ?? 300)); }
    emit('kill', { ...ev, help });
  },

  throwables(s, M, dt, emit) {
    s.nades = s.nades.filter(n => {
      n.tm -= dt; n.vy -= 150 * dt;
      for (const ax of ['x', 'y', 'z']) {
        const old = n[ax]; n[ax] += n['v' + ax] * dt;
        const hit = n.y < 0.8 || M.boxes.some(b => n.x > b.x0 - 0.6 && n.x < b.x1 + 0.6 && n.z > b.z0 - 0.6 && n.z < b.z1 + 0.6 && n.y < b.h + 0.6);
        if (hit) { if (Math.abs(n['v' + ax]) > 25) emit('bounce', { x: n.x, z: n.z }); n[ax] = old; n['v' + ax] *= -0.42; for (const o of ['x', 'y', 'z']) if (o !== ax) n['v' + o] *= 0.72; }
      }
      if (n.tm > 0) return true;
      const by = s.ents.find(e => e.id === n.by), at = { x: n.x, y: n.y + 2, z: n.z };
      emit(n.k === 'he' ? 'boom' : 'flashbang', { x: +n.x.toFixed(1), y: +n.y.toFixed(1), z: +n.z.toFixed(1), by: n.by });
      for (const e of s.ents) {
        if (e.dead) continue; const d = Math.hypot(e.x - n.x, e.y - 5 - n.y, e.z - n.z); if (!sees(M, at, { x: e.x, y: e.y, z: e.z }) && d > 12) continue;
        if (n.k === 'he') { if (d < 60 && (e === by || !by || foes(s, by, e))) this.hurt(s, e, 105 * (1 - d / 62), by, 'he', 'govde', emit, { x: e.x, y: e.y - 4, z: e.z }); }
        else { const f = aimDir(e.h, e.p), c = ((n.x - e.x) * f[0] + (n.y - e.y) * f[1] + (n.z - e.z) * f[2]) / (d || 1), q = clamp(1.25 - d / 230, 0, 1) * (c > 0.35 ? 1 : c > -0.2 ? 0.5 : 0.2); if (q > 0.1) { e.blind = Math.max(e.blind, 3.4 * q); emit('blind', { id: e.id, q: +q.toFixed(2) }); } }
      }
      return false;
    });
  },

  c4(s, M, e, inp, dt, emit) {
    const B = s.bomb; if (!B || s.sub === 'buy') { e.act = 0; return; }
    if (B.st === 'yerde' && e.team === TR && Math.hypot(e.x - B.x, e.z - B.z) < 7) { e.c4 = 1; B.st = 'el'; emit('c4get', { id: e.id }); }
    const use = !!(inp.b & USE), still = Math.hypot(e.vx, e.vz) < 9;
    if (e.c4 && use && s.sub === 'live' && siteAt(s, e)) {
      if (!e.act) emit('planting', { id: e.id }); e.act += dt / PLANT;
      if (e.act >= 1) { e.act = 0; e.c4 = 0; Object.assign(B, { st: 'kurulu', x: e.x, z: e.z, tm: FUSE, site: siteAt(s, e), by: e.id }); e.$ = Math.min(16000, e.$ + 300); emit('planted', { id: e.id, site: B.site, x: e.x, z: e.z }); }
      return;
    }
    if (B.st === 'kurulu' && e.team === CT && use && Math.hypot(e.x - B.x, e.z - B.z) < 13 && (still || e.act)) {
      if (!e.act) emit('defusing', { id: e.id }); e.act += dt / (e.kit ? 5 : 8);
      if (e.act >= 1) { e.act = 0; B.st = 'sokuldu'; e.$ = Math.min(16000, e.$ + 300); emit('defused', { id: e.id }); endRound(s, CT, 'imha', emit); }
      return;
    }
    e.act = 0;
  },

  fuse(s, dt, emit) {
    const B = s.bomb; if (B?.st !== 'kurulu') return;
    const was = B.tm; B.tm -= dt; const gap = B.tm > 15 ? 1 : B.tm > 6 ? 0.5 : 0.22; if (Math.floor(was / gap) !== Math.floor(B.tm / gap)) emit('beep', { x: B.x, z: B.z, l: +B.tm.toFixed(1) });
    if (B.tm > 0) return;
    B.st = 'patladi'; emit('boom', { x: B.x, y: 3, z: B.z, big: 1 }); endRound(s, TR, 'bomba', emit);
    for (const e of s.ents) { const d = Math.hypot(e.x - B.x, e.z - B.z); if (!e.dead && d < 150) this.hurt(s, e, 260 * (1 - d / 150), null, 'c4', 'govde', emit, { x: e.x, y: 8, z: e.z }); }
  },

  // ------------------------------------------------------------------ yapay zekâ
  /** İstemci tahmini raunt sınırını kendi başına geçmesin. */
  hold: s => s.mode !== 'dm' && s.st < 0.05,

  bot(s, e, m) {
    const M = MAPS[s.map], D = [{ re: 1.15, err: 0.15, turn: 2.6, burst: 3 }, { re: 0.65, err: 0.075, turn: 4, burst: 5 }, { re: 0.28, err: 0.03, turn: 7, burst: 9 }][s.diff];
    m.h ??= e.h; m.p ??= 0; m.n = (m.n || 0) + 1;
    const out = { x: 0, y: 0, b: 0, h: m.h, p: m.p };
    if (e.dead) { m.foe = null; m.path = null; m.bought = 0; m.h = null; return out; }
    if (m.round !== s.round || m.wasDead) { m.round = s.round; m.bought = 0; m.goal = null; m.foe = null; m.h = e.h; m.p = 0; m.role = null; }
    // Alışveriş: paraya göre
    if (!m.bought && canBuy(s, e)) {
      const $ = s.mode === 'dm' ? 99999 : e.$, L = [], pick = rnd(s);
      if (!e.w[0]) { if ($ >= 5700 && pick < 0.25) L.push('awp'); else if ($ >= 3600) L.push(e.team === CT ? 'm4' : 'ak'); else if ($ >= 2700 && e.team === TR) L.push('ak'); else if ($ >= 2300) L.push(pick < 0.7 ? 'mp5' : 'pompali'); else if ($ >= 1350 && pick < 0.4) L.push('deagle'); }
      const left = $ - L.reduce((a, i) => a + GUNS[i].price, 0); if (e.ar < 60) L.push(left >= 1000 ? 'kask' : left >= 650 ? 'kevlar' : ''); if (left > 1700 && pick > 0.5) L.push('he'); if (left > 1500 && e.team === CT && pick < 0.35) L.push('kit');
      m.shop = L.filter(Boolean); m.bought = 1;
    }
    if (m.shop?.length && m.n % 12 === 0) out.c = 'b:' + m.shop.shift();
    if (s.sub === 'buy') return out;

    // Algı: saniyede ~8 kez, görüş alanındaki ve duvarla kesilmeyen düşmanlar
    if (m.n % 8 === e.i % 8) {
      let best = null, bd = 1e9;
      for (const o of s.ents) {
        if (o.dead || !foes(s, e, o)) continue;
        const dx = o.x - e.x, dz = o.z - e.z, d = Math.hypot(dx, dz), a = Math.abs(wrap(Math.atan2(-dx, -dz) - m.h)), close = d < 45;
        if (d > 420 || (a > (close ? 1.9 : 0.95) && m.foe !== o.id)) continue;
        if (!sees(M, e, o) && !sees(M, e, { x: o.x, y: o.y - 5, z: o.z })) continue;
        const v = d * (m.foe === o.id ? 0.6 : 1); if (v < bd) { bd = v; best = o; }
      }
      if (best) { if (m.foe !== best.id) { m.foe = best.id; m.re = D.re * range(s, 0.7, 1.4) * (bd < 60 ? 0.7 : 1); m.ex = range(s, -1, 1) * D.err * 2.4; m.ey = range(s, -1, 1) * D.err; } m.last = { x: best.x, z: best.z, t: s.t }; m.vis = s.t; }
      else if (m.foe && s.t - m.vis > 0.5) m.foe = null;
      if (!m.foe && e.hurtAt > s.t - 0.4 && e.from) { m.last = { x: e.from[0], z: e.from[1], t: s.t }; m.look = Math.atan2(-(e.from[0] - e.x), -(e.from[1] - e.z)); m.lookT = s.t + 1; }
    }
    const foe = m.foe && s.ents.find(o => o.id === m.foe && !o.dead), g = gun(e), B = s.bomb;
    let wantH = null, wantP = 0, mv = null, busy = false;

    // Bomba işleri
    if (s.mode === 'bomba' && B) {
      if (e.c4 && siteAt(s, e) === s.plan && (!foe || m.pl)) { const z = M[s.plan]; if (m.pl || Math.hypot(e.x - z.x, e.z - z.z) < 26) { m.pl = 1; out.b |= USE; busy = true; } } else m.pl = 0;
      if (B.st === 'kurulu' && e.team === CT && Math.hypot(e.x - B.x, e.z - B.z) < 10) { const near = s.ents.filter(o => !o.dead && o.team === CT).sort((a, b) => Math.hypot(a.x - B.x, a.z - B.z) - Math.hypot(b.x - B.x, b.z - B.z))[0]; if (near === e && (!foe || e.act > 0.5 || B.tm < 9)) { out.b |= USE; busy = true; wantP = -0.7; } }
    }

    if (foe && !busy) {
      const dx = foe.x - e.x, dz = foe.z - e.z, d = Math.hypot(dx, dz), head = s.diff === 2 && d < 90, ty = foe.y - (head ? 0 : 3.6);
      m.re -= 1 / 60; const settle = Math.max(0.12, 1 - Math.max(0, -m.re) * 1.5);
      wantH = Math.atan2(-dx, -dz) + m.ex * settle; wantP = Math.atan2(ty - e.y, d) + m.ey * settle - e.heat * 0.35;
      const off = Math.abs(wrap(wantH - m.h)) + Math.abs(wantP - m.p);
      if (m.n % 34 === 0) { m.ex = range(s, -1, 1) * D.err; m.ey = range(s, -1, 1) * D.err * 0.6; m.str = rnd(s) < 0.4 ? 0 : rnd(s) < 0.5 ? 1 : -1; }
      const fire = m.re < 0 && off < 0.05 + 3 / d && !e.blind;
      if (g.zoom && d > 60 && !e.sc && !e.rl && !(e.pb & SCOPE)) out.b |= SCOPE;
      if (fire && (!g.zoom || e.sc || d < 45)) { m.bu = (m.bu || 0) + 1 / 60; const max = d < 70 ? 1.2 : (d < 150 ? D.burst : Math.min(3, D.burst)) * g.cd; if (m.bu < max || g.semi) { if (!g.semi || m.n % Math.max(6, Math.round(g.cd * 75)) === 0) out.b |= FIRE; } else if (m.bu > max + 0.28) m.bu = 0; } else m.bu = 0;
      if (!e.mag[e.cur] && d < 90 && e.cur === 0 && e.mag[1]) out.c = 'w:1';
      if (e.he && d > 70 && d < 190 && !m.re2 && rnd(s) < 0.006) { out.b |= HE; m.re2 = 1; }
      // Çatışırken sağa sola oyna; uzaksa ve tüfekliyse yaklaş
      mv = { x: (m.str || 0) * 0.75, y: d > 220 && g.fall > 0.3 ? 0.8 : d < 40 ? -0.4 : 0 }; if (g.zoom && e.sc) mv = { x: 0, y: 0 };
    } else if (!busy) {
      if (e.cur !== 0 && e.w[0] && (e.mag[0] || e.res[0])) out.c ||= 'w:0';
      if (g.mag && e.mag[e.cur] < g.mag * 0.45 && !e.rl) out.b |= RELOAD; if (e.sc) out.b |= e.pb & SCOPE ? 0 : SCOPE;
      const way = this.route(s, M, e, m); if (way) { const dx = way.x - e.x, dz = way.z - e.z, L = Math.hypot(dx, dz) || 1, sn = Math.sin(m.h), cs = Math.cos(m.h); const sp = m.hold ? 0 : 0.95; mv = { x: (dx * cs - dz * sn) / L * sp, y: (-dx * sn - dz * cs) / L * sp }; wantH = Math.atan2(-dx, -dz); }
      if (m.hold) wantH = m.guard + Math.sin(s.t * 0.8 + e.i) * 0.7;
      if (m.lookT > s.t) wantH = m.look;
    }
    if (wantH != null) { const d = wrap(wantH - m.h), k = D.turn / 60; m.h = wrap(m.h + clamp(d * 0.22, -k, k)); }
    m.p += clamp((wantP - m.p) * 0.2, -0.05, 0.05);
    // Takılırsa zıpla ve yana kay
    if (mv && Math.hypot(mv.x, mv.y) > 0.5 && Math.hypot(e.vx, e.vz) < 6) { m.stuck = (m.stuck || 0) + 1; if (m.stuck > 30) { out.b |= JUMP; mv.x += m.stuck % 80 < 40 ? 1 : -1; if (m.stuck > 100) { m.goal = null; m.stuck = 0; } } } else m.stuck = 0;
    if (mv) { out.x = mv.x; out.y = mv.y; }
    if (e.blind > 0.5) { out.b &= ~FIRE; }
    out.h = m.h; out.p = m.p; return out;
  },

  /** Botun gideceği hedefi seçer, akış haritasında bir sonraki noktayı verir. */
  route(s, M, e, m) {
    const B = s.bomb, here = M.cell(e.x, e.z); let goal = null; m.hold = false;
    const pt = z => M.cell(z.x, z.z), free = k => { if (k >= 0 && M.walk[k]) return k; for (const d of [1, -1, M.w, -M.w, M.w + 1, -M.w - 1, 2, -2]) if (M.walk[k + d]) return k + d; return -1; };
    const wander = () => { if (m.goal == null || m.d?.[here] < 2 || s.t > m.until) { const w = [...M.walk.keys()].filter(k => M.walk[k]); m.goal = w[rnd(s) * w.length | 0]; m.until = s.t + 14; } return m.goal; };
    if (m.last && s.t - m.last.t < 7) goal = M.cell(m.last.x, m.last.z);
    if (s.mode === 'bomba' && B) {
      if (B.st === 'kurulu') { const k = pt(B); if (e.team === CT) goal = k; else { goal = goal ?? k; if (Math.hypot(e.x - B.x, e.z - B.z) < 45) { m.hold = true; m.guard = Math.atan2(-(e.x - B.x), -(e.z - B.z)); } } }
      else if (e.team === TR) { if (B.st === 'yerde') goal = pt(B); else if (e.c4) goal = pt(M[s.plan]); else if (goal == null) { goal = pt(M[s.plan]); if (siteAt(s, e) === s.plan) { m.hold = true; m.guard = e.i * 1.6; } } }
      else if (goal == null) { m.role ??= e.i % 2 ? 'A' : 'B'; goal = pt(M[m.role]); const z = M[m.role]; if (Math.hypot(e.x - z.x, e.z - z.z) < 34) { m.hold = true; m.guard = Math.atan2(e.x, e.z) + e.i; if (s.live > 55) m.role = s.plan; } }
    }
    if (goal == null) goal = wander();
    goal = free(goal); if (goal < 0 || here < 0) return null;
    if (m.fk !== goal) { m.fk = goal; m.d = flow(M, goal); }
    const d = m.d; if (!d) return null; if (m.hold) return null;
    // Görüş hattındaki en ileri hücreye yürü: köşeleri doğal döner.
    let k = free(here), best = k; if (k < 0) return null;
    for (let i = 0; i < 6; i++) { let n = -1; for (const o of [1, -1, M.w, -M.w]) if (d[k + o] >= 0 && d[k + o] < d[k]) { n = k + o; if (o === m.dir) break; } if (n < 0) break; const a = M.at(n); if (i && !clear(M, e, a)) break; m.dir = n - k; best = k = n; }
    const p = M.at(best); return best === here && d[here] === 0 ? null : p;
  },

  standings(s) {
    const L = [...s.ents].sort((a, b) => (s.mode === 'dm' ? 0 : s.sc[b.team] - s.sc[a.team]) || b.k - a.k || a.d - b.d);
    return L.map(e => ({ id: e.id, score: `${e.k}/${e.d}`, tie: (s.mode === 'dm' ? 0 : s.sc[e.team] * 1e4) + e.k * 100 - e.d, team: e.team }));
  },
};

function clear(M, a, b) {
  const L = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(L / 3), nx = -(b.z - a.z) / (L || 1) * 3, nz = (b.x - a.x) / (L || 1) * 3;
  for (let i = 1; i <= n; i++) for (const o of [-1, 1]) { const k = M.cell(a.x + (b.x - a.x) * i / n + nx * o, a.z + (b.z - a.z) * i / n + nz * o); if (k < 0 || !M.walk[k]) return false; }
  return true;
}
