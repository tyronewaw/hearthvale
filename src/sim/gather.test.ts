import { describe, expect, it } from 'vitest';
import { BALANCE } from './balance';
import { allFrom, armfulMax, gatherNext, gatherRadius, loadSize, reapable, type Load } from './gather';
import { ripeness, stepFields } from './fields';
import { deserialize, serialize } from './save';
import { Sim } from './sim';
import { newHome, placeStruct } from './village';
import { emptyState } from './worldgen';
import { idx } from './world';

const G = BALANCE.gather;
/** Flat land, our Hearth, a farm with ripe fields, and a block of trees and rocks far from both. */
function land(belief = 0): Sim {
  const S = emptyState(4);
  S.h.fill(2);
  const sim = new Sim(S);
  placeStruct(sim, 'hearth', 60, 60, 1);
  placeStruct(sim, 'farm', 30, 30, 1);
  S.food = S.wood = 100;
  for (let y = 90; y < 100; y++) for (let x = 90; x < 100; x++) (x < 95 ? S.tree : S.rock)[idx(x, y)] = 1 + ((x + y) % 2);
  sim.tick(); // lays the fields out
  for (const t of sim.crops) S.grown[t] = 1;
  S.belief = belief;
  sim.drain();
  return sim;
}
const all = (sim: Sim, x: number, y: number) => {
  let n = 0;
  while (sim.gather(x, y)) n++;
  return n;
};
const count = (m: Uint8Array) => m.reduce((n, v) => n + (v ? 1 : 0), 0);

describe('gathering with the hand', () => {
  it('draws in only its own kind, only from inside the circle, nearest first', () => {
    const sim = land(1000), S = sim.S;
    sim.grabTree(94, 95);
    const got = sim.gather(94.5, 95.5)!;
    expect(got.k).toBe('tree');
    expect(Math.abs(got.x - 94.5) + Math.abs(got.y - 95.5)).toBeCloseTo(1);
    all(sim, 94.5, 95.5);
    expect(count(S.rock)).toBe(50);
    for (let y = 90; y < 100; y++) for (let x = 90; x < 95; x++)
      if (!S.tree[idx(x, y)]) expect(Math.hypot(x - 94, y - 95)).toBeLessThanOrEqual(gatherRadius(S));
  });

  it('the circle and the armful grow with your power', () => {
    const small = land(5), big = land(1000);
    expect(gatherRadius(big.S)).toBeGreaterThan(gatherRadius(small.S) * 2);
    for (const k of ['tree', 'rock', 'grain', 'food', 'wood'] as const) expect(armfulMax(big.S, k)).toBeGreaterThan(armfulMax(small.S, k));
    small.grabRock(97, 95);
    big.grabRock(97, 95);
    expect(all(big, 97.5, 95.5)).toBeGreaterThan(all(small, 97.5, 95.5));
  });

  it('stops when the hand is full, and picks nothing up with an empty hand', () => {
    const sim = land(0);
    expect(gatherNext(sim, 94, 95)).toBeNull();
    sim.grabTree(92, 95);
    for (let x = 90; x < 95; x++) all(sim, x + 0.5, 95.5);
    expect(loadSize(sim.S.held as Load)).toBe(armfulMax(sim.S, 'tree'));
  });

  it('works across the seam of the world', () => {
    const sim = land(1000), S = sim.S;
    S.rock[idx(127, 5)] = S.rock[idx(0, 5)] = 1;
    expect(sim.grabRock(127, 5)).toBe(true);
    expect(sim.gather(127.5, 5.5)).toMatchObject({ x: 0.5, y: 5.5 });
  });

  it('no tree or rock is lost or made, whether put down, thrown or poured', () => {
    const sim = land(1000), S = sim.S, trees = count(S.tree), rocks = count(S.rock);
    sim.grabTree(92, 95);
    all(sim, 92.5, 95.5);
    expect(count(S.tree)).toBeLessThan(trees);
    sim.drop(110.5, 110.5); // all on one spot: they spread out round it
    expect(count(S.tree)).toBe(trees);
    sim.grabRock(97, 95);
    all(sim, 97.5, 95.5);
    for (let o = sim.release(1); o; o = sim.release(1)) sim.landed(o, 20.5, 110.5, true);
    expect(count(S.rock)).toBe(rocks);
    expect(S.held).toBeNull();
    expect(S.flying).toEqual([]);
  });

  it('wheat is reaped, feeds people, and grows back', () => {
    const sim = land(1000), S = sim.S, field = [...sim.crops][0]!, x = field % 128, y = (field / 128) | 0;
    S.grown[field] = 0.9; // still green
    expect(sim.grabGrain(x, y)).toBe(false);
    S.grown[field] = 1;
    expect(sim.grabGrain(x, y)).toBe(true);
    expect(ripeness(S, field)).toBe(0);
    expect(sim.grabGrain(x, y)).toBe(false);
    all(sim, 31, 31);
    const n = loadSize(S.held as Load);
    expect(n).toBeGreaterThan(5);
    const food = S.food;
    sim.drop(110.5, 20.5);
    expect(S.food).toBeCloseTo(food + n * G.grainFood);
    expect(reapable(sim, field)).toBe(false);
    for (let i = 0; i < 600; i++) stepFields(sim, 1);
    expect(reapable(sim, field)).toBe(true);
  });

  it('grain given to a family is a feast, and brings a child nearer', () => {
    const sim = land(), home = newHome(sim, 80, 80, 1), was = home.grow;
    sim.landed({ k: 'grain', n: 5 }, 80.5, 80.5, false);
    expect(home.grow).toBeCloseTo(was + 5 * G.grainFood * BALANCE.foodGrow);
  });

  it('holding on over the store takes more, never more than there is', () => {
    const sim = land(1000), S = sim.S, before = S.wood;
    sim.scoop('wood');
    all(sim, 58, 61);
    expect(S.wood).toBeGreaterThanOrEqual(0);
    expect(S.wood + loadSize(S.held as Load)).toBeCloseTo(before);
  });

  it('half of what is put down in the sea washes ashore', () => {
    const sim = land(), S = sim.S;
    for (const [x, y] of [[10, 10], [11, 10], [10, 11], [11, 11]] as const) S.h[idx(x, y)] = 0;
    sim.landed({ k: 'wood', n: 20 }, 10.5, 10.5, false);
    expect(S.wood).toBe(110);
    sim.landed({ k: 'wood', n: 20 }, 14.5, 10.5, false);
    expect(S.wood).toBe(130);
  });
  it('a gift poured bit by bit makes you no kinder than one given whole', () => {
    const a = land(), b = land();
    for (const s of [a, b]) newHome(s, 80, 80, 1);
    a.landed({ k: 'food', n: 20 }, 80.5, 80.5, false);
    for (let i = 0; i < 10; i++) b.landed({ k: 'food', n: 2 }, 80.5, 80.5, false);
    expect(b.S.nature).toBeCloseTo(a.S.nature);
  });

  it('a save made with a full hand never puts a tree inside a building', () => {
    const sim = land(1000), S = sim.S, count = () => S.tree.reduce((a, t) => a + (t ? 1 : 0), 0), trees = count();
    sim.grabTree(92, 95);
    newHome(sim, 92, 95, 1);
    const T = deserialize(serialize(S))!;
    expect(T.tree[95 * 128 + 92]).toBe(0);
    expect(T.tree.reduce((a, t) => a + (t ? 1 : 0), 0)).toBe(trees);
  });

  it('a save made with a full hand puts everything back', () => {
    const sim = land(1000), S = sim.S, trees = S.tree.slice(), food = S.food;
    sim.grabTree(92, 95);
    all(sim, 92.5, 95.5);
    sim.release(1); // and one in the air
    const T = deserialize(serialize(S))!;
    expect(T.tree).toEqual(trees);
    allFrom(S);
    S.held = { k: 'grain', n: 4 };
    expect(deserialize(serialize(S))!.food).toBeCloseTo(food + 4 * G.grainFood);
  });
});
