import { describe, expect, it } from 'vitest';
import { hunger, hungry } from './hunger';
import { Sim } from './sim';
import { newHome, placeStruct, storeSpots } from './village';
import { DAY, tdist } from './world';
import { emptyState } from './worldgen';

/** Forty people round a Hearth in the middle of the morning, with this much in the store. */
function village(food: number): Sim {
  const S = emptyState(9);
  S.h.fill(2);
  S.t = DAY * 4 + DAY * 0.22; // summer
  const sim = new Sim(S);
  placeStruct(sim, 'hearth', 60, 60, 1);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * 6.28;
    newHome(sim, Math.round(60 + Math.cos(a) * 7), Math.round(60 + Math.sin(a) * 7), 4, 0);
  }
  S.food = food;
  sim.tick();
  return sim;
}
const run = (sim: Sim, s: number, food?: number) => {
  for (let i = 0; i < s * 10; i++) {
    if (food !== undefined) sim.S.food = food;
    sim.tick();
  }
};
const begging = (sim: Sim) => sim.S.vills.filter((v) => v.st === 'beg');
const share = (sim: Sim) => sim.S.vills.filter((v) => hungry(sim.S, v)).length / sim.S.vills.length;

describe('an empty store', () => {
  it('makes nobody hungry while there is plenty, and most people when there is nothing', () => {
    const full = village(300);
    run(full, 40, 300);
    expect(hunger(full.S)).toBe(0);
    expect(share(full)).toBe(0);
    const bare = village(0);
    run(bare, 60, 0);
    expect(hunger(bare.S)).toBeGreaterThan(0.9);
    expect(share(bare)).toBeGreaterThan(0.6);
    expect(share(bare)).toBeLessThan(1); // never the whole village doing one thing
  });

  it('brings people to the food pile with their baskets, facing it, and leaves others at their own doors', () => {
    const sim = village(0), pile = storeSpots(sim.S).find((s) => s.k === 'food')!;
    run(sim, 50, 0);
    const out = begging(sim), near = out.filter((v) => tdist(v.x, v.y, pile.x, pile.y) < 3);
    expect(near.length).toBeGreaterThan(3);
    expect(out.length).toBeGreaterThan(near.length);
    for (const v of near) {
      expect(v.mv).toBe(false);
      expect(tdist(v.x, v.y, pile.x, pile.y)).toBeGreaterThan(0.5); // round it, not on it
      const to = Math.atan2(pile.y - v.y, pile.x - v.x);
      expect(Math.cos(v.face - to)).toBeGreaterThan(0.95);
    }
  });

  it('is over soon after the store fills: the baskets go away and people go home', () => {
    const sim = village(0);
    run(sim, 50, 0);
    expect(begging(sim).length).toBeGreaterThan(5);
    run(sim, 20, 300);
    expect(begging(sim)).toHaveLength(0);
  });

  it('is forgotten while there is dancing, and nobody starves', () => {
    const sim = village(0), n = sim.S.vills.length;
    run(sim, 60, 0);
    sim.S.fest = 20;
    run(sim, 8, 0);
    expect(begging(sim)).toHaveLength(0);
    run(sim, 200, 0);
    expect(sim.S.vills.length).toBeGreaterThanOrEqual(n);
  });

  it('is over for a household you feed with your own hand, while the rest still wait', () => {
    const sim = village(0), S = sim.S;
    run(sim, 60, 0);
    const b = S.homes.find((h) => S.vills.some((v) => v.home === h.id && hungry(S, v)))!;
    sim.landed({ k: 'food', n: 10 }, b.x + 0.5, b.y + 0.5, false);
    expect(S.vills.filter((v) => v.home === b.id && hungry(S, v))).toHaveLength(0);
    expect(share(sim)).toBeGreaterThan(0.4);
    run(sim, 170, 0);
    expect(S.vills.some((v) => v.home === b.id && hungry(S, v))).toBe(true);
  });

  it('brings the hungry to your hand, whatever they think of you, unless they dread you', () => {
    const sim = village(0), S = sim.S, b = S.homes[0]!;
    run(sim, 60, 0);
    sim.handGround = [b.x + 0.5, b.y + 3];
    for (const v of S.vills) [v.bel, v.lean] = [20, 0];
    run(sim, 20, 0);
    const folk = S.vills.filter((v) => v.home === b.id && hungry(S, v) && !v.spot);
    const come = folk.filter((v) => tdist(v.x, v.y, b.x + 0.5, b.y + 3) < 3).length;
    expect(folk.length).toBeGreaterThan(0);
    expect(come / folk.length).toBeGreaterThan(0.6);
  });

  it('brings nobody across the sea to live here, until there is food again', () => {
    const sim = village(0), S = sim.S, came = () => S.vills.filter((v) => v.type === 'settler' && !v.home).length;
    run(sim, 40, 0);
    S.newIn = 0.05;
    const before = S.vills.length;
    run(sim, 1, 0);
    expect(S.vills.length).toBe(before);
    expect(came()).toBe(0);
    expect(S.newIn).toBeGreaterThan(5); // (they ask again before long)
    run(sim, 40, 300);
    S.newIn = 0.05;
    const then = S.vills.length;
    run(sim, 1, 300);
    expect(S.vills.length).toBeGreaterThan(then);
  });

  it('sends up no hearts over empty baskets: a new baby or a bigger house is quieter then', () => {
    const hearts = (food: number) => {
      const sim = village(food);
      run(sim, 20, food);
      sim.drain();
      let n = 0;
      for (let i = 0; i < 1200; i++) {
        sim.S.food = food;
        sim.tick();
        for (const e of sim.drain()) if (e.k === 'spark' && e.kind === 'heart') n++;
      }
      return n;
    };
    expect(hearts(400)).toBeGreaterThan(0);
    expect(hearts(0)).toBe(0);
  });
});
