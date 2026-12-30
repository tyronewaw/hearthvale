import { BALANCE } from './balance';
import { facing } from './building';
import { BMAX, BN } from './defs';
import { joy } from './hunger';
import { tdist, wd, wrap, type Home, type State, type Vill } from './world';
import { ELDER, isGrown, years } from './people';
import { girthOf, sfx, toast, voice, type Ctx } from './village';

/**
 * Homes that grow step by step. Everyone starts with a tiny tent for one. The land round a home
 * decides how big it could ever be (`Home.land`); its people work it up to that, one size at a
 * time, as soon as there are enough of them to want the room. While they work, the next house
 * rises round the old one (`Home.up`, 0..1).
 */

/** Is there land for the next size? */
export const canGrow = (b: Home): boolean => b.land > b.lv;

/** Enough people here to want more room (or it is only a tent). */
export const wantsRoom = (b: Home): boolean => b.pop >= BALANCE.homeNeeds[b.lv]!;

/** Seconds the next size takes with so many pairs of hands (0: it goes up by itself, slowly). */
export function workSeconds(b: Home, hands: number): number {
  return BALANCE.homeWork[b.lv]! / (hands ? 1 + BALANCE.homeHands * (Math.min(6, hands) - 1) : 0.5);
}

/** Put some work into the next size of a home; when it's done, they move into it. */
export function workOn(c: Ctx, b: Home, part: number): void {
  if (!canGrow(b)) return;
  // the new house may turn to a road that has been laid since
  if (!b.up && b.next === undefined && b.tribe === 0) {
    const t = facing(c, b.x + 0.5, b.y + 0.5, 1);
    if (t !== null && !b.set) b.next = t;
  }
  b.up = Math.min(1, b.up + part);
  if (b.up < 1) return;
  b.up = 0;
  b.lv++;
  if (b.next !== undefined) b.turn = b.next;
  delete b.next;
  if (b.tribe !== 0) return;
  sfx(c, 'build');
  voice(c, 'grow', b.x + 0.5, b.y + 0.5);
  if (b.lv > c.S.maxLv) {
    c.S.maxLv = b.lv;
    toast(c, `Your first ${BN[b.lv]!.toLowerCase()}! Room for ${BMAX[b.lv]}`);
  }
  joy(c, b.x + 0.5, b.y + 0.5, 2);
}

/** Once a second by day: every home with land and people to spare is worked on by the grown-ups who live there. */
export function stepHomes(c: Ctx, dt: number, night: number): void {
  if (night > 0.35) return;
  const S = c.S, hands = new Map<number, number>();
  for (const v of S.vills) if (v.home !== null && v.type === 'resident' && isGrown(S, v) && years(S, v) < ELDER) hands.set(v.home, (hands.get(v.home) ?? 0) + 1);
  // (some families are quicker at it than others, so a village never grows in step)
  for (const b of S.homes) if (canGrow(b) && (b.pop > 0 || b.tribe) && (b.up > 0 || wantsRoom(b))) workOn(c, b, (dt * (0.8 + 0.1 * (b.id % 5))) / workSeconds(b, hands.get(b.id) ?? 0));
}

/** The nearest home of theirs being worked on, for a builder with nothing else to do. */
export function homeAtWork(S: State, w: Vill, r: number): Home | null {
  let best: Home | null = null, bd = r;
  for (const b of S.homes) {
    if (b.up <= 0 || !b.pop || b.tribe !== w.tribe) continue;
    const d = tdist(b.x + 0.5, b.y + 0.5, w.x, w.y);
    if (d < bd) [best, bd] = [b, d];
  }
  return best;
}

/** Somewhere to stand and work on a home: outside the walls that are going up, on the side `turn` (radians) round it. */
export function workside(b: Home, turn: number): [number, number] {
  const r = girthOf({ ...b, lv: Math.min(b.lv + 1, BMAX.length - 1) })[2] + 0.16;
  return [wrap(b.x + 0.5 + Math.cos(turn) * r), wrap(b.y + 0.5 + Math.sin(turn) * r)];
}

/** Turn to face a home. */
export const faceHome = (w: Vill, b: Home): void => void (w.face = Math.atan2(wd(w.y, b.y + 0.5), wd(w.x, b.x + 0.5)));
