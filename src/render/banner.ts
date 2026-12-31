/**
 * The prayer banner beside the Hearth (sim/prayer.ts): the pole stays, and the cloth runs up and down it. The hand takes
 * hold of the cloth and sets `held`; let go, it settles at the height the village is being called with.
 */
import { Color, InstancedMesh, Matrix4, MeshLambertMaterial, Quaternion, Vector3, Vector4, type Scene } from 'three';
import { bannerSpot } from '../sim/prayer';
import { wd, type State } from '../sim/world';
import { sight } from './casters';
import { snowy } from './foliage';
import { PRAYER_CLOTH, PRAYER_POLE } from './housemodels';
import { castsShadow, extendShader, glows, worldMat } from './materials';
import { surfaceY } from './scale';
import { surfaced } from './surfaces';

const m4 = new Matrix4(), q4 = new Quaternion(), s3 = new Vector3(), at = new Vector3(), Y = new Vector3(0, 1, 0), c1 = new Color();
/** Turned a little, so its folds catch the light from where you first look. */
const TURN = 0.32;
/** It swings round on its rope a little, as if in the wind, so that you never see it edge on: how far off facing you (or away from you) it may be, how far it swings, and how fast. */
const OFF = 0.8, MOST = 1.35, SWING = 0.7;
const EMBER = new Color('#ff3d0c'), GOLD = new Color('#ffb038');
/** From this high up it is a few pixels, and sinks away: from the very top every draw call counts (`npm run perf`). */
const GONE = [62, 78] as const;
/** The middle of the carved sun above the foot (TALL in scripts/buildings/banner.py). */
const TOP = 3.02;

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
  /** How much bigger than it is it is drawn, from further off, and which way the cloth's width lies (x and z). */
  size = 1;
  readonly across = { x: 1, z: 0 };
  private pole: InstancedMesh;
  private cloth: InstancedMesh;
  private uSwing = { value: new Vector3() };
  private lean = 0;
  /** How far it has swung from the way it was set up, and where the carved sun is (not bent). */
  swung = 0;
  readonly sun = new Vector3();
  private uSun = { value: new Vector4() };
  private goal = 0;
  private pace = 0;
  private maps = 0;
  private uTurn = { value: 0 };
  private uDread = { value: 0 };

  constructor(scene: Scene) {
    const paint = () => surfaced(worldMat(new MeshLambertMaterial({ vertexColors: true })));
    const hung = extendShader(glows(paint()), 'hung', (sh) => {
      sh.uniforms.uSwing = this.uSwing;
      sh.uniforms.uDread = this.uDread;
      // hung out in dread it is dark, and singed along the hem
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uDread;\nvarying vec2 vHem;').replace('#include <opaque_fragment>', 'float singe = smoothstep(0.62 + 0.13 * sin(vHem.x * 31.0) * sin(vHem.x * 13.0 + 1.0), 1.02, vHem.y);\n  outgoingLight *= mix(vec3(1.0), vec3(0.5, 0.42, 0.42) * (1.0 - 0.85 * singe), uDread);\n#include <opaque_fragment>');
      // below the bar it moves in the wind, more towards the hem, and billows as it is hauled up or let down
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 uSwing;\nvarying vec2 vHem;').replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
  float drop = clamp((${PRAYER_CLOTH.h.toFixed(3)} - position.y) / ${(PRAYER_CLOTH.h * 2).toFixed(3)}, 0.0, 1.25), gust = 0.6 + 0.4 * sin(uSwing.x * 0.31);
  transformed.z += drop * (0.020 * gust * sin(uSwing.x * 1.7 - drop * 3.4 + position.x * 4.0) + 0.012 * sin(uSwing.x * 2.9 - drop * 5.0 - position.x * 9.0) + 0.018 * gust) + drop * drop * uSwing.z;
  transformed.x += drop * drop * 0.016 * sin(uSwing.x * 1.1) * gust;
  vHem = vec2(position.x, drop);`);
    });
    // the stones stay where they are while the pole turns in them, and the sun lights up with the prayer that reaches it
    const stood = extendShader(snowy(paint(), 0.3), 'stood', (sh) => {
      sh.uniforms.uSun = this.uSun;
      sh.uniforms.uTurn = this.uTurn;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTurn;\nvarying float vLit;')
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n  float tw = uTurn * smoothstep(0.13, 0.46, position.y), tC = cos(tw), tS = sin(tw);\n  objectNormal.xz = vec2(tC * objectNormal.x + tS * objectNormal.z, tC * objectNormal.z - tS * objectNormal.x);')
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n  transformed.xz = vec2(tC * transformed.x + tS * transformed.z, tC * transformed.z - tS * transformed.x);\n  vLit = smoothstep(${(TOP - 0.30).toFixed(2)}, ${(TOP - 0.17).toFixed(2)}, position.y);`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec4 uSun;\nvarying float vLit;')
        .replace('#include <opaque_fragment>', 'outgoingLight = mix(outgoingLight, uSun.rgb * (0.12 + 30.0 * pow(max(dot(diffuseColor.rgb, vec3(0.33)), 0.0), 2.0)) + vec3(0.22, 0.12, 0.03) * outgoingLight, vLit * uSun.a);\n#include <opaque_fragment>');
    });
    const make = (g: InstancedMesh['geometry'], mat: MeshLambertMaterial) => {
      const m = new InstancedMesh(g, mat, 1);
      m.frustumCulled = false;
      m.receiveShadow = true;
      castsShadow(m);
      // only into the shadow maps its shadow falls in
      m.onBeforeShadow = (_r, _o, _c, cam) => void (m.count = sight.slices.length && !(this.maps & (1 << sight.slices.findIndex((e) => e.camera === cam))) ? 0 : 1);
      m.onAfterShadow = () => void (m.count = 1);
      scene.add(m);
      return m;
    };
    this.pole = make(PRAYER_POLE.geo[0], stood);
    this.cloth = make(PRAYER_CLOTH.geo[0], hung);
  }

  /** Once a frame. `far` is how far the camera stands from it, `eye` where it stands, and `light` the prayer that reaches the sun. */
  update(S: State, fx: number, fz: number, time: number, dt: number, far: (x: number, y: number, z: number) => number, eye: { x: number; z: number }, light: { glow: number; dread: number }): void {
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
    this.maps = sight.shades(x, y + 1.6, z, 1.8);
    this.pole.visible = this.cloth.visible = big > 0 && (sight.sees(x, y + 1.6, z, 1.8) || this.maps > 0);
    this.pole.castShadow = this.cloth.castShadow = d < 40;
    // from further off it is a little bigger than it is, so it can still be told how high it hangs
    const size = big * (1 + 0.4 * Math.min(1, Math.max(0, (d - 18) / 30)));
    this.size = size;
    s3.setScalar(size);
    this.sun.set(x, y + TOP * Math.max(size, 0.6), z);
    if (this.held === null) this.turn(Math.atan2(eye.x - x, eye.z - z), dt);
    [this.across.x, this.across.z] = [Math.cos(TURN + this.swung), -Math.sin(TURN + this.swung)];
    this.uTurn.value = this.swung;
    this.uDread.value += ((light.glow > 0.05 ? light.dread : 0) - this.uDread.value) * Math.min(1, dt);
    c1.copy(GOLD).lerp(EMBER, light.dread);
    this.uSun.value.set(c1.r * 1.5, c1.g * 1.5, c1.b * 1.5, Math.min(1, light.glow * 1.15) * (0.92 + 0.08 * Math.sin(time * 1.9)));
    this.pole.geometry = PRAYER_POLE.geo[lod]!;
    this.cloth.geometry = PRAYER_CLOTH.geo[lod]!;
    this.pole.setMatrixAt(0, m4.compose(at.set(x, y, z), q4.setFromAxisAngle(Y, TURN), s3));
    this.cloth.setMatrixAt(0, m4.compose(at.set(x, y + this.y * size, z), q4.setFromAxisAngle(Y, TURN + this.swung), s3));
    this.pole.instanceMatrix.needsUpdate = this.cloth.instanceMatrix.needsUpdate = true;
  }

  /** Swing round until you see enough of it, from before or behind (it is painted on both sides). `to` is the way to the eye. */
  private turn(to: number, dt: number): void {
    const half = (a: number) => a - Math.PI * Math.round(a / Math.PI), off = half(to - TURN - this.swung);
    let want = Math.abs(off) > OFF ? this.swung + off - Math.sign(off) * OFF : this.swung;
    if (Math.abs(want) > MOST) want = half(want);
    this.goal = Math.abs(off) > OFF ? want : Math.abs(this.goal - this.swung) > 0.01 && Math.abs(half(to - TURN - this.goal)) <= OFF ? this.goal : this.swung;
    const step = Math.min(dt, 0.1);
    this.pace += (Math.max(-SWING, Math.min(SWING, (this.goal - this.swung) * 2)) - this.pace) * Math.min(1, step * 3);
    this.swung += this.pace * step;
  }
}
