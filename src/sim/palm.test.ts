import { describe, expect, it } from 'vitest';
import { BALANCE } from './balance';
import { armfulMax, gatherRadius, handPower, isLoad, loadSize } from './gather';
import { beyond, palmRadius, shore, stepGrip } from './palm';
import { deserialize, serialize } from './save';
import { Sim } from './sim';
import { isWater } from './terrain';
import { centreX, centreY, hearth, inInfluence, mkV, newHome, placeStruct, popCount, workersAt } from './village';
import { DAY, N, aloft, idx, tdist, wrap, type Vill } from './world';

const P = BALANCE.palm, K = BALANCE.knock;

/** A flat, empty meadow the size of the world with a Hearth in the middle, at midday, and nobody in it. */
function meadow(): Sim {
  const sim = Sim.newWorld(7), S = sim.S;
  S.h.fill(2);
  S.tree.fill(0);
  S.rock.fill(0);
  S.homes = [];
  S.structs = [];
  S.vills = [];
  S.rival = null;
  S.pet = null;
  S.t = DAY * 0.5;
  S.start = [64, 64];
  placeStruct(sim, 'hearth', 64, 64, 1);
  sim.drain();
  return sim;
}
const add = (sim: Sim, x: number, y: number, o: Partial<Vill> = {}): Vill => {
  const v = mkV(sim, 'settler', x, y, { born: sim.S.t - 25 * BALANCE.year * 1.2, think: 99, ...o });
  sim.S.vills.push(v);
  return v;
};
/** Sweep the palm along x at `speed` for `seconds`. */
function sweep(sim: Sim, x: number, y: number, speed: number, seconds: number, r = 1.2): void {
  for (let t = 0; t < seconds; t += 0.1) sim.hand.palm = { x: wrap(x + speed * t), y, r, vx: speed, vy: 0 }, sim.tick();
  sim.hand.palm = null;
  sim.tick();
}
/** Everything the sim wanted flown comes down a little further on. */
function comeDown(sim: Sim): void {
  for (const e of sim.drain()) if (e.k === 'launch') sim.landed(e.obj, e.x + e.vx * 0.5, e.z + e.vz * 0.5, e.obj.k === 'v');
}

describe('the hand laid on the land', () => {
  it('lies still, and whoever it came down over steps out from under it, unafraid', () => {
    const sim = meadow(), v = add(sim, 80.1, 80), by = add(sim, 81.1, 80);
    sweep(sim, 80, 80, 0, 1.5);
    expect(tdist(v.x, v.y, 80, 80)).toBeGreaterThan(1.2 * 0.6);
    expect(tdist(v.x, v.y, 80, 80)).toBeLessThan(1.6);
    expect(tdist(by.x, by.y, 81.1, 80)).toBeLessThan(0.1);
    expect(sim.S.scare).toBe(0);
  });

  it('herds them along ahead of it, and they stay out from under it', () => {
    const sim = meadow(), folk = [0, 0.5, -0.5, 0.9].map((d) => add(sim, 80.6, 80 + d));
    sweep(sim, 79, 80, 2, 3);
    for (const v of folk) {
      expect(v.x).toBeGreaterThan(83.5); // it went six tiles
      expect(Math.abs(v.y - 80)).toBeLessThan(3);
    }
    expect(sim.S.flying).toHaveLength(0);
    expect(sim.S.scare).toBe(0);
    for (let i = 0; i < 20; i++) sim.tick();
    expect(folk.every((v) => !v.herd)).toBe(true);
  });

  it('never herds anybody into the sea', () => {
    const sim = meadow(), S = sim.S;
    for (let y = 0; y < N; y++) for (let x = 84; x < 95; x++) S.h[idx(x, y)] = 0;
    const folk = [0, 0.4, -0.4].map((d) => add(sim, 81, 80 + d));
    sweep(sim, 79.5, 80, 1.8, 4);
    for (const v of folk) expect(isWater(S, Math.floor(v.x), Math.floor(v.y))).toBe(false);
  });

  it('bowls them over when it is flung, at most so many a sweep, and nobody is hurt', () => {
    const sim = meadow(), folk = Array.from({ length: 14 }, (_, i) => add(sim, 80 + (i % 7) * 0.3, 79.6 + (i >> 3) * 0.7)), n = popCount(sim.S);
    sweep(sim, 78, 80, 9, 0.6);
    const down = sim.S.flying.filter((o) => o.k === 'v');
    expect(down.length).toBeGreaterThan(2);
    expect(down.length).toBeLessThanOrEqual(P.most);
    expect(popCount(sim.S)).toBe(n);
    expect(sim.S.scare).toBeGreaterThan(P.fright * 0.8); // once, not once each
    expect(sim.S.scare).toBeLessThanOrEqual(P.fright);
    expect(sim.S.nature).toBeLessThan(0);
    const throws = sim.S.stat.throws;
    comeDown(sim);
    expect(sim.S.vills).toHaveLength(folk.length);
    expect(sim.S.stat.throws).toBe(throws); // it was no throw
    expect(sim.S.vills.some((v) => v.dizzy > 1)).toBe(true);
  });

  it('leaves somebody it has bowled over alone for a while', () => {
    const sim = meadow(), v = add(sim, 80, 80);
    sweep(sim, 78, 80, 9, 0.5);
    expect(sim.S.flying).toHaveLength(1);
    comeDown(sim);
    v.dizzy = 0;
    sweep(sim, v.x - 2, v.y, 9, 0.5);
    expect(sim.S.flying).toHaveLength(0);
  });

  it('keeps a trade through a tumble', () => {
    const sim = meadow(), farm = placeStruct(sim, 'farm', 90, 90, 1), H = hearth(sim.S)!, v = add(sim, centreX(H) + 2, 65, { type: 'worker', role: 'farmer', job: farm.id });
    sweep(sim, v.x - 1.5, 65, 8, 0.4);
    for (const e of sim.drain()) if (e.k === 'launch') sim.landed(e.obj, centreX(H) + 1, centreY(H), true);
    expect(v.job).toBe(farm.id);
  });

  it('sets boulders rolling and loses none of them', () => {
    const sim = meadow();
    sim.S.rock[idx(80, 80)] = 1;
    sim.S.rock[idx(80, 95)] = 2;
    sweep(sim, 78, 80.5, 4, 1);
    const obj = sim.S.flying.find((o) => o.k === 'rock');
    expect(obj).toBeTruthy();
    comeDown(sim);
    expect(sim.S.rock.reduce((n, r) => n + (r ? 1 : 0), 0)).toBe(2);
    expect(sim.S.rock[idx(80, 80)]).toBe(0);
  });

  it('leaves nobody standing in the forearm', () => {
    const sim = meadow(), v = add(sim, 80.1, 82);
    v.think = 99;
    for (let i = 0; i < 15; i++) {
      sim.hand.palm = { x: 80, y: 80, r: 1, vx: 0, vy: 0, arm: [80, 84] };
      sim.tick();
    }
    expect(Math.abs(v.x - 80)).toBeGreaterThan(0.4);
    expect(v.dizzy).toBe(0);
  });

  it('does not know strangers outside our land', () => {
    const sim = meadow(), far = add(sim, 100, 100, { tribe: 1 }), near = add(sim, 68, 65, { tribe: 1 });
    expect(inInfluence(sim.S, near.x, near.y)).toBe(true);
    sweep(sim, 99, 100, 2, 0.4);
    expect(far.herd).toBeUndefined();
    sweep(sim, 67.2, 65, 2, 0.4);
    expect(near.herd).toBeTruthy();
  });

  it('is wider from higher up, within limits', () => {
    expect(palmRadius(5)).toBe(P.r[0]);
    expect(palmRadius(100)).toBe(P.r[1]);
  });
});

describe('knocking', () => {
  it('brings the family out for a while, and then they carry on', () => {
    const sim = meadow(), b = newHome(sim, 80, 80, 0);
    const folk = [30, 28, 9, 1].map((y) => add(sim, 80.5, 80.5, { type: 'resident', home: b.id, in: true, born: sim.S.t - y * BALANCE.year }));
    folk.forEach((v, i) => (v.born = sim.S.t - [30, 28, 9, 1][i]! * BALANCE.year));
    expect(sim.knock(b, 80, 80)).toBe('home');
    expect(folk.every((v) => v.in)).toBe(true); // one after another, not all at once
    const out = [];
    for (let i = 0; i < 30; i++) {
      sim.tick();
      out.push(folk.filter((v) => !v.in).length);
    }
    expect(out).toContain(1);
    expect(out).toContain(2);
    expect(folk.map((v) => v.in)).toEqual([false, false, false, true]); // the baby sleeps on
    for (const v of folk.slice(0, 3)) {
      expect(v.call?.why).toBe('door');
      expect(tdist(v.x, v.y, 80.5, 80.5)).toBeLessThan(2.5);
    }
    for (let i = 0; i < 70; i++) sim.tick();
    expect(folk.every((v) => !v.call)).toBe(true);
  });

  it('gathers everyone off work round the Hearth, each in a place of their own', () => {
    const sim = meadow(), H = hearth(sim.S)!, farm = placeStruct(sim, 'farm', 74, 74, 1);
    const folk = Array.from({ length: 24 }, (_, i) => add(sim, 64 + Math.cos(i) * 9, 64 + Math.sin(i) * 9)), busy = add(sim, 73, 73, { type: 'worker', role: 'farmer', job: farm.id });
    expect(sim.knock(H, 64, 64)).toBe('hearth');
    expect(folk.every((v) => v.call?.why === 'fire')).toBe(true);
    expect(busy.call).toBeUndefined();
    for (let i = 0; i < 130; i++) sim.tick();
    for (const v of folk) expect(tdist(v.x, v.y, centreX(H), centreY(H))).toBeLessThan(4);
    let least = 9;
    for (const a of folk) for (const b of folk) if (a !== b) least = Math.min(least, tdist(a.x, a.y, b.x, b.y));
    expect(least).toBeGreaterThan(0.3);
    expect(sim.S.praying).toBe(0);
  });

  it('cannot be drummed again until they have rested', () => {
    const sim = meadow(), H = hearth(sim.S)!, v = add(sim, 70, 64);
    sim.knock(H, 64, 64);
    delete v.call;
    sim.knock(H, 64, 64);
    expect(v.call).toBeUndefined();
    sim.S.t += K.rest + 1;
    sim.knock(H, 64, 64);
    expect((v as Vill).call).toBeTruthy();
  });

  it('does not interrupt a festival', () => {
    const sim = meadow(), v = add(sim, 70, 64);
    sim.S.fest = 20;
    sim.knock(hearth(sim.S)!, 64, 64);
    expect(v.call).toBeUndefined();
  });
});

describe('an armful of people', () => {
  const crowd = (n = 6) => {
    const sim = meadow(), folk = Array.from({ length: n }, (_, i) => add(sim, 80 + (i % 3) * 0.4, 80 + Math.floor(i / 3) * 0.4));
    sim.S.belief = 100;
    return { sim, folk };
  };

  it('grows with belief, up to a dozen', () => {
    const { sim } = crowd();
    sim.S.belief = 0;
    expect(armfulMax(sim.S, 'v')).toBe(3);
    sim.S.belief = 100;
    expect(armfulMax(sim.S, 'v')).toBe(7);
    sim.S.belief = 5000;
    expect(armfulMax(sim.S, 'v')).toBe(12);
  });

  it('holds the nearest of ours, counts them all, and stops when it is full', () => {
    const { sim, folk } = crowd(9), S = sim.S;
    add(sim, 80.2, 80.2, { tribe: 1 });
    sim.grab(folk[0]!.id);
    expect(isLoad(S.held)).toBe(false);
    while (sim.gather(80.4, 80.4));
    expect(isLoad(S.held) && loadSize(S.held)).toBe(7);
    expect(aloft(S).every((v) => v.tribe === 0)).toBe(true);
    expect(popCount(S)).toBe(9);
    expect(new Set([...S.vills, ...aloft(S)].map((v) => v.id)).size).toBe(10);
  });

  it('is saved with everyone in it', () => {
    const { sim, folk } = crowd();
    sim.grab(folk[0]!.id);
    while (sim.gather(80.4, 80.4));
    sim.release();
    const S = deserialize(serialize(sim.S))!;
    expect(S.vills.map((v) => v.id).sort()).toEqual(folk.map((v) => v.id).sort());
    expect(S.held).toBeNull();
  });

  it('put down by a building fills the free places, and says so once', () => {
    const { sim, folk } = crowd(6), farm = placeStruct(sim, 'farm', 90, 90, 1);
    sim.grab(folk[0]!.id);
    while (sim.gather(80.4, 80.4));
    sim.drain();
    sim.drop(centreX(farm), centreY(farm));
    expect(workersAt(sim.S, farm)).toBe(Math.min(6, 4));
    expect(sim.S.vills).toHaveLength(6);
    expect(sim.drain().flatMap((e) => (e.k === 'toast' ? [e.msg] : []))).toEqual(['4 of them start work at the Farm. That is all it has room for']);
  });

  it('makes no matches: that takes somebody put down by themselves', () => {
    const { sim, folk } = crowd(4);
    folk.forEach((v, i) => (v.sex = (i % 2) as 0 | 1));
    sim.grab(folk[0]!.id);
    while (sim.gather(80.4, 80.4));
    sim.drop(100, 100);
    expect(folk.every((v) => !v.mate)).toBe(true);
  });

  it('thrown, frightens more than one does, but no more than so much', () => {
    const { sim, folk } = crowd(7);
    sim.grab(folk[0]!.id);
    while (sim.gather(80.4, 80.4));
    sim.drop(100, 100, true);
    expect(sim.S.scare).toBeGreaterThan(BALANCE.scareThrow);
    expect(sim.S.scare).toBeLessThanOrEqual(0.4);
    expect(sim.S.vills).toHaveLength(7);
  });
});

describe('the reach', () => {
  it('knows how far past the border a place is', () => {
    const sim = meadow();
    expect(beyond(sim.S, 65, 65)).toBe(0);
    expect(beyond(sim.S, 65 + 20, 65)).toBeCloseTo(20 - 8.5, 5);
  });

  it('wears off out there, faster further away, and comes back at home', () => {
    const run = (out: number) => {
      let g = 1, t = 0;
      while (g > 0) (g = stepGrip(g, 0.1, out, true)), (t += 0.1);
      return t;
    };
    expect(run(0.01)).toBeCloseTo(BALANCE.reach.seconds, 0);
    expect(run(8)).toBeCloseTo(BALANCE.reach.seconds / 2, 0);
    expect(stepGrip(0.5, 1, 0, true)).toBeGreaterThan(0.6);
    expect(stepGrip(0.5, 1, 20, false)).toBeGreaterThan(0.6);
  });

  it('finds the shore', () => {
    const sim = meadow();
    for (let y = 0; y < N; y++) for (let x = 90; x < 110; x++) sim.S.h[idx(x, y)] = 0;
    const [x, y] = shore(sim.S, 97.5, 40.5);
    expect(isWater(sim.S, Math.floor(x), Math.floor(y))).toBe(false);
    expect(tdist(x, y, 97.5, 40.5)).toBeLessThan(12);
  });

  it('gives a stronger hand to a god who is believed in', () => {
    const sim = meadow(), S = sim.S;
    S.belief = 5;
    const [p, r] = [handPower(S), gatherRadius(S)];
    S.belief = 300;
    expect(handPower(S)).toBeGreaterThan(p);
    expect(gatherRadius(S)).toBeGreaterThan(r);
  });
});
