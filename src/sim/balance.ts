/**
 * Rules that can be switched.
 * `death`: old people die (as in Black & White 2); off, they begin again as a baby in the family.
 * `shaping`: the land can be reshaped (the Raise, Lower, Level and Rise tools, and the tricks a pet learns from them). Off since
 * worlds have plains to build on; everything behind it is kept, and still tested.
 */
export const RULES = { death: true, shaping: false };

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
  /**
   * The fields (sim/fields.ts): seconds for a tile of wheat to ripen with four farmers hoeing (times `farmSeason`), and the share of
   * that speed it grows at with nobody there; how grown a new field is; seconds to cut a tile; the
   * sheaves a farmer carries at once, and how far off the Hearth's store may be before they keep it at the farm; seconds to shoot up.
   * `plenty` is the food that keeps everybody fed (so much, and so much a head): under it fewer children are born, and at nothing
   * none are, as in the prototype, unless hardly any are left: then `few` times as many as in a fed village, while under `young` of us are children.
   * So a hungry village waits, but never dies out. Nobody ever starves.
   */
  farm: { ripen: 100, own: 0.4, start: [0.1, 0.6], reap: 5, load: 4, haul: 16, shoot: 1.4, plenty: [18, 0.3], few: 0.35, young: 0.075 },
  // Hunger, which is only ever seen, never died of: it begins once the store is so far below plenty (0 full, 1 empty), then
  // up to so many of us carry empty baskets, `crowd` of them waiting round the food pile. A gift to a house feeds it `fed` seconds.
  hunger: { from: 0.55, most: 0.8, crowd: 26, fed: 150 },
  farmSeason: [0.8, 1.1, 1.4, 0.35],
  /** Per fisher per second (proto). */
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
  /**
   * Growing up: how grown a creature must be to be young, then grand; how much it grows a second just by living, and how much
   * more a second your care can add. Care is banked up to `petCareMost`, so no fuss or feast hurries it: about two hours
   * looked after, four left alone.
   */
  petYoung: 40,
  petGrand: 160,
  petAge: 1 / 90,
  petCare: 1 / 90,
  petCareMost: 6,
  /**
   * What its bringing up makes of its body (raise.ts). `size`: how big it is at the start and end of each age, the last ending
   * when it is `full` times as grown as a grand one. A meal of 50 adds up to `meal` fat, by how much more than `enough` it had
   * already; under `hungry` it wastes away in `starve` seconds, and fills out again in `fill`. Fat burns off in `burn` seconds,
   * `busy` times as fast on its feet. Work makes it strong and rest soft, over about `train` and `rest` seconds.
   */
  raise: {
    size: [[1, 1.6], [1.45, 2.35], [2.6, 3.2]],
    full: 2,
    enough: 45, meal: 0.16, hungry: 20, starve: 900, fill: 420, burn: 2000, busy: 3,
    train: 600, rest: 2100,
  },
  /** A pat (a click, not a rub) counts for this much of a stroke. Under half a stroke is friendly, but teaches nothing. */
  petPat: 0.25,
  /** It takes no more food when it is this full. */
  petFull: 90,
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
  /** The Reds tire of a wonder too: the same one again counts 1 / (1 + times × this), and a time is forgotten after this many seconds. */
  redStale: 1,
  redForget: 150,
  /** Those a cruel miracle strikes think this much less of you; those who watch it within `dreadSee` tiles more are won over by dread, a little. */
  dreadHurt: 20,
  dreadAwe: 11,
  dreadSee: 10,
  /** Seconds they go on talking about being hurt. */
  dreadTalk: 150,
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
  /**
   * The Red tribe as rivals (sim/temper.ts, sim/raids.ts). A reason carries a Red home only to `cap` of 100 (our homes nearby to `capNear`);
   * all they are won by is × (1 + temper / sway). Temper rests at `rest`, drifts back `drift` a minute, and below or above the others is hatred,
   * anger or friendship. Deeds count half as much each time again within a day. The elder goes to a home above `from` every so many seconds, and
   * `takes` belief a second for as long as they `talk`. Raiders come from this day, to this many people and this much food, every `gap` days,
   * `men` at least and at most, and take a `share` of the store, `each` no more than so much. Friends bring `each` every `gap` days.
   */
  rivals: {
    cap: 30, capNear: 45, sway: 200,
    temper: { rest: -5, envy: 20, full: 150, drift: 2, hate: -60, cross: -32, angry: -10, friend: 30 },
    deeds: { food: 5, heal: 6, wonder: 3, fest: 5, pet: 2, spared: 4, fed: 6, blast: -10, thrown: -6, taken: -6, dread: -5, mischief: -3, won: -1 },
    elder: { every: 45, from: 45, talk: 15, takes: 1, pace: 0.95 },
    raid: { day: 4, people: 40, food: 30, gap: [1.5, 3], men: [3, 8], per: 15, menPer: 400, part: 0.2, share: 0.33, each: 10, eachPer: 50, eachMost: 30, fill: 4, pace: 1.25, run: 1.9, sail: 0.9, see: 9, stand: 8, creature: 3, apart: 0.7, dusk: 0.92 },
    envoys: { gap: 2, men: 3, each: 8, stay: 14, people: 12 },
  },
  /**
   * Miracles (sim/miracles.ts). `share` of the most power you can hold for the whole of one, `pour` seconds to pour it all out, of which
   * `least` is paid at once; seconds it must `rest`; and `spur`, how long those it touched work `will` times as fast.
   * Radii in tiles, before your believers make them reach further.
   */
  miracles: {
    pour: 6, least: 0.1, rest: 45, spur: 60, will: 1.25,
    water: { share: 0.06, least: 20, pourR: 1.15, throwR: 4.5, seconds: 25, dry: 60 },
    heal: { share: 0.15, pourR: 2.3, throwR: 7 },
    shield: { share: 0.25, most: 7, seconds: 90, gustR: 6 },
    fire: { share: 0.15, wall: 14, bounces: 4, most: 60 },
    bolt: { share: 0.25, bolts: 6, jump: 4, links: 7 },
    verdant: { share: 0.4, pourR: 1.8, throwR: 6 },
    meteor: { share: 0.4, pour: 3, throw: 9, ring: 6 },
    fest: { share: 0.2, least: 60 },
  },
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
  /** The share of food or wood that washes ashore when it is put down in the sea. */
  seaKeeps: 0.5,
  /**
   * Gathering with the hand. Pairs run from the first believers to a village full of them (see handPower).
   * `most` is the armful, `every` the seconds between one thing and the next, `grainFood` the food in a tile of wheat, `pour` how much leaves the hand at a time.
   */
  gather: {
    radius: [1.4, 4.6], every: [0.11, 0.03],
    most: { tree: [6, 24], rock: [4, 16], grain: [8, 48], food: [40, 200], wood: [40, 200] },
    scoop: 10, grainFood: 4, pour: { grain: 1, food: 10, wood: 10 },
  },
  /** An armful of people: this many and one more for every `people` of the root of your belief, up to the last. Seconds between one and the next. */
  crowd: { least: 3, people: 2.5, most: 12, every: 0.17 },
  /**
   * The hand laid flat on the land (tiles, seconds, tiles a second). Below `rest` it only lies there; then it herds, and past
   * `tumble` it bowls people over. They hear it coming `warn` seconds off and make for a place `ahead` of it.
   */
  palm: {
    r: [0.8, 1.6], perDist: 0.09, farthest: 30, rest: 1.2, tumble: 6, warn: 0.35, ahead: 1.5, pace: 1.4, run: 2.6, push: 4, herd: 1.5, stuck: 1.5,
    launch: [0.35, 5], most: 8, safe: 2, fright: 0.07, rocks: 6, arm: 0.45,
  },
  /** Knocking: how soon the first of a family is at the door and how long between them, how long they stands outside and how many of them come; and at the Hearth, from how far, how many, for how long, and how soon again. */
  knock: { first: 0.35, each: 0.34, out: 6, family: 9, seen: 3, wake: 0.03, hear: 16, ring: 40, stay: 20, rest: 45 },
  /** Beyond the border the grip lasts `seconds`, wearing off faster every `far` tiles out; it comes back `back` times as fast, and must be this strong to reach out `again`. */
  reach: { seconds: 12, far: 8, back: 2, again: 0.25 },
  /** Progress a handful of wood or a dropped tree gives a building site, per wood. */
  woodBuild: 0.025,
  /** Villagers a home gains per food dropped on it. */
  foodGrow: 0.1,
  /** Belief a Red home gains per food given. */
  foodBelief: 0.7,
  /**
   * How a god turns kind or cruel (sim/nature.ts): one `step` every so many seconds at most, `saved` up to so many; back towards the
   * middle each is worth `back` as much; the same deed counts once in `same` seconds; nobody gets further than `ahead` of how they have
   * been over the last `window` seconds (`shy`: deeds it takes to be known for anything). `tier`: where the middle and the last gifts
   * open, and how far back they close. `old`: the furthest an older save may begin.
   */
  nature: { step: 0.01, every: 45, saved: 2, back: 0.67, same: 120, ahead: 0.15, window: 1200, shy: 3, tier: [[0.4, 0.25], [0.85, 0.65]], old: 0.39 },
  /**
   * What grows round our Hearth by itself (`bloom` in nature.ts): the nature it begins and is finished at, how near people come to a kind god's
   * water and how far they keep from a cruel one's glass, and how long they stay (all beside a plain Hearth).
   */
  hearth: { from: 0.08, to: 0.9, near: 0.92, far: 1.3, stay: 1.25, flee: 0.6 },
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
  awe: { bless: 20, fest: 24, gift: 14, pet: 8, trick: 12, hand: 9, fright: 14, site: 6, knock: 3 },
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
  /**
   * Buildings that comfort or frighten (sim/comfort.ts). Whoever is within `near` tiles of a Well or a Spike goes `pull` of the way
   * towards `to` every second (-1 dread, 1 love; faster in the Baths), and their belief rests `rest` higher.
   * Wheat within `farm` of a Well grows at least this well in `winter`. Within `work` of a Spike people work `will` times as fast, and
   * have `births` times as many children. Baths: seats on their `rim`, so far `round` from the front, and `deep` in the water (round, and from the middle); each second there `mend`s so many of tiredness and grief.
   * The Pit: the share of all the `power` you can hold that one person brings, seconds they are `down`, and it must `rest`; belief lost by
   * their `family` and by those who have `seen` it; and how long they work with a will afterwards.
   */
  comfort: {
    near: 7, pull: 0.005, rest: 6,
    well: { to: 0.6, farm: 6, winter: 0.8, visit: 10 },
    spike: { to: -0.7, work: 6, will: 1.25, births: 0.7 },
    baths: { to: 0.9, pull: 0.025, mend: 3, rim: 0.78, round: [-1.52, -1.0, -0.5, 0.5, 1.0, 1.52], deep: [[0.05, 0.40], [-1.15, 0.36], [1.25, 0.34], [3.0, 0.38]] as const, visit: 0.32, stay: 2.2 },
    pit: { power: 0.25, down: 40, rest: 180, family: 20, seen: 6, seenR: 8, spur: 120 },
  },
  /** What the land shows of it (sim/land.ts): points a second it moves, a deed's mark, and how long that takes to lose a point. */
  land: { grow: 1, mark: 30, fade: 10 },
  /** People stop and greet the hand from this near, for so long (longer to bow to the ground), and then not again for a while. */
  hail: { near: 2.6, seconds: 2.2, bow: 4.2, every: 20 },
  /** People you know: the first family, and how many you have met last. They greet you from further off, and again sooner. */
  known: { first: 6, met: 6, near: 4, every: 7, greet: 7.5 },
  /**
   * One last wish: how long before the end it is asked (seconds), and the least that must be left. How near is near enough (tiles) to the sea, for
   * a tree by the door, a child and the creature, and how far off a thing must be to be worth asking for. What keeping it, or the opposite, does
   * to the person and to their family.
   */
  wish: { before: 200, room: 60, sea: 3.2, tree: 2.7, kin: 2, sit: 45, creature: 2.4, far: 6, seek: 46, love: 40, family: 14, dread: 14, late: 4 },
  /** Belief everyone gains when something they wanted is put right. */
  thanks: 14,
  /** Prayer power a second from each person at prayer (a priest gives priestFaith). */
  prayFaith: 0.1,
  /**
   * Prayer as a choice (sim/prayer.ts). Through the day only the first `trickle` believers give power by themselves; more has to be
   * prayed for. The banner's three heights call these `shares` of those who can come. They tire after `tire` seconds on their knees
   * and must rest for `rest`. Each hears it within `hear` tiles of the fire or a Shrine. Being called makes nobody believe much more
   * (`belief` a second). Elders who decide for themselves raise it below, and lower it above, these parts of a full bar (`elders`),
   * and leave it alone for `yours` seconds after you have pulled it.
   */
  prayer: { trickle: 55, shares: [0, 0.25, 0.5], tire: 60, rest: 120, hear: 34, rows: 14, belief: 0.1, elders: [0.34, 0.85], yours: 120 },
  /** How much prayer power can gather: with no believers, and for each one. */
  powerBase: 90,
  powerPerBelief: 1.25,
  /** Miracles reach up to this much further and last that much longer, once this many fully believe. */
  might: 0.6,
  mightFull: 500,
  /** Fright from a throw, and how fast it fades. */
  scareThrow: 0.14,
  scareBoulder: 0.03,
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
