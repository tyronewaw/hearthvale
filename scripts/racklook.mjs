// The creature test rack (rack.html), filmed with its clock stepped by hand.
// Usage: npm run racklook -- monkey1 [sheep3 …]            contact sheet of every movement → shots/rack-<name>.jpg (3 = all three ages)
//   [--moves eat,plant] [--frames 8] [--size 300] [--show skin|bones] [--nature 1] [--light Night] [--yaw 1.2] [--zoom 0.6] [--from 0.8 --gap 0.1] [--cols 6] [--tag x]
//   [--layers 4] coats this many shells deep, to go faster
//   --film out.mp4 [--fps 24] [--width 1280 --height 720]   a film of them all, each with its name (needs ffmpeg)
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const require = createRequire(import.meta.url), { chromium } = require('playwright');
const argv = process.argv.slice(2), opt = (k, d) => (argv.includes('--' + k) ? argv[argv.indexOf('--' + k) + 1] : d);
const names = argv.filter((a, i) => !a.startsWith('--') && !argv[i - 1]?.startsWith('--'));
const film = opt('film'), only = opt('moves')?.split(','), frames = +opt('frames', 8), size = +opt('size', 300), fps = +opt('fps', 24), W = film ? +opt('width', 1280) : size, H = film ? +opt('height', 720) : size;
mkdirSync('shots', { recursive: true });
const server = await createServer({ server: { port: 4900 + Math.floor(Math.random() * 700), hmr: false }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: W, height: H } }), errors = [];
page.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !/GPU stall/.test(m.text())) errors.push(m.text().slice(0, 2000)); });
page.on('pageerror', (e) => errors.push(e.stack));
await page.addInitScript(() => {
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (f) => (window.__hold ? 0 : raf(f));
});
try {
  await page.goto(`${server.resolvedUrls.local[0]}rack.html?bare&q=${opt('q', 'high')}${opt('layers') ? `&layers=${opt('layers')}` : ''}#${names[0]}`);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() => window.__rack?.ready(), null, { timeout: 60000, polling: 100 });
  await page.evaluate((o) => {
    __hold = true;
    __rack.set({ playing: false, ...o.set });
    /** One frame of the film, as a JPEG: `fade` of the caption 0..1. */
    window.__shot = (t, W, H, title) => {
      __rack.seek(t);
      if (o.yaw !== null) Object.assign(__rack.view, { yaw: o.yaw, own: true });
      __rack.view.zoom = o.zoom;
      __rack.look(0);
      __rack.draw();
      const c = (window.__c ??= document.createElement('canvas')), x = c.getContext('2d');
      if (c.width !== W || c.height !== H) [c.width, c.height] = [W, H];
      x.drawImage(document.getElementById('cv'), 0, 0, W, H);
      if (title) {
        const s = H / 720;
        x.textBaseline = 'alphabetic';
        x.shadowColor = 'rgba(12,18,38,.55)';
        x.shadowBlur = 8 * s;
        x.fillStyle = '#fff8e8';
        x.font = `600 ${40 * s}px Grenze`;
        x.fillText(title[0], 44 * s, H - 66 * s);
        x.font = `400 ${23 * s}px 'Alegreya Sans'`;
        x.fillText(title[1], 44 * s, H - 34 * s);
        x.textAlign = 'right';
        x.font = `600 ${27 * s}px Grenze`;
        x.fillText(title[2], W - 44 * s, H - 34 * s);
        x.textAlign = 'left';
        x.shadowBlur = 0;
      }
      return c.toDataURL('image/jpeg', 0.92).split(',')[1];
    };
  }, { set: { show: opt('show'), light: opt('light'), nature: opt('nature') === undefined ? undefined : +opt('nature') }, yaw: opt('yaw') ? +opt('yaw') : null, zoom: +opt('zoom', 0) });
  const ff = film && spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-crf', '19', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', film], { stdio: ['pipe', 'inherit', 'inherit'] });
  for (const n of names) {
    const kind = n.slice(0, -1), age = +n.slice(-1);
    await page.evaluate(([k, a]) => { __hold = false; __rack.cast(k, a); __rack.kick(); }, [kind, age]);
    await page.waitForFunction(() => window.__rack.ready(), null, { timeout: 60000, polling: 100 });
    await page.evaluate(() => { __hold = true; __rack.set({ playing: false }); });
    const moves = (await page.evaluate(() => __rack.moves())).filter((m) => !only || only.includes(m.id)), rows = [], who = `${{ sheep: 'Sheep', monkey: 'Monkey', chicken: 'Chicken' }[kind]}, ${['baby', 'young', 'grand', 'baby, young and grand'][age]}`;
    for (const m of moves) {
      await page.evaluate((id) => __rack.choose(id), m.id);
      if (film) {
        for (let i = 0; i < Math.round(m.secs * fps); i++) {
          const jpg = Buffer.from(await page.evaluate(([t, W, H, T]) => __shot(t, W, H, T), [i / fps, W, H, [m.name, m.about, who]]), 'base64');
          if (!ff.stdin.write(jpg)) await new Promise((f) => ff.stdin.once('drain', f));
        }
        console.log(`${n} ${m.id}`);
      } else {
        const from = opt('from'), gap = +opt('gap', 0), row = [];
        for (let i = 0; i < frames; i++) row.push(await page.evaluate(([t, W, H]) => __shot(t, W, H), [gap ? +(from ?? 0.8) + i * gap : ((i + 0.5) / frames) * m.secs, W, H]));
        rows.push([m.id, row]);
      }
    }
    if (!film) {
      writeFileSync(`shots/rack-${n}${opt('tag', '')}.jpg`, Buffer.from(await page.evaluate(async ([rows, s, cols]) => {
        const c = document.createElement('canvas'), x = c.getContext('2d');
        const wide = Math.min(cols, rows[0][1].length), deep = Math.ceil(rows[0][1].length / wide);
        [c.width, c.height] = [s * wide, s * rows.length * deep];
        for (const [j, [id, row]] of rows.entries()) {
          for (const [i, d] of row.entries()) { const im = new Image(); im.src = 'data:image/jpeg;base64,' + d; await im.decode(); x.drawImage(im, (i % wide) * s, (j * deep + Math.floor(i / wide)) * s); }
          x.fillStyle = '#fff'; x.strokeStyle = '#123'; x.lineWidth = 4; x.font = 'bold 20px sans-serif'; x.strokeText(id, 8, j * deep * s + 24); x.fillText(id, 8, j * deep * s + 24);
        }
        return c.toDataURL('image/jpeg', 0.88).split(',')[1];
      }, [rows, size, +opt('cols', 99)]), 'base64'));
      console.log(`wrote shots/rack-${n}${opt('tag', '')}.jpg`);
    }
  }
  if (ff) {
    ff.stdin.end();
    await new Promise((f) => ff.on('close', f));
    console.log(`wrote ${film}`);
  }
} finally {
  await browser.close();
  await server.close();
  if (errors.length) {
    console.error([...new Set(errors)].slice(0, 6).join('\n'));
    process.exitCode = 1;
  }
}
