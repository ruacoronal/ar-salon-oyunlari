// Anlık görüntü farkı: kanal sıralı ve güvenilir olduğundan yalnız değişen alanlar yollanır.
export const round = (v) => typeof v === 'number' ? (Number.isInteger(v) ? v : Math.round(v * 1000) / 1000) : Array.isArray(v) ? v.map(round) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, round(x)])) : v;
const obj = v => v && typeof v === 'object';

export function diff(a, b) {
  if (a === b) return undefined;
  if (!obj(a) || !obj(b) || Array.isArray(a) !== Array.isArray(b)) return obj(b) ? { $v: b } : b === undefined ? null : b;
  if (Array.isArray(b)) {
    if (a.length !== b.length || !b.some(obj)) return a.length === b.length && a.every((v, i) => v === b[i]) ? undefined : { $v: b };
    const o = {}; let n = 0; b.forEach((v, i) => { const d = diff(a[i], v); if (d !== undefined) { o[i] = d; n++; } }); return n ? { $a: o } : undefined;
  }
  const o = {}, del = []; let n = 0;
  for (const k in b) { const d = diff(a[k], b[k]); if (d !== undefined) { o[k] = d; n++; } }
  for (const k in a) if (!(k in b)) del.push(k);
  return n || del.length ? { $o: o, ...(del.length ? { $d: del } : {}) } : undefined;
}
export function patch(a, d) {
  if (d === undefined) return a;
  if (!obj(d)) return d;
  if ('$v' in d) return d.$v;
  if (d.$a) { const o = a.slice(); for (const i in d.$a) o[i] = patch(a[i], d.$a[i]); return o; }
  const o = { ...a }; for (const k in d.$o) o[k] = patch(a[k], d.$o[k]); for (const k of d.$d || []) delete o[k]; return o;
}
