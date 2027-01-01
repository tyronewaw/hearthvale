import {
  Bone, DoubleSide, FrontSide, BufferAttribute, BufferGeometry, Color, Group, InstancedBufferAttribute, InstancedBufferGeometry, Matrix4, Mesh, MeshBasicMaterial, MeshDepthMaterial,
  MeshStandardMaterial, SRGBColorSpace, Skeleton, SkinnedMesh, SphereGeometry, Vector2, Vector3, type Material,
} from 'three';
import type { PetKind } from '../sim/pet';
import rigFile from '../assets/creatures/rig.json';
import { bent } from './bend';
import { groundUniforms } from './ground';
import { Build, type Paunch } from './creature-build';
import { IRIS, lockDetail, lockMaterial, lockUniforms, unpackLocks } from './locks';
import { extendShader, worldMat } from './materials';

/** A creature's skeleton and features, written by scripts/creatures/creatures.py. */
export interface Rig {
  /** name, parent index, rest position. Every bone rests unrotated, so poses are plain turns about the creature's own axes. */
  bones: [string, number, number, number, number][];
  /** Height of the crown. */
  top: number;
  eyes: { at: number[]; r: number; turn: number; tilt: number; iris: string; iris2: string; scale: number; white: string; bar?: number };
  /** The colours of its lids: left upper and lower, then right. */
  lid: [string, string, string, string];
  /** Fur length (model units) where the painted length is 1, and how fine the strands are. */
  coat: number;
  strand: number;
  /** 1 for a curly fleece, 0 for hair. */
  curl?: number;
  /** How far a grown fleece hangs in wavy locks instead of round curls, 0..1. */
  lock?: number;
  /** How far the arms were held out while the skin was laid (radians); its fleece is laid out in that pose too. */
  spread?: number;
  /** How rough and creased its bare skin is (1 if not said). */
  grain?: number;
  /** How golden its shade is, 0..1. */
  warm?: number;
  /** How much its dark feathers shimmer green and violet (1 for a cock, little for a hen). */
  iris?: number;
  /** 1 if its round feathers are only thinly edged with their second colour. */
  trim?: number;
  /** How far its hair gathers into broad pointed clumps, like leaves, 0..1. */
  clump?: number;
  /** How dark its hair is at the roots, 0..1 (1: no darker than the rest). */
  root?: number;
  /** How closely its horns are ringed (1 if not said). */
  rings?: number;
  /** Its row of teeth (see `uTeeth`). */
  teeth?: number[];
  /** The axis its left hand's fingers close about, if they have joints of their own. */
  grip?: number[];
  /** How big its head is: 1 for a young ape. */
  head: number;
  /** 1 for a body of real feathers. */
  plume?: number;
}
const RIGS = rigFile as unknown as Record<string, Rig>;
/** What makes a creature look fat though its fur lies close, or a beard hides its belly (see `Build`). */
export const PAUNCH: Record<string, Paunch> = { monkey1: [1.1, 1.45, 0], monkey2: [1.25, 1.3, 0], chicken0: [0.95, 1, 0.2], chicken1: [1.05, 1, 0.2], chicken2: [1, 1, 0.2] };
const FILES = import.meta.glob<string>('../assets/creatures/*.bin', { query: '?url', import: 'default', eager: true });

/** Colour painted by the sculptor (sRGB bytes) to linear floats. */
const LINEAR = Float32Array.from({ length: 256 }, (_, i) => new Color().setRGB(i / 255, 0, 0, SRGBColorSpace).r);

/** One mesh out of the file: see `pack` in scripts/creatures/sculpt.py. */
export function unpack(buf: ArrayBuffer, at: number, nv: number, ni: number): [BufferGeometry, number] {
  const g = new BufferGeometry(), pos = new Int16Array(buf, at, nv * 3), P = new Float32Array(nv * 3);
  at += nv * 6 + (nv % 2) * 2;
  const four = () => new Uint8Array(buf, (at += nv * 4) - nv * 4, nv * 4);
  const s8 = (a: Uint8Array) => new Int8Array(a.buffer, a.byteOffset, a.length);
  const N4 = s8(four()), C4 = four(), F4 = s8(four()), bi = four(), bw = four();
  const N = new Float32Array(nv * 3), C = new Float32Array(nv * 3), comb = new Float32Array(nv * 3), made = new Float32Array(nv * 3), W = new Float32Array(nv * 4);
  for (let i = 0; i < nv; i++) {
    for (let k = 0; k < 3; k++) {
      P[i * 3 + k] = pos[i * 3 + k]! / 16384;
      N[i * 3 + k] = N4[i * 4 + k]! / 127;
      C[i * 3 + k] = LINEAR[C4[i * 4 + k]!]!;
      comb[i * 3 + k] = F4[i * 4 + k]! / 127;
    }
    made[i * 3] = C4[i * 4 + 3]! / 255; // shade
    made[i * 3 + 1] = (F4[i * 4 + 3]! / 127) * 2; // fur
    made[i * 3 + 2] = N4[i * 4 + 3]!; // kind
    const s = bw[i * 4]! + bw[i * 4 + 1]! + bw[i * 4 + 2]! + bw[i * 4 + 3]! || 1;
    for (let k = 0; k < 4; k++) W[i * 4 + k] = bw[i * 4 + k]! / s;
  }
  for (const [k, a, n] of [['position', P, 3], ['normal', N, 3], ['color', C, 3], ['comb', comb, 3], ['made', made, 3], ['skinWeight', W, 4]] as const) g.setAttribute(k, new BufferAttribute(a, n));
  g.setAttribute('skinIndex', new BufferAttribute(bi.slice(), 4));
  g.setIndex(new BufferAttribute(new Uint16Array(buf, at, ni), 1));
  return [g, at + (ni + (ni % 2)) * 2];
}

/** Where each point lay while the skin was laid, arms held out by `spread`, and how far it has turned since: curls
 *  worked out there keep their shape under a raised arm, where the resting skin is folded away. */
function laid(g: BufferGeometry, rig: Rig): BufferAttribute {
  const P = g.getAttribute('position'), I = g.getAttribute('skinIndex'), W = g.getAttribute('skinWeight'), out = new Float32Array(P.count * 4), a = rig.spread ?? 0;
  const side = rig.bones.map(([n]) => (/^(arm|fore|hand|fing)[LR]$/.test(n) ? (n.endsWith('L') ? 1 : -1) : 0)), at = (s: number) => rig.bones.find(([n]) => n === (s > 0 ? 'armL' : 'armR'))!;
  for (let i = 0; i < P.count; i++) {
    let w = 0, s = 0;
    for (let k = 0; k < 4; k++) {
      const b = side[I.getComponent(i, k)]!, x = W.getComponent(i, k);
      if (b && x) { w += x; s = b; }
    }
    const [, , cx, cy] = at(s || 1), c = 1 - w + w * Math.cos(a), t = w * Math.sin(a) * s, x = P.getX(i) - cx, y = P.getY(i) - cy;
    out.set(w ? [cx + c * x - t * y, cy + t * x + c * y, P.getZ(i), Math.atan2(t, c)] : [P.getX(i), P.getY(i), P.getZ(i), 0], i * 4);
  }
  return new BufferAttribute(out, 4);
}

/** The pet's own look on top of its painted skin: how kind or cheeky it is, how wet, how well fed. */
export const creatureUniforms = {
  /** −1 (cheeky: dark and ruddy) to 1 (kind: pale and bright). */
  uNature: { value: 0 },
  uWet: { value: 0 },
  uTime: groundUniforms.uTime,
};

const HASH = /* glsl */ `
vec4 crHash(vec3 p) {
  vec4 q = fract(p.xyzx * vec4(0.1031, 0.1030, 0.0973, 0.1099));
  q += dot(q, q.wzxy + 33.33);
  return fract((q.xxyz + q.yzzw) * q.zywx);
}
float crNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  vec4 a = vec4(crHash(i).x, crHash(i + vec3(1, 0, 0)).x, crHash(i + vec3(0, 1, 0)).x, crHash(i + vec3(1, 1, 0)).x);
  vec4 b = vec4(crHash(i + vec3(0, 0, 1)).x, crHash(i + vec3(1, 0, 1)).x, crHash(i + vec3(0, 1, 1)).x, crHash(i + vec3(1, 1, 1)).x);
  vec4 c = mix(a, b, f.z);
  vec2 d = mix(c.xy, c.zw, f.y);
  return mix(d.x, d.y, f.x);
}
/** Distance to the nearest of a scatter of cells and to the crease between them. */
vec2 crCells(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  float a = 9.0, b = 9.0;
  for (int k = 0; k < 27; k++) {
    vec3 o = vec3(k % 3, (k / 3) % 3, k / 9) - 1.0;
    float d = length(o + crHash(i + o).xyz * 0.85 - f);
    if (d < a) { b = a; a = d; } else b = min(b, d);
  }
  return vec2(a, b - a);
}`;

const NATURE = /* glsl */ `
  // kindness brightens the coat, mischief darkens and reddens it
  diffuseColor.rgb = mix(diffuseColor.rgb, pow(diffuseColor.rgb, vec3(0.80, 0.83, 0.88)) * 1.06, max(uNature, 0.0) * 0.8);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.62, 0.44, 0.42), max(-uNature, 0.0) * 0.8);
  diffuseColor.rgb *= 1.0 - uWet * 0.4;`;

const VERT = '#include <common>\nattribute vec3 made;\nattribute vec3 comb;\nvarying vec3 vRest;\nvarying vec3 vMade;';

/** Light that has been through yellow down comes out golden, where the blue of the sky alone would turn it green. */
const WARM = /* glsl */ `#include <lights_fragment_end>
  reflectedLight.indirectDiffuse *= mix(vec3(1.0), vec3(1.42, 0.98, 0.62), uWarm);`;

/** Living skin, hide, horn and scale, with creases worked out in the shader so they stay sharp up close. */
function skinMaterial(plume: boolean): MeshStandardMaterial {
  return extendShader(worldMat(new MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0, side: plume ? DoubleSide : FrontSide, alphaToCoverage: plume })), 'creature', (sh) => {
    Object.assign(sh.uniforms, creatureUniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', VERT).replace('#include <common>', '#include <common>\nvarying vec3 vVane;\nflat varying float vKind;').replace('#include <begin_vertex>', '#include <begin_vertex>\n  vRest = position;\n  vMade = made;\n  vVane = comb;\n  vKind = made.z;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vVane;
flat varying float vKind; // whole triangles: a blend between two kinds would pass through a third
varying vec3 vRest;
varying vec3 vMade;
uniform float uNature;
uniform float uWet;
${HASH}
/** Height of the fine relief at rest position p, by what the surface is made of. */
float crRelief(vec3 p, float kind, vec3 way) {
  float n = crNoise(p * 60.0);
  if (kind < 1.5) // skin and hide: a fine pebbled grain
    return n * 0.32 + crNoise(p * vec3(90.0, 150.0, 90.0)) * 0.10 + crNoise(p * 260.0) * 0.05 + smoothstep(0.0, 0.35, crCells(p * 78.0).y) * 0.05;
  if (kind < 2.5) return n * 0.4 + crNoise(p * vec3(190.0, 40.0, 190.0)) * 0.6; // horn: long grain
  if (kind < 3.5) { // scales: broad plates that overlap down the front of a limb, pebbles everywhere else
    float w = length(way);
    if (w > 0.6) {
      float at = dot(p, way / w) * 62.0 + (crNoise(p * 26.0) - 0.5) * 0.5, u = fract(at);
      return smoothstep(0.0, 0.26, u) * mix(0.66, 1.0, u) * smoothstep(0.0, 0.20, 1.0 - u);
    }
    vec2 c = crCells(p * 88.0);
    return smoothstep(0.0, 0.42, c.y) * (1.0 - c.x * 0.35);
  }
  if (kind < 5.5) return crNoise(p * 30.0);
  return 0.0;
}
/** The whole surface: that grain, with the folds of the skin or the rings of a horn cut into it (fold). px, py and run are how far p and way go in a pixel. */
float crShape(vec3 p, float kind, vec3 way, vec3 px, vec3 py, float run, out float fold) {
  float h = crRelief(p, kind, way);
  fold = 0.0;
  if (kind < 1.5) {
    // folds where skin bends, lying across the way it was combed: some deep, some hardly there
    float w = min(1.0, length(way)) * (1.0 - smoothstep(0.02, 0.10, vMade.y)); // (bare skin only: under a coat this is the way the hair is combed)
    if (w > 0.03) {
      vec3 d = way / max(length(way), 0.001);
      float ph = dot(p, d) * 135.0 + (crNoise(p * 24.0) - 0.5) * 4.5 + (crNoise(p * 70.0) - 0.5) * 1.2, k = floor(ph), own = crHash(vec3(k, 3.0, 7.0)).x;
      w *= 1.0 - smoothstep(0.14, 0.36, (abs(dot(px, d)) + abs(dot(py, d))) * 170.0 + run * 110.0); // too fine to draw, or two ways of folding meeting
      fold = (1.0 - smoothstep(0.0, 0.40, abs(ph - k - 0.5))) * (0.35 + 0.65 * own) * w * smoothstep(0.15, 0.5, crNoise(p * 46.0 + k * 3.1));
      h -= fold * 0.9;
    }
  } else if (kind < 2.5) {
    // rings of growth round a horn (way.x: how far along it, way.y: the rest of that number), close at the root, wide in the long middle
    float on = smoothstep(0.2, 0.36, way.z), u = clamp((way.x + way.y / 76.2 + 0.7) / 1.4, 0.0, 1.0), at = (u * 24.0 - 5.0 * u * u + min(1.6, 3.1 - 1.7 * uRings) * sin(u * 13.0)) * uRings + 0.5; // (the root starts on a ridge)
    at += (crNoise(p * 30.0) - 0.5) * 0.24 + (crNoise(p * 110.0) - 0.5) * 0.05;
    float g = abs(fract(at) - 0.5) * 2.0, k = on * (1.0 - smoothstep(0.18, 0.5, clamp(run * 14.0 * uRings, 0.0, 1.0))) * (1.0 - smoothstep(0.86, 1.0, u));
    fold = smoothstep(0.42, 0.98, g) * k * (0.55 + 0.45 * crHash(vec3(floor(at + 0.5), 2.0, 5.0)).x); // (its number changes at the top of a ridge, where there is no groove)
    h += (1.0 - g * g) * 0.8 * k - fold * 1.3; // deep, rounded ridges
  }
  else if (kind > 7.5) {
    // teeth, side by side round the gum, each rounded into the gap to the next
    float g = abs(fract(atan(p.x / uTeeth[0], (p.z - uTeeth[2]) / uTeeth[1]) / uTeeth[3]) - 0.5) * 2.0;
    fold = smoothstep(0.72, 1.0, g);
    h = sqrt(max(0.0, 1.0 - g * g * g * g)) * 1.6;
  }
  return h;
}`).replace('#include <color_fragment>', `#include <color_fragment>
  float crKind = floor(vKind + 0.5);
  float crNear = 1.0 - smoothstep(0.0025, 0.009, length(fwidth(vRest))); // the relief fades out with distance
  bool crScaly = crKind > 2.5 && crKind < 3.5;
  vec3 crPx = dFdx(vRest), crPy = dFdy(vRest), crWx = dFdx(vVane), crWy = dFdy(vVane);
  float crFold, crRun = crKind < 1.5 ? (length(crWx) + length(crWy)) / max(0.05, length(vVane)) : abs(crWx.x + crWx.y / 76.2) + abs(crWy.x + crWy.y / 76.2), crH = crShape(vRest, crKind, vVane, crPx, crPy, crRun, crFold), crFlat = crH;
  if (crKind > 6.5 && crKind < 7.5) {
    // the outline: a round-ended blade, or a long point for a hackle, its edge a little parted
    float av = abs(vVane.y), t = clamp(vVane.x, 0.0, 1.0), bar = (t + av * 0.2) * 46.0 + crNoise(vRest * 40.0), fb = 1.0 - smoothstep(0.06, 0.2, fwidth(bar));
    float outline = mix(sqrt(max(0.0, 1.0 - pow(t, 4.5))) * mix(0.55, 1.0, smoothstep(0.0, 0.35, t)), pow(max(0.0, 1.0 - t), 0.62) * mix(0.75, 1.5, smoothstep(0.0, 0.4, t)), clamp(vVane.z, 0.0, 1.0));
    outline = min(outline, 1.0) - 0.09 * crNoise(vec3(bar * 0.45, vVane.y * 2.0, vRest.x * 30.0)) * step(0.25, t);
    diffuseColor.a = clamp((outline - av) / max(fwidth(av - outline), 0.001) + 0.5, 0.0, 1.0);
    if (diffuseColor.a < 0.06) discard;
    float barb = mix(0.5, 0.5 + 0.5 * sin(bar * 6.2832), smoothstep(0.03, 0.12, av));
    crH = mix(0.5, barb, fb);
    diffuseColor.rgb *= mix(1.0, 0.92 + 0.14 * barb, fb) * mix(0.88, 1.06, smoothstep(0.1, 0.85, av / max(outline, 0.1)));
    float rimmed = smoothstep(0.80, 0.93, max(av / max(outline, 0.1), t * 0.985));
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.55 + vec3(0.030, 0.020, 0.010), rimmed * 0.75); // a pale worn edge parts each from the next
    // the next feather lies over one side of it
    diffuseColor.rgb *= mix(1.0, 0.45, smoothstep(-0.1, 0.9, vVane.y * (gl_FrontFacing ? 1.0 : -1.0)));
    // a dark flame down the middle of each hackle, and a pale shaft
    diffuseColor.rgb *= 1.0 - vVane.z * 0.42 * (1.0 - smoothstep(0.12, 0.5, av / max(outline, 0.1))) * smoothstep(0.2, 0.55, t);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.5 + 0.04, (1.0 - smoothstep(0.025, 0.07, av)) * (1.0 - smoothstep(0.5, 0.95, t)) * 0.6 * fb);
  }
  if (crKind > 4.5 && crKind < 5.5) {
    // a woven collar: gold braid along both edges, and a row of little suns between them
    float across = vVane.x * 2.0, round = atan(vVane.z, vVane.y) / 6.2832 * 16.0, fw = max(fwidth(across), 0.02);
    vec2 sun = vec2((fract(round) - 0.5) * 2.4, across * 1.15);
    float r = length(sun), a = atan(sun.y, sun.x), braid = smoothstep(0.62 - fw, 0.62 + fw, abs(across));
    float gold = max(braid, smoothstep(0.27 + fw, 0.27 - fw, r)) , ray = smoothstep(0.3, 0.3 + fw, r) * smoothstep(0.62 + fw, 0.62 - fw, r + 0.2 * step(0.0, sin(a * 8.0)));
    vec3 thread = mix(vec3(0.78, 0.47, 0.09), vec3(0.95, 0.72, 0.28), 0.5 + 0.5 * sin(round * 60.0 + across * 14.0));
    diffuseColor.rgb = mix(diffuseColor.rgb, thread, max(gold, ray * 0.85));
  }
  {
    ${NATURE}
    float shade = vMade.x;
    diffuseColor.rgb *= mix(vec3(0.42, 0.33, 0.33), vec3(1.0), shade); // creases stay warm, not grey
    diffuseColor.rgb *= mix(1.0, crScaly ? mix(1.0, 0.74 + 0.32 * crH, 0.25 + 0.75 * min(uGrain, 1.0)) : 0.86 + 0.2 * crH, crNear) * mix(vec3(1.0), vec3(0.52, 0.40, 0.40), crFold * 0.75);
    if (crKind > 7.5) diffuseColor.rgb = mix(diffuseColor.rgb * vec3(0.80, 0.62, 0.40), diffuseColor.rgb, smoothstep(-0.45, 0.2, vVane.y)) * mix(vec3(1.0), vec3(0.34, 0.20, 0.16), crFold); // yellower at the root, dark between
    diffuseColor.rgb *= 0.94 + 0.12 * crNoise(vRest * 14.0);
  }`).replace('#include <roughnessmap_fragment>', `
  float roughnessFactor = crKind < 0.5 ? 0.56 : crKind < 1.5 ? 0.78 : crKind < 2.5 ? 0.58 : crKind < 3.5 ? 0.5 : crKind < 4.5 ? 0.18 : crKind < 5.5 ? 0.9 : crKind < 6.5 ? 0.3 : crKind < 7.5 ? 0.5 : 0.36;
  roughnessFactor = mix(roughnessFactor + (1.0 - crH) * 0.2 * crNear, 0.25, uWet * 0.7);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  {
    // bump from the relief (Mikkelsen's surface gradient)
    vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition), r1 = cross(dpy, normal), r2 = cross(normal, dpx);
    float det = dot(dpx, r1), amp = (crScaly ? 0.0024 * min(1.0, 0.2 + uGrain) : crKind > 7.5 ? 0.0011 : crKind > 6.5 ? 0.0004 : crKind > 1.5 && crKind < 2.5 ? 0.0013 : 0.0026 * uGrain) * crNear * uCrScale;
    // (stepping to the next pixel along the skin itself: the screen's own differences come in blocks of two, and grooves turn into stairs)
    vec2 dH = vec2(dFdx(crH), dFdy(crH));
    if ((crKind < 3.5 || crKind > 7.5) && amp > 0.0) {
      float f;
      dH = vec2(crShape(vRest + crPx, crKind, vVane + crWx, crPx, crPy, crRun, f), crShape(vRest + crPy, crKind, vVane + crWy, crPx, crPy, crRun, f)) - crFlat;
    }
    vec3 g = sign(det) * (dH.x * r1 + dH.y * r2) * amp;
    normal = normalize(abs(det) * normal - g);
  }`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  // light glowing through thin skin at the edges
  if (crKind > 6.5 && crKind < 7.5) ${IRIS}
  if (crKind > 7.5 || (crKind > 3.5 && crKind < 4.5)) totalEmissiveRadiance += diffuseColor.rgb * crLight * (crKind > 7.5 ? 0.22 : 0.07); // light finds its way into an open mouth
  if (crKind < 0.5) totalEmissiveRadiance += diffuseColor.rgb * vec3(0.55, 0.16, 0.10) * pow(max(0.0, 1.0 - abs(dot(normal, normalize(vViewPosition)))), 2.5) * 0.4 * crLight;`)
      .replace('varying vec3 vMade;', 'varying vec3 vMade;\nuniform float uCrScale;\nuniform float uRings;\nuniform float uTeeth[4];\nuniform float uGrain;\nuniform float uWarm;\nuniform float uIris;\nuniform float crLight;').replace('#include <lights_fragment_end>', WARM);
    sh.uniforms.uCrScale = shared.uCrScale;
    sh.uniforms.uGrain = shared.uGrain;
    sh.uniforms.uWarm = shared.uWarm;
    sh.uniforms.uIris = shared.uIris;
    sh.uniforms.uRings = shared.uRings;
    sh.uniforms.uTeeth = shared.uTeeth;
    sh.uniforms.crLight = shared.crLight;
  });
}

const shared = {
  /** World units per model unit, so relief keeps its depth as the pet grows. */
  uCrScale: { value: 1 },
  uGrain: { value: 1 },
  /** How golden the shade is, 0..1 (a chick's down). */
  uWarm: { value: 0 },
  /** How green and violet dark feathers turn in the light. */
  uIris: { value: 1 },
  /** How thin the coloured edge of a round feather is, 0..1. */
  uTrim: { value: 0 },
  /** How closely a horn is ringed. */
  uRings: { value: 1 },
  /** The row of teeth: how wide and how deep its arch is, where its middle lies, and the angle from one to the next. */
  uTeeth: { value: [1, 1, 0, 1] },
  /** Daylight, 0..1, for the light that glows through skin and fuzz. */
  crLight: { value: 1 },
  /** Coat length in model units, and strand density. */
  uCoat: { value: 0.03 },
  uStrand: { value: 150 },
  uCurl: { value: 0 },
  uLock: { value: 0 },
  uClump: { value: 0 },
  uRoot: { value: 0.62 },
  /** The way the pet leans into its movement: hair trails behind. */
  uDrag: { value: new Vector3() },
};

/** Shells of hair: each layer keeps only the strands long enough to reach it. */
function furMaterial(): MeshStandardMaterial {
  return extendShader(worldMat(new MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0, alphaToCoverage: true })), 'creature-fur', (sh) => {
    Object.assign(sh.uniforms, creatureUniforms, shared);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `${VERT}
attribute float shell;
attribute vec4 laid;
varying float vShell;
varying vec3 vComb;
varying vec3 vFlow;
varying vec3 vOut;
uniform float uCoat;
uniform float uCurl;
uniform float uTime;
uniform vec3 uDrag;`).replace('#include <begin_vertex>', `#include <begin_vertex>
  vRest = laid.xyz;
  vMade = made;
  vShell = shell;
  float hair = uCoat * made.y;
  // stand up from the root, then lie over the way it is combed (wool stands in curls); tips sway a little
  float lie = length(comb);
  vec3 sway = vec3(sin(uTime * 1.7 + position.y * 9.0), 0.0, cos(uTime * 1.3 + position.x * 11.0)) * 0.10 + uDrag;
  vec3 tip = normalize(normal * mix(1.0, 0.62, lie) * (0.35 + 0.65 * smoothstep(0.0, 0.4, made.y)) + (comb - normal * dot(comb, normal)) * (0.35 + shell) * 1.1 * (1.0 - 0.7 * uCurl * smoothstep(0.2, 0.4, made.y)) + sway * shell * shell);
  transformed += tip * hair * shell;
  float lc = cos(laid.w), ls = sin(laid.w);
  vOut = laid.xyz + vec3(lc * tip.x - ls * tip.y, ls * tip.x + lc * tip.y, tip.z) * hair * shell;
  vFlow = comb;
  vComb = normalize(normalMatrix * tip);`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vRest;
varying vec3 vMade;
varying float vShell;
varying vec3 vComb;
varying vec3 vFlow;
varying vec3 vOut;
uniform float uLock;
uniform float uWarm;
uniform float uStrand;
uniform float uCurl;
uniform float uNature;
uniform float uWet;
uniform float crLight;
${HASH}`).replace('#include <color_fragment>', `#include <color_fragment>
  float crTip = vShell;
  vec3 crLean = vec3(0.0);
  float dens = smoothstep(0.02, 0.15, vMade.y);
  {
    // where fur gives way to skin it thins out hair by hair, instead of ending at an edge
    float crShort = 1.0 - smoothstep(0.14, 0.42, vMade.y);
    if (dens < 0.02) discard;
    // locks: hair gathers into tufts, each with its own length, tone and pointed tip
    float wool = uCurl * step(0.24, vMade.y);
    // (a lamb's fleece is all round curls; a grown sheep's hangs in wavy locks)
    vec3 wv = vOut;
    float wave = wv.y * 300.0 + crNoise(vRest * 22.0) * 9.0;
    wv.xz += vec2(sin(wave), cos(wave * 0.83 + 1.0)) * 0.0016 * uLock;
    vec3 lp = mix(vRest, wv, wool) * mix(vec3(1.0, 0.42, 0.8), vec3(1.0, 1.0 - 0.6 * uLock, 1.0), wool) * uStrand * mix(0.2, 0.25, uCurl), li = floor(lp - 0.5);
    float ld = 9.0;
    vec4 lh = vec4(0.5);
    for (int i = 0; i < 8; i++) {
      vec3 c = li + vec3(i & 1, (i >> 1) & 1, (i >> 2) & 1);
      vec4 h = crHash(c + 7.0);
      vec3 o = c + 0.15 + h.xyz * 0.7 - lp;
      float d = dot(o, o);
      if (d < ld) { ld = d; lh = h; crLean = -o; }
    }
    ld = sqrt(ld);
    float full = mix((0.72 + 0.28 * lh.w) * (1.0 - 0.38 * smoothstep(0.2, 0.95, ld)), (0.72 + 0.28 * lh.w) * (1.0 - 0.42 * smoothstep(0.3, 1.0, ld)), wool);
    full = mix(full, 0.96 + 0.04 * lh.w, crShort);
    float px = length(fwidth(vRest)), crFar = smoothstep(0.004, 0.011, px);
    float crCalm = smoothstep(0.0022, 0.006, px) * (1.0 - wool); // from further off the locks close up into one coat
    full = mix(full, 0.86 + 0.06 * lh.w, crCalm * 0.85);
    crLean *= (1.0 - 0.8 * crCalm) * (1.0 - 0.85 * crShort);
    // strands (seen from the side they broaden, or the gaps between layers would show): fine ones, finer still where the coat is short
    float fine = uStrand * mix(mix(1.7, 2.4, crShort), 0.62, wool), fw = px * fine, graze = 1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition)));
    vec3 q = vRest * fine, fc = floor(q - 0.5);
    float blur = max(smoothstep(0.7, 1.7, fw), wool), id = 0.5 + (crNoise(vRest * vec3(260.0, 60.0, 260.0)) - 0.5) * 0.5 * (1.0 - crFar), cov = 0.0;
    // each hair is a thin blade lying the way it is combed, not a round dot: narrow across, long along
    vec3 flow = vFlow / max(length(vFlow), 0.001);
    float slim = (1.0 - wool) * smoothstep(0.1, 0.4, length(vFlow)) * mix(1.0, 1.7, crShort) * (1.0 - smoothstep(0.25, 0.75, graze));
    if (blur < 0.99) for (int i = 0; i < 8; i++) {
      vec3 c = fc + vec3(i & 1, (i >> 1) & 1, (i >> 2) & 1);
      vec4 h = crHash(c);
      for (int j = 0; j < 2; j++) {
        if (fract(h.y * 7.31 + h.z) < dens) {
          vec3 d = q - c - 0.2 - h.xyz * 0.6, across = d - flow * dot(d, flow);
          float len = full * (0.58 + 0.42 * h.w), rad = 0.66 * mix(0.45, 1.0, dens) * (1.0 + 0.7 * graze * graze) * sqrt(max(0.0, 1.0 - vShell / len));
          float k = clamp((rad - length(d + across * slim)) / max(fw * 0.8 * (1.0 + slim), 0.04) + 0.5, 0.0, 1.0);
          if (k > cov) { cov = k; id = mix(id, h.x, 1.0 - blur); }
        }
        h = fract(h.yzwx * 13.7 + 0.31);
      }
    }
    // a curl wound into the face of every lock, spun from fine fibres
    // (wound either way, tight or loose, so no two are the same stamp)
    float turn = (lh.z > 0.5 ? 1.0 : -1.0) * atan(crLean.y, crLean.x + crLean.z), wind = 11.0 + 13.0 * fract(lh.y * 5.3);
    float fibre = sin(ld * 34.0 + turn * 3.0 + (crNoise(vOut * 170.0) - 0.5) * 9.0 + lh.x * 6.28) * (1.0 - smoothstep(0.7, 2.0, fwidth(ld) * 34.0));
    if (wool > 0.0) id = mix(id, 0.5 + 0.24 * fibre + (mix((0.08 + 0.2 * lh.z) * sin(ld * wind + lh.x * 6.28 + turn + (crNoise(vOut * 120.0) - 0.5) * 3.0), 0.16 * sin(wave * 2.0 + lh.x * 6.28 + (crLean.x + crLean.z) * 4.0), uLock) + 0.5 * (crNoise(vOut * 170.0) - 0.5) + 0.45 * (crNoise(vOut * 480.0) - 0.5)) * (1.0 - crFar), wool);
    float mass = clamp((full * 0.86 * dens - vShell) / max(fwidth(full) * 0.7, 0.03) + 0.5, 0.0, 1.0);
    // fleece is a crowd of round tufts, packed solid beneath and standing clear of each other at the top
    float tuft = mix(1.25, 0.34 + 0.24 * lh.w, smoothstep(0.25, 1.0, vShell)) * smoothstep(0.0, 0.5, dens) * mix(1.0, smoothstep(0.24, 0.50, vMade.y), smoothstep(0.05, 0.35, vShell)) + 0.06 * graze * graze + ((crNoise(vOut * 420.0) - 0.5) * 0.3 + (crNoise(vOut * 900.0) - 0.5) * 0.75 * vShell + fibre * 0.1 * vShell) * (1.0 - crFar) - ld;
    mass = mix(mass, clamp(tuft / max(fwidth(ld) * 0.8, 0.05) + 0.5, 0.0, 1.0), wool);
    cov = mix(cov, mass, blur);
    if (cov < 0.06) discard;
    diffuseColor.a = cov;
    ${NATURE}
    float shade = mix(0.55, 1.0, vMade.x), deep = clamp(vShell / max(0.2, full), 0.0, 1.0);
    // dark at the roots, light at the tips, each strand and lock its own tone
    float tone = mix(mix(0.58, 0.62, wool), mix(1.38, 1.14, wool), mix(mix(deep * deep, 0.62, crShort), 1.0 - smoothstep(0.15, 0.95, ld), wool)) * mix(0.72 + 0.56 * id, 0.72 + 0.56 * id, wool) * mix(mix(0.88, 0.97, crShort) + mix(0.24, 0.06, crShort) * lh.y, 0.93 + 0.14 * lh.y, wool);
    diffuseColor.rgb *= shade * mix(1.0, tone, 0.25 + 0.75 * dens);
  }`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  // light catches the round of each lock
  normal = normalize(mix(normal, vComb, 0.3) + (viewMatrix * vec4(crLean, 0.0)).xyz * (0.2 + 0.42 * uCurl * step(0.24, vMade.y)) * dens);`).replace('#include <lights_fragment_end>', `${WARM}
#if NUM_DIR_LIGHTS > 0
  {
    // hair shines in bands across its length
    vec3 H = normalize(directionalLights[0].direction + normalize(vViewPosition));
    float th = dot(vComb, H), band = pow(max(0.0, 1.0 - th * th), 18.0);
    reflectedLight.directDiffuse *= 1.0 + band * vec3(0.75, 0.68, 0.58) * vShell;
  }
#endif`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  // the soft halo of lit hair round the outline
  totalEmissiveRadiance += (diffuseColor.rgb * 0.8 + 0.06) * pow(max(0.0, 1.0 - abs(dot(normal, normalize(vViewPosition)))), 3.0) * crTip * mix(0.75, 0.1, smoothstep(0.12, 0.5, dot(diffuseColor.rgb, vec3(0.33)))) * crLight;`);
  });
}

/** Eyes with depth: a wet ball, an iris with fibres and a dark rim, a pupil, and a glint that follows the sun. */
function eyeMaterial(E: Rig['eyes']): MeshStandardMaterial {
  const m = worldMat(new MeshStandardMaterial({ color: E.white, roughness: 0.12, metalness: 0 }));
  const u = { uIris: { value: new Color(E.iris) }, uIris2: { value: new Color(E.iris2) }, uSize: { value: E.scale }, uBar: { value: E.bar ?? 0 }, uPupil: eyeState.uPupil };
  return extendShader(m, 'creature-eye', (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vEye;').replace('#include <begin_vertex>', '#include <begin_vertex>\n  vEye = normalize(position);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vEye;\nuniform vec3 uIris;\nuniform vec3 uIris2;\nuniform float uSize;\nuniform float uBar;\nuniform float uPupil;')
      .replace('#include <color_fragment>', `#include <color_fragment>
  {
    vec3 e = normalize(vEye);
    float r = acos(clamp(e.z, -1.0, 1.0)) / uSize, a = atan(e.y, e.x), w = fwidth(r) + 0.01;
    float fib = 0.5 + 0.5 * sin(a * 23.0 + sin(a * 7.0) * 2.0);
    vec3 iris = mix(uIris2, uIris, smoothstep(0.35, 0.95, r + fib * 0.22));
    iris *= 0.75 + 0.6 * smoothstep(0.1, -0.7, e.y / uSize); // light pools at the bottom of the iris
    iris = mix(iris, vec3(0.02, 0.012, 0.008), smoothstep(0.80, 1.0, r));
    float pr = length(vec2(e.x * mix(1.0, 0.68, uBar), e.y * mix(1.0, 1.75, uBar))) / uSize; // a sheep's pupil is a soft bar
    iris = mix(iris, vec3(0.008, 0.006, 0.006), 1.0 - smoothstep(uPupil - w, uPupil + w, pr));
    diffuseColor.rgb = mix(iris, diffuseColor.rgb * mix(vec3(0.75, 0.55, 0.45), vec3(1.0), smoothstep(2.4, 1.1, r)), smoothstep(1.0 - w, 1.0 + w, r));
    diffuseColor.rgb *= 0.55 + 0.45 * smoothstep(0.75, -0.15, e.y); // the upper lid's shadow
  }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  {
    vec3 e = normalize(vEye);
    float g = smoothstep(0.17, 0.10, distance(e.xy, vec2(-0.20, 0.26) * (0.6 + uSize * 0.7))) * step(0.0, e.z);
    totalEmissiveRadiance += vec3(1.0, 0.97, 0.9) * g * 0.95;
  }`);
  });
}

/**
 * An eyelid: half a shell over the ball, thick at its rim where it rolls over to meet the eye, and spreading
 * where it runs back under the skin of the face, so there is no ditch between them.
 */
function lidGeo(r: number, up: boolean): BufferGeometry {
  const rings = [[0, 0.985], [0.0, 1.03], [0.035, 1.055], [0.09, 1.066], [0.16, 1.060], [0.27, 1.050], [0.42, 1.052], [0.6, 1.062], [0.8, 1.078], [1.05, 1.10], [1.3, 1.12], [Math.PI / 2, 1.13]] as const;
  const n = 32, P: number[] = [], I: number[] = [], g = new BufferGeometry(), f = up ? 1 : -1;
  for (const [h, k] of rings) for (let i = 0; i <= n; i++) {
    // it spreads towards the corners of the eye too
    const a = (i / n) * Math.PI * 2, x = Math.cos(a) * Math.cos(h), wide = Math.max(0, Math.abs(x) - 0.55) / 0.45, s = Math.max(k, k < 1 ? k : 1.04 + 0.11 * wide * wide) * r;
    P.push(x * s, f * Math.sin(h) * s, Math.sin(a) * Math.cos(h) * s);
  }
  for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < n; i++) {
    const q = j * (n + 1) + i, w = q + n + 1;
    I.push(...(up ? [q, w, q + 1, q + 1, w, w + 1] : [q, q + 1, w, q + 1, w + 1, w]));
  }
  g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3));
  g.setIndex(I);
  g.computeVertexNormals();
  return g;
}

/** Eyelids: thin folded skin of the face's own colour, damp and dark along the rim. */
function lidMaterial(color: string, r: number, grain: number): MeshStandardMaterial {
  return extendShader(worldMat(new MeshStandardMaterial({ color, roughness: 0.6 })), 'creature-lid', (sh) => {
    sh.uniforms.uLid = { value: new Vector2(r, grain) };
    sh.uniforms.uCrScale = shared.uCrScale;
    sh.uniforms.uWarm = shared.uWarm;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLid;').replace('#include <begin_vertex>', '#include <begin_vertex>\n  vLid = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vLid;
uniform vec2 uLid;
uniform float uCrScale;
uniform float uWarm;
${HASH}
/** How deep the folds are here, 0..1: they follow the rim, and one deep one marks where the lid tucks in. */
float ldFold(vec3 q) {
  float h = abs(q.y) + (crNoise(q * 2.3) - 0.5) * 0.05 - q.x * q.x * 0.14;
  float f = h * 7.0 + crNoise(q * 2.6) * 1.6, fine = 1.0 - smoothstep(0.0, 0.30, abs(fract(f) - 0.5));
  float deep = (q.y > 0.0 ? 1.0 : 0.35) * min(1.0, 0.15 + uLid.y * 0.6); // hardly there in the young, or under the eye
  return 0.8 * max(fine * smoothstep(0.14, 0.4, h) * smoothstep(0.35, 0.8, crNoise(q * vec3(3.0, 5.0, 3.0) + 7.0)) * min(0.6, max(0.0, uLid.y - 0.2) * 0.55), (1.0 - smoothstep(0.0, 0.07, abs(h - 0.46))) * 0.8 * deep * smoothstep(1.0, 0.6, abs(q.x)));
}
float ldRelief(vec3 q) { return crNoise(q * vec3(9.0, 26.0, 9.0)) * 0.10 * uLid.y - ldFold(q); }`).replace('#include <color_fragment>', `#include <color_fragment>
  vec3 ldQ = vLid / uLid.x;
  float ldRim = 1.0 - smoothstep(0.05, 0.13, abs(ldQ.y));
  {
    float fold = ldFold(ldQ), n = crNoise(ldQ * 3.1), fine = crNoise(ldQ * vec3(9.0, 26.0, 9.0));
    diffuseColor.rgb *= (0.88 + 0.24 * n) * (0.94 + 0.12 * fine) * mix(vec3(1.0), vec3(0.42, 0.34, 0.36), fold * 0.75);
    // the rim: a dark line of lashes over a wet pink edge
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.20, 0.14, 0.14), ldRim);
  }`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, 0.25, ldRim);').replace('#include <lights_fragment_end>', WARM).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  {
    vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition), r1 = cross(dpy, normal), r2 = cross(normal, dpx);
    float det = dot(dpx, r1), h0 = ldRelief(ldQ), near = 1.0 - smoothstep(0.05, 0.16, length(fwidth(ldQ)));
    normal = normalize(abs(det) * normal - sign(det) * ((ldRelief(ldQ + dFdx(ldQ)) - h0) * r1 + (ldRelief(ldQ + dFdy(ldQ)) - h0) * r2) * uLid.x * uCrScale * 0.035 * near);
  }`);
  });
}

export const eyeState = { uPupil: { value: 0.46 } };

/** Triangles that cast shadows as creatures do, furred and feathered: drawn once behind the loading screen, so that the shaders are there when a creature is chosen. */
export function shadowStub(): Group {
  const g = new BufferGeometry(), out = new Group();
  for (const [k, item] of [['position', 3], ['normal', 3], ['color', 3], ['skinWeight', 4]] as const) g.setAttribute(k, new BufferAttribute(new Float32Array(3 * item), item));
  g.setAttribute('skinIndex', new BufferAttribute(new Uint8Array(12), 4));
  for (const plume of [false, true]) {
    const m = new SkinnedMesh(g, new MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: plume ? DoubleSide : FrontSide, alphaToCoverage: plume })), b = new Bone();
    m.add(b);
    m.bind(new Skeleton([b]), new Matrix4());
    m.frustumCulled = false;
    m.castShadow = true;
    m.customDepthMaterial = bent(new MeshDepthMaterial());
    out.add(m);
  }
  return out;
}

/**
 * One creature: a skinned, sculpted body with a coat of hair, living eyes and lids, on a
 * skeleton the animator (creature-anim.ts) poses.
 */
export class Creature {
  readonly root = new Group();
  readonly bone: Record<string, Bone> = {};
  readonly rest: Record<string, Vector3> = {};
  readonly rig: Rig;
  readonly eyes: Mesh[] = [];
  /** Upper and lower lids: [left upper, left lower, right upper, right lower]. */
  readonly lids: Mesh[] = [];
  /** The skin itself, for measuring. */
  readonly skin: SkinnedMesh;
  private fur: SkinnedMesh | null = null;
  private locks: SkinnedMesh | null = null;
  private layers: number;
  private mats: Material[] = [];
  /** What its feeding and its work do to the resting body. */
  readonly clay: Build;

  private constructor(name: string, buf: ArrayBuffer, layers: number) {
    const rig = (this.rig = RIGS[name]!);
    this.layers = layers;
    this.clay = new Build(rig.bones, PAUNCH[name]);
    const [nv, ni, cv, ci] = new Uint32Array(buf, 0, 4) as unknown as [number, number, number, number];
    const [skin, at] = unpack(buf, 16, nv, ni), bones: Bone[] = [];
    rig.bones.forEach(([n, p, x, y, z], i) => {
      const b = new Bone();
      this.bone[n] = b;
      this.rest[n] = new Vector3(x, y, z);
      bones.push(b);
      if (p >= 0) {
        const q = rig.bones[p]!;
        b.position.set(x - q[2], y - q[3], z - q[4]);
        bones[p]!.add(b);
      } else {
        b.position.set(x, y, z);
        this.root.add(b);
      }
      void i;
    });
    this.root.updateMatrixWorld(true);
    const sk = new Skeleton(bones), depth = bent(new MeshDepthMaterial());
    const add = (g: BufferGeometry, m: MeshStandardMaterial) => {
      const o = new SkinnedMesh(g, m);
      o.bind(sk, new Matrix4());
      o.frustumCulled = false;
      o.receiveShadow = true;
      this.mats.push(m);
      this.root.add(o);
      return o;
    };
    const body = this.skin = add(skin, skinMaterial(!!rig.plume));
    body.castShadow = true;
    body.customDepthMaterial = depth;
    if (layers && ci) {
      const [coat] = unpack(buf, at, cv, ci), g = new InstancedBufferGeometry();
      for (const k of Object.keys(coat.attributes)) g.setAttribute(k, coat.getAttribute(k));
      g.setAttribute('laid', laid(coat, rig));
      g.setIndex(coat.index);
      g.setAttribute('shell', new InstancedBufferAttribute(Float32Array.from({ length: layers }, (_, i) => (i + 1) / layers), 1));
      g.instanceCount = layers;
      this.fur = add(g, furMaterial());
    }
    const locks = unpackLocks(buf, unpack(buf, at, cv, ci)[1], !!rig.plume);
    if (locks) {
      this.locks = add(locks, lockMaterial({ ...creatureUniforms, ...shared }, NATURE, !!rig.plume));
    }
    // eyes and lids
    const E = rig.eyes, H = this.rest.head!, em = eyeMaterial(E), lm = rig.lid.map((c) => lidMaterial(c, E.r, rig.grain ?? 0.6));
    this.mats.push(em, ...lm);
    const ball = new SphereGeometry(E.r, 28, 20), up = lidGeo(E.r, true), low = lidGeo(E.r * 0.988, false);
    for (const s of [1, -1]) {
      const at3 = new Vector3(E.at[0]! * s, E.at[1]!, E.at[2]!).sub(H);
      const e = new Mesh(ball, em);
      e.position.copy(at3);
      this.eyes.push(e);
      const pair = [new Mesh(up, lm[s > 0 ? 0 : 2]!), new Mesh(low, lm[s > 0 ? 1 : 3]!)];
      for (const l of pair) {
        l.position.copy(at3);
        l.rotation.order = 'YXZ';
      }
      this.lids.push(...pair);
      for (const o of [e, ...pair]) {
        o.frustumCulled = false;
        o.receiveShadow = true;
        this.bone.head!.add(o);
      }
    }
  }

  /** Load a creature's file and build it. */
  static async load(kind: PetKind, stage: number, layers: number): Promise<Creature | null> {
    const name = `${kind}${stage}`, url = FILES[`../assets/creatures/${name}.bin`];
    if (!url || !RIGS[name]) return null;
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${name}: ${r.status}`);
    const c = new Creature(name, await r.arrayBuffer(), layers);
    // (a breath between each, so that growing up doesn't hold the game up)
    for (const [g, points] of [[c.skin.geometry], [c.fur?.geometry], [c.locks?.geometry, ['lk0', 'lk1', 'lk2', 'lk3']]] as [BufferGeometry | undefined, string[]?][]) {
      if (!g) continue;
      for (const _ of c.clay.knead(g, points, g === c.fur?.geometry && !!c.rig.curl && !c.rig.plume)) await new Promise((f) => setTimeout(f, _ ?? 0));
    }
    return c;
  }

  /** Give it the body its feeding and its work have earned it (each -1 to 1), arms and all. */
  shape(fat: number, brawn: number): void {
    this.clay.set(fat, brawn);
    for (const s of ['L', 'R']) this.bone['arm' + s]!.position.copy(this.rest['arm' + s]!).sub(this.rest['clav' + s]!).add(new Vector3(...this.clay.joint('arm' + s)));
  }

  /** For the test rack: all of it, only its skin, or a ghost of its skin (to see the skeleton through). */
  show(look: 'all' | 'skin' | 'ghost'): void {
    if (this.fur) this.fur.visible = look === 'all';
    if (this.locks) this.locks.visible = look === 'all';
    const m = this.skin.material as MeshStandardMaterial, ghost = look === 'ghost';
    m.transparent = ghost;
    m.opacity = ghost ? 0.3 : 1;
    m.depthWrite = !ghost;
    m.needsUpdate = true;
  }

  /** Before drawing: how big it is, how lit the day is, and fewer layers of hair when it's small on screen. */
  dress(scale: number, day: number, camDist: number, drag: Vector3, eye: Vector3): void {
    this.worn = [scale, day, camDist, drag, eye];
    shared.uCrScale.value = scale;
    shared.uGrain.value = this.rig.grain ?? 1;
    shared.uWarm.value = this.rig.warm ?? 0;
    shared.uIris.value = this.rig.iris ?? 1;
    shared.uTrim.value = this.rig.trim ?? 0;
    shared.uRings.value = this.rig.rings ?? 1;
    if (this.rig.teeth) shared.uTeeth.value = this.rig.teeth;
    shared.crLight.value = 0.12 + 0.88 * day;
    shared.uCoat.value = this.rig.coat;
    shared.uStrand.value = 190 * this.rig.strand;
    shared.uCurl.value = this.rig.curl ?? 0;
    shared.uLock.value = this.rig.lock ?? 0;
    shared.uClump.value = this.rig.clump ?? 0;
    shared.uRoot.value = this.rig.root ?? 0.62;
    shared.uDrag.value.copy(drag);
    if (this.locks) {
      const g = this.locks.geometry as InstancedBufferGeometry, all = g.userData.locks as number, k = Math.max(0.22, Math.min(1, (scale * 11) / Math.max(1, camDist)));
      g.instanceCount = Math.round(all * k);
      lockDetail(g, camDist < scale * 5 ? 0 : camDist < scale * 16 ? 1 : 2);
      lockUniforms.uFat.value = 1 / Math.sqrt(k);
      this.root.worldToLocal(lockUniforms.uEye.value.copy(eye));
    }
    if (this.fur) (this.fur.geometry as InstancedBufferGeometry).instanceCount = Math.max(4, Math.min(this.layers, Math.round((this.layers * scale * 9) / Math.max(1, camDist))));
  }

  private worn: Parameters<Creature['dress']> | null = null;
  /** All creatures share their settings: with several on stage at once, each must put its own back just before it's drawn. */
  shareStage(): void {
    const mine = () => {
      if (this.worn) this.dress(...this.worn);
    };
    this.root.traverse((o) => (o.onBeforeRender = mine));
  }

  dispose(): void {
    this.root.removeFromParent();
    this.root.traverse((o) => (o as Mesh).geometry?.dispose());
    for (const m of this.mats) m.dispose();
  }
}
