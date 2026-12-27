import { type BufferGeometry, LatheGeometry, Vector2 } from 'three';
import { Kit } from './kit';

/** Our tribe is blue (the user's choice): flags and trims use the prototype's TRIBE blues. */
export const TRIBE_BLUE = ['#3f6fc4', '#3566b0', '#4a7fd6', '#2f5ea8'];
/** The Red tribe wears terracotta (the user's choice). */
export const TRIBE_RED = ['#c4573f', '#b04a35', '#d6694d', '#a8442f'];

/** A shrine's floating crystal (lit separately so it can glow). */
export function crystalGeo(): BufferGeometry {
  const k = new Kit();
  // a tall six-sided crystal with two shards beside it, each face its own shade
  const shades = ['#cfcfcf', '#f4f4f4', '#a8a8a8', '#e2e2e2', '#ffffff', '#bcbcbc']; // tinted per tribe
  for (const [x, y, z, r, h, lean] of [[0, 0, 0, 0.062, 0.3, 0], [0.085, -0.05, 0.02, 0.028, 0.13, -0.25], [-0.075, -0.06, -0.035, 0.024, 0.11, 0.3]] as const) {
    const prof = [[0, -h / 2], [r, -h * 0.2], [r * 0.92, h * 0.22], [0, h / 2]];
    const g = new LatheGeometry(prof.map(([a, b]) => new Vector2(a!, b!)), 6).toNonIndexed();
    g.computeVertexNormals();
    k.add(g, (_f, _n, c) => shades[(((Math.floor(((Math.atan2(c.z - z, c.x - x) + Math.PI) / (Math.PI * 2)) * 6) + (c.y - y > h * 0.2 ? 2 : c.y - y < -h * 0.2 ? 4 : 0)) % 6) + 6) % 6]!, { pos: [x, y, z], rot: [0, 0, lean] });
  }
  return k.build();
}
