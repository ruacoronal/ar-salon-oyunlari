import { A, base, collide, nudge, wrap, countdown, dist, driveToward, keepInside, nearest, pressed, range, rnd, toward, clamp } from './core.js';

export const R = 11.5;
const CAR = { max: 6.2, acc: 15, turn: 7, grip: 9 };
const VAL = { y: 1, a: 3, b: -2, m: 0, h: 0 };       // yıldız, altın, bomba, mıknatıs, hız
const RUSH = 20;                          // son saniyelerde puanlar iki kat

const drop = (s, k, x, z, w = 0) => s.items.push({ id: s.uid++, k, x, z, w });
const spawn = s => { const a = range(s, 0, 6.283), d = Math.sqrt(rnd(s)) * (R - 1), k = rnd(s); drop(s, k < 0.7 ? 'y' : k < 0.81 ? 'a' : k < 0.92 ? 'b' : k < 0.96 ? 'm' : 'h', Math.cos(a) * d, Math.sin(a) * d); };

export default {
  id: 'collect', name: 'Yıldız Avı', icon: '⭐', stick: true, buttons: { A: 'ATIL' }, blurb: 'Yıldız topla, zincir yap, rakibe atılıp puanını düşür. Son 20 saniye çift puan.', minPlayers: 1,

  create(players, o, seed) {
    const s = base(players, seed, { left: 75, items: [], uid: 1, next: 0, diff: o.diff ?? 1 });
    s.ents.forEach((e, i) => { const a = i / s.ents.length * 6.283; Object.assign(e, { x: Math.sin(a) * 8, z: Math.cos(a) * 8, h: a + Math.PI, score: 0, cd: 0, dash: 0, mag: 0, fast: 0, combo: 0, ct: 0 }); });
    for (let i = 0; i < 14; i++) spawn(s);
    return s;
  },

  step(s, inputs, dt, emit) {
    if (!countdown(s, dt, emit)) return;
    s.t += dt; const was = s.left; s.left = Math.max(0, s.left - dt);
    if (Math.ceil(s.left) < Math.ceil(was) && s.left < 5 && s.left > 0) emit('tick', { n: Math.ceil(s.left) });
    if (was > RUSH && s.left <= RUSH) { emit('rush', {}); for (let i = 0; i < 8; i++) { const a = range(s, 0, 6.283), d = range(s, 1, R - 1.5); drop(s, 'a', Math.cos(a) * d, Math.sin(a) * d, 0.5); } }
    if ((s.next -= dt) <= 0) { if (s.items.length < 16 + s.ents.length * 2) spawn(s); s.next = s.left < RUSH ? 0.25 : 0.42; }
    for (const e of s.ents) {
      let inp = inputs[e.id] || { x: 0, y: 0, b: 0 }; e.as = inp.assist || 0;
      if (e.as > 1) inp = nudge(e, inp, s.items.filter(i => i.k !== 'b' && !i.w), 5, 0.6);
      // Tam yardımda yolun üstündeki bombanın çevresinden dolaş.
      if (e.as > 1 && Math.hypot(inp.x, inp.y) > 0.2) for (const b of s.items) { const d = dist(e, b); if (b.k !== 'b' || d > 2.4) continue; const a = toward(e, b.x, b.z), L = Math.hypot(inp.x, inp.y), f = (a.x * inp.x + a.y * inp.y) / L; if (f < 0.5) continue; const q = a.x * inp.y - a.y * inp.x > 0 ? 1 : -1, k = (2.6 - d) * 0.9; inp = { ...inp, x: inp.x - a.y * q * k * L, y: inp.y + a.x * q * k * L }; const n = Math.max(1, Math.hypot(inp.x, inp.y)); inp.x /= n; inp.y /= n; }
      e.cd = Math.max(0, e.cd - dt); e.dash = Math.max(0, e.dash - dt); e.mag = Math.max(0, e.mag - dt); e.fast = Math.max(0, e.fast - dt); if ((e.ct -= dt) <= 0) e.combo = 0;
      if (pressed(e, inp, A) && !e.cd && !e.spin) { e.cd = 1.8; e.dash = 0.35; if (e.as > 1) { const f = nearest(e, s.ents.filter(o => o !== e && !o.inv)); if (f.d < 5) { const a = Math.atan2(f.o.x - e.x, f.o.z - e.z); if (Math.abs(wrap(a - e.h)) < 1.1) e.h = a; } } e.vx += Math.sin(e.h) * 9; e.vz += Math.cos(e.h) * 9; emit('dash', { id: e.id, x: e.x, z: e.z }); }
      driveToward(e, inp, e.dash ? { ...CAR, max: 13 } : e.fast ? { ...CAR, max: 8.6 } : CAR, dt);
      keepInside(e, R - 0.4);
      e.pb = inp.b;
    }
    collide(s.ents, 0.45, 0.7, (a, b, v, x, z) => {
      if (v > 1.5) emit('crash', { ids: [a.id, b.id], x, z, v });
      for (const [p, q] of [[a, b], [b, a]]) if (p.dash > 0 && !q.inv && !q.dash) {
        const n = Math.min(2, q.score); q.score -= n; q.spin = 0.7; q.inv = 1.8;
        for (let i = 0; i < n; i++) drop(s, 'y', clamp(q.x + range(s, -1.8, 1.8), -8, 8), clamp(q.z + range(s, -1.8, 1.8), -8, 8), 0.6);
        emit('steal', { id: q.id, by: p.id, n, x: q.x, z: q.z });
      }
    });
    s.items = s.items.filter(it => {
      if (it.w > 0) { it.w -= dt; return true; }
      if (it.k !== 'b') for (const p of s.ents) if (dist(p, it) < (p.mag ? 3.8 : p.as > 1 ? 2.2 : 0)) { const t = toward(it, p.x, p.z); it.x += t.x * 9 * dt; it.z += t.y * 9 * dt; }
      const e = s.ents.find(p => !p.spin && dist(p, it) < (it.k === 'b' && p.as > 1 ? 0.55 : 0.8));
      if (!e) return true;
      if (it.k === 'm') e.mag = 7; if (it.k === 'h') e.fast = 6;
      let n = VAL[it.k]; if (n > 0) { e.combo++; e.ct = 1.7; n = n * (s.left < RUSH ? 2 : 1) + (e.combo % 4 === 0 ? 2 : 0); } else if (n < 0) e.combo = 0;
      e.score = Math.max(0, e.score + n);
      if (it.k === 'b') { e.spin = 0.9; e.inv = 1.8; }
      emit('pick', { id: e.id, k: it.k, n, c: e.combo, x: it.x, z: it.z });
      return false;
    });
    if (!s.left) { s.phase = 'end'; emit('end', {}); }
  },

  bot(s, e, m) {
    const good = s.items.filter(i => i.k !== 'b' && !i.w);
    let best = null, bv = -Infinity;
    for (const i of good) { const v = (VAL[i.k] || 2) * 1.4 - dist(e, i) - (m.t === i.id ? -0.8 : 0); if (v > bv) { bv = v; best = i; } }
    if (!best) return { x: 0, y: 0, b: 0 };
    m.t = best.id;
    const inp = toward(e, best.x, best.z, [0.42, 0.64, 0.95][s.diff]);
    for (const i of s.items) if (i.k === 'b' && dist(e, i) < 1.7) { const a = toward(e, i.x, i.z); inp.x -= a.x * 0.9; inp.y -= a.y * 0.9; }
    const r = nearest(e, s.ents.filter(o => o !== e));
    if (r.d < 2 && r.o.score > 2 && !e.cd && rnd(s) < 0.02) inp.b = A;
    return inp;
  },

  standings: s => [...s.ents].sort((a, b) => b.score - a.score).map(e => ({ id: e.id, score: `${e.score} puan`, tie: e.score })),
};
