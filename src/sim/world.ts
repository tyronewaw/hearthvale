import type { Road } from './roads';
import type { MiracleId, RoleId, StructKind } from './defs';
import type { Pet } from './pet';

/**
 * World constants and torus helpers.
 *
 * The world is a wrap-around planet: an N×N grid of height vertices with no border.
 * Tile (x, y) has corners (x,y), (x+1,y), (x+1,y+1), (x,y+1), all wrapped, so tiles and
 * vertices share the same index space. Every coordinate goes through `wrap`.
 */

export let N = 128;
/** How many vertices round a new planet is, and one from before planets grew: a save keeps the size it was made with. */
export const BIG = 256, SMALL = 128;
/** Highest terrain level. Level 0 is the sea floor / sea. */
export const MAXH = 9;
/** Tiles per render/physics chunk side. */
export const CHUNK = 16;
export let CHUNKS = N / CHUNK;
/**
 * Choose the planet's size. Once only, and before anything that draws or keeps maps is loaded (`src/boot.ts` does it
 * before `main.ts`): shaders and tables are made to measure. A world of another size needs the page opened again.
 */
export function setSize(n: number): void {
  N = n;
  CHUNKS = n / CHUNK;
}
/** Do something with the rules for a planet of n×n for a moment: reading, checking or writing down a world of another size than the one in play. */
export function ofSize<T>(n: number, what: () => T): T {
  const was = N;
  setSize(n);
  try {
    return what();
  } finally {
    setSize(was);
  }
}
/** Seconds in one in-game day (as in the prototype). */
export const DAY = 150;
/** Fixed simulation step in seconds (10 Hz). */
export const TICK = 0.1;
export const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'] as const;

export const D4: ReadonlyArray<readonly [number, number]> = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
];
export const D8: ReadonlyArray<readonly [number, number]> = [
  [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1],
];

/** Wrap an integer or float coordinate into [0, N). */
export function wrap(i: number): number {
  return i - N * Math.floor(i / N);
}
/** Index of vertex or tile (x, y), wrapped. Integer inputs only. */
export function idx(x: number, y: number): number {
  return wrap(y) * N + wrap(x);
}
export function ix(i: number): number {
  return i % N;
}
export function iy(i: number): number {
  return (i / N) | 0;
}
/** Shortest signed delta from a to b on the torus, in (-N/2, N/2]. */
export function wd(a: number, b: number): number {
  let d = (b - a) % N;
  if (d > N / 2) d -= N;
  else if (d <= -N / 2) d += N;
  return d;
}
/** Distance on the torus. */
export function tdist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(wd(ax, bx), wd(ay, by));
}
/** Chunk index for a tile index. */
export function chunkOfTile(t: number): number {
  return ((iy(t) / CHUNK) | 0) * CHUNKS + ((ix(t) / CHUNK) | 0);
}

/** The chunks of a tile and its eight neighbours: the smooth ground of a tile depends on the heights one tile further out. */
export function chunksRound(t: number, out: Set<number>): void {
  const x = ix(t), y = iy(t);
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) out.add(chunkOfTile(idx(x + dx, y + dy)));
}

export function clamp(v: number, a: number, b: number): number {
  return v < a ? a : v > b ? b : v;
}

/** 0 is our (blue) tribe, 1 the Red tribe, who are won over rather than fought. */
export type Tribe = 0 | 1;

/** Why a Red home believes in you: your homes nearby, a Shrine, a festival, your creature, food from your hand, a miracle it saw; `old`: from before reasons were kept. */
export type Reason = 'near' | 'shrine' | 'pet' | 'food' | 'old' | MiracleId;

/** A home: built up by its people from a tent for one (0) to a great lodge (6), as far as the flat land around it allows. */
export interface Home {
  kind: 'home';
  id: number;
  x: number;
  y: number;
  /** Its size (0..6: `BN` in defs.ts), the biggest its land allows, and how far they are with building the next (0..1). */
  lv: number;
  land: number;
  up: number;
  /** How many people live here (they are the Vills with this home). */
  pop: number;
  /** Growth saved up towards the next child, and whether a couple here could have one (more than 1: they are hoping for it). */
  grow: number;
  nest: number;
  /** Growth bonus from nearby trees (1 = none). */
  tb: number;
  tribe: Tribe;
  /** How won over a Red home is (0..100); it joins us at 100. */
  bel: number;
  /** What won it that much: each reason carries it only so far (sim/temper.ts). */
  by?: Partial<Record<Reason, number>>;
  /** How much of that is dread, and when a miracle of yours last struck them (sim seconds). */
  fear?: number;
  hurt?: number;
  /** Which way its door faces (radians), once it has been put or turned that way; the next, bigger house may be turned to a new road. */
  turn?: number;
  next?: number;
  /** You fed them with your own hand: nobody here goes hungry until then (sim seconds). */
  fed?: number;
  /** You turned it yourself: it stays that way. */
  set?: true;
  /** Built by the Red tribe, their way: in clay. It stays so when they join us. */
  clay?: true;
}

/** A work building, or a construction site while prog < 1. */
export interface Struct {
  kind: 'struct';
  id: number;
  k: StructKind;
  x: number;
  y: number;
  prog: number;
  /** Seconds of fertiliser left (doubles a farm's yield). */
  fert: number;
  tribe: Tribe;
  /** Which way it faces (radians), and the wood brought to the site so far (absent: all of it). */
  turn?: number;
  got?: number;
  /** Side of its square footprint in tiles, from (x, y): 2 since phase 14; absent (1) in older saves. */
  sz?: number;
  /** When the Pit last took somebody (world seconds). */
  fed?: number;
  /** Built by the Red tribe, their way: in clay. */
  clay?: true;
}

/** An errand of the Red tribe's: a raid on your store, baskets for a friend, their elder's talk at a door, or only the way back home. */
export interface Trip {
  why: 'raid' | 'gift' | 'talk' | 'back';
  st: 'go' | 'stay' | 'home';
  /** The way, as points to go by, and the next of them. Empty: still to be looked for. */
  way: [number, number][];
  leg: number;
  /** Seconds at what they are doing now. */
  t: number;
  /** Food in the basket. */
  got: number;
  /** How far to the side of the way they keep, so they don't walk in one line. */
  off: number;
  /** The home the elder is talking to. */
  to?: number;
  /** On a raft; running; dancing with us; out in front of a dome, or under a dreaded hand, this long; and up against something. */
  raft?: true;
  run?: true;
  glad?: true;
  held?: number;
  stuck?: number;
  /** The nearest they have been to the next point, and whether they have been past your people in front of the store. */
  near?: number;
  past?: true;
}

export type VillType = 'settler' | 'resident' | 'worker';

/** A walking villager. Settlers look for land, residents potter round home, workers work. */
export interface Vill {
  id: number;
  /** Another name than their own number would give them, because somebody near already had it (people.ts nameOf). */
  alias?: number;
  type: VillType;
  role: RoleId;
  /** Struct id of the job, or null. */
  job: number | null;
  /** Home id (residents), or null. */
  home: number | null;
  x: number;
  y: number;
  /** Position at the start of this tick, for render interpolation. */
  px: number;
  py: number;
  tx: number;
  ty: number;
  think: number;
  blocked: number;
  tribe: Tribe;
  /** Clothing shade (in the tribe's colour) and skin tone indices. */
  c: number;
  sk: number;
  /** Heading in radians (atan2 of movement in x/y). */
  face: number;
  st: '' | 'sit' | 'work' | 'rest' | 'pray' | 'mourn' | 'beg' | 'bathe';
  t: number;
  dizzy: number;
  wave: number;
  mv: boolean;
  spot: [number, number] | null;
  spotT: number;
  /** Carrying building materials (builders). */
  carry: number;
  /** How many sheaves of cut wheat a farmer has on the shoulder. */
  sheaf: number;
  goal: [number, number] | null;
  chop: [number, number] | null;
  plant: [number, number] | null;
  // --- their life (sim/people.ts)
  /** 0 a man, 1 a woman. */
  sex: 0 | 1;
  /** When they were born (world seconds; before the world began for the first people). */
  born: number;
  /** Mother, father and partner (ids; 0 when there is none). */
  ma: number;
  pa: number;
  mate: number;
  /** Until when she holds her newborn up to you (somebody you know, and you came to see them). */
  lift?: number;
  /** Seconds until the baby she is expecting arrives (0: none), and whether she has a little one in her arms. */
  baby: number;
  arms: boolean;
  /** Until when they are hoping for a child (the hand's matchmaking), and seconds of courting left. */
  keen: number;
  love: number;
  /** Seconds left at the end of a long life (0: not yet), years given on top of their own, and how many times they have begun again. */
  end: number;
  more: number;
  lives: number;
  /** Seconds left of mourning somebody. */
  grief: number;
  /** The last thing they ask of you (sim/wishes.ts). */
  wish?: Wish;
  /** Children she has had (in this life). */
  kids: number;
  /** How much they believe in you (0..100). */
  bel: number;
  /** And why: 1 for love, −1 for dread, 0 while they haven't made up their mind. */
  lean: number;
  /** Greeting the hand: seconds left of it, or (below zero) until they would do it again. */
  hail: number;
  /** Indoors, out of sight. */
  in: boolean;
  /** Running to someone they love. */
  rush: number;
  /** The building site they are lending a hand at (0: none), and the wood they are carrying to one. */
  help: number;
  load: number;
  /** Working with a will until then (world seconds): touched by Heal, or having seen lightning. */
  spur: number;
  /** Hurrying ahead of the hand laid on the land: where to, seconds left, and how long they have been stuck. */
  herd?: { x: number; y: number; t: number; w: number };
  /** Called by a knock (to the fire, or out of the door), or frozen with fright: where, and seconds left. `guard`: standing in front of the store. */
  call?: { x: number; y: number; t: number; why: 'fire' | 'door' | 'fear' | 'show' | 'kin' | 'guard'; to?: [number, number] };
  /** One of the Red tribe, out on an errand (sim/raids.ts). */
  trip?: Trip;
  /** Called to prayer by the banner (sim/prayer.ts): their place, what they face, seconds of it left, and seconds spent on the way. */
  vigil?: { x: number; y: number; to: [number, number]; t: number; way: number };
  /** Until when they are too tired to be called to prayer again (world seconds). */
  tired: number;
  /** What they feel close by, looked at once a second, and until when a Spike by their work drives them on (sim/comfort.ts). */
  by?: 'well' | 'spike';
  goad?: number;
  /** Down in the Pit: which, and seconds left. */
  pit?: { at: number; t: number };
}

/** Who builds: you alone; you the workplaces and roads and they their own homes; or they do all of it. */
export const HANDS = ['you', 'both', 'them'] as const;
export type Hands = (typeof HANDS)[number];

/** What a village can want of its god (sim/belief.ts). */
export type WantId = 'food' | 'wood' | 'homes' | 'children' | 'play' | 'pray' | 'mercy';

/** Someone in the hand or the air; `more` when the hand has gathered up several. */
export interface Person {
  k: 'v';
  v: Vill;
  more?: Vill[];
  /** How many were gathered up together, and whether they were only bowled over. */
  lot?: number;
  roll?: true;
}
/** What the god hand is holding. */
export type Held = Person | { k: 'tree'; tree: number; at?: number; more?: Extra[] } | { k: 'rock'; rock: number; at?: number; more?: Extra[] } | { k: 'food' | 'wood' | 'grain'; n: number };
/** Another tree or rock in the same armful: its kind or size, and the tile it came from. */
export interface Extra {
  v: number;
  at: number;
}

export interface Stats {
  strokes: number;
  drops: number;
  throws: number;
  /** Trees and rocks thrown. */
  hurled: number;
  woodIn: number;
  taught: number;
  /** Children born, couples made, lives that ended, old lives begun again, and people Long Life has reached. */
  born: number;
  weds: number;
  died: number;
  again: number;
  blessed: number;
}

/** Where somebody was laid to rest: who, how old they lived to be, their living children, and when (world seconds). */
/** Something you did for (or to) somebody you know (sim/known.ts), and when: beside whom you put them, or the trade you gave them. */
export interface Deed {
  k: 'match' | 'pit' | 'heal' | 'thrown' | 'fed' | 'work' | 'home' | 'carried';
  t: number;
  who?: number;
  role?: RoleId;
}
/** Somebody you know: one of the `first` six, or somebody you have had in your hand, last at `t`. */
export interface Known {
  id: number;
  first?: true;
  t: number;
  did: Deed[];
}

export interface Grave {
  id: number;
  alias?: number;
  x: number;
  y: number;
  t: number;
  sex: 0 | 1;
  age: number;
  kids: number;
  tribe: Tribe;
  /** Their trade, if they had one (older graves don't say). */
  job?: RoleId;
  /** What they felt for you at the end: -1 dread to 1 love (older graves don't say). */
  soul?: number;
  /** What you once did for them, if you knew them. */
  did?: Deed[];
  /** What they asked of you at the end, and how it went. */
  wish?: LastWish;
}

export type WishId = 'sea' | 'tree' | 'kin' | 'creature' | 'dance' | 'supper' | 'peace';
export type WishEnd = 'kept' | 'late' | 'cruel';
/** What you did instead. */
export type WishHarm = 'thrown' | 'struck' | 'pit' | 'wreck' | 'held';
/** One last wish: what, asked when, where they sit and wait, and how it ended. `who`: the child they would like to see. */
export interface Wish {
  k: WishId;
  t: number;
  at: [number, number];
  who?: number;
  got?: WishEnd;
  by?: WishHarm;
}
/** What is remembered of it. `name`: of the child, or of your creature. */
export interface LastWish {
  k: WishId;
  got: WishEnd;
  by?: WishHarm;
  name?: string;
  /** Whether that child was still little. */
  small?: boolean;
}

export interface Zone {
  k: 'wet' | 'dome' | 'flame';
  x: number;
  y: number;
  r: number;
  t: number;
  d: number;
}
/** Something a miracle sent off, that left (fx, fy) at `since` and comes down at (x, y) at `at`. */
export interface Strike {
  k: MiracleId;
  x: number;
  y: number;
  at: number;
  since: number;
  fx: number;
  fy: number;
}

/** Persistent world state. Plain data only, so it serialises cleanly. */
export interface State {
  v: 3;
  seed: number;
  /** Which world this is, for good, and the name the player gave it (src/worlds.ts). */
  wid?: string;
  name?: string;
  /** Seconds since the world began. */
  t: number;
  h: Int8Array;
  tree: Uint8Array;
  flower: Uint8Array;
  rock: Uint8Array;
  /** Tile where the village started (the first Hearth). */
  start: [number, number];
  faith: number;
  food: number;
  wood: number;
  rngState: number;
  /** Next entity id. */
  uid: number;
  homes: Home[];
  structs: Struct[];
  vills: Vill[];
  held: Held | null;
  /** How grown the wheat on each crop tile is, 0 just cut to 1 ripe (sim/fields.ts). */
  grown: Record<number, number>;
  /** Things the hand threw or dropped that are still in the air (physics owns their motion). */
  flying: Held[];
  /** Those down in the Pit (sim/comfort.ts). */
  below: Vill[];
  totem: [number, number] | null;
  /** Highest population reached (unlocks blessings). */
  best: number;
  /** Highest home level reached. */
  maxLv: number;
  popNow: number;
  won: boolean;
  /** Rain clouds: r is how far each reaches (5 when absent, in older saves). */
  rains: { x: number; y: number; t: number; r?: number; d?: number }[];
  /** What miracles have left standing or burning: wet ground, a Shield, flames. `t` seconds are left of `d`. */
  zones: Zone[];
  /** And what is still on its way down, and when it lands. */
  strikes: Strike[];
  /** Until when (world seconds) each tile is burnt, or too wet to grow again by more Water. */
  burnt: Record<number, number>;
  wet: Record<number, number>;
  /** Wheat that a miracle is making shoot up, and when each tile began. */
  ripe: Record<number, number>;
  /** When each miracle is ready again, and how long it was to rest. */
  rest: Partial<Record<MiracleId, [number, number]>>;
  /** Festival seconds left. */
  fest: number;
  cheers: { x: number; y: number; t: number }[];
  stat: Stats;
  hinted: Record<string, 1>;
  /** The god pet (null until chosen). */
  pet: Pet | null;
  /** Pet droppings that fertilise the ground when they fade. */
  poos: { x: number; y: number; t: number }[];
  /** The quest on show (its place in QUESTS), since when, and the ids of all that are done. */
  q: number;
  qAt: number;
  qd: string[];
  /** Quest-chain version `q` refers to (QUEST_VERSION). */
  qv: number;
  /** What kind of god you have been: −1 (mischievous) to 1 (kind). Never a punishment, only a look and small gifts. */
  nature: number;
  /** Kind and cruel deeds of the last while (fading), which of them were done when, and how many steps your nature may still take (sim/nature.ts). */
  good: number;
  bad: number;
  did: Record<string, [number, number]>;
  steps: [number, number];
  /** Which gifts your nature has opened: 0 none, 1 the middle ones, 2 the last ones; below zero for a cruel god. */
  tier: number;
  /** The Red tribe: null until it arrives (new worlds have it from the start). */
  rival: Rival | null;
  // --- families and belief (phase 22)
  /** 0: only a number of people per home (older saves); 2: everyone is a real person with a family, and homes count from the tent for one. */
  fam: number;
  /** Everyone's belief in you added up, how many are at prayer, and how content they are (0..1). Worked out once a second. */
  belief: number;
  praying: number;
  /** How high the prayer banner is pulled: 0 calls nobody, 1 some, 2 as many as can be spared (sim/prayer.ts). */
  call: 0 | 1 | 2;
  mood: number;
  /** What they want (0..1 each), and which of those they are still waiting for. */
  wants: Partial<Record<WantId, number>>;
  asked: Partial<Record<WantId, 1>>;
  /** How frightened they are of you (fades), and how used to each wonder. */
  scare: number;
  stale: Record<string, number>;
  /** When each kind of deed was last seen: a god of many sides is believed in more. */
  deeds: Record<string, number>;
  /** How the land itself feels about you, tile by tile: −100 (dread) to 100 (love). See sim/land.ts. */
  land: Int8Array;
  /** Roads, and who decides what is built where: you, them, or both of you. */
  roads: Road[];
  hands: Hands;
  /** Seconds until the next family comes to live here. */
  newIn: number;
  /** The people you know, twelve at the most (sim/known.ts). */
  known: Known[];
  /** Graves, oldest first, and each tribe's burial ground (chosen when it is first needed). */
  graves: Grave[];
  yard: ([number, number] | null)[];
}

export interface Rival {
  /** Villagers (and homes' people) won over so far. */
  joined: number;
  /** Every Red home and villager has joined us. */
  united: boolean;
  /** Seconds until the Red elder next smooths some land for them. */
  elder: number;
  /** Seconds left of their festival (0 when none), and until the next one. */
  fest: number;
  festIn: number;
  /** What they feel about you, from hatred (-100) to friendship (100), and what they have seen of you lately: how often, and since when (sim/temper.ts). */
  temper: number;
  told: Record<string, [number, number]>;
  /** Seconds until they would send raiders, or friends with baskets, again; and until their elder next goes to talk somebody round. */
  raidIn: number;
  giftIn: number;
  talkIn: number;
  /** Their elder's id (0: nobody yet). */
  speaker: number;
  /** The raid that is under way: how many came, what was in the store when they got there, how many your people will turn away, how many went home fed, and when the next may leave the store. */
  raid: { t: number; n: number; from: number; turned: number; said: boolean; fed?: number; next?: number } | null;
  /** Food the last raid took. */
  took: number;
}

/** Everyone in the hand and in the air. */
export const aloft = (S: State): Vill[] => [...[S.held, ...S.flying].flatMap((o) => (o?.k === 'v' ? [o.v, ...(o.more ?? [])] : [])), ...S.below];

export const season = (t: number): number => Math.floor(t / DAY / 3) % 4;
/** Time of day in [0, 1): 0 is midnight, 0.5 is noon. */
export const tod = (t: number): number => (t / DAY) % 1;
/** 1 at night, 0 in the day, ramps at dawn and dusk (the prototype's nightF). */
export function nightF(t: number): number {
  const d = tod(t);
  return d < 0.2 || d > 0.81 ? 1 : d < 0.3 ? (0.3 - d) / 0.1 : d > 0.71 ? (d - 0.71) / 0.1 : 0;
}
