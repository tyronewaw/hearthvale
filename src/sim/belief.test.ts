import { describe, expect, it } from 'vitest';
import { BALANCE } from './balance';
import { WANTS, askFor, awe, believers, feeling, gainPower, might, powerCap, reach, stepBelief, wants } from './belief';
import { Sim } from './sim';
import { land, mkV, newHome, placeStruct } from './village';
import { bornAgo } from './people';
import { emptyState } from './worldgen';
import { DAY, TICK } from './world';

function village(people = 0): Sim {
  const S = emptyState(4);
  S.h.fill(2);
  const sim = new Sim(S);
  placeStruct(sim, 'hearth', 60, 60, 1);
  S.food = S.wood = 300;
  S.newIn = 1e9;
  S.t = DAY * 0.4;
  for (let i = 0; i < people; i++) S.vills.push(mkV(sim, 'settler', 60 + (i % 9), 66 + ((i / 9) | 0), { bel: 50 }));
  stepBelief(sim, 0);
  sim.drain();
  return sim;
}
const run = (sim: Sim, seconds: number) => {
  for (let i = 0; i < seconds / TICK; i++) sim.tick();
};

describe('belief', () => {
  it('every villager adds to it, by how much they believe; children half as much', () => {
    const sim = village(10), S = sim.S;
    expect(believers(S)).toBeCloseTo(5);
    S.vills[0]!.bel = 100;
    expect(believers(S)).toBeCloseTo(5.5);
    S.vills[1]!.born = bornAgo(S, 5);
    expect(believers(S)).toBeCloseTo(5.25);
    S.vills[2]!.tribe = 1;
    expect(believers(S)).toBeCloseTo(4.75);
  });

  it('a wonder raises it in everyone who sees it, and less each time it is repeated', () => {
    const sim = village(1), v = sim.S.vills[0]!, far = mkV(sim, 'settler', 100, 100, { bel: 50 });
    sim.S.vills.push(far);
    awe(sim, 'bloom', 60, 66, 5, 20);
    const first = v.bel - 50;
    expect(first).toBeCloseTo(10);
    expect(far.bel).toBe(50);
    v.bel = 50;
    awe(sim, 'bloom', 60, 66, 5, 20);
    expect(v.bel - 50).toBeLessThan(first * 0.8);
    v.bel = 50;
    awe(sim, 'rain', 60, 66, 5, 20); // something else is fresh again
    expect(v.bel - 50).toBeCloseTo(first);
    for (let i = 0; i < 200; i++) awe(sim, 'x' + i, 60, 66, 5, 40);
    expect(v.bel).toBeLessThanOrEqual(100);
  });

  it('fades slowly when nothing happens, but never to nothing', () => {
    const sim = village(1), v = sim.S.vills[0]!;
    v.bel = 95;
    for (let i = 0; i < 60; i++) stepBelief(sim, 1);
    expect(v.bel).toBeLessThan(95);
    for (let i = 0; i < 5000; i++) stepBelief(sim, 1);
    expect(v.bel).toBeGreaterThan(15);
  });

  it('throwing somebody costs you their belief, and that of whoever sees it; putting them down gently does not', () => {
    const sim = village(3), S = sim.S, v = mkV(sim, 'settler', 0, 0, { bel: 40 }), saw = S.vills[0]!;
    land(sim, { k: 'v', v }, 60, 64, true);
    expect(v.bel).toBe(40 - BALANCE.harm.thrown);
    expect(saw.bel).toBe(50 - BALANCE.harm.thrownSee);
    expect(v.lean).toBeLessThan(0);
    expect(S.scare).toBeGreaterThan(0);
    const w = mkV(sim, 'settler', 0, 0, { bel: 40 });
    land(sim, { k: 'v', v: w }, 60, 64, false);
    expect(w.bel).toBeGreaterThan(40);
    expect(w.lean).toBe(0);
  });

  it('nobody gives thanks for being left alone after a fright', () => {
    const sim = village(3), S = sim.S;
    S.asked.mercy = 1;
    S.wants.mercy = 0.2;
    S.scare = 0;
    stepBelief(sim, 1);
    expect(S.asked.mercy).toBeUndefined();
    expect(sim.drain().some((e) => e.k === 'life' && e.ev === 'thanks')).toBe(false);
  });

  it('comes from love or from dread, as you act; chores say nothing either way', () => {
    const sim = village(1), v = sim.S.vills[0]!;
    expect(feeling(v)).toBe(0);
    awe(sim, 'site', 60, 66, 5, 6);
    expect(v.lean).toBe(0);
    for (let i = 0; i < 6; i++) awe(sim, 'gift' + i, 60, 66, 5, 14, 1);
    expect(feeling(v)).toBeGreaterThan(0.3);
    for (let i = 0; i < 12; i++) awe(sim, 'boulder' + i, 60, 66, 5, 20, -1);
    expect(feeling(v)).toBeLessThan(-0.3);
    v.bel = BALANCE.doubt; // somebody who hardly believes feels nothing much
    expect(Math.abs(feeling(v))).toBe(0);
  });

  it('is kept up by many different deeds rather than by one again and again', () => {
    const one = village(1), many = village(1);
    awe(one, 'bloom', 60, 66, 5, 1);
    for (const k of ['bloom', 'rain', 'gift', 'site', 'hand', 'trick', 'petplay']) awe(many, k, 60, 66, 5, 1);
    for (const s of [one, many]) s.S.vills[0]!.bel = 90;
    for (let i = 0; i < 1200; i++) for (const s of [one, many]) {
      for (const k of Object.keys(s.S.deeds)) s.S.deeds[k] = s.S.t;
      stepBelief(s, 1);
    }
    expect(many.S.vills[0]!.bel - one.S.vills[0]!.bel).toBeCloseTo(BALANCE.variety.most - BALANCE.variety.each);
  });
});

describe('prayer power', () => {
  it('more believers means more of it, faster, and room for more', () => {
    const few = village(10), many = village(200), get = (s: Sim) => {
      s.S.faith = 0;
      run(s, 10);
      return s.S.faith;
    };
    expect(powerCap(many.S)).toBeGreaterThan(powerCap(few.S) + 50);
    expect(get(many)).toBeGreaterThan(get(few) * 2);
  });

  it('worship stops at the cap; gifts and quests can go over it', () => {
    const sim = village(5), S = sim.S, cap = powerCap(S);
    S.faith = cap - 0.01;
    run(sim, 20);
    expect(S.faith).toBeLessThan(cap + 3); // belief moves a little, and the cap with it
    S.faith = cap + 50;
    gainPower(S, 5);
    expect(S.faith).toBeGreaterThanOrEqual(cap + 50);
  });

  it('people off work go to the Shrine to pray, and it fills the flame', () => {
    const sim = village(0), S = sim.S;
    placeStruct(sim, 'shrine', 66, 60, 1);
    newHome(sim, 72, 60, 8);
    let praying = 0;
    for (let i = 0; i < 90 / TICK; i++) {
      sim.tick();
      praying = Math.max(praying, S.praying);
    }
    expect(praying).toBeGreaterThan(0);
  });
});

describe('miracles', () => {
  it('reach further and last longer the more you are believed in', () => {
    const few = village(4), many = village(300);
    for (const v of many.S.vills) v.bel = 90;
    stepBelief(many, 0);
    expect(might(few.S)).toBeGreaterThanOrEqual(1);
    expect(might(many.S)).toBeGreaterThan(might(few.S) + 0.2);
    expect(reach(many.S, 'rain')).toBeGreaterThan(reach(few.S, 'rain'));
    expect(reach(many.S, 'flat')).toBe(reach(few.S, 'flat')); // a patch is a patch
    many.S.faith = 200;
    many.S.best = 999;
    many.useTool('rain', 64, 66);
    expect(many.S.rains[0]!.r).toBeCloseTo(reach(many.S, 'rain'));
    expect(many.S.rains[0]!.t).toBeGreaterThan(BALANCE.rainSeconds);
  });
});

describe('what the village wants', () => {
  const settle = (sim: Sim) => {
    for (let i = 0; i < 60; i++) stepBelief(sim, 1);
    return Object.fromEntries(wants(sim.S).map((w) => [w.id, w.v]));
  };
  it('food when the store runs low, homes when people have none', () => {
    const sim = village(30);
    expect(settle(sim).food).toBeLessThan(0.1);
    expect(settle(sim).homes).toBeGreaterThan(0.6);
    sim.S.food = 0;
    expect(settle(sim).food).toBeGreaterThan(0.8);
  });

  it('and thanks you when you answer', () => {
    const sim = village(20), S = sim.S;
    S.food = 0;
    settle(sim);
    for (const v of S.vills) v.bel = 30;
    S.food = 400;
    sim.drain();
    settle(sim);
    expect(sim.drain().some((e) => e.k === 'toast' && /thank/i.test(e.msg))).toBe(true);
    expect(S.vills[0]!.bel).toBeGreaterThan(30);
  });

  it('and asks for another Nursery once the first is full', () => {
    const sim = village(20);
    expect(askFor(sim.S, 'play')).toBe(WANTS.play.ask);
    sim.S.structs.push({ ...sim.S.structs.find((s) => s.k === 'hearth')!, id: 9999, k: 'nursery', tribe: 0, prog: 1 });
    expect(askFor(sim.S, 'play')).toMatch(/another/);
  });
});
