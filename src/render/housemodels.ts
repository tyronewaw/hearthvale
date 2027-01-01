import { BufferAttribute, BufferGeometry } from 'three';
import meta from '../assets/buildings/models.json';
import type { StructKind } from '../sim/defs';

const FILES = import.meta.glob<string>('../assets/buildings/*.bin', { query: '?url', import: 'default', eager: true });

/** What the game needs to know about a building besides its looks (measured in tiles, from its middle). */
export interface Model {
  /** Close up, in the middle distance, and far away. Empty until `loadHouses` has run. */
  geo: [BufferGeometry, BufferGeometry, BufferGeometry];
  /** Where smoke rises, and where a fire burns. */
  smoke: [number, number, number] | null;
  fire: [number, number, number] | null;
  fireSize?: number;
  /** Where a shrine's crystals float, and how big each is. */
  crystals?: [number, number, number, number][];
  /** Rough footprint radius and total height, for scaffolding, light pools and picking. */
  r: number;
  h: number;
  /** Where the lowest ends of the roof poles are (the frames under the thatch only). */
  low?: number;
}

type Level = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export type HouseName = `home${Level}` | `red${Level | 'hearth' | 'shrine'}` | StructKind | `raft${string}` | 'totem' | 'site' | 'scaffold' | 'log' | 'pannier' | 'prayerpole' | 'prayercloth';

const model = (name: HouseName): Model => ({ ...(meta as unknown as Record<string, Omit<Model, 'geo'>>)[name]!, geo: [new BufferGeometry(), new BufferGeometry(), new BufferGeometry()] });

const LEVELS: readonly Level[] = [0, 1, 2, 3, 4, 5, 6];
export const HOMES = LEVELS.map((lv) => model(`home${lv}`));
/** What the Red tribe build: homes, a hearth and a shrine of clay. */
export const CLAY_HOMES = LEVELS.map((lv) => model(`red${lv}`));
export const CLAY_STRUCTS: Partial<Record<StructKind, Model>> = { hearth: model('redhearth'), shrine: model('redshrine') };
export const STRUCT_MODELS = Object.fromEntries((['hearth', 'farm', 'lumber', 'fish', 'shrine', 'nursery', 'pen', 'well', 'spike', 'baths', 'pit'] as const).map((k) => [k, model(k)])) as Record<StructKind, Model>;
/** The bare poles under each thatched roof, seen while the straw goes on or comes off. */
export const HOME_RAFTERS = LEVELS.map((lv) => (lv ? model(`rafthome${lv}`) : null));
export const RAFTERS = Object.fromEntries((Object.keys(STRUCT_MODELS) as StructKind[]).filter((k) => `raft${k}` in meta).map((k) => [k, model(`raft${k}`)])) as Partial<Record<StructKind, Model>>;
export const TOTEM = model('totem');
/** What stands on the ground while something is built: pegs, rope and materials, then poles and planks (one unit across, stretched to fit). */
export const SITE = model('site');
export const SCAFFOLD = model('scaffold');
/** A log and a basket of food, for the store's piles and armfuls. */
export const LOG = model('log');
export const PANNIER = model('pannier');
/** The prayer banner: its pole, and the cloth with the bar it hangs from (its middle is at nothing). */
export const PRAYER_POLE = model('prayerpole');
export const PRAYER_CLOTH = model('prayercloth');

const linear = Uint16Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return Math.round((c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4) * 65535);
});

/** Unpack what `Model.pack` in scripts/buildings/carpentry.py wrote: gzipped columns of differences, low bytes before high. */
function unpack(buf: ArrayBuffer, g: BufferGeometry): void {
  const [nv, ni] = new Uint32Array(buf, 0, 2) as unknown as [number, number], b = new Uint8Array(buf);
  let at = 8;
  const plane = <T extends Int16Array | Int8Array | Uint8Array | Uint32Array>(out: T, bytes: number): T => {
    const n = out.length;
    let v = 0;
    for (let i = 0; i < n; i++) {
      v += b[at + i]!;
      if (bytes > 1) v += b[at + n + i]! << 8;
      if (bytes > 2) v += b[at + 2 * n + i]! << 16;
      out[i] = bytes === 3 ? (v &= 0xffffff) : v;
    }
    at += n * bytes;
    return out;
  };
  const [x, y, z, u, v] = Array.from({ length: 5 }, () => plane(new Int16Array(nv), 2)) as [Int16Array, Int16Array, Int16Array, Int16Array, Int16Array];
  const n3 = Array.from({ length: 3 }, () => plane(new Int8Array(nv), 1)), c4 = Array.from({ length: 4 }, () => plane(new Uint8Array(nv), 1));
  const index = plane(new Uint32Array(ni), 3);
  const pos = new Float32Array(nv * 3), surf = new Float32Array(nv * 3), col = new Uint16Array(nv * 3), nor = new Int8Array(nv * 4), tint = new Uint8Array(nv);
  for (let i = 0; i < nv; i++) {
    pos[i * 3] = x[i]! / 2048;
    pos[i * 3 + 1] = y[i]! / 2048;
    pos[i * 3 + 2] = z[i]! / 2048;
    for (let k = 0; k < 3; k++) {
      nor[i * 4 + k] = n3[k]![i]!;
      col[i * 3 + k] = linear[c4[k]![i]!]!;
    }
    surf[i * 3] = u[i]! / 1024;
    surf[i * 3 + 1] = v[i]! / 1024;
    surf[i * 3 + 2] = c4[3]![i]! & 127;
    tint[i] = c4[3]![i]! >> 7;
  }
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('normal', new BufferAttribute(nor, 4, true));
  g.setAttribute('color', new BufferAttribute(col, 3, true));
  g.setAttribute('surf', new BufferAttribute(surf, 3));
  g.setAttribute('tint', new BufferAttribute(tint, 1));
  // when each part comes up out of the ground, if it does (`Model.growing`)
  if (at < b.length) g.setAttribute('grow', new BufferAttribute(plane(new Int8Array(nv), 1), 1, true));
  g.setIndex(new BufferAttribute(nv > 65535 ? index : Uint16Array.from(index), 1));
}

/** Fetch every building's models. */
export async function loadHouses(): Promise<void> {
  const all: [string, Model][] = [...HOMES.map((m, i) => [`home${i}`, m] as [string, Model]), ...CLAY_HOMES.map((m, i) => [`red${i}`, m] as [string, Model]), ...Object.entries(CLAY_STRUCTS).map(([k, m]) => [`red${k}`, m] as [string, Model]), ...Object.entries(STRUCT_MODELS), ...HOME_RAFTERS.flatMap((m, i) => (m ? [[`rafthome${i}`, m] as [string, Model]] : [])), ...Object.entries(RAFTERS).map(([k, m]) => [`raft${k}`, m] as [string, Model]), ['totem', TOTEM], ['site', SITE], ['scaffold', SCAFFOLD], ['log', LOG], ['pannier', PANNIER], ['prayerpole', PRAYER_POLE], ['prayercloth', PRAYER_CLOTH]];
  await Promise.all(all.flatMap(([name, m]) => m.geo.map(async (g, lod) => {
    const url = FILES[`../assets/buildings/${name}${lod}.bin`];
    if (url) unpack(await new Response((await fetch(url)).body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(), g);
  })));
}

/** The surface number of straw in the models (`K_STRAW` in scripts/buildings/carpentry.py). */
const STRAW = 1;
const eaves = new Map<Model, [number, number, number][]>();

/**
 * Where bunting hangs: points round the edge of a building's roof, just outside it. The furthest straw each
 * way, or for a clay house (which has none) the furthest wall between a third and two thirds of the way up.
 */
export function eavesOf(m: Model): [number, number, number][] {
  const known = eaves.get(m);
  if (known) return known;
  const g = m.geo[2], pos = g.getAttribute('position'), surf = g.getAttribute('surf');
  if (!pos) return [];
  let pick = Array.from({ length: pos.count }, (_, i) => i).filter((i) => surf.getZ(i) === STRAW);
  if (pick.length < 20) pick = Array.from({ length: pos.count }, (_, i) => i).filter((i) => pos.getY(i) > m.h * 0.33 && pos.getY(i) < m.h * 0.66);
  const out: [number, number, number][] = [], N = 14;
  for (let k = 0; k < N; k++) {
    const dx = Math.cos((k / N) * Math.PI * 2), dz = Math.sin((k / N) * Math.PI * 2);
    let best = -1, far = -Infinity;
    for (const i of pick) {
      const d = pos.getX(i) * dx + pos.getZ(i) * dz;
      if (d > far) { far = d; best = i; }
    }
    if (best < 0) return [];
    const at: [number, number, number] = [pos.getX(best) + dx * 0.035, pos.getY(best) + 0.02, pos.getZ(best) + dz * 0.035], last = out[out.length - 1];
    if (!last || Math.hypot(last[0] - at[0], last[2] - at[2]) > 0.12) out.push(at);
  }
  eaves.set(m, out);
  return out;
}
