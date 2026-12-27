import { BufferAttribute, IcosahedronGeometry, Vector3, type BufferGeometry } from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { Rng } from '../sim/rng';

/** A block of stone about one unit across: a ball cut by six rough sides and a few chips off the corners. */
export function chiselled(seed: number, detail: number): BufferGeometry {
  const R = new Rng(seed * 97 + 13), g = new IcosahedronGeometry(1, detail), P = g.getAttribute('position') as BufferAttribute, d = new Vector3();
  const cuts: { n: Vector3; d: number }[] = [];
  const jit = (k: number) => new Vector3(R.next() - 0.5, R.next() - 0.5, R.next() - 0.5).multiplyScalar(k);
  for (const [x, y, z] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const) cuts.push({ n: new Vector3(x, y, z).add(jit(0.4)).normalize(), d: 0.7 + R.next() * 0.12 });
  for (let i = 0; i < 8; i++) cuts.push({ n: jit(1).add(new Vector3(0, 0.15, 0)).normalize(), d: 0.74 + R.next() * 0.16 });
  for (let i = 0; i < P.count; i++) {
    d.fromBufferAttribute(P, i).normalize();
    let r = 1.12;
    for (const c of cuts) {
      const q = d.dot(c.n);
      if (q > 0.01) r = Math.min(r, c.d / q);
    }
    P.setXYZ(i, d.x * r, d.y * r, d.z * r);
  }
  return g;
}

/** Weld a geometry's corners and shade it softly, so chiselled edges look worn rather than cut. */
export function worn(g: BufferGeometry): BufferGeometry {
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  const w = mergeVertices(g, 1e-3);
  w.computeVertexNormals();
  return w.toNonIndexed();
}
