// Source-backed photos only. No background name search or whole-roster scraping.
// A namesake's Wikipedia page is not reliable player identity evidence.
(function () {
  'use strict';
  const CACHE_KEY = 'fz_photos_v2';
  const inFlight = new Map();
  function valid(url) {
    return /^https:\/\/a\.espncdn\.com\/i\/headshots\/soccer\/players\//.test(url || '');
  }
  async function fetchNow(player) {
    if (!player) return null;
    if (inFlight.has(player.id)) return inFlight.get(player.id);
    const promise = Promise.resolve(valid(player.photoUrl) ? player.photoUrl : null);
    inFlight.set(player.id, promise);
    try { return await promise; } finally { inFlight.delete(player.id); }
  }
  window.FZPhotos = { fetchNow };
  window.clearPhotoCache = function () {
    inFlight.clear();
    try { window.FZStore?.removeItem(CACHE_KEY); } catch (error) { /* Optional obsolete cache. */ }
  };
  async function initialize() {
    try {
      await window.FZStore?.ready;
      window.clearPhotoCache();
    } catch (error) { /* The guessing game reports bootstrap failures. */ }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initialize, { once: true });
  else initialize();
})();
