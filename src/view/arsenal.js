// Silah, bomba ve asker modelleri. Ölçü desimetre; namlu -z yönünde.
import * as T from '../../vendor/three.min.js';
import { part, fuse, box, cyl, ball, mesh, once, lit, toy } from './models.js';

const HP = Math.PI / 2, STEEL = '#3b4048', DARK = '#1d2026', MID = '#2b3038', WOOD = '#9a5a2b', WOOD2 = '#7d4620', SILVER = '#b9c0ca', GREEN = '#566b3f';
const tube = (r, l, z, y, c, x = 0, r2 = r) => part(cyl(r, r2, l, 14), c, [x, y, z], [HP, 0, 0]);
const b = (w, h, d, c, p, r, q = 0.06) => part(box(w, h, d, q), c, p, r);
const SKIN = '#c98d66';

const MAKE = {
  ak: () => [b(0.62, 0.95, 3.1, STEEL, [0, 0, 0]), b(0.5, 0.2, 2.6, MID, [0, 0.52, 0.1]), b(0.66, 0.66, 1.9, WOOD, [0, 0.02, -2.4]), b(0.46, 0.34, 1.7, WOOD2, [0, 0.46, -2.4]), tube(0.13, 3.4, -4.1, 0.05, DARK), tube(0.1, 1.6, -2.6, 0.52, DARK), b(0.12, 0.62, 0.14, DARK, [0, 0.4, -5.2]), tube(0.19, 0.5, -5.7, 0.05, DARK),
    b(0.48, 1.15, 0.85, '#5a2f16', [0, -0.95, -0.75], [0.18, 0, 0]), b(0.47, 1.0, 0.82, '#5a2f16', [0, -1.75, -1.08], [0.42, 0, 0]), b(0.46, 0.7, 0.78, '#4a2712', [0, -2.35, -1.5], [0.62, 0, 0]), b(0.44, 1.35, 0.6, WOOD2, [0, -0.95, 1.15], [-0.35, 0, 0]), b(0.46, 0.85, 2.7, WOOD, [0, -0.22, 2.75], [0.1, 0, 0]), b(0.5, 1.25, 0.25, WOOD2, [0, -0.38, 4.05]), b(0.3, 0.2, 0.5, DARK, [0, 0.68, -1.1]), b(0.3, 0.12, 0.7, SILVER, [0.34, 0.25, 0.2])],
  m4: () => [b(0.6, 0.95, 2.8, DARK, [0, 0, 0]), b(0.2, 0.22, 2.1, MID, [0, 0.98, 0.1]), b(0.2, 0.5, 0.3, MID, [0, 0.72, 1.0]), b(0.2, 0.5, 0.3, MID, [0, 0.72, -0.8]), tube(0.42, 2.3, -2.5, 0.08, MID), tube(0.12, 2, -4.4, 0.08, STEEL), tube(0.25, 1.6, -5.6, 0.08, DARK), b(0.12, 0.75, 0.2, DARK, [0, 0.5, -3.8]), b(0.42, 1.5, 0.75, STEEL, [0, -1.15, -0.75], [0.12, 0, 0]), b(0.42, 1.2, 0.55, DARK, [0, -0.9, 0.95], [-0.3, 0, 0]), tube(0.2, 1.6, 2.1, 0.12, STEEL), b(0.42, 1.2, 1.5, DARK, [0, -0.1, 3.1]), b(0.36, 0.14, 0.6, SILVER, [0.3, 0.15, 0.2])],
  awp: () => [b(0.72, 1.0, 5.2, GREEN, [0, -0.1, -0.2]), b(0.6, 0.55, 2.4, GREEN, [0, -0.15, -3.2]), tube(0.17, 5.4, -5.6, 0.2, DARK), tube(0.29, 0.8, -8.3, 0.2, DARK), b(0.56, 1.3, 2.4, GREEN, [0, -0.3, 3.4]), b(0.56, 0.4, 1.2, GREEN, [0, 0.15, 2.0]), b(0.6, 1.5, 0.3, DARK, [0, -0.32, 4.7]), b(0.5, 1.25, 0.6, GREEN, [0, -0.9, 1.5], [-0.25, 0, 0]), b(0.5, 0.7, 1.2, DARK, [0, -0.85, -0.7]), tube(0.33, 2.9, -0.2, 1.05, DARK), tube(0.5, 0.9, -2.0, 1.05, DARK, 0, 0.36), tube(0.45, 0.8, 1.6, 1.05, DARK, 0, 0.36), part(cyl(0.4, 0.4, 0.05, 18), '#3f6fd8', [0, 1.05, -2.46], [HP, 0, 0]), b(0.3, 0.5, 0.4, DARK, [0, 0.65, -0.8]), b(0.3, 0.5, 0.4, DARK, [0, 0.65, 0.6]), tube(0.09, 0.8, 1.2, 0.35, SILVER, 0.55), part(ball(0.17, 10), SILVER, [0.75, 0.2, 1.5])],
  mp5: () => [b(0.58, 0.85, 3.2, DARK, [0, 0, 0]), b(0.6, 0.66, 1.6, MID, [0, -0.15, -2.1]), tube(0.16, 1.4, -3.1, 0.2, STEEL), part(new T.TorusGeometry(0.24, 0.06, 8, 16), STEEL, [0, 0.55, -2.8]), b(0.38, 1.1, 0.62, STEEL, [0, -0.95, -0.9], [0.12, 0, 0]), b(0.38, 1.0, 0.6, STEEL, [0, -1.75, -1.15], [0.35, 0, 0]), b(0.44, 1.15, 0.6, DARK, [0, -0.85, 0.85], [-0.28, 0, 0]), b(0.16, 0.2, 2.2, STEEL, [0.2, 0.1, 2.4]), b(0.16, 0.2, 2.2, STEEL, [-0.2, 0.1, 2.4]), b(0.5, 1.25, 0.28, DARK, [0, -0.2, 3.5]), b(0.2, 0.26, 0.3, STEEL, [0, 0.52, 0.9])],
  pompali: () => [b(0.62, 0.95, 2.4, DARK, [0, 0, 0.4]), tube(0.2, 5.2, -3.2, 0.28, STEEL), tube(0.19, 4.2, -2.7, -0.14, DARK), part(cyl(0.38, 0.38, 1.7, 14), WOOD, [0, -0.14, -2.7], [HP, 0, 0]), ...[-0.5, -0.17, 0.17, 0.5].map(k => part(cyl(0.41, 0.41, 0.12, 14), WOOD2, [0, -0.14, -2.7 + k], [HP, 0, 0])), b(0.5, 0.95, 2.8, WOOD, [0, -0.42, 3.0], [0.16, 0, 0]), b(0.52, 1.25, 0.26, DARK, [0, -0.72, 4.35], [0.1, 0, 0]), part(ball(0.09, 8), '#ffc933', [0, 0.55, -5.7])],
  deagle: () => [b(0.5, 0.62, 2.7, SILVER, [0, 0.3, -0.7]), b(0.42, 0.26, 2.5, '#8d95a0', [0, -0.02, -0.7]), b(0.46, 1.5, 0.8, DARK, [0, -0.75, 0.4], [-0.2, 0, 0]), tube(0.15, 0.3, -2.1, 0.3, DARK), b(0.14, 0.16, 0.3, DARK, [0, 0.68, -1.85]), b(0.3, 0.16, 0.2, DARK, [0, 0.68, 0.5]), part(new T.TorusGeometry(0.27, 0.05, 6, 14), DARK, [0, -0.32, -0.3], [0, HP, 0])],
  p9: () => [b(0.42, 0.5, 2.2, DARK, [0, 0.25, -0.5]), b(0.36, 0.24, 2.0, MID, [0, -0.02, -0.5]), b(0.4, 1.3, 0.68, MID, [0, -0.65, 0.3], [-0.18, 0, 0]), tube(0.1, 0.24, -1.66, 0.25, SILVER), b(0.1, 0.13, 0.22, '#e8e8e8', [0, 0.55, -1.45]), part(new T.TorusGeometry(0.23, 0.05, 6, 14), DARK, [0, -0.28, -0.22], [0, HP, 0])],
  bicak: () => [b(0.1, 0.5, 2.0, SILVER, [0, 0.05, -1.3], [0, 0, 0], 0.04), part(new T.ConeGeometry(0.25, 0.8, 4), SILVER, [0, 0.05, -2.6], [-HP, 0.78, 0], [0.3, 1, 1]), b(0.2, 0.8, 0.16, DARK, [0, 0, -0.25]), b(0.34, 0.42, 1.3, DARK, [0, -0.02, 0.45]), ...[0.1, 0.4, 0.7].map(z => b(0.38, 0.46, 0.1, MID, [0, -0.02, z]))],
  he: () => [part(ball(0.5, 18), '#4d5d36', [0, 0, 0], [0, 0, 0], [1, 1.15, 1]), part(cyl(0.2, 0.24, 0.3, 12), STEEL, [0, 0.65, 0]), b(0.14, 0.9, 0.28, SILVER, [0.27, 0.4, 0], [0, 0, 0.3]), part(new T.TorusGeometry(0.2, 0.035, 6, 14), SILVER, [-0.3, 0.75, 0])],
  flas: () => [part(cyl(0.36, 0.36, 1.1, 16), '#8b95a3', [0, 0, 0]), part(cyl(0.38, 0.38, 0.16, 16), '#3a62b8', [0, 0.2, 0]), part(cyl(0.18, 0.22, 0.3, 12), STEEL, [0, 0.68, 0]), b(0.12, 0.9, 0.26, SILVER, [0.25, 0.42, 0], [0, 0, 0.25])],
  c4: () => [b(2.6, 0.7, 1.7, '#c8a15a', [0, 0.35, 0]), ...[-0.75, 0, 0.75].map(x => b(0.7, 0.78, 1.74, '#b58d48', [x, 0.36, 0])), b(1.2, 0.3, 1.0, DARK, [0.2, 0.8, 0]), b(0.8, 0.06, 0.32, '#7fd0a0', [0.2, 0.97, -0.25]), ...[0, 1, 2, 3, 4, 5].map(i => b(0.14, 0.08, 0.14, '#d7dbe2', [-0.05 + (i % 3) * 0.25, 0.97, 0.1 + (i > 2) * 0.22])), tube(0.05, 1.6, 0, 0.75, '#d43a2a', -0.7), tube(0.05, 1.6, 0.05, 0.8, '#2a62d4', -0.55)],
};
export const gunGeo = id => once('gun:' + id, () => fuse(MAKE[id]()));
export const muzzle = { ak: [0, 0.05, -6.1], m4: [0, 0.08, -6.5], awp: [0, 0.2, -8.8], mp5: [0, 0.2, -3.9], pompali: [0, 0.28, -5.9], deagle: [0, 0.3, -2.4], p9: [0, 0.25, -1.9] };
export const gunMesh = (id, shadow = true) => mesh(gunGeo(id), toy, shadow);

const TEAM = [
  { main: '#3f5f92', dark: '#26395c', vest: '#1f2839', head: '#2c4068', skin: '#1c2331', trim: '#d8e2f2' },
  { main: '#a98452', dark: '#6e5534', vest: '#5a4a2c', head: '#d6b98a', skin: SKIN, trim: '#8c2f22' },
];
/** Asker: gövde + ayrı oynayan bacaklar. Yüzü -z yönünde, boyu ~17,5 dm. */
export function soldier(team, tint) {
  const c = TEAM[team], g = new T.Group(), up = g.up = new T.Group(); up.position.y = 8.6; g.add(up);
  up.add(mesh(once('sol' + team, () => fuse([
    b(3.6, 4.9, 2.1, c.main, [0, 2.9, 0], [0, 0, 0], 0.7), b(3.9, 3.7, 2.7, c.vest, [0, 3.0, 0], [0, 0, 0], 0.5), ...[-1.1, 0, 1.1].map(x => b(0.9, 1.1, 0.6, c.dark, [x, 2.0, -1.5], [0, 0, 0], 0.15)), b(2.6, 2.8, 1.2, c.dark, [0, 3.2, 1.7], [0, 0, 0], 0.4), b(3.4, 0.7, 2.3, c.dark, [0, 0.3, 0], [0, 0, 0], 0.2),
    part(cyl(0.75, 0.85, 0.9, 12), c.skin, [0, 5.6, 0]), part(ball(1.28, 20), c.skin, [0, 7.0, 0]),
    ...(team === 0 ? [part(new T.SphereGeometry(1.5, 22, 12, 0, 6.29, 0, 1.75), c.head, [0, 7.15, 0.05]), b(2.0, 0.75, 0.5, '#0f141d', [0, 7.0, -1.12], [0, 0, 0], 0.2), b(1.5, 0.2, 0.2, '#6fb2ff', [0, 7.08, -1.36], [0, 0, 0], 0.08)] : [part(new T.SphereGeometry(1.42, 22, 12, 0, 6.29, 0, 1.5), c.head, [0, 7.15, 0.05]), part(new T.TorusGeometry(1.3, 0.26, 8, 24), c.trim, [0, 7.35, 0], [HP, 0, 0]), b(1.7, 0.35, 0.3, '#20160d', [0, 7.05, -1.2], [0, 0, 0], 0.1), part(new T.SphereGeometry(1.36, 18, 8, 0, 6.29, 1.85, 0.8), '#7a3527', [0, 7.0, 0])]),
    // Kollar silahı tutar
    part(new T.CapsuleGeometry(0.62, 1.7, 6, 12), c.main, [2.1, 3.7, -0.4], [0.75, 0, -0.18]), part(new T.CapsuleGeometry(0.52, 1.6, 6, 12), c.main, [1.75, 3.0, -2.0], [1.5, 0, 0.35]), part(ball(0.62, 10), DARK, [1.25, 3.05, -3.0]),
    part(new T.CapsuleGeometry(0.62, 1.9, 6, 12), c.main, [-1.9, 3.7, -1.0], [1.05, 0, 0.35]), part(new T.CapsuleGeometry(0.52, 2.0, 6, 12), c.main, [-0.9, 3.2, -3.0], [1.45, 0, -0.62]), part(ball(0.62, 10), DARK, [0.3, 3.2, -4.4]),
  ]))));
  if (tint) { const m = new T.Mesh(once('band', () => new T.TorusGeometry(0.66, 0.24, 8, 18)), new T.MeshBasicMaterial({ color: tint })); m.position.set(2.2, 4.1, -0.1); m.rotation.set(0.9, 0.4, 0); up.add(m); }
  const leg = once('leg' + team, () => fuse([part(new T.CapsuleGeometry(0.88, 2.6, 6, 14), c.main, [0, -1.9, 0]), part(new T.CapsuleGeometry(0.72, 2.6, 6, 14), c.dark, [0, -5.2, 0.1]), b(1.3, 0.9, 0.7, DARK, [0, -4.0, -0.65], [0, 0, 0], 0.25), b(1.4, 1.0, 2.4, DARK, [0, -8.1, -0.35], [0, 0, 0], 0.3)]));
  g.legs = [1, -1].map(k => { const p = new T.Group(); p.position.set(k * 0.95, 8.6, 0); p.add(mesh(leg)); g.add(p); return p; });
  g.hold = new T.Group(); g.hold.position.set(0.85, 3.5, -3.2); up.add(g.hold);
  g.setGun = id => { if (g.gunId === id) return; g.gunId = id; g.hold.clear(); if (id) g.hold.add(gunMesh(id)); };
  return g;
}

/** Birinci şahıs görünümü: silah ve eldivenli eller. */
export function viewmodel() {
  const g = new T.Group(), hands = {}; g.gun = new T.Group(); g.add(g.gun);
  const glove = (x, y, z, rx, rz, flipX) => [part(ball(0.5, 14), '#2b2f38', [x, y, z], [0, 0, 0], [1, 0.9, 1.25]), b(0.22, 0.24, 0.75, '#23262e', [x + 0.28 * flipX, y + 0.28, z - 0.35], [0.2, 0, 0], 0.1), part(cyl(0.34, 0.36, 0.5, 14), '#23262e', [x - 0.1 * flipX, y - 0.28, z + 0.62], [HP - rx, 0, rz]), part(cyl(0.36, 0.44, 2.2, 14), '#66794f', [x - 0.42 * flipX, y - 1.05, z + 1.75], [HP - rx - 0.25, 0, rz])];
  const pose = { rifle: [[0, -1.0, 1.15], [0, -0.55, -2.5]], pistol: [[0, -0.75, 0.4], [-0.42, -0.85, 0.35]], knife: [[0, -0.05, 0.5]], nade: [[0, -0.35, 0.2]] };
  g.set = id => {
    if (g.kind === id) return; g.kind = id; g.gun.clear(); g.gun.add(gunMesh(id, false));
    const k = id === 'bicak' ? 'knife' : id === 'he' || id === 'flas' ? 'nade' : id === 'p9' || id === 'deagle' ? 'pistol' : 'rifle';
    hands[k] ||= mesh(fuse(pose[k].flatMap(([x, y, z], i) => glove(x, y, z, 0.35, i ? -0.5 : 0.28, i ? 1 : -1))), toy, false); g.gun.add(hands[k]);
    g.flash = new T.Group(); const m = muzzle[id]; if (m) g.flash.position.set(...m); g.gun.add(g.flash);
    const fm = once('mf', () => new T.MeshBasicMaterial({ color: '#ffd978', transparent: true, opacity: 0.95, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending })); for (let i = 0; i < 3; i++) { const p = new T.Mesh(once('mfg', () => new T.ConeGeometry(0.55, 2.6, 5, 1, true).rotateX(-HP).translate(0, 0, -1.2)), fm); p.rotation.z = i * 2.1; p.rotation.y = (i - 1) * 0.35; g.flash.add(p); } g.flash.visible = false;
  };
  return g;
}
