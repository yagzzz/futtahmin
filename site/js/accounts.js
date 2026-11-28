/* Synchronous display cache, asynchronous server-only identity and scoring. */
(function (global) {
  'use strict';
  const store = global.FZStore;
  if (!store) throw Error('server-store.js hesaplardan önce yüklenmeli.');
  const listeners = new Set();
  const escapeHtml = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function current() { return store.snapshot?.account || null; }
  function points() { const s = store.snapshot; return (s?.account || s?.guest)?.points || 0; }
  function leaderboard(limit) { const rows = store.snapshot?.leaderboard || []; return typeof limit === 'number' ? rows.slice(0, limit) : rows; }
  function onChange(cb) { listeners.add(cb); return () => listeners.delete(cb); }
  function emit() { listeners.forEach(cb => { try { cb(current()); } catch (error) { console.error(error); } }); }
  global.addEventListener('fz:account-change', emit);
  async function action(path, payload, method = 'POST') {
    try { return await store.request(path, method, payload); }
    catch (error) { return {ok:false, error:error.message, status:error.status}; }
  }
  async function refresh() { await store.reload(); return current(); }
  const ready = store.ready.then(() => { emit(); return current(); }); ready.catch(() => {});
  function register(username, password, pass2) {
    if (pass2 !== undefined && pass2 !== password) return Promise.resolve({ok:false, error:'Parolalar eşleşmiyor.'});
    return action('/api/auth/register', {username, password});
  }
  const login = (username, password) => action('/api/auth/login', {username, password});
  const logout = () => action('/api/auth/logout', {});
  const changePassword = (oldPassword, newPassword) => action('/api/auth/password', {oldPassword, newPassword});
  const deleteAccount = (password, reason) => action('/api/account', {password, reason}, 'DELETE');
  const startGame = (game, difficulty = 'medium') => store.request('/api/games/start', 'POST', {game, difficulty});
  const startDailyGame = () => store.request('/api/games/daily/start', 'POST', {});
  async function submitResult(payload) {
    const result = await store.request('/api/games/result', 'POST', payload);
    // Never report a committed award as failed solely because refresh failed.
    if (!store.online) return result;
    try { await refresh(); } catch (error) { result.refreshError = error.message; }
    return result;
  }
  function disabledScore() { console.warn('Serbest puan değişimi kapalı; startGame/submitResult kullanın.'); }
  function addPoints() { disabledScore(); return points(); }
  function spend() { disabledScore(); return false; }
  function recordWin() { disabledScore(); }
  let previousFocus = null;
  function ensureModal() {
    if (document.getElementById('fzAuthModal')) return;
    const wrap = document.createElement('div'); wrap.id = 'fzAuthModal'; wrap.className = 'fz-auth-overlay';
    wrap.innerHTML = `<div class="fz-auth-box" role="dialog" aria-modal="true" aria-labelledby="fzAuthTitle">
      <button class="fz-auth-close" aria-label="Kapat">&times;</button>
      <div class="fz-auth-head"><h3 id="fzAuthTitle">Fut Tahmin'e Hoş Geldin</h3><p>Puanlarını kaydet, sıralamada yüksel.</p></div>
      <div class="fz-auth-tabs"><button class="fz-auth-tab active" data-mode="login">Giriş Yap</button><button class="fz-auth-tab" data-mode="register">Kayıt Ol</button></div>
      <form class="fz-auth-body" id="fzAuthForm">
      <label class="fz-auth-label">Kullanıcı Adı<div class="fz-input-wrap"><input id="fzAuthUser" autocomplete="username" minlength="3" maxlength="20" required></div></label>
      <label class="fz-auth-label">Parola<div class="fz-input-wrap"><input type="password" id="fzAuthPass" autocomplete="current-password" maxlength="128" placeholder="En az 8 karakter" required></div></label>
      <label class="fz-auth-label" id="fzAuthPass2Wrap" style="display:none">Parola (Tekrar)<div class="fz-input-wrap"><input type="password" id="fzAuthPass2" autocomplete="new-password" maxlength="128"></div></label>
      <div class="fz-auth-msg" id="fzAuthMsg" role="status" aria-live="polite"></div>
      <button class="fz-auth-submit" id="fzAuthSubmit" type="submit">Giriş Yap</button>
      <p class="fz-auth-hint">Hesaplar, parola özetleri ve oyun kayıtları sunucuda saklanır. Misafir kaydı bu oturum çerezine bağlıdır.</p>
      </form></div>`;
    document.body.appendChild(wrap);
    let mode = 'login'; const q = selector => wrap.querySelector(selector);
    const close = () => { wrap.classList.remove('show'); q('#fzAuthPass').value = ''; q('#fzAuthPass2').value = ''; previousFocus?.focus(); };
    q('.fz-auth-close').addEventListener('click', close);
    wrap.addEventListener('click', e => { if (e.target === wrap) close(); });
    wrap.addEventListener('keydown', e => {
      if (e.key === 'Escape') close();
      if (e.key === 'Tab') {
        const nodes = [...wrap.querySelectorAll('button,input')].filter(n => !n.disabled && n.getClientRects().length);
        const first = nodes[0], last = nodes[nodes.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    });
    wrap.querySelectorAll('[data-mode]').forEach(tab => tab.addEventListener('click', () => {
      mode = tab.dataset.mode;
      wrap.querySelectorAll('[data-mode]').forEach(t => t.classList.toggle('active', t === tab));
      q('#fzAuthPass2Wrap').style.display = mode === 'register' ? '' : 'none'; q('#fzAuthPass2').required = mode === 'register';
      q('#fzAuthPass').autocomplete = mode === 'register' ? 'new-password' : 'current-password';
      q('#fzAuthSubmit').textContent = mode === 'register' ? 'Kayıt Ol' : 'Giriş Yap'; q('#fzAuthMsg').textContent = '';
    }));
    q('#fzAuthForm').addEventListener('submit', async e => {
      e.preventDefault(); const button = q('#fzAuthSubmit'); if (button.disabled) return;
      button.disabled = true; const msg = q('#fzAuthMsg'); msg.textContent = 'İşleniyor…';
      const result = mode === 'login' ? await login(q('#fzAuthUser').value, q('#fzAuthPass').value)
        : await register(q('#fzAuthUser').value, q('#fzAuthPass').value, q('#fzAuthPass2').value);
      button.disabled = false; msg.textContent = result.ok ? '' : result.error; msg.className = 'fz-auth-msg' + (result.ok ? '' : ' error');
      if (result.ok) close();
    });
  }
  function openAuth() {
    if (!store.online) { global.alert('Bu önizlemede hesap sunucusu kapalı. Hesap açmadan oyunları misafir olarak oynayabilirsin; puan ve geçmiş sayfa kapanınca silinir.'); return; }
    ensureModal(); previousFocus = document.activeElement; document.getElementById('fzAuthModal').classList.add('show'); document.getElementById('fzAuthUser').focus();
  }
  function removePublicAccountEntryPoints() {
    document.querySelectorAll('a[href^="account.html"]').forEach(link => link.remove());
  }
  function renderNavWidgets() {
    removePublicAccountEntryPoints();
    document.querySelectorAll('[data-fz-auth]').forEach(host => {
      const user = current();
      host.innerHTML = user ? `<div class="fz-user-chip"><span class="fz-user-pts">★ ${user.points}</span><span class="fz-user-name">${escapeHtml(user.username)}</span>${user.role === 'admin' ? '<a class="fz-admin-link" href="admin.html">Yönetim</a>' : ''}<button class="fz-logout">Çıkış</button></div>`
        : `<div class="fz-user-chip guest"><span class="fz-user-pts">★ ${points()}</span></div>`;
      host.querySelector('.fz-logout')?.addEventListener('click', async () => { const result = await logout(); if (!result.ok) global.alert(result.error); });
    });
    document.querySelectorAll('[data-fz-leaderboard]').forEach(host => {
      host.innerHTML = leaderboard().map((u, i) => `<li class="lb-row top-${i + 1}"><span class="lb-rank">${i + 1}</span><span class="lb-name">${escapeHtml(u.username)}</span><span class="lb-pts">${u.points}</span><span class="lb-wins">${u.wins}</span></li>`).join('') || '<li class="lb-empty">Henüz kayıtlı oyuncu yok.</li>';
    });
  }
  onChange(renderNavWidgets);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', renderNavWidgets, {once:true}); else renderNavWidgets();
  global.FZAccount = {ready, refresh, current, points, leaderboard, login, register, logout, changePassword, deleteAccount,
    startGame, startDailyGame, submitResult, addPoints, spend, recordWin, onChange, openAuth, renderNavWidgets};
})(window);
