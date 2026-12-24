// Bütün oyunların ortak kuralları. Durum düz JSON'dur: ağdan olduğu gibi geçer, istemcide aynen ilerletilir.
// Yön: h=0 -> +z; ileri = (sin h, cos h).
export const TICK = 1 / 60;
export const A = 1, B = 2;          // düğmeler
export const NO_INPUT = Object.freeze({ x: 0, y: 0, b: 0 });

export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const wrap = a => { a = (a + Math.PI) % (2 * Math.PI); return (a < 0 ? a + 2 * Math.PI : a) - Math.PI; };
export const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export function rnd(s) {
  s.r = (s.r + 0x6D2B79F5) >>> 0;
  let t = s.r;
  t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61);
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
}
export const range = (s, a, b) => a + (b - a) * rnd(s);

export function base(players, seed, extra) {
  return { r: seed >>> 0, t: 0, phase: 'count', cd: 3.99, ents: players.map((p, i) => ({ id: p.id, i, x: 0, z: 0, h: 0, vx: 0, vz: 0, pb: 0, spin: 0, inv: 0 })), ...extra };
}

/** Geri sayım. Oyun oynanıyorsa true döner. */
export function countdown(s, dt, emit) {
  if (s.phase !== 'count') return s.phase === 'play';
  const was = Math.ceil(s.cd); s.cd -= dt; const now = Math.ceil(s.cd);
  if (now < was && now > 0) emit('count', { n: now });
  if (s.cd <= 0) { s.phase = 'play'; emit('go', {}); }
  return false;
}

export const pressed = (e, inp, btn) => !!(inp.b & btn) && !(e.pb & btn);

/** Araç sürüşü. steer -1..1 (sağ +), gas -1..1. c: {max, acc, turn, grip} */
export function drive(e, steer, gas, c, dt) {
  const fx = Math.sin(e.h), fz = Math.cos(e.h);
  let f = e.vx * fx + e.vz * fz, l = e.vx * fz - e.vz * fx;
  if (e.spin > 0) { e.spin = Math.max(0, e.spin - dt); steer = 0; gas = 0; f *= Math.exp(-3 * dt); }
  if (e.inv > 0) e.inv = Math.max(0, e.inv - dt);
  const target = gas >= 0 ? gas * c.max : gas * c.max * 0.4;
  const a = Math.abs(target) > Math.abs(f) || target * f < 0 ? c.acc : c.acc * 0.55;
  f += clamp(target - f, -a * dt, a * dt);
  l *= Math.exp(-c.grip * dt);
  e.h = wrap(e.h - steer * c.turn * clamp(Math.abs(f) / (c.max * 0.35), 0, 1) * (f < -0.1 ? -1 : 1) * dt);
  const gx = Math.sin(e.h), gz = Math.cos(e.h);
  e.vx = gx * f + gz * l; e.vz = gz * f - gx * l;
  e.x += e.vx * dt; e.z += e.vz * dt;
}

/** Çubuğun gösterdiği dünya yönüne dönerek sür (x,y = dünya x,z). */
export function driveToward(e, inp, c, dt) {
  const m = Math.min(1, Math.hypot(inp.x, inp.y));
  if (m < 0.15) return drive(e, 0, 0, c, dt);
  const d = wrap(Math.atan2(inp.x, inp.y) - e.h);
  drive(e, clamp(-d * 3, -1, 1), m * (Math.abs(d) > 2 ? 0.35 : 1), c, dt);
}

/** Kontrol yardımı: çubuk bir hedefe kabaca bakıyorsa yönü tam ona çevirir. cone radyan. */
export function nudge(e, inp, list, reach, cone) {
  const m = Math.hypot(inp.x, inp.y); if (m < 0.2) return inp;
  const h = Math.atan2(inp.x, inp.y); let best = null, bv = Infinity;
  for (const o of list) { const d = dist(e, o); if (d > reach || d < 0.05) continue; const a = Math.abs(wrap(Math.atan2(o.x - e.x, o.z - e.z) - h)); if (a > cone) continue; const v = d + a * 4; if (v < bv) { bv = v; best = o; } }
  return best ? { ...inp, ...toward(e, best.x, best.z, m), b: inp.b } : inp;
}
/** Kolay botlar yavaş, zor botlar tam güçte oynar. */
export const botPace = s => [0.72, 0.87, 1][s.diff ?? 1];

/** Araçları birbirinden ayırır ve momentum aktarır. */
export function collide(list, r, bounce, onHit, mass = () => 1) {
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = list[i], b = list[j], dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) || 1e-4;
    if (d >= 2 * r) continue;
    const nx = dx / d, nz = dz / d, ma = mass(a), mb = mass(b), ka = 2 * mb / (ma + mb), kb = 2 - ka, push = (2 * r - d) / 2;
    a.x -= nx * push * ka; a.z -= nz * push * ka; b.x += nx * push * kb; b.z += nz * push * kb;
    const v = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
    if (v <= 0) continue;
    const k = v * (1 + bounce) / 2;
    a.vx -= nx * k * ka; a.vz -= nz * k * ka; b.vx += nx * k * kb; b.vz += nz * k * kb;
    onHit?.(a, b, v, (a.x + b.x) / 2, (a.z + b.z) / 2, nx, nz);
  }
}

/** Dairesel engelden dışarı it. */
export function bumpCircle(e, o, r) {
  const dx = e.x - o.x, dz = e.z - o.z, d = Math.hypot(dx, dz) || 1e-4, m = o.r + r;
  if (d >= m) return 0;
  const nx = dx / d, nz = dz / d, v = -(e.vx * nx + e.vz * nz);
  e.x = o.x + nx * m; e.z = o.z + nz * m;
  if (v > 0) { e.vx += nx * v * 1.4; e.vz += nz * v * 1.4; }
  return Math.max(0, v);
}

export function keepInside(e, R) {
  const d = Math.hypot(e.x, e.z);
  if (d <= R) return 0;
  const nx = e.x / d, nz = e.z / d, v = e.vx * nx + e.vz * nz;
  e.x = nx * R; e.z = nz * R;
  if (v > 0) { e.vx -= nx * v * 1.4; e.vz -= nz * v * 1.4; }
  return Math.max(0, v);
}

export const toward = (e, x, z, m = 1) => { const d = Math.hypot(x - e.x, z - e.z) || 1; return { x: (x - e.x) / d * m, y: (z - e.z) / d * m, b: 0 }; };
export const nearest = (e, list) => list.reduce((b, o) => { const d = dist(e, o); return d < b.d ? { d, o } : b; }, { d: Infinity, o: null });
export const mmss = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
