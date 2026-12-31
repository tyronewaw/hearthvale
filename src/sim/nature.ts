/**
 * What kind of god you are. Becoming a truly kind or a truly cruel one takes ages, and going back the other way takes
 * longer still (Tyrone's rule): your nature moves in small steps, a few a few minutes, however busy you are, and the same
 * deed again and again soon counts for nothing. How you have been *lately* is quicker to change, and is what people go by
 * from one day to the next. Far enough to either side, a god is given miracles of its own (sim/miracles.ts).
 */
import { BALANCE } from './balance';
import type { State } from './world';

const N = BALANCE.nature;

/** How you have been of late: −1 (cruel) to 1 (kind), 0 before you have done anything much. */
export const lately = (S: State): number => (S.good - S.bad) / (S.good + S.bad + N.shy);

/**
 * You did something kind (`way` 1) or cruel (−1). `share` is how much of a whole deed it was, so a gift poured out bit
 * by bit is the one gift.
 */
export function nudgeNature(S: State, what: string, way: 1 | -1, share = 1): void {
  if (way > 0) S.good += share;
  else S.bad += share;
  // steps are saved up slowly, and only so many
  const [had, at] = S.steps, ready = Math.min(N.saved, had + (S.t - at) / N.every);
  const did = S.did[what], fresh = !did || S.t - did[0] > N.same;
  const part = Math.max(0, Math.min(share, ready, 1 - (fresh ? 0 : did[1])));
  S.steps = [ready - part, S.t];
  S.did[what] = fresh ? [S.t, share] : [did[0], did[1] + share];
  const step = part * N.step * (S.nature * way < 0 ? N.back : 1), most = Math.max(S.nature * way, Math.min(1, lately(S) * way + N.ahead));
  S.nature = way * Math.min(most, S.nature * way + step);
}

/** Once a second or so: what you did a while ago weighs less. */
export function stepNature(S: State, dt: number): void {
  const k = Math.exp(-dt / N.window);
  S.good *= k;
  S.bad *= k;
  for (const w in S.did) if (S.t - S.did[w]![0] > N.same) delete S.did[w];
}

/** The gifts your nature opens. A tier once reached is kept until you have gone a good way back. Returns it. */
export function stepTier(S: State): number {
  const way = S.nature < 0 ? -1 : 1, far = Math.abs(S.nature), had = Math.max(0, S.tier * way);
  const now = far >= N.tier[1][0] || (had === 2 && far >= N.tier[1][1]) ? 2 : far >= N.tier[0][0] || (had >= 1 && far >= N.tier[0][1]) ? 1 : 0;
  return (S.tier = now * way || 0);
}

const H = BALANCE.hearth;

/**
 * What a nature has brought up round the Hearth, by itself: 1 is all the water a kind god gets, −1 all the glass that
 * grows for a cruel one, and 0 the bare stones of a god who is nobody in particular.
 */
export const bloom = (nature: number): number => Math.sign(nature) * Math.max(0, Math.min(1, (Math.abs(nature) - H.from) / (H.to - H.from))) || 0;

/** How far from the fire people keep, beside a plain Hearth. */
export const roomByFire = (nature: number): number => 1 + bloom(nature) * (nature < 0 ? 1 - H.far : H.near - 1);

/** How long they stay there, beside a plain Hearth. */
export const besideFire = (nature: number): number => 1 + bloom(nature) * (nature < 0 ? 1 - H.flee : H.stay - 1);
