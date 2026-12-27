// Renders every building (six home levels, the work buildings, a building site at three
// stages, and Red tribe homes) into one sheet, shots/buildings.jpg, for reviewing building art.
// Usage: npm run buildshots [-- --size 420]
import { writeFileSync } from 'node:fs';
import { openStage } from './stage.mjs';

const at = process.argv.indexOf('--size'), size = at > 0 ? Number(process.argv[at + 1]) : 340;
const ITEMS = [
  ...[0, 1, 2, 3, 4, 5].map((lv) => ({ label: ['Tepee', 'Hut', 'Round hut', 'Big hut', 'Longhouse', 'Great lodge'][lv], home: { lv, tribe: 0, bel: 0 } })),
  ...['hearth', 'farm', 'lumber', 'fish', 'shrine', 'pen'].map((k) => ({ label: k[0].toUpperCase() + k.slice(1), struct: { k, prog: 1, tribe: 0, sz: 2 } })),
  ...[0.1, 0.4, 0.75].map((p) => ({ label: `Site ${Math.round(p * 100)}%`, struct: { k: 'farm', prog: p, tribe: 0, sz: 2 } })),
  { label: 'Totem', totem: true },
  { label: 'Red round hut', home: { lv: 2, tribe: 1, bel: 0 } },
  { label: 'Red, half won', home: { lv: 3, tribe: 1, bel: 50 } },
  { label: 'Red shrine', struct: { k: 'shrine', prog: 1, tribe: 1, sz: 2 } },
];
const { page, finish } = await openStage({ width: size, height: size });
try {
  const sheet = await page.evaluate(async ({ items, s }) => {
    const hv = window.__hv, sim = hv.sim(), S = sim.S, [x, y] = S.start, cv = document.getElementById('cv'), cols = 6;
    const out = document.createElement('canvas'), o = out.getContext('2d');
    out.width = s * cols;
    out.height = s * Math.ceil(items.length / cols);
    sim.tick = () => {};
    S.vills = [];
    items.forEach((it, i) => {
      S.t = 3 * 150 + 0.42 * 150;
      S.homes = it.home ? [{ kind: 'home', id: 900000 + i, x, y, pop: 2, tb: 1, ...it.home }] : [];
      S.structs = it.struct ? [{ kind: 'struct', id: 900000 + i, x, y, fert: 0, ...it.struct }] : [];
      S.totem = it.totem ? [x, y] : null;
      const c = it.struct?.sz === 2 ? 1 : 0.5, r = hv.rig, cam = r.camera, wide = it.home?.lv === 5 ? 2.5 : it.struct ? 1.7 : [0.95, 1.1, 1.35, 1.6, 1.9][it.home?.lv ?? 0];
      r.fx = x + c; r.fz = y + c; r.zoom = 0; r.yaw = 0.6; r.apply();
      window.__settle(60); // let a new home finish rising
      const g = r.fy, apply = r.apply;
      r.apply = r.update = () => { cam.position.set(r.fx + wide * 1.1, g + wide * 1.35, r.fz + wide * 1.75); cam.lookAt(r.fx, g + wide * 0.24, r.fz); cam.updateMatrixWorld(); };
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
  }, { items: ITEMS, s: size });
  writeFileSync('shots/buildings.jpg', Buffer.from(sheet, 'base64'));
} finally {
  await finish();
}
console.log('wrote shots/buildings.jpg');
