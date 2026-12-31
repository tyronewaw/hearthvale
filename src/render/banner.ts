/**
 * The prayer banner beside the Hearth (sim/prayer.ts): the pole stays, and the cloth runs up and down it. The hand takes
 * hold of the cloth and sets `held`; let go, it settles at the height the village is being called with.
 */
import { InstancedMesh, Matrix4, MeshLambertMaterial, Quaternion, Vector3, type Scene } from 'three';
import { bannerSpot } from '../sim/prayer';
import { wd, type State } from '../sim/world';
import { sight } from './casters';
import { snowy } from './foliage';
import { PRAYER_CLOTH, PRAYER_POLE } from './housemodels';
import { castsShadow, extendShader, glows, worldMat } from './materials';
import { surfaceY } from './scale';
import { surfaced } from './surfaces';

const m4 = new Matrix4(), q4 = new Quaternion(), s3 = new Vector3(), at = new Vector3(), Y = new Vector3(0, 1, 0);
/** Turned a little, so its folds catch the light from where you first look. */
const TURN = 0.32;
/** From this high up it is a few pixels, and sinks away: from the very top every draw call counts (`npm run perf`). */
const GONE = [62, 78] as const;

export class Banner {
  /** The pole's foot in world units, x and z on the torus and y not bent. Null while there is no Hearth of ours. */
  foot: { x: number; y: number; z: number } | null = null;
  /** The middle of the cloth above the foot, at each of the three heights. */
  readonly heights: readonly [number, number, number] = [1.12, 1.62, 2.12];
  /** Half the cloth's width and height. */
  readonly half = { w: PRAYER_CLOTH.r, h: PRAYER_CLOTH.h };
  /** Where the middle of the cloth is drawn now, and how fast it is moving. */
  y = 1.12;
  private v = 0;
  /** The height the hand holds it at, while it has hold of it. */
  held: number | null = null;
  private pole: InstancedMesh;
  private cloth: InstancedMesh;
  private uSwing = { value: new Vector3() };
  private lean = 0;

  constructor(scene: Scene) {
    const paint = () => surfaced(worldMat(new MeshLambertMaterial({ vertexColors: true })));
    const hung = extendShader(glows(paint()), 'hung', (sh) => {
      sh.uniforms.uSwing = this.uSwing;
      // below the bar it moves in the wind, more towards the hem, and billows as it is hauled up or let down
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 uSwing;').replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
  float drop = clamp((${PRAYER_CLOTH.h.toFixed(3)} - position.y) / ${(PRAYER_CLOTH.h * 2).toFixed(3)}, 0.0, 1.25), gust = 0.6 + 0.4 * sin(uSwing.x * 0.31);
  transformed.z += drop * (0.020 * gust * sin(uSwing.x * 1.7 - drop * 3.4 + position.x * 4.0) + 0.012 * sin(uSwing.x * 2.9 - drop * 5.0 - position.x * 9.0) + 0.018 * gust) + drop * drop * uSwing.z;
  transformed.x += drop * drop * 0.016 * sin(uSwing.x * 1.1) * gust;`);
    });
    const make = (g: InstancedMesh['geometry'], mat: MeshLambertMaterial) => {
      const m = new InstancedMesh(g, mat, 1);
      m.frustumCulled = false;
      m.receiveShadow = true;
      castsShadow(m);
      scene.add(m);
      return m;
    };
    this.pole = make(PRAYER_POLE.geo[0], snowy(paint(), 0.3));
    this.cloth = make(PRAYER_CLOTH.geo[0], hung);
  }

  /** Once a frame. `far` is how far the camera stands from it. */
  update(S: State, fx: number, fz: number, time: number, dt: number, far: (x: number, y: number, z: number) => number): void {
    const p = bannerSpot(S);
    this.pole.visible = this.cloth.visible = !!p;
    if (!p) return void ((this.foot = null), (this.held = null));
    const y = surfaceY(S, p.x, p.y), foot = (this.foot ??= { x: 0, y: 0, z: 0 });
    [foot.x, foot.y, foot.z] = [p.x, y, p.y];
    const was = this.y;
    if (this.held !== null) {
      this.y = this.held;
      this.v = 0;
    } else {
      // it runs up smartly and settles with one small bounce
      for (let left = Math.min(dt, 0.1); left > 1e-4; left -= 1 / 120) {
        const h = Math.min(left, 1 / 120);
        this.v += ((this.heights[S.call]! - this.y) * 60 - this.v * 10.5) * h;
        this.y += this.v * h;
      }
    }
    const speed = dt > 0 ? Math.max(-3, Math.min(3, (this.y - was) / dt)) : 0;
    this.lean += (Math.abs(speed) * 0.05 - this.lean) * Math.min(1, dt * 6);
    this.uSwing.value.set(time, speed, this.lean);
    const x = fx + wd(fx, p.x), z = fz + wd(fz, p.y), d = far(x, y + 1.5, z), lod = d < 13 ? 0 : d < 32 ? 1 : 2;
    const big = Math.min(1, Math.max(0, (GONE[1] - d) / (GONE[1] - GONE[0])));
    this.pole.visible = this.cloth.visible = big > 0 && (sight.sees(x, y + 1.5, z, 1.7) || sight.shades(x, y + 1.5, z, 1.7) > 0);
    this.pole.castShadow = this.cloth.castShadow = d < 40;
    s3.setScalar(big);
    this.pole.geometry = PRAYER_POLE.geo[lod]!;
    this.cloth.geometry = PRAYER_CLOTH.geo[lod]!;
    q4.setFromAxisAngle(Y, TURN);
    this.pole.setMatrixAt(0, m4.compose(at.set(x, y, z), q4, s3));
    this.cloth.setMatrixAt(0, m4.compose(at.set(x, y + this.y * big, z), q4, s3));
    this.pole.instanceMatrix.needsUpdate = this.cloth.instanceMatrix.needsUpdate = true;
  }
}
