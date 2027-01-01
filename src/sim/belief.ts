/**
 * Belief and prayer power, after Black & White. Every villager believes in you a certain amount:
 * wonders, gifts and worship raise it (the same wonder again and again less and less), and it fades
 * if you do nothing. All of it together is your belief, so more villagers means more of it. It
 * decides how fast prayer power gathers, how much you can hold and how mighty your miracles are.
 * People praying at the Hearth or a Shrine gather far more than those going about their day.
 *
 * And what the village wants, like the desire flags of that game: answer a need and they thank you.
 */
import { BALANCE } from './balance';
import { BMAX, TOOL, type ToolId } from './defs';
import { plenty } from './fields';
import { ADULT, TODDLER, years } from './people';
import { centreX, centreY, spark, type Ctx } from './village';
import { aloft, clamp, tdist, type State, type Vill, type WantId } from './world';

const B = BALANCE;

/** Your belief: everyone of ours, by how much they believe (children count half). */
export function believers(S: State): number {
  let n = 0;
  const add = (v: Vill) => {
    if (v.tribe === 0) n += (v.bel / 100) * (years(S, v) < ADULT ? 0.5 : 1);
  };
  for (const v of S.vills) add(v);
  for (const v of aloft(S)) add(v);
  return n;
}

/** The most prayer power worship can gather (gifts and quests may go over it). */
export const powerCap = (S: State): number => Math.min(999, Math.round(B.powerBase + S.belief * B.powerPerBelief));
/** Prayer power a second from people going about their day (only the first so many count), and from those at prayer. */
export const dailyPower = (S: State): number => B.faithBase + Math.min(S.belief, B.prayer.trickle) * B.faithPerBelief;
export const prayerPower = (S: State): number => S.praying * B.prayFaith;

/** Worship adds power up to the cap; what is over it already stays. */
export function gainPower(S: State, n: number): void {
  const cap = powerCap(S);
  if (S.faith < cap) S.faith = Math.min(cap, S.faith + n);
}
/** Gifts, quests and wonders may run over. */
export const givePower = (S: State, n: number): void => void (S.faith = Math.min(999, S.faith + n));

/** How mighty your miracles are: 1 for a handful of believers, up to 1 + BALANCE.might. */
export const might = (S: State): number => 1 + B.might * Math.sqrt(clamp(S.belief / B.mightFull, 0, 1));
/** How far a miracle reaches, poured or thrown (Level always smooths the same patch, and a Shield is drawn as big as you like). */
export function reach(S: State, id: ToolId, thrown = false): number {
  const T = TOOL[id], r = (thrown ? T?.R : T?.r) ?? 0;
  return T?.R && id !== 'meteor' && id !== 'fire' ? r * might(S) : r;
}

/** Someone makes up their mind a little more: towards love (1) or dread (−1), by how much the deed struck them. */
const sway = (v: Vill, to: number, strength: number): void => void (v.lean += (to - v.lean) * (strength / (strength + B.leanSwing)));

/** Something wonderful (or alarming) happened at (x, y): everyone of ours within r believes more, for love (`lean` 1) or
 *  for dread (−1); a chore well done (0) says nothing either way. Returns how many saw it.
 *  `share` is how much of a whole wonder it was, so a gift poured out bit by bit counts as one. */
export function awe(c: Ctx, what: string, x: number, y: number, r: number, amount: number, lean: -1 | 0 | 1 = 0, share = 1): number {
  const S = c.S, stale = S.stale[what] ?? 0, k = (amount * share) / (1 + stale * B.staleness);
  let n = 0;
  for (const v of S.vills) {
    if (v.tribe !== 0 || tdist(v.x, v.y, x, y) > r) continue;
    const g = k * (v.in ? 0.5 : 1);
    v.bel = Math.min(100, v.bel + g * (1 - v.bel / 100));
    if (lean) sway(v, lean, g);
    if (!v.in && n++ < 6 && k > 4) spark(c, v.x, v.y, 'faith', 1);
  }
  if (n || what === 'fest') {
    S.stale[what] = stale + share;
    S.deeds[what] = S.t;
  }
  return n;
}

/** One person's own heart, changed by something you did (`much` is in points of belief). */
export function move(v: Vill, way: 1 | -1, much: number): void {
  if (way > 0) v.bel = Math.min(100, v.bel + much * (1 - v.bel / 100));
  sway(v, way, much);
}

/** You have done somebody harm: they and those who saw it believe in you less, and fear you more. */
export function harm(c: Ctx, who: Vill[], loss: number, x: number, y: number, r: number, seen: number, scare: number = B.scareThrow): void {
  const S = c.S;
  S.scare = Math.min(1, S.scare + scare);
  for (const v of S.vills.concat(who.filter((o) => !S.vills.includes(o)))) {
    const n = who.includes(v) ? loss : v.tribe === 0 && !v.in && tdist(v.x, v.y, x, y) <= r ? seen : 0;
    if (!n) continue;
    v.bel = Math.max(0, v.bel - n);
    sway(v, -1, n);
  }
}

/** How a person feels about you, −1 (dread) to 1 (love). Somebody who hardly believes in you feels nothing much. */
export const feeling = (v: Vill): number => clamp((v.bel - B.doubt) / (100 - B.doubt), 0, 1) * Math.sign(v.lean) * Math.sqrt(Math.abs(v.lean));

export const WANTS: Record<WantId, { name: string; ask: string; thanks: string }> = {
  food: { name: 'Food', ask: 'The store is running low. Build a Farm or a Fishing hut and give it workers', thanks: 'there is food for everyone' },
  wood: { name: 'Wood', ask: 'Drop trees on the Hearth, or give a Lumber camp foresters', thanks: 'the wood pile is full' },
  homes: { name: 'Homes', ask: 'Families have nowhere to live. Put homes up for them from the Build menu, or clear the trees and rocks from flat land near them', thanks: 'everyone has a roof' },
  children: { name: 'Children', ask: 'Couples need room at home. Put a couple down side by side, or build a Nursery near their homes', thanks: 'the houses are full of children' },
  play: { name: 'A place to play', ask: 'The children have nowhere to play. Build a Nursery', thanks: 'the children have somewhere to play' },
  pray: { name: 'Worship', ask: 'They want somewhere to pray. Build a Shrine', thanks: 'they have somewhere to pray' },
  mercy: { name: 'Mercy', ask: 'You have frightened them. Be gentle for a while', thanks: 'you have been gentle' },
};
const WANT_IDS = Object.keys(WANTS) as WantId[];

const built = (S: State, k: string): number => S.structs.reduce((n, s) => n + (s.k === k && s.tribe === 0 && s.prog >= 1 ? 1 : 0), 0);

/** What would help with a want, said by people who can see what is already built. */
export function askFor(S: State, id: WantId): string {
  if (id === 'play' && built(S, 'nursery')) return 'The Nursery is full of children. Build another';
  if (id === 'pray' && built(S, 'shrine')) return 'The Shrine is crowded. Build another';
  if (id === 'children' && built(S, 'nursery')) return 'Couples need room at home. Put a couple down side by side, or put up more homes';
  return WANTS[id].ask;
}

/** What they want now, 0 (content) to 1 (desperate), most urgent first. */
export const wants = (S: State): { id: WantId; v: number }[] => WANT_IDS.map((id) => ({ id, v: S.wants[id] ?? 0 })).sort((a, b) => b.v - a.v);

/** What each want would be with things as they are. */
function needs(c: Ctx, ours: Vill[]): Record<WantId, number> {
  const S = c.S, pop = Math.max(1, ours.length);
  let room = 0, kids = 0, roofless = 0;
  for (const b of S.homes) if (b.tribe === 0) room += BMAX[b.lv]!;
  for (const v of ours) {
    const y = years(S, v);
    if (y < ADULT) kids++;
    if (v.home === null) roofless++;
  }
  const site = S.structs.some((s) => s.tribe === 0 && s.prog < 1), tight = Math.max(0, pop - room * 0.92);
  return {
    food: clamp(1 - S.food / plenty(S), 0, 1),
    wood: clamp(1 - S.wood / 24, 0, 1) * (site ? 0.9 : 0.55),
    homes: clamp((roofless + tight) / Math.max(5, pop * 0.2), 0, 1),
    children: pop < 8 ? 0 : clamp(1 - kids / (pop * 0.2), 0, 1) * 0.8,
    play: clamp((kids - built(S, 'nursery') * B.nurseryKids - 8) / 16, 0, 1) * 0.8,
    pray: clamp((pop - 40 - built(S, 'shrine') * B.shrineFlock) / 60, 0, 1) * 0.85,
    mercy: clamp(S.scare, 0, 1),
  };
}

/** Once a second: belief drifts, wants rise and fall, and answered ones earn thanks. */
export function stepBelief(c: Ctx, dt: number): void {
  const S = c.S, ours = S.vills.filter((v) => v.tribe === 0), need = needs(c, ours);
  S.scare = Math.max(0, S.scare - dt * B.scareFade);
  for (const k of Object.keys(S.stale)) if ((S.stale[k]! -= dt / (k.startsWith('red:') ? B.redForget : B.staleSeconds)) <= 0) delete S.stale[k];
  for (const id of WANT_IDS) {
    const was = S.wants[id] ?? need[id], v = dt ? was + (need[id] - was) * Math.min(1, dt * 0.12) : need[id];
    S.wants[id] = v;
    if (v > 0.6) S.asked[id] = 1;
    else if (v < 0.25 && S.asked[id]) {
      delete S.asked[id];
      if (id === 'mercy') continue; // nobody thanks you for stopping
      for (const o of ours) o.bel = Math.min(100, o.bel + B.thanks * (1 - o.bel / 100));
      c.emit({ k: 'toast', msg: `Your people give thanks: ${WANTS[id].thanks}` });
      c.emit({ k: 'life', ev: 'thanks', id: 0, x: S.start[0], y: S.start[1] });
    }
  }
  const [a, b, d] = wants(S);
  S.mood = clamp(1 - (a!.v * 0.5 + b!.v * 0.3 + d!.v * 0.2), 0, 1);
  const shrines = S.structs.filter((s) => s.k === 'shrine' && s.tribe === 0 && s.prog >= 1);
  let praying = 0, sides = 0;
  for (const [k, t] of Object.entries(S.deeds)) if (S.t - t > B.variety.seconds) delete S.deeds[k];
  else sides++;
  const varied = Math.min(B.variety.most, sides * B.variety.each);
  for (const v of ours) {
    const near = shrines.some((s) => tdist(centreX(s), centreY(s), v.x, v.y) < 10);
    const rest = 20 + S.mood * 30 + (near ? 10 : 0) + (v.by ? B.comfort.rest : 0) + varied, pray = v.st === 'pray' && !v.mv;
    if (pray) {
      praying += v.role === 'priest' ? 0 : 1;
      v.bel = Math.min(100, v.bel + dt * (v.vigil ? B.prayer.belief : B.prayBelief) * (1 - v.bel / 100));
    } else if (years(S, v) >= TODDLER || v.bel > rest) v.bel += clamp(rest - v.bel, -B.belFade * dt * (1 + Math.max(0, -v.lean) * (B.dreadFade - 1)), B.belFade * dt);
  }
  S.praying = praying;
  S.belief = believers(S);
}
