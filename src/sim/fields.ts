/**
 * Fields: wheat comes up tile by tile round every farm, by itself and faster where it is hoed, watered or
 * fertilised. When a tile is ripe a farmer cuts it and carries the sheaf to the farm, or the god hand takes it.
 * A miracle makes it shoot up while you watch.
 */
import { BALANCE } from './balance';
import { wetAt } from './miracles';
import { thawed } from './comfort';
import { hash2 } from './rng';
import { centreX, centreY, footprintAt, girthOf, moveTo, sizeOf, spark, storeSpots, willing, type Ctx } from './village';
import { N, clamp, idx, season, tdist, wd, wrap, type State, type Struct, type Vill } from './world';

const F = BALANCE.farm;

/** Food in the store that keeps everyone fed, with something put by: below it fewer children are born, and at nothing none are. */
export const plenty = (S: State): number => F.plenty[0] + F.plenty[1] * S.popNow;

/** How grown the wheat on a tile is: 0 just cut, 1 ripe. Once a miracle has touched it, it races up to 1. */
export function ripeness(S: State, t: number): number {
  const g = S.grown[t] ?? 0, from = S.ripe[t];
  if (from === undefined || S.t <= from) return g;
  const u = clamp((S.t - from) / F.shoot, 0, 1);
  return g + (1 - g) * u * u * (3 - 2 * u);
}
/** Ripe wheat, ready to be cut. */
export const isRipe = (S: State, t: number): boolean => ripeness(S, t) >= 1;

/** A miracle makes the wheat here shoot up (each tile in its own moment). */
export function grow(S: State, t: number): void {
  if (S.ripe[t] === undefined && (S.grown[t] ?? 0) < 1) S.ripe[t] = S.t + (hash2(t, 5) % 60) / 100;
}
/** The wheat here is cut, or burnt: it starts again from the ground. */
export function reap(S: State, t: number): void {
  S.grown[t] = 0;
  delete S.ripe[t];
}

/** The tiles of wheat round a farm. */
export function fieldOf(c: Ctx, f: Struct): number[] {
  const z = sizeOf(f), out: number[] = [];
  for (const [x, y] of footprintAt(f.x - 1, f.y - 1, z + 2)) {
    const t = idx(x, y);
    if (c.crops.has(t)) out.push(t);
  }
  return out;
}

/** Time passes over the fields. */
export function stepFields(c: Ctx, dt: number): void {
  const S = c.S, hoeing = new Map<number, number>(), done = new Set<number>();
  for (const t in S.grown) if (!c.crops.has(+t)) delete S.grown[t];
  // (what shot up has finished: from now on it is simply ripe)
  for (const t in S.ripe) if (!c.crops.has(+t)) delete S.ripe[t];
  else if (S.t >= S.ripe[t]! + F.shoot) {
    S.grown[t] = 1;
    delete S.ripe[t];
  }
  if (!c.crops.size) return;
  for (const v of S.vills) if (v.role === 'farmer' && v.st === 'work' && v.job !== null) hoeing.set(v.job, (hoeing.get(v.job) ?? 0) + willing(S, v));
  for (const f of S.structs) {
    if (f.k !== 'farm' || f.prog < 1) continue;
    const care = F.own + (1 - F.own) * Math.min(1, (hoeing.get(f.id) ?? 0) / 4);
    const by = ((dt * thawed(S, f, BALANCE.farmSeason[season(S.t)]!)) / F.ripen) * care * (f.fert > 0 ? 2 : 1) * (wetAt(S, centreX(f), centreY(f)) ? BALANCE.rainGrowth : 1);
    for (const t of fieldOf(c, f)) {
      if (done.has(t)) continue; // (two farms side by side share it)
      done.add(t);
      S.grown[t] = Math.min(1, (S.grown[t] ??= F.start[0] + ((F.start[1] - F.start[0]) * (hash2(t, 8) % 1000)) / 1000) + by);
    }
  }
}

/** A farmer's day: cut what is ripe, carry it in, and hoe the rest so that it grows. */
export function stepFarmer(c: Ctx, w: Vill, f: Struct, dt: number): void {
  const S = c.S, R = c.rng;
  if (w.carry || w.sheaf >= F.load) return bringIn(c, w, f, dt);
  if (w.chop && (!w.spot || !isRipe(S, idx(...w.chop)))) w.chop = w.spot = null; // (they were called away, or somebody else had it)
  if (!w.chop && (!w.spot || (w.spotT -= dt) <= 0 || Math.floor(S.t) !== Math.floor(S.t - dt))) {
    const field = fieldOf(c, f), at = nearestRipe(c, w, field);
    if (at !== null) {
      const x = at % N, y = (at / N) | 0;
      w.chop = [x, y];
      // from the side they come from, so what stands is always before them
      const a = Math.atan2(wd(y + 0.5, w.y), wd(x + 0.5, w.x)) + (R.next() - 0.5) * 0.5;
      w.spot = [x + 0.5 + Math.cos(a) * 0.45, y + 0.5 + Math.sin(a) * 0.45];
      w.t = 0;
      w.st = '';
    } else if (w.sheaf > 1) return bringIn(c, w, f, dt);
    else if (!w.spot || w.spotT <= 0) {
      const t = field.length ? field[R.int(field.length)]! : null, a = R.next() * 6.3, r = 0.4 + sizeOf(f) / 2;
      w.spot = t === null ? [centreX(f) + Math.cos(a) * r, centreY(f) + Math.sin(a) * r] : [(t % N) + 0.3 + R.next() * 0.4, ((t / N) | 0) + 0.3 + R.next() * 0.4];
      w.spotT = 7 + R.next() * 5;
      w.st = '';
    }
  }
  const on = w.chop && w.t > 0 ? 0.6 * Math.min(1, w.t / F.reap) : 0, at = w.spot!; // (cutting, they work forward into it)
  w.tx = wrap(at[0] + (on ? wd(at[0], w.chop![0] + 0.5) * on : 0));
  w.ty = wrap(at[1] + (on ? wd(at[1], w.chop![1] + 0.5) * on : 0));
  if (!on) {
    if (!moveTo(c, w, dt, 1, false)) return void (w.st = '');
  } else if (tdist(w.x, w.y, w.tx, w.ty) < 0.3) [w.x, w.y] = [w.tx, w.ty];
  else return void ((w.st = ''), (w.t = 0)); // (pushed off it)
  w.mv = false;
  if (w.chop && !on) w.spot = [w.x, w.y];
  w.st = 'work';
  if (!w.chop) return;
  if ((w.t += dt * willing(S, w)) < F.reap) return;
  reap(S, idx(...w.chop));
  spark(c, w.x, w.y, 'chaff', 3);
  w.chop = w.spot = null;
  w.t = 0;
  w.sheaf++;
}

/** The nearest ripe tile that nobody else is seeing to. */
function nearestRipe(c: Ctx, w: Vill, field: number[]): number | null {
  const S = c.S;
  let best: number | null = null, bd = 1e9;
  for (const t of field) {
    if (!isRipe(S, t)) continue;
    const x = t % N, y = (t / N) | 0, d = tdist(x + 0.5, y + 0.5, w.x, w.y);
    if (d < bd && !S.vills.some((v) => v !== w && v.role === 'farmer' && v.chop?.[0] === x && v.chop[1] === y)) [best, bd] = [t, d];
  }
  return best;
}

/** With the sheaves on their shoulder up they go: to the store by the Hearth, or to the farm itself when that is too far. There it becomes food. */
export function bringIn(c: Ctx, w: Vill, f: Struct, dt: number): void {
  const S = c.S, store = storeSpots(S).find((s) => s.k === 'food'), far = !store || tdist(store.x, store.y, centreX(f), centreY(f)) > F.haul;
  const [x, y, g] = far ? girthOf(f) : [store.x, store.y, 0.45], dx = wd(x, w.x), dy = wd(y, w.y), d = Math.hypot(dx, dy) || 1, r = g + 0.18;
  w.st = '';
  w.carry = 1;
  w.chop = w.spot = null;
  w.tx = wrap(x + (dx / d) * r);
  w.ty = wrap(y + (dy / d) * r);
  if (d > r + 0.1 && !moveTo(c, w, dt, 0.9, false)) return;
  w.mv = false;
  S.food += w.sheaf * BALANCE.gather.grainFood;
  w.sheaf = w.carry = 0;
  spark(c, w.x, w.y, 'chaff', 4);
}
