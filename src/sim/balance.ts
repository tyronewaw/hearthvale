/** Rules that can be switched. `death`: old people die (as in Black & White 2); off, they begin again as a baby in the family. */
export const RULES = { death: true };

/**
 * Tunable numbers in one place. Values marked "proto" are the 2D prototype's; values
 * marked "×N" are scaled for the 128×128 planet (four times the prototype's 64×64 area).
 */
export const BALANCE = {
  /** Seconds between tree-spread rounds (proto). */
  treeSpreadEvery: 3,
  /** Random tiles sampled per round (proto 5, ×4). */
  treeSpreadSamples: 20,
  /** Chance a sampled tree seeds a neighbour (proto). */
  treeSpreadChance: 0.4,

  /** Prayer power per second: a trickle, and more for every full believer (the prototype gave 0.025 per villager). */
  faithBase: 0.15,
  faithPerBelief: 0.042,
  /** Food per second: base + per home − eaten per villager (proto). */
  foodBase: 0.1,
  foodPerHome: 0.002,
  foodEatPerPop: 0.006,
  /** Food that counts as fully fed for home growth (proto). */
  foodFull: 60,
  /**
   * Growth never drops below this share when the store is empty. The prototype stopped
   * growth outright at 0 food; the cosy rule is that hunger only slows growth.
   */
  hungerFloor: 0.25,
  /** Per worker per second (proto). */
  farmerFood: 0.11,
  farmSeason: [0.8, 1.1, 1.4, 0.35],
  fisherFood: 0.13,
  priestFaith: 0.25,

  /** Working a home up to the next size, from each of the first six: people there who make them want the room, and seconds of work for one pair of hands. */
  homeNeeds: [1, 2, 3, 5, 8, 12],
  homeWork: [16, 36, 60, 90, 130, 180],
  /** What each further pair of hands (up to six) adds, and what a builder with no other site to go to is worth. */
  homeHands: 0.3,
  homeBuilder: 1.5,
  /** Home growth per second: (base + perLevel·lv, counted from the tepee) · trees · season · hunger (proto). */
  growBase: 0.01,
  growPerLevel: 0.009,
  growSeason: [1.25, 1.1, 1, 0.7],
  rainGrowth: 2.5,
  cheerGrowth: 1.5,
  festGrowth: 2,
  /** Most wandering settlers at once (proto 80, ×2: more land, but each one is drawn). */
  maxSettlers: 160,
  /** Seconds for a site to finish by itself, and per builder-second (proto). */
  selfBuild: 70,
  builderBuild: 14,
  /** Pet growth: xp for young and grand (proto). */
  petYoung: 40,
  petGrand: 160,
  /** Seconds after an action that a stroke or scold still teaches it (proto). */
  teachWindow: 20,
  /** Seconds a sheep's fertiliser doubles a farm (proto). */
  fertSeconds: 45,
  /** The pet pen: energy recovers this many times faster asleep in it, love grows per second, and waking fertilises farms within this many tiles. */
  penRest: 2,
  penLove: 0.25,
  penFertR: 6,
  /** Seconds between the pet's tricks (proto). */
  trickCooldown: 110,
  /** A pet's Build trick adds this much progress to a building site (×1.4 when grand). */
  petBuild: 0.25,
  /** Seconds a creature stands about between one thing and the next (least, most), and how fast a sleep restores it (proto 2.4 a second, and no rests). */
  petCalm: [7, 18],
  petSleep: 1.4,
  /** Seconds a creature laughs about its mischief (time to catch it in the act), and takes to get to its feet after a sleep. */
  petGloat: 1.8,
  petRise: [0.95, 1.1, 1.8],
  /** The Red tribe (phase 10): they settle within rivalRange of their Hearth, at least rivalMinDist from our start. */
  rivalRange: 14,
  rivalMinDist: 40,
  /** They stop growing at this many people, keep at most this many wanderers, and grow at this rate (they never go hungry). */
  rivalMax: 160,
  /** They have no more children while this share of rivalMax are under 48: it settles between about 165 and 235 of them. */
  rivalYoung: 0.6,
  rivalSettlers: 24,
  rivalGrowth: 0.85,
  /** Seconds between their elder smoothing a patch of land for them. */
  rivalElderEvery: 40,
  /**
   * Winning a Red home over (0..100 belief), per second: each of our homes within belNear tiles
   * adds belHome × (level + 1) × closeness, each of our Shrines belShrine, a festival belFest;
   * they lose belDecay, and belCore more within 6 tiles of their own Hearth.
   */
  belNear: 12,
  belHome: 0.05,
  belShrine: 0.2,
  belFest: 0.6,
  belDecay: 0.1,
  belCore: 0.15,
  /** One-off belief: a blessing within its radius + 4, the pet dancing, playing or casting nearby, or its mischief (negative). */
  impressBless: 15,
  impressPet: 6,
  /** Chance per second that a Red wanderer inside our land joins us. */
  rivalWanderJoin: 0.02,
  /**
   * Red festivals (phase 11): about every rivalFestEvery seconds (±20%) they celebrate for
   * rivalFestSeconds. Their homes grow ×rivalFestGrowth, and blessings, festivals and the pet
   * impress them ×rivalFestJoy meanwhile.
   */
  rivalFestEvery: 300,
  rivalFestSeconds: 35,
  rivalFestGrowth: 1.5,
  rivalFestJoy: 2,
  /** At this many people the Red elder builds a shrine; Red homes within rivalShrineR of it lose belRedShrine belief a second more. */
  rivalShrinePop: 40,
  rivalShrineR: 8,
  belRedShrine: 0.12,
  /** Blessing durations (proto). */
  rainSeconds: 25,
  festSeconds: 40,

  /**
   * The final quest's population (proto 500, ×2). The balance probe (npm run balance) reaches
   * 500 around day 11 and 1000 around day 14 on the 128² planet with a diligent player.
   */
  goal: 1000,
  /**
   * Building sites: how much wood one person carries, how many neighbours lend a hand at each, from how far, and their
   * share of a builder's speed; how many homes may stand empty; and every how many of their turns the village lays a road.
   */
  build: { carry: 5, helpers: 2, helpFrom: 18, helper: 0.5, empties: 8, moveTo: 30, roadEvery: 5, elders: 6, evict: 6 },
  /** A home by a road grows as if it had this many more open fields. */
  roadFields: 4,
  // --- the hand's gifts, and what kind of god you are (new in phase 20)
  /** Most food or wood the hand scoops from the store at once. */
  scoop: 20,
  /**
   * Gathering with the hand. Pairs run from a handful of followers to `full` of them (see handPower).
   * `most` is the armful, `every` the seconds between one thing and the next, `regrow` how long cut wheat
   * takes to ripen, `grainFood` the food in a tile of it, `pour` how much leaves the hand at a time.
   */
  gather: {
    full: 1000, radius: [1.4, 4.6], every: [0.11, 0.03],
    most: { tree: [6, 24], rock: [4, 16], grain: [8, 48], food: [40, 200], wood: [40, 200] },
    scoop: 10, regrow: 120, grainFood: 2, pour: { grain: 1, food: 10, wood: 10 },
  },
  /** Progress a handful of wood or a dropped tree gives a building site, per wood. */
  woodBuild: 0.025,
  /** Villagers a home gains per food dropped on it. */
  foodGrow: 0.1,
  /** Belief a Red home gains per food given. */
  foodBelief: 0.7,
  /** How far one act moves your nature: gifts and blessings, or throws and scolding. */
  natureKind: 0.03,
  natureCheeky: 0.035,
  /** At its fullest, kindness impresses the Red tribe this much more, and mischief hurries builders this much. */
  kindImpress: 0.3,
  cheekyBuild: 0.4,
  // --- village life (new in phase 20): people off work visit the Hearth from this far, for so long; festivals draw them from further
  // --- life and families (phase 22, after Black & White 2)
  /** Seconds in a year of childhood: grown at 16, just over a day and a half. */
  year: 15,
  /** Seconds in a year after that: old at 60, and their life ends at about 80, some thirty minutes after it began. */
  grownYear: 30,
  /** Seconds from the first sign of a baby to its birth, and of courting. */
  carrySeconds: 24,
  /** Most children one couple has; a match made by the hand allows two more. */
  mostKids: 6,
  courtSeconds: 14,
  /** How far apart people can fall in love (tiles). */
  courtRange: 26,
  /** A match made by the hand: how long the couple hope for a child, and how much faster their home grows meanwhile. */
  keenSeconds: 150,
  keenGrowth: 0.8,
  /** How long the last walk of the very old may take, and how long they rest there before the end. */
  endSeconds: 40,
  farewell: 9,
  /** How long the family mourn, and from how far they come (tiles). */
  griefSeconds: 32,
  griefRange: 26,
  /** The burial ground lies this far from the Hearth; graves are kept this long (seconds), and at most this many. */
  yardNear: 7,
  yardFar: 16,
  graveSeconds: 1500,
  mostGraves: 48,
  /** Seconds between families arriving from over the sea, for a god who is half believed in. */
  newcomersEvery: 150,
  /** A Nursery: homes this near it grow this much faster, and it has room for this many children. */
  nurseryR: 9,
  nurseryGrowth: 1.35,
  nurseryKids: 40,
  /** Carried further than this from home (tiles), someone settles where you put them down, and their partner follows. */
  moveFar: 10,
  // --- belief and prayer power (phase 22)
  /** Belief (0..100) of the first people, and of newcomers. */
  belStart: 45,
  belNew: 35,
  /** Below this they aren't sure about you, and neither they nor their land show any feeling. */
  doubt: 35,
  /** Belief lost or regained a second towards how they feel day to day, and gained a second at prayer. */
  belFade: 0.06,
  prayBelief: 0.5,
  /** Belief gained by each wonder in everyone who sees it (belief already held takes its share off). */
  awe: { bless: 20, fest: 24, gift: 14, pet: 8, trick: 12, hand: 9, fright: 14, site: 6 },
  /** The same wonder again impresses 1 / (1 + times × this) as much; each time is forgotten after this many seconds. */
  staleness: 0.55,
  staleSeconds: 80,
  /** How firmly people are for or against you: a deed of this strength moves them halfway towards love or dread. */
  leanSwing: 40,
  /** Belief built on dread fades this much faster. */
  dreadFade: 1.5,
  /** Every different kind of deed seen in the last `seconds` holds everyone's belief this much higher, up to `most`. */
  variety: { each: 3, most: 15, seconds: 420 },
  /** Belief lost by someone thrown and those who see it, and by a family whose home you break and those who see that. */
  harm: { thrown: 15, thrownR: 5, thrownSee: 5, wreck: 30, wreckR: 8, wreckSee: 10 },
  /** What the land shows of it (sim/land.ts): points a second it moves, a deed's mark, and how long that takes to lose a point. */
  land: { grow: 1, mark: 30, fade: 10 },
  /** People stop and greet the hand from this near, for so long (longer to bow to the ground), and then not again for a while. */
  hail: { near: 2.6, seconds: 2.2, bow: 4.2, every: 20 },
  /** Belief everyone gains when something they wanted is put right. */
  thanks: 14,
  /** Prayer power a second from each person at prayer (a priest gives priestFaith). */
  prayFaith: 0.1,
  /** How much prayer power can gather: with no believers, and for each one. */
  powerBase: 90,
  powerPerBelief: 1.25,
  /** Miracles reach up to this much further and last that much longer, once this many fully believe. */
  might: 0.6,
  mightFull: 500,
  /** Fright from a throw, and how fast it fades. */
  scareThrow: 0.14,
  scareBoulder: 0.03,
  /** How far breaking a home, or hurling a miracle at people, moves your nature. */
  natureWreck: 0.1,
  natureHurl: 0.02,
  /** Rain sent by a god with a nature below this is a storm, and frightens people. */
  stormBelow: -0.35,
  scareFade: 0.006,
  /** People each Shrine can serve before they want another. */
  shrineFlock: 140,
  visitRange: 16,
  visitChance: 0.16,
  /** In a village bigger than this the fire is crowded, and people come to it by turns. */
  visitFull: 260,
  visitSeconds: 16,
  festRange: 26,
  /** About how many can dance round the fire. In a big village the rest dance outside their own doors. */
  festFire: 110,
} as const;
