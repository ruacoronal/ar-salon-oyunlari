// CS 1.6 düzeninde göstergeler: radar, süre, skor, can/zırh, para, mermi, öldürme listesi, satın alma.
import { GUNS, GEAR, MAPS, gun, siteAt, canBuy, foes, isBot } from './sim/fps.js';
import { sees } from './sim/fpsdata.js';
import { mmss } from './sim/core.js';
import { set, CROSS } from './settings.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const put = (el, h) => { if (el._h !== h) { el._h = h; el.innerHTML = h; } };
const icon = id => `<img src="assets/w-${id}.webp" alt="">`;
const SVG = {
  hp: '<svg viewBox="0 0 24 24"><path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z"/></svg>', ar: '<svg viewBox="0 0 24 24"><path d="M12 2l8 3v6c0 5.5-3.4 9.3-8 11-4.6-1.7-8-5.5-8-11V5z"/></svg>', arh: '<svg viewBox="0 0 24 24"><path d="M12 2l8 3v6c0 5.5-3.4 9.3-8 11-4.6-1.7-8-5.5-8-11V5z"/><path d="M7 12a5 5 0 0110 0v1H7z" fill="#0009"/></svg>',
  c4: '<svg viewBox="0 0 24 24"><path d="M3 8h18v11H3zM7 5h10v2H7z"/><path d="M6 11h7v3H6z" fill="#000a"/></svg>', kit: '<svg viewBox="0 0 24 24"><path d="M8 3l4 8 4-8h3l-5 10 3 8h-3l-2-6-2 6H7l3-8L5 3z"/></svg>', skull: '<svg viewBox="0 0 24 24"><path d="M12 2a9 9 0 00-9 9c0 3.6 2 5.7 4 7v3h10v-3c2-1.3 4-3.4 4-7a9 9 0 00-9-9zM8.5 14a2.3 2.3 0 110-4.6 2.3 2.3 0 010 4.600zm7 0a2.3 2.3 0 110-4.6 2.3 2.3 0 010 4.600z"/></svg>', head: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="6"/><path d="M12 1v6M12 17v6M1 12h6M17 12h6" stroke="currentColor" stroke-width="2.5"/></svg>',
};
export const TEAMS = ['Özel Tim', 'Baskıncılar'];
const SHOP = [['Tabancalar', ['p9', 'deagle']], ['Yakın mesafe', ['mp5', 'pompali']], ['Tüfekler', ['ak', 'm4', 'awp']], ['Ekipman', ['kevlar', 'kask', 'he', 'flas', 'kit']]];

export class CsHud {
  constructor(send) {
    this.send = send; this.feed = []; this.rad = $('radar').getContext('2d'); this.scoreOpen = false; this.last = {};
    $('buybtn').onclick = () => this.shop(true); $('buyclose').onclick = () => this.shop(false); $('cstime').onclick = () => this.score(!this.scoreOpen); $('scores').onclick = () => this.score(false);
    $('buylist').onclick = e => { const b = e.target.closest('[data-i]'); if (b) this.send('b:' + b.dataset.i); };
    $('slots').onclick = e => { const b = e.target.closest('[data-s]'); if (b) this.send('w:' + b.dataset.s); };
  }
  open(names, me) { this.names = names; this.me = me; this.feed = []; put($('feed'), ''); this.shop(false); this.score(false); this.mapBg = null; $('flash').style.opacity = 0; $('scope').hidden = true; $('cs').style.setProperty('--x', CROSS[set.cross]); $('hitmark').classList.remove('go'); }
  shop(v) { if (v && this.state && !canBuy(this.state, this.ent)) v = false; $('buy').hidden = !v; if (v) this.drawShop(); }
  score(v) { this.scoreOpen = v; $('scores').hidden = !v; if (v) this.drawScores(); }

  kill(d) {
    const s = this.state, n = id => { const e = s?.ents.find(q => q.id === id), c = this.names[id]; return `<span class="t${e?.team ?? 0} ${id === this.me ? 'me' : ''}">${esc(c || '')}</span>`; };
    this.feed.push({ t: performance.now(), h: `<li class="${d.by === this.me || d.id === this.me ? 'mine' : ''}">${d.by && d.by !== d.id ? n(d.by) : ''}${d.help ? ` + ${n(d.help)}` : ''}${GUNS[d.w] || d.w === 'he' ? icon(d.w) : `<i>${SVG[d.w === 'c4' ? 'c4' : 'skull']}</i>`}${d.part === 'kafa' ? `<i class="hs">${SVG.head}</i>` : ''}${n(d.id)}</li>` });
    if (this.feed.length > 5) this.feed.shift();
  }
  hit(part, dead) { const h = $('hitmark'); h.className = part === 'kafa' ? 'head' : dead ? 'dead' : ''; void h.offsetWidth; h.classList.add('go'); }
  hurtFrom(e, from) { const el = $('dmgdir'); if (!from) return; el.style.transform = `rotate(${-(Math.atan2(-(from.x - e.x), -(from.z - e.z)) - e.h)}rad)`; el.classList.remove('go'); void el.offsetWidth; el.classList.add('go'); }
  flash(q) { const f = $('flash'); f.style.transition = 'none'; f.style.opacity = Math.min(1, q * 1.15); void f.offsetWidth; f.style.transition = `opacity ${1 + q * 2}s ease-in ${q * 0.9}s`; f.style.opacity = 0; }

  draw(s, e, px) {
    this.state = s; this.ent = e; const now = performance.now(), dm = s.mode === 'dm', g = gun(e);
    // Üst: skor ve süre
    const B = s.bomb, planted = B?.st === 'kurulu', T = dm ? s.left : s.sub === 'live' && planted ? null : s.st, live = [0, 0]; for (const o of s.ents) if (!o.dead) live[o.team]++;
    put($('cstime'), dm ? `<b class="solo">${e.k}<small>/25</small></b><span class="${s.left < 11 ? 'red' : ''}">${mmss(Math.ceil(s.left))}</span><b class="solo r">${this.rank(s)}.</b>` : `<b class="ct">${s.sc[0]}<small>${live[0]}</small></b><span class="${planted ? 'red' : s.sub === 'live' && s.st < 11 ? 'red' : s.sub === 'buy' ? 'wait' : ''}">${planted ? SVG.c4 : mmss(Math.max(0, Math.ceil(T)))}</span><b class="tr">${s.sc[1]}<small>${live[1]}</small></b>`);
    // Alt sol: can, zırh, para
    put($('vitals'), `<div class="${e.hp <= 25 ? 'low' : ''}">${SVG.hp}<b>${e.hp}</b></div><div>${e.hm ? SVG.arh : SVG.ar}<b>${e.ar}</b></div>`);
    put($('cash'), dm ? '' : `$ ${e.$}`); if (this.last.$ != null && e.$ !== this.last.$ && !dm) { const d = e.$ - this.last.$, c = $('cashd'); c.textContent = `${d > 0 ? '+' : '−'}$${Math.abs(d)}`; c.className = d > 0 ? 'up' : 'down'; void c.offsetWidth; c.classList.add('go'); } this.last.$ = e.$;
    // Alt orta: mermi ve silahlar
    put($('ammo'), g.mag ? `<b class="${e.mag[e.cur] <= g.mag * 0.2 ? 'low' : ''}">${e.rl ? '…' : e.mag[e.cur]}</b><i></i><span>${dm ? '∞' : e.res[e.cur]}</span>` : '<b>—</b>');
    put($('slots'), e.w.map((w, i) => w ? `<button data-s="${i}" class="${i === e.cur ? 'on' : ''}" aria-label="${GUNS[w].n}">${icon(w)}</button>` : '').join('') + (e.c4 ? `<i class="c4 ${siteAt(s, e) ? 'blink' : ''}">${SVG.c4}</i>` : '') + (e.kit ? `<i class="kit">${SVG.kit}</i>` : ''));
    for (const [id, n] of [['padhe', e.he], ['padfl', e.fl]]) { $(id).hidden = !n; $(id).dataset.n = n > 1 ? n : ''; }
    $('padscope').hidden = !g.zoom; $('padreload').classList.toggle('off', !g.mag || e.mag[e.cur] >= g.mag || !!e.rl || !e.res[e.cur]);
    const buyable = canBuy(s, e); $('buybtn').hidden = !buyable; if (!buyable && !$('buy').hidden) this.shop(false); else if (!$('buy').hidden) this.drawShop();
    // Bağlama göre: bomba kur / sök
    const use = s.mode === 'bomba' && !e.dead && s.sub !== 'buy' && ((e.c4 && siteAt(s, e)) ? 'BOMBAYI KUR' : planted && e.team === 0 && Math.hypot(e.x - B.x, e.z - B.z) < 13 ? 'İMHA ET' : ''); $('paduse').hidden = !use; if (use && $('paduse').textContent !== use) $('paduse').textContent = use;
    const act = e.act > 0; $('progress').hidden = !act; if (act) { $('progress').firstElementChild.style.width = `${Math.min(100, e.act * 100)}%`; }
    // Nişangâh açıklığı gerçek saçılmadır
    const sp = Math.hypot(e.vx, e.vz) / 40, spread = g.melee ? 0 : (g.spr * (1 + sp * (g.mv || 1)) + e.heat * 0.55 + (e.vy ? 0.05 : 0)) * px, X = $('cscross'); X.hidden = !!e.dead || (!!g.zoom) || act; X.classList.toggle('lock', !!e.tg); X.style.setProperty('--g', `${Math.min(70, 5 + spread).toFixed(1)}px`); $('scope').hidden = !(e.sc && g.zoom && !e.dead);
    put($('feed'), (this.feed = this.feed.filter(f => now - f.t < 5500)).map(f => f.h).join(''));
    const k = e.dead ? s.ents.find(o => o.id === this.killer) : null; put($('spec'), e.dead ? `${k ? `${esc(this.names[k.id])} seni vurdu` : 'Öldün'}<small>${dm ? `${Math.max(1, Math.ceil(3.5 - e.dead))} sn sonra dönüyorsun` : 'Sıradaki raunt başlayınca dönersin'}</small>` : '');
    if (this.scoreOpen) this.drawScores(); this.radar(s, e);
  }
  rank(s) { return [...s.ents].sort((a, b) => b.k - a.k || a.d - b.d).findIndex(o => o.id === this.me) + 1; }

  drawShop() {
    const s = this.state, e = this.ent, free = s.mode === 'dm'; $('buycash').textContent = free ? 'Ücretsiz' : `$ ${e.$}`;
    put($('buylist'), SHOP.map(([t, L]) => `<section><h3>${t}</h3>${L.filter(i => !GEAR[i]?.ct || e.team === 0 && s.mode === 'bomba').map(i => { const it = GUNS[i] || GEAR[i], has = GUNS[i] ? e.w[GUNS[i].slot] === i : i === 'kevlar' ? e.ar >= 100 : i === 'kask' ? e.ar >= 100 && e.hm : i === 'he' ? e.he : i === 'flas' ? e.fl >= 2 : e.kit; return `<button data-i="${i}" class="${has ? 'has' : ''}" ${!free && e.$ < it.price && !has ? 'disabled' : ''}>${GUNS[i] || i === 'he' || i === 'flas' ? icon(i) : SVG[i === 'kit' ? 'kit' : i === 'kask' ? 'arh' : 'ar']}<span>${it.n}</span><em>${has ? 'Var' : free ? '' : `$${it.price}`}</em></button>`; }).join('')}</section>`).join(''));
  }
  drawScores() {
    const s = this.state; if (!s) return; const row = o => `<tr class="${o.id === this.me ? 'me' : ''} ${o.dead ? 'dead' : ''}"><td>${esc(this.names[o.id] || '')}${o.c4 && this.ent.team === 1 ? ' ●' : ''}</td><td>${o.k}</td><td>${o.d}</td><td>${o.a}</td><td>${s.mode === 'dm' || o.team !== this.ent.team ? '' : `$${o.$}`}</td></tr>`, L = [...s.ents].sort((a, b) => b.k - a.k || a.d - b.d), head = '<tr><th>Oyuncu</th><th>Öldürme</th><th>Ölüm</th><th>Asist</th><th></th></tr>';
    put($('scores'), s.mode === 'dm' ? `<table>${head}${L.map(row).join('')}</table>` : [0, 1].map(t => `<div class="t${t}"><h3>${TEAMS[t]}<b>${s.sc[t]}</b></h3><table>${head}${L.filter(o => o.team === t).map(row).join('')}</table></div>`).join(''));
  }

  radar(s, e) {
    const c = this.rad, M = MAPS[s.map], W = 220, k = 0.62;
    if (!this.mapBg) { const g = this.mapBg = document.createElement('canvas'); g.width = M.sx * 2 * k; g.height = M.sz * 2 * k; const x = g.getContext('2d'); x.fillStyle = 'rgba(70,120,70,.5)'; x.fillRect(0, 0, g.width, g.height); for (const b of M.boxes) { x.fillStyle = b.k === '#' ? 'rgba(10,20,12,.92)' : 'rgba(150,190,130,.75)'; x.fillRect((b.x0 + M.sx) * k, (b.z0 + M.sz) * k, (b.x1 - b.x0) * k, (b.z1 - b.z0) * k); } x.font = '700 24px Saira'; x.textAlign = 'center'; x.textBaseline = 'middle'; for (const q of ['A', 'B']) if (M[q]) { x.fillStyle = '#ffb02a'; x.fillText(q, (M[q].x + M.sx) * k, (M[q].z + M.sz) * k); } }
    c.clearRect(0, 0, W, W); c.save(); c.beginPath(); c.arc(110, 110, 106, 0, 7); c.fillStyle = 'rgba(16,34,18,.55)'; c.fill(); c.clip(); c.translate(110, 110); c.rotate(e.h); c.translate(-e.x * k, -e.z * k); c.drawImage(this.mapBg, -M.sx * k, -M.sz * k);
    const dot = (x, z, col, r) => { c.fillStyle = col; c.beginPath(); c.arc(x * k, z * k, r, 0, 7); c.fill(); c.strokeStyle = '#000a'; c.lineWidth = 2; c.stroke(); }, mates = s.ents.filter(o => !o.dead && (o === e || !foes(s, e, o)));
    const now = s.t; for (const o of s.ents) { if (o.dead || o === e) continue; if (!foes(s, e, o)) { dot(o.x, o.z, o.c4 ? '#ffb02a' : '#58e06a', 7); continue; } if (mates.some(m => { const a = Math.atan2(-(o.x - m.x), -(o.z - m.z)) - m.h; return Math.cos(a) > 0.5 && sees(M, m, o); })) (this.spot ||= {})[o.id] = { t: now, x: o.x, z: o.z }; const p = this.spot?.[o.id]; if (p && now - p.t < 1.2 && now >= p.t) dot(p.x, p.z, '#ff3b2a', 7); }
    // Son görülen en yakın düşman kadraj dışındaysa nişangâhın çevresindeki ok ona döner.
    let near = null, nd = 1e9; for (const o of s.ents) { const p = this.spot?.[o.id]; if (o.dead || !foes(s, e, o) || !p || now - p.t > 2.5 || now < p.t) continue; const d = Math.hypot(p.x - e.x, p.z - e.z); if (d < nd) { nd = d; near = p; } }
    const el = $('foedir'), a = near && Math.atan2(-(near.x - e.x), -(near.z - e.z)) - e.h, off = near && Math.cos(a) < 0.93 && !e.dead; el.hidden = !off || !set.help; if (off) el.style.transform = `rotate(${-a}rad)`;
    const B = s.bomb; if (B && (B.st === 'kurulu' || (B.st === 'yerde' && e.team === 1))) dot(B.x, B.z, Math.floor(now * 4) % 2 ? '#ff3b2a' : '#ffd84a', 9);
    c.restore(); c.fillStyle = '#eaffea'; c.beginPath(); c.moveTo(110, 98); c.lineTo(119, 120); c.lineTo(110, 114); c.lineTo(101, 120); c.fill(); c.strokeStyle = 'rgba(120,220,130,.75)'; c.lineWidth = 3; c.beginPath(); c.arc(110, 110, 105, 0, 7); c.stroke();
  }
}
export { isBot };
