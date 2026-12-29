import { Color, Vector3, type Camera, type Scene } from 'three';
import { wd, wrap } from '../sim/world';
import { CELL, Sprites } from './sprites';

/** One bit in the air. Places are on the torus; `y` is world height. */
export interface Bit {
  cell: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Seconds it lasts, and before it shows. */
  life: number;
  wait: number;
  /** Its size at first and at last. */
  s0: number;
  s1: number;
  /** Pulled down by this much, and slowed by this much a second. */
  g: number;
  drag: number;
  /** Colour at first and at last; above 1 it glows. */
  c0: Color;
  c1: Color;
  alpha: number;
  /** Does daylight fall on it (or does it shine by itself)? */
  lit: boolean;
  spin: number;
  turn: number;
  /** Drawn out along the way it is going: this many times longer than wide. */
  long: number;
  /** What it does on the ground: nothing (goes through), dies, or bounces with this much left. */
  floor: number;
  /** Swirls about in the air by this much. */
  curl: number;
}
const BASE: Omit<Bit, 'x' | 'y' | 'z' | 'c0' | 'c1'> = { cell: CELL.star, vx: 0, vy: 0, vz: 0, life: 1, wait: 0, s0: 0.1, s1: 0.1, g: 0, drag: 0, alpha: 1, lit: false, spin: 0, turn: 0, long: 1, floor: -1, curl: 0 };

const right = new Vector3(), up = new Vector3(), v = new Vector3(), col = new Color();

/** Everything small that miracles throw about: sparks, drops, flames, smoke, petals. One draw call, `cap` at most. */
export class Bits {
  private all: (Bit & { t: number })[] = [];
  private S: Sprites;

  constructor(scene: Scene, readonly cap: number, order = 6) {
    this.S = new Sprites(scene, cap, order);
  }

  get count(): number {
    return this.all.length;
  }
  clear(): void {
    this.all.length = 0;
  }

  add(b: Partial<Omit<Bit, 'c1'>> & Pick<Bit, 'x' | 'y' | 'z' | 'c0'> & { c1?: Color | undefined }): void {
    if (this.all.length >= this.cap) return;
    this.all.push({ ...BASE, ...b, c1: b.c1 ?? b.c0, x: wrap(b.x), z: wrap(b.z), t: -(b.wait ?? 0) });
  }

  /** `day` is how much light there is for what doesn't shine. */
  update(dt: number, fx: number, fz: number, cam: Camera, day: number, ground: (x: number, z: number) => number): void {
    const S = this.S, e = cam.matrixWorld.elements, shade = 0.16 + 0.84 * day;
    right.set(e[0]!, e[1]!, e[2]!);
    up.set(e[4]!, e[5]!, e[6]!);
    S.begin();
    let n = 0;
    for (const b of this.all) {
      if ((b.t += dt) >= b.life) continue;
      this.all[n++] = b;
      if (b.t < 0) continue;
      const slow = Math.exp(-b.drag * dt), u = b.t / b.life;
      b.vx *= slow;
      b.vz *= slow;
      b.vy = b.vy * slow - b.g * dt;
      if (b.curl) {
        const a = b.t * 4 + b.spin;
        b.vx += Math.cos(a) * b.curl * dt;
        b.vz += Math.sin(a) * b.curl * dt;
      }
      b.x = wrap(b.x + b.vx * dt);
      b.y += b.vy * dt;
      b.z = wrap(b.z + b.vz * dt);
      if (b.floor >= 0 && b.vy < 0) {
        const g = ground(b.x, b.z);
        if (b.y < g) {
          if (b.floor === 0) {
            b.t = b.life;
            continue;
          }
          b.y = g;
          b.vy *= -b.floor;
          b.vx *= 0.6;
          b.vz *= 0.6;
        }
      }
      b.spin += b.turn * dt;
      const soft = b.cell === CELL.puff || b.cell === CELL.steam || b.cell === CELL.fire;
      let size = b.s0 + (b.s1 - b.s0) * Math.sqrt(u), spin = b.spin, squash = 1;
      if (b.long > 1) {
        v.set(b.vx, b.vy, b.vz);
        const a = v.dot(right), c = v.dot(up), seen = Math.min(1, Math.hypot(a, c) / (v.length() + 1e-4) + 0.12), long = 1 + (b.long - 1) * seen;
        spin = Math.atan2(c, a);
        size *= long;
        squash = 1 / long;
      }
      const alpha = b.alpha * (soft ? Math.min(1, u * 9) * (1 - u) ** 1.1 : Math.min(1, (1 - u) * 2.6));
      S.put(b.cell, fx + wd(fx, b.x), b.y, fz + wd(fz, b.z), size, col.copy(b.c0).lerp(b.c1, Math.min(1, u * 1.15)), alpha, spin, squash, b.lit ? shade : 1);
    }
    this.all.length = n;
    S.end();
  }
}
