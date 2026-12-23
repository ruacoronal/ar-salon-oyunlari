// Zemin dizini: işaretçiye göre 50 cm'lik kareler. Satır harf, sütun numara; işaretçi hep aynı köşede durur.
import * as T from '../../vendor/three.min.js';
import { canvasTexture } from './models.js';

export class FloorGrid {
  constructor(stage) {
    const N = 16, S = 2048, q = S / N, map = canvasTexture(S, S, c => {
      c.translate(S / 2, S / 2);
      for (let r = 0; r < N; r++) for (let k = 0; k < N; k++) {
        const x = (k - N / 2) * q, y = (r - N / 2) * q, d = Math.hypot(x + q / 2, y + q / 2) / (S / 2), a = Math.max(0, 1 - d); if (a <= 0) continue;
        c.globalAlpha = a; c.strokeStyle = '#7ff0ff'; c.lineWidth = 3; c.strokeRect(x, y, q, q); if ((r + k) % 2) { c.fillStyle = 'rgba(80,220,255,.13)'; c.fillRect(x, y, q, q); }
        c.fillStyle = '#fff'; c.font = '600 34px Fredoka, sans-serif'; c.fillText('ABCDEFGHIJKLMNOP'[r] + (k + 1), x + 12, y + 42);
      }
      c.globalAlpha = 1; for (const [x, y, col, t] of [[1, 0, '#ff5a43', 'X'], [0, 1, '#5b9bff', 'Z']]) { c.strokeStyle = c.fillStyle = col; c.lineWidth = 9; c.beginPath(); c.moveTo(0, 0); c.lineTo(x * 230, y * 230); c.stroke(); c.font = '700 52px Fredoka, sans-serif'; c.fillText(t, x * 240 + 6, y * 262 + 20); }
    });
    this.m = new T.Mesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false })); this.m.renderOrder = -1; this.m.visible = false; stage.scene.add(this.m);
    this.N = N;
  }
  /** unit: bir oyun biriminin santimetresi */
  show(on, unit) { this.m.visible = on; if (on) { this.m.scale.setScalar(this.N * 50 / unit); this.m.position.y = 0.01; } }
  static cell(xcm, zcm) { const k = Math.floor(xcm / 50) + 8, r = Math.floor(zcm / 50) + 8; return r >= 0 && r < 16 && k >= 0 && k < 16 ? 'ABCDEFGHIJKLMNOP'[r] + (k + 1) : '–'; }
}
