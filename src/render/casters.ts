import {
  DoubleSide, Frustum, InstancedMesh, Matrix4, MeshBasicMaterial, Vector3, type BufferGeometry, type Camera, type Color, type Material, type PerspectiveCamera, type Scene,
} from 'three';
import { bendDrop } from './bend';

/** One shadow map, and the stretch of the view (in depth from the camera) that it shades. */
interface Slice { camera: Camera; lo: number; hi: number }

const v3 = new Vector3(), far3 = new Vector3(), m4 = new Matrix4();

/**
 * What can be seen this frame, and what can throw a shadow into it. Everything in the world is
 * bent and instanced, so three can't work this out by itself: it would draw every building on the
 * planet, three times over again for its shadow. sky.ts keeps it up to date.
 */
class Sight {
  readonly slices: Slice[] = [];
  private frustum = new Frustum();
  readonly eye = new Vector3();
  readonly ahead = new Vector3(0, 0, -1);
  private sun = new Vector3(0, 1, 0);

  /** Each frame, once the camera and the sun are where they will be. */
  look(cam: PerspectiveCamera, sun: Vector3): void {
    cam.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    this.eye.setFromMatrixPosition(cam.matrixWorld);
    cam.getWorldDirection(this.ahead);
    this.sun.copy(sun);
  }

  /** Whether a ball of radius r standing at (x, y, z) on the unbent world shows. */
  sees(x: number, y: number, z: number, r: number): boolean {
    v3.set(x, y - bendDrop(x, z), z);
    for (let i = 0; i < 4; i++) if (this.frustum.planes[i]!.distanceToPoint(v3) < -r) return false;
    return true;
  }

  /** Which shadow maps its shadow falls in, as bits. */
  shades(x: number, y: number, z: number, r: number): number {
    v3.set(x, y - bendDrop(x, z), z);
    // the shadow runs from it down the light until it meets the ground
    far3.copy(v3).addScaledVector(this.sun, -Math.min(24, (2 * r + 0.6) / Math.max(0.08, this.sun.y)));
    for (let i = 0; i < 4; i++) {
      const p = this.frustum.planes[i]!;
      if (p.distanceToPoint(v3) < -r && p.distanceToPoint(far3) < -r) return 0;
    }
    const a = v3.sub(this.eye).dot(this.ahead), b = far3.sub(this.eye).dot(this.ahead), lo = Math.min(a, b) - r, hi = Math.max(a, b) + r;
    let bits = 0;
    for (let i = 0; i < this.slices.length; i++) if (hi > this.slices[i]!.lo && lo < this.slices[i]!.hi) bits |= 1 << i;
    return bits;
  }
}
export const sight = new Sight();

/** Shadows are cast by the finer model within this far of the camera. */
const CLOSE = 17;
const unseen = new MeshBasicMaterial({ colorWrite: false, depthWrite: false, shadowSide: DoubleSide }); // (a roof is an open shell: lit from outside, it must still stop the light)

/** Draw a mesh in shadow maps only, `live(slice)` of it in each. */
export function shadowOnly(m: InstancedMesh, live: (slice: number) => number): void {
  m.onBeforeRender = () => void (m.count = 0);
  m.onBeforeShadow = (_r, _o, _c, cam) => void (m.count = live(sight.slices.findIndex((s) => s.camera === cam)));
}

/** All of a mesh stands between these two distances from the camera: leave it out of the shadow maps that only shade nearer or further than that. */
export function shadeBetween(m: InstancedMesh, from: number, to: number): void {
  let n = 0;
  m.onBeforeShadow = (_r, _o, _c, cam) => {
    const s = sight.slices.find((e) => e.camera === cam);
    n = m.count;
    // (things off to the side are less deep into the picture than they are far away, and shadows run on a little)
    if (s && (s.hi < from * 0.72 - 6 || s.lo > to + 6)) m.count = 0;
  };
  m.onAfterShadow = () => void (m.count = n);
}

/**
 * The shadows of many copies of one model: a simpler shape stands in for it, and each shadow map is
 * only given the ones whose shadow falls in it.
 */
export class Casters {
  private meshes: { m: InstancedMesh; n: number; live: number }[] = [];

  /** `near` casts close to the camera, `far` everywhere else. */
  constructor(scene: Scene, near: BufferGeometry, far: BufferGeometry, private cap: number, depth: Material) {
    // the last of them is for those close by, in the first shadow map
    const maps = sight.slices.length;
    for (let j = 0; j < (maps && near !== far ? maps + 1 : maps); j++) {
      const i = j % maps, m = new InstancedMesh(j < maps ? far : near, unseen, cap), rec = { m, n: 0, live: 0 };
      m.frustumCulled = false;
      m.castShadow = true;
      m.customDepthMaterial = depth;
      m.visible = false;
      shadowOnly(m, (s) => (s === i ? rec.live : 0));
      scene.add(m);
      this.meshes.push(rec);
    }
  }

  add(at: Matrix4, slices: number, c?: Color): void {
    const maps = sight.slices.length, e = at.elements, close = Math.hypot(e[12]! - sight.eye.x, e[13]! - sight.eye.y, e[14]! - sight.eye.z) < CLOSE;
    for (let i = 0; i < maps; i++) {
      const k = (!i && close && this.meshes[maps]) || this.meshes[i]!;
      if (!(slices & (1 << i)) || k.n >= this.cap) continue;
      if (c) k.m.setColorAt(k.n, c);
      k.m.setMatrixAt(k.n++, at);
    }
  }

  flush(): void {
    for (const k of this.meshes) {
      k.live = k.m.count = k.n;
      k.m.visible = k.n > 0;
      if (k.n) sent(k.m, k.n);
      k.n = 0;
    }
  }
}

/** Send the first n copies of a mesh to the graphics card, and no more. */
export function sent(m: InstancedMesh, n: number): void {
  for (const a of [m.instanceMatrix, m.instanceColor]) {
    if (!a) continue;
    a.clearUpdateRanges();
    a.addUpdateRange(0, n * a.itemSize);
    a.needsUpdate = true;
  }
}

/** The ball a model fits in: its middle's height and its radius (nothing until the model has arrived). */
export function ballOf(g: BufferGeometry): { y: number; r: number } {
  if (!g.getAttribute('position')) return { y: 0, r: 0 };
  if (!g.boundingSphere) g.computeBoundingSphere();
  const s = g.boundingSphere!;
  return { y: s.center.y, r: s.radius + Math.hypot(s.center.x, s.center.z) };
}
