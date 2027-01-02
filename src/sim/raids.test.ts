import { describe, expect, it } from 'vitest';
import { BALANCE } from './balance';
import { bornAgo, years } from './people';
import { basket, raiders, raidUnderWay } from './raids';
import { hash2 } from './rng';
import { convertHome, goOut } from './village';
import { newRival } from './rival';
import { deserialize, serialize } from './save';
import { Sim } from './sim';
import { centreX, centreY, hearth, mkV, newHome, placeStruct } from './village';
import { emptyState } from './worldgen';
import { DAY, TICK, idx, tdist, tod, type Vill } from './world';

const R = BALANCE.rivals;
/** A flat world: ours round (20, 20) with a full store, the Red tribe round (60, 60), and an angry mood. */
function two(temper = -40, food = 200): Sim {
  const S = emptyState(21);
  S.h.fill(2);
  S.t = DAY * 5.3;
  const sim = new Sim(S);
  placeStruct(sim, 'hearth', 20, 20, 1);
  placeStruct(sim, 'hearth', 60, 60, 1, 1);
  for (const [x, y] of [[66, 60], [66, 65], [60, 67], [70, 60]] as const) newHome(sim, x, y, 4, 1);
  for (let i = 0; i < 24; i++) S.vills.push(mkV(sim, 'settler', 58 + (i % 6) * 0.9, 56 + Math.floor(i / 6) * 0.8, { tribe: 1, born: bornAgo(S, 20 + i), sex: (i % 2) as 0 | 1 }));
  S.rival = newRival({ elder: 999, festIn: 9999, talkIn: 9999, temper, raidIn: 0 });
  S.food = food;
  S.popNow = 99;
  sim.sandbox = true;
  sim.drain();
  return sim;
}
const OURS = 45;
const crowd = (sim: Sim, lean = 0, n = OURS, x = 34, y = 34) => {
  for (let i = 0; i < n; i++) sim.S.vills.push(mkV(sim, 'settler', x + (i % 9) * 0.7, y + Math.floor(i / 9) * 0.7, { born: bornAgo(sim.S, 25), lean, bel: lean ? 80 : 20 }));
};
const run = (sim: Sim, s: number, each?: () => boolean | void) => {
  for (let i = 0; i < s / TICK; i++) {
    sim.tick();
    if (each?.()) return;
  }
};
const off = (sim: Sim): Vill[] => {
  run(sim, DAY, () => raiders(sim.S).length > 0);
  return raiders(sim.S);
};
/** On until the first of them is at the store. */
const arrive = (sim: Sim) => run(sim, DAY, () => raiders(sim.S).some((v) => v.trip!.st === 'stay'));
const over = (sim: Sim) => run(sim, DAY * 2, () => !raidUnderWay(sim.S));
const said = (sim: Sim) => sim.drain().flatMap((e) => (e.k === 'toast' ? [e.msg] : []));

describe('a raid', () => {
  it('a horn sounds, and a handful of grown-ups set out to be there at nightfall', () => {
    const sim = two();
    crowd(sim);
    const men = off(sim);
    expect(men.length).toBeGreaterThanOrEqual(R.raid.men[0]);
    expect(men.length).toBeLessThanOrEqual(R.raid.men[1]);
    for (const v of men) {
      expect(v.tribe).toBe(1);
      expect(years(sim.S, v)).toBeGreaterThanOrEqual(16);
      expect(years(sim.S, v)).toBeLessThan(50);
      expect(v.arms || v.baby > 0).toBe(false);
    }
    const ev = sim.drain();
    expect(ev.some((e) => e.k === 'raid' && e.ev === 'horn')).toBe(true);
    arrive(sim);
    expect(tod(sim.S.t)).toBeGreaterThan(0.78);
    expect(tod(sim.S.t)).toBeLessThan(0.97);
  });
  it('nobody who has set out is called indoors on the way past their own door', () => {
    const sim = two();
    crowd(sim);
    const v = off(sim)[0]!, b = sim.S.homes.find((h) => h.tribe === 1)!;
    Object.assign(v, { type: 'resident', home: b.id });
    const kin = sim.S.vills.filter((o) => o.tribe === 1 && !o.trip).slice(0, 3);
    for (const w of kin) Object.assign(w, { type: 'resident', home: b.id, in: true });
    let called = 0;
    for (let i = 0; i < 400; i++) {
      for (const w of kin) w.x = b.x + 9; // (they are not at the door)
      [v.x, v.y] = [b.x + 0.5, b.y + 0.5];
      goOut(sim, 0);
      if (v.in) called++;
    }
    expect(called).toBe(0);
  });
  it('takes a share of the store, carries it home, and never takes it all', () => {
    for (const food of [60, 200, 900]) {
      const sim = two(-90, food);
      crowd(sim);
      off(sim);
      const was = sim.S.food;
      arrive(sim);
      const there = sim.S.food;
      over(sim);
      const S = sim.S, took = S.rival!.took;
      expect(took, String(food)).toBeGreaterThan(5);
      expect(took).toBeLessThanOrEqual(there * R.raid.share + 0.01);
      expect(took).toBeLessThanOrEqual(R.raid.each * R.raid.men[1]);
      expect(was).toBeGreaterThan(0);
      expect(raiders(S)).toEqual([]);
      expect(S.vills.filter((v) => v.tribe === 1 && tdist(v.x, v.y, 60, 60) > 20)).toEqual([]);
    }
  });
  it('does not come to a hungry village, a young one, a small one, or from a tribe that is not angry', () => {
    const none = (f: (sim: Sim) => void, temper = -40) => {
      const sim = two(temper);
      crowd(sim);
      f(sim);
      run(sim, DAY * 0.9, () => raiders(sim.S).length > 0);
      expect(raiders(sim.S)).toEqual([]);
    };
    none((sim) => void (sim.S.food = 5));
    none((sim) => void (sim.S.t = DAY * 1.3));
    none((sim) => void sim.S.vills.splice(0, sim.S.vills.length, ...sim.S.vills.filter((v) => v.tribe === 1)));
    none(() => {}, 20);
  });
  it('goes round a lake, and over the sea if there is no other way', () => {
    const sim = two(), S = sim.S;
    for (let y = 0; y < 128; y++) for (const x of [40, 41, 42, 43, 44, 45, 90, 91, 92, 93, 94, 95]) S.h[idx(x, y)] = 0;
    for (let x = 0; x < 128; x++) for (const y of [90, 91, 92, 93, 94, 95]) S.h[idx(x, y)] = 0;
    crowd(sim, 0, OURS, 22, 26);
    off(sim);
    let sailed = false;
    run(sim, DAY, () => {
      if (raiders(S).some((v) => v.trip!.raft)) sailed = true;
      return raiders(S).some((v) => v.trip!.st === 'stay');
    });
    expect(sailed).toBe(true);
    over(sim);
    expect(S.rival!.took).toBeGreaterThan(0);
    expect(S.vills.filter((v) => v.tribe === 1 && tdist(v.x, v.y, 60, 60) > 20)).toEqual([]);
  });
  it('nobody is left turning on the spot beside a boulder', () => {
    for (const seed of [1, 2, 3, 4]) {
      const sim = two(-90), S = sim.S;
      crowd(sim, 0, OURS, 14, 24);
      for (let y = 26; y < 56; y++) for (let x = 24; x < 57; x++) if (hash2(x + seed * 131, y) % 9 === 0) S.rock[idx(x, y)] = 1;
      const men = off(sim);
      let gone = 0;
      const last = new Map(men.map((v) => [v.id, { x: v.x, y: v.y, t: S.t }]));
      run(sim, DAY, () => {
        for (const v of raiders(S)) {
          const m = last.get(v.id)!;
          if (v.trip!.st === 'stay' || v.trip!.t < 0 || tdist(v.x, v.y, m.x, m.y) > 0.5) Object.assign(m, { x: v.x, y: v.y, t: S.t });
          gone = Math.max(gone, S.t - m.t);
        }
        return !raidUnderWay(S);
      });
      expect(gone, String(seed)).toBeLessThan(6);
      expect(raidUnderWay(S), String(seed)).toBe(false);
    }
  });
  it('wades a brook, and only takes to a raft where the water is wide', () => {
    const sim = two(), S = sim.S;
    for (let i = 0; i < 128; i++) for (const c of [40, 41, 90, 91]) S.h[idx(c, i)] = S.h[idx(i, c)] = 0;
    crowd(sim, 0, OURS, 22, 26);
    off(sim);
    let wet = 0, raft = 0;
    run(sim, DAY, () => {
      for (const v of raiders(S)) if (S.h[idx(Math.floor(v.x), Math.floor(v.y))] === 0 && S.h[idx(Math.floor(v.x) + 1, Math.floor(v.y) + 1)] === 0) wet++, (raft += +!!v.trip!.raft);
      return raiders(S).some((v) => v.trip!.st === 'stay');
    });
    expect(wet).toBeGreaterThan(0);
    expect(raft).toBe(0);
  });
  it('leaves a store that is nearly empty alone', () => {
    const sim = two(-90, 60);
    crowd(sim);
    off(sim);
    sim.S.food = 24;
    run(sim, DAY * 2, () => {
      sim.S.food = 24;
      return !raidUnderWay(sim.S);
    });
    expect(sim.S.rival!.took).toBe(0);
    expect(said(sim).join()).toMatch(/nearly empty|empty baskets/);
  });
  it('is worth stopping: the bigger the village, the more they come for', () => {
    const S = two().S, holds = (pop: number) => ((S.popNow = pop), basket(S));
    expect(holds(60)).toBeLessThan(12);
    expect(holds(800)).toBeGreaterThan(holds(60) * 1.8);
    expect(holds(5000)).toBe(R.raid.eachMost);
  });
  it('they come away from the store one after another, not through each other', () => {
    const sim = two(-90), S = sim.S;
    crowd(sim);
    off(sim);
    let close = 0, all = 0;
    run(sim, DAY * 2, () => {
      const on = raiders(S).filter((v) => v.trip!.st === 'home' && v.mv);
      for (const [i, v] of on.entries()) for (const w of on.slice(i + 1)) all++, (close += +(tdist(v.x, v.y, w.x, w.y) < 0.24));
      return !raidUnderWay(S);
    });
    expect(all).toBeGreaterThan(100);
    expect(close / all).toBeLessThan(0.02);
  });
  it('saved with one of them in your hand, that one goes home', () => {
    const sim = two();
    crowd(sim);
    const v = off(sim)[0]!;
    sim.S.vills.splice(sim.S.vills.indexOf(v), 1);
    sim.S.held = { k: 'v', v };
    const again = deserialize(serialize(sim.S))!;
    expect(again.vills.find((o) => o.id === v.id)!.trip).toMatchObject({ st: 'home' });
    expect(v.trip!.st).toBe('go');
  });
  it('carries on from where it was when a saved world is opened again', () => {
    const sim = two();
    crowd(sim);
    const n = off(sim).length;
    run(sim, 20);
    const again = new Sim(deserialize(serialize(sim.S))!);
    expect(raiders(again.S).length).toBe(n);
    arrive(again);
    over(again);
    expect(again.S.rival!.took).toBeGreaterThan(0);
  });
  it('comes no more than every day and a half', () => {
    const sim = two(-100);
    crowd(sim);
    off(sim);
    const t = sim.S.t;
    over(sim);
    sim.S.rival!.temper = -100;
    run(sim, DAY * 3, () => ((sim.S.rival!.temper = -100), (sim.S.food = 200), raiders(sim.S).length > 0));
    expect(sim.S.t - t).toBeGreaterThan(DAY * R.raid.gap[0]);
  });
});

describe('what you can do about raiders', () => {
  const first = (S: Sim['S']): Vill => raiders(S).reduce((a, b) => (tdist(a.x, a.y, 20.5, 20.5) < tdist(b.x, b.y, 20.5, 20.5) ? a : b));
  const there = (temper = -40) => {
    const sim = two(temper);
    crowd(sim);
    off(sim);
    run(sim, DAY, () => raiders(sim.S).some((v) => tdist(v.x, v.y, 20.5, 20.5) < 7));
    return sim;
  };
  it('one in your hand lets the basket drop; set down gently they go home, and think better of you', () => {
    const sim = there(), S = sim.S;
    arrive(sim);
    run(sim, 5, () => raiders(S).some((v) => v.trip!.got > 0));
    const v = raiders(S).find((o) => o.trip!.got > 0)!, got = v.trip!.got, food = S.food, t = S.rival!.temper;
    expect(sim.grab(v.id)).toBe(true);
    expect(S.food).toBeCloseTo(food + got, 0);
    sim.drop(24, 24, false);
    expect(v.tribe).toBe(1);
    expect(S.rival!.temper).toBeGreaterThan(t + 2);
    over(sim);
    expect(tdist(v.x, v.y, 60, 60)).toBeLessThan(20);
  });
  it('thrown, they think worse of you, and run', () => {
    const sim = there(), S = sim.S, v = first(S), t = S.rival!.temper;
    expect(sim.grab(v.id)).toBe(true);
    sim.drop(30, 30, true);
    expect(S.rival!.temper).toBeLessThan(t - 3);
    expect(v.trip?.st).toBe('home');
  });
  it('food poured at their feet sends them home content', () => {
    const sim = there(), S = sim.S, v = raiders(S)[0]!, t = S.rival!.temper;
    S.held = { k: 'food', n: 25 };
    sim.drop(v.x + 0.5, v.y, false);
    expect(v.trip).toMatchObject({ st: 'home' });
    expect(v.trip!.got).toBeGreaterThan(0);
    expect(S.rival!.temper).toBeGreaterThan(t + 2);
  });
  it('what you gave them stays theirs, and nobody calls their baskets empty', () => {
    const sim = there(), S = sim.S, men = [...raiders(S)];
    for (const v of men) {
      if (v.trip!.why !== 'raid') continue;
      S.held = { k: 'food', n: 25 };
      sim.drop(v.x + 0.5, v.y, false);
    }
    expect(men.every((v) => v.trip!.why === 'back' && v.trip!.got > 0)).toBe(true);
    const ev: string[] = [];
    run(sim, 3, () => void sim.drain().forEach((e) => ev.push(e.k === 'toast' ? e.msg : e.k === 'raid' ? e.ev : '')));
    expect(ev.join()).not.toMatch(/empty baskets|away/);
    const v = men[0]!, food = S.food;
    newHome(sim, Math.floor(v.x) + 2, Math.floor(v.y), 6);
    expect(sim.grab(v.id)).toBe(true);
    expect(S.food).toBe(food);
    expect(v.trip!.got).toBeGreaterThan(0);
  });
  it('a festival makes them forget what they came for', () => {
    const sim = there(), S = sim.S;
    S.fest = 40;
    over(sim);
    expect(S.rival!.took).toBe(0);
    expect(said(sim).some((m) => /danc/i.test(m))).toBe(true);
  });
  it('a dome over the store keeps them out', () => {
    const sim = there(), S = sim.S, H = hearth(S)!;
    S.zones.push({ k: 'dome', x: centreX(H), y: centreY(H), r: 4, t: 400, d: 400 });
    let inside = 0;
    run(sim, DAY, () => {
      for (const v of raiders(S)) if (tdist(v.x, v.y, centreX(H), centreY(H)) < 3.4) inside++;
      return !raidUnderWay(S);
    });
    expect(inside).toBe(0);
    expect(S.rival!.took).toBe(0);
  });
  it('fire near them makes them drop everything and run', () => {
    const sim = there(), S = sim.S;
    arrive(sim);
    run(sim, 5, () => raiders(S).some((v) => v.trip!.got > 0));
    const v = raiders(S).find((o) => o.trip!.got > 0)!;
    sim.hurl('fire');
    sim.burst('fire', v.x + 1.5, v.y, 0, 0);
    expect(v.trip!.st).toBe('home');
    expect(v.trip!.got).toBe(0);
  });
  it('your creature by the store sends them off', () => {
    const sim = there(), S = sim.S;
    sim.choosePet('monkey', 'Pip', 22.5, 22.5);
    S.pet!.stage = 2;
    run(sim, DAY, () => {
      [S.pet!.x, S.pet!.y] = [22.5, 22.5];
      return !raidUnderWay(S);
    });
    expect(S.rival!.took).toBe(0);
  });
  it('people who love you stand in front of the store, and turn some of them away', () => {
    const took = (lean: number) => {
      const sim = two(-90);
      crowd(sim, lean, OURS, 17, 24);
      off(sim);
      arrive(sim);
      over(sim);
      return sim.S.rival!.took;
    };
    expect(took(1)).toBeLessThan(took(0) * 0.7);
  });
  it('nobody stands guard half inside a wall', () => {
    const sim = two(-90), S = sim.S;
    for (const [x, y] of [[23, 22], [25, 24], [22, 25]] as const) newHome(sim, x, y, 4);
    crowd(sim, 1, OURS, 17, 26);
    off(sim);
    arrive(sim);
    const on = S.vills.filter((v) => v.call?.why === 'guard');
    expect(on.length).toBeGreaterThan(0);
    for (const v of on) for (const b of S.homes) if (!b.tribe) expect(Math.max(Math.abs(v.call!.x - b.x - 0.5), Math.abs(v.call!.y - b.y - 0.5))).toBeGreaterThan(0.9);
  });
  it('they turn to whichever raider is nearest them, and some always get past', () => {
    const sim = two(-90), S = sim.S;
    crowd(sim, 1, OURS, 17, 24);
    off(sim);
    arrive(sim);
    let off90 = 0, all = 0;
    run(sim, 6, () => {
      const on = raiders(S).filter((v) => v.trip!.st !== 'home');
      if (!on.length) return true;
      for (const g of S.vills) if (g.call?.why === 'guard' && !g.mv) {
        const r = on.reduce((m, v) => (tdist(v.x, v.y, g.x, g.y) < tdist(m.x, m.y, g.x, g.y) ? v : m)), a = Math.atan2(r.y - g.y, r.x - g.x), b = Math.atan2(g.call.to![1] - g.y, g.call.to![0] - g.x);
        all++;
        off90 += +(Math.cos(a - b) < 0);
      }
      return false;
    });
    expect(all).toBeGreaterThan(50);
    expect(off90 / all).toBeLessThan(0.15);
    over(sim);
    expect(S.rival!.took).toBeGreaterThan(0);
  });
  it('children go indoors or keep away from them', () => {
    const sim = there(), S = sim.S, v = raiders(S)[0]!, kid = mkV(sim, 'settler', v.x + 1, v.y, { born: bornAgo(S, 7) });
    S.vills.push(kid);
    run(sim, 3);
    expect(kid.in || tdist(kid.x, kid.y, v.x, v.y) > 2).toBe(true);
  });
  it('their home comes over to you while they are out: they go to it, and are yours', () => {
    const sim = there(), S = sim.S, v = raiders(S)[0]!, b = S.homes.find((o) => o.tribe === 1)!;
    v.home = b.id;
    b.bel = 100;
    convertHome(sim, b);
    run(sim, 1);
    expect(v.tribe).toBe(0);
    expect(v.trip).toBeUndefined();
  });
});

describe('friends', () => {
  it('walk over by day with baskets for your store, sit by the fire, and go home', () => {
    const sim = two(60);
    crowd(sim);
    const S = sim.S;
    S.rival!.giftIn = 0;
    run(sim, DAY * 1.5, () => S.vills.some((v) => v.trip?.why === 'gift'));
    expect(S.vills.some((v) => v.trip?.why === 'gift')).toBe(true);
    expect(raidUnderWay(S)).toBe(false);
    let most = 0, was = S.food;
    run(sim, DAY, () => {
      most = Math.max(most, S.food - was);
      was = S.food;
      return !S.vills.some((v) => v.trip);
    });
    expect(most).toBeGreaterThan(5);
    expect(S.vills.filter((v) => v.tribe === 1 && tdist(v.x, v.y, 60, 60) > 20)).toEqual([]);
  });
});
