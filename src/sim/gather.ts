/**
 * Gathering, after Black & White 2: hold the button over grain, trees, rocks or the store, and everything of
 * that kind in a circle round the hand is drawn up into it. The circle and the armful grow with your power.
 */
import { BALANCE } from './balance';
import type { Ctx } from './village';
import { storeSpots } from './village';
import { N, clamp, idx, season, tdist, wrap, type Held, type State } from './world';

/** Everything the hand can hold but a villager. */
export type Load = Exclude<Held, { k: 'v' }>;
export type LoadKind = Load['k'];

const G = BALANCE.gather;

/** How mighty the hand is, 0 (a handful of followers) to 1 (a thousand). It never shrinks: it follows the most people you've had. */
export const handPower = (S: State): number => Math.sqrt(clamp(S.best / G.full, 0, 1));
/** How far round the hand it gathers (tiles). */
export const gatherRadius = (S: State): number => G.radius[0] + (G.radius[1] - G.radius[0]) * handPower(S);
/** The most of a kind the hand can hold. */
export function armfulMax(S: State, k: LoadKind): number {
  const [a, b] = G.most[k];
  return Math.round(a + (b - a) * handPower(S));
}
/** Seconds between one thing leaving the ground and the next. */
export const gatherEvery = (S: State): number => G.every[0] + (G.every[1] - G.every[0]) * handPower(S);

export const isLoad = (h: Held | null): h is Load => !!h && h.k !== 'v';
/** How many (or how much) of its kind a load holds. */
export const loadSize = (h: Load): number => (h.k === 'tree' || h.k === 'rock' ? 1 + (h.more?.length ?? 0) : h.n);

/** How grown the wheat on a crop tile is: 1 ripe, 0 just cut. */
export function ripeness(S: State, t: number): number {
  const at = S.cut[t];
  return at === undefined ? 1 : clamp(1 - (at - S.t) / G.regrow, 0, 1);
}
/** Is it the time of year for ripe wheat? In spring it is green shoots, and in winter only stubble. */
export const harvest = (S: State): boolean => season(S.t) === 1 || season(S.t) === 2;
/** Can this tile be reaped? */
export const reapable = (c: Ctx, t: number): boolean => c.crops.has(t) && harvest(c.S) && ripeness(c.S, t) >= 1;

/** One thing leaving the ground (or the store) for the hand. */
export interface Taken {
  k: LoadKind;
  /** Where it was. */
  x: number;
  y: number;
  /** Which kind of tree or size of rock. */
  v: number;
}

function reap(c: Ctx, t: number): void {
  const S = c.S;
  // (forget fields that have grown back)
  for (const k in S.cut) if (S.cut[k]! <= S.t) delete S.cut[k];
  S.cut[t] = S.t + G.regrow;
}

/** The hand takes hold of a tile of ripe grain. */
export function grabGrain(c: Ctx, x: number, y: number): boolean {
  const t = idx(x, y);
  if (c.S.held || !reapable(c, t)) return false;
  reap(c, t);
  c.S.held = { k: 'grain', n: 1 };
  c.emit({ k: 'sfx', id: 'grab' });
  return true;
}

/**
 * The next thing like the one in the hand, within reach of (x, y), comes to it: the nearest first.
 * Null when the hand is full or nothing is left. `treeKind` says which kind a tree was seen as.
 */
export function gatherNext(c: Ctx, x: number, y: number, treeKind?: (x: number, y: number) => number): Taken | null {
  const S = c.S, h = S.held;
  if (!isLoad(h) || loadSize(h) >= armfulMax(S, h.k)) return null;
  const r = gatherRadius(S);
  if (h.k === 'food' || h.k === 'wood') {
    const s = storeSpots(S).find((o) => o.k === h.k), n = Math.min(G.scoop, Math.floor(S[h.k]), armfulMax(S, h.k) - h.n);
    if (!s || n < 1 || tdist(s.x, s.y, x, y) > r) return null;
    S[h.k] -= n;
    h.n += n;
    return { k: h.k, x: s.x, y: s.y, v: n };
  }
  let best = -1, bd = r;
  const R = Math.ceil(r), cx = Math.floor(x), cy = Math.floor(y);
  for (let dy = -R; dy <= R; dy++)
    for (let dx = -R; dx <= R; dx++) {
      const t = idx(cx + dx, cy + dy);
      if (!(h.k === 'grain' ? reapable(c, t) : h.k === 'tree' ? S.tree[t] : S.rock[t])) continue;
      const d = tdist(wrap(cx + dx) + 0.5, wrap(cy + dy) + 0.5, x, y);
      if (d < bd) {
        bd = d;
        best = t;
      }
    }
  if (best < 0) return null;
  const tx = best % N, ty = (best / N) | 0;
  if (h.k !== 'tree' && h.k !== 'rock') {
    reap(c, best);
    h.n++;
    return { k: 'grain', x: tx + 0.5, y: ty + 0.5, v: 1 };
  }
  const map = h.k === 'tree' ? S.tree : S.rock, v = (h.k === 'tree' && treeKind?.(tx, ty)) || map[best]!;
  map[best] = 0;
  (h.more ??= []).push({ v, at: best });
  c.emit({ k: 'flora', tiles: [best] });
  return { k: h.k, x: tx + 0.5, y: ty + 0.5, v };
}

/** Part of a load leaves the hand: one tree or rock, or up to `n` of what is counted. The rest stays. */
export function takeFrom(S: State, n = 1): Load | null {
  const h = S.held;
  if (!isLoad(h)) return null;
  if (h.k === 'tree' || h.k === 'rock') {
    const o = h.more?.pop();
    if (o) return h.k === 'tree' ? { k: 'tree', tree: o.v, at: o.at } : { k: 'rock', rock: o.v, at: o.at };
    delete h.more;
    S.held = null;
    return h;
  }
  if (h.n <= n) {
    S.held = null;
    return h;
  }
  h.n -= n;
  return { k: h.k, n };
}

/** A load in as many pieces as it is thrown or put down in (never more than `most` of the counted kinds). */
export function allFrom(S: State, most = 8): Load[] {
  const h = S.held, out: Load[] = [];
  if (!isLoad(h)) return out;
  const each = h.k === 'tree' || h.k === 'rock' ? 1 : Math.max(G.pour[h.k], Math.ceil(h.n / most));
  for (let o = takeFrom(S, each); o; o = takeFrom(S, each)) out.push(o);
  return out;
}

/** The nearest tile to (x, y) where a tree or rock can stand, looking a few tiles round. */
export function freeTile(x: number, y: number, free: (t: number, x: number, y: number) => boolean, r = 4): number | null {
  const cx = Math.floor(x), cy = Math.floor(y);
  let best: number | null = null, bd = r + 0.5;
  for (let dy = -r; dy <= r; dy++)
    for (let dx = -r; dx <= r; dx++) {
      const X = wrap(cx + dx), Y = wrap(cy + dy), t = idx(X, Y);
      if (!free(t, X, Y)) continue;
      const d = dx || dy ? tdist(X + 0.5, Y + 0.5, x, y) : 0;
      if (d < bd) {
        bd = d;
        best = t;
      }
    }
  return best;
}

