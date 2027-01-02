// Looks for broken pixels: sums a real graphics card answers with "not a number", which the glow turns into sparks that cling to faces.
// Software GL hides them, so this makes every such sum come out infinite (strict.mjs) and counts them in the picture before the glow.
// Usage: npm run sparks -- [creature or view …] [--q high|medium] [--fn pow]   (low has no glow, so nothing to spark)
//   creatures: sheep0 … chicken2   views: near mid far globe sea festival prayer spring spines loved glimmer feared well spike baths pit wish raid raft   (all of them if none is named; three at a time)
//   The hand, blessings and the rest of play: npm run playlook -- hand miracles --strict
import { spawn } from 'node:child_process';
import { openStage } from './stage.mjs';
import { strict } from './strict.mjs';

const CREATURES = ['sheep', 'monkey', 'chicken'].flatMap((k) => [0, 1, 2].map((s) => k + s)), VIEWS = ['near', 'mid', 'far', 'globe', 'sea', 'festival', 'prayer', 'spring', 'spines', 'loved', 'glimmer', 'feared', 'well', 'spike', 'baths', 'pit', 'wish', 'raid', 'raft'];
const argv = process.argv.slice(2), opts = {}, names = [];
for (let i = 0; i < argv.length; i++) argv[i].startsWith('--') ? (opts[argv[i].slice(2)] = argv[++i]) : names.push(argv[i]);
const jobs = names.length ? names : [...CREATURES, ...VIEWS];
if (opts.q === 'low') throw new Error('the low tier has no glow pass, so there is nothing to count: use --q medium');
const unknown = jobs.filter((n) => !CREATURES.includes(n) && !VIEWS.includes(n));
if (unknown.length) throw new Error(`no such creature or view: ${unknown.join(', ')}`);

if (jobs.length > 1) {
  // each in a browser of its own, so that one slow one doesn't hold up the rest
  let failed = 0;
  const extra = Object.entries(opts).flatMap(([k, v]) => [`--${k}`, v]);
  await Promise.all([0, 1, 2].map(async () => {
    for (let n; (n = jobs.shift());) {
      failed += await new Promise((r) => spawn(process.execPath, [process.argv[1], n, ...extra], { stdio: 'inherit' }).on('exit', (c) => r(c ? 1 : 0)));
    }
  }));
  process.exit(failed ? 1 : 0);
}

const [name] = jobs;
const { page, errors, finish } = await openStage({ width: 480, height: 360, query: `&seed=42&q=${opts.q ?? 'high'}${opts.fn ? '&strict=' + opts.fn : ''}`, init: strict });
try {
  const seen = await page.evaluate(async ({ name, pet }) => {
    const hv = window.__hv, sim = hv.sim(), S = sim.S, R = hv.renderer, r = hv.rig, out = [], stage = +name.at(-1), kind = name.slice(0, -1);
    const day = (tod) => { S.t = (Math.floor(S.t / 150) + 1) * 150 + tod * 150; };
    const look = (x, z, zoom, yaw) => { r.fx = x; r.fz = z; r.zoom = zoom; r.yaw = yaw; r.apply(); };
    const note = (at) => { window.__step(33); const c = window.__count(); out.push({ when: at, ...c }); };
    if (pet) {
      sim.choosePet(kind, 'Pip', S.start[0] + 0.5, S.start[1] + 5.5);
      const P = S.pet;
      P.xp = [0, 91, 280][stage];
      P.stage = stage;
      sim.tick = () => {};
      look(P.x, P.y, 0, 0);
      window.__settle(20);
      for (let i = 0; i < 400 && !R.pet.ready(kind, stage); i++) await new Promise((f) => setTimeout(f, 50));
      for (const tod of [0.4, 0.93]) for (let i = 0; i < 4; i++) {
        day(tod);
        look(P.x, P.y, [0, 0.05, 0.15, 0.02][i], i * 1.5);
        window.__settle(3);
        note(`${tod} ${i}`);
      }
      return out;
    }
    hv.setTime(45);
    hv.ff(300);
    S.wood = 200; S.food = 300;
    hv.ff(240);
    if (name === 'festival') { S.belief = 1e4; S.faith = 1e4; sim.useTool('fest', S.start[0], S.start[1]); hv.ff(2); }
    if (name === 'prayer') {
      // half of them in love, half in dread
      for (const v of S.vills) if (!v.tribe) (v.lean = v.id % 2 ? 0.9 : -0.9), (v.bel = 80);
      day(0.32); S.fest = 0; S.faith = 20;
      sim.callToPrayer(2);
      hv.ff(16);
    }
    // land and homes that love you, by day and by night, and land that fears you
    if (name === 'loved' || name === 'glimmer' || name === 'feared') {
      const lean = name === 'feared' ? -1 : 1;
      for (const v of S.vills) if (!v.tribe) { v.bel = 98; v.lean = lean; }
      S.land.fill(95 * lean); hv.sim().emit({ k: 'land' });
      if (name === 'glimmer') hv.setTime((Math.floor(S.t / 150) + 1.92) * 150);
    }
    // the Hearth of a kind god and of a cruel one, with all that comes up round it
    if (name === 'spring' || name === 'spines') { S.nature = name === 'spring' ? 1 : -1; R.buildings.of = null; }
    const v = S.vills.find((v) => !v.tribe && !v.in) ?? S.vills[0], [sx, sy] = S.start;
    // one of the four that comfort or frighten, built, with its god's gift open
    let at = [sx, sy];
    if (name === 'wish') { // somebody asking, and three graves: lit, dark and torn
      hv.setTime(150 * (Math.floor(S.t / 150) + 1.9));
      v.wish = { k: 'kin', t: S.t, at: [v.x, v.y] };
      S.graves = ['kept', 'late', 'cruel'].map((got, i) => ({ id: 900 + i, x: v.x + 0.9 + i * 0.5, y: v.y + 0.7, t: S.t - 100, sex: 0, age: 80, kids: 2, tribe: 0, wish: { k: 'sea', got } }));
    }
    if (name === 'raid' || name === 'raft') { // raiders close to, with torches, full baskets and painted faces; on land, and out at sea with a lamp
      sim.tick = () => {};
      if (name === 'raft') find: for (let r = 6; r < 90; r++) for (let a = 0; a < 40; a++) { const X = (Math.round(sx + Math.cos(a / 6.3) * r) + hv.N) % hv.N, Y = (Math.round(sy + Math.sin(a / 6.3) * r) + hv.N) % hv.N; let sea = true; for (let i = -3; i <= 4; i++) for (let j = -3; j <= 4; j++) if (S.h[((Y + j + hv.N) % hv.N) * hv.N + ((X + i + hv.N) % hv.N)] > 0) sea = false; if (sea) { at = [X + 0.5, Y + 0.5]; break find; } }
      else at = [sx + 0.5, sy + 4.5];
      for (let i = 0; i < 6; i++) { const X = at[0] - 1 + (i % 3) * (name === 'raft' ? 1.6 : 0.7), Y = at[1] + (i > 2 ? 1.1 : 0), got = i % 3 === 1 ? 9 : 0; S.vills.push({ ...v, tribe: 1, id: 990100 + i, type: 'settler', home: null, job: null, in: false, x: X, y: Y, px: X, py: Y, tx: X, ty: Y, face: 0.4 + i, mv: name === 'raft' || i < 4, call: undefined, trip: { why: 'raid', st: got ? 'home' : 'go', way: [[sx, sy]], leg: 0, t: 0, got, off: 0, ...(name === 'raft' && { raft: true }) } }); }
    }
    if (['well', 'spike', 'baths', 'pit'].includes(name)) {
      S.nature = name === 'pit' ? -0.8 : 0.8; S.tier = Math.sign(S.nature); R.buildings.of = null;
      for (let r = 3, built = false; r < 14 && !built; r++) for (let a = 0; a < 40 && !built; a++) built = sim.build(name, (Math.round(sx + Math.cos(a * 0.157) * r) + hv.N) % hv.N, (Math.round(sy + Math.sin(a * 0.157) * r) + hv.N) % hv.N);
      const s = S.structs.find((s) => s.k === name);
      if (!s) throw new Error('nowhere to put the ' + name);
      s.prog = 1; at = [s.x + s.sz / 2, s.y + s.sz / 2];
      if (name === 'pit') sim.emit({ k: 'pit', id: s.id, x: at[0], y: at[1], out: false });
    }
    const [x, z, zoom] = { near: [v.x, v.y, 0], mid: [sx, sy, 0.18], far: [sx, sy, 0.6], globe: [sx, sy, 1], sea: [sx, sy + 14, 0.1], festival: [sx, sy, 0.1], prayer: [sx, sy, 0.08], spring: [sx + 1, sy + 1, 0], spines: [sx + 1, sy + 1, 0], loved: [v.x, v.y, 0.04], glimmer: [sx, sy, 0.06], feared: [v.x, v.y, 0.04], wish: [v.x + 0.6, v.y + 0.4, 0] }[name] ?? [...at, 0];
    window.__settle(20);
    for (const tod of [0.35, 0.77, 0.93]) for (const yaw of [0.4, 2.6]) {
      if (name !== 'festival') day(tod); else S.t = Math.floor(S.t / 150) * 150 + tod * 150;
      look(x, z, zoom, yaw);
      window.__settle(6);
      note(`${tod} ${yaw}`);
    }
    return out;
  }, { name, pet: CREATURES.includes(name) });
  const bad = seen.filter((s) => s.bad);
  console.log(`${name}: ${bad.length ? bad.map((s) => `${s.bad} broken at ${s.when} (${JSON.stringify(s.at)})`).join('; ') : `none broken in ${seen.length} pictures`}`);
  if (bad.length) errors.push(`${name}: ${bad.reduce((n, s) => n + s.bad, 0)} broken pixels`);
} finally {
  await finish();
}
