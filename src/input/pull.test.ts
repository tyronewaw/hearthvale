import { describe, expect, it } from 'vitest';
import { nearest, Pull, type Call } from './pull';

const H = [0.9, 1.4, 1.9] as const, low = [400, 500] as const, top = [400, 300] as const; // (200 px from end to end)
const pull = (from: Call = 0) => new Pull(from, H[from], H);

describe('pulling the prayer banner', () => {
  it('goes with the pointer, pixel for pixel', () => {
    const p = pull();
    p.move(0, -100, low, top);
    expect(p.y).toBeCloseTo(1.4);
    p.move(0, 50, low, top);
    expect(p.y).toBeCloseTo(1.15);
  });
  it('minds only the way the pole goes: across it nothing happens', () => {
    const p = pull(1);
    p.move(300, 0, low, top);
    expect(p.y).toBeCloseTo(1.4);
    // and a pole that leans on the screen is pulled along its own line
    const q = pull();
    q.move(60, -80, [400, 500], [520, 340]);
    expect(q.y).toBeCloseTo(1.4);
  });
  it('gives a little past the ends, and no more', () => {
    const p = pull(2);
    p.move(0, -2000, low, top);
    expect(p.y).toBeGreaterThan(1.9);
    expect(p.y).toBeLessThan(2);
    expect(p.near).toBe(2);
    p.move(0, 4000, low, top);
    expect(p.y).toBeLessThan(0.9);
    expect(p.y).toBeGreaterThan(0.8);
    expect(p.near).toBe(0);
  });
  it('from far off, or from right above, it still takes a proper pull', () => {
    for (const t of [[400, 490], [400, 500], [402, 503]] as const) {
      const p = pull();
      p.move(0, -20, low, t);
      expect(p.near).toBe(0);
      p.move(0, -100, low, t);
      expect(p.near).toBe(2);
    }
  });
  it('settles at the nearest height; a flick carries it one further', () => {
    for (const [y, n] of [[0.8, 0], [1.1, 0], [1.2, 1], [1.6, 1], [1.7, 2], [3, 2]] as const) expect(nearest(y, H)).toBe(n);
    expect(pull(1).settle(-2)).toBe(2);
    expect(pull(1).settle(2)).toBe(0);
    expect(pull(1).settle(0.3)).toBe(1);
    expect(pull(2).settle(-2)).toBe(2);
    expect(pull(0).settle(2)).toBe(0);
    // already pulled to another height, that is the one that was meant
    const p = pull();
    p.move(0, -90, low, top);
    expect(p.settle(-2)).toBe(1);
  });
  it('a click goes on to the next height, and from the top down again', () => {
    expect([pull(0).step(), pull(1).step(), pull(2).step()]).toEqual([1, 2, 0]);
  });
});
