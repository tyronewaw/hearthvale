// A creature goes for a walk in the real game, and what it leaves where it treads → shots/tread-<tag>.jpg, a frame every few seconds.
// Usage: npm run treadlook -- monkey1 [--al 1|0|-1] [--tod 0.42] [--zoom 0.12] [--yaw 0.7] [--n 4] [--every 4] [--season 0..3] [--q high] [--size 700x440] [--tag x]
import { writeFileSync } from 'node:fs';
import { openStage } from './stage.mjs';

const argv = process.argv.slice(2), opt = (k, d) => (argv.includes('--' + k) ? argv[argv.indexOf('--' + k) + 1] : d);
const who = argv[0] ?? 'monkey1', al = +opt('al', 1), n = +opt('n', 4), [w, h] = opt('size', '700x440').split('x').map(Number);
const { page, finish } = await openStage({ width: w, height: h, query: `&seed=42&q=${opt('q', 'high')}` });
try {
  const at = await page.evaluate(([who, al, tod, zoom, yaw, season]) => {
    const hv = window.__hv, sim = hv.sim(), S = sim.S, N = hv.N, kind = { monkey: 'monkey', sheep: 'sheep', chicken: 'chicken' }[who.slice(0, -1)];
    hv.setTime((season * 3 + tod) * 150);
    // the longest straight, level, treeless walk near home
    let best = null, most = 0;
    for (let j = -16; j <= 16; j++) for (let i = -16; i <= 16; i++) for (const [dx, dy] of [[1, 0], [0, 1], [1, 1]]) {
      let l = 0; const x = S.start[0] + i, y = S.start[1] + j, at = (a, b) => ((b + N) % N) * N + ((a + N) % N), h = S.h[at(x, y)];
      if (Math.hypot(i, j) < 5) continue;
      const free = (a, b) => S.h[at(a, b)] === h && h > 0 && ![0, 1, -1].some((p) => [0, 1, -1].some((q) => S.tree[at(a + p, b + q)] || S.rock[at(a + p, b + q)]));
      while (l < 14 && free(x + dx * l, y + dy * l)) l++;
      if (l * Math.hypot(dx, dy) > most) { most = l * Math.hypot(dx, dy); best = [x + 0.5, y + 0.5, x + dx * (l - 1) + 0.5, y + dy * (l - 1) + 0.5]; }
    }
    sim.choosePet(kind, 'Pip', best[0], best[1]);
    const P = S.pet, st = +who.at(-1);
    P.xp = [0, 91, 280][st]; P.stage = st; P.need = { food: 80, energy: 100, fun: 100 };
    if (al > 0) P.w = { help: 4, plant: 4, dance: 4, play: 1, mischief: 0.2 }; if (al < 0) P.w = { help: 0.3, plant: 0.3, dance: 0.3, play: 1, mischief: 4 };
    P.mode = 'stay'; P.post = [best[2], best[3]]; P.calm = 0; P.act = null;
    window.__cam = () => { const r = hv.rig; r.still(); r.fx = P.x; r.fz = P.y; r.zoom = zoom; r.yaw = yaw; r.apply(); };
    window.__cam();
    return { best, most };
  }, [who, al, +opt('tod', 0.42), +opt('zoom', 0.12), +opt('yaw', 0.7), +opt('season', 0)]);
  console.log(at);
  // its model arrives, while it waits where it is
  for (let i = 0; i < 100 && !(await page.evaluate(() => { const hv = window.__hv, P = hv.sim().S.pet; P.post = [P.x, P.y]; hv.renderer.draw = false; window.__step(16); hv.renderer.draw = true; return !!hv.renderer.pet.creature; })); i++) await page.waitForTimeout(200);
  await page.evaluate((b) => { const P = window.__hv.sim().S.pet; P.post = [b[2], b[3]]; P.act = null; P.calm = 0; document.getElementById('ui')?.remove(); }, at.best);
  await page.addStyleTag({ content: 'body > :not(canvas) { display: none !important }' });
  const shots = [];
  for (let i = 0; i < n; i++) {
    await page.evaluate((s) => { window.__settle(Math.round(s * 20), 50); window.__cam(); window.__step(16); window.__step(16); }, +opt('every', 4));
    shots.push((await page.screenshot({ type: 'jpeg', quality: 92 })).toString('base64'));
    console.log(await page.evaluate(() => { const hv = window.__hv, P = hv.sim().S.pet, T = hv.renderer.treads; return { at: [P.x.toFixed(1), P.y.toFixed(1)], act: P.act?.id, flowers: T?.flowers.length }; }));
  }
  const cols = n > 3 ? 2 : n;
  await page.setViewportSize({ width: w * cols, height: h * Math.ceil(n / cols) });
  await page.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(${cols},${w}px)">${shots.map((s) => `<img src="data:image/jpeg;base64,${s}" style="display:block">`).join('')}`);
  writeFileSync(`shots/tread-${opt('tag', who + (al > 0 ? '-kind' : al < 0 ? '-cruel' : ''))}.jpg`, await page.screenshot({ type: 'jpeg', quality: 90 }));
} finally {
  await finish();
}
