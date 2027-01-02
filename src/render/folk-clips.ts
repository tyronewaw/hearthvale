/**
 * What the villagers do, as movement. Every act is a loop (`u` runs 0..1) that fills in a pose (folk-rig.ts):
 * weight settles before a limb moves, big joints lead and small ones trail, and nothing in a person is ever
 * quite still or quite in time with the rest. Written by hand; none of it is recorded or copied.
 */
import { AT, KEYS, PARAMS } from './folk-rig';

export type ClipId =
  | 'stand' | 'idle' | 'idleB' | 'hips' | 'talk' | 'listen' | 'laugh' | 'lean' | 'walk' | 'haul' | 'tote' | 'staff' | 'cradle' | 'rock' | 'sit' | 'warm' | 'till' | 'sow' | 'chop' | 'hammer' | 'fish'
  | 'pray' | 'kneel' | 'bow' | 'wave' | 'cheer' | 'clap' | 'danceA' | 'danceB' | 'danceC' | 'court' | 'hug' | 'mourn' | 'last' | 'held' | 'fly' | 'swim' | 'dazed' | 'awe' | 'cower' | 'skip' | 'lug' | 'beg' | 'hungry' | 'spent' | 'reap' | 'vigil' | 'vigilB' | 'bowB' | 'glad' | 'creep' | 'soak' | 'wade' | 'show' | 'torch' | 'fill' | 'bar' | 'fist' | 'punt' | 'lookout';

/** The one moving: how fast (body heights a second), and what kind of body. */
export interface Mover { v: number; kid: number; old: number; fem: number;
  /** -1..1: what sets this one's prayer apart from the next one's (only close by, where each is worked out afresh). */
  own?: number }

interface Clip {
  /** Seconds a loop takes (walks go by the distance covered instead). */
  len: number;
  /** Seconds to flow into it from whatever came before. */
  ease: number;
  pose(p: Pose, u: number, m: Mover): void;
}

const TAU = Math.PI * 2;
const sin = (u: number): number => Math.sin(u * TAU), cos = (u: number): number => Math.cos(u * TAU);
const pos = (x: number): number => (x > 0 ? x : 0);
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const ease = (x: number): number => { const t = x < 0 ? 0 : x > 1 ? 1 : x; return t * t * (3 - 2 * t); };
const wrap = (u: number): number => u - Math.floor(u);

/** A smooth loop through [time, value] pairs that never overshoots them. */
function track(...k: [number, number][]): (u: number) => number {
  const n = k.length, t = k.map((x) => x[0]), v = k.map((x) => x[1]), s: number[] = [], h: number[] = [], m: number[] = [];
  for (let i = 0; i < n; i++) {
    h[i] = i < n - 1 ? t[i + 1]! - t[i]! : 1 + t[0]! - t[i]!;
    s[i] = (v[(i + 1) % n]! - v[i]!) / h[i]!;
  }
  for (let i = 0; i < n; i++) {
    const a = s[(i + n - 1) % n]!, b = s[i]!, p = h[(i + n - 1) % n]!, q = h[i]!;
    m[i] = a * b <= 0 ? 0 : (3 * (p + q)) / ((2 * q + p) / a + (q + 2 * p) / b);
  }
  return (u) => {
    let x = wrap(u);
    if (x < t[0]!) x += 1;
    let i = n - 1;
    while (i > 0 && t[i]! > x) i--;
    const w = h[i]!, r = (x - t[i]!) / w, r2 = r * r, r3 = r2 * r, j = (i + 1) % n;
    return v[i]! * (2 * r3 - 3 * r2 + 1) + m[i]! * w * (r3 - 2 * r2 + r) + v[j]! * (3 * r2 - 2 * r3) + m[j]! * w * (r3 - r2);
  };
}

type S = 'L' | 'R';
const PART = { hips: AT.hipP!, spine: AT.spiP!, chest: AT.cheP!, neck: AT.necP!, head: AT.heaP! } as const;
const ARM = { L: AT.afL!, R: AT.afR! }, REACH = { L: AT.rwL!, R: AT.rwR! }, FOOT = { L: AT.fxL!, R: AT.fxR! };
/** The foot (a man's): the ankle's height over the ball and the sole, and how far behind it the heel, how far ahead the ball. */
const BALL_Y = 0.043, BALL_Z = 0.088, HEEL_Y = 0.049, HEEL_Z = 0.045;

/** A pose being put together. */
export class Pose {
  readonly a = new Float32Array(PARAMS);
  set(k: string, v: number): this {
    this.a[AT[k]!] = v;
    return this;
  }
  add(k: string, v: number): this {
    this.a[AT[k]!]! += v;
    return this;
  }
  /** Shift of the hips from standing: left, up, ahead. */
  at(x: number, y: number, z = 0): this {
    this.a[0] = x; this.a[1] = y; this.a[2] = z;
    return this;
  }
  /** Lean forward, turn left, tilt right. */
  turn(part: keyof typeof PART, p: number, y = 0, r = 0): this {
    const i = PART[part];
    this.a[i] = p; this.a[i + 1] = y; this.a[i + 2] = r;
    return this;
  }
  /** Swing forward, lift out, bend the elbow; then turn in, palm, wrist, thumbwards. */
  arm(s: S, f: number, o: number, b: number, t = 0, palm = 0.1, wrist = 0.05, dev = 0): this {
    const i = ARM[s], a = this.a;
    a[i] = f; a[i + 1] = o; a[i + 2] = t; a[i + 3] = b; a[i + 4] = palm; a[i + 5] = wrist; a[i + 6] = dev;
    return this;
  }
  fingers(s: S, curl: number, thumb = curl * 0.6): this {
    this.a[ARM[s] + 7] = curl;
    this.a[ARM[s] + 8] = thumb;
    return this;
  }
  shoulder(s: S, up: number, ahead = 0): this {
    this.a[ARM[s] + 9] = up;
    this.a[ARM[s] + 10] = ahead;
    return this;
  }
  /** Put a hand somewhere: out to its side, up and ahead from between the shoulders, in arm lengths. */
  reach(s: S, x: number, y: number, z: number, w = 1): this {
    const i = REACH[s], a = this.a;
    a[i] = w; a[i + 1] = x; a[i + 2] = y; a[i + 3] = z;
    return this;
  }
  /** One foot: ankle's shift out, up and ahead from standing, toes down, turned out, knee out, toes kept flat. */
  foot(s: S, x: number, y: number, z: number, p = 0, o = 0.12, k = 0, flat = 0): this {
    const i = FOOT[s], a = this.a;
    a[i] = x; a[i + 1] = y; a[i + 2] = z; a[i + 3] = p; a[i + 4] = o; a[i + 5] = k; a[i + 6] = flat;
    return this;
  }
  /** A foot on the ground at (x, z), rolled up onto its ball (tilt > 0) or back on its heel (< 0). */
  plant(s: S, x: number, z: number, tilt = 0, o = 0.12, k = 0): this {
    const c = Math.cos(tilt), n = Math.sin(tilt);
    if (tilt >= 0) return this.foot(s, x, BALL_Y * (c - 1) + BALL_Z * n, z + BALL_Y * n + BALL_Z * (1 - c), tilt, o, k, 1);
    return this.foot(s, x, HEEL_Y * (c - 1) - HEEL_Z * n, z + HEEL_Y * n - HEEL_Z * (1 - c), tilt, o, k, 0);
  }
  /** The tool's way (from the fist to its business end), and the left hand's place on its handle. */
  tool(x: number, y: number, z: number, left?: number): this {
    this.set('tw', 1).set('tx', x).set('ty', y).set('tz', z);
    if (left !== undefined) this.set('lw', 1).set('ld', left);
    return this;
  }
  /** The long tool stands on the ground, or is lifted off it by `h`. */
  stood(h = 0): this {
    return this.set('tg', 1).set('th', h);
  }
  face(smile: number, jaw = 0, brow = 0, frown = 0, blink = 0): this {
    return this.set('smile', smile).set('jaw', jaw).set('brow', brow).set('frown', frown).set('blink', blink);
  }
}

/** Standing easy: the shape everything else starts from. */
function easy(p: Pose, m: Mover): void {
  p.a.fill(0);
  const wide = 0.004 + 0.006 * m.old, o = 0.15 - 0.04 * m.fem;
  p.set('hang', 0.75);
  for (const s of ['L', 'R'] as const) p.arm(s, 0.05, o, 0.3 + 0.12 * m.old, 0.12, 0.2, 0.1).fingers(s, 0.42, 0.25).plant(s, wide, 0, 0, 0.14 + 0.06 * (s === 'L' ? 1 : -1) * (1 - m.old));
  p.turn('hips', 0.02).turn('spine', -0.01 + 0.10 * m.old).turn('chest', 0.03 + 0.16 * m.old).turn('neck', 0.04 + 0.06 * m.old).turn('head', -0.05 - 0.2 * m.old);
  p.at(0, -0.006 - 0.008 * m.old, -0.01 * m.old);
}

/** Breath: the chest fills and the shoulders ride up on it. */
function breathe(p: Pose, u: number, deep = 1): void {
  const b = 0.5 - 0.5 * cos(u), c = 0.5 - 0.5 * cos(u - 0.06);
  p.add('cheP', -0.022 * b * deep).add('spiP', -0.008 * b * deep).add('necP', 0.016 * c * deep);
  p.add('auL', 0.03 * c * deep).add('auR', 0.03 * c * deep).add('aoL', 0.012 * b * deep).add('aoR', 0.012 * b * deep);
}

/** Weight over one leg: +1 left, −1 right. The other knee eases, the hip on that side drops, the shoulders tilt back the other way. */
function weigh(p: Pose, w: number): void {
  p.add('x', 0.03 * w).add('y', -0.007 * Math.abs(w)).add('hipR', 0.085 * w).add('spiR', -0.05 * w).add('cheR', -0.055 * w).add('necR', 0.03 * w).add('heaR', 0.025 * w).add('hipY', -0.06 * w);
  const l = w > 0 ? 'R' : 'L', a = Math.abs(w);
  p.add('fz' + l, 0.028 * a).add('fx' + l, 0.012 * a).add('fk' + l, 0.22 * a);
}

/** Feet and hips of walking and running, from the ground covered (`u`, 0 = the left heel lands). Speeds in body heights a second. */
export function strideAt(v: number, m: Mover): number {
  const walk = (0.60 + 0.26 * v) * (1 - 0.2 * m.old), run = 0.48 + 0.48 * v;
  return mix(walk, run, runs(v, m)) * (1 + 0.04 * m.kid);
}
const runs = (v: number, m: Mover): number => ease((v - (1.45 - 0.15 * m.kid)) / 0.45) * (1 - m.old);
const SWING_W = track([0, 0.72], [0.34, 0.5], [0.62, -0.12], [0.86, -0.34], [0.999, -0.3]);

function legs(p: Pose, u: number, m: Mover, lift = 1, drop = 0): number {
  const v = Math.max(0.35, m.v), r = runs(v, m), S = strideAt(v, m), beta = mix(0.62 - 0.02 * v, 0.36, r), reach = (S * beta) / 2, aft = -0.26 * reach + 0.012 * r, off = mix(0.64 + 0.16 * v, 1.0, r) * (1 - 0.35 * m.old), on = mix(-0.3, 0.06, r) * (1 - 0.45 * m.old);
  // the foot lands not far ahead of the hips and leaves the ground well behind them
  for (const [s, o] of [['L', 0], ['R', 0.5]] as const) {
    const f = wrap(u + o), narrow = -0.018 - 0.02 * r + 0.012 * m.old;
    if (f < beta) {
      const t = f / beta, tilt = t < 0.2 ? on * (1 - ease(t / 0.2)) : off * Math.pow(pos((t - 0.45) / 0.55), 1.8);
      p.plant(s, narrow, reach * (1 - 2 * t) + aft, tilt, 0.1 + 0.08 * m.old);
    } else {
      const t = (f - beta) / (1 - beta);
      p.plant(s, narrow, -reach + aft, off);
      const i = FOOT[s], y0 = p.a[i + 1]!, z0 = p.a[i + 2]!;
      p.plant(s, narrow, reach + aft, on);
      const y1 = p.a[i + 1]!, z1 = p.a[i + 2]!, w = S * (1 - beta), t2 = t * t, t3 = t2 * t;
      // the foot is thrown forward, then brakes and is drawn back a touch to meet the ground at its speed
      const z = z0 * (2 * t3 - 3 * t2 + 1) - 0.12 * w * (t3 - 2 * t2 + t) + z1 * (3 * t2 - 2 * t3) - 0.75 * w * (t3 - t2);
      const high = (mix(0.045, 0.15 + 0.03 * v, r) * lift * (1 - 0.35 * m.old)) * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.78)), 1.35);
      const tilt = SWING_W(t * 0.999) * (off / 0.72) * (1 - ease((t - 0.55) / 0.45)) + (on - 0.03) * ease((t - 0.35) / 0.5);
      p.foot(s, narrow - 0.008 * Math.sin(Math.PI * t), mix(y0, y1, ease(t)) + high, z, tilt, 0.1 + 0.08 * m.old, 0, 0.35 * (1 - t));
    }
  }
  const bobW = (0.004 + 0.012 * v) * cos(2 * (u - 0.31)), bobR = (0.026 + 0.004 * v) * cos(2 * (u - 0.45));
  p.at((0.021 - 0.012 * r + 0.008 * m.old) * sin(u - 0.03), -0.014 - 0.012 * v * (1 - r) - 0.035 * r - drop + mix(bobW, bobR, r) * (1 - 0.4 * m.old), 0.004 * sin(2 * u + 0.1));
  return r;
}

interface Style { lift?: number; drop?: number; lean?: number; sway?: number; arms?: number; turn?: number }
/** Walking, jogging and running by pace; `st` bends it to what's carried and who carries it. */
function walk(p: Pose, u: number, m: Mover, st: Style = {}): number {
  easy(p, m);
  const v = Math.max(0.35, m.v), r = legs(p, u, m, st.lift, st.drop), sway = st.sway ?? 1, tw = st.turn ?? 1, k = 0.75 + 0.25 * Math.min(1.4, v);
  const hy = -(0.13 + 0.05 * r) * cos(u - 0.02) * tw, hr = (0.07 + 0.045 * m.fem) * sin(u + 0.03) * sway * (1 - 0.4 * r), cy = (0.27 + 0.1 * r) * cos(u - 0.05) * tw * k;
  const lean = (st.lean ?? 0) + 0.02 + 0.03 * v + 0.10 * r;
  p.turn('hips', lean * 0.55 + 0.02 * cos(2 * u + 0.1), hy, hr);
  p.turn('spine', lean * 0.3 + 0.09 * m.old, cy * 0.45, -hr * 0.55);
  p.turn('chest', lean * 0.25 + 0.03 + 0.16 * m.old + 0.022 * cos(2 * u + 0.02), cy * 0.55, -hr * 0.75 + 0.015 * sin(u - 0.1));
  // the head rides level and looks where it's going, a beat behind the shoulders
  p.turn('neck', 0.03 + 0.05 * m.old - lean * 0.25, -(hy + cy) * 0.45, hr * 0.15).turn('head', -0.04 - 0.2 * m.old - lean * 0.45 - 0.028 * cos(2 * u - 0.07), -(hy + cy) * 0.45 + 0.02 * sin(u), hr * 0.12);
  const A = (0.24 + 0.2 * v * (1 - r) + 0.42 * r) * (st.arms ?? 1) * (1 - 0.35 * m.old) * (1 + 0.2 * m.kid);
  for (const [s, o] of [['L', 0.5], ['R', 0]] as const) {
    const f = cos(u + o - 0.045), late = cos(u + o - 0.11), last = cos(u + o - 0.17);
    p.arm(s, 0.06 + A * (f * 0.95 + 0.12 * f * f) - 0.12 * r, 0.14 + 0.07 * m.fem * (1 - m.kid) + 0.05 * r + 0.4 * m.old * m.fem, mix(0.32 + 0.24 * A + 0.55 * A * late, 1.5 + 0.35 * late, r) + 0.1 * m.old, 0.14 + 0.25 * r + 0.16 * A * pos(late), 0.25 - 0.1 * r, 0.08 - 0.22 * A * last * (1 - r));
    p.fingers(s, mix(0.45, 1.15, r), mix(0.25, 0.8, r));
    p.shoulder(s, 0.015 * cos(2 * u) + 0.05 * r, 0.12 * A * f);
  }
  p.set('hang', 0.6 - 0.3 * r);
  return r;
}

const SPENT_UP = track([0, 0], [0.22, 0.05], [0.34, 1], [0.6, 0.9], [0.74, 0]), SPENT_SIGH = track([0.6, 0], [0.68, 1], [0.8, 0]);
const BEG_H = track([0, 0.25], [0.12, 0.95], [0.3, 1], [0.44, 0.86], [0.6, 0.35], [0.7, 0.16], [0.86, 0.12]), BEG_T = track([0, 0], [0.16, 0], [0.24, 1], [0.36, 0.7], [0.46, 0], [0.9, 0]);
const HUN_OVER = track([0, 0], [0.16, 0], [0.25, 1], [0.42, 1], [0.52, 0], [0.9, 0]), HUN_SHAKE = track([0, 0], [0.23, 0], [0.28, 1], [0.37, 0.8], [0.42, 0], [0.9, 0]), HUN_BELLY = track([0, 0], [0.55, 0], [0.64, 1], [0.86, 1], [0.95, 0]);
const SHOW_H = track([0, 0], [0.1, 0.02], [0.27, 1], [0.44, 0.94], [0.58, 1], [0.74, 0], [0.95, 0]), SHOW_K = track([0, 0], [0.7, 0], [0.82, 1], [0.92, 1]);
const PUNT = track([0, 0], [0.1, 0.05], [0.6, 1], [0.7, 0.95], [0.96, 0]), FILL = track([0, 0], [0.18, 0.05], [0.55, 1], [0.72, 0.95], [0.95, 0.02]), FIST_H = track([0, 0.1], [0.14, 1], [0.66, 0.95], [0.82, 0.05]);
const REAP_C = track([0, 0], [0.12, 0.02], [0.4, 1], [0.6, 0.92], [0.85, 0.05]), REAP_G = track([0, 0.1], [0.14, 1], [0.62, 1], [0.74, 0]), REAP_L = track([0, 0], [0.4, 0], [0.62, 1], [0.72, 0.95], [0.92, 0]);

const CLIPS: Record<ClipId, Clip> = {
  stand: { len: 4, ease: 0.4, pose: (p, u, m) => { easy(p, m); breathe(p, u); } },
  // weight from one leg to the other, a look about, a breath
  idle: {
    len: 11, ease: 0.45, pose: (p, u, m) => {
      easy(p, m);
      const w = IDLE_W(u);
      weigh(p, w);
      breathe(p, u * 3);
      const look = IDLE_LOOK(u), late = IDLE_LOOK(u - 0.012);
      p.add('necY', 0.4 * late).add('heaY', 0.6 * look).add('cheY', 0.16 * late).add('heaP', IDLE_NOD(u)).set('eyeX', 0.5 * (look - late) * 8);
      p.add('afL', 0.03 * sin(u * 3 + 0.2) - 0.04 * w).add('afR', 0.03 * sin(u * 3 + 0.6) + 0.04 * w).add('abL', 0.05 * w).add('awL', 0.05 * sin(u * 4));
    },
  },
  // shifting about, scratching an ear, rubbing the neck
  idleB: {
    len: 9, ease: 0.45, pose: (p, u, m) => {
      easy(p, m);
      const w = 0.8 * sin(u - 0.1) * 0.5 - 0.5, h = SCRATCH(u), rub = h * sin(u * 26);
      weigh(p, w);
      breathe(p, u * 3);
      p.arm('R', mix(0.05, 1.5, h), mix(0.15, 0.55, h), mix(0.3, 2.35, h), mix(0.12, 0.5, h), mix(0.2, 0.9, h), 0.1 + 0.2 * rub).reach('R', 0.27, 0.46 + 0.02 * rub, 0.05, 0.92 * h).fingers('R', 0.5 + 0.25 * rub, 0.3);
      p.add('heaR', 0.16 * h).add('heaP', 0.06 * h).add('necY', -0.12 * h + 0.35 * LOOK_B(u)).add('heaY', 0.4 * LOOK_B(u)).add('cheR', 0.04 * h).add('blink', 0.35 * h);
    },
  },
  hips: {
    len: 7, ease: 0.45, pose: (p, u, m) => {
      easy(p, m);
      weigh(p, 0.85 + 0.15 * sin(u));
      breathe(p, u * 2, 1.2);
      p.turn('chest', -0.03, 0.08 * sin(u), -0.05).add('necY', 0.35 * LOOK_B(u)).add('heaY', 0.45 * LOOK_B(u + 0.01));
      for (const s of ['L', 'R'] as const) p.arm(s, -0.25, 0.85, 1.6, 0.5, 1.2, -0.6).reach(s, 0.44, -0.66, 0.06).fingers(s, 0.9, 0.1).shoulder(s, 0.04, -0.1);
      p.set('hang', 0);
    },
  },
  // telling a story: the hands beat time, open and turn over
  talk: {
    len: 5.2, ease: 0.4, pose: (p, u, m) => {
      easy(p, m);
      weigh(p, 0.7 * sin(u * 0.5 + 0.1) * 0.8);
      breathe(p, u * 2);
      const a = TALK_A(u), b = TALK_B(u), n = 0.05 * sin(u * 7) * TALK_A(u - 0.02);
      p.turn('chest', 0.03 + 0.035 * a, 0.1 * (b - a), 0.03 * (a - b)).add('heaP', n + 0.03).add('heaY', 0.1 * sin(u)).add('heaR', 0.07 * sin(u * 2 + 0.2));
      p.arm('R', 0.15 + 0.4 * a, 0.2 + 0.18 * a, 0.45 + 1.05 * a + 0.12 * sin(u * 5) * a, 0.2 - 0.35 * a, 0.2 - 1.1 * a, -0.25 * a + 0.2 * sin(u * 5 - 0.1) * a).fingers('R', 0.5 - 0.35 * a);
      p.arm('L', 0.12 + 0.42 * b, 0.2 + 0.12 * b, 0.45 + 1.0 * b + 0.1 * sin(u * 4) * b, 0.2 - 0.3 * b, 0.2 - 1.1 * b, -0.2 * b + 0.18 * sin(u * 4 - 0.1) * b).fingers('L', 0.5 - 0.3 * b);
      const say = pos(sin(u * 11) * 0.6 + sin(u * 17 + 0.3) * 0.5) * ease(sin(u) * 3 + 2.2);
      p.face(0.35 + 0.25 * sin(u), 0.42 * say, 0.35 * a);
      p.set('hang', 0.4);
    },
  },
  listen: {
    len: 6, ease: 0.45, pose: (p, u, m) => {
      easy(p, m);
      weigh(p, -0.85);
      breathe(p, u * 2);
      const nod = LISTEN(u);
      p.add('heaP', 0.05 + 0.13 * nod).add('heaR', 0.1 + 0.03 * sin(u)).add('necP', 0.03 * nod);
      // one arm across, the other hand at the chin
      p.arm('L', 0.45, 0.12, 1.5, 0.9, 0.7).reach('L', -0.22, -0.52, 0.42).fingers('L', 0.7);
      p.arm('R', 0.6, 0.12, 2.1, 0.35, -0.3, 0.2).reach('R', 0.1, 0.16, 0.46).fingers('R', 0.95, 0.2);
      p.face(0.3 + 0.35 * nod, 0, 0.25 * nod).set('hang', 0.2);
    },
  },
  laugh: {
    len: 2.6, ease: 0.3, pose: (p, u, m) => {
      easy(p, m);
      const h = LAUGH(u), j = h * sin(u * 9);
      p.at(0, -0.012 - 0.008 * pos(j), -0.01).turn('hips', 0.06 * h).turn('spine', -0.1 * h + 0.03 * j).turn('chest', -0.12 * h + 0.05 * j).turn('neck', -0.08 * h).turn('head', -0.3 * h + 0.05 * j, 0.06 * sin(u));
      p.arm('R', 0.6, 0.2, 1.7, 0.7, 0.6).reach('R', -0.05, -0.46, 0.46).fingers('R', 0.3).arm('L', 0.2, 0.3 + 0.1 * h, 0.7 + 0.2 * h + 0.1 * j, 0, -0.3).shoulder('L', 0.05 * pos(j)).shoulder('R', 0.05 * pos(j));
      p.face(1, 0.35 + 0.4 * h * (0.6 + 0.4 * sin(u * 9)), 0.3, 0, 0.55 * h);
    },
  },
  // standing about with the tools of the trade: its foot on the ground, a hand resting on it
  lean: {
    len: 9, ease: 0.45, pose: (p, u, m) => {
      easy(p, m);
      weigh(p, 0.9);
      breathe(p, u * 2.999999);
      const l = LOOK_B(u);
      p.add('necY', 0.35 * l).add('heaY', 0.5 * LOOK_B(u + 0.008)).add('cheY', 0.1 * l);
      p.arm('R', 0.5, 0.25, 1.3, 0).reach('R', 0.7, -0.34, 0.5).fingers('R', 1.35, 1).tool(0.07, 1, 0.03).stood();
      p.arm('L', -0.25, 0.8, 1.6, 0.5, 1.2, -0.6).reach('L', 0.44, -0.66, 0.06).fingers('L', 0.9, 0.1);
      p.set('hang', 0);
    },
  },
  walk: { len: 1, ease: 0.28, pose: (p, u, m) => void walk(p, u, m) },
  // the walk of somebody who is glad of their god: tall, loose in the arms, a little spring in it, the face turned up to the sun
  glad: {
    len: 1, ease: 0.4, pose: (p, u, m) => {
      walk(p, u, m, { arms: 1.3, sway: 1.3, lift: 1.1, lean: -0.04 });
      p.add('y', 0.006 * cos(2 * u + 0.3)).add('cheP', -0.05).add('necP', -0.05).add('heaP', -0.1).add('heaR', 0.05 * sin(u - 0.1)).add('aoL', 0.07).add('aoR', 0.07);
      p.face(0.85, 0.08, 0.35);
    },
  },
  // and of somebody in dread: bent over, shoulders up, hands held tight to the chest, a look over one side and then the other
  creep: {
    len: 1, ease: 0.45, pose: (p, u, m) => {
      walk(p, u, m, { arms: 0.3, sway: 0.6, turn: 0.5, lift: 0.8, drop: 0.02, lean: 0.12 });
      const b = 0.012 * cos(2 * u + 0.1);
      p.add('spiP', 0.10).add('cheP', 0.2 * (1 - 0.5 * m.old)).add('necP', 0.1).add('heaP', -0.02).add('heaY', 0.12 * sin(u)).shoulder('L', 0.2, 0.2).shoulder('R', 0.2, 0.2);
      p.arm('L', 0.35, 0.02, 2.1, 0.15, 0.4).reach('L', 0.06, -0.23 + b, 0.34).arm('R', 0.35, 0.02, 2.0, 0.15, 0.4).reach('R', 0.07, -0.33 + b, 0.33).fingers('L', 1.1, 0.5).fingers('R', 1.1, 0.5);
      p.face(-0.9, 0, 0.5, 0.6);
    },
  },
  skip: {
    len: 1, ease: 0.25, pose: (p, u, m) => {
      walk(p, u, { ...m, v: Math.max(m.v, 1.7) }, { arms: 1.25, lift: 1.25, sway: 1.4 });
      p.add('y', 0.03 * Math.abs(sin(u + 0.1))).add('heaR', 0.1 * sin(u)).face(0.8, 0.2);
    },
  },
  // timber on the right shoulder, one hand steadying it
  haul: {
    len: 1, ease: 0.35, pose: (p, u, m) => {
      walk(p, u, { ...m, v: Math.min(m.v, 1.6) }, { lean: 0.1, drop: 0.012, turn: 0.55, sway: 1.15, arms: 0.8 });
      p.add('cheR', -0.09).add('spiR', -0.05).add('heaR', 0.10).add('necR', 0.07).shoulder('R', 0.12);
      p.arm('R', 1.4, 0.6, 2.1, 0, -0.35).reach('R', 0.47, 0.3, 0.59).fingers('R', 0.8, 0.3).face(0, 0.08, 0, 0.3);
    },
  },
  // hoe, axe or mallet over the shoulder
  tote: {
    len: 1, ease: 0.35, pose: (p, u, m) => {
      walk(p, u, m, { turn: 0.8 });
      const b = 0.02 * cos(2 * u + 0.1);
      p.arm('R', 0.7, 0, 2.0, 0.1).reach('R', 0.27 + 0.04 * m.old, 0.1 + b, 0.2).fingers('R', 1.4, 1).tool(-0.22, 0.45 + b * 2, -0.92);
    },
  },
  // a staff or rod for a third leg: it swings ahead, is set down, and is passed
  staff: {
    len: 1, ease: 0.35, pose: (p, u, m) => {
      walk(p, u, m, { turn: 0.75 });
      const f = cos(u - 0.04), lift = pos(sin(u + 0.55));
      p.arm('R', 0.6, 0.25, 1.2, 0).reach('R', 0.62, -0.42 + 0.09 * lift, 0.5 + 0.2 * f).fingers('R', 1.4, 1).tool(-0.05, 1, -0.2 * f + 0.02).stood(0.024 * lift);
    },
  },
  // by torchlight, bent a little and looking about: the torch well up and out to the side, its arm giving with each step
  torch: {
    len: 1, ease: 0.4, pose: (p, u, m) => {
      walk(p, u, m, { turn: 0.7, lean: 0.05 });
      const f = cos(u - 0.06), b = cos(2 * u + 0.15), look = sin(u * 0.25);
      p.turn('chest', 0.10, 0.12 * f - 0.06).add('necY', 0.18 * look).add('heaY', 0.28 * sin(u * 0.25 - 0.02)).add('heaP', -0.05);
      p.arm('R', 1.2, 0.55, 1.5, 0).reach('R', 0.60 + 0.02 * f, 0.36 + 0.022 * b, 0.40 + 0.05 * f).fingers('R', 1.4, 1).shoulder('R', 0.12, 0.04).tool(-0.34 + 0.03 * f, 1, 0.16 - 0.06 * f);
      p.face(-0.75, 0.05, 0, 0.55);
    },
  },
  // down by the piles, an arm round the basket and the other hand raking things into it
  fill: {
    len: 1.15, ease: 0.35, pose: (p, u, m) => {
      easy(p, m);
      const r = FILL(u), late = FILL(u - 0.05), up = pos(sin(u * 2)) * 0.5, glance = pos(sin(u * 0.25)) ** 6;
      p.at(-0.01 + 0.03 * r, -0.155 + 0.025 * r, -0.05).turn('hips', 0.52 - 0.10 * r, -0.12 + 0.2 * late).turn('spine', 0.28 - 0.06 * r, -0.06 + 0.1 * late).turn('chest', 0.24, -0.14 + 0.3 * late, 0.04).turn('neck', -0.05, 0.3 * glance).turn('head', 0.02 - 0.25 * glance, 0.1 * late + 0.5 * glance);
      p.plant('L', 0.035, 0.11, 0, 0.3, 0.28).plant('R', 0.035, -0.13, 0.45, 0.34, 0.2);
      basket(p, 0.5, 0, 0, 0.15);
      p.reach('R', 0.34, -0.66 + 0.012 * up, 0.44);
      p.arm('L', 1.1, 0.3, 0.6, 0.2, 0.6).reach('L', mix(0.18, -0.16, r), mix(-0.98, -0.50, r) + 0.12 * up, mix(0.86, 0.60, r)).fingers('L', mix(0.25, 1.1, FILL(u + 0.12)), 0.5);
      p.face(-0.55, 0.08, 0, 0.6);
    },
  },
  // holding the light for the others, and an eye on the houses round about
  lookout: {
    len: 5.2, ease: 0.45, pose: (p, u, m) => {
      easy(p, m);
      const turn = (a: number): number => Math.tanh(sin(a) * 2), look = turn(u), low = pos(sin(u * 2 + 0.6)) ** 2;
      breathe(p, u * 3, 1.3);
      weigh(p, 0.5 * sin(u - 0.1));
      p.add('cheY', 0.14 * look).add('necY', 0.24 * look).add('heaY', 0.42 * turn(u + 0.03)).add('spiP', 0.06 + 0.05 * low).add('heaP', -0.04);
      p.plant('L', 0.03, 0.06, 0, 0.3, 0.15).plant('R', 0.03, -0.05, 0, 0.35, 0.15);
      p.arm('R', 1.5, 0.6, 1.3, 0).reach('R', 0.58, 0.42 + 0.012 * sin(u * 3), 0.36).fingers('R', 1.4, 1).shoulder('R', 0.16, 0.04).tool(-0.30 + 0.03 * sin(u * 2), 1, 0.10);
      // (and a wave at them to hurry up)
      p.arm('L', 0.5, 0.45, 1.2, 0.2, 0.5).reach('L', 0.34, -0.34 + 0.13 * low * sin(u * 12), 0.42).fingers('L', 0.35, 0.2);
      p.face(-0.7, 0.05, 0, 0.7);
    },
  },
  // shoulder to shoulder in the way: feet wide, arms out, no further
  bar: {
    len: 4.6, ease: 0.45, pose: (p, u, m) => {
      easy(p, m);
      const s = sin(u), l = sin(u - 0.06), push = pos(sin(u * 2 + 0.2));
      breathe(p, u * 3, 1.5);
      p.at(0.022 * s, -0.060 - 0.008 * push, 0.02).turn('hips', 0.10, 0.05 * s).turn('spine', 0.05, -0.05 * l).turn('chest', 0.03 - 0.04 * push, -0.08 * l, 0.03 * l).turn('neck', -0.02).turn('head', -0.03 + 0.05 * push, 0.12 * sin(u - 0.12));
      p.plant('L', 0.062, 0.05, 0, 0.3, 0.2).plant('R', 0.062, -0.03, 0, 0.34, 0.2);
      for (const [q, o] of [['L', 0], ['R', 0.37]] as const) p.arm(q, 0.45, 1.28 + 0.05 * sin(u + o), 0.34 + 0.05 * sin(u * 2 + o), 0.05, 0.9, -0.85).reach(q, 0.70, -0.16 + 0.03 * sin(u + o), 0.42 + 0.05 * push).fingers(q, 0.02, -0.1).shoulder(q, 0.07, 0.03);
      p.set('hang', 0).face(-0.8, 0.10 * push, 0.2, 0.8);
    },
  },
  // what they think of you, shaken at the sky
  fist: {
    len: 2.7, ease: 0.35, pose: (p, u, m) => {
      easy(p, m);
      const h = FIST_H(u), k = h * sin(u * 8) , shout = h * (0.5 + 0.5 * sin(u * 8 - 0.1));
      weigh(p, -0.55 + 0.35 * h);
      p.add('spiP', 0.03 - 0.09 * h).add('cheP', -0.07 * h).add('cheY', 0.18 * h).turn('neck', -0.10 * h, -0.06 * h).turn('head', -0.22 * h + 0.04 * k, -0.08 * h);
      p.plant('L', 0.03, 0.10 * h, 0, 0.2, 0.1);
      p.arm('R', mix(0.3, 2.3, h), 0.35, mix(0.8, 1.2, h), 0.1, 0.2).reach('R', mix(0.36, 0.34, h), mix(-0.78, 0.74, h) + 0.07 * k, mix(0.28, 0.44, h) + 0.05 * k).fingers('R', 1.5, 1.1).shoulder('R', 0.22 * h, 0.05 * h);
      p.arm('L', -0.25, 0.85, 1.6, 0.5, 1.2, -0.6).reach('L', 0.44, -0.66, 0.06).fingers('L', 1.2, 0.6);
      p.set('hang', 0).face(-0.7, 0.15 + 0.5 * shout, 0, 1);
    },
  },
  // over the water on a few logs, leaning on a pole
  punt: {
    len: 2.4, ease: 0.45, pose: (p, u, m) => {
      easy(p, m);
      const k = PUNT(u);
      p.at(0, -0.05 - 0.03 * k, 0.05 * k).turn('hips', 0.1 + 0.2 * k, -0.3).turn('spine', 0.06 + 0.12 * k, -0.1).turn('chest', 0.1 + 0.12 * k, -0.15).turn('neck', 0, 0.2).turn('head', -0.15, 0.3);
      p.plant('L', 0.02, 0.10, 0, 0.1, 0.1).plant('R', 0.03, -0.10, 0.25 * k, 0.4);
      p.arm('R', 1.0, 0.5, 1.2, 0.2).reach('R', 0.5, mix(0.1, -0.32, k), mix(0.62, 0.3, k)).fingers('R', 1.4, 1).tool(-0.12, 1, mix(-0.22, 0.42, k), 0.17).arm('L', 1.2, 0.3, 0.9, 0.3).fingers('L', 1.35, 1).set('hang', 0);
      p.face(0, 0.1 * k, 0, 0.3 * k);
    },
  },
  // a baby held close, the head bent to it
  cradle: {
    len: 1, ease: 0.45, pose: (p, u, m) => {
      walk(p, u, { ...m, v: Math.min(m.v, 1.15) }, { turn: 0.35, sway: 1.1 });
      hold(p, u);
      p.add('heaP', 0.16).add('necP', 0.06).add('heaY', 0.2).face(0.5);
    },
  },
  // a newborn held up to you: drawn out from the breast, lifted, a proud moment, and back against her cheek
  show: {
    len: 7, ease: 0.5, pose: (p, u, m) => {
      easy(p, m);
      breathe(p, u * 2);
      const h = SHOW_H(u), late = SHOW_H(u - 0.12), kiss = SHOW_K(u), sway = h * 0.035 * sin(u * 5);
      weigh(p, 0.55 * sin(u - 0.3));
      p.at(0.008 * sin(u), 0.016 * h - 0.01 * kiss, -0.012 * h).turn('hips', -0.03 * h).turn('spine', 0.05 - 0.13 * h + 0.05 * kiss).turn('chest', 0.05 - 0.12 * h + 0.08 * kiss, sway).turn('neck', 0.10 - 0.16 * late + 0.06 * kiss).turn('head', 0.24 - 0.44 * late + 0.06 * kiss, 0.05 * sin(u * 2) * late, 0.12 * kiss + 0.05 * sin(u - 0.3));
      p.plant('L', 0.014, 0.03 * h, 0, 0.16).plant('R', 0.014, -0.03 * h, 0.2 * h, 0.2);
      for (const s of ['L', 'R'] as const) {
        p.arm(s, 0.7 + 1.9 * h, 0.22 + 0.1 * h, 1.4 - 1.0 * h, 0.3, 0.9, 0.1).reach(s, 0.2, mix(mix(-0.46, -0.08, kiss), 0.92 + sway * 0.5, h), mix(mix(0.56, 0.5, kiss), 0.42, h)).fingers(s, 0.5, 0.35).shoulder(s, 0.16 * h, 0.05 * h);
      }
      p.set('lap', 1).set('lp', mix(-0.25, 0.12, h)).set('hang', 0).face(1, 0.1 * h, 0.35 * late, 0, 0.5 * (1 - late));
    },
  },
  // an empty basket carried in both hands, no weight in it at all
  lug: {
    len: 1, ease: 0.4, pose: (p, u, m) => {
      walk(p, u, { ...m, v: Math.min(m.v, 1.3) }, { turn: 0.4, sway: 0.9, lean: 0.03 });
      const b = 0.02 * cos(2 * u + 0.12);
      basket(p, 0.5, -0.66 + b, 0.72, 0.25 + 0.06 * sin(u));
      p.add('heaP', 0.12).add('necP', 0.05).face(-0.9, 0, 0.3, 0.55);
    },
  },
  // held up to their god, and a little higher, turned so the bare bottom shows; then arms tire and it sinks, and up it comes again
  beg: {
    len: 6.4, ease: 0.6, pose: (p, u, m) => {
      easy(p, m);
      breathe(p, u * 2);
      const h = BEG_H(u), late = BEG_H(u - 0.025), t = BEG_T(u), sag = 1 - h, k = 0.03 * t * sin(u * 26);
      weigh(p, 0.5 * sin(u - 0.1));
      p.at(0.01 * sin(u), -0.012 - 0.02 * sag, 0.02 * h).turn('hips', 0.02).turn('spine', 0.05 - 0.10 * h + 0.06 * m.old).turn('chest', 0.10 - 0.16 * h + 0.12 * m.old, 0.05 * sin(u)).turn('neck', 0.06 - 0.12 * late).turn('head', 0.14 - 0.42 * late, 0.04 * sin(u * 2), 0.05 * sin(u - 0.2));
      p.plant('L', 0.012, 0.05, 0, 0.16).plant('R', 0.014, -0.04, 0.12 * h, 0.2);
      basket(p, 0.5 + k, mix(-0.5, 0.06, h) + 0.012 * sin(u * 5), mix(0.66, 0.80, h), mix(0.35, 1.05, late) + k * 2);
      p.shoulder('L', 0.10 * h, 0.08 * h).shoulder('R', 0.12 * h, 0.06 * h);
      p.face(-0.95, 0.16 * t, 0.7, 0.7);
    },
  },
  // a look in the basket, as if there might be something this time; upside down, a shake, a slap on the bottom; nothing. A hand goes to the belly
  hungry: {
    len: 9.5, ease: 0.6, pose: (p, u, m) => {
      easy(p, m);
      breathe(p, u * 3, 1.3);
      const o = HUN_OVER(u), sh = HUN_SHAKE(u), belly = HUN_BELLY(u), k = sh * sin(u * 38), look = 1 - belly;
      weigh(p, -0.7 + 1.1 * HUN_BELLY(u - 0.03));
      p.turn('spine', 0.06 + 0.05 * look + 0.05 * belly + 0.06 * m.old).turn('chest', 0.12 + 0.05 * look + 0.02 * k + 0.12 * m.old, 0.04 * sin(u)).turn('neck', 0.10 + 0.05 * look).turn('head', 0.24 * look + 0.05 - 0.08 * belly, 0.22 * belly, 0.10 * belly - 0.06 * o);
      const y = -0.52 + 0.16 * o + 0.045 * k, z = 0.78 + 0.04 * o;
      basket(p, 0.5, y, z, mix(0.12, 2.75, o) + 0.12 * k);
      if (belly > 0.001) {
        // the left hand lets go; the basket hangs from the right one, against the thigh
        p.reach('L', mix(0.5, 0.02, belly), mix(y, -0.78, belly) + 0.012 * belly * sin(u * 11), mix(z, 0.36, belly)).fingers('L', mix(0.7, 0.2, belly), 0.15);
        p.reach('R', mix(0.5, 0.42, belly), mix(y, -0.93, belly), mix(z, 0.16, belly)).set('lap', 1 - belly);
        p.tool(-0.12, 0.15, 1);
        p.a[AT.tw!] = belly;
      }
      p.face(-1, 0.10 * sh, 0.5 * look + 0.3 * belly, 0.75 + 0.25 * belly, 0.4 * belly);
    },
  },
  // down on their knees with the basket in their lap: the head sinks, comes up for a look about, and sinks again; a sigh
  spent: {
    len: 11, ease: 0.9, pose: (p, u, m) => {
      easy(p, m);
      knees(p, 1);
      breathe(p, u * 3, 1.6);
      const l = LOOK_B(u), up = SPENT_UP(u), low = 1 - up;
      p.add('spiP', 0.20 + 0.07 * low).add('cheP', 0.20 + 0.12 * low).add('cheY', 0.05 * sin(u)).turn('neck', 0.10 + 0.14 * low, 0.25 * l).turn('head', -0.14 + 0.48 * low, 0.35 * l, 0.10 + 0.05 * sin(u));
      basket(p, 0.5, -0.45 + 0.01 * sin(u * 3), 0.88, 0.42);
      p.face(-1, 0.12 * SPENT_SIGH(u), 0.3 + 0.4 * up, 1, 0.42 * low);
    },
  },
  // bent to the wheat: the left hand gathers a fistful, the sickle comes round behind it and is drawn in, and the cut stalks are laid aside
  reap: {
    len: 2.2, ease: 0.4, pose: (p, u, m) => {
      easy(p, m);
      const c = REAP_C(u), late = REAP_C(u - 0.04), lay = REAP_L(u), bend = 1 - 0.35 * lay;
      p.at(0.02 * (1 - 2 * c), -0.095 - 0.03 * c * bend, -0.03).turn('hips', 0.46 * bend, -0.12 + 0.3 * c).turn('spine', 0.26 * bend, -0.10 + 0.2 * c).turn('chest', 0.24 * bend, -0.22 + 0.42 * late + 0.25 * lay, 0.03).turn('neck', -0.05).turn('head', -0.10, 0.1 - 0.15 * c + 0.2 * lay);
      p.plant('L', 0.03, 0.13, 0, 0.22, 0.12).plant('R', 0.03, -0.12, 0.3, 0.32, 0.08);
      p.arm('R', 0.9, 0.35, 0.8, 0.1).reach('R', mix(0.66, 0.02, c), mix(-0.42, -0.40, c), mix(0.62, 0.80, c)).fingers('R', 1.4, 1);
      const a = mix(-0.75, 0.95, late);
      p.tool(Math.sin(a) * 0.95, 0.12, Math.cos(a) * 0.95);
      p.arm('L', 0.9, 0.3, 0.7, 0.2, 0.5).reach('L', mix(0.02, 0.62, lay), mix(-0.24, -0.46, lay), mix(0.90, 0.58, lay)).fingers('L', mix(0.35, 1.35, REAP_G(u)), 0.7);
      p.set('hang', 0).face(0, 0.08, 0, 0.25 * c);
    },
  },
  rock: {
    len: 3.6, ease: 0.45, pose: (p, u, m) => {
      easy(p, m);
      weigh(p, 0.9 * sin(u));
      hold(p, u);
      p.add('cheY', 0.13 * sin(u - 0.06)).add('spiY', 0.06 * sin(u)).add('heaP', 0.24 + 0.03 * sin(u * 2)).add('necP', 0.1).add('heaY', 0.22).add('heaR', 0.08 * sin(u - 0.1)).face(0.6, 0.12 * pos(sin(u * 4)), 0.2, 0, 0.25);
    },
  },
  // on the ground with the knees up, or legs crossed
  sit: {
    len: 9, ease: 0.7, pose: (p, u, m) => {
      easy(p, m);
      breathe(p, u * 3);
      const l = LOOK_B(u);
      p.at(0, -0.432, -0.06 - 0.02 * m.old).turn('hips', -0.22).turn('spine', 0.16 + 0.05 * m.old).turn('chest', 0.18 + 0.1 * m.old, 0.05 * sin(u)).turn('neck', 0.02, 0.35 * l).turn('head', -0.12, 0.5 * LOOK_B(u + 0.008), 0.05 * sin(u));
      p.plant('L', 0.012, 0.235 + 0.12 * m.old, 0, 0.12, 0.12).plant('R', -0.005, 0.205 + 0.1 * m.old, 0, 0.16, 0.05);
      p.arm('L', 1.0, 0.12, 0.7, 0.4, 0.7).reach('L', 0.12, -0.33, 0.8).arm('R', 1.0, 0.1, 0.8, 0.45, 0.7).reach('R', 0.02, -0.35, 0.78).set('hang', 0);
    },
  },
  // on the edge of the Baths, a stone's height up, with their feet in the warm water: leaning back on their hands, and now and then a slow kick
  soak: {
    len: 11, ease: 0.8, pose: (p, u, m) => {
      easy(p, m);
      breathe(p, u * 3);
      const l = LOOK_B(u), n = NODDING(u), k = (o: number) => Math.max(0, sin(u * 3 + o)) ** 3;
      p.at(0, -0.262, -0.05).turn('hips', -0.30).turn('spine', -0.02 + 0.10 * n + 0.06 * m.old).turn('chest', 0.02 + 0.05 * n, 0.04 * sin(u), 0.02 * sin(u)).turn('neck', -0.02 + 0.10 * n, 0.3 * l).turn('head', -0.10 + 0.22 * n, 0.45 * LOOK_B(u + 0.008), 0.06 * sin(u));
      p.foot('L', 0.012, 0.01 + 0.055 * k(0), 0.245 + 0.085 * k(0), 0.35 - 0.3 * k(0), 0.10, 0.10).foot('R', 0.0, 0.01 + 0.055 * k(2.6), 0.235 + 0.085 * k(2.6), 0.35 - 0.3 * k(2.6), 0.10, 0.06);
      p.arm('L', -0.45, 0.28, 0.25, 0.1).reach('L', 0.56, -0.86, -0.20).arm('R', -0.45, 0.28, 0.25, 0.1).reach('R', 0.58, -0.86, -0.12).set('hang', 0);
      p.face(0.55, 0.1 * n, 0, 0, 0.2 + 0.75 * n);
    },
  },
  // standing in warm water up to the chest: the hands drift about on top of it, a slow sway, and now and then the head goes back
  wade: {
    len: 12, ease: 0.9, pose: (p, u, m) => {
      easy(p, m);
      breathe(p, u * 3);
      const l = LOOK_B(u), n = NODDING(u), s = sin(u * 2), c = cos(u * 2);
      weigh(p, 0.5 * sin(u));
      p.at(0.012 * sin(u), -0.01 + 0.006 * s, 0).turn('spine', -0.02 - 0.06 * n).turn('chest', -0.02, 0.07 * sin(u - 0.1), 0.03 * sin(u)).turn('neck', -0.02 - 0.10 * n, 0.3 * l).turn('head', -0.04 - 0.24 * n, 0.45 * LOOK_B(u + 0.008), 0.05 * sin(u));
      p.arm('L', 0.7, 0.7, 0.3, 0.1).reach('L', 0.62 + 0.10 * s, -0.20 + 0.012 * c, 0.52 - 0.12 * s).arm('R', 0.7, 0.7, 0.3, 0.1).reach('R', 0.66 - 0.10 * c, -0.20 + 0.012 * s, 0.46 + 0.12 * c).set('hang', 0);
      p.face(0.6, 0.1 * n, 0, 0, 0.15 + 0.8 * n);
    },
  },
  // cross-legged by the fire, palms out to it, nodding off and catching themselves
  warm: {
    len: 10, ease: 0.7, pose: (p, u, m) => {
      easy(p, m);
      breathe(p, u * 3);
      const n = NODDING(u), h = 1 - 0.75 * NODDING(u - 0.03);
      p.at(0, -0.44, -0.05).turn('hips', -0.12).turn('spine', 0.18 + 0.05 * n).turn('chest', 0.16 + 0.1 * n, 0, 0.03 * sin(u)).turn('neck', 0.05 + 0.2 * n).turn('head', -0.08 + 0.42 * n, 0.08 * sin(u), 0.05 * sin(u) + 0.08 * n);
      p.foot('L', -0.12, 0.012, 0.13, 0.5, 0.9, 0.95).foot('R', -0.12, 0.0, 0.2, 0.5, 0.9, 0.95);
      for (const [s, o] of [['L', 0], ['R', 0.3]] as const) p.arm(s, 1.0, 0.12, 0.8, 0.2, 1.3, -0.75).reach(s, 0.2, mix(-0.5, -0.3, h) + 0.012 * sin(u * 5 + o), mix(0.45, 0.8, h)).fingers(s, 0.12 + 0.12 * sin(u * 5 + o), 0.1);
      p.set('hang', 0).face(0.25, 0.1 * n, 0, 0, 0.25 + 0.7 * n);
    },
  },
  // the hoe goes up, drops, bites and is dragged back; every stroke is a little step of the whole body
  till: {
    len: 2.3, ease: 0.4, pose: (p, u, m) => {
      easy(p, m);
      const up = TILL_UP(u), pull = TILL_PULL(u), hit = TILL_HIT(u), low = 1 - up;
      p.at(0, -0.045 - 0.02 * hit, 0.035 * low - 0.05 * up - 0.02 * pull).turn('hips', 0.1 + 0.3 * low, -0.12).turn('spine', 0.08 + 0.18 * low - 0.06 * up, -0.05).turn('chest', 0.12 + 0.16 * low - 0.16 * up, -0.1 - 0.08 * up, 0.05 * up).turn('neck', 0.05).turn('head', -0.06 * low + 0.08 * up, 0.1);
      p.plant('L', 0.01, 0.12, 0, 0.15, 0.05).plant('R', 0.012, -0.11, 0.35 * low + 0.1, 0.3);
      const y = mix(-0.6, -0.08, up) + 0.04 * hit, z = mix(0.52, 0.6, up) - 0.12 * pull + 0.05 * m.old * up;
      p.arm('R', 0.8, 0.25, 1.2, 0.1).reach('R', 0.14 + 0.12 * up, y, z).arm('L', 0.9, 0.25, 0.9, 0.1).fingers('R', 1.4, 1).fingers('L', 1.35, 1);
      // the handle: up in front of them, never over the hat, then down and out to the soil
      const a = mix(-0.66, 1.12, up) + 0.1 * pull;
      p.tool(0.04, Math.sin(a), Math.cos(a), 0.17).set('hang', 0).face(0, 0.12 * up, 0, 0.25 * hit);
    },
  },
  // casting seed from a fold of the tunic, in a wide arc
  sow: {
    len: 2.4, ease: 0.4, pose: (p, u, m) => {
      easy(p, m);
      const c = SOW(u), late = SOW(u - 0.03);
      weigh(p, 0.7 * sin(u));
      p.turn('chest', 0.1 - 0.04 * c, 0.3 - 0.75 * c, 0.05 * c).turn('spine', 0.05, 0.12 - 0.25 * c).turn('head', 0.06, -0.12 + 0.3 * c);
      p.arm('L', 0.4, 0.1, 1.7, 0.9, -0.8).reach('L', -0.05, -0.6, 0.42).arm('R', 0.7, mix(-0.1, 1.1, c), mix(1.6, 0.25, late), mix(0.7, -0.2, c), mix(0.4, -1.1, late), 0.3 - 0.6 * late).fingers('R', mix(1.3, 0.1, late)).set('hang', 0.2);
    },
  },
  // the axe swings round off the back foot; the hips go first, then shoulders, arms, and the head of the axe last
  chop: {
    len: 1.7, ease: 0.4, pose: (p, u, m) => {
      easy(p, m);
      const w = CHOP_W(u), h = CHOP_H(u), a = CHOP_A(u), bite = CHOP_B(u);
      p.at(0.03 * h - 0.015, -0.05 - 0.015 * bite, 0.03 * h).turn('hips', 0.12, -0.42 * (1 - h) + 0.22 * h, 0.03).turn('spine', 0.08, -0.22 * (1 - w) + 0.14 * w).turn('chest', 0.12 + 0.05 * w, -0.5 * (1 - w) + 0.3 * w, 0.08 * (1 - w)).turn('neck', 0, 0.35 * (1 - w) - 0.2 * w).turn('head', -0.02 - 0.04 * bite, 0.6 * (1 - w) - 0.34 * w);
      p.plant('L', 0.03, 0.11, 0, 0.25).plant('R', 0.03, -0.09, 0.45 * h, 0.35);
      // where the hands are, and the way the axe points: from over the right shoulder, round level, into the trunk
      const g = mix(-2.2, 0.3, a), lift = mix(0.95, -0.12, a);
      p.arm('R', 1.0, 0.5, 1.2, 0.2).reach('R', mix(0.42, 0.06, a), mix(0.02, -0.5, a), mix(0.42, 0.62, a)).arm('L', 1.0, 0.3, 0.8, 0.3).fingers('R', 1.45, 1).fingers('L', 1.45, 1);
      p.tool(Math.sin(g) * Math.cos(lift) , Math.sin(lift), Math.cos(g) * Math.cos(lift), -0.075).set('hang', 0).face(0, 0.25 * bite, 0, 0.5 * a);
    },
  },
  hammer: {
    len: 1.05, ease: 0.35, pose: (p, u, m) => {
      easy(p, m);
      const up = HAM_UP(u), hit = HAM_HIT(u), wr = HAM_UP(u + 0.05);
      p.at(0.01, -0.075 - 0.012 * hit, 0.02).turn('hips', 0.2, 0.05).turn('spine', 0.12 - 0.04 * up, -0.08 * up).turn('chest', 0.2 - 0.1 * up, -0.16 * up + 0.05, 0.05 * up).turn('neck', 0.02).turn('head', 0.02 + 0.03 * hit, 0.08);
      p.plant('L', 0.015, 0.12, 0, 0.15, 0.08).plant('R', 0.02, -0.08, 0.2, 0.3);
      p.arm('R', 1.0, 0.35, 1.0, 0.1).reach('R', mix(0.18, 0.56, up), mix(-0.42, 0.14, up), mix(0.68, 0.34, up)).fingers('R', 1.4, 1).arm('L', 0.9, 0.3, 0.9, 0.3, 0.9, -0.25).reach('L', 0.3, -0.62, 0.62).fingers('L', 0.35, 0.2);
      const a = mix(0.1, 1.55, wr);
      p.tool(0, Math.sin(a), Math.cos(a)).set('hang', 0).face(0, 0, 0, 0.3);
    },
  },
  // watching the float; a nibble, a strike, and settling again
  fish: {
    len: 9, ease: 0.45, pose: (p, u, m) => {
      easy(p, m);
      breathe(p, u * 3);
      const t = FISH(u), l = FISH(u - 0.015);
      weigh(p, 0.6 - 0.9 * t);
      p.turn('hips', 0.02 - 0.05 * t).turn('spine', 0.04 - 0.1 * t).turn('chest', 0.08 - 0.12 * t, -0.08).turn('head', 0.1 - 0.05 * t, 0.06 * sin(u)).plant('L', 0.012, 0.07).plant('R', 0.014, -0.05, 0, 0.35);
      p.arm('R', 0.6, 0.18, 1.2, 0.1).reach('R', 0.16, -0.5 + 0.2 * l, 0.5 - 0.06 * t).arm('L', 0.7, 0.2, 1.0, 0.2).fingers('R', 1.4, 1).fingers('L', 1.35, 1);
      const a = 0.62 + 0.02 * sin(u * 3) + 0.55 * l;
      p.tool(0, Math.sin(a), Math.cos(a), 0.12).set('hang', 0).face(0.1 + 0.7 * t, 0.2 * t, 0.7 * t);
    },
  },
  // the priest: staff and open hand lifted to the sky, held, and brought down with a bow
  pray: {
    len: 7, ease: 0.5, pose: (p, u, m) => {
      easy(p, m);
      const a = PRAY(u), l = PRAY(u - 0.02);
      p.at(0, -0.012, -0.012 * a).turn('hips', 0.1 * (1 - a) - 0.02 * a).turn('spine', 0.1 * (1 - a) - 0.09 * a).turn('chest', 0.14 * (1 - a) - 0.14 * a, 0.03 * sin(u)).turn('neck', 0.1 * (1 - l) - 0.12 * l).turn('head', 0.18 * (1 - l) - 0.32 * l, 0.05 * sin(u));
      p.arm('R', mix(0.7, 2.2, a), mix(0.2, 0.35, a), mix(1.2, 0.4, a), 0).reach('R', mix(0.5, 0.7, a), mix(-0.35, 0.12, a), mix(0.5, 0.85, a)).fingers('R', 1.4, 1).tool(0, 1, 0.08 * a).stood(0.13 * a);
      p.arm('L', mix(0.6, 2.3, l), mix(0.15, 0.5, l), mix(1.4, 0.35, l), mix(0.5, 0, l), mix(0.4, -0.7, l), mix(0.1, -0.35, l)).reach('L', -0.1, -0.3, 0.34, 1 - l).fingers('L', mix(0.2, 0.05, l), 0).set('hang', 0);
      p.face(0.25, 0.35 * l * (0.5 + 0.5 * sin(u * 9)), 0.5 * a, 0, 0.5 * (1 - a));
    },
  },
  // on their knees with hands to the heart
  kneel: {
    len: 6, ease: 0.7, pose: (p, u, m) => {
      easy(p, m);
      knees(p, 0);
      breathe(p, u * 2);
      p.turn('hips', 0.04).turn('spine', 0.06).turn('chest', 0.1 + 0.02 * sin(u), 0, 0.02 * sin(u)).turn('neck', 0.14).turn('head', 0.2 + 0.04 * sin(u * 2));
      for (const s of ['L', 'R'] as const) p.arm(s, 0.7, 0.2, 2.0, 0.5, 0.1, -0.1).reach(s, 0.018, -0.18, 0.5).fingers(s, 0.12, 0);
      p.set('hang', 0).face(0.2, 0.08 * pos(sin(u * 5)), 0.2, 0, 0.9);
    },
  },
  // called by the banner: hands to the heart, both arms swept up to the sky, and the brow to the ground. A crowd does it as one, in a wave (prayers.ts)
  vigil: {
    len: 6.4, ease: 0.7, pose: (p, u, m) => {
      easy(p, m);
      const own = m.own ?? 0, low = (1 - 0.45 * m.old) * (0.9 + 0.1 * own), up = VIG_UP(u), late = VIG_UP(u - 0.03), d = VIG_DOWN(u) * low, l = VIG_DOWN(u - 0.025) * low, rest = pos(1 - late - l);
      knees(p, 0.25 * rest + d);
      breathe(p, u * 2, 0.6 * rest);
      p.turn('hips', 0.04 - 0.05 * up + 0.98 * d).turn('spine', 0.06 - 0.14 * up + 0.42 * d).turn('chest', 0.1 - 0.24 * up + 0.3 * d).turn('neck', 0.12 - 0.2 * late + 0.02 * l).turn('head', 0.2 * rest - 0.4 * late + 0.1 * l, 0.09 * own * (1 - l));
      for (const s of ['L', 'R'] as const) {
        const a = Math.max(late, l), side = s === 'L' ? own : -own;
        p.arm(s, mix(0.7, mix(2.5 + 0.26 * own + 0.12 * side, 2.75, l), a), mix(0.2, mix(0.44 - 0.2 * own, 0.16, l), a), mix(2.0, mix(0.22, 0.25, l), a), mix(0.5, 0, a), mix(0.1, mix(0.7, 1.4, l), a), mix(-0.1, -0.3, a)).reach(s, 0.018, -0.18, 0.5, pos(1 - a * 1.6)).fingers(s, 0.1, 0.02);
        p.shoulder(s, 0.16 * late);
      }
      p.set('hang', 0).face(0.3 + 0.3 * late, 0.32 * late * (0.6 + 0.4 * sin(u * 6)), 0.6 * late, 0, 0.85 * Math.max(rest, l));
    },
  },
  // the quiet ones among them: hands kept to the heart, the face lifted while the others reach, and a deep nod for a bow
  vigilB: {
    len: 6.4, ease: 0.7, pose: (p, u, m) => {
      easy(p, m);
      const own = m.own ?? 0, late = VIG_UP(u - 0.04), d = VIG_DOWN(u - 0.02) * 0.42, l = VIG_DOWN(u - 0.045) * 0.42;
      knees(p, 0.2 + 0.3 * d);
      breathe(p, u * 2, 0.7);
      p.turn('hips', 0.05 + 0.62 * d).turn('spine', 0.05 - 0.05 * late + 0.6 * d).turn('chest', 0.1 - 0.12 * late + 0.5 * d).turn('neck', 0.1 - 0.16 * late + 0.3 * l).turn('head', 0.18 - 0.36 * late + 0.4 * l, 0.1 * own);
      for (const s of ['L', 'R'] as const) p.arm(s, 0.7, 0.2, 2.0, 0.5, 0.1, -0.1).reach(s, 0.018, -0.18 + 0.03 * late, 0.5, 1).fingers(s, 0.1, 0.02);
      p.set('hang', 0).face(0.35, 0.15 * late, 0.5 * late, 0, 1 - 0.5 * late);
    },
  },
  // too frightened to look down for long: half bent, a glance up, and down again
  bowB: {
    len: 4.4, ease: 0.7, pose: (p, u, m) => {
      easy(p, m);
      const d = 0.34 + 0.26 * BOW(u), l = 0.34 + 0.26 * BOW(u - 0.03), peek = pos(sin(u - 0.62)) * (1 - BOW(u));
      knees(p, d);
      breathe(p, u * 3, 0.8);
      p.turn('hips', 0.02 + 0.8 * d).turn('spine', 0.1 + 0.5 * d).turn('chest', 0.12 + 0.3 * d).turn('neck', 0.2 * l - 0.3 * peek).turn('head', 0.35 * l - 0.6 * peek, 0.12 * peek);
      for (const s of ['L', 'R'] as const) p.arm(s, 0.9, 0.15, 1.9, 0.4, 0.2, -0.1).reach(s, 0.02, -0.1, 0.42, 1).fingers(s, 0.5, 0.05);
      p.shoulder('L', 0.2).shoulder('R', 0.2).set('hang', 0).face(-0.3, 0.1, 0.3 * peek, 0, 0.6 * (1 - peek));
    },
  },
  // down with the brow to the ground, up with the arms wide, again and again
  bow: {
    len: 4.4, ease: 0.7, pose: (p, u, m) => {
      easy(p, m);
      // (the hips stay up and the back round: laid any flatter, a frightened crowd looks like a field of the dead)
      const d = BOW(u), l = BOW(u - 0.025);
      knees(p, 0.62 * d);
      p.turn('hips', 0.02 + 0.98 * d).turn('spine', -0.05 + 0.62 * d).turn('chest', -0.08 + 0.42 * d).turn('neck', -0.05 + 0.1 * l).turn('head', -0.22 + 0.2 * l);
      for (const s of ['L', 'R'] as const) p.arm(s, mix(2.55, 2.75, l), mix(0.35, 0.15, l), mix(0.3, 0.25, l), 0, mix(0.9, 1.4, l), mix(-0.2, -0.3, l)).fingers(s, 0.12, 0.05);
      p.set('hang', 0).face(0.3, 0.15 * (1 - d), 0.4 * (1 - d), 0, 0.8 * l);
    },
  },
  wave: {
    len: 1.15, ease: 0.3, pose: (p, u, m) => {
      easy(p, m);
      weigh(p, 0.8);
      const s = sin(u), l = sin(u - 0.12), e = sin(u - 0.22);
      p.add('y', 0.006 * cos(2 * u)).add('cheR', 0.05).add('cheP', -0.05).add('cheY', 0.05 * s).add('heaR', 0.06 * l).add('heaP', -0.08);
      p.arm('R', 0.35, 2.3 + 0.08 * s, 0.55 + 0.32 * l, -0.2 + 0.1 * s, 0.9, 0, 0.38 * e).fingers('R', 0.08, 0).shoulder('R', 0.12).set('hang', 0);
      p.face(0.9, 0.3, 0.5);
    },
  },
  // both feet off the ground: a dip, the jump, arms flung up, a soft landing
  cheer: {
    len: 1.05, ease: 0.3, pose: (p, u, m) => {
      easy(p, m);
      const y = JUMP(u), dip = DIP(u), arms = ARMS(u);
      p.at(0, 0.17 * y - 0.085 * dip, 0).turn('hips', 0.16 * dip - 0.05 * y).turn('spine', 0.1 * dip - 0.06 * y).turn('chest', 0.12 * dip - 0.12 * arms).turn('neck', -0.1 * arms).turn('head', -0.2 * arms + 0.1 * dip, 0.06 * sin(u * 0.5));
      const tip = pos(y * 1.6 - 0.05), t = Math.min(0.95, tip + LAND(u));
      for (const s of ['L', 'R'] as const) {
        p.plant(s, 0.012, 0, t * 0.9).add('fy' + s, pos(0.17 * y - 0.02));
        p.arm(s, mix(-0.35, 2.75, arms), mix(0.25, 0.38, arms), mix(0.7, 0.28, arms), 0, 0.4, -0.1).fingers(s, mix(0.6, 1.2, arms));
      }
      p.set('hang', 0).face(1, 0.7, 0.6);
    },
  },
  clap: {
    len: 0.62, ease: 0.3, pose: (p, u, m) => {
      easy(p, m);
      const c = CLAP(u);
      p.add('y', -0.012 * c).add('heaP', 0.05 * c).add('heaR', 0.05 * sin(u * 0.5)).turn('chest', 0.04 * c, 0.03 * sin(u * 0.5));
      for (const s of ['L', 'R'] as const) p.arm(s, 0.8, 0.3, 1.4, 0.3, 0.1, -0.12 * (1 - c)).reach(s, mix(0.34, 0.012, c), -0.08 + (s === 'L' ? 0.02 : -0.02), 0.62).fingers(s, -0.16, 0).add('ap' + s, s === 'L' ? 0.28 : -0.12);
      p.set('hang', 0).face(0.9, 0.25);
    },
  },
  // step, together, step, kick: hips first and the arms floating after
  danceA: {
    len: 2.1, ease: 0.4, pose: (p, u, m) => {
      easy(p, m);
      const s = sin(u), l = sin(u - 0.08), e = sin(u - 0.16), b = Math.abs(cos(u));
      p.at(0.062 * s, -0.02 - 0.03 * (1 - b) + 0.012 * b, 0).turn('hips', 0.03, -0.24 * s, 0.13 * s).turn('spine', -0.02, 0.16 * l, -0.1 * l).turn('chest', -0.04, 0.2 * e, -0.14 * l).turn('neck', 0, -0.05 * e, 0.06 * e).turn('head', -0.05, 0.1 * e, 0.12 * e);
      const kick = (x: number) => Math.pow(pos(x), 1.4);
      p.plant('L', 0.045, 0.02 + 0.13 * kick(-s), 0).add('fyL', 0.085 * kick(-s)).add('fpL', 0.35 * kick(-s)).plant('R', 0.045, 0.02 + 0.13 * kick(s), 0).add('fyR', 0.085 * kick(s)).add('fpR', 0.35 * kick(s));
      p.arm('L', 0.45, 1.55 + 0.55 * l, 0.75 - 0.4 * e, 0.1, 0.5, 0.35 * e).arm('R', 0.45, 1.55 - 0.55 * l, 0.75 + 0.4 * e, 0.1, 0.5, -0.35 * e).fingers('L', 0.15).fingers('R', 0.15);
      p.set('hang', 0).face(0.95, 0.25 + 0.2 * b);
    },
  },
  // round and round on small steps, arms wide, with a clap overhead
  danceB: {
    len: 4.4, ease: 0.45, pose: (p, u, m) => {
      easy(p, m);
      const t = u * 8, c = SPIN_CLAP(u);
      p.set('yaw', u * TAU).at(0.02 * sin(u * 4), -0.02 + 0.016 * cos(t), 0).turn('hips', 0.03, 0.1 * sin(u * 4), 0.05 * sin(u * 4)).turn('chest', -0.05, 0.12, -0.06 * sin(u * 4)).turn('neck', 0, 0.12).turn('head', -0.1, 0.22, 0.09 * sin(u * 2));
      for (const [s, o] of [['L', 0], ['R', 0.5]] as const) {
        const f = u * 4 + o, up = pos(sin(f));
        p.plant(s, 0.02, 0.025 * cos(f), 0.15).add('fy' + s, 0.055 * up).add('fp' + s, 0.3 * up);
        p.arm(s, mix(0.2, 2.6, c), mix(1.45, 0.3, c) + 0.08 * sin(u * 4 + o), mix(0.3, 0.55, c), 0, 0.6, 0.2 * sin(u * 4 + o - 0.1)).fingers(s, 0.12);
        p.reach(s, 0.05, 1.02, 0.12, c);
      }
      p.set('hang', 0).face(0.9, 0.3);
    },
  },
  // stamping it out with fists and shoulders
  danceC: {
    len: 1.6, ease: 0.4, pose: (p, u, m) => {
      easy(p, m);
      const s = sin(u), b = Math.pow(Math.abs(s), 0.8), l = sin(u - 0.07);
      p.at(0.03 * s, -0.075 + 0.035 * b, 0.01).turn('hips', 0.16, 0.12 * s, -0.05 * s).turn('spine', 0.05, -0.1 * l).turn('chest', 0.1 + 0.05 * cos(2 * u), -0.2 * l, 0.06 * l).turn('neck', -0.05).turn('head', -0.12 + 0.1 * cos(2 * u - 0.1), 0.12 * l);
      p.plant('L', 0.05, 0.02, 0, 0.35, 0.2).add('fyL', 0.1 * pos(-s)).plant('R', 0.05, 0.02, 0, 0.35, 0.2).add('fyR', 0.1 * pos(s));
      p.arm('L', 1.1 + 0.5 * l, 0.5, 1.6 - 0.3 * l, 0.2, 0.3).arm('R', 1.1 - 0.5 * l, 0.5, 1.6 + 0.3 * l, 0.2, 0.3).fingers('L', 1.4, 1).fingers('R', 1.4, 1).shoulder('L', 0.1 * pos(l)).shoulder('R', 0.1 * pos(-l));
      p.set('hang', 0).face(0.7, 0.35 * b);
    },
  },
  // two hands held out to be taken, and a shy look
  court: {
    len: 5, ease: 0.5, pose: (p, u, m) => {
      easy(p, m);
      weigh(p, 0.7 * sin(u));
      breathe(p, u * 2);
      p.add('heaR', 0.13 + 0.04 * sin(u)).add('heaP', 0.1 + 0.08 * sin(u - 0.1)).add('cheP', 0.04);
      for (const [s, o] of [['L', 0], ['R', 0.5]] as const) p.arm(s, 0.7, 0.15, 0.9, 0.2, -1.2, -0.1).reach(s, 0.17, -0.52 + 0.012 * sin(u + o), 0.8).fingers(s, 0.35);
      p.set('hang', 0).face(0.75, 0, 0.35, 0, 0.12 + 0.25 * pos(sin(u)));
    },
  },
  hug: {
    len: 4, ease: 0.5, pose: (p, u, m) => {
      easy(p, m);
      weigh(p, 0.45 * sin(u));
      breathe(p, u * 2);
      p.at(0.012 * sin(u), -0.01, 0.03).turn('hips', 0.05).turn('spine', 0.06).turn('chest', 0.1, 0.05 * sin(u)).turn('neck', 0.05, 0.1, 0.1).turn('head', 0.05, 0.18, 0.2);
      p.arm('L', 1.15, 0.5, 1.15, 0.6, 0.6).reach('L', 0.02, -0.12, 0.84).arm('R', 0.95, 0.5, 1.2, 0.6, 0.6).reach('R', 0.06, -0.42 + 0.03 * sin(u * 2), 0.8).fingers('L', 0.35).fingers('R', 0.35);
      p.set('hang', 0).face(0.65, 0, 0.1, 0, 0.95);
    },
  },
  // head bowed, hands folded, a hand to the eyes now and then
  mourn: {
    len: 8, ease: 0.6, pose: (p, u, m) => {
      easy(p, m);
      const w = WIPE(u), sob = 0.02 * sin(u * 9) * ease(sin(u) * 2);
      weigh(p, 0.35 * sin(u));
      breathe(p, u * 2, 1.5);
      p.add('hipP', 0.03).add('spiP', 0.1).add('cheP', 0.14 + sob).add('necP', 0.16).add('heaP', 0.3 + sob).shoulder('L', -0.05, 0.12).shoulder('R', -0.05 + 0.05 * w, 0.12);
      p.arm('L', 0.45, 0.1, 1.0, 0.6, 0.9).reach('L', 0.02, -0.82, 0.42).fingers('L', 0.55);
      p.arm('R', mix(0.45, 1.2, w), mix(0.1, 0.35, w), mix(1.0, 2.3, w), 0.6, mix(0.9, 0.3, w)).reach('R', mix(0.02, 0.07, w), mix(-0.79, 0.3, w), mix(0.46, 0.44, w)).fingers('R', mix(0.55, 0.7, w));
      p.set('hang', 0).face(0, 0.05, 0.4, 1, 0.6 + 0.35 * w);
    },
  },
  // the last rest: down on the knees, hands in the lap, and still
  last: {
    len: 10, ease: 1.1, pose: (p, u, m) => {
      easy(p, m);
      knees(p, 0.35);
      breathe(p, u * 2, 0.7);
      p.turn('hips', 0.05).turn('spine', 0.18).turn('chest', 0.24).turn('neck', 0.2).turn('head', 0.32 + 0.02 * sin(u));
      for (const s of ['L', 'R'] as const) p.arm(s, 0.5, 0.1, 0.9, 0.5, 1.0).reach(s, 0.08, -0.86, 0.42).fingers(s, 0.4);
      p.set('hang', 0).face(0.35, 0, 0.1, 0, 1);
    },
  },
  // dangling from a giant finger and thumb: a pendulum, with the legs running on air
  held: {
    len: 1.5, ease: 0.25, pose: (p, u, m) => {
      easy(p, m);
      const s = sin(u), l = sin(u - 0.12);
      p.set('tip', 0.1 + 0.07 * s).set('roll', 0.08 * sin(u + 0.2)).turn('hips', 0.16 + 0.06 * s).turn('spine', 0.08 + 0.05 * l).turn('chest', 0.05 + 0.05 * l, 0.1 * l).turn('neck', -0.15).turn('head', -0.28, 0.35 * sin(u * 0.5) * 0 + 0.25 * l);
      for (const [q, o] of [['L', 0], ['R', 0.5]] as const) {
        const a = u + o;
        p.arm(q, 0.7 + 0.45 * sin(a), 1.5 + 0.3 * sin(a * 2 + 0.1), 0.7 + 0.35 * sin(a - 0.15), 0, 0.5, 0.3 * sin(a - 0.2)).fingers(q, 0.1);
        p.foot(q, 0.01, 0.09 + 0.06 * sin(a + 0.25), 0.09 + 0.13 * sin(a), 0.55 + 0.3 * sin(a - 0.1), 0.1);
      }
      p.set('hang', 0).face(0, 0.75 + 0.2 * s, 1);
    },
  },
  fly: {
    len: 0.72, ease: 0.15, pose: (p, u, m) => {
      easy(p, m);
      p.turn('spine', -0.12).turn('chest', -0.14, 0.1 * sin(u)).turn('neck', -0.1).turn('head', -0.25, 0.15 * sin(u));
      for (const [q, o] of [['L', 0], ['R', 0.5]] as const) {
        const a = u + o;
        p.arm(q, 0.9 * sin(a), 1.65 + 0.45 * cos(a), 0.4 + 0.25 * sin(a - 0.15), 0, 0.4, 0.3 * sin(a - 0.2)).fingers(q, 0.05, 0);
        p.foot(q, 0.05, 0.08 + 0.05 * cos(a), 0.02 + 0.17 * sin(a), 0.5 + 0.3 * sin(a - 0.1), 0.15);
      }
      p.set('hang', 0).face(0, 1, 1);
    },
  },
  // a crawl: the body rolls, one arm pulls while the other reaches over
  swim: {
    len: 1.7, ease: 0.4, pose: (p, u, m) => {
      easy(p, m);
      p.set('tip', 1.2).set('roll', 0.22 * sin(u)).at(0, -0.02 + 0.012 * sin(2 * u), 0).turn('spine', -0.08, 0.1 * sin(u)).turn('chest', -0.1, 0.16 * sin(u)).turn('neck', -0.35).turn('head', -0.5, -0.12 * sin(u), -0.1 * sin(u));
      for (const [q, o] of [['L', 0], ['R', 0.5]] as const) {
        const a = u + o, over = pos(cos(a));
        p.arm(q, 1.55 + 1.35 * sin(a), 0.25 + 0.4 * over, 0.25 + 1.0 * over, 0.1, 0.9, 0.1).fingers(q, 0.12, 0);
        p.foot(q, 0.0, 0.01, 0.09 * sin(u * 3 + o), 0.9 + 0.25 * sin(u * 3 + o - 0.1), 0.05);
      }
      p.set('hang', 0).face(0, 0.4 * pos(sin(u)), 0.3);
    },
  },
  // sat down hard, seeing stars
  dazed: {
    len: 2.4, ease: 0.3, pose: (p, u, m) => {
      easy(p, m);
      const s = sin(u), c = cos(u);
      p.at(0.012 * s, -0.435, -0.05).turn('hips', -0.18, 0, 0.04 * s).turn('spine', 0.14 + 0.04 * c, 0, 0.06 * s).turn('chest', 0.12 + 0.05 * c, 0, 0.09 * s).turn('neck', 0.08 + 0.1 * c, 0, 0.12 * s).turn('head', 0.05 + 0.16 * c, 0.1 * s, 0.22 * s);
      p.foot('L', 0.04, 0.0, 0.4, -0.75, 0.25, 0.1).foot('R', 0.03, 0.0, 0.33, -0.6, 0.2, 0.05);
      p.arm('L', -0.3, 0.55, 0.15, 0, 1.4, -0.9).reach('L', 0.75, -0.98, -0.28).arm('R', 1.6, 0.5, 2.2, 0.4, 0.5).reach('R', 0.3, 0.52, 0.12).fingers('L', 0.15).fingers('R', 0.4);
      p.set('hang', 0).face(0, 0.25, 0.5, 0.4, 0.45 + 0.15 * s);
    },
  },
  // leaning back to take it in, a hand up against the light
  awe: {
    len: 6, ease: 0.4, pose: (p, u, m) => {
      easy(p, m);
      breathe(p, u * 2, 1.4);
      p.at(0, -0.012, -0.02).turn('hips', -0.05).turn('spine', -0.08).turn('chest', -0.1, 0.03 * sin(u)).turn('neck', -0.2).turn('head', -0.36, 0.1 * sin(u), 0.04 * sin(u));
      p.plant('L', 0.012, 0.045).plant('R', 0.02, -0.075, 0.05, 0.3);
      p.arm('R', 1.6, 0.6, 2.0, 0.3, 1.0, -0.2).reach('R', 0.2, 0.52, 0.5).fingers('R', 0.12, 0.1).arm('L', 0.18, 0.28 + 0.03 * sin(u), 0.55, 0, -0.35, -0.1).fingers('L', 0.15);
      p.set('hang', 0).face(0.3, 0.4 + 0.1 * sin(u), 1);
    },
  },
  cower: {
    len: 1.3, ease: 0.25, pose: (p, u, m) => {
      easy(p, m);
      const j = 0.012 * sin(u * 7) + 0.008 * sin(u * 11);
      p.at(0, -0.2 + j * 0.3, -0.05).turn('hips', 0.35).turn('spine', 0.3 + j).turn('chest', 0.3 + j, j * 2).turn('neck', 0.15).turn('head', 0.2 + j, 0.15 * sin(u));
      p.plant('L', 0.03, 0.07, 0.25, 0.2, 0.1).plant('R', 0.03, -0.03, 0.5, 0.2, 0.1);
      p.arm('L', 1.9, 0.45, 2.1, 0.4, 0.9).reach('L', 0.16, 0.42 + j, 0.34).arm('R', 1.9, 0.45, 2.1, 0.4, 0.9).reach('R', 0.14, 0.52 + j, 0.24).fingers('L', 0.35).fingers('R', 0.35);
      p.set('hang', 0).face(0, 0.35, 1, 0.8, 0.35);
    },
  },
};

/** An empty basket between both hands: out to each side, up and ahead (as `reach`), and how far it is tipped away. */
function basket(p: Pose, x: number, y: number, z: number, tip: number): void {
  for (const s of ['L', 'R'] as const) p.arm(s, 0.7, 0.25, 1.4, 0.3, 0.9, 0.1).reach(s, x, y, z).fingers(s, 0.75, 0.55);
  p.set('lap', 1).set('lp', tip).set('hang', 0);
}
/** A bundle in the crook of the left arm, the right hand under it. */
function hold(p: Pose, u: number): void {
  const b = 0.01 * cos(u * 2);
  p.arm('L', 0.6, 0.2, 1.7, 0.8, -0.7).reach('L', -0.1, -0.66 + b, 0.5).arm('R', 0.5, 0.15, 1.5, 0.7, -0.6).reach('R', 0.12, -0.62 + b, 0.66).fingers('L', 0.28, 0.1).fingers('R', 0.4, 0.15).set('hang', 0.1);
}
/** Down on both knees; `back` sits the weight onto the heels. */
function knees(p: Pose, back: number): void {
  p.at(0, -0.245 - 0.115 * back, -0.015 - 0.115 * back).foot('L', 0.004, 0.002, -0.215, 1.35, 0.05, 0.02).foot('R', 0.004, 0.002, -0.215, 1.35, 0.05, 0.02).set('kneel', 1);
}

const IDLE_W = track([0, 0.9], [0.38, 0.95], [0.47, -0.9], [0.86, -0.95], [0.95, 0.85]);
const IDLE_LOOK = track([0, 0], [0.12, 0.05], [0.17, 0.75], [0.3, 0.7], [0.36, 0.1], [0.55, 0], [0.61, -0.7], [0.77, -0.6], [0.83, 0]);
const IDLE_NOD = track([0, 0], [0.4, 0.03], [0.52, -0.04], [0.7, 0.05], [0.9, 0]);
const LOOK_B = track([0, 0], [0.1, 0], [0.16, 0.8], [0.36, 0.72], [0.43, 0], [0.58, -0.05], [0.65, -0.8], [0.82, -0.7], [0.9, 0]);
const SCRATCH = track([0, 0], [0.3, 0], [0.4, 1], [0.62, 1], [0.73, 0]);
const TALK_A = track([0, 0.1], [0.1, 1], [0.2, 0.75], [0.28, 1], [0.42, 0.2], [0.6, 0.1], [0.7, 0.9], [0.85, 0.8], [0.95, 0.1]);
const TALK_B = track([0, 0.15], [0.3, 0.2], [0.42, 1], [0.54, 0.7], [0.6, 0.95], [0.75, 0.8], [0.88, 0.1]);
const LISTEN = track([0, 0], [0.2, 0], [0.25, 1], [0.3, 0.1], [0.35, 0.8], [0.41, 0], [0.75, 0], [0.8, 0.9], [0.87, 0]);
const LAUGH = track([0, 0.2], [0.15, 1], [0.6, 0.85], [0.85, 0.25]);
const NODDING = track([0, 0], [0.3, 0], [0.62, 1], [0.7, 1], [0.735, -0.1], [0.8, 0]);
const TILL_UP = track([0, 0.02], [0.36, 0.95], [0.44, 1], [0.6, 0], [0.98, 0]);
const TILL_PULL = track([0, 0.9], [0.12, 0.3], [0.3, 0], [0.62, 0], [0.7, 0.1], [0.92, 1]);
const TILL_HIT = track([0, 0], [0.55, 0], [0.61, 1], [0.78, 0.15], [0.9, 0]);
const SOW = track([0, 0], [0.18, -0.08], [0.42, 1], [0.55, 1.02], [0.85, 0]);
const CHOP_H = track([0, 1], [0.12, 0.75], [0.45, 0], [0.52, 0.05], [0.66, 1], [0.9, 1]);
const CHOP_W = track([0, 1], [0.14, 0.75], [0.48, 0], [0.56, 0.1], [0.69, 1], [0.92, 1]);
const CHOP_A = track([0, 0.96], [0.12, 0.72], [0.46, 0], [0.585, 0.06], [0.7, 1], [0.92, 1]);
const CHOP_B = track([0, 0], [0.66, 0], [0.71, 1], [0.86, 0.1], [0.95, 0]);
const HAM_UP = track([0, 0.05], [0.1, 0.12], [0.48, 1], [0.56, 0.98], [0.72, 0], [0.84, 0.03]);
const HAM_HIT = track([0, 0], [0.68, 0], [0.735, 1], [0.88, 0]);
const FISH = track([0, 0], [0.5, 0], [0.54, 0.22], [0.58, 0.02], [0.62, 0.25], [0.655, 0.05], [0.7, 1], [0.8, 0.85], [0.92, 0]);
const PRAY = track([0, 0], [0.12, 0.02], [0.4, 1], [0.66, 0.97], [0.9, 0]);
const BOW = track([0, 0], [0.12, 0], [0.42, 1], [0.55, 1], [0.86, 0]);
const VIG_UP = track([0, 0], [0.14, 0], [0.34, 1], [0.52, 0.97], [0.63, 0.25], [0.7, 0]), VIG_DOWN = track([0, 0], [0.5, 0], [0.7, 1], [0.84, 1], [0.985, 0.02]);
const JUMP = track([0, 0], [0.3, 0], [0.5, 1], [0.7, 0], [0.99, 0]);
const DIP = track([0, 0.3], [0.2, 1], [0.32, 0.1], [0.5, 0], [0.7, 0.15], [0.8, 0.85], [0.92, 0.35]);
const LAND = track([0, 0], [0.26, 0], [0.34, 0.6], [0.6, 0.55], [0.72, 0.15], [0.8, 0]);
const ARMS = track([0, 0.35], [0.2, 0.05], [0.42, 1], [0.62, 0.97], [0.88, 0.45]);
const CLAP = track([0, 0], [0.42, 0.95], [0.5, 1], [0.6, 0.9], [0.95, 0]);
const SPIN_CLAP = track([0, 0], [0.34, 0], [0.46, 1], [0.54, 1], [0.68, 0]);
const WIPE = track([0, 0], [0.45, 0], [0.56, 1], [0.7, 1], [0.8, 0]);

export const CLIP_IDS = Object.keys(CLIPS) as ClipId[];
export const clipLen = (c: ClipId): number => CLIPS[c].len;
export const clipEase = (c: ClipId): number => CLIPS[c].ease;
/** Acts that go by the ground covered rather than by the clock. */
export const GAITS: ReadonlySet<ClipId> = new Set<ClipId>(['walk', 'haul', 'tote', 'staff', 'cradle', 'skip', 'lug', 'glad', 'creep', 'torch']);
export const poseOf = (c: ClipId, p: Pose, u: number, m: Mover): void => CLIPS[c].pose(p, u, m);
void KEYS;
