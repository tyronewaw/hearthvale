import { grace, GRACE_GLSL } from './faces';
import {
  Color, DataTexture, DataUtils, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, RGFormat, RedFormat,
  RepeatWrapping, SRGBColorSpace, UnsignedByteType, Vector3, Vector4, type Texture,
} from 'three';
import { buildNet, roadAt } from '../sim/roads';
import { Rng, hash2 } from '../sim/rng';
import { sizeOf, storeSpots } from '../sim/village';
import { CHUNK, CHUNKS, N, idx, tdist, wd, wrap, type State } from '../sim/world';
import { ROAD_GLSL, RoadMap, roadUniforms } from './roads';
import { SUB, WATER_Y, surfaceY } from './scale';
import { Spread } from './spread';

/** Samples round the planet in the height map: the drawn mesh's own grid. */
export const G = N * SUB;
/** Samples round the planet in the shore map. */
const SH = N * 2;
/** How far (in tiles) the shore map reaches out to sea and inland. */
export const SHORE_SEA = 12, SHORE_LAND = 4;

type RGB = readonly [number, number, number];
interface Palette { grass: RGB; dry: RGB; meadow: RGB; high: RGB; rock: RGB; sand: RGB; dirt: RGB; snow: RGB; seabed: RGB; cover: number }

/** Ground colours per season (spring, summer, autumn, winter). `cover` is how much snow lies on open ground. */
const PALS: readonly Palette[] = [
  { grass: [78, 120, 54], dry: [116, 144, 72], meadow: [112, 152, 76], high: [80, 110, 64], rock: [134, 124, 110], sand: [222, 200, 152], dirt: [146, 118, 88], snow: [238, 243, 250], seabed: [120, 150, 128], cover: 0 },
  { grass: [78, 112, 52], dry: [128, 138, 76], meadow: [114, 142, 74], high: [84, 106, 62], rock: [138, 126, 110], sand: [226, 203, 152], dirt: [150, 122, 90], snow: [238, 243, 250], seabed: [120, 150, 128], cover: 0 },
  { grass: [108, 118, 54], dry: [188, 136, 62], meadow: [158, 146, 74], high: [124, 98, 58], rock: [132, 118, 104], sand: [216, 192, 146], dirt: [138, 104, 70], snow: [238, 243, 250], seabed: [116, 142, 126], cover: 0 },
  { grass: [128, 136, 108], dry: [156, 152, 122], meadow: [160, 164, 140], high: [120, 126, 112], rock: [130, 128, 130], sand: [200, 192, 176], dirt: [140, 122, 104], snow: [226, 234, 246], seabed: [104, 130, 132], cover: 1 },
];
const KEYS = ['grass', 'dry', 'meadow', 'high', 'rock', 'sand', 'dirt', 'snow', 'seabed'] as const;

/** A tileable 256² noise texture: soft blobs, finer blobs, grain and stretched fibres in r, g, b, a. */
function noiseTexture(): DataTexture {
  const S = 256, R = new Rng(4711), data = new Uint8Array(S * S * 4);
  const layer = (cx: number, cy: number): ((x: number, y: number) => number) => {
    const g = new Float32Array(cx * cy);
    for (let i = 0; i < g.length; i++) g[i] = R.next();
    return (x, y) => {
      const u = (x / S) * cx, v = (y / S) * cy, x0 = Math.floor(u), y0 = Math.floor(v);
      let a = u - x0, b = v - y0;
      a = a * a * a * (a * (a * 6 - 15) + 10);
      b = b * b * b * (b * (b * 6 - 15) + 10);
      const at = (p: number, q: number) => g[(q % cy) * cx + (p % cx)]!;
      return (at(x0, y0) * (1 - a) + at(x0 + 1, y0) * a) * (1 - b) + (at(x0, y0 + 1) * (1 - a) + at(x0 + 1, y0 + 1) * a) * b;
    };
  };
  const fbm = (cx: number, cy: number, oct: number) => {
    const ls = Array.from({ length: oct }, (_, i) => layer(cx << i, cy << i));
    return (x: number, y: number) => {
      let s = 0, w = 0, k = 1;
      for (const l of ls) {
        s += l(x, y) * k;
        w += k;
        k *= 0.55;
      }
      return s / w;
    };
  };
  const f = [fbm(4, 4, 5), fbm(8, 8, 5), fbm(32, 32, 3), fbm(4, 64, 2)];
  for (let ch = 0; ch < 4; ch++) {
    const v = new Float32Array(S * S);
    let lo = 1, hi = 0;
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const n = f[ch]!(x, y);
        v[y * S + x] = n;
        if (n < lo) lo = n;
        if (n > hi) hi = n;
      }
    for (let i = 0; i < v.length; i++) data[i * 4 + ch] = Math.round(((v[i]! - lo) / (hi - lo)) * 255);
  }
  const t = new DataTexture(data, S, S, RGBAFormat, UnsignedByteType);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

function mapTexture(data: Uint16Array<ArrayBuffer> | Uint8Array<ArrayBuffer>, size: number, two: boolean): DataTexture {
  const t = new DataTexture(data, size, size, two ? RGFormat : RedFormat, data instanceof Uint16Array ? HalfFloatType : UnsignedByteType);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = t.minFilter = LinearFilter;
  t.generateMipmaps = false;
  return t;
}

/** What miracles have done to the ground (scars.ts): soot, wet, firelight and holy light; rings of light running out; and when each tile's tree sprang up. */
export const wonderUniforms = {
  uWonder: { value: null as Texture | null },
  uBorn: { value: null as Texture | null },
  uRingAt: { value: [0, 1, 2, 3].map(() => new Vector4()) },
  uRingCol: { value: [0, 1, 2, 3].map(() => new Vector3()) },
  uRings: { value: 0 },
};

/** Shared by every material that needs to know the ground: the terrain, the grass and the sea. */
export const groundUniforms = {
  uNoise: { value: null as Texture | null },
  uHeight: { value: null as Texture | null },
  uShoreD: { value: null as Texture | null },
  uWear: { value: null as Texture | null },
  /** Which way the grass has been laid by the hand (see nap.ts). */
  uNap: { value: null as Texture | null },
  uLand: { value: null as Texture | null },
  uTime: { value: 0 },
  uPal: { value: KEYS.map(() => new Vector3()) },
  uCover: { value: 0 },
  /** 1 at night: the flowers of a well loved land keep a little light of their own. */
  uNight: { value: 0 },
  ...roadUniforms,
  ...wonderUniforms,
};

/** GLSL: what miracles have left here, and the light they throw on the ground. */
export const WONDER_GLSL = /* glsl */ `
uniform sampler2D uWonder;
uniform vec4 uRingAt[4];
uniform vec3 uRingCol[4];
uniform int uRings;
// soot, wet, firelight, holy light
vec4 gWonder(vec2 p) { return textureLod(uWonder, p / ${N}.0, 0.0); }
vec3 ringLight(vec2 p) {
  vec3 c = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    if (i >= uRings) break;
    vec2 d = mod(p - uRingAt[i].xy + ${N / 2}.0, ${N}.0) - ${N / 2}.0;
    // (a clean ring is marked by a width below nothing; any other has a torn front that runs further here than there)
    float rag = step(0.0, uRingAt[i].w), w = max(abs(uRingAt[i].w), 0.01);
    vec4 n = textureLod(uNoise, p * ${8 / N}, 0.0), m = textureLod(uNoise, p * ${32 / N}, 0.0);
    float tear = (n.r - 0.5) * 1.5 + (m.g - 0.5) * 0.7, r = length(d) - uRingAt[i].z * (1.0 + rag * 0.62 * tear);
    // a front with a long, soft wake behind it
    c += uRingCol[i] * (r > 0.0 ? smoothstep(w * mix(0.22, 0.75, rag), 0.0, r) : pow(max(0.0, 1.0 + r / (w * 2.2)), 3.0)) * mix(1.0, smoothstep(0.30, 0.66, m.r * 0.55 + n.g * 0.45), rag);
  }
  return c;
}
// what the ground gives back of a miracle's light: warm and unsteady by a fire, pale gold in veins where it is holy
vec3 wonderLight(vec2 p, vec3 albedo, vec4 w, vec4 nMid, vec4 nFine) {
  // (its own colour more than the grass's, or firelight on green comes out yellow and gold comes out lime)
  vec3 pale = mix(albedo, vec3(dot(albedo, vec3(0.3, 0.6, 0.1))) * 1.25, 0.82);
  vec3 c = ringLight(p) * (0.2 + 2.2 * pale);
  c += (pale * 4.0 + 0.02) * vec3(1.0, 0.27, 0.04) * w.b * w.b * 0.85;
  float vein = pow(max(0.0, 1.0 - abs(nMid.r + nFine.g * 0.15 - 0.57 + 0.1 * sin(uTime * 1.3 + p.x)) * 5.0), 2.0);
  c += (pale * 1.5 + 0.06) * vec3(1.0, 0.76, 0.36) * w.a * (0.75 + 0.7 * vein);
  return c;
}
`;

/** GLSL: map lookups and the ground's painted colour, periodic in the planet's size. */
export const GROUND_GLSL = /* glsl */ `
#ifndef PETAL
#define PETAL 0.0
#define PETAL_FAR 0.0
#define PETAL_WIDE 0.0
#endif
uniform sampler2D uNoise, uHeight, uShoreD, uWear, uNap, uLand;
uniform vec3 uPal[9];
uniform float uCover, uTime, uNight;
#define GLIMMER vec3(0.15, 0.17, 0.24)
// the light the flowers here give of themselves (set by groundColour)
vec3 gGlim = vec3(0.0);
const float GN = ${N}.0;
vec2 gHeight(vec2 p) { return textureLod(uHeight, (p + ${(0.5 / SUB).toFixed(4)}) / GN, 0.0).rg; }
float gShore(vec2 p) { return textureLod(uShoreD, (p + 0.25) / GN, 0.0).r; }
// how the land feels about its god: -1 dread to 1 love (sim/land.ts)
float gLand(vec2 p) { return textureLod(uLand, p / GN, 0.0).r * 2.55 - 1.28; }
// ... as it is painted: it runs out in tongues, wide ones you see from high up and small ones within them
float gSoul(vec2 p, vec4 nBig, vec4 nMid) { return gLand(p + (nBig.gr - 0.5) * 9.0 + (nMid.rb - 0.5) * 3.0); }
// ... and how near heaven it has come, where the wild flowers stand thick, and the colour each drift keeps to
${GRACE_GLSL}
float gDrift(vec4 nBig, vec4 nMid, float love, float grace) { float lo = 0.52 - 0.13 * grace; return smoothstep(lo, lo + 0.14, nBig.b * 0.3 + nMid.r * 0.7 + love * 0.05); }
vec3 gPetal(vec4 nBig, vec2 rnd) { return nBig.r + (rnd.x - 0.5) * 0.1 > 0.52 ? vec3(0.95, 0.92, 0.84) : nBig.g + (rnd.y - 0.5) * 0.1 > 0.5 ? vec3(0.93, 0.55, 0.62) : vec3(0.97, 0.70, 0.17); }
vec2 gWear(vec2 p) { return textureLod(uWear, (p + ${(0.5 / SUB).toFixed(4)}) / GN, 0.0).rg; }
${ROAD_GLSL}
${WONDER_GLSL}
vec2 gNap(vec2 p) { vec2 n = textureLod(uNap, p / GN, 0.0).rg * 2.0 - 1.004; return n * step(0.0225, dot(n, n) * 9.0); }
// Returns the colour; mask.x is how much grass can grow here, mask.y how rocky it is, mask.z how deep the snow lies.
vec3 groundColour(vec2 p, float y, float ny, float flatness, vec4 nBig, vec4 nMid, vec4 nFine, out vec3 mask) {
  // (the turf goes just ahead of the paving as a road is laid)
  vec2 way = gRoad(p);
  float shore = gShore(p), road = mix(way.x, 1.0, smoothstep(0.0, uFray + 0.001, way.y - uLay - uFray * 0.6 + (nFine.g - 0.5) * uFray)), verge = smoothstep(0.34, 0.56, road + (nFine.g - 0.5) * 0.12);
  vec2 wear = gWear(p);
  vec3 grass = mix(uPal[0], uPal[1], smoothstep(0.28, 0.78, nBig.r * 0.7 + nMid.g * 0.3));
  grass = mix(grass, uPal[2], flatness * (0.35 + 0.35 * nBig.g));
  grass = mix(grass, uPal[3], smoothstep(1.6, 3.6, y + (nMid.r - 0.5)));
  // where you are loved the turf is lush and bright; where you are feared it dries, then blackens in patches
  float soul = gSoul(p, nBig, nMid);
  soul *= smoothstep(0.02, 0.1, abs(soul));
  float love = clamp(soul * 1.25, 0.0, 1.0), dread = clamp(-soul * 1.25, 0.0, 1.0);
  grass = mix(grass, mix(vec3(0.125, 0.240, 0.040), vec3(0.265, 0.390, 0.085), clamp(flatness * 0.35 + (nMid.g - 0.5) * 1.3 + nBig.g * 0.5, 0.0, 1.0)), love * 0.75);
  grass = mix(grass, mix(vec3(0.200, 0.172, 0.112), vec3(0.262, 0.232, 0.168), flatness), min(1.0, dread * 1.7) * 0.85);
  // scorched patches with torn edges: rust round the rim, then charred stubble with ash caught in it
  float char0 = nBig.g * 0.45 + nMid.r * 0.55 + (nFine.g - 0.5) * 0.24 + (nFine.b - 0.5) * 0.14 + 0.32 - dread * 0.46, dire = smoothstep(0.15, 0.6, dread);
  float burnt = smoothstep(0.515, 0.475, char0) * dire;
  grass = mix(grass, vec3(0.150, 0.082, 0.046), smoothstep(0.60, 0.50, char0) * dire * 0.75);
  vec3 cinder = mix(vec3(0.058, 0.049, 0.047), vec3(0.030, 0.025, 0.025), smoothstep(0.35, 0.65, nFine.r));
  cinder = mix(cinder, vec3(0.205, 0.192, 0.186), smoothstep(0.60, 0.74, nFine.g * 0.6 + nMid.b * 0.4) * 0.7);
  grass = mix(grass, cinder, burnt * 0.92);
  grass *= 0.84 + 0.32 * nMid.g;
  // rock and scree on steep ground and high up, banded like bedded stone
  float steep = 1.0 - ny + (nMid.r - 0.5) * 0.14 + smoothstep(2.6, 4.4, y) * 0.12;
  float rocky = smoothstep(0.215, 0.3, steep) * smoothstep(0.75, 1.3, y);
  vec3 bank = uPal[6] * (0.72 + 0.4 * nMid.g);
  // beds of stone: pale ledges with dark, broken cracks between them
  float bed = abs(fract(y * 2.6 + nBig.r * 1.4 + (nMid.g - 0.5) * 0.9) * 2.0 - 1.0);
  float alp = y + (nMid.r - 0.5) * 1.1 + (nFine.g - 0.5) * 0.5;
  float scree = smoothstep(3.35, 4.0, alp) * 0.85;
  // the bare tops are cold grey stone, split by a few long cracks, with paler faces where the frost has been at it
  vec3 stone = mix(uPal[4], vec3(dot(uPal[4], vec3(0.33))) * vec3(1.16, 1.14, 1.12), scree);
  float crack = min(abs(nMid.r - 0.52), abs(nBig.g - 0.47) * 1.6);
  stone *= mix(1.0, mix(0.5, 1.06, smoothstep(0.0, 0.03, crack)), 0.35 + 0.5 * scree);
  vec3 rock = stone * (0.66 + 0.5 * nMid.g) * (0.93 + 0.14 * nFine.b) * mix(0.62, 1.12, smoothstep(0.08, 0.5, bed + (nFine.g - 0.5) * 0.5));
  vec3 c = mix(grass, bank, smoothstep(0.17, 0.225, steep) * smoothstep(0.6, 1.0, y) * 0.55);
  // alpine ground: heath thins to scree and bare stone below the snow line
  rocky = max(rocky, scree);
  c = mix(c, rock, rocky);
  // trodden earth: yards and paths, ragged at the edges
  float tread = wear.r + (nMid.g - 0.5) * 0.46 + (nFine.g - 0.5) * 0.34 + (nFine.b - 0.5) * 0.24;
  float worn = smoothstep(0.42, 0.53, tread);
  vec3 dirt = uPal[6] * (0.74 + 0.36 * nMid.g) * (0.82 + 0.36 * nFine.b);
  // pale where feet have packed it hard, dark and crumbly along the turf's edge
  dirt *= mix(0.74, 1.08, smoothstep(0.5, 0.95, tread));
  dirt = mix(dirt * mix(vec3(1.0), vec3(1.16, 1.1, 0.98), love), dirt * vec3(0.42, 0.39, 0.40), dread * 0.8);
  // the grass beside a path is trampled and dry before it gives way
  c = mix(c, uPal[1] * (0.62 + 0.3 * nFine.g), smoothstep(0.2, 0.46, tread) * 0.5 * (1.0 - rocky) * (1.0 - dread));
  c = mix(c, dirt, worn * 0.95);
  // snow lies on open ground in winter, and on the highest peaks all year
  float peak = smoothstep(3.98, 4.5, y + (nBig.g - 0.5) * 1.1 + (nMid.r - 0.5) * 0.7 + (nFine.g - 0.5) * 0.3 - steep * 1.9);
  float snow = max(peak, uCover * (1.0 - love * 0.9 * smoothstep(0.605, 0.635, nMid.g * 0.7 + nBig.r * 0.3 + (nFine.g - 0.5) * 0.1)) * (1.0 - burnt * smoothstep(0.40, 0.50, nFine.g * 0.5 + nMid.g * 0.5)) * (1.0 - dread * 0.25) * smoothstep(0.34, 0.2, steep) * (1.0 - worn * 0.75) * smoothstep(0.1, 0.4, nMid.r + 0.25));
  // beach: sand near the sea while the ground is low
  float beach = smoothstep(-1.75, -0.85, shore + (nMid.r - 0.5) * 1.3) * smoothstep(1.0, 0.62, y);
  beach = max(beach, smoothstep(0.42, 0.3, y));
  vec3 sand = uPal[5] * (0.86 + 0.2 * nMid.g) * (0.94 + 0.12 * nFine.b);
  c = mix(c, sand, beach);
  snow *= 1.0 - beach * smoothstep(0.62, 0.3, y);
  c = mix(c, uPal[7] * mix(vec3(0.62, 0.7, 0.84), vec3(0.94), smoothstep(0.2, 0.75, nMid.g * 0.6 + nBig.g * 0.4)) * mix(vec3(1.0), vec3(0.66, 0.63, 0.63), dread * (0.55 + 0.6 * (nFine.r - 0.5))), snow);
  float grace = gGrace(soul);
  // loved ground flowers: drifts of white, pink and gold, thick here and thin there
  if (love > 0.12) {
    vec2 cell = p * 4.0 + (nMid.gb - 0.5) * 1.2, id = floor(cell);
    vec3 q = fract(vec3(mod(id, GN * 4.0).xyx) * vec3(0.1031, 0.1030, 0.0973));
    q += dot(q, q.yzx + 33.33);
    vec3 rnd = fract((q.xxy + q.yzz) * q.zyx);
    float drift = gDrift(nBig, nMid, love, grace);
    float open = smoothstep(0.12, 0.45, love) * (1.0 - rocky) * (1.0 - beach) * (1.0 - snow) * (1.0 - smoothstep(0.2, 0.42, tread)) * (1.0 - wear.g) * verge;
    float d = length(fract(cell) - 0.24 - 0.52 * rnd.xy);
    // each drift keeps to a colour or two; from far off it melts into a soft wash of them
    vec3 petal = gPetal(nBig, rnd.xy);
    float bloom = step(rnd.z, drift * 0.85 + 0.004) * open * (1.0 - PETAL_FAR);
    // (in clumps with green between them: an even wash looks like a stain)
    vec2 tuft = p * 2.5 + (nMid.rg - 0.5) * 0.8, tid = floor(tuft);
    vec3 t = fract(vec3(mod(tid, GN * 2.5).xyx) * vec3(0.1031, 0.1030, 0.0973));
    t += dot(t, t.yzx + 33.33);
    t = fract((t.xxy + t.yzz) * t.zyx);
    // (gathered: thick in some places and hardly any in others, or they stand in rows like a printed pattern)
    float thick = smoothstep(0.40, 0.62, nMid.b * 0.6 + nFine.g * 0.4);
    float clump = step(t.z, drift * (0.1 + 0.9 * thick) * (0.5 + 0.4 * grace)) * smoothstep(0.16 + 0.14 * t.y, 0.06 + 0.1 * t.y, length(fract(tuft) - 0.27 - 0.46 * t.xy));
    // (higher still a clump is a pixel or two and would twinkle as you move: there they melt into the drifts they stand in)
    float wide = PETAL_WIDE, far = open * drift * (0.06 + 0.05 * grace + mix(0.55 * clump, 0.2 * thick, wide)) * PETAL_FAR;
    c = mix(c, gPetal(nBig, t.yx), far);
    c = mix(c, mix(petal, vec3(0.85, 0.52, 0.06), smoothstep(0.09, 0.05, d)), bloom * smoothstep(0.1 + 0.12 * rnd.y, 0.06 + 0.1 * rnd.y, d) * PETAL);
    gGlim = petal * GLIMMER * uNight * grace * (bloom * smoothstep(0.16, 0.04, d) * PETAL * 1.6 + far * 0.9);
  }
  // the sea floor, and a dark wet line where the waves reach
  c = mix(c, uPal[8] * (0.8 + 0.4 * nMid.g), smoothstep(-0.25, -0.62, y));
  float damp = smoothstep(0.255, 0.2, y + (nMid.g - 0.5) * 0.06);
  c *= mix(vec3(1.0), vec3(0.72, 0.70, 0.70), damp);
  // pebbles and broken shell along the tide line
  float tide = smoothstep(0.045, 0.0, abs(y - 0.33 - (nBig.r - 0.5) * 0.12)) * smoothstep(0.45, 0.6, nMid.b);
  c = mix(c, mix(vec3(0.2, 0.19, 0.18), vec3(0.62, 0.58, 0.52), step(0.5, nFine.r)), tide * smoothstep(0.66, 0.74, nFine.g) * 0.75);
  // grass pressed flat shows its pale side one way and its shadow the other
  vec2 nap = gNap(p);
  float laid = min(1.0, length(nap)) * (1.0 - beach) * (1.0 - rocky) * (1.0 - worn) * verge;
  c *= 1.0 + laid * (0.27 + 0.2 * dot(nap, vec2(-0.6, -0.8)) + 0.25 * (nFine.g - 0.5)) - 0.75 * laid * (1.0 - laid);
  // what miracles leave: char with torn edges and embers' ash in it, and ground dark with rain
  vec4 wonder = gWonder(p + (nMid.rb - 0.5) * 0.7);
  float sooty = smoothstep(0.24, 0.52, wonder.r + (nFine.g - 0.5) * 0.34 + (nMid.g - 0.5) * 0.34) * (1.0 - 0.45 * beach);
  c = mix(c, vec3(0.17, 0.098, 0.052) * (0.7 + 0.6 * nFine.b), smoothstep(0.08, 0.3, wonder.r + (nFine.g - 0.5) * 0.3) * 0.55);
  c = mix(c, cinder, sooty * 0.93);
  c *= mix(vec3(1.0), vec3(0.56, 0.60, 0.62), smoothstep(0.05, 0.5, wonder.g + (nMid.r - 0.5) * 0.25) * (1.0 - snow * 0.6));
  mask = vec3((1.0 - sooty * 0.94) * (1.0 - beach) * (1.0 - rocky) * (1.0 - snow * 0.92) * (1.0 - smoothstep(0.26, 0.5, tread)) * (1.0 - wear.g) * (1.0 - 0.72 * dread) * verge, rocky, snow);
  return c;
}
`;

/**
 * Maps of the ground shared by the shaders, all periodic round the planet:
 * - heights of the smooth surface (and how level the land is there),
 * - signed distance to the shoreline (for shallows, foam and beaches),
 * - wear: yards and the paths people tread between homes, and where grass can't grow.
 */
export class GroundMaps {
  /** Smooth ground height and flatness on the mesh grid. */
  readonly Y = new Float32Array(G * G);
  readonly F = new Float32Array(G * G);
  private hf = new Uint16Array(G * G * 2);
  private sf = new Uint16Array(SH * SH);
  private wear = new Uint8Array(G * G * 2);
  private soul = new Uint8Array(N * N).fill(128);
  private soulNow = new Float32Array(N * N);
  private soulAt = 0;
  /** Where the roads run. */
  readonly roads = new RoadMap();
  private lTex = mapTexture(this.soul, N, false);
  private hTex = mapTexture(this.hf, G, true);
  private sTex = mapTexture(this.sf, SH, false);
  private wTex = mapTexture(this.wear, G, true);
  /** The paths being worked out, before they are shown. */
  private treading = new Uint8Array(G * G * 2);
  private shoreJob = new Spread();
  private wearJob = new Spread();
  private shoreAt = 0;
  private wearSig = '';
  private wearAt = 0;
  private from = KEYS.map(() => new Vector3());
  private to = KEYS.map(() => new Vector3());
  private season = -1;
  private blend = 1;

  constructor(private S: State) {
    groundUniforms.uNoise.value ??= noiseTexture();
    groundUniforms.uHeight.value = this.hTex;
    groundUniforms.uShoreD.value = this.sTex;
    groundUniforms.uWear.value = this.wTex;
    groundUniforms.uLand.value = this.lTex;
    this.setState(S);
  }

  setState(S: State): void {
    this.S = S;
    for (let c = 0; c < CHUNKS * CHUNKS; c++) this.sample(c);
    this.shoreAt = this.wearAt = 0;
    this.wearSig = '';
    this.wearJob = new Spread();
    this.shoreJob.start(this.bakeShore());
    this.shoreJob.run();
    this.soulNow.set(S.land);
    this.soulAt = 0;
    this.bakeSoul(1);
    this.roads.bake(S, true);
  }

  /** A road was laid or taken up. */
  roadsChanged(still = false): void {
    this.roads.bake(this.S, still);
    this.trodAnew++;
    this.wearSig = 'road'; // (worked out again a little each frame)
    this.wearAt = 0;
  }

  /** Re-sample one chunk's heights after an edit. */
  sample(c: number): void {
    const S = this.S, H = S.h, cx = (c % CHUNKS) * CHUNK, cz = ((c / CHUNKS) | 0) * CHUNK;
    // how level the land round each vertex is: the share of its four tiles that are flat
    const flatAt = (x: number, z: number) => {
      let n = 0;
      for (const [ox, oz] of [[-1, -1], [0, -1], [-1, 0], [0, 0]] as const) {
        const a = H[idx(x + ox, z + oz)]!;
        if (a > 0 && a === H[idx(x + ox + 1, z + oz)] && a === H[idx(x + ox, z + oz + 1)] && a === H[idx(x + ox + 1, z + oz + 1)]) n++;
      }
      return n / 4;
    };
    for (let z = 0; z < CHUNK; z++)
      for (let x = 0; x < CHUNK; x++) {
        const f00 = flatAt(cx + x, cz + z), f10 = flatAt(cx + x + 1, cz + z), f01 = flatAt(cx + x, cz + z + 1), f11 = flatAt(cx + x + 1, cz + z + 1);
        for (let j = 0; j < SUB; j++)
          for (let i = 0; i < SUB; i++) {
            const a = i / SUB, b = j / SUB, k = ((cz + z) * SUB + j) * G + (cx + x) * SUB + i;
            this.Y[k] = surfaceY(S, cx + x + a, cz + z + b);
            this.F[k] = (f00 * (1 - a) + f10 * a) * (1 - b) + (f01 * (1 - a) + f11 * a) * b;
            this.hf[k * 2] = DataUtils.toHalfFloat(this.Y[k]!);
            this.hf[k * 2 + 1] = DataUtils.toHalfFloat(this.F[k]!);
          }
      }
    this.hTex.needsUpdate = true;
    this.shoreAt ||= 1;
  }

  /** Whether the ground here is painted as beach (much as `groundColour` decides it), so nothing green should grow. */
  sandy(x: number, z: number, y: number): boolean {
    if (y < 0.4) return true;
    const i = ((Math.round(x * 2) % SH) + SH) % SH, j = ((Math.round(z * 2) % SH) + SH) % SH;
    return y < 0.9 && DataUtils.fromHalfFloat(this.sf[j * SH + i]!) > -1.6;
  }

  /** The land's feelings, eased towards what they are now, so a mark spreads rather than appears. */
  private bakeSoul(k: number): void {
    const to = this.S.land, now = this.soulNow;
    let still = true;
    for (let i = 0; i < now.length; i++) {
      const d = to[i]! - now[i]!;
      if (!d) continue;
      now[i] = Math.abs(d) < 0.6 ? to[i]! : now[i]! + d * k;
      still &&= now[i] === to[i];
      this.soul[i] = 128 + Math.round(now[i]!);
    }
    if (k === 1) for (let i = 0; i < now.length; i++) this.soul[i] = 128 + now[i]!;
    this.lTex.needsUpdate = true;
    this.soulStill = still;
  }
  /** How near heaven the best loved place round here has come, 0 to 1: looked up here and there, as often as it is asked. */
  graced(x: number, z: number, r = 14): number {
    let most = 0;
    for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) most = Math.max(most, this.soulNow[idx(Math.floor(x + (i * r) / 3), Math.floor(z + (j * r) / 3))]!);
    return grace(most);
  }
  private soulStill = false;
  /** The land feels differently somewhere. */
  stirred(): void {
    this.soulStill = false;
  }

  /** Counts up each time the shore does. */
  shoreAnew = 0;
  /** Counts up each time the paths change. */
  trodAnew = 0;

  /** Whether feet have worn the ground bare here. */
  trodden(x: number, z: number): boolean {
    return this.wear[((Math.round(z * SUB) % G) * G + (Math.round(x * SUB) % G)) * 2]! > 90 || this.roads.on(x, z);
  }

  /** Whether this is a path, a yard or a field, where no wild flower would be left standing. */
  kept(x: number, z: number): boolean {
    return this.trodden(x, z) || this.wear[((Math.round(z * SUB) % G) * G + (Math.round(x * SUB) % G)) * 2 + 1]! > 90;
  }

  /** Signed distance to the shoreline in tiles: positive out at sea, negative inland. */
  private *bakeShore(): Generator<void, void> {
    const wet = (x: number, z: number) => this.Y[z * SUB / 2 * G + x * SUB / 2]! < WATER_Y;
    const INF = 1e6, reach = SHORE_SEA * 2 + 2;
    const edt = function* (inside: boolean): Generator<void, Float32Array> {
      const d = new Float32Array(SH * SH), g = new Float32Array(SH);
      // columns: distance to the nearest seed along z, going round the planet
      for (let x = 0; x < SH; x++) {
        let run = INF;
        for (let k = -SH; k < SH; k++) {
          const z = (k + SH) % SH;
          run = wet(x, z) === inside ? 0 : run + 1;
          if (k >= 0) d[z * SH + x] = run;
        }
        run = INF;
        for (let k = SH * 2 - 1; k >= 0; k--) {
          const z = k % SH;
          run = wet(x, z) === inside ? 0 : run + 1;
          if (k < SH) d[z * SH + x] = Math.min(d[z * SH + x]!, run);
        }
        if (x % 8 === 7) yield;
      }
      // rows: the nearest of the neighbours' columns
      for (let z = 0; z < SH; z++) {
        for (let x = 0; x < SH; x++) g[x] = d[z * SH + x]!;
        for (let x = 0; x < SH; x++) {
          let best = g[x]! * g[x]!;
          for (let o = 1; o <= reach && o * o < best; o++) {
            const l = g[(x - o + SH) % SH]!, r = g[(x + o) % SH]!, m = Math.min(l, r);
            best = Math.min(best, m * m + o * o);
          }
          d[z * SH + x] = Math.sqrt(best);
        }
        if (z % 8 === 7) yield;
      }
      return d;
    };
    const sea = yield* edt(false), land = yield* edt(true), raw = new Float32Array(SH * SH), done = new Uint16Array(SH * SH);
    for (let i = 0; i < raw.length; i++) raw[i] = Math.max(-SHORE_LAND, Math.min(SHORE_SEA, (sea[i]! > 0 ? sea[i]! - 0.5 : 0.5 - land[i]!) / 2));
    // a small blur takes the stair-steps out
    for (let z = 0; z < SH; z++) {
      if (z % 16 === 0) yield;
      for (let x = 0; x < SH; x++) {
        let s = 0;
        for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) s += raw[((z + j + SH) % SH) * SH + ((x + i + SH) % SH)]! * (i && j ? 1 : i || j ? 2 : 4);
        done[z * SH + x] = DataUtils.toHalfFloat(s / 16);
      }
    }
    this.sf.set(done);
    this.sTex.needsUpdate = true;
    this.shoreAnew++;
  }

  /** Yards round buildings, and paths linking each tribe's homes and buildings back to its Hearth. */
  private *bakeWear(fields: Set<number>): Generator<void, void> {
    const S = this.S, W = this.treading, crops = new Set(fields);
    W.fill(0);
    const stamp = (x: number, z: number, r: number, soft: number, ch: number, amount: number) => {
      const R = r + soft, x0 = Math.floor((x - R) * SUB), x1 = Math.ceil((x + R) * SUB), z0 = Math.floor((z - R) * SUB), z1 = Math.ceil((z + R) * SUB);
      for (let j = z0; j <= z1; j++)
        for (let i = x0; i <= x1; i++) {
          const d = Math.hypot(i / SUB - x, j / SUB - z), v = Math.min(1, Math.max(0, (R - d) / (soft || 1))) * amount;
          const k = ((((j % G) + G) % G) * G + (((i % G) + G) % G)) * 2 + ch;
          if (v * 255 > W[k]!) W[k] = v * 255;
        }
    };
    // the ground round the food pile is trodden bare
    for (const s of storeSpots(S)) if (s.k === 'food') (stamp(s.x, s.y, 0.62, 0.5, 0, 1), stamp(s.x, s.y, 0.66, 0.12, 1, 1));
    // and no long grass stands over a grave: it is small, and the family kept it
    for (const g of S.graves) (stamp(g.x, g.y + 0.06, 0.1, 0.42, 0, 0.8), stamp(g.x, g.y + 0.08, 0.34, 0.14, 1, 1));
    const net = buildNet(S.roads);
    const dry = (x: number, z: number) => surfaceY(S, wrap(x), wrap(z)) > WATER_Y + 0.12;
    for (const tribe of [0, 1]) {
      type Node = { x: number; z: number; r: number; id: number };
      const nodes: Node[] = [];
      for (const s of S.structs) {
        if (s.tribe !== tribe) continue;
        const z = sizeOf(s), n = { x: s.x + z / 2, z: s.y + z / 2, r: s.k === 'hearth' ? 1.15 : z * 0.62, id: s.id };
        if (s.k === 'hearth') nodes.unshift(n);
        else nodes.push(n);
      }
      for (const b of S.homes) if (b.tribe === tribe) nodes.push({ x: b.x + 0.5, z: b.y + 0.5, r: [0.34, 0.42, 0.48, 0.68, 0.82, 1.05, 1.8][b.lv + (b.up > 0 ? 1 : 0)]!, id: b.id });
      for (const n of nodes) {
        stamp(n.x, n.z, n.r * 0.75, 0.6, 0, 1);
        stamp(n.x, n.z, n.r * 0.8, 0.1, 1, 1);
        yield;
      }
      if (nodes.length < 2) continue;
      // each place joins the nearest one already on the network, so paths branch like real ones
      // (whoever lives by a road needs only the few steps to it)
      const on = [nodes[0]!], left: Node[] = [];
      for (const n of nodes) {
        const r = tribe === 0 && net.bits.size ? roadAt(net, wrap(n.x), wrap(n.z), n.r + 2.4) : null;
        if (r) {
          const far = Math.max(0.01, r.d - 0.3), dx = wd(n.x, r.x) / r.d, dz = wd(n.z, r.y) / r.d;
          // (it spreads where it meets the paving)
          for (let s = 0; s <= far; s += 0.2) stamp(n.x + dx * s, n.z + dz * s, 0.06 + 0.16 * Math.max(0, 1 - (far - s) / 0.7), 0.34 + 0.2 * Math.max(0, 1 - (far - s) / 0.7), 0, 0.92);
          if (n !== on[0]) on.push(n);
        } else if (n !== nodes[0]) left.push(n);
      }
      const near = left.map((n) => on.reduce((b, o) => {
        const d = tdist(n.x, n.z, o.x, o.z);
        return d < b.d ? { to: o, d } : b;
      }, { to: on[0]!, d: 1e9 }));
      while (left.length) {
        let bi = 0;
        for (let i = 1; i < left.length; i++) if (near[i]!.d < near[bi]!.d) bi = i;
        const n = left[bi]!, { to, d } = near[bi]!;
        left.splice(bi, 1);
        near.splice(bi, 1);
        left.forEach((o, i) => {
          const e = tdist(o.x, o.z, n.x, n.z);
          if (e < near[i]!.d) near[i] = { to: n, d: e };
        });
        on.push(n);
        if (d > 24) continue;
        const dx = wd(n.x, to.x), dz = wd(n.z, to.z), steps = Math.ceil(d * 4), h = hash2(n.id, to.id);
        const lean = (((h % 100) / 100) - 0.5) * 0.3 * Math.min(d, 8), wob = 0.22 + ((h >>> 8) % 50) / 200, ph = (h >>> 16) % 7;
        const at = (t: number, bow = best): [number, number] => {
          const side = Math.sin(t * Math.PI) * bow + Math.sin(t * d * 1.1 + ph) * wob * Math.sin(t * Math.PI);
          return [n.x + dx * t - (dz / d) * side, n.z + dz * t + (dx / d) * side];
        };
        // feet go round a hill, a field or somebody's house rather than over it: of a few ways there, the easiest is trodden
        let best = lean, least = Infinity;
        for (const b of [lean, -lean, lean + d * 0.22, lean - d * 0.22, lean + d * 0.38, lean - d * 0.38]) {
          let work = Math.abs(b) * 0.25, [px, pz] = at(0, b), py = surfaceY(S, wrap(px), wrap(pz));
          for (let i = 1; i <= steps; i++) {
            const t = i / steps, [x, z] = at(t, b), y = surfaceY(S, wrap(x), wrap(z));
            work += Math.hypot(x - px, z - pz) + Math.abs(y - py) * 3 + (dry(x, z) ? 0 : 2);
            if (t * d > n.r && (1 - t) * d > to.r) {
              if (crops.has(Math.floor(wrap(z)) * N + Math.floor(wrap(x)))) work += 0.8;
              for (const o of nodes) if (o !== n && o !== to && Math.abs(wd(o.x, x)) < o.r && Math.abs(wd(o.z, z)) < o.r) work += 1.5;
            }
            [px, pz, py] = [x, z, y];
          }
          if (work < least) [best, least] = [b, work];
        }
        yield;
        let wet = 0;
        for (let i = 0; i <= steps; i++) if (!dry(...at(i / steps))) wet++;
        if (wet > steps * 0.08) continue;
        for (let i = 0; i <= steps; i++) {
          const [x, z] = at(i / steps);
          stamp(x, z, 0.12, 0.46, 0, 0.92);
        }
      }
    }
    yield;
    for (const t of crops) stamp((t % N) + 0.5, ((t / N) | 0) + 0.5, 0.56, 0.12, 1, 1);
    this.wear.set(W);
    this.trodAnew++;
    this.wTex.needsUpdate = true;
  }

  /** Turn the ground to a season's colours, over a couple of seconds. */
  setSeason(se: number): void {
    if (se === this.season) return;
    const first = this.season < 0, p = PALS[se] ?? PALS[0]!, c = new Color();
    this.season = se;
    KEYS.forEach((k, i) => {
      this.from[i]!.copy(groundUniforms.uPal.value[i]!);
      const v = p[k];
      c.setRGB(v[0] / 255, v[1] / 255, v[2] / 255, SRGBColorSpace);
      this.to[i]!.set(c.r, c.g, c.b);
    });
    this.blend = first ? 1 : 0;
    if (first) {
      KEYS.forEach((_, i) => groundUniforms.uPal.value[i]!.copy(this.to[i]!));
      groundUniforms.uCover.value = p.cover;
    }
  }

  update(time: number, dt: number, crops: Set<number>): void {
    groundUniforms.uTime.value = time;
    this.roads.update(dt);
    if (this.blend < 1) {
      this.blend = Math.min(1, this.blend + dt / 2.5);
      KEYS.forEach((_, i) => groundUniforms.uPal.value[i]!.lerpVectors(this.from[i]!, this.to[i]!, this.blend));
      const goal = PALS[this.season]!.cover;
      groundUniforms.uCover.value += (goal - groundUniforms.uCover.value) * (this.blend >= 1 ? 1 : Math.min(1, dt * 1.6));
    }
    if (!this.soulStill && time > this.soulAt) {
      this.soulAt = time + 0.1;
      this.bakeSoul(0.09);
    }
    // the shoreline follows land edits a few times a second
    if (this.shoreAt > 1 && time > this.shoreAt && !this.shoreJob.busy) {
      this.shoreJob.start(this.bakeShore());
      this.shoreAt = 0;
    } else if (this.shoreAt === 1) this.shoreAt = time + 0.12;
    this.shoreJob.run(1.5);
    if (time > this.wearAt && !this.wearJob.busy) {
      this.wearAt = time + 0.7;
      const sig = this.S.homes.map((b) => `${b.id},${b.lv + (b.up > 0 ? 0.5 : 0)},${b.tribe}`).join(';') + '|' + this.S.structs.map((s) => `${s.id},${s.tribe}`).join(';') + '|' + crops.size + '|' + this.S.graves.map((g) => g.id).join();
      if (sig !== this.wearSig) {
        // (the first time all at once, so a world never opens without its paths)
        this.wearJob.start(this.bakeWear(crops));
        if (!this.wearSig) this.wearJob.run();
        this.wearSig = sig;
      }
    }
    this.wearJob.run(1.2);
  }
}
