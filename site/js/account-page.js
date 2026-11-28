/* Account/profile UI. Kept external so production CSP needs no inline scripts. */
(function () {
  'use strict';

  const q = id => document.getElementById(id);
  const requestedName = new URLSearchParams(location.search).get('user');
  const gameName = game => ({
    'oyuncu-tahmini': 'Oyuncu Tahmini',
    duello: 'Düello',
    'menajer-ligi': 'Menajer Ligi',
    connections: 'Futbol Bağlantıları',
    bingo: 'Futbol Bingo',
    heatmap: 'Futbol Isı Haritası',
    'tiki-taka-toe': 'Tiki Taka Toe',
    'pack-11': 'Paket 11'
  }[game] || game);
  let renderId = 0;
  let accountMode = 'login';

  function setAccountMode(mode) {
    accountMode = mode === 'register' ? 'register' : 'login';
    const registering = accountMode === 'register';
    q('guestLoginTab').classList.toggle('active', !registering);
    q('guestRegisterTab').classList.toggle('active', registering);
    q('guestLoginTab').setAttribute('aria-selected', String(!registering));
    q('guestRegisterTab').setAttribute('aria-selected', String(registering));
    q('guestAuthConfirmRow').hidden = !registering;
    q('guestAuthConfirm').required = registering;
    q('guestAuthPassword').autocomplete = registering ? 'new-password' : 'current-password';
    q('guestAuthSubmit').innerHTML = registering ? 'Kayıt Ol' : 'Giriş Yap';
    q('guestAuthMessage').textContent = '';
    q('guestAuthMessage').className = 'acc-msg';
  }

  function toggleEyes() {
    document.querySelectorAll('.fz-toggle-eye').forEach(button => {
      button.addEventListener('click', () => {
        const input = q(button.dataset.target);
        const showing = input.type === 'text';
        input.type = showing ? 'password' : 'text';
    		button.textContent = showing ? 'Göster' : 'Gizle';
      });
    });
  }

  function item(list, text) {
    const node = document.createElement('li');
    node.textContent = text;
    q(list).append(node);
  }

  async function render() {
    const id = ++renderId;
    const current = window.FZAccount ? FZAccount.current() : null;
    const own = current && (!requestedName || requestedName === current.username);
    (own ? q('accPublicSlot') : q('profileMount')).append(q('publicProfile'));
    q('guestView').style.display = current || requestedName ? 'none' : 'block';
    q('userView').style.display = own ? 'block' : 'none';
    q('publicProfile').hidden = true;

    const name = requestedName || current?.username;
    q('profileStatus').textContent = name ? 'Profil yükleniyor…' : 'Misafir puanı: ' + FZAccount.points();
    if (name) {
      await new Promise(resolve => setTimeout(resolve, 0));
      try {
        const result = await FZStore.request('/api/profile/' + encodeURIComponent(name));
        if (id !== renderId) return;
        const profile = result.profile;
        q('publicProfile').hidden = false;
        q('publicName').textContent = profile.username;
        q('publicJoined').textContent = 'Katılım: ' + new Date(profile.created).toLocaleDateString('tr-TR');
        q('publicTotals').textContent = `${profile.points} puan · ${profile.wins} galibiyet`;
        q('profileStats').replaceChildren();
        q('profileHistory').replaceChildren();
        profile.stats.forEach(stat => item('profileStats', `${gameName(stat.game)}: ${stat.played} oyun · ${stat.attempts} deneme · ${stat.wins} başarı (%${stat.successRate}) · ${stat.points} puan`));
        profile.recent.forEach(round => item('profileHistory', `${new Date(round.completed_at).toLocaleString('tr-TR')} · ${gameName(round.game)} · ${round.difficulty} · ${({ win: 'Galibiyet', loss: 'Mağlubiyet', draw: 'Beraberlik' }[round.outcome])} · ${round.attempts} deneme · ${round.score} puan`));
        if (!profile.stats.length) item('profileStats', 'Henüz tamamlanmış oyun yok.');
        if (!profile.recent.length) item('profileHistory', 'Henüz oyun geçmişi yok.');
        q('profileStatus').textContent = '';
      } catch (error) {
        if (id === renderId) q('profileStatus').textContent = error.message;
      }
    }
    if (!own) return;

    q('accAvatar').textContent = current.username.slice(0, 1).toUpperCase();
    q('accName').textContent = current.username;
    q('accJoined').textContent = current.created ? ('Katılım: ' + new Date(current.created).toLocaleDateString('tr-TR')) : '';
    q('accPoints').textContent = current.points;
    q('accWins').textContent = current.wins;
    const rank = FZAccount.leaderboard().findIndex(entry => entry.username === current.username);
    q('accRank').textContent = rank >= 0 ? ('#' + (rank + 1)) : '—';
  }

  q('guestLoginBtn').addEventListener('click', () => FZAccount.openAuth());
  q('guestLoginTab').addEventListener('click', () => setAccountMode('login'));
  q('guestRegisterTab').addEventListener('click', () => setAccountMode('register'));
  q('guestAuthForm').addEventListener('submit', async event => {
    event.preventDefault();
    const message = q('guestAuthMessage');
    const submit = q('guestAuthSubmit');
    if (!FZStore.online) {
      message.className = 'acc-msg error';
      message.textContent = 'Hesap sunucusu şu anda bağlı değil. Misafir olarak oynayabilirsin.';
      return;
    }
    const username = q('guestAuthUser').value.trim();
    const password = q('guestAuthPassword').value;
    const confirm = q('guestAuthConfirm').value;
    if (accountMode === 'register' && password !== confirm) {
      message.className = 'acc-msg error';
      message.textContent = 'Parolalar eşleşmiyor.';
      return;
    }
    submit.disabled = true;
    message.className = 'acc-msg';
    message.textContent = accountMode === 'register' ? 'Hesap oluşturuluyor…' : 'Giriş yapılıyor…';
    const result = accountMode === 'register'
      ? await FZAccount.register(username, password, confirm)
      : await FZAccount.login(username, password);
    submit.disabled = false;
    if (result.ok) {
      q('guestAuthPassword').value = '';
      q('guestAuthConfirm').value = '';
      message.textContent = '';
      return;
    }
    message.className = 'acc-msg error';
    message.textContent = result.error || 'Hesap işlemi tamamlanamadı.';
  });
  q('logoutBtn').addEventListener('click', async () => {
    const result = await FZAccount.logout();
    if (!result.ok) q('profileStatus').textContent = result.error;
  });
  q('refreshProfile')?.addEventListener('click', async () => {
    q('refreshProfile').disabled = true;
    try { await FZAccount.refresh(); }
    catch (error) { q('profileStatus').textContent = error.message; }
    finally { q('refreshProfile').disabled = false; }
  });
  q('changePassBtn').addEventListener('click', async () => {
    const message = q('passMsg');
    const currentPassword = q('curPass').value;
    const newPassword = q('newPass').value;
    if (newPassword !== q('newPass2').value) {
      message.className = 'acc-msg error';
      message.textContent = 'Yeni parolalar eşleşmiyor.';
      return;
    }
    message.className = 'acc-msg';
    message.textContent = 'İşleniyor…';
    q('changePassBtn').disabled = true;
    const result = await FZAccount.changePassword(currentPassword, newPassword);
    q('changePassBtn').disabled = false;
    if (result.ok) {
      message.className = 'acc-msg ok';
      message.textContent = 'Parola güncellendi.';
      q('curPass').value = '';
      q('newPass').value = '';
      q('newPass2').value = '';
    } else {
      message.className = 'acc-msg error';
      message.textContent = result.error || 'Bir hata oluştu.';
    }
  });
  q('deleteAccBtn').addEventListener('click', async () => {
    const message = q('delMsg');
    const reason = q('deleteReason').value.trim();
    if (reason.length < 3) { message.className = 'acc-msg error'; message.textContent = 'Lütfen kısaca nedenini yaz.'; return; }
    if (!confirm('Hesabını kalıcı olarak silmek istediğine emin misin? Bu işlem geri alınamaz.')) return;
    message.className = 'acc-msg';
    message.textContent = 'Siliniyor…';
    q('deleteAccBtn').disabled = true;
    const result = await FZAccount.deleteAccount(q('delPass').value, reason);
    q('deleteAccBtn').disabled = false;
    if (result.ok) {
      location.href = 'index.html';
    } else {
      message.className = 'acc-msg error';
      message.textContent = result.error || 'Bir hata oluştu.';
    }
  });

  toggleEyes();
  FZAccount.onChange(render);
  FZAccount.ready.then(render).catch(error => { q('profileStatus').textContent = error.message; });
})();
