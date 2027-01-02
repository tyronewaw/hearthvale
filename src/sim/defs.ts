/** Game definitions ported from the prototype (names, sizes, costs, roles). */
import { BALANCE, RULES } from './balance';

const MI = BALANCE.miracles;

/** Home sizes, from a tent for one (0) to the great lodge (6). A home starts as the first and works its way up (homes.ts). */
export const BN = ['Tiny tent', 'Tepee', 'Small hut', 'Medium hut', 'Large house', 'Longhouse', 'Great lodge'] as const;
/** Most people each size holds (the prototype's 2, 4, 7, 11, 16, 24, made roomier for families, after the tent for one). */
export const BMAX = [1, 3, 6, 9, 13, 18, 24] as const;
/** Open flat fields (of the 5×5 around a home) each size needs. From the small hut up these are the prototype's, so no home in an older save has to shrink. */
export const BTH = [0, 1, 4, 9, 14, 19, 25] as const;
/** The biggest home. */
export const LODGE = BN.length - 1;

export type RoleId = 'settler' | 'farmer' | 'forester' | 'fisher' | 'builder' | 'priest';
export const ROLE_NAME: Record<RoleId, string> = {
  settler: 'villager', farmer: 'farmer', forester: 'forester', fisher: 'fisher', builder: 'builder', priest: 'priest',
};

export type StructKind = 'hearth' | 'farm' | 'lumber' | 'fish' | 'shrine' | 'nursery' | 'pen' | 'well' | 'spike' | 'baths' | 'pit';
export interface StructDef {
  name: string;
  wood: number;
  cap: number;
  role: RoleId;
  desc: string;
  /** Stands on a single tile. */
  small?: true;
  /** Only for a god whose nature has earned it: 1 kind, -1 cruel. */
  side?: 1 | -1;
}
export const STRUCTS: Record<StructKind, StructDef> = {
  hearth: { name: 'Hearth', wood: 0, cap: 4, role: 'builder', desc: 'The village heart and store. Drop villagers here to make builders. Only one.' },
  farm: { name: 'Farm', wood: 10, cap: 4, role: 'farmer', desc: 'Needs a flat 2×2 patch. Farmers work the fields round it for food.' },
  lumber: { name: 'Lumber camp', wood: 6, cap: 3, role: 'forester', desc: 'Needs a flat 2×2 patch. Foresters fell and replant nearby trees for wood.' },
  fish: { name: 'Fishing hut', wood: 8, cap: 3, role: 'fisher', desc: 'Takes 2×2 tiles of dry land right beside the sea or a lake. Fishers bring in food all year.' },
  shrine: { name: 'Shrine', wood: 25, cap: 3, role: 'priest', desc: 'Needs a flat 2×2 patch. Priests and people off work pray here, which gathers prayer power much faster.' },
  nursery: { name: 'Nursery', wood: 14, cap: 0, role: 'settler', desc: 'Needs a flat 2×2 patch. Children play here by day, and couples in homes nearby have more of them. Put a couple down here to start a family.' },
  pen: { name: 'Creature pen', wood: 12, cap: 0, role: 'settler', desc: 'A home for your creature. It sleeps here and rests twice as fast, and its bedding fertilises farms nearby. Only one.' },
  well: { name: 'Well', wood: 8, cap: 0, role: 'settler', small: true, desc: 'One flat tile. People come to drink and talk, and those who live round it grow fond of you. Winter hardly slows the wheat near it.' },
  spike: { name: 'Spike', wood: 8, cap: 0, role: 'settler', small: true, desc: 'One flat tile. Whoever works near it works a quarter faster, and dreads you more every day. Families near it have fewer children.' },
  baths: { name: 'Baths', wood: 30, cap: 0, role: 'settler', side: 1, desc: 'For a kind god. Needs a flat 2×2 patch. People come here after work, and fear, grief and tired knees wash off.' },
  pit: { name: 'Pit', wood: 30, cap: 0, role: 'settler', side: -1, desc: 'For a cruel god. Needs a flat 2×2 patch. Drop a grown-up in for a quarter of all the prayer power you can hold. They climb out again, and their family will not forget it.' },
};
/** Buildings that can only be built once. */
export const UNIQUE: readonly StructKind[] = ['hearth', 'pen'];
/** Bump when the quest chain changes, so saves can map their quest index (see quests.ts). */
export const QUEST_VERSION = 6;
export const STRUCT_KINDS = Object.keys(STRUCTS) as StructKind[];

export type MiracleId = 'water' | 'heal' | 'shield' | 'fire' | 'bolt' | 'verdant' | 'meteor' | 'fest';
export type ToolId = 'hand' | 'raise' | 'lower' | 'build' | 'totem' | 'flat' | 'isle' | MiracleId;

export interface ToolDef {
  id: ToolId;
  name: string;
  /** Prayer power per use. */
  cost: number;
  /** Population needed to unlock. */
  need: number;
  /** Radius shown on the cursor (blessings), before your believers make it reach further (belief.ts). */
  r: number;
  desc: string;
  /** Miracles: how far the thrown one reaches, given only to a kind (1) or a cruel god (−1), and at which tier of their nature. */
  R?: number;
  side?: 1 | -1;
  tier?: 1 | 2;
}

/** The toolbar, in key order 1–0 (blessings unlock with population, as in the prototype). */
/** Every tool there is, in or out of play. */
const EVERY: readonly ToolDef[] = [
  { id: 'hand', name: 'Hand', cost: 0, need: 0, r: 0, desc: 'Click to pick up villagers, trees and rocks; hold to gather an armful. Put villagers on buildings to give them jobs. Press on open ground to lay your hand down.' },
  { id: 'raise', name: 'Raise', cost: 1, need: 0, r: 0, desc: 'Lift the earth a step. Right-click anywhere to lower instead.' },
  { id: 'lower', name: 'Lower', cost: 1, need: 0, r: 0, desc: 'Sink the earth a step. Lower it to the sea to make a lake.' },
  { id: 'build', name: 'Build', cost: 0, need: 0, r: 0, desc: '' },
  { id: 'totem', name: 'Totem', cost: 0, need: 0, r: 0, desc: 'Wanderers head here to look for land. Click the totem again to lift it.' },
  { id: 'flat', name: 'Level', cost: 20, need: 60, r: 2, desc: 'Smooth a 4×4 patch to the height you click. Perfect for fields.' },
  { id: 'isle', name: 'Rise', cost: 40, need: 180, r: 2.2, desc: 'Lift a broad round patch, even straight out of the sea.' },
  { id: 'water', name: 'Water', cost: 0, need: 25, r: MI.water.pourR, R: MI.water.throwR, desc: '<b>Pour:</b> wherever the stream runs, wheat ripens, flowers open and burnt land mends. <b>Throw:</b> a great splash that waters everything at once, and everyone.' },
  { id: 'fest', name: 'Festival', cost: 0, need: 280, r: 1.5, R: 3, desc: '<b>Pour:</b> bunting, dancing, and every family grows twice as fast. <b>Throw:</b> fireworks that bring a crowd running, the Reds too.' },
  { id: 'heal', name: 'Heal', cost: 0, need: 0, r: MI.heal.pourR, R: MI.heal.throwR, side: 1, tier: 1, desc: '<b>Pour:</b> warm light that takes away fright, hurts and sorrow. <b>Throw:</b> a wide ring of it. Those it touches work faster for a minute.' },
  { id: 'fire', name: 'Fire', cost: 0, need: 0, r: 0.8, R: 2, side: -1, tier: 1, desc: '<b>Pour:</b> a wall of flame wherever the hand goes. <b>Throw:</b> a ball that bounces, setting fire each time. It dies against your own homes, and ash feeds the fields.' },
  { id: 'shield', name: 'Shield', cost: 0, need: 0, r: 2, R: MI.shield.gustR, side: 1, tier: 1, desc: '<b>Pour:</b> a dome that grows while you hold, and keeps out winter, fire and storms. <b>Throw:</b> a gust that bowls everybody over and blows fires out.' },
  { id: 'bolt', name: 'Lightning', cost: 0, need: 0, r: 1.5, R: 4, side: -1, tier: 1, desc: '<b>Pour:</b> bolts from the sky, one after another, where the hand is. <b>Throw:</b> a crackling ball that leaps from thing to thing. Whoever sees it works faster for a minute.' },
  { id: 'verdant', name: 'Verdant', cost: 0, need: 0, r: MI.verdant.pourR, R: MI.verdant.throwR, side: 1, tier: 2, desc: '<b>Pour:</b> a green path that mends scorched land. <b>Throw:</b> a whole wood springs up, fully grown.' },
  { id: 'meteor', name: 'Meteor', cost: 0, need: 0, r: 1.6, R: MI.meteor.ring, side: -1, tier: 2, desc: '<b>Pour:</b> three burning stones, close together. <b>Throw:</b> nine of them, over a wide ring. People are thrown clear, and your own homes are spared.' },
];
export const TOOL: Partial<Record<ToolId, ToolDef>> = Object.fromEntries(EVERY.map((t) => [t.id, t]));
/** The tools and blessings that change the shape of the land. */
const SHAPING: readonly string[] = ['raise', 'lower', 'flat', 'isle'];
/** Is this tool, blessing or trick in play? */
export const inPlay = (id: string): boolean => RULES.shaping || !SHAPING.includes(id);
/** The tools the player has, in the order they stand in the bar. */
export const TOOLS: readonly ToolDef[] = EVERY.filter((t) => inPlay(t.id));
export const MIRACLES: readonly MiracleId[] = ['water', 'heal', 'shield', 'fire', 'bolt', 'verdant', 'meteor', 'fest'];
export const isMiracle = (id: string): id is MiracleId => (MIRACLES as readonly string[]).includes(id);
