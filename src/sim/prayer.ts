/**
 * Prayer as a choice. A banner hangs on a pole beside the Hearth: the higher the hand pulls it, the more people lay down
 * their tools and come to kneel round the fire, or before the nearest Shrine. While they pray, nobody does their work.
 * They tire and go home, and must rest before they come again, so the top height is a push and half way is for all day.
 * Children, mothers with babies, the grieving and the dying are never called, and the hungry come last.
 */
import { BALANCE } from './balance';
import { feeling, powerCap } from './belief';
import { plenty } from './fields';
import { hungry } from './hunger';
import { ADULT, years } from './people';
import { hash2 } from './rng';
import { isWater } from './terrain';
import { centreX, centreY, hearth, moveTo, sizeOf, stepOut, storeSpots, wayOf, type Ctx } from './village';
import { idx, nightF, tdist, wd, wrap, type Home, type State, type Struct, type Vill } from './world';

const P = BALANCE.prayer;

/** Where the prayer banner's pole stands: behind our Hearth's store, away from both piles. Null where there is no Hearth. */
export function bannerSpot(S: State): { x: number; y: number } | null {
  const H = hearth(S);
  if (!H) return null;
  const d = sizeOf(H) / 2 + 0.72;
  return { x: wrap(centreX(H) - d), y: wrap(centreY(H) - d * 0.6) };
}

/** At prayer because the banner called them, or on the way there. */
export const atVigil = (v: Vill): boolean => !!v.vigil;

/** Somebody the banner could call, tired or not. */
const able = (S: State, v: Vill): boolean =>
  v.tribe === 0 && v.role !== 'priest' && !v.arms && !v.baby && !v.end && v.grief <= 0 && years(S, v) >= ADULT;
/** And ready to come now: rested, with nothing on their shoulder and nothing else calling them. */
export const mayCall = (S: State, v: Vill): boolean =>
  able(S, v) && v.tired <= S.t && !v.vigil && !v.call && !v.herd && v.dizzy <= 0 && v.love <= 0 && !v.rush && !v.sheaf && !v.load && !isWater(S, Math.floor(v.x), Math.floor(v.y));

/** Whether the banner is heard at all just now: a festival and the night both come first. */
const heard = (S: State): boolean => S.call > 0 && S.fest <= 0 && nightF(S.t) <= 0.35;

/** Their prayer is over: the longer they knelt, the longer the rest. */
function leave(S: State, v: Vill): void {
  v.tired = S.t + P.rest * Math.min(1, Math.max(0, 1 - v.vigil!.t / P.tire));
  delete v.vigil;
}

/** Off their knees and back to whatever they do. Those sent home early are less tired. */
function rise(S: State, v: Vill): void {
  leave(S, v);
  v.st = '';
  v.spot = v.goal = null;
  v.spotT = v.t = v.think = 0;
  [v.tx, v.ty] = [v.x, v.y];
}

/** Places to kneel at a fire or an altar, best first. A few kneel together before it; the more there are, the further round they reach. */
function places(c: Ctx, b: Struct, most: number): [number, number][] {
  const S = c.S, out: [number, number, number][] = [], bx = centreX(b), by = centreY(b), fire = b.k === 'hearth', front = Math.PI / 2 - wayOf(b), arc = fire ? Math.PI * 2 : 2.5;
  const keep = fire ? [...storeSpots(S).map((s) => [s.x, s.y, 0.95] as const), ...[bannerSpot(S)!].map((s) => [s.x, s.y, 0.6] as const)] : [];
  for (let row = 0; row < P.rows && out.length < most * 2; row++) {
    const r = sizeOf(b) / 2 + 0.85 + row * 0.62, n = Math.floor((arc * r) / 0.6);
    for (let i = 0; i < n; i++) {
      const off = ((i + (row % 2 ? 0.5 : 0)) / n - 0.5) * arc, a = front + off, x = wrap(bx + Math.cos(a) * r), y = wrap(by + Math.sin(a) * r), X = Math.floor(x), Y = Math.floor(y), t = idx(X, Y);
      if (isWater(S, X, Y) || c.bmap[t] || S.tree[t] || S.rock[t] || c.crops.has(t) || keep.some(([px, py, k]) => tdist(px, py, x, y) < k)) continue;
      // (a big house reaches past its own tile)
      if ([[-0.35, 0], [0.35, 0], [0, -0.35], [0, 0.35]].some(([dx, dy]) => c.bmap[idx(Math.floor(x + dx!), Math.floor(y + dy!))])) continue;
      out.push([x, y, r + Math.abs(off) * r * 0.4]);
    }
  }
  return out.sort((p, q) => p[2] - q[2]).slice(0, Math.ceil(most)).map(([x, y]) => [x, y]);
}
const key = (x: number, y: number): string => `${x.toFixed(2)},${y.toFixed(2)}`;

/** Once a second: call as many as the banner asks for, a few at a time, or send some home. `yours`: you pulled it a moment ago, so the elders leave it. */
export function stepPrayer(c: Ctx, yours: boolean): void {
  const S = c.S;
  if (S.hands === 'them' && !yours && hearth(S)) elders(c);
  // (their last walk, or somebody taking them indoors, ends it at once)
  for (const v of S.vills) if (v.vigil && (v.end > 0 || v.in)) leave(S, v);
  if (!heard(S)) return;
  const H = hearth(S);
  if (!H) return;
  const sites = [H, ...S.structs.filter((s) => s.k === 'shrine' && s.tribe === 0 && s.prog >= 1)], at = (v: Vill) => {
    let best = sites[0]!, bd = 1e9;
    for (const s of sites) {
      const d = tdist(v.x, v.y, centreX(s), centreY(s));
      if (d < bd) [best, bd] = [s, d];
    }
    return { best, bd };
  };
  const now = S.vills.filter((v) => v.vigil);
  let n = now.length;
  const can = S.vills.reduce((k, v) => k + (v.vigil || able(S, v) ? 1 : 0), 0), want = Math.round(can * P.shares[S.call]!);
  if (n > want * 1.15 + 1) {
    // lowered: those who have knelt longest go first
    now.sort((a, b) => a.vigil!.t - b.vigil!.t).slice(0, Math.ceil(Math.max(3, (n - want) / 3))).slice(0, n - want).forEach((v) => rise(S, v));
    return;
  }
  if (n >= want) return;
  const homes = new Map<number, Home>(S.homes.map((b) => [b.id, b]));
  const free = S.vills.filter((v) => mayCall(S, v)).map((v) => ({ v, ...at(v), last: hungry(S, v, homes.get(v.home ?? 0)) ? 1000 : 0 })).filter((o) => o.bd <= P.hear).sort((a, b) => a.bd + a.last - b.bd - b.last);
  if (!free.length) return;
  const taken = new Set(now.map((v) => key(v.vigil!.x, v.vigil!.y))), spots = new Map<number, [number, number][]>();
  const open = (s: Struct) => {
    let l = spots.get(s.id);
    if (!l) spots.set(s.id, (l = places(c, s, want * 1.2 + 12).filter(([x, y]) => !taken.has(key(x, y)))));
    return l;
  };
  n = Math.min(want - n, Math.ceil(Math.max(4, want / 5)));
  for (const { v, best } of free) {
    if (n <= 0) break;
    const s = open(best).length ? best : sites.find((o) => open(o).length);
    if (!s) break; // (no room left to kneel anywhere)
    // of the innermost places still free, the one on their own side
    const l = open(s);
    let k = 0, kd = 1e9;
    for (let i = 0; i < Math.min(l.length, want > 24 ? 14 : 5); i++) {
      const d = tdist(l[i]![0], l[i]![1], v.x, v.y);
      if (d < kd) [k, kd] = [i, d];
    }
    const [x, y] = l.splice(k, 1)[0]!, b = v.in ? homes.get(v.home ?? 0) : undefined;
    if (b) stepOut(v, b);
    v.in = false;
    v.help = v.carry = 0;
    v.spot = v.goal = v.chop = v.plant = null;
    v.st = '';
    v.vigil = { x, y, to: [centreX(s), centreY(s)], t: P.tire * (0.8 + (hash2(v.id, 91) % 100) / 250), way: 0 };
    n--;
  }
}

/** One step of somebody called: there, down on their knees, and home again when they have had enough. */
export function stepVigil(c: Ctx, v: Vill, dt: number): void {
  const S = c.S, e = v.vigil!;
  if (!heard(S) || v.grief > 0 || v.arms || e.t <= 0 || e.way > 60) return rise(S, v);
  [v.tx, v.ty] = [e.x, e.y];
  // the fearful hurry; the old take their time
  if (!moveTo(c, v, dt, years(S, v) >= 60 ? 0.8 : feeling(v) < -0.2 ? 1.6 : 1.25, false)) {
    e.way += dt;
    v.st = '';
    return;
  }
  v.mv = false;
  v.st = 'pray';
  v.face = Math.atan2(wd(v.y, e.to[1]), wd(v.x, e.to[0]));
  e.t -= dt;
}

/** A village that decides for itself prays when power runs low, unless food does too. */
function elders(c: Ctx): void {
  const S = c.S, full = S.faith / powerCap(S), food = S.food / plenty(S), was = S.call;
  if (!was && full < P.elders[0] && food > 0.5 && S.popNow >= 12) S.call = 1;
  else if (was && (full > P.elders[1] || food < 0.25)) S.call = 0;
  if (was !== S.call) c.emit({ k: 'call', level: S.call, was, elders: true });
}

/** What the banner is asking for just now, in a line for whoever points at it. */
export function bannerSays(S: State): string {
  if (!S.call) return 'Pull it up and your people lay down their tools and pray. The higher it goes, the more of them come.';
  if (S.fest > 0) return 'Nobody is praying during the festival. They will come when it is over.';
  if (nightF(S.t) > 0.35) return 'They are at home for the night. They will come in the morning.';
  const n = S.vills.reduce((k, v) => k + (v.vigil ? 1 : 0), 0);
  if (!n) return S.vills.some((v) => mayCall(S, v)) ? 'They are laying down their tools.' : 'Everyone who could come is tired from praying. They need a rest first.';
  return `${n} of your people ${n === 1 ? 'has' : 'have'} left their work to pray.${S.call === 1 ? ' Pull it higher and more will come.' : ' They tire, and take it in turns.'}`;
}
