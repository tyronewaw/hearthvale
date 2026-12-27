// Generates the app icons (public/icons/*.png): a round hut (scripts/hut.webp, rendered from the
// game's own model by scripts/uiart.mjs) on a little green world. Usage: node scripts/icons.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
mkdirSync('public/icons', { recursive: true });
const hut = 'data:image/webp;base64,' + readFileSync('scripts/hut.webp').toString('base64');
const browser = await chromium.launch();
const page = await browser.newPage();
const out = await page.evaluate(async (hut) => {
  const img = new Image();
  img.src = hut;
  await img.decode();
  const art = (padded) => {
    const S = 1024, c = document.createElement('canvas'), x = c.getContext('2d');
    c.width = c.height = S;
    let g = x.createLinearGradient(0, 0, 0, S);
    g.addColorStop(0, '#3f7fc4');
    g.addColorStop(0.62, '#a9d6ee');
    x.fillStyle = g;
    x.fillRect(0, 0, S, S);
    // keep everything inside the safe zone of a maskable icon
    const k = padded ? 0.78 : 1;
    x.translate(S / 2, S / 2);
    x.scale(k, k);
    x.translate(-S / 2, -S / 2);
    g = x.createRadialGradient(420, 640, 60, 512, 1060, 560);
    g.addColorStop(0, '#a3cc5c');
    g.addColorStop(1, '#4b7f33');
    x.fillStyle = g;
    x.beginPath();
    x.arc(512, 1180, 640, 0, 7);
    x.fill();
    g = x.createRadialGradient(512, 800, 40, 512, 800, 400);
    g.addColorStop(0, 'rgba(30,45,15,0.6)');
    g.addColorStop(1, 'rgba(30,45,15,0)');
    x.save();
    x.translate(0, 560);
    x.scale(1, 0.3);
    x.fillStyle = g;
    x.fillRect(100, 380, 824, 840);
    x.restore();
    x.imageSmoothingQuality = 'high';
    x.drawImage(img, 92, 40, 840, 840);
    return c;
  };
  const sizes = { 'icon-192.png': [192, false], 'icon-512.png': [512, false], 'maskable-512.png': [512, true], 'apple-touch-icon.png': [180, false], 'favicon-32.png': [32, false] };
  const res = {};
  for (const [name, [n, padded]] of Object.entries(sizes)) {
    let c = art(padded), w = 1024;
    // halve until close, so small sizes stay crisp
    while (w > n) {
      const m = Math.max(n, w / 2), d = document.createElement('canvas'), y = d.getContext('2d');
      d.width = d.height = m;
      y.imageSmoothingQuality = 'high';
      y.drawImage(c, 0, 0, m, m);
      c = d;
      w = m;
    }
    res[name] = c.toDataURL('image/png').split(',')[1];
  }
  return res;
}, hut);
for (const [name, b64] of Object.entries(out)) writeFileSync(`public/icons/${name}`, Buffer.from(b64, 'base64'));
await browser.close();
console.log('icons:', Object.keys(out).join(', '));
