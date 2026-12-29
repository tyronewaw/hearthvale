import { describe, expect, it } from 'vitest';
import { outlook } from './building';
import { buildNet, byRoad } from './roads';
import { Rng } from './rng';
import { Sim } from './sim';
import { centreX, centreY, mkV, moveTo, newHome, placeStruct, recheck, validSite } from './village';
import { DAY, N, idx, wrap } from './world';
import { emptyState } from './worldgen';

/** A flat green planet with a Hearth in the middle, and nothing else. */
function plain(): Sim {
  const S = emptyState(1);
  S.h.fill(2);
  const sim = new Sim(S);
  sim.build('hearth', 60, 60);
  sim.drain();
  return sim;
}
const staff = (sim: Sim, k: 'lumber' | 'fish' | 'farm', role: string, x: number, y: number, n: number) => {
  const s = placeStruct(sim, k, x, y, 1)!;
  s.prog = 1;
  recheck(sim);
  for (let i = 0; i < n; i++) sim.S.vills.push(mkV(sim, 'worker', x + 1, y + 2.5, { role: role as never, job: s.id }));
  return s;
};
/** Run through the middle of the day, again and again. */
const days = (sim: Sim, seconds: number) => {
  for (let i = 0; i < seconds * 10; i++) {
    if (sim.S.t % DAY > DAY * 0.7) sim.S.t += DAY * 0.6;
    sim.tick();
  }
};

describe('roads are used', () => {
  // (a mouse never draws a road of a perfectly round length, going straight along the grid)
  const walk = (seed: number, road: boolean) => {
    const sim = plain(), R = new Rng(seed), a = R.next() * Math.PI * 2, L = 10 + R.next() * 14, x0 = 30 + R.next(), y0 = 30 + R.next(), line: [number, number][] = [];
    for (let s = 0; s <= L; s += 0.3) line.push([x0 + Math.cos(a) * s + (R.next() - 0.5) * 0.1, y0 + Math.sin(a) * s + (R.next() - 0.5) * 0.1]);
    if (road) expect(sim.road(line)).toBe(true);
    const [bx, by] = line.at(-1)!, v = mkV(sim, 'settler', x0, y0, {});
    [v.tx, v.ty] = [wrap(bx), wrap(by)];
    let t = 0, on = 0;
    while (t < 900 && !moveTo(sim, v, 0.1, 1, false)) {
      if (road && byRoad(sim.net, v.x, v.y, v.tx, v.ty)?.on) on++;
      t++;
    }
    return { t, on: on / Math.max(1, t) };
  };
  it('at any slant, all the way, quicker than grass, and nobody dithers', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const by = walk(seed, true), grass = walk(seed, false);
      expect(by.t, `road ${seed}`).toBeLessThan(grass.t * 0.85);
      expect(by.on, `road ${seed}`).toBeGreaterThan(0.5);
    }
  });
  it('everyone arrives where roads meet, cross and run side by side', () => {
    const lost: string[] = [];
    for (let seed = 1; seed <= 120; seed++) {
      const sim = plain(), R = new Rng(seed);
      sim.S.roads = [];
      for (let k = 0; k < 6; k++) {
        const p: number[] = [];
        let x = 40 + R.next() * 20, y = 40 + R.next() * 20, a = R.next() * Math.PI * 2;
        const turn = (R.next() - 0.5) * 0.25;
        for (let i = 0; i < 40; i++, a += turn) p.push(x, y), (x += Math.cos(a) * 0.5), (y += Math.sin(a) * 0.5);
        sim.S.roads.push({ id: 1000 + k, p, by: 0 });
      }
      sim.net = buildNet(sim.S.roads);
      for (let w = 0; w < 12; w++) {
        const v = mkV(sim, 'settler', 38 + R.next() * 24, 38 + R.next() * 24, {});
        [v.tx, v.ty] = [38 + R.next() * 24, 38 + R.next() * 24];
        let t = 0;
        while (t < 900 && !moveTo(sim, v, 0.1, 1, false)) t++;
        if (t >= 900) lost.push(`${seed}/${w}`);
      }
    }
    expect(lost).toEqual([]);
  });
});

describe('lumber camps', () => {
  it('plant again on level ground, so a camp on a plain never runs out', () => {
    const sim = plain(), S = sim.S;
    staff(sim, 'lumber', 'forester', 40, 40, 3);
    days(sim, 300);
    expect(S.tree.reduce((n, t) => n + (t ? 1 : 0), 0)).toBeGreaterThan(2);
    S.wood = 0;
    days(sim, 300);
    expect(S.wood).toBeGreaterThan(20);
  });
  it('but never in the fields round a home, on a road or beside a farm', () => {
    const sim = plain(), S = sim.S;
    staff(sim, 'lumber', 'forester', 40, 40, 3);
    newHome(sim, 44, 41, 0);
    placeStruct(sim, 'farm', 36, 40, 1)!.prog = 1;
    sim.road(Array.from({ length: 21 }, (_, i) => [34 + i * 0.6, 44.5] as [number, number]));
    recheck(sim);
    days(sim, 400);
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) expect(S.tree[idx(44 + i, 41 + j)], `by the home ${i},${j}`).toBe(0);
    for (const t of sim.crops) expect(S.tree[t]).toBe(0);
  });
  it('count only the trees they will really go to', () => {
    const sim = plain(), S = sim.S;
    S.tree[idx(47, 40)] = 3; // seven tiles off: too far for anybody to walk
    S.tree[idx(42, 40)] = 3;
    expect(outlook(sim, 'lumber', 40, 40).join()).toContain('Only 1 tree to work on');
  });
});

describe('fishing huts', () => {
  it('have fishers who fish, on every shore they may be built on', () => {
    let sites = 0;
    for (const seed of [3, 7, 42, 101]) {
      for (let k = 0; k < 6; k++) {
        const sim = Sim.newWorld(seed), S = sim.S, all: [number, number][] = [];
        for (let y = 0; y < N; y += 1) for (let x = 0; x < N; x += 1) if (validSite(sim, 'fish', x, y)) all.push([x, y]);
        const at = all[Math.floor((k + 0.5) * (all.length / 6))];
        if (!at) continue;
        sites++;
        S.vills = [];
        staff(sim, 'fish', 'fisher', at[0], at[1], 3);
        for (const v of S.vills) [v.x, v.y] = [wrap(at[0] + 1), wrap(at[1] + 1)];
        let busy = 0;
        for (let i = 0; i < 40; i++) {
          S.t = 60; // midday
          days(sim, 1);
          if (i > 9) busy += S.vills.filter((v) => v.role === 'fisher' && v.st === 'work').length;
        }
        expect(busy, `world ${seed}, ${at}`).toBeGreaterThan(60); // of 90
      }
    }
    expect(sites).toBeGreaterThan(15);
  });
});

describe('wood dropped on a building site', () => {
  it('finishes the building there and then, and the rest goes to the store', () => {
    const sim = plain(), S = sim.S;
    S.wood = 50;
    sim.build('farm', 66, 60);
    const s = S.structs.at(-1)!;
    S.wood = 0;
    s.prog = 0.3;
    for (let i = 0; i < 4; i++) {
      S.tree[idx(80 + i, 80)] = 3;
      expect(sim.grabTree(80 + i, 80)).toBe(true);
      sim.drop(centreX(s), centreY(s));
    }
    expect(s.prog).toBe(1);
    expect(s.got).toBeUndefined();
    expect(sim.crops.size).toBeGreaterThan(8);
    expect(sim.drain().some((e) => e.k === 'toast' && /Farm is built/.test(e.msg))).toBe(true);
    // 32 wood came, and it still needed 28
    expect(S.wood).toBeCloseTo(4, 3);
  });
});
