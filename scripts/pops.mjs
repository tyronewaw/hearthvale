// Finds things that pop: glides the camera over a wood in small even steps with the wind and the clock stopped, and measures how much each frame
// differs from the last. A smooth glide changes about as much every frame; a frame that changes far more than its neighbours is something popping.
// Usage: npm run pops -- [--zoom 0.25] [--step 0.12] [--frames 60] [--yaw 0.7] [--q high] [--turn 0.004] [--film x] [--land 95]      (--land: how the land feels about you, -100 to 100; --film saves the frames as shots/pops-x-*.jpg)
import { writeFileSync } from 'node:fs';
import { openStage } from './stage.mjs';

const argv = process.argv.slice(2), o = {};
for (let i = 0; i < argv.length; i++) if (argv[i].startsWith('--')) o[argv[i].slice(2)] = argv[++i];
const { page, finish } = await openStage({ width: 800, height: 500, query: `&seed=42&q=${o.q ?? 'high'}` });
try {
  const res = await page.evaluate(async (o) => {
    const hv = window.__hv, sim = hv.sim(), S = sim.S, r = hv.rig, N = hv.N;
    hv.setTime(150 * 3.42);
    sim.tick = () => {};
    for (const e of document.querySelectorAll('body > *:not(canvas)')) e.style.visibility = 'hidden';
    // the thickest leafy wood near home
    let b = -1e9, x = 0, y = 0;
    for (let j = -30; j <= 30; j++) for (let i = -30; i <= 30; i++) { let n = -Math.hypot(i, j) * 0.12; for (let k = 0; k < 25; k++) n += S.tree[((S.start[1] + j + (k % 5) - 2 + N) % N) * N + ((S.start[0] + i + ((k / 5) | 0) - 2 + N) % N)] > 0; if (n > b) { b = n; x = S.start[0] + i; y = S.start[1] + j; } }
    if (o.land) { S.land.fill(o.land); sim.emit({ k: 'land' }); }
    r.zoom = o.zoom; r.yaw = o.yaw; r.fx = x; r.fz = y; r.apply();
    window.__settle(40, 50);
    const c = document.getElementById('cv'), k = document.createElement('canvas'), out = [], shots = [];
    k.width = 800; k.height = 500;
    const g = k.getContext('2d', { willReadFrequently: true });
    let was = null, seen = false;
    for (let i = 0; i < o.frames; i++) {
      r.fx = (x - Math.sin(o.yaw) * o.step * i + N) % N; r.fz = (y - Math.cos(o.yaw) * o.step * i + N) % N; r.yaw = o.yaw + o.turn * i; r.apply();
      window.__step(0.001); // (no time passes, so only the camera moves)
      g.drawImage(c, 0, 0, 800, 500);
      const d = g.getImageData(0, 0, 800, 500).data;
      seen ||= d.some((v, j) => j % 4 < 3 && v > 40);
      if (was) { let big = 0; for (let j = 1; j < d.length; j += 4) if (Math.abs(d[j] - was[j]) > 36) big++; out.push(big); }
      was = d;
      if (o.film) shots.push(c.toDataURL('image/jpeg', 0.9));
    }
    if (!seen) throw new Error('the picture is black: nothing was drawn, so nothing was checked');
    return { out, shots };
  }, { zoom: Number(o.zoom ?? 0.25), yaw: Number(o.yaw ?? 0.7), step: Number(o.step ?? 0.12), frames: Number(o.frames ?? 60), turn: Number(o.turn ?? 0), film: !!o.film, land: Number(o.land ?? 0) });
  res.shots.forEach((s, i) => writeFileSync(`shots/pops-${o.film}-${String(i).padStart(3, '0')}.jpg`, Buffer.from(s.split(',')[1], 'base64')));
  const near = (i) => { const l = res.out.slice(Math.max(0, i - 6), i + 7).sort((a, b) => a - b); return l[l.length >> 1]; };
  const pops = res.out.map((v, i) => ({ frame: i + 1, extra: v - near(i) })).filter((p) => p.extra > near(p.frame - 1) * 0.12 + 200);
  console.log(`pixels changed a frame: ${res.out.join(' ')}`);
  console.log(`${pops.length} frames popped${pops.length ? ': ' + pops.map((p) => `#${p.frame} (+${p.extra})`).join(', ') : ''}`);
} finally { await finish(); }
