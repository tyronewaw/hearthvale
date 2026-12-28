/**
 * The villagers' skeleton. A pose is a short list of plain numbers (how far an arm swings forward, where
 * a foot stands, what the hands hold), so any two poses can be blended; `solve` turns one into bones:
 * the legs reach for where the feet stand, the hands for what they hold, and skirts lie over the thighs.
 * Axes are the villager's own: x to their left, y up, z ahead. Lengths are in model units (a man is 1 tall).
 */
import { Quaternion, Vector3 } from 'three';

/** One body's bones as written by scripts/creatures/folk.py: name, parent, rest position. */
export type FolkBone = [string, number, number, number, number];

const SIDES = ['L', 'R'] as const;
export type Side = (typeof SIDES)[number];

/** Everything a pose says. Angles in radians. */
const NAMES = [
  // the whole body: shift from standing, turn, tip forward and roll about the hips
  'x', 'y', 'z', 'yaw', 'tip', 'roll',
  // pitch (forward), yaw (to the left) and roll (to the right) of each part, on top of the one below
  'hipP', 'hipY', 'hipR', 'spiP', 'spiY', 'spiR', 'cheP', 'cheY', 'cheR', 'necP', 'necY', 'necR', 'heaP', 'heaY', 'heaR',
  // arms: forward, out, turned in, elbow, palm turned (0 = facing the thigh, + = down/back), wrist, fingers, thumb, shoulder up and forward
  ...SIDES.flatMap((s) => ['f', 'o', 't', 'b', 'p', 'w', 'd', 'g', 'm', 'u', 's'].map((k) => 'a' + k + s)),
  // hands reaching for a point: how much, and where (from between the shoulders; in arm lengths)
  ...SIDES.flatMap((s) => ['w', 'x', 'y', 'z'].map((k) => 'r' + k + s)),
  // how much the arms hang straight down whatever the back does
  'hang',
  // feet: ankle's shift from standing, toes down, turned out, knee out, and whether the toes stay flat
  ...SIDES.flatMap((s) => ['x', 'y', 'z', 'p', 'o', 'k', 't'].map((k) => 'f' + k + s)),
  'kneel',
  // the tool in the right hand: how much its way is set, which way it points, and the left hand on its handle (how much, how far along)
  'tw', 'tx', 'ty', 'tz', 'lw', 'ld',
  // how much the tool slides through the fist to rest its foot on the ground, and how far above the ground that foot is
  'tg', 'th',
  // the face: five shapes and where the eyes look (left, up)
  'blink', 'smile', 'jaw', 'brow', 'frown', 'eyeX', 'eyeY',
] as const;
export type Key = (typeof NAMES)[number] extends infer T ? string & T : never;
export const KEYS = NAMES as readonly string[];
export const PARAMS = NAMES.length;
/** Where each number of a pose is kept. */
export const AT = Object.fromEntries(NAMES.map((n, i) => [n, i])) as Record<string, number>;

const I = AT as Record<string, number>;
const ARM = SIDES.map((s) => I['af' + s]!) as [number, number];
const REACH = SIDES.map((s) => I['rw' + s]!) as [number, number];
const FOOT = SIDES.map((s) => I['fx' + s]!) as [number, number];
const [X, Yy, Z, YAW, TIP, ROLL, HIP] = [I.x!, I.y!, I.z!, I.yaw!, I.tip!, I.roll!, I.hipP!];
const HANG = I.hang!, KNEEL = I.kneel!, TW = I.tw!, LW = I.lw!, TG = I.tg!, TH = I.th!;
/** From the fist to the foot of a long tool, as they are modelled (gear.py). */
const BUTT = 0.14;

const DOWN = new Vector3(0, -1, 0), XA = new Vector3(1, 0, 0), YA = new Vector3(0, 1, 0), ZA = new Vector3(0, 0, 1);
const V = () => new Vector3(), Q = () => new Quaternion();

/** The turn that carries axis `a` (with `h` at right angles to it) from one frame to another, as quaternions of the two frames. */
const mx = [V(), V(), V()] as const;
function basis(a: Vector3, h: Vector3, out: Quaternion): Quaternion {
  // columns: a, h made square to a, and their cross
  const [e0, e1, e2] = mx;
  e0.copy(a).normalize();
  e1.copy(h).addScaledVector(e0, -h.dot(e0)).normalize();
  e2.crossVectors(e0, e1);
  const m00 = e0.x, m10 = e0.y, m20 = e0.z, m01 = e1.x, m11 = e1.y, m21 = e1.z, m02 = e2.x, m12 = e2.y, m22 = e2.z, tr = m00 + m11 + m22;
  if (tr > 0) {
    const s = 0.5 / Math.sqrt(tr + 1);
    return out.set((m21 - m12) * s, (m02 - m20) * s, (m10 - m01) * s, 0.25 / s);
  }
  if (m00 > m11 && m00 > m22) {
    const s = 2 * Math.sqrt(1 + m00 - m11 - m22);
    return out.set(0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s);
  }
  if (m11 > m22) {
    const s = 2 * Math.sqrt(1 + m11 - m00 - m22);
    return out.set((m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s);
  }
  const s = 2 * Math.sqrt(1 + m22 - m00 - m11);
  return out.set((m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s);
}

interface Arm { clav: number; arm: number; fore: number; hand: number; fing: number; tip: number; thumb: number; up: number; low: number; b1: Quaternion; b2: Quaternion; b3: Quaternion; palm: Vector3; curl: Vector3; out: number }
interface Leg { thigh: number; shin: number; foot: number; toe: number; up: number; low: number; b1: Quaternion; b2: Quaternion; skirt: [number, number]; hem: [number, number]; rest: Vector3; out: number }

/** The measurements of one body, worked out once. */
export class Rig {
  readonly n: number;
  readonly rest: Vector3[];
  readonly parent: number[];
  readonly arms: [Arm, Arm];
  readonly legs: [Leg, Leg];
  readonly b: Record<string, number> = {};
  /** Hips above the ground, and the length of a leg and an arm. */
  readonly hip: number;
  readonly leg: number;
  readonly arm: number;
  /** Heel and ball of the foot from the ankle (z), and the ankle's height. */
  readonly heel: number;
  readonly ball: number;
  readonly ankle: number;

  constructor(readonly bones: FolkBone[]) {
    this.n = bones.length;
    this.rest = bones.map(([, , x, y, z]) => new Vector3(x, y, z));
    this.parent = bones.map((b) => b[1]);
    bones.forEach((b, i) => (this.b[b[0]] = i));
    const R = this.rest, B = this.b;
    this.arms = SIDES.map((s, i) => {
      const m = i ? -1 : 1, [clav, arm, fore, hand, fing, tip, thumb] = ['clav', 'arm', 'fore', 'hand', 'fing', 'tip', 'thumb'].map((k) => B[k + s]!) as [number, number, number, number, number, number, number];
      const d1 = R[fore]!.clone().sub(R[arm]!), d2 = R[hand]!.clone().sub(R[fore]!), h = d1.clone().cross(d2).normalize();
      const f = R[fing]!.clone().sub(R[hand]!), t = R[thumb]!.clone().sub(R[hand]!), palm = f.clone().cross(t).normalize().multiplyScalar(m);
      return {
        clav, arm, fore, hand, fing, tip, thumb, up: d1.length(), low: d2.length(), out: m,
        b1: basis(d1, h, Q()).invert(), b2: basis(d2, h, Q()).invert(), b3: basis(f, t, Q()).invert(),
        palm: f.clone().multiplyScalar(0.92).addScaledVector(palm, 0.016), curl: f.clone().normalize().cross(palm).normalize(),
      } satisfies Arm;
    }) as [Arm, Arm];
    this.legs = SIDES.map((s, i) => {
      const [thigh, shin, foot, toe] = ['thigh', 'shin', 'foot', 'toe'].map((k) => B[k + s]!) as [number, number, number, number], h = new Vector3(-1, 0, 0);
      const d1 = R[shin]!.clone().sub(R[thigh]!), d2 = R[foot]!.clone().sub(R[shin]!);
      return {
        thigh, shin, foot, toe, up: d1.length(), low: d2.length(), b1: basis(d1, h, Q()).invert(), b2: basis(d2, h, Q()).invert(), out: i ? -1 : 1,
        skirt: [B['skirtF' + s]!, B['skirtB' + s]!], hem: [B['hemF' + s]!, B['hemB' + s]!], rest: R[foot]!.clone(),
      } satisfies Leg;
    }) as [Leg, Leg];
    this.hip = R[0]!.y;
    this.leg = this.legs[0].up + this.legs[0].low;
    this.arm = this.arms[0].up + this.arms[0].low;
    this.ankle = R[B.footL!]!.y;
    this.ball = R[B.toeL!]!.z - R[B.footL!]!.z;
    this.heel = -0.045 * (this.hip / 0.509);
  }
}

/** Where every bone ended up: positions and turns, plus the tool's (last). */
export class Bones {
  readonly p: Vector3[];
  readonly q: Quaternion[];
  constructor(readonly rig: Rig) {
    this.p = Array.from({ length: rig.n + 1 }, V);
    this.q = Array.from({ length: rig.n + 1 }, Q);
  }
  /** Write 3×4 matrices, a row of three texels a bone. */
  write(data: Float32Array | Uint16Array, at: number, conv?: (x: number) => number): void {
    const { rig, p, q } = this;
    for (let i = 0; i <= rig.n; i++) {
      const { x, y, z, w } = q[i]!, r = i < rig.n ? rig.rest[i]! : ZERO, t = p[i]!;
      const x2 = x + x, y2 = y + y, z2 = z + z, xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2;
      M[0] = 1 - (yy + zz); M[1] = xy - wz; M[2] = xz + wy;
      M[4] = xy + wz; M[5] = 1 - (xx + zz); M[6] = yz - wx;
      M[8] = xz - wy; M[9] = yz + wx; M[10] = 1 - (xx + yy);
      M[3] = t.x - (M[0]! * r.x + M[1]! * r.y + M[2]! * r.z);
      M[7] = t.y - (M[4]! * r.x + M[5]! * r.y + M[6]! * r.z);
      M[11] = t.z - (M[8]! * r.x + M[9]! * r.y + M[10]! * r.z);
      for (let k = 0; k < 12; k++) data[at + i * 12 + k] = conv ? conv(M[k]!) : M[k]!;
    }
  }
}
const M = new Float32Array(12), ZERO = new Vector3();

const q1 = Q(), q2 = Q(), q3 = Q(), root = Q(), upright = Q(), v1 = V(), v2 = V(), v3 = V(), v4 = V(), v5 = V(), d1 = V(), d2 = V(), hin = V(), pole = V(), goal = V(), aim = V(), fist = V();
const euler = (p: number, y: number, r: number, out: Quaternion): Quaternion => out.setFromAxisAngle(YA, y).multiply(q3.setFromAxisAngle(XA, p)).multiply(q3.setFromAxisAngle(ZA, r));
const clamp = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x);
/** The larger of two, rounded where they meet. */
const over = (a: number, b: number, k = 0.12): number => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + h * h * k * 0.25; };

/** Two bones from `s` reaching for `t`: fills d1, d2 (their ways) and hin (the hinge between them). `side` is where the joint should point. */
function bend(s: Vector3, t: Vector3, a: number, b: number, side: Vector3): number {
  v1.subVectors(t, s);
  let d = v1.length();
  const far = d;
  if (d < 1e-5) v1.set(0, -1, 0), (d = 1e-5);
  else v1.multiplyScalar(1 / d);
  d = clamp(d, Math.abs(a - b) + 0.004, (a + b) * 0.9985);
  v2.copy(side).addScaledVector(v1, -side.dot(v1));
  if (v2.lengthSq() < 1e-6) v2.set(0, 0, 1).addScaledVector(v1, -v1.z);
  v2.normalize();
  const c = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1), k = Math.sqrt(1 - c * c);
  d1.copy(v1).multiplyScalar(c).addScaledVector(v2, k);
  d2.copy(v1).multiplyScalar(d).addScaledVector(d1, -a).normalize();
  hin.crossVectors(v1, v2);
  return far;
}

/** How the live villagers' cloth and hair trail behind their bones (folk-live.ts); left out, they simply hang. */
export interface Loose { skirt: Float32Array; tail: Float32Array }

/**
 * Turn a pose into bones. `ground` lifts each ankle for the slope of the land under it (left, right).
 * With `loose`, skirts and long hair take the swing they are given there instead of hanging still.
 */
export function solve(rig: Rig, P: ArrayLike<number>, out: Bones, ground?: ArrayLike<number>, loose?: Loose): void {
  const { p, q } = out, R = rig.rest, B = rig.b, k = rig.hip / 0.509;
  root.setFromAxisAngle(YA, P[YAW]!).multiply(euler(P[TIP]!, 0, P[ROLL]!, q1));
  // ---- the back
  p[0]!.set(P[X]! * k, rig.hip + P[Yy]! * k, P[Z]! * k + R[0]!.z);
  euler(P[HIP]!, P[HIP + 1]!, P[HIP + 2]!, q[0]!).premultiply(root);
  const put = (i: number, up: number) => p[i]!.subVectors(R[i]!, R[up]!).applyQuaternion(q[up]!).add(p[up]!);
  // the hips come down as far as the feet need them to
  let low = 0;
  for (let s = 0; s < 2; s++) {
    const L = rig.legs[s]!, F = FOOT[s]!;
    footAt(rig, L, P, F, ground ? ground[s]! : 0, k, v3);
    v4.subVectors(R[L.thigh]!, R[0]!).applyQuaternion(q[0]!).add(p[0]!);
    const flat = Math.hypot(v3.x - v4.x, v3.z - v4.z), reach = (L.up + L.low) * 0.992, need = flat < reach ? v3.y + Math.sqrt(reach * reach - flat * flat) : v3.y;
    low = s ? over(low, v4.y - need, 0.024 * k) : v4.y - need;
  }
  if (Math.abs(P[TIP]!) < 0.5) p[0]!.y -= Math.min(over(low, 0, 0.024 * k), 0.16 * k);
  const back = [B.spine!, B.chest!, B.neck!, B.head!];
  let up = 0;
  for (let i = 0; i < 4; i++) {
    const b = back[i]!, a = HIP + 3 + i * 3;
    put(b, up);
    q[b]!.copy(q[up]!).multiply(euler(P[a]!, P[a + 1]!, P[a + 2]!, q1));
    up = b;
  }
  const chest = q[B.chest!]!;
  // ---- legs
  for (let s = 0; s < 2; s++) {
    const L = rig.legs[s]!, F = FOOT[s]!, m = L.out;
    put(L.thigh, 0);
    footAt(rig, L, P, F, ground ? ground[s]! : 0, k, goal);
    // the knee points along the foot, turned out with the hips
    const turn = m * (P[F + 4]! * 0.6 + P[F + 5]!) + P[HIP + 1]! * 0.5;
    pole.set(Math.sin(turn), 0.12, Math.cos(turn)).applyQuaternion(root);
    bend(p[L.thigh]!, goal, L.up, L.low, pole);
    basis(d1, hin, q[L.thigh]!).multiply(L.b1);
    put(L.shin, L.thigh);
    basis(d2, hin, q[L.shin]!).multiply(L.b2);
    put(L.foot, L.shin);
    q[L.foot]!.copy(root).multiply(euler(P[F + 3]!, m * P[F + 4]!, 0, q1));
    put(L.toe, L.foot);
    // toes stay flat while the heel comes up
    q[L.toe]!.copy(root).multiply(euler(P[F + 3]! * (1 - P[F + 6]!), m * P[F + 4]!, 0, q1));
    // ---- the skirt over this leg: pushed ahead by the thigh in front, back by it behind, else hanging down
    q1.copy(q[0]!).invert();
    v3.copy(d1).applyQuaternion(q1);
    v4.copy(d2).applyQuaternion(q1);
    v5.copy(DOWN).applyQuaternion(q1);
    const th = Math.atan2(v3.z, -v3.y), sh = Math.atan2(v4.z, -v4.y), g = clamp(Math.atan2(v5.z, -v5.y), -1.2, 1.2), outw = Math.atan2(v3.x, Math.max(0.35, -v3.y)) * 0.75;
    for (let j = 0; j < 2; j++) {
      const sk = L.skirt[j]!, he = L.hem[j]!, wave = loose ? loose.skirt[s * 2 + j]! : 0;
      const a = j ? -over(-th, -g + wave * 0.6) : over(th, g + wave * 0.6);
      put(sk, 0);
      q[sk]!.copy(q[0]!).multiply(q2.setFromAxisAngle(ZA, outw)).multiply(q3.setFromAxisAngle(XA, -a * 0.96));
      const kn = P[KNEEL]!, e0 = j ? -over(-sh, -g + wave) : over(sh, g + wave), e = kn > 0 && !j ? e0 * (1 - kn) + sh * kn : e0;
      put(he, sk);
      q[he]!.copy(q[0]!).multiply(q2.setFromAxisAngle(ZA, outw * 0.8)).multiply(q3.setFromAxisAngle(XA, -clamp(e, a - 2.4, a + 0.5)));
    }
  }
  // ---- arms: the right first, since the left may hold the same tool
  const T = rig.n;
  for (let s = 1; s >= 0; s--) {
    const A = rig.arms[s]!, a = ARM[s]!, r = REACH[s]!, m = A.out, f = P[a]!, o = P[a + 1]!;
    // shoulders rise with a lifted arm
    const lift = clamp((Math.acos(clamp(Math.cos(f) * Math.cos(o), -1, 1)) - 0.9) * 0.28, 0, 0.42);
    put(A.clav, B.chest!);
    q[A.clav]!.copy(chest).multiply(q1.setFromAxisAngle(ZA, m * (lift + P[a + 9]!))).multiply(q2.setFromAxisAngle(YA, -m * (P[a + 10]! + lift * Math.sin(clamp(f, 0, 1.6)) * 0.5)));
    put(A.arm, A.clav);
    // which way "down" is for the arms: with the chest, or straight down
    upright.setFromAxisAngle(YA, P[YAW]! + P[HIP + 1]! + P[HIP + 4]! + P[HIP + 7]!);
    q1.copy(chest).slerp(upright, P[HANG]!).multiply(q2.setFromAxisAngle(XA, -f)).multiply(q2.setFromAxisAngle(ZA, m * o)).multiply(q2.setFromAxisAngle(YA, -m * P[a + 2]!));
    d1.copy(DOWN).applyQuaternion(q1);
    const b = Math.max(0.03, P[a + 3]!);
    d2.set(0, -Math.cos(b), Math.sin(b)).applyQuaternion(q1);
    pole.copy(d1).multiplyScalar(A.up).addScaledVector(d2, -0.5 * A.low); // the elbow, against the line to the hand
    hin.set(-1, 0, 0).applyQuaternion(q1);
    // the hand from there: along the forearm, thumb ahead
    const reach = P[r]!, two = s === 0 ? P[LW]! : 0, held = s === 1 ? P[TW]! : two;
    if (held > 0) aim.set(P[TW + 1]!, P[TW + 2]!, P[TW + 3]!).normalize().applyQuaternion(root);
    if (reach > 0.001 || two > 0.001) {
      goal.copy(p[A.arm]!).addScaledVector(d1, A.up).addScaledVector(d2, A.low);
      if (reach > 0.001) {
        // from between the shoulders, in the chest's frame
        v3.set(P[r + 1]! * m, P[r + 2]!, P[r + 3]!).multiplyScalar(rig.arm).applyQuaternion(q2.copy(chest).slerp(upright, P[HANG]!));
        v4.addVectors(R[rig.arms[0].arm]!, R[rig.arms[1].arm]!).multiplyScalar(0.5).sub(R[B.chest!]!).applyQuaternion(chest).add(p[B.chest!]!).add(v3);
        goal.lerp(v4, Math.min(1, reach));
      }
      if (two > 0.001) goal.lerp(v4.copy(fist).addScaledVector(aim, P[LW + 1]! * k), Math.min(1, two));
      // what is given is where the palm goes: the wrist is short of it
      const way = v5.copy(goal).sub(p[A.arm]!).normalize();
      const w = Math.max(Math.min(1, reach), Math.min(1, two));
      goal.addScaledVector(d2.lerp(way, 0.5).normalize(), -0.052 * k * w);
      bend(p[A.arm]!, goal, A.up, A.low, v3.copy(pole).addScaledVector(DOWN, 0.02));
      hin.negate();
    }
    basis(d1, hin, q[A.arm]!).multiply(A.b1);
    put(A.fore, A.arm);
    // the forearm carries half of the palm's turn
    const turn = m * P[a + 4]!;
    q[A.fore]!.copy(basis(d2, hin, q2)).multiply(A.b2).premultiply(q3.setFromAxisAngle(d2, turn * 0.45));
    put(A.hand, A.fore);
    v3.crossVectors(hin, d2).applyQuaternion(q3.setFromAxisAngle(d2, turn)).normalize(); // the thumb's side
    v4.copy(d2);
    if (held > 0.001) {
      // a held handle runs across the palm, as nearly as the wrist allows
      v3.lerp(aim, Math.min(1, held)).normalize();
      const along = clamp(v4.dot(v3), -0.8, 0.8);
      v3.addScaledVector(v4, -along * 0.45).normalize();
    }
    // bent at the wrist: towards the palm, and towards the thumb
    v5.crossVectors(v4, v3).multiplyScalar(m).normalize(); // out of the palm
    v4.addScaledVector(v5, Math.tan(clamp(P[a + 5]!, -1.2, 1.2))).addScaledVector(v3, Math.tan(clamp(P[a + 6]!, -0.9, 0.9))).normalize();
    basis(v4, v3, q[A.hand]!).multiply(A.b3);
    // fingers: curling about the knuckles, further at the tips
    const grip = P[a + 7]!;
    put(A.fing, A.hand);
    q[A.fing]!.copy(q[A.hand]!).multiply(q1.setFromAxisAngle(A.curl, grip));
    put(A.tip, A.fing);
    q[A.tip]!.copy(q[A.fing]!).multiply(q1.setFromAxisAngle(A.curl, grip * 1.15));
    put(A.thumb, A.hand);
    q[A.thumb]!.copy(q[A.hand]!).multiply(q1.setFromAxisAngle(A.curl, P[a + 8]! * 0.5));
    if (s === 1) {
      fist.copy(A.palm).applyQuaternion(q[A.hand]!).add(p[A.hand]!);
      p[T]!.copy(fist);
      // the tool's own frame: its handle along y, its edge (z) away from the forearm
      if (P[TW]! > 0) v3.lerp(aim, Math.min(1, P[TW]!)).normalize();
      if (P[TG]! > 0.001 && v3.y > 0.3) p[T]!.addScaledVector(v3, -P[TG]! * ((fist.y - P[TH]! * k) / v3.y - BUTT * k));
      v5.crossVectors(v3, v4).normalize();
      basis(v3, v5, q[T]!).multiply(TOOL);
    }
  }
  // ---- long hair hangs down the back whichever way the head tips
  const tail = B.tail!, head = B.head!;
  put(tail, head);
  v3.copy(DOWN).applyQuaternion(q2.copy(q[head]!).invert());
  const sway = loose?.tail, fall = clamp(Math.atan2(v3.z, -v3.y), -0.9, 0.25) * 0.8 + (sway ? sway[0]! : 0), side = clamp(Math.atan2(v3.x, -v3.y), -0.7, 0.7) * 0.7 + (sway ? sway[1]! : 0);
  q[tail]!.copy(q[head]!).multiply(q2.setFromAxisAngle(XA, -fall)).multiply(q3.setFromAxisAngle(ZA, side));
}
/** A tool is modelled with its handle along y, its business end up and its edge ahead (z); basis() gives (y, x, …). */
const TOOL = basis(YA, XA, Q()).invert();

/** Where one ankle is asked to be. */
function footAt(rig: Rig, L: Leg, P: ArrayLike<number>, F: number, rise: number, k: number, out: Vector3): Vector3 {
  out.set(L.rest.x + P[F]! * L.out * k, rig.ankle + P[F + 1]! * k + rise, L.rest.z + P[F + 2]! * k);
  if (P[TIP] || P[ROLL]) {
    // tipped over (swimming, tumbling): the legs go with the body
    out.sub(v5.set(0, rig.hip, 0)).applyQuaternion(root).add(v5.set(0, rig.hip, 0)).add(v5.set(P[X]! * k, P[Yy]! * k, P[Z]! * k));
  } else if (P[YAW]) out.applyQuaternion(root);
  return out;
}
