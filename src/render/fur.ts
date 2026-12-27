import {
  BufferAttribute, BufferGeometry, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshLambertMaterial,
} from 'three';
import { extendShader, worldMat } from './materials';

/** Coat of a pet: hair length and thickness of the strands (model units). */
export interface Coat {
  length: number;
  /** Strands per unit. */
  density: number;
  /** How far the tips hang down, as a share of the length. */
  droop: number;
}

/** The parts of a model that grow fur (tint = 1), as their own geometry; null if it has none. */
function furry(g: BufferGeometry): BufferGeometry | null {
  const tint = g.getAttribute('tint').array, keep: number[] = [];
  for (let i = 0; i < tint.length; i++) if (tint[i]) keep.push(i);
  if (!keep.length) return null;
  const out = new BufferGeometry();
  for (const k of ['position', 'normal', 'color']) {
    const a = g.getAttribute(k).array, b = new Float32Array(keep.length * 3);
    keep.forEach((i, j) => b.set([a[i * 3]!, a[i * 3 + 1]!, a[i * 3 + 2]!], j * 3));
    out.setAttribute(k, new BufferAttribute(b, 3));
  }
  return out;
}

/** The material for a coat: one per species and stage. */
export function coatMaterial(c: Coat): MeshLambertMaterial {
  return extendShader(worldMat(new MeshLambertMaterial({ vertexColors: true })), `fur${c.length}|${c.density}|${c.droop}`, (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float shell;\nvarying vec3 vFur;\nvarying float vShell;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  vFur = position * ${c.density.toFixed(1)};
  vShell = shell;
  transformed += (normal * shell - vec3(0.0, shell * shell * ${c.droop.toFixed(2)}, 0.0)) * ${c.length.toFixed(4)};`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vFur;
varying float vShell;
vec4 furHash(vec3 p) {
  vec4 q = fract(p.xyzx * vec4(0.1031, 0.1030, 0.0973, 0.1099));
  q += dot(q, q.wzxy + 33.33);
  return fract((q.xxyz + q.yzzw) * q.zywx);
}`).replace('#include <color_fragment>', `#include <color_fragment>
  {
    // each cell of space holds one strand: thick at the root, thin at the tip, some longer than others
    vec3 fc = floor(vFur - 0.5);
    float best = 1.0;
    for (int i = 0; i < 8; i++) {
      vec3 c = fc + vec3(i & 1, (i >> 1) & 1, (i >> 2) & 1);
      vec4 h = furHash(c);
      float d = distance(vFur, c + 0.2 + h.xyz * 0.6) + (1.0 - h.w) * vShell * 0.35;
      best = min(best, d);
    }
    // too far away to see strands: a soft, solid coat
    float blur = smoothstep(0.35, 1.1, length(fwidth(vFur)));
    if (mix(best, 0.42, blur) > 0.78 * (1.0 - vShell * 0.8)) discard;
    diffuseColor.rgb *= mix(0.72, 1.1, vShell) + (0.35 - best) * 0.22 * (1.0 - blur);
  }`);
  });
}

/** Fur over a model part: shells of its furry triangles, each a little further out, drawn in one call. */
export function furShells(g: BufferGeometry, mat: MeshLambertMaterial, layers: number): InstancedMesh | null {
  const f = furry(g);
  if (!f) return null;
  f.setAttribute('shell', new InstancedBufferAttribute(Float32Array.from({ length: layers }, (_, i) => (i + 1) / layers), 1));
  const m = new InstancedMesh(f, mat, layers), id = new Matrix4();
  for (let i = 0; i < layers; i++) m.setMatrixAt(i, id);
  m.receiveShadow = true;
  m.frustumCulled = false;
  return m;
}
