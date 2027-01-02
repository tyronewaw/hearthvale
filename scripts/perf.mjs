// Performance probe: draw calls and triangles at three zooms on each quality tier, for a grown
// village, and what the triangles are spent on. The clock is stepped by hand and few frames are
// drawn, because software GL says nothing useful about real frame times.
// Usage: node scripts/perf.mjs [--tier high|medium|low] [--parts] [--seed 42] [--small] [--save crowd.json]
//   With --save, a big village (SAVE=/tmp/crowd.json DAYS=14 npm run balance), against a budget of its own.
// The village is at prayer and dearly loved, the most there is to draw.
import { openStage } from './stage.mjs';

const argv = process.argv.slice(2), only = argv.includes('--tier') ? [argv[argv.indexOf('--tier') + 1]] : ['high', 'medium', 'low'], parts = argv.includes('--parts'), seed = argv.includes('--seed') ? argv[argv.indexOf('--seed') + 1] : 42, small = argv.includes('--small') ? '&n=128' : '', save = argv.includes('--save') ? argv[argv.indexOf('--save') + 1] : null;
/** The most a tier may use at any zoom: [draw calls, thousand triangles]. */
const BUDGET = save ? { high: [288, 4550], medium: [215, 3200], low: [185, 2470] } : { high: [250, 1950], medium: [188, 1300], low: [153, 1100] }; // (medium rose by 8 calls and 100k, low by 8 calls, a big village on high by 8, when a Well, a Spike and the Baths joined the village measured here)
/** What the god hand may add to that, and what a full armful of trees may add on top. */
const HAND = [8, 50], ARMFUL = [16, 80];
// a wide planet has more of itself in view, so more draw calls; hardly more triangles
const WIDE = { high: [45, 0], medium: [90, 0], low: [115, 0] };
let over = false;
await Promise.all(only.map(async (q) => {
  const { page, finish } = await openStage({ save, query: `&seed=${seed}&q=${q}${small}` });
  try {
    // the hand is only there once the loading screen has gone
    await page.evaluate(() => window.__settle(3));
    await page.waitForFunction(() => document.elementFromPoint(640, 420)?.id === 'cv', null, { polling: 100 });
    await page.mouse.move(640, 420);
    const rows = await page.evaluate(({ parts, big }) => {
      const hv = window.__hv, S = hv.sim().S, r = hv.rig, out = [];
      hv.ff(big ? 20 : 150 * 6);
      // a Well, a Spike and the Baths with people in them (a god has the Baths or the Pit, never both at work)
      S.nature = 0.8; S.tier = 1; S.wood = 300;
      for (const k of ['well', 'spike', 'baths']) {
        let built = false;
        for (let d = 3; d < 16 && !built; d++) for (let a = 0; a < 40 && !built; a++) built = hv.sim().build(k, (Math.round(S.start[0] + Math.cos(a * 0.157) * d) + hv.N) % hv.N, (Math.round(S.start[1] + Math.sin(a * 0.157) * d) + hv.N) % hv.N);
        const s = S.structs.find((s) => s.k === k);
        if (s) s.prog = 1; else if (!big) throw new Error(`nowhere to put the ${k}`);
      }
      // everyone who can be spared at prayer, with all the light that rises from them
      window.__hv.setTime(Math.floor(S.t / 150) * 150 + 0.3 * 150);
      S.fest = 0;
      hv.sim().callToPrayer(2);
      hv.ff(25);
      // and dearly loved: crowns on their heads, flowers in the grass, sunbeams and motes
      for (const v of S.vills) if (!v.tribe) { v.bel = 95; v.lean = 1; }
      // somebody has a last wish, and there are graves that had one
      const w = S.vills.find((v) => !v.tribe && v.home && !v.in && v.type !== 'worker');
      if (w) w.wish = { k: 'dance', t: S.t, at: [w.x, w.y] };
      for (const [i, got] of ['kept', 'late', 'cruel'].entries()) S.graves.push({ id: 990001 + i, x: S.start[0] + 3 + i, y: S.start[1] + 4, t: S.t - 100, sex: 0, age: 80, kids: 2, tribe: 0, wish: { k: 'sea', got } });
      for (let y = -16; y <= 16; y++) for (let x = -16; x <= 16; x++) S.land[((S.start[1] + y + hv.N) % hv.N) * hv.N + ((S.start[0] + x + hv.N) % hv.N)] = 90;
      hv.sim().emit({ k: 'land' });
      window.__hv.setTime(Math.floor(S.t / 150) * 150 + 0.45 * 150);
      // (once unmeasured, so that far buildings have already changed to their light models)
      r.fx = S.start[0]; r.fz = S.start[1]; r.zoom = 0.2; r.apply();
      window.__settle(20);
      window.__step(16);
      // at three zooms with an empty hand, then with an armful of every kind of tree
      // (and last a raid: after dark, when nobody prays, with torches and full baskets round the store)
      for (const [zoom, load, raid] of [[0.2], [0.45], [1], ...(hv.N > 128 ? [[r.top]] : []), [0.2, 24], [1, 24], [0.2, 0, true], [0.45, 0, true]]) {
        if (raid && !S.vills.some((v) => v.id >= 990100)) {
          hv.sim().callToPrayer(0);
          hv.setTime(Math.floor(S.t / 150) * 150 + 0.9 * 150);
          hv.ff(10);
          const red = S.vills.find((v) => v.tribe === 1);
          if (red) for (let i = 0; i < 8; i++) { const x = S.start[0] + 2 + (i % 4) * 0.5, y = S.start[1] + 2 + (i >> 2) * 0.6; S.vills.push({ ...red, id: 990100 + i, type: 'settler', home: null, in: false, x, y, px: x, py: y, tx: x, ty: y, trip: { why: 'raid', st: i < 6 ? 'stay' : 'home', way: [[x, y + 9]], leg: 0, t: -60, got: i < 6 ? 0 : 9, off: 0 } }); }
        }
        S.held = load ? { k: 'tree', tree: 1, more: Array.from({ length: load - 1 }, (_, i) => ({ v: 1 + ((i + 1) % 4) })) } : null;
        r.fx = S.start[0]; r.fz = S.start[1]; r.zoom = zoom; r.apply();
        window.__settle(20);
        window.__step(16);
        if (!hv.renderer.hand.root.visible || (load && hv.renderer.whirl.pieces.length !== load)) throw new Error('the hand, or what it holds, is not on screen');
        const i = hv.info(), row = { zoom, load, raid, wide: hv.N > 128, calls: i.calls, tris: i.triangles };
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
      return { out, pop: S.popNow, praying: S.praying };
    }, { parts, big: !!save });
    for (const w of rows.out) {
      const most = BUDGET[q].map((b, i) => b + HAND[i] + (w.wide ? WIDE[q][i] : 0) + (w.load ? ARMFUL[i] : 0)), bad = w.calls > most[0] || w.tris / 1000 > most[1];
      over ||= bad;
      console.log(`${q} zoom ${w.zoom.toFixed(2)}${w.load ? `, ${w.load} trees in hand` : ''}${w.raid ? ', a raid at night' : ''}: ${w.calls} calls, ${(w.tris / 1000).toFixed(0)}k triangles${bad ? '  OVER BUDGET ' + most.join(' / ') + 'k' : ''}${w.by ? '\n   ' + w.by : ''}`);
    }
    console.log(`  ${q}: ${rows.pop} villagers, ${rows.praying} praying`);
  } finally {
    await finish();
  }
}));
process.exitCode = over ? 1 : 0;
