/* Page-owned dependencies. Never replay DOMContentLoaded for late scripts. */
(function () {
  'use strict';
  if (window.FZBootstrap) return;
  const entry = document.currentScript;
  const state = window.FZBootstrap = { status: 'loading', ready: null };
  const domReady = document.readyState === 'loading'
    ? new Promise(resolve => document.addEventListener('DOMContentLoaded', resolve, { once: true }))
    : Promise.resolve();

  function source(value) {
    if (typeof value !== 'string') throw new Error('Invalid dependency');
    const url = new URL(value, document.baseURI);
    const local = url.origin === location.origin && /^\/js\/[a-z0-9-]+\.js$/i.test(url.pathname);
    if (!local || url.username || url.password || url.hash) throw new Error('Invalid dependency');
    if (!url.searchParams.has('v')) url.searchParams.set('v', '20260910.1');
    return url.href;
  }
  function load(src) {
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      const timer = setTimeout(() => { script.remove(); reject(new Error('Dependency timeout')); }, 30000);
      script.src = src;
      script.async = false;
      script.referrerPolicy = 'no-referrer';
      script.onload = () => { clearTimeout(timer); resolve(); };
      script.onerror = () => { clearTimeout(timer); script.remove(); reject(new Error('Dependency unavailable')); };
      document.head.append(script);
    });
  }
  state.ready = (async () => {
    await domReady;
    try {
      const list = JSON.parse(entry.dataset.scripts);
      if (!Array.isArray(list) || !list.length) throw new Error('Missing dependencies');
      const urls = list.map(source);
      if (new Set(urls).size !== urls.length) throw new Error('Duplicate dependency');
      if (!window.FZStore || typeof window.FZStore.ready?.then !== 'function') throw new Error('Store unavailable');
      await window.FZStore.ready;
      // Locale owns translated chrome and observes later game UI mutations.
      // It is loaded once for every public page before account/game scripts.
      await load(source('js/locale.js'));
      if (!window.FZLocale || typeof window.FZLocale.ready?.then !== 'function') throw new Error('Locale unavailable');
      await window.FZLocale.ready;
      await load(source('js/site-settings.js'));
      for (const url of urls) {
        await load(url);
        const pathname = new URL(url).pathname;
        if (pathname === '/js/accounts.js') {
          if (!window.FZAccount || typeof window.FZAccount.ready?.then !== 'function') throw new Error('Account unavailable');
          await window.FZAccount.ready;
        }
        // Other games need the whole roster; Tahmin opts into league-lazy data.
        if (pathname === '/js/player-meta.js' && entry.dataset.playerScope !== 'lazy') await window.FZPlayers?.loadAll?.();
      }
      state.status = 'ready';
      document.dispatchEvent(new Event('fz:game-ready'));
      return true;
    } catch (error) {
      state.status = 'error';
      const message = document.createElement('section');
      message.className = 'boot-error';
      message.setAttribute('role', 'alert');
      const text = document.createElement('p');
      text.textContent = 'Oyun dosyaları yüklenemedi. İnternet bağlantını kontrol edip yeniden dene.';
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.className = 'btn-secondary';
      retry.textContent = 'Yeniden yükle';
      retry.addEventListener('click', () => location.reload());
      message.append(text, retry);
      (document.querySelector('main') || document.body).prepend(message);
      document.dispatchEvent(new Event('fz:boot-error'));
      return false;
    }
  })();
})();