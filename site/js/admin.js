/* Server-backed administrator controls. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  let config = {site:{announcement:{}}, seo:{site:{}, analytics:{}, robots:{}, pages:{}}, ads:{enabled:false, provider:'adsense', publisherId:'', slots:{}}}, users = [];
  let seoPage = 'index.html';
  let announcementLocale = 'tr';
  let feedback = [];
  let ipBans = [];
  function status(message, error = false) { $('adminStatus').textContent = message; $('adminStatus').className = 'admin-status ' + (error ? 'error' : 'success'); }
  function hide() { $('adminShell').hidden = true; $('adminGate').hidden = false; users = []; $('usersBody').replaceChildren(); }
  async function task(button, fn) {
    button.disabled = true;
    try { await fn(); }
    catch (error) { status(error.message, true); if ([401,403].includes(error.status)) { hide(); $('gateError').textContent = error.message; } }
    finally { button.disabled = false; }
  }
  const save = (key, value) => FZStore.request('/api/admin/config/' + key, 'PUT', {value});
  function readSeo() {
    config.seo.pages[seoPage] = {title:$('seoTitle').value, description:$('seoDescription').value, canonical:$('seoCanonical').value, image:$('seoImage').value, type:$('seoType').value, noindex:$('seoNoindex').checked};
    config.seo.site = {...config.seo.site, name:$('seoSiteName').value, baseUrl:$('seoBaseUrl').value, defaultImage:$('seoDefaultImage').value};
    config.seo.analytics = {googleSiteVerification:$('seoGoogleVerification').value};
    config.seo.robots = {...config.seo.robots, allowAll:$('seoAllowIndex').checked};
  }
  function renderSeo() {
    const page = config.seo.pages[seoPage] || {};
    $('seoTitle').value = page.title || ''; $('seoDescription').value = page.description || '';
    $('seoCanonical').value = page.canonical || ''; $('seoImage').value = page.image || ''; $('seoType').value = page.type || 'website'; $('seoNoindex').checked = page.noindex === true;
    $('seoSiteName').value = config.seo.site?.name || ''; $('seoBaseUrl').value = config.seo.site?.baseUrl || ''; $('seoDefaultImage').value = config.seo.site?.defaultImage || ''; $('seoGoogleVerification').value = config.seo.analytics?.googleSiteVerification || ''; $('seoAllowIndex').checked = config.seo.robots?.allowAll !== false;
  }
  function renderAnnouncement() {
    const announcement = typeof config.site.announcement === 'object' && config.site.announcement ? config.site.announcement : {tr:config.site.announcement || ''};
    $('announcementLocale').value = announcementLocale;
    $('siteAnnouncement').value = announcement[announcementLocale] || '';
  }
  function readAnnouncement() {
    const announcement = typeof config.site.announcement === 'object' && config.site.announcement ? {...config.site.announcement} : {tr:config.site.announcement || ''};
    const text = $('siteAnnouncement').value.trim();
    if (text) announcement[announcementLocale] = text; else delete announcement[announcementLocale];
    return announcement;
  }
  function renderSeoPageOptions() {
    const select = $('seoPage'), current = Object.keys(config.seo.pages).includes(seoPage) ? seoPage : Object.keys(config.seo.pages)[0];
    select.replaceChildren();
    for (const page of Object.keys(config.seo.pages)) { const option = document.createElement('option'); option.value = page; option.textContent = page; select.append(option); }
    seoPage = current || 'index.html'; select.value = seoPage;
  }
  function readAd() {
    const slot = name => ({ enabled: $('adsense' + name + 'Enabled').checked, slot: $('adsense' + name + 'Slot').value.trim() });
    config.ads = { enabled: $('adsEnabled').checked, provider: 'adsense', publisherId: $('adsensePublisherId').value.trim(), slots: {
      game_left: slot('GameLeft'), game_right: slot('GameRight'), game_middle: slot('GameMiddle'), game_end: slot('GameEnd'), profile_end: slot('ProfileEnd')
    }};
  }
  function renderAd() {
    const ads = config.ads?.provider === 'adsense' ? config.ads : { enabled:false, publisherId:'', slots:{} };
    const set = (name, key) => { const item = ads.slots?.[key] || {}; $('adsense' + name + 'Enabled').checked = item.enabled === true; $('adsense' + name + 'Slot').value = item.slot || ''; };
    $('adsEnabled').checked = ads.enabled === true; $('adsensePublisherId').value = ads.publisherId || '';
    set('GameLeft', 'game_left'); set('GameRight', 'game_right'); set('GameMiddle', 'game_middle'); set('GameEnd', 'game_end'); set('ProfileEnd', 'profile_end');
  }
  function renderUsers() {
    $('usersBody').replaceChildren();
    $('userSummary').textContent = `${users.length} hesap yüklendi (en fazla 1000). ${users.filter(u => u.disabled).length} devre dışı.`;
    const query = $('userSearch').value.toLocaleLowerCase('tr');
    for (const user of users.filter(u => u.username.toLocaleLowerCase('tr').includes(query))) {
      const tr = document.createElement('tr'), name = document.createElement('td'), link = document.createElement('a');
      link.href = 'account.html?user=' + encodeURIComponent(user.username); link.textContent = user.username; name.append(link); tr.append(name);
      for (const value of [user.role, user.points, user.wins, user.disabled ? 'Devre dışı' : 'Etkin']) { const td = document.createElement('td'); td.textContent = value; tr.append(td); }
      const td = document.createElement('td'), button = document.createElement('button');
      button.className = 'btn-sec'; button.textContent = user.disabled ? 'Etkinleştir' : 'Devre Dışı Bırak'; button.disabled = user.role === 'admin';
      button.addEventListener('click', () => task(button, async () => {
        if (!confirm(`${user.username}: ${button.textContent}?`)) return;
        await FZStore.request('/api/admin/users/' + encodeURIComponent(user.id), 'PATCH', {disabled:!user.disabled});
        users = (await FZAuth.requireAdmin()).users; renderUsers(); status('Kullanıcı durumu sunucuya kaydedildi.');
      }));
      const remove = document.createElement('button');
      remove.className = 'btn-sec danger'; remove.textContent = 'Hesabı Kapat'; remove.disabled = user.role === 'admin';
      remove.addEventListener('click', () => task(remove, async () => {
        if (!confirm(`${user.username} hesabı ve tüm oyun kayıtları kalıcı olarak silinsin mi? Bu işlem geri alınamaz.`)) return;
        await FZStore.request('/api/admin/users/' + encodeURIComponent(user.id), 'DELETE', {});
        users = (await FZAuth.requireAdmin()).users; renderUsers(); status('Hesap ve ilişkili kayıtlar kalıcı olarak silindi.');
      }));
      td.append(button, remove); tr.append(td); $('usersBody').append(tr);
    }
  }
  function renderFeedback() {
    const body = $('feedbackBody'); body.replaceChildren();
    for (const item of feedback) {
      const tr = document.createElement('tr');
      const add = value => { const td = document.createElement('td'); td.textContent = value; tr.append(td); };
      add(new Date(item.created_at).toLocaleString('tr-TR'));
      add(`${item.page} · ${item.category}`);
      add(item.description);
      const attachment = document.createElement('td');
      if (item.attachment_id) { const link = document.createElement('a'); link.href = '/api/admin/attachments/' + encodeURIComponent(item.attachment_id); link.target = '_blank'; link.rel = 'noopener'; link.textContent = 'Güvenli ek'; attachment.append(link); } else attachment.textContent = '—';
      tr.append(attachment);
      const state = document.createElement('td'), select = document.createElement('select');
      for (const name of ['new','reviewed','closed']) { const option = document.createElement('option'); option.value = name; option.textContent = ({new:'Yeni',reviewed:'İncelendi',closed:'Kapandı'})[name]; option.selected = item.status === name; select.append(option); }
      select.addEventListener('change', () => task(select, async () => { await FZStore.request('/api/admin/feedback/' + encodeURIComponent(item.id), 'PATCH', {status:select.value}); item.status = select.value; status('Geri bildirim durumu kaydedildi.'); }));
      state.append(select); tr.append(state); body.append(tr);
    }
    if (!feedback.length) { const tr = document.createElement('tr'), td = document.createElement('td'); td.colSpan = 5; td.textContent = 'Geri bildirim yok.'; tr.append(td); body.append(tr); }
  }
  async function refreshFeedback() { feedback = (await FZStore.request('/api/admin/feedback')).feedback; renderFeedback(); }
  function renderIpBans() {
    const list = $('ipBanList'); list.replaceChildren();
    if (!ipBans.length) { const empty = document.createElement('p'); empty.className = 'admin-empty'; empty.textContent = 'Aktif IP yasağı yok.'; list.append(empty); return; }
    for (const ban of ipBans) { const row = document.createElement('article'); row.className = 'admin-ban-row'; const text = document.createElement('div'); const ip = document.createElement('strong'); ip.textContent = ban.display; const reason = document.createElement('span'); reason.textContent = ban.reason; const date = document.createElement('small'); date.textContent = new Date(ban.created_at).toLocaleString('tr-TR'); text.append(ip, reason, date); const remove = document.createElement('button'); remove.className = 'btn-sec'; remove.textContent = 'Yasağı kaldır'; remove.addEventListener('click', () => task(remove, async () => { await FZStore.request('/api/admin/ip-bans/' + encodeURIComponent(ban.id), 'DELETE', {}); await refreshIpBans(); status('IP yasağı kaldırıldı.'); })); row.append(text, remove); list.append(row); }
  }
  async function refreshIpBans() { ipBans = (await FZStore.request('/api/admin/ip-bans')).bans; renderIpBans(); }
  async function openPanel() {
    users = (await FZAuth.requireAdmin()).users;
    for (const key of ['site','seo','ads']) config[key] = (await FZStore.request('/api/admin/config/' + key)).value;
    config.seo.pages ||= {}; config.seo.site ||= {}; config.seo.analytics ||= {}; config.seo.robots ||= {}; config.ads ||= {enabled:false, provider:'adsense', publisherId:'', slots:{}};
    $('siteTitle').value = config.site.title || config.seo.pages['index.html']?.title || ''; $('siteDescription').value = config.site.description || config.seo.pages['index.html']?.description || ''; renderAnnouncement();
    $('adsEnabled').checked = config.ads.enabled; renderSeoPageOptions(); renderSeo(); renderAd(); renderUsers(); await Promise.all([refreshFeedback(), refreshIpBans()]);
    $('adminGate').hidden = true; $('adminShell').hidden = false; status('Sunucu kayıtları yüklendi.');
  }
  $('gateForm').addEventListener('submit', e => {
    e.preventDefault(); task($('gateSubmit'), async () => {
      const result = await FZAuth.verify($('gateUsername').value, $('gatePassword').value); $('gatePassword').value = '';
      if (!result.ok) { $('gateError').textContent = result.error; return; }
      $('gateError').textContent = ''; await openPanel();
    });
  });
  $('btnLogout').addEventListener('click', () => task($('btnLogout'), async () => { const result = await FZAuth.endSession(); if (!result.ok) throw Error(result.error); hide(); }));
  document.querySelectorAll('[data-tab]').forEach(button => button.addEventListener('click', () => {
    document.querySelectorAll('.anav').forEach(node => node.classList.toggle('active', node === button));
    document.querySelectorAll('.atab').forEach(node => node.classList.toggle('active', node.id === 'tab-' + button.dataset.tab));
  }));
  $('siteForm').addEventListener('submit', e => { e.preventDefault(); task(e.submitter, async () => {
    config.site = (await save('site', {title:$('siteTitle').value, description:$('siteDescription').value, announcement:readAnnouncement()})).value;
    status('Site ayarları, ana sayfa meta verileri ve duyuru sunucuya kaydedildi.');
  }); });
  $('announcementLocale').addEventListener('change', () => { config.site.announcement = readAnnouncement(); announcementLocale = $('announcementLocale').value; renderAnnouncement(); });
  $('clearAnnouncement').addEventListener('click', e => task(e.currentTarget, async () => {
    config.site.announcement = readAnnouncement(); delete config.site.announcement[announcementLocale]; config.site = (await save('site', config.site)).value; renderAnnouncement(); status('Seçili dildeki duyuru kaldırıldı.');
  }));
  $('seoPage').addEventListener('change', () => { readSeo(); seoPage = $('seoPage').value; renderSeo(); });
  $('seoForm').addEventListener('submit', e => { e.preventDefault(); task(e.submitter, async () => { readSeo(); config.seo = (await save('seo', config.seo)).value; status('SEO ayarları sunucuya kaydedildi.'); }); });
  $('adsForm').addEventListener('submit', e => { e.preventDefault(); task(e.submitter, async () => { readAd(); config.ads = (await save('ads', config.ads)).value; status('Reklamlar sunucuya kaydedildi.'); }); });
  $('ipBanForm').addEventListener('submit', e => { e.preventDefault(); task(e.submitter, async () => { const result = await FZStore.request('/api/admin/ip-bans', 'POST', {ip:$('ipBanAddress').value, reason:$('ipBanReason').value}); $('ipBanAddress').value = ''; $('ipBanReason').value = ''; $('ipBanStatus').textContent = `${result.ban.display} yasaklandı.`; await refreshIpBans(); status('IP yasağı sunucuya kaydedildi.'); }); });
  $('userSearch').addEventListener('input', renderUsers);
  $('feedbackRefresh').addEventListener('click', e => task(e.currentTarget, async () => { await refreshFeedback(); status('Geri bildirimler yenilendi.'); }));
  $('usersRefresh').addEventListener('click', e => task(e.currentTarget, async () => { users = (await FZAuth.requireAdmin()).users; renderUsers(); status('Kullanıcılar yenilendi.'); }));
  FZAuth.ready.then(async () => { await window.FZLocale?.ready; if (FZAuth.hasSession()) await openPanel(); }).catch(error => { hide(); $('gateError').textContent = error.message; });
})();
