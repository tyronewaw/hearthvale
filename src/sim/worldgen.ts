import { BALANCE } from './balance';
import { QUEST_VERSION } from './defs';
import { Rng } from './rng';
import { isWater, setVertices, tileFlat } from './terrain';
import { D4, D8, DAY, MAXH, N, clamp, idx, type State } from './world';

/** Fraction of vertices that should end up above the sea. */
const LAND_TARGET = 0.5;
/** Fraction of the planet (sea and land alike) given over to hills and mountains; the rest of the land is plains. */
const HIGH_SHARE = 0.24;

/**
 * Value noise that tiles with period 1 in both directions: the lattice indices wrap,
 * so the planet has no seams.
 */
function periodicNoise(R: Rng, p: number): (u: number, v: number) => number {
  const g = new Float32Array(p * p);
  for (let i = 0; i < g.length; i++) g[i] = R.next();
  const at = (x: number, y: number) => g[((y % p) + p) % p * p + (((x % p) + p) % p)]!;
  return (u, v) => {
    const x = u * p, y = v * p, x0 = Math.floor(x), y0 = Math.floor(y);
    const fx = x - x0, fy = y - y0, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const A = at(x0, y0), B = at(x0 + 1, y0), C = at(x0, y0 + 1), D = at(x0 + 1, y0 + 1);
    return A + (B - A) * sx + (C - A) * sy + (A - B - C + D) * sx * sy;
  };
}

const smooth = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export function emptyState(seed: number): State {
  return {
    v: 3,
    seed,
    t: DAY * 0.3,
    h: new Int8Array(N * N),
    tree: new Uint8Array(N * N),
    flower: new Uint8Array(N * N),
    rock: new Uint8Array(N * N),
    start: [0, 0],
    faith: 40,
    food: 40,
    wood: 24,
    rngState: seed >>> 0 || 1,
    uid: 1,
    homes: [],
    structs: [],
    vills: [],
    held: null,
    flying: [],
    grown: {},
    totem: null,
    best: 0,
    maxLv: -1,
    popNow: 0,
    won: false,
    rains: [],
    zones: [],
    strikes: [],
    burnt: {},
    wet: {},
    ripe: {},
    rest: {},
    fest: 0,
    cheers: [],
    stat: { strokes: 0, drops: 0, throws: 0, hurled: 0, woodIn: 0, taught: 0, born: 0, weds: 0, died: 0, again: 0, blessed: 0 },
    hinted: {},
    pet: null,
    poos: [],
    q: 0,
    qv: QUEST_VERSION,
    nature: 0,
    good: 0,
    bad: 0,
    did: {},
    steps: [2, 0],
    tier: 0,
    rival: null,
    fam: 2,
    belief: 0,
    praying: 0,
    mood: 1,
    wants: {},
    asked: {},
    scare: 0,
    deeds: {},
    land: new Int8Array(N * N),
    stale: {},
    newIn: BALANCE.newcomersEvery,
    graves: [],
    yard: [null, null],
    roads: [],
    hands: 'both',
  };
}

/** Generate a fresh archipelago planet. Deterministic for a given seed. */
export function generateWorld(seed: number): State {
  const S = emptyState(seed);
  const R = new Rng(seed ^ 0x9e3779b9);
  const n3 = periodicNoise(R, 3), n6 = periodicNoise(R, 6), n12 = periodicNoise(R, 12), n24 = periodicNoise(R, 24);
  const range4 = periodicNoise(R, 4), range9 = periodicNoise(R, 9), step5 = periodicNoise(R, 5), knoll14 = periodicNoise(R, 14);

  // 1. Where the land is.
  const e = new Float32Array(N * N);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const u = x / N, v = y / N;
      e[y * N + x] = n3(u, v) * 0.5 + n6(u, v) * 0.29 + n12(u, v) * 0.14 + n24(u, v) * 0.07;
    }

  // 2. Sea level at the quantile that leaves LAND_TARGET of the planet above water.
  const sorted = Float32Array.from(e).sort();
  const q = sorted[Math.floor(sorted.length * (1 - LAND_TARGET))]!;
  const emax = sorted[sorted.length - 1]!;
  // Wide level plains, on two broad steps, with a knoll here and there to look at; the high ground is gathered into a few
  // ranges, so mountains stand together at the edge of the plains instead of making every meadow bumpy.
  const high = Float32Array.from(e, (_, i) => {
    const u = (i % N) / N, v = ((i / N) | 0) / N;
    return range4(u, v) * 0.66 + range9(u, v) * 0.34;
  });
  const peak = Float32Array.from(high).sort(), foot = peak[Math.floor(peak.length * (1 - HIGH_SHARE))]!, top = peak[peak.length - 1]!;
  for (let i = 0; i < N * N; i++) {
    const k = (e[i]! - q) / (emax - q);
    if (k <= 0) continue;
    const u = (i % N) / N, v = ((i / N) | 0) / N;
    const m = clamp((high[i]! - foot) / (top - foot), 0, 1) * smooth(0, 0.22, k);
    let h = 1 + (step5(u, v) * 0.68 + n12(v, u) * 0.24 + n24(v, u) * 0.08 > 0.535 && k > 0.16 ? 1 : 0);
    if (m > 0) h += Math.pow(m, 0.85) * MAXH * 1.15 + (n24(u, v) - 0.5) * 1.6 * smooth(0, 0.3, m);
    else if (k > 0.2) h += smooth(0.74, 0.9, knoll14(u, v)) * 3;
    S.h[i] = clamp(Math.round(h), 1, MAXH);
  }

  // 3. Enforce the slope rule by pulling down vertices that tower over a neighbour.
  let changed = true;
  while (changed) {
    changed = false;
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const h0 = S.h[y * N + x]!;
        for (const [dx, dy] of D8) {
          const n = idx(x + dx, y + dy);
          if (S.h[n]! > h0 + 1) {
            S.h[n] = h0 + 1;
            changed = true;
          }
        }
      }
  }

  // Broad hills with calm ground between them, not a rash of bumps one tile wide: each height becomes the middle one
  // of the nine round it (which can't break the slope rule). Coasts lose their crumbs too.
  for (let pass = 0; pass < 2; pass++) {
    const was = Int8Array.from(S.h), nine = new Int8Array(9);
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        nine[8] = was[y * N + x]!;
        D8.forEach(([dx, dy], i) => (nine[i] = was[idx(x + dx, y + dy)]!));
        S.h[y * N + x] = nine.sort()[4]!;
      }
  }

  // Fill one-vertex pits: a lone sea vertex inside land would show as a hexagonal hole.
  // Its neighbours are all exactly 1 (slope rule), so lifting it to 1 keeps the rule.
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++)
      if (S.h[y * N + x] === 0 && D8.every(([dx, dy]) => S.h[idx(x + dx, y + dy)]! > 0)) S.h[y * N + x] = 1;

  // 4. Dressing: trees, flowers, rocks. Trees stand in groves with open meadows between them:
  // pines on high ground and in dark stands, broad-leaved trees low down, bushes along the edges.
  const G = new Rng(seed ^ 0x51ed270b), grove9 = periodicNoise(G, 11), grove26 = periodicNoise(G, 26), pines = periodicNoise(G, 8), drifts = periodicNoise(G, 22);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      if (isWater(S, x, y)) continue;
      const t = y * N + x, flat = tileFlat(S, x, y);
      const u = x / N, v = y / N, avg = (S.h[t]! + S.h[idx(x + 1, y)]! + S.h[idx(x, y + 1)]! + S.h[idx(x + 1, y + 1)]!) / 4;
      const wood = smooth(0.44, 0.66, grove9(u, v) * 0.68 + grove26(u, v) * 0.32);
      const wet = [0, 1, N, N + 1].filter((o) => S.h[idx(x + (o % N), y + ((o / N) | 0))] === 0).length;
      if (R.next() < (wet > 1 ? 0 : wet ? 0.4 : 1) * (flat ? 0.004 + 0.34 * smooth(0.62, 0.95, wood) : 0.05 + 0.6 * wood)) {
        const pine = smooth(0.35, 0.65, pines(u, v)) * 0.75 + smooth(2, 5, avg) * 0.6, k = R.next();
        S.tree[t] = k < pine ? 2 : R.next() < 0.6 - wood * 0.42 ? 3 : 1;
      }
      if (avg < 5 && R.next() < 0.22 * smooth(0.4, 0.75, drifts(u, v)) + 0.015) S.flower[t] = 1 + R.int(4);
      if (!flat && !S.tree[t] && R.next() < (avg >= 5 ? 0.1 : 0.012)) S.rock[t] = 1 + R.int(3);
    }

  // 5. Start site: a gentle spot inland on the largest landmass, flattened 5×5.
  const st = pickStart(S, R);
  S.start = st;
  const tg = clamp(S.h[idx(st[0], st[1])]!, 1, 4), verts: [number, number][] = [];
  for (let dy = -2; dy <= 3; dy++) for (let dx = -2; dx <= 3; dx++) verts.push([st[0] + dx, st[1] + dy]);
  setVertices(S, verts, tg, new Set());
  for (let dy = -3; dy <= 3; dy++)
    for (let dx = -3; dx <= 3; dx++) {
      const t = idx(st[0] + dx, st[1] + dy);
      S.tree[t] = 0;
      S.flower[t] = 0;
      S.rock[t] = 0;
    }
  S.rngState = R.s;
  return S;
}

/** Tile indices of each landmass (4-connected, wrapping), largest first. */
export function landmasses(S: State): number[][] {
  const seen = new Uint8Array(N * N), out: number[][] = [];
  for (let s = 0; s < N * N; s++) {
    if (seen[s] || isWater(S, s % N, (s / N) | 0)) continue;
    const comp: number[] = [], stack = [s];
    seen[s] = 1;
    while (stack.length) {
      const t = stack.pop()!;
      comp.push(t);
      const x = t % N, y = (t / N) | 0;
      for (const [dx, dy] of D4) {
        const n = idx(x + dx, y + dy);
        if (!seen[n] && !isWater(S, x + dx, y + dy)) {
          seen[n] = 1;
          stack.push(n);
        }
      }
    }
    out.push(comp);
  }
  return out.sort((a, b) => b.length - a.length);
}

/** Distance from each tile to the nearest water tile (multi-source BFS, wrapping). */
export function waterDist(S: State): Int16Array {
  const dw = new Int16Array(N * N).fill(-1), queue: number[] = [];
  for (let t = 0; t < N * N; t++)
    if (isWater(S, t % N, (t / N) | 0)) {
      dw[t] = 0;
      queue.push(t);
    }
  for (let head = 0; head < queue.length; head++) {
    const t = queue[head]!, x = t % N, y = (t / N) | 0;
    for (const [dx, dy] of D4) {
      const n = idx(x + dx, y + dy);
      if (dw[n] === -1) {
        dw[n] = dw[t]! + 1;
        queue.push(n);
      }
    }
  }
  return dw;
}

function pickStart(S: State, R: Rng): [number, number] {
  const dw = waterDist(S);
  const big = landmasses(S)[0];
  if (!big) return [N / 2, N / 2];
  // how many of the tiles round about lie on the same level: room for the village to spread
  const room = (x: number, y: number): number => {
    const h = S.h[idx(x, y)]!;
    let n = 0;
    for (let dy = -12; dy <= 12; dy += 2) for (let dx = -12; dx <= 12; dx += 2) if (dx * dx + dy * dy <= 150 && tileFlat(S, x + dx, y + dy) && S.h[idx(x + dx, y + dy)] === h && !S.tree[idx(x + dx, y + dy)]) n++;
    return n / 113;
  };
  let best = big[0]!, bs = -1e9;
  for (const t of big) {
    const x = t % N, y = (t / N) | 0;
    const s = Math.min(dw[t]!, 8) * 0.6 - S.h[t]! * 0.4 + (tileFlat(S, x, y) ? 2 + room(x, y) * 14 : 0) + R.next() * 0.5;
    if (s > bs) {
      bs = s;
      best = t;
    }
  }
  return [best % N, (best / N) | 0];
}
