/**
 * The paper lantern of somebody's last wish (design/sheets/lantern.webp), with what they wish for painted on it. It floats
 * on a thread over their head while they wait, climbs into the sky when the wish comes true, and is torn if you are cruel.
 * Another hangs by the grave ever after: lit at dusk, dark, or in pieces on the ground.
 */
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CatmullRomCurve3, Color, CylinderGeometry, DoubleSide, InstancedBufferAttribute, InstancedMesh, LatheGeometry, Matrix4, MeshBasicMaterial,
  MeshLambertMaterial, PointLight, Quaternion, SphereGeometry, SRGBColorSpace, TextureLoader, TorusGeometry, TubeGeometry, Vector2, Vector3, type PerspectiveCamera, type Scene,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import paint from '../assets/ui/wishes.webp?url';
import type { SimEvent } from '../sim/events';
import { hash2 } from '../sim/rng';
import { PICTURES } from '../sim/wishes';
import { wd, type State, type WishId } from '../sim/world';
import { bendDrop, bent } from './bend';
import { Casters, sight } from './casters';
import { bentDepth, castsShadow, extendShader, worldMat } from './materials';
import { surfaceY } from './scale';
import { CELL, Sprites } from './sprites';
import { graveAt } from './graves';

const CAP = 64, NEAR = 40, SIZE = 0.2;
const m4 = new Matrix4(), q4 = new Quaternion(), q2 = new Quaternion(), v3 = new Vector3(), s3 = new Vector3(), Y = new Vector3(0, 1, 0), X = new Vector3(1, 0, 0), Z = new Vector3(0, 0, 1);
const WARM = new Color('#ffb057');

/** How full the paper is, from its lower ring (-0.5) to its upper one (0.5). */
const belly = (y: number): number => 0.36 + 0.2 * Math.sqrt(Math.max(0, 1 - (y * 1.72) ** 2)) + 0.02 * Math.cos(y * 6);

function colour(g: BufferGeometry, hex: string, kind: number, shade = (_y: number, _i: number): number => 1): BufferGeometry {
  const P = g.getAttribute('position') as BufferAttribute, C = new Float32Array(P.count * 3), K = new Float32Array(P.count).fill(kind), c = new Color(hex);
  for (let i = 0; i < P.count; i++) {
    const k = shade(P.getY(i), i);
    C.set([c.r * k, c.g * k, c.b * k], i * 3);
  }
  g.setAttribute('color', new BufferAttribute(C, 3));
  g.setAttribute('kind', new BufferAttribute(K, 1));
  g.deleteAttribute('uv');
  return g.index ? g.toNonIndexed() : g;
}
const rod = (pts: [number, number, number][], r: number, hex: string, n: number, sides = 3): BufferGeometry =>
  colour(new TubeGeometry(new CatmullRomCurve3(pts.map((p) => new Vector3(...p))), n, r, sides), hex, 0, (_y, i) => 0.78 + 0.3 * ((hash2(i, 9) % 100) / 100));

/** Rice paper over bent twigs, tied with twine: a ring above and below, four ribs, a knot, and a tail with a blue bead. */
function lanternGeo(): BufferGeometry {
  const out: BufferGeometry[] = [], ys = Array.from({ length: 11 }, (_, i) => i / 10 - 0.5);
  out.push(colour(new LatheGeometry(ys.map((y) => new Vector2(belly(y), y)), 26), '#f6e7c6', 1));
  for (const y of [-0.5, 0.5]) {
    out.push(colour(new TorusGeometry(belly(y) + 0.012, 0.03, 4, 18).rotateX(Math.PI / 2).translate(0, y, 0), '#a8713c', 0, (_y, i) => 0.75 + 0.35 * ((hash2(i >> 3, 4) % 100) / 100)));
    for (let i = 0; i < 4; i++) {
      const a = (i + 0.5) * (Math.PI / 2), r = belly(y) + 0.01;
      out.push(colour(new SphereGeometry(0.056, 5, 3).translate(Math.sin(a) * r, y, Math.cos(a) * r), '#8d6a40', 0, (_y, j) => (j % 3 ? 1 : 0.7)));
      out.push(rod([[Math.sin(a) * r, y, Math.cos(a) * r], [Math.sin(a) * r * 0.5, y * 1.42, Math.cos(a) * r * 0.5], [0, y * 1.72, 0]], 0.016, '#b58a55', 2));
    }
    out.push(colour(new SphereGeometry(0.05, 6, 4).scale(1, 0.85, 1).translate(0, y * 1.74, 0), '#9b7547', 0, (_y, j) => (j % 4 > 1 ? 1 : 0.72)));
  }
  for (let i = 0; i < 4; i++) {
    const a = (i + 0.5) * (Math.PI / 2);
    out.push(rod(ys.filter((_, j) => j % 2 === 0).map((y) => [Math.sin(a) * (belly(y) + 0.012), y, Math.cos(a) * (belly(y) + 0.012)]), 0.02, '#a8713c', 8));
  }
  out.push(rod([[0, -0.9, 0], [0.012, -1, 0], [0, -1.06, 0]], 0.013, '#9b7547', 2), colour(new SphereGeometry(0.052, 8, 6).translate(0, -1.1, 0), '#2f66c2', 0, (y) => 0.8 + (y + 1.1) * 6));
  for (let i = 0; i < 5; i++) out.push(rod([[0, -1.14, 0], [Math.sin(i * 1.3) * 0.03, -1.22, Math.cos(i * 1.3) * 0.03], [Math.sin(i * 1.3) * 0.055, -1.31, Math.cos(i * 1.3) * 0.055]], 0.009, '#b58a55', 2));
  const g = mergeGeometries(out.map((o) => (o.getAttribute('normal') ? o : (o.computeVertexNormals(), o))))!;
  return g;
}

/** A staff of driftwood with its top bent over, for a lantern to hang from. */
const WHOLE: [number, number, number][] = [[0, -0.05, 0], [0.012, 0.16, 0.004], [-0.01, 0.34, -0.003], [0.008, 0.47, 0], [0.05, 0.555, 0], [0.118, 0.57, 0], [0.165, 0.528, 0], [0.166, 0.49, 0]];
function crookGeo(pts = WHOLE, end = 0): BufferGeometry {
  const RINGS = 32, ROUND = 7, W = ROUND + 1;
  const t = new TubeGeometry(new CatmullRomCurve3(pts.map((p) => new Vector3(...p))), RINGS, 0.0135, ROUND);
  const P = t.getAttribute('position') as BufferAttribute, Nn = t.getAttribute('normal') as BufferAttribute, C = new Float32Array(P.count * 3), c = new Color('#8f6a45');
  // (driftwood: thick at the foot, with knots where the twigs came off)
  for (let i = 0; i < P.count; i++) {
    const ring = Math.floor(i / W), knot = [5, 11, 16, 23].reduce((m, r, j) => Math.max(m, Math.exp(-((ring - r) ** 2) / 0.8) * Math.max(0, Math.cos(((i % W) / ROUND) * Math.PI * 2 - j * 2.1))), 0);
    const d = 0.006 * (1 - ring / RINGS) + 0.011 * knot + 0.0025 * Math.sin(((i % W) % ROUND) * 2.4 + ring * 0.48);
    P.setXYZ(i, P.getX(i) + Nn.getX(i) * d, P.getY(i) + Nn.getY(i) * d, P.getZ(i) + Nn.getZ(i) * d);
  }
  t.computeVertexNormals();
  for (let i = 0; i < P.count; i++) {
    const k = 0.72 + 0.42 * ((hash2((i % W) % ROUND, 3) % 100) / 100) * (0.8 + 0.2 * Math.sin(P.getY(i) * 60 + ((i % W) % ROUND)));
    C.set([c.r * k, c.g * k, c.b * k], i * 3);
    // (where it broke, the wood is pale, and drawn out into splinters)
    const ring = Math.floor(i / W), from = end > 0 ? RINGS - ring : ring;
    if (!end || from > 3) continue;
    const long = (hash2(i % W === ROUND ? 0 : i % W, 12) % 100) / 100, w = from === 0 ? 1 : 0;
    C.set([0.62, 0.44, 0.25], i * 3);
    along.set(pts.at(end > 0 ? -1 : 0)![0] - pts.at(end > 0 ? -2 : 1)![0], pts.at(end > 0 ? -1 : 0)![1] - pts.at(end > 0 ? -2 : 1)![1], pts.at(end > 0 ? -1 : 0)![2] - pts.at(end > 0 ? -2 : 1)![2]).normalize().multiplyScalar(w * (long * 0.075 - 0.012));
    P.setXYZ(i, P.getX(i) + along.x, P.getY(i) + along.y, P.getZ(i) + along.z);
  }
  t.setAttribute('color', new BufferAttribute(C, 3));
  t.deleteAttribute('uv');
  return t;
}

/** The same staff snapped in two: a stump, and its bent top lying in the grass beside it. */
const snappedGeo = (): BufferGeometry =>
  mergeGeometries([
    crookGeo([[0, -0.05, 0], [0.008, 0.06, 0.003], [-0.004, 0.14, 0], [0.018, 0.225, 0.004]], 1),
    crookGeo([[0.1, 0.03, 0.05], [0.19, 0.016, 0.1], [0.27, 0.018, 0.12], [0.35, 0.02, 0.155], [0.4, 0.024, 0.205], [0.392, 0.026, 0.265], [0.345, 0.022, 0.28], [0.315, 0.018, 0.265]], -1),
  ])!;

/** Gone from whoever it belonged to: up into the sky, or down on the grass in tatters. */
interface Loose { up: boolean; cell: number; x: number; y: number; z: number; t: number; k: number; spin: number }

export class Lanterns {
  private paper: InstancedMesh;
  private cast: Casters;
  private look: InstancedBufferAttribute;
  private crook: InstancedMesh;
  private snapped: InstancedMesh;
  /** What the one over their head (or the nearest by a grave) throws on whoever and whatever is under it. */
  private light: PointLight | null = null;
  private thread: InstancedMesh;
  private halo: Sprites;
  private loose: Loose[] = [];
  private uNight = { value: 0 };
  private eye = new Vector3();
  private n = 0;
  /** The one over somebody's head: where it has got to, and whose it is. */
  private at = new Vector3();
  private whose = 0;
  private cell = 0;
  private size = 1;

  constructor(scene: Scene, lights: boolean) {
    if (lights) scene.add((this.light = new PointLight('#ffa552', 0, 2.6, 1.3)));
    const tex = new TextureLoader().load(paint);
    tex.colorSpace = SRGBColorSpace;
    tex.anisotropy = 4;
    const geo = lanternGeo();
    this.look = new InstancedBufferAttribute(new Float32Array(CAP * 4), 4);
    geo.setAttribute('aLook', this.look);
    const mat = extendShader(bent(new MeshBasicMaterial({ vertexColors: true, side: DoubleSide })), 'lantern', (sh) => {
      sh.uniforms.uInk = { value: tex };
      sh.uniforms.uNightL = this.uNight;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 aLook;\nattribute float kind;\nvarying vec4 vLook;\nvarying vec3 vAt;\nvarying vec3 vFaceN;\nvarying float vUpN;\nflat varying float vKind;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
vLook = aLook; vKind = kind; vAt = position;
// trodden flat on one side, where it is torn
transformed.y = mix(transformed.y, transformed.y * 0.9 - 0.12 * sin(position.x * 9.0 + position.z * 5.0) * step(0.5, kind), aLook.z);
transformed.x *= 1.0 - 0.38 * aLook.z * smoothstep(-0.2, 0.6, position.x);
vec3 nL = normalize(mat3(instanceMatrix) * normal);
vUpN = nL.y;
vFaceN = normalize((viewMatrix * vec4(nL, 0.0)).xyz);`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
uniform sampler2D uInk;
uniform float uNightL;
varying vec4 vLook;
varying vec3 vAt;
varying vec3 vFaceN;
varying float vUpN;
flat varying float vKind;
float lHash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
float lNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(lHash(i), lHash(i + vec2(1, 0)), f.x), mix(lHash(i + vec2(0, 1)), lHash(i + vec2(1, 1)), f.x), f.y); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
{
  float lit = vLook.y, day = 1.0 - uNightL, side = 0.66 + 0.34 * clamp(vUpN * 0.5 + 0.5, 0.0, 1.0);
  vec3 air = mix(vec3(0.10, 0.125, 0.22), vec3(1.0, 0.97, 0.9), day) * side;
  float a = atan(vAt.x, vAt.z);
  if (vKind > 0.5) {
    vec2 w = vec2(a * 3.0, vAt.y * 7.0);
    float torn = lNoise(w * 1.3 + vLook.w) * 0.65 + lNoise(w * 3.7 + vLook.w) * 0.35;
    // one great rip from the upper ring down past the middle, with ragged lips, and a hole or two beside it
    float rip = length(vec2((a - 1.15) * 0.62, (vAt.y - 0.2) * 1.5)) + (torn - 0.5) * 0.62;
    if (vLook.z > 0.01 && (rip < vLook.z * 0.8 || torn < vLook.z * 0.2)) discard;
    float fibre = 0.93 + 0.1 * lNoise(vec2(a * 30.0, vAt.y * 9.0)) + 0.05 * lNoise(vec2(a * 9.0, vAt.y * 60.0));
    vec3 sheet = diffuseColor.rgb * fibre * mix(vec3(0.74, 0.73, 0.74), vec3(1.0), max(lit, 0.0));
    // the picture, painted on the side they turn to you
    vec2 p = vec2(a / 1.8 + 0.5, (vAt.y + 0.03) / 0.9 + 0.5);
    float ink = 0.0, cell = floor(vLook.x + 0.5); // (a hair under 4 would be the wrong picture)
    if (cell < 6.5 && p.x > 0.06 && p.x < 0.93 && p.y > 0.0 && p.y < 1.0)
      ink = 1.0 - texture2D(uInk, vec2((mod(cell, 4.0) + p.x) / 4.0, 1.0 - (floor(cell / 4.0) + 1.0 - p.y) / 2.0)).r;
    // a candle inside: brightest through the paper in front of it, and deeper where you look along the sheet
    float face = gl_FrontFacing ? clamp(vFaceN.z, 0.0, 1.0) : 0.85, low = vAt.y + 0.16;
    float hot = face * face * exp(-low * low * 4.2);
    vec3 glow = mix(vec3(0.86, 0.40, 0.11), vec3(1.0, 0.80, 0.46), hot) * (0.42 + 0.75 * hot);
    vec3 dayLit = sheet * air * vec3(0.72, 0.68, 0.6) + glow * 0.42, nightLit = glow * (0.95 + 0.25 * hot) * fibre;
    diffuseColor.rgb = mix(sheet * air * 0.9, mix(nightLit, dayLit, day), lit);
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.09, 0.15, 0.40), ink * 0.94);
  } else diffuseColor.rgb *= air * 1.05 + lit * uNightL * vec3(0.5, 0.26, 0.1);
}`);
    });
    this.paper = new InstancedMesh(geo, mat, CAP);
    // (its shadow is that of a plain barrel)
    const barrel = new LatheGeometry([-0.5, -0.25, 0, 0.25, 0.5].map((y) => new Vector2(belly(y), y)), 10);
    this.cast = new Casters(scene, barrel, barrel, CAP, bentDepth);
    const wood = worldMat(new MeshLambertMaterial({ vertexColors: true }));
    this.crook = new InstancedMesh(crookGeo(), wood, CAP);
    this.snapped = new InstancedMesh(snappedGeo(), wood, CAP);
    for (const m of [this.crook, this.snapped]) {
      m.receiveShadow = true;
      castsShadow(m);
    }
    this.thread = new InstancedMesh(new CylinderGeometry(1, 1, 1, 4, 1, true).translate(0, 0.5, 0), bent(new MeshBasicMaterial({ color: '#8d7350' })), 1);
    this.halo = new Sprites(scene, CAP, 6);
    (this.halo.mesh.material as MeshBasicMaterial).blending = AdditiveBlending;
    for (const m of [this.paper, this.crook, this.snapped, this.thread]) {
      m.frustumCulled = false;
      m.count = 0;
      m.visible = false;
      scene.add(m);
    }
  }

  /** The top of the one over this person's head, if there is one. */
  over(id: number): Vector3 | null {
    return this.whose === id ? above.copy(this.at).setY(this.at.y + SIZE * this.size * 1.02) : null;
  }

  /** What is about to happen to the one over their head. */
  event(e: SimEvent & { k: 'wish' }, S: State): void {
    const cell = PICTURES.indexOf([...S.vills, ...S.flying.flatMap((o) => (o.k === 'v' ? [o.v] : [])), ...(S.held?.k === 'v' ? [S.held.v] : []), ...S.below].find((v) => v.id === e.id)?.wish?.k ?? S.graves.find((g) => g.id === e.id)?.wish?.k ?? 'sea');
    const own = this.whose === e.id;
    if (e.ev === 'asked' || (e.ev === 'late' && !own)) return;
    const p = own ? this.at : v3.set(e.x, surfaceY(S, e.x, e.y) + 0.8, e.y);
    if (e.ev !== 'late') this.loose.push({ up: e.ev === 'kept', cell, x: p.x, y: p.y, z: p.z, t: 0, k: own ? this.size : 1, spin: hash2(e.id, 5) % 7 });
    this.whose = 0;
  }

  /** `who`: where the head is of whoever is asking, if anybody is. */
  update(S: State, fx: number, fz: number, time: number, dt: number, night: number, cam: PerspectiveCamera, who: { id: number; k: WishId; x: number; y: number; z: number; roof: number; held: boolean } | null, warm: (x: number, z: number, r: number, k: number) => void): void {
    this.uNight.value = Math.min(1, night * 1.15);
    this.eye.copy(cam.position);
    this.n = 0;
    let crooks = 0, broken = 0, near = Infinity;
    const L = this.light, shine = (x: number, y: number, z: number, k: number): void => {
      if (!L) return;
      L.position.set(x, y - bendDrop(x, z), z);
      L.intensity = k * (0.94 + 0.04 * Math.sin(time * 7.3) + 0.03 * Math.sin(time * 12.1 + 2));
    };
    if (L) {
      L.intensity = 0;
      L.distance = 2.6;
    }
    this.halo.begin();
    this.thread.count = 0;
    if (who) {
      const x = fx + wd(fx, who.x), z = fz + wd(fz, who.z), far = Math.hypot(x - cam.position.x, who.y - cam.position.y, z - cam.position.z);
      // (never so small that it can't be found from high up)
      const k = Math.max(1, (far * Math.tan((cam.fov * Math.PI) / 360) * 0.052) / SIZE), h = who.y + Math.max(who.roof, 0.3) + SIZE * 1.15 * k;
      if (this.whose !== who.id) {
        this.at.set(x, h, z);
        this.whose = who.id;
      }
      // it lags behind whoever holds the thread
      this.at.x = fx + wd(fx, this.at.x);
      this.at.z = fz + wd(fz, this.at.z);
      if (Math.hypot(this.at.x - x, this.at.z - z) > 4) this.at.set(x, h, z);
      const s = 1 - Math.exp(-dt * 5), sway = Math.sin(time * 0.9) * 0.022, lag = v3.set(x - this.at.x, 0, z - this.at.z), lx = lag.x, lz = lag.z;
      this.at.x += lx * s;
      this.at.z += lz * s;
      this.at.y += (h + Math.sin(time * 1.3) * 0.018 - this.at.y) * s;
      this.size = k;
      this.cell = PICTURES.indexOf(who.k);
      const yaw = Math.atan2(cam.position.x - this.at.x, cam.position.z - this.at.z) + Math.sin(time * 0.55) * 0.16;
      q4.setFromAxisAngle(Y, yaw).multiply(q2.setFromAxisAngle(Z, sway * 2 + lx * 0.3)).multiply(q2.setFromAxisAngle(X, -0.1 - lz * 0.3));
      this.put(this.at.x + sway, this.at.y, this.at.z, q4, SIZE * k, this.cell, 1, 0, 0, night, time, Math.min(1, (k - 1) / 2));
      if (who.roof <= 0.3 && k < 1.6) {
        const y0 = who.y - 0.2, y1 = this.at.y - 1.3 * SIZE * k;
        if (y1 > y0) {
          v3.set(this.at.x + sway - x, y1 - y0, this.at.z - z);
          const len = v3.length();
          this.thread.setMatrixAt(0, m4.compose(s3.set(x, y0, z), q4.setFromUnitVectors(Y, v3.normalize()), lagged.set(0.0028, len, 0.0028)));
          this.thread.count = 1;
          this.thread.instanceMatrix.needsUpdate = true;
        }
      }
      // (not while you carry them, when it is a long way up: on bare snow it lit only what lay in shadow)
      if (night > 0.05 && !who.held) warm(who.x, who.z, 1.9, night * 0.62);
      // it lights their face from the side you look from
      if (night > 0.05 && far < 30) {
        const a = Math.atan2(cam.position.x - x, cam.position.z - z);
        shine(x + Math.sin(a) * 0.34, who.y + 0.3, z + Math.cos(a) * 0.34, night * (who.held ? 0.5 : 0.72));
        if (L) L.distance = who.held ? 1 : 2.6; // (carried, it lights them and not the land far below)
        near = 0;
      }
    } else if (!this.loose.length) this.whose = 0;

    this.loose = this.loose.filter((l) => {
      l.t += dt;
      const t = l.t;
      if (l.up) {
        if (t > 26) return false;
        // it tugs once, and then it is off, slowly at first
        const up = 0.05 * Math.sin(Math.min(1, t * 2.5) * Math.PI) + 0.34 * Math.max(0, t - 0.5) ** 1.35, out = Math.max(0, t - 1), x = fx + wd(fx, l.x) + 0.11 * out + Math.sin(t * 0.8) * 0.07, z = fz + wd(fz, l.z) - 0.07 * out + Math.cos(t * 0.63) * 0.06;
        q4.setFromAxisAngle(Y, Math.atan2(cam.position.x - x, cam.position.z - z) + Math.sin(t * 0.5) * 0.9 * Math.min(1, t / 4)).multiply(q2.setFromAxisAngle(Z, Math.sin(t * 1.1) * 0.08));
        this.put(x, l.y + up, z, q4, SIZE * l.k * Math.min(1, (26 - t) / 5), l.cell, 1, 0, 0, Math.max(night, 0.35), time + l.spin);
        return true;
      }
      if (t > 16) return false;
      const ground = surfaceY(S, l.x, l.z) + 0.07, y = Math.max(ground, l.y - 1.6 * t * t * 0.55), down = Math.min(1, (l.y - y) / Math.max(0.1, l.y - ground)), x = fx + wd(fx, l.x), z = fz + wd(fz, l.z);
      q4.setFromAxisAngle(Y, l.spin).multiply(q2.setFromAxisAngle(Z, down * 1.45 + 0.2));
      this.put(x, y - Math.max(0, t - 12) * 0.05, z, q4, SIZE * (1 + (l.k - 1) * (1 - down)), l.cell, Math.max(0, 0.8 - t * 1.6), Math.min(1, t * 3), l.spin, night, time);
      return true;
    });

    for (const g of S.graves) {
      if (!g.wish || this.n >= CAP || crooks >= CAP) continue;
      const dx = wd(fx, g.x), dz = wd(fz, g.y);
      if (Math.hypot(dx, dz) > NEAR || Math.hypot(fx + dx - cam.position.x, fz + dz - cam.position.z) > NEAR) continue;
      const P = graveAt(S, g, fx, fz), up = Math.min(1, Math.max(0, (S.t - g.t - 3) / 1.5));
      if (up <= 0) continue;
      const cruel = g.wish.got === 'cruel', kept = g.wish.got === 'kept', side = g.id % 2 ? 1 : -1;
      // it stands at the head, beside the stone, and leans the lantern out over the mound
      const ox = 0.2 * side, oz = -0.16, c = Math.cos(P.turn), s = Math.sin(P.turn), x = P.x + ox * c + oz * s, z = P.z - ox * s + oz * c, y = surfaceY(S, x, z) - (1 - up) * 0.3 - P.sink;
      q4.setFromAxisAngle(Y, P.turn + (side > 0 ? Math.PI + 0.5 : -0.5)).multiply(q2.setFromAxisAngle(Z, cruel ? 0.95 : 0.03 * side));
      const cell = PICTURES.indexOf(g.wish.k);
      if (!cruel) this.crook.setMatrixAt(crooks++, m4.compose(v3.set(x, y, z), q4, s3.setScalar(1)));
      else {
        // (snapped, its top lying away from the stone)
        q4.setFromAxisAngle(Y, P.turn + (side > 0 ? 0.1 : Math.PI + 0.6)).multiply(q2.setFromAxisAngle(Z, -0.09));
        this.snapped.setMatrixAt(broken++, m4.compose(v3.set(x, y, z), q4, s3.setScalar(1)));
        // (in front of it on the open side, the rip to the front)
        q2.setFromAxisAngle(Y, P.turn + ((hash2(g.id, 8) % 10) / 10 - 0.5) * 0.8).multiply(q4.setFromAxisAngle(Z, 1.32));
        const tx = P.x + ox * 2.5 * c + 0.16 * s, tz = P.z - ox * 2.5 * s + 0.16 * c;
        this.put(tx, surfaceY(S, tx, tz) + 0.085 - P.sink, tz, q2, 0.19 * up, cell, 0, 1, g.id % 9, night, time);
        continue;
      }
      const hook = v3.set(0.166, 0.49, 0).applyQuaternion(q4), sc = 0.105 * up, lit = kept ? 0.45 + 0.55 * night : 0;
      const hx = x + hook.x, hy = y + hook.y, hz = z + hook.z;
      q4.setFromAxisAngle(Y, Math.atan2(cam.position.x - hx, cam.position.z - hz) + Math.sin(time * 0.6 + g.id) * 0.14).multiply(q2.setFromAxisAngle(Z, Math.sin(time * 1.1 + g.id) * 0.05));
      this.put(hx, hy - 0.86 * sc, hz, q4, sc, cell, lit, 0, 0, kept ? night : 0, time + g.id);
      if (kept && night > 0.05) {
        warm(g.x, g.y, 1.25, night * 0.5);
        const d = Math.hypot(hx - cam.position.x, hz - cam.position.z);
        // (there is one light for them all: the nearest has it)
        if (d < near && d < 16) {
          const a = Math.atan2(cam.position.x - hx, cam.position.z - hz);
          shine(hx + Math.sin(a) * 0.34, hy - 0.02, hz + Math.cos(a) * 0.34, night * 0.7 * Math.min(1, (16 - d) / 4));
          near = d;
        }
      }
    }
    this.halo.end();
    this.cast.flush();
    for (const [m, n] of [[this.paper, this.n], [this.crook, crooks], [this.snapped, broken], [this.thread, this.thread.count]] as const) {
      m.count = n;
      m.visible = n > 0;
      if (n) m.instanceMatrix.needsUpdate = true;
    }
    if (this.n) this.look.needsUpdate = true;
  }

  private put(x: number, y: number, z: number, q: Quaternion, k: number, cell: number, lit: number, torn: number, seed: number, night: number, time: number, far = 0): void {
    if (this.n >= CAP) return;
    const flame = 0.93 + 0.05 * Math.sin(time * 7.3) + 0.04 * Math.sin(time * 12.1 + 2);
    this.look.setXYZW(this.n, cell, lit * flame, torn, seed);
    this.paper.setMatrixAt(this.n++, m4.compose(lagged.set(x, y, z), q, s3.setScalar(k)));
    this.cast.add(m4, sight.shades(x, y, z, k));
    if (lit <= 0.3 || torn) return;
    // (behind it, or it washes out the picture)
    const b = s3.set(x - this.eye.x, y - this.eye.y, z - this.eye.z).normalize().multiplyScalar(k * 0.75);
    this.halo.put(CELL.star, x + b.x, y + b.y, z + b.z, k * (2.1 + 1.4 * far), WARM, (0.1 + 0.3 * night + 0.42 * far * (1 - night * 0.55)) * lit * flame); // (from high up by day it must still catch the eye)
  }
}
const along = new Vector3(), lagged = new Vector3(), above = new Vector3();
