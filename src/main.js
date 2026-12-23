import { Vector3, Euler } from '../vendor/three.min.js';
import { Stage, LIFT } from './view/stage.js';
import { World } from './view/world.js';
import { Tracker } from './ar/tracker.js';
import { HostLink, ClientLink, cleanCode } from './net.js';
import { HostMatch, ClientMatch } from './match.js';
import { GAMES, CUP, MAX, BOT_NAMES, botCount } from './sim/index.js';
import { TICK, mmss } from './sim/core.js';
import { track, HALF } from './sim/race.js';
import { rayHit, forward, HPMAX, MAG } from './sim/fps.js';
import { TANK_HP } from './sim/tank.js';
import { Input } from './input.js';
import { sfx, unlock, motor, muted, setMuted, buzz } from './audio.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const COLORS = ['#f0442e', '#1c86dd', '#2fb35c', '#ff9d1c', '#9a5be0'];
const TRACKS = { sahil: 'Sahil', kanyon: 'Kanyon', kis: 'Kış' };
const AREAS = { 60: 'Masa', 110: 'Halı', 180: 'Salon' };
const FPS_CM = 10;                       // nişancıda 1 oyun birimi = 10 cm gerçek dünya
const coarse = matchMedia('(pointer:coarse)').matches;

const video = $('cam'), stage = new Stage($('gl'), video), world = new World(stage), tracker = new Tracker(video), input = new Input(document);
let link = null, isHost = false, me = null, room = null, match = null, useAR = coarse, camError = null, starting = false, screen_ = '';
let attract = null, hudAt = 0, wake = null, lastReady = null, endTimer = 0;

// ---------------------------------------------------------------- küçük arayüz yardımcıları
function show(id) {
  if (screen_ === id) return; screen_ = id;
  for (const s of ['home', 'lobby', 'align', 'hud', 'result']) $(s).hidden = !(s === id || (s === 'hud' && id === 'result'));
  input.enabled = id === 'hud'; if (id !== 'hud') { input.release(); motor(null); $('menudlg').close(); }
}
let toastT; const toast = t => { $('toast').textContent = t; $('toast').classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.remove('on'), 2600); };
const say = (t, p) => { $('msgt').textContent = t; $('msgp').textContent = p; if (!$('msg').open) $('msg').showModal(); };
const busy = t => { $('busy').hidden = !t; $('busy').querySelector('p').textContent = t || ''; };
const restart = (el, c) => { el.classList.remove(c); void el.offsetWidth; el.classList.add(c); };
function banner(t, sub = '', d = 1.5) { const b = $('banner'); b.firstElementChild.textContent = t; b.firstElementChild.classList.toggle('long', t.length > 7); b.lastElementChild.textContent = sub; b.style.setProperty('--d', d + 's'); restart(b, 'go'); }
function pop(t, c = '#ffc933') { const P = $('pops'), b = document.createElement('b'); b.textContent = t; b.style.setProperty('--c', c); b.style.marginLeft = `${(Math.random() - 0.5) * 90}px`; b.style.top = `${(P.childElementCount % 3) * 38}px`; P.append(b); b.addEventListener('animationend', () => b.remove()); while (P.childElementCount > 5) P.firstChild.remove(); }
document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => b.closest('dialog').close()));
document.addEventListener('click', e => { if (e.target.closest('button')) sfx.tap(); });
document.addEventListener('pointerdown', unlock, { capture: true });
document.addEventListener('gesturestart', e => e.preventDefault());

async function keepAwake(on) {
  try { if (on && !wake) { wake = await navigator.wakeLock?.request('screen'); wake?.addEventListener('release', () => { wake = null; }); } else if (!on) { await wake?.release(); wake = null; } } catch { /* pil tasarrufu engelleyebilir */ }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && room) keepAwake(true); });

// ---------------------------------------------------------------- oda
const nick = () => { const n = $('nick').value.trim().slice(0, 12); localStorage.setItem('ar.name', n); return n || 'Oyuncu'; };
const NETERR = {
  'peer-unavailable': 'Bu kodla açık bir oda yok. Kodu kontrol et; oda sahibi sayfayı kapattıysa yeni oda kurmalı.',
  full: `Oda dolu. Bir odada en fazla ${MAX} oyuncu olabilir.`, version: 'Oyunun sürümü farklı. İki telefonda da sayfayı yenile.',
  timeout: 'Bağlantı kurulamadı. Mümkünse iki telefonu da aynı Wi-Fi ağına bağlayıp tekrar dene.', closed: 'Oda kapandı ya da bağlantı koptu.',
  'browser-incompatible': 'Bu tarayıcı desteklenmiyor. Android’de Chrome, iPhone’da Safari kullan.',
};
const netError = e => NETERR[e.message] || 'Sunucuya ulaşılamadı. İnternetini kontrol edip tekrar dene.';

const newRoom = code => ({ code, stage: 'lobby', round: 0, players: [{ id: 'h', name: nick(), color: COLORS[0], ready: false, pts: 0 }], sel: { game: 'race', track: 'sahil', laps: 3, bots: 3, area: 60, marker: 14 }, cast: [], results: null });

async function create(solo) {
  if (starting) return; starting = true; Tracker.askMotion();
  let code = '';
  if (!solo) {
    busy('Oda kuruluyor…');
    link = new HostLink({ join: onJoin, leave: onLeave, message: onHostMessage });
    try { code = await link.open(); } catch (e) { link.close(); link = null; say('Oda kurulamadı', netError(e)); }
    busy('');
  }
  starting = false; if (!solo && !link) return;
  isHost = true; me = 'h'; room = newRoom(code); enterRoom();
}

async function join(code) {
  if (starting) return;
  code = cleanCode(code); if (code.length !== 4) return say('Oda kodu eksik', 'Dört karakterli kodu oda sahibinin ekranında görebilirsin.');
  starting = true; Tracker.askMotion(); busy('Odaya bağlanılıyor…');
  const L = new ClientLink({ message: onClientMessage, lost: why => { leave(); say('Odadan çıkıldı', NETERR[why] || NETERR.closed); } });
  link = L; isHost = false;
  try { await L.open(code, nick()); } catch (e) { L.close(); link = null; room = null; say('Odaya girilemedi', netError(e)); }
  busy(''); starting = false;
}

function enterRoom() { keepAwake(true); lastReady = null; applyRoom(); }

function leave() {
  link?.close(); link = null; room = null; me = null; match = null; isHost = false; clearTimeout(endTimer);
  tracker.stop(); stage.setAR(false); keepAwake(false); startAttract(); show('home');
}

function onJoin(id, name) {
  const used = new Set(room.players.map(p => p.color));
  room.players.push({ id, name, color: COLORS.find(c => !used.has(c)), ready: false, pts: 0 });
  link.send(id, { t: 'you', id }); sfx.lock(); toast(`${name} katıldı`);
  if (room.stage === 'align') recast();
  publish();
}
function onLeave(id) {
  const p = room?.players.find(q => q.id === id); if (!p) return;
  room.players = room.players.filter(q => q !== p); toast(`${p.name} ayrıldı`);
  if (room.stage === 'game') match?.drop(id); else if (room.stage === 'align') recast();
  publish();
}
function onHostMessage(id, m) {
  if (m.t === 'in') { if (room.stage === 'game') match?.receive(id, m); return; }
  if (m.t === 'ready') { const p = room.players.find(q => q.id === id); if (p && p.ready !== !!m.v) { p.ready = !!m.v; publish(); } }
}
function onClientMessage(m) {
  if (m.t === 'you') { me = m.id; return; }
  if (m.t === 'room') { const first = !room; room = m.room; first ? enterRoom() : applyRoom(); return; }
  if (m.t === 's' && match) match.receive(m);
}
function publish() { link?.all({ t: 'room', room }); applyRoom(); }

function recast() {
  const n = botCount(room.sel.game, room.players.length, room.sel.bots), free = COLORS.filter(c => !room.players.some(p => p.color === c));
  room.cast = [...room.players.map(({ id, name, color }) => ({ id, name, color })), ...Array.from({ length: n }, (_, i) => ({ id: 'bot' + i, name: BOT_NAMES[i], color: free[i] || COLORS[i] }))];
}
const opts = () => ({ track: room.sel.track, laps: room.sel.laps });

// Oda durumu değişince ekranı ona uydur. Host ve katılanlar aynı yoldan geçer.
let shown = '';
function applyRoom() {
  const key = `${room.stage}|${room.round}|${room.sel.game}|${room.sel.track}|${room.cast.map(c => c.id).join()}`, changed = key !== shown || screen_ === 'home'; shown = key;
  if (room.stage === 'lobby') { match = null; if (changed) { tracker.stop(); stage.setAR(false); } show('lobby'); drawLobby(); return; }
  const playing = room.cast.some(c => c.id === me);
  if (room.stage === 'align') { match = null; if (changed) { preview(); setMode(useAR); } show('align'); drawAlign(); return; }
  if (room.stage === 'game') {
    if (!playing) { show('lobby'); drawLobby(); return; }           // oyun sürerken gelen oyuncu sıradakini bekler
    if (changed) startMatch();
    return;
  }
  if (room.stage === 'result') { if (!playing && !match) { show('lobby'); drawLobby(); } else { show('result'); drawResult(); } }
}

// ---------------------------------------------------------------- lobi
$('games').innerHTML = Object.values(GAMES).map(g => `<button class="game" data-g="${g.id}"><img src="assets/${g.id}.webp" alt="" width="240" height="206" loading="lazy"><span>${g.name}</span></button>`).join('');
$('games').addEventListener('click', e => { const g = e.target.closest('[data-g]'); if (g && isHost) { room.sel.game = g.dataset.g; publish(); } });
const seg = (key, label, map) => `<div class="opt"><span>${label}</span><div class="seg" data-k="${key}">${Object.entries(map).map(([v, n]) => `<button data-v="${v}" ${isHost ? '' : 'disabled'} class="${String(room.sel[key]) === v ? 'on' : ''}">${n}</button>`).join('')}</div></div>`;
$('opts').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (!b || !isHost) return; const k = b.parentElement.dataset.k; room.sel[k] = k === 'track' ? b.dataset.v : +b.dataset.v; publish(); });

function drawLobby() {
  const { sel, players, code } = room, g = GAMES[sel.game], late = room.stage !== 'lobby';
  $('roombox').style.visibility = code ? '' : 'hidden'; $('share').style.visibility = code ? '' : 'hidden'; $('roomcode').textContent = code;
  for (const b of $('games').children) { b.classList.toggle('sel', b.dataset.g === sel.game); b.disabled = !isHost; }
  $('blurb').textContent = g.blurb;
  $('opts').innerHTML = (sel.game === 'race' ? seg('track', 'Pist', TRACKS) + seg('laps', 'Tur', { 2: '2', 3: '3', 5: '5' }) : '') + seg('bots', sel.game === 'fps' ? 'Dron' : 'Bot', { 0: '0', 1: '1', 2: '2', 3: '3', 4: '4' }) + (sel.game === 'fps' ? '' : seg('area', 'Boyut', AREAS)) + seg('marker', 'İşaretçi', { 7: '7 cm', 14: '14 cm', 20: '20 cm' });
  $('count').textContent = `${players.length}/${MAX}`;
  $('players').innerHTML = players.map(p => `<li><i class="dot" style="--c:${p.color}"></i>${esc(p.name)}<em>${[p.id === me && 'sen', p.id === 'h' && 'oda sahibi', p.pts && `${p.pts} kupa puanı`].filter(Boolean).join(', ')}</em></li>`).join('');
  $('toalign').hidden = !isHost; $('waithost').hidden = isHost; $('waithost').textContent = late ? 'Oyun sürüyor. Sıradakine katılacaksın.' : 'Oda sahibi oyunu seçiyor…';
}
$('toalign').onclick = () => { recast(); room.players.forEach(p => { p.ready = false; }); lastReady = null; room.stage = 'align'; publish(); };
$('leave').onclick = leave;
$('share').onclick = async () => {
  const url = `${location.origin}${location.pathname}?oda=${room.code}`;
  try { if (navigator.share && coarse) await navigator.share({ title: 'AR Salon Oyunları', text: `Oda kodu: ${room.code}`, url }); else { await navigator.clipboard.writeText(url); toast('Davet bağlantısı kopyalandı'); } } catch (e) { if (e.name !== 'AbortError') toast(`Kodu söyle: ${room.code}`); }
};

// ---------------------------------------------------------------- hizalama
const CAMERR = {
  NotAllowedError: 'Kamera izni kapalı. Adres çubuğundaki simgeden Kamera iznini aç, sonra tekrar dene.', SecurityError: 'Kamera izni kapalı. Site ayarlarından Kamera iznini aç.',
  NotFoundError: 'Bu cihazda kamera bulunamadı.', NotReadableError: 'Kamera başka bir uygulamada açık. O uygulamayı kapatıp tekrar dene.', Insecure: 'Kamera yalnızca https adresinde açılır.', Unsupported: 'Bu tarayıcı kamerayı açamıyor. Android’de Chrome, iPhone’da Safari kullan.',
};
function preview() { attract = null; world.load(room.sel.game, GAMES[room.sel.game].create(room.cast, opts(), 1), room.cast, me, { ar: useAR }); }

async function setMode(ar) {
  useAR = ar; camError = null;
  for (const b of $('modeseg').children) b.classList.toggle('on', (b.dataset.m === 'ar') === ar);
  if (ar) {
    try { await tracker.start(); } catch (e) { tracker.stop(); camError = e.name; }
    if (!room || !useAR || room.stage === 'lobby') { if (!room || room.stage === 'lobby') tracker.stop(); return; }
  } else tracker.stop();
  const on = ar && !camError; stage.setAR(on); if (world.root) world.setAR(on);
}
$('modeseg').onclick = e => { const b = e.target.closest('[data-m]'); if (b) setMode(b.dataset.m === 'ar'); };
$('alignmsg').onclick = e => { if (e.target.closest('button')) setMode(true); };
$('alignback').onclick = () => { if (isHost) { room.stage = 'lobby'; publish(); } else leave(); };
$('start').onclick = () => { if (isHost) begin(); };

let alignKey = '';
function drawAlign() {
  $('start').hidden = !isHost; $('waitstart').hidden = isHost;
  const all = room.players.every(p => p.ready);
  $('start').textContent = all ? 'Başlat' : 'Beklemeden başlat';
  $('readylist').innerHTML = room.players.map(p => `<li class="${p.ready ? 'ok' : ''}"><i class="dot" style="--c:${p.color}"></i>${esc(p.name)} ${p.ready ? '✓' : '…'}</li>`).join('');
  $('readylist').hidden = room.players.length < 2;
}
function tickAlign() {
  const live = stage.ar && tracker.state === 'track', ready = !stage.ar ? !useAR : live || (lastReady && tracker.locked);
  const k = camError || tracker.workerError || (!useAR ? '3d' : !stage.ar ? 'open' : live ? 'ok' : 'seek');
  if (k !== alignKey) {
    alignKey = k; const m = $('alignmsg');
    m.className = 'status' + (k === 'ok' || k === '3d' ? ' ok' : camError ? ' bad' : '');
    if (camError) m.innerHTML = `${CAMERR[camError] || `Kamera açılamadı (${esc(camError)}).`}<br><button class="btn small">Tekrar dene</button>`;
    else m.textContent = { '3d': 'Hazır. Oyun telefon ekranında, kamerasız açılacak.', open: 'Kamera açılıyor. İzin sorarsa “İzin ver”e bas.', ok: 'İşaretçi bulundu. Oyun yerine oturdu.', seek: 'Telefonu yerdeki Hiro kâğıdına doğrult. Siyah karenin tamamı görünsün.' }[k] || 'İşaretçi takibi bu tarayıcıda başlatılamadı. “Kamerasız” seçeneğini kullan.';
    $('aim').classList.toggle('ok', k !== 'seek'); if (k === 'ok') { sfx.lock(); buzz(30); }
  }
  if (ready !== lastReady) { lastReady = ready; if (isHost) { room.players[0].ready = ready; publish(); } else link?.send({ t: 'ready', v: ready }); }
}

// ---------------------------------------------------------------- oyun
function begin() { recast(); room.stage = 'game'; room.round++; room.results = null; publish(); }

function startMatch() {
  clearTimeout(endTimer);
  const o = { game: room.sel.game, cast: room.cast, opts: opts(), me, link, onEvent };
  match = isHost ? new HostMatch({ ...o, onEnd: finish }) : new ClientMatch(o);
  world.load(room.sel.game, match.state || GAMES[room.sel.game].create(room.cast, opts(), 1), room.cast, me, { ar: stage.ar }); attract = null;
  const g = GAMES[room.sel.game], fps = g.id === 'fps', e = world.state.ents.find(q => q.id === me);
  input.look.h = e?.h || 0; input.look.p = -0.1; input.release();
  $('btnA').innerHTML = g.buttons.A; $('btnB').textContent = g.buttons.B || ''; $('btnB').hidden = !g.buttons.B;
  $('cross').hidden = !fps; $('point').hidden = true; $('map').hidden = g.id !== 'race'; $('pops').textContent = ''; $('gauge').innerHTML = ''; $('banner').classList.remove('go');
  layoutControls(); show('hud'); hudAt = 0;
  if (useAR && !stage.ar && !camError) setMode(true).then(() => room && layoutControls());   // oyun sürerken gelmiş oyuncunun kamerası henüz kapalı
  banner(g.name, g.id === 'race' ? 'Drift için dönerken basılı tut' : 'Hazır ol', 1.3);
}
function layoutControls() { const fpsAR = room.sel.game === 'fps' && stage.ar; $('joyzone').hidden = fpsAR; input.screenFire = fpsAR; $('hud').classList.toggle('fpsar', fpsAR); }

function finish(standings) {
  const people = standings.filter(s => !s.id.startsWith('bot'));
  let place = 0;
  const rows = standings.map((s, i) => { if (i && !(s.tie != null && s.tie === standings[i - 1].tie)) place = i; const c = room.cast.find(q => q.id === s.id); return { ...s, name: c.name, color: c.color, place: place + 1, pts: CUP[place] || 0 }; });
  for (const s of people) { const p = room.players.find(q => q.id === s.id), r = rows.find(q => q.id === s.id); if (p) { p.pts += r.pts; r.total = p.pts; } }
  endTimer = setTimeout(() => { if (room?.stage === 'game') { room.results = rows; room.stage = 'result'; publish(); } }, 1900);
}

function drawResult() {
  const R = room.results || [], mine = R.find(r => r.id === me);
  $('resulttitle').textContent = !mine ? 'Sonuçlar' : mine.place === 1 ? 'Kazandın!' : `${mine.place}. oldun`;
  $('podium').innerHTML = R.map(r => `<li><i>${r.place}</i><i class="dot" style="--c:${r.color}"></i><span>${esc(r.name)}</span><em>${esc(r.score)}</em><u>+${r.pts}</u></li>`).join('');
  const cup = room.players.filter(p => p.pts).sort((a, b) => b.pts - a.pts);
  $('resultnote').textContent = (cup.length ? `Kupa: ${cup.map(p => `${p.name} ${p.pts}`).join(', ')}` : '') + (isHost ? '' : `${cup.length ? '. ' : ''}Oda sahibi sıradaki oyunu seçecek.`);
  $('again').parentElement.hidden = !isHost;
  if (drawResult.r !== room.round) { drawResult.r = room.round; mine?.place === 1 ? sfx.win() : sfx.lose(); }
}
$('again').onclick = begin;
$('tolobby').onclick = () => { room.stage = 'lobby'; publish(); };

// Joystick yönünü kameranın baktığı yere göre dünyaya çevirir.
const right = new Vector3();
function readInput() {
  const i = input.read(), g = room.sel.game;
  if (g === 'race') return { x: Math.max(-1, Math.min(1, i.x * 1.15)), y: i.y > 0.75 ? -1 : 1, b: i.b };
  if (g === 'fps') {
    if (stage.ar) { const c = stage.cam, e = new Euler().setFromQuaternion(c.quaternion, 'YXZ'); return { x: 0, y: 0, b: tracker.locked ? i.b : 0, pose: [c.position.x, c.position.y - LIFT, c.position.z, e.y, e.x] }; }
    return { x: i.x, y: -i.y, b: i.b, h: input.look.h, p: input.look.p };
  }
  right.set(1, 0, 0).applyQuaternion(stage.cam.quaternion).setY(0).normalize();
  return { x: right.x * i.x - right.z * i.y, y: right.z * i.x + right.x * i.y, b: i.b };
}

// ---------------------------------------------------------------- olaylar: yazı, ses, titreşim
const name = id => room.cast.find(c => c.id === id)?.name || '';
const ITEM = { turbo: '🚀', muz: '🍌', roket: '🎇', kalkan: '🛡️' }, ITEMN = { turbo: 'Turbo', muz: 'Muz', roket: 'Roket', kalkan: 'Kalkan' };
function onEvent(k, d) {
  if (!room) return;
  world.event(k, d);
  const mine = d.id === me, by = d.by === me && d.id !== me, g = room.sel.game;
  switch (k) {
    case 'count': banner(String(d.n), '', 0.95); sfx.count(); break;
    case 'go': banner('BAŞLA!', '', 0.9); sfx.go(); buzz(60); break;
    case 'tick': sfx.count(); break;
    case 'round': banner(`${d.n}. raunt`, '', 1.2); break;
    case 'roundwin': banner(d.id === me ? 'Raunt senin!' : d.id ? `${name(d.id)} aldı` : 'Berabere', '', 2); d.id === me ? sfx.lap() : sfx.fall(); break;
    case 'lap': if (mine) { banner(d.lap === d.of ? 'SON TUR!' : `${d.lap}. TUR`, `${d.time.toFixed(1)} sn${d.rec ? ', en iyi turun' : ''}`); sfx.lap(); buzz(40); } break;
    case 'finish': if (mine) { banner(d.pos === 1 ? 'KAZANDIN!' : `${d.pos}. BİTTİ`, '', 2.2); sfx.win(); buzz([60, 60, 120]); } else toast(`${name(d.id)} ${d.pos}. bitirdi`); break;
    case 'end': if (g !== 'race') banner('BİTTİ!', '', 1.8); motor(null); break;
    case 'coin': if (mine) { sfx.coin(); pop('+1', '#ffd23c'); } break;
    case 'box': if (mine) { sfx.box(); if (d.item) pop(ITEMN[d.item], '#fff'); } break;
    case 'use': if (mine && d.item !== 'turbo') sfx.dash(); break;
    case 'boost': if (mine) { sfx.boost(); pop('TURBO!', '#5fd4ff'); buzz(25); } break;
    case 'spin': if (mine) { sfx.spin(); buzz([80, 40, 80]); pop(d.lost ? `−${d.lost} altın` : 'Savruldun!', '#ff7a66'); } else if (by) { sfx.hit(); pop(`${name(d.id)} savruldu!`); } break;
    case 'shield': if (mine) { sfx.hit(); pop('Kalkan korudu', '#5fd4ff'); } break;
    case 'crash': if (d.ids.includes(me)) { sfx.crash(); buzz(30); } break;
    case 'wall': if (mine) { sfx.crash(); buzz(20); } break;
    case 'reset': if (mine) toast('Piste geri kondun'); break;
    case 'dash': if (mine) sfx.dash(); break;
    case 'pick': if (mine) { d.n > 0 ? sfx.star() : sfx.boom(); pop(d.n > 0 ? `+${d.n}` : `−${-d.n}`, d.n > 0 ? '#ffd23c' : '#ff7a66'); if (d.n < 0) buzz(90); } break;
    case 'steal': if (mine) { sfx.spin(); buzz(80); if (d.n) pop(`−${d.n} yıldız`, '#ff7a66'); } else if (by) { sfx.crash(); pop('Düşürdün!'); } break;
    case 'fire': if (mine) sfx.fire(); break;
    case 'shot': if (mine) { sfx.shot(); buzz(12); } break;
    case 'reload': if (mine) sfx.reload(); break;
    case 'orb': if (g === 'fps') sfx.dash(); break;
    case 'power': if (mine) { sfx.box(); pop(d.k === 'can' ? '+2 can' : 'Üçlü ateş', '#7ef0a0'); } break;
    case 'hit': case 'hurt': if (mine) { sfx.hurt(); restart($('hurt'), 'go'); buzz(70); } else if (by) { sfx.hit(); restart($('cross'), 'hit'); setTimeout(() => $('cross').classList.remove('hit'), 110); } break;
    case 'kill':
      if (mine) { sfx.boom(); restart($('hurt'), 'go'); buzz([120, 50, 120]); banner('VURULDUN', d.by && d.by !== me ? name(d.by) : '', 1.6); }
      else if (by) { sfx.boom(); pop(d.pts ? `+${d.pts} ${name(d.id)}` : `${name(d.id)} vuruldu!`); if (d.streak >= 3) banner(`${d.streak} SERİ!`, '', 1.1); buzz(40); }
      break;
    case 'die': case 'fall': if (mine) { sfx.fall(); buzz(150); banner(k === 'fall' ? 'DÜŞTÜN' : 'ÇARPTIN', d.by && d.by !== me ? name(d.by) : '', 1.5); } else if (by) { sfx.lap(); pop(`${name(d.id)} elendi!`); } break;
    case 'eat': if (mine) sfx.coin(); break;
  }
}

// ---------------------------------------------------------------- göstergeler
const set = (el, html) => { if (el._h !== html) { el._h = html; el.innerHTML = html; } };
function drawHud(s) {
  const g = GAMES[room.sel.game], e = s.ents.find(q => q.id === me), st = g.standings(s), rank = st.findIndex(q => q.id === me) + 1;
  if (!e) return;
  const id = g.id;
  set($('hudmain'), id === 'race' ? `<b>${rank}.<small>/${st.length}</small></b>Tur ${Math.min(s.laps, Math.max(1, e.lap))}/${s.laps}` : id === 'sumo' || id === 'snake' ? `<b>${e.w}<small>/3</small></b>${s.round}. raunt` : `<b>${id === 'tank' ? e.k : e.score}</b>${id === 'tank' ? 'vuruş' : 'puan'}`);
  const left = s.left != null; $('hudtime').textContent = left ? mmss(Math.ceil(s.left)) : id === 'race' ? mmss(s.t) : ''; $('hudtime').classList.toggle('low', left && s.left < 10);
  set($('board'), st.length < 2 ? '' : st.map(q => { const c = room.cast.find(z => z.id === q.id) || {}; return `<li class="${q.id === me ? 'me' : ''}"><i class="dot" style="--c:${c.color}"></i><span>${esc(c.name)}</span><em>${esc(q.score.replace(/ (puan|vuruş|raunt)$/, ''))}</em></li>`; }).join(''));
  const meter = (v, c) => `<div class="meter" style="--v:${Math.max(0, Math.min(1, v)).toFixed(2)};--c:${c}"><i></i></div>`;
  let G = '';
  if (id === 'race') { G = `${e.dr ? meter(e.ch, e.ch > 0.75 ? '#ff7a1a' : e.ch > 0.4 ? '#38b6ff' : '#fff') : ''}<b>${Math.round(Math.hypot(e.vx, e.vz) * 19)} km/s</b><span>🪙 ${e.coin}</span>`; set($('btnA'), e.item ? `<small>${ITEM[e.item]}</small>` : g.buttons.A); $('btnA').classList.toggle('off', !e.item); }
  if (id === 'tank') G = `${meter(e.hp / TANK_HP, e.hp > 1 ? '#4fd27a' : '#f0442e')}<span>${e.dead ? 'Geri geliyorsun…' : e.tri ? 'Üçlü ateş' : 'Can'}</span>`;
  if (id === 'collect' || id === 'sumo') { G = `${meter(1 - e.cd / 1.8, '#5fd4ff')}<span>${e.cd ? 'Doluyor' : 'Atılmaya hazır'}</span>`; $('btnA').classList.toggle('off', e.cd > 0); }
  if (id === 'snake') { G = `<b>${Math.floor(e.len)}</b><span>${e.dead ? 'Elendin' : 'uzunluk'}</span>`; $('btnA').classList.toggle('off', e.len <= 7); }
  if (id === 'fps') {
    G = `${meter(e.hp / HPMAX, e.hp > 35 ? '#4fd27a' : '#f0442e')}<b>${e.rl ? '…' : e.ammo}<small>/${MAG}</small></b><span>${e.dead ? `${Math.ceil(e.dead)} sn sonra dönüyorsun` : e.rl ? 'Dolduruluyor' : `Can ${e.hp}`}</span>`; $('btnA').classList.toggle('off', !!(e.dead || e.rl));
    pointer(s, e); const f = forward(e); $('cross').classList.toggle('on', s.ents.some(o => o !== e && !o.dead && rayHit(e, f, o) < 90));
  }
  if (id !== 'race' && id !== 'collect' && id !== 'sumo' && id !== 'snake' && id !== 'fps') $('btnA').classList.toggle('off', !!e.dead);
  set($('gauge'), G);
  if (id === 'race') { drawMap(s); }
}

// En yakın rakip kadraj dışındaysa nişangâhın çevresindeki ok onun yönünü gösterir.
const tmp = new Vector3();
function pointer(s, e) {
  const o = s.ents.filter(q => q !== e && !q.dead).sort((a, b) => Math.hypot(a.x - e.x, a.z - e.z) - Math.hypot(b.x - e.x, b.z - e.z))[0], el = $('point');
  if (!o || e.dead) { el.hidden = true; return; }
  tmp.set(o.x, o.y + stage.root.position.y, o.z); stage.cam.worldToLocal(tmp);
  const t = Math.tan(stage.cam.fov * Math.PI / 360), inView = tmp.z < 0 && Math.abs(tmp.x) < -tmp.z * t * stage.cam.aspect * 0.95 && Math.abs(tmp.y) < -tmp.z * t * 0.95;
  el.hidden = inView; if (!inView) el.style.transform = `rotate(${Math.atan2(tmp.x, tmp.y)}rad) translateY(-86px)`;
}

let mapBg;
function drawMap(s) {
  const c = $('map'), x = c.getContext('2d'), K = track(s.track), S = 9, X = v => 110 - v * S, Z = v => 88 - v * S;
  if (mapBg?.k !== s.track) {
    mapBg = Object.assign(document.createElement('canvas'), { width: 220, height: 176, k: s.track }); const b = mapBg.getContext('2d');
    for (const [w, col] of [[HALF * 2 * S + 8, '#141c33d9'], [HALF * 2 * S - 4, '#fff8ea']]) { b.strokeStyle = col; b.lineWidth = w; b.lineJoin = 'round'; b.beginPath(); K.pts.forEach((p, i) => b[i ? 'lineTo' : 'moveTo'](X(p.x), Z(p.z))); b.closePath(); b.stroke(); }
    const q = K.pts[0]; b.fillStyle = '#f0442e'; b.save(); b.translate(X(q.x), Z(q.z)); b.rotate(-q.h); b.fillRect(-10, -3, 20, 6); b.restore();
  }
  x.clearRect(0, 0, 220, 176); x.drawImage(mapBg, 0, 0);
  for (const e of [...s.ents].sort(a => a.id === me ? 1 : -1)) { x.beginPath(); x.arc(X(e.x), Z(e.z), e.id === me ? 11 : 8, 0, 7); x.fillStyle = room.cast.find(q => q.id === e.id)?.color || '#999'; x.fill(); x.lineWidth = 3; x.strokeStyle = e.id === me ? '#141c33' : '#fff'; x.stroke(); }
}

$('menu').onclick = () => { $('mview').textContent = stage.ar ? 'Kamerasız görünüme geç' : 'Kamera görünümüne geç'; $('msound').textContent = muted ? 'Sesi aç' : 'Sesi kapat'; $('mquit').textContent = isHost ? 'Oyunu bitir, lobiye dön' : 'Odadan çık'; $('menudlg').showModal(); };
$('mview').onclick = async () => { $('menudlg').close(); const to3d = stage.ar; await setMode(!to3d); if (camError) { say('Kamera açılamadı', CAMERR[camError] || camError); await setMode(false); } if (room) layoutControls(); };
$('msound').onclick = () => { setMuted(!muted); $('msound').textContent = muted ? 'Sesi aç' : 'Sesi kapat'; };
$('mquit').onclick = () => { $('menudlg').close(); clearTimeout(endTimer); if (isHost) { room.stage = 'lobby'; publish(); } else leave(); };

// ---------------------------------------------------------------- ana ekran
function startAttract() {
  const cast = COLORS.map((color, i) => ({ id: 'bot' + i, name: BOT_NAMES[i] || 'Limon', color })), tr = ['sahil', 'kanyon', 'kis'][Math.random() * 3 | 0], g = GAMES.race;
  attract = { g, s: g.create(cast, { track: tr, laps: 99 }, 5), mem: {}, acc: 0 }; attract.s.phase = 'play';
  world.load('race', attract.s, cast, null, { ar: false });
}
$('homeform').onsubmit = e => { e.preventDefault(); document.activeElement?.blur(); join($('code').value); };
$('create').onclick = () => create(false); $('solo').onclick = () => create(true); $('howbtn').onclick = () => $('how').showModal();
$('code').oninput = e => { e.target.value = cleanCode(e.target.value); };
$('nick').value = localStorage.getItem('ar.name') || '';

// ---------------------------------------------------------------- döngü
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (attract) {
    if (screen_ !== 'home') return;                      // lobi opak: arkada boşuna çizme
    attract.acc += dt; for (; attract.acc >= TICK; attract.acc -= TICK) { const s = attract.s, inp = {}; for (const e of s.ents) inp[e.id] = attract.g.bot(s, e, attract.mem[e.id] ||= {}); attract.g.step(s, inp, TICK, (k, d) => { if (k !== 'finish') world.event(k, d); }); }
    world.sync(attract.s, dt); world.orbit(dt); stage.render(dt); return;
  }
  if (!room || screen_ === 'lobby' || !world.root) return;
  if (stage.ar) {
    tracker.update(dt); stage.lens();
    const k = room.sel.marker / (room.sel.game === 'fps' ? FPS_CM : room.sel.area / 24.6);
    stage.cam.position.copy(tracker.pos).multiplyScalar(k); stage.cam.quaternion.copy(tracker.quat); world.root.visible = tracker.locked;
  } else world.root.visible = true;
  if (room.stage === 'align') tickAlign();
  if (match) {
    match.update(dt, screen_ === 'hud' && !$('menudlg').open ? readInput() : { x: 0, y: 0, b: 0, ...(room.sel.game === 'fps' ? { h: input.look.h, p: input.look.p } : {}) });
    if (!room) return;                                   // oyun bu karede kapandı
  }
  const s = match?.state || world.state; world.armed = screen_ === 'hud' || screen_ === 'result'; world.sync(s, dt);
  if (!stage.ar) { const e = s.ents.find(q => q.id === me); world.camera(dt, e && room.sel.game === 'fps' ? { x: e.x, y: e.y, z: e.z, h: input.look.h, p: input.look.p } : null); }
  if (screen_ === 'hud' && match?.state && now > hudAt) {
    hudAt = now + 90;
    const far = stage.ar && (!tracker.locked || (room.sel.game !== 'fps' && tracker.state === 'hold' && tracker.lostFor > 2)), wrong = room.sel.game === 'race' && s.ents.find(q => q.id === me)?.wrong > 0.9;
    $('lost').textContent = wrong ? 'Ters yöndesin!' : 'İşaretçiyi kadraja al'; $('lost').classList.toggle('on', far || !!wrong);
    drawHud(s); const e = s.ents.find(q => q.id === me);
    if (e && (room.sel.game === 'race' || room.sel.game === 'tank' || room.sel.game === 'collect') && s.phase === 'play' && !e.dead) motor(Math.min(1, Math.hypot(e.vx, e.vz) / 7)); else motor(null);
  }
  stage.render(dt);
}
startAttract(); show('home'); requestAnimationFrame(frame);
const inv = cleanCode(new URLSearchParams(location.search).get('oda')); if (inv.length === 4) { $('code').value = inv; toast(`${inv} odasına davetlisin. Katıl’a bas.`); }

// Otomatik testler için salt okunur pencere.
window.__ar = { get room() { return room; }, get match() { return match; }, tracker, stage, world, input, get me() { return me; } };
