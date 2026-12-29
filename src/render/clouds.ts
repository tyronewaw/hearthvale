import { Color, Vector3, type Scene } from 'three';
import { Rng } from '../sim/rng';
import { N, wd, wrap } from '../sim/world';
import { CLOUD_SHADE, type Post } from './post';
import { bendDrop } from './bend';
import { skyUniforms } from './skycolour';
import { CELL, Sprites } from './sprites';

interface Puff { x: number; y: number; z: number; r: number; spin: number }
interface Cloud { x: number; z: number; y: number; s: number; speed: number; puffs: Puff[] }

const c = new Color();
const DAY_HI = new Color('#ffffff'), DAY_LO = new Color('#b4c3d8'), DUSK_HI = new Color('#ffc9a0'), DUSK_LO = new Color('#b0758e');
const NIGHT_HI = new Color('#5d6a96'), NIGHT_LO = new Color('#2a335a'), MOONLIT = new Color('#dfe7ff');
const eye = new Vector3();

/** Heaped clouds of soft puffs drifting round the planet, each with its own shadow on the land. */
export class Clouds {
  private sprites: Sprites;
  private clouds: Cloud[] = [];

  constructor(scene: Scene, count: number) {
    const R = new Rng(99);
    for (let i = 0; i < count; i++) {
      const puffs: Puff[] = [], n = 13 + Math.floor(R.next() * 6), long = 1.5 + R.next() * 1.1;
      for (let j = 0; j < n; j++) {
        // heaped in the middle, flat underneath
        const a = R.next() * 6.28, d = Math.sqrt(R.next()), e = 1 - d;
        puffs.push({ x: Math.cos(a) * d * long, z: Math.sin(a) * d * 0.95, y: R.next() * e * 0.95, r: 0.55 + e * 0.5 + R.next() * 0.2, spin: R.next() * 6.28 });
      }
      this.clouds.push({ x: R.next() * N, z: R.next() * N, y: 9.5 + R.next() * 3.5, s: 1.3 + R.next() * 1.1, speed: 0.25 + R.next() * 0.35, puffs });
    }
    this.sprites = new Sprites(scene, count * 20, 5);
  }

  /** `sun` points at the key light; `cam` is the camera, for drawing the farthest first. */
  update(time: number, fx: number, fz: number, dist: number, night: number, dusk: number, sun: Vector3, cam: Vector3, post: Post | null): void {
    const S = this.sprites, day = 1 - night;
    const at = this.clouds.map((k) => {
      const x = fx + wd(fx, wrap(k.x + time * k.speed)), z = fz + wd(fz, k.z);
      return { k, x, z, d: (x - cam.x) ** 2 + (z - cam.z) ** 2 };
    }).sort((a, b) => b.d - a.d);
    S.begin();
    for (const { k, x, z } of at) {
      // clouds part over whatever you are looking at, and thin away into the haze
      const r = Math.hypot(x - fx, z - fz), near = Math.min(1, Math.max(0, (r - 7 - dist * 0.12) / (6 + dist * 0.22))), far = Math.min(1, Math.max(0, (62 + dist * 0.3 - r) / 16));
      // from high up, look through a cloud at the ground behind it: the ones that would hide what you're looking at part too
      const deep = cam.y > k.y + 1 ? cam.y / (cam.y - k.y) : 0, over = deep ? Math.hypot(cam.x + (x - cam.x) * deep - fx, cam.z + (z - cam.z) * deep - fz) : 1e9;
      const alpha = near * near * (3 - 2 * near) * far * Math.min(1, Math.max(0, (over - dist * 0.7) / (dist * 0.5)));
      if (alpha <= 0) continue;
      // a cloud that drifts across the moon lights up at the edges
      eye.set(x - cam.x, k.y - bendDrop(x, z) - cam.y, z - cam.z).normalize();
      const moon = skyUniforms.uMoonUp.value * Math.max(0, eye.dot(skyUniforms.uMoon.value)) ** 24;
      const low = Math.min(1, Math.max(0, (r - 16) / 34)) * Math.min(1, Math.max(0, 1 - (eye.y - 0.02) / 0.3));
      for (const p of k.puffs) {
        const top = Math.min(1, p.y * 0.75 + 0.35 + p.x * sun.x * 0.12);
        c.copy(DAY_LO).lerp(DAY_HI, top).lerp(DUSK_LO, dusk * (1 - top) * 0.9).lerp(DUSK_HI, dusk * top * 0.9);
        c.lerp(NIGHT_LO, night * (1 - top)).lerp(NIGHT_HI, night * top).lerp(MOONLIT, moon * (0.45 + 0.55 * top));
        // low and far off, it takes the colour of the haze
        c.lerp(skyUniforms.uHaze.value, low * (0.75 - 0.3 * top));
        S.put(CELL.puff, x + p.x * k.s * 1.25, k.y + p.y * k.s, z + p.z * k.s, p.r * k.s * 1.5, c, alpha * (0.92 - 0.86 * low), p.spin * 0.08 - 0.25, 0.86, 1.05 + moon * 1.6);
      }
    }
    S.end();
    if (!post) return;
    for (let i = 0; i < CLOUD_SHADE; i++) {
      const a = at[at.length - 1 - i], v = post.clouds[i]!;
      if (!a) v.set(0, 0, 0, 0);
      else {
        const l = a.k.y / Math.max(0.35, sun.y);
        v.set(a.x - sun.x * l, a.z - sun.z * l, a.k.s * 3.4, Math.min(1, sun.y * 2.2) * day);
      }
    }
  }
}
