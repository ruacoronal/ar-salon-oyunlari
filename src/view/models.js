// Oyuncak görünümlü modeller. Parçalar köşe rengiyle tek ağda birleşir, böylece telefon az çizim çağrısı yapar.
import * as T from '../../vendor/three.min.js';

export const lit = (o = {}) => new T.MeshStandardMaterial({ roughness: 0.62, metalness: 0.02, ...o });
export const toy = lit({ vertexColors: true });
const cache = new Map();
export const once = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); };

/** Parçayı boya ve yerleştir: part(geo, renk, [x,y,z], [rx,ry,rz], [sx,sy,sz]) */
export function part(geo, color, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) {
  let g = geo.index ? geo.toNonIndexed() : geo.clone();
  g.deleteAttribute('uv');
  g.applyMatrix4(new T.Matrix4().compose(new T.Vector3(...p), new T.Quaternion().setFromEuler(new T.Euler(...r)), new T.Vector3(...s)));
  const c = new T.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  g.setAttribute('color', new T.BufferAttribute(a, 3));
  return g;
}
export const fuse = parts => T.mergeGeometries(parts);
export const box = (w, h, d, r = 0.05) => new T.RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
export const cyl = (a, b, h, n = 18) => new T.CylinderGeometry(a, b, h, n);
export const ball = (r, n = 16) => new T.SphereGeometry(r, n, Math.round(n * 0.75));
const shade = (c, k) => { const o = new T.Color(c); return k < 1 ? o.multiplyScalar(k) : o.lerp(new T.Color('#fff'), k - 1); };

export function mesh(geo, mat = toy, shadow = true) { const m = new T.Mesh(geo, mat); m.castShadow = shadow; m.receiveShadow = true; return m; }

const INK = '#1a2238', TIRE = '#22252e', STEEL = '#c9d2de', CREAM = '#fff3dc';
const HP = Math.PI / 2;

function driver(color) {
  return [
    part(new T.CapsuleGeometry(0.115, 0.12, 6, 14), CREAM, [0, 0.36, -0.12]),
    part(box(0.2, 0.07, 0.07), CREAM, [0, 0.4, 0.02], [0.3, 0, 0]),
    part(ball(0.165, 20), color, [0, 0.6, -0.12]),
    part(new T.SphereGeometry(0.17, 18, 8, -HP - 0.95 + Math.PI, 1.9, 1.15, 0.62), INK, [0, 0.6, -0.12]),
    part(box(0.05, 0.06, 0.34, 0.02), CREAM, [0, 0.755, -0.13]),
  ];
}

export function kart(color) {
  const g = new T.Group(), dark = shade(color, 0.62), lite = shade(color, 1.35);
  g.add(mesh(fuse([
    part(box(0.5, 0.1, 1.06, 0.05), INK, [0, 0.14, 0]),
    part(box(0.4, 0.17, 0.5, 0.08), color, [0, 0.23, 0.3], [0.16, 0, 0]),
    part(box(0.13, 0.03, 0.44, 0.015), CREAM, [0, 0.325, 0.3], [0.16, 0, 0]),
    part(box(0.62, 0.07, 0.2, 0.035), lite, [0, 0.13, 0.55]),
    part(box(0.17, 0.17, 0.46, 0.07), color, [0.28, 0.22, -0.08]), part(box(0.17, 0.17, 0.46, 0.07), color, [-0.28, 0.22, -0.08]),
    part(box(0.36, 0.3, 0.1, 0.05), dark, [0, 0.35, -0.3], [-0.18, 0, 0]),
    part(box(0.4, 0.2, 0.2, 0.06), INK, [0, 0.25, -0.43]),
    part(cyl(0.05, 0.06, 0.2, 12), STEEL, [0.12, 0.3, -0.56], [HP - 0.25, 0, 0]), part(cyl(0.05, 0.06, 0.2, 12), STEEL, [-0.12, 0.3, -0.56], [HP - 0.25, 0, 0]),
    part(box(0.05, 0.2, 0.05, 0.02), INK, [0.2, 0.42, -0.5]), part(box(0.05, 0.2, 0.05, 0.02), INK, [-0.2, 0.42, -0.5]),
    part(box(0.64, 0.05, 0.2, 0.025), lite, [0, 0.53, -0.52], [-0.15, 0, 0]),
    part(new T.TorusGeometry(0.085, 0.02, 8, 18), INK, [0, 0.4, 0.09], [-0.9, 0, 0]),
    ...driver(color),
  ])));
  const wheel = once('wheel', () => fuse([part(cyl(0.155, 0.155, 0.15, 20), TIRE, [0, 0, 0], [0, 0, HP]), part(cyl(0.08, 0.08, 0.16, 12), '#ffc933', [0, 0, 0], [0, 0, HP]), part(box(0.165, 0.03, 0.14, 0.01), INK), part(box(0.165, 0.14, 0.03, 0.01), INK)]));
  g.wheels = [[0.31, 0.38], [-0.31, 0.38], [0.33, -0.34], [-0.33, -0.34]].map(([x, z], i) => { const p = new T.Group(), w = mesh(wheel); p.position.set(x, 0.155, z); p.add(w); g.add(p); return { p, w, front: i < 2 }; });
  return g;
}

export function tank(color) {
  const g = new T.Group(), dark = shade(color, 0.6), lite = shade(color, 1.3), wheels = [];
  for (const x of [0.33, -0.33]) for (const z of [-0.36, -0.12, 0.12, 0.36]) wheels.push(part(cyl(0.085, 0.085, 0.22, 14), STEEL, [x, 0.13, z], [0, 0, HP]));
  g.add(mesh(fuse([
    ...[0.33, -0.33].map(x => part(box(0.2, 0.25, 1.06, 0.12), TIRE, [x, 0.14, 0])), ...wheels,
    part(box(0.5, 0.2, 0.92, 0.08), color, [0, 0.27, 0]), part(box(0.78, 0.05, 0.98, 0.025), dark, [0, 0.31, 0]),
    part(box(0.2, 0.05, 0.06, 0.02), CREAM, [0.18, 0.33, 0.44]), part(box(0.2, 0.05, 0.06, 0.02), CREAM, [-0.18, 0.33, 0.44]),
    part(cyl(0.24, 0.29, 0.2, 20), lite, [0, 0.44, -0.06]), part(cyl(0.24, 0.24, 0.02, 20), dark, [0, 0.545, -0.06]),
    part(cyl(0.1, 0.1, 0.05, 14), INK, [0, 0.57, -0.12]),
  ])));
  g.gun = mesh(fuse([part(cyl(0.065, 0.075, 0.5, 14), INK, [0, 0, 0.25], [HP, 0, 0]), part(cyl(0.1, 0.1, 0.13, 14), lite, [0, 0, 0.5], [HP, 0, 0])]));
  g.gun.position.set(0, 0.45, 0.12); g.add(g.gun);
  return g;
}

export function snakeHead(color) {
  return mesh(fuse([
    part(ball(0.36, 22), color, [0, 0.34, 0], [0, 0, 0], [1, 0.86, 1.15]),
    ...[0.17, -0.17].flatMap(x => [part(ball(0.12, 14), '#ffffff', [x, 0.52, 0.2]), part(ball(0.062, 10), INK, [x * 1.08, 0.55, 0.295])]),
    part(box(0.05, 0.02, 0.26, 0.01), '#f0442e', [0, 0.25, 0.5]),
    part(cyl(0.02, 0.05, 0.16, 8), CREAM, [0.12, 0.7, -0.08], [-0.4, 0, -0.2]), part(cyl(0.02, 0.05, 0.16, 8), CREAM, [-0.12, 0.7, -0.08], [-0.4, 0, 0.2]),
  ]));
}
export const snakeRing = color => fuse([part(ball(0.29, 14), color, [0, 0.27, 0], [0, 0, 0], [1, 0.88, 1])]);

export function drone(color) {
  const g = new T.Group();
  g.add(mesh(fuse([
    part(ball(0.72, 22), CREAM, [0, 0, 0], [0, 0, 0], [1, 0.72, 1]),
    part(new T.TorusGeometry(0.72, 0.11, 10, 30), color, [0, 0, 0], [HP, 0, 0]),
    part(ball(0.4, 18), INK, [0, -0.02, -0.46], [0, 0, 0], [1, 0.8, 0.7]),
    part(cyl(0.06, 0.06, 0.3, 8), INK, [0, 0.6, 0]), part(ball(0.1, 10), color, [0, 0.8, 0]),
    ...[[1, 1], [-1, 1], [1, -1], [-1, -1]].flatMap(([x, z]) => [part(box(0.12, 0.08, 0.7, 0.03), INK, [x * 0.8, 0.12, z * 0.8], [0, Math.atan2(x, z), 0]), part(cyl(0.09, 0.09, 0.22, 10), color, [x * 1.05, 0.2, z * 1.05])]),
  ])));
  g.eye = mesh(ball(0.17, 14), new T.MeshBasicMaterial({ color: '#ff4a30' }), false); g.eye.position.set(0, 0, -0.68); g.add(g.eye);
  const blade = once('blade', () => new T.CircleGeometry(0.52, 20).rotateX(-HP)), bm = once('bladeM', () => new T.MeshBasicMaterial({ color: '#dfe8f3', transparent: true, opacity: 0.45, side: T.DoubleSide, depthWrite: false }));
  for (const [x, z] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { const b = new T.Mesh(blade, bm); b.position.set(x * 1.05, 0.33, z * 1.05); g.add(b); }
  return g;
}

/** Rakip insan: telefonunun durduğu yerde kask, gövde ve blaster. */
export function trooper(color) {
  const g = new T.Group(), dark = shade(color, 0.6);
  g.add(mesh(fuse([
    part(ball(1.15, 24), color, [0, 0, 0.5]), part(new T.SphereGeometry(1.2, 22, 10, HP - 1 + Math.PI, 2, 1.1, 0.72), INK, [0, 0, 0.5]),
    part(box(0.3, 0.4, 2, 0.14), CREAM, [0, 1.05, 0.6]),
    part(new T.CapsuleGeometry(1.2, 2.6, 8, 20), dark, [0, -3.6, 0.6]), part(box(1.9, 1.7, 0.7, 0.3), color, [0, -3, -0.35]),
    part(new T.TorusGeometry(1.22, 0.16, 8, 26), CREAM, [0, -4.7, 0.6], [HP, 0, 0]),
    part(new T.CapsuleGeometry(0.42, 1.7, 6, 12), color, [1.25, -2.6, -0.5], [1.15, 0, -0.25]), part(new T.CapsuleGeometry(0.42, 1.7, 6, 12), color, [-1.25, -2.6, -0.5], [1.15, 0, 0.25]),
    part(box(0.6, 0.7, 2.6, 0.2), INK, [0.5, -2, -1.9]), part(cyl(0.2, 0.2, 1, 12), '#ffc933', [0.5, -1.9, -3.4], [HP, 0, 0]),
  ])));
  return g;
}

export function blaster() {
  const g = new T.Group();
  g.add(mesh(fuse([
    part(box(0.2, 0.24, 0.78, 0.07), '#f4f1e8', [0, 0, 0]), part(box(0.21, 0.09, 0.5, 0.03), '#f0442e', [0, 0.03, -0.06]),
    part(box(0.15, 0.36, 0.18, 0.06), INK, [0, -0.24, 0.2], [0.28, 0, 0]), part(cyl(0.07, 0.085, 0.42, 16), INK, [0, 0.03, -0.55], [HP, 0, 0]),
    part(cyl(0.105, 0.105, 0.1, 16), '#ffc933', [0, 0.03, -0.72], [HP, 0, 0]), part(box(0.07, 0.09, 0.36, 0.03), INK, [0, 0.17, 0]),
    part(box(0.04, 0.07, 0.04, 0.01), '#ffc933', [0, 0.24, -0.14]), part(cyl(0.09, 0.09, 0.2, 14), '#2fb4f0', [0, -0.13, -0.18], [0, 0, 0]),
  ]), toy, false));
  return g;
}

function starShape(R, r, n = 5) { const s = new T.Shape(); for (let i = 0; i < n * 2; i++) { const a = i / n * Math.PI + HP, q = i % 2 ? r : R; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q); } s.closePath(); return s; }
export const star = (color, k = 1) => fuse([part(new T.ExtrudeGeometry(starShape(0.34 * k, 0.17 * k), { depth: 0.1, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 2 }), color, [0, 0, -0.05])]);
export const coin = () => fuse([part(cyl(0.24, 0.24, 0.07, 24), '#ffb81c', [0, 0, 0], [HP, 0, 0]), part(cyl(0.17, 0.17, 0.085, 20), '#ffd95e', [0, 0, 0], [HP, 0, 0])]);
export const bomb = () => fuse([part(ball(0.33, 18), INK), part(cyl(0.09, 0.11, 0.12, 12), STEEL, [0, 0.32, 0]), part(cyl(0.025, 0.025, 0.18, 6), '#d8a25c', [0.05, 0.44, 0], [0, 0, -0.5]), part(ball(0.07, 8), '#ff7a1a', [0.1, 0.53, 0])]);
export const banana = () => fuse([-1, 0, 1].map(k => part(new T.TorusGeometry(0.26, 0.075, 8, 12, 1.5), '#ffd93b', [0, 0.0, 0], [0, k * 2.1, 0.2])).concat(part(cyl(0.035, 0.05, 0.14, 8), '#8a6a22', [0, 0.32, 0])));
export const rocket = () => fuse([part(cyl(0.12, 0.14, 0.5, 14), '#f4f1e8', [0, 0, 0], [HP, 0, 0]), part(new T.ConeGeometry(0.12, 0.24, 14), '#f0442e', [0, 0, 0.37], [HP, 0, 0]), ...[0, 1, 2].map(i => part(box(0.03, 0.22, 0.18, 0.01), '#f0442e', [Math.sin(i * 2.09) * 0.15, Math.cos(i * 2.09) * 0.15, -0.2], [0, 0, -i * 2.09]))]);
export const heart = () => { const s = new T.Shape(); s.moveTo(0, -0.3); s.bezierCurveTo(-0.5, 0.05, -0.3, 0.4, 0, 0.16); s.bezierCurveTo(0.3, 0.4, 0.5, 0.05, 0, -0.3); return fuse([part(new T.ExtrudeGeometry(s, { depth: 0.12, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 2 }), '#f0442e', [0, 0, -0.06])]); };
export const triple = () => fuse([-1, 0, 1].map(k => part(ball(0.14, 12), '#ffb81c', [k * 0.2, Math.abs(k) * -0.08, 0])).concat(part(box(0.7, 0.08, 0.2, 0.03), INK, [0, -0.24, 0])));
export const food = () => fuse([part(ball(0.2, 14), '#f0442e'), part(cyl(0.02, 0.02, 0.12, 6), '#7a5a2a', [0, 0.23, 0]), part(ball(0.07, 8), '#43b85c', [0.08, 0.25, 0], [0, 0, 0], [1.4, 0.5, 0.8])]);

export function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t;
}
export const itemBox = () => once('itemBox', () => {
  const map = canvasTexture(128, 128, (c, w) => {
    const g = c.createLinearGradient(0, 0, w, w); g.addColorStop(0, '#ff5a43'); g.addColorStop(0.35, '#ffb81c'); g.addColorStop(0.65, '#35c26b'); g.addColorStop(1, '#2a9df4');
    c.fillStyle = g; c.fillRect(0, 0, w, w); c.strokeStyle = '#fff'; c.lineWidth = 10; c.strokeRect(5, 5, w - 10, w - 10);
    c.fillStyle = '#fff'; c.font = '700 92px Fredoka, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('?', w / 2, w / 2 + 6);
  });
  return { geo: new T.RoundedBoxGeometry(0.56, 0.56, 0.56, 3, 0.07), mat: lit({ map, transparent: true, opacity: 0.93, roughness: 0.3 }) };
});

export function tag(text, color) {
  const W = 256, H = 64, map = canvasTexture(W, H, c => {
    c.font = '600 34px Fredoka, sans-serif'; const w = Math.min(W - 6, c.measureText(text).width + 34);
    c.fillStyle = 'rgba(20,28,51,.86)'; c.beginPath(); c.roundRect((W - w) / 2, 8, w, 48, 24); c.fill(); c.strokeStyle = color; c.lineWidth = 4; c.stroke();
    c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, W / 2, 34, W - 40);
  });
  const s = new T.Sprite(new T.SpriteMaterial({ map, depthTest: false, transparent: true })); s.scale.set(1.7, 0.425, 1); s.renderOrder = 9; return s;
}

// ---- doğa ----
export const tree = () => fuse([part(cyl(0.08, 0.11, 0.4, 8), '#8d5f3a', [0, 0.2, 0]), part(ball(0.42, 12), '#3fae54', [0, 0.74, 0]), part(ball(0.3, 12), '#56c667', [0.2, 0.98, 0.08]), part(ball(0.26, 12), '#349a49', [-0.24, 0.92, -0.06])]);
export const palm = () => fuse([part(cyl(0.06, 0.1, 1, 8), '#b98a56', [0.05, 0.5, 0], [0, 0, -0.1]), ...[0, 1, 2, 3, 4, 5].map(i => part(ball(0.3, 10), i % 2 ? '#3aa857' : '#54c46c', [0.1 + Math.sin(i * 1.05) * 0.3, 1, Math.cos(i * 1.05) * 0.3], [0.45 * Math.cos(i * 1.05), i * 1.05, 0], [0.42, 0.13, 1.25])), part(ball(0.07, 8), '#7a4b26', [0.14, 0.92, 0.07])]);
export const pine = () => fuse([part(cyl(0.07, 0.09, 0.3, 8), '#7a5234', [0, 0.15, 0]), ...[[0.42, 0.5, 0.45], [0.33, 0.45, 0.75], [0.22, 0.42, 1.04]].flatMap(([r, h, y]) => [part(new T.ConeGeometry(r, h, 10), '#2c8a5b', [0, y, 0]), part(new T.ConeGeometry(r * 0.62, h * 0.6, 10), '#f7fbff', [0, y + h * 0.215, 0])])]);
export const cactus = () => fuse([part(new T.CapsuleGeometry(0.13, 0.62, 6, 12), '#4aa564', [0, 0.42, 0]), part(new T.CapsuleGeometry(0.075, 0.2, 6, 10), '#4aa564', [0.24, 0.56, 0]), part(cyl(0.065, 0.065, 0.2, 8), '#4aa564', [0.14, 0.45, 0], [0, 0, HP]), part(new T.CapsuleGeometry(0.075, 0.14, 6, 10), '#4aa564', [-0.23, 0.42, 0]), part(cyl(0.065, 0.065, 0.2, 8), '#4aa564', [-0.13, 0.34, 0], [0, 0, HP]), part(ball(0.06, 8), '#ff6f91', [0, 0.88, 0])]);
export const rock = (color = '#a9b2bf') => fuse([part(new T.DodecahedronGeometry(0.5), color, [0, 0.3, 0], [0.4, 0.3, 0], [1, 0.8, 1]), part(new T.DodecahedronGeometry(0.26), shade(color, 0.85), [0.42, 0.16, 0.2], [0.8, 0, 0.4])]);
export const tires = () => fuse([0, 1].map(i => part(new T.TorusGeometry(0.13, 0.07, 6, 11), i ? '#f5f1e6' : '#f0442e', [0, 0.07 + i * 0.13, 0], [HP, 0, 0])));
export const flower = c => fuse([part(cyl(0.02, 0.02, 0.18, 5), '#3f9f50', [0, 0.09, 0]), part(ball(0.08, 8), c, [0, 0.2, 0], [0, 0, 0], [1, 0.6, 1])]);
