// Bir oyunun üç boyutlu dünyası: zemin, nesneler, araçlar ve olay efektleri.
import * as T from '../../vendor/three.min.js';
import * as M from './models.js';
import { Sparks } from './stage.js';
import { track, HALF } from '../sim/race.js';
import { ROCKS, R as TANK_R } from '../sim/tank.js';
import { R as STAR_R } from '../sim/collect.js';
import { R0 } from '../sim/sumo.js';
import { R as SNAKE_R } from '../sim/snake.js';
import { isDrone, FLOOR } from '../sim/fps.js';
import { wrap } from '../sim/core.js';

const HP = Math.PI / 2, V = (x, y, z) => new T.Vector3(x, y, z);
const rng = seed => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

export const THEMES = {
  sahil: { top: '#7fd05f', side: '#d9b06a', road: '#50586b', sky: '#8fd8ff', ground: '#4fb9e6', decor: ['palm', 'tree', 'flower'] },
  kanyon: { top: '#f0b466', side: '#b9643a', road: '#6a5660', sky: '#ffd9a0', ground: '#d98a52', decor: ['cactus', 'rockO', 'cactus'] },
  kis: { top: '#eef6fc', side: '#9db8d2', road: '#5b6b88', sky: '#bfe0f7', ground: '#d7e8f5', decor: ['pine', 'pine', 'rock'] },
  collect: { top: '#77cc62', top2: '#88d873', side: '#8a5f3e', sky: '#8fd8ff', ground: '#5bb3df' },
  tank: { top: '#e2bd7c', top2: '#eacb90', side: '#a56b41', sky: '#ffdfae', ground: '#c98d58' },
  sumo: { top: '#f3d9a4', top2: '#eccb8c', side: '#b5483a', sky: '#ffcdb0', ground: '#e58a6c' },
  snake: { top: '#5a7ff0', top2: '#6a8df7', side: '#2d418f', sky: '#bcc9ff', ground: '#6f86d8' },
  fps: { top: '#4b5b86', top2: '#54669a', side: '#28335a', sky: '#a7c4ee', ground: '#5d7099' },
};

export class World {
  constructor(stage) { this.stage = stage; this.t = 0; }

  load(game, state, cast, me, { ar }) {
    this.dispose();
    this.game = game; this.me = me; this.cast = Object.fromEntries(cast.map(c => [c.id, c]));
    this.root = new T.Group(); this.stage.root.add(this.root);
    this.ents = new Map(); this.pools = {}; this.anim = []; this.theme = THEMES[game === 'race' ? state.track : game];
    this.sparks = new Sparks(this.root); this.gx = []; this.beams = [];
    this.floor = new T.Group(); this.root.add(this.floor);        // yalnız 3B modda görünen ufuk
    this[game === 'race' ? 'buildRace' : game === 'fps' ? 'buildFps' : 'buildDisc'](state);
    this.horizon(); this.setAR(ar);
    this.sync(state, 1);
  }

  dispose() {
    if (!this.root) return;
    this.stage.root.remove(this.root); this.stage.cam.remove(this.gunRig);
    this.root.traverse(o => { if (o.isInstancedMesh) o.dispose(); if (o.userData.own) { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); } });
    this.root = null; this.gunRig = null; this._cam = null;
  }

  setAR(ar) {
    this.ar = ar; this.floor.visible = !ar;
    this.stage.scene.background = ar ? null : new T.Color(this.theme.sky);
    this.stage.scene.fog = ar ? null : new T.Fog(this.theme.sky, 34, 95);
    if (this.arOnly) this.arOnly.visible = ar;
    this._cam = null;
  }

  own(geo, mat, shadow = false) { const m = new T.Mesh(geo, mat); m.userData.own = 1; m.receiveShadow = true; m.castShadow = shadow; this.root.add(m); return m; }

  horizon() {
    const g = new T.Mesh(new T.CircleGeometry(120, 40).rotateX(-HP), new T.MeshBasicMaterial({ color: this.theme.ground })); g.userData.own = 1; g.position.y = -1.4; this.floor.add(g);
    // AR'da dioramanın odanın zeminine düşen yumuşak gölgesi.
    const w = this.game === 'race' ? [27, 21] : [24, 24];
    const map = M.canvasTexture(128, 128, c => { const q = c.createRadialGradient(64, 64, 30, 64, 64, 64); q.addColorStop(0, 'rgba(10,14,30,.6)'); q.addColorStop(1, 'rgba(10,14,30,0)'); c.fillStyle = q; c.fillRect(0, 0, 128, 128); });
    const s = this.arOnly = new T.Mesh(new T.PlaneGeometry(...w).rotateX(-HP), new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false })); s.userData.own = 1; s.position.y = -0.54; s.visible = this.game !== 'fps'; if (this.game !== 'fps') this.root.add(s); else this.arOnly = null;
  }

  scatter(kind, spots) {
    const geo = M.once('d:' + kind, () => ({ palm: M.palm, tree: M.tree, pine: M.pine, cactus: M.cactus, rock: () => M.rock(), rockO: () => M.rock('#d0703f'), flower: () => M.flower('#ff7aa8'), flower2: () => M.flower('#ffd84a'), tires: M.tires })[kind]());
    const m = new T.InstancedMesh(geo, M.toy, spots.length), o = new T.Object3D();
    spots.forEach((s, i) => { o.position.set(s.x, 0, s.z); o.rotation.y = s.r || 0; o.scale.setScalar(s.s || 1); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
    m.castShadow = m.receiveShadow = true; m.computeBoundingSphere(); this.root.add(m);
  }

  // ---------------------------------------------------------------- yarış
  buildRace(s) {
    const K = track(s.track), th = this.theme, N = K.pts.length, r = rng(41);
    const slab = (w, d, h, y, c, rad) => { const sh = new T.Shape(), x = w / 2, z = d / 2; sh.moveTo(-x + rad, -z); sh.lineTo(x - rad, -z); sh.absarc(x - rad, -z + rad, rad, -HP, 0); sh.lineTo(x, z - rad); sh.absarc(x - rad, z - rad, rad, 0, HP); sh.lineTo(-x + rad, z); sh.absarc(-x + rad, z - rad, rad, HP, Math.PI); sh.lineTo(-x, -z + rad); sh.absarc(-x + rad, -z + rad, rad, Math.PI, 1.5 * Math.PI); const m = this.own(new T.ExtrudeGeometry(sh, { depth: h, bevelSize: 0.07, bevelThickness: 0.07, bevelSegments: 2, curveSegments: 10 }).rotateX(HP), M.lit({ color: c, roughness: 0.95 })); m.position.y = y; return m; };
    slab(24.4, 18.6, 0.2, -0.07, th.top, 3); slab(24.6, 18.8, 0.18, -0.34, th.side, 3.1);
    const ribbon = (a, b, y, color, map, rep = 1) => {
      const pos = [], uv = [], idx = [], col = [], cs = Array.isArray(color) ? color.map(c => new T.Color(c)) : null;
      for (let i = 0; i <= N; i++) {
        const p = K.pts[i % N], cx = -Math.cos(p.h), cz = Math.sin(p.h);
        for (const o of [a, b]) { pos.push(p.x + cx * o, y, p.z + cz * o); uv.push(o === a ? 0 : 1, i / N * rep); if (cs) { const c = cs[(i >> 2) % 2]; col.push(c.r, c.g, c.b); } }
      }
      // Keskin virajın içinde şerit katlanabilir; her üçgeni yukarı bakacak yönde ekle.
      const tri = (a, b, c) => { const X = i => pos[i * 3], Z = i => pos[i * 3 + 2]; idx.push(...((X(b) - X(a)) * (Z(c) - Z(a)) - (Z(b) - Z(a)) * (X(c) - X(a)) < 0 ? [a, b, c] : [a, c, b])); };
      for (let i = 0; i < N; i++) { const k = i * 2; tri(k, k + 1, k + 2); tri(k + 1, k + 3, k + 2); }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
      if (cs) { g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); }
      g.setAttribute('normal', new T.Float32BufferAttribute(pos.map((_, i) => i % 3 === 1 ? 1 : 0), 3));
      return this.own(g, M.lit({ color: cs ? '#fff' : color, vertexColors: !!cs, map: map || null, transparent: !!map, roughness: 0.9 }));
    };
    ribbon(-HALF - 0.95, HALF + 0.95, 0.008, new T.Color(th.top).multiplyScalar(0.9));
    ribbon(-HALF - 0.17, HALF + 0.17, 0.016, ['#f0442e', '#fff6e6']);
    ribbon(-HALF, HALF, 0.024, th.road);
    ribbon(-0.045, 0.045, 0.03, '#fff', M.canvasTexture(4, 32, c => { c.fillStyle = '#ffffffd0'; c.fillRect(0, 0, 4, 16); }), 40).material.map.wrapT = T.RepeatWrapping;
    // Başlangıç çizgisi ve takı
    const st = K.at(0), rot = st.h;
    const line = this.own(new T.PlaneGeometry(HALF * 2, 0.6).rotateX(-HP), new T.MeshBasicMaterial({ map: M.canvasTexture(160, 40, c => { for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) { c.fillStyle = (i + j) % 2 ? '#fff' : '#1a2238'; c.fillRect(i * 10, j * 10, 10, 10); } }) })); line.position.set(st.x, 0.036, st.z); line.rotation.y = rot;
    const arch = new T.Group(); arch.position.set(st.x, 0, st.z); arch.rotation.y = rot; this.root.add(arch);
    arch.add(M.mesh(M.once('arch', () => M.fuse([...[1, -1].flatMap(k => [M.part(M.cyl(0.11, 0.13, 2.1, 12), '#f0442e', [k * 1.72, 1.05, 0]), M.part(M.ball(0.17, 12), '#ffc933', [k * 1.72, 2.2, 0]), M.part(M.box(0.5, 0.16, 0.5, 0.06), '#1a2238', [k * 1.72, 0.08, 0])]), M.part(M.box(3.5, 0.62, 0.16, 0.08), '#1a2238', [0, 1.85, 0])]))));
    for (const k of [0, Math.PI]) { const b = new T.Mesh(new T.PlaneGeometry(3.2, 0.5), new T.MeshBasicMaterial({ map: M.canvasTexture(512, 80, (c, w, h) => { c.fillStyle = '#1a2238'; c.fillRect(0, 0, w, h); c.fillStyle = '#ffc933'; c.font = '700 60px Fredoka, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('START / FİNİŞ', w / 2, h / 2 + 4); }) })); b.userData.own = 1; b.rotation.y = k; b.position.set(0, 1.85, k ? -0.09 : 0.09); arch.add(b); }
    // Turbo pedleri
    const padMap = M.canvasTexture(64, 64, c => { c.fillStyle = '#17a7f2'; c.fillRect(0, 0, 64, 64); c.strokeStyle = '#fff'; c.lineWidth = 9; for (const y of [12, 34, 56]) { c.beginPath(); c.moveTo(10, y + 12); c.lineTo(32, y - 6); c.lineTo(54, y + 12); c.stroke(); } }); padMap.wrapT = T.RepeatWrapping;
    for (const p of K.pads) { const m = this.own(new T.PlaneGeometry(0.95, 1.1).rotateX(-HP).rotateY(Math.PI), new T.MeshBasicMaterial({ map: padMap })); m.position.set(p.x, 0.04, p.z); m.rotation.y = p.h; }
    this.anim.push(dt => { padMap.offset.y -= dt * 1.6; });
    const clear = (x, z) => { let b = 99; for (const p of K.pts) b = Math.min(b, Math.hypot(p.x - x, p.z - z)); return b; };
    const stacks = [];
    for (let i = 0; i < N; i += 5) for (const k of [1, -1]) { const p = K.at(i / N, k * (HALF + 1.15)); if (clear(p.x, p.z) > HALF + 0.95 && stacks.every(q => Math.hypot(q.x - p.x, q.z - p.z) > 0.6)) stacks.push({ x: p.x, z: p.z }); }
    this.scatter('tires', stacks);
    const spots = {};
    for (let i = 0; i < 900; i++) { const x = (r() - 0.5) * 23, z = (r() - 0.5) * 17.2, d = clear(x, z), kind = th.decor[i % 3]; if (d > HALF + 1.65 && Math.abs(x) + Math.abs(z) < 17.5) { const L = spots[kind] ||= []; if (Object.values(spots).flat().every(p => Math.hypot(p.x - x, p.z - z) > 0.85) && L.length < 22) L.push({ x, z, r: r() * 6, s: 0.75 + r() * 0.55 }); } }
    for (const k in spots) this.scatter(k, spots[k]);
    this.K = K;
  }

  // ---------------------------------------------------------------- yuvarlak arenalar
  buildDisc() {
    const th = this.theme, g = this.game, R = { collect: STAR_R, tank: TANK_R, sumo: R0, snake: SNAKE_R }[g] + 0.25, r = rng(17);
    const top = M.canvasTexture(1024, 1024, (c, w) => {
      const m = w / 2; c.fillStyle = th.top; c.fillRect(0, 0, w, w);
      if (g === 'sumo') {
        for (let i = 16; i > 0; i--) { c.fillStyle = i % 2 ? th.top : th.top2; c.beginPath(); c.arc(m, m, m * i / 16, 0, 7); c.fill(); }
        c.strokeStyle = '#b5483a'; c.lineWidth = 22; c.beginPath(); c.arc(m, m, m * 0.32, 0, 7); c.stroke();
        c.fillStyle = '#b5483a'; c.fillRect(m - 130, m - 75, 24, 150); c.fillRect(m + 106, m - 75, 24, 150);
      } else {
        c.fillStyle = th.top2; const q = w / 14;
        for (let i = 0; i < 14; i++) for (let j = 0; j < 14; j++) if ((i + j) % 2) c.fillRect(i * q, j * q, q, q);
      }
      c.strokeStyle = 'rgba(255,255,255,.65)'; c.lineWidth = 14; c.beginPath(); c.arc(m, m, m - 26, 0, 7); c.stroke();
    });
    const disc = this.disc = new T.Group(); this.root.add(disc);
    const cap = new T.Mesh(new T.CircleGeometry(R, 64).rotateX(-HP), M.lit({ map: top, roughness: 0.9 })); cap.receiveShadow = true;
    const side = new T.Mesh(new T.CylinderGeometry(R, R * 0.965, 0.5, 64, 1, true), M.lit({ color: th.side, roughness: 0.95 })); side.position.y = -0.25;
    for (const m of [cap, side]) { m.userData.own = 1; disc.add(m); }
    if (g === 'sumo') { const rope = new T.Mesh(new T.TorusGeometry(R, 0.13, 10, 80).rotateX(HP), M.lit({ color: '#fff3dc' })); rope.userData.own = 1; rope.castShadow = true; disc.add(rope); this.discR = R; }
    if (g === 'tank' || g === 'snake') { const n = 44, posts = Array.from({ length: n }, (_, i) => ({ x: Math.cos(i / n * 6.283) * R, z: Math.sin(i / n * 6.283) * R })); this.scatter('tires', posts); }
    if (g === 'tank') this.scatter('rockO', ROCKS.map((q, i) => ({ ...q, s: q.r * 1.75, r: i * 1.3 })));
    if (g === 'collect') for (const k of ['flower', 'flower2']) this.scatter(k, Array.from({ length: 26 }, () => { const a = r() * 6.283; return { x: Math.cos(a) * (R - 0.25), z: Math.sin(a) * (R - 0.25), s: 0.9 + r() * 0.6 }; }));
  }

  // ---------------------------------------------------------------- nişancı
  buildFps() {
    const ring = new T.Group(); this.root.add(ring);
    ring.add(M.mesh(M.once('beacon', () => M.fuse([M.part(M.cyl(2.6, 3, 0.5, 32), '#1a2238', [0, 0, 0]), M.part(M.cyl(2.1, 2.1, 0.16, 32), '#ffc933', [0, 0.3, 0]), M.part(M.cyl(1.7, 1.9, 0.3, 32), '#f4f1e8', [0, 0.4, 0]), M.part(M.cyl(0.5, 0.8, 0.8, 20), '#f0442e', [0, 0.8, 0])]))));
    const glow = this.own(new T.CylinderGeometry(0.42, 0.42, 15, 16, 1, true), new T.MeshBasicMaterial({ color: '#ffe08a', transparent: true, opacity: 0.22, side: T.DoubleSide, depthWrite: false })); glow.position.y = 8;
    this.anim.push(() => { glow.material.opacity = 0.16 + Math.sin(this.t * 3) * 0.06; });
    const c = document.createElement('div'); c.remove();
    const map = M.canvasTexture(1024, 1024, (x, w) => { x.fillStyle = this.theme.top; x.fillRect(0, 0, w, w); x.strokeStyle = 'rgba(255,255,255,.13)'; x.lineWidth = 3; for (let i = 0; i <= 24; i++) { x.beginPath(); x.moveTo(i * w / 24, 0); x.lineTo(i * w / 24, w); x.moveTo(0, i * w / 24); x.lineTo(w, i * w / 24); x.stroke(); } x.strokeStyle = '#ffc933'; x.lineWidth = 8; for (const q of [0.24, 0.47]) { x.beginPath(); x.arc(w / 2, w / 2, w * q, 0, 7); x.stroke(); } });
    const f = new T.Mesh(new T.CircleGeometry(FLOOR + 3, 64).rotateX(-HP), M.lit({ map, roughness: 0.95 })); f.userData.own = 1; f.receiveShadow = true; f.position.y = -0.2; this.floor.add(f);
    const n = 20, pil = new T.InstancedMesh(M.once('pillar', () => M.fuse([M.part(M.box(2.4, 7, 2.4, 0.3), '#8a9cc9', [0, 3.5, 0]), M.part(M.box(2.8, 0.7, 2.8, 0.2), '#ffc933', [0, 7, 0]), M.part(M.box(2.8, 0.8, 2.8, 0.2), '#28335a', [0, 0.3, 0])])), M.toy, n), o = new T.Object3D();
    for (let i = 0; i < n; i++) { const a = i / n * 6.283; o.position.set(Math.cos(a) * (FLOOR + 4), -0.2, Math.sin(a) * (FLOOR + 4)); o.rotation.y = -a; o.scale.y = 1 + (i % 3) * 0.35; o.updateMatrix(); pil.setMatrixAt(i, o.matrix); } this.floor.add(pil);
    this.gunRig = new T.Group(); this.gun = M.blaster(); this.gunRig.add(this.gun);
    this.flash = new T.Mesh(M.once('flashG', () => M.star('#fff1b0', 0.9)), new T.MeshBasicMaterial({ color: '#ffe27a' })); this.flash.position.set(0, 0.03, -0.86); this.flash.visible = false; this.gun.add(this.flash);
    this.stage.cam.add(this.gunRig); this.kick = 0;
  }

  // ---------------------------------------------------------------- eşleme
  makeEnt(e) {
    const c = this.cast[e.id] || { color: '#999', name: '' }, g = new T.Group(), body = new T.Group(); g.add(body);
    const o = { g, body, c, x: e.x, y: e.y || 0, z: e.z, h: e.h, lean: 0, hop: 0, flash: 0 }, k = this.game;
    if (k === 'fps') { if (e.id !== this.me) body.add(o.model = isDrone(e) ? M.drone(c.color) : M.trooper(c.color)); }
    else if (k === 'tank') body.add(o.model = M.tank(c.color));
    else if (k === 'snake') {
      body.add(o.model = M.snakeHead(c.color));
      o.tail = new T.InstancedMesh(M.snakeRing('#ffffff'), M.toy, 62); o.tail.castShadow = true; o.tail.frustumCulled = false; o.tail.count = 0; this.root.add(o.tail);
      const a = new T.Color(c.color), b = a.clone().lerp(new T.Color('#fff'), 0.45); for (let i = 0; i < 62; i++) o.tail.setColorAt(i, i % 4 < 2 ? a : b);
    } else body.add(o.model = M.kart(c.color));
    if (e.id !== this.me) { o.tag = M.tag(c.name, c.color); o.tag.userData.own = 1; const big = k === 'fps'; o.tag.position.y = big ? 2.4 : 1.2; g.add(o.tag); }
    else if (k !== 'fps') { o.ring = new T.Mesh(M.once('meRing', () => new T.RingGeometry(0.62, 0.74, 32).rotateX(-HP)), new T.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, depthWrite: false })); o.ring.position.y = 0.045; g.add(o.ring); }
    if (k === 'race') { o.shield = new T.Mesh(M.once('shieldG', () => M.ball(0.78, 20)), new T.MeshBasicMaterial({ color: '#5fd4ff', transparent: true, opacity: 0.3, depthWrite: false })); o.shield.position.y = 0.4; g.add(o.shield); }
    this.root.add(g); this.ents.set(e.id, o);
    return o;
  }

  pool(name, list, make, place) {
    const p = this.pools[name] ||= new Map(), seen = new Set();
    for (const it of list) { const id = it.id ?? it.k; seen.add(id); let m = p.get(id); if (!m) { m = make(it); this.root.add(m); p.set(id, m); } place(m, it); }
    for (const [id, m] of p) if (!seen.has(id)) { this.root.remove(m); p.delete(id); }
  }

  sync(s, dt) {
    this.t += dt; this.state = s; const t = this.t, k = 1 - Math.exp(-dt * 22);
    for (const f of this.anim) f(dt);
    const ids = new Set();
    for (const e of s.ents) {
      ids.add(e.id); const o = this.ents.get(e.id) || this.makeEnt(e), y = this.game === 'fps' ? e.y : e.y || 0;
      const far = Math.hypot(e.x - o.x, e.z - o.z) > 3;
      if (far) { o.x = e.x; o.y = y; o.z = e.z; o.h = e.h; }
      o.x += (e.x - o.x) * k; o.y += (y - o.y) * k; o.z += (e.z - o.z) * k; const dh = wrap(e.h - o.h); o.h = wrap(o.h + dh * k);
      o.g.position.set(o.x, o.y, o.z); o.body.rotation.y = o.h;
      const sp = Math.hypot(e.vx, e.vz), hidden = !!e.dead || (this.game === 'sumo' && e.out && e.y < -14);
      o.g.visible = !hidden && !(this.game === 'fps' && e.id === this.me);
      o.body.visible = !(e.inv > 0 && !e.spin && Math.floor(t * 12) % 2);
      if (this.game === 'fps') { if (o.model) { o.model.rotation.x = isDrone(e) ? Math.sin(t * 3 + e.i) * 0.08 : (e.p || 0) * 0.3; } }
      else {
        o.lean += (dh * 1.2 - o.lean) * Math.min(1, dt * 8);
        if (e.spin > 0) o.body.rotation.y = o.h + e.spin * 13;
        o.body.rotation.z = o.lean; if (e.dr) o.body.rotation.y -= e.dr * 0.32;
        o.hop = Math.max(0, o.hop - dt * 4); o.body.position.y = Math.sin(o.hop * Math.PI) * 0.35;
        if (e.out) o.body.rotation.x += 0.8;
        for (const w of o.model.wheels || []) { w.w.rotation.x += sp * dt * 6; if (w.front) w.p.rotation.y = Math.max(-0.5, Math.min(0.5, dh * 5)); }
        if (e.boost > 0 && Math.random() < 0.7 && this.game === 'race') this.sparks.burst(o.x - Math.sin(o.h) * 0.6, 0.3, o.z - Math.cos(o.h) * 0.6, ['#ff7a1a', '#ffd84a'], 1, 1, 0.9);
        if (e.dr && Math.random() < 0.6) this.sparks.burst(o.x - Math.sin(o.h) * 0.4, 0.1, o.z - Math.cos(o.h) * 0.4, e.ch > 0.75 ? '#ff7a1a' : e.ch > 0.4 ? '#38b6ff' : '#e8edf5', 1, 1.6, 0.8);
        if (o.shield) { o.shield.visible = e.sh > 0; o.shield.scale.setScalar(1 + Math.sin(t * 8) * 0.04); }
        if (o.model.gun) { o.flash = Math.max(0, o.flash - dt * 6); o.model.gun.position.z = 0.12 - o.flash * 0.14; }
      }
      if (o.tag) {   // etiket ekranda hep aynı boyda kalsın; dibimizdeyken büyümesin
        const w = this.stage.cam.position.distanceTo(o.g.position) * Math.tan(T.MathUtils.degToRad(this.stage.cam.fov) / 2) * 2 * 17 / this.stage.h;
        o.tag.scale.set(w * 4, w, 1);
      }
      if (o.tail) this.syncTail(o, e);
    }
    for (const [id, o] of this.ents) if (!ids.has(id)) { this.root.remove(o.g); if (o.tail) this.root.remove(o.tail); this.ents.delete(id); }
    this['sync_' + this.game]?.(s, dt, t);
    for (const b of this.beams) { b.t -= dt; b.m.material.opacity = Math.max(0, b.t / b.T); if (b.t <= 0) { this.root.remove(b.m); b.m.geometry.dispose(); b.m.material.dispose(); } }
    this.beams = this.beams.filter(b => b.t > 0);
    this.sparks.update(dt);
  }

  syncTail(o, e) {
    const q = this._o ||= new T.Object3D(), n = Math.min(62, e.tail.length / 2);
    for (let i = 0; i < n; i++) { const k = i > n - 5 ? 0.45 + (n - i) * 0.11 : 1; q.position.set(e.tail[i * 2], 0, e.tail[i * 2 + 1]); q.rotation.set(0, 0, 0); q.scale.setScalar(k); q.updateMatrix(); o.tail.setMatrixAt(i, q.matrix); }
    o.tail.count = e.dead ? 0 : n; o.tail.instanceMatrix.needsUpdate = true;
  }

  sync_race(s, dt, t) {
    const K = this.K, b = M.itemBox();
    this.pool('box', K.boxes.map((p, i) => ({ ...p, id: i, off: s.box[i] })).filter(p => !p.off), () => { const m = new T.Mesh(b.geo, b.mat); m.castShadow = true; return m; }, (m, p) => { m.position.set(p.x, 0.52 + Math.sin(t * 3 + p.id) * 0.06, p.z); m.rotation.set(0.3, t * 1.6 + p.id, 0.2); });
    this.pool('coin', K.coins.map((p, i) => ({ ...p, id: i, off: s.coin[i] })).filter(p => !p.off), () => M.mesh(M.once('coin', M.coin)), (m, p) => { m.position.set(p.x, 0.4, p.z); m.rotation.y = t * 3 + p.id; });
    this.pool('haz', s.haz, h => M.mesh(M.once(h.k, h.k === 'muz' ? M.banana : M.rocket)), (m, h) => { m.position.set(h.x, h.k === 'muz' ? 0.08 : 0.35, h.z); m.rotation.y = h.h; if (h.k === 'roket') { m.rotation.z = t * 8; if (Math.random() < 0.8) this.sparks.burst(h.x, 0.35, h.z, ['#ff7a1a', '#fff1b0'], 1, 0.7, 0.8); } });
  }
  sync_collect(s, dt, t) {
    this.pool('it', s.items, i => M.mesh(M.once('it' + i.k, { y: () => M.star('#ffd23c'), a: () => M.star('#ff8a1f', 1.5), b: M.bomb }[i.k])), (m, i) => { m.position.set(i.x, 0.55 + Math.sin(t * 3 + i.id) * 0.08, i.z); m.rotation.y = i.k === 'b' ? 0 : t * 2 + i.id; m.scale.setScalar(i.k === 'b' ? 1 + Math.sin(t * 9) * 0.06 : 1); });
  }
  sync_tank(s, dt, t) {
    const sh = M.once('shell', () => M.fuse([M.part(M.ball(0.14, 12), '#ffd23c', [0, 0, 0], [0, 0, 0], [1, 1, 1.7])]));
    this.pool('shot', s.shots, () => M.mesh(sh, M.once('shellM', () => new T.MeshBasicMaterial({ vertexColors: true }))), (m, b) => { m.position.set(b.x, 0.45, b.z); m.rotation.y = b.h; });
    this.pool('pow', s.pow, p => M.mesh(M.once('pw' + p.k, p.k === 'can' ? M.heart : M.triple)), (m, p) => { m.position.set(p.x, 0.7 + Math.sin(t * 3) * 0.08, p.z); m.rotation.y = t * 2; m.scale.setScalar(1.15); });
  }
  sync_sumo(s, dt) { this.discS = (this.discS || 1) + ((s.R + 0.25) / this.discR - (this.discS || 1)) * Math.min(1, dt * 6); this.disc.scale.set(this.discS, 1, this.discS); }
  sync_snake(s, dt, t) { this.pool('food', s.food, () => M.mesh(M.once('food', M.food)), (m, f) => { m.position.set(f.x, 0.25 + Math.sin(t * 4 + f.id) * 0.05, f.z); m.scale.setScalar(f.big ? 0.8 : 1.15); }); }
  sync_fps(s, dt, t) {
    this.pool('orb', s.orbs, () => { const m = new T.Mesh(M.once('orbG', () => M.ball(0.34, 14)), M.once('orbM', () => new T.MeshBasicMaterial({ color: '#ff5a2e' }))); const h = new T.Mesh(m.geometry, M.once('orbH', () => new T.MeshBasicMaterial({ color: '#ffb04a', transparent: true, opacity: 0.35, depthWrite: false }))); h.scale.setScalar(1.8); m.add(h); return m; }, (m, o) => { m.position.set(o.x, o.y, o.z); m.children[0].scale.setScalar(1.7 + Math.sin(t * 20) * 0.3); });
    const me = s.ents.find(e => e.id === this.me);
    this.kick = Math.max(0, this.kick - dt * 7); this.flash.visible = this.kick > 0.62;
    const p = this.stage.h > this.stage.w, rl = me?.rl ? Math.sin(Math.min(1, me.rl / 1.3) * Math.PI) : 0, z = -1.35, half = Math.tan(T.MathUtils.degToRad(this.stage.cam.fov) / 2) * -z;
    this.gunRig.visible = this.armed && !!me && !me.dead;
    this.gunRig.position.set(half * this.stage.cam.aspect * (p ? 0.42 : 0.3), -half * (p ? 0.4 : 0.55) - rl * 0.4, z + this.kick * 0.14); this.gunRig.rotation.set(this.kick * 0.18 - rl * 0.7, 0.1, 0); this.gunRig.scale.setScalar(p ? 0.42 : 0.62);
  }

  beam(a, b, color, w = 0.05) {
    const L = a.distanceTo(b), m = new T.Mesh(new T.CylinderGeometry(w, w, L, 6, 1, true).rotateX(HP), new T.MeshBasicMaterial({ color, transparent: true, depthWrite: false }));
    m.position.copy(a).lerp(b, 0.5); m.lookAt(b); this.root.add(m); this.beams.push({ m, t: 0.12, T: 0.12 });
  }

  /** Oyun olaylarının görsel karşılığı. */
  event(k, d) {
    const S = this.sparks, st = this.stage, o = this.ents.get(d.id), mine = d.id === this.me;
    const col = o?.c.color || '#fff';
    if (k === 'coin') S.burst(d.x, 0.5, d.z, '#ffd23c', 7, 2.4, 0.8);
    if (k === 'pick') S.burst(d.x, 0.5, d.z, d.k === 'b' ? ['#1a2238', '#ff7a1a'] : '#ffd23c', d.k === 'b' ? 26 : 9, d.k === 'b' ? 5 : 2.8);
    if (k === 'box') { S.burst(d.x, 0.5, d.z, ['#ff5a43', '#ffb81c', '#35c26b', '#2a9df4'], 14, 3.4); }
    if (k === 'eat') S.burst(d.x, 0.3, d.z, '#f0442e', 6, 2);
    if (k === 'power') S.burst(d.x, 0.7, d.z, '#7ef0a0', 14, 3);
    if (k === 'crash') { S.burst(d.x, 0.35, d.z, ['#ffd84a', '#fff'], Math.min(16, 4 + d.v * 3 | 0), 3); if (d.ids.includes(this.me)) st.shake = 0.12; for (const i of d.ids) { const q = this.ents.get(i); if (q && d.v > 2.5) q.hop = 1; } }
    if (k === 'boost' || k === 'dash') { S.burst(d.x, 0.2, d.z, ['#ff7a1a', '#ffd84a'], 12, 2.6); }
    if (k === 'spin' || k === 'steal') { if (o) o.hop = 1; S.burst(d.x, 0.5, d.z, ['#ffd23c', '#fff'], 14, 3.6); if (mine) st.shake = 0.3; }
    if (k === 'shield') S.burst(d.x, 0.5, d.z, '#5fd4ff', 22, 4);
    if (k === 'fire' && o) { o.flash = 1; S.burst(d.x + Math.sin(o.h) * 0.75, 0.45, d.z + Math.cos(o.h) * 0.75, ['#ffe27a', '#ff7a1a'], 5, 1.4, 0.7); }
    if (k === 'puff') S.burst(d.x, 0.4, d.z, '#d9c7a5', 5, 1.6);
    if (k === 'hit') { S.burst(d.x, 0.5, d.z, ['#fff', col], 9, 3); if (mine) st.shake = 0.18; }
    if (k === 'die' || (k === 'kill' && this.game === 'tank')) { S.burst(d.x, 0.5, d.z, [col, '#ff7a1a', '#1a2238', '#ffd84a'], 42, 6, 1.5); st.shake = mine ? 0.45 : 0.15; }
    if (k === 'fall') S.burst(d.x, 0.2, d.z, [col, '#fff3dc'], 20, 4);
    if (k === 'finish') S.burst(o?.x || 0, 1, o?.z || 0, ['#ff5a43', '#ffb81c', '#35c26b', '#2a9df4', '#fff'], 60, 6, 1.2);
    if (this.game === 'fps') {
      if (k === 'shot') {
        const dir = V(...d.d), end = V(d.x, d.y, d.z).addScaledVector(dir, Math.min(d.l, 60));
        let from = V(d.x, d.y, d.z);
        if (mine) { this.kick = 1; from = this.root.worldToLocal(this.flash.getWorldPosition(V())); } else from.y -= 1.8;
        this.beam(from, end, mine ? '#ffe27a' : col, 0.07);
      }
      if (k === 'hurt') { S.burst(d.x, d.y, d.z, ['#ffe27a', '#ff7a1a'], 9, 4, 2); if (mine) st.shake = 0.4; }
      if (k === 'kill') S.burst(d.x, d.y, d.z, [col, '#ff7a1a', '#ffe27a', '#1a2238'], 46, 9, 3);
    }
  }

  /** Kamerasız oynanışta bakış. */
  camera(dt, look) {
    const cam = this.stage.cam, me = this.ents.get(this.me), g = this.game; this.stage.lens(g === 'fps' ? 62 : 52);
    if (g === 'fps' && look) { cam.position.set(look.x, look.y, look.z); cam.quaternion.setFromEuler(new T.Euler(look.p, look.h, 0, 'YXZ')); return; }
    const C = this._cam ||= { p: null, l: V(0, 0, 0), h: me?.h || 0 }, tall = this.stage.h > this.stage.w;
    let p, l;
    if (g === 'race' && me) { C.h = wrap(C.h + wrap(me.h - C.h) * (1 - Math.exp(-dt * 5))); const s = Math.sin(C.h), c = Math.cos(C.h), b = tall ? 4.6 : 3.7; p = V(me.x - s * b, tall ? 3 : 2.2, me.z - c * b); l = V(me.x + s * 2.4, 0.5, me.z + c * 2.4); }
    else { const f = me || { x: 0, z: 0 }, q = tall ? 0.62 : 0.3; p = V(f.x * q, tall ? 14.5 : 11, f.z * q + (tall ? 10.5 : 9.5)); l = V(f.x * q, 0, f.z * q + (tall ? 0.2 : 0.8)); }
    const k = 1 - Math.exp(-dt * 9);
    if (!C.p) { C.p = p; C.l.copy(l); } else { C.p.lerp(p, k); C.l.lerp(l, k); }
    cam.position.copy(C.p); cam.lookAt(C.l);
  }
  /** Ana ekrandaki tanıtım çekimi. */
  orbit(dt) { const cam = this.stage.cam, a = this.t * 0.09 + 0.6, tall = this.stage.h > this.stage.w; this.stage.lens(40); cam.position.set(Math.sin(a) * (tall ? 25 : 19), tall ? 21 : 13, Math.cos(a) * (tall ? 25 : 19)); cam.lookAt(tall ? 0 : 0, tall ? -5.5 : -0.5, 0); }
}
