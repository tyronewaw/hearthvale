import { BufferAttribute, Color, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, MeshStandardMaterial, SRGBColorSpace, Vector3 } from 'three';
import { extendShader, worldMat } from './materials';

/** Colour painted by the sculptor (sRGB bytes) to linear floats. */
const LINEAR = Float32Array.from({ length: 256 }, (_, i) => new Color().setRGB(i / 255, 0, 0, SRGBColorSpace).r);
/**
 * Loose locks of hair, one instance each: a curve worked out by scripts/creatures/hair.py, drawn as a ribbon that the
 * shader cuts into strands. They come in no particular order, so drawing only the first part thins them evenly.
 */
export function unpackLocks(buf: ArrayBuffer, at: number, feather = false): InstancedBufferGeometry | null {
  if (at + 4 > buf.byteLength) return null;
  const n = new Uint32Array(buf, at, 1)[0]!;
  if (!n) return null;
  at += 4;
  const g = new InstancedBufferGeometry(), curve = new Int16Array(buf, at, n * 12);
  at += n * 24;
  const four = () => new Uint8Array(buf, (at += n * 4) - n * 4, n * 4), s8 = (a: Uint8Array) => new Int8Array(a.buffer, a.byteOffset, a.length);
  const side = s8(four()), face = s8(four()), root = four(), tip = four(), bi = four(), bw = four();
  const pt = [0, 1, 2, 3].map(() => new Float32Array(n * 3)), S = new Float32Array(n * 4), N = new Float32Array(n * 3), C = new Float32Array(n * 3), T = new Float32Array(n * 4), L = new Float32Array(n * 2), W = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) {
      for (let j = 0; j < 4; j++) pt[j]![i * 3 + k] = curve[i * 12 + j * 3 + k]! / 16384;
      S[i * 4 + k] = side[i * 4 + k]! / 127;
      N[i * 3 + k] = face[i * 4 + k]! / 127;
      C[i * 3 + k] = LINEAR[root[i * 4 + k]!]!;
      T[i * 4 + k] = LINEAR[tip[i * 4 + k]!]!;
    }
    S[i * 4 + 3] = side[i * 4 + 3]! / 3000; // how wide
    T[i * 4 + 3] = face[i * 4 + 3]! / 127; // shade
    L[i * 2] = root[i * 4 + 3]! / 255; // its own number
    L[i * 2 + 1] = tip[i * 4 + 3]! / 255; // how curly
    const s = bw[i * 4]! + bw[i * 4 + 1]! + bw[i * 4 + 2]! + bw[i * 4 + 3]! || 1;
    for (let k = 0; k < 4; k++) W[i * 4 + k] = bw[i * 4 + k]! / s;
  }
  let curl = 0;
  for (let i = 0; i < n; i++) curl = Math.max(curl, L[i * 2 + 1]!);
  const ROWS = !feather && curl > 0.45 ? 33 : 17; // points along each ribbon: curls need more
  const strip = new Float32Array(ROWS * 6), idx: number[] = [];
  for (let r = 0; r < ROWS; r++) for (let v = 0; v < 2; v++) strip.set([v * 2 - 1, r / (ROWS - 1), 0], (r * 2 + v) * 3);
  // every row for a close look, then every second, then every fourth (`lockDetail`)
  for (const k of [1, 2, 4]) for (let r = 0; r < ROWS - 1; r += k) idx.push(r * 2, r * 2 + 1, (r + k) * 2, r * 2 + 1, (r + k) * 2 + 1, (r + k) * 2);
  g.setAttribute('position', new BufferAttribute(strip, 3));
  g.setIndex(idx);
  pt.forEach((p, j) => g.setAttribute('lk' + j, new InstancedBufferAttribute(p, 3)));
  g.setAttribute('lkSide', new InstancedBufferAttribute(S, 4));
  g.setAttribute('normal', new InstancedBufferAttribute(N, 3));
  g.setAttribute('color', new InstancedBufferAttribute(C, 3));
  g.setAttribute('lkTip', new InstancedBufferAttribute(T, 4));
  g.setAttribute('lkOwn', new InstancedBufferAttribute(L, 2));
  g.setAttribute('skinIndex', new InstancedBufferAttribute(bi.slice(), 4));
  g.setAttribute('skinWeight', new InstancedBufferAttribute(W, 4));
  g.instanceCount = n;
  g.userData.locks = n;
  g.userData.rows = ROWS - 1;
  return g;
}

/** How finely each ribbon bends: 0 smooth, for a close look, to 2. */
export function lockDetail(g: InstancedBufferGeometry, level: number): void {
  const all = (g.userData.rows as number) * 6;
  g.setDrawRange([0, all, all * 1.5][level]!, all >> level);
}

export const lockUniforms = {
  /** Fewer locks are drawn from afar, each a little broader. */
  uFat: { value: 1 },
  /** Where the eye is, in the creature's own space. */
  uEye: { value: new Vector3() },
};

/** Dark feathers turn green and violet with the light, as a cockerel's do. */
export const IRIS = /* glsl */ `
  {
    float nv = abs(dot(normal, normalize(vViewPosition))), dark = (1.0 - smoothstep(0.05, 0.20, dot(diffuseColor.rgb, vec3(0.33)))) * smoothstep(0.9, 1.5, (diffuseColor.g + diffuseColor.b) / max(diffuseColor.r, 0.001));
    totalEmissiveRadiance += mix(vec3(0.10, 0.05, 0.24), mix(vec3(0.02, 0.12, 0.24), vec3(0.03, 0.25, 0.15), smoothstep(0.6, 0.95, nv)), smoothstep(0.3, 0.7, nv)) * dark * 0.16 * crLight * uIris;
  }`;

/** What a feather looks like at t along it and x across it: cut to its outline, with a shaft, barbs and a coloured edge. */
const FEATHER = /* glsl */ `
    float slim = vCurl, av = abs(vLk.x), own = vLk.z * 255.0, side_ = vLk.x < 0.0 ? 3.0 : 9.0;
    // a round tile, or the long point of a hackle
    float shape = mix(sqrt(max(0.0, 1.0 - pow(lkAt, 5.0))) * mix(0.7, 1.0, smoothstep(0.0, 0.3, lkAt)), pow(max(0.0, 1.0 - lkAt), 0.55) * mix(0.8, 1.35, smoothstep(0.0, 0.45, lkAt)), smoothstep(0.2, 0.9, slim));
    float bar = (lkAt + av * 0.22) * mix(26.0, 44.0, slim), fine = bar * 2.6, fb = 1.0 - smoothstep(0.25, 0.8, fwidth(fine)), cell = floor(bar * 0.34 + own * 0.37);
    // here and there the barbs have parted
    float part_ = lkHash(vec2(cell, own + side_)), gapAt = fract(bar * 0.34 + own * 0.37), split_ = step(0.72, part_) * (1.0 - smoothstep(0.0, 0.22, abs(gapAt - 0.5))) * smoothstep(0.35, 1.0, av) * 0.5;
    shape = min(shape, 1.0) * smoothstep(-0.06, 0.16, lkAt) - split_ - 0.05 * lkHash(vec2(floor(fine), own)) * fb;
    float a = clamp((shape - av) / max(fwidth(av - shape), 0.002) + 0.5, 0.0, 1.0);
    #ifdef ALPHA_TO_COVERAGE
      if (a < 0.06) discard;
    #else
      if (a < 0.5) discard;
    #endif
    diffuseColor.a = a;
    float rim = av / max(shape, 0.05), edge = max(smoothstep(mix(mix(0.50, 0.80, uTrim), 0.10, slim), mix(mix(0.82, 0.93, uTrim), 0.42, slim), rim), smoothstep(mix(mix(0.70, 0.86, uTrim), 0.62, slim), mix(mix(0.90, 0.94, uTrim), 0.95, slim), lkAt)) * smoothstep(0.1, 0.4, lkAt);
    diffuseColor.rgb = mix(diffuseColor.rgb * mix(1.0, 0.72, slim * smoothstep(0.1, 0.5, lkAt)), vTip.rgb, edge * 0.92);
    float barb = 0.5 + 0.5 * sin(fine * 6.2832);
    diffuseColor.rgb *= mix(1.0, 0.86 + 0.26 * barb, fb * smoothstep(0.04, 0.14, av)) * (0.9 + 0.2 * lkHash(vec2(own, 5.0)));
    float shaft = (1.0 - smoothstep(0.03, 0.03 + max(0.03, fwidth(av)), av)) * (1.0 - smoothstep(0.55, 0.95, lkAt)) * (1.0 - smoothstep(0.1, 0.35, fwidth(av)));
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.7 + 0.05, shaft * 0.6);
    __NATURE__
    // each lies in the shade of the one above
    diffuseColor.rgb *= mix(0.34, 1.05, smoothstep(0.05, 0.62, lkAt)) * mix(0.55, 1.0, vTip.a) * mix(0.93, 1.04, smoothstep(0.2, 0.9, rim));
`;

/** Ribbons that hang from the skin they grow on, swing with it, and fall the way down really is: locks of hair, or a bird's feathers. */
export function lockMaterial(shared: Record<string, { value: unknown }>, nature: string, feather = false): MeshStandardMaterial {
  return extendShader(worldMat(new MeshStandardMaterial({ vertexColors: true, roughness: feather ? 0.62 : 0.78, metalness: 0, side: DoubleSide, alphaToCoverage: true })), feather ? 'creature-feathers' : 'creature-locks', (sh) => {
    Object.assign(sh.uniforms, shared, lockUniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
attribute vec3 lk0;
attribute vec3 lk1;
attribute vec3 lk2;
attribute vec3 lk3;
attribute vec4 lkSide;
attribute vec4 lkTip;
attribute vec2 lkOwn;
uniform float uTime;
uniform float uFat;
uniform float uClump;
uniform float uWet;
uniform vec3 uDrag;
uniform vec3 uEye;
varying vec3 vLk; // across, along, its own number
varying vec4 vTip;
varying vec3 vTan;
varying float vCurl; // how curly, or how slim a feather is`).replace('#include <begin_vertex>', `
  float t = position.y, o = 1.0 - t;
  vec3 transformed = lk0 * (o * o * o) + lk1 * (3.0 * o * o * t) + lk2 * (3.0 * o * t * t) + lk3 * (t * t * t);
  vec3 lkT = (lk1 - lk0) * (o * o) + (lk2 - lk1) * (2.0 * o * t) + (lk3 - lk2) * (t * t);
  float lkLen = distance(lk0, lk1) + distance(lk1, lk2) + distance(lk2, lk3);
  vec3 lkRel = transformed - lk0;
  vLk = vec3(position.x, t, lkOwn.x);
  vTip = lkTip;
  vCurl = lkOwn.y;`).replace('#include <skinning_vertex>', `#include <skinning_vertex>
  {
    // bones are placed in the world: bring their turn back into the creature's own space
    mat3 M = mat3(bindMatrixInverse) * mat3(skinWeight.x * boneMatX + skinWeight.y * boneMatY + skinWeight.z * boneMatZ + skinWeight.w * boneMatW) * mat3(bindMatrix);
    vec3 N = normalize(M * normal), T = M * lkT, down = vec3(0.0, -1.0, 0.0);
    // it hung straight down when it was combed; wherever down is now, it swings that way
    vec3 sway = uDrag * 0.9 + vec3(sin(uTime * 1.9 + lk0.y * 11.0 + lkOwn.x * 3.0), 0.0, cos(uTime * 1.4 + lk0.x * 13.0 + lkOwn.x * 2.0)) * 0.07;
    vec3 fall = ((down - M * down) * 1.5 + sway)${feather ? ' * mix(0.05, 0.55, lkOwn.y)' : ''}, rel = M * lkRel, root = transformed - rel;
    float far = length(rel), off = dot(rel, N), press = smoothstep(0.1, 0.9, N.y)${feather ? '' : ' * (1.0 - smoothstep(0.72, 0.92, dot(normalize(lk1 - lk0 + 1e-5), normal)))'};
    rel -= N * max(0.0, off - ${feather ? '0.012' : '0.026'}) * ${feather ? '0.2' : '0.62'} * press; // on top of a shoulder it is pressed flat by its own weight
    vec3 way = rel / max(far, 0.0001);
    fall -= way * min(0.0, dot(fall, way)) * 0.5; // held up against its fall, it leans over sideways rather than folding double
    rel += fall * far * (0.25 + 0.75 * t);
    rel += N * max(0.0, ${feather ? 'off * 0.85' : 'max(off * mix(0.45, 0.6, press), min(off, 0.018))'} - dot(rel, N)); // but it never falls into the body
    rel *= far / max(length(rel), 0.0001);
    transformed = root + rel;
    T += fall * lkLen * (0.25 + 0.75 * t);
    T = normalize(T - N * min(0.0, dot(T, N)) * 0.8);
    // a ribbon lies on the coat, half turned to the eye so it never vanishes edge on
    vec3 own = normalize(M * lkSide.xyz), eye = normalize(uEye - transformed), see = cross(T, eye);
    see *= sign(dot(see, own) + 0.0001) / max(length(see), 0.05);
    vec3 S = mix(own, see, ${feather ? '0.12' : '0.6'});
    S = normalize(S - T * dot(S, T));
    // waves, winding round like a ringlet where the hair is curly
    float wave = t * mix(8.0, 14.0, lkOwn.y) + lkOwn.x * 40.0;
${feather ? '' : `    transformed += (S * sin(wave) + N * cos(wave) * smoothstep(0.5, 1.0, lkOwn.y) * 0.8) * lkOwn.y * lkLen * 0.07 * t;
    T = normalize(T + S * cos(wave) * lkOwn.y * lkOwn.y * 0.7 * smoothstep(0.0, 0.3, t));`}
${feather ? `    transformed += N * (0.001 + 0.004 * lkOwn.x + 0.07 * lkLen * t * t); // each a hair's breadth above the next, its tip clear of the swell of the breast
` : ''}    float wide = lkSide.w * uFat * (1.0 - 0.35 * uWet)${feather ? '' : ' * mix(mix(0.7, 1.0, smoothstep(0.0, 0.25, t)) * (1.0 - 0.8 * pow(t, 1.6)), mix(0.62, 1.12, smoothstep(0.0, 0.42, t)) * pow(1.0 - t, 0.62), uClump)'};
    transformed += S * position.x * wide * 0.5;
    vec3 out_ = N - T * dot(N, T) * smoothstep(0.35, 0.8, abs(dot(N, T))) * 0.9; // hair hanging free of a chin faces outwards, not at the ground
    vNormal = normalize(normalMatrix * normalize(out_ + S * position.x * ${feather ? '0.28' : 'mix(0.5, 0.95, uClump)'} + eye * (0.25 + 0.5 * (1.0 - length(out_))) - down * 0.25));
    vTan = normalize(normalMatrix * T);
  }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vLk;
varying vec4 vTip;
varying vec3 vTan;
varying float vCurl;
uniform float uNature;
uniform float uWet;
uniform float crLight;
uniform float uWarm;
uniform float uIris;
uniform float uTrim;
float lkHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
${feather ? '' : `uniform float uClump;
uniform float uRoot;
float lkTone = 0.5;
/** A lock cut into n strands, each ending at its own length and thinning to a point: how solid it is here, its two numbers, and how much of one a pixel covers. */
vec4 lkStrands(float n, float at, float own, float edge, float point) {
  float x = (vLk.x * 0.5 + 0.5) * n + (sin(at * 5.0 + own) * 0.55 + sin(at * 13.0 + own * 1.7) * 0.16) * at * n / 5.0, i = floor(x), fw = fwidth(x);
  float h2 = lkHash(vec2(i + 31.0, own + n)), u = at / (mix(mix(0.58, 1.0, h2), mix(0.84, 1.0, h2), uClump) * edge);
  // (what a pixel sees of this one and of its neighbour, or a crack too thin to draw would show as a row of dots)
  float w = 0.56 * sqrt(max(0.0, 1.0 - pow(u, point))) * smoothstep(-0.03, 0.05 + 0.10 * h2, at), d = abs(x - i - 0.5), e = max(fw, 0.04);
  return vec4(min(1.0, clamp((w - d) / e + 0.5, 0.0, 1.0) + clamp((w - 1.0 + d) / e + 0.5, 0.0, 1.0)), lkHash(vec2(i + 3.0, own + n)), h2, fw);
}`}`).replace('#include <color_fragment>', `#include <color_fragment>
  float lkAt = clamp(vLk.y, 0.0, 1.0);
  {${feather ? FEATHER.replace('__NATURE__', nature) : `
    // a few broad strands, and from close by each of those is many fine ones
    float own = floor(vLk.z * 255.0 + 0.5), edge = 1.0 - pow(abs(vLk.x), 3.0) * 0.35;
    vec4 broad = lkStrands(5.0, lkAt, own, edge, 2.4), fine = lkStrands(16.0, lkAt, own, edge, 6.0);
    float near = 1.0 - smoothstep(0.10, 0.24, broad.w), far = smoothstep(0.45, 1.1, broad.w), h2 = mix(broad.z, fine.z, near * 0.6);
    float h = mix(broad.y, broad.y * 0.45 + fine.y * 0.55, 1.0 - smoothstep(0.5, 1.2, fine.w)), a = mix(broad.x, max(fine.x, broad.x * 0.35), near);
    lkTone = h;
    a = mix(a, clamp(1.25 - pow(lkAt / edge, 1.5) * 1.1, 0.0, 1.0), far);
    #ifdef ALPHA_TO_COVERAGE
      if (a < 0.06) discard;
    #else
      if (a < 0.5) discard;
    #endif
    diffuseColor.a = a;
    float tone = mix(0.72 + 0.56 * h, 1.0, far * 0.7);
    diffuseColor.rgb = mix(diffuseColor.rgb, vTip.rgb, smoothstep(0.3, 1.1, lkAt + (h2 - 0.5) * 0.4) * 0.85) * tone;
    ${nature}
    // dark at the roots, where one lock lies under the next
    diffuseColor.rgb *= mix(uRoot, 1.04, smoothstep(0.0, 0.6, lkAt)) * mix(uRoot * 0.8, 1.0, vTip.a);`}
  }`).replace('#include <normal_fragment_maps>', `
  normal = normalize(vNormal);`).replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
  reflectedLight.indirectDiffuse *= mix(vec3(1.0), vec3(1.42, 0.98, 0.62), uWarm);
#if NUM_DIR_LIGHTS > 0
  {
    // hair shines in a band across its length
    vec3 H = normalize(directionalLights[0].direction + normalize(vViewPosition));
    float th = dot(normalize(vTan), H)${feather ? '' : ' + (lkTone - 0.5) * 0.3'}, band = pow(max(0.0, 1.0 - th * th), 24.0);
    reflectedLight.directDiffuse *= 1.0 + band * vec3(0.85, 0.75, 0.6)${feather ? ' * 0.3' : ''} * smoothstep(0.1, 0.6, lkAt);
  }
#endif`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  // light through the tips, round the outline
  totalEmissiveRadiance += (diffuseColor.rgb * 0.7 + 0.03) * pow(max(0.0, 1.0 - abs(dot(normal, normalize(vViewPosition)))), 3.0) * lkAt * ${feather ? '0.3' : '0.6'} * crLight;${feather ? IRIS : ''}`);
  });
}
