// Films every miracle, poured and thrown, with a real mouse and the clock stepped by hand: a contact sheet each, shots/wonder-<name>-<pour|throw>.jpg
// Usage: npm run wonderlook -- [water fest heal shield verdant fire bolt meteor] [--how pour,throw] [--frames 8] [--every 4] [--ms 33] [--tod 0.42] [--zoom 0.2]
//        [--yaw 0.6] [--size 960x600] [--cols 2] [--save village.json] [--at fields|village|wood|x,y] [--season 0..3] [--single] (each frame its own file) [--strict] [--q low]
import { writeFileSync } from 'node:fs';
import { openStage } from './stage.mjs';
import { strict } from './strict.mjs';

const argv = process.argv.slice(2), opts = {}, names = [];
for (let i = 0; i < argv.length; i++) {
  if (['--single', '--strict', '--ui'].includes(argv[i])) opts[argv[i].slice(2)] = true;
  else if (argv[i].startsWith('--')) opts[argv[i].slice(2)] = argv[++i];
  else names.push(argv[i]);
}
const ALL = ['water', 'fest', 'heal', 'shield', 'verdant', 'fire', 'bolt', 'meteor'];
const [w, h] = (opts.size ?? '960x600').split('x').map(Number), frames = Number(opts.frames ?? 8), every = Number(opts.every ?? 5), ms = Number(opts.ms ?? 33), cols = Number(opts.cols ?? 2);
const { page, errors, finish } = await openStage({ init: opts.strict ? strict : null, width: w, height: h, save: opts.save ?? null, query: `&seed=${opts.seed ?? 42}&q=${opts.q ?? 'high'}` });
const settle = (n, t = ms) => page.evaluate(([n, t]) => window.__settle(n, t), [n, t]);
const look = (x, z, zoom, yaw) => page.evaluate(([x, z, zoom, yaw]) => { const r = window.__hv.rig; r.still(); r.fx = x; r.fz = z; r.zoom = zoom; r.yaw = yaw; r.apply(); window.__settle(12); }, [x, z, zoom, yaw]);
const at = (x, z) => page.evaluate(([x, z]) => {
  const hv = window.__hv, r = hv.rig, N = window.__hv.N, wd = (a, b) => ((((b - a) % N) + N * 1.5) % N) - N / 2, wx = r.fx + wd(r.fx, x), wz = r.fz + wd(r.fz, z), V = r.camera.position.clone();
  V.set(wx, hv.groundAt(x, z) - hv.bendDrop(wx, wz), wz).project(r.camera);
  return { x: ((V.x + 1) / 2) * innerWidth, y: ((1 - V.y) / 2) * innerHeight };
}, [x, z]);

const place = await page.evaluate(({ grown, tod, season, where }) => {
  const hv = window.__hv, S = hv.sim().S, N = window.__hv.N;
  if (!grown) { hv.setTime(45); hv.ff(300); S.wood = 160; S.food = 200; hv.ff(90); }
  const year = 4 * 2; // (days in a year: two a season)
  let day = Math.floor(S.t / 150);
  if (season !== null) while (hv.season?.(day * 150) !== undefined && hv.season(day * 150) !== season) day++;
  void year;
  hv.setTime(day * 150 + tod * 150);
  hv.sim().drain();
  S.faith = 1e6;
  if (/,/.test(where)) return where.split(',').map(Number);
  const count = (f) => { let best = [S.start[0], S.start[1]], bs = -1e9; for (let j = -22; j <= 22; j++) for (let i = -22; i <= 22; i++) { const x = S.start[0] + i, y = S.start[1] + j, v = f(x, y) - Math.hypot(i, j) * 0.25; if (v > bs) (bs = v), (best = [x + 0.5, y + 0.5]); } return best; };
  const I = (x, y) => (((y % N) + N) % N) * N + (((x % N) + N) % N), crops = hv.sim().crops;
  if (where === 'fields') return count((x, y) => { let n = 0; for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) n += crops.has(I(x + i, y + j)) ? 2 : 0; return n; });
  if (where === 'wood') return count((x, y) => { let n = 0; for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) n += S.tree[I(x + i, y + j)] ? 1 : 0; for (const b of [...S.homes, ...S.structs]) if (Math.hypot(b.x - x, b.y - y) < 4) n -= 9; return n; });
  if (where === 'open') return count((x, y) => { let n = 0; for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) { const k = I(x + i, y + j); n -= (S.tree[k] ? 1 : 0) + (S.rock[k] ? 1 : 0) + (S.h[k] < 1 ? 5 : 0) + Math.abs(S.h[k] - S.h[I(x, y)]); } for (const b of [...S.homes, ...S.structs]) if (Math.hypot(b.x - x, b.y - y) < 5) n -= 30; return n; });
  return [S.start[0] + 0.5, S.start[1] + 0.5];
}, { grown: !!opts.save, tod: Number(opts.tod ?? 0.42), season: opts.season === undefined ? null : Number(opts.season), where: opts.at ?? 'open' });
console.log('at', place);
await page.evaluate((ui) => { if (!ui) for (const e of document.querySelectorAll('body > *:not(canvas)')) e.style.visibility = 'hidden'; }, !!opts.ui);
await look(place[0], place[1], Number(opts.zoom ?? 0.2), Number(opts.yaw ?? 0.6));
for (let i = 0; i < 200 && !(await page.evaluate(() => window.__hv.physicsReady())); i++) await new Promise((r) => setTimeout(r, 100));

await page.evaluate(() => { window.__land = window.__hv.sim().S.land.slice(); });
const film = [];
const frame = async (label) => {
  const got = await page.evaluate((ms) => { window.__step(ms); return [document.getElementById('cv').toDataURL('image/jpeg', 0.92), window.__count?.()]; }, ms);
  if (got[1]?.bad) errors.push(`${label}: ${got[1].bad} broken pixels at ${JSON.stringify(got[1].at)}`);
  film.push(got[0]);
  if (opts.single) writeFileSync(`shots/wonder-${label}-${String(film.length).padStart(2, '0')}.jpg`, Buffer.from(got[0].split(',')[1], 'base64'));
};
const sheet = async (label) => {
  const url = await page.evaluate(async ([list, cols, w, h]) => {
    const c = document.createElement('canvas'), k = Math.min(1, 1900 / (cols * w));
    c.width = cols * w * k; c.height = Math.ceil(list.length / cols) * h * k;
    const g = c.getContext('2d');
    for (let i = 0; i < list.length; i++) { const im = new Image(); im.src = list[i]; await im.decode(); g.drawImage(im, (i % cols) * w * k, Math.floor(i / cols) * h * k, w * k, h * k); }
    return c.toDataURL('image/jpeg', 0.9);
  }, [film, cols, w, h]);
  writeFileSync(`shots/wonder-${label}.jpg`, Buffer.from(url.split(',')[1], 'base64'));
  film.length = 0;
  console.log(label, await page.evaluate(() => { const S = window.__hv.sim().S, k = {}; for (const z of S.zones) k[z.k] = (k[z.k] ?? 0) + 1; return JSON.stringify({ zones: k, strikes: S.strikes.length, flying: S.flying.length, burnt: Object.keys(S.burnt).length, ripe: Object.keys(S.ripe).length }); }));
};

for (const id of names.length ? names : ALL)
  for (const how of (opts.how ?? 'pour,throw').split(',')) {
    await page.evaluate((id) => { window.__hv.sim().S.rest = {}; const S = window.__hv.sim().S, cruel = ['fire', 'bolt', 'meteor'].includes(id); if (id !== 'water' && id !== 'fest') { S.nature = cruel ? -0.95 : 0.95; S.tier = cruel ? -2 : 2; } document.getElementById('t-' + id).click(); }, id);
    const c = await at(place[0], place[1]);
    await page.mouse.move(c.x - 60, c.y + 20);
    await settle(14);
    if (how === 'pour') {
      await page.mouse.move(c.x, c.y);
      await settle(3);
      await page.mouse.down();
      await settle(8);
      const sweep = ['water', 'fire', 'verdant', 'heal'].includes(id);
      for (let i = 0; i < frames; i++) {
        for (let k = 0; k < every; k++) {
          const u = (i * every + k) / (frames * every);
          if (sweep && u > 0.2) { const p = await at(place[0] + (u - 0.2) * 3.2, place[1] + Math.sin(u * 5) * 0.8); await page.mouse.move(p.x, p.y); }
          if (i * every + k === Math.floor(frames * every * 0.7)) await page.mouse.up();
          await settle(1);
        }
        await frame(`${id}-pour`);
      }
      await page.mouse.up();
    } else {
      // swing across the middle and let go, a little short of it
      await page.mouse.move(c.x - 230, c.y + 70);
      await settle(5);
      // (clicked as it swings: held down through frames as slow as these, it would rightly pour)
      for (let i = 1; i <= 5; i++) { await page.mouse.move(c.x - 230 + i * 13, c.y + 70 - i * 3); await settle(1, 25); }
      await page.mouse.move(c.x - 230 + 90, c.y + 70 - 21, { steps: 3 });
      await page.mouse.down();
      await page.mouse.up();
      if (!(await page.evaluate(() => window.__hv.renderer.miracles.flying))) errors.push(`${id}: the swing did not throw it`);
      for (let i = 0; i < frames; i++) { await settle(Math.max(1, every - 1)); await frame(`${id}-throw`); }
    }
    await sheet(`${id}-${how}`);
    // let it all die down before the next
    await page.evaluate(() => { document.getElementById('t-hand').click(); const S = window.__hv.sim().S; S.zones.length = S.strikes.length = 0; S.burnt = {}; S.wet = {}; if (window.__land) { S.land.set(window.__land); window.__hv.sim().emit?.({ k: 'land' }); } window.__hv.renderer.wonders.clear(); });
    await settle(20, 60);
  }
await finish();
