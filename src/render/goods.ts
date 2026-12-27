import { BufferGeometry, CylinderGeometry, InstancedMesh, Matrix4, MeshLambertMaterial, Quaternion, SphereGeometry, TorusGeometry, Vector3, type Scene } from 'three';
import { hash2 } from '../sim/rng';
import { storeSpots } from '../sim/village';
import { wd, type State } from '../sim/world';
import { snowy } from './foliage';
import { Kit } from './kit';
import { castsShadow, worldMat } from './materials';
import { surfaceY } from './scale';
import { surfaced } from './surfaces';

const m4 = new Matrix4(), q4 = new Quaternion(), q2 = new Quaternion(), v3 = new Vector3(), s3 = new Vector3();
const Y = new Vector3(0, 1, 0);

/** One log lying along x: bark, pale sawn ends with a ring, and the stub of a branch. */
function logGeo(): BufferGeometry {
  const k = new Kit(), side = [0, 0, Math.PI / 2] as [number, number, number];
  k.add(new CylinderGeometry(0.062, 0.07, 0.66, 10, 1, true), '#6d4c33', { rot: side });
  for (const s of [-1, 1]) {
    k.add(new CylinderGeometry(0.066, 0.066, 0.012, 10), '#d8b27c', { pos: [s * 0.33, 0, 0], rot: side });
    k.add(new CylinderGeometry(0.036, 0.036, 0.018, 10), '#c0935c', { pos: [s * 0.331, 0, 0], rot: side });
    k.add(new CylinderGeometry(0.016, 0.016, 0.022, 8), '#9a6c3e', { pos: [s * 0.332, 0, 0], rot: side });
  }
  k.add(new CylinderGeometry(0.012, 0.02, 0.07, 6), '#5d402b', { pos: [0.12, 0.08, 0.02], rot: [0.2, 0, -0.5] });
  return k.build();
}

/** A round basket heaped with the harvest: grain, gourds and red fruit. */
function basketGeo(): BufferGeometry {
  const k = new Kit();
  k.add(new CylinderGeometry(0.15, 0.115, 0.15, 14, 1), '#b98a4e', { pos: [0, 0.075, 0] });
  for (const y of [0.03, 0.075, 0.12]) k.add(new TorusGeometry(0.115 + y * 0.24, 0.011, 5, 16), '#94683a', { pos: [0, y, 0], rot: [Math.PI / 2, 0, 0] });
  k.add(new TorusGeometry(0.152, 0.016, 6, 18), '#d3a866', { pos: [0, 0.15, 0], rot: [Math.PI / 2, 0, 0] });
  k.add(new SphereGeometry(0.135, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2), '#dcb250', { pos: [0, 0.14, 0], scale: [1, 0.55, 1] });
  const heap: [number, number, number, number, string][] = [
    [0.05, 0.2, 0.05, 0.045, '#c8472f'], [-0.06, 0.2, 0.03, 0.043, '#d56a2e'], [0, 0.205, -0.06, 0.046, '#b83a30'], [0.01, 0.235, 0.0, 0.042, '#e0a13a'],
    [0.085, 0.175, -0.04, 0.04, '#7f9a3c'], [-0.075, 0.18, -0.05, 0.044, '#e2b84a'], [-0.02, 0.185, 0.085, 0.04, '#8aa544'],
  ];
  for (const [x, y, z, r, c] of heap) k.add(new SphereGeometry(r, 10, 8), c, { pos: [x, y, z] });
  return k.build();
}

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
  private nl = 0;
  private nb = 0;

  constructor(scene: Scene) {
    const mat = snowy(surfaced(worldMat(new MeshLambertMaterial({ vertexColors: true }))), 0.5);
    [this.logs, this.baskets] = [logGeo(), basketGeo()].map((g) => {
      const m = new InstancedMesh(g, mat, 90);
      m.frustumCulled = false;
      m.receiveShadow = true;
      castsShadow(m);
      scene.add(m);
      return m;
    }) as unknown as [InstancedMesh, InstancedMesh];
  }

  begin(S: State, fx: number, fz: number): void {
    this.nl = this.nb = 0;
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
    if (this.nl < 90) this.logs.setMatrixAt(this.nl++, m4.compose(v3.set(x, y, z), q, s3.setScalar(k)));
  }

  private basket(x: number, y: number, z: number, q: Quaternion, k = 1): void {
    if (this.nb < 90) this.baskets.setMatrixAt(this.nb++, m4.compose(v3.set(x, y, z), q, s3.setScalar(k)));
  }

  /** An armful, centred at a point and turned by q. */
  armful(k: 'food' | 'wood', x: number, y: number, z: number, q: Quaternion): void {
    const at = new Vector3();
    if (k === 'wood')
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
    for (const [m, n] of [[this.logs, this.nl], [this.baskets, this.nb]] as const) {
      m.count = n;
      m.visible = n > 0;
      m.instanceMatrix.needsUpdate = true;
    }
  }
}
