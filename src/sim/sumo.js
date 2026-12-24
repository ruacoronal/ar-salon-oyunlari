import { A, base, botPace, bumpCircle, wrap, collide, dist, clamp, range, countdown, driveToward, nearest, pressed, rnd, toward } from './core.js';

export const R0 = 10;
export const POST = { x: 0, z: 0, r: 0.75 };
const CAR = { max: 5.6, acc: 12, turn: 6, grip: 2.8 };
const WIN = 3;

function start(s) {
  s.R = R0; s.rt = 0; s.rest = 0; s.pow = []; s.next = 5;
  s.ents.forEach((e, i) => { const a = (i + s.round * 0.5) / s.ents.length * 6.283; Object.assign(e, { x: Math.sin(a) * 6.2, z: Math.cos(a) * 6.2, h: a + Math.PI, vx: 0, vz: 0, out: 0, cd: 0, dash: 0, y: 0, last: '', big: 0, yay: 0 }); });
}

export default {
  id: 'sumo', name: 'Sumo', icon: '🤼', stick: true, buttons: { A: 'ATIL' }, blurb: 'Rakipleri küçülen ringden it. Dev ve Yay güçlerini kap. 3 raunt alan kazanır.', minPlayers: 2,

  create(players, o, seed) { const s = base(players, seed, { round: 1, uid: 1, pow: [], diff: o.diff ?? 1 }); s.ents.forEach(e => { e.w = 0; e.ko = 0; }); start(s); return s; },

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
    s.rt += dt; s.R = Math.max(3, R0 - Math.max(0, s.rt - 7) * 0.2);
    if ((s.next -= dt) <= 0) { s.next = 6; if (s.pow.length < 2) { const a = range(s, 0, 6.283), d = range(s, 1.8, s.R - 1.5); s.pow.push({ id: s.uid++, k: rnd(s) < 0.5 ? 'dev' : 'yay', x: Math.cos(a) * d, z: Math.sin(a) * d }); } }
    s.pow = s.pow.filter(p => { const e = s.ents.find(q => !q.out && dist(p, q) < 0.95); if (e) { e[p.k === 'dev' ? 'big' : 'yay'] = 7; emit('power', { id: e.id, k: p.k, x: p.x, z: p.z }); } return !e && Math.hypot(p.x, p.z) < s.R; });
    const live = s.ents.filter(e => !e.out);
    for (const e of s.ents) {
      if (e.out) { e.y -= dt * 7; e.x += e.vx * dt; e.z += e.vz * dt; continue; }
      let inp = inputs[e.id] || { x: 0, y: 0, b: 0 }, grip = CAR.grip;
      if (inp.assist) [inp, grip] = this.guard(s, e, inp, live, dt);
      e.cd = Math.max(0, e.cd - dt); e.dash = Math.max(0, e.dash - dt); e.big = Math.max(0, e.big - dt); e.yay = Math.max(0, e.yay - dt);
      if (inp.assist > 1 && pressed(e, inp, A) && !e.cd) { const f = nearest(e, live.filter(o => o !== e)), a = f.o && f.d < 4.5 ? Math.atan2(f.o.x - e.x, f.o.z - e.z) : Math.hypot(e.x, e.z) > s.R - 4 ? Math.atan2(-e.x, -e.z) : e.h; if (f.d < 4.5 && Math.abs(wrap(a - e.h)) < 1.4 || Math.hypot(e.x, e.z) > s.R - 4) e.h = a; }
      if (pressed(e, inp, A) && !e.cd) { const k = e.yay ? 14 : 9; e.cd = e.yay ? 0.9 : 1.6; e.dash = 0.3; e.vx += Math.sin(e.h) * k; e.vz += Math.cos(e.h) * k; emit('dash', { id: e.id, x: e.x, z: e.z }); }
      driveToward(e, inp, e.dash ? { ...CAR, max: e.yay ? 18 : 13 } : { ...CAR, grip }, dt);
      const bv = bumpCircle(e, POST, 0.5); if (bv > 0.5) { const d = Math.hypot(e.x, e.z) || 1; e.vx += e.x / d * 5; e.vz += e.z / d * 5; emit('bumper', { id: e.id, x: e.x, z: e.z }); }
      e.pb = inp.b;
      if (Math.hypot(e.x, e.z) > s.R + 0.15) {
        e.out = 1; const by = s.ents.find(o => o.id === e.last); if (by) by.ko++;
        emit('fall', { id: e.id, by: e.last, x: e.x, z: e.z });
      }
    }
    collide(live, 0.52, 1.5, (a, b, v, x, z, nx, nz) => {
      a.last = b.id; b.last = a.id;
      const ka = a.dash ? 3.2 : 0, kb = b.dash ? 3.2 : 0;
      b.vx += nx * ka; b.vz += nz * ka; a.vx -= nx * kb; a.vz -= nz * kb;
      if (v > 1) emit('crash', { ids: [a.id, b.id], x, z, v: v + ka + kb });
    }, e => e.big ? 3.2 : 1);
    const left = s.ents.filter(e => !e.out);
    if (left.length <= 1) {
      const w = left[0]; if (w) w.w++;
      s.rest = 2.4; emit('roundwin', { id: w?.id || '', final: !!w && w.w >= WIN });
    }
  },

  /** Kenar koruması: dışarı giden itişi kes, kendi hızını frenle. Rakibin çarpması yine düşürebilir. */
  guard(s, e, inp, live, dt) {
    const r = Math.hypot(e.x, e.z) || 1, nx = e.x / r, nz = e.z / r, vr = e.vx * nx + e.vz * nz, near = clamp((r - (s.R - 2.6)) / 1.8, 0, 1), k = inp.assist > 1 ? 1 : 0.5;
    let { x, y } = inp; const m = Math.hypot(x, y), out = x * nx + y * nz;
    if (out > 0) { x -= nx * out * near * k * 0.85; y -= nz * out * near * k * 0.85; }
    if (vr > 0 && near > 0) { const q = vr * Math.min(1, dt * 4.5 * near * k); e.vx -= nx * q; e.vz -= nz * q; }
    if (near > 0.75 && k === 1 && m < 0.2) { x -= nx * 0.8; y -= nz * 0.8; }
    return [{ ...inp, x, y }, m < 0.2 ? 7 : CAR.grip + 2.4 * k];
  },

  bot(s, e, m) {
    const d = Math.hypot(e.x, e.z);
    if (d > s.R - 1.7) return { ...toward(e, 0, 0), b: 0 };
    const pw = nearest(e, s.pow); if (pw.o && pw.d < 4) return toward(e, pw.o.x, pw.o.z);
    const f = nearest(e, s.ents.filter(o => o !== e && !o.out));
    if (!f.o) return { x: 0, y: 0, b: 0 };
    const i = toward(e, f.o.x + f.o.vx * 0.2, f.o.z + f.o.vz * 0.2, 0.95 * botPace(s));
    const outward = Math.hypot(f.o.x, f.o.z) > d - 0.4, facing = Math.sin(e.h) * i.x + Math.cos(e.h) * i.y > 0.8;
    if (!outward && f.d > 1.5) { const c = toward(e, 0, 0); i.x = i.x * 0.6 + c.x * 0.6; i.y = i.y * 0.6 + c.y * 0.6; }
    if (f.d < 2.3 && outward && facing && !e.cd && rnd(s) < [0.02, 0.05, 0.09][s.diff]) i.b = A;
    return i;
  },

  standings: s => [...s.ents].sort((a, b) => b.w - a.w || b.ko - a.ko).map(e => ({ id: e.id, score: `${e.w} raunt`, tie: e.w * 100 + e.ko })),
};
