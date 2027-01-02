import { hash2 } from '../sim/rng';

/**
 * Faces of belief: what somebody feels about their god shows on them, and how well a place loves its god shows there.
 * Eight days of kindness bring people and land to about 0.45, so most of it has to be there by then.
 */

const ease = (x: number, from: number, to: number): number => {
  const u = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return u * u * (3 - 2 * u);
};

/** How far a person goes in the old bleached cloth of somebody who doubts, the bright clean cloth of love, or in the soot of dread (shares of 1). `soul` is `feeling(v)`. */
export function dress(soul: number): { doubt: number; love: number; dread: number } {
  const love = ease(soul, 0.15, 0.48), dread = ease(-soul, 0.1, 0.4);
  return { doubt: 1 - love - dread, love, dread };
}

/** Whether they wear a crown of flowers: each at a love of their own, and once it is on it stays through a little wavering. */
export function crowned(soul: number, id: number, was: boolean): boolean {
  return soul > 0.26 + 0.24 * ((hash2(id, 83) % 1000) / 1000) - (was ? 0.06 : 0);
}

/**
 * How they walk when nothing is in their hands: `share` (0 to 1) is their own, so a crowd never changes all at once, and a few always
 * walk plainly. In the `shadow` of a Spike nobody does.
 */
export function gait(soul: number, share: number, shadow = false): 'walk' | 'glad' | 'creep' {
  if (shadow) return 'creep';
  const { love, dread } = dress(soul);
  return share > 0.85 ? 'walk' : love > 0.3 + 0.6 * share ? 'glad' : dread > 0.3 + 0.6 * share ? 'creep' : 'walk';
}

/** How near to heaven a place has come, 0 to 1, from how its people feel (`S.land`, −100 to 100). The same sum is in `GRACE_GLSL`. */
export const grace = (land: number): number => ease(land, GRACE[0] * 100, GRACE[1] * 100);
const GRACE = [0.28, 0.62] as const;
export const GRACE_GLSL = `float gGrace(float soul) { return smoothstep(${GRACE[0].toFixed(2)}, ${GRACE[1].toFixed(2)}, soul); }`;

/** The birds that circle over a village: how big a flock, of white doves (up to 1) or of crows (down to −1). */
export const flock = (land: number): number => (land > 0 ? grace(land) : -ease(-land, 30, 70) || 0);

/** How one of the Red tribe meets your hand when it comes close: by what the tribe makes of you, and a share (0 to 1) that is their own for a while. `back`: they turn away. */
export function redGreets(feel: 'hate' | 'angry' | 'wary' | 'friend', turn: number, kid: boolean): { clip: 'fist' | 'hips' | 'awe' | 'wave' | 'cheer' | 'cower' | 'idle'; back?: true } {
  if (feel === 'friend') return { clip: turn < 0.5 ? 'wave' : turn < 0.7 ? 'cheer' : 'awe' };
  if (feel === 'wary') return { clip: kid || turn > 0.35 ? 'awe' : 'hips' };
  if (kid) return turn < 0.6 ? { clip: 'cower' } : { clip: 'idle', back: true };
  const cross = feel === 'hate' ? 0.6 : 0.3;
  return turn < cross ? { clip: 'fist' } : turn < cross + 0.25 ? { clip: 'hips' } : { clip: 'idle', back: true };
}
