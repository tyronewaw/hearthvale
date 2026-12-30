import { describe, expect, it } from 'vitest';
import { BALANCE } from './balance';
import { fieldOf, grow, ripeness, stepFields } from './fields';
import { reapable } from './gather';
import { deserialize, serialize } from './save';
import { Sim } from './sim';
import { mkV, placeStruct, storeSpots } from './village';
import { DAY, idx, N, season, tdist, type Struct } from './world';
import { emptyState } from './worldgen';

const F = BALANCE.farm;

/** Flat land with a Hearth and one finished farm, at the start of a season's day. */
function farmland(se = 1, workers = 0): { sim: Sim; S: Sim['S']; farm: Struct; tiles: number[] } {
  const S = emptyState(4);
  S.h.fill(2);
  while (season(S.t) !== se) S.t += 1;
  S.t += DAY * 0.3;
  const sim = new Sim(S);
  placeStruct(sim, 'hearth', 60, 60, 1);
  placeStruct(sim, 'farm', 30, 30, 1);
  const farm = S.structs.find((s) => s.k === 'farm')!;
  sim.tick();
  for (let i = 0; i < workers; i++) S.vills.push(mkV(sim, 'worker', 31, 29.5, { role: 'farmer', job: farm.id }));
  const tiles = fieldOf(sim, farm);
  for (const t of tiles) S.grown[t] = 0;
  sim.drain();
  return { sim, S, farm, tiles };
}
const all = (S: Sim['S'], tiles: number[]) => tiles.reduce((n, t) => n + ripeness(S, t), 0) / tiles.length;
/** Seconds of growing, without anybody moving. */
const wait = (sim: Sim, s: number) => {
  for (let i = 0; i < s; i++) stepFields(sim, 1);
};

describe('wheat grows by itself', () => {
  it('comes up tile by tile with nobody there, and can be reaped once it is ripe', () => {
    const { sim, S, tiles } = farmland();
    expect(tiles).toHaveLength(12);
    expect(tiles.some((t) => reapable(sim, t))).toBe(false);
    wait(sim, 40);
    expect(all(S, tiles)).toBeGreaterThan(0.1);
    expect(all(S, tiles)).toBeLessThan(0.9);
    wait(sim, F.ripen * 3);
    expect(tiles.every((t) => reapable(sim, t))).toBe(true);
  });

  it('grows fastest in autumn and hardly at all in winter, but ripe wheat is ripe in any season', () => {
    const by = [0, 1, 2, 3].map((se) => {
      const { sim, S, tiles } = farmland(se);
      wait(sim, 60);
      return all(S, tiles);
    });
    expect(by[2]).toBeGreaterThan(by[1]!);
    expect(by[1]).toBeGreaterThan(by[0]!);
    expect(by[3]).toBeLessThan(by[0]! * 0.6);
    const { sim, S, tiles } = farmland(3);
    S.grown[tiles[0]!] = 1;
    expect(reapable(sim, tiles[0]!)).toBe(true);
  });

  it('hoeing, wet ground and droppings each hurry it', () => {
    const grown = (f: (o: ReturnType<typeof farmland>) => void) => {
      const o = farmland();
      f(o);
      wait(o.sim, 20);
      return all(o.S, o.tiles);
    };
    const plain = grown(() => {});
    const hoed = grown(({ sim, S, farm }) => {
      for (let i = 0; i < 4; i++) S.vills.push(mkV(sim, 'worker', 31, 29.5, { role: 'farmer', job: farm.id, st: 'work' }));
    });
    expect(hoed).toBeCloseTo(plain / F.own);
    expect(grown(({ farm }) => void (farm.fert = 99))).toBeCloseTo(plain * 2);
    expect(grown(({ S }) => void S.zones.push({ k: 'wet', x: 31, y: 31, r: 6, t: 99, d: 99 }))).toBeCloseTo(plain * 2.5);
  });

  it('a new field starts as shoots, no two tiles alike, and a field that is gone is forgotten', () => {
    const { sim, S, tiles, farm } = farmland();
    for (const t of tiles) delete S.grown[t];
    wait(sim, 1);
    expect(new Set(tiles.map((t) => S.grown[t])).size).toBeGreaterThan(6);
    expect(tiles.every((t) => S.grown[t]! < 1)).toBe(true);
    S.structs.splice(S.structs.indexOf(farm), 1);
    sim.crops.clear();
    wait(sim, 1);
    expect(Object.keys(S.grown)).toHaveLength(0);
  });

  it('shoots up when a miracle tells it to, in a second or two, and then stays ripe', () => {
    const { sim, S, tiles } = farmland(3), t = tiles[0]!;
    grow(S, t);
    expect(ripeness(S, t)).toBeLessThan(0.05);
    let was = 0;
    for (let i = 0; i < 30; i++) {
      sim.tick();
      expect(ripeness(S, t)).toBeGreaterThanOrEqual(was);
      was = ripeness(S, t);
    }
    expect(reapable(sim, t)).toBe(true);
    for (let i = 0; i < 1000; i++) stepFields(sim, 1);
    expect(reapable(sim, t)).toBe(true);
  });
});

describe('farmers bring it in', () => {
  /** One farmer, some ripe tiles and an empty store: runs until the food comes in, and says how much and where. */
  const harvest = (hearthX: number, ripe: number) => {
    const { sim, S, farm, tiles } = farmland(1, 1), w = S.vills[0]!, H = S.structs.find((s) => s.k === 'hearth')!;
    [H.x, H.y] = [hearthX, 30];
    for (const t of tiles.slice(0, ripe)) S.grown[t] = 1;
    S.food = 0;
    let seen = 0, got = 0;
    for (let i = 0; i < 900 && !got; i++) {
      const before = S.food;
      sim.tick();
      if (w.sheaf && w.carry) seen++;
      if (S.food - before > 1) got = S.food - before;
    }
    return { S, w, farm, seen, got };
  };

  it('nothing is food until the sheaves have been carried to the store by the Hearth', () => {
    const { S, w, seen, got } = harvest(42, 6), store = storeSpots(S).find((s) => s.k === 'food')!;
    expect(got).toBeCloseTo(F.load * BALANCE.gather.grainFood, 1);
    expect(seen).toBeGreaterThan(50); // (they were seen carrying it)
    expect([w.sheaf, w.carry]).toEqual([0, 0]);
    expect(tdist(w.x, w.y, store.x, store.y)).toBeLessThan(1);
  });

  it('a farm a long way off keeps its own, and a small load goes in when nothing else is ripe', () => {
    const { w, got } = harvest(90, 2);
    expect(got).toBeCloseTo(2 * BALANCE.gather.grainFood, 1);
    expect(tdist(w.x, w.y, 31, 31)).toBeLessThan(2.2);
  });

  it('starts at the near edge of a patch and works forward into it, never walking through what still stands', () => {
    const { sim, S, tiles } = farmland(1, 1), w = S.vills.at(-1)!;
    for (const t of tiles) S.grown[t] = 1;
    let patches = 0, last = '', from = 0, deepest = 1, t = 0;
    for (let i = 0; i < 900 && patches < 4; i++) {
      sim.tick();
      if (!w.chop || w.st !== 'work') continue;
      const d = tdist(w.x, w.y, w.chop[0] + 0.5, w.chop[1] + 0.5), key = w.chop.join();
      if (key !== last || w.t < t) [last, from, deepest] = [key, d, d]; // (called away, they begin again)
      t = w.t;
      if (from > 0.3) {
        expect(d).toBeLessThanOrEqual(deepest + 1e-6); // only ever forward
        if (w.t > F.reap * 0.9) (expect(from - d).toBeGreaterThan(0.12), patches++, (last = ''));
      }
      deepest = d;
    }
    expect(patches).toBeGreaterThanOrEqual(3);
  });

  it('two never cut the same patch', () => {
    const { sim, S, tiles } = farmland(1, 4);
    for (const t of tiles) S.grown[t] = 1;
    for (let i = 0; i < 300; i++) {
      sim.tick();
      const at = S.vills.filter((v) => v.chop).map((v) => idx(...v.chop!));
      expect(new Set(at).size).toBe(at.length);
    }
    expect(tiles.filter((t) => ripeness(S, t) < 1).length).toBeGreaterThan(5);
  });

  it('a sheaf is not lost when its farmer is picked up, or when night falls', () => {
    const { sim, S } = farmland(1, 1), w = S.vills[0]!;
    S.food = 0;
    w.sheaf = 1;
    sim.grab(w.id);
    expect(S.food).toBeCloseTo(BALANCE.gather.grainFood);
    expect(w.sheaf).toBe(0);
    sim.drop(31, 28.5);
    w.sheaf = 1;
    S.t = Math.floor(S.t / DAY) * DAY + DAY * 0.9;
    S.food = 0;
    for (let i = 0; i < 100; i++) sim.tick();
    expect(w.sheaf).toBe(0);
    expect(S.food).toBeGreaterThan(BALANCE.gather.grainFood);
  });

  it('four of them feed a small village through the year', () => {
    const day = (se: number) => {
      const { sim, S, tiles } = farmland(se, 4);
      tiles.forEach((t, i) => (S.grown[t] = i / 12));
      S.food = 300;
      const from = S.food;
      for (let i = 0; i < DAY * 10 * 2; i++) sim.tick();
      return (S.food - from) / 2;
    }, by = [0, 1, 2, 3].map(day);
    // (a person eats 0.9 a day)
    expect(by[1]).toBeGreaterThan(24);
    expect(by[2]).toBeGreaterThan(by[1]!);
    expect(by[3]).toBeLessThan(by[0]!);
    expect(by[2]).toBeLessThan(80);
  });
});

describe('saves', () => {
  it('fields are kept as they stand, and an older world, which had none, gets some that are part grown', () => {
    const { sim, S, tiles } = farmland();
    S.grown[tiles[0]!] = 0.5;
    const again = deserialize(serialize(S))!;
    expect(again.grown[tiles[0]!]).toBeCloseTo(0.5);
    const old = JSON.parse(serialize(S));
    delete old.grown;
    old.cut = { [tiles[0]!]: S.t + 60 };
    old.ripe = { [tiles[1]!]: S.t + 60 };
    const o = deserialize(JSON.stringify(old))!;
    expect(o).not.toHaveProperty('cut');
    const older = new Sim(o);
    for (let i = 0; i < 20; i++) older.tick();
    const g = fieldOf(older, o.structs.find((s) => s.k === 'farm')!).map((t) => o.grown[t]!);
    expect(Math.min(...g)).toBeGreaterThan(0.05);
    expect(Math.max(...g)).toBeLessThan(1);
    expect(sim.S.v).toBe(3);
    expect(N).toBeGreaterThan(0);
  });
});
