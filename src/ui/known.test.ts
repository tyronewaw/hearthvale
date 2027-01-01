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
    // (where you have done nothing for them yet, it says who they are to each other)
    const ma = S.vills.find((v) => v.sex && v.mate)!, pa = S.vills.find((v) => v.id === ma.mate)!, line = (v: typeof ma) => knownList(S).find((o) => o.id === v.id)!.line;
    expect(line(ma)).toBe(`${nameOf(pa)}'s wife.`);
    ma.kids = 3;
    expect(line(ma)).toBe(`${nameOf(pa)}'s wife. Three children.`);
    expect(line(pa)).toBe(`${nameOf(ma)}'s husband. Three children.`);
    ma.kids = 1;
    expect(line(ma)).toMatch(/One child\./);
    // (a family says more than having once been in your hand, and less than anything else you did)
    meet(sim, ma, 'carried');
    expect(line(ma)).toMatch(/wife\. One child\./);
    meet(sim, ma, 'thrown');
    expect(line(ma)).toMatch(/threw/);
    ma.mate = pa.mate = 0;
    expect(line(pa)).toBe('Here since the first day.');
  });
  it('names show close to, fade as you rise, and never for somebody indoors', () => {
    const at = (near: number, o = {}) => nameTags([{ id: 1, name: 'Fern', x: 100, y: 100, far: near, in: false, ...o }])[0]?.a ?? 0;
    expect(at(5)).toBe(1);
    expect(at(8)).toBeGreaterThan(0);
    expect(at(8)).toBeLessThan(1);
    expect(at(9)).toBe(0); // (half a name hanging about is only clutter)
    expect(at(30)).toBe(0);
    expect(at(6, { in: true })).toBe(0);
    expect(at(6, { hid: true })).toBe(0);
    // (the one you came to see is named wherever they stand)
    expect(at(14, { hid: true, sought: true })).toBe(1);
  });
  it('two names never lie on top of each other: the nearer one keeps its place', () => {
    const tags = nameTags([{ id: 1, name: 'Fern', x: 100, y: 100, far: 8, in: false }, { id: 2, name: 'Bram', x: 110, y: 104, far: 6, in: false }]);
    const [p, q] = [tags.find((t) => t.id === 1)!, tags.find((t) => t.id === 2)!];
    expect(q.y).toBe(104);
    expect(Math.abs(p.y - q.y)).toBeGreaterThanOrEqual(18);
  });
});
