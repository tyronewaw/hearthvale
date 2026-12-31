import { Color, InstancedMesh, Matrix4, Quaternion, Vector3, type Scene } from 'three';
import { hash2 } from '../sim/rng';
import { CHUNK, CHUNKS, N, idx, wd, wrap, type State, type Tribe } from '../sim/world';
import { foliageMaterials, pebbleGeo } from './foliage';
import type { GroundMaps } from './ground';
import { shadeWhere } from './casters';
import { castsShadow } from './materials';
import { WATER_Y, surfaceY } from './scale';

interface Stone { x: number; y: number; z: number; q: Quaternion; r: number; tall: number; c: Color; shape: number }

const m4 = new Matrix4(), v3 = new Vector3(), s3 = new Vector3(), up = new Vector3(0, 1, 0), lean = new Quaternion();
const STONE = ['#a9a294', '#97928a', '#b5ab97', '#8d8c88'].map((h) => new Color(h));
/** Stones the tribe has rubbed with its own dye: blue for ours, red for theirs. */
const DYED = [['#6a87bd', '#5974ab', '#8299c4'], ['#c26a54', '#ad5644', '#c98370']].map((l) => l.map((h) => new Color(h)));
const CAP = 1400;
/** One stone at most to a square this many tiles across. */
const CELL = 0.5;

/** A row of small stones along the edge of each tribe's land, many of them rubbed with dye, as people really mark a boundary. */
export class BorderStones {
  private meshes: InstancedMesh[];
  private rows: Stone[][] = [[], []];
  private key = '';

  constructor(scene: Scene) {
    this.meshes = [11, 23].map((seed) => {
      const m = new InstancedMesh(pebbleGeo(seed), foliageMaterials().rock, CAP);
      m.setColorAt(0, STONE[0]!);
      m.frustumCulled = false;
      m.receiveShadow = true;
      m.count = 0;
      castsShadow(m);
      shadeWhere(m);
      scene.add(m);
      return m;
    });
  }

  /** Lay one tribe's row again, after its land (`F`, its influence) or the ground has changed. */
  *lay(S: State, t: Tribe, F: Float32Array, maps: GroundMaps): Generator<void, void> {
    const row: Stone[] = [];
    const at = (x: number, z: number) => {
      const x0 = Math.floor(x), z0 = Math.floor(z), a = x - x0, b = z - z0;
      return (F[idx(x0, z0)]! * (1 - a) + F[idx(x0 + 1, z0)]! * a) * (1 - b) + (F[idx(x0, z0 + 1)]! * (1 - a) + F[idx(x0 + 1, z0 + 1)]! * a) * b;
    };
    const M = N / CELL;
    for (let j = 0; j < M; j++) {
      if (j % 2) yield;
      for (let i = 0; i < M; i++) {
        const x = (i + 0.5) * CELL, z = (j + 0.5) * CELL;
        if (Math.abs(F[idx(Math.floor(x), Math.floor(z))]!) > 2) continue;
        const f = at(x, z), gx = (at(x + 0.3, z) - at(x - 0.3, z)) / 0.6, gz = (at(x, z + 0.3) - at(x, z - 0.3)) / 0.6, k = f / Math.max(0.05, gx * gx + gz * gz);
        if (Math.max(Math.abs(gx * k), Math.abs(gz * k)) > CELL / 2) continue; // the edge misses this square
        const h = hash2(i + t * 977, j), px = wrap(x - gx * k + ((h % 41) / 41 - 0.5) * 0.14), pz = wrap(z - gz * k + (((h >>> 6) % 41) / 41 - 0.5) * 0.14), y = surfaceY(S, px, pz);
        // none in the sea, and none left lying on a path
        if (y < WATER_Y + 0.07 || maps.trodden(px, pz)) continue;
        const e = ((h >>> 12) % 53) / 53, r = 0.062 + 0.075 * e * e, sx = (surfaceY(S, px + 0.1, pz) - surfaceY(S, px - 0.1, pz)) * 5, sz = (surfaceY(S, px, pz + 0.1) - surfaceY(S, px, pz - 0.1)) * 5;
        const q = new Quaternion().setFromAxisAngle(up, (h >>> 9) % 7).premultiply(lean.setFromUnitVectors(up, v3.set(-sx, 1, -sz).normalize()));
        const c = ((h >>> 20) % 100 < 52 ? DYED[t]![(h >>> 15) % 3]! : STONE[(h >>> 15) % 4]!).clone().multiplyScalar(0.86 + ((h >>> 4) % 19) / 66);
        row.push({ x: px, y: y + r * 0.22, z: pz, q, r, tall: r * (0.72 + ((h >>> 24) % 9) / 20), c, shape: (h >>> 18) & 1 });
      }
    }
    this.rows[t] = row;
    this.key = '';
  }

  /** Draw the rows round the focus, where the ground itself is in view: each stone with its chunk's nearest image, as the terrain is. */
  update(fx: number, fz: number, show: readonly boolean[], vis: Uint8Array, dist: number): void {
    for (const m of this.meshes) m.castShadow = dist < 30; // from higher up their shadows are smaller than a dot
    const key = `${vis.join('')},${Math.floor((fx - CHUNK / 2) / CHUNK)},${Math.floor((fz - CHUNK / 2) / CHUNK)},${show.join()}`;
    if (key === this.key) return;
    this.key = key;
    const n = [0, 0], half = CHUNK / 2;
    this.rows.forEach((row, t) => {
      if (!show[t]) return;
      for (const s of row) {
        if (!vis[((s.z / CHUNK) | 0) * CHUNKS + ((s.x / CHUNK) | 0)]) continue;
        const k = n[s.shape]!, m = this.meshes[s.shape]!, cx = s.x - (s.x % CHUNK) + half, cz = s.z - (s.z % CHUNK) + half;
        if (k >= CAP) continue;
        m.setMatrixAt(k, m4.compose(v3.set(s.x + fx + wd(fx, cx) - cx, s.y, s.z + fz + wd(fz, cz) - cz), s.q, s3.set(s.r, s.tall, s.r)));
        m.setColorAt(k, s.c);
        n[s.shape]!++;
      }
    });
    this.meshes.forEach((m, i) => {
      m.count = n[i]!;
      m.visible = n[i]! > 0;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    });
  }
}
