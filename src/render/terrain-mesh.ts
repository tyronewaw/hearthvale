import { BufferAttribute, BufferGeometry, Group, Mesh, MeshLambertMaterial, type Vector3 } from 'three';
import { CHUNK, CHUNKS, wd } from '../sim/world';
import { bendDrop } from './bend';
import { G, GROUND_GLSL, groundUniforms, type GroundMaps } from './ground';
import { MARKS_GLSL, markUniforms } from './border';
import { extendShader, worldMat } from './materials';
import { skyUniforms } from './skycolour';
import { PAVING_GLSL } from './roads';
import { SUB, WATER_Y } from './scale';
import { TURF, turfTexture } from './turf';

const Q = CHUNK * SUB, V = Q + 1;

/** GLSL: cracks along the edges between scattered cells, wandering and broken. Returns how open (x) and how deep in one we are (y). */
const CRACKS_GLSL = /* glsl */ `
vec2 crackHash(vec2 c) {
  vec3 q = fract(vec3(mod(c, GN / 1.6).xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}
// x: how open the ground is here, y: how near the heart of a crack (1 in the middle), z: how far from one, in tiles
vec3 cracks(vec2 p, float dread, float px) {
  vec2 q = p / 1.6, c = floor(q), f = q - c, near = vec2(0.0), to = vec2(0.0);
  float best = 9.0, edge = 9.0, own = 0.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(i, j), r = g + 0.1 + 0.8 * crackHash(c + g) - f;
    float d = dot(r, r);
    if (d < best) { best = d; near = g; to = r; }
  }
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
    vec2 g = near + vec2(i, j), h = crackHash(c + g), r = g + 0.1 + 0.8 * h - f, d = r - to;
    if (dot(d, d) < 1e-4) continue;
    float e = dot(0.5 * (to + r), normalize(d));
    // only some of the edges have opened: more as the dread deepens, the newest of them hair-thin, and each narrows towards its ends
    float age = 0.25 + dread * 0.95 - fract(h.x * 7.0 + h.y * 3.0 + crackHash(c + near).x * 7.0 + crackHash(c + near).y * 3.0);
    if (age < 0.0) continue;
    vec2 n = normalize(d);
    float along = abs(dot(0.5 * (to + r), vec2(-n.y, n.x)));
    e /= min(1.0, 0.3 + age * 2.2) * mix(1.0, 0.35, smoothstep(0.12, 0.5, along));
    if (e < edge) edge = e;
  }
  float wide = (0.010 + 0.034 * dread) * (0.45 + 1.1 * textureLod(uNoise, p / 4.0, 1.0).b), e = edge * 1.6;
  return vec3(smoothstep(wide + px * 0.9 + 0.006, wide * 0.4, e) * smoothstep(0.0, 0.12, dread) * min(1.0, wide * 2.2 / max(px, 1e-4)), smoothstep(wide * 0.95, 0.0, e), e);
}
`;

/**
 * Ground shading on the GPU: grass, trodden earth, sand, bedded rock and snow mixed by height,
 * slope, shore distance and wear, with a fine relief close up. The noise is one mip-mapped,
 * tileable texture sampled at whole fractions of the planet, so the wrap seam never shows and
 * nothing shimmers far away.
 */
function groundMaterial(): MeshLambertMaterial {
  const near = 11; // closer than this the flowers are real ones (flora.ts)
  const uTurf = { value: turfTexture(1024) };
  return extendShader(worldMat(new MeshLambertMaterial()), 'ground', (sh) => {
    Object.assign(sh.uniforms, groundUniforms, markUniforms, { uTurf, uWetSky: skyUniforms.uHorizon });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float level;\nvarying vec3 vGP;\nvarying vec2 vGN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGP = (modelMatrix * vec4(position, 1.0)).xyz;\nvGN = vec2(normal.y, level);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vGP;\nvarying vec2 vGN;\nuniform sampler2D uTurf;\nuniform vec3 uWetSky;\n#define PETAL 0.95 * smoothstep(${near.toFixed(1)}, ${(near * 1.9).toFixed(1)}, 1.0 / gl_FragCoord.w)\n#define PETAL_FAR smoothstep(26.0, 58.0, 1.0 / gl_FragCoord.w)\n#define PETAL_WIDE smoothstep(40.0, 74.0, 1.0 / gl_FragCoord.w)\n${GROUND_GLSL}\n${MARKS_GLSL}\n${CRACKS_GLSL}\n${PAVING_GLSL}`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
  vec4 gBig = texture2D(uNoise, vGP.xz / 32.0), gMid = texture2D(uNoise, vGP.xz / 8.0), gFine = texture2D(uNoise, vGP.xz / 2.0);
  vec3 gMask;
  diffuseColor.rgb = groundColour(vGP.xz, vGP.y, vGN.x, vGN.y, gBig, gMid, gFine, gMask);
  // the painted turf, laid twice at different sizes so it never looks like tiles: matted blades on grass, grit on bare earth
  {
    vec2 tA = texture2D(uTurf, vGP.xz / ${TURF.toFixed(1)}).rg, tB = texture2D(uTurf, vGP.zx / ${(TURF * 1.6).toFixed(1)} + 0.31).rg;
    vec2 turf = mix(tA, tB, smoothstep(0.35, 0.65, gMid.r)) - 0.5;
    float lush = clamp(gMask.x, 0.0, 1.0), bare = (1.0 - lush) * smoothstep(0.2, 0.5, vGP.y) * (1.0 - gMask.z) * (1.0 - 0.75 * gMask.y);
    diffuseColor.rgb *= 1.0 + turf.r * lush * vec3(1.2, 1.12, 1.0) + turf.g * bare * 1.1;
  }
  // roads: whole flagstones, bedded in trodden earth
  vec2 gLean;
  vec3 gGlow;
  {
    vec4 pave = paving(vGP.xz, length(fwidth(vGP.xz)), gLand(vGP.xz), gMid, gFine, uPal[6], gLean, gGlow);
    float dust = gMask.z * smoothstep(0.60, 0.80, gFine.g * 0.4 + gMid.g * 0.6 + 0.06);
    pave.rgb = mix(pave.rgb, uPal[7] * 0.86, dust * 0.8);
    diffuseColor.rgb = mix(diffuseColor.rgb, pave.rgb, pave.a);
    gLean *= pave.a;
    gMask.x *= 1.0 - pave.a;
  }
  // feared ground splits, and where it is worst something glows down there
  float gDread = -gSoul(vGP.xz, gBig, gMid) - 0.16;
  vec3 gEmber = gGlim;
  if (gDread > 0.0) {
    vec3 ck = cracks(vGP.xz + (gMid.rg - 0.5) * 0.6 + (gFine.gr - 0.5) * 0.22, gDread, length(fwidth(vGP.xz)));
    float open = ck.x * smoothstep(0.42, 0.6, vGP.y) * (1.0 - gMask.y * 0.7);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012, 0.009, 0.009), open * 0.92);
    // the glow lives down in the heart of it: nearly white there, red up the walls, and it spills a little on the ground beside
    float hot = smoothstep(0.12, 0.5, gDread) * smoothstep(0.42, 0.60, gBig.r * 0.45 + gMid.g * 0.55) * smoothstep(0.42, 0.6, vGP.y) * (1.0 - gMask.y * 0.7);
    hot *= 0.62 + 0.38 * sin(uTime * 0.9 + gBig.g * 30.0 + gMid.r * 9.0);
    float heat = ck.y * open;
    gEmber = (mix(vec3(0.42, 0.035, 0.004), vec3(1.7, 0.46, 0.06), smoothstep(0.15, 0.75, heat)) + vec3(0.7, 0.75, 0.34) * smoothstep(0.72, 1.0, heat)) * heat * hot;
    gEmber += vec3(0.30, 0.060, 0.010) * exp(-ck.z * 9.0) * hot * (1.0 - open) * 0.55;
  }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += gEmber + gGlow;')
      .replace('#include <opaque_fragment>', `{
  vec4 won = gWonder(vGP.xz);
  // rain lies in the hollows and gives back the sky
  float wet = smoothstep(0.1, 0.6, won.g + (gMid.r - 0.5) * 0.3) * (1.0 - gMask.z);
  if (wet > 0.0) {
    vec3 eye = normalize(vViewPosition);
    float pool = smoothstep(0.60, 0.66, gBig.r * 0.35 + gMid.g * 0.5 + gFine.r * 0.15) * smoothstep(0.55, 0.95, vGN.y), fres = pow(1.0 - clamp(dot(mix(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), pool), eye), 0.0, 1.0), 4.0);
    outgoingLight = mix(outgoingLight, outgoingLight * vec3(0.62, 0.66, 0.72), pool * wet * 0.7);
    outgoingLight = mix(outgoingLight, uWetSky, wet * mix(0.02 + 0.22 * fres, 0.16 + 0.75 * fres, pool));
  }
  outgoingLight += wonderLight(vGP.xz, diffuseColor.rgb, won, gMid, gFine);
  // char goes on smouldering a little while after the flames
  float ash = smoothstep(0.93, 1.0, won.r) * smoothstep(0.60, 0.74, gFine.g * 0.6 + gFine.b * 0.4) * (0.6 + 0.4 * sin(uTime * 2.3 + gMid.r * 40.0));
  outgoingLight += vec3(1.5, 0.30, 0.04) * ash;
}
{ vec4 marks = groundMarks(vGP.xz, length(vViewPosition), 1.0 - smoothstep(0.24, 0.42, gRoad(vGP.xz).x)); outgoingLight = mix(outgoingLight, marks.rgb, marks.a * smoothstep(${(WATER_Y - 0.03).toFixed(3)}, ${(WATER_Y + 0.01).toFixed(3)}, vGP.y)); }\n#include <opaque_fragment>`)
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
  normal = normalize(normal + (viewMatrix * vec4(gLean.x, 0.0, gLean.y, 0.0)).xyz);
  {
    // fine relief from the noise, strongest on rock, fading out before it could shimmer
    float near = smoothstep(46.0, 10.0, length(vViewPosition));
    if (near > 0.0) {
      const float e = 0.06;
      vec2 q = vGP.xz;
      float grit = mix(0.16, 0.035, gMask.y), h0 = gMid.g * 0.5 + gFine.b * grit;
      float hx = texture2D(uNoise, (q + vec2(e, 0.0)) / 8.0).g * 0.5 + texture2D(uNoise, (q + vec2(e, 0.0)) / 2.0).b * grit;
      float hz = texture2D(uNoise, (q + vec2(0.0, e)) / 8.0).g * 0.5 + texture2D(uNoise, (q + vec2(0.0, e)) / 2.0).b * grit;
      float amt = near * (0.05 + 0.17 * gMask.x + 0.8 * gMask.y * (1.0 - gMask.z));
      normal = normalize(normal + (viewMatrix * vec4(vec3(h0 - hx, 0.0, h0 - hz) * amt / e, 0.0)).xyz);
    }
  }`);
  });
}

/**
 * One grid of triangles shared by every chunk, split along the same diagonal as Rapier's heightfield. With a bigger step
 * it has fewer, but its outermost squares still use every point along the chunk's edge, so a coarse chunk meets a fine
 * one without a crack.
 */
function gridIndex(step: number): BufferAttribute {
  const ix: number[] = [], at = (x: number, z: number) => z * V + x;
  for (let z = 0; z < Q; z += step)
    for (let x = 0; x < Q; x += step) {
      const X = x + step, Z = z + step, edge = step > 1 && (x === 0 || z === 0 || X === Q || Z === Q);
      if (!edge) {
        ix.push(at(x, z), at(x, Z), at(X, z), at(X, z), at(x, Z), at(X, Z));
        continue;
      }
      // a fan round the middle, past every point on the sides that lie along the edge
      const rim: number[] = [], side = (fine: boolean, p: (i: number) => number) => {
        for (let i = 0; i < step; i += fine ? 1 : step) rim.push(p(i));
      };
      side(X === Q, (i) => at(X, Z - i));
      side(z === 0, (i) => at(X - i, z));
      side(x === 0, (i) => at(x, z + i));
      side(Z === Q, (i) => at(x + i, Z));
      const mid = at(x + step / 2, z + step / 2);
      rim.forEach((p, i) => ix.push(mid, p, rim[(i + 1) % rim.length]!));
    }
  return new BufferAttribute(new Uint16Array(ix), 1);
}

/** From how far off a chunk's nearest edge is drawn with every facet, and with every second one; past that, every fourth (but on a coast, where it would show as a jagged waterline). */
const FINE = 30, FAIR = 78;

/**
 * The planet's ground: CHUNKS×CHUNKS meshes of CHUNK×CHUNK tiles, SUB facets to a tile side, on the
 * smooth surface of `surfaceY`. Each chunk is drawn at its nearest image to the camera focus,
 * so the world wraps seamlessly in both directions.
 */
export class TerrainMesh {
  readonly group = new Group();
  readonly material = groundMaterial();
  private chunks: Mesh[] = [];
  private fine = gridIndex(1);
  private fair = gridIndex(2);
  private coarse = gridIndex(4);
  /** Lowest and highest world y in each chunk (for culling). */
  readonly yMin = new Float32Array(CHUNKS * CHUNKS);
  readonly yMax = new Float32Array(CHUNKS * CHUNKS);

  constructor(private maps: GroundMaps) {
    this.group.name = 'terrain';
    const index = this.fine;
    for (let c = 0; c < CHUNKS * CHUNKS; c++) {
      const g = new BufferGeometry();
      g.setIndex(index);
      g.setAttribute('position', new BufferAttribute(new Float32Array(V * V * 3), 3));
      g.setAttribute('normal', new BufferAttribute(new Float32Array(V * V * 3), 3));
      g.setAttribute('level', new BufferAttribute(new Float32Array(V * V), 1));
      const m = new Mesh(g, this.material);
      m.matrixAutoUpdate = false;
      // Receive only: casting would redraw all 64 chunks in every shadow pass, and the
      // shading already shows the relief.
      m.receiveShadow = true;
      // The bend moves far geometry down into view, so unbent bounds would cull it wrongly.
      m.frustumCulled = false;
      m.userData.chunk = c;
      this.chunks.push(m);
      this.group.add(m);
      this.rebuild(c);
    }
  }

  rebuildAll(): void {
    for (let c = 0; c < this.chunks.length; c++) this.rebuild(c);
  }

  /** Rewrite one chunk's vertices from the sampled ground. */
  rebuild(c: number): void {
    const g = this.chunks[c]!.geometry, { Y, F } = this.maps;
    const pos = g.getAttribute('position') as BufferAttribute, nor = g.getAttribute('normal') as BufferAttribute, lev = g.getAttribute('level') as BufferAttribute;
    const P = pos.array as Float32Array, NR = nor.array as Float32Array, L = lev.array as Float32Array;
    const cx = (c % CHUNKS) * Q, cz = ((c / CHUNKS) | 0) * Q, M = G - 1;
    let lo = 1e9, hi = -1e9;
    for (let z = 0, i = 0; z < V; z++)
      for (let x = 0; x < V; x++, i++) {
        const gx = cx + x, gz = cz + z, row = (gz & M) * G, y = Y[row + (gx & M)]!;
        P[i * 3] = x / SUB;
        P[i * 3 + 1] = y;
        P[i * 3 + 2] = z / SUB;
        // slopes over half a tile each way: soft, rounded shading
        const nx = (Y[row + ((gx - 2) & M)]! - Y[row + ((gx + 2) & M)]!) * (SUB / 4), nz = (Y[((gz - 2) & M) * G + (gx & M)]! - Y[((gz + 2) & M) * G + (gx & M)]!) * (SUB / 4);
        const l = 1 / Math.hypot(nx, 1, nz);
        NR[i * 3] = nx * l;
        NR[i * 3 + 1] = l;
        NR[i * 3 + 2] = nz * l;
        L[i] = F[row + (gx & M)]!;
        if (y < lo) lo = y;
        if (y > hi) hi = y;
      }
    this.yMin[c] = lo;
    this.yMax[c] = hi;
    pos.needsUpdate = nor.needsUpdate = lev.needsUpdate = true;
  }

  /** Place every chunk at its nearest image to the focus (fx, fz in [0, N)); hide culled ones. Those further from the eye have fewer facets. */
  place(fx: number, fz: number, vis: Uint8Array, eye: Vector3): void {
    for (const m of this.chunks) {
      const c = m.userData.chunk as number;
      m.visible = !!vis[c];
      const cx = (c % CHUNKS) * CHUNK, cz = ((c / CHUNKS) | 0) * CHUNK, half = CHUNK / 2;
      // drawn on whole-planet offsets, so the shader's world position is the tile position
      const ox = Math.round(fx + wd(fx, cx + half) - half), oz = Math.round(fz + wd(fz, cz + half) - half);
      if (m.position.x !== ox || m.position.z !== oz) {
        m.position.set(ox, 0, oz);
        m.updateMatrix();
      }
      if (!m.visible) continue;
      const dx = Math.max(0, Math.abs(eye.x - ox - half) - half), dz = Math.max(0, Math.abs(eye.z - oz - half) - half), away = Math.hypot(dx, dz, eye.y - this.yMax[c]! + bendDrop(ox + half, oz + half));
      const index = away < FINE ? this.fine : away < FAIR || (this.yMin[c]! < WATER_Y && this.yMax[c]! > WATER_Y) ? this.fair : this.coarse;
      if (m.geometry.index !== index) m.geometry.setIndex(index);
    }
  }
}
