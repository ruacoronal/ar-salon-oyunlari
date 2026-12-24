import test from 'node:test';
import assert from 'node:assert/strict';
import { GAMES } from '../src/sim/index.js';
import { track, HALF } from '../src/sim/race.js';

const cast = n => [{ id: 'h' }, ...Array.from({ length: n }, (_, i) => ({ id: 'bot' + i }))];
/** Oyuncunun elinden çıkan girdiyi 0,25 sn geciktirip oyunu oynatır. */
function play(g, opts, n, secs, seed, hand) {
  const G = GAMES[g], s = G.create(cast(n), { diff: 0, ...opts }, seed), mem = {}, ev = {}, q = [];
  for (let i = 0; i < secs * 60 && s.phase !== 'end'; i++) {
    const inp = {}; for (const e of s.ents) if (e.id === 'h') { q.push(hand(s, e, i)); inp.h = { x: 0, y: 0, b: 0, assist: 2, auto: 3, ...(q.length > 15 ? q.shift() : {}) }; } else inp[e.id] = s.phase === 'play' ? G.bot(s, e, mem[e.id] ||= {}) : { x: 0, y: 0, b: 0 };
    G.step(s, inp, 1 / 60, (k, d) => { (ev[k] ||= []).push(d); });
  }
  return { s, ev, me: s.ents.find(e => e.id === 'h'), rank: G.standings(s).findIndex(r => r.id === 'h') + 1 };
}
const aim = (e, o) => { const d = o ? Math.hypot(o.x - e.x, o.z - e.z) || 1 : 1; return o ? { x: (o.x - e.x) / d, y: (o.z - e.z) / d, b: 0 } : { x: 0, y: 0, b: 0 }; };
const close = (e, L) => L.slice().sort((a, b) => Math.hypot(a.x - e.x, a.z - e.z) - Math.hypot(b.x - e.x, b.z - e.z))[0];

for (const t of ['sahil', 'kanyon', 'kis']) test(`tam yardım, yarış ${t}: parmak nereye giderse gitsin araç yolda kalır`, () => {
  let off = 0, n = 0; const r = play('race', { track: t, laps: 2 }, 3, 150, 4, (s, e) => { if (s.phase === 'play') { n++; if (e.off > HALF) off++; } return { x: Math.sign(Math.sin(s.t * 1.7)), y: 1 }; });
  assert.ok(r.me.fin, 'bitiremedi'); assert.ok(!(r.ev.wall || []).some(w => w.id === 'h'), 'duvara çarptı'); assert.ok(off / n < 0.1, `yol dışı %${(off / n * 100).toFixed(0)}`);
});
test('tam yardım, yarış: şerit çubukla değişir, bırakınca korunur', () => {
  const G = GAMES.race, s = G.create([{ id: 'h' }], { track: 'sahil', laps: 9 }, 1), e = s.ents[0], K = track('sahil'), side = () => { const q = K.pts[e.idx]; return (e.x - q.x) * -Math.cos(q.h) + (e.z - q.z) * Math.sin(q.h); }, go = (n, x) => { for (let i = 0; i < n; i++) G.step(s, { h: { x, y: 1, b: 0, assist: 2 } }, 1 / 60, () => {}); };
  go(300, 0); go(60, 1); const a = side(); go(60, -1); const b = side(); assert.ok(a - b > 1, `sağ ${a.toFixed(2)} sol ${b.toFixed(2)}`);
});
test('tam yardım: gecikmeli oyuncu kolay botlarla baş eder', () => {
  const avg = f => [1, 2, 3, 4, 5, 6].map(f).reduce((a, b) => a + b) / 6, R = {
    tank: avg(z => play('tank', {}, 3, 110, z, (s, e) => aim(e, close(e, s.ents.filter(o => o !== e && !o.dead)))).rank),
    collect: avg(z => play('collect', {}, 3, 85, z, (s, e) => aim(e, close(e, s.items.filter(i => i.k !== 'b')))).rank),
    snake: avg(z => play('snake', {}, 3, 240, z, (s, e) => aim(e, close(e, s.food))).rank),
    sumo: avg(z => play('sumo', {}, 3, 240, z, (s, e) => ({ ...aim(e, close(e, s.ents.filter(o => o !== e && !o.out))), b: s.t % 1 < 0.1 ? 1 : 0 })).rank),
  };
  console.log('ortalama sıra', R); for (const k in R) assert.ok(R[k] <= 2.4, `${k} ${R[k]}`);
});
test('nişancı: düşmana kabaca dönmek yeter; siperin arkasına ateş edilmez, yardım kapalıyken kendiliğinden ateş olmaz', () => {
  const G = GAMES.fps, go = (h, assist, zb) => { const s = G.create([{ id: 'h' }, { id: 'b' }], { map: 'salon', mode: 'dm' }, 1), [a, b] = s.ents, ev = []; Object.assign(a, { x: -20, z: 45, inv: 0 }); Object.assign(b, { x: -20, z: zb, inv: 0 }); for (let i = 0; i < 120; i++) G.step(s, { h: { x: 0, y: 0, b: 0, h, p: -0.5, assist, auto: 3 * !!assist } }, 1 / 60, (k, d) => ev.push([k, d])); return { shots: ev.filter(e => e[0] === 'shot').length, hits: ev.filter(e => e[1].by === 'h' && /hurt|kill/.test(e[0])).length, gun: a.w[0] }; };
  const on = go(0.13, 2, 5); assert.ok(on.hits > 0, 'vuramadı'); assert.ok(on.gun, 'silah almadı'); assert.equal(go(1.2, 2, 5).shots, 0); assert.equal(go(0.13, 0, 5).shots, 0);
});
