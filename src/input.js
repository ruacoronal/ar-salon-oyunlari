// Dokunma, klavye ve fare. Yalnızca ham değer üretir; oyuna çevirmek main.js'in işidir.
const KEYS = { fps: { KeyR: 2, Space: 4, ControlLeft: 8, KeyC: 8, KeyZ: 16, KeyE: 32, KeyG: 64, KeyF: 128 }, other: { Space: 1, ShiftLeft: 2, ShiftRight: 2 } };

class Stick {
  constructor(zone, base, knob) {
    let id = null, ox = 0, oy = 0, bx = 0, by = 0; const R = 46; this.x = this.y = 0; this.active = false;
    this.home = () => { id = null; this.x = this.y = 0; this.active = false; base.style.transform = ''; knob.style.transform = ''; base.classList.remove('on'); };
    const move = e => { let dx = e.clientX - ox, dy = e.clientY - oy; const d = Math.hypot(dx, dy); if (d > R) { ox += dx * (1 - R / d); oy += dy * (1 - R / d); dx *= R / d; dy *= R / d; base.style.transform = `translate(${ox - bx}px,${oy - by}px)`; }      // taban parmağın peşinden gelir: yön değiştirmek için geri dönmek gerekmez
      const m = Math.min(1, d / R), k = m < 0.12 ? 0 : (m - 0.12) / 0.88 / (Math.hypot(dx, dy) || 1); this.x = dx * k; this.y = dy * k; knob.style.transform = `translate(${dx}px,${dy}px)`; };
    zone.addEventListener('pointerdown', e => {
      if (id !== null) return; id = e.pointerId; zone.setPointerCapture(id); base.style.transform = ''; this.active = true;
      const b = base.getBoundingClientRect(), cx = b.left + b.width / 2, cy = b.top + b.height / 2, near = Math.hypot(e.clientX - cx, e.clientY - cy) < b.width * 0.6;
      ox = near ? cx : e.clientX; oy = near ? cy : e.clientY; bx = cx; by = cy; base.style.transform = `translate(${ox - cx}px,${oy - cy}px)`; base.classList.add('on'); move(e);
    });
    zone.addEventListener('pointermove', e => { if (e.pointerId === id) move(e); });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) zone.addEventListener(n, e => { if (e.pointerId === id) this.home(); });
  }
}

export class Input {
  constructor() {
    const $ = s => document.querySelector(s);
    this.mode = 'other'; this.enabled = false; this.bits = 0; this.keys = new Set(); this.drag = { x: 0, y: 0 }; this.gesture = null; this.toggles = 0; this.onKey = null; this.mouse = 0; this.edge = 0; this.sx = this.sy = 0;
    this.L = new Stick($('#joyzone'), $('#joy'), $('#knob')); this.R = new Stick($('#aimzone'), $('#aimjoy'), $('#aimknob'));
    this.zone = $('#lookzone'); this.bindLook();
    document.querySelectorAll('.pad[data-b]').forEach(b => this.bindPad(b));
    addEventListener('keydown', e => {
      if (!this.enabled || /INPUT|SELECT/.test(e.target.tagName)) return;
      if (/Arrow|Space|Tab/.test(e.code) || (this.mode === 'fps' && e.ctrlKey && e.code !== 'KeyR')) e.preventDefault();
      if (e.repeat) return; this.keys.add(e.code); this.edge |= KEYS[this.mode][e.code] || 0; this.onKey?.(e.code, true);
    });
    addEventListener('keyup', e => { this.keys.delete(e.code); if (this.enabled) this.onKey?.(e.code, false); });
    addEventListener('blur', () => this.release()); document.addEventListener('visibilitychange', () => { if (document.hidden) this.release(); });
    document.addEventListener('mousemove', e => { if (document.pointerLockElement === this.zone) { this.drag.x += e.movementX * 0.55; this.drag.y += e.movementY * 0.55; } });
    document.addEventListener('mousedown', e => { if (document.pointerLockElement === this.zone) { this.mouse |= e.button === 2 ? 16 : 1; this.edge |= e.button === 2 ? 16 : 1; } });
    document.addEventListener('mouseup', e => { this.mouse &= ~(e.button === 2 ? 16 : 1); });
    document.addEventListener('contextmenu', e => { if (this.enabled) e.preventDefault(); });
    addEventListener('wheel', e => { if (this.enabled) this.onKey?.(e.deltaY > 0 ? 'WheelDown' : 'WheelUp', true); }, { passive: true });
  }
  release() { this.keys.clear(); this.L.home(); this.R.home(); this.bits = this.toggles = this.mouse = this.edge = 0; this.drag.x = this.drag.y = 0; this.gesture = null; this.pts?.clear(); document.querySelectorAll('.pad.down').forEach(b => b.classList.remove('down')); }
  unlock() { if (document.pointerLockElement) document.exitPointerLock(); }

  bindPad(el) {
    const bit = +el.dataset.b; let id = null, px = 0, py = 0;
    el.addEventListener('pointerdown', e => {
      e.preventDefault(); if (id !== null) return; id = e.pointerId; el.setPointerCapture(id); px = e.clientX; py = e.clientY; this.edge |= bit;
      if (el.dataset.toggle != null) { this.toggles ^= bit; el.classList.toggle('down', !!(this.toggles & bit)); } else { this.bits |= bit; el.classList.add('down'); }
    });
    // Ateş ederken parmağı kaydırarak nişan almaya devam edilir.
    el.addEventListener('pointermove', e => { if (e.pointerId !== id || el.dataset.look == null) return; this.drag.x += e.clientX - px; this.drag.y += e.clientY - py; px = e.clientX; py = e.clientY; });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(n, e => { if (e.pointerId !== id) return; id = null; if (el.dataset.toggle == null) { this.bits &= ~bit; el.classList.remove('down'); } });
  }

  bindLook() {
    const P = this.pts = new Map(), z = this.zone; let last = null;
    const pair = () => { const [a, b] = [...P.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y), a: Math.atan2(b.y - a.y, b.x - a.x), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
    z.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && this.mode === 'fps') { z.requestPointerLock?.(); return; } z.setPointerCapture(e.pointerId); P.set(e.pointerId, { x: e.clientX, y: e.clientY }); last = P.size === 2 ? pair() : null; });
    z.addEventListener('pointermove', e => {
      const p = P.get(e.pointerId); if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
      if (P.size === 1) { this.drag.x += dx; this.drag.y += dy; this.sx = p.x; this.sy = p.y; }
      else if (P.size === 2 && last) { const n = pair(), g = this.gesture ||= { s: 1, r: 0, x: 0, y: 0 }; g.s *= n.d / (last.d || 1); g.r += Math.atan2(Math.sin(n.a - last.a), Math.cos(n.a - last.a)); g.x += n.x - last.x; g.y += n.y - last.y; last = n; }
    });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) z.addEventListener(n, e => { P.delete(e.pointerId); last = null; });
  }
  takeDrag() { const d = { x: this.drag.x, y: this.drag.y, sx: this.sx, sy: this.sy }; this.drag.x = this.drag.y = 0; return d; }
  takeGesture() { const g = this.gesture; this.gesture = null; return g; }

  read() {
    const k = c => this.keys.has(c) ? 1 : 0, kx = Math.max(k('ArrowRight'), k('KeyD')) - Math.max(k('ArrowLeft'), k('KeyA')), ky = Math.max(k('ArrowDown'), k('KeyS')) - Math.max(k('ArrowUp'), k('KeyW'));
    let b = this.bits | this.toggles | this.mouse | this.edge; for (const c of this.keys) b |= KEYS[this.mode][c] || 0;
    return { x: this.L.x || kx, y: this.L.y || ky, ax: this.R.x, ay: this.R.y, b };
  }
}
