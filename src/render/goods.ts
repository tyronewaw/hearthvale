import { Color, DoubleSide, InstancedMesh, Matrix4, MeshLambertMaterial, Quaternion, Vector3, type Scene } from 'three';
import { hash2 } from '../sim/rng';
import { storeSpots } from '../sim/village';
import { season, wd, type State } from '../sim/world';
import { sheafGeo, wheatColour } from './crops';
import { snowy } from './foliage';
import { LOG, PANNIER } from './housemodels';
import { castsShadow, worldMat } from './materials';
import { surfaceY } from './scale';
import { surfaced } from './surfaces';

const m4 = new Matrix4(), q4 = new Quaternion(), q2 = new Quaternion(), v3 = new Vector3(), s3 = new Vector3();
const Y = new Vector3(0, 1, 0), GOLD = new Color('#e4b64e'), col = new Color();
/** Most of each that can be drawn at once: the piles, the hand and the air. */
const CAP = 180;

/** Where each log of the pile lies: rows of 5, 4, 3… then a second stack behind it. */
const LOGS = Array.from({ length: 30 }, (_, i) => {
  let n = i % 15, row = 0;
  while (n >= 5 - row) n -= 5 - row++;
  return [i < 15 ? 0 : 1, (n - (4 - row) / 2) * 0.135, 0.068 + row * 0.115] as const;
});
const BASKETS = [[0, 0], [0.32, 0.06], [-0.3, 0.1], [0.14, 0.34], [-0.17, 0.36], [0.44, 0.38], [-0.46, 0.4], [0, 0.66], [0.3, 0.68]] as const;

/** Food and wood you can see: the store's piles beside the Hearth, and armfuls in the hand or the air. */
export class Goods {
  private logs: InstancedMesh;
  private baskets: InstancedMesh;
  private sheaves: InstancedMesh;
  private straw = worldMat(new MeshLambertMaterial({ vertexColors: true, side: DoubleSide }));
  private ns = 0;
  private field = '#e0b355';
  private nl = 0;
  private nb = 0;

  constructor(scene: Scene) {
    const mat = snowy(surfaced(worldMat(new MeshLambertMaterial({ vertexColors: true }))), 0.22);
    [this.logs, this.baskets] = [LOG.geo[0], PANNIER.geo[0]].map((g) => {
      const m = new InstancedMesh(g, mat, CAP);
      m.frustumCulled = false;
      m.receiveShadow = true;
      castsShadow(m);
      scene.add(m);
      return m;
    }) as unknown as [InstancedMesh, InstancedMesh];
    this.sheaves = new InstancedMesh(sheafGeo(), this.straw, CAP);
    this.sheaves.frustumCulled = false;
    this.sheaves.receiveShadow = true;
    castsShadow(this.sheaves);
    scene.add(this.sheaves);
  }

  begin(S: State, fx: number, fz: number): void {
    this.nl = this.nb = this.ns = 0;
    this.field = wheatColour(season(S.t));
    for (const s of storeSpots(S)) {
      const x = fx + wd(fx, s.x), z = fz + wd(fz, s.y), y = surfaceY(S, s.x, s.y);
      if (s.k === 'wood') {
        const n = Math.min(30, Math.ceil(S.wood / 7));
        for (let i = 0; i < n; i++) {
          const [back, across, up] = LOGS[i]!, h = hash2(i, 9);
          this.log(x + ((h % 9) - 4) * 0.008 - back * 0.74, y + up, z + across, q4.setFromAxisAngle(Y, ((h >>> 5) % 9 - 4) * 0.014));
        }
      } else {
        const n = Math.min(BASKETS.length, Math.ceil(S.food / 28));
        for (let i = 0; i < n; i++) this.basket(x + BASKETS[i]![0], y, z + BASKETS[i]![1], q4.setFromAxisAngle(Y, i * 1.9), 0.95 + (i % 3) * 0.07);
      }
    }
  }

  private log(x: number, y: number, z: number, q: Quaternion, k = 1): void {
    if (this.nl < CAP) this.logs.setMatrixAt(this.nl++, m4.compose(v3.set(x, y, z), q, s3.setScalar(k)));
  }

  private basket(x: number, y: number, z: number, q: Quaternion, k = 1): void {
    if (this.nb < CAP) this.baskets.setMatrixAt(this.nb++, m4.compose(v3.set(x, y, z), q, s3.setScalar(k)));
  }

  sheaf(x: number, y: number, z: number, q: Quaternion, k = 1, ripe = 1): void {
    if (this.ns >= CAP) return;
    this.sheaves.setColorAt(this.ns, col.set(this.field).lerp(GOLD, ripe).multiplyScalar(1.12));
    this.sheaves.setMatrixAt(this.ns++, m4.compose(v3.set(x, y, z), q, s3.setScalar(k)));
  }

  /** One thing of a heap in the hand: a log, a basket or a sheaf (which ripens as it rises, whatever the season: `ripe`). */
  piece(k: 'food' | 'wood' | 'grain', x: number, y: number, z: number, q: Quaternion, s: number, ripe = 1): void {
    if (k === 'wood') this.log(x, y, z, q, s);
    else if (k === 'food') this.basket(x, y, z, q, s);
    else this.sheaf(x, y, z, q, s, ripe);
  }

  /** An armful, centred at a point and turned by q. */
  armful(k: 'food' | 'wood' | 'grain', x: number, y: number, z: number, q: Quaternion): void {
    const at = new Vector3();
    if (k === 'grain') {
      at.set(0, -0.18, 0).applyQuaternion(q);
      this.sheaf(x + at.x, y + at.y, z + at.z, q);
    } else if (k === 'wood')
      for (const [a, b, r] of [[0, 0, 0.1], [0.12, 0, -0.16], [0.06, 0.1, 0.05], [-0.06, 0.1, -0.05], [-0.12, 0, 0.12]] as const) {
        at.set(0, b - 0.04, a).applyQuaternion(q);
        this.log(x + at.x, y + at.y, z + at.z, q2.copy(q).multiply(q4.setFromAxisAngle(Y, r)), 0.85);
      }
    else {
      at.set(0, -0.14, 0).applyQuaternion(q);
      this.basket(x + at.x, y + at.y, z + at.z, q, 1.25);
    }
  }

  end(): void {
    for (const [m, n] of [[this.logs, this.nl], [this.baskets, this.nb], [this.sheaves, this.ns]] as const) {
      m.count = n;
      m.visible = n > 0;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }
}
