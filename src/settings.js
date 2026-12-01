// Settings window (index.html): title bar, rail and four pages.
// Every change applies at once; the control state is the feedback.
(function () {
  const { invoke } = window.__TAURI__.core;
  const { listen } = window.__TAURI__.event;
  const { getCurrentWindow } = window.__TAURI__.window;
  const $ = (id) => document.getElementById(id);

  Icons.hydrate(document);
  I18n.apply(document);
  const t = (key, vars) => I18n.t(key, vars);

  // ── Title bar ───────────────────────────────────────────────────────────
  $('btnMinimize').addEventListener('click', () => getCurrentWindow().minimize());
  // Closing hides to the tray, as before.
  $('btnClose').addEventListener('click', () => invoke('hide_window', { label: 'main' }));

  // ── Rail: one tab stop, arrow keys, aria-current ─────────────────────────
  const tools = Array.from(document.querySelectorAll('.rail .tool'));
  function showPage(name, focus) {
    for (const t of tools) {
      const on = t.dataset.page === name;
      if (on) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current');
      if (on && focus) t.focus();
    }
    Controls.roving(tools, (t) => t.dataset.page === name);
    for (const p of document.querySelectorAll('.page')) p.hidden = p.id !== 'page-' + name;
    if (name === 'timestamp') drawPreview();
  }
  for (const t of tools) t.addEventListener('click', () => showPage(t.dataset.page, false));
  document.querySelector('.rail').addEventListener('keydown', (e) => {
    const i = tools.indexOf(document.activeElement);
    if (i < 0) return;
    const n = Controls.nextIndex(i, e.key, tools.length);
    if (n === null) return;
    e.preventDefault();
    showPage(tools[n].dataset.page, true);
  });
  showPage('general', false);

  $('btnCapture').addEventListener('click', () => {
    invoke('capture_from_settings').catch((e) => {
      showPage('general', false);
      showGeneralError(t('general.error.captureFailed', { error: e }));
    });
  });

  // ── Général ─────────────────────────────────────────────────────────────
  // Inline error under a page's controls; an empty message hides it.
  const errorSlot = (id) => (msg) => {
    $(id).textContent = msg || '';
    $(id).hidden = !msg;
  };
  const showGeneralError = errorSlot('generalError');
  const showSavingError = errorSlot('savingError');
  const showTimestampError = errorSlot('timestampError');
  const notSaved = (e) => t('settings.error.notSaved', { error: e });

  const autoStart = Controls.switchControl($('autoStart'), async (requested) => {
    showGeneralError('');
    try {
      // The backend returns what Windows will actually do (it may refuse, e.g.
      // when the app was disabled in Task Manager > Startup).
      const effective = await invoke('set_auto_start', { enabled: requested });
      autoStart.set(effective);
      if (effective !== requested) showGeneralError(t('general.error.windowsRefused'));
    } catch (error) {
      autoStart.set(!requested);
      showGeneralError(String(error));
    }
  });

  const prtscr = Controls.switchControl($('disableWindowsPrtScr'), async (disabled) => {
    showGeneralError('');
    try {
      await invoke('set_windows_prtscr_disabled', { disabled });
    } catch (error) {
      prtscr.set(!disabled);
      showGeneralError(t('general.error.prtscr', { key: t('key.prtscr'), error }));
    }
  });

  const theme = Controls.radioGroup($('theme'), (value) => {
    const previous = Theme.current();
    Theme.set(value);
    showGeneralError('');
    invoke('set_theme', { theme: value }).catch((e) => {
      Theme.set(previous);
      theme.set(previous);
      showGeneralError(notSaved(e));
    });
  });
  listen('theme-changed', (e) => {
    Theme.set(e.payload);
    theme.set(Theme.current());
  });

  // Interface language: Auto (Windows display language) or a language under
  // its own name. Applied at once to every window and to the tray menu.
  const languageSelect = $('language');
  function fillLanguages() {
    const current = I18n.setting();
    const auto = I18n.languages().find((l) => l.code === I18n.lang());
    const options = [{ value: 'auto', text: t('general.language.auto', { language: auto ? auto.name : '' }), lang: I18n.lang() }]
      .concat(I18n.languages().map((l) => ({ value: l.code, text: l.name, lang: l.code, dir: l.dir })));
    languageSelect.replaceChildren(...options.map((o) => {
      const el = document.createElement('option');
      el.value = o.value;
      el.textContent = o.text;
      el.lang = o.lang;
      if (o.dir) el.dir = o.dir;
      return el;
    }));
    languageSelect.value = current;
  }
  languageSelect.addEventListener('change', () => {
    const previous = I18n.setting();
    showGeneralError('');
    // The backend answers with the new strings and sends them to every window.
    invoke('set_language', { language: languageSelect.value })
      .then((next) => I18n.set(next))
      .catch((e) => {
        languageSelect.value = previous;
        showGeneralError(notSaved(e));
      });
  });

  // ── Enregistrement ──────────────────────────────────────────────────────
  const showPath = (path) => {
    // The path replaces "Chargement…": a language change must not bring it back.
    $('currentPath').removeAttribute('data-i18n');
    $('currentPath').textContent = path;
    $('currentPath').title = path;
  };
  $('btnChangeFolder').addEventListener('click', async () => {
    showSavingError('');
    try {
      const path = await invoke('set_save_path');
      if (path) showPath(path);
    } catch (e) { showSavingError(notSaved(e)); }
  });
  $('btnResetFolder').addEventListener('click', async () => {
    showSavingError('');
    try { showPath(await invoke('reset_save_path')); } catch (e) { showSavingError(notSaved(e)); }
  });

  const format = Controls.radioGroup($('imageFormat'), (value) => {
    showSavingError('');
    invoke('set_image_format', { format: value }).catch((e) => {
      format.set(value === 'png' ? 'jpg' : 'png');
      updateFilenameExample();
      showSavingError(notSaved(e));
    });
    updateFilenameExample();
  });
  function updateFilenameExample() {
    const ext = format.value === 'png' ? 'png' : 'jpg';
    $('filenameExample').textContent = t('saving.filenames.desc', { example: `\u20682026-12-01T10-24-03_capture.${ext}\u2069` });
  }

  const clipboard = Controls.switchControl($('clipboardCopyToggle'), (enabled) => {
    showSavingError('');
    invoke('set_clipboard_copy_enabled', { enabled }).catch((e) => {
      clipboard.set(!enabled);
      showSavingError(notSaved(e));
    });
  });

  const confirm = Controls.switchControl($('confirmCapture'), (enabled) => {
    showSavingError('');
    invoke('set_confirm_capture', { enabled }).catch((e) => {
      confirm.set(!enabled);
      showSavingError(notSaved(e));
    });
  });

  // ── Horodatage ──────────────────────────────────────────────────────────
  const saveTimestamp = (options) => {
    showTimestampError('');
    invoke('set_timestamp_options', { options }).catch((e) => showTimestampError(notSaved(e)));
  };
  const form = TimestampForm.mount($('timestampForm'), {
    id: 'ts',
    onChange: (options) => { drawPreview(); saveTimestamp(options); },
  });
  const tsEnabled = Controls.switchControl($('timestampEnabled'), (on) => {
    form.setEnabled(on);
    drawPreview();
    saveTimestamp(form.get());
  });
  $('btnResetTimestamp').addEventListener('click', async () => {
    try {
      const options = await invoke('reset_timestamp_options');
      form.set(options);
      tsEnabled.set(options.enabled);
      drawPreview();
    } catch (e) { showTimestampError(notSaved(e)); }
  });

  // A small stand-in for a capture, with the timestamp drawn as it is saved.
  function drawPreview() {
    const canvas = $('previewCanvas');
    const options = form.get();
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth || 222;
    const imgH = 150;
    const banner = options.enabled && options.type !== 'overlay' ? TimestampPreview.bannerHeight(options.fontSize) : 0;
    const h = imgH + banner;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.height = h + 'px';
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const y0 = options.position === 'top' ? banner : 0;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, y0, w, imgH);
    const bars = [[-10, 20, 0.85], [34, 0, 1], [94, 50, 0.85], [152, 110, 1]];
    for (const [x, top, a] of bars) {
      ctx.fillStyle = a === 1 ? '#2e7d5b' : '#4f9e7b';
      ctx.fillRect(x, y0 + top, 46, imgH - top);
    }
    TimestampPreview.draw(ctx, { x: 0, y: y0, width: w, height: imgH }, options, 1, new Date());
  }

  // ── À propos ────────────────────────────────────────────────────────────
  for (const b of document.querySelectorAll('[data-link]')) {
    b.addEventListener('click', () => invoke('open_link', { target: b.dataset.link }));
  }
  const labelLicences = () => { $('btnLicences').textContent = t($('licences').hidden ? 'action.show' : 'action.hide'); };
  $('btnLicences').addEventListener('click', async () => {
    const panel = $('licences');
    const open = panel.hidden;
    panel.hidden = !open;
    $('btnLicences').setAttribute('aria-expanded', String(open));
    labelLicences();
    if (open && !$('licenceText').textContent) {
      try {
        $('licenceText').textContent = await (await fetch('fonts/OFL.txt')).text();
      } catch (_) { /* the summary above stays */ }
    }
    if (open) panel.scrollIntoView({ block: 'start' });
  });

  let appInfo = null;
  function labelVersion() {
    if (appInfo) $('versionLine').textContent = t('about.version', { version: appInfo.version }) + (appInfo.store ? ' · Microsoft Store' : '');
  }

  // Texts built here (not from data-i18n): key names, examples, version.
  function relabel() {
    document.title = 'Capture Rider · ' + t('settings.title');
    $('keysFullscreen').setAttribute('aria-label', `Windows + ${t('key.shift')} + ${t('key.prtscr')}`);
    $('keysQuick').setAttribute('aria-label', t('key.prtscr'));
    fillLanguages();
    updateFilenameExample();
    labelLicences();
    labelVersion();
    drawPreview();
  }
  I18n.onChange(relabel);

  // ── Load ────────────────────────────────────────────────────────────────
  async function load() {
    try {
      const s = await invoke('get_all_settings');
      showPath(s.savePath);
      autoStart.set(s.autoStart);
      prtscr.set(s.windowsPrtScrDisabled);
      format.set(s.imageFormat === 'png' ? 'png' : 'jpg');
      updateFilenameExample();
      clipboard.set(s.clipboardCopyEnabled);
      confirm.set(s.confirmCapture !== false);
      form.set(s.timestampOptions);
      tsEnabled.set(s.timestampOptions.enabled);
      Theme.set(s.theme);
      theme.set(Theme.current());
      drawPreview();
    } catch (error) {
      console.error('Error loading settings:', error);
    }
    try {
      const info = await invoke('get_app_info');
      appInfo = info;
      labelVersion();
    } catch (_) { /* keep the placeholder */ }
  }
  theme.set(Theme.current());
  relabel();
  load();
})();
