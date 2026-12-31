import { describe, expect, it } from 'vitest';
import { Sim } from './sim';
import { newHome, placeStruct } from './village';
import { DAY } from './world';
import { emptyState } from './worldgen';

/** A level summer world with a Hearth, a farm in leaf and a home of people who love their god. */
function village() {
  const S = emptyState(4);
  S.h.fill(2);
  const sim = new Sim(S);
  placeStruct(sim, 'hearth', 20, 20, 1);
  placeStruct(sim, 'farm', 30, 20, 1);
  S.food = S.wood = 300;
  S.t = DAY * 5.4;
  const h = newHome(sim, 14, 30, 2);
  S.vills.forEach((v) => v.home === h.id && Object.assign(v, { bel: 90, lean: 0.9 }));
  sim.drain();
  return sim;
}

describe('the work of a second', () => {
  it('is shared out over its steps, so no one step does it all', () => {
    const sim = village(), S = sim.S, at: Record<'land' | 'fields' | 'belief', number[]> = { land: [], fields: [], belief: [] };
    const sum = (a: ArrayLike<number>) => { let n = 0; for (let i = 0; i < a.length; i++) n += a[i]!; return n; };
    for (let i = 0; i < 60; i++) {
      const land = sum(S.land), fields = sum(Object.values(S.grown)), bel = S.vills.map((v) => v.bel).join();
      sim.tick();
      if (i === 0) continue; // (the very first step does everything once, so a world just opened is up to date)
      if (sum(S.land) !== land) at.land.push(i);
      if (sum(Object.values(S.grown)) !== fields) at.fields.push(i);
      if (S.vills.map((v) => v.bel).join() !== bel) at.belief.push(i);
    }
    for (const k of ['land', 'fields', 'belief'] as const) expect(at[k].length, k).toBeGreaterThan(3);
    const all = [...at.land, ...at.fields, ...at.belief];
    expect(new Set(all).size).toBe(all.length);
    // and each comes round as often as it always did, which is what the numbers in balance.ts are made for
    for (let i = 1; i < at.land.length; i++) expect(at.land[i]! - at.land[i - 1]!).toBe(11);
  });
});
