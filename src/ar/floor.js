// Zemin haritası. İşaretçi zeminin düzlemini verir; bu sınıf zemindeki desen noktalarını o düzleme göre
// numaralar ve sonraki karelerde arayıp telefonun konumunu bulur. İşaretçi kadrajdan çıkınca takip sürer.
// Dünya: işaretçi orijin, y=0 zemin, birim işaretçi kenarı. Kamera uzayı OpenCV düzeni.
import { solvePose, FOCAL } from './pose.js';

const mul = (A, B) => { const o = new Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o[i * 3 + j] = A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j]; return o; };
const tr = A => [A[0], A[3], A[6], A[1], A[4], A[7], A[2], A[5], A[8]];
const app = (R, x, y, z) => [R[0] * x + R[1] * y + R[2] * z, R[3] * x + R[4] * y + R[5] * z, R[6] * x + R[7] * y + R[8] * z];
const center = (R, t) => [-(R[0] * t[0] + R[3] * t[1] + R[6] * t[2]), -(R[1] * t[0] + R[4] * t[1] + R[7] * t[2]), -(R[2] * t[0] + R[5] * t[1] + R[8] * t[2])];
const fromCenter = (R, C) => app(R, ...C).map(v => -v);
export function expm(x, y, z) {
  const a = Math.hypot(x, y, z); if (a < 1e-12) return [1, -z, y, z, 1, -x, -y, x, 1];
  x /= a; y /= a; z /= a; const c = Math.cos(a), s = Math.sin(a), k = 1 - c;
  return [c + x * x * k, x * y * k - z * s, x * z * k + y * s, y * x * k + z * s, c + y * y * k, y * z * k - x * s, z * x * k - y * s, z * y * k + x * s, c + z * z * k];
}
export function logm(R) {
  const c = Math.max(-1, Math.min(1, (R[0] + R[4] + R[8] - 1) / 2)), a = Math.acos(c), k = a < 1e-6 ? 0.5 : a / (2 * Math.sin(a));
  return [(R[7] - R[5]) * k, (R[2] - R[6]) * k, (R[3] - R[1]) * k];
}
const rotY = a => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 1, 0, -s, 0, c]; };
/** Yerçekimi dünyasındaki three kamera yönelimi (dördey) -> yerçekimi dünyasından OpenCV kameraya dönüş. */
export function gyroMatrix([x, y, z, w]) {
  const R = [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)], T = tr(R);
  return [T[0], T[1], T[2], -T[3], -T[4], -T[5], -T[6], -T[7], -T[8]];
}

function half(src, w, h) {
  const W = w >> 1, H = h >> 1, o = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0, i = y * 2 * w, k = y * W; x < W; x++, i += 2, k++) o[k] = (src[i] + src[i + 1] + src[i + w] + src[i + w + 1] + 2) >> 2;
  return { d: o, w: W, h: H };
}
const lerp = (I, x, y) => { const X = x | 0, Y = y | 0, a = x - X, b = y - Y, i = Y * I.w + X, d = I.d; return (d[i] * (1 - a) + d[i + 1] * a) * (1 - b) + (d[i + I.w] * (1 - a) + d[i + I.w + 1] * a) * b; };

const MAXPTS = 900, HALFP = 5;

export class FloorTracker {
  constructor(focal = FOCAL) { this.focal = focal; this.fsum = [0, 0, 0]; this.reset(); }
  reset() { this.pts = []; this.kfs = []; this.R = null; this.t = null; this.psi = null; this.lost = 0; this.src = 'none'; this.flat = false; this.offFlat = 0; this.vel = [0, 0, 0]; }

  /**
   * @param marker işaretçi köşeleri ya da null
   * @param q yerçekimine hizalı kamera yönelimi (jiroskop ya da dünya motoru) ya da null
   * @param xp dünya motorunun kamera konumu (kendi ölçeğinde) ya da null
   */
  track(gray, w, h, marker, q, xp = null) {
    const F = this.f = this.focal * Math.max(w, h); this.w = w; this.h = h; this.cx = w / 2; this.cy = h / 2;
    const L1 = half(gray, w, h), L2 = half(L1.d, L1.w, L1.h);
    const G = q && gyroMatrix(q), up = G && [G[1], G[4], G[7]];

    // 1) Öngörü: dönüş jiroskoptan, konum son hızdan.
    let R = this.R, t = this.t, C = R && center(R, t);
    if (R) {
      if (G && this.G) R = mul(mul(G, tr(this.G)), R);
      else if (!G && this.w0) R = mul(expm(...this.w0.map(v => v * 0.8)), R);
      const k = this.lost ? 0 : 0.7, step = this.carry(xp);
      C = step ? C.map((v, i) => v + step[i]) : C.map((v, i) => v + this.vel[i] * k);
      t = fromCenter(R, C);
    }
    // Jiroskop görüntüden biraz geç gelir ve bazı telefonlarda yoktur: kalan dönüşü iki kare arasındaki kaymadan bul.
    const L3 = half(L2.d, L2.w, L2.h); let spin = 0;
    if (R && this.L3 && this.L3.w === L3.w) {
      const e = app(mul(R, tr(this.R)), 0, 0, 1), px = e[0] / e[2] * F / 8, py = e[1] / e[2] * F / 8, s = shift(this.L3, L3, px, py, 14);
      if (s) { R = mul(expm(-(s[1] - py) * 8 / F, (s[0] - px) * 8 / F, 0), R); t = fromCenter(R, C); }
      spin = Math.hypot(s ? s[0] : px, s ? s[1] : py) * 8 / F;
    }
    this.L3 = L3; this.spin = spin;
    const R0 = R, C0 = C; let src = 'none', obs = [], corners = null;

    // 2) İşaretçi: ilk konum ve en güvenilir ölçüm.
    if (marker) {
      const p = solvePose(marker, w, h, R && { R: [[R[0], R[1], R[2]], [R[3], R[4], R[5]], [R[6], R[7], R[8]]] }, this.focal);
      if (p && p.err < Math.max(w, h) * 0.012) {
        const mR = p.R.flat(), mt = p.t; corners = marker;
        if (up) {
          const tilt = Math.acos(Math.min(1, mR[1] * up[0] + mR[4] * up[1] + mR[7] * up[2])) * 57.3, size = Math.hypot(marker[0][0] - marker[2][0], marker[0][1] - marker[2][1]);
          this.offFlat = Math.min(12, Math.max(0, this.offFlat + (tilt > 13 + 500 / size ? 1 : -1))); this.flat = this.offFlat < 6; this.tilt = tilt;
        } else { this.flat = true; this.tilt = null; }
        if (this.flat) this.calibrate(marker);
        const jump = R && Math.hypot(...center(mR, mt).map((v, i) => v - C[i]));
        // Uzun süre kâğıtsız kalıp dönünce ya da kâğıt yer değiştirince haritayı işaretçiye göre yeniden kur.
        if (!R || jump > 1.6 + 0.25 * mt[2] || (this.src !== 'marker' && jump > 0.5)) {
          if (R && jump > 1.6 + 0.25 * mt[2]) { this.far = (this.far || 0) + 1; } else this.far = 0;
          if (!R || this.far > 3) { this.pts = []; this.kfs = []; this.far = 0; }
          if (!R || !this.far) { R = mR; t = mt; C = center(R, t); }
          else corners = null;
          this.vel = [0, 0, 0];
        } else this.far = 0;
        if (corners) src = 'marker';
      }
    }
    if (!R) { this.G = G; return this.result('none', 0); }

    const pri = { up: this.flat && up, Rp: G || this.lost ? R0 || R : null, Cp: corners ? null : C0, tight: xp && this.scale ? 0.1 : 0.12 };
    // 3) Zemin noktalarını önce kaba, sonra ince ölçekte ara.
    let n = 0;
    if (this.flat || !corners) {
      let vis = this.visible(R, t);
      if (corners) {
        // Bulanık ya da kenarda kesilen işaretçi tek başına yanıltır: önce öngörüden zemini de kullanarak çöz.
        const o = this.lost ? [] : this.match(vis.slice(0, 46), L2, 4, R, t, 6, 0.62), s = this.solve(R, t, o.length > 9 ? o : [], corners, { up: this.flat && up, Rp: o.length > 9 ? null : R0 || R, Cp: null }, 5, 8);
        R = s.R; t = s.t; vis = this.visible(R, t);
      }
      const rc = corners ? 5 : Math.min(13, 7 + this.lost * 2 + (G ? 0 : 3));
      obs = this.match(vis.slice(0, 46), L2, 4, R, t, rc, 0.62);
      if (obs.length >= 6 || corners) {
        const s1 = this.solve(R, t, obs, corners, pri, 5, 7);
        if (corners || s1.n >= 6) {
          obs = this.match(vis, L1, 2, s1.R, s1.t, corners ? 3 : 4, 0.66);
          for (const p of vis) p.miss = (p.miss || 0) + 1;
          for (const o of obs) o.p.miss = 0;
          const s2 = this.solve(s1.R, s1.t, obs, corners, pri, 1.5, 8);
          n = s2.n;
          if (corners || (n >= 9 && n > obs.length * 0.4)) { R = s2.R; t = s2.t; if (!corners) src = 'floor'; }
        }
      }
    }

    // 4) Hiçbiri yetmediyse yönü jiroskoptan al, konumu koru.
    if (src === 'none') {
      this.lost++; this.vel = [0, 0, 0];
      if (G && this.psi != null) { // Hızlı dönüşte görüntüden ölçülen dönüş, geciken sensörden doğrudur.
        if (R0 && this.spin > 0.02) { const Y = mul(tr(G), R0); this.psi = Math.atan2(Y[2] - Y[6], Y[0] + Y[8]); }
        R = mul(G, rotY(this.psi)); C = xp && this.scale ? C0 : center(this.R, this.t); t = fromCenter(R, C); src = xp && this.scale ? 'motion' : 'gyro'; if (this.flat && this.lost > 3 && (this.spin < 0.03 || this.lost > 12)) this.grow(L1, R, t, null, 0, true); }     // bildiğimiz yer bitti: buradan yeni harita başlat
      else { R = this.R; t = this.t; }
    } else {
      const c = center(R, t), old = this.R && center(this.R, this.t);
      this.vel = old && !this.lost ? c.map((v, i) => Math.max(-0.5, Math.min(0.5, this.vel[i] * 0.5 + (v - old[i]) * 0.5))) : [0, 0, 0];
      if (this.R && !this.lost) this.w0 = logm(mul(R, tr(this.R))); else this.w0 = null;
      this.lost = 0;
      if (G) { const Y = mul(tr(G), R), a = Math.atan2(Y[2] - Y[6], Y[0] + Y[8]); this.psi = this.psi == null || corners ? a : this.psi + Math.atan2(Math.sin(a - this.psi), Math.cos(a - this.psi)) * 0.3; }
      if (xp && this.psi != null) this.fitScale(c, xp);
      this.judge(obs, R, t);
      if (this.flat) this.grow(L1, R, t, corners, n);
    }
    this.R = R; this.t = t; this.G = G; this.src = src; this.xp = xp;
    return this.result(src, n);
  }

  /** Dünya motorunun son adımı, bizim eksenlerimiz ve ölçeğimizle. */
  carry(xp) {
    if (!xp || !this.xp || !this.scale || this.psi == null) return null;
    const d = app(rotY(-this.psi), xp[0] - this.xp[0], xp[1] - this.xp[1], xp[2] - this.xp[2]).map(v => v * this.scale);
    const L = Math.hypot(...d), max = 0.12 + 0.05 * this.t[2] / (1 + this.spin * 25);      // motor yeniden konumlandıysa ya da hızlı dönüşte sıçramayı taşıma
    return L > 1.2 ? [0, 0, 0] : L > max ? d.map(v => v * max / L) : d;
  }

  // Motorun ölçeği keyfîdir: yükseklik oranıyla başla, işaretçi/zemin varken ortak hareketten düzelt.
  fitScale(c, xp) {
    if (!this.scale) { if (xp[1] > 0.05) this.scale = c[1] / xp[1]; this.anchor = null; this.sab = this.scale * 0.5; this.sbb = 0.5; return; }
    const a = this.anchor; this.anchorAge = (this.anchorAge || 0) + 1;
    if (!a || this.anchorAge > 40) { this.anchor = { c, xp }; this.anchorAge = 0; return; }
    const d = app(rotY(-this.psi), xp[0] - a.xp[0], xp[1] - a.xp[1], xp[2] - a.xp[2]), e = c.map((v, i) => v - a.c[i]), L = Math.hypot(...e);
    if (L < 0.6) return;
    this.sab = this.sab * 0.9 + d[0] * e[0] + d[1] * e[1] + d[2] * e[2]; this.sbb = this.sbb * 0.9 + d[0] ** 2 + d[1] ** 2 + d[2] ** 2;
    const s = this.sab / this.sbb; if (s > this.scale * 0.6 && s < this.scale * 1.6) this.scale += (s - this.scale) * 0.3;
    this.anchor = { c, xp }; this.anchorAge = 0;
  }

  result(src, n) { return { src, n, pts: this.pts.length, flat: this.flat, tilt: this.tilt ?? null, focal: this.focal, R: this.R && [this.R.slice(0, 3), this.R.slice(3, 6), this.R.slice(6, 9)], t: this.t }; }

  project(R, t, X, Z) { const x = R[0] * X + R[2] * Z + t[0], y = R[3] * X + R[5] * Z + t[1], z = R[6] * X + R[8] * Z + t[2]; return z < 0.2 ? null : [this.f * x / z + this.cx, this.f * y / z + this.cy, z]; }

  visible(R, t) {
    const out = [], cells = new Map(), m = 26;
    for (const p of this.pts) {
      const s = this.project(R, t, p.X, p.Z);
      if (!s || s[0] < m || s[1] < m || s[0] > this.w - m || s[1] > this.h - m) continue;
      const k = p.z / s[2]; if (k < 0.45 || k > 2.3) continue;
      out.push([p, p.ok - p.bad * 2 - (p.miss || 0) - Math.abs(Math.log(k)) * 4, s]);
    }
    out.sort((a, b) => b[1] - a[1]);
    const first = [], rest = [];
    for (const o of out) { const c = (o[2][0] / 80 | 0) * 100 + (o[2][1] / 80 | 0), q = cells.get(c) || 0; cells.set(c, q + 1); if (q < 1) first.push(o[0]); else if (q < 3) rest.push(o[0]); }
    return first.concat(rest).slice(0, 110);
  }

  // Noktanın yaması, zemin düzlemi üzerinden bugünkü bakış açısına bükülüp aranır.
  match(list, I, scale, R, t, rad, min) {
    const out = [], S = (2 * HALFP + 1) ** 2, T = this._T ||= new Float32Array(S), D = this._D ||= new Float32Array(31 * 31), f = this.f, d = I.d, W = I.w;
    for (const p of list) {
      const s = this.project(R, t, p.X, p.Z); if (!s) continue;
      const u = s[0] / scale - 0.5 + 0.5 / scale, v = s[1] / scale - 0.5 + 0.5 / scale, K = p.kf;
      // Görüntüdeki 1 piksellik adımların zemindeki, oradan referans karedeki karşılığı.
      const A = this.warp(R, t, s, p, scale); if (!A) continue;
      const img = scale === 4 ? K.L2 : K.L1, ks = scale, ru = p.u / ks - 0.5 + 0.5 / ks, rv = p.v / ks - 0.5 + 0.5 / ks;
      let mean = 0, q = 0, ok = true;
      for (let y = -HALFP; y <= HALFP && ok; y++) for (let x = -HALFP; x <= HALFP; x++) {
        const X = ru + A[0] * x + A[1] * y, Y = rv + A[2] * x + A[3] * y;
        if (X < 0 || Y < 0 || X >= img.w - 1 || Y >= img.h - 1) { ok = false; break; }
        mean += T[q++] = lerp(img, X, Y);
      }
      if (!ok) continue;
      mean /= S; let nn = 0; for (let i = 0; i < S; i++) { T[i] -= mean; nn += T[i] * T[i]; }
      if (nn < S * 5) continue;
      const cx = Math.round(u), cy = Math.round(v), side = 2 * rad + 1;
      if (cx - rad - HALFP < 0 || cy - rad - HALFP < 0 || cx + rad + HALFP >= W || cy + rad + HALFP >= I.h) continue;
      let best = -1, bi = 0;
      for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
        let a = 0, b = 0, c = 0, k = 0;
        for (let y = -HALFP; y <= HALFP; y++) { let o = (cy - rad + j + y) * W + cx - rad + i - HALFP; for (let x = 0; x <= 2 * HALFP; x++, o++, k++) { const g = d[o]; a += g; b += g * g; c += g * T[k]; } }
        const z = c / Math.sqrt(nn * Math.max(1, b - a * a / S)); D[j * side + i] = z; if (z > best) { best = z; bi = j * side + i; }
      }
      if (best < min) continue;
      const bx = bi % side, by = (bi / side) | 0; if (!bx || !by || bx === side - 1 || by === side - 1) continue;
      const px = D[bi - 1], qx = D[bi + 1], py = D[bi - side], qy = D[bi + side], ex = px - 2 * best + qx, ey = py - 2 * best + qy;
      const X = cx - rad + bx + (ex < -1e-6 ? 0.5 * (px - qx) / ex : 0), Y = cy - rad + by + (ey < -1e-6 ? 0.5 * (py - qy) / ey : 0);
      out.push({ p, u: (X + 0.5) * scale - 0.5, v: (Y + 0.5) * scale - 0.5, z: best });
    }
    return out;
  }

  warp(R, t, s, p, scale) {
    const f = this.f, T = tr(R), C = center(R, t), K = p.kf, back = (u, v) => { const d = app(T, (u - this.cx) / f, (v - this.cy) / f, 1); if (d[1] > -0.02) return null; const k = -C[1] / d[1]; return this.project(K.R, K.t, C[0] + d[0] * k, C[2] + d[2] * k); };
    const a = back(s[0], s[1]), b = back(s[0] + 4, s[1]), c = back(s[0], s[1] + 4); if (!a || !b || !c) return null;
    const A = [(b[0] - a[0]) / 4, (c[0] - a[0]) / 4, (b[1] - a[1]) / 4, (c[1] - a[1]) / 4], det = Math.abs(A[0] * A[3] - A[1] * A[2]);
    return det > 0.12 && det < 8 ? A : null;
  }

  // Sağlam ağırlıklı Gauss-Newton: zemin noktaları + işaretçi köşeleri + jiroskop ve süreklilik önselleri.
  solve(R, t, obs, corners, pri, sigma, iters) {
    const f = this.f, QS = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]; let n = 0;
    for (let it = 0; it < iters; it++) {
      const H = new Float64Array(36), g = new Float64Array(6), J = new Float64Array(6);
      const add = (e, w) => { for (let i = 0; i < 6; i++) { if (!J[i]) continue; g[i] -= w * J[i] * e; for (let j = 0; j < 6; j++) H[i * 6 + j] += w * J[i] * J[j]; } };
      const point = (X, Z, u, v, s, k, robust) => {
        const x = R[0] * X + R[2] * Z + t[0], y = R[3] * X + R[5] * Z + t[1], z = R[6] * X + R[8] * Z + t[2]; if (z < 0.2) return Infinity;
        const a = x / z, b = y / z, eu = f * a + this.cx - u, ev = f * b + this.cy - v, r = Math.hypot(eu, ev), c = s * robust;
        const w = robust ? (r < c ? (1 - (r / c) ** 2) ** 2 : 0) * k / (s * s) : k / (s * s); if (!w) return r;
        const fz = f / z;
        J[0] = -fz * a * y; J[1] = fz * (z + a * x); J[2] = -fz * y; J[3] = fz; J[4] = 0; J[5] = -fz * a; add(eu, w);
        J[0] = -fz * (z + b * y); J[1] = fz * b * x; J[2] = fz * x; J[3] = 0; J[4] = fz; J[5] = -fz * b; add(ev, w);
        return r;
      };
      const wide = it < 2 ? 3 : 1; n = 0;
      for (const o of obs) { const r = point(o.p.X, o.p.Z, o.u, o.v, sigma * wide, o.p.ok > 4 ? 1 : 0.3, 3); o.r = r; if (r < sigma * 2) n++; }
      if (corners) for (let i = 0; i < 4; i++) point(QS[i][0], QS[i][1], corners[i][0], corners[i][1], 0.35 + 25 * (this.spin || 0), 1, 0);
      const triple = (e, w, col, off) => { for (let r = 0; r < 3; r++) { J.fill(0); for (let c = 0; c < 3; c++) J[off + c] = col[r * 3 + c]; add(e[r], w); } };
      if (pri.up) { const x = R[1], y = R[4], z = R[7]; triple([x - pri.up[0], y - pri.up[1], z - pri.up[2]], 1 / (0.012 ** 2), [0, z, -y, -z, 0, x, y, -x, 0], 0); }
      if (pri.Rp) triple(logm(mul(R, tr(pri.Rp))), 1 / ((corners ? 0.2 : 0.05) ** 2), [1, 0, 0, 0, 1, 0, 0, 0, 1], 0);
      if (pri.Cp) { const C = center(R, t), d = app(R, C[0] - pri.Cp[0], C[1] - pri.Cp[1], C[2] - pri.Cp[2]); triple(d, 1 / (pri.tight ** 2), [-1, 0, 0, 0, -1, 0, 0, 0, -1], 3); }
      for (let i = 0; i < 6; i++) H[i * 7] = H[i * 7] * 1.0001 + 1e-3;
      const x = chol6(H, g); if (!x) break;
      const E = expm(x[0], x[1], x[2]); R = mul(E, R); t = app(E, ...t).map((v, i) => v + x[3 + i]);
      if (it > 3 && Math.hypot(...x) < 1e-5) break;
    }
    return { R, t, n };
  }

  // Zemine ait olmayan noktalar (eşya, ayak) bakış açısı değişince tutmaz; onları ele.
  judge(obs, R, t) {
    for (const o of obs) { const s = this.project(R, t, o.p.X, o.p.Z), r = s ? Math.hypot(s[0] - o.u, s[1] - o.v) : 99; o.p.seen = 1; if (r < 2.6) { o.p.ok = Math.min(30, o.p.ok + 1); o.p.miss = 0; } else o.p.bad++; }
    this.pts = this.pts.filter(p => !(p.bad > 3 && p.bad > p.ok * 0.5) && !(p.miss > 5 && p.ok < 4) && !(p.miss > 60));
  }

  grow(L1, R, t, corners, n, blind = false) {
    const C = center(R, t), last = this.last, fwd = [R[6], R[7], R[8]];
    let vis = 0; const taken = []; for (const p of this.pts) { const s = this.project(R, t, p.X, p.Z); if (s && s[0] > 0 && s[1] > 0 && s[0] < this.w && s[1] < this.h && !(p.miss > 2)) { vis++; taken.push(s); } }
    const moved = !last || this.kfs.length === 0 || Math.hypot(C[0] - last.C[0], C[1] - last.C[1], C[2] - last.C[2]) > 0.16 * C[1] || fwd[0] * last.f[0] + fwd[1] * last.f[1] + fwd[2] * last.f[2] < 0.965;
    this.age = (this.age || 0) + 1;
    if (!(moved && this.age > 2) && !(vis < 45 && this.age > 6)) return;
    if (!corners && n < 8 && !blind) return;
    if (this.spin > (vis < 40 ? 0.12 : 0.04)) return;           // hızlı dönüşte kare bulanıktır; yalnız mecbursa ekle
    this.age = 0; this.last = { C, f: fwd };
    const L2 = half(L1.d, L1.w, L1.h), K = { L1, L2, R, t };
    const T = tr(R), cor = shiTomasi(L1), cells = new Map(); let added = 0;
    for (const s of taken) { const c = (s[0] / 56 | 0) * 100 + (s[1] / 56 | 0); cells.set(c, (cells.get(c) || 0) + 1); }
    const inMarker = (u, v) => { if (!corners) return false; let mx = 0, my = 0; for (const c of corners) { mx += c[0] / 4; my += c[1] / 4; } return Math.hypot(u - mx, v - my) < 1.5 * Math.hypot(corners[0][0] - mx, corners[0][1] - my); };
    for (const [x, y] of cor) {
      const u = x * 2 + 0.5, v = y * 2 + 0.5, c = (u / 56 | 0) * 100 + (v / 56 | 0), q = cells.get(c) || 0;
      if (q >= 2 || inMarker(u, v)) continue;
      const d = app(T, (u - this.cx) / this.f, (v - this.cy) / this.f, 1); if (d[1] > -0.12) continue;      // ufka yakın: derinlik güvenilmez
      const k = -C[1] / d[1], X = C[0] + d[0] * k, Z = C[2] + d[2] * k;
      if (Math.hypot(d[0], d[2]) * k > 7 * C[1]) continue;
      cells.set(c, q + 1); this.pts.push({ X, Z, u, v, z: k, kf: K, ok: 0, bad: 0 }); if (++added > 90) break;
    }
    if (added) this.kfs.push(K);
    if (this.pts.length > MAXPTS || this.kfs.length > 60) {
      // Yeni öğrenilenler korunur; yer açmak için kanıtı zayıf eski noktalar gider.
      const fresh = new Set(this.kfs.slice(-6)), keep = this.pts.filter(p => fresh.has(p.kf)), old = this.pts.filter(p => !fresh.has(p.kf)).sort((a, b) => (b.ok - b.bad) - (a.ok - a.bad));
      this.pts = keep.concat(old.slice(0, Math.max(0, MAXPTS - 120 - keep.length)));
      const used = new Set(this.pts.map(p => p.kf)); this.kfs = this.kfs.filter(k => used.has(k));
      if (this.kfs.length > 54) { const drop = new Set(this.kfs.splice(0, this.kfs.length - 54)); this.pts = this.pts.filter(p => !drop.has(p.kf)); }
    }
  }

  // Kareye dik olmayan her işaretçi görüntüsü odak uzaklığı hakkında bilgi taşır; hepsi biriktirilir.
  calibrate(c) { this.lastCorners = c; }
}

function chol6(H, b) {
  const L = new Float64Array(36), y = new Float64Array(6);
  for (let i = 0; i < 6; i++) for (let j = 0; j <= i; j++) { let s = H[i * 6 + j]; for (let k = 0; k < j; k++) s -= L[i * 6 + k] * L[j * 6 + k]; if (i === j) { if (s <= 0) return null; L[i * 7] = Math.sqrt(s); } else L[i * 6 + j] = s / L[j * 7]; }
  for (let i = 0; i < 6; i++) { let s = b[i]; for (let k = 0; k < i; k++) s -= L[i * 6 + k] * y[k]; y[i] = s / L[i * 7]; }
  for (let i = 5; i >= 0; i--) { let s = y[i]; for (let k = i + 1; k < 6; k++) s -= L[k * 6 + i] * y[k]; y[i] = s / L[i * 7]; }
  return y;
}

/** İki küçük kare arasındaki ötelenme (px); beklenen (ex, ey) çevresinde aranır. */
function shift(a, b, ex, ey, rad) {
  const w = a.w, h = a.h, X0 = Math.round(ex), Y0 = Math.round(ey), side = 2 * rad + 1, S = new Float32Array(side * side); let best = Infinity, bi = 0;
  for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
    const dx = X0 - rad + i, dy = Y0 - rad + j, x0 = Math.max(2, 2 + dx), x1 = Math.min(w - 2, w - 2 + dx), y0 = Math.max(2, 2 + dy), y1 = Math.min(h - 2, h - 2 + dy);
    if (x1 - x0 < w * 0.35 || y1 - y0 < h * 0.35) { S[j * side + i] = Infinity; continue; }
    let s = 0, n = 0, m = 0; for (let y = y0; y < y1; y += 2) for (let x = x0, o = y * w + x0, q = (y - dy) * w + x0 - dx; x < x1; x += 2, o += 2, q += 2) { const e = b.d[o] - a.d[q]; s += e * e; m += e; n++; }
    const v = s / n - (m / n) ** 2; S[j * side + i] = v; if (v < best) { best = v; bi = j * side + i; }
  }
  const x = bi % side, y = (bi / side) | 0; if (!x || !y || x === side - 1 || y === side - 1) return null;
  const sub = (p, q) => { const d = p - 2 * best + q; return isFinite(d) && d > 1e-6 ? 0.5 * (p - q) / d : 0; };
  return [X0 - rad + x + sub(S[bi - 1], S[bi + 1]), Y0 - rad + y + sub(S[bi - side], S[bi + side])];
}

/** Köşe benzeri noktalar, güçlüden zayıfa. */
function shiTomasi(I) {
  const { w, h } = I, d = new Uint8Array(w * h), s = I.d, out = [], step = 14, R = 3, m = 12;
  // Sensör gürültüsü köşe sanılmasın diye önce yumuşat.
  for (let y = 1; y < h - 1; y++) for (let x = 1, o = y * w + 1; x < w - 1; x++, o++) d[o] = (s[o] * 4 + (s[o - 1] + s[o + 1] + s[o - w] + s[o + w]) * 2 + s[o - w - 1] + s[o - w + 1] + s[o + w - 1] + s[o + w + 1]) >> 4;
  for (let cy = m; cy < h - m - step; cy += step) for (let cx = m; cx < w - m - step; cx += step) {
    let best = 0, bx = 0, by = 0;
    // Önce hücrede en güçlü gradyanlı birkaç adayı ele, sonra özdeğere bak.
    for (let y = cy; y < cy + step; y += 2) for (let x = cx; x < cx + step; x += 2) {
      let a = 0, b = 0, c = 0;
      for (let j = -R; j <= R; j += 1) for (let i = -R; i <= R; i += 1) { const o = (y + j) * w + x + i, gx = d[o + 1] - d[o - 1], gy = d[o + w] - d[o - w]; a += gx * gx; b += gx * gy; c += gy * gy; }
      const e = (a + c) / 2 - Math.sqrt(((a - c) / 2) ** 2 + b * b); if (e > best) { best = e; bx = x; by = y; }
    }
    if (best > 150) out.push([bx, by, best]);
  }
  return out.sort((a, b) => b[2] - a[2]);
}
