import { describe, expect, it } from 'vitest';
import { BALANCE } from './balance';
import { powerCap } from './belief';
import { whyNot } from './building';
import { bathing, comfortNear, earned, pitReady } from './comfort';
import { stepFields } from './fields';
import { landGoal } from './land';
import { ADULT } from './people';
import { deserialize, serialize } from './save';
import { Sim, homeGrowth } from './sim';
import { centreX, centreY, land, newHome, placeStruct, sizeOf, wayOf, willing } from './village';
import { DAY, idx, tdist, type Struct, type Vill } from './world';
import { emptyState } from './worldgen';

const K = BALANCE.comfort;

/** A few homes of grown people round a Hearth, in the morning, with plenty to eat. */
function village(homes = 6): Sim {
  const S = emptyState(9);
  S.h.fill(2);
  S.t = DAY * 4 + DAY * 0.32;
  const sim = new Sim(S);
  placeStruct(sim, 'hearth', 60, 60, 1);
  for (let i = 0; i < homes; i++) {
    const a = (i / homes) * 6.28;
    newHome(sim, Math.round(61 + Math.cos(a) * 7), Math.round(61 + Math.sin(a) * 7), 4, 0);
  }
  S.vills.forEach((v, i) => {
    v.born = S.t - BALANCE.year * ADULT - BALANCE.grownYear * (4 + (i % 20));
    v.bel = 60;
    v.lean = 0;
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
/** By the nearest home to (x, y): one of its people, kept out of doors there. */
const neighbour = (sim: Sim, s: Struct): Vill => [...sim.S.vills].sort((a, b) => tdist(a.x, a.y, centreX(s), centreY(s)) - tdist(b.x, b.y, centreX(s), centreY(s)))[0]!;
const mean = (sim: Sim, f: (v: Vill) => number) => sim.S.vills.reduce((n, v) => n + f(v), 0) / sim.S.vills.length;
/** Put somebody down on a building. */
const dropOn = (sim: Sim, v: Vill, s: Struct) => {
  sim.S.vills.splice(sim.S.vills.indexOf(v), 1);
  land(sim, { k: 'v', v }, centreX(s), centreY(s), false);
};

describe('a Well and a Spike', () => {
  it('stand on a single tile, and anybody may have one', () => {
    const sim = village();
    expect(whyNot(sim, 'well', 63, 63)).toBe('');
    sim.build('well', 63, 63);
    sim.build('spike', 58, 63);
    expect(sim.S.structs.filter((s) => s.k !== 'hearth').map((s) => [s.k, sizeOf(s)])).toEqual([['well', 1], ['spike', 1]]);
  });
  it('bring the people round them to love, or to dread', () => {
    const feel = (k: 'well' | 'spike' | null) => {
      const sim = village();
      if (k) placeStruct(sim, k, 63, 63, 1);
      run(sim, 90);
      return mean(sim, (v) => v.lean);
    };
    const plain = feel(null);
    expect(feel('well')).toBeGreaterThan(plain + 0.1);
    expect(feel('spike')).toBeLessThan(plain - 0.1);
  });
  it('never take anybody further than they go, nor back from there', () => {
    const sim = village();
    placeStruct(sim, 'well', 63, 63, 1);
    for (const v of sim.S.vills) v.lean = 0.95;
    run(sim, 30);
    expect(mean(sim, (v) => v.lean)).toBeGreaterThan(0.9);
    expect(mean(sim, (v) => v.lean)).toBeLessThanOrEqual(0.95);
  });
  it('do no more in a heap than one alone: only the nearest counts', () => {
    const feel = (n: number) => {
      const sim = village();
      for (let i = 0; i < n; i++) placeStruct(sim, 'spike', 58 + i * 2, 64, 1);
      run(sim, 40);
      return Math.min(...sim.S.vills.map((v) => v.lean));
    };
    expect(feel(5)).toBeCloseTo(feel(1), 1);
  });
  it('are nothing until they are finished', () => {
    const sim = village(), s = placeStruct(sim, 'spike', 63, 63, 0.5);
    expect(comfortNear(sim.S, 63, 63)).toBeNull();
    s.prog = 1;
    expect(comfortNear(sim.S, 63, 63)?.k).toBe('spike');
    expect(comfortNear(sim.S, 90, 90)).toBeNull();
  });
  it('mark the ground they stand on, whatever the village feels', () => {
    const sim = village();
    placeStruct(sim, 'spike', 90, 90, 1);
    placeStruct(sim, 'well', 90, 30, 1);
    const goal = landGoal(sim.S);
    expect(goal[idx(91, 91)]).toBeLessThan(-30);
    expect(goal[idx(91, 31)]).toBeGreaterThan(30);
  });
});

describe('what each is good for', () => {
  it('a Spike has those who work near it work faster, and children stay away from its shadow', () => {
    const sim = village(), S = sim.S, farm = placeStruct(sim, 'farm', 70, 60, 1), v = S.vills[0]!, b = S.homes[0]!;
    Object.assign(v, { type: 'worker', role: 'farmer', job: farm.id });
    const births = homeGrowth(S, b, 1);
    run(sim, 2);
    expect(willing(S, v)).toBe(1);
    placeStruct(sim, 'spike', 73, 60, 1);
    placeStruct(sim, 'spike', b.x + 2, b.y, 1);
    run(sim, 2);
    expect(willing(S, v)).toBe(K.spike.will);
    expect(homeGrowth(S, b, 1)).toBeCloseTo(births * K.spike.births);
  });
  it('a Well keeps winter off the wheat near it', () => {
    const grown = (well: boolean) => {
      const sim = village(), S = sim.S;
      S.t = DAY * 3 * 4 - DAY * 0.6; // the last season of the year
      placeStruct(sim, 'farm', 70, 60, 1);
      if (well) placeStruct(sim, 'well', 73, 60, 1);
      sim.tick();
      const t = [...sim.crops][0]!;
      S.grown[t] = 0;
      for (let i = 0; i < 20; i++) stepFields(sim, 1);
      return S.grown[t]!;
    };
    expect(grown(true) / grown(false)).toBeCloseTo(K.well.winter / BALANCE.farmSeason[3]!, 1);
  });
});

describe('the Baths and the Pit', () => {
  it('are for a god whose nature has earned them', () => {
    const sim = village(), S = sim.S;
    expect([earned(S, 'baths'), earned(S, 'pit'), earned(S, 'well')]).toEqual([false, false, true]);
    expect(whyNot(sim, 'baths', 63, 63)).toContain('kind');
    expect(whyNot(sim, 'pit', 63, 63)).toContain('cruel');
    S.tier = 1;
    expect([earned(S, 'baths'), earned(S, 'pit')]).toEqual([true, false]);
    S.tier = -1;
    expect([earned(S, 'baths'), earned(S, 'pit')]).toEqual([false, true]);
    expect(whyNot(sim, 'pit', 63, 63)).toBe('');
  });
  it('people off work go to bathe, and their fear washes off', () => {
    const sim = village(), S = sim.S, s = placeStruct(sim, 'baths', 63, 63, 1);
    S.tier = S.nature = 1;
    for (const v of S.vills) [v.lean, v.tired] = [-0.5, S.t + 500];
    let bathed = 0;
    run(sim, 60, () => {
      bathed = Math.max(bathed, S.vills.filter((v) => !v.mv && v.st === 'bathe' && tdist(v.x, v.y, centreX(s), centreY(s)) < 1.9).length);
    });
    expect(bathed).toBeGreaterThan(1);
    expect(Math.max(...S.vills.map((v) => v.lean))).toBeGreaterThan(-0.1);
    expect(Math.min(...S.vills.map((v) => v.tired))).toBeLessThan(S.t + 400);
  });
  it('the Pit gives a quarter of all the power you can hold, and gives them back', () => {
    const sim = village(), S = sim.S, pit = placeStruct(sim, 'pit', 63, 63, 1), v = neighbour(sim, pit);
    S.tier = S.nature = -1;
    S.faith = 0;
    const cap = powerCap(S), n = S.vills.length, family = S.vills.find((o) => o.home === v.home && o !== v)!, was = family.bel;
    dropOn(sim, v, pit);
    expect(S.faith).toBeCloseTo(cap * K.pit.power, 0);
    expect([S.vills.length, S.below]).toEqual([n - 1, [v]]);
    expect(family.bel).toBeLessThan(was);
    run(sim, K.pit.down - 2);
    expect(S.below).toEqual([v]);
    run(sim, 4);
    expect([S.below.length, S.vills.includes(v)]).toEqual([0, true]);
    expect(v.lean).toBeLessThan(-0.6);
    expect(willing(S, v)).toBe(K.spike.will);
  });
  it('takes nobody while it rests, and never a child, nor the dying', () => {
    const sim = village(), S = sim.S, pit = placeStruct(sim, 'pit', 63, 63, 1), [a, b, kid, old] = S.vills as [Vill, Vill, Vill, Vill];
    S.tier = S.nature = -1;
    S.faith = 0;
    kid.born = S.t - BALANCE.year * 6;
    old.end = 60;
    dropOn(sim, kid, pit);
    dropOn(sim, old, pit);
    expect([S.faith, S.below.length]).toEqual([0, 0]);
    expect(pitReady(S, pit)).toBe(true);
    dropOn(sim, a, pit);
    const got = S.faith;
    expect(pitReady(S, pit)).toBe(false);
    dropOn(sim, b, pit);
    expect([S.faith, S.below]).toEqual([got, [a]]);
    S.below = [];
    S.t += K.pit.rest + 1;
    expect(pitReady(S, pit)).toBe(true);
  });
  it('lets them out when it is taken down, and remembers them in a save', () => {
    const sim = village(), S = sim.S, pit = placeStruct(sim, 'pit', 63, 63, 1), v = S.vills[0]!;
    S.tier = S.nature = -1;
    dropOn(sim, v, pit);
    const again = deserialize(serialize(S))!;
    expect([again.vills.some((o) => o.id === v.id), again.below.map((o) => o.pit)]).toEqual([false, [v.pit]]);
    S.structs = S.structs.filter((s) => s !== pit);
    run(sim, 1);
    expect(S.vills).toContain(v);
    expect(v.pit).toBeUndefined();
  });
  it('is boarded over for a god who has turned kind', () => {
    const sim = village(), S = sim.S, pit = placeStruct(sim, 'pit', 63, 63, 1), v = S.vills[0]!;
    S.faith = 0;
    dropOn(sim, v, pit);
    expect([S.faith, S.below.length, S.vills.includes(v)]).toEqual([0, 0, true]);
  });
});

describe('a busy pool', () => {
  it('has a good few people in it by day, in a village of fifty or so', () => {
    const sim = village(14), s = placeStruct(sim, 'baths', 63, 62, 1);
    sim.S.nature = 0.6;
    sim.S.tier = 1;
    let seats = 0, n = 0;
    run(sim, 70, () => { n++; seats += sim.S.vills.filter((v) => v.st === 'bathe' && !v.mv).length; });
    expect(sim.S.vills.length).toBeGreaterThan(30);
    expect(s.prog).toBe(1);
    expect(seats / n).toBeGreaterThan(4);
  });
});

describe('where they bathe', () => {
  it('some sit round the rim, clear of the posts, and some go right in, none of them in each other\'s lap', () => {
    const sim = village(14), s = placeStruct(sim, 'baths', 63, 62, 1), at: Vill[] = [];
    sim.S.nature = 0.6;
    sim.S.tier = 1;
    const cx = centreX(s), cy = centreY(s), front = Math.PI / 2 - wayOf(s);
    let inside = 0, rim = 0, near = 9;
    run(sim, 70, () => {
      at.length = 0;
      at.push(...sim.S.vills.filter((v) => bathing(v)));
      for (const v of at) {
        const r = tdist(v.x, v.y, cx, cy), off = Math.atan2(v.y - cy, v.x - cx) - front;
        if (r < 0.5) inside++;
        else {
          rim++;
          expect(Math.abs(Math.atan2(Math.sin(off), Math.cos(off)))).toBeLessThan(1.6);
        }
        for (const o of at) if (o !== v) near = Math.min(near, tdist(v.x, v.y, o.x, o.y));
      }
    });
    expect(inside).toBeGreaterThan(50);
    expect(rim).toBeGreaterThan(inside);
    expect(near).toBeGreaterThan(0.26);
  });
  it('flowers are cleared from where something is built', () => {
    const sim = village(), t = idx(64, 64);
    sim.S.flower[t] = 2;
    placeStruct(sim, 'pit', 63, 63, 0);
    expect(sim.S.flower[t]).toBe(0);
  });
});

describe('being told', () => {
  it('when a building of ours is finished', () => {
    const sim = village(), s = placeStruct(sim, 'well', 64, 64, 0.999);
    s.got = 99;
    const built: string[] = [];
    run(sim, 60, () => sim.drain().forEach((e) => e.k === 'built' && built.push(e.what)));
    expect(built).toEqual(['well']);
  });
  it('a god who has earned the Baths or the Pit hears it by name, with the miracle', () => {
    for (const [nature, name] of [[0.6, 'Baths'], [-0.6, 'Pit']] as const) {
      const sim = village();
      sim.S.nature = nature;
      sim.S.tier = 0;
      const said: string[] = [];
      run(sim, 2, () => sim.drain().forEach((e) => e.k === 'toast' && said.push(e.msg)));
      expect(said.filter((m) => m.startsWith('A gift for')).join()).toContain(name);
    }
  });
});
