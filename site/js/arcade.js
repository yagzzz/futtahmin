/* Shared, server-scored primitives for Fut Tahmin's short football games. */
(function (global) {
  'use strict';
  const ready = Promise.all([
    FZStore.ready,
    document.readyState === 'loading'
      ? new Promise(resolve => document.addEventListener('DOMContentLoaded', resolve, { once: true }))
      : Promise.resolve()
  ]);
  const $ = id => document.getElementById(id);
  const esc = value => String(value == null ? '' : value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]));
  const normalize = value => typeof normalizeSearch === 'function' ? normalizeSearch(value) : String(value || '').toLocaleLowerCase('tr');
  function pool() {
    // `PLAYERS` is a top-level lexical binding in players.js rather than a
    // window property. FZPool resolves that binding in both normal browsers
    // and static FTP previews, so use it before the optional global fallback.
    const source = global.FZPool?.forGuess ? global.FZPool.forGuess('hard', 'all') : global.PLAYERS;
    return (source || []).filter(player => player && !player.retired && (player.dataStatus === 'snapshot' || player.dataStatus == null));
  }
  function pick(items) { return items[Math.floor(Math.random() * items.length)] || null; }
  function sample(items, count, filter = () => true, used = new Set()) {
    const copy = items.filter(item => filter(item) && !used.has(item.id)).sort(() => Math.random() - 0.5);
    return copy.slice(0, count);
  }
  function positionGroup(player) {
    const pos = player.positionGroup || player.position || '';
    if (/kaleci|gk/i.test(pos)) return 'Kaleci';
    if (/defans|cb|lb|rb/i.test(pos)) return 'Defans';
    if (/orta|cm|cdm|cam|lm|rm/i.test(pos)) return 'Orta saha';
    return 'Forvet';
  }
  function playerLine(player) { return `${player.flag || '⚽'} ${player.name} · ${player.club}`; }
  function gameIndex(player) {
    if (global.FZPool?.ratingOf) return global.FZPool.ratingOf(player);
    const history = Array.isArray(player.clubHistory) ? player.clubHistory.length : 0;
    return Math.max(55, Math.min(92, 58 + history * 4));
  }
  function setStatus(id, text, kind = '') { const node = $(id); if (node) { node.textContent = text; node.className = 'arcade-status ' + kind; } }
  async function openRound(game, difficulty = 'medium') {
    const result = await FZAccount.startGame(game, difficulty);
    const roundId = result?.id || result?.round?.id;
    if (!roundId) throw new Error('Oyun oturumu başlatılamadı.');
    let settled = false;
    return async (outcome, attempts) => {
      if (settled) return null;
      settled = true;
      try { return await FZAccount.submitResult({ roundId, outcome, attempts: Math.max(1, Math.min(10, attempts || 1)) }); }
      catch (error) { return { ok: false, error: error.message }; }
    };
  }
  function finishPanel(id, title, copy, onRestart) {
    const panel = $(id); if (!panel) return;
    panel.innerHTML = `<h2>${esc(title)}</h2><p>${esc(copy)}</p><button type="button" class="btn-primary">Yeni tur</button>`;
    panel.hidden = false;
    panel.querySelector('button').addEventListener('click', onRestart);
  }
  global.FZArcade = Object.freeze({ ready, $, esc, normalize, pool, pick, sample, positionGroup, playerLine, gameIndex, setStatus, openRound, finishPanel });
})(window);
