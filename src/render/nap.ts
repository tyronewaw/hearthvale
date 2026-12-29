import { DataTexture, LinearFilter, RGBAFormat, RepeatWrapping, UnsignedByteType } from 'three';
import { N, wrap } from '../sim/world';
import { groundUniforms } from './ground';

/** Texels to a tile, and how long flattened grass takes to spring back (seconds). */
const FINE = 4, G = N * FINE, SPRING = 14;

/**
 * Which way the grass lies where the hand has been over it: a map of the whole planet, read by the ground and
 * the grass. It is only touched while something is flat, and then only the rows that are.
 */
export class Nap {
  private lay = new Float32Array(G * G * 2);
  private px = new Uint8Array(G * G * 4).fill(128);
  private tex = new DataTexture(this.px, G, G, RGBAFormat, UnsignedByteType);
  /** Texels that aren't upright again yet. */
  private bent = new Set<number>();
  private beat = 0;

  constructor() {
    this.tex.wrapS = this.tex.wrapT = RepeatWrapping;
    this.tex.magFilter = this.tex.minFilter = LinearFilter;
    this.tex.needsUpdate = true;
    groundUniforms.uNap.value = this.tex;
  }

  /** The palm has gone from (x, z) by (dx, dz) with this radius: the grass lies down along the way it went, `hard` 0..1. */
  sweep(x: number, z: number, dx: number, dz: number, r: number, hard: number): void {
    const len = Math.hypot(dx, dz);
    if (len < 1e-4 || len > 6) return;
    const ux = dx / len, uz = dz / len, steps = Math.ceil(len / (r * 0.35)), R = Math.ceil(r * FINE) + 1;
    for (let s = 1; s <= steps; s++) {
      const cx = (x + (dx * s) / steps) * FINE, cz = (z + (dz * s) / steps) * FINE;
      for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
        const X = Math.floor(cx) + i, Z = Math.floor(cz) + j, d = Math.hypot(X + 0.5 - cx, Z + 0.5 - cz) / (r * FINE);
        if (d > 1) continue;
        const k = (1 - d * d) * hard * 0.6, t = (Math.floor(wrap(Z / FINE) * FINE) * G + Math.floor(wrap(X / FINE) * FINE)), o = t * 2;
        // parted a little to either side, like the wake of a boat
        const side = ((X + 0.5 - cx) * -uz + (Z + 0.5 - cz) * ux) / (r * FINE);
        this.lay[o] = this.lay[o]! + (ux - uz * side * 0.7 - this.lay[o]!) * k;
        this.lay[o + 1] = this.lay[o + 1]! + (uz + ux * side * 0.7 - this.lay[o + 1]!) * k;
        this.bent.add(t);
      }
    }
  }

  update(dt: number): void {
    if (!this.bent.size || (this.beat = (this.beat + 1) % 2)) return;
    const keep = Math.exp((-dt * 2) / (SPRING / 3));
    for (const t of this.bent) {
      const o = t * 2, a = (this.lay[o]! *= keep), b = (this.lay[o + 1]! *= keep), up = Math.abs(a) + Math.abs(b) < 0.012;
      if (up) {
        this.lay[o] = this.lay[o + 1] = 0;
        this.bent.delete(t);
      }
      this.px[t * 4] = 128 + (up ? 0 : a * 127);
      this.px[t * 4 + 1] = 128 + (up ? 0 : b * 127);
    }
    this.tex.needsUpdate = true;
  }
}
