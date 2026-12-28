import { BufferAttribute, Color, InstancedMesh, Matrix4, Quaternion, Vector3, type BufferGeometry, type Scene } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BALANCE } from '../sim/balance';
import { hash2, Rng } from '../sim/rng';
import { tdist, wd, type Grave, type State } from '../sim/world';
import { flowerGeo, foliageMaterials } from './foliage';
import { castsShadow } from './materials';
import { chiselled, worn } from './rocks';
import { surfaceY } from './scale';
import { STONES, surfCoords } from './surfaces';

const m4 = new Matrix4(), q4 = new Quaternion(), v3 = new Vector3(), s3 = new Vector3(), Y = new Vector3(0, 1, 0);
const SHOWN = BALANCE.mostGraves, FRESH = 260;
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

/** Where the old lie: a cairn for each, with flowers while the family still come. */
export class Graves {
  private stones: InstancedMesh;
  private shapes = [cairn(), cairn(true)] as const;
  private flowers: InstancedMesh;

  constructor(scene: Scene) {
    const M = foliageMaterials();
    this.stones = new InstancedMesh(this.shapes[0], M.rock, SHOWN);
    this.flowers = new InstancedMesh(flowerGeo(), M.flower, SHOWN * 6);
    this.flowers.setColorAt(0, PETALS[0]![0]!);
    castsShadow(this.stones);
    for (const m of [this.stones, this.flowers]) {
      m.frustumCulled = false;
      m.receiveShadow = true;
      m.count = 0;
      m.visible = false;
      scene.add(m);
    }
  }

  update(S: State, fx: number, fz: number, dist: number): void {
    this.stones.geometry = this.shapes[dist > 14 ? 1 : 0];
    let n = 0, f = 0;
    const near = 16 + dist;
    for (const g of S.graves) {
      const dx = wd(fx, g.x), dz = wd(fz, g.y);
      if (dx * dx + dz * dz > near * near || n >= SHOWN) continue;
      const h = hash2(g.id, 41), age = Math.max(0, S.t - g.t), turn = ((h % 100) / 100 - 0.5) * 0.35, y = surfaceY(S, g.x, g.y);
      // laid stone by stone as the family leave, and at the very end it sinks back into the grass
      const up = Math.min(1, 0.25 + age / 4), sink = Math.max(0, (age - BALANCE.graveSeconds + 60) / 60);
      this.stones.setMatrixAt(n++, m4.compose(v3.set(fx + dx, y - sink * 0.34 - (1 - up) * 0.2, fz + dz), q4.setFromAxisAngle(Y, turn), s3.setScalar(0.92 + ((h >>> 8) % 20) / 100)));
      const bunch = age > FRESH ? 0 : 3 + ((h >>> 5) % 4), wilt = 1 - 0.6 * (age / FRESH) ** 2;
      if (dist < 34)
        for (let i = 0; i < bunch; i++) {
          const a = hash2(g.id * 7 + i, 5), px = ((a % 97) / 97 - 0.5) * 0.24, pz = 0.02 + ((a >>> 8) % 89) / 89 * 0.24;
          this.flowers.setMatrixAt(f, m4.compose(v3.set(fx + dx + px, y + 0.01, fz + dz + pz), q4.setFromAxisAngle(Y, a % 7), s3.set(1, wilt, 1).multiplyScalar(Math.min(1, age / 6) * (0.8 + (a % 5) * 0.08))));
          this.flowers.setColorAt(f++, PETALS[g.tribe]![(a >>> 4) % 3]!);
        }
    }
    for (const [m, k] of [[this.stones, n], [this.flowers, f]] as const) {
      m.count = k;
      m.visible = k > 0;
      if (!k) continue;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }
}

/** The grave lying at a spot on the ground, if any. */
export const graveAt = (S: State, x: number, y: number): Grave | null => S.graves.find((g) => tdist(g.x, g.y, x, y) < 0.36) ?? null;
