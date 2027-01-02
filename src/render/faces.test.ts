import { describe, expect, it } from 'vitest';
import { crowned, dress, grace, gait, flock } from './faces';

describe('what people feel shows on them', () => {
  it('doubt, love and dread share a person out between them', () => {
    for (let s = -1; s <= 1.001; s += 0.05) {
      const d = dress(s);
      expect(d.doubt + d.love + d.dread).toBeCloseTo(1, 5);
      for (const k of [d.doubt, d.love, d.dread]) expect(k).toBeGreaterThanOrEqual(0);
      expect(d.love * d.dread).toBe(0);
    }
    expect(dress(0).doubt).toBe(1);
  });
  it('a week of kindness already shows plainly (the robots come to 0.45), and a week of cruelty too', () => {
    expect(dress(0.45).love).toBeGreaterThan(0.85);
    expect(dress(-0.35).dread).toBeGreaterThan(0.75);
  });
  it('crowns come one by one, and nobody puts one on and off as a feeling wavers', () => {
    const many = (s: number) => Array.from({ length: 400 }, (_, id) => crowned(s, id, false)).filter(Boolean).length;
    expect(many(0.2)).toBe(0);
    expect(many(0.38)).toBeGreaterThan(120);
    expect(many(0.38)).toBeLessThan(280);
    expect(many(0.55)).toBe(400);
    const id = Array.from({ length: 50 }, (_, i) => i).find((i) => crowned(0.38, i, false) && !crowned(0.35, i, false))!;
    expect(crowned(0.35, id, true)).toBe(true);
    expect(crowned(0.25, id, true)).toBe(false);
  });
  it('the land is graced only where it is well loved, and never where it is feared', () => {
    expect(grace(-100)).toBe(0);
    expect(grace(25)).toBe(0);
    expect(grace(45)).toBeGreaterThan(0.4);
    expect(grace(70)).toBe(1);
  });
});

describe('how somebody walks', () => {
  const share = (soul: number, how: string) => Array.from({ length: 100 }, (_, i) => gait(soul, i / 100)).filter((g) => g === how).length;
  it('is plain while they doubt you, and glad or stooped for most once they are sure of you', () => {
    expect(share(0, 'walk')).toBe(100);
    expect(share(0.45, 'glad')).toBeGreaterThan(60);
    expect(share(0.95, 'glad')).toBeGreaterThan(75);
    expect(share(-0.4, 'creep')).toBeGreaterThan(60);
    expect(share(0.95, 'creep') + share(-0.95, 'glad')).toBe(0);
  });
  it('is a creep for everybody in the shadow of a Spike, however they feel about you', () => {
    for (const soul of [-0.5, 0, 0.9]) for (let i = 0; i < 10; i++) expect(gait(soul, i / 10, true)).toBe('creep');
  });
});

describe('the birds over a village', () => {
  it('are doves where it loves you, crows where it dreads you, and none where it makes up its mind', () => {
    expect(flock(0)).toBe(0);
    expect(flock(20)).toBe(0);
    expect(flock(-20)).toBe(0);
    expect(flock(45)).toBeGreaterThan(0.3);
    expect(flock(90)).toBe(1);
    expect(flock(-90)).toBe(-1);
  });
});
