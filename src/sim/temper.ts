/**
 * What the Red tribe makes of you. The tribe as a whole has a temper, from hatred (-100) to friendship (100), that always
 * drifts back to wary, or to envy once your village is large. And each of their homes keeps count of *why* it believes in you: any one reason carries it only so
 * far, so the same wonder over and over wins nobody, and three or four different ones together do.
 */
import { BALANCE } from './balance';
import type { Ctx } from './village';
import { DAY, clamp, type Home, type Reason, type State } from './world';

const R = BALANCE.rivals, T = R.temper;
export type RedDeed = keyof typeof R.deeds;
export type Feeling = 'hate' | 'angry' | 'wary' | 'friend';

/** They saw you do something. The same thing again counts half as much, until a day has gone by; `share`: how much of a whole deed it was. */
export function regard(c: Ctx, what: RedDeed, share = 1): void {
  const S = c.S, Rv = S.rival;
  if (!Rv || Rv.united) return;
  const [n, t] = Rv.told[what] ?? [0, 0], old = S.t - t >= DAY, was = old ? 0 : n;
  Rv.temper = clamp(Rv.temper + R.deeds[what] * share * 0.5 ** was, -100, 100);
  Rv.told[what] = [was + share, old ? S.t : t];
}
/** What they come back to when nothing happens: wary of a stranger, and envious of a village that grows and grows. */
const restOf = (S: State): number => T.rest - T.envy * Math.min(1, S.popNow / T.full);
/** Once a second: whatever they feel, it wears off. */
export function calm(S: State, dt: number): void {
  const Rv = S.rival!, d = (T.drift * dt) / 60;
  Rv.temper += clamp(restOf(S) - Rv.temper, -d, d);
}
export function feels(S: State): Feeling {
  const t = S.rival?.temper ?? 0;
  return t < T.hate ? 'hate' : t < T.angry ? 'angry' : t > T.friend ? 'friend' : 'wary';
}
/** Cross enough to come for your store, but only because you have so much: nothing you did. */
export const envious = (S: State): boolean => feels(S) === 'angry' && S.rival!.temper > T.cross;
/** How readily they let themselves be impressed. */
export const sway = (S: State): number => 1 + (S.rival?.temper ?? 0) / R.sway;

/** How far one reason goes. */
export const capOf = (why: Reason): number => (why === 'old' ? 100 : why === 'near' ? R.capNear : R.cap);
/** Why this home believes in you, made to agree with how much it does. */
export function reasons(b: Home): Partial<Record<Reason, number>> {
  const by = (b.by ??= {}), sum = Object.values(by).reduce((n, k) => n + k, 0);
  if (sum < b.bel - 0.01) by.old = (by.old ?? 0) + b.bel - sum;
  else if (sum > b.bel + 0.01) scale(by, b.bel / sum);
  return by;
}
const scale = (by: Partial<Record<Reason, number>>, k: number): void => {
  for (const why of Object.keys(by) as Reason[]) if ((by[why]! *= k) < 0.05) delete by[why];
};
/** It believes a little more, for this reason, if that has anything left to give. Says by how much. */
export function win(b: Home, why: Reason, much: number): number {
  const by = reasons(b), got = Math.max(0, Math.min(much, capOf(why) - (by[why] ?? 0), 100 - b.bel));
  if (got <= 0) return 0;
  by[why] = (by[why] ?? 0) + got;
  b.bel = b.bel + got > 99.999 ? 100 : b.bel + got;
  return got;
}
/** It believes a little less, in all of it alike. */
export function lose(b: Home, much: number): void {
  if (b.bel <= 0 || much <= 0) return;
  const k = Math.max(0, b.bel - much) / b.bel;
  scale(reasons(b), k);
  b.bel *= k;
  if (b.fear) b.fear = Math.min(b.fear, b.bel);
}
