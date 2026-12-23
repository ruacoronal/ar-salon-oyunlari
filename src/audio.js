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

export const sfx = {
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
