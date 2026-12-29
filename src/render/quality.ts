/**
 * Quality tiers. Picked automatically (phones get `low`), overridable with ?q=low|medium|high.
 */
import { recall } from '../prefs';

export type Tier = 'low' | 'medium' | 'high';

export interface Quality {
  tier: Tier;
  pixelRatio: number;
  antialias: boolean;
  /** Cascaded shadows, one shadow map that follows the camera, or none. */
  shadows: 'csm' | 'single' | 'none';
  shadowSize: number;
  softShadows: boolean;
  stars: number;
  clouds: number;
  /** Fraction of flower tiles that get drawn. */
  flowers: number;
  /** Trees further than this from the camera use simple crowns with no trunk. */
  trees: number;
  /** Buildings nearer the camera than the first get every straw; past the second, only their shape and colours. */
  straw: [number, number];
  /** How far grass grows round the camera, in tiles (0 = none). */
  grass: number;
  /** Post-processing: glow and colour grading, plus contact shadows on `full`. */
  post: 'none' | 'glow' | 'full';
}

const TIERS: Record<Tier, Omit<Quality, 'tier' | 'pixelRatio'>> = {
  low: { antialias: false, shadows: 'single', shadowSize: 1024, softShadows: false, stars: 2200, clouds: 6, flowers: 0.5, trees: 11, straw: [6, 20], grass: 0, post: 'none' },
  medium: { antialias: true, shadows: 'single', shadowSize: 2048, softShadows: true, stars: 4500, clouds: 10, flowers: 1, trees: 20, straw: [8, 24], grass: 12, post: 'glow' },
  high: { antialias: true, shadows: 'csm', shadowSize: 2048, softShadows: true, stars: 7000, clouds: 12, flowers: 1, trees: 26, straw: [11, 28], grass: 20, post: 'full' },
};

export function detectQuality(): Quality {
  const q = new URLSearchParams(location.search).get('q') ?? recall('hearthvale-detail', 'auto');
  const coarse = matchMedia('(pointer: coarse)').matches;
  const cores = navigator.hardwareConcurrency || 4;
  const tier: Tier = q === 'low' || q === 'medium' || q === 'high' ? q : coarse ? 'low' : cores <= 4 ? 'medium' : 'high';
  const dpr = devicePixelRatio || 1;
  // ?res=0.4 draws fewer pixels with everything else unchanged (the smoke test runs in software GL)
  const res = Number(new URLSearchParams(location.search).get('res')) || 1;
  return { tier, ...TIERS[tier], pixelRatio: Math.min(dpr, tier === 'low' ? 1.75 : 2) * res };
}
