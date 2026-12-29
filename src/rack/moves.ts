import { BALANCE } from '../sim/balance';
import { PETS, type PetActId, type PetKind } from '../sim/pet';
import { PERCH, legUp } from '../render/creature-anim';
import { FIDGET, FIDGET_IN, fidget, fidgetSecs, type Fidget } from '../render/creature-idle';

/** What a creature on the rack is doing at one moment. */
export interface Take {
  act?: PetActId;
  /** The second part of it: laughing about it, setting down what it brought. */
  step?: number;
  /** A tree over its shoulder. */
  carry?: boolean;
  joy?: boolean;
  hurt?: boolean;
  /** The god hand: stroking it, slapping it, or going round for it to watch. */
  hand?: 'stroke' | 'slap' | 'watch';
  /** Where it has got to (world units), which way it means to face (0: towards us), and whether it walks. */
  path?: [x: number, z: number, turn: number, walks: boolean];
}

export interface Move {
  id: string;
  name: string;
  about: string;
  group: 'Standing about' | 'Getting about' | 'What it does' | 'You and it';
  /** How long it goes on, without the moments before and after (for a little thing it does by itself, `secsOf` knows better). */
  secs: number;
  only?: (kind: PetKind, stage: number) => boolean;
  /** One of the little things it does while it stands about. */
  fidget?: Fidget;
  leg?: boolean;
  wet?: boolean;
  tired?: boolean;
  /** A straw man stands in for the villager it throws. */
  dummy?: boolean;
  /** `t` runs from 0 when it begins; `v` is how fast it walks in the game (world units a second), `k` how big it is, `stage` how old. */
  at?: (t: number, v: number, k: number, stage: number) => Take;
  /** The sound that goes with it, and when. */
  sound?: [event: string, t: number][];
}

const ape = (k: PetKind) => k === 'monkey', bird = (k: PetKind) => k === 'chicken', clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

/** Mischief takes two and a half seconds, and then it has a good laugh about it. */
const GLOAT = 2.5 + BALANCE.petGloat, naughty = (t: number): Take => ({ act: 'mischief', step: t < 2.5 ? 0 : 1 });

/** A moment of standing before and after each movement, so that you see it begin and end. */
export const LEAD = 0.8, TAIL = 1.2;

export const MOVES: readonly Move[] = [
  { id: 'stand', name: 'Stands at ease', about: 'Breathes, blinks, shifts its weight and looks about', group: 'Standing about', secs: 5 },
  { id: 'head', name: 'Scratches its head', about: 'Now and then, when nothing much is going on', group: 'Standing about', secs: FIDGET, fidget: 'head', only: (k) => !bird(k) },
  { id: 'yawn', name: 'Stretches and yawns', about: 'Now and then, when nothing much is going on', group: 'Standing about', secs: FIDGET, fidget: 'yawn', only: (k) => !bird(k) },
  { id: 'chest', name: 'Beats its chest', about: 'Up on its hind legs, for all to hear', group: 'Standing about', secs: FIDGET, fidget: 'chest', only: (k, s) => ape(k) && s > 0 },
  { id: 'hips', name: 'Surveys its land', about: 'Fists on its hips', group: 'Standing about', secs: FIDGET, fidget: 'hips', only: (k, s) => k === 'sheep' && s > 0 },
  { id: 'ground', name: 'Finds something', about: 'Bends down to see what is there', group: 'Standing about', secs: FIDGET, fidget: 'ground', only: (k) => !bird(k) },
  { id: 'scratch', name: 'Scratches at the ground', about: 'Steps back and looks at what it turned up', group: 'Standing about', secs: FIDGET, fidget: 'scratch', only: bird },
  { id: 'wing', name: 'Stretches a wing', about: 'And the leg on the same side', group: 'Standing about', secs: FIDGET, fidget: 'wing', only: bird },
  { id: 'shake', name: 'Shakes itself out', about: 'Every feather', group: 'Standing about', secs: FIDGET, fidget: 'shake', only: bird },
  { id: 'leg', name: 'Stands on one leg', about: 'The other drawn up into its feathers', group: 'Standing about', secs: PERCH, leg: true, only: (k, s) => bird(k) && s === 1 },
  { id: 'tired', name: 'Worn out', about: 'Slumped, with heavy eyes: it wants its bed', group: 'Standing about', secs: 5, tired: true },

  { id: 'walk', name: 'Walks', about: 'At the pace it goes in the game', group: 'Getting about', secs: 6, at: (t, v) => ({ path: [0, clamp(t, 0, 6) * v, 0, t > 0 && t < 6] }) },
  { id: 'hurry', name: 'Hurries after you', about: 'Following your hand', group: 'Getting about', secs: 5, at: (t, v) => ({ path: [0, clamp(t, 0, 5) * v * 1.4, 0, t > 0 && t < 5] }) },
  {
    id: 'circle', name: 'Walks in a circle', about: 'Leaning into it, head first', group: 'Getting about', secs: 7,
    at: (t, v, k) => {
      const r = 1.5 * k, a = (clamp(t, 0, 7) * v) / r;
      return { path: [r - r * Math.cos(a), r * Math.sin(a), a, t > 0 && t < 7] };
    },
  },
  { id: 'turn', name: 'Turns round', about: 'Head first, then step by step', group: 'Getting about', secs: 4.4, at: (t) => ({ path: [0, 0, t < 0 ? 0 : t < 2.2 ? 2.2 : 0, false] }) },
  {
    id: 'stop', name: 'Sets off and stops', about: 'The weight comes along a moment later', group: 'Getting about', secs: 5,
    at: (t, v) => ({ path: [0, (clamp(t, 0, 1.4) + clamp(t - 2.6, 0, 1.4)) * v, 0, (t > 0 && t < 1.4) || (t > 2.6 && t < 4)] }),
  },
  { id: 'swim', name: 'Swims', about: 'Out of its depth', group: 'Getting about', secs: 5, wet: true, at: (t, v) => ({ path: [0, t * v * 0.5, 0, true] }) },

  { id: 'eat', name: 'Eats', about: 'Picks something up, bites, and chews with its mouth full', group: 'What it does', secs: 4.8, at: () => ({ act: 'eat' }), sound: [['eat', 1.2], ['eat', 3.6]] },
  { id: 'sleep', name: 'Sleeps', about: 'Lies down, sleeps, and gets up again', group: 'What it does', secs: 7.5, at: (t, _v, _k, stage) => ({ act: 'sleep', step: t < 7.5 - BALANCE.petRise[stage]! ? 0 : 1 }), sound: [['sleep', 1.6]] },
  { id: 'play', name: 'Plays with a villager', about: 'Claps and bounces for its small friend', group: 'What it does', secs: 4, at: () => ({ act: 'play' }), sound: [['play', 0.4]] },
  { id: 'dance', name: 'Dances', about: 'Each kind has a dance of its own, in two figures', group: 'What it does', secs: 10, at: () => ({ act: 'dance' }), sound: [['play', 0.3], ['play', 5]] },
  {
    id: 'help', name: 'Fetches wood', about: 'Wrenches a tree out by the roots, carries it home and lays it on the pile', group: 'What it does', secs: 7.6, only: (k, s) => ape(k) && s > 0,
    at: (t, v) => {
      const go = clamp(t - 3, 0, 2.6);
      return { act: t < 3 || t >= 5.8 ? 'help' : undefined, step: t < 3 ? 0 : 1, carry: t >= 3, path: [0, go * v, 0, go > 0 && go < 2.6] };
    },
    sound: [['call', 0.2]],
  },
  { id: 'stick', name: 'Fetches a stick', about: 'A baby helps as best it can', group: 'What it does', secs: 3, only: (k, s) => ape(k) && !s, at: () => ({ act: 'help' }), sound: [['call', 1]] },
  { id: 'sow', name: 'Blesses the fields', about: 'Scatters goodness over the farm, and it yields double for a while', group: 'What it does', secs: 3.2, only: (k) => k === 'sheep', at: () => ({ act: 'help' }), sound: [['call', 0.2]] },
  { id: 'egg', name: 'Lays an egg', about: 'A golden one, for the village: down, strain, and look at that!', group: 'What it does', secs: 3, only: bird, at: () => ({ act: 'help' }), sound: [['call', 1.9]] },
  { id: 'plant', name: 'Plants a sapling', about: 'Digs, sets it in and firms the earth round it', group: 'What it does', secs: 3.4, at: () => ({ act: 'plant' }) },
  { id: 'hurl', name: 'Throws somebody', about: 'Mischief! A straw man stands in for the villager, who always lands safely', group: 'What it does', secs: GLOAT, dummy: true, only: ape, at: (t) => naughty(t), sound: [['call', 1], ['play', 2.7]] },
  { id: 'nibble', name: 'Raids the crops', about: 'Mischief! With an eye out for whoever might be watching', group: 'What it does', secs: GLOAT, only: (k) => k === 'sheep', at: (t) => naughty(t), sound: [['eat', 0.7], ['play', 2.7]] },
  { id: 'peck', name: 'Pecks at a door', about: 'Mischief! Until they come out to see who it is', group: 'What it does', secs: GLOAT, only: bird, at: (t) => naughty(t), sound: [['call', 0.3], ['cheer', 2.9]] },
  { id: 'poop', name: 'Feeds the soil', about: 'Every creature must', group: 'What it does', secs: 2.6, at: () => ({ act: 'poop' }) },
  { id: 'trick', name: 'Works a miracle', about: 'Draws it up out of the ground and throws its arms wide', group: 'What it does', secs: 3, at: () => ({ act: 'trick' }), sound: [['cheer', 1.2]] },

  { id: 'watch', name: 'Watches your hand', about: 'Eyes first, then its head', group: 'You and it', secs: 6, at: () => ({ hand: 'watch' }) },
  { id: 'joy', name: 'Is stroked', about: 'Melts into your hand', group: 'You and it', secs: 4.5, at: () => ({ joy: true, hand: 'stroke' }), sound: [['happy', 0.4], ['happy', 2.8]] },
  { id: 'hurt', name: 'Is scolded', about: 'Ducks behind its arms', group: 'You and it', secs: 2.2, at: () => ({ hurt: true, hand: 'slap' }), sound: [['sad', 0.15]] },
];

export const movesOf = (kind: PetKind, stage: number): Move[] => MOVES.filter((m) => !m.only || m.only(kind, stage));
/** How long it goes on: the old take longer over a yawn. */
export const secsOf = (m: Move, kind: PetKind, stage: number): number => (m.fidget ? fidgetSecs(m.fidget, kind, stage) : m.secs);
/** From the moment before to the moment after. */
export const lengthOf = (m: Move, kind: PetKind, stage: number): number => LEAD + secsOf(m, kind, stage) + TAIL;
/** World units a second at which it walks about in the game. */
export const paceOf = (kind: PetKind, stage: number): number => PETS[kind].speed * [0.8, 1, 1.15][stage]!;

/**
 * What a creature does while it stands about depends on the hour: find one at which it does just this
 * (or nothing at all), and nothing else before or after.
 */
export function startOf(m: Move, kind: PetKind, stage: number): number {
  const plain = (a: number, b: number) => {
    for (let k = Math.floor(a / FIDGET); k <= Math.floor(b / FIDGET); k++) if (fidget(kind, stage, k)) return false;
    return true;
  }, onLeg = (a: number, b: number) => {
    if (kind !== 'chicken' || stage !== 1) return false;
    for (let k = Math.floor(a / PERCH); k <= Math.floor(b / PERCH); k++) if (legUp(k)) return true;
    return false;
  };
  if (m.fidget) {
    for (let k = 3; k < 9000; k++) {
      const a = k * FIDGET + FIDGET_IN, end = a - LEAD + lengthOf(m, kind, stage);
      if (m.fidget === fidget(kind, stage, k) && !fidget(kind, stage, k - 1) && !fidget(kind, stage, k + 1) && !onLeg(a - LEAD - 4, end + 4)) return a - LEAD;
    }
  } else if (m.leg) {
    for (let k = 3; k < 9000; k++) if (legUp(k) && !legUp(k - 1) && !legUp(k + 1) && plain(k * PERCH - LEAD, (k + 1) * PERCH + TAIL)) return k * PERCH - LEAD;
  }
  for (let a = 20; a < 60000; a += 1.5) if (plain(a, a + lengthOf(m, kind, stage)) && !onLeg(a, a + lengthOf(m, kind, stage))) return a;
  return 20;
}
