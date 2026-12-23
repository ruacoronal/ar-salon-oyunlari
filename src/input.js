// Dokunma, klavye ve fare girdisi. Yalnızca ham değer üretir; dünyaya çevirmek main.js'in işi.
export class Input {
  constructor(root) {
    this.x = 0; this.y = 0; this.a = false; this.b = false; this.look = { h: 0, p: 0 }; this.keys = new Set(); this.enabled = false; this.screenFire = false;
    const $ = s => root.querySelector(s);
    this.joy = $('#joy'); this.knob = $('#knob'); this.zone = $('#joyzone'); this.lookZone = $('#lookzone');
    this.bindStick(); this.bindLook();
    this.bindHold($('#btnA'), 'a'); this.bindHold($('#btnB'), 'b');
    addEventListener('keydown', e => { if (e.repeat || !this.enabled || /INPUT|SELECT/.test(e.target.tagName)) return; this.keys.add(e.code); if (/Arrow|Space/.test(e.code)) e.preventDefault(); });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => this.release());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.release(); });
  }
  release() { this.keys.clear(); this.x = this.y = 0; this.a = this.b = false; this.lookFire = false; this.home?.(); document.querySelectorAll('.pad.down').forEach(b => b.classList.remove('down')); }

  bindStick() {
    let id = null, ox = 0, oy = 0;
    const R = 52, z = this.zone;
    this.home = () => { id = null; this.x = this.y = 0; this.joy.style.transform = ''; this.knob.style.transform = ''; this.joy.classList.remove('on'); };
    const move = e => {
      let dx = e.clientX - ox, dy = e.clientY - oy; const d = Math.hypot(dx, dy);
      if (d > R) { dx *= R / d; dy *= R / d; }
      this.x = dx / R; this.y = dy / R; this.knob.style.transform = `translate(${dx}px,${dy}px)`;
    };
    z.addEventListener('pointerdown', e => {
      if (id !== null) return;
      id = e.pointerId; z.setPointerCapture(id); this.joy.style.transform = '';
      const b = this.joy.getBoundingClientRect(), cx = b.left + b.width / 2, cy = b.top + b.height / 2;
      // Çubuk parmağın bastığı yere gelir; taban üstüne basıldıysa yerinde kalır.
      const near = Math.hypot(e.clientX - cx, e.clientY - cy) < b.width * 0.6;
      ox = near ? cx : e.clientX; oy = near ? cy : e.clientY;
      this.joy.style.transform = `translate(${ox - cx}px,${oy - cy}px)`; this.joy.classList.add('on'); move(e);
    });
    z.addEventListener('pointermove', e => { if (e.pointerId === id) move(e); });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) z.addEventListener(n, e => { if (e.pointerId === id) this.home(); });
  }

  bindLook() {
    let id = null, px = 0, py = 0; const z = this.lookZone;
    z.addEventListener('pointerdown', e => { id = e.pointerId; z.setPointerCapture(id); px = e.clientX; py = e.clientY; if (this.screenFire || e.pointerType === 'mouse') this.lookFire = true; });
    z.addEventListener('pointermove', e => {
      if (e.pointerId !== id) return;
      this.look.h -= (e.clientX - px) * 0.0055; this.look.p = Math.max(-1.2, Math.min(1.2, this.look.p - (e.clientY - py) * 0.0045)); px = e.clientX; py = e.clientY;
    });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) z.addEventListener(n, e => { if (e.pointerId === id) { id = null; this.lookFire = false; } });
  }

  bindHold(el, key) {
    el.addEventListener('pointerdown', e => { e.preventDefault(); el.setPointerCapture(e.pointerId); this[key] = true; el.classList.add('down'); });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(n, () => { this[key] = false; el.classList.remove('down'); });
    el.addEventListener('contextmenu', e => e.preventDefault());
  }

  read() {
    const k = c => this.keys.has(c) ? 1 : 0;
    const kx = Math.max(k('ArrowRight'), k('KeyD')) - Math.max(k('ArrowLeft'), k('KeyA')), ky = Math.max(k('ArrowDown'), k('KeyS')) - Math.max(k('ArrowUp'), k('KeyW'));
    return { x: this.x || kx, y: this.y || ky, b: (this.a || this.lookFire || k('Space') ? 1 : 0) | (this.b || k('ShiftLeft') || k('ShiftRight') || k('KeyR') ? 2 : 0) };
  }
}
