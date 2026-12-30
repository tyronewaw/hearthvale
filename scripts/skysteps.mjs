// Step the clock through dusk, dawn or the moon's month over a beach, with the time held still, one picture a step.
// Usage: node scripts/skysteps.mjs <file prefix> <west|east> <yaw> <time,time,…> [day,day,…] [zoom]   (sunset: west 1.97; moonrise: east 4.31)
import { writeFileSync } from 'node:fs';
import { openStage } from './stage.mjs';
const [out, side, yaw, tods, day='4', zoom='0.05'] = process.argv.slice(2);
const { page, finish } = await openStage({ width: 800, height: 500 });
const list = tods.split(','), days = day.split(',');
const urls = await page.evaluate(({ side, yaw, list, days, zoom }) => {
  const hv = window.__hv, S = hv.sim().S, N = hv.N, r = hv.rig, X = side === 'west' ? -0.92 : 0.92, Z = 0.387, [hx, hy] = S.start;
  const at = (a, b) => S.h[((Math.round(b) + N) % N) * N + ((Math.round(a) + N) % N)];
  let best = -1e9, x = hx, y = hy;
  for (let i = -30; i <= 30; i++) for (let j = -30; j <= 30; j++) { if (at(hx + i, hy + j) !== 1) continue; let sea = 0; for (let k = 2; k < 30; k++) for (const e of [-4, 0, 4]) if (!at(hx + i + X * k - Z * e, hy + j + Z * k + X * e)) sea++; const v = sea - Math.hypot(i, j) * 0.4; if (v > best) { best = v; x = (hx + i + N) % N; y = (hy + j + N) % N; } }
  hv.sim().tick = () => {};
  for (const e of document.querySelectorAll('body > *:not(canvas)')) e.style.visibility = 'hidden';
  const o = [];
  for (const d of days) for (const t of list) {
    r.fx = x + 0.5; r.fz = y + 0.5; r.zoom = +zoom; r.yaw = +yaw; r.apply();
    S.t = (+d - 1 + +t) * 150; window.__settle(o.length ? 4 : 40, 50); window.__step(16);
    o.push(document.getElementById('cv').toDataURL('image/jpeg', 0.92));
  }
  return o;
}, { side, yaw, list, days, zoom });
urls.forEach((u, i) => writeFileSync(`${out}-${String(i).padStart(2,'0')}.jpg`, Buffer.from(u.split(',')[1], 'base64')));
await finish();
