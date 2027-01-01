import { BufferAttribute, BufferGeometry, Color, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshLambertMaterial, Vector4, type Scene } from 'three';
import { extendShader, worldMat } from './materials';

const BIRDS = 11;

/**
 * One dove after its sheet (design/sheets/dove.webp): plump body, round head, a fan of a tail, and wings made feather by feather.
 * It faces +z, about 0.55 across. `part` is what kind of thing a point belongs to: 0 body, 1 wing, 2 beak and eye (which keep their colour).
 */
export function doveGeo(): BufferGeometry {
  const pos: number[] = [], col: number[] = [], nor: number[] = [], part: number[] = [], c = new Color();
  const put = (p: number[], n: number[], hex: string, k: number) => { c.set(hex); pos.push(...p); nor.push(...n); col.push(c.r, c.g, c.b); part.push(k); };
  // the body: rings along its length [z, radius, height of the middle]
  const rings = [[-0.125, 0.012, 0.012], [-0.085, 0.036, 0.004], [-0.03, 0.055, -0.002], [0.03, 0.058, -0.002], [0.08, 0.044, 0.008], [0.108, 0.033, 0.022], [0.135, 0.034, 0.03], [0.16, 0.022, 0.029], [0.17, 0.008, 0.026]], SIDES = 8;
  const at = (i: number, j: number): [number[], number[]] => {
    const [z, r, y] = rings[i]! as [number, number, number], a = (j / SIDES) * Math.PI * 2, x = Math.cos(a), h = Math.sin(a), q = rings[Math.min(i + 1, rings.length - 1)]!, o = rings[Math.max(i - 1, 0)]!;
    const fall = -(q[1]! - o[1]!) / (q[0]! - o[0]!), l = Math.hypot(1, fall);
    return [[x * r, y + h * r, z], [x / l, h / l, fall / l]];
  };
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < SIDES; j++) for (const [a, b] of [[i, j], [i, j + 1], [i + 1, j + 1], [i, j], [i + 1, j + 1], [i + 1, j]] as const) {
    const [p, n] = at(a, b);
    put(p, n, n[1]! < -0.3 ? '#efe4cf' : '#fbf8f0', 0);
  }
  // beak and eyes
  for (const [x, y] of [[-1, 0], [1, 0]] as const) {
    put([0.007 * x, 0.028, 0.165], [x, 0.4, 0.3], '#dd8f8c', 2); put([0, 0.034 + y, 0.163], [x, 0.4, 0.3], '#dd8f8c', 2); put([0, 0.022, 0.197], [x, 0.4, 0.3], '#c97a78', 2);
    for (const [a, b] of [[-0.006, -0.006], [0.006, -0.006], [0, 0.007]] as const) put([x * 0.0325, 0.036 + b, 0.143 + a], [x, 0, 0], '#1d1a1c', 2);
  }
  /** A feather: a long blade with a rounded end, from `p` along (dx, dz). */
  const feather = (x: number, y: number, z: number, dx: number, dz: number, wide: number, hex: string, k: number) => {
    const l = Math.hypot(dx, dz), sx = (-dz / l) * wide, sz = (dx / l) * wide, n = [0, 1, 0], P = (t: number, w: number, d = 0) => [x + dx * t + sx * w, y + d, z + dz * t + sz * w];
    const base = new Color(hex).multiplyScalar(0.9).getStyle();
    for (const [v, h] of [[P(0, -0.6), base], [P(0, 0.6), base], [P(0.8, 1), hex], [P(0, -0.6), base], [P(0.8, 1), hex], [P(0.8, -1), hex], [P(0.8, -1), hex], [P(0.8, 1), hex], [P(1, 0), hex]] as const) put(v as number[], n, h, k);
  };
  for (let i = -3; i <= 3; i++) { const a = i * 0.19; feather(0, 0.012 - Math.abs(i) * 0.001, -0.095, Math.sin(a) * 0.13, -Math.cos(a) * 0.13, 0.014, i % 2 ? '#f1ebdd' : '#fbf8f0', 0); }
  for (const s of [-1, 1]) {
    // the arm that carries them, then seven feathers behind it and five long ones that make the tip
    const arm: [number, number][] = [[0.035, 0.066], [0.095, 0.088], [0.155, 0.082], [0.205, 0.05]];
    for (let i = 0; i < 3; i++) {
      const [x, z] = arm[i]!, [X, Z] = arm[i + 1]!;
      for (const v of [[x, z], [X, Z], [X, Z - 0.045], [x, z], [X, Z - 0.045], [x, z - 0.055]]) put([s * v[0]!, 0.018, v[1]!], [0, 1, 0], '#fbf8f0', 1);
    }
    for (let i = 0; i < 7; i++) feather(s * (0.045 + i * 0.019), 0.014, 0.03 + Math.sin(i * 0.45) * 0.014, s * (0.004 + i * 0.005), -0.1, 0.0125, i % 2 ? '#efe7d6' : '#f8f3e7', 1);
    for (let i = 0; i < 6; i++) { const a = 0.35 + i * 0.235; feather(s * (0.165 + i * 0.007), 0.0145, 0.04 + i * 0.004, s * Math.sin(a) * (0.1 + i * 0.009), -Math.cos(a) * (0.1 + i * 0.009), 0.012, i % 2 ? '#efe7d6' : '#f8f3e7', 1); }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  g.setAttribute('part', new BufferAttribute(new Float32Array(part), 1));
  return g;
}

/**
 * A flock that circles over the Hearth by day: white doves where the village loves its god, black crows where it goes in dread.
 * Each bird's way, its wing beats and its rests on the air are all worked out in the vertex shader, in one draw call.
 */
export class Doves {
  readonly mesh: Mesh;
  private u = { uNest: { value: new Vector4() }, uWhen: { value: 0 }, uMany: { value: 0 }, uCrow: { value: 0 }, uDay: { value: 1 } };
  private shown = 0;
  private clock = 0;
  /** A world just opened: whoever belongs there is there already. */
  fresh = true;

  constructor(scene: Scene) {
    const one = doveGeo(), g = new InstancedBufferGeometry();
    for (const k of ['position', 'normal', 'color', 'part']) g.setAttribute(k, one.getAttribute(k));
    g.setAttribute('bird', new InstancedBufferAttribute(new Float32Array(Array.from({ length: BIRDS }, (_, i) => [i, ((i * 0.618) % 1) * 2 - 1, (i * 0.377) % 1]).flat()), 3));
    const mat = extendShader(worldMat(new MeshLambertMaterial({ vertexColors: true, side: DoubleSide })), 'doves', (sh) => {
      Object.assign(sh.uniforms, this.u);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', /* glsl */ `#include <common>
attribute vec3 bird;
attribute float part;
uniform vec4 uNest;
uniform float uWhen, uMany, uCrow;
// two or three loose parties, each on a wide, uneven ring of its own
vec3 dvWay(float t) {
  float party = floor(bird.x / 4.0), a = t * (0.34 - 0.05 * party) + party * 2.3 + bird.z * 0.55 + bird.x * 0.07, r = (3.1 + party * 1.5 + bird.y * 0.55) * (1.0 + 0.16 * sin(a * 2.0 + party) + 0.05 * sin(t * 0.7 + bird.z * 20.0));
  return uNest.xyz + vec3(cos(a) * r, 3.3 + party * 0.55 + bird.y * 0.3 + 0.35 * sin(a * 1.5 + bird.z * 3.0), sin(a) * r);
}`).replace('#include <beginnormal_vertex>', /* glsl */ `
  float dvT = uWhen + bird.z * 3.0, dvSide = sign(position.x);
  vec3 dvAt = dvWay(dvT), dvOn = normalize(dvWay(dvT + 0.06) - dvAt), dvNext = normalize(dvWay(dvT + 0.5) - dvWay(dvT + 0.44));
  // leaning into the turn
  float dvLean = clamp(dot(cross(dvOn, dvNext), vec3(0.0, 1.0, 0.0)) * 3.2, -0.7, 0.7);
  vec3 dvLeft = normalize(cross(vec3(0.0, 1.0, 0.0), dvOn)), dvUp = cross(dvOn, dvLeft);
  vec3 dvL = dvLeft * cos(dvLean) - dvUp * sin(dvLean), dvU = dvUp * cos(dvLean) + dvLeft * sin(dvLean);
  // a run of beats, then a rest on spread wings; the tip always a little behind the arm
  float dvWork = smoothstep(-0.35, 0.25, sin(uWhen * 0.9 + bird.z * 30.0)), dvB = uWhen * (21.0 + 4.0 * bird.z) + bird.x * 2.1;
  float dvA = mix(0.2 + 0.04 * sin(uWhen * 2.0 + bird.x), 0.18 + 0.85 * sin(dvB), dvWork), dvTip = dvA + mix(0.1, 0.5 * sin(dvB - 1.0) - 0.05, dvWork);
  float dvX = abs(position.x), dvArm = clamp(dvX - 0.035, 0.0, 0.125), dvHand = max(0.0, dvX - 0.16);
  vec3 dvP = position, objectNormal = normal;
  if (part == 1.0) {
    dvP.x = dvSide * (0.035 + cos(dvA) * dvArm + cos(dvTip) * dvHand);
    dvP.y += sin(dvA) * dvArm + sin(dvTip) * dvHand;
    float dvN = dvHand > 0.0 ? dvTip : dvA;
    objectNormal = vec3(-dvSide * sin(dvN), cos(dvN), 0.0);
  }
  dvP.y -= dvWork * 0.018 * sin(dvB);
  objectNormal = normalize(dvL * objectNormal.x + dvU * objectNormal.y + dvOn * objectNormal.z);`)
        .replace('#include <begin_vertex>', /* glsl */ `
  float dvBig = smoothstep(0.0, 0.12, uMany - bird.x / ${BIRDS}.0) * uNest.w;
  vec3 transformed = dvBig > 0.0 ? dvAt + (dvL * dvP.x + dvU * dvP.y + dvOn * dvP.z) * dvBig : vec3(0.0, -90.0, 0.0);`)
        .replace('#include <color_vertex>', `#include <color_vertex>
  if (part < 1.5) vColor.rgb = mix(vColor.rgb, vec3(0.035, 0.034, 0.045) * (0.6 + vColor.r), uCrow);
  else vColor.rgb = mix(vColor.rgb, vec3(0.05), uCrow);`);
      // daylight comes through a white wing from above
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * 0.2 * uDay;').replace('#include <common>', '#include <common>\nuniform float uDay;');
    });
    this.mesh = new Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  /** `x`, `y`, `z`: the Hearth, at its nearest image; `want`: −1 (crows) to 1 (doves); `dist`: how far the camera is from its focus. */
  update(dt: number, x: number, y: number, z: number, want: number, night: number, dist: number): void {
    this.clock = (this.clock + dt) % 3600;
    if (this.fresh) [this.fresh, this.shown, this.u.uCrow.value] = [false, want ? 9 : 0, Number(want < 0)];
    const to = Math.abs(want) * (1 - Math.min(1, night * 1.6)), turned = want !== 0 && Number(want < 0) !== this.u.uCrow.value;
    this.shown = Math.min(this.shown, 1.12);
    // they come and go a bird at a time; one kind is gone before the other comes
    this.shown += Math.max(-dt * 0.25, Math.min(dt * 0.12, (turned ? 0 : to * 1.12) - this.shown));
    if (turned && this.shown <= 0.01) this.u.uCrow.value = Number(want < 0);
    const size = 1.15 * Math.min(1, Math.max(0, (52 - dist) / 14));
    this.mesh.visible = this.shown > 0.01 && size > 0.01;
    this.u.uNest.value.set(x, y, z, size);
    this.u.uWhen.value = this.clock;
    this.u.uMany.value = this.shown;
    this.u.uDay.value = 1 - night;
  }
}
