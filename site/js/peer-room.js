// PeerJS transport. Manager rooms are host-star rooms (up to five guests);
// duel keeps a single guest. Signalling/TURN are third-party services.
(function () {
  'use strict';
  let peer = null, clientConnection = null, hostFlag = false, generation = 0;
  let pendingReject = null, disconnectHandler = null, disconnected = false, gameType = 'duello';
  const hostConnections = new Map(), timers = new Set();
  let sdkPromise = null, cancelSdk = null;

  function ensurePeer() {
    if (typeof Peer !== 'undefined') return Promise.resolve();
    if (!sdkPromise) sdkPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script'); let settled = false;
      const finish = error => {
        if (settled) return; settled = true; clearTimeout(timeout); timers.delete(timeout); cancelSdk = null;
        if (error) { script.remove(); reject(error); } else resolve();
      };
      const timeout = setTimeout(() => finish(new Error('Bağlantı kitaplığı zaman aşımına uğradı.')), 15000);
      timers.add(timeout); cancelSdk = () => finish(new Error('Oda bağlantısı iptal edildi.'));
      script.src = 'js/peerjs.min.js?v=1.5.4';
      script.onload = () => finish(typeof Peer !== 'undefined' ? null : new Error('PeerJS yüklenemedi.'));
      script.onerror = () => finish(new Error('Bağlantı kitaplığı yüklenemedi. İnternet bağlantısını kontrol et.'));
      document.head.appendChild(script);
    }).catch(error => { sdkPromise = null; throw error; });
    return sdkPromise;
  }
  function clearTimers() { timers.forEach(clearTimeout); timers.clear(); }
  function later(fn, ms) { const timer = setTimeout(() => { timers.delete(timer); fn(); }, ms); timers.add(timer); }
  function connectedCount() { return hostFlag ? [...hostConnections.values()].filter(c => c?.open).length : Number(!!clientConnection?.open); }
  function close() {
    generation++; if (cancelSdk) cancelSdk(); clearTimers();
    const reject = pendingReject; pendingReject = null; disconnectHandler = null; disconnected = true;
    const oldPeer = peer; peer = null;
    try { clientConnection?.close(); } catch (_) {}
    clientConnection = null;
    for (const connection of hostConnections.values()) try { connection?.close(); } catch (_) {}
    hostConnections.clear(); hostFlag = false;
    try { oldPeer?.destroy(); } catch (_) {}
    if (reject) reject(new Error('Oda bağlantısı iptal edildi.'));
  }
  function notifyDisconnect(epoch, peerId) {
    if (epoch !== generation || disconnected) return;
    if (hostFlag && peerId) {
      if (!hostConnections.has(peerId)) return;
      hostConnections.delete(peerId); disconnectHandler?.(peerId); return;
    }
    const callback = disconnectHandler; close(); if (callback) callback(peerId);
  }
  function options() {
    return {debug:1, config:{iceServers:[
      {urls:'stun:stun.l.google.com:19302'},
      {urls:'turn:openrelay.metered.ca:443',username:'openrelayproject',credential:'openrelayproject'}
    ]}};
  }
  function randomCode() { const chars='ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; return Array.from({length:6},()=>chars[Math.floor(Math.random()*chars.length)]).join(''); }
  function wire(connection, epoch, onMessage, onOpen, fail, peerId) {
    connection.on('open', () => { if (epoch === generation && !disconnected) onOpen(peerId); });
    connection.on('data', data => {
      const valid = hostFlag ? hostConnections.get(peerId) === connection : clientConnection === connection;
      if (epoch !== generation || disconnected || !valid || !data || typeof data.type !== 'string') return;
      onMessage?.({...data, from: peerId});
    });
    const ended = error => {
      if (epoch !== generation) return;
      if (pendingReject) fail(error || new Error('Oda bağlantısı kapandı.'));
      else notifyDisconnect(epoch, peerId);
    };
    connection.on('close', () => ended()); connection.on('error', ended);
  }
  function connect(host, code, onOpen, onMessage, onDisconnect, game = 'duello') {
    close(); const epoch = generation; gameType = game;
    if (!host && !/^[A-Z2-9]{4,8}$/.test(code)) return Promise.reject(new Error('Geçerli bir oda kodu gir.'));
    if (typeof Peer === 'undefined') return ensurePeer().then(() => {
      if (epoch !== generation) throw new Error('Oda bağlantısı iptal edildi.');
      return connect(host, code, onOpen, onMessage, onDisconnect, game);
    });
    hostFlag = host; disconnected = false; disconnectHandler = onDisconnect;
    const prefix = game === 'menajer-ligi' ? 'fz-menajer-' : 'fz-duello-';
    return new Promise((resolve, reject) => {
      pendingReject = reject;
      const fail = error => {
        if (epoch !== generation) return;
        const reason = error?.type === 'peer-unavailable' ? new Error('Oda bulunamadı. Kodu ve arkadaşının odayı açık tuttuğunu kontrol et.') : new Error(error?.message || 'Sinyal sunucusuna bağlanılamadı. Tekrar dene.');
        pendingReject = null; close(); reject(reason);
      };
      const ready = value => { clearTimers(); pendingReject = null; resolve(value); };
      later(() => fail(new Error('Bağlantı zaman aşımına uğradı. Yeni oda açıp tekrar dene.')), 20000);
      let attempts = 5;
      function createPeer() {
        const roomCode = host ? randomCode() : code;
        const current = new Peer(host ? prefix + roomCode : undefined, options()); peer = current;
        current.on('open', () => {
          if (epoch !== generation || current !== peer) return;
          if (host) { ready(roomCode); return; }
          const connection = clientConnection = current.connect(prefix + roomCode, {reliable:true});
          wire(connection, epoch, onMessage, () => { ready(); onOpen?.(); }, fail, 'host');
        });
        current.on('connection', connection => {
          const peerId = String(connection.peer || 'guest');
          const limit = gameType === 'menajer-ligi' ? 5 : 1;
          if (epoch !== generation || !host || disconnected || hostConnections.size >= limit || hostConnections.has(peerId)) { try { connection.close(); } catch (_) {} return; }
          hostConnections.set(peerId, connection);
          wire(connection, epoch, onMessage, id => onOpen?.(id), fail, peerId);
        });
        current.on('error', error => {
          if (epoch !== generation || current !== peer) return;
          if (host && pendingReject && error.type === 'unavailable-id' && --attempts > 0) { peer = null; current.destroy(); createPeer(); }
          else if (pendingReject) fail(error); else notifyDisconnect(epoch);
        });
        current.on('disconnected', () => { if (current !== peer || epoch !== generation) return; if (pendingReject) fail(new Error('Sinyal bağlantısı kapandı.')); else notifyDisconnect(epoch); });
      }
      try { createPeer(); } catch (error) { fail(error); }
    });
  }
  function createRoom(onGuestJoined, onMessage, onDisconnect, game) { return connect(true, null, onGuestJoined, onMessage, onDisconnect, game); }
  function joinRoom(code, onConnected, onMessage, onDisconnect, game) { return connect(false, String(code).trim().toUpperCase(), onConnected, onMessage, onDisconnect, game); }
  function isConnected() { return connectedCount() > 0 && !disconnected; }
  function send(type, payload, onlyPeerId) {
    if (disconnected) return false;
    const message = {type, payload, t:Date.now()};
    const recipients = hostFlag ? (onlyPeerId ? [hostConnections.get(onlyPeerId)] : [...hostConnections.values()]) : [clientConnection];
    let sent = false;
    for (const connection of recipients) {
      if (!connection?.open) continue;
      try { connection.send(message); sent = true; } catch (_) { notifyDisconnect(generation, connection.peer); }
    }
    return sent;
  }
  function disconnectPeer(peerId) { const connection=hostConnections.get(peerId); if (!connection) return false; hostConnections.delete(peerId); try { connection.close(); } catch (_) {} return true; }
  window.FZRoom = {createRoom, joinRoom, send, disconnectPeer, isHost:()=>hostFlag, close, isConnected, connectedCount};
})();
