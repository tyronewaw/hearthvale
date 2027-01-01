import { describe, expect, it } from 'vitest';
import { pineCrown } from './foliage';

// Seen against the sky, a pine's tip floated free of it: the stem ended below where the top boughs grow.
describe('a pine holds together to its tip', () => {
  for (const [name, tiers, boughs, radius, y0, y1, seed] of [['near', 15, 9, 0.45, 0.2, 1.36, 5], ['far', 9, 6, 0.46, 0.2, 1.36, 5], ['far, slim', 9, 6, 0.39, 0.16, 1.55, 7], ['least', 4, 4, 0.51, 0.2, 1.36, 5]] as const) {
    it(name, () => {
      const g = pineCrown(tiers, boughs, radius, y0, y1, seed), P = g.getAttribute('position'), U = g.getAttribute('uv');
      let stem = 0, leader = Infinity;
      for (let i = 0; i < P.count; i += 3) {
        const solid = [0, 1, 2].every((j) => U.getX(i + j) === 0.5 && U.getY(i + j) === 0.5);
        for (let j = 0; j < 3; j++) if (solid) stem = Math.max(stem, P.getY(i + j));
      }
      // (the leader is the last two cards laid)
      for (let i = P.count - 12; i < P.count; i++) leader = Math.min(leader, P.getY(i));
      expect(stem).toBeGreaterThan(leader + 0.02);
      // every bough sprouts from the stem, never from the air above it
      for (let i = 0; i < P.count; i++) if (Math.hypot(P.getX(i), P.getZ(i)) < 0.004) expect(P.getY(i)).toBeLessThan(y1 + 0.1);
    });
  }
});
