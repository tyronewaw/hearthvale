/**
 * What rises from people praying because the banner called them: points of light, let go as the wave of the prayer lifts
 * their arms, that gather in the carved sun on the banner's pole and run on from there to the hand of their god. Those
 * who pray in dread give embers, which creep along the ground and climb the pole. From high up it is one tall soft light.
 * Nothing is kept between frames: where a light is follows from who sent it and the time.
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
/** Whether they pray because they dare not stay away. */
export const inDread = (v: Vill): boolean => feeling(v) < -0.3;
/** Where in the prayer somebody is: seconds since they last began it. Love keeps time; dread is ragged. */
export const beatOf = (v: Vill, time: number): number => {
  const e = v.vigil!, d = Math.hypot(wd(e.to[0], v.x), wd(e.to[1], v.y));
  return time - d / RIPPLE + ((hash2(v.id, 17) % 100) / 100 - 0.5) * (inDread(v) ? 3 : 0.3);
};

export const LOVE = new Color('#ffdf9c'), DREAD = new Color('#ff6424');
const AMBER = new Color('#ffb443'), tint = new Color(), deep = new Color();
/** Lights drawn at most, how far from the banner they still fly to it (others go to their own altar), and how near the hand has to be. */
const MOST = 620, SUN = 13, HAND = 16;
const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export class Prayers {
  private sprites: Sprites;
  /** 0..1: how much prayer there is, and 0..1: how much of it is dread. Both come and go slowly. */
  glow = 0;
  dread = 0;

  constructor(scene: Scene) {
    this.sprites = new Sprites(scene, MOST, 4);
  }

  /** `sun` is the carved sun on the pole, in the drawn world (not bent). */
  update(S: State, fx: number, fz: number, time: number, dt: number, dist: number, sun: { x: number; y: number; z: number } | null, hand: { x: number; y: number; z: number } | null): void {
    const P = this.sprites, at = S.vills.filter((v) => v.vigil && v.st === 'pray' && !v.mv), slow = Math.min(1, dt * 1.2);
    // a small village at prayer shines as brightly as a big one
    this.glow += ((at.length ? 0.25 + 0.75 * Math.min(1, at.length / (4 + 0.3 * S.popNow)) : 0) - this.glow) * slow;
    if (at.length) this.dread += (at.filter(inDread).length / at.length - this.dread) * slow;
    P.begin();
    if (this.glow > 0.01) {
      this.motes(S, at, fx, fz, time, dist, sun);
      if (sun) this.gathered(S, at, fx, fz, time, dist, sun, hand);
    }
    P.end();
  }

  private motes(S: State, at: Vill[], fx: number, fz: number, time: number, dist: number, sun: { x: number; y: number; z: number } | null): void {
    const P = this.sprites, each = dist > 45 ? 1 : at.length > 90 ? 2 : 3, size = 0.055 + Math.min(0.12, dist * 0.0022), show = 1 - 0.6 * smooth(35, 70, dist);
    let left = MOST - 90;
    for (const v of at) {
      const px = fx + wd(fx, v.x), pz = fz + wd(fz, v.y), y = surfaceY(S, v.x, v.y);
      if (left < each * 3) break;
      if (!sight.sees(px, y + 1, pz, 3)) continue;
      const beat = beatOf(v, time) / WAVE, dread = inDread(v), near = sun ? Math.hypot(sun.x - px, sun.z - pz) : 1e9, own = near > SUN;
      const tx = own ? fx + wd(fx, v.vigil!.to[0]) : sun!.x, tz = own ? fz + wd(fz, v.vigil!.to[1]) : sun!.z, ty = own ? y + 1.9 : sun!.y, d = Math.hypot(tx - px, tz - pz), fly = Math.min(WAVE * 0.96, 3 + d * 0.34);
      for (let k = 0; k < each; k++) {
        const from = beat - (dread ? 0.1 : 0.3) - k * 0.11, u = (((from % 1) + 1) % 1) * (WAVE / fly);
        if (u >= 1) continue;
        const h = hash2(v.id * 3 + k, Math.floor(from)), a = (h % 628) / 100, wide = 0.25 + ((h >>> 10) % 100) / 180, big = size * (0.75 + ((h >>> 4) % 50) / 90), sx = px + Math.cos(v.face) * 0.12, sz = pz + Math.sin(v.face) * 0.12;
        // a point of light with two fainter ones close behind it
        for (let tail = 0; tail < 3; tail++) {
          const w = u - tail * 0.022;
          if (w <= 0) break;
          const e = w * (0.35 + 0.65 * w), bow = Math.sin(e * Math.PI), sway = a + w * 3;
          const X = sx + (tx - sx) * e + Math.cos(sway) * wide * bow, Z = sz + (tz - sz) * e + Math.sin(sway) * wide * bow;
          // love goes up in an arc; dread keeps low, and climbs the pole at the last
          const Y = dread ? y + 0.1 + 0.07 * Math.sin(w * 19 + a) + (ty - y - 0.1) * smooth(0.72, 1, e) : y + 0.72 + (ty - y - 0.72) * e + (0.5 + wide) * bow * (1 - e * 0.5);
          const fade = Math.min(1, w * 9) * (1 - smooth(0.93, 1, w)) * show * (1 - tail * 0.34);
          P.put(CELL.star, X, Y, Z, big * (1 - tail * 0.2), dread ? DREAD : LOVE, fade, 0, 1, dread ? 1.3 : 1.35);
          left--;
        }
      }
    }
  }

  /** The light about the carved sun, the stream from it to the hand, and the tall light over it all from high up. */
  private gathered(S: State, at: Vill[], fx: number, fz: number, time: number, dist: number, sun: { x: number; y: number; z: number }, hand: { x: number; y: number; z: number } | null): void {
    const P = this.sprites, g = this.glow, beat = 0.9 + 0.1 * Math.sin(time * 1.9);
    tint.copy(LOVE).lerp(DREAD, this.dread);
    deep.copy(AMBER).lerp(DREAD, this.dread);
    P.put(CELL.star, sun.x, sun.y, sun.z, 1.15 * beat, deep, 0.42 * g);
    if (hand) {
      const dx = hand.x - sun.x, dy = hand.y - sun.y, dz = hand.z - sun.z, d = Math.hypot(dx, dy, dz), n = Math.round(6 + 12 * g), show = g * (1 - smooth(HAND * 0.7, HAND, d)) * smooth(0.4, 1.4, d);
      if (show > 0.02) for (let i = 0; i < n; i++) {
        const u = (time * Math.min(0.5, 2.6 / Math.max(2, d)) + i / n) % 1, a = i * 2.4 + time * 0.7, bow = Math.sin(u * Math.PI), r = 0.1 + 0.16 * bow;
        P.put(CELL.star, sun.x + dx * u + Math.cos(a) * r, sun.y + dy * u + bow * (0.25 + d * 0.06) + Math.sin(a) * r * 0.6, sun.z + dz * u + Math.sin(a) * r, (0.06 + dist * 0.0016) * (0.8 + (i % 3) * 0.25), tint, show * Math.min(1, u * 8) * (1 - smooth(0.9, 1, u)), 0, 1, 1.35);
      }
    }
    // from high up single lights are lost: a slow tall light over the fire, and a smaller one over each altar in use
    const far = smooth(20, 42, dist) * g;
    if (far < 0.02) return;
    const wide = 1 + dist * 0.024, tall = (this.dread > 0.5 ? 0.62 : 1) * (4.5 + dist * 0.085);
    const column = (x: number, y: number, z: number, k: number) => {
      P.put(CELL.star, x, y + tall * k * 0.55, z, wide * k, deep, (0.95 - 0.3 * this.dread) * far, 0, (tall * k) / (wide * k));
      P.put(CELL.star, x, y + tall * k * 0.5, z, wide * k * 0.4, tint, 0.95 * far * beat, 0, (tall * k * 0.92) / (wide * k * 0.4), 1.25);
      for (let i = 0; i < 5; i++) {
        const u = (time * 0.13 + i / 5) % 1;
        P.put(CELL.star, x + Math.cos(i * 2.3 + time * 0.4) * wide * 0.3 * k, y + u * tall * 1.35 * k, z + Math.sin(i * 2.3 + time * 0.4) * wide * 0.3 * k, (0.1 + dist * 0.003) * k, tint, far * Math.sin(u * Math.PI), 0, 1, 1.3);
      }
    };
    column(sun.x, sun.y - 1.2, sun.z, 1);
    const seen = new Set<string>();
    for (const v of at) {
      const [tx, tz] = v.vigil!.to, x = fx + wd(fx, tx), z = fz + wd(fz, tz), id = tx + ',' + tz;
      if (seen.has(id) || seen.size > 6 || Math.hypot(x - sun.x, z - sun.z) < 4) continue;
      seen.add(id);
      column(x, surfaceY(S, tx, tz) + 0.8, z, 0.6);
    }
  }
}
