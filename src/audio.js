// Bütün sesler WebAudio ile üretilir; indirilecek dosya yok.
let ctx, master, engine, noiseBuf;
export let muted = localStorage.getItem('ar.mute') === '1';

export function unlock() {
  if (!ctx) {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return;
    ctx = new C(); master = ctx.createGain(); master.gain.value = muted ? 0 : 0.5;
    const comp = ctx.createDynamicsCompressor(); master.connect(comp).connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.6, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
}
export function setMuted(v) { muted = v; localStorage.setItem('ar.mute', v ? '1' : '0'); if (master) master.gain.setTargetAtTime(v ? 0 : 0.5, ctx.currentTime, 0.02); }

function tone(f0, f1, dur, type = 'square', vol = 0.2, at = 0) {
  if (!ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.02);
}
function noise(dur, freq, vol = 0.3, q = 1) {
  if (!ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuf; f.type = 'bandpass'; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(freq * 0.3, t + dur); f.Q.value = q;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f).connect(g).connect(master); s.start(t); s.stop(t + dur);
}
const arp = (n, step = 0.07, type = 'triangle', vol = 0.22) => n.forEach((f, i) => tone(f, f, 0.16, type, vol, i * step));

// Dinleyiciye göre uzaklık ve yön: ayak sesinden düşmanın yeri anlaşılır.
const ear = { x: 0, z: 0, h: 0 };
export const listener = (x, z, h) => { ear.x = x; ear.z = z; ear.h = h; };
function place(at, reach = 260) {
  if (!ctx || ctx.state !== 'running') return null;
  if (!at) return { out: master, k: 1, end() {} };
  const dx = at.x - ear.x, dz = at.z - ear.z, d = Math.hypot(dx, dz), k = Math.max(0, 1 - d / reach) ** 1.6; if (k < 0.01) return null;
  const g = ctx.createGain(), p = ctx.createStereoPanner?.(), f = ctx.createBiquadFilter(); g.gain.value = k; f.type = 'lowpass'; f.frequency.value = 900 + 9000 * k;
  if (p) { p.pan.value = Math.max(-0.9, Math.min(0.9, (dx * Math.cos(ear.h) - dz * Math.sin(ear.h)) / (d || 1) * Math.min(1, d / 25))); f.connect(g).connect(p).connect(master); } else f.connect(g).connect(master);
  return { out: f, k };
}
function burst(o, dur, freq, vol, q = 0.7, end = 0.25, type = 'bandpass', at = 0) {
  if (!o) return; const t = ctx.currentTime + at, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = noiseBuf; s.playbackRate.value = 0.9 + Math.random() * 0.2; f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(Math.max(40, freq * end), t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); s.connect(f).connect(g).connect(o.out); s.start(t, Math.random() * 0.1); s.stop(t + dur + 0.02);
}
function thump(o, f0, f1, dur, vol, type = 'sine', at = 0) { if (!o) return; const t = ctx.currentTime + at, s = ctx.createOscillator(), g = ctx.createGain(); s.type = type; s.frequency.setValueAtTime(f0, t); s.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); s.connect(g).connect(o.out); s.start(t); s.stop(t + dur + 0.02); }
// [çıt, gövde frekansı, gövde süresi, kuyruk, ses]
const SHOT = { p9: [3200, 170, 0.1, 0.16, 0.5], deagle: [2100, 110, 0.18, 0.34, 0.85], mp5: [2800, 150, 0.08, 0.13, 0.42], pompali: [1300, 85, 0.24, 0.5, 0.95], ak: [1900, 105, 0.13, 0.28, 0.72], m4: [2500, 130, 0.11, 0.22, 0.6], awp: [1100, 62, 0.34, 0.75, 1.1] };

export const sfx = {
  gun: (w, at) => { const s = SHOT[w]; if (!s) return; const o = place(at, 480); burst(o, 0.045, s[0] * 1.6, s[4], 0.5, 0.6, 'highpass'); burst(o, s[2] * 1.3, s[0], s[4] * 0.9, 0.6, 0.22); thump(o, s[1] * 1.9, s[1] * 0.5, s[2], s[4] * 0.8); burst(o, s[3], 520, s[4] * 0.3, 0.4, 0.4, 'lowpass', 0.03); if (w === 'awp' || w === 'pompali') { burst(o, 0.05, 2600, 0.16, 3, 0.8, 'bandpass', 0.42); burst(o, 0.05, 2000, 0.16, 3, 0.8, 'bandpass', 0.58); } },
  slash: at => burst(place(at, 120), 0.16, 2600, 0.4, 1.2, 2.2), dry: () => burst(place(), 0.03, 3000, 0.25, 4),
  reload: at => { const o = place(at, 120); burst(o, 0.05, 1600, 0.25, 3, 0.7); burst(o, 0.06, 1100, 0.3, 3, 0.7, 'bandpass', 0.55); burst(o, 0.05, 2400, 0.3, 4, 0.8, 'bandpass', 1.1); burst(o, 0.05, 1900, 0.3, 4, 0.8, 'bandpass', 1.22); },
  draw: () => { const o = place(); burst(o, 0.05, 1800, 0.18, 3); burst(o, 0.04, 2600, 0.18, 4, 0.8, 'bandpass', 0.12); },
  step: (at, me) => { const o = place(at, 170); burst(o, 0.07, 420 + Math.random() * 160, me ? 0.07 : 0.5, 1, 0.4, 'lowpass'); },
  clink: at => thump(place(at, 150), 2400, 1500, 0.06, 0.12, 'triangle'),
  blast: (at, big, light) => { const o = place(at, big ? 1400 : 600); burst(o, light ? 0.3 : big ? 1.4 : 0.8, light ? 3000 : 700, 1.1, 0.4, 0.08, 'lowpass'); thump(o, big ? 70 : 95, 24, big ? 1.2 : 0.6, 1); burst(o, 0.08, 4000, 0.7, 0.5, 0.5, 'highpass'); },
  ring: () => thump(place(), 3300, 3250, 1.6, 0.09), head: () => { thump(place(), 2100, 1300, 0.09, 0.3, 'square'); thump(place(), 3100, 2700, 0.16, 0.14, 'triangle', 0.02); },
  cash: () => arp([1046, 1318, 1568], 0.05, 'square', 0.08), radio: () => { const o = place(); burst(o, 0.07, 1500, 0.2, 5); thump(o, 1250, 1250, 0.07, 0.09, 'square', 0.08); burst(o, 0.12, 1800, 0.12, 4, 0.9, 'bandpass', 0.18); },
  beep: (at, l = 20) => thump(place(at, 420), l < 6 ? 1500 : 1180, l < 6 ? 1500 : 1180, 0.07, 0.34, 'square'), alarm: () => { for (let i = 0; i < 3; i++) thump(place(), 880, 880, 0.12, 0.16, 'square', i * 0.2); },
  tap: () => tone(520, 640, 0.06, 'triangle', 0.15),
  count: () => tone(440, 440, 0.18, 'square', 0.14),
  go: () => tone(880, 880, 0.45, 'square', 0.16),
  coin: () => arp([988, 1319], 0.06, 'square', 0.1),
  star: () => arp([784, 1047, 1319], 0.045),
  box: () => arp([523, 659, 784, 1047], 0.05),
  boost: () => { tone(180, 720, 0.4, 'sawtooth', 0.14); noise(0.4, 1800, 0.18); },
  crash: () => { noise(0.18, 700, 0.4); tone(150, 60, 0.15, 'square', 0.14); },
  spin: () => tone(700, 160, 0.6, 'sawtooth', 0.12),
  fire: () => { noise(0.12, 900, 0.35); tone(220, 70, 0.12, 'square', 0.12); },
  shot: () => { noise(0.1, 2600, 0.3); tone(900, 160, 0.12, 'sawtooth', 0.12); },
  hit: () => tone(1500, 1100, 0.07, 'square', 0.14),
  hurt: () => { noise(0.2, 400, 0.4); tone(200, 90, 0.2, 'sawtooth', 0.16); },
  boom: () => { noise(0.5, 500, 0.6, 0.6); tone(120, 35, 0.5, 'sine', 0.4); },
  dash: () => noise(0.25, 1400, 0.3),
  fall: () => tone(900, 110, 0.8, 'triangle', 0.22),
  reload: () => { tone(300, 300, 0.05, 'square', 0.1); tone(420, 420, 0.05, 'square', 0.1, 0.18); },
  lap: () => arp([659, 784, 988, 1319], 0.08),
  win: () => arp([523, 659, 784, 1047, 784, 1047, 1319], 0.11, 'square', 0.12),
  lose: () => arp([523, 466, 415, 349], 0.16),
  lock: () => arp([660, 990], 0.08),
};

/** Motor sesi: hız 0..1; null kapatır. */
export function motor(v) {
  if (!ctx || ctx.state !== 'running') return;
  if (v == null) { if (engine) { engine.g.gain.setTargetAtTime(0, ctx.currentTime, 0.05); engine.o.stop(ctx.currentTime + 0.3); engine = null; } return; }
  if (!engine) {
    const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = 'sawtooth'; f.type = 'lowpass'; f.frequency.value = 500; g.gain.value = 0;
    o.connect(f).connect(g).connect(master); o.start(); engine = { o, f, g };
  }
  const t = ctx.currentTime;
  engine.o.frequency.setTargetAtTime(55 + v * 130, t, 0.06); engine.f.frequency.setTargetAtTime(300 + v * 900, t, 0.06); engine.g.gain.setTargetAtTime(0.035 + v * 0.05, t, 0.08);
}
export const buzz = p => { try { navigator.vibrate?.(p); } catch { /* desteklenmiyor */ } };
