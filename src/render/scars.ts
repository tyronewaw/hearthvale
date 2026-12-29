import { DataTexture, FloatType, LinearFilter, NearestFilter, RGBAFormat, RedFormat, RepeatWrapping, UnsignedByteType } from 'three';
import { N, wd, type State } from '../sim/world';
import { wonderUniforms } from './ground';

/** Texels to a tile, and how often the map is worked over (seconds). */
const FINE = 2, G = N * FINE, BEAT = 0.05;
/** What each channel holds: soot, wet, firelight and holy light. And how long it takes to go by itself (seconds). */
export const Scar = { soot: 0, wet: 1, glow: 2, holy: 3 } as const;
export type Rgb = readonly [number, number, number];
const LAST = [70, 16, 0.22, 0.9];

/**
 * What miracles leave on the ground: a map of the whole planet, read by the earth, the grass, the trees and the wheat.
 * Only the texels with something on them are ever touched, and nothing at all once they have all faded.
 */
export class Scars {
  private now = new Float32Array(G * G * 4);
  private px = new Uint8Array(G * G * 4);
  private tex = new DataTexture(this.px, G, G, RGBAFormat, UnsignedByteType);
  private live = new Set<number>();
  private due = 0;
  private born = new Float32Array(N * N).fill(-1e6);
  private bTex = new DataTexture(this.born, N, N, RedFormat, FloatType);
  private rings: { x: number; z: number; to: number; t: number; d: number; wide: number; col: Rgb; clean: boolean }[] = [];
  private burntWas = 0;

  constructor() {
    this.tex.wrapS = this.tex.wrapT = RepeatWrapping;
    this.tex.magFilter = this.tex.minFilter = LinearFilter;
    this.tex.needsUpdate = true;
    this.bTex.minFilter = this.bTex.magFilter = NearestFilter;
    this.bTex.needsUpdate = true;
    wonderUniforms.uWonder.value = this.tex;
    wonderUniforms.uBorn.value = this.bTex;
  }

  clear(): void {
    this.now.fill(0);
    this.px.fill(0);
    this.live.clear();
    this.born.fill(-1e6);
    this.rings.length = 0;
    this.tex.needsUpdate = this.bTex.needsUpdate = true;
  }

  /** At least this much of something, thinning towards radius r (torus x/z). `hard` 0..1 is how much of the disc is full strength. */
  dab(ch: number, x: number, z: number, r: number, k: number, hard = 0.3): void {
    const R = Math.ceil(r * FINE) + 1, cx = x * FINE, cz = z * FINE;
    for (let j = -R; j <= R; j++)
      for (let i = -R; i <= R; i++) {
        const X = Math.floor(cx) + i, Z = Math.floor(cz) + j, d = Math.hypot(X + 0.5 - cx, Z + 0.5 - cz) / (r * FINE);
        if (d >= 1) continue;
        const e = Math.min(1, (1 - d) / (1 - hard)), t = (((Z % G) + G) % G) * G + (((X % G) + G) % G), o = t * 4 + ch, v = k * e * e * (3 - 2 * e);
        if (v > this.now[o]!) {
          this.now[o] = v;
          this.live.add(t);
        }
      }
  }

  /** Wipe some of it away again (water on soot). */
  wash(ch: number, x: number, z: number, r: number, k: number): void {
    const R = Math.ceil(r * FINE), cx = Math.floor(x * FINE), cz = Math.floor(z * FINE);
    for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) if (i * i + j * j <= R * R) {
      const o = ((((cz + j) % G) + G) % G) * G * 4 + ((((cx + i) % G) + G) % G) * 4 + ch;
      this.now[o] = this.now[o]! * (1 - k);
    }
  }

  /** Light running out over the ground to about radius `to`, in `d` seconds: with a torn front, or (`clean`) as a perfect ring. */
  ring(x: number, z: number, to: number, d: number, col: Rgb, wide = 0.5, clean = false): void {
    if (this.rings.length >= 4) this.rings.shift();
    this.rings.push({ x, z, to, t: 0, d, wide, col, clean });
  }

  /** Trees that have just sprung up on these tiles grow from nothing, those nearest (x, z) first. */
  sprout(tiles: readonly number[], x: number, z: number, now: number): void {
    for (const t of tiles) this.born[t] = now + Math.hypot(wd(x, (t % N) + 0.5), wd(z, ((t / N) | 0) + 0.5)) * 0.16 + ((t * 7919) % 97) / 260;
    this.bTex.needsUpdate = true;
  }

  update(S: State, dt: number): void {
    const u = wonderUniforms;
    this.rings = this.rings.filter((r) => (r.t += dt) < r.d);
    for (let i = 0; i < 4; i++) {
      const r = this.rings[i], q = r ? r.t / r.d : 0, out = 1 - (1 - q) * (1 - q);
      u.uRingAt.value[i]!.set(r?.x ?? 0, r?.z ?? 0, r ? r.to * out : 0, r ? r.wide * (0.5 + q) * (r.clean ? -1 : 1) : 0);
      const k = r ? (1 - q) ** 1.4 : 0;
      const [cr, cg, cb] = r?.col ?? [0, 0, 0];
      u.uRingCol.value[i]!.set(cr * k, cg * k, cb * k);
    }
    u.uRings.value = this.rings.length;
    this.due -= dt;
    if (this.due > 0) return;
    const step = BEAT - this.due;
    this.due = BEAT;
    // burnt trees and wheat keep their soot until the sim says they have come back
    let burnt = 0;
    for (const k in S.burnt) {
      burnt++;
      const t = Number(k);
      if (S.burnt[t]! > S.t) this.dab(Scar.soot, (t % N) + 0.5, ((t / N) | 0) + 0.5, 0.95, 0.95, 0.5);
    }
    if (!this.live.size && burnt === this.burntWas) return;
    this.burntWas = burnt;
    const gone = LAST.map((s) => step / s), glowK = Math.exp(-step / LAST[2]!), holyK = Math.exp(-step / LAST[3]!);
    for (const t of this.live) {
      const o = t * 4;
      let left = 0;
      for (let ch = 0; ch < 4; ch++) {
        let v = this.now[o + ch]!;
        this.px[o + ch] = Math.min(255, Math.round(v * 255));
        v = ch < 2 ? v - gone[ch]! : v * (ch === 2 ? glowK : holyK);
        this.now[o + ch] = v < 0.004 ? 0 : v;
        left += this.now[o + ch]! + this.px[o + ch]!;
      }
      if (!left) this.live.delete(t);
    }
    this.tex.needsUpdate = true;
  }
}
