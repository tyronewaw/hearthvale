// Smoke test: build, serve the production bundle, play a little in headless Chromium,
// fail on any console error, and save screenshots to shots/.
// Usage: npm run smoke            (builds first)
//        npm run smoke -- --no-build
//        npm run smoke -- --only=pet,rival   (just these sections, while fixing one)
import { AsyncLocalStorage } from 'node:async_hooks';
import { execSync, spawn } from 'node:child_process';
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
/** Each section has a browser of its own. In one browser they would share one (software) graphics card, and a page could wait two minutes for another's pictures. */
const launch = () => chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const mine = new AsyncLocalStorage();
const browser = { newContext: (...a) => mine.getStore().newContext(...a), newPage: (...a) => mine.getStore().newPage(...a) };

/** Waits for a world to be ready to play. If it never is, says where it stuck. */
const loaded = (pg) => pg.waitForFunction(() => window.__hv?.ready && document.querySelector('#loading.done'), null, { timeout: 90000 }).catch(async (e) => {
  const frames = await pg.evaluate(() => new Promise((done) => { let n = 0; const f = () => { n++; requestAnimationFrame(f); }; requestAnimationFrame(f); setTimeout(() => done(n), 5000); })).catch(() => -1);
  const at = await pg.evaluate((frames) => ({ frames, hidden: document.hidden, focus: document.hasFocus(), url: location.search, state: document.readyState, hv: !!window.__hv, ready: window.__hv?.ready, loading: document.querySelector('#loading')?.className, says: document.body.innerText.slice(0, 200), errand: sessionStorage.getItem('hearthvale-go')?.slice(0, 120) }), frames).catch((x) => String(x));
  throw new Error(`${e.message.split('\n')[0]} The page: ${JSON.stringify(at)}`);
});
/** Every shader is built behind the loading screen: one built later is a frame that hangs. What such late ones were for, told by what is drawn with them. */
const lateOnes = () => {
  const R = window.__hv?.renderer, out = [];
  if (!R) return out;
  const whose = (o) => Object.entries(R).find(([k, v]) => k !== 'scene' && v && typeof v === 'object' && Object.values(v).flat(2).some((x) => x === o || x?.mesh === o || (x === o.parent && x !== R.scene)))?.[0] ?? '?';
  for (const m of R.plain) if (m.instanceColor) out.push(`${whose(m)}: coloured only now (${Object.keys(m.geometry.attributes).join('/')})`);
  if (!R.late) return out;
  for (const p of R.gl.info.programs) {
    if (R.built.has(p.cacheKey)) continue;
    const who = new Set();
    R.scene.traverse((o) => { for (const m of [o.material, o.customDepthMaterial].flat()) if (m && [...(R.gl.properties.get(m).programs?.values() ?? [])].includes(p)) who.add(`${o.name || o.type} (${whose(o)}, ${m.type}, ${Object.keys(o.geometry?.attributes ?? {}).join('/')})`); });
    out.push([...who].slice(0, 2).join(' and ') || p.name || p.type);
  }
  return out;
};

function watch(page, label, ignore = () => false) {
  // (asked as the page is put away, when it has been through the most)
  const shut = page.close.bind(page);
  page.close = async (...a) => {
    errors.push(...(await page.evaluate(lateOnes)).map((l) => `${label}: not made ready behind the loading screen: ${l}`));
    return shut(...a);
  };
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

/** A check that is a script of its own, with its own browser. */
async function apart(name, ...script) {
  const said = [];
  const code = await new Promise((done) => {
    const p = spawn(process.execPath, script);
    for (const s of [p.stdout, p.stderr]) s.on('data', (d) => said.push(String(d)));
    p.on('close', done);
  });
  console.log(said.join('').trimEnd());
  if (code) errors.push(`${name}: ${said.join('').split('\n').filter((l) => l.startsWith('FAULT')).join('; ') || `the check stopped (${code})`}`);
}

const sections = {
  // ---------- desktop ----------
  input: async () => {
    const desk = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
    watch(desk, 'desktop');
    await open(desk, '&seed=42&nohelp&sandbox&nopet');
    await desk.waitForTimeout(600); // let the loading veil fade
    await snap(desk, 'desktop-start');

    // The tools that reshape land are out of play (RULES.shaping): none on the bar. (`buttons` checks that nothing the mouse does digs.)
    const bar = await desk.evaluate(() => [...document.querySelectorAll('#bar button, .tool')].map((b) => b.id || b.textContent.trim()));
    console.log('toolbar', [...new Set(bar)].join(' '));
    if (!bar.length || bar.some((t) => /raise|lower|flat|level|isle|rise/i.test(t))) errors.push(`desktop: a tool that reshapes land is still on the bar (${bar})`);

    // Drag to pan: the focus must move.
    const f0 = await desk.evaluate(() => [window.__hv.rig.fx, window.__hv.rig.fz]);
    await desk.evaluate(() => window.__hv.setTool('hand'));
    await desk.mouse.move(860, 520);
    await desk.mouse.down({ button: 'right' });
    for (let i = 1; i <= 10; i++) await desk.mouse.move(860 - i * 25, 520 - i * 12);
    await desk.mouse.up({ button: 'right' });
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
      const hv = window.__hv, m = hv.sim(), S = m.S, r = hv.rig, I = (x, y) => (((y % window.__hv.N) + window.__hv.N) % window.__hv.N) * window.__hv.N + (((x % window.__hv.N) + window.__hv.N) % window.__hv.N);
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
    await desk.keyboard.press('2');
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

  // ---------- people you know ----------
  known: async () => {
    const pg = await newPage('known');
    await open(pg, '&seed=42&nohelp&nopet&fresh&nosave');
    const ok = (what, good, r) => { if (!good) errors.push(`known: ${what}: ${JSON.stringify(r)}`); };
    const S = (f, a) => pg.evaluate(f, a);
    await S(() => { const hv = window.__hv, S = hv.sim().S; for (let i = 0; i < 30; i++) { S.food = 900; S.wood = 300; hv.ff(10); } hv.setTime((Math.floor(S.t / 150) + 1.4) * 150); hv.ff(20); hv.sim().drain(); }); // (and nobody reads out the news of all that time)
    await frames(pg, 16);
    const row = () => S(() => Number(document.querySelector('#hkn b').textContent)), six = await row();
    ok('you start by knowing the first six', six === 6, six);
    /** Somebody out of doors in clear view, and where their middle is on the screen. */
    const spot = (id) => S((id) => {
      const hv = window.__hv, v = hv.sim().S.vills.find((o) => o.id === id), p = hv.renderer.villagers.drawn.find((o) => o.v.id === id)?.p;
      if (!v || !p) return null;
      const q = hv.rig.camera.position.clone().set(p.x, hv.groundAt(p.x, p.z) - hv.bendDrop(p.x, p.z) + 0.3, p.z).project(hv.rig.camera);
      return [((q.x + 1) * innerWidth) / 2, ((1 - q.y) * innerHeight) / 2];
    }, id);
    // carry a stranger a little way, by mouse
    let met = null;
    for (let turn = 0; turn < 8 && !met; turn++) {
      const id = await S((turn) => {
        const hv = window.__hv, S = hv.sim().S, r = hv.rig, far = (v) => Math.min(...[...S.homes, ...S.structs].map((b) => Math.hypot(b.x + 1 - v.x, b.y + 1 - v.y)));
        const v = S.vills.filter((v) => !v.tribe && !v.in && S.t - v.born > 400 && !S.known.some((k) => k.id === v.id)).sort((a, b) => far(b) - far(a))[turn % 4];
        if (!v) return 0;
        r.still(); r.fx = v.x; r.fz = v.y; r.zoom = 0.08; r.apply();
        return v.id;
      }, turn);
      if (!id) { await S(() => window.__hv.ff(5)); continue; }
      await frames(pg, 3);
      for (let i = 0; i < 2; i++) { const p = await spot(id); if (p) await pg.mouse.move(...p); await frames(pg, 1); }
      await pg.mouse.down(); await pg.mouse.up(); await frames(pg, 3);
      if (!(await S(() => window.__hv.sim().S.held))) continue;
      const held = await S(() => window.__hv.sim().S.held.v?.id ?? 0);
      await pg.mouse.move(760, 470, { steps: 12 }); await pg.waitForTimeout(500);
      await pg.mouse.down(); await pg.mouse.up();
      await pg.waitForFunction(() => !window.__hv.sim().S.held && !window.__hv.sim().S.flying.length, null, { timeout: 30000 }).catch(() => errors.push('known: the stranger never landed'));
      if (held && (await S((id) => window.__hv.sim().S.known.some((k) => k.id === id), held))) met = held;
      else if (held) ok('somebody you carried is somebody you know', false, held);
      if (held) break;
    }
    ok('a stranger could be picked up', met, met);
    await pg.waitForTimeout(400); await frames(pg, 16);
    ok('the row counts one more', (await row()) === 7, await row());
    // the list, and a click on a name in it
    await pg.click('#hkn'); await frames(pg, 20);
    const list = await S(() => [...document.querySelectorAll('#known button')].map((b) => b.textContent));
    ok('the list says who each of them is', list.length === 7 && /carried|lifted|threw|husband|wife|child|home/i.test(list[6]), list);
    await pg.click('#known button:nth-of-type(7)'); await pg.waitForTimeout(2600); await frames(pg, 6);
    const there = await S((id) => { const hv = window.__hv, v = hv.sim().S.vills.find((v) => v.id === id); return { far: v && Math.hypot(v.x - hv.rig.fx, v.y - hv.rig.fz), gold: document.querySelector('#names .sought')?.textContent }; }, met);
    ok('a click takes you to them, and shows which they are', there.far < 4 && there.gold, there);
    await snap(pg, 'known-list');
    await pg.click('#hkn'); await frames(pg, 3);
    ok('the list shuts again', await S(() => document.getElementById('known').hidden), null);
    // news of a birth, from the other side of the planet
    const ma = await S(() => {
      const hv = window.__hv, S = hv.sim().S, v = S.known.map((k) => S.vills.find((v) => v.id === k.id)).find((v) => v?.sex && S.homes.some((h) => h.id === v.home));
      if (!v) return 0;
      S.known.find((k) => k.id === v.id).did.push({ k: 'match', t: S.t, who: v.mate });
      hv.rig.still(); hv.rig.fx = (v.x + 60) % hv.N; hv.rig.fz = (v.y + 60) % hv.N; hv.rig.zoom = 0.3; hv.rig.apply();
      v.baby = 0.2;
      return v.id;
    });
    ok('one of the first six has a home and could have a child', ma, ma);
    await pg.waitForFunction(() => { const t = document.getElementById('toast'); return t.classList.contains('show') && t.classList.contains('go') && /you/i.test(t.textContent); }, null, { timeout: 60000 }).catch(() => errors.push('known: no news of the birth'));
    const said = await S(() => document.getElementById('toast').textContent);
    ok('the news says what you once did for them', /child|another|called|new (son|daughter)/.test(said) && /you/i.test(said), said);
    await pg.click('#toast'); await pg.waitForTimeout(2600); await frames(pg, 6);
    const home = await S((id) => { const hv = window.__hv, v = hv.sim().S.vills.find((v) => v.id === id), n = hv.N, d = (a, b) => ((((a - b + n / 2) % n) + n) % n) - n / 2; return Math.hypot(d(v.x, hv.rig.fx), d(v.y, hv.rig.fz)); }, ma);
    ok('a click on the news takes you there', home < 6, home);
    // she comes to the door with the baby, and the view leans in
    await frames(pg, 30);
    const met2 = await S((id) => { const hv = window.__hv, S = hv.sim().S, v = S.vills.find((v) => v.id === id), day = (S.t / 150) % 1; return { in: !!v.in, arms: !!v.arms, lift: v.lift - S.t, day, fov: hv.rig.camera.fov }; }, ma);
    ok('by day she comes out and holds the baby up', met2.day > 0.7 || met2.day < 0.25 || (!met2.in && met2.arms && met2.lift > -6), met2);
    await snap(pg, 'known-news');
    // the view goes along with them for a moment, but never against the player
    await pg.click('#hkn'); await frames(pg, 3); await pg.click('#known button'); await pg.waitForTimeout(2300);
    await pg.mouse.move(800, 420); await pg.mouse.down({ button: 'right' }); await pg.mouse.move(560, 420, { steps: 8 }); await pg.mouse.up({ button: 'right' });
    await pg.waitForTimeout(900); await frames(pg, 3);
    const mine1 = await S(() => [window.__hv.rig.fx, window.__hv.rig.fz]); await pg.waitForTimeout(900); await frames(pg, 3);
    const mine2 = await S(() => [window.__hv.rig.fx, window.__hv.rig.fz]);
    await pg.waitForTimeout(700); await frames(pg, 20);
    const fov = await S(() => window.__hv.rig.camera.fov);
    ok('and sits back as it was', fov === 48, fov);
    ok('once you move the view yourself, it stays where you put it', Math.hypot(mine1[0] - mine2[0], mine1[1] - mine2[1]) < 0.3, { mine1, mine2 });
    console.log('known:', said);
    await pg.close();
  },

  // ---------- one last wish, and a grave with something to say ----------
  wish: async () => {
    const pg = await newPage('wish');
    await open(pg, '&seed=42&nohelp&nopet&fresh&nosave');
    const ok = (what, good, r) => { if (!good) errors.push(`wish: ${what}: ${JSON.stringify(r)}`); };
    const S = (f, a) => pg.evaluate(f, a);
    const go = async (x, y, up = 0) => {
      await pg.mouse.move(...(await S(([x, z, up]) => { const hv = window.__hv, n = hv.N, N = (a, b) => a + ((((b - a + n / 2) % n) + n) % n) - n / 2, X = N(hv.rig.fx, x), Z = N(hv.rig.fz, z), v = hv.rig.camera.position.clone().set(X, hv.groundAt(x, z) - hv.bendDrop(X, Z) + up, Z).project(hv.rig.camera); return [((v.x + 1) * innerWidth) / 2, ((1 - v.y) * innerHeight) / 2]; }, [x, y, up])), { steps: 3 });
      await frames(pg, 3);
    };
    // one of the first six comes to the last of their life
    const old = await S(() => {
      const hv = window.__hv, m = hv.sim(), S = m.S;
      for (let i = 0; i < 30; i++) { S.food = 900; S.wood = 300; hv.ff(10); }
      hv.setTime((Math.floor(S.t / 150) + 1.3) * 150);
      const v = S.vills.find((v) => S.known.some((k) => k.id === v.id) && v.home && v.type !== 'worker') ?? S.vills.find((v) => S.known.some((k) => k.id === v.id) && v.home);
      v.lean = 0.5; v.bel = 70;
      for (let i = 0; i < 3000 && !v.wish && !v.end; i++) { if (i % 10 === 0) v.born -= 30; m.tick(); }
      m.drain();
      if (!v.wish) return null;
      v.wish.k = 'sea';
      m.emit({ k: 'wish', ev: 'asked', id: v.id, x: v.x, y: v.y });
      hv.ff(30);
      return { id: v.id, name: v.name ?? '', st: v.st, left: v.end ?? null };
    });
    ok('somebody you know asks, and sits down to wait', old && old.st === 'sit', old);
    await frames(pg, 20);
    ok('a flag says so', await S(() => document.getElementById('w-wish')?.offsetWidth > 0), null);
    await pg.click('#w-wish'); await pg.waitForTimeout(2600); await frames(pg, 20);
    let r = await S((id) => { const hv = window.__hv, v = hv.sim().S.vills.find((v) => v.id === id), lamp = hv.renderer.lanterns.over(id); return { far: Math.hypot(v.x - hv.rig.fx, v.y - hv.rig.fz), lamp: !!lamp }; }, old.id);
    ok('the flag takes you there, and a lantern hangs over them', r.far < 4 && r.lamp, r);
    await snap(pg, 'wish-asking');
    // carried to the sea, by mouse
    const shore = await S((id) => {
      const hv = window.__hv, S = hv.sim().S, N = hv.N, v = S.vills.find((v) => v.id === id), h = (x, y) => S.h[((y + N) % N) * N + ((x + N) % N)], d = (a, b) => { const q = Math.abs(a - b); return Math.min(q, N - q); };
      let best = null, bd = 1e9;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        if (!(h(x, y) > 0 && h(x + 1, y) > 0 && h(x, y + 1) > 0 && h(x + 1, y + 1) > 0) || S.tree[y * N + x] || S.rock[y * N + x]) continue;
        let sea = 0; for (let i = 2; i < 5; i++) for (let j = -1; j < 3; j++) sea += h(x + i, y + j) === 0;
        if (sea === 12 && d(x, v.x) + d(y, v.y) < bd) { bd = d(x, v.x) + d(y, v.y); best = [x + 0.5, y + 0.5]; }
      }
      return best;
    }, old.id);
    let held = 0;
    for (let turn = 0; turn < 6 && held !== old.id; turn++) {
      const p = await S(([id, turn]) => { const hv = window.__hv, v = hv.sim().S.vills.find((v) => v.id === id), r = hv.rig; r.still(); r.fx = v.x; r.fz = v.y; r.zoom = 0.06; r.yaw += turn ? 1.05 : 0; r.apply(); return [v.x, v.y]; }, [old.id, turn]);
      await frames(pg, 3); await go(...p, 0.22);
      await pg.mouse.down(); await pg.mouse.up(); await frames(pg, 3);
      held = await S(() => window.__hv.sim().S.held?.v?.id ?? 0);
      if (held && held !== old.id) { await pg.keyboard.press('Escape'); await pg.waitForTimeout(700); }
    }
    ok('they can be picked up', held === old.id, held);
    await S(([x, y]) => { const r = window.__hv.rig; r.still(); r.fx = x; r.fz = y; r.zoom = 0.1; r.apply(); }, shore);
    await frames(pg, 3); await go(...shore); await pg.waitForTimeout(600);
    await pg.mouse.down(); await pg.mouse.up();
    r = await pg.waitForFunction((id) => window.__hv.sim().S.vills.find((v) => v.id === id)?.wish?.got, old.id, { timeout: 30000 }).then((h) => h.jsonValue(), () => null);
    ok('put down by the sea, the wish is kept', r === 'kept', [r, shore]);
    await pg.waitForTimeout(500); await frames(pg, 10);
    await snap(pg, 'wish-kept');
    // their life ends there, and the grave tells of it when the hand rests on the stone
    const grave = await S((id) => {
      const hv = window.__hv, m = hv.sim(), S = m.S;
      for (let i = 0; i < 9000 && !S.graves.some((g) => g.id === id); i++) { S.food = 900; m.tick(); }
      const g = S.graves.find((g) => g.id === id);
      if (!g) return null;
      hv.setTime((Math.floor(S.t / 150) + 1.4) * 150); hv.ff(20);
      const r = hv.rig; r.still(); r.fx = g.x; r.fz = g.y; r.zoom = 0.02; r.apply();
      return { x: g.x, y: g.y, wish: g.wish };
    }, old.id);
    ok('the grave remembers it', grave?.wish?.got === 'kept', grave);
    if (grave) {
      let words = '';
      for (let turn = 0; turn < 6 && !words; turn++) {
        await S((t) => { const r = window.__hv.rig; r.yaw += t ? 1.05 : 0; r.apply(); }, turn);
        await frames(pg, 3); await go(grave.x, grave.y, 0.16); await pg.waitForTimeout(900); await frames(pg, 6);
        words = await S(() => { const e = document.getElementById('reading'); return e.classList.contains('show') ? e.innerText : ''; });
      }
      ok('the stone can be read', /sea/.test(words), words);
      ok('with no box beside it', await S(() => getComputedStyle(document.getElementById('tip')).display === 'none'), null);
      await snap(pg, 'wish-grave');
      console.log('wish:', words.replace(/\n+/g, ' / '));
    }
    await pg.close();
  },

  // ---------- a Well, a Spike, the Baths and the Pit ----------
  comfort: async () => {
    const pg = await newPage('comfort');
    await open(pg, '&seed=42&nohelp&nopet&fresh&nosave');
    const ok = (what, good, r) => { if (!good) errors.push(`comfort: ${what}: ${JSON.stringify(r)}`); };
    const [cx, cy] = await pg.evaluate(() => {
      const hv = window.__hv, m = hv.sim(), S = m.S, r = hv.rig, N = hv.N, I = (x, y) => (((y % N) + N) % N) * N + (((x % N) + N) % N), [x0, y0] = S.start, x = (x0 + 4) % N, y = (y0 + 3) % N, T = [];
      for (let j = -12; j <= 10; j++) for (let i = -12; i <= 10; i++) { const t = I(x + i, y + j); S.h[t] = 2; S.tree[t] = S.rock[t] = 0; T.push(t); }
      m.emit({ k: 'terrain', tiles: T }); m.emit({ k: 'flora', tiles: T });
      S.wood = 400; S.food = 900; m.setHands('you');
      hv.setTime(150 * 1.3);
      r.still(); r.fx = x; r.fz = y; r.zoom = r.zoomTo = 0.3; r.yaw = r.yawTo = 0.7; r.apply();
      return [x, y];
    });
    await pg.waitForTimeout(500);
    const S = (f, a) => pg.evaluate(f, a);
    const go = async (x, y, up = 0) => {
      await pg.mouse.move(...(await S(([x, z, up]) => { const hv = window.__hv, n = hv.N, N = (a, b) => a + ((((b - a + n / 2) % n) + n) % n) - n / 2, X = N(hv.rig.fx, x), Z = N(hv.rig.fz, z), v = hv.rig.camera.position.clone().set(X, hv.groundAt(x, z) - hv.bendDrop(X, Z) + up, Z).project(hv.rig.camera); return [((v.x + 1) * innerWidth) / 2, ((1 - v.y) * innerHeight) / 2]; }, [x, y, up])), { steps: 3 });
      await frames(pg, 3);
    };
    const click = async () => { await pg.mouse.down(); await pg.mouse.up(); await frames(pg, 3); };
    const said = [], put = async () => { await click(); said.push(await S(() => document.getElementById('toast').textContent)); };
    const shown = () => S(() => ['well', 'spike', 'baths', 'pit'].filter((k) => document.getElementById('s-' + k)?.offsetWidth));
    await pg.keyboard.press('2');
    await frames(pg, 2);
    let r = await shown();
    ok('anyone may dig a Well and raise a Spike, and no more', r.join() === 'well,spike', r);
    await pg.click('#s-well'); await go(cx + 3.5, cy - 6.5); await put();
    await pg.click('#s-spike'); await go(cx + 2.5, cy + 2.5); await put();
    await S(() => { window.__hv.sim().S.nature = 0.6; window.__hv.sim().S.tier = 1; window.__hv.sim().emit({ k: 'ui' }); }); await frames(pg, 3);
    r = await shown();
    ok('a kind god has the Baths', r.join() === 'well,spike,baths', r);
    await pg.click('#s-baths'); await go(cx + 5, cy - 2); await put();
    await S(() => { window.__hv.sim().S.nature = -0.6; window.__hv.sim().S.tier = -1; window.__hv.sim().emit({ k: 'ui' }); }); await frames(pg, 3);
    r = await shown();
    ok('a cruel god has the Pit', r.join() === 'well,spike,pit', r);
    await pg.click('#s-pit'); await go(cx - 1, cy + 5); await put();
    r = await S(() => window.__hv.sim().S.structs.filter((s) => !s.tribe).map((s) => `${s.k}${s.sz}`));
    ok('all four stand where they were put, in their own sizes', ['well1', 'spike1', 'baths2', 'pit2'].every((k) => r.includes(k)), [r, said]);
    await pg.keyboard.press('1');
    // wood is carried over, and they go up
    r = await S(() => { const hv = window.__hv, S = hv.sim().S; for (let i = 0; i < 60 && S.structs.some((s) => !s.tribe && s.prog < 1); i++) { S.food = 900; S.wood = 400; S.nature = 0.6; S.tier = 1; hv.setTime((Math.floor(S.t / 150) + 0.35) * 150); hv.ff(10); } return S.structs.map((s) => [s.k, s.prog]); });
    ok('they are built', r.every(([, p]) => p >= 1), r);
    // a day under a kind god: somebody comes to bathe, and the Well and the Spike have people leaning each their own way
    r = await S(() => {
      const hv = window.__hv, S = hv.sim().S, out = { baths: 0, well: 0, spike: 0 };
      hv.sim().setHands('both'); // (those with a home of their own go and bathe)
      for (let i = 0; i < 500; i++) { S.food = 900; S.wood = 300; S.nature = 0.6; S.tier = 1; hv.ff(1); out.baths = Math.max(out.baths, S.vills.filter((v) => v.st === 'bathe' && !v.mv).length); for (const k of ['well', 'spike']) out[k] = Math.max(out[k], S.vills.filter((v) => v.by === k).length); if (out.baths && out.well && out.spike && S.vills.some((v) => v.st === 'bathe' && !v.mv)) break; }
      return out;
    });
    ok('people bathe, and feel the Well and the Spike', r.baths && r.well && r.spike, r);
    const tip = async (k, up) => { const at = await S((k) => { const s = window.__hv.sim().S.structs.find((s) => s.k === k); return [s.x + s.sz / 2, s.y + s.sz / 2]; }, k); await go(...at, up); await pg.waitForTimeout(350); await frames(pg, 10); return S(() => document.getElementById('tip').textContent); };
    r = [await tip('well', 0.5), await tip('spike', 0.5), await tip('baths', 0.1), await tip('pit', 0.1)];
    ok('each says what it does', /fonder/.test(r[0]) && /dread/.test(r[1]) && /seats taken|end of the day/.test(r[2]) && /Boarded over/.test(r[3]), r);
    await S(() => window.__hv.timeOfDay(0.45));
    await snap(pg, 'comfort-kind');
    // a cruel one: somebody is picked up with the mouse, and dropped in
    r = await S(() => {
      const hv = window.__hv, S = hv.sim().S, p = S.structs.find((s) => s.k === 'pit');
      S.nature = -0.6; S.tier = -1; S.faith = 0;
      const v = S.vills.find((v) => !v.tribe && S.t - v.born > 300 && !v.baby && v.type !== 'worker');
      Object.assign(v, { x: p.x + 3.5, y: p.y + 0.5, px: p.x + 3.5, py: p.y + 0.5, tx: p.x + 3.5, ty: p.y + 0.5, mv: false, think: 60, in: false, st: '' });
      return { id: v.id, x: v.x, y: v.y, px: p.x + 1, py: p.y + 1 };
    });
    await frames(pg, 60);
    const at = await S((id) => { const v = window.__hv.sim().S.vills.find((v) => v.id === id); return v && [v.x, v.y]; }, r.id);
    await go(...(at ?? [r.x, r.y]), 0.25); await click();
    const held = await S(() => window.__hv.sim().S.held?.v?.id ?? null);
    await go(r.px, r.py, 0.05); await pg.waitForTimeout(700); await frames(pg, 5); await click();
    await pg.waitForFunction(() => window.__hv.sim().S.below.length, null, { timeout: 15000 }).catch(() => {});
    await snap(pg, 'comfort-cruel');
    const fed = await S(() => { const S = window.__hv.sim().S; return { below: S.below.map((v) => v.id), faith: S.faith, tip: document.getElementById('toast').textContent }; });
    ok('the Pit takes whoever is dropped in, and pays for them', held !== null && fed.below[0] === held && fed.faith > 20, { held, want: r.id, fed });
    r = await S(() => { window.__hv.ff(45); const S = window.__hv.sim().S; return { below: S.below.length, out: S.vills.filter((v) => v.spur > S.t).length }; });
    ok('and gives them back', !r.below && r.out, r);
    console.log('comfort:', fed.faith.toFixed(0), 'power');
    await pg.close();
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
        // whatever it took instead goes back down (with an empty hand Escape would open the menu, and the game would wait)
        if (await desk.evaluate(() => !!window.__hv.sim().S.held)) await desk.keyboard.press('Escape');
        missed.push(t.id);
        await frames(desk, 3);
      }
      return null;
    };
    const waitLanded = (key, before) => desk.waitForFunction(([k, b]) => window.__hv.sim().S.stat[k] > b, [key, before], { timeout: 15000 }).then(() => true).catch(() => false);
    let target = await grabVillager();
    if (!target) errors.push('hand: could not grab a villager to drop');
    else {
      // (off at once: a hand held still on somebody gathers the people round them instead)
      await desk.mouse.move(target.x + 24, target.y + 10);
      await snap(desk, 'hand-reach');
      for (let i = 3; i <= 8; i++) { await desk.mouse.move(target.x + i * 10, target.y + i * 5); await frames(desk, 2); }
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
          const dx = ((v.x - t.vx + window.__hv.N * 1.5) % window.__hv.N) - window.__hv.N / 2, dz = ((v.y - t.vz + window.__hv.N * 1.5) % window.__hv.N) - window.__hv.N / 2;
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
    await desk.evaluate(() => window.__hv.setTool('totem'));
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

  // ---------- miracles, quests ----------
  // every miracle poured and thrown with a real mouse, from its button, by a god kind or cruel enough to have it
  miracles: async () => {
    const pg = await newPage('miracles');
    await open(pg, '&seed=42&nohelp&sandbox&nopet&nosave');
    await pg.waitForFunction(() => window.__hv.physicsReady(), null, { timeout: 30000 });
    const G = await pg.evaluate(() => {
      const hv = window.__hv, sim = hv.sim(), S = sim.S, [sx, sy] = S.start, N = window.__hv.N, k = (a, b) => ((b + N) % N) * N + ((a + N) % N);
      hv.ff(150 * 1.4);
      const say = sim.emit.bind(sim);
      window.__struck = {};
      sim.emit = (e) => { if (e.k === 'strike') window.__struck[e.what] = (window.__struck[e.what] ?? 0) + 1; say(e); };
      hv.setTime(Math.floor(S.t / 150) * 150 + 0.45 * 150);
      // open dry ground, a few steps from home, clear for eight tiles round
      let best = null, bs = 1e9;
      for (let y = -26; y <= 26; y++) for (let x = -26; x <= 26; x++) {
        const d = Math.hypot(x, y), X = sx + x, Y = sy + y;
        if (d < 9 || d > bs || S.structs.concat(S.homes).some((s) => Math.hypot(s.x - X, s.y - Y) < 7)) continue;
        let dry = true;
        for (let j = -7; j <= 7 && dry; j++) for (let i = -7; i <= 7 && dry; i++) dry = hv.groundAt(((X + i + N) % N) + 0.5, ((Y + j + N) % N) + 0.5) > 0.4;
        if (dry) { bs = d; best = [(X + N) % N, (Y + N) % N]; }
      }
      return best;
    });
    if (!G) return void errors.push('miracles: no open ground to try them on');
    const px = (x, z) => pg.evaluate(([x, z]) => {
      const hv = window.__hv, r = hv.rig, V = r.camera.position.clone(), N = window.__hv.N, near = (a, f) => f + ((((a - f + N / 2) % N) + N) % N) - N / 2, X = near(x, r.fx), Z = near(z, r.fz);
      V.set(X, hv.groundAt(x, z) - hv.bendDrop(X, Z), Z).project(r.camera);
      return { x: ((V.x + 1) / 2) * innerWidth, y: ((1 - V.y) / 2) * innerHeight };
    }, [x, z]);
    const done = {};
    for (const id of ['water', 'fest', 'heal', 'shield', 'verdant', 'fire', 'bolt', 'meteor']) {
      for (const how of ['pour', 'throw']) {
        await pg.evaluate(([id, x, y]) => {
          const hv = window.__hv, S = hv.sim().S, N = window.__hv.N, r = hv.rig, side = { heal: 1, shield: 1, verdant: 1, fire: -1, bolt: -1, meteor: -1 }[id] ?? 0;
          hv.setTool('hand');
          S.nature = side * 0.95; S.tier = side * 2; S.rest = {};
          S.zones.length = S.strikes.length = S.flying.length = 0;
          S.burnt = {}; S.wet = {}; S.fest = 0;
          window.__struck = {};
          for (let j = -7; j <= 7; j++) for (let i = -7; i <= 7; i++) { const k = ((y + j + N) % N) * N + ((x + i + N) % N); S.tree[k] = S.rock[k] = 0; }
          // (some burnt ground, so that what mends has something to mend)
          if (id === 'water' || id === 'verdant') for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) S.burnt[((y + j + N) % N) * N + ((x + i + N) % N)] = S.t + 90;
          hv.renderer.onEvent({ k: 'flora', tiles: [] });
          hv.renderer.onEvent({ k: 'ui' });
          r.still(); r.fx = x + 0.5; r.fz = y + 0.5; r.zoom = 0.2; r.yaw = 0.7; r.tilt = 0; r.apply();
        }, [id, ...G]);
        await frames(pg, 3);
        await pg.evaluate((id) => window.__hv.setTool(id), id);
        const p = await px(G[0] + 0.5, G[1] + 0.5);
        await pg.mouse.move(p.x - 40, p.y + 20);
        await pg.mouse.move(p.x, p.y, { steps: 4 });
        await frames(pg, 6);
        const at = () => pg.evaluate(() => {
          const S = window.__hv.sim().S, n = (o) => Object.values(o).filter((t) => t > S.t).length;
          return { tool: window.__hv.tool(), burnt: n(S.burnt), wet: n(S.wet), fest: S.fest, zones: S.zones.map((z) => z.k), strikes: S.strikes.length, trees: S.tree.reduce((a, t) => a + (t > 0), 0), homes: S.homes.length, pour: window.__hv.sim().pour?.id ?? null };
        });
        const was = await at();
        let mid = null, threw = 0;
        if (how === 'pour') {
          await pg.mouse.down();
          for (let i = 1; i <= 8; i++) { await pg.mouse.move(p.x + i * 9, p.y - i * 4); await pg.waitForTimeout(150); if (i === 5) mid = await at(); }
          await frames(pg, 2);
          await snap(pg, `miracle-${id}-pour`);
          await pg.mouse.up();
        } else {
          // a swing that is still going when the button is clicked
          for (let i = 1; i <= 8; i++) { await pg.mouse.move(p.x + i * 32, p.y - i * 12); await frames(pg, 1); }
          await pg.mouse.down();
          await pg.mouse.up();
          threw = await pg.evaluate(() => window.__hv.renderer.miracles.flying);
          // (until it has landed and done what it does)
          for (let i = 0; i < 90; i++) { await pg.waitForTimeout(100); mid = await at(); if (mid.strikes || await pg.evaluate(() => Object.keys(window.__struck).length) || mid.burnt !== was.burnt || mid.wet > was.wet || (id === 'verdant' && mid.trees > was.trees) || mid.fest > was.fest || mid.zones.length || mid.strikes) break; }
          await pg.waitForTimeout(250);
          await snap(pg, `miracle-${id}-throw`);
        }
        await pg.waitForTimeout(400);
        done[`${id}-${how}`] = { was, mid, now: await at(), struck: await pg.evaluate(() => window.__struck) };
        if (how === 'throw' && !threw) errors.push(`miracles: the swing did not throw ${id}`);
      }
    }
    const D = (id, how) => done[`${id}-${how}`], bad = (name) => errors.push(`miracles: ${name} did nothing it should: ${JSON.stringify(done[name])}`);
    if (!(D('water', 'pour').now.wet > 0 && D('water', 'pour').now.burnt < D('water', 'pour').was.burnt)) bad('water-pour');
    if (!(D('water', 'throw').struck.splash === 1)) bad('water-throw');
    if (!(D('fest', 'pour').now.fest > 0)) bad('fest-pour');
    if (!(D('fest', 'throw').now.fest > 0 && (D('fest', 'throw').mid.strikes || D('fest', 'throw').struck.firework))) bad('fest-throw');
    if (!(D('heal', 'pour').mid.pour === 'heal')) bad('heal-pour');
    if (!D('shield', 'pour').mid.zones.includes('dome')) bad('shield-pour');
    if (!(D('verdant', 'pour').now.burnt < D('verdant', 'pour').was.burnt)) bad('verdant-pour');
    if (!(D('verdant', 'throw').now.trees > D('verdant', 'throw').was.trees)) bad('verdant-throw');
    if (!D('fire', 'pour').mid.zones.length) bad('fire-pour');
    if (!(D('fire', 'throw').struck.blaze)) bad('fire-throw');
    if (!(D('bolt', 'pour').struck.bolt > 1)) bad('bolt-pour');
    if (!D('bolt', 'throw').struck.crackle) bad('bolt-throw');
    if (!D('heal', 'throw').struck.heal) bad('heal-throw');
    if (!D('shield', 'throw').struck.gust) bad('shield-throw');
    if (!(D('meteor', 'pour').mid.strikes || D('meteor', 'pour').now.burnt)) bad('meteor-pour');
    if (!(D('meteor', 'throw').mid.strikes || D('meteor', 'throw').now.burnt)) bad('meteor-throw');
    for (const [k, d] of Object.entries(done)) if (d.now.homes !== d.was.homes) errors.push(`miracles: ${k} on open ground cost a home`);
    console.log('miracles', Object.fromEntries(Object.entries(done).map(([k, d]) => [k, `${d.was.burnt}>${d.now.burnt} burnt, ${d.now.wet} wet, ${d.mid?.strikes ?? 0} coming, ${d.mid?.zones ?? ''} ${JSON.stringify(d.struck)}`])));
    const quest = await pg.evaluate(() => document.getElementById('qt').textContent);
    if (!quest) errors.push('quest panel is empty');

    // draw Water with G held, then pour a little: it is in the hand, it falls, and the hand is empty again
    await pg.evaluate(() => { const hv = window.__hv, S = hv.sim().S; hv.setTool('hand'); S.nature = S.tier = 0; S.wet = {}; S.rest = {}; });
    const Z = [[520, 300], [760, 345], [520, 410], [760, 470], [530, 530]];
    await pg.mouse.move(...Z[0]);
    await pg.keyboard.down('g');
    for (const p of Z.slice(1)) await pg.mouse.move(p[0], p[1], { steps: 8 });
    await pg.keyboard.up('g');
    const held = await pg.evaluate(() => window.__hv.tool());
    await frames(pg, 4);
    await pg.mouse.move(640, 400);
    // (a hand that has only just stopped still throws, so let it come to rest)
    await pg.waitForTimeout(200);
    await pg.mouse.down();
    await pg.mouse.up();
    await pg.waitForFunction(() => window.__hv.tool() === 'hand', null, { timeout: 8000 }).catch(() => {});
    const after = await pg.evaluate(() => ({ tool: window.__hv.tool(), wet: Object.keys(window.__hv.sim().S.wet).length, flying: window.__hv.renderer.miracles.flying?.length }));
    console.log('drew', held, after);
    if (held !== 'water') errors.push(`drawing a zigzag gave ${held}, not Water`);
    if (after.tool !== 'hand' || !after.wet) errors.push(`the drawn water did not pour: ${JSON.stringify(after)}`);
    await pg.close();
  },

  // ---------- prayer as a choice ----------
  // the banner calls people from their work to their knees, power gathers faster, night and a festival come first, and it is kept in the save
  // what comes up round the Hearth: a kind god's pool, a cruel god's glass
  hearth: async () => {
    const pg = await newPage('hearth');
    await open(pg, '&seed=42&nohelp&nopet&nosave');
    const ok = (what, good, r) => { if (!good) errors.push(`hearth: ${what}: ${JSON.stringify(r)}`); };
    /** Be this god, let the Hearth catch up at once or not, then look at the people and point at the fire. */
    const be = async (nature, atOnce) => {
      await pg.evaluate(([nature, atOnce]) => {
        const hv = window.__hv, S = hv.sim().S;
        S.nature = nature;
        if (atOnce) hv.renderer.buildings.of = null;
      }, [nature, atOnce]);
      await frames(pg, 6);
    };
    const look = async (nature) => {
      const at = await pg.evaluate((nature) => {
        const hv = window.__hv, S = hv.sim().S, r = hv.rig, h = S.structs.find((s) => s.k === 'hearth' && !s.tribe), x = h.x + 1, y = h.y + 1;
        let seen = 0;
        // a morning, a minute of it: where those with nothing to do sit down
        hv.setTime((Math.floor(S.t / 150) + 1.3) * 150);
        for (let i = 0; i < 60; i++) {
          S.nature = nature; S.food = 900; hv.ff(1);
          for (const v of S.vills) if (!v.tribe && v.spot && Math.hypot(v.spot[0] - x, v.spot[1] - y) < 4.5) seen++;
        }
        hv.timeOfDay(0.42);
        r.still(); r.fx = x; r.fz = y; r.zoom = 0.05; r.yaw = 0.5; r.apply();
        const V = r.camera.position.clone().set(x, hv.groundAt(x, y) - hv.bendDrop(x, y) + 0.5, y).project(r.camera);
        return { seen, x: ((V.x + 1) / 2) * innerWidth, y: ((1 - V.y) / 2) * innerHeight };
      }, nature);
      await pg.mouse.move(at.x - 30, at.y); await pg.mouse.move(at.x, at.y, { steps: 3 });
      await pg.waitForTimeout(400); await frames(pg, 6);
      return { ...at, ...(await pg.evaluate(() => ({ grown: window.__hv.grown(), tip: document.getElementById('tip').textContent, talk: document.querySelector('.cloth.show p')?.textContent ?? '' }))) };
    };
    await be(0, true);
    const plain = await look(0);
    ok('a plain Hearth for a god who is nobody yet', plain.grown === 0 && /Store/.test(plain.tip) && !/spring|teeth/.test(plain.tip), plain);
    await be(1, false);
    const soon = await pg.evaluate(() => window.__hv.grown());
    ok('it comes up slowly, never at once', soon > 0 && soon < 0.3, soon);
    await be(1, true);
    const kind = await look(1);
    ok('a pool for a kind god, and the Hearth says so', kind.grown === 1 && /no spring here/.test(kind.tip), kind);
    await snap(pg, 'hearth-kind');
    await be(-1, true);
    const cruel = await look(-1);
    ok('black glass for a cruel one', cruel.grown === -1 && /grew teeth/.test(cruel.tip), cruel);
    await snap(pg, 'hearth-cruel');
// (how much nearer to the water than to the glass is measured on hundreds of people in hearthside.test.ts: here there are too few to tell)
    ok('people come and sit by either', kind.seen > 20 && cruel.seen > 20, { kind: kind.seen, cruel: cruel.seen });
    console.log('hearth:', { soon: +soon.toFixed(2), plain: plain.nearest, kind: kind.nearest, cruel: cruel.nearest });
    await pg.close();
  },
  faces: async () => {
    const pg = await newPage('faces');
    await open(pg, '&seed=42&nohelp&nopet&nosave&q=high');
    const ok = (what, good, r) => { if (!good) errors.push(`faces: ${what}: ${JSON.stringify(r)}`); };
    await pg.evaluate(() => { const hv = window.__hv, S = hv.sim().S; for (let i = 0; i < 40; i++) { S.food = 900; S.wood = 300; hv.ff(10); } });
    /** A day of everybody feeling this about you, then the same street, and the pointer on the door of a home. */
    const live = async (bel, lean) => {
      const at = await pg.evaluate(([bel, lean]) => {
        const hv = window.__hv, S = hv.sim().S, r = hv.rig, ours = S.vills.filter((v) => !v.tribe);
        hv.setTime((Math.floor(S.t / 150) + 1.25) * 150);
        for (let i = 0; i < 150; i++) { for (const v of S.vills) if (!v.tribe) { v.bel = bel; v.lean = lean; } S.nature = 0; S.food = 900; S.fest = 0; hv.ff(1); }
        hv.timeOfDay(0.42);
        // (the door with the most grown people of no trade out of doors round it: a hat leaves no room for a crown)
        const near = (h) => S.vills.filter((v) => !v.tribe && !v.in && v.type !== 'worker' && Math.hypot(v.x - h.x - 0.5, v.y - h.y - 0.5) < 5).length;
        const h = S.homes.filter((h) => !h.tribe && S.vills.some((v) => v.home === h.id)).sort((a, b) => near(b) - near(a) || b.pop - a.pop)[0];
        hv.renderer.doves.fresh = true;
        r.still(); r.fx = h.x + 0.5; r.fz = h.y + 0.5; r.zoom = 0.08; r.yaw = 0.7; r.apply();
        const V = r.camera.position.clone().set(h.x + 0.5, hv.groundAt(h.x + 0.5, h.y + 0.5) - hv.bendDrop(h.x + 0.5, h.y + 0.5) + 0.35, h.y + 0.5).project(r.camera);
        return { people: ours.length, x: ((V.x + 1) / 2) * innerWidth, y: ((1 - V.y) / 2) * innerHeight };
      }, [bel, lean]);
      await pg.mouse.move(at.x - 30, at.y); await pg.mouse.move(at.x, at.y, { steps: 3 });
      await pg.waitForTimeout(400); await frames(pg, 8);
      return { ...at, ...(await pg.evaluate(() => {
        const R = window.__hv.renderer, S = window.__hv.sim().S, now = Math.max(...[...R.villagers.acts.values()].map((a) => a.seen)), acts = [...R.villagers.acts].filter(([id, a]) => a.seen === now && S.vills.some((v) => v.id === id && !v.tribe)); // (those on show this very frame)
        return { seen: acts.length, crowns: acts.filter(([, a]) => a.crown).length, posies: R.grass.posies.visible, beams: R.grace.motes.visible, birds: R.doves.mesh.visible ? (R.doves.u.uCrow.value ? 'crows' : 'doves') : 'none', tip: document.getElementById('tip').textContent };
      })) };
    };
    const doubt = await live(10, 0.05);
    ok('nobody is crowned, and nothing flowers, where they doubt', !doubt.crowns && !doubt.posies && !doubt.beams && doubt.birds === 'none' && /mend the roof themselves|open mind/.test(doubt.tip), doubt);
    const love = await live(96, 1);
    ok('crowns of flowers, flowers in the grass, sunbeams and doves where they love you', love.crowns > 0 && love.posies && love.beams && love.birds === 'doves' && /flowers grow in the thatch|saw your hand first|shutters open/.test(love.tip), love);
    await snap(pg, 'faces-love');
    const dread = await live(96, -1);
    ok('all of it gone again where they fear you, and crows come', !dread.crowns && !dread.posies && !dread.beams && dread.birds === 'crows' && /lamp low|cloud goes over|sleep lightly/.test(dread.tip), dread);
    await snap(pg, 'faces-dread');
    console.log('faces:', { crowns: love.crowns, of: love.seen });
    await pg.close();
  },
  prayer: async () => {
    const pg = await newPage('prayer');
    await open(pg, '&seed=42&nohelp&nopet&nosave');
    const ok = (what, good, r) => { if (!good) errors.push(`prayer: ${what}: ${JSON.stringify(r)}`); };
    let r = await pg.evaluate(() => {
      const hv = window.__hv, sim = hv.sim(), S = sim.S;
      hv.setTime(150 * 1.3);
      S.food = 900; S.wood = 300;
      for (let i = 0; i < 30; i++) { S.food = 900; S.wood = 300; hv.ff(10); }
      hv.setTime((Math.floor(S.t / 150) + 1.32) * 150);
      S.faith = 0;
      hv.ff(2);
      return { people: S.popNow, praying: S.praying, foot: !!hv.renderer.banner.foot };
    });
    ok('a banner stands by the Hearth, and nobody is called yet', r.foot && r.people > 12, r);
    const look = () => pg.evaluate(() => {
      const { S } = window.__hv.sim(), R = window.__hv.renderer, w = (id) => parseFloat(document.getElementById(id).style.width) || 0;
      return { called: S.vills.filter((v) => v.vigil).length, kneeling: S.vills.filter((v) => v.vigil && v.st === 'pray').length, workers: S.vills.filter((v) => v.vigil && v.st === 'work').length, grown: S.vills.filter((v) => !v.tribe && S.t - v.born > 240 && v.role !== 'priest' && !v.baby && !v.end && !(v.grief > 0)).length, faith: S.faith, y: R.banner.y, fill: w('hfb'), soon: w('hfs'), toast: document.getElementById('toast').textContent };
    });
    const before = await look();
    await pg.evaluate(() => { const hv = window.__hv, r = hv.rig, f = hv.renderer.banner.foot; r.still(); r.fx = f.x + 1; r.fz = f.z + 1; r.zoom = 0.08; r.yaw = 0.7; r.apply(); hv.sim().callToPrayer(2); });
    await frames(pg, 4);
    await pg.evaluate(() => window.__hv.ff(22));
    await frames(pg, 40);
    r = await look();
    // (half of those who can: how many that is varies a little from run to run, as mothers with babies, priests and mourners stay)
    ok('people come and kneel', r.called >= Math.max(2, r.grown * 0.35) && r.kneeling >= Math.min(3, r.called) && !r.workers, r);
    ok('power gathers, and the bar shows what is coming', r.faith > before.faith + 5 && r.soon > r.fill, { before, r });
    ok('the cloth climbs the pole', r.y > before.y + 0.5, { before: before.y, now: r.y });
    ok('it is said', /banner is up/i.test(r.toast), r.toast);
    await snap(pg, 'prayer-called');
    r = await pg.evaluate(() => {
      const hv = window.__hv, S = hv.sim().S, n = () => S.vills.filter((v) => v.vigil).length, day = Math.floor(S.t / 150), out = {};
      S.fest = 20; hv.ff(2); out.festival = n();
      S.fest = 0; hv.setTime((day + 0.93) * 150); hv.ff(3); out.night = n();
      hv.setTime((day + 1.35) * 150); hv.ff(20); out.morning = n();
      hv.sim().callToPrayer(0); hv.ff(4); out.down = n();
      return out;
    });
    ok('a festival and the night come first, they come back in the morning, and go home when it is let down', !r.festival && !r.night && r.morning > 2 && !r.down, r);
    await pg.close();
  },

  // ---------- gathering an armful ----------
  // hunger and harvest: Water on green shoots, a sheaf taken by hand, farmers bringing it in, and empty baskets
  food: async () => {
    const pg = await newPage('food');
    await open(pg, '&seed=42&nohelp&sandbox&nopet&nosave');
    const ok = (what, good, r) => { if (!good) errors.push(`food: ${what}: ${JSON.stringify(r)}`); };
    const farm = await pg.evaluate(() => {
      const hv = window.__hv, sim = hv.sim(), S = sim.S, [sx, sy] = S.start;
      hv.setTime(150 * 0.3);
      out: for (let r = 7; r < 16; r++) for (let a = 0; a < 16; a++) if (sim.build('farm', sx + Math.round(Math.cos(a * 0.3927) * r), sy + Math.round(Math.sin(a * 0.3927) * r))) break out;
      const f = S.structs.find((s) => s.k === 'farm' && s.tribe === 0);
      if (!f) return null;
      f.got = 99; f.prog = 0.999;
      for (let i = 0; i < 60 && f.prog < 1; i++) hv.ff(1);
      for (const t of sim.crops) S.grown[t] = 0.12;
      const r = hv.rig; r.still(); r.fx = f.x + 1; r.fz = f.y + 1; r.zoom = 0.1; r.yaw = 0.7; r.apply();
      return [f.x, f.y, sim.crops.size];
    });
    if (!farm) return void errors.push('food: nowhere for a farm');
    const px = (x, z, up = 0) => pg.evaluate(([x, z, up]) => {
      const hv = window.__hv, r = hv.rig, V = r.camera.position.clone(), N = hv.N, near = (a, f) => f + ((((a - f + N / 2) % N) + N) % N) - N / 2, X = near(x, r.fx), Z = near(z, r.fz);
      V.set(X, hv.groundAt(x, z) + up - hv.bendDrop(X, Z), Z).project(r.camera);
      return [((V.x + 1) / 2) * innerWidth, ((1 - V.y) / 2) * innerHeight];
    }, [x, z, up]);
    const field = () => pg.evaluate(() => { const { S, crops } = window.__hv.sim(), g = [...crops].map((t) => S.grown[t]); return { tiles: g.length, ripe: g.filter((u) => u >= 1).length, food: Math.round(S.food), held: S.held?.t ?? S.held?.k ?? null }; });
    // Water, poured on one corner of green shoots, makes that corner shoot up and leaves the rest
    const corner = [farm[0] + 2.5, farm[1] + 2.5];
    await pg.keyboard.press('4');
    await pg.mouse.move(...(await px(...corner)));
    await frames(pg, 6);
    await pg.mouse.down();
    await pg.waitForFunction(() => { const { S, crops } = window.__hv.sim(); return [...crops].some((t) => S.grown[t] >= 1); }, null, { timeout: 15000 }).catch(() => {});
    await pg.mouse.up();
    let r = await field();
    ok('Water makes green shoots stand ripe', r.ripe > 0 && r.tiles === farm[2], r);
    await pg.evaluate(() => window.__hv.ff(4));
    await snap(pg, 'food-water');
    // a click takes a sheaf of it
    await pg.keyboard.press('Escape');
    await pg.keyboard.press('1');
    const at = await pg.evaluate(() => { const { S, crops } = window.__hv.sim(), N = window.__hv.N, t = [...crops].find((t) => S.grown[t] >= 1); return t === undefined ? null : [t % N + 0.5, Math.floor(t / N) + 0.5]; });
    if (at) {
      await pg.mouse.move(...(await px(...at, 0.15)));
      await frames(pg, 6);
      await pg.mouse.down();
      await frames(pg, 1);
      await pg.mouse.up();
      await frames(pg, 3);
      ok('a click takes a sheaf', !!(await pg.evaluate(() => window.__hv.sim().S.held)), await field());
      await pg.keyboard.press('Escape');
      await frames(pg, 6);
    }
    // farmers cut what is ripe, a tile at a time, and carry it to the store
    r = await pg.evaluate(() => {
      const hv = window.__hv, sim = hv.sim(), S = sim.S, f = S.structs.find((s) => s.k === 'farm' && s.tribe === 0);
      for (const v of S.vills.filter((v) => v.tribe === 0).slice(0, 3)) { sim.grab(v.id); sim.drop(f.x + 1, f.y + 2.2); }
      for (const t of sim.crops) S.grown[t] = 1;
      S.food = 0;
      let sheaves = 0, most = 0, cut = 0;
      for (let i = 0; i < 70; i++) { hv.ff(1); sheaves = Math.max(sheaves, ...S.vills.map((v) => v.sheaf ?? 0)); most = Math.max(most, S.food); cut = Math.max(cut, [...sim.crops].filter((t) => S.grown[t] < 0.9).length); }
      return { sheaves, most: Math.round(most), cut };
    });
    ok('farmers cut the field and carry it in', r.sheaves > 1 && r.sheaves <= 4 && r.most >= 12 && r.cut >= 6, r);
    // with nothing in the store they come out with empty baskets, and put them away when there is food again
    r = await pg.evaluate(() => {
      const hv = window.__hv, S = hv.sim().S, out = {}, beg = () => S.vills.filter((v) => v.tribe === 0 && v.st === 'beg').length;
      hv.setTime((Math.floor(S.t / 150) + 1.3) * 150);
      for (const [k, food, s] of [['bare', 0, 50], ['full', 400, 40]]) { let n = 0; for (let i = 0; i < s; i++) { S.food = food; hv.ff(1); n = Math.max(n, beg()); } out[k] = k === 'bare' ? n : beg(); }
      S.food = 0; for (let i = 0; i < 45; i++) { S.food = 0; hv.ff(1); }
      const f = hv.stores().find((o) => o.k === 'food'), c = hv.rig;
      c.still(); c.fx = f.x; c.fz = f.y; c.zoom = 0.03; c.apply();
      return { ...out, ours: S.vills.filter((v) => v.tribe === 0).length };
    });
    ok('the hungry hold out empty baskets, and stop when they are fed', r.bare >= 2 && r.full === 0, r);
    await frames(pg, 4);
    await snap(pg, 'food-hungry');
    await pg.close();
  },
  gather: async () => {
    const pg = await newPage('gather');
    await open(pg, '&seed=42&nohelp&nopet&nosave&sandbox');
    await pg.waitForFunction(() => window.__hv.physicsReady(), null, { timeout: 30000 });
    // look at the thickest wood near home, with a god of some power
    const at = await pg.evaluate(() => {
      const hv = window.__hv, S = hv.sim().S, N = hv.N, has = (x, y) => S.tree[((y + N) % N) * N + ((x + N) % N)] > 0;
      Object.defineProperty(S, 'belief', { get: () => 160, set() {}, configurable: true, enumerable: true });
      let best = [0, 0], bs = -1;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const d = Math.hypot(x - S.start[0], y - S.start[1]);
        if (d > 30 || !has(x, y)) continue;
        // (inland and away from buildings: a tree that falls in the sea or on a building becomes wood)
        let dry = true;
        for (let j = -6; j <= 6 && dry; j++) for (let i = -6; i <= 6 && dry; i++) dry = hv.groundAt(((x + i + N) % N) + 0.5, ((y + j + N) % N) + 0.5) > 0.4;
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
    // (where every tree comes down, and what became of it: a count alone can't say why one is missing)
    await pg.evaluate(() => {
      const sim = window.__hv.sim(), was = sim.landed.bind(sim), S = sim.S, count = () => S.tree.reduce((a, t) => a + (t > 0), 0);
      window.__came = [];
      sim.landed = (o, x, y, thrown, ...r) => { const n = count(), w = S.wood; was(o, x, y, thrown, ...r); if (o.k === 'tree') window.__came.push({ x: +x.toFixed(1), y: +y.toFixed(1), thrown, stands: count() > n, wood: +(S.wood - w).toFixed(1), h: +window.__hv.groundAt(x, y).toFixed(1) }); };
    });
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
    // over open ground (on another tree, it would join the rest) a quick move, then holding still, pours some out; letting go keeps what's left
    const open_ = await pg.evaluate(() => {
      const hv = window.__hv, S = hv.sim().S, r = hv.rig, N = window.__hv.N, near = (a, f) => f + ((((a - f + N / 2) % N) + N) % N) - N / 2, trees = [];
      S.tree.forEach((k, i) => {
        if (!k) return;
        const L = hv.renderer.treeOn(i % N, (i / N) | 0), X = near(L.px, r.fx), Z = near(L.pz, r.fz);
        for (const up of [0, 0.3, 0.6, 0.9]) { const V = r.camera.position.clone().set(X, L.y + L.tall * up - hv.bendDrop(X, Z), Z).project(r.camera); if (V.z < 1) trees.push([((V.x + 1) / 2) * innerWidth, ((1 - V.y) / 2) * innerHeight]); }
      });
      let best = null, bs = -1;
      for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) {
        const X = r.fx + i, Z = r.fz + j, V = r.camera.position.clone().set(X, hv.groundAt(X, Z) - hv.bendDrop(X, Z), Z).project(r.camera);
            const x = ((V.x + 1) / 2) * innerWidth, y = ((1 - V.y) / 2) * innerHeight;
        const d = Math.min(...trees.map((t) => Math.hypot(t[0] - x, t[1] - y)));
        if (x > 300 && x < 1000 && y > 90 && y < 600 && d > bs) { bs = d; best = [x, y]; }
      }
      return best;
    });
    await pg.mouse.move(open_[0] - 50, open_[1], { steps: 4 });
    await pg.waitForTimeout(150);
    await pg.mouse.move(open_[0] - 40, open_[1]);
    await pg.waitForTimeout(150);
    await pg.mouse.down();
    await pg.mouse.move(...open_);
    await pg.waitForFunction((n) => 1 + (window.__hv.sim().S.held?.more?.length ?? -1) < n, held.n, { timeout: 15000, polling: 16 }).catch(() => errors.push('gather: holding still poured nothing'));
    const pouring = await load();
    await pg.mouse.up();
    await frames(pg, 3);
    const kept = await load();
    console.log('poured', held.n, 'down to', pouring.n, 'and kept', kept.n);
    if (pouring.n > 2 && !kept.n) errors.push(`gather: letting go after pouring dropped all ${pouring.n} left`);
    // one click on open ground puts them all down, and they grow again where they land 
    await pg.mouse.move(...open_, { steps: 6 });
    await pg.waitForTimeout(400);
    await frames(pg, 6);
    await pg.mouse.down();
    await pg.mouse.up();
    const down = await load();
    if (down.n) errors.push(`gather: a click left ${down.n} in the hand`);
    await pg.waitForFunction(() => window.__hv.sim().S.flying.length === 0, null, { timeout: 40000 }).catch(() => errors.push('gather: the trees never landed'));
    const after = await load();
    console.log('gathered', held.n, 'trees; standing before / while held / after:', before.trees, held.trees, after.trees);
    // (one that comes down in the sea, or where there is no room, is wood for the store: all the others must stand)
    const came = await pg.evaluate(() => window.__came), sunk = came.filter((c) => !c.stands && c.wood > 0).length;
    if (came.length < held.n) errors.push(`gather: ${held.n} trees were in the hand and ${came.length} came down`);
    if (came.some((c) => !c.stands && !c.wood)) errors.push(`gather: trees were lost: ${JSON.stringify(came.filter((c) => !c.stands && !c.wood))}`);
    if (after.trees < before.trees - 3 - sunk) errors.push(`gather: ${before.trees - after.trees} trees are gone, and only ${sunk} of them became wood`);
    if (sunk) console.log(sunk, 'became wood:', JSON.stringify(came.filter((c) => !c.stands)));
    // aimed with the hand you see: the fingertips are on the pointer, the tree under it lights up and comes away, and more clicks bring more
    for (const zoom of [0.1, 0.45]) {
      await pg.evaluate((zoom) => { const hv = window.__hv, r = hv.rig; hv.sim().S.held = null; r.still(); r.zoom = zoom; r.apply(); }, zoom);
      await pg.mouse.move(60, 400);
      await frames(pg, 8);
      let want = 0;
      for (let i = 0; i < 3; i++) {
        const t = await pg.evaluate(() => {
          const hv = window.__hv, S = hv.sim().S, r = hv.rig, N = window.__hv.N, near = (a, f) => f + ((((a - f + N / 2) % N) + N) % N) - N / 2;
          let best = null, bd = 1e9;
          S.tree.forEach((k, i) => {
            if (!k) return;
            const L = hv.renderer.treeOn(i % N, (i / N) | 0), X = near(L.px, r.fx), Z = near(L.pz, r.fz), V = r.camera.position.clone();
            // (one nearer than what you're looking at thins out of the way, and can't be picked)
            if (Math.hypot(X - V.x, L.y - hv.bendDrop(X, Z) - V.y, Z - V.z) < r.dist * 0.85) return;
            V.set(X, L.y + L.tall * [0.75, 0.8, 0.15][L.k] - hv.bendDrop(X, Z), Z).project(r.camera);
            const x = ((V.x + 1) / 2) * innerWidth, y = ((1 - V.y) / 2) * innerHeight, d = Math.hypot(x - innerWidth / 2, y - innerHeight * 0.45);
            if (Math.hypot(X - r.fx, Z - r.fz) < 9 && x > 300 && x < 1000 && y > 90 && y < 600 && d < bd) { bd = d; best = { x, y }; }
          });
          return best;
        });
        await pg.mouse.move(t.x, t.y);
        await frames(pg, 24);
        const off = await pg.evaluate(({ x, y }) => {
          const hv = window.__hv, h = hv.renderer.hand, c = hv.rig.camera, V = c.position.clone(), W = V.clone();
          h.tip(0, V); h.tip(4, W); V.add(W).multiplyScalar(0.5);
          V.y -= hv.bendDrop(V.x, V.z);
          V.project(c);
          return Math.hypot(((V.x + 1) / 2) * innerWidth - x, ((1 - V.y) / 2) * innerHeight - y);
        }, t);
        if (i === 0 && off > 32) errors.push(`gather: at zoom ${zoom} finger and thumb are ${off.toFixed(0)} px from the pointer`);
        if (i < 2) await snap(pg, `aim-${zoom}-${i}`);
        await pg.mouse.down();
        await pg.mouse.up();
        await frames(pg, 6);
        const h = await load();
        if (h.k !== 'tree' || h.n < ++want) errors.push(`gather: at zoom ${zoom}, click ${i + 1} on a tree left ${JSON.stringify(h)} in the hand`);
      }
    }
    await pg.close();
  },

  // ---------- every mouse button on everything ----------
  buttons: async () => {
    const pg = await newPage('buttons');
    await open(pg, '&seed=42&nohelp&nopet&nosave&sandbox');
    await pg.waitForFunction(() => window.__hv.physicsReady(), null, { timeout: 30000 });
    // a stage on open ground: a tree, a rock and one villager, each with room round it; then a farm in summer and a creature
    const at = await pg.evaluate(() => {
      const hv = window.__hv, sim = hv.sim(), S = sim.S, N = hv.N, w = (v) => ((v % N) + N) % N, k = (x, y) => w(y) * N + w(x);
      hv.ff(2);
      hv.setTime(150 * 3.45);
      Object.defineProperty(S, 'belief', { get: () => 160, set() {}, configurable: true, enumerable: true });
      S.food = S.wood = 300;
      let best = null, bs = -1e9;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const d = Math.hypot(x - S.start[0], y - S.start[1]);
        if (d < 9 || d > 26) continue;
        let n = -d * 0.4;
        for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) if (S.h[k(x + i, y + j)] === S.h[k(x, y)] && S.h[k(x, y)] > 0) n++;
        if (n > bs) { bs = n; best = [x, y]; }
      }
      const [x, y] = best;
      for (let j = -6; j <= 6; j++) for (let i = -6; i <= 6; i++) S.tree[k(x + i, y + j)] = S.rock[k(x + i, y + j)] = 0;
      hv.renderer.onEvent({ k: 'flora', tiles: [] });
      let farm = null;
      for (let r = 4; r < 20 && !farm; r++) for (let a = 0; a < 24 && !farm; a++) {
        const fx = Math.round(S.start[0] + Math.cos(a / 24 * 6.283) * r), fy = Math.round(S.start[1] + Math.sin(a / 24 * 6.283) * r);
        if (Math.hypot(fx - x, fy - y) > 8 && sim.build('farm', fx, fy)) farm = S.structs[S.structs.length - 1];
      }
      if (farm) farm.prog = 1;
      hv.ff(3);
      const H = S.structs.find((s) => s.k === 'hearth' && !s.tribe), home = S.homes.find((h) => !h.tribe);
      if (S.rival) S.rival.elder = 1e9; // (their elder smooths their own land now and then; here only the hand could)
      window.__was = S.h.slice();
      return { x, y, hearth: [H.x + (H.sz ?? 1) / 2, H.y + (H.sz ?? 1) / 2], home: home && [home.x + 0.5, home.y + 0.5], farm: farm && [farm.x, farm.y] };
    });
    if (!at.home || !at.farm) errors.push(`buttons: no home or farm to try (${JSON.stringify(at)})`);
    const seen = [];
    /** Set the stage again: hand empty, camera at a place, one villager, one tree and one rock standing. */
    const stage = async (fx, fz, zoom = 0.14) => {
      await pg.keyboard.up('Shift');
      // (whatever the last try threw must be down first, or it lands on the stage later, just where the next one clicks)
      await pg.waitForFunction(() => !window.__hv.sim().S.flying.length, null, { timeout: 15000 });
      await pg.evaluate(([fx, fz, zoom, x, y]) => {
        const hv = window.__hv, S = hv.sim().S, N = hv.N, k = (a, b) => ((b + N) % N) * N + ((a + N) % N);
        hv.setTool('hand');
        S.held = null;
        S.wet = {}; S.rest = {}; S.zones.length = S.strikes.length = 0;
        for (let j = -6; j <= 6; j++) for (let i = -6; i <= 6; i++) S.tree[k(x + i, y + j)] = S.rock[k(x + i, y + j)] = 0;
        for (const [i, j] of [[-2, 0], [-2, 1], [-3, 0], [-3, 1], [-3, -1]]) S.tree[k(x + i, y + j)] = 1;
        for (const [i, j] of [[3, 0], [3, 1], [4, 0], [4, 1]]) S.rock[k(x + i, y + j)] = 1;
        hv.renderer.onEvent({ k: 'flora', tiles: [] });
        S.vills = S.vills.filter((v) => v.id < 7000);
        for (const v of S.vills) if (Math.hypot(v.x - x, v.y - y) < 8) Object.assign(v, { x: S.start[0] + 0.5, y: S.start[1] - 2, px: S.start[0] + 0.5, py: S.start[1] - 2 });
        const vx = x + 0.5, vy = y + 0.5;
        S.vills.push({ ...S.vills.find((v) => !v.tribe), id: 7000, name: 'Test', mate: null, ma: null, pa: null, home: null, job: null, type: 'settler', role: 'settler', in: false, x: vx, y: vy, px: vx, py: vy, tx: vx, ty: vy, think: 999, call: null, herd: null });
        const r = hv.rig;
        r.still(); r.fx = fx; r.fz = fz; r.zoom = zoom; r.yaw = 0.7; r.tilt = 0; r.apply();
      }, [fx, fz, zoom, at.x, at.y]);
      await pg.mouse.move(60, 400);
      await frames(pg, 4);
    };
    const px = (x, z, up = 0) => pg.evaluate(([x, z, up]) => {
      const hv = window.__hv, r = hv.rig, V = r.camera.position.clone(), N = hv.N, near = (a, f) => f + ((((a - f + N / 2) % N) + N) % N) - N / 2;
      const X = near(x, r.fx), Z = near(z, r.fz);
      V.set(X, hv.groundAt(x, z) + up - hv.bendDrop(X, Z), Z).project(r.camera);
      return { x: ((V.x + 1) / 2) * innerWidth, y: ((1 - V.y) / 2) * innerHeight };
    }, [x, z, up]);
    const look = () => pg.evaluate(() => {
      const hv = window.__hv, S = hv.sim().S, h = S.held, r = hv.rig;
      let dug = 0;
      for (let i = 0; i < S.h.length; i++) if (S.h[i] !== window.__was[i]) dug++;
      return { held: h?.k ?? null, n: h ? ('n' in h ? h.n : 1 + (h.more?.length ?? 0)) : 0, flying: S.flying.length, tool: hv.tool(), fx: r.fx, fz: r.fz, yaw: r.yaw, tilt: r.tilt, zoom: r.zoom,
        dug, homes: S.homes.length, structs: S.structs.length, wet: Object.keys(S.wet).length, thrown: hv.lastThrow()?.thrown ?? null, called: S.vills.filter((v) => v.call).length, pose: hv.renderer.hand.asked };
    });
    const ok = (name, good, got) => { seen.push(name); if (!good) errors.push(`buttons: ${name}: ${JSON.stringify(got)}`); };
    const N = await pg.evaluate(() => window.__hv.N), apart = (dx, dz) => Math.hypot(dx - N * Math.round(dx / N), dz - N * Math.round(dz / N)); // round the planet
    const G = [at.x + 0.5, at.y + 0.5];
    const SPOTS = { ground: [at.x + 0.5, at.y + 3.5, 0], villager: [at.x + 0.5, at.y + 0.5, 0.25], tree: [at.x - 1.5, at.y + 0.5, 0.5], rock: [at.x + 3.5, at.y + 0.5, 0.1] };
    SPOTS.back = [at.x - 1, at.y - 3, 0];
    const aim = async (s) => { const p = await px(...s); await pg.mouse.move(p.x - 6, p.y); await pg.mouse.move(p.x, p.y); await frames(pg, 3); return p; };
    const click = (button = 'left') => pg.mouse.down({ button }).then(() => pg.mouse.up({ button }));

    // right button: moves the land wherever it is pressed, and a click changes nothing at all
    for (const [name, s] of Object.entries(SPOTS).slice(0, 4)) {
      await stage(...G);
      const p = await aim(s), a = await look();
      await click('right');
      await frames(pg, 2);
      const b = await look();
      ok(`right click on ${name}`, b.held === null && b.dug === 0 && apart(b.fx - a.fx, b.fz - a.fz) < 0.01, b);
      await pg.waitForTimeout(450);
      await pg.mouse.down({ button: 'right' });
      await pg.waitForTimeout(500);
      await pg.mouse.move(p.x + 120, p.y + 40, { steps: 6 });
      await pg.mouse.up({ button: 'right' });
      const c = await look();
      ok(`right hold and drag on ${name}`, c.held === null && c.dug === 0 && apart(c.fx - a.fx, c.fz - a.fz) > 0.4 && Math.abs(c.yaw - a.yaw) < 1e-6, c);
      // middle button: turns, and never moves off
      await stage(...G);
      const m = await aim(s), d = await look();
      await pg.mouse.down({ button: 'middle' });
      await pg.mouse.move(m.x + 120, m.y + 30, { steps: 6 });
      await pg.mouse.up({ button: 'middle' });
      const e = await look();
      ok(`middle drag on ${name}`, Math.abs(e.yaw - d.yaw) > 0.3 && apart(e.fx - d.fx, e.fz - d.fz) < 0.01 && e.held === null && e.tool === 'hand', e);
    }
    // right, twice: fly there
    await stage(...G, 0.35);
    await aim([at.x + 5, at.y + 5, 0]);
    const z0 = await look();
    await click('right');
    await click('right');
    await pg.waitForTimeout(1500);
    const z1 = await look();
    ok('double right click flies there', z1.zoom < z0.zoom - 0.05 && apart(z1.fx - at.x - 5, z1.fz - at.y - 5) < 1.5, z1);

    // left on a villager: click keeps them, click puts them down; press and pull carries; a flick throws
    await stage(...G);
    await aim(SPOTS.villager);
    await click();
    await frames(pg, 6);
    let r = await look();
    ok('left click picks a villager up and keeps them', r.held === 'v' && r.n === 1, r);
    await aim(SPOTS.ground);
    r = await look();
    ok('a kept villager follows the hand', r.held === 'v', r);
    { // the land still moves and turns with somebody in the hand
      const a = await look();
      await pg.mouse.down({ button: 'right' });
      await pg.mouse.move(700, 420, { steps: 5 });
      await pg.mouse.up({ button: 'right' });
      await pg.mouse.down({ button: 'middle' });
      await pg.mouse.move(760, 420, { steps: 5 });
      await pg.mouse.up({ button: 'middle' });
      const b = await look();
      ok('right and middle with a villager in the hand', b.held === 'v' && Math.abs(b.yaw - a.yaw) > 0.1 && apart(b.fx - a.fx, b.fz - a.fz) > 0.05, b);
    }
    await pg.waitForTimeout(250);
    await frames(pg, 6);
    await click();
    r = await look();
    ok('left click puts them down', r.held === null && r.thrown === false, r);
    await stage(...G);
    let p = await aim(SPOTS.villager);
    await pg.mouse.down();
    for (let i = 1; i <= 8; i++) { await pg.mouse.move(p.x + i * 14, p.y); await frames(pg, 1); }
    await pg.waitForTimeout(250);
    await frames(pg, 6);
    r = await look();
    ok('left press and pull carries one villager', r.held === 'v' && r.n === 1, r);
    await pg.mouse.up();
    r = await look();
    ok('letting go puts them down', r.held === null && r.thrown === false, r);
    await stage(...G);
    p = await aim(SPOTS.villager);
    await pg.mouse.down();
    for (let i = 1; i <= 12; i++) { await pg.mouse.move(p.x - i * 34, p.y - i * 6); await frames(pg, 1); }
    await pg.mouse.up();
    r = await look();
    ok('letting go in a swing throws', r.held === null && r.thrown === true, r);
    for (const key of ['Escape', 'Backspace']) {
      await stage(...G);
      await aim(SPOTS.villager);
      await click();
      await frames(pg, 4);
      await pg.keyboard.press(key);
      r = await look();
      ok(`${key} puts them down`, r.held === null && r.tool === 'hand', r);
    }

    // left on trees and rocks: a click takes one, a hold gathers, a click puts them down
    for (const k of ['tree', 'rock']) {
      await stage(...G);
      await aim(SPOTS[k]);
      await click();
      await frames(pg, 3);
      r = await look();
      ok(`left click takes one ${k}`, r.held === k && r.n === 1, r);
      await aim(SPOTS.ground);
      await pg.waitForTimeout(200);
      await click();
      r = await look();
      ok(`left click puts the ${k} down`, r.held === null, r);
      await stage(...G);
      p = await aim(SPOTS[k]);
      await pg.mouse.down();
      await pg.waitForFunction(() => (window.__hv.sim().S.held?.more?.length ?? 0) >= 2, null, { timeout: 8000 }).catch(() => {});
      // the right button, pressed while the left one still holds, changes nothing
      await pg.mouse.down({ button: 'right' });
      await pg.mouse.up({ button: 'right' });
      await pg.mouse.up();
      r = await look();
      ok(`left hold gathers ${k}s`, r.held === k && r.n >= 3, r);
      // shaking the hand empties it
      for (let i = 0; i < 10; i++) await pg.mouse.move(p.x + (i % 2 ? -70 : 70), p.y);
      await frames(pg, 3);
      r = await look();
      ok(`shaking the hand puts the ${k}s down`, r.held === null, r);
    }

    // wheat and the stores
    if (at.farm) {
      await stage(at.farm[0] + 1, at.farm[1] + 1);
      const crop = await pg.evaluate(([x, y]) => { const N = window.__hv.N, S = window.__hv.sim(); for (let j = -2; j < 4; j++) for (let i = -2; i < 4; i++) { const k = ((y + j + N) % N) * N + ((x + i + N) % N); if (S.crops?.has?.(k)) { S.S.grown[k] = 1; return [x + i + 0.5, y + j + 0.5]; } } return null; }, at.farm);
      if (!crop) errors.push('buttons: no wheat round the farm');
      else {
        await aim([...crop, 0.15]);
        await click();
        await frames(pg, 3);
        r = await look();
        ok('left click takes a sheaf', r.held === 'grain' || r.held === 'food', r);
      }
    }
    await stage(...at.hearth);
    const store = await pg.evaluate(() => window.__hv.stores());
    ok('the stores have piles', !!store, store);

    // left on open ground: the hand goes down on the land, and neither the camera nor the land moves
    await stage(...G);
    p = await aim(SPOTS.ground);
    let a = await look();
    await pg.mouse.down();
    await pg.mouse.move(p.x + 90, p.y + 10, { steps: 6 });
    await frames(pg, 4);
    r = await look();
    ok('left drag on open ground lays the hand down', r.pose === 'lay' && r.held === null && r.dug === 0 && apart(r.fx - a.fx, r.fz - a.fz) < 0.01, r);
    await pg.mouse.up();
    // on a home and on the Hearth: a knock
    for (const [name, s] of [['home', at.home], ['hearth', at.hearth]]) {
      if (!s) continue;
      await stage(...s);
      // (somebody has to be in to come to the door, and its own people may have moved out by now)
      if (name === 'home') await pg.evaluate(([x, y]) => { const S = window.__hv.sim().S, h = S.homes.find((b) => b.x === x - 0.5 && b.y === y - 0.5); for (const v of S.vills) if (v.home === h.id) { v.in = true; v.spot = v.goal = null; v.think = 999; } S.vills.push({ ...S.vills.find((v) => !v.tribe), id: 7001, name: 'Homely', mate: null, ma: null, pa: null, born: S.t - 400, end: 0, home: h.id, job: null, type: 'resident', role: 'settler', in: true, spot: null, goal: null, call: null, herd: null, think: 999 }); }, s);
      await aim([...s, 0.25]);
      await click();
      const did = await pg.waitForFunction(() => window.__hv.sim().S.vills.some((v) => v.call), null, { timeout: 15000, polling: 50 }).then(() => true, () => false);
      ok(`left click on the ${name} knocks`, did, await look());
    }

    // near enough is good enough: a click well beside a thing still takes it, and one further off is a click on the ground
    for (const [name, k] of [['tree', 't'], ['rock', 'r'], ['villager', 'v']]) for (const [far, takes] of [[1, true], [3.2, false]]) {
      await stage(...G, 0.3);
      await pg.evaluate(([x, y, k]) => { // one of its kind, and nothing else about
        const hv = window.__hv, S = hv.sim().S, N = window.__hv.N, at = (a, b) => ((b + N) % N) * N + ((a + N) % N);
        for (let j = -6; j <= 6; j++) for (let i = -6; i <= 6; i++) S.tree[at(x + i, y + j)] = S.rock[at(x + i, y + j)] = 0;
        if (k !== 'v') S.vills = S.vills.filter((v) => v.id < 7000), (k === 't' ? S.tree : S.rock)[at(x, y)] = 1;
        hv.renderer.onEvent({ k: 'flora', tiles: [] });
      }, [at.x, at.y, k]);
      await frames(pg, 3);
      const p = await px(...G, name === 'tree' ? 0.4 : 0.1);
      await pg.mouse.move(p.x - 30 * far, p.y);
      await frames(pg, 3);
      await click();
      await frames(pg, 2);
      const b = await look();
      ok(`left click ${30 * far} px beside a ${name}`, takes ? b.held === { t: 'tree', r: 'rock', v: 'v' }[k] : b.held === null, b);
    }

    // the creature: stroked by rubbing, slapped by a hard swipe, never picked up; the right button leaves it alone
    await stage(...G);
    await pg.evaluate(([x, y]) => { const hv = window.__hv, sim = hv.sim(); sim.choosePet('monkey', 'Pip', x + 0.5, y + 2.5); const P = sim.S.pet; P.mode = 'stay'; P.post = [P.x, P.y]; }, [at.x, at.y]);
    const calm = () => pg.evaluate(() => { const S = window.__hv.sim().S, P = S.pet; P.need = { food: 100, energy: 100, fun: 100 }; P.act = { id: 'wander', ph: 'do', tx: P.x, ty: P.y, t: 999, go: 0, tile: [P.x | 0, P.y | 0] }; P.last = { id: 'dance', t: S.t }; return { love: P.love, strokes: S.stat.strokes }; });
    const pet = async () => { const c = await pg.evaluate(() => { const c = window.__hv.renderer.pet.centre, r = window.__hv.rig, p = r.camera.position.clone().copy(c).project(r.camera); return { x: ((p.x + 1) / 2) * innerWidth, y: ((1 - p.y) / 2) * innerHeight }; }); await pg.mouse.move(c.x - 4, c.y); await pg.mouse.move(c.x, c.y); await frames(pg, 3); return c; };
    await calm();
    await frames(pg, 6);
    let l0 = await calm(), c = await pet();
    await click('right');
    await frames(pg, 2);
    let l1 = await calm();
    ok('right click leaves the creature alone', l1.love >= l0.love - 0.5 && l1.strokes === l0.strokes, [l0, l1]);
    await pg.mouse.down();
    for (let i = 0; i < 10; i++) { await pg.mouse.move(c.x + (i % 2 ? 12 : -12), c.y, { steps: 2 }); await pg.waitForTimeout(40); }
    await pg.mouse.up();
    await frames(pg, 2);
    l1 = await calm();
    ok('rubbing the creature strokes it', l1.strokes === l0.strokes + 1 && l1.love > l0.love, [l0, l1]);
    l0 = l1;
    await pet();
    await pg.mouse.down();
    for (let i = 1; i <= 4; i++) await pg.mouse.move(c.x + i * 110, c.y);
    await pg.mouse.up();
    await frames(pg, 2);
    l1 = await calm();
    ok('a hard swipe slaps it', l1.love < l0.love && l1.strokes === l0.strokes, [l0, l1]);

    // the other tools: left does the tool's work, right and middle still move and turn, and nothing digs
    const tools = await pg.evaluate(() => { const hv = window.__hv, out = []; for (let i = 1; i <= 9; i++) { hv.setTool('hand'); dispatchEvent(new KeyboardEvent('keydown', { key: String(i) })); out.push(hv.tool()); } hv.setTool('hand'); return out; });
    ok('the number keys', JSON.stringify(tools) === JSON.stringify(['hand', 'build', 'totem', 'water', 'fest', 'heal', 'shield', 'verdant', 'fire']), tools);
    for (const [i, t] of tools.slice(1, 5).entries()) {
      await stage(...G);
      await pg.evaluate(() => { const S = window.__hv.sim().S; S.pet = null; S.fest = 0; });
      await pg.keyboard.press(String(i + 2));
      p = await aim(SPOTS.back); // (clear of the build menu)
      a = await look();
      await click('right');
      await pg.waitForTimeout(420);
      r = await look();
      ok(`right click with ${t}`, r.dug === 0 && r.wet === 0 && r.structs === a.structs && r.tool === t, r);
      await pg.mouse.down({ button: 'right' });
      await pg.waitForTimeout(600);
      await pg.mouse.move(p.x + 100, p.y + 20, { steps: 6 });
      await pg.mouse.up({ button: 'right' });
      await pg.mouse.down({ button: 'middle' });
      await pg.mouse.move(p.x + 200, p.y + 20, { steps: 6 });
      await pg.mouse.up({ button: 'middle' });
      r = await look();
      ok(`right and middle drag with ${t}`, r.dug === 0 && r.wet === 0 && r.structs === a.structs && r.tool === t && apart(r.fx - a.fx, r.fz - a.fz) > 0.4 && Math.abs(r.yaw - a.yaw) > 0.3, r);
      if (t !== 'build') {
        await pg.waitForTimeout(250);
        await aim(SPOTS.ground);
        await frames(pg, 6);
        const state = () => pg.evaluate(() => { const S = window.__hv.sim().S; return { wet: Object.keys(S.wet).length, totem: JSON.stringify(S.totem ?? null), fest: S.fest }; });
        const before = await state();
        await click();
        // (it takes a moment to come down, and longer on a busy machine)
        await pg.waitForFunction(([t, was]) => { const S = window.__hv.sim().S; return t === 'water' ? Object.keys(S.wet).length > 0 : t === 'fest' ? S.fest > 0 : JSON.stringify(S.totem ?? null) !== was; }, [t, before.totem], { timeout: 6000 }).catch(() => {});
        const after = await state();
        ok(`left click with ${t}`, t === 'water' ? after.wet > 0 : t === 'fest' ? after.fest > 0 : after.totem !== before.totem, [before, after]);
      }
      await pg.keyboard.press('Escape');
      r = await look();
      ok(`Escape puts ${t} away`, r.tool === 'hand' && r.dug === 0, r);
    }
    // the sky, and the sea
    await stage(...G, 0);
    await pg.evaluate(() => { const r = window.__hv.rig; r.tilt = -0.45; r.apply(); });
    await pg.mouse.move(640, 8);
    await frames(pg, 3);
    for (const b of ['left', 'right', 'middle']) await click(b);
    await pg.keyboard.press('Escape');
    r = await look();
    ok('clicks on the sky do nothing', r.held === null && r.dug === 0 && r.tool === 'hand', r);
    console.log(`buttons: ${seen.length} things tried`);
    await pg.close();
  },

  // ---------- the hand on the land, knocking, a handful of people, and a reach that fades ----------
  palm: async () => {
    const pg = await newPage('palm');
    await open(pg, '&seed=42&nohelp&nopet&nosave&sandbox');
    await pg.waitForFunction(() => window.__hv.physicsReady(), null, { timeout: 30000 });
    // a dozen people on open ground beside the Hearth
    const mid = await pg.evaluate(() => {
      const hv = window.__hv, S = hv.sim().S, N = hv.N, H = S.structs.find((s) => s.k === 'hearth' && !s.tribe);
      Object.defineProperty(S, 'belief', { get: () => 160, set() {}, configurable: true, enumerable: true });
      let best = null, bs = 1e9;
      for (let y = H.y - 12; y <= H.y + 12; y++) for (let x = H.x - 12; x <= H.x + 12; x++) {
        const d = Math.hypot(x - H.x, y - H.y);
        if (d < 5) continue;
        let bad = d * 0.1;
        for (let j = -3; j <= 3; j++) for (let i = -4; i <= 4; i++) {
          const k = ((y + j + N) % N) * N + ((x + i + N) % N);
          bad += Math.abs(S.h[k] - S.h[((y + N) % N) * N + ((x + N) % N)]) + (S.h[k] < 1 ? 50 : 0) + (S.tree[k] || S.rock[k] ? 0.3 : 0);
        }
        if (bad < bs) { bs = bad; best = [x + 0.5, y + 0.5]; }
      }
      for (let j = -3; j <= 3; j++) for (let i = -4; i <= 4; i++) { const k = (((best[1] | 0) + j + N) % N) * N + (((best[0] | 0) + i + N) % N); S.tree[k] = S.rock[k] = 0; }
      hv.renderer.onEvent({ k: 'flora', tiles: [] });
      for (let i = 0; i < 12; i++) {
        const a = i * 2.4, r = 0.35 * Math.sqrt(i), x = best[0] + Math.cos(a) * r, y = best[1] + Math.sin(a) * r;
        S.vills.push({ ...S.vills[i % 6], id: 5000 + i, mate: null, ma: null, pa: null, home: null, job: null, type: 'settler', role: 'settler', in: false, x, y, px: x, py: y, tx: x, ty: y, think: 60 });
      }
      const r = hv.rig; r.still(); [r.fx, r.fz] = best; r.zoom = 0.12; r.apply();
      return best;
    });
    await frames(pg, 6);
    const at = (x, z, up = 0) => pg.evaluate(([x, z, up]) => {
      const hv = window.__hv, V = hv.rig.camera.position.clone();
      V.set(x, hv.groundAt(x, z) + up, z).project(hv.rig.camera);
      return { x: ((V.x + 1) / 2) * innerWidth, y: ((1 - V.y) / 2) * innerHeight };
    }, [x, z, up]);
    const to = async (x, z, up) => { const p = await at(x, z, up); await pg.mouse.move(p.x, p.y); };
    // a handful: hold still on one of them
    // (they walk about, and on a busy machine a frame can be long: follow one until the hand really reaches for them)
    const aimed = async () => {
      for (let i = 0; i < 40; i++) {
        const who = await pg.evaluate(([x, z]) => { const v = window.__hv.sim().S.vills.filter((o) => o.id >= 5000).sort((a, b) => Math.hypot(a.x - x, a.y - z) - Math.hypot(b.x - x, b.y - z))[0]; return [v.x, v.y]; }, mid);
        await to(who[0], who[1], 0.25);
        await frames(pg, 1);
        if (await pg.evaluate(() => window.__hv.renderer.hand.asked === 'reach')) return true;
      }
      return false;
    };
    const people = () => pg.evaluate(() => { const S = window.__hv.sim().S, h = S.held; return { n: h?.k === 'v' ? 1 + (h.more?.length ?? 0) : 0, all: S.vills.length + S.flying.filter((o) => o.k === 'v').length }; });
    const were = await people();
    if (!(await aimed())) errors.push('palm: the hand never reached for the person under it');
    await pg.mouse.down();
    // (a long stutter just as the hold takes effect must not lose it: it once did, when no frame fell in the right quarter of a second)
    await pg.evaluate(() => { const t = performance.now(); while (performance.now() - t < 900); });
    await pg.waitForFunction(() => (window.__hv.sim().S.held?.more?.length ?? 0) >= 3, null, { timeout: 20000, polling: 50 }).catch(() => errors.push('palm: holding on a villager gathered nobody else'));
    await pg.mouse.up();
    await frames(pg, 8);
    await snap(pg, 'handful');
    const got = await people();
    await pg.mouse.down();
    await pg.mouse.up();
    await pg.waitForFunction(() => !window.__hv.sim().S.held && !window.__hv.sim().S.flying.length, null, { timeout: 30000 }).catch(() => errors.push('palm: a click did not put the people down'));
    const back = await people();
    console.log('a handful of', got.n, 'people; in all before / after:', were.all, back.all);
    if (back.all < were.all) errors.push(`palm: ${were.all - back.all} people were lost`);
    // sweep the hand through them, slowly and then hard
    await pg.keyboard.down('Shift');
    let herded = 0;
    for (let i = 0; i <= 24; i++) {
      await to(mid[0] - 3 + i * 0.2, mid[1]);
      await frames(pg, 2);
      herded = Math.max(herded, await pg.evaluate(() => window.__hv.sim().S.vills.filter((v) => v.herd).length));
      if (i === 14) await snap(pg, 'herding');
    }
    if (!herded) errors.push('palm: the hand on the land herded nobody');
    // knock on the Hearth
    const H = await pg.evaluate(() => { const S = window.__hv.sim().S, h = S.structs.find((s) => s.k === 'hearth' && !s.tribe), r = window.__hv.rig, c = (h.sz ?? 1) / 2; r.still(); r.fx = h.x + c; r.fz = h.y + c; r.apply(); return [h.x + c, h.y + c]; });
    await frames(pg, 4);
    await to(H[0], H[1], 0.15);
    await frames(pg, 4);
    await pg.mouse.down();
    await pg.mouse.up();
    await pg.waitForFunction(() => window.__hv.sim().S.vills.filter((v) => v.call?.why === 'fire').length >= 3, null, { timeout: 20000, polling: 50 }).catch(() => errors.push('palm: three knocks at the Hearth called nobody'));
    await snap(pg, 'called');
    await pg.keyboard.up('Shift');
    console.log('herded', herded);
    // past the border, away from the sandbox, the hand loses its hold and sets down what it has
    await pg.evaluate(() => {
      const hv = window.__hv, sim = hv.sim(), S = sim.S, N = hv.N;
      sim.sandbox = false;
      let best = null, bs = 1e9;
      S.tree.forEach((t, k) => {
        const x = k % N, y = (k / N) | 0, d = Math.hypot(x - S.start[0], y - S.start[1]);
        if (t && Math.abs(d - 24) < bs && hv.groundAt(x + 0.5, y + 0.5) > 0.8) { bs = Math.abs(d - 24); best = [x + 0.5, y + 0.5]; }
      });
      const r = hv.rig; r.still(); [r.fx, r.fz] = best; r.apply();
      sim.grabTree(best[0] | 0, best[1] | 0);
    });
    await pg.mouse.move(640, 400);
    await pg.waitForFunction(() => !window.__hv.sim().S.held, null, { timeout: 60000, polling: 100 }).catch(() => errors.push('palm: the hand never lost its hold far from home'));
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
    const m = await pg.evaluate(() => { const S = window.__hv.sim().S; return { hearth: S.structs.some((s) => s.k === 'hearth'), start: S.start, vills: S.vills.length, N: window.__hv.N }; });
    console.log('migrated prototype world', m);
    if (!m.hearth || Math.abs(m.start[0] - m.N / 2) > 32) // (the prototype's little island sits in the middle)
      errors.push(`migration: unexpected world ${JSON.stringify(m)}`);
    await pg.waitForTimeout(1200);
    await snap(pg, 'migrated');
    await ctx.close();
  },

  // ---------- planets come in two sizes: an older world stays as small as it was, beside a new one twice as wide ----------
  sizes: async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } }), pg = await ctx.newPage(), bad = (t) => errors.push(`sizes: ${t}`);
    watch(pg, 'sizes');
    const ready = async () => {
      await loaded(pg);
      await pg.evaluate(() => { window.__hv.renderer.draw = false; });
    };
    /** What the world is made of: its size, and its land, letter for letter. */
    const land = () => pg.evaluate(() => { const hv = window.__hv, S = hv.sim().S; return { id: S.wid, name: S.name, N: hv.N, tiles: S.h.length, h: S.h.join(''), rock: S.rock.reduce((a, b) => a + (b ? 1 : 0), 0), homes: S.homes.map((h) => `${h.x},${h.y}`).join(' '), title: !!document.querySelector('#menu.show') }; });
    const same = (a, b) => ['id', 'N', 'tiles', 'h', 'homes'].every((k) => a[k] === b[k]);
    const short = (o) => JSON.stringify({ ...o, h: o.h.length, homes: o.homes.length });
    await open(pg, '&nohelp&nopet&seed=42&fresh&n=128');
    await ready();
    await pg.evaluate(() => { const hv = window.__hv; hv.ff(150); hv.save(); });
    const old = await land();
    if (old.N !== 128 || old.tiles !== 128 * 128) bad(`the small world is ${short(old)}`);
    // opened as anybody would, with nothing said about sizes: it plays behind the title, and then in the game
    await pg.goto(`${BASE}/?${RES}`, { waitUntil: 'commit' });
    await ready();
    const behind = await land();
    if (!behind.title || behind.N !== 128 || behind.h !== old.h) bad(`behind the title is ${short(behind)}`);
    await pg.click('#m-go');
    await pg.waitForFunction(() => !document.querySelector('#menu.show'), null, { timeout: 20000 });
    const again = await land();
    if (!same({ ...old, homes: '' }, { ...again, homes: '' })) bad(`the small world came back as ${short(again)}`);
    if (await pg.$('#choose.show')) await pg.click('#bChoose'); // (it still wants a creature)
    await snap(pg, 'size-old');
    // a new world is twice as wide
    await pg.keyboard.press('Escape');
    await pg.waitForSelector('#menu.show.game', { timeout: 10000 });
    await pg.click('#m-new');
    await pg.fill('#menuPage input', 'Widewold');
    await Promise.all([pg.waitForEvent('load'), pg.click('#menuPage .acts .go')]);
    await ready();
    const wide = await land();
    if (wide.N !== 256 || wide.tiles !== 256 * 256 || wide.name !== 'Widewold') bad(`the new world is ${short(wide)}`);
    if (await pg.$('#choose.show')) await pg.click('#bChoose');
    await pg.evaluate(() => { const hv = window.__hv; hv.ff(30); hv.save(); });
    await snap(pg, 'size-new');
    // and back and forth between the two, out to a file and in again
    const go = async (id) => {
      if (!(await pg.$('#menu.show'))) await pg.keyboard.press('Escape');
      if (!(await pg.$('.worlds'))) await pg.click('#m-worlds'); // (a second click would put the list away)
      await pg.waitForFunction(() => document.querySelectorAll('.worlds li').length >= 2, null, { timeout: 20000 });
      await Promise.all([pg.waitForEvent('load'), pg.click(`.worlds li[data-id="${id}"] [data-do=open]`)]);
      await ready();
      return land();
    };
    const a = await go(old.id), b = await go(wide.id);
    if (!same({ ...old, homes: '' }, { ...a, homes: '' })) bad(`the small world came off the shelf as ${short(a)}`);
    if (b.id !== wide.id || b.N !== 256 || b.h !== wide.h) bad(`the wide world came off the shelf as ${short(b)}`);
    await pg.keyboard.press('Escape');
    await pg.click('#m-worlds');
    const [file] = await Promise.all([pg.waitForEvent('download'), pg.click(`.worlds li[data-id="${old.id}"] [data-do=file]`)]);
    await pg.setInputFiles('#menuPage input[type=file]', await file.path());
    await pg.waitForFunction(() => document.querySelectorAll('.worlds li').length === 3, null, { timeout: 20000 }).catch(() => bad('a small world from a file did not open in a wide one'));
    const third = await pg.$$eval('.worlds li', (l, known) => l.map((x) => x.dataset.id).find((id) => !known.includes(id)), [old.id, wide.id]), c = third && await go(third);
    if (!c || c.N !== 128 || c.h !== old.h) bad(`from the file came ${c ? short(c) : 'nothing'}`);
    console.log('small', short(old), 'wide', short(wide));
    await ctx.close();
  },

  // ---------- the main menu: a visit from the first evening on, and worlds that are never lost ----------
  menu: async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } }), pg = await ctx.newPage(), bad = (t) => errors.push(`menu: ${t}`);
    watch(pg, 'menu');
    const ready = async () => {
      await loaded(pg);
      await pg.evaluate(() => { window.__hv.renderer.draw = false; });
    };
    const world = () => pg.evaluate(() => { const S = window.__hv.sim().S; return { id: S.wid, name: S.name, seed: S.seed, t: S.t, food: S.food, homes: S.homes.length, vills: S.vills.length + [S.held, ...S.flying].reduce((n, o) => n + (o?.k === 'v' ? 1 + (o.more?.length ?? 0) : 0), 0) }; }); // (people only, those in the hand or the air too)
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
    const trees = await pg.evaluate(() => {
      const hv = window.__hv, S = hv.sim().S, r = hv.rig, N = hv.N, wd = (a, b) => ((((b - a + N / 2) % N) + N) % N) - N / 2, out = [];
      // (every world is a new one here: go to the nearest tree, wherever it is)
      let near = 1e9, at = S.start;
      S.tree.forEach((k, t) => { const d = Math.hypot(wd(S.start[0], t % N), wd(S.start[1], (t / N) | 0)); if (k && d < near) [near, at] = [d, [(t % N) + 0.5, ((t / N) | 0) + 0.5]]; });
      r.still(); [r.fx, r.fz] = at; r.apply();
      S.tree.forEach((k, t) => {
        const x = r.fx + wd(r.fx, (t % N) + 0.5), z = r.fz + wd(r.fz, ((t / N) | 0) + 0.5), v = r.camera.position.clone().set(x, hv.groundAt(x, z) + 0.4 - hv.bendDrop(x, z), z).project(r.camera);
        if (k && Math.abs(v.x) < 0.45 && Math.abs(v.y) < 0.45) out.push({ x: (v.x + 1) * 640, y: (1 - v.y) * 400, d: Math.hypot(x - r.fx, z - r.fz) });
      });
      return out.sort((a, b) => a.d - b.d).slice(0, 12);
    });
    const holding = () => pg.evaluate(() => window.__hv.sim().S.held?.k ?? null);
    for (const t of trees) {
      await pg.mouse.move(t.x, t.y);
      await frames(pg, 3);
      await pg.mouse.down();
      await pg.mouse.up();
      await frames(pg, 2);
      if (await holding()) break;
    }
    console.log('took hold of a', await holding());
    if (!(await holding())) bad(`none of ${trees.length} trees came up into the hand`);
    await pg.keyboard.press('Escape');
    if (await pg.evaluate(() => !!document.querySelector('#menu.show') || !!window.__hv.sim().S.held)) bad('Esc should have emptied the hand first');
    // nor does the hand lie down on the land while the menu is up
    await pg.mouse.move(900, 560);
    await pg.keyboard.press('Escape');
    await until(() => document.querySelector('#menu.show.game'), 'Esc did not open the menu with an empty hand');
    await pg.keyboard.down('Shift');
    await frames(pg, 6);
    if (await pg.evaluate(() => !!window.__hv.sim().hand.palm)) bad('the hand reached into the world behind the menu');
    await pg.keyboard.up('Shift');
    await pg.keyboard.press('Escape');
    await until(() => !document.querySelector('#menu.show'), 'Esc did not go back to the game');
    // out to the title and back in: a miracle in the air when you leave comes down in neither world
    const air = () => pg.evaluate(() => { const R = window.__hv.renderer; return R.miracles.flying + R.landed.length; });
    await pg.evaluate(() => { const R = window.__hv.renderer; R.miracles.throw('water', R.hand.palm.clone().setY(R.hand.palm.y + 6), 0, 8, 0); });
    const up = await air();
    await pg.keyboard.press('Escape');
    await pg.click('#m-title');
    await until(() => document.querySelector('#menu.show') && !document.querySelector('#menu.show.game'), 'Main menu did not go to the title');
    if (!up || await air()) bad(`${up} miracles were in the air and ${await air()} still are behind the title`);
    await Promise.all([pg.waitForFunction(() => !document.querySelector('#menu.show'), null, { timeout: 60000 }).catch(() => bad('the title did not go back to the game')), pg.click('#m-go')]);
    await ready();
    if (await air()) bad('a miracle came along from the title');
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
    // (a child may be born, a family come ashore or a tent go up in the moment it takes: what matters is that nobody, and no home, is missing)
    const folk = JSON.parse(text).vills.map((v) => v.id), gone = await pg.evaluate((ids) => { const S = window.__hv.sim().S; return ids.filter((id) => !S.vills.some((v) => v.id === id)).length; }, folk);
    const roofs = JSON.parse(text).homes.map((h) => h.id), razed = await pg.evaluate((ids) => { const S = window.__hv.sim().S; return ids.filter((id) => !S.homes.some((h) => h.id === id)).length; }, roofs);
    console.log('left', first, 'and came back to', back);
    if (back.id !== first.id || roofs.length !== first.homes || razed || back.homes - first.homes > 3 || folk.length !== first.vills || gone || back.vills - first.vills > 6 || Math.abs(back.t - first.t) > 3 || Math.abs(back.food - first.food) > 20) bad('the first world did not come back as it was left');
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

  // ---------- the cards and panels over the game: it waits for them, nothing lies over the quest, and the keys stay with the game ----------
  cards: async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } }), pg = await ctx.newPage(), bad = (t) => errors.push(`cards: ${t}`);
    watch(pg, 'cards');
    const until = (f, what, arg) => pg.waitForFunction(f, arg, { timeout: 20000 }).catch(() => bad(what));
    const S = (f) => pg.evaluate(`(() => { const hv = window.__hv, S = hv.sim().S; return ${f}; })()`);
    const over = (a, b) => pg.evaluate(([a, b]) => { const [p, q] = [a, b].map((s) => document.querySelector(s).getBoundingClientRect()); return p.width > 0 && q.width > 0 && p.left < q.right - 1 && q.left < p.right - 1 && p.top < q.bottom - 1 && q.top < p.bottom - 1; }, [a, b]);
    await open(pg, '&seed=42');
    await pg.waitForFunction(() => document.querySelector('#loading.done'));
    await pg.click('#m-go');
    await until(() => document.querySelector('#help.show'), 'no welcome');
    // Welcome: Begin is in sight at every size, the world stands still, and the keys don't reach it
    for (const [width, height] of [[1280, 720], [1366, 768], [1920, 1080]]) {
      await pg.setViewportSize({ width, height });
      const b = await pg.evaluate(() => { const r = document.querySelector('#bStart').getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.id; });
      if (b !== 'bStart') bad(`Begin is out of sight at ${width}×${height}`);
      await snap(pg, `cards-welcome-${height}`);
    }
    await pg.setViewportSize({ width: 1280, height: 720 });
    await frames(pg, 3);
    const t0 = await S('S.t');
    await pg.keyboard.press('2');
    await pg.keyboard.press(' ');
    await frames(pg, 12);
    if (await S('S.t') !== t0) bad('the world went on behind the welcome');
    if (await S('hv.tool()') !== 'hand') bad('a key reached the game through the welcome');
    await pg.keyboard.press('Escape');
    await until(() => document.querySelector('#choose.show') && !document.querySelector('#help.show'), 'Esc did not close the welcome and offer the creatures');
    await pg.click('#choose [data-k=sheep]');
    await pg.click('#bChoose');
    await until((t) => window.__hv.sim().S.t > t, 'the world did not go on after the cards', t0);
    // help by its key: it waits, and the same key puts it away
    await pg.keyboard.press('h');
    await until(() => document.querySelector('#help.show'), 'H did not open the help');
    await frames(pg, 3);
    const t1 = await S('S.t');
    await frames(pg, 8);
    if (await S('S.t') !== t1) bad('the world went on behind the help');
    await snap(pg, 'cards-help');
    await pg.keyboard.press('h');
    await until((t) => !document.querySelector('.modal.show') && window.__hv.sim().S.t > t, 'H did not put the help away', t1);
    // Space pauses, whatever round button was pressed last
    await pg.click('#bSpeed');
    const speed = await pg.textContent('#bSpeed');
    await pg.keyboard.press(' ');
    await frames(pg, 3);
    if (await pg.textContent('#bSpeed') !== speed) bad('Space pressed the speed button again');
    const t2 = await S('S.t');
    await frames(pg, 8);
    if (await S('S.t') !== t2) bad('Space did not pause after a round button');
    await pg.keyboard.press(' ');
    // what there is to build, and the two voices, keep off the quest; the creature's habits show
    for (const [width, height] of [[1280, 720], [1366, 768], [1600, 900]]) {
      await pg.setViewportSize({ width, height });
      await frames(pg, 2);
      if (!await pg.isVisible('#habits')) bad(`the creature's habits are hidden at ${width}×${height}`);
      await pg.evaluate(() => { document.querySelector('#voice').innerHTML = '<svg viewBox="0 0 10 10"></svg><p><b>Glim</b>Everything it does, it learned somewhere. It is learning from you, and so are they.</p>'; document.querySelector('#voice').className = 'cloth glim show'; });
      await pg.waitForTimeout(500);
      await snap(pg, `cards-voice-${width}`);
      for (const it of ['#quest', '#bar', '#petp', '#hud']) if (await over('#voice', it)) bad(`the voice lies over ${it} at ${width}×${height}`);
      await pg.keyboard.press('2');
      await pg.waitForTimeout(400);
      await snap(pg, `cards-build-${width}`);
      for (const it of ['#quest', '#petp', '#voice', '#hud']) if (await over('#sub', it)) bad(`the building menu lies over ${it} at ${width}×${height}`);
      await pg.keyboard.press('1');
    }
    // far away, Home brings you back
    await pg.evaluate(() => { const r = window.__hv.rig; r.fx = (r.fx + 60) % 128; r.apply(); });
    await pg.keyboard.press('Home');
    await until(() => { const hv = window.__hv, H = hv.sim().S.structs.find((s) => s.k === 'hearth' && s.tribe === 0); return Math.hypot(hv.rig.fx - H.x, hv.rig.fz - H.y) < 3; }, 'Home did not fly back to the village');
    // no room left to save in: a warning that stays, with a way out, and it goes once there is room
    await pg.evaluate(() => { window.__set = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; window.__hv.save(); });
    if (!await pg.isVisible('#unsaved')) bad('nothing said that the world is not being saved');
    else {
      await snap(pg, 'cards-unsaved');
      const file = pg.waitForEvent('download', { timeout: 10000 }).catch(() => null);
      await pg.click('#bUnsaved');
      if (!/\.hearthvale$/.test((await file)?.suggestedFilename() ?? '')) bad('the world could not be saved to a file');
    }
    await pg.evaluate(() => { Storage.prototype.setItem = window.__set; window.__hv.save(); });
    if (await pg.isVisible('#unsaved')) bad('the warning stayed after there was room again');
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
    // (a bare click is only a pat, and teaches nothing)
    await pg.mouse.down();
    await pg.mouse.up();
    await frames(pg, 2);
    if (await pg.evaluate(() => window.__hv.sim().S.pet.w.dance) !== w0) errors.push('pet: a bare click taught it something');
    await pg.mouse.down();
    for (let i = 1; i <= 12; i++) { await pg.mouse.move(at.x + Math.sin(i * 1.3) * 26, at.y + 4); await frames(pg, 1); }
    await pg.mouse.up();
    await frames(pg, 4);
    await snap(pg, 'pet-stroke');
    const after = await pg.evaluate(() => ({ w: window.__hv.sim().S.pet.w.dance, strokes: window.__hv.sim().S.stat.strokes }));
    if (!(after.w > w0 && after.strokes >= 1)) errors.push(`pet: stroke did not teach (${w0} -> ${after.w}, strokes ${after.strokes})`);
    // scold it with a hard swipe
    at = await where();
    await pg.mouse.move(at.x, at.y);
    await frames(pg, 3);
    const love0 = await pg.evaluate(() => window.__hv.sim().S.pet.love);
    await pg.mouse.down();
    for (let i = 1; i <= 5; i++) await pg.mouse.move(at.x + i * 60, at.y);
    await pg.mouse.up();
    await frames(pg, 3);
    await snap(pg, 'pet-scold');
    if (!(await pg.evaluate((l) => window.__hv.sim().S.pet.love < l, love0))) errors.push('pet: scold did nothing');
    // a swipe at an ordinary speed, off its body, is a slap too, never praise
    at = await where();
    const mis0 = await pg.evaluate(() => { const S = window.__hv.sim().S, P = S.pet; P.last = { id: 'mischief', t: S.t }; P.told = undefined; P.w.mischief = 2; return P.w.mischief; });
    await pg.evaluate(([x, y]) => { // (sent all together with their own times: software GL can't keep up with a real half second)
      const cv = document.getElementById('cv'), t0 = performance.now() - 460, real = performance.now.bind(performance);
      const at = (type, x, t) => { const e = new PointerEvent(type, { clientX: x, clientY: y, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1, pointerId: 1, pointerType: 'mouse', bubbles: true }); Object.defineProperty(e, 'timeStamp', { value: t }); performance.now = () => Math.max(t, 0); cv.dispatchEvent(e); };
      at('pointerdown', x, t0); for (let i = 1; i <= 10; i++) at('pointermove', x + i * 30, t0 + i * 45); at('pointerup', x + 300, t0 + 455);
      performance.now = real; }, [at.x, at.y]);
    await frames(pg, 3);
    const mis1 = await pg.evaluate(() => window.__hv.sim().S.pet.w.mischief);
    if (!(mis1 < mis0)) errors.push(`pet: a slap at ordinary speed did not scold (mischief ${mis0} -> ${mis1})`);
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
    for (const [kind, xp] of [['sheep', 0], ['monkey', 91], ['chicken', 280]]) {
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
        // tired, a little way off: it walks home and lies down by itself
        P.x = P.px = (x - 2 + hv.N) % hv.N; P.y = P.py = (y - 2 + hv.N) % hv.N; P.mode = 'free'; P.act = null; P.calm = 0; P.need = { food: 100, fun: 100, energy: 5 };
        window.__hv.setTime(Math.floor(S.t / 150) * 150 + 0.88 * 150);
        for (let i = 0; i < 400 && !(P.act?.id === 'sleep' && P.act.ph === 'do'); i++) { window.__hv.sim().tick(); P.need.energy = Math.min(P.need.energy, 8); }
        const r = hv.rig; r.fx = x + 0.5; r.fz = y + 0.5; r.zoom = 0.12; r.apply(); }, pen);
      await frames(pg, 10);
      await snap(pg, 'pet-pen-night');
      // a grown one is too big for the barn: all of it lies outside
      const bed = await pg.evaluate(([x, y]) => { const { N } = window.__hv, P = window.__hv.sim().S.pet, wd = (a, b) => ((b - a + 1.5 * N) % N) - N / 2; return { act: P.act?.id, pen: !!P.act?.pen, off: Math.hypot(wd(x + 1, P.x), wd(y + 1, P.y)) }; }, pen);
      if (bed.act !== 'sleep' || !bed.pen || bed.off < 0.8 || bed.off > 2) errors.push(`pet: not in bed by its barn ${JSON.stringify(bed)}`);
      const e0 = await pg.evaluate(() => window.__hv.sim().S.pet.need.energy);
      await pg.evaluate(() => window.__hv.ff(30));
      const e1 = await pg.evaluate(() => window.__hv.sim().S.pet.need.energy);
      if (!(e1 > e0 + 20)) errors.push(`pet: no faster rest in the pen (${e0} -> ${e1})`);
      await pg.evaluate(([x, y]) => { const S = window.__hv.sim().S, P = S.pet; window.__hv.setTime(Math.floor(S.t / 150) * 150 + 0.45 * 150);
        P.act = { id: 'wander', ph: 'do', tx: P.x, ty: P.y, t: 99, go: 0, tile: [x, y + 1] }; }, pen);
      await frames(pg, 10);
      await snap(pg, 'pet-pen-day');
    }
    await pg.close();
  },

  // ---------- the Red tribe ----------
  raise: async () => {
    // how it is brought up shows: meals it has no need of (given with the mouse) make it fat, and its nature lies behind it on the ground
    const pg = await newPage('raise');
    await open(pg, '&seed=42&nohelp&nopet&nosave&sandbox');
    const ok = (what, good, r) => { if (!good) errors.push(`raise: ${what}: ${JSON.stringify(r)}`); };
    await pg.evaluate(() => { const hv = window.__hv, sim = hv.sim(), S = sim.S, [sx, sy] = S.start; sim.choosePet('sheep', 'Pip', sx + 3, sy + 3); const P = S.pet; P.xp = 91; P.stage = 1; P.mode = 'stay'; P.post = [P.x, P.y]; hv.setTime(150 * 0.42); });
    await pg.waitForFunction(() => window.__hv.renderer.pet.creature, null, { timeout: 60000 });
    const still = () => pg.evaluate(() => { const hv = window.__hv, P = hv.sim().S.pet, r = hv.rig; P.need = { food: 80, energy: 90, fun: 90 }; P.post = [P.x, P.y];
      P.act = { id: 'wander', ph: 'do', tx: P.x, ty: P.y, t: 99, go: 0, tile: [Math.floor(P.x), Math.floor(P.y)] }; r.still(); r.fx = P.x; r.fz = P.y; r.zoom = 0.1; r.apply(); });
    const state = () => pg.evaluate(() => { const hv = window.__hv, P = hv.sim().S.pet, C = hv.renderer.pet.creature; const g = C.skin.geometry, A = g.getAttribute('position'), I = g.getAttribute('skinIndex'), W = g.getAttribute('skinWeight'), B = C.rig.bones, at = (n) => B.find((b) => b[0] === n)[3], H = at('hips'), long = at('chest') - H;
      let w = 0; // (how wide its trunk is at the belly)
      for (let i = 0; i < A.count; i++) { const h = (A.getY(i) - H) / long; if (h < 0.3 || h > 0.6) continue; let t = 0; for (let k = 0; k < 4; k++) if (/^(hips|spine|chest)$/.test(B[I.getComponent(i, k)][0])) t += W.getComponent(i, k); if (t > 0.8) w = Math.max(w, A.getX(i)); }
      return { fat: P.fat ?? 0, wide: w, body: C.clay.now.map((v) => +v.toFixed(2)), card: document.getElementById('petAlign').textContent, grown: document.getElementById('petXp').textContent, flowers: hv.renderer.treads.flowers.length, said: document.getElementById('voice').textContent }; });
    await still();
    await frames(pg, 6);
    const before = await state();
    ok('an ordinary one to begin with', before.fat === 0 && /^Nature/.test(before.card), before);
    for (let i = 0; i < 9; i++) {
      await still();
      const at = await pg.evaluate(() => { const hv = window.__hv, c = hv.renderer.pet.centre, p = hv.rig.camera.position.clone().set(c.x, c.y, c.z).project(hv.rig.camera); return { x: ((p.x + 1) / 2) * innerWidth, y: ((1 - p.y) / 2) * innerHeight }; });
      await pg.mouse.move(at.x - 40, at.y); await pg.mouse.move(at.x, at.y, { steps: 3 });
      await pg.evaluate(() => { window.__hv.sim().S.held = { k: 'food', n: 20 }; });
      await pg.waitForTimeout(350); await frames(pg, 2);
      await pg.mouse.down(); await pg.mouse.up();
      await frames(pg, 2);
    }
    await frames(pg, 10);
    const fed = await state();
    ok('nine baskets it did not need made it fat, and it looks it', fed.fat > 0.4 && fed.body[0] > 0.4 && fed.wide > before.wide * 1.15, { before, fed });
    ok('its card says so', /^(Plump|Very fat)/.test(fed.card), fed.card);
    await snap(pg, 'raise-fat');
    // for a walk, kind and then cruel
    for (const [w, what] of [[{ help: 4, plant: 4, dance: 4, play: 1, mischief: 0.2 }, 'kind'], [{ help: 0.3, plant: 0.3, dance: 0.3, play: 1, mischief: 4 }, 'cruel']]) {
      await pg.evaluate((w) => { const hv = window.__hv, P = hv.sim().S.pet, R = hv.renderer; P.w = w; P.act = null; P.calm = 0; P.need = { food: 80, energy: 90, fun: 90 }; R.treads.flowers.length = 0; window.__soot = 0;
        const S = R.wonders.scars; S.was ??= S.dab; S.dab = function (ch, ...a) { if (ch === 0) window.__soot++; return S.was.call(this, ch, ...a); };
        P.post = [P.x + 5, P.y - 4]; }, w);
      await pg.waitForFunction((what) => (what === 'kind' ? window.__hv.renderer.treads.flowers.length > 12 : window.__soot > 3), what, { timeout: 40000 }).catch(() => {});
      await frames(pg, 3);
      const r = await pg.evaluate(() => ({ flowers: window.__hv.renderer.treads.flowers.length, soot: window.__soot, mode: window.__hv.sim().S.pet.mode, act: window.__hv.sim().S.pet.act?.id }));
      ok(what === 'kind' ? 'flowers spring up where a kind one treads' : 'the grass is burnt where a cruel one treads', what === 'kind' ? r.flowers > 12 && !r.soot : r.soot > 3 && !r.flowers, r);
      await snap(pg, `raise-${what}`);
    }
    console.log('raise:', { fat: +fed.fat.toFixed(2), card: fed.card, grown: fed.grown, wider: +(fed.wide / before.wide).toFixed(2), said: fed.said });
    await pg.close();
  },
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
        for (let i = 0; i < 3; i++) { sim.S.rest = {}; sim.burst('water', h.x + 0.5, h.y + 0.5, 0, 0); sim.S.did = {}; } return S.homes.find((b) => b.id === h.id)?.tribe === 0; }, home);
      if (!joined) errors.push('rival: a miracle did not win the home over');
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
      // every shader is built behind the loading screen: one built later is a frame that hangs
      const late = await pg.evaluate(() => window.__hv.renderer.late);
      if (late) errors.push(`q=${tier}: ${late} shaders were only built once play had begun`);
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
  // ---------- where the hand, the mouse and the view once disagreed (a script of its own, with the clock stepped by hand) ----------
  slips: () => apart('slips', 'scripts/handcheck.mjs'),
  // ---------- a raid by the Red tribe, and guests, played with a real mouse ----------
  raid: () => apart('raid', 'scripts/raidcheck.mjs', '--tag', 'smoke'),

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
      const own = await launch();
      await mine.run(own, sections[k]).catch((e) => errors.push(`${k}: ${e.message}`));
      await own.close().catch(() => {});
      console.log(`· ${k}: ${((Date.now() - t) / 1000).toFixed(0)} s`);
    }
  }));
} finally {
  await server.close();
}

if (errors.length) {
  console.error('SMOKE FAILED:\n' + errors.join('\n'));
  process.exit(1);
}
console.log('smoke ok in ' + ((Date.now() - T0) / 1000).toFixed(0) + ' s: screenshots in shots/');
