import { Bone, Euler, Matrix4, Quaternion, Vector3 } from 'three';
import type { PetKind } from '../sim/pet';
import type { Creature } from './creature';
import { eyeState } from './creature';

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
  /** Tiredness, 0..1, for drooping lids and a slumped back. */
  sleepy: number;
  /** Turning speed (radians a second), for the tail and ears to trail. */
  turn: number;
}

type V3 = [number, number, number];

const LID = 0.24;

/** A pose: turns of bones about the creature's own axes, where the hips go, and where hands and feet reach. */
class Pose {
  r: Record<string, V3> = {};
  /** Hips: offset from rest (share of leg length) and turn. */
  hip: V3 = [0, 0, 0];
  hipR: V3 = [0, 0, 0];
  /** Feet: offset from where they rest (model units) and pitch; plant = how firmly they follow the ground. */
  foot: { L: V3; R: V3; pL: number; pR: number } = { L: [0, 0, 0], R: [0, 0, 0], pL: 0, pR: 0 };
  plant = 1;
  /** Hand targets in the creature's space, with how strongly they pull. */
  hand: { L: V3; R: V3; wL: number; wR: number } = { L: [0, 0, 0], R: [0, 0, 0], wL: 0, wR: 0 };
  /** The bone whose rest place the hand targets move with (a hand to the mouth follows the head), or none. */
  near: 'head' | 'chest' | null = null;
  jaw = 0;
  /** 0 wide open, 1 shut. */
  lid = LID;
  /** How much the head is free to look at things. */
  look = 1;
  fist = 0.35;

  set(b: string, x: number, y = 0, z = 0): this {
    this.r[b] = [x, y, z];
    return this;
  }
  /** The same on both sides, mirrored. */
  both(b: string, x: number, y = 0, z = 0): this {
    this.r[b + 'L'] = [x, y, z];
    this.r[b + 'R'] = [x, -y, -z];
    return this;
  }
  reach(s: 'L' | 'R', at: V3, w = 1): this {
    this.hand[s] = at;
    this.hand[s === 'L' ? 'wL' : 'wR'] = w;
    return this;
  }
}

const e1 = new Euler(), q1 = new Quaternion(), q2 = new Quaternion(), q3 = new Quaternion(), v1 = new Vector3(), v2 = new Vector3(), v3 = new Vector3(), v4 = new Vector3(), m1 = new Matrix4(), m2 = new Matrix4();
const XAX = new Vector3(1, 0, 0);
const sin = Math.sin, cos = Math.cos, abs = Math.abs, max = Math.max, min = Math.min, PI = Math.PI;
const smooth = (a: number, b: number, x: number) => {
  const t = min(1, max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const hash = (n: number) => {
  const x = sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
};

/**
 * Brings a creature to life: each thing it does is a pose worked out from the clock, and poses
 * cross-fade by weight. Feet are planted on the ground beneath them (stepping, never sliding),
 * hands reach for real places, and head, eyes, lids, ears and tail each have a life of their own.
 */
export class Animator {
  /** Stand still, for portraits. */
  calm = false;
  private w = new Map<string, number>();
  private phase = 0;
  /** The foot that came down this frame, if any. */
  step: 'L' | 'R' | null = null;
  private lookYaw = 0;
  private lookPitch = 0;
  private lookW = 0;
  private blink = 2;
  private tailLag = 0;
  private legL: number;
  private hipY: number;
  private H: Vector3;

  constructor(private c: Creature, private kind: PetKind, private stage: number) {
    const r = c.rest;
    this.hipY = r.hips!.y;
    this.legL = r.thighL!.y;
    this.H = r.head!;
  }

  update(m: Mood): void {
    const dt = m.dt, walking = m.speed > 0.05 && !m.swim;
    // weights: one of the acts, standing or walking; reactions sit on top
    const main = m.swim ? 'swim' : walking ? 'walk' : POSES[m.act] ? m.act : 'idle';
    for (const k of new Set([...this.w.keys(), main])) {
      const to = k === main ? 1 : 0, w = this.w.get(k) ?? (this.w.size ? 0 : 1), rate = main === 'sleep' || k === 'sleep' ? 2.2 : 7;
      const n = w + (to - w) * (1 - Math.exp(-dt * rate));
      if (n < 0.01 && !to) this.w.delete(k);
      else this.w.set(k, n);
    }
    const stride = this.legL * (this.stage === 0 ? 1.35 : 1.5);
    const was = this.phase;
    this.phase = (this.phase + (m.speed * dt) / (stride * m.scale)) % 1;
    // a foot comes down at the start of each half stride
    this.step = walking && Math.floor(was * 2) !== Math.floor(this.phase * 2) ? (this.phase < 0.5 ? 'L' : 'R') : null;
    const layers: [Pose, number][] = [];
    for (const [k, w] of this.w) layers.push([(k === 'walk' ? this.walk(m, stride) : k === 'swim' ? this.swim(m) : (POSES[k] ?? POSES.idle!)(m, this)), w]);
    if (m.joy > 0.01) layers.push([POSES.joy!(m, this), m.joy * 3]);
    if (m.hurt > 0.01) layers.push([POSES.hurt!(m, this), m.hurt * 6]);
    this.apply(layers, m);
  }

  /** Heavy steps: each foot is still on the ground while the body passes over it. */
  private walk(m: Mood, stride: number): Pose {
    const p = new Pose(), a = this.phase * PI * 2, S = stride * 0.6, run = smooth(0.9, 2.2, m.speed / m.scale), lift = this.legL * (0.16 + run * 0.12);
    const step = (ph: number): [V3, number] => {
      ph = ((ph % 1) + 1) % 1;
      if (ph < 0.6) {
        const u = ph / 0.6;
        return [[0, 0, S * (0.5 - u)], u < 0.15 ? -0.3 * (1 - u / 0.15) : u > 0.7 ? ((u - 0.7) / 0.3) * 0.75 : 0];
      }
      const u = (ph - 0.6) / 0.4;
      return [[0, lift * sin(u * PI), S * (-0.5 + u * u * (3 - 2 * u))], mix(0.75, -0.3, smooth(0, 0.8, u))];
    };
    [p.foot.L, p.foot.pL] = step(this.phase);
    [p.foot.R, p.foot.pR] = step(this.phase + 0.5);
    const c1 = cos(a), s1 = sin(a), c2 = cos(a * 2 - 0.9), bulk = [0.7, 0.9, 1.1][this.stage]!;
    p.hip = [s1 * 0.05 * bulk, -0.05 - 0.028 * c2, 0.02 + run * 0.05];
    p.hipR = [0.05 + run * 0.16, -c1 * 0.14, s1 * 0.07 * bulk];
    p.set('spine', 0.05, c1 * 0.1, -s1 * 0.05).set('chest', 0.05, c1 * 0.16, -s1 * 0.07).set('neck', -0.08 - run * 0.1, -c1 * 0.1).set('head', -0.05 + 0.03 * c2, -c1 * 0.08, s1 * 0.03);
    const sw = (0.42 + run * 0.35) * (this.kind === 'chicken' ? 0.35 : 1);
    p.set('armL', c1 * sw + 0.05, 0, -0.26).set('armR', -c1 * sw + 0.05, 0, 0.26);
    p.set('foreL', -0.42 - max(0, -c1) * 0.4 - run * 0.5).set('foreR', -0.42 - max(0, c1) * 0.4 - run * 0.5);
    p.both('clav', 0, 0, 0.03 * c2);
    p.look = 0.75;
    return p;
  }

  private swim(m: Mood): Pose {
    const p = new Pose(), a = m.time * 4;
    p.hipR = [0.55, sin(a) * 0.1, 0];
    p.hip = [0, sin(a * 2) * 0.03, 0];
    p.plant = 0;
    p.set('armL', -1.7 + sin(a) * 0.8, 0, 0.1).set('armR', -1.7 - sin(a) * 0.8, 0, -0.1).both('fore', -0.4).set('head', -0.5).set('neck', -0.2);
    p.set('thighL', 0.3 + sin(a) * 0.5).set('thighR', 0.3 - sin(a) * 0.5).both('shin', 0.4);
    return p;
  }

  private apply(layers: [Pose, number][], m: Mood): void {
    const { bone, rest } = this.c;
    let W = 0;
    for (const [, w] of layers) W += w;
    const sum: Record<string, V3> = {}, hip: V3 = [0, 0, 0], hipR: V3 = [0, 0, 0], F = { L: [0, 0, 0] as V3, R: [0, 0, 0] as V3, pL: 0, pR: 0 }, hand = { L: [0, 0, 0] as V3, R: [0, 0, 0] as V3, wL: 0, wR: 0 };
    let plant = 0, jaw = 0, lid = 0, look = 0, fist = 0;
    for (const [p, w0] of layers) {
      const w = w0 / W;
      for (const k in p.r) for (let i = 0; i < 3; i++) (sum[k] ??= [0, 0, 0])[i]! += p.r[k]![i]! * w;
      for (let i = 0; i < 3; i++) {
        hip[i]! += p.hip[i]! * w;
        hipR[i]! += p.hipR[i]! * w;
        for (const s of ['L', 'R'] as const) {
          F[s][i]! += p.foot[s][i]! * w;
        }
      }
      F.pL += p.foot.pL * w;
      F.pR += p.foot.pR * w;
      hand.wL += p.hand.wL * w;
      hand.wR += p.hand.wR * w;
      plant += p.plant * w;
      jaw += p.jaw * w;
      lid += p.lid * w;
      look += p.look * w;
      fist += p.fist * w;
    }

    // ---- look: head and eyes turn to what matters, the eyes first ----
    let yaw = 0, pitch = 0;
    if (m.look) {
      v1.copy(m.look).sub(this.H);
      yaw = Math.atan2(v1.x, v1.z);
      pitch = Math.atan2(v1.y, Math.hypot(v1.x, v1.z));
      if (abs(yaw) > 2.2) yaw = pitch = 0;
    }
    const lw = m.look ? look : 0;
    this.lookW += (lw - this.lookW) * (1 - Math.exp(-m.dt * 4));
    const ty = max(-1.25, min(1.25, yaw)) * this.lookW, tp = max(-0.6, min(0.75, pitch)) * this.lookW;
    this.lookYaw += (ty - this.lookYaw) * (1 - Math.exp(-m.dt * 5));
    this.lookPitch += (tp - this.lookPitch) * (1 - Math.exp(-m.dt * 5));

    // ---- spine to skull ----
    const L = this.legL;
    bone.hips!.position.set(rest.hips!.x + hip[0] * L, rest.hips!.y + hip[1] * L, rest.hips!.z + hip[2] * L);
    bone.hips!.quaternion.setFromEuler(e1.set(...hipR, 'YXZ'));
    // the ground under both feet lifts or sinks the hips, and the feet find it
    const gL = m.ground(rest.footL!.x + F.L[0], rest.footL!.z + F.L[2]), gR = m.ground(rest.footR!.x + F.R[0], rest.footR!.z + F.R[2]);
    const lim = L * 0.45, cg = (g: number) => max(-lim, min(lim, g));
    bone.hips!.position.y += min(cg(gL), cg(gR)) * plant * 0.9;
    for (const k in rest) {
      if (k === 'hips') continue;
      const r = sum[k];
      bone[k]!.quaternion.setFromEuler(e1.set(r?.[0] ?? 0, r?.[1] ?? 0, r?.[2] ?? 0, 'YXZ'));
    }
    bone.neck!.quaternion.premultiply(q1.setFromEuler(e1.set(-this.lookPitch * 0.35, this.lookYaw * 0.4, 0, 'YXZ')));
    bone.head!.quaternion.premultiply(q1.setFromEuler(e1.set(-this.lookPitch * 0.55, this.lookYaw * 0.5, this.lookYaw * -0.08, 'YXZ')));
    bone.jaw!.quaternion.premultiply(q1.setFromAxisAngle(XAX, jaw * 0.42));

    // ---- tail and ears trail behind ----
    this.tailLag += (max(-1, min(1, m.turn * 0.25)) - this.tailLag) * (1 - Math.exp(-m.dt * 6));
    const wag = m.joy * 0.5 + (m.speed > 0.05 ? 0.16 : 0.1), rate = m.joy > 0.1 ? 11 : m.speed > 0.05 ? 5 : 1.5;
    for (let i = 0; i < 5; i++) {
      const b = bone['tail' + i];
      if (b) b.quaternion.multiply(q1.setFromEuler(e1.set(sin(m.time * rate * 0.7 - i * 0.6) * 0.05, sin(m.time * rate - i * 0.7) * wag - this.tailLag * 0.35, 0)));
    }
    const flick = sin(m.time * 0.9) > 0.93 ? sin(m.time * 26) * 0.16 : 0;
    for (const s of ['L', 'R'] as const) {
      const b = bone['ear' + s], g = s === 'L' ? 1 : -1;
      if (b) b.quaternion.multiply(q1.setFromEuler(e1.set(m.hurt * 0.5, g * (flick + m.hurt * 0.5), g * (-m.hurt * 0.4 + sin(this.phase * PI * 4) * 0.05 * min(1, m.speed)))));
    }
    // fingers close
    for (const s of ['L', 'R'] as const) {
      const g = s === 'L' ? 1 : -1;
      bone['fing' + s]!.quaternion.multiply(q1.setFromEuler(e1.set(0, 0, -g * fist * 1.25)));
    }

    // ---- hands and feet find their places ----
    this.c.root.updateWorldMatrix(true, true);
    m2.copy(this.c.root.matrixWorld).invert();
    for (const [p, w0] of layers) for (const s of ['L', 'R'] as const) {
      const w = (w0 / W) * p.hand[s === 'L' ? 'wL' : 'wR'];
      if (!w) continue;
      v1.set(...p.hand[s]);
      if (p.near) v1.sub(rest[p.near]!).applyMatrix4(bone[p.near]!.matrixWorld).applyMatrix4(m2);
      hand[s][0] += v1.x * w;
      hand[s][1] += v1.y * w;
      hand[s][2] += v1.z * w;
    }
    for (const s of ['L', 'R'] as const) {
      const w = s === 'L' ? hand.wL : hand.wR;
      if (w > 0.02) this.limb('arm' + s, 'fore' + s, 'hand' + s, v4.set(hand[s][0] / w, hand[s][1] / w, hand[s][2] / w), min(1, w), -1);
      if (plant > 0.02) {
        const f = F[s], r = rest['foot' + s]!, g = s === 'L' ? gL : gR, p = s === 'L' ? F.pL : F.pR;
        // on tiptoe the ankle rises as the heel lifts
        const toe = rest['toes' + s]!, len = Math.hypot(toe.y - r.y, toe.z - r.z), rise = p > 0 ? sin(p) * len * 0.8 : 0;
        this.limb('thigh' + s, 'shin' + s, 'foot' + s, v4.set(r.x + f[0], r.y + f[1] + cg(g) + rise, r.z + f[2] + (p > 0 ? (1 - cos(p)) * len * 0.5 : 0)), min(1, plant), 1);
        // the sole stays level with the ground, but for the roll of the step
        const b = bone['foot' + s]!, dz = 0.06, slope = Math.atan2(cg(m.ground(r.x + f[0], r.z + f[2] + dz)) - cg(g), dz);
        b.parent!.updateWorldMatrix(true, false);
        this.c.root.getWorldQuaternion(q2);
        b.parent!.getWorldQuaternion(q3).invert().multiply(q2).multiply(q1.setFromAxisAngle(XAX, p - slope));
        b.quaternion.slerp(q3, min(1, plant));
        if (p > 0) bone['toes' + s]!.quaternion.multiply(q1.setFromAxisAngle(XAX, -p * 0.9));
        b.updateWorldMatrix(false, true);
      }
    }

    // ---- eyes and lids ----
    if ((this.blink -= m.dt) < -0.16) this.blink = 1.6 + hash(Math.floor(m.time * 3)) * 4;
    const blinkShut = this.blink < 0 ? sin((-this.blink / 0.16) * PI) : 0;
    const shut = max(blinkShut, min(1, lid - (this.stage === 0 ? 0.12 : 0) + m.sleepy * 0.3)), E = this.c.rig.eyes;
    const dart = (hash(Math.floor(m.time * 0.7)) - 0.5) * 0.3 * (1 - this.lookW);
    this.c.eyes.forEach((e, i) => {
      const s = i ? -1 : 1, base = s * E.turn;
      const ly = m.look ? max(-0.42, min(0.42, (yaw - this.lookYaw * 0.9) * this.lookW - base * 0.7)) : dart - base * 0.35, lp = m.look ? max(-0.3, min(0.3, (pitch - this.lookPitch * 0.9) * this.lookW)) : dart * 0.3;
      e.rotation.set(-lp, base + ly, 0, 'YXZ');
      const up = this.c.lids[i * 2]!, low = this.c.lids[i * 2 + 1]!;
      // half-spheres: at 0 they cover the top and bottom halves of the ball, so they swing back out of the way
      up.rotation.set(mix(-1.08, 0.5, shut) - lp * 0.6, base, s * E.tilt);
      low.rotation.set(mix(0.95, 0.35, shut * 0.8 + m.joy * 0.35 * (1 - shut)), base, 0);
    });
    eyeState.uPupil.value += ((m.joy > 0.1 ? 0.6 : m.hurt > 0.1 ? 0.3 : 0.47) - eyeState.uPupil.value) * min(1, m.dt * 5);
  }

  /**
   * Bend a two-part limb so its end reaches `to` (creature space): the lower bone folds about the
   * creature's x axis in direction `sign`, then the whole limb swings to point at the target.
   */
  private limb(a: string, b: string, c: string, to: Vector3, w: number, sign: number): void {
    const { bone, rest } = this.c, A = bone[a]!, B = bone[b]!;
    A.parent!.updateWorldMatrix(true, false);
    const t = v1.copy(to).applyMatrix4(this.c.root.matrixWorld).applyMatrix4(m1.copy(A.parent!.matrixWorld).invert()).sub(A.position);
    const u = v2.copy(rest[b]!).sub(rest[a]!), v = v3.copy(rest[c]!).sub(rest[b]!), D = min(t.length(), (u.length() + v.length()) * 0.9995);
    // the fold that makes the limb exactly this long (distance shrinks as it folds)
    let lo = sign > 0 ? -0.5 : 0.5, hi = sign > 0 ? 2.6 : -2.6;
    const at = (x: number) => Math.hypot(u.x + v.x, u.y + v.y * cos(x) - v.z * sin(x), u.z + v.y * sin(x) + v.z * cos(x));
    for (let i = 0; i < 16; i++) {
      const mid = (lo + hi) / 2;
      if (at(mid) > D) lo = mid;
      else hi = mid;
    }
    const x = (lo + hi) / 2;
    q1.setFromAxisAngle(XAX, x);
    B.quaternion.slerp(q1, w);
    v.applyQuaternion(q1).add(u).normalize();
    A.quaternion.slerp(q2.setFromUnitVectors(v, t.normalize()), w);
    A.updateWorldMatrix(false, true);
  }

  /** Measurements the poses use. */
  get at() {
    const r = this.c.rest;
    return { shoulder: r.armL!, chest: r.chest!, head: r.head!, hipY: this.hipY, top: this.c.rig.top, stage: this.stage, kind: this.kind, wrist: r.handL!, L: this.legL };
  }
}

type PoseFn = (m: Mood, a: Animator) => Pose;

/** Everything it does, standing still. */
const POSES: Record<string, PoseFn> = {
  idle(m, a) {
    const p = new Pose(), t = m.time, k = Math.floor(t / 6), u = (t / 6) % 1, h = hash(k + (a.at.kind === 'sheep' ? 7 : 0)), on = smooth(0.1, 0.25, u) * (1 - smooth(0.75, 0.92, u)), br = sin(t * 1.7), sway = sin(t * 0.55);
    p.hip = [sway * 0.045, -0.035 - m.sleepy * 0.05, 0];
    p.hipR = [0.02, sway * 0.05, sway * -0.03];
    p.set('spine', 0.04 + m.sleepy * 0.12, 0, sway * 0.03).set('chest', 0.03 - br * 0.018, 0, sway * 0.02).set('neck', -0.02).set('head', -0.03 + m.sleepy * 0.15, 0, sway * -0.03);
    p.both('clav', 0, 0, br * 0.025).both('arm', 0.05 + sway * 0.03, 0, -0.27 + br * 0.012).both('fore', -0.3 - br * 0.02).both('hand', 0, 0, -0.1);
    const { head, top, shoulder } = a.at;
    if (a.calm) return p;
    if (h < 0.16 && a.at.kind !== 'chicken') {
      // scratches its head
      const s = sin(t * 14) * 0.012 * on;
      p.near = 'head';
      p.reach('R', [-head.x - 0.075 - s, top * 0.99 + s, head.z - 0.01], on).set('head', 0.05, 0, 0.2 * on);
      p.lid += 0.25 * on;
    } else if (h < 0.3) {
      // a great stretch and a yawn
      p.both('arm', mix(0.05, -0.4, on), 0, mix(-0.27, 1.35, on)).both('fore', mix(-0.3, -0.9, on)).set('spine', -0.16 * on).set('chest', -0.12 * on).set('head', -0.25 * on);
      p.jaw = smooth(0.25, 0.45, u) * (1 - smooth(0.6, 0.75, u));
      p.lid = mix(LID, 0.95, on);
      p.look = 1 - on;
    } else if (h < 0.46) {
      // hands on hips, surveying its land
      p.reach('L', [shoulder.x * 1.02 + 0.05, a.at.hipY + 0.045, 0.03], on).reach('R', [-shoulder.x * 1.02 - 0.05, a.at.hipY + 0.045, 0.03], on);
      p.set('chest', -0.08 * on, sin(u * PI * 2) * 0.3 * on).set('head', -0.05, sin(u * PI * 2) * 0.4 * on);
    } else if (h < 0.6) {
      // something on the ground: bends to look
      p.hipR = [0.25 * on, 0, 0];
      p.hip = [0, -0.12 * on, 0];
      p.set('spine', 0.3 * on).set('head', 0.15 * on, sin(t * 2) * 0.2 * on, 0.12 * on);
      p.reach('L', [0.1, a.at.hipY * 0.62, 0.12], on).reach('R', [-0.1, a.at.hipY * 0.62, 0.12], on);
      p.look = 1 - on;
    }
    if (m.carry) shoulderLoad(p, a);
    return p;
  },
  eat(m, a) {
    // reaches down, scoops something up, and munches it
    const p = new Pose(), u = (m.t / 2.4) % 1, down = smooth(0, 0.22, u) * (1 - smooth(0.32, 0.5, u)), up = smooth(0.42, 0.55, u) * (1 - smooth(0.9, 1, u)), { head, L, shoulder } = a.at;
    p.hip = [0, -0.12 - down * 0.3, -down * 0.1];
    p.hipR = [0.12 + down * 0.42, 0, 0];
    p.set('spine', 0.08 + down * 0.35).set('chest', 0.05 + down * 0.22).set('neck', -down * 0.15).set('head', up * 0.14 + down * 0.1, 0, sin(m.t * 5) * 0.05 * up);
    if (up > down) {
      p.near = 'head';
      p.reach('R', [-0.03, head.y - 0.07, head.z + 0.19], up);
    } else p.reach('R', [-shoulder.x * 0.5, 0.05, L * 0.95 + 0.05], down);
    p.set('armL', 0.1, 0, -0.2).set('foreL', -0.6).set('armR', -0.3, 0, 0.2).set('foreR', -0.8);
    p.jaw = up * (0.35 + 0.35 * sin(m.t * 11));
    p.lid = LID + up * 0.35;
    p.fist = 0.7;
    p.look = 0;
    return p;
  },
  sleep(m, a) {
    // curled on its side, one hand under its head
    const p = new Pose(), br = sin(m.time * 1.1), { shoulder } = a.at;
    p.plant = 0;
    p.look = 0;
    p.hip = [0, (shoulder.x * 0.78 + 0.02 - a.at.hipY) / a.at.L, 0];
    p.hipR = [0.1, 0, 1.38];
    p.set('spine', 0.3 + br * 0.02, 0, 0.03).set('chest', 0.2 - br * 0.03, 0, 0.05).set('neck', 0.18, 0, 0.12).set('head', 0.15, 0, 0.2);
    p.set('armR', -1.5, 0, 0.35).set('foreR', -1.9).set('armL', -1.0, 0, -0.42).set('foreL', -1.25).both('fing', 0);
    p.set('thighL', -1.35, 0, -0.1).set('shinL', 1.75).set('thighR', -1.1, 0, -0.05).set('shinR', 1.6).both('foot', 0.3);
    p.lid = 1;
    p.jaw = max(0, br) * 0.16;
    p.fist = 0.5;
    return p;
  },
  dance(m, a) {
    const p = new Pose(), t = m.t * 5.2, s = sin(t), c = cos(t), beat = abs(sin(t)), arm = floorMod(m.t / 2.4) < 0.5;
    p.hip = [s * 0.12, -0.16 + beat * 0.13, 0];
    p.hipR = [0.05, s * 0.25, -s * 0.14];
    p.set('spine', 0.02, -s * 0.12, s * 0.12).set('chest', -0.05, -s * 0.2, s * 0.12).set('neck', 0, s * 0.1).set('head', -0.05 + beat * 0.12, s * 0.15, -s * 0.18);
    if (arm) p.both('arm', -0.3, 0, 1.55 + beat * 0.25).set('foreL', -0.5 - s * 0.4).set('foreR', -0.5 + s * 0.4);
    else p.set('armL', -0.9 + s * 0.7, 0, 0.35).set('armR', -0.9 - s * 0.7, 0, -0.35).both('fore', -1.25);
    const l = a.at.L * 0.16;
    p.foot.L = [0.02 + max(0, s) * 0.03, max(0, s) * l, max(0, s) * 0.04];
    p.foot.R = [-0.02 - max(0, -s) * 0.03, max(0, -s) * l, max(0, -s) * 0.04];
    p.jaw = 0.3 + 0.2 * c;
    p.look = 0.2;
    return p;
  },
  play(m, a) {
    // claps and bounces for its small friend
    const p = new Pose(), t = m.t * 7, open = 0.5 + 0.5 * sin(t), { chest, L } = a.at, b = abs(sin(t * 0.5));
    p.hip = [0, -0.2 + b * 0.16, 0];
    p.hipR = [0.2, sin(t * 0.25) * 0.1, 0];
    p.set('spine', 0.12).set('chest', 0.08).set('head', 0.05, 0, sin(t * 0.25) * 0.2);
    const w = 0.03 + open * 0.13;
    p.near = 'chest';
    p.reach('L', [w, chest.y - 0.01, 0.27]).reach('R', [-w, chest.y - 0.01, 0.27]);
    p.foot.L = [0.02, 0, 0];
    p.foot.R = [-0.02, 0, 0];
    p.fist = 0;
    p.jaw = 0.45;
    void L;
    return p;
  },
  help(m, a) {
    // kneels to it, working with both hands
    const p = new Pose(), s = sin(m.t * 6), { shoulder, L } = a.at;
    p.hip = [0, -0.42, -0.08];
    p.hipR = [0.5, 0, s * 0.03];
    p.set('spine', 0.28).set('chest', 0.18, s * 0.08).set('neck', -0.1).set('head', 0.05, 0, s * 0.05);
    p.reach('L', [shoulder.x * 0.7, 0.07 + max(0, s) * 0.08, L * 0.95]).reach('R', [-shoulder.x * 0.7, 0.07 + max(0, -s) * 0.08, L * 0.95]);
    p.foot.L = [0.02, 0, 0.03];
    p.foot.R = [-0.02, 0, -0.05];
    p.look = 0.15;
    if (m.carry) shoulderLoad(p, a);
    return p;
  },
  trick(m, a) {
    // draws the magic up out of the ground and throws its arms wide to the sky
    const p = new Pose(), up = smooth(0.3, 1.5, m.t), s = sin(m.t * 18) * 0.012 * up, { chest, top, shoulder } = a.at;
    p.hip = [0, mix(-0.3, -0.02, up), 0];
    p.hipR = [mix(0.3, -0.06, up), 0, 0];
    p.set('spine', mix(0.25, -0.12, up)).set('chest', mix(0.15, -0.14, up)).set('neck', -0.1 * up).set('head', mix(0.2, -0.35, up));
    p.reach('L', [mix(0.1, shoulder.x * 1.7, up) + s, mix(chest.y * 0.5, top * 1.12, up), mix(0.25, 0.06, up)]).reach('R', [-mix(0.1, shoulder.x * 1.7, up) + s, mix(chest.y * 0.5, top * 1.12, up), mix(0.25, 0.06, up)]);
    p.fist = 0.1;
    p.jaw = up * 0.6;
    p.look = 0;
    p.lid = mix(0.5, 0, up);
    return p;
  },
  mischief(m, a) {
    // creeps up, then flings its arms about and crows with laughter
    const p = new Pose(), go = smooth(0.7, 1.1, m.t), s = sin(m.t * 13), { chest, shoulder, top } = a.at;
    p.hip = [0, mix(-0.3, -0.08, go) + abs(s) * 0.03 * go, 0];
    p.hipR = [mix(0.4, -0.05, go), 0, 0];
    p.set('spine', mix(0.3, -0.1, go)).set('chest', 0.05, 0, s * 0.05 * go).both('clav', 0, 0, 0.12 + s * 0.05 * go).set('head', mix(-0.2, -0.3, go), 0, s * 0.04 * go);
    p.reach('L', [mix(0.05, shoulder.x * 1.5, go), mix(chest.y, top * 1.02, go), mix(0.24, 0.12, go)]).reach('R', [mix(-0.05, -shoulder.x * 1.5, go), mix(chest.y, top * 1.02, go), mix(0.24, 0.12, go)]);
    p.jaw = go * (0.5 + 0.3 * s);
    p.lid = mix(0.45, 0.3, go);
    return p;
  },
  poop(m, a) {
    const p = new Pose(), s = sin(m.t * 24) * 0.012, { L, shoulder } = a.at;
    p.hip = [s, -0.55, -0.25];
    p.hipR = [0.55, 0, 0];
    p.set('spine', 0.15).set('chest', 0.05).set('neck', -0.2).set('head', -0.25 + s, 0, 0);
    p.reach('L', [shoulder.x * 0.85, L * 0.62, 0.16]).reach('R', [-shoulder.x * 0.85, L * 0.62, 0.16]);
    p.foot.L = [0.03, 0, 0];
    p.foot.R = [-0.03, 0, 0];
    p.lid = 0.75;
    p.fist = 0.9;
    p.look = 0.3;
    return p;
  },
  /** Stroked: melts into the hand, eyes shut, shoulders up, rocking. */
  joy(m) {
    const p = new Pose(), s = sin(m.time * 5);
    p.hip = [s * 0.05, -0.12, 0];
    p.hipR = [0.02, s * 0.08, s * 0.05];
    p.set('spine', 0.02, 0, -s * 0.06).set('chest', -0.06, 0, -s * 0.05).set('neck', -0.12, 0, s * 0.08).set('head', -0.24, 0, s * 0.16);
    p.both('clav', 0, 0, 0.16).both('arm', -0.35, 0, -0.2 + abs(s) * 0.1).both('fore', -1.1);
    p.lid = 0.82;
    p.jaw = 0.22;
    p.look = 0.1;
    return p;
  },
  /** Scolded: ducks behind its arms. */
  hurt(m, a) {
    const p = new Pose(), s = sin(m.time * 20) * 0.01, { head } = a.at;
    p.hip = [s, -0.34, -0.1];
    p.hipR = [0.35, 0.25, 0];
    p.set('spine', 0.32).set('chest', 0.22).set('neck', 0.25).set('head', 0.3, -0.25, 0.1);
    p.near = 'head';
    p.reach('L', [0.05, head.y - 0.02, head.z + 0.2]).reach('R', [-0.07, head.y + 0.06, head.z + 0.18]);
    p.lid = 0.95;
    p.look = 0;
    p.fist = 0.4;
    return p;
  },
};

const floorMod = (x: number) => x - Math.floor(x);

/** One arm up, steadying a tree across the shoulder. */
function shoulderLoad(p: Pose, a: Animator): void {
  const { shoulder, head } = a.at;
  p.reach('R', [-shoulder.x * 1.05, head.y - 0.01, shoulder.z + 0.12], 1);
  p.fist = 0.8;
}

export type { Bone };
