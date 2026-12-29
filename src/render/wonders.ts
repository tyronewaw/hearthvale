import {
  Color, CylinderGeometry, DoubleSide, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, Quaternion, Vector2, Vector3,
  type Camera, type Scene,
} from 'three';
import type { MiracleId } from '../sim/defs';
import type { SimEvent } from '../sim/events';
import type { Pour } from '../sim/miracles';
import { hash2 } from '../sim/rng';
import { N, TICK, idx, tdist, wd, wrap, type State, type Strike } from '../sim/world';
import { bent } from './bend';
import { Bits } from './bits';
import { Dome } from './dome';
import { blazeGeo, blazeMaterial } from './fire';
import { groundUniforms } from './ground';
import { castsShadow, extendShader, worldMat } from './materials';
import type { Quality } from './quality';
import { Ribbons, jagged } from './ribbons';
import { chiselled, pitted, worn } from './rocks';
import { SUB, WATER_Y } from './scale';
import { Scar, Scars } from './scars';
import { CELL } from './sprites';

const C = (c: string, k = 1): Color => new Color(c).multiplyScalar(k);
const FIRE0 = C('#ff9226', 1.12), FIRE1 = C('#b01a04', 0.7), EMBER = C('#ff8a2c', 5), EMBER1 = C('#c02a06', 1.5), SMOKE0 = C('#4a4340'), SMOKE1 = C('#8d8783'), STEAM = C('#eef3f8'), GLOW = C('#ff7420', 1.9);
const DROP = C('#dff2ff'), DROP1 = C('#a9d3ef'), MIST = C('#e6f1f8'), HOLY0 = C('#fff3c8', 2.6), HOLY1 = C('#ffc070', 1.4), BOLT = C('#a9b6ff', 2.2), DIRT = C('#5a4230'), DUST = C('#a8947a'), DUST1 = C('#6b5644'), SMOKE = C('#1f1b1a'), STRAW = C('#d9b458');
const PETALS = ['#ffd3e2', '#fff3cf', '#f7a8c4', '#ffffff'].map((c) => C(c)), GREENS = ['#8fce4c', '#c4e36a', '#5fa63a'].map((c) => C(c));
const PAPER = ['#ff4a6a', '#ffc22e', '#3f9cf0', '#74d653', '#c778ff', '#fff4dc'].map((c) => C(c));
const SPARKLERS = ['#ff2f56', '#ffb01c', '#2f96ff', '#58e03a', '#b84cff', '#fff0d8'].map((c) => C(c, 3.8));

const m4 = new Matrix4(), q4 = new Quaternion(), qs = new Quaternion(), v3 = new Vector3(), s3 = new Vector3(), up = new Vector3(0, 1, 0), col = new Color();
const R = Math.random, TAU = Math.PI * 2, between = (a: number, b: number): number => a + R() * (b - a), clamp = (x: number): number => Math.max(0, Math.min(1, x));

/** Water falling from the hand: one clear, twisting body of it that narrows as it speeds up, and only comes apart near the ground. */
class Stream {
  readonly mesh: Mesh;
  private u = { uR: { value: new Vector2(0.1, 0.4) }, uK: { value: 0 }, uTall: { value: 1 }, uLean: { value: new Vector2() }, uLit: { value: 1 } };

  constructor(scene: Scene) {
    const g = new CylinderGeometry(1, 1, 1, 28, 22, true).translate(0, 0.5, 0);
    const m = extendShader(bent(new MeshBasicMaterial({ transparent: true, depthWrite: false, side: DoubleSide, fog: false })), 'stream', (sh) => {
      Object.assign(sh.uniforms, this.u, { uNoise: groundUniforms.uNoise, uTime: groundUniforms.uTime });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec2 uR, uLean;\nuniform float uTime, uTall;\nvarying vec2 vS;\nvarying float vSide;\nvarying vec3 vFacing;')
        .replace('#include <begin_vertex>', `
  float down = 1.0 - position.y, len = down * uTall, turn = atan(position.z, position.x);
  // it swells and pinches as it falls, and winds round itself
  float wide = mix(uR.x, uR.y, 1.0 - exp(-len * 2.4)) * (1.0 + 0.22 * sin(len * 7.0 - uTime * 19.0) * sin(turn * 2.0 + len * 5.0 - uTime * 9.0) + 0.12 * sin(turn * 3.0 - len * 9.0 + uTime * 23.0)) * (1.0 + 0.9 * smoothstep(0.86, 1.0, down));
  vec3 transformed = vec3(position.x * wide, position.y, position.z * wide);
  transformed.xz += uLean * (1.0 - pow(down, 1.35)) + vec2(sin(len * 3.1 - uTime * 8.0), cos(len * 2.7 - uTime * 7.0)) * 0.022 * smoothstep(0.1, 0.6, down);
  vS = vec2(uv.x, down);`)
        .replace('#include <logdepthbuf_vertex>', `#include <logdepthbuf_vertex>
  vFacing = normalize((viewMatrix * vec4(normal.x, 0.0, normal.z, 0.0)).xyz);
  vSide = abs(dot(vFacing, normalize(-mvPosition.xyz)));`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vS;\nvarying float vSide;\nvarying vec3 vFacing;\nuniform sampler2D uNoise;\nuniform float uTime, uK, uTall, uLit;')
        .replace('#include <color_fragment>', `#include <color_fragment>
  float len = vS.y * uTall, fall = len * 0.13 - uTime * 0.55;
  float n = texture2D(uNoise, vec2(vS.x * 1.0, fall)).g, m = texture2D(uNoise, vec2(vS.x * 3.0 + 0.3, fall * 1.7)).b;
  // folds in it catch the light in long threads; its edges are bright, as glass is
  float fold = smoothstep(0.50, 0.70, n * 0.55 + m * 0.45), edge = pow(max(1.0 - vSide, 0.0), 1.6), gleam = smoothstep(0.80, 0.97, dot(normalize(vFacing + vec3(0.0, 0.0, (n - 0.5) * 1.4)), normalize(vec3(-0.45, 0.0, 0.9))));
  float torn = smoothstep(0.62, 1.0, vS.y), hole = mix(1.0, smoothstep(0.40, 0.56, n * 0.6 + m * 0.4), torn);
  diffuseColor.rgb = (mix(vec3(0.10, 0.36, 0.55), vec3(0.42, 0.72, 0.88), edge * 0.7 + 0.25 * n) + vec3(0.62, 0.70, 0.74) * (fold * 0.55 + gleam * 0.75)) * uLit;
  diffuseColor.a = uK * smoothstep(0.0, 0.03, vS.y) * hole * clamp(0.46 + 0.34 * edge + 0.45 * fold + 0.5 * gleam + 0.2 * torn, 0.0, 0.96) * (1.0 - 0.6 * smoothstep(0.94, 1.0, vS.y));`);
    });
    this.mesh = new Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  /** From `top` down to the ground at y0, `r0` wide in the hand and `r1` where it lands. `lit` is how light it is. */
  show(x: number, top: number, z: number, y0: number, r0: number, r1: number, k: number, lx: number, lz: number, lit: number): void {
    this.u.uLean.value.set(lx, lz);
    const tall = Math.max(0.05, top - y0);
    this.u.uR.value.set(r0, r1);
    this.u.uK.value = k;
    this.u.uTall.value = tall;
    this.u.uLit.value = lit;
    this.mesh.visible = k > 0.01;
    this.mesh.position.set(x, y0, z);
    this.mesh.scale.set(1, tall, 1);
  }
}

/**
 * A ring that stands up off the ground and runs outwards: a crown of water where a ball of it bursts, or the
 * wall of air the thrown Shield sends out. Its foot follows the lie of the land.
 */
class Rush {
  readonly mesh: Mesh;
  private u = { uR: { value: 0 }, uTall: { value: 1 }, uK: { value: 0 }, uAir: { value: 0 }, uSeed: { value: 0 }, uLit: { value: 1 }, uAt: { value: new Vector2() } };
  private at = { x: 0, z: 0, r: 0, t: 9, d: 1, air: false };

  constructor(scene: Scene, i: number) {
    const g = new CylinderGeometry(1, 1, 1, 96, 10, true).translate(0, 0.5, 0);
    const m = extendShader(bent(new MeshBasicMaterial({ transparent: true, depthWrite: false, side: DoubleSide, fog: false })), 'rush' + i, (sh) => {
      Object.assign(sh.uniforms, this.u, { uNoise: groundUniforms.uNoise, uTime: groundUniforms.uTime, uHeight: groundUniforms.uHeight });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uR, uTall, uAir, uTime, uSeed;\nuniform vec2 uAt;\nuniform sampler2D uHeight, uNoise;\nvarying vec3 vW;\nvarying float vEdge;')
        .replace('#include <begin_vertex>', `
  vec2 out_ = normalize(position.xz);
  float up_ = position.y, turn = atan(out_.y, out_.x) / 6.28318;
  // some of it goes higher than the rest: fingers of water, or the billows of a gust
  float tall = uTall * (0.55 + 0.9 * textureLod(uNoise, vec2(turn * mix(2.0, 1.0, uAir) + uSeed, uSeed * 3.1), 0.0).g + 0.35 * (textureLod(uNoise, vec2(turn * 6.0, uSeed + 0.5), 0.0).b - 0.5));
  // water leans outwards as it climbs and curls over; air leans back
  float r_ = uR * (1.0 + 0.08 * (textureLod(uNoise, vec2(turn * 2.0, uSeed + 0.2), 0.0).r - 0.5)) + tall * mix(0.55 * up_ * up_, -0.45 * up_ * up_, uAir);
  vec3 transformed = vec3(out_.x * r_, 0.0, out_.y * r_);
  transformed.y = max(textureLod(uHeight, (uAt + transformed.xz + ${(0.5 / SUB).toFixed(4)}) / ${N}.0, 0.0).r, ${WATER_Y.toFixed(3)}) - 0.03 + up_ * tall;
  vW = vec3(turn, up_, tall);`)
        .replace('#include <logdepthbuf_vertex>', `#include <logdepthbuf_vertex>
  vEdge = 1.0 - abs(dot(normalize((viewMatrix * vec4(out_.x, 0.0, out_.y, 0.0)).xyz), normalize(-mvPosition.xyz)));`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;\nvarying float vEdge;\nuniform sampler2D uNoise;\nuniform float uTime, uK, uAir, uSeed, uLit;')
        .replace('#include <color_fragment>', `#include <color_fragment>
  float n = texture2D(uNoise, vec2(vW.x * mix(4.0, 5.0, uAir) + uSeed, vW.y * 0.16 - uTime * mix(0.5, 0.18, uAir))).g, m = texture2D(uNoise, vec2(vW.x * mix(8.0, 14.0, uAir), vW.y * 0.30 - uTime * mix(0.9, 0.3, uAir))).b;
  float web = n * 0.6 + m * 0.4;
  // water: threads and holes, more holes the higher it is, white where it tears
  float hole = smoothstep(vW.y * 0.62 - 0.02, vW.y * 0.62 + 0.10, web), fold = smoothstep(0.50, 0.68, web), rag = smoothstep(0.16, 0.0, web - vW.y * 0.62);
  vec3 water = (mix(vec3(0.13, 0.42, 0.62), vec3(0.50, 0.78, 0.92), 0.25 + 0.6 * fold) + vec3(0.55, 0.62, 0.66) * (rag * 0.8 + 0.4 * fold * vEdge)) * uLit;
  float wet = hole * (0.42 + 0.36 * fold + 0.4 * rag + 0.25 * vEdge * vEdge) * smoothstep(1.0, 0.86, vW.y);
  // air: seen by what it bends, pale streaks running round it and a bright, thin front along the ground
  float veil = smoothstep(0.38, 0.72, web), low = exp(-vW.y * vW.z * 7.0);
  vec3 wind = mix(vec3(0.62, 0.66, 1.0), vec3(1.0, 0.97, 0.92), veil * 0.6 + low * 0.4) * (0.42 + 0.68 * uLit);
  float air = (0.10 + 0.42 * veil + 0.55 * low + 0.35 * vEdge * vEdge) * pow(max(1.0 - vW.y, 0.0), 0.8);
  diffuseColor.rgb = mix(water, wind, uAir);
  diffuseColor.a = clamp(mix(wet, air, uAir), 0.0, 0.96) * uK;`);
    });
    this.mesh = new Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  get done(): boolean {
    return this.at.t >= this.at.d;
  }
  go(x: number, z: number, r: number, d: number, air: boolean): void {
    Object.assign(this.at, { x, z, r, d, air, t: 0 });
    this.u.uSeed.value = R();
  }
  stop(): void {
    this.at.t = this.at.d;
    this.mesh.visible = false;
  }
  update(dt: number, X: (x: number) => number, Z: (z: number) => number, lit: number): void {
    const A = this.at, U = this.u, q = clamp((A.t += dt) / A.d);
    this.mesh.visible = q < 1;
    if (q >= 1) return;
    U.uAir.value = A.air ? 1 : 0;
    U.uLit.value = lit;
    U.uAt.value.set(X(A.x), Z(A.z));
    if (A.air) {
      U.uR.value = 0.3 + A.r * (1 - (1 - q) ** 2);
      U.uTall.value = 1.7 * Math.min(1, q * 7) * (1 - 0.45 * q);
      U.uK.value = (1 - q) ** 0.8;
    } else {
      // up in a third of the time, then it hangs, and falls
      U.uR.value = 0.25 + A.r * 0.62 * (1 - (1 - q) ** 2.2);
      U.uTall.value = 0.05 + 1.15 * Math.sin(Math.PI * Math.min(1, q ** 0.62));
      U.uK.value = Math.min(1, (1 - q) * 3.5);
    }
    this.mesh.position.set(X(A.x), 0, Z(A.z));
  }
}

/** One soft shaft of light: from where to where, and what it does by itself (so that no two keep time). */
interface Shaft {
  a: number;
  d: number;
  seed: number;
  wide: number;
}
const SHAFTS: Shaft[] = Array.from({ length: 13 }, (_, i) => ({ a: i * 2.39996, d: Math.sqrt((i + 0.5) / 13), seed: (i * 0.618) % 1, wide: 0.6 + ((i * 7) % 5) / 6 }));

/** Dark stone split by glowing cracks. How hot each one is comes with it (its instance colour's red). */
function stoneMaterial(): MeshLambertMaterial {
  return extendShader(worldMat(new MeshLambertMaterial({ color: '#ffffff' })), 'hotstone', (sh) => {
    Object.assign(sh.uniforms, { uNoise: groundUniforms.uNoise, uTime: groundUniforms.uTime });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRock;').replace('#include <begin_vertex>', '#include <begin_vertex>\n  vRock = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRock;\nuniform sampler2D uNoise;\nuniform float uTime;')
      .replace('#include <color_fragment>', `
  float heat = max(vColor.r, 0.0), lead = clamp(vColor.g, 0.0, 1.0) * smoothstep(-0.35, 0.95, normalize(vRock).y);
  float n = texture2D(uNoise, vRock.xy * 0.13 + vRock.z * 0.07).r, n2 = texture2D(uNoise, vRock.zy * 0.17 + 0.4 - vRock.x * 0.09).g, fine = texture2D(uNoise, vRock.xz * 0.9 + vRock.y).b;
  float crack = smoothstep(0.045, 0.0, min(abs(n - 0.5), abs(n2 - 0.52)) - 0.004) * smoothstep(0.30, 0.62, fine);
  diffuseColor.rgb = vec3(0.060, 0.048, 0.044) * (0.6 + 0.9 * fine);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  totalEmissiveRadiance += heat * (mix(vec3(0.8, 0.07, 0.005), vec3(1.5, 0.52, 0.05), crack * heat) * crack * 1.2 + vec3(0.42, 0.045, 0.004) * heat * heat * (0.15 + fine * 0.5));
  // the face that meets the air first is burning white
  totalEmissiveRadiance += mix(vec3(1.1, 0.16, 0.01), vec3(1.9, 1.15, 0.42), lead * (0.6 + fine * 0.6)) * lead * lead * 0.95;`);
  });
}

/** What a strike looks like when a ribbon of lightning leaps from one place to another. */
interface Arc {
  from: Vector3;
  to: Vector3;
  wild: number;
  wide: number;
  t: number;
  life: number;
  depth: number;
  /** Side branches, and how high it leaps on the way (0: straight there). */
  twigs: number;
  high: number;
  shape: Vector3[][];
  next: number;
}
/** A clod of earth thrown up by a stone: it tumbles, bounces, lies about for a while and crumbles. */
interface Clod {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: Vector3;
  q: Quaternion;
  axis: Vector3;
  spin: number;
  t: number;
  life: number;
  hue: Color;
}
interface Hot {
  x: number;
  y: number;
  z: number;
  size: number;
  q: Quaternion;
  t: number;
  life: number;
}
/** Something that goes on for a while after it has struck: a beam of light, a column of smoke. */
interface Lasting {
  k: 'beam' | 'smoke' | 'green' | 'rain' | 'soak';
  x: number;
  y: number;
  z: number;
  r: number;
  t: number;
  life: number;
  owed: number;
}

type Hit = Extract<SimEvent, { k: 'strike' }>;

/** Everything miracles look like once they have left the hand: poured, falling, burning, standing. */
export class Wonders {
  readonly scars = new Scars();
  private bits: Bits;
  private flames: InstancedMesh;
  private stones: InstancedMesh;
  private ribbons: Ribbons;
  private domes: Dome[];
  private stream: Stream;
  private rushes: Rush[];
  /** How many fireworks have gone off, so that no two running are alike. */
  private shells = 0;
  private clods: InstancedMesh;
  private flung: Clod[] = [];
  private day = 1;
  private arcs: Arc[] = [];
  private hot: Hot[] = [];
  private lasting: Lasting[] = [];
  private poured = { id: null as MiracleId | null, k: 0, x: 0, z: 0, owed: 0 };
  private was = new Map<Strike, Vector3>();
  private owed = 0;
  /** The brightest thing happening: what lights the land round it. */
  readonly lamp = { at: new Vector3(), color: new Color(), power: 0, reach: 10 };
  private burstLamp = { x: 0, y: 0, z: 0, color: new Color(), k: 0, fade: 5, reach: 14 };
  /** Lightning's white sheet over the whole sky, 0..1. */
  flash = 0;
  /** How hard the ground just shook, and where; the game takes it. */
  /** How far off the eye is. */
  private away = 13;
  /** Which way it looks over the ground. */
  private view = new Vector2(0, -1);
  /** How long until what has just struck has had its moment (the aiming ring keeps out of its way). */
  busy = 0;
  quake: { x: number; z: number; k: number }[] = [];
  /** The gust that is running out now, for laying the grass and the wheat down in front of it. */
  gust: { x: number; z: number; r: number; t: number; was: number } | null = null;

  constructor(scene: Scene, q: Quality, private ground: (x: number, z: number) => number) {
    this.bits = new Bits(scene, q.tier === 'low' ? 700 : 2200);
    this.flames = new InstancedMesh(blazeGeo(), blazeMaterial(), 64 * 7);
    this.flames.renderOrder = 5;
    this.stones = new InstancedMesh(worn(pitted(5, 9)), stoneMaterial(), 24);
    this.clods = new InstancedMesh(worn(chiselled(17, 2)), worldMat(new MeshLambertMaterial({ color: '#ffffff' })), 160);
    this.clods.setColorAt(0, col.setRGB(1, 1, 1));
    castsShadow(this.clods);
    this.stones.setColorAt(0, col.setRGB(1, 1, 1));
    castsShadow(this.stones);
    for (const m of [this.flames, this.stones, this.clods]) {
      m.frustumCulled = false;
      m.count = 0;
      m.visible = false;
      scene.add(m);
    }
    this.ribbons = new Ribbons(scene, 9000);
    this.domes = [0, 1].map((i) => new Dome(scene, i));
    this.stream = new Stream(scene);
    this.rushes = [0, 1, 2].map((i) => new Rush(scene, i));
  }

  clear(): void {
    this.scars.clear();
    this.bits.clear();
    this.arcs.length = this.hot.length = this.lasting.length = this.flung.length = 0;
    this.was.clear();
    for (const o of this.rushes) o.stop();
    this.flash = 0;
  }

  // ------------------------------------------------------------ small things thrown about

  /** A lick of flame at (x, y, z). */
  private lick(x: number, y: number, z: number, size: number, vx = 0, vy = 1.1, vz = 0, life = 0.55, wait = 0): void {
    this.bits.add({ cell: CELL.fire, x, y, z, vx, vy, vz, life: life * between(0.8, 1.25), wait, s0: size, s1: size * 0.55, drag: 1.2, c0: FIRE0, c1: FIRE1, alpha: 0.8, spin: R() * TAU, turn: between(-3, 3) });
  }
  private smoke(x: number, y: number, z: number, size: number, vy: number, life: number, dark = 1, wait = 0, vx = 0, vz = 0): void {
    this.bits.add({ cell: CELL.puff, x, y, z, vx: vx + between(-0.1, 0.25), vy, vz: vz + between(-0.1, 0.2), life: life * between(0.8, 1.2), wait, s0: size, s1: size * 3.4, drag: 0.5, c0: dark > 0.5 ? SMOKE0 : DUST, c1: dark > 0.5 ? SMOKE1 : DUST, alpha: dark > 0.5 ? 0.5 : 0.55, lit: true, spin: R() * TAU, turn: between(-0.5, 0.5) });
  }
  private ember(x: number, y: number, z: number, v: number, n: number): void {
    for (let i = 0; i < n; i++) {
      const a = R() * TAU, s = R() * v;
      this.bits.add({ cell: CELL.star, x, y, z, vx: Math.cos(a) * s, vy: between(0.6, 1) * v, vz: Math.sin(a) * s, life: between(0.7, 1.9), s0: between(0.015, 0.035), s1: 0.01, g: v * 0.7, drag: 0.6, c0: EMBER, c1: EMBER1, curl: 2.5, floor: 0 });
    }
  }
  /** Sparks that shoot out in every direction and bounce. */
  private sparks(x: number, y: number, z: number, n: number, v: number, c: Color, c1 = c, long = 7): void {
    for (let i = 0; i < n; i++) {
      const a = R() * TAU, u = R(), s = v * between(0.35, 1);
      this.bits.add({ cell: CELL.streak, x, y: y + 0.05, z, vx: Math.cos(a) * s * (1 - u * 0.6), vy: s * between(0.25, 1.05), vz: Math.sin(a) * s * (1 - u * 0.6), life: between(0.35, 0.95), s0: between(0.018, 0.034), s1: 0.012, g: 9, drag: 0.7, c0: c, c1, long, floor: 0.35 });
    }
  }
  /** A ring of dust (or spray) rolling away over the ground. */
  private roll(x: number, z: number, r: number, n: number, c: Color, size: number, cell: number, alpha: number, life: number): void {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + R() * 0.3, v = (r / life) * between(1.5, 2.3);
      this.bits.add({ cell, x: x + Math.cos(a) * 0.3, y: this.ground(x, z) + 0.12, z: z + Math.sin(a) * 0.3, vx: Math.cos(a) * v, vy: between(0.1, 0.5), vz: Math.sin(a) * v, life: life * between(0.8, 1.2), s0: size, s1: size * 3, drag: 1.9, c0: c, alpha, lit: true, spin: R() * TAU, turn: between(-1, 1) });
    }
  }
  private light(x: number, y: number, z: number, c: Color, k: number, fade: number, reach: number): void {
    const L = this.burstLamp;
    if (k < L.k * 0.7) return;
    Object.assign(L, { x, y, z, k, fade, reach });
    L.color.copy(c);
  }
  private rush(x: number, z: number, r: number, d: number, air: boolean): void {
    (this.rushes.find((o) => o.done) ?? this.rushes[0]!).go(x, z, r, d, air);
  }
  private arc(from: Vector3, to: Vector3, wide: number, wild: number, life: number, depth: number, twigs: number, wait = 0, high = 0): void {
    this.arcs.push({ from, to, wide, wild, life, depth, twigs, high, t: -wait, shape: [], next: 0 });
  }

  // ------------------------------------------------------------ what the sim says has happened

  event(e: Hit, S: State): void {
    this.busy = 1.3;
    const { x, y: z, r } = e, y = this.ground(x, z), sea = y <= WATER_Y + 0.02, at = new Vector3(x, y, z);
    if (e.what === 'splash') {
      // the ball bursts: a crown of water stands up and runs outwards, and the ground goes dark behind it
      this.rush(x, z, r * 0.8, 1.0, false);
      this.rush(x, z, r * 0.34, 0.75, false);
      this.lasting.push({ k: 'soak', x, y, z, r: r + 0.4, t: 0, life: 0.6, owed: 0 });
      this.scars.wash(Scar.soot, x, z, r, 1);
      // a crown of water standing up out of the middle, and rain falling back all round
      for (let i = 0; i < 210; i++) {
        const a = R() * TAU, ring = i < 130, v = ring ? between(2.4, 5) : between(0.2, 3.2);
        this.bits.add({ cell: CELL.streak, x: x + Math.cos(a) * (ring ? 0.35 : 0.1), y: y + 0.1, z: z + Math.sin(a) * (ring ? 0.35 : 0.1), vx: Math.cos(a) * v, vy: ring ? between(2.8, 5.6) : between(3, 7.4), vz: Math.sin(a) * v, life: 1.6, s0: between(0.035, 0.075), s1: 0.03, g: 9.5, drag: 0.25, c0: DROP, c1: DROP1, alpha: 0.85, lit: true, long: 3.6, floor: 0, wait: ring ? 0 : R() * 0.12 });
      }
      this.roll(x, z, r * 0.9, 9, MIST, 0.16, CELL.steam, 0.22, 1);
      this.lasting.push({ k: 'rain', x, y, z, r, t: 0, life: 2.6, owed: 0 });
    } else if (e.what === 'heal') {
      this.scars.ring(x, z, r, 1.9, [0.9, 0.66, 0.36], 1.5);
      this.scars.dab(Scar.holy, x, z, r * 1.05, 0.7, 0.35);
      this.light(x, y + 1.5, z, C('#ffd28a', 1.6), 3.2, 1.1, r * 2);
      // and on everyone it reaches, a little light of their own
      for (const v of S.vills) {
        if (v.in || tdist(v.x, v.y, x, z) > r) continue;
        const gy = this.ground(v.x, v.y);
        for (let i = 0; i < 12; i++) this.bits.add({ cell: i % 3 ? CELL.glint : CELL.star, x: v.x + between(-0.16, 0.16), y: gy + between(0.05, 0.4), z: v.y + between(-0.16, 0.16), vy: between(0.35, 0.95), life: between(0.9, 1.7), wait: 0.35 + R() * 1.1, s0: between(0.05, 0.09), s1: 0.015, curl: 0.5, c0: HOLY0, c1: HOLY1, turn: 1 });
      }
      this.lasting.push({ k: 'beam', x, y, z, r, t: 0, life: 2.6, owed: 0 });
    } else if (e.what === 'gust') {
      this.rush(x, z, r, 0.85, true);
      this.gust = { x, z, r, t: 0, was: 0.4 };
      this.scars.ring(x, z, r, 0.7, [0.55, 0.56, 0.8], 0.9, true);
      this.roll(x, z, r, 46, DUST, 0.22, CELL.steam, 0.8, 1);
      for (let i = 0; i < 60; i++) {
        const a = R() * TAU, v = between(6, 11);
        this.bits.add({ cell: i % 3 ? CELL.streak : CELL.leaf, x: x + Math.cos(a) * 0.4, y: y + between(0.1, 0.9), z: z + Math.sin(a) * 0.4, vx: Math.cos(a) * v, vy: between(0.2, 1.8), vz: Math.sin(a) * v, life: between(0.5, 1.1), s0: i % 3 ? 0.02 : 0.05, s1: 0.04, drag: 2.2, g: i % 3 ? 0 : 1.5, c0: i % 3 ? C('#f1f1ff', 1.2) : i % 2 ? STRAW : GREENS[i % GREENS.length]!, alpha: i % 3 ? 0.5 : 1, lit: true, long: i % 3 ? 12 : 1, turn: 5, spin: a });
      }
      this.quake.push({ x, z, k: 0.35 });
    } else if (e.what === 'blaze') {
      this.scars.ring(x, z, r * 1.5, 0.6, [1.3, 0.40, 0.07], 0.9);
      this.scars.dab(Scar.soot, x, z, r * 0.9, 1, 0.35);
      this.light(x, y + 0.7, z, GLOW, 7, 2.6, 9);
      for (let i = 0; i < 34; i++) {
        const a = R() * TAU, v = between(0.6, 3);
        this.lick(x, y + 0.15, z, between(0.16, 0.4), Math.cos(a) * v, between(0.7, 2.6), Math.sin(a) * v, 0.7);
      }
      this.sparks(x, y, z, 26, 5, EMBER, EMBER1);
      for (let i = 0; i < 7; i++) this.smoke(x + between(-0.4, 0.4), y + 0.4, z + between(-0.4, 0.4), 0.22, between(0.9, 1.7), 2.2, 1, 0.12 + R() * 0.25);
      this.quake.push({ x, z, k: 0.18 });
    } else if (e.what === 'bolt') {
      // (from beyond the place and to one side, so it never comes down through the hand)
      const side = (R() < 0.5 ? -1 : 1) * between(1.2, 3), top = new Vector3(x + this.view.x * 3.5 - this.view.y * side, y + 13, z + this.view.y * 3.5 + this.view.x * side);
      this.arc(top, at, 0.10, 0.17, 0.42, 6, 4);
      this.struck(x, y, z, 1, !!S.tree[idx(Math.floor(x), Math.floor(z))]);
      this.flash = 1;
      this.quake.push({ x, z, k: 0.4 });
    } else if (e.what === 'link' || e.what === 'crackle') {
      if (e.what === 'link' && e.fx !== undefined) {
        const from = new Vector3(x + wd(x, e.fx), this.ground(e.fx, e.fy!) + 0.45, z + wd(z, e.fy!));
        // it leaps: up over whatever lies between, and down on the next
        const far = from.distanceTo(at);
        for (let i = 0; i < 3; i++) this.arc(from, at.clone().setY(y + 0.4), i ? 0.022 : 0.045, i ? 0.24 : 0.15, i ? 0.42 : 0.6, 5, i ? 1 : 3, i * 0.05, between(0.7, 1.3) + far * between(0.25, 0.5));
      }
      for (let i = 0; i < (e.what === 'link' ? 3 : 9); i++) {
        const a = R() * TAU, d = between(0.7, e.what === 'link' ? 1.3 : 2.4), X = x + Math.cos(a) * d, Z = z + Math.sin(a) * d;
        this.arc(at.clone().setY(y + 0.35), new Vector3(X, this.ground(X, Z) + 0.03, Z), 0.028, 0.3, between(0.18, 0.45), 4, 0, R() * 0.16, d * between(0.3, 0.9));
      }
      this.struck(x, y, z, 0.6, e.what === 'link');
      this.flash = Math.max(this.flash, 0.4);
    } else if (e.what === 'meteor') this.impact(x, y, z, r, sea);
    else if (e.what === 'wood') {
      this.scars.ring(x, z, r, 2.2, [0.42, 0.62, 0.22], 1.8);
      this.scars.wash(Scar.soot, x, z, r + 1, 1);
      this.scars.wash(Scar.glow, x, z, r + 1, 1);
      this.scars.dab(Scar.holy, x, z, r * 0.9, 0.4, 0.4);
      this.light(x, y + 1, z, C('#e6ffb0', 1.2), 1.8, 1.0, r * 2.4);
      this.lasting.push({ k: 'green', x, y, z, r, t: 0, life: 2.4, owed: 0 });
      for (let i = 0; i < 120; i++) {
        const a = R() * TAU, v = between(0.8, 6);
        this.bits.add({ cell: i % 3 ? CELL.leaf : CELL.petal, x, y: y + 0.3, z, vx: Math.cos(a) * v, vy: between(1.5, 5), vz: Math.sin(a) * v, life: between(1.4, 3), s0: between(0.05, 0.09), s1: 0.05, g: 2.6, drag: 1.5, c0: i % 3 ? GREENS[i % 3]! : PETALS[i % 4]!, lit: true, spin: a, turn: between(-6, 6), curl: 3, floor: 0 });
      }
    } else if (e.what === 'firework') this.firework(x, z, y);
    else if (e.what === 'cheer') {
      // a festival is begun: paper and petals go up over the crowd and come down slowly
      this.scars.ring(x, z, r * 0.75, 1.1, [1.3, 0.75, 0.5], 0.6);
      this.light(x, y + 1.8, z, C('#ffb0c8', 1.4), 6, 1.4, r * 2);
      for (let i = 0; i < 60 * r; i++) {
        const a = R() * TAU, v = between(0.3, 4), c = SPARKLERS[i % SPARKLERS.length]!, spark = i % 5 === 0;
        this.bits.add({ cell: spark ? CELL.star : i % 2 ? CELL.petal : CELL.leaf, x, y: y + 0.9, z, vx: Math.cos(a) * v, vy: between(3.5, 9), vz: Math.sin(a) * v, life: spark ? between(0.6, 1.2) : between(2.2, 4.4), wait: R() * 0.7, s0: spark ? 0.07 : between(0.075, 0.13), s1: spark ? 0.01 : 0.08, g: spark ? 4 : 2.1, drag: spark ? 0.8 : 1.9, c0: spark ? c : PAPER[i % PAPER.length]!, spin: a, turn: between(-9, 9), curl: 2.6, floor: 0 });
      }
    } else if (e.what === 'snuff') {
      // it flares against the wall, is beaten flat, and goes out in dark smoke
      this.scars.dab(Scar.soot, x, z, 0.8, 0.8, 0.3);
      this.scars.dab(Scar.glow, x, z, 1.5, 0.9, 0.2);
      for (let i = 0; i < 9; i++) {
        const a = R() * TAU, late = i > 5;
        this.lick(x + between(-0.2, 0.2), y + (late ? 0.08 : 0.2), z + between(-0.2, 0.2), late ? 0.24 : between(0.3, 0.5), Math.cos(a) * (late ? 1.7 : 0.3), late ? 0.1 : between(0.9, 1.9), Math.sin(a) * (late ? 1.7 : 0.3), late ? 0.4 : 0.55, late ? 0.38 : R() * 0.2);
      }
      this.ember(x, y + 0.2, z, 1.6, 4);
      for (let i = 0; i < 4; i++) this.smoke(x + between(-0.15, 0.15), y + 0.35, z + between(-0.15, 0.15), 0.18, between(0.7, 1.2), 2, 1, 0.42 + R() * 0.3);
    } else if (e.what === 'douse') {
      for (let i = 0; i < 5; i++) this.bits.add({ cell: CELL.steam, x: x + between(-0.2, 0.2), y: y + 0.15, z: z + between(-0.2, 0.2), vy: between(0.7, 1.7), life: between(0.9, 1.8), s0: 0.16, s1: 0.65, drag: 0.8, c0: STEAM, alpha: 0.75, lit: true, spin: R() * TAU, turn: between(-1, 1), wait: R() * 0.2 });
    } else {
      // stopped by the Shield: it shivers where it was struck
      const Z = S.zones.find((o) => o.k === 'dome' && tdist(o.x, o.y, x, z) < o.r + 0.5);
      if (Z) {
        const dx = wd(Z.x, x), dz = wd(Z.y, z), h = Math.sqrt(Math.max(0, Z.r * Z.r - dx * dx - dz * dz));
        this.domes[S.zones.filter((o) => o.k === 'dome').indexOf(Z)]?.struck(dx / Z.r, h / Z.r, dz / Z.r);
        this.sparks(x, y + h * 0.82, z, 26, 4, C('#cfd2ff', 4));
        this.light(x, y + h * 0.82 + 0.5, z, C('#cfd2ff'), 5, 4, 9);
      } else this.sparks(x, y + 0.2, z, 14, 2.4, C('#cfd2ff', 3));
    }
  }

  /** Where lightning comes to earth. */
  private struck(x: number, y: number, z: number, k: number, wood: boolean): void {
    this.scars.dab(Scar.soot, x, z, 0.55 + 0.35 * k, 1, 0.3);
    this.scars.dab(Scar.glow, x, z, 1.1 * k + 0.4, 0.8, 0.1);
    // it runs out through the ground in forks, and scorches them there
    const f0 = R() * TAU;
    for (let i = 0; i < 5; i++) {
      let a = f0 + (i / 5) * TAU, px = x, pz = z;
      for (let j = 0; j < 4; j++) {
        a += between(-0.7, 0.7);
        px += Math.cos(a) * 0.34 * k;
        pz += Math.sin(a) * 0.34 * k;
        this.scars.dab(Scar.soot, px, pz, 0.62 - j * 0.05, 0.62 - j * 0.09, 0);
      }
    }
    // (by day the light it throws is nothing beside the sun's)
    const dim = 0.35 + 0.65 * (1 - this.day);
    this.light(x, y + 1.6, z, BOLT, 26 * k * dim, 9, 16);
    this.bits.add({ cell: CELL.star, x, y: y + 0.45, z, life: 0.14, s0: 0.8 * k * (0.6 + 0.4 * dim), s1: 0.3, c0: C('#c4ceff', 3) });
    this.sparks(x, y + (wood ? 0.5 : 0.1), z, Math.round(38 * k), 6, C('#dfe6ff', 6), C('#ff9a3c', 2.5));
    for (let i = 0; i < 6 * k; i++) this.smoke(x + between(-0.2, 0.2), y + 0.2, z + between(-0.2, 0.2), 0.13, between(0.6, 1.3), 1.8, 1, 0.1 + R() * 0.3);
    if (wood) {
      this.lasting.push({ k: 'smoke', x, y: y + 0.5, z, r: 0.3, t: 0, life: 4, owed: 0 });
      for (let i = 0; i < 16; i++) this.bits.add({ cell: CELL.leaf, x: x + between(-0.3, 0.3), y: y + 0.8, z: z + between(-0.3, 0.3), vx: between(-2, 2), vy: between(1, 3), vz: between(-2, 2), life: 1.4, s0: 0.05, s1: 0.03, g: 3, drag: 1.4, c0: C('#3d3226'), c1: C('#191412'), lit: true, turn: between(-8, 8), floor: 0 });
    }
  }

  private impact(x: number, y: number, z: number, r: number, sea: boolean): void {
    this.quake.push({ x, z, k: 1 });
    this.light(x, y + 1.4, z, C('#ff6a24', 1.6), 14 * (0.45 + 0.55 * (1 - this.day)), 2.6, 18);
    // which way it was going when it struck: that is the way the earth is thrown
    let wx = 0, wz = 0;
    for (const s of this.was.keys()) if (s.k === 'meteor' && tdist(s.x, s.y, x, z) < 0.1) [wx, wz] = [wd(s.fx, s.x), wd(s.fy, s.y)];
    const wl = Math.hypot(wx, wz) || 1, way = Math.atan2(wz / wl, wx / wl), down = (): number => way + (R() + R() + R() - 1.5) * 1.5;
    this.scars.ring(x, z, r * 2.2, 0.6, sea ? [0.7, 0.9, 1.1] : [1.2, 0.40, 0.09], 1.5);
    this.bits.add({ cell: CELL.star, x, y: y + 0.6, z, life: 0.12, s0: 1.5, s1: 2.1, c0: C('#ffd9a0', 1.8), c1: C('#ff8a30', 0.7), alpha: 0.8 });
    if (sea) {
      for (let i = 0; i < 120; i++) {
        const a = R() * TAU, v = between(0.3, 3.2);
        this.bits.add({ cell: CELL.streak, x, y: y + 0.1, z, vx: Math.cos(a) * v, vy: between(3, 9.5), vz: Math.sin(a) * v, life: 2.2, s0: between(0.04, 0.08), s1: 0.04, g: 10, drag: 0.2, c0: DROP, c1: DROP1, alpha: 0.9, lit: true, long: 4, floor: 0 });
      }
      this.roll(x, z, r * 1.6, 40, MIST, 0.4, CELL.steam, 0.9, 2);
      return;
    }
    this.scars.dab(Scar.soot, x, z, r * 1.05, 1, 0.55);
    this.scars.dab(Scar.glow, x, z, r * 1.6, 1, 0.3);
    // earth goes up in a sheet, clods and all, most of it onwards; then fire, then a tall column of smoke
    for (let i = 0; i < 64; i++) {
      const a = i % 4 ? down() : R() * TAU, v = between(1.2, 5.2), size = between(0.03, 0.10) * (i % 11 ? 1 : 1.8);
      this.clod(x + Math.cos(a) * 0.45, y + 0.1, z + Math.sin(a) * 0.45, Math.cos(a) * v, between(2.6, 7.6), Math.sin(a) * v, size, between(9, 16));
    }
    // and it is banked up round the hole
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * TAU + between(-0.12, 0.12), d = r * between(0.42, 0.56), X = x + Math.cos(a) * d, Z = z + Math.sin(a) * d;
      this.clod(X, this.ground(X, Z) + 0.02, Z, 0, 0, 0, between(0.10, 0.2) * (1.15 + 0.5 * Math.cos(a - way)), between(17, 22));
    }
    for (let i = 0; i < 90; i++) {
      const a = i % 3 ? down() : R() * TAU, v = between(0.8, 4.4);
      this.bits.add({ cell: CELL.streak, x: x + Math.cos(a) * 0.4, y: y + 0.1, z: z + Math.sin(a) * 0.4, vx: Math.cos(a) * v, vy: between(2.5, 8.5), vz: Math.sin(a) * v, life: between(0.8, 1.7), s0: between(0.02, 0.05), s1: 0.02, g: 11, c0: DIRT, c1: C('#3a2a1e'), lit: true, long: 3, floor: 0 });
    }
    for (let i = 0; i < 46; i++) {
      const a = R() * TAU, v = between(0.4, 3.4);
      this.lick(x + Math.cos(a) * 0.3, y + 0.2, z + Math.sin(a) * 0.3, between(0.25, 0.62), Math.cos(a) * v, between(1, 5), Math.sin(a) * v, 0.8);
    }
    this.sparks(x, y, z, 44, 8.5, EMBER, EMBER1, 8);
    // a wall of dust, thick downwind and thin behind
    for (let i = 0; i < 64; i++) {
      const a = i % 3 ? down() : R() * TAU, v = between(0.7, 5.2) * (0.75 + 0.45 * Math.cos(a - way)), s = between(0.16, 0.5), low = R();
      this.bits.add({ cell: CELL.puff, x: x + Math.cos(a) * between(0.2, 0.9), y: y + 0.1 + s * 0.4, z: z + Math.sin(a) * between(0.2, 0.9), vx: Math.cos(a) * v, vy: low < 0.6 ? between(0.05, 0.5) : between(0.8, 2.6), vz: Math.sin(a) * v, life: between(1.1, 2.8), wait: R() * 0.12, s0: s, s1: s * between(2, 3.6), drag: 1.7, c0: R() < 0.45 ? DUST1 : DUST, c1: DUST, alpha: between(0.28, 0.6), lit: true, spin: R() * TAU, turn: between(-0.9, 0.9) });
    }
    for (let i = 0; i < 22; i++) this.smoke(x + between(-0.6, 0.6), y + 0.3 + i * 0.1, z + between(-0.6, 0.6), between(0.35, 0.6), between(1.2, 3.4), 3.6, 1, 0.1 + i * 0.03);
    this.lasting.push({ k: 'smoke', x, y, z, r: 0.7, t: 0, life: 9, owed: 0 });
    if (this.hot.length > 14) this.hot.shift();
    this.hot.push({ x, y: y - 0.12, z, size: between(0.46, 0.58), q: new Quaternion().setFromAxisAngle(v3.set(R() - 0.5, R() - 0.5, R() - 0.5).normalize(), R() * 6), t: 0, life: 24 });
  }

  /** How high up a firework bursts over a place. */
  private rise(x: number, z: number): number {
    return 2.7 + (hash2(Math.floor(x * 9), Math.floor(z * 9)) % 100) / 70;
  }
  private firework(x: number, z: number, y: number): void {
    const h = y + this.rise(x, z), kind = hash2(Math.floor(z * 9), Math.floor(x * 9)) % 3, no = this.shells++, c = SPARKLERS[no % SPARKLERS.length]!, d = SPARKLERS[(no * 2 + 3) % SPARKLERS.length]!;
    // (yellow light on green grass comes out lime, so what falls on the land is cooler than the spark)
    this.light(x, h, z, c.clone().lerp(C('#b8a0ff', 3), 0.6), 3.2, 2.4, 13);
    this.bits.add({ cell: CELL.star, x, y: h, z, life: 0.09, s0: 0.42, s1: 0.2, c0: c.clone().multiplyScalar(0.35), c1: c.clone().multiplyScalar(0.2) });
    // (from far off the sparks are drawn larger, or they would be too fine to see)
    const far = Math.max(1, Math.min(3, this.away / 13)), n = 170, tilt = q4.setFromAxisAngle(v3.set(R() - 0.5, 0, R() - 0.5).normalize(), 0.7).clone();
    for (let i = 0; i < n; i++) {
      // even points on a ball; or a ring with a heart; or a willow that hangs and weeps
      const f = 1 - (2 * (i + 0.5)) / n, ring = kind === 1 && i % 5 > 1, a = ring ? R() * TAU : i * 2.39996, s = Math.sqrt(1 - f * f), v = kind === 2 ? between(2.6, 4.6) : ring ? 6 : between(4.6, 5.8);
      v3.set(Math.cos(a) * (ring ? 1 : s), ring ? 0 : f, Math.sin(a) * (ring ? 1 : s)).applyQuaternion(tilt).multiplyScalar(ring || kind !== 1 ? v : 1.7);
      this.bits.add({ cell: ring ? CELL.star : CELL.streak, x: x + v3.x * 0.09, y: h + v3.y * 0.09, z: z + v3.z * 0.09, vx: v3.x, vy: v3.y + (kind === 2 ? 1.4 : 0.3), vz: v3.z, life: kind === 2 ? between(1.6, 2.4) : between(0.9, 1.5), s0: (ring ? 0.12 : 0.095) * far, s1: 0.035 * far, g: kind === 2 ? 2.6 : 1.7, drag: 1.7, c0: kind === 2 ? C('#ffc868', 2.6) : i % 5 > 1 ? c : d, c1: kind === 2 ? C('#ff7a18', 1.4) : c, long: kind === 2 ? 6 : ring ? 1 : 3.4 });
      if (i % 3 === 0) this.bits.add({ cell: CELL.glint, x: x + v3.x * 0.45, y: h + v3.y * 0.45 - 0.3, z: z + v3.z * 0.45, vy: -0.5, life: between(0.4, 0.9), wait: between(0.7, 1.4), s0: 0.08 * far, s1: 0.02, c0: d, turn: 2 });
    }
  }

  // ------------------------------------------------------------ frame by frame

  /**
   * `alpha` is how far we are between two ticks. `palm` is where the miracle sits in the hand, `scale` the hand's size.
   * `day` is how light it is. Returns nothing; read `lamp`, `flash` and `quake`.
   */
  update(S: State, dt: number, time: number, alpha: number, fx: number, fz: number, cam: Camera, pour: Pour | null, palm: Vector3 | null, scale: number, day: number): void {
    const now = S.t + alpha * TICK, eye = v3.setFromMatrixPosition(cam.matrixWorld).clone(), X = (x: number) => fx + wd(fx, x), Z = (z: number) => fz + wd(fz, z);
    this.away = Math.hypot(eye.x - fx, eye.y, eye.z - fz);
    const far = tdist(wrap(eye.x), wrap(eye.z), wrap(fx), wrap(fz)), sees = (x: number, z: number) => tdist(x, z, fx, fz) < 26 + far;
    this.view.set(fx - eye.x, fz - eye.z).normalize();
    this.day = day;
    this.busy = Math.max(0, this.busy - dt);
    const L = this.lamp;
    L.power = 0;
    const shine = (x: number, y: number, z: number, c: Color, k: number, reach: number) => {
      if (k <= L.power || !sees(x, z)) return;
      L.at.set(X(x), y, Z(z));
      L.color.copy(c);
      L.power = k;
      L.reach = reach;
    };

    // flames, each a few tongues leaning on each other
    let n = 0;
    const F = this.flames, lit: { x: number; y: number }[] = [];
    this.owed += dt;
    const beat = this.owed > 0.09;
    if (beat) this.owed = 0;
    let fires = 0, cx = 0, cz = 0;
    const big = Math.max(1, Math.min(1.45, (this.away / 13) ** 0.6));
    for (const z of S.zones) {
      if (z.k === 'wet') {
        if (beat) this.scars.dab(Scar.wet, z.x, z.y, (z.r + 0.3) * (1 - (1 - Math.min(1, (z.d - z.t) / 0.6)) ** 2), Math.min(1, z.t / 6), 0.7);
        if (beat && z.d - z.t < 1) this.scars.wash(Scar.soot, z.x, z.y, z.r, 0.5);
      }
      if (z.k !== 'flame') continue;
      const age = z.d - z.t, e = Math.min(1, age / 0.7) * Math.min(1, z.t / 2.2), h = hash2(Math.round(z.x * 31), Math.round(z.y * 31)), y = this.ground(z.x, z.y);
      const flick = 0.85 + 0.15 * Math.sin(time * 11 + h);
      if (beat) {
        this.scars.dab(Scar.glow, z.x, z.y, 1.9, e * flick, 0.15);
        this.scars.dab(Scar.soot, z.x, z.y, 0.85, Math.min(1, age / 1.6), 0.3);
      }
      if (!sees(z.x, z.y)) continue;
      fires++;
      cx += wd(fx, z.x);
      cz += wd(fz, z.y);
      lit.push(z);
      for (let i = 0; i < 7; i++) {
        // one tall tongue, two that lean on it, and small ones licking at the grass all round (all larger from far off, or a fire is lost among the roofs)
        const f = ((h >>> (i * 3)) % 16) / 16, a = (i * 2.39996 + f * 2), d = i ? (i < 3 ? 0.26 : 0.34 + f * 0.26) : 0, s = e * big * (i ? (i < 3 ? 0.72 + f * 0.4 : 0.30 + f * 0.26) : 1.0 + f * 0.5);
        const px = z.x + Math.cos(a) * d, pz = z.y + Math.sin(a) * d;
        F.setMatrixAt(n++, m4.compose(s3.set(X(px), (i ? this.ground(px, pz) : y) - 0.05 * s, Z(pz)), q4.identity(), v3.set(s * (i < 3 ? 1.05 : 1.5), s * (i < 3 ? 1.55 : 1.15), s)));
      }
      if (R() < dt * 5 * e) this.lick(z.x + between(-0.25, 0.25), y + between(0.3, 0.6), z.y + between(-0.25, 0.25), 0.16, 0, 1.3, 0, 0.5);
      if (R() < dt * 3.4 * e) this.bits.add({ cell: CELL.puff, x: z.x + between(-0.25, 0.25), y: y + between(0.8, 1.2) * big, z: z.y + between(-0.25, 0.25), vx: between(0.05, 0.35), vy: between(0.9, 1.6), vz: between(-0.05, 0.25), life: between(2.2, 3.6), s0: 0.2 * big, s1: between(0.6, 0.95) * big, drag: 0.35, c0: SMOKE, c1: SMOKE1, alpha: 0.5, lit: true, spin: R() * TAU, turn: between(-0.5, 0.5) });
      if (R() < dt * 3 * e) this.ember(z.x, y + 0.4, z.y, 1.6, 1);
    }
    F.count = n;
    F.visible = n > 0;
    F.instanceMatrix.needsUpdate = true;
    if (fires) shine(wrap(fx + cx / fires), this.ground(fx + cx / fires, fz + cz / fires) + 1.3, wrap(fz + cz / fires), GLOW, Math.min(8, 1.6 + fires * 0.5) * (0.9 + 0.1 * Math.sin(time * 13)), 10);

    // shields
    const domes = S.zones.filter((z) => z.k === 'dome');
    this.domes.forEach((D, i) => {
      const z = domes[i];
      if (!z || !sees(z.x, z.y)) return D.hide();
      if (D.of !== z) Object.assign(D, { of: z, up: 0.2 });
      D.up = Math.min(1, D.up + dt * 0.5);
      D.show(X(z.x), this.ground(z.x, z.y) - 0.15, Z(z.y), z.r, D.up * clamp(z.t / 1.6), dt);
      if (beat) {
        const a = R() * TAU;
        this.bits.add({ cell: CELL.glint, x: z.x + Math.cos(a) * z.r, y: this.ground(z.x + Math.cos(a) * z.r, z.y + Math.sin(a) * z.r) + 0.1, z: z.y + Math.sin(a) * z.r, vy: between(0.3, 0.9), life: between(0.8, 1.6), s0: 0.08, s1: 0.03, c0: C('#dcdcff', 2.4), turn: 1 });
      }
    });

    // what is on its way down
    this.ribbons.begin();
    let ns = 0;
    const stone = (x: number, y: number, z: number, s: number, q: Quaternion, heat: number, lead = 0) => {
      if (ns >= 24) return;
      this.stones.setColorAt(ns, col.setRGB(heat, lead, 0));
      this.stones.setMatrixAt(ns++, m4.compose(s3.set(X(x), y, Z(z)), q, v3.setScalar(s)));
    };
    const live = new Set<Strike>();
    for (const s of S.strikes) {
      const u = (now - s.since) / (s.at - s.since);
      if (u < 0) continue;
      live.add(s);
      this.busy = Math.max(this.busy, 0.4);
      const w = Math.min(1, u), x = wrap(s.fx + wd(s.fx, s.x) * w), z = wrap(s.fy + wd(s.fy, s.y) * w), y0 = this.ground(s.x, s.y);
      if (s.k === 'meteor') {
        const y = y0 + 0.2 + (1 - w) * 12.5, p = new Vector3(x, y, z), was = this.was.get(s), size = 0.44 + (hash2(Math.floor(s.x * 5), 9) % 10) / 60;
        // nose first, spinning as it comes
        const nose = s3.set(wd(s.fx, s.x), -12.5, wd(s.fy, s.y)).normalize().clone();
        stone(x, y, z, size, q4.setFromUnitVectors(up, nose).multiply(qs.setFromAxisAngle(up, time * 6 + s.x)), 1, 1);
        this.bits.add({ cell: CELL.star, x: x + nose.x * size * 0.6, y: y + nose.y * size * 0.6, z: z + nose.z * size * 0.6, life: 0.05, s0: size * 2.3, s1: size * 2.3, c0: C('#ff9a3c', 1), alpha: 0.5 });
        // a tail of fire, white at the head and red where it dies
        const tail: Vector3[] = [], bx = wd(s.x, s.fx) / 9, bz = wd(s.y, s.fy) / 9, by = 12.5 / 9;
        for (let i = 0; i < 9; i++) {
          const d = i * 0.46 - 0.25, j = (Math.sin(time * 24 + i * 1.7 + s.x) + Math.sin(time * 37 + i * 2.9)) * 0.022 * i;
          tail.push(new Vector3(X(x) + bx * d + j, y + by * d, Z(z) + bz * d + j));
        }
        this.ribbons.add(tail, (t) => size * (1.25 * (1 - t) ** 0.7 * (0.8 + 0.3 * Math.sin(t * 17 - time * 40)) + 0.05), col.set('#f0480a'), (t) => 1.1 * (1 - t) ** 1.5 * Math.min(1, t * 6 + 0.3), eye, 0, 0.9);
        this.ribbons.add(tail.slice(0, 5), (t) => size * (0.75 - 0.6 * t), col.set('#ffa630'), (t) => 1.6 * (1 - t) ** 1.2, eye, 0, 0.8);
        const from = was ?? p, len = Math.hypot(wd(from.x, x), y - from.y, wd(from.z, z)), steps = Math.min(24, Math.ceil(len / 0.28));
        for (let i = 0; i < steps; i++) {
          const k = i / steps, px = from.x + wd(from.x, x) * k, py = from.y + (y - from.y) * k, pz = from.z + wd(from.z, z) * k;
          this.lick(px + between(-0.24, 0.24), py + between(0, 0.4), pz + between(-0.24, 0.24), between(0.2, 0.52), between(-0.5, 0.5), 0.9, between(-0.5, 0.5), 0.5);
          if (i % 2) this.smoke(px + between(-0.15, 0.15), py + 0.4, pz + between(-0.15, 0.15), between(0.2, 0.34), 0.3, 2.4, 1, 0.14);
          if (R() < 0.12) this.ember(px, py, pz, 1.6, 1);
        }
        this.was.set(s, p);
        shine(x, y + 0.5, z, GLOW, 5 + 7 * w, 9 + 6 * w);
        // it lights the place it is coming to
        if (beat) this.scars.dab(Scar.glow, s.x, s.y, 1.4 + 2.2 * w, 0.75 * w * w, 0.1);
      } else if (s.k === 'fire') {
        const d = Math.hypot(wd(s.fx, s.x), wd(s.fy, s.y)), y = this.ground(x, z) + 0.28 + Math.max(0.5, d * 0.42) * 4 * w * (1 - w), was = this.was.get(s) ?? new Vector3(x, y, z);
        this.bits.add({ cell: CELL.star, x, y, z, life: 0.05, s0: 0.62, s1: 0.62, c0: C('#ff7a10', 1), alpha: 0.45 });
        const len = Math.hypot(wd(was.x, x), y - was.y, wd(was.z, z)), steps = Math.max(1, Math.min(20, Math.ceil(len / 0.12)));
        for (let i = 0; i < steps; i++) {
          const k = i / steps;
          this.lick(was.x + wd(was.x, x) * k + between(-0.08, 0.08), was.y + (y - was.y) * k + between(-0.05, 0.1), was.z + wd(was.z, z) * k + between(-0.08, 0.08), between(0.2, 0.34), 0, 0.5, 0, 0.42);
        }
        const go = s3.set(wd(was.x, x), y - was.y, wd(was.z, z));
        if (go.lengthSq() > 1e-8) go.normalize();
        else go.set(0, -1, 0);
        const way = go.clone(), tail = [0, 1, 2, 3, 4, 5].map((i) => new Vector3(X(x) - way.x * i * 0.24, y - way.y * i * 0.24 + i * i * 0.012, Z(z) - way.z * i * 0.24));
        stone(x, y, z, 0.25, q4.setFromUnitVectors(up, way).multiply(qs.setFromAxisAngle(up, time * 9)), 0.95, 0.3);
        this.ribbons.add(tail, (t) => 0.34 * (1 - t) ** 0.7 * (0.85 + 0.25 * Math.sin(t * 15 - time * 40)) + 0.02, col.set('#f0480a'), (t) => 1.1 * (1 - t) ** 1.4, eye, 0, 0.9);
        this.ribbons.add(tail.slice(0, 4), (t) => 0.2 * (1 - t) + 0.02, col.set('#ffa630'), (t) => 1.5 * (1 - t), eye, 0, 0.8);
        if (R() < dt * 20) this.ember(x, y, z, 1.4, 1);
        this.was.set(s, new Vector3(x, y, z));
        shine(x, y + 0.6, z, GLOW, 6, 9);
      } else if (s.k === 'fest') {
        // a rocket climbing on a thread of sparks
        const e = 1 - (1 - w) * (1 - w), y = y0 + 0.2 + e * this.rise(s.x, s.y), px = wrap(s.fx + wd(s.fx, s.x) * e), pz = wrap(s.fy + wd(s.fy, s.y) * e);
        this.bits.add({ cell: CELL.star, x: px, y, z: pz, life: 0.06, s0: 0.1, s1: 0.1, c0: C('#ffe2a0', 3) });
        for (let i = 0; i < 2; i++) this.bits.add({ cell: CELL.streak, x: px, y: y - 0.1, z: pz, vx: between(-0.5, 0.5), vy: between(-2.4, -0.8), vz: between(-0.5, 0.5), life: between(0.3, 0.7), s0: 0.022, s1: 0.01, g: 2, c0: EMBER, c1: EMBER1, long: 4 });
      }
    }
    for (const s of this.was.keys()) if (!live.has(s)) this.was.delete(s);

    // stones lying where they fell, cooling, then crumbling into the ground
    this.hot = this.hot.filter((h) => (h.t += dt) < h.life);
    for (const h of this.hot) {
      const heat = Math.pow(1 - clamp(h.t / 13), 1.4), sink = clamp((h.t - h.life + 4) / 4);
      stone(h.x, h.y - sink * h.size * 1.3, h.z, h.size, h.q, heat);
      if (heat > 0.1 && beat) this.scars.dab(Scar.glow, h.x, h.z, 1.3, heat * 0.75, 0.1);
    }
    this.stones.count = ns;
    this.stones.visible = ns > 0;
    this.stones.instanceMatrix.needsUpdate = this.stones.instanceColor!.needsUpdate = true;

    this.earth(dt, X, Z);
    for (const o of this.rushes) o.update(dt, X, Z, 0.3 + 0.7 * day);
    this.lightning(dt, X, Z, eye);
    this.linger(dt, X, Z, time, eye);
    this.pouring(dt, time, eye, fx, fz, pour, palm, scale);
    this.ribbons.end();

    const B = this.burstLamp;
    if ((B.k *= Math.exp(-dt * B.fade)) > 0.05) shine(B.x, B.y, B.z, B.color, B.k, B.reach);
    this.flash = Math.max(0, this.flash - dt * (this.flash > 0.6 ? 9 : 3.2));
    this.scars.update(S, dt);
    this.bits.update(dt, fx, fz, cam, day, this.ground);
  }

  private lightning(dt: number, X: (x: number) => number, Z: (z: number) => number, eye: Vector3): void {
    this.arcs = this.arcs.filter((a) => (a.t += dt) < a.life);
    for (const a of this.arcs) {
      if (a.t < 0) continue;
      if (a.t >= a.next) {
        // it writhes: a new way down every few hundredths of a second
        a.next = a.t + between(0.045, 0.09);
        const from = a.from.clone(), to = a.to.clone(), ox = X(wrap(to.x)) - to.x, oz = Z(wrap(to.z)) - to.z;
        from.x += ox;
        from.z += oz;
        to.x += ox;
        to.z += oz;
        let main: Vector3[];
        if (a.high) {
          // over the top in three bounds, never quite the same way
          const w = [0.3, 0.68].map((u, i) => new Vector3().lerpVectors(from, to, u + between(-0.08, 0.08)).add(v3.set(between(-0.3, 0.3), a.high * (i ? 0.85 : 1) * between(0.75, 1.15), between(-0.3, 0.3))));
          main = [from, w[0]!, w[1]!, to].flatMap((p, i, all) => (i ? jagged(all[i - 1]!, p, a.wild, a.depth - 2, R).slice(1) : [p]));
        } else main = jagged(from, to, a.wild, a.depth, R);
        a.shape = [main];
        for (let i = 0; i < a.twigs; i++) {
          const k = Math.floor(between(0.15, 0.8) * main.length), p = main[k]!, L = from.distanceTo(to) * between(0.14, 0.32), an = R() * TAU;
          a.shape.push(jagged(p, new Vector3(p.x + Math.cos(an) * L * 0.7, p.y + (to.y - from.y) * between(0.08, 0.22), p.z + Math.sin(an) * L * 0.7), a.wild * 1.5, Math.max(2, a.depth - 2), R));
        }
      }
      const u = a.t / a.life, k = (1 - u) * (R() < 0.18 ? 0.35 : 1) * (u < 0.2 ? 1.5 : 1);
      const k1 = a.high ? k * 0.38 : k; // (several leap at once: any brighter and they run together)
      a.shape.forEach((p, i) => this.ribbons.add(p, (t) => a.wide * (i ? 0.5 * (1 - t) ** 0.8 : a.high ? 0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, t + 0.12)) : 1.1 - 0.5 * t), BOLT, (t) => k1 * (i ? 0.7 * (1 - t) : 1), eye));
    }
  }

  private linger(dt: number, X: (x: number) => number, Z: (z: number) => number, time: number, eye: Vector3): void {
    this.lasting = this.lasting.filter((l) => (l.t += dt) < l.life);
    for (const l of this.lasting) {
      const u = l.t / l.life;
      if (l.k === 'smoke') {
        for (l.owed += dt * 5 * (1 - u); l.owed > 1; l.owed--) this.smoke(l.x + between(-l.r, l.r) * 0.6, l.y + 0.3, l.z + between(-l.r, l.r) * 0.6, 0.12 + l.r * 0.32, between(0.8, 1.4), 3);
      } else if (l.k === 'beam') {
        const k = Math.min(1, l.t * 5) * (1 - u) ** 1.2;
        this.shafts(new Vector3(X(l.x) + 1.6, l.y + 9, Z(l.z) - 1.2), l.r * 0.95, new Vector3(X(l.x), l.y, Z(l.z)), l.r * 0.72, 13, 0.34, this.day > 0.5 ? C('#fff0d6') : C('#ffd99a'), k * (0.75 + 0.1 * (1 - this.day)), time, eye, 0.07, l.t * 2.2);
        this.scars.dab(Scar.holy, l.x, l.z, l.r, 0.55 * k, 0.3);
        for (l.owed += dt * 80 * (1 - u); l.owed > 1; l.owed--) {
          const a = R() * TAU, d = l.r * Math.sqrt(R());
          this.bits.add({ cell: R() < 0.6 ? CELL.glint : CELL.star, x: l.x + Math.cos(a) * d, y: this.ground(l.x + Math.cos(a) * d, l.z + Math.sin(a) * d) + 0.05, z: l.z + Math.sin(a) * d, vy: between(0.5, 1.8), life: between(0.9, 2), s0: between(0.05, 0.12), s1: 0.02, drag: 0.3, curl: 0.8, c0: HOLY0, c1: HOLY1, turn: between(-2, 2) });
        }
      } else if (l.k === 'green') {
        for (l.owed += dt * 70 * (1 - u); l.owed > 1; l.owed--) {
          const a = R() * TAU, d = l.r * clamp(u * 1.6) * Math.sqrt(R()), x = l.x + Math.cos(a) * d, z = l.z + Math.sin(a) * d;
          this.bits.add({ cell: R() < 0.55 ? CELL.glint : CELL.leaf, x, y: this.ground(x, z) + 0.05, z, vy: between(0.8, 2.2), life: between(0.8, 1.8), s0: 0.08, s1: 0.03, drag: 0.8, curl: 2, c0: R() < 0.55 ? C('#e2ff9a', 1.8) : GREENS[0]!, turn: between(-4, 4), spin: a });
          if (R() < 0.25) this.bits.add({ cell: CELL.steam, x, y: this.ground(x, z) + 0.05, z, vx: between(-0.5, 0.5), vy: 0.3, vz: between(-0.5, 0.5), life: 0.9, s0: 0.12, s1: 0.4, c0: DUST, alpha: 0.6, lit: true, spin: a });
        }
      } else if (l.k === 'soak') this.scars.dab(Scar.wet, l.x, l.z, l.r * (1 - (1 - u) ** 2), 1, 0.7);
      else {
        // the last of the splash still pattering down
        for (l.owed += dt * 90 * (1 - u); l.owed > 1; l.owed--) {
          const a = R() * TAU, d = l.r * Math.sqrt(R()), x = l.x + Math.cos(a) * d, z = l.z + Math.sin(a) * d;
          this.bits.add({ cell: CELL.streak, x, y: this.ground(x, z) + between(1.5, 3), z, vy: -4, life: 0.9, s0: 0.018, s1: 0.018, g: 5, c0: DROP, alpha: 0.6, lit: true, long: 7, floor: 0 });
        }
      }
    }
  }

  /**
   * Soft shafts of light from round `from` (drawn coordinates, spread `r0`) down to round `to` (`r1`), each swaying and coming and going by itself.
   * `foot` is how much of each is spent fading before it lands, `rise` how many of them have begun (they start one after another).
   */
  private shafts(from: Vector3, r0: number, to: Vector3, r1: number, n: number, wide: number, hue: Color, k: number, time: number, eye: Vector3, foot: number, rise: number): void {
    if (k <= 0.01) return;
    for (const h of SHAFTS.slice(0, n)) {
      const begun = clamp(rise * 1.6 - h.seed * 2), on = k * begun * (0.30 + 0.70 * (0.5 + 0.5 * Math.sin(time * (0.8 + h.seed * 1.3) + h.seed * 40)));
      const a = h.a + time * 0.06 + 0.25 * Math.sin(time * 0.5 + h.seed * 20), d = h.d, end = 0.86 + 0.14 * Math.sin(h.seed * 50);
      const p0 = new Vector3(from.x + Math.cos(a) * d * r0, from.y, from.z + Math.sin(a) * d * r0), p1 = new Vector3(to.x + Math.cos(a) * d * r1, to.y - 0.05, to.z + Math.sin(a) * d * r1), pts: Vector3[] = [];
      for (let i = 0; i < 12; i++) pts.push(new Vector3().lerpVectors(p0, p1, (i / 11) * end));
      this.ribbons.add(pts, (u) => wide * h.wide * (0.45 + 0.75 * u), hue, (u) => on * Math.min(1, u * 5) * clamp((1 - u) / foot) ** 1.2 * 1.6, eye, 0, 0);
    }
  }

  private clod(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number): void {
    if (this.flung.length >= 160) this.flung.shift();
    const c = R();
    this.flung.push({ x, y, z, vx, vy, vz, size: new Vector3(size * between(0.8, 1.3), size * between(0.6, 1), size * between(0.8, 1.3)), q: new Quaternion().setFromAxisAngle(v3.set(R() - 0.5, R() - 0.5, R() - 0.5).normalize(), R() * 6), axis: new Vector3(R() - 0.5, R() - 0.5, R() - 0.5).normalize(), spin: between(4, 13), t: 0, life, hue: new Color(0.115 + 0.07 * c, 0.078 + 0.052 * c, 0.052 + 0.036 * c) });
  }
  /** Clods in the air, bouncing, lying about, and crumbling away. */
  private earth(dt: number, X: (x: number) => number, Z: (z: number) => number): void {
    const M = this.clods;
    this.flung = this.flung.filter((c) => (c.t += dt) < c.life);
    this.flung.forEach((c, i) => {
      const g = this.ground(c.x, c.z) + c.size.y * 0.25;
      if (c.spin > 0 && (c.vx || c.vy || c.vz)) {
        c.vy -= 11 * dt;
        c.x = wrap(c.x + c.vx * dt);
        c.y += c.vy * dt;
        c.z = wrap(c.z + c.vz * dt);
        c.q.premultiply(qs.setFromAxisAngle(c.axis, c.spin * dt));
        if (c.y < g && c.vy < 0) {
          c.y = g;
          c.vy *= -0.28;
          c.vx *= 0.45;
          c.vz *= 0.45;
          c.spin *= 0.4;
          if (c.vy < 0.5) c.vx = c.vy = c.vz = 0;
        }
      }
      const left = clamp((c.life - c.t) / 2);
      M.setColorAt(i, c.hue);
      M.setMatrixAt(i, m4.compose(s3.set(X(c.x), c.y - (1 - left) * c.size.y, Z(c.z)), c.q, v3.copy(c.size).multiplyScalar(0.4 + 0.6 * left)));
    });
    M.count = this.flung.length;
    M.visible = M.count > 0;
    M.instanceMatrix.needsUpdate = M.instanceColor!.needsUpdate = true;
  }

  /** What runs out of the hand. */
  private pouring(dt: number, time: number, eye: Vector3, fx: number, fz: number, pour: Pour | null, palm: Vector3 | null, scale: number): void {
    const P = this.poured;
    if (pour && palm) {
      if (P.id !== pour.id) P.k = 0;
      P.id = pour.id;
      P.x = pour.x;
      P.z = pour.y;
    }
    P.k = clamp(P.k + dt * (pour && palm ? 4 : -5));
    this.stream.mesh.visible = false;
    if (!palm || P.k <= 0 || !P.id) return void (P.k <= 0 && (P.id = null));
    const id = P.id, x = P.x, z = P.z, y = this.ground(x, z), px = wrap(palm.x), pz = wrap(palm.z), top = palm.y, dx = fx + wd(fx, x), dz = fz + wd(fz, z), on = !!pour, r = 0.1 * scale;
    // (it falls from the hand to the place meant, so the shaft leans a little: draw it over the place, from the hand's height)
    const many = (rate: number, f: () => void) => { for (P.owed += rate * dt; P.owed > 1; P.owed--) f(); };
    const slip = (u: number): [number, number] => [px + wd(px, x) * u, pz + wd(pz, z) * u];
    if (id === 'water') {
      this.stream.show(dx, top, dz, y, r * 1.05, r * 0.62 + 0.03, P.k, wd(x, px), wd(z, pz), 0.24 + 0.76 * this.day);
      if (on) many(190, () => {
        const a = R() * TAU, d = between(0, r * 0.9), [sx, sz] = slip(0.6), fall = R() < 0.3;
        if (fall) this.bits.add({ cell: CELL.streak, x: sx + Math.cos(a) * d, y: top - 0.1, z: sz + Math.sin(a) * d, vx: Math.cos(a) * between(0, 0.5), vy: -between(1, 2.4), vz: Math.sin(a) * between(0, 0.5), life: 1.2, s0: between(0.02, 0.04), s1: 0.03, g: 9, c0: DROP, c1: DROP1, alpha: 0.85, lit: true, long: 5, floor: 0 });
        else {
          // it strikes the ground and leaps up again all round, in a crown
          const v = between(0.7, 1.9) * (0.8 + r);
          this.bits.add({ cell: CELL.streak, x: x + Math.cos(a) * (r * 0.6 + 0.05), y: y + 0.04, z: z + Math.sin(a) * (r * 0.6 + 0.05), vx: Math.cos(a) * v, vy: between(1.2, 3.3) * (0.8 + r), vz: Math.sin(a) * v, life: 0.9, s0: between(0.022, 0.045) * (0.7 + r), s1: 0.015, g: 8.5, c0: DROP, c1: DROP1, alpha: 0.9, lit: true, long: 2.6, floor: 0 });
          if (R() < 0.12) this.bits.add({ cell: CELL.steam, x: x + Math.cos(a) * 0.1, y: y + 0.03, z: z + Math.sin(a) * 0.1, vx: Math.cos(a) * 1.5, vy: 0.02, vz: Math.sin(a) * 1.5, life: 0.8, s0: 0.1, s1: 0.34, drag: 2.2, c0: DROP, alpha: 0.6, lit: true, spin: a });
          if (R() < 0.14) this.bits.add({ cell: CELL.steam, x: x + Math.cos(a) * 0.4, y: y + 0.1, z: z + Math.sin(a) * 0.4, vx: Math.cos(a) * 0.7, vy: 0.3, vz: Math.sin(a) * 0.7, life: 1.1, s0: 0.18, s1: 0.6, drag: 1, c0: MIST, alpha: 0.5, lit: true, spin: a });
        }
      });
    } else if (id === 'heal' || id === 'verdant') {
      const green = id === 'verdant', c0 = green ? C('#f2f0a0', 1.5) : HOLY0, R0 = green ? 1.0 : 1.6, night = 1 - this.day;
      // healing falls in shafts that wander and fade by turns; growth has hardly any light of its own, it tumbles out in leaves
      this.shafts(new Vector3(fx + wd(fx, px), top, fz + wd(fz, pz)), r * 0.7, new Vector3(dx, y, dz), R0 * 0.9, green ? 5 : 11, (green ? 0.10 : 0.15) + r * 0.3, green ? C('#d8e07a') : this.day > 0.5 ? C('#fff1d8') : C('#ffd890'), P.k * (green ? 0.30 + 0.2 * night : 0.42 + 0.4 * night), time, eye, 0.35, 9);
      this.scars.dab(Scar.holy, x, z, R0 * 1.4, (green ? 0.35 : 0.85) * P.k, 0.35);
      if (on) many(green ? 260 : 80, () => {
        const u = R() ** 1.3 * 0.85, a = green ? time * 7 + u * 9 + between(-1, 1) : R() * TAU, d = (r * 0.6 + (R0 - r) * u * u) * Math.sqrt(R()), [sx, sz] = slip(u), leaf = green && R() < 0.72, Y = top + (y - top) * u + 0.1;
        this.bits.add({ cell: leaf ? (R() < 0.3 ? CELL.petal : CELL.leaf) : CELL.glint, x: sx + Math.cos(a) * d, y: Y, z: sz + Math.sin(a) * d, vx: Math.cos(a) * (leaf ? 0.8 : 0.4), vy: -between(0.4, leaf ? 2.4 : 1.2), vz: Math.sin(a) * (leaf ? 0.8 : 0.4), life: between(0.7, 1.5), s0: leaf ? between(0.06, 0.12) : between(0.05, 0.11), s1: leaf ? 0.07 : 0.02, curl: 2, c0: leaf ? (R() < 0.3 ? PETALS[Math.floor(R() * 4)]! : GREENS[Math.floor(R() * 3)]!) : c0, c1: leaf ? undefined : green ? C('#8fe04a', 1.2) : HOLY1, lit: leaf, turn: between(-4, 4), spin: a, floor: 0 });
      });
    } else if (id === 'fire') {
      // a jet: tight and white at the hand, rolling and red where it meets the ground
      if (on) many(150, () => {
        const a = R() * TAU, v = Math.max(3.5, (top - y) * 3.2), life = Math.min(0.6, ((top - y) / v) * 1.5 + 0.12), s = 0.55;
        this.bits.add({ cell: CELL.fire, x: px + Math.cos(a) * r * 0.4, y: top - 0.05, z: pz + Math.sin(a) * r * 0.4, vx: wd(px, x) / life + Math.cos(a) * s, vy: -v, vz: wd(pz, z) / life + Math.sin(a) * s, life, s0: r * 0.55, s1: 0.42 + r * 0.5, c0: C('#ffb03c', 1.35), c1: FIRE1, alpha: 0.75, spin: a, turn: between(-5, 5), floor: 0.05 });
        if (R() < 0.12) this.ember(x + Math.cos(a) * 0.3, y + 0.2, z + Math.sin(a) * 0.3, 2.4, 1);
        if (R() < 0.05) this.smoke(x + Math.cos(a) * 0.4, y + 0.6, z + Math.sin(a) * 0.4, 0.2, 1.2, 2);
      });
      if (on) this.light(px, (top + y) / 2, pz, GLOW, 2.6, 8, 9);
      this.scars.dab(Scar.glow, x, z, 1.8, 0.62 * P.k, 0.2);
    } else if (id === 'bolt') {
      // it cannot wait: small bolts jump between the fingers and down to the ground
      if (on) many(16, () => {
        const a = R() * TAU, d = between(0.4, 1.5), gx = x + Math.cos(a) * d, gz = z + Math.sin(a) * d;
        this.arc(new Vector3(px, top, pz), R() < 0.45 ? new Vector3(px + wd(px, gx), this.ground(gx, gz), pz + wd(pz, gz)) : new Vector3(px + Math.cos(a) * r * 5, top + between(-2, 3) * r, pz + Math.sin(a) * r * 5), 0.018 + r * 0.08, 0.3, 0.13, 4, 0);
      });
    } else if (id === 'shield') {
      const rad = pour?.zone?.r ?? 1;
      if (on) many(60, () => {
        const a = R() * TAU, T = 0.55, gx = x + Math.cos(a) * rad, gz = z + Math.sin(a) * rad;
        this.bits.add({ cell: CELL.streak, x: px, y: top, z: pz, vx: wd(px, gx) / T, vy: (this.ground(gx, gz) - top) / T + 1.6, vz: wd(pz, gz) / T, life: T, s0: 0.03, s1: 0.05, g: 5.8, c0: C('#dcdcff', 3), c1: C('#fff0cf', 2), long: 6 });
      });
    } else if (id === 'meteor') {
      if (on) many(40, () => { const a = R() * TAU; this.lick(px + Math.cos(a) * r, top, pz + Math.sin(a) * r, r * 0.7, 0, 1.6, 0, 0.5); });
    }
  }
}
