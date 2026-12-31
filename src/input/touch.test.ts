import { describe, expect, it } from 'vitest';
import { Touch } from './touch';

type P = [number, number];
/** The pointer goes through these places (in half widths of the creature), each leg speeding up and slowing down as an arm does. */
function go(pts: P[], ms: number, r = 100, every = 8): { T: Touch; slaps: number } {
  const at = (p: P): P => [p[0] * r, p[1] * r], over = (x: number, y: number) => Math.hypot(x, y) < r * 0.75, legs = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i]![0], p[1] - pts[i]![1])), all = legs.reduce((a, b) => a + b);
  const T = new Touch(...at(pts[0]!), 1000, r, over(...at(pts[0]!)));
  let slaps = 0, t0 = 0, was = at(pts[0]!);
  legs.forEach((l, i) => {
    const long = (ms * l) / all, a = at(pts[i]!), b = at(pts[i + 1]!);
    for (let t = Math.min(every, long); ; t = Math.min(long, t + every)) {
      const u = (1 - Math.cos((Math.PI * t) / long)) / 2, p: P = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
      const met = [0.25, 0.5, 0.75, 1].some((k) => over(was[0] + (p[0] - was[0]) * k, was[1] + (p[1] - was[1]) * k));
      if (T.add(...p, 1000 + t0 + t, met)) slaps++;
      was = p;
      if (t >= long) break;
    }
    t0 += long;
  });
  return { T, slaps };
}
/** It means the same small, middling and filling the screen, at 120 and at 30 frames a second. */
const everywhere = (f: (r: number, every: number, say: string) => void) => { for (const r of [30, 45, 90, 190, 260]) for (const every of [8, 33]) f(r, every, `${r} px, every ${every} ms`); };

describe('what a touch on the creature means', () => {
  it('a swing across it is a slap, and lands while the button is still down', () => {
    everywhere((r, every, say) => {
      expect(go([[-0.5, 0], [2.2, 0.1]], 230, r, every).slaps, say).toBe(1);
      expect(go([[0, -0.7], [0.1, 1.4]], 200, r, every).slaps, `down, ${say}`).toBe(1);
    });
  });
  it('smacking it to and fro is slapping, never stroking', () => {
    everywhere((r, every, say) => {
      const { T, slaps } = go([[-0.6, 0], [1.6, 0], [-1.6, 0.1], [1.6, 0], [-1.6, 0]], 850, r, every);
      expect(slaps, say).toBeGreaterThanOrEqual(3);
      expect(T.means(false), say).toBe('slap');
    });
  });
  it('so is a swing from beside it, or one that curves, or a short sharp one', () => {
    everywhere((r, every, say) => {
      expect(go([[-2.4, 0], [2.2, 0]], 330, r, every).slaps, say).toBe(1);
      expect(go([[-0.4, -0.2], [0.4, 0.35], [1.4, 0.1]], 210, r, every).T.means(true), say).toBe('slap');
    });
    expect(go([[-0.6, 0], [0.7, 0]], 110).slaps).toBe(1);
  });
  it('a swing that never meets it is nothing', () => expect(go([[-2.4, 1.5], [2.2, 1.5]], 250).slaps).toBe(0));
  it('one straight pass off it at an ordinary speed is a slap too', () => {
    everywhere((r, every, say) => expect(go([[-0.5, 0], [2.2, 0.1]], 480, r, every).T.means(true), say).toBe('slap'));
  });
  it('rubbing it is a stroke, gentle or lively, round and round or to and fro', () => {
    everywhere((r, every, say) => {
      for (const ms of [1300, 2500]) expect(go([[0, 0], [0.45, 0.1], [-0.45, 0], [0.45, 0.1], [-0.45, 0], [0.45, 0], [-0.4, 0]], ms, r, every).T.means(false), `${ms} ms, ${say}`).toBe('rub');
      const ring = Array.from({ length: 40 }, (_, i): P => [Math.cos(i * 0.6) * 0.4, Math.sin(i * 0.6) * 0.4]);
      expect(go(ring, 3000, r, every).T.means(false), `round, ${say}`).toBe('rub');
    });
  });
  it('a quick little rub is still a stroke, four times to and fro in a second', () => {
    everywhere((r, every, say) => {
      const legs = Array.from({ length: 10 }, (_, i): P => [i % 2 ? -0.6 : 0.6, 0.05]);
      const { T, slaps } = go([[0, 0], ...legs], 1190, r, every);
      expect(slaps, say).toBe(0);
      expect(T.means(false), say).toBe('rub');
    });
  });
  it('a slow stroke along its back is a stroke, even when it slips off the end', () => {
    everywhere((r, every, say) => {
      expect(go([[-0.8, -0.2], [0.8, 0.2]], 1100, r, every).T.means(false), say).toBe('rub');
      expect(go([[-0.6, 0], [1.3, 0.1]], 1500, r, every).T.means(true), say).toBe('rub');
    });
  });
  it('a click is only a pat', () => {
    expect(go([[0, 0], [0.04, 0.03]], 90).T.means(false)).toBe('pat');
    expect(new Touch(5, 5, 0, 90).means(false)).toBe('pat');
  });
});
