import { Vector3, Euler, Plane, Raycaster, Vector2 } from '../vendor/three.min.js';
import { Stage, LIFT } from './view/stage.js';
import { World } from './view/world.js';
import { FloorGrid } from './view/grid.js';
import { Tracker } from './ar/tracker.js';
import { HostLink, ClientLink, cleanCode } from './net.js';
import { HostMatch, ClientMatch } from './match.js';
import { GAMES, CUP, MAX, BOT_NAMES, botCount } from './sim/index.js';
import { TICK, mmss, wrap, clamp } from './sim/core.js';
import { track, HALF } from './sim/race.js';
import { gun, GUNS, hitBody, aimDir, foes } from './sim/fps.js';
import { TANK_HP, POWERS } from './sim/tank.js';
import { Input } from './input.js';
import { CsHud, TEAMS } from './cshud.js';
import { set, save, FORM } from './settings.js';
import { sfx, unlock, motor, muted, setMuted, buzz as rumble, listener } from './audio.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const COLORS = ['#f0442e', '#1c86dd', '#2fb35c', '#ff9d1c', '#9a5be0'];
const FPS_CM = 10;                       // nişancıda 1 oyun birimi = 10 cm gerçek dünya
const coarse = matchMedia('(pointer:coarse)').matches;
const buzz = p => { if (set.vib) rumble(p); };

const video = $('cam'), stage = new Stage($('gl'), video), world = new World(stage), grid = new FloorGrid(stage), tracker = new Tracker(video, $('xr')), input = new Input();
let link = null, isHost = false, me = null, room = null, match = null, useAR = coarse, camError = null, starting = false, screen_ = '';
let attract = null, hudAt = 0, wake = null, lastReady = null, endTimer = 0;
const isFps = () => room?.sel.game === 'fps';
const unitCm = () => isFps() ? FPS_CM : room.sel.area;

// ---------------------------------------------------------------- küçük arayüz yardımcıları
function show(id) {
  if (screen_ === id) return; screen_ = id;
  for (const s of ['home', 'lobby', 'align', 'hud', 'result']) $(s).hidden = !(s === id || (s === 'hud' && id === 'result'));
  input.enabled = id === 'hud'; if (id !== 'hud') { input.release(); input.unlock(); motor(null); $('menudlg').close(); }
}
let toastT; const toast = t => { $('toast').textContent = t; $('toast').classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.remove('on'), 2600); };
const say = (t, p) => { $('msgt').textContent = t; $('msgp').textContent = p; if (!$('msg').open) $('msg').showModal(); };
const busy = t => { $('busy').hidden = !t; $('busy').querySelector('p').textContent = t || ''; };
const restart = (el, c) => { el.classList.remove(c); void el.offsetWidth; el.classList.add(c); };
function banner(t, sub = '', d = 1.5) { const b = $('banner'); b.firstElementChild.textContent = t; b.firstElementChild.classList.toggle('long', t.length > 7); b.lastElementChild.textContent = sub; b.style.setProperty('--d', d + 's'); restart(b, 'go'); }
function pop(t, c = '#ffc933') { const P = $('pops'), b = document.createElement('b'); b.textContent = t; b.style.setProperty('--c', c); b.style.marginLeft = `${(Math.random() - 0.5) * 90}px`; b.style.top = `${(P.childElementCount % 3) * 38}px`; P.append(b); b.addEventListener('animationend', () => b.remove()); while (P.childElementCount > 5) P.firstChild.remove(); }
document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => b.closest('dialog').close()));
document.addEventListener('click', e => { if (e.target.closest('button') && !e.target.closest('.pad')) sfx.tap(); });
document.addEventListener('pointerdown', unlock, { capture: true });
document.addEventListener('gesturestart', e => e.preventDefault());

async function keepAwake(on) {
  try { if (on && !wake) { wake = await navigator.wakeLock?.request('screen'); wake?.addEventListener('release', () => { wake = null; }); } else if (!on) { await wake?.release(); wake = null; } } catch { /* pil tasarrufu engelleyebilir */ }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && room) keepAwake(true); });

// ---------------------------------------------------------------- ayarlar
function openSettings() {
  $('setform').innerHTML = FORM.map(([k, label, map]) => `<div class="opt"><span>${label}</span><div class="seg" data-k="${k}">${Object.keys(map).sort((a, b) => a - b || 0).map(v => `<button data-v="${v}" class="${String(set[k]) === v ? 'on' : ''}">${map[v]}</button>`).join('')}</div></div>`).join('');
  if (!$('sets').open) $('sets').showModal();
}
$('setform').onclick = e => { const b = e.target.closest('[data-v]'); if (!b) return; const k = b.parentElement.dataset.k, v = b.dataset.v; set[k] = isNaN(+v) ? v : +v; save(); applySettings(k); openSettings(); };
function applySettings(k) {
  stage.quality(!!set.gfx); world.left = !!set.left; $('hud').classList.toggle('left', !!set.left); $('cs').style.setProperty('--x', { yesil: '#35ff4b', sari: '#ffe03a', mavi: '#4fd8ff', beyaz: '#ffffff' }[set.cross]);
  if (room && match) layoutControls();
  if (k === 'engine' && tracker.state !== 'off') { tracker.stop(); setMode(true); }
}
$('setbtn').onclick = $('mset').onclick = openSettings;

// ---------------------------------------------------------------- oda
const nick = () => { const n = $('nick').value.trim().slice(0, 12); localStorage.setItem('ar.name', n); return n || 'Oyuncu'; };
const NETERR = {
  'peer-unavailable': 'Bu kodla açık bir oda yok. Kodu kontrol et; oda sahibi sayfayı kapattıysa yeni oda kurmalı.',
  full: `Oda dolu. Bir odada en fazla ${MAX} oyuncu olabilir.`, version: 'Oyunun sürümü farklı. İki telefonda da sayfayı yenile.',
  timeout: 'Bağlantı kurulamadı. Mümkünse iki telefonu da aynı Wi-Fi ağına bağlayıp tekrar dene.', closed: 'Oda kapandı ya da bağlantı koptu.',
  'browser-incompatible': 'Bu tarayıcı desteklenmiyor. Android’de Chrome, iPhone’da Safari kullan.',
};
const netError = e => NETERR[e.message] || 'Sunucuya ulaşılamadı. İnternetini kontrol edip tekrar dene.';
const SEL = { game: 'fps', track: 'sahil', laps: 3, bots: 3, area: 5, marker: 14, mode: 'bomba', map: 'tozlu', move: 'cubuk', size: 3, diff: 0, side: 'ct' };
const newRoom = code => ({ code, stage: 'lobby', round: 0, players: [{ id: 'h', name: nick(), color: COLORS[0], ready: false, pts: 0 }], sel: { ...SEL }, cast: [], results: null });

async function create(solo) {
  if (starting) return; starting = true; Tracker.askMotion(); if (useAR && set.engine) Tracker.preload();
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
  starting = true; Tracker.askMotion(); if (useAR && set.engine) Tracker.preload(); busy('Odaya bağlanılıyor…');
  const L = new ClientLink({ message: onClientMessage, lost: why => { leave(); say('Odadan çıkıldı', NETERR[why] || NETERR.closed); } });
  link = L; isHost = false;
  try { await L.open(code, nick()); } catch (e) { L.close(); link = null; room = null; say('Odaya girilemedi', netError(e)); }
  busy(''); starting = false;
}

function enterRoom() { keepAwake(true); lastReady = null; applyRoom(); }
function leave() {
  link?.close(); link = null; room = null; me = null; match = null; isHost = false; clearTimeout(endTimer);
  tracker.stop(); setStageAR(false); keepAwake(false); startAttract(); show('home');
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
  const n = botCount(room.sel.game, room.players.length, room.sel), free = COLORS.filter(c => !room.players.some(p => p.color === c)), side = room.sel.side;
  room.cast = [...room.players.map(({ id, name, color }, i) => ({ id, name, color, team: side === 'ct' ? 0 : side === 't' ? 1 : i % 2 })), ...Array.from({ length: n }, (_, i) => ({ id: 'bot' + i, name: BOT_NAMES[i], color: free[i] || COLORS[i % 5] }))];
}
const opts = () => { const { track, laps, mode, map, move, diff } = room.sel; return { track, laps, mode, map, move, diff }; };

// Oda durumu değişince ekranı ona uydur. Host ve katılanlar aynı yoldan geçer.
let shown = '';
function applyRoom() {
  const S = room.sel, key = [room.stage, room.round, S.game, S.track, S.map, S.area, S.marker, room.cast.map(c => c.id)].join('|'), changed = key !== shown || screen_ === 'home'; shown = key;
  if (room.stage === 'lobby') { match = null; if (changed) { tracker.stop(); setStageAR(false); } show('lobby'); drawLobby(); return; }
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
$('games').innerHTML = Object.values(GAMES).map(g => `<button class="game" data-g="${g.id}"><img src="assets/${g.id}.webp" alt="" width="240" height="206"><span>${g.name}</span></button>`).join('');
$('games').addEventListener('click', e => { const g = e.target.closest('[data-g]'); if (g && isHost) { room.sel.game = g.dataset.g; publish(); } });
const seg = (key, label, pairs) => `<div class="opt"><span>${label}</span><div class="seg" data-k="${key}">${pairs.map(([v, n]) => `<button data-v="${v}" ${isHost ? '' : 'disabled'} class="${String(room.sel[key]) === String(v) ? 'on' : ''}">${n}</button>`).join('')}</div></div>`;
$('opts').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (!b || !isHost) return; const k = b.parentElement.dataset.k, v = b.dataset.v, S = room.sel; S[k] = isNaN(+v) ? v : +v; if (S.map === 'salon' && S.mode === 'bomba') { if (k === 'mode') S.map = 'tozlu'; else S.mode = 'dm'; } if (S.move === 'gercek' && k === 'move') { S.map = 'salon'; if (S.mode === 'bomba') S.mode = 'dm'; } if (k === 'map' && v !== 'salon') S.move = 'cubuk'; publish(); });
const HINT = { bomba: 'Baskıncılar bombayı A ya da B bölgesine kurar, Özel Tim engeller. 5 raunt alan kazanır.', takim: 'Karşı takımı temizleyen raundu alır. 5 raunt alan kazanır.', dm: 'Herkes tek. Silahlar ücretsiz, ölünce geri dönersin. 25 öldürme ya da 3 dakika.' };

function drawLobby() {
  const { sel, players, code } = room, g = GAMES[sel.game], late = room.stage !== 'lobby', fps = sel.game === 'fps';
  $('roombox').style.visibility = code ? '' : 'hidden'; $('share').style.visibility = code ? '' : 'hidden'; $('roomcode').textContent = code;
  for (const b of $('games').children) { b.classList.toggle('sel', b.dataset.g === sel.game); b.disabled = !isHost; }
  $('blurb').textContent = fps ? HINT[sel.mode] + (sel.move === 'gercek' ? ' Çubuk yok: odada gerçekten yürür, birbirinizi vurursunuz.' : '') : g.blurb;
  $('opts').innerHTML = (fps
    ? seg('mode', 'Mod', [['bomba', 'Bomba'], ['takim', 'Takım'], ['dm', 'Herkes tek']]) + seg('map', 'Harita', [['tozlu', 'Tozlu'], ['depo', 'Depo'], ['salon', 'Salon']]) + seg('size', 'Kişi', [[1, '1v1'], [2, '2v2'], [3, '3v3'], [4, '4v4'], [5, '5v5']]) + (sel.mode === 'dm' ? '' : seg('side', 'Taraf', [['ct', 'Özel Tim'], ['t', 'Baskıncı'], ...(players.length > 1 ? [['kar', 'Karşılıklı']] : [])])) + seg('diff', 'Botlar', [[0, 'Kolay'], [1, 'Normal'], [2, 'Zor']]) + seg('move', 'Hareket', [['cubuk', 'Çubukla'], ['gercek', 'Yürüyerek']])
    : (sel.game === 'race' ? seg('track', 'Pist', [['sahil', 'Sahil'], ['kanyon', 'Kanyon'], ['kis', 'Kış']]) + seg('laps', 'Tur', [[2, 2], [3, 3], [5, 5]]) : '') + seg('bots', 'Bot', [[0, 0], [1, 1], [2, 2], [3, 3], [4, 4]]) + seg('diff', 'Botlar', [[0, 'Kolay'], [1, 'Normal'], [2, 'Zor']]) + seg('area', 'Boyut', [[2.8, 'Masa'], [5, 'Halı'], [9, 'Salon']])) + seg('marker', 'İşaretçi', [[7, '7 cm'], [14, '14 cm'], [20, '20 cm']]);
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
function preview() { attract = null; world.armed = false; resetView(); world.load(room.sel.game, GAMES[room.sel.game].create(room.cast, opts(), 1), room.cast, me, { ar: stage.ar }); }

function setStageAR(on) {
  stage.engine = tracker.engine; stage.setAR(on); if (world.root) world.setAR(on);
  stage.root.position.y = on && !isFps() ? LIFT : 0; if (!on) grid.show(false);
}
let modeRun = 0;
async function setMode(ar) {
  const run = ++modeRun; useAR = ar; camError = null;
  for (const b of $('modeseg').children) b.classList.toggle('on', (b.dataset.m === 'ar') === ar);
  if (ar) {
    if (tracker.state === 'off') setStageAR(false);
    try { await tracker.start(!!set.engine); } catch (e) { tracker.stop(); camError = e.name; }
    if (run !== modeRun) return;
    if (!room || room.stage === 'lobby') { tracker.stop(); return; }
  } else tracker.stop();
  setStageAR(ar && !camError); resetView();
}
$('modeseg').onclick = e => { const b = e.target.closest('[data-m]'); if (b) setMode(b.dataset.m === 'ar'); };
$('alignmsg').onclick = e => { if (e.target.closest('button')) setMode(true); };
$('alignback').onclick = () => { if (isHost) { room.stage = 'lobby'; publish(); } else leave(); };
$('start').onclick = () => { if (isHost) begin(); };

let alignKey = '';
function drawAlign() {
  $('start').hidden = !isHost; $('waitstart').hidden = isHost;
  $('start').textContent = room.players.every(p => p.ready) ? 'Başlat' : 'Beklemeden başlat';
  $('readylist').innerHTML = room.players.map(p => `<li class="${p.ready ? 'ok' : ''}"><i class="dot" style="--c:${p.color}"></i>${esc(p.name)} ${p.ready ? '✓' : '…'}</li>`).join('');
  $('readylist').hidden = room.players.length < 2;
}
function tickAlign() {
  const live = stage.ar && tracker.locked, flat = tracker.flat, ready = !stage.ar ? !useAR : live && flat;
  const k = camError || tracker.workerError || (!useAR ? '3d' : !stage.ar ? 'open' : !live ? 'seek' : !flat ? 'tilt' : 'ok');
  if (k !== alignKey) {
    alignKey = k; const m = $('alignmsg');
    m.className = 'status' + (k === 'ok' || k === '3d' ? ' ok' : camError ? ' bad' : '');
    if (camError) m.innerHTML = `${CAMERR[camError] || `Kamera açılamadı (${esc(camError)}).`}<br><button class="btn small">Tekrar dene</button>`;
    else m.textContent = { '3d': 'Hazır. Oyun telefon ekranında, kamerasız açılacak.', open: 'Kamera ve oda takibi açılıyor. İzin sorarsa “İzin ver”e bas.', ok: 'Zemin bulundu. Telefonu sağa sola çevir, oda taransın.', tilt: 'Kâğıt yerde düz durmuyor. Halının üstüne yatır.', seek: 'Telefonu yerdeki Hiro kâğıdına doğrult. Siyah karenin tamamı görünsün.' }[k] || 'Oda takibi bu tarayıcıda başlatılamadı. “Kamerasız” seçeneğini kullan.';
    $('aim').classList.toggle('ok', k !== 'seek'); if (k === 'ok') { sfx.lock(); buzz(30); }
  }
  const info = live && flat; $('floorinfo').hidden = !info; grid.show(info, unitCm());
  if (info) {
    // Telefonun baktığı zemin karesi
    const p = tracker.pos, d = new Vector3(0, 0, -1).applyQuaternion(tracker.quat), M = room.sel.marker, s = d.y < -0.05 ? -p.y / d.y : 0;
    $('floorinfo').textContent = `${s ? `Kare ${FloorGrid.cell((p.x + d.x * s) * M, (p.z + d.z * s) * M)}, ` : ''}yükseklik ${Math.round(p.y * M)} cm, ${tracker.map} nokta`;
  }
  if (ready !== lastReady) { lastReady = ready; if (isHost) { room.players[0].ready = ready; publish(); } else link?.send({ t: 'ready', v: ready }); }
}

// ---------------------------------------------------------------- oyun
const cs = new CsHud(c => { carry.c = c; });
let carry = { dx: 0, dz: 0, c: '' };
function begin() { recast(); room.stage = 'game'; room.round++; room.results = null; publish(); }

function startMatch() {
  clearTimeout(endTimer);
  const o = { game: room.sel.game, cast: room.cast, opts: opts(), me, link, onEvent };
  match = isHost ? new HostMatch({ ...o, onEnd: finish }) : new ClientMatch(o);
  world.load(room.sel.game, match.state || GAMES[room.sel.game].create(room.cast, opts(), 1), room.cast, me, { ar: stage.ar }); attract = null;
  const g = GAMES[room.sel.game], fps = g.id === 'fps';
  carry = { dx: 0, dz: 0, c: '' }; input.release(); input.mode = fps ? 'fps' : 'other'; resetView(); face();
  $('btnA').innerHTML = g.buttons.A; $('btnB').textContent = g.buttons.B || ''; $('btnB').hidden = !g.buttons.B; $('pops').textContent = ''; $('gauge').innerHTML = ''; $('banner').classList.remove('go');
  $('cs').hidden = $('cspads').hidden = !fps; $('hud').classList.toggle('csmode', fps);
  for (const id of ['hudmain', 'hudtime', 'board', 'gauge']) $(id).style.display = fps ? 'none' : '';
  $('map').hidden = g.id !== 'race';
  fpv.lastK = fpv.y = null; if (fps) cs.open(Object.fromEntries(room.cast.map(c => [c.id, c.name])), me);
  setStageAR(stage.ar); layoutControls(); show('hud'); hudAt = 0;
  banner(fps ? { bomba: 'BOMBA', takim: 'TAKIM', dm: 'HERKES TEK' }[room.sel.mode] : g.name, fps && room.sel.mode !== 'dm' ? TEAMS[room.cast.find(c => c.id === me).team ?? 0] : tip(g.id), 1.9);
  if (useAR && !stage.ar && !camError) setMode(true).then(() => room && layoutControls());   // oyun sürerken gelmiş oyuncunun kamerası henüz kapalı
}
const FOLLOW = { 1: '<svg viewBox="0 0 24 24"><path d="M12 2l5 5h-3.5v3.5H17V7l5 5-5 5v-3.5h-3.5V17H17l-5 5-5-5h3.5v-3.5H7V17l-5-5 5-5v3.5h3.5V7H7z"/></svg>', 0: '<svg viewBox="0 0 24 24"><path d="M12 2a7 7 0 00-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 00-7-7zm0 9.5A2.5 2.5 0 1112 6.5a2.5 2.5 0 010 5z"/></svg>' };
/** Oyunu tek cümlede öğret. */
const tip = id => set.help < 2 ? { race: 'Sayı 1’deyken DRİFT’e bas', tank: 'Sağ çubukla nişan al' }[id] || 'Hazır ol' : { race: 'Parmağını sağa sola kaydır', tank: set.fire ? 'Sen sür, tank ateş etsin' : 'Sen sür, ATEŞ’e bas', collect: 'Parmağınla sür, yıldızları topla', sumo: 'Yaklaş ve ATIL’a bas', snake: 'Parmağının yönüne gider' }[id];
function layoutControls() {
  const id = room.sel.game, easy = set.help > 1, twin = !!GAMES[id].twin, solo = id === 'race' && easy || twin && easy && set.fire;      // solo: ekranın her yeri çubuktur
  $('hud').classList.toggle('easy', easy); $('hud').classList.toggle('one', solo); document.querySelector('.pads').hidden = isFps() || twin && (!easy || !!set.fire); $('aimzone').hidden = !twin || easy; $('btnB').hidden = !GAMES[id].buttons.B || easy;
  const fps = isFps(), real = fps && room.sel.move === 'gercek' && stage.ar;
  $('joyzone').hidden = real; $('padjump').hidden = $('padduck').hidden = real; $('followbtn').hidden = fps || !stage.ar; $('recenter').hidden = fps || true;
  $('followbtn').innerHTML = FOLLOW[view.follow ? 1 : 0]; $('followbtn').classList.toggle('on', view.follow);
}

// ---------------------------------------------------------------- bakış: dünyanın odadaki yeri
// Masa oyunlarında view dünyayı zeminde kaydırır/döndürür/büyütür; nişancıda oyuncu dünyada yürür.
const view = { x: 0, z: 0, r: 0, s: 1, follow: true, fx: 0, fz: 0, touched: 0 }, look = { h: 0, p: 0 };
const fpv = { yaw: 0, last: null, kick: 0, zoom: 1, dead: 0 };
function resetView() { Object.assign(view, { x: 0, z: 0, r: 0, s: 1, fx: 0, fz: 0, r0: 0, lit: 0, auto: 0, anchor: null, away: 0, back: false, follow: !room || room.players.length < 2 || room.sel.game === 'race' }); fpv.yaw = 0; fpv.last = null; world.orbitYaw = 0; world.zoom = 1; stage.zoom(1); if (world.root) { world.root.position.set(0, 0, 0); world.root.rotation.set(0, 0, 0); world.root.scale.setScalar(1); } }
/** Doğuşta harita ortasına bak. */
function face() { const e = (match?.state || world.state)?.ents.find(q => q.id === me); if (!e || !isFps()) return; look.h = Math.atan2(e.x, e.z); look.p = 0; if (stage.ar) fpv.yaw = room.sel.move === 'gercek' ? 0 : wrap(look.h - camYaw()); }
const eul = new Euler(), camYaw = () => eul.setFromQuaternion(tracker.quat, 'YXZ').y;
$('followbtn').onclick = () => { view.follow = !view.follow; view.x = view.z = view.r = 0; view.auto = 0; view.anchor = null; view.s = 1; layoutControls(); toast(view.follow ? 'Takip: dünya aracınla birlikte kayar' : 'Sabit: dünya yerde durur, telefonu çevirerek izle'); };
$('recenter').onclick = () => { const f = view.follow; resetView(); view.follow = f; layoutControls(); $('recenter').hidden = true; };

const ray = new Raycaster(), floorPlane = new Plane(new Vector3(0, 1, 0), 0), hitA = new Vector3(), hitB = new Vector3(), ndc = new Vector2();
const onFloor = (x, y, out) => { ray.setFromCamera(ndc.set(x / stage.w * 2 - 1, 1 - y / stage.h * 2), stage.cam); return ray.ray.intersectPlane(floorPlane, out) && out.distanceTo(stage.cam.position) < 160 ? out : null; };

function gestures(dt) {
  const d = input.takeDrag(), g = input.takeGesture(), fps = isFps();
  if (fps) {
    const e = match?.state?.ents.find(q => q.id === me), scoped = e?.sc ? 0.32 : 1, k = 0.0052 * set.sens * scoped * friction(e);
    if (stage.ar) { if (room.sel.move !== 'gercek') fpv.yaw -= d.x * 0.0075 * set.sens; } else { magnet(e, d.x || d.y, dt); look.h = wrap(look.h - d.x * k); look.p = clamp(look.p - d.y * k * 0.85 * (set.invert ? -1 : 1), -1.35, 1.35); }
    return;
  }
  if (stage.ar) {
    if (d.x || d.y) { const b = onFloor(d.sx, d.sy, hitB), a = onFloor(d.sx - d.x, d.sy - d.y, hitA); if (a && b) { view.x += b.x - a.x; view.z += b.z - a.z; $('recenter').hidden = false; } }
    if (g) { view.s = clamp(view.s * g.s, 0.35, 4); if (!view.follow || room.sel.game !== 'race') view.r -= g.r; $('recenter').hidden = false; }
  } else {
    if (d.x) { world.orbitYaw -= d.x * 0.007; view.touched = 1.2; }
    if (g) world.zoom = clamp(world.zoom / g.s, 0.55, 1.9);
    if (room.sel.game === 'race' && (view.touched -= dt) < 0) world.orbitYaw *= Math.exp(-dt * 4);
  }
}
/** Nişangâh rakibe yaklaşınca dokunmatik bakış ağırlaşır, parmak durunca kendiliğinden üstüne oturur. */
function friction(e) { return set.help && coarse && e?.tg && !e.dead ? 0.55 : 1; }
function magnet(e, moved, dt) {
  if (!coarse || set.help < 2 || !e?.tg || e.dead) return; const o = match.state.ents.find(q => q.id === e.tg); if (!o) return;
  const dx = o.x - e.x, dz = o.z - e.z, k = 1 - Math.exp(-dt * (moved ? 2 : 5)); look.h = wrap(look.h + wrap(Math.atan2(-dx, -dz) - look.h) * k); look.p += (Math.atan2(o.y - 3.2 - e.y, Math.hypot(dx, dz)) - look.p) * k;
}

function placeAR(s, dt) {
  tracker.update(dt); stage.lens(0, tracker.size, tracker.focal);
  const k = room.sel.marker / unitCm(), c = stage.cam, R = world.root; if (!R) return;
  c.position.copy(tracker.pos).multiplyScalar(k); c.quaternion.copy(tracker.quat); R.visible = tracker.locked;
  const e = s?.ents.find(q => q.id === me);
  if (isFps()) {
    if (!match || !e) { R.scale.setScalar(0.055); R.position.set(0, 0.1, 0); R.rotation.y = 0; return; }      // hizalamada kâğıdın üstünde harita maketi
    R.scale.setScalar(1);
    if (room.sel.move === 'gercek') { R.position.set(0, 0, 0); R.rotation.y = 0; return; }
    // Telefonun gerçek adımları oyuncuyu da yürütür; çubuk ise dünyayı altından kaydırır.
    if (fpv.last && tracker.locked) { const dx = c.position.x - fpv.last.x, dz = c.position.z - fpv.last.z; if (Math.hypot(dx, dz) < 4) { const a = Math.cos(fpv.yaw), b = Math.sin(fpv.yaw); carry.dx += dx * a + dz * b; carry.dz += -dx * b + dz * a; } }
    (fpv.last ||= new Vector3()).copy(c.position);
    const a = Math.cos(-fpv.yaw), b = Math.sin(-fpv.yaw), x = e.x + carry.dx, z = e.z + carry.dz; R.rotation.y = -fpv.yaw; R.position.set(c.position.x - (x * a + z * b), -(e.f || 0), c.position.z - (-x * b + z * a));
    return;
  }
  if (view.follow && e && match) { follow(s, e, dt); return; }
  if (view.lit !== 1) { view.lit = 1; stage.shadow(world.shade); }
  const kf = 1 - Math.exp(-dt * 6); view.fx -= view.fx * kf; view.fz -= view.fz * kf; if (room.sel.game === 'race') view.r += (view.r0 - view.r) * kf;
  const a = Math.cos(view.r) * view.s, b = Math.sin(view.r) * view.s; R.rotation.y = view.r; R.scale.setScalar(view.s); R.position.set(view.x - (view.fx * a + view.fz * b), 0, view.z - (-view.fx * b + view.fz * a));
}

/**
 * Takip görünümü: araç hep ekranda ve hep rahat görülecek boyda kalır.
 * Boy, geri sayımda telefonun yüksekliğine göre ölçülüp sabitlenir. Yarışta dünya, araç hep ileri gidecek şekilde döner.
 */
const REACH = { race: 13, tank: 17, collect: 16, sumo: 16.5, snake: 17 }, fwd = new Vector3(), upv = new Vector3(), spot = new Vector3(), scr = new Vector3();
function follow(s, e, dt) {
  const c = stage.cam, R = world.root, race = room.sel.game === 'race', k = q => 1 - Math.exp(-dt * q);
  fwd.set(0, 0, -1).applyQuaternion(c.quaternion); upv.set(0, 1, 0).applyQuaternion(c.quaternion); const down = Math.abs(fwd.y); fwd.x += upv.x * down; fwd.z += upv.z * down; fwd.y = 0; fwd.normalize();
  // Telefonun baktığı zemin noktası; ufka bakılıyorsa makul bir uzaklıkta tut.
  const far = c.position.y * 2.2, p = onFloor(stage.w * 0.5, stage.h * (race ? 0.62 : 0.52), hitA); if (p && Math.hypot(p.x - c.position.x, p.z - c.position.z) < far) spot.copy(p); else spot.copy(c.position).addScaledVector(fwd, far).setY(0);
  const setup = s.phase === 'count' || !view.auto;
  if (!view.anchor) { view.anchor = spot.clone(); view.fx = e.x; view.fz = e.z; }
  if (setup) { view.anchor.lerp(spot, k(16)); const w = clamp(c.position.distanceTo(view.anchor) / REACH[room.sel.game], 0.4, 7); view.auto = view.auto ? view.auto + (w - view.auto) * k(6) : w; if (race) view.r = wrap(Math.atan2(fwd.x, fwd.z) - e.h); }
  else {
    // Sürerken araç ekranın kenarına kaçarsa dünya onu geri getirir; parmak çekiliyken etrafa bakmak serbest.
    scr.copy(view.anchor).project(c); const out = Math.abs(scr.x) > 0.4 || scr.y > 0.35 || scr.y < -0.5 || scr.z > 1; view.away = out ? (view.away || 0) + dt : 0;
    const drive = input.L.active || s.t < 3; if (drive || (out && view.away > 1.5)) view.back = out || view.back; else if (!out) view.back = false;
    if (view.back || drive) { view.anchor.lerp(spot, k(out ? 9 : 2.5)); if (!out && !drive) view.back = false; }
    if (race) view.r = wrap(view.r + wrap(Math.atan2(fwd.x, fwd.z) - e.h - view.r) * k(e.spin ? 0.6 : 5));
  }
  const S = view.auto * view.s, ahead = race ? 0.28 : 0.12; view.fx += (e.x + e.vx * ahead - view.fx) * k(9); view.fz += (e.z + e.vz * ahead - view.fz) * k(9);
  if (Math.abs(S - (view.lit || 0)) > 0.12 * S) { view.lit = S; stage.shadow((race ? 13 : world.shade) * S, view.anchor.x, view.anchor.z); }
  // Parmakla kaydırılan görünüm, sürmeye başlayınca yavaşça geri oturur.
  if (input.L.active) { view.x *= 1 - k(1.5); view.z *= 1 - k(1.5); }
  const a = Math.cos(view.r) * S, b = Math.sin(view.r) * S; R.rotation.y = view.r; R.scale.setScalar(S); R.position.set(view.anchor.x + view.x - (view.fx * a + view.fz * b), LIFT * (S - 1), view.anchor.z + view.z - (-view.fx * b + view.fz * a));
}

function finish(standings) {
  const people = standings.filter(s => !s.id.startsWith('bot')); let place = 0;
  const rows = standings.map((s, i) => { if (i && !(s.tie != null && s.tie === standings[i - 1].tie)) place = i; const c = room.cast.find(q => q.id === s.id); return { ...s, name: c.name, color: s.team == null || room.sel.mode === 'dm' && isFps() ? c.color : s.team ? '#c98a35' : '#4a7fd0', place: place + 1, pts: CUP[place] || 0 }; });
  for (const s of people) { const p = room.players.find(q => q.id === s.id), r = rows.find(q => q.id === s.id); if (p) { p.pts += r.pts; r.total = p.pts; } }
  const sc = isFps() && room.sel.mode !== 'dm' ? match.state.sc.slice() : null;
  endTimer = setTimeout(() => { if (room?.stage === 'game') { room.results = { rows, sc }; room.stage = 'result'; publish(); } }, 2200);
}
function drawResult() {
  const { rows: R = [], sc } = room.results || {}, mine = R.find(r => r.id === me), won = sc ? mine && sc[mine.team] > sc[1 - mine.team] : mine?.place === 1;
  $('resulttitle').textContent = !mine ? 'Sonuçlar' : sc ? `${won ? 'Takımın kazandı' : 'Takımın kaybetti'} ${sc[mine.team]}–${sc[1 - mine.team]}` : won ? 'Kazandın!' : `${mine.place}. oldun`;
  $('podium').innerHTML = R.map(r => `<li class="${r.id === me ? 'me' : ''}"><i>${r.place}</i><i class="dot" style="--c:${r.color}"></i><span>${esc(r.name)}</span><em>${esc(r.score)}</em><u>${r.pts ? `+${r.pts}` : ''}</u></li>`).join('');
  const cup = room.players.filter(p => p.pts).sort((a, b) => b.pts - a.pts);
  $('resultnote').textContent = (cup.length ? `Kupa: ${cup.map(p => `${p.name} ${p.pts}`).join(', ')}` : '') + (isHost ? '' : `${cup.length ? '. ' : ''}Oda sahibi sıradaki oyunu seçecek.`);
  $('again').parentElement.hidden = !isHost;
  if (drawResult.r !== room.round) { drawResult.r = room.round; won ? sfx.win() : sfx.lose(); }
}
$('again').onclick = begin;
$('tolobby').onclick = () => { room.stage = 'lobby'; publish(); };

// Çubuk yönünü kameranın baktığı yere (ve dünyanın çevrilme açısına) göre oyun yönüne çevirir.
const right = new Vector3();
function toWorld(x, y) { right.set(1, 0, 0).applyQuaternion(stage.cam.quaternion).setY(0).normalize(); const X = right.x * x - right.z * y, Z = right.z * x + right.x * y, r = stage.ar ? -view.r : 0, a = Math.cos(r), b = Math.sin(r); return [X * a + Z * b, -X * b + Z * a]; }
function readInput() {
  const i = input.read(), g = room.sel.game, help = { assist: set.help, auto: set.fire | set.shop << 1 };
  if (g === 'race') {
    // Dünya aracın arkasından izleniyorsa sağ her zaman sağdır; dışarıdan izleniyorsa çubuk ekrandaki yönü gösterir.
    if (stage.ar && !view.follow && (set.help > 1 || set.steer === 'yon')) { const [x, y] = toWorld(i.x, i.y); return { x, y, b: i.b, dir: 1, assist: set.help }; }
    return { x: clamp(i.x * 1.15, -1, 1), y: i.y > 0.75 && set.help < 2 ? -1 : 1, b: i.b, assist: set.help };
  }
  if (g === 'fps') {
    // Bomba kurma/sökme bir dokunuşla başlar, yürüyünce ya da düğme kaybolunca bırakılır.
    if (input.toggles & 32 && (Math.hypot(i.x, i.y) > 0.35 || $('paduse').hidden)) { input.toggles &= ~32; i.b &= ~32; $('paduse').classList.remove('down'); }
    const base = { x: i.x, y: -i.y, b: i.b, ...(coarse ? help : {}), c: carry.c || undefined };
    if (!stage.ar) return { ...base, h: look.h, p: look.p };
    const c = stage.cam, e = eul.setFromQuaternion(c.quaternion, 'YXZ'); look.h = wrap(e.y + fpv.yaw); look.p = e.x; if (!tracker.locked) base.b &= ~1;
    const eye = Math.round(clamp(c.position.y, 5, 21) * 10) / 10;
    return room.sel.move === 'gercek' ? { ...base, x: 0, y: 0, h: look.h, p: look.p, eye, abs: [c.position.x, c.position.z] } : { ...base, h: look.h, p: look.p, eye: i.b & 8 ? CROUCH_EYE : eye, dx: carry.dx, dz: carry.dz };
  }
  const [x, y] = toWorld(i.x, i.y), o = { x, y, b: i.b, ...help };
  if (GAMES[g].twin) { let ax = i.ax, ay = i.ay; if (!coarse && !ax && !ay && world.mouse) { ax = world.mouse[0]; ay = world.mouse[1]; } [o.ax, o.ay] = toWorld(ax, ay); }
  return o;
}
const CROUCH_EYE = 11; 

// Klavye kısayolları (nişancı)
input.onKey = (k, down) => {
  if (!match || !isFps()) return; const e = match.state?.ents.find(q => q.id === me); if (!e) return;
  if (k === 'Tab') cs.score(down); if (!down) return;
  if (k === 'KeyB') cs.shop($('buy').hidden), input.unlock(); if (/^Digit[123]$/.test(k)) carry.c = 'w:' + (+k[5] - 1);
  if (k === 'KeyQ' || k.startsWith('Wheel')) { const L = [0, 1, 2].filter(i => e.w[i]), i = L.indexOf(e.cur); carry.c = 'w:' + L[(i + (k === 'WheelUp' ? L.length - 1 : 1)) % L.length]; }
};
if (!coarse) { $('lookzone').addEventListener('pointermove', e => { if (room && GAMES[room.sel.game].twin) { const o = world.ents?.get(me); if (o) { const p = o.g.getWorldPosition(new Vector3()).project(stage.cam), dx = e.clientX - (p.x + 1) / 2 * stage.w, dy = e.clientY - (1 - p.y) / 2 * stage.h, L = Math.hypot(dx, dy) || 1; world.mouse = [dx / L * (input.keys.has('Space') || e.buttons ? 1 : 0.4), dy / L * (input.keys.has('Space') || e.buttons ? 1 : 0.4)]; } } }); }

// ---------------------------------------------------------------- olaylar: yazı, ses, titreşim
const name = id => room.cast.find(c => c.id === id)?.name || '';
const ITEM = { turbo: '🚀', muz: '🍌', roket: '🎇', kalkan: '🛡️', simsek: '⚡', yildiz: '🌟' }, ITEMN = { turbo: 'Turbo', muz: 'Muz', roket: 'Roket', kalkan: 'Kalkan', simsek: 'Şimşek', yildiz: 'Yıldız' };
const POWN = { ...POWERS, dev: 'Dev!', yay: 'Yay!', hayalet: 'Hayalet!', miknatis: 'Mıknatıs!' };
function onEvent(k, d) {
  if (!room) return;
  world.event(k, d);
  if (isFps()) { onShooter(k, d); return; }
  const mine = d.id === me, by = d.by === me && d.id !== me, g = room.sel.game;
  switch (k) {
    case 'count': banner(String(d.n), '', 0.95); sfx.count(); break;
    case 'go': banner('BAŞLA!', '', 0.9); sfx.go(); buzz(60); break;
    case 'tick': sfx.count(); break;
    case 'rush': banner('ÇİFT PUAN!', 'Son 20 saniye', 1.6); sfx.lap(); break;
    case 'round': banner(`${d.n}. raunt`, '', 1.2); break;
    case 'roundwin': banner(d.id === me ? 'Raunt senin!' : d.id ? `${name(d.id)} aldı` : 'Berabere', '', 2); d.id === me ? sfx.lap() : sfx.fall(); break;
    case 'lap': if (mine) { banner(d.lap === d.of ? 'SON TUR!' : `${d.lap}. TUR`, `${d.time.toFixed(1)} sn${d.rec ? ', en iyi turun' : ''}`); sfx.lap(); buzz(40); } break;
    case 'finish': if (mine) { banner(d.pos === 1 ? 'KAZANDIN!' : `${d.pos}. BİTTİ`, '', 2.2); sfx.win(); buzz([60, 60, 120]); } else toast(`${name(d.id)} ${d.pos}. bitirdi`); break;
    case 'end': if (g !== 'race') banner('BİTTİ!', '', 1.8); motor(null); break;
    case 'coin': if (mine) { sfx.coin(); pop('+1', '#ffd23c'); } break;
    case 'box': if (mine) { sfx.box(); if (d.item) pop(ITEMN[d.item], '#fff'); } break;
    case 'use': if (mine && d.item !== 'turbo') sfx.dash(); break;
    case 'boost': if (mine) { sfx.boost(); pop(d.start ? 'ROKET KALKIŞ!' : d.slip ? 'RÜZGÂR!' : 'TURBO!', '#5fd4ff'); buzz(25); } break;
    case 'jump': if (mine) sfx.dash(); break;
    case 'trick': if (mine) { sfx.star(); pop('NUMARA!', '#ff9de0'); } break;
    case 'zap': if (mine) { sfx.boom(); pop('Yıldırım çarptı!', '#fff27a'); buzz(120); } break;
    case 'spin': if (mine) { sfx.spin(); buzz([80, 40, 80]); pop(d.lost ? `−${d.lost} altın` : 'Savruldun!', '#ff7a66'); } else if (by) { sfx.hit(); pop(`${name(d.id)} savruldu!`); } break;
    case 'shield': if (mine) { sfx.hit(); pop('Kalkan korudu', '#5fd4ff'); } break;
    case 'crash': if (d.ids.includes(me)) { sfx.crash(); buzz(30); } break;
    case 'wall': case 'bumper': if (mine) { sfx.crash(); buzz(20); } break;
    case 'reset': if (mine) toast('Piste geri kondun'); break;
    case 'dash': if (mine) sfx.dash(); break;
    case 'pick': if (mine) { d.n > 0 ? sfx.star() : d.k === 'b' ? sfx.boom() : sfx.box(); pop(d.n > 0 ? `+${d.n}${d.c >= 4 ? ` (${d.c} zincir)` : ''}` : d.k === 'b' ? `−${-d.n}` : d.k === 'm' ? 'Mıknatıs!' : 'Hız!', d.n >= 0 ? '#ffd23c' : '#ff7a66'); if (d.n < 0) buzz(90); } break;
    case 'steal': if (mine) { sfx.spin(); buzz(80); if (d.n) pop(`−${d.n} yıldız`, '#ff7a66'); } else if (by) { sfx.crash(); pop('Düşürdün!'); } break;
    case 'fire': if (mine) sfx.fire(); break;
    case 'boom': sfx.boom(); break;
    case 'break': sfx.crash(); break;
    case 'power': if (mine) { sfx.box(); pop(POWN[d.k] || d.k, '#7ef0a0'); } break;
    case 'hit': if (mine) { sfx.hurt(); restart($('hurt'), 'go'); buzz(70); } else if (by) sfx.hit(); break;
    case 'kill': if (mine) { sfx.boom(); restart($('hurt'), 'go'); buzz([120, 50, 120]); banner('VURULDUN', d.by && d.by !== me ? name(d.by) : '', 1.6); } else if (by) { sfx.boom(); pop(`${name(d.id)} vuruldu!`); if (d.streak >= 3) banner(`${d.streak} SERİ!`, '', 1.1); buzz(40); } break;
    case 'die': case 'fall': if (mine) { sfx.fall(); buzz(150); banner(k === 'fall' ? 'DÜŞTÜN' : 'ÇARPTIN', d.by && d.by !== me ? name(d.by) : '', 1.5); } else if (by) { sfx.lap(); pop(`${name(d.id)} elendi!`); } break;
    case 'eat': if (mine) sfx.coin(); break;
  }
}

const WHY = { yok: 'Karşı takım temizlendi', sure: 'Süre doldu', bomba: 'Bomba patladı', imha: 'Bomba imha edildi' };
function onShooter(k, d) {
  const s = match?.state, e = s?.ents.find(q => q.id === me); if (!s) return;
  const mine = d.id === me, by = d.by === me && !mine, at = d.x != null ? d : s.ents.find(q => q.id === d.id), team = id => s.ents.find(q => q.id === id)?.team;
  switch (k) {
    case 'shot': sfx.gun(d.w, mine ? null : at); if (mine) { fpv.kick = 1; buzz(d.w === 'awp' || d.w === 'deagle' ? 35 : 14); } break;
    case 'slash': sfx.slash(mine ? null : at); break;
    case 'dry': if (mine) sfx.dry(); break;
    case 'reload': sfx.reload(mine ? null : at); break;
    case 'draw': if (mine) sfx.draw(); break;
    case 'step': sfx.step(mine ? null : at, mine); break;
    case 'bounce': sfx.clink(at); break;
    case 'toss': if (mine) sfx.dash(); break;
    case 'boom': sfx.blast(at, d.big); if (e && Math.hypot(e.x - d.x, e.z - d.z) < 90) buzz(d.big ? 400 : 160); break;
    case 'flashbang': sfx.blast(at, 0, 1); break;
    case 'blind': if (mine) { cs.flash(d.q); sfx.ring(); } break;
    case 'hurt': case 'kill': {
      const dead = k === 'kill';
      if (mine) { sfx.hurt(); restart($('hurt'), 'go'); buzz(dead ? [160, 60, 200] : 60); cs.hurtFrom(e, s.ents.find(q => q.id === d.by)); if (dead) { cs.killer = d.by; cs.shop(false); stage.zoom(1); } }
      else if (by) { cs.hit(d.part, dead); d.part === 'kafa' ? sfx.head() : sfx.hit(); if (dead) { buzz(50); fpv.streak = performance.now() - (fpv.lastK || -1e9) < 4500 ? (fpv.streak || 1) + 1 : 1; fpv.lastK = performance.now(); if (fpv.streak > 1) banner({ 2: 'ÇİFTE!', 3: 'ÜÇLÜ!', 4: 'DÖRTLÜ!' }[fpv.streak] || 'DURDURULAMIYOR!', '', 1.2); } }
      if (dead) cs.kill(d); break;
    }
    case 'buy': if (mine) sfx.cash(); break;
    case 'nobuy': if (mine) { sfx.dry(); toast('Paran yetmiyor'); } break;
    case 'fround': cs.killer = null; face(); fpv.last = null; stage.zoom(1); input.toggles = 0; document.querySelectorAll('.pad.down').forEach(b => b.classList.remove('down')); banner(`${d.n}. RAUNT`, e?.c4 ? 'Bomba sende' : 'Silahını al', 1.8); sfx.radio(); break;
    case 'spawn': if (mine) { cs.killer = null; face(); fpv.last = null; } break;
    case 'go': banner('HAREKETE GEÇ!', '', 1.1); sfx.radio(); break;
    case 'planting': if (team(d.id) === e?.team) sfx.beep(at); break;
    case 'planted': banner('BOMBA KURULDU', `${d.site} bölgesi, 35 saniye`, 2); sfx.alarm(); buzz([80, 60, 80]); break;
    case 'defusing': if (mine) sfx.beep(at); break;
    case 'beep': sfx.beep(at, d.l); break;
    case 'c4drop': if (e?.team === 1) toast('Bomba yere düştü'); break;
    case 'c4get': if (mine) toast('Bombayı aldın'); break;
    case 'rover': { const w = d.team === e?.team; banner(`${TEAMS[d.team].toUpperCase().replace('OZEL', 'ÖZEL')} KAZANDI`, WHY[d.why], 3); w ? sfx.lap() : sfx.lose(); break; }
    case 'tick': sfx.count(); break;
    case 'end': banner('OYUN BİTTİ', '', 2); break;
  }
}

// ---------------------------------------------------------------- göstergeler
const setH = (el, html) => { if (el._h !== html) { el._h = html; el.innerHTML = html; } };
function drawHud(s) {
  const g = GAMES[room.sel.game], e = s.ents.find(q => q.id === me); if (!e) return;
  const st = g.standings(s), rank = st.findIndex(q => q.id === me) + 1, id = g.id;
  setH($('hudmain'), id === 'race' ? `<b>${rank}.<small>/${st.length}</small></b>Tur ${Math.min(s.laps, Math.max(1, e.lap))}/${s.laps}` : id === 'sumo' || id === 'snake' ? `<b>${e.w}<small>/3</small></b>${s.round}. raunt` : `<b>${id === 'tank' ? e.k : e.score}</b>${id === 'tank' ? 'vuruş' : 'puan'}`);
  const left = s.left != null; $('hudtime').textContent = left ? mmss(Math.ceil(s.left)) : id === 'race' ? mmss(s.t) : ''; $('hudtime').classList.toggle('low', left && s.left < 10);
  setH($('board'), st.length < 2 ? '' : st.map(q => { const c = room.cast.find(z => z.id === q.id) || {}; return `<li class="${q.id === me ? 'me' : ''}"><i class="dot" style="--c:${c.color}"></i><span>${esc(c.name)}</span><em>${esc(q.score.replace(/ (puan|vuruş|raunt)$/, ''))}</em></li>`; }).join(''));
  const meter = (v, c) => `<div class="meter" style="--v:${Math.max(0, Math.min(1, v)).toFixed(2)};--c:${c}"><i></i></div>`;
  let G = '';
  if (id === 'race') { G = `${e.dr ? meter(e.ch, e.ch > 0.75 ? '#ff7a1a' : e.ch > 0.4 ? '#38b6ff' : '#fff') : e.sl > 0.2 ? meter(e.sl / 1.1, '#9fe8ff') : ''}<b>${Math.round(Math.hypot(e.vx, e.vz) * 14)} km/s</b><span>🪙 ${e.coin}</span>`; setH($('btnA'), e.item ? `<small>${ITEM[e.item]}</small>` : g.buttons.A); $('btnA').classList.toggle('off', !e.item); }
  if (id === 'tank') G = `${meter(e.hp / TANK_HP, e.hp > 2 ? '#4fd27a' : '#f0442e')}<span>${e.dead ? 'Geri geliyorsun…' : e.pw ? `${POWERS[e.pw]} ${Math.ceil(e.pt)}` : `Can ${e.hp}/${TANK_HP}`}</span>`;
  if (id === 'collect' || id === 'sumo') { const P = id === 'sumo' ? e.big ? 'Dev' : e.yay ? 'Yay' : '' : e.mag ? 'Mıknatıs' : e.fast ? 'Hız' : e.combo > 1 ? `${e.combo} zincir` : ''; G = `${meter(1 - e.cd / 1.8, '#5fd4ff')}<span>${P || (e.cd ? 'Doluyor' : 'Atılmaya hazır')}</span>`; $('btnA').classList.toggle('off', e.cd > 0); }
  if (id === 'snake') { G = `<b>${Math.floor(e.len)}</b><span>${e.dead ? 'Elendin' : e.gh ? 'Hayalet' : e.mag ? 'Mıknatıs' : 'uzunluk'}</span>`; $('btnA').classList.toggle('off', e.len <= 7); }
  setH($('gauge'), G);
  if (id === 'race') drawMap(s);
}

let mapBg;
function drawMap(s) {
  const c = $('map'), x = c.getContext('2d'), K = track(s.track), S = 4.6, X = v => 120 - v * S, Z = v => 100 - v * S;
  if (mapBg?.k !== s.track) {
    mapBg = Object.assign(document.createElement('canvas'), { width: 240, height: 200, k: s.track }); const b = mapBg.getContext('2d');
    for (const [w, col] of [[HALF * 2 * S + 8, '#141c33d9'], [HALF * 2 * S - 4, '#fff8ea']]) { b.strokeStyle = col; b.lineWidth = w; b.lineJoin = 'round'; b.beginPath(); K.pts.forEach((p, i) => b[i ? 'lineTo' : 'moveTo'](X(p.x), Z(p.z))); b.closePath(); b.stroke(); }
    const q = K.pts[0]; b.fillStyle = '#f0442e'; b.save(); b.translate(X(q.x), Z(q.z)); b.rotate(-q.h); b.fillRect(-10, -3, 20, 6); b.restore();
  }
  x.clearRect(0, 0, 240, 200); x.drawImage(mapBg, 0, 0);
  for (const e of [...s.ents].sort(a => a.id === me ? 1 : -1)) { x.beginPath(); x.arc(X(e.x), Z(e.z), e.id === me ? 10 : 7, 0, 7); x.fillStyle = room.cast.find(q => q.id === e.id)?.color || '#999'; x.fill(); x.lineWidth = 3; x.strokeStyle = e.id === me ? '#141c33' : '#fff'; x.stroke(); }
}

$('menu').onclick = () => { input.unlock(); $('mview').textContent = stage.ar ? 'Kamerasız görünüme geç' : 'Kamera görünümüne geç'; $('msound').textContent = muted ? 'Sesi aç' : 'Sesi kapat'; $('mquit').textContent = isHost ? 'Oyunu bitir, lobiye dön' : 'Odadan çık'; $('menudlg').showModal(); };
$('mview').onclick = async () => { $('menudlg').close(); const to3d = stage.ar; await setMode(!to3d); if (camError) { say('Kamera açılamadı', CAMERR[camError] || camError); await setMode(false); } if (room) { layoutControls(); face(); } };
$('msound').onclick = () => { setMuted(!muted); $('msound').textContent = muted ? 'Sesi aç' : 'Sesi kapat'; };
$('mquit').onclick = () => { $('menudlg').close(); clearTimeout(endTimer); if (isHost) { room.stage = 'lobby'; publish(); } else leave(); };

// ---------------------------------------------------------------- ana ekran
function startAttract() {
  const cast = COLORS.map((color, i) => ({ id: 'bot' + i, name: BOT_NAMES[i], color })), tr = ['sahil', 'kanyon', 'kis'][Math.random() * 3 | 0], g = GAMES.race;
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
  const dt = Math.min(0.1, Math.max(0.001, (now - last) / 1000)); last = now;
  if (attract) {
    if (screen_ !== 'home') return;                      // lobi opak: arkada boşuna çizme
    attract.acc += dt; for (; attract.acc >= TICK; attract.acc -= TICK) { const s = attract.s, inp = {}; for (const e of s.ents) inp[e.id] = attract.g.bot(s, e, attract.mem[e.id] ||= {}); attract.g.step(s, inp, TICK, (k, d) => { if (k !== 'finish') world.event(k, d); }); }
    world.sync(attract.s, dt); world.orbit(dt); stage.render(dt); return;
  }
  if (!room || screen_ === 'lobby' || !world.root) return;
  const playing = screen_ === 'hud', menu = $('menudlg').open || $('sets').open || !$('buy').hidden && !coarse; world.armed = playing;
  if (playing) gestures(dt);
  if (stage.ar) placeAR(match?.state || world.state, dt); else world.root.visible = true;
  if (room.stage === 'align') tickAlign(); else grid.show(!!set.grid && stage.ar && tracker.locked, unitCm());
  if (match) {
    const idle = { x: 0, y: 0, b: 0, ...(isFps() ? { h: look.h, p: look.p } : {}) };
    match.update(dt, playing && !menu ? readInput() : idle);
    if (match?.used) { match.used = false; input.edge = 0; carry.dx = carry.dz = 0; carry.c = ''; }
    if (!room) return;                                   // oyun bu karede kapandı
  }
  const s = match?.state || world.state, e = s.ents.find(q => q.id === me); world.sync(s, dt);
  if (isFps()) shooterView(s, e, dt); else if (!stage.ar) world.camera(dt, null);
  if (playing && match?.state && now > hudAt) {
    const fps = isFps(); hudAt = now + (fps ? 33 : 90);
    const lost = stage.ar && !tracker.locked, blind = stage.ar && tracker.state === 'gyro' && tracker.lostFor > 2.5, wrong = room.sel.game === 'race' && e?.wrong > 0.9;
    $('lost').textContent = wrong ? 'Ters yöndesin!' : lost ? 'İşaretçi kâğıdını kadraja al' : 'Zemini ya da kâğıdı kadraja al'; $('lost').classList.toggle('on', lost || blind || !!wrong);
    if (fps) { if (e) cs.draw(s, e, stage.fpx || stage.h / 2 / Math.tan(stage.cam.fov * Math.PI / 360)); if (e && !e.dead) listener(e.x, e.z, e.h); }
    else { drawHud(s); if (e && ['race', 'tank', 'collect'].includes(room.sel.game) && s.phase === 'play' && !e.dead) motor(Math.min(1, Math.hypot(e.vx, e.vz) / 9)); else motor(null); }
  }
  stage.render(dt);
}

function shooterView(s, e, dt) {
  if (!e) return; const z = e.sc && gun(e).zoom ? gun(e).zoom : 1; fpv.zoom += (z - fpv.zoom) * Math.min(1, dt * 14); if (Math.abs(fpv.zoom - 1) < 0.02) fpv.zoom = 1;
  const px = stage.h / 2 / Math.tan(stage.cam.fov * Math.PI / 360);
  if (stage.ar) { stage.zoom(fpv.zoom); $('cs').style.setProperty('--up', `${(-e.heat * 0.4 * px * fpv.zoom).toFixed(1)}px`); return; }
  stage.fpx = px; $('cs').style.setProperty('--up', '0px');
  const o = world.ents.get(me); fpv.dead += ((e.dead ? 1 : 0) - fpv.dead) * Math.min(1, dt * 4);
  if (!match) { const a = performance.now() / 6000; world.camera(dt, { x: Math.sin(a) * 210, y: 190, z: Math.cos(a) * 210, h: a, p: -0.74 }); return; }      // hizalama ekranında haritaya kuşbakışı
  let h = look.h, p = look.p + e.heat * 0.4; const k = e.dead && cs.killer && s.ents.find(q => q.id === cs.killer); if (k) { h = Math.atan2(-(k.x - e.x), -(k.z - e.z)); p = 0; }
  fpv.kick = Math.max(0, fpv.kick - dt * 9); fpv.y = fpv.y == null ? e.y : fpv.y + (e.y - fpv.y) * Math.min(1, dt * 25);
  world.camera(dt, { x: o ? o.x + (e.x - o.x) * 0.7 : e.x, y: fpv.y - fpv.dead * 10, z: o ? o.z + (e.z - o.z) * 0.7 : e.z, h, p: p + fpv.kick * 0.006, roll: fpv.dead * 0.35, fov: 2 * Math.atan(Math.tan(64 * Math.PI / 360) / fpv.zoom) * 180 / Math.PI });
}
tracker.onFrame = now => { if (tracker.engine) frame(now); };
function loop(now) { requestAnimationFrame(loop); if (!tracker.engine) frame(now); }

applySettings(); startAttract(); show('home'); requestAnimationFrame(loop);
const inv = cleanCode(new URLSearchParams(location.search).get('oda')); if (inv.length === 4) { $('code').value = inv; toast(`${inv} odasına davetlisin. Katıl’a bas.`); }

// Otomatik testler için pencere.
window.__ar = { get room() { return room; }, get match() { return match; }, tracker, stage, world, input, look, view, fpv, cs, GUNS, get me() { return me; } };
