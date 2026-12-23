/* net.js — PeerJS star-topology room for AR Race.
 *
 * Model: the host owns a PeerJS peer whose id is `arrace-<CODE>`. Clients
 * connect to that id. The host transparently relays every game message it
 * receives from one client to all the others, so from the app's point of view
 * calling Net.send(obj) delivers obj to *every* peer (including locally).
 *
 * This keeps the app code topology-agnostic: it never cares who is host.
 */
(function () {
  'use strict';

  var PREFIX = 'arrace-';
  var MAX_PLAYERS = 5;

  var Net = {
    isHost: false,
    myId: null,     // our logical player id (short, e.g. host code or random)
    code: null,     // room code (uppercase)
    peer: null,     // PeerJS Peer
    conns: {},      // host: map peerId -> DataConnection ; client: {host: conn}
    players: {},    // id -> {id,name,color,host}
    _cb: {},        // callbacks
    _open: false
  };

  function log() { try { console.log.apply(console, ['[net]'].concat([].slice.call(arguments))); } catch (e) {} }

  function emit(name, a, b) { if (Net._cb[name]) Net._cb[name](a, b); }

  // Generate a 4-char A–Z/2–9 room code (no ambiguous chars).
  function makeCode() {
    var alpha = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    var s = '';
    for (var i = 0; i < 4; i++) s += alpha[Math.floor(Math.random() * alpha.length)];
    return s;
  }

  function colorFor(index) {
    var palette = ['#ff3b30', '#34c759', '#0a84ff', '#ffd60a', '#ff9f0a', '#bf5af2'];
    return palette[index % palette.length];
  }

  // ---- public ----------------------------------------------------------

  Net.on = function (map) { Object.assign(Net._cb, map); return Net; };

  Net.init = function () {
    if (!window.Peer) { emit('error', 'PeerJS yüklenemedi (internet?).'); return; }
  };

  // Host a new room. name = nickname.
  Net.host = function (name, cb) {
    Net.isHost = true;
    var code = makeCode();
    Net.code = code;
    Net.myId = code; // host's logical id == room code
    var peer = new Peer(PREFIX + code, { debug: 1 });
    Net.peer = peer;
    var t0 = setTimeout(function () { if (!Net._open) emit('error', 'Sunucuya bağlanılamadı (internet/HTTPS?).'); }, 9000);

    peer.on('open', function (id) {
      clearTimeout(t0);
      Net._open = true;
      Net.players[Net.myId] = { id: Net.myId, name: name, color: colorFor(0), host: true };
      log('hosting', code);
      broadcastRoster();
      if (cb) cb(code);
      emit('ready', { code: code, host: true });
      emit('roster', rosterList());
    });

    peer.on('connection', function (conn) {
      // Reject if full.
      if (Object.keys(Net.players).length >= MAX_PLAYERS) {
        conn.on('open', function () { conn.send({ t: 'full' }); setTimeout(function () { conn.close(); }, 200); });
        return;
      }
      conn.on('open', function () { Net.conns[conn.peer] = conn; });
      conn.on('data', function (d) { onHostData(conn, d); });
      conn.on('close', function () { removeClient(conn.peer); });
      conn.on('error', function () { removeClient(conn.peer); });
    });

    peer.on('error', function (e) {
      log('peer error', e.type, e);
      if (e.type === 'unavailable-id') emit('error', 'Oda kodu çakıştı, tekrar dene.');
      else emit('error', 'Bağlantı hatası: ' + e.type);
    });
    peer.on('disconnected', function () { try { peer.reconnect(); } catch (x) {} });
  };

  // Join an existing room by code. name = nickname.
  Net.join = function (code, name, cb) {
    Net.isHost = false;
    code = (code || '').toUpperCase().trim();
    Net.code = code;
    // Our logical id: random short id distinct from host.
    Net.myId = 'p' + Math.random().toString(36).slice(2, 7);
    var peer = new Peer({ debug: 1 });
    Net.peer = peer;
    var myName = name;
    var t0 = setTimeout(function () { if (!Net._open) emit('error', 'Odaya bağlanılamadı (kod/HTTPS?).'); }, 9000);

    peer.on('open', function () {
      var conn = peer.connect(PREFIX + code, { reliable: true });
      Net.conns.host = conn;
      conn.on('open', function () {
        clearTimeout(t0);
        Net._open = true;
        conn.send({ t: 'hello', id: Net.myId, name: myName });
        if (cb) cb(code);
        emit('ready', { code: code, host: false });
      });
      conn.on('data', function (d) { onClientData(d); });
      conn.on('close', function () { emit('closed'); });
      conn.on('error', function () { emit('error', 'Odaya bağlanılamadı.'); });
    });
    peer.on('error', function (e) {
      log('peer error', e.type);
      if (e.type === 'peer-unavailable') emit('error', 'Oda bulunamadı: ' + code);
      else emit('error', 'Bağlantı hatası: ' + e.type);
    });
  };

  // Send a game message to everyone (incl. self via local handler).
  Net.send = function (obj) {
    obj._from = Net.myId;
    if (Net.isHost) {
      relayToAll(obj, null);       // to every client
      emit('data', obj);           // local
    } else {
      var c = Net.conns.host;
      if (c && c.open) c.send(obj);
      // local echo for responsiveness on messages that are about self:
      emit('data', obj);
    }
  };

  Net.list = rosterList;

  Net.close = function () {
    try { if (Net.peer) Net.peer.destroy(); } catch (e) {}
    Net.peer = null; Net.conns = {}; Net.players = {}; Net._open = false;
  };

  // ---- host internals --------------------------------------------------

  function onHostData(conn, d) {
    if (!d || !d.t) return;
    if (d.t === 'hello') {
      var idx = Object.keys(Net.players).length;
      Net.players[d.id] = { id: d.id, name: (d.name || 'Oyuncu').slice(0, 12), color: colorFor(idx), host: false };
      Net.conns[conn.peer] = conn;
      conn._pid = d.id;
      broadcastRoster();
      emit('roster', rosterList());
      emit('join', Net.players[d.id]);
      return;
    }
    // Any other message: relay to the other clients and handle locally.
    relayToAll(d, conn.peer);
    emit('data', d);
  }

  function removeClient(peerId) {
    var conn = Net.conns[peerId];
    var pid = conn && conn._pid;
    delete Net.conns[peerId];
    if (pid && Net.players[pid]) {
      var p = Net.players[pid];
      delete Net.players[pid];
      broadcastRoster();
      emit('roster', rosterList());
      emit('leave', p);
    }
  }

  function relayToAll(obj, exceptPeerId) {
    for (var pid in Net.conns) {
      if (pid === exceptPeerId) continue;
      var c = Net.conns[pid];
      if (c && c.open) { try { c.send(obj); } catch (e) {} }
    }
  }

  function broadcastRoster() {
    var msg = { t: 'roster', players: rosterList() };
    relayToAll(msg, null);
  }

  // ---- client internals ------------------------------------------------

  function onClientData(d) {
    if (!d || !d.t) return;
    if (d.t === 'full') { emit('error', 'Oda dolu (max ' + MAX_PLAYERS + ').'); return; }
    if (d.t === 'roster') {
      Net.players = {};
      d.players.forEach(function (p) { Net.players[p.id] = p; });
      emit('roster', rosterList());
      return;
    }
    emit('data', d);
  }

  function rosterList() {
    return Object.keys(Net.players).map(function (k) { return Net.players[k]; });
  }

  Net.MAX_PLAYERS = MAX_PLAYERS;
  window.Net = Net;
})();
