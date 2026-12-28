/**
 * How the villagers move: every act is a short loop of poses, worked out here once at the start and
 * baked into a texture of bone matrices, so the graphics card can animate hundreds of people itself
 * (folk.ts). Bones rest unrotated, so a pose is plain turns about the villager's own axes:
 * x to their left, y up, z ahead.
 */
import { DataTexture, DataUtils, HalfFloatType, LinearFilter, Matrix4, Quaternion, RGBAFormat, Vector3, Euler } from 'three';

/** name, parent index, rest position. */
export type FolkBone = [string, number, number, number, number];

export type ClipId =
  | 'idle' | 'hips' | 'talk' | 'walk' | 'haul' | 'tote' | 'staff' | 'lean' | 'sit' | 'warm' | 'till' | 'chop' | 'hammer' | 'fish' | 'pray' | 'wave' | 'cheer' | 'danceA' | 'danceB'
  | 'held' | 'fly' | 'swim' | 'dazed' | 'awe' | 'cower' | 'bow' | 'stand';

/** What the face does: calm, happy, frightened, drowsy. */
export const FACE = { calm: 0, happy: 1, fear: 2, sleepy: 3 } as const;

interface Clip {
  /** Seconds a loop takes (walks go by the distance covered instead). */
  len: number;
  face: number;
  /** Stand it on its lowest point (feet, knees or seat). Off for things in the air or water. */
  ground: boolean;
  pose(p: Poser, u: number): void;
}

const TAU = Math.PI * 2;
const sin = (u: number) => Math.sin(u * TAU), cos = (u: number) => Math.cos(u * TAU);
const pos = (x: number) => Math.max(0, x);
/** A smooth hold: 0 → 1 between a and b, back to 0 between c and d. */
const hold = (u: number, a: number, b: number, c: number, d: number): number => {
  const s = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
  return s((u - a) / (b - a)) * (1 - s((u - c) / (d - c)));
};

/** Collects the turns for one moment. Limbs take "forward" and "out" so left and right read the same. */
class Poser {
  rot = new Map<string, [number, number, number]>();
  /** Shift and turn of the whole body. */
  x = 0;
  y = 0;
  z = 0;
  spin = 0;
  tip = 0;
  roll = 0;
  body(name: 'hips' | 'chest' | 'head', x: number, y = 0, z = 0): this {
    this.rot.set(name, [x, y, z]);
    return this;
  }
  /** One arm: swing forward, lift out, bend the elbow, turn the forearm in across the body, tip the fist up. */
  arm(side: 'L' | 'R', fwd: number, out: number, bend: number, across = 0, fist = 0, fist2 = 0): this {
    const m = side === 'L' ? 1 : -1;
    this.rot.set('arm' + side, [-fwd, 0, (out - 0.2) * m]);
    this.rot.set('fore' + side, [-bend, 0, -across * m]);
    this.rot.set('hand' + side, [fist, 0, fist2 * m]);
    return this;
  }
  arms(fwd: number, out: number, bend: number, across = 0, fist = 0): this {
    return this.arm('L', fwd, out, bend, across, fist).arm('R', fwd, out, bend, across, fist);
  }
  /** One leg: swing forward, out, bend the knee, and the foot's own tip on top of staying level with the ground. */
  leg(side: 'L' | 'R', fwd: number, out: number, bend: number, foot = 0, level = 1): this {
    const m = side === 'L' ? 1 : -1;
    this.rot.set('thigh' + side, [-fwd, 0, out * m]);
    this.rot.set('shin' + side, [bend, 0, 0]);
    this.rot.set('foot' + side, [(fwd - bend) * level + foot, 0, -out * m * level]);
    return this;
  }
  legs(fwd: number, out: number, bend: number, foot = 0, level = 1): this {
    return this.leg('L', fwd, out, bend, foot, level).leg('R', fwd, out, bend, foot, level);
  }
}

/** A walking step; `swing` sets how long the stride is. */
function stride(p: Poser, u: number, swing: number, lift: number): void {
  for (const [s, o] of [['L', 0], ['R', 0.5]] as const) {
    const a = u + o, f = sin(a);
    const bend = 0.1 + lift * Math.pow(pos(cos(a + 0.07)), 1.6) + 0.1 * pos(-cos(a));
    p.leg(s, swing * f + 0.04, 0.02, bend, -0.28 * Math.pow(pos(sin(a - 0.02)), 3) + 0.6 * Math.pow(pos(-sin(a - 0.06)), 4));
  }
  p.x = -0.012 * cos(u);
}

const CLIPS: Record<ClipId, Clip> = {
  stand: { len: 4, face: 0, ground: true, pose: (p, u) => void p.body('chest', 0.02 * sin(u)).arms(0.05, 0.05, 0.25).legs(0, 0.03, 0.02) },
  // weight on one leg, a breath, a look about
  idle: {
    len: 6, face: 0, ground: true, pose: (p, u) => {
      const w = 0.05 * Math.tanh(sin(u) * 2);
      p.x = w * 0.45;
      p.body('hips', 0, 0, w * 0.7).body('chest', 0.02 * sin(u * 2), 0.06 * sin(u), -w).body('head', 0.03 * sin(u * 2 + 0.1), 0.55 * hold(u, 0.1, 0.18, 0.4, 0.48) - 0.45 * hold(u, 0.6, 0.68, 0.86, 0.95), 0.04 * sin(u));
      p.arm('L', 0.05 + 0.02 * sin(u * 2), 0.05, 0.28).arm('R', 0.02 - 0.02 * sin(u * 2), 0.06, 0.32);
      p.leg('L', 0.02, 0.05 - w, 0.04 + pos(-w) * 2.4).leg('R', 0.02, 0.05 + w, 0.04 + pos(w) * 2.4);
    },
  },
  hips: {
    len: 5, face: 0, ground: true, pose: (p, u) => {
      p.body('hips', -0.03, 0, 0.05).body('chest', -0.03 + 0.02 * sin(u * 2), 0.05 * sin(u), -0.05).body('head', 0.02, 0.4 * sin(u), 0.05 * cos(u));
      p.arms(-0.35, 0.75, 0.25, 1.55).leg('L', 0, 0.12, 0.05).leg('R', 0.1, 0.08, 0.2);
    },
  },
  talk: {
    len: 3.2, face: 1, ground: true, pose: (p, u) => {
      p.body('chest', 0.03 + 0.03 * sin(u * 2), 0.12 * sin(u)).body('head', 0.09 * sin(u * 4), 0.12 * sin(u + 0.1), 0.07 * sin(u * 2));
      p.arm('L', 0.35 + 0.2 * sin(u * 2), 0.16, 1.15 + 0.35 * sin(u * 2 + 0.2), 0.1 + 0.2 * sin(u)).arm('R', 0.3 + 0.2 * sin(u * 2 + 0.5), 0.14, 1 + 0.4 * sin(u * 2 + 0.6), 0.1 - 0.25 * sin(u));
      p.leg('L', 0.02, 0.06, 0.06).leg('R', 0.02, 0.06, 0.1);
    },
  },
  walk: {
    len: 1, face: 0, ground: true, pose: (p, u) => {
      stride(p, u, 0.56, 0.78);
      p.body('hips', 0.03, 0.12 * sin(u), 0.05 * cos(u)).body('chest', 0.05, -0.22 * sin(u), -0.05 * cos(u)).body('head', -0.03 + 0.03 * cos(u * 2), 0.1 * sin(u), 0);
      p.arm('L', -0.62 * sin(u), 0.06, 0.4 + 0.3 * pos(-sin(u)), 0.12).arm('R', 0.62 * sin(u), 0.06, 0.4 + 0.3 * pos(sin(u)), 0.12);
    },
  },
  // bent under timber on one shoulder
  haul: {
    len: 1, face: 0, ground: true, pose: (p, u) => {
      stride(p, u, 0.5, 0.8);
      p.body('hips', 0.1, 0.08 * sin(u), 0.04 * cos(u)).body('chest', 0.08, -0.08 * sin(u), 0.06 - 0.04 * cos(u)).body('head', -0.05, 0.1, 0.16);
      p.arm('L', -0.5 * sin(u), 0.12, 0.45, 0.1).arm('R', 1.75, 0.2, 1.75, 0.2);
    },
  },
  // hoe, axe or mallet over the shoulder
  tote: {
    len: 1, face: 0, ground: true, pose: (p, u) => {
      stride(p, u, 0.56, 0.78);
      p.body('hips', 0.03, 0.1 * sin(u), 0.05 * cos(u)).body('chest', 0.04, -0.12 * sin(u), -0.05 * cos(u)).body('head', -0.03 + 0.03 * cos(u * 2), 0.12, 0);
      p.arm('L', -0.62 * sin(u), 0.06, 0.4 + 0.3 * pos(-sin(u)), 0.12).arm('R', 0.5 + 0.04 * sin(u * 2), 0.12, 2.05, 0.1, -1.25);
    },
  },
  // a staff or rod held upright in the fist
  staff: {
    len: 1, face: 0, ground: true, pose: (p, u) => {
      const f = 0.55 + 0.12 * sin(u), b = 1.05 - 0.1 * sin(u);
      stride(p, u, 0.52, 0.85);
      p.body('hips', 0.03, 0.1 * sin(u), 0.05 * cos(u)).body('chest', 0.04, -0.1 * sin(u), -0.05 * cos(u)).body('head', -0.04 + 0.03 * cos(u * 2), 0, 0);
      p.arm('L', -0.6 * sin(u), 0.06, 0.4 + 0.3 * pos(-sin(u)), 0.12).arm('R', f, 0.14, b, 0.05, f + b - 0.1);
    },
  },
  // standing about with the tools of the trade
  lean: {
    len: 5, face: 0, ground: true, pose: (p, u) => {
      p.x = 0.02;
      p.body('hips', 0, 0, 0.05).body('chest', 0.02 * sin(u * 2), 0.04 * sin(u), -0.05).body('head', 0.02, 0.5 * hold(u, 0.1, 0.2, 0.42, 0.5) - 0.4 * hold(u, 0.62, 0.7, 0.88, 0.96), 0.03);
      p.arm('R', 0.6, 0.16, 1.1, 0.05, 1.6).arm('L', -0.35, 0.72, 0.25, 1.5).leg('L', 0.02, 0.06, 0.04).leg('R', 0.12, 0.08, 0.22);
    },
  },
  sit: {
    len: 6, face: 0, ground: true, pose: (p, u) => {
      p.body('hips', -0.12).body('chest', 0.2 + 0.02 * sin(u * 2), 0.05 * sin(u)).body('head', -0.06, 0.45 * hold(u, 0.15, 0.25, 0.45, 0.55) - 0.35 * hold(u, 0.7, 0.78, 0.9, 0.98), 0.05 * sin(u));
      p.arms(0.8, 0.12, 0.5, 0.3).leg('L', 1.62, 0.08, 1.05, -0.1).leg('R', 1.5, 0.06, 0.75, -0.1);
    },
  },
  // by the fire, hands held out to it, nodding off
  warm: {
    len: 7, face: 3, ground: true, pose: (p, u) => {
      const nod = 0.22 * hold(u, 0.35, 0.7, 0.74, 0.8);
      p.body('hips', -0.1).body('chest', 0.22 + 0.03 * sin(u * 2), 0, 0.03 * sin(u)).body('head', nod - 0.02, 0.12 * sin(u), 0.05 * sin(u));
      p.arm('L', 1.12 + 0.05 * sin(u * 3), 0.16, 0.32, 0.18, -0.6).arm('R', 1.08 + 0.05 * sin(u * 3 + 0.3), 0.16, 0.38, 0.18, -0.6).legs(1.42, 0.1, 2.45, 1.3, 0);
    },
  },
  // the hoe comes up and bites the soil
  till: {
    len: 1.7, face: 0, ground: true, pose: (p, u) => {
      const up = hold(u, 0.02, 0.4, 0.46, 0.6), pull = hold(u, 0.62, 0.7, 0.85, 1);
      p.body('hips', 0.2 - 0.14 * up).body('chest', 0.42 - 0.42 * up + 0.05 * pull, -0.16).body('head', -0.12 + 0.1 * up, 0.1);
      p.arm('R', 0.5 + 1.05 * up - 0.25 * pull, 0.02, 0.22 + 0.5 * up + 0.2 * pull, 0.25).arm('L', 0.75 + 0.95 * up - 0.2 * pull, -0.05, 0.3 + 0.4 * up, 0.5);
      p.leg('L', 0.42, 0.06, 0.35).leg('R', -0.22, 0.08, 0.12, 0.05);
    },
  },
  // axe back over the shoulder, then round and into the trunk
  chop: {
    len: 1.25, face: 0, ground: true, pose: (p, u) => {
      const back = hold(u, 0, 0.42, 0.5, 0.62), bite = hold(u, 0.62, 0.64, 0.8, 0.98);
      p.body('hips', 0.06, -0.3 * back + 0.14 * bite).body('chest', 0.1 + 0.12 * bite, -0.45 * back + 0.35 * bite).body('head', 0, 0.5 * back - 0.3 * bite);
      p.arm('R', 1.05 + 1.25 * back, 0.1 + 0.3 * back, 0.35 + 1.2 * back, 0.2).arm('L', 1.1 + 0.9 * back, -0.05, 0.4 + 0.9 * back, 0.55);
      p.leg('L', 0.32, 0.12, 0.28).leg('R', -0.18, 0.14, 0.12, 0.04);
    },
  },
  hammer: {
    len: 0.8, face: 0, ground: true, pose: (p, u) => {
      const up = hold(u, 0, 0.45, 0.5, 0.62);
      p.body('hips', 0.14).body('chest', 0.22 - 0.16 * up, -0.1 * up).body('head', 0.06, 0);
      p.arm('R', 0.7 + 1.0 * up, 0.12, 0.45 + 1.25 * up, 0.12).arm('L', 0.95, 0.02, 0.5, 0.45).leg('L', 0.4, 0.1, 0.5).leg('R', -0.05, 0.12, 0.3, 0.02);
    },
  },
  // waiting on the float, then a twitch
  fish: {
    len: 6, face: 0, ground: true, pose: (p, u) => {
      const tug = hold(u, 0.6, 0.63, 0.66, 0.72) + 0.8 * hold(u, 0.76, 0.78, 0.82, 0.9), f = 0.75 + 0.03 * sin(u * 2) + 0.35 * tug, b = 0.5 + 0.2 * tug;
      p.body('hips', -0.02).body('chest', 0.06 - 0.12 * tug, -0.12).body('head', 0.14 - 0.1 * tug, 0.08 * sin(u));
      p.arm('R', f, 0.05, b, 0.18, f + b + 0.1 - 0.25 * tug).arm('L', 0.8 + 0.2 * tug, -0.02, 0.75 + 0.2 * tug, 0.45).leg('L', 0.16, 0.08, 0.12).leg('R', -0.1, 0.1, 0.06, 0.02);
    },
  },
  // the staff lifted to the sky and lowered with a bow
  pray: {
    len: 5, face: 1, ground: true, pose: (p, u) => {
      const up = hold(u, 0.05, 0.3, 0.6, 0.85), f = 0.75 + 1.25 * up, b = 0.7 - 0.45 * up;
      p.body('hips', 0.1 * (1 - up)).body('chest', 0.22 - 0.36 * up).body('head', 0.2 - 0.55 * up, 0.05 * sin(u));
      p.arm('R', f, 0.12 + 0.2 * up, b, 0, f + b - 0.12).arm('L', f, 0.12 + 0.3 * up, b, 0, -0.3 * up).leg('L', 0.08, 0.06, 0.1).leg('R', -0.03, 0.06, 0.06);
    },
  },
  wave: {
    len: 1.1, face: 1, ground: true, pose: (p, u) => {
      p.body('hips', 0, 0, 0.04).body('chest', -0.06, 0.05 * sin(u), 0.08).body('head', -0.12, 0, 0.1 + 0.04 * sin(u));
      p.arm('R', 0.25, 2.55, 0.25, -0.35 + 0.5 * sin(u), 0, 0.2 * sin(u)).arm('L', 0.08, 0.12, 0.4).leg('L', 0.02, 0.05, 0.04).leg('R', 0.04, 0.05, 0.16 + 0.05 * sin(u * 2));
    },
  },
  cheer: {
    len: 0.85, face: 1, ground: true, pose: (p, u) => {
      const j = pos(sin(u));
      p.y = 0.16 * j;
      p.body('hips', 0.05 - 0.05 * j).body('chest', -0.12 * j).body('head', -0.25 * j + 0.05);
      p.arms(0.35, 2.35 + 0.4 * j, 0.45 - 0.35 * j, 0.1).legs(0.35 * (1 - j) * pos(-sin(u)) + 0.05, 0.08, 0.7 * (1 - j) * pos(-sin(u)) + 0.05, 0.45 * j, 1);
    },
  },
  // stepping side to side with a clap over the head
  danceA: {
    len: 1.8, face: 1, ground: true, pose: (p, u) => {
      const s = sin(u), b = Math.abs(sin(u));
      p.x = 0.07 * s;
      p.y = 0.05 * Math.abs(cos(u));
      p.body('hips', 0.04, 0.25 * s, 0.1 * s).body('chest', -0.04, -0.2 * s, -0.16 * s).body('head', -0.08, 0.15 * s, 0.14 * s);
      p.arm('L', 0.4, 1.7 + 0.75 * s, 0.7 - 0.3 * s, 0.25).arm('R', 0.4, 1.7 - 0.75 * s, 0.7 + 0.3 * s, 0.25);
      p.leg('L', 0.5 * pos(-s), 0.1 + 0.05 * s, 0.9 * pos(-s) + 0.12 * b, 0.3 * pos(-s)).leg('R', 0.5 * pos(s), 0.1 - 0.05 * s, 0.9 * pos(s) + 0.12 * b, 0.3 * pos(s));
    },
  },
  // round and round with arms spread, then a stamp
  danceB: {
    len: 3.6, face: 1, ground: true, pose: (p, u) => {
      const k = (u * 4) % 1, s = sin(u * 4);
      p.spin = u * TAU;
      p.y = 0.05 * Math.abs(sin(u * 4));
      p.body('hips', 0.05, 0, 0.06 * s).body('chest', 0.05, 0.1 * s, -0.08 * s).body('head', -0.1, 0.2, 0.08 * s);
      p.arm('L', 0.2, 1.45 + 0.25 * s, 0.25).arm('R', 0.2, 1.45 - 0.25 * s, 0.25, 0.8 * hold(k, 0.1, 0.3, 0.6, 0.9));
      p.leg('L', 0.35 * pos(s), 0.1, 0.8 * pos(s) + 0.1).leg('R', 0.35 * pos(-s), 0.1, 0.8 * pos(-s) + 0.1);
    },
  },
  // dangling from a giant finger and thumb
  held: {
    len: 1.3, face: 2, ground: false, pose: (p, u) => {
      p.tip = 0.08 * sin(u);
      p.roll = 0.1 * sin(u + 0.2);
      p.body('hips', 0.22 + 0.08 * sin(u)).body('chest', 0.16, 0.12 * sin(u)).body('head', -0.5, 0.35 * sin(u));
      p.arm('L', 0.3 + 0.4 * sin(u), 2.2 + 0.25 * sin(u * 2), 0.5).arm('R', 0.3 - 0.4 * sin(u), 2.2 - 0.25 * sin(u * 2), 0.5);
      p.leg('L', 0.35 + 0.6 * sin(u), 0.1, 0.75 + 0.5 * cos(u), 0.4, 0).leg('R', 0.35 - 0.6 * sin(u), 0.1, 0.75 - 0.5 * cos(u), 0.4, 0);
    },
  },
  fly: {
    len: 0.62, face: 2, ground: false, pose: (p, u) => {
      p.body('chest', -0.25, 0.1 * sin(u)).body('head', -0.35, 0.2 * sin(u));
      p.arm('L', 0.5 * sin(u), 1.7 + 0.5 * cos(u), 0.35).arm('R', -0.5 * sin(u), 1.7 - 0.5 * cos(u), 0.35);
      p.leg('L', 0.25 + 0.65 * sin(u), 0.32, 0.5 + 0.3 * cos(u), 0.5, 0).leg('R', 0.25 - 0.65 * sin(u), 0.32, 0.5 - 0.3 * cos(u), 0.5, 0);
    },
  },
  swim: {
    len: 1.3, face: 0, ground: false, pose: (p, u) => {
      p.tip = 1.02;
      p.roll = 0.16 * sin(u);
      p.y = -0.02;
      p.body('chest', -0.12, 0.2 * sin(u)).body('head', -0.75, -0.1 * sin(u));
      for (const [s, o] of [['L', 0], ['R', 0.5]] as const) p.arm(s, 1.45 + 1.35 * sin(u + o), 0.3 + 0.25 * cos(u + o), 0.3 + 0.7 * pos(cos(u + o)));
      p.leg('L', 0.1 + 0.4 * sin(u * 2), 0.08, 0.3, 0.8, 0).leg('R', 0.1 - 0.4 * sin(u * 2), 0.08, 0.3, 0.8, 0);
    },
  },
  // sat down hard, seeing stars
  dazed: {
    len: 1.9, face: 3, ground: true, pose: (p, u) => {
      p.body('hips', -0.15, 0, 0.06 * sin(u)).body('chest', 0.14 + 0.07 * cos(u), 0, 0.1 * sin(u)).body('head', 0.12 + 0.26 * cos(u), 0, 0.3 * sin(u));
      p.arm('L', -0.25, 0.45, 0.1, 0, -0.5).arm('R', 1.55, 0.35, 2.05, 0.3).leg('L', 1.48, 0.14, 0.2, -0.35).leg('R', 1.56, 0.1, 0.45, -0.3);
    },
  },
  // gazing up, a hand to the brow, leaning back
  awe: {
    len: 4, face: 1, ground: true, pose: (p, u) => {
      p.body('hips', -0.06).body('chest', -0.16 + 0.02 * sin(u * 2)).body('head', -0.52, 0.12 * sin(u), 0.05);
      p.arm('R', 1.35, 0.45, 2.25, 0.42, -0.2).arm('L', 0.12, 0.2, 0.55, 0.05).leg('L', 0.12, 0.06, 0.06).leg('R', -0.14, 0.08, 0.1, 0.03);
    },
  },
  cower: {
    len: 0.7, face: 2, ground: true, pose: (p, u) => {
      const j = 0.02 * sin(u * 3);
      p.body('hips', 0.35).body('chest', 0.5 + j, j * 2).body('head', 0.3 + j);
      p.arm('L', 1.9, 0.35, 2.05 + j, 0.4).arm('R', 1.85, 0.35, 2.1 - j, 0.4).leg('L', 1.05, 0.15, 1.6).leg('R', 0.85, 0.15, 1.5);
    },
  },
  // down on their knees, arms out, again and again
  bow: {
    len: 2.6, face: 1, ground: true, pose: (p, u) => {
      const d = hold(u, 0.1, 0.42, 0.62, 0.92);
      p.body('hips', 0.1 + 0.85 * d).body('chest', 0.05 + 0.55 * d).body('head', -0.25 + 0.2 * d);
      p.arms(1.1 + 1.45 * (1 - d) + 0.9 * d, 0.35 - 0.1 * d, 0.2).legs(0.35 + 0.85 * d, 0.12, 2.15 + 0.2 * d, 1.1, 0);
    },
  },
};

/** Poses baked per loop, plus one more to run smoothly into the first. */
const FRAMES = 28;
export const CLIP_IDS = Object.keys(CLIPS) as ClipId[];
const ROWS = CLIP_IDS.length * (FRAMES + 1);
export const clipLen = (c: ClipId): number => CLIPS[c].len;
export const clipFace = (c: ClipId): number => CLIPS[c].face;

const m4 = new Matrix4(), e = new Euler(), q = new Quaternion(), v = new Vector3(), one = new Vector3(1, 1, 1);

/** Bone matrices for one body at one moment, moved to stand on the ground. Returns them with the foot joints' positions. */
export function solve(rig: FolkBone[], clip: ClipId, u: number, out: Matrix4[]): void {
  const C = CLIPS[clip], p = new Poser();
  C.pose(p, u);
  const hipY = rig[0]![3];
  const root = new Matrix4().makeTranslation(p.x * (hipY / 0.48), p.y, p.z).multiply(new Matrix4().makeRotationY(p.spin))
    .multiply(new Matrix4().makeTranslation(0, hipY, 0)).multiply(new Matrix4().makeRotationFromEuler(e.set(p.tip, 0, p.roll))).multiply(new Matrix4().makeTranslation(0, -hipY, 0));
  const world: Matrix4[] = [];
  rig.forEach(([name, parent, x, y, z], i) => {
    const r = p.rot.get(name) ?? [0, 0, 0], P = parent >= 0 ? rig[parent]! : null;
    const local = new Matrix4().compose(v.set(x - (P ? P[2] : 0), y - (P ? P[3] : 0), z - (P ? P[4] : 0)), q.setFromEuler(e.set(r[0], r[1], r[2])), one);
    world[i] = (P ? world[parent]!.clone() : root.clone()).multiply(local);
  });
  if (C.ground) {
    let low = Infinity;
    rig.forEach(([name, , , y], i) => {
      const touch = name.startsWith('foot') ? [[0, -y, -0.03], [0, -y, 0.085 * (y / 0.058)]] : name.startsWith('shin') ? [[0, -0.03, 0.02]] : name === 'hips' ? [[0, -0.075, -0.045]] : [];
      for (const t of touch) low = Math.min(low, v.set(t[0]!, t[1]!, t[2]!).applyMatrix4(world[i]!).y);
    });
    for (const w of world) w.elements[13]! -= low - p.y;
  }
  rig.forEach(([, , x, y, z], i) => out[i]!.copy(world[i]!).multiply(m4.makeTranslation(-x, -y, -z)));
}

/** How far one full walking cycle carries a body (model units), so the feet never slide. */
export function strideOf(rig: FolkBone[], clip: ClipId): number {
  const i = rig.findIndex((b) => b[0] === 'footL'), M = rig.map(() => new Matrix4()), [, , x, , z] = rig[i]!;
  let far = -Infinity, near = Infinity;
  for (let f = 0; f < 32; f++) {
    solve(rig, clip, f / 32, M);
    const at = v.set(x, 0, z).applyMatrix4(M[i]!).z;
    far = Math.max(far, at);
    near = Math.min(near, at);
  }
  return (far - near) * 2 * 0.94;
}

/** Every body's every pose: three texels (a 3×4 matrix) a bone across, one row a frame. */
export function bake(rigs: FolkBone[][]): { map: DataTexture; row(variant: number, clip: ClipId, u: number): number } {
  const nb = rigs[0]!.length, w = nb * 3, h = ROWS * rigs.length, data = new Uint16Array(w * h * 4), M = rigs[0]!.map(() => new Matrix4()), half = DataUtils.toHalfFloat;
  let r = 0;
  for (const rig of rigs)
    for (const c of CLIP_IDS)
      for (let f = 0; f <= FRAMES; f++, r++) {
        solve(rig, c, (f % FRAMES) / FRAMES, M);
        M.forEach(({ elements: E }, b) => {
          for (let k = 0; k < 3; k++) for (let j = 0; j < 4; j++) data[(r * w + b * 3 + k) * 4 + j] = half(E[j * 4 + k]!);
        });
      }
  const map = new DataTexture(data, w, h, RGBAFormat, HalfFloatType);
  map.minFilter = map.magFilter = LinearFilter;
  map.needsUpdate = true;
  const at = Object.fromEntries(CLIP_IDS.map((c, i) => [c, i * (FRAMES + 1)])) as Record<ClipId, number>;
  return { map, row: (i, c, u) => (i * ROWS + at[c] + 0.5 + (u - Math.floor(u)) * FRAMES) / h };
}
