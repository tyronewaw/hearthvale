// Plays a raid by the Red tribe with a real mouse, the clock stepped by hand, and says how each part went.
//   node scripts/raidcheck.mjs [--save village.json] [--only horn,point,lift,basket,feed,guest] [--tag x] [--q high] [--w 1280 --h 800]
import { mkdirSync } from 'node:fs';
import { openStage } from './stage.mjs';
const o = {}; const av = process.argv.slice(2); for (let i = 0; i < av.length; i += 2) o[av[i].slice(2)] = av[i + 1];
const W = +(o.w ?? 1280), H = +(o.h ?? 800), only = o.only?.split(','), tag = o.tag ?? 'now';
const { page, finish, errors } = await openStage({ width: W, height: H, scale: +(o.scale ?? 1), sandbox: false, query: `${o.save ? '' : '&seed=42'}&q=${o.q ?? 'low'}`, ...(o.save && { save: o.save }) });
mkdirSync('shots', { recursive: true });
const ev = (f, a) => page.evaluate(f, a), step = (n = 1, ms = 16) => ev(([n, ms]) => window.__settle(n, ms), [n, ms]);
const shot = async (name) => { await ev(() => window.__step(16)); await page.screenshot({ path: `shots/raid-${name}-${tag}.jpg`, type: 'jpeg', quality: 90 }); };
await step(5, 33);
for (let i = 0; i < 100 && !(await ev(() => window.__hv.physicsReady())); i++) await new Promise((r) => setTimeout(r, 100));
await ev((grow) => {
  const hv = window.__hv, N = hv.N, r = hv.rig, S = hv.sim().S;
  if (grow) { S.wood = 400; S.food = 400; hv.ff(150 * 5); }
  window.T = {
    wd: (a, b) => ((((b - a) % N) + N * 1.5) % N) - N / 2,
    look: (x, z, zoom, yaw = 0.7) => { r.still(); r.fx = x; r.fz = z; r.zoom = zoom; r.yaw = yaw; r.tilt = 0; r.apply(); window.__settle(12); },
    px: (x, z, up = 0) => { const wx = r.fx + T.wd(r.fx, x), wz = r.fz + T.wd(r.fz, z), v = r.camera.position.clone().set(wx, hv.groundAt(x, z) + up - hv.bendDrop(wx, wz), wz).project(r.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; },
    out: () => S.vills.filter((v) => v.trip?.why === 'raid'),
    /** Well away from the store's piles. */
    clear: (v) => hv.stores().every((s) => Math.hypot(T.wd(s.x, v.x), T.wd(s.y, v.y)) > 3),
    /** One of them with room round them, so the hand cannot take the wrong person. */
    /** Trees close by, which the pointer would find first. */
    woods: (v) => [-1, 0, 1].some((i) => [-1, 0, 1].some((j) => S.tree[((Math.floor(v.y) + j + N) % N) * N + ((Math.floor(v.x) + i + N) % N)])),
    lone: (all) => {
      const d = (x, y, v) => Math.hypot(T.wd(x, v.x), T.wd(y, v.y));
      return all.filter((v) => ![...S.homes, ...S.structs].some((b) => d(b.x + 0.5, b.y + 0.5, v) < 2.4))
        .map((v) => [v, Math.min(...S.vills.filter((p) => p !== v && !p.in).map((p) => d(p.x, p.y, v))) - (T.woods(v) ? 50 : 0)]).sort((a, b) => b[1] - a[1])[0]?.[0];
    },
    run: (until, most) => { const s = hv.sim(); for (let i = 0; i < most; i++) { if (until(S)) return i; S.food = Math.max(S.food, 200); s.tick(); } return -1; },
    /** They set out, hating you. */
    raid: () => { for (const v of T.out()) v.trip = undefined; S.rival.raid = null; S.rival.temper = -80; S.rival.raidIn = 0; hv.timeOfDay(0.45); return T.run(() => T.out().length > 0, 2400); },
    was: () => JSON.stringify({ food: Math.round(S.food), n: T.out().length, temper: Math.round(S.rival.temper) }),
  };
}, !o.save);
await ev(async () => { T.ours = (await import('/src/sim/village.ts')).inInfluence; });
const bad = [];
const say = (what, ok, more) => { console.log(`${ok ? '  ok ' : 'FAULT'}  ${what}: ${more}`); if (!ok) bad.push(what); };
const part = async (name, f) => { if (!only || only.includes(name)) await f(); };
const text = (id) => ev((id) => { const e = document.getElementById(id); return e.hidden || !e.offsetWidth ? '' : e.textContent.trim(); }, id);
const over = async (p) => { await page.mouse.move(p[0] - 60, p[1] - 30, { steps: 3 }); await step(8); await page.mouse.move(p[0], p[1], { steps: 3 }); await step(14); };

await ev(() => { const S = window.__hv.sim().S, h = S.homes.find((h) => h.tribe === 0); window.__home = h; T.look(h.x, h.y, 0.25); });
console.log(await ev(() => T.was()), 'set out after', await ev(() => T.raid()), 'ticks');
await step(30);

await part('horn', async () => {
  await shot('horn');
  const row = await text('hrr'), on = await ev(() => !document.getElementById('alarm').hidden);
  say('The row and the horn say raiders are coming', /Raiders are coming/.test(row) && on, `"${row}", horn ${on ? 'up' : 'missing'}; "${await text('voice')}"`);
  const b = await page.locator('#alarm').boundingBox();
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await step(120);
  const far = await ev(() => { const r = window.__hv.rig; return Math.min(...T.out().map((v) => Math.hypot(T.wd(r.fx, v.x), T.wd(r.fz, v.y)))); });
  const gone = await ev(() => document.getElementById('alarm').hidden);
  say('A click on the horn flies to them, and puts it away', far < 6 && gone, `${far.toFixed(1)} tiles off, horn ${gone ? 'away' : 'still up'}`);
  await shot('flown');
});
const road = (n = 600) => ev((n) => T.run(() => T.lone(T.out()), n), n);
const aim = (who) => ev((who) => { const v = T.lone(eval(who)()); if (!v) return null; window.__v = v; T.look(v.x, v.y, 0.06); return T.px(v.x, v.y, 0.32); }, who);
await part('point', async () => {
  await road();
  await over(await aim('() => T.out()'));
  const tip = await text('tip');
  say('Pointing at a raider says who they are', /Red raider/.test(tip), `"${tip}"`);
  await shot('point');
});
await part('lift', async () => {
  const p = await ev(() => { T.run((S) => T.lone(T.out().filter((v) => v.trip.st === 'go' && T.ours(S, v.x, v.y) && !T.woods(v))), 2400); const v = window.__v = T.lone(T.out().filter((v) => v.trip.st === 'go' && T.ours(window.__hv.sim().S, v.x, v.y) && !T.woods(v))); if (!v) return null; T.look(v.x, v.y, 0.06); return T.px(v.x, v.y, 0.32); });
  if (!p) return say('A raider can be picked up inside your land', false, 'none came');
  await over(p);
  const was = JSON.parse(await ev(() => T.was())), near = await ev(() => [window.__v.x, window.__v.y].map(Math.round).join());
  await page.mouse.down(); await step(2); await page.mouse.up(); await step(20);
  const held = await ev(() => { const h = window.__hv.sim().S.held; window.__h = h?.v ?? window.__v; return h ? `${h.k}${h.v?.tribe ?? ''}` : 'nothing'; });
  await shot('lift');
  say('A raider can be picked up inside your land', held === 'v1', `held ${held} at ${near}, ${was.n} out`);
  await ev(() => { window.__hv.letGo(); }); await step(150, 33);
  const v = await ev(() => { const S = window.__hv.sim().S, v = window.__h, now = S.vills.find((x) => x.id === v.id); return now ? { trip: now.trip?.st ?? 'none', tribe: now.tribe, why: now.trip?.why } : null; });
  say('Put down gently, they have had enough and turn for home', v && v.trip !== 'go', JSON.stringify(v));
});
await part('feed', async () => {
  await ev(() => { T.raid(); T.run((S) => T.lone(T.out().filter((v) => v.trip.st === 'go' && T.ours(S, v.x, v.y) && !T.woods(v))), 2400); });
  const pile = await ev(() => { const s = window.__hv.stores(), f = s.find((q) => q.k === 'food'); T.look(f.x ?? f[0], f.y ?? f[1], 0.1); return T.px(f.x ?? f[0], f.y ?? f[1], 0.15); });
  await over(pile); await page.mouse.down(); await step(2); await page.mouse.up(); await step(20);
  const held = await ev(() => window.__hv.sim().S.held?.k ?? 'nothing');
  const near = "() => T.out().filter((v) => v.trip.st === 'go' && T.ours(window.__hv.sim().S, v.x, v.y) && !T.woods(v))";
  await ev((who) => T.run(() => T.lone(eval(who)()), 900), near);
  let p = await aim(near);
  if (!p) { await ev(() => T.raid()); await ev((who) => T.run(() => T.lone(eval(who)()), 2400), near); p = await aim(near); }
  if (!p) return say('Food poured out at a raider\'s feet sends them home content', false, 'none to feed');
  await over(p); await shot('feed');
  await page.mouse.down(); await step(2); await page.mouse.up(); await step(120, 33);
  const v = await ev(() => { const v = window.__v; return { why: v.trip?.why, st: v.trip?.st, got: v.trip?.got, temper: Math.round(window.__hv.sim().S.rival.temper) }; });
  await shot('fed');
  say('Food poured out at a raider\'s feet sends them home content', held === 'food' && v.why === 'back' && v.got > 0 && v.temper > -80, `held ${held}, then ${JSON.stringify(v)}`);
});
await part('basket', async () => {
  // (now and then all of them are turned away, or the only ones with full baskets go by way of a wood)
  // (and beside the store it's the piles you point at, not the people)
  const laden = "() => T.out().filter((v) => v.trip.st === 'home' && v.trip.got > 0 && T.clear(v) && T.ours(window.__hv.sim().S, v.x, v.y) && !T.woods(v))";
  let p = null;
  for (let k = 0; k < 3 && !p; k++) { if (k || !only) await ev(() => T.raid()); await ev((who) => T.run(() => T.lone(eval(who)()), 1500), laden); p = await aim(laden); }
  if (!p) return say('They get away with some of your food', false, 'never');
  const food = await ev(() => window.__hv.sim().S.food);
  await over(p); const tip = await text('tip'), row = await text('hrr'); await shot('basket');
  say('A raider going home says what they carry', /of your food/.test(tip) && /^Raiders (have your food|are coming)|^Raiders, \d+ with your food/.test(row), `"${tip}", row "${row}"`);
  const got = await ev(() => window.__v.trip.got), before = await ev(() => window.__hv.sim().S.food);
  await page.mouse.down(); await step(2); await page.mouse.up(); await step(6);
  const after = await ev(() => window.__hv.sim().S.food);
  await shot('dropped'); await ev(() => window.__hv.letGo()); await step(60, 33);
  say('Picked up, they drop it and the store has it back', after >= before + got - 2, `${got.toFixed(1)} carried, store ${before.toFixed(0)} to ${after.toFixed(0)} (from ${food.toFixed(0)})`);
});
await part('guest', async () => {
  await ev(() => { const S = window.__hv.sim().S; for (const v of T.out()) v.trip = undefined; S.rival.raid = null; S.rival.temper = 70; S.rival.giftIn = 0; });
  const n = await ev(() => { window.__hv.timeOfDay(0.3); return T.run((S) => S.vills.some((v) => v.trip?.why === 'gift' && T.lone([v])), 3000); }); await step(30);
  const row = await text('hrr');
  if (n < 0) return say('Friends send guests', false, `never; row "${row}"`);
  await over(await aim("() => window.__hv.sim().S.vills.filter((v) => v.trip?.why === 'gift')"));
  const tip = await text('tip'); await shot('guest');
  say('Friends come by day with food', /guest/.test(tip) && /friends|celebrating/.test(row), `"${tip}", row "${row}"`);
  await ev(() => T.run((S) => S.vills.some((v) => v.trip?.why === 'gift' && v.trip.st === 'stay'), 2400)); await step(20);
  await ev(() => { const v = window.__hv.sim().S.vills.find((v) => v.trip?.why === 'gift'); T.look(v.x, v.y, 0.08); }); await step(30); await shot('gift');
});
console.log(bad.length ? `${bad.length} faults` : 'all well', errors?.length ? errors : '');
await finish();
process.exit(bad.length ? 1 : 0);
