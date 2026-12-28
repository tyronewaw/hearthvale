import { QUEST_VERSION } from './defs';
import { remapQuest } from './quests';
import { BLANK } from './village';
import { N, type State, type Vill } from './world';
import { emptyState } from './worldgen';

/** localStorage key for the 3D game (the prototype used hearthvale-v2, which is left alone). */
export const SAVE_KEY = 'hearthvale-v3';
/** A save as it was before a newer version of the game first changed it, and one the game could not read. */
export const OLD_KEY = 'hearthvale-v3-before', LOST_KEY = 'hearthvale-v3-unread';

/** Where saves are kept: localStorage, or a stand-in for the tests. */
export type Shelf = Pick<Storage, 'getItem' | 'setItem'>;

/** Put a save on another shelf untouched. Never over one already there: that is the older of the two. False if there is no room. */
function shelve(at: Shelf, key: string, raw: string): boolean {
  try {
    for (let i = 1; i < 6; i++) {
      const k = i > 1 ? `${key}-${i}` : key, was = at.getItem(k);
      if (was === raw) return true;
      if (was !== null) continue;
      at.setItem(k, raw);
      return at.getItem(k) === raw;
    }
  } catch {
    /* storage full or blocked */
  }
  return false;
}

/**
 * The saved world, if there is one. A save from an older version is copied first, because this
 * version writes over it; one that can't be read is kept too. `safe` is false when there was no room
 * for that copy: then the game must not save over the original.
 */
export function openSave(at: Shelf): { S: State | null; was: 'none' | 'ours' | 'older' | 'unreadable'; safe: boolean } {
  const raw = at.getItem(SAVE_KEY);
  if (!raw) return { S: null, was: 'none', safe: true };
  const S = deserialize(raw);
  if (!S) return { S, was: 'unreadable', safe: shelve(at, LOST_KEY, raw) };
  if (((JSON.parse(raw) as { fam?: number }).fam ?? 0) >= 2) return { S, was: 'ours', safe: true };
  return { S, was: 'older', safe: shelve(at, OLD_KEY, raw) };
}

function b64(a: Uint8Array | Int8Array): string {
  const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}
function unb64(s: string): Uint8Array {
  const bin = atob(s), u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
}

/** A person without whatever is still blank about them, and with numbers to two decimals: a thousand of them fit easily. */
function packV(v: Vill): Record<string, unknown> {
  const out: Record<string, unknown> = {}, blank = BLANK as Record<string, unknown>;
  for (const [k, x] of Object.entries(v)) {
    if (k === 'px' || k === 'py' || (k in blank && blank[k] === x) || ((k === 'tx' || k === 'ty') && v.in)) continue;
    out[k] = typeof x === 'number' ? Math.round(x * 100) / 100 : x;
  }
  return out;
}

/**
 * Serialise the world. The height and flora maps go in as base64 bytes. Anything in the
 * hand is put down first: a held villager returns to where they were picked up.
 */
export function serialize(S: State): string {
  const vills = S.vills.slice();
  if (S.held?.k === 'v') vills.push({ ...S.held.v });
  // Anyone mid-air is put back where they were picked up.
  for (const f of S.flying) if (f.k === 'v') vills.push({ ...f.v });
  // Food and wood in the hand or the air go back in the store.
  const loose = (k: 'food' | 'wood') => [S.held, ...S.flying].reduce((n, o) => n + (o?.k === k ? o.n : 0), 0);
  const { h, tree, flower, rock, held, flying, ...rest } = S;
  void held;
  void flying;
  return JSON.stringify({
    ...rest,
    food: S.food + loose('food'),
    wood: S.wood + loose('wood'),
    vills: vills.map(packV),
    held: null,
    n: N,
    h: b64(h),
    tree: b64(tree),
    flower: b64(flower),
    rock: b64(rock),
  });
}

/** Parse a v3 save, or return null if it isn't one (or is for another map size). */
export function deserialize(json: string): State | null {
  try {
    const o = JSON.parse(json);
    if (!o || o.v !== 3 || o.n !== N) return null;
    const base = emptyState(o.seed);
    const S: State = { ...base, ...o };
    S.h = new Int8Array(unb64(o.h).buffer);
    S.tree = unb64(o.tree);
    S.flower = unb64(o.flower);
    S.rock = unb64(o.rock);
    if (S.h.length !== N * N || S.tree.length !== N * N) return null;
    S.stat = { ...base.stat, ...(o.stat ?? {}) };
    S.q = remapQuest(o.q ?? 0, o.qv ?? 1);
    S.qv = QUEST_VERSION;
    S.held = null;
    S.flying = [];
    // (homes used to start at the tepee: the tent for one came later)
    if ((o.fam ?? 0) < 2) {
      S.homes = S.homes.map((b) => ({ ...b, lv: b.lv + 1 }));
      if (S.maxLv >= 0) S.maxLv++;
    }
    S.fam = o.fam ? 2 : 0; // (older saves only had a number of people in each home: people.ts gives them families)
    S.vills = S.vills.map((v) => ({ ...(S.fam ? BLANK : {}), ...v, tx: v.tx ?? v.x, ty: v.ty ?? v.y, px: v.x, py: v.y }));
    return S;
  } catch {
    return null;
  }
}
