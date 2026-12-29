import { Color, InstancedMesh, Matrix4, MeshBasicMaterial, Quaternion, Vector3, type Scene } from 'three';
import { hash2 } from '../sim/rng';
import { sizeOf } from '../sim/village';
import { CHUNK, CHUNKS, N, idx, wd, type State } from '../sim/world';
import { barkDepth, boulderGeo, castsLeafShadow, flowerGeo, foliageMaterials, setBare, treeShapes } from './foliage';
import { castsShadow } from './materials';
import type { Quality } from './quality';
import type { GroundMaps } from './ground';
import { WATER_Y, surfaceY } from './scale';

/** Crown colours per season (spring, summer, autumn, winter); the leaf textures carry the light and dark. */
const LEAF = [
  ['#7fa83f', '#8fb04a', '#6f9a3c', '#f2b3c8'], // spring, with the odd blossom tree
  ['#6d9c3a', '#7ba642', '#5f8f36', '#88ad4a'],
  ['#d08a35', '#dda544', '#b95a2c', '#c9702e'],
  ['#8a7460', '#957d66', '#7c6856', '#8c7a68'],
].map((s) => s.map((c) => new Color(c)));
const PINE = [
  ['#5e9455', '#558a52', '#6d9f5c'],
  ['#548849', '#4b7e47', '#639452'],
  ['#5b8448', '#527b45', '#6a8f50'],
  ['#46685a', '#3f6152', '#507263'],
].map((s) => s.map((c) => new Color(c)));
const FLOWERS = ['#f0809f', '#f7cf4a', '#fbfaf2', '#a98be0'].map((c) => new Color(c));
const ROCK = ['#a29a8b', '#948c7f', '#aea798'].map((c) => new Color(c));

/** One shape of tree: its crown near and far, and its trunk. */
interface Shape {
  crown: InstancedMesh;
  far: InstancedMesh;
  /** Casts the near crowns' shadows with the simpler shape; never seen itself. */
  shade: InstancedMesh;
  trunk: InstancedMesh;
}

/** How far a tree's trunk keeps from the middle of a home, by the home's level, so no crown grows through a roof. */
const CLEAR = [0.6, 0.75, 0.85, 1.0, 1.25, 1.5, 2.2];
/** From here up it's mountain: only (snow-dusted) pines, and no flowers. */
const ALPINE = 3.15;

/** Flowers further than this aren't drawn: they'd be specks. */
const FLOWER_DIST = 34;

const m4 = new Matrix4(), q4 = new Quaternion(), lean = new Quaternion(), v3 = new Vector3(), s3 = new Vector3(), up = new Vector3(0, 1, 0);

/** A tree's leaves at a season, by its kind (as in `S.tree`) and its tile's hash. */
export function crownColour(kind: number, h: number, se: number): Color {
  const pal = kind === 2 ? PINE[se]! : LEAF[se]!;
  // blossom (index 3 of spring) is rare
  return pal[kind !== 2 && se === 0 ? ((h >>> 9) % 23 === 0 ? 3 : (h >>> 9) % 3) : (h >>> 9) % pal.length]!;
}
export const rockColour = (h: number): Color => ROCK[(h >>> 4) % 3]!;

/** The kind of tree (as in `S.tree`) that stands on a tile: pines high up, and by the sea small trees instead of bushes, which would hang over the bank. */
export function treeKind(S: State, x: number, y: number): number {
  const kind = S.tree[idx(x, y)]!, h = surfaceY(S, x + 0.5, y + 0.5);
  return kind && h > ALPINE ? 2 : kind === 3 && h < 0.5 ? 1 : kind;
}

/** One tree: its kind and shape (as `treeShapes()`), place, turn, width and height, and the colour of its leaves. */
export interface TreeLook {
  k: number;
  pick: number;
  px: number;
  pz: number;
  y: number;
  q: Quaternion;
  sc: number;
  tall: number;
  leaf: Color;
}

/**
 * Trees, flowers and rocks as instanced meshes. Instances are laid out at their chunk's
 * nearest image to the camera focus (the same rule as the terrain), and only re-laid when
 * that layout changes, the flora changes or the season turns.
 */
export class Flora {
  /** Two or three shapes for each of the sim's three kinds of tree. */
  private shapes: Shape[][];
  private flowers: InstancedMesh;
  /** Three shapes of boulder up close, and one light one for the distance. */
  private rocks: InstancedMesh[];
  private layoutKey = '';
  private dirty = true;
  private season = -1;
  private homesKey = '';
  /** The homes and buildings standing on or next to each tile, for keeping trees off their roofs and out of their yards. */
  private homesAt = new Map<number, { x: number; z: number; r: number }[]>();

  constructor(private S: State, scene: Scene, private q: Quality, private maps: GroundMaps) {
    const cap = (N * N) / 6, M = foliageMaterials();
    const add = (m: InstancedMesh) => {
      m.frustumCulled = false;
      m.receiveShadow = true;
      m.count = 0;
      scene.add(m);
      return m;
    };
    // Drawn as nothing in the picture, so only the shadow pass pays for it. (three gives the
    // shadow pass this material's map and alpha test, so it needs the leaves' own.)
    const unseen = [M.leaf, M.pine].map((m) => {
      const u = new MeshBasicMaterial({ map: m.map, alphaTest: 0.4, colorWrite: false, depthWrite: false, depthTest: false });
      u.onBeforeCompile = (sh) => {
        sh.vertexShader = 'void main() { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }';
        sh.fragmentShader = 'void main() { discard; }';
      };
      return u;
    });
    this.shapes = treeShapes().map((pair) => pair.map((t) => {
      const mat = t.pine ? M.pine : M.leaf;
      const crown = add(new InstancedMesh(t.crown, mat, 1400)), far = add(new InstancedMesh(t.far, mat, cap)), trunk = add(new InstancedMesh(t.trunk, M.bark, 1400));
      const shade = add(new InstancedMesh(t.far, unseen[t.pine ? 1 : 0], 1400));
      castsLeafShadow(shade, t.pine);
      castsLeafShadow(far, t.pine);
      castsShadow(trunk);
      trunk.customDepthMaterial = barkDepth();
      return { crown, far, trunk, shade };
    }));
    this.flowers = add(new InstancedMesh(flowerGeo(), M.flower, N * N));
    this.rocks = [3, 8, 21, 8].map((seed, i) => {
      const m = add(new InstancedMesh(boulderGeo(seed, i === 3), M.rock, N * N / 8));
      castsShadow(m);
      return m;
    });
  }

  setState(S: State): void {
    this.S = S;
    this.dirty = true;
    this.felt = 0;
    this.stirred();
  }

  markDirty(): void {
    this.dirty = true;
  }

  /** Which tiles bloom for love, and which have lost their flowers to dread, last time we laid them out. */
  private blooms = new Int8Array(N * N);
  private felt = 0;
  /** The land feels differently somewhere: now and then, see whether that shows in the flowers. */
  stirred(): void {
    if (this.felt++ % 5) return;
    for (let t = 0; t < N * N; t++) {
      const l = this.S.land[t]!, b = l < -25 ? -1 : l > 22 && hash2(t, 61) % 100 < (l - 12) * 1.1 ? 1 : 0;
      if (b !== this.blooms[t]) [this.blooms[t], this.dirty] = [b, true];
    }
  }

  setSeason(se: number): void {
    if (se !== this.season) {
      this.season = se;
      setBare(se === 3);
      this.dirty = true;
    }
  }

  /**
   * Lay out the instances in visible chunks. Re-laid only when the chunk images flip (the
   * focus crosses a line at 8 + 16k), the visible set changes, the camera moves to another
   * LOD cell, or the flora or season changes.
   */
  update(fx: number, fz: number, vis: Uint8Array, camX: number, camY: number, camZ: number): void {
    let mask = '';
    for (let i = 0; i < vis.length; i += 16) {
      let w = 0;
      for (let j = 0; j < 16; j++) w = (w << 1) | (vis[i + j] ? 1 : 0);
      mask += w.toString(36) + '.';
    }
    let grown = 0;
    for (const b of this.S.homes) grown += b.id * 7 + b.lv + (b.up > 0 ? 3 : 0);
    const homes = `${this.S.homes.length},${grown},${this.S.structs.length}`;
    if (homes !== this.homesKey) {
      this.homesKey = homes;
      this.dirty = true;
      this.homesAt.clear();
      const yards = [...this.S.homes.map((b) => ({ x: b.x, y: b.y, n: 1, r: CLEAR[b.lv + (b.up > 0 ? 1 : 0)]! })), ...this.S.structs.map((s) => ({ x: s.x, y: s.y, n: sizeOf(s), r: sizeOf(s) * 0.62 + 0.45 }))];
      for (const b of yards)
        for (let dy = -2; dy <= 1 + b.n; dy++)
          for (let dx = -2; dx <= 1 + b.n; dx++) {
            const t = idx(b.x + dx, b.y + dy), at = { x: b.x + b.n / 2, z: b.y + b.n / 2, r: b.r };
            const list = this.homesAt.get(t);
            if (list) list.push(at);
            else this.homesAt.set(t, [at]);
          }
    }
    const key = `${Math.floor((fx - CHUNK / 2) / CHUNK)},${Math.floor((fz - CHUNK / 2) / CHUNK)}|${mask}|${Math.round(camX / 4)},${Math.round(camY / 4)},${Math.round(camZ / 4)}`;
    if (!this.dirty && key === this.layoutKey) return;
    this.dirty = false;
    this.layoutKey = key;
    this.rebuild(fx, fz, vis, camX, camY, camZ);
  }

  /** The tile whose tree is out of the ground, in the pet's arms. */
  private pulled = -1;
  pull(tile: number): void {
    if (tile === this.pulled) return;
    this.pulled = tile;
    this.dirty = true;
  }

  /** Just which tree stands on a tile, and how: its shape, place (torus x/z), size, turn and colour. */
  treeOn(x: number, y: number): TreeLook {
    const S = this.S, se = Math.max(0, this.season), h = hash2(x, y);
    let px = x + 0.5 + ((h % 37) / 37 - 0.5) * 0.36, pz = y + 0.5 + (((h >>> 6) % 37) / 37 - 0.5) * 0.36, gy = surfaceY(S, px, pz);
    // a tree whose tile runs down into the sea stands on the driest part of it
    if (gy < WATER_Y + 0.3)
      for (const [ax, az] of [[0.06, 0.06], [0.94, 0.06], [0.06, 0.94], [0.94, 0.94]] as const) {
        const e = surfaceY(S, x + ax, y + az);
        if (e > gy) {
          gy = e;
          px = x + ax;
          pz = y + az;
        }
      }
    let tight = 1;
    for (const b of this.homesAt.get(idx(x, y)) ?? []) {
      const dx = wd(b.x, px), dz = wd(b.z, pz), d = Math.hypot(dx, dz);
      if (d >= b.r) continue;
      // lean out of the way, and stay small if there's still not much room
      const e = Math.min(b.r, d + 0.45), u = d > 0.01 ? e / d - 1 : 0, nx = px + dx * u, nz = pz + dz * u;
      if (surfaceY(S, nx, nz) > WATER_Y + 0.12) {
        px = nx;
        pz = nz;
        gy = surfaceY(S, px, pz);
      }
      tight = Math.min(tight, 0.62 + 0.38 * (e / b.r));
    }
    const alpine = gy > ALPINE, k = Math.max(0, treeKind(S, x, y) - 1), pick = (h >>> 21) % this.shapes[k]!.length;
    // a few old giants, many of middling size, and saplings; stunted near the tops
    const age = ((h >>> 12) % 97) / 97, sc = (k === 1 ? 0.72 + age * 0.62 : k === 2 ? 0.8 + age * 0.75 : 0.82 + age * age * 0.72) * tight * (alpine ? 0.8 : 1);
    const q = new Quaternion().setFromAxisAngle(up, ((h >>> 3) % 628) / 100);
    // on a slope a bush leans out with the ground, and a trunk goes in deep enough for its downhill side
    const gx = (surfaceY(S, px + 0.2, pz) - surfaceY(S, px - 0.2, pz)) * 2.5, gz = (surfaceY(S, px, pz + 0.2) - surfaceY(S, px, pz - 0.2)) * 2.5;
    if (k === 2) q.premultiply(lean.setFromUnitVectors(up, v3.set(-gx, 1, -gz).normalize()));
    return { k, pick, px, pz, y: gy - 0.03 - (k === 2 ? 0.075 * sc : Math.min(0.12, Math.hypot(gx, gz) * 0.09)), q, sc, tall: sc * (0.9 + ((h >>> 17) % 17) / 70), leaf: crownColour(k + 1, h, se) };
  }

  private rebuild(fx: number, fz: number, vis: Uint8Array, camX: number, camY: number, camZ: number): void {
    const S = this.S, se = Math.max(0, this.season);
    const near = [[0, 0, 0], [0, 0], [0, 0]], farN = [[0, 0, 0], [0, 0], [0, 0]], nr = [0, 0, 0, 0];
    let nf = 0;
    const half = CHUNK / 2;
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const t = idx(x, y), tree = S.tree[t]!, bloom = this.blooms[t]!, flower = bloom < 0 ? 0 : S.flower[t]! || (bloom && !tree && !S.rock[t] ? 1 + (hash2(t, 62) % 4) : 0), rock = S.rock[t]!;
        if (!tree && !flower && !rock) continue;
        if (!vis[((y / CHUNK) | 0) * CHUNKS + ((x / CHUNK) | 0)]) continue;
        // place with the tile's chunk, exactly as the terrain does
        const ccx = x - (x % CHUNK) + half, ccz = y - (y % CHUNK) + half;
        const ox = fx + wd(fx, ccx) - ccx, oz = fz + wd(fz, ccz) - ccz;
        const h = hash2(x, y);
        if (tree && t !== this.pulled) {
          const L = this.treeOn(x, y), { k, pick, px, pz } = L, T = this.shapes[k]![pick]!;
          m4.compose(v3.set(ox + px, L.y, oz + pz), L.q, s3.set(L.sc, L.tall, L.sc));
          if (Math.hypot(ox + px - camX, L.y - camY, oz + pz - camZ) > this.q.trees || near[k]![pick]! >= T.crown.instanceMatrix.count) {
            const i = farN[k]![pick]!++;
            T.far.setMatrixAt(i, m4);
            T.far.setColorAt(i, L.leaf);
          } else {
            const i = near[k]![pick]!++;
            T.crown.setMatrixAt(i, m4);
            T.trunk.setMatrixAt(i, m4);
            T.shade.setMatrixAt(i, m4);
            T.crown.setColorAt(i, L.leaf);
          }
        }
        if (flower && se !== 3 && (se !== 2 || h % 4 === 0) && surfaceY(S, x + 0.5, y + 0.5) < ALPINE && ((h >>> 20) % 100) / 100 < this.q.flowers && Math.hypot(ox + x - camX, oz + y - camZ) < FLOWER_DIST) {
          // a drift of one or two colours, thicker in the middle
          const n = 7 + ((h >>> 5) % 6), cx = x + 0.35 + ((h >>> 8) % 31) / 100, cz = y + 0.35 + ((h >>> 13) % 31) / 100;
          for (let j = 0; j < n && nf < this.flowers.instanceMatrix.count; j++) {
            const hj = hash2(x * 7 + j, y * 13 + j * 3), a = ((hj % 628) / 100), r = 0.42 * Math.sqrt(((hj >>> 10) % 100) / 100);
            const px = cx + Math.cos(a) * r, pz = cz + Math.sin(a) * r, gy = surfaceY(S, px, pz), sc = (0.46 + ((hj >>> 17) % 50) / 160) * (bloom ? 0.92 : 1);
            if (this.maps.sandy(px, pz, gy) || (bloom && this.maps.kept(px, pz))) continue;
            q4.setFromAxisAngle(v3.set(Math.cos(a), 6, Math.sin(a)).normalize(), a * 3);
            m4.compose(v3.set(ox + px, gy - 0.01, oz + pz), q4, s3.setScalar(sc));
            this.flowers.setMatrixAt(nf, m4);
            this.flowers.setColorAt(nf, FLOWERS[(flower - 1 + (j % 4 === 3 ? 1 : 0)) % 4]!);
            nf++;
          }
        }
        if (rock) {
          const sc = 0.6 + rock * 0.3, px = x + 0.5 + ((h % 29) / 29 - 0.5) * 0.3, pz = y + 0.5 + (((h >>> 5) % 29) / 29 - 0.5) * 0.3;
          const k = Math.hypot(ox + px - camX, surfaceY(S, px, pz) - camY, oz + pz - camZ) > this.q.trees ? 3 : h % 3, m = this.rocks[k]!;
          q4.setFromAxisAngle(up, ((h >>> 8) % 628) / 100);
          m4.compose(v3.set(ox + px, surfaceY(S, px, pz) + 0.05 * sc, oz + pz), q4, s3.set(sc * 1.15, sc * (0.8 + ((h >>> 14) % 30) / 80), sc));
          m.setMatrixAt(nr[k]!, m4);
          m.setColorAt(nr[k]!, rockColour(h));
          nr[k]!++;
        }
      }
    const flush = (m: InstancedMesh, n: number) => {
      m.count = n;
      m.visible = n > 0;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    };
    this.shapes.forEach((pair, k) => pair.forEach((T, i) => {
      flush(T.crown, near[k]![i]!);
      flush(T.trunk, near[k]![i]!);
      flush(T.shade, near[k]![i]!);
      flush(T.far, farN[k]![i]!);
    }));
    flush(this.flowers, nf);
    this.rocks.forEach((m, k) => flush(m, nr[k]!));
  }
}
