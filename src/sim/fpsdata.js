// Nişancının silahları ve haritaları. Ölçü birimi desimetre (10 cm): 10 birim = 1 metre.
// slot: 0 birincil, 1 tabanca, 2 bıçak. cd saniye/atış, spr radyan, up = seri atışta nişan yükselmesi.
export const GUNS = {
  bicak:  { n: 'Bıçak', slot: 2, dmg: 55, cd: 0.5, mag: 0, res: 0, melee: 17, spd: 1.0, spr: 0, reward: 1500 },
  p9:     { n: 'P9', slot: 1, price: 0, dmg: 27, cd: 0.17, mag: 15, res: 90, rl: 1.9, spr: 0.012, mv: 1.6, bloom: 0.018, rec: 0.12, fall: 0.35, spd: 1.0, up: 0.010, semi: 1, reward: 300 },
  deagle: { n: 'Deagle', slot: 1, price: 700, dmg: 54, cd: 0.34, mag: 7, res: 35, rl: 2.1, spr: 0.010, mv: 3, bloom: 0.055, rec: 0.11, fall: 0.2, spd: 1.0, up: 0.034, semi: 1, reward: 300 },
  mp5:    { n: 'MP5', slot: 0, price: 1500, dmg: 25, cd: 0.078, mag: 30, res: 120, rl: 2.4, spr: 0.014, mv: 1.3, bloom: 0.005, rec: 0.10, fall: 0.4, spd: 1.0, up: 0.007, reward: 600 },
  pompali:{ n: 'Pompalı', slot: 0, price: 1700, dmg: 17, pellets: 9, cd: 0.85, mag: 7, res: 32, rl: 3.0, spr: 0.052, mv: 1.1, bloom: 0, rec: 0.1, fall: 0.8, spd: 0.94, up: 0.05, semi: 1, reward: 900 },
  ak:     { n: 'AK-47', slot: 0, price: 2700, dmg: 35, cd: 0.1, mag: 30, res: 90, rl: 2.5, spr: 0.008, mv: 4.5, bloom: 0.0085, rec: 0.105, fall: 0.15, spd: 0.9, up: 0.0125, pen: 0.78, reward: 300 },
  m4:     { n: 'M4A1', slot: 0, price: 3100, dmg: 31, cd: 0.088, mag: 30, res: 90, rl: 2.8, spr: 0.007, mv: 4.2, bloom: 0.0065, rec: 0.11, fall: 0.18, spd: 0.92, up: 0.0095, pen: 0.7, reward: 300 },
  awp:    { n: 'AWP', slot: 0, price: 4750, dmg: 115, cd: 1.4, mag: 10, res: 30, rl: 3.4, spr: 0.075, scope: 0.0008, mv: 6, bloom: 0, rec: 0.2, fall: 0, spd: 0.82, up: 0.06, pen: 0.97, semi: 1, zoom: 4.2, reward: 100 },
};
export const GEAR = {
  kevlar: { n: 'Kevlar', price: 650 }, kask: { n: 'Kevlar + Kask', price: 1000 }, he: { n: 'El bombası', price: 300, max: 1 }, flas: { n: 'Flaş', price: 200, max: 2 }, kit: { n: 'İmha kiti', price: 200, ct: 1 },
};

// Harita: 1 karakter = 1 metre. # duvar, C yüksek sandık, c sandık, _ alçak siper, A/B bomba bölgeleri, T/K doğuş yerleri.
const TOZLU = `
################################
#AAAAAA..#.....KKKKKK.....#BBBB#
#AAcAAA..#.....KKKKKK.....#BBcB#
#AAAAAA........KKKKKK......BBBB#
#AAAACC...c...............cBBBB#
#.....###........CC.....####BBB#
#......##..##........##...#..C.#
#_.....##..##...__...##...#....#
#......#...##...##...##...#....#
#..C...#........##........#..c.#
#..c.......####....####........#
#.......C..####....####..c.....#
####.###...####....####....#####
####..##......C##..#.......#####
#..............##....c.....c...#
#...c..##...__........##.......#
#......##.........C...##..._...#
#..C......................c....#
#......_....TTTTTTTT...........#
#...........TTTTTTTT.....C.....#
################################`;
const DEPO = `
##########################
#KKKK....c.....C....#AAAA#
#KKKK....c..........#AAAA#
#KKKK.........CC.....AAcA#
#......CC.....CC.....AAAA#
#..c...CC...........cAAAA#
#..................##.##.#
###..####...cc...........#
#........................#
#...C.......CC....###..###
#...C...............#....#
#BBBB....c....C.....#..c.#
#BBcB...##....C..........#
#BBBB...##...........TTTT#
#BBBB........__..c...TTTT#
#.....c..............TTTT#
##########################`;
const SALON = `
..............
.K..........T.
.K...__.....T.
......c.......
..c.......c...
......__......
......__......
...c.......c..
.......c......
.K.....__...T.
.K..........T.
..............`;

const H = { '#': 32, C: 23, c: 11.5, _: 8 };
function build(id, name, src, open) {
  const rows = src.trim().split('\n'), h = rows.length, w = rows[0].length, U = 10, X = i => (i - w / 2) * U, Z = j => (j - h / 2) * U;
  rows.forEach((r, j) => { if (r.length !== w) throw new Error(`${id} satır ${j}: ${r.length}≠${w}`); });
  // Bitişik aynı hücreleri tek kutuda birleştir: az çarpışma testi, az çizim.
  const used = rows.map(() => new Uint8Array(w)), boxes = [];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const c = rows[j][i]; if (!H[c] || used[j][i]) continue;
    let a = 1, b = 1; const same = (y, x0, n) => { for (let k = 0; k < n; k++) if (rows[y]?.[x0 + k] !== c || used[y][x0 + k]) return false; return true; };
    if (c === '#') while (i + a < w && rows[j][i + a] === c && !used[j][i + a]) a++;
    if (c === '#') while (j + b < h && same(j + b, i, a)) b++;
    if (c === '_') while (i + a < w && rows[j][i + a] === c) a++;
    for (let y = 0; y < b; y++) for (let x = 0; x < a; x++) used[j + y][i + x] = 1;
    const m = c === '#' ? 0 : c === '_' ? 1.5 : 0.4;
    boxes.push({ k: c, x0: X(i) + (c === '_' ? 0 : m), x1: X(i + a) - (c === '_' ? 0 : m), z0: Z(j) + m, z1: Z(j + b) - m, h: H[c] });
  }
  const cells = ch => rows.flatMap((r, j) => [...r].flatMap((c, i) => c === ch ? [{ x: X(i + 0.5), z: Z(j + 0.5) }] : []));
  const walk = new Uint8Array(w * h); rows.forEach((r, j) => [...r].forEach((c, i) => { walk[j * w + i] = H[c] ? 0 : 1; }));
  const zone = ch => { const c = cells(ch); if (!c.length) return null; const xs = c.map(p => p.x), zs = c.map(p => p.z); return { x0: Math.min(...xs) - 5, x1: Math.max(...xs) + 5, z0: Math.min(...zs) - 5, z1: Math.max(...zs) + 5, x: xs.reduce((a, b) => a + b) / xs.length, z: zs.reduce((a, b) => a + b) / zs.length }; };
  return { id, name, w, h, U, open, rows, boxes, walk, ct: cells('K'), t: cells('T'), A: zone('A'), B: zone('B'), sx: w * U / 2, sz: h * U / 2, cell: (x, z) => { const i = Math.floor(x / U + w / 2), j = Math.floor(z / U + h / 2); return i < 0 || j < 0 || i >= w || j >= h ? -1 : j * w + i; }, at: k => ({ x: X(k % w + 0.5), z: Z(Math.floor(k / w) + 0.5) }) };
}
export const MAPS = { tozlu: build('tozlu', 'Tozlu', TOZLU), depo: build('depo', 'Depo', DEPO), salon: build('salon', 'Salon', SALON, true) };

/** Işın kutulara çarpana dek ne kadar gider? */
export function rayWorld(M, x, y, z, dx, dy, dz, max) {
  let best = dy < -1e-6 ? Math.min(max, -y / dy) : max;
  for (const b of M.boxes) {
    let t0 = 0, t1 = best;
    const ax = (b.x0 - x) / (dx || 1e-9), bx = (b.x1 - x) / (dx || 1e-9); t0 = Math.max(t0, Math.min(ax, bx)); t1 = Math.min(t1, Math.max(ax, bx)); if (t0 > t1) continue;
    const az = (b.z0 - z) / (dz || 1e-9), bz = (b.z1 - z) / (dz || 1e-9); t0 = Math.max(t0, Math.min(az, bz)); t1 = Math.min(t1, Math.max(az, bz)); if (t0 > t1) continue;
    const ay = -y / (dy || 1e-9), by = (b.h - y) / (dy || 1e-9); t0 = Math.max(t0, Math.min(ay, by)); t1 = Math.min(t1, Math.max(ay, by));
    if (t0 <= t1 && t0 < best) best = t0;
  }
  return best;
}
export function sees(M, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, L = Math.hypot(dx, dy, dz) || 1;
  return rayWorld(M, a.x, a.y, a.z, dx / L, dy / L, dz / L, L) >= L - 0.5;
}

// Bir hedefe olan yürüme uzaklıkları; botlar her hücrede azalan yöne gider.
export function flow(M, target) {
  const { w, h, walk } = M, d = new Int16Array(w * h).fill(-1), q = [target]; if (target < 0 || !walk[target]) return null; d[target] = 0;
  for (let i = 0; i < q.length; i++) { const k = q[i], x = k % w, y = (k / w) | 0; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + a, Y = y + b, n = Y * w + X; if (X >= 0 && Y >= 0 && X < w && Y < h && walk[n] && d[n] < 0) { d[n] = d[k] + 1; q.push(n); } } }
  return d;
}
