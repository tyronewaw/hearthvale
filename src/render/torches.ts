/**
 * The fire of the torches people carry after dark, and the light it throws: two real lights for the two groups nearest the middle
 * of the picture (they fall on faces, grass and walls), and a faint pool on the ground round everyone else's feet. The torch itself is
 * a tool in the fist (scripts/creatures/gear.py); villagers.ts says where the top of each one is.
 */
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PointLight, Quaternion, Vector3, type Scene } from 'three';
import { hash2 } from '../sim/rng';
import { wd, wrap, type State } from '../sim/world';
import { bendDrop, bent } from './bend';
import { poolTexture } from './buildings';
import { flameGeo, flameMaterial } from './fire';
import { WATER_Y, standY } from './scale';

/** How brightly torches burn just now, for the shader of whoever holds one (folk.ts). */
export const TORCHLIGHT = { value: 0 };
/** How finely a pool of light follows the ground. */
const CELLS = 12, PTS = (CELLS + 1) ** 2;
const MOST = 24, Y = new Vector3(0, 1, 0), LAMP = new Color('#ff9a4a');
const m4 = new Matrix4(), q4 = new Quaternion(), v3 = new Vector3(), s3 = new Vector3();

/** One burning torch: the top of it, the ground under it, and whose it is. */
export interface Brand { x: number; y: number; z: number; ground: number; id: number }

export class Torches {
  private flames: InstancedMesh;
  private pools: Mesh;
  private light: MeshBasicMaterial;

  /** Each with the group it lights: where that is now, and how bright it has got. */
  private lights: { l: PointLight; x: number; y: number; z: number; on: number; of: number }[] = [];

  constructor(scene: Scene, lights: boolean) {
    if (lights) for (let i = 0; i < 2; i++) {
      const l = new PointLight('#ff8f42', 0, 4.6, 0.7);
      scene.add(l);
      this.lights.push({ l, x: 0, y: 0, z: 0, on: 0, of: 0 });
    }
    this.flames = new InstancedMesh(flameGeo(), flameMaterial(), MOST);
    // (each pool is a little cloth of its own, laid over the ground every frame: a flat card cuts into every slope)
    const pg = new BufferGeometry(), uv = new Float32Array(MOST * PTS * 2), idx: number[] = [];
    for (let n = 0; n < MOST; n++) for (let j = 0; j <= CELLS; j++) for (let i = 0; i <= CELLS; i++) {
      const o = n * PTS + j * (CELLS + 1) + i, r = o + CELLS + 1;
      uv.set([i / CELLS, j / CELLS], o * 2);
      if (i < CELLS && j < CELLS) idx.push(o, r, o + 1, o + 1, r, r + 1);
    }
    pg.setAttribute('position', new BufferAttribute(new Float32Array(MOST * PTS * 3), 3).setUsage(DynamicDrawUsage));
    pg.setAttribute('uv', new BufferAttribute(uv, 2));
    pg.setIndex(idx);
    this.light = bent(new MeshBasicMaterial({ map: poolTexture(), color: LAMP, transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6 }));
    this.pools = new Mesh(pg, this.light);
    this.pools.renderOrder = 2;
    this.flames.renderOrder = 3;
    for (const m of [this.flames, this.pools]) {
      m.frustumCulled = false;
      m.visible = false;
      scene.add(m);
    }
  }

  /** `night`: 0 by day, when nobody lights one, to 1. */
  update(S: State, brands: readonly Brand[], time: number, night: number, dt: number, fx: number, fz: number): void {
    const lit = Math.min(1, Math.max(0, (night - 0.12) / 0.25));
    TORCHLIGHT.value = lit;
    let n = 0;
    if (lit > 0.01) for (const b of brands) {
      if (n >= MOST) break;
      const gust = 1 + 0.09 * Math.sin(time * 9 + b.id * 2.1) + 0.07 * Math.sin(time * 23 + b.id), turn = ((hash2(b.id, 5) % 64) / 64) * Math.PI;
      // (two cards across each other are one flame from every side)
      this.flames.setMatrixAt(n, m4.compose(v3.set(b.x, b.y - 0.012, b.z), q4.setFromAxisAngle(Y, turn), s3.set(0.32, 0.27 * gust, 0.32).multiplyScalar(0.5 + 0.5 * lit)));
      this.lay(S, n++, b, (b.ground <= WATER_Y ? 1.5 : 2.5) + 0.18 * gust);
    }
    this.light.opacity = lit * (this.lights.length ? 0.2 : 0.45);
    this.shine(brands, time, lit, dt, fx, fz);
    this.flames.count = n;
    this.flames.instanceMatrix.needsUpdate = true;
    this.pools.geometry.setDrawRange(0, n * CELLS * CELLS * 6);
    this.pools.geometry.attributes.position!.needsUpdate = n > 0;
    this.flames.visible = this.pools.visible = n > 0;
  }
  private lay(S: State, n: number, b: Brand, size: number): void {
    const at = this.pools.geometry.attributes.position!.array as Float32Array;
    for (let j = 0, o = n * PTS * 3; j <= CELLS; j++) for (let i = 0; i <= CELLS; i++) {
      const x = b.x + (i / CELLS - 0.5) * size, z = b.z + (j / CELLS - 0.5) * size;
      at[o++] = x;
      at[o++] = standY(S, wrap(x), wrap(z)) + 0.022;
      at[o++] = z;
    }
  }

  private shine(brands: readonly Brand[], time: number, lit: number, dt: number, fx: number, fz: number): void {
    if (!this.lights.length) return;
    const near = lit > 0.01 ? [...brands].sort((a, b) => Math.hypot(a.x - fx, a.z - fz) - Math.hypot(b.x - fx, b.z - fz)) : [];
    // the one in the middle of the picture, and the nearest who walks clear of that one
    const a = near[0], b = a && near.find((o) => Math.hypot(o.x - a.x, o.z - a.z) > 3), want = [a, b];
    // (a light stays with whom it has while that one still leads a group, so none jumps from hand to hand)
    if (a && b && (this.lights[0]!.of === b.id || this.lights[1]!.of === a.id)) want.reverse();
    for (const [i, L] of this.lights.entries()) {
      const g = want[i], band = g ? near.filter((o) => Math.hypot(o.x - g.x, o.z - g.z) < 2) : [], n = band.length || 1;
      const mid = (k: 'x' | 'y' | 'z') => band.reduce((t, o) => t + o[k], 0) / n;
      const x = mid('x'), y = mid('y') + 0.12, z = mid('z'), far = g ? Math.hypot(wd(L.x, x), wd(L.z, z)) : 9;
      // off to another group: out here first, then up there
      const there = g !== undefined && (far < 1.6 || L.on < 0.02), to = there ? lit * Math.min(1.5, 0.75 + 0.25 * n) : 0;
      if (there) {
        const k = L.on < 0.02 ? 1 : 1 - Math.exp(-dt * 6);
        L.x += (x - L.x) * k;
        L.y += (y - L.y) * k;
        L.z += (z - L.z) * k;
        L.of = g!.id;
      }
      L.on += (to - L.on) * (1 - Math.exp(-dt * 5));
      L.l.intensity = L.on * 1.5 * (1 + Math.sin(time * 11 + i * 2) * 0.07 + Math.sin(time * 27 + i) * 0.04);
      L.l.position.set(L.x, L.y - bendDrop(L.x, L.z), L.z);
    }
  }
}
