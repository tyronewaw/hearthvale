import type { PetKind } from '../sim/pet';
import { type Body, type Mood, type Pose, type Side, type V3, PI, abs, cos, floorMod, hash, keys, max, min, mix, sin, smooth, stroke, tremor } from './creature-pose';

/**
 * The little things a creature does while it stands about. Each is laid over the way it is standing, so breath and sway go on
 * underneath, and each has its own length. Nothing in them is held: a stretch creeps on and trembles, the two sides are
 * never alike, and every part of the body sets off after the one before it and is let go of in the same order.
 */
export type Fidget = 'scratch' | 'wing' | 'shake' | 'head' | 'yawn' | 'chest' | 'hips' | 'ground';

/** It thinks of something once in every turn of this many seconds, if at all, a moment after the turn begins. */
export const FIDGET = 7.6, FIDGET_IN = 0.3;

/** What it does in turn `k`, or nothing. */
export function fidget(kind: PetKind, stage: number, k: number): Fidget | null {
  const h = hash(k + (kind === 'sheep' ? 7 : 0)), of = (list: readonly (readonly [number, Fidget])[]) => list.find(([to]) => h < to)?.[1] ?? null;
  if (kind === 'chicken') return of([[0.36, 'scratch'], [0.55, 'wing'], [0.72, 'shake']]);
  return of(stage ? [[0.18, 'head'], [0.33, 'yawn'], [0.52, kind === 'monkey' ? 'chest' : 'hips'], [0.68, 'ground']] : [[0.2, 'head'], [0.38, 'yawn'], [0.68, 'ground']]);
}

/** How long each goes on (seconds), for a baby, the young and the old. */
const SECS: Record<Fidget, (kind: PetKind) => readonly [number, number, number]> = {
  yawn: (k) => (k === 'sheep' ? [3.4, 4.9, 6.6] : [3.3, 4.6, 5.8]),
  head: (k) => [2.6, 2.9, k === 'sheep' ? 3.8 : 3.4],
  ground: (k) => [3.6, 4.6, k === 'sheep' ? 6 : 5.4],
  chest: () => [3.6, 3.7, 4.3],
  hips: () => [5, 5, 6.7],
  scratch: () => [2.8, 3.3, 3.6],
  wing: () => [2.4, 3.1, 3.5],
  shake: () => [1.4, 1.7, 1.9],
};
export const fidgetSecs = (f: Fidget, kind: PetKind, stage: number): number => SECS[f](kind)[stage]!;

const other = (s: Side): Side => (s === 'L' ? 'R' : 'L');
type Little = (p: Pose, t: number, m: Mood, a: Body, s: Side) => void;

/** Do it: `t` seconds into it, using this side more than the other. */
export function fidgeting(f: Fidget, p: Pose, t: number, m: Mood, a: Body, s: Side): void {
  // each is written for the young one; the others take longer over it or less
  const [, own] = SECS[f](a.kind), mine = SECS[f](a.kind)[a.stage]!;
  LITTLE[f](p, (t * own) / mine, m, a, s);
}

/** A yawn that starts at `a`, gapes from `b` to `c` and is over by `d`, with the eyes shutting as it opens. */
function gape(p: Pose, t: number, a: number, b: number, c: number, d: number, wide = 1): void {
  const o = keys(t, a, 0, mix(a, b, 0.45), 0.2, b, 0.88, c, 1, mix(c, d, 0.55), 0.3, d, 0) * wide;
  p.jaw = max(p.jaw, o);
  p.lid = mix(p.lid, 1.1, keys(t, a - 0.3, 0, a + 0.1, 0.45, b, 1, c, 1, d, 0.35, d + 0.5, 0));
  p.brow = [p.brow[0] + o * 1.2, p.brow[1] - o * 0.35];
  p.squint = max(p.squint, o * 0.75);
}

/** Smacks its lips after it, twice. */
const smack = (p: Pose, t: number, at: number) => {
  p.jaw = max(p.jaw, keys(t, at, 0, at + 0.12, 0.17, at + 0.24, 0.01, at + 0.38, 0.13, at + 0.54, 0));
  p.smile += keys(t, at, 0, at + 0.4, 0.5, at + 0.9, 0);
};

const LITTLE: Record<Fidget, Little> = {
  yawn(p, t, m, a, s) {
    (a.kind === 'sheep' ? yawnSheep : a.stage === 0 ? yawnBaby : a.stage === 1 ? yawnApe : yawnOld)(p, t, m, a, s);
  },

  /** Scratches its head: a burst, a new place, another burst. An ape's fingers do the work; a sheep holds still and rubs against them. */
  head(p, t, _m, a, s) {
    const g = s === 'L' ? 1 : -1, { head, top, kind, stage } = a, K = (...k: number[]) => keys(t, ...k), ram = kind === 'sheep';
    const on = K(0, 0, 0.5, 1, 2.3, 1, 2.8, 0), lean = K(0, 0, 0.35, 0.7, 0.6, 1, 2.2, 0.9, 2.6, -0.1, 2.9, 0);
    const go = K(0.5, 0, 0.6, 1, 1.25, 1, 1.35, 0) + K(1.5, 0, 1.6, 1, 2.2, 1, 2.3, 0), beat = floorMod(t * (ram ? 3.6 : 4.9)), st = (stroke(beat, 0.42) * 2 - 1) * go, spot = K(1.25, 0, 1.55, 1);
    const baby = stage === 0;
    const at: V3 = baby
      ? [g * (ram ? 0.142 : 0.165), head.y + (ram ? 0.075 : 0.085) + spot * 0.012 + st * 0.008, head.z + 0.012 - spot * 0.02 + st * 0.016]
      : ram
      ? [g * (head.x + [0, 0.155, 0.17][stage]!), top * [0, 0.93, 0.95][stage]! - st * 0.012, head.z - 0.045]
      : [g * (head.x + 0.088 - spot * 0.008), top * 0.975 + spot * 0.012 + st * 0.007, head.z - 0.005 - spot * 0.032 + st * 0.019];
    p.over(s, at, on, 'head', baby ? 0.7 : 0);
    if (baby) p.turn('hand' + s, on, 0.1, 0, -g * (ram ? 1.05 : 1.0) + g * st * 0.12);
    p.grip[s] = mix(p.grip[s], ram ? 0.3 : 0.42 - st * 0.18, on);
    // the shoulder comes up to it, the head tips into it, and the weight goes over to the other leg
    p.add('clav' + s, 0, 0, g * 0.16 * on);
    p.hips(-g * 0.05 * lean, -0.02 * lean, 0, 0, 0, g * 0.025 * lean);
    p.add('spine', 0.03 * lean, 0, g * 0.05 * lean).add('chest', 0.02 * lean, -g * 0.06 * lean, g * 0.03 * lean);
    p.add('neck', 0.05 * lean, 0, -g * 0.08 * lean).add('head', 0.08 * lean + st * (ram ? 0.07 : 0.018), -g * 0.1 * lean, -g * ((baby ? 0.32 : ram ? 0.2 : 0.17) * lean + st * (ram ? 0.05 : 0.02)));
    // and a shake of it when that's done
    p.add('head', 0, sin(t * 30) * K(2.35, 0, 2.45, 0.09, 2.6, 0.06, 2.85, 0));
    p.lid = mix(p.lid, 0.62, K(0.4, 0, 0.8, 1, 2.1, 1, 2.5, 0));
    p.squint = max(p.squint, 0.35 * on);
    p.smile += 0.4 * K(0.5, 0, 0.9, 1, 2.4, 1, 2.9, 0);
    p.brow = [p.brow[0] + 0.5 * on, p.brow[1]];
    p.look *= 1 - 0.9 * on;
    if (ram) for (let i = 0; i < 5; i++) p.add('tail' + i, 0, st * 0.06);
  },

  /** Something on the ground: down on its haunches to prod at it. An ape sniffs its finger afterwards; a sheep noses at it and has a nibble. */
  ground(p, t, m, a, s) {
    const g = s === 'L' ? 1 : -1, o = other(s), { L, hipY, shoulder, head, kind, stage } = a, K = (...k: number[]) => keys(t, ...k), old = kind === 'monkey' && stage === 2;
    // the head sees it first, the hips go down, and coming up they lead
    const see = K(0, 0, 0.3, 1, 0.8, 0.3, 1.2, 0), down = K(0.25, 0, 1.05, 1, 1.4, 0.94, 2.9, 1, 3.7, 0.12, 4.1, 0), back = K(0.4, 0, 1.15, 1, 3.0, 1.03, 3.9, 0.1, 4.3, 0);
    p.add('head', 0.32 * see, g * 0.1 * see, 0);
    if (kind === 'sheep') {
      // nose down to it, hands on its knees, and it turns out to be good to eat
      const nose = K(0.35, 0, 1.2, 1, 2.6, 1, 3.4, 0.1, 3.8, 0), sniff = sin(t * 34) * K(1.2, 0, 1.3, 1, 1.9, 1, 2.0, 0), bite = K(2.0, 0, 2.12, 1, 2.3, 0), chew = K(2.35, 0, 2.6, 1, 4.1, 1, 4.6, 0);
      p.hips(0, -[0.34, 0.4, 0.36][stage]! * down - bite * 0.03, -0.2 * down, [0.5, 0.72, 0.56][stage]! * down, 0, 0);
      p.add('spine', [0.22, 0.32, 0.2][stage]! * back).add('chest', [0.14, 0.24, 0.14][stage]! * back, g * 0.05 * back).add('neck', [0.0, 0.1, -0.1][stage]! * nose + 0.06 * bite).add('head', ([-0.12, -0.1, -0.16][stage]! + bite * 0.14) * nose + sniff * 0.02, g * 0.12 * K(1.2, 0, 1.6, 1, 2.0, -0.4, 2.5, 0), -g * 0.1 * nose);
      for (const [q, h] of [[s, 1], [o, -1]] as const) p.over(q, [g * h * (shoulder.x * 0.86), hipY * 0.5 + (h > 0 ? 0.015 : 0), L * 0.5 + 0.02], down * (h > 0 ? 1 : 0.96), null, 0.3);
      p.jaw = max(p.jaw, bite * 0.4 + chew * (0.1 + 0.09 * sin(t * 15)));
      p.chew = chew * g * 0.6;
      p.smile += chew * 0.4;
      p.fist = mix(p.fist, 0.15, down);
      p.look = 1 - K(0, 0, 0.3, 1, 2.9, 1, 3.6, 0);
      return;
    }
    const prod = K(1.25, 0, 1.36, 1, 1.5, 0, 1.75, 0, 1.86, 1, 2.05, 0), smell = K(2.35, 0, 2.95, 1, 3.5, 1, 4.0, 0), floor = m.ground(-0, L + 0.06);
    p.hips(g * 0.03 * down, (old ? -0.14 : -0.36) * down, -0.12 * down, (old ? 0.06 : 0.42) * down, 0, 0);
    p.add('spine', (old ? 0.12 : 0.28) * back - 0.1 * smell).add('chest', 0.14 * back, -g * 0.12 * down).add('neck', (old ? 0.2 : -0.1) * back).add('head', (old ? 0.36 : 0.06) * back - 0.18 * smell, g * 0.12 * K(1.5, 0, 1.75, 1, 2.0, -1, 2.4, 0), -g * 0.22 * K(1.0, 0, 1.4, 1, 2.1, 1, 2.6, 0) + g * 0.1 * smell);
    if (!old) p.over(o, [-g * shoulder.x * 0.86, hipY * 0.58, L * 0.45 + 0.06], K(0.35, 0, 1.0, 1, 3.3, 1, 3.9, 0)); // the other hand on its knee
    // one finger out at it, a second look, once more; then up to the nose
    p.over(s, [g * 0.045, floor + 0.12 - prod * 0.045, L + 0.03 + prod * 0.02], K(0.6, 0, 1.2, 1, 2.3, 1, 2.9, 0));
    p.over(s, [g * 0.05, head.y - 0.055, head.z + 0.2], smell, 'head');
    p.grip[s] = mix(p.grip[s], 0.62, K(0.6, 0, 1.1, 1, 3.4, 1, 4.0, 0));
    p.brow = [p.brow[0] + K(0, 0, 0.3, 1.1, 1.2, 0.2, 1.5, 0.9, 2.4, 0.3, 3.0, -0.4, 3.4, 0.9, 4.2, 0), p.brow[1] + K(1.0, 0, 1.3, 0.35, 2.2, 0.3, 2.8, 0.5, 3.4, 0)];
    p.lid = mix(p.lid, 0.45, smell);
    p.smile += K(3.2, 0, 3.6, 0.5, 4.6, 0);
    p.look = 1 - K(0, 0, 0.25, 1, 3.4, 1, 4.1, 0);
  },

  /** Up to its full height, a drum roll on its chest, a long look to see who heard, a shorter one, and down. */
  chest(p, t, _m, a, s) {
    const g = s === 'L' ? 1 : -1, { chest, stage } = a, K = (...k: number[]) => keys(t, ...k), old = stage === 2;
    const dip = K(0, 0, 0.3, 1, 0.6, 0), up = K(0.25, 0, 0.8, 1, 2.95, 1, 3.35, 0), roll = K(0.8, 0, 0.88, 1, 1.6, 1, 1.7, 0) + K(2.45, 0, 2.53, 0.85, 2.9, 0.85, 3.0, 0), glare = K(1.65, 0, 1.95, 1, 2.3, 1, 2.5, 0);
    const h = p.hipR[0], hz = p.hip[2], hy = p.hip[1];
    p.hipR[0] = mix(h, -0.07, up) + dip * 0.12;
    p.hip = [p.hip[0] * (1 - up * 0.6), mix(hy, 0.0, up) - dip * 0.12 - K(3.2, 0, 3.4, 0.1, 3.7, 0), mix(hz, 0.02, up)];
    const [sp, ch, ne, he] = (['spine', 'chest', 'neck', 'head'] as const).map((b) => p.r[b]![0]) as [number, number, number, number];
    // each blow shakes the frame it lands on
    const rate = old ? 2.9 : 3.5, u = floorMod(t * rate), v = floorMod(t * rate + 0.5), blow = (x: number) => (x < 0.3 ? (x / 0.3) ** 2 : 1 - smooth(0.42, 1, x)), hitS = blow(u) * roll, hitO = blow(v) * roll, jolt = (hitS + hitO) * 0.02;
    p.set('spine', mix(sp, -0.08, up) - 0.05 * glare).set('chest', mix(ch, -0.15, up) + jolt, g * (0.1 * glare - 0.03 * (hitS - hitO)), g * 0.03 * (hitS - hitO));
    p.set('neck', mix(ne, -0.05, up)).set('head', mix(he, -0.2, up) + 0.18 * glare - jolt, g * K(1.6, 0, 1.95, 0.34, 2.15, 0.3, 2.5, -0.12, 3.2, 0), -g * 0.08 * glare);
    p.both('clav', 0, 0, 0.12 * up + 0.08 * glare);
    const x = old ? 0.125 : 0.112, z = old ? 0.215 : 0.175, w = K(0.35, 0, 0.8, 1, 2.95, 1, 3.3, 0), rest = glare * 0.09;
    for (const [q, k, hit] of [[s, g, hitS], [other(s), -g, hitO]] as const) {
      const off = (1 - hit) * mix(0.05, 0.13, min(1, roll)) + rest;
      p.over(q, [k * (x + off * 0.75), chest.y - 0.06 + off * 0.2 + (k === g ? 0.012 : -0.012) - rest * 0.8, z + off], w, 'chest', 0.55 + 0.25 * (1 - hit));
      p.grip[q] = mix(p.grip[q], 0.8, w);
    }
    p.jaw = max(p.jaw, K(0.75, 0, 0.95, 0.5, 1.6, 0.6, 1.85, 0.12, 2.4, 0.1, 2.6, 0.45, 2.95, 0.4, 3.2, 0));
    p.brow = [p.brow[0] + 0.3 * up - 0.9 * glare, p.brow[1] + 0.8 * glare];
    p.squint = max(p.squint, 0.3 * glare);
    p.look *= 1 - up;
  },

  /** Surveys its land: one fist planted on its hip, looking it over a stretch at a time, and pleased with what it sees. */
  hips(p, t, _m, a, s) {
    const g = s === 'L' ? 1 : -1, o = other(s), { shoulder, hipY, head, stage } = a, K = (...k: number[]) => keys(t, ...k), old = stage === 2;
    const on = K(0, 0, 0.5, 1, 4.3, 1, 4.8, 0), look = K(0.35, 0, 0.75, 1, 1.75, 1.08, 2.25, -0.9, 3.25, -1, 3.7, 0.12, 4.4, 0.08, 4.9, 0), body = K(0.45, 0, 1.05, 1, 1.85, 1.08, 2.6, -0.9, 3.35, -1, 4.0, 0.1, 4.9, 0), chin = K(3.35, 0, 3.75, 1, 4.25, 0.9, 4.6, 0);
    p.over(s, [g * (shoulder.x * 1.02 + (old ? 0.06 : 0.05)), hipY + (old ? 0.02 : 0.045), old ? -0.02 : 0.035], on, null, old ? 0.35 : 0);
    p.grip[s] = mix(p.grip[s], 0.9, on);
    // the weight goes over to that side, and round with the look; the foot on the other side taps
    p.hips(g * (0.07 * on - 0.03 * body), -0.02 * on, 0, -0.02 * on, g * 0.08 * body, -g * 0.04 * on);
    p.add('spine', -0.03 * on, g * 0.06 * body, g * 0.05 * on).add('chest', -0.07 * on - 0.08 * chin, g * 0.18 * body, g * 0.03 * on).add('neck', -0.02 * on, g * 0.16 * look).add('head', -0.04 * on - 0.16 * chin + K(4.2, 0, 4.4, 0.12, 4.7, 0), g * 0.42 * look, -g * 0.05 * look);
    p.foot[o === 'L' ? 'pL' : 'pR'] = 0;
    const tap = max(0, sin((t - 2.4) * PI * 2 * 2.2)) * K(2.4, 0, 2.5, 1, 3.2, 1, 3.3, 0);
    p.add('toes' + o, -tap * 0.35);
    if (old) {
      // the other hand strokes its beard while it thinks about it
      const pull = keys(t, 0.9, 0, 1.5, 1, 1.75, 0, 2.4, 1, 2.65, 0.1, 3.4, 1);
      p.over(o, [-g * 0.035, head.y - 0.105 - pull * 0.075, head.z + 0.16 - pull * 0.03], K(0.35, 0, 0.9, 1, 3.4, 1, 4.0, 0), 'head', 0.35);
      p.grip[o] = mix(p.grip[o], 0.45 + 0.15 * pull, on);
    } else p.arm(o, 0.7 * on, [0.22 - 0.1 * body, 0, -0.1], -0.4);
    p.lid = mix(p.lid, 0.42, on);
    p.brow = [p.brow[0] + 0.5 * chin, p.brow[1] + 0.25 * on * (1 - chin)];
    p.smile += 0.55 * K(3.4, 0, 3.8, 1, 4.7, 0.8, 5, 0);
    p.look = 1 - on;
  },

  /** Rakes at the ground: once with one foot, twice with the other, once more with the first; then back a step to see what turned up. */
  scratch(p, t, _m, a, s) {
    const { L } = a, K = (...k: number[]) => keys(t, ...k), long = 0.36, k = Math.floor((t - 0.35) / long), going = t > 0.35 && k < 4, f: Side = k === 1 || k === 2 ? other(s) : s, g = f === 'L' ? 1 : -1, u = going ? floorMod((t - 0.35) / long) : 0;
    const on = K(0, 0, 0.35, 1, 1.75, 1, 2.0, 0), look = K(1.8, 0, 2.1, 1, 2.75, 1, 3.15, 0), size = L / 0.4;
    const peck = (at: number) => K(at, 0, at + 0.07, 1, at + 0.12, 1, at + 0.26, 0), tap = peck(2.45) + peck(2.68);
    // the weight goes over to the other leg just before each foot is lifted
    const lean = (x: number) => (x < 0.35 ? 0 : [0, 1, 2, 3].reduce((w, i) => w + (i === 1 || i === 2 ? 1 : -1) * smooth(0.35 + i * long - 0.12, 0.35 + i * long + 0.04, x) * (1 - smooth(0.35 + (i + 1) * long - 0.12, 0.35 + (i + 1) * long + 0.04, x)), 0));
    p.hips((s === 'L' ? 1 : -1) * 0.13 * lean(t) * on, -0.07 * on - 0.16 * look - 0.08 * tap, -0.02 * on - 0.12 * look, 0.14 * on + 0.42 * look + 0.08 * tap, 0, 0);
    if (going) {
      // up and forward, claws down, a quick hard rake back along the ground, and a flick
      const z = keys(u, 0, 0, 0.36, 0.085, 0.42, 0.085, 0.72, -0.11, 0.8, -0.115, 1, 0) * size, y = keys(u, 0, 0, 0.18, 0.055, 0.42, 0.004, 0.72, 0.004, 0.84, 0.05, 1, 0) * size;
      p.foot[f] = [p.foot[f][0] - g * 0.012, y, p.foot[f][2] + z];
      p.foot[f === 'L' ? 'pL' : 'pR'] = keys(u, 0, 0, 0.2, 0.5, 0.4, 0.05, 0.72, 0.45, 0.85, 0.9, 1, 0);
      p.add('toes' + f, keys(u, 0, 0, 0.2, 0.9, 0.4, -0.1, 0.55, 0.5, 0.85, 0.9, 1, 0));
      p.rake[f] = 1;
      const kick = keys(u, 0.4, 0, 0.7, 1, 1, 0);
      p.add('chest', 0.03 * kick, g * 0.05 * kick).add('head', -0.06 * kick);
    }
    // two short steps back, one foot after the other, and a good look, first out of one eye and then the other, and a peck at it
    const one = (from: number, to: number, x: number) => K(from, 0, from + 0.2, x, to, x, to + 0.2, 0) * size, high = (at: number) => sin(PI * smooth(at, at + 0.2, t)) * 0.05 * size;
    p.foot[s] = [p.foot[s][0], p.foot[s][1] + high(1.76) + high(2.86), p.foot[s][2] - one(1.76, 2.86, 0.075)];
    p.foot[other(s)] = [p.foot[other(s)][0], p.foot[other(s)][1] + high(1.92) + high(3.04), p.foot[other(s)][2] - one(1.92, 3.04, 0.07)];
    p.hip[2] -= (K(1.74, 0, 2.1, 0.058, 2.88, 0.058, 3.24, 0) * size) / L;
    p.add('spine', 0.05 * on + 0.16 * look).add('chest', 0.14 * look + 0.1 * tap).add('neck', 0.1 * on + 0.36 * look + 0.36 * tap).add('head', 0.02 * look + 0.1 * tap, (s === 'L' ? 1 : -1) * K(1.9, 0, 2.02, 0.55, 2.2, 0.55, 2.29, -0.45, 2.4, -0.4, 2.46, 0), (s === 'L' ? -1 : 1) * K(1.9, 0, 2.02, 0.2, 2.2, 0.2, 2.29, -0.2, 2.45, 0));
    p.jaw = max(p.jaw, tap * 0.3);
    // wings out a little to keep her balance
    p.both('arm', p.r.armL![0], 0, p.r.armL![2] + 0.16 * on + (going ? 0.1 * abs(sin(u * PI)) : 0));
    p.look = 1 - K(0, 0, 0.3, 1, 2.8, 1, 3.2, 0);
  },

  /** A wing and the leg on the same side, pushed down and back as far as they'll go. */
  wing(p, t, _m, a, s) {
    const g = s === 'L' ? 1 : -1, { L } = a, K = (...k: number[]) => keys(t, ...k), T = tremor(t, 3) * K(1.2, 0, 1.6, 1, 2.2, 1, 2.35, 0);
    // she sways onto the other leg, the wing opens from the shoulder outwards, the leg follows, and all of it shuts with a snap
    const lean = K(0, 0, 0.5, 1, 2.3, 1.05, 2.8, 0), arm = K(0.25, 0, 0.95, 0.85, 2.2, 1, 2.45, 0.05, 2.6, 0), fore = K(0.4, 0, 1.15, 0.85, 2.2, 1, 2.42, 0), hand = K(0.6, 0, 1.35, 0.85, 2.2, 1, 2.5, 0), leg = K(0.4, 0, 1.2, 0.9, 2.15, 1, 2.6, 0);
    p.hips(-g * 0.13 * lean, -0.05 * lean, 0.02 * lean, 0.1 * leg, g * 0.08 * leg, g * 0.09 * lean);
    p.turn('arm' + s, arm, 0.58, 0, g * (0.3 + 0.03 * T)).turn('fore' + s, fore, 0.02, 0, g * 0.06).turn('hand' + s, hand, 0.14, 0, g * (0.16 + 0.05 * T));
    p.add('spine', 0, 0, g * 0.05 * lean).add('chest', 0.03 * arm, -g * 0.08 * arm, g * 0.06 * lean).add('neck', -0.02, -g * 0.05 * arm, 0).add('head', -0.03 * arm, g * K(0.5, 0, 0.7, 0.25, 1.5, 0.3, 1.6, -0.1, 2.4, 0), -g * 0.1 * lean);
    p.foot[s] = [p.foot[s][0] + g * 0.045 * leg, 0.03 * L * leg + K(0.4, 0, 0.7, 0.03, 1.1, 0) , p.foot[s][2] - (0.4 * L + 0.004 * T) * leg];
    p.foot[s === 'L' ? 'pL' : 'pR'] = 0.95 * leg;
    p.set('toes' + s, 0.5 * leg);
    p.rake[s] = leg > 0.02 ? 1 : 0;
    // the tail fans over to that side, and she settles her feathers afterwards
    for (let i = 0; i < 3; i++) p.add('tail' + i, 0.05 * leg, g * 0.1 * leg);
    const ruffle = sin(t * 36) * K(2.55, 0, 2.65, 1, 2.8, 0.6, 3.05, 0);
    p.add('chest', 0, ruffle * 0.05);
    p.lid = mix(p.lid, 0.7, K(1.0, 0, 1.5, 1, 2.2, 1, 2.4, 0));
    p.look = 1 - lean;
  },

  /** Shakes herself out from the neck to the tail, every feather on end, and comes out of it sleek and a little surprised. */
  shake(p, t, _m, a) {
    const { stage } = a, K = (...k: number[]) => keys(t, ...k), W = PI * 2 * [8, 6.6, 5.6][stage]!, crouch = K(0, 0, 0.32, 1, 0.9, 0.8, 1.35, 0), wave = (late: number) => sin((t - late) * W) * K(0.28 + late, 0, 0.42 + late, 1, 0.8 + late, 0.75, 1.25 + late, 0);
    p.hips(0, -0.1 * crouch + K(1.2, 0, 1.4, 0.03, 1.7, 0), 0, 0.12 * crouch, wave(0.1) * 0.13, wave(0.12) * 0.05);
    p.add('spine', 0.04 * crouch, wave(0.07) * 0.1).add('chest', 0.1 * crouch, wave(0.04) * 0.28, wave(0.05) * 0.08).add('neck', 0.3 * crouch, wave(0.01) * 0.24).add('head', -0.16 * crouch - K(1.25, 0, 1.42, 0.1, 1.7, 0), wave(0) * 0.42, -wave(0.02) * 0.24);
    const puff = K(0, 0, 0.3, 0.14, 0.5, 0.24, 0.95, 0.2, 1.35, 0), loose = (g: number) => puff + g * wave(0.06) * 0.13;
    p.r.armL = [p.r.armL![0], 0, p.r.armL![2] + loose(1)];
    p.r.armR = [p.r.armR![0], 0, p.r.armR![2] - loose(-1)];
    for (let i = 0; i < 3; i++) p.add('tail' + i, -0.08 * crouch, wave(0.16 + i * 0.03) * 0.2);
    p.lid = mix(p.lid, 1, K(0.2, 0, 0.36, 1, 1.1, 1, 1.25, 0));
    p.brow = [p.brow[0] + K(1.2, 0, 1.35, 1, 1.7, 0), p.brow[1]];
    p.look = 1 - crouch;
  },
};

/** The young ape: gathers itself up, pushes one bent arm up over its head and the other elbow back a moment later, creeps a little further, yawns, and lets go from the elbows. */
const yawnApe: Little = (p, t, _m, _a, s) => {
  const g = s === 'L' ? 1 : -1, o = other(s), K = (...k: number[]) => keys(t, ...k), T = tremor(t) * K(1.8, 0, 2.35, 1, 2.6, 1, 2.8, 0);
  p.hips(g * K(0, 0, 0.5, -0.04, 1.6, 0.08, 2.6, 0.13, 3.3, -0.02, 4.4, 0), K(0, 0, 0.45, -0.08, 1.45, 0.0, 2.6, 0.03, 3.3, -0.1, 3.9, -0.015, 4.5, 0), 0, K(0, 0, 0.45, 0.1, 1.5, -0.05, 2.6, -0.11, 3.28, 0.13, 4.0, 0.02, 4.5, 0), -g * K(0.5, 0, 1.6, 0.06, 2.6, 0.08, 3.4, 0), -g * K(0.5, 0, 1.6, 0.05, 2.6, 0.07, 3.35, -0.02, 4.2, 0));
  p.add('spine', K(0, 0, 0.5, 0.13, 1.55, -0.08, 2.6, -0.18, 3.33, 0.17, 4.1, 0.02, 4.6, 0), 0, g * K(0.5, 0, 1.6, 0.08, 2.6, 0.14, 3.35, -0.02, 4.4, 0));
  p.add('chest', K(0, 0, 0.55, 0.11, 1.65, -0.11, 2.6, -0.23, 3.4, 0.15, 4.1, 0.01, 4.6, 0), -g * K(0.6, 0, 1.7, 0.1, 2.6, 0.17, 3.42, 0), g * K(0.6, 0, 1.7, 0.09, 2.6, 0.16, 3.4, -0.02, 4.3, 0));
  p.add('neck', K(0, 0, 0.5, 0.09, 1.8, -0.04, 2.6, -0.1, 3.45, 0.12, 4.2, 0), 0, g * K(0.8, 0, 1.9, 0.06, 2.6, 0.09, 3.5, 0));
  p.add('head', K(0, 0, 0.5, 0.18, 1.05, 0.08, 1.9, -0.18, 2.6, -0.3, 3.4, 0.22, 4.1, 0.03, 4.6, 0) + T * 0.012, -g * K(0.6, 0, 1.9, 0.1, 2.6, 0.15, 3.45, -0.06, 3.8, 0.09, 4.15, -0.05, 4.5, 0), g * K(0.7, 0, 1.9, 0.12, 2.6, 0.19, 3.5, -0.04, 4.2, 0));
  p.both('clav', 0, 0, p.r.clavL![2] + K(0, 0, 0.5, 0.12, 1.5, 0.26, 2.6, 0.36, 3.2, -0.08, 3.8, 0));
  // the first arm goes up elbow first and never quite straightens; the other fist stays low a while and ends up behind its ear
  const near = K(0, 0, 0.42, 1, 0.8, 1, 1.4, 0), up = K(0.45, 0, 1.3, 0.72, 2.55, 1, 2.7, 0.97, 3.25, 0), un = K(0.75, 0, 1.6, 0.7, 2.5, 1, 2.75, 0.85, 3.0, 0.25, 3.6, 0);
  p.arm(s, near, [-0.6, 0, -0.2], -1.95, [0.25, 0, 0]).arm(o, K(0.12, 0, 0.6, 1, 1.15, 1, 1.85, 0), [-0.4, 0, -0.1], -1.6, [0.25, 0, 0]);
  p.turn('arm' + s, up, -0.42, 0, g * (1.86 + 0.02 * T)).turn('fore' + s, max(un, up * 0.999), mix(-1.9, -0.72, un) + 0.03 * T).turn('hand' + s, max(un, up), mix(0.3, -0.35, un));
  const bend = K(0.85, 0, 1.8, 0.78, 2.6, 1, 2.8, 0.95, 3.4, 0.0), fold = K(0.9, 0, 1.6, 0.95, 2.8, 1, 3.6, 0);
  p.turn('arm' + o, bend, -1.35, 0, -g * (0.82 + 0.02 * T)).turn('fore' + o, fold, -2.15).turn('hand' + o, fold, 0.35);
  // dropped, they swing past where they hang and come to rest
  p.add('arm' + s, K(3.05, 0, 3.42, 0.26, 3.82, -0.14, 4.2, 0.05, 4.6, 0)).add('arm' + o, K(3.2, 0, 3.58, 0.22, 3.98, -0.12, 4.35, 0.03, 4.6, 0));
  p.grip[s] = K(0, 0.3, 0.45, 0.9, 1.4, 0.6, 2.0, 0.95, 2.6, 1, 3.0, 0.08, 4.4, 0.3);
  p.grip[o] = K(0, 0.3, 0.6, 0.9, 2.6, 1, 3.2, 0.12, 4.5, 0.3);
  p.foot[o === 'L' ? 'pL' : 'pR'] = K(1.4, 0, 2.1, 0.3, 2.6, 0.4, 2.95, 0);
  gape(p, t, 0.95, 1.95, 2.55, 3.05);
  smack(p, t, 3.5);
  p.look = K(0, 1, 0.4, 0, 3.7, 0, 4.5, 1);
};

/** A baby yawns first and thinks about its arms afterwards: it rubs an eye with one fist and nearly falls over. */
const yawnBaby: Little = (p, t0, _m, a, s) => {
  const t = (t0 / 4.6) * 3.3, g = s === 'L' ? 1 : -1, o = other(s), { head } = a, K = (...k: number[]) => keys(t, ...k), rub = K(1.45, 0, 1.6, 1, 2.45, 1, 2.6, 0), r = t * PI * 2 * 2.6;
  const totter = K(0, 0, 0.6, -0.4, 1.4, 1, 2.0, -0.8, 2.55, 0.5, 3.0, -0.15, 3.3, 0);
  p.hips(g * 0.09 * totter, K(0, 0, 0.5, 0.02, 1.2, 0.03, 1.8, -0.07, 2.6, -0.05, 3.2, 0), 0, K(0, 0, 0.9, -0.08, 1.4, -0.1, 1.9, 0.08, 2.6, 0.05, 3.2, 0), g * 0.08 * totter, -g * 0.05 * totter);
  p.add('spine', K(0, 0, 0.9, -0.06, 1.8, 0.08, 3.2, 0), 0, g * 0.07 * totter).add('chest', K(0.1, 0, 1.0, -0.1, 1.9, 0.06, 3.2, 0), 0, g * 0.05 * totter);
  p.add('head', K(0, 0, 0.95, -0.12, 1.35, -0.17, 1.9, 0.2, 2.5, 0.16, 3.1, 0), g * K(1.4, 0, 1.8, 0.1, 2.5, 0.08, 2.9, 0), -g * K(0.3, 0, 1.0, -0.1, 1.8, 0.2, 2.5, 0.17, 3.0, 0) - g * 0.03 * sin(r) * rub);
  p.over(s, [g * (head.x + 0.1 + cos(r) * 0.006 * rub), head.y - 0.012 + sin(r) * 0.009 * rub, head.z + 0.135], K(0.9, 0, 1.5, 1, 2.5, 1, 2.95, 0), 'head');
  p.grip[s] = mix(0.55, 1, K(0.9, 0, 1.4, 1, 2.6, 1, 3, 0));
  // the other arm goes out to save it
  p.add('arm' + o, K(0.4, 0, 1.0, -0.3, 1.9, 0.1, 3.1, 0), 0, -g * K(0.3, 0, 1.1, 0.5, 1.6, 0.35, 2.1, 0.75, 2.7, 0.3, 3.2, 0)).add('fore' + o, K(0.4, 0, 1.1, 0.4, 3.1, 0));
  gape(p, t, 0.3, 0.95, 1.35, 1.75, 0.85);
  p.lid = mix(p.lid, 1, K(1.5, 0, 1.75, 1, 2.5, 1, 2.75, 0));
  p.brow = [p.brow[0], p.brow[1] - 0.5 * K(1.4, 0, 1.8, 1, 2.8, 0)];
  p.lid = max(p.lid, K(2.8, 0, 2.9, 1.05, 3.0, 0.3, 3.1, 1.05, 3.22, 0.24));
  p.look = K(0, 1, 0.4, 0, 2.7, 0, 3.2, 1);
};

/** The old ape can't be bothered to stretch: he sits back, one fist still on the ground, throws his head up for an enormous yawn and scratches his belly through it. */
const yawnOld: Little = (p, t0, _m, a, s) => {
  const t = (t0 / 4.6) * 5.8, g = s === 'L' ? 1 : -1, o = other(s), { chest } = a, K = (...k: number[]) => keys(t, ...k), T = tremor(t, 1) * K(1.6, 0, 2.2, 1, 3.0, 1, 3.3, 0);
  const rear = K(0, 0, 0.4, -0.12, 1.6, 0.9, 3.1, 1, 3.8, 0.35, 4.8, 0.1, 5.3, 0), scr = K(1.5, 0, 1.7, 1, 2.4, 1, 2.5, 0) + K(2.8, 0, 2.95, 1, 3.7, 1, 3.85, 0), st = (stroke(floorMod(t * 3.4), 0.45) * 2 - 1) * scr;
  p.hips(g * 0.05 * rear, 0.02 * rear - K(4.7, 0, 4.95, 0.07, 5.5, 0), 0.07 * rear, -0.26 * rear, 0, -g * 0.05 * rear);
  p.add('spine', -0.1 * rear, 0, g * 0.03 * rear).add('chest', -0.08 * K(0.2, 0, 1.8, 1, 3.1, 1.1, 3.9, 0), -g * 0.1 * rear, 0);
  p.add('neck', K(0, 0, 0.4, 0.1, 1.8, 0.02, 3.1, -0.02, 3.8, 0.12, 5, 0)).add('head', K(0, 0, 0.45, 0.16, 1.9, -0.1, 3.1, -0.16, 3.8, 0.3, 4.6, 0.16, 5.5, 0) + 0.01 * T, -g * K(0.5, 0, 1.9, 0.12, 3.1, 0.16, 3.7, 0) + sin(t * 26) * K(3.85, 0, 4.0, 0.16, 4.3, 0.1, 4.6, 0), g * K(0.6, 0, 2.0, 0.12, 3.1, 0.15, 3.8, 0));
  p.both('clav', 0, 0, p.r.clavL![2] + 0.12 * K(0.6, 0, 1.8, 1, 3.1, 1.1, 3.6, 0));
  for (const T1 of p.hand[s]) T1.at = [T1.at[0], T1.at[1], T1.at[2] - 0.07 * max(0, rear)];
  p.over(o, [-g * (0.1 - st * 0.012), chest.y - 0.15 + st * 0.016, chest.z + 0.235], K(0.5, 0, 1.4, 1, 3.8, 1, 4.8, 0), 'chest');
  p.grip[o] = mix(p.grip[o], 0.5 - st * 0.14, K(0.5, 0, 1.2, 1, 4.0, 1, 4.8, 0));
  gape(p, t, 0.8, 1.9, 3.0, 3.6);
  smack(p, t, 4.45);
  p.look = K(0, 1, 0.4, 0, 4.6, 0, 5.6, 1);
};

/** Sheep stretch long and low, neck out, back hollowed, a leg trailing, with a shiver at the end of it; then up they come with a sideways yawn. An old one holds the small of his back. */
const yawnSheep: Little = (p, t, _m, a, s) => {
  const g = s === 'L' ? 1 : -1, o = other(s), { L, stage, shoulder, hipY } = a, K = (...k: number[]) => keys(t, ...k), T = tremor(t, 2) * K(1.1, 0, 1.6, 1, 2.05, 1, 2.2, 0), old = stage === 2, much = [0.85, 1, 0.62][stage]!;
  const bow = K(0, 0, 0.8, 0.68, 1.9, 1.08, 2.7, -0.05, 3.2, 0) * much, late = K(0.12, 0, 1.0, 0.62, 1.98, 1.1, 2.8, -0.12, 3.4, 0) * much, rear = K(2.3, 0, 3.0, 0.9, 3.45, 1.08, 4.2, 0), ease = old ? K(2.2, 0, 2.9, 0.8, 3.5, 1, 4.1, 0) : 0;
  p.hips(-g * 0.06 * bow, -0.09 * bow - K(2.2, 0, 2.6, 0.03, 3, 0), -0.12 * bow + 0.1 * ease, 0.6 * bow - 0.16 * ease, 0, g * 0.04 * bow);
  p.add('spine', -0.02 * late - 0.05 * rear, 0, -g * 0.03 * rear).add('chest', -0.24 * late - 0.09 * rear, g * 0.05 * bow, -g * 0.04 * rear).add('neck', -0.1 * late + 0.01 * T, 0, -g * 0.05 * rear).add('head', -0.26 * late - 0.16 * rear + K(3.6, 0, 4.0, 0.1, 4.5, 0), g * 0.1 * rear + sin(t * 32) * K(4.05, 0, 4.15, 0.22, 4.35, 0.14, 4.65, 0), -g * 0.24 * rear);
  // hands pushed down and back, one further than the other
  if (!old) p.arm(s, K(0.15, 0, 1.05, 0.92, 2.1, 1, 2.5, 0), [0.62 + 0.02 * T, 0, 0.12], -0.12, [-0.3, 0, 0]);
  else p.over(s, [g * shoulder.x * 0.9, hipY * 0.7, L * 0.42], K(0.15, 0, 0.8, 1, 2.3, 1, 3.0, 0), null, 0.4); // (an old one props itself on a knee)
  if (old) {
    p.over(o, [-g * (shoulder.x * 0.72), hipY + 0.05, -0.1], K(0.2, 0, 0.8, 1, 3.4, 1, 4.1, 0), null, 0.5);
    p.brow = [p.brow[0] + 0.6 * bow, p.brow[1] - 0.6 * bow];
  } else p.arm(o, K(0.25, 0, 1.15, 0.92, 2.1, 1, 2.6, 0), [0.46 + 0.02 * T, 0, 0.24], -0.22, [-0.3, 0, 0]);
  p.add('arm' + s, K(2.45, 0, 2.75, -0.25, 3.1, 0.1, 3.5, 0)).add('arm' + o, old ? 0 : K(2.55, 0, 2.85, -0.2, 3.2, 0.08, 3.6, 0));
  p.fist = K(0, 0.35, 0.9, 0.8, 1.9, 1, 2.4, 0.1, 3.5, 0.4);
  // the leg on that side slides out behind, up on its toe
  p.foot[s][2] -= K(0.3, 0, 0.34, 0.34 * L, 2.25, 0.34 * L, 2.29, 0) * (old ? 0.6 : 1);
  p.foot[s === 'L' ? 'pL' : 'pR'] = K(0.6, 0, 1.15, 0.72, 2.1, 0.8, 2.4, 0) * (old ? 0.6 : 1);
  for (let i = 0; i < 5; i++) p.add('tail' + i, 0.12 * bow, 0.14 * T + sin(t * 22 - i * 0.7) * 0.2 * K(3.9, 0, 4.1, 1, 4.6, 0));
  p.lid = mix(p.lid, 0.8, K(0.6, 0, 1.2, 1, 2.1, 1, 2.5, 0));
  gape(p, t, 2.4, 3.05, 3.5, 3.85, 0.85);
  // a sheep's jaw goes sideways
  p.add('jaw', 0, g * K(2.6, 0, 3.1, 0.2, 3.5, 0.24, 3.8, 0));
  smack(p, t, 4.0);
  p.look = K(0, 1, 0.4, 0, 4.0, 0, 4.8, 1);
};
