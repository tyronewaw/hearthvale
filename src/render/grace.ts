import {
  AdditiveBlending, BufferAttribute, Color, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicMaterial, Vector3, type Scene,
} from 'three';
import { bent } from './bend';
import { GRACE_GLSL } from './faces';
import { groundUniforms } from './ground';
import { extendShader } from './materials';
import { N } from '../sim/world';
import { skyUniforms } from './skycolour';

/** Spacing of the shafts of light in tiles, and how many each way from the middle of the view. */
const SPAN = 4, WAY = 5;
/** Motes of light a tile square has, over the same ground. */
const MOTES = 260, FIELD = 32;

/**
 * Where a god is well loved the air itself is different: soft shafts of sun stand over the meadows, and motes of
 * gold drift up out of the grass, by day pale and by night bright. Both are placed entirely in the vertex shader, on
 * a grid fixed to the planet, and read how each place feels (`uLand`); one draw call each, and none where nobody loves you.
 */
export class Grace {
  private shafts: Mesh;
  private motes: Mesh;
  private u = { uBase: { value: [0, 0] }, uSun: { value: new Vector3(0, 1, 0) }, uTint: { value: new Color() }, uGold: { value: new Color() }, uShow: { value: 1 } };

  constructor(scene: Scene) {
    const lit = () => bent(new MeshBasicMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, fog: false }));
    const quad = [[-1, 0], [1, 0], [1, 1], [-1, 0], [1, 1], [-1, 1]];
    const make = (mat: MeshBasicMaterial, cells: number[]) => {
      const g = new InstancedBufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(quad.flatMap(([x, y]) => [x!, y!, 0])), 3));
      g.setAttribute('cell', new InstancedBufferAttribute(new Float32Array(cells), 2));
      const m = new Mesh(g, mat);
      m.frustumCulled = false;
      m.renderOrder = 2.4;
      m.visible = false;
      scene.add(m);
      return m;
    };
    const HEAD = `#include <common>
attribute vec2 cell;
uniform vec2 uBase;
uniform vec3 uSun;
uniform float uTime, uShow;
uniform sampler2D uLand, uNoise, uHeight;
varying vec3 vAir;
const float GN = ${N}.0;
${GRACE_GLSL}
float graceAt(vec2 p) { return gGrace(textureLod(uLand, p / GN, 0.0).r * 2.55 - 1.28); }
vec3 airHash(vec2 c) { vec3 q = fract(vec3(c.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }`;
    const cells: number[] = [];
    for (let z = -WAY; z <= WAY; z++) for (let x = -WAY; x <= WAY; x++) if (Math.hypot(x, z) <= WAY + 0.3) cells.push(x, z);
    this.shafts = make(extendShader(lit(), 'shafts', (sh) => {
      Object.assign(sh.uniforms, this.u, { uTime: groundUniforms.uTime, uLand: groundUniforms.uLand, uNoise: groundUniforms.uNoise, uHeight: groundUniforms.uHeight });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', HEAD).replace('#include <begin_vertex>', /* glsl */ `
  vec2 at = floor(uBase / ${SPAN}.0) + cell;
  vec3 rnd = airHash(mod(at, GN / ${SPAN}.0) + 5.0);
  vec2 foot = (at + 0.1 + 0.8 * rnd.xy) * ${SPAN}.0;
  // clouds open and close above: each shaft comes and goes in its own time
  float open = smoothstep(0.1, 0.8, 0.5 + 0.5 * sin(uTime * (0.10 + 0.08 * rnd.z) + rnd.x * 40.0)), far = length(foot - uBase) / ${(SPAN * WAY).toFixed(1)};
  float there = graceAt(foot) * open * smoothstep(1.0, 0.6, far) * step(rnd.z, 0.5) * uShow;
  float ground = textureLod(uHeight, foot / GN, 0.0).r;
  vec3 root = vec3(foot.x, ground - 0.15, foot.y), axis = normalize(uSun), eye = normalize(cameraPosition - root - axis * 2.0);
  vec3 side = normalize(cross(axis, eye) + vec3(1e-4, 0.0, 0.0));
  float tall = 7.0 + 4.0 * rnd.y, wide = (0.5 + 0.9 * rnd.x) * (1.0 + 0.35 * position.y);
  vec3 transformed = there > 0.01 ? root + axis * position.y * tall + side * position.x * wide : vec3(0.0, -90.0, 0.0);
  // (not in the face of somebody standing in one)
  vAir = vec3(position.x, position.y, there * smoothstep(3.0, 11.0, distance(cameraPosition, root + axis * position.y * tall)));`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vAir;\nuniform vec3 uTint;\nuniform float uTime;')
        .replace('#include <color_fragment>', `
  float across = max(0.0, 1.0 - vAir.x * vAir.x), fine = 0.78 + 0.22 * sin(vAir.x * 9.0 + sin(vAir.x * 4.0 + uTime * 0.2) * 2.0);
  diffuseColor.rgb = uTint * across * across * fine * smoothstep(1.0, 0.25, vAir.y) * smoothstep(0.0, 0.10, vAir.y) * vAir.z;`);
    }), cells);
    const specks: number[] = [];
    for (let i = 0; i < MOTES; i++) specks.push(i, i * 7 + 3);
    this.motes = make(extendShader(lit(), 'motes', (sh) => {
      Object.assign(sh.uniforms, this.u, { uTime: groundUniforms.uTime, uLand: groundUniforms.uLand, uNoise: groundUniforms.uNoise, uHeight: groundUniforms.uHeight });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', HEAD).replace('#include <begin_vertex>', /* glsl */ `
  vec3 rnd = airHash(cell), own = airHash(cell + 71.0);
  // each has its place on a square that repeats over the land, rises from the grass, and begins again
  float life = fract(uTime * (0.045 + 0.05 * own.x) + own.y);
  vec2 foot = rnd.xy * ${FIELD}.0 + vec2(sin(uTime * 0.5 + own.z * 40.0), cos(uTime * 0.41 + own.x * 40.0)) * 0.5;
  foot = uBase + mod(foot - uBase + ${FIELD / 2}.0, ${FIELD}.0) - ${FIELD / 2}.0;
  float there = graceAt(foot) * sin(life * 3.1416) * smoothstep(${FIELD / 2}.0, ${FIELD / 2 - 5}.0, length(foot - uBase)) * uShow;
  vec3 mid = vec3(foot.x, textureLod(uHeight, foot / GN, 0.0).r + 0.1 + life * (1.2 + 1.6 * own.z), foot.y), eye = cameraPosition - mid;
  float dist = length(eye), big = (0.026 + 0.024 * own.x) * (0.7 + dist * 0.055);
  vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), eye)), up = normalize(cross(eye, right));
  vec3 transformed = there > 0.01 ? mid + (right * position.x + up * (position.y * 2.0 - 1.0)) * big : vec3(0.0, -90.0, 0.0);
  vAir = vec3(position.x, position.y * 2.0 - 1.0, there * (0.7 + 0.3 * sin(uTime * 2.1 + own.z * 50.0)) * smoothstep(0.8, 2.5, dist));`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vAir;\nuniform vec3 uGold;')
        .replace('#include <color_fragment>', `
  float r = length(vAir.xy), glow = max(0.0, 1.0 - r);
  diffuseColor.rgb = (uGold * glow * glow + vec3(1.0, 0.95, 0.8) * uGold.r * smoothstep(0.34, 0.12, r)) * vAir.z;`);
    }), specks);
  }

  /** `loved`: the most grace of any place in view; `night` 0 to 1; `dist`: how far the camera is from its focus. */
  update(fx: number, fz: number, loved: number, night: number, dist: number): void {
    // from high up a shaft is a hair and a mote smaller than a pixel
    const show = Math.min(1, loved * 2) * Math.min(1, Math.max(0, (44 - dist) / 16)), sun = skyUniforms.uSun.value, up = Math.max(0, Math.min(1, (sun.y - 0.05) / 0.3)) * (1 - night);
    this.shafts.visible = show * up > 0.01;
    this.motes.visible = show > 0.01;
    if (show <= 0.01) return;
    this.u.uShow.value = show;
    this.u.uBase.value = [fx, fz];
    this.u.uSun.value.set(sun.x, Math.min(0.72, Math.max(0.45, sun.y)), sun.z).normalize();
    this.u.uTint.value.copy(skyUniforms.uSunCol.value).lerp(GOLD, 0.5).multiplyScalar(0.22 * up);
    this.u.uGold.value.copy(GOLD).multiplyScalar(0.6 + 0.7 * night);
  }
}
const GOLD = new Color('#ffd27a');
