// Hiro işaretçisi algılayıcısı. Saf hesap: DOM yok, hem worker'da hem Node testlerinde çalışır.
// Adımlar: yerel eşikleme -> kontur -> dörtgen -> kenar oturtma -> desen doğrulama.

export const PATTERN = [255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,205,150,255,255,120,233,139,198,255,255,255,255,255,255,255,255,162,58,255,255,3,213,97,177,232,242,231,255,217,200,253,255,162,34,148,148,2,213,37,148,67,33,119,139,19,46,74,253,162,25,108,108,1,213,37,148,67,122,251,11,197,254,51,193,162,58,255,255,3,213,37,148,67,152,249,6,211,255,63,186,162,58,255,255,3,213,37,148,67,152,255,112,38,81,50,249,244,231,255,255,225,250,198,227,232,243,255,254,185,167,245,255];
const N = 16;

// Desenin dört yönü, sıfır ortalama ve birim norm.
const TEMPLATES = [0, 1, 2, 3].map(r => {
  const o = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let u = x, v = y;
    for (let i = 0; i < r; i++) [u, v] = [v, N - 1 - u];
    o[y * N + x] = PATTERN[v * N + u];
  }
  return normalize(o);
});

function normalize(a) {
  let m = 0, s = 0;
  for (const v of a) m += v;
  m /= a.length;
  for (let i = 0; i < a.length; i++) { a[i] -= m; s += a[i] * a[i]; }
  s = Math.sqrt(s) || 1;
  for (let i = 0; i < a.length; i++) a[i] /= s;
  return a;
}

export function rgbaToGray(rgba, out) {
  const n = rgba.length >> 2;
  const g = out && out.length === n ? out : new Uint8Array(n);
  for (let i = 0, j = 0; i < n; i++, j += 4) g[i] = (rgba[j] * 77 + rgba[j + 1] * 150 + rgba[j + 2] * 29) >> 8;
  return g;
}

// Birim kareyi (0,0)-(1,1) dört köşeye taşıyan homografi.
export function squareToQuad(q) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  const dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3;
  const d = dx1 * dy2 - dx2 * dy1;
  if (Math.abs(d) < 1e-9) return null;
  const g = (sx * dy2 - dx2 * sy) / d, h = (dx1 * sy - sx * dy1) / d;
  return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h, 1];
}

const CONFIGS = [{ r: 1 / 20, k: 0.13 }, { r: 1 / 8, k: 0.2 }, { r: 1 / 44, k: 0.08 }];
const DX = [1, 1, 0, -1, -1, -1, 0, 1], DY = [0, 1, 1, 1, 0, -1, -1, -1];

export class Detector {
  constructor() { this.cfg = 0; this.alt = 0; this.w = this.h = 0; }

  resize(w, h) {
    if (w === this.w && h === this.h) return;
    this.w = w; this.h = h;
    this.integral = new Uint32Array((w + 1) * (h + 1));
    this.bin = new Uint8Array(w * h);
    this.seen = new Uint8Array(w * h);
  }

  /** @returns {{corners:number[][], score:number}|null} köşeler: sol üst, sağ üst, sağ alt, sol alt */
  detect(gray, w, h) {
    this.resize(w, h);
    this.buildIntegral(gray);
    // Son işe yarayan ayar + sırayla bir alternatif: arama sürerken kare süresi sınırlı kalır.
    this.alt = (this.alt + 1) % CONFIGS.length;
    for (const c of new Set([this.cfg, this.alt])) {
      this.threshold(gray, CONFIGS[c]);
      const best = this.findBest(gray);
      if (best) { this.cfg = c; return best; }
    }
    return null;
  }

  buildIntegral(g) {
    const { w, h, integral: I } = this, W = w + 1;
    for (let y = 0; y < h; y++) {
      let row = 0;
      for (let x = 0; x < w; x++) {
        row += g[y * w + x];
        I[(y + 1) * W + x + 1] = I[y * W + x + 1] + row;
      }
    }
  }

  threshold(g, { r, k }) {
    const { w, h, integral: I, bin } = this, W = w + 1;
    const R = Math.max(4, Math.round(Math.max(w, h) * r));
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - R), y1 = Math.min(h, y + R + 1), ya = y ? y - 1 : 0, yb = Math.min(h, y + 2);
      for (let x = 0; x < w; x++) {
        const x0 = x > R ? x - R : 0, x1 = x + R + 1 < w ? x + R + 1 : w;
        const mean = (I[y1 * W + x1] - I[y0 * W + x1] - I[y1 * W + x0] + I[y0 * W + x0]) / ((x1 - x0) * (y1 - y0));
        // 3x3 ortalama: sensör gürültüsünün binlerce sahte kontur üretmesini önler.
        const xa = x ? x - 1 : 0, xb = x + 2 < w ? x + 2 : w;
        const p = (I[yb * W + xb] - I[ya * W + xb] - I[yb * W + xa] + I[ya * W + xa]) / ((xb - xa) * (yb - ya));
        bin[y * w + x] = p < mean * (1 - k) && mean - p > 6 ? 1 : 0;
      }
    }
    // Dış çerçeveyi temizle ki kontur izleme görüntü dışına taşmasın.
    for (let x = 0; x < w; x++) bin[x] = bin[(h - 1) * w + x] = 0;
    for (let y = 0; y < h; y++) bin[y * w] = bin[y * w + w - 1] = 0;
  }

  findBest(g) {
    const { w, h, bin, seen } = this;
    seen.fill(0);
    let best = null;
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (!bin[i] || bin[i - 1] || seen[i]) continue;
      const c = this.trace(x, y);
      if (!c) continue;
      const quad = fitQuad(c);
      if (!quad) continue;
      const refined = refineQuad(g, w, h, quad);
      if (!refined) continue;
      const m = matchPattern(g, w, h, refined);
      if (m && (!best || m.score > best.score)) best = m;
    }
    return best;
  }

  trace(sx, sy) {
    const { w, bin, seen } = this;
    const pts = [], limit = (this.w + this.h) * 4;
    let x = sx, y = sy, from = 5, firstDir = -1;
    let minX = x, maxX = x, minY = y, maxY = y;
    for (let n = 0; n < limit; n++) {
      let d = -1;
      for (let k = 0; k < 8; k++) {
        const t = (from + k) & 7;
        if (bin[(y + DY[t]) * w + x + DX[t]]) { d = t; break; }
      }
      if (d < 0) return null;
      if (x === sx && y === sy) { if (firstDir < 0) firstDir = d; else if (d === firstDir) break; }
      seen[y * w + x] = 1;
      pts.push(x, y);
      x += DX[d]; y += DY[d];
      if (x < minX) minX = x; else if (x > maxX) maxX = x;
      if (y < minY) minY = y; else if (y > maxY) maxY = y;
      from = (d + 5) & 7;
    }
    if (pts.length < 100 || maxX - minX < 12 || maxY - minY < 12) return null;
    // Dışbükey bir dörtgenin çevresi, sınır kutusunun çevresini aşamaz; pütürlü lekeleri burada ele.
    if (pts.length / 2 > 2.5 * (maxX - minX + maxY - minY)) return null;
    return pts;
  }
}

function fitQuad(all) {
  // Uzun konturu seyrelt: köşeler zaten kenar oturtma adımında kesinleşiyor.
  const step = Math.max(1, Math.floor(all.length / 2 / 240)), p = [];
  for (let i = 0; i < all.length; i += 2 * step) p.push(all[i], all[i + 1]);
  const n = p.length / 2, perim = all.length / 2;
  let far = 0, fd = -1;
  for (let i = 1; i < n; i++) {
    const d = (p[i * 2] - p[0]) ** 2 + (p[i * 2 + 1] - p[1]) ** 2;
    if (d > fd) { fd = d; far = i; }
  }
  // İlk nokta kenar ortasında olabilir; en uzak nokta kesin köşedir, oradan başla.
  const P = []; for (let i = 0; i <= n; i++) { const j = ((i + far) % n) * 2; P.push([p[j], p[j + 1]]); }
  const at = i => P[i];
  let opp = 0; fd = -1;
  const a0 = at(0);
  for (let i = 1; i < n; i++) {
    const a = at(i), d = (a[0] - a0[0]) ** 2 + (a[1] - a0[1]) ** 2;
    if (d > fd) { fd = d; opp = i; }
  }
  for (const e of [0.018, 0.03, 0.045]) {
    const keep = [0];
    dp(at, 0, opp, e * perim, keep); keep.push(opp); dp(at, opp, n, e * perim, keep);
    if (keep.length !== 4) continue;
    keep.sort((a, b) => a - b);
    const q = keep.map(at);
    let area = 0, sign = 0, ok = true, minSide = Infinity;
    for (let i = 0; i < 4; i++) {
      const [ax, ay] = q[i], [bx, by] = q[(i + 1) & 3], [cx, cy] = q[(i + 2) & 3];
      const cr = (bx - ax) * (cy - by) - (by - ay) * (cx - bx);
      if (!sign) sign = Math.sign(cr); else if (Math.sign(cr) !== sign) ok = false;
      area += ax * by - bx * ay;
      minSide = Math.min(minSide, Math.hypot(bx - ax, by - ay));
    }
    if (!ok || minSide < 9 || Math.abs(area) / 2 < 150) continue;
    return area > 0 ? q : [q[0], q[3], q[2], q[1]];
  }
  return null;
}

function dp(at, a, b, eps, keep) {
  if (b - a < 2) return;
  const [ax, ay] = at(a), [bx, by] = at(b);
  const L = Math.hypot(bx - ax, by - ay) || 1e-6;
  let m = -1, md = eps;
  for (let i = a + 1; i < b; i++) {
    const [x, y] = at(i), d = Math.abs((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / L;
    if (d > md) { md = d; m = i; }
  }
  if (m < 0) return;
  keep.push(m);
  if (keep.length > 8) return;
  dp(at, a, m, eps, keep); dp(at, m, b, eps, keep);
}

function sample(g, w, h, x, y) {
  if (x < 0 || y < 0 || x >= w - 1 || y >= h - 1) return -1;
  const X = x | 0, Y = y | 0, fx = x - X, fy = y - Y, i = Y * w + X;
  return (g[i] * (1 - fx) + g[i + 1] * fx) * (1 - fy) + (g[i + w] * (1 - fx) + g[i + w + 1] * fx) * fy;
}

// Her kenarı, koyudan açığa en keskin geçiş noktalarından geçen doğruya oturtur.
function refineQuad(g, w, h, q0) {
  let q = q0;
  for (let pass = 0; pass < 2; pass++) {
    const lines = [];
    for (let s = 0; s < 4; s++) {
      const [ax, ay] = q[s], [bx, by] = q[(s + 1) & 3];
      const L = Math.hypot(bx - ax, by - ay), tx = (bx - ax) / L, ty = (by - ay) / L;
      const nx = ty, ny = -tx; // saat yönündeki dörtgende dışarı bakan normal
      const r = pass ? 2 : Math.min(5, Math.max(2, L * 0.05));
      const count = Math.min(48, Math.max(8, L / 2 | 0)), P = [];
      for (let i = 0; i < count; i++) {
        const t = 0.08 + 0.84 * i / (count - 1), cx = ax + (bx - ax) * t, cy = ay + (by - ay) * t;
        const prof = [];
        for (let o = -r - 0.5; o <= r + 0.501; o += 0.5) prof.push(sample(g, w, h, cx + nx * o, cy + ny * o));
        if (prof.includes(-1)) continue;
        let bi = -1, bg = 4;
        for (let j = 1; j < prof.length - 1; j++) { const d = prof[j + 1] - prof[j - 1]; if (d > bg) { bg = d; bi = j; } }
        if (bi < 0) continue;
        const G = j => j < 1 || j > prof.length - 2 ? 0 : prof[j + 1] - prof[j - 1];
        const l = G(bi - 1), c = G(bi), rr = G(bi + 1), den = l - 2 * c + rr;
        const off = -r - 0.5 + 0.5 * (bi + (den < 0 ? 0.5 * (l - rr) / den : 0));
        P.push([cx + nx * off, cy + ny * off]);
      }
      if (P.length < count * 0.5) return null;
      let line = fitLine(P);
      for (let k = 0; k < 2; k++) {
        const res = P.map(p => Math.abs(line.nx * p[0] + line.ny * p[1] - line.c));
        const lim = Math.max(0.35, 2 * res.slice().sort((a, b) => a - b)[res.length >> 1]);
        const In = P.filter((_, i) => res[i] <= lim);
        if (In.length >= 5) line = fitLine(In);
      }
      lines.push(line);
    }
    const out = [];
    for (let i = 0; i < 4; i++) {
      const a = lines[(i + 3) & 3], b = lines[i], d = a.nx * b.ny - a.ny * b.nx;
      if (Math.abs(d) < 0.05) return null;
      out.push([(a.c * b.ny - b.c * a.ny) / d, (a.nx * b.c - b.nx * a.c) / d]);
      const lim = Math.max(8, 0.2 * Math.hypot(q[i][0] - q[(i + 1) & 3][0], q[i][1] - q[(i + 1) & 3][1]));
      if (Math.hypot(out[i][0] - q0[i][0], out[i][1] - q0[i][1]) > lim) return null;
    }
    q = out;
  }
  return q;
}

function fitLine(P) {
  let mx = 0, my = 0, a = 0, b = 0, c = 0;
  for (const p of P) { mx += p[0]; my += p[1]; }
  mx /= P.length; my /= P.length;
  for (const p of P) { const x = p[0] - mx, y = p[1] - my; a += x * x; b += x * y; c += y * y; }
  const th = 0.5 * Math.atan2(2 * b, a - c), nx = -Math.sin(th), ny = Math.cos(th);
  return { nx, ny, c: nx * mx + ny * my };
}

function matchPattern(g, w, h, q) {
  const H = squareToQuad(q);
  if (!H) return null;
  const at = (u, v) => {
    const z = H[6] * u + H[7] * v + 1;
    return sample(g, w, h, (H[0] * u + H[1] * v + H[2]) / z, (H[3] * u + H[4] * v + H[5]) / z);
  };
  // Siyah çerçevenin gerçekten koyu ve düzgün olduğunu kontrol et.
  let ring = 0, rn = 0;
  for (let i = 0; i < 8; i++) {
    const t = 0.12 + 0.76 * i / 7;
    for (const [u, v] of [[t, 0.125], [t, 0.875], [0.125, t], [0.875, t]]) { const s = at(u, v); if (s >= 0) { ring += s; rn++; } }
  }
  if (rn < 20) return null;
  ring /= rn;
  const patch = new Float32Array(N * N);
  let bright = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let s = 0;
    for (const dy of [0.25, 0.75]) for (const dx of [0.25, 0.75]) {
      const v = at(0.25 + 0.5 * (x + dx) / N, 0.25 + 0.5 * (y + dy) / N);
      if (v < 0) return null;
      s += v;
    }
    patch[y * N + x] = s / 4; bright = Math.max(bright, s / 4);
  }
  if (bright - ring < 14) return null;
  normalize(patch);
  let r = 0, score = -1;
  for (let i = 0; i < 4; i++) {
    let s = 0;
    for (let k = 0; k < patch.length; k++) s += patch[k] * TEMPLATES[i][k];
    if (s > score) { score = s; r = i; }
  }
  if (score < 0.55) return null;
  // TEMPLATES[r], desenin görüntüde r çeyrek tur döndüğü hâldir; köşeleri geri çevir.
  return { score, corners: [0, 1, 2, 3].map(i => q[(i + r) & 3]) };
}
