/* UI convenience only. Every admin API request checks the current DB role. */
(function (global) {
  'use strict';
  const hasSession = () => global.FZAccount.current()?.role === 'admin';
  async function verify(username, password) {
    const result = await global.FZAccount.login(username, password);
    if (!result.ok) return result;
    return hasSession() ? {ok:true} : {ok:false, error:'Bu hesabın yönetici yetkisi yok.'};
  }
  async function requireAdmin() { await global.FZAccount.ready; return global.FZStore.request('/api/admin/users'); }
  global.FZAuth = {ready:global.FZAccount.ready, hasSession, verify, requireAdmin, endSession: () => global.FZAccount.logout()};
})(window);
