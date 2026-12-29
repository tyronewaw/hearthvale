import { describe, expect, it } from 'vitest';
import { canReach, lacking, outlook, planRoad, trail } from './building';
import { STRUCTS } from './defs';
import { bornAgo } from './people';
import { byRoad, roadAt, smoothLine } from './roads';
import { deserialize, serialize } from './save';
import { Sim } from './sim';
import { canSettle, centreX, centreY, doorOf, hearth, landFor, mkV, moveTo, newHome, recheck, validSite } from './village';
import { N, idx, tdist } from './world';
import { emptyState } from './worldgen';

/** A flat green planet with a Hearth in the middle. */
function field(): Sim {
  const S = emptyState(1);
  S.h.fill(2);
  const sim = new Sim(S);
  sim.build('hearth', 60, 60);
  return sim;
}
const line = (x0: number, y0: number, x1: number, y1: number): [number, number][] => Array.from({ length: 21 }, (_, i) => [x0 + ((x1 - x0) * i) / 20, y0 + ((y1 - y0) * i) / 20]);
const run = (sim: Sim, s: number) => { for (let i = 0; i < s * 10; i++) sim.tick(); };

describe('roads', () => {
  it('come out smooth, evenly spaced and level when nearly so', () => {
    const wobbly = line(40, 70.2, 52, 70.7).map(([x, y], i) => [x, y + Math.sin(i * 2) * 0.12] as [number, number]), p = smoothLine(wobbly);
    for (const [, y] of p) expect(y).toBeCloseTo(70, 0);
    for (let i = 1; i < p.length; i++) expect(Math.hypot(p[i]![0] - p[i - 1]![0], p[i]![1] - p[i - 1]![1])).toBeCloseTo(0.5, 0);
    // a real bend stays a bend
    const bent = smoothLine([...line(40, 70, 50, 70), ...line(50, 70, 50, 80)]);
    expect(Math.max(...bent.map(([x]) => x))).toBeLessThanOrEqual(50.01);
    expect(bent.at(-1)![1]).toBeCloseTo(80, 0);
  });

  it('go round the seam of the planet', () => {
    const sim = field();
    expect(sim.road(line(N - 4, 20, N + 5, 20))).toBe(true);
    expect(roadAt(sim.net, 0.5, 20)!.d).toBeLessThan(0.05);
    expect(sim.S.roads[0]!.p.every((v) => v >= 0 && v < N)).toBe(true);
  });

  it('keep off water, buildings and boulders, and fell the trees in their way', () => {
    const sim = field(), S = sim.S;
    for (let y = 30; y <= 32; y++) for (let x = 0; x < N; x++) S.h[idx(x, y)] = 0;
    expect(planRoad(sim, line(20, 25, 20, 38)).bad).toContain(true);
    expect(sim.road(line(20, 25, 20, 38))).toBe(false);
    newHome(sim, 80, 80, 0);
    expect(sim.road(line(75, 80.5, 88, 80.5))).toBe(false);
    expect(sim.road(line(75, 82, 88, 82))).toBe(true);
    S.rock[idx(90, 90)] = 1;
    expect(sim.road(line(85, 90.5, 95, 90.5))).toBe(false);
    S.tree[idx(100, 100)] = 1;
    const wood = S.wood;
    expect(sim.road(line(96, 100.5, 106, 100.5))).toBe(true);
    expect(S.tree[idx(100, 100)]).toBe(0);
    expect(S.wood).toBeGreaterThan(wood);
  });

  it('are quicker to walk than open ground', () => {
    const go = (road: boolean) => {
      const sim = field();
      if (road) sim.road(line(30, 40, 50, 40));
      const v = mkV(sim, 'settler', 30, 41);
      [v.tx, v.ty] = [50, 41];
      let n = 0;
      while (!moveTo(sim, v, 0.1, 1, false) && n < 2000) n++;
      return n;
    };
    expect(go(true)).toBeLessThan(go(false) * 0.85);
  });

  it('join where they cross, so people can turn from one into the other', () => {
    const sim = field();
    sim.road(line(30, 40, 50, 40));
    sim.road(line(40, 30, 40, 50));
    let x = 31, y = 40, on = 0;
    for (let i = 0; i < 60; i++) {
      const s = byRoad(sim.net, x, y, 40, 34);
      if (!s) break;
      [x, y] = [s.x, s.y];
      on++;
    }
    expect(on).toBeGreaterThan(2);
  });

  it('can be taken up between two crossings, and a save keeps them', () => {
    const sim = field(), S = sim.S;
    sim.road(line(30, 40, 50, 40));
    sim.road(line(40, 30, 40, 50));
    const back = new Sim(deserialize(serialize(S))!);
    expect(back.S.roads).toEqual(S.roads);
    expect(back.net.length).toBeCloseTo(sim.net.length, 1);
    expect(sim.clear(35, 40)).toBe(true);
    expect(roadAt(sim.net, 35, 40)).toBeNull();
    expect(roadAt(sim.net, 45, 40)!.d).toBeLessThan(0.1);
    expect(sim.clear(20, 20)).toBe(false);
  });
});

describe('building by hand', () => {
  it('puts homes beside a road, door to the road, never on it', () => {
    const sim = field(), S = sim.S;
    sim.road(line(30, 40, 50, 40));
    expect(canSettle(sim, 40, 39)).toBe(false);
    expect(sim.plot(40, 41)).toBe(true);
    const b = S.homes.at(-1)!, [dx, dy] = doorOf(b);
    expect(dx).toBeCloseTo(0);
    expect(dy).toBeCloseTo(-1);
    // turned by hand, it stays as you turned it
    sim.plot(44, 41, 1);
    expect(S.homes.at(-1)!.turn).toBe(1);
  });

  it('sends people without a roof to an empty house nearby before they start a new one', () => {
    const sim = field(), S = sim.S, b = newHome(sim, 50, 50, 2);
    const v = mkV(sim, 'settler', 60, 50);
    S.vills = [v]; // the family who had it have gone
    b.pop = 0;
    run(sim, 40);
    expect(S.homes.length).toBe(1);
    expect(v.home).toBe(b.id);
  });

  it('is limited to a few homes standing empty', () => {
    const sim = field();
    let n = 0;
    for (let x = 10; x < 60; x += 4) if (sim.plot(x, 20)) n++;
    expect(n).toBe(8);
  });

  it('counts a road as land for a home, but keeps great lodges to open ground', () => {
    const sim = field(), S = sim.S;
    for (let y = 40; y < 50; y++) for (let x = 20; x < 60; x++) S.h[idx(x, y)] = 2;
    for (const [x, y] of [[41, 43], [38, 42], [39, 43]]) S.rock[idx(x!, y!)] = 1;
    const before = landFor(sim, 40, 41);
    sim.road(line(30, 39.9, 50, 39.9));
    recheck(sim);
    expect(landFor(sim, 40, 41)).toBeLessThanOrEqual(5);
    expect(landFor(sim, 40, 41)).toBeGreaterThanOrEqual(Math.min(5, before) - 1);
  });

  it('waits for wood, which people carry from the store', () => {
    const sim = field(), S = sim.S;
    S.wood = 100;
    for (let i = 0; i < 4; i++) newHome(sim, 56 + i * 3, 66, 1);
    for (const b of S.homes) for (let i = 0; i < 2; i++) {
      const v = mkV(sim, 'resident', b.x, b.y);
      v.home = b.id;
      b.pop = 2;
      S.vills.push(v);
    }
    for (const v of S.vills) v.born = bornAgo(S, 25); // grown up
    S.t = 60; // midday
    expect(sim.build('lumber', 66, 60)).toBe(true);
    const s = S.structs.at(-1)!;
    expect(S.wood).toBe(100);
    expect(lacking(s)).toBe(STRUCTS.lumber.wood);
    expect(canReach(s)).toBe(0);
    run(sim, 60);
    expect(s.prog).toBeGreaterThan(0.05);
    // nothing is made from nothing: store + site + arms add up
    const held = S.vills.reduce((n, v) => n + v.load, 0);
    if (s.prog < 1) expect(S.wood + s.got! + held).toBe(100);
    for (let i = 0; i < 20 && s.prog < 1; i++) { S.t = 60; run(sim, 20); }
    expect(s.prog).toBe(1);
    expect(s.got).toBeUndefined();
  });

  it('stands still when the store is empty', () => {
    const sim = field(), S = sim.S;
    S.wood = 0;
    sim.build('farm', 66, 60);
    run(sim, 30);
    expect(S.structs.at(-1)!.prog).toBe(0);
  });

  it('gives half the wood back when taken down, and never takes down the Hearth', () => {
    const sim = field(), S = sim.S;
    sim.sandbox = true;
    sim.build('lumber', 66, 60);
    S.structs.at(-1)!.prog = 1;
    const wood = S.wood;
    expect(sim.clear(66.5, 60.5)).toBe(true);
    expect(S.wood).toBe(wood + Math.floor(STRUCTS.lumber.wood / 2));
    expect(sim.clear(60.5, 60.5)).toBe(false);
    expect(hearth(S)).toBeTruthy();
  });

  it('keeps workplaces off the road and turns them to it', () => {
    const sim = field();
    sim.road(line(30, 40, 50, 40));
    expect(validSite(sim, 'farm', 40, 39)).toBe(false);
    expect(validSite(sim, 'farm', 40, 41)).toBe(true);
    sim.build('farm', 40, 41);
    const s = sim.S.structs.at(-1)!;
    expect(Math.cos(s.turn!)).toBeCloseTo(-1);
    expect(outlook(sim, 'farm', 40, 45).join()).toContain('12 of 12');
  });
});

describe('who builds', () => {
  it('you: nobody founds a home of their own', () => {
    const sim = Sim.newWorld(42);
    sim.setHands('you');
    const n = sim.S.homes.filter((b) => b.tribe === 0).length;
    run(sim, 200);
    expect(sim.S.homes.filter((b) => b.tribe === 0).length).toBe(n);
  });

  it('they do: a village left alone builds what it needs and lays roads', () => {
    const sim = Sim.newWorld(42), S = sim.S;
    sim.setHands('them');
    run(sim, 900);
    const ours = S.structs.filter((s) => s.tribe === 0 && s.prog >= 1).map((s) => s.k);
    expect(ours).toContain('farm');
    expect(S.roads.length).toBeGreaterThan(0);
    expect(S.vills.some((v) => v.tribe === 0 && v.type === 'worker')).toBe(true);
  });

  it('they do: a road finds its way round what is in the way', () => {
    const sim = field(), S = sim.S;
    for (let y = 55; y <= 67; y++) for (let x = 66; x <= 67; x++) S.h[idx(x, y)] = 0;
    const p = trail(sim, 74, 61, hearth(S)!)!;
    expect(p).toBeTruthy();
    for (const [x, y] of p) expect(S.h[idx(Math.round(x), Math.round(y))]).toBe(2);
    expect(tdist(p.at(-1)![0], p.at(-1)![1], centreX(hearth(S)!), centreY(hearth(S)!))).toBeLessThan(2.6);
  });
});
