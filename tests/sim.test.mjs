import test from 'node:test';
import assert from 'node:assert/strict';
import { GAMES, botCount } from '../src/sim/index.js';
import { TICK, A } from '../src/sim/core.js';
import { track, HALF } from '../src/sim/race.js';
import { forward, isDrone } from '../src/sim/fps.js';

const bots = n => Array.from({ length: n }, (_, i) => ({ id: 'bot' + i }));
function run(id, players, opts, seconds, seed = 7, human = () => ({ x: 0, y: 0, b: 0 }), each) {
  const g = GAMES[id], s = g.create(players, opts, seed), mem = {}, ev = {};
  for (let i = 0; i < seconds / TICK && s.phase !== 'end'; i++) {
    const inp = {};
    for (const e of s.ents) inp[e.id] = e.id.startsWith('bot') ? g.bot(s, e, mem[e.id] ||= {}) : human(s, e);
    g.step(s, inp, TICK, (k, d) => { (ev[k] ||= []).push(d); });
    each?.(s);
    for (const e of s.ents) assert.ok(Number.isFinite(e.x + e.z + e.h), `${id}: bozuk sayı`);
  }
  return { s, ev, g };
}

test('pist: kendini kesmez, yollar birbirine binmez', () => {
  for (const n of ['sahil', 'kanyon', 'kis']) {
    const { pts, len } = track(n), L = len / pts.length;
    for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
      const along = Math.min(j - i, pts.length - j + i) * L;
      if (along > 6) { const d = Math.hypot(pts[i].x - pts[j].x, pts[i].z - pts[j].z); assert.ok(d > HALF * 2 + 0.1, `${n} ${i}-${j}: ${d.toFixed(2)}`); }
    }
  }
});

for (const t of ['sahil', 'kanyon', 'kis']) test(`yarış ${t}: botlar üç turu bitirir`, () => {
  const { s, ev } = run('race', bots(5), { track: t, laps: 3 }, 200);
  assert.equal(s.phase, 'end'); assert.ok(s.order.length >= 1);
  assert.ok(!ev.reset, 'yoldan çıkma ' + ev.reset?.length);
  console.log(t, 'süre', s.ents.find(e => e.id === s.order[0]).fin.toFixed(1), 'eşya', ev.use?.length, 'savrulma', ev.spin?.length, 'turbo', ev.boost?.length, 'para', ev.coin?.length, 'duvar', ev.wall?.length, 'uzunluk', track(t).len.toFixed(0));
});

test('yarış: geri gidip gelmek ve kestirme tur kazandırmaz', () => {
  const { s, ev } = run('race', [{ id: 'p' }], { track: 'sahil' }, 60, 1, (s) => ({ x: 0, y: s.t % 4 < 2 ? 1 : -1, b: 0 }));
  assert.equal((ev.lap || []).length, 0); assert.ok(s.ents[0].lap === 1);
});

for (const id of ['collect', 'tank', 'sumo', 'snake']) test(`${id}: 5 botla biter ve puan üretir`, () => {
  for (const seed of [1, 2, 3]) {
    const { s, ev, g } = run(id, bots(5), {}, 420, seed);
    assert.equal(s.phase, 'end', `${id} bitmedi t=${s.t.toFixed(0)}`);
    const st = g.standings(s); assert.equal(st.length, 5); assert.ok(st[0].tie > 0);
    if (seed === 1) console.log(id, 'süre', s.t.toFixed(0), Object.fromEntries(Object.entries(ev).map(([k, v]) => [k, v.length])), st.map(x => x.score).join(' / '));
  }
});

test('nişancı: nişan alan vurur, dronlar karşılık verir', () => {
  const aim = (s, e) => {
    const t = s.ents.filter(o => isDrone(o) && !o.dead)[0];
    if (!t) return { x: 0, y: 0, b: 0 };
    const dx = t.x - e.x, dy = t.y - e.y, dz = t.z - e.z;
    return { x: 0, y: 0, b: A, pose: [e.x, 11, e.z, Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz))] };
  };
  const { s, ev } = run('fps', [{ id: 'p' }, ...bots(3)], {}, 130, 3, aim);
  assert.equal(s.phase, 'end'); assert.ok(s.ents[0].score >= 25, 'puan ' + s.ents[0].score);
  assert.ok(ev.hurt.some(h => h.id === 'p'), 'dron hiç isabet ettirmedi'); assert.ok(ev.reload.length);
  console.log('fps süre', s.t.toFixed(0), 'isabet', s.ents[0].hits + '/' + s.ents[0].shots, 'alınan hasar', ev.hurt.filter(h => h.id === 'p').length, 'ölüm', ev.kill.filter(k => k.id === 'p').length);
});

test('nişancı: iki oyuncu birbirini vurur, boşa ateş vurmaz', () => {
  const human = (s, e) => ({ x: 0, y: 0, b: e.id === 'a' ? A : 0, pose: e.id === 'a' ? [0, 12, 15, 0, 0] : [0, 12, -15, Math.PI, 0] });
  const { ev } = run('fps', [{ id: 'a' }, { id: 'b' }], {}, 12, 1, human);
  assert.ok(ev.kill.some(k => k.id === 'b' && k.by === 'a' && k.pts === 3));
  const miss = run('fps', [{ id: 'a' }, { id: 'b' }], {}, 12, 1, (s, e) => ({ ...human(s, e), pose: e.id === 'a' ? [0, 12, 15, 1, 0] : [0, 12, -15, 0, 0] }));
  assert.equal(miss.ev.kill, undefined); assert.ok(miss.ev.shot.length > 10);
  assert.deepEqual(forward({ h: 0, p: 0 }).map(v => Math.round(v)), [-0, 0, -1]);
});

test('aynı tohum aynı sonucu verir; durum JSON gidiş dönüşüne dayanır', () => {
  for (const id of Object.keys(GAMES)) {
    const g = GAMES[id], P = bots(4).concat({ id: 'p' }), a = g.create(P, {}, 5); let b = g.create(P, {}, 5);
    const ma = {}, mb = {};
    for (let i = 0; i < 900; i++) {
      const f = (s, m) => Object.fromEntries(s.ents.map(e => [e.id, e.id === 'p' ? { x: Math.sin(i / 40), y: 0.8, b: i % 50 < 5 ? A : 0 } : g.bot(s, e, m[e.id] ||= {})]));
      g.step(a, f(a, ma), TICK, () => {}); g.step(b, f(b, mb), TICK, () => {}); if (i % 60 === 0) b = JSON.parse(JSON.stringify(b));
    }
    assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)), id);
    const size = JSON.stringify(b, (k, v) => typeof v === 'number' ? Math.round(v * 1e3) / 1e3 : v).length;
    assert.ok(size < 9000, `${id} anlık görüntü ${size} bayt`);
  }
});

test('bot sayısı kuralları', () => {
  assert.equal(botCount('sumo', 1, 0), 1); assert.equal(botCount('race', 1, 0), 0);
  assert.equal(botCount('race', 5, 4), 0); assert.equal(botCount('fps', 1, 0), 3); assert.equal(botCount('fps', 2, 0), 0);
});
