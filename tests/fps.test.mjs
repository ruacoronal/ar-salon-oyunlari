import test from 'node:test';
import assert from 'node:assert/strict';
import fps, { MAPS, GUNS, FIRE, USE, RELOAD, JUMP, hitBody, aimDir, canBuy } from '../src/sim/fps.js';
import { flow, sees } from '../src/sim/fpsdata.js';

const outfitAk = e => { e.w[0] = 'ak'; e.cur = 0; e.mag[0] = 30; e.res[0] = 90; };
const bots = n => Array.from({ length: n }, (_, i) => ({ id: 'bot' + i }));
function play(players, opts, seconds, seed = 3, human = () => ({ x: 0, y: 0, b: 0 }), each) {
  const s = fps.create(players, opts, seed), mem = {}, ev = {};
  for (let i = 0; i < seconds * 60 && s.phase !== 'end'; i++) {
    const inp = {}; for (const e of s.ents) inp[e.id] = e.id.startsWith('bot') ? fps.bot(s, e, mem[e.id] ||= {}) : human(s, e, i);
    fps.step(s, inp, 1 / 60, (k, d) => { (ev[k] ||= []).push(d); }); each?.(s, i);
    for (const e of s.ents) assert.ok(Number.isFinite(e.x + e.y + e.z + e.h + e.hp), 'bozuk sayı');
  }
  return { s, ev };
}

test('haritalar: her doğuş noktasından iki bölgeye de yürünür, doğuşlar birbirini görmez', () => {
  for (const id of ['tozlu', 'depo']) { const M = MAPS[id]; for (const z of [M.A, M.B]) { const d = flow(M, M.cell(z.x, z.z)) || flow(M, M.cell(z.x + 10, z.z)); for (const p of [...M.ct, ...M.t]) assert.ok(d[M.cell(p.x, p.z)] > 0, id); } let see = 0; for (const a of M.ct) for (const b of M.t) if (sees(M, { ...a, y: 16 }, { ...b, y: 16 })) see++; assert.ok(see / (M.ct.length * M.t.length) < 0.12, `${id} doğuşlar görüşüyor ${see}/${M.ct.length * M.t.length}`); }
});

for (const map of ['tozlu', 'depo']) test(`bomba modu ${map}: botlar kurar, söker, raunt biter`, () => {
  const tot = {}, why = {}; let sc = [0, 0], shots = 0, secs = 0;
  for (const seed of [1, 2, 3, 4]) { const { s, ev } = play(bots(8), { map, mode: 'bomba', diff: 1 }, 900, seed); assert.equal(s.phase, 'end', `bitmedi raunt ${s.round} ${s.sc}`); for (const k in ev) tot[k] = (tot[k] || 0) + ev[k].length; ev.rover.forEach(r => { why[r.why] = (why[r.why] || 0) + 1; }); sc = sc.map((v, i) => v + s.sc[i]); secs += s.t; }
  console.log(map, 'skor CT/T', sc, why, 'raunt', (secs / (sc[0] + sc[1])).toFixed(0) + 'sn', 'kurulan', tot.planted, 'sökülen', tot.defused, 'öldürme', tot.kill, 'kafa', tot.shot);
  assert.ok(tot.planted > 3); assert.ok((why.bomba || 0) + (why.imha || 0) >= 1); assert.ok(Math.min(...sc) >= 3, 'taraflar dengesiz ' + sc);
});

test('takım ve ölüm maçı biter; zorluk botları güçlendirir', () => {
  const a = play(bots(6), { map: 'depo', mode: 'takim' }, 1200); assert.equal(a.s.phase, 'end');
  const b = play(bots(6), { map: 'salon', mode: 'dm', diff: 2 }, 200); assert.equal(b.s.phase, 'end'); assert.ok(b.ev.kill.length > 15, 'az çatışma ' + b.ev.kill.length);
  // Hareketsiz duran oyuncuyu kaç saniyede indiriyorlar?
  const ttk = d => { let t = 0; for (const seed of [1, 2, 3, 4, 5, 6]) { const s = fps.create([{ id: 'a' }, { id: 'bot0' }], { map: 'salon', mode: 'dm', diff: d }, seed), [p, q] = s.ents, m = {}; Object.assign(p, { x: -20, z: 50, inv: 0 }); Object.assign(q, { x: -20, z: -45, h: Math.PI }); outfitAk(q); while (!p.dead && s.t < 30) { fps.step(s, { bot0: fps.bot(s, q, m) }, 1 / 60, () => {}); t += 1 / 60; } } return t / 6; };
  const [k, n, z] = [0, 1, 2].map(ttk); console.log('indirme süresi kolay/normal/zor', k.toFixed(2), n.toFixed(2), z.toFixed(2)); assert.ok(k > n && n > z && k < 9);
});

test('silah: kafa daha çok yaralar, siper korur, şarjör ve doldurma işler', () => {
  const T = { id: 'b', x: 0, z: -60, f: 0, y: 16.4 }, o = { x: 0, y: 16.4, z: 0 };
  assert.equal(hitBody(o, aimDir(0, 0), T).part, 'kafa'); assert.equal(hitBody(o, aimDir(0, -0.1), T).part, 'govde'); assert.equal(hitBody(o, aimDir(0.2, 0), T), null);
  const s = fps.create([{ id: 'a' }, { id: 'b' }], { map: 'salon', mode: 'dm' }, 1), [a, b] = s.ents, ev = []; Object.assign(a, { x: -20, z: 45, h: 0, p: -0.09, inv: 0 }); Object.assign(b, { x: -20, z: 25, inv: 0 });
  const go = (n, inp) => { for (let i = 0; i < n; i++) fps.step(s, { a: { x: 0, y: 0, b: 0, h: 0, p: -0.09, ...inp(i) } }, 1 / 60, (k, d) => ev.push([k, d])); };
  go(1, () => ({ c: 'b:ak' })); assert.equal(a.w[0], 'ak'); go(40, () => ({})); go(60, () => ({ b: FIRE })); assert.ok(ev.some(e => e[0] === 'kill' && e[1].by === 'a')); assert.ok(a.mag[0] < 30);
  go(5, i => ({ b: i === 2 ? RELOAD : 0 })); assert.ok(a.rl > 0); go(180, () => ({})); assert.equal(a.mag[0], 30);
});

test('ekonomi: parası yetmeyen alamaz, süre bitince dükkân kapanır', () => {
  const s = fps.create([{ id: 'a', team: 0 }, { id: 'b', team: 1 }], { map: 'tozlu', mode: 'bomba' }, 1), a = s.ents.find(e => e.id === 'a'); const ev = [];
  const f = c => fps.step(s, { a: { x: 0, y: 0, b: 0, c } }, 1 / 60, (k, d) => ev.push(k)); f('b:awp'); assert.ok(ev.includes('nobuy')); assert.equal(a.$, 800); f('b:kevlar'); assert.equal(a.$, 150); assert.equal(a.ar, 100); f('b:yok'); f('b:kit'); assert.equal(a.kit, 0);
  for (let i = 0; i < 60 * 26; i++) f(''); assert.equal(canBuy(s, a), false);
});

test('oyuncu bombayı kurar; duvardan geçemez; sandığa zıplar', () => {
  const s = fps.create([{ id: 'a', team: 1 }, { id: 'b', team: 0 }], { map: 'tozlu', mode: 'bomba' }, 1), a = s.ents.find(e => e.id === 'a'), M = MAPS.tozlu, ev = {};
  const go = (n, inp) => { for (let i = 0; i < n; i++) fps.step(s, { a: { x: 0, y: 0, b: 0, ...inp } }, 1 / 60, (k, d) => { ev[k] = d; }); };
  go(60 * 5.2, {}); assert.equal(a.c4, 1); a.x = M.A.x; a.z = M.A.z + 8; go(60 * 3.2, { b: USE }); assert.equal(s.bomb.st, 'kurulu'); assert.equal(ev.planted.site, 'A');
  Object.assign(a, { x: -M.sx + 15, z: 60, h: Math.PI / 2 }); go(120, { y: 1, h: Math.PI / 2, p: 0 }); assert.ok(a.x > -M.sx + 11, 'duvarı geçti ' + a.x);
  go(60 * 40, {}); assert.ok(ev.boom.big); assert.equal(s.sc[1], 1);
});

test('anlık görüntü boyutu ve hız', () => {
  const s = fps.create(bots(8), { map: 'tozlu', mode: 'bomba' }, 1), mem = {}; const t = performance.now(); let n = 0;
  for (; n < 3600; n++) { const inp = {}; for (const e of s.ents) inp[e.id] = fps.bot(s, e, mem[e.id] ||= {}); fps.step(s, inp, 1 / 60, () => {}); }
  const ms = (performance.now() - t) / n, size = JSON.stringify(s, (k, v) => typeof v === 'number' ? Math.round(v * 1e3) / 1e3 : v).length; console.log('adım', ms.toFixed(3) + 'ms', 'boyut', size); assert.ok(ms < 1.5); assert.ok(size < 6000);
});
