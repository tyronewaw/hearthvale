import { BufferAttribute, BufferGeometry } from 'three';
import { surfCoords } from './surfaces';

/**
 * Models made in Blender by scripts/blender/*.py (see hvblend.export): plain triangles in game
 * axes, packed as base64 of the vertex and index counts (uint32), the distinct vertices as int16
 * positions (1/4096 units), int8 normals and one byte each (an index into the file's colour
 * palette, with bit 7 set on tinted parts), then uint16 triangle indices.
 */
export interface BlendFile {
  /** Linear RGB colours. */
  palette: number[][];
  models: Record<string, string>;
}

function bytes(b64: string): Uint8Array {
  const s = atob(b64), out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

/** A geometry with position, normal, color, tint and surf attributes, or null if the file lacks the model. */
export function blendGeo(file: BlendFile, name: string): BufferGeometry | null {
  const b64 = file.models[name];
  if (!b64) return null;
  const raw = bytes(b64), [nv, n] = new Uint32Array(raw.buffer.slice(0, 8)) as unknown as [number, number];
  const at = (k: number) => 8 + nv * k;
  const pos = new Int16Array(raw.buffer.slice(8, at(6))), nor = new Int8Array(raw.buffer.slice(at(6), at(9))), col = raw.subarray(at(9), at(10));
  const idx = new Uint16Array(raw.buffer.slice(at(10), at(10) + n * 2));
  // unindexed, like the kit's geometry, so the two merge
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3), T = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const v = idx[i]!, c = file.palette[col[v]! & 0x7f]!;
    for (let k = 0; k < 3; k++) {
      P[i * 3 + k] = pos[v * 3 + k]! / 4096;
      N[i * 3 + k] = nor[v * 3 + k]! / 127;
      C[i * 3 + k] = c[k]!;
    }
    T[i] = col[v]! & 0x80 ? 1 : 0;
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(P, 3));
  g.setAttribute('normal', new BufferAttribute(N, 3));
  g.setAttribute('color', new BufferAttribute(C, 3));
  g.setAttribute('tint', new BufferAttribute(T, 1));
  g.setAttribute('surf', new BufferAttribute(surfCoords(g.getAttribute('position') as BufferAttribute, g.getAttribute('normal') as BufferAttribute, g.getAttribute('color') as BufferAttribute, T, true, null), 3));
  g.computeBoundingSphere();
  return g;
}
