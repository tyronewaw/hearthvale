import { BufferAttribute, type BufferGeometry } from 'three';

/** A bone as the rig file has it: name, parent, and where it lies in the resting body. */
export type BoneRow = [name: string, parent: number, x: number, y: number, z: number];

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const bump = (x: number, mid: number, wide: number): number => Math.exp(-(((x - mid) / wide) ** 2));

/** The four ways a body can go, and how much of each there is for a given fatness and brawn (-1..1). */
const WAYS = ['plump', 'thin', 'strong', 'soft'] as const;
type Way = (typeof WAYS)[number];
const shares = (fat: number, brawn: number): number[] => [Math.max(0, fat), Math.max(0, -fat), Math.max(0, brawn), Math.max(0, -brawn)];

/** How much thicker each length of limb gets, and where along it the swell is. */
const LIMBS: { from: string; to: string; mid: number; by: Record<Way, number> }[] = [
  { from: 'arm', to: 'fore', mid: 0.4, by: { plump: 0.3, thin: -0.36, strong: 0.62, soft: -0.16 } },
  { from: 'fore', to: 'hand', mid: 0.3, by: { plump: 0.2, thin: -0.3, strong: 0.45, soft: -0.1 } },
  { from: 'thigh', to: 'shin', mid: 0.4, by: { plump: 0.4, thin: -0.36, strong: 0.24, soft: 0.05 } },
  { from: 'shin', to: 'foot', mid: 0.35, by: { plump: 0.2, thin: -0.3, strong: 0.26, soft: -0.05 } },
];

/** One mesh that follows the body: where its points are, and how far each way takes them. */
interface Part {
  points: BufferAttribute[];
  rest: Float32Array[];
  ways: Float32Array[][];
  normal: { attr: BufferAttribute; rest: Float32Array; ways: Float32Array[] } | null;
  /** Where its curls are worked out (x, y, z, and how far it was turned there): more fleece grows over a belly, it isn't stretched. */
  laid: { attr: BufferAttribute; rest: Float32Array } | null;
}

/**
 * The clay under a creature's coat: a rounder belly, a tucked waist, a broader chest, thicker or thinner limbs. It moves the
 * points of the resting body themselves, now and then and a little at a time, so the shaders, shadows and coat need know nothing of it.
 */
export class Build {
  private parts: Part[] = [];
  private at = new Map<string, [number, number, number]>();
  private now = [0, 0, 0, 0];
  /** For each bone: 1 if it is of the trunk, and which limb it is part of. */
  private trunk: number[];
  private limb: (number | null)[];
  private side: number[];
  /** Bones that ride on the body without changing: the tail, or a tuft of one. */
  private rides: boolean[];

  /**
   * `paunch`: how much more of a belly it takes before it looks fat, for a creature with no coat to fill out. Without one, its coat
   * hangs like a skirt from the hips (fleece, feathers), and a wide belly has to be rounded off below.
   */
  constructor(bones: readonly BoneRow[], private paunch = 0) {
    for (const [n, , x, y, z] of bones) this.at.set(n, [x, y, z]);
    this.trunk = bones.map(([n]) => (/^(hips|spine|chest)$/.test(n) ? 1 : n === 'neck' ? 0.45 : /^clav/.test(n) ? 1 : 0));
    this.limb = bones.map(([n]) => {
      const i = LIMBS.findIndex((l) => n === l.from + 'L' || n === l.from + 'R');
      return i < 0 ? null : i;
    });
    this.rides = bones.map(([n]) => /^tail/.test(n));
    this.side = bones.map(([n]) => (n.endsWith('R') ? -1 : 1));
  }

  private p(name: string): [number, number, number] {
    return this.at.get(name)!;
  }

  /** How far a point of the trunk goes. */
  private torso(way: Way, x: number, y: number, z: number, out: number[]): void {
    const H = this.p('hips'), S = this.p('spine'), C = this.p('chest'), N = this.p('neck'), long = C[1] - H[1];
    // the line up the middle of it
    const u = Math.max(0, Math.min(1, (y - H[1]) / long)), zc = H[2] + (C[2] - H[2]) * u, r = z - zc, front = smooth(-0.02, 0.09, r);
    // (a baby is round all the way up)
    const belly = bump(y, H[1] + long * (long < 0.2 ? 0.62 : 0.5), long * (long < 0.2 ? 1 : 0.62)), breast = bump(y, C[1] + (N[1] - C[1]) * 0.45, long * 0.58), waist = bump(y, S[1], long * 0.45), throat = smooth(C[1] + (N[1] - C[1]) * 0.55, N[1], y);
    let sx = 0, sz = 0, dy = 0, dz = 0;
    if (way === 'plump') {
      // a paunch that hangs in front and rolls over the hips
      const more = this.paunch || 1;
      sx = 0.44 * more * belly + 0.06 * breast + 0.12 * throat;
      sz = 0.3 * more * belly + 0.14 * throat;
      // (less for one that has a good round belly already, or it comes to a point)
      const lean = 1 - 0.8 * smooth(0.35, 0.95, r / long);
      dz = 0.56 * more * long * belly * front * lean;
      // (and it is round below: a fleece that only grew wider would end in a straight hem, like a skirt)
      const under = this.paunch ? 0 : 1 - smooth(-0.5, 0.42, (y - H[1]) / long);
      sx -= 0.46 * under;
      sz -= 0.3 * under;
      dy = (0.05 - 0.27 * lean) * long * belly * front;
    } else if (way === 'thin') {
      // hollow under the ribs, and narrow all the way up
      sx = -0.18 * waist - 0.18 * belly - 0.22 * breast - 0.24 * throat;
      sz = -0.24 * waist * (0.3 + 0.7 * front) - 0.16 * belly - 0.14 * breast - 0.2 * throat;
    } else if (way === 'strong') {
      // a wedge: broad and deep above, drawn in below
      sx = 0.3 * breast - 0.13 * waist + 0.24 * throat;
      sz = 0.22 * breast - 0.08 * belly * front + 0.26 * throat;
      dz = 0.13 * long * breast * front;
      // (the shoulders slope, or they look like armour)
      dy = 0.07 * long * breast * (1 - 1.9 * Math.min(1, Math.abs(x) / this.p('armL')[0]));
    } else {
      sx = -0.12 * breast + 0.08 * belly;
      sz = -0.14 * breast + 0.12 * belly * front;
      dy = -0.06 * long * breast;
    }
    out[0] = x * sx;
    out[1] = dy;
    out[2] = r * sz + dz;
  }

  /** How far a point goes one way, for the bones it follows. */
  private move(way: Way, x: number, y: number, z: number, idx: ArrayLike<number>, wts: ArrayLike<number>, i: number, out: number[]): void {
    let ox = 0, oy = 0, oz = 0, body = 0;
    const o = [0, 0, 0];
    for (let k = 0; k < 4; k++) {
      const w = wts[i * 4 + k]!, b = idx[i * 4 + k]!;
      if (!w) continue;
      body += w * this.trunk[b]!;
      if (this.rides[b]) {
        this.torso(way, ...this.p('tail0'), o);
        oy += o[1]! * w;
        oz += o[2]! * w;
      }
      const li = this.limb[b];
      if (li === null || li === undefined) continue;
      const L = LIMBS[li]!, s = this.side[b]! > 0 ? 'L' : 'R', a = this.p(L.from + s), e = this.p(L.to + s);
      const dx = e[0] - a[0], dy = e[1] - a[1], dz = e[2] - a[2], t = ((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / (dx * dx + dy * dy + dz * dz), c = Math.max(0, Math.min(1, t));
      // full in the muscle, nothing at the wrist or ankle
      const last = L.to === 'hand' || L.to === 'foot', k2 = L.by[way] * w * (0.55 + 0.45 * bump(t, L.mid, 0.34)) * (last ? 1 - smooth(0.6, 1, t) : 1);
      ox += (x - a[0] - dx * c) * k2;
      oy += (y - a[1] - dy * c) * k2;
      oz += (z - a[2] - dz * c) * k2;
    }
    if (body) {
      this.torso(way, x, y, z, o);
      ox += o[0]! * body;
      oy += o[1]! * body;
      oz += o[2]! * body;
    }
    // two thighs may meet in the middle, but never pass through one another
    out[0] = Math.sign(ox) === -Math.sign(x) ? Math.sign(ox) * Math.min(Math.abs(ox), Math.abs(x) * 0.42) : ox;
    out[1] = oy;
    out[2] = oz;
  }

  /** Shape this geometry from now on. `points` are the attributes that hold places on the body (a lock of hair has four). */
  take(g: BufferGeometry, points?: readonly string[], fleece?: boolean): void {
    for (const _ of this.knead(g, points, fleece)) void _;
  }

  /** The same, a few milliseconds at a time: growing up mustn't hold the game up. */
  *knead(g: BufferGeometry, points: readonly string[] = ['position'], fleece = false): Generator<void> {
    const I = g.getAttribute('skinIndex').array, W = g.getAttribute('skinWeight').array, attrs = points.map((k) => g.getAttribute(k) as BufferAttribute), rest = attrs.map((a) => (a.array as Float32Array).slice()), out = [0, 0, 0];
    const ways: Float32Array[][] = [];
    for (const way of WAYS) {
      const to: Float32Array[] = [];
      for (const P of rest) {
        const D = new Float32Array(P.length);
        for (let i = 0; i < P.length / 3; i++) {
          this.move(way, P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!, I, W, i, out);
          D.set(out, i * 3);
          if (i % 6000 === 5999) yield;
        }
        to.push(D);
        yield;
      }
      ways.push(to);
    }
    let normal: Part['normal'] = null;
    const index = g.getIndex()?.array;
    if (index && points[0] === 'position') {
      // (not all of the way: a coat this deep softens the shape under it, and a pale breast turned up to the sun would glow)
      const attr = g.getAttribute('normal') as BufferAttribute, flat = facing(rest[0]!, index), turned: Float32Array[] = [];
      yield;
      for (const [D] of ways) {
        const n = facing(rest[0]!.map((v, k) => v + D![k]!), index);
        turned.push(n.map((v, k) => (v - flat[k]!) * 0.7));
        yield;
      }
      normal = { attr, rest: (attr.array as Float32Array).slice(), ways: turned };
    }
    const lay = fleece ? (g.getAttribute('laid') as BufferAttribute) : null;
    this.parts.push({ points: attrs, rest, ways, normal, laid: lay && { attr: lay, rest: (lay.array as Float32Array).slice() } });
  }

  /** How far a joint has moved with the flesh round it: broad shoulders carry their arms further apart. */
  joint(name: string): [number, number, number] {
    const at = this.p(name), to: [number, number, number] = [0, 0, 0], o = [0, 0, 0];
    this.now.forEach((k, i) => {
      if (!k) return;
      this.torso(WAYS[i]!, ...at, o);
      for (let j = 0; j < 3; j++) to[j]! += o[j]! * k;
    });
    return to;
  }

  /** How far it is now from the body asked for. */
  off(fat: number, brawn: number): number {
    return Math.max(...shares(fat, brawn).map((s, i) => Math.abs(s - this.now[i]!)));
  }

  /** Give it this body. */
  set(fat: number, brawn: number): void {
    const s = (this.now = shares(fat, brawn)), used = s.map((k, i) => [k, i] as const).filter(([k]) => k);
    for (const { points, rest, ways, normal, laid } of this.parts) {
      points.forEach((a, j) => {
        const P = a.array as Float32Array;
        P.set(rest[j]!);
        for (const [k, i] of used) {
          const D = ways[i]![j]!;
          for (let q = 0; q < P.length; q++) P[q]! += D[q]! * k;
        }
        a.needsUpdate = true;
      });
      if (laid) {
        const L = laid.attr.array as Float32Array, B = laid.rest, P = points[0]!.array as Float32Array, P0 = rest[0]!;
        for (let i = 0; i < P.length / 3; i++) {
          const dx = P[i * 3]! - P0[i * 3]!, dy = P[i * 3 + 1]! - P0[i * 3 + 1]!, a = B[i * 4 + 3]!, c = Math.cos(a), t = Math.sin(a);
          L[i * 4] = B[i * 4]! + c * dx - t * dy;
          L[i * 4 + 1] = B[i * 4 + 1]! + t * dx + c * dy;
          L[i * 4 + 2] = B[i * 4 + 2]! + P[i * 3 + 2]! - P0[i * 3 + 2]!;
        }
        laid.attr.needsUpdate = true;
      }
      if (!normal) continue;
      const N = normal.attr.array as Float32Array;
      N.set(normal.rest);
      if (used.length) {
        for (const [k, i] of used) {
          const D = normal.ways[i]!;
          for (let q = 0; q < N.length; q++) N[q]! += D[q]! * k;
        }
        for (let q = 0; q < N.length; q += 3) {
          const l = Math.hypot(N[q]!, N[q + 1]!, N[q + 2]!) || 1;
          N[q]! /= l;
          N[q + 1]! /= l;
          N[q + 2]! /= l;
        }
      }
      normal.attr.needsUpdate = true;
    }
  }
}

/** Which way the surface faces at each point. */
function facing(P: Float32Array, index: ArrayLike<number>): Float32Array {
  const N = new Float32Array(P.length);
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t]! * 3, b = index[t + 1]! * 3, c = index[t + 2]! * 3;
    const ux = P[b]! - P[a]!, uy = P[b + 1]! - P[a + 1]!, uz = P[b + 2]! - P[a + 2]!, vx = P[c]! - P[a]!, vy = P[c + 1]! - P[a + 1]!, vz = P[c + 2]! - P[a + 2]!;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const q of [a, b, c]) {
      N[q]! += nx;
      N[q + 1]! += ny;
      N[q + 2]! += nz;
    }
  }
  for (let q = 0; q < N.length; q += 3) {
    const l = Math.hypot(N[q]!, N[q + 1]!, N[q + 2]!) || 1;
    N[q]! /= l;
    N[q + 1]! /= l;
    N[q + 2]! /= l;
  }
  return N;
}
