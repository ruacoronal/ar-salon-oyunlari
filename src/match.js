// Bir oyunun çalışması. Host kuralları işletir ve anlık görüntü yayınlar.
// İstemci kendi girdisini beklemeden uygular, görüntü gelince onaylanmamış girdileri yeniden oynatır.
import { GAMES } from './sim/index.js';
import { TICK, NO_INPUT } from './sim/core.js';
import { round, diff, patch } from './delta.js';

const SNAP = 3;                      // kaç adımda bir yayın (60/3 = 20 Hz)
const INSTANT = new Set(['shot', 'fire', 'dash', 'drift', 'boost', 'reload', 'loaded', 'use', 'draw', 'toss', 'slash', 'step', 'jump', 'dry', 'horn']);
const num = v => Number.isFinite(v) ? v : 0, lim = (v, m) => Math.max(-m, Math.min(m, num(v)));
// Yoğun alanlar dizi, seyrek alanlar kısa anahtarlı nesne olarak gider.
const EXTRA = { h: 'h', p: 'p', c: 'c', dx: 'u', dz: 'v', eye: 'e', abs: 'a', assist: 's', ax: 'k', ay: 'l', dir: 'd', auto: 'o', pace: 'w' };
const enc = i => { const o = {}; let n = 0; for (const k in EXTRA) if (i[k]) { o[EXTRA[k]] = i[k]; n++; } return n ? [i.x, i.y, i.b, o] : [i.x, i.y, i.b]; };
const dec = a => {
  const o = { x: lim(a[0], 1), y: lim(a[1], 1), b: num(a[2]) & 255 }, e = a[3];
  if (!e || typeof e !== 'object') return o;
  o.h = lim(e.h, 100); o.p = lim(e.p, 2);
  if (typeof e.c === 'string') o.c = e.c.slice(0, 12);
  if (e.u || e.v) { o.dx = lim(e.u, 2); o.dz = lim(e.v, 2); }
  if (e.e) o.eye = lim(e.e, 40); if (Array.isArray(e.a)) o.abs = [lim(e.a[0], 500), lim(e.a[1], 500)];
  if (e.s) o.assist = Math.min(2, Math.max(0, num(e.s) | 0)); if (e.o) o.auto = num(e.o) & 3; if (e.w) o.pace = Math.min(1, num(e.w)); if (e.k || e.l) { o.ax = lim(e.k, 1); o.ay = lim(e.l, 1); } if (e.d) o.dir = 1;
  return o;
};

export class HostMatch {
  constructor({ game, cast, opts, me, link, onEvent, onEnd }) {
    Object.assign(this, { g: GAMES[game], me, link, onEvent, onEnd });
    this.state = this.g.create(cast, opts, (Math.random() * 2 ** 32) >>> 0);
    this.queue = {}; this.last = {}; this.ack = {}; this.mem = {}; this.acc = 0; this.n = 0; this.out = []; this.sent = null;
  }

  receive(id, m) {
    if (m.t !== 'in' || !Array.isArray(m.q)) return;
    const q = this.queue[id] ||= [];
    for (const e of m.q.slice(-20)) if (Array.isArray(e)) { const [seq, ...a] = e; q.push([num(seq), dec(a)]); }
    if (q.length > 10) {
      // Geride kalan oyuncuyu güncele çek; atlanan karelerdeki komut ve düğme basışı kaybolmasın.
      const cut = q.splice(0, q.length - 4), to = q[0][1]; this.ack[id] = cut.at(-1)[0];
      for (const [, i] of cut) { to.b |= i.b; to.c ||= i.c; to.dx = (to.dx || 0) + (i.dx || 0); to.dz = (to.dz || 0) + (i.dz || 0); }
    }
  }

  drop(id) { const s = this.state, i = s.ents.findIndex(e => e.id === id); if (i >= 0) s.ents.splice(i, 1); }

  update(dt, input) {
    if (this.done) return;
    this.acc = Math.min(this.acc + dt, 0.25); let first = true;
    while (this.acc >= TICK && !this.done) {
      this.acc -= TICK;
      const s = this.state, inputs = {};
      for (const e of s.ents) {
        if (e.id === this.me) inputs[e.id] = first ? input : { ...input, c: undefined, dx: 0, dz: 0 };
        else if (e.id.startsWith('bot')) inputs[e.id] = s.phase === 'play' ? this.g.bot(s, e, this.mem[e.id] ||= {}) : NO_INPUT;
        else {
          const n = this.queue[e.id]?.shift();
          if (n) { this.ack[e.id] = n[0]; this.last[e.id] = n[1]; inputs[e.id] = n[1]; } else inputs[e.id] = this.last[e.id] ? { ...this.last[e.id], c: undefined, dx: 0, dz: 0 } : NO_INPUT;
        }
      }
      if (first) this.used = true; first = false;
      this.g.step(s, inputs, TICK, (k, d) => { this.out.push([k, d]); this.onEvent(k, d); });
      if (++this.n % SNAP === 0 || s.phase === 'end') this.publish(inputs);
      if (s.phase === 'end') { this.done = true; this.onEnd(this.g.standings(s)); }
    }
  }

  publish(inputs) {
    if (this.link) {
      const i = {}; for (const k in inputs) { const e = enc(inputs[k]); if (e[3]) { delete e[3].c; delete e[3].u; delete e[3].v; } i[k] = e; }
      const now = round({ s: this.state, i, a: this.ack });
      this.link.all({ t: 's', ...(this.sent ? { d: diff(this.sent, now) ?? null } : { f: now }), e: this.out }); this.sent = now;
    }
    this.out = [];
  }
}

export class ClientMatch {
  constructor({ game, me, link, onEvent }) { Object.assign(this, { g: GAMES[game], me, link, onEvent }); this.state = null; this.seq = 0; this.pending = []; this.unsent = []; this.others = {}; this.acc = 0; }

  receive(m) {
    if (m.t !== 's') return;
    if (m.f) this.base = m.f; else if (!this.base) return; else if (m.d) this.base = patch(this.base, m.d);
    const { s, i, a } = this.base;
    this.state = structuredClone(s); this.others = {};
    for (const k in i) this.others[k] = dec(i[k]);
    const ack = a[this.me] || 0;
    this.pending = this.pending.filter(p => p[0] > ack).slice(-30);
    for (const [, inp] of this.pending) this.advance(inp, () => {});
    for (const [k, d] of m.e) if (!(INSTANT.has(k) && d.id === this.me)) this.onEvent(k, d);
  }

  advance(inp, emit) {
    const s = this.state; if (s.phase === 'end') return;
    // Geri sayımı, rauntları ve oyun sonunu yalnızca host ilan eder.
    if ((s.phase === 'count' && s.cd <= TICK) || this.g.hold?.(s)) return;
    this.g.step(s, { ...this.others, [this.me]: inp }, TICK, emit);
    if (s.phase === 'end') s.phase = 'play';
  }

  update(dt, input) {
    if (!this.state) return;
    this.acc = Math.min(this.acc + dt, 0.1); let first = true;
    while (this.acc >= TICK) {
      this.acc -= TICK;
      const inp = first ? { ...input } : { ...input, c: undefined, dx: 0, dz: 0 }; if (first) this.used = true; first = false;
      this.pending.push([++this.seq, inp]); this.unsent.push([this.seq, ...enc(inp)]);
      this.advance(inp, (k, d) => { if (INSTANT.has(k) && d.id === this.me) this.onEvent(k, d); });
      if (this.unsent.length >= 2) { this.link.send({ t: 'in', q: this.unsent }); this.unsent = []; }
    }
  }
  drop() {}
}
