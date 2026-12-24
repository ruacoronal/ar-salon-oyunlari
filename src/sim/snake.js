import { A, base, clamp, countdown, dist, nearest, range, rnd, wrap } from './core.js';

export const R = 12.5;
export const GAP = 0.34;             // gövde halkaları arası
const WIN = 3, V = 3.9;

const food = (s, x, z, big = 0) => { if (x == null) { const a = range(s, 0, 6.283), d = Math.sqrt(rnd(s)) * (R - 1); x = Math.cos(a) * d; z = Math.sin(a) * d; } s.food.push({ id: s.uid++, x: +x.toFixed(2), z: +z.toFixed(2), big }); };
function start(s) {
  s.rest = 0; s.food = []; s.pow = []; s.next = 6;
  s.ents.forEach((e, i) => {
    const a = (i + s.round * 0.5) / s.ents.length * 6.283;
    Object.assign(e, { x: Math.sin(a) * 8.5, z: Math.cos(a) * 8.5, h: wrap(a + Math.PI / 2 + 0.4), dead: 0, len: 9, tail: [], boost: 0, gh: 0, mag: 0 });
  });
  for (let i = 0; i < 16; i++) food(s);
}

function blocked(s, e, x, z, r = 0.42) {
  if (Math.hypot(x, z) > R - 0.25) return 'duvar';
  for (const o of s.ents) {
    if (o.dead || (e.gh > 0 && o !== e)) continue;
    if (o !== e && Math.hypot(o.x - x, o.z - z) < r) return o.id;
    for (let i = o === e ? 10 : 0; i < o.tail.length; i += 2) if (Math.hypot(o.tail[i] - x, o.tail[i + 1] - z) < r) return o.id;
  }
  return '';
}

export default {
  id: 'snake', name: 'Yılan', icon: '🐍', stick: true, buttons: { A: 'HIZLAN' }, blurb: 'Yem ye, uza, rakibi gövdene çarptır. Hayalet ve mıknatısı kap. 3 raunt alan kazanır.', minPlayers: 2,

  create(players, o, seed) { const s = base(players, seed, { round: 1, uid: 1, food: [], pow: [], diff: o.diff ?? 1 }); s.ents.forEach(e => { e.w = 0; e.eat = 0; }); start(s); return s; },

  step(s, inputs, dt, emit) {
    if (!countdown(s, dt, emit)) return;
    s.t += dt;
    if (s.rest > 0) {
      if ((s.rest -= dt) <= 0) {
        if (s.ents.some(e => e.w >= WIN)) { s.phase = 'end'; emit('end', {}); return; }
        s.round++; start(s); s.phase = 'count'; s.cd = 2.99; emit('round', { n: s.round });
      }
      return;
    }
    const died = [];
    for (const e of s.ents) {
      if (e.dead) continue;
      const inp = inputs[e.id] || { x: 0, y: 0, b: 0 };
      let want = Math.hypot(inp.x, inp.y) > 0.25 ? Math.atan2(inp.x, inp.y) : e.h;
      if (inp.assist) want = this.dodge(s, e, want, inp.assist);
      e.h = wrap(e.h + clamp(wrap(want - e.h), -7 * dt, 7 * dt));
      const fast = (inp.b & A) && e.len > 7;
      e.boost = fast ? 1 : 0; e.gh = Math.max(0, e.gh - dt); e.mag = Math.max(0, e.mag - dt);
      if (fast) e.len = Math.max(7, e.len - 2.2 * dt);
      const v = V * (fast ? 1.65 : 1);
      e.vx = Math.sin(e.h) * v; e.vz = Math.cos(e.h) * v; e.x += e.vx * dt; e.z += e.vz * dt;
      const T = e.tail;
      if (!T.length || Math.hypot(T[0] - e.x, T[1] - e.z) >= GAP) T.unshift(+e.x.toFixed(2), +e.z.toFixed(2));
      const n = Math.floor(e.len) * 2; if (T.length > n) T.length = n;
      const pi = s.pow.findIndex(p => dist(p, e) < 0.85); if (pi >= 0) { const [p] = s.pow.splice(pi, 1); e[p.k === 'hayalet' ? 'gh' : 'mag'] = 6; emit('power', { id: e.id, k: p.k, x: p.x, z: p.z }); }
      s.food = s.food.filter(f => { const d = dist(f, e); if (d < (e.mag ? 4 : inp.assist > 1 ? 1.6 : 0)) { f.x += (e.x - f.x) / d * 9 * dt; f.z += (e.z - f.z) / d * 9 * dt; } if (d > 0.65) return true; e.len = Math.min(60, e.len + (f.big ? 1 : 2)); e.eat++; emit('eat', { id: e.id, x: f.x, z: f.z }); return false; });
      const by = blocked(s, e, e.x, e.z);
      if (by) died.push([e, by]);
      e.pb = inp.b;
    }
    for (const [e, by] of died) {
      e.dead = 1; emit('die', { id: e.id, by: by === 'duvar' ? '' : by, x: e.x, z: e.z });
      for (let i = 0; i < e.tail.length && s.food.length < 40; i += 6) food(s, e.tail[i], e.tail[i + 1], 1);
      e.tail = [];
    }
    if (s.food.length < 14) food(s);
    if ((s.next -= dt) <= 0) { s.next = 8; if (s.pow.length < 2) { const a = range(s, 0, 6.283), d = range(s, 1, R - 2); s.pow.push({ id: s.uid++, k: rnd(s) < 0.5 ? 'hayalet' : 'miknatis', x: Math.cos(a) * d, z: Math.sin(a) * d }); } }
    const live = s.ents.filter(e => !e.dead);
    if (live.length <= 1) { const w = live[0]; if (w) w.w++; s.rest = 2.2; emit('roundwin', { id: w?.id || '', final: !!w && w.w >= WIN }); }
  },

  /** Gidilen yön kapalıysa ona en yakın açık yöne sapar. Dönüş süresi hesaba katılsın diye yay üzerinden bakılır. */
  dodge(s, e, want, lvl) {
    const need = lvl > 1 ? 3 : 1.7, free = h => { let x = e.x, z = e.z, a = e.h, d = 0; while (d < need) { a = wrap(a + clamp(wrap(h - a), -0.5, 0.5)); x += Math.sin(a) * 0.3; z += Math.cos(a) * 0.3; d += 0.3; if (blocked(s, e, x, z, 0.62)) return d; } return 9; };
    if (free(want) > need) return want;
    let best = want, bv = -Infinity;
    for (let k = 1; k <= 9; k++) for (const g of [1, -1]) { const h = want + g * k * 0.33, f = free(h), v = f * 3 - k * 0.33 - Math.abs(wrap(h - e.h)) * 0.25; if (v > bv) { bv = v; best = h; } }
    return best;
  },

  bot(s, e, m) {
    // Birkaç yönü ileri tarar; en uzun boş yol ile yeme yakınlığını birlikte puanlar.
    if (m.wait-- > 0) return m.inp;
    m.wait = [11, 6, 3][s.diff];
    const f = nearest(e, s.food).o; let best = e.h, bs = -Infinity;
    for (let k = -4; k <= 4; k++) {
      const h = e.h + k * 0.38; let free = 0;
      for (let d = 0.5; d < [2.4, 3.2, 3.8][s.diff]; d += 0.35) { if (blocked(s, e, e.x + Math.sin(h) * d, e.z + Math.cos(h) * d, 0.6)) break; free = d; }
      const goal = f ? Math.cos(wrap(Math.atan2(f.x - e.x, f.z - e.z) - h)) : 0;
      const v = Math.min(free, 2.6) * 2 + goal * 1.6 - Math.abs(k) * 0.05;
      if (v > bs) { bs = v; best = h; }
    }
    return m.inp = { x: Math.sin(best), y: Math.cos(best), b: 0 };
  },

  standings: s => [...s.ents].sort((a, b) => b.w - a.w || b.eat - a.eat).map(e => ({ id: e.id, score: `${e.w} raunt`, tie: e.w * 100 + e.eat })),
};
