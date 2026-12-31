/**
 * Hunger, as you would see it from above. Nobody ever starves: an empty store stops births (sim.ts), and
 * those off work take up their empty baskets and wait round the food pile, or stand with them at their own doors.
 */
import { BALANCE } from './balance';
import { TODDLER, years } from './people';
import { hash2 } from './rng';
import { isWater } from './terrain';
import { centreX, centreY, hearth, sizeOf, spark, storeSpots, type Ctx } from './village';
import { clamp, idx, tdist, wrap, type Home, type State, type Vill } from './world';

const H = BALANCE.hunger;

/** How hungry the village is, 0 to 1: it follows the want for food, so it comes on and passes off over some seconds. */
export const hunger = (S: State): number => clamp(((S.wants.food ?? 0) - H.from) / (1 - H.from), 0, 1);

/** Hearts over people falling in love, a baby or a bigger house. Not over empty baskets: it goes quietly then. */
export function joy(c: Ctx, x: number, y: number, n: number): void {
  if (hunger(c.S) < 0.5) spark(c, x, y, 'heart', n);
}

/** Whether this one has an empty basket: always the same people first. `home` saves looking up where they live. */
export function hungry(S: State, v: Vill, home?: Home): boolean {
  if (v.tribe !== 0 || (hash2(v.id, 61) % 1000) / 1000 >= hunger(S) * H.most || years(S, v) < TODDLER) return false;
  const b = home ?? (v.home ? S.homes.find((h) => h.id === v.home) : undefined);
  return !(b?.fed && b.fed > S.t);
}

/** Somewhere to wait round the food pile, if there is still room there. */
export function byStore(c: Ctx, w: Vill): [number, number] | null {
  const S = c.S, at = storeSpots(S).find((s) => s.k === 'food'), fire = hearth(S);
  if (!at || !fire) return null;
  let waiting = 0;
  for (const v of S.vills) if (v.tribe === 0 && v.spot && tdist(v.spot[0], v.spot[1], at.x, at.y) < 3) waiting++;
  if (waiting >= Math.min(H.crowd, 3 + S.popNow / 4)) return null; // (the rest hold theirs out at their own doors, so it shows all over the village)
  for (let i = 0; i < 10; i++) {
    const a = (w.id + i * 0.61) * 2.39996, r = 0.85 + ((hash2(w.id, 62 + i) % 100) / 100) * (0.5 + waiting / 18);
    const x = wrap(at.x + Math.cos(a) * r), y = wrap(at.y + Math.sin(a) * r), t = idx(Math.floor(x), Math.floor(y));
    if (isWater(S, Math.floor(x), Math.floor(y)) || c.bmap[t] || S.tree[t] || S.rock[t] || tdist(x, y, centreX(fire), centreY(fire)) < sizeOf(fire) / 2 + 0.45) continue;
    if (S.vills.some((v) => v !== w && v.spot && tdist(v.spot[0], v.spot[1], x, y) < 0.42)) continue;
    return [x, y];
  }
  return null;
}
