// Render check of the translations: opens the real src/*.html in Chromium
// with a stubbed window.__TAURI__ and the strings injected the way the
// backend injects them (window.__CAPTURE_RIDER_I18N__), for every language,
// and fails when a label overflows the action bar, the options sheet, the
// toast or the settings rail and pages. Writes screenshots for a few
// languages. playwright-core is not a project dependency:
//
//   PLAYWRIGHT_CORE=<path to playwright-core/index.mjs> \
//   CHROMIUM=<path to chromium or chrome-headless-shell> \
//   FONTCONFIG_FILE=<fontconfig adding C:\Windows\Fonts: Segoe UI, Microsoft
//   YaHei, Yu Gothic, Malgun Gothic, Nirmala UI> \
//   node scripts/i18n-render/check.mjs [outDir] [langs=all] [shotLangs=en,fr,de,ru,ar,zh]
//
// Exit code 1 when something overflows; the report lists each case.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const HERE = path.dirname(new URL(import.meta.url).pathname);
const REPO = path.resolve(HERE, '../..');
const { chromium } = await import(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const OUT = path.resolve(process.argv[2] || 'i18n-shots');
const registry = JSON.parse(fs.readFileSync(path.join(REPO, 'src/i18n/languages.json'), 'utf8'));
const ALL = registry.languages.map((l) => l.code);
const LANGS = process.argv[3] && process.argv[3] !== 'all' ? process.argv[3].split(',') : ALL;
const SHOTS = (process.argv[4] || 'en,fr,de,ru,ar,zh').split(',');
fs.mkdirSync(OUT, { recursive: true });

const locale = (code) => JSON.parse(fs.readFileSync(path.join(REPO, 'src/i18n/locales', code + '.json'), 'utf8'));
// Same shape as i18n::payload in src-tauri/src/i18n.rs.
const payload = (code) => {
  const l = registry.languages.find((x) => x.code === code);
  return { setting: 'auto', lang: code, dir: l.dir, languages: registry.languages, messages: locale(code), fallback: code === 'en' ? {} : locale('en') };
};

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.json': 'application/json', '.txt': 'text/plain' };
const server = http.createServer((req, res) => {
  const file = path.join(REPO, 'src', decodeURIComponent(req.url.split('?')[0]));
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
}).listen(0);
const base = `http://127.0.0.1:${server.address().port}`;

// A neutral desktop for the overlay (data URL: convertFileSrc is the identity).
const DESK = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="2560" height="1600"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9fb4e8"/><stop offset="1" stop-color="#e8d9c4"/></linearGradient></defs><rect width="2560" height="1600" fill="url(#g)"/><rect x="300" y="240" width="1300" height="900" rx="24" fill="#fff"/><rect x="360" y="320" width="700" height="40" rx="8" fill="#d8dde8"/><rect x="360" y="400" width="1100" height="24" rx="6" fill="#e7eaf0"/><rect x="360" y="450" width="980" height="24" rx="6" fill="#e7eaf0"/></svg>');

function stub({ i18n, kind, desk }) {
  window.__CAPTURE_RIDER_I18N__ = i18n;
  const settings = {
    savePath: 'C:\\Users\\Public\\Pictures\\Screenshots', autoStart: true, imageFormat: 'png', language: 'auto',
    windowsPrtScrDisabled: true, clipboardCopyEnabled: true, confirmCapture: true, theme: 'light',
    timestampOptions: { enabled: true, fontSize: 14, type: 'banner-dark', textColor: 'white', textAlign: 'right', position: 'bottom', bold: false, italic: false, underline: false },
  };
  try { localStorage.setItem('capture-rider.theme', 'light'); } catch (_) {}
  const replies = {
    get_all_settings: settings, get_timestamp_options: settings.timestampOptions, get_save_path: settings.savePath,
    get_image_format: 'png', get_default_filename: '2026-12-01T10-24-03_capture', get_app_info: { version: '2.1.0', store: true },
    get_theme: 'light', get_language: i18n.lang,
    capture_screen: { path: desk, width: 2560, height: 1600, monitors: [{ x: 0, y: 0, width: 2560, height: 1600, primary: true }] },
    get_toast: kind ? { kind, path: desk, filename: '2026-12-01T10-24-03_capture.png', copied: kind === 'saved' } : null,
  };
  window.__TAURI__ = {
    core: { invoke: async (cmd) => (cmd in replies ? replies[cmd] : null), convertFileSrc: (p) => p },
    event: { listen: async () => () => {}, emit: async () => {}, emitTo: async () => {} },
    window: { getCurrentWindow: () => ({ minimize: async () => {}, label: 'x' }) },
  };
  const fixed = new Date(2026, 11, 1, 10, 24, 3).getTime();
  const RealDate = Date;
  window.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [fixed])); } static now() { return fixed; } };
}

// Elements whose content is wider (or taller) than their box.
const OVERFLOW = (selectors) => {
  const out = [];
  for (const [sel, axis] of selectors) {
    for (const el of document.querySelectorAll(sel)) {
      if (el.offsetParent === null) continue;
      const wide = el.scrollWidth > el.clientWidth + 1;
      const tall = axis === 'xy' && el.scrollHeight > el.clientHeight + 1;
      if (wide || tall) out.push(`${sel} "${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 40)}" ${el.scrollWidth}x${el.scrollHeight} > ${el.clientWidth}x${el.clientHeight}`);
    }
  }
  return out;
};
// Boxes that leave their container.
const OUTSIDE = ([inner, outer]) => {
  const o = document.querySelector(outer);
  if (!o) return [];
  const r = o.getBoundingClientRect();
  return [...document.querySelectorAll(inner)].filter((el) => el.offsetParent !== null).flatMap((el) => {
    const b = el.getBoundingClientRect();
    return b.left < r.left - 1 || b.right > r.right + 1 || b.top < r.top - 1 || b.bottom > r.bottom + 1
      ? [`${inner} "${el.textContent.trim().slice(0, 40)}" leaves ${outer}`] : [];
  });
};

const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
const problems = [];
const report = (lang, where, list) => { for (const p of list) problems.push(`${lang} ${where}: ${p}`); };

async function open(lang, url, size, kind) {
  const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: 1, colorScheme: 'light', locale: lang });
  await ctx.addInitScript(stub, { i18n: payload(lang), kind, desk: DESK });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => problems.push(`${lang} ${url}: page error ${e.message}`));
  await page.goto(base + url);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(150);
  return { ctx, page };
}

for (const lang of LANGS) {
  const shot = SHOTS.includes(lang);
  // ── Settings window: rail and the four pages (880 x 660) ──
  {
    const { ctx, page } = await open(lang, '/index.html', { width: 880, height: 660 });
    const dir = await page.evaluate(() => document.documentElement.dir);
    const want = registry.languages.find((l) => l.code === lang).dir;
    if (dir !== want) problems.push(`${lang}: html dir ${dir}, expected ${want}`);
    report(lang, 'rail', await page.evaluate(OVERFLOW, [['.rail .tool', 'xy'], ['.rail .go', 'xy'], ['.rail span[data-i18n]', 'x']]));
    for (const p of ['general', 'saving', 'timestamp', 'about']) {
      await page.click(`.rail .tool[data-page="${p}"]`);
      await page.waitForTimeout(60);
      report(lang, `settings/${p}`, await page.evaluate(OVERFLOW, [
        [`#page-${p}`, 'x'], [`#page-${p} .group`, 'xy'], [`#page-${p} .srow`, 'xy'], [`#page-${p} .seg button`, 'x'], [`#page-${p} .btn`, 'x'], [`#page-${p} .chip`, 'x'],
        [`#page-${p} .ctl-grid > .lbl`, 'x'], [`#page-${p} .select`, 'x'],
      ]));
      if (shot && (p === 'general' || p === 'timestamp')) await page.screenshot({ path: path.join(OUT, `${lang}-settings-${p}.png`) });
    }
    if (lang === LANGS[0]) {
      // Live switch, as on "language-changed": no reload, every text follows.
      for (const next of ['ar', 'de']) {
        const got = await page.evaluate((p) => {
          I18n.set(p);
          return { dir: document.documentElement.dir, lang: document.documentElement.lang, h1: document.getElementById('h-general').textContent,
            capture: document.querySelector('.rail .go span[data-i18n]').textContent, title: document.title,
            select: document.getElementById('language').options[0].textContent,
            path: document.getElementById('currentPath').textContent };
        }, payload(next));
        const m = locale(next);
        const want = { dir: next === 'ar' ? 'rtl' : 'ltr', lang: next, h1: m['page.general'], capture: m['action.capture'] };
        for (const k of Object.keys(want)) if (got[k] !== want[k]) problems.push(`live switch to ${next}: ${k} = ${got[k]}, expected ${want[k]}`);
        if (got.path !== 'C:\\Users\\Public\\Pictures\\Screenshots') problems.push(`live switch to ${next}: folder path became "${got.path}"`);
        if (!got.title.endsWith(m['settings.title'])) problems.push(`live switch to ${next}: title ${got.title}`);
        if (!got.select.includes(registry.languages.find((l) => l.code === next).name)) problems.push(`live switch to ${next}: Auto option ${got.select}`);
      }
    }
    await ctx.close();
  }
  // ── Overlay: action bar, then the options sheet (1280 x 800) ──
  {
    const { ctx, page } = await open(lang, '/selection.html', { width: 1280, height: 800 });
    await page.waitForTimeout(200);
    report(lang, 'hint bar', await page.evaluate(OUTSIDE, ['#hintbar', 'body']));
    await page.mouse.move(380, 200); await page.mouse.down(); await page.mouse.move(820, 520, { steps: 4 }); await page.mouse.up();
    await page.waitForTimeout(120);
    report(lang, 'action bar', await page.evaluate(OVERFLOW, [['#actionbar .b', 'xy']]));
    report(lang, 'action bar', await page.evaluate(OUTSIDE, ['#actionbar', 'body']));
    const barHeight = await page.evaluate(() => document.getElementById('actionbar').offsetHeight);
    if (barHeight > 50) problems.push(`${lang} action bar wraps (${barHeight} px high)`);
    if (shot) await page.screenshot({ path: path.join(OUT, `${lang}-overlay-bar.png`) });
    await page.click('#btnOptions');
    await page.waitForTimeout(120);
    report(lang, 'options sheet', await page.evaluate(OVERFLOW, [['#sheet .body', 'x'], ['#sheet .ctl-grid > .lbl', 'x'], ['#sheet .seg button', 'x'], ['#sheet .btn', 'x'], ['#sheet header', 'x'], ['#sheet footer', 'x']]));
    report(lang, 'options sheet', await page.evaluate(OUTSIDE, ['#sheet', 'body']));
    report(lang, 'options sheet', await page.evaluate(OUTSIDE, ['#sheet .ctl-grid > *', '#sheet .body']));
    if (shot) await page.screenshot({ path: path.join(OUT, `${lang}-overlay-sheet.png`) });
    await ctx.close();
  }
  // ── Toast: success and clipboard error (482 px wide window) ──
  for (const kind of ['saved', 'clipboard-error']) {
    const { ctx, page } = await open(lang, '/toast.html', { width: 482, height: 240 }, kind);
    await page.waitForTimeout(150);
    report(lang, `toast/${kind}`, await page.evaluate(OVERFLOW, [['.toast .act', 'x'], ['.toast h1', 'x']]));
    report(lang, `toast/${kind}`, await page.evaluate(OUTSIDE, ['.toast .act', '.toast']));
    if (shot) {
      const box = await page.locator('.toast').boundingBox();
      await page.screenshot({ path: path.join(OUT, `${lang}-toast-${kind}.png`), clip: { x: 0, y: 0, width: 482, height: Math.ceil(box.y + box.height + 20) } });
    }
    await ctx.close();
  }
}

await browser.close();
server.close();
if (problems.length) {
  console.log(problems.join('\n'));
  console.log(`\n${problems.length} problem(s) in ${LANGS.length} language(s)`);
  process.exit(1);
}
console.log(`ok: ${LANGS.length} language(s) fit; screenshots in ${OUT}`);
