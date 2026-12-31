import { describe, expect, it } from 'vitest';
import { BALANCE } from './balance';
import { besideFire, bloom } from './nature';
import { Sim } from './sim';
import { centreX, centreY, fireside, hearth, mkV, newHome, placeStruct } from './village';
import { emptyState } from './worldgen';
import { DAY, TICK, tdist } from './world';

/** Flat land with a Hearth of ours on it. */
function village(nature: number): Sim {
  const S = emptyState(4);
  S.h.fill(2);
  S.nature = nature;
  const sim = new Sim(S);
  placeStruct(sim, 'hearth', 60, 60, 1);
  S.food = 200;
  sim.drain();
  return sim;
}

describe('what grows at the Hearth', () => {
  it('nothing for a god who is nobody in particular, then more and more, water one way and glass the other', () => {
    for (const n of [0, 0.05, -0.05, 0.08, -0.08]) expect(bloom(n)).toBeCloseTo(0);
    expect(bloom(0.49)).toBeCloseTo(0.5);
    expect(bloom(-0.49)).toBeCloseTo(-0.5);
    expect(bloom(1)).toBe(1);
    expect(bloom(-1)).toBe(-1);
    for (let n = -1; n < 1; n += 0.05) expect(bloom(n + 0.05)).toBeGreaterThanOrEqual(bloom(n));
  });
});

describe('people round the Hearth', () => {
  /** How far from the middle of the Hearth people find a place, on average. */
  const far = (nature: number, tribe: 0 | 1 = 0, ring = false): number => {
    const sim = village(nature), H = hearth(sim.S)!;
    if (tribe) H.tribe = 1;
    let sum = 0;
    for (let i = 0; i < 200; i++) {
      const w = mkV(sim, 'settler', 60, 60);
      w.tribe = tribe;
      const [x, y] = fireside(sim, w, ring)!;
      sum += tdist(x, y, centreX(H), centreY(H));
    }
    return sum / 200;
  };

  it('come closer to a kind god\'s water, and keep well back from a cruel one\'s glass', () => {
    const plain = far(0);
    expect(far(1) / plain).toBeCloseTo(BALANCE.hearth.near, 1);
    expect(far(-1) / plain).toBeCloseTo(BALANCE.hearth.far, 1);
    expect(far(-1, 0, true)).toBeGreaterThan(far(0, 0, true) * 1.2);
  });

  it('nobody stands among the glass, however crowded it is', () => {
    const sim = village(-1), H = hearth(sim.S)!;
    for (let i = 0; i < 300; i++) {
      const [x, y] = fireside(sim, mkV(sim, 'settler', 60, 60), i % 2 === 0)!;
      expect(tdist(x, y, centreX(H), centreY(H))).toBeGreaterThan(1.9);
    }
  });

  it('the Red tribe\'s Hearth is none of your doing', () => {
    expect(far(-1, 1)).toBeCloseTo(far(0, 1), 5);
  });

  it('stay longer by the water, and don\'t linger by the glass', () => {
    expect(besideFire(0)).toBe(1);
    expect(besideFire(1)).toBeCloseTo(BALANCE.hearth.stay);
    expect(besideFire(-1)).toBeCloseTo(BALANCE.hearth.flee);
    /** Seconds spent at the fire by twenty people over two mornings. */
    const spent = (nature: number): number => {
      const sim = village(nature), S = sim.S, H = hearth(S)!;
      for (let i = 0; i < 10; i++) {
        const b = newHome(sim, 52 + (i % 5) * 4, i < 5 ? 54 : 67, 2);
        b.lv = 1;
      }
      S.t = DAY * 0.3;
      let n = 0;
      for (let i = 0; i < 60 / TICK; i++) {
        S.nature = nature;
        sim.tick();
        for (const v of S.vills) if (v.spot && !v.mv && tdist(v.x, v.y, centreX(H), centreY(H)) < 5) n += TICK;
      }
      return n;
    };
    const kind = spent(1), cruel = spent(-1);
    expect(cruel).toBeGreaterThan(0);
    expect(kind).toBeGreaterThan(cruel * 1.3);
  });
});
