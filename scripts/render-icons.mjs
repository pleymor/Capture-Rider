// Renders the app's PNG icons from the SVGs in src/ui/icons.js, with headless
// Chromium (playwright-core, not a project dependency).
//
//   PLAYWRIGHT_CORE=<path to playwright-core/index.mjs> \
//   CHROMIUM=<path to a chromium or chrome-headless-shell binary> \
//   node scripts/render-icons.mjs tray            # src-tauri/icons/tray/*.png
//   node scripts/render-icons.mjs logo <out.png>  # 1024 px mark, then:
//   npx tauri icon <out.png> -o src-tauri/icons   # every app and Store icon
import path from 'node:path';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const require = createRequire(import.meta.url);
const Icons = require(path.join(root, 'src/ui/icons.js'));
const { chromium } = await import(process.env.PLAYWRIGHT_CORE || 'playwright-core');

// Native menu icons: the colours of the Windows 11 menu glyphs.
const TRAY = ['capture', 'folder', 'general', 'quit'];
const TRAY_THEMES = { light: '#5f5f5f', dark: '#c5c5c5' };

const [mode, out] = process.argv.slice(2);
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
const page = await browser.newPage({ deviceScaleFactor: 1 });

async function render(svg, size, file) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0;background:transparent">${svg
    .replace(/width="\d+"/, `width="${size}"`).replace(/height="\d+"/, `height="${size}"`)}</body></html>`);
  await page.screenshot({ path: file, omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
}

if (mode === 'tray') {
  const dir = path.join(root, 'src-tauri/icons/tray');
  fs.mkdirSync(dir, { recursive: true });
  for (const name of TRAY) {
    for (const [theme, colour] of Object.entries(TRAY_THEMES)) {
      const svg = Icons.icon(name, 32).replace('<svg ', `<svg style="color:${colour}" `);
      await render(svg, 32, path.join(dir, `${name}-${theme}.png`));
    }
  }
} else if (mode === 'logo') {
  await render(Icons.logo(1024), 1024, out || path.join(root, 'logo-1024.png'));
} else {
  console.error('usage: render-icons.mjs tray | logo <out.png>');
  process.exitCode = 1;
}
await browser.close();
