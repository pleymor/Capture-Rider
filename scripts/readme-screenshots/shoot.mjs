// Renders the real src/*.html at 2x with a stubbed window.__TAURI__, over a
// neutral fictional desktop (desk.html), in light and dark. Then compose.mjs
// puts the renders on brand backgrounds and writes docs/screenshots/*.webp.
// playwright-core is not a project dependency:
//
//   PLAYWRIGHT_CORE=<path to playwright-core/index.mjs> \
//   CHROMIUM=<path to a chromium or chrome-headless-shell binary> \
//   node scripts/readme-screenshots/shoot.mjs [shotsDir] [filter]
//   node scripts/readme-screenshots/compose.mjs [shotsDir] [outDir]
//
// Segoe UI must be installed for fontconfig (copy segoeui*.ttf and
// SegUIVar.ttf from C:\Windows\Fonts, point FONTCONFIG_FILE at a config
// that adds that folder): the screenshots must show the Windows typeface.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const HERE = path.dirname(new URL(import.meta.url).pathname);
const REPO = path.resolve(HERE, '../..');
const { chromium } = await import(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const launch = () => chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
const README_LOCALE = 'fr-FR';
const OUT = path.resolve(process.argv[2] || 'readme-shots');
const FILTER = process.argv[3] || '';
fs.mkdirSync(OUT, { recursive: true });

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png', '.webp': 'image/webp' };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  let file;
  if (url.startsWith('/__desk-')) file = path.join(OUT, url.slice(3)); // /__desk-light.png
  else if (url.startsWith('/__')) file = path.join(HERE, url.slice(3));
  else if (url.startsWith('/tray/')) file = path.join(REPO, 'src-tauri/icons', url);
  else file = path.join(REPO, 'src', url);
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
}).listen(0);
const base = `http://127.0.0.1:${server.address().port}`;

const stub = ({ theme }) => {
  const settings = {
    savePath: 'C:\\Users\\Public\\Pictures\\Screenshots', autoStart: true, imageFormat: 'png',
    windowsPrtScrDisabled: true, clipboardCopyEnabled: true, confirmCapture: true, theme: 'auto',
    timestampOptions: { enabled: true, fontSize: 14, type: 'banner-dark', textColor: 'white', textAlign: 'right', position: 'bottom', bold: false, italic: false, underline: false },
  };
  try { localStorage.setItem('capture-rider.theme', 'auto'); } catch (_) {}
  const desk = `/__desk-${theme}.png`;
  const replies = {
    get_all_settings: settings,
    get_timestamp_options: settings.timestampOptions,
    get_save_path: settings.savePath,
    get_image_format: settings.imageFormat,
    get_default_filename: '2026-12-01T10-24-03_capture',
    get_app_info: { version: '2.0.4', store: true },
    get_theme: 'auto',
    get_language: 'fr',
    capture_screen: { path: desk, width: 2560, height: 1600, monitors: [{ x: 0, y: 0, width: 2560, height: 1600, primary: true }] },
    get_toast: (() => {
      const k = new URLSearchParams(location.search).get('kind');
      return k ? { kind: k, path: desk, filename: '2026-12-01T10-24-03_capture.png', copied: k === 'saved' } : null;
    })(),
    get_capture_settings: { savePath: settings.savePath, imageFormat: 'png', timestampOptions: settings.timestampOptions, defaultFilename: '2026-12-01T10-24-03_capture' },
  };
  window.__TAURI__ = {
    core: { invoke: async (cmd) => (cmd in replies ? replies[cmd] : null), convertFileSrc: (p) => p },
    event: { listen: async () => () => {}, emit: async () => {}, emitTo: async () => {} },
    window: {
      getCurrentWindow: () => ({ minimize: async () => {}, setSize: async () => {}, innerSize: async () => ({ width: 0, height: 0 }), label: 'x' }),
      LogicalSize: class { constructor(w, h) { this.width = w; this.height = h; } },
    },
  };
  const fixed = new Date(2026, 11, 1, 10, 24, 3).getTime();
  const RealDate = Date;
  window.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [fixed])); } static now() { return fixed; } };
};

const drawZone = async (p) => {
  await p.mouse.move(430, 170);
  await p.mouse.down();
  await p.mouse.move(700, 380, { steps: 4 });
  await p.mouse.move(1030, 520, { steps: 4 });
  await p.mouse.up();
  await p.mouse.move(1210, 120);
};
const scenarios = [
  { key: 'desk', w: 1280, h: 800, url: (t) => `/__desk.html?theme=${t}`, run: async () => {} },
  { key: 'capture', w: 1280, h: 800, url: () => '/selection.html', run: drawZone },
  { key: 'options', w: 1280, h: 800, url: () => '/selection.html', run: async (p) => { await drawZone(p); await p.click('#btnOptions'); await p.mouse.move(1210, 120); } },
  { key: 'toast', w: 1280, h: 800, url: (t) => `/__toast-desk.html?theme=${t}`, run: async () => {} },
  { key: 'tray', w: 1280, h: 800, url: (t) => `/__tray-desk.html?theme=${t}`, run: async () => {} },
  ...['general', 'saving', 'timestamp', 'about'].map((pg) => ({
    key: `settings-${pg}`, w: 880, h: 660, url: () => '/index.html',
    run: async (p) => { if (pg !== 'general') await p.click(`.rail .tool[data-page="${pg}"]`); },
  })),
];

const browser = await launch();
for (const theme of ['light', 'dark']) {
  for (const s of scenarios) {
    if (FILTER && !s.key.includes(FILTER) && s.key !== 'desk') continue;
    // The README pictures show the French interface: outside the app the
    // pages follow the browser language (src/ui/i18n.js).
    const ctx = await browser.newContext({ viewport: { width: s.w, height: s.h }, colorScheme: theme, deviceScaleFactor: 2, locale: README_LOCALE });
    await ctx.addInitScript(stub, { theme });
    const page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error') console.log(`[${theme}-${s.key}]`, m.text()); });
    page.on('pageerror', (e) => console.log(`[${theme}-${s.key}] pageerror:`, e.message));
    await page.goto(base + s.url(theme));
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(400);
    await s.run(page);
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(OUT, `${s.key}-${theme}.png`) });
    await ctx.close();
  }
}
await browser.close();
server.close();
console.log('done ->', OUT);
