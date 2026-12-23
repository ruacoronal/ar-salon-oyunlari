// Arka kamerayı açar, kareleri worker'a yollar ve yumuşatılmış kamera pozunu tutar.
// İşaretçi kadrajdan çıkınca telefonun jiroskobuyla yön takibine devam eder.
import { Vector3, Quaternion, Matrix4, Euler, MathUtils } from '../../vendor/three.min.js';

const DETECT_LONG = 960;   // algılama karesinin uzun kenarı
const flip = new Quaternion(1, 0, 0, 0);            // OpenCV kamera ekseni -> three (x ekseninde 180°)
const tilt = new Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2);

export class CameraError extends Error {
  constructor(name) { super(name); this.name = name; }
}

export class Tracker {
  constructor(video) {
    this.video = video;
    this.pos = new Vector3(0, 6, 6);      // işaretçi uzayında kamera (birim: işaretçi kenarı)
    this.quat = new Quaternion();
    this.state = 'off';                    // off | search | track | hold
    this.lostFor = 0;
    this.stats = { frames: 0, hits: 0, ms: 0 };
    this._t = new Vector3(); this._q = new Quaternion();       // işaretçi -> kamera, yumuşatılmış
    this._tt = new Vector3(); this._tq = new Quaternion();     // son ölçüm
    this._gyro = null; this._gyroOffset = new Quaternion();
    this._hits = 0; this._misses = 0; this._busy = false; this._id = 0;
    this._onOrient = e => {
      if (e.alpha == null || e.beta == null) return;
      const r = MathUtils.degToRad, scr = r(screen.orientation?.angle ?? window.orientation ?? 0);
      (this._gyro ||= new Quaternion())
        .setFromEuler(new Euler(r(e.beta), r(e.alpha), -r(e.gamma), 'YXZ'))
        .multiply(tilt).multiply(new Quaternion(0, 0, Math.sin(-scr / 2), Math.cos(-scr / 2)));
    };
    document.addEventListener('visibilitychange', () => { if (!document.hidden && this.stream) this.resume(); });
  }

  /** iOS sensör izni yalnızca dokunma olayı içinde istenebilir. */
  static async askMotion() {
    const D = window.DeviceOrientationEvent;
    if (D?.requestPermission) { try { await D.requestPermission(); } catch { /* izin verilmezse yalnız işaretçiyle devam */ } }
  }

  async start() {
    if (this.stream) return this.resume();
    if (!window.isSecureContext) throw new CameraError('Insecure');
    if (!navigator.mediaDevices?.getUserMedia) throw new CameraError('Unsupported');
    this.stream = await this._open();
    this.video.srcObject = this.stream;
    await this.video.play();
    const track = this.stream.getVideoTracks()[0];
    const caps = track.getCapabilities?.() || {};
    if (caps.focusMode?.includes('continuous')) track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
    window.addEventListener('deviceorientation', this._onOrient);
    this.state = 'search';
    this._startWorker();
    this._pump();
  }

  async _open() {
    const size = { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 }, resizeMode: { ideal: 'none' } };   // kırpma, görüş açısını bozar
    const tries = [{ ...size, facingMode: { exact: 'environment' } }, { ...size, facingMode: { ideal: 'environment' } }, true];
    let last;
    for (const video of tries) {
      try { return await navigator.mediaDevices.getUserMedia({ video, audio: false }); } catch (e) {
        last = e;
        if (e.name === 'NotAllowedError' || e.name === 'SecurityError' || e.name === 'NotReadableError') break;
      }
    }
    throw new CameraError(last.name);
  }

  // Sekmeye dönünce bazı telefonlar kamera akışını kapatmış oluyor.
  async resume() {
    if (this.stream.getVideoTracks()[0].readyState === 'ended') { this.stop(); return this.start(); }
    if (this.video.paused) await this.video.play().catch(() => {});
  }

  stop() {
    this.stream?.getTracks().forEach(t => t.stop());
    this.stream = null; this.video.srcObject = null; this.state = 'off';
    window.removeEventListener('deviceorientation', this._onOrient);
    this._worker?.terminate(); this._worker = null; this._busy = false; this._hits = 0; this._gyro = null;
    this._run = null;
  }

  _startWorker() {
    this._worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    this._worker.onmessage = ({ data }) => this._onResult(data);
    this._worker.onerror = e => { this.workerError = e.message || 'worker'; this._busy = false; };
    // Safari'nin eski sürümlerinde worker içinde 2B tuval yok; o zaman kareyi burada küçült.
    try { this._offscreen = !!new OffscreenCanvas(1, 1).getContext('2d'); } catch { this._offscreen = false; }
  }

  _pump() {
    const run = this._run = {}, v = this.video;
    const next = () => { if (this._run === run) (v.requestVideoFrameCallback ? v.requestVideoFrameCallback(tick) : requestAnimationFrame(tick)); };
    const tick = () => { if (this._run !== run) return; this._grab(); next(); };
    next();
  }

  async _grab() {
    const v = this.video, vw = v.videoWidth, vh = v.videoHeight, worker = this._worker;
    if (this._busy || !vw || !worker) return;
    this._busy = true;
    const s = Math.min(1, DETECT_LONG / Math.max(vw, vh)), w = Math.round(vw * s), h = Math.round(vh * s);
    this._sent = performance.now();
    const msg = { id: ++this._id, w, h };
    try {
      if (this._offscreen) {
        msg.bitmap = await createImageBitmap(v);
        worker.postMessage(msg, [msg.bitmap]);
      } else {
        const c = this._canvas ||= document.createElement('canvas');
        if (c.width !== w || c.height !== h) { c.width = w; c.height = h; this._ctx = c.getContext('2d', { willReadFrequently: true }); }
        this._ctx.drawImage(v, 0, 0, w, h);
        msg.rgba = this._ctx.getImageData(0, 0, w, h).data;
        worker.postMessage(msg, [msg.rgba.buffer]);
      }
    } catch { this._busy = false; }
  }

  _onResult({ pose, score }) {
    this._busy = false;
    this.stats.frames++; this.stats.ms = performance.now() - this._sent; this.score = score;
    if (!pose) { this._misses++; if (this._misses > 4) this._hits = 0; return; }
    this._misses = 0; this._hits++; this.stats.hits++;
    const { R, t } = pose;
    this._tt.fromArray(t);
    this._tq.setFromRotationMatrix(new Matrix4().set(...R[0], 0, ...R[1], 0, ...R[2], 0, 0, 0, 0, 1));
    this._seenAt = performance.now(); this._fresh = true;
    if (this._hits < 2) return;           // tek karelik yanlış algılamayı yok say
    if (this.state !== 'track') {
      if (this.state === 'search') { this._t.copy(this._tt); this._q.copy(this._tq); } else this._fromWorld();
      this.state = 'track';
    }
  }

  // Tutma modundan dönerken görüntü sıçramasın diye yumuşatıcıyı mevcut pozdan başlat.
  _fromWorld() {
    const inv = this.quat.clone().multiply(flip).invert();
    this._q.copy(inv); this._t.copy(this.pos).negate().applyQuaternion(inv);
  }

  update(dt) {
    if (this.state === 'off' || this.state === 'search') return;
    this.lostFor = (performance.now() - this._seenAt) / 1000;
    if (this.state === 'track') {
      // Küçük farkları güçlü, gerçek hareketi zayıf yumuşat: hem titremez hem geciktirmez.
      const d = this._t.distanceTo(this._tt) / Math.max(1, this._tt.z), a = this._q.angleTo(this._tq);
      const kt = 1 - Math.exp(-dt * (10 + 50 * Math.min(1, d / 0.03))), kq = 1 - Math.exp(-dt * (7 + 45 * Math.min(1, a / 0.09)));
      this._t.lerp(this._tt, kt); this._q.slerp(this._tq, kq);
      const inv = this._q.clone().invert();
      this.pos.copy(this._t).negate().applyQuaternion(inv);
      this.quat.copy(inv).multiply(flip);
      // Yalnızca taze ölçümle: ölçüm gelmezken güncellemek, telefonun dönüşünü referansa yutturur.
      if (this._gyro && this._fresh) {
        const off = this.quat.clone().multiply(this._gyro.clone().invert());
        if (this._gyroSet) this._gyroOffset.slerp(off, 0.15); else { this._gyroOffset.copy(off); this._gyroSet = true; }
      }
      // Yavaş cihazda ölçüm seyrek gelir; yalnızca gerçekten kaçırınca ya da sonuç kesilince tutmaya geç.
      if ((this._misses > 2 && this.lostFor > 0.2) || this.lostFor > Math.max(0.35, this.stats.ms * 0.003)) this.state = 'hold';
      this._fresh = false;
    } else if (this._gyro && this._gyroSet) {
      this.quat.slerp(this._gyroOffset.clone().multiply(this._gyro), 1 - Math.exp(-dt * 30));
    }
  }

  get hasGyro() { return !!(this._gyro && this._gyroSet); }
  /** Sahne şu an güvenilir biçimde çizilebilir mi? */
  get locked() { return this.state === 'track' || (this.state === 'hold' && (this.hasGyro || this.lostFor < 0.8)); }
}
