import { describe, expect, it } from 'vitest';
import { BALANCE } from './balance';
import { dailyPower, prayerPower } from './belief';
import { ADULT, years } from './people';
import { hungry } from './hunger';
import { bannerSays, bannerSpot, mayCall, atVigil } from './prayer';
import { QUESTS, remapQuest } from './quests';
import { Sim } from './sim';
import { deserialize, serialize } from './save';
import { centreX, centreY, hearth, newHome, placeStruct, storeSpots } from './village';
import { DAY, idx, tdist, type Vill } from './world';
import { emptyState } from './worldgen';

const P = BALANCE.prayer;

/** `homes` homes of four grown people round a Hearth, in the middle of the morning, with plenty to eat. */
function village(homes = 20): Sim {
  const S = emptyState(9);
  S.h.fill(2);
  S.t = DAY * 4 + DAY * 0.32;
  const sim = new Sim(S);
  placeStruct(sim, 'hearth', 60, 60, 1);
  for (let i = 0; i < homes; i++) {
    const a = (i / homes) * 6.28, r = i % 2 ? 8 : 11;
    newHome(sim, Math.round(60 + Math.cos(a) * r), Math.round(60 + Math.sin(a) * r), 4, 0);
  }
  S.vills.forEach((v, i) => {
    v.born = S.t - BALANCE.year * ADULT - BALANCE.grownYear * (4 + (i % 20));
    v.baby = 0;
    v.arms = false;
  });
  S.food = 900;
  sim.tick();
  return sim;
}
const run = (sim: Sim, s: number, each?: () => void) => {
  for (let i = 0; i < s * 10; i++) {
    sim.S.food = Math.max(sim.S.food, 500);
    sim.tick();
    each?.();
  }
};
const kneeling = (sim: Sim) => sim.S.vills.filter((v) => v.vigil && v.st === 'pray' && !v.mv);
const at = (v: Vill) => v.vigil!;

describe('what prayer is worth', () => {
  it('counts only so many believers through the day, so a small village plays as it always did', () => {
    const { S } = village(2);
    S.belief = P.trickle * 0.8;
    expect(dailyPower(S)).toBeCloseTo(BALANCE.faithBase + S.belief * BALANCE.faithPerBelief);
    S.belief = P.trickle;
    const most = dailyPower(S);
    S.belief = P.trickle * 10;
    expect(dailyPower(S)).toBeCloseTo(most);
  });

  it('comes many times faster in a big village at prayer than in one going about its day', () => {
    const { S } = village(2);
    S.belief = 600;
    S.praying = 150;
    expect(prayerPower(S)).toBeGreaterThan(dailyPower(S) * 4);
  });
});

describe('the prayer banner', () => {
  it('stands beside the Hearth, clear of it and of the store', () => {
    const { S } = village(4), H = hearth(S)!, b = bannerSpot(S)!;
    expect(tdist(b.x, b.y, centreX(H), centreY(H))).toBeGreaterThan(1.3);
    for (const s of storeSpots(S)) expect(tdist(b.x, b.y, s.x, s.y)).toBeGreaterThan(1);
  });

  it('calls nobody while it is down', () => {
    const sim = village();
    run(sim, 20);
    expect(sim.S.vills.some((v) => v.vigil)).toBe(false);
  });

  it('calls a quarter of those who can come at half way, and half at the top', () => {
    for (const level of [1, 2] as const) {
      const sim = village();
      expect(sim.callToPrayer(level)).toBe(true);
      run(sim, 25);
      const can = sim.S.vills.filter((v) => atVigil(v) || mayCall(sim.S, v)).length;
      expect(kneeling(sim).length / can).toBeGreaterThan(P.shares[level] * 0.8);
      expect(kneeling(sim).length / can).toBeLessThan(P.shares[level] * 1.2);
      expect(sim.S.praying).toBeGreaterThanOrEqual(kneeling(sim).length * 0.8);
    }
  });

  it('gives each a place of their own round the fire, on clear ground, and they face it', () => {
    const sim = village(), S = sim.S, H = hearth(S)!, pole = bannerSpot(S)!;
    sim.callToPrayer(2);
    run(sim, 25);
    const folk = kneeling(sim);
    expect(folk.length).toBeGreaterThan(25);
    for (const v of folk) {
      expect(sim.bmap[idx(Math.floor(v.x), Math.floor(v.y))]).toBeFalsy();
      expect(tdist(v.x, v.y, at(v).x, at(v).y)).toBeLessThan(0.1);
      expect(tdist(v.x, v.y, pole.x, pole.y)).toBeGreaterThan(0.35);
      const to = Math.atan2(centreY(H) - v.y, centreX(H) - v.x);
      expect(Math.cos(v.face - to)).toBeGreaterThan(0.95);
      for (const o of folk) if (o !== v) expect(tdist(v.x, v.y, o.x, o.y)).toBeGreaterThan(0.4);
    }
  });

  it('never calls children, mothers with babies, the grieving or the dying', () => {
    const sim = village(), S = sim.S, spared: Vill[] = [];
    S.vills.forEach((v, i) => {
      if (i % 5 === 0) v.born = S.t - BALANCE.year * 8;
      else if (i % 5 === 1) v.arms = true;
      else if (i % 5 === 2) v.grief = 500;
      else return;
      spared.push(v);
    });
    sim.callToPrayer(2);
    run(sim, 30, () => {
      for (const v of spared) v.arms ||= spared.indexOf(v) % 3 === 1;
      expect(spared.some((v) => v.vigil && years(S, v) < ADULT)).toBe(false);
    });
    expect(kneeling(sim).length).toBeGreaterThan(0);
    expect(spared.filter((v) => v.grief > 0 || v.arms).some((v) => v.vigil)).toBe(false);
  });

  it('lets them go when they are tired, and does not call them again until they have rested', () => {
    const sim = village(), gone = new Map<number, number>(), was = new Set<number>(), gaps: number[] = [];
    sim.S.t = DAY * 4 + DAY * 0.25;
    sim.callToPrayer(2);
    let sum = 0, n = 0;
    for (let i = 0; i < 300 * 10; i++) {
      // (an endless morning)
      if (sim.S.t > DAY * 4 + DAY * 0.6) {
        const back = DAY * 0.3;
        sim.S.t -= back;
        for (const v of sim.S.vills) v.tired -= back;
        for (const [id, t] of gone) gone.set(id, t - back);
      }
      sim.S.food = 900;
      sim.tick();
      // (babies are born all the while: count only those who could be called)
      if (i > 100 * 10 && i % 10 === 0) (sum += kneeling(sim).length), (n += sim.S.vills.filter((v) => v.vigil || v.tired > sim.S.t || mayCall(sim.S, v)).length);
      for (const v of sim.S.vills) {
        if (!v.vigil && was.delete(v.id)) gone.set(v.id, sim.S.t);
        else if (v.vigil && !was.has(v.id)) {
          if (gone.has(v.id)) gaps.push(sim.S.t - gone.get(v.id)!);
          was.add(v.id);
        }
      }
    }
    expect(gaps.length).toBeGreaterThan(20);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(P.rest - 1);
    const share = sum / n;
    expect(share).toBeGreaterThan(0.15);
    expect(share).toBeLessThan(0.4); // the top height is for a push, not for all day
  });

  it('cannot be tricked by pulling it down and up again', () => {
    const sim = village();
    sim.callToPrayer(2);
    run(sim, 45);
    const tired = kneeling(sim);
    sim.callToPrayer(0);
    run(sim, 1);
    sim.callToPrayer(2);
    run(sim, 5);
    expect(tired.filter((v) => v.vigil).length).toBe(0);
  });

  it('keeps up a quarter all day by turns', () => {
    const sim = village(30);
    sim.S.t = DAY * 4 + DAY * 0.31;
    sim.callToPrayer(1);
    run(sim, 20);
    let least = 1e9;
    run(sim, 35, () => (least = Math.min(least, kneeling(sim).length)));
    expect(least).toBeGreaterThan(sim.S.vills.length * 0.12);
  });

  it('calls the hungry last', () => {
    const sim = village(), S = sim.S;
    S.wants.food = 1;
    sim.callToPrayer(1);
    for (let i = 0; i < 80; i++) {
      S.food = 0;
      S.wants.food = 0.8;
      sim.tick();
    }
    const called = S.vills.filter((v) => v.vigil).length;
    expect(called).toBeGreaterThan(8);
    expect(S.vills.filter((v) => v.vigil && hungry(S, v)).length).toBeLessThan(called * 0.35);
  });

  it('gives way to a festival and to the night', () => {
    const sim = village();
    sim.callToPrayer(2);
    run(sim, 15);
    expect(sim.S.vills.some((v) => v.vigil)).toBe(true);
    sim.S.fest = 20;
    run(sim, 1);
    expect(sim.S.vills.some((v) => v.vigil)).toBe(false);
    const late = village();
    late.S.t = DAY * 4 + DAY * 0.85;
    late.callToPrayer(2);
    run(late, 10);
    expect(late.S.vills.some((v) => v.vigil)).toBe(false);
  });

  it('sends them back to their work when it comes down, still in the same trade', () => {
    const sim = village(), S = sim.S, farm = placeStruct(sim, 'farm', 64, 60, 1), hands = S.vills.slice(0, 3);
    for (const v of S.vills) if (!hands.includes(v)) v.born = S.t; // only they can be called
    for (const v of hands) Object.assign(v, { type: 'worker', role: 'farmer', job: farm.id, in: false, x: 63, y: 63 });
    sim.callToPrayer(2);
    run(sim, 12);
    const called = hands.filter((v) => v.vigil);
    expect(called.length).toBeGreaterThan(0);
    sim.callToPrayer(0);
    run(sim, 8);
    for (const v of called) {
      expect(v.vigil).toBeUndefined();
      expect(v.role).toBe('farmer');
      expect(v.job).toBe(farm.id);
      expect(v.st).not.toBe('pray');
    }
    // (sent home before they were tired, they are ready again sooner)
    sim.callToPrayer(2);
    run(sim, 30);
    expect(hands.some((v) => v.vigil)).toBe(true);
  });

  it('forgets somebody the hand picks up', () => {
    const sim = village();
    sim.callToPrayer(2);
    run(sim, 15);
    const v = kneeling(sim)[0]!;
    expect(sim.grab(v.id)).toBe(true);
    expect(v.vigil).toBeUndefined();
  });

  it('sends those who live by a Shrine to that instead', () => {
    const sim = village(), S = sim.S, shrine = placeStruct(sim, 'shrine', 71, 60, 1);
    sim.callToPrayer(2);
    run(sim, 20);
    const there = kneeling(sim).filter((v) => tdist(v.x, v.y, centreX(shrine), centreY(shrine)) < 4);
    expect(there.length).toBeGreaterThan(2);
    expect(S.vills.length).toBeGreaterThan(0);
  });

  it('can only be pulled where there is a Hearth, and only to its three heights', () => {
    const sim = new Sim(emptyState(3));
    expect(sim.callToPrayer(1)).toBe(false);
    const v = village(2);
    expect(v.callToPrayer(3 as 2)).toBe(false);
    expect(v.S.call).toBe(0);
  });

  it('is kept in a save, and older worlds open with it down', () => {
    const sim = village(4);
    sim.callToPrayer(2);
    run(sim, 10);
    const o = JSON.parse(serialize(sim.S));
    expect(deserialize(JSON.stringify(o))!.call).toBe(2);
    delete o.call;
    expect(deserialize(JSON.stringify(o))!.call).toBe(0);
  });
});

describe('where they kneel', () => {
  it('a few people kneel together before the fire, not scattered all round it', () => {
    const sim = village(3), S = sim.S;
    sim.callToPrayer(2);
    run(sim, 25);
    const at = S.vills.filter((v) => v.vigil && v.st === 'pray');
    expect(at.length).toBeGreaterThan(3);
    for (const v of at) expect(Math.min(...at.filter((o) => o !== v).map((o) => tdist(o.x, o.y, v.x, v.y)))).toBeLessThan(1);
  });
});

describe('what ends a prayer', () => {
  it('lets go of somebody whose last walk begins, or who is taken indoors', () => {
    const sim = village();
    sim.callToPrayer(2);
    run(sim, 25);
    const [a, b] = sim.S.vills.filter((v) => v.vigil && v.st === 'pray');
    a!.end = BALANCE.farewell * 3;
    b!.in = true;
    run(sim, 2);
    expect(a!.vigil).toBeUndefined();
    expect(!!b!.vigil && b!.in).toBe(false); // (called out again, perhaps, but never both)
  });
});

describe('elders who decide for themselves', () => {
  const led = () => {
    const sim = village();
    sim.setHands('them');
    sim.S.belief = 60;
    return sim;
  };
  it('raise it when power is low and there is food, and lower it when there is plenty', () => {
    const sim = led();
    sim.S.faith = 5;
    run(sim, 10);
    expect(sim.S.call).toBeGreaterThan(0);
    sim.S.faith = 999;
    run(sim, 10);
    expect(sim.S.call).toBe(0);
  });
  it('leave it down in a hungry village, and leave it to you in the other two ways', () => {
    const sim = led();
    for (let i = 0; i < 100; i++) {
      sim.S.faith = 5;
      sim.S.food = 0;
      sim.S.wants.food = 0.9;
      sim.tick();
    }
    expect(sim.S.call).toBe(0);
    const mine = village();
    mine.S.faith = 0;
    run(mine, 10);
    expect(mine.S.call).toBe(0);
  });
  it('let you have your way for a while when you have pulled it yourself', () => {
    const sim = led();
    sim.S.faith = 5;
    sim.callToPrayer(0);
    run(sim, 10, () => (sim.S.faith = 5));
    expect(sim.S.call).toBe(0);
  });
});

describe('what is said about it', () => {
  it('tells the world outside when the banner changes height, and only then', () => {
    const sim = village();
    sim.drain();
    sim.callToPrayer(1);
    sim.callToPrayer(1);
    sim.callToPrayer(0);
    expect(sim.drain().filter((e) => e.k === 'call')).toEqual([{ k: 'call', level: 1, was: 0 }, { k: 'call', level: 0, was: 1 }]);
  });
  it('says what the banner is asking, and why nobody comes', () => {
    const sim = village();
    expect(bannerSays(sim.S)).toMatch(/pull it up/i);
    sim.callToPrayer(1);
    run(sim, 30);
    expect(bannerSays(sim.S)).toMatch(/\d+ of your people/);
    sim.S.t = Math.floor(sim.S.t / DAY) * DAY + DAY * 0.95;
    expect(bannerSays(sim.S)).toMatch(/morning/);
    sim.S.t = Math.floor(sim.S.t / DAY) * DAY + DAY * 0.4;
    sim.S.fest = 20;
    expect(bannerSays(sim.S)).toMatch(/festival/);
  });
});

describe('the quest that shows you the banner', () => {
  const at = QUESTS.findIndex((q) => q.id === 'prayer');
  it('comes right after belief is explained, and is met by pulling it up', () => {
    expect(QUESTS[at - 1]?.id).toBe('belief');
    const sim = village();
    expect(QUESTS[at]!.ok(sim.S)).toBe(false);
    sim.callToPrayer(0);
    expect(QUESTS[at]!.ok(sim.S)).toBe(false);
    sim.callToPrayer(1);
    sim.callToPrayer(0);
    expect(QUESTS[at]!.ok(sim.S)).toBe(true);
  });
  it('is not met by the elders pulling it for you', () => {
    const sim = village();
    sim.setHands('them');
    sim.S.faith = 0;
    run(sim, 5);
    expect(sim.S.call).toBe(1);
    expect(QUESTS[at]!.ok(sim.S)).toBe(false);
  });
  it('leaves older saves at the quest they were on', () => {
    const was = ['pet', 'hello', 'drop', 'match', 'throw', 'room', 'family', 'neighbours', 'builder', 'farmer', 'road', 'timber', 'goodpet', 'pen', 'belief', 'village'];
    expect(QUESTS[remapQuest(was.indexOf('village'), 5)]!.id).toBe('village');
    expect(QUESTS[remapQuest(was.indexOf('belief'), 5)]!.id).toBe('belief');
  });
});
