// Hunger and harvest, looked at and played with a real mouse: a contact sheet or a picture each into shots/food-*.jpg.
// Usage: npm run foodlook -- [store door hand far field reap carry shoot over] --save village.json [--tod 0.42] [--zoom 0.03] [--yaw 0.7] [--size 1100x700] [--tag x] [--food 0] [--q high] [--at x,y]
//   store: the hungry round the food pile · door: one of each pose, from in front · hand: the hand comes near · far: from high up · over: the store fills again
//   field: a field as it stands · reap: cutting it · carry: sheaves on their way · shoot: Water poured on green shoots, frame by frame
// Make a village with: SAVE=/tmp/v7.json DAYS=7 npm run balance
import { writeFileSync } from 'node:fs';
import { openStage } from './stage.mjs';

const argv = process.argv.slice(2), opt = (k, d) => (argv.includes('--' + k) ? argv[argv.indexOf('--' + k) + 1] : d);
const names = argv.filter((a, i) => !a.startsWith('--') && !argv[i - 1]?.startsWith('--')), [w, h] = opt('size', '1100x700').split('x').map(Number), tag = opt('tag', '');
const { page, finish } = await openStage({ width: w, height: h, save: opt('save', '/tmp/v7.json') === 'new' ? null : opt('save', '/tmp/v7.json'), query: `&seed=42&q=${opt('q', 'high')}`, sandbox: true });
const frames = {};
/** Run frames; only the ones a picture is taken of are drawn, as software GL is slow. */
const step = (n = 1, ms = 33.3, seen = false) => page.evaluate(([n, ms, seen]) => { const r = window.__hv.renderer; for (let i = 0; i < n; i++) { r.draw = seen && i === n - 1; window.__step(ms); } r.draw = true; }, [n, ms, seen]);
const settle = (n = 20) => page.evaluate((n) => window.__settle(n), n);
const shot = async (name) => { await step(1, 16, true); (frames[name] ??= []).push(await page.screenshot({ type: 'jpeg', quality: 92 })); };
/** Look at a place, from the side with the fewest walls in the way (unless --yaw says which). */
const look = (x, z, zoom, only = false, face = null) => page.evaluate(([x, z, zoom, yaw, only, face]) => {
  const hv = window.__hv, r = hv.rig, S = hv.sim().S, N = hv.N, wd = (a, b) => ((((b - a) % N) + N * 1.5) % N) - N / 2;
  r.still(); r.fx = x; r.fz = z; r.zoom = zoom;
  let best = 1e9, turn = yaw;
  const walls = [...S.homes.map((b) => [b.x + 0.5, b.y + 0.5, 1.1]), ...S.structs.map((b) => [b.x + 1, b.y + 1, 1.3]), ...[...S.tree.keys()].filter((t) => S.tree[t]).map((t) => [t % N + 0.5, Math.floor(t / N) + 0.5, 0.7])].map(([a, b, w]) => [wd(x, a), wd(z, b), w]).filter(([a, b]) => Math.hypot(a, b) < 14 && Math.hypot(a, b) > 0.8);
  if (yaw === null) for (let i = 0; i < 24; i++) {
    r.yaw = (i / 24) * Math.PI * 2; r.apply();
    const c = r.camera.position, dx = c.x - x, dz = c.z - z, d = Math.hypot(dx, dz);
    const L = hv.renderer.sky.dir;
    let n = 0.5 - 0.5 * (dx * L.x + dz * L.z) / d; // (with the light behind us, and what they are doing in front)
    if (face !== null) n += 1.4 - 1.4 * Math.cos(Math.atan2(dx, dz) - face - 0.5);
    for (const [a, b, w] of walls) { const t = (a * dx + b * dz) / d, off = Math.abs(a * dz - b * dx) / d; if (t > 0 && t < d + 1 && off < w + t * 0.35) n += 1 / (0.6 + off); }
    if (n < best) { best = n; turn = r.yaw; }
  }
  r.yaw = turn; r.apply(); if (!only) window.__settle(20);
  return best;
}, [x, z, Number(opt('zoom', zoom)), opt('yaw', null) === null ? null : Number(opt('yaw', 0)), only, face]);
const at = (x, z, up = 0) => page.evaluate(([x, z, up]) => {
  const hv = window.__hv, r = hv.rig, N = hv.N, wd = (a, b) => ((((b - a) % N) + N * 1.5) % N) - N / 2, wx = r.fx + wd(r.fx, x), wz = r.fz + wd(r.fz, z), V = r.camera.position.clone();
  V.set(wx, hv.groundAt(x, z) + up - hv.bendDrop(wx, wz), wz).project(r.camera);
  return { x: ((V.x + 1) / 2) * innerWidth, y: ((1 - V.y) / 2) * innerHeight };
}, [x, z, up]);
/** Let `s` seconds go by with this much in the store. */
const wait = (s, food) => page.evaluate(([s, food]) => { const hv = window.__hv, S = hv.sim().S; for (let i = 0; i < s; i++) { if (food !== null) S.food = food; hv.ff(1); } if (food !== null) S.food = food; }, [s, food]);
const clock = (tod) => page.evaluate((tod) => window.__hv.setTime((Math.floor(window.__hv.sim().S.t / 150) + tod) * 150), tod);
const tod = Number(opt('tod', 0.42)), food = Number(opt('food', 0));
try {
  // (--save new: a farm of its own on open ground, for a clear view of the work)
  if (opt('save') === 'new') await page.evaluate(() => {
    const hv = window.__hv, sim = hv.sim(), S = sim.S, [sx, sy] = S.start;
    hv.setTime(150 * 0.3);
    out: for (let r = 7; r < 16; r++) for (let a = 0; a < 16; a++) if (sim.build('farm', sx + Math.round(Math.cos(a * 0.3927) * r), sy + Math.round(Math.sin(a * 0.3927) * r))) break out;
    const f = S.structs.find((s) => s.k === 'farm' && s.tribe === 0);
    f.got = 99; f.prog = 0.999; for (let i = 0; i < 60 && f.prog < 1; i++) hv.ff(1);
    for (const v of S.vills.filter((v) => v.tribe === 0).slice(0, 3)) { sim.grab(v.id); sim.drop(f.x + 1, f.y + 2.2); }
    hv.ff(2);
  });
  const info = await page.evaluate(() => {
    const hv = window.__hv, sim = hv.sim(), S = sim.S;
    S.fest = 0;
    const farm = S.structs.filter((s) => s.k === 'farm' && s.prog >= 1 && s.tribe === 0).sort((a, b) => S.vills.filter((v) => v.job === b.id).length - S.vills.filter((v) => v.job === a.id).length)[0];
    return { food: hv.stores().find((s) => s.k === 'food'), farm: farm && { x: farm.x + 1, y: farm.y + 1, id: farm.id }, pop: S.vills.length, N: hv.N, grown: !!S.grown };
  });
  console.log(JSON.stringify(info));
  if (!argv.includes('--ui')) await page.addStyleTag({ content: 'body > *:not(canvas), body > *:not(canvas) * { visibility: hidden !important }' });
  await page.mouse.move(w - 6, 6);
  const farmhands = () => page.evaluate(() => { const S = window.__hv.sim().S, S_FARMS = new Set(S.structs.filter((s) => s.k === 'farm' && s.tribe === 0).map((s) => s.id)); return S.vills.filter((v) => S_FARMS.has(v.job) && !v.in).map((v) => ({ id: v.id, x: v.x, y: v.y, st: v.st, sheaf: v.sheaf, carry: v.carry, chop: !!v.chop })); });
  const paint = (u) => page.evaluate(([id, u, N]) => { const sim = window.__hv.sim(), S = sim.S, f = S.structs.find((s) => s.id === id); if (!S.grown) return; for (const t of sim.crops) { const x = t % N, y = (t / N) | 0; if (u === 1 || (Math.abs(x - f.x - 0.5) < 3 && Math.abs(y - f.y - 0.5) < 3)) S.grown[t] = u < 0 ? ((x * 7 + y * 13) % 10) / 10 : u; } }, [info.farm.id, u, info.N]);
  for (const name of names.length ? names : ['store', 'field']) {
    if (['store', 'door', 'hand', 'far', 'over'].includes(name)) {
      await clock(Math.max(0.22, Math.min(tod, 0.7) - 0.28));
      await wait(42, food);
      if (tod > 0.7) await clock(tod);
    } else await clock(tod);
    if (name === 'store') { await look(info.food.x, info.food.z ?? info.food.y, 0.02, 0.7); await shot(name); }
    if (name === 'far') { await look(info.food.x, info.food.z ?? info.food.y, 0.14, 0.7); await shot(name); }
    if (name === 'door') { await look(info.food.x, info.food.z ?? info.food.y, 0.05, true); await step(4); }
    if (name === 'door') for (const clip of ['beg', 'hungry', 'spent']) { // one of each, from in front
      const l = await page.evaluate((clip) => { const hv = window.__hv, S = hv.sim().S, A = hv.renderer.villagers.acts; return S.vills.filter((v) => v.st === 'beg' && !v.in && A.get(v.id)?.clip === clip).slice(0, 14).map((v) => ({ id: v.id, x: v.x, y: v.y, yaw: A.get(v.id).yaw })); }, clip);
      let who = null, least = 1e9;
      for (const v of l) { const n = await look(v.x, v.y, 0, true, v.yaw); if (n < least) { least = n; who = v; } }
      console.log(clip, l.length, least);
      if (who) { await look(who.x, who.y, 0, true, who.yaw); await step(3); await shot(name); }
    }
    if (name === 'hand') {
      const p = opt('at') ? opt('at').split(',').map(Number) : await page.evaluate(() => { const S = window.__hv.sim().S, l = S.vills.filter((v) => v.st === 'beg' && !v.in); let b = null, n = -1; for (const v of l) { const f = window.__hv.stores().find((s) => s.k === 'food'); if (Math.hypot(v.x - f.x, v.y - (f.z ?? f.y)) < 4) continue; const k = l.filter((o) => Math.hypot(o.x - v.x, o.y - v.y) < 3).length; if (k > n) { n = k; b = [v.x, v.y, k, l.length]; } } return b; });
      console.log(name, p);
      if (!p) continue;
      await look(p[0], p[1], 0.01);
      console.log('yaw', await page.evaluate(() => window.__hv.rig.yaw));
      const q = await at(p[0], p[1], 0.3); await page.mouse.move(q.x + 90, q.y + 60); await settle(80);
      await shot(name);
    }
    if (name === 'over') { await look(info.food.x, info.food.z ?? info.food.y, 0.03, 0.7); await shot(name); await wait(9, 200); await settle(4); await shot(name); await wait(16, 200); await settle(4); await shot(name); }
    if (name === 'field') { await paint(-1); await look(info.farm.x, info.farm.y, 0.03, 0.9); await shot(name); }
    if (name === 'ages') for (const u of [0, 0.25, 0.5, 0.75, 1]) { await paint(u); if (!frames.ages) await look(info.farm.x, info.farm.y, 0.03); await page.waitForTimeout(550); await settle(2); /* (fields are laid out afresh twice a second, by the real clock) */ await shot(name); }
    if (name === 'reap' || name === 'carry') {
      await paint(1);
      let who = null, least = 1e9;
      for (let i = 0; i < 40 && (i < 12 || !who); i++) { // whoever is out in the open
        await wait(2, null);
        for (const v of (await farmhands()).filter((v) => (name === 'reap' ? v.chop && v.st === 'work' : v.carry && v.sheaf))) {
          const n = await look(v.x, v.y, name === 'reap' ? 0 : 0.01, true);
          if (n < least) { least = n; who = v; }
        }
        if (who && least < 0.5) break;
      }
      console.log(name, JSON.stringify(who));
      if (!who) continue;
      const spot = async () => { who = (await farmhands()).find((v) => v.id === who.id) ?? who; return page.evaluate((id) => window.__hv.renderer.villagers.acts.get(id)?.yaw ?? null, who.id); };
      await look(who.x, who.y, 0, true); await step(3);
      let yaw = await spot(); await look(who.x, who.y, 0, true, yaw);
      for (let i = 0; i < (name === 'reap' ? 6 : 4); i++) { // reaping from one place, carrying walked along with
        if (name === 'carry') { yaw = await spot(); await look(who.x, who.y, 0, true, yaw); }
        await shot(name); await step(24);
      }
    }
    if (name === 'shoot') {
      await paint(0.12);
      await look(info.farm.x, info.farm.y, 0.05, 0.9);
      await page.evaluate(() => { const S = window.__hv.sim().S; S.faith = 900; });
      const p = await at(info.farm.x + 2, info.farm.y, 0);
      await page.keyboard.press('4');
      await page.mouse.move(p.x, p.y);
      await step(8);
      await shot(name);
      await page.mouse.down();
      for (let i = 0; i < 7; i++) { await step(9); await page.mouse.move(p.x - 26 * i, p.y - 6 * i); await shot(name); }
      await page.mouse.up();
      await step(40);
      await shot(name);
    }
  }
  for (const [name, l] of Object.entries(frames)) {
    const url = await page.evaluate(async ([l, w, h]) => {
      const cols = l.length < 2 ? 1 : l.length < 5 ? 2 : 3, k = cols > 1 ? 0.62 : 1, c = document.createElement('canvas');
      c.width = w * k * cols; c.height = h * k * Math.ceil(l.length / cols);
      for (const [i, b] of l.entries()) { const im = new Image(); im.src = 'data:image/jpeg;base64,' + b; await im.decode(); c.getContext('2d').drawImage(im, (i % cols) * w * k, Math.floor(i / cols) * h * k, w * k, h * k); }
      return c.toDataURL('image/jpeg', 0.9);
    }, [l.map((b) => b.toString('base64')), w, h]);
    writeFileSync(`shots/food-${name}${tag && '-' + tag}.jpg`, Buffer.from(url.split(',')[1], 'base64'));
    console.log(`shots/food-${name}${tag && '-' + tag}.jpg`);
  }
} finally { await finish(); }
