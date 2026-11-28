/* SQLite is authoritative when available; static previews keep a transient guest game. */
(function (global) {
  'use strict';
  if (global.FZStore) return;
  const cache = new Map(), pending = [], transientRounds = new Map();
  let snapshot = null, csrf = '', initialized = false, transitioning = false, online = true;
  let chain = Promise.resolve(), lastError = null;
  const clone = value => JSON.parse(JSON.stringify(value));
  const emit = (name, detail) => global.dispatchEvent(new CustomEvent(name, {detail}));
  async function http(path, method = 'GET', body) {
    if (typeof path !== 'string' || !path.startsWith('/api/') || /[\\\s]/.test(path)) throw Error('Geçersiz API adresi.');
    const response = await fetch(path, {
      method, credentials: 'same-origin', cache: 'no-store', redirect: 'error',
      headers: {Accept: 'application/json', ...(method === 'GET' ? {} : {'Content-Type': 'application/json', 'X-CSRF-Token': csrf})},
      ...(method === 'GET' ? {} : {body: JSON.stringify(body === undefined ? {} : body)})
    });
    let result;
    try { result = await response.json(); } catch (_) { throw Error('Sunucu geçerli JSON döndürmedi.'); }
    if (!response.ok || !result.ok) {
      const error = Error(result.error || 'Sunucu isteği başarısız.'); error.status = response.status; throw error;
    }
    return result;
  }
  async function bootstrap() {
    const result = await http('/api/bootstrap');
    if (typeof result.csrf !== 'string' || !result.state || !Array.isArray(result.leaderboard)) throw Error('Geçersiz başlangıç verisi.');
    csrf = result.csrf; snapshot = clone(result); cache.clear();
    Object.entries(result.state).forEach(([key, value]) => cache.set(key, typeof value === 'string' ? value : JSON.stringify(value)));
    initialized = true; transitioning = false;
    emit('fz:store-ready', clone(result)); emit('fz:account-change', clone(result.account));
    return clone(result);
  }
  function startTransientGuest(error) {
    // A static preview has no /api endpoint. Games remain usable without an
    // account, but there is deliberately no browser-storage persistence.
    online = false;
    csrf = '';
    snapshot = {ok:true, csrf:'', account:null, guest:{points:0, wins:0}, state:{}, leaderboard:[], config:{ads:{enabled:false, placements:{}}}};
    cache.clear(); initialized = true; transitioning = false;
    lastError = null;
    emit('fz:store-ready', clone(snapshot));
    emit('fz:account-change', null);
    emit('fz:transient-guest', {message:error?.message || 'Sunucuya bağlanılamadı.'});
    return clone(snapshot);
  }
  const ready = bootstrap().catch(startTransientGuest);
  function enqueue(operation) {
    const result = chain.then(() => ready).then(operation);
    chain = result.catch(() => {}); return result;
  }
  async function persist() {
    if (!online) { pending.length = 0; return; }
    try {
      while (pending.length) {
        const item = pending[0];
        await http('/api/state/' + encodeURIComponent(item.key), item.method, item.body);
        pending.shift();
      }
      lastError = null;
    } catch (error) {
      lastError = error; emit('fz:store-error', {message: error.message, pending: pending.length});
      throw error; // Retain failed writes for explicit flush/reload retry.
    }
  }
  function writable() {
    if (!initialized) throw Error('Önce FZStore.ready beklenmeli.');
    if (transitioning) throw Error('Hesap değişirken oyun durumu yazılamaz.');
  }
  function keyOf(key) {
    key = String(key);
    if (!/^[A-Za-z0-9_.:-]{1,100}$/.test(key)) throw Error('Geçersiz durum anahtarı.');
    return key;
  }
  function queue(key, method, body) {
    if (!online) return;
    pending.push({key, method, body});
    if (!lastError) enqueue(persist).catch(() => {});
  }
  function setItem(key, value) {
    writable(); key = keyOf(key); value = String(value);
    if (new TextEncoder().encode(JSON.stringify(value)).length > 65536) throw Error('Durum sınırı 64 KB.');
    if (!cache.has(key) && cache.size >= 100) throw Error('Durum kotası dolu.');
    cache.set(key, value); queue(key, 'PUT', {value});
  }
  function removeItem(key) { writable(); key = keyOf(key); cache.delete(key); queue(key, 'DELETE', {}); }
  function clear() { writable(); [...cache.keys()].forEach(removeItem); }
  function flush() { return enqueue(persist); }
  function reload() {
    if (transitioning) return Promise.reject(Error('Hesap değişimi sürüyor.'));
    transitioning = true;
    return enqueue(async () => {
      await persist();
      try { online = true; return await bootstrap(); }
      catch (error) { return startTransientGuest(error); }
    }).finally(() => { transitioning = false; });
  }
  function offlineRequest(path, method, body) {
    if (method === 'GET' && (path === '/api/config' || path === '/api/public/config')) {
      return Promise.resolve({ok:true, site:{}, seo:{pages:{}}, ads:{enabled:false, placements:{}}});
    }
    if (method === 'POST' && path === '/api/games/start') {
      const game = body?.game;
      if (!['oyuncu-tahmini', 'duello', 'menajer-ligi', 'connections', 'bingo', 'heatmap', 'tiki-taka-toe', 'pack-11'].includes(game)) return Promise.reject(Error('Geçersiz oyun.'));
      const round = {id:'gecici-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2,8), game, difficulty:body?.difficulty || 'normal'};
      transientRounds.set(round.id, round);
      return Promise.resolve({ok:true, round});
    }
    if (method === 'POST' && path === '/api/games/result') {
      const attempts = Number(body?.attempts);
      const round = transientRounds.get(body?.roundId);
      if (!round) return Promise.reject(Error('Bu geçici tur bulunamadı veya zaten kaydedildi.'));
      transientRounds.delete(round.id);
      const base = {'oyuncu-tahmini':100, duello:75, 'menajer-ligi':150, connections:120, bingo:90, heatmap:110, 'tiki-taka-toe':90, 'pack-11':100}[round.game];
      const multiplier = {easy:.75, normal:1, medium:1, hard:1.5, extreme:2}[round.difficulty] || 1;
      const score = body?.outcome === 'win' && Number.isInteger(attempts) && attempts >= 1 && attempts <= 10
        ? Math.min(200, Math.max(10, Math.round(base * multiplier) - (attempts - 1) * 10)) : 0;
      snapshot.guest.points += score;
      snapshot.guest.wins += Number(body?.outcome === 'win');
      emit('fz:account-change', null);
      return Promise.resolve({ok:true, score, points:snapshot.guest.points, transient:true});
    }
    return Promise.reject(Error('Sunucu kapalıyken hesap, sıralama ve kalıcı geçmiş kullanılamaz. Oyunu misafir olarak oynayabilirsin.'));
  }
  function request(path, method = 'GET', body) {
    method = method.toUpperCase();
    if (!online) return offlineRequest(path, method, body);
    const identity = method !== 'GET' && (/^\/api\/auth\/(login|register|logout|password)$/.test(path) || path === '/api/account');
    if (transitioning) return Promise.reject(Error('Hesap değişimi sürüyor.'));
    if (identity) transitioning = true;
    return enqueue(async () => {
      await persist();
      const result = await http(path, method, body);
      if (identity) {
        // Do not expose the old user's cache if the new bootstrap fails.
        cache.clear(); snapshot = null; initialized = false;
        try { await bootstrap(); }
        catch (error) { emit('fz:account-change', null); throw error; }
      }
      return result;
    }).finally(() => { if (identity) transitioning = false; });
  }
  global.FZStore = {
    ready, request, reload, flush, setItem, removeItem, clear,
    getItem: key => cache.has(String(key)) ? cache.get(String(key)) : null,
    key: index => [...cache.keys()][Number(index) >>> 0] ?? null,
    get length() { return cache.size; }, get snapshot() { return snapshot ? clone(snapshot) : null; },
    get pending() { return pending.length; }, get error() { return lastError; }, get online() { return online; }
  };
  global.addEventListener('beforeunload', event => { if (pending.length) { event.preventDefault(); event.returnValue = ''; } });
})(window);