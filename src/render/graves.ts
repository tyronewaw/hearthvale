import { BufferAttribute, Color, InstancedMesh, Matrix4, Quaternion, Vector3, type BufferGeometry, type PerspectiveCamera, type Ray, type Scene } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { better, meets, type Meet } from '../input/picking';
import { BALANCE } from '../sim/balance';
import { hash2, Rng } from '../sim/rng';
import { wd, type Grave, type State } from '../sim/world';
import { bendDrop } from './bend';
import { ballOf, Casters, sent, sight } from './casters';
import { flowerGeo, foliageMaterials } from './foliage';
import { bentDepth } from './materials';
import { chiselled, worn } from './rocks';
import { surfaceY } from './scale';
import { STONES, surfCoords } from './surfaces';

const m4 = new Matrix4(), q4 = new Quaternion(), v3 = new Vector3(), s3 = new Vector3(), Y = new Vector3(0, 1, 0);
const SHOWN = BALANCE.mostGraves, FRESH = 260, NEAR = 11;
const PETALS = [['#e6dfca', '#9db6e6', '#eccb7c'], ['#f6e4d2', '#eaa27c', '#e8c469']].map((l) => l.map((c) => new Color(c)));

/** A low mound ringed with field stones, and a standing stone at its head (`far`: the same with far fewer facets). */
function cairn(far = false): BufferGeometry {
  const R = new Rng(77), out: BufferGeometry[] = [];
  const stone = (seed: number, detail: number, sx: number, sy: number, sz: number, x: number, y: number, z: number, lean = 0) =>
    out.push(worn(chiselled(seed, far ? Math.min(detail, 1) : detail).scale(sx, sy, sz).rotateY((R.next() - 0.5) * 0.7).rotateX(lean).translate(x, y, z)));
  stone(5, 4, 0.105, 0.19, 0.062, 0, 0.125, -0.2, -0.1);
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * 6.2832 + 0.28, k = 0.82 + R.next() * 0.45;
    stone(20 + i, 2, 0.052 * k, 0.04 * k, 0.05 * k, Math.sin(a) * 0.17, 0.012, Math.cos(a) * 0.25 + 0.02);
  }
  for (let i = 0; i < 7; i++) stone(50 + i, 1, 0.062, 0.035, 0.066, (R.next() - 0.5) * 0.17, 0.018 + R.next() * 0.012, (R.next() - 0.5) * 0.3 + 0.03);
  const g = mergeGeometries(out)!, P = g.getAttribute('position') as BufferAttribute, C = new Float32Array(P.count * 3), c = new Color(STONES[0]!);
  for (let i = 0; i < P.count; i++) C.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new BufferAttribute(C, 3));
  g.setAttribute('surf', new BufferAttribute(surfCoords(P, g.getAttribute('normal') as BufferAttribute, g.getAttribute('color') as BufferAttribute, new Float32Array(P.count), false, null), 3));
  for (let i = 0; i < P.count; i++) {
    const s = 0.42 + 0.3 * Math.min(1, Math.max(0, P.getY(i) / 0.16)), moss = Math.max(0, Math.sin(P.getX(i) * 23) * Math.sin(P.getZ(i) * 19 + 1)) * 0.3;
    C.set([s * (1 - moss * 0.4), s, s * (1 - moss * 0.6)], i * 3);
  }
  return g;
}

const GOLDS = ['#ffcf3a', '#ffb02e', '#f58a3c'].map((c) => new Color(c));

/** Where a grave is drawn: which way it is turned, and how far it has sunk back into the grass. */
export function graveAt(S: State, g: Grave, fx: number, fz: number): { x: number; z: number; turn: number; sink: number } {
  const age = Math.max(0, S.t - g.t);
  return { x: fx + wd(fx, g.x), z: fz + wd(fz, g.y), turn: (((hash2(g.id, 41) % 100) / 100) - 0.5) * 0.35, sink: Math.max(0, (age - BALANCE.graveSeconds + 60) / 60) * 0.34 };
}

/** Where the old lie: a cairn for each, with flowers while the family still come. */
export class Graves {
  /** Close by, and further off. */
  private stones: [InstancedMesh, InstancedMesh];
  private cast: Casters;
  private flowers: InstancedMesh;

  constructor(scene: Scene) {
    const M = foliageMaterials(), far = cairn(true);
    this.stones = [new InstancedMesh(cairn(), M.rock, SHOWN), new InstancedMesh(far, M.rock, SHOWN)];
    this.cast = new Casters(scene, far, far, SHOWN, bentDepth);
    this.flowers = new InstancedMesh(flowerGeo(), M.flower, SHOWN * 14);
    this.flowers.setColorAt(0, PETALS[0]![0]!);
    for (const m of [...this.stones, this.flowers]) {
      m.frustumCulled = false;
      m.receiveShadow = true;
      m.count = 0;
      m.visible = false;
      scene.add(m);
    }
  }

  update(S: State, fx: number, fz: number, dist: number): void {
    let f = 0;
    const near = 16 + dist, n = [0, 0], ball = ballOf(this.stones[1].geometry);
    for (const g of S.graves) {
      const dx = wd(fx, g.x), dz = wd(fz, g.y);
      if (dx * dx + dz * dz > near * near) continue;
      const h = hash2(g.id, 41), age = Math.max(0, S.t - g.t), P = graveAt(S, g, fx, fz), y = surfaceY(S, g.x, g.y);
      const x = fx + dx, z = fz + dz, slices = sight.shades(x, y + ball.y, z, ball.r), seen = sight.sees(x, y + ball.y, z, ball.r);
      if (!seen && !slices) continue;
      // laid stone by stone as the family leave, and at the very end it sinks back into the grass
      const up = Math.min(1, 0.25 + age / 4);
      m4.compose(v3.set(fx + dx, y - P.sink - (1 - up) * 0.2, fz + dz), q4.setFromAxisAngle(Y, P.turn), s3.setScalar(0.92 + ((h >>> 8) % 20) / 100));
      this.cast.add(m4, slices);
      if (!seen) continue;
      const l = Math.hypot(x - sight.eye.x, y - sight.eye.y, z - sight.eye.z) < NEAR ? 0 : 1;
      this.stones[l]!.setMatrixAt(n[l]!++, m4);
      const bunch = age > FRESH ? 0 : 3 + ((h >>> 5) % 4), wilt = 1 - 0.6 * (age / FRESH) ** 2;
      if (dist < 34)
        for (let i = 0; i < bunch; i++) {
          const a = hash2(g.id * 7 + i, 5), px = ((a % 97) / 97 - 0.5) * 0.24, pz = 0.02 + ((a >>> 8) % 89) / 89 * 0.24;
          this.flowers.setMatrixAt(f, m4.compose(v3.set(fx + dx + px, y + 0.01, fz + dz + pz), q4.setFromAxisAngle(Y, a % 7), s3.set(1, wilt, 1).multiplyScalar(Math.min(1, age / 6) * (0.8 + (a % 5) * 0.08))));
          this.flowers.setColorAt(f++, PETALS[g.tribe]![(a >>> 4) % 3]!);
        }
      // under the lantern of a wish you made come true, gold ones that never wilt
      if (dist < 34 && g.wish?.got === 'kept') {
        const side = g.id % 2 ? 1 : -1, c = Math.cos(P.turn), s = Math.sin(P.turn);
        for (let i = 0; i < 8; i++) {
          const a = hash2(g.id * 11 + i, 17), ox = (0.12 + ((a % 97) / 97) * 0.17) * side, oz = -0.14 + (((a >>> 8) % 89) / 89) * 0.22;
          const px = ox * c + oz * s, pz = oz * c - ox * s;
          this.flowers.setMatrixAt(f, m4.compose(v3.set(fx + dx + px, surfaceY(S, g.x + px, g.y + pz) - P.sink, fz + dz + pz), q4.setFromAxisAngle(Y, a % 7), s3.setScalar(Math.min(1, age / 6) * (0.75 + ((a >>> 3) % 5) * 0.1))));
          this.flowers.setColorAt(f++, GOLDS[(a >>> 4) % 3]!);
        }
      }
    }
    this.cast.flush();
    for (const [m, k] of [[this.stones[0], n[0]!], [this.stones[1], n[1]!], [this.flowers, f]] as const) {
      m.count = k;
      m.visible = k > 0;
      if (k) sent(m, k);
    }
  }
}

/** The grave under the pointer: its stone as it is drawn, not only the ground it stands on (the view rests on `fx`, `fz`; the ray meets the land after `end`). */
export function graveUnder(S: State, ray: Ray, cam: PerspectiveCamera, fx: number, fz: number, end = Infinity): Grave | null {
  let best: Grave | null = null, at: Meet | null = null;
  for (const g of S.graves) {
    const x = fx + wd(fx, g.x), z = fz + wd(fz, g.y), y = surfaceY(S, g.x, g.y) - bendDrop(x, z);
    const m = meets(ray, cam, x, y, y + 0.16, z, 0.24, 0.008);
    if (m && m.t < end + 0.5 && (!at || better(m, at))) [best, at] = [g, m];
  }
  return best;
}
