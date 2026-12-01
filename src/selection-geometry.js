// Multi-monitor geometry for the selection window (selection.html).
// The selection window covers the whole virtual desktop; the captured image is
// stretched over its viewport. Monitors come from the backend in image pixels.
// Loaded as a classic <script> in the webview and with require() by node tests.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.SelectionGeometry = api;
  }
})(typeof self !== 'undefined' ? self : this, function () {
  // Convert monitor rectangles from image pixels to viewport (CSS) pixels.
  function monitorsToCss(monitors, imageWidth, imageHeight, viewWidth, viewHeight) {
    if (!monitors || !imageWidth || !imageHeight) return [];
    const sx = viewWidth / imageWidth;
    const sy = viewHeight / imageHeight;
    return monitors.map((m) => ({
      x: m.x * sx,
      y: m.y * sy,
      width: m.width * sx,
      height: m.height * sy,
      primary: !!m.primary,
    }));
  }

  function monitorAt(monitors, x, y) {
    return (
      monitors.find((m) => x >= m.x && x < m.x + m.width && y >= m.y && y < m.y + m.height) || null
    );
  }

  function primaryMonitor(monitors) {
    return monitors.find((m) => m.primary) || monitors[0] || null;
  }

  // "Whole screen" selection: the monitor under the point, else the primary
  // monitor, else the whole viewport.
  function fullMonitorSelection(monitors, point, viewport) {
    const m =
      (point && monitorAt(monitors, point.x, point.y)) || primaryMonitor(monitors);
    if (!m) return { x: 0, y: 0, width: viewport.width, height: viewport.height };
    return { x: m.x, y: m.y, width: m.width, height: m.height };
  }

  // Monitor holding the centre of the zone (primary if the centre is in a gap).
  function monitorForZone(monitors, zone) {
    return monitorAt(monitors, zone.x + zone.width / 2, zone.y + zone.height / 2) || primaryMonitor(monitors);
  }

  const MARGIN = 12;
  const GAP = 12;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const clampX = (x, w, area) => clamp(x, area.x + MARGIN, area.x + area.width - MARGIN - w);

  // Action bar: under the zone (and its banner), right-aligned with it; above
  // it when there is no room below; inside it at the bottom otherwise.
  function placeActionBar(zone, bar, area) {
    const x = clampX(zone.x + zone.width - bar.width, bar.width, area);
    const below = zone.y + zone.height + GAP;
    if (below + bar.height <= area.y + area.height - MARGIN) return { x, y: below };
    const above = zone.y - GAP - bar.height;
    if (above >= area.y + MARGIN) return { x, y: above };
    return { x, y: Math.min(zone.y + zone.height, area.y + area.height) - MARGIN - bar.height };
  }

  // Size badge: above the zone's top-left corner, or inside it.
  function placeSizeBadge(zone, badge, area) {
    const above = zone.y - 10 - badge.height;
    if (above >= area.y + 4) return { x: clamp(zone.x, area.x + 4, area.x + area.width - 4 - badge.width), y: above };
    return { x: Math.max(zone.x, area.x) + 8, y: Math.max(zone.y, area.y) + 8 };
  }

  // Options sheet: docked to the monitor edge away from the zone, clear of
  // the taskbar area at the bottom (60 px) when the monitor is tall enough.
  const SHEET_BOTTOM = 60;
  function placeSheet(zone, monitor, width) {
    const bottom = monitor.height >= 600 ? SHEET_BOTTOM : MARGIN;
    const w = Math.min(width, monitor.width - 2 * MARGIN);
    const side = zone.x + zone.width / 2 > monitor.x + monitor.width / 2 ? 'left' : 'right';
    const x = side === 'left' ? monitor.x + MARGIN : monitor.x + monitor.width - MARGIN - w;
    return { x, y: monitor.y + MARGIN, width: w, height: monitor.height - MARGIN - bottom, side };
  }

  // The part of the monitor the sheet leaves free (for placing the bar).
  function areaBesideSheet(monitor, sheet) {
    if (sheet.side === 'left') {
      const left = sheet.x + sheet.width + MARGIN;
      return { ...monitor, x: left, width: monitor.x + monitor.width - left };
    }
    return { ...monitor, width: sheet.x - MARGIN - monitor.x };
  }

  // Hint bar: centred, 72 px above the bottom of the monitor.
  function placeHintBar(monitor, bar) {
    return { x: monitor.x + (monitor.width - bar.width) / 2, y: monitor.y + monitor.height - 72 - bar.height };
  }

  return {
    monitorsToCss, monitorAt, primaryMonitor, fullMonitorSelection,
    monitorForZone, placeActionBar, placeSizeBadge, placeSheet, areaBesideSheet, placeHintBar,
  };
});
