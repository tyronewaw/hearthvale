// A creature's model in the same rotations as its drawing, one under the other, to hold the model against the design.
// Usage: npm run turnaround -- monkey1 [monkey0 …] [--size 420] [--rows turn,face] [--moves stand@1,joy@2,yawn@2.6,hurt@0.8] [--no-sheet] [--tag x]  → shots/turn-<name>.jpg
//   The rotations are of the body at rest, as it was sculpted; the faces are the game's own.
//   The drawings are design/sheets/<name>.webp. Drawn on the test rack's page (rack.html), with its clock stepped by hand.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const require = createRequire(import.meta.url), { chromium } = require('playwright');
const argv = process.argv.slice(2), opt = (k, d) => (argv.includes('--' + k) ? argv[argv.indexOf('--' + k) + 1] : d);
const names = argv.filter((a, i) => !a.startsWith('--') && (!argv[i - 1]?.startsWith('--') || argv[i - 1] === '--no-sheet'));
const s = +opt('size', 420), rows = opt('rows', 'turn,face').split(','), faces = opt('moves', 'stand@1,joy@2,yawn@2.6,hurt@0.8').split(',');
mkdirSync('shots', { recursive: true });
const server = await createServer({ server: { port: 4900 + Math.floor(Math.random() * 700), hmr: false }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: s, height: Math.round(s * 1.22) } }), errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 1500)); });
page.on('pageerror', (e) => errors.push(e.stack));
await page.addInitScript(() => {
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (f) => (window.__hold ? 0 : raf(f));
});
try {
  await page.goto(`${server.resolvedUrls.local[0]}rack.html?bare&q=${opt('q', 'high')}#${names[0]}`);
  await page.waitForFunction(() => window.__rack?.ready(), null, { timeout: 60000, polling: 100 });
  for (const n of names) {
    await page.evaluate(([k, a]) => { __hold = false; __rack.cast(k, a); __rack.kick(); }, [n.slice(0, -1), +n.slice(-1)]);
    await page.waitForFunction(() => window.__rack.ready(), null, { timeout: 60000, polling: 100 });
    const shot = (move, t, yaw, zoom, pitch, rest) => page.evaluate(([move, t, yaw, zoom, pitch, rest]) => {
      __hold = true;
      __rack.set({ playing: false });
      if (window.__at !== move + t) { __rack.choose(move); __rack.seek(t); window.__at = move + t; }
      Object.assign(__rack.view, { yaw, own: true, zoom, pitch });
      __rack.look(0);
      const [st] = __rack.stands(), c = st.view.creature, cam = __rack.cam, sun = __rack.scene.children.find((o) => o.isDirectionalLight), at = sun.target.position;
      for (const o of __rack.scene.children) if (o === st.group || o.material?.isShadowMaterial) o.visible = false;
      if (rest) {
        // as it was sculpted, filling the picture (but a long tail as it carries it)
        for (const [name, up, x, y, z] of c.rig.bones) { const b = c.bone[name], u = c.rig.bones[up]; if (!/^tail\d/.test(name) || !c.bone.tail8) b.quaternion.identity(); b.position.set(x - (u?.[2] ?? 0), y - (u?.[3] ?? 0), z - (u?.[4] ?? 0)); }
        window.__at = null;
        const h = st.tall * 1.1, mid = st.y + st.tall * 0.52, d = Math.max(h, (st.tall * (c.bone.tail8 ? 1.4 : 0.98)) / cam.aspect) / 2 / Math.tan((cam.fov * Math.PI) / 360);
        cam.position.set(Math.sin(yaw) * d, mid + d * 0.03, Math.cos(yaw) * d);
        cam.lookAt(0, mid, 0);
        cam.updateMatrixWorld();
      }
      // lit from over your shoulder, whichever side you are on
      const [dx, dz] = [sun.position.x - at.x, sun.position.z - at.z], far = Math.hypot(dx, dz), to = yaw - 0.7;
      sun.position.x = at.x + Math.sin(to) * far; sun.position.z = at.z + Math.cos(to) * far;
      if (st.hand) st.hand.root.visible = move === 'joy';
      __rack.scene.background = null;
      __rack.gl.setClearColor(0xf3e9d5, 1);
      __rack.draw();
      return document.getElementById('cv').toDataURL('image/jpeg', 0.93);
    }, [move, t, yaw, zoom, pitch, rest]);
    const out = [], h = Math.round(s * 1.22);
    await page.evaluate(() => { window.__at = null; });
    if (rows.includes('turn')) { const row = []; for (const yaw of [0, 0.7, 1.57, 2.45, 3.14]) row.push(await shot('stand', 1, yaw, 0, 0.04, true)); out.push([h, row]); }
    if (rows.includes('face')) { const row = []; for (const f of faces) { const [m, t] = f.split('@'); row.push(await shot(m, +t, m === 'yawn' ? 0.9 : 0.2, +opt('zoom', 0.62), 0.02)); } out.push([h, row]); }
    const drawn = `design/sheets/${n}.webp`, art = !argv.includes('--no-sheet') && existsSync(drawn) ? 'data:image/webp;base64,' + readFileSync(drawn).toString('base64') : null;
    writeFileSync(`shots/turn-${n}${opt('tag', '')}.jpg`, Buffer.from(await page.evaluate(async ([out, art, s]) => {
      const load = async (src) => { const im = new Image(); im.src = src; await im.decode(); return im; };
      const wide = s * Math.max(...out.map(([, r]) => r.length)), im = art && await load(art), top = im ? Math.round((wide * im.height) / im.width) : 0;
      const c = document.createElement('canvas'), x = c.getContext('2d');
      c.width = wide; c.height = top + out.reduce((a, [h]) => a + h, 0);
      x.fillStyle = '#f3e9d5'; x.fillRect(0, 0, c.width, c.height);
      if (im) x.drawImage(im, 0, 0, wide, top);
      let y = top;
      for (const [h, row] of out) { for (const [i, d] of row.entries()) x.drawImage(await load(d), i * s + (wide - row.length * s) / 2, y); y += h; }
      return c.toDataURL('image/jpeg', 0.9).split(',')[1];
    }, [out, art, s]), 'base64'));
    console.log(`wrote shots/turn-${n}${opt('tag', '')}.jpg`);
  }
} finally {
  await browser.close();
  await server.close();
  if (errors.length) { console.error([...new Set(errors)].slice(0, 6).join('\n')); process.exitCode = 1; }
}
