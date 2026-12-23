// Birinci şahıs nişancı. Oyuncunun konumu telefonun gerçek konumudur; botlar uçan drondur.
import { A, B, base, clamp, countdown, pressed, range, rnd } from './core.js';

export const FLOOR = 24;            // joystickle gezilebilen yarıçap
export const EYE = 11;              // 3B modda göz yüksekliği
export const HPMAX = 100, MAG = 14;
const GOAL = 25, FIRE = 0.2, RELOAD = 1.3;
const BODY = 2.6, DRONE = 1.5;      // isabet yarıçapları

export const isDrone = e => e.id.startsWith('bot');
export const forward = e => [-Math.sin(e.h) * Math.cos(e.p), Math.sin(e.p), -Math.cos(e.h) * Math.cos(e.p)];

/** Işının dikey kapsüle (oyuncu) ya da küreye (dron) girdiği uzaklık; ıska ise Infinity. */
export function rayHit(o, d, e) {
  const r = isDrone(e) ? DRONE : BODY, low = isDrone(e) ? e.y : Math.max(1, e.y - 13);
  let best = Infinity;
  for (let y = e.y; y >= low - 0.01; y -= r * 0.8) {
    const x = e.x - o.x, Y = y - o.y, z = e.z - o.z, t = x * d[0] + Y * d[1] + z * d[2];
    if (t > 0 && x * x + Y * Y + z * z - t * t < r * r) best = Math.min(best, t);
  }
  return best;
}

export default {
  id: 'fps', name: 'Nişancı', icon: '🎯', stick: true, buttons: { A: 'ATEŞ', B: 'DOLDUR' }, blurb: 'Telefonun silahın. Dronları ve rakiplerini vur, 25 puana ulaş.', minPlayers: 1,

  create(players, o, seed) {
    const s = base(players, seed, { left: 120, orbs: [], uid: 1 });
    s.ents.forEach((e, i) => {
      const a = i / s.ents.length * 6.283, bot = isDrone(e);
      Object.assign(e, bot ? { x: Math.sin(a) * 6, y: 8, z: Math.cos(a) * 6, h: 0, p: 0, hp: 60, gx: 0, gy: 8, gz: 0, cd: 2 + i * 0.6 } : { x: Math.sin(a) * 18, y: EYE, z: Math.cos(a) * 18, h: a, p: -0.1, hp: HPMAX, ammo: MAG, rl: 0, cd: 0, shots: 0, hits: 0 });
      Object.assign(e, { dead: 0, score: 0 });
    });
    return s;
  },

  step(s, inputs, dt, emit) {
    const playing = countdown(s, dt, emit);
    for (const e of s.ents) if (!isDrone(e)) this.move(e, inputs[e.id], dt);
    if (!playing) return;
    s.t += dt; const was = s.left; s.left = Math.max(0, s.left - dt);
    if (Math.ceil(s.left) < Math.ceil(was) && s.left < 5 && s.left > 0) emit('tick', { n: Math.ceil(s.left) });
    for (const e of s.ents) {
      const inp = inputs[e.id] || { x: 0, y: 0, b: 0 };
      e.inv = Math.max(0, e.inv - dt);
      if (e.dead > 0) {
        e.dead -= dt;
        if (e.dead <= 0) {
          e.dead = 0; e.inv = 1.5;
          if (isDrone(e)) { const a = range(s, 0, 6.283); Object.assign(e, { hp: 60, x: Math.cos(a) * 8, y: 14, z: Math.sin(a) * 8 }); } else Object.assign(e, { hp: HPMAX, ammo: MAG, rl: 0 });
          emit('spawn', { id: e.id, x: e.x, y: e.y, z: e.z });
        }
        continue;
      }
      e.cd = Math.max(0, e.cd - dt);
      if (isDrone(e)) this.drone(s, e, dt, emit); else this.shoot(s, e, inp, dt, emit);
    }
    s.orbs = s.orbs.filter(o => {
      o.life -= dt; o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt;
      const e = s.ents.find(p => !isDrone(p) && !p.dead && Math.hypot(p.x - o.x, p.y - o.y, p.z - o.z) < 2);
      if (e) { this.damage(s, e, 14, o.by, emit, o); return false; }
      return o.life > 0;
    });
    if (!s.left || s.ents.some(e => e.score >= GOAL)) { s.phase = 'end'; emit('end', {}); }
  },

  // pose: [x,y,z,h,p] — AR'da kameradan, 3B modda bakış açısından gelir.
  move(e, inp, dt) {
    if (!inp) return;
    if (inp.pose) { [e.x, e.y, e.z, e.h, e.p] = inp.pose; return; }
    if (inp.h != null) { e.h = inp.h; e.p = inp.p; }
    e.y = EYE;
    if (e.dead) return;
    const sn = Math.sin(e.h), cs = Math.cos(e.h);
    e.x += (inp.x * cs - inp.y * sn) * 11 * dt; e.z += (-inp.x * sn - inp.y * cs) * 11 * dt;
    const d = Math.hypot(e.x, e.z); if (d > FLOOR) { e.x *= FLOOR / d; e.z *= FLOOR / d; }
  },

  shoot(s, e, inp, dt, emit) {
    if (e.rl > 0) { e.rl -= dt; if (e.rl <= 0) { e.rl = 0; e.ammo = MAG; emit('loaded', { id: e.id }); } }
    if (!e.rl && (e.ammo <= 0 || (pressed(e, inp, B) && e.ammo < MAG))) { e.rl = RELOAD; emit('reload', { id: e.id }); }
    if ((inp.b & A) && !e.cd && !e.rl) {
      e.cd = FIRE; e.ammo--; e.shots++; e.inv = 0;
      const d = forward(e); let tgt = null, near = 90;
      for (const o of s.ents) if (o !== e && !o.dead) { const t = rayHit(e, d, o); if (t < near) { near = t; tgt = o; } }
      emit('shot', { id: e.id, x: e.x, y: e.y, z: e.z, d: d.map(v => +v.toFixed(3)), l: +near.toFixed(1), hit: tgt?.id || '' });
      if (tgt) { e.hits++; this.damage(s, tgt, isDrone(tgt) ? 30 : 20, e.id, emit, { x: e.x + d[0] * near, y: e.y + d[1] * near, z: e.z + d[2] * near }); }
    }
    e.pb = inp.b;
  },

  drone(s, e, dt, emit) {
    // Rastgele hedef noktalar arasında yumuşak uçuş.
    if (Math.hypot(e.gx - e.x, e.gy - e.y, e.gz - e.z) < 1.2) { const a = range(s, 0, 6.283), r = range(s, 1, 10); e.gx = Math.cos(a) * r; e.gz = Math.sin(a) * r; e.gy = range(s, 4.5, 13); }
    const d = Math.hypot(e.gx - e.x, e.gy - e.y, e.gz - e.z) || 1, k = Math.min(1, dt * 1.8);
    e.vx += ((e.gx - e.x) / d * 5.5 - e.vx) * k; e.vz += ((e.gz - e.z) / d * 5.5 - e.vz) * k; e.vy = (e.vy || 0) + ((e.gy - e.y) / d * 4 - (e.vy || 0)) * k;
    e.x += e.vx * dt; e.y += e.vy * dt; e.z += e.vz * dt;
    const foes = s.ents.filter(o => !isDrone(o) && !o.dead);
    if (!foes.length) return;
    const t = foes[(e.i + Math.floor(s.t / 6)) % foes.length];
    e.h = Math.atan2(-(t.x - e.x), -(t.z - e.z));
    if (e.cd) return;
    e.cd = range(s, 2, 3.6);
    const m = range(s, -1.4, 1.4), dx = t.x + m - e.x, dy = t.y - 0.6 - e.y, dz = t.z - m - e.z, L = Math.hypot(dx, dy, dz) || 1;
    s.orbs.push({ id: s.uid++, by: e.id, x: e.x, y: e.y, z: e.z, vx: dx / L * 10, vy: dy / L * 10, vz: dz / L * 10, life: 5 });
    emit('orb', { id: e.id, x: e.x, y: e.y, z: e.z });
  },

  damage(s, e, n, by, emit, at) {
    if (e.inv > 0) return;
    e.hp -= n;
    const p = { id: e.id, by, n, x: at.x, y: at.y, z: at.z };
    if (e.hp > 0) { emit('hurt', p); return; }
    e.hp = 0; e.dead = isDrone(e) ? 2.5 : 3;
    const k = s.ents.find(o => o.id === by), pts = isDrone(e) ? 1 : 3;
    if (k && !isDrone(k)) k.score += pts;
    emit('kill', { ...p, pts });
  },

  bot: () => ({ x: 0, y: 0, b: 0 }),
  standings: s => s.ents.filter(e => !isDrone(e)).sort((a, b) => b.score - a.score).map(e => ({ id: e.id, score: `${e.score} puan`, tie: e.score })),
};
