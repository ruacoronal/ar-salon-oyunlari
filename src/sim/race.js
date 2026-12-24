import { A, B, base, clamp, collide, countdown, dist, drive, pressed, range, rnd, wrap } from './core.js';

export const HALF = 2.05;           // yol yarı genişliği
const N = 480, SCALE = 2.1;         // yol örnek sayısı, pist ölçeği
export const GUTTER = 1.1;          // çim şeridi

// Kontrol noktaları; pist kapalı Catmull-Rom eğrisidir.
const SHAPES = {
  sahil: [[-9, -1], [-8, -5.2], [-3.8, -6.3], [0, -4.4], [3.6, -6.4], [8.2, -5.4], [9.2, -1.6], [6, 0.4], [8.6, 3.4], [7, 6.2], [2.6, 6], [0.4, 2.6], [-3, 2.2], [-4.4, 5.6], [-8.2, 5.4]],
  kanyon: [[-9.2, 0], [-9, -4.8], [-5.8, -6.6], [-3, -4], [-3.4, -0.6], [-0.4, 0.4], [1.4, -2.6], [1.2, -6], [5, -6.8], [9, -4.6], [9.4, 0.6], [6.4, 2.4], [5.4, 5.6], [1.4, 6.6], [-1.8, 4.2], [-5, 5.8], [-8.4, 4.4]],
  kis: [[-9, 2], [-9.2, -3.4], [-6, -6.4], [-1.6, -6.6], [0.4, -3.6], [4, -3.4], [5.2, -6.4], [8.8, -5.8], [9.4, -1.8], [6.8, 0.6], [2.6, 0], [1.6, 3], [5.4, 4], [5.6, 6.6], [0, 6.8], [-3.2, 3.6], [-6, 6.2], [-8.4, 5.4]],
};

const cache = {};
export function track(name) {
  if (cache[name]) return cache[name];
  const P = SHAPES[name].map(p => p.map(v => v * SCALE)), n = P.length, raw = [];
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
  const boxes = [0.14, 0.42, 0.7].flatMap(f => [-1.25, 0, 1.25].map(s => at(f, s)));
  const pads = [0.27, 0.57, 0.88].map((f, i) => at(f, [0.7, -0.7, 0][i]));
  const coins = [0.06, 0.21, 0.34, 0.5, 0.64, 0.8].flatMap((f, i) => [0, 1, 2, 3, 4].map(k => at(f + k * 0.01, (i % 2 ? 1 : -1) * (1.1 - k * 0.25))));
  // Rampa: pistin en düz yerlerinden ikisi (başlangıçtan ve eşyalardan uzak)
  const bend = i => { let m = 0; for (let k = -10; k <= 26; k += 4) m = Math.max(m, Math.abs(wrap(pts[(i + k + N) % N].h - pts[i].h))); return m; };
  const cand = [...Array(N).keys()].filter(i => i > 40 && i < N - 40 && [...boxes, ...pads].every(b => Math.hypot(b.x - pts[i].x, b.z - pts[i].z) > 4)).sort((a, b) => bend(a) - bend(b));
  const r2 = cand.find(i => Math.abs(i - cand[0]) > N / 4), ramps = [cand[0], r2].filter(i => i != null).map(i => ({ ...pts[i], i }));
  return cache[name] = { name, pts, len, at, boxes, pads, coins, ramps };
}

export const ITEMS = ['turbo', 'muz', 'roket', 'kalkan', 'simsek', 'yildiz'];
const CAR = { max: 7.4, acc: 9, turn: 2.75, grip: 9 }, AID = { turn: 3.7, grip: 15 };      // AID: tam yardımda daha çevik araç
/** Yol ortasından yana uzaklık, sağ artı. */
const lateral = (q, e) => (e.x - q.x) * -Math.cos(q.h) + (e.z - q.z) * Math.sin(q.h);
const nearIdx = (T, e, from, span) => {
  let b = from, bd = Infinity;
  for (let k = -span; k <= span; k++) { const i = (from + k + N * 2) % N, p = T.pts[i], d = (p.x - e.x) ** 2 + (p.z - e.z) ** 2; if (d < bd) { bd = d; b = i; } }
  return [b, Math.sqrt(bd)];
};

function spinOut(s, e, emit, by) {
  if (e.inv > 0 || e.fin || e.star > 0 || e.y > 0.4) return;
  if (e.sh > 0) { e.sh = 0; e.inv = 0.6; emit('shield', { id: e.id, x: e.x, z: e.z }); return; }
  const lost = Math.min(3, e.coin); e.coin -= lost;
  e.spin = 1.1; e.inv = 2.2; e.boost = 0; e.dr = 0;
  emit('spin', { id: e.id, by, x: e.x, z: e.z, lost });
}

export default {
  id: 'race', name: 'Yarış', icon: '🏁', stick: false, buttons: { A: 'EŞYA', B: 'DRİFT' }, blurb: 'Drift, rampa ve eşyalarla dolu pistler. Sayı 1’deyken DRİFT’e bas, fırla.', minPlayers: 1,

  create(players, o, seed) {
    const T = track(o.track || 'sahil');
    const s = base(players, seed, { track: T.name, laps: o.laps || 3, order: [], over: 0, box: T.boxes.map(() => 0), coin: T.coins.map(() => 0), haz: [], uid: 1, diff: o.diff ?? 1 });
    s.ents.forEach((e, i) => {
      const p = T.at(-(0.016 + 0.012 * i), i % 2 ? 0.95 : -0.95);
      Object.assign(e, { x: p.x, z: p.z, h: p.h, idx: 0, prog: 0, coin: 0, item: '', dr: 0, ch: 0, boost: 0, sh: 0, off: 0, fin: 0, best: 0, lapAt: 0, wrong: 0, lap: 1, y: 0, vy: 0, star: 0, slow: 0, sl: 0, sb: 0, tr: 0, ln: i % 2 ? 0.95 : -0.95 });
      e.idx = nearIdx(T, e, N - 14, 26)[0]; e.prog = e.idx / N - 1;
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
      if (!playing) {
        // Fırlama: sayı 1'deyken basan turboyla, erken basan patinajla kalkar.
        if (inp.assist > 1 ? pressed(e, inp, A) || pressed(e, inp, B) : pressed(e, inp, B)) if (!e.sb) e.sb = s.cd < 1 ? 1 : inp.assist > 1 ? 0 : -1;
        e.pb = inp.b; continue;
      }
      if (e.sb) { if (e.sb > 0) { e.boost = 1.1; emit('boost', { id: e.id, x: e.x, z: e.z, start: 1 }); } else e.spin = 0.8; e.sb = 0; }
      e.boost = Math.max(0, e.boost - dt); e.sh = Math.max(0, e.sh - dt); e.star = Math.max(0, e.star - dt); e.slow = Math.max(0, e.slow - dt);
      const air = e.y > 0.02 || e.vy > 0;
      const speed = Math.hypot(e.vx, e.vz);

      // Drift: basılı tutup dönerken şarj olur, bırakınca turbo verir.
      let sx = inp.x, gas = inp.y < -0.5 ? -1 : 1;
      let hold = !!(inp.b & B) && !e.fin;
      if (inp.assist > 1) [sx, gas, hold] = this.pilot(T, e, inp, speed, dt);
      else if (inp.dir) {
        // Yön modu: çubuk pistte gidilecek yönü gösterir (dışarıdan bakarken en kolayı).
        const m = Math.hypot(inp.x, inp.y), d = m > 0.2 ? wrap(Math.atan2(inp.x, inp.y) - e.h) : 0;
        sx = clamp(-d * 2.2, -1, 1); gas = m > 0.2 ? Math.abs(d) > 2.2 ? 0.25 : 1 : 0;
      }
      if (inp.assist === 1) {
        // Az yardım: direksiyon oyuncuda; yalnızca yoldan taşarken yola geri kırar.
        const o = lateral(T.pts[e.idx], e); if (Math.abs(o) > HALF * 0.55) { const p = T.pts[(e.idx + 9) % N], d = -wrap(Math.atan2(p.x - e.x, p.z - e.z) - e.h), k = clamp((Math.abs(o) / HALF - 0.55) * 1.8, 0, 0.8); sx = clamp(sx * (1 - k) + clamp(d * 2.4, -1, 1) * k, -1, 1); }
      }
      if (hold && !e.dr && !air && Math.abs(sx) > 0.25 && speed > 3.6 && !e.spin) { e.dr = Math.sign(sx); e.ch = 0; emit('drift', { id: e.id }); }
      if (e.dr) {
        e.ch = Math.min(1, e.ch + dt * (0.42 + 0.3 * Math.max(0, sx * e.dr)));
        if (!hold || speed < 2.2 || e.spin || air) { if (e.ch > 0.4 && !e.spin) { e.boost = 0.3 + e.ch * 0.6; emit('boost', { id: e.id, x: e.x, z: e.z }); } e.dr = 0; e.ch = 0; }
      }
      const off = e.off > HALF && !e.boost && !air && !e.star;
      const max = CAR.max * (1 + e.coin * 0.012) * (off ? 0.5 : 1) * (e.boost ? 1.38 : 1) * (e.fin ? 0.5 : 1) * (e.star ? 1.2 : 1) * (e.slow ? 0.55 : 1) * (inp.pace || 1);
      const aid = inp.assist > 1, steer = air ? sx * 0.35 : e.dr ? aid ? sx : clamp(e.dr * 0.62 + sx * 0.55, -1.15, 1.15) : sx;
      drive(e, steer, air ? 1 : gas, { max, acc: e.boost ? 22 : off ? 12 : CAR.acc, turn: aid ? AID.turn : CAR.turn, grip: aid ? e.dr ? 8 : AID.grip : e.dr ? 3.2 : CAR.grip }, dt);
      if (air) {
        if ((inp.assist > 1 || ((inp.b & (A | B)) && !(e.pb & (A | B)))) && !e.tr) { e.tr = 1; emit('trick', { id: e.id }); }
        e.vy -= 17 * dt; e.y += e.vy * dt;
        if (e.y <= 0) { e.y = 0; e.vy = 0; emit('land', { id: e.id, x: e.x, z: e.z }); if (e.tr) { e.boost = Math.max(e.boost, 0.9); e.tr = 0; emit('boost', { id: e.id, x: e.x, z: e.z }); } }
      } else for (const r of T.ramps) if (dist(e, r) < HALF * 0.95 && speed > 4 && Math.abs(wrap(e.h - r.h)) < 0.9 && Math.abs((e.x - r.x) * Math.sin(r.h) + (e.z - r.z) * Math.cos(r.h)) < 0.45) { e.vy = 5.2 + speed * 0.22; e.dr = 0; emit('jump', { id: e.id, x: e.x, z: e.z }); }

      // İlerleme: yalnızca son konumun yakınında aranır, böylece kestirmeyle tur atlanamaz.
      const [idx, d] = nearIdx(T, e, e.idx, 18);
      let step = idx - e.idx; if (step > N / 2) step -= N; else if (step < -N / 2) step += N;
      e.idx = idx; e.off = d; e.prog += step / N;
      const p = T.pts[idx], fwd = e.vx * Math.sin(p.h) + e.vz * Math.cos(p.h);
      e.wrong = fwd < -0.8 ? Math.min(2, e.wrong + dt) : 0;
      // Çim şeridinin dışı bariyerdir: araç kayarak geri döner, yarıştan kopmaz.
      const lim = HALF + GUTTER;
      if (d > lim && d <= HALF + 2.1) {
        const nx = (e.x - p.x) / d, nz = (e.z - p.z) / d, out = e.vx * nx + e.vz * nz;
        e.x = p.x + nx * lim; e.z = p.z + nz * lim;
        if (out > 0) { e.vx -= nx * out * 1.2; e.vz -= nz * out * 1.2; if (out > 1.5) emit('wall', { id: e.id, x: e.x, z: e.z }); }
      }
      if (d > HALF + 2.1) { Object.assign(e, { x: p.x, z: p.z, h: p.h, vx: 0, vz: 0, spin: 0, dr: 0, inv: 1.5, wrong: 0, ln: 0 }); emit('reset', { id: e.id }); }

      if (!e.fin) {
        const lap = Math.floor(e.prog) + 1;
        if (lap > e.lap) {
          const time = s.t - e.lapAt; e.lapAt = s.t; e.lap = lap;
          const rec = !e.best || time < e.best; if (rec) e.best = time;
          if (lap > s.laps) { e.fin = s.t; s.order.push(e.id); emit('finish', { id: e.id, pos: s.order.length, time: s.t }); }
          else emit('lap', { id: e.id, lap, of: s.laps, time, rec: rec && lap > 2 });
        }
        // Rüzgâr koridoru: öndekinin hemen arkasında kalmak hız kazandırır.
        const lead = s.ents.some(o => { if (o === e) return false; const d = dist(o, e); return d > 1 && d < 4.6 && Math.abs(wrap(Math.atan2(o.x - e.x, o.z - e.z) - e.h)) < 0.24; });
        e.sl = lead && speed > 5 && !e.boost ? e.sl + dt : Math.max(0, e.sl - dt * 2); if (e.sl > 1.1) { e.sl = 0; e.boost = 0.7; emit('boost', { id: e.id, x: e.x, z: e.z, slip: 1 }); }
        if (!air) for (const pad of T.pads) if (dist(e, pad) < 1 && e.boost < 0.5) { e.boost = 0.9; emit('boost', { id: e.id, x: e.x, z: e.z, pad: 1 }); }
        T.boxes.forEach((b, i) => {
          if (s.box[i] || dist(e, b) > 0.8) return;
          s.box[i] = 4;
          if (!e.item) {
            const behind = this.rank(s).indexOf(e) / Math.max(1, s.ents.length - 1), k = rnd(s);
            const W = { turbo: 2 + behind * 2, roket: 2 + behind * 2, muz: 3 - behind * 2, kalkan: 2 - behind, simsek: behind > 0.6 ? 1.2 : 0, yildiz: behind > 0.45 ? behind * 1.6 : 0 }; let t = k * Object.values(W).reduce((a, b) => a + b); for (const it in W) { t -= W[it]; if (t <= 0) { e.item = it; break; } } e.item ||= 'turbo';
          }
          emit('box', { id: e.id, item: e.item, x: b.x, z: b.z });
        });
        T.coins.forEach((c, i) => { if (!s.coin[i] && dist(e, c) < 0.75 && e.y < 0.6) { s.coin[i] = 8; e.coin = Math.min(10, e.coin + 1); emit('coin', { id: e.id, x: c.x, z: c.z }); } });
        if (pressed(e, inp, A) && e.item && !e.spin) this.use(s, e, emit);
      }
      e.pb = inp.b;
    }

    if (playing) {
      collide(s.ents.filter(e => e.y < 0.5), 0.46, 0.5, (a, b, v, x, z) => { if (v > 1.6) emit('crash', { ids: [a.id, b.id], x, z, v }); for (const [p, q] of [[a, b], [b, a]]) if (p.star && !q.star) spinOut(s, q, emit, p.id); });
      s.haz = s.haz.filter(h => {
        h.life -= dt; h.arm = Math.max(0, h.arm - dt);
        if (h.k === 'roket') {
          const tgt = s.ents.filter(e => e.id !== h.by && !e.fin && dist(e, h) < 4.6 && Math.abs(wrap(Math.atan2(e.x - h.x, e.z - h.z) - h.h)) < 1.2).sort((a, b) => dist(a, h) - dist(b, h))[0];
          h.idx = nearIdx(T, h, h.idx, 18)[0];
          const g = tgt || T.pts[(h.idx + 7) % N];
          h.h = wrap(h.h + clamp(wrap(Math.atan2(g.x - h.x, g.z - h.z) - h.h), -7 * dt, 7 * dt));
          h.x += Math.sin(h.h) * 14 * dt; h.z += Math.cos(h.h) * 14 * dt;
        }
        const hit = s.ents.find(e => !e.fin && (e.id !== h.by || !h.arm) && !e.inv && e.y < 0.5 && dist(e, h) < 0.62);
        if (hit) spinOut(s, hit, emit, h.by);
        return !hit && h.life > 0;
      });
      const left = s.ents.filter(e => !e.fin), people = left.some(e => !e.id.startsWith('bot'));
      if (s.order.length) s.over += dt;
      if (!left.length || (!people && s.order.length) || s.over > 25) { s.phase = 'end'; emit('end', {}); }
    }
  },

  /**
   * Tam yardım: araç yolu kendi izler, oyuncu yalnızca şerit seçer. Parmak sağa: sağa kay; bırak: şeridinde kal.
   * @returns {[number, number, boolean]} direksiyon, gaz, drift
   */
  pilot(T, e, inp, v, dt) {
    const q = T.pts[e.idx], o = lateral(q, e);
    const side = inp.dir ? clamp((inp.x * -Math.cos(q.h) + inp.y * Math.sin(q.h)) * 1.25, -1, 1) : inp.x;
    if (Math.abs(side) > 0.12) e.ln = clamp(e.ln + side * 6.5 * dt, o - 1.5, o + 1.5);
    e.ln = clamp(e.ln, 0.75 - HALF, HALF - 0.75);
    // Yolun az ilerideki yönünü tut, şeritten sapmayı yumuşakça kapat.
    const p = T.pts[(e.idx + 3 + Math.round(v * 0.55)) % N], way = v > 1.5 ? Math.atan2(e.vx, e.vz) : e.h, d = clamp(-wrap(p.h - way) + Math.atan((e.ln - o) * 2.4 / Math.max(3, v)), -1.3, 1.3);      // kayarken burun değil, gidilen yön önemli
    // Önündeki viraja sığacak hızı bil: araç dönebildiğinden hızlı girmesin.
    let bend = 0; for (let k = 4; k < 30; k += 4) bend = Math.max(bend, Math.abs(wrap(T.pts[(e.idx + k + 5) % N].h - T.pts[(e.idx + k - 4) % N].h)) / (9 * T.len / N));
    const safe = AID.turn * 0.86 / Math.max(0.05, bend), far = T.pts[(e.idx + 26) % N], sharp = v > 4.5 && Math.abs(d) > 0.3 && Math.abs(wrap(far.h - e.h)) > 0.9;
    return [clamp(d * 3, -1, 1), clamp(safe / CAR.max, 0.42, 1), !e.fin && (e.dr ? Math.abs(d) > 0.14 || e.ch < 0.42 : sharp)];
  },

  use(s, e, emit) {
    const it = e.item; e.item = '';
    const fx = Math.sin(e.h), fz = Math.cos(e.h), h = { id: s.uid++, by: e.id, idx: e.idx, h: e.h };
    if (it === 'turbo') { e.boost = 1.5; emit('boost', { id: e.id, x: e.x, z: e.z }); }
    if (it === 'kalkan') e.sh = 8;
    if (it === 'yildiz') { e.star = 5; e.spin = 0; }
    if (it === 'simsek') for (const o of s.ents) if (o !== e && !o.fin && !o.star) { if (o.sh > 0) o.sh = 0; else { o.slow = 2.4; o.boost = 0; o.coin = Math.max(0, o.coin - 1); emit('zap', { id: o.id, x: o.x, z: o.z }); } }
    if (it === 'muz') s.haz.push({ ...h, k: 'muz', x: e.x - fx * 0.95, z: e.z - fz * 0.95, life: 40, arm: 1.2 });
    if (it === 'roket') s.haz.push({ ...h, k: 'roket', x: e.x + fx * 0.8, z: e.z + fz * 0.8, life: 3.5, arm: 9 });
    emit('use', { id: e.id, item: it, x: e.x, z: e.z });
  },

  rank(s) { return [...s.ents].sort((a, b) => (a.fin && b.fin ? a.fin - b.fin : a.fin ? -1 : b.fin ? 1 : b.prog - a.prog)); },

  bot(s, e, m) {
    if (s.phase === 'count') return { x: 0, y: 1, b: s.diff === 2 && s.cd < 0.8 && e.i % 2 ? A : 0, assist: 2 };
    // Botlar da yolu oyuncunun yardımıyla izler; kendi şeridini seçer, muzdan kaçar, eşya kullanır.
    m.side ??= (e.i - 2) * 0.45; m.wait ??= 1 + e.i * 0.7;
    let side = m.side + Math.sin(s.t * 0.5 + e.i * 2) * 0.5;
    for (const h of s.haz) if (h.k === 'muz' && dist(e, h) < 4) { const o = lateral(track(s.track).pts[h.idx], h); side = o > 0 ? o - 1.3 : o + 1.3; }
    // Yakın yarış: insanın önüne açılan bot yavaşlar, geride kalan toparlar.
    const lead = s.ents.filter(o => !o.id.startsWith('bot')).reduce((q, o) => Math.max(q, o.prog), -9), gap = lead > -9 ? e.prog - lead : 0;
    let b = 0; if (e.item) { m.wait -= 1 / 60; if (m.wait < 0) { b |= A; m.wait = (1.5 + e.i * 0.8) * (2 - s.diff * 0.5); } }
    return { x: clamp((side - e.ln) * 0.6, -1, 1), y: 1, b, assist: 2, pace: [0.86, 0.93, 0.985][s.diff] - e.i * 0.008 + clamp(-gap * 0.6, -0.09, 0.05) };
  },

  standings(s) {
    return this.rank(s).map(e => ({ id: e.id, score: e.fin ? `${mm(e.fin)}` : `Tur ${clamp(Math.floor(e.prog) + 1, 1, s.laps)}` }));
  },
};
export const mm = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
