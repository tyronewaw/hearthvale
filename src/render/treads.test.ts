import { describe, expect, it } from 'vitest';
import { bloomAt, FLOWER_LIFE, leaves, Treads } from './treads';

const anywhere = () => true;
const walk = (T: Treads, steps: number, from = 0, size = 1.5, on: (x: number, z: number) => boolean = anywhere) => {
  for (let i = 0; i < steps; i++) {
    T.wilt(from + i * 0.5);
    T.plant(10 + i * 0.6, 20, size, from + i * 0.5, on);
  }
};

describe('what a creature leaves where it treads', () => {
  it('is flowers for a kind one, scorched grass for a cruel one, and nothing for one that is neither', () => {
    expect(leaves(0.7)).toBe('flowers');
    expect(leaves(-0.5)).toBe('scorch');
    expect([0, 0.5, -0.3].map(leaves)).toEqual(['', '', '']);
  });

  it('comes up after the foot has gone, stands, and is gone half a minute later', () => {
    expect(bloomAt(0)).toBe(0);
    expect(bloomAt(2)).toBeCloseTo(1, 1);
    expect(bloomAt(FLOWER_LIFE / 2)).toBe(1);
    expect(bloomAt(FLOWER_LIFE)).toBe(0);
    expect(FLOWER_LIFE).toBe(30);
    // never in a jump you could see (a tenth of a second at a time)
    for (let t = 0; t < FLOWER_LIFE; t += 0.1) expect(Math.abs(bloomAt(t + 0.1) - bloomAt(t))).toBeLessThan(0.35);
  });

  it('goes again: old ones make way as it walks on', () => {
    const T = new Treads();
    walk(T, 200);
    const long = T.flowers.length;
    walk(T, 200, 100);
    expect(T.flowers.length).toBeGreaterThan(20);
    expect(T.flowers.length).toBeLessThan(long * 1.3);
    T.wilt(200 + FLOWER_LIFE + 2);
    expect(T.flowers.length).toBe(0);
  });

  it('never crowds one spot, however long it stands about there', () => {
    const T = new Treads();
    for (let i = 0; i < 300; i++) T.plant(10, 20, 1, i * 0.05, anywhere);
    expect(T.flowers.length).toBeLessThan(28); // (as many as have room)
    for (const a of T.flowers) for (const b of T.flowers) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(0.08);
  });

  it('keeps off roads and sand, and covers more ground under a bigger foot', () => {
    const T = new Treads();
    walk(T, 20, 0, 1.5, (x) => x < 14);
    expect(T.flowers.length).toBeGreaterThan(0);
    expect(T.flowers.every((f) => f.x < 14)).toBe(true);
    const wide = (size: number) => {
      const U = new Treads();
      for (let i = 0; i < 60; i++) U.plant(10, 20, size, 0, anywhere);
      return Math.max(...U.flowers.map((f) => Math.hypot(f.x - 10, f.z - 20)));
    };
    expect(wide(3)).toBeGreaterThan(wide(1) * 1.5);
  });

  it('comes up in little clumps of a kind, tall and short, not evenly strewn', () => {
    const T = new Treads();
    walk(T, 30, 0, 2.5);
    const F = T.flowers, next = F.map((f) => F.filter((g) => g !== f).sort((a, b) => Math.hypot(a.x - f.x, a.z - f.z) - Math.hypot(b.x - f.x, b.z - f.z))[0]!);
    expect(F.filter((f, i) => next[i]!.hue === f.hue).length / F.length).toBeGreaterThan(0.6);
    const tall = F.map((f) => f.s);
    expect(Math.max(...tall) / Math.min(...tall)).toBeGreaterThan(1.7);
  });

  it('forgets them all when another world is opened, which is at an earlier hour', () => {
    const T = new Treads();
    walk(T, 10, 500);
    T.wilt(3);
    expect(T.flowers.length).toBe(0);
  });
});
