// Renders every building (seven sizes of home, the work buildings, a building site at several
// stages, and the Red tribe's homes, hearth and shrine) into one sheet, shots/buildings.jpg, for reviewing building art.
// Usage: npm run buildshots [-- --size 420] [--only 'Hut,Farm'] [--cols 3] [--yaw 0.5] [--near 0.6] [--up 1.25] [--night] [--same] [--grow 2 [--red]] [--site lumber [--red]] [--lod 1|2] [--nature [--gods -1,1]]
// --same draws every home from the same distance, to compare their sizes; --grow shows a home of that size (0..5) turning into the next, --site a work building going up.
import { writeFileSync } from 'node:fs';
import { openStage } from './stage.mjs';

const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; }, size = Number(arg('--size', 340)), only = arg('--only', '');
const ITEMS = [
  ...[0, 1, 2, 3, 4, 5, 6].map((lv) => ({ label: ['Tiny tent', 'Tepee', 'Small hut', 'Medium hut', 'Large house', 'Longhouse', 'Great lodge'][lv], home: { lv, tribe: 0, bel: 0 } })),
  ...['hearth', 'farm', 'lumber', 'fish', 'shrine', 'nursery', 'pen'].map((k) => ({ label: k[0].toUpperCase() + k.slice(1), struct: { k, prog: 1, tribe: 0, sz: 2 } })),
  // (those that are for one tile, and those that only a kind or a cruel god is given)
  ...[['well', 1, 0], ['spike', 1, 0], ['baths', 2, 1], ['pit', 2, -1]].map(([k, sz, tier]) => ({ label: k[0].toUpperCase() + k.slice(1), tier, struct: { k, prog: 1, tribe: 0, sz } })),
  { label: 'Baths dry', tier: 0, struct: { k: 'baths', prog: 1, tribe: 0, sz: 2 } },
  { label: 'Pit boarded', tier: 0, struct: { k: 'pit', prog: 1, tribe: 0, sz: 2 } },
  ...[0.1, 0.4, 0.6, 0.75, 0.9].map((p) => ({ label: `Site ${Math.round(p * 100)}%`, struct: { k: 'farm', prog: p, tribe: 0, sz: 2 } })),
  { label: 'Totem', totem: true },
  ...[0, 1, 2, 3, 4, 5, 6].map((lv) => ({ label: `Red ${['windbreak', 'tent', 'hut', 'pair', 'terrace', 'row', 'great house'][lv]}`, home: { lv, tribe: 1, bel: 0, clay: true } })),
  { label: 'Red terrace, half won', home: { lv: 4, tribe: 1, bel: 50, clay: true } },
  { label: 'Red hearth', struct: { k: 'hearth', prog: 1, tribe: 1, sz: 2, clay: true } },
  { label: 'Red shrine', struct: { k: 'shrine', prog: 1, tribe: 1, sz: 2, clay: true } },
].filter((i) => !only || only.split(',').includes(i.label));
// --nature: our Hearth under gods from the cruellest to the kindest
if (process.argv.includes('--nature')) ITEMS.splice(0, 99, ...(arg('--gods', '-1,-0.7,-0.35,0.35,0.7,1')).split(',').map((n) => ({ label: `nature ${n}`, nature: +n, struct: { k: 'hearth', prog: 1, tribe: 0, sz: 2 } })));
const grow = arg('--grow'), red = process.argv.includes('--red');
if (grow) ITEMS.splice(0, 99, ...[0.06, 0.2, 0.42, 0.55, 0.7, 0.9].map((up) => ({ label: `${Math.round(up * 100)}%`, home: { lv: +grow, up, tribe: +red, bel: 0, clay: red } })));
const site = arg('--site');
if (site) ITEMS.splice(0, 99, ...[0.1, 0.3, 0.5, 0.68, 0.82, 0.95].map((prog) => ({ label: `${site} ${Math.round(prog * 100)}%`, struct: { k: site, prog, tribe: +red, sz: ['well', 'spike'].includes(site) ? 1 : 2, clay: red } })));
const { page, finish } = await openStage({ width: size, height: size });
await page.evaluate(() => window.__step(16));
await page.waitForFunction(() => window.__hv.ready, null, { timeout: 60000, polling: 100 }); // nothing is drawn before that
try {
  const sheet = await page.evaluate(async ({ items, same, s, cols, night, yaw, near, high, lod }) => {
    const hv = window.__hv, sim = hv.sim(), S = sim.S, [x, y] = S.start, cv = document.getElementById('cv');
    const out = document.createElement('canvas'), o = out.getContext('2d');
    out.width = s * cols;
    out.height = s * Math.ceil(items.length / cols);
    sim.tick = () => {};
    S.vills = [];
    items.forEach((it, i) => {
      S.t = 3 * 150 + (night ? 0.93 : 0.42) * 150;
      S.homes = it.home ? [{ kind: 'home', id: 900000 + i, x, y, pop: 2, tb: 1, up: 0, land: 6, ...it.home }] : [];
      S.structs = it.struct ? [{ kind: 'struct', id: 900000 + i, x, y, fert: 0, ...it.struct }] : [];
      S.nature = it.nature ?? 0;
      S.tier = it.tier ?? 0;
      hv.renderer.buildings.of = null; // (what its nature brings up is there at once)
      S.totem = it.totem ? [x, y] : null;
      const c = it.struct?.sz === 2 ? 1 : 0.5, r = hv.rig, cam = r.camera, wide = same || it.home?.lv + (it.home?.up > 0) >= 6 ? 2.3 : it.struct ? (it.struct.sz === 1 ? 1.05 : 1.6) : [0.75, 1.0, 1.15, 1.35, 1.55, 1.8][(it.home?.lv ?? 1) + (it.home?.up > 0)];
      r.fx = x + c; r.fz = y + c; r.zoom = 0; r.yaw = 0.6; r.apply();
      window.__settle(60); // let a new home finish rising
      // turned so that the front is `yaw` round from the camera
      const B = hv.renderer.buildings, ms = it.home ? (it.home.clay ? B.clayHomes : B.homes)[it.home.lv] : it.struct ? (it.struct.clay ? B.clayStructs : B.structs)[it.struct.k] : null;
      if (lod && ms) ms.m[0].geometry = ms.m[lod].geometry; // the lighter shape, seen close to
      const e = ms?.m.find((m) => m.count)?.instanceMatrix.array, a = (e ? Math.atan2(e[8], e[10]) : 0) + yaw;
      const g = r.fy, apply = r.apply;
      r.apply = r.update = () => { cam.position.set(r.fx + Math.sin(a) * wide * 2.1 * near, g + wide * high * near, r.fz + Math.cos(a) * wide * 2.1 * near); cam.lookAt(r.fx, g + wide * 0.42, r.fz); cam.updateMatrixWorld(); };
      window.__step(16);
      r.apply = apply;
      delete r.update;
      const px = (i % cols) * s, py = Math.floor(i / cols) * s;
      o.drawImage(cv, px, py);
      o.font = '600 18px sans-serif';
      o.fillStyle = '#fff';
      o.shadowColor = '#000';
      o.shadowBlur = 4;
      o.fillText(it.label, px + 10, py + 24);
      o.shadowBlur = 0;
    });
    return out.toDataURL('image/jpeg', 0.92).split(',')[1];
  }, { items: ITEMS, same: process.argv.includes('--same'), s: size, cols: Number(arg('--cols', 6)), night: process.argv.includes('--night'), yaw: Number(arg('--yaw', 0.5)), near: Number(arg('--near', 1)), high: Number(arg('--up', 1.25)), lod: Number(arg('--lod', 0)) });
  writeFileSync(`shots/${arg('--out', 'buildings')}.jpg`, Buffer.from(sheet, 'base64'));
} finally {
  await finish();
}
console.log('wrote the sheet');
