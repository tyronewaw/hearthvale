import type { Vector3 } from 'three';
import type { PetKind } from '../sim/pet';

/** What the pet is up to, as the animator needs it. */
export interface Mood {
  dt: number;
  time: number;
  /** World units per second over the ground, and world units per model unit. */
  speed: number;
  scale: number;
  /** What it's doing ('' when nothing in particular). */
  act: string;
  /** Seconds into it. */
  t: number;
  carry: boolean;
  swim: boolean;
  /** Being stroked or scolded right now: strength 0..1. */
  joy: number;
  hurt: number;
  /** Something to look at, in the creature's own space (model units), or null. */
  look: Vector3 | null;
  /** Ground height under a point in the creature's own space (model units). */
  ground(x: number, z: number): number;
  /** The buildings about it, as round things in its own space: a long tail keeps out of their walls. */
  walls?: { x: number; z: number; r: number }[];
  /** Which way whoever is watching is, round from straight ahead of it (its left is above 0): it lays a long tail where they can see it. */
  eye?: number;
  /** Tiredness, 0..1, for drooping lids and a slumped back. */
  sleepy: number;
  /** Its character, -1 wicked to 1 kind: it shows in the face. */
  nature: number;
  /** Turning speed (radians a second), for the tail and ears to trail. */
  turn: number;
  /** Where it stands in the world and which way its body points, and which way it is going, measured from there. */
  at: { x: number; z: number; yaw: number };
  way: number;
  /** How far it still has to turn to face where it means to. */
  ahead: number;
}

export type V3 = [number, number, number];
export type Side = 'L' | 'R';

/** Measurements the poses use (model units; the left is +x, forwards is +z). */
export interface Body {
  shoulder: Vector3;
  chest: Vector3;
  head: Vector3;
  wrist: Vector3;
  hipY: number;
  top: number;
  stage: number;
  kind: PetKind;
  /** How long its legs are. */
  L: number;
}

export const LID = 0.24;

/**
 * Somewhere a hand goes: `w` is how strongly it pulls, `near` the bone it moves along with (a hand to the mouth follows the head),
 * `el` how far the elbow is lifted out to the side on the way there (radians round the line from shoulder to hand).
 */
export interface Target { at: V3; w: number; near: 'head' | 'chest' | null; el: number }

/** The parts of a body that set off one after the other when it goes from one thing to the next: legs first, fingers last. */
export const PARTS = 5;
export const [LOW, TRUNK, TOP, ARM, TIP] = [0, 1, 2, 3, 4];
const PART: Record<string, number> = { thigh: LOW, shin: LOW, foot: LOW, toes: LOW, tail: TRUNK, spine: TRUNK, chest: TRUNK, clav: ARM, arm: ARM, fore: ARM, hand: TIP, fing: TIP, tips: TIP, thumb: TIP };
const parts = new Map<string, number>();
export const partOf = (bone: string): number => {
  let p = parts.get(bone);
  if (p === undefined) parts.set(bone, (p = PART[bone.replace(/[LR\d]+$/, '')] ?? TOP));
  return p;
};

/** A pose: turns of bones about the creature's own axes, where the hips go, and where hands and feet reach. */
export class Pose {
  r: Record<string, V3> = {};
  /** Hips: offset from rest (share of leg length) and turn. */
  hip: V3 = [0, 0, 0];
  hipR: V3 = [0, 0, 0];
  /** Feet: offset from where they rest (model units) and pitch; plant = how firmly they follow the ground. */
  foot: { L: V3; R: V3; pL: number; pR: number } = { L: [0, 0, 0], R: [0, 0, 0], pL: 0, pR: 0 };
  plant = 1;
  /** A foot dragged along the ground on purpose, 0..1: nothing holds it where it was put down. */
  rake = { L: 0, R: 0 };
  /** Hand targets in the creature's space. */
  hand: { L: Target[]; R: Target[] } = { L: [], R: [] };
  /** Leaning on the knuckles, 0..1: the hand targets are where the fists meet the ground, not where the wrists go. */
  knuckle = { L: 0, R: 0 };
  /** How far the fingers are closed, 0..1. */
  grip = { L: 0.35, R: 0.35 };
  jaw = 0;
  /** 0 wide open, 1 shut. */
  lid = LID;
  /** Brows: raised (or lowered), and knitted in a frown (or, below 0, lifted in the middle in woe). */
  brow: [number, number] = [0, 0];
  /** The corners of the mouth: up and back in a smile, down below 0. */
  smile = 0;
  /** Lower lids pushed up by the cheeks, 0..1: a laugh reaches the eyes. */
  squint = 0;
  /** Something in the cheek: which side it bulges on, -1..1. */
  chew = 0;
  /** How much the head is free to look at things. */
  look = 1;

  get fist(): number {
    return this.grip.L;
  }
  set fist(v: number) {
    this.grip.L = this.grip.R = v;
  }
  set knuckles(v: number) {
    this.knuckle.L = this.knuckle.R = v;
  }

  set(b: string, x: number, y = 0, z = 0): this {
    this.r[b] = [x, y, z];
    return this;
  }
  add(b: string, x: number, y = 0, z = 0): this {
    const r = this.r[b] ?? [0, 0, 0];
    this.r[b] = [r[0] + x, r[1] + y, r[2] + z];
    return this;
  }
  /** Some of the way (`w`) from how it is held now to this. */
  turn(b: string, w: number, x: number, y = 0, z = 0): this {
    const r = this.r[b] ?? [0, 0, 0];
    this.r[b] = [mix(r[0], x, w), mix(r[1], y, w), mix(r[2], z, w)];
    return this;
  }
  /** The same on both sides, mirrored. */
  both(b: string, x: number, y = 0, z = 0): this {
    this.r[b + 'L'] = [x, y, z];
    this.r[b + 'R'] = [x, -y, -z];
    return this;
  }
  /** One arm, of either side, told as if it were the left: some of the way (`w`) from how it hangs now to upper arm, forearm and hand turned like this. */
  arm(s: Side, w: number, arm: V3, fore: number, hand: V3 = [0.1, 0, 0]): this {
    const g = s === 'L' ? 1 : -1;
    return this.turn('arm' + s, w, arm[0], arm[1] * g, arm[2] * g).turn('fore' + s, w, fore).turn('hand' + s, w, hand[0], hand[1] * g, hand[2] * g).loose(s, w);
  }
  /** A hand goes here (and nowhere else). */
  reach(s: Side, at: V3, w = 1, near: Target['near'] = null, el = 0): this {
    this.hand[s] = [{ at, w, near, el }];
    return this;
  }
  /** A hand leaves wherever it was, some of the way (`w`), for here. */
  over(s: Side, at: V3, w = 1, near: Target['near'] = null, el = 0): this {
    if (w <= 0) return this;
    this.loose(s, w).hand[s].push({ at, w, near, el });
    return this;
  }
  /** Some of the way (`w`) from this to holding itself like that, hands, feet and all. */
  toward(q: Pose, w: number): this {
    if (w <= 0) return this;
    for (const b of new Set([...Object.keys(this.r), ...Object.keys(q.r)])) this.turn(b, w, ...(q.r[b] ?? [0, 0, 0]));
    this.hip = mix3(this.hip, q.hip, w);
    this.hipR = mix3(this.hipR, q.hipR, w);
    this.foot = { L: mix3(this.foot.L, q.foot.L, w), R: mix3(this.foot.R, q.foot.R, w), pL: mix(this.foot.pL, q.foot.pL, w), pR: mix(this.foot.pR, q.foot.pR, w) };
    for (const s of ['L', 'R'] as const) {
      this.loose(s, w);
      for (const T of q.hand[s]) this.hand[s].push({ ...T, w: T.w * w });
      this.knuckle[s] += q.knuckle[s] * w;
      this.grip[s] = mix(this.grip[s], q.grip[s], w);
    }
    return this;
  }
  /** Lets go of wherever a hand was reaching, some of the way. */
  loose(s: Side, w = 1): this {
    if (w >= 1) this.hand[s] = [];
    else for (const T of this.hand[s]) T.w *= 1 - w;
    this.knuckle[s] *= 1 - w;
    return this;
  }
  /** Move the hips and turn them. */
  hips(x: number, y: number, z = 0, rx = 0, ry = 0, rz = 0): this {
    this.hip = [this.hip[0] + x, this.hip[1] + y, this.hip[2] + z];
    this.hipR = [this.hipR[0] + rx, this.hipR[1] + ry, this.hipR[2] + rz];
    return this;
  }
}

export const sin = Math.sin, cos = Math.cos, abs = Math.abs, max = Math.max, min = Math.min, PI = Math.PI;
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const mix3 = (a: V3, b: V3, t: number): V3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
export const smooth = (a: number, b: number, x: number) => {
  const t = min(1, max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export const hash = (n: number) => {
  const x = sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
};
export const floorMod = (x: number) => x - Math.floor(x);
export const clamp01 = (x: number) => max(0, min(1, x));

/**
 * Through these values at these times: seconds, value, seconds, value… It flows through each one on its way to the next
 * and only stops where two in a row are the same, or where it turns back (a monotone cubic, so it never overshoots what was asked for).
 */
export function keys(t: number, ...k: number[]): number {
  const n = k.length / 2;
  if (t <= k[0]!) return k[1]!;
  if (t >= k[2 * n - 2]!) return k[2 * n - 1]!;
  let i = 0;
  while (k[2 * i + 2]! <= t) i++;
  const T = (j: number) => k[2 * j]!, V = (j: number) => k[2 * j + 1]!, slope = (j: number) => (V(j + 1) - V(j)) / (T(j + 1) - T(j));
  const at = (j: number) => {
    if (j <= 0 || j >= n - 1) return 0;
    const a = slope(j - 1), b = slope(j);
    if (a * b <= 0) return 0;
    const h0 = T(j) - T(j - 1), h1 = T(j + 1) - T(j), w1 = 2 * h1 + h0, w2 = h1 + 2 * h0;
    return (w1 + w2) / (w1 / a + w2 / b);
  };
  const h = T(i + 1) - T(i), u = (t - T(i)) / h, m0 = at(i), m1 = at(i + 1), u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * V(i) + (u3 - 2 * u2 + u) * h * m0 + (3 * u2 - 2 * u3) * V(i + 1) + (u3 - u2) * h * m1;
}

/** The same through places: [seconds, x, y, z]… */
export function through(t: number, at: readonly (readonly [number, number, number, number])[]): V3 {
  const one = (c: 1 | 2 | 3) => keys(t, ...at.flatMap((p) => [p[0], p[c]]));
  return [one(1), one(2), one(3)];
}

/** Muscles at full stretch never hold still: a fine shiver, -1..1. */
export const tremor = (t: number, seed = 0) => sin(47 * t + seed) * 0.6 + sin(71 * t + 2.3 * seed) * 0.4;
/** Nor does anything alive: a slow wandering, -1..1. */
export const drift = (t: number, seed = 0) => sin(0.9 * t + seed) * 0.6 + sin(1.7 * t + 1.9 * seed) * 0.4;
/** There and back again in a line of strokes: `u` 0..1 is one stroke, out for the share `go` of it, slower on the way back; 1 is the far end. */
export const stroke = (u: number, go = 0.4) => (u < go ? smooth(0, 1, u / go) : 1 - smooth(0, 1, (u - go) / (1 - go)));
