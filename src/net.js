// Oda bağlantısı. Yıldız düzeni: herkes host'a bağlanır, oda durumunun tek sahibi host'tur.
import { Peer } from '../vendor/peerjs.min.js';
import { MAX } from './sim/index.js';

export const VERSION = 3;
const PREFIX = 'arsalon2-';
const ALPHA = 'ABCDEFGHJKLMNPRSTUVYZ23456789';
const PING = 2000, DEAD = 9000;

const CODE = () => Array.from({ length: 4 }, () => ALPHA[Math.random() * ALPHA.length | 0]).join('');
const pack = o => JSON.stringify(o, (k, v) => typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 1000) / 1000 : v);
const parse = d => { try { return JSON.parse(d); } catch { return null; } };

export const cleanCode = s => (s || '').toLocaleUpperCase('en').replace(/[^A-Z0-9]/g, '').slice(0, 4);

/** Host ucu. on: {join(id, name), leave(id), message(id, msg)} */
export class HostLink {
  constructor(on) { this.on = on; this.conns = new Map(); this.n = 1; }

  open() {
    return new Promise((ok, fail) => {
      let tries = 0, opened = false;
      const timer = setTimeout(() => { if (!opened) { this.close(); fail(new Error('timeout')); } }, 12000);
      const attempt = () => {
        const code = CODE(), peer = this.peer = new Peer(PREFIX + code, { debug: 0 });
        peer.on('open', () => { if (!opened) { opened = true; clearTimeout(timer); this.code = code; ok(code); } });
        peer.on('connection', c => this._accept(c));
        // Sinyal sunucusu koparsa mevcut oyuncular etkilenmez; yeni katılımlar için yeniden bağlan.
        peer.on('disconnected', () => { if (opened && !this.closed) setTimeout(() => { if (!this.closed && !peer.destroyed && peer.disconnected) peer.reconnect(); }, 1500); });
        peer.on('error', e => {
          if (opened) return;
          peer.destroy();
          if (e.type === 'unavailable-id' && ++tries < 5) return attempt();
          clearTimeout(timer); fail(new Error(e.type));
        });
      };
      attempt();
      this.beat = setInterval(() => {
        for (const [id, c] of this.conns) { if (performance.now() - c.seen > DEAD) this._drop(id); else this.send(id, { t: 'ping' }); }
      }, PING);
    });
  }

  _accept(conn) {
    let id = null;
    const refuse = why => { conn.send(pack({ t: 'no', why })); setTimeout(() => conn.close(), 400); };
    conn.on('data', raw => {
      const m = parse(raw);
      if (!m) return;
      if (!id) {
        if (m.t !== 'hi') return;
        if (m.v !== VERSION) return refuse('version');
        if (this.conns.size + 1 >= MAX) return refuse('full');
        id = 'p' + this.n++;
        this.conns.set(id, { conn, seen: performance.now() });
        this.on.join(id, String(m.name || '').trim().slice(0, 12) || 'Oyuncu');
        return;
      }
      const c = this.conns.get(id);
      if (!c) return;
      c.seen = performance.now();
      if (m.t !== 'ping') this.on.message(id, m);
    });
    const gone = () => { if (id) this._drop(id); };
    conn.on('close', gone); conn.on('error', gone);
  }

  _drop(id) {
    const c = this.conns.get(id);
    if (!c) return;
    this.conns.delete(id); c.conn.close(); this.on.leave(id);
  }

  send(id, msg) { const c = this.conns.get(id)?.conn; if (c?.open) c.send(typeof msg === 'string' ? msg : pack(msg)); }
  all(msg) { const s = pack(msg); for (const id of this.conns.keys()) this.send(id, s); }
  close() { this.closed = true; clearInterval(this.beat); this.peer?.destroy(); this.conns.clear(); }
}

/** Katılan oyuncu ucu. on: {message(msg), lost(why)} */
export class ClientLink {
  constructor(on) { this.on = on; }

  open(code, name) {
    return new Promise((ok, fail) => {
      const peer = this.peer = new Peer({ debug: 0 });
      let joined = false;
      const stop = why => { if (this.closed) return; clearTimeout(timer); this.close(); if (joined) this.on.lost(why); else fail(new Error(why)); };
      const timer = setTimeout(() => stop('timeout'), 15000);
      peer.on('error', e => { if (!joined) stop(e.type); });
      peer.on('open', () => {
        const c = this.conn = peer.connect(PREFIX + code, { reliable: true, serialization: 'raw' });
        c.on('open', () => c.send(pack({ t: 'hi', v: VERSION, name })));
        c.on('data', raw => {
          const m = parse(raw);
          this.seen = performance.now();
          if (!m || m.t === 'ping') return;
          if (m.t === 'no') return stop(m.why);
          if (!joined) { joined = true; clearTimeout(timer); this._beat(stop); ok(); }
          this.on.message(m);
        });
        c.on('close', () => stop('closed'));
      });
    });
  }

  _beat(stop) {
    this.beat = setInterval(() => { this.send({ t: 'ping' }); if (performance.now() - this.seen > DEAD) stop('closed'); }, PING);
  }
  send(msg) { if (this.conn?.open) this.conn.send(pack(msg)); }
  close() { this.closed = true; clearInterval(this.beat); this.peer?.destroy(); }
}
