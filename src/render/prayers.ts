/**
 * What rises from people praying because the banner called them: a thin warm light, a mote or two from each as the wave
 * of the prayer lifts their arms, drawn to the hand of their god when it is near and otherwise straight up.
 * Nothing is kept between frames: where a mote is follows from who sent it and the time.
 */
import { Color, type Scene } from 'three';
import { feeling } from '../sim/belief';
import { hash2 } from '../sim/rng';
import { wd, type State, type Vill } from '../sim/world';
import { sight } from './casters';
import { surfaceY } from './scale';
import { CELL, Sprites } from './sprites';

/** One prayer, arms up and brow to the ground: seconds. It runs outwards from the fire or the altar, so far a second. */
export const WAVE = 6.4, RIPPLE = 2.6;
/** Where in the prayer somebody is: seconds since they last began it. */
export const beatOf = (v: Vill, time: number): number => {
  const e = v.vigil!, d = Math.hypot(wd(e.to[0], v.x), wd(e.to[1], v.y));
  return time - d / RIPPLE + ((hash2(v.id, 17) % 100) / 100 - 0.5) * 0.3;
};
const LOVE = new Color('#ffbe55'), DREAD = new Color('#ff7a35');
const MOST = 260, RISE = 3.4, HAND = 9;

export class Prayers {
  private sprites: Sprites;
  /** 0..1, so the light comes and goes with the crowd. */
  private glow = 0;

  constructor(scene: Scene) {
    this.sprites = new Sprites(scene, MOST, 4);
  }

  update(S: State, fx: number, fz: number, time: number, dt: number, dist: number, hand: { x: number; y: number; z: number } | null): void {
    const P = this.sprites, at = S.vills.filter((v) => v.vigil && v.st === 'pray' && !v.mv);
    this.glow += ((at.length ? 1 : 0) - this.glow) * Math.min(1, dt * 1.5);
    P.begin();
    // from high up each mote is a point of light, and a little bigger so the prayer still shows
    const each = at.length > 130 || dist > 40 ? 1 : 2, size = 0.03 + Math.min(0.1, dist * 0.0016);
    let left = MOST;
    for (const v of at) {
      const px = fx + wd(fx, v.x), pz = fz + wd(fz, v.y), y = surfaceY(S, v.x, v.y);
      if (left <= 0 || !sight.sees(px, y + 1, pz, 2)) continue;
      const beat = beatOf(v, time) / WAVE, dread = feeling(v) < -0.25;
      for (let k = 0; k < each; k++) {
        // it leaves the hands as they are highest, and is gone before the next
        const u = ((((beat - 0.3 - k * 0.09) % 1) + 1) % 1) * (WAVE / RISE);
        if (u >= 1) continue;
        const h = hash2(v.id * 3 + k, Math.floor(beat - 0.3 - k * 0.09)), sway = (h % 628) / 100, e = u * u;
        let x = px + Math.cos(sway + u * 2.2) * 0.1 * u + Math.cos(v.face) * 0.1, z = pz + Math.sin(sway + u * 2.2) * 0.1 * u + Math.sin(v.face) * 0.1, up = y + 0.62 + u * (1.1 + ((h >>> 10) % 100) / 110);
        if (hand) {
          const hx = fx + wd(fx, hand.x), hz = fz + wd(fz, hand.z), pull = e * Math.max(0, 1 - Math.hypot(hx - px, hz - pz) / HAND);
          x += (hx - x) * pull;
          z += (hz - z) * pull;
          up += (hand.y - up) * pull;
        }
        const fade = Math.min(1, u * 6) * Math.pow(1 - u, 0.8) * this.glow;
        P.put(CELL.star, x, up, z, size * (0.8 + ((h >>> 4) % 50) / 100), dread ? DREAD : LOVE, fade, 0, 4.2 - 2.6 * e, 1.15);
        left--;
      }
    }
    P.end();
  }
}
