// Renders the pictures the menus use (work buildings and pet portraits) from the game's own 3D
// models, on a transparent background, into src/assets/ui/*.webp, and the hut on the app icon into scripts/hut.webp. Run it after changing a model.
// Usage: node scripts/uiart.mjs [--size 256] [--only farm,sheep]
import { mkdirSync, writeFileSync } from 'node:fs';
import { openStage } from './stage.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const size = Number(arg('--size', 256)), only = arg('--only', '').split(',').filter(Boolean);
const ITEMS = [
  ...['hearth', 'farm', 'lumber', 'fish', 'shrine', 'nursery', 'pen'].map((k) => ({ name: k, struct: k })),
  // (small ones stand on one tile; `tier` is the god who can have them)
  ...[['well', 0, 1], ['spike', 0, 1], ['baths', 1, 2], ['pit', -1, 2]].map(([k, tier, sz]) => ({ name: k, struct: k, tier, sz, turn: 0 })),
  // (each growth stage has its own look: 0 baby, 1 young, 2 grand; the menus use 1)
  ...['sheep', 'monkey', 'chicken'].flatMap((k) => [0, 1, 2].map((stage) => ({ name: stage === 1 ? k : k + stage, pet: k, stage }))),
  { name: 'home', home: 2 },
  { name: 'hut', home: 3, size: 512 }, // for the app icon (scripts/icons.mjs)
  { name: 'road', road: true }, // (last: it flattens the planet)
].filter((i) => !only.length || only.includes(i.name));
const { page, finish } = await openStage({ width: 480, height: 480 });
try {
  const pics = await page.evaluate(async ({ items, size: std }) => {
    const hv = window.__hv, R = hv.renderer, sim = hv.sim(), S = sim.S, [sx, sy] = S.start, scene = R.scene, gl = R.gl, cam = hv.rig.camera, r = hv.rig, out = {};
    const T = await import('/node_modules/.vite/deps/three.js').catch(() => import('/node_modules/three/build/three.module.js'));
    sim.tick = () => {};
    S.vills = [];
    S.homes = [];
    const parts = (o, d = 0, seen = new Set()) => {
      if (!o || typeof o !== 'object' || seen.has(o) || d > 4) return seen;
      seen.add(o);
      if (!o.isObject3D) for (const v of Object.values(o)) if (v && typeof v === 'object' && !ArrayBuffer.isView(v)) parts(v, d + 1, seen);
      return seen;
    };
    const big = 1024, rt = new T.WebGLRenderTarget(big, big, { type: T.FloatType, samples: 4 });
    for (const it of items) {
      const size = it.size ?? std;
      if (it.road) {
        // a piece of paving cut from the ground itself, seen from above, with soft edges
        S.homes = []; S.structs = []; S.tree.fill(0); S.rock.fill(0); S.flower.fill(0); S.bush?.fill(0); S.h.fill(2); S.t = 4.42 * 150;
        const all = []; for (let i = 0; i < window.__hv.N ** 2; i++) all.push(i);
        sim.emit({ k: 'terrain', tiles: all }); sim.emit({ k: 'flora', tiles: all });
        const L = []; for (let i = 0; i <= 40; i++) L.push([sx - 5 + i * 0.25, sy + 0.5 + Math.sin(i / 6.2) * 0.75]);
        for (const t of [...sim.bmap.keys()]) sim.bmap[t] = null; console.log('road', sim.road(L));
        r.fx = sx; r.fz = sy + 0.5; r.yaw = r.yawTo = 0.5; r.zoom = r.zoomTo = 0; r.apply();
        window.__settle(80, 80);
        const g = r.fy, apply = r.apply;
        r.apply = r.update = () => { cam.position.set(sx + 1.1, g + 2.6, sy + 0.5 + 2.2); cam.lookAt(sx, g, sy + 0.4); cam.updateMatrixWorld(); };
        window.__step(16);
        const cv = document.createElement('canvas'), src = gl.domElement;
        cv.width = cv.height = size;
        const c2 = cv.getContext('2d'), s = Math.min(src.width, src.height) * 0.8;
        c2.drawImage(src, (src.width - s) / 2, (src.height - s) / 2, s, s, 0, 0, size, size);
        const im = c2.getImageData(0, 0, size, size);
        for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
          const u = (i / size) * 2 - 1, v = (j / size) * 2 - 1, a = Math.atan2(v, u), e = Math.hypot(u, v * 1.18) + 0.03 * Math.sin(a * 7) + 0.02 * Math.sin(a * 17 + 1);
          im.data[(j * size + i) * 4 + 3] = 255 * Math.max(0, Math.min(1, (0.93 - e) / 0.05));
        }
        c2.putImageData(im, 0, 0);
        out[it.name] = cv.toDataURL('image/webp', 0.9).split(',')[1];
        r.apply = apply;
        delete r.update;
        continue;
      }
      S.t = 3 * 150 + 0.4 * 150;
      S.homes = it.home ? [{ kind: 'home', id: 900001, x: sx, y: sy, pop: 2, tb: 1, lv: it.home, tribe: 0, bel: 0 }] : [];
      S.structs = it.struct ? [{ kind: 'struct', id: 900000, x: sx, y: sy, fert: 0, k: it.struct, prog: 1, tribe: 0, sz: it.sz ?? 2, ...(it.turn === undefined ? {} : { turn: it.turn }) }] : [];
      S.tier = it.tier ?? 0;
      R.buildings.of = null; // (its god's gifts are there at once)
      let x = sx + 1, y = sy + 1;
      if (!it.struct || it.sz === 1) { x = sx + 0.5; y = sy + 0.5; }
      if (it.pet) {
        sim.choosePet(it.pet, it.pet, x, y);
        const P = S.pet;
        P.x = P.px = x; P.y = P.py = y; P.xp = [0, 91, 280][it.stage]; P.stage = it.stage; P.face = Math.PI / 2 + (it.pet === 'monkey' ? [0.25, 0.45, 0.45][it.stage] : -0.5); // (a monkey is turned so that its tail shows)
        Object.assign(P, { calm: 99 }); P.need = { food: 100, energy: 100, fun: 100 };
      }
      r.fx = x; r.fz = y; r.yaw = 0; r.zoom = 0; r.apply();
      if (it.pet) { R.pet.calm = true; for (let i = 0; i < 200 && !R.pet.ready(it.pet, it.stage); i++) { window.__settle(1); await new Promise((f) => setTimeout(f, 30)); } }
      window.__settle(it.home ? 70 : 40);
      const sc = it.pet ? [1, 1.9, 3][it.stage] : 1, g = it.pet ? R.pet.centre.y - R.pet.creature.rig.top * sc * 0.5 : r.fy, apply = r.apply;
      const [d, up, look] = it.pet ? [2.2, 0.8, 0.5].map((v) => v * sc) : it.home ? [3.1, 1.25, 0.68] : [3.4, 2.5, 0.42];
      r.apply = r.update = () => { cam.position.set(x + (it.pet ? 0 : d * 0.55), g + up, y + d); cam.lookAt(x, g + look, y); cam.updateMatrixWorld(); };
      window.__step(16);
      r.apply = apply;
      delete r.update;
      // hair written as coverage would leave the picture see-through
      if (it.pet) R.pet.creature.root.traverse((o) => { if (o.material?.alphaToCoverage) { o.material.alphaToCoverage = false; o.material.needsUpdate = true; } });
      // draw only the model, over nothing
      const keep = parts(it.pet ? R.pet : R.buildings), was = scene.children.map((c) => c.visible);
      scene.children.forEach((c) => { if (!c.isLight && !keep.has(c)) c.visible = false; });
      const bg = scene.background, fog = [scene.fog.near, scene.fog.far];
      scene.background = null;
      scene.fog.near = 1e5; scene.fog.far = 2e5;
      gl.setClearColor(0, 0);
      gl.setRenderTarget(rt);
      gl.clear();
      gl.render(scene, cam);
      const px = new Float32Array(big * big * 4);
      gl.readRenderTargetPixels(rt, 0, 0, big, big, px);
      gl.setRenderTarget(null);
      scene.background = bg;
      [scene.fog.near, scene.fog.far] = fog;
      scene.children.forEach((c, i) => { c.visible = was[i]; });
      // crop to what was drawn, average down, and tone it like the game does
      let x0 = big, x1 = 0, y0 = big, y1 = 0;
      for (let j = 0; j < big; j++) for (let i = 0; i < big; i++) if (px[(j * big + i) * 4 + 3] > 0.3) { x0 = Math.min(x0, i); x1 = Math.max(x1, i); y0 = Math.min(y0, j); y1 = Math.max(y1, j); }
      const side = Math.max(x1 - x0, y1 - y0) * 1.04, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, k = side / size, cv = document.createElement('canvas');
      cv.width = cv.height = size;
      const c2 = cv.getContext('2d'), im = c2.createImageData(size, size);
      const srgb = (v) => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(Math.min(1, v), 1 / 2.4) - 0.055);
      for (let j = 0; j < size; j++)
        for (let i = 0; i < size; i++) {
          const s = [0, 0, 0, 0], n = Math.max(2, Math.ceil(k));
          for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) {
            const u = Math.floor(cx - side / 2 + (i + (a + 0.5) / n) * k), v = Math.floor(cy + side / 2 - (j + (b + 0.5) / n) * k);
            if (u < 0 || v < 0 || u >= big || v >= big) continue;
            const o = (v * big + u) * 4, al = Math.min(1, Math.max(0, px[o + 3]));
            for (let q = 0; q < 3; q++) s[q] += Math.min(1.5, px[o + q]);
            s[3] += al;
          }
          const al = s[3] / (n * n), o = (j * size + i) * 4;
          if (al < 0.01) continue;
          for (let q = 0; q < 3; q++) im.data[o + q] = srgb(Math.min(1, (s[q] / s[3]) * 1.12));
          im.data[o + 3] = al * 255;
        }
      c2.putImageData(im, 0, 0);
      out[it.name] = cv.toDataURL('image/webp', 0.9).split(',')[1];
      if (it.pet) S.pet = null;
    }
    return out;
  }, { items: ITEMS, size });
  mkdirSync('src/assets/ui', { recursive: true });
  for (const [n, b] of Object.entries(pics)) writeFileSync(n === 'hut' ? 'scripts/hut.webp' : `src/assets/ui/${n}.webp`, Buffer.from(b, 'base64'));
} finally {
  await finish();
}
console.log('wrote', ITEMS.map((i) => i.name).join(', '));
