/* Visitor-facing server settings: multilingual announcement, no browser storage. */
(function () {
  'use strict';
  if (window.FZSiteSettings) return;

  function message(site) {
    const all = site && typeof site.announcement === 'object' ? site.announcement : {};
    const language = window.FZLocale?.language || document.documentElement.lang || 'tr';
    return String(all[language] || all.tr || '').trim();
  }

  function render() {
    const existing = document.querySelector('.site-announcement');
    const text = message(window.FZStore?.snapshot?.config?.site);
    if (!text) { existing?.remove(); return; }
    const notice = existing || document.createElement('aside');
    notice.className = 'site-announcement';
    notice.setAttribute('role', 'status');
    notice.setAttribute('aria-live', 'polite');
    notice.textContent = text;
    const nav = document.querySelector('.main-nav, .game-nav');
    if (!existing) (nav || document.body.firstElementChild)?.after(notice);
  }

  const ready = Promise.resolve(window.FZStore?.ready)
    .then(() => render())
    .catch(() => {});
  window.FZSiteSettings = { ready, render };
})();
