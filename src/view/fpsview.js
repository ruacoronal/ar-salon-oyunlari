// Nişancının dünyası: harita, askerler, mermi izleri, patlamalar, elde tutulan silah.
import * as T from '../../vendor/three.min.js';
import * as M from './models.js';
import { soldier, viewmodel, gunMesh, muzzle } from './arsenal.js';
import { MAPS, gun, isBot } from '../sim/fps.js';
import { wrap } from '../sim/core.js';

const HP = Math.PI / 2, V = (x, y, z) => new T.Vector3(x, y, z);
const seeded = s => () => (s = s * 16807 % 2147483647) / 2147483647;
const speck = (c, w, n, cols, a, r0, r1, rn) => { for (let i = 0; i < n; i++) { c.globalAlpha = a * rn(); c.fillStyle = cols[rn() * cols.length | 0]; c.beginPath(); c.ellipse(rn() * w, rn() * w, r0 + rn() * r1, (r0 + rn() * r1) * 0.7, rn() * 3, 0, 7); c.fill(); } c.globalAlpha = 1; };

const TEX = {
  wall: () => M.canvasTexture(512, 512, (c, w) => {
    const r = seeded(7); c.fillStyle = '#d9b77f'; c.fillRect(0, 0, w, w); speck(c, w, 260, ['#c39d64', '#e8cb98', '#b98f58'], 0.35, 6, 38, r);
    // Alt sıra taş bloklar, üstte sıva
    for (let y = 0; y < 3; y++) for (let x = -1; x < 5; x++) { const X = x * 128 + (y % 2) * 64, Y = 320 + y * 64; c.fillStyle = ['#c9a368', '#bf975c', '#d1ad74'][(x + y * 2 + 9) % 3]; c.fillRect(X + 2, Y + 2, 124, 60); c.fillStyle = 'rgba(255,240,205,.35)'; c.fillRect(X + 2, Y + 2, 124, 5); c.fillStyle = 'rgba(80,50,20,.28)'; c.fillRect(X + 2, Y + 56, 124, 6); }
    c.strokeStyle = 'rgba(95,62,28,.5)'; c.lineWidth = 2; for (let i = 0; i < 5; i++) { let x = r() * w, y = r() * 250; c.beginPath(); c.moveTo(x, y); for (let k = 0; k < 6; k++) c.lineTo(x += (r() - 0.5) * 40, y += r() * 22); c.stroke(); }
    c.fillStyle = 'rgba(70,44,18,.35)'; c.fillRect(0, w - 14, w, 14);
  }),
  crate: () => M.canvasTexture(256, 256, (c, w) => {
    const r = seeded(3); c.fillStyle = '#a87842'; c.fillRect(0, 0, w, w); for (let i = 0; i < 6; i++) { c.fillStyle = ['#b28250', '#9d6e3b', '#ab7b46'][i % 3]; c.fillRect(0, i * 43, w, 40); c.strokeStyle = 'rgba(70,40,15,.3)'; for (let k = 0; k < 5; k++) { c.beginPath(); const y = i * 43 + 5 + r() * 32; c.moveTo(0, y); c.bezierCurveTo(80, y + r() * 6, 160, y - r() * 6, w, y); c.stroke(); } }
    c.save(); c.translate(w / 2, w / 2); c.rotate(-0.785); c.fillStyle = '#8f6231'; c.fillRect(-170, -17, 340, 34); c.strokeStyle = 'rgba(50,28,8,.5)'; c.lineWidth = 3; c.strokeRect(-170, -17, 340, 34); c.restore();
    c.strokeStyle = '#7d5226'; c.lineWidth = 34; c.strokeRect(17, 17, w - 34, w - 34); c.strokeStyle = 'rgba(40,22,6,.55)'; c.lineWidth = 3; c.strokeRect(34, 34, w - 68, w - 68); c.strokeRect(2, 2, w - 4, w - 4);
    c.fillStyle = '#d8d2c4'; for (const [x, y] of [[17, 17], [w - 17, 17], [17, w - 17], [w - 17, w - 17]]) { c.beginPath(); c.arc(x, y, 5, 0, 7); c.fill(); }
  }),
  ground: () => M.canvasTexture(512, 512, (c, w) => { const r = seeded(11); c.fillStyle = '#d8bd8c'; c.fillRect(0, 0, w, w); speck(c, w, 420, ['#c5a672', '#e7d2a8', '#b99763', '#dcc495'], 0.4, 4, 30, r); c.strokeStyle = 'rgba(120,88,48,.22)'; c.lineWidth = 3; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) c.strokeRect(i * 128 + (j % 2) * 40 - 40, j * 128, 128, 128); speck(c, w, 500, ['#8f7143', '#f3e4c4'], 0.4, 1, 2, r); }),
  low: () => M.canvasTexture(256, 128, (c, w, h) => { for (let y = 0; y < 3; y++) for (let x = -1; x < 5; x++) { const X = x * 64 + (y % 2) * 32, Y = y * 43; c.fillStyle = ['#b59d72', '#a88f64', '#bfa87d'][(x + y + 6) % 3]; c.beginPath(); c.roundRect(X + 1, Y + 1, 62, 41, 16); c.fill(); c.strokeStyle = 'rgba(70,52,25,.5)'; c.lineWidth = 2; c.stroke(); } }),
};
const surf = k => M.once('fpsm:' + k, () => { const t = TEX[k](); t.wrapS = t.wrapT = T.RepeatWrapping; return M.lit({ map: t, roughness: 0.95 }); });

function boxes(list, U, V0) {
  // Doku gerilmesin diye UV'ler dünya ölçüsünden gelir.
  return T.mergeGeometries(list.map(b => {
    const w = b.x1 - b.x0, d = b.z1 - b.z0, g = new T.BoxGeometry(w, b.h, d), uv = g.attributes.uv, s = [d, d, w, w, w, w], t = [b.h, b.h, d, d, b.h, b.h];
    for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) { const k = f * 4 + i; uv.setXY(k, uv.getX(k) * (U === 1 ? 1 : s[f] / U), uv.getY(k) * (V0 === 1 ? 1 : t[f] / V0)); }
    return g.translate((b.x0 + b.x1) / 2, b.h / 2, (b.z0 + b.z1) / 2);
  }));
}

export class FpsView {
  constructor(world, s) {
    this.w = world; this.map = MAPS[s.map]; const root = this.root = world.root, B = this.map.boxes, by = k => B.filter(b => k.includes(b.k)); this.marks = []; this.holes = [];
    const add = (geo, mat, y = 0) => { const m = new T.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; m.position.y = y; root.add(m); return m; };
    if (by('#').length) { add(boxes(by('#'), 32, 32), surf('wall')); add(boxes(by('#').map(b => ({ ...b, x0: b.x0 - 0.5, x1: b.x1 + 0.5, z0: b.z0 - 0.5, z1: b.z1 + 0.5, h: 1.3 })), 32, 8), surf('low'), 31.6); }
    if (by('cC').length) add(boxes(by('cC').flatMap(b => b.k === 'C' ? [{ ...b, h: 11.5 }] : [b]), 1, 1), surf('crate'));
    const tall = by('C'); if (tall.length) add(boxes(tall.map(b => ({ ...b, x0: b.x0 + 0.5, x1: b.x1 - 0.5, z0: b.z0 + 0.5, z1: b.z1 - 0.5, h: 11.4 })), 1, 1), surf('crate'), 11.5);
    if (by('_').length) add(boxes(by('_'), 12, 8), surf('low'));
    // Bomba bölgeleri
    for (const k of ['A', 'B']) { const z = this.map[k]; if (!z) continue; const t = M.canvasTexture(256, 256, (c, w) => { c.strokeStyle = 'rgba(200,40,25,.8)'; c.lineWidth = 14; c.strokeRect(16, 16, w - 32, w - 32); c.fillStyle = 'rgba(200,40,25,.8)'; c.font = '700 190px Saira, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(k, w / 2, w / 2 + 10); }); const m = new T.Mesh(new T.PlaneGeometry(26, 26).rotateX(-HP), new T.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false })); m.position.set(z.x, 0.12, z.z); m.userData.own = 1; root.add(m); }
    // Kamerasız modda zemin; kameralı modda gerçek zemine düşen gölge
    const gt = surf('ground').map.clone(); gt.repeat.set(this.map.sx * 2 / 40, this.map.sz * 2 / 40); gt.needsUpdate = true;
    const g = new T.Mesh(new T.PlaneGeometry(this.map.sx * 2 + 40, this.map.sz * 2 + 40).rotateX(-HP), M.lit({ map: gt, roughness: 1 })); g.receiveShadow = true; g.userData.own = 1; world.floor.add(g);
    const sh = this.shade = new T.Mesh(new T.PlaneGeometry(this.map.sx * 2, this.map.sz * 2).rotateX(-HP), new T.ShadowMaterial({ opacity: 0.38 })); sh.receiveShadow = true; sh.position.y = 0.05; sh.userData.own = 1; root.add(sh);
    this.rig = viewmodel(); world.gunRig = new T.Group(); world.gunRig.add(this.rig); world.stage.cam.add(world.gunRig); this.kick = 0; this.draw = 0; this.bob = 0; this.sway = [0, 0]; this.slash = 0; this.toss = 0;
    this.c4 = gunMesh('c4'); this.c4.scale.setScalar(1.3); this.c4.visible = false; root.add(this.c4); this.led = new T.PointLight('#ff3020', 0, 40); this.c4.add(this.led); this.led.position.y = 2;
    this.boomLight = new T.PointLight('#ffb050', 0, 260); root.add(this.boomLight); this.muzzleLight = new T.PointLight('#ffd080', 0, 90); root.add(this.muzzleLight);
    this.hole = new T.InstancedMesh(M.once('holeG', () => new T.SphereGeometry(0.28, 6, 4)), M.once('holeM', () => new T.MeshBasicMaterial({ color: '#2b2118' })), 90); this.hole.count = 0; this.hole.frustumCulled = false; root.add(this.hole);
    this.puffs = [];
  }

  make(e) {
    const w = this.w, c = w.cast[e.id] || { name: '', color: '#fff' }, o = { g: new T.Group(), c, x: e.x, y: e.f, z: e.z, h: e.h, walk: 0, fall: 0 };
    o.s = soldier(e.team, isBot(e) ? null : c.color); o.g.add(o.s);
    const me = w.state.ents.find(q => q.id === w.me);
    if (e.id !== w.me && (!me || w.state.mode === 'dm' ? !isBot(e) : e.team === me.team)) { o.tag = M.tag(c.name, e.team ? '#e0a24a' : '#6fa8ff'); o.tag.userData.own = 1; o.tag.position.y = 21; o.g.add(o.tag); }
    this.root.add(o.g); w.ents.set(e.id, o); return o;
  }

  sync(s, dt, t) {
    const w = this.w, k = 1 - Math.exp(-dt * 20), ids = new Set(), self = s.ents.find(q => q.id === w.me); this.shade.visible = w.ar; this.cx = self?.x; this.cz = self?.z;
    for (const e of s.ents) {
      ids.add(e.id); const o = w.ents.get(e.id) || this.make(e);
      if (Math.hypot(e.x - o.x, e.z - o.z) > 25) { o.x = e.x; o.z = e.z; o.y = e.f; o.fall = 0; }
      const px = o.x, pz = o.z; o.x += (e.x - o.x) * k; o.y += (e.f - o.y) * k; o.z += (e.z - o.z) * k; o.h = wrap(o.h + wrap(e.h - o.h) * k);
      o.g.position.set(o.x, o.y, o.z); o.g.rotation.y = o.h; o.g.visible = e.id !== w.me && !(e.dead > 9) && Math.hypot(o.x - (this.cx ?? 1e9), o.z - this.cz) > (e.team === self?.team && s.mode !== 'dm' ? 9 : 4);
      const sp = Math.hypot(o.x - px, o.z - pz) / Math.max(dt, 1e-3); o.walk += sp * dt * 0.34; const sw = Math.min(0.75, sp / 45);
      o.s.legs[0].rotation.x = Math.sin(o.walk) * sw; o.s.legs[1].rotation.x = -Math.sin(o.walk) * sw; o.s.up.rotation.x = -(e.p || 0) * 0.55; o.s.up.position.y = 8.6 + Math.abs(Math.sin(o.walk)) * sw * 0.5;
      const tall = Math.max(0.45, (e.y - e.f) / 16.4); o.s.scale.y += (tall - o.s.scale.y) * k; o.s.setGun(e.w[e.cur]);
      // Vurulan geriye devrilir
      o.fall += ((e.dead ? 1 : 0) - o.fall) * Math.min(1, dt * (e.dead ? 7 : 30)); o.s.rotation.x = o.fall * 1.5; o.s.position.y = o.fall * 1.6;
      if (o.tag) { o.tag.visible = !e.dead; const d = w.stage.cam.position.distanceTo(o.g.position) * Math.tan(T.MathUtils.degToRad(w.stage.cam.fov) / 2) * 2 * 17 / w.stage.h; o.tag.scale.set(d * 4, d, 1); }
    }
    for (const [id, o] of w.ents) if (!ids.has(id)) { this.root.remove(o.g); w.ents.delete(id); }
    w.pool('nade', s.nades, n => gunMesh(n.k === 'he' ? 'he' : 'flas'), (m, n) => { m.position.set(n.x, n.y, n.z); m.rotation.set(t * 11, t * 8, 0); m.scale.setScalar(1.3); });
    const B = s.bomb; this.c4.visible = !!B && (B.st === 'kurulu' || B.st === 'yerde'); if (B) { this.c4.position.set(B.x, 0, B.z); this.led.intensity = Math.max(0, this.led.intensity - dt * 900); }
    this.boomLight.intensity = Math.max(0, this.boomLight.intensity - dt * 26000); this.muzzleLight.intensity = Math.max(0, this.muzzleLight.intensity - dt * 9000);
    this.smoke(dt); this.hands(s, dt, t);
    // Gölge haritası oyuncuyu izler: küçük alanda keskin kalır.
    const me = w.ents.get(w.me) || { x: 0, z: 0 }, sun = w.stage.sun; sun.position.set(me.x - 60, 150, me.z + 55); sun.target.position.set(me.x, 0, me.z);
  }

  hands(s, dt, t) {
    const w = this.w, me = s.ents.find(e => e.id === w.me), st = w.stage, r = this.rig; w.gunRig.visible = !!w.armed && !!me && !me.dead && !(me.sc && gun(me).zoom); if (!me) return;
    const id = this.toss > 0 ? this.tossK : me.w[me.cur]; if (id !== r.kind) { this.draw = 1; } r.set(id);
    this.kick = Math.max(0, this.kick - dt * 8); this.draw = Math.max(0, this.draw - dt * 3.4); this.slash = Math.max(0, this.slash - dt * 3.2); this.toss = Math.max(0, this.toss - dt * 2);
    r.flash.visible = this.kick > 0.72; if (r.flash.visible) { r.flash.rotation.z = Math.random() * 6; r.flash.scale.setScalar(0.45 + Math.random() * 0.3); }
    const sp = Math.hypot(me.vx, me.vz) / 40; this.bob += dt * (4 + sp * 7); const g = gun(me), tall = st.h > st.w, z = -5.2, half = Math.tan(T.MathUtils.degToRad(st.cam.fov) / 2) * -z, rl = me.rl > 0 ? Math.sin(Math.min(1, 1 - me.rl / g.rl) * Math.PI) : 0, small = g.slot === 1 || g.melee;
    const L = w.left ? -1 : 1;
    r.position.set(L * Math.min(half * st.cam.aspect * 0.52, 2.5) + Math.sin(this.bob) * 0.09 * sp, -half * (tall ? 0.36 : 0.5) - (small ? 0 : 0.35) + Math.abs(Math.cos(this.bob)) * 0.08 * sp - this.draw * 2.6 - rl * 1.1, z + 0.4 + this.kick * (small ? 0.35 : 0.55));
    r.rotation.set(this.kick * (small ? 0.24 : 0.07) - rl * 0.55 + this.draw * -0.7 - this.toss * 1.2, L * (0.07 + rl * 0.35) - this.slash * 1.3 * L, rl * 0.7 * L + this.slash * 0.9 * L); if (g.melee) { r.rotation.x += 0.35 + Math.sin(this.slash * Math.PI) * 0.6; r.position.z -= Math.sin(this.slash * Math.PI) * 1.5; }
    r.scale.setScalar(tall ? 0.62 : 0.78);
  }

  smoke(dt) {
    this.puffs = this.puffs.filter(p => { p.t -= dt; const k = 1 - p.t / p.T; p.m.scale.setScalar(p.s * (0.4 + Math.sqrt(k) * 1.1)); p.m.material.opacity = p.o * (1 - k); p.m.position.y += p.v * dt; if (p.t > 0) return true; this.root.remove(p.m); p.m.material.dispose(); return false; });
  }
  puff(x, y, z, c, s, T0, o = 0.7, v = 6, add) { const m = new T.Mesh(M.once('puffG', () => new T.IcosahedronGeometry(1, 2)), new T.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, ...(add ? { blending: T.AdditiveBlending } : {}) })); m.position.set(x, y, z); this.root.add(m); this.puffs.push({ m, t: T0, T: T0, s, o, v }); }

  event(k, d) {
    const w = this.w, S = w.sparks, st = w.stage, mine = d.id === w.me, o = w.ents.get(d.id);
    if (k === 'shot') {
      const from = V(d.x, d.y, d.z), m = muzzle[d.w] || [0, 0, -4]; let start;
      if (mine) { this.kick = 1; start = w.gunRig.visible ? this.root.worldToLocal(this.rig.flash.getWorldPosition(V())) : from.clone().add(V(0, -1.5, 0)); }
      else { start = o ? this.root.worldToLocal(o.s.hold.localToWorld(V(...m))) : from; }
      this.muzzleLight.position.copy(start); this.muzzleLight.intensity = 900;
      d.r.forEach((r, i) => {
        const end = from.clone().addScaledVector(V(r[0], r[1], r[2]), Math.min(r[3], 900)); if (i % 2 === 0 || d.r.length < 3) w.beam(start, end, '#ffe9a8', 0.12);
        if (r[4]) S.burst(end.x, end.y, end.z, ['#b3261a', '#e0503c'], 6, 14, 3); else if (r[3] < 880) { S.burst(end.x, end.y, end.z, ['#e9d3a4', '#fff0c4', '#a98a58'], 5, 16, 2.6); this.puff(end.x - r[0], end.y - r[1], end.z - r[2], '#d9c49a', 1.8, 0.35, 0.45, 4); this.mark(end); }
      });
      if (!mine) S.burst(start.x, start.y, start.z, '#ffd978', 3, 8, 3);
    }
    if (k === 'slash' && mine) this.slash = 1;
    if (k === 'toss' && mine) { this.toss = 1; this.tossK = d.k === 'he' ? 'he' : 'flas'; }
    if (k === 'boom') { const b = d.big ? 3 : 1; for (let i = 0; i < 9; i++) this.puff(d.x + (Math.random() - 0.5) * 16 * b, d.y + 4 + Math.random() * 14 * b, d.z + (Math.random() - 0.5) * 16 * b, i < 4 ? '#ffb347' : i < 6 ? '#ff6a2a' : '#4a4038', (9 + Math.random() * 7) * b, i < 6 ? 0.45 : 1.3, i < 6 ? 0.9 : 0.6, 14, i < 4); S.burst(d.x, d.y + 3, d.z, ['#ffd84a', '#ff7a1a', '#3a322a'], 60, 75, 7); this.boomLight.position.set(d.x, d.y + 12, d.z); this.boomLight.intensity = 9000; const me = w.ents.get(w.me); if (me) st.shake = Math.max(st.shake, Math.min(4, 260 * b / (30 + Math.hypot(me.x - d.x, me.z - d.z)))); }
    if (k === 'flashbang') { this.puff(d.x, d.y + 3, d.z, '#ffffff', 26, 0.25, 1, 0, true); this.boomLight.position.set(d.x, d.y + 8, d.z); this.boomLight.intensity = 12000; }
    if (k === 'beep') this.led.intensity = 260;
    if (k === 'kill') S.burst(d.x, d.y, d.z, ['#b3261a', '#e0503c', '#ffe9a8'], 16, 26, 4);
    if (k === 'hurt' && mine) st.shake = Math.max(st.shake, 0.9);
    if (k === 'step' && !mine) this.puff(d.x, 0.6, d.z, '#d9c49a', 1.6, 0.4, 0.25, 2);
  }
  mark(p) { this.holes.push(p.clone()); if (this.holes.length > 90) this.holes.shift(); const o = this._o ||= new T.Object3D(); this.holes.forEach((h, i) => { o.position.copy(h); o.updateMatrix(); this.hole.setMatrixAt(i, o.matrix); }); this.hole.count = this.holes.length; this.hole.instanceMatrix.needsUpdate = true; }
}
