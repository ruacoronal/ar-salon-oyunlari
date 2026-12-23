import { A, B, base, clamp, collide, countdown, dist, drive, pressed, range, rnd, wrap } from './core.js';

export const HALF = 1.25;           // yol yarı genişliği
const N = 320;                      // yol örnek sayısı

// Kontrol noktaları; pist kapalı Catmull-Rom eğrisidir.
const SHAPES = {
  sahil: [[-9, -1], [-8, -5.2], [-3.8, -6.3], [0, -4.4], [3.6, -6.4], [8.2, -5.4], [9.2, -1.6], [6, 0.4], [8.6, 3.4], [7, 6.2], [2.6, 6], [0.4, 2.6], [-3, 2.2], [-4.4, 5.6], [-8.2, 5.4]],
  kanyon: [[-9.2, 0], [-9, -4.8], [-5.8, -6.6], [-3, -4], [-3.4, -0.6], [-0.4, 0.4], [1.4, -2.6], [1.2, -6], [5, -6.8], [9, -4.6], [9.4, 0.6], [6.4, 2.4], [5.4, 5.6], [1.4, 6.6], [-1.8, 4.2], [-5, 5.8], [-8.4, 4.4]],
  kis: [[-9, 2], [-9.2, -3.4], [-6, -6.4], [-1.6, -6.6], [0.4, -3.6], [4, -3.4], [5.2, -6.4], [8.8, -5.8], [9.4, -1.8], [6.8, 0.6], [2.6, 0], [1.6, 3], [5.4, 4], [5.6, 6.6], [0, 6.8], [-3.2, 3.6], [-6, 6.2], [-8.4, 5.4]],
};

const cache = {};
export function track(name) {
  if (cache[name]) return cache[name];
  const P = SHAPES[name], n = P.length, raw = [];
  for (let i = 0; i < n; i++) for (let k = 0; k < 40; k++) {
    const t = k / 40, [a, b, c, d] = [-1, 0, 1, 2].map(o => P[(i + o + n) % n]);
    raw.push([0, 1].map(j => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3)));
  }
  // Eşit aralıklı örneklere çevir.
  const L = [0];
  for (let i = 1; i <= raw.length; i++) { const a = raw[i - 1], b = raw[i % raw.length]; L.push(L[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const len = L.at(-1), pts = [];
  for (let i = 0, j = 0; i < N; i++) {
    const s = len * i / N;
    while (L[j + 1] < s) j++;
    const u = (s - L[j]) / (L[j + 1] - L[j]), a = raw[j], b = raw[(j + 1) % raw.length];
    pts.push({ x: a[0] + (b[0] - a[0]) * u, z: a[1] + (b[1] - a[1]) * u });
  }
  pts.forEach((p, i) => { const a = pts[(i + N - 1) % N], b = pts[(i + 1) % N]; p.h = Math.atan2(b.x - a.x, b.z - a.z); });
  const at = (f, side = 0) => { const p = pts[((Math.round(f * N) % N) + N) % N]; return { x: p.x - Math.cos(p.h) * side, z: p.z + Math.sin(p.h) * side, h: p.h }; };
  const boxes = [0.14, 0.42, 0.7].flatMap(f => [-0.75, 0, 0.75].map(s => at(f, s)));
  const pads = [0.27, 0.57, 0.88].map((f, i) => at(f, [0.4, -0.4, 0][i]));
  const coins = [0.06, 0.21, 0.34, 0.5, 0.64, 0.8].flatMap((f, i) => [0, 1, 2, 3].map(k => at(f + k * 0.012, (i % 2 ? 0.6 : -0.6))));
  return cache[name] = { name, pts, len, at, boxes, pads, coins };
}

export const ITEMS = ['turbo', 'muz', 'roket', 'kalkan'];
const CAR = { max: 4.7, acc: 6.5, turn: 3.1, grip: 9 };
const nearIdx = (T, e, from, span) => {
  let b = from, bd = Infinity;
  for (let k = -span; k <= span; k++) { const i = (from + k + N * 2) % N, p = T.pts[i], d = (p.x - e.x) ** 2 + (p.z - e.z) ** 2; if (d < bd) { bd = d; b = i; } }
  return [b, Math.sqrt(bd)];
};

function spinOut(s, e, emit, by) {
  if (e.inv > 0 || e.fin) return;
  if (e.sh > 0) { e.sh = 0; e.inv = 0.6; emit('shield', { id: e.id, x: e.x, z: e.z }); return; }
  const lost = Math.min(3, e.coin); e.coin -= lost;
  e.spin = 1.1; e.inv = 2.2; e.boost = 0; e.dr = 0;
  emit('spin', { id: e.id, by, x: e.x, z: e.z, lost });
}

export default {
  id: 'race', name: 'Yarış', icon: '🏁', stick: false, buttons: { A: 'EŞYA', B: 'DRİFT' }, blurb: 'Drift yap, eşya topla, 3 turu ilk sen bitir.', minPlayers: 1,

  create(players, o, seed) {
    const T = track(o.track || 'sahil');
    const s = base(players, seed, { track: T.name, laps: o.laps || 3, order: [], over: 0, box: T.boxes.map(() => 0), coin: T.coins.map(() => 0), haz: [], uid: 1 });
    s.ents.forEach((e, i) => {
      const p = T.at(-(0.022 + 0.017 * i), i % 2 ? 0.55 : -0.55);
      Object.assign(e, { x: p.x, z: p.z, h: p.h, idx: 0, prog: 0, coin: 0, item: '', dr: 0, ch: 0, boost: 0, sh: 0, off: 0, fin: 0, best: 0, lapAt: 0, wrong: 0, lap: 1 });
      e.idx = nearIdx(T, e, N - 12, 20)[0]; e.prog = e.idx / N - 1;
    });
    return s;
  },

  step(s, inputs, dt, emit) {
    const T = track(s.track), playing = countdown(s, dt, emit);
    if (s.phase === 'end') return;
    if (playing) s.t += dt;
    s.box = s.box.map(v => Math.max(0, v - dt)); s.coin = s.coin.map(v => Math.max(0, v - dt));

    for (const e of s.ents) {
      const inp = inputs[e.id] || { x: 0, y: 0, b: 0 };
      if (!playing) { e.pb = inp.b; continue; }
      e.boost = Math.max(0, e.boost - dt); e.sh = Math.max(0, e.sh - dt);
      const speed = Math.hypot(e.vx, e.vz);

      // Drift: basılı tutup dönerken şarj olur, bırakınca turbo verir.
      const hold = !!(inp.b & B) && !e.fin;
      if (hold && !e.dr && Math.abs(inp.x) > 0.25 && speed > 2.6 && !e.spin) { e.dr = Math.sign(inp.x); e.ch = 0; emit('drift', { id: e.id }); }
      if (e.dr) {
        e.ch = Math.min(1, e.ch + dt * (0.42 + 0.3 * Math.max(0, inp.x * e.dr)));
        if (!hold || speed < 1.6 || e.spin) { if (e.ch > 0.4 && !e.spin) { e.boost = 0.3 + e.ch * 0.6; emit('boost', { id: e.id, x: e.x, z: e.z }); } e.dr = 0; e.ch = 0; }
      }
      const off = e.off > HALF && !e.boost;
      const max = CAR.max * (1 + e.coin * 0.012) * (off ? 0.5 : 1) * (e.boost ? 1.38 : 1) * (e.fin ? 0.5 : 1);
      const steer = e.dr ? clamp(e.dr * 0.62 + inp.x * 0.55, -1.15, 1.15) : inp.x;
      drive(e, steer, inp.y < -0.5 ? -1 : 1, { max, acc: e.boost ? 22 : off ? 12 : CAR.acc, turn: CAR.turn, grip: e.dr ? 3.2 : CAR.grip }, dt);

      // İlerleme: yalnızca son konumun yakınında aranır, böylece kestirmeyle tur atlanamaz.
      const [idx, d] = nearIdx(T, e, e.idx, 14);
      let step = idx - e.idx; if (step > N / 2) step -= N; else if (step < -N / 2) step += N;
      e.idx = idx; e.off = d; e.prog += step / N;
      const p = T.pts[idx], fwd = e.vx * Math.sin(p.h) + e.vz * Math.cos(p.h);
      e.wrong = fwd < -0.8 ? Math.min(2, e.wrong + dt) : 0;
      // Çim şeridinin dışı bariyerdir: araç kayarak geri döner, yarıştan kopmaz.
      const lim = HALF + 0.85;
      if (d > lim && d <= HALF + 2.1) {
        const nx = (e.x - p.x) / d, nz = (e.z - p.z) / d, out = e.vx * nx + e.vz * nz;
        e.x = p.x + nx * lim; e.z = p.z + nz * lim;
        if (out > 0) { e.vx -= nx * out * 1.2; e.vz -= nz * out * 1.2; if (out > 1.5) emit('wall', { id: e.id, x: e.x, z: e.z }); }
      }
      if (d > HALF + 2.1) { Object.assign(e, { x: p.x, z: p.z, h: p.h, vx: 0, vz: 0, spin: 0, dr: 0, inv: 1.5, wrong: 0 }); emit('reset', { id: e.id }); }

      if (!e.fin) {
        const lap = Math.floor(e.prog) + 1;
        if (lap > e.lap) {
          const time = s.t - e.lapAt; e.lapAt = s.t; e.lap = lap;
          const rec = !e.best || time < e.best; if (rec) e.best = time;
          if (lap > s.laps) { e.fin = s.t; s.order.push(e.id); emit('finish', { id: e.id, pos: s.order.length, time: s.t }); }
          else emit('lap', { id: e.id, lap, of: s.laps, time, rec: rec && lap > 2 });
        }
        for (const pad of T.pads) if (dist(e, pad) < 0.7 && e.boost < 0.5) { e.boost = 0.9; emit('boost', { id: e.id, x: e.x, z: e.z, pad: 1 }); }
        T.boxes.forEach((b, i) => {
          if (s.box[i] || dist(e, b) > 0.62) return;
          s.box[i] = 4;
          if (!e.item) {
            const behind = this.rank(s).indexOf(e) / Math.max(1, s.ents.length - 1), k = rnd(s);
            e.item = k < 0.25 + behind * 0.15 ? 'turbo' : k < 0.5 + behind * 0.3 ? 'roket' : k < 0.8 ? 'muz' : 'kalkan';
          }
          emit('box', { id: e.id, item: e.item, x: b.x, z: b.z });
        });
        T.coins.forEach((c, i) => { if (!s.coin[i] && dist(e, c) < 0.55) { s.coin[i] = 8; e.coin = Math.min(10, e.coin + 1); emit('coin', { id: e.id, x: c.x, z: c.z }); } });
        if (pressed(e, inp, A) && e.item && !e.spin) this.use(s, e, emit);
      }
      e.pb = inp.b;
    }

    if (playing) {
      collide(s.ents, 0.42, 0.5, (a, b, v, x, z) => { if (v > 1.4) emit('crash', { ids: [a.id, b.id], x, z, v }); });
      s.haz = s.haz.filter(h => {
        h.life -= dt; h.arm = Math.max(0, h.arm - dt);
        if (h.k === 'roket') {
          const tgt = s.ents.filter(e => e.id !== h.by && !e.fin && dist(e, h) < 3.2 && Math.abs(wrap(Math.atan2(e.x - h.x, e.z - h.z) - h.h)) < 1.2).sort((a, b) => dist(a, h) - dist(b, h))[0];
          h.idx = nearIdx(T, h, h.idx, 14)[0];
          const g = tgt || T.pts[(h.idx + 7) % N];
          h.h = wrap(h.h + clamp(wrap(Math.atan2(g.x - h.x, g.z - h.z) - h.h), -7 * dt, 7 * dt));
          h.x += Math.sin(h.h) * 9.5 * dt; h.z += Math.cos(h.h) * 9.5 * dt;
        }
        const hit = s.ents.find(e => !e.fin && (e.id !== h.by || !h.arm) && !e.inv && dist(e, h) < 0.55);
        if (hit) spinOut(s, hit, emit, h.by);
        return !hit && h.life > 0;
      });
      const left = s.ents.filter(e => !e.fin), people = left.some(e => !e.id.startsWith('bot'));
      if (s.order.length) s.over += dt;
      if (!left.length || (!people && s.order.length) || s.over > 25) { s.phase = 'end'; emit('end', {}); }
    }
  },

  use(s, e, emit) {
    const it = e.item; e.item = '';
    const fx = Math.sin(e.h), fz = Math.cos(e.h), h = { id: s.uid++, by: e.id, idx: e.idx, h: e.h };
    if (it === 'turbo') { e.boost = 1.5; emit('boost', { id: e.id, x: e.x, z: e.z }); }
    if (it === 'kalkan') e.sh = 7;
    if (it === 'muz') s.haz.push({ ...h, k: 'muz', x: e.x - fx * 0.95, z: e.z - fz * 0.95, life: 40, arm: 1.2 });
    if (it === 'roket') s.haz.push({ ...h, k: 'roket', x: e.x + fx * 0.8, z: e.z + fz * 0.8, life: 3.5, arm: 9 });
    emit('use', { id: e.id, item: it, x: e.x, z: e.z });
  },

  rank(s) { return [...s.ents].sort((a, b) => (a.fin && b.fin ? a.fin - b.fin : a.fin ? -1 : b.fin ? 1 : b.prog - a.prog)); },

  bot(s, e, m) {
    const T = track(s.track), v = Math.hypot(e.vx, e.vz);
    m.side ??= (e.i - 2) * 0.22; m.wait ??= 1 + e.i * 0.7;
    const look = 5 + Math.round(v * 1.25), p = T.pts[(e.idx + look) % N];
    let side = m.side;
    for (const h of s.haz) if (h.k === 'muz' && dist(e, h) < 2.4) side = -Math.sign((h.x - T.pts[h.idx].x) || 1) * 0.6;
    const tx = p.x - Math.cos(p.h) * side, tz = p.z + Math.sin(p.h) * side;
    const d = -wrap(Math.atan2(tx - e.x, tz - e.z) - e.h);
    // Botlar arada gaz keser: insan oyuncuyla başa baş kalsınlar.
    const lead = s.ents.filter(o => !o.id.startsWith('bot')).reduce((q, o) => Math.max(q, o.prog), -9);
    m.k = ((m.k || 0) + 1) % 10;
    const ease = lead > -9 && e.prog > lead + 0.09 && m.k < 3;
    let b = 0;
    if (e.item) { m.wait -= 1 / 60; if (m.wait < 0) { b |= A; m.wait = 1.5 + (e.i * 0.8); } }
    const far = T.pts[(e.idx + 20) % N], sharp = Math.abs(d) > 0.3 && v > 3.5 && Math.abs(wrap(far.h - e.h)) > 0.75;
    if (e.dr ? Math.abs(d) > 0.18 || e.ch < 0.42 : sharp) b |= B;
    return { x: clamp(d * 2.4, -1, 1), y: ease || (Math.abs(d) > 0.9 && v > 3) ? -1 : 1, b };
  },

  standings(s) {
    return this.rank(s).map(e => ({ id: e.id, score: e.fin ? `${mm(e.fin)}` : `Tur ${clamp(Math.floor(e.prog) + 1, 1, s.laps)}` }));
  },
};
export const mm = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
