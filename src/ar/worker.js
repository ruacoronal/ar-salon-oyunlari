import { Detector, rgbaToGray } from './detector.js';
import { FloorTracker } from './floor.js';

const det = new Detector(), floor = new FloorTracker();
let canvas, ctx, gray;

self.onmessage = ({ data }) => {
  if (data.reset) { floor.reset(); return; }
  const { id, w, h, q, xp } = data;
  let g = data.gray;
  if (!g) {
    let rgba = data.rgba;
    if (data.bitmap) {
      if (!canvas || canvas.width !== w || canvas.height !== h) { canvas = new OffscreenCanvas(w, h); ctx = canvas.getContext('2d', { willReadFrequently: true }); }
      ctx.drawImage(data.bitmap, 0, 0, w, h); data.bitmap.close();
      rgba = ctx.getImageData(0, 0, w, h).data;
    }
    g = gray = rgbaToGray(rgba, gray);
  }
  if (data.focal && Math.abs(data.focal - floor.focal) > 0.004) { floor.reset(); floor.focal = data.focal; }
  if (floor.w && (floor.w !== w || floor.h !== h)) floor.reset();       // telefon yan çevrildi
  const m = det.detect(g, w, h), r = floor.track(g, w, h, m && m.corners, q, xp);
  self.postMessage({ id, src: r.src, n: r.n, map: r.pts, flat: r.flat, tilt: r.tilt, R: r.R, t: r.t, scale: floor.scale || 0, psi: floor.psi, seen: !!m });
};
