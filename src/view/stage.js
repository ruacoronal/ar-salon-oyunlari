// Çizim yüzeyi. Kamera videosu ile 3B sahne aynı "kapla" ölçeğini paylaşır; bu yüzden asla kaymazlar.
import * as T from '../../vendor/three.min.js';
import { FOCAL } from '../ar/pose.js';

export const LIFT = 0.55;            // diorama kalınlığı: yüzey kâğıdın bu kadar üstünde

export class Stage {
  constructor(canvas, video) {
    this.canvas = canvas; this.video = video;
    this.r = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
    this.r.setClearColor(0, 0);
    this.r.shadowMap.enabled = true; this.r.shadowMap.type = T.PCFShadowMap;
    this.scene = new T.Scene();
    this.cam = new T.PerspectiveCamera(60, 1, 0.25, 400);
    this.scene.add(this.cam);
    this.scene.add(new T.HemisphereLight('#fff8ec', '#8fa6c9', 1.9));
    const sun = this.sun = new T.DirectionalLight('#fff1d6', 2.4);
    sun.position.set(-9, 20, 8); sun.castShadow = true; sun.shadow.mapSize.set(1536, 1536); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
    Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 50 });
    this.scene.add(sun);
    this.root = new T.Group(); this.scene.add(this.root);
    this.ar = false; this.shake = 0; this.dpr = Math.min(devicePixelRatio || 1, 2); this._slow = 0;
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement);
    this.resize();
  }

  resize() {
    const p = this.canvas.parentElement, w = p.clientWidth, h = p.clientHeight;
    if (!w || !h) return;
    this.w = w; this.h = h;
    this.r.setPixelRatio(this.dpr); this.r.setSize(w, h, false);
    this.cam.aspect = w / h; this._lens = null;
  }

  setAR(on) {
    this.ar = on; this._lens = null;
    this.video.classList.toggle('on', on);
    this.root.position.y = on ? LIFT : 0;
  }

  /** Videonun ekranı kaplarken uğradığı ölçekten üç boyutlu görüş açısını türetir. */
  lens(fov3d = 58) {
    const vw = this.video.videoWidth, vh = this.video.videoHeight;
    const key = this.ar ? `${vw}x${vh}` : fov3d;
    if (key === this._lens) return;
    this._lens = key;
    if (this.ar && vw) { const f = FOCAL * Math.max(vw, vh) * Math.max(this.w / vw, this.h / vh); this.cam.fov = T.MathUtils.radToDeg(2 * Math.atan(this.h / 2 / f)); }
    else this.cam.fov = this.w < this.h ? fov3d + 12 : fov3d;
    this.cam.updateProjectionMatrix();
  }

  render(dt) {
    // Telefon zorlanıyorsa çözünürlüğü kademeli düşür: akıcılık netlikten önce gelir.
    this._slow = dt > 1 / 38 ? this._slow + 1 : Math.max(0, this._slow - 0.5);
    if (this._slow > 70 && this.dpr > 1) { this.dpr = Math.max(1, this.dpr - 0.25); this._slow = 0; this.resize(); }
    if (this.shake > 0.001 && !this.ar) { this.cam.position.x += (Math.random() - 0.5) * this.shake; this.cam.position.y += (Math.random() - 0.5) * this.shake; }
    this.shake *= Math.exp(-dt * 7);
    this.r.render(this.scene, this.cam);
  }
}

const COUNT = 260;
/** Tek ağda toplanan parçacıklar. */
export class Sparks {
  constructor(root) {
    this.m = new T.InstancedMesh(new T.BoxGeometry(0.12, 0.12, 0.12), new T.MeshBasicMaterial(), COUNT);
    this.m.frustumCulled = false; this.m.count = 0; root.add(this.m); this.p = []; this.o = new T.Object3D(); this.c = new T.Color();
  }
  burst(x, y, z, color, n = 10, v = 3, size = 1) {
    for (let i = 0; i < n && this.p.length < COUNT; i++) {
      const a = Math.random() * 6.283, u = Math.random();
      this.p.push({ x, y, z, vx: Math.cos(a) * v * u, vy: v * (0.4 + Math.random() * 0.8), vz: Math.sin(a) * v * u, t: 0.45 + Math.random() * 0.4, s: size * (0.6 + Math.random() * 0.8), c: Array.isArray(color) ? color[i % color.length] : color });
    }
  }
  update(dt) {
    this.p = this.p.filter(p => (p.t -= dt) > 0);
    this.p.forEach((p, i) => {
      p.vy -= 9 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < 0.05 && p.vy < 0 && p.y > -0.3) { p.y = 0.05; p.vy *= -0.4; }
      this.o.position.set(p.x, p.y, p.z); this.o.rotation.set(p.t * 9, p.t * 7, 0); this.o.scale.setScalar(p.s * Math.min(1, p.t * 4)); this.o.updateMatrix();
      this.m.setMatrixAt(i, this.o.matrix); this.m.setColorAt(i, this.c.set(p.c));
    });
    this.m.count = this.p.length; this.m.instanceMatrix.needsUpdate = true; if (this.m.instanceColor) this.m.instanceColor.needsUpdate = true;
  }
}
