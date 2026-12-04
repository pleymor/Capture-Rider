// Theme boot: sets <html data-theme="light|dark"> before first paint.
// The setting (Auto, Clair, Sombre) lives in the settings store; each window
// reads a copy cached in localStorage (shared by every window of the app) so
// the theme is known synchronously. The settings window refreshes that copy.
// Loaded as a classic <script> in <head> and with require() by node tests.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.Theme = api;
    api.boot();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  const STORAGE_KEY = 'capture-rider.theme';
  // Key written before the rename: moved to STORAGE_KEY once, on first read.
  const LEGACY_STORAGE_KEY = 'smart-prtscr.theme';
  const SETTINGS = ['auto', 'light', 'dark'];
  const QUERY = '(prefers-color-scheme: dark)';

  function normalizeSetting(value) {
    return SETTINGS.includes(value) ? value : 'auto';
  }

  function resolveTheme(setting, systemDark) {
    const s = normalizeSetting(setting);
    if (s === 'auto') return systemDark ? 'dark' : 'light';
    return s;
  }

  let state = null;

  // Moves a theme stored under the pre-rename key to STORAGE_KEY, so the
  // user's choice survives the rename. A value already under STORAGE_KEY wins.
  function migrateLegacy(storage) {
    if (!storage) return;
    try {
      const legacy = storage.getItem(LEGACY_STORAGE_KEY);
      if (legacy === null || legacy === undefined) return;
      const current = storage.getItem(STORAGE_KEY);
      if (current === null || current === undefined) storage.setItem(STORAGE_KEY, legacy);
      storage.removeItem(LEGACY_STORAGE_KEY);
    } catch (_) { /* the store stays the source of truth */ }
  }

  function readCached(storage) {
    migrateLegacy(storage);
    try {
      return normalizeSetting(storage && storage.getItem(STORAGE_KEY));
    } catch (_) {
      return 'auto';
    }
  }

  // env is injectable for tests; defaults to the browser globals.
  function boot(env) {
    const e = env || {};
    const root = e.root || document.documentElement;
    let storage = e.storage;
    if (!storage) {
      try { storage = window.localStorage; } catch (_) { storage = null; }
    }
    const mm = e.matchMedia || (typeof matchMedia === 'function' ? matchMedia : null);
    const media = mm ? mm(QUERY) : null;
    state = { root, storage, media, setting: readCached(storage) };
    const apply = () => {
      root.dataset.theme = resolveTheme(state.setting, !!(media && media.matches));
    };
    state.apply = apply;
    apply();
    if (media && media.addEventListener) media.addEventListener('change', apply);
    return state;
  }

  // Change the setting at runtime (settings window, or a theme-changed event).
  function set(setting) {
    if (!state) boot();
    state.setting = normalizeSetting(setting);
    try {
      if (state.storage) state.storage.setItem(STORAGE_KEY, state.setting);
    } catch (_) { /* the store stays the source of truth */ }
    state.apply();
    return state.setting;
  }

  function current() {
    return state ? state.setting : 'auto';
  }

  return { STORAGE_KEY, LEGACY_STORAGE_KEY, migrateLegacy, normalizeSetting, resolveTheme, boot, set, current };
});
