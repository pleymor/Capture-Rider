// Capture overlay (selection.html): one window over every monitor showing the
// captured desktop. Only the outside of the zone is dimmed; the size badge,
// the action bar and the options sheet are placed on the zone's monitor.
// Save and copy happen here (the separate save dialog is gone).
(function () {
  const { invoke, convertFileSrc } = window.__TAURI__.core;
  const { listen } = window.__TAURI__.event;
  const $ = (id) => document.getElementById(id);
  const log = (msg) => invoke('log_message', { message: msg }).catch(() => {});

  Icons.hydrate(document);
  I18n.apply(document);
  const t = (key, vars) => I18n.t(key, vars);

  const canvas = $('canvas');
  const ctx = canvas.getContext('2d');
  const screenshotImg = $('screenshot');
  const hintbar = $('hintbar');
  const sizebadge = $('sizebadge');
  const actionbar = $('actionbar');
  const sheet = $('sheet');
  const errorBox = $('overlayError');

  const HANDLE_SIZE = 12;
  const HANDLE_HIT_AREA = 20;
  const MIN_SELECTION_SIZE = 10;
  const SCRIM = 'rgba(15, 12, 18, 0.55)';
  const COBALT = '#2f55d4';
  const SHEET_WIDTH = 400;

  // Capture description from the backend: image size and monitor regions.
  let captureInfo = null;
  let monitorsCss = [];
  let lastPointer = null;
  let viewW = window.innerWidth;
  let viewH = window.innerHeight;

  const State = { IDLE: 'idle', DRAWING: 'drawing', MODIFIABLE: 'modifiable', RESIZING: 'resizing', MOVING: 'moving' };
  const app = {
    current: State.IDLE,
    selection: null,
    activeHandle: null,
    dragStart: null,
    drawStart: null,
    busy: false,
  };

  // ── Per-capture options (sheet + bar) ──────────────────────────────────
  let defaultFilename = '';
  const format = Controls.radioGroup($('imageFormat'));
  const form = TimestampForm.mount($('timestampForm'), { compact: true, id: 'ov', onChange: () => optionsChanged() });
  const tsSwitch = Controls.switchControl($('timestampEnabled'), (on) => { form.setEnabled(on); optionsChanged(); });
  const tsButton = Controls.pressButton($('btnTimestamp'), (on) => {
    form.setEnabled(on);
    tsSwitch.set(on);
    optionsChanged();
  });
  function timestampOptions() { return form.get(); }
  function optionsChanged() {
    const on = form.get().enabled;
    tsButton.set(on);
    labelTimestampButton();
    draw();
  }
  function labelTimestampButton() {
    $('btnTimestamp').title = t(form.get().enabled ? 'overlay.timestamp.on' : 'overlay.timestamp.off');
  }
  // Texts built here: the copy shortcut and the button tooltip.
  function relabel() {
    document.title = 'Capture Rider · ' + t('overlay.title');
    $('copyKeys').textContent = t('key.ctrl') + '+C';
    labelTimestampButton();
    // Widths changed: place the bars again.
    draw();
  }
  I18n.onChange(relabel);

  // ── Geometry ────────────────────────────────────────────────────────────
  function resizeCanvas() {
    viewW = window.innerWidth;
    viewH = window.innerHeight;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);
    canvas.style.width = viewW + 'px';
    canvas.style.height = viewH + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  resizeCanvas();

  function updateMonitorLayout() {
    if (!captureInfo) return;
    monitorsCss = SelectionGeometry.monitorsToCss(captureInfo.monitors, captureInfo.width, captureInfo.height, viewW, viewH);
  }
  const monitorFor = (zone) => SelectionGeometry.monitorForZone(monitorsCss, zone)
    || { x: 0, y: 0, width: viewW, height: viewH, primary: true };
  // CSS pixels per captured (image) pixel.
  const scale = () => (captureInfo && captureInfo.width ? viewW / captureInfo.width : 1);

  // Size of the selection in captured (physical) pixels.
  function imageSize(sel) {
    if (!captureInfo || !viewW || !viewH) return { width: Math.round(sel.width), height: Math.round(sel.height) };
    return {
      width: Math.round(sel.width * captureInfo.width / viewW),
      height: Math.round(sel.height * captureInfo.height / viewH),
    };
  }

  function normalizeSelection(x1, y1, x2, y2) {
    return { x: Math.min(x1, x2), y: Math.min(y1, y2), width: Math.abs(x2 - x1), height: Math.abs(y2 - y1) };
  }
  // The zone plus its timestamp banner, as it will be saved.
  const extentOf = (sel) => TimestampPreview.extent(sel, timestampOptions(), scale());
  const bannerOffsets = () => {
    const o = timestampOptions();
    const ext = extentOf({ x: 0, y: 0, width: 1, height: 1 });
    const h = ext.height - 1;
    return o.position === 'top' ? { top: h, bottom: 0 } : { top: 0, bottom: h };
  };

  function getHandlePositions(r) {
    const { x, y, width, height } = r;
    return {
      nw: { x, y }, n: { x: x + width / 2, y }, ne: { x: x + width, y },
      e: { x: x + width, y: y + height / 2 }, se: { x: x + width, y: y + height },
      s: { x: x + width / 2, y: y + height }, sw: { x, y: y + height }, w: { x, y: y + height / 2 },
    };
  }
  function getHandleAtPoint(mx, my, sel) {
    if (!sel) return null;
    const half = HANDLE_HIT_AREA / 2;
    for (const [name, pos] of Object.entries(getHandlePositions(extentOf(sel)))) {
      if (Math.abs(mx - pos.x) <= half && Math.abs(my - pos.y) <= half) return name;
    }
    return null;
  }
  function isInside(mx, my, sel) {
    if (!sel) return false;
    const r = extentOf(sel);
    return mx >= r.x && mx <= r.x + r.width && my >= r.y && my <= r.y + r.height;
  }
  function getCursorForPosition(mx, my, sel) {
    const handle = getHandleAtPoint(mx, my, sel);
    if (handle) {
      return { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize' }[handle];
    }
    return isInside(mx, my, sel) ? 'move' : 'crosshair';
  }

  // ── Drawing ─────────────────────────────────────────────────────────────
  function drawZone(sel) {
    const r = extentOf(sel);
    // Scrim outside the zone only, so the zone keeps its true colours.
    ctx.fillStyle = SCRIM;
    ctx.beginPath();
    ctx.rect(0, 0, viewW, viewH);
    ctx.rect(r.x, r.y, r.width, r.height);
    ctx.fill('evenodd');
    // Timestamp preview, exactly as saved.
    TimestampPreview.draw(ctx, sel, timestampOptions(), scale(), new Date());
    // Outline: 1 px white + 2 px cobalt, so one of them shows on any content.
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.strokeRect(r.x - 0.5, r.y - 0.5, r.width + 1, r.height + 1);
    ctx.lineWidth = 2;
    ctx.strokeStyle = COBALT;
    ctx.strokeRect(r.x - 2, r.y - 2, r.width + 4, r.height + 4);
    return r;
  }

  function drawHandles(r) {
    const half = HANDLE_SIZE / 2;
    for (const pos of Object.values(getHandlePositions(r))) {
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.4)';
      ctx.shadowBlur = 3;
      ctx.shadowOffsetY = 1;
      ctx.beginPath();
      ctx.roundRect(pos.x - half, pos.y - half, HANDLE_SIZE, HANDLE_SIZE, 4);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.restore();
      ctx.beginPath();
      ctx.roundRect(pos.x - half + 1, pos.y - half + 1, HANDLE_SIZE - 2, HANDLE_SIZE - 2, 3);
      ctx.lineWidth = 2;
      ctx.strokeStyle = COBALT;
      ctx.stroke();
    }
  }

  function currentZone() {
    if (app.current === State.DRAWING && app.drawStart) {
      return normalizeSelection(app.drawStart.x, app.drawStart.y, app.drawStart.currentX, app.drawStart.currentY);
    }
    return app.selection;
  }

  function draw() {
    ctx.clearRect(0, 0, viewW, viewH);
    const sel = currentZone();
    if (!sel) {
      ctx.fillStyle = SCRIM;
      ctx.fillRect(0, 0, viewW, viewH);
      placeFloats(null);
      return;
    }
    const r = drawZone(sel);
    if (app.current !== State.DRAWING) drawHandles(r);
    placeFloats(sel);
  }

  // ── Floating DOM (hint bar, size badge, action bar, sheet) ──────────────
  const put = (el, p) => { el.style.left = Math.round(p.x) + 'px'; el.style.top = Math.round(p.y) + 'px'; };

  function placeFloats(sel) {
    hintbar.hidden = !!sel;
    if (!sel) {
      const primary = SelectionGeometry.primaryMonitor(monitorsCss) || { x: 0, y: 0, width: viewW, height: viewH };
      put(hintbar, SelectionGeometry.placeHintBar(primary, { width: hintbar.offsetWidth, height: hintbar.offsetHeight }));
      actionbar.hidden = true;
      sizebadge.hidden = true;
      errorBox.hidden = true;
      return;
    }
    const r = extentOf(sel);
    const monitor = monitorFor(r);
    const size = imageSize(sel);
    sizebadge.innerHTML = `${size.width} × ${size.height} <small>px</small>`;
    sizebadge.hidden = false;
    put(sizebadge, SelectionGeometry.placeSizeBadge(r, { width: sizebadge.offsetWidth, height: sizebadge.offsetHeight }, monitor));

    const resting = app.current === State.MODIFIABLE;
    let area = monitor;
    if (!sheet.hidden) {
      const s = SelectionGeometry.placeSheet(r, monitor, SHEET_WIDTH);
      Object.assign(sheet.style, { left: s.x + 'px', top: s.y + 'px', width: s.width + 'px', height: s.height + 'px' });
      area = SelectionGeometry.areaBesideSheet(monitor, s);
    }
    actionbar.hidden = !resting;
    if (resting) {
      const p = SelectionGeometry.placeActionBar(r, { width: actionbar.offsetWidth, height: actionbar.offsetHeight }, area);
      put(actionbar, p);
      if (!errorBox.hidden) {
        const above = p.y > r.y + r.height;
        put(errorBox, { x: p.x, y: above ? p.y + actionbar.offsetHeight + 8 : p.y - errorBox.offsetHeight - 8 });
      }
    } else {
      errorBox.hidden = true;
    }
  }

  // ── Resize / move ───────────────────────────────────────────────────────
  function applyResize(mouseX, mouseY) {
    const sel = app.selection;
    const handle = app.activeHandle;
    if (!sel || !handle) return;
    mouseX = Math.max(0, Math.min(viewW, mouseX));
    mouseY = Math.max(0, Math.min(viewH, mouseY));
    // Handles sit on the zone + banner: convert back to the zone's edges.
    const off = bannerOffsets();
    if (handle.includes('s')) mouseY -= off.bottom;
    if (handle.includes('n')) mouseY += off.top;

    let newX = sel.x, newY = sel.y, newWidth = sel.width, newHeight = sel.height;
    switch (handle) {
      case 'nw': newWidth = sel.x + sel.width - mouseX; newHeight = sel.y + sel.height - mouseY; newX = mouseX; newY = mouseY; break;
      case 'n': newHeight = sel.y + sel.height - mouseY; newY = mouseY; break;
      case 'ne': newWidth = mouseX - sel.x; newHeight = sel.y + sel.height - mouseY; newY = mouseY; break;
      case 'e': newWidth = mouseX - sel.x; break;
      case 'se': newWidth = mouseX - sel.x; newHeight = mouseY - sel.y; break;
      case 's': newHeight = mouseY - sel.y; break;
      case 'sw': newWidth = sel.x + sel.width - mouseX; newHeight = mouseY - sel.y; newX = mouseX; break;
      case 'w': newWidth = sel.x + sel.width - mouseX; newX = mouseX; break;
    }
    // Dragging past the opposite edge swaps the handle.
    if (newWidth < 0) {
      newX += newWidth;
      newWidth = Math.abs(newWidth);
      const swapH = { nw: 'ne', ne: 'nw', sw: 'se', se: 'sw', w: 'e', e: 'w' };
      if (swapH[handle]) app.activeHandle = swapH[handle];
    }
    if (newHeight < 0) {
      newY += newHeight;
      newHeight = Math.abs(newHeight);
      const swapV = { nw: 'sw', sw: 'nw', ne: 'se', se: 'ne', n: 's', s: 'n' };
      if (swapV[handle]) app.activeHandle = swapV[handle];
    }
    if (newWidth < MIN_SELECTION_SIZE) {
      if (handle.includes('w')) newX = sel.x + sel.width - MIN_SELECTION_SIZE;
      newWidth = MIN_SELECTION_SIZE;
    }
    if (newHeight < MIN_SELECTION_SIZE) {
      if (handle.includes('n')) newY = sel.y + sel.height - MIN_SELECTION_SIZE;
      newHeight = MIN_SELECTION_SIZE;
    }
    if (newX < 0) { newWidth += newX; newX = 0; }
    if (newY < 0) { newHeight += newY; newY = 0; }
    if (newX + newWidth > viewW) newWidth = viewW - newX;
    if (newY + newHeight > viewH) newHeight = viewH - newY;
    app.selection = { x: newX, y: newY, width: newWidth, height: newHeight };
  }

  function applyMove(mouseX, mouseY) {
    const sel = app.selection;
    if (!sel || !app.dragStart) return;
    let newX = app.dragStart.selX + mouseX - app.dragStart.x;
    let newY = app.dragStart.selY + mouseY - app.dragStart.y;
    newX = Math.max(0, Math.min(viewW - sel.width, newX));
    newY = Math.max(0, Math.min(viewH - sel.height, newY));
    app.selection = { x: newX, y: newY, width: sel.width, height: sel.height };
  }

  // ── Mouse ───────────────────────────────────────────────────────────────
  canvas.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || app.busy) return;
    const mx = e.clientX, my = e.clientY;
    if (app.current === State.IDLE) {
      app.current = State.DRAWING;
      app.drawStart = { x: mx, y: my, currentX: mx, currentY: my };
    } else if (app.current === State.MODIFIABLE) {
      const handle = getHandleAtPoint(mx, my, app.selection);
      if (handle) {
        app.current = State.RESIZING;
        app.activeHandle = handle;
      } else if (isInside(mx, my, app.selection)) {
        app.current = State.MOVING;
        app.dragStart = { x: mx, y: my, selX: app.selection.x, selY: app.selection.y };
      } else {
        app.current = State.DRAWING;
        app.selection = null;
        app.drawStart = { x: mx, y: my, currentX: mx, currentY: my };
      }
    }
    hideError();
    draw();
  });

  canvas.addEventListener('mousemove', (e) => {
    const mx = e.clientX, my = e.clientY;
    lastPointer = { x: mx, y: my };
    if (app.current === State.DRAWING && app.drawStart) {
      app.drawStart.currentX = mx;
      app.drawStart.currentY = my;
      draw();
    } else if (app.current === State.RESIZING) {
      applyResize(mx, my);
      draw();
    } else if (app.current === State.MOVING) {
      applyMove(mx, my);
      draw();
    } else if (app.current === State.MODIFIABLE) {
      canvas.style.cursor = getCursorForPosition(mx, my, app.selection);
    } else {
      canvas.style.cursor = 'crosshair';
    }
  });

  window.addEventListener('mouseup', () => {
    if (app.current === State.DRAWING && app.drawStart) {
      const sel = normalizeSelection(app.drawStart.x, app.drawStart.y, app.drawStart.currentX, app.drawStart.currentY);
      // A simple click selects the whole monitor under the pointer.
      app.selection = sel.width >= MIN_SELECTION_SIZE && sel.height >= MIN_SELECTION_SIZE
        ? sel
        : SelectionGeometry.fullMonitorSelection(monitorsCss, { x: app.drawStart.x, y: app.drawStart.y }, { width: viewW, height: viewH });
      app.drawStart = null;
      app.current = State.MODIFIABLE;
      selectionChanged();
    } else if (app.current === State.RESIZING) {
      app.current = State.MODIFIABLE;
      app.activeHandle = null;
      selectionChanged();
    } else if (app.current === State.MOVING) {
      app.current = State.MODIFIABLE;
      app.dragStart = null;
      selectionChanged();
    }
  });

  function selectionChanged() {
    draw();
    if (!app.selection) return;
    // The backend keeps the zone (monitor of the confirmation toast).
    invoke('selection_ready', { bounds: boundsOf(app.selection) }).catch((err) => log('selection_ready failed: ' + err));
  }

  // CSS pixels + viewport size: the backend converts to image pixels.
  const boundsOf = (sel) => ({ x: sel.x, y: sel.y, width: sel.width, height: sel.height, viewportWidth: viewW, viewportHeight: viewH });

  // ── Options sheet ───────────────────────────────────────────────────────
  function openSheet() {
    sheet.hidden = false;
    $('btnOptions').setAttribute('aria-pressed', 'true');
    $('btnOptions').setAttribute('aria-expanded', 'true');
    draw();
    $('filename').focus();
  }
  function closeSheet() {
    sheet.hidden = true;
    $('btnOptions').setAttribute('aria-pressed', 'false');
    $('btnOptions').setAttribute('aria-expanded', 'false');
    draw();
    $('btnOptions').focus();
  }
  $('btnOptions').addEventListener('click', () => (sheet.hidden ? openSheet() : closeSheet()));
  $('btnCloseSheet').addEventListener('click', closeSheet);
  $('btnChangeFolder').addEventListener('click', async () => {
    try {
      const path = await invoke('set_save_path');
      if (path) showPath(path);
    } catch (e) { log('set_save_path failed: ' + e); }
  });
  function showPath(path) {
    // The path replaces "Chargement…": a language change must not bring it back.
    $('destinationPath').removeAttribute('data-i18n');
    $('destinationPath').textContent = path;
    $('destinationPath').title = path;
  }

  // ── Actions ─────────────────────────────────────────────────────────────
  function showError(message) {
    $('overlayErrorText').textContent = message;
    errorBox.hidden = false;
    draw();
  }
  function hideError() { errorBox.hidden = true; }
  function setBusy(busy) {
    app.busy = busy;
    for (const id of ['btnSave', 'btnCopy']) $(id).disabled = busy;
  }

  async function closeOverlay() {
    await invoke('close_window', { label: 'selection' });
  }

  async function cancel() {
    try {
      await invoke('cancel_screenshot');
      await closeOverlay();
    } catch (error) {
      log('cancel failed: ' + error);
    }
  }

  async function save() {
    if (!app.selection || app.busy) return;
    setBusy(true);
    hideError();
    try {
      await invoke('process_selection', { bounds: boundsOf(app.selection) });
      await invoke('save_screenshot', {
        data: {
          filename: $('filename').value.trim() || defaultFilename,
          timestampOptions: timestampOptions(),
          imageFormat: format.value === 'png' ? 'png' : 'jpg',
        },
      });
      await closeOverlay();
    } catch (error) {
      setBusy(false);
      showError(t('overlay.error.save', { error }));
    }
  }

  async function copy() {
    if (!app.selection || app.busy) return;
    setBusy(true);
    hideError();
    try {
      await invoke('process_selection', { bounds: boundsOf(app.selection) });
      await invoke('copy_to_clipboard_only', {
        timestampOptions: timestampOptions(),
        imageFormat: format.value === 'png' ? 'png' : 'jpg',
      });
      await closeOverlay();
    } catch (error) {
      // The overlay stays open so the user can retry or save instead.
      setBusy(false);
      showError(t('overlay.error.copy'));
      log('copy failed: ' + error);
    }
  }

  $('btnSave').addEventListener('click', save);
  $('btnCopy').addEventListener('click', copy);
  $('btnCancel').addEventListener('click', cancel);

  // ── Keyboard: Enter, Ctrl+C and Esc work anywhere ────────────────────
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      if (!sheet.hidden) closeSheet(); else cancel();
      return;
    }
    if (!sheet.hidden && e.key === 'Tab') {
      Controls.trapFocus(sheet, e);
      return;
    }
    const t = e.target;
    const onButton = t && (t.tagName === 'BUTTON');
    if (e.key === 'Enter' && !onButton && !e.repeat) {
      e.preventDefault();
      save();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && (e.key === 'c' || e.key === 'C')) {
      // Keep the normal copy for text selected in the name field.
      if (t && t.tagName === 'INPUT' && t.selectionStart !== t.selectionEnd) return;
      e.preventDefault();
      copy();
    }
  });

  // ── Full-screen shortcut while the overlay is open ──────────────────────
  function createFullscreenSelection() {
    app.selection = SelectionGeometry.fullMonitorSelection(monitorsCss, lastPointer, { width: viewW, height: viewH });
    app.current = State.MODIFIABLE;
    selectionChanged();
  }
  listen('capture-full-screen', createFullscreenSelection);

  window.addEventListener('resize', () => {
    resizeCanvas();
    updateMonitorLayout();
    draw();
  });

  // ── Start ───────────────────────────────────────────────────────────────
  async function loadOptions() {
    try {
      const [options, fmt, path, name] = await Promise.all([
        invoke('get_timestamp_options'), invoke('get_image_format'), invoke('get_save_path'), invoke('get_default_filename'),
      ]);
      form.set(options);
      tsSwitch.set(options.enabled);
      tsButton.set(options.enabled);
      format.set(fmt === 'png' ? 'png' : 'jpg');
      showPath(path);
      defaultFilename = name;
      $('filename').placeholder = name;
    } catch (error) {
      log('Error loading capture options: ' + error);
    }
  }

  async function start() {
    await loadOptions();
    try {
      captureInfo = await invoke('capture_screen');
      updateMonitorLayout();
      screenshotImg.onload = async () => {
        await invoke('show_selection_window');
        // The window may have been resized while being placed over all monitors.
        resizeCanvas();
        updateMonitorLayout();
        draw();
        log('Overlay shown, viewport ' + viewW + 'x' + viewH);
      };
      screenshotImg.onerror = (e) => log('Image load ERROR: ' + e);
      screenshotImg.src = convertFileSrc(captureInfo.path);
    } catch (error) {
      log('ERROR capturing screen: ' + error);
    }
    draw();
  }
  // The stored theme setting (the cached copy may be missing or stale).
  invoke('get_theme').then((th) => { if (th) Theme.set(th); }).catch(() => {});
  relabel();
  start();
})();
