import { describe, expect, it } from 'vitest';
import { Sim } from './sim';
import { hAt, isWater } from './terrain';
import { hearth, rivalHearth, centreX, centreY } from './village';
import { findWay, straight } from './way';
import { N, idx, tdist } from './world';

const flat = (seed = 42) => {
  const sim = Sim.newWorld(seed), S = sim.S;
  S.h.fill(2);
  S.tree.fill(0);
  S.rock.fill(0);
  sim.bmap.fill(null);
  return sim;
};
const length = (w: [number, number][]) => w.slice(1).reduce((n, p, i) => n + tdist(w[i]![0], w[i]![1], p[0], p[1]), 0);

describe('the way of an army', () => {
  it('is a straight line over open ground, across the seam of the world too', () => {
    const c = flat(), w = findWay(c, [120.5, 60.5], [8.5, 64.5])!;
    expect(w[0]).toEqual([120.5, 60.5]);
    expect(w[w.length - 1]).toEqual([8.5, 64.5]);
    expect(length(w)).toBeLessThan(tdist(120.5, 60.5, 8.5, 64.5) * 1.03);
  });
  it('goes round a lake when that is not far, and over the sea when there is no other way', () => {
    const c = flat(), S = c.S;
    for (let y = 56; y <= 72; y++) for (let x = 60; x <= 64; x++) S.h[idx(x, y)] = 0;
    const wet = (w: [number, number][]) => {
      let n = 0;
      for (let i = 1; i < w.length; i++) for (let k = 0; k <= 20; k++) if (isWater(S, Math.floor(w[i - 1]![0] + ((w[i]![0] - w[i - 1]![0]) * k) / 20), Math.floor(w[i - 1]![1] + ((w[i]![1] - w[i - 1]![1]) * k) / 20))) n++;
      return n;
    };
    expect(wet(findWay(c, [50.5, 64.5], [75.5, 64.5])!)).toBe(0);
    for (let y = 0; y < N; y++) for (let x = 60; x <= 64; x++) S.h[idx(x, y)] = S.h[idx(x + 60, y)] = 0;
    expect(wet(findWay(c, [50.5, 64.5], [75.5, 64.5])!)).toBeGreaterThan(0);
  });
  it('follows a bay along the beach, not through the water at its edge', () => {
    const c = flat(), H = c.S.h.fill(1);
    // a shore that wanders, one step up from the sea
    const edge = (x: number) => 50 + Math.round(Math.sin(x / 2.5) * 2.4);
    for (let x = 20; x < 100; x++) for (let y = edge(x); y < 70; y++) H[idx(x, y)] = 0;
    const w = findWay(c, [30.5, 46.5], [90.5, 46.5])!, v = findWay(c, [30.5, 52.5], [90.5, 52.5])!;
    for (const way of [w, v]) {
      let low = 0, all = 0;
      for (const [i, p] of way.slice(1).entries()) {
        const q = way[i]!, d = tdist(...q, ...p), n = Math.ceil(d * 4);
        for (let k = 0; k <= n; k++) {
          const x = q[0] + ((p[0] - q[0]) * k) / n, y = q[1] + ((p[1] - q[1]) * k) / n;
          if (isWater(c.S, Math.floor(x), Math.floor(y))) continue;
          all++;
          low += +(hAt(c.S, x, y) < 0.35);
        }
      }
      expect(low / all).toBeLessThan(0.03);
    }
  });
  it('never leads through a home, though it may end at one', () => {
    const c = flat();
    for (let y = 62; y <= 66; y++) c.bmap[idx(60, y)] = c.S.homes[0]!;
    const w = findWay(c, [55.5, 64.5], [65.5, 64.5])!;
    for (let i = 1; i < w.length; i++) expect(straight(c, w[i - 1]!, w[i]!)).toBe(true);
    expect(findWay(c, [55.5, 64.5], [60.5, 64.5])!.pop()).toEqual([60.5, 64.5]);
  });
  it('leads from every village to the other, in twenty worlds', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const c = Sim.newWorld(seed), A = hearth(c.S)!, B = rivalHearth(c.S);
      if (!B) continue;
      const w = findWay(c, [centreX(A), centreY(A)], [centreX(B), centreY(B)]);
      expect(w, `seed ${seed}`).not.toBeNull();
      expect(length(w!)).toBeLessThan(tdist(A.x, A.y, B.x, B.y) * 2.2);
    }
  });
});
