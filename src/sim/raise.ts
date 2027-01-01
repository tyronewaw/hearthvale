import { BALANCE } from './balance';
import type { Pet } from './pet';
import { clamp } from './world';

/** What a creature's bringing up makes of its body: how big it is by now, and how fat, thin, strong or soft. */

const R = BALANCE.raise;

/** How many times life size a creature of each age is, on average (each age has a model of its own, and a taller one). */
export const PET_STAGE_SCALE = [1, 1.9, 3] as const;

/** How big it is now: a little more every day, up to its full size. `looks`: the age whose body it still has, if the next one isn't here yet. */
export function petSize(P: Pick<Pet, 'xp'>, looks = 2): number {
  const ends = [0, BALANCE.petYoung, BALANCE.petGrand, BALANCE.petGrand * R.full], st = Math.min(looks, P.xp >= ends[2]! ? 2 : P.xp >= ends[1]! ? 1 : 0), [a, b] = R.size[st]!;
  return a! + (b! - a!) * clamp((P.xp - ends[st]!) / (ends[st + 1]! - ends[st]!), 0, 1);
}

/** How near it is to its next age, or to its full size once it is grand (0 to 1). */
export const grown = (P: Pick<Pet, 'xp'>): number => Math.min(1, P.xp / (P.xp < BALANCE.petYoung ? BALANCE.petYoung : BALANCE.petGrand * (P.xp < BALANCE.petGrand ? 1 : R.full)));

/** A meal worth `n`: whatever it had no need of goes to fat. Give it before the meal has filled it. */
export function fatten(P: Pet, n: number): void {
  const full = clamp((P.need.food - R.enough) / (100 - R.enough), 0, 1);
  P.fat = Math.min(1, (P.fat ?? 0) + (n / 50) * full * R.meal);
}

const WORK: readonly string[] = ['help', 'plant', 'dance', 'play', 'mischief', 'trick'];
/** On its feet and doing something. */
const busy = (P: Pet): boolean => P.mv || (P.act?.ph === 'do' && !P.act.step && WORK.includes(P.act.id));

/** Its body follows how it lives, too slowly to see. Under the hand (`held`) it stands still, whatever it was doing. */
export function stepBody(P: Pet, dt: number, held = false): void {
  const at = !held && busy(P), food = P.need.food;
  let fat = P.fat ?? 0;
  if (food < R.hungry) fat -= (dt / R.starve) * (1 - food / R.hungry);
  if (fat > 0) fat = Math.max(0, fat - (dt / R.burn) * (at ? R.busy : 1));
  else if (food > R.enough) fat = Math.min(0, fat + dt / R.fill);
  P.fat = Math.max(-1, fat);
  const b = P.brawn ?? 0;
  P.brawn = at ? b + ((1 - b) * dt) / R.train : b - ((1 + b) * dt) / R.rest;
}

/** How fast it walks, how fast it tires and how much it brings home, for the body it has (1 = an ordinary one). */
export const bodyPace = (P: Pet): number => 1 - 0.2 * Math.max(0, P.fat ?? 0) - 0.08 * Math.max(0, -(P.fat ?? 0)) + 0.1 * (P.brawn ?? 0);
export const bodyTires = (P: Pet): number => 1 + 0.3 * Math.abs(P.fat ?? 0) - 0.2 * (P.brawn ?? 0);
export const bodyMight = (P: Pet): number => 1 + 0.4 * (P.brawn ?? 0);

/** What you would say of it, or nothing if it is as they mostly are. */
export function bodyWord(P: Pet): string {
  const f = P.fat ?? 0, b = P.brawn ?? 0, words: string[] = [];
  if (b > 0.7) words.push('Very strong');
  else if (b > 0.35) words.push('Strong');
  else if (b < -0.35) words.push('Soft');
  if (f > 0.7) words.push('Very fat');
  else if (f > 0.3) words.push('Plump');
  else if (f < -0.7) words.push('Starved');
  else if (f < -0.3) words.push('Thin');
  return words.map((w, i) => (i ? w.toLowerCase() : w)).join(', ');
}
