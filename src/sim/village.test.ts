import { describe, expect, it } from 'vitest';
import { BALANCE } from './balance';
import { BMAX } from './defs';
import { plenty } from './fields';
import { bornAgo } from './people';
import { Sim, growthMultiplier, homeGrowth } from './sim';
import { calcCrops, destroyStruct, fields, footprint, land, levelFor, mkV, moveTo, newHome, placeStruct, popCount, rebuildMap, recheck, sizeOf, validSite } from './village';
import { emptyState } from './worldgen';
import { DAY, N, TICK, idx } from './world';

/** A sim on a perfectly flat planet at height h (nothing on it). */
function flatSim(h = 2): Sim {
  const S = emptyState(4);
  S.h.fill(h);
  const sim = new Sim(S);
  sim.drain();
  return sim;
}
const run = (sim: Sim, seconds: number) => {
  for (let i = 0; i < seconds / TICK; i++) sim.tick();
};

describe('losing a workplace', () => {
  it('sends a sleeping worker back to being a resident, so the morning still lets them out', () => {
    const sim = flatSim(), home = newHome(sim, 20, 20, 3, 0), farm = placeStruct(sim, 'farm', 26, 20, 1)!;
    const w = sim.S.vills.find((v) => v.home === home.id)!;
    Object.assign(w, { type: 'worker', role: 'farmer', job: farm.id, in: true });
    destroyStruct(sim, farm);
    expect([w.type, w.job, w.home]).toEqual(['resident', null, home.id]);
    const roamer = mkV(sim, 'worker', 30, 30, { job: farm.id });
    sim.S.vills.push(roamer);
    destroyStruct(sim, farm);
    expect(roamer.type).toBe('settler');
  });
});

describe('fields and levels', () => {
  it('counts the open flat 5×5 around a home', () => {
    const sim = flatSim();
    expect(fields(sim, 10, 10)).toBe(25);
    sim.S.tree[idx(11, 11)] = 1;
    expect(fields(sim, 10, 10)).toBe(24);
    placeStruct(sim, 'farm', 8, 12, 1); // 2×2: (8..9, 12..13), two of its tiles are in the 5×5
    expect(fields(sim, 10, 10)).toBe(22);
    sim.S.h[idx(12, 8)] = 3; // vertex (12,8) raised: tiles (11..12, 7..8) are no longer flat
    expect(fields(sim, 10, 10)).toBe(20);
  });

  it('wraps around the planet seam', () => {
    const sim = flatSim();
    expect(fields(sim, 0, 0)).toBe(25);
    sim.S.tree[idx(N - 1, N - 1)] = 1;
    expect(fields(sim, 0, 0)).toBe(24);
  });

  it('the land allows bigger homes at the prototype thresholds, with a tent for one before them', () => {
    expect([0, 1, 3, 4, 8, 9, 13, 14, 18, 19, 24, 25].map(levelFor)).toEqual([0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6]);
  });
});

describe('home growth', () => {
  it('is faster for bigger homes and near trees', () => {
    const sim = flatSim(), S = sim.S;
    S.food = plenty(S);
    S.t = DAY * 0.5; // spring
    const b = newHome(sim, 20, 20, BMAX[6]);
    const sm = growthMultiplier(S);
    const g0 = homeGrowth(S, b, sm);
    expect(g0).toBeCloseTo((BALANCE.growBase + BALANCE.growPerLevel * 5) * BALANCE.growSeason[0]!);
    b.tb = 1.3;
    expect(homeGrowth(S, b, sm)).toBeCloseTo(g0 * 1.3);
  });

  it('rain ×2.5, cheers ×1.5, festival ×2, and hunger slows it (nothing in the store, no children)', () => {
    const sim = flatSim(), S = sim.S;
    S.food = plenty(S);
    const b = newHome(sim, 1, 1, 1);
    const base = homeGrowth(S, b, growthMultiplier(S));
    S.rains.push({ x: N - 2, y: N - 2, t: 10 }); // within 5, across the seam
    expect(homeGrowth(S, b, growthMultiplier(S))).toBeCloseTo(base * 2.5);
    S.rains = [];
    S.cheers.push({ x: 3, y: 2, t: 10 });
    expect(homeGrowth(S, b, growthMultiplier(S))).toBeCloseTo(base * 1.5);
    S.cheers = [];
    S.fest = 10;
    expect(homeGrowth(S, b, growthMultiplier(S))).toBeCloseTo(base * 2);
    S.fest = 0;
    S.food = plenty(S) / 2;
    expect(homeGrowth(S, b, growthMultiplier(S))).toBeCloseTo(base * 0.5);
    S.food = 0;
    for (const v of S.vills) v.born = bornAgo(S, 10); // (children enough)
    expect(homeGrowth(S, b, growthMultiplier(S))).toBe(0);
  });

  it('with nothing in the store a village with hardly a child left still has a few, so it never dies out', () => {
    const sim = flatSim(), S = sim.S;
    newHome(sim, 20, 20, BMAX[5]);
    S.food = 0;
    for (const v of S.vills) v.born = bornAgo(S, 30);
    const few = growthMultiplier(S);
    expect(few).toBeGreaterThan(0);
    S.food = plenty(S);
    expect(few).toBeLessThan(growthMultiplier(S) * 0.5);
  });

  it('a full home sends settlers out to found new homes', () => {
    const sim = flatSim(), S = sim.S;
    S.food = 200;
    const b = newHome(sim, 30, 30, BMAX[6]);
    expect(b.pop).toBe(BMAX[6]);
    run(sim, 2);
    expect(S.vills.filter((v) => v.type === 'settler').length).toBeGreaterThan(0);
    expect(b.pop).toBeLessThan(BMAX[6]);
  });
});

describe('land changes', () => {
  it('a home whose land is no longer flat breaks, and its people come out as settlers', () => {
    const sim = flatSim();
    sim.sandbox = true;
    const b = newHome(sim, 40, 40, 3.5);
    rebuildMap(sim);
    expect(sim.useTool('raise', 41, 41)).toBe(true);
    expect(sim.S.homes.includes(b)).toBe(false);
    expect(sim.S.vills.filter((v) => v.type === 'settler').length).toBe(3);
  });

  it('a home shrinks when its fields are built over or forested', () => {
    const sim = flatSim(), S = sim.S;
    const b = newHome(sim, 50, 50, BMAX[6]);
    expect(b.lv).toBe(6);
    for (let dx = -2; dx <= 2; dx++) S.tree[idx(50 + dx, 48)] = 1;
    recheck(sim);
    expect(b.lv).toBe(5); // 20 fields
  });
});

describe('jobs and production', () => {
  it('dropping villagers on a building gives them its job, up to the cap', () => {
    const sim = flatSim(), S = sim.S;
    const farm = placeStruct(sim, 'farm', 60, 60, 1);
    recheck(sim);
    for (let i = 0; i < 5; i++) {
      S.held = { k: 'v', v: mkV(sim, 'settler', 0, 0) };
      sim.drop(60.5, 60.6);
    }
    const farmers = S.vills.filter((v) => v.job === farm.id);
    expect(farmers).toHaveLength(4);
    expect(farmers.every((v) => v.role === 'farmer' && v.type === 'worker')).toBe(true);
    expect(sim.drain().some((e) => e.k === 'toast' && /full/.test(e.msg))).toBe(true);
  });

  it('farmers bring in more food in autumn than in winter', () => {
    const gain = (seasonIdx: number) => {
      const sim = flatSim(), S = sim.S;
      S.t = DAY * 3 * seasonIdx + DAY * 0.5;
      placeStruct(sim, 'hearth', 70, 70, 1);
      const farm = placeStruct(sim, 'farm', 75, 70, 1);
      recheck(sim);
      S.vills.push(mkV(sim, 'worker', 75.5, 71.5, { role: 'farmer', job: farm.id }));
      S.food = 100;
      run(sim, 20);
      return S.food;
    };
    expect(gain(2)).toBeGreaterThan(gain(3));
  });

  it('builders finish a site much faster than it builds itself', () => {
    const sim = flatSim(), S = sim.S;
    S.t = DAY * 0.4;
    const H = placeStruct(sim, 'hearth', 80, 80, 1);
    const site = placeStruct(sim, 'lumber', 84, 80, 0);
    recheck(sim);
    for (let i = 0; i < 3; i++) S.vills.push(mkV(sim, 'worker', 81 + i * 0.3, 81, { role: 'builder', job: H.id }));
    run(sim, 12);
    expect(site.prog).toBe(1);
  });

  it('a tree dropped on the Hearth becomes wood', () => {
    const sim = flatSim(), S = sim.S;
    placeStruct(sim, 'hearth', 90, 90, 1);
    S.tree[idx(95, 95)] = 2;
    expect(sim.grabTree(95, 95)).toBe(true);
    const w = S.wood;
    sim.drop(90.6, 90.5);
    expect(S.wood).toBe(w + 4);
    expect(S.stat.woodIn).toBe(4);
  });

  it('a tree is held as the kind it was seen as', () => {
    const sim = flatSim(), S = sim.S;
    S.tree[idx(95, 95)] = 3;
    expect(sim.grabTree(95, 95, 1)).toBe(true);
    expect(S.held).toEqual({ k: 'tree', tree: 1, at: idx(95, 95) });
    expect(S.tree[idx(95, 95)]).toBe(0);
  });

  it('a thrown villager lands dizzy; a dropped one only briefly', () => {
    const sim = flatSim(), S = sim.S;
    const v = mkV(sim, 'settler', 5, 5);
    S.vills.push(v);
    expect(sim.grab(v.id)).toBe(true);
    expect(popCount(S)).toBe(1); // still counted while held
    sim.drop(10, 10, true);
    expect(v.dizzy).toBeCloseTo(2.2);
    expect(S.stat.throws).toBe(1);
    sim.grab(v.id);
    sim.drop(12, 12, false);
    expect(v.dizzy).toBeCloseTo(0.4);
    expect(S.stat.drops).toBe(1);
  });
});

describe('a fresh world', () => {
  it('starts with a Hearth and three young couples, who found homes on their own', () => {
    const sim = Sim.newWorld(42);
    expect(sim.S.structs.filter((s) => s.k === 'hearth' && s.tribe === 0)).toHaveLength(1);
    expect(sim.S.vills.filter((v) => v.tribe === 0 && v.mate > 0)).toHaveLength(6);
    run(sim, DAY * 2);
    expect(sim.S.homes.length).toBeGreaterThan(0);
    expect(sim.S.popNow).toBeGreaterThanOrEqual(8);
  });

  it('is deterministic: the same seed and ticks give the same village', () => {
    const a = Sim.newWorld(7), b = Sim.newWorld(7);
    run(a, 120);
    run(b, 120);
    expect(JSON.stringify(a.S.homes)).toBe(JSON.stringify(b.S.homes));
    expect(a.S.vills.map((v) => [v.x.toFixed(3), v.y.toFixed(3)])).toEqual(b.S.vills.map((v) => [v.x.toFixed(3), v.y.toFixed(3)]));
  });
});

describe('bigger buildings (2×2)', () => {
  it('a new building covers 2×2 tiles, and old saves keep their 1×1 buildings', () => {
    const sim = flatSim();
    const farm = placeStruct(sim, 'farm', 20, 20, 1);
    expect(sizeOf(farm)).toBe(2);
    for (const [x, y] of [[20, 20], [21, 20], [20, 21], [21, 21]] as const) expect(sim.bmap[idx(x, y)]).toBe(farm);
    expect(sim.bmap[idx(22, 20)]).toBeNull();
    const old = placeStruct(sim, 'lumber', 30, 30, 1, 0, 1);
    expect(footprint(old)).toEqual([[30, 30]]);
    delete (old as { sz?: number }).sz; // as a pre-phase-14 save has it
    expect(sizeOf(old)).toBe(1);
  });

  it('needs the whole footprint flat at one height, clear, and with space around', () => {
    const sim = flatSim();
    expect(validSite(sim, 'farm', 20, 20)).toBe(true);
    sim.S.tree[idx(21, 21)] = 1;
    expect(validSite(sim, 'farm', 20, 20)).toBe(false);
    sim.S.tree[idx(21, 21)] = 0;
    sim.S.h[idx(22, 22)] = 3; // the far corner tile is no longer flat
    expect(validSite(sim, 'farm', 20, 20)).toBe(false);
    sim.S.h[idx(22, 22)] = 2;
    placeStruct(sim, 'shrine', 22, 20, 1);
    expect(validSite(sim, 'farm', 20, 20)).toBe(false); // right next door
    expect(validSite(sim, 'farm', 19, 20)).toBe(true); // with a gap of one tile
  });

  it('is lost if any tile of its footprint stops being flat', () => {
    const sim = flatSim();
    const farm = placeStruct(sim, 'farm', 20, 20, 1);
    sim.S.h[idx(22, 22)] = 3;
    recheck(sim);
    expect(sim.S.structs).not.toContain(farm);
    expect(sim.bmap[idx(21, 21)]).toBeNull();
  });

  it('a farm is ringed by twelve fields, and a fishing hut needs water beside its footprint', () => {
    const sim = flatSim();
    placeStruct(sim, 'farm', 20, 20, 1);
    calcCrops(sim);
    expect(sim.crops.size).toBe(12);
    const S = sim.S;
    for (let y = 36; y < 54; y++) for (let x = 36; x < 45; x++) S.h[idx(x, y)] = 0; // sea up to vertex column 44
    for (let y = 36; y < 54; y++) S.h[idx(45, y)] = 1; // a beach slope
    expect(validSite(sim, 'fish', 44, 44)).toBe(true); // tile column 43 beside it is water
    expect(validSite(sim, 'fish', 47, 44)).toBe(false); // too far from the water
  });

  it('a villager dropped anywhere on a big building gets its job', () => {
    const sim = flatSim();
    const farm = placeStruct(sim, 'farm', 20, 20, 1);
    const v = mkV(sim, 'settler', 5, 5);
    land(sim, { k: 'v', v }, 21.8, 21.8, false); // the far corner tile
    expect(v.job).toBe(farm.id);
  });
});

describe('walking', () => {
  it('goes round a boulder, and stands beside one rather than in it', () => {
    const sim = flatSim(), S = sim.S;
    S.rock[idx(20, 20)] = 2;
    const w = mkV(sim, 'settler', 17.5, 20.5);
    [w.tx, w.ty] = [23.5, 20.55];
    let near = 9;
    for (let i = 0; i < 200 && !moveTo(sim, w, TICK, 1, false); i++) near = Math.min(near, Math.hypot(w.x - 20.5, w.y - 20.5));
    expect(near).toBeGreaterThan(0.4);
    expect(w.x).toBeCloseTo(23.5, 1);
    [w.tx, w.ty] = [20.6, 20.5];
    for (let i = 0; i < 200 && !moveTo(sim, w, TICK, 1, false); i++);
    expect(Math.hypot(w.x - 20.5, w.y - 20.5)).toBeGreaterThan(0.4);
  });
});
