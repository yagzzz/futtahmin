(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const allowed = new Set(['image/jpeg', 'image/png', 'image/webp']);
  function describeFile(file) {
    if (!file) return 'Dosya seçilmedi';
    return `${file.name} · ${Math.ceil(file.size / 1024)} KB`;
  }
  function validateAttachment(file) {
    if (!file) return null;
    if (!allowed.has(file.type) || file.size > 900 * 1024) return 'Ek yalnızca JPG, PNG veya WebP ve en fazla 900 KB olabilir.';
    return null;
  }
  async function attachment(file) {
    const error = validateAttachment(file);
    if (error) throw Error(error);
    if (!file) return null;
    const data = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1] || ''); reader.onerror = () => reject(Error('Ek okunamadı.')); reader.readAsDataURL(file); });
    return { mime: file.type, data };
  }
  async function init() {
    await FZStore.ready;
    const params = new URLSearchParams(location.search); const input = $('feedbackAttachment'); const details = $('feedbackFileDetails');
    $('feedbackPage').value = params.get('from') || location.pathname.split('/').pop() || 'unknown';
    input.addEventListener('change', () => { const file = input.files[0]; const error = validateAttachment(file); details.textContent = error || describeFile(file); details.classList.toggle('error', Boolean(error)); });
    $('feedbackForm').addEventListener('submit', async event => {
      event.preventDefault(); const status = $('feedbackStatus'); const button = event.submitter; const file = input.files[0]; const invalid = validateAttachment(file);
      if (invalid) { status.textContent = invalid; status.className = 'error'; return; }
      button.disabled = true; status.className = ''; status.textContent = 'Gönderiliyor…';
      try {
        const result = await FZStore.request('/api/feedback', 'POST', { category: $('feedbackCategory').value, page: $('feedbackPage').value, description: $('feedbackDescription').value, attachment: await attachment(file), context: { url: location.href, viewport: `${innerWidth}x${innerHeight}`, version: '2' } });
        status.className = 'success'; status.textContent = `Teşekkürler. Kayıt numarası: ${result.id}`; event.target.reset(); details.textContent = 'Dosya seçilmedi'; details.classList.remove('error');
      } catch (error) { status.className = 'error'; status.textContent = error.message || 'Geri bildirim gönderilemedi. Lütfen tekrar dene.'; }
      finally { button.disabled = false; }
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true }); else init();
})();
