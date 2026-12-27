import { idx, type State } from '../sim/world';

/**
 * Mapping from sim units to world units. One tile is 1×1 world units (x = tile x,
 * z = tile y). Heights are integer levels; level 0 is the sea floor, set below the water
 * surface so coasts slope into the sea as beaches.
 */
export const STEP = 0.55;
export const SEA_FLOOR = -0.75;
export const WATER_Y = 0.16;

export function yOf(level: number): number {
  return level <= 0 ? SEA_FLOOR : level * STEP;
}

/** The drawn ground has this many facets per tile side. Rapier's heightfield uses the same grid. */
export const SUB = 4;

/**
 * Slope at the middle of three samples, limited so the curve never overshoots them: zero at
 * peaks, dips and next to level ground. That keeps flat tiles exactly flat.
 */
function slope(a: number, b: number, c: number): number {
  const l = b - a, r = c - b;
  return l * r <= 0 ? 0 : (2 * l * r) / (l + r);
}

/** Smooth curve from b to c (t in 0..1), with a and d as the neighbours either side. */
function curve(a: number, b: number, c: number, d: number, t: number): number {
  if (b === c) return b;
  const m0 = slope(a, b, c), m1 = slope(b, c, d), t2 = t * t, t3 = t2 * t;
  return b * (2 * t3 - 3 * t2 + 1) + m0 * (t3 - 2 * t2 + t) + c * (3 * t2 - 2 * t3) + m1 * (t3 - t2);
}

/**
 * Terrain surface height in world units at a fractional tile position. A monotone cubic
 * surface through the vertex heights: hills roll and coasts curve, flat tiles stay exactly
 * flat (homes sit level), and nothing rises above or dips below the heights the sim uses.
 */
export function surfaceY(S: State, x: number, z: number): number {
  const x0 = Math.floor(x), z0 = Math.floor(z), fx = x - x0, fz = z - z0, H = S.h;
  const row = (k: number): number => {
    const zz = z0 + k;
    return curve(yOf(H[idx(x0 - 1, zz)]!), yOf(H[idx(x0, zz)]!), yOf(H[idx(x0 + 1, zz)]!), yOf(H[idx(x0 + 2, zz)]!), fx);
  };
  return curve(row(-1), row(0), row(1), row(2), fz);
}

/** The surface you would stand on: terrain, or the water where it is deeper. */
export function standY(S: State, x: number, z: number): number {
  return Math.max(surfaceY(S, x, z), WATER_Y);
}
