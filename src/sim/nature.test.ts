import { describe, expect, it } from 'vitest';
import { lately, nudgeNature, stepTier } from './nature';
import { deserialize, serialize } from './save';
import { DAY, type State } from './world';
import { emptyState } from './worldgen';

/** Play `minutes` of deeds of the given kinds by turns, one every `every` seconds, all to one side. */
function live(S: State, minutes: number, kinds: string[], side: 1 | -1, every = 20): number {
  const end = S.t + minutes * 60;
  for (let i = 0; S.t < end; i++) {
    nudgeNature(S, kinds[i % kinds.length]!, side);
    S.t += every;
    stepTier(S);
  }
  return S.nature;
}
const KIND = ['gift', 'water', 'heal', 'fest', 'shield', 'feed'], CRUEL = ['fire', 'throw', 'bolt', 'drown', 'fright', 'wreck'];

describe('becoming a kind or a cruel god', () => {
  it('takes ages: half an hour or so for the first gifts, more than an hour for the last', () => {
    const S = emptyState(1);
    live(S, 8, KIND, 1);
    expect(S.nature).toBeLessThan(0.4);
    live(S, 32, KIND, 1);
    expect(S.nature).toBeGreaterThan(0.4);
    expect(S.nature).toBeLessThan(0.85);
    live(S, 60, KIND, 1);
    expect(S.nature).toBeGreaterThan(0.85);
    expect(S.nature).toBeLessThanOrEqual(1);
  });

  it('takes longer to go the other way', () => {
    const out = emptyState(1), back = emptyState(1);
    live(out, 40, CRUEL, -1);
    live(back, 40, CRUEL, -1);
    const far = back.nature;
    expect(far).toBeLessThan(-0.35);
    const there = 40 * 60;
    live(back, 40, KIND, 1);
    expect(back.nature).toBeLessThan(0); // forty minutes out, and forty minutes back isn't enough
    void there;
  });

  it('one trick over and over hardly moves it', () => {
    const S = emptyState(1), T = emptyState(1);
    live(S, 20, ['gift'], 1, 2);
    live(T, 20, KIND, 1, 20);
    expect(S.nature).toBeLessThan(T.nature * 0.6);
  });

  it('a busy minute counts for no more than two steps', () => {
    const S = emptyState(1);
    for (let i = 0; i < 40; i++) nudgeNature(S, 'deed' + i, 1);
    expect(S.nature).toBeCloseTo(0.02);
  });

  it('a gift poured out in pieces is the one gift', () => {
    const S = emptyState(1);
    for (let i = 0; i < 10; i++) nudgeNature(S, 'gift', 1, 0.1);
    expect(S.nature).toBeCloseTo(0.01);
  });

  it('knows how you have been lately, much sooner than what you are', () => {
    const S = emptyState(1);
    live(S, 4, CRUEL, -1);
    expect(lately(S)).toBeLessThan(-0.5);
    expect(S.nature).toBeGreaterThan(-0.2);
    expect(lately(emptyState(1))).toBe(0);
  });
});

describe('the gifts of a god far enough gone', () => {
  it('open at a point, and close only a good way back from it', () => {
    const S = emptyState(1);
    S.nature = 0.39;
    expect(stepTier(S)).toBe(0);
    S.nature = 0.4;
    expect(stepTier(S)).toBe(1);
    S.nature = 0.3;
    expect(stepTier(S)).toBe(1);
    S.nature = 0.24;
    expect(stepTier(S)).toBe(0);
    S.nature = -0.85;
    expect(stepTier(S)).toBe(-2);
    S.nature = -0.7;
    expect(stepTier(S)).toBe(-2);
    S.nature = -0.6;
    expect(stepTier(S)).toBe(-1);
    S.nature = 0.5;
    expect(stepTier(S)).toBe(1);
  });
  it('a save keeps them; one from before starts just short of the first', () => {
    const S = emptyState(1);
    S.nature = 0.3;
    S.tier = 1;
    S.t = DAY;
    expect(deserialize(serialize(S))!.tier).toBe(1);
    const old = JSON.parse(serialize(S));
    old.nature = -0.95;
    for (const k of ['tier', 'good', 'bad', 'did', 'steps']) delete old[k];
    const T = deserialize(JSON.stringify(old))!;
    expect(T.nature).toBeCloseTo(-0.39);
    expect(T.tier).toBe(0);
    expect(lately(T)).toBeLessThan(-0.3);
  });
});
