// Close looks at the god hand in every pose, from several sides, with the clock stepped by hand: shots/hand.jpg.
// Usage: npm run handlook -- [pose …] [--view game,top,palm,thumb,close] [--size 420] [--god -1|1] [--power 1] [--out name]
import { writeFileSync } from 'node:fs';
import { openStage } from './stage.mjs';

const argv = process.argv.slice(2), opt = (k, d) => (argv.includes('--' + k) ? argv[argv.indexOf('--' + k) + 1] : d);
const names = argv.filter((a, i) => !a.startsWith('--') && !argv[i - 1]?.startsWith('--'));
const poses = names.length ? names : ['open', 'reach', 'point', 'grip', 'hold', 'stroke', 'slap', 'cup'], views = opt('view', 'game,top,palm,thumb').split(','), s = +opt('size', 420);
const { page, finish } = await openStage({ width: s, height: s, query: '&seed=42&q=high' });
try {
  await page.evaluate(({ god, power }) => {
    const hv = window.__hv, sim = hv.sim(), S = sim.S, R = hv.renderer, r = hv.rig, H = R.hand;
    sim.tick = () => {};
    S.t = 150 * 3 + 0.4 * 150;
    S.nature = god;
    if (power) Object.defineProperty(H, 'power', { set() { Object.getOwnPropertyDescriptor(Object.getPrototypeOf(H), 'power').set.call(H, 1); } });
    r.fx = S.start[0]; r.fz = S.start[1] + 6; r.yaw = 0; r.zoom = 0.1; r.apply();
    const upd = Object.getPrototypeOf(H).update, y = 7;
    let pose = 'open';
    H.update = (dt, time) => { upd.call(H, dt, time, r.camera.position.clone().set(r.fx, y, r.fz), 0, pose, 1.35, null); };
    window.__hand = (p, view) => {
      if (p !== pose) { pose = p; window.__settle(25, 40); }
      const cam = r.camera, apply = r.apply, [dx, dy, dz, d, lx = 0, ly = 0, lz = 0] = { game: [0.1, 0.85, 0.75, 2.6], top: [0, 1, 0.12, 2.5], palm: [-0.25, -0.9, 0.5, 2.5], thumb: [-1, 0.25, -0.35, 2.4], close: [-0.35, 0.8, -0.35, 1.25, -0.05, 0, -0.35], front: [0.3, 0.35, -1, 2.4], nails: [0.05, 0.75, -0.5, 0.85, -0.05, -0.05, -0.75] }[view];
      const n = Math.hypot(dx, dy, dz), place = () => {
        const cx = r.fx + lx, cy = y + ly, cz = r.fz - 0.12 + lz;
        cam.position.set(cx + (dx / n) * d, cy + (dy / n) * d, cz + (dz / n) * d); cam.up.set(0, view === 'top' ? 0 : 1, view === 'top' ? -1 : 0); cam.lookAt(cx, cy, cz);
        cam.near = 0.05; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      };
      r.apply = place; r.update = place;
      window.__step(16);
      r.apply = apply; delete r.update; cam.up.set(0, 1, 0);
      return document.getElementById('cv').toDataURL('image/jpeg', 0.92);
    };
  }, { god: +opt('god', 0), power: +opt('power', 0) });
  if (+opt('god', 0)) await page.evaluate(() => window.__settle(80, 80));
  for (let i = 0; i < 100 && (await page.evaluate(() => window.__hv.renderer.hand.root.children.length)) < 3; i++) await new Promise((r) => setTimeout(r, 50));
  const rows = [];
  for (const p of poses) for (const v of views) rows.push(await page.evaluate(([p, v]) => window.__hand(p, v), [p, v]));
  const url = await page.evaluate(async ({ rows, cols, s }) => {
    const out = document.createElement('canvas'), o = out.getContext('2d');
    out.width = s * cols; out.height = s * Math.ceil(rows.length / cols);
    for (let i = 0; i < rows.length; i++) { const im = new Image(); im.src = rows[i]; await im.decode(); o.drawImage(im, (i % cols) * s, Math.floor(i / cols) * s, s, s); }
    return out.toDataURL('image/jpeg', 0.9).split(',')[1];
  }, { rows, cols: +opt('cols', views.length), s });
  const f = `shots/${opt('out', 'hand')}.jpg`;
  writeFileSync(f, Buffer.from(url, 'base64'));
  console.log(`wrote ${f}`);
} finally {
  await finish();
}
