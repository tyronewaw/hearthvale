/**
 * The villagers' skeleton. A pose is a short list of plain numbers (how far an arm swings forward, where
 * a foot stands, what the hands hold), so any two poses can be blended; `solve` turns one into bones:
 * the legs reach for where the feet stand, the hands for what they hold, and skirts lie over the thighs.
 * Axes are the villager's own: x to their left, y up, z ahead. Lengths are in model units (a man is 1 tall).
 */
import { Quaternion, Vector3 } from 'three';

/** One body's bones as written by scripts/creatures/folk.py: name, parent, rest position. */
export type FolkBone = [string, number, number, number, number];
/** How the right hand closes (scripts/creatures/grip.py): the turns of its fifteen finger bones round a handle and in a fist, where in the hand a handle runs, and which way the hand faces. */
export interface HandShape { grip: number[][]; fist: number[][]; rod: number[]; palm: number[] }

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
  // something broad held between both hands instead: how much, and how far it is tipped away from them
  'lap', 'lp',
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
const HANG = I.hang!, KNEEL = I.kneel!, TW = I.tw!, LW = I.lw!, TG = I.tg!, TH = I.th!, LAP = I.lap!, LP = I.lp!;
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

interface Arm {
  clav: number; arm: number; fore: number; hand: number; up: number; low: number; b1: Quaternion; b2: Quaternion; b3: Quaternion; b4: Quaternion; out: number;
  /** The finger bones, three to each of DIGITS, and their turns from open to a fist and round a handle. */
  digits: number[]; fist: Quaternion[]; grip: Quaternion[];
  /** From the wrist, in the resting hand: the hollow of the palm, a point on the handle it holds and the way that runs, the way the knuckles go and the thumb's side. */
  palm: Vector3; rod: Vector3; along: Vector3; ahead: Vector3; thumb: Vector3;
}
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

  constructor(readonly bones: FolkBone[], shape: HandShape) {
    this.n = bones.length;
    this.rest = bones.map(([, , x, y, z]) => new Vector3(x, y, z));
    this.parent = bones.map((b) => b[1]);
    bones.forEach((b, i) => (this.b[b[0]] = i));
    const R = this.rest, B = this.b;
    this.arms = SIDES.map((s, i) => {
      const m = i ? -1 : 1, [clav, arm, fore, hand] = ['clav', 'arm', 'fore', 'hand'].map((k) => B[k + s]!) as [number, number, number, number], digits = DIGITS.flatMap((d) => [1, 2, 3].map((j) => B[d + j + s]!));
      const d1 = R[fore]!.clone().sub(R[arm]!), d2 = R[hand]!.clone().sub(R[fore]!), h = d1.clone().cross(d2).normalize();
      const f = R[digits[0]!]!.clone().sub(R[hand]!), t = R[digits[12]!]!.clone().sub(R[hand]!), size = f.length() / 0.0728;
      // worked out on the right hand: the left is its mirror image
      const side = (x: number, y: number, z: number) => new Vector3(-m * x, y, z), turns = (l: number[][]) => l.map(([x, y, z, w]) => (i ? new Quaternion(x, y, z, w) : new Quaternion(x, -y!, -z!, w)));
      const [cx, cy, cz, hx, hy, hz] = shape.rod as [number, number, number, number, number, number], [fx, fy, fz, nx, ny, nz] = shape.palm as [number, number, number, number, number, number], ahead = side(fx, fy, fz), along = side(hx, hy, hz);
      return {
        clav, arm, fore, hand, digits, up: d1.length(), low: d2.length(), out: m,
        b1: basis(d1, h, Q()).invert(), b2: basis(d2, h, Q()).invert(), b3: basis(f, t, Q()).invert(), b4: basis(along, ahead, Q()).invert(),
        fist: turns(shape.fist), grip: turns(shape.grip), along, ahead, thumb: t.addScaledVector(ahead, -t.dot(ahead)).normalize(),
        palm: ahead.clone().multiplyScalar(0.055 * size).add(side(nx, ny, nz).multiplyScalar(0.013 * size)), rod: side(cx, cy, cz).sub(R[hand]!),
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
  /** How far each hand (left, right) is turned about its forearm from how it hangs; for checking poses. */
  readonly twist: [number, number] = [0, 0];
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

const q1 = Q(), q2 = Q(), q3 = Q(), root = Q(), upright = Q(), v1 = V(), v2 = V(), v3 = V(), v4 = V(), v5 = V(), d1 = V(), d2 = V(), hin = V(), pole = V(), goal = V(), free = V(), wrist = V(), aim = V(), fist = V(), shaft = V(), knuckles = V(), swing = V();
/** How much further than it can the wrist would have to bend, as last worked out. */
let bent = 0;
const euler = (p: number, y: number, r: number, out: Quaternion): Quaternion => out.setFromAxisAngle(YA, y).multiply(q3.setFromAxisAngle(XA, p)).multiply(q3.setFromAxisAngle(ZA, r));
/** The fingers in the order folk.py lists them, and how much sooner than the middle one each of them curls. */
const DIGITS = ['mid', 'ind', 'rin', 'lit', 'thu'] as const, EAGER = [0, -0.18, 0.1, 0.18];
/** How far a wrist bends sideways to hold something. */
const WRIST = 0.7;
/** Part of the way from one small turn to another. */
const mixed = (a: Quaternion, b: Quaternion, t: number): Quaternion => {
  const u = 1 - t, g = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w < 0 ? -t : t;
  return a.set(a.x * u + b.x * g, a.y * u + b.y * g, a.z * u + b.z * g, a.w * u + b.w * g).normalize();
};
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
    const th = Math.atan2(v3.z, -v3.y), sh = Math.atan2(v4.z, -v4.y), g = clamp(Math.atan2(v5.z, -v5.y), -1.2, 1.2),
      // a heel kicked up behind takes the calf out sideways, and the cloth with it
      outw = Math.atan2(v3.x, Math.max(0.35, -v3.y)) * 0.75 + m * 0.3 * clamp((th - sh - 0.5) / 0.9, 0, 1);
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
    const A = rig.arms[s]!, a = ARM[s]!, r = REACH[s]!, m = A.out, f = P[a]!, o = P[a + 1]!, qh = q[A.hand]!;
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
    pole.copy(d1).multiplyScalar(A.up).addScaledVector(d2, -0.5 * A.low).addScaledVector(DOWN, 0.02); // the elbow, against the line to the hand
    hin.set(-1, 0, 0).applyQuaternion(q1);
    const reach = Math.min(1, P[r]!), two = s === 0 ? Math.min(1, P[LW]!) : 0, held = s === 1 ? Math.min(1, P[TW]!) : two, turn = m * P[a + 4]!, w = Math.max(reach, two);
    if (s === 1) aim.set(P[TW + 1]!, P[TW + 2]!, P[TW + 3]!).normalize().applyQuaternion(root);
    // the hand at the end of the forearm (d2, hin) as it is now: along it with the thumb ahead, or closed round the handle
    const lay = () => {
      v3.crossVectors(hin, d2).applyQuaternion(q3.setFromAxisAngle(d2, turn)).normalize(); // the thumb's side
      v5.crossVectors(d2, v3).multiplyScalar(m).normalize(); // out of the palm
      v4.copy(d2).addScaledVector(v5, Math.tan(clamp(P[a + 5]!, -1.2, 1.2))).addScaledVector(v3, Math.tan(clamp(P[a + 6]!, -0.9, 0.9))).normalize();
      basis(v4, v3, qh).multiply(A.b3);
      if (held > 0.001) {
        // the wrist gives as far as it can to lay the handle along the palm
        basis(aim, d2, q2).multiply(A.b4);
        v4.copy(A.ahead).applyQuaternion(q2);
        const off = Math.acos(clamp(v4.dot(d2), -1, 1));
        knuckles.copy(v4);
        bent = held * Math.max(0, off - WRIST);
        if (off > WRIST) q2.premultiply(q3.setFromAxisAngle(v5.crossVectors(v4, d2).normalize(), off - WRIST));
        qh.slerp(q2, held);
      }
    };
    if (w > 0.001) {
      free.copy(p[A.arm]!).addScaledVector(d1, A.up).addScaledVector(d2, A.low);
      goal.set(0, 0, 0);
      if (reach > 0.001) {
        // from between the shoulders, in the chest's frame
        v3.set(P[r + 1]! * m, P[r + 2]!, P[r + 3]!).multiplyScalar(rig.arm).applyQuaternion(q2.copy(chest).slerp(upright, P[HANG]!));
        goal.addVectors(R[rig.arms[0].arm]!, R[rig.arms[1].arm]!).multiplyScalar(0.5).sub(R[B.chest!]!).applyQuaternion(chest).add(p[B.chest!]!).add(v3);
      }
      if (two > 0.001) goal.lerp(v4.copy(fist).addScaledVector(shaft, P[LW + 1]! * k), reach > 0.001 ? two : 1);
      // that is where the palm goes, or the handle in it; the wrist is wherever that puts it, which turns the hand a little, and so on
      d2.lerp(v5.copy(goal).sub(p[A.arm]!).normalize(), 0.5).normalize();
      swing.copy(pole).normalize();
      for (let i = 0; i < 8; i++) {
        lay();
        v3.copy(A.palm).lerp(A.rod, held).applyQuaternion(qh).negate().add(goal);
        v3.lerpVectors(free, v3, w);
        if (i) wrist.lerp(v3, 0.7);
        else wrist.copy(v3);
        if (bent > 0) {
          // a wrist that would have to bend too far brings the elbow round instead
          v4.copy(d2).applyQuaternion(q3.setFromAxisAngle(v5.crossVectors(d2, knuckles).normalize(), bent));
          v4.multiplyScalar(-A.low).add(wrist).sub(p[A.arm]!).normalize();
          swing.lerp(v4, 0.35);
          // but never across the chest, nor up over the shoulder
          v4.set(m, 0, 0).applyQuaternion(chest);
          const inward = swing.dot(v4);
          if (inward < 0.05) swing.addScaledVector(v4, 0.05 - inward);
          swing.y = Math.min(swing.y, 0.1);
          swing.normalize();
        }
        bend(p[A.arm]!, wrist, A.up, A.low, swing);
        hin.negate();
      }
    }
    basis(d1, hin, q[A.arm]!).multiply(A.b1);
    put(A.fore, A.arm);
    lay();
    // the forearm carries half of whatever turn the hand has taken
    v3.crossVectors(hin, d2);
    v4.copy(A.thumb).applyQuaternion(qh);
    const twist = Math.atan2(v5.crossVectors(v3, v4).dot(d2), v3.dot(v4) - v3.dot(d2) * v4.dot(d2));
    q[A.fore]!.copy(basis(d2, hin, q2)).multiply(A.b2).premultiply(q3.setFromAxisAngle(d2, twist * 0.5));
    put(A.hand, A.fore);
    out.twist[s] = twist;
    // fingers: from open towards a fist, the little finger ahead of the first; or closed round what they hold
    const curl = clamp(P[a + 7]! / 1.4, -0.12, 1), thumb = clamp(P[a + 8]!, -0.12, 1);
    for (let d = 0; d < 5; d++) {
      const c = d === 4 ? thumb : curl * (1 + EAGER[d]! * (1 - curl));
      let up = A.hand;
      for (let j = 0; j < 3; j++) {
        const i = d * 3 + j, bone = A.digits[i]!;
        q1.identity();
        mixed(q1, A.fist[i]!, c);
        if (held > 0) mixed(q1, A.grip[i]!, held);
        put(bone, up);
        q[bone]!.copy(q[up]!).multiply(q1);
        up = bone;
      }
    }
    if (s === 1) {
      fist.copy(A.rod).applyQuaternion(qh).add(p[A.hand]!);
      p[T]!.copy(fist);
      shaft.copy(A.along).applyQuaternion(qh).lerp(aim, held).normalize();
      if (P[TG]! > 0.001 && shaft.y > 0.3) p[T]!.addScaledVector(shaft, -P[TG]! * ((fist.y - P[TH]! * k) / shaft.y - BUTT * k));
      // the tool's own frame: its handle along y, its edge (z) the way the knuckles go
      v4.copy(A.ahead).applyQuaternion(qh);
      v5.crossVectors(shaft, v4).normalize();
      basis(shaft, v5, q[T]!).multiply(TOOL);
    }
  }
  // ---- a basket hangs level between the hands, whatever the wrists do
  if (P[LAP]! > 0.001) {
    const [L, A] = rig.arms;
    v3.copy(L.palm).applyQuaternion(q[L.hand]!).add(p[L.hand]!);
    v4.copy(A.palm).applyQuaternion(q[A.hand]!).add(p[A.hand]!);
    v5.subVectors(v3, v4).normalize();
    basis(v5, YA, q1).multiply(q2.setFromAxisAngle(XA, P[LP]!));
    q[T]!.slerp(q1, Math.min(1, P[LAP]!));
    p[T]!.lerp(v3.add(v4).multiplyScalar(0.5), Math.min(1, P[LAP]!));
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
