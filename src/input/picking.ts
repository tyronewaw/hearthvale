import { Vector3, type PerspectiveCamera, type Ray } from 'three';
import { MAXH, N, wrap, type State } from '../sim/world';
import { bendDrop } from '../render/bend';
import { STEP, standY } from '../render/scale';

export interface GroundHit {
  /** World position in the frame around the camera focus (not wrapped). */
  x: number;
  y: number;
  z: number;
  /** Nearest vertex, wrapped into [0, N). */
  vx: number;
  vz: number;
  /** Tile under the point, wrapped. */
  tx: number;
  tz: number;
}

/**
 * Find where a screen ray meets the bent, wrapped ground (or the water surface).
 * Marches the ray through the height slab, then bisects to the surface.
 */
export function pickGround(S: State, ray: Ray, maxT = 500): GroundHit | null {
  const o = ray.origin, d = ray.direction;
  const top = MAXH * STEP + 0.5;
  const below = (t: number) => {
    const x = o.x + d.x * t, z = o.z + d.z * t;
    return o.y + d.y * t <= standY(S, wrap(x), wrap(z)) - bendDrop(x, z);
  };
  // Skip straight to where the ray enters the slab under the highest possible ground.
  let t = 0;
  if (o.y > top) {
    if (d.y >= 0) return null;
    t = (o.y - top) / -d.y;
  }
  if (below(t)) return null;
  const step = 0.35;
  let prev = t;
  for (; t < maxT; t += step) {
    if (below(t)) break;
    prev = t;
  }
  if (t >= maxT) return null;
  let a = prev, b = t;
  for (let i = 0; i < 12; i++) {
    const m = (a + b) / 2;
    if (below(m)) b = m;
    else a = m;
  }
  const x = o.x + d.x * b, y = o.y + d.y * b, z = o.z + d.z * b;
  return {
    x, y, z,
    vx: wrap(Math.round(x)),
    vz: wrap(Math.round(z)),
    tx: wrap(Math.floor(x)),
    tz: wrap(Math.floor(z)),
  };
}

const foot = new Vector3(), head = new Vector3(), near = new Vector3(), side = new Vector3();
/** How a pointer's ray meets something: `off` is 0 through its middle, 1 at its edge and 2 as far outside it as counts; `t` is how far away. */
export interface Meet {
  off: number;
  t: number;
  /** The part of the thing nearest the ray (in the bent picture). */
  p: Vector3;
}
/** How far from a thing the pointer may be and still mean it, as a part of the view's height: as generous on a big screen as on a small one. */
export const NEARBY = 0.05;
/** Does the ray meet something upright (a post from `y0` to `y1`, `r` thick), or pass within `slack` of it (a part of the view's height)? */
export function meets(ray: Ray, cam: PerspectiveCamera, x: number, y0: number, y1: number, z: number, r: number, slack = NEARBY): Meet | null {
  // (dead on its middle, rounding can take the square a hair below nothing)
  const d = Math.sqrt(Math.max(0, ray.distanceSqToSegment(foot.set(x, y0, z), head.set(x, y1, z), near, side))), t = near.distanceTo(ray.origin);
  if (t < cam.near) return null;
  const over = (d - r) / ((slack * 2 * Math.tan((cam.fov * Math.PI) / 360) * t) / cam.zoom);
  return over > 1 ? null : { off: over <= 0 ? d / r : 1 + over, t, p: near.clone().sub(side).setLength(Math.min(d, r)).add(side) };
}
/** The better of two: what is under the pointer rather than beside it; of two under it, the one met more squarely or standing nearer; of two beside it, the closer. */
export const better = (a: Meet, b: Meet): boolean => (a.off > 1 || b.off > 1 ? a.off < b.off : a.off + a.t * 0.05 < b.off + b.t * 0.05);

/**
 * The tiles the ray passes low over, up to `tall` above the ground, on its way to where it meets the land. Things on them are
 * what the pointer may be on: a tree on a ridge has nothing behind it but the sky, or ground a long way off.
 */
export function tilesUnder(S: State, ray: Ray, end: number | null, tall: number): Set<number> {
  const out = new Set<number>(), o = ray.origin, d = ray.direction, last = end === null ? 70 : end + 1.6, top = MAXH * STEP + tall;
  let t = o.y > top ? (d.y < 0 ? (o.y - top) / -d.y : last) : 0;
  for (; t <= last; t += 0.7) {
    const x = o.x + d.x * t, z = o.z + d.z * t;
    if (o.y + d.y * t > standY(S, wrap(x), wrap(z)) - bendDrop(x, z) + tall + 0.6) continue;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) out.add(wrap(Math.floor(z) + j) * N + wrap(Math.floor(x) + i));
  }
  return out;
}
