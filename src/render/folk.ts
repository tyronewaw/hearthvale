import {
  BufferAttribute, BufferGeometry, Color, InstancedBufferAttribute, InstancedMesh, MeshDepthMaterial, MeshLambertMaterial, SRGBColorSpace, Vector2, Vector3, Vector4,
  type Matrix4, type Scene, type WebGLProgramParametersWithUniforms,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import rigFile from '../assets/folk/rig.json';
import { bent } from './bend';
import { bake, strideOf, type ClipId, type FolkBone } from './folk-anim';
import { groundUniforms } from './ground';
import { extendShader, worldMat } from './materials';

/** The four bodies, and the trades' hats and tools (scripts/creatures/folk.py). */
export const BODIES = ['man', 'woman', 'elder', 'child'] as const;
export const TRADES = ['farmer', 'forester', 'fisher', 'builder', 'priest', 'planks'] as const;
const RIGS = rigFile as unknown as Record<string, { bones: FolkBone[]; head: number[] }>;
const FILES = import.meta.glob<string>('../assets/folk/*.bin', { query: '?url', import: 'default', eager: true });
const LINEAR = Float32Array.from({ length: 256 }, (_, i) => new Color().setRGB(i / 255, 0, 0, SRGBColorSpace).r);

const c = (l: string[]) => l.map((s) => new Color(s));
export const SKINS = c(['#d8a07a', '#b57c52', '#ecc3a0', '#8f5c3c', '#c78d62', '#744a30']);
export const HAIRS = c(['#2b1c16', '#6b3c20', '#1c1a22', '#93602f', '#4a2c1c', '#b9b2a8']);
/** The older villagers' hair and beards. */
export const GREY = 5;
/** Sashes: undyed for most, a colour of its own for each trade. */
export const SASHES = c(['#8a6238', '#d9b25a', '#5b9a44', '#46a8a4', '#e2843c', '#f2eee2', '#b8563c']);

const PLANKS = TRADES.indexOf('planks');
type Xyz = [number, number, number];
/** Ways of walking (their pace follows the ground covered). */
export type Gait = 'walk' | 'haul' | 'tote' | 'staff';

/** Read one file: its three levels of detail (see `pack` in folk.py). `look` renumbers the two looks. */
function unpack(buf: ArrayBuffer, look?: number, hem = true): BufferGeometry[] {
  const D = new DataView(buf), out: BufferGeometry[] = [];
  let at = 4;
  for (let l = D.getUint32(0, true); l > 0; l--) {
    const nv = D.getUint32(at, true), ni = D.getUint32(at + 4, true), g = new BufferGeometry();
    at += 8;
    const pw = new Int16Array(buf, at, nv * 4), n4 = new Int8Array(buf, at + nv * 8, nv * 4), c4 = new Uint8Array(buf, at + nv * 12, nv * 4), b4 = new Uint8Array(buf, at + nv * 16, nv * 4);
    at += nv * 20;
    const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), C = new Float32Array(nv * 3), R = new Float32Array(nv * 4), T = new Float32Array(nv * 2);
    for (let i = 0; i < nv; i++) {
      const tint = n4[i * 4 + 3]!;
      for (let k = 0; k < 3; k++) {
        P[i * 3 + k] = pw[i * 4 + k]! / 16384;
        N[i * 3 + k] = n4[i * 4 + k]! / 127;
        // dyed cloth carries its height above the hem instead of a colour
        C[i * 3 + k] = tint === 2 && hem ? c4[i * 4 + k]! / 255 : LINEAR[c4[i * 4 + k]!]!;
      }
      R.set([b4[i * 4]!, b4[i * 4 + 1]!, pw[i * 4 + 3]! / 16384, look ?? b4[i * 4 + 2]!], i * 4);
      T.set([tint, c4[i * 4 + 3]! / 255], i * 2);
    }
    g.setAttribute('position', new BufferAttribute(P, 3));
    g.setAttribute('normal', new BufferAttribute(N, 3));
    g.setAttribute('color', new BufferAttribute(C, 3));
    g.setAttribute('rig', new BufferAttribute(R, 4));
    g.setAttribute('made', new BufferAttribute(T, 2));
    g.setIndex(new BufferAttribute(new Uint16Array(buf, at, ni), 1));
    at += (ni + (ni % 2)) * 2;
    out.push(g);
  }
  return out;
}

/** Bones, two poses blended, hidden looks folded away. `hat` moves a man's gear onto the other bodies. */
const RIGGED = /* glsl */ `
attribute vec4 rig;
attribute vec2 made;
attribute vec4 aAnim;
attribute vec4 aLook;
uniform sampler2D uBones;
mat4 folkBone(float b) {
  vec3 u = (vec3(0.5, 1.5, 2.5) + b * 3.0) / BONEW;
  vec4 x = mix(texture2D(uBones, vec2(u.x, aAnim.y)), texture2D(uBones, vec2(u.x, aAnim.x)), aAnim.z);
  vec4 y = mix(texture2D(uBones, vec2(u.y, aAnim.y)), texture2D(uBones, vec2(u.y, aAnim.x)), aAnim.z);
  vec4 z = mix(texture2D(uBones, vec2(u.z, aAnim.y)), texture2D(uBones, vec2(u.z, aAnim.x)), aAnim.z);
  return mat4(vec4(x.x, y.x, z.x, 0.0), vec4(x.y, y.y, z.y, 0.0), vec4(x.z, y.z, z.z, 0.0), vec4(x.w, y.w, z.w, 1.0));
}
mat4 folkPose() { return folkBone(rig.x) * rig.z + folkBone(rig.y) * (1.0 - rig.z); }
bool folkHidden() { return rig.w > 0.5 && abs(rig.w - aLook.x) > 0.5; }
#ifdef GEAR
uniform vec3 uShift[12];
vec3 folkRest() { return position + uShift[int(aLook.y) * 3 + (rig.x < 1.5 ? 0 : rig.x < 2.5 ? 1 : 2)]; }
#else
uniform vec4 uHead;
vec3 folkRest() {
  vec3 p = position;
  float thigh = rig.x > 8.5 && rig.x < 10.5 ? rig.x : rig.y > 8.5 && rig.y < 10.5 ? rig.y : 0.0;
  if (made.x < 0.5 || made.x > 1.5) {
    // skirts and aprons lie along the thighs when the legs come up, instead of standing off them
    if (thigh > 0.0) {
      float up = smoothstep(0.35, 1.0, -folkBone(thigh)[1].z);
      p.z = p.z * (1.0 - 0.62 * up) + (made.x < 0.5 ? 0.014 * up : 0.0); // an apron stays on top
    }
    // hair is pressed flat under a hat (farmers', foresters' and fishers')
    float hat = mod(aLook.w, 8.0);
    if (made.x > 2.5 && made.x < 3.5 && hat > 0.5 && hat < 3.5) {
      vec3 q = (p - uHead.xyz) / uHead.w;
      q.xz *= mix(1.0, 0.8, smoothstep(0.0, 0.07, q.y));
      q.y = min(q.y, 0.05 + 0.3 * max(0.0, q.y - 0.05));
      p = uHead.xyz + q * uHead.w;
    }
  }
  return p;
}
#endif`;

/** Per body: how childlike the face is, and how soft. */
const FACES = [new Vector2(0, 0), new Vector2(0, 1), new Vector2(0, 0), new Vector2(1, 0.5)];

interface Shared {
  uBones: { value: unknown };
  uShift: { value: Vector3[] };
  width: number;
  /** Per body: the middle of the head, and its size. */
  heads: Vector4[];
}

function rigged(sh: WebGLProgramParametersWithUniforms, S: Shared, body: number, gear: boolean): void {
  sh.uniforms.uHead = { value: S.heads[body] };
  sh.uniforms.uFace = { value: FACES[body] };
  sh.uniforms.uBones = S.uBones;
  sh.uniforms.uShift = S.uShift;
  sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n#define BONEW ${S.width.toFixed(1)}\n${gear ? '#define GEAR' : ''}\n${RIGGED}`);
}

/** Skin, cloth, hair and hide in one material, with a face drawn on wherever there's a head. */
function folkMaterial(S: Shared, body: number, gear = false): MeshLambertMaterial {
  return extendShader(worldMat(new MeshLambertMaterial({ vertexColors: true })), gear ? 'folkgear' : 'folk', (sh) => {
    rigged(sh, S, body, gear);
    Object.assign(sh.uniforms, { uTime: groundUniforms.uTime, uSkin: { value: SKINS }, uHair: { value: HAIRS }, uSash: { value: SASHES } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
uniform vec3 uSkin[${SKINS.length}], uHair[${HAIRS.length}], uSash[${SASHES.length}];
varying vec3 vRest;
varying vec4 vMade;
varying vec3 vDye;
varying vec3 vLock;`)
      .replace('#include <color_vertex>', `
  vColor = vec4(color, 1.0);
  vDye = instanceColor.rgb;
  vLock = uHair[int(aLook.z)];
  if (made.x > 3.5) vColor.rgb *= uSash[int(mod(aLook.w, 8.0))];
  else if (made.x > 2.5) vColor.rgb *= vLock;
  else if (made.x > 1.5) vColor.rgb = instanceColor.rgb;
  else if (made.x > 0.5) vColor.rgb *= uSkin[int(aLook.y)];
  vColor.rgb *= 0.22 + 0.78 * made.y;
  vRest = position;
  vMade = vec4(made.x, color.g, floor(aLook.w / 8.0), aAnim.w);`)
      .replace('#include <beginnormal_vertex>', 'mat4 folkM = folkPose();\nvec3 objectNormal = mat3(folkM) * normal;')
      .replace('#include <begin_vertex>', 'vec3 transformed = (folkM * vec4(folkRest(), 1.0)).xyz;\n  if (folkHidden()) transformed = vec3(0.0, -90.0, 0.0);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vRest;
varying vec4 vMade;
varying vec3 vDye;
varying vec3 vLock;
uniform vec4 uHead;
uniform vec2 uFace;
uniform float uTime;
float inkLine(float d, float w, float aa) { return 1.0 - smoothstep(w - aa, w + aa, abs(d)); }
/** Coverage of a rounded blob: centre c, radii r. */
float blob(vec2 p, vec2 c, vec2 r, float aa) { return 1.0 - smoothstep(-aa, aa, (length((p - c) / r) - 1.0) * min(r.x, r.y)); }`)
      .replace('#include <color_fragment>', gear ? '#include <color_fragment>' : `#include <color_fragment>
  if (vMade.x > 1.5 && vMade.x < 2.5) {
    // a woven border above the hem, undyed on dyed
    float h = vMade.y * 2.5, a = atan(vRest.x, vRest.z) * 11.0, aa = fwidth(h) + 1e-4;
    float zig = abs(fract(a / 6.2832 * 2.0) - 0.5) * 2.0;
    float band = inkLine(h - 0.10, 0.035, aa) + inkLine(h - 0.66, 0.025, aa) + inkLine(h - 0.24 - zig * 0.28, 0.05, aa);
    float fade = clamp(1.4 - fwidth(a) * 0.5, 0.0, 1.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.80, 0.70, 0.52), diffuseColor.rgb, 0.12), clamp(band, 0.0, 1.0) * 0.85 * fade * step(h, 0.95));
    // homespun: washed and sun-faded in patches, paler on the shoulders, with the weave showing close up
    float worn = sin(vRest.x * 31.0 + vMade.w * 20.0) * sin(vRest.y * 27.0 + vMade.w * 9.0) + 0.6 * sin(vRest.z * 43.0 - vRest.y * 19.0 + vMade.w * 5.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.5, 0.2))) + 0.05, 0.1 + 0.07 * worn + 0.2 * smoothstep(0.62, 0.74, vRest.y));
    float yarn = clamp(1.5 - fwidth(vRest.y) * 330.0, 0.0, 1.0);
    diffuseColor.rgb *= 1.0 + 0.1 * yarn * sin(vRest.x * 620.0 + vRest.z * 620.0) * sin(vRest.y * 620.0);
  }
  if (vMade.x > 2.5 && vMade.x < 3.5) {
    // strands along the locks, sun-lightened towards the ends
    vec3 q = (vRest - uHead.xyz) / uHead.w;
    float a = atan(q.x, q.z + 0.012) * 26.0 + sin(q.y * 38.0) * 0.8, see = clamp(1.5 - fwidth(a) * 0.45, 0.0, 1.0);
    diffuseColor.rgb *= 1.0 + see * (0.16 * sin(a * 2.0) + 0.12 * sin(a * 4.7 + q.y * 30.0));
    diffuseColor.rgb *= 1.0 + 0.35 * smoothstep(0.03, -0.14, q.y);
  }
  if (vMade.x > 0.5 && vMade.x < 1.5) {
    vec3 q = (vRest - uHead.xyz) / uHead.w;
    if (q.y > -0.11 && q.z > 0.025) {
      float aa = fwidth(q.x) + fwidth(q.y) * 0.5 + 1e-4, mood = vMade.z, seed = vMade.w, side = sign(q.x);
      vec2 f = vec2(abs(q.x), q.y);
      // war-paint worn for show: a stripe on the cheeks, over the nose, or dots
      float paint = 0.0;
      if (seed < 0.3) paint = inkLine(q.y + 0.018 + (f.x - 0.05) * 0.25, 0.0042, aa) * smoothstep(0.024, 0.03, f.x) * smoothstep(0.08, 0.07, f.x) + inkLine(q.y + 0.032 + (f.x - 0.05) * 0.25, 0.0036, aa) * smoothstep(0.03, 0.036, f.x) * smoothstep(0.076, 0.066, f.x);
      else if (seed < 0.45) paint = inkLine(q.y + 0.008, 0.006, aa) * smoothstep(0.07, 0.06, f.x);
      else if (seed < 0.6) paint = blob(q.xy, vec2(0.0, 0.058), vec2(0.0075), aa);
      diffuseColor.rgb = mix(diffuseColor.rgb, seed < 0.45 ? vDye * 0.9 : vec3(0.75, 0.66, 0.5), paint * 0.75);
      // warm cheeks
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.12, 0.72, 0.64), 0.55 * smoothstep(0.03, 0.0, length((f - vec2(0.05, -0.022)) * vec2(1.0, 1.25))));
      // eyes: lids that blink, open wide in fright, curl up when happy
      vec2 e = f - mix(vec2(0.0345, 0.0085), vec2(0.0375, 0.002), uFace.x);
      float blink = step(0.972, fract(uTime * 0.21 + seed * 7.0)), wide = mood > 1.5 && mood < 2.5 ? 1.22 : 1.0;
      float shut = mood > 2.5 ? 0.52 : mood > 0.5 && mood < 1.5 ? 0.2 : mood > 1.5 ? -0.05 : 0.15 - 0.06 * uFace.x;
      shut = max(shut, blink);
      vec2 r = vec2(0.0182, 0.0162 * wide) * (1.0 + 0.1 * uFace.x);
      float ball = blob(e, vec2(0.0), r, aa), lid = r.y * (1.0 - 2.0 * shut) - e.x * e.x * 9.0;
      float open = ball * smoothstep(-aa, aa, lid - e.y);
      vec2 g = vec2(sin(uTime * 0.7 + seed * 40.0) * 0.003 * side, -0.0008);
      // white in the lid's shade, a warm iris with a dark rim, a wide pupil and the sky in it
      float iris = blob(e, g, vec2(0.0118 / sqrt(wide)), aa), in2 = blob(e, g, vec2(0.0098 / sqrt(wide)), aa);
      vec3 eye = vec3(0.88, 0.85, 0.80) * (0.72 + 0.28 * smoothstep(0.004, -0.006, e.y - lid + 0.006));
      eye = mix(eye, vec3(0.028, 0.014, 0.010), iris);
      eye = mix(eye, seed > 0.8 ? vec3(0.10, 0.16, 0.12) : vec3(0.19, 0.085, 0.030), in2 * smoothstep(0.006, -0.008, e.y - g.y));
      eye = mix(eye, vec3(0.012, 0.007, 0.006), blob(e, g, vec2(0.0062), aa));
      eye = mix(eye, vec3(1.0), blob(e, g + vec2(0.0038 * side, 0.0046), vec2(0.0032), aa));
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.72, 0.58, 0.55), ball * 0.7);
      diffuseColor.rgb = mix(diffuseColor.rgb, eye, open);
      float lash = inkLine(e.y - min(lid, r.y * sqrt(max(0.0, 1.0 - (e.x * e.x) / (r.x * r.x)))), 0.0021 + 0.0009 * uFace.y, aa) * smoothstep(r.x + 0.003, r.x - 0.001, abs(e.x));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.026, 0.02), lash * 0.9 * step(-r.y, lid));
      // brows, raised by surprise
      float by = mix(0.0385, 0.0335, uFace.x) + (mood > 1.5 && mood < 2.5 ? 0.009 - (f.x - 0.02) * 0.22 : mood > 0.5 && mood < 1.5 ? 0.004 : 0.0) - pow(f.x - 0.034, 2.0) * 7.0;
      diffuseColor.rgb = mix(diffuseColor.rgb, vLock * 0.75, inkLine(q.y - by, 0.0042 - 0.0016 * max(uFace.x, uFace.y), aa) * smoothstep(0.013, 0.018, f.x) * smoothstep(0.062, 0.052, f.x) * 0.85);
      // mouth: a line, a smile, or an O
      float m = q.y + 0.0475;
      if (mood > 1.5 && mood < 2.5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.03, 0.03), blob(q.xy, vec2(0.0, -0.0495), vec2(0.0105, 0.0135), aa));
      else {
        float curl = mood > 0.5 && mood < 1.5 ? 16.0 : 7.0, top = f.x * f.x * curl * 0.5, w = (mood > 0.5 && mood < 1.5 ? 0.024 : 0.0185) * (1.0 - 0.2 * uFace.x);
        float gape = mood > 0.5 && mood < 1.5 ? 0.0085 * (1.0 - (f.x * f.x) / (w * w)) : 0.0;
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.86, 0.50, 0.46), blob(q.xy, vec2(0.0, -0.048), vec2(w, 0.0085), aa) * 0.6);
        float in1 = smoothstep(-aa, aa, m - top + 0.0016 + gape) * smoothstep(-aa, aa, top + 0.0016 - m) * smoothstep(w + aa, w - aa, f.x);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.17, 0.045, 0.04), in1 * 0.9);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.82, 0.76), in1 * smoothstep(0.0045, 0.006, gape) * smoothstep(-aa, aa, m - top + gape * 0.5));
      }
    }
  }`)
      // the sky catches their edges, hair most of all, so they stand out from the grass
      .replace('#include <opaque_fragment>', `
#if NUM_HEMI_LIGHTS > 0
  float edge = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.5) * (0.45 + 0.55 * dot(normal, hemisphereLights[0].direction));
  outgoingLight += hemisphereLights[0].skyColor * edge * (vMade.x > 2.5 && vMade.x < 3.5 ? 0.02 + 0.8 * diffuseColor.rgb : 0.03 + 0.55 * diffuseColor.rgb);
#endif
#include <opaque_fragment>`);
  });
}

function folkDepth(S: Shared, body: number, gear = false): MeshDepthMaterial {
  return extendShader(bent(new MeshDepthMaterial()), gear ? 'folkgeardepth' : 'folkdepth', (sh) => {
    rigged(sh, S, body, gear);
    sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = (folkPose() * vec4(folkRest(), 1.0)).xyz;\n  if (folkHidden()) transformed = vec3(0.0, -90.0, 0.0);');
  });
}

/**
 * One model drawn many times, each with its own pose, look and colours. With a `depth` material it
 * only casts shadows (the simplest bodies cast for everyone near, whatever they're drawn with).
 */
export class Crowd {
  readonly mesh: InstancedMesh;
  private anim: InstancedBufferAttribute;
  private look: InstancedBufferAttribute;
  private n = 0;
  private live = 0;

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
      m.onBeforeRender = () => void (m.count = 0);
      m.onBeforeShadow = () => void (m.count = this.live);
    }
    scene.add(m);
  }

  get full(): boolean {
    return this.n >= this.cap;
  }

  add(at: Matrix4, f: Look, look = f.look): void {
    if (this.full) return;
    const i = this.n++;
    at.toArray(this.mesh.instanceMatrix.array, i * 16);
    this.anim.setXYZW(i, f.rowA, f.rowB, f.mix, f.seed);
    this.look.setXYZW(i, look, f.skin, f.hair, f.sash + 8 * f.face);
    f.dye.toArray(this.mesh.instanceColor!.array, i * 3);
  }

  flush(): void {
    const m = this.mesh;
    m.visible = this.n > 0; // an empty instanced mesh still costs a draw call
    m.count = this.live = this.n;
    if (this.n) for (const a of [m.instanceMatrix, m.instanceColor!, this.anim, this.look]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.n * a.itemSize);
      a.needsUpdate = true;
    }
    this.n = 0;
  }
}

/** How one villager looks and moves this frame. `skin` is the body's index on gear (see uShift). */
export interface Look {
  body: number;
  /** Rows of the movement texture for the new pose and the one it's leaving, and how far between. */
  rowA: number;
  rowB: number;
  mix: number;
  seed: number;
  look: number;
  skin: number;
  hair: number;
  sash: number;
  face: number;
  dye: Color;
  /** Index into TRADES, or -1. */
  trade: number;
  planks: boolean;
}

const HEAD_SIZE = { man: 1.2, woman: 1.18, elder: 1.19, child: 1.2 };

/** Everything needed to draw the tribe: bodies at three levels of detail, their gear, and their baked movements. */
export class Folk {
  private body: Crowd[][];
  private cast: Crowd[];
  /** Close up every trade's gear is its own model; further off they share one. */
  private gearNear: Crowd[];
  private gearFar: Crowd[];
  private gearCast: Crowd | null;
  /** How far one walking cycle carries each body, in model units. */
  readonly stride: Record<Gait, number[]>;
  private baked = bake(BODIES.map((b) => RIGS[b]!.bones));

  /** `caps`: how many can be drawn close up, in the middle distance and far away. */
  static async load(scene: Scene, caps: [number, number, number], shadows: boolean): Promise<Folk> {
    const get = async (n: string) => (await fetch(FILES[`../assets/folk/${n}.bin`]!)).arrayBuffer();
    const [bodies, trades] = await Promise.all([Promise.all(BODIES.map(get)), Promise.all(TRADES.map(get))]);
    return new Folk(scene, bodies.map((b) => unpack(b)), trades.map((b, i) => unpack(b, i + 1, false)), caps, shadows);
  }

  private constructor(scene: Scene, bodies: BufferGeometry[][], trades: BufferGeometry[][], caps: [number, number, number], shadows: boolean) {
    const joint = (b: string, n: string) => (n === 'head' ? new Vector3(...(RIGS[b]!.head as Xyz)) : new Vector3(...(RIGS[b]!.bones.find((x) => x[0] === n)!.slice(2) as Xyz)));
    const S: Shared = {
      uBones: { value: this.baked.map }, width: RIGS.man!.bones.length * 3,
      uShift: { value: BODIES.flatMap((b) => ['chest', 'head', 'handR'].map((n) => joint(b, n).sub(joint('man', n)))) },
      heads: BODIES.map((b) => new Vector4(...(RIGS[b]!.head as Xyz), HEAD_SIZE[b])),
    };
    const mats = BODIES.map((_, i) => folkMaterial(S, i)), gearMat = folkMaterial(S, 0, true);
    const near = caps[0] + caps[1];
    this.body = [0, 1, 2].map((l) => (caps[l] ? BODIES.map((_, i) => new Crowd(scene, bodies[i]![l]!, mats[i]!, caps[l]!)) : []));
    this.gearNear = caps[0] ? trades.map((t) => new Crowd(scene, t[0]!, gearMat, caps[0])) : [];
    const [mid, far] = [1, 2].map((l) => mergeGeometries(trades.map((t) => t[l]!))) as [BufferGeometry, BufferGeometry];
    this.gearFar = [new Crowd(scene, mid, gearMat, caps[1] * 2), new Crowd(scene, far, gearMat, caps[2] * 2)];
    this.cast = shadows ? BODIES.map((_, i) => new Crowd(scene, bodies[i]![2]!, mats[i]!, near, folkDepth(S, i))) : [];
    this.gearCast = shadows ? new Crowd(scene, far, gearMat, near * 2, folkDepth(S, 0, true)) : null;
    const strides = (g: Gait) => BODIES.map((b) => strideOf(RIGS[b]!.bones, g));
    this.stride = { walk: strides('walk'), haul: strides('haul'), tote: strides('tote'), staff: strides('staff') };
  }

  row(body: number, clip: ClipId, u: number): number {
    return this.baked.row(body, clip, u);
  }

  /** Draw one villager. Level 0 is the finest; if that crowd is full the next one takes them. */
  add(at: Matrix4, f: Look, level: number): void {
    while (level < 2 && (!this.body[level]!.length || this.body[level]![f.body]!.full)) level++;
    this.body[level]![f.body]!.add(at, f);
    if (level < 2) this.cast[f.body]?.add(at, f);
    if (f.trade < 0 && !f.planks) return;
    const g = { ...f, skin: f.body };
    for (const t of [f.trade, f.planks ? PLANKS : -1]) {
      if (t < 0) continue;
      (level ? this.gearFar[level - 1]! : this.gearNear[t]!).add(at, g, t + 1);
      if (level < 2) this.gearCast?.add(at, g, t + 1);
    }
  }

  flush(): void {
    for (const c of [...this.body.flat(), ...this.cast, ...this.gearNear, ...this.gearFar]) c.flush();
    this.gearCast?.flush();
  }
}
