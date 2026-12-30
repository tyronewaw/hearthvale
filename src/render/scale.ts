import { SMALL, idx, type State } from '../sim/world';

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

/** Where the waterline crosses the last step down into the sea wanders in and out a little, so coasts don't follow the tiles. */
function wander(x: number, z: number): number {
  const a = (x * 2 * Math.PI) / SMALL, b = (z * 2 * Math.PI) / SMALL; // (it comes round again just as well on a big planet)
  return (Math.sin(a * 13 + b * 9) + Math.sin(b * 17 - a * 6 + 1.7) + Math.sin(a * 27 + b * 22 + 0.6) * 0.8 + Math.sin(b * 31 - a * 25 + 3.1) * 0.8) / 3.6;
}

/**
 * The shape of a beach: between dry land and the sea bed the ground runs down in a long hollow curve, nearly level
 * where the waves wash, and only then drops away. Its two ends stay where they were.
 */
function shelve(y: number, x: number, z: number): number {
  if (y >= STEP - 1e-6 || y <= SEA_FLOOR + 1e-6) return y;
  // (half way back to an even slope, so the sand has no rounded lip)
  const r = (STEP - y) / (STEP - SEA_FLOOR), s = (r + 0.5 - Math.sin(Math.asin(1 - 2 * r) / 3)) / 2, wet = 0.68 + 0.16 * wander(x, z);
  if (s < wet) {
    const u = 1 - s / wet;
    return WATER_Y + (STEP - WATER_Y) * (0.4 * u + 0.6 * u ** 1.6);
  }
  const u = (s - wet) / (1 - wet);
  return WATER_Y - (WATER_Y - SEA_FLOOR) * (0.25 * u + 0.75 * u ** 1.5);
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
  return shelve(curve(row(-1), row(0), row(1), row(2), fz), x, z);
}

/** The surface you would stand on: terrain, or the water where it is deeper. */
export function standY(S: State, x: number, z: number): number {
  return Math.max(surfaceY(S, x, z), WATER_Y);
}

/**
 * How big the hand is, seen from that far off. Measured from pictures of Black & White 2: close to, it is little longer than a
 * villager is tall (a seventh of the screen's height); over a street a tenth; and from high up it dwindles, though never to a speck.
 */
export const handSize = (dist: number): number => Math.min(5.6, 0.3 + dist * 0.095);
