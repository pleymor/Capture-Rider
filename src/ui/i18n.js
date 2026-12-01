// Interface language. Strings live in src/i18n/locales/<code>.json (one
// module per language, French is the source, English the fallback), read by
// the backend too (src-tauri/src/i18n.rs builds the tray menu from them).
//
// In the app, the backend injects the current language and its strings into
// every window before the page loads (window.__CAPTURE_RIDER_I18N__), and
// sends "language-changed" with the new ones when the setting changes. In a
// plain browser (screenshot tools), the page loads the JSON itself: the
// language comes from ?lang=, the cached copy, then navigator.languages.
//
// Markup: data-i18n (text), data-i18n-title, data-i18n-aria (aria-label),
// data-i18n-placeholder, and data-i18n-args="name=message.key;…" to fill
// {name} placeholders with other messages (key names). An element with
// [data-i18n-slot] children keeps them: "{enter}" in the template places the
// child with data-i18n-slot="enter".
// Loaded as a classic <script> in <head> and with require() by node tests.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.I18n = api;
    api.boot();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  const CACHE_KEY = 'capture-rider.language';
  const INJECTED = '__CAPTURE_RIDER_I18N__';

  // ── Pure helpers (shared rules with src-tauri/src/i18n.rs) ──────────────
  function normalizeSetting(value, codes) {
    return typeof value === 'string' && codes.includes(value) ? value : 'auto';
  }

  // The language to show: the chosen one, else the first preferred Windows
  // language we have (by its primary subtag), else English.
  function resolve(setting, system, codes) {
    const s = normalizeSetting(setting, codes);
    if (s !== 'auto') return s;
    for (const tag of system || []) {
      const primary = String(tag).toLowerCase().split(/[-_]/)[0];
      if (codes.includes(primary)) return primary;
    }
    return 'en';
  }

  function fill(template, vars) {
    return String(template).replace(/\{(\w+)\}/g, (m, k) => (vars && k in vars ? String(vars[k]) : m));
  }

  function pluralCategory(lang, n) {
    try { return new Intl.PluralRules(lang).select(n); } catch (_) { return n === 1 ? 'one' : 'other'; }
  }

  function translator(lang, messages, fallback) {
    const m = messages || {};
    const f = fallback || {};
    const raw = (key) => (key in m ? m[key] : key in f ? f[key] : undefined);
    function t(key, vars) {
      const v = raw(key);
      if (v === undefined) return key;
      return fill(typeof v === 'object' ? v.other : v, vars);
    }
    function plural(key, n, vars) {
      const v = raw(key);
      if (v === undefined) return key;
      if (typeof v !== 'object') return fill(v, { n, ...vars });
      const form = v[pluralCategory(lang, n)];
      return fill(form !== undefined ? form : v.other, { n, ...vars });
    }
    return { lang, t, plural };
  }

  // strftime subset used for the timestamp (same as chrono in the backend).
  function formatTimestamp(d, pattern) {
    const pad = (n) => String(n).padStart(2, '0');
    const h12 = d.getHours() % 12 === 0 ? 12 : d.getHours() % 12;
    const parts = {
      d: pad(d.getDate()), m: pad(d.getMonth() + 1), Y: String(d.getFullYear()),
      H: pad(d.getHours()), I: pad(h12), M: pad(d.getMinutes()), S: pad(d.getSeconds()),
      p: d.getHours() < 12 ? 'AM' : 'PM',
    };
    return String(pattern || '%d/%m/%Y %H:%M:%S').replace(/%([dmYHIMSp])/g, (_, c) => parts[c]);
  }

  function applyRoot(el, state) {
    el.lang = state.lang;
    el.dir = state.dir;
  }

  // ── Runtime state (browser) ─────────────────────────────────────────────
  let state = null; // { setting, lang, dir, languages, messages, fallback }
  let tr = translator('fr', {}, {});
  const listeners = [];

  function syncJson(url) {
    try {
      const x = new XMLHttpRequest();
      x.open('GET', url, false);
      x.send();
      return x.status === 200 || x.status === 0 ? JSON.parse(x.responseText) : null;
    } catch (_) {
      return null;
    }
  }

  function storage() {
    try { return window.localStorage; } catch (_) { return null; }
  }

  // Browser fallback: build the state from the JSON files.
  function loadState(setting) {
    const base = (document.currentScript && document.currentScript.src) || location.href;
    const url = (p) => new URL('../i18n/' + p, new URL(base, location.href)).href;
    const reg = syncJson(url('languages.json')) || { languages: [{ code: 'fr', name: 'Français', dir: 'ltr', timestamp: '%d/%m/%Y %H:%M:%S' }] };
    const codes = reg.languages.map((l) => l.code);
    let cached = null;
    try { const s = storage(); cached = s && s.getItem(CACHE_KEY); } catch (_) { /* ignore */ }
    const query = new URLSearchParams(location.search).get('lang');
    const chosen = setting || query || cached || 'auto';
    const lang = resolve(chosen, typeof navigator !== 'undefined' ? navigator.languages : [], codes);
    return makeState(reg.languages, normalizeSetting(chosen, codes), lang,
      syncJson(url(`locales/${lang}.json`)) || {}, lang === 'en' ? {} : syncJson(url('locales/en.json')) || {});
  }

  function makeState(languages, setting, lang, messages, fallback) {
    const info = languages.find((l) => l.code === lang) || { dir: 'ltr' };
    return { setting, lang, dir: info.dir, languages, messages, fallback };
  }

  function use(next) {
    state = next;
    tr = translator(state.lang, state.messages, state.fallback);
    if (typeof document !== 'undefined') applyRoot(document.documentElement, state);
    try { const s = storage(); if (s) s.setItem(CACHE_KEY, state.lang); } catch (_) { /* ignore */ }
  }

  function boot() {
    const injected = typeof window !== 'undefined' && window[INJECTED];
    use(injected && injected.messages ? injected : loadState());
    const tauri = typeof window !== 'undefined' && window.__TAURI__;
    if (!tauri) return;
    tauri.event.listen('language-changed', (e) => set(e.payload));
    if (!injected) {
      // Outside the injected path (e.g. a stub), ask for the language.
      Promise.resolve(tauri.core.invoke('get_language')).then((lang) => {
        if (typeof lang === 'string' && lang !== state.lang) set(loadState(lang));
      }).catch(() => {});
    }
  }

  // Switch language at runtime: re-translate the page and tell the page.
  function set(next) {
    if (!next || !next.messages) return;
    use(next);
    if (typeof document !== 'undefined') apply(document);
    for (const cb of listeners) {
      try { cb(state); } catch (e) { console.error(e); }
    }
  }

  function args(el) {
    const spec = el.getAttribute('data-i18n-args');
    if (!spec) return undefined;
    const vars = {};
    for (const part of spec.split(';')) {
      const [name, key] = part.split('=');
      if (name && key) vars[name.trim()] = tr.t(key.trim());
    }
    return vars;
  }

  function translateText(el, key) {
    const slots = Array.from(el.children).filter((c) => c.hasAttribute('data-i18n-slot'));
    const vars = args(el);
    if (!slots.length) {
      el.textContent = tr.t(key, vars);
      return;
    }
    const raw = tr.t(key);
    const nodes = [];
    raw.split(/(\{\w+\})/).forEach((part) => {
      const m = part.match(/^\{(\w+)\}$/);
      const slot = m && slots.find((s) => s.getAttribute('data-i18n-slot') === m[1]);
      if (slot) nodes.push(slot);
      else if (part) nodes.push(document.createTextNode(m && vars && m[1] in vars ? vars[m[1]] : part));
    });
    el.replaceChildren(...nodes);
  }

  function apply(rootNode) {
    const r = rootNode || document;
    const each = (attr, fn) => {
      if (r.nodeType === 1 && r.hasAttribute(attr)) fn(r, r.getAttribute(attr));
      r.querySelectorAll('[' + attr + ']').forEach((el) => fn(el, el.getAttribute(attr)));
    };
    each('data-i18n', translateText);
    each('data-i18n-title', (el, k) => { el.title = tr.t(k, args(el)); });
    each('data-i18n-aria', (el, k) => { el.setAttribute('aria-label', tr.t(k, args(el))); });
    each('data-i18n-placeholder', (el, k) => { el.placeholder = tr.t(k, args(el)); });
  }

  return {
    CACHE_KEY, normalizeSetting, resolve, fill, pluralCategory, translator, formatTimestamp, applyRoot,
    boot, set, apply,
    t: (key, vars) => tr.t(key, vars),
    plural: (key, n, vars) => tr.plural(key, n, vars),
    onChange: (cb) => { listeners.push(cb); },
    lang: () => (state ? state.lang : 'fr'),
    dir: () => (state ? state.dir : 'ltr'),
    setting: () => (state ? state.setting : 'auto'),
    languages: () => (state ? state.languages : []),
    timestampPattern: () => {
      const l = state && state.languages.find((x) => x.code === state.lang);
      return l ? l.timestamp : '%d/%m/%Y %H:%M:%S';
    },
  };
});
