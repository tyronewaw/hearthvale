import { InstancedBufferAttribute, InstancedBufferGeometry, BufferAttribute, Mesh, MeshLambertMaterial, type Scene } from 'three';
import { hash2 } from '../sim/rng';
import { CURSOR_GLSL, markUniforms } from './border';
import { GROUND_GLSL, groundUniforms } from './ground';
import { extendShader, worldMat } from './materials';
import type { Quality } from './quality';

/** Spacing of the tufts, in tiles. A whole fraction of the planet, so tufts match across the seam. */
const CELL = 0.2;
/** Tufts within this many tiles get full, curved blades. */
const NEAR = 7;

/** One tuft: a few tapering, curved blades leaning outwards. `blade` is (lean x, lean z, height along the blade, shade). */
function tuft(blades: number, simple: boolean): { pos: Float32Array; blade: Float32Array } {
  const pos: number[] = [], bl: number[] = [];
  for (let b = 0; b < blades; b++) {
    const h = hash2(b, 77), a = (b / blades) * Math.PI * 2 + (h % 100) / 90, lean = 0.25 + ((h >>> 8) % 100) / 180, r = 0.03 + ((h >>> 16) % 100) / 1400;
    const w = 0.0115, tall = 0.62 + ((h >>> 12) % 100) / 260, cx = Math.cos(a), cz = Math.sin(a);
    const at = (side: number, t: number) => {
      const width = w * (1 - t) * (1 + t * 0.9) * side, out = r + lean * t * t * 0.17 * tall;
      return [cx * out - cz * width, t * tall, cz * out + cx * width];
    };
    const rows = [0, 0.5, 1];
    const quad: [number, number][] = [[-1, 0], [1, 0], [1, 1], [-1, 0], [1, 1], [-1, 1], [-1, 1], [1, 1], [0, 2]];
    for (const [s, k] of simple ? ([[-1.25, 0], [1.25, 0], [0, 2]] as const) : quad) {
      pos.push(...at(s, rows[k]!));
      bl.push(cx * lean, cz * lean, rows[k]!, ((h >>> 20) % 100) / 100);
    }
  }
  return { pos: new Float32Array(pos), blade: new Float32Array(bl) };
}

/** Flowers standing among the tufts where a god is well loved: three heads on stalks, `round` petalled close by and with plain wedges for petals further off (or two without stalks, for slower computers). `blade`'s shade says what each point is: 1 and over petal, 2 the eye. */
function posy(light: boolean, round = false): { pos: Float32Array; blade: Float32Array } {
  const pos: number[] = [], bl: number[] = [];
  const put = (x: number, y: number, z: number, lean: number[], k: number) => void (pos.push(x, y, z), bl.push(lean[0]!, lean[1]!, y, k));
  for (let f = 0; f < (light ? 2 : 3); f++) {
    const h = hash2(f, 91), a = f * 2.2 + (h % 100) / 90, r = 0.05 + ((h >>> 8) % 100) / 1400, tall = 1 - f * 0.17, lean = [Math.cos(a) * 0.25, Math.sin(a) * 0.25], x = Math.cos(a) * r, z = Math.sin(a) * r, R = 0.028 - f * 0.005;
    if (!light) {
      for (const s of [-0.007, 0.007]) put(x + s, 0, z, lean, 0.4);
      put(x, tall, z, lean, 0.4);
    }
    // five petals, a little cupped, tipped outwards: round ones, or plain wedges
    for (let i = 0; i < 5; i++) {
      const b = (i / 5) * Math.PI * 2 + f, edge = (w: number, out: number, up: number) => put(x + Math.cos(b + w) * R * out, tall + up, z + Math.sin(b + w) * R * out, lean, 1.3);
      const wide = round ? 0.56 : 0.45, out = round ? 0.72 : 0.96;
      put(x, tall - 0.02, z, lean, 1);
      edge(wide, out, 0.03); edge(-wide, out, 0.03);
      if (!round) continue;
      edge(wide, out, 0.03); edge(0.24, 1, 0.045); edge(-0.24, 1, 0.045);
      edge(wide, out, 0.03); edge(-0.24, 1, 0.045); edge(-wide, out, 0.03);
    }
    for (let i = 0; i < (light ? 1 : 2); i++) for (const c of [0, 1, 2]) put(x + Math.cos(i * 3.14 + c * 2.1) * R * 0.4, tall + 0.05, z + Math.sin(i * 3.14 + c * 2.1) * R * 0.33, lean, 2);
  }
  return { pos: new Float32Array(pos), blade: new Float32Array(bl) };
}

/** Their spacing: every other tuft, each way. */
const POSY = 2;
/** How many tiles round the middle of the view their petals are round. */
const ROUND = 5;

/**
 * Grass round the camera: tufts on a grid fixed to the planet, placed, coloured and bent by the
 * wind entirely in the vertex shader from the ground maps. They take the colour of the ground
 * they stand on, thin out with distance, and never grow on sand, rock, paths, yards or fields.
 */
export class Grass {
  /** Full blades near the camera, and single-triangle ones beyond. */
  private near: Mesh;
  private far: Mesh;
  /** Flowers among it where the land loves you. */
  private posies: Mesh;
  private round: Mesh | null = null;
  private roundN = 0;
  private posyN: number[] = [];
  private nearN = 0;
  private counts: number[] = [];
  private u = { uBase: { value: [0, 0] }, uReach: { value: 10 }, uCam: { value: [0, 0] }, uWhirl: { value: [0, 0, 1, 0] as number[] } };

  constructor(scene: Scene, private q: Quality) {
    const R = Math.ceil(q.grass / CELL), cells: [number, number, number][] = [];
    for (let z = -R; z <= R; z++) for (let x = -R; x <= R; x++) {
      const d = Math.hypot(x, z);
      if (d <= R) cells.push([x, z, d]);
    }
    // nearest first, so a smaller reach is just a smaller count
    cells.sort((a, b) => a[2] - b[2]);
    for (let r = 0; r <= R; r++) this.counts.push(cells.findIndex((c) => c[2] > r));
    this.nearN = Math.max(0, this.counts[Math.min(R, Math.round(NEAR / CELL))]!);
    const at = new Float32Array(cells.flatMap(([x, z]) => [x, z])), blades = q.tier === 'high' ? 6 : 4;
    const make = (simple: boolean, from: number, to: number, own?: { pos: Float32Array; blade: Float32Array; at: Float32Array }) => {
      const g = new InstancedBufferGeometry(), { pos, blade } = own ?? tuft(blades, simple);
      g.setAttribute('position', new BufferAttribute(pos, 3));
      g.setAttribute('normal', new BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? (own ? 2 : 1) : 0)), 3));
      g.setAttribute('blade', new BufferAttribute(blade, 4));
      g.setAttribute('cell', new InstancedBufferAttribute(own?.at ?? at.slice(from * 2, to * 2), 2));
      const m = new Mesh(g, mat);
      m.frustumCulled = false;
      m.receiveShadow = true;
      m.visible = false;
      scene.add(m);
      return m;
    };
    const mat = extendShader(worldMat(new MeshLambertMaterial()), 'grass', (sh) => {
      Object.assign(sh.uniforms, groundUniforms, this.u);
      sh.uniforms.uCursor = markUniforms.uCursor;
      sh.uniforms.uCursorCol = markUniforms.uCursorCol;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', /* glsl */ `#include <common>
attribute vec4 blade;
attribute vec2 cell;
uniform vec2 uBase, uCam;
uniform float uReach;
uniform vec4 uWhirl;
varying vec3 vGrass;
varying vec4 vLit;
varying vec3 vWon;
${GROUND_GLSL}
#define CURSOR_BLUR(r) 0.0
${CURSOR_GLSL}
vec2 cellHash(vec2 c) {
  vec3 q = fract(vec3(c.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}`)
        .replace('#include <beginnormal_vertex>', /* glsl */ `
  // (the flowers' normals are two long; their wider grid keeps to the planet too)
  bool gPosy = normal.y > 1.5;
  vec2 gCell = (gPosy ? floor(uBase / ${POSY}.0) * ${POSY}.0 : uBase) + cell, gId = mod(gCell, GN / ${CELL.toFixed(2)});
  vec2 gRnd = cellHash(gId), gRnd2 = cellHash(gId + 91.7);
  vec2 gAt = (gCell + 0.15 + 0.7 * gRnd) * ${CELL.toFixed(2)};
  vec2 gHF = gHeight(gAt);
  vec3 gN = normalize(vec3(gHeight(gAt - vec2(0.5, 0.0)).r - gHeight(gAt + vec2(0.5, 0.0)).r, 1.0, gHeight(gAt - vec2(0.0, 0.5)).r - gHeight(gAt + vec2(0.0, 0.5)).r));
  vec3 objectNormal = gN;`)
        .replace('#include <begin_vertex>', /* glsl */ `
  vec4 gBig = textureLod(uNoise, gAt / 32.0, 0.0), gMid = textureLod(uNoise, gAt / 8.0, 0.0), gFine = textureLod(uNoise, gAt / 2.0, 1.0);
  vec3 gMask;
  vec3 gCol = groundColour(gAt, gHF.r, gN.y, gHF.g, gBig, gMid, gFine, gMask);
  float gFar = distance(gAt, uCam) / uReach;
  // thin out with distance: each tuft shrinks away at its own radius, so nothing pops
  // and at the edge of sand and paths it gets shorter and finer before it stops
  float gEdge = smoothstep(0.0, 0.3, gMask.x - gRnd2.y * 0.6 - 0.08);
  float gGrow = smoothstep(0.0, 0.18, 1.0 - gFar - gRnd2.x * 0.45) * gEdge;
  float gTall = (0.10 + 0.13 * gMid.r * gMid.r + 0.07 * gBig.g) * (0.75 + 0.5 * gRnd.y) * gGrow;
  float gBloom = 0.0;
  vec3 gHue = vec3(0.0);
  if (gPosy) {
    // a flower stands a little over the grass, here thick and there thin, and only where the land loves its god
    float soul = gSoul(gAt, gBig, gMid), grace = gGrace(soul), drift = gDrift(gBig, gMid, soul, grace);
    gBloom = step(gRnd2.y, grace * (0.13 + 0.77 * drift)) * smoothstep(0.35, 0.6, gMask.x) * smoothstep(0.0, 0.18, 1.0 - gFar - gRnd2.x * 0.45);
    gTall = (0.17 + 0.07 * gRnd.y) * gBloom;
    gHue = gPetal(gBig, gRnd);
  }
  float gA = gRnd.x * 6.2832, gS = sin(gA), gC = cos(gA);
  mat2 gRot = mat2(gC, gS, -gS, gC);
  vec3 transformed = vec3(gRot * position.xz * (0.8 + 0.5 * gRnd2.x) * (0.35 + 0.65 * gEdge) * step(0.012, gTall), 0.0).xzy;
  transformed.y = position.y * gTall;
  if (gPosy) transformed.xz = gRot * position.xz * gBloom * (1.0 + 0.3 * gRnd.y);
  transformed.xz += gRot * blade.xy * blade.z * blade.z * gTall * 0.6;
  // gusts roll across the land, with a little flutter of its own on each blade
  float gust = textureLod(uNoise, gAt / 32.0 - vec2(uTime * 0.021, uTime * 0.013), 1.0).r;
  float sway = (gust - 0.35) * 0.9 + sin(uTime * 3.1 + gRnd.x * 6.3 + blade.w * 4.0) * 0.1;
  transformed.xz += vec2(0.84, 0.54) * sway * blade.z * blade.z * gTall * 0.8;
  // the wind that gathers things into the hand combs the grass round and in
  vec2 gW = mod(uWhirl.xy - gAt + GN * 0.5, GN) - GN * 0.5;
  float gWd = length(gW), gWk = uWhirl.w * smoothstep(uWhirl.z * 1.15, uWhirl.z * 0.6, gWd) * smoothstep(0.0, 0.5, gWd);
  if (gWk > 0.0) {
    vec2 gIn = gW / max(gWd, 0.01), gPull = gIn * 0.55 + vec2(gIn.y, -gIn.x);
    float gFlut = 0.8 + 0.35 * sin(uTime * 13.0 + gWd * 5.0 + gRnd.x * 6.3);
    transformed.xz += gPull * gWk * gFlut * blade.z * blade.z * gTall * 1.1;
    transformed.y -= gWk * blade.z * blade.z * gTall * 0.35;
  }
  // and where the palm has gone over it, it lies down
  vec2 gLay = gNap(gAt);
  float gFlat = min(1.0, length(gLay));
  transformed.xz += gLay * blade.z * (0.4 + 0.6 * blade.z) * gTall * 1.15;
  transformed.y *= 1.0 - 0.78 * gFlat;
  // a ring of light running out over the land lays it over as it goes by
  for (int i = 0; i < 4; i++) {
    if (i >= uRings) break;
    vec2 gO = mod(gAt - uRingAt[i].xy + GN * 0.5, GN) - GN * 0.5;
    float gR = length(gO), gHit = smoothstep(1.1, 0.0, abs(gR - uRingAt[i].z)) * min(1.0, dot(uRingCol[i], vec3(0.8)));
    transformed.xz += gO / max(gR, 0.01) * gHit * blade.z * blade.z * gTall * 1.3;
    transformed.y *= 1.0 - 0.45 * gHit * blade.z;
  }
  transformed.xz += gAt;
  transformed.y += gHF.r - 0.012;
  vGrass = gCol * mix(vec3(0.84, 0.9, 0.82), vec3(1.2, 1.28, 1.04), blade.z) * (0.9 + 0.2 * blade.w);
  vGrass *= 1.0 + (gust - 0.5) * 0.35 * blade.z;
  if (gPosy && blade.w > 0.9) vGrass = blade.w > 1.9 ? mix(vec3(0.85, 0.50, 0.05), vec3(0.30, 0.16, 0.05), step(0.9, gHue.r - gHue.b)) : gHue * (blade.w > 1.2 ? 1.0 : 0.72);
  // a blessing's ring lights the blades as it lights the ground
  vLit = vec4(uCursorCol, cursorMark(transformed.xz, 0.05));
  vWon = wonderLight(gAt, vGrass, gWonder(gAt), gMid, gFine);
  if (gPosy && blade.w > 0.9) vWon += gHue * GLIMMER * uNight;`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vGrass;\nvarying vec4 vLit;\nvarying vec3 vWon;')
        // blades are lit like the ground under them, from both sides
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = vGrass;')
        .replace('#include <opaque_fragment>', 'outgoingLight = mix(outgoingLight + vWon, vLit.rgb, vLit.a);\n#include <opaque_fragment>');
    });
    mat.side = 2;
    this.near = make(false, 0, this.nearN);
    this.far = make(true, this.nearN, cells.length);
    const sown = cells.filter(([x, z]) => x % POSY === 0 && z % POSY === 0);
    for (let r = 0; r <= R; r++) this.posyN.push(sown.findIndex((c) => c[2] > r));
    const spots = new Float32Array(sown.flatMap(([x, z]) => [x, z]));
    this.roundN = q.grass < 16 ? 0 : Math.max(0, this.posyN[Math.round(ROUND / CELL)] ?? 0);
    this.posies = make(false, 0, 0, { ...posy(q.grass < 16), at: spots.slice(this.roundN * 2) });
    if (this.roundN) this.round = make(false, 0, 0, { ...posy(false, true), at: spots.slice(0, this.roundN * 2) });
  }

  /** The wind round the hand: over a circle of radius r at (x, z), this strong. */
  whirl(x: number, z: number, r: number, power: number): void {
    this.u.uWhirl.value = [x, z, r, power];
  }

  /** Follow the camera (`loved`: some of the land in view may be in flower): `dist` is how far it is from its focus, `yaw` which side it's on. */
  update(fx: number, fz: number, dist: number, yaw: number, loved = false): void {
    if (!this.q.grass) return;
    // full reach close in, gone by the time a blade is thinner than a pixel
    const fade = 1 - Math.min(1, Math.max(0, (dist - 22) / 16)), reach = this.q.grass * fade;
    this.near.visible = this.far.visible = reach > 1;
    this.posies.visible = loved && reach > 1;
    if (this.round) this.round.visible = this.posies.visible;
    if (reach <= 1) return;
    // centred a little beyond the focus, where most of the visible ground is
    const ahead = Math.min(reach * 0.35, 4), cx = fx - Math.sin(yaw) * ahead, cz = fz - Math.cos(yaw) * ahead;
    this.u.uBase.value = [Math.round(cx / CELL), Math.round(cz / CELL)];
    this.u.uCam.value = [cx, cz];
    this.u.uReach.value = reach;
    const last = this.counts[Math.ceil(reach / CELL) + 1] ?? -1, n = last < 0 ? 1e9 : last;
    (this.near.geometry as InstancedBufferGeometry).instanceCount = Math.min(n, this.nearN);
    const far = Math.max(0, Math.min(n - this.nearN, this.far.geometry.getAttribute('cell').count));
    (this.far.geometry as InstancedBufferGeometry).instanceCount = far;
    this.far.visible = far > 0;
    const sown = this.posyN[Math.ceil((reach * 0.94) / CELL)] ?? -1; // (none opens right at the rim)
    (this.posies.geometry as InstancedBufferGeometry).instanceCount = sown < 0 ? this.posies.geometry.getAttribute('cell').count : Math.max(0, sown - this.roundN);
    if (this.round) (this.round.geometry as InstancedBufferGeometry).instanceCount = sown < 0 ? this.roundN : Math.min(sown, this.roundN);
  }
}
