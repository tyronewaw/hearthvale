import { Bone, Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { BALANCE } from '../sim/balance';
import { PETS, type PetAct, type PetKind } from '../sim/pet';
import type { Creature } from './creature';
import { eyeState } from './creature';
import { FIDGET, FIDGET_IN, fidget, fidgetSecs, fidgeting } from './creature-idle';
import { Tail } from './creature-tail';
import {
  type Body, type Mood, type Side, type V3, ARM, LID, LOW, PARTS, PI, Pose, TIP, TOP, TRUNK,
  abs, cos, drift, floorMod, hash, keys, max, min, mix, partOf, sin, smooth, through, tremor,
} from './creature-pose';

export type { Mood } from './creature-pose';

const e1 = new Euler(), q1 = new Quaternion(), q2 = new Quaternion(), q3 = new Quaternion(), v1 = new Vector3(), v2 = new Vector3(), v3 = new Vector3(), v4 = new Vector3(), m1 = new Matrix4(), m2 = new Matrix4();
const XAX = new Vector3(1, 0, 0), YAX = new Vector3(0, 1, 0), ZAX = new Vector3(0, 0, 1);
interface Foot { x: number; z: number; a: number; step: number; ex: number; ez: number; ea: number; fx: number; fz: number; fa: number }
const newFoot = (): Foot => ({ x: 1e6, z: 0, a: 0, step: -1, ex: 0, ez: 0, ea: 0, fx: 0, fz: 0, fa: 0 });

/**
 * Brings a creature to life: each thing it does is a pose worked out from the clock, and poses
 * cross-fade by weight. Feet are planted on the ground beneath them (stepping, never sliding),
 * hands reach for real places, and head, eyes, lids, ears and tail each have a life of their own.
 */
export class Animator {
  /** Stand still, for portraits. */
  calm = false;
  /** How much of each act there is just now in each part of the body, how fast that is changing, and how long it has gone on. */
  private w = new Map<string, { w: number[]; v: number[]; t: number }>();
  /** Being stroked and being scolded each have a clock of their own: a flinch is over in a blink, melting into a hand is not. */
  private feel = { joy: { w: 0, v: 0, t: 0 }, hurt: { w: 0, v: 0, t: 9, was: 0 } };
  /** The side it is stroked on, 1 left to −1 right: it takes its time to change arms, however the hand wanders. */
  petted = { side: 1, to: 1, v: 0, since: 0 };
  /** The turn of `FIDGET` it was busy in last: it thinks of nothing else to do until the next one. */
  private busy = -1;
  /** Where each foot was set down in the world; `step` runs 0..1 while it takes a step to where it ought to be (−1: standing). */
  private feet = { L: newFoot(), R: newFoot() };
  private phase = 0;
  /** The foot that came down this frame, if any. */
  step: 'L' | 'R' | null = null;
  private lookYaw = 0;
  private lookPitch = 0;
  lookW = 0;
  /** Having turned its head to something, its shoulders come round after it. */
  private round = 0;
  private blink = 2;
  private wobble = { x: 0, v: 0, at: 0 };
  private tailLag = 0;
  /** A long tail moves by itself (creature-tail.ts); a short one by the poses. */
  private tail: Tail | null;
  private lastSpeed = 0;
  private sink: number | null = null;
  /** Ears are loose at the root: they come along after the head. */
  private flop = { x: 0, vx: 0, z: 0, vz: 0, px: 0, pz: 0 };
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
    this.tail = Tail.on(c) ? new Tail(c, stage) : null;
  }

  private brow: [number, number] = [0, 0];
  private smile = 0;
  private squint = 0;

  update(m: Mood): void {
    const dt = m.dt, walking = m.speed > 0.05 && !m.swim;
    // weights: one of the acts, standing or walking; reactions sit on top. One act gathers way as the last one dies down
    // (it lies down by way of its hands and knees)
    const act = m.act === 'sleep' && m.t < 0.8 && this.kind !== 'chicken' ? 'rise' : m.act, main = m.swim ? 'swim' : walking ? 'walk' : POSES[act] ? act : 'idle';
    if (main !== 'idle') this.busy = Math.floor(m.time / FIDGET);
    const first = !this.w.size, slow = this.w.has('sleep') || main === 'sleep' ? 3.6 : [13, 11, 9.5][this.stage]!;
    for (const k of new Set([...this.w.keys(), main])) {
      const to = k === main ? 1 : 0, o = this.w.get(k) ?? { w: Array<number>(PARTS).fill(first ? 1 : 0), v: Array<number>(PARTS).fill(0), t: 0 };
      // the legs set off first and the fingers come last
      for (let i = 0; i < PARTS; i++) settle(o, i, to, slow * SETS_OFF[i]!, dt);
      // an act that is over runs on while it dies down: it follows through, and never jumps back to its beginning
      o.t = to ? m.t : o.t + dt;
      if (!to && max(...o.w) < 0.004) this.w.delete(k);
      else this.w.set(k, o);
    }
    const J = this.feel.joy, U = this.feel.hurt, joyful = smooth(0.06, 0.5, m.joy);
    ease(J, joyful, joyful > J.w ? 7 : 4.5, dt);
    J.t = J.w > 0.01 || joyful ? J.t + dt : 0;
    const S = this.petted, hx = m.look?.x ?? 0;
    if (J.w < 0.02) {
      if (abs(hx) > 0.02) S.to = hx < 0 ? -1 : 1;
      [S.side, S.v, S.since] = [S.to, 0, 0];
    } else {
      S.since = hx * S.to < -0.12 ? S.since + dt : 0;
      if (S.since > 1.1) S.to = -S.to;
      ease1(S, S.to, 4.2, dt);
    }
    // slapped again while it still cowers, it flinches from there
    U.t = m.hurt > U.was + 0.08 ? (U.w > 0.5 ? 0.12 : 0) : U.t + dt;
    U.was = m.hurt;
    ease(U, U.t < [1.5, 1.75, 1.9][this.stage]! ? 1 : 0, U.t < 1 ? 34 : 5.5, dt);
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
    const layers: Layer[] = [], total = Array<number>(PARTS).fill(0);
    for (const { w } of this.w.values()) for (let i = 0; i < PARTS; i++) total[i]! += w[i]!;
    for (const [k, { w, t }] of this.w) layers.push({ p: k === 'walk' ? this.walk(m, stride) : k === 'swim' ? this.swim(m) : (POSES[k] ?? POSES.idle!)(t === m.t ? m : { ...m, t }, this), w: w.map((x, i) => x / total[i]!) });
    // and over whatever it is doing, what it feels
    for (const [k, F] of Object.entries(this.feel)) {
      if (F.w < 0.004) continue;
      for (const L of layers) L.w = L.w.map((x) => x * (1 - F.w));
      layers.push({ p: POSES[k]!({ ...m, t: F.t }, this), w: Array<number>(PARTS).fill(F.w) });
    }
    this.apply(layers, m, walking || m.swim);
  }

  /**
   * Feet that stand stay where they were put. When the body has turned or drifted off them, one at a time they are
   * picked up and set down where they belong, the weight going to the other; so it steps round, and never swivels.
   */
  private plantFeet(F: { L: V3; R: V3; yL: number; yR: number }, hip: V3, m: Mood, free: boolean, rake: { L: number; R: number }): void {
    const { x, z, yaw } = m.at, s = sin(yaw), c = cos(yaw), k = m.scale, L = this.legL, lasts = [0.24, 0.32, 0.4][this.stage]!;
    for (const f of ['L', 'R'] as const) {
      const T = this.feet[f], O = this.feet[f === 'L' ? 'R' : 'L'], g = f === 'L' ? 1 : -1, r = this.c.rest['foot' + f]!, lx = (r.x + F[f][0]) * k, lz = (r.z + F[f][2]) * k;
      const wx = x + lx * c + lz * s, wz = z - lx * s + lz * c;
      if (free || F[f][1] > 0.004 || rake[f] > 0.3 || Math.hypot(T.x - wx, T.z - wz) > 3 * k * L) {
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
    const p = stance(m, this, 0), a = this.phase * PI * 2, run = smooth(1.08, 1.4, m.speed / (PETS[this.kind].speed * [0.8, 1, 1.15][this.stage]!)), lift = this.legL * (G.lift + run * 0.1 + baby * 0.04);
    // in a hurry each foot is on the ground for less than half of the time, and there's a moment when neither is
    const D = 0.6 - run * (this.kind === 'monkey' && heavy ? 0.04 : 0.13), S = stride * D;
    const step = (ph: number): [V3, number] => {
      ph = floorMod(ph);
      if (ph < D) {
        const u = ph / D;
        return [[0, 0, S * (0.5 - u)], u < 0.15 ? -G.heel * (1 - u / 0.15) : u > 0.7 ? ((u - 0.7) / 0.3) * G.toe : 0];
      }
      const u = (ph - D) / (1 - D);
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
    p.hip = [p.hip[0] + s1 * 0.055 * B * G.sway, p.hip[1] - 0.032 - G.drop * B * (1 + run * 0.8) * late(run * 0.9) + run * 0.02, p.hip[2] + 0.02 + run * 0.05];
    p.hipR = [p.hipR[0] + G.lean + run * G.rush + 0.035 * late(0.2), -c1 * 0.19 * G.twist, s1 * 0.085 * B * G.sway];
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
        return [0, f[1] * 0.9, f[2] * 0.68];
      }, hl = walkOn(this.phase + 0.44), hr = walkOn(this.phase + 0.94);
      const x = shoulder.x * 1.36;
      p.hip[1] += 0.05;
      p.hipR[0] -= 0.1;
      p.reach('L', [x, hl[1] + m.ground(x, 0.3 + hl[2]), 0.3 + hl[2]]).reach('R', [-x, hr[1] + m.ground(-x, 0.3 + hr[2]), 0.3 + hr[2]]);
      p.fist = p.knuckles = 1;
    } else if (this.kind === 'chicken') {
      // the head waits in the air while the body walks under it, then darts forward to catch up
      const u = floorMod(this.phase * 2 + 0.1), off = u < 0.66 ? 1 - (u / 0.66) * 2 : -1 + smooth(0, 1, (u - 0.66) / 0.34) * 2, k = (0.46 + baby * 0.1) * off * (1 - run * 0.35);
      p.add('chest', k * 0.24).add('neck', k).add('head', -k * 1.24);
      // in a hurry it goes with its neck stretched out and its wings off its sides
      p.add('spine', run * 0.1).add('neck', run * 0.3).add('head', -run * 0.5);
      p.both('arm', p.r.armL![0] + 0.05 * late(0.5), 0, p.r.armL![2] + 0.05 + 0.06 * late(0.4) + run * (0.42 + 0.1 * late(0.2))).both('hand', p.r.handL![0] - run * 0.2);
      // toes curl shut as the foot comes up, and are first to find the ground again
      for (const f of ['L', 'R'] as const) p.set('toes' + f, min(1, (p.foot[f][1] / lift) * 1.1) * 0.8);
    } else {
      p.set('armL', al * sw + p.r.armL![0], 0, p.r.armL![2]).set('armR', -al * sw + p.r.armR![0], 0, p.r.armR![2]);
      // the forearm swings through after the upper arm, and the hand after that
      const af = twist(0.75), ah = twist(1.25);
      p.set('foreL', G.elbow - be(-af) * 0.5 - run * 0.6).set('foreR', G.elbow - be(af) * 0.5 - run * 0.6);
      p.set('handL', 0.1 + 0.3 * ah, 0, -0.08).set('handR', 0.1 - 0.3 * ah, 0, 0.08);
      p.fist = max(p.fist, 0.5);
      p.hand = { L: [], R: [] };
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
      p.set('neck', -0.62).set('head', -0.7 - 0.05 * sin(a * 2), 0, -sin(a) * 0.05);
      // each hand reaches out along the water, wide and low, pulls down and in under the chest with the elbow bent, and slips forward again
      const paddle = (u: number, g: number): V3 => {
        const pull = max(0, -sin(u)), over = max(0, sin(u));
        return [g * (shoulder.x * 1.3 + over * 0.06 - pull * shoulder.x * 0.75), this.hipY + chest.y * 0.1 - 0.02 + over * 0.03 - pull * 0.2, L * 0.72 + 0.34 + (ram ? 0.2 : 0.19) * cos(u)];
      };
      p.reach('L', paddle(a, 1), 1, null, 0.5).reach('R', paddle(a + PI, -1), 1, null, 0.5);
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

  /** How fat and how strong it is, each -1 to 1: a body carries itself by what it weighs. */
  fat = 0;
  brawn = 0;
  /** The fat lean back from their bellies and waddle, the starved stoop, the strong put out their chests. */
  private bear(sum: Record<string, V3>, hip: V3, hipR: V3, F: { L: V3; R: V3 }, plant: number): void {
    const sleep = this.w.get('sleep')?.w[TRUNK] ?? 0, on = max(0, min(1, plant)) * (1 - min(1, sleep));
    if (on < 0.01 || (!this.fat && !this.brawn)) return;
    const plump = max(0, this.fat) * on, thin = max(0, -this.fat) * on, strong = max(0, this.brawn) * on, soft = max(0, -this.brawn) * on;
    const add = (b: string, x: number, z = 0) => {
      const r = (sum[b] ??= [0, 0, 0]);
      r[0] += x;
      r[2] += z;
    };
    add('spine', -0.07 * plump + 0.1 * thin - 0.02 * strong + 0.04 * soft);
    add('chest', -0.05 * plump + 0.13 * thin - 0.1 * strong + 0.05 * soft);
    add('neck', 0.06 * plump + 0.06 * thin + 0.04 * strong);
    add('head', 0.05 * plump - 0.16 * thin + 0.06 * strong - 0.05 * soft);
    const out = 0.17 * plump - 0.05 * thin + 0.17 * strong;
    add('armL', 0, out);
    add('armR', 0, -out);
    F.L[0] += 0.016 * plump + 0.008 * strong;
    F.R[0] -= 0.016 * plump + 0.008 * strong;
    hip[0] *= 1 + 0.7 * plump;
    hipR[2] *= 1 + 0.9 * plump;
  }

  private apply(layers: Layer[], m: Mood, free: boolean): void {
    const { bone, rest } = this.c;
    const sum: Record<string, V3> = {}, hip: V3 = [0, 0, 0], hipR: V3 = [0, 0, 0], F = { L: [0, 0, 0] as V3, R: [0, 0, 0] as V3, pL: 0, pR: 0, yL: 0, yR: 0 }, hand = { L: [0, 0, 0] as V3, R: [0, 0, 0] as V3 }, held = { L: 0, R: 0 }, elbow = { L: 0, R: 0 }, on = { L: 0, R: 0 }, grip = { L: 0, R: 0 }, rake = { L: 0, R: 0 };
    let plant = 0, jaw = 0, lid = 0, look = 0, raise = 0, frown = 0, smile = 0, squint = 0, chew = 0;
    for (const { p, w: W } of layers) {
      for (const k in p.r) {
        const w = W[partOf(k)]!, to = (sum[k] ??= [0, 0, 0]);
        for (let i = 0; i < 3; i++) to[i]! += p.r[k]![i]! * w;
      }
      const low = W[LOW]!, top = W[TOP]!;
      for (let i = 0; i < 3; i++) {
        hip[i]! += p.hip[i]! * low;
        hipR[i]! += p.hipR[i]! * low;
      }
      for (const s of ['L', 'R'] as const) {
        for (let i = 0; i < 3; i++) F[s][i]! += p.foot[s][i]! * low;
        rake[s] += p.rake[s] * low;
        on[s] += p.knuckle[s] * W[ARM]!;
        grip[s] += p.grip[s] * W[TIP]!;
      }
      F.pL += p.foot.pL * low;
      F.pR += p.foot.pR * low;
      plant += p.plant * low;
      jaw += p.jaw * top;
      lid += p.lid * top;
      look += p.look * top;
      raise += p.brow[0] * top;
      frown += p.brow[1] * top;
      smile += p.smile * top;
      squint += p.squint * top;
      chew += p.chew * top;
    }

    this.bear(sum, hip, hipR, F, plant);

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

    this.round += (this.lookYaw * 0.3 * min(1, look) * plant * (free ? 0.4 : 1) - this.round) * (1 - Math.exp(-m.dt * 2.6));
    if (!free) {
      // and its weight goes over to that side
      hip[0] += this.round * 0.16;
      hipR[1] += this.round * 0.3;
    }

    if (plant > 0.5) this.plantFeet(F, hip, m, free, rake);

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
    bone.spine!.quaternion.premultiply(q1.setFromAxisAngle(YAX, this.round * 0.25));
    bone.chest!.quaternion.premultiply(q1.setFromAxisAngle(YAX, this.round * 0.45));
    bone.neck!.quaternion.premultiply(q1.setFromEuler(e1.set(-this.lookPitch * 0.35, this.lookYaw * 0.4 - this.round * 0.45, 0, 'YXZ')));
    bone.head!.quaternion.premultiply(q1.setFromEuler(e1.set(-this.lookPitch * 0.55, this.lookYaw * 0.5 - this.round * 0.55, this.lookYaw * -0.08, 'YXZ')));
    // a baby has no neck to drop its chin into: its head tips back instead
    const chub = bone.browL && this.stage === 0 ? 1 : 0;
    bone.head!.quaternion.multiply(q1.setFromAxisAngle(XAX, -jaw * 0.24 * chub));
    const drop = jaw * mix(0.42, 0.27, chub) - 0.06 * max(0, 1 - jaw * 5); // lips pressed together when it isn't saying anything
    bone.jaw!.quaternion.premultiply(q1.setFromAxisAngle(XAX, drop));

    // ---- mouth and cheeks ----
    smile += (max(-0.5, min(0.45, m.nature * 0.3)) + (this.stage === 0 ? ({ sheep: 0.18, monkey: 0.1, chicken: 0.35 }[this.kind]) * (m.act === 'sleep' ? 0 : 1 - m.sleepy) : 0)) * (1 - abs(smile)); // (the young are easily pleased)
    const ease = 1 - Math.exp(-m.dt * 9), hs = this.c.rig.head;
    this.smile += (smile - this.smile) * (m.dt > 0 ? ease : 1);
    this.squint += (squint - this.squint) * (m.dt > 0 ? ease : 1);
    for (const s of ['L', 'R'] as const) {
      const g = s === 'L' ? 1 : -1, k = this.smile, H = rest.head!, up = max(0, k), full = max(0, chew * g), b = bone['grin' + s], c = bone['cheek' + s];
      if (b) {
        // the corners hang half way between skull and jaw, and a smile draws them up and back
        const r = rest['grin' + s]!, J = rest.jaw!;
        v1.copy(r).sub(J).applyAxisAngle(XAX, drop * 0.5).add(J).sub(H);
        b.position.set(v1.x + g * (0.006 * up + 0.002 * full) * hs, v1.y + (k > 0 ? 0.0125 : this.kind === 'monkey' && this.stage < 2 ? 0.012 : 0.026) * k * hs, v1.z - 0.007 * up * hs);
        b.quaternion.setFromAxisAngle(XAX, drop * 0.5).premultiply(q1.setFromAxisAngle(ZAX, g * k * 0.35));
      }
      if (c) {
        const r = rest['cheek' + s]!, lift = up + squint * 0.3;
        c.position.set(r.x - H.x + g * (0.004 * lift + 0.004 * full) * hs, r.y - H.y + (0.0115 * lift + 0.001 * full) * hs, r.z - H.z + 0.002 * lift * hs);
        c.scale.setScalar(1 + 0.10 * lift + 0.34 * full);
      }
    }

    // ---- tail and ears trail behind ----
    let total = 1e-6;
    for (const o of this.w.values()) total += o.w[TRUNK]!;
    this.tailLag += (max(-1, min(1, m.turn * 0.25)) - this.tailLag) * (1 - Math.exp(-m.dt * 6));
    const wag = m.joy * 0.5 + (m.speed > 0.05 ? 0.16 : 0.1), rate = m.joy > 0.1 ? 11 : m.speed > 0.05 ? 5 : 1.5;
    if (this.tail) {
      const on = (['joy', 'hurt'] as const).map((k) => ({ act: k, t: this.feel[k].t, w: this.feel[k].w })), left = (1 - on[0]!.w) * (1 - on[1]!.w);
      on[0]!.w *= 1 - on[1]!.w;
      this.tail.update([...[...this.w].map(([act, o]) => ({ act, t: o.t, w: (o.w[TRUNK]! / total) * left })), ...on], m, this.phase);
    } else for (let i = 0; i < 5; i++) {
      const b = bone['tail' + i];
      if (b) b.quaternion.multiply(q1.setFromEuler(e1.set(sin(m.time * rate * 0.7 - i * 0.6) * 0.05, sin(m.time * rate - i * 0.7) * wag - this.tailLag * 0.35, 0)));
    }
    const flick = sin(m.time * 0.9) > 0.93 ? sin(m.time * 26) * 0.16 : 0;
    if (bone.earL) {
      const E = this.flop, tilt = (i: 0 | 2) => ['spine', 'chest', 'neck', 'head'].reduce((x, b) => x + (sum[b]?.[i] ?? 0), hipR[i]), x = tilt(0) - this.lookPitch, z = tilt(2), loose = this.kind === 'sheep' ? 1 : 0.35;
      if (m.dt > 0 && m.dt < 0.2) {
        const ax = max(-9, min(9, (x - E.px) / m.dt)), az = max(-9, min(9, (z - E.pz) / m.dt)), n = Math.ceil(m.dt / 0.02), h = m.dt / n;
        for (let i = 0; i < n; i++) {
          E.vx += (-E.x * 170 - E.vx * 9 - ax * 11) * h;
          E.x += E.vx * h;
          E.vz += (-E.z * 170 - E.vz * 9 - az * 11) * h;
          E.z += E.vz * h;
        }
      }
      [E.px, E.pz] = [x, z];
      const back = this.feel.hurt.w, fx = max(-0.5, min(0.5, E.x * loose)), fz = max(-0.5, min(0.5, E.z * loose));
      for (const s of ['L', 'R'] as const) {
        const g = s === 'L' ? 1 : -1;
        bone['ear' + s]!.quaternion.multiply(q1.setFromEuler(e1.set(back * 0.5 + fx * 0.6, g * (flick + back * 0.5), g * (-back * 0.4 + fx * 0.5) + fz)));
      }
    }
    // a cock's comb and wattles, and an old ram's beard, swing with every move of the head, a little after it
    if (bone.wattL || bone.beard) {
      const x = (this.wobble.x += this.wobble.v * m.dt), now = this.lookYaw + sum.head![1]! * 1.2 + sin(this.phase * PI * 4) * 0.35 * min(1, m.speed), k = 90;
      this.wobble.v += ((now - this.wobble.at) / max(m.dt, 0.004) * 1.0 - x * k - this.wobble.v * 5) * min(m.dt, 0.03);
      this.wobble.at = now;
      const w = max(-0.7, min(0.7, x * 1.6));
      bone.comb?.quaternion.multiply(q1.setFromAxisAngle(ZAX, w * 0.28));
      if (bone.beard) {
        // it hangs straight down whichever way the head is tipped, and lies on the chest rather than going into it
        const nod = (sum.head![0] ?? 0) + (sum.neck![0] ?? 0) + this.lookPitch * 0.6, tip = (sum.head![2] ?? 0) + (sum.neck![2] ?? 0);
        bone.beard.quaternion.multiply(q1.setFromEuler(e1.set(-nod * 0.5, 0, w * 0.35 - tip * 0.4)));
        bone.beard1!.quaternion.multiply(q1.setFromEuler(e1.set(-nod * 0.35, 0, w * 0.5 - tip * 0.3)));
      } else for (const s of ['L', 'R'] as const) bone['watt' + s]!.quaternion.multiply(q1.setFromEuler(e1.set(-(sum.head![0] ?? 0) * 0.6 - this.lookPitch * 0.4, 0, w)));
    }
    // fingers close
    for (const s of ['L', 'R'] as const) {
      const g = s === 'L' ? 1 : -1, A = this.c.rig.grip, fist = grip[s];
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
    for (const { p, w: W } of layers) for (const s of ['L', 'R'] as const) for (const T of p.hand[s]) {
      const w = W[ARM]! * T.w;
      if (!w) continue;
      v1.set(...T.at);
      if (T.near) v1.sub(rest[T.near]!).applyMatrix4(bone[T.near]!.matrixWorld).applyMatrix4(m2);
      hand[s][0] += v1.x * w;
      hand[s][1] += v1.y * w;
      hand[s][2] += v1.z * w;
      held[s] += w;
      elbow[s] += T.el * w;
    }
    for (const s of ['L', 'R'] as const) {
      const w = held[s];
      if (w > 0.002) {
        const lean = min(1, on[s] / w), out = ((s === 'L' ? 1 : -1) * elbow[s]) / w, y = hand[s][1] / w, at = v4.set(hand[s][0] / w, y + WRIST * lean, hand[s][2] / w);
        // (straight to the full bend and then as far as it is meant to go, so doing it twice changes nothing)
        const A = bone['arm' + s]!.quaternion.clone(), B = bone['fore' + s]!.quaternion.clone(), pull = min(1, w);
        this.limb('arm' + s, 'fore' + s, 'hand' + s, at, pull, -1, out);
        if (lean > 0.02) {
          // see how low the fist really hangs from there, and set the wrist so that it just rests on the ground
          const low = min(...['fing', 'tips'].map((f) => v1.setFromMatrixPosition(bone[f + s]!.matrixWorld).applyMatrix4(m2).y)) - KNUCKLE;
          at.y += (y - low) * lean;
          bone['arm' + s]!.quaternion.copy(A);
          bone['fore' + s]!.quaternion.copy(B);
          this.limb('arm' + s, 'fore' + s, 'hand' + s, at, pull, -1, out);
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
    const shut = max(blinkShut, min(1, lid + ({ monkey: [0, 0.03, 0.16], sheep: [-0.1, 0.12, 0.13], chicken: [-0.17, -0.12, 0] }[this.kind][this.stage]!) + m.sleepy * 0.3)), E = this.c.rig.eyes;
    const dart = (hash(Math.floor(m.time * 0.7)) - 0.5) * 0.3 * (1 - this.lookW);
    const far = this.kind === 'sheep' && this.stage === 0 ? 0.27 : 0.42;
    this.c.eyes.forEach((e, i) => {
      const s = i ? -1 : 1, base = s * E.turn;
      const ly = m.look || lead > 0.3 ? max(-far, min(far, (yaw - this.lookYaw * 0.9) * this.lookW - base * 0.7)) : dart - base * 0.35, lp = m.look ? max(-0.3, min(0.3, (pitch - this.lookPitch * 0.9) * this.lookW)) : dart * 0.3;
      e.rotation.set(-lp, base + ly, 0, 'YXZ');
      const up = this.c.lids[i * 2]!, low = this.c.lids[i * 2 + 1]!, H = rest.head!;
      // a shut eye sinks back a little under its lids
      const sunk = E.r * (this.stage < 2 && this.kind === 'monkey' ? 0.3 : this.kind === 'chicken' ? [0.20, 0.68, 0.68][this.stage]! : this.stage === 0 ? 0.68 : 0.40) * smooth(0.45, 1, shut);
      for (const o of [e, up, low]) {
        o.position.x = s * E.at[0]! - H.x - sin(base) * sunk;
        o.position.z = E.at[2]! - H.z - cos(base) * sunk;
      }
      // half-spheres: at 0 they cover the top and bottom halves of the ball, so they swing back out of the way
      // a cheek pushes the lower one up past the middle of the eye, and then they meet in an arch: a smile, not a doze
      const under = mix(mix(0.95, 0.35, shut * 0.8), -0.24, this.squint);
      const tilt = s * E.tilt * (1 - this.squint * 0.7), closed = smooth(0.55, 1, shut);
      if (this.kind === 'chicken' && !this.stage) for (const o of [up, low]) o.scale.setScalar(1 + 0.17 * closed); // its lids fill the socket, or there is a ditch round them
      low.rotation.set(under - closed * 0.06, base, tilt * closed);
      up.rotation.set(min(mix(-1.08, mix(0.5, -0.2, this.squint), shut) - lp * 0.6 * (1 - closed), under + 0.1), base, tilt);
    });
    eyeState.uPupil.value += ((m.joy > 0.1 ? 0.6 : m.hurt > 0.1 ? 0.3 : 0.47) - eyeState.uPupil.value) * min(1, m.dt * 5);
  }

  /**
   * Bend a two-part limb so its end reaches `to` (creature space): the lower bone folds about the
   * creature's x axis in direction `sign`, then the whole limb swings to point at the target, and rolls
   * about that line by `out` (which lifts the elbow and leaves the hand where it is).
   */
  private limb(a: string, b: string, c: string, to: Vector3, w: number, sign: number, out = 0): void {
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
    q2.setFromUnitVectors(v, t.normalize());
    if (out) q2.premultiply(q3.setFromAxisAngle(t, out));
    A.quaternion.slerp(q2, w);
    A.updateWorldMatrix(false, true);
  }

  /** Nothing else to do for now: it was doing something when this turn came round, or it is standing on one leg. */
  resting(k: number): boolean {
    if (k === this.busy) return true;
    if (this.kind !== 'chicken' || this.stage !== 1) return false;
    const t = k * FIDGET;
    return [t, t + FIDGET].some((x) => legUp(Math.floor(x / PERCH)));
  }

  /** Measurements the poses use. */
  get at(): Body {
    const r = this.c.rest;
    return { shoulder: r.armL!, chest: r.chest!, head: r.head!, hipY: this.hipY, top: this.c.rig.top, stage: this.stage, kind: this.kind, wrist: r.handL!, L: this.legL };
  }
}

type PoseFn = (m: Mood, a: Animator) => Pose;
/** A pose, and how much of it there is in each part of the body. */
interface Layer { p: Pose; w: number[] }

/** How soon each part of the body sets off (hips and legs, trunk, head, arms, hands), against the pace of the whole. */
const SETS_OFF = [1.25, 1, 0.85, 0.8, 0.65];
/** One step of a spring that never swings past, towards `to`. */
function settle(o: { w: number[]; v: number[] }, i: number, to: number, rate: number, dt: number): void {
  const x = o.w[i]! - to, j = o.v[i]! + rate * x, e = Math.exp(-rate * dt);
  o.w[i] = to + (x + j * dt) * e;
  o.v[i] = (o.v[i]! - rate * j * dt) * e;
}
/** The same between −1 and 1. */
function ease1(o: { side: number; v: number }, to: number, rate: number, dt: number): void {
  const x = o.side - to, j = o.v + rate * x, e = Math.exp(-rate * dt);
  o.side = to + (x + j * dt) * e;
  o.v = (o.v - rate * j * dt) * e;
}
function ease(o: { w: number; v: number }, to: number, rate: number, dt: number): void {
  const x = o.w - to, j = o.v + rate * x, e = Math.exp(-rate * dt);
  o.w = max(0, min(1, to + (x + j * dt) * e));
  o.v = (o.v - rate * j * dt) * e;
}

/** How each kind goes: how far it leans into it, how high it lifts its feet, how it rolls, sinks and swings. */
const GAIT: Record<PetKind, { lean: number; lift: number; heel: number; toe: number; sway: number; twist: number; drop: number; swing: number; elbow: number; rush: number }> = {
  monkey: { lean: 0.1, lift: 0.12, heel: 0.36, toe: 0.65, sway: 1.35, twist: 1.35, drop: 0.052, swing: 0.55, elbow: -0.3, rush: 0.14 },
  sheep: { lean: 0.12, lift: 0.16, heel: 0.08, toe: 0.55, sway: 0.95, twist: 1.0, drop: 0.045, swing: 0.55, elbow: -0.42, rush: 0.2 },
  chicken: { lean: 0.05, lift: 0.26, heel: 0.1, toe: 0.7, sway: 1.0, twist: 0.6, drop: 0.026, swing: 0, elbow: 0, rush: 0.16 },
};
/** When a big ape leans on its knuckles: about how high the wrist rides, and how thick a finger is. */
const WRIST = 0.066, KNUCKLE = 0.03;

/** Still, then a quick turn to the next thing, then still: how a bird looks about. -1..1 */
const dart = (t: number, seed: number): number => {
  const k = Math.floor(t), v = (i: number) => hash(i * 3 + seed) * 2 - 1;
  return mix(v(k - 1), v(k), smooth(0, 0.14, t - k));
};

/** How long a mouthful takes at each age (seconds). */
export const MEAL = [2.2, 2.4, 3.4];
/** How long a hen takes over a beakful of grain (seconds), and how many times a second she raps at a door at each age. */
export const GRAIN = 2.4, RAP = [4.6, 4.0, 3.4];
/** The moments her beak meets the door. */
export const raps = (stage: number): number[] => Array.from({ length: 14 }, (_, i) => (i + 0.35) / RAP[stage]!).filter((t) => t > 0.3 && t < 2.2 && floorMod(t / 0.95) > 0.06 && floorMod(t / 0.95) < 0.68);

/** The same without hurry, and back to the middle every other time: how a big animal looks about. */
const dart2 = (t: number, seed: number): number => {
  const k = Math.floor(t), v = (i: number) => (i % 2 ? 0 : hash(i * 3 + seed) * 2 - 1);
  return mix(v(k - 1), v(k), smooth(0, 0.16, t - k));
};

/** A hen spends some of her time on one leg: these long turns of it (seconds). */
export const PERCH = 11;
export const legUp = (k: number): boolean => hash(k) > 0.55;

/** In, a slower breath out, and a rest: -1..1. */
const breath = (t: number, long: number): number => {
  const u = floorMod(t / long);
  return (u < 0.38 ? smooth(0, 0.38, u) : 1 - smooth(0.42, 0.86, u)) * 2 - 1;
};
/** Its weight on one leg for a good while, then over to the other: about -1..1 (nothing alive sways like a pendulum). */
const weight = (t: number, long = 6.8): number => {
  const u = t / long, k = Math.floor(u), on = (i: number) => (i % 2 ? 1 : -1) * (0.55 + 0.45 * hash(i + 11)), from = 0.3 * hash(k + 5);
  return mix(on(k - 1), on(k), smooth(from, from + 0.15, u - k)) + 0.12 * drift(t * 0.8, 2);
};

/** How each of the nine holds itself when it has nothing to do (`shifts`: how much it moves its weight from leg to leg). */
function stance(m: Mood, a: Animator, shifts = 1): Pose {
  const p = new Pose(), t = m.time, { kind, stage, shoulder } = a.at, br = breath(t, [2.6, 3.6, 4.8][stage]!) * 1.5, sway = weight(t, stage ? 6.8 : 2.6) * shifts, tired = m.sleepy;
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
    p.set('armL', -0.32 + sway * 0.06, 0, -0.06).set('armR', -0.42 - sway * 0.06, 0, 0.1).set('foreL', -1.05 - br * 0.03 + 0.4 * smooth(0.1, 0.9, floorMod(t / 5.3)) * (1 - smooth(0.93, 1, floorMod(t / 5.3)))).set('foreR', -1.25 + br * 0.03 + 0.45 * smooth(0.1, 0.9, floorMod(t / 6.7 + 0.4)) * (1 - smooth(0.94, 1, floorMod(t / 6.7 + 0.4)))).both('hand', 0.35, 0, -0.15);
    p.foot.L = [0.022, 0, 0.012];
    p.foot.R = [-0.022, 0, -0.004];
    p.fist = 0.55;
  } else if (kind === 'monkey' && stage === 1) {
    // a young giant sure of his strength: chest out, knees a little bent, great arms hanging clear of his sides, weight on one hip
    p.hip = [sway * 0.1, -0.085 - tired * 0.05, -0.03];
    p.hipR = [0.07, 0.08 + sway * 0.05, sway * -0.06];
    p.set('spine', 0.05 + tired * 0.16, -0.02, sway * 0.065).set('chest', -0.02 - br * 0.026, -0.05 - sway * 0.03, sway * 0.03).set('neck', 0.02).set('head', -0.05 + tired * 0.2, 0, sway * -0.04);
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
    p.hip = [sway * 0.085, -0.03 - tired * 0.05, 0.0];
    p.hipR = [-0.05, -0.08 + sway * 0.04, sway * -0.045];
    p.set('spine', -0.05 + tired * 0.15, 0.04, sway * 0.045).set('chest', -0.1 - br * 0.02, 0.06, 0).set('neck', 0.06).set('head', 0.12 + tired * 0.15, 0, sway * -0.03);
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
    const q = t * [1.5, 0.95, 0.68][stage]!, y = a.calm ? 0 : dart(q, 1), n = a.calm ? 0 : dart(q, 2), o = a.calm ? 0 : dart(q * 0.6, 5);
    const proud = stage === 2 ? 1 : 0, chick = stage === 0 ? 1 : 0;
    p.hip = [sway * 0.03 + (proud || chick ? 0 : -0.1), -0.03 - tired * 0.08, 0.02];
    p.hipR = [chick ? 0.04 : -0.02 - proud * 0.1, sway * 0.03, proud || chick ? 0 : 0.05];
    p.set('spine', -0.02 - proud * 0.05 + tired * 0.1).set('chest', -0.02 - proud * 0.15 - br * 0.02, 0, proud || chick ? 0 : -0.04).set('neck', 0.05 - proud * 0.1 + o * 0.12, y * 0.2).set('head', 0.02 + proud * 0.2 - o * 0.12 + tired * 0.25, y * 0.4, n * (chick ? 0.36 : 0.22));
    const hen = 1 - chick; // (their wings hang like sleeves)
    p.both('arm', 0.62 - chick * 0.58 - hen * 0.42, 0, -0.26 + proud * 0.03 + br * 0.015 + chick * 0.22 + hen * 0.12).both('fore', -0.92 + chick * 0.8 + hen * 0.62, 0, -0.06)
      .both('hand', 0.62 - chick * 0.5 - hen * 0.5, 0, -0.05);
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
      p.foot.R = [0.05 * up, 0.17 * up, 0.02 * up];
      p.foot.pR = 0.8 * up;
      p.set('toesR', 1.9 * up);
      p.hip[0] = mix(p.hip[0], 0.2, up);
      p.hipR[2] = mix(p.hipR[2], -0.08, up);
    }
  }
  if (kind !== 'chicken' && shifts && !a.calm && !tired) {
    // now and then it looks about: the head round to one side, a while there, and back or on to the next thing
    const q = t * 0.21, to = dart2(q, 4) * 0.5 * (1 - a.lookW), up = dart2(q, 9) * 0.09;
    p.add('neck', 0, to * 0.4).add('head', up, to * 0.6, -to * 0.12).add('chest', 0, dart2(q - 0.06, 4) * 0.1 * (1 - a.lookW));
  }
  if (tired && kind !== 'chicken') {
    // heavy-headed: it nods off where it stands, and comes to with a start
    const u = floorMod(t * 0.21), nod = tired * keys(u, 0.08, 0, 0.42, 0.35, 0.5, 0.3, 0.8, 1, 0.83, 1, 0.875, -0.18, 0.97, 0);
    p.add('chest', 0.05 * nod).add('neck', 0.14 * nod).add('head', 0.3 * nod, 0, 0.12 * nod);
    p.hip[1] -= 0.03 * max(0, nod);
    p.lid = mix(p.lid, 1.05, min(1, tired * 0.45 + max(0, nod) * 0.6));
    p.brow = [p.brow[0] + 0.7 * tired * smooth(0.86, 0.9, u) * (1 - smooth(0.94, 1, u)), p.brow[1]];
  }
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
    const front = chest.z + [0.1, 0.135, 0.17][stage]!, up = [0.86, 1.12, 1.05][stage]! * top, lean = s * L * 0.3;
    const clear = stage ? shoulder.x * 1.15 : shoulder.x + 0.17;
    p.reach('L', [mix(shoulder.x * 0.72, clear + lean, k), mix(chest.y + 0.01 - (1 - hitL) * 0.03, up, k), mix(front + (1 - hitL) * 0.14, 0.08, k)], 1, 'chest');
    p.reach('R', [mix(-shoulder.x * 0.72, -clear + lean, k), mix(chest.y + 0.01 - (1 - hitR) * 0.03, up, k), mix(front + (1 - hitR) * 0.14, 0.08, k)], 1, 'chest');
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
    const p = new Pose(), { shoulder, hipY, top, L, stage } = a.at, t = m.t * [7.0, 6.2, 4.8][stage]!, s = sin(t), hop = abs(cos(t)), side = figure(m.t, 3.4, [0.08, 0.11, 0.18][stage]!) * 2 - 1, jig = figure(m.t + 2, 6.8);
    p.hip = [side * -0.05 * (1 - jig), -0.12 + hop * (stage === 2 ? 0.07 : 0.13), 0];
    p.hipR = [-0.03, side * 0.22 * (1 - jig) + s * 0.12 * jig, side * 0.05];
    p.set('spine', -0.03, 0, -side * 0.08 * (1 - jig)).set('chest', -0.1, -side * 0.12 * (1 - jig), -side * 0.06 * (1 - jig)).set('neck', 0.05 - jig * hop * 0.15)
      .set('head', mix(0.06, 0.22 - hop * 0.4, jig), side * 0.25 * (1 - jig), -side * 0.12 * (1 - jig) + s * 0.12 * jig);
    // which arm is up: the one on the side it leans from
    const arm = (g: number): V3 => {
      const u = (g * side * 0.5 + 0.5) * (1 - jig);
      return [g * mix(shoulder.x * 1.3, stage ? shoulder.x * 0.62 : shoulder.x + 0.1, u), mix(hipY * 1.12, top * (stage === 0 ? 0.9 : 1.12), u), mix(0.07, 0.1, u)];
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

/** 0 for the first figure of a dance, 1 for the second, easing over between them (a heavy old creature takes longer over it). */
function figure(t: number, long: number, ease = 0.08): number {
  const u = floorMod(t / long);
  return smooth(0.5 - ease, 0.5, u) * (1 - smooth(1 - ease, 1, u));
}

/** Which movement goes with what it's doing: each kind helps, and misbehaves, in its own way. */
export function playOf(kind: PetKind, stage: number, act: PetAct): string {
  if (act.id === 'eat' && kind === 'chicken') return 'grain';
  if (act.id === 'help') return kind === 'sheep' ? 'sow' : kind === 'chicken' ? 'egg' : stage === 0 ? 'stick' : act.step ? 'unload' : 'tug';
  if (act.id === 'mischief') return act.step ? 'gloat' : ({ monkey: 'hurl', sheep: 'nibble', chicken: 'peck' } as const)[kind];
  return act.id === 'sleep' && act.step ? 'rise' : act.id;
}

/**
 * How each of them lies when it sleeps on its side: how high its hips are off the ground, how far over it is, how far its back sags
 * between hip and shoulder, how far its head drops to its hand, how far it is curled up, and how far to one side its feet were.
 */
const SLEEPS: Record<PetKind, { seat: number; over: number; sag: number; nod: number; tuck: number; knee: number; shin: number; lie: number }[]> = {
  monkey: [
    { seat: 0.12, over: 1.42, sag: 0, nod: 0.12, tuck: 0.1, knee: -1.55, shin: 1.7, lie: 0.5 },
    { seat: 0.165, over: 1.38, sag: 0.06, nod: 0.28, tuck: 0.1, knee: -1.35, shin: 1.75, lie: 0.5 },
    { seat: 0.18, over: 1.36, sag: 0.06, nod: 0.3, tuck: 0.1, knee: -1.25, shin: 1.7, lie: 0.5 },
  ],
  sheep: [
    { seat: 0.12, over: 1.42, sag: 0, nod: 0.12, tuck: 0.1, knee: -1.55, shin: 1.8, lie: 0.5 },
    { seat: 0.17, over: 1.4, sag: 0.05, nod: 0.18, tuck: 0.1, knee: -1.4, shin: 1.8, lie: 0.5 },
    { seat: 0.185, over: 1.38, sag: 0.05, nod: 0.18, tuck: 0.1, knee: -1.3, shin: 1.8, lie: 0.5 },
  ],
  chicken: [],
};

/** Everything it does, standing still. */
const POSES: Record<string, PoseFn> = {
  idle(m, a) {
    const p = stance(m, a), b = a.at, k = Math.floor(m.time / FIDGET), does = a.calm || m.carry || a.resting(k) ? null : fidget(b.kind, b.stage, k);
    if (does) {
      const t = m.time - k * FIDGET - FIDGET_IN, long = fidgetSecs(does, b.kind, b.stage);
      if (t > 0 && t < long) fidgeting(does, p, t, m, b, hash(k * 1.7 + 3) > 0.5 ? 'L' : 'R');
    }
    if (m.carry) shoulderLoad(p, a);
    return p;
  },
  /** Down on its haunches for as long as there is any left: down for one, up to its chest with it, two bites, and a good chew. */
  eat(m, a) {
    const p = new Pose(), { head, L, shoulder, hipY, stage, kind } = a.at, long = MEAL[stage]!, u = floorMod(m.t / long), n = Math.floor(m.t / long), K = (...k: number[]) => keys(u, ...k), soft = (0.9 + 0.2 * hash(n + 3)) * [1.1, 1, 0.75][stage]!;
    const down = K(0, 0, 0.17, 1, 0.22, 1, 0.38, 0), back = K(0.02, 0, 0.19, 1, 0.24, 1, 0.42, 0), feed = K(0.25, 0, 0.36, 1, 0.4, 1, 0.5, 0.28, 0.6, 1, 0.64, 1, 0.8, 0), ch = sin(m.t * 13 * soft);
    const bite = K(0.31, 0, 0.375, 1, 0.4, 1, 0.44, 0) + K(0.55, 0, 0.615, 1, 0.64, 1, 0.68, 0), munch = K(0.43, 0, 0.47, 1, 0.53, 1, 0.57, 0) + K(0.67, 0, 0.71, 1, 0.94, 1, 1, 0), side = n % 2 ? -1 : 1, hold = K(0.22, 0, 0.36, 1, 0.68, 1, 0.84, 0), low = [0.34, 0.36, 0.44][stage]!;
    p.hips(-0.03 * down + 0.03 * munch, -low - down * 0.1, -0.12 - down * 0.06, 0.28 + down * 0.26, 0.1 * down, 0);
    p.set('spine', 0.16 + back * 0.24).set('chest', 0.08 + back * 0.17 - munch * 0.05, 0.12 * back, 0).set('neck', -0.12 - back * 0.1 + bite * 0.08);
    // the head comes down to meet the hand, and tips back a little to enjoy it
    p.set('head', -0.14 + back * 0.2 + bite * 0.18 - munch * 0.06 + munch * ch * 0.015, side * munch * 0.14, munch * side * (0.07 + 0.03 * sin(m.t * 3.1)));
    p.arm('R', 1, [-0.3, 0, -0.18], -0.8, [0.1, 0, 0]);
    // between bites it waits in front of its chest
    p.over('R', [-shoulder.x * 0.5, 0.05, L * 0.95 + 0.05], down).over('R', [-shoulder.x * 0.42, a.at.chest.y + 0.02, a.at.chest.z + 0.24], hold, 'chest', 0.2).over('R', [-0.03, head.y - 0.07, head.z + 0.19], feed, 'head', 0.3);
    // the other hand steadies it on a knee
    p.arm('L', 1, [0.02, 0, -0.16], -0.5).over('L', [shoulder.x * 0.98, hipY * 0.56, L * 0.44 + 0.05], 1);
    if (kind === 'monkey' && stage === 2) {
      // (an old one leans on its fist)
      p.over('L', [shoulder.x * 1.3, m.ground(shoulder.x * 1.3, 0.27), 0.27], 1);
      p.knuckle.L = 1;
    }
    p.foot.L = [0.028, 0, 0.03];
    p.foot.R = [-0.028, 0, -0.01];
    p.jaw = min(1, bite * 0.9 + munch * (0.14 + 0.14 * ch));
    p.chew = munch * (sin(m.t * 3.4) > 0 ? 1 : -1) * (0.8 + 0.2 * ch);
    p.smile = munch * 0.55;
    p.squint = munch * (0.55 + 0.12 * ch);
    p.lid = LID + munch * 0.12;
    p.brow = [bite * 1.1 + munch * (0.7 + 0.25 * ch), -0.1 * munch];
    p.grip.R = K(0, 0.35, 0.13, 0.1, 0.2, 0.75, 0.66, 0.75, 0.76, 0.3, 1, 0.35);
    p.grip.L = kind === 'monkey' && stage === 2 ? 1 : 0.25;
    p.look = 0;
    return p;
  },
  sleep(m, a) {
    const p = new Pose(), { kind, stage } = a.at, breath = floorMod(m.time / [2.6, 3.6, 4.8][stage]!), br = breath < 0.4 ? smooth(0, 0.4, breath) : 1 - smooth(0.4, 0.86, breath), now = floorMod(m.time / 7.3), twitch = sin(now * 7.3 * 38) * smooth(0.5, 0.505, now) * (1 - smooth(0.52, 0.55, now));
    p.look = 0;
    p.lid = 1.15; // quite shut, even a baby's
    if (kind === 'chicken') {
      // birds roost: down on folded legs like a hen on eggs, the head laid back under a wing (a chick's just sinks into its fluff)
      const chick = stage === 0 ? 1 : 0;
      p.hip = [0, ((chick ? 0.105 : 0.118) - a.at.hipY) / a.at.L, chick ? 0 : 0.12];
      p.hipR = [chick ? 0.02 : 0.12, 0, 0];
      p.set('spine', 0.05 - br * 0.03).set('chest', 0.04 - br * 0.045);
      if (chick) p.set('neck', 0.34 + br * 0.03, 0.2, 0.06).set('head', 0.42, 0.25, 0.2 + twitch * 0.05);
      else p.set('neck', -0.95, 0.55).set('head', 0.95 + br * 0.03, 1.5 + twitch * 0.05, 0);
      p.both('arm', 0.62 - chick * 0.6, 0, -0.2 + chick * 0.3 + br * 0.03).both('fore', -0.85 + chick * 0.7).both('hand', 0.55 - chick * 0.43);
      for (let i = 0; i < 3; i++) p.set('tail' + i, -0.08, twitch * 0.06);
      p.fist = 0;
      return p;
    }
    // curled up on its side, knees drawn up, its cheek on one hand and the other arm hanging over in front of it
    const S = SLEEPS[kind][stage]!, { L, hipY, head } = a.at, x0 = S.lie * a.at.chest.y * 0.5, g = m.ground(x0 * 0.4, 0);
    p.plant = 0;
    p.hip = [x0 / L, (S.seat + g - hipY) / L, 0];
    p.hipR = [S.tuck, 0, S.over];
    // (the top shoulder rolls forward, and the knees with it)
    p.set('spine', 0.18 - br * 0.04, -0.2, S.sag * 0.5 - br * 0.016).set('chest', 0.16 - br * 0.1, -0.42, S.sag * 0.5).set('neck', 0.1, kind === 'sheep' && stage ? 0.2 : 0, S.nod * 0.4).set('head', 0.12 + br * 0.015, twitch * 0.03 + (kind === 'sheep' && stage ? 0.35 : 0), S.nod * 0.6);
    p.both('clav', 0, 0, br * 0.09);
    p.set('thighL', S.knee - 0.12 + twitch * 0.05, -0.3, kind === 'sheep' ? -0.85 : -0.55).set('shinL', S.shin + (kind === 'sheep' ? -0.45 : 0.1), kind === 'sheep' ? 0.75 : 0.4).set('footL', 0.35 + twitch * 0.12).set('thighR', S.knee + 0.22, 0, -0.04).set('shinR', S.shin - 0.35).set('footR', 0.5);
    p.arm('R', 1, [-1.5, 0, 0.1], -1.9, [0.1, 0, 0]).over('R', [-head.x - 0.07, head.y - 0.075, head.z + 0.1], 1, 'head');
    // the arm on top is folded in front of it, forearm along the ground and the hand by its chin
    p.arm('L', 1, [-0.9, 0, -0.5], -1.7, [0.1, 0, 0]).over('L', [head.x + 0.0, head.y - 0.2, head.z + 0.17], 1, 'head', -0.5);
    for (let i = 0; i < 5; i++) p.set('tail' + i, kind === 'sheep' ? 0 : [-0.6, -0.5, -0.35, -0.2, -0.1][i]!, 0, kind === 'sheep' ? 0 : 0.2);
    p.brow = [0.3, -0.2];
    p.smile = -0.1 + br * 0.05; // lips together: a smile bares its teeth
    p.jaw = 0.05 * br;
    p.grip = { L: 0.3 + twitch * 0.12, R: 0.25 };
    return p;
  },
  dance(m, a) {
    return DANCE[a.at.kind](m, a);
  },
  /** Claps for its small friend, a hop from foot to foot with each, and bends right down to it now and then. */
  play(m, a) {
    const p = new Pose(), { chest, L, stage, shoulder } = a.at, per = [0.56, 0.67, 0.84][stage]!, u = floorMod(m.t / per), n = Math.floor(m.t / per), low = figure(m.t + 1.2, 2.9), g = n % 2 ? 1 : -1;
    // together for a moment, a wide easy opening, and shut with a smack
    const open = u < 0.14 ? 0 : u < 0.68 ? smooth(0.14, 0.68, u) : 1 - ((u - 0.68) / 0.32) ** 2, over = g * keys(u, 0, -1, 0.42, 1, 1, 1), hop = sin(smooth(0.1, 0.7, u) * PI), hit = 1 - smooth(0, 0.22, u);
    p.hips(over * 0.1, -0.15 - low * 0.2 + hop * 0.09 - hit * 0.05, -0.05 * low, 0.16 + low * 0.24, over * 0.09, over * -0.05);
    p.set('spine', 0.1 + low * 0.1, 0, over * 0.06).set('chest', 0.08 - open * 0.08, over * 0.05, over * 0.03).set('neck', -low * 0.1).set('head', 0.06 - hop * 0.08 - low * 0.08, 0, -over * (0.12 + 0.08 * low));
    p.both('clav', 0, 0, 0.06 + open * 0.06);
    const w = 0.024 + open * (shoulder.x * 0.55 + 0.06), y = chest.y - 0.02 + open * 0.03 + (stage ? 0 : 0.05);
    // (the hand that is higher changes with the foot)
    p.reach('L', [w + 0.01 * g, y + 0.022 * over, 0.27 - open * 0.05], 1, 'chest').reach('R', [-w + 0.01 * g, y - 0.022 * over, 0.275 - open * 0.05], 1, 'chest');
    p.foot[g > 0 ? 'R' : 'L'][1] = hop * L * 0.12;
    p.foot[g > 0 ? 'pR' : 'pL'] = hop * 0.35;
    p.foot.L[0] = 0.02;
    p.foot.R[0] = -0.02;
    p.fist = 0.05 + open * 0.15;
    p.brow = [0.7 + 0.4 * open, -0.1];
    p.smile = 1;
    p.squint = 0.4 + 0.4 * hit;
    p.jaw = 0.3 + 0.25 * open;
    p.look = 0.6;
    return p;
  },
  /** Scoops the magic up out of the ground, heavy as wet clay, gathers it in to its chest and flings it at the sky. */
  trick(m, a) {
    const p = new Pose(), t = m.t, { chest, top, shoulder, L } = a.at, K = (...k: number[]) => keys(t, ...k), z = L * 0.95 + 0.06;
    const down = K(0, 0, 0.4, 1, 0.55, 1, 1.1, 0.24, 1.25, 0.42, 1.44, 0), up = K(1.22, 0, 1.45, 1, 1.75, 0.92, 2.5, 0.12, 3, 0), heavy = K(0.45, 0, 0.65, 1, 1.05, 0.7, 1.2, 0), T = tremor(t) * heavy, coil = K(1.02, 0, 1.24, 1, 1.38, 0), after = K(1.8, 0, 2.5, 1, 3, 0.4);
    p.hips(K(0, 0, 0.5, -0.05, 1.2, 0.06, 1.5, 0.02, 2.4, 0.07, 3, 0.03), -0.03 - 0.4 * down + 0.05 * up - 0.04 * after, -0.1 * down, 0.05 + 0.48 * down - 0.14 * up, K(0, 0, 0.45, -0.1, 1.24, 0.14, 1.5, -0.04, 2.5, 0), 0);
    p.set('spine', 0.05 + 0.26 * down + 0.06 * coil - 0.14 * up + 0.08 * after).set('chest', 0.04 + 0.12 * down + 0.12 * coil - 0.2 * up + 0.05 * after, K(0, 0, 0.45, -0.08, 1.24, 0.2, 1.48, -0.08, 2.4, 0));
    p.set('neck', -0.06 * down - 0.08 * up).set('head', 0.12 * down + 0.16 * coil - 0.24 * up + 0.12 * after + T * 0.02, 0, K(0, 0, 0.5, 0.1, 1.2, -0.08, 1.6, 0.06, 2.5, 0.12, 3, 0.04));
    p.both('clav', 0, 0, 0.1 * heavy + 0.24 * up);
    p.both('arm', 0, 0, -0.18).both('fore', -0.4);
    const near = K(0, 0, 0.36, 1, 2.2, 1, 2.85, 0);
    // one hand is always a little ahead of the other
    const path = (g: number, late: number): V3 => {
      const at = through(t - late, [[0, shoulder.x * 1.3, chest.y * 0.6, 0.12], [0.26, shoulder.x * 1.15, 0.13, z * 0.8], [0.48, 0.05, 0.085, z], [0.62, 0.05, 0.11, z], [1.08, 0.055, chest.y * 0.74, 0.3], [1.24, 0.06, chest.y * 0.66, 0.21], [1.33, shoulder.x * 0.85, top * 0.8, 0.32], [1.45, shoulder.x * (g > 0 ? 1.5 : 1.75), top * (g > 0 ? 1.16 : 1.06), 0.08], [1.8, shoulder.x * (g > 0 ? 1.65 : 2.0), top * (g > 0 ? 1.1 : 0.96), 0.06], [2.5, shoulder.x * (g > 0 ? 1.75 : 1.6), chest.y * (g > 0 ? 0.9 : 0.72), 0.1]]);
      return [g * at[0] + T * 0.004, at[1] + T * 0.005, at[2]];
    };
    p.over('L', path(1, 0), near).over('R', path(-1, 0.05), near);
    if (a.at.kind === 'chicken') p.both('hand', -0.85 * K(0, 0, 0.3, 1, 0.7, 1, 1.1, 0));
    p.foot.L = [0.02, 0, 0.035];
    p.foot.R = [-0.02, 0, -0.02];
    p.foot.pL = p.foot.pR = K(1.25, 0, 1.45, 0.32, 1.7, 0.26, 2.1, 0);
    p.grip.L = K(0, 0.3, 0.3, 0.15, 0.55, 0.6, 1.2, 0.8, 1.42, 0.0, 2.2, 0.15, 3, 0.35);
    p.grip.R = K(0, 0.3, 0.3, 0.15, 0.6, 0.6, 1.25, 0.8, 1.47, 0.0, 2.3, 0.15, 3, 0.35);
    p.jaw = K(1.2, 0, 1.45, 0.62, 1.85, 0.4, 2.5, 0.1, 3, 0);
    p.smile = K(1.2, -0.1, 1.5, 0.8, 3, 0.7);
    p.squint = heavy * 0.4 + K(1.3, 0, 1.5, 0.2, 2.4, 0.4, 3, 0.2);
    p.brow = [K(0, 0, 0.5, -0.5, 1.2, -0.7, 1.45, 1.4, 2.4, 0.6, 3, 0.3), K(0, 0.2, 0.5, 0.8, 1.2, 0.9, 1.45, -0.2, 3, 0)];
    p.look = 0;
    p.lid = K(0, LID, 0.5, 0.45, 1.2, 0.55, 1.42, 0, 2.2, 0.15, 3, LID);
    return p;
  },
  /** Pecks up grain: down she goes, tap, tap, tap, her body still and her neck doing the work, and up again with her head thrown back to swallow. */
  grain(m, a) {
    const p = new Pose(), { stage } = a.at, u = floorMod(m.t / GRAIN), k = Math.floor(m.t / GRAIN), chick = stage === 0 ? 1 : 0, down = smooth(0, 0.14, u) * (1 - smooth(0.5, 0.62, u)), n = floorMod((u - 0.12) / 0.105), tap = u > 0.12 && u < 0.5 ? (n < 0.45 ? smooth(0, 0.45, n) ** 2 : 1 - smooth(0.5, 1, n)) : 0;
    const gulp = smooth(0.58, 0.68, u) * (1 - smooth(0.84, 0.95, u)), sw = gulp * sin(m.t * 15), side = k % 2 ? -1 : 1, bow = [0.8, 0.86, 0.92][stage]!;
    p.hip = [0, -0.1 - down * [0.3, 0.36, 0.32][stage]!, -down * 0.24];
    p.hipR = [0.05 + down * bow, 0, 0];
    p.set('spine', 0.04 + down * 0.16).set('chest', down * 0.14 - gulp * 0.05).set('neck', 0.04 + down * 0.2 + tap * 0.34 - gulp * 0.28).set('head', -down * 0.34 + tap * 0.16 - gulp * 0.46 + sw * 0.05, gulp * side * 0.12 + down * (1 - tap) * side * 0.08, 0);
    const w = a.at.stage === 0 ? 0 : 1;
    p.both('arm', 0.1 + 0.5 * w, 0, -0.06 - 0.2 * w).both('fore', -0.14 - 0.76 * w).both('hand', 0.12 + 0.5 * w);
    for (let i = 0; i < 3; i++) p.set('tail' + i, down * 0.1);
    p.jaw = tap * 0.35 + gulp * (0.22 + 0.16 * sin(m.t * 15));
    p.lid = LID + gulp * 0.45;
    p.smile = gulp * 0.5;
    p.brow = [0.2 + gulp * 0.5, 0];
    p.look = 0;
    p.fist = 0;
    void chick;
    return p;
  },
  /**
   * Up from its side, or down on it. An ape pushes itself up on one arm, brings a knee through and leans on it to stand;
   * a sheep gets its rump up first and its front end after.
   */
  rise(m, a) {
    const p = new Pose(), { shoulder, L, stage, kind, hipY } = a.at, t = m.act === 'sleep' ? 1.05 - m.t * 1.25 : (m.t * 1.1) / BALANCE.petRise[stage]!, K = (...k: number[]) => keys(t, ...k);
    if (kind === 'chicken') {
      // a bird gets to its feet and shakes the sleep out of its feathers
      const on = K(0.25, 0, 0.45, 1, 0.75, 0.8, 1.05, 0), w = (late: number) => sin((m.t - late) * PI * 2 * 5.6) * on;
      p.hips(0, K(0, -0.24, 0.3, -0.14, 0.8, -0.04), 0, 0.1, w(0.08) * 0.12, 0);
      p.set('chest', 0.04, w(0.04) * 0.14).set('neck', -0.05, w(0.02) * 0.15).set('head', 0, w(0) * 0.34, -w(0.02) * 0.2).both('arm', 0.2, 0, -0.12 + on * 0.3).both('fore', -0.3);
      for (let i = 0; i < 3; i++) p.set('tail' + i, 0, w(0.14 + i * 0.03) * 0.16);
      p.lid = K(0, 0.9, 0.25, 0.4, 0.45, 0.95, 0.8, 0.9, 1, 0.3);
      p.look = 0.2;
      return p;
    }
    const z = L * 0.55 + [0.2, 0.26, 0.28][stage]!, x = shoulder.x * 1.15, g = m.ground(x, z) + 0.035, heavy = 0.5 + 0.25 * stage;
    if (kind === 'monkey') {
      p.hips(K(0, 0.12, 0.35, 0.02, 0.6, 0.12, 1.05, 0.04), K(0, -0.62, 0.36, -0.46, 0.62, -0.36, 1.05, -0.05), K(0, -0.2, 0.5, -0.12, 1.05, -0.01), K(0, 0.8, 0.36, 0.72, 0.62, 0.5, 1.05, 0.06), K(0, 0.3, 0.5, 0.12, 1.05, 0), K(0, 0.42, 0.35, 0.1, 0.7, -0.04, 1.05, 0));
      p.set('spine', K(0, 0.16, 0.6, 0.28, 1.05, 0.05), 0, K(0, -0.12, 0.45, 0.06, 1.05, 0)).set('chest', K(0, 0.05, 0.6, 0.16, 1.05, 0.03), K(0, 0.1, 0.5, 0)).set('neck', K(0, -0.05, 0.4, -0.25, 1.05, 0)).set('head', K(0, 0.18, 0.4, -0.16, 0.7, 0.06, 1.05, 0), 0, K(0, -0.18, 0.5, 0.05, 1.05, 0));
      p.both('arm', 0, 0, -0.2).both('fore', -0.4);
      // the arm it lay on takes the weight; the other finds the ground, then the knee
      p.over('R', [-x * 1.1, g, z - 0.04], K(0, 1, 0.5, 1, 0.78, 0));
      p.over('L', [x * 0.9, g, z + 0.03], K(0, 1, 0.36, 1, 0.5, 0)).over('L', [shoulder.x * 0.6, hipY * 0.72, L * 0.62], K(0.34, 0, 0.52, 1, 0.76, 1, 1.0, 0));
      p.foot.L = [0.03, sin(K(0.12, 0, 0.42, 1) * PI) * L * 0.14, K(0, -0.04, 0.12, -0.04, 0.42, 0.13, 1.05, 0.04) * (L / 0.36)];
      p.foot.R = [-0.03, 0, K(0, -0.05, 0.6, -0.09, 1.05, -0.03) * (L / 0.36)];
      p.foot.pR = K(0, 0.8, 0.55, 0.7, 0.95, 0);
      // an old one never gets that far: from its hands and knees it is up on its knuckles
      if (stage === 2) p.toward(stance(m, a, 0), K(0.3, 0, 0.92, 1));
    } else {
      // rump in the air, down on its forearms; then one push and the head comes up last
      p.hips(K(0, 0.1, 0.4, -0.04, 1.05, 0), K(0, -0.62, 0.42, -0.22, 0.7, -0.16, 1.05, -0.03), K(0, -0.24, 0.42, -0.3, 1.05, 0), K(0, 0.8, 0.42, 1.02, 0.64, 0.86, 1.05, 0.02), 0, K(0, 0.36, 0.4, -0.04, 0.9, 0));
      p.set('spine', K(0, 0.16, 0.42, 0.3, 1.05, 0)).set('chest', K(0, 0.08, 0.5, 0.16, 1.05, -0.04)).set('neck', K(0, 0, 0.45, 0.12, 0.8, 0.14, 1.05, 0)).set('head', K(0, 0.15, 0.45, 0.2, 0.82, 0.16, 1.05, -0.06), sin(t * 32) * K(0.8, 0, 0.88, 0.2, 1.05, 0.06));
      p.both('arm', 0.05, 0, -0.18).both('fore', -0.45);
      p.over('L', [x * 0.9, g, z + 0.02], K(0, 1, 0.56, 1, 0.8, 0)).over('R', [-x * 0.9, g, z - 0.05], K(0, 1, 0.5, 1, 0.72, 0));
      p.foot.L = [0.03, 0, K(0, -0.06, 0.4, 0.04, 1.05, 0.02)];
      p.foot.R = [-0.03, sin(K(0.05, 0, 0.35, 1) * PI) * L * 0.08, K(0, -0.08, 0.35, -0.05, 1.05, -0.02)];
    }
    p.lid = K(0, 0.95, 0.5, 0.6, 1.05, 0.42);
    p.squint = 0.2 * heavy;
    p.brow = [K(0, 0.1, 0.5, -0.2, 1.05, 0.5), 0];
    p.fist = K(0, 0.12, 0.7, 0.2, 1.05, 0.35);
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
    const L0: V3 = [mix(shoulder.x * 1.75, 0.05, set), mix(chest.y * 0.5, g + 0.1, set), mix(0.12, z, set)], R0: V3 = [mix(-shoulder.x, -0.05, set), mix(chest.y * 0.5, g + 0.09, set), mix(0.22, z, set)];
    for (let i = 0; i < 3; i++) R0[i] = mix(R0[i]!, hole[i]!, dig);
    const lift = (s: number) => max(0, s) * 0.075 * pat;
    L0[0] += 0.045 * pat;
    R0[0] -= 0.045 * pat;
    L0[1] += -0.05 * pat + lift(sin(beat)) + done * 0.12;
    R0[1] += -0.04 * pat + lift(-sin(beat)) + done * 0.12;
    p.reach('L', L0).reach('R', R0);
    p.fist = mix(0.5, 0.12, max(pat, done));
    if (a.at.kind === 'chicken') p.both('hand', -0.85 * (1 - done)); // (feathers turned up out of the dirt)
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
    const p = new Pose(), { shoulder, chest, L } = a.at, u = floorMod(m.t / 1.05), s = sin(m.t * PI * 2 / 1.05 - 0.6), out = smooth(0.32, 0.62, u) * (1 - smooth(0.78, 1, u)), dip = smooth(0.0, 0.16, u) * (1 - smooth(0.24, 0.36, u)), way = [0.4, 1, 0.1][Math.floor(m.t / 1.05) % 3]!;
    p.hip = [s * 0.08, -0.12 - abs(s) * 0.04, 0];
    p.hipR = [0.16, mix(0.24, -0.24 - 0.1 * way, out), s * 0.03];
    p.set('spine', 0.12, mix(0.14, -0.14, out)).set('chest', 0.1, mix(0.26, -0.36 - 0.1 * way, out)).set('neck', -0.02).set('head', 0.12, mix(0.12, -0.3, out), 0.05);
    p.reach('L', [shoulder.x * 0.7, chest.y * 0.66, 0.22], 1, null, 0.3);
    // a dip into the crook of the arm, and a wide flat swing that opens at the end
p.reach('R', [mix(0.03, -shoulder.x * (1.9 + 0.7 * way), out) - sin(out * PI) * 0.02, chest.y * mix(0.68, 0.56 + 0.12 * way, out) - dip * 0.03 + sin(out * PI) * 0.03, mix(0.25, 0.08 + 0.12 * (1 - way), out) + sin(out * PI) * 0.17], 1, null, 0.3);
    p.foot.L = [0.02, max(0, s) * L * 0.1, 0.03];
    p.foot.R = [-0.02, max(0, -s) * L * 0.1, -0.02];
    p.fist = mix(0.75, 0.05, out);
    p.smile = 0.7;
    p.squint = 0.25;
    p.brow = [0.4, 0.1];
    p.look = 0.15;
    return p;
  },
  /** Settles down on her legs, wriggles, strains… and up she jumps, out it rolls, and she has to look twice. */
  egg(m, a) {
    const p = new Pose(), t = m.t, { L, stage } = a.at, K = (...k: number[]) => keys(t, ...k), sit = K(0, 0, 0.62, 1, 1.72, 1.03, 1.86, 0), wrig = sin(t * 15) * K(0.5, 0, 0.7, 1, 1.0, 0.8, 1.15, 0.15, 1.74, 0), hard = K(1.0, 0, 1.5, 1, 1.7, 1.1, 1.8, 0), pop = K(1.72, 0, 1.86, 1, 2.0, 1, 2.2, 0), look = K(2.0, 0, 2.24, 1, 2.46, 1, 2.86, 0), proud = K(2.52, 0, 2.9, 1), flap = sin(t * 24), T = tremor(t) * hard, up = sin(PI * smooth(1.76, 1.98, t));
    // her weight goes back over her heels as she lowers herself, and her feet stay where they are
    p.hips(wrig * 0.09, -0.02 - 0.45 * sit + 0.06 * pop - look * 0.14, -0.3 * sit - look * 0.16, 0.1 * sit - 0.08 * pop + 0.5 * look - 0.08 * proud, wrig * 0.09, wrig * 0.07);
    p.set('spine', 0.03 + 0.05 * sit + 0.16 * look).set('chest', -0.12 * hard + 0.1 * look - 0.14 * proud).set('neck', 0.2 * hard + 0.42 * look - 0.1 * proud + T * 0.02).set('head', -0.2 * hard + 0.16 * look - 0.05 * proud, 0, 0.3 * K(2.16, 0, 2.27, 1, 2.34, 1, 2.46, -1, 2.56, -1, 2.72, 0));
    // the wings puff out as she settles, fly up with the surprise, and spread when she sees it: never quite together
    const w = stage ? 1 : 0, out = (late: number) => 0.2 * sit + hard * 0.14 + K(1.74 + late, 0, 1.9 + late, 1, 2.06, 0.9, 2.26, 0) * (0.72 + 0.22 * flap) + K(2.5 + late, 0, 2.9, 1) * 0.42;
    p.set('armL', 0.1 + 0.5 * w, 0, -0.06 - 0.2 * w + out(0)).set('armR', 0.1 + 0.5 * w, 0, 0.06 + 0.2 * w - out(0.05) * 0.78);
    p.both('fore', -0.14 - 0.76 * w * (1 - 0.7 * max(pop, proud))).both('hand', 0.12 + 0.5 * w * (1 - max(pop, proud)));
    for (let i = 0; i < 3; i++) p.set('tail' + i, 0.12 * hard + 0.08 * look, wrig * 0.15);
    p.foot.L = [0.03, up * L * 0.16, 0];
    p.foot.R = [-0.03, up * L * 0.13, 0];
    p.brow = [K(0, 0.2, 1.0, 0.2, 1.5, -0.8, 1.72, -0.8, 1.88, 1.3, 2.6, 1.0, 3, 0.6), hard * 0.7 - pop * 0.2];
    p.squint = hard * 0.75;
    p.lid = LID * (1 - pop) + hard * 0.45;
    p.jaw = min(1, hard * 0.12) + pop * 0.55 + proud * 0.6;
    p.smile = proud;
    p.fist = 0.1;
    p.look = 0;
    return p;
  },
  /** Snatches somebody up, looks them in the eye, winds up and hurls them overarm. */
  hurl(m, a) {
    const p = new Pose(), t = m.t, { shoulder, chest, head, top, hipY, L } = a.at, grab = smooth(0.05, 0.55, t) * (1 - smooth(0.85, 1.15, t)), eye = smooth(0.85, 1.15, t) * (1 - smooth(1.45, 1.7, t)), wind = smooth(1.45, 1.95, t) * (1 - smooth(2.24, 2.44, t)), go = smooth(2.24, 2.5, t), lead = smooth(2.14, 2.4, t), thru = smooth(2.45, 2.85, t);
    p.hip = [0, -0.06 - grab * 0.42 - wind * 0.12 - thru * 0.1, -0.05 * grab - wind * 0.18 + lead * 0.16];
    p.hipR = [0.06 + grab * 0.55 - wind * 0.2 + go * 0.2 + thru * 0.16, -wind * 0.32 * (1 - lead) + lead * 0.3, 0];
    p.set('spine', grab * 0.3 - wind * 0.12 + go * 0.14, -wind * 0.18 + go * 0.18).set('chest', grab * 0.15 - wind * 0.12 + go * 0.12, -wind * 0.42 + go * 0.42).set('neck', -0.04).set('head', grab * 0.08 + eye * 0.06 - wind * 0.08, eye * -0.14 + wind * 0.62 - go * 0.5, eye * 0.2);
    p.reach('R', through(t, [[0, -shoulder.x * 1.2, chest.y * 0.7, 0.14], [0.55, -0.07, 0.11, L + 0.12], [0.82, -0.07, 0.11, L + 0.12], [1.15, -0.09, head.y * 0.9, head.z + 0.31], [1.45, -0.09, head.y * 0.92, head.z + 0.31], [1.95, -shoulder.x * 1.75, top * 1.0, -0.15], [2.24, -shoulder.x * 1.8, top * 0.98, -0.19], [2.38, -shoulder.x * 1.3, top * 1.1, -0.08], [2.5, -0.06, top * 1.08, 0.34], [2.64, 0.0, chest.y * 1.0, 0.56], [3.0, 0.1, hipY * 1.05, 0.34]]));
    p.reach('L', through(t, [[0, shoulder.x * 1.2, chest.y * 0.7, 0.14], [0.55, shoulder.x * 1.55, 0.13, 0.2], [0.82, shoulder.x * 1.55, 0.13, 0.2], [1.15, shoulder.x * 1.45, hipY * 1.1, 0.06], [1.45, shoulder.x * 1.45, hipY * 1.1, 0.06], [1.95, shoulder.x * 0.9, chest.y * 1.12, 0.38], [2.24, shoulder.x * 0.9, chest.y * 1.12, 0.38], [2.5, shoulder.x * 1.5, chest.y * 0.75, 0.0], [2.85, shoulder.x * 1.6, chest.y * 0.8, -0.05]]));
    if (!a.at.stage) {
      // it takes a baby both hands, and it leans well back under the weight
      const both = keys(t, 0.15, 0, 0.5, 1, 1.5, 1, 1.75, 0);
      p.over('L', through(t, [[0.5, 0.05, 0.1, L + 0.12], [0.82, 0.05, 0.1, L + 0.12], [1.15, 0.05, head.y * 0.88, head.z + 0.3], [1.5, 0.05, head.y * 0.9, head.z + 0.3]]), both);
      p.add('spine', -0.14 * eye).add('chest', -0.12 * eye);
      p.hip[2] += 0.08 * eye;
    }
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
    const p = new Pose(), t = m.t, long = 1.2, u = floorMod(t / long), k = Math.floor(t / long), { head, L, shoulder } = a.at, K = (...q: number[]) => keys(u, ...q), side = hash(k + 2) > 0.5 ? 1 : -1, ch = sin(t * 17);
    const down = K(0, 0.1, 0.15, 1, 0.21, 1, 0.42, 0, 0.92, 0, 1, 0.1), back = K(0, 0.04, 0.17, 1, 0.24, 1, 0.47, 0, 0.95, 0, 1, 0.04), feed = K(0.26, 0, 0.44, 1, 0.58, 1, 0.82, 0), bite = K(0.4, 0, 0.47, 1, 0.52, 1, 0.56, 0), munch = K(0.55, 0, 0.62, 1, 0.94, 1, 1, 0.4), yank = K(0.14, 0, 0.19, 1, 0.24, 0);
    p.hips(0, -0.14 - down * 0.28 - yank * 0.03, -down * 0.1, 0.14 + down * 0.46, side * 0.04 * munch, 0);
    p.set('spine', 0.08 + back * 0.33).set('chest', 0.05 + back * 0.2, side * munch * 0.08).both('clav', 0, 0, munch * 0.2).set('neck', -back * 0.1 + bite * 0.1 + munch * 0.08);
    // the eyes go first, then the head snaps round and stays there, chewing
    p.set('head', back * 0.06 + bite * 0.14 + munch * 0.02 + yank * 0.05, side * K(0.56, 0, 0.66, 0.66, 0.78, 0.6, 0.84, k % 3 ? 0.62 : -0.5, 0.94, k % 3 ? 0.5 : -0.5, 1, 0.1), 0);
    p.both('arm', 0, 0, -0.2).both('fore', -0.9);
    for (const [q, g, late] of [['L', 1, 0.02], ['R', -1, 0]] as const) {
      const d = keys(u - late, 0, 0.25, 0.16, 1, 0.24, 1, 0.42, 0.2, 1, 0.25), f = keys(u - late, 0.26, 0, 0.44, 1, 0.58, 1, 0.82, 0);
      p.over(q, [g * shoulder.x * 0.4, 0.07 + yank * 0.02, L + 0.09 - yank * 0.02], d).over(q, [g * 0.045, head.y - 0.09 - g * 0.006, head.z + 0.19], f, 'head');
    }
    p.jaw = bite * 0.8 + munch * (0.13 + 0.13 * ch);
    p.chew = munch * side * (0.85 + 0.15 * ch);
    p.lid = mix(LID, 0.05, munch);
    p.brow = [munch * 1.2, munch * -0.5 + down * 0.4];
    p.smile = 0.25;
    p.fist = K(0, 0.4, 0.12, 0.15, 0.18, 0.9, 0.56, 0.85, 0.7, 0.4, 1, 0.4);
    p.look = 0;
    void feed;
    return p;
  },
  /** Rap, rap, rap at the door: she draws back and goes at it from the hips, beak first, then cocks an ear for an answer. */
  peck(m, a) {
    const p = new Pose(), t = m.t, { stage, L } = a.at, on = smooth(0, 0.3, t) * (1 - smooth(2.25, 2.5, t)), n = floorMod(t * RAP[stage]!), burst = floorMod(t / 0.95), going = smooth(0, 0.08, burst) * (1 - smooth(0.64, 0.74, burst)), hit = going * (n < 0.35 ? smooth(0, 0.35, n) ** 2 : 1 - smooth(0.4, 0.95, n)) * on, back = going * on * (1 - hit), flap = sin(t * 27), w = stage ? 1 : 0;
    p.hip = [0, -0.14 * on - hit * 0.05, hit * 0.1 - back * 0.08];
    p.hipR = [0.12 * on + hit * 0.26 - back * 0.06, sin(t * 3) * 0.05, 0];
    p.set('spine', hit * 0.12).set('chest', hit * 0.12 - back * 0.06).set('neck', hit * 0.4 - back * 0.32).set('head', back * 0.2 - hit * 0.72, (1 - going) * sin(t * 9) * 0.3 * on, 0);
    p.both('arm', 0.1 + 0.5 * w, 0, -0.06 - 0.2 * w + on * (0.34 + hit * 0.24 + flap * 0.05)).both('fore', -0.14 - 0.5 * w).both('hand', 0.12 + 0.3 * w);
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
    const p = new Pose(), t = m.t, { kind, shoulder, chest, head, hipY, stage } = a.at, long = [1.05, 1.25, 1.5][stage]!, u = floorMod((t - 0.2) / long), n = u * 5.4, up = smooth(0, 0.35, t), big = smooth(0.15, 0.4, t);
    // four laughs, each smaller than the last, and a great breath in for the next
    const ha = n < 4 ? sin(floorMod(n) * PI) * 1.4 * (1 - 0.14 * Math.floor(n)) - 0.4 : -0.4, gasp = smooth(0.74, 0.92, u) * (1 - smooth(0.95, 1, u)) * big;
    p.smile = 1;
    p.squint = 0.55 + 0.25 * abs(ha) * big;
    p.brow = [0.6, 0.5];
    p.look = 0.1;
    if (kind === 'monkey') {
      const slap = max(0, ha) * big, sag = u * (1 - gasp);
      p.hips(0.05, -0.12 - 0.05 * slap - 0.06 * sag + gasp * 0.05, -0.04, 0.04 - 0.1 * big + 0.12 * sag * big - 0.08 * gasp, 0.14, -0.04);
      p.set('spine', -0.04 + 0.1 * sag * big + 0.04 * slap, 0, 0.05).set('chest', -0.06 + 0.05 * slap - 0.1 * gasp, 0.12, 0.03).set('neck', -0.04).set('head', -0.2 * big + 0.16 * sag * big + 0.07 * slap - 0.14 * gasp, -0.12, 0.12 * sin(t * 2.3)).both('clav', 0, 0, 0.08 + 0.09 * slap + 0.06 * gasp);
      // it points at whoever it was, bouncing with the laugh, and holds its belly; when it can't any more it slaps its thigh
      const knee = smooth(1.35, 1.6, t) * (1 - smooth(2.3, 2.5, t));
      p.reach('R', [-shoulder.x * 0.8, mix(chest.y * 0.8, chest.y * 1.04, up) + slap * 0.05 - sag * 0.03, mix(0.2, 0.36, up) + slap * 0.05], 1, null, 0.25);
      p.reach('L', [0.05, mix(chest.y * 0.7, hipY + (chest.y - hipY) * 0.42, up), 0.165 + 0.014 * slap], 1, 'chest').over('L', [shoulder.x * 0.75, hipY * (0.8 + 0.22 * (1 - max(0, ha))), 0.13], knee);
      p.set('handR', 0.05 - 0.22 * slap, 0, 0).set('handL', 0.1);
      p.grip = { L: 0.12, R: 0.2 };
      p.jaw = 0.42 + 0.3 * slap - 0.12 * sag + 0.12 * gasp;
    } else if (kind === 'sheep') {
      const hop = abs(sin(t * 6.4)) * big;
      p.hip = [0, -0.18 + hop * 0.1, 0];
      p.hipR = [0.16, sin(t * 3.2) * 0.14, 0];
      p.set('spine', 0.1).set('chest', 0.08 + 0.03 * ha).both('clav', 0, 0, 0.2 + 0.08 * ha * big).set('neck', 0.06).set('head', 0.1 + 0.03 * ha, sin(t * 3.2) * -0.2, 0.12);
      p.reach('L', [0.05, head.y - 0.115, head.z + 0.2], up, 'head').reach('R', [-0.05, head.y - 0.13, head.z + 0.2], up, 'head');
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
  /** Backs up, squats, looks the other way and strains; and a wriggle when that's that. */
  poop(m, a) {
    const p = new Pose(), t = m.t, { L, shoulder, kind } = a.at, K = (...k: number[]) => keys(t, ...k), sit = K(0, 0, 0.5, 1, 1.9, 1.04, 2.35, 0), push = K(0.65, 0, 0.9, 1, 1.15, 0.9, 1.25, 0.2) + K(1.35, 0, 1.6, 1.1, 1.8, 1, 1.9, 0), T = tremor(t) * push, wrig = sin(t * 20) * K(1.95, 0, 2.05, 1, 2.3, 0), bird = kind === 'chicken';
    p.hips(0.03 * sit + wrig * 0.05, -0.03 - 0.5 * sit - 0.05 * push, -0.24 * sit, (bird ? 0.34 : 0.52) * sit + 0.04 * push, 0.12 * sit + wrig * 0.09, 0.03 * sit);
    p.set('spine', 0.04 + 0.12 * sit + 0.05 * push).set('chest', 0.03 + 0.04 * push, -0.06 * sit).set('neck', (bird ? -0.05 : -0.18) * sit + 0.05 * push).set('head', (bird ? -0.08 : -0.24) * sit + 0.12 * push + T * 0.02 - K(1.9, 0, 2.1, 0.12, 2.5, 0), K(0, 0, 0.45, 0.42, 0.66, 0.4, 0.86, 0, 1.18, 0, 1.3, -0.4, 1.45, -0.36, 1.6, 0), 0.08 * sit);
    p.both('clav', 0, 0, 0.12 * push);
    if (bird) p.both('arm', 0.3, 0, -0.2 + 0.18 * sit + 0.1 * push).both('fore', -0.35).both('hand', 0.1);
    else {
      p.both('arm', 0, 0, -0.18).both('fore', -0.45);
      // forearms across its knees, hands hanging; an old ape has a fist on the ground
      const old = kind === 'monkey' && a.at.stage === 2, ln = K(0.1, 0, 0.5, 1, 1.95, 1, 2.35, 0), rn = K(0.18, 0, 0.6, 1, 1.9, 1, 2.3, 0);
      p.over('L', [shoulder.x * 0.62, L * 0.66, 0.25 + 0.004 * T], ln, null, 0.35).turn('handL', ln, 0.7);
      if (old) {
        p.over('R', [-shoulder.x * 1.3, m.ground(-shoulder.x * 1.3, 0.26), 0.26], rn);
        p.knuckle.R = rn;
      } else p.over('R', [-shoulder.x * 0.42, L * 0.74, 0.25], rn, null, 0.35).turn('handR', rn, 0.75);
    }
    for (let i = 0; i < 5; i++) p.set('tail' + i, 0.12 * sit + 0.06 * push, wrig * 0.2);
    p.foot.L = [0.03, 0, 0.01];
    p.foot.R = [-0.03, 0, -0.02];
    p.brow = [0.2 - 0.5 * push + K(1.9, 0, 2.1, 0.9, 2.6, 0.3), -0.5 * sit + 0.5 * push];
    p.smile = -0.4 * sit + K(1.85, 0, 2.15, 1, 2.6, 0.6);
    p.squint = 0.6 * push;
    p.lid = LID + 0.45 * push + 0.1 * sit;
    p.jaw = 0.06 * push;
    p.fist = 0.3 + 0.6 * push;
    if (kind === 'monkey' && a.at.stage === 2) {
      p.grip.R = 1;
      p.toward(stance(m, a, 0), 1 - K(0, 0, 0.35, 1, 1.95, 1, 2.35, 0)); // (down from its knuckles and back on to them)
    }
    p.look = 0.3;
    return p;
  },
  /** Stroked: it leans into the hand and pushes back against it, melting; and there's a spot that sets one foot going. */
  joy(m, a) {
    const p = new Pose(), t = m.t, { kind, stage, L, shoulder, hipY, chest } = a.at, sd = a.petted.side, side = sd < 0 ? -1 : 1, sure = smooth(0, 0.7, abs(sd)), K = (...k: number[]) => keys(t, ...k), n = floorMod(t / 3.4), g = sd * 0.75;
    // it presses in, gives a little, and presses in again
    const lean = K(0, 0, 0.5, 1) * (0.82 + 0.18 * sin(t * 1.85)), rub = sin(t * 3.7) * K(0.3, 0, 0.8, 1), bliss = smooth(0.12, 0.3, n) * (1 - smooth(0.78, 0.92, n)), tip = kind === 'sheep' ? -0.1 : stage ? 1 : 0.35, thump = K(0.9, 0, 1.2, 1) * bliss * sure, br = sin(t * 2.1);
    p.hips(-g * 0.02 + g * 0.1 * lean, -0.05 - 0.05 * lean, 0, 0.03, -g * 0.08 * lean, -g * 0.05 * lean + rub * 0.015);
    p.set('spine', 0.03 - 0.05 * bliss, 0, -g * 0.1 * lean - rub * 0.02).set('chest', -0.05 - 0.04 * bliss + br * 0.015, g * 0.08 * lean, -g * 0.08 * lean - rub * 0.03).set('neck', (-0.06 - 0.05 * bliss) * tip, 0, -g * 0.13 * lean - rub * 0.04).set('head', (-0.1 - 0.12 * bliss) * tip + rub * 0.03, -g * 0.12 * lean + rub * 0.06, -g * 0.2 * lean - rub * 0.07);
    if (kind === 'chicken') {
      // wings loosen and hang, the feathers of her neck lift, the tail comes up
      const w = stage ? 1 : 0;
      p.both('arm', 0.1 + 0.45 * w, 0, -0.08 - 0.12 * w + 0.16 * bliss + rub * 0.02).both('fore', -0.14 - 0.6 * w).both('hand', 0.12 + 0.35 * w);
      for (let i = 0; i < 3; i++) p.set('tail' + i, 0.1 * lean, rub * 0.1);
    } else {
      for (const [s, k] of [['L', 1], ['R', -1]] as const) {
        // the shoulder it is stroked on comes up and that arm hangs loose; the other hand comes up to its chest and kneads
        const near = smooth(0.1, 0.9, sd * k * 0.5 + 0.5), far = 1 - near;
        p.set('clav' + s, 0, 0, k * (0.2 * lean * near - 0.06 * far));
        p.arm(s, 1, [mix(-0.25 + rub * 0.04, 0.1, near), 0, mix(-0.16, -0.1, near)], mix(-0.95, -0.45, near), [mix(0.3, 0.1, near), 0, 0]);
        p.over(s, [k * (shoulder.x * 0.32), mix(hipY, chest.y, 0.62) + sin(t * 5.2) * 0.008 * bliss, chest.z + 0.17], K(0.35, 0, 1.0, 0.85) * (0.6 + 0.4 * bliss) * far, 'chest', 0.25);
        p.grip[s] = mix(0.45 + 0.2 * sin(t * 5.2) * bliss, 0.3 - 0.2 * bliss, near);
      }
      for (let i = 0; i < 5; i++) p.set('tail' + i, 0.05, sin(t * 6 - i * 0.7) * 0.14 * (0.4 + 0.6 * bliss));
    }
    if (stage < 2) {
      const f: Side = side > 0 ? 'R' : 'L', beat = max(0, sin(t * PI * 2 * [5.2, 4.2][stage]!)) * thump;
      p.foot[f] = [0, beat * L * 0.11, 0.02 * thump];
      p.foot[f === 'L' ? 'pL' : 'pR'] = -0.16 * beat;
    }
    p.brow = [1.0 + 0.3 * bliss, -0.35 - 0.2 * bliss];
    p.squint = 0.6 + 0.4 * bliss;
    p.lid = LID + 0.14 + bliss * 0.85;
    p.smile = 1;
    p.jaw = 0.3 * (1 - bliss) + 0.1 + 0.03 * br;
    p.look = 0.15;
    return p;
  },
  /** Scolded: the head snaps away, its arms fly up, the near one first, and it cowers; then one eye comes out to see whether it's over. */
  hurt(m, a) {
    const p = new Pose(), t = m.t, { head, kind, stage } = a.at, K = (...k: number[]) => keys(t, ...k), g = m.look && m.look.x < 0 ? -1 : 1, near: Side = g > 0 ? 'L' : 'R', far = near === 'L' ? 'R' : 'L';
    const jerk = K(0, 0, 0.08, 1, 0.3, 0.2, 0.6, 0), down = K(0.02, 0, 0.2, 1.25, 0.42, 1, 1.05, 0.94, 1.9, 0), curl = K(0.03, 0, 0.24, 1.12, 0.45, 1, 1.15, 0.95, 2.0, 0), shut = K(0.02, 0, 0.09, 1.1, 0.75, 1.05, 0.95, 0.2), T = (tremor(t) + sin(t * 63)) * 0.5 * K(0.3, 0, 0.45, 1, 1.0, 0.7, 1.5, 0), peep = K(0.85, 0, 1.15, 1, 1.9, 0.4);
    p.hips(-g * 0.13 * down + T * 0.012, -0.03 - 0.3 * down, -0.12 * down, 0.03 + 0.3 * down, g * 0.22 * down, g * 0.04 * down);
    p.set('spine', 0.04 + 0.22 * curl, 0, g * 0.1 * curl).set('chest', 0.03 + 0.12 * curl + T * 0.01, g * 0.1 * curl).set('neck', 0.04 * curl, 0, g * 0.1 * jerk);
    p.set('head', 0.1 * curl - 0.16 * peep, -g * (0.5 * jerk + 0.36 * curl - 0.34 * peep) + T * 0.015, g * (0.3 * jerk + 0.16 * curl)).both('clav', 0, 0, 0.3 * curl);
    if (kind === 'chicken') {
      // wings up over her face
      p.both('arm', 0.2, 0, -0.2).both('fore', -0.35).both('hand', 0.1);
      p.over(near, [g * 0.12, head.y + 0.05 - peep * 0.1 + T * 0.004, head.z + 0.1], K(0.05, 0, 0.2, 1, 1.15, 1, 1.7, 0), 'head').over(far, [-g * 0.09, head.y - 0.06 - peep * 0.08, head.z + 0.12], K(0.12, 0, 0.29, 1, 1.0, 1, 1.5, 0), 'head');
      for (let i = 0; i < 3; i++) p.set('tail' + i, -0.24 * curl);
    } else {
      p.both('arm', 0, 0, -0.18).both('fore', -0.5);
      const low = peep * 0.055;
      p.over(near, [g * 0.16, head.y + 0.035 - low + T * 0.004, head.z + 0.17], K(0.05, 0, 0.18, 1, 1.15, 1, 1.7, 0), 'head');
      p.over(far, [-g * 0.1, head.y - 0.1 - low * 0.8, head.z + 0.185], K(0.12, 0, 0.27, 1, 1.0, 1, 1.5, 0), 'head');
      for (let i = 0; i < 5; i++) p.set('tail' + i, 0.3 * curl);
    }
    p.brow = [1.1 * K(0, 0, 0.1, -0.6, 0.7, 0.4, 1.0, 1), -1.7 * K(0.05, 0, 0.3, 1)];
    p.smile = -K(0, 0, 0.12, 1);
    p.squint = 0.7 * min(1, shut);
    p.jaw = K(0, 0, 0.07, 0.4, 0.4, 0.12, 2, 0.05);
    p.lid = mix(LID * 0.5, 1.05, min(1, shut));
    p.look = 0.7 * peep;
    p.grip = { L: K(0, 0.3, 0.12, 0, 0.4, 0.4), R: K(0, 0.3, 0.16, 0, 0.45, 0.4) };
    if (kind === 'monkey' && stage === 2) p.toward(stance(m, a, 0), K(1.05, 0, 1.75, 1));
    return p;
  },
};

/** One arm up, steadying a tree across the shoulder. */
function shoulderLoad(p: Pose, a: Animator): void {
  const { shoulder, head } = a.at;
  p.reach('R', [-shoulder.x * 1.05, head.y - 0.01, shoulder.z + 0.12], 1, 'chest');
  p.grip.R = 0.8;
}

export type { Bone };
