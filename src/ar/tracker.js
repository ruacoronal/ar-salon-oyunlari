// Telefonun odadaki yeri. İki kaynaktan beslenir:
//  - Dünya motoru (8th Wall): kamera + sensörle her karede hareket. Yüklenemezse tarayıcının jiroskobu.
//  - worker.js: işaretçi ve zemin haritası; hareketin kaymasını düzeltir, dünyayı zemindeki kâğıda bağlar.
import { Vector3, Quaternion, Matrix4, Euler, MathUtils } from '../../vendor/three.min.js';
import { FOCAL } from './pose.js';

const DETECT_LONG = 840;
const ENGINE = { src: 'https://cdn.jsdelivr.net/npm/@8thwall/engine-binary@1.0.0/dist/xr.js', sri: 'sha384-sH8AXfEATN+EQxSgGL852nRJGeh567wcA55RkkDGgi0cWoE5Zh0Mi8c2bxsLZuya' };
const flip = new Quaternion(1, 0, 0, 0);            // OpenCV kamera ekseni -> three
const tilt = new Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2);
const yaw = a => new Quaternion(0, Math.sin(a / 2), 0, Math.cos(a / 2));
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

export class CameraError extends Error { constructor(name) { super(name); this.name = name; } }

let engineP;
function loadEngine() {
  return engineP ||= new Promise((ok, fail) => {
    if (window.XR8) return ok(window.XR8);
    const s = document.createElement('script'), t = setTimeout(() => fail(new Error('timeout')), 15000);
    addEventListener('xrloaded', () => { clearTimeout(t); ok(window.XR8); }, { once: true });
    s.src = ENGINE.src; s.integrity = ENGINE.sri; s.crossOrigin = 'anonymous'; s.async = true; s.dataset.preloadChunks = 'slam';
    s.onerror = () => { clearTimeout(t); fail(new Error('load')); };
    document.head.append(s);
  }).catch(e => { engineP = null; throw e; });
}

export class Tracker {
  constructor(video, canvas) {
    this.video = video; this.canvas = canvas;
    this.pos = new Vector3(0, 6, 6); this.quat = new Quaternion();      // işaretçi uzayında kamera, birim: işaretçi kenarı
    this.state = 'off';          // off | search | track | gyro
    this.src = 'none'; this.flat = true; this.tiltDeg = null; this.map = 0; this.lostFor = 0;
    this.focal = +localStorage.getItem('ar.focal') || FOCAL;
    this.stats = { frames: 0, hits: 0, ms: 0 };
    this.engine = false; this.onFrame = null;
    this._gyro = null; this._sent = new Map(); this._id = 0;
    this._onOrient = e => {
      if (e.alpha == null || e.beta == null) return;
      const r = MathUtils.degToRad, scr = r(screen.orientation?.angle ?? window.orientation ?? 0);
      (this._gyro ||= new Quaternion()).setFromEuler(new Euler(r(e.beta), r(e.alpha), -r(e.gamma), 'YXZ')).multiply(tilt).multiply(new Quaternion(0, 0, Math.sin(-scr / 2), Math.cos(-scr / 2)));
    };
    document.addEventListener('visibilitychange', () => { if (!document.hidden && this.state !== 'off') this._wake(); });
  }

  /** iOS sensör izni yalnızca dokunma olayı içinde istenebilir. */
  static async askMotion() {
    for (const D of [window.DeviceOrientationEvent, window.DeviceMotionEvent]) if (D?.requestPermission) { try { await D.requestPermission(); } catch { /* izin yoksa yalnız kamerayla devam */ } }
  }
  /** Motoru önceden indir ki kamera açılınca beklenmesin. */
  static preload() { loadEngine().catch(() => {}); }

  get size() { return this.engine ? this._vsize || [0, 0] : [this.video.videoWidth, this.video.videoHeight]; }
  get locked() { return this.state === 'track' || this.state === 'gyro'; }

  async start(useEngine = true) {
    if (this.state !== 'off') return;
    if (!window.isSecureContext) throw new CameraError('Insecure');
    if (!navigator.mediaDevices?.getUserMedia) throw new CameraError('Unsupported');
    const run = this._run = {};
    this.state = 'search'; this._fails = 0; this._startWorker();
    if (useEngine && this._offscreenOk !== false) {
      try {
        const XR8 = await loadEngine();
        if (this._run !== run) return;
        await this._runEngine(XR8, run); return;
      } catch (e) {
        if (this._run !== run) return;
        this.engineError = e.message; this._stopEngine();
        if (e instanceof CameraError) { this.stop(); throw e; }
      }
    }
    await this._runPlain(run);
  }

  stop() {
    this._run = null; this.state = 'off'; this.src = 'none';
    this._stopEngine();
    this.video.srcObject?.getTracks().forEach(t => t.stop()); this.video.srcObject = null;
    removeEventListener('deviceorientation', this._onOrient);
    this._worker?.terminate(); this._worker = null; this._busy = false; this._gyro = null; this._sent.clear(); this._fix = null;
  }
  async restart() { const e = this.engine; this.stop(); await this.start(e); }

  async _wake() {
    if (this.engine) { try { if (window.XR8.isPaused()) window.XR8.resume(); } catch { /* motor kendi toparlar */ } return; }
    const v = this.video; if (v.srcObject?.getVideoTracks()[0]?.readyState === 'ended') return this.restart().catch(() => {});
    if (v.paused) v.play().catch(() => {});
  }

  // ------------------------------------------------------------ dünya motoru
  _runEngine(XR8, run) {
    // Motorun varsayılan isteği 960x720'dir; daha net görüntü için kameradan yükseğini iste.
    const M = navigator.mediaDevices, real = M.getUserMedia; let camErr = null;
    M.getUserMedia = async c => {
      if (c?.video && typeof c.video === 'object') {
        for (const v of [{ width: { ideal: 1920 }, height: { ideal: 1440 } }, { width: { ideal: 1280 }, height: { ideal: 960 } }]) {
          try { return await real.call(M, { audio: false, video: { ...v, frameRate: { ideal: 30 }, resizeMode: { ideal: 'none' }, facingMode: c.video.facingMode || 'environment', ...(c.video.deviceId ? { deviceId: c.video.deviceId } : {}) } }); } catch (e) { camErr = e.name; if (e.name === 'NotAllowedError' || e.name === 'NotReadableError') throw e; }
        }
      }
      // Arka kamerayı kesin isteyemeyen cihazlar için son çare.
      return real.call(M, c).catch(() => real.call(M, { audio: false, video: { facingMode: { ideal: 'environment' } } }));
    };
    const restore = () => { M.getUserMedia = real; };
    return new Promise((ok, fail) => {
      let live = false; const wait = setTimeout(() => done(new Error('engine-timeout')), 20000);
      const done = e => { clearTimeout(wait); restore(); if (e) fail(e); else ok(); };
      const camera = n => new CameraError(n === 'NotAllowedError' || n === 'NotReadableError' || n === 'NotFoundError' ? n : camErr || 'NotAllowedError');
      this._vsize = null; this.canvas.classList.add('on');
      XR8.clearCameraPipelineModules();
      XR8.XrController.configure({ scale: 'responsive', enableLighting: false, enableWorldPoints: false });
      XR8.addCameraPipelineModules([
        XR8.GlTextureRenderer.pipelineModule(), XR8.CameraPixelArray.pipelineModule({ luminance: true, maxDimension: DETECT_LONG }), XR8.XrController.pipelineModule(),
        {
          name: 'salon',
          onStart: ({ videoWidth, videoHeight }) => { this._vsize = [videoWidth, videoHeight]; XR8.XrController.updateCameraProjectionMatrix({ origin: { x: 0, y: 2, z: 0 }, facing: { w: 1, x: 0, y: 0, z: 0 } }); },
          onVideoSizeChange: ({ videoWidth, videoHeight }) => { this._vsize = [videoWidth, videoHeight]; },
          onCameraStatusChange: ({ status, reason }) => { if (status === 'failed' && !live) done(camera(reason)); },
          onException: e => { if (!live) done(e?.type === 'permission' && e.permission === 'camera' ? camera('NotAllowedError') : new Error(e?.message || e?.permission || 'engine')); else this.engineError = String(e?.message || e?.type); },
          onUpdate: ({ processGpuResult, processCpuResult }) => {
            if (this._run !== run) return;
            const px = processGpuResult?.camerapixelarray, r = processCpuResult?.reality;
            if (r?.rotation && r.trackingReason !== 'INITIALIZING') { this._xr = { q: [r.rotation.x, r.rotation.y, r.rotation.z, r.rotation.w], p: [r.position.x, r.position.y, r.position.z] }; if (r.intrinsics) this._lens(r.intrinsics); }
            if (px?.pixels && this._xr && this._vsize) { if (!live) { live = true; this.engine = true; done(); } this._sendGray(px); }
          },
          onRender: () => { if (this._run === run && live) this.onFrame?.(performance.now()); },
        },
      ]);
      try { XR8.run({ canvas: this.canvas, allowedDevices: XR8.XrConfig.device().ANY, cameraConfig: { direction: XR8.XrConfig.camera().BACK }, sessionConfiguration: { disableXrTablet: true } }); } catch (e) { done(e); }
    });
  }
  _stopEngine() {
    this.canvas.classList.remove('on'); this._xr = null;
    if (window.XR8) { try { window.XR8.stop(); window.XR8.clearCameraPipelineModules(); } catch { /* başlamamış olabilir */ } }
    this.engine = false;
  }
  // Motor telefon modeline göre gerçek lens açısını bilir; onu her yerde kullan ve sakla.
  _lens(m) {
    const [vw, vh] = this.size, c = this.canvas; if (!vw || !c.width || !m[5]) return;
    const f = m[5] / 2 * c.height / Math.max(c.width / vw, c.height / vh) / Math.max(vw, vh);
    if (f > 0.5 && f < 1.3 && Math.abs(f - this.focal) > 0.003) { this.focal = f; localStorage.setItem('ar.focal', f.toFixed(4)); }
  }
  _sendGray({ pixels, rows, cols, rowBytes }) {
    if (this._busy || !this._worker) return;
    const g = new Uint8Array(cols * rows);
    if (rowBytes === cols) g.set(pixels.subarray(0, g.length)); else for (let y = 0; y < rows; y++) g.set(pixels.subarray(y * rowBytes, y * rowBytes + cols), y * cols);
    this._post({ gray: g, w: cols, h: rows, q: this._xr.q, xp: this._xr.p }, [g.buffer]);
  }

  // ------------------------------------------------------------ yalın kamera + jiroskop
  async _runPlain(run) {
    const v = this.video, stream = await this._open();
    if (this._run !== run) { stream.getTracks().forEach(t => t.stop()); return; }
    v.srcObject = stream; await v.play().catch(() => {});
    const track = stream.getVideoTracks()[0], caps = track.getCapabilities?.() || {};
    if (caps.focusMode?.includes('continuous')) track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
    addEventListener('deviceorientation', this._onOrient);
    try { this._offscreen = !!new OffscreenCanvas(1, 1).getContext('2d'); } catch { this._offscreen = false; }
    const next = () => { if (this._run === run) (v.requestVideoFrameCallback ? v.requestVideoFrameCallback(tick) : requestAnimationFrame(tick)); }, tick = () => { if (this._run !== run) return; this._grab(); next(); };
    next();
  }
  async _open() {
    const size = { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 }, resizeMode: { ideal: 'none' } };   // kırpma, görüş açısını bozar
    let last;
    for (const video of [{ ...size, facingMode: { exact: 'environment' } }, { ...size, facingMode: { ideal: 'environment' } }, true]) {
      try { return await navigator.mediaDevices.getUserMedia({ video, audio: false }); } catch (e) { last = e; if (/NotAllowed|Security|NotReadable/.test(e.name)) break; }
    }
    this.stop(); throw new CameraError(last.name);
  }
  async _grab() {
    const v = this.video, vw = v.videoWidth, vh = v.videoHeight;
    if (this._busy || !vw || !this._worker) return;
    this._busy = true;
    const s = Math.min(1, DETECT_LONG / Math.max(vw, vh)), msg = { w: Math.round(vw * s) & ~3, h: Math.round(vh * s) & ~3, q: this._gyro?.toArray() || null };
    try {
      if (this._offscreen) { msg.bitmap = await createImageBitmap(v); this._post(msg, [msg.bitmap]); return; }
      const c = this._cpu ||= document.createElement('canvas');
      if (c.width !== msg.w || c.height !== msg.h) { c.width = msg.w; c.height = msg.h; this._cx = c.getContext('2d', { willReadFrequently: true }); }
      this._cx.drawImage(v, 0, 0, msg.w, msg.h); msg.rgba = this._cx.getImageData(0, 0, msg.w, msg.h).data; this._post(msg, [msg.rgba.buffer]);
    } catch { this._busy = false; }
  }

  // ------------------------------------------------------------ worker
  _startWorker() {
    this._worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    this._worker.onmessage = ({ data }) => this._onResult(data);
    this._worker.onerror = e => { this.workerError = e.message || 'worker'; this._busy = false; };
  }
  _post(msg, transfer) { this._busy = true; msg.id = ++this._id; msg.focal = this.focal; this._sent.set(msg.id, { at: performance.now(), q: msg.q, p: msg.xp }); this._worker?.postMessage(msg, transfer); }

  _onResult(d) {
    this._busy = false;
    const s = this._sent.get(d.id); this._sent.delete(d.id); if (!s || this.state === 'off') return;
    const now = performance.now(), st = this.stats; st.frames++; st.ms += (now - s.at - st.ms) * 0.2; this.map = d.map; this.src = d.src; this.flat = d.flat; this.tiltDeg = d.tilt; this.points = d.n;
    if (d.src === 'marker') { st.hits++; this.markerAt = now; }
    if (!d.R || d.src === 'none') { if (this.state === 'track' && ++this._fails > 8) this.state = 'search'; return; }
    this._fails = 0; this._hits = (this._hits || 0) + 1;
    const inv = new Quaternion().setFromRotationMatrix(new Matrix4().set(...d.R[0], 0, ...d.R[1], 0, ...d.R[2], 0, 0, 0, 0, 1)).invert();
    const fix = { q: inv.clone().multiply(flip), p: new Vector3(...d.t).negate().applyQuaternion(inv), at: now };
    if (d.src !== 'gyro') this._seenAt = now;
    // Düzeltmeyi, kare gönderildiğindeki motor pozuna göre sakla; ekranda en güncel motor pozuyla birleşecek.
    if (s.p && d.psi != null && d.scale && d.flat) Object.assign(fix, { psi: d.psi, scale: d.scale, xp: s.p });
    this._fix = fix;
    if (this.state === 'search') { if (this._hits < 2) return; this._smooth = null; }
    this.state = d.src === 'gyro' ? 'gyro' : 'track';
  }

  update(dt) {
    const f = this._fix;
    if (!f || (this.state !== 'track' && this.state !== 'gyro')) return;
    this.lostFor = (performance.now() - this._seenAt) / 1000;
    if (f.xp && this._xr) {
      // Kare hızında motor hareketi + yavaşça sönen düzeltme: görüntüyle aynı anda, titremeden.
      const S = this._smooth?.eng ? this._smooth : null, off = new Vector3(...f.xp).applyQuaternion(yaw(-f.psi)).multiplyScalar(-f.scale).add(f.p);
      if (!S) this._smooth = { eng: true, psi: f.psi, scale: f.scale, off };
      else {
        const e = Math.abs(wrap(f.psi - S.psi)) * 30 + S.off.distanceTo(off) * 1.5, k = 1 - Math.exp(-dt * (3 + 14 * Math.min(1, e)));
        S.psi += wrap(f.psi - S.psi) * k; S.scale += (f.scale - S.scale) * k; S.off.lerp(off, k);
      }
      const s = this._smooth, q = new Quaternion(...this._xr.q);
      this.pos.set(...this._xr.p).applyQuaternion(yaw(-s.psi)).multiplyScalar(s.scale).add(s.off); this.quat.copy(yaw(-s.psi)).multiply(q);
      return;
    }
    if (!this._smooth || this._smooth.eng) { this._smooth = {}; this.pos.copy(f.p); this.quat.copy(f.q); return; }
    // Küçük farkları güçlü, gerçek hareketi zayıf yumuşat. İşaretçi-kamera uzayında: görüntüde hedef sabit kalır.
    const d = this.pos.distanceTo(f.p) / Math.max(2, f.p.y), a = this.quat.angleTo(f.q);
    this.pos.lerp(f.p, 1 - Math.exp(-dt * (9 + 50 * Math.min(1, d / 0.04)))); this.quat.slerp(f.q, 1 - Math.exp(-dt * (9 + 50 * Math.min(1, a / 0.05))));
  }
}
