import { A, base, botPace, bumpCircle, nudge, clamp, collide, countdown, dist, driveToward, keepInside, nearest, range, rnd, toward, wrap } from './core.js';

export const R = 13.5;
export const ROCKS = [[0, 0, 1.35], [6.4, 5, 1], [-6.4, -5, 1], [6, -6.2, 1], [-6, 6.2, 1]].map(([x, z, r]) => ({ x, z, r }));
// Kırılabilir sandıklar ve patlayan variller; başlangıç dizilimi simetriktir.
const CRATES = [[3, 1.6], [3, 2.7], [-3, -1.6], [-3, -2.7], [1.4, 6.4], [2.5, 6.4], [-1.4, -6.4], [-2.5, -6.4], [9.6, 0.6], [9.6, -0.5], [-9.6, 0.6], [-9.6, -0.5]], BARRELS = [[4.6, -1.6], [-4.6, 1.6], [0, 9.8], [0, -9.8]];
const CAR = { max: 5, acc: 18, turn: 7, grip: 12 };
export const TANK_HP = 6;
export const POWERS = { can: '+2 can', uclu: 'Üçlü ateş', seri: 'Makineli', roket: 'Roketler', kalkan: 'Kalkan' };

function place(s, e) {
  let best = null, bd = -1;
  for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283, p = { x: Math.sin(a) * 11, z: Math.cos(a) * 11 }, d = nearest(p, s.ents.filter(o => o !== e && !o.dead)).d; if (d > bd) { bd = d; best = { ...p, h: wrap(a + Math.PI) }; } }
  Object.assign(e, best, { a: best.h, vx: 0, vz: 0, hp: TANK_HP, dead: 0, inv: 1.6, pw: '', pt: 0, sh: 0 });
}

export default {
  id: 'tank', name: 'Tank Arenası', icon: '💥', stick: true, twin: true, buttons: { A: 'ATEŞ' }, blurb: 'Sol çubukla sür, sağ çubukla nişan al. Sandıkları kır, varilleri patlat.', minPlayers: 2,

  create(players, o, seed) {
    const s = base(players, seed, { diff: o.diff ?? 1, left: 100, shots: [], pow: [], uid: 1, next: 5, crates: [...CRATES.map(([x, z]) => ({ x, z, hp: 2, k: 'c' })), ...BARRELS.map(([x, z]) => ({ x, z, hp: 1, k: 'v' }))].map((c, i) => ({ id: i, ...c, r: 0.55, t: 0 })) });
    s.ents.forEach((e, i) => { const a = i / s.ents.length * 6.283; Object.assign(e, { x: Math.sin(a) * 11, z: Math.cos(a) * 11, h: wrap(a + Math.PI), a: wrap(a + Math.PI), hp: TANK_HP, k: 0, d: 0, cd: 0, dead: 0, pw: '', pt: 0, sh: 0, streak: 0 }); });
    return s;
  },

  step(s, inputs, dt, emit) {
    if (!countdown(s, dt, emit)) return;
    s.t += dt; const was = s.left; s.left = Math.max(0, s.left - dt);
    if (Math.ceil(s.left) < Math.ceil(was) && s.left < 5 && s.left > 0) emit('tick', { n: Math.ceil(s.left) });
    if ((s.next -= dt) <= 0) {
      s.next = 6;
      if (s.pow.length < 4) { let p; do { const a = range(s, 0, 6.283), d = range(s, 2, 11.5); p = { x: Math.cos(a) * d, z: Math.sin(a) * d }; } while (ROCKS.some(r => dist(r, p) < r.r + 0.8)); s.pow.push({ id: s.uid++, k: this.loot(s), ...p }); }
    }
    for (const c of s.crates) if (c.hp <= 0 && (c.t -= dt) <= 0 && s.ents.every(e => dist(e, c) > 2)) c.hp = c.k === 'v' ? 1 : 2;
    const alive = s.ents.filter(e => !e.dead), solid = s.crates.filter(c => c.hp > 0);
    for (const e of s.ents) {
      let inp = inputs[e.id] || { x: 0, y: 0, b: 0 };
      if (e.dead > 0) { e.dead -= dt; if (e.dead <= 0) { place(s, e); emit('spawn', { id: e.id, x: e.x, z: e.z }); } continue; }
      e.cd = Math.max(0, e.cd - dt); e.sh = Math.max(0, e.sh - dt); if (e.pt > 0 && (e.pt -= dt) <= 0) e.pw = '';
      if (inp.assist > 1) inp = nudge(e, inp, s.pow, 4, 0.5);
      driveToward(e, inp, CAR, dt);
      for (const r of ROCKS) bumpCircle(e, r, 0.48); for (const c of solid) bumpCircle(e, c, 0.45);
      keepInside(e, R - 0.6);
      // Kule: sağ çubuk varsa oraya, yoksa gövdeyle birlikte döner. Yakındaki rakibe hafifçe kilitlenir.
      const auto = inp.assist && Math.hypot(inp.ax || 0, inp.ay || 0) < 0.2 ? this.target(s, e, alive, inp.assist > 1 ? 10 : 7) : null; e.tg = auto?.id || '';
      if (auto) { const d = dist(e, auto), h = Math.atan2(auto.x + auto.vx * d / 16 - e.x, auto.z + auto.vz * d / 16 - e.z), k = inp.auto & 1 || inp.b & A ? 1 : 0.3; inp = { ...inp, ax: Math.sin(h) * k, ay: Math.cos(h) * k }; }
      const aim = Math.hypot(inp.ax || 0, inp.ay || 0), hot = aim > 0.45 || (inp.b & A); let want = aim > 0.2 ? Math.atan2(inp.ax, inp.ay) : e.h;
      if (hot) { let bd = 11, h = want; for (const o of alive) { if (o === e) continue; const d = dist(e, o), a = wrap(Math.atan2(o.x + o.vx * d / 15 - e.x, o.z + o.vz * d / 15 - e.z) - want); if (Math.abs(a) < (aim > 0.45 ? 0.24 : 0.5) && d < bd) { bd = d; h = want + a; } } want = h; }
      e.a = wrap(e.a + clamp(wrap(want - e.a), -11 * dt, 11 * dt));
      if (hot && !e.cd && Math.abs(wrap(want - e.a)) < 0.35) this.fire(s, e, emit);
      const pi = s.pow.findIndex(p => dist(p, e) < 0.95);
      if (pi >= 0) { const [p] = s.pow.splice(pi, 1); if (p.k === 'can') e.hp = Math.min(TANK_HP, e.hp + 2); else if (p.k === 'kalkan') e.sh = 7; else { e.pw = p.k; e.pt = 8; } emit('power', { id: e.id, k: p.k, x: p.x, z: p.z }); }
      e.pb = inp.b;
    }
    collide(alive, 0.52, 0.4, (a, b, v, x, z) => { if (v > 2) emit('crash', { ids: [a.id, b.id], x, z, v }); });
    s.shots = s.shots.filter(b => {
      const sp = b.r ? 12 : 16; b.life -= dt; b.x += Math.sin(b.h) * sp * dt; b.z += Math.cos(b.h) * sp * dt;
      const c = solid.find(c => c.hp > 0 && dist(c, b) < c.r + 0.12), wall = b.life <= 0 || Math.hypot(b.x, b.z) > R || ROCKS.some(r => dist(r, b) < r.r), e = alive.find(o => !o.dead && o.id !== b.by && dist(o, b) < 0.62);
      if (!c && !wall && !e) return true;
      if (b.r) { this.blast(s, b.x, b.z, 2.1, 3, b.by, emit); return false; }
      if (c) this.crack(s, c, b.by, emit); else if (e) this.damage(s, e, 1, b.by, emit, b); else emit('puff', { x: b.x, z: b.z });
      return false;
    });
    if (!s.left) { s.phase = 'end'; emit('end', {}); }
  },

  /** Görüş hattı kaya ile kesilmeyen en yakın rakip. */
  target(s, e, alive, reach) {
    let best = null, bd = reach;
    for (const o of alive) { if (o === e || o.dead || o.inv > 0) continue; const d = dist(e, o) - (o.id === e.tg ? 1 : 0); if (d >= bd) continue; const dx = o.x - e.x, dz = o.z - e.z, L = dx * dx + dz * dz; if (ROCKS.some(r => { const t = clamp(((r.x - e.x) * dx + (r.z - e.z) * dz) / L, 0, 1); return Math.hypot(e.x + dx * t - r.x, e.z + dz * t - r.z) < r.r; })) continue; bd = d; best = o; }
    return best;
  },

  loot: s => { const k = rnd(s); return k < 0.26 ? 'can' : k < 0.47 ? 'uclu' : k < 0.68 ? 'seri' : k < 0.86 ? 'roket' : 'kalkan'; },
  fire(s, e, emit) {
    const k = e.pw; e.cd = k === 'seri' ? 0.11 : k === 'roket' ? 0.62 : 0.3; e.inv = 0;
    for (const o of k === 'uclu' ? [-0.19, 0, 0.19] : [k === 'seri' ? range(s, -0.06, 0.06) : 0]) s.shots.push({ id: s.uid++, by: e.id, x: e.x + Math.sin(e.a + o) * 0.8, z: e.z + Math.cos(e.a + o) * 0.8, h: e.a + o, life: 0.85, r: k === 'roket' ? 1 : 0 });
    emit('fire', { id: e.id, x: e.x, z: e.z, k });
  },
  crack(s, c, by, emit) {
    if (--c.hp > 0) { emit('puff', { x: c.x, z: c.z }); return; }
    c.t = 18; emit('break', { k: c.k, x: c.x, z: c.z });
    if (c.k === 'v') this.blast(s, c.x, c.z, 2.6, 3, by, emit); else if (rnd(s) < 0.35 && s.pow.length < 6) s.pow.push({ id: s.uid++, k: this.loot(s), x: c.x, z: c.z });
  },
  blast(s, x, z, r, n, by, emit) {
    emit('boom', { x, z });
    for (const c of s.crates) if (c.hp > 0 && Math.hypot(c.x - x, c.z - z) < r) { c.hp = 1; this.crack(s, c, by, emit); }
    for (const e of s.ents) { const d = Math.hypot(e.x - x, e.z - z); if (!e.dead && d < r) { e.vx += (e.x - x) / (d || 1) * 6; e.vz += (e.z - z) / (d || 1) * 6; this.damage(s, e, d < r * 0.5 ? n : n - 1, by, emit, e); } }
  },
  damage(s, e, n, by, emit, at) {
    if (e.dead || e.inv > 0) return;
    if (e.sh > 0) { emit('shield', { id: e.id, x: at.x, z: at.z }); return; }
    e.hp -= n;
    if (e.hp > 0) { emit('hit', { id: e.id, by, x: at.x, z: at.z }); return; }
    e.hp = 0; e.dead = 2.2; e.d++; e.streak = 0; e.pw = '';
    const k = s.ents.find(o => o.id === by); if (k && k !== e) { k.k++; k.streak++; } else if (k) k.k = Math.max(0, k.k - 1);
    emit('kill', { id: e.id, by, x: e.x, z: e.z, streak: k?.streak || 0 });
  },

  bot(s, e, m) {
    const foe = nearest(e, s.ents.filter(o => o !== e && !o.dead)), want = nearest(e, s.pow.filter(p => p.k !== 'can' || e.hp <= 4));
    if (!foe.o) return { x: 0, y: 0, b: 0 };
    m.dir ??= e.i % 2 ? 1 : -1; if ((m.sw = (m.sw ?? 90) - 1) < 0) { m.sw = 60 + rnd(s) * 120; m.dir *= -1; }
    let i;
    if (want.o && want.d < (e.hp <= 2 ? 14 : 6)) i = toward(e, want.o.x, want.o.z);
    else { i = toward(e, foe.o.x, foe.o.z); if (foe.d < 6) i = { x: i.x * 0.35 - i.y * 0.8 * m.dir, y: i.y * 0.35 + i.x * 0.8 * m.dir, b: 0 }; }
    for (const r of [...ROCKS, ...s.crates.filter(c => c.hp > 0)]) if (dist(e, r) < r.r + 1.1) { const a = toward(e, r.x, r.z); i.x += -a.x * 0.8 - a.y * m.dir * 0.7; i.y += -a.y * 0.8 + a.x * m.dir * 0.7; }
    if (s.phase !== 'play') return i;
    // Nişan hatası yavaşça gezinir; kısa seriler hâlinde ateş eder.
    m.f = ((m.f ?? e.i * 25) + 1) % 120; m.er = (m.er || 0) * 0.98 + (rnd(s) - 0.5) * 0.05;
    const lead = foe.d / 16, h = Math.atan2(foe.o.x + foe.o.vx * lead - e.x, foe.o.z + foe.o.vz * lead - e.z) + m.er * [3.4, 2.2, 1.4][s.diff], on = foe.d < [8, 9, 10][s.diff] && m.f < [34, 54, 70][s.diff];
    const pace = botPace(s); i.x *= pace; i.y *= pace;
    return { ...i, ax: Math.sin(h) * (on ? 1 : 0.3), ay: Math.cos(h) * (on ? 1 : 0.3), b: 0 };
  },

  standings: s => [...s.ents].sort((a, b) => b.k - a.k || a.d - b.d).map(e => ({ id: e.id, score: `${e.k} vuruş`, tie: e.k * 100 - e.d })),
};
