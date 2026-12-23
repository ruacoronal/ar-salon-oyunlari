// Dört köşeden kamera pozu. Dünya: işaretçi merkezi orijin, x sağa, y yukarı (kâğıttan dışarı), z kâğıdın altına.
// Birim: işaretçi kenarı = 1. Kamera uzayı OpenCV düzeni (x sağ, y aşağı, z ileri).
import { squareToQuad } from './detector.js';

// Telefon ana kameraları ~26-28 mm eşdeğeri; video kırpmasıyla odak ≈ uzun kenarın 0,78'i.
export const FOCAL = 0.78;

const PTS = [[-0.5, 0, -0.5], [0.5, 0, -0.5], [0.5, 0, 0.5], [-0.5, 0, 0.5]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
const mul = (A, B) => A.map(r => [0, 1, 2].map(j => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]));
const apply = (R, p) => R.map(r => dot(r, p));

function rot(v) {
  const th = Math.hypot(...v);
  if (th < 1e-9) return [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const [x, y, z] = v.map(a => a / th), c = Math.cos(th), s = Math.sin(th), C = 1 - c;
  return [[c + x * x * C, x * y * C - z * s, x * z * C + y * s], [y * x * C + z * s, c + y * y * C, y * z * C - x * s], [z * x * C - y * s, z * y * C + x * s, c + z * z * C]];
}

function residual(R, t, c, f, cx, cy) {
  const e = [];
  for (let i = 0; i < 4; i++) {
    const p = apply(R, PTS[i]), z = p[2] + t[2];
    if (z < 0.05) return null;
    e.push(f * (p[0] + t[0]) / z + cx - c[i][0], f * (p[1] + t[1]) / z + cy - c[i][1]);
  }
  return e;
}
const sq = e => e.reduce((a, v) => a + v * v, 0);

function solve6(A, b) {
  for (let i = 0; i < 6; i++) {
    let p = i;
    for (let r = i + 1; r < 6; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
    [A[i], A[p]] = [A[p], A[i]]; [b[i], b[p]] = [b[p], b[i]];
    if (Math.abs(A[i][i]) < 1e-12) return null;
    for (let r = i + 1; r < 6; r++) {
      const m = A[r][i] / A[i][i];
      for (let c = i; c < 6; c++) A[r][c] -= m * A[i][c];
      b[r] -= m * b[i];
    }
  }
  for (let i = 5; i >= 0; i--) { for (let c = i + 1; c < 6; c++) b[i] -= A[i][c] * b[c]; b[i] /= A[i][i]; }
  return b;
}

function refine(R, t, c, f, cx, cy) {
  let e = residual(R, t, c, f, cx, cy);
  if (!e) return null;
  let err = sq(e), lam = 1e-3;
  for (let it = 0; it < 14; it++) {
    const J = [];
    for (let k = 0; k < 6; k++) {
      const d = [0, 0, 0, 0, 0, 0], h = 1e-5; d[k] = h;
      const e2 = residual(mul(rot(d.slice(0, 3)), R), t.map((v, i) => v + d[3 + i]), c, f, cx, cy);
      if (!e2) return null;
      J.push(e2.map((v, i) => (v - e[i]) / h));
    }
    const A = J.map((a, i) => J.map((b, j) => a.reduce((s, v, k) => s + v * b[k], 0) * (i === j ? 1 + lam : 1)));
    const dx = solve6(A, J.map(a => -a.reduce((s, v, k) => s + v * e[k], 0)));
    if (!dx) break;
    const R2 = mul(rot(dx.slice(0, 3)), R), t2 = t.map((v, i) => v + dx[3 + i]);
    const e2 = residual(R2, t2, c, f, cx, cy), n = e2 ? sq(e2) : Infinity;
    if (n < err) { const gain = err - n; R = R2; t = t2; e = e2; err = n; lam *= 0.3; if (gain < 1e-9) break; } else lam *= 8;
  }
  return { R, t, err: Math.sqrt(err / 4) };
}

/** @param prev önceki poz; düzlemsel hedeflerin iki çözümü arasında tutarlı olanı seçmek için. */
export function solvePose(corners, w, h, prev, focal = FOCAL) {
  const f = focal * Math.max(w, h), cx = w / 2, cy = h / 2;
  const H = squareToQuad(corners);
  if (!H) return null;
  // H, (u,v)∈[0,1]² -> piksel; x=u-0,5 ve z=v-0,5.
  const K = (a, b, c) => [(a - cx * c) / f, (b - cy * c) / f, c];
  const a = K(H[0], H[3], H[6]), b = K(H[1], H[4], H[7]), o = K(H[2], H[5], H[8]);
  const s = 2 / (Math.hypot(...a) + Math.hypot(...b));
  const c0 = o.map((v, i) => (v + (a[i] + b[i]) / 2) * s);
  const x = unit(a), y0 = cross(unit(b), x), y = unit(y0), z = cross(x, y);
  const R0 = [0, 1, 2].map(i => [x[i], y[i], z[i]]);
  const p1 = refine(R0, c0, corners, f, cx, cy);
  if (!p1) return null;
  // İkinci aday: işaretçi normalini bakış doğrultusuna göre aynala.
  const v = unit(p1.t), n = [0, 1, 2].map(i => p1.R[i][1]), k = 2 * dot(n, v);
  const n2 = n.map((q, i) => k * v[i] - q), ax = cross(n, n2), sn = Math.hypot(...ax);
  let p2 = null;
  if (sn > 0.02) p2 = refine(mul(rot(unit(ax).map(q => q * Math.atan2(sn, dot(n, n2)))), p1.R), p1.t, corners, f, cx, cy);
  if (!p2) return p1;
  const [lo, hi] = p1.err <= p2.err ? [p1, p2] : [p2, p1];
  if (prev && hi.err < lo.err * 2 + 0.25) {
    const tr = p => [0, 1, 2].reduce((q, i) => q + [0, 1, 2].reduce((r, j) => r + p.R[i][j] * prev.R[i][j], 0), 0);
    return tr(hi) > tr(lo) + 0.05 ? hi : lo;
  }
  return lo;
}
