// Composes the renders of shoot.mjs on brand backgrounds (plum ink, cobalt,
// Bricolage Grotesque) and writes WebP files. See shoot.mjs for usage.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const HERE = path.dirname(new URL(import.meta.url).pathname);
const REPO = path.resolve(HERE, '../..');
const { chromium } = await import(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const launch = () => chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
const SHOTS = path.resolve(process.argv[2] || 'readme-shots');
const OUT = path.resolve(process.argv[3] || path.join(REPO, 'docs/screenshots'));
fs.mkdirSync(OUT, { recursive: true });
const PAGES = {};
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  if (u.startsWith('/job/')) { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(PAGES[u.slice(5)] || ''); }
  const f = u.startsWith('/shots/') ? path.join(SHOTS, u.slice(7)) : path.join(REPO, 'src', u);
  fs.readFile(f, (e, d) => {
    if (e) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': f.endsWith('.png') ? 'image/png' : f.endsWith('.woff2') ? 'font/woff2' : f.endsWith('.js') ? 'text/javascript' : 'text/html' });
    res.end(d);
  });
}).listen(0);
const base = `http://127.0.0.1:${server.address().port}`;

const CSS = `
@font-face{font-family:"Bricolage Grotesque";src:url(/fonts/bricolage-grotesque-latin.woff2) format("woff2");font-weight:200 800}
@font-face{font-family:"Bricolage Grotesque";src:url(/fonts/bricolage-grotesque-latin-ext.woff2) format("woff2");font-weight:200 800;unicode-range:U+0100-02BA}
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:100%;height:100%;overflow:hidden}
body{position:relative;font-family:"Segoe UI Variable Text","Segoe UI",sans-serif}
body.light{background:radial-gradient(900px 600px at 0% 0%,rgba(47,85,212,.16),transparent 70%),radial-gradient(900px 700px at 100% 100%,rgba(122,74,140,.14),transparent 70%),#f3f0f6}
body.dark{background:radial-gradient(900px 600px at 0% 0%,rgba(124,155,255,.20),transparent 70%),radial-gradient(900px 700px at 100% 100%,rgba(160,90,180,.16),transparent 70%),#1e1823}
.shot{position:absolute;overflow:hidden;border-radius:14px;background-repeat:no-repeat}
.light .shot{box-shadow:0 0 0 1px rgba(30,24,35,.10),0 24px 60px rgba(30,24,35,.22)}
.dark .shot{box-shadow:0 0 0 1px rgba(255,255,255,.08),0 24px 60px rgba(0,0,0,.55)}
`;

// A crop of a 2x render: region in physical px of the source, placed at x,y with width w.
const shot = (file, { x, y, w, sx = 0, sy = 0, sw, sh, srcW = 2560, srcH = 1600, radius, style = '' }) => {
  sw = sw || srcW; sh = sh || srcH;
  const k = w / sw;
  return `<div class="shot" style="left:${x}px;top:${y}px;width:${w}px;height:${Math.round(sh * k)}px;background-image:url(/shots/${file});background-size:${srcW * k}px ${srcH * k}px;background-position:${-sx * k}px ${-sy * k}px;${radius != null ? `border-radius:${radius}px;` : ''}${style}"></div>`;
};

const jobs = [];
const full = (name, src) => {
  for (const t of ['light', 'dark']) {
    jobs.push({ name: `${name}-${t}`, w: 1600, h: 1048, html: `<body class="${t}">${shot(`${src}-${t}.png`, { x: 64, y: 64, w: 1472 })}</body>` });
  }
};
full('capture', 'capture');
full('options', 'options');
for (const t of ['light', 'dark']) {
  // Bottom-right corner of the screen: the toast above the taskbar.
  jobs.push({ name: `toast-${t}`, w: 1600, h: 664, html: `<body class="${t}">${shot(`toast-${t}.png`, { x: 64, y: 64, w: 1472, sx: 1240, sy: 1120, sw: 1320, sh: 480 })}</body>` });
  jobs.push({ name: `tray-${t}`, w: 1600, h: 664, html: `<body class="${t}">${shot(`tray-${t}.png`, { x: 64, y: 64, w: 1472, sx: 1240, sy: 1120, sw: 1320, sh: 480 })}</body>` });
}
// Settings: both themes in one picture.
const pair = (name, back, front) => jobs.push({
  name, w: 1600, h: 1000, html: `<body class="${front[1]}">
    ${shot(`settings-${back[0]}-${back[1]}.png`, { x: 640, y: 64, w: 896, srcW: 1760, srcH: 1320, radius: 12 })}
    ${shot(`settings-${front[0]}-${front[1]}.png`, { x: 64, y: 264, w: 896, srcW: 1760, srcH: 1320, radius: 12 })}
  </body>`,
});
pair('settings-general', ['general', 'dark'], ['general', 'light']);
pair('settings-timestamp', ['saving', 'light'], ['timestamp', 'dark']);
pair('settings-about', ['about', 'light'], ['about', 'dark']);

// Hero banner.
jobs.push({
  name: 'hero', w: 1600, h: 720, html: `<body class="dark" style="background:radial-gradient(700px 520px at 18% 30%,rgba(47,85,212,.40),transparent 70%),radial-gradient(800px 600px at 100% 100%,rgba(160,90,180,.22),transparent 70%),#1e1823">
  <div style="position:absolute;left:84px;top:150px;width:520px;color:#f4eff7">
    <div id="mark"></div>
    <div style="font-family:'Bricolage Grotesque';font-weight:700;font-size:76px;letter-spacing:-.03em;line-height:1;margin-top:28px">Capture Rider</div>
    <div style="font-family:'Bricolage Grotesque';font-weight:500;font-size:31px;letter-spacing:-.01em;line-height:1.25;margin-top:22px;color:#f4eff7">Press PrtScr. Draw a zone.<br>It&rsquo;s saved, <span style="color:#8ea7ff">timestamped</span>.</div>
    <div style="font-size:19px;line-height:1.5;margin-top:22px;color:#b1a6b9">The quiet screenshot tool for Windows.<br>Free, open source, no telemetry.</div>
  </div>
  <div style="position:absolute;left:660px;top:96px;perspective:2200px">
    <div style="transform:rotateY(-9deg) rotateX(3deg);transform-origin:0 50%">
      ${shot('capture-light.png', { x: 0, y: 0, w: 860, style: 'position:relative;box-shadow:0 0 0 1px rgba(255,255,255,.10),0 40px 90px rgba(0,0,0,.6)' })}
    </div>
  </div>
  <script src="/ui/icons.js"></script><script>document.getElementById('mark').innerHTML=Icons.logo(88)</script>
  </body>`,
});

const browser = await launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
for (const j of jobs) {
  await page.setViewportSize({ width: j.w, height: j.h });
  PAGES[j.name] = `<!doctype html><html><head><meta charset="utf-8"><style>${CSS}</style></head>${j.html}</html>`;
  await page.goto(`${base}/job/${j.name}`);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.querySelectorAll('.shot')].map((d) => new Promise((r) => {
      const i = new Image(); i.onload = r; i.onerror = r; i.src = getComputedStyle(d).backgroundImage.slice(5, -2);
    })));
  });
  await page.waitForTimeout(200);
  const png = await page.screenshot();
  const webp = await page.evaluate(async ([b64, q]) => {
    const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    c.getContext('2d').drawImage(img, 0, 0);
    return c.toDataURL('image/webp', q).split(',')[1];
  }, [png.toString('base64'), 0.86]);
  fs.writeFileSync(path.join(OUT, `${j.name}.webp`), Buffer.from(webp, 'base64'));
}
await browser.close();
server.close();
console.log('composed', jobs.length, '->', OUT);
