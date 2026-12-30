import { describe, expect, it } from 'vitest';
import { Touch } from './touch';

/** The pointer goes through these points, this long in all. */
function go(pts: [number, number][], ms: number): Touch {
  const T = new Touch(pts[0]![0], pts[0]![1], 1000), n = 24;
  let L = 0;
  const seg = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i]![0], p[1] - pts[i]![1]));
  for (const s of seg) L += s;
  for (let k = 1; k <= n; k++) {
    let at = (L * k) / n, i = 0;
    while (i < seg.length - 1 && at > seg[i]!) at -= seg[i++]!;
    const u = seg[i]! ? at / seg[i]! : 0, a = pts[i]!, b = pts[i + 1]!;
    T.add(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, 1000 + (ms * k) / n);
  }
  return T;
}

describe('what a touch on the creature means', () => {
  it('one straight swipe across and off it is a slap, at any ordinary speed', () => {
    for (const ms of [120, 300, 700]) expect(go([[0, 0], [300, 20]], ms).means(true), `${ms} ms`).toBe('slap');
    expect(go([[300, 0], [60, 60]], 400).means(true)).toBe('slap');
  });
  it('rubbing to and fro is a stroke, however lively, and wherever it ends', () => {
    for (const ms of [400, 900, 2500]) for (const off of [true, false])
      expect(go([[0, 0], [120, 5], [-10, 10], [130, 0], [20, 8]], ms).means(off), `${ms} ms`).toBe('rub');
  });
  it('a slow stroke along its back is a stroke', () => {
    expect(go([[0, 0], [260, 30]], 1600).means(false)).toBe('rub');
    expect(go([[0, 0], [260, 30]], 700).means(false)).toBe('rub');
    expect(go([[0, 0], [260, 30]], 1600).means(true)).toBe('rub');
  });
  it('a click is only a pat', () => {
    expect(go([[0, 0], [4, 3]], 90).means(false)).toBe('pat');
    expect(new Touch(5, 5, 0).means(false)).toBe('pat');
  });
  it('a quick swipe is a slap even when the creature fills the screen', () => {
    expect(go([[0, 0], [260, 30]], 200).means(false)).toBe('slap');
    expect(go([[0, 0], [90, 10]], 70).means(false)).toBe('rub');
  });
  it('a hard swipe is known at once, before the button is up', () => {
    expect(go([[0, 0], [300, 0]], 90).hard).toBe(true);
    expect(go([[0, 0], [300, 0]], 500).hard).toBe(false);
    expect(go([[0, 0], [90, 0], [0, 0], [90, 0]], 90).hard).toBe(false);
  });
});
