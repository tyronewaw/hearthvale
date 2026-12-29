import type { ToolId } from '../sim/defs';

/**
 * Miracles drawn in one unbroken stroke. A stroke is evened out to the same number of points, squared
 * up to a common size, and laid over every way of drawing each shape (after the "$1" recogniser of
 * Wobbrock, Wilson and Li, 2007); the closest one wins, if it is close enough and clearly the closest.
 */
export interface Pt {
  x: number;
  y: number;
}
export type Shape = 'zigzag' | 'spiral' | 'star' | 'loop' | 'double' | 'peak' | 'square';
/** What each shape calls. Where there are two, a kind god gets the first and a cruel one the second. */
export const CALLS: Record<Shape, readonly ToolId[]> = {
  zigzag: ['water'], spiral: ['water'], star: ['fest'], loop: ['heal', 'fire'], double: ['shield', 'bolt'], peak: ['verdant', 'meteor'], square: ['flat'],
};

export const GESTURE = {
  /** Shortest stroke that counts, and the smallest it may be across (pixels). */
  minPath: 120,
  minSize: 44,
  /** How close a stroke must be to its shape (1 is perfect), and how far ahead of the next shape. */
  accept: 0.77,
  /** (a scribble makes a loop easily, so a loop must be a better one) */
  acceptLoop: 0.81,
  lead: 0.04,
  /** A stroke this much longer than wide is a line, not a shape. */
  thin: 0.24,
  /** A field has corners: its fourth sharpest bend turns at least this much (radians). A circle's never does. */
  corner: 0.72,
  /** How far a shape may lean (radians). */
  lean: 0.44,
} as const;

const COUNT = 64, TAU = Math.PI * 2;
const spiral = (turns: number, way = 1): Pt[] => Array.from({ length: 80 }, (_, i) => {
  const a = (i / 79) * turns * TAU, r = 0.08 + 0.92 * (i / 79);
  return { x: Math.cos(a) * r * way, y: Math.sin(a) * r };
});
const P = (...n: number[]): Pt[] => Array.from({ length: n.length / 2 }, (_, i) => ({ x: n[i * 2]!, y: n[i * 2 + 1]! }));
const star = Array.from({ length: 6 }, (_, i) => {
  const a = Math.PI * 0.7 + i * TAU * 0.4;
  return { x: Math.cos(a), y: Math.sin(a) };
});

/** A ribbon's loop: up from one side, over the top and down again across itself, with tails this long. */
const ribbon = (tail: number, wide = 1): Pt[] => Array.from({ length: 60 }, (_, i) => {
  const t = ((i / 59) * 2 - 1) * tail;
  return { x: t * (t * t - 1) * wide, y: t * t };
});

/** The shapes as the game shows them (y down, first point first). */
export const SHAPES: Record<Shape, Pt[]> = {
  zigzag: P(0, 0, 1, 0.22, 0, 0.5, 1, 0.76, 0.06, 1),
  spiral: spiral(2.25),
  star,
  loop: ribbon(1.32),
  double: P(0, 0, 0.27, 1, 0.5, 0.3, 0.73, 1, 1, 0),
  peak: P(0, 1, 0.5, 0, 1, 1),
  square: P(0, 0, 1, 0, 1, 1, 0, 1, 0, 0),
};

const mirror = (p: Pt[]): Pt[] => p.map((q) => ({ x: -q.x, y: q.y }));
/** A closed shape begun at each of its corners. */
const fromEach = (p: Pt[]): Pt[][] => p.slice(1).map((_, i) => [...p.slice(i, -1), ...p.slice(0, i + 1)]);
const bothWays = (list: Pt[][]): Pt[][] => list.flatMap((p) => [p, [...p].reverse()]);

/** Every way of drawing each shape, and shapes that are near one but mean nothing (`null`). */
const WAYS: [Shape | null, Pt[][]][] = [
  ['spiral', bothWays([1.6, 2, 2.4, 2.8, 3.3].flatMap((t) => [0, 1, 2, 3].flatMap((q) => [1, -1].map((w) => turn(spiral(t, w), (q * TAU) / 4)))))],
  ['square', bothWays(fromEach(SHAPES.square))],
  ['zigzag', bothWays([SHAPES.zigzag, mirror(SHAPES.zigzag), P(0, 0, 1, 0.3, 0, 0.7, 1, 1), P(0, 0, 1, 0.17, 0, 0.38, 1, 0.6, 0, 0.8, 1, 1)].flatMap((p) => [p, mirror(p)]))],
  ['peak', bothWays([SHAPES.peak, P(0, 1, 0.4, 0.1, 0.5, 0, 0.6, 0.1, 1, 1)])],
  ['star', bothWays(fromEach(SHAPES.star))],
  ['loop', bothWays([1.18, 1.32, 1.5].flatMap((t) => [0.7, 1, 1.5].map((w) => ribbon(t, w))))],
  ['double', bothWays([SHAPES.double, P(0, 0, 0.27, 1, 0.5, 0, 0.73, 1, 1, 0), P(0, 0, 0.25, 1, 0.5, 0.6, 0.75, 1, 1, 0)])],
  [null, bothWays([...fromEach(P(0, 1, 0.5, 0, 1, 1, 0, 1)), P(0, 0, 0, 1, 1, 1), P(0, 0, 1, 0, 1, 1), P(0, 0, 0.5, 1, 1, 0), P(0, 1, 0, 0, 1, 1, 1, 0), P(0, 0, 0, 1, 1, 1, 1, 0), P(0, 1, 0, 0, 1, 0, 1, 1)])],
];

function turn(p: Pt[], a: number): Pt[] {
  const c = Math.cos(a), s = Math.sin(a);
  return p.map((q) => ({ x: q.x * c - q.y * s, y: q.x * s + q.y * c }));
}
export function pathLength(p: readonly Pt[]): number {
  let n = 0;
  for (let i = 1; i < p.length; i++) n += Math.hypot(p[i]!.x - p[i - 1]!.x, p[i]!.y - p[i - 1]!.y);
  return n;
}
/** The same line as `n` evenly spaced points. */
function even(p: readonly Pt[], n: number): Pt[] {
  const gap = pathLength(p) / (n - 1), out: Pt[] = [{ ...p[0]! }];
  let need = gap;
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1]!, b = p[i]!, d = Math.hypot(b.x - a.x, b.y - a.y);
    let at = 0;
    while (d - at >= need && out.length < n) {
      at += need;
      out.push({ x: a.x + ((b.x - a.x) * at) / d, y: a.y + ((b.y - a.y) * at) / d });
      need = gap;
    }
    need -= d - at;
  }
  while (out.length < n) out.push({ ...p[p.length - 1]! });
  return out;
}
function box(p: readonly Pt[]): { w: number; h: number } {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const q of p) {
    x0 = Math.min(x0, q.x);
    x1 = Math.max(x1, q.x);
    y0 = Math.min(y0, q.y);
    y1 = Math.max(y1, q.y);
  }
  return { w: x1 - x0, h: y1 - y0 };
}
/** Evened out, a unit across each way, about its own middle. */
function squared(p: readonly Pt[]): Pt[] {
  const e = even(p, COUNT), { w, h } = box(e);
  let mx = 0, my = 0;
  for (const q of e) {
    mx += q.x / COUNT;
    my += q.y / COUNT;
  }
  return e.map((q) => ({ x: (q.x - mx) / (w || 1), y: (q.y - my) / (h || 1) }));
}
const READY = WAYS.map(([id, list]) => [id, list.map(squared)] as const);

function apart(a: Pt[], b: Pt[], best: number): number {
  let n = 0;
  for (let i = 0; i < COUNT; i++) {
    n += Math.hypot(a[i]!.x - b[i]!.x, a[i]!.y - b[i]!.y);
    if (n > best * COUNT) return Infinity;
  }
  return n / COUNT;
}

/** How sharp the `n`th sharpest bend of a closed line is, counting bends well apart from each other. */
function bendOf(p: Pt[], n: number): number {
  const W = 4, turnAt = (i: number) => {
    const a = p[(i + COUNT - W) % COUNT]!, b = p[i]!, c = p[(i + W) % COUNT]!;
    const t = Math.abs(Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(b.y - a.y, b.x - a.x));
    return Math.min(t, TAU - t);
  };
  const all = Array.from({ length: COUNT }, (_, i) => ({ i, t: turnAt(i) })).sort((a, b) => b.t - a.t), got: { i: number; t: number }[] = [];
  for (const q of all) {
    if (got.every((g) => Math.min(Math.abs(g.i - q.i), COUNT - Math.abs(g.i - q.i)) > 7)) got.push(q);
    if (got.length === n) return q.t;
  }
  return 0;
}

/** What each shape scores for this stroke, best first (1 is perfect). Empty if it is too small or only a line. */
export function scores(stroke: readonly Pt[]): { id: Shape | null; score: number }[] {
  if (stroke.length < 3 || pathLength(stroke) < GESTURE.minPath) return [];
  const { w, h } = box(stroke), big = Math.max(w, h);
  if (big < GESTURE.minSize || Math.min(w, h) < big * GESTURE.thin) return [];
  const s = squared(stroke), leans = Array.from({ length: 9 }, (_, i) => turn(s, ((i - 4) / 4) * GESTURE.lean));
  return READY.map(([id, list]) => {
    let d = 9;
    for (const l of leans) for (const t of list) d = Math.min(d, apart(l, t, d));
    return { id, score: id === 'square' && bendOf(s, 4) < GESTURE.corner ? 0 : 1 - d / Math.SQRT1_2 };
  }).sort((a, b) => b.score - a.score);
}

/** Which shape this stroke is, if any. */
export function recognise(stroke: readonly Pt[]): Shape | null {
  const [a, b] = scores(stroke);
  return a?.id && a.score >= (a.id === 'loop' ? GESTURE.acceptLoop : GESTURE.accept) && a.score - b!.score >= GESTURE.lead ? a.id : null;
}

/** The shape that calls this, if it can be drawn. */
export const shapeOf = (id: ToolId): Shape | null => (Object.keys(CALLS) as Shape[]).find((k) => CALLS[k].includes(id)) ?? null;

/** A small picture of a shape: the stroke, with a dot where it begins. */
export function shapeSvg(id: Shape): string {
  const p = SHAPES[id], xs = p.map((q) => q.x), ys = p.map((q) => q.y);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), k = 32 / Math.max(Math.max(...xs) - x0, Math.max(...ys) - y0);
  const ox = (48 - (Math.max(...xs) - x0) * k) / 2, oy = (48 - (Math.max(...ys) - y0) * k) / 2;
  const at = p.map((q) => `${((q.x - x0) * k + ox).toFixed(1)} ${((q.y - y0) * k + oy).toFixed(1)}`);
  return `<svg class="shape" viewBox="0 0 48 48" aria-hidden="true"><path d="M${at.join('L')}"/><circle cx="${at[0]!.split(' ')[0]}" cy="${at[0]!.split(' ')[1]}" r="4"/></svg>`;
}
