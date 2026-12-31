import { Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshBasicMaterial, Quaternion, Vector3, type Scene } from 'three';
import { hash2 } from '../sim/rng';
import { sizeOf } from '../sim/village';
import { CHUNK, CHUNKS, N, SMALL, chunkOfTile, chunksRound, idx, wd, type State } from '../sim/world';
import { barkDepth, boulderGeo, castsLeafShadow, flowerGeo, foliageMaterials, setBare, setTreeSwap, treeShapes } from './foliage';
import { castUnseen, shadeWhere } from './casters';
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

/** Copies of something, standing about the planet: 16 numbers of matrix each (x and z as on the torus) and 3 of colour. */
interface Copies { at: number[]; hue: number[] }
const copies = (): Copies => ({ at: [], hue: [] });

/** Everything that grows in one chunk, worked out once and kept until something there changes. */
interface Patch {
  trees: Copies[];
  rocks: Copies[];
  flowers: Copies;
}

/** Meshes that draw the same copies (a crown, its trunk, its shadow), and so share what is sent to the graphics card. */
class Rows {
  private at: InstancedBufferAttribute;
  private hue: InstancedBufferAttribute;
  private n = 0;

  constructor(readonly meshes: InstancedMesh[], private cap: number) {
    this.at = new InstancedBufferAttribute(new Float32Array(cap * 16), 16).setUsage(DynamicDrawUsage);
    this.hue = new InstancedBufferAttribute(new Float32Array(cap * 3), 3).setUsage(DynamicDrawUsage);
    for (const m of meshes) {
      m.instanceMatrix = this.at;
      m.instanceColor = this.hue;
    }
  }

  /** Copy number `i` of `c`, moved to its chunk's nearest image. */
  add(c: Copies, i: number, ox: number, oz: number): void {
    if (this.n >= this.cap) return;
    const A = this.at.array, H = this.hue.array, a = this.n * 16, h = this.n * 3;
    for (let k = 0; k < 16; k++) A[a + k] = c.at[i * 16 + k]!;
    A[a + 12]! += ox;
    A[a + 14]! += oz;
    for (let k = 0; k < 3; k++) H[h + k] = c.hue[i * 3 + k]!;
    this.n++;
  }

  /** Send just the copies in use. */
  done(): void {
    for (const m of this.meshes) {
      m.count = this.n;
      m.visible = this.n > 0;
    }
    if (this.n)
      for (const b of [this.at, this.hue]) {
        b.clearUpdateRanges();
        b.addUpdateRange(0, this.n * b.itemSize);
        b.needsUpdate = true;
      }
    this.n = 0;
  }
}

/** How far a tree's trunk keeps from the middle of a home, by the home's level, so no crown grows through a roof. */
const CLEAR = [0.6, 0.75, 0.85, 1.0, 1.25, 1.5, 2.2];
/** From here up it's mountain: only (snow-dusted) pines, and no flowers. */
const ALPINE = 3.15;

/** Room kept clear of trees round a building's middle. */
interface Yard { x: number; z: number; r: number }
const ROCK_SEEDS = [3, 8, 21];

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

/** Trees further off than the first change of model by this many times change again, into the least one. */
const LEAST = 2.1;

/** How far the camera moves before what is near and far is sorted again. The lists overlap by this much, so nothing shows. */
const STRIDE = 2;

/**
 * Trees, flowers and rocks as instanced meshes, laid out at their chunk's nearest image to the
 * camera focus (the same rule as the terrain). Each chunk's are worked out once and kept; laying
 * them out only copies the chunks in view. Trees near the changeover from fine to light model are
 * in both lists, and the shader swaps their leaves over one by one (`grove` in foliage.ts).
 */
export class Flora {
  /** Shapes in each of the sim's three kinds of tree, and where each kind's first one is in `near` and `far`. */
  private picks: number[];
  private near: Rows[] = [];
  private far: Rows[] = [];
  /** Trees so far off that they are only a few pixels high. */
  private least: Rows[] = [];
  private flowers: Rows;
  /** Three shapes of boulder up close, and the same three made light. */
  private rocks: Rows[];
  private patches: (Patch | null)[] = Array.from({ length: CHUNKS * CHUNKS }, () => null);
  /** Chunks still showing last season's colours, which turn a few at a time. */
  private stale = new Set<number>();
  /** Chunks changed since the shoreline was last worked out: flowers keep off new sand once it has been. */
  private touched = new Set<number>();
  private shore = 0;
  private trod = 0;
  private layoutKey = '';
  private laid = new Vector3(1e9, 0, 0);
  private dirty = true;
  private season = -1;
  private homesKey = '';
  /** The homes and buildings standing on or next to each tile, for keeping trees off their roofs and out of their yards. */
  private homesAt = new Map<number, Yard[]>();

  constructor(private S: State, scene: Scene, private q: Quality, private maps: GroundMaps) {
    const M = foliageMaterials();
    setTreeSwap(q.trees - Math.min(5, q.trees * 0.28), q.trees, FLOWER_DIST, [q.trees * LEAST - 8, q.trees * LEAST]);
    const add = (m: InstancedMesh, from = 0, to = 1e9) => {
      m.frustumCulled = false;
      m.receiveShadow = true;
      m.count = 0;
      m.visible = false;
      scene.add(m);
      shadeWhere(m, from, to);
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
    const shapes = treeShapes();
    this.picks = shapes.map((l) => l.length);
    for (const t of shapes.flat()) {
      const mat = t.pine ? M.pine : M.leaf;
      const crown = add(new InstancedMesh(t.crown, mat, 1)), far = add(new InstancedMesh(t.far, mat, 1), q.trees - 7, q.trees * LEAST + 2), least = add(new InstancedMesh(t.least, mat, 1), q.trees * LEAST - 10), trunk = add(new InstancedMesh(t.trunk, M.bark, 1), 0, q.trees + 2);
      // casts the near crowns' shadows with the light shape; never seen itself
      const shade = add(new InstancedMesh(t.far, unseen[t.pine ? 1 : 0], 1), 0, q.trees + 2);
      castUnseen(shade);
      castsLeafShadow(shade, t.pine, 'near');
      castsLeafShadow(far, t.pine, 'far');
      castsLeafShadow(least, t.pine, 'far');
      castsShadow(trunk);
      trunk.customDepthMaterial = barkDepth();
      this.near.push(new Rows([crown, trunk, shade], 1800));
      this.far.push(new Rows([far], SMALL * SMALL / 6));
      this.least.push(new Rows([least], (N * N) / 8));
    }
    this.flowers = new Rows([add(new InstancedMesh(flowerGeo(), M.flower, 1))], SMALL * SMALL);
    this.rocks = [false, true].flatMap((light) => ROCK_SEEDS.map((seed) => {
      const m = add(new InstancedMesh(boulderGeo(seed, light), M.rock, 1), light ? q.trees - 2 : 0, light ? 1e9 : q.trees + 2);
      castsShadow(m);
      return new Rows([m], SMALL * SMALL / 8);
    }));
  }

  /** Which tiles had a tree when we last looked. */
  private stood = new Uint8Array(N * N);
  /** Of these tiles, those where a tree has only just come up. */
  sprung(tiles: readonly number[]): number[] {
    return tiles.filter((t) => this.S.tree[t] && !this.stood[t]);
  }

  setState(S: State): void {
    this.S = S;
    this.homesKey = '';
    this.blooms.fill(0);
    this.felt = 0;
    this.stirred();
    this.markDirty();
  }

  /** Something has changed: what grows on these tiles, or the ground under them (everywhere, if none are named). */
  markDirty(tiles?: readonly number[]): void {
    this.dirty = true;
    if (!tiles) {
      this.patches.fill(null);
      this.stood.set(this.S.tree);
    } else {
      for (const t of tiles) this.stood[t] = this.S.tree[t]!;
      const hit = new Set<number>();
      for (const t of tiles) chunksRound(t, hit);
      for (const c of hit) {
        this.patches[c] = null;
        this.touched.add(c);
      }
    }
  }

  /** Which tiles bloom for love, and which have lost their flowers to dread, last time we laid them out. */
  private blooms = new Int8Array(N * N);
  private felt = 0;
  /** The land feels differently somewhere: now and then, see whether that shows in the flowers. */
  stirred(): void {
    if (this.felt++ % 5) return;
    const turned: number[] = [];
    for (let t = 0; t < N * N; t++) {
      const l = this.S.land[t]!, b = l < -25 ? -1 : l > 22 && hash2(t, 61) % 100 < (l - 12) * 1.1 ? 1 : 0;
      if (b === this.blooms[t]) continue;
      this.blooms[t] = b;
      turned.push(t);
    }
    if (turned.length) this.markDirty(turned);
  }

  setSeason(se: number): void {
    if (se !== this.season) {
      this.season = se;
      setBare(se === 3);
      this.patches.forEach((p, c) => p && this.stale.add(c));
    }
  }

  /** Which homes and buildings stand where, and which chunks have to make room for a change to them. */
  private mapHomes(): void {
    const S = this.S, was = this.homesAt, at = (this.homesAt = new Map());
    const yards = [...S.homes.map((b) => ({ x: b.x, y: b.y, n: 1, r: CLEAR[b.lv + (b.up > 0 ? 1 : 0)]! })), ...S.structs.map((s) => ({ x: s.x, y: s.y, n: sizeOf(s), r: sizeOf(s) * 0.62 + 0.45 }))];
    for (const b of yards)
      for (let dy = -2; dy <= 1 + b.n; dy++)
        for (let dx = -2; dx <= 1 + b.n; dx++) {
          const t = idx(b.x + dx, b.y + dy), yard = { x: b.x + b.n / 2, z: b.y + b.n / 2, r: b.r };
          const list = this.homesAt.get(t);
          if (list) list.push(yard);
          else this.homesAt.set(t, [yard]);
        }
    const same = (a?: Yard[], b?: Yard[]) => a?.length === b?.length && (a ?? []).every((p, i) => p.x === b![i]!.x && p.z === b![i]!.z && p.r === b![i]!.r);
    for (const t of new Set([...was.keys(), ...at.keys()]))
      if (S.tree[t] && !same(was.get(t), at.get(t))) {
        this.patches[chunkOfTile(t)] = null;
        this.dirty = true;
      }
  }

  /**
   * Lay out what grows in the chunks that show. Laid again only when their images flip (the focus
   * crosses a line at 8 + 16k), other chunks come into view, the camera has moved a stride, or
   * something has grown or gone.
   */
  update(fx: number, fz: number, vis: Uint8Array, cam: Vector3): void {
    let grown = 0;
    for (const b of this.S.homes) grown += b.id * 7 + b.lv + (b.up > 0 ? 3 : 0);
    const homes = `${this.S.homes.length},${grown},${this.S.structs.length}`;
    if (homes !== this.homesKey) {
      this.homesKey = homes;
      this.mapHomes();
    }
    if (this.shore !== this.maps.shoreAnew) {
      this.shore = this.maps.shoreAnew;
      for (const c of this.touched) this.stale.add(c);
      this.touched.clear();
    }
    // nothing blooms where a path has come
    if (this.trod !== this.maps.trodAnew) {
      this.trod = this.maps.trodAnew;
      this.blooms.forEach((b, t) => b > 0 && this.stale.add(chunkOfTile(t)));
    }
    // the season's new colours spread over the land, a chunk or two a frame
    let turn = 2;
    for (const c of this.stale) {
      if (turn-- <= 0) break;
      this.stale.delete(c);
      this.patches[c] = null;
      if (vis[c]) this.dirty = true;
    }
    const key = `${Math.floor((fx - CHUNK / 2) / CHUNK)},${Math.floor((fz - CHUNK / 2) / CHUNK)}|${vis.join('')}`;
    if (!this.dirty && key === this.layoutKey && this.laid.distanceToSquared(cam) < STRIDE * STRIDE) return;
    this.dirty = false;
    this.layoutKey = key;
    this.laid.copy(cam);
    this.lay(fx, fz, vis, cam);
  }

  /** The tile whose tree is out of the ground, in the pet's arms. */
  private pulled = -1;
  pull(tile: number): void {
    if (tile === this.pulled) return;
    const was = this.pulled;
    this.pulled = tile;
    this.markDirty([was, tile].filter((t) => t >= 0));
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
    const alpine = gy > ALPINE, k = Math.max(0, treeKind(S, x, y) - 1), pick = (h >>> 21) % this.picks[k]!;
    // a few old giants, many of middling size, and saplings; stunted near the tops
    const age = ((h >>> 12) % 97) / 97, sc = (k === 1 ? 0.72 + age * 0.62 : k === 2 ? 0.8 + age * 0.75 : 0.82 + age * age * 0.72) * tight * (alpine ? 0.8 : 1);
    const q = new Quaternion().setFromAxisAngle(up, ((h >>> 3) % 628) / 100);
    // on a slope a bush leans out with the ground, and a trunk goes in deep enough for its downhill side
    const gx = (surfaceY(S, px + 0.2, pz) - surfaceY(S, px - 0.2, pz)) * 2.5, gz = (surfaceY(S, px, pz + 0.2) - surfaceY(S, px, pz - 0.2)) * 2.5;
    if (k === 2) q.premultiply(lean.setFromUnitVectors(up, v3.set(-gx, 1, -gz).normalize()));
    return { k, pick, px, pz, y: gy - 0.03 - (k === 2 ? 0.075 * sc : Math.min(0.12, Math.hypot(gx, gz) * 0.09)), q, sc, tall: sc * (0.9 + ((h >>> 17) % 17) / 70), leaf: crownColour(k + 1, h, se) };
  }

  /** Where the rock on a tile lies, and how big it is. */
  rockOn(x: number, y: number): { px: number; pz: number; y: number; sc: number } {
    const h = hash2(x, y), sc = 0.6 + this.S.rock[idx(x, y)]! * 0.3, px = x + 0.5 + ((h % 29) / 29 - 0.5) * 0.3, pz = y + 0.5 + (((h >>> 5) % 29) / 29 - 0.5) * 0.3;
    return { px, pz, y: surfaceY(this.S, px, pz), sc };
  }

  /** Work out everything that grows in one chunk. */
  private grow(c: number): Patch {
    const S = this.S, se = Math.max(0, this.season), x0 = (c % CHUNKS) * CHUNK, y0 = ((c / CHUNKS) | 0) * CHUNK;
    const p: Patch = { trees: this.near.map(copies), rocks: ROCK_SEEDS.map(copies), flowers: copies() };
    const put = (to: Copies, col: Color) => {
      for (const e of m4.elements) to.at.push(e);
      to.hue.push(col.r, col.g, col.b);
    };
    for (let y = y0; y < y0 + CHUNK; y++)
      for (let x = x0; x < x0 + CHUNK; x++) {
        const t = idx(x, y), tree = S.tree[t]!, bloom = this.blooms[t]!, flower = bloom < 0 ? 0 : S.flower[t]! || (bloom && !tree && !S.rock[t] ? 1 + (hash2(t, 62) % 4) : 0), rock = S.rock[t]!;
        if (!tree && !flower && !rock) continue;
        const h = hash2(x, y);
        if (tree && t !== this.pulled) {
          const L = this.treeOn(x, y);
          m4.compose(v3.set(L.px, L.y, L.pz), L.q, s3.set(L.sc, L.tall, L.sc));
          put(p.trees[this.picks.slice(0, L.k).reduce((a, b) => a + b, 0) + L.pick]!, L.leaf);
        }
        if (flower && se !== 3 && (se !== 2 || h % 4 === 0) && surfaceY(S, x + 0.5, y + 0.5) < ALPINE && ((h >>> 20) % 100) / 100 < this.q.flowers) {
          // a drift of one or two colours, thicker in the middle
          const n = 7 + ((h >>> 5) % 6), cx = x + 0.35 + ((h >>> 8) % 31) / 100, cz = y + 0.35 + ((h >>> 13) % 31) / 100;
          for (let j = 0; j < n; j++) {
            const hj = hash2(x * 7 + j, y * 13 + j * 3), a = ((hj % 628) / 100), r = 0.42 * Math.sqrt(((hj >>> 10) % 100) / 100);
            const px = cx + Math.cos(a) * r, pz = cz + Math.sin(a) * r, gy = surfaceY(S, px, pz), sc = (0.46 + ((hj >>> 17) % 50) / 160) * (bloom ? 0.92 : 1);
            if (this.maps.sandy(px, pz, gy) || (bloom && this.maps.kept(px, pz))) continue;
            q4.setFromAxisAngle(v3.set(Math.cos(a), 6, Math.sin(a)).normalize(), a * 3);
            m4.compose(v3.set(px, gy - 0.01, pz), q4, s3.setScalar(sc));
            put(p.flowers, FLOWERS[(flower - 1 + (j % 4 === 3 ? 1 : 0)) % 4]!);
          }
        }
        if (rock) {
          const { px, pz, y: gy, sc } = this.rockOn(x, y);
          q4.setFromAxisAngle(up, ((h >>> 8) % 628) / 100);
          m4.compose(v3.set(px, gy + 0.05 * sc, pz), q4, s3.set(sc * 1.15, sc * (0.8 + ((h >>> 14) % 30) / 80), sc));
          put(p.rocks[h % 3]!, rockColour(h));
        }
      }
    return p;
  }

  private lay(fx: number, fz: number, vis: Uint8Array, cam: Vector3): void {
    const half = CHUNK / 2, T = this.q.trees, from = T - Math.min(5, T * 0.28) - STRIDE, to = T + STRIDE, least = T * LEAST;
    for (let c = 0; c < vis.length; c++) {
      if (!vis[c]) continue;
      const p = (this.patches[c] ??= this.grow(c));
      // place with the chunk, exactly as the terrain is
      const ccx = (c % CHUNKS) * CHUNK + half, ccz = ((c / CHUNKS) | 0) * CHUNK + half, ox = fx + wd(fx, ccx) - ccx, oz = fz + wd(fz, ccz) - ccz;
      const off = (l: Copies, i: number) => Math.hypot(l.at[i * 16 + 12]! + ox - cam.x, l.at[i * 16 + 13]! - cam.y, l.at[i * 16 + 14]! + oz - cam.z);
      p.trees.forEach((l, k) => {
        for (let i = 0; i * 16 < l.at.length; i++) {
          const d = off(l, i);
          if (d < to) this.near[k]!.add(l, i, ox, oz);
          if (d > from && d < least + STRIDE) this.far[k]!.add(l, i, ox, oz);
          if (d > least - 8 - STRIDE) this.least[k]!.add(l, i, ox, oz);
        }
      });
      p.rocks.forEach((l, k) => {
        for (let i = 0; i * 16 < l.at.length; i++) this.rocks[off(l, i) > T ? k + 3 : k]!.add(l, i, ox, oz);
      });
      const l = p.flowers;
      for (let i = 0; i * 16 < l.at.length; i++)
        if (Math.hypot(l.at[i * 16 + 12]! + ox - cam.x, l.at[i * 16 + 14]! + oz - cam.z) < FLOWER_DIST + STRIDE) this.flowers.add(l, i, ox, oz);
    }
    for (const r of [...this.near, ...this.far, ...this.least, ...this.rocks, this.flowers]) r.done();
  }
}
