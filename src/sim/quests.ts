import { BALANCE } from './balance';
import { LODGE, QUEST_VERSION } from './defs';
import { blueHomes, roleCount } from './village';
import type { State } from './world';

export interface Quest {
  /** Stable id: saves map their quest index through these when the chain changes. */
  id: string;
  t: string;
  x: string;
  ok: (S: State) => boolean;
  /** Prayer power reward. */
  r: number;
}

const has = (S: State, k: string) => S.structs.some((s) => s.k === k && s.prog >= 1);

/** The quest chain: the prototype's (population targets ×2 for the bigger planet), plus new ones. */
export const QUESTS: readonly Quest[] = [
  { id: 'pet', t: 'A companion', x: 'Choose a creature to raise and to watch over your world with you.', ok: (S) => !!S.pet, r: 20 },
  { id: 'hello', t: 'Say hello', x: 'Find your creature (the Find button on its card flies you there), then hold the left button on it and rub to stroke it.', ok: (S) => S.stat.strokes > 0, r: 10 },
  { id: 'drop', t: 'Lend a hand', x: 'With the Hand, pick up a villager and put them down somewhere new.', ok: (S) => S.stat.drops + S.stat.throws > 0, r: 10 },
  { id: 'match', t: 'Matchmaker', x: 'Put a villager down right beside someone they could love, or beside their own partner. They will hope for a baby.', ok: (S) => S.vills.some((v) => v.tribe === 0 && v.keen > S.t) || !!S.hinted.match, r: 15 },
  { id: 'throw', t: 'Wheee!', x: 'Throw something: pick up a tree, a boulder or a villager, swing your hand and click as it moves. Nobody gets hurt.', ok: (S) => S.stat.throws + S.stat.hurled > 0, r: 10 },
  { id: 'room', t: 'Room to grow', x: 'Families settle where the land is flat and open. Choose Build and put homes down yourself, or clear trees and rocks from a meadow near the Hearth, until 6 stand.', ok: (S) => blueHomes(S) >= 6, r: 25 },
  { id: 'family', t: 'Little feet', x: 'Families with room at home and food in the store have children. See 5 babies born.', ok: (S) => S.stat.born >= 5, r: 25 },
  { id: 'neighbours', t: 'Neighbours', x: 'A Red tribe lives on a far shore. Click "Red tribe" in the panel at the top left to go and look.', ok: (S) => !S.rival || !!S.hinted.metRival || S.rival.united, r: 15 },
  { id: 'builder', t: 'Many hands', x: 'Drop a villager on the Hearth to make them a builder.', ok: (S) => roleCount(S, 'builder') > 0, r: 15 },
  { id: 'farmer', t: 'Daily bread', x: 'Build a Farm, then drop a villager on it to make them a farmer.', ok: (S) => roleCount(S, 'farmer') > 0, r: 30 },
  { id: 'road', t: 'The first road', x: 'Choose Build, then Road. Click beside a home, lead your hand to the Hearth, and click again.', ok: (S) => S.roads.some((r) => !r.by), r: 20 },
  { id: 'timber', t: 'Timber!', x: 'Pull up a tree and drop it on the Hearth, or give a Lumber camp a forester.', ok: (S) => S.stat.woodIn >= 4 || roleCount(S, 'forester') > 0, r: 20 },
  { id: 'goodpet', t: 'Good creature', x: 'Stroke your creature just after it helps, plants or dances, while the sign over its head still shows. It will do that more often.', ok: (S) => S.stat.taught > 0, r: 25 },
  { id: 'pen', t: 'Home sweet pen', x: 'Build a Creature pen. Yours sleeps there, rests faster and fertilises farms nearby.', ok: (S) => has(S, 'pen'), r: 20 },
  { id: 'belief', t: 'Believers', x: 'Every villager who believes in you adds to your prayer power. Reach 50 belief with miracles, gifts and a helpful creature.', ok: (S) => S.belief >= 50, r: 30 },
  { id: 'prayer', t: 'Tools down', x: 'With the Hand, take hold of the tall banner beside the Hearth and pull it up. People leave their work to pray, and your power fills faster. Let it down when you have enough.', ok: (S) => !!S.hinted.prayed, r: 20 },
  { id: 'village', t: 'A real village', x: `Reach ${BALANCE.goal / 5} villagers.`, ok: (S) => S.popNow >= BALANCE.goal / 5, r: 40 },
  { id: 'welcome', t: 'A warm welcome', x: 'Win over someone from the Red tribe: build big homes near them, use miracles on their land, or carry a wanderer into your land.', ok: (S) => !S.rival || S.rival.joined > 0 || S.rival.united, r: 30 },
  { id: 'shrine', t: 'A place to pray', x: 'Build a Shrine and give it a priest. Your people will come and pray there too.', ok: (S) => roleCount(S, 'priest') > 0, r: 40 },
  { id: 'nursery', t: 'A place to play', x: 'Build a Nursery near your homes. Children play there, and couples nearby have more of them.', ok: (S) => has(S, 'nursery'), r: 30 },
  { id: 'tricks', t: 'Clever creature', x: 'Teach your creature 3 tricks. It learns by watching you use a miracle or place a building twice, if it stands within ten steps or so. Follow brings it along.', ok: (S) => (S.pet?.tricks.length ?? 0) >= 3, r: 40 },
  { id: 'lodge', t: 'Great lodge', x: 'Let a home grow all the way to a great lodge, which needs a full 5×5 of flat, open land and a big family. Or have three longhouses.', ok: (S) => S.maxLv >= LODGE || S.homes.filter((b) => b.tribe === 0 && b.lv >= LODGE - 1).length >= 3, r: 60 },
  { id: 'unite', t: 'One people', x: 'Win over the whole Red tribe: every home and wanderer.', ok: (S) => !S.rival || S.rival.united, r: 80 },
  { id: 'goal', t: 'The valley sings', x: `Reach ${BALANCE.goal} villagers.`, ok: (S) => S.won || S.popNow >= BALANCE.goal, r: 0 },
];

/** World seconds one quest stays on show while others are still to do. */
export const PATIENCE = 600;
/** They need a Red tribe, and not every planet has one. */
const RED = new Set(['neighbours', 'welcome', 'unite']);

/** And these a creature: they are not suggested until you have chosen one. */
const PET = new Set(['hello', 'goodpet', 'pen', 'tricks']);

export const questsDone = (S: State): number => S.qd.length;
/** The next quest still to do after number `i`, going round, or QUESTS.length when there is none. */
export function nextQuest(S: State, i: number): number {
  for (let k = 1; k <= QUESTS.length; k++) {
    const j = (i + k) % QUESTS.length;
    if (!S.qd.includes(QUESTS[j]!.id) && (S.qd.includes('pet') || !PET.has(QUESTS[j]!.id))) return j;
  }
  return QUESTS.length;
}

/**
 * Whatever has been done counts, in any order: the quest on show is only a suggestion, and steps aside for the next when it
 * won't come. Returns the quests finished just now (each only ever once), and whether another is on show.
 */
export function stepQuests(S: State): { done: Quest[]; moved: boolean } {
  const was = S.q, done: Quest[] = [];
  for (const Q of QUESTS) {
    if (S.qd.includes(Q.id) || !Q.ok(S)) continue;
    S.qd.push(Q.id);
    if (S.rival || !RED.has(Q.id)) done.push(Q);
  }
  const on = QUESTS[S.q];
  if (on && (S.qd.includes(on.id) || S.t - S.qAt >= PATIENCE)) {
    S.q = nextQuest(S, S.q);
    S.qAt = S.t;
  }
  return { done, moved: S.q !== was };
}

/** Quest ids by chain version (1: the prototype's 13 quests, as the first 3D saves and v2 saves have them). */
const CHAINS: Record<number, readonly string[]> = {
  1: ['pet', 'hello', 'drop', 'throw', 'room', 'builder', 'farmer', 'timber', 'goodpet', 'village', 'shrine', 'lodge', 'goal'],
  2: ['pet', 'hello', 'drop', 'throw', 'room', 'builder', 'farmer', 'timber', 'goodpet', 'pen', 'village', 'shrine', 'tricks', 'lodge', 'goal'],
  3: ['pet', 'hello', 'drop', 'throw', 'room', 'neighbours', 'builder', 'farmer', 'timber', 'goodpet', 'pen', 'village', 'welcome', 'shrine', 'tricks', 'lodge', 'unite', 'goal'],
  4: ['pet', 'hello', 'drop', 'match', 'throw', 'room', 'family', 'neighbours', 'builder', 'farmer', 'timber', 'goodpet', 'pen', 'belief', 'village', 'welcome', 'shrine', 'nursery', 'tricks', 'lodge', 'unite', 'goal'],
  5: ['pet', 'hello', 'drop', 'match', 'throw', 'room', 'family', 'neighbours', 'builder', 'farmer', 'road', 'timber', 'goodpet', 'pen', 'belief', 'village', 'welcome', 'shrine', 'nursery', 'tricks', 'lodge', 'unite', 'goal'],
  [QUEST_VERSION]: QUESTS.map((q) => q.id),
};

/**
 * Map a quest index saved under chain version `from` to today's chain. The player resumes
 * at the same quest; new quests that sit before it are skipped, and a finished chain stays finished.
 */
export function remapQuest(q: number, from: number): number {
  const old = CHAINS[from];
  if (!old || from === QUEST_VERSION) return Math.max(0, Math.min(q | 0, QUESTS.length));
  if (q >= old.length) return QUESTS.length;
  const i = QUESTS.findIndex((Q) => Q.id === old[Math.max(0, q | 0)]);
  return i < 0 ? QUESTS.length : i;
}

/** Which quests a save has done and which it shows. Saves from when they came in a fixed order had done all before the one they were on. */
export function fixQuests(S: State, o: { q?: number; qv?: number; qd?: string[]; qAt?: number }): void {
  S.q = remapQuest(o.q ?? 0, o.qv ?? 1);
  S.qv = QUEST_VERSION;
  S.qd = Array.isArray(o.qd) ? QUESTS.filter((Q) => o.qd!.includes(Q.id)).map((Q) => Q.id) : QUESTS.slice(0, S.q).map((Q) => Q.id);
  S.qAt = o.qAt ?? S.t;
  const on = QUESTS[S.q];
  if (!on || S.qd.includes(on.id)) S.q = nextQuest(S, S.q - 1);
}
