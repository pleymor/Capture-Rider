// 16 px stroke icons (PDF Rider family style) and the Capture Rider mark.
// Fill elements with data-icon="name" (and optional data-size) by calling
// Icons.hydrate(root). Loaded as a classic <script> and by node tests.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.Icons = api;
  }
})(typeof self !== 'undefined' ? self : this, function () {
  const svg = (body, size) => `<svg width="${size}" height="${size}" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">${body}</svg>`;
  const st = (d, w = 1.4) => `<path d="${d}" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;

  const I = {
    capture: st('M2 5.5v-2A1.5 1.5 0 0 1 3.5 2h2M10.5 2h2A1.5 1.5 0 0 1 14 3.5v2M14 10.5v2a1.5 1.5 0 0 1-1.5 1.5h-2M5.5 14h-2A1.5 1.5 0 0 1 2 12.5v-2') + '<circle cx="8" cy="8" r="2.2" fill="currentColor"/>',
    general: '<circle cx="8" cy="8" r="5" stroke="currentColor" stroke-width="2.6" stroke-dasharray="1.9 2.02"/><circle cx="8" cy="8" r="4" stroke="currentColor" stroke-width="1.3"/><circle cx="8" cy="8" r="1.6" stroke="currentColor" stroke-width="1.3"/>',
    save: st('M8 2v8M4.5 6.5 8 10l3.5-3.5M2.5 11v1.5a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1V11'),
    clock: '<circle cx="8" cy="8" r="6.3" stroke="currentColor" stroke-width="1.3"/>' + st('M8 4.6V8l2.4 1.5'),
    info: '<circle cx="8" cy="8" r="6.3" stroke="currentColor" stroke-width="1.3"/><path d="M8 7v4.2" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><circle cx="8" cy="4.8" r=".9" fill="currentColor"/>',
    keyboard: '<rect x="1" y="3.5" width="14" height="9" rx="1.5" stroke="currentColor" stroke-width="1.2"/><path d="M3.5 6.2h1M6 6.2h1M8.5 6.2h1M11 6.2h1.5M3.5 8.4h1.5M6.5 8.4h1M9 8.4h1M11.5 8.4h1M5 10.6h6" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/>',
    power: st('M8 1.8v5.4M4.6 3.9a5.4 5.4 0 1 0 6.8 0'),
    windows: '<path d="M2 2h5.5v5.5H2zM8.5 2H14v5.5H8.5zM2 8.5h5.5V14H2zM8.5 8.5H14V14H8.5z" fill="currentColor"/>',
    copy: '<rect x="5" y="5" width="9" height="9.5" rx="1.5" stroke="currentColor" stroke-width="1.3"/><path d="M11 3V2.5A1.5 1.5 0 0 0 9.5 1h-6A1.5 1.5 0 0 0 2 2.5v7A1.5 1.5 0 0 0 3.5 11H5" stroke="currentColor" stroke-width="1.3"/>',
    image: '<rect x="1.8" y="2.5" width="12.4" height="11" rx="1.6" stroke="currentColor" stroke-width="1.3"/><circle cx="5.5" cy="6" r="1.2" fill="currentColor"/>' + st('m2.5 12 3.8-3.6 2.4 2.2 2-1.8 2.8 2.6'),
    reset: st('M2.8 8a5.2 5.2 0 1 0 1.6-3.8M2.6 2.2v2.6h2.6'),
    folder: '<path d="M1.5 4a1.5 1.5 0 0 1 1.5-1.5h3l1.5 1.7H13a1.5 1.5 0 0 1 1.5 1.5v6.8A1.5 1.5 0 0 1 13 14H3a1.5 1.5 0 0 1-1.5-1.5V4Z" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>',
    close: st('M3.5 3.5l9 9m0-9-9 9'),
    check: st('m3 8.5 3.2 3L13 4.5', 1.6),
    chev_up: st('m4 10 4-4 4 4'),
    chev_down: st('m4 6 4 4 4-4'),
    align_l: st('M2.5 3.5h11M2.5 6.5h7M2.5 9.5h11M2.5 12.5h7'),
    align_c: st('M2.5 3.5h11M4.5 6.5h7M2.5 9.5h11M4.5 12.5h7'),
    align_r: st('M2.5 3.5h11M6.5 6.5h7M2.5 9.5h11M6.5 12.5h7'),
    bold: '<path d="M4.5 2.5h4.2a2.8 2.8 0 0 1 0 5.6H4.5V2.5Zm0 5.6h4.8a3 3 0 0 1 0 6H4.5v-6Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
    italic: st('M7 2.5h5M4 13.5h5M10 2.5l-4 11'),
    underline: st('M4.5 2.5v5a3.5 3.5 0 0 0 7 0v-5M3.5 14h9'),
    sliders: st('M2.5 4.5h6M11.5 4.5h2M2.5 11.5h2M7.5 11.5h6') + '<circle cx="10" cy="4.5" r="1.6" stroke="currentColor" stroke-width="1.3"/><circle cx="6" cy="11.5" r="1.6" stroke="currentColor" stroke-width="1.3"/>',
    external: st('M9 2.5h4.5V7M13.5 2.5 7.5 8.5M12 9.5v3a1 1 0 0 1-1 1H3.5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h3'),
    theme: '<circle cx="8" cy="8" r="6.3" stroke="currentColor" stroke-width="1.2"/><path d="M8 1.7a6.3 6.3 0 0 1 0 12.6V1.7Z" fill="currentColor"/>',
    shield: st('M8 1.6 13 3.5v4c0 3-2.2 5.3-5 6.4-2.8-1.1-5-3.4-5-6.4v-4L8 1.6Z') + st('m5.8 8 1.6 1.6 3-3.2'),
    code: st('m5.5 4.5-3.5 3.5 3.5 3.5M10.5 4.5 14 8l-3.5 3.5'),
    licence: '<rect x="2.5" y="1.8" width="11" height="12.4" rx="1.5" stroke="currentColor" stroke-width="1.3"/>' + st('M5 5h6M5 7.6h6M5 10.2h3.5'),
    mouse: '<rect x="4" y="1.8" width="8" height="12.4" rx="4" stroke="currentColor" stroke-width="1.3"/>' + st('M8 4v2.4'),
    bell: st('M4 11V7.2a4 4 0 0 1 8 0V11l1.2 1.3H2.8L4 11ZM6.6 14a1.5 1.5 0 0 0 2.8 0'),
    minimize: '<path d="M3 8h10" stroke="currentColor" stroke-width="1"/>',
    caption_close: '<path d="M3.5 3.5l9 9m0-9-9 9" stroke="currentColor" stroke-width="1"/>',
    quit: st('M6.5 2.5h-3a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h3M10.5 5l3 3-3 3M13.5 8H6'),
    success: '<circle cx="8" cy="8" r="7" fill="currentColor"/><path d="m4.8 8.2 2.2 2.1 4.2-4.4" stroke="var(--on-status, #fff)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
    error: '<circle cx="8" cy="8" r="7" fill="currentColor"/><path d="M8 4.5v4.2" stroke="var(--on-status, #fff)" stroke-width="1.6" stroke-linecap="round"/><circle cx="8" cy="11.3" r="1" fill="var(--on-status, #fff)"/>',
    open: '<rect x="1.8" y="2.5" width="12.4" height="11" rx="1.6" stroke="currentColor" stroke-width="1.3"/>' + st('M5.5 8h5M8.5 6l2 2-2 2'),
    language: '<circle cx="8" cy="8" r="6.3" stroke="currentColor" stroke-width="1.3"/>' + st('M1.9 8h12.2M8 1.7c-1.9 1.8-2.8 3.9-2.8 6.3s.9 4.5 2.8 6.3M8 1.7c1.9 1.8 2.8 3.9 2.8 6.3s-.9 4.5-2.8 6.3', 1.2),
    crosshair: st('M8 1.5v4M8 10.5v4M1.5 8h4M10.5 8h4') + '<circle cx="8" cy="8" r="1" fill="currentColor"/>',
  };

  function icon(name, size = 16) {
    if (!I[name]) throw new Error('missing icon ' + name);
    return svg(I[name], size);
  }

  // The mark: cobalt rounded square, white selection corners around a lens,
  // and the old flash kept as a small amber shutter light.
  function logo(size = 32) {
    return `<svg viewBox="0 0 64 64" width="${size}" height="${size}" aria-hidden="true" focusable="false"><rect width="64" height="64" rx="15" fill="var(--logo, #2F55D4)"/><path d="M15 25v-6a4 4 0 0 1 4-4h6M39 15h6a4 4 0 0 1 4 4v6M49 39v6a4 4 0 0 1-4 4h-6M25 49h-6a4 4 0 0 1-4-4v-6" stroke="#fff" stroke-width="4.6" stroke-linecap="round" fill="none"/><circle cx="32" cy="32" r="9.5" fill="#fff"/><circle cx="32" cy="32" r="4.6" fill="var(--logo, #2F55D4)"/><rect x="40.5" y="21" width="5.5" height="5.5" rx="1.6" fill="#FFC53D"/></svg>`;
  }

  function hydrate(root) {
    for (const el of root.querySelectorAll('[data-icon]')) {
      const size = Number(el.dataset.size) || 16;
      const html = el.dataset.icon === 'logo' ? logo(size) : icon(el.dataset.icon, size);
      el.insertAdjacentHTML('afterbegin', html);
      el.removeAttribute('data-icon');
    }
  }

  return { icon, logo, hydrate, names: Object.keys(I) };
});
