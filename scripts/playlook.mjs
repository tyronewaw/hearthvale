// Plays the game with a real mouse while the clock is stepped by hand, and photographs what the hand does:
// stroking and slapping the pet, the leash, pulling up a tree, carrying, armfuls from the store, blessings held, poured and thrown.
// Usage: npm run playlook -- [scene …] [--scale 1] [--pet monkey] [--stage 1] [--size 1280x800] [--ui] [--strict: also count broken pixels, see strict.mjs]
import { writeFileSync } from 'node:fs';
import { openStage } from './stage.mjs';
import { strict } from './strict.mjs';

const argv = process.argv.slice(2), opts = {}, names = [];
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--ui' || argv[i] === '--strict' || argv[i] === '--debug') opts[argv[i].slice(2)] = true;
  else if (argv[i].startsWith('--')) opts[argv[i].slice(2)] = argv[++i];
  else names.push(argv[i]);
}
const [w, h] = (opts.size ?? '1280x800').split('x').map(Number);
const { page, errors, finish } = await openStage({ init: opts.strict ? strict : null, width: w, height: h, scale: Number(opts.scale) || 1, query: `&seed=${opts.seed ?? 42}&q=${opts.q ?? 'high'}` });
const settle = (n, ms = 33) => page.evaluate(([n, ms]) => window.__settle(n, ms), [n, ms]);
const shot = async (name) => {
  const url = await page.evaluate(() => { window.__step(33); return document.getElementById('cv').toDataURL('image/jpeg', 0.92); });
  if (opts.strict) {
    const c = await page.evaluate(() => window.__count());
    if (c.bad) errors.push(`${name}: ${c.bad} broken pixels at ${JSON.stringify(c.at)}`);
  }
  if (opts.ui) await page.screenshot({ path: `shots/play-${name}.jpg`, type: 'jpeg', quality: 90 });
  else writeFileSync(`shots/play-${name}.jpg`, Buffer.from(url.split(',')[1], 'base64'));
  console.log(name, opts.debug ? await page.evaluate(() => { const hv = window.__hv, S = hv.sim().S, P = S.pet, r = hv.rig, f = (v) => +v.toFixed(1), pv = hv.renderer.pet; return JSON.stringify({ P: [P.x, P.y].map(f), act: P.act, px: [P.px, P.py].map(f), focus: [r.fx, r.fz].map(f), zoom: f(r.zoom), cam: r.camera.position.toArray().map(f), pet: [pv.centre.x, pv.centre.y, pv.centre.z].map(f), head: pv.headAt.toArray().map(f), start: S.start }); }) : '');
};
/** Screen point of a torus place, `up` above the ground. */
const at = (x, z, up = 0) => page.evaluate(([x, z, up]) => {
  const hv = window.__hv, r = hv.rig, c = r.camera, N = hv.N, wd = (a, b) => ((((b - a) % N) + N * 1.5) % N) - N / 2, wx = r.fx + wd(r.fx, x), wz = r.fz + wd(r.fz, z);
  const V = r.camera.position.clone(), H = hv.groundAt(x, z);
  V.set(wx, H + up - hv.bendDrop(wx, wz), wz).project(c);
  return { x: ((V.x + 1) / 2) * innerWidth, y: ((1 - V.y) / 2) * innerHeight };
}, [x, z, up]);
const move = async (p) => { await page.mouse.move(p.x, p.y); };
const look = (x, z, zoom, yaw) => page.evaluate(([x, z, zoom, yaw]) => { const r = window.__hv.rig; r.still(); r.fx = x; r.fz = z; r.zoom = zoom; r.yaw = yaw; r.apply(); window.__settle(12); }, [x, z, zoom, yaw]);

const [sx, sy] = await page.evaluate(({ grow, kind, stage, tod }) => {
  const hv = window.__hv, sim = hv.sim(), S = sim.S;
  window.__hv.setTime(45);
  hv.ff(150 * 2);
  S.wood = 160; S.food = 200;
  hv.ff(grow);
  sim.choosePet(kind, 'Pip', S.start[0] + 4, S.start[1] - 3);
  S.pet.xp = [0, 91, 280][stage];
  window.__hv.setTime(Math.floor(S.t / 150) * 150 + tod * 150);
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

/** The hand is as strong as this much belief makes it. */
const believe = () => page.evaluate((b) => { Object.defineProperty(window.__hv.sim().S, 'belief', { get: () => b, set() {}, configurable: true, enumerable: true }); }, Number(opts.belief ?? 125));
/** The flattest open ground near the start, cleared, with `n` people of all ages standing about on it. Returns its middle. */
const meadow = (n, wide = 3) => page.evaluate(([n, wide, sx, sy]) => {
  const hv = window.__hv, S = hv.sim().S, N = hv.N, H = (x, z) => S.h[(((z % N) + N) % N) * N + (((x % N) + N) % N)];
  let best = [sx, sy], bs = 1e9;
  for (let dz = -14; dz <= 14; dz++) for (let dx = -14; dx <= 14; dx++) {
    const x = sx + dx, z = sy + dz, h0 = H(x, z);
    let bad = h0 < 1 ? 1e4 : 0;
    for (let j = -4; j <= 4; j++) for (let i = -5; i <= 5; i++) bad += Math.abs(H(x + i, z + j) - h0) * 5 + (S.tree[(z + j) * N + x + i] ? 1 : 0);
    for (const b of [...S.homes, ...S.structs]) if (Math.hypot(b.x - x, b.y - z) < 6) bad += 60;
    bad += Math.hypot(dx, dz) * 0.3;
    if (bad < bs) [best, bs] = [[x + 0.5, z + 0.5], bad];
  }
  for (let j = -4; j <= 4; j++) for (let i = -5; i <= 5; i++) { const k = ((best[1] | 0) + j) * N + (best[0] | 0) + i; S.tree[k] = 0; S.rock[k] = 0; }
  hv.renderer.onEvent({ k: 'flora', tiles: [] });
  const grown = S.vills.filter((v) => v.tribe === 0);
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996, r = Math.sqrt((i + 0.5) / n) * wide, x = best[0] + Math.cos(a) * r, y = best[1] + Math.sin(a) * r * 0.7, v = { ...grown[i % grown.length], id: 5000 + i * 3, sex: i % 2, sk: i % 5, c: i % 4, mate: null, ma: null, pa: null, home: null, type: 'settler', role: 'settler', job: null, in: false, baby: 0, arms: null, end: 0, grief: 0, born: S.t - [24, 30, 9, 41, 27, 66, 12, 35][i % 8] * 20, x, y, px: x, py: y, tx: x, ty: y, think: 60, st: '', face: i, mv: false, dizzy: 0, wave: 0 };
    delete v.herd; delete v.call; delete v.spot;
    S.vills.push(v);
  }
  return { x: best[0], z: best[1] };
}, [n, wide, sx, sy]);

const SCENES = {
  // the hand laid on the land (Shift): a slow sweep herds people along, a fast one bowls them over  [--zoom 0.1] [--film]
  async palm() {
    const c = await meadow(16, 2.2);
    await look(c.x, c.z, Number(opts.zoom ?? 0.1), Number(opts.yaw ?? 0.6));
    const go = async (from, to, frames, name, every) => {
      for (let i = 0; i <= frames; i++) {
        const u = i / frames;
        await move(await at(from.x + (to.x - from.x) * u, from.z + (to.z - from.z) * u));
        await settle(1);
        if (i && i % every === 0) await shot(`${name}-${String(i / every).padStart(2, '0')}`);
      }
    };
    await move(await at(c.x - 4, c.z));
    await page.keyboard.down('Shift');
    await settle(12);
    await shot('palm-0lay');
    await go({ x: c.x - 4, z: c.z }, { x: c.x + 2.5, z: c.z }, 100, 'palm-herd', opts.film ? 5 : 25);
    await settle(30);
    await shot('palm-herded');
    await go({ x: c.x + 2.5, z: c.z }, { x: c.x - 1, z: c.z + 2.5 }, 10, 'palm-back', 99);
    await go({ x: c.x - 1, z: c.z + 0.6 }, { x: c.x + 7, z: c.z }, 24, 'palm-fling', opts.film ? 2 : 6);
    console.log('in the air', await page.evaluate(() => window.__hv.sim().S.flying.length));
    await settle(12);
    await shot('palm-tumbled');
    await settle(60);
    await shot('palm-up');
    await page.keyboard.up('Shift');
  },
  // knocking on a home, and on the Hearth  [--film]
  async knock() {
    const b = await page.evaluate(() => { const S = window.__hv.sim().S; return S.homes.filter((h) => h.tribe === 0).sort((p, q) => q.lv - p.lv || q.pop - p.pop).map((h) => ({ x: h.x + 0.5, z: h.y + 0.5, lv: h.lv, pop: h.pop }))[0]; });
    const H = await page.evaluate(() => { const S = window.__hv.sim().S, h = S.structs.find((s) => s.k === 'hearth' && !s.tribe); return { x: h.x + (h.sz ?? 1) / 2, z: h.y + (h.sz ?? 1) / 2 }; });
    await page.keyboard.down('Shift');
    for (const [name, o, up, last] of [['home', b, 0.3, 50], ['hearth', H, 0.2, 260]]) {
      await look(o.x, o.z, Number(opts.zoom ?? 0.06), Number(opts.yaw ?? 0.6));
      const p = await at(o.x, o.z, up);
      await move({ x: p.x + 60, y: p.y + 60 });
      await settle(6);
      await move(p);
      await settle(2);
      await page.mouse.down();
      await page.mouse.up();
      for (let i = 0; i < (opts.film ? 20 : 8); i++) { await settle(opts.film ? 1 : 3); await shot(`knock-${name}-${String(i).padStart(2, '0')}`); }
      await settle(last);
      await shot(`knock-${name}-out`);
      console.log(name, await page.evaluate(() => window.__hv.sim().S.vills.filter((v) => v.call).length), 'called');
    }
    await page.keyboard.up('Shift');
  },
  // holding still on a villager gathers a handful: up they come, sit in the palm, step off one by one, and are flung  [--n 9] [--god -1]
  async crowd() {
    await believe();
    const c = await meadow(14, 1.1);
    if (opts.god) await page.evaluate((n) => { window.__hv.sim().S.nature = n; }, Number(opts.god));
    await look(c.x, c.z, Number(opts.zoom ?? 0.06), Number(opts.yaw ?? 0.6));
    // on somebody's chest
    const p = await page.evaluate(([x, z]) => {
      const hv = window.__hv, S = hv.sim().S, v = S.vills.filter((o) => o.id >= 5000).sort((a, b) => Math.hypot(a.x - x, a.y - z) - Math.hypot(b.x - x, b.y - z))[0];
      return { x: v.x, z: v.y };
    }, [c.x, c.z]).then((v) => at(v.x, v.z, 0.22));
    await move(p);
    await settle(3);
    await page.mouse.down();
    await settle(8);
    await shot('crowd-0one');
    await page.evaluate(() => { const P = window.__hv.renderer.particles, e = P.emit; window.__n = {}; P.emit = function (k, x, y, z, n) { if (n > 0) __n[k] = (__n[k] ?? 0) + n; return e.apply(this, arguments); }; });
    for (let i = 1; i <= 5; i++) { await settle(7); await shot(`crowd-${i}up`); }
    await settle(20);
    await page.mouse.up();
    await settle(30);
    await shot('crowd-6held');
    await move({ x: p.x + 160, y: p.y - 30 });
    await settle(30);
    await shot('crowd-7held');
    console.log('in the hand', await page.evaluate(() => 1 + (window.__hv.sim().S.held?.more?.length ?? -1)));
    await page.mouse.down();
    await settle(14);
    await shot('crowd-8off');
    await settle(10);
    await shot('crowd-9off');
    console.log(await page.evaluate(() => JSON.stringify(window.__n)));
    await page.mouse.up();
    await settle(20);
    await page.mouse.down();
    for (let i = 1; i <= 6; i++) { await move({ x: p.x + 160 - i * 45, y: p.y - 30 - i * 8 }); await settle(1); }
    await page.mouse.up();
    for (let i = 0; i < 4; i++) { await settle(3); await shot(`crowd-a${i}flung`); }
    await settle(70);
    await shot('crowd-blanded');
    console.log('left', await page.evaluate(() => [window.__hv.sim().S.held ? 1 : 0, window.__hv.sim().S.flying.length].join()));
  },
  // carrying something far beyond the border: the painted sun runs out, the hand turns to glass, and lets go
  async reach() {
    await page.evaluate(() => { window.__hv.sim().sandbox = false; });
    const t = await page.evaluate(() => {
      const S = window.__hv.sim().S; let b = null, d = 1e9;
      S.rock.forEach((k, i) => { const x = (i % window.__hv.N) + 0.5, z = ((i / window.__hv.N) | 0) + 0.5, e = Math.abs(Math.hypot(x - S.start[0], z - S.start[1]) - 20); if (k && e < d) { d = e; b = { x, z }; } });
      return b;
    });
    await look(t.x, t.z, Number(opts.zoom ?? 0.05), 0.6);
    const p = await at(t.x, t.z, 0.2);
    await move(p);
    await settle(8);
    await page.mouse.down();
    await settle(3);
    await page.mouse.up();
    for (let i = 0; i < 6; i++) { await settle(i ? 38 : 14); await shot(`reach-${i}`); }
    await settle(60);
    await shot('reach-gone');
    console.log('held', await page.evaluate(() => !!window.__hv.sim().S.held));
    await page.evaluate(() => { window.__hv.sim().sandbox = true; });
  },

  // the hand over grass, a hillside, a home, trees and the creature, idle and gripping, near and far: a contact sheet, and how far any of it is under the ground
  async hand() {
    const P = await petAt(), spots = await page.evaluate(() => {
      const hv = window.__hv, S = hv.sim().S, [sx, sy] = S.start, H = S.homes.filter((h) => !h.tribe).sort((a, b) => b.lvl - a.lvl)[0];
      let hill = [sx, sy], best = 0;
      for (let y = -16; y <= 16; y++) for (let x = -16; x <= 16; x++) { const g = (i, j) => hv.groundAt(sx + x + i, sy + y + j), k = g(0, 0) - g(0, 1.5); if (k > best && g(0, 1.5) > 0.6) { best = k; hill = [sx + x, sy + y]; } }
      return { grass: [sx + 2.5, sy + 4], hill, home: [H.x + 0.5, H.y + 0.5] };
    });
    spots.creature = [P.x, P.z];
    const cells = [], zooms = (opts.zooms ?? '0.04,0.2,0.45').split(',').map(Number);
    for (const [name, [x, z]] of Object.entries(spots).filter(([n]) => !opts.spot || opts.spot.split(',').includes(n))) for (const zoom of zooms) {
      await page.mouse.up();
      await look(x, z, zoom, 0);
      const p = name === 'creature' ? (await petAt(), await settle(1), await petOn()) : await at(x, z, name === 'home' ? 0.6 : 0);
      await move({ x: p.x + 30, y: p.y + 20 }); await settle(3);
      await move(p); await settle(14);
      for (const grip of [false, true]) {
        if (grip) { if (name === 'creature') break; await page.mouse.down({ button: 'right' }); for (let i = 1; i < 8; i++) { await move({ x: p.x + i * 3, y: p.y + i }); await settle(1); } await settle(10); }
        cells.push(await page.evaluate(([label]) => {
          window.__step(33);
          const hv = window.__hv, H = hv.renderer.hand, m = H.wrist.matrixWorld;
          let deep = -9;
          for (const [px, py, pz] of [[0, -0.1, -0.35], [0.1, -0.1, 0.0], [-0.1, -0.1, 0.0], [0, -0.1, 0.3], [0, -0.1, 0.6], [0, -0.1, 0.9]]) { const q = H.grip.clone().set(px, py, pz).applyMatrix4(m); deep = Math.max(deep, (hv.groundAt(q.x, q.z) - q.y) / H.root.scale.x); }
          return { label: `${label}  under by ${deep.toFixed(2)} ${H.raise?.toFixed(2)} s${H.root.scale.x.toFixed(2)}`, url: document.getElementById('cv').toDataURL('image/jpeg', 0.9) };
        }, [`${name} ${zoom}${grip ? ' grip' : ''}`]));
      }
      await page.mouse.up({ button: 'right' });
      await settle(30);
    }
    const cols = Number(opts.cols ?? 6), cw = opts.cols ? w : 480, ch = Math.round((cw * h) / w);
    const url = await page.evaluate(async ({ cells, cw, ch, cols }) => {
      const c = document.createElement('canvas'), o = c.getContext('2d'); c.width = cw * cols; c.height = ch * Math.ceil(cells.length / cols); o.font = '15px sans-serif';
      for (let i = 0; i < cells.length; i++) { const im = new Image(); im.src = cells[i].url; await im.decode(); const x = (i % cols) * cw, y = Math.floor(i / cols) * ch; o.drawImage(im, x, y, cw, ch); o.fillStyle = '#fff'; o.fillText(cells[i].label, x + 8, y + 18); }
      return c.toDataURL('image/jpeg', 0.9);
    }, { cells, cw, ch, cols });
    writeFileSync(`shots/play-hand${opts.tag ?? ''}.jpg`, Buffer.from(url.split(',')[1], 'base64'));
    console.log(cells.map((c) => c.label).join('\n'));
  },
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
    let p = await petOn();
    await move(p);
    await settle(5);
    p = await petOn(); // (it may have moved)
    await move({ x: p.x - 10, y: p.y + 10 });
    await settle(1);
    await page.mouse.down();
    const way = opts.left ? -1 : 1;
    for (let i = 1; i <= 3; i++) { await move({ x: p.x - 10 + way * i * 110, y: p.y + 10 }); await settle(1, 16); if (i === 1) await shot('slap-hit'); }
    await page.mouse.up();
    for (let i = 0; i < 6; i++) { await settle(1); await shot(`slap${i}`); }
  },
  async leash() {
    const P = await petAt();
    await page.evaluate(() => window.__hv.sim().setLeash('follow'));
    await look(P.x, P.z, 0.12, 0.5);
    await move(await at(P.x + 4, P.z + 1));
    await settle(70);
    await shot('leash');
    await page.evaluate(() => { const { x, y } = window.__hv.sim().S.pet, r = window.__hv.rig; r.fx = x; r.fz = y; r.zoom = 0.02; r.apply(); });
    await settle(4);
    const Q = await petAt();
    for (let i = 0; i < 8; i++) { await move(await at(Q.x + 1.6, Q.z + 1.4)); await settle(5); }
    await shot('lead');
    await page.evaluate(() => window.__hv.sim().setLeash('stay'));
    await settle(30);
    await shot('stake');
    await page.evaluate(() => window.__hv.sim().setLeash('free'));
  },
  // picking up a villager, dangling them, a good throw, and sitting up dazed
  async grab() {
    await look(sx + 1, sy + 2.5, 0.05, 0.5);
    const find = () => page.evaluate(() => {
      const hv = window.__hv, c = hv.rig.camera;
      let best = null, bd = 1e9;
      for (const { v, p } of hv.renderer.villagers.drawn) {
        if (v.tribe || v.id === window.__who) continue;
        const q = p.clone().project(c), x = ((q.x + 1) / 2) * innerWidth, y = ((1 - q.y) / 2) * innerHeight, d = Math.hypot(x - innerWidth * 0.45, y - innerHeight * 0.55);
        if (q.z < 1 && d < bd) [best, bd] = [{ x, y, id: v.id }, d];
      }
      return best;
    });
    let p = await find();
    await move({ x: p.x + 70, y: p.y + 10 });
    await settle(30);
    await shot('near');
    p = await find();
    await move(p);
    await settle(3);
    await page.mouse.down();
    await settle(4);
    await shot('picked');
    for (let i = 1; i <= 14; i++) { await move({ x: p.x + (w * 0.45 - p.x) * i / 14, y: p.y + (h * 0.4 - p.y) * i / 14 }); await settle(1); }
    await settle(16);
    await shot('dangle');
    for (let i = 1; i <= 7; i++) { await move({ x: w * 0.45 + i * 26, y: h * 0.4 - i * 9 }); await settle(1); }
    await page.mouse.up();
    await settle(5);
    await shot('thrown1');
    await settle(12);
    await shot('thrown2');
    await settle(70);
    await shot('landed');
  },
  async tree() {
    const t = await page.evaluate(() => {
      const S = window.__hv.sim().S; let b = null, d = 1e9;
      S.tree.forEach((k, i) => { const x = (i % window.__hv.N) + 0.5, z = ((i / window.__hv.N) | 0) + 0.5, e = Math.hypot(x - S.start[0], z - S.start[1]); if (k && e > 3 && e < d) { d = e; b = { x, z }; } });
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
  // hold to gather: --what tree,rock,grain,wood  --day 8 (1 spring, 4 summer, 7 autumn, 10 winter)  --belief 200 (how much your people believe in you: the hand's power)  --zoom
  async gather() {
    await page.evaluate((day) => {
      const hv = window.__hv, sim = hv.sim(), [sx, sy] = sim.S.start;
      sim.sandbox = true;
      out: for (let r = 5; r < 16; r++) for (let a = 0; a < 16; a++) if (sim.build('farm', sx + Math.round(Math.cos(a * 0.3927) * r), sy + Math.round(Math.sin(a * 0.3927) * r))) break out;
      for (const s of sim.S.structs) if (s.k === 'farm') { s.got = 99; s.prog = 0.999; }
      hv.ff(60);
      for (const t of sim.crops) sim.S.grown[t] = 1;
      sim.S.t = (day - 0.58) * 150; // early autumn, when the wheat is ripe
    }, Number(opts.day ?? 8));
    for (const what of (opts.what ?? 'tree,rock,grain,wood').split(',')) {
      await believe();
      const t = await page.evaluate((what) => {
        const hv = window.__hv, sim = hv.sim(), S = sim.S;
        if (what === 'wood' || what === 'food') { const s = hv.stores().find((o) => o.k === what); return { x: s.x, z: s.y }; }
        const has = (x, y) => { const i = ((y + window.__hv.N) % window.__hv.N) * window.__hv.N + ((x + window.__hv.N) % window.__hv.N); return what === 'grain' ? sim.crops.has(i) : S[what][i] > 0; };
        let best = null, bs = -1;
        for (let y = 0; y < window.__hv.N; y++) for (let x = 0; x < window.__hv.N; x++) {
          if (!has(x, y)) continue;
          const wrap = (d) => Math.min(Math.abs(d), window.__hv.N - Math.abs(d)), d = Math.hypot(wrap(x - S.start[0]), wrap(y - S.start[1])); // the start may lie by the seam
          if (d > 34) continue;
          let n = 0; for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) if (has(x + i, y + j)) n++;
          if (n - d * 0.1 > bs) { bs = n - d * 0.1; best = { x: x + 0.5, z: y + 0.5 }; }
        }
        return best;
      }, what);
      if (!t) { errors.push(`gather: no ${what} to be found`); continue; }
      await look(t.x, t.z, Number(opts.zoom ?? 0.08), Number(opts.yaw ?? 0.7));
      const p = await at(t.x, t.z, what === 'tree' ? 0.65 : 0.15);
      await move(p);
      await settle(10);
      await page.mouse.down();
      const name = `gather-${what}`;
      for (const [i, n] of [[1, 9], [2, 6], [3, 8], [4, 12]]) {
        await move({ x: p.x + i * 14, y: p.y - i * 5 });
        await settle(n);
        await shot(`${name}-${i}`);
      }
      await page.mouse.up();
      await settle(14);
      await shot(`${name}-5held`);
      console.log(what, await page.evaluate(() => JSON.stringify(window.__hv.sim().S.held).slice(0, 90)));
      // pour some, then throw the rest
      await page.mouse.down();
      await settle(12);
      await shot(`${name}-6pour`);
      await page.mouse.up();
      await page.mouse.down();
      for (let i = 1; i <= 7; i++) { await move({ x: p.x + 56 - i * 40, y: p.y - 20 - i * 14 }); await settle(1); }
      await page.mouse.up();
      await settle(5);
      await shot(`${name}-7thrown`);
      await settle(80);
      await shot(`${name}-8landed`);
      console.log('left', await page.evaluate(() => JSON.stringify([window.__hv.sim().S.held, window.__hv.sim().S.flying.length])));
    }
  },
  // back-to-back frames of a gather, a carry across the screen and a pour, close to: --what as above
  async gatherfilm() {
    await believe();
    const t = await page.evaluate((k) => { const s = window.__hv.stores().find((o) => o.k === k); return { x: s.x, z: s.y }; }, opts.what ?? 'wood');
    await look(t.x, t.z, Number(opts.zoom ?? 0.03), Number(opts.yaw ?? 2.2));
    const p = await at(t.x, t.z, 0.15);
    await move(p);
    await settle(10);
    await page.mouse.down();
    for (let i = 0; i < 12; i++) { await settle(2); await shot(`film-${String(i).padStart(2, '0')}`); }
    await page.mouse.up();
    for (let i = 12; i < 18; i++) { await move({ x: p.x + (i - 11) * 32, y: p.y + (i - 11) * 14 }); await settle(2); await shot(`film-${i}`); }
    await page.mouse.down();
    await settle(5);
    for (let i = 18; i < 24; i++) { await settle(2); await shot(`film-${i}`); }
    await page.mouse.up();
  },
  async miracles() {
    await look(sx + 3, sy + 9, 0.12, 0.7);
    for (const id of ['water', 'fest', 'heal', 'shield', 'verdant', 'fire', 'bolt', 'meteor']) {
      await page.evaluate((id) => window.__hv.setTool(id), id);
      await move({ x: w * 0.5, y: h * 0.55 });
      await settle(24);
      await shot('orb-' + id);
    }
    await page.evaluate(() => window.__hv.setTool('water'));
    await settle(20);
    await page.mouse.down();
    await settle(3);
    await page.mouse.up();
    await settle(7);
    await shot('pour');
    await settle(40);
    await page.evaluate(() => window.__hv.setTool('water'));
    await move({ x: w * 0.3, y: h * 0.7 });
    await settle(24);
    await page.mouse.down();
    for (let i = 1; i <= 7; i++) { await move({ x: w * 0.3 + i * 40, y: h * 0.7 - i * 22 }); await settle(1); }
    await page.mouse.up();
    await settle(9);
    await shot('thrown');
    for (let i = 0; i < 60; i++) { await settle(1); if (await page.evaluate(() => window.__hv.sim().S.zones.length)) break; }
    await settle(4);
    await shot('burst');
    await page.evaluate(() => window.__hv.setTool('hand'));
  },
  // blessings drawn on the land with the middle button: part-way, whole, folding into the palm; then a scribble falling to embers
  async draw() {
    await page.keyboard.press('Escape'); // (nothing left in the hand)
    await look(sx + Number(opts.dx ?? 3), sy + Number(opts.dy ?? 9), Number(opts.zoom ?? 0.12), 0.7);
    const spiral = Array.from({ length: 60 }, (_, i) => { const u = i / 59, a = u * 2.25 * Math.PI * 2; return [0.5 + Math.cos(a) * u * 0.5, 0.5 + Math.sin(a) * u * 0.5]; });
    const star = Array.from({ length: 6 }, (_, i) => { const a = -Math.PI / 2 + (i * 4 * Math.PI) / 5; return [0.5 + Math.cos(a) * 0.5, 0.5 + Math.sin(a) * 0.5]; });
    const shapes = { water: spiral, flat: [[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]], zigzag: [[0, 0], [1, 0.22], [0, 0.5], [1, 0.76], [0.06, 1]], peak: [[0, 1], [0.5, 0], [1, 1]], fest: star, scrawl: [[0, 0.4], [1, 0.5], [0.3, 0.3], [0.5, 0.9], [0.1, 0.7], [0.9, 0.1]] };
    const size = h * Number(opts.big ?? 0.42), names = (opts.only ?? 'water,zigzag,fest,scrawl').split(',');
    for (const id of names) {
      const P = shapes[id].map(([x, y], i) => ({ x: w * 0.5 + (x - 0.5) * size + Math.sin(i * 2.3) * 4, y: h * 0.52 + (y - 0.5) * size + Math.cos(i * 1.7) * 4 }));
      await page.evaluate(() => window.__hv.setTool('hand'));
      await move(P[0]);
      await settle(24);
      await page.keyboard.down('g');
      const steps = Math.max(1, Math.round(60 / P.length));
      for (let i = 1; i < P.length; i++) {
        for (let k = 1; k <= steps; k++) { const u = k / steps; await move({ x: P[i - 1].x + (P[i].x - P[i - 1].x) * u, y: P[i - 1].y + (P[i].y - P[i - 1].y) * u }); await settle(1, 25); }
        if (i === Math.floor(P.length * 0.45)) await shot(`draw-${id}-a`);
      }
      await shot(`draw-${id}-b`);
      await page.keyboard.up('g');
      for (const f of ['c', 'd', 'e']) { await settle(3); await shot(`draw-${id}-${f}`); }
      await settle(24);
      await shot(`draw-${id}-f`);
      console.log(id, '->', await page.evaluate(() => window.__hv.tool()));
    }
    await page.evaluate(() => window.__hv.setTool('hand'));
  },
  // everyone lined up doing one thing each: --clips walk,chop,… --zoom 0 --yaw 0
  async folk() {
    const clips = (opts.clips ?? 'idle,hips,talk,wave,cheer,sit,warm,awe,cower,bow,danceA,danceB,dazed').split(','), roles = (opts.roles ?? '').split(',').filter(Boolean);
    const c = await page.evaluate(([clips, roles, sx, sy, ids, C, turn, march]) => {
      const hv = window.__hv, sim = hv.sim(), S = sim.S, V = hv.renderer.villagers, N = hv.N, H = (x, z) => S.h[(((z % N) + N) % N) * N + (((x % N) + N) % N)];
      // the flattest open ground near the start
      let best = [sx, sy], bs = 1e9;
      for (let dz = -14; dz <= 14; dz++) for (let dx = -14; dx <= 14; dx++) {
        const x = sx + dx, z = sy + dz, h0 = H(x, z);
        let bad = h0 < 1 ? 1e4 : 0;
        for (let j = -3; j <= 3; j++) for (let i = -4; i <= 4; i++) bad += Math.abs(H(x + i, z + j) - h0) * 5 + (S.tree[(z + j) * N + x + i] ? 3 : 0) + (S.rock[(z + j) * N + x + i] ? 3 : 0);
        for (const b of [...S.homes, ...S.structs]) if (Math.hypot(b.x - x, b.y - z) < 6) bad += 60;
        bad += Math.hypot(dx, dz) * 0.3;
        if (bad < bs) [best, bs] = [[x + 0.5, z + 0.5], bad];
      }
      for (let j = -4; j <= 4; j++) for (let i = -5; i <= 5; i++) { const k = ((best[1] | 0) + j) * N + (best[0] | 0) + i; S.tree[k] = 0; S.rock[k] = 0; }
      hv.renderer.onEvent({ k: 'flora', tiles: [] });
      const cols = C || Math.ceil(Math.sqrt(clips.length * 1.9)), rows = Math.ceil(clips.length / cols), proto = S.vills[0];
      S.vills.length = 0;
      S.pet = null;
      window.__pose = {};
      clips.forEach((k, i) => {
        const id = ids[i] ?? 101 + i * 7, x = best[0] + ((i % cols) - (cols - 1) / 2) * 0.62, y = best[1] + (((i / cols) | 0) - (rows - 1) / 2) * 0.8;
        const role = roles[i % Math.max(1, roles.length)] ?? 'settler';
        S.vills.push({ ...proto, id, type: 'settler', role, job: null, home: null, x, y, px: x, py: y, tx: x, ty: y, think: 1e9, face: Math.PI / 2 - turn, st: '', mv: false, wave: 0, dizzy: 0, carry: k === 'haul' ? 1 : 0, sk: i % 5, c: i % 4, tribe: 0 });
        window.__pose[id] = k;
      });
      V.force = (v) => window.__pose[v.id];
      sim.tick = () => { if (march) for (const v of S.vills) { v.px = v.x; v.py = v.y; v.x += Math.cos(v.face) * 0.1 * march; v.y += Math.sin(v.face) * 0.1 * march; v.mv = true; } };
      return best;
    }, [clips, roles, sx, sy, (opts.ids ?? '').split(',').filter(Boolean).map(Number), Number(opts.cols ?? 0), Number(opts.turn ?? 0), Number(opts.march ?? 0)]);
    await page.evaluate(() => window.__hv.renderer.villagers.ready);
    await page.mouse.move(4, 4);
    await look(c[0], c[1] + Number(opts.fwd ?? 0), Number(opts.zoom ?? 0), Number(opts.yaw ?? 0));
    await page.evaluate(([f, up]) => {
      const r = window.__hv.rig, c = r.camera, a = r.apply.bind(r);
      c.fov = f;
      r.apply = () => { a(); c.lookAt(r.fx, window.__hv.groundAt(((r.fx % window.__hv.N) + window.__hv.N) % window.__hv.N, ((r.fz % window.__hv.N) + window.__hv.N) % window.__hv.N) + up, r.fz); c.updateProjectionMatrix(); c.updateMatrixWorld(); };
    }, [Number(opts.fov ?? 20), Number(opts.up ?? 0.3)]);
    await settle(12);
    const n = Number(opts.frames ?? 1);
    for (let i = 0; i < n; i++) { await shot('folk' + (n > 1 ? i : '')); await settle(Number(opts.gap ?? 3)); }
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
