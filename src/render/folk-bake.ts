/**
 * Every movement of every body worked out once at the start and kept in a texture of bone matrices, so the
 * graphics card can animate the hundreds of villagers further off by itself. Those close by are worked out
 * afresh each frame instead (folk-live.ts).
 */
import { DataTexture, DataUtils, HalfFloatType, NearestFilter, RGBAFormat } from 'three';
import { AT, Bones, Rig, solve } from './folk-rig';
import { CLIP_IDS, GAITS, Pose, poseOf, strideAt, type ClipId, type Mover } from './folk-clips';

export type BakedId = ClipId | 'run';
export const BAKED: readonly BakedId[] = [...CLIP_IDS, 'run'];
/** Poses kept per loop, plus one more to run smoothly into the first. */
const FRAMES = 28;
/** Texels across for one body: three for each bone and the tool, and two for the face. */
export const rowWidth = (r: Rig): number => (r.n + 1) * 3 + 2;

const FACE = ['blink', 'smile', 'jaw', 'brow', 'frown', 'eyeX', 'eyeY'].map((k) => AT[k]!);
/** The face's numbers go after the bones. */
export function writeFace(P: ArrayLike<number>, data: Float32Array | Uint16Array, at: number, conv?: (x: number) => number): void {
  FACE.forEach((k, i) => (data[at + i] = conv ? conv(P[k]!) : P[k]!));
}

export interface Baked {
  map: DataTexture;
  /** The row (in texels, with a fraction between two poses) of a moment `u` of a movement. */
  row(clip: BakedId, u: number): number;
  /** How far one loop of a walk carries each body, in model units. */
  stride: Map<BakedId, number[]>;
}

/** The pace a body is baked walking at. */
const paceOf = (c: BakedId, m: Mover): number => (c === 'run' ? 2.3 : c === 'haul' || c === 'cradle' ? 1.1 : c === 'skip' ? 2 : 1.2) * (1 - 0.25 * m.old);

export function bakeAll(rigs: Rig[], movers: Mover[]): Baked {
  const w = rowWidth(rigs[0]!), rows = BAKED.length * (FRAMES + 1), W = w * rigs.length, data = new Uint16Array(W * rows * 4), half = DataUtils.toHalfFloat, p = new Pose();
  const stride = new Map<BakedId, number[]>();
  rigs.forEach((rig, b) => {
    const bones = new Bones(rig), m = { ...movers[b]! };
    BAKED.forEach((c, i) => {
      const clip: ClipId = c === 'run' ? 'walk' : c;
      m.v = paceOf(c, m);
      if (GAITS.has(clip)) {
        const s = stride.get(c) ?? [];
        s[b] = (strideAt(Math.max(0.35, clip === 'skip' ? Math.max(m.v, 1.7) : m.v), m) * rig.hip) / 0.509;
        stride.set(c, s);
      }
      for (let f = 0; f <= FRAMES; f++) {
        const at = ((i * (FRAMES + 1) + f) * W + b * w) * 4;
        poseOf(clip, p, (f % FRAMES) / FRAMES, m);
        solve(rig, p.a, bones);
        bones.write(data, at, half);
        writeFace(p.a, data, at + (rig.n + 1) * 12, half);
      }
    });
  });
  const map = new DataTexture(data, W, rows, RGBAFormat, HalfFloatType);
  map.minFilter = map.magFilter = NearestFilter;
  map.needsUpdate = true;
  const at = new Map(BAKED.map((c, i) => [c, i * (FRAMES + 1)]));
  return { map, stride, row: (c, u) => at.get(c)! + (u - Math.floor(u)) * FRAMES };
}
