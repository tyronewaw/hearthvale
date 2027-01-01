// Close looks at the god pet, with the clock stepped by hand: a contact sheet of poses into shots/pet-<name>.jpg.
// Usage: npm run petlook -- monkey1 [monkey2 …] [--act idle,walk,eat@1.2] [--view front,side,back,face,head,mug,profile,other,hand,palm,foot] [--size 480] [--seq 8] [--al 1|-1] [--body 1,0:0,1]
//   Besides what it does in the game: walk, run, joy, hurt, and going from one to another: turn, stop, go, round.
//   act@t is the pose t seconds into the act; --seq N draws N frames in a row of each act, for judging motion.
import { writeFileSync } from 'node:fs';
import { openStage } from './stage.mjs';

const argv = process.argv.slice(2), opt = (k, d) => (argv.includes('--' + k) ? argv[argv.indexOf('--' + k) + 1] : d);
const names = argv.filter((a, i) => !a.startsWith('--') && (!argv[i - 1]?.startsWith('--') || argv[i - 1] === '--calm'));
const s = +opt('size', 480), acts = opt('act', 'idle').split(','), views = opt('view', 'front,side,back,face').split(','), seq = +opt('seq', 0), al = +opt('al', 0), gap = +opt('gap', 100), tod = +opt('tod', 0.4);
// how it was raised: --body fat,brawn (each -1 to 1), or several to compare, a row each: --body 0,0:1,0:-1,0:0,1
const bodies = opt('body', '0,0').split(':').map((b) => b.split(',').map(Number));
const { page, finish } = await openStage({ width: s, height: s, query: '&seed=42&q=' + opt('q', 'high') });
try {
  await page.evaluate(() => {
    const hv = window.__hv, sim = hv.sim(), S = sim.S;
    sim.tick = () => {};
    const gone = [];
    for (let j = -9; j <= 14; j++) for (let i = -9; i <= 9; i++) { const k = ((S.start[1] + 5 + j + window.__hv.N) % window.__hv.N) * window.__hv.N + ((S.start[0] + i + window.__hv.N) % window.__hv.N); if (S.tree[k]) { S.tree[k] = 0; gone.push(k); } }
    sim.emit({ k: 'flora', tiles: gone });
    window.__plain = () => {
      // a level field to walk across
      const tiles = [], at = (x, y) => ((y + window.__hv.N) % window.__hv.N) * window.__hv.N + ((x + window.__hv.N) % window.__hv.N), h = S.h[at(...S.start)];
      for (let j = 3; j <= 30; j++) for (let i = -11; i <= 11; i++) { const k = at(S.start[0] + i, S.start[1] + j); S.h[k] = h; S.tree[k] = 0; tiles.push(k); }
      sim.emit({ k: 'terrain', tiles }); sim.emit({ k: 'flora', tiles });
    };
    /** Little journeys, to see one movement become the next: where it is, which way it means to face and whether it walks, t seconds in. */
    const TRIPS = {
      turn: (t) => [0, 0, t > 0.2 ? 2.1 : 0, false],
      stop: (t) => [0, Math.min(t, 0.8) * 0.95, 0, t < 0.8],
      go: (t) => { const u = Math.max(0, t - 0.2); return [Math.sin(2) * u * 0.95, Math.cos(2) * u * 0.95, u ? 2 : 0, u > 0]; },
      round: (t) => [1.6 - 1.6 * Math.cos(t * 0.6), 1.6 * Math.sin(t * 0.6), t * 0.6, true],
    };
    window.__pose = async ({ kind, stage, act, at, view, al, tod, calm, first, gap, body }) => {
      const [sx, sy] = S.start, r = hv.rig, R = hv.renderer;
      if (act === 'walk' || act === 'run' || TRIPS[act]) window.__plain();
      if (TRIPS[act] && first) {
        const upd = R.pet.update, k = [1, 1.9, 3][stage];
        let t = 0, was = null;
        R.pet.update = function (S2, fx, fz, time, ...rest) {
          const P = S.pet;
          t += Math.min(0.1, time - (was ?? time)); was = time;
          const [x, y, a, mv] = TRIPS[act](window.__trip ? t : ((t = 0), 0));
          P.x = P.px = sx + 0.5 + x * k; P.y = P.py = sy + 5.5 + y * k; P.face = Math.PI / 2 - a; P.mv = mv;
          return upd.call(this, S2, fx, fz, time, ...rest);
        };
      }
      if (first) {
        S.t = 150 * 3 + tod * 150;
        sim.choosePet(kind, kind, sx + 0.5, sy + 5.5);
        const P = S.pet;
        P.x = P.px = sx + 0.5; P.y = P.py = sy + 5.5; P.xp = [0, 91, 280][stage]; P.stage = stage; P.face = Math.PI / 2;
        P.need = { food: 100, energy: 100, fun: 100 };
        if (al > 0) P.w.help = P.w.dance = 4; if (al < 0) P.w.mischief = 5;
        R.pet.calm = calm; r.fx = P.x; r.fz = P.y; r.yaw = 0; r.zoom = 0; r.apply();
        window.__settle(60);
        for (let i = 0; i < 200 && !R.pet.ready(kind, stage); i++) await new Promise((f) => setTimeout(f, 50));
      }
      Object.assign(S.pet, { fat: body[0], brawn: body[1] });
      window.__hv.renderer.pet.felt = null; // (at once: in the game it takes a second or two to show)
      const P = S.pet, walk = act === 'walk' || act === 'run', cam = r.camera, top = R.pet.creature.rig.top * [1, 1.9, 3][stage];
      const upd = R.pet.update;
      if (window.__act !== act + at + stage + kind) { P.x = P.px = sx + 0.5; P.y = P.py = sy + 5.5; P.face = Math.PI / 2; } // each act starts from the same spot, facing us
      P.act = walk || TRIPS[act] || act === 'idle' || act === 'joy' || act === 'hurt' ? null : P.act?.id === act && window.__act === act + at + stage + kind ? P.act : { id: act, ph: 'do', t: 0, tx: P.x, ty: P.y }; // (the same act keeps its clock)
      if (window.__act !== act + at + stage + kind) { window.__act = act + at + stage + kind; window.__settle(1); if (act !== 'idle') window.__settle(Math.max(1, Math.round((at || 1) / 0.05)), 50); else window.__settle(12); }
      R.pet.touch.joy = act === 'joy' ? 1 : 0; R.pet.touch.hurt = act === 'hurt' ? 1 : 0;
      if (act === 'joy' || act === 'hurt') window.__settle(15);
      if (walk) {
        const v = act === 'run' ? 2.6 * [1, 1.9, 3][stage] : 0.95 * [1, 1.9, 3][stage];
        R.pet.update = function (S2, fx, fz, time, alpha, ...rest) {
          const dt = Math.min(0.1, time - (this.pt ?? time)); this.pt = time;
          P.y += v * dt; P.py = P.y; P.face = Math.PI / 2; P.mv = true;
          return upd.call(this, S2, fx, fz, time, alpha, ...rest);
        };
        window.__settle(gap ? 1 : 14, gap || 50);
      } else P.mv = false;
      window.__trip = true;
      const apply = r.apply, place = () => {
        const g = R.pet.centre.y - top * (act === 'sleep' ? 0.18 : 0.5), a = { front: 0.5, side: 1.5, back: 2.7, face: 0.32, head: 0, mug: 0.25, profile: 1.25, other: -0.7 }[view], mug = view === 'mug' || view === 'profile', face = view === 'face' || view === 'head' || mug;
        const { x, z } = R.pet.centre; // (where it is drawn: it may stand across the seam from where the sim says)
        const near = { hand: 'handL', foot: 'footL', palm: 'handL' }[view];
        if (near) {
          const h = R.pet.creature.bone[near].getWorldPosition(new (R.pet.headAt.constructor)()), d = top * 0.55, b = { hand: 0.7, foot: 0.5, palm: -0.9 }[view];
          cam.position.set(h.x + Math.sin(b) * d, h.y + top * (view === 'foot' ? 0.3 : 0.05), h.z + Math.cos(b) * d); cam.lookAt(h.x, h.y - top * (view === 'foot' ? -0.02 : 0.05), h.z + (view === 'foot' ? top * 0.05 : 0));
        } else if (face) {
          const h = R.pet.headAt, d = mug ? R.pet.creature.rig.head * [1, 1.9, 3][stage] * 0.44 : top * 0.72;
          cam.position.set(h.x + Math.sin(a) * d, h.y + (mug ? d * 0.12 : top * 0.08), h.z + Math.cos(a) * d); cam.lookAt(h.x, h.y + (mug ? 0 : top * 0.03), h.z);
        } else { const d = top * 2.15; cam.position.set(x + Math.sin(a) * d, g + top * 0.85, z + Math.cos(a) * d); cam.lookAt(x, g + top * (act === 'trick' ? 0.6 : 0.48), z); }
        R.particles.points && 0; cam.near = 0.05; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      };
      const ru = r.update; r.apply = place; r.update = place;
      window.__step(16);
      r.apply = apply; delete r.update; void ru;
      if (walk) { delete R.pet.update; }
      return document.getElementById('cv').toDataURL('image/jpeg', 0.92);
    };
    window.__sheet = async (rows, s) => {
      const out = document.createElement('canvas'), o = out.getContext('2d');
      out.width = s * Math.max(...rows.map((r) => r.length)); out.height = s * rows.length;
      for (let j = 0; j < rows.length; j++) for (let i = 0; i < rows[j].length; i++) { const im = new Image(); im.src = rows[j][i]; await im.decode(); o.drawImage(im, i * s, j * s, s, s); }
      return out.toDataURL('image/jpeg', 0.9).split(',')[1];
    };
  });
  for (const n of names) {
    const kind = n.slice(0, -1), stage = +n.slice(-1), rows = [];
    let first = true;
    for (const body of bodies) for (const a of acts) {
      const [act, at] = a.split('@'), row = [];
      for (const view of views)
        for (let k = 0; k < Math.max(1, seq); k++) {
          const step = k && (act === 'walk' || act === 'run') ? gap : 0; // a walk steps while it walks
          if (k && !step) await page.evaluate((ms) => window.__settle(Math.ceil(ms / 34), ms / Math.ceil(ms / 34)), gap);
          row.push(await page.evaluate((o) => window.__pose(o), { kind, stage, act, at: +at || 0, view, al, tod, calm: argv.includes('--calm'), first, gap: step, body }));
          first = false;
        }
      rows.push(row);
    }
    writeFileSync(`shots/pet-${n}.jpg`, Buffer.from(await page.evaluate(([r, s]) => window.__sheet(r, s), [rows, s]), 'base64'));
    console.log(`wrote shots/pet-${n}.jpg`);
  }
} finally {
  await finish();
}
