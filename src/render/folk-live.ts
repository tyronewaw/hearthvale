/**
 * The villagers close by, worked out afresh every frame rather than played back: one movement flows into the
 * next with the speed it already had, planted feet stay where they were put and step when the body has moved
 * on, eyes find what they're looking at before the head does, and skirts and long hair swing on their own weight.
 */
import { Vector3 } from 'three';
import { AT, Bones, PARAMS, Rig, solve, type Loose } from './folk-rig';
import { clipEase, GAITS, Pose, poseOf, type ClipId, type Mover } from './folk-clips';
import { writeFace } from './folk-bake';

/** Acts done standing in one place: the feet stay put. */
const PLANTED: ReadonlySet<ClipId> = new Set<ClipId>(['stand', 'idle', 'idleB', 'hips', 'talk', 'listen', 'laugh', 'lean', 'rock', 'till', 'sow', 'chop', 'hammer', 'fish', 'pray', 'wave', 'clap', 'court', 'hug', 'mourn', 'awe', 'cower', 'beg', 'hungry', 'reap', 'show', 'fill', 'bar', 'fist', 'lookout']);
/** How much of a glance each act allows (1 unless named). */
const GLANCE: Partial<Record<ClipId, number>> = {
  till: 0.15, sow: 0.3, chop: 0, hammer: 0.1, fish: 0.4, pray: 0, kneel: 0, bow: 0, bowB: 0, vigil: 0, vigilB: 0, last: 0, mourn: 0, swim: 0, fly: 0, held: 0.4, dazed: 0, cower: 0.2, hug: 0, danceA: 0.4, danceB: 0, danceC: 0.5, cradle: 0.4, rock: 0.35, warm: 0.3,
};
/** Numbers that only mean something while a weight is up: [weight, first, how many]. */
const HELD: [number, number, number][] = [[AT.rwL!, AT.rxL!, 3], [AT.rwR!, AT.rxR!, 3], [AT.tw!, AT.tx!, 3], [AT.lw!, AT.ld!, 1], [AT.tg!, AT.th!, 1], [AT.lap!, AT.lp!, 1]];
const FACE_FROM = AT.blink!;
const TAU = Math.PI * 2;
const turn = (a: number): number => a - TAU * Math.round(a / TAU);
const clamp = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x);
const ease = (x: number): number => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
const hash = (n: number): number => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };

/** Where a body stands this frame, in the drawn world. */
export interface Stand {
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** World size of one model unit. */
  size: number;
  /** The ground's height at a place, or null in the air and in water. */
  ground: ((x: number, z: number) => number) | null;
  /** What has caught their eye. */
  look: Vector3 | null;
  /** Hair and cloth hang from someone turned over (tumbling), so they are left alone. */
  loose: boolean;
  /** How afraid of you they are, 0 to 1: it shows in the face and the shoulders whatever they are doing. */
  dread?: number;
  /** And how fond of you, 0 to 1. */
  love?: number;
}

interface Foot { x: number; z: number; a: number; step: number; ex: number; ez: number; ea: number; fx: number; fz: number; fa: number }
const newFoot = (): Foot => ({ x: 0, z: 0, a: 0, step: -1, ex: 0, ez: 0, ea: 0, fx: 0, fz: 0, fa: 0 });

/** A weight on a string, for what hangs from a body. */
class Bob {
  readonly at = new Vector3();
  private was = new Vector3();
  private set = false;
  /** Follow `top`, hanging `len` below it. Leaves the lean as a flat vector (x, z) over the drop in `at` − `top`. */
  swing(top: Vector3, len: number, dt: number, drag: number, g: number): void {
    if (!this.set || this.at.distanceToSquared(top) > len * len * 16) {
      this.at.copy(top).y -= len;
      this.was.copy(this.at);
      this.set = true;
      return;
    }
    const n = Math.max(1, Math.min(5, Math.ceil(dt * 90))), h = dt / n, keep = Math.exp(-drag * h);
    for (let i = 0; i < n; i++) {
      const { x, y, z } = this.at;
      this.at.x += (x - this.was.x) * keep;
      this.at.y += (y - this.was.y) * keep - g * h * h;
      this.at.z += (z - this.was.z) * keep;
      this.was.set(x, y, z);
      this.at.sub(top).setLength(len).add(top);
    }
  }
}

const pose = new Pose(), P = new Float32Array(PARAMS), v = new Vector3(), rise = new Float32Array(2);

/** One villager's body, remembered from frame to frame. */
export class Living {
  private last = new Float32Array(PARAMS);
  private speed = new Float32Array(PARAMS);
  private off = new Float32Array(PARAMS);
  private vel = new Float32Array(PARAMS);
  private clip: ClipId | null = null;
  private quick = 10;
  private pace = 0;
  private feet: [Foot, Foot] = [newFoot(), newFoot()];
  private yaw = 0;
  private spin = 0;
  private headY = 0;
  private headV = 0;
  private headP = 0;
  private headW = 0;
  private eyeX = 0;
  private eyeY = 0;
  private slope = 0;
  private blinkAt = 0;
  private hem = new Bob();
  private hair = new Bob();
  private legWas = new Float32Array(2);
  private loose: Loose = { skirt: new Float32Array(4), tail: new Float32Array(2) };
  private clock = 0;
  readonly bones: Bones;
  seen = 0;

  constructor(readonly rig: Rig, readonly who: number) {
    this.bones = new Bones(rig);
    this.clock = hash(who) * 40;
  }

  /** Forget what they were doing (they were out of sight). */
  reset(): void {
    this.clip = null;
  }

  /** Move on by `dt` seconds: `u` is how far through its loop the act is. Writes their row of the pose texture. */
  update(dt: number, clip: ClipId, u: number, m: Mover, st: Stand, out: Float32Array): void {
    const k = this.rig.hip / 0.509, unit = st.size * k, fresh = this.clip === null, { last, speed, off, vel } = this;
    this.clock += dt;
    this.pace = m.v;
    poseOf(clip, pose, u, m);
    const T = pose.a;
    // ---- flow into it: what differs from a moment ago dies away, starting at the speed it had
    if (fresh) {
      off.fill(0);
      vel.fill(0);
      this.yaw = st.yaw;
      this.spin = 0;
    } else if (clip !== this.clip) {
      // a point nobody is reaching for has no place of its own: take the other's
      for (const [w, a, n] of HELD) for (let i = a; i < a + n; i++) if (last[w]! < 0.02) last[i] = T[i]!;
      for (let i = 0; i < PARAMS; i++) {
        off[i] = last[i]! - T[i]!;
        vel[i] = clamp(speed[i]!, -14, 14);
      }
      off[AT.yaw!] = turn(off[AT.yaw!]!);
      for (const [w, a, n] of HELD) if (T[w]! < 0.02) for (let i = a; i < a + n; i++) off[i] = 0;
      this.quick = 4.6 / clipEase(clip);
    }
    // while a hand lets go, the point it held stays where it was
    for (const [w, a, n] of HELD) if (T[w]! < 0.02) for (let i = a; i < a + n; i++) T[i] = last[i]!;
    const w = this.quick, e = Math.exp(-w * dt);
    for (let i = 0; i < PARAMS; i++) {
      const x = off[i]!, j = vel[i]! + w * x, q = i >= FACE_FROM ? Math.exp(-dt * 14) : 0;
      if (i >= FACE_FROM) off[i] = x * q;
      else {
        off[i] = (x + j * dt) * e;
        vel[i] = (vel[i]! - w * j * dt) * e;
      }
      P[i] = T[i]! + off[i]!;
      if (dt > 0) speed[i] = fresh || clip !== this.clip ? 0 : clamp((P[i]! - last[i]!) / dt, -20, 20);
      last[i] = P[i]!;
    }
    this.clip = clip;

    // ---- the turn of the body itself
    const dy = turn(st.yaw - this.yaw);
    this.yaw = st.yaw;
    if (dt > 0) this.spin += (dy / dt - this.spin) * (1 - Math.exp(-dt * 12));

    if (st.dread) {
      const d = st.dread;
      P[AT.smile!] = P[AT.smile!]! * (1 - d) - 0.8 * d;
      P[AT.frown!] = Math.max(P[AT.frown!]!, 0.6 * d);
      P[AT.brow!] = Math.max(P[AT.brow!]!, 0.35 * d);
      P[AT.cheP!] = P[AT.cheP!]! + (GAITS.has(clip) && clip !== 'creep' ? 0.2 : 0.11) * d;
      P[AT.necP!] = P[AT.necP!]! + 0.11 * d;
      P[AT.heaP!] = P[AT.heaP!]! + 0.1 * d;
    }
    if (st.love) {
      const l = st.love;
      if (P[AT.frown!]! < 0.3) P[AT.smile!] = Math.min(1, P[AT.smile!]! + 0.35 * l);
      P[AT.cheP!] = P[AT.cheP!]! - 0.05 * l;
      P[AT.necP!] = P[AT.necP!]! - 0.05 * l;
      P[AT.heaP!] = P[AT.heaP!]! - 0.05 * l;
    }
    this.glance(dt, clip, st, unit);
    this.stand(dt, clip, st, unit, fresh);
    if (st.loose) this.sway(dt, st, unit);
    // eyes shut for a moment every few seconds
    if (this.clock > this.blinkAt + 0.2) this.blinkAt = this.clock + 1.2 + hash(this.clock + this.who) * 4.5;
    const b = this.clock - this.blinkAt;
    if (b > 0 && b < 0.2) P[AT.blink!] = Math.max(P[AT.blink!]!, Math.sin((b / 0.2) * Math.PI));

    solve(this.rig, P, this.bones, st.ground ? rise : undefined, st.loose ? this.loose : undefined);
    this.bones.write(out, 0);
    writeFace(P, out, (this.rig.n + 1) * 12);
  }

  /** Eyes first, then the head, then a little of the shoulders. */
  private glance(dt: number, clip: ClipId, st: Stand, unit: number): void {
    const may = GLANCE[clip] ?? 1;
    let y = 0, p = 0, w = 0;
    if (st.look && may > 0) {
      v.set(st.x, st.y + this.rig.rest[this.rig.b.head!]!.y * st.size, st.z).sub(st.look).negate();
      const flat = Math.hypot(v.x, v.z), a = turn(Math.atan2(v.x, v.z) - st.yaw - P[AT.yaw!]!);
      if (flat > 0.12 * unit && Math.abs(a) < 2.3) {
        y = clamp(a, -1.35, 1.35);
        p = clamp(Math.atan2(v.y, flat), -0.8, 1.0);
        w = may;
      }
    }
    // a head has weight: it speeds up and slows down
    const q = 6.5, step = (x: number, to: number, s: number): [number, number] => {
      const ee = Math.exp(-q * dt), d = x - to, j = s + q * d;
      return [to + (d + j * dt) * ee, (s - q * j * dt) * ee];
    };
    this.headW += (w - this.headW) * (1 - Math.exp(-dt * 5));
    [this.headY, this.headV] = step(this.headY, y * w, this.headV);
    this.headP += (p * w - this.headP) * (1 - Math.exp(-dt * 5));
    const own = 1 - this.headW * 0.85, h = this.headY, up = this.headP;
    P[AT.heaY!] = P[AT.heaY!]! * own + h * 0.5;
    P[AT.necY!] = P[AT.necY!]! * own + h * 0.32;
    P[AT.cheY!]! += h * 0.12;
    P[AT.spiY!]! += h * 0.06;
    P[AT.heaP!] = P[AT.heaP!]! * (1 - this.headW * 0.6) - up * 0.55;
    P[AT.necP!]! -= up * 0.3;
    P[AT.cheP!]! -= up * 0.08;
    // the eyes run ahead and settle back as the head catches up; at rest they wander a little
    const beat = Math.floor(this.clock * 0.9 + hash(this.who) * 9), dart = (hash(beat * 1.7 + this.who) - 0.5) * 0.24, dip = (hash(beat * 2.3 + this.who) - 0.5) * 0.12, r = 1 - Math.exp(-dt * 26);
    this.eyeX += (clamp(y * w - h, -0.6, 0.6) + dart - this.eyeX) * r;
    this.eyeY += (clamp(p * w - up * 0.93, -0.35, 0.35) + dip - this.eyeY) * r;
    P[AT.eyeX!] = clamp(P[AT.eyeX!]! + this.eyeX, -0.62, 0.62);
    P[AT.eyeY!] = clamp(P[AT.eyeY!]! + this.eyeY, -0.4, 0.4);
  }

  /** Keep planted feet where they are; step when the body has turned or moved away from them; follow the slope. */
  private stand(dt: number, clip: ClipId, st: Stand, unit: number, fresh: boolean): void {
    const s = Math.sin(st.yaw), c = Math.cos(st.yaw), lock = !!st.ground && PLANTED.has(clip), rest = this.rig.legs;
    for (let i = 0; i < 2; i++) {
      const F = this.feet[i as 0 | 1], O = this.feet[(1 - i) as 0 | 1], a = i ? AT.fxR! : AT.fxL!, m = i ? -1 : 1, lx = rest[i as 0 | 1].rest.x * st.size + P[a]! * m * unit, lz = rest[i as 0 | 1].rest.z * st.size + P[a + 2]! * unit;
      // where the act would have it, in the world
      const wx = st.x + lx * c + lz * s, wz = st.z - lx * s + lz * c;
      let lift = 0;
      // just come into view, or set down somewhere else altogether: they stand here, and reach for nowhere
      if (fresh || Math.hypot(F.x - wx, F.z - wz) > 1.2 * unit) [F.x, F.z, F.a, F.step, F.ex, F.ez, F.ea] = [wx, wz, st.yaw, -1, 0, 0, 0];
      if (lock) {
        if (F.step < 0) {
          // it stays: the error is whatever the body has done since
          F.ex = F.x - wx;
          F.ez = F.z - wz;
          F.ea = turn(F.a - st.yaw);
          const far = Math.hypot(F.ex, F.ez) / unit;
          if (O.step < 0 && (far > 0.075 || Math.abs(F.ea) > 0.42) || far > 0.24) {
            F.step = 0;
            [F.fx, F.fz, F.fa] = [F.ex, F.ez, F.ea];
          }
        }
        if (F.step >= 0) {
          F.step += dt / 0.27;
          const t = ease(F.step), over = 1 - t;
          F.ex = F.fx * over;
          F.ez = F.fz * over;
          F.ea = F.fa * over;
          lift = 0.05 * Math.sin(Math.PI * clamp(F.step, 0, 1));
          if (F.step >= 1) F.step = -1;
        }
      } else {
        const g = Math.exp(-dt * 13);
        F.ex *= g;
        F.ez *= g;
        F.ea *= g;
        F.step = -1;
      }
      F.x = wx + F.ex;
      F.z = wz + F.ez;
      F.a = st.yaw + F.ea;
      const ax = (F.ex * c - F.ez * s) / unit, az = (F.ex * s + F.ez * c) / unit;
      P[a]! += ax * m;
      P[a + 1]! += lift;
      P[a + 2]! += az;
      P[a + 3]! += lift * 4;
      P[a + 4]! += F.ea * m;
      rise[i] = st.ground ? clamp((st.ground(F.x, F.z) - st.y) / st.size, -0.16, 0.16) : 0;
      // stepping, the weight goes to the other foot
      if (lift) P[0]! -= m * lift * 0.35;
    }
    // into the hill
    const tilt = st.ground ? (st.ground(st.x + s * 0.16, st.z + c * 0.16) - st.ground(st.x - s * 0.16, st.z - c * 0.16)) / 0.32 : 0;
    this.slope += (clamp(tilt, -0.7, 0.7) - this.slope) * (1 - Math.exp(-dt * 6));
    P[AT.hipP!]! += this.slope * 0.2 * (lock ? 0.3 : 1);
    P[AT.spiP!]! += this.slope * 0.1 * (lock ? 0.3 : 1);
    // leaning into a turn
    if (!lock) P[AT.roll!]! += clamp(this.spin * 0.022, -0.09, 0.09) * clamp(this.pace, 0, 2);
  }

  /** What hangs loose trails behind, swings past and settles. */
  private sway(dt: number, st: Stand, unit: number): void {
    const s = Math.sin(st.yaw), c = Math.cos(st.yaw), hip = this.bones.p[0]!, head = this.bones.p[this.rig.b.tail!]!, L = this.loose, h = Math.min(dt, 0.05);
    const place = (p: Vector3) => v.set(st.x + (p.x * c + p.z * s) * st.size, st.y + p.y * st.size, st.z + (p.z * c - p.x * s) * st.size);
    if (hip.y > 0) {
      this.hem.swing(place(hip), 0.26 * unit, h, 4.2, 5.5);
      let dx = this.hem.at.x - v.x, dz = this.hem.at.z - v.z;
      const ahead = clamp((dx * s + dz * c) / (0.26 * unit), -0.7, 0.7), flare = Math.min(0.35, this.spin * this.spin * 0.012);
      for (let i = 0; i < 2; i++) {
        // each side also trails its own leg
        const z = P[i ? AT.fzR! : AT.fzL!]!, kick = dt > 0 ? clamp((z - this.legWas[i]!) / dt, -3, 3) : 0;
        this.legWas[i] = z;
        const follow = 1 - Math.exp(-dt * 12);
        L.skirt[i * 2]! += (ahead * 0.8 - kick * 0.05 + flare - L.skirt[i * 2]!) * follow;
        L.skirt[i * 2 + 1]! += (-ahead * 0.8 + kick * 0.05 + flare - L.skirt[i * 2 + 1]!) * follow;
      }
      this.hair.swing(place(head), 0.17 * unit, h, 3.4, 5.5);
      dx = this.hair.at.x - v.x;
      dz = this.hair.at.z - v.z;
      L.tail[0] = clamp((dx * s + dz * c) / (0.17 * unit), -0.8, 0.45);
      L.tail[1] = clamp((dx * c - dz * s) / (0.17 * unit), -0.7, 0.7);
    }
  }
}
