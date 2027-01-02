/**
 * The villagers' bodies on the graphics card: skinned from a texture of poses, painted from textures up
 * close and from their vertices further off, each in their own skin, hair, clothes and tribe's dye.
 * The models are made by scripts/creatures/folk.py (people.py, wardrobe.py, tresses.py, gear.py).
 */
import {
  BufferAttribute, BufferGeometry, Color, DataTexture, DataUtils, FloatType, InstancedBufferAttribute, InstancedMesh, LinearMipmapLinearFilter, MeshDepthMaterial, MeshLambertMaterial, NearestFilter,
  DoubleSide, FrontSide, RGBAFormat, SRGBColorSpace, Texture, UnsignedByteType, Vector3, Vector4, type Matrix4, type Scene, type WebGLProgramParametersWithUniforms,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bent } from './bend';
import { shadowOnly } from './casters';
import { bakeAll, rowWidth, type Baked, type BakedId } from './folk-bake';
import type { Mover } from './folk-clips';
import { Rig, type FolkBone, type HandShape } from './folk-rig';
import { extendShader, glows, worldMat } from './materials';
import { TORCHLIGHT } from './torches';

export const BODIES = ['man', 'woman', 'elder', 'granny', 'child'] as const;
export const MAN = 0, WOMAN = 1, ELDER = 2, GRANNY = 3, CHILD = 4;
/** How each body moves (folk-clips.ts). */
export const MOVERS: Mover[] = [{ v: 1, kid: 0, old: 0, fem: 0 }, { v: 1, kid: 0, old: 0, fem: 1 }, { v: 1, kid: 0, old: 0.6, fem: 0 }, { v: 1, kid: 0, old: 0.5, fem: 0.6 }, { v: 1, kid: 1, old: 0, fem: 0.3 }];

/** What someone may or may not have on: one bit each (`folk.py` has the same list). */
export const PART = { outfitA: 2, outfitB: 4, hairA: 8, hairB: 16, beard: 32, wrap: 64, trinket: 128 } as const;

interface RigFile { bones: FolkBone[]; hand: HandShape; back: number[]; head: [number, number, number, number]; eyes: [number, number, number, number][]; morph: number }
const RIGS = import.meta.glob<RigFile>('../assets/folk/*.rig.json', { import: 'default', eager: true });
const BINS = import.meta.glob<string>('../assets/folk/*.bin', { query: '?url', import: 'default', eager: true });
const SKIN = import.meta.glob<string>('../assets/folk/*.webp', { query: '?url', import: 'default', eager: true });

const c = (l: string[]) => l.map((s) => new Color(s));
export const SKINS = c(['#dfa57d', '#b97b50', '#e9ba95', '#8d5a3a', '#cb9064', '#6d4329']);
export const HAIRS = c(['#33211a', '#74421f', '#211d22', '#a56c33', '#523020', '#e0dad0', '#a19c98']);
/** The older villagers' hair and beards. */
export const GREYS = [5, 6];
/** Sashes: undyed for most, a colour of its own for each trade. */
export const SASHES = c(['#9a7044', '#e2b84f', '#5fa046', '#3fb0aa', '#ea8338', '#f4eedc', '#c25638', '#ffe9a8']);

const COMMON = /* glsl */ `
attribute vec4 skinB;
attribute vec4 skinW;
attribute vec4 made;
attribute vec4 tone;
attribute vec4 aAnim;
attribute vec4 aLook;
uniform sampler2D uBones, uLive;
/** One texel of someone's pose: worked out this frame (rows below zero), or between two of the baked ones. */
vec4 folkTexel(int x, float row) {
  if (row < 0.0) return texelFetch(uLive, ivec2(x, int(-row) - 1), 0);
  float f = floor(row);
  int at = x + BODYCOL;
  return mix(texelFetch(uBones, ivec2(at, int(f)), 0), texelFetch(uBones, ivec2(at, int(f) + 1), 0), row - f);
}
vec4 folkLine(int x) {
  vec4 t = folkTexel(x, aAnim.x);
  return aAnim.z < 0.999 ? mix(folkTexel(x, aAnim.y), t, aAnim.z) : t;
}
mat4 folkM;
void folkPose() {
  vec4 x = vec4(0.0), y = vec4(0.0), z = vec4(0.0);
  for (int i = 0; i < BONESPER; i++) {
    float w = skinW[i];
    if (w < 0.004) continue;
    #ifdef GEAR
      int b = (aLook.x > 63.5 ? CHESTBONE : int(skinB[i] + 0.5)) * 3;
    #else
      int b = int(skinB[i] + 0.5) * 3;
    #endif
    x += folkLine(b) * w; y += folkLine(b + 1) * w; z += folkLine(b + 2) * w;
  }
  #if BONESPER < 4
    float all = skinW.x + skinW.y;
    x /= all; y /= all; z /= all;
  #endif
  folkM = mat4(vec4(x.x, y.x, z.x, 0.0), vec4(x.y, y.y, z.y, 0.0), vec4(x.z, y.z, z.z, 0.0), vec4(x.w, y.w, z.w, 1.0));
}
#ifdef GEAR
  uniform vec4 uAnchor[20];
  // hats sit on the head, tools in the fist, timber on the shoulder: each made about its own place, moved to this body's
  // (a tool not in use is tucked into the belt behind and lies against the back)
  uniform vec4 uBack[10];
  uniform float uLow[TOOLS];
  vec3 folkSlung(vec3 p) {
    if (aLook.x < 63.5) return p;
    vec3 up = uBack[(int(aLook.y + 0.5) & 7) * 2 + 1].xyz, out_ = normalize(up * up.z - vec3(0.0, 0.0, 1.0));
    return out_ * p.x + up * p.y + cross(out_, up) * p.z;
  }
  vec3 folkRest() {
    int who = int(aLook.y + 0.5) & 7;
    vec3 at = position * SCALE;
    if (aLook.x < 63.5) { vec4 a = uAnchor[who * 4 + int(made.y + 0.5)]; return at * a.w + a.xyz; }
    at.y -= uLow[int(mod(aLook.x + 0.5, 64.0))] + 0.045;
    return folkSlung(at) * uAnchor[who * 4 + 1].w + uBack[who * 2].xyz;
  }
  bool folkHidden() { return abs(made.z - mod(aLook.x + 0.01, 64.0)) > 0.5; }
#else
  vec3 folkSlung(vec3 p) { return p; }
  uniform vec4 uHead;
  #ifdef FACED
    uniform sampler2D uMorph;
    uniform vec3 uMorphs;
  #endif
  bool folkHidden() { return made.y > 0.5 && ((int(aLook.x + 0.5) >> int(made.y + 0.5)) & 1) == 0; }
  vec3 folkRest() {
    vec3 p = position * SCALE;
    #ifdef FACED
      // the face: blink, smile, jaw, brows, frown
      if (gl_VertexID < int(uMorphs.x)) {
        vec4 f = folkLine(FACEAT), g = folkLine(FACEAT + 1);
        float w[5] = float[5](f.x, f.y, f.z, f.w, g.x);
        ivec2 at = ivec2(gl_VertexID % 256, gl_VertexID / 256);
        for (int i = 0; i < 5; i++) if (abs(w[i]) > 0.004) p += (texelFetch(uMorph, at + ivec2(0, i * int(uMorphs.z)), 0).xyz * 255.0 - 128.0) / 127.0 * (uMorphs.y * w[i]);
      }
    #endif
    // hair is pressed flat under a hat
    float hat = floor(aLook.w / 8.0 + 0.01);
    if (hat > 0.5 && abs(made.x - 3.0) < 0.5 && made.y > 2.5 && made.y < 4.5) {
      vec3 q = (p - uHead.xyz) / uHead.w;
      if (hat < 1.5) {
        q.xz *= mix(1.0, 0.80, smoothstep(0.08, 0.42, q.y)) * mix(1.0, 0.72, smoothstep(0.42, 0.66, q.y));
        q.y = min(q.y, 0.75 + 0.3 * max(0.0, q.y - 0.75));
      } else q.xz *= 1.0 - 0.225 * exp(-pow(abs(q.y - 0.52 - 0.10 * q.z) / 0.17, 2.0)); // only a band: drawn in under it
      p = uHead.xyz + q * uHead.w;
    }
    // ... and a child's own headband is off while it wears something else there (drawn away inside the head)
    if (hat > 0.5 && abs(made.x - 2.0) < 0.5 && abs(made.y - 3.0) < 0.5 && p.y > uHead.y - 0.7 * uHead.w) p = mix(uHead.xyz, p, 0.5);
    return p;
  }
#endif`;

interface Shared {
  uBones: { value: DataTexture };
  uLive: { value: DataTexture };
  uAnchor: { value: Vector4[] };
  /** Where a tool at rest is tucked into each body's belt, and which way it runs; and how far down each tool's handle reaches. */
  uBack: { value: Vector4[] };
  uLow: { value: number[] };
  width: number;
  rigs: RigFile[];
}
/** A body's pictures, and close up the shapes its face can make. */
interface Painted { map: Texture; bump: Texture; morph?: DataTexture; morphs?: { x: number; y: number; z: number } }
/** Strands of hair and the finer relief only at `near` and `mid`. */
type Lod = 'near' | 'mid' | 'far';

function rigged(sh: WebGLProgramParametersWithUniforms, S: Shared, body: number, lod: Lod, gear: boolean, paint?: Painted): void {
  const r = S.rigs[body]!;
  Object.assign(sh.uniforms, { uBones: S.uBones, uLive: S.uLive, uAnchor: S.uAnchor, uBack: S.uBack, uLow: S.uLow, uCol: { value: body * S.width }, uHead: { value: new Vector4(...r.head) } });
  if (paint?.morph) Object.assign(sh.uniforms, { uMorph: { value: paint.morph }, uMorphs: { value: paint.morphs } });
  const defs = `#define BODYCOL ${gear ? `((int(aLook.y + 0.5) & 7) * ${S.width})` : 'uCol'}\n#define FACEAT ${S.width - 2}\n#define BONESPER ${gear ? 1 : lod === 'far' ? 2 : 4}\n#define SCALE ${(32767 / 24000).toFixed(7)}\n${gear ? `#define GEAR\n#define TOOLS ${GEAR.length}\n#define CHESTBONE ${r.bones.findIndex((b) => b[0] === 'chest')}\n` : ''}${paint ? '#define NEAR\n' : ''}${paint?.morph ? '#define FACED\n' : ''}${lod !== 'far' && !gear ? '#define STRANDS\n' : ''}uniform int uCol;`;
  sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${defs}\n${COMMON}\n//FOLK`);
}

/** Skin, cloth, hair, leather and eyes in one material. */
function folkMaterial(S: Shared, body: number, lod: Lod, gear = false, paint?: Painted): MeshLambertMaterial {
  const strands = lod !== 'far' && !gear;
  return extendShader(glows(worldMat(new MeshLambertMaterial({ side: strands ? DoubleSide : FrontSide, alphaToCoverage: strands }))), `folk-${gear ? 'gear' : lod}${paint ? '-painted' : ''}`, (sh) => {
    rigged(sh, S, body, lod, gear, paint);
    Object.assign(sh.uniforms, { uSkin: { value: SKINS }, uHair: { value: HAIRS }, uSash: { value: SASHES } });
    if (!gear) sh.uniforms.uTorch = TORCHLIGHT;
    if (!gear) sh.uniforms.uEyes = { value: S.rigs[body]!.eyes.map((e) => new Vector4(...e)) };
    if (paint) Object.assign(sh.uniforms, { uMap: { value: paint.map }, uBump: { value: paint.bump } });
    sh.vertexShader = sh.vertexShader.replace('//FOLK', `
uniform vec3 uSkin[${SKINS.length}], uHair[${HAIRS.length}], uSash[${SASHES.length}];
flat varying float vKind;
varying vec4 vTone;
varying vec3 vOwn;
#ifndef GEAR
  varying vec3 vCloth;
  flat varying vec2 vWorn;
  varying vec3 vWar;
  varying float vTorch;
  uniform vec4 uEyes[2];
#endif
#if defined(STRANDS) || defined(NEAR)
  centroid varying vec2 vAt;
#endif
#ifdef NEAR
  varying vec3 vEye;
  flat varying vec2 vGaze;
#endif`)
      .replace('#include <color_vertex>', `
  vKind = made.x;
  int kind = int(made.x + 0.5);
  vOwn = kind == 1 ? uSkin[int(aLook.y + 0.5)] : kind == 2 ? instanceColor.rgb : kind == 3 ? uHair[int(aLook.z + 0.5)] : kind == 4 ? uSash[int(mod(aLook.w + 0.01, 8.0))] : vec3(1.0);
  #ifdef GEAR
    if (kind == 1) vOwn = uSkin[int(aLook.y + 0.5) >> 3];
  #endif
  #ifndef GEAR
    // cloth dyed dark with soot is smudged with it, and cloth the sun has bleached is stained with earth (see \`dress\` in faces.ts)
    float strong = max(instanceColor.r, max(instanceColor.g, instanceColor.b)), pale = min(instanceColor.r, min(instanceColor.g, instanceColor.b)) / max(strong, 0.001);
    float soot = 1.0 - smoothstep(0.17, 0.30, strong);
    vWorn = kind == 2 ? vec2(soot, smoothstep(0.28, 0.45, pale) * (1.0 - soot)) : vec2(0.0);
    vCloth = position * SCALE + vec3(aLook.z * 2.7, aLook.y * 1.9, aLook.z);
    // where this is from the line of the eyes, in eyes' breadths: across, up, and how far out it has been painted
    vWar = vec3(position.x * SCALE / uEyes[0].w, (position.y * SCALE - uEyes[0].y) / uEyes[0].w, step(0.5, fract(aLook.w)) * step(0.5, made.x) * step(made.x, 1.5) * smoothstep(-5.5, -4.0, (position.z * SCALE - uEyes[0].z) / uEyes[0].w));
    // a torch held up in the right hand, before the face: how much of it falls here (near enough, whatever the pose)
    vec3 flame = vec3(-0.30, 1.22, 0.42) * uEyes[0].y - position * SCALE;
    float away = length(flame);
    vTorch = step(0.2, mod(aLook.w, 0.5)) * max(0.0, 0.2 + 0.8 * dot(normalize(normal), flame / away)) / (1.0 + pow(away / (0.55 * uEyes[0].y), 2.0));
  #endif
  vTone = tone;
  #if defined(STRANDS) || defined(NEAR)
    vAt = uv;
  #endif
  #ifdef NEAR
    vec4 eye = uEyes[position.x > 0.0 ? 0 : 1];
    vEye = (position * SCALE - eye.xyz) / eye.w;
    vec4 g = folkLine(FACEAT + 1);
    vGaze = g.yz;
  #endif`)
      .replace('#include <beginnormal_vertex>', 'folkPose();\nvec3 objectNormal = mat3(folkM) * folkSlung(normal);')
      .replace('#include <begin_vertex>', 'vec3 transformed = (folkM * vec4(folkRest(), 1.0)).xyz;\n  if (folkHidden()) transformed = vec3(0.0, -90.0, 0.0);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
${paint ? '#define NEAR' : ''}
${strands ? '#define STRANDS' : ''}
flat varying float vKind;
varying vec4 vTone;
varying vec3 vOwn;
${gear ? '' : 'varying vec3 vCloth;\nflat varying vec2 vWorn;\nvarying vec3 vWar;\nvarying float vTorch;\nuniform float uTorch;'}
#if defined(STRANDS) || defined(NEAR)
  centroid varying vec2 vAt;
#endif
#ifdef STRANDS
  float hairHash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  /** A lock cut into n strands, each ending at its own length and thinning to a point: how solid it is here, and the strand's own number. */
  vec2 hairStrands(float n, float own, float edge, float point) {
    float at = vAt.y, x = vAt.x * n + (sin(at * 4.0 + own) * 0.5 + sin(at * 11.0 + own * 1.7) * 0.14) * at * n / 5.0, i = floor(x), fw = fwidth(x);
    float h = hairHash(vec2(i + 31.0, own + n)), u = clamp(at / (mix(0.66, 1.0, h) * edge), 0.0, 1.0);
    float w = 0.56 * sqrt(max(0.0, 1.0 - pow(u, point))) * smoothstep(-0.02, 0.05 + 0.08 * h, at - 0.045 * hairHash(vec2(i + 7.0, own))), d = abs(x - i - 0.5), e = max(fw, 0.04);
    return vec2(min(1.0, clamp((w - d) / e + 0.5, 0.0, 1.0) + clamp((w - 1.0 + d) / e + 0.5, 0.0, 1.0)), hairHash(vec2(i + 3.0, own + n)));
  }
  vec3 hairWay = vec3(0.0);
  float hairOwn = 0.5;
#endif
#ifdef NEAR
  uniform sampler2D uMap, uBump;
  varying vec3 vEye;
  flat varying vec2 vGaze;
#endif`)
      .replace('#include <color_fragment>', `
  float folkHair = step(2.5, vKind) * step(vKind, 3.5), folkSkin = step(0.5, vKind) * step(vKind, 1.5);
  #ifdef NEAR
    vec4 folkTone = texture2D(uMap, vAt);
    #ifndef STRANDS
      if (folkHair > 0.5) folkTone = vec4(pow(max(vTone.rgb, 0.0), vec3(2.2)), vTone.a);
    #endif
  #else
    vec4 folkTone = vec4(pow(max(vTone.rgb, 0.0), vec3(2.2)), vTone.a);
  #endif
  #ifdef STRANDS
  {
    // hair: a few broad strands, and from close by each of those is many fine ones
    float own = floor(vTone.g * 255.0 + 0.5), edge = 1.0 - pow(abs(vAt.x * 2.0 - 1.0), 3.0) * 0.4, px = fwidth(vAt.x) * 14.0;
    vec2 broad = hairStrands(5.0, own, edge, 2.6), fine = hairStrands(15.0, own, edge, 6.0);
    float near = 1.0 - smoothstep(0.35, 0.9, px), solid = step(vTone.b, 0.5);
    float a = mix(broad.x, max(fine.x, broad.x * 0.3), near), h = mix(broad.y, broad.y * 0.4 + fine.y * 0.6, near);
    a = mix(a, clamp(1.3 - pow(max(0.0, vAt.y / edge), 2.0) * 1.1, 0.0, 1.0), smoothstep(1.5, 4.0, px));
    if (folkHair > 0.5) {
      diffuseColor.a = max(a, solid);
      if (diffuseColor.a < 0.06) discard;
      hairOwn = mix(h, 0.5, solid);
      // darker at the roots and in between, lighter towards the ends, no two strands alike
      folkTone = vec4(vec3(pow(max(vTone.r, 0.0), 2.2)) * mix(0.62, (0.77 + 0.24 * h) * mix(0.74, 1.12, smoothstep(0.0, 0.65, vAt.y)), 1.0 - solid), 1.0);
    }
  }
  #endif
  // the paint is kept at four fifths, to leave room for the lightest cloth
  diffuseColor.rgb = folkTone.rgb * 1.634 * mix(vec3(1.0), vOwn, folkTone.a);
${gear ? '' : `  if (vWorn.x + vWorn.y > 0.01) {
    vec3 q = vCloth * 9.0 + sin(vCloth.yzx * 21.0) * 0.45;
    float blot = sin(q.x + 1.7 * sin(q.y)) * sin(q.y * 1.3 + sin(q.z * 1.1)) + 0.45 * sin(q.z * 2.9 + q.y * 2.3) * sin(q.x * 3.1 - q.y) + 0.25 * sin(q.y * 7.1) * sin(q.x * 6.7 + q.z * 5.3);
    blot = smoothstep(0.12, 0.42, blot);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.30, 0.27, 0.26), blot * vWorn.x * 0.8);
    diffuseColor.rgb = mix(diffuseColor.rgb, dot(diffuseColor.rgb, vec3(0.33)) * vec3(1.18, 0.92, 0.60), blot * vWorn.y * 0.34);
  }
  if (vWar.z > 0.01) {
    // a band dragged across with two fingers: uneven at its edges, thin where the bone is, and a stroke of it down each cheek
    float smear = 0.16 * sin(vWar.x * 5.0) + 0.10 * sin(vWar.x * 13.0 + 1.0), band = smoothstep(1.55, 1.30, abs(vWar.y + 0.05 + smear * 0.6)), run = smoothstep(0.09, -0.05, abs(abs(vWar.x) - 2.5 + 0.06 * vWar.y + 0.05 * sin(vWar.y * 4.0)) - 0.24 - 0.05 * vWar.y) * step(vWar.y, 0.0);
    float thin = 0.84 + 0.05 * sin(vWar.y * 15.0 + 3.0 * sin(vWar.x * 1.7)) + 0.09 * sin(vWar.x * 3.1 + vWar.y * 2.0) * sin(vWar.y * 4.3 - vWar.x);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.33, 0.022, 0.018) * (0.55 + 0.6 * folkTone.g), max(band, run) * thin * vWar.z);
  }`}
  #ifdef NEAR
    if (vKind > 4.5) {
      vec3 d = normalize(vEye), look = normalize(vec3(sin(vGaze.x) * cos(vGaze.y), sin(vGaze.y), cos(vGaze.x) * cos(vGaze.y)));
      float a = acos(clamp(dot(d, look), -1.0, 1.0)), aa = fwidth(a) + 1e-3, iris = 1.0 - smoothstep(0.68 - aa, 0.68 + aa, a), hole = 1.0 - smoothstep(0.36 - aa, 0.36 + aa, a);
      vec3 rel = d - look * dot(d, look);
      float ray = 0.85 + 0.3 * sin(atan(rel.y, rel.x) * 17.0) * smoothstep(0.2, 0.45, a);
      vec3 warm = mix(vec3(0.20, 0.095, 0.035), vec3(0.10, 0.045, 0.02), step(0.5, fract(vOwn.r * 7.0)));
      vec3 eye = vec3(0.74, 0.69, 0.63) * mix(vec3(1.0), vec3(1.0, 0.78, 0.72), smoothstep(0.75, 1.15, a));
      vec3 lens = warm * ray * (1.0 + 1.3 * smoothstep(0.2, -0.6, rel.y / 0.6)) * (1.0 - 0.75 * smoothstep(0.5, 0.68, a));
      eye = mix(eye, lens, iris);
      eye = mix(eye, vec3(0.006), hole);
      diffuseColor.rgb = eye * (folkTone.r * 1.634);
    }
  #endif`)
      .replace('#include <normal_fragment_maps>', `
  #ifdef STRANDS
    vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition);
    vec2 s0 = dFdx(vAt), s1 = dFdy(vAt);
    vec3 q1p = cross(q1, normal), q0p = cross(normal, q0);
    vec3 T = q1p * s0.x + q0p * s1.x, B = q1p * s0.y + q0p * s1.y;
    if (folkHair > 0.5) {
      // which way the strand runs; its light is worked out below. Hair is lit by the way it lies on the head, on both its faces
      hairWay = B / max(length(B), 1e-6) * step(0.5, vTone.b);
      normal *= faceDirection;
    }
  #endif
  #if defined(NEAR) && defined(STRANDS)
    vec4 b = texture2D(uBump, vAt);
    if (vKind < 4.5 && folkHair < 0.5) {
      vec2 t = vec2(b.g, b.a) * 2.0 - 1.0;
      float det = max(dot(T, T), dot(B, B));
      normal = normalize(det == 0.0 ? normal : (T * t.x + B * t.y) * inversesqrt(det) * faceDirection + normal * sqrt(max(0.05, 1.0 - dot(t, t))));
    }
  #endif`)
      .replace('#include <opaque_fragment>', `
  {
    vec3 eyeWay = normalize(vViewPosition);
    #if NUM_DIR_LIGHTS > 0
      // a sheen on hair and skin, a wet glint in the eye
      vec3 sun = directionalLights[0].direction, halfway = normalize(sun + eyeWay);
      float lit = max(0.0, dot(normal, sun)), shine = max(0.0, dot(normal, halfway));
      outgoingLight += reflectedLight.directDiffuse * folkSkin * 0.22 * pow(shine, 22.0);
      #ifdef STRANDS
        if (folkHair > 0.5) {
          // two bands of light across the strands: a pale one, and one in the hair's own colour a little further down
          float lift = (hairOwn - 0.5) * 0.35, b1 = dot(normalize(hairWay + normal * (0.10 + lift)), halfway), b2 = dot(normalize(hairWay + normal * (lift - 0.16)), halfway), has = dot(hairWay, hairWay);
          vec3 light = reflectedLight.directDiffuse / max(diffuseColor.rgb, vec3(0.02));
          outgoingLight += has * light * (0.035 * pow(max(0.0, 1.0 - b1 * b1), 60.0) + diffuseColor.rgb * 0.75 * pow(max(0.0, 1.0 - b2 * b2), 14.0)) * smoothstep(-0.1, 0.5, dot(normal, sun));
        }
      #else
        outgoingLight += reflectedLight.directDiffuse * folkHair * 0.5 * pow(shine, 14.0);
      #endif
      // light through skin: the shadow's edge glows warm
      outgoingLight += folkSkin * diffuseColor.rgb * vec3(0.34, 0.10, 0.04) * directionalLights[0].color * 0.2 * smoothstep(-0.35, 0.1, dot(normal, sun)) * (1.0 - smoothstep(0.05, 0.5, lit));
    #endif
    ${gear ? '' : 'outgoingLight += diffuseColor.rgb * vec3(1.5, 0.62, 0.22) * max(vTorch, 0.0) * uTorch;'}
    #ifdef NEAR
      if (vKind > 4.5) outgoingLight += vec3(0.85) * smoothstep(0.978, 0.988, dot(normal, normalize(vec3(-0.34, 0.42, 0.84)))) + 0.10 * smoothstep(0.93, 0.98, dot(normal, normalize(vec3(0.40, -0.30, 0.86))));
    #endif
    #if NUM_HEMI_LIGHTS > 0
      // the sky catches their edges, hair most of all, so they stand out from the grass
      float edge = pow(max(0.0, 1.0 - abs(dot(normal, eyeWay))), 2.5) * (0.45 + 0.55 * dot(normal, hemisphereLights[0].direction));
      outgoingLight += hemisphereLights[0].skyColor * edge * (folkHair > 0.5 ? 0.02 + 0.6 * diffuseColor.rgb : 0.02 + 0.45 * diffuseColor.rgb);
    #endif
  }
#include <opaque_fragment>`);
  });
}

function folkDepth(S: Shared, body: number, gear = false): MeshDepthMaterial {
  return extendShader(bent(new MeshDepthMaterial()), gear ? 'folkgeardepth' : 'folkdepth', (sh) => {
    rigged(sh, S, body, 'far', gear);
    sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', 'folkPose();\n  vec3 transformed = (folkM * vec4(folkRest(), 1.0)).xyz;\n  if (folkHidden()) transformed = vec3(0.0, -90.0, 0.0);');
  });
}

interface Model { levels: BufferGeometry[]; morph: DataTexture; morphs: { x: number; y: number; z: number } }

/** Read one file: its levels of detail and the face's shapes (see `pack` in folk.py). `id` numbers a piece of gear, `bones` the bone each of its places is tied to. */
function unpack(buf: ArrayBuffer, scale = 0, id = 0, bones?: number[]): Model {
  const D = new DataView(buf), levels: BufferGeometry[] = [];
  let at = 4;
  for (let l = D.getUint32(0, true); l > 0; l--) {
    const nv = D.getUint32(at, true), ni = D.getUint32(at + 4, true), mapped = D.getUint32(at + 8, true), g = new BufferGeometry();
    at += 12;
    const pos = new Int16Array(buf, at, nv * 4), made = new Uint8Array(nv * 4);
    for (let i = 0; i < nv; i++) {
      made[i * 4] = pos[i * 4 + 3]! & 7;
      made[i * 4 + 1] = pos[i * 4 + 3]! >> 3;
      made[i * 4 + 2] = id;
    }
    g.setAttribute('position', new BufferAttribute(pos, 4, true));
    g.setAttribute('normal', new BufferAttribute(new Int8Array(buf, at + nv * 8, nv * 4), 4, true));
    g.setAttribute('tone', new BufferAttribute(new Uint8Array(buf, at + nv * 12, nv * 4), 4, true));
    g.setAttribute('skinB', new BufferAttribute(new Uint8Array(buf, at + nv * 16, nv * 4), 4));
    g.setAttribute('skinW', new BufferAttribute(new Uint8Array(buf, at + nv * 20, nv * 4), 4, true));
    g.setAttribute('made', new BufferAttribute(made, 4));
    if (bones) for (let i = 0; i < nv; i++) (g.attributes.skinB as BufferAttribute).setX(i, bones[made[i * 4 + 1]!]!);
    at += nv * 24;
    if (mapped) {
      g.setAttribute('uv', new BufferAttribute(new Uint16Array(buf, at, nv * 2), 2, true));
      at += nv * 4;
    }
    g.setIndex(new BufferAttribute(new Uint16Array(buf, at, ni), 1));
    at += (ni + (ni % 2)) * 2;
    levels.push(g);
  }
  const k = D.getUint32(at, true), shapes = D.getUint32(at + 4, true), h = Math.max(1, Math.ceil(k / 256)), px = new Uint8Array(256 * h * Math.max(1, shapes) * 4).fill(128), from = new Uint8Array(buf, at + 8, k * shapes * 4);
  for (let i = 0; i < k; i++) for (let s = 0; s < shapes; s++) for (let j = 0; j < 4; j++) px[(s * h * 256 + i) * 4 + j] = from[(i * shapes + s) * 4 + j]!;
  const morph = new DataTexture(px, 256, h * Math.max(1, shapes), RGBAFormat, UnsignedByteType);
  morph.needsUpdate = true;
  return { levels, morph, morphs: { x: k, y: scale, z: h } };
}

/** The baby in its mother's arms lies against her breast; lifted, the same model sits up between her hands, its face to you, in a shawl as pale as it was woven (in her own blue it read as a hat). */
function held(buf: ArrayBuffer): ArrayBuffer {
  const out = buf.slice(0), D = new DataView(out);
  let at = 4;
  for (let l = D.getUint32(0, true); l > 0; l--) {
    const nv = D.getUint32(at, true), ni = D.getUint32(at + 4, true), mapped = D.getUint32(at + 8, true), pos = new Int16Array(out, at + 12, nv * 4), nor = new Int8Array(out, at + 12 + nv * 8, nv * 4), tone = new Uint8Array(out, at + 12 + nv * 12, nv * 4), r = Math.SQRT1_2;
    // (its head lies towards +x, its face up and out)
    const sit = (A: Int16Array | Int8Array, i: number, x: number, y: number, z: number, k: number) => {
      const a = A[i]! - x, b = A[i + 1]! - y, c = A[i + 2]! - z;
      A[i] = Math.round((c - b) * r * k);
      A[i + 1] = Math.round(a * k);
      A[i + 2] = Math.round((b + c) * r * k);
    };
    for (let i = 0; i < nv; i++) {
      sit(pos, i * 4, 0.05 * 24000, -0.012 * 24000, 0.135 * 24000, 1.12);
      sit(nor, i * 4, 0, 0, 0, 1);
      if ((pos[i * 4 + 3]! & 7) === 2) tone[i * 4 + 3] = tone[i * 4 + 3]! * 0.12;
      pos[i * 4 + 3] = (pos[i * 4 + 3]! & 7) | 8; // (held, not worn on the breast)
    }
    at += 12 + nv * 24 + (mapped ? nv * 4 : 0) + (ni + (ni % 2)) * 2;
  }
  return out;
}

/** A picture whose see-through channel carries a number of its own, so it mustn't be multiplied in. */
async function picture(name: string, colour: boolean): Promise<Texture> {
  const blob = await (await fetch(SKIN[`../assets/folk/${name}.webp`]!)).blob(), t = new Texture(await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }));
  t.flipY = false;
  if (colour) t.colorSpace = SRGBColorSpace;
  t.minFilter = LinearMipmapLinearFilter;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/**
 * One model drawn many times, each with its own pose, look and colours. With a `depth` material it
 * only casts shadows (the simpler bodies cast for everyone near, whatever they're drawn with).
 */
export class Crowd {
  readonly mesh: InstancedMesh;
  private anim: InstancedBufferAttribute;
  private look: InstancedBufferAttribute;
  private n = 0;
  private live = 0;
  /** Which shadow maps their shadows fall in, as bits (casters.ts). */
  private slices = 0;
  private falls = 0;

  constructor(scene: Scene, base: BufferGeometry, mat: MeshLambertMaterial, readonly cap: number, depth?: MeshDepthMaterial) {
    const geo = new BufferGeometry(); // the model's own arrays, shared between crowds
    for (const [k, a] of Object.entries(base.attributes)) geo.setAttribute(k, a);
    geo.setIndex(base.index);
    geo.setAttribute('aAnim', (this.anim = new InstancedBufferAttribute(new Float32Array(cap * 4), 4)));
    geo.setAttribute('aLook', (this.look = new InstancedBufferAttribute(new Float32Array(cap * 4), 4)));
    const m = (this.mesh = new InstancedMesh(geo, mat, cap));
    m.instanceColor = new InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
    m.frustumCulled = false;
    m.receiveShadow = !depth;
    m.visible = false;
    m.count = 0;
    if (depth) {
      m.castShadow = true;
      m.customDepthMaterial = depth;
      shadowOnly(m, (s) => ((this.falls >> s) & 1) * this.live);
    }
    scene.add(m);
  }

  get full(): boolean {
    return this.n >= this.cap;
  }

  add(at: Matrix4, f: Look, x: number, y: number, slices = 0): void {
    if (this.full) return;
    this.slices |= slices;
    const i = this.n++;
    at.toArray(this.mesh.instanceMatrix.array, i * 16);
    this.anim.setXYZW(i, f.rowA, f.rowB, f.mix, f.seed);
    this.look.setXYZW(i, x, y, f.hair, f.sash + 8 * f.hat + (f.war ? 0.5 : 0) + (f.torch ? 0.25 : 0));
    f.dye.toArray(this.mesh.instanceColor!.array, i * 3);
  }

  flush(): void {
    const m = this.mesh;
    m.visible = this.n > 0; // an empty instanced mesh still costs a draw call
    m.count = this.live = this.n;
    this.falls = this.slices;
    this.slices = 0;
    if (this.n) for (const a of [m.instanceMatrix, m.instanceColor!, this.anim, this.look]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.n * a.itemSize);
      a.needsUpdate = true;
    }
    this.n = 0;
  }
}

/** How one villager looks and moves this frame. */
export interface Look {
  body: number;
  /** Rows of the pose texture for the pose now and the one it's leaving, and how far between; below zero, a live row. */
  rowA: number;
  rowB: number;
  mix: number;
  seed: number;
  /** What they have on (PART bits). */
  parts: number;
  skin: number;
  hair: number;
  sash: number;
  dye: Color;
  /** Whether a hat presses the hair down (1), or a band draws it in (2). */
  hat: number;
  /** A band of red paint across the eyes: out on a raid. */
  war?: boolean;
  /** A burning torch in their own fist, which lights them. */
  torch?: boolean;
  /** Indices into GEAR: hat, tool, load, bundle. */
  gear: number[];
}

/** Things worn on the head, held or carried (scripts/creatures/gear.py), and where each belongs. */
export const GEAR = ['strawhat', 'cap', 'reedhat', 'headband', 'headdress', 'hoe', 'axe', 'rod', 'mallet', 'staff', 'planks', 'baby', 'basket', 'sheaf', 'sickle', 'crown', 'torch', 'pole', 'laden', 'lifted'] as const;
export const gearId = (g: (typeof GEAR)[number]): number => GEAR.indexOf(g);
/** Added to a tool's number while it is slung across the back. */
export const SLUNG = 64;

/** How many villagers can be worked out afresh each frame. */
export const LIVE = 64;

/** Everything needed to draw the tribe: bodies at four levels of detail, their gear, and their movements. */
export class Folk {
  private body: Crowd[][];
  private cast: Crowd[];
  /** Close up every piece of gear is its own model, in two levels of detail; further off they share one. */
  private gearNear: Crowd[][] = [];
  private gearFar: Crowd | null = null;
  private gearCast: Crowd | null = null;
  /** Crowns of flowers from afar: half a tribe may wear one, and in the shared model each would cost as much as all the tools together. They throw no shadow of their own. */
  private crownFar: Crowd | null = null;
  readonly rigs: Rig[];
  readonly heads: Vector4[];
  readonly baked: Baked;
  private live: DataTexture;
  private rows: Float32Array;
  readonly width: number;

  /** `caps`: how many can be drawn at each level of detail, finest first. */
  static async load(scene: Scene, caps: number[], shadows: boolean): Promise<Folk> {
    const get = async (n: string) => (await fetch(BINS[`../assets/folk/${n}.bin`]!)).arrayBuffer();
    const rigs = BODIES.map((b) => RIGS[`../assets/folk/${b}.rig.json`]!);
    const [bodies, gear, maps, bumps, fars] = await Promise.all([
      Promise.all(BODIES.map(get)), Promise.all(GEAR.map((g) => get(g === 'lifted' ? 'baby' : g))), Promise.all(BODIES.map((b) => picture(b, true))), Promise.all(BODIES.map((b) => picture(b + '-n', false))), Promise.all(BODIES.map((b) => picture(b + '-far', true))),
    ]);
    return new Folk(scene, rigs, bodies.map((b, i) => unpack(b, rigs[i]!.morph)), gear.map((b, i) => unpack(i === gearId('lifted') ? held(b) : b, 0, i, ['head', 'tool', 'clavR', 'chest'].map((n) => (n === 'tool' ? rigs[0]!.bones.length : rigs[0]!.bones.findIndex((q) => q[0] === n))))), maps, bumps, fars, caps, shadows);
  }

  private constructor(scene: Scene, files: RigFile[], bodies: Model[], gear: Model[], maps: Texture[], bumps: Texture[], fars: Texture[], caps: number[], shadows: boolean) {
    this.rigs = files.map((r) => new Rig(r.bones, r.hand));
    this.heads = files.map((r) => new Vector4(...r.head));
    this.width = rowWidth(this.rigs[0]!);
    this.baked = bakeAll(this.rigs, MOVERS);
    this.rows = new Float32Array(this.width * LIVE * 4);
    this.live = new DataTexture(this.rows, this.width, LIVE, RGBAFormat, FloatType);
    this.live.minFilter = this.live.magFilter = NearestFilter;
    const S: Shared = {
      uBones: { value: this.baked.map }, uLive: { value: this.live }, width: this.width, rigs: files,
      // hats: the skull; tools: the fist's own frame; loads: the right shoulder; bundles: the breastbone
      uAnchor: { value: files.flatMap((r) => { const at = (n: string) => r.bones.find((b) => b[0] === n)!, k = at('hips')[3] / 0.509, [x, y, z, s] = r.head, a = at('armR'), h = at('chest'); return [new Vector4(x, y, z, 2 * s), new Vector4(0, 0, 0, k), new Vector4(a[2], a[3], a[4], k), new Vector4(h[2], h[3], h[4], k)]; }) },
      uBack: { value: files.flatMap((r) => [new Vector4(...r.back.slice(0, 3)), new Vector4(...r.back.slice(3))]) },
      uLow: { value: gear.map((g) => { const p = g.levels[0]!.getAttribute('position'); let y = 9; for (let i = 0; i < p.count; i++) y = Math.min(y, p.getY(i) * (32767 / 24000)); return y; }) },
    };
    this.body = caps.map((cap, l) => (cap ? BODIES.map((_, i) => {
      const paint: Painted | undefined = l > 2 ? undefined : { map: (l > 1 ? fars : maps)[i]!, bump: bumps[i]!, ...(l ? {} : { morph: bodies[i]!.morph, morphs: bodies[i]!.morphs }) };
      return new Crowd(scene, bodies[i]!.levels[l]!, folkMaterial(S, i, l === 0 ? 'near' : l === 1 ? 'mid' : 'far', false, paint), cap);
    }) : []));
    const near = caps[0]! + caps[1]!;
    this.cast = shadows ? BODIES.map((_, i) => new Crowd(scene, bodies[i]!.levels[2]!, folkMaterial(S, i, 'far'), near, folkDepth(S, i))) : [];
    if (!gear.length) return;
    const mat = folkMaterial(S, 0, 'near', true), crown = gearId('crown'), far = mergeGeometries(gear.filter((_, i) => i !== crown).map((g) => g.levels[2]!));
    const own = (l: number, cap: number) => gear.map((g) => new Crowd(scene, g.levels[l]!, mat, cap + 24));
    this.gearNear = caps[0] ? [own(0, caps[0]!), own(1, caps[1]!)] : [[], [], own(1, caps[2]!)]; // the low tier starts at the third body
    this.gearFar = new Crowd(scene, far, mat, 600);
    this.crownFar = new Crowd(scene, gear[crown]!.levels[2]!, mat, caps[2]! + caps[3]!);
    this.gearCast = shadows ? new Crowd(scene, far, mat, near * 2, folkDepth(S, 0, true)) : null;
  }

  row(clip: BakedId, u: number): number {
    return this.baked.row(clip, u);
  }

  /** Where a point `up` along the tool in somebody's fist is, in their own frame (model units), as `row` has them. */
  tip(body: number, row: number, up: number, out: Vector3): Vector3 {
    const n = this.rigs[body]!.n, y = (up * this.rigs[body]!.hip) / 0.509;
    const from = (row < 0 ? (-1 - row) * this.width : Math.round(row) * this.width * this.rigs.length + body * this.width) * 4 + n * 12;
    const at = (k: number): number => (row < 0 ? this.rows[from + k]! : DataUtils.fromHalfFloat((this.baked.map.image.data as unknown as Uint16Array)[from + k]!));
    return out.set(at(1) * y + at(3), at(5) * y + at(7), at(9) * y + at(11));
  }

  /** The numbers of live row `i`, to be written by folk-live.ts; its row to draw with is −1 − i. */
  slot(i: number): Float32Array {
    return this.rows.subarray(i * this.width * 4, (i + 1) * this.width * 4);
  }

  /** Draw one villager, if they are in view, and their shadow in the shadow maps it falls in. Level 0 is the finest; if that crowd is full the next one takes them. */
  add(at: Matrix4, f: Look, level: number, seen = true, slices = 7): void {
    const last = this.body.length - 1;
    while (level < last && (!this.body[level]!.length || this.body[level]![f.body]!.full)) level++;
    if (seen) this.body[level]![f.body]!.add(at, f, f.parts, f.skin);
    const casts = level < 2 && slices > 0;
    if (casts) this.cast[f.body]?.add(at, f, f.parts, f.skin, slices);
    const who = f.body + 8 * f.skin;
    for (const g of f.gear) {
      const crown = g === gearId('crown');
      if (seen) (this.gearNear[level]?.[g % SLUNG] ?? (crown ? this.crownFar : this.gearFar))?.add(at, f, g, who);
      if (casts && !crown) this.gearCast?.add(at, f, g, who, slices);
    }
  }

  flush(): void {
    this.live.needsUpdate = true;
    for (const c of [...this.body.flat(), ...this.cast, ...this.gearNear.flat()]) c.flush();
    this.gearFar?.flush();
    this.crownFar?.flush();
    this.gearCast?.flush();
  }
}
