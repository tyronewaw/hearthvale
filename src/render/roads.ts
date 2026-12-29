import { BufferAttribute, BufferGeometry, DataTexture, DoubleSide, DynamicDrawUsage, LinearFilter, Mesh, MeshBasicMaterial, RGFormat, RepeatWrapping, UnsignedByteType, type Scene, type Texture } from 'three';
import { ROAD, type Road } from '../sim/roads';
import { N, clamp, wd, wrap, type State } from '../sim/world';
import { bent } from './bend';
import { extendShader } from './materials';
import { standY } from './scale';

/** Texels to a tile in the map of roads, and how far from a road it reaches (tiles). */
const RES = 8, W = N * RES, REACH = 1;
/** Paving goes down this many tiles a second. */
const PACE = 7;

export const roadUniforms = { uRoad: { value: null as Texture | null }, uLay: { value: 1 }, uFray: { value: 0 } };

/** GLSL: how far the nearest road is (1 when there is none), and how late in the laying of the newest one. */
export const ROAD_GLSL = /* glsl */ `
uniform sampler2D uRoad;
uniform float uLay, uFray;
vec2 gRoad(vec2 p) { vec2 t = textureLod(uRoad, (p + ${(0.5 / RES).toFixed(4)}) / GN, 0.0).rg; return vec2(1.0 - t.r, t.g); }
`;

/**
 * GLSL: the paving. Every flagstone is whole: a stone is there if its own middle lies on the road, so the edges are as
 * uneven as real ones. Loved, they are pale with moss and clover between; feared, black and split, with a glow in the gaps.
 */
export const PAVING_GLSL = /* glsl */ `
vec2 flagHash(vec2 c) {
  vec3 q = fract(vec3(mod(c, GN * 5.0).xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}
float flagSize(vec2 h) { float s = fract(h.x * 7.3 + h.y * 3.1); return 0.42 * s * s; }
// rgb: its colour, a: how much of the ground it covers; lean: which way the surface tips; glow: light from the gaps
vec4 paving(vec2 p, float px, float soul, vec4 nMid, vec4 nFine, vec3 earth, out vec2 lean, out vec3 glow) {
  lean = vec2(0.0);
  glow = vec3(0.0);
  vec2 here = gRoad(p);
  if (here.x > 0.7) return vec4(0.0);
  float love = clamp(soul * 1.4, 0.0, 1.0), dread = clamp(-soul * 1.4, 0.0, 1.0);
  vec2 q = p * 5.0 + (nFine.rg - 0.5) * 0.22, c = floor(q), f = q - c, near = vec2(0.0), to = vec2(0.0), own = vec2(0.0);
  float best = 9.0, edge = 9.0, mine = 0.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    // (some stones are bigger than others: they push their neighbours' edges back)
    vec2 g = vec2(i, j), h = flagHash(c + g), r = g + 0.14 + 0.72 * h - f;
    float w = flagSize(h), d = dot(r, r) - w;
    if (d < best) { best = d; near = g; to = r; own = h; mine = w; }
  }
  vec2 way = vec2(0.0);
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
    vec2 g = near + vec2(i, j), h = flagHash(c + g), r = g + 0.14 + 0.72 * h - f, d = r - to;
    float l = length(d);
    if (l < 1e-2) continue;
    float e = (dot(r, r) - flagSize(h) - dot(to, to) + mine) / (2.0 * l);
    if (e < edge) { edge = e; way = normalize(d); }
  }
  // is this stone on the road, and laid yet?
  vec2 mid = gRoad((q + to) / 5.0), rnd = fract(own * vec2(17.3, 23.7) + own.yx * 5.1);
  // (where feet turn off the road, a few stones have strayed out along the path; the end of one being laid is ragged)
  float stray = smoothstep(0.35, 0.8, gWear((q + to) / 5.0).r) * 0.22 * step(0.45, rnd.y);
  float laid = step(mid.x, ${ROAD.half.toFixed(2)} + (rnd.x - 0.5) * 0.09 + stray) * step(mid.y + (rnd.y - 0.5) * uFray, uLay) * step(0.02, rnd.y);
  float fine = clamp(1.0 - px * 5.0 / 0.55, 0.0, 1.0); // from far off the gaps melt into the stone
  float gap = 0.06 + 0.085 * rnd.x * rnd.x + 0.05 * dread + 0.05 * smoothstep(0.55, 0.7, nMid.b), top = smoothstep(gap, gap + 0.07 + px * 5.0, edge);
  vec3 stone = mix(vec3(0.225, 0.200, 0.168), vec3(0.420, 0.380, 0.315), rnd.x * 0.75 + rnd.y * 0.25);
  stone = mix(stone, mix(vec3(0.46, 0.42, 0.33), vec3(0.72, 0.67, 0.55), rnd.x), love * 0.8);
  stone = mix(stone, mix(vec3(0.120, 0.108, 0.108), vec3(0.250, 0.226, 0.220), rnd.x), min(1.0, dread * 1.5) * 0.94);
  // feet have rubbed the middle of the road pale, and lichen sits at its edges
  stone *= (0.80 + 0.28 * smoothstep(0.24, 0.06, here.x)) * (0.72 + 0.56 * nFine.b * 0.6 + 0.24 * nMid.g) * (0.86 + 0.20 * smoothstep(0.1, 0.42, edge));
  stone = mix(stone, vec3(0.20, 0.21, 0.10), smoothstep(0.58, 0.74, nFine.g) * smoothstep(0.10, 0.28, here.x) * 0.4 * (1.0 - dread));
  // a hairline crack across some of them, more where they are feared
  float split = abs(dot(to, vec2(cos(rnd.x * 6.3), sin(rnd.x * 6.3))) + (nFine.r - 0.5) * 0.16 + rnd.y * 0.2 - 0.1);
  stone *= 1.0 - 0.55 * step(rnd.y, 0.06 + 0.45 * dread) * smoothstep(0.034, 0.010, split) * fine;
  // what lies between and beside them: trodden earth, then moss, then embers
  float gapFlora = smoothstep(0.40, 0.62, nMid.r * 0.5 + nFine.g * 0.5 + love * 0.28);
  vec3 bed = earth * (0.60 + 0.5 * nFine.b) * mix(1.0, 0.62, laid);
  bed = mix(bed, mix(vec3(0.085, 0.120, 0.030), vec3(0.150, 0.230, 0.050), nFine.b), gapFlora * (0.35 + 0.6 * love) * (1.0 - dread));
  bed = mix(bed, vec3(0.020, 0.016, 0.016), dread * 0.8);
  float shoulder = here.x + (nFine.g - 0.5) * 0.26 + (nMid.g - 0.5) * 0.16, dug = 1.0 - smoothstep(0.0, uFray * 0.9 + 0.001, here.y - uLay + (nFine.r - 0.5) * uFray);
  float alpha = max(laid * mix(0.85, 1.0, top), smoothstep(0.47, 0.36, shoulder) * 0.92 * dug);
  // in winter it is swept: wet, dark stone, with the snow left lying in the gaps
  stone *= mix(vec3(1.0), vec3(0.50, 0.51, 0.55), uCover);
  bed = mix(bed, uPal[7] * 0.8, uCover * (0.45 + 0.5 * smoothstep(0.35, 0.6, nFine.g)) * (1.0 - 0.4 * dread));
  vec3 col = mix(bed, stone, laid * mix(0.82, top, fine));
  // small white and yellow flowers in the gaps
  vec2 bud = p * 26.0, seed = flagHash(floor(bud) + 7.0);
  float tiny = step(0.80, seed.x) * smoothstep(0.34, 0.24, length(fract(bud) - 0.3 - 0.4 * seed)) * love * laid * (1.0 - top) * smoothstep(0.45, 0.6, nMid.r) * fine * (1.0 - uCover);
  col = mix(col, seed.y > 0.4 ? vec3(0.95, 0.93, 0.86) : vec3(0.95, 0.78, 0.25), tiny * 0.85);
  // the stones are rounded over at the rim, and none lies quite level
  lean = laid * (way * (1.0 - smoothstep(gap * 0.6, gap + 0.15, edge)) * 0.55 + (own - 0.5) * 0.16) * fine;
  // the glow comes and goes along the gaps: whole stretches of them are dead and black
  float vein = smoothstep(0.50, 0.68, nMid.b * 0.55 + nFine.b * 0.25 + 0.2 * fract(own.x * 5.7 + own.y * 2.3));
  float hot = vein * laid * (1.0 - top) * smoothstep(0.30, 0.8, dread) * smoothstep(0.38, 0.62, nMid.b * 0.5 + nMid.r * 0.5) * (0.65 + 0.35 * sin(uTime * 1.1 + own.x * 9.0 + nMid.g * 12.0));
  glow = mix(vec3(0.55, 0.05, 0.006), vec3(1.3, 0.34, 0.04), smoothstep(gap, 0.0, edge)) * hot * fine;
  return vec4(col, alpha);
}
`;

/** The map of every road round the planet that the ground's shaders read. */
export class RoadMap {
  private data = new Uint8Array(W * W * 2);
  private tex: DataTexture;
  private ids = new Set<number>();
  /** The road being laid: its points, and how long it is. */
  private fresh: { r: Road; long: number } | null = null;
  private done = 1;
  /** Called as the paving reaches each spot. */
  onStone: ((x: number, z: number) => void) | null = null;
  private clacked = 0;

  constructor() {
    this.tex = new DataTexture(this.data, W, W, RGFormat, UnsignedByteType);
    this.tex.wrapS = this.tex.wrapT = RepeatWrapping;
    this.tex.magFilter = this.tex.minFilter = LinearFilter;
    roadUniforms.uRoad.value = this.tex;
  }

  /** Draw the roads afresh. One that wasn't there before is laid stone by stone (unless `still`). */
  bake(S: State, still: boolean): void {
    const D = this.data, late = S.roads[S.roads.length - 1], fresh = !still && late && !this.ids.has(late.id) && S.roads.filter((r) => !this.ids.has(r.id)).length === 1 ? late : null;
    D.fill(0);
    this.ids = new Set(S.roads.map((r) => r.id));
    this.fresh = null;
    for (const r of S.roads) {
      let long = 0, gone = 0;
      const n = r.p.length / 2, seg = (i: number): [number, number, number, number, number] => {
        const x = r.p[i * 2 - 2]!, y = r.p[i * 2 - 1]!, dx = wd(x, r.p[i * 2]!), dy = wd(y, r.p[i * 2 + 1]!);
        return [x, y, dx, dy, Math.hypot(dx, dy)];
      };
      for (let i = 1; i < n; i++) long += seg(i)[4];
      if (r === fresh) this.fresh = { r, long };
      for (let i = 1; i < n; i++) {
        const [x, y, dx, dy, l] = seg(i), x0 = Math.floor((Math.min(x, x + dx) - REACH) * RES), x1 = Math.ceil((Math.max(x, x + dx) + REACH) * RES), y0 = Math.floor((Math.min(y, y + dy) - REACH) * RES), y1 = Math.ceil((Math.max(y, y + dy) + REACH) * RES);
        for (let b = y0; b <= y1; b++) for (let a = x0; a <= x1; a++) {
          const px = a / RES - x, py = b / RES - y, t = l ? clamp((px * dx + py * dy) / (l * l), 0, 1) : 0, d = Math.hypot(px - dx * t, py - dy * t), v = Math.round((1 - d / REACH) * 255), k = ((((b % W) + W) % W) * W + (((a % W) + W) % W)) * 2;
          if (v <= D[k]!) continue;
          // (the newest is stamped last, and never over the middle of an older one)
          D[k + 1] = r === fresh && !(D[k]! > 170 && !D[k + 1]) ? 1 + Math.round(((gone + l * t) / long) * 250) : 0;
          D[k] = v;
        }
        gone += l;
      }
    }
    this.done = this.fresh ? 0 : 1;
    this.clacked = 0;
    roadUniforms.uLay.value = this.done;
    roadUniforms.uFray.value = this.fresh ? Math.min(0.5, 1.1 / this.fresh.long) : 0;
    this.tex.needsUpdate = true;
  }

  update(dt: number): void {
    const F = this.fresh;
    if (!F || this.done >= 1) return;
    this.done = Math.min(1, this.done + (dt * Math.max(PACE, F.long / 2.5)) / F.long);
    roadUniforms.uLay.value = this.done;
    for (; this.clacked < this.done * F.long; this.clacked += 0.45) {
      const i = Math.min(F.r.p.length / 2 - 1, Math.round((this.clacked / F.long) * (F.r.p.length / 2 - 1)));
      this.onStone?.(F.r.p[i * 2]!, F.r.p[i * 2 + 1]!);
    }
  }

  /** Is this spot on a road, or hard by one? */
  on(x: number, z: number, r = ROAD.half + 0.12): boolean {
    const a = Math.round(wrap(x) * RES) % W, b = Math.round(wrap(z) * RES) % W;
    return this.data[(b * W + a) * 2]! > (1 - r / REACH) * 255;
  }
}

const MAX = 1000;
/** The road while it is only a plan: two chalk lines on the ground, red where it can't go. Also marks a stretch to be taken up. */
export class RoadPlan {
  private mesh: Mesh;
  private pos = new BufferAttribute(new Float32Array(MAX * 15), 3).setUsage(DynamicDrawUsage);
  private ink = new BufferAttribute(new Float32Array(MAX * 15), 3).setUsage(DynamicDrawUsage);
  private uTime = { value: 0 };

  constructor(scene: Scene) {
    const g = new BufferGeometry(), ix: number[] = [];
    for (let i = 0; i < MAX - 1; i++) for (let k = 0; k < 4; k++) {
      const a = i * 5 + k;
      ix.push(a, a + 1, a + 5, a + 1, a + 6, a + 5);
    }
    g.setIndex(ix);
    g.setAttribute('position', this.pos);
    g.setAttribute('ink', this.ink);
    const m = extendShader(bent(new MeshBasicMaterial({ transparent: true, depthWrite: false, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 })), 'roadplan', (sh) => {
      sh.uniforms.uTime = this.uTime;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 ink;\nvarying vec3 vInk;').replace('#include <begin_vertex>', '#include <begin_vertex>\n  vInk = ink;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vInk;\nuniform float uTime;').replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
  float side = abs(vInk.y), w = fwidth(side) + 0.02;
  float rim = smoothstep(0.80 - w, 0.80, side) * smoothstep(1.0, 1.0 - w, side);
  // dashes that march along the way it will be laid
  float dash = smoothstep(0.0, 0.08, abs(fract(vInk.x * 1.25 - uTime * 0.35) - 0.5) - 0.12);
  float bad = smoothstep(0.35, 0.65, vInk.z), flash = 0.75 + 0.25 * sin(uTime * 9.0);
  diffuseColor.rgb = mix(vec3(1.0, 0.86, 0.52), vec3(1.0, 0.13, 0.06), bad);
  diffuseColor.a = max(rim * dash * 0.95, mix(0.22, 0.42 * flash, bad) * step(side, 0.9));`);
    });
    this.mesh = new Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2.4;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  show(S: State, line: { p: readonly [number, number][]; bad: readonly boolean[] } | null, fx: number, fz: number, time: number): void {
    const n = Math.min(MAX, line?.p.length ?? 0);
    this.mesh.visible = n > 1;
    if (!line || n < 2) return;
    this.uTime.value = time;
    let along = 0;
    // (it may run on past the edge of the map, so the whole of it is moved to the picture nearest the focus)
    const [ox, oz] = line.p[n - 1]!, sx = fx + wd(fx, wrap(ox)) - ox, sz = fz + wd(fz, wrap(oz)) - oz;
    for (let i = 0; i < n; i++) {
      const [x, z] = line.p[i]!, a = line.p[Math.max(0, i - 1)]!, b = line.p[Math.min(n - 1, i + 1)]!, dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
      if (i) along += Math.hypot(x - line.p[i - 1]![0], z - line.p[i - 1]![1]);
      for (let k = 0; k < 5; k++) {
        const s = (k - 2) / 2, X = x - (dz / l) * s * (ROAD.half + 0.08), Z = z + (dx / l) * s * (ROAD.half + 0.08);
        this.pos.setXYZ(i * 5 + k, X + sx, standY(S, wrap(X), wrap(Z)) + 0.035, Z + sz);
        this.ink.setXYZ(i * 5 + k, along, s, line.bad[i] ? 1 : 0);
      }
    }
    this.mesh.geometry.setDrawRange(0, (n - 1) * 24);
    this.pos.needsUpdate = this.ink.needsUpdate = true;
  }
}
