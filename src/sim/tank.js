import { A, base, bumpCircle, clamp, collide, countdown, dist, driveToward, keepInside, nearest, range, rnd, toward, wrap } from './core.js';

export const R = 9;
export const ROCKS = [[0, 0, 1.1], [4.4, 3.2, 0.75], [-4.4, -3.2, 0.75], [3.8, -4, 0.75], [-3.8, 4, 0.75]].map(([x, z, r]) => ({ x, z, r }));
const CAR = { max: 3.9, acc: 12, turn: 5, grip: 10 };
const HP = 4;

function place(s, e) {
  // Rakiplerden en uzak başlangıç noktasını seç.
  let best = null, bd = -1;
  for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283, p = { x: Math.sin(a) * 7.2, z: Math.cos(a) * 7.2 }, d = nearest(p, s.ents.filter(o => o !== e && !o.dead)).d; if (d > bd) { bd = d; best = { ...p, h: wrap(a + Math.PI) }; } }
  Object.assign(e, best, { vx: 0, vz: 0, hp: HP, dead: 0, inv: 1.6, tri: 0 });
}

export default {
  id: 'tank', name: 'Tank Arenası', icon: '💥', stick: true, buttons: { A: 'ATEŞ' }, blurb: 'Basılı tut, seri ateş et. 90 saniyede en çok vuran kazanır.', minPlayers: 2,

  create(players, o, seed) {
    const s = base(players, seed, { left: 90, shots: [], pow: [], uid: 1, next: 6 });
    s.ents.forEach((e, i) => { const a = i / s.ents.length * 6.283; Object.assign(e, { x: Math.sin(a) * 7, z: Math.cos(a) * 7, h: wrap(a + Math.PI), hp: HP, k: 0, d: 0, cd: 0, dead: 0, tri: 0, streak: 0 }); });
    return s;
  },

  step(s, inputs, dt, emit) {
    if (!countdown(s, dt, emit)) return;
    s.t += dt; const was = s.left; s.left = Math.max(0, s.left - dt);
    if (Math.ceil(s.left) < Math.ceil(was) && s.left < 5 && s.left > 0) emit('tick', { n: Math.ceil(s.left) });
    if ((s.next -= dt) <= 0) {
      s.next = 8;
      if (s.pow.length < 3) { let p; do { const a = range(s, 0, 6.283), d = range(s, 2, 7.5); p = { x: Math.cos(a) * d, z: Math.sin(a) * d }; } while (ROCKS.some(r => dist(r, p) < r.r + 0.8)); s.pow.push({ id: s.uid++, k: rnd(s) < 0.5 ? 'can' : 'uclu', ...p }); }
    }
    const alive = s.ents.filter(e => !e.dead);
    for (const e of s.ents) {
      const inp = inputs[e.id] || { x: 0, y: 0, b: 0 };
      if (e.dead > 0) { e.dead -= dt; if (e.dead <= 0) { place(s, e); emit('spawn', { id: e.id, x: e.x, z: e.z }); } continue; }
      e.cd = Math.max(0, e.cd - dt); e.tri = Math.max(0, e.tri - dt);
      driveToward(e, inp, CAR, dt);
      for (const r of ROCKS) bumpCircle(e, r, 0.45);
      keepInside(e, R - 0.5);
      if ((inp.b & A) && !e.cd) {
        e.cd = 0.36; e.inv = 0;
        // Hafif nişan yardımı: 0,3 radyan içindeki en yakın rakibe kilitlen.
        let h = e.h, bd = 9;
        for (const o of alive) { if (o === e) continue; const d = dist(e, o), a = wrap(Math.atan2(o.x - e.x, o.z - e.z) - e.h); if (Math.abs(a) < 0.3 && d < bd) { bd = d; h = e.h + a; } }
        for (const off of e.tri ? [-0.2, 0, 0.2] : [0]) s.shots.push({ id: s.uid++, by: e.id, x: e.x + Math.sin(h + off) * 0.7, z: e.z + Math.cos(h + off) * 0.7, h: h + off, life: 1.05 });
        emit('fire', { id: e.id, x: e.x, z: e.z });
      }
      const pi = s.pow.findIndex(p => dist(p, e) < 0.8);
      if (pi >= 0) { const [p] = s.pow.splice(pi, 1); if (p.k === 'can') e.hp = Math.min(HP, e.hp + 2); else e.tri = 7; emit('power', { id: e.id, k: p.k, x: p.x, z: p.z }); }
      e.pb = inp.b;
    }
    collide(alive, 0.48, 0.4, (a, b, v, x, z) => { if (v > 2) emit('crash', { ids: [a.id, b.id], x, z, v }); });
    s.shots = s.shots.filter(b => {
      b.life -= dt; b.x += Math.sin(b.h) * 11 * dt; b.z += Math.cos(b.h) * 11 * dt;
      if (b.life <= 0 || Math.hypot(b.x, b.z) > R || ROCKS.some(r => dist(r, b) < r.r)) { emit('puff', { x: b.x, z: b.z }); return false; }
      const e = alive.find(o => !o.dead && o.id !== b.by && dist(o, b) < 0.58);
      if (!e) return true;
      if (e.inv > 0) return false;
      e.hp--; e.vx += Math.sin(b.h) * 1.6; e.vz += Math.cos(b.h) * 1.6;
      if (e.hp <= 0) {
        e.dead = 2.2; e.d++; e.streak = 0;
        const k = s.ents.find(o => o.id === b.by);
        if (k) { k.k++; k.streak++; }
        emit('kill', { id: e.id, by: b.by, x: e.x, z: e.z, streak: k?.streak || 0 });
      } else emit('hit', { id: e.id, by: b.by, x: b.x, z: b.z });
      return false;
    });
    if (!s.left) { s.phase = 'end'; emit('end', {}); }
  },

  bot(s, e, m) {
    const foe = nearest(e, s.ents.filter(o => o !== e && !o.dead)), low = e.hp <= 2 && s.pow.find(p => p.k === 'can');
    if (!foe.o) return { x: 0, y: 0, b: 0 };
    m.dir ??= e.i % 2 ? 1 : -1;
    if ((m.sw = (m.sw ?? 90) - 1) < 0) { m.sw = 60 + rnd(s) * 120; m.dir *= -1; }
    let i;
    if (low) i = toward(e, low.x, low.z);
    else { i = toward(e, foe.o.x, foe.o.z); if (foe.d < 4.2) i = { x: i.x * 0.45 - i.y * 0.75 * m.dir, y: i.y * 0.45 + i.x * 0.75 * m.dir, b: 0 }; }
    for (const r of ROCKS) if (dist(e, r) < r.r + 1.1) { const a = toward(e, r.x, r.z); i.x += -a.x * 0.8 - a.y * m.dir * 0.7; i.y += -a.y * 0.8 + a.x * m.dir * 0.7; }
    const aim = Math.abs(wrap(Math.atan2(foe.o.x - e.x, foe.o.z - e.z) - e.h));
    // Botlar kesintisiz değil, kısa seriler hâlinde ateş eder.
    m.f = ((m.f ?? e.i * 20) + 1) % 100;
    return { ...i, b: aim < 0.32 && foe.d < 7 && m.f < 45 ? A : 0 };
  },

  standings: s => [...s.ents].sort((a, b) => b.k - a.k || a.d - b.d).map(e => ({ id: e.id, score: `${e.k} vuruş`, tie: e.k * 100 - e.d })),
};
export const TANK_HP = HP;
