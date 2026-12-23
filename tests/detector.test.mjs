import test from 'node:test';
import assert from 'node:assert/strict';
import { Detector, PATTERN } from '../src/ar/detector.js';
import { solvePose, FOCAL } from '../src/ar/pose.js';

// Bilinen kamera pozundan işaretçinin görüntüsünü çizer. Kâğıt işaretçinin 1,25 katı, zemin desenli.
function render(w, h, pos, target, { black = 84, white = 200, noise = 6, spin = 0 } = {}) {
  const sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = a => { const l = Math.hypot(...a); return a.map(v => v / l); };
  const z = unit(sub(target, pos)), x = unit(cross(z, [0, 1, 0])), y = cross(z, x), f = FOCAL * Math.max(w, h), g = new Uint8Array(w * h);
  let seed = 9; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const color = (X, Z) => {
    const c = Math.cos(spin), s = Math.sin(spin), u = X * c - Z * s + 0.5, v = X * s + Z * c + 0.5;
    if (u < -0.125 || v < -0.125 || u > 1.125 || v > 1.125) return white / 200 * (120 + 50 * Math.sign(Math.sin(X * 3) * Math.sin(Z * 4 + X)));
    if (u < 0 || v < 0 || u > 1 || v > 1) return white;
    if (u < 0.25 || v < 0.25 || u >= 0.75 || v >= 0.75) return black;
    return black + (white - black) * PATTERN[((v - 0.25) * 32 | 0) * 16 + ((u - 0.25) * 32 | 0)] / 255;
  };
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    let q = 0;
    for (const [ox, oy] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
      const a = (i + ox - 0.5 - w / 2) / f, b = (j + oy - 0.5 - h / 2) / f, d = [0, 1, 2].map(k => x[k] * a + y[k] * b + z[k]), t = -pos[1] / d[1];
      q += d[1] < 0 ? color(pos[0] + d[0] * t, pos[2] + d[2] * t) : 150;
    }
    g[j * w + i] = Math.max(0, Math.min(255, q / 4 + (rnd() - 0.5) * 2 * noise));
  }
  return g;
}
const camera = p => [0, 1, 2].map(i => -(p.R[0][i] * p.t[0] + p.R[1][i] * p.t[1] + p.R[2][i] * p.t[2]));

for (const [name, w, h, pos, tgt, o, tol] of [
  ['yakın', 540, 960, [1, 3, 3], [0, 0, 0], {}, 0.02], ['1,7 m uzak', 540, 960, [2, 8, 9], [0, 0, 0], {}, 0.05], ['yatay ekran', 960, 540, [-3, 4, 2], [0, 0, 0], {}, 0.02],
  ['loş ve soluk', 540, 960, [1, 5, 5], [0, 0, 0], { black: 26, white: 58, noise: 3 }, 0.03], ['alçak açı', 540, 960, [0, 2.4, 7], [0, 0, 0], {}, 0.04], ['kâğıt ters', 540, 960, [1, 5, 5], [0, 0, 0], { spin: Math.PI }, 0.02],
]) test(`işaretçi bulunur, kamera konumu doğru: ${name}`, () => {
  const g = render(w, h, pos, tgt, o), d = new Detector(); let m = null;
  for (let i = 0; i < 3 && !m; i++) m = d.detect(g, w, h);
  assert.ok(m, 'bulunamadı');
  let c = camera(solvePose(m.corners, w, h));
  if (o.spin) c = [-c[0], c[1], -c[2]];
  const err = Math.hypot(...c.map((v, i) => v - pos[i])) / Math.hypot(...pos);
  assert.ok(err < tol, `konum hatası %${(err * 100).toFixed(1)}`);
});

test('işaretçi yoksa uydurmaz', () => {
  const d = new Detector(), g = render(540, 960, [0, 6, 6], [9, 0, 9]);
  for (let i = 0; i < 4; i++) assert.equal(d.detect(g, 540, 960), null);
});
