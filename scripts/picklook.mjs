// Points a real mouse at trees, rocks and people at several zooms, and says what the hand would take and how much of it the hand hides.
import { writeFileSync } from 'node:fs';
import { openStage } from './stage.mjs';
const o = {}; const av = process.argv.slice(2); for (let i = 0; i < av.length; i += 2) o[av[i].slice(2)] = av[i + 1];
const { page, finish } = await openStage({ query: `&seed=${o.seed ?? 42}&q=high` });
const settle = (n, ms = 33) => page.evaluate(([n, ms]) => window.__settle(n, ms), [n, ms]);
const shot = async (name) => { const u = await page.evaluate(() => { window.__step(16); return document.getElementById('cv').toDataURL('image/jpeg', 0.92); }); writeFileSync(`shots/pick-${name}.jpg`, Buffer.from(u.split(',')[1], 'base64')); };
await page.evaluate(() => { const hv = window.__hv, S = hv.sim().S; hv.setTime(45); hv.ff(150 * 2); S.wood = 160; S.food = 200; hv.ff(90); hv.setTime(Math.floor(S.t / 150) * 150 + 0.42 * 150); hv.sim().drain(); });
await settle(10);
for (let i = 0; i < 100 && !(await page.evaluate(() => window.__hv.physicsReady())); i++) await new Promise((r) => setTimeout(r, 100));
const N = await page.evaluate(() => window.__hv.N);
const zooms = (o.zoom ?? '0.06,0.15,0.3,0.5').split(',').map(Number);
const tag = o.tag ?? 'now';
for (const zoom of zooms) {
  // trees on screen, seen from a spot by the nearest wood
  const list = await page.evaluate((zoom) => {
    const hv = window.__hv, S = hv.sim().S, r = hv.rig, N = window.__hv.N, wd = (a, b) => ((((b - a) % N) + N * 1.5) % N) - N / 2;
    let best = null, bs = -1;
    for (let j = -12; j <= 12; j++) for (let i = -12; i <= 12; i++) {
      const x = S.start[0] + i, z = S.start[1] + j; let n = 0;
      for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) if (S.tree[((z + b + N) % N) * N + ((x + a + N) % N)]) n++;
      n -= Math.hypot(i, j) * 0.3; if (n > bs) [best, bs] = [[x, z], n];
    }
    r.still(); r.fx = best[0]; r.fz = best[1]; r.zoom = zoom; r.yaw = 0.7; r.apply(); window.__settle(12);
    const c = r.camera, V = c.position.clone(), out = [];
    for (let t = 0; t < N * N; t++) {
      const k = S.tree[t] ? 'tree' : S.rock[t] ? 'rock' : null; if (!k) continue;
      const x = t % N, z = (t / N) | 0, L = k === 'tree' ? hv.renderer.treeOn(x, z) : { px: x + 0.5, pz: z + 0.5, y: hv.groundAt(x + 0.5, z + 0.5), tall: 0.2 };
      const wx = r.fx + wd(r.fx, L.px), wz = r.fz + wd(r.fz, L.pz), up = k === 'tree' ? [0.7, 0.8, 0.15][L.k] * L.tall : 0.1;
      const q = (y) => { V.set(wx, L.y + y - hv.bendDrop(wx, wz), wz).project(c); return [((V.x + 1) / 2) * innerWidth, ((1 - V.y) / 2) * innerHeight, V.z]; };
      const m = q(up), f = q(0), d = V.set(wx, L.y, wz).distanceTo(c.position);
      if (m[0] > 120 && m[0] < innerWidth - 120 && m[1] > 120 && m[1] < innerHeight - 120 && m[2] < 1) out.push({ k, x, z, m, f, d, kind: L.k });
    }
    out.sort((a, b) => Math.hypot(a.m[0] - 640, a.m[1] - 400) - Math.hypot(b.m[0] - 640, b.m[1] - 400));
    return out.slice(0, 60);
  }, zoom);
  const near = list.filter((t) => t.d < 45), few = near.filter((_, i) => i % Math.max(1, Math.floor(near.length / 8)) === 0).slice(0, 8);
  const seen = () => page.evaluate(() => {
    const hv = window.__hv, h = hv.renderer.hand, c = hv.rig.camera, V = c.position.clone(), W = V.clone(), px = (v) => { v.y -= hv.bendDrop(v.x, v.z); v.project(c); return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight]; };
    h.tip(0, V); h.tip(4, W); V.add(W).multiplyScalar(0.5);
    return { tip: px(V), palm: px(h.fist.clone()) };
  });
  const click = async (t) => {
    await page.mouse.down(); await settle(2, 16); await page.mouse.up(); await settle(1, 16);
    const got = await page.evaluate(() => { const hv = window.__hv, S = hv.sim().S, h = S.held; if (!h) return null; const at = h.at ?? h.from ?? null, o = { k: h.k, at, keys: Object.keys(h).join() }; S.held = null; S.tree.set(window.__trees); S.rock.set(window.__rocks); hv.renderer.onEvent({ k: 'flora', tiles: [...Array(hv.N ** 2).keys()].filter((i) => S.tree[i] || S.rock[i]) }); return o; });
    await settle(3, 16);
    return got && (got.at === null || got.at === t.z * N + t.x) ? 1 : got ? 0.001 : 0;
  };
  await page.evaluate(() => { const S = window.__hv.sim().S; window.__trees = S.tree.slice(); window.__rocks = S.rock.slice(); });
  const off = { tip: [], palm: [] }, ok = { pointer: 0, tip: 0, palm: 0 };
  for (const t of few) for (const how of ['pointer', 'tip', 'palm']) {
    let p = [t.m[0] - 50, t.m[1] - 30];
    await page.mouse.move(...p); await settle(4);
    p = t.m.slice(0, 2);
    await page.mouse.move(...p); await settle(14);
    let s = await seen();
    if (how === 'pointer') for (const k of ['tip', 'palm']) off[k].push(Math.round(Math.hypot(s[k][0] - p[0], s[k][1] - p[1])));
    else for (let i = 0; i < 5; i++) { p = [p[0] + (t.m[0] - s[how][0]) * 0.8, p[1] + (t.m[1] - s[how][1]) * 0.8]; await page.mouse.move(...p); await settle(10); s = await seen(); }
    ok[how] += await click(t);
  }
  console.log(`zoom ${zoom}: of ${few.length} things, taken when the pointer is on it ${ok.pointer}, the fingertips ${ok.tip}, the palm ${ok.palm}. Pixels from pointer: fingertips ${off.tip}  palm ${off.palm}`);
  const t = list.find((q) => q.k === 'tree'); 
  if (t) { await page.mouse.move(t.m[0] - 200, t.m[1] + 200); await settle(20); await page.evaluate(() => { window.__hv.renderer.hand.root.visible = true; }); await page.mouse.move(t.m[0], t.m[1]); await settle(20, 30); await shot(`${tag}-${zoom}`); console.log('pointer at', t.m.slice(0, 2).map(Math.round)); }
}
await finish();
