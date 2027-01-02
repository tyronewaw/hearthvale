import { describe, expect, it } from 'vitest';
import { BALANCE } from './balance';
import type { MiracleId } from './defs';
import { bornAgo, years } from './people';
import { beliefRate, newRival, rivalMood, stepRival } from './rival';
import { deserialize, serialize } from './save';
import { Sim } from './sim';
import { calm, envious, feels, regard } from './temper';
import { inInfluence, mkV, newHome, placeStruct, convertHome } from './village';
import { emptyState } from './worldgen';
import { DAY, TICK, tdist } from './world';

const R = BALANCE.rivals;
/** A flat world: a small Red village round (60, 60), ours at (10, 10), and a god who has everything. */
function reds(temper = 0): Sim {
  const S = emptyState(21);
  S.h.fill(2);
  S.t = DAY * 5.3;
  const sim = new Sim(S);
  placeStruct(sim, 'hearth', 10, 10, 1);
  placeStruct(sim, 'hearth', 60, 60, 1, 1);
  for (const [x, y] of [[66, 60], [66, 65], [60, 67], [77, 60]] as const) newHome(sim, x, y, 4, 1);
  S.rival = newRival({ elder: 999, festIn: 9999, temper });
  S.best = 999;
  sim.sandbox = true;
  sim.drain();
  return sim;
}
const red = (sim: Sim, x: number, y: number) => sim.S.homes.find((b) => b.x === x && b.y === y)!;
const hurl = (sim: Sim, id: MiracleId, x: number, y: number) => {
  sim.hurl(id);
  sim.burst(id, x, y, 0, 0);
};
const run = (sim: Sim, s: number) => {
  for (let i = 0; i < s / TICK; i++) sim.tick();
};

describe('a Red home wants more than one reason', () => {
  it('one wonder, however long you go on with it, never wins it', () => {
    const sim = reds(), b = red(sim, 66, 60);
    for (let i = 0; i < 60; i++) {
      hurl(sim, 'water', 66, 62);
      sim.S.stale = {}; // (they have had time to forget the last one)
      stepRival(sim, 1);
    }
    expect(b.tribe).toBe(1);
    expect(b.bel).toBeLessThanOrEqual(R.cap + 0.01);
    expect(b.bel).toBeGreaterThan(R.cap * 0.8);
  });
  it('homes of ours all round it are not enough by themselves either', () => {
    const sim = reds(), b = red(sim, 77, 60);
    for (const [x, y] of [[80, 60], [80, 64], [77, 64], [74, 64], [74, 56], [80, 56]] as const) newHome(sim, x, y, 6).lv = 5;
    for (let i = 0; i < 900; i++) stepRival(sim, 1);
    expect(b.tribe).toBe(1);
    expect(b.bel).toBeLessThanOrEqual(R.capNear + 0.01);
  });
  it('homes nearby, rain, healing and a feast together do win it', () => {
    const sim = reds(), b = red(sim, 77, 60);
    for (const [x, y] of [[80, 60], [80, 64], [77, 64], [74, 64], [74, 56], [80, 56]] as const) newHome(sim, x, y, 6).lv = 5;
    for (let i = 0; i < 200; i++) stepRival(sim, 1);
    for (let k = 0; k < 2; k++) {
      for (const id of ['water', 'heal', 'verdant'] as const) hurl(sim, id, 77, 62);
      sim.S.held = { k: 'food', n: 25 };
      sim.drop(77.5, 60.5, false);
      sim.S.stale = {};
    }
    expect(b.tribe).toBe(0);
  });
  it('a god they hate can still win it, by dread of several kinds and homes close by', () => {
    const sim = reds(-90), b = red(sim, 77, 60), S = sim.S;
    for (const [x, y] of [[80, 60], [80, 64], [77, 64], [74, 64], [74, 56], [80, 56]] as const) newHome(sim, x, y, 6).lv = 5;
    for (let t = 0; t < 600 && b.tribe; t++) {
      S.rival!.temper = -90;
      stepRival(sim, 1);
      for (const k of Object.keys(S.stale)) S.stale[k] = Math.max(0, S.stale[k]! - 1 / BALANCE.redForget);
      // (each as often as it can be had, near enough to be seen)
      if (t % 45 === 0) for (const id of ['fire', 'bolt', 'meteor'] as const) hurl(sim, id, 86, 68);
    }
    expect(b.tribe).toBe(0);
  });
  it('what wears off wears off all of it alike, and a save keeps the reasons', () => {
    const sim = reds(), b = red(sim, 66, 60);
    hurl(sim, 'water', 66, 62);
    hurl(sim, 'heal', 66, 62);
    const was = { ...b.by };
    for (let i = 0; i < 20; i++) stepRival(sim, 1);
    expect(b.by!.water! / b.by!.heal!).toBeCloseTo(was.water! / was.heal!);
    expect(b.by!.water!).toBeLessThan(was.water!);
    const back = deserialize(serialize(sim.S))!.homes.find((o) => o.id === b.id)!;
    expect(back.by!.water).toBeCloseTo(b.by!.water!, 1);
  });
  it('belief from an older save stays, and counts', () => {
    const sim = reds(), b = red(sim, 66, 60);
    b.bel = 80;
    delete b.by;
    hurl(sim, 'water', 66, 62);
    expect(b.bel).toBeCloseTo(80 + BALANCE.impressBless);
    hurl(sim, 'heal', 66, 62);
    expect(b.tribe).toBe(0);
  });
  it('their tooltip says what they have not seen yet', () => {
    const sim = reds(), b = red(sim, 77, 60);
    for (const [x, y] of [[80, 60], [80, 64], [77, 64], [74, 64]] as const) newHome(sim, x, y, 6).lv = 5;
    placeStruct(sim, 'shrine', 80, 53, 1);
    for (let i = 0; i < 400; i++) stepRival(sim, 1);
    expect(rivalMood(sim.S, b)).toMatch(/as far as|new/i);
  });
});

describe('what the Reds feel about you', () => {
  it('begins wary of you, and drifts back to that from either side', () => {
    const S = Sim.newWorld(42).S;
    expect(S.rival!.temper).toBe(R.temper.rest);
    expect(feels(S)).toBe('wary');
    for (const t of [60, -90]) {
      const sim = reds(t), Rv = sim.S.rival!;
      sim.S.popNow = 0;
      for (let i = 0; i < 60; i++) stepRival(sim, 1);
      expect(Math.abs(Rv.temper - R.temper.rest)).toBeCloseTo(Math.abs(t - R.temper.rest) - R.temper.drift);
    }
  });
  it('left alone, a village that grows makes them envious, and never more than that', () => {
    const sim = reds(R.temper.rest), S = sim.S;
    const after = (pop: number) => {
      for (let i = 0; i < 3000; i++) (S.popNow = pop), calm(S, 1);
      return S.rival!.temper;
    };
    expect(after(20)).toBeGreaterThan(R.temper.angry);
    expect(after(200)).toBeLessThan(R.temper.angry);
    expect(envious(S)).toBe(true);
    expect(after(3000)).toBeGreaterThan(R.temper.cross);
    S.rival!.temper = -50;
    expect(envious(S)).toBe(false);
  });
  it('the same deed counts half as much each time, until a day has gone by', () => {
    const sim = reds(), Rv = sim.S.rival!;
    regard(sim, 'food');
    expect(Rv.temper).toBeCloseTo(5);
    regard(sim, 'food');
    expect(Rv.temper).toBeCloseTo(7.5);
    sim.S.t += DAY + 1;
    regard(sim, 'food');
    expect(Rv.temper).toBeCloseTo(12.5);
  });
  it('goes up with gifts and healing, and down with fire, thrown people and stolen ones', () => {
    const after = (f: (sim: Sim) => void) => {
      const sim = reds();
      f(sim);
      return sim.S.rival!.temper;
    };
    const give = (sim: Sim) => {
      sim.S.held = { k: 'food', n: 25 };
      sim.drop(66.5, 60.5, false);
    };
    expect(after(give)).toBeGreaterThan(3);
    expect(after((sim) => hurl(sim, 'heal', 66, 61))).toBeGreaterThan(3);
    expect(after((sim) => hurl(sim, 'fire', 66, 61))).toBeLessThan(-5);
    const carry = (thrown: boolean) => (sim: Sim) => {
      newHome(sim, 58, 52, 3).lv = 4;
      const v = mkV(sim, 'settler', 58.5, 54.5, { tribe: 1 });
      sim.S.vills.push(v);
      expect(inInfluence(sim.S, 58.5, 54.5)).toBe(true);
      sim.grab(v.id);
      sim.drop(thrown ? 40 : 12, thrown ? 40 : 12, thrown);
    };
    expect(after(carry(false))).toBeLessThan(-3);
    expect(after(carry(true))).toBeLessThan(-3);
  });
  it('has a word for it', () => {
    expect([-80, -30, 0, 60].map((t) => feels(reds(t).S))).toEqual(['hate', 'angry', 'wary', 'friend']);
  });
  it('a tribe that hates you is hard to impress, and one that likes you is easy', () => {
    const got = [-100, 0, 100].map((t) => {
      const sim = reds(t), b = red(sim, 66, 60);
      hurl(sim, 'water', 66, 62);
      return b.bel;
    });
    expect(got[0]).toBeCloseTo(BALANCE.impressBless * 0.5, 0);
    expect(got[2]).toBeCloseTo(BALANCE.impressBless * 1.5, 0);
  });
  it('nobody of a tribe that hates you stays where you put them', () => {
    const sim = reds(-90), S = sim.S;
    newHome(sim, 58, 52, 3).lv = 4;
    const v = mkV(sim, 'settler', 58.5, 54.5, { tribe: 1 });
    S.vills.push(v);
    sim.grab(v.id);
    sim.drop(12, 14, false);
    expect(v.tribe).toBe(1);
    const d = tdist(v.x, v.y, 60, 60);
    run(sim, 20);
    expect(tdist(v.x, v.y, 60, 60)).toBeLessThan(d - 10);
  });
  it('a home won by dread makes them angrier than one won by love', () => {
    const t = (fear: number) => {
      const sim = reds(), b = red(sim, 66, 60);
      b.bel = 100;
      b.fear = fear;
      convertHome(sim, b);
      return sim.S.rival!.temper;
    };
    expect(t(80)).toBeLessThan(t(0));
    expect(t(0)).toBeLessThan(0);
  });
  it('a world saved before they had a temper opens, wary', () => {
    const sim = reds(), o = JSON.parse(serialize(sim.S));
    for (const k of ['temper', 'told', 'raidIn', 'giftIn', 'talkIn']) delete o.rival[k];
    const S = deserialize(JSON.stringify(o))!;
    new Sim(S);
    expect(S.rival!.temper).toBe(R.temper.rest);
    expect(S.rival!.raidIn).toBeGreaterThan(DAY);
  });
});

describe('their elder', () => {
  const talk = (temper = 0) => {
    const sim = reds(temper), S = sim.S, b = red(sim, 77, 60);
    const old = mkV(sim, 'settler', 62, 63, { tribe: 1, born: bornAgo(S, 58) });
    S.vills.push(old);
    b.by = { water: 30, heal: 30 };
    b.bel = 60;
    S.rival!.talkIn = 1;
    return { sim, S, b, old };
  };
  it('goes to a home that wavers, stands at its door and talks it round', () => {
    const { sim, S, b, old } = talk();
    run(sim, 2);
    expect(S.rival!.speaker).toBe(old.id);
    expect(old.trip?.why).toBe('talk');
    let least = 100, near = 99;
    for (let i = 0; i < 60; i++) {
      run(sim, 1);
      if (old.trip?.st === 'stay') near = Math.min(near, tdist(old.x, old.y, b.x + 0.5, b.y + 0.5));
      least = Math.min(least, b.bel);
    }
    expect(near).toBeLessThan(2.5);
    // (that is more than it would have forgotten by itself in the time)
    expect(least).toBeLessThan(60 + beliefRate(S, b) * 50 - R.elder.talk * R.elder.takes * 0.7);
    expect(old.trip).toBeUndefined();
  });
  it('a wonder beside them ends the talk', () => {
    const { sim, b, old } = talk();
    for (let i = 0; i < 90 && old.trip?.st !== 'stay'; i++) run(sim, 0.5);
    expect(old.trip?.st).toBe('stay');
    hurl(sim, 'verdant', 77, 61);
    const was = b.bel;
    run(sim, 5);
    expect(old.trip?.st).not.toBe('stay');
    expect(b.bel).toBeGreaterThan(was - 5 * 0.4);
  });
  it('leaves friends alone, and homes nobody has won yet', () => {
    const { sim, old } = talk(70);
    run(sim, 10);
    expect(old.trip).toBeUndefined();
    const two = talk();
    two.b.by = { water: 20 };
    two.b.bel = 20;
    run(two.sim, 10);
    expect(two.old.trip).toBeUndefined();
  });
  it('is the oldest who can still walk that far, and not a child', () => {
    const { sim, S } = talk();
    run(sim, 2);
    const who = S.vills.find((v) => v.id === S.rival!.speaker)!;
    expect(years(S, who)).toBeGreaterThanOrEqual(40);
  });
});

describe('the Red tribe and your hand', () => {
  const stops = (temper: number) => {
    const sim = reds(temper), b = red(sim, 77, 60), v = mkV(sim, 'resident', 77.5, 62.5, { tribe: 1, home: b.id });
    v.born = bornAgo(sim.S, 30);
    sim.S.vills.push(v);
    b.pop = 1;
    sim.S.t = DAY * 5.4;
    let met = false;
    for (let i = 0; i < 200; i++) {
      v.in = false;
      sim.handGround = [v.x + 1, v.y];
      sim.tick();
      met ||= v.hail > 0;
    }
    return met;
  };
  it('they stop for it when they hate you or like you, and otherwise go about their day', () => {
    expect([stops(-90), stops(-5), stops(70)]).toEqual([true, false, true]);
  });
});
