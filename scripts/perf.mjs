// Performance probe: draw calls and triangles at three zooms on each quality tier, for a grown
// village, and what the triangles are spent on. The clock is stepped by hand and few frames are
// drawn, because software GL says nothing useful about real frame times.
// Usage: node scripts/perf.mjs [--tier high|medium|low] [--parts] [--save crowd.json]
//   With --save, a big village (SAVE=/tmp/crowd.json DAYS=14 npm run balance), against a budget of its own.
import { openStage } from './stage.mjs';

const argv = process.argv.slice(2), only = argv.includes('--tier') ? [argv[argv.indexOf('--tier') + 1]] : ['high', 'medium', 'low'], parts = argv.includes('--parts'), save = argv.includes('--save') ? argv[argv.indexOf('--save') + 1] : null;
/** The most a tier may use at any zoom: [draw calls, thousand triangles]. */
const BUDGET = save ? { high: [290, 4300], medium: [215, 2850], low: [185, 2200] } : { high: [250, 1950], medium: [180, 1200], low: [145, 1100] };
let over = false;
await Promise.all(only.map(async (q) => {
  const { page, finish } = await openStage({ save, query: `&seed=42&q=${q}`, port: 4300 + ['high', 'medium', 'low'].indexOf(q) });
  try {
    const rows = await page.evaluate(({ parts, big }) => {
      const hv = window.__hv, S = hv.sim().S, r = hv.rig, out = [];
      hv.ff(big ? 20 : 150 * 6);
      window.__hv.setTime(Math.floor(S.t / 150) * 150 + 0.45 * 150);
      for (const zoom of [0.2, 0.45, 1]) {
        r.fx = S.start[0]; r.fz = S.start[1]; r.zoom = zoom; r.apply();
        window.__settle(20);
        window.__step(16);
        const i = hv.info(), row = { zoom, calls: i.calls, tris: i.triangles };
        if (parts) {
          const by = {};
          hv.renderer.scene.traverseVisible((o) => {
            if (!o.geometry) return;
            const n = ((o.geometry.index ?? o.geometry.attributes.position).count / 3) * (o.isInstancedMesh ? o.count : o.geometry.instanceCount && Number.isFinite(o.geometry.instanceCount) ? o.geometry.instanceCount : 1);
            const owner = Object.entries(hv.renderer).find(([, v]) => v && typeof v === 'object' && (v === o || v.group === o.parent || JSONish(v, o)))?.[0] ?? 'other';
            const k = owner + (o.castShadow ? ' (casts)' : '');
            by[k] = (by[k] ?? 0) + n;
          });
          row.by = Object.entries(by).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${(n / 1000).toFixed(0)}k`).join(', ');
        }
        out.push(row);
      }
      function JSONish(v, o, d = 0) {
        if (d > 3 || !v || typeof v !== 'object' || ArrayBuffer.isView(v)) return false;
        if (v === o) return true;
        if (v.isObject3D || v.isMaterial || v.isBufferGeometry || v.isTexture) return false;
        for (const x of v instanceof Map ? v.values() : Object.values(v)) if (x && typeof x === 'object' && JSONish(x, o, d + 1)) return true;
        return false;
      }
      return { out, pop: S.popNow };
    }, { parts, big: !!save });
    for (const w of rows.out) {
      const bad = w.calls > BUDGET[q][0] || w.tris / 1000 > BUDGET[q][1];
      over ||= bad;
      console.log(`${q} zoom ${w.zoom}: ${w.calls} calls, ${(w.tris / 1000).toFixed(0)}k triangles${bad ? '  OVER BUDGET ' + BUDGET[q].join(' / ') + 'k' : ''}${w.by ? '\n   ' + w.by : ''}`);
    }
    console.log(`  ${q}: ${rows.pop} villagers`);
  } finally {
    await finish();
  }
}));
process.exitCode = over ? 1 : 0;
