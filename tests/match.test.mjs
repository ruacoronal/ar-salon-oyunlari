import test from 'node:test';
import assert from 'node:assert/strict';
import { HostMatch, ClientMatch } from '../src/match.js';
import { GAMES } from '../src/sim/index.js';

// Gecikmeli sahte ağ: host ile istemci arasında JSON gidiş dönüşü.
function pair(game, delay) {
  const wire = []; let now = 0;
  const post = (to, m) => wire.push([now + delay, to, JSON.stringify(m)]);
  const he = [], ce = []; let ended = null;
  const cast = [{ id: 'h' }, { id: 'p1' }, { id: 'bot0' }];
  const host = new HostMatch({ game, cast, opts: {}, me: 'h', link: { all: m => post('c', m) }, onEvent: (k, d) => he.push([k, d]), onEnd: r => { ended = r; } });
  const client = new ClientMatch({ game, me: 'p1', link: { send: m => post('h', m) }, onEvent: (k, d) => ce.push([k, d]) });
  return { host, client, he, ce, get ended() { return ended; }, tick(dt, hi, ci) {
    now += dt; host.update(dt, hi); client.update(dt, ci);
    while (wire.length && wire[0][0] <= now) { const [, to, m] = wire.shift(); to === 'c' ? client.receive(JSON.parse(m)) : host.receive('p1', JSON.parse(m)); }
  } };
}

for (const g of Object.keys(GAMES)) test(`${g}: 80 ms gecikmede istemci host ile uyumlu`, () => {
  const p = pair(g, 0.08), diffs = [];
  for (let i = 0; i < 60 * 14; i++) {
    const inp = { x: Math.sin(i / 50) * 0.5, y: 0.8, b: 0 };
    p.tick(1 / 60, inp, inp);
    if (i > 300 && i % 7 === 0) {
      const a = p.host.state.ents.find(e => e.id === 'p1'), b = p.client.state.ents.find(e => e.id === 'p1');
      if (!a.dead && !a.out) diffs.push(Math.hypot(a.x - b.x, a.z - b.z));
    }
  }
  diffs.sort((a, b) => a - b);
  const med = diffs[diffs.length >> 1];
  assert.ok(med < 1.6, `ortanca sapma ${med}`);   // istemci bilerek ~80 ms ileridedir
  const names = l => l.filter(([k]) => k === 'count' || k === 'go').map(([k]) => k).join();
  assert.equal(names(p.ce), names(p.he), 'geri sayım olayları bir kez gelmeli');
});

test('oyuncu ayrılınca oyun sürer; bozuk girdi host\'u bozmaz', () => {
  const p = pair('race', 0.02), z = { x: 0, y: 1, b: 0 };
  for (let i = 0; i < 400; i++) p.tick(1 / 60, z, z);
  p.host.receive('p1', { t: 'in', q: [[9999, 'x', null, 'y', [1, 2]]] });
  p.host.receive('p1', { t: 'in', q: 'bozuk' });
  for (let i = 0; i < 60; i++) p.host.update(1 / 60, z);
  assert.ok(p.host.state.ents.every(e => Number.isFinite(e.x)));
  p.host.drop('p1');
  for (let i = 0; i < 60; i++) p.host.update(1 / 60, z);
  assert.equal(p.host.state.ents.length, 2);
});
