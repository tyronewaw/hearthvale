import { Color, DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, RepeatWrapping, UnsignedByteType, Vector3, type BufferAttribute, type Material } from 'three';
import { Rng } from '../sim/rng';
import { groundUniforms } from './ground';
import { extendShader } from './materials';

/**
 * What a model's painted faces are made of. Buildings are plain coloured triangles; each vertex
 * also carries `surf` (u, v and one of these kinds), and `surfaced()` materials add straw
 * fibres, wood grain, stone grit or daubed wattle on top, with a little relief.
 */
export const enum Surf { plain, straw, wood, stone, daub }
/** Flags (Kit.addCloth): u runs out from the pole and v up the cloth, both 0 to 1. */
export const CLOTH_SURF = 5;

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

const S = 256;
/** Draw one tileable layer: `draw` paints with whatever offset it's given, nine times round. */
function layer(base: number, draw: (x: CanvasRenderingContext2D, R: Rng) => void, seed: number): Uint8ClampedArray {
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const x = cv.getContext('2d', { willReadFrequently: true })!;
  x.fillStyle = `rgb(${base},${base},${base})`;
  x.fillRect(0, 0, S, S);
  for (const oy of [-S, 0, S])
    for (const ox of [-S, 0, S]) {
      x.save();
      x.translate(ox, oy);
      draw(x, new Rng(seed));
      x.restore();
    }
  return x.getImageData(0, 0, S, S).data;
}
const grey = (v: number, al = 1) => `rgba(${v | 0},${v | 0},${v | 0},${al})`;

function surfTexture(): DataTexture {
  // canvas y runs down, texture v runs up: straw tips point down the slope
  const straw = layer(104, (x, R) => {
    for (let i = 0; i < 620; i++) {
      const px = R.next() * S, py = R.next() * S, l = 26 + R.next() * 60, w = 1.6 + R.next() * 2.4, lean = (R.next() - 0.5) * 9, v = 62 + R.next() * 176;
      x.strokeStyle = grey(v, 0.9);
      x.lineWidth = w;
      x.beginPath();
      x.moveTo(px, py);
      x.quadraticCurveTo(px + lean * 0.3, py + l * 0.5, px + lean, py + l);
      x.stroke();
    }
  }, 21);
  const wood = layer(138, (x, R) => {
    for (let i = 0; i < 150; i++) {
      const px = R.next() * S, py = R.next() * S, l = 60 + R.next() * 170, v = R.next() < 0.3 ? 46 : 100 + R.next() * 110;
      x.strokeStyle = grey(v, v < 60 ? 0.75 : 0.55);
      x.lineWidth = 1 + R.next() * (v < 60 ? 1.6 : 4);
      x.beginPath();
      x.moveTo(px, py);
      x.bezierCurveTo(px + (R.next() - 0.5) * 10, py + l * 0.3, px + (R.next() - 0.5) * 10, py + l * 0.7, px + (R.next() - 0.5) * 6, py + l);
      x.stroke();
    }
    for (let i = 0; i < 3; i++) {
      const px = R.next() * S, py = R.next() * S;
      for (let r = 9; r > 1; r -= 2.6) {
        x.strokeStyle = grey(60 + r * 9, 0.8);
        x.lineWidth = 1.5;
        x.beginPath();
        x.ellipse(px, py, r * 0.7, r * 1.3, 0, 0, 7);
        x.stroke();
      }
    }
  }, 22);
  const blotch = (x: CanvasRenderingContext2D, R: Rng, count: number, r0: number, r1: number, al: number) => {
    for (let i = 0; i < count; i++) {
      const px = R.next() * S, py = R.next() * S, r = r0 + R.next() * (r1 - r0), v = 60 + R.next() * 160;
      const g = x.createRadialGradient(px, py, 0, px, py, r);
      g.addColorStop(0, grey(v, al));
      g.addColorStop(1, grey(v, 0));
      x.fillStyle = g;
      x.fillRect(px - r, py - r, r * 2, r * 2);
    }
  };
  const stone = layer(128, (x, R) => {
    blotch(x, R, 70, 14, 46, 0.45);
    blotch(x, R, 620, 2, 6, 0.6);
    for (let i = 0; i < 9; i++) {
      let px = R.next() * S, py = R.next() * S, an = R.next() * 7;
      x.strokeStyle = grey(44, 0.7);
      x.lineWidth = 1.6;
      x.beginPath();
      x.moveTo(px, py);
      for (let j = 0; j < 7; j++) {
        an += (R.next() - 0.5) * 1.2;
        px += Math.cos(an) * 11;
        py += Math.sin(an) * 11;
        x.lineTo(px, py);
      }
      x.stroke();
    }
  }, 23);
  const daub = layer(132, (x, R) => {
    blotch(x, R, 50, 16, 44, 0.4);
    // finger strokes in the mud, bits of straw, and hairline cracks
    for (let i = 0; i < 170; i++) {
      const px = R.next() * S, py = R.next() * S, l = 14 + R.next() * 34;
      x.strokeStyle = grey(R.next() < 0.5 ? 92 : 178, 0.3);
      x.lineWidth = 2 + R.next() * 4;
      x.beginPath();
      x.moveTo(px, py);
      x.quadraticCurveTo(px + l * 0.5, py + (R.next() - 0.5) * 14, px + l, py + (R.next() - 0.5) * 8);
      x.stroke();
    }
    for (let i = 0; i < 80; i++) {
      const px = R.next() * S, py = R.next() * S, an = R.next() * 7;
      x.strokeStyle = grey(R.next() < 0.6 ? 206 : 62, 0.7);
      x.lineWidth = 1.2;
      x.beginPath();
      x.moveTo(px, py);
      x.lineTo(px + Math.cos(an) * 9, py + Math.sin(an) * 9);
      x.stroke();
    }
  }, 24);
  const data = new Uint8Array(S * S * 4);
  // rows upside down, because a data texture's first row is v = 0
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) [straw, wood, stone, daub].forEach((l, k) => (data[((S - 1 - y) * S + x) * 4 + k] = l[(y * S + x) * 4]!));
  const t = new DataTexture(data, S, S, RGBAFormat, UnsignedByteType);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}
let tex: DataTexture | null = null;

/** Give a vertex-coloured material the texture of what each face is made of (needs `surf`). */
export function surfaced<T extends Material>(m: T): T {
  return extendShader(m, 'surf', (sh) => {
    sh.uniforms.uTimeC = groundUniforms.uTime;
    sh.uniforms.uSurf = { value: (tex ??= surfTexture()) };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 surf;\nuniform float uTimeC;\nvarying vec2 vSurfUv;\nvarying float vFold;\nflat varying float vSurfK;')
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
vSurfUv = surf.xy;
vSurfK = surf.z;
vFold = 0.0;
if (surf.z > 4.5) {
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
      .replace('#include <common>', '#include <common>\nuniform sampler2D uSurf;\nvarying vec2 vSurfUv;\nvarying float vFold;\nflat varying float vSurfK;\nfloat surfH = 0.5, surfRelief = 0.0;')
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
  {
    vec4 s = texture2D(uSurf, vSurfUv), big = texture2D(uSurf, vSurfUv * 0.23 + 0.37);
    vec4 pick = vec4(equal(vec4(vSurfK), vec4(1.0, 2.0, 3.0, 4.0)));
    float on = dot(pick, vec4(1.0));
    surfH = mix(0.5, dot(s, pick), on);
    surfRelief = dot(pick, vec4(0.050, 0.030, 0.045, 0.022));
    float amount = dot(pick, vec4(1.25, 1.0, 1.05, 0.62));
    diffuseColor.rgb *= max(0.12, 1.0 + (surfH - 0.47) * amount) * mix(1.0, 0.72 + 0.56 * dot(big, pick), on);
    // old straw greys where the weather gets at it, and stone catches lichen
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.333))) * vec3(1.06, 1.0, 0.9), pick.x * smoothstep(0.5, 0.75, big.z) * 0.45);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.93, 1.02, 0.70), pick.z * smoothstep(0.52, 0.7, big.w) * 0.6);
    if (vSurfK > 4.5) {
      // a cream border and a painted sun on dyed cloth, light and dark along its folds
      vec2 q = (vSurfUv - vec2(0.4, 0.5)) * vec2(1.5, 1.0);
      float r = length(q), rays = step(0.45, abs(sin(atan(q.y, q.x) * 4.0)));
      float cream = max(smoothstep(0.41, 0.43, abs(vSurfUv.y - 0.5)), max(smoothstep(0.17, 0.15, r), smoothstep(0.2, 0.22, r) * smoothstep(0.31, 0.29, r) * rays));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80, 0.68, 0.45), cream * 0.9) * (1.0 + vFold * 0.3);
    }
  }`)
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
  if (surfRelief > 0.0) {
    // slopes read from the texture itself, turned into the view by the face's own uv directions
    vec4 pick = vec4(equal(vec4(vSurfK), vec4(1.0, 2.0, 3.0, 4.0)));
    const float e = 1.5 / 256.0;
    float du = dot(texture2D(uSurf, vSurfUv + vec2(e, 0.0)), pick) - surfH, dv = dot(texture2D(uSurf, vSurfUv + vec2(0.0, e)), pick) - surfH;
    vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition);
    vec2 ux = dFdx(vSurfUv), uy = dFdy(vSurfUv);
    vec3 r1 = cross(py, normal), r2 = cross(normal, px), tu = r1 * ux.x + r2 * uy.x, tv = r1 * ux.y + r2 * uy.y;
    float len = inversesqrt(max(max(dot(tu, tu), dot(tv, tv)), 1e-12));
    // relief fades out as fibres shrink towards a pixel, so nothing sparkles
    float fade = smoothstep(0.030, 0.007, max(length(ux), length(uy)));
    normal = normalize(normal - (tu * du + tv * dv) * len * surfRelief * fade * 60.0);
  }`);
  });
}
