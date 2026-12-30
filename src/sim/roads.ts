import { N, clamp, idx, tdist, wd, wrap } from './world';

/**
 * Roads, laid by the hand or by the village. A road is a line of points about half a tile apart, in map
 * units, going round the planet where it must. From all of them comes a `RoadNet`: how far each tile is
 * from a road (homes keep clear, crops don't grow there) and which way to walk to get somewhere by road.
 */
export interface Road {
  id: number;
  /** x, y, x, y… */
  p: number[];
  /** Laid by the hand (0) or by the people themselves (1). */
  by: 0 | 1;
}

/** Half a road's width, the gap between its points, and how much faster people walk on it. */
export const ROAD = { room: 0.26, verge: 0.64, half: 0.3, step: 0.5, speed: 1.45, most: 900 } as const;
/** Homes closer than this front onto the road. */
export const FRONT = 2.2;
/** Tiles further than this from any road aren't told how far. */
const REACH = 3;
export const FAR = 9;

export interface RoadNet {
  /** How far the middle of each tile is from the nearest road (`FAR` when there is none close by). */
  dist: Float32Array;
  /** The points of all roads, and which leads to which (with how far it is). */
  x: number[];
  y: number[];
  link: [number, number][][];
  /** The point nearest each tile, or −1, and all those within reach of it. */
  near: Int16Array;
  round: Map<number, number[]>;
  /** Stretches of road by the tile their middle is on. */
  bits: Map<number, [number, number, number, number][]>;
  /** The way from everywhere to a point, worked out when it's first asked for. */
  ways: Map<number, { next: Int16Array; d: Float32Array }>;
  /** Tiles of road altogether. */
  length: number;
}

export function emptyNet(): RoadNet {
  return { dist: new Float32Array(N * N).fill(FAR), x: [], y: [], link: [], near: new Int16Array(N * N).fill(-1), round: new Map(), bits: new Map(), ways: new Map(), length: 0 };
}

/** The nearest point of any road to (x, y): how far, where, and which way the road runs there. */
export function roadAt(net: RoadNet, x: number, y: number, r = REACH): { d: number; x: number; y: number; dx: number; dy: number } | null {
  if (!net.bits.size) return null;
  let best: { d: number; x: number; y: number; dx: number; dy: number } | null = null, bd = r;
  const X = Math.floor(x), Y = Math.floor(y), R = Math.ceil(r) + 1;
  for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++)
    for (const [ax, ay, dx, dy] of net.bits.get(idx(X + i, Y + j)) ?? []) {
      const l2 = dx * dx + dy * dy, ex = wd(ax, x), ey = wd(ay, y), t = l2 ? clamp((ex * dx + ey * dy) / l2, 0, 1) : 0, d = Math.hypot(ex - dx * t, ey - dy * t);
      if (d >= bd) continue;
      const l = Math.sqrt(l2) || 1;
      bd = d;
      best = { d, x: wrap(ax + dx * t), y: wrap(ay + dy * t), dx: dx / l, dy: dy / l };
    }
  return best;
}

export function buildNet(roads: readonly Road[]): RoadNet {
  const net = emptyNet(), at = new Map<number, number[]>();
  const node = (x: number, y: number): number => {
    const X = Math.floor(x), Y = Math.floor(y);
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) for (const n of at.get(idx(X + i, Y + j)) ?? []) if (tdist(net.x[n]!, net.y[n]!, x, y) < 0.3) return n;
    const n = net.x.push(x) - 1;
    net.y.push(y);
    net.link.push([]);
    const t = idx(X, Y), l = at.get(t);
    if (l) l.push(n);
    else at.set(t, [n]);
    return n;
  };
  const join = (a: number, b: number) => {
    if (a === b || net.link[a]!.some(([o]) => o === b)) return;
    const d = tdist(net.x[a]!, net.y[a]!, net.x[b]!, net.y[b]!);
    net.link[a]!.push([b, d]);
    net.link[b]!.push([a, d]);
  };
  for (const { p } of roads) {
    let last = -1;
    for (let i = 0; i < p.length; i += 2) {
      const x = wrap(p[i]!), y = wrap(p[i + 1]!), n = node(x, y);
      if (i) {
        const ax = wrap(p[i - 2]!), ay = wrap(p[i - 1]!), dx = wd(ax, x), dy = wd(ay, y), t = idx(Math.floor(wrap(ax + dx / 2)), Math.floor(wrap(ay + dy / 2))), l = net.bits.get(t);
        net.length += Math.hypot(dx, dy);
        if (l) l.push([ax, ay, dx, dy]);
        else net.bits.set(t, [[ax, ay, dx, dy]]);
        join(last, n);
      }
      last = n;
    }
  }
  // where two roads cross or touch, you can turn from one into the other
  for (let n = 0; n < net.x.length; n++) {
    const X = Math.floor(net.x[n]!), Y = Math.floor(net.y[n]!);
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) for (const o of at.get(idx(X + i, Y + j)) ?? []) if (o > n && tdist(net.x[n]!, net.y[n]!, net.x[o]!, net.y[o]!) < 0.55) join(n, o);
  }
  const close = new Set<number>();
  for (const t of net.bits.keys()) for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) close.add(idx((t % N) + i, ((t / N) | 0) + j));
  for (const t of close) {
    const x = (t % N) + 0.5, y = ((t / N) | 0) + 0.5, r = roadAt(net, x, y);
    if (!r) continue;
    net.dist[t] = r.d;
    let bd = 1e9;
    const round: number[] = [];
    net.round.set(t, round);
    for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) for (const n of at.get(idx((t % N) + i, ((t / N) | 0) + j)) ?? []) {
      const d = tdist(net.x[n]!, net.y[n]!, x, y);
      if (d < REACH + 0.5) round.push(n);
      if (d < bd) [bd, net.near[t]] = [d, n];
    }
  }
  return net;
}

/** The way to point `to` from every other: the next point along, and how far there is to go. */
export function wayTo(net: RoadNet, to: number): { next: Int16Array; d: Float32Array } {
  const was = net.ways.get(to);
  if (was) return was;
  const n = net.x.length, next = new Int16Array(n).fill(-1), d = new Float32Array(n).fill(1e9), heap: [number, number][] = [[0, to]];
  d[to] = 0;
  while (heap.length) {
    // (a small binary heap: nearest first)
    const [dist, a] = heap[0]!, end = heap.pop()!;
    if (heap.length) {
      let i = 0;
      for (;;) {
        let k = i * 2 + 1;
        if (k >= heap.length) break;
        if (k + 1 < heap.length && heap[k + 1]![0] < heap[k]![0]) k++;
        if (heap[k]![0] >= end[0]) break;
        heap[i] = heap[k]!;
        i = k;
      }
      heap[i] = end;
    }
    // (`d` keeps fewer figures than `dist`, so the same way can look a hair longer than itself)
    if (dist > d[a]! + 1e-4) continue;
    for (const [b, l] of net.link[a]!) {
      const e = dist + l;
      if (e >= d[b]! - 1e-6) continue;
      d[b] = e;
      next[b] = a;
      let i = heap.push([e, b]) - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heap[p]![0] <= e) break;
        heap[i] = heap[p]!;
        i = p;
      }
      heap[i] = [e, b];
    }
  }
  const way = { next, d };
  if (net.ways.size > 400) net.ways.clear();
  net.ways.set(to, way);
  return way;
}

/** Where to head next to get from (x, y) to (tx, ty) by road, if that's quicker than walking straight there. `on`: already on the road. */
export function byRoad(net: RoadNet, x: number, y: number, tx: number, ty: number): { x: number; y: number; on: boolean } | null {
  if (!net.x.length) return null;
  const straight = tdist(x, y, tx, ty), to = net.near[idx(Math.floor(tx), Math.floor(ty))]!, here = net.round.get(idx(Math.floor(x), Math.floor(y)));
  if (straight < 3 || to < 0 || !here?.length) return null;
  const way = wayTo(net, to), on = roadAt(net, x, y, 0.45) !== null;
  // Head for the point that leaves least to walk (steps on grass count for more than steps on the road). Whichever it is,
  // every step then leaves less, so nobody goes to and fro where roads meet or run side by side.
  let m = -1, least = 1e9;
  const weigh = (k: number, step: number) => {
    const l = tdist(x, y, net.x[k]!, net.y[k]!) * step + way.d[k]!;
    if (l < least - 1e-4) [least, m] = [l, k];
  };
  for (const k of here) {
    const beside = on && tdist(x, y, net.x[k]!, net.y[k]!) < 0.75;
    weigh(k, beside ? 1 : ROAD.speed);
    if (beside) for (const [b] of net.link[k]!) weigh(b, 1);
  }
  if (least > 1e8 || least / ROAD.speed + tdist(net.x[to]!, net.y[to]!, tx, ty) > straight || (on && m === to)) return null;
  const dx = wd(x, net.x[m]!), dy = wd(y, net.y[m]!), l = Math.hypot(dx, dy) || 1;
  // (keeping to one side, so those coming the other way can pass)
  return { x: wrap(net.x[m]! - (dy / l) * 0.13), y: wrap(net.y[m]! + (dx / l) * 0.13), on };
}

/** Even out a line drawn by hand: the wobble goes, corners are rounded, nearly level stretches come out level, and its points are evenly spaced. Points go on past the edge of the map (unwrapped). */
export function smoothLine(raw: readonly [number, number][], straight = false): [number, number][] {
  if (raw.length < 2) return raw.slice() as [number, number][];
  // unwrap, so the line is in one piece
  const line: [number, number][] = [[raw[0]![0], raw[0]![1]]];
  for (let i = 1; i < raw.length; i++) {
    const [px, py] = line[line.length - 1]!;
    line.push([px + wd(wrap(px), wrap(raw[i]![0])), py + wd(wrap(py), wrap(raw[i]![1]))]);
  }
  // keep only the points that matter
  const keep = (a: number, b: number): [number, number][] => {
    const [ax, ay] = line[a]!, [bx, by] = line[b]!, l = Math.hypot(bx - ax, by - ay) || 1e-6;
    let far = 0, at = -1;
    for (let i = a + 1; i < b; i++) {
      const [x, y] = line[i]!, t = clamp(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / (l * l), 0, 1), d = Math.hypot(x - ax - (bx - ax) * t, y - ay - (by - ay) * t);
      if (d > far) [far, at] = [d, i];
    }
    return far > 0.45 && !straight ? [...keep(a, at).slice(0, -1), ...keep(at, b)] : [line[a]!, line[b]!];
  };
  let pts = keep(0, line.length - 1).map((p) => [...p] as [number, number]);
  // a stretch that is nearly level is meant to be, and lies between two rows of tiles, where homes fit best on both sides
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!, b = pts[i]!, dx = Math.abs(b[0] - a[0]), dy = Math.abs(b[1] - a[1]);
    for (const [k, off, len] of [[1, dy, dx], [0, dx, dy]] as const) if (len > 1.5 && off < Math.max(0.5, Math.min(0.85, len * 0.16))) a[k] = b[k] = Math.round(i > 1 && a[k] === Math.round(a[k]) ? a[k] : (a[k] + b[k]) / 2);
  }
  for (let n = 0; n < 3 && pts.length > 2; n++) {
    const out: [number, number][] = [pts[0]!];
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ax, ay] = pts[i]!, [bx, by] = pts[i + 1]!, cut = Math.min(0.25, 1.4 / (Math.hypot(bx - ax, by - ay) || 1));
      if (i) out.push([ax + (bx - ax) * cut, ay + (by - ay) * cut]);
      if (i + 2 < pts.length) out.push([bx + (ax - bx) * cut, by + (ay - by) * cut]);
    }
    out.push(pts[pts.length - 1]!);
    pts = out;
  }
  // evenly spaced
  let total = 0;
  for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]);
  const n = Math.max(1, Math.round(total / ROAD.step)), out: [number, number][] = [pts[0]!];
  let i = 1, gone = 0;
  for (let k = 1; k < n; k++) {
    const want = (k / n) * total;
    for (;;) {
      const [ax, ay] = pts[i - 1]!, [bx, by] = pts[i]!, l = Math.hypot(bx - ax, by - ay);
      if (gone + l >= want || i + 1 >= pts.length) {
        const t = l ? (want - gone) / l : 0;
        out.push([ax + (bx - ax) * t, ay + (by - ay) * t]);
        break;
      }
      gone += l;
      i++;
    }
  }
  out.push(pts[pts.length - 1]!);
  return out;
}
