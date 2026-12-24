// Oyuncunun kendi telefonunda saklanan tercihleri.
const DEF = { sens: 1, help: 2, fire: 1, shop: 1, vib: 1, left: 0, grid: 0, gfx: 1, cross: 'yesil', invert: 0, engine: 1, steer: 'yon' };
export const set = { ...DEF };
try { Object.assign(set, JSON.parse(localStorage.getItem('ar.set') || '{}')); } catch { /* bozuk kayıt: varsayılanlar */ }
export const save = () => localStorage.setItem('ar.set', JSON.stringify(set));
export const CROSS = { yesil: '#35ff4b', sari: '#ffe03a', mavi: '#4fd8ff', beyaz: '#ffffff', kirmizi: '#ff4a3a' };
export const FORM = [
  ['sens', 'Nişan hassasiyeti', { 0.5: 'Düşük', 1: 'Orta', 1.6: 'Yüksek', 2.4: 'Çok yüksek' }],
  ['help', 'Kontrol yardımı', { 2: 'Tam', 1: 'Az', 0: 'Kapalı' }], ['fire', 'Otomatik ateş', { 1: 'Açık', 0: 'Kapalı' }], ['shop', 'Otomatik alışveriş', { 1: 'Açık', 0: 'Kapalı' }], ['invert', 'Dikey bakış', { 0: 'Normal', 1: 'Ters' }],
  ['cross', 'Nişangâh', { yesil: 'Yeşil', sari: 'Sarı', mavi: 'Mavi', beyaz: 'Beyaz' }],
  ['steer', 'Araç kontrolü', { yon: 'Yöne sür', dir: 'Direksiyon' }], ['left', 'Düğmeler', { 0: 'Sağ el', 1: 'Sol el' }], ['vib', 'Titreşim', { 1: 'Açık', 0: 'Kapalı' }],
  ['gfx', 'Grafik', { 1: 'Yüksek', 0: 'Akıcı' }], ['grid', 'Zemin ızgarası', { 0: 'Kapalı', 1: 'Açık' }], ['engine', 'Oda takibi', { 1: '8th Wall', 0: 'Yalın' }],
];
