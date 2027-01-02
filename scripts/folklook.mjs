// Close looks at the villagers, with the clock stepped by hand: a contact sheet into shots/folk-<tag>.jpg.
// Usage: npm run folklook -- man woman:ab:priest child@walk … [--view front,side,back,face,mug] [--act stand] [--size 420x640] [--tag x]
//   name = body, then optionally :what they wear (letters a/b outfit, c/d hair, e beard, f wrap, g trinket), :trade, @act, /skin,hair,dye,sash
//   views r0 … r359 and l0 … l359 go round the right or left hand (degrees from straight ahead, towards their left); --at 0.2,0.6 stops the act there
//   --seq N draws N frames in a row of one view (for judging motion), --gap ms between them; --level 0..3 forces a level of detail
//   --soul 0.45,0,-0.4 is how each of them feels about you (round and round the list): bright and crowned, bleached or sooty
//   --far 3 stands back by that much, --tod 0.42, --grass, --red, --war (paint across the eyes), --q high
import { writeFileSync } from 'node:fs';
import { openStage } from './stage.mjs';

const argv = process.argv.slice(2), flags = ['--grass', '--red', '--war'], opt = (k, d) => (argv.includes('--' + k) ? argv[argv.indexOf('--' + k) + 1] : d);
const names = argv.filter((a, i) => !a.startsWith('--') && (!argv[i - 1]?.startsWith('--') || flags.includes(argv[i - 1])));
const [w, h] = opt('size', '420x640').split('x').map(Number), views = opt('view', 'front,side,back,face').split(','), seq = +opt('seq', 0), stops = opt('at', '').split(',').filter(Boolean).map(Number), gap = +opt('gap', 80), across = +opt('cols', 0), souls = opt('soul', '').split(',').filter(Boolean).map(Number);
const BODIES = ['man', 'woman', 'elder', 'granny', 'child'], TRADES = ['farmer', 'forester', 'fisher', 'builder', 'priest', 'planks'], WORN = { man: 'aceg', woman: 'acg', elder: 'ace', granny: 'acg', child: 'ac' };
const cast = names.map((n, i) => {
  const [, body, worn, trade, act, spec] = /^([a-z]+)(?::([a-g]*))?(?::([a-z]+))?(?:@([A-Za-z]+))?(?:\/([\d.,]+))?$/.exec(n), s = (spec ?? '').split(',').map(Number), old = body === 'elder' || body === 'granny';
  return { body: BODIES.indexOf(body), parts: [...(worn || WORN[body])].reduce((p, c) => p | (2 << 'abcdefg'.indexOf(c)), 0), trade: TRADES.indexOf(trade ?? ''), act: act ?? opt('act', 'stand'), skin: spec ? s[0] : [0, 1, 4, 2, 3, 5][i % 6], hair: s[1] ?? (old ? 5 : [1, 0, 3, 4, 2][i % 5]), dye: s[2] ?? i, ...(souls.length ? { soul: souls[i % souls.length] } : { war: argv.includes('--war'), sash: s[3] ?? TRADES.indexOf(trade ?? '') + 1 }) };
});
const { page, finish } = await openStage({ width: w, height: h, query: '&seed=42&q=' + opt('q', 'high') });
try {
  await page.evaluate(async ([cast, o]) => {
    const hv = window.__hv, sim = hv.sim(), S = sim.S, R = hv.renderer, V = R.villagers, N = hv.N, [sx, sy] = S.start, proto = S.vills[0];
    window.__hv.setTime(150 * (3 + o.tod));
    const flat = [], h0 = S.h[sy * N + sx], x0 = sx, y0 = sy + 7;
    for (let j = -5; j <= 6; j++) for (let i = -9; i <= 9; i++) { const k = ((y0 + j + N) % N) * N + ((x0 + i + N) % N); S.h[k] = h0; S.tree[k] = 0; S.rock[k] = 0; flat.push(k); }
    sim.emit({ k: 'terrain', tiles: flat }); sim.emit({ k: 'flora', tiles: flat });
    S.vills.length = 0;
    await V.ready;
    const trades = ['farmer', 'forester', 'fisher', 'builder', 'priest'];
    cast.forEach((c, i) => {
      const x = x0 + 0.5 + (i - (cast.length - 1) / 2) * 1.6, y = y0 + 0.5;
      S.vills.push({ ...proto, id: 101 + i, type: trades[c.trade] ? 'worker' : 'settler', role: trades[c.trade] ?? 'settler', job: null, home: null, x, y, px: x, py: y, tx: x, ty: y, think: 1e9, face: Math.PI / 2, st: '', mv: false, wave: 0, dizzy: 0, carry: 0, sheaf: c.act === 'haul' && c.trade === 0 ? 1 : 0, sk: 0, c: 0, grief: 0, bel: c.soul === undefined ? proto.bel : 35 + 65 * Math.abs(c.soul), lean: Math.sign(c.soul ?? 0), tribe: o.red ? 1 : 0 });
    });
    V.force = (v) => { const a = cast[v.id - 101]?.act; return a === 'run' ? 'walk' : a; };
    V.cast = (v) => { const { act, dye, trade, soul, ...c } = cast[v.id - 101]; void act; void soul; void trade; return c; };
    const gait = ['walk', 'haul', 'tote', 'staff', 'cradle', 'skip', 'run', 'lug', 'glad', 'creep', 'torch'];
    let march = 0;
    sim.tick = () => { for (const v of S.vills) { const c = cast[v.id - 101]; if (gait.includes(c.act)) { v.px = v.x; v.py = v.y; v.y += o.pace * 0.06 * (c.act === 'run' ? 2.2 : 1); v.mv = true; } } march++; };
    hv.rig.fx = x0 + 0.5; hv.rig.fz = y0 + 0.5; hv.rig.yaw = 0; hv.rig.zoom = 0; hv.rig.apply();
    if (!o.grass) for (const k of ['near', 'mesh', 'meshes', 'far']) { const g = R.grass?.[k]; for (const m of [g].flat()) if (m?.isObject3D) m.visible = false; }
    if (!o.grass && R.grass) R.grass.update = () => {};
    if (o.level >= 0 && V.folk) { const add = V.folk.add.bind(V.folk); V.folk.add = (m, f) => add(m, f, o.level); }
    window.__settle(30);
    window.__folk = (i, view, far) => {
      const r = hv.rig, cam = r.camera, d = V.drawn.find((q) => q.v.id === 101 + i), b = cast[i].body, tall = [1.05, 1.02, 1, 0.97, 0.76][b] * 0.6, headY = V.folk.heads[b].y * 0.6;
      const hand = /^([rl])(\d+)$/.exec(view);
      if (hand) {
        const L = V.acts.get(101 + i).live, st = L.bones, b = L.rig.b['mid1' + hand[1].toUpperCase()], q = V.acts.get(101 + i), yaw = q.yaw, size = 0.6, c = Math.cos(yaw), s = Math.sin(yaw), h = st.p[b];
        const X = d.p.x + (h.x * c + h.z * s) * size, Y = d.p.y - 0.3 + h.y * size, Z = d.p.z + (h.z * c - h.x * s) * size, t = yaw + (+hand[2] * Math.PI) / 180, D = 0.1 / Math.tan((10 * Math.PI) / 180) * far;
        r.apply = () => { cam.fov = 20; cam.near = 0.02; cam.position.set(X + Math.sin(t) * D, Y + D * 0.22, Z + Math.cos(t) * D); cam.lookAt(X, Y, Z); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); };
        r.update = r.apply;
        return;
      }
      const a = { front: 0.35, side: 1.45, back: 2.8, face: 0.3, mug: 0.25, head: 0, profile: 1.4, other: -0.7, hand: 1.1, foot: 0.5 }[view], close = { face: 0.62, mug: 0.4, head: 0.4, profile: 0.4 }[view];
      const { x, z } = d.p, y = d.p.y - 0.3, k = 1 / Math.tan((10 * Math.PI) / 180), dist = (close ? close * 0.5 * 0.6 * 1.05 : view === 'foot' || view === 'hand' ? 0.11 : tall * 0.62) * k * far;
      const at = close ? y + headY : view === 'foot' ? y + 0.05 : view === 'hand' ? y + 0.28 : y + tall * (cast[i].trade >= 0 ? 0.56 : 0.5);
      r.apply = () => { cam.fov = 20; cam.near = 0.05; cam.position.set(x + Math.sin(a) * dist, at + dist * (close ? 0.06 : 0.16), z + Math.cos(a) * dist); cam.lookAt(x, at, z); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); };
      r.update = r.apply;
    };
    window.__sheet = async (rows, w, h) => {
      const out = document.createElement('canvas'), c = out.getContext('2d');
      out.width = w * Math.max(...rows.map((r) => r.length)); out.height = h * rows.length;
      for (let j = 0; j < rows.length; j++) for (let i = 0; i < rows[j].length; i++) { const im = new Image(); im.src = rows[j][i]; await im.decode(); c.drawImage(im, i * w, j * h, w, h); }
      return out.toDataURL('image/jpeg', 0.92).split(',')[1];
    };
  }, [cast, { tod: +opt('tod', 0.42), grass: argv.includes('--grass'), red: argv.includes('--red'), pace: +opt('pace', 1.15), level: +opt('level', -1) }]);
  let rows = [];
  for (let i = 0; i < cast.length; i++) {
    const row = [];
    for (const v of views) for (let k = 0; k < Math.max(1, seq, stops.length); k++) {
      if (stops.length) await page.evaluate(([i, to]) => {
        // step the clock on to where in its loop the act should be
        window.__folk(i, 'front', 1); window.__settle(2, 1);
        const L = window.__hv.renderer.villagers.acts.get(101 + i).live;
        if (L.u === undefined) { const go = L.update; L.update = function (dt, clip, u, ...rest) { this.u = u - Math.floor(u); go.call(this, dt, clip, u, ...rest); }; window.__settle(1, 1); }
        for (let n = 0; n < 700; n++) { const was = (((to - L.u) % 1) + 1) % 1; if (was < 0.004) break; window.__settle(1, 16); if ((((to - L.u) % 1) + 1) % 1 > was) break; }
      }, [i, stops[k]]);
      if (k) await page.evaluate((ms) => window.__settle(Math.ceil(ms / 34), ms / Math.ceil(ms / 34)), gap);
      row.push(await page.evaluate(([i, v, far]) => {
        window.__folk(i, v, far); window.__settle(1, 1); window.__folk(i, v, far); window.__step(1);
        return document.getElementById('cv').toDataURL('image/jpeg', 0.93);
      }, [i, v, +opt('far', 1)]));
    }
    rows.push(row);
  }
  const wide = across || (views.length === 1 && !seq ? Math.min(rows.length, 4) : 0);
  if (wide) { const all = rows.flat(); rows = []; while (all.length) rows.push(all.splice(0, wide)); }
  const file = `shots/folk-${opt('tag', 'look')}.jpg`;
  writeFileSync(file, Buffer.from(await page.evaluate(([r, w, h]) => window.__sheet(r, w, h), [rows, w, h]), 'base64'));
  console.log('wrote ' + file);
} finally {
  await finish();
}
