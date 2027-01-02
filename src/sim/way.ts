/**
 * The way an army takes. One search for each order, over the tiles of the whole round world: open ground is quickest, roads
 * quicker still, woods and slopes slow, homes and boulders are walked round. Nobody has to build a harbour: where the sea
 * lies between, the way goes over it, and the people on it go by raft. It costs as much as a long walk, so it is the last resort.
 */
import type { Ctx } from './village';
import { isWater } from './terrain';
import { N, idx, tdist, wd, wrap, type State } from './world';

const STEPS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]] as const;
/** What a tile of sea costs, and pushing off or landing; a road; the least any tile can cost. */
const SEA = 2.4, SHORE = 6, ROAD_COST = 0.7, HOPE = 1.15;

/** Notes for the search, as large as the world is (planets come in more than one size). */
let best = new Float32Array(0), from = new Int32Array(0), stamp = new Int32Array(0), cost = new Float32Array(0), wets = new Uint8Array(0), known = new Int32Array(0), round = 0;

const steep = (S: State, t: number, x: number, y: number): number => {
  const a = S.h[t]!, b = S.h[idx(x + 1, y)]!, c = S.h[idx(x, y + 1)]!, d = S.h[idx(x + 1, y + 1)]!;
  return Math.max(a, b, c, d) - Math.min(a, b, c, d);
};
/** The water's edge: a tile that is part sea, where the ground is too low to walk on dry. */
export function shore(S: State, x: number, y: number): boolean {
  return !(S.h[idx(x, y)]! && S.h[idx(x + 1, y)]! && S.h[idx(x, y + 1)]! && S.h[idx(x + 1, y + 1)]!);
}
/** What it costs to cross a tile on foot (nothing at all goes through a building). */
function toll(c: Ctx, x: number, y: number): number {
  const S = c.S, t = idx(x, y);
  if (c.bmap[t]) return Infinity;
  if (isWater(S, x, y)) return SEA;
  return (c.net.dist[t]! < 0.5 ? ROAD_COST : 1) + steep(S, t, x, y) * 0.6 + (S.tree[t] ? 1.4 : 0) + (S.rock[t] ? 3 : 0) + (shore(S, x, y) ? 1.5 : 0);
}

/** Whether people could go straight from one point to another: no building, boulder or tree in the way, and dry (or wet) all along. */
export function straight(c: Ctx, a: readonly [number, number], b: readonly [number, number]): boolean {
  const dx = wd(a[0], b[0]), dy = wd(a[1], b[1]), n = Math.ceil(Math.hypot(dx, dy) * 3), wet = isWater(c.S, Math.floor(wrap(a[0] + dx / 2)), Math.floor(wrap(a[1] + dy / 2)));
  for (let i = 0; i <= n; i++) {
    const x = Math.floor(wrap(a[0] + (dx * i) / n)), y = Math.floor(wrap(a[1] + (dy * i) / n)), t = idx(x, y);
    if (c.bmap[t] || c.S.rock[t] || c.S.tree[t] || isWater(c.S, x, y) !== wet || (!wet && (steep(c.S, t, x, y) > 1 || shore(c.S, x, y)))) return false;
  }
  return true;
}

/** The way from a to b as points to go by, both ends with it; null if there is none at all. */
export function findWay(c: Ctx, a: [number, number], b: [number, number]): [number, number][] | null {
  const S = c.S, ax = Math.floor(wrap(a[0])), ay = Math.floor(wrap(a[1])), bx = Math.floor(wrap(b[0])), by = Math.floor(wrap(b[1])), start = idx(ax, ay), end = idx(bx, by);
  if (start === end) return [a, b];
  if (best.length !== N * N) [best, from, stamp, cost, wets, known, round] = [new Float32Array(N * N), new Int32Array(N * N), new Int32Array(N * N), new Float32Array(N * N), new Uint8Array(N * N), new Int32Array(N * N), 0];
  round++;
  const heap: number[] = [], key: number[] = [];
  const push = (t: number, k: number) => {
    let i = heap.length;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (key[p]! <= k) break;
      heap[i] = heap[p]!;
      key[i] = key[p]!;
      i = p;
    }
    heap[i] = t;
    key[i] = k;
  };
  const pop = (): number => {
    const top = heap[0]!, t = heap.pop()!, k = key.pop()!, n = heap.length;
    if (n) {
      let i = 0;
      for (;;) {
        let j = i * 2 + 1;
        if (j >= n) break;
        if (j + 1 < n && key[j + 1]! < key[j]!) j++;
        if (key[j]! >= k) break;
        heap[i] = heap[j]!;
        key[i] = key[j]!;
        i = j;
      }
      heap[i] = t;
      key[i] = k;
    }
    return top;
  };
  // (a little hopeful: a way that is a hair longer, found by looking at half as much country)
  const far = (x: number, y: number) => tdist(x, y, bx, by) * HOPE;
  /** Each tile is looked at from up to eight sides, but only worked out once. */
  const look = (t: number, x: number, y: number) => {
    if (known[t] === round) return;
    known[t] = round;
    cost[t] = toll(c, x, y);
    wets[t] = +isWater(S, x, y);
  };
  stamp[start] = round;
  best[start] = 0;
  from[start] = -1;
  push(start, far(ax, ay));
  // the first and last steps may lead out of, and into, a building
  const near = (x: number, y: number, ox: number, oy: number) => tdist(x, y, ox, oy) < 2.3;
  const done = new Uint8Array(N * N);
  while (heap.length) {
    const t = pop();
    if (t === end) break;
    if (done[t]) continue;
    done[t] = 1;
    const x = t % N, y = (t / N) | 0;
    look(t, x, y);
    const wet = wets[t]!;
    for (const [i, j, d] of STEPS) {
      const X = wrap(x + i), Y = wrap(y + j), o = idx(X, Y);
      if (done[o]) continue;
      look(o, X, Y);
      let k = cost[o]!;
      if (k === Infinity) {
        if (o !== end && !near(X, Y, ax, ay) && !near(X, Y, bx, by)) continue;
        k = 4;
      }
      // (round corners, not through them)
      if (i && j && (c.bmap[idx(X, y)] || c.bmap[idx(x, Y)]) && !near(X, Y, ax, ay) && !near(X, Y, bx, by)) continue;
      const g = best[t]! + k * d + (wets[o] !== wet ? SHORE : 0);
      if (stamp[o] === round && g >= best[o]!) continue;
      stamp[o] = round;
      best[o] = g;
      from[o] = t;
      push(o, g + far(X, Y));
    }
  }
  if (stamp[end] !== round) return null;
  const pts: [number, number][] = [];
  for (let t = end; t >= 0; t = from[t]!) pts.push([(t % N) + 0.5, ((t / N) | 0) + 0.5]);
  pts.reverse();
  pts[0] = a;
  pts[pts.length - 1] = b;
  // pull it straight wherever nothing is in the way
  const out: [number, number][] = [pts[0]!];
  for (let i = 0; i < pts.length - 1;) {
    let j = Math.min(pts.length - 1, i + 14);
    while (j > i + 1 && !straight(c, pts[i]!, pts[j]!)) j--;
    out.push(pts[j]!);
    i = j;
  }
  return out;
}
