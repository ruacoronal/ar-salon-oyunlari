import { Detector, rgbaToGray } from './detector.js';
import { solvePose } from './pose.js';

const det = new Detector();
let canvas, ctx, gray, prev = null, misses = 0;

self.onmessage = ({ data }) => {
  const { id, w, h } = data;
  let rgba = data.rgba;
  if (data.bitmap) {
    if (!canvas || canvas.width !== w || canvas.height !== h) {
      canvas = new OffscreenCanvas(w, h);
      ctx = canvas.getContext('2d', { willReadFrequently: true });
    }
    ctx.drawImage(data.bitmap, 0, 0, w, h);
    data.bitmap.close();
    rgba = ctx.getImageData(0, 0, w, h).data;
  }
  gray = rgbaToGray(rgba, gray);
  const m = det.detect(gray, w, h);
  let pose = m && solvePose(m.corners, w, h, prev);
  if (pose && pose.err > Math.max(w, h) * 0.012) pose = null;
  if (pose) { prev = pose; misses = 0; } else if (++misses > 15) prev = null;
  self.postMessage({ id, pose: pose && { R: pose.R, t: pose.t }, corners: m && m.corners, score: m ? m.score : 0 });
};
