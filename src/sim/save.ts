import { BALANCE } from './balance';
import { freeTile } from './gather';
import { fixQuests } from './quests';
import { isWater } from './terrain';
import { BLANK, footprint } from './village';
import { DAY, N, SMALL, aloft, ofSize, idx, type Held, type State, type Trip, type Vill } from './world';
import { emptyState } from './worldgen';
import { firstSix } from './known';
import { christen } from './people';

/** localStorage key for the 3D game (the prototype used hearthvale-v2, which is left alone). */
export const SAVE_KEY = 'hearthvale-v3';
/** A save as it was before a newer version of the game first changed it, and one the game could not read. */
export const OLD_KEY = 'hearthvale-v3-before', LOST_KEY = 'hearthvale-v3-unread';
/** The last two good copies of the world, taken as the days go by, and when and where the newest was taken. */
export const GOOD_KEY = 'hearthvale-v3-good', GOOD_2 = `${GOOD_KEY}-2`, GOOD_AT = `${GOOD_KEY}-at`;
/** Seconds of the world's own time between two such copies. */
const GOOD_EVERY = DAY * 2;

/** Where saves are kept: localStorage, or a stand-in for the tests. */
export type Shelf = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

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
 * for that copy: then the game must not save over the original. `runs` says whether a world that
 * reads well also starts.
 */
export function openSave(at: Shelf, runs: (S: State) => boolean = () => true): { S: State | null; was: 'none' | 'ours' | 'older' | 'other size' | 'unreadable'; safe: boolean } {
  const raw = at.getItem(SAVE_KEY);
  if (!raw) return { S: null, was: 'none', safe: true };
  const S = open(raw, runs);
  if (!S && sizeOf(raw) !== N && sizeOf(raw)) return { S, was: 'other size', safe: true };
  if (!S) {
    if (shelve(at, LOST_KEY, raw)) return { S, was: 'unreadable', safe: true };
    // the older of the two good copies makes room for it, if the newer one opens
    if (open(at.getItem(GOOD_KEY), runs)) at.removeItem(GOOD_2);
    return { S, was: 'unreadable', safe: shelve(at, LOST_KEY, raw) };
  }
  if (((JSON.parse(raw) as { fam?: number }).fam ?? 0) >= 2) return { S, was: 'ours', safe: true };
  return { S, was: 'older', safe: shelve(at, OLD_KEY, raw) };
}

function open(raw: string | null, runs: (S: State) => boolean): State | null {
  const S = raw ? deserialize(raw) : null;
  try {
    return S && S.h.length === N * N && runs(S) ? S : null;
  } catch {
    return null;
  }
}

/** Whether a world that reads well also runs, on a planet of its own size. */
export function starts(S: State, runs: (S: State) => boolean): boolean {
  return ofSize(Math.sqrt(S.h.length), () => runs(S));
}

/** The newest copy that still opens, for when the world itself doesn't. */
export function lastGood(at: Shelf, runs: (S: State) => boolean = () => true): State | null {
  for (const k of [GOOD_KEY, GOOD_2, OLD_KEY]) {
    const S = open(at.getItem(k), runs);
    if (S) return S;
  }
  return null;
}

/** How big the planet of a save is, or 0 if it can't be read. */
const sizeOf = (raw: string | null): number => Math.sqrt((raw && deserialize(raw)?.h.length) || 0);
/** If the only good copies are of a planet of another size than this one, that size: the game has to start again with it to open them (see `setSize`). */
export function goodOfOtherSize(at: Shelf): number {
  for (const k of [GOOD_KEY, GOOD_2, OLD_KEY]) {
    const n = sizeOf(at.getItem(k));
    if (n && n !== N) return n;
  }
  return 0;
}

/**
 * Save the world, and every other day keep a copy as well: the newest two that were seen to open.
 * The world itself comes first: where there is no room for everything, the copies go.
 */
export function keepSave(at: Shelf, S: State): boolean {
  const raw = serialize(S);
  let kept = false;
  for (const spare of ['', GOOD_2, GOOD_KEY]) {
    try {
      if (spare) at.removeItem(spare);
      at.setItem(SAVE_KEY, raw);
      kept = true;
      break;
    } catch {
      /* full: try again with a copy fewer */
    }
  }
  if (!kept) return false;
  try {
    const me = S.wid ?? String(S.seed), [whose, when] = (at.getItem(GOOD_AT) ?? '').split(' '), t = Number(when), same = whose === me && !!at.getItem(GOOD_KEY);
    if (same && S.t >= t && S.t < t + GOOD_EVERY) return true;
    if (!deserialize(raw)) return true;
    const was = at.getItem(GOOD_KEY);
    if (was) at.setItem(GOOD_2, was);
    at.setItem(GOOD_KEY, raw);
    at.setItem(GOOD_AT, `${me} ${Math.floor(S.t)}`);
  } catch {
    /* no room for a copy this time */
  }
  return true;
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
/** A map of the planet as text. Most of one is long stretches of the same, so on a big planet it is kept as runs (how many, of what) where that is shorter. */
function packMap(a: Uint8Array | Int8Array): string {
  if (N <= SMALL) return b64(a);
  const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength), out: number[] = [];
  for (let i = 0, j = 0; i < u.length; i = j) {
    while (j < u.length && u[j] === u[i] && j - i < 255) j++;
    out.push(j - i, u[i]!);
  }
  return out.length < u.length ? `~${b64(Uint8Array.from(out))}` : b64(a);
}
function readMap(s: string): Uint8Array {
  if (s[0] !== '~') return unb64(s);
  const runs = unb64(s.slice(1));
  let n = 0, at = 0;
  for (let i = 0; i < runs.length; i += 2) n += runs[i]!;
  const u = new Uint8Array(n);
  for (let i = 0; i < runs.length; i += 2) u.fill(runs[i + 1]!, at, (at += runs[i]!));
  return u;
}

/** A person without whatever is still blank about them, and with numbers to two decimals: a thousand of them fit easily. */
function packV(v: Vill): Record<string, unknown> {
  const out: Record<string, unknown> = {}, blank = BLANK as Record<string, unknown>;
  for (const [k, x] of Object.entries(v)) {
    if (k === 'px' || k === 'py' || k === 'herd' || k === 'call' || k === 'vigil' || k === 'by' || k === 'goad' || (k in blank && blank[k] === x) || ((k === 'tx' || k === 'ty') && v.in)) continue;
    out[k] = typeof x === 'number' ? Math.round(x * 100) / 100 : x;
  }
  return out;
}

/**
 * Serialise the world. The height and flora maps go in as base64 bytes. Anything in the
 * hand is put down first: a held villager returns to where they were picked up.
 */
export function serialize(S: State): string {
  return ofSize(Math.sqrt(S.h.length), () => write(S));
}

/** Whoever was in the hand, or in the air, has had enough of their errand. */
const homeward = (g: Trip): Trip => ({ why: g.why === 'talk' ? 'back' : g.why, st: 'home', way: [], leg: 0, t: 0, got: g.got, off: g.off });

function write(S: State): string {
  const vills = S.vills.slice();
  // (and so does everyone gathered up with them, and anyone mid-air)
  for (const v of aloft(S)) vills.push({ ...v, ...(v.trip && { trip: homeward(v.trip) }) });
  // Food and wood in the hand or the air go back in the store.
  const hand = [S.held, ...S.flying], loose = (k: Held['k']) => hand.reduce((n, o) => n + (o?.k === k && 'n' in o ? o.n : 0), 0);
  const { h, tree, flower, rock, held, flying, below, land, ...rest } = S;
  void held;
  void flying;
  void below;
  // Trees and rocks go back where they stood, or beside it if something has been built or grown there since.
  const built = new Set([...S.homes.map((b) => idx(b.x, b.y)), ...S.structs.flatMap((s) => footprint(s).map(([x, y]) => idx(x, y)))]);
  const stand = { tree: tree.slice(), rock: rock.slice() };
  for (const o of hand)
    if (o?.k === 'tree' || o?.k === 'rock')
      for (const e of [{ v: o.k === 'tree' ? o.tree : o.rock, at: o.at }, ...(o.more ?? [])])
        if (e.at !== undefined) {
          const t = freeTile((e.at % N) + 0.5, ((e.at / N) | 0) + 0.5, (i, x, y) => !stand.tree[i] && !stand.rock[i] && !built.has(i) && (i === e.at || !isWater(S, x, y)));
          if (t !== null) stand[o.k][t] = e.v;
        }
  return JSON.stringify({
    ...rest,
    food: S.food + loose('food') + loose('grain') * BALANCE.gather.grainFood,
    wood: S.wood + loose('wood'),
    vills: vills.map(packV),
    held: null,
    n: N,
    h: packMap(h),
    land: packMap(land),
    tree: packMap(stand.tree),
    flower: packMap(flower),
    rock: packMap(stand.rock),
  });
}

/** Parse a v3 save, or return null if it isn't one. It may be of a planet of another size than this one: good to look at, to check (`starts`) and to write down again, not to play. */
export function deserialize(json: string): State | null {
  try {
    const o = JSON.parse(json);
    if (!o || o.v !== 3 || !(o.n > 0)) return null;
    const base = emptyState(o.seed);
    const S: State = { ...base, ...o };
    S.h = new Int8Array(readMap(o.h).buffer);
    S.land = o.land ? new Int8Array(readMap(o.land).buffer) : new Int8Array(o.n * o.n);
    S.tree = readMap(o.tree);
    S.flower = readMap(o.flower);
    S.rock = readMap(o.rock);
    if ([S.h, S.tree, S.flower, S.rock].some((m) => m.length !== o.n * o.n)) return null;
    if (S.land.length !== o.n * o.n) S.land = new Int8Array(o.n * o.n);
    S.stat = { ...base.stat, ...(o.stat ?? {}) };
    fixQuests(S, o);
    S.held = null;
    S.flying = [];
    // (fields used to be ripe by the calendar: now every tile grows by itself, and theirs are part grown)
    if (!o.grown) {
      delete (S as { cut?: unknown }).cut;
      S.ripe = {};
    }
    // (a god's nature used to change in minutes: from now on its gifts have to be earned)
    if (o.good === undefined) {
      S.good = Math.max(0, S.nature) * 6;
      S.bad = Math.max(0, -S.nature) * 6;
      S.nature = Math.max(-BALANCE.nature.old, Math.min(BALANCE.nature.old, S.nature));
    }
    // (homes used to start at the tepee: the tent for one came later)
    if ((o.fam ?? 0) < 2) {
      S.homes = S.homes.map((b) => ({ ...b, lv: b.lv + 1 }));
      if (S.maxLv >= 0) S.maxLv++;
    }
    S.fam = o.fam ? 2 : 0; // (older saves only had a number of people in each home: people.ts gives them families)
    S.vills = S.vills.map((v) => ({ ...(S.fam ? BLANK : {}), ...v, tx: v.tx ?? v.x, ty: v.ty ?? v.y, px: v.x, py: v.y }));
    S.below = S.vills.filter((v) => v.pit);
    if (S.below.length) S.vills = S.vills.filter((v) => !v.pit);
    // (an older world: those of its first family who are still about, by the numbers they were given)
    if (!o.known) {
      S.known = firstSix(S).filter((k) => k.id < 8);
      const six = S.vills.filter((v) => S.known.some((k) => k.id === v.id));
      six.forEach((v, i) => christen(v, six.slice(0, i))); // (two of them may have shared a name)
    }
    return S;
  } catch {
    return null;
  }
}
