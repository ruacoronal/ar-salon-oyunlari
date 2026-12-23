// Bir oyunun çalışması. Host kuralları işletir ve anlık görüntü yayınlar.
// İstemci kendi girdisini beklemeden uygular, görüntü gelince onaylanmamış girdileri yeniden oynatır.
import { GAMES } from './sim/index.js';
import { TICK, NO_INPUT } from './sim/core.js';

const SNAP = 3;                      // kaç adımda bir yayın (60/3 = 20 Hz)
const INSTANT = new Set(['shot', 'fire', 'dash', 'drift', 'boost', 'reload', 'loaded', 'use']);
const enc = i => i.pose || i.h != null ? [i.x, i.y, i.b, i.pose || 0, i.h ?? 0, i.p ?? 0] : [i.x, i.y, i.b];
const num = v => Number.isFinite(v) ? v : 0;
const unit = v => Math.max(-1, Math.min(1, num(v)));
const dec = a => {
  const o = { x: unit(a[0]), y: unit(a[1]), b: a[2] & 3 };
  if (Array.isArray(a[3]) && a[3].length === 5) o.pose = a[3].map(v => Math.max(-500, Math.min(500, num(v))));
  else if (a.length > 3) { o.h = num(a[4]); o.p = num(a[5]); }
  return o;
};

export class HostMatch {
  constructor({ game, cast, opts, me, link, onEvent, onEnd }) {
    Object.assign(this, { g: GAMES[game], me, link, onEvent, onEnd });
    this.state = this.g.create(cast, opts, (Math.random() * 2 ** 32) >>> 0);
    this.queue = {}; this.last = {}; this.ack = {}; this.mem = {};
    this.acc = 0; this.n = 0; this.out = [];
  }

  receive(id, m) {
    if (m.t !== 'in' || !Array.isArray(m.q)) return;
    const q = this.queue[id] ||= [];
    for (const [seq, ...a] of m.q.slice(-20)) q.push([seq, dec(a)]);
    if (q.length > 10) this.ack[id] = q.splice(0, q.length - 4).at(-1)[0];   // geride kalan oyuncuyu güncele çek
  }

  drop(id) {
    const s = this.state, i = s.ents.findIndex(e => e.id === id);
    if (i >= 0) s.ents.splice(i, 1);
  }

  update(dt, input) {
    if (this.done) return;
    this.acc = Math.min(this.acc + dt, 0.25);
    while (this.acc >= TICK && !this.done) {
      this.acc -= TICK;
      const s = this.state, inputs = {};
      for (const e of s.ents) {
        if (e.id === this.me) inputs[e.id] = input;
        else if (e.id.startsWith('bot')) inputs[e.id] = s.phase === 'play' ? this.g.bot(s, e, this.mem[e.id] ||= {}) : NO_INPUT;
        else {
          const n = this.queue[e.id]?.shift();
          if (n) { this.ack[e.id] = n[0]; this.last[e.id] = n[1]; }
          inputs[e.id] = this.last[e.id] || NO_INPUT;
        }
      }
      this.g.step(s, inputs, TICK, (k, d) => { this.out.push([k, d]); this.onEvent(k, d); });
      if (++this.n % SNAP === 0 || s.phase === 'end') this.publish(inputs);
      if (s.phase === 'end') { this.done = true; this.onEnd(this.g.standings(s)); }
    }
  }

  publish(inputs) {
    if (this.link) {
      const i = {}; for (const k in inputs) i[k] = enc(inputs[k]);
      this.link.all({ t: 's', s: this.state, i, a: this.ack, e: this.out });
    }
    this.out = [];
  }
}

export class ClientMatch {
  constructor({ game, me, link, onEvent }) {
    Object.assign(this, { g: GAMES[game], me, link, onEvent });
    this.state = null; this.seq = 0; this.pending = []; this.unsent = []; this.others = {}; this.acc = 0;
  }

  receive(m) {
    if (m.t !== 's') return;
    this.state = m.s; this.others = {};
    for (const k in m.i) this.others[k] = dec(m.i[k]);
    const ack = m.a[this.me] || 0;
    this.pending = this.pending.filter(p => p[0] > ack).slice(-30);
    for (const [, inp] of this.pending) this.advance(inp, () => {});
    for (const [k, d] of m.e) if (!(INSTANT.has(k) && d.id === this.me)) this.onEvent(k, d);
  }

  advance(inp, emit) {
    if (this.state.phase === 'end') return;
    // Geri sayımı ve oyun sonunu yalnızca host ilan eder.
    if (this.state.phase === 'count' && this.state.cd <= TICK) return;
    this.g.step(this.state, { ...this.others, [this.me]: inp }, TICK, emit);
    if (this.state.phase === 'end') this.state.phase = 'play';
  }

  update(dt, input) {
    if (!this.state) return;
    this.acc = Math.min(this.acc + dt, 0.1);
    while (this.acc >= TICK) {
      this.acc -= TICK;
      const p = [++this.seq, { ...input }];
      this.pending.push(p); this.unsent.push([p[0], ...enc(input)]);
      this.advance(input, (k, d) => { if (INSTANT.has(k) && d.id === this.me) this.onEvent(k, d); });
      if (this.unsent.length >= 2) { this.link.send({ t: 'in', q: this.unsent }); this.unsent = []; }
    }
  }
  drop() {}
}
