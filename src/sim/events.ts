import type { StructKind } from './defs';
import type { Habit } from './pet';
import type { Held } from './world';

/** Messages from the sim to the outside world (renderer, UI, audio). Drained each frame. */
export type SparkKind = 'heart' | 'spark' | 'leaf' | 'puff' | 'star' | 'note' | 'zzz' | 'bang' | 'splash' | 'faith' | 'chaff';

/** What a miracle does at one place: see sim/miracles.ts, and render/wonders.ts for how each looks. */
export type Strike = 'splash' | 'heal' | 'gust' | 'blaze' | 'bolt' | 'link' | 'crackle' | 'meteor' | 'wood' | 'firework' | 'douse' | 'snuff' | 'fizzle' | 'cheer';

export type SimEvent =
  /** A miracle strikes: how wide, and where it leapt from. */
  | { k: 'strike'; what: Strike; x: number; y: number; r: number; fx?: number; fy?: number }
  | { k: 'terrain'; tiles: number[] }
  /** Trees, flowers or rocks changed on these tiles (without the ground changing). */
  /** `from`: a miracle called new trees up here, and they spring up outwards from this place. */
  | { k: 'flora'; tiles: number[]; from?: [number, number] }
  /** How the land feels about you changed somewhere (sim/land.ts). */
  | { k: 'land' }
  /** A road was laid or taken up. */
  | { k: 'road'; tiles: number[]; still?: boolean }
  /** You broke somebody's home. */
  | { k: 'wreck'; x: number; y: number }
  /** Somebody very old has one last wish, or it has come to an end. */
  | { k: 'wish'; ev: 'asked' | 'kept' | 'late' | 'cruel'; id: number; x: number; y: number }
  | { k: 'season'; season: number }
  /** `big`: news that must be seen, however much else is waiting to be said. */
  /** `who`: it is about somebody you know, and a click on it goes to them. */
  | { k: 'toast'; msg: string; big?: true; who?: number }
  | { k: 'sfx'; id: string }
  | { k: 'spark'; x: number; y: number; kind: SparkKind; n: number }
  /** The pet took a lesson: it will do this more (good) or less. */
  | { k: 'lesson'; habit: Habit; good: boolean; was: number; now: number }
  /** You gave something: a feast to a family (ours or the Red tribe's), wood to a building site, a basket to the pet. */
  | { k: 'gift'; to: 'home' | 'red' | 'site' | 'pet' }
  /** Something in someone's life: a birth, a couple, the last walk of the old, a death, an old life begun again, a family arriving, or the village's thanks. */
  | { k: 'life'; ev: 'born' | 'wed' | 'fading' | 'died' | 'again' | 'arrive' | 'thanks'; id: number; x: number; y: number }
  /** Your nature has opened (or closed) some miracles. */
  | { k: 'gifts'; tier: number; more: boolean }
  /** The prayer banner went to another height (sim/prayer.ts): by your hand, or by the elders of a village that decides for itself. */
  | { k: 'call'; level: 0 | 1 | 2; was: 0 | 1 | 2; elders?: true }
  /** Somebody went into the Pit, or climbed `out` of it. */
  /** Raiders from the Red tribe: the horn as they set out, one of them losing their basket, the last of them leaving with what they have, or friends arriving with baskets. */
  | { k: 'raid'; ev: 'horn' | 'drop' | 'away' | 'gift'; x: number; y: number; n: number }
  /** One of our work buildings is finished. */
  | { k: 'built'; what: StructKind }
  | { k: 'pit'; id: number; x: number; y: number; out: boolean }
  /** A tool unlocked, a quest finished… anything the toolbar should redraw for. */
  | { k: 'ui' }
  /** Something must fly (the monkey flinging a villager, or what the palm sweeps along): physics or an arc takes it. */
  | { k: 'launch'; obj: Held; x: number; z: number; vx: number; vz: number; vy?: number; by?: 'palm' }
  /** The hand on the land: a knock at a door, the Hearth's drum, or people bowled over. */
  | { k: 'hand'; ev: 'knock' | 'drum' | 'tumble'; x: number; y: number }
  /** The last quest is done. */
  | { k: 'win'; pop: number; day: number }
  /**
   * A villager says something (a key in audio/voice-lines.json without its _n, e.g. 'throw'),
   * or the pet makes a sound (e.g. 'sheep_happy', with its growth `stage` for pitch and a synth
   * `fallback` sfx for when there's no clip),
   * at tile position (x, y). `who` is the speaker's villager id (0 for a crowd) for pitch.
   */
  | { k: 'voice'; id: string; x: number; y: number; who: number; stage?: number; fallback?: string };
