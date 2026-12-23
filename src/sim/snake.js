import { A, base, clamp, countdown, dist, nearest, range, rnd, wrap } from './core.js';

export const R = 9;
export const GAP = 0.34;             // gövde halkaları arası
const WIN = 3, V = 3.6;

const food = (s, x, z, big = 0) => { if (x == null) { const a = range(s, 0, 6.283), d = Math.sqrt(rnd(s)) * (R - 1); x = Math.cos(a) * d; z = Math.sin(a) * d; } s.food.push({ id: s.uid++, x: +x.toFixed(2), z: +z.toFixed(2), big }); };
function start(s) {
  s.rest = 0; s.food = [];
  s.ents.forEach((e, i) => {
    const a = (i + s.round * 0.5) / s.ents.length * 6.283;
    Object.assign(e, { x: Math.sin(a) * 6, z: Math.cos(a) * 6, h: wrap(a + Math.PI / 2 + 0.4), dead: 0, len: 9, tail: [], boost: 0 });
  });
  for (let i = 0; i < 10; i++) food(s);
}

function blocked(s, e, x, z, r = 0.42) {
  if (Math.hypot(x, z) > R - 0.25) return 'duvar';
  for (const o of s.ents) {
    if (o.dead) continue;
    if (o !== e && Math.hypot(o.x - x, o.z - z) < r) return o.id;
    for (let i = o === e ? 10 : 0; i < o.tail.length; i += 2) if (Math.hypot(o.tail[i] - x, o.tail[i + 1] - z) < r) return o.id;
  }
  return '';
}

export default {
  id: 'snake', name: 'Yılan', icon: '🐍', stick: true, buttons: { A: 'HIZLAN' }, blurb: 'Yem ye, uza, rakibi gövdene çarptır. 3 raunt alan kazanır.', minPlayers: 2,

  create(players, o, seed) { const s = base(players, seed, { round: 1, uid: 1, food: [] }); s.ents.forEach(e => { e.w = 0; e.eat = 0; }); start(s); return s; },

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
      if (Math.hypot(inp.x, inp.y) > 0.25) e.h = wrap(e.h + clamp(wrap(Math.atan2(inp.x, inp.y) - e.h), -4.6 * dt, 4.6 * dt));
      const fast = (inp.b & A) && e.len > 7;
      e.boost = fast ? 1 : 0;
      if (fast) e.len = Math.max(7, e.len - 2.2 * dt);
      const v = V * (fast ? 1.65 : 1);
      e.vx = Math.sin(e.h) * v; e.vz = Math.cos(e.h) * v; e.x += e.vx * dt; e.z += e.vz * dt;
      const T = e.tail;
      if (!T.length || Math.hypot(T[0] - e.x, T[1] - e.z) >= GAP) T.unshift(+e.x.toFixed(2), +e.z.toFixed(2));
      const n = Math.floor(e.len) * 2; if (T.length > n) T.length = n;
      s.food = s.food.filter(f => { if (dist(f, e) > 0.6) return true; e.len = Math.min(60, e.len + (f.big ? 1 : 2)); e.eat++; emit('eat', { id: e.id, x: f.x, z: f.z }); return false; });
      const by = blocked(s, e, e.x, e.z);
      if (by) died.push([e, by]);
      e.pb = inp.b;
    }
    for (const [e, by] of died) {
      e.dead = 1; emit('die', { id: e.id, by: by === 'duvar' ? '' : by, x: e.x, z: e.z });
      for (let i = 0; i < e.tail.length && s.food.length < 32; i += 6) food(s, e.tail[i], e.tail[i + 1], 1);
      e.tail = [];
    }
    if (s.food.length < 8) food(s);
    const live = s.ents.filter(e => !e.dead);
    if (live.length <= 1) { const w = live[0]; if (w) w.w++; s.rest = 2.2; emit('roundwin', { id: w?.id || '', final: !!w && w.w >= WIN }); }
  },

  bot(s, e, m) {
    // Birkaç yönü ileri tarar; en uzun boş yol ile yeme yakınlığını birlikte puanlar.
    if (m.wait-- > 0) return m.inp;
    m.wait = 4;
    const f = nearest(e, s.food).o; let best = e.h, bs = -Infinity;
    for (let k = -4; k <= 4; k++) {
      const h = e.h + k * 0.38; let free = 0;
      for (let d = 0.5; d < 3.6; d += 0.35) { if (blocked(s, e, e.x + Math.sin(h) * d, e.z + Math.cos(h) * d, 0.6)) break; free = d; }
      const goal = f ? Math.cos(wrap(Math.atan2(f.x - e.x, f.z - e.z) - h)) : 0;
      const v = Math.min(free, 2.6) * 2 + goal * 1.6 - Math.abs(k) * 0.05;
      if (v > bs) { bs = v; best = h; }
    }
    return m.inp = { x: Math.sin(best), y: Math.cos(best), b: 0 };
  },

  standings: s => [...s.ents].sort((a, b) => b.w - a.w || b.eat - a.eat).map(e => ({ id: e.id, score: `${e.w} raunt`, tie: e.w * 100 + e.eat })),
};
