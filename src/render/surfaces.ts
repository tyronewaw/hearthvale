import { GRACE_GLSL } from './faces';
import { Color, DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, MeshDepthMaterial, RGBAFormat, RepeatWrapping, UnsignedByteType, Vector3, type BufferAttribute, type Material } from 'three';
import sheetUrl from '../assets/surfaces.webp?url';
import { N as WORLD } from '../sim/world';
import { bent } from './bend';
import { markUniforms } from './border';
import { groundUniforms } from './ground';
import { extendShader } from './materials';
import { skyUniforms } from './skycolour';

/**
 * What a model's painted faces are made of. Buildings are plain coloured triangles; each vertex
 * also carries `surf` (u, v and one of these kinds, the K_ numbers in scripts/buildings/carpentry.py),
 * and `surfaced()` materials lay the painted textures over them (scripts/buildings/textures.py), with relief.
 */
export const enum Surf { plain, straw, wood, stone, daub, flag, cloth, rings, wicker, pattern, glow, hide, rune, water, glass }
/** Flags (Kit.addCloth): u runs out from the pole and v up the cloth, both 0 to 1. */
export const CLOTH_SURF = Surf.flag;

/** Colours by what they're made of. A colour not listed stays plain. */
export const STRAW = ['#cdb27c', '#b99c64', '#80663c', '#b4965e', '#9c7e4b', '#6d5532', '#c9a96a', '#a98a52'];
export const WOODS = ['#6b4426', '#8a5a30', '#e0bc88', '#7a4e2a', '#5e3b1e', '#7a4b2a', '#6e4426', '#9a6236', '#3a2418'];
export const STONES = ['#9a9284', '#b3ab9c', '#8a8274', '#a39b8b', '#857e72'];
export const DAUBS = ['#cbb490', '#b49a74', '#8a7050', '#4a3a30'];
const table: [number, number, number, Surf][] = [];
const c = new Color();
for (const [list, k] of [[STRAW, Surf.straw], [WOODS, Surf.wood], [STONES, Surf.stone], [DAUBS, Surf.daub]] as const)
  for (const h of list) {
    const v = parseInt(h.slice(1), 16);
    table.push([v >> 16, (v >> 8) & 255, v & 255, k]);
  }
const known = new Map<number, Surf>();
/** The kind of a linear colour. Model files round their colours, so a near match counts. */
export function surfOf(r: number, g: number, b: number): Surf {
  const h = c.setRGB(r, g, b).getHex();
  let k = known.get(h);
  if (k === undefined) {
    k = table.find((t) => Math.abs(t[0] - (h >> 16)) + Math.abs(t[1] - ((h >> 8) & 255)) + Math.abs(t[2] - (h & 255)) <= 5)?.[3] ?? Surf.plain;
    known.set(h, k);
  }
  return k;
}

/** Radius that makes one turn a whole number of texture repeats, so round things have no seam. */
const TURN = 5 / (4 * Math.PI), REP = 2;
const a = new Vector3(), b2 = new Vector3(), d = new Vector3(), n = new Vector3(), across = new Vector3(), along = new Vector3(), UP = new Vector3(0, 1, 0);

/**
 * Texture coordinates for non-indexed triangles. Straw runs down the slope and grain runs along
 * a part; `round` parts wrap by the direction they face, flat ones are projected.
 * `axis` is a flat part's long direction, for wood.
 */
export function surfCoords(P: BufferAttribute, N: BufferAttribute, C: BufferAttribute, T: ArrayLike<number>, round: boolean, axis: Vector3 | null): Float32Array {
  const out = new Float32Array(P.count * 3);
  for (let i = 0; i < P.count; i += 3) {
    a.fromBufferAttribute(P, i);
    b2.fromBufferAttribute(P, i + 1).sub(a);
    d.fromBufferAttribute(P, i + 2).sub(a);
    n.crossVectors(b2, d).normalize();
    let k = surfOf(C.getX(i), C.getY(i), C.getZ(i));
    // dyed thatch is still thatch, and a painted wall is still daub
    if (T[i] && round) k = n.y > 0.3 ? Surf.straw : n.y > -0.3 ? Surf.daub : Surf.plain;
    if (round) {
      let first = 0;
      for (let j = 0; j < 3; j++) {
        let an = Math.atan2(N.getX(i + j), N.getZ(i + j));
        if (!j) first = an;
        else if (an - first > Math.PI) an -= Math.PI * 2;
        else if (an - first < -Math.PI) an += Math.PI * 2;
        out.set([an * TURN * REP, P.getY(i + j) * REP * 1.2, k], (i + j) * 3);
      }
    } else {
      if (k === Surf.straw || !axis || Math.abs(n.dot(axis)) > 0.9) {
        across.crossVectors(UP, n);
        if (n.y > 0.8) across.set(1, 0, 0); // near enough level: keep to one direction
        else if (across.lengthSq() < 1e-4) across.set(1, 0, 0);
        across.normalize();
        along.crossVectors(n, across);
      } else {
        along.copy(axis);
        across.crossVectors(along, n).normalize();
      }
      // each part starts somewhere else in the texture
      const off = (P.getX(0) * 3.7 + P.getZ(0) * 5.3 + P.getY(0) * 2.1) % 1;
      for (let j = 0; j < 3; j++) {
        a.fromBufferAttribute(P, i + j);
        out.set([a.dot(across) * REP + off, a.dot(along) * REP + off * 1.7, k], (i + j) * 3);
      }
    }
  }
  return out;
}

/** The painted sheet's layers, top to bottom: straw, wood, stone, daub, cloth, log ends, wicker, painted patterns. */
const S = 512, LAYERS = 8;

function arrayTexture(data: Uint8Array, s: number): DataArrayTexture {
  const t = new DataArrayTexture(data as Uint8Array<ArrayBuffer>, s, s, LAYERS);
  t.format = RGBAFormat;
  t.type = UnsignedByteType;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/** Lightness, height and slope (in red, green, and blue and alpha) of every material. Plain until the sheet arrives. */
const uSurf = { value: arrayTexture(new Uint8Array(LAYERS * 4).map((_, i) => [143, 128, 128, 128][i % 4]!), 1) };
/** How brightly lamps and hearths shine from doors and windows, 0 (day) to 1. */
export const uLit = { value: 0 };

/** Loads the sheet: lightness on its left half, height on its right, turned into slopes here. */
export async function loadSurfaces(): Promise<void> {
  const img = await createImageBitmap(await (await fetch(sheetUrl)).blob());
  const cv = document.createElement('canvas');
  cv.width = S * 2;
  cv.height = S * LAYERS;
  const x = cv.getContext('2d', { willReadFrequently: true })!;
  x.drawImage(img, 0, 0);
  const px = x.getImageData(0, 0, S * 2, S * LAYERS).data, out = new Uint8Array(S * S * LAYERS * 4), W = S * 2;
  for (let l = 0; l < LAYERS; l++)
    for (let j = 0; j < S; j++)
      for (let i = 0; i < S; i++) {
        const row = (l * S + j) * W, up = (l * S + ((j + 1) & (S - 1))) * W, down = (l * S + ((j - 1) & (S - 1))) * W;
        const h = (r: number, c: number) => px[(r + S + (c & (S - 1))) * 4]!, o = ((l * S + j) * S + i) * 4;
        out[o] = px[(row + i) * 4]!;
        out[o + 1] = h(row, i);
        out[o + 2] = Math.max(0, Math.min(255, 128 + (h(row, i + 1) - h(row, i - 1)) * 0.75));
        out[o + 3] = Math.max(0, Math.min(255, 128 + (h(up, i) - h(down, i)) * 0.75));
      }
  uSurf.value.dispose();
  uSurf.value = arrayTexture(out, S);
}

const CUT_VERTEX = 'varying float vCut;';

/** What has come up round our Hearth by itself, -1 (all the glass a cruel god gets) to 1 (all the water of a kind one): `bloom` in sim/nature.ts, a little behind. */
export const uBloom = { value: 0 };
/** Which side our god's gifts are on, eased: above nothing the Baths are full, and below it the Pit is open. */
export const uGift = { value: 0 };
/** A Pit that has just been fed flares up: 1 at once, and back to 0 in a second or two. */
export const uGulp = { value: 0 };
/** Those right in the water of the Baths nearest the eye: where (x, z), and how much of them is under (0 to 1). */
export const uWade = { value: Array.from({ length: 6 }, () => new Vector3()) };
/** Parts made with `Model.growing` (scripts/buildings/carpentry.py) lie under the ground until their time, and only at a Hearth of ours. */
const SPROUT_PARS = 'attribute float grow;\nuniform float uBloom, uGift;', SPROUT = /* glsl */ `
if (grow < -0.975) {
  // what hangs from the crane over the Pit, once the crane stands
#ifdef USE_INSTANCING_COLOR
  float up = floor(instanceColor.r * 0.5);
  if (up > 0.5 && up < 106.0) transformed = vec3(0.0, -1.0, 0.0);
#endif
} else if (grow < -0.9 || (grow > 0.96 && grow < 0.98)) {
  // the lid of the Pit, there unless its god is cruel, and the water of the Baths, there while theirs is kind
  float here = grow < 0.0 ? smoothstep(-0.9, -0.1, uGift) : smoothstep(0.1, 0.9, uGift);
  if (here <= 0.0) transformed = vec3(0.0, -1.0, 0.0);
  else if (grow > 0.0) transformed.y -= (1.0 - here) * 0.10;
} else if (grow != 0.0) {
  bool away = grow > 0.97; // (what makes way for the spring)
  float due = away ? 1.0 : 0.0;
#ifdef USE_INSTANCING_COLOR
  if (instanceColor.b > instanceColor.r - floor(instanceColor.r * 0.5) * 2.0) due = away ? 1.0 - clamp((uBloom - 0.05) / 0.10, 0.0, 1.0) : clamp((uBloom * sign(grow) - abs(grow) * 0.88) / 0.12, 0.0, 1.0);
#endif
  if (due <= 0.0) transformed = vec3(0.0, -1.0, 0.0);
  else transformed.y -= (1.0 - due * due * (3.0 - 2.0 * due)) * (away ? 0.36 : grow > 0.0 ? 0.26 : 1.75);
}`;

/** The shadow of something still being built stops where the building does (see `builtTo` in buildings.ts). */
export const builtDepth = extendShader(bent(new MeshDepthMaterial()), 'built', (sh) => {
  sh.uniforms.uBloom = uBloom;
  sh.uniforms.uGift = uGift;
  sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${CUT_VERTEX}\n${SPROUT_PARS}`).replace('#include <begin_vertex>', `#include <begin_vertex>${SPROUT}
vCut = -9.0;
#ifdef USE_INSTANCING_COLOR
  float built = floor(instanceColor.r * 0.5);
  if (built > 0.5) vCut = position.y - (built - 1.0) / 64.0 + (sin(floor(atan(position.x, position.z) * 3.5) * 12.9) * 0.018 + sin(position.x * 9.0 + position.z * 7.0) * 0.014);
#endif`);
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${CUT_VERTEX}`).replace('#include <map_fragment>', 'if (vCut > 0.0) discard;\n#include <map_fragment>');
});

/** GLSL: the lily pool of a kind god's Hearth and the black glass of a cruel one's (scripts/buildings/hearthside.py says what u and v are). */
const GROWN_GLSL = /* glsl */ `
uniform sampler2D uNoise;
uniform vec3 uSkyTop, uSkyRim, uSun, uSunCol;
uniform float uBloom, uGift, uGulp;
uniform vec3 uWade[6];
// the sky as still water or glass gives it back: rim, zenith and the sun's own blink
vec3 grownSky(vec3 r, float tight) {
  return mix(uSkyRim, uSkyTop, smoothstep(0.0, 0.65, r.y)) * smoothstep(-0.5, 0.05, r.y) + uSunCol * min(pow(max(dot(r, uSun), 0.0), tight), 1.0) * step(0.0, uSun.y) * 1.3;
}
// springs well up here, between the stones
const vec3 WELLS[5] = vec3[5](vec3(-0.768, 0.164, 0.0), vec3(0.541, 0.569, 2.1), vec3(-0.481, 0.620, 4.0), vec3(0.778, 0.102, 1.2), vec3(-0.46, 0.02, 3.1));
float grownRipple(vec2 p) {
  float h = (texture2D(uNoise, p * 0.55 + uTimeC * vec2(0.021, 0.013)).r + texture2D(uNoise, p.yx * 0.95 - uTimeC * vec2(0.030, 0.017)).g - 1.0) * 0.016;
  for (int i = 0; i < 5; i++) {
    float d = distance(p, WELLS[i].xy);
    h += sin(d * 58.0 - uTimeC * 4.6 + WELLS[i].z) * exp(-d * 6.5) * 0.0060;
  }
  return h;
}
// cushions of moss: dark in its hollows, bright at its tips, and it creeps over the stone with a ragged edge
void grownMoss(vec2 p, inout vec3 col) {
  float fine = texture2D(uNoise, p * 5.3).g, tuft = texture2D(uNoise, p * 1.7 + 0.2).r, thick = pow(clamp(col.b / max(col.g, 1e-4), 0.0, 1.0), 0.4545);
  float up = thick - 0.5 + (tuft - 0.5) * 0.34 + (fine - 0.5) * 0.62;
  if (up < 0.0) discard;
  float shade = max(col.g, 0.0) / 0.52;
  col = mix(vec3(0.050, 0.085, 0.014), vec3(0.235, 0.330, 0.058), smoothstep(0.30, 0.72, fine * 0.65 + tuft * 0.45)) * mix(vec3(0.74, 0.66, 0.60), vec3(1.0), smoothstep(0.0, 0.16, up)) * shade;
}
// which way the eye is, in the model's own frame (p are its x and z, and how they run across the picture says how it is turned)
vec3 ownEye(vec2 p, vec3 at, vec3 toEye) {
  vec3 wx = (vec4(dFdx(at), 0.0) * viewMatrix).xyz, wy = (vec4(dFdy(at), 0.0) * viewMatrix).xyz;
  vec2 px = dFdx(p), py = dFdy(p), turn = vec2(dot(px, wx.xz), px.x * wx.z - px.y * wx.x) + vec2(dot(py, wy.xz), py.x * wy.z - py.y * wy.x);
  turn /= max(length(turn), 1e-9);
  return vec3(turn.x * toEye.x + turn.y * toEye.z, toEye.y, turn.x * toEye.z - turn.y * toEye.x);
}
// a round of still water R across its half, lit from under by its own pale floor: a Well's, where drops fall, and the Baths', which breathe
float basinRipple(vec2 p, float drops) {
  float h = (texture2D(uNoise, p * 0.9 + uTimeC * vec2(0.024, 0.015)).r + texture2D(uNoise, p.yx * 1.6 - uTimeC * vec2(0.031, 0.019)).g - 1.0) * 0.0035;
  for (int i = 0; i < 2; i++) {
    float t = uTimeC * 0.31 + float(i) * 0.5, n = floor(t), f = t - n, d = distance(p, (fract(sin(vec2(n + 3.1, n * 1.7 + float(i))) * 437.58) - 0.5) * drops);
    h += sin(clamp((d - f * 0.42) * 60.0, -6.283, 6.283)) * 0.0045 * (1.0 - f) * smoothstep(0.0, 0.1, f);
  }
  return h;
}
void basin(vec2 p, float R, vec3 at, vec3 toEye, inout vec3 col, inout vec3 glow) {
  const float e = 0.01;
  float h = basinRipple(p, R), px = length(fwidth(p)), shore = R - length(p), deep = smoothstep(0.0, R * 0.55, shore);
  vec2 slope = vec2(basinRipple(p + vec2(e, 0.0), R) - h, basinRipple(p + vec2(0.0, e), R) - h) / e * smoothstep(0.05, 0.008, px);
  bool well = R < 0.5;
  // rings run out from whoever stands in it
  vec2 here = (cameraPosition - toEye * length(at)).xz;
  float ring = 0.0;
  if (!well) for (int i = 0; i < 6; i++) if (uWade[i].z > 0.0) {
    vec2 o = here - uWade[i].xy;
    float d = length(o), w = sin(clamp(d * 52.0 - uTimeC * 4.2, -1e4, 1e4)) * exp(-max(d - 0.08, 0.0) * 8.0) * uWade[i].z;
    ring += smoothstep(0.35, 1.0, w * 1.3) * 0.30 + smoothstep(0.100, 0.075, d + 0.012 * sin(atan(o.y, o.x + 1e-5) * 5.0 + uTimeC)) * 0.35 * uWade[i].z;
  }
  col = well ? mix(vec3(0.15, 0.36, 0.30), vec3(0.030, 0.17, 0.175), deep) : mix(vec3(0.36, 0.66, 0.56), vec3(0.10, 0.46, 0.44), deep);
  float net = 1.0 - abs(texture2D(uNoise, p * 1.3 + slope * 0.12 + uTimeC * 0.022).r - texture2D(uNoise, p.yx * 1.3 - uTimeC * 0.018 + 0.3).r) * 5.5;
  col += vec3(0.16, 0.24, 0.19) * pow(max(net, 0.0), 3.0) * (0.4 + 0.6 * (1.0 - deep)) * (well ? 0.35 : 1.0);
  float lace = smoothstep(0.022, 0.0, shore + (texture2D(uNoise, p * 2.1 + uTimeC * 0.014).g - 0.5) * 0.05);
  col = mix(col, vec3(0.90, 0.97, 0.95), min(lace * 0.35 + ring * 0.6, 0.8));
  vec3 wn = normalize(vec3(-slope.x, 1.0, -slope.y));
  float fres = 0.03 + 0.97 * pow(max(1.0 - max(dot(wn, toEye), 0.0), 0.0), 4.0);
  glow = grownSky(reflect(-toEye, wn), 240.0) * fres;
  glow += col * (1.0 - fres) * (0.16 + 0.10 * deep) * (1.0 - uLit); // the light that gets into it from all round, under a roof too
  col *= 1.0 - fres * 0.8;
  glow += vec3(0.03, 0.34, 0.30) * uLit * (0.30 + 0.5 * (1.0 - deep) + 0.6 * pow(max(net, 0.0), 3.0) + ring * 0.7) * (well ? 0.16 : 1.0); // never quite dark
}
void grownWater(vec2 p, vec3 at, inout vec3 col, inout vec3 glow) {
  vec3 toEye = normalize((vec4(-at, 0.0) * viewMatrix).xyz);
  if (p.x < -4.0) { bool baths = p.x < -12.0; basin(p + vec2(baths ? 16.0 : 8.0, 0.0), baths ? 0.74 : 0.29, at, toEye, col, glow); return; }
  if (p.x > 12.0) { grownMoss(p, col); return; }
  if (p.x > 3.0) {
    // falling: a clear thread, streaked white as it goes
    float x = p.x - 4.5, run = texture2D(uNoise, vec2(x * 0.35 + p.y * 0.03, p.y * 0.28 - uTimeC * 0.42)).g;
    float white = smoothstep(0.42, 0.66, run + 0.16 * abs(x));
    if (run + 0.30 * (0.5 - abs(x)) < 0.44) discard; // it parts into threads
    col = mix(vec3(0.22, 0.52, 0.52), vec3(0.88, 0.96, 0.95), 0.25 + 0.7 * white);
    glow = uSkyRim * 0.10;
    return;
  }
  // it wells up at the springs first, and the puddles run together
  float reach = 9.0;
  for (int i = 0; i < 5; i++) reach = min(reach, distance(p, WELLS[i].xy));
  reach += (texture2D(uNoise, p * 0.9 + 0.3).r - 0.5) * 0.30 - uBloom * 2.4;
  if (reach > 0.0) discard;
  const float e = 0.012;
  float h = grownRipple(p), px = length(fwidth(p));
  vec2 slope = vec2(grownRipple(p + vec2(e, 0.0)) - h, grownRipple(p + vec2(0.0, e)) - h) / e * smoothstep(0.05, 0.008, px);
  // how far it is to the nearest dry thing: the stones outside, the fire's bed, the shelter's kerb
  float shore = min(min(0.90 - length(p), length(p - vec2(0.0, 0.40)) - 0.385), abs(p.x) < 0.58 ? p.y + 0.12 : 9.0);
  shore = min(shore, -reach);
  float deep = smoothstep(0.0, 0.14, shore);
  col = mix(vec3(0.180, 0.440, 0.350), vec3(0.070, 0.335, 0.300), deep);
  // sunlight in a net on the bottom
  float net = 1.0 - abs(texture2D(uNoise, p * 0.9 + slope * 0.10 + uTimeC * 0.020).r - texture2D(uNoise, p.yx * 0.9 - uTimeC * 0.017 + 0.3).r) * 5.5;
  col += vec3(0.10, 0.17, 0.13) * pow(max(net, 0.0), 3.0) * (0.35 + 0.65 * (1.0 - deep));
  // where a spring comes up the water stands a little, and is white with fine bubbles
  for (int i = 0; i < 5; i++) {
    float d = distance(p, WELLS[i].xy) + (texture2D(uNoise, p * 3.0 + uTimeC * 0.10).b - 0.5) * 0.05;
    col = mix(col, vec3(0.86, 0.97, 0.94), smoothstep(0.055, 0.0, d) * (0.40 + 0.2 * sin(uTimeC * 3.0 + WELLS[i].z)));
  }
  float lace = smoothstep(0.018, 0.0, shore + (texture2D(uNoise, p * 1.6 + uTimeC * 0.012).g - 0.5) * 0.045);
  col = mix(col, vec3(0.90, 0.97, 0.95), lace * 0.22) * mix(0.45, 1.0, smoothstep(0.0, 0.012, shore));
  vec3 wn = normalize(vec3(-slope.x, 1.0, -slope.y));
  float fres = 0.03 + 0.97 * pow(max(1.0 - max(dot(wn, toEye), 0.0), 0.0), 4.0);
  glow = grownSky(reflect(-toEye, wn), 260.0) * fres;
  // the fire lies broken on it: where the ray that leaves the water towards you came from, seen from the pool itself
  vec3 wx = (vec4(dFdx(at), 0.0) * viewMatrix).xyz;
  vec2 px2 = dFdx(p), turn = vec2(dot(px2, wx.xz), px2.x * wx.z - px2.y * wx.x);
  turn /= max(length(turn), 1e-6);
  vec2 eye = vec2(turn.x * toEye.x + turn.y * toEye.z, turn.x * toEye.z - turn.y * toEye.x);
  vec3 back = reflect(-vec3(eye.x, toEye.y, eye.y), normalize(vec3(-slope.x * 1.6, 1.0, -slope.y * 1.6)));
  vec2 q = vec2(0.0, 0.40) - p, way = back.xz / max(length(back.xz), 1e-4);
  float along = dot(q, way), high = along * back.y / max(length(back.xz), 1e-4) - 0.12, aside = abs(q.x * way.y - q.y * way.x);
  float blaze = step(0.0, along) * smoothstep(0.62, 0.05, high) * smoothstep(0.15 - 0.13 * clamp(high, 0.0, 1.0), 0.02, aside);
  glow += mix(vec3(1.0, 0.36, 0.05), vec3(1.0, 0.70, 0.28), blaze) * blaze * (0.13 + 0.62 * uLit);
  col *= 1.0 - blaze * 0.45;
  col *= 1.0 - 0.72 * uLit * exp(-max(distance(p, vec2(0.0, 0.40)) - 0.36, 0.0) * 4.0); // (dark water takes little of the firelight itself)
  // and it is never quite dark
  glow += vec3(0.02, 0.40, 0.30) * uLit * (0.34 + 0.55 * (1.0 - deep) + 0.7 * pow(max(net, 0.0), 3.0));
  glow += vec3(1.0, 0.44, 0.10) * uLit * exp(-max(distance(p, vec2(0.0, 0.40)) - 0.36, 0.0) * 9.0) * smoothstep(0.35, 0.75, net + slope.y * 6.0) * 0.8;
  col *= 1.0 - fres * 0.8;
}
// cracks that branch: x in the heart of one, y the heat that spreads from it (the edges between scattered stones, drawn askew)
vec2 grownVeins(vec2 p, float w) {
  p += (vec2(texture2D(uNoise, p * 0.21).r, texture2D(uNoise, p.yx * 0.21 + 0.4).g) - 0.5) * 1.1;
  vec2 cell = floor(p), f = p - cell;
  float f1 = 9.0, f2 = 9.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j)), c = cell + g;
    vec2 o = fract(sin(vec2(dot(c, vec2(127.1, 311.7)), dot(c, vec2(269.5, 183.3)))) * 437.585);
    float d = distance(f, g + 0.1 + 0.8 * o);
    if (d < f1) { f2 = f1; f1 = d; } else f2 = min(f2, d);
  }
  // each runs out somewhere: wide where the ground has parted, and nothing at its tips
  float open = smoothstep(0.36, 0.64, texture2D(uNoise, p * 0.13 + 0.13).b), d = f2 - f1, wide = w * (0.25 + 1.6 * open), soft = min(fwidth(p.x) + fwidth(p.y), 0.5) + 1e-4;
  // (from afar a crack is thinner than a pixel, and only the heat of it is left)
  return vec2(smoothstep(wide + soft, wide - soft * 0.5, d) * smoothstep(0.0, 0.25, open) * smoothstep(5.0, 1.2, soft / max(wide, 1e-3)), exp(-d * 9.0) * open);
}
// the Pit itself: there is no hole in the ground, so the eye's ray is followed down one
void hole(vec2 p, vec3 at, inout vec3 col, inout vec3 glow) {
  const float R = 0.60, D = 1.5;
  vec3 toEye = normalize((vec4(-at, 0.0) * viewMatrix).xyz), e = ownEye(p, at, toEye);
  float y = max(e.y, 0.04);
  vec2 run = -e.xz / y; // how far across it goes for each step down
  float a = dot(run, run) + 1e-6, b = dot(p, run), c = min(dot(p, p) - R * R, 0.0), down = (-b + sqrt(max(b * b - a * c, 0.0))) / a;
  vec2 q = p + run * min(down, D);
  float deep = clamp(down / D, 0.0, 1.0), open = smoothstep(0.1, 0.8, -uGift), beat = 0.85 + 0.15 * sin(uTimeC * 1.1) * sin(uTimeC * 0.37 + 1.0) + 1.5 * uGulp;
  vec3 ember = vec3(1.0, 0.27, 0.03), heart = vec3(1.25, 0.66, 0.18);
  if (down < D) {
    // its wall: ragged rock that catches the glow from below, with veins in it
    vec2 w = vec2(atan(q.x, q.y) * 1.3, down * 1.6);
    float rough = texture2D(uNoise, w * vec2(0.55, 0.8)).r * 0.6 + texture2D(uNoise, w * vec2(1.7, 2.1) + 0.3).g * 0.4;
    vec2 v = grownVeins(w * vec2(3.0, 2.2), 0.03);
    // (ledges run round it, closer and closer together the further down they are)
    float step_ = down * 5.2 + (texture2D(uNoise, w * vec2(0.9, 0.12) + 0.6).g - 0.5) * 0.9, ledge = fract(step_), lip = smoothstep(0.0, 0.06, ledge) * smoothstep(0.26, 0.08, ledge), under = smoothstep(0.55, 1.0, ledge);
    col = mix(vec3(0.085, 0.064, 0.052), vec3(0.003, 0.002, 0.002), smoothstep(0.0, 0.30, deep)) * (0.2 + 1.4 * rough) * (0.55 + 1.1 * lip);
    glow = ember * (pow(deep, 2.3) * (0.10 + 1.6 * rough) * (0.45 + 1.3 * under + 0.9 * lip) * 1.55 + (v.x * 0.8 + v.y * 0.05) * smoothstep(0.30, 0.85, deep)) * beat * open;
  } else {
    float flow = texture2D(uNoise, q * 0.8 + uTimeC * vec2(0.010, 0.014)).r * 0.55 + texture2D(uNoise, q.yx * 1.9 - uTimeC * 0.017).g * 0.45;
    float crust = smoothstep(0.44, 0.60, flow);
    col = vec3(0.02, 0.012, 0.010);
    glow = mix(heart, ember * 0.35, crust) * beat * open * 0.95;
  }
  col *= mix(0.25, 1.0, open);
}
void grownGlass(vec2 p, vec3 at, inout vec3 col, inout vec3 glow) {
  if (p.x < -29.5) { hole(p + vec2(31.0, 0.0), at, col, glow); return; }
  // (a Spike, and the teeth round the Pit, have a heat of their own, and their own round of scorched ground)
  bool own = p.x < -2.0;
  float wide = 0.50;
  if (own) {
    p.x += 28.0;
    if (p.x > 18.0 && p.y > 5.0) { p.y -= 10.0; wide = 1.06; }
  }
  if (own && p.x < -0.4) { // the eyes of the face on a Spike, that follow nobody and never shut
    float burn = 0.85 + 0.15 * sin(uTimeC * 2.1) * sin(uTimeC * 0.73);
    glow = mix(vec3(1.0, 0.34, 0.05), vec3(1.30, 0.80, 0.30), 0.35) * 0.66 * burn;
    return;
  }
  float beat = 0.82 + 0.18 * sin(uTimeC * 1.3 + p.x * 7.0 + p.y * 5.0);
  vec3 ember = vec3(1.0, 0.30, 0.035), heart = vec3(1.35, 0.72, 0.20);
  float woken = own ? 1.0 : smoothstep(0.06, 0.45, -uBloom); // it is black and cold at first
  if (p.x > 10.0) {
    // charred stone, and the scorched ground between
    bool ground = p.x > 18.0;
    // the scorch creeps outwards from the fire
    float left = (own ? wide : -uBloom * 3.2) - length(p - vec2(21.5, 0.40)) - (texture2D(uNoise, p * 0.8).r - 0.5) * (own ? 0.34 : 0.5) - (own ? (texture2D(uNoise, p * 3.1 + 0.2).g - 0.5) * 0.16 : 0.0);
    if (ground && left < 0.0) discard;
    vec2 v = grownVeins(p * (ground ? 3.1 : 3.6), ground ? 0.024 : 0.021);
    float ash = texture2D(uNoise, p * 1.3).g;
    col *= 0.45 + 1.1 * ash;
    // grey ash has drifted over it in places
    col = mix(col, vec3(0.115, 0.100, 0.092), smoothstep(0.52, 0.70, texture2D(uNoise, p * 0.55 + 0.7).r) * (ground ? 0.6 : 0.35));
    col = mix(col, vec3(0.012, 0.009, 0.008), v.x);
    // (at its edge it thins out into the beaten earth)
    float burnt = own && ground ? smoothstep(0.0, 0.15, left) : 1.0;
    col = mix(vec3(0.150, 0.088, 0.046) * (0.7 + 0.6 * ash), col, burnt);
    glow = (mix(ember, heart, v.x * 0.22) * v.x * 0.95 + ember * v.y * 0.09) * beat * woken * burnt;
    return;
  }
  vec3 n = normalize(cross(dFdx(at), dFdy(at))), wn = normalize((vec4(n, 0.0) * viewMatrix).xyz), toEye = normalize((vec4(-at, 0.0) * viewMatrix).xyz);
  // the break in it is never quite flat: shallow shells, like the inside of a mussel
  float shell = texture2D(uNoise, p * vec2(0.12, 0.9)).r;
  wn = normalize(wn + (vec3(shell, texture2D(uNoise, p.yx * 0.8).g, texture2D(uNoise, p * 0.6 + 0.4).b) - 0.5) * 0.34);
  float facing = max(dot(wn, toEye), 0.0), fres = 0.075 + 0.925 * pow(max(1.0 - facing, 0.0), 4.0);
  vec3 sky = grownSky(reflect(-toEye, wn), 60.0);
  glow = mix(vec3(dot(sky, vec3(0.3, 0.5, 0.2))), sky, 0.35) * fres * 0.75; // (smoky glass: it greys whatever it gives back)
  // violet where the light gets a little way in, at the thin edges
  col = mix(col, vec3(0.060, 0.052, 0.070), pow(max(1.0 - facing, 0.0), 2.0) * 0.8);
  float low = smoothstep(0.85, 0.10, fract(p.y / 4.0) * 4.0 - 0.5 + (shell - 0.5) * 0.7); // hot at its root, cold at its tip
  if (own) low = max(low, 0.72);
  // its edges are where the light catches: hard, thin and pale
  float across = fract(p.x), rim = min(across, 1.0 - across), edge = smoothstep(max(0.02 + 0.07 * shell, fwidth(p.x) * 0.9), 0.0, rim) * (own ? 0.15 + 0.85 * smoothstep(0.44, 0.62, texture2D(uNoise, vec2(floor(p.x + 0.5) * 0.37, p.y * 0.55)).r) : 1.0);
  glow *= vec3(1.08, 1.0, 0.86);
  col *= vec3(1.05, 1.0, 0.80);
  glow += (vec3(0.045, 0.043, 0.040) + (dot(uSunCol, vec3(0.10)) * vec3(1.0, 0.95, 0.86) * smoothstep(0.0, 0.9, dot(wn, uSun)) + dot(uSkyTop, vec3(0.16))) * smoothstep(0.40, 0.66, shell)) * edge * smoothstep(0.6, 0.2, fwidth(p.x));
  vec2 v = own ? grownVeins(vec2(p.x * 0.62, p.y * 2.3), 0.013) : grownVeins(vec2(p.x * 0.72, p.y * 2.6), 0.034);
  glow += (mix(ember, heart, v.x * 0.26) * v.x * 1.05 + ember * v.y * 0.13) * beat * low * woken;
}`;

/**
 * Give a vertex-coloured material the texture of what each face is made of (needs `surf`). With
 * `tribe`, parts whose `tint` is 1 take the instance's colour: dyed straw, cloth and flags all over,
 * painted walls and shields only where the paint is.
 */
export function surfaced<T extends Material>(m: T, tribe = false): T {
  return extendShader(m, 'surf' + tribe, (sh) => {
    sh.uniforms.uTimeC = groundUniforms.uTime;
    sh.uniforms.uSurf = uSurf;
    sh.uniforms.uLit = uLit;
    if (tribe) Object.assign(sh.uniforms, { uBloom, uGift, uGulp, uWade, uNoise: groundUniforms.uNoise, uSkyTop: skyUniforms.uTop, uSkyRim: skyUniforms.uHorizon, uSun: skyUniforms.uSun, uSunCol: skyUniforms.uSunCol });
    sh.uniforms.uLand = groundUniforms.uLand;
    sh.uniforms.uCursor = markUniforms.uCursor;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
attribute vec3 surf;
${tribe ? `attribute float tint;\n${SPROUT_PARS}` : ''}
uniform float uTimeC;
varying vec2 vSurfUv;
varying float vFold;
flat varying float vSurfK, vHouse;
flat varying vec2 vSoul;
uniform sampler2D uLand;
uniform vec4 uCursor;
varying vec3 vTribe;
${tribe ? CUT_VERTEX : ''}`)
      .replace('#include <color_vertex>', /* glsl */ `#include <color_vertex>
vTribe = vec3(0.10, 0.045, 0.02);
vHouse = 0.0;
vSoul = vec2(0.0);
#ifdef USE_INSTANCING
  // how its people feel about you, and whether it is about to come down (see the jagged ring in border.ts)
  { vec2 at = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz, off = mod(at - uCursor.xy + ${WORLD / 2}.0, ${WORLD}.0) - ${WORLD / 2}.0;
    vSoul = vec2(textureLod(uLand, at / ${WORLD}.0, 0.0).r * 2.55 - 1.28, uCursor.w > 2.5 && dot(off, off) < 0.16 ? 1.0 : 0.0); }
  // (each house's own number, the same whichever side of the wrap it is drawn on)
  vHouse = fract(sin(dot(floor(mod(instanceMatrix[3].xz, ${WORLD}.0) * 4.0 + 0.5), vec2(12.9898, 78.233))) * 43758.5453);
#endif
${tribe ? 'vCut = -9.0;' : ''}
#ifdef USE_INSTANCING_COLOR
  vColor.rgb = color;
${tribe ? `  float built = floor(instanceColor.r * 0.5);
  vec3 dye = vec3(instanceColor.r - built * 2.0, instanceColor.gb);
  // some bays go up ahead of others
  vCut = built > 0.5 ? position.y - (built - 1.0) / 64.0 + (sin(floor(atan(position.x, position.z) * 3.5) * 12.9) * 0.018 + sin(position.x * 9.0 + position.z * 7.0) * 0.014) : -9.0;
  // painted patterns are tinted dab by dab, in the fragment shader
  if (tint > 0.5) {
    if (surf.z > 8.5) vTribe = dye;
    else {
      // some have dyed their straw and cloth lately, on others the sun has faded it
      float faded = fract(vHouse * 13.0);
      vTribe = vec3(-1.0); // (no moss on dyed straw)
      vColor.rgb *= mix(dye, vec3(dot(dye, vec3(0.3, 0.5, 0.2))) * vec3(1.15, 1.10, 1.0) + dye * 0.35, faded * faded * 0.55);
    }
  }` : '  vColor.rgb *= instanceColor.rgb;'}
#endif`)
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>${tribe ? SPROUT : ''}
vSurfUv = surf.xy;
vSurfK = surf.z;
vFold = 0.0;
if (surf.z > 4.5 && surf.z < 5.5) {
  // ripples run out along the cloth, growing towards the free end
  float ph = surf.x * 7.0 - uTimeC * 5.2 + surf.y * 1.1 + position.x * 3.0;
#ifdef USE_INSTANCING
  ph += dot(instanceMatrix[3].xz, vec2(1.7, 2.3));
#endif
  float sway = surf.x * 0.05;
  transformed.z += sway * (sin(ph) + 0.35 * sin(ph * 1.9 + 1.3));
  transformed.y += surf.x * surf.x * (0.012 * sin(ph * 0.5) - 0.018);
  vFold = cos(ph) * min(1.0, surf.x * 2.0);
}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
uniform mediump sampler2DArray uSurf;
uniform float uLit, uTimeC;
varying vec2 vSurfUv;
varying float vFold;
flat varying float vSurfK, vHouse;
flat varying vec2 vSoul;
varying vec3 vTribe;
${tribe ? `varying float vCut;\n${GROWN_GLSL}` : ''}
${GRACE_GLSL}
vec2 surfSlope = vec2(0.0);
float surfRelief = 0.0;
vec3 surfGlow = vec3(0.0);`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
${tribe ? '  if (vCut > -1.0 && vCut > texture(uSurf, vec3(vSurfUv * 0.5, 0.0)).r * 0.04 - 0.02) discard;' : ''}
  {
    int k = int(vSurfK + 0.5);
    // which layer, how strongly its light and dark show, and how deep its relief is
    vec3 is = k == 1 ? vec3(0.0, 1.15, 1.0) : k == 2 ? vec3(1.0, 1.1, 0.75) : k == 3 ? vec3(2.0, 1.1, 0.95) : k == 4 || k == 9 ? vec3(3.0, 0.8, 0.65)
      : k == 5 || k == 6 || k == 11 ? vec3(4.0, 0.7, 0.5) : k == 7 ? vec3(5.0, 1.0, 0.4) : k == 8 ? vec3(6.0, 1.15, 1.1) : vec3(0.0);
    if (is.y > 0.0) {
      vec2 at = vSurfUv * (k == 5 || k == 11 ? 1.3 : 1.0);
      vec4 s = texture(uSurf, vec3(at, is.x));
      float big = k == 7 ? 0.56 : texture(uSurf, vec3(vSurfUv * 0.21 + 0.37, k == 1 ? 3.0 : is.x)).r;
      diffuseColor.rgb *= max(0.10, 1.0 + (s.r / 0.56 - 1.0) * is.y) * (0.62 + 0.68 * big);
      surfSlope = (s.ba - 0.502) * 2.0;
      surfRelief = is.z;
      // no two houses are quite the same: this one's thatch is newer, that one's walls were daubed with redder earth
      if (k == 1) diffuseColor.rgb *= mix(vec3(1.10, 1.03, 0.90), vec3(0.93, 0.88, 0.82), vHouse);
      if (k == 4) diffuseColor.rgb *= mix(vec3(1.06, 1.02, 0.97), vec3(0.98, 0.84, 0.72), fract(vHouse * 7.0));
      // old straw greys where the weather gets at it, and stone catches lichen
      if (k == 1) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.333))) * vec3(1.10, 1.0, 0.86), smoothstep(0.52, 0.70, big) * 0.16);
      if (k == 3) diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.90, 1.02, 0.66), smoothstep(0.54, 0.68, big) * 0.6);
      if (k == 9) {
        float paint = texture(uSurf, vec3(vSurfUv, 7.0)).r;
        diffuseColor.rgb = mix(diffuseColor.rgb, vTribe * (0.72 + 0.5 * s.r) * min(1.75, dot(vColor.rgb, vec3(0.42)) * 3.1), paint * 0.93);
      }
      if (k == 5 || k == 11) {
        // a cream border and a painted sun on dyed cloth (light and dark along its folds), or the other way round on a hide
        vec2 q = k == 5 ? (vSurfUv - vec2(0.42, 0.5)) * vec2(1.5, 1.0) : (vSurfUv - 0.5) * 0.92;
        float r = length(q), fw = fwidth(r) + 0.004, ray = abs(sin(atan(q.y, q.x) * 4.0));
        float mark = max(smoothstep(0.15 + fw, 0.15 - fw, r), smoothstep(0.205 - fw, 0.205 + fw, r) * smoothstep(0.30 + fw, 0.30 - fw, r) * smoothstep(0.38, 0.5, ray + (0.30 - r) * 1.2));
        float hem = k == 5 ? smoothstep(0.405, 0.43, abs(vSurfUv.y - 0.5)) : smoothstep(0.37 - fw, 0.37 + fw, r);
        vec3 cream = vec3(0.80, 0.66, 0.42);
        if (k == 5) diffuseColor.rgb = mix(diffuseColor.rgb, cream * (0.6 + 0.7 * s.r), max(mark, hem) * 0.92) * (1.0 + vFold * 0.3);
        else diffuseColor.rgb = mix(diffuseColor.rgb, vTribe * (0.6 + 0.9 * s.r), max(mark, hem) * 0.94);
      }
    }
    if (k == 12) {
      // spirals cut in the shrine's stones: the tribe's colour, breathing slowly, and bright after dark
      float breath = 0.75 + 0.25 * sin(uTimeC * 0.9 + vSurfUv.y * 5.0);
      vec3 hue = vTribe / max(max(vTribe.r, vTribe.g), max(vTribe.b, 0.02));
      diffuseColor.rgb = vTribe * 1.2;
      surfGlow = mix(hue, vec3(1.0), 0.10) * (0.10 + 1.25 * uLit) * breath;
    }
    if (k == 10) {
      // lamplight indoors: brightest low in the middle, flickering a little, and a few houses go to bed early
      vec2 q = (vSurfUv - vec2(0.5, 0.36)) * vec2(1.25, 0.9);
      float flick = 0.93 + 0.07 * sin(uTimeC * (5.0 + vHouse * 3.0) + vHouse * 40.0) * sin(uTimeC * 2.3 + vHouse * 9.0);
      surfGlow = mix(vec3(1.0, 0.36, 0.09), vec3(1.0, 0.72, 0.34), exp(-dot(q, q) * 5.0)) * (0.35 + 1.15 * exp(-dot(q, q) * 4.0)) * uLit * flick;
      // by day, a little of the floor shows
      diffuseColor.rgb *= 1.0 + 1.6 * smoothstep(0.35, 0.0, vSurfUv.y);
    }
${tribe ? `    if (k == 13) grownWater(vSurfUv, -vViewPosition, diffuseColor.rgb, surfGlow);
    if (k == 14) grownGlass(vSurfUv, -vViewPosition, diffuseColor.rgb, surfGlow);
    // the working edge: straw and timber freshly cut, and pale all through
    if (vCut > -1.0) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.45, 0.22), 0.75 * smoothstep(-0.11, -0.02, vCut));` : ''}
${tribe ? `    // under a well loved one the walls are freshly limewashed, the paint is bright, and moss and small flowers take root in the thatch
    float grace = gGrace(vSoul.x);
    if (grace > 0.0) {
      if (k == 4) diffuseColor.rgb = mix(diffuseColor.rgb, dot(diffuseColor.rgb, vec3(0.32, 0.5, 0.18)) * vec3(1.26, 1.22, 1.13), 0.75 * grace);
      if (k == 1 && vTribe.x >= 0.0) {
        float green = texture(uSurf, vec3(vSurfUv * 0.13 + vHouse * 3.0, 3.0)).r * 0.65 + texture(uSurf, vec3(vSurfUv * 0.5 + 0.2, 3.0)).r * 0.35, patch_ = smoothstep(0.60 - 0.06 * grace, 0.68 - 0.06 * grace, green) * grace;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.20, 0.33, 0.07) * (0.5 + 0.9 * dot(diffuseColor.rgb, vec3(0.5))), patch_ * 0.72);
        vec2 cell = vSurfUv * 5.6, id = floor(cell);
        vec3 q = fract(vec3(id.xyx + floor(vHouse * 90.0)) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); q = fract((q.xxy + q.yzz) * q.zyx);
        vec2 off = fract(cell) - 0.25 - 0.5 * q.xy;
        float r = length(off), wide = 0.20 + 0.06 * sin(atan(off.y, off.x + 1e-5) * 5.0 + q.z * 6.0), soft = max(0.03, fwidth(cell.x) + fwidth(cell.y)), here = step(q.z, 0.75 * grace * smoothstep(0.50, 0.66, green));
        vec3 petal = q.x > 0.45 ? vec3(0.95, 0.93, 0.86) : q.x > 0.2 ? vec3(0.95, 0.55, 0.62) : vec3(0.97, 0.72, 0.18);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(petal, vec3(0.88, 0.55, 0.06), smoothstep(0.09 + soft, 0.07, r)), here * smoothstep(wide + soft, wide - soft, r) * min(1.0, 0.35 / soft));
      }
    }` : ''}
    if (k == 4 && vSurfUv.x > 25.0) {
      // the wall behind the Baths, in the light of its four lanterns (baths() in comforts.py)
      vec4 off = (vec4(-1.16, -0.28, 0.34, 1.18) + 28.0 - vSurfUv.x) * 1.7, near = exp(-(off * off + (vSurfUv.y - 0.74) * (vSurfUv.y - 0.74) * 3.4) * 4.0);
      float flick = 0.94 + 0.06 * sin(uTimeC * 6.1 + vHouse * 40.0) * sin(uTimeC * 2.3);
      surfGlow += diffuseColor.rgb * vec3(1.0, 0.50, 0.17) * (0.06 + 0.85 * min(1.0, dot(near, vec4(1.0)))) * uLit * flick;
    }
    // under a feared god everything is sooty and faded, worst down by the ground; what is about to fall is lit red
    float soot = clamp(-vSoul.x * 1.25 - 0.1, 0.0, 1.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, dot(diffuseColor.rgb, vec3(0.32, 0.5, 0.18)) * vec3(0.66, 0.60, 0.57), soot * (k == 5 || k == 6 ? 0.62 : 0.42));
    if (vSoul.y > 0.5) { float beat = 0.5 + 0.2 * sin(uTimeC * 6.0); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.75, 0.10, 0.05), beat); surfGlow += vec3(0.30, 0.03, 0.01) * beat; }
  }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += surfGlow;')
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
  if (surfRelief > 0.0) {
    // the texture's slopes, turned into the view by the face's own uv directions
    vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition);
    vec2 ux = dFdx(vSurfUv), uy = dFdy(vSurfUv);
    vec3 r1 = cross(py, normal), r2 = cross(normal, px), tu = r1 * ux.x + r2 * uy.x, tv = r1 * ux.y + r2 * uy.y;
    float len = inversesqrt(max(max(dot(tu, tu), dot(tv, tv)), 1e-20));
    normal = normalize(normal - (tu * surfSlope.x + tv * surfSlope.y) * len * surfRelief);
  }`);
  });
}
