import { BufferAttribute, BufferGeometry, Color, Euler, Matrix4, Quaternion, Vector3, type ColorRepresentation } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

import { CLOTH_SURF, surfCoords } from './surfaces';

export type FaceColour = ColorRepresentation | ((face: number, faces: number, centre: Vector3) => ColorRepresentation);

export interface Place {
  pos?: [number, number, number];
  rot?: [number, number, number];
  scale?: [number, number, number] | number;
}

const tmpC = new Color(), m4 = new Matrix4(), q = new Quaternion(), e = new Euler(), v = new Vector3(), s = new Vector3();
const centre = new Vector3(), size = new Vector3(), axis = new Vector3();

/**
 * A tiny model kit: add primitive parts with a colour (or a per-face colour function),
 * place them, and merge everything into one flat-shaded, vertex-coloured geometry.
 * Every building and prop is built this way, so a whole village is a handful of draw calls.
 */
export class Kit {
  private parts: BufferGeometry[] = [];

  /**
   * Add a part. Parts marked `tint` get a per-vertex `tint` of 1: materials made with
   * `tintable()` colour those parts by the instance colour (the tribe's), leaving the rest as is.
   */
  add(g: BufferGeometry, colour: FaceColour, at: Place = {}, tint = false): this {
    const geo = (g.index ? g.toNonIndexed() : g.clone()) as BufferGeometry;
    for (const k of Object.keys(geo.attributes)) if (k !== 'position' && k !== 'normal') geo.deleteAttribute(k);
    geo.computeBoundingBox();
    geo.boundingBox!.getSize(size);
    axis.set(size.x > size.y && size.x >= size.z ? 1 : 0, size.y >= size.x && size.y >= size.z ? 1 : 0, 0);
    if (!axis.x && !axis.y) axis.z = 1;
    const sc = at.scale ?? 1;
    m4.compose(
      v.set(...(at.pos ?? [0, 0, 0])),
      q.setFromEuler(e.set(...(at.rot ?? [0, 0, 0]))),
      typeof sc === 'number' ? s.setScalar(sc) : s.set(...sc),
    );
    geo.applyMatrix4(m4);
    axis.transformDirection(m4);
    const pos = geo.getAttribute('position') as BufferAttribute, n = pos.count, col = new Float32Array(n * 3), faces = n / 3;
    for (let f = 0; f < faces; f++) {
      if (typeof colour === 'function') {
        centre.set(0, 0, 0);
        for (let k = 0; k < 3; k++) centre.add(v.fromBufferAttribute(pos, f * 3 + k));
        centre.multiplyScalar(1 / 3);
        tmpC.set(colour(f, faces, centre));
      } else tmpC.set(colour);
      for (let k = 0; k < 3; k++) col.set([tmpC.r, tmpC.g, tmpC.b], (f * 3 + k) * 3);
    }
    geo.setAttribute('color', new BufferAttribute(col, 3));
    geo.setAttribute('tint', new BufferAttribute(new Float32Array(n).fill(tint ? 1 : 0), 1));
    // a round thing standing upright wraps its straw or daub round itself; anything else is projected flat
    const round = /Cone|Cylinder/.test(g.type) && Math.abs(axis.y) > 0.9;
    geo.setAttribute('surf', new BufferAttribute(surfCoords(pos, geo.getAttribute('normal') as BufferAttribute, geo.getAttribute('color') as BufferAttribute, geo.getAttribute('tint').array, round, axis), 3));
    geo.boundingBox = null;
    this.parts.push(geo);
    return this;
  }

  /**
   * A cloth flag in the tribe's colour, flying toward +x from its pole at (x, y, z): y is its
   * middle. `surfaced()` materials make it wave and paint its border and sun.
   */
  addCloth(x: number, y: number, z: number, w: number, h: number, colour: ColorRepresentation): this {
    const NX = 8, NY = 4, P: number[] = [], U: number[] = [], N: number[] = [];
    const at = (i: number, j: number): [number, number, number, number] => {
      const u = i / NX, t = j / NY;
      return [x + w * u * (1 - 0.26 * u * (1 - Math.abs(2 * t - 1))), y + h * (t - 0.5) * (1 - 0.12 * u), u, t]; // a swallow tail
    };
    for (const side of [1, -1])
      for (let i = 0; i < NX; i++)
        for (let j = 0; j < NY; j++) {
          const q = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)] as const;
          for (const k of side > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) {
            const c = q[k]!;
            P.push(c[0], c[1], z + side * 0.002);
            U.push(c[2], c[3], CLOTH_SURF);
            N.push(0, 0.25, side * 0.97);
          }
        }
    const g = new BufferGeometry(), n = P.length / 3;
    tmpC.set(colour);
    g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(N), 3));
    g.setAttribute('color', new BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => [tmpC.r, tmpC.g, tmpC.b][i % 3]!), 3));
    g.setAttribute('tint', new BufferAttribute(new Float32Array(n).fill(1), 1));
    g.setAttribute('surf', new BufferAttribute(new Float32Array(U), 3));
    this.parts.push(g);
    return this;
  }

  /** Merge another kit's parts in, placed as a whole. */
  addKit(k: Kit, at: Place = {}): this {
    const g = k.build();
    return this.addColoured(g, at);
  }

  /** Add a ready-coloured geometry (position, normal, color, tint and surf attributes), placed. */
  addGeo(g: BufferGeometry, at: Place = {}): this {
    return this.addColoured(g, at);
  }

  private addColoured(g: BufferGeometry, at: Place): this {
    const sc = at.scale ?? 1;
    m4.compose(
      v.set(...(at.pos ?? [0, 0, 0])),
      q.setFromEuler(e.set(...(at.rot ?? [0, 0, 0]))),
      typeof sc === 'number' ? s.setScalar(sc) : s.set(...sc),
    );
    g.applyMatrix4(m4);
    this.parts.push(g);
    return this;
  }

  build(): BufferGeometry {
    const g = mergeGeometries(this.parts)!;
    g.computeBoundingSphere();
    return g;
  }
}
