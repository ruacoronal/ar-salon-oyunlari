import { A, base, collide, countdown, dist, driveToward, keepInside, nearest, pressed, range, rnd, toward, clamp } from './core.js';

export const R = 8.6;
const CAR = { max: 5, acc: 11, turn: 5, grip: 8 };
const VAL = { y: 1, a: 3, b: -2 };       // yıldız, altın, bomba

const drop = (s, k, x, z, w = 0) => s.items.push({ id: s.uid++, k, x, z, w });
const spawn = s => { const a = range(s, 0, 6.283), d = Math.sqrt(rnd(s)) * (R - 1), k = rnd(s); drop(s, k < 0.72 ? 'y' : k < 0.84 ? 'a' : 'b', Math.cos(a) * d, Math.sin(a) * d); };

export default {
  id: 'collect', name: 'Yıldız Avı', icon: '⭐', stick: true, buttons: { A: 'ATIL' }, blurb: 'Yıldızları topla, altın 3 puan. Rakibe çarpıp puanını düşür.', minPlayers: 1,

  create(players, o, seed) {
    const s = base(players, seed, { left: 75, items: [], uid: 1, next: 0 });
    s.ents.forEach((e, i) => { const a = i / s.ents.length * 6.283; Object.assign(e, { x: Math.sin(a) * 6, z: Math.cos(a) * 6, h: a + Math.PI, score: 0, cd: 0, dash: 0 }); });
    for (let i = 0; i < 9; i++) spawn(s);
    return s;
  },

  step(s, inputs, dt, emit) {
    if (!countdown(s, dt, emit)) return;
    s.t += dt; const was = s.left; s.left = Math.max(0, s.left - dt);
    if (Math.ceil(s.left) < Math.ceil(was) && s.left < 5 && s.left > 0) emit('tick', { n: Math.ceil(s.left) });
    if ((s.next -= dt) <= 0) { if (s.items.length < 12 + s.ents.length * 2) spawn(s); s.next = 0.55; }
    for (const e of s.ents) {
      const inp = inputs[e.id] || { x: 0, y: 0, b: 0 };
      e.cd = Math.max(0, e.cd - dt); e.dash = Math.max(0, e.dash - dt);
      if (pressed(e, inp, A) && !e.cd && !e.spin) { e.cd = 1.8; e.dash = 0.35; e.vx += Math.sin(e.h) * 7; e.vz += Math.cos(e.h) * 7; emit('dash', { id: e.id, x: e.x, z: e.z }); }
      driveToward(e, inp, e.dash ? { ...CAR, max: 10 } : CAR, dt);
      keepInside(e, R - 0.4);
      e.pb = inp.b;
    }
    collide(s.ents, 0.45, 0.7, (a, b, v, x, z) => {
      if (v > 1.5) emit('crash', { ids: [a.id, b.id], x, z, v });
      for (const [p, q] of [[a, b], [b, a]]) if (p.dash > 0 && !q.inv && !q.dash) {
        const n = Math.min(2, q.score); q.score -= n; q.spin = 0.7; q.inv = 1.8;
        for (let i = 0; i < n; i++) drop(s, 'y', clamp(q.x + range(s, -1.4, 1.4), -6, 6), clamp(q.z + range(s, -1.4, 1.4), -6, 6), 0.6);
        emit('steal', { id: q.id, by: p.id, n, x: q.x, z: q.z });
      }
    });
    s.items = s.items.filter(it => {
      if (it.w > 0) { it.w -= dt; return true; }
      const e = s.ents.find(p => !p.spin && dist(p, it) < 0.7);
      if (!e) return true;
      e.score = Math.max(0, e.score + VAL[it.k]);
      if (it.k === 'b') { e.spin = 0.9; e.inv = 1.8; }
      emit('pick', { id: e.id, k: it.k, n: VAL[it.k], x: it.x, z: it.z });
      return false;
    });
    if (!s.left) { s.phase = 'end'; emit('end', {}); }
  },

  bot(s, e, m) {
    const good = s.items.filter(i => i.k !== 'b' && !i.w);
    let best = null, bv = -Infinity;
    for (const i of good) { const v = VAL[i.k] * 1.4 - dist(e, i) - (m.t === i.id ? -0.8 : 0); if (v > bv) { bv = v; best = i; } }
    if (!best) return { x: 0, y: 0, b: 0 };
    m.t = best.id;
    const inp = toward(e, best.x, best.z, 0.85);
    for (const i of s.items) if (i.k === 'b' && dist(e, i) < 1.7) { const a = toward(e, i.x, i.z); inp.x -= a.x * 0.9; inp.y -= a.y * 0.9; }
    const r = nearest(e, s.ents.filter(o => o !== e));
    if (r.d < 2 && r.o.score > 2 && !e.cd && rnd(s) < 0.02) inp.b = A;
    return inp;
  },

  standings: s => [...s.ents].sort((a, b) => b.score - a.score).map(e => ({ id: e.id, score: `${e.score} puan`, tie: e.score })),
};
