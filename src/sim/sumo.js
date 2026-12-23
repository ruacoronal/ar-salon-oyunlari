import { A, base, collide, countdown, driveToward, nearest, pressed, rnd, toward } from './core.js';

export const R0 = 8;
const CAR = { max: 4.6, acc: 8.5, turn: 4.6, grip: 2.6 };
const WIN = 3;

function start(s) {
  s.R = R0; s.rt = 0; s.rest = 0;
  s.ents.forEach((e, i) => { const a = (i + s.round * 0.5) / s.ents.length * 6.283; Object.assign(e, { x: Math.sin(a) * 5, z: Math.cos(a) * 5, h: a + Math.PI, vx: 0, vz: 0, out: 0, cd: 0, dash: 0, y: 0, last: '' }); });
}

export default {
  id: 'sumo', name: 'Sumo', icon: '🤼', stick: true, buttons: { A: 'ATIL' }, blurb: 'Rakipleri küçülen ringden dışarı it. 3 raunt alan kazanır.', minPlayers: 2,

  create(players, o, seed) { const s = base(players, seed, { round: 1 }); s.ents.forEach(e => { e.w = 0; e.ko = 0; }); start(s); return s; },

  step(s, inputs, dt, emit) {
    if (!countdown(s, dt, emit)) return;
    s.t += dt;
    if (s.rest > 0) {
      s.rest -= dt;
      for (const e of s.ents) if (e.out) e.y -= dt * 7;
      if (s.rest <= 0) {
        if (s.ents.some(e => e.w >= WIN)) { s.phase = 'end'; emit('end', {}); return; }
        s.round++; start(s); s.phase = 'count'; s.cd = 2.99; emit('round', { n: s.round });
      }
      return;
    }
    s.rt += dt; s.R = Math.max(2.6, R0 - Math.max(0, s.rt - 6) * 0.17);
    const live = s.ents.filter(e => !e.out);
    for (const e of s.ents) {
      if (e.out) { e.y -= dt * 7; e.x += e.vx * dt; e.z += e.vz * dt; continue; }
      const inp = inputs[e.id] || { x: 0, y: 0, b: 0 };
      e.cd = Math.max(0, e.cd - dt); e.dash = Math.max(0, e.dash - dt);
      if (pressed(e, inp, A) && !e.cd) { e.cd = 1.7; e.dash = 0.3; e.vx += Math.sin(e.h) * 7.5; e.vz += Math.cos(e.h) * 7.5; emit('dash', { id: e.id, x: e.x, z: e.z }); }
      driveToward(e, inp, e.dash ? { ...CAR, max: 11 } : CAR, dt);
      e.pb = inp.b;
      if (Math.hypot(e.x, e.z) > s.R + 0.15) {
        e.out = 1; const by = s.ents.find(o => o.id === e.last); if (by) by.ko++;
        emit('fall', { id: e.id, by: e.last, x: e.x, z: e.z });
      }
    }
    collide(live, 0.5, 1.5, (a, b, v, x, z, nx, nz) => {
      a.last = b.id; b.last = a.id;
      const ka = a.dash ? 3.2 : 0, kb = b.dash ? 3.2 : 0;
      b.vx += nx * ka; b.vz += nz * ka; a.vx -= nx * kb; a.vz -= nz * kb;
      if (v > 1) emit('crash', { ids: [a.id, b.id], x, z, v: v + ka + kb });
    });
    const left = s.ents.filter(e => !e.out);
    if (left.length <= 1) {
      const w = left[0]; if (w) w.w++;
      s.rest = 2.4; emit('roundwin', { id: w?.id || '', final: !!w && w.w >= WIN });
    }
  },

  bot(s, e, m) {
    const d = Math.hypot(e.x, e.z);
    if (d > s.R - 1.5) return { ...toward(e, 0, 0), b: 0 };
    const f = nearest(e, s.ents.filter(o => o !== e && !o.out));
    if (!f.o) return { x: 0, y: 0, b: 0 };
    const i = toward(e, f.o.x + f.o.vx * 0.2, f.o.z + f.o.vz * 0.2, 0.9);
    const outward = Math.hypot(f.o.x, f.o.z) > d - 0.4, facing = Math.sin(e.h) * i.x + Math.cos(e.h) * i.y > 0.8;
    if (!outward && f.d > 1.5) { const c = toward(e, 0, 0); i.x = i.x * 0.6 + c.x * 0.6; i.y = i.y * 0.6 + c.y * 0.6; }
    if (f.d < 2.3 && outward && facing && !e.cd && rnd(s) < 0.06) i.b = A;
    return i;
  },

  standings: s => [...s.ents].sort((a, b) => b.w - a.w || b.ko - a.ko).map(e => ({ id: e.id, score: `${e.w} raunt`, tie: e.w * 100 + e.ko })),
};
