// Timestamp preview, drawn as add_timestamp_to_image (src-tauri/src/lib.rs)
// draws it in the saved file: same format, banner height, paddings and
// colours. Bold, italic and underline are drawn here only: the saved file
// uses plain text (add_timestamp_to_image ignores them). Sizes are given in
// image pixels and scaled to the canvas.
// Loaded as a classic <script> and with require() by node tests.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.TimestampPreview = api;
  }
})(typeof self !== 'undefined' ? self : this, function () {
  const COLOURS = {
    white: { hex: '#ffffff', name: 'Blanc' },
    black: { hex: '#000000', name: 'Noir' },
    gray: { hex: '#808080', name: 'Gris' },
    red: { hex: '#ff0000', name: 'Rouge' },
    green: { hex: '#00ff00', name: 'Vert' },
    blue: { hex: '#0000ff', name: 'Bleu' },
    yellow: { hex: '#ffff00', name: 'Jaune' },
    cyan: { hex: '#00ffff', name: 'Cyan' },
    magenta: { hex: '#ff00ff', name: 'Magenta' },
  };
  const BANNER_COLOURS = { 'banner-dark': '#333333', 'banner-light': '#f5f5f5' };
  const BANNER_PADDING = 20;
  const OVERLAY_PADDING = 10;

  const pad = (n) => String(n).padStart(2, '0');
  // Same as chrono's "%d/%m/%Y %H:%M:%S".
  function formatTimestamp(d) {
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }

  function clampFontSize(v) {
    const n = parseInt(v, 10);
    if (isNaN(n)) return 14;
    return Math.min(72, Math.max(8, n));
  }

  function bannerHeight(fontSize) {
    return Math.max(fontSize + 20, 30);
  }

  const isBanner = (o) => !!o && o.enabled && o.type !== 'overlay';

  // Where the banner and the text go, in canvas pixels. `scale` converts
  // image pixels to canvas pixels; `textWidth` is measured in canvas pixels.
  function layout(zone, options, scale, textWidth) {
    const size = clampFontSize(options.fontSize) * scale;
    const color = (COLOURS[options.textColor] || COLOURS.white).hex;
    const align = options.textAlign;
    const top = options.position === 'top';
    if (!isBanner(options)) {
      const p = OVERLAY_PADDING * scale;
      const x = align === 'left' ? zone.x + p
        : align === 'right' ? zone.x + zone.width - textWidth - p
          : zone.x + (zone.width - textWidth) / 2;
      const y = top ? zone.y + p : zone.y + zone.height - size - p;
      return { banner: null, text: { x, y, size, color } };
    }
    const h = bannerHeight(clampFontSize(options.fontSize)) * scale;
    const by = top ? zone.y - h : zone.y + zone.height;
    const p = BANNER_PADDING * scale;
    const x = align === 'left' ? zone.x + p
      : align === 'right' ? zone.x + zone.width - textWidth - p
        : zone.x + (zone.width - textWidth) / 2;
    return {
      banner: { x: zone.x, y: by, width: zone.width, height: h, color: BANNER_COLOURS[options.type] || BANNER_COLOURS['banner-dark'] },
      text: { x, y: by + (h - size) / 2, size, color },
    };
  }

  // The zone plus its banner: what the saved image covers.
  function extent(zone, options, scale) {
    if (!isBanner(options)) return { ...zone };
    const h = bannerHeight(clampFontSize(options.fontSize)) * scale;
    return {
      x: zone.x,
      y: options.position === 'top' ? zone.y - h : zone.y,
      width: zone.width,
      height: zone.height + h,
    };
  }

  function font(options, size) {
    return `${options.italic ? 'italic ' : ''}${options.bold ? 'bold ' : ''}${size}px Arial, sans-serif`;
  }

  function draw(ctx, zone, options, scale, now) {
    if (!options || !options.enabled) return;
    const text = formatTimestamp(now || new Date());
    const size = clampFontSize(options.fontSize) * scale;
    ctx.save();
    ctx.font = font(options, size);
    ctx.textBaseline = 'top';
    const width = ctx.measureText(text).width;
    const l = layout(zone, options, scale, width);
    if (l.banner) {
      ctx.fillStyle = l.banner.color;
      ctx.fillRect(l.banner.x, l.banner.y, l.banner.width, l.banner.height);
    }
    ctx.fillStyle = l.text.color;
    ctx.fillText(text, l.text.x, l.text.y);
    if (options.underline) {
      ctx.strokeStyle = l.text.color;
      ctx.lineWidth = Math.max(1, scale);
      ctx.beginPath();
      ctx.moveTo(l.text.x, l.text.y + size + 1);
      ctx.lineTo(l.text.x + width, l.text.y + size + 1);
      ctx.stroke();
    }
    ctx.restore();
  }

  return { COLOURS, formatTimestamp, clampFontSize, bannerHeight, layout, extent, draw };
});
