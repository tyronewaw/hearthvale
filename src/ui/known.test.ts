import { describe, expect, it } from 'vitest';
import { mkV } from '../sim/village';
import { Sim } from '../sim/sim';
import { meet } from '../sim/known';
import { nameOf } from '../sim/people';
import { knownList, nameTags } from './known';

describe('the people you know, on screen', () => {
  it('lists the first six and then those you met, the last one first', () => {
    const sim = Sim.newWorld(5), S = sim.S, a = mkV(sim, 'settler', 64, 64), b = mkV(sim, 'settler', 65, 64);
    S.vills.push(a, b);
    meet(sim, a, 'carried');
    S.t++;
    meet(sim, b, 'thrown');
    const l = knownList(S);
    expect(l).toHaveLength(8);
    expect(l.slice(0, 6).every((o) => o.first)).toBe(true);
    expect(l.slice(6).map((o) => o.name)).toEqual([nameOf(b), nameOf(a)]);
    expect(l[6]!.line).toMatch(/threw/);
    expect(l[0]!.line).not.toBe('');
  });
  it('names show close to, fade as you rise, and never for somebody indoors', () => {
    const at = (near: number, o = {}) => nameTags([{ id: 1, name: 'Fern', x: 100, y: 100, far: near, in: false, ...o }])[0]?.a ?? 0;
    expect(at(5)).toBe(1);
    expect(at(9)).toBeGreaterThan(0);
    expect(at(9)).toBeLessThan(1);
    expect(at(30)).toBe(0);
    expect(at(6, { in: true })).toBe(0);
    expect(at(6, { hid: true })).toBe(0);
    // (the one you came to see is named wherever they stand)
    expect(at(14, { hid: true, sought: true })).toBe(1);
  });
  it('two names never lie on top of each other: the nearer one keeps its place', () => {
    const tags = nameTags([{ id: 1, name: 'Fern', x: 100, y: 100, far: 9, in: false }, { id: 2, name: 'Bram', x: 110, y: 104, far: 6, in: false }]);
    const [p, q] = [tags.find((t) => t.id === 1)!, tags.find((t) => t.id === 2)!];
    expect(q.y).toBe(104);
    expect(Math.abs(p.y - q.y)).toBeGreaterThanOrEqual(18);
  });
});
