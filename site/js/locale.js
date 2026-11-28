/* Local runtime I18N. Translation packs are same-origin JSON; no third-party service or browser storage. */
(function () {
  'use strict';
  if (window.FZLocale) return;

  const supported = Object.freeze({ tr: 'Türkçe', en: 'English', de: 'Deutsch', fr: 'Français', es: 'Español' });
  const COOKIE = 'fz_locale';
  const normalise = value => String(value || '').toLowerCase().split('-')[0].replace(/[^a-z]/g, '');
  const cookie = name => (document.cookie || '').split('; ').reduce((value, entry) => {
    const index = entry.indexOf('=');
    return entry.slice(0, index) === name ? decodeURIComponent(entry.slice(index + 1)) : value;
  }, '');
  const query = normalise(new URLSearchParams(location.search).get('lang'));
  const saved = normalise(cookie(COOKIE));
  const browser = normalise(navigator.language || navigator.userLanguage);
  const requested = query === 'auto' ? 'auto' : (Object.hasOwn(supported, query) ? query : '');
  const preference = requested || (saved === 'auto' ? 'auto' : (Object.hasOwn(supported, saved) ? saved : ''));
  let active = preference === 'auto' ? browser : (preference || browser);
  if (!Object.hasOwn(supported, active)) active = 'tr';
  let messages = {};
  let observer;
  let applying = false;

  function template(value, params) {
    return String(value).replace(/\{(\w+)\}/g, (_, key) => params?.[key] == null ? '' : String(params[key]));
  }
  function translated(key, fallback, params) {
    return template(messages[key] || fallback || key, params);
  }
  function phrase(value) {
    if (active === 'tr' || !value) return value;
    const exact = messages._phrases || {};
    if (Object.hasOwn(exact, value)) return exact[value];
    for (const [pattern, replacement] of Object.entries(messages._patterns || {})) {
      try { if (new RegExp(pattern, 'u').test(value)) return value.replace(new RegExp(pattern, 'u'), replacement); } catch (_) { /* malformed local pattern: keep original */ }
    }
    return value;
  }
  function translateTextNode(node) {
    if (applying || !node || node.nodeType !== 3) return;
    const original = node.nodeValue;
    const leading = original.match(/^\s*/)?.[0] || '';
    const trailing = original.match(/\s*$/)?.[0] || '';
    const body = original.slice(leading.length, original.length - trailing.length);
    const next = phrase(body);
    if (next !== body) { applying = true; node.nodeValue = leading + next + trailing; applying = false; }
  }
  function translateElement(element) {
    if (!element || element.nodeType !== 1 || /^(SCRIPT|STYLE|NOSCRIPT|CODE|PRE)$/i.test(element.tagName)) return;
    for (const name of ['placeholder', 'title', 'aria-label', 'aria-description', 'alt']) {
      if (element.hasAttribute?.(name)) {
        const original = element.getAttribute(name);
        const next = phrase(original);
        if (next !== original) element.setAttribute(name, next);
      }
    }
    for (const child of Array.from(element.childNodes || [])) {
      if (child.nodeType === 3) translateTextNode(child);
      else if (child.nodeType === 1) translateElement(child);
    }
  }
  function translateDocument() {
    document.documentElement.lang = active;
    document.documentElement.dir = 'ltr';
    document.title = phrase(document.title);
    translateElement(document.body);
    document.querySelectorAll?.('[data-i18n]').forEach(node => {
      const key = node.getAttribute('data-i18n');
      const fallback = node.getAttribute('data-i18n-fallback') || node.textContent;
      node.textContent = translated(key, fallback);
    });
  }
  function observe() {
    if (!window.MutationObserver || observer) return;
    observer = new MutationObserver(records => {
      if (applying) return;
      for (const record of records) {
        if (record.type === 'characterData') translateTextNode(record.target);
        for (const node of record.addedNodes || []) {
          if (node.nodeType === 3) translateTextNode(node);
          else if (node.nodeType === 1) translateElement(node);
        }
      }
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  }
  function persist(value) {
    document.cookie = COOKIE + '=' + encodeURIComponent(value) + '; Path=/; Max-Age=31536000; SameSite=Lax';
  }
  function setLanguage(language) {
    const next = language === 'auto' ? 'auto' : normalise(language);
    if (next !== 'auto' && !Object.hasOwn(supported, next)) return false;
    persist(next);
    const url = new URL(location.href);
    url.searchParams.delete('lang');
    location.assign(url.href);
    return true;
  }
  function addSelector() {
    document.querySelectorAll?.('.main-nav, .game-nav').forEach(nav => {
      if (nav.querySelector?.('[data-fz-locale]')) return;
      const wrap = document.createElement('label');
      wrap.className = 'fz-locale'; wrap.dataset.fzLocale = '';
      wrap.setAttribute('aria-label', translated('locale.label', 'Language'));
      const select = document.createElement('select');
      select.setAttribute('aria-label', translated('locale.label', 'Language'));
      for (const [language, label] of Object.entries(supported)) {
        const option = document.createElement('option');
        option.value = language; option.textContent = label; option.selected = preference === language || (!preference && active === language);
        select.appendChild(option);
      }
      const automatic = document.createElement('option');
      automatic.value = 'auto'; automatic.textContent = translated('locale.auto', 'Browser language'); automatic.selected = preference === 'auto';
      select.appendChild(automatic);
      select.addEventListener('change', () => setLanguage(select.value));
      wrap.appendChild(select);
      const auth = nav.querySelector?.('[data-fz-auth]');
      const right = nav.querySelector?.('.game-nav-right') || (auth?.parentElement === nav ? auth : null);
      if (right) nav.insertBefore(wrap, right); else nav.appendChild(wrap);
    });
  }
  async function loadPack(language) {
    if (language === 'tr') return {};
    try {
      const response = await fetch(new URL('i18n/' + language + '.json', document.baseURI).href, { cache: 'force-cache', credentials: 'same-origin' });
      return response.ok ? await response.json() : {};
    } catch (_) { return {}; }
  }
  const domReady = document.readyState === 'loading'
    ? new Promise(resolve => document.addEventListener('DOMContentLoaded', resolve, { once: true }))
    : Promise.resolve();
  window.FZLocale = {
    language: active,
    supported,
    t: translated,
    text: phrase,
    setLanguage,
    ready: domReady.then(async () => {
      messages = await loadPack(active);
      translateDocument();
      addSelector();
      observe();
      document.dispatchEvent?.(new Event('fz:locale-ready'));
      return active;
    })
  };
})();
