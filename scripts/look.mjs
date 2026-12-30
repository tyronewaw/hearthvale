// Look closely at the world: takes screenshots of named views with the clock stepped by hand, so
// frames are exact and repeatable, and (with --seq n) saves n back-to-back frames of one view
// and reports how much each differs from the last (for spotting flicker).
// Usage: node scripts/look.mjs [view …] [--q high] [--ui] [--scale 2] [--tag x] [--seq 6 [--still 1]] [--size 1280x800]
import { writeFileSync } from 'node:fs';
import { openStage } from './stage.mjs';

const argv = process.argv.slice(2), opts = {}, names = [];
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--ui') opts.ui = true;
  else if (argv[i].startsWith('--')) opts[argv[i].slice(2)] = argv[++i];
  else names.push(argv[i]);
}
/** zoom, yaw, time of day, day (season = day / 3), and an offset of the focus from the Hearth. */
const VIEWS = {
  globe: [1.7, 0.7, 0.45, 4],   village: [0.22, 0.7, 0.45, 4], close: [0.08, 1.1, 0.42, 4], wide: [0.6, 0.7, 0.4, 4], far: [1, 0.7, 0.45, 4],
  low: [0, 2.6, 0.36, 4], shore: [0.12, 0.6, 0.42, 4, 'beach'], sea: [0.02, 5.6, 0.66, 4, 'beach'], lagoon: [0.1, 3.4, 0.45, 4, 'beach'], coast: [0.45, 5.2, 0.4, 4, 4, 14],
  dawn: [0.2, 4.2, 0.262, 4], dusk: [0.2, 2.2, 0.735, 4], night: [0.22, 0.7, 0.93, 4], autumn: [0.3, 0.3, 0.45, 7], winter: [0.3, 0.3, 0.45, 10],
  field: [0.04, 0.9, 0.45, 4, 8, 0], harvest: [0.04, 0.9, 0.42, 7, 8, 0], stubble: [0.04, 0.9, 0.42, 10, 8, 0], sprout: [0.04, 0.9, 0.42, 1, 8, 0],
  twigs: [0.05, 0.3, 0.45, 10, 5, 5], spring: [0.2, 0.9, 0.42, 13], woods: [0.12, 5.4, 0.4, 4, 'woods'], leaves: [0.02, 5.4, 0.45, 4, 'woods'], peak: [0.3, 1.5, 0.42, 4, 'peak'], red: [0.25, 0.7, 0.45, 4, 'red'], hearth: [-1, 0.9, 0.44, 4],
  // the sky: the sun going down, the moon coming up over the sea, stars over the village
  sunset: [0.05, 1.97, 0.752, 4, 'west'], sundown: [0.05, 1.97, 0.772, 4, 'west'], moonrise: [0.05, 4.0, 0.84, 4, 'east'], stars: [0, 0.7, 0.97, 4], moonhome: [0, 3.5, 0.98, 4], starsea: [0.03, 4.31, 0.02, 5, 'east'], sunup: [0.05, 4.31, 0.262, 4, 'east'],
  afterglow: [0.05, 1.97, 0.79, 4, 'west'], farnight: [1, 1.97, 0.9, 4], fardusk: [1, 1.97, 0.76, 4], fullmoon: [0.05, 4.08, 0.9, 1, 'east'],
  // playing: blessings, a building site under the pointer, a thing in flight, the great lodge
  rain: [0.16, 0.7, 0.45, 4], festival: [0.12, 0.9, 0.79, 4], bloom: [0.1, 0.7, 0.45, 4, 6, 4], ghost: [0.14, 0.7, 0.45, 4], lodge: [0.03, 0.9, 0.42, 4, 'lodge'], redfest: [0.2, 0.7, 0.8, 4, 'red'],
  grip: [0.1, 0.7, 0.42, 4], point: [0.1, 0.7, 0.42, 4], folk: [0, 0, 0.36, 4, 'folk'], hand: [0.1, 0.7, 0.42, 4], pet: [0, 0.7, 0.36, 4, 'pet'],
};
const [w, h] = (opts.size ?? '1280x800').split('x').map(Number);
const { page, finish } = await openStage({ width: w, height: h, scale: Number(opts.scale) || 1, query: `&seed=${opts.seed ?? 42}&q=${opts.q ?? 'high'}${opts.flags ? '&' + opts.flags : ''}` });
try {
  await page.evaluate((days) => {
    const hv = window.__hv, sim = hv.sim(), S = sim.S, [sx, sy] = S.start;
    sim.sandbox = true;
    window.__hv.setTime(150 * 0.3);
    hv.ff(150 * 3);
    for (const [k, dx, dy] of [['farm', 5, 0], ['lumber', -5, 2], ['shrine', 0, 6]]) {
      outer: for (let r = 0; r < 12; r++) for (let a = 0; a < 16; a++)
        if (sim.build(k, sx + dx + Math.round(Math.cos((a / 16) * Math.PI * 2) * r), sy + dy + Math.round(Math.sin((a / 16) * Math.PI * 2) * r))) break outer;
    }
    S.wood = 200;
    hv.ff(days);
    // finish in the morning, with everyone up and about
    hv.ff((((0.36 - (S.t / 150) % 1) + 1) % 1) * 150);
    window.__step();
  }, Number(opts.grow) || 90);
  for (const name of names.length ? names : ['village', 'close', 'wide', 'shore']) {
    const [zoom, yaw, tod, day, ox = 0, oy = 0] = VIEWS[name];
    if (name === 'folk') await page.mouse.move(5, h - 5);
    if (['hand', 'grip', 'point', 'rain', 'ghost'].includes(name)) await page.mouse.move(w * 0.46, h * 0.52);
    await page.evaluate(({ zoom, yaw, tod, day, ox, oy, ui, kind, name }) => {
      const hv = window.__hv, S = hv.sim().S, r = hv.rig, N = hv.N;
      const u = { field: 0.62, harvest: 1, stubble: 0, sprout: 0.15 }[name];
      if (u !== undefined) for (const t of hv.sim().crops) S.grown[t] = u;
      let [x, y] = S.start;
      if (ox === 'peak') { let b = 0; S.h.forEach((v, i) => { if (v > b) { b = v; x = i % N; y = (i / N) | 0; } }); }
      else if (ox === 'woods') { // the thickest leafy wood near home
        let b = 0;
        for (let j = -30; j <= 30; j++) for (let i = -30; i <= 30; i++) { let n = -Math.hypot(i, j) * 0.12; for (let k = 0; k < 25; k++) n += S.tree[((S.start[1] + j + (k % 5) - 2 + N) % N) * N + ((S.start[0] + i + ((k / 5) | 0) - 2 + N) % N)] === 1; if (n > b) { b = n; x = (S.start[0] + i + 2 + N) % N; y = (S.start[1] + j + 3 + N) % N; } }
      } else if (ox === 'beach') { // the nearest shore to home
        const [hx, hy] = S.start, at = (a, b) => S.h[((b + N) % N) * N + ((a + N) % N)];
        let best = 1e9;
        for (let i = -30; i <= 30; i++) for (let j = -30; j <= 30; j++) if (at(hx + i, hy + j) && !at(hx + i + 1, hy + j) && Math.hypot(i, j) < best) { best = Math.hypot(i, j); x = (hx + i + N) % N; y = (hy + j + N) % N; }
      } else if (ox === 'west' || ox === 'east') {
        // a beach near home with the widest stretch of open sea towards the setting sun, or the rising moon
        const X = ox === 'west' ? -0.92 : 0.92, Z = 0.387, at = (a, b) => S.h[((Math.round(b) + N) % N) * N + ((Math.round(a) + N) % N)];
        const [hx, hy] = S.start;
        let best = -1e9;
        for (let i = -30; i <= 30; i++) for (let j = -30; j <= 30; j++) {
          if (at(hx + i, hy + j) !== 1) continue;
          let sea = 0;
          for (let k = 2; k < 30; k++) for (const e of [-4, 0, 4]) if (!at(hx + i + X * k - Z * e, hy + j + Z * k + X * e)) sea++;
          const v = sea - Math.hypot(i, j) * 0.4;
          if (v > best) { best = v; x = (hx + i + N) % N; y = (hy + j + N) % N; }
        }
      } else if (ox === 'red') { const s = S.structs.find((o) => o.tribe === 1 && o.k === 'hearth'); x = s.x; y = s.y; }
      else if (ox === 'folk') {
        // a few of us, one of each job, lined up facing the camera
        const us = S.vills.filter((v) => v.tribe === 0).slice(0, 7), roles = ['settler', 'farmer', 'forester', 'settler', 'fisher', 'builder', 'priest'];
        hv.sim().tick = () => {};
        us.forEach((v, i) => { v.x = v.px = x + 1.6 + (i - 3) * 0.55; v.y = v.py = y - 1.9 + (i % 2) * 0.25; v.face = Math.PI / 2 + (i - 3) * 0.12; v.mv = i === 4 || i === 1; v.st = 'idle'; v.role = roles[i]; v.home = null; v.c = i; v.sk = i; });
        x += 1.6; y -= 2.2;
      } else if (ox === 'pet') {
        hv.sim().choosePet(kind ?? 'sheep', 'Wooly', x + 2, y - 2);
        const P = S.pet; x += 2; y -= 2; P.x = P.px = x + 0.5; P.y = P.py = y + 0.5; P.face = Math.PI / 2;
        hv.sim().tick = () => {};
      } else if (ox === 'lodge') {
        const h = S.homes.filter((b) => b.tribe === 0).sort((a, b) => b.lv - a.lv)[0];
        x = h.x; y = h.y;
      } else { x += ox; y += oy; }
      r.fx = x + 0.5; r.fz = y + 0.5; r.zoom = Math.max(0, zoom); r.yaw = yaw; r.apply();
      window.__hv.setTime((day - 1) * 150 + tod * 150);
      S.rains = []; S.fest = 0; S.rival.fest = 0; hv.setTool('hand');
      if (name === 'rain') { hv.sim().burst('water', x, y, 0, 0); hv.setTool('water'); }
      if (name === 'bloom') hv.sim().burst('verdant', x, y, 0, 0);
      if (name === 'festival') hv.sim().useTool('fest', x, y);
      if (name === 'redfest') S.rival.fest = 30;
      if (name === 'ghost') { hv.setTool('build'); document.getElementById('s-farm')?.click(); }
      if (!ui) for (const e of document.querySelectorAll('body > *:not(canvas)')) e.style.visibility = 'hidden';
      if (name !== 'hand') { const H = hv.renderer.hand, u = Object.getPrototypeOf(H).update, pose = { grip: 'hold', point: 'point' }[name]; if (pose) H.update = function (dt, t, tg, y, p, s) { return u.call(this, dt, t, tg, y, pose, s); }; else delete H.update; }
      // settle the camera height and effects without drawing (drawing is slow in software GL)
      window.__settle(40, 50);
      window.__step(16);
    }, { zoom, yaw, tod, day, ox, oy, ui: !!opts.ui, kind: opts.pet, name });
    if (['rain', 'ghost'].includes(name)) { // point again, now that the camera has moved
      await page.mouse.move(w * 0.6, h * 0.58);
      await page.evaluate(() => window.__settle(12, 50));
    }
    const file = `shots/look-${name}${opts.tag ?? ''}`;
    if (opts.seq) {
      const diffs = await page.evaluate(async ({ n, yaw, still }) => {
        const c = document.getElementById('cv'), k = document.createElement('canvas'), r = window.__hv.rig;
        k.width = 640; k.height = 400;
        const x = k.getContext('2d', { willReadFrequently: true }), out = [], shots = [];
        let prev = null, was = null;
        for (let i = 0; i < n; i++) {
          if (!still) r.yaw = yaw + i * 0.002;
          window.__step(16.7);
          x.drawImage(c, 0, 0, 640, 400);
          shots.push(c.toDataURL('image/jpeg', 0.92));
          const d = x.getImageData(0, 0, 640, 400).data;
          if (prev) { let s = 0, big = 0; for (let j = 0; j < d.length; j += 4) { const e = Math.abs(d[j + 1] - prev[j + 1]); s += e; if (e > 40) big++; }
            // flicker: a pixel that jumps one way and straight back again
            let flick = 0;
            if (was) for (let j = 1; j < d.length; j += 4) { const a = prev[j] - was[j], b = d[j] - prev[j]; if (a * b < 0 && Math.min(Math.abs(a), Math.abs(b)) > 25) flick++; }
            out.push([+(s / (d.length / 4)).toFixed(2), big, flick]); }
          was = prev;
          prev = d;
        }
        return { out, shots };
      }, { n: Number(opts.seq), yaw, still: opts.still === '1' });
      diffs.shots.forEach((s, i) => writeFileSync(`${file}-f${i}.jpg`, Buffer.from(s.split(',')[1], 'base64')));
      console.log(name, 'per frame [mean change, pixels over 40, pixels that jumped and jumped back]:', JSON.stringify(diffs.out));
    } else {
      if (opts.ui) await page.screenshot({ path: `${file}.png` });
      else writeFileSync(`${file}.jpg`, Buffer.from((await page.evaluate(() => { window.__step(16); return document.getElementById('cv').toDataURL('image/jpeg', 0.93); })).split(',')[1], 'base64'));
      console.log('·', name, JSON.stringify(await page.evaluate(() => window.__hv.info())));
    }
  }
} finally {
  await finish();
}
