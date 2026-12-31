// The game in headless Chromium with its clock stepped by hand (window.__step(ms) runs one frame),
// for screenshots that are exact, repeatable and quick even in software GL.
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const require = createRequire(import.meta.url);

/** Open the game from source (with `save`, in the village of that save file; `sandbox: false` for a game with costs). Returns the page, the errors it logs, and `finish()`, which closes everything and exits 1 on errors. */
export async function openStage({ width = 1280, height = 800, scale = 1, query = '&seed=42&q=high', save = null, init = null, sandbox = true, port = 4190 + Math.floor(Math.random() * 700) } = {}) {
  const { chromium } = require('playwright');
  mkdirSync('shots', { recursive: true });
  const server = await createServer({ server: { port, strictPort: true, hmr: false, fs: { strict: false } }, logLevel: 'error' });
  await server.listen();
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const errors = [];
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale });
  page.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !/GPU stall/.test(m.text())) errors.push(m.text().slice(0, 3000)); });
  page.on('pageerror', (e) => errors.push(e.message));
  if (init) await page.addInitScript(init);
  await page.addInitScript(() => {
    let q = [], now = 1000;
    window.requestAnimationFrame = (f) => q.push(f);
    performance.now = () => now;
    // (events keep the same time, or a mouse that has rested for a second of this clock seems to be still swinging)
    Object.defineProperty(Event.prototype, 'timeStamp', { get: () => now });
    window.__step = (ms = 33.3) => { now += ms; const r = q; q = []; for (const f of r) f(now); };
    /** Run frames without drawing them, so motion settles quickly. */
    window.__settle = (n = 40, ms = 50) => {
      const gl = window.__hv.renderer.gl, draw = gl.render;
      gl.render = () => {};
      for (let i = 0; i < n; i++) window.__step(ms);
      gl.render = draw;
    };
  });
  if (save) await page.addInitScript((s) => localStorage.setItem('hearthvale-v3', s), readFileSync(save, 'utf8'));
  await page.goto(`http://localhost:${port}/?nohelp${sandbox ? '&sandbox' : ''}&nopet${save ? '' : '&fresh'}&nosave${save ? query.replace(/&seed=\d+/, '') : query}`);
  await page.waitForFunction(() => window.__hv?.sim, null, { timeout: 60000, polling: 100 });
  // (nothing is drawn until everything has been drawn once behind the loading screen)
  await page.evaluate(() => window.__step(1)); // (the first frame is what sets it all going)
  await page.waitForFunction(() => window.__hv.ready, null, { timeout: 120000, polling: 100 });
  const finish = async () => {
    await browser.close();
    await server.close();
    if (errors.length) {
      console.error([...new Set(errors)].slice(0, 8).join('\n'));
      process.exit(1);
    }
  };
  return { page, errors, finish };
}
