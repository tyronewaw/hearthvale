// Plays the game with a real mouse while the clock is stepped by hand, and photographs what the hand does:
// stroking and slapping the pet, the leash, pulling up a tree, carrying, armfuls from the store, blessings held, poured and thrown.
// Usage: npm run playlook -- [scene …] [--scale 1] [--pet monkey] [--stage 1] [--size 1280x800] [--ui]
import { writeFileSync } from 'node:fs';
import { openStage } from './stage.mjs';

const argv = process.argv.slice(2), opts = {}, names = [];
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--ui' || argv[i] === '--debug') opts[argv[i].slice(2)] = true;
  else if (argv[i].startsWith('--')) opts[argv[i].slice(2)] = argv[++i];
  else names.push(argv[i]);
}
const [w, h] = (opts.size ?? '1280x800').split('x').map(Number);
const { page, finish } = await openStage({ width: w, height: h, scale: Number(opts.scale) || 1, query: `&seed=${opts.seed ?? 42}&q=${opts.q ?? 'high'}` });
const settle = (n, ms = 33) => page.evaluate(([n, ms]) => window.__settle(n, ms), [n, ms]);
const shot = async (name) => {
  const url = await page.evaluate(() => { window.__step(33); return document.getElementById('cv').toDataURL('image/jpeg', 0.92); });
  if (opts.ui) await page.screenshot({ path: `shots/play-${name}.jpg`, type: 'jpeg', quality: 90 });
  else writeFileSync(`shots/play-${name}.jpg`, Buffer.from(url.split(',')[1], 'base64'));
  console.log(name, opts.debug ? await page.evaluate(() => { const hv = window.__hv, S = hv.sim().S, P = S.pet, r = hv.rig, f = (v) => +v.toFixed(1), pv = hv.renderer.pet; return JSON.stringify({ P: [P.x, P.y].map(f), act: P.act, px: [P.px, P.py].map(f), focus: [r.fx, r.fz].map(f), zoom: f(r.zoom), cam: r.camera.position.toArray().map(f), pet: [pv.centre.x, pv.centre.y, pv.centre.z].map(f), head: pv.headAt.toArray().map(f), start: S.start }); }) : '');
};
/** Screen point of a torus place, `up` above the ground. */
const at = (x, z, up = 0) => page.evaluate(([x, z, up]) => {
  const hv = window.__hv, r = hv.rig, c = r.camera, N = 128, wd = (a, b) => ((((b - a) % N) + N * 1.5) % N) - N / 2, wx = r.fx + wd(r.fx, x), wz = r.fz + wd(r.fz, z);
  const V = r.camera.position.clone(), H = hv.groundAt(x, z);
  V.set(wx, H + up - hv.bendDrop(wx, wz), wz).project(c);
  return { x: ((V.x + 1) / 2) * innerWidth, y: ((1 - V.y) / 2) * innerHeight };
}, [x, z, up]);
const move = async (p) => { await page.mouse.move(p.x, p.y); };
const look = (x, z, zoom, yaw) => page.evaluate(([x, z, zoom, yaw]) => { const r = window.__hv.rig; r.still(); r.fx = x; r.fz = z; r.zoom = zoom; r.yaw = yaw; r.apply(); window.__settle(12); }, [x, z, zoom, yaw]);

const [sx, sy] = await page.evaluate(({ grow, kind, stage, tod }) => {
  const hv = window.__hv, sim = hv.sim(), S = sim.S;
  S.t = 45;
  hv.ff(150 * 2);
  S.wood = 160; S.food = 200;
  hv.ff(grow);
  sim.choosePet(kind, 'Pip', S.start[0] + 4, S.start[1] - 3);
  S.pet.xp = [0, 60, 200][stage];
  S.t = Math.floor(S.t / 150) * 150 + tod * 150;
  sim.drain();
  return S.start;
}, { grow: 90, kind: opts.pet ?? 'monkey', stage: Number(opts.stage ?? 1), tod: Number(opts.tod ?? 0.42) });
await page.evaluate((ui) => { if (!ui) for (const e of document.querySelectorAll('body > *:not(canvas)')) e.style.visibility = 'hidden'; }, !!opts.ui);
await settle(20);
for (let i = 0; i < 200 && !(await page.evaluate(([k, s]) => window.__hv.renderer.pet.ready(k, s) && window.__hv.physicsReady(), [opts.pet ?? 'monkey', Number(opts.stage ?? 1)])); i++) await new Promise((r) => setTimeout(r, 100));
await settle(4);

/** Put the pet on open ground near the Hearth and hold it there, doing `act`. */
const petAt = (act = null) => page.evaluate((act) => {
  const hv = window.__hv, S = hv.sim().S, P = S.pet;
  P.act = act ? { id: act, ph: 'do', t: 9, tx: P.x, ty: P.y, tile: [0, 0], go: 0 } : null;
  P.need = { food: 90, energy: 90, fun: 90 };
  return { x: P.x, z: P.y };
}, act);
const petOn = () => page.evaluate(() => { const c = window.__hv.renderer.pet.headAt, v = c.clone(); v.y -= window.__hv.bendDrop(v.x, v.z); v.project(window.__hv.rig.camera); return { x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight }; });

const SCENES = {
  async stroke() {
    const P = await petAt('dance');
    await look(P.x, P.z, 0.03, 0.5);
    await settle(6);
    let p = await petOn();
    await move({ x: p.x, y: p.y - 4 });
    await settle(8);
    await shot('hover');
    await page.mouse.down();
    for (let i = 0; i < 26; i++) { p = await petOn(); await move({ x: p.x + Math.sin(i * 0.9) * 26, y: p.y + 6 + Math.cos(i * 0.9) * 10 }); await settle(2); }
    await shot('stroke');
    await page.mouse.up();
    await settle(9);
    await shot('stroked');
  },
  async slap() {
    const P = await petAt('mischief');
    await look(P.x, P.z, 0.03, 0.5);
    const p = await petOn();
    await move(p);
    await settle(5);
    await page.mouse.click(p.x, p.y, { button: 'right' });
    await settle(5);
    await shot('slap0');
    await settle(5);
    await shot('slap');
  },
  async leash() {
    const P = await petAt();
    await page.evaluate(() => window.__hv.sim().setLeash('follow'));
    await look(P.x, P.z, 0.12, 0.5);
    await move(await at(P.x + 4, P.z + 1));
    await settle(70);
    await shot('leash');
    await page.evaluate(() => window.__hv.sim().setLeash('stay'));
    await settle(30);
    await shot('stake');
    await page.evaluate(() => window.__hv.sim().setLeash('free'));
  },
  async tree() {
    const t = await page.evaluate(() => {
      const S = window.__hv.sim().S; let b = null, d = 1e9;
      S.tree.forEach((k, i) => { const x = (i % 128) + 0.5, z = ((i / 128) | 0) + 0.5, e = Math.hypot(x - S.start[0], z - S.start[1]); if (k && e > 3 && e < d) { d = e; b = { x, z }; } });
      return b;
    });
    await look(t.x, t.z, 0.08, 0.7);
    const p = await at(t.x, t.z, 0.65);
    await move(p);
    await settle(8);
    await page.mouse.down();
    await settle(3, 40);
    await shot('tug');
    await settle(5, 40);
    await shot('uproot');
    for (let i = 1; i <= 12; i++) { await move({ x: p.x + i * 16, y: p.y - i * 5 }); await settle(1); }
    await shot('swing');
    await settle(40);
    await shot('carry');
    for (let i = 1; i <= 6; i++) { await move({ x: p.x + 192 - i * 45, y: p.y - 60 - i * 10 }); await settle(1); }
    await page.mouse.up();
    await settle(6);
    await shot('flying');
    await settle(60);
  },
  async store() {
    await look(sx + 1, sy + 1.6, 0.1, 0);
    await move({ x: 10, y: h - 10 });
    await settle(8);
    await shot('piles');
    const s = await page.evaluate(() => window.__hv.stores());
    for (const o of s) {
      const p = await at(o.x, o.y, 0.15);
      await move(p);
      await settle(4);
      await page.mouse.down();
      for (let i = 1; i < 14; i++) { await move({ x: p.x + (640 - p.x) * i / 14, y: p.y - i * 8 }); await settle(1); }
      await settle(12);
      await shot('scoop-' + o.k);
      await page.mouse.up();
      await settle(30);
    }
  },
  async miracles() {
    await look(sx + 3, sy + 9, 0.12, 0.7);
    for (const id of ['bloom', 'flat', 'rain', 'isle', 'fest']) {
      await page.evaluate((id) => window.__hv.setTool(id), id);
      await move({ x: w * 0.5, y: h * 0.55 });
      await settle(24);
      await shot('orb-' + id);
    }
    await page.evaluate(() => window.__hv.setTool('bloom'));
    await settle(20);
    await page.mouse.down();
    await settle(3);
    await page.mouse.up();
    await settle(7);
    await shot('pour');
    await settle(40);
    await page.evaluate(() => window.__hv.setTool('rain'));
    await move({ x: w * 0.3, y: h * 0.7 });
    await settle(24);
    await page.mouse.down();
    for (let i = 1; i <= 7; i++) { await move({ x: w * 0.3 + i * 40, y: h * 0.7 - i * 22 }); await settle(1); }
    await page.mouse.up();
    await settle(9);
    await shot('thrown');
    for (let i = 0; i < 60; i++) { await settle(1); if (await page.evaluate(() => window.__hv.sim().S.rains.length)) break; }
    await settle(4);
    await shot('burst');
    await page.evaluate(() => window.__hv.setTool('hand'));
  },
  async nature() {
    await look(sx + 1, sy + 9, 0.06, 0.7);
    for (const n of [-1, 0, 1]) {
      await page.evaluate((n) => { window.__hv.sim().S.nature = n; }, n);
      await move({ x: w * 0.5, y: h * 0.5 });
      await settle(200);
      await shot('god' + n);
    }
  },
};
try {
  for (const n of names.length ? names : Object.keys(SCENES)) await SCENES[n]();
} finally {
  await finish();
}
