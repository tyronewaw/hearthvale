import { describe, expect, it } from 'vitest';
import { generateWorld } from '../sim/worldgen';
import { N, idx } from '../sim/world';
import { surfaceY, yOf, handSize } from './scale';

describe('surfaceY: the smooth drawn ground', () => {
  const S = generateWorld(6);

  it('passes through every vertex height', () => {
    for (let i = 0; i < 400; i++) {
      const x = (i * 37) % N, z = (i * 91) % N;
      expect(surfaceY(S, x, z)).toBeCloseTo(yOf(S.h[idx(x, z)]!), 6);
    }
  });

  it('keeps flat tiles exactly flat, whatever is next to them', () => {
    let flats = 0;
    for (let z = 0; z < N; z++)
      for (let x = 0; x < N; x++) {
        const h = S.h[idx(x, z)]!;
        if (h !== S.h[idx(x + 1, z)] || h !== S.h[idx(x, z + 1)] || h !== S.h[idx(x + 1, z + 1)]) continue;
        flats++;
        for (const [a, b] of [[0.5, 0.5], [0.1, 0.9], [0.95, 0.2]] as const) expect(surfaceY(S, x + a, z + b)).toBeCloseTo(yOf(h), 6);
      }
    expect(flats).toBeGreaterThan(500);
  });

  it('is continuous across tile edges and the wrap seam', () => {
    const e = 1e-4;
    for (let i = 0; i < 300; i++) {
      const x = (i * 53) % N, z = ((i * 29) % N) + 0.37;
      expect(Math.abs(surfaceY(S, x + e, z) - surfaceY(S, x - e + N, z))).toBeLessThan(0.01);
      expect(Math.abs(surfaceY(S, z, x + e) - surfaceY(S, z, x - e + N))).toBeLessThan(0.01);
    }
  });
});

// The hand is 0.92 long at a scale of 1 (fingertip to wrist), and the camera sees 2·tan(24°) of height for each unit of distance.
const onScreen = (dist: number): number => (handSize(dist) * 0.92) / (2 * Math.tan((24 * Math.PI) / 180) * dist);

it('the hand is as big on screen as in Black & White 2, close to and far off', () => {
  // measured from its pictures, as shares of the screen's height: nose down in the grass, over a street, over the whole town
  expect(onScreen(5.2)).toBeGreaterThan(0.13);
  expect(onScreen(5.2)).toBeLessThan(0.2);
  for (const d of [12, 20, 30, 45]) {
    expect(onScreen(d)).toBeGreaterThan(0.08);
    expect(onScreen(d)).toBeLessThan(0.13);
  }
  expect(onScreen(75)).toBeGreaterThan(0.06);
  expect(onScreen(75)).toBeLessThan(0.09);
});

it('it only ever shrinks on screen as you rise', () => {
  for (let d = 5; d < 75; d++) expect(onScreen(d + 1)).toBeLessThan(onScreen(d));
});
