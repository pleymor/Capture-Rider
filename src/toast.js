// Confirmation toast (toast.html): a small always-on-top window at the corner
// of the zone's monitor after a capture. It never takes the focus. The
// success toast closes after 6 s (not while hovered or focused); the error
// toast stays until closed.
(function () {
  const { invoke, convertFileSrc } = window.__TAURI__.core;
  const { listen } = window.__TAURI__.event;
  const $ = (id) => document.getElementById(id);

  Icons.hydrate(document);
  I18n.apply(document);
  const retitle = () => { document.title = 'Capture Rider · ' + I18n.t('toast.title'); };
  retitle();
  let current = null;

  const box = $('toast');
  let timer = null;
  let hovered = false;

  const close = () => invoke('close_toast');

  function schedule(content) {
    clearTimeout(timer);
    if (!content.autoClose) return;
    timer = setTimeout(function tick() {
      // Stay while the pointer or the keyboard focus is on the toast.
      if (hovered || box.contains(document.activeElement)) {
        timer = setTimeout(tick, 1000);
        return;
      }
      close();
    }, ToastContent.AUTO_CLOSE_MS);
  }

  async function run(action, button) {
    button.disabled = true;
    try {
      if (action === 'open') {
        await invoke('open_last_capture');
        close();
      } else if (action === 'folder') {
        await invoke('show_last_capture_in_folder');
        close();
      } else if (action === 'retry') {
        // On success the backend sends the success toast (toast-update).
        await invoke('retry_clipboard_copy');
      }
    } catch (error) {
      $('text').textContent = String(error);
      fit();
    } finally {
      button.disabled = false;
    }
  }

  function render(info) {
    current = info;
    const c = ToastContent.toastContent(info, I18n);
    box.hidden = false;
    box.classList.toggle('err', c.error);
    // Re-attach the role so the change is announced.
    box.removeAttribute('role');
    box.setAttribute('role', c.role);
    $('statusIcon').innerHTML = Icons.icon(c.error ? 'error' : 'success');
    $('title').textContent = c.title;
    $('text').textContent = c.text;
    $('text').title = c.text;
    const thumb = $('thumb');
    thumb.hidden = !c.thumbnail;
    if (c.thumbnail) thumb.src = convertFileSrc(c.thumbnail);
    const actions = $('actions');
    actions.innerHTML = '';
    for (const a of c.actions) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'act';
      b.innerHTML = Icons.icon(a.icon) + '<span></span>';
      b.lastChild.textContent = a.label;
      b.addEventListener('click', () => run(a.id, b));
      actions.appendChild(b);
    }
    actions.hidden = !c.actions.length;
    schedule(c);
    fit();
  }

  // Size the window to the card (CSS pixels, page margins included).
  function fit() {
    requestAnimationFrame(() => {
      invoke('fit_toast', { height: Math.ceil(document.body.scrollHeight) }).catch(() => {});
    });
  }

  box.addEventListener('mouseenter', () => { hovered = true; });
  box.addEventListener('mouseleave', () => { hovered = false; });
  $('btnClose').addEventListener('click', close);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  $('thumb').addEventListener('load', fit);

  // The stored theme setting (the cached copy may be missing or stale).
  invoke('get_theme').then((t) => { if (t) Theme.set(t); }).catch(() => {});
  listen('toast-update', (e) => render(e.payload));
  // A language change while the toast is up: redraw it in the new language.
  I18n.onChange(() => { retitle(); if (current) render(current); });
  invoke('get_toast').then((info) => { if (info) render(info); else close(); });
})();
