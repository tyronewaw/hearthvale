import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, InstancedMesh, Matrix4, MeshLambertMaterial, Quaternion, Vector3, type Scene } from 'three';
import { hash2 } from '../sim/rng';
import { brought } from '../sim/building';
import { STRUCTS } from '../sim/defs';
import { centreX, centreY, sizeOf, storeSpots, wayOf } from '../sim/village';
import { season, tdist, wd, wrap, type State } from '../sim/world';
import { sheafGeo, wheatColour } from './crops';
import { snowy } from './foliage';
import { HOMES, LOG, PANNIER, STRUCT_MODELS } from './housemodels';
import { coloured, shadeWhere } from './casters';
import { extendShader, castsShadow, glows, worldMat } from './materials';
import { WATER_Y, surfaceY } from './scale';
import { surfaced } from './surfaces';

const m4 = new Matrix4(), q4 = new Quaternion(), q2 = new Quaternion(), v3 = new Vector3(), s3 = new Vector3();
const Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1), GOLD = new Color('#dcae58'), col = new Color();
/** Most of each that can be drawn at once: the piles, the hand and the air. */
const CAP = 420;

/** The middle of a raft's logs as it rides the swell, and how far above that people stand on it. */
export const afloat = (id: number, time: number): number => WATER_Y + 0.012 + Math.sin(time * 1.7 + id) * 0.014;
export const RAFT = 0.045;
/** The lamp post at a raft's head: how far forward of whoever stands on it, and how far over their feet the fire is. */
export const BOW = 0.27, BOW_UP = 0.33;

/** Where each log of the pile lies: rows of 5, 4, 3… then a second stack behind it. */
const LOGS = Array.from({ length: 30 }, (_, i) => {
  let n = i % 15, row = 0;
  while (n >= 5 - row) n -= 5 - row++;
  return [i < 15 ? 0 : 1, (n - (4 - row) / 2) * 0.135, 0.068 + row * 0.115] as const;
});
const BASKETS = [[0, 0], [0.32, 0.06], [-0.3, 0.1], [0.14, 0.34], [-0.17, 0.36], [0.44, 0.38], [-0.46, 0.4], [0, 0.66], [0.3, 0.68]] as const;

/** Where the empty ones are left when there is next to nothing: x, z, turned, and whether it has gone over on its side. */
const EMPTIES = [[0.1, 0.02, 0.4, 1], [-0.42, 0.08, 2.1, 0], [0.5, 0.2, 3.9, 1], [-0.12, 0.52, 5.2, 0], [0.42, 0.72, 1.3, 1]] as const;

/** An empty basket (design/sheets/food-props.webp): withies in front of one stake and behind the next, a coiled floor, a corded rim. */
function emptyBasket(): BufferGeometry {
  const at: number[] = [], paint: number[] = [], c = new Color(), R = 0.15, H = 0.12, N = 36, M = 8;
  const quad = (p: number[][], hex: string, k: number) => {
    c.set(hex).multiplyScalar(k);
    for (const i of [0, 1, 2, 0, 2, 3]) at.push(...p[i]!), paint.push(c.r, c.g, c.b);
  };
  const ring = (i: number, r: number, y: number) => [Math.sin((i / N) * Math.PI * 2) * r, y, Math.cos((i / N) * Math.PI * 2) * r];
  const wall = (j: number) => R * (0.66 + 0.34 * (j / M) ** 0.6);
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < M; j++) for (const inside of [0, 1]) {
      const over = ((i >> 1) + j + inside) % 2, out = (inside ? -0.008 : 0.002) + (over ? 0.005 : 0) * (inside ? -1 : 1), a = wall(j) + out, b = wall(j + 1) + out;
      const p = [ring(i, a, (j / M) * H), ring(i + 1, a, (j / M) * H), ring(i + 1, b, ((j + 1) / M) * H), ring(i, b, ((j + 1) / M) * H)];
      quad(inside ? p.reverse() : p, over ? '#dcb679' : '#8d6034', inside ? 0.45 + 0.4 * (j / M) : 0.75 + 0.3 * (j / M));
    }
    for (let j = 0; j < 4; j++) quad([ring(i, (wall(0) * (j + 1)) / 4, 0.012), ring(i + 1, (wall(0) * (j + 1)) / 4, 0.012), ring(i + 1, (wall(0) * j) / 4, 0.012), ring(i, (wall(0) * j) / 4, 0.012)], j % 2 ? '#a77b46' : '#8a6236', 0.62);
    quad([ring(i, 0, 0), ring(i, 0, 0), ring(i + 1, wall(0), 0), ring(i, wall(0), 0)], '#8a6236', 0.6);
    const lip = [[-0.012, H - 0.004], [-0.007, H + 0.013], [0.007, H + 0.013], [0.013, H - 0.004]] as const;
    for (let j = 0; j < 3; j++) quad([ring(i, R + lip[j + 1]![0], lip[j + 1]![1]), ring(i, R + lip[j]![0], lip[j]![1]), ring(i + 1, R + lip[j]![0], lip[j]![1]), ring(i + 1, R + lip[j + 1]![0], lip[j + 1]![1])].reverse(), i % 4 ? '#ecd19a' : '#7a4e28', 1);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(at, 3));
  g.setAttribute('color', new Float32BufferAttribute(paint, 3));
  g.computeVertexNormals();
  return g;
}

/** Food and wood you can see: the store's piles beside the Hearth, and armfuls in the hand or the air. */
export class Goods {
  private logs: InstancedMesh;
  private baskets: InstancedMesh;
  private sheaves: InstancedMesh;
  private empties: InstancedMesh;
  private ne = 0;
  /** By farmer: where the sheaves they have cut stand, and how far along they are with picking them up. */
  private stooks = new Map<number, { at: [number, number, number][]; up: number }>();
  /** Straws are lit alike on both sides, as the standing wheat is: turned over, the backs come out a dull olive. */
  private straw = extendShader(worldMat(new MeshLambertMaterial({ vertexColors: true, side: DoubleSide })), 'sheaf', (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal = normalize(vNormal);');
  });
  private ns = 0;
  private field = '#e0b355';
  private nl = 0;
  private nb = 0;

  constructor(scene: Scene) {
    const mat = glows(snowy(surfaced(worldMat(new MeshLambertMaterial({ vertexColors: true }))), 0.22), 'heap');
    [this.logs, this.baskets] = [LOG.geo[0], PANNIER.geo[0]].map((g) => {
      const m = new InstancedMesh(g, mat, CAP);
      m.frustumCulled = false;
      m.receiveShadow = true;
      castsShadow(m);
      shadeWhere(m);
      scene.add(m);
      return m;
    }) as unknown as [InstancedMesh, InstancedMesh];
    this.sheaves = new InstancedMesh(sheafGeo(), this.straw, CAP);
    this.sheaves.frustumCulled = false;
    this.sheaves.receiveShadow = true;
    castsShadow(this.sheaves);
    shadeWhere(coloured(this.sheaves));
    scene.add(this.sheaves);
    this.empties = new InstancedMesh(emptyBasket(), this.straw, EMPTIES.length);
    this.empties.frustumCulled = false;
    this.empties.receiveShadow = true;
    castsShadow(this.empties);
    shadeWhere(this.empties);
    scene.add(this.empties);
  }

  begin(S: State, fx: number, fz: number): void {
    this.nl = this.nb = this.ns = this.ne = 0;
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
        const n = Math.min(BASKETS.length, Math.floor((S.food + 20) / 28));
        for (let i = 0; i < n; i++) this.basket(x + BASKETS[i]![0], y, z + BASKETS[i]![1], q4.setFromAxisAngle(Y, i * 1.9), 0.95 + (i % 3) * 0.07);
        // as the store runs out, the baskets it stood in are left lying about
        for (let i = n; i < EMPTIES.length; i++) {
          const [a, b, turn, down] = EMPTIES[i]!, X = s.x + a, Z = s.y + b;
          q4.setFromAxisAngle(Y, turn);
          if (down) q4.multiply(q2.setFromAxisAngle(v3.set(1, 0, 0), 1.72));
          this.empties.setMatrixAt(this.ne++, m4.compose(v3.set(x + a, surfaceY(S, wrap(X), wrap(Z)) + (down ? 0.145 : 0), z + b), q4, s3.setScalar(1.15)));
        }
      }
    }
  }

  /** Wheat cut and tied, left standing in the stubble until its farmer shoulders it: then the sheaves go to them, one after another. */
  harvest(S: State, fx: number, fz: number, dt: number): void {
    for (const id of this.stooks.keys()) if (!S.vills.some((v) => v.id === id && v.sheaf)) this.stooks.delete(id);
    for (const v of S.vills) {
      if (!v.sheaf || v.in || tdist(v.x, v.y, fx, fz) > 40) continue;
      let k = this.stooks.get(v.id);
      if (!k) this.stooks.set(v.id, (k = { at: [], up: 0 }));
      if (!v.carry) while (k.at.length < v.sheaf) {
        const h = hash2(v.id * 7 + k.at.length, 44), a = (h % 63) / 10, r = k.at.length + 1 < v.sheaf ? 0.4 : 0.24;
        k.at.push([wrap(v.x + Math.cos(a) * r), wrap(v.y + Math.sin(a) * r), a]);
      }
      if (v.carry) k.up += dt / 0.4;
      k.at.forEach(([x, z, a], i) => {
        const u = Math.min(1, Math.max(0, k.up - i * 0.5)), e = u * u * (3 - 2 * u);
        if (u >= 1) return;
        const X = x + wd(x, v.x) * e, Z = z + wd(z, v.y) * e;
        q4.setFromAxisAngle(Y, a).multiply(q2.setFromAxisAngle(v3.set(1, 0, 0), 0.12 + 0.9 * e));
        this.sheaf(fx + wd(fx, X), surfaceY(S, wrap(X), wrap(Z)) + 0.02 + 0.34 * Math.sin(e * 2.2), fz + wd(fz, Z), q4, 0.72 * (1 - 0.6 * e * e));
      });
    }
  }

  /** The timber lying at each building site: a log for every two brought, fewer as the walls go up. */
  sites(S: State, fx: number, fz: number, far: number): void {
    if (far > 60) return;
    for (const s of S.structs) if (s.prog < 1 && s.tribe === 0) {
      const need = STRUCTS[s.k].wood, r = STRUCT_MODELS[s.k].r * (sizeOf(s) >= 2 ? 1 : 0.65);
      this.stack(S, centreX(s), centreY(s), fx, fz, wayOf(s), r, Math.max(0, (brought(s) - Math.max(0, s.prog - 0.12) / 0.7 * need)) / 2);
    }
    for (const b of S.homes) if (b.up > 0.02 && b.up < 0.8 && !b.clay && b.lv + 1 < HOMES.length)
      this.stack(S, b.x + 0.5, b.y + 0.5, fx, fz, b.next ?? b.turn ?? ((hash2(b.id, 3) % 4) * Math.PI) / 2, HOMES[b.lv + 1]!.r, (1.5 + b.lv * 1.5) * Math.min(1, b.up * 8) * (1 - Math.max(0, b.up - 0.35) / 0.45));
  }

  /** A raft under everybody who is crossing the water: four logs, and two sticks lashed across them. */
  rafts(S: State, fx: number, fz: number, alpha: number, time: number): void {
    for (const v of S.vills) if (v.trip?.raft) {
      const x = fx + wd(fx, v.px + wd(v.px, v.x) * alpha), z = fz + wd(fz, v.py + wd(v.py, v.y) * alpha), y = afloat(v.id, time), a = -v.face;
      if (Math.hypot(x - fx, z - fz) > 40) continue;
      q2.setFromAxisAngle(Y, a).multiply(q4.setFromAxisAngle(Z, Math.sin(time * 1.3 + v.id * 2) * 0.05));
      for (let i = 0; i < 4; i++) {
        const c = (i - 1.5) * 0.082, l = ((hash2(v.id, i) % 9) - 4) * 0.007;
        this.log(x + Math.sin(a) * c + Math.cos(a) * l, y, z + Math.cos(a) * c - Math.sin(a) * l, q2, 0.62);
      }
      this.log(x + Math.cos(a) * BOW, y + 0.2, z - Math.sin(a) * BOW, q4.setFromAxisAngle(Z, Math.PI / 2), 0.44, 0.2);
      q4.setFromAxisAngle(Y, a + Math.PI / 2);
      for (const l of [-0.13, 0.13]) this.log(x + Math.cos(a) * l, y + 0.045, z - Math.sin(a) * l, q4, 0.5, 0.17);
    }
  }

  /** `n` logs on the clear corner of a site of radius r. */
  private stack(S: State, x: number, y: number, fx: number, fz: number, turn: number, r: number, n: number): void {
    if (n <= 0 || tdist(x, y, fx, fz) > 34) return;
    const c = Math.cos(turn), s = Math.sin(turn), px = 0.62 * r, pz = 0.62 * r, X = x + px * c + pz * s, Z = y - px * s + pz * c, a = turn + 0.75, k = 0.8;
    const at = [fx + wd(fx, X), surfaceY(S, wrap(X), wrap(Z)), fz + wd(fz, Z)] as const;
    for (let i = 0; i < Math.min(12, Math.ceil(n)); i++) {
      // rows of 4, 3, 2, 1, then a few more laid across the front
      let j = i % 10, row = 0;
      while (j >= 4 - row) j -= 4 - row++;
      const h = hash2(i, Math.round(x * 7)), across = (j - (3 - row) / 2) * 0.135 * k + (i > 9 ? 0.34 : 0), along = ((h % 9) - 4) * 0.01;
      this.log(at[0] + Math.sin(a) * across + Math.cos(a) * along, at[1] + (0.068 + row * 0.115) * k, at[2] + Math.cos(a) * across - Math.sin(a) * along, q4.setFromAxisAngle(Y, a + (((h >>> 5) % 9) - 4) * 0.016), k);
    }
  }

  private log(x: number, y: number, z: number, q: Quaternion, k = 1, thick = k): void {
    if (this.nl < CAP) this.logs.setMatrixAt(this.nl++, m4.compose(v3.set(x, y, z), q, s3.set(k, thick, thick)));
  }

  private basket(x: number, y: number, z: number, q: Quaternion, k = 1): void {
    if (this.nb < CAP) this.baskets.setMatrixAt(this.nb++, m4.compose(v3.set(x, y, z), q, s3.setScalar(k)));
  }

  sheaf(x: number, y: number, z: number, q: Quaternion, k = 1, ripe = 1): void {
    if (this.ns >= CAP) return;
    this.sheaves.setColorAt(this.ns, col.set(this.field).lerp(GOLD, ripe).multiplyScalar(0.86));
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
    for (const [m, n] of [[this.logs, this.nl], [this.baskets, this.nb], [this.sheaves, this.ns], [this.empties, this.ne]] as const) {
      m.count = n;
      m.visible = n > 0;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }
}
