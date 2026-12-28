import { Bone, Euler, Matrix4, Quaternion, Vector3 } from 'three';
import type { PetAct, PetKind } from '../sim/pet';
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
  /** Leaning on the knuckles, 0..1: the hand targets are where the fists meet the ground, not where the wrists go. */
  knuckles = 0;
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
  fist = 0.35;

  set(b: string, x: number, y = 0, z = 0): this {
    this.r[b] = [x, y, z];
    return this;
  }
  add(b: string, x: number, y = 0, z = 0): this {
    const r = this.r[b] ?? [0, 0, 0];
    this.r[b] = [r[0] + x, r[1] + y, r[2] + z];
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
const XAX = new Vector3(1, 0, 0), YAX = new Vector3(0, 1, 0), ZAX = new Vector3(0, 0, 1);
const sin = Math.sin, cos = Math.cos, abs = Math.abs, max = Math.max, min = Math.min, PI = Math.PI;
interface Foot { x: number; z: number; a: number; step: number; ex: number; ez: number; ea: number; fx: number; fz: number; fa: number }
const newFoot = (): Foot => ({ x: 1e6, z: 0, a: 0, step: -1, ex: 0, ez: 0, ea: 0, fx: 0, fz: 0, fa: 0 });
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
  /** How much of each act there is just now, how fast that is changing, and how long it has gone on. */
  private w = new Map<string, { w: number; v: number; t: number }>();
  /** Where each foot was set down in the world; `step` runs 0..1 while it takes a step to where it ought to be (−1: standing). */
  private feet = { L: newFoot(), R: newFoot() };
  private phase = 0;
  /** The foot that came down this frame, if any. */
  step: 'L' | 'R' | null = null;
  private lookYaw = 0;
  private lookPitch = 0;
  private lookW = 0;
  private blink = 2;
  private wobble = { x: 0, v: 0, at: 0 };
  private tailLag = 0;
  private lastSpeed = 0;
  private sink: number | null = null;
  /** The top half trails when it sets off and tips on when it stops: a weight on a spring. */
  private tip = 0;
  private tipV = 0;
  private legL: number;
  private hipY: number;
  private H: Vector3;

  constructor(private c: Creature, private kind: PetKind, private stage: number) {
    const r = c.rest;
    this.hipY = r.hips!.y;
    this.legL = r.thighL!.y;
    this.H = r.head!;
  }

  private brow: [number, number] = [0, 0];
  private smile = 0;
  private squint = 0;

  update(m: Mood): void {
    const dt = m.dt, walking = m.speed > 0.05 && !m.swim;
    // weights: one of the acts, standing or walking; reactions sit on top. One act gathers way as the last one dies down
    // (it lies down by way of its hands and knees)
    const act = m.act === 'sleep' && m.t < 0.8 && this.kind !== 'chicken' ? 'rise' : m.act, main = m.swim ? 'swim' : walking ? 'walk' : POSES[act] ? act : 'idle';
    for (const k of new Set([...this.w.keys(), main])) {
      const to = k === main ? 1 : 0, o = this.w.get(k) ?? { w: this.w.size ? 0 : 1, v: 0, t: 0 }, rate = this.w.has('sleep') || main === 'sleep' ? 3.6 : [13, 11, 9.5][this.stage]!;
      const x = o.w - to, j = o.v + rate * x, e = Math.exp(-rate * dt);
      o.w = to + (x + j * dt) * e;
      o.v = (o.v - rate * j * dt) * e;
      // an act that is over runs on while it dies down: it follows through, and never jumps back to its beginning
      o.t = to ? m.t : o.t + dt;
      if (o.w < 0.004 && !to) this.w.delete(k);
      else this.w.set(k, o);
    }
    if (dt > 0) {
      const push = max(-4, min(4, (m.speed - this.lastSpeed) / m.scale / dt));
      this.lastSpeed = m.speed;
      for (let left = min(dt, 0.1); left > 0; left -= 0.02) {
        const h = min(0.02, left);
        this.tipV += (-push * 1.1 - this.tip * 60 - this.tipV * 7) * h;
        this.tip += this.tipV * h;
      }
    }
    const stride = this.legL * [1.35, 1.62, 1.6][this.stage]!;
    const was = this.phase;
    this.phase = (this.phase + (m.speed * dt) / (stride * m.scale)) % 1;
    // a foot comes down at the start of each half stride
    this.step = walking && Math.floor(was * 2) !== Math.floor(this.phase * 2) ? (this.phase < 0.5 ? 'L' : 'R') : null;
    const layers: [Pose, number][] = [];
    for (const [k, { w, t }] of this.w) layers.push([(k === 'walk' ? this.walk(m, stride) : k === 'swim' ? this.swim(m) : (POSES[k] ?? POSES.idle!)(t === m.t ? m : { ...m, t }, this)), w]);
    if (m.joy > 0.01) layers.push([POSES.joy!(m, this), m.joy * 9]);
    if (m.hurt > 0.01) layers.push([POSES.hurt!(m, this), m.hurt * 6]);
    this.apply(layers, m, walking || m.swim);
  }

  /**
   * Feet that stand stay where they were put. When the body has turned or drifted off them, one at a time they are
   * picked up and set down where they belong, the weight going to the other; so it steps round, and never swivels.
   */
  private plantFeet(F: { L: V3; R: V3; yL: number; yR: number }, hip: V3, m: Mood, free: boolean): void {
    const { x, z, yaw } = m.at, s = sin(yaw), c = cos(yaw), k = m.scale, L = this.legL, lasts = [0.24, 0.32, 0.4][this.stage]!;
    for (const f of ['L', 'R'] as const) {
      const T = this.feet[f], O = this.feet[f === 'L' ? 'R' : 'L'], g = f === 'L' ? 1 : -1, r = this.c.rest['foot' + f]!, lx = (r.x + F[f][0]) * k, lz = (r.z + F[f][2]) * k;
      const wx = x + lx * c + lz * s, wz = z - lx * s + lz * c;
      if (free || F[f][1] > 0.004 || Math.hypot(T.x - wx, T.z - wz) > 3 * k * L) {
        // carried through the air by what it is doing: any difference melts away
        const q = Math.hypot(T.x - wx, T.z - wz) > 3 * k * L ? 0 : Math.exp(-m.dt * 12);
        T.ex *= q;
        T.ez *= q;
        T.ea *= q;
        T.step = -1;
      } else {
        if (T.step < 0) {
          T.ex = T.x - wx;
          T.ez = T.z - wz;
          T.ea = T.a - yaw;
          T.ea -= Math.round(T.ea / (PI * 2)) * PI * 2;
          const far = Math.hypot(T.ex, T.ez) / k / L;
          if ((O.step < 0 && (far > 0.17 || abs(T.ea) > 0.36)) || far > 0.55) {
            T.step = 0;
            [T.fx, T.fz, T.fa] = [T.ex, T.ez, T.ea];
          }
        }
        if (T.step >= 0) {
          T.step += m.dt / lasts;
          const over = 1 - smooth(0.08, 0.92, T.step), up = sin(PI * min(1, T.step) ** 0.85);
          T.ex = T.fx * over;
          T.ez = T.fz * over;
          T.ea = T.fa * over;
          F[f][1] += up * L * (0.13 + 0.1 * min(1, abs(T.fa)));
          hip[0] -= g * up * 0.055;
          hip[1] -= up * 0.02;
          if (T.step >= 1) {
            T.step = -1;
            this.step = f;
          }
        }
      }
      T.x = wx + T.ex;
      T.z = wz + T.ez;
      T.a = yaw + T.ea;
      F[f][0] += (T.ex * c - T.ez * s) / k;
      F[f][2] += (T.ex * s + T.ez * c) / k;
      F[f === 'L' ? 'yL' : 'yR'] = T.ea;
    }
  }

  /** Heavy steps: each foot is still on the ground while the body passes over it, and every kind goes its own way. */
  private walk(m: Mood, stride: number): Pose {
    const G = GAIT[this.kind], heavy = this.stage === 2 ? 1 : 0, baby = this.stage === 0 ? 1 : 0;
    const p = stance(m, this), a = this.phase * PI * 2, S = stride * 0.6, run = smooth(0.9, 2.2, m.speed / m.scale), lift = this.legL * (G.lift + run * 0.1 + baby * 0.04);
    const step = (ph: number): [V3, number] => {
      ph = floorMod(ph);
      if (ph < 0.6) {
        const u = ph / 0.6;
        return [[0, 0, S * (0.5 - u)], u < 0.15 ? -G.heel * (1 - u / 0.15) : u > 0.7 ? ((u - 0.7) / 0.3) * G.toe : 0];
      }
      const u = (ph - 0.6) / 0.4;
      // the foot leaves slowly, hangs, and comes down flat and sure
      return [[0, lift * sin(PI * u ** 0.85), S * (-0.5 + u * u * (3 - 2 * u))], mix(G.toe, -G.heel, smooth(0, 0.6, u))];
    };
    if (this.kind === 'monkey' && this.stage === 1) {
      // it straightens up a little to get along
      p.hip[1] += 0.075;
      p.hipR[0] -= 0.04;
      p.r.armL![0] *= 0.35;
      p.r.armR![0] *= 0.35;
    }
    if (this.kind === 'monkey' && heavy && m.carry) {
      // with its hands full the old ape goes upright, stooped and bandy-legged
      p.hip = [p.hip[0], -0.13, -0.1];
      p.hipR[0] = 0.24;
      p.set('spine', 0.12).set('chest', 0.08).set('neck', -0.14).set('head', -0.2).both('arm', 0.05, 0, -0.16);
    }
    const wide = p.foot.L[0] * 0.4;
    [p.foot.L, p.foot.pL] = step(this.phase);
    [p.foot.R, p.foot.pR] = step(this.phase + 0.5);
    // setting off before it has quite turned round, it steps the way it is going
    const dw = max(-1.9, min(1.9, m.way));
    for (const f of [p.foot.L, p.foot.R]) [f[0], f[2]] = [f[2] * sin(dw), f[2] * cos(dw)];
    p.foot.L[0] += wide;
    p.foot.R[0] -= wide;
    // each part of the body follows the one below it a little late, so the weight travels up through it
    const c1 = cos(a), s1 = sin(a), late = (d: number) => cos(a * 2 - 0.9 - d), roll = (d: number) => sin(a - d), twist = (d: number) => cos(a - d), B = [0.75, 0.95, 1.25][this.stage]!;
    p.hip = [p.hip[0] + s1 * 0.055 * B * G.sway, p.hip[1] - 0.032 - G.drop * B * late(0), p.hip[2] + 0.02 + run * 0.05];
    p.hipR = [p.hipR[0] + G.lean + run * 0.14 + 0.035 * late(0.2), -c1 * 0.19 * G.twist, s1 * 0.085 * B * G.sway];
    p.add('spine', 0.04 * late(0.5), twist(0.2) * 0.13 * G.twist, -roll(0.2) * 0.06 * B * G.sway);
    p.add('chest', 0.055 * late(0.8), twist(0.35) * 0.2 * G.twist, -roll(0.4) * 0.075 * B * G.sway);
    // the head nods along behind, and turns to see where it is and who is about
    const gaze = this.calm ? 0 : dart(m.time * 0.45, 3) * 0.32, peer = this.calm ? 0 : dart(m.time * 0.45, 8) * 0.1;
    p.add('neck', 0.05 * late(1.4) - G.lean * 0.5, -twist(0.5) * 0.09 * G.twist + gaze * 0.4, roll(0.7) * 0.02);
    p.add('head', 0.075 * late(1.9) - run * 0.08 - G.lean * 0.5 + peer, -twist(0.6) * 0.07 * G.twist + gaze * 0.6, roll(0.9) * 0.06 * G.sway - gaze * 0.12);
    p.both('clav', 0, 0, 0.05 * late(0.6));
    const sw = (G.swing + run * 0.35) * (heavy ? 0.85 : 1), al = twist(0.25), be = (x: number) => max(0, x);
    if (this.kind === 'monkey' && heavy && !m.carry) {
      // an old ape goes on its knuckles, each hand down with the opposite foot
      const { shoulder } = this.at, walkOn = (ph: number): V3 => {
        const [f] = step(ph);
        return [0, f[1] * 0.9, f[2] * 0.9];
      }, hl = walkOn(this.phase + 0.44), hr = walkOn(this.phase + 0.94);
      const x = shoulder.x * 1.42;
      p.reach('L', [x, hl[1] + m.ground(x, 0.3 + hl[2]), 0.3 + hl[2]]).reach('R', [-x, hr[1] + m.ground(-x, 0.3 + hr[2]), 0.3 + hr[2]]);
      p.fist = p.knuckles = 1;
    } else if (this.kind === 'chicken') {
      // the head waits in the air while the body walks under it, then darts forward to catch up
      const u = floorMod(this.phase * 2 + 0.12), off = u < 0.62 ? 1 - (u / 0.62) * 2 : -1 + smooth(0, 1, (u - 0.62) / 0.38) * 2, k = (0.26 + baby * 0.06) * off;
      p.add('chest', k * 0.12).add('neck', k).add('head', -k * 1.08);
      p.both('arm', p.r.armL![0] + 0.05 * late(0.5), 0, p.r.armL![2] + 0.05 + 0.06 * late(0.4) + run * 0.5).both('hand', p.r.handL![0] - run * 0.4);
      // toes curl shut as the foot comes up
      for (const f of ['L', 'R'] as const) p.set('toes' + f, min(1, (p.foot[f][1] / lift) * 1.1) * 0.8);
    } else {
      p.set('armL', al * sw + p.r.armL![0], 0, p.r.armL![2]).set('armR', -al * sw + p.r.armR![0], 0, p.r.armR![2]);
      // the forearm swings through after the upper arm, and the hand after that
      const af = twist(0.75), ah = twist(1.25);
      p.set('foreL', G.elbow - be(-af) * 0.5 - run * 0.5).set('foreR', G.elbow - be(af) * 0.5 - run * 0.5);
      p.set('handL', 0.1 + 0.3 * ah, 0, -0.08).set('handR', 0.1 - 0.3 * ah, 0, 0.08);
      p.fist = max(p.fist, 0.5);
      p.hand.wL = p.hand.wR = 0;
    }
    if (m.carry) shoulderLoad(p, this);
    p.look = 0.75;
    return p;
  }

  /** Paddling: stretched out along the water with its head held high, hands reaching forward and pulling under, legs kicking behind. */
  private swim(m: Mood): Pose {
    const p = new Pose(), a = m.time * [6.4, 5, 3.9][this.stage]!, { shoulder, chest, L } = this.at, bird = this.kind === 'chicken', ram = this.kind === 'sheep';
    p.plant = 0;
    p.hipR = [bird ? 0.35 : ram ? 0.84 : 1.02, sin(a) * 0.07, sin(a) * 0.1];
    p.hip = [sin(a) * 0.05, (bird ? -0.12 : ram ? 0.0 : 0.02) + sin(a * 2 + 0.6) * 0.035, bird ? 0 : -0.35];
    p.set('spine', bird ? 0 : 0.1, 0, sin(a) * 0.05).set('chest', bird ? 0 : 0.06, -sin(a) * 0.14, sin(a) * 0.05);
    if (bird) {
      // like a duck: the body rides level and still, the feet work underneath and the wings are held clear
      p.set('neck', -0.12 + 0.08 * sin(a * 2)).set('head', -0.2 - 0.08 * sin(a * 2)).both('arm', 0.35, 0, 0.32 + 0.06 * sin(a)).both('fore', -0.5).both('hand', 0.1);
      for (let i = 0; i < 3; i++) p.set('tail' + i, 0.15, sin(a) * 0.12);
    } else {
      p.set('neck', -0.5).set('head', -0.52 - 0.05 * sin(a * 2), 0, -sin(a) * 0.05);
      // each hand goes out along the water, in, and back underneath
      const paddle = (u: number, g: number): V3 => [g * (shoulder.x * 1.15 + max(0, -sin(u)) * 0.03), this.hipY + chest.y * 0.1 + 0.02 + (sin(u) > 0 ? 0.05 : 0.13) * sin(u), L * 0.75 + 0.36 + 0.13 * cos(u)];
      p.reach('L', paddle(a, 1)).reach('R', paddle(a + PI, -1));
      for (let i = 0; i < 5; i++) p.set('tail' + i, [-0.75, -0.2, 0, 0.1, 0.1][i]!, sin(a * 0.5 - i * 0.6) * 0.16);
    }
    const k = bird ? 0.55 : 0.34;
    p.set('thighL', (bird ? -0.25 : 0.12) + sin(a + PI) * k).set('thighR', (bird ? -0.25 : 0.12) + sin(a) * k);
    p.set('shinL', 0.35 + max(0, cos(a + PI)) * 0.5).set('shinR', 0.35 + max(0, cos(a)) * 0.5).both('foot', bird ? 0.2 : 0.5);
    p.fist = 0.1;
    p.brow = [0.7, 0];
    p.look = 0.5;
    return p;
  }

  private apply(layers: [Pose, number][], m: Mood, free: boolean): void {
    const { bone, rest } = this.c;
    let W = 0;
    for (const [, w] of layers) W += w;
    const sum: Record<string, V3> = {}, hip: V3 = [0, 0, 0], hipR: V3 = [0, 0, 0], F = { L: [0, 0, 0] as V3, R: [0, 0, 0] as V3, pL: 0, pR: 0, yL: 0, yR: 0 }, hand = { L: [0, 0, 0] as V3, R: [0, 0, 0] as V3, wL: 0, wR: 0 };
    let plant = 0, jaw = 0, lid = 0, look = 0, fist = 0, raise = 0, frown = 0, smile = 0, squint = 0, chew = 0, knuckles = 0;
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
      raise += p.brow[0] * w;
      frown += p.brow[1] * w;
      smile += p.smile * w;
      squint += p.squint * w;
      chew += p.chew * w;
      knuckles += p.knuckles * w;
    }

    // ---- look: head and eyes turn to what matters, the eyes first ----
    let yaw = 0, pitch = 0;
    if (m.look) {
      v1.copy(m.look).sub(this.H);
      yaw = Math.atan2(v1.x, v1.z);
      pitch = Math.atan2(v1.y, Math.hypot(v1.x, v1.z));
      if (abs(yaw) > 2.2) yaw = pitch = 0;
    }
    // turning round, the head goes first and the body follows it
    const lead = min(1, abs(m.ahead) * 1.6) * min(1, look * 1.4);
    yaw = mix(yaw, max(-1.2, min(1.2, m.ahead)), lead);
    const lw = max(m.look ? look : 0, lead);
    this.lookW += (lw - this.lookW) * (1 - Math.exp(-m.dt * (lead > 0.3 ? 9 : 4)));
    const ty = max(-1.25, min(1.25, yaw)) * this.lookW, tp = max(-0.6, min(0.75, pitch)) * this.lookW;
    this.lookYaw += (ty - this.lookYaw) * (1 - Math.exp(-m.dt * (5 + lead * 5)));
    this.lookPitch += (tp - this.lookPitch) * (1 - Math.exp(-m.dt * 5));

    if (plant > 0.5) this.plantFeet(F, hip, m, free);

    // ---- spine to skull ----
    const L = this.legL;
    bone.hips!.position.set(rest.hips!.x + hip[0] * L, rest.hips!.y + hip[1] * L, rest.hips!.z + hip[2] * L);
    bone.hips!.quaternion.setFromEuler(e1.set(...hipR, 'YXZ'));
    // the ground under both feet lifts or sinks the hips, and the feet find it
    const gL = m.ground(rest.footL!.x + F.L[0], rest.footL!.z + F.L[2]), gR = m.ground(rest.footR!.x + F.R[0], rest.footR!.z + F.R[2]);
    const lim = L * 0.45, cg = (g: number) => max(-lim, min(lim, g));
    const sink = min(cg(gL), cg(gR)) * 0.6 + (cg(gL) + cg(gR)) * 0.15;
    this.sink = this.sink === null ? sink : this.sink + (sink - this.sink) * (1 - Math.exp(-m.dt * 7));
    bone.hips!.position.y += this.sink * plant;
    for (const k in rest) {
      if (k === 'hips') continue;
      const r = sum[k];
      bone[k]!.quaternion.setFromEuler(e1.set(r?.[0] ?? 0, r?.[1] ?? 0, r?.[2] ?? 0, 'YXZ'));
    }
    const tip = max(-0.3, min(0.3, this.tip));
    bone.spine!.quaternion.premultiply(q1.setFromAxisAngle(XAX, tip * 0.8));
    bone.head!.quaternion.premultiply(q1.setFromAxisAngle(XAX, tip * 0.9));
    bone.neck!.quaternion.premultiply(q1.setFromEuler(e1.set(-this.lookPitch * 0.35, this.lookYaw * 0.4, 0, 'YXZ')));
    bone.head!.quaternion.premultiply(q1.setFromEuler(e1.set(-this.lookPitch * 0.55, this.lookYaw * 0.5, this.lookYaw * -0.08, 'YXZ')));
    // a baby has no neck to drop its chin into: its head tips back instead
    const chub = bone.browL && this.stage === 0 ? 1 : 0;
    bone.head!.quaternion.multiply(q1.setFromAxisAngle(XAX, -jaw * 0.24 * chub));
    const drop = jaw * mix(0.42, 0.27, chub) - 0.06 * max(0, 1 - jaw * 5); // lips pressed together when it isn't saying anything
    bone.jaw!.quaternion.premultiply(q1.setFromAxisAngle(XAX, drop));

    // ---- mouth and cheeks ----
    smile += (max(-0.5, min(0.45, m.nature * 0.3)) + (this.stage === 0 ? (this.kind === 'sheep' ? 0.18 : 0.35) * (m.act === 'sleep' ? 0 : 1 - m.sleepy) : 0)) * (1 - abs(smile)); // (the young are easily pleased)
    const ease = 1 - Math.exp(-m.dt * 9), hs = this.c.rig.head;
    this.smile += (smile - this.smile) * (m.dt > 0 ? ease : 1);
    this.squint += (squint - this.squint) * (m.dt > 0 ? ease : 1);
    for (const s of ['L', 'R'] as const) {
      const g = s === 'L' ? 1 : -1, k = this.smile, H = rest.head!, up = max(0, k), full = max(0, chew * g), b = bone['grin' + s], c = bone['cheek' + s];
      if (b) {
        // the corners hang half way between skull and jaw, and a smile draws them up and back
        const r = rest['grin' + s]!, J = rest.jaw!;
        v1.copy(r).sub(J).applyAxisAngle(XAX, drop * 0.5).add(J).sub(H);
        b.position.set(v1.x + g * (0.006 * up + 0.002 * full) * hs, v1.y + (k > 0 ? 0.0125 : 0.026) * k * hs, v1.z - 0.007 * up * hs);
        b.quaternion.setFromAxisAngle(XAX, drop * 0.5).premultiply(q1.setFromAxisAngle(ZAX, g * k * 0.35));
      }
      if (c) {
        const r = rest['cheek' + s]!, lift = up + squint * 0.3;
        c.position.set(r.x - H.x + g * (0.004 * lift + 0.004 * full) * hs, r.y - H.y + (0.0115 * lift + 0.001 * full) * hs, r.z - H.z + 0.002 * lift * hs);
        c.scale.setScalar(1 + 0.10 * lift + 0.34 * full);
      }
    }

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
    // a cock's comb and wattles swing with every move of his head, a little after it
    if (bone.wattL) {
      const x = (this.wobble.x += this.wobble.v * m.dt), now = this.lookYaw + sum.head![1]! * 1.2 + sin(this.phase * PI * 4) * 0.35 * min(1, m.speed), k = 90;
      this.wobble.v += ((now - this.wobble.at) / max(m.dt, 0.004) * 1.0 - x * k - this.wobble.v * 5) * min(m.dt, 0.03);
      this.wobble.at = now;
      const w = max(-0.7, min(0.7, x * 1.6));
      bone.comb!.quaternion.multiply(q1.setFromAxisAngle(ZAX, w * 0.28));
      for (const s of ['L', 'R'] as const) bone['watt' + s]!.quaternion.multiply(q1.setFromEuler(e1.set(-(sum.head![0] ?? 0) * 0.6 - this.lookPitch * 0.4, 0, w)));
    }
    // fingers close
    for (const s of ['L', 'R'] as const) {
      const g = s === 'L' ? 1 : -1, A = this.c.rig.grip;
      if (A) {
        // knuckles, then the middle joints, and the thumb across
        v1.set(A[0]!, A[1]! * g, A[2]! * g).normalize();
        bone['fing' + s]!.quaternion.multiply(q1.setFromAxisAngle(v1, -(fist * 1.3 - 0.35)));
        bone['tips' + s]!.quaternion.multiply(q1.setFromAxisAngle(v1, -(fist * 1.75 - 0.3)));
        bone['thumb' + s]!.quaternion.multiply(q1.setFromAxisAngle(v1, -(fist * 0.5 - 0.1)));
      } else bone['fing' + s]!.quaternion.multiply(q1.setFromEuler(e1.set(0, 0, -g * fist * 1.25)));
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
      if (w > 0.02) {
        const on = knuckles / w, y = hand[s][1] / w, at = v4.set(hand[s][0] / w, y + WRIST * on, hand[s][2] / w);
        this.limb('arm' + s, 'fore' + s, 'hand' + s, at, min(1, w), -1);
        if (on > 0.02) {
          // see how low the fist really hangs from there, and set the wrist so that it just rests on the ground
          const low = min(...['fing', 'tips'].map((f) => v1.setFromMatrixPosition(bone[f + s]!.matrixWorld).applyMatrix4(m2).y)) - KNUCKLE;
          at.y += (y - low) * on;
          this.limb('arm' + s, 'fore' + s, 'hand' + s, at, min(1, w), -1);
        }
      }
      if (plant > 0.02) {
        const f = F[s], r = rest['foot' + s]!, g = s === 'L' ? gL : gR, p = s === 'L' ? F.pL : F.pR, own = s === 'L' ? F.yL : F.yR;
        // on tiptoe the ankle rises as the heel lifts
        const toe = rest['toes' + s]!, len = Math.hypot(toe.y - r.y, toe.z - r.z), rise = p > 0 ? sin(p) * len * 0.8 : 0;
        this.limb('thigh' + s, 'shin' + s, 'foot' + s, v4.set(r.x + f[0], r.y + f[1] + cg(g) + rise, r.z + f[2] + (p > 0 ? (1 - cos(p)) * len * 0.5 : 0)), min(1, plant), 1);
        // the sole stays level with the ground, but for the roll of the step
        const b = bone['foot' + s]!, dz = 0.06, slope = Math.atan2(cg(m.ground(r.x + f[0], r.z + f[2] + dz)) - cg(g), dz);
        b.parent!.updateWorldMatrix(true, false);
        this.c.root.getWorldQuaternion(q2);
        b.parent!.getWorldQuaternion(q3).invert().multiply(q2).multiply(q1.setFromAxisAngle(YAX, own)).multiply(q1.setFromAxisAngle(XAX, p - slope));
        b.quaternion.slerp(q3, min(1, plant));
        if (p > 0) bone['toes' + s]!.quaternion.multiply(q1.setFromAxisAngle(XAX, -p * 0.9));
        b.updateWorldMatrix(false, true);
      }
    }

    // ---- brows ----
    if (bone.browL) {
      // now and then something crosses its mind
      const think = hash(Math.floor(m.time * 0.45) + 5), flash = m.act === 'sleep' ? 0 : smooth(0, 0.12, (m.time * 0.45) % 1) * (1 - smooth(0.4, 0.6, (m.time * 0.45) % 1));
      raise += (think > 0.72 ? 0.7 : 0) * flash + (this.lookW > 0.5 ? 0.35 : 0) + max(0, m.nature) * 0.15;
      frown += (think < 0.18 ? 0.6 : 0) * flash + max(0, -m.nature) * 0.65;
      const H = rest.head!, k = Math.exp(-m.dt * 9);
      this.brow[0] = raise + (this.brow[0] - raise) * k;
      this.brow[1] = frown + (this.brow[1] - frown) * k;
      for (const s of ['L', 'R'] as const) {
        const b = bone['brow' + s]!, r = rest['brow' + s]!, g = s === 'L' ? 1 : -1, knit = this.brow[1], up = min(this.brow[0], this.kind === 'chicken' && this.stage === 0 ? 0.45 : 2), u = H.y * 0.013;
        b.position.set(r.x - H.x - g * max(0, knit) * u * 0.4, r.y - H.y + (up - max(0, knit) * 0.55) * u, r.z - H.z);
        b.quaternion.setFromAxisAngle(ZAX, g * knit * 0.3);
      }
    }

    // ---- eyes and lids ----
    if ((this.blink -= m.dt) < -0.16) this.blink = 1.6 + hash(Math.floor(m.time * 3)) * 4;
    const blinkShut = this.blink < 0 ? sin((-this.blink / 0.16) * PI) : 0;
    const shut = max(blinkShut, min(1, lid + ({ monkey: [0, 0.1, 0.16], sheep: [-0.1, 0.12, 0.13], chicken: [-0.17, 0, 0] }[this.kind][this.stage]!) + m.sleepy * 0.3)), E = this.c.rig.eyes;
    const dart = (hash(Math.floor(m.time * 0.7)) - 0.5) * 0.3 * (1 - this.lookW);
    this.c.eyes.forEach((e, i) => {
      const s = i ? -1 : 1, base = s * E.turn;
      const ly = m.look || lead > 0.3 ? max(-0.42, min(0.42, (yaw - this.lookYaw * 0.9) * this.lookW - base * 0.7)) : dart - base * 0.35, lp = m.look ? max(-0.3, min(0.3, (pitch - this.lookPitch * 0.9) * this.lookW)) : dart * 0.3;
      e.rotation.set(-lp, base + ly, 0, 'YXZ');
      const up = this.c.lids[i * 2]!, low = this.c.lids[i * 2 + 1]!, H = rest.head!;
      // a shut eye sinks back a little under its lids
      const sunk = E.r * (this.kind === 'chicken' || this.stage === 0 ? 0.68 : 0.40) * smooth(0.45, 1, shut);
      for (const o of [e, up, low]) {
        o.position.x = s * E.at[0]! - H.x - sin(base) * sunk;
        o.position.z = E.at[2]! - H.z - cos(base) * sunk;
      }
      // half-spheres: at 0 they cover the top and bottom halves of the ball, so they swing back out of the way
      // a cheek pushes the lower one up past the middle of the eye, and then they meet in an arch: a smile, not a doze
      const under = mix(mix(0.95, 0.35, shut * 0.8), -0.24, this.squint);
      const tilt = s * E.tilt * (1 - this.squint * 0.7), closed = smooth(0.55, 1, shut);
      low.rotation.set(under - closed * 0.06, base, tilt * closed);
      up.rotation.set(min(mix(-1.08, mix(0.5, -0.2, this.squint), shut) - lp * 0.6 * (1 - closed), under + 0.1), base, tilt);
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

/** How each kind goes: how far it leans into it, how high it lifts its feet, how it rolls, sinks and swings. */
const GAIT: Record<PetKind, { lean: number; lift: number; heel: number; toe: number; sway: number; twist: number; drop: number; swing: number; elbow: number }> = {
  monkey: { lean: 0.1, lift: 0.12, heel: 0.36, toe: 0.65, sway: 1.35, twist: 1.35, drop: 0.052, swing: 0.55, elbow: -0.3 },
  sheep: { lean: 0.12, lift: 0.16, heel: 0.08, toe: 0.55, sway: 0.95, twist: 1.0, drop: 0.045, swing: 0.55, elbow: -0.42 },
  chicken: { lean: 0.05, lift: 0.26, heel: 0.1, toe: 0.7, sway: 1.0, twist: 0.6, drop: 0.026, swing: 0, elbow: 0 },
};
/** When a big ape leans on its knuckles: about how high the wrist rides, and how thick a finger is. */
const WRIST = 0.066, KNUCKLE = 0.03;

/** Still, then a quick turn to the next thing, then still: how a bird looks about. -1..1 */
const dart = (t: number, seed: number): number => {
  const k = Math.floor(t), v = (i: number) => hash(i * 3 + seed) * 2 - 1;
  return mix(v(k - 1), v(k), smooth(0, 0.14, t - k));
};

/** A hen spends some of her time on one leg: these long turns of it (seconds). */
export const PERCH = 11;
export const legUp = (k: number): boolean => hash(k) > 0.55;

/** How each of the nine holds itself when it has nothing to do. */
function stance(m: Mood, a: Animator): Pose {
  const p = new Pose(), t = m.time, br = sin(t * 1.7), sway = sin(t * 0.55), { kind, stage, shoulder, hipY } = a.at, tired = m.sleepy;
  p.hip = [sway * 0.045, -0.035 - tired * 0.05, 0];
  p.hipR = [0.02, sway * 0.05, sway * -0.03];
  p.both('clav', 0, 0, br * 0.025);
  p.set('spine', 0.04 + tired * 0.12, 0, sway * 0.03).set('chest', 0.03 - br * 0.018, 0, sway * 0.02).set('neck', -0.02).set('head', -0.03 + tired * 0.15, 0, sway * -0.03);
  p.both('arm', 0.05 + sway * 0.03, 0, -0.27 + br * 0.012).both('fore', -0.3 - br * 0.02).both('hand', 0, 0, -0.1);
  if (kind === 'monkey' && stage === 0) {
    // a toddler: bow legs, belly out, hands up for balance
    p.hip = [sway * 0.07, -0.1 - tired * 0.05, 0.02];
    p.hipR = [-0.06, sway * 0.09, sway * -0.05];
    p.set('spine', 0.02 + tired * 0.12, 0, sway * 0.05).set('chest', 0.12, 0, sway * 0.03).set('head', -0.08 + tired * 0.2, 0, 0.09 + sway * 0.05);
    p.set('armL', -0.32 + sway * 0.06, 0, -0.06).set('armR', -0.42 - sway * 0.06, 0, 0.1).set('foreL', -1.05 - br * 0.03).set('foreR', -1.25 + br * 0.03).both('hand', 0.35, 0, -0.15);
    p.foot.L = [0.022, 0, 0.012];
    p.foot.R = [-0.022, 0, -0.004];
    p.fist = 0.55;
  } else if (kind === 'monkey' && stage === 1) {
    // a young giant sure of his strength: chest out, knees a little bent, great arms hanging clear of his sides, weight on one hip
    p.hip = [0.07 + sway * 0.05, -0.085 - tired * 0.05, -0.03];
    p.hipR = [0.07, 0.1 + sway * 0.05, -0.05 + sway * -0.03];
    p.set('spine', 0.05 + tired * 0.16, -0.02, 0.05 + sway * 0.03).set('chest', -0.02 - br * 0.026, -0.07, 0.03).set('neck', 0.02).set('head', -0.05 + tired * 0.2, 0, sway * -0.04);
    p.set('armL', -0.1 + sway * 0.05, 0, 0.0).set('armR', 0.0 - sway * 0.05, 0, 0.02).set('foreL', -0.32 - br * 0.02).set('foreR', -0.24 + br * 0.02).both('hand', 0.1, 0, -0.06);
    p.foot.L = [0.03, 0, 0.05];
    p.foot.R = [-0.026, 0, -0.03];
    p.fist = 0.3;
  } else if (kind === 'monkey') {
    // a silverback: leaning on its knuckles, great shoulders over them, looking out from under its brow
    p.hip = [sway * 0.03, -0.2 - tired * 0.04, -0.34];
    p.hipR = [0.68, sway * 0.03, sway * -0.02];
    p.set('spine', 0.2 + tired * 0.08, 0, sway * 0.02).set('chest', 0.1 - br * 0.022, 0, sway * 0.02).set('neck', -0.4).set('head', -0.54 + tired * 0.3, 0, sway * -0.03);
    p.both('clav', 0, 0, 0.1 + br * 0.03).both('hand', 0.2);
    const x = shoulder.x * 1.3;
    p.reach('L', [x, m.ground(x, 0.31), 0.31]).reach('R', [-x, m.ground(-x, 0.27), 0.27]);
    p.fist = p.knuckles = 1;
    p.foot.L = [0.02, 0, 0.0];
    p.foot.R = [-0.02, 0, 0.03];
  } else if (kind === 'sheep' && stage === 0) {
    // a lamb new to its legs: splayed, knees together, never quite still, hooves tucked up to its chest
    const wob = sin(t * 2.3) * 0.6 + sin(t * 3.7) * 0.4;
    p.hip = [wob * 0.035, -0.09 - tired * 0.05, -0.02];
    p.hipR = [0.1, wob * 0.03, wob * -0.03];
    p.set('spine', 0.05 + tired * 0.12, 0, wob * 0.03).set('chest', 0.02, 0, wob * 0.02).set('neck', 0.04).set('head', 0.02 + tired * 0.2, 0, -0.1 + sway * 0.05);
    p.both('arm', -0.5 + wob * 0.03, 0, -0.42).both('fore', -1.35 - br * 0.03).both('hand', 0.9);
    p.foot.L = [0.036, 0, 0.026];
    p.foot.R = [-0.036, 0, -0.018];
  } else if (kind === 'sheep' && stage === 1) {
    // a young ram who thinks well of himself: chest out, chin in, one foot forward
    p.hip = [-0.05 + sway * 0.03, -0.03 - tired * 0.05, 0.0];
    p.hipR = [-0.05, -0.1 + sway * 0.03, 0.03];
    p.set('spine', -0.05 + tired * 0.15, 0.04, -0.02).set('chest', -0.1 - br * 0.02, 0.06, 0).set('neck', 0.06).set('head', 0.12 + tired * 0.15, 0, sway * -0.03);
    p.both('arm', 0.2, 0, -0.16 + br * 0.015).both('fore', -0.72 - br * 0.02).both('hand', 0.35, 0, -0.1);
    p.foot.L = [0.012, 0, 0.075];
    p.foot.R = [-0.01, 0, -0.03];
    p.fist = 0.6;
  } else if (kind === 'sheep') {
    // an old ram: stooped under its horns, arms hanging heavy before it
    p.hip = [0.03 + sway * 0.03, -0.08 - tired * 0.05, -0.05];
    p.hipR = [0.08, sway * 0.04, sway * -0.03];
    p.set('spine', 0.2 + tired * 0.1, 0, sway * 0.03).set('chest', 0.14 - br * 0.02, 0.04, 0).set('neck', 0.04).set('head', -0.2 + tired * 0.3, 0, 0.05 + sway * -0.03);
    p.set('armL', -0.06 + sway * 0.03, 0, -0.22).set('foreL', -0.62 - br * 0.02).set('armR', -0.24 + sway * 0.03, 0, 0.2).set('foreR', -0.4 - br * 0.02).both('hand', 0.2);
    p.foot.L = [0.024, 0, 0.03];
    p.foot.R = [-0.024, 0, -0.02];
  } else {
    // birds: wings folded along the flanks, head flicking from one thing to the next
    const q = t * (stage === 0 ? 1.5 : 0.95), y = a.calm ? 0 : dart(q, 1), n = a.calm ? 0 : dart(q, 2), o = a.calm ? 0 : dart(q * 0.6, 5);
    const proud = stage === 2 ? 1 : 0, chick = stage === 0 ? 1 : 0;
    p.hip = [sway * 0.03 + (proud || chick ? 0 : -0.1), -0.03 - tired * 0.08, 0.02];
    p.hipR = [chick ? 0.04 : -0.02 - proud * 0.1, sway * 0.03, proud || chick ? 0 : 0.05];
    p.set('spine', -0.02 - proud * 0.05 + tired * 0.1).set('chest', -0.02 - proud * 0.08 - br * 0.02, 0, proud || chick ? 0 : -0.04).set('neck', 0.05 - proud * 0.12 + o * 0.12, y * 0.2).set('head', 0.02 + proud * 0.2 - o * 0.12 + tired * 0.25, y * 0.4, n * (chick ? 0.36 : 0.22));
    p.both('arm', 0.3 - chick * 0.26, 0, -0.2 + proud * 0.03 + br * 0.015 + chick * 0.16).both('fore', -0.3 + chick * 0.18)
      .both('hand', 0.12, 0, -0.05);
    // a chick can't keep its wings still
    if (chick && !a.calm) p.both('arm', 0.04, 0, -0.04 + max(0, sin(t * 0.8) - 0.7) * (1.2 + sin(t * 40) * 1.0));
    p.foot.L = [-0.004, 0, 0.012];
    p.foot.R = [0.004, 0, -0.012];
    for (let i = 0; i < 3; i++) p.set('tail' + i, proud * 0.06 + br * 0.01 - tired * 0.22);
    p.fist = 0;
    if (tired) {
      // worn out: wings trailing, neck sunk into its shoulders, the head nodding off and jerking up again
      const u = (t * 0.32) % 1, nod = tired * smooth(0.1, 0.8, u) * (1 - smooth(0.86, 0.92, u));
      p.hip[1] -= 0.12 * tired;
      p.hipR[0] += 0.1 * tired;
      p.add('chest', 0.12 * tired).add('neck', (0.18 + 0.16 * nod) * tired).add('head', 0.32 * nod - 0.1 * tired, 0, 0.1 * nod).both('arm', 0.18 - chick * 0.1, 0, -0.1 * tired + chick * 0.1);
      p.lid = mix(LID, 1.05, min(1, tired * 0.55 + nod * 0.6));
    }
    // a hen stands on one leg for a while, the other drawn up into its feathers
    const up = !proud && !chick && !a.calm && legUp(Math.floor(t / PERCH)) ? smooth(0.12, 0.2, (t / PERCH) % 1) * (1 - smooth(0.86, 0.93, (t / PERCH) % 1)) : 0;
    if (up) {
      p.foot.R = [0.02 * up, 0.11 * up, 0.03 * up];
      p.foot.pR = 0.5 * up;
      p.set('toesR', 1.1 * up);
      p.hip[0] = mix(p.hip[0], 0.2, up);
      p.hipR[2] = mix(p.hipR[2], -0.08, up);
    }
  }
  void hipY;
  return p;
}

/** Every kind has a dance of its own. The step comes on the beat; every few bars the figure changes. */
const DANCE: Record<PetKind, PoseFn> = {
  /** Apes stomp and drum on their chests, then sway with their arms in the air. */
  monkey(m, a) {
    const p = new Pose(), { shoulder, chest, top, L, stage } = a.at, t = m.t * [6.6, 5.6, 4.6][stage]!, s = sin(t), beat = abs(s), k = figure(m.t, 4.6), drum = t * 2;
    const wide = [0.02, 0.05, 0.05][stage]!, hitL = max(0, sin(drum)), hitR = max(0, -sin(drum));
    p.hip = [s * mix(0.1, 0.22, k), -0.24 + beat * mix(0.1, 0.17, k), -0.02];
    p.hipR = [mix(0.12, -0.02, k), s * mix(0.12, 0.3, k), -s * mix(0.1, 0.2, k)];
    p.set('spine', 0.02, -s * 0.1, s * 0.14).set('chest', mix(0.02, -0.12, k) - hitL * 0.03 - hitR * 0.03, -s * 0.14, s * 0.12).set('neck', -0.02, 0, -s * 0.05)
      .set('head', mix(0.1 - beat * 0.16, -0.2, k), s * mix(0.12, 0.3, k), -s * mix(0.08, 0.24, k)).both('clav', 0, 0, mix(0.05, 0.25, k));
    p.near = 'chest';
    const front = chest.z + [0.1, 0.135, 0.17][stage]!, up = [0.75, 1.12, 1.05][stage]! * top, lean = s * L * 0.3;
    p.reach('L', [mix(shoulder.x * 0.72, shoulder.x * 1.15 + lean, k), mix(chest.y + 0.01 - (1 - hitL) * 0.03, up, k), mix(front + (1 - hitL) * 0.14, 0.08, k)]);
    p.reach('R', [mix(-shoulder.x * 0.72, -shoulder.x * 1.15 + lean, k), mix(chest.y + 0.01 - (1 - hitR) * 0.03, up, k), mix(front + (1 - hitR) * 0.14, 0.08, k)]);
    p.foot.L = [wide, max(0, s) ** 0.7 * L * 0.24, max(0, s) * 0.03];
    p.foot.R = [-wide, max(0, -s) ** 0.7 * L * 0.24, max(0, -s) * 0.03];
    p.foot.pL = max(0, s) * 0.3;
    p.foot.pR = max(0, -s) * 0.3;
    p.fist = mix(0.95, 0.15, k);
    p.brow = [mix(0.2, 1.1, k) + 0.3 * beat, mix(0.35, -0.2, k)];
    p.smile = 1;
    p.squint = 0.35 + 0.35 * beat;
    p.jaw = mix(0.2, 0.6, k) + 0.15 * beat;
    p.look = 0.15;
    return p;
  },
  /** Sheep do a reel: a fist on one hip, the other arm curved overhead, kicking from the knee; then a jig, head tossing. */
  sheep(m, a) {
    const p = new Pose(), { shoulder, hipY, top, L, stage } = a.at, t = m.t * [7.0, 6.2, 4.8][stage]!, s = sin(t), hop = abs(cos(t)), side = figure(m.t, 3.4) * 2 - 1, jig = figure(m.t + 2, 6.8);
    p.hip = [side * -0.05 * (1 - jig), -0.12 + hop * (stage === 2 ? 0.07 : 0.13), 0];
    p.hipR = [-0.03, side * 0.22 * (1 - jig) + s * 0.12 * jig, side * 0.05];
    p.set('spine', -0.03, 0, -side * 0.08 * (1 - jig)).set('chest', -0.1, -side * 0.12 * (1 - jig), -side * 0.06 * (1 - jig)).set('neck', 0.05 - jig * hop * 0.15)
      .set('head', mix(0.06, 0.22 - hop * 0.4, jig), side * 0.25 * (1 - jig), -side * 0.12 * (1 - jig) + s * 0.12 * jig);
    // which arm is up: the one on the side it leans from
    const arm = (g: number): V3 => {
      const u = (g * side * 0.5 + 0.5) * (1 - jig);
      return [g * mix(shoulder.x * 1.3, shoulder.x * 0.62, u), mix(hipY * 1.12, top * (stage === 0 ? 0.92 : 1.12), u), mix(0.07, 0.1, u)];
    };
    p.reach('L', arm(1)).reach('R', arm(-1));
    // a kick forward from the knee on every other beat, the toe pointed
    const kick = (v: number, g: number): V3 => [g * (0.01 + jig * 0.05 * v), v * L * mix(0.34, 0.28, jig), v * L * mix(0.55, 0.12, jig)];
    p.foot.L = kick(max(0, s) ** 0.8, 1);
    p.foot.R = kick(max(0, -s) ** 0.8, -1);
    p.foot.pL = max(0, s) * 0.7;
    p.foot.pR = max(0, -s) * 0.7;
    p.fist = 0.8;
    p.brow = [0.9 + 0.2 * hop, -0.1];
    p.smile = 1;
    p.squint = 0.45 + 0.3 * hop;
    p.jaw = 0.18 + 0.2 * jig * hop;
    p.look = 0.15;
    return p;
  },
  /** Birds strut: fists in the armpits and elbows flapping, neck pumping, scratching at the ground; then wings spread, tail up, and a shimmy. */
  chicken(m, a) {
    const p = new Pose(), { stage, L } = a.at, t = m.t * [7.4, 6.0, 5.0][stage]!, s = sin(t), beat = abs(s), k = figure(m.t, 4.8), flap = 0.5 + 0.5 * sin(t * 2), shake = sin(m.t * 26) * k;
    const pump = sin(t * 2 + 0.6);
    p.hip = [s * 0.07, -0.18 + beat * 0.1, 0];
    p.hipR = [mix(0.12, -0.05, k), s * mix(0.12, 0.34, k), -s * 0.12 + shake * 0.03];
    p.set('spine', mix(0.08, -0.05, k), -s * 0.08, s * 0.08).set('chest', mix(0.05, -0.16, k), -s * mix(0.05, 0.2, k), s * 0.06 + shake * 0.02)
      .set('neck', pump * mix(0.26, 0.08, k)).set('head', -pump * mix(0.28, 0.08, k) - 0.18 * k, s * 0.2 * k, s * mix(0.05, 0.2, k));
    p.both('clav', 0, 0, mix(0.1 + flap * 0.12, 0.2, k));
    p.both('arm', mix(0.35, -0.25, k), 0, mix(0.12 + flap * 0.62, 1.12 + s * 0.05, k) + shake * 0.05).both('fore', mix(-1.75, -0.35, k), 0, mix(-0.25, 0, k)).both('hand', mix(0.5, -0.1, k), 0, shake * 0.12);
    if (stage === 0) p.both('arm', 0, 0, mix(0.3 + flap * 0.8, 1.2 + sin(m.t * 30) * 0.25, k)).both('fore', -0.3);
    // one foot scratches back through the grass, then the other
    const scratch = (v: number, u: number): V3 => [0, v * L * mix(0.3, 0.2, k), v * L * mix(u * 0.45, 0.05, k)];
    p.foot.L = scratch(max(0, s) ** 0.8, cos(t));
    p.foot.R = scratch(max(0, -s) ** 0.8, -cos(t));
    p.foot.pL = max(0, s) * 0.5;
    p.foot.pR = max(0, -s) * 0.5;
    p.set('toesL', max(0, s) * 0.7).set('toesR', max(0, -s) * 0.7);
    for (let i = 0; i < 3; i++) p.set('tail' + i, 0.05 + 0.12 * k, s * 0.12);
    p.fist = mix(0.7, 0, k);
    p.brow = [0.6 + 0.5 * k, 0.1 - 0.3 * k];
    p.smile = 1;
    p.squint = 0.3 + 0.3 * k * beat;
    p.jaw = mix(0.12 * beat, 0.4, k);
    p.look = 0.1;
    return p;
  },
};

/** 0 for the first figure of a dance, 1 for the second, easing over between them. */
function figure(t: number, long: number): number {
  const u = floorMod(t / long);
  return smooth(0.42, 0.5, u) * (1 - smooth(0.92, 1, u));
}

/** Through these places at these times, gently: [seconds, x, y, z]… */
function through(t: number, at: readonly (readonly [number, number, number, number])[]): V3 {
  let i = 0;
  while (i < at.length - 1 && at[i + 1]![0] <= t) i++;
  const a = at[i]!, b = at[Math.min(i + 1, at.length - 1)]!, u = smooth(a[0], b[0], t);
  return [mix(a[1], b[1], u), mix(a[2], b[2], u), mix(a[3], b[3], u)];
}

/** Which movement goes with what it's doing: each kind helps, and misbehaves, in its own way. */
export function playOf(kind: PetKind, stage: number, act: PetAct): string {
  if (act.id === 'eat' && kind === 'chicken') return 'grain';
  if (act.id === 'help') return kind === 'sheep' ? 'sow' : kind === 'chicken' ? 'egg' : stage === 0 ? 'stick' : act.step ? 'unload' : 'tug';
  if (act.id === 'mischief') return act.step ? 'gloat' : ({ monkey: 'hurl', sheep: 'nibble', chicken: 'peck' } as const)[kind];
  return act.id === 'sleep' && act.step ? 'rise' : act.id;
}

/** Now and then, standing about, it does some little thing: one turn of this many seconds each. */
export const FIDGET = 6;
export type Fidget = 'scratchL' | 'scratchR' | 'wingL' | 'wingR' | 'shake' | 'head' | 'yawn' | 'chest' | 'hips' | 'ground';
/** What it does in turn `k`, or nothing. */
export function fidget(kind: PetKind, stage: number, k: number): Fidget | null {
  const h = hash(k + (kind === 'sheep' ? 7 : 0)), of = (list: readonly (readonly [number, Fidget])[]) => list.find(([to]) => h < to)?.[1] ?? null;
  if (kind === 'chicken') return of([[0.17, 'scratchL'], [0.34, 'scratchR'], [0.43, 'wingL'], [0.52, 'wingR'], [0.68, 'shake']]);
  return of(stage ? [[0.16, 'head'], [0.3, 'yawn'], [0.46, kind === 'monkey' ? 'chest' : 'hips'], [0.6, 'ground']] : [[0.16, 'head'], [0.3, 'yawn'], [0.6, 'ground']]);
}

/** Everything it does, standing still. */
const POSES: Record<string, PoseFn> = {
  idle(m, a) {
    const p = stance(m, a), t = m.time, k = Math.floor(t / FIDGET), u = (t / FIDGET) % 1, does = fidget(a.at.kind, a.at.stage, k), on = smooth(0.1, 0.25, u) * (1 - smooth(0.75, 0.92, u)), base = (b: string, x: number, y = 0, z = 0) => {
      // from the way it stands, towards this, and back
      const r = p.r[b] ?? [0, 0, 0];
      p.set(b, mix(r[0], x, on), mix(r[1], y, on), mix(r[2], z, on));
    };
    const { head, top, shoulder } = a.at;
    if (a.calm) return p;
    if (a.at.kind === 'chicken') {
      if (does === 'scratchL' || does === 'scratchR') {
        // scratches at the ground, steps back, and looks to see what it turned up
        const s = u < 0.55 ? sin(clamp01((u - 0.2) / 0.35) * PI * 4) : 0, f = does === 'scratchL' ? 'L' : 'R', look = smooth(0.52, 0.62, u) * (1 - smooth(0.84, 0.94, u));
        p.foot[f] = [p.foot[f][0], max(0, s) * 0.05, 0.02 - max(0, -s) * 0.09 + max(0, s) * 0.06];
        p.hipR[0] += 0.12 * on + 0.45 * look;
        p.hip[1] -= 0.18 * look;
        p.add('spine', 0.2 * look).add('neck', 0.35 * look + 0.1 * sin(t * 13) * smooth(0.6, 0.65, u) * (1 - smooth(0.78, 0.82, u)));
        p.look = 1 - on;
      } else if (does === 'wingL' || does === 'wingR') {
        // stretches a wing and the leg on the same side
        const f = does === 'wingL' ? 'L' : 'R', g = f === 'L' ? 1 : -1;
        base('arm' + f, 0.5, 0, g * 0.95);
        base('fore' + f, 0.1);
        base('hand' + f, 0.05);
        p.hipR[2] += g * 0.12 * on;
        p.foot[f] = [p.foot[f][0] + g * 0.05 * on, 0, -0.11 * on];
        p.foot[f === 'L' ? 'pL' : 'pR'] = 0.6 * on;
      } else if (does === 'shake') {
        // shakes itself out, feathers flying
        const s = sin(t * 34) * on * (u > 0.3 && u < 0.62 ? 1 : 0);
        p.hipR[1] += s * 0.1;
        p.add('chest', 0, -s * 0.12, s * 0.05).add('head', 0, s * 0.3, -s * 0.2);
        p.both('arm', p.r.armL![0], 0, p.r.armL![2] + (u > 0.25 && u < 0.66 ? 0.35 * on + abs(s) * 0.25 : 0));
        p.lid = max(p.lid, abs(s) * 0.8);
      }
    } else if (does === 'head') {
      // scratches its head
      const s = sin(t * 14) * 0.012 * on;
      p.near = 'head';
      p.hand.wL *= 1 - on;
      p.reach('R', [-head.x - 0.075 - s, top * 0.99 + s, head.z - 0.01], on);
      base('head', 0.05, 0, 0.2);
      p.lid += 0.25 * on;
    } else if (does === 'yawn') {
      // a great stretch and a yawn
      p.hand.wL *= 1 - on;
      p.hand.wR *= 1 - on;
      for (const f of ['L', 'R'] as const) {
        base('arm' + f, -0.4, 0, f === 'L' ? 1.35 : -1.35);
        base('fore' + f, -0.9);
      }
      base('spine', -0.16);
      base('chest', -0.12);
      base('head', -0.25);
      p.hipR[0] *= 1 - on;
      p.jaw = smooth(0.25, 0.45, u) * (1 - smooth(0.6, 0.75, u));
      p.lid = mix(LID, 0.95, on);
      p.look = 1 - on;
    } else if (does === 'chest') {
      // up on its hind legs to beat its chest
      const s = sin(t * 19), up = smooth(0.12, 0.28, u) * (1 - smooth(0.7, 0.86, u)), hit = u > 0.32 && u < 0.68 ? s * 0.05 : 0;
      p.hipR[0] = mix(p.hipR[0], -0.08, up);
      p.hip[1] = mix(p.hip[1], -0.02, up);
      p.hip[2] = mix(p.hip[2], 0.02, up);
      p.set('spine', mix(p.r.spine![0], -0.1, up)).set('chest', mix(p.r.chest![0], -0.16, up), 0, hit * 0.8).set('neck', mix(p.r.neck![0], -0.05, up)).set('head', mix(p.r.head![0], -0.22, up));
      p.near = up > 0.5 ? 'chest' : null;
      const c = a.at.chest;
      p.hand.wL *= 1 - up;
      p.hand.wR *= 1 - up;
      if (up > 0.5) p.reach('L', [0.115, c.y - 0.035, 0.17 + max(0, hit) * 1.8], up).reach('R', [-0.115, c.y - 0.035, 0.17 + max(0, -hit) * 1.8], up);
      p.jaw = up * 0.4;
    } else if (does === 'hips') {
      // hands on hips, surveying its land
      p.reach('L', [shoulder.x * 1.02 + 0.05, a.at.hipY + 0.045, 0.03], on).reach('R', [-shoulder.x * 1.02 - 0.05, a.at.hipY + 0.045, 0.03], on);
      base('chest', -0.08, sin(u * PI * 2) * 0.3);
      base('head', -0.05, sin(u * PI * 2) * 0.4);
    } else if (does === 'ground') {
      // something on the ground: bends to look
      p.hipR[0] += 0.2 * on;
      p.hip[1] -= 0.1 * on;
      p.add('spine', 0.25 * on).add('head', 0.15 * on, sin(t * 2) * 0.2 * on, 0.12 * on);
      if (!p.hand.wL) p.reach('L', [0.1, a.at.hipY * 0.62, 0.12], on).reach('R', [-0.1, a.at.hipY * 0.62, 0.12], on);
      p.look = 1 - on;
    }
    if (m.carry) shoulderLoad(p, a);
    return p;
  },
  eat(m, a) {
    // reaches down, scoops something up, and munches it
    const p = new Pose(), u = (m.t / 2.4) % 1, down = smooth(0, 0.22, u) * (1 - smooth(0.32, 0.5, u)), up = smooth(0.42, 0.55, u) * (1 - smooth(0.9, 1, u)), feed = smooth(0.38, 0.48, u) * (1 - smooth(0.58, 0.72, u)), { head, L, shoulder } = a.at;
    p.hip = [0, -0.12 - down * 0.3, -down * 0.1];
    p.hipR = [0.12 + down * 0.42, 0, 0];
    p.set('spine', 0.08 + down * 0.35).set('chest', 0.05 + down * 0.22).set('neck', -down * 0.15).set('head', up * 0.14 + down * 0.1, 0, sin(m.t * 5) * 0.05 * up);
    if (up > down) {
      p.near = 'head';
      p.reach('R', [-0.03, head.y - 0.07, head.z + 0.19], feed);
    } else p.reach('R', [-shoulder.x * 0.5, 0.05, L * 0.95 + 0.05], down);
    p.set('armL', 0.1, 0, -0.2).set('foreL', -0.6).set('armR', -0.3, 0, 0.2).set('foreR', -0.8);
    // a big bite, then it chews with its mouth full, one cheek and then the other, and it's delicious
    const bite = smooth(0.40, 0.50, u) * (1 - smooth(0.54, 0.58, u)), munch = smooth(0.56, 0.62, u) * (1 - smooth(0.94, 1, u)), ch = sin(m.t * 13);
    p.jaw = bite * 0.9 + munch * (0.14 + 0.14 * ch);
    p.chew = munch * (sin(m.t * 3.4) > 0 ? 1 : -1) * (0.8 + 0.2 * ch);
    p.smile = munch * 0.55;
    p.squint = munch * (0.55 + 0.12 * ch);
    p.lid = LID + munch * 0.12;
    p.brow = [bite * 1.1 + munch * (0.7 + 0.25 * ch), -0.1 * munch];
    p.fist = 0.7;
    p.look = 0;
    return p;
  },
  sleep(m, a) {
    const p = new Pose(), br = sin(m.time * 1.1), { kind, stage } = a.at;
    if (kind === 'chicken') {
      // birds roost: down on folded legs like a hen on eggs, the head laid back under a wing (a chick's just sinks into its fluff)
      const chick = stage === 0 ? 1 : 0;
      p.look = 0;
      p.hip = [0, ((chick ? 0.088 : 0.118) - a.at.hipY) / a.at.L, chick ? 0 : 0.12];
      p.hipR = [chick ? 0.02 : 0.12, 0, 0];
      p.set('spine', 0.05 - br * 0.02).set('chest', 0.04 - br * 0.03);
      if (chick) p.set('neck', 0.18 + br * 0.02, 0.2).set('head', 0.2, 0.25, 0.1);
      else p.set('neck', -0.95, 0.55).set('head', 0.95 + br * 0.02, 1.5, 0);
      p.both('arm', 0.42 - chick * 0.4, 0, -0.16 + chick * 0.16 + br * 0.015).both('fore', -0.25 + chick * 0.1).both('hand', 0.12);
      for (let i = 0; i < 3; i++) p.set('tail' + i, -0.08);
      p.lid = 1.15; // quite shut, even a baby's
      p.fist = 0;
      return p;
    }
    // flat out on its front, knees tucked up under it and bottom in the air, head down on folded arms
    const wool = kind === 'sheep', L = a.at.L, seat = [0.15, 0.185, 0.2][stage]!, back = -[0.2, 0.3, 0.32][stage]!;
    const g0 = m.ground(0, back * L), g1 = m.ground(0, back * L + 0.4), lean = [1.32, 1.36, 1.34][stage]! - Math.atan2(g1 - g0, 0.4);
    p.plant = 0;
    p.look = 0;
    p.hip = [0, (seat + g0 - a.at.hipY) / L, back];
    p.hipR = [lean, 0, 0];
    p.set('spine', 0.1 - br * 0.02).set('chest', 0.06 - br * 0.035).set('neck', wool ? -0.7 : -0.6, 0.1, 0.06).set('head', (wool ? -0.8 : -0.6) + br * 0.015, 0.22, wool ? 0.12 : 0.34);
    // elbows out on the ground, hands one over the other beneath its chin
    p.both('clav', 0, 0, 0.12 + br * 0.02).both('arm', 0, -0.4, 1.2).both('fore', 0.55, 0, 2.6).both('hand', 0, -1.2, 0.2);
    p.r.foreR![2] += 0.2;
    p.both('thigh', -2.25, 0, 0.12).both('shin', wool ? 2.0 : 2.4).both('foot', wool ? 0.5 : 0.75);
    for (let i = 0; i < 5; i++) p.set('tail' + i, wool ? 0 : [-1.5, -0.75, -0.35, 0.05, 0.1][i]!, wool ? 0 : 0.35);
    p.lid = 1.15; // quite shut, even a baby's
    p.brow = [0.3, -0.2];
    p.smile = -0.12; // lips together: a smile bares its teeth
    p.fist = 0.25;
    return p;
  },
  dance(m, a) {
    return DANCE[a.at.kind](m, a);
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
    p.brow = [1, -0.1];
    p.smile = 1;
    p.squint = 0.4 + 0.3 * (1 - open);
    p.jaw = 0.5;
    void L;
    return p;
  },
  trick(m, a) {
    // draws the magic up out of the ground and throws its arms wide to the sky
    const p = new Pose(), up = smooth(0.3, 1.5, m.t), s = sin(m.t * 18) * 0.012 * up, { chest, top, shoulder } = a.at;
    p.hip = [0, mix(-0.3, -0.02, up), 0];
    p.hipR = [mix(0.3, -0.06, up), 0, 0];
    p.set('spine', mix(0.25, -0.12, up)).set('chest', mix(0.15, -0.14, up)).set('neck', -0.05 * up).set('head', mix(0.2, -0.12, up));
    // the arms sweep out and round on their way up, clear of its face
    const wide = mix(0.1, shoulder.x * 1.7, up) + sin(up * PI) * (shoulder.x * 0.9 + 0.06), y = mix(chest.y * 0.5, top * 1.12, up), z = mix(0.25, 0.06, up) + sin(up * PI) * 0.06;
    p.reach('L', [wide + s, y, z]).reach('R', [-wide + s, y, z]);
    p.fist = 0.1;
    p.jaw = up * 0.62;
    p.smile = up * 0.7;
    p.squint = up * 0.15;
    p.brow = [mix(-0.5, 1.4, up), mix(0.8, -0.1, up)];
    p.look = 0;
    p.lid = mix(0.5, 0, up);
    return p;
  },
  /** Pecks up grain: down she goes, tap, tap, tap, and up again with her head thrown back to swallow. */
  grain(m, a) {
    const p = new Pose(), { stage } = a.at, u = floorMod(m.t / 2.4), k = Math.floor(m.t / 2.4), chick = stage === 0 ? 1 : 0, down = smooth(0, 0.14, u) * (1 - smooth(0.5, 0.62, u)), n = floorMod((u - 0.12) / 0.105), tap = u > 0.12 && u < 0.5 ? (n < 0.45 ? smooth(0, 0.45, n) ** 2 : 1 - smooth(0.5, 1, n)) : 0;
    const gulp = smooth(0.58, 0.68, u) * (1 - smooth(0.84, 0.95, u)), sw = gulp * sin(m.t * 15), side = k % 2 ? -1 : 1;
    p.hip = [0, -0.12 - down * 0.3 - tap * 0.05, -down * 0.34];
    p.hipR = [0.06 + down * (0.78 - chick * 0.1) + tap * 0.06, 0, 0];
    p.set('spine', 0.05 + down * 0.24).set('chest', down * 0.2 - gulp * 0.05).set('neck', down * 0.34 + tap * 0.2 - gulp * 0.28).set('head', down * 0.22 + tap * 0.3 - gulp * 0.46 + sw * 0.05, gulp * side * 0.12, 0);
    p.both('arm', 0.32 + down * 0.35, 0, -0.18 + down * 0.1).both('fore', -0.35).both('hand', 0.1);
    for (let i = 0; i < 3; i++) p.set('tail' + i, down * 0.16 + tap * 0.04);
    p.jaw = tap * 0.35 + gulp * (0.22 + 0.16 * sin(m.t * 15));
    p.lid = LID + gulp * 0.45;
    p.smile = gulp * 0.5;
    p.brow = [0.2 + gulp * 0.5, 0];
    p.look = 0;
    p.fist = 0;
    return p;
  },
  /** On hands and knees, on the way down to sleep and up from it. */
  rise(m, a) {
    const p = new Pose(), { shoulder, L, stage, kind } = a.at, z = L * 0.55 + [0.2, 0.26, 0.28][stage]!, t = m.act === 'sleep' ? 0 : smooth(0.25, 1.05, m.t);
    if (kind === 'chicken') {
      // a bird gets to its feet and shakes the sleep out of its feathers
      const s = sin(m.time * 34) * smooth(0.3, 0.45, m.t) * (1 - smooth(0.75, 0.95, m.t));
      p.hip = [0, -0.12 * (1 - t), 0];
      p.hipR = [0.1, s * 0.1, 0];
      p.set('chest', 0, -s * 0.12).set('head', 0, s * 0.3, -s * 0.2).both('arm', 0.2, 0, -0.1 + abs(s) * 0.4).both('fore', -0.3);
      p.lid = 0.7 - t * 0.5;
      return p;
    }
    p.hip = [0, mix(-0.5, -0.2, t), mix(-0.3, -0.12, t)];
    p.hipR = [mix(0.95, 0.5, t), 0, 0];
    p.set('spine', mix(0.25, 0.14, t)).set('chest', 0.1).set('neck', -0.3).set('head', -0.25 + 0.15 * t);
    // hands flat on the ground, then on its knees to push itself up
    const x = mix(shoulder.x * 1.15, shoulder.x * 0.85, t), y = mix(0.035 + m.ground(x, z), a.at.hipY * 0.75, t), Z = mix(z, L * 0.42 + 0.03, t);
    p.reach('L', [x, y, Z]).reach('R', [-x, y, Z]);
    p.foot.L = [0.03, 0, 0.03];
    p.foot.R = [-0.03, 0, -0.04];
    p.lid = 0.62;
    p.fist = 0.1;
    p.look = 0.2;
    return p;
  },
  /** Kneels, scoops out a hole, sets a sapling in it and firms the earth round it with both hands. */
  plant(m, a) {
    const p = new Pose(), t = m.t, { shoulder, chest, L } = a.at, z = L * 0.9 + 0.05, g = m.ground(0, z), done = smooth(2.95, 3.3, t), w = ((t - 0.45) * PI * 2) / 0.5, dig = smooth(0.3, 0.45, t) * (1 - smooth(1.4, 1.5, t));
    const beat = (t - 2.05) * PI * 2 / 0.42, pat = smooth(2.0, 2.1, t) * (1 - smooth(2.86, 2.95, t));
    p.hip = [0, mix(-0.46, -0.32, done), -0.1];
    p.hipR = [mix(0.52, 0.3, done), 0, 0];
    p.set('spine', mix(0.3, 0.14, done)).set('chest', 0.18, dig * sin(w) * 0.09).set('neck', -0.1).set('head', 0.08 - done * 0.12, 0, done * 0.24);
    p.foot.L = [0.03, 0, 0.04];
    p.foot.R = [-0.03, 0, -0.06];
    // the right hand digs while the left holds the little tree clear
    const hole: V3 = [-0.03, g + 0.05 + (0.5 - 0.5 * cos(w)) * 0.1, z + sin(w) * 0.075], set = smooth(1.45, 1.95, t);
    const L0: V3 = [mix(shoulder.x * 1.25, 0.05, set), mix(chest.y * 0.72, g + 0.1, set), mix(0.2, z, set)], R0: V3 = [mix(-shoulder.x, -0.05, set), mix(chest.y * 0.5, g + 0.09, set), mix(0.22, z, set)];
    for (let i = 0; i < 3; i++) R0[i] = mix(R0[i]!, hole[i]!, dig);
    const lift = (s: number) => max(0, s) * 0.075 * pat;
    L0[0] += 0.045 * pat;
    R0[0] -= 0.045 * pat;
    L0[1] += -0.05 * pat + lift(sin(beat)) + done * 0.12;
    R0[1] += -0.04 * pat + lift(-sin(beat)) + done * 0.12;
    p.reach('L', L0).reach('R', R0);
    p.fist = mix(0.5, 0.12, max(pat, done));
    p.brow = [mix(-0.1, 0.9, done), mix(0.35, -0.2, done)];
    p.smile = done;
    p.squint = done * 0.4;
    p.look = 0.1;
    return p;
  },
  /** Gets both arms round a tree, rocks it one way and the other, and heaves it out by the roots. */
  tug(m, a) {
    // (an old ape towers over it, and stoops to take it by the trunk)
    const p = new Pose(), t = m.t, { chest, hipY, L, stage } = a.at, big = stage === 2 ? 1 : 0, on = smooth(0, 0.35, t), rock = sin(t * 7.5) * on * (1 - smooth(1.7, 2.1, t)), heave = smooth(1.9, 2.75, t), out = smooth(2.75, 3.0, t), z = 0.3;
    const strain = sin(t * 31) * 0.006 * heave * (1 - out);
    p.hip = [rock * 0.12, mix(-0.3 - big * 0.2, -0.12, out) - heave * 0.08, -0.12 - heave * 0.16];
    p.hipR = [mix(0.32 + big * 0.28, -0.16, heave), rock * 0.16, -rock * 0.06];
    p.set('spine', mix(0.12, -0.1, heave), rock * 0.05, -rock * 0.06).set('chest', mix(0.05, -0.08, heave), rock * 0.08).set('neck', -0.05).set('head', mix(0.05, -0.18, heave) + strain * 4, rock * -0.15, 0);
    p.both('clav', 0, 0, 0.1 + heave * 0.12);
    // where its hands go: one high and one low, and up with the tree as it comes
    const hi = mix(chest.y * (0.98 - big * 0.62), chest.y * (1.12 - big * 0.4), out), lo = mix(hipY * (1.12 - big * 0.72), hipY * (1.35 - big * 0.55), out);
    p.reach('L', [0.055 + rock * 0.05, hi + strain, z - heave * 0.05]).reach('R', [-0.05 + rock * 0.035, lo + strain, z - heave * 0.05]);
    p.foot.L = [0.045, 0, 0.09 * L / 0.4];
    p.foot.R = [-0.045, 0, -0.05];
    p.fist = 0.85;
    p.brow = [-0.5 + out * 1.5, 1 - out];
    p.squint = 0.35 + heave * 0.4 * (1 - out);
    p.smile = out * 0.9 - 0.25 * (1 - out);
    p.jaw = 0.06 + heave * 0.2 + out * 0.2;
    p.look = 0;
    return p;
  },
  /** Swings the tree down off its shoulder and lays it on the pile. */
  unload(m, a) {
    const p = new Pose(), t = m.t, { shoulder, head, chest, L } = a.at, z = L * 0.95 + 0.06, down = smooth(0.35, 1.05, t), up = smooth(1.2, 1.55, t);
    p.hip = [0, -0.42 * down * (1 - up * 0.6), -0.08 * down];
    p.hipR = [0.55 * down * (1 - up * 0.6), 0, 0];
    p.set('spine', 0.3 * down * (1 - up)).set('chest', 0.18 * down * (1 - up), -0.25 * smooth(0, 0.35, t) * (1 - down)).set('head', 0.05 - 0.15 * up, 0, 0.12 * up);
    p.reach('R', through(t, [[0, -shoulder.x * 1.05, head.y - 0.01, shoulder.z + 0.12], [0.3, -shoulder.x * 1.0, head.y, shoulder.z + 0.16], [0.7, -shoulder.x * 1.3, chest.y * 0.8, 0.3], [1.05, -shoulder.x * 1.15, 0.1, z], [1.2, -shoulder.x * 1.15, 0.1, z], [1.5, -shoulder.x * 1.2, chest.y * 0.7, 0.18]]));
    p.reach('L', through(t, [[0, shoulder.x * 1.2, chest.y * 0.7, 0.1], [0.3, -0.02, chest.y * 1.0, 0.27], [0.7, shoulder.x * 0.9, chest.y * 0.75, 0.31], [1.05, shoulder.x * 1.1, 0.1, z], [1.2, shoulder.x * 1.1, 0.1, z], [1.5, shoulder.x * 1.2, chest.y * 0.7, 0.18]]));
    p.foot.L = [0.03, 0, 0.05];
    p.foot.R = [-0.03, 0, -0.03];
    p.fist = mix(0.85, 0.3, up);
    p.smile = up * 0.8;
    p.brow = [up * 0.8, 0.3 * (1 - up)];
    p.look = 0.2;
    return p;
  },
  /** A baby's idea of help: it finds a stick, and holds it up for all to see. */
  stick(m, a) {
    const p = new Pose(), t = m.t, { shoulder, chest, top, L } = a.at, bend = smooth(0.05, 0.5, t) * (1 - smooth(0.75, 1.15, t)), show = smooth(0.95, 1.4, t), s = sin(t * 11), z = L + 0.08;
    p.hip = [show * sin(t * 5.5) * 0.08, mix(-0.12 - bend * 0.36, -0.06 + abs(sin(t * 5.5)) * 0.09, show), -0.06 * bend];
    p.hipR = [0.1 + bend * 0.45 - show * 0.14, 0, show * sin(t * 5.5) * -0.05];
    p.set('spine', bend * 0.3 - show * 0.05).set('chest', bend * 0.15 - show * 0.1).set('head', bend * 0.1 - show * 0.2, 0, show * sin(t * 5.5) * 0.1);
    p.reach('R', through(t, [[0, -shoulder.x * 1.2, chest.y * 0.7, 0.12], [0.5, -0.03, 0.05, z], [0.75, -0.03, 0.05, z], [1.4, -shoulder.x * 1.35 + s * 0.02, top * 1.06, 0.12]]));
    p.reach('L', through(t, [[0, shoulder.x * 1.2, chest.y * 0.7, 0.12], [0.5, shoulder.x * 1.1, chest.y * 0.35, L * 0.7], [0.75, shoulder.x * 1.1, chest.y * 0.35, L * 0.7], [1.4, shoulder.x * 1.6, chest.y * (0.95 + 0.06 * s), 0.14]]));
    p.fist = 0.85;
    p.smile = show;
    p.squint = show * 0.45;
    p.jaw = show * 0.45;
    p.brow = [show * 1.2, -0.1];
    p.look = 0.2;
    return p;
  },
  /** Goodness out of the crook of its arm, scattered wide over the furrows. */
  sow(m, a) {
    const p = new Pose(), { shoulder, chest, L } = a.at, u = floorMod(m.t / 1.05), s = sin(m.t * PI * 2 / 1.05 - 0.6), out = smooth(0.32, 0.62, u) * (1 - smooth(0.78, 1, u)), dip = smooth(0.0, 0.16, u) * (1 - smooth(0.24, 0.36, u));
    p.hip = [s * 0.08, -0.12 - abs(s) * 0.04, 0];
    p.hipR = [0.16, mix(0.18, -0.24, out), s * 0.03];
    p.set('spine', 0.12, mix(0.1, -0.12, out)).set('chest', 0.1, mix(0.18, -0.34, out)).set('neck', -0.02).set('head', 0.12, mix(0.12, -0.3, out), 0.05);
    p.reach('L', [shoulder.x * 0.75, chest.y * 0.86, 0.2]);
    // a dip into the crook of the arm, and a wide flat swing that opens at the end
    p.reach('R', [mix(0.01, -shoulder.x * 2.3, out) - sin(out * PI) * 0.02, chest.y * mix(0.9, 0.74, out) - dip * 0.02 + sin(out * PI) * 0.03, mix(0.22, 0.16, out) + sin(out * PI) * 0.17]);
    p.foot.L = [0.02, max(0, s) * L * 0.1, 0.03];
    p.foot.R = [-0.02, max(0, -s) * L * 0.1, -0.02];
    p.fist = mix(0.75, 0.05, out);
    p.smile = 0.7;
    p.squint = 0.25;
    p.brow = [0.4, 0.1];
    p.look = 0.15;
    return p;
  },
  /** Settles down, wriggles, strains… and up she jumps to see what she has done. */
  egg(m, a) {
    const p = new Pose(), t = m.t, { L } = a.at, sit = smooth(0.05, 0.55, t) * (1 - smooth(1.78, 1.92, t)), wrig = sin(t * 15) * sit * smooth(0.5, 0.7, t), hard = smooth(1.0, 1.7, t) * (1 - smooth(1.78, 1.9, t)), pop = smooth(1.78, 1.94, t), look = smooth(2.02, 2.22, t) * (1 - smooth(2.62, 2.78, t)), proud = smooth(2.66, 2.9, t), flap = sin(t * 24);
    p.hip = [wrig * 0.09, -0.62 * sit + 0.05 * pop - look * 0.1, -0.06 * sit - look * 0.12];
    p.hipR = [0.16 * sit - 0.1 * pop + 0.62 * look - 0.06 * proud, wrig * 0.09, wrig * 0.07];
    p.set('spine', 0.05 * sit + 0.25 * look).set('chest', -0.12 * hard + 0.1 * look - 0.14 * proud).set('neck', 0.2 * hard + 0.42 * look - 0.1 * proud).set('head', -0.2 * hard + 0.5 * look - 0.05 * proud, 0, 0.18 * look);
    // the wings puff out as she settles, fly up with the surprise, and spread when she sees it
    p.both('arm', mix(0.3, 0.1, pop), 0, -0.2 + 0.3 * sit + hard * 0.12 + pop * (1 - look) * (0.75 + 0.2 * flap) + proud * 0.35).both('fore', -0.35).both('hand', 0.1);
    for (let i = 0; i < 3; i++) p.set('tail' + i, 0.12 * hard + 0.08 * look, wrig * 0.15);
    p.foot.L = [0.035, 0, 0];
    p.foot.R = [-0.035, 0, 0];
    p.brow = [mix(0.2 - hard, 1.3, pop), hard * 0.7 - pop * 0.2];
    p.squint = hard * 0.75;
    p.lid = LID * (1 - pop) + hard * 0.45;
    p.jaw = hard * 0.12 + pop * (1 - look) * 0.55 + proud * 0.6;
    p.smile = proud;
    p.fist = 0.1;
    p.look = 0;
    void L;
    return p;
  },
  /** Snatches somebody up, looks them in the eye, winds up and hurls them overarm. */
  hurl(m, a) {
    const p = new Pose(), t = m.t, { shoulder, chest, head, top, hipY, L } = a.at, grab = smooth(0.05, 0.55, t) * (1 - smooth(0.85, 1.15, t)), eye = smooth(0.85, 1.15, t) * (1 - smooth(1.45, 1.7, t)), wind = smooth(1.45, 1.95, t) * (1 - smooth(2.24, 2.44, t)), go = smooth(2.24, 2.5, t), thru = smooth(2.45, 2.85, t);
    p.hip = [0, -0.06 - grab * 0.42 - wind * 0.12 - thru * 0.1, -0.05 * grab - wind * 0.18 + go * 0.14];
    p.hipR = [0.06 + grab * 0.55 - wind * 0.2 + go * 0.2 + thru * 0.16, -wind * 0.3 + go * 0.28, 0];
    p.set('spine', grab * 0.3 - wind * 0.12 + go * 0.14, -wind * 0.18 + go * 0.18).set('chest', grab * 0.15 - wind * 0.12 + go * 0.12, -wind * 0.42 + go * 0.42).set('neck', -0.04).set('head', grab * 0.08 + eye * 0.06 - wind * 0.08, eye * -0.14 + wind * 0.62 - go * 0.5, eye * 0.2);
    p.reach('R', through(t, [[0, -shoulder.x * 1.2, chest.y * 0.7, 0.14], [0.55, -0.07, 0.11, L + 0.12], [0.82, -0.07, 0.11, L + 0.12], [1.15, -0.09, head.y * 0.9, head.z + 0.31], [1.45, -0.09, head.y * 0.92, head.z + 0.31], [1.95, -shoulder.x * 1.75, top * 1.0, -0.15], [2.24, -shoulder.x * 1.8, top * 0.98, -0.19], [2.5, -0.05, top * 1.1, 0.34], [2.68, 0.0, chest.y * 1.02, 0.56], [3.0, 0.1, hipY * 1.05, 0.34]]));
    p.reach('L', through(t, [[0, shoulder.x * 1.2, chest.y * 0.7, 0.14], [0.55, shoulder.x * 1.55, 0.13, 0.2], [0.82, shoulder.x * 1.55, 0.13, 0.2], [1.15, shoulder.x * 1.45, hipY * 1.1, 0.06], [1.45, shoulder.x * 1.45, hipY * 1.1, 0.06], [1.95, shoulder.x * 0.9, chest.y * 1.12, 0.38], [2.24, shoulder.x * 0.9, chest.y * 1.12, 0.38], [2.5, shoulder.x * 1.5, chest.y * 0.75, 0.0], [2.85, shoulder.x * 1.6, chest.y * 0.8, -0.05]]));
    // a step into the throw
    p.foot.L = [0.03, sin(smooth(2.1, 2.45, t) * PI) * L * 0.16, -0.02 + smooth(2.1, 2.45, t) * 0.16];
    p.foot.R = [-0.035, 0, -0.03];
    p.foot.pR = go * 0.5;
    p.fist = t < 0.55 ? 0.1 : 0.9 - go * 0.85;
    p.brow = [eye * 0.6 + go * 0.5, 0.5 + wind * 0.4 - thru];
    p.smile = 0.35 + eye * 0.5 + thru * 0.4;
    p.squint = wind * 0.35 + thru * 0.4;
    p.jaw = eye * 0.12 + go * 0.55;
    p.look = 0;
    return p;
  },
  /** Tears up what isn't its own and stuffs its face, with an eye out for whoever might be watching. */
  nibble(m, a) {
    const p = new Pose(), t = m.t, long = 1.2, u = floorMod(t / long), k = Math.floor(t / long), { head, L, shoulder } = a.at, down = smooth(0, 0.2, u) * (1 - smooth(0.32, 0.5, u)), feed = smooth(0.36, 0.52, u) * (1 - smooth(0.86, 1, u)), munch = smooth(0.54, 0.62, u) * (1 - smooth(0.9, 1, u)), side = k % 2 ? -1 : 1, ch = sin(t * 17);
    p.hip = [0, -0.16 - down * 0.28, -down * 0.1];
    p.hipR = [0.16 + down * 0.44, 0, 0];
    p.set('spine', 0.1 + down * 0.32).set('chest', 0.06 + down * 0.2).both('clav', 0, 0, munch * 0.2).set('neck', -down * 0.1 + munch * 0.1).set('head', down * 0.1 + munch * 0.02, munch * side * 0.62, 0);
    if (feed > down) {
      p.near = 'head';
      p.reach('L', [0.045, head.y - 0.09, head.z + 0.19], feed).reach('R', [-0.045, head.y - 0.09, head.z + 0.19], feed);
    } else p.reach('L', [shoulder.x * 0.4, 0.07, L + 0.09], max(0.4, down)).reach('R', [-shoulder.x * 0.4, 0.07, L + 0.09], max(0.4, down));
    p.set('armL', 0.0, 0, -0.2).set('armR', 0.0, 0, 0.2).both('fore', -0.9);
    p.jaw = smooth(0.44, 0.52, u) * (1 - smooth(0.54, 0.6, u)) * 0.8 + munch * (0.13 + 0.13 * ch);
    p.chew = munch * side * (0.85 + 0.15 * ch);
    // the eyes go first, and wide
    p.lid = mix(LID, 0.05, munch);
    p.brow = [munch * 1.2, munch * -0.5 + down * 0.4];
    p.smile = 0.25;
    p.fist = 0.8;
    p.look = 0;
    return p;
  },
  /** Rap, rap, rap at the door, wings out and tail up. */
  peck(m, a) {
    const p = new Pose(), t = m.t, { stage, L } = a.at, on = smooth(0, 0.3, t) * (1 - smooth(2.25, 2.5, t)), burst = floorMod(t / 0.95), n = floorMod(t * [4.6, 4.0, 3.4][stage]!), going = burst < 0.72 ? 1 : 0, hit = going * (n < 0.35 ? smooth(0, 0.35, n) ** 2 : 1 - smooth(0.4, 0.95, n)) * on, back = going * on * (1 - hit), flap = sin(t * 27);
    p.hip = [0, -0.16 * on - hit * 0.06, hit * 0.12 - back * 0.03];
    p.hipR = [0.18 * on + hit * 0.3, sin(t * 3) * 0.05, 0];
    p.set('spine', hit * 0.08).set('chest', hit * 0.1 - back * 0.04).set('neck', hit * 0.42 - back * 0.34).set('head', back * 0.16 - hit * 0.62, (1 - going) * sin(t * 9) * 0.3 * on, 0);
    p.both('arm', 0.62 * on, 0, -0.2 + on * (0.42 + hit * 0.28 + flap * 0.05)).both('fore', -0.35).both('hand', 0.1);
    for (let i = 0; i < 3; i++) p.set('tail' + i, on * 0.14 + hit * 0.1);
    p.foot.L = [0.012, 0, 0.07 * (L / 0.4)];
    p.foot.R = [-0.012, 0, -0.06 * (L / 0.4)];
    p.brow = [-0.2, 0.9 * on];
    p.lid = LID + hit * 0.6;
    p.jaw = (1 - going) * on * 0.45;
    p.look = 0;
    p.fist = 0;
    return p;
  },
  /** And laughs about it: an ape points and holds its belly, a sheep sniggers behind its hands, a hen crows. */
  gloat(m, a) {
    const p = new Pose(), t = m.t, { kind, shoulder, chest, head, hipY, stage } = a.at, ha = sin(t * [21, 18, 15][stage]!), up = smooth(0, 0.35, t), big = smooth(0.15, 0.5, t);
    p.smile = 1;
    p.squint = 0.55 + 0.25 * abs(ha) * big;
    p.brow = [0.6, 0.5];
    p.look = 0.1;
    if (kind === 'monkey') {
      p.hip = [0, -0.14 - 0.03 * ha * big, -0.04];
      p.hipR = [0.02 - 0.08 * big, 0.12, 0];
      p.set('spine', -0.04 + 0.03 * ha * big).set('chest', -0.06 + 0.04 * ha * big, 0.12).set('neck', -0.04).set('head', -0.2 * big + 0.05 * ha * big, -0.12, 0.08 * sin(t * 4)).both('clav', 0, 0, 0.1 + 0.05 * ha * big);
      p.reach('R', [-shoulder.x * 0.8, mix(chest.y * 0.9, chest.y * 1.14, up) + ha * 0.008, 0.44]).reach('L', [0.05, mix(chest.y * 0.7, hipY + (chest.y - hipY) * 0.42, up), 0.165 + 0.012 * ha]);
      // an open hand flung out at whoever it was, bouncing with the laugh
      p.set('handR', -0.42 - 0.1 * ha * big, 0, 0).set('handL', 0.1);
      p.fist = 0.1;
      p.jaw = 0.5 + 0.28 * ha * big;
    } else if (kind === 'sheep') {
      const hop = abs(sin(t * 6.4)) * big;
      p.hip = [0, -0.18 + hop * 0.1, 0];
      p.hipR = [0.16, sin(t * 3.2) * 0.14, 0];
      p.set('spine', 0.1).set('chest', 0.08 + 0.03 * ha).both('clav', 0, 0, 0.2 + 0.08 * ha * big).set('neck', 0.06).set('head', 0.1 + 0.03 * ha, sin(t * 3.2) * -0.2, 0.12);
      p.near = 'head';
      p.reach('L', [0.05, head.y - 0.115, head.z + 0.2], up).reach('R', [-0.05, head.y - 0.13, head.z + 0.2], up);
      p.jaw = 0.12 + 0.08 * ha;
      p.fist = 0.4;
    } else {
      const crow = smooth(0.3, 0.6, t) * (1 - smooth(1.45, 1.75, t)), f = sin(t * 16);
      p.hip = [0, -0.05 + crow * 0.05, 0];
      p.hipR = [0.06 - crow * 0.24, sin(t * 4) * 0.08, 0];
      p.set('spine', -0.05).set('chest', -0.16 * crow).set('neck', -0.16 * crow + 0.03 * f).set('head', -0.42 * crow + 0.04 * f);
      p.both('arm', mix(0.4, 0.05, crow), 0, mix(0.2, 0.72 + f * 0.24, crow)).both('fore', mix(-0.9, -0.25, crow)).both('hand', 0.1);
      for (let i = 0; i < 3; i++) p.set('tail' + i, 0.12);
      p.foot.pL = p.foot.pR = crow * 0.4;
      p.jaw = 0.25 + crow * (0.55 + 0.15 * ha);
      p.fist = 0;
    }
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
    p.brow = [0.2, -0.9];
    p.smile = -0.5;
    p.squint = 0.5;
    p.lid = 0.4;
    p.fist = 0.9;
    p.look = 0.3;
    return p;
  },
  /** Stroked: melts into the hand, eyes shut, shoulders up, rocking. */
  joy(m) {
    const p = new Pose(), s = sin(m.time * 5), to = m.look ? max(-1, min(1, m.look.x * 3.5)) : 0; // which side the hand is on
    p.hip = [s * 0.04 + to * 0.02, -0.07, 0];
    p.hipR = [0.02, s * 0.08, s * 0.05];
    p.set('spine', 0, 0, -s * 0.05 - to * 0.07).set('chest', -0.05, 0, -s * 0.04 - to * 0.07).set('neck', -0.08, 0, s * 0.06 - to * 0.14).set('head', -0.16, 0, s * 0.12 - to * 0.2);
    p.both('clav', 0, 0, 0.16).both('arm', -0.35, 0, -0.2 + abs(s) * 0.1).both('fore', -1.1);
    // eyes screwed up by its cheeks, a wide open grin; every so often they shut altogether in bliss
    const bliss = smooth(0.2, 0.8, sin(m.time * 1.7));
    p.brow = [1.25 + 0.2 * abs(s), -0.35];
    p.squint = 0.72 + 0.28 * bliss;
    p.lid = LID + 0.1 + bliss * 0.9;
    p.smile = 1;
    p.jaw = 0.38 - 0.16 * bliss;
    p.look = 0.1;
    return p;
  },
  /** Scolded: ducks behind its arms. */
  hurt(m, a) {
    const p = new Pose(), s = sin(m.time * 20) * 0.01, { head } = a.at;
    p.hip = [s, -0.34, -0.1];
    p.hipR = [0.35, 0.25, 0];
    // head drawn down between its shoulders and turned aside, big sorry eyes looking up over a raised arm
    p.set('spine', 0.24).set('chest', 0.12).set('neck', 0.02).set('head', -0.02, -0.42, 0.22).both('clav', 0, 0, 0.3);
    p.near = 'head';
    p.reach('L', [0.17, head.y + 0.02, head.z + 0.2]).reach('R', [-0.13, head.y - 0.12, head.z + 0.17]);
    p.brow = [1.1, -1.7];
    p.smile = -1;
    p.squint = 0.2;
    p.jaw = 0.1;
    p.lid = 0.12;
    p.look = 0.35;
    p.fist = 0.4;
    return p;
  },
};

const floorMod = (x: number) => x - Math.floor(x);
const clamp01 = (x: number) => max(0, min(1, x));

/** One arm up, steadying a tree across the shoulder. */
function shoulderLoad(p: Pose, a: Animator): void {
  const { shoulder, head } = a.at;
  p.near = 'chest';
  p.reach('R', [-shoulder.x * 1.05, head.y - 0.01, shoulder.z + 0.12], 1);
  p.fist = 0.8;
}

export type { Bone };
