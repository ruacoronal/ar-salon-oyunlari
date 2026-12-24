// Çizim yüzeyi. Kamera videosu ile 3B sahne aynı "kapla" ölçeğini paylaşır; bu yüzden asla kaymazlar.
import * as T from '../../vendor/three.min.js';

export const LIFT = 0.55;             // diorama kalınlığı: yüzey kâğıdın bu kadar üstünde

export class Stage {
  constructor(canvas, video) {
    this.canvas = canvas; this.video = video;
    this.r = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
    this.r.setClearColor(0, 0);
    this.r.shadowMap.enabled = true; this.r.shadowMap.type = T.PCFShadowMap;
    this.scene = new T.Scene();
    this.cam = new T.PerspectiveCamera(60, 1, 0.25, 1400);
    this.scene.add(this.cam);
    this.scene.add(new T.HemisphereLight('#fff8ec', '#8fa6c9', 1.9));
    const sun = this.sun = new T.DirectionalLight('#fff1d6', 2.4);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); this.scene.add(sun, sun.target); this.shadow(27);
    this.root = new T.Group(); this.scene.add(this.root);
    this.ar = false; this.shake = 0; this.dpr = Math.min(devicePixelRatio || 1, 2); this._slow = 0;
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement);
    this.resize();
  }

  resize() {
    const p = this.canvas.parentElement, w = p.clientWidth, h = p.clientHeight;
    if (!w || !h) return;
    this.w = w; this.h = h; const x = document.getElementById('xr'), q = Math.min(devicePixelRatio || 1, 2); x.width = Math.round(w * q); x.height = Math.round(h * q);
    this.r.setPixelRatio(this.dpr); this.r.setSize(w, h, false);
    this.cam.aspect = w / h; this._lens = null;
  }

  /** Gölge haritasının kapladığı yarı genişlik. */
  shadow(r, x = 0, z = 0) {
    const s = this.sun, k = r / 14; s.position.set(x - 9 * k, 20 * k, z + 8 * k); s.target.position.set(x, 0, z);
    Object.assign(s.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 0.5 * k, far: 55 * k }); s.shadow.camera.updateProjectionMatrix(); s.shadow.bias = -0.0005; s.shadow.normalBias = 0.03 * k;
  }

  quality(high) { this.high = high; this.dpr = Math.min(devicePixelRatio || 1, high ? 2 : 1.25); this.r.shadowMap.enabled = high; this.scene.traverse(o => { if (o.material) for (const m of [].concat(o.material)) m.needsUpdate = true; }); this.resize(); }
  /** Dürbün: kamera görüntüsü ile 3B sahne birlikte büyür, hiza bozulmaz. */
  zoom(k) { if (k === this._zoom) return; this._zoom = k; this.canvas.parentElement.style.transform = k === 1 ? '' : `scale(${k.toFixed(3)})`; }

  setAR(on) {
    this.ar = on; this._lens = null;
    this.video.classList.toggle('on', on && !this.engine);
  }

  /** Videonun ekranı kaplarken uğradığı ölçekten üç boyutlu görüş açısını türetir. */
  lens(fov3d = 58, size, focal) {
    const [vw, vh] = size || [0, 0];
    const key = this.ar ? `${vw}x${vh}x${focal}` : fov3d;
    if (key === this._lens) return;
    this._lens = key;
    if (this.ar && vw) { this.fpx = focal * Math.max(vw, vh) * Math.max(this.w / vw, this.h / vh); this.cam.fov = T.MathUtils.radToDeg(2 * Math.atan(this.h / 2 / this.fpx)); }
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
