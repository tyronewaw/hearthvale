// Smoke test: build, serve the production bundle, play a little in headless Chromium,
// fail on any console error, and save screenshots to shots/.
// Usage: npm run smoke            (builds first)
//        npm run smoke -- --no-build
//        npm run smoke -- --only=pet,rival   (just these sections, while fixing one)
import { AsyncLocalStorage } from 'node:async_hooks';
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createServer as createHttp } from 'node:http';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { preview } from 'vite';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');

// Software GL is slow, so the game draws fewer pixels here (?res); the scene and shaders are the same.
// Sharp pictures come from scripts/look.mjs and scripts/uishots.mjs.
const RES = 'res=0.4';
const PORT = 4179;
const BASE = `http://localhost:${PORT}`;
if (!process.argv.includes('--no-build')) execSync('npx vite build', { stdio: 'inherit' });
mkdirSync('shots', { recursive: true });

const server = await preview({ preview: { port: PORT, strictPort: true }, logLevel: 'warn' });

const errors = [];
// (said at once as well as at the end, so a run that is cut short still tells)
errors.push = (...e) => { for (const t of e) console.error('✗ ' + t); return Array.prototype.push.apply(errors, e); };
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

// Whatever a section opens is shut when it ends, also when it fails: pages left playing slow down everything after them.
const opened = new AsyncLocalStorage();
for (const make of ['newPage', 'newContext']) {
  const real = browser[make].bind(browser);
  browser[make] = async (...a) => { const it = await real(...a); opened.getStore()?.push(it); return it; };
}

function watch(page, label, ignore = () => false) {
  page.on('console', (m) => {
    if (m.type() === 'error' && !ignore(m.text())) errors.push(`${label}: ${m.text()}`);
  });
  page.on('pageerror', (e) => errors.push(`${label}: ${e.message}`));
}
/** Run n frames of the game (they are not drawn: software GL takes most of a second for each). */
const frames = (page, n = 3) => page.evaluate((n) => new Promise((r) => { let i = 0; const f = () => (++i >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);
/** Open a game page and wait for it to start. From then on only `snap` draws. */
const open = async (page, query) => {
  // ('commit': with a few pages compiling shaders at once, the load event can take its time)
  await page.goto(`${BASE}/?${RES}${query}`, { waitUntil: 'commit' });
  await page.waitForFunction(() => window.__hv?.ready, null, { timeout: 90000 });
  await page.evaluate(() => { window.__hv.renderer.draw = false; });
};
/** Draw the next frames and save the picture. */
const snap = async (page, name) => {
  await page.evaluate(() => { window.__hv.renderer.draw = true; });
  await frames(page, 2);
  await page.screenshot({ path: `shots/${name}.png` });
  await page.evaluate(() => { window.__hv.renderer.draw = false; });
};
const shot = async (page, name, fn, arg) => {
  if (fn) await page.evaluate(fn, arg);
  await frames(page, 4);
  await snap(page, name);
};
const newPage = (label, ctx = browser) => ctx.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 }).then((p) => (watch(p, label), p));

const sections = {
  // ---------- desktop ----------
  input: async () => {
    const desk = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
    watch(desk, 'desktop');
    await open(desk, '&seed=42&nohelp&sandbox&nopet');
    await desk.waitForTimeout(600); // let the loading veil fade
    await snap(desk, 'desktop-start');

    // Real pointer input: click raises land at the centre of the screen.
    await desk.evaluate(() => window.__hv.setTool('raise'));
    const before = await desk.evaluate(() => { const s = window.__hv.sim().S; return Array.from(s.h).reduce((a, b) => a + b, 0); });
    // (off-centre: the Hearth sits at the centre, and reshaping its tile would knock it down)
    await desk.mouse.move(960, 260);
    await frames(desk);
    for (let i = 0; i < 4; i++) { await desk.mouse.down(); await desk.mouse.up(); await frames(desk, 2); }
    await desk.mouse.click(960, 260, { button: 'right' });
    const after = await desk.evaluate(() => { const s = window.__hv.sim().S; return Array.from(s.h).reduce((a, b) => a + b, 0); });
    if (!(after > before)) errors.push(`desktop: clicking did not raise land (${before} -> ${after})`);

    // Sculpt a hill and a flat terrace with the sim API, then look at it.
    await desk.evaluate(() => {
      const hv = window.__hv, [sx, sy] = hv.sim().S.start;
      // (far enough from the Hearth that the cascade can't reach its tile)
      for (let i = 0; i < 6; i++) hv.use('raise', sx + 13, sy + 4);
      for (let i = 0; i < 4; i++) hv.use('lower', sx - 10, sy + 9);
    });
    await frames(desk, 4);
    await snap(desk, 'desktop-sculpted');

    // Drag to pan: the focus must move.
    const f0 = await desk.evaluate(() => [window.__hv.rig.fx, window.__hv.rig.fz]);
    await desk.evaluate(() => window.__hv.setTool('hand'));
    await desk.mouse.move(860, 520); // open grass: the Hand would scoop from the stores or lift a tree
    await desk.mouse.down();
    for (let i = 1; i <= 10; i++) await desk.mouse.move(860 - i * 25, 520 - i * 12);
    await desk.mouse.up();
    const f1 = await desk.evaluate(() => [window.__hv.rig.fx, window.__hv.rig.fz]);
    if (Math.hypot(f1[0] - f0[0], f1[1] - f0[1]) < 1) errors.push(`desktop: drag did not pan (${f0} -> ${f1})`);

    // Zoom out to see the curve, and turn with Q.
    await desk.mouse.move(640, 400);
    for (let i = 0; i < 12; i++) await desk.mouse.wheel(0, 240);
    await desk.keyboard.down('q');
    await desk.waitForTimeout(400);
    await desk.keyboard.up('q');
    await frames(desk, 4);
    await snap(desk, 'desktop-planet');

    // Sit on the wrap seam: the world must continue across it.
    await desk.evaluate(() => { const r = window.__hv.rig; r.fx = 0.3; r.fz = 0.3; r.zoom = 0.55; r.apply(); });
    await frames(desk, 4);
    await snap(desk, 'desktop-seam');

    // A few in-game days at once (4× speed equivalent), then a frame.
    await desk.evaluate(() => window.__hv.ff(150 * 3));
    await frames(desk, 3);
    const info = await desk.evaluate(() => window.__hv.info());
    console.log('desktop renderer.info', info);

    await desk.close();
  },

  // ---------- times of day and seasons ----------
  tour: async () => {
    const desk = await newPage('tour');
    await open(desk, '&seed=42&nohelp&sandbox&nopet');
    await desk.evaluate(() => window.__hv.ff(150 * 3));
    // World tour: times of day and seasons around the start site.
    await desk.evaluate(() => { const r = window.__hv.rig, [x, z] = window.__hv.sim().S.start; r.fx = x + 0.5; r.fz = z + 0.5; r.zoom = 0.4; r.yaw = 0.7; r.apply(); });
    for (const [name, day, tod] of [['tod-morning', 0, 0.36], ['tod-noon', 0, 0.5], ['tod-dusk', 0, 0.755], ['tod-night', 0, 0.93],
      ['season-summer', 3, 0.45], ['season-autumn', 6, 0.45], ['season-winter', 9, 0.45]]) {
      await shot(desk, name, ({ day, tod }) => { window.__hv.setTime((day + tod) * 150); }, { day, tod });
    }
    await desk.close();
  },

  // ---------- building by hand ----------
  building: async () => {
    const desk = await newPage('building');
    watch(desk, 'building');
    await open(desk, '&seed=42&nohelp&nopet&fresh&nosave');
    // a flat, bare patch in front of the camera, a little way from the Hearth
    const [cx, cy] = await desk.evaluate(() => {
      const hv = window.__hv, m = hv.sim(), S = m.S, r = hv.rig, I = (x, y) => (((y % 128) + 128) % 128) * 128 + (((x % 128) + 128) % 128);
      const [x0, y0] = S.start, x = x0 + 9, y = y0, h = 2, T = [];
      for (let j = -6; j <= 6; j++) for (let i = -6; i <= 7; i++) { const t = I(x + i, y + j); S.h[t] = h; S.tree[t] = S.rock[t] = 0; T.push(t); }
      m.emit({ k: 'terrain', tiles: T }); m.emit({ k: 'flora', tiles: T });
      S.wood = 60; m.setHands('you'); // (so nobody pitches a tent in the middle of the test)
      hv.setTime(150 * 0.42);
      r.fx = x; r.fz = y; r.zoom = r.zoomTo = 0.25; r.yaw = r.yawTo = 0; r.apply();
      return [x, y];
    });
    await desk.waitForTimeout(600);
    const go = async (x, y) => {
      const at = await desk.evaluate(([x, z]) => { const hv = window.__hv, v = hv.rig.camera.position.clone().set(x, hv.groundAt(x, z) - hv.bendDrop(x, z), z).project(hv.rig.camera); return [((v.x + 1) * innerWidth) / 2, ((1 - v.y) * innerHeight) / 2]; }, [x, y]);
      await desk.mouse.move(...at);
      await frames(desk, 2);
    };
    const click = async () => { await desk.mouse.down(); await desk.mouse.up(); await frames(desk, 2); };
    const S = (f) => desk.evaluate(f);
    await desk.keyboard.press('4');
    await desk.click('#s-road');
    // a ring that comes round to where it began (it mustn't rub itself out), then taken up again
    const round = (i) => go(cx + Math.cos((i / 26) * Math.PI * 2) * 2.5, cy + Math.sin((i / 26) * Math.PI * 2) * 2.5);
    await round(0);
    await click();
    for (let i = 1; i <= 26; i++) await round(i);
    await click();
    const ring = await S(() => { const r = window.__hv.sim().S.roads.at(-1)?.p ?? []; return [r.length, Math.hypot(r[0] - r.at(-2), r[1] - r.at(-1))]; });
    if (!(ring[0] > 44 && ring[1] < 0.1)) errors.push(`building: a round road didn't close (${ring})`);
    await desk.click('#s-clear');
    await round(13);
    await click();
    if (await S(() => window.__hv.sim().S.roads.length)) errors.push('building: the round road was not taken up');
    await desk.click('#s-road');
    await go(cx - 3.5, cy);
    await click();
    for (let i = 1; i <= 7; i++) await go(cx - 3.5 + i, cy);
    await click();
    if ((await S(() => window.__hv.sim().S.roads.length)) !== 1) errors.push('building: the road was not laid');
    // a home that turns its door to the road, and one whose door you pull round yourself
    await desk.click('#s-home');
    await go(cx - 1.5, cy + 1.4);
    await click();
    await go(cx + 1.5, cy + 1.4);
    await desk.mouse.down();
    await go(cx + 2.8, cy + 1.6);
    await desk.mouse.up();
    await frames(desk, 2);
    const doors = await S(() => window.__hv.sim().S.homes.slice(-2).map((b) => [Math.round(b.turn * 10) / 10, !!b.set]));
    if (Math.abs(doors[0]?.[0] - 3.1) > 0.1 || doors[0]?.[1] || !doors[1]?.[1] || Math.abs(doors[1][0] - 3.1) < 0.4) errors.push(`building: doors are wrong (${JSON.stringify(doors)})`);
    await desk.click('#s-farm');
    await go(cx, cy - 2.4);
    await snap(desk, 'building-plan');
    await click();
    // the timber has to be carried over before it stands
    const site = await S(() => { const s = window.__hv.sim().S, b = s.structs.at(-1); return [b.k, b.prog, b.got, s.wood]; });
    if (site[0] !== 'farm' || site[1] || site[2] || site[3] !== 60) errors.push(`building: the farm's site is wrong (${site})`);
    await S(() => window.__hv.ff(90));
    const later = await S(() => { const s = window.__hv.sim().S, b = s.structs.at(-1); return [b.prog, b.got]; });
    if (!(later[0] > 0.2)) errors.push(`building: nobody is building the farm (${later})`);
    await desk.click('#who-them');
    if ((await S(() => window.__hv.sim().S.hands)) !== 'them') errors.push('building: "They do" was not taken');
    await snap(desk, 'building-street');
    await desk.click('#s-clear');
    await go(cx - 3, cy);
    await click();
    if (await S(() => window.__hv.sim().S.roads.filter((r) => !r.by).length)) errors.push('building: the road was not taken up');
    await desk.keyboard.press('Escape');
    await desk.close();
  },

  // ---------- village ----------
  village: async () => {
    const desk = await newPage('village');
    await open(desk, '&seed=42&nohelp&sandbox&nopet');
    await desk.evaluate(() => window.__hv.ff(150 * 3));
    await desk.evaluate(() => {
      const hv = window.__hv, sim = hv.sim(), S = sim.S, [sx, sy] = S.start;
      sim.sandbox = true;
      window.__hv.setTime(150 * 0.3);
      hv.ff(150 * 3);
      // a farm and a lumber camp go up near the Hearth (still building when we look)
      for (const [k, dx, dy] of [['farm', 5, 0], ['lumber', -5, 2], ['shrine', 0, 6]]) {
        outer: for (let r = 0; r < 12; r++) for (let a = 0; a < 16; a++) {
          if (sim.build(k, sx + dx + Math.round(Math.cos((a / 16) * Math.PI * 2) * r), sy + dy + Math.round(Math.sin((a / 16) * Math.PI * 2) * r))) break outer;
        }
      }
      hv.ff(40);
      const r = hv.rig; r.fx = sx + 0.5; r.fz = sy + 0.5; r.zoom = 0.22; r.yaw = 0.7; r.apply();
      window.__village = { homes: S.homes.length, pop: S.popNow, vills: S.vills.length, structs: S.structs.map((s) => s.k).join(',') };
    });
    const village = await desk.evaluate(() => window.__village);
    console.log('village after 3 days', village);
    if (!village.homes) errors.push('village: no homes after 3 days');
    if (!village.structs.includes('hearth')) errors.push('village: the Hearth is gone');
    await shot(desk, 'village-noon', () => { const S = window.__hv.sim().S; window.__hv.setTime(Math.floor(S.t / 150) * 150 + 0.45 * 150); });
    await shot(desk, 'village-night', () => { const S = window.__hv.sim().S; window.__hv.setTime(Math.floor(S.t / 150) * 150 + 0.9 * 150); });
    await desk.evaluate(() => { const S = window.__hv.sim().S; window.__hv.setTime(Math.floor(S.t / 150) * 150 + 1.45 * 150); });
    await frames(desk, 3);

    // The hand: grab a real villager with the mouse; a slow move drops, a flick throws.
    await desk.evaluate(() => window.__hv.setTool('hand'));
    await desk.waitForFunction(() => window.__hv.physicsReady(), null, { timeout: 30000 });
    const findVillager = (skip = []) => desk.evaluate((skip) => {
      // only our own villagers (Red ones can't be picked up outside our land), in the open middle
      // of the screen, away from the HUD, quest and pet panels, and not ones that already refused
      const hv = window.__hv, scr = (d) => { const p = d.p.clone().project(hv.rig.camera); return { x: ((p.x + 1) / 2) * innerWidth, y: ((1 - p.y) / 2) * innerHeight }; };
      const ok = (d) => { const p = scr(d); return d.v.tribe === 0 && !skip.includes(d.v.id) && p.x > 320 && p.x < 960 && p.y > 140 && p.y < 600; };
      const d = hv.renderer.villagers.drawn.find((x) => (x.v.type === 'settler' || x.v.type === 'worker') && x.v.dizzy <= 0 && ok(x)) ?? hv.renderer.villagers.drawn.find(ok);
      if (!d) return null;
      // ask them to stand still for a few seconds: slow software frames let a walker move 20+ px
      // between reading their position and the press
      const v = d.v;
      v.tx = v.x; v.ty = v.y; v.think = 5; v.t = 5; v.spot = [v.x, v.y]; v.spotT = 5; v.mv = false;
      const p = scr(d);
      return { x: p.x, y: p.y, id: d.v.id, vx: d.v.x, vz: d.v.y, stat: { ...hv.sim().S.stat } };
    }, skip);
    /** Villagers keep walking: re-aim at the same one just before pressing, and retry. */
    const grabVillager = async () => {
      const missed = [];
      for (let attempt = 0; attempt < 5; attempt++) {
        const t = await findVillager(missed);
        if (!t) return null;
        await desk.mouse.move(t.x, t.y);
        await frames(desk, 2);
        const again = await desk.evaluate((id) => {
          const hv = window.__hv, d = hv.renderer.villagers.drawn.find((x) => x.v.id === id);
          if (!d) return null;
          const p = d.p.clone().project(hv.rig.camera);
          return { x: ((p.x + 1) / 2) * innerWidth, y: ((1 - p.y) / 2) * innerHeight };
        }, t.id);
        if (!again) continue;
        await desk.mouse.move(again.x, again.y);
        await desk.mouse.down();
        if ((await desk.evaluate(() => window.__hv.sim().S.held?.k)) === 'v') return { ...t, ...again };
        await desk.mouse.up();
        missed.push(t.id);
        await frames(desk, 3);
      }
      return null;
    };
    const waitLanded = (key, before) => desk.waitForFunction(([k, b]) => window.__hv.sim().S.stat[k] > b, [key, before], { timeout: 15000 }).then(() => true).catch(() => false);
    let target = await grabVillager();
    if (!target) errors.push('hand: could not grab a villager to drop');
    else {
      await snap(desk, 'hand-reach');
      for (let i = 1; i <= 6; i++) { await desk.mouse.move(target.x + i * 10, target.y + i * 5); await frames(desk, 2); }
      await desk.waitForTimeout(300);
      await snap(desk, 'hand-carry');
      await desk.mouse.up();
      if (!(await waitLanded('drops', target.stat.drops))) errors.push('hand: dropped villager never landed');
    }
    // throw: a real-mouse flick (timing-dependent in headless software WebGL, so only logged) …
    await frames(desk, 10);
    target = await grabVillager();
    if (target) {
      await frames(desk, 3);
      for (let i = 1; i <= 6; i++) { await desk.mouse.move(target.x - i * 45, target.y - i * 20); await frames(desk, 1); }
      await desk.mouse.up();
      await frames(desk, 4);
      await snap(desk, 'hand-throw');
      const lt = await desk.evaluate(() => window.__hv.lastThrow());
      console.log('real flick:', lt.thrown ? `thrown at ${Math.hypot(lt.vx, lt.vz).toFixed(1)} u/s` : `read as a drop (${lt.trail.length} trail samples)`);
    }
    // … and a deterministic throw through the same physics path, which must fly and land.
    await frames(desk, 10);
    await desk.mouse.move(640, 400);
    await frames(desk, 3);
    target = await desk.evaluate(() => {
      const hv = window.__hv, S = hv.sim().S, ours = S.vills.filter((o) => o.tribe === 0), v = ours.find((o) => o.type === 'settler' || o.type === 'worker') ?? ours[0];
      if (!v || !hv.sim().grab(v.id)) return null;
      return { id: v.id, vx: v.x, vz: v.y, stat: { ...S.stat } };
    });
    if (!target) errors.push('hand: could not pick up a villager to throw');
    else {
      await frames(desk, 3);
      // measure from where it left the hand (the hand need not be over the villager's old spot)
      const from = await desk.evaluate(() => window.__hv.throwHeld(-10, -6));
      if (from) [target.vx, target.vz] = [from.x, from.z];
      await frames(desk, 3);
      await snap(desk, 'hand-throw-flight');
      if (!(await waitLanded('throws', target.stat.throws))) errors.push('hand: thrown villager never landed as a throw');
      else {
        const moved = await desk.evaluate((t) => {
          const S = window.__hv.sim().S, v = S.vills.find((o) => o.id === t.id);
          if (!v) return -1;
          const dx = ((v.x - t.vx + 192) % 128) - 64, dz = ((v.y - t.vz + 192) % 128) - 64;
          return Math.hypot(dx, dz);
        }, target);
        if (moved < 0) console.log('thrown villager landed on a home and moved in');
        else {
          console.log('thrown villager flew', moved.toFixed(1), 'tiles');
          if (moved < 3) errors.push(`hand: throw too short (${moved})`);
        }
      }
    }
    // villager voices: every clip in the table is bundled and decodes, and villagers spoke while handled
    const lines = JSON.parse(readFileSync('src/audio/voice-lines.json', 'utf8')).lines.length;
    const vo = await desk.evaluate(() => window.__hv.voices());
    console.log(`voices: ${vo.count}/${lines} clips bundled, ${vo.decoded} decoded, ${vo.said} lines spoken (audio ${vo.running ? 'running' : 'not running'})`);
    if (vo.failed.length) errors.push(`voices: ${vo.failed.length} clips failed to decode: ${vo.failed.slice(0, 3).join(', ')}`);
    if (vo.count && vo.count !== lines) errors.push(`voices: ${vo.count} clips bundled but the table has ${lines} lines`);
    if (vo.count && vo.decoded !== vo.count) errors.push(`voices: only ${vo.decoded} of ${vo.count} clips decoded`);
    if (vo.count && vo.running && !vo.said) errors.push('voices: nobody spoke while villagers were picked up, dropped and thrown');
    await desk.mouse.move(640, 420);
    await desk.evaluate(() => window.__hv.setTool('raise'));
    await frames(desk, 6);
    await snap(desk, 'hand-point');
    await desk.close();
  },

  // ---------- phone ----------
  phone: async () => {
    const phoneCtx = await browser.newContext({ ...devices['iPhone 13'] });
    const phone = await phoneCtx.newPage();
    watch(phone, 'phone');
    await open(phone, '&seed=42&nohelp&nopet');
    await phone.waitForTimeout(600);
    await snap(phone, 'phone');
    await open(phone, '&seed=42');
    await phone.waitForTimeout(600);
    await snap(phone, 'phone-help');
    await phoneCtx.close();
  },

  // ---------- blessings, quests ----------
  blessings: async () => {
    const pg = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
    watch(pg, 'blessings');
    await open(pg, '&seed=42&nohelp&sandbox&nopet');
    const cast = await pg.evaluate(() => {
      const hv = window.__hv, sim = hv.sim(), S = sim.S, [sx, sy] = S.start;
      hv.ff(150 * 2.2);
      const res = {
        bloom: sim.useTool('bloom', sx + 9, sy - 3), flat: sim.useTool('flat', sx - 8, sy - 8), rain: sim.useTool('rain', sx + 1, sy + 1),
        isle: sim.useTool('isle', sx + 14, sy + 10), fest: sim.useTool('fest', sx, sy),
      };
      hv.setTool('rain');
      const r = hv.rig; r.fx = sx + 0.5; r.fz = sy + 0.5; r.zoom = 0.3; r.yaw = 0.7; r.apply();
      window.__hv.setTime(Math.floor(S.t / 150) * 150 + 0.47 * 150);
      return { ...res, rains: S.rains.length, fest: S.fest };
    });
    console.log('blessings cast', cast);
    for (const k of ['bloom', 'flat', 'rain', 'isle', 'fest']) if (!cast[k]) errors.push(`blessing ${k} failed`);
    await pg.mouse.move(700, 380);
    await frames(pg, 8);
    await snap(pg, 'blessings-day');
    await pg.evaluate(() => { const S = window.__hv.sim().S; window.__hv.setTime(Math.floor(S.t / 150) * 150 + 0.9 * 150); });
    await frames(pg, 8);
    await snap(pg, 'blessings-night');
    const quest = await pg.evaluate(() => document.getElementById('qt').textContent);
    if (!quest) errors.push('quest panel is empty');
    // draw Rain with the middle button, then pour it: it is in the hand, falls, and the hand is empty again
    await pg.evaluate(() => { const hv = window.__hv; hv.setTool('hand'); hv.sim().S.rains.length = 0; });
    const Z = [[520, 300], [760, 345], [520, 410], [760, 470], [530, 530]];
    await pg.mouse.move(...Z[0]);
    await pg.mouse.down({ button: 'middle' });
    for (const p of Z.slice(1)) await pg.mouse.move(p[0], p[1], { steps: 8 });
    await pg.mouse.up({ button: 'middle' });
    const held = await pg.evaluate(() => window.__hv.tool());
    await frames(pg, 4);
    await pg.mouse.move(640, 400);
    await pg.mouse.down();
    await pg.mouse.up();
    const after = await pg.evaluate(() => ({ tool: window.__hv.tool(), rains: window.__hv.sim().S.rains.length }));
    console.log('drew', held, after);
    if (held !== 'rain') errors.push(`drawing a zigzag gave ${held}, not rain`);
    if (after.tool !== 'hand' || after.rains !== 1) errors.push(`the drawn rain did not pour: ${JSON.stringify(after)}`);
    await pg.close();
  },

  // ---------- gathering an armful ----------
  gather: async () => {
    const pg = await newPage('gather');
    await open(pg, '&seed=42&nohelp&nopet&nosave&sandbox');
    await pg.waitForFunction(() => window.__hv.physicsReady(), null, { timeout: 30000 });
    // look at the thickest wood near home, with a god of some power
    const at = await pg.evaluate(() => {
      const hv = window.__hv, S = hv.sim().S, N = 128, has = (x, y) => S.tree[((y + N) % N) * N + ((x + N) % N)] > 0;
      S.best = 400;
      let best = [0, 0], bs = -1;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const d = Math.hypot(x - S.start[0], y - S.start[1]);
        if (d > 30 || !has(x, y)) continue;
        // (inland and away from buildings: a tree that falls in the sea or on a building becomes wood)
        let dry = true;
        for (let j = -7; j <= 7 && dry; j++) for (let i = -7; i <= 7 && dry; i++) dry = hv.groundAt(((x + i + N) % N) + 0.5, ((y + j + N) % N) + 0.5) > 0.9;
        if (!dry || S.structs.some((s) => Math.hypot(s.x - x, s.y - y) < 9)) continue;
        let n = -d * 0.05;
        for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (has(x + i, y + j)) n++;
        if (n > bs) { bs = n; best = [x, y]; }
      }
      const r = hv.rig; r.still(); r.fx = best[0] + 0.5; r.fz = best[1] + 0.5; r.zoom = 0.2; r.apply();
      return best;
    });
    await frames(pg, 6);
    const p = await pg.evaluate(([x, z]) => {
      const hv = window.__hv, V = hv.rig.camera.position.clone();
      V.set(x + 0.5, hv.groundAt(x + 0.5, z + 0.5) + 0.6, z + 0.5).project(hv.rig.camera);
      return { x: ((V.x + 1) / 2) * innerWidth, y: ((1 - V.y) / 2) * innerHeight };
    }, at);
    const load = () => pg.evaluate(() => { const S = window.__hv.sim().S, h = S.held; return { n: h ? 1 + (h.more?.length ?? 0) : 0, k: h?.k, trees: S.tree.reduce((a, t) => a + (t > 0), 0), flying: S.flying.length }; });
    const before = await load();
    await pg.mouse.move(p.x, p.y);
    await frames(pg, 3);
    await pg.mouse.down();
    await pg.waitForFunction(() => (window.__hv.sim().S.held?.more?.length ?? 0) >= 3, null, { timeout: 15000 }).catch(() => {});
    await snap(pg, 'gather');
    await pg.mouse.up();
    await frames(pg, 4);
    const held = await load();
    if (held.k !== 'tree' || held.n < 4) errors.push(`gather: holding the button took ${JSON.stringify(held)}`);
    if (held.trees > before.trees - 4 || held.trees < before.trees - held.n - 3) errors.push(`gather: ${before.trees} trees became ${held.trees} with ${held.n} in the hand`);
    // a quick move, then holding still, pours some out; letting go keeps the rest
    await pg.mouse.down();
    await pg.mouse.move(p.x + 60, p.y);
    await pg.waitForFunction((n) => 1 + (window.__hv.sim().S.held?.more?.length ?? -1) < n, held.n, { timeout: 15000, polling: 16 }).catch(() => errors.push('gather: holding still poured nothing'));
    const pouring = await load();
    await pg.mouse.up();
    await frames(pg, 3);
    const kept = await load();
    console.log('poured', held.n, 'down to', pouring.n, 'and kept', kept.n);
    if (pouring.n > 2 && !kept.n) errors.push(`gather: letting go after pouring dropped all ${pouring.n} left`);
    // one click puts them all down, and they grow again where they land
    await pg.waitForTimeout(100);
    await pg.mouse.down();
    await pg.mouse.up();
    const down = await load();
    if (down.n) errors.push(`gather: a click left ${down.n} in the hand`);
    await pg.waitForFunction(() => window.__hv.sim().S.flying.length === 0, null, { timeout: 40000 }).catch(() => errors.push('gather: the trees never landed'));
    const after = await load();
    console.log('gathered', held.n, 'trees; standing before / while held / after:', before.trees, held.trees, after.trees);
    if (after.trees < before.trees - 3) errors.push(`gather: ${before.trees - after.trees} trees were lost`);
    await pg.close();
  },

  // ---------- migrating a save from the 2D prototype ----------
  migration: async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const leg = await ctx.newPage();
    watch(leg, 'legacy-save', (t) => /Failed to load resource|ERR_|net::/.test(t));
    await leg.goto(`${BASE}/legacy/`);
    await leg.waitForTimeout(1500);
    await leg.evaluate(() => dispatchEvent(new Event('pagehide'))); // the prototype saves on pagehide
    const hasV2 = await leg.evaluate(() => !!localStorage.getItem('hearthvale-v2'));
    if (!hasV2) errors.push('migration: the prototype did not save');
    const pg = await ctx.newPage();
    watch(pg, 'migrated');
    await open(pg, '&nohelp&nopet&nosave');
    const m = await pg.evaluate(() => { const S = window.__hv.sim().S; return { hearth: S.structs.some((s) => s.k === 'hearth'), start: S.start, vills: S.vills.length }; });
    console.log('migrated prototype world', m);
    if (!m.hearth || m.start[0] < 32 || m.start[0] > 96) errors.push(`migration: unexpected world ${JSON.stringify(m)}`);
    await pg.waitForTimeout(1200);
    await snap(pg, 'migrated');
    await ctx.close();
  },

  // ---------- the main menu: a visit from the first evening on, and worlds that are never lost ----------
  menu: async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } }), pg = await ctx.newPage(), bad = (t) => errors.push(`menu: ${t}`);
    watch(pg, 'menu');
    const ready = async () => {
      await pg.waitForFunction(() => window.__hv?.ready && document.querySelector('#loading.done'), null, { timeout: 90000 });
      await pg.evaluate(() => { window.__hv.renderer.draw = false; });
    };
    const world = () => pg.evaluate(() => { const S = window.__hv.sim().S; return { id: S.wid, name: S.name, seed: S.seed, t: S.t, food: S.food, homes: S.homes.length, vills: S.vills.length + S.flying.length }; });
    const kept = () => pg.evaluate(() => localStorage.getItem('hearthvale-v3'));
    const list = () => pg.$$eval('.worlds h3', (l) => l.map((h) => h.textContent));
    const until = (f, what, arg) => pg.waitForFunction(f, arg, { timeout: 20000 }).catch(() => bad(what));
    await open(pg, '');
    await ready();
    // the very first time: Begin, then the help, then the game
    if (await pg.textContent('#m-go span') !== 'Begin') bad('a first visit did not offer Begin');
    if (await kept()) bad('a world was saved before it was begun');
    await snap(pg, 'menu-first');
    await pg.click('#m-go');
    await pg.click('#bStart');
    await pg.click('#choose.show [data-k=monkey]');
    await pg.click('#bChoose');
    await until(() => !document.querySelector('#menu.show,.modal.show'), 'the game did not start');
    await pg.evaluate(() => window.__hv.ff(150 * 2));
    // Esc opens the menu and stops the clock; Esc again goes back
    await pg.keyboard.press('Escape');
    await until(() => document.querySelector('#menu.show.game'), 'Esc did not open the menu');
    const still = await world();
    await frames(pg, 12);
    if ((await world()).t !== still.t) bad('the world went on behind the menu');
    if (!/saved just now/.test(await pg.textContent('#m-go'))) bad('it did not say that the world was saved');
    await snap(pg, 'menu-game');
    await pg.keyboard.press('Escape');
    await until((t) => !document.querySelector('#menu.show') && window.__hv.sim().S.t > t, 'Esc did not go back to the game', still.t);
    // with something in hand, or another tool, Esc deals with that first
    await pg.evaluate(() => window.__hv.setTool('build'));
    await pg.keyboard.press('Escape');
    if (await pg.evaluate(() => !!document.querySelector('#menu.show') || window.__hv.tool() !== 'hand')) bad('Esc should have put the tool away first');
    // a new world: the old one goes on the shelf, whole
    await pg.click('#bNew');
    await pg.click('#m-new');
    await pg.fill('#menuPage input', 'Testholm');
    const first = await world(), text = await kept();
    await Promise.all([pg.waitForEvent('load'), pg.click('#menuPage .acts .go')]);
    await ready();
    await until(() => document.querySelector('#choose.show') && !document.querySelector('#help.show,#menu.show'), 'the new world did not ask for a creature');
    await pg.click('#bChoose');
    const second = await world();
    if (second.name !== 'Testholm' || second.id === first.id || second.seed === first.seed) bad(`the new world is ${JSON.stringify(second)}`);
    const shelved = await pg.evaluate((id) => new Promise((yes) => { const o = indexedDB.open('hearthvale'); o.onsuccess = () => { const q = o.result.transaction('worlds').objectStore('worlds').get(id); q.onsuccess = () => { o.result.close(); yes(q.result?.raw); }; }; }), first.id);
    if (!shelved || shelved !== text) bad('the old world is not on the shelf as it was');
    await pg.evaluate(() => { window.__hv.ff(60); window.__hv.save(); });
    // the title again after closing and opening the game: nothing that happens behind it is saved
    await pg.goto(`${BASE}/?${RES}`, { waitUntil: 'commit' });
    await ready();
    const asleep = await kept();
    if (!/Testholm/.test(await pg.textContent('#m-go'))) bad('Continue does not name the world');
    await frames(pg, 30);
    await pg.evaluate(() => { window.__hv.ff(150); window.__hv.save(); dispatchEvent(new Event('pagehide')); });
    if (await kept() !== asleep) bad('the evening behind the menu was saved over the world');
    await pg.click('#m-worlds');
    await until(() => document.querySelectorAll('.worlds li').length === 2, 'both worlds should be listed');
    console.log('worlds', await list());
    await snap(pg, 'menu-worlds');
    // back to the first, exactly as it was left
    await Promise.all([pg.waitForEvent('load'), pg.click(`.worlds li[data-id="${first.id}"] [data-do=open]`)]);
    await ready();
    const back = await world();
    console.log('left', first, 'and came back to', back);
    if (back.id !== first.id || back.homes !== first.homes || back.vills !== first.vills || Math.abs(back.t - first.t) > 3 || Math.abs(back.food - first.food) > 20) bad('the first world did not come back as it was left');
    // out to a file and in again as a world of its own; a broken file is turned down
    await pg.keyboard.press('Escape');
    await pg.click('#m-worlds');
    await until(() => document.querySelectorAll('.worlds li').length === 2, 'both worlds should still be listed');
    const [file] = await Promise.all([pg.waitForEvent('download'), pg.click(`.worlds li[data-id="${first.id}"] [data-do=file]`)]), path = await file.path();
    console.log('saved to', file.suggestedFilename());
    await pg.setInputFiles('#menuPage input[type=file]', { name: 'x.hearthvale', mimeType: 'application/json', buffer: Buffer.from('{"v":3,"seed":1}') });
    await until(() => document.querySelector('.say.bad')?.textContent, 'a broken file was not turned down');
    await pg.setInputFiles('#menuPage input[type=file]', path);
    await until(() => document.querySelectorAll('.worlds li').length === 3, 'the file did not open');
    // renaming and removing
    await pg.click(`.worlds li[data-id="${first.id}"] [data-do=name]`);
    await pg.fill('.asks input', 'Oldholm');
    await pg.keyboard.press('Enter');
    await until(() => document.querySelector('.worlds h3')?.textContent === 'Oldholm', 'the world was not renamed');
    await pg.click(`.worlds li[data-id="${second.id}"] [data-do=drop]`);
    await snap(pg, 'menu-remove');
    if ((await list()).length !== 3) bad('a world went without being asked about');
    await pg.click('.asks .warn');
    await until(() => document.querySelectorAll('.worlds li').length === 2, 'the world was not removed');
    if ((await list()).includes('Testholm')) bad('the wrong world was removed');
    // the picture's detail: the game opens again with it, in the same world
    await pg.click('#m-settings');
    await pg.click('[data-id=detail][data-v=low]');
    await pg.click('[data-id=hands][data-v=them]');
    await snap(pg, 'menu-settings');
    await Promise.all([pg.waitForEvent('load'), pg.click('#m-go')]);
    await ready();
    const last = await pg.evaluate(() => ({ tier: window.__hv.info().tier, name: window.__hv.sim().S.name, hands: window.__hv.sim().S.hands, menu: !!document.querySelector('#menu.show') }));
    if (last.tier !== 'low' || last.name !== 'Oldholm' || last.hands !== 'them' || last.menu) bad(`after the setting: ${JSON.stringify(last)}`);
    // the same game in a second tab: the first one stops, says so, and writes nothing more
    await pg.evaluate(() => window.__hv.ff(20));
    const tab = await ctx.newPage();
    watch(tab, 'menu 2');
    await open(tab, '');
    await until(() => document.querySelector('#elsewhere.show'), 'the first tab did not notice the second');
    // who builds, changed on the title: the world itself is told, and nothing else about it moves
    const was = JSON.parse(await kept());
    await tab.click('#m-settings');
    await tab.click('[data-id=hands][data-v=you]');
    const now = await tab.evaluate(() => JSON.parse(localStorage.getItem('hearthvale-v3')));
    if (now.hands !== 'you' || JSON.stringify({ ...now, hands: 0 }) !== JSON.stringify({ ...was, hands: 0 })) bad('changing who builds on the title changed more than that, or nothing');
    await snap(tab, 'menu-builds');
    await tab.click('#m-go');
    await tab.waitForFunction(() => !document.querySelector('#menu.show'), null, { timeout: 20000 });
    if (await tab.evaluate(() => window.__hv.sim().S.hands) !== 'you') bad('who builds was forgotten on the way into the game');
    await tab.evaluate(() => { window.__hv.ff(30); window.__hv.save(); });
    const theirs = await kept();
    await pg.evaluate(() => { window.__hv.ff(5); window.__hv.save(); dispatchEvent(new Event('pagehide')); });
    if (await kept() !== theirs) bad('two tabs wrote over each other');
    await snap(pg, 'menu-elsewhere');
    await ctx.close();
  },

  // ---------- a damaged save offers the last good world ----------
  rescue: async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    let pg = await ctx.newPage();
    watch(pg, 'rescue');
    await open(pg, '&fresh&nohelp&nopet');
    await pg.evaluate(() => { const S = window.__hv.sim().S; S.t = 150 * 13.4; window.__hv.save(); });
    const seed = await pg.evaluate(() => window.__hv.sim().S.seed);
    await pg.close(); // (closing saves once more: the damage has to come after that)
    pg = await ctx.newPage();
    await pg.goto(`${BASE}/legacy/`);
    await pg.evaluate(() => localStorage.setItem('hearthvale-v3', localStorage.getItem('hearthvale-v3').slice(0, 4000)));
    await pg.close();
    pg = await ctx.newPage();
    watch(pg, 'rescue 2');
    await open(pg, '&nopet');
    const got = await pg.evaluate(() => ({ seed: window.__hv.sim().S.seed, title: document.querySelector('#rescue.show h2')?.textContent, help: !!document.querySelector('#help.show'), torn: localStorage.getItem('hearthvale-v3-unread')?.length }));
    console.log('rescued world', got);
    if (got.seed !== seed || got.title !== 'Your last good world, day 14' || got.help || got.torn !== 4000) errors.push(`rescue: ${JSON.stringify(got)}`);
    await snap(pg, 'rescue');
    await pg.click('#bRescue');
    await pg.evaluate(() => window.__hv.save());
    if (await pg.evaluate(() => JSON.parse(localStorage.getItem('hearthvale-v3')).seed) !== seed) errors.push('rescue: the good world was not carried on');
    await ctx.close();
  },

  // ---------- the god pet ----------
  pet: async () => {
    const pg = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
    watch(pg, 'pet');
    await open(pg, '&seed=42&nohelp&sandbox');
    // choose a pet through the real UI
    await pg.waitForSelector('#choose.show', { timeout: 5000 });
    await pg.click('.pc[data-k="monkey"]');
    await pg.fill('#petNameIn', 'Pip');
    await snap(pg, 'pet-choose');
    await pg.click('#bChoose');
    const pet = await pg.evaluate(() => window.__hv.sim().S.pet?.name);
    if (pet !== 'Pip') errors.push(`pet: choosing failed (${pet})`);
    // hold the pet still while we aim at it (slow software frames would let it wander off the cursor)
    await pg.evaluate(() => { const hv = window.__hv, P = hv.sim().S.pet; P.mode = 'stay'; P.post = [P.x, P.y];
      P.need = { food: 100, energy: 100, fun: 100 };
      P.act = { id: 'wander', ph: 'do', tx: P.x, ty: P.y, t: 999, go: 0, tile: [Math.floor(P.x), Math.floor(P.y)] };
      const r = hv.rig; r.fx = P.x; r.fz = P.y; r.zoom = 0.12; r.apply(); window.__hv.setTime(150 * 0.42); });
    await frames(pg, 6);
    // stroke it with the mouse, straight after a "dance"
    const where = () => pg.evaluate(() => { const hv = window.__hv, c = hv.renderer.pet.centre;
      const v = { x: c.x, y: c.y, z: c.z, project: null }; const p = hv.rig.camera.position.clone().set(c.x, c.y, c.z).project(hv.rig.camera);
      void v; return { x: ((p.x + 1) / 2) * innerWidth, y: ((1 - p.y) / 2) * innerHeight }; });
    let at = await where();
    await pg.evaluate(() => { const S = window.__hv.sim().S; S.pet.last = { id: 'dance', t: S.t }; });
    const w0 = await pg.evaluate(() => window.__hv.sim().S.pet.w.dance);
    await pg.mouse.move(at.x, at.y);
    await frames(pg, 3);
    await pg.mouse.down();
    await pg.mouse.up();
    await frames(pg, 4);
    await snap(pg, 'pet-stroke');
    const after = await pg.evaluate(() => ({ w: window.__hv.sim().S.pet.w.dance, strokes: window.__hv.sim().S.stat.strokes }));
    if (!(after.w > w0 && after.strokes === 1)) errors.push(`pet: stroke did not teach (${w0} -> ${after.w}, strokes ${after.strokes})`);
    // scold it with a right-click
    at = await where();
    const love0 = await pg.evaluate(() => window.__hv.sim().S.pet.love);
    await pg.mouse.click(at.x, at.y, { button: 'right' });
    await frames(pg, 3);
    await snap(pg, 'pet-scold');
    if (!(await pg.evaluate((l) => window.__hv.sim().S.pet.love < l, love0))) errors.push('pet: scold did nothing');
    // down at its nose, a hand that points at the sky beside it is still there
    await pg.evaluate(() => { const r = window.__hv.rig; r.zoom = 0; r.apply(); });
    await pg.mouse.move(420, 150);
    await frames(pg, 4);
    const sky = await pg.evaluate(() => { const h = window.__hv, p = h.renderer.hand.grip.clone(); p.y -= h.bendDrop(p.x, p.z); p.project(h.rig.camera); return { seen: h.renderer.hand.root.visible, x: p.x, y: p.y }; });
    if (!sky.seen || Math.abs(sky.x) > 1.1 || Math.abs(sky.y) > 1.3) errors.push(`pet: the hand is lost against the sky (${JSON.stringify(sky)})`);
    // and it answered with its own sounds (a monkey: monkey_happy, monkey_sad)
    await pg.waitForTimeout(300);
    const ps = await pg.evaluate(() => window.__hv.voices());
    console.log(`pet sounds: ${ps.spoken.filter((e) => e.startsWith('monkey_')).join(', ') || 'none'} (audio ${ps.running ? 'running' : 'not running'})`);
    if (ps.count && ps.running && !ps.spoken.some((e) => e.startsWith('monkey_'))) errors.push('pet: no sound when stroked or scolded');
    // each species at a different size
    for (const [kind, xp] of [['sheep', 0], ['monkey', 60], ['chicken', 200]]) {
      await pg.evaluate(([kind, xp]) => { const hv = window.__hv, sim = hv.sim(), S = sim.S, [sx, sy] = S.start, old = { x: sx + 2.6, y: sy + 2.4 };
        sim.choosePet(kind, kind, old.x, old.y); S.pet.face = Math.PI / 2 - 0.7; S.pet.xp = xp; S.pet.stage = xp >= 160 ? 2 : xp >= 40 ? 1 : 0; S.pet.mode = 'stay'; S.pet.post = [old.x, old.y];
        if (kind === 'monkey') { S.pet.w = { help: 4, plant: 4, dance: 4, play: 1, mischief: 0.2 }; }
        if (kind === 'chicken') { S.pet.w = { help: 0.3, plant: 0.3, dance: 0.3, play: 1, mischief: 4 }; }
        S.pet.act = { id: 'wander', ph: 'do', tx: old.x, ty: old.y, t: 99, go: 0, tile: [Math.floor(old.x), Math.floor(old.y)] };
        const r = hv.rig; r.fx = old.x; r.fz = old.y; r.zoom = 0.1; r.apply(); }, [kind, xp]);
      await pg.mouse.move(80, 700);
      await frames(pg, 8);
      await snap(pg, `pet-${kind}`);
    }
    // the pet pen: build one by the village, then see the pet asleep in it at night and about by day
    const pen = await pg.evaluate(() => {
      const hv = window.__hv, sim = hv.sim(), S = sim.S, [sx, sy] = S.start;
      S.wood = 999;
      for (let r = 3; r < 14; r++)
        for (let k = 0; k < 24; k++) {
          const a = (k / 24) * Math.PI * 2, x = Math.round(sx + Math.cos(a) * r), y = Math.round(sy + Math.sin(a) * r);
          if (sim.build('pen', x, y)) {
            const s = S.structs.find((o) => o.k === 'pen'); s.prog = 1;
            return [s.x, s.y];
          }
        }
      return null;
    });
    if (!pen) errors.push('pet: could not build a pen');
    else {
      await pg.evaluate(([x, y]) => { const hv = window.__hv, S = hv.sim().S, P = S.pet;
        P.x = P.px = x + 0.5; P.y = P.py = y + 0.5; P.mode = 'stay'; P.post = [x + 0.5, y + 0.5]; P.need.energy = 20;
        P.act = { id: 'sleep', ph: 'do', tx: x + 0.5, ty: y + 0.5, t: 999, go: 0, tile: [x, y], pen: true };
        window.__hv.setTime(Math.floor(S.t / 150) * 150 + 0.92 * 150);
        const r = hv.rig; r.fx = x + 0.5; r.fz = y + 0.5; r.zoom = 0.12; r.apply(); }, pen);
      await frames(pg, 10);
      await snap(pg, 'pet-pen-night');
      const e0 = await pg.evaluate(() => window.__hv.sim().S.pet.need.energy);
      await pg.evaluate(() => window.__hv.ff(30));
      const e1 = await pg.evaluate(() => window.__hv.sim().S.pet.need.energy);
      if (!(e1 > e0 + 20)) errors.push(`pet: no faster rest in the pen (${e0} -> ${e1})`);
      await pg.evaluate(([x, y]) => { const S = window.__hv.sim().S, P = S.pet; window.__hv.setTime(Math.floor(S.t / 150) * 150 + 0.45 * 150);
        P.x = P.px = x + 0.5; P.y = P.py = y + 1.2; P.act = { id: 'wander', ph: 'do', tx: P.x, ty: P.y, t: 99, go: 0, tile: [x, y + 1] }; }, pen);
      await frames(pg, 10);
      await snap(pg, 'pet-pen-day');
    }
    await pg.close();
  },

  // ---------- the Red tribe ----------
  rival: async () => {
    const pg = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
    watch(pg, 'rival');
    await open(pg, '&seed=42&nohelp&nopet&sandbox&nosave');
    await pg.evaluate(() => window.__hv.ff(150 * 1.5));
    await pg.evaluate(() => localStorage.removeItem('hearthvale-border'));
    // the HUD's Red tribe row takes you to their village
    await pg.click('#hrr');
    await pg.evaluate(() => { const hv = window.__hv, S = hv.sim().S; window.__hv.setTime(Math.floor(S.t / 150) * 150 + 0.42 * 150); hv.rig.zoom = 0.32; hv.rig.apply(); });
    await pg.mouse.move(80, 700);
    // once the camera has flown there
    await pg.waitForFunction(() => { const { fx, fz } = window.__hv.rig, was = window.__was; window.__was = [fx, fz]; return was && Math.hypot(fx - was[0], fz - was[1]) < 0.01; }, null, { timeout: 60000, polling: 400 });
    await frames(pg, 10);
    await snap(pg, 'rival-village');
    const info = await pg.evaluate(() => { const S = window.__hv.sim().S;
      return { met: !!S.hinted.metRival, homes: S.homes.filter((b) => b.tribe === 1).length, people: S.vills.filter((v) => v.tribe === 1).length }; });
    console.log('red tribe', info);
    if (!info.met) errors.push('rival: clicking the Red tribe did not take us there');
    // both borders are drawn, and B hides them
    const borders = await pg.evaluate(() => window.__hv.renderer.border.counts);
    console.log('border segments [ours, theirs]', borders);
    if (!(borders[0] > 0 && borders[1] > 0)) errors.push(`rival: borders missing (${borders})`);
    await pg.keyboard.press('b');
    await frames(pg, 3);
    if ((await pg.evaluate(() => window.__hv.renderer.border.counts)).some((n) => n > 0)) errors.push('rival: B did not hide the borders');
    await pg.keyboard.press('b');
    // a Red festival at dusk: their bunting and lanterns
    await pg.evaluate(() => { const S = window.__hv.sim().S; S.rival.fest = 30; window.__hv.setTime(Math.floor(S.t / 150) * 150 + 0.78 * 150); });
    await frames(pg, 12);
    await snap(pg, 'rival-festival');
    await pg.evaluate(() => { const S = window.__hv.sim().S; S.rival.fest = 0; window.__hv.setTime(Math.floor(S.t / 150) * 150 + 0.42 * 150); });
    if (!info.homes) errors.push('rival: no Red homes');
    // win one home over: show a half-won pennant, then bless it until it joins
    const home = await pg.evaluate(() => { const S = window.__hv.sim().S, reds = S.homes.filter((b) => b.tribe === 1);
      reds.forEach((b, i) => { b.bel = i % 2 ? 50 : 88; });
      return reds[0] ? { id: reds[0].id, x: reds[0].x, y: reds[0].y } : null; });
    await frames(pg, 6);
    await snap(pg, 'rival-winning');
    if (home) {
      const joined = await pg.evaluate((h) => { const hv = window.__hv, sim = hv.sim(), S = sim.S; S.best = 999;
        sim.useTool('bloom', h.x, h.y); return S.homes.find((b) => b.id === h.id)?.tribe === 0; }, home);
      if (!joined) errors.push('rival: a blessing did not win the home over');
      await frames(pg, 30);
      await snap(pg, 'rival-joined');
    }
    await pg.close();
  },

  // ---------- other quality tiers (single shadow map paths) ----------
  tiers: async () => {
    for (const tier of ['high', 'medium', 'low']) {
      const pg = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
      watch(pg, `q=${tier}`);
      await open(pg, `&seed=42&nohelp&nopet&q=${tier}`);
      await pg.waitForTimeout(600);
      await shot(pg, `quality-${tier}`, () => { window.__hv.setTime(0.42 * 150); });
      console.log(`q=${tier} renderer.info`, await pg.evaluate(() => window.__hv.info()));
      await pg.close();
    }
  },

  // ---------- installable and offline ----------
  pwa: async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const pg = await ctx.newPage();
    watch(pg, 'pwa');
    await open(pg, '&seed=42&nohelp&nopet&nosave');
    const manifest = await pg.evaluate(() => document.querySelector('link[rel=manifest]')?.getAttribute('href'));
    if (!manifest) errors.push('pwa: no manifest link');
    const sw = await pg.evaluate(() => Promise.race([navigator.serviceWorker.ready.then(() => true), new Promise((r) => setTimeout(() => r(false), 20000))]));
    if (!sw) errors.push('pwa: service worker never became ready');
    else {
      // let the precache finish, then play offline
      await pg.waitForFunction(() => caches.keys().then((k) => k.length > 0), null, { timeout: 20000 });
      await pg.waitForTimeout(1500);
      await ctx.setOffline(true);
      await pg.reload();
      const offline = await pg.waitForFunction(() => window.__hv?.ready, null, { timeout: 75000 }).then(() => true).catch(() => false);
      console.log('plays offline:', offline);
      if (!offline) errors.push('pwa: the game did not load offline');
      // the untouched prototype loads its font from Google, which fails offline (expected)
      const lp = await ctx.newPage();
      watch(lp, 'pwa-legacy', (t) => /Failed to load resource|ERR_|net::/.test(t));
      const legacyOffline = await lp.goto(`${BASE}/legacy/`).then(() => lp.evaluate(() => !!document.querySelector('#cv'))).catch(() => false);
      console.log('prototype offline:', legacyOffline);
      if (!legacyOffline) errors.push('pwa: /legacy/ did not load offline');
    }
    await ctx.close();
  },

  // ---------- a new version shows the first time the game is opened after it goes live ----------
  update: async () => {
    // the built game from a server of our own, whose index.html can change under the browser's feet
    const root = resolve('dist'), type = { html: 'text/html', js: 'text/javascript', css: 'text/css', webmanifest: 'application/manifest+json', wasm: 'application/wasm' };
    let title = 'Hearthvale';
    const host = createHttp((q, r) => {
      const path = decodeURIComponent(new URL(q.url, BASE).pathname), file = join(root, path.endsWith('/') ? path + 'index.html' : path);
      if (!file.startsWith(root) || !existsSync(file)) return void r.writeHead(404).end();
      const body = readFileSync(file);
      // (GitHub Pages lets the browser keep a page for ten minutes; the game has to look past that too)
      r.writeHead(200, { 'content-type': type[file.split('.').pop()] ?? 'application/octet-stream', 'cache-control': 'max-age=600' });
      r.end(file === join(root, 'index.html') ? String(body).replace(/<title>[^<]*/, '<title>' + title) : body);
    });
    await new Promise((r) => host.listen(PORT + 1, r));
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } }), url = `http://localhost:${PORT + 1}/?${RES}&seed=42&nohelp&nopet&nosave`;
    const visit = async () => {
      const pg = await ctx.newPage();
      watch(pg, 'update', (t) => /Failed to load resource|ERR_|net::/.test(t));
      await pg.goto(url, { waitUntil: 'commit' });
      await pg.waitForFunction(() => document.querySelector('title')?.textContent, null, { timeout: 30000 });
      return pg;
    };
    try {
      let pg = await visit();
      await pg.evaluate(() => navigator.serviceWorker.ready);
      await pg.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 60000 });
      await pg.close();
      title = 'Hearthvale, newer';
      pg = await visit();
      const first = await pg.title();
      console.log('opened after an update:', first);
      if (first !== title) errors.push(`update: the old game (${first}) opened after a new one went live`);
      await pg.close();
      await new Promise((r) => { host.close(r); host.closeAllConnections(); });
      pg = await visit();
      const plays = await pg.waitForFunction(() => window.__hv?.ready, null, { timeout: 60000 }).then(() => true, () => false);
      console.log('plays with the server gone:', plays);
      if (!plays) errors.push('update: the game did not open with the server gone');
    } finally {
      host.closeAllConnections();
      host.close();
      await ctx.close();
    }
  },

  // ---------- legacy prototype ----------
  legacy: async () => {
    const leg = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    // The prototype loads its font from Google; a blocked font request is not a game error.
    watch(leg, 'legacy', (t) => /Failed to load resource|ERR_|net::/.test(t));
    await leg.goto(`${BASE}/legacy/`);
    await leg.waitForTimeout(1500);
    const legOk = await leg.evaluate(() => !!document.querySelector('#cv') && document.querySelector('#cv').width > 0);
    if (!legOk) errors.push('legacy: canvas missing');
    await leg.screenshot({ path: 'shots/legacy.png' });
  },
};

// The sections don't depend on each other, so a few run at once, longest first.
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',');
const queue = Object.keys(sections).filter((k) => !only || only.includes(k));
const T0 = Date.now();
try {
  await Promise.all([0, 1, 2].map(async () => {
    for (let k; (k = queue.shift());) {
      const t = Date.now();
      const mine = [];
      await opened.run(mine, sections[k]).catch((e) => errors.push(`${k}: ${e.message}`));
      for (const it of mine) await it.close().catch(() => {});
      console.log(`· ${k}: ${((Date.now() - t) / 1000).toFixed(0)} s`);
    }
  }));
} finally {
  await browser.close();
  await server.close();
}

if (errors.length) {
  console.error('SMOKE FAILED:\n' + errors.join('\n'));
  process.exit(1);
}
console.log('smoke ok in ' + ((Date.now() - T0) / 1000).toFixed(0) + ' s: screenshots in shots/');
