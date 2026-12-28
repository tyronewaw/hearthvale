import { describe, expect, it } from 'vitest';
import { Rng } from '../sim/rng';
import { SHAPES, recognise, shapeSvg, type Drawn, type Pt } from './gesture';

const IDS = Object.keys(SHAPES) as Drawn[];
/** A shape as a person draws it: any size and place, leaning, stretched, wobbling, corners rounded off, ends missed. */
function byHand(p: Pt[], R: Rng, wobble = 0.05): Pt[] {
  const size = 90 + R.next() * 320, a = (R.next() - 0.5) * 0.5, sx = 0.8 + R.next() * 0.4, sy = 0.8 + R.next() * 0.4, n = 22 + R.int(60);
  const xs = p.map((q) => q.x), ys = p.map((q) => q.y), span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  const len = p.slice(1).map((q, i) => Math.hypot(q.x - p[i]!.x, q.y - p[i]!.y)), sum = len.reduce((m, l) => m + l, 0);
  const at = (u: number): Pt => {
    let d = Math.max(0, Math.min(0.9999, u)) * sum, i = 0;
    while (d > len[i]!) d -= len[i++]!;
    const k = d / len[i]!;
    return { x: p[i]!.x + (p[i + 1]!.x - p[i]!.x) * k, y: p[i]!.y + (p[i + 1]!.y - p[i]!.y) * k };
  };
  const from = R.next() * 0.03, to = 1 - R.next() * 0.05, f1 = 2 + R.next() * 5, f2 = R.next() * 6;
  return Array.from({ length: n }, (_, i) => {
    const u = from + ((to - from) * i) / (n - 1), m = [-0.02, 0, 0.02].map((o) => at(u + o));
    const x = ((m[0]!.x + m[1]!.x + m[2]!.x) / 3) * sx + Math.sin(u * f1 * 6 + f2) * wobble * span, y = ((m[0]!.y + m[1]!.y + m[2]!.y) / 3) * sy + Math.cos(u * f1 * 5 + f2) * wobble * span;
    return { x: 400 + ((x * Math.cos(a) - y * Math.sin(a)) / span) * size, y: 300 + ((x * Math.sin(a) + y * Math.cos(a)) / span) * size };
  });
}

describe('drawn miracles', () => {
  it('knows its own shapes, drawn either way round', () => {
    for (const id of IDS) {
      const big = SHAPES[id].map((q) => ({ x: q.x * 200, y: q.y * 200 }));
      expect(recognise(big), id).toBe(id);
      expect(recognise([...big].reverse()), id + ' backwards').toBe(id);
    }
  }, 20000);

  it('reads shapes drawn by hand, and hardly ever takes one for another', () => {
    const R = new Rng(7);
    for (const id of IDS) {
      let right = 0, wrong = 0;
      for (let i = 0; i < 200; i++) {
        const got = recognise(byHand(SHAPES[id], R));
        if (got === id) right++;
        else if (got) wrong++;
      }
      expect(right, `${id} read`).toBeGreaterThanOrEqual(186);
      expect(wrong, `${id} misread`).toBeLessThanOrEqual(2);
    }
  });

  it('makes nothing of lines, dots, circles, triangles and scribbles', () => {
    const line = Array.from({ length: 30 }, (_, i) => ({ x: i * 10, y: Math.sin(i) * 4 }));
    expect(recognise(line)).toBeNull();
    expect(recognise([])).toBeNull();
    expect(recognise([{ x: 5, y: 5 }])).toBeNull();
    expect(recognise(SHAPES.fest.map((q) => ({ x: q.x * 9, y: q.y * 9 })))).toBeNull();
    const circle = Array.from({ length: 40 }, (_, i) => ({ x: Math.cos((i / 39) * 6.28) * 100, y: Math.sin((i / 39) * 6.28) * 100 }));
    expect(recognise(circle)).toBeNull();
    expect(recognise([{ x: 0, y: 200 }, { x: 110, y: 0 }, { x: 220, y: 200 }, { x: 0, y: 200 }])).toBeNull();
    const R = new Rng(3);
    let taken = 0;
    for (let i = 0; i < 300; i++) {
      let x = 0, y = 0, a = R.next() * 6.28, bend = 0;
      taken += recognise(Array.from({ length: 40 }, () => {
        bend = bend * 0.8 + (R.next() - 0.5) * 0.7;
        a += bend;
        return { x: (x += Math.cos(a) * 14), y: (y += Math.sin(a) * 14) };
      })) ? 1 : 0;
    }
    expect(taken).toBeLessThanOrEqual(15);
  });

  it('draws a picture of each', () => {
    for (const id of IDS) expect(shapeSvg(id)).toMatch(/^<svg[^>]+><path d="M[\d. L]+"\/><circle/);
  });
});
