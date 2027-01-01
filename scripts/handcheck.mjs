// Plays the things that go wrong between the hand, the mouse and the view, with a real mouse and the clock stepped by hand, and says how each went.
//   node scripts/handcheck.mjs [--kinds monkey,sheep --size 0.05 (for touch)] [--only feed,guest,seam,horizon,follow,wall,ground,crowd,flick,rest,creature,small,house,touch,banner] [--tag before]      pictures: shots/hc-*.jpg
import { writeFileSync } from 'node:fs';
import { openStage } from './stage.mjs';
const o = {}; const av = process.argv.slice(2); for (let i = 0; i < av.length; i += 2) o[av[i].slice(2)] = av[i + 1];
const { page, finish } = await openStage({ query: '&seed=42&q=low' });
const only = o.only?.split(','), tag = o.tag ?? 'now', W = 1280, H = 800;
const step = (n = 1, ms = 16) => page.evaluate(([n, ms]) => window.__settle(n, ms), [n, ms]);
const shot = async (name) => { const u = await page.evaluate(() => { window.__step(16); return document.getElementById('cv').toDataURL('image/jpeg', 0.92); }); writeFileSync(`shots/hc-${name}-${tag}.jpg`, Buffer.from(u.split(',')[1], 'base64')); };
const ev = (f, a) => page.evaluate(f, a);
await ev(() => { const hv = window.__hv, S = hv.sim().S; hv.setTime(45); hv.ff(150 * 3); S.wood = 400; S.food = 400; hv.setTime(Math.floor(S.t / 150) * 150 + 0.42 * 150); hv.sim().drain(); });
await step(10, 33);
for (let i = 0; i < 100 && !(await ev(() => window.__hv.physicsReady())); i++) await new Promise((r) => setTimeout(r, 100));
await ev(() => {
  const hv = window.__hv, N = hv.N, r = hv.rig;
  const T = (window.T = {
    wd: (a, b) => ((((b - a) % N) + N * 1.5) % N) - N / 2,
    look: (x, z, zoom, yaw = 0.7, tilt = 0) => { r.still(); r.fx = x; r.fz = z; r.zoom = zoom; r.yaw = yaw; r.tilt = tilt; r.apply(); window.__settle(30); },
    /** Where a place in the world is on the screen. */
    px: (x, z, up = 0) => { const wx = r.fx + T.wd(r.fx, x), wz = r.fz + T.wd(r.fz, z), v = r.camera.position.clone().set(wx, hv.groundAt(x, z) + up - hv.bendDrop(wx, wz), wz).project(r.camera); return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight]; },
    /** Where the drawn hand's fingertips are on the screen. */
    tip: () => { const h = hv.renderer.hand, v = r.camera.position.clone(), w = v.clone(); h.tip(0, v); h.tip(1, w); v.add(w).multiplyScalar(0.5); v.y -= hv.bendDrop(v.x, v.z); v.project(r.camera); return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight]; },
    home: () => hv.sim().S.homes.filter((h) => h.tribe === 0).sort((a, b) => b.lv - a.lv)[0],
  });
});
const bad = [];
const say = (what, ok, more) => { console.log(`${ok ? '  ok ' : 'FAULT'}  ${what}: ${more}`); if (!ok) bad.push(what); };
const part = async (name, f) => { if (only && !only.includes(name)) return; await ev(() => window.__hv.timeOfDay(0.4)); await f(); await ev(() => { const S = window.__hv.sim().S; S.held = null; window.__hv.setTool('hand'); }); await page.mouse.move(640, 400); await step(5); };
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

await part('feed', async () => {
  const got = { click: 0, pour: 0 }, n = 5;
  for (const how of ['click', 'pour']) for (let i = 0; i < n; i++) {
    const p = await ev((i) => { const S = window.__hv.sim().S, hs = S.homes.filter((h) => h.tribe === 0), h = hs[(i * 7) % hs.length]; window.__home = h; window.__gifts = 0; const sim = window.__hv.sim(); if (!sim.__e) { sim.__e = sim.emit; sim.emit = (e) => { if (e.k === 'gift' && e.to === 'home') window.__gifts++; return sim.__e.call(sim, e); }; } T.look(h.x + 0.5, h.y + 0.5, 0.12, 0.7 + i); S.held = { k: 'food', n: 20 }; window.__food = S.food; return T.px(h.x + 0.5, h.y + 0.5, 0.2); }, i);
    await page.mouse.move(p[0] - 90, p[1] - 40, { steps: 4 }); await step(20);
    await page.mouse.move(p[0], p[1], { steps: 4 }); await step(40);
    await page.mouse.down(); await step(how === 'pour' ? 120 : 2); await page.mouse.up();
    await step(150); if (!i) await shot(`feed-${how}`); await step(470);
    got[how] += (await ev(() => window.__gifts > 0)) ? 1 : 0;
  }
  say('Food put down on a home stays there', got.click === n && got.pour === n, `clicked ${got.click}/${n}, poured ${got.pour}/${n}`);
});

await part('guest', async () => {
  await ev(async () => { window.P = await import('/src/sim/people.ts'); });
  let in_ = 0; const n = 4;
  for (let i = 0; i < n; i++) {
    const p = await ev((i) => { const S = window.__hv.sim().S, ours = S.vills.filter((v) => v.tribe === 0 && v.type === 'resident'), find = () => S.homes.filter((h) => h.tribe === 0).flatMap((h) => { const v = ours.find((v) => v.home !== h.id && window.P.roomFor(S, v, h)); return v ? [[h, v]] : []; }), pairs = find().length ? find() : (S.homes.filter((h) => h.tribe === 0).forEach((h) => (h.lv = 5)), find()), [h, v] = pairs[(i * 3) % pairs.length]; // (a full village gets bigger houses first)
       window.__h = h; window.__v = v; T.look(h.x + 0.5, h.y + 0.5, 0.12, 0.7 + i); S.vills.splice(S.vills.indexOf(v), 1); S.held = { k: 'v', v }; return T.px(h.x + 0.5, h.y + 0.5, 0.2); }, i);
    await page.mouse.move(p[0] - 90, p[1] - 40, { steps: 4 }); await step(20); await page.mouse.move(p[0], p[1], { steps: 4 }); await step(40);
    if (!i) await shot('guest');
      await ev(() => { const sim = window.__hv.sim(), l = sim.landed; window.__in = 0; sim.landed = (...a) => { l.apply(sim, a); if (a[0].v === window.__v) { window.__in = window.__v.home === window.__h.id ? 1 : 0; if (!window.__in) window.__why = [a[1], a[2], a[3], window.__h.x, window.__h.y, window.__h.pop, window.__h.lv, window.__v.job]; } delete sim.landed; }; window.__hv.letGo(); }); await step(150);
    in_ += await ev(() => window.__in);
  }
  say('Somebody put down on a home moves in', in_ === n, `${in_}/${n} ${JSON.stringify(await ev(() => window.__why ?? ''))}`);
});

await part('seam', async () => {
  for (const [name, dx, dz] of [['x', 1, 0], ['z', 0, 1]]) {
    const r = await ev(([dx, dz]) => { const hv = window.__hv, S = hv.sim().S, N = hv.N, v = S.vills.find((v) => v.tribe === 0 && !v.in); T.look(dx ? N - 0.6 : 100, dz ? N - 0.6 : 100, 0.2, 0); S.vills.splice(S.vills.indexOf(v), 1); S.held = { k: 'v', v }; return true; }, [dx, dz]);
    await page.mouse.move(640, 420); await step(40);
    const far = await ev(([dx, dz]) => { const hv = window.__hv, h = hv.renderer.hand, r = hv.rig; let off = 0, sp = 0; for (let i = 0; i < 40; i++) { r.fx += dx * 0.05; r.fz += dz * 0.05; r.apply(); window.__settle(1, 16); off = Math.max(off, Math.hypot(h.pos.x - r.fx, h.pos.z - r.fz)); sp = Math.max(sp, h.vel.length()); } return [off, sp, hv.sim().S.held?.k]; }, [dx, dz]);
    say(`The hand crosses the ${name} seam`, far[0] < 12 && far[1] < 12, `furthest from the view ${far[0].toFixed(1)} tiles, fastest ${far[1].toFixed(1)}/s`);
  }
});

await part('horizon', async () => {
  for (const [name, zoom, tilt] of [['close', 0.1, -0.3], ['middle', 0.35, -0.35], ['far', 0.9, -0.45]]) {
    let most = 0, wheel = 0, gone = 0;
    for (const y0 of [60, 130, 200, 260, 320]) {
      await ev(([zoom, tilt]) => T.look(120, 120, zoom, 0.7, tilt), [zoom, tilt]);
      const d = await ev(() => window.__hv.rig.dist);
      await page.mouse.move(640, y0); await step(3);
      let was = await ev(() => [window.__hv.rig.fx, window.__hv.rig.fz]);
      await page.mouse.down({ button: 'right' });
      for (let i = 1; i <= 20; i++) { await page.mouse.move(640, y0 + i * 6); await step(1); const at = await ev((w) => { const r = window.__hv.rig; return [r.fx, r.fz, Math.hypot(T.wd(w[0], r.fx), T.wd(w[1], r.fz))]; }, was); most = Math.max(most, at[2] / d); was = at; }
      await page.mouse.up({ button: 'right' });
      await ev(([zoom, tilt]) => T.look(120, 120, zoom, 0.7, tilt), [zoom, tilt]);
      for (const s of [120, -120]) { was = await ev(() => { const r = window.__hv.rig; return [r.fx, r.fz]; }); await page.mouse.wheel(0, s); await step(40); wheel = Math.max(wheel, await ev(([w, d]) => { const r = window.__hv.rig; return Math.hypot(T.wd(w[0], r.fx), T.wd(w[1], r.fz)) / d; }, [was, d])); }
    }
    say(`Dragging and zooming near the horizon, ${name}`, most < 0.6 && wheel < 1.5, `6 px of drag moved ${most.toFixed(2)} of the viewing distance at most, a notch of the wheel ${wheel.toFixed(2)}`);
  }
});

await part('follow', async () => {
  await ev(() => { const h = T.home(); T.look(h.x, h.y, 0.25); });
  await page.mouse.move(700, 430); await step(30);
  const off = () => ev(() => { const t = T.tip(); return Math.hypot(t[0] - 700, t[1] - 430); });
  const before = await off(); let most = 0;
  await ev(() => window.__hv.rig.flyTo(window.__hv.rig.fx + 14, window.__hv.rig.fz + 6));
  for (let i = 0; i < 25; i++) { await step(4); most = Math.max(most, await off()); }
  const after = await off();
  await page.keyboard.press('PageUp'); await step(40); const page1 = await off();
  say('The hand keeps up when the view moves', after < before + 12 && page1 < before + 12, `${before.toFixed(0)} px off before, ${after.toFixed(0)} after a flight (${most.toFixed(0)} at worst during), ${page1.toFixed(0)} after Page Up`);
});

await part('wall', async () => {
  const out = [];
  for (const [zoom, tilt] of [[0.02, -0.2], [0.08, -0.25], [0.15, -0.2], [0.2, 0]]) for (const up of [0.15, 0.35]) {
    const p = await ev(([zoom, tilt, up]) => { const h = T.home(); T.look(h.x + 0.5, h.y + 0.5, zoom, 0.7, tilt); const r = window.__hv.rig, s = Math.sin(r.yaw) * 0.6, c = Math.cos(r.yaw) * 0.6; return T.px(h.x + 0.5 + s, h.y + 0.5 + c, up); }, [zoom, tilt, up]);
    await page.mouse.move(p[0] - 60, p[1] + 20); await step(5); await page.mouse.move(p[0], p[1]); await step(50);
    // (somebody walking by is what it would take instead, and it follows them: let them pass)
    for (let i = 0; i < 12 && await ev(() => /Grab|Hold/.test(document.getElementById('tip').innerText)); i++) await step(30);
    const t = await ev(() => T.tip()); out.push(Math.round(dist(t, p)));
    if (zoom === 0.08 && up === 0.15) await shot('wall');
  }
  say('Pointing at a wall keeps the hand there', Math.max(...out) < 45, `off by ${out.join(', ')} px`);
});

await part('ground', async () => {
  const out = [];
  for (const [zoom, tilt] of [[0, 0], [0.05, -0.2], [0.12, 0], [0.3, 0]]) for (const [x, y] of [[640, 660], [300, 560], [1000, 650], [640, 560], [640, 420]]) {
    await ev(([zoom, tilt]) => { const S = window.__hv.sim().S; const h = S.start; T.look(h[0] + 9, h[1] + 9, zoom, 0.7, tilt); }, [zoom, tilt]);
    await page.mouse.move(x - 40, y); await step(4); await page.mouse.move(x, y); await step(50);
    out.push(`${zoom}/${x},${y}: ${Math.round(dist(await ev(() => T.tip()), [x, y]))}`);
  }
  const worst = Math.max(...out.map((s) => +s.split(': ')[1]));
  say('Pointing at open ground', worst < 45, `worst ${worst} px   ${out.filter((s) => +s.split(': ')[1] > 25).join('  ')}`);
});

await part('crowd', async () => {
  const p = await ev(() => { const hv = window.__hv, S = hv.sim().S, h = T.home(); T.look(h.x + 0.5, h.y + 0.5, 0.18, 0); const vs = S.vills.filter((v) => v.tribe === 0).slice(0, 8); for (const v of vs) S.vills.splice(S.vills.indexOf(v), 1); S.held = { k: 'v', v: vs[0], more: vs.slice(1) }; window.__most = 0; return T.px(h.x + 0.5, h.y + 0.5, 0.3); });
  await page.mouse.move(p[0] - 330, p[1] - 30); await step(40);
  await page.mouse.move(p[0] - 250, p[1] - 30); await step(1); await page.mouse.move(p[0] - 160, p[1] - 30); await step(1); await page.mouse.down(); await page.mouse.move(p[0] - 90, p[1] - 30); await step(1); await page.mouse.up();
  let walls = 0, flew = 0;
  for (let i = 0; i < 40; i++) { await step(1); const n = await ev(() => { const f = window.__hv.flying?.(); return f ?? [0, 0]; }); if (n[0]) { flew = Math.max(flew, n[0]); walls = Math.max(walls, n[1]); } }
  say('A thrown crowd has walls to hit', flew > 1 && walls > 0, `${flew} in the air, ${walls} walls`);
});

await part('flick', async () => {
  const out = {};
  for (const [name, zoom, px, wait] of [['placed from high up', 0.9, 6, 1], ['placed close to', 0.1, 6, 1], ['gentle flick', 0.3, 14, 1], ['flick', 0.3, 34, 1], ['hard flick', 0.3, 80, 1]]) {
    await ev((zoom) => { const hv = window.__hv, S = hv.sim().S; T.look(S.start[0] + 9, S.start[1] + 9, zoom); S.held = { k: 'rock', rock: 1 }; }, zoom);
    await page.mouse.move(400, 420); await step(40);
    for (let i = 1; i <= 8; i++) { await page.mouse.move(400 + i * px, 420); await step(wait, 16); }
    await page.mouse.down(); await step(1); await page.mouse.up(); await step(1);
    const l = await ev(() => { const l = window.__hv.lastThrow(); return l && [l.thrown, Math.hypot(l.vx, l.vz)]; });
    out[name] = l?.[0] ? l[1].toFixed(1) : 'put down';
    await step(620);
  }
  say('How hard it throws follows the mouse', out['placed from high up'] === 'put down' && out['placed close to'] === 'put down' && +out['gentle flick'] < +out.flick && +out.flick < +out['hard flick'], JSON.stringify(out));
});

await part('rest', async () => {
  const out = {};
  for (const k of ['v', 'rock', 'tree', 'food']) {
    out[k] = await ev((k) => { const hv = window.__hv, S = hv.sim().S; 
      // over level land, throwing the way there is most of it
      let best = [0, -1]; for (let a = 0; a < 16; a++) { let n = 0; for (let d = 3; d < 18; d++) { const g = hv.groundAt(S.start[0] + 6 + Math.cos(a * 0.3927) * d, S.start[1] + Math.sin(a * 0.3927) * d); if (g > 0.35) n++; else break; } if (n > best[1]) best = [a * 0.3927, n]; }
      T.look(S.start[0] + 6, S.start[1], 0.3); window.__settle(5);
      if (k === 'v') { const v = S.vills.find((v) => v.tribe === 0); S.vills.splice(S.vills.indexOf(v), 1); S.held = { k, v }; } else S.held = k === 'rock' ? { k, rock: 1 } : k === 'tree' ? { k, tree: 1 } : { k, n: 10 };
      window.__settle(20, 16); hv.throwHeld(Math.cos(best[0]) * 9, Math.sin(best[0]) * 9); let t = 0; while (S.flying?.length && t < 12) { window.__settle(1, 16); t += 0.016; } return t.toFixed(1); }, k);
  }
  say('Things come to rest', Object.values(out).every((t) => +t < 5), JSON.stringify(out));
});

await part('creature', async () => {
  const out = [];
  await ev(() => { const sim = window.__hv.sim(), S = sim.S, h = T.home(); if (!S.pet) sim.choosePet('monkey', 'Pip', h.x + 3, h.y + 3); });
  for (let i = 0; i < 100 && !(await ev(() => !!window.__hv.renderer.pet.creature)); i++) { await step(2); await new Promise((r) => setTimeout(r, 100)); }
  await ev(() => { const P = window.__hv.sim().S.pet; P.mode = 'stay'; P.post = [P.x, P.y]; }); await step(200); // (until it stands still)
  // (dash across to it with a basket, then click this many milliseconds later; the last is still on the move, so that is a throw)
  for (const wait of [160, 330, 600, 0]) {
    const p = await ev(() => { const S = window.__hv.sim().S, P = S.pet; P.need.food = 10; P.mode = 'stay'; P.post = [P.x, P.y]; P.act = null; P.calm = 60; /* (or it is off to find itself a meal) */ T.look(P.x, P.y, 0.1); S.held = { k: 'food', n: 20 }; window.__fed = 0; const sim = window.__hv.sim(), l = sim.landed; sim.landed = (...a) => { if (a[0].k !== 'food') return l.apply(sim, a); /* (somebody the monkey flung) */ delete sim.landed; window.__fed = a[3] ? 'thrown' : Math.hypot(T.wd(a[1], P.x), T.wd(a[2], P.y)) < 0.5 ? 'fed' : 'dropped'; return l.apply(sim, a); }; return T.px(P.x, P.y, 0.45); });
    await page.mouse.move(p[0] - 420, p[1] - 60); await step(40);
    for (let i = 1; i <= 5; i++) { await page.mouse.move(p[0] - 420 + 84 * i, p[1] - 60 + 12 * i); await step(1); }
    if (wait) await step(Math.round(wait / 16));
    await page.mouse.down(); await step(2); await page.mouse.up(); for (let i = 0; i < 12 && !(await ev(() => window.__fed)); i++) await step(50);
    out.push(await ev(() => window.__fed));
    await ev(() => { delete window.__hv.sim().landed; });
  }
  say('Food for the creature, a quick move and then a click', out.slice(0, 3).every((x) => x === 'fed') && out[3] === 'thrown', `after 160, 330, 600 ms and still moving: ${out.join(', ')}`);
});

// Smacks and strokes as people really make them: short, long, curved, to and fro, begun beside it; on a creature small and large on the screen.
await part('touch', async () => {
  const G = { // [what it means, the way the hand goes in halves of the creature's width, how long it takes in ms]
    'one swipe across and off': ['slap', [[-0.5, 0], [2.2, 0.1]], 260],
    'the same, slower': ['slap', [[-0.5, 0], [2.2, 0.1]], 450],
    'smacked to and fro': ['slap', [[-0.6, 0], [1.6, 0], [-1.6, 0.1], [1.6, 0], [-1.6, 0]], 900],
    'two quick smacks on one press': ['slap', [[-0.4, 0], [1.2, 0], [-1.2, 0]], 420],
    'swung from beside it, through it': ['slap', [[-2.4, 0], [2.2, 0]], 330],
    'a curved swing': ['slap', [[-0.4, -0.2], [0.4, 0.35], [1.0, 0.25], [1.5, -0.5]], 300],
    'smacked downwards': ['slap', [[0, -0.8], [0.1, 1.4]], 260],
    'a short sharp one that stays on it': ['slap', [[-0.6, 0], [0.7, 0]], 110],
    'a gentle rub': ['stroke', [[0, 0], [0.4, 0.1], [-0.4, 0], [0.4, 0.1], [-0.4, 0], [0.3, 0]], 1800],
    'a lively rub': ['stroke', [[0, 0], [0.45, 0.1], [-0.45, 0], [0.45, 0.1], [-0.45, 0], [0.45, 0], [-0.4, 0]], 1300],
    'a quick little rub': ['stroke', [[0, 0], [0.5, 0.05], [-0.5, 0], [0.5, 0.05], [-0.5, 0], [0.5, 0.05], [-0.5, 0], [0.4, 0]], 850],
    'one long slow stroke': ['stroke', [[-0.8, -0.2], [0.8, 0.2]], 1100],
    'a slow stroke that slips off the edge': ['stroke', [[-0.6, 0], [1.3, 0.1]], 1300],
  };
  const kinds = (o.kinds ?? '').split(',').filter(Boolean), sizes = [['monkey', 0, 0.02], ['sheep', 0, 0.15], ['chicken', 1, 0.1], ['monkey', 1, 0.3], ['sheep', 2, 0.05], ['chicken', 2, 0.45]];
  for (const [kind, stage, zoom] of kinds.length ? kinds.flatMap((k) => sizes.filter((x) => !o.size || +o.size === x[2]).map(([, s, z]) => [k, s, z])) : sizes) {
    await ev(([k, st]) => { const s = window.__hv.sim(), S = s.S; S.pet = null; s.choosePet(k, 'Pip', S.start[0] + 7, S.start[1] + 7); S.pet.xp = [0, 91, 280][st]; }, [kind, stage]);
    for (let i = 0; i < 150 && !(await ev(() => !!window.__hv.renderer.pet.creature)); i++) { await step(1); await new Promise((r) => setTimeout(r, 60)); }
    const wrong = []; let wide = 0;
    for (const [name, [want, way, ms]] of Object.entries(G)) {
      let P;
      for (let turn = 0; turn < 24; turn++) { // (what is begun beside it must begin on open ground, not on a tree or somebody passing)
        const c = await ev((zoom) => {
          const hv = window.__hv, s = hv.sim(), S = s.S, p = S.pet, r = hv.rig;
          Object.assign(p, { mode: 'stay', post: [p.x, p.y], need: { food: 100, energy: 100, fun: 100 }, act: { id: 'wander', ph: 'do', tx: p.x, ty: p.y, t: 999, go: 0, tile: [p.x | 0, p.y | 0] }, last: { id: 'mischief', t: S.t }, told: undefined });
          S.held = null; window.__did = [];
          if (!s.__felt) { s.__felt = true; const a = s.stroke, b = s.scold; s.stroke = function (h) { window.__did.push(h < 0.3 ? 'pat' : 'stroke'); return a.call(s, h); }; s.scold = function (h) { window.__did.push('slap'); return b.call(s, h); }; }
          T.look(p.x, p.y, zoom); r.fx = p.x; r.fz = p.y; r.apply(); window.__settle(2);
          const q = hv.renderer.pet.centre, v = r.camera.position.clone(), side = v.clone().setFromMatrixColumn(r.camera.matrixWorld, 0), at = (v) => (v.project(r.camera), [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight]);
          const a = at(v.set(q.x, q.y, q.z)), b = at(v.set(q.x, q.y, q.z).addScaledVector(side, q.r));
          return { x: a[0], y: a[1], r: Math.hypot(b[0] - a[0], b[1] - a[1]) };
        }, zoom);
        wide = Math.round(c.r * 2);
        const a = (Math.PI / 4) * [0, 4, 2, 6, 1, 5, 3, 7][turn % 8], cs = Math.cos(a), sn = Math.sin(a), near = 1 - 0.18 * (turn >> 3);
        P = way.map(([x, y]) => [c.x + (x * cs - y * sn) * c.r * near, c.y + (x * sn + y * cs) * c.r * near]);
        if (turn < 23 && (await ev(([x, y]) => document.elementFromPoint(x, y)?.id !== 'cv', P[0]))) continue; // (nor on a panel)
        await page.mouse.move(...P[0]); await step(20); await page.mouse.down(); await step(1);
        if (!(await ev(() => window.__hv.sim().S.held))) break;
        await page.keyboard.press('Escape'); await page.mouse.up(); await step(30);
      }
      // (an arm starts slowly, is fastest halfway and slows down again)
      const legs = P.slice(1).map((p, i) => dist(p, P[i])), all = legs.reduce((a, b) => a + b);
      for (let i = 0; i < legs.length; i++) { const m = Math.max(2, Math.round((ms * legs[i]) / all / 16)); for (let k = 1; k <= m; k++) { const u = (1 - Math.cos((Math.PI * k) / m)) / 2; await page.mouse.move(P[i][0] + (P[i + 1][0] - P[i][0]) * u, P[i][1] + (P[i + 1][1] - P[i][1]) * u); await step(1); } }
      await page.mouse.up(); await step(3);
      const did = await ev(() => window.__did);
      if (!did.length || did.some((d) => d !== want)) wrong.push(`${name}: ${did.join(' ') || 'nothing'}, not a ${want}`);
      await step(70);
    }
    say(`Smacks and strokes on a ${['baby', 'young', 'grown'][stage]} ${kind} ${wide} px wide`, !wrong.length, wrong.length ? wrong.join('; ') : `${Object.keys(G).length} of ${Object.keys(G).length} felt as meant`);
  }
});

await part('small', async () => {
  const menu = () => ev(() => !!document.querySelector('#menu.show, .menu.show, .menu:not([hidden])') && getComputedStyle(document.querySelector('.menu') ?? document.body).display !== 'none' && window.__hv.menuOpen?.());
  const said = () => ev(() => document.getElementById('toast').textContent);
  await ev(() => { const h = T.home(); T.look(h.x + 4, h.y + 3, 0.2); });
  // Esc in the middle of a drawing
  await page.mouse.move(500, 420); await step(10); await page.keyboard.down('g'); for (let i = 1; i < 12; i++) { await page.mouse.move(500 + i * 12, 420 + (i % 2) * 60); await step(1); }
  const drew = await ev(() => window.__hv.drawing?.()); await page.keyboard.press('Escape'); await step(2);
  const after = await ev(() => [window.__hv.drawing?.(), window.__hv.tool(), window.__hv.menuOpen?.()]); await page.keyboard.up('g'); await step(2);
  say('Esc drops a drawing', drew === true && after[0] === false && after[1] === 'hand' && !after[2], `was drawing ${drew}, then [drawing, tool, menu] ${JSON.stringify(after)}`);
  // G with a full hand
  await ev(() => { window.__hv.sim().S.held = { k: 'wood', n: 20 }; }); await step(3); await page.keyboard.press('g'); await step(3);
  const why = await said();
  say('G with a full hand says why not', /Empty your hand/.test(why), `it says "${why.slice(0, 300)}"`);
  await page.keyboard.press('Escape'); await step(3);
  const put = await ev(() => [window.__hv.sim().S.held, window.__hv.menuOpen?.()]);
  say('Esc puts down what is in the hand, and that is all', put[0] === null && !put[1], JSON.stringify(put));
  // a Red person out of reach
  const r = await ev(() => { const S = window.__hv.sim().S, v = S.vills.find((v) => v.tribe === 1 && !v.in && v.dizzy <= 0); if (!v) return null; window.__red = v;
    // (out in the open: beside a house, the click is a knock on the house)
    const N = window.__hv.N, B = window.__hv.sim().bmap, w = (a) => ((a % N) + N) % N; let spot = null;
    for (let r = 3; r < 34 && !spot; r++) for (let a = 0; a < 20 && !spot; a++) { const x = Math.floor(w(v.x + Math.cos(a * 0.314) * r)), y = Math.floor(w(v.y + Math.sin(a * 0.314) * r)); let ok = window.__hv.groundAt(x + 0.5, y + 0.5) > 0.35; for (let j = -3; j <= 3 && ok; j++) for (let i = -3; i <= 3 && ok; i++) if (B[w(y + j) * N + w(x + i)] || S.tree[w(y + j) * N + w(x + i)]) ok = false; if (ok) spot = [x + 0.5, y + 0.5]; }
    if (spot) { [v.x, v.y] = spot; v.px = v.tx = v.x; v.py = v.ty = v.y; v.goal = null; v.think = 9; }
    T.look(v.x, v.y, 0.1); window.__knocks = 0; const sim = window.__hv.sim(), k = sim.knock.bind(sim); window.__log = []; const g = sim.grab.bind(sim); sim.grab = (id) => { const ok = g(id); window.__log.push([id === window.__red.id ? 'the one' : 'another', ok]); return ok; }; sim.knock = (...a) => { window.__knocks++; window.__log.push(['knock', a[0]?.kind ?? 'ground', a[1].toFixed(1), a[2].toFixed(1), window.__red.x.toFixed(1), window.__red.y.toFixed(1), window.__red.in, window.__red.dizzy.toFixed(1)]); return k(...a); }; window.__hv.speed?.(0); return T.px(v.x, v.y, 0.3); });
  if (!r) say('Clicking a Red person you may not take does nothing else', false, 'there was no Red person about');
  else { await page.mouse.move(r[0], r[1]); await step(2); const q = await ev(() => T.px(window.__red.x, window.__red.y, 0.3)); await page.mouse.move(q[0], q[1]); await step(1); await page.mouse.down(); await step(1); await page.mouse.up(); await step(80); const k = await ev(() => [window.__knocks, window.__hv.sim().S.held?.k ?? null]); say('Clicking a Red person you may not take does nothing else', k[0] === 0 && k[1] === null, `knocks ${k[0]}, held ${k[1]} ${JSON.stringify(await ev(() => window.__log))}`); }
});

// The prayer banner by the Hearth: taken hold of wherever its cloth can be seen, pulled up and down, clicked up a step, and let be.
await part('banner', async () => {
  const at = (side = 0, up = 0) => ev(([side, up]) => { const hv = window.__hv, r = hv.rig, B = hv.renderer.banner, F = B.foot, wx = r.fx + T.wd(r.fx, F.x) + B.across.x * B.half.w * side * B.size, wz = r.fz + T.wd(r.fz, F.z) + B.across.z * B.half.w * side * B.size, v = r.camera.position.clone().set(wx, F.y + (B.y + B.half.h * up) * B.size - hv.bendDrop(wx, wz), wz).project(r.camera); return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight]; }, [side, up]);
  const call = (n) => ev((n) => { const s = window.__hv.sim(); if (n !== undefined) s.callToPrayer(n); return s.S.call; }, n), over = () => ev(() => document.getElementById('tip').innerText.includes('prayer banner'));
  const drag = async (p, dy, steps = 14) => { await page.mouse.move(...p); await step(12); await page.mouse.down(); await step(3); for (let i = 1; i <= steps; i++) { await page.mouse.move(p[0], p[1] + (dy * i) / steps); await step(1); } await step(6); };
  const wrong = []; let views = 0, blind = 0;
  for (const zoom of [0.02, 0.15, 0.3, 0.5]) for (const yaw of [0.7, 2.27, 3.84, 5.41]) {
    await call(0);
    await ev(([zoom, yaw]) => { const F = window.__hv.renderer.banner.foot; T.look(F.x, F.z, zoom, yaw); window.__settle(120); }, [zoom, yaw]);
    // (somewhere on the cloth that can be seen: from some sides the Hearth's roof hangs before part of it)
    let p = null;
    for (const [a, b] of [[0, 0], [0.6, 0.6], [-0.6, 0.6], [0.6, -0.5], [-0.6, -0.5], [0, 0.8]]) { const q = await at(a, b); await page.mouse.move(...q); await step(14); if (await over()) { p = q; break; } }
    if (!p) { blind++; if (o.look) await shot(`banner-blind-${zoom}-${yaw}`); continue; }
    views++;
    await drag(p, -260); const held = await ev(() => window.__hv.renderer.banner.held !== null); if (o.look) await shot(`banner-up-${zoom}-${yaw}`); await page.mouse.up(); await step(90);
    const up = await call(); let q = await at(0, 0.2);
    await drag(q, 260); await page.mouse.up(); await step(90); const down = await call();
    if (!held || up !== 2 || down !== 0) wrong.push(`zoom ${zoom} yaw ${yaw}: held ${held}, up ${up}, down ${down}`);
  }
  say('Pulling the prayer banner up and down', views >= 12 && !wrong.length, `${views - wrong.length} of ${views} views right, out of sight in ${blind}${wrong.length ? `: ${wrong.join('; ')}` : ''}`);
  await call(0); await ev(() => { const F = window.__hv.renderer.banner.foot; T.look(F.x, F.z, 0.15, 0.7); window.__settle(60); });
  const got = [], p = async () => { const q = await at(); await page.mouse.move(...q); await step(20); return q; };
  for (let i = 0; i < 3; i++) { await p(); await page.mouse.down(); await step(6); await page.mouse.up(); await step(90); got.push(await call()); }
  say('A click takes it up a step, and from the top down again', got.join() === '1,2,0', got.join());
  await drag(await p(), -200); await page.keyboard.press('Escape'); await step(3); await page.mouse.up(); await step(60);
  const esc = await ev(() => [window.__hv.sim().S.call, window.__hv.menuOpen(), window.__hv.renderer.banner.held]);
  say('Esc in the middle of a pull puts it back', esc.join() === '0,false,', JSON.stringify(esc));
  const q = await p(), f = await ev(() => window.__hv.rig.fx); await page.mouse.down({ button: 'right' }); for (let i = 1; i <= 8; i++) { await page.mouse.move(q[0] + i * 12, q[1] - i * 12); await step(1); } await page.mouse.up({ button: 'right' }); await step(60);
  say('The right button moves the land and leaves it alone', (await call()) === 0 && Math.abs((await ev(() => window.__hv.rig.fx)) - f) > 0.05, `call ${await call()}`);
  // the Hearth itself still answers to a knock
  const h = await ev(() => { const hv = window.__hv, S = hv.sim().S, H = S.structs.find((s) => s.k === 'hearth' && s.tribe === 0), sim = hv.sim(); T.look(H.x + 0.5, H.y + 0.5, 0.15); window.__k = 0; const k = sim.knock; sim.knock = (...a) => { window.__k++; delete sim.knock; return k.apply(sim, a); }; window.__settle(60); return T.px(H.x + 0.5, H.y + 0.5, 0.5); });
  await page.mouse.move(...h); await step(20); await page.mouse.down(); await step(4); await page.mouse.up(); await step(120);
  say('A click on the Hearth still knocks', (await ev(() => window.__k)) === 1 && (await call()) === 0, `knocks ${await ev(() => window.__k)}, call ${await call()}`);
});

await part('house', async () => {
  // down among the houses, all of them big, turning right round in six places: is the eye ever inside one?
  const g = await ev(() => {
    const hv = window.__hv, r = hv.rig, S = hv.sim().S, p = r.camera.position, hs = S.homes.filter((h) => h.tribe === 0), near = (h) => hs.filter((q) => Math.hypot(T.wd(q.x, h.x), T.wd(q.y, h.y)) < 7).length, out = { inside: 0, deep: 0, n: 0, jump: 0, places: 0 }, lv = hs.map((h) => h.lv);
    for (const h of hs) h.lv = 5;
    for (const h of [...hs].sort((a, b) => near(b) - near(a)).slice(0, 6)) {
      out.places++;
      T.look(h.x + 0.5, h.y + 0.5, 0, 0, -0.2);
      let was = p.y;
      for (let i = 0; i < 126; i++) {
        r.yaw += 0.0524; r.apply(); window.__settle(1, 33);
        if (S.homes.some((q) => Math.hypot(T.wd(q.x + 0.5, p.x), T.wd(q.y + 0.5, p.z)) < 0.3 + q.lv * 0.09 && p.y < r.roofs(p.x, p.z) + 0.1)) { out.inside++; out.deep = Math.max(out.deep, r.roofs(p.x, p.z) - p.y); } // (the top of the real roof, and a hand's breadth)
        out.n++; out.jump = Math.max(out.jump, Math.abs(p.y - was)); was = p.y;
      }
    }
    hs.forEach((h, i) => (h.lv = lv[i]));
    return out;
  });
  say('The view never goes inside a house', g.places > 3 && g.inside === 0 && g.jump < 0.45, `inside for ${g.inside} of ${g.n} frames (${g.deep.toFixed(2)} under the roof at most) in ${g.places} places, biggest step up or down ${g.jump.toFixed(2)}`);
});

console.log(bad.length ? `\n${bad.length} faults` : '\nall well');
await finish();
if (bad.length) process.exit(1);
