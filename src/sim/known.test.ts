import { afterEach, describe, expect, it } from 'vitest';
import { BALANCE, RULES } from './balance';
import { deedLine, knownOf, meet, recall } from './known';
import { bornAgo, lastYear, nameOf, passAway, stepPeople, wed } from './people';
import { deserialize, serialize } from './save';
import { Sim } from './sim';
import { doorstep, grabVillager, mkV, newHome, placeStruct } from './village';
import { emptyState } from './worldgen';
import { tdist, TICK, type Vill } from './world';

function village(): Sim {
  const S = emptyState(4);
  S.h.fill(2);
  const sim = new Sim(S);
  placeStruct(sim, 'hearth', 60, 60, 1);
  S.food = S.wood = 300;
  S.newIn = 1e9;
  sim.drain();
  return sim;
}
const run = (sim: Sim, seconds: number) => {
  for (let i = 0; i < seconds / TICK; i++) sim.tick();
};
/** Somebody new out on the grass. */
const person = (sim: Sim, sex: 0 | 1, x = 64, y = 64, age = 24): Vill => {
  const v = mkV(sim, 'settler', x, y, { sex, born: bornAgo(sim.S, age) });
  sim.S.vills.push(v);
  return v;
};
const carry = (sim: Sim, v: Vill, x: number, y: number, thrown = false): void => {
  expect(grabVillager(sim, v)).toBe(true);
  sim.drop(x, y, thrown);
};
/** What was said about people you know, and where a click on it goes. */
const told = (sim: Sim) => sim.drain().flatMap((e) => (e.k === 'toast' && e.who ? [e] : []));
const kinds = (sim: Sim, v: Vill) => knownOf(sim.S, v.id)?.did.map((d) => d.k) ?? null;

afterEach(() => {
  RULES.death = true;
});

describe('who you know', () => {
  it('a new world starts with its first six known, and they stay known however many you meet', () => {
    const sim = Sim.newWorld(5), S = sim.S, six = S.vills.filter((v) => !v.tribe);
    expect(S.known.map((k) => k.id).sort()).toEqual(six.map((v) => v.id).sort());
    for (let i = 0; i < 10; i++) meet(sim, person(sim, 0), 'carried');
    expect(six.every((v) => knownOf(S, v.id)?.first)).toBe(true);
    expect(S.known).toHaveLength(12);
  });
  it('you remember the six you met last, and meeting somebody again keeps them', () => {
    const sim = village(), all = Array.from({ length: 7 }, () => person(sim, 0));
    all.slice(0, 6).forEach((v) => (sim.S.t++, meet(sim, v, 'carried')));
    sim.S.t++;
    meet(sim, all[0]!, 'carried');
    sim.S.t++;
    meet(sim, all[6]!, 'carried');
    expect(all.map((v) => !!knownOf(sim.S, v.id))).toEqual([true, false, true, true, true, true, true]);
  });
  it('a hand that carries somebody meets them; a handful of people, or the creature\'s mischief, is no meeting', () => {
    const sim = village(), a = person(sim, 0), b = person(sim, 1, 70, 70), d = person(sim, 1, 80, 80);
    carry(sim, a, 66, 66);
    expect(kinds(sim, a)).toEqual(['carried']);
    sim.S.flying.push({ k: 'v', v: b, lot: 3 });
    sim.S.vills.splice(sim.S.vills.indexOf(b), 1);
    sim.landed(sim.S.flying[0]!, 72, 72, false);
    expect(kinds(sim, b)).toBeNull();
    sim.S.vills.splice(sim.S.vills.indexOf(d), 1);
    sim.landed({ k: 'v', v: d }, 82, 82, true, true);
    expect(kinds(sim, d)).toBeNull();
  });
  it('a Red villager is only known once they are one of yours', () => {
    const sim = village(), v = person(sim, 0, 100, 100);
    v.tribe = 1;
    meet(sim, v, 'carried');
    expect(knownOf(sim.S, v.id)).toBeUndefined();
  });
});

describe('what you once did for them', () => {
  it('remembers a match for both, a throw, a trade and a new home', () => {
    const sim = village(), a = person(sim, 0), b = person(sim, 1, 66, 66), t = person(sim, 0, 75, 60), w = person(sim, 0, 50, 60), m = person(sim, 0, 52, 52);
    carry(sim, a, 66.3, 66);
    expect(kinds(sim, a)).toContain('match');
    expect(kinds(sim, b)).toContain('match');
    carry(sim, t, 78, 60, true);
    expect(kinds(sim, t)).toEqual(['thrown']);
    const camp = placeStruct(sim, 'lumber', 44, 60, 1);
    carry(sim, w, camp.x + 1, camp.y + 1);
    expect(kinds(sim, w)).toContain('work');
    const h = newHome(sim, 52, 70, 0);
    h.lv = 3;
    carry(sim, m, h.x + 0.5, h.y + 0.5);
    expect(kinds(sim, m)).toContain('home');
  });
  it('a feast for a house is remembered by whoever you know in it, and meets nobody new', () => {
    const sim = village(), h = newHome(sim, 70, 60, 2), [p, q] = sim.S.vills.filter((v) => v.home === h.id) as [Vill, Vill];
    meet(sim, p, 'carried');
    sim.landed({ k: 'food', n: 20 }, h.x + 0.5, h.y + 0.5, false);
    expect(kinds(sim, p)).toEqual(['carried', 'fed']);
    expect(kinds(sim, q)).toBeNull();
  });
  it('keeps one deed of each kind, the newest', () => {
    const sim = village(), v = person(sim, 0);
    meet(sim, v, 'carried');
    sim.S.t = 50;
    meet(sim, v, 'thrown');
    sim.S.t = 90;
    meet(sim, v, 'carried');
    expect(knownOf(sim.S, v.id)!.did).toEqual([{ k: 'thrown', t: 50 }, { k: 'carried', t: 90 }]);
  });
  it('recalls the deed that matters most, and a match only while it still holds', () => {
    const sim = village(), a = person(sim, 0), b = person(sim, 1);
    meet(sim, a, 'carried');
    expect(recall(sim.S, a)!.k).toBe('carried');
    meet(sim, a, 'match', b.id);
    wed(sim, a, b);
    expect(recall(sim.S, a)!.k).toBe('match');
    a.mate = 0;
    expect(recall(sim.S, a, true)!.k).toBe('carried');
    expect(recall(sim.S, person(sim, 0))).toBeNull();
  });
  it('has words for every deed, and none of them is empty or unfinished', () => {
    const sim = village(), v = person(sim, 1), o = person(sim, 0);
    for (const k of ['match', 'pit', 'heal', 'thrown', 'fed', 'work', 'home', 'carried'] as const) {
      const line = deedLine(sim.S, v, { k, t: 0, who: o.id, ...(k === 'work' && { role: 'farmer' as const }) });
      expect(line, k).toMatch(/^[A-Z].+\.$/);
      expect(line, k).not.toMatch(/undefined|null|NaN/);
    }
  });
});

describe('going to see them', () => {
  const home = (sim: Sim): [Vill, Vill] => {
    const h = newHome(sim, 70, 60, 2), l = sim.S.vills.filter((v) => v.home === h.id);
    sim.S.t = Math.floor(sim.S.t / 150) * 150 + 75; // (noon)
    l.forEach((v) => (v.in = true));
    return [l.find((v) => v.sex)!, l.find((v) => !v.sex)!];
  };
  it('by day somebody you know comes to the door and greets you; a stranger does not', () => {
    const sim = village(), [ma, pa] = home(sim);
    meet(sim, ma, 'carried');
    sim.visit(ma.id);
    sim.visit(pa.id);
    expect([ma.in, pa.in]).toEqual([false, true]);
    const at = [ma.x, ma.y];
    run(sim, 3);
    expect([ma.x, ma.y]).toEqual(at); // (they stand and wait for you)
    expect(ma.in).toBe(false);
    expect(ma.hail).toBeGreaterThan(0);
  });
  it('a newborn is held up to you, with the father beside her, if they are glad of you', () => {
    for (const lean of [0.8, -0.9]) {
      const sim = village(), [ma, pa] = home(sim);
      meet(sim, pa, 'carried');
      ma.baby = 0.05;
      run(sim, 1.1);
      ma.in = pa.in = true;
      [ma.lean, ma.bel] = [lean, 80];
      sim.visit(pa.id);
      expect([ma.in, pa.in]).toEqual([false, false]);
      expect(tdist(ma.x, ma.y, pa.x, pa.y)).toBeGreaterThan(0.25);
      expect(tdist(ma.x, ma.y, pa.x, pa.y)).toBeLessThan(0.6);
      expect((ma.lift ?? 0) > sim.S.t).toBe(lean > 0);
      run(sim, BALANCE.known.greet + 0.5);
      expect((ma.lift ?? 0) > sim.S.t).toBe(false);
    }
  });
  it('at night they get up for you too, and go back to bed', () => {
    const sim = village(), [ma] = home(sim);
    meet(sim, ma, 'carried');
    sim.S.t = Math.floor(sim.S.t / 150) * 150 + 135;
    sim.visit(ma.id);
    run(sim, 4);
    expect(ma.in).toBe(false);
    run(sim, BALANCE.known.greet + 10);
    expect(ma.in).toBe(true);
    // (someone with a trade sleeps at home as well)
    const farm = placeStruct(sim, 'farm', 74, 60, 1);
    Object.assign(ma, { type: 'worker', role: 'farmer', job: farm.id });
    sim.visit(ma.id);
    run(sim, 1);
    expect(ma.in).toBe(false);
    run(sim, BALANCE.known.greet + 10);
    expect(ma.in).toBe(true);
    // (but is not called from work)
    ma.in = false;
    ma.hail = 0;
    sim.visit(ma.id);
    expect(ma.hail).toBe(0);
  });
  it('whoever is under their feet makes room, so nobody stands inside anybody', () => {
    const sim = village(), [ma, pa] = home(sim);
    meet(sim, ma, 'carried');
    ma.baby = 0.05;
    run(sim, 1.1);
    ma.in = pa.in = true;
    const [dx, dy] = doorstep(sim.S.homes[0]!), child = mkV(sim, 'settler', dx + 0.1, dy), other = mkV(sim, 'settler', dx, dy + 1.2);
    sim.S.vills.push(child, other);
    sim.visit(ma.id);
    for (const o of [ma, pa]) expect(tdist(child.x, child.y, o.x, o.y)).toBeGreaterThan(0.34);
    expect([other.x, other.y]).toEqual([dx, dy + 1.2]); // (not in anybody's way)
  });
  it('a mother with a trade holds her newborn all the while, and only then', () => {
    const sim = village(), [ma] = home(sim), farm = placeStruct(sim, 'farm', 74, 60, 1);
    meet(sim, ma, 'carried');
    ma.baby = 0.05;
    run(sim, 1.1);
    Object.assign(ma, { type: 'worker', role: 'farmer', job: farm.id, in: true });
    sim.S.t = Math.floor(sim.S.t / 150) * 150 + 135;
    sim.S.vills.find((v) => v.ma === ma.id)!.born = sim.S.t - 2;
    sim.visit(ma.id);
    run(sim, 4);
    expect([ma.in, ma.arms]).toEqual([false, true]);
    run(sim, BALANCE.known.greet + 2);
    expect(ma.arms).toBe(false);
  });
  it('nobody leaves their prayers, their grief or their last walk for you', () => {
    const sim = village(), [ma] = home(sim);
    meet(sim, ma, 'carried');
    for (const o of [{ vigil: { x: 64, y: 64, to: [64, 64] as [number, number], t: 9, way: 0 } }, { grief: 5 }, { end: 1 }]) {
      const was = { vigil: ma.vigil, grief: ma.grief, end: ma.end };
      Object.assign(ma, o);
      sim.visit(ma.id);
      expect(ma.hail).toBeLessThanOrEqual(0);
      Object.assign(ma, was);
    }
  });
});

describe('their news', () => {
  it('a child of somebody you know is told, with the match you made, and a click finds them', () => {
    const sim = village(), h = newHome(sim, 70, 60, 2), [p, q] = sim.S.vills.filter((v) => v.home === h.id) as [Vill, Vill], ma = p.sex ? p : q, pa = p.sex ? q : p;
    sim.S.stat.born = 40; // (long after births stopped being news)
    meet(sim, ma, 'match', pa.id);
    meet(sim, pa, 'match', ma.id);
    ma.baby = 0.5;
    sim.drain();
    run(sim, 2);
    const kid = sim.S.vills.find((v) => v.ma === ma.id)!, news = told(sim);
    expect(news).toHaveLength(1); // (once, though you know them both)
    expect(news[0]!.msg).toContain(nameOf(kid));
    expect(news[0]!.msg).toContain(nameOf(ma));
    expect(news[0]!.msg).toMatch(/You/);
    expect(news[0]!.who).toBe(ma.id);
    expect(news[0]!.big).toBe(true);
  });
  it('numbers the children so nobody takes them all for sons, and says plainly what you did', () => {
    const sim = village(), h = newHome(sim, 70, 60, 2), ma = sim.S.vills.find((v) => v.home === h.id && v.sex)!;
    meet(sim, ma, 'match', ma.mate);
    sim.S.stat.born = 40;
    ma.kids = 6;
    ma.baby = 0.1;
    sim.drain();
    run(sim, 2);
    const msg = told(sim)[0]!.msg, pa = nameOf(sim.S.vills.find((v) => v.id === ma.mate)!);
    expect(msg).toMatch(/has a new (son|daughter), \S+, her seventh child\. /);
    expect([`You brought her and ${pa} together.`, `It was your hand that brought her to ${pa}.`]).toContain(msg.split('child. ')[1]);
  });
  it('strangers have their children unannounced', () => {
    const sim = village(), h = newHome(sim, 70, 60, 2), ma = sim.S.vills.find((v) => v.home === h.id && v.sex)!;
    sim.S.stat.born = 40;
    ma.baby = 0.5;
    sim.drain();
    run(sim, 2);
    expect(sim.S.stat.born).toBe(41);
    expect(told(sim)).toHaveLength(0);
  });
  it('a couple, the last walk and the death are told once each, and the first few are not said twice', () => {
    const sim = village(), a = person(sim, 0), b = person(sim, 1);
    meet(sim, a, 'thrown');
    sim.drain();
    wed(sim, a, b);
    let all = sim.drain().filter((e) => e.k === 'toast');
    expect(all).toHaveLength(1);
    expect(all[0]!.msg).toMatch(/You threw/);
    a.born = bornAgo(sim.S, lastYear(a) + 0.1);
    stepPeople(sim, 1);
    const last = told(sim);
    expect(last.map((e) => e.who)).toEqual([a.id]);
    expect(last[0]!.msg).toMatch(/still time/);
    expect(last[0]!.msg).not.toMatch(/You/); // (what you did is kept for when he has gone)
    sim.S.vills.splice(sim.S.vills.indexOf(a), 1);
    passAway(sim, a);
    all = sim.drain().filter((e) => e.k === 'toast');
    expect(all).toHaveLength(1);
    expect(all[0]!.msg).toContain(nameOf(a));
    expect(knownOf(sim.S, a.id)).toBeUndefined();
    expect(sim.S.graves.at(-1)!.did).toMatchObject([{ k: 'thrown' }]);
  });
  it('the death of a husband, a mother or a child is news of the one you know', () => {
    const sim = village(), a = person(sim, 1), b = person(sim, 0);
    wed(sim, a, b);
    meet(sim, a, 'fed');
    sim.S.stat.died = 20;
    sim.drain();
    sim.S.vills.splice(sim.S.vills.indexOf(b), 1);
    passAway(sim, b);
    const news = told(sim);
    expect(news).toHaveLength(1);
    expect(news[0]!.who).toBe(a.id);
    expect(news[0]!.msg).toContain(nameOf(a));
    expect(news[0]!.msg).toContain(nameOf(b));
    expect(news[0]!.msg).toMatch(/husband/);
  });
  it('with death off, somebody you know who begins again is still known', () => {
    RULES.death = false;
    const sim = village(), a = person(sim, 1, 62, 62);
    newHome(sim, 70, 60, 2);
    meet(sim, a, 'heal');
    sim.S.stat.again = 9;
    a.born = bornAgo(sim.S, lastYear(a) + 0.1);
    sim.drain();
    run(sim, BALANCE.endSeconds + 30);
    expect(a.lives).toBe(1);
    expect(knownOf(sim.S, a.id)).toBeTruthy();
    expect(told(sim).some((e) => /again/.test(e.msg))).toBe(true);
  });
});

describe('a family that grows', () => {
  it('each child is told in its own words: the first, the next, and how many that makes', () => {
    const sim = village(), h = newHome(sim, 70, 60, 2), ma = sim.S.vills.find((v) => v.home === h.id && v.sex)!, lines: string[] = [];
    h.lv = h.land = 6;
    meet(sim, ma, 'carried');
    knownOf(sim.S, ma.id)!.did[0]!.t = -500; // (long ago)
    sim.drain();
    for (let i = 0; i < 5; i++) {
      ma.baby = 0.5;
      for (let t = 0; t < 15; t++) {
        sim.tick();
        for (const e of sim.drain()) if (e.k === 'toast' && e.who === ma.id) lines.push(e.msg);
      }
    }
    expect(lines).toHaveLength(5);
    expect(lines[0]).toMatch(/first child/);
    expect(lines[1]).toMatch(/another/);
    expect(lines[2]).toMatch(/third/);
    expect(lines[4]).toMatch(/fifth/);
    // (what you did is said once in a while, not each time)
    expect(lines.filter((l) => /You|you/.test(l)).length).toBeLessThan(5);
    expect(lines[0]).toMatch(/[Yy]ou/);
  });
});

describe('names', () => {
  it('no two of the first six share a name, in any world', () => {
    for (let seed = 1; seed < 9; seed++) {
      const six = Sim.newWorld(seed).S.vills.filter((v) => !v.tribe).map(nameOf);
      expect(new Set(six).size, six.join(' ')).toBe(6);
    }
  });
  it('a child is not given the name of its parents, its brothers and sisters, or anybody you know, and keeps its own on the grave', () => {
    const sim = village(), h = newHome(sim, 70, 60, 2), ma = sim.S.vills.find((v) => v.home === h.id && v.sex)!;
    h.lv = h.land = 6;
    for (let i = 0; i < 6; i++) meet(sim, person(sim, 1, 60 + i, 70), 'carried');
    for (let i = 0; i < 12; i++) {
      ma.baby = 0.5;
      run(sim, 1.5);
    }
    // (Two strangers who are grown already may share a name: nobody is renamed for being met.)
    const kids = sim.S.vills.filter((v) => v.ma === ma.id), old = new Set([ma.id, ma.mate!, ...sim.S.known.map((k) => k.id)].map((id) => nameOf(sim.S.vills.find((v) => v.id === id)!)));
    expect(kids.length).toBeGreaterThan(8);
    expect(new Set(kids.map(nameOf)).size).toBe(kids.length);
    expect(kids.map(nameOf).filter((n) => old.has(n))).toEqual([]);
    const k = kids.find((v) => v.alias)!;
    expect(k).toBeTruthy();
    const was = nameOf(k);
    sim.S.vills.splice(sim.S.vills.indexOf(k), 1);
    passAway(sim, k);
    expect(nameOf(sim.S.graves.at(-1)!)).toBe(was);
  });
});

describe('saves', () => {
  it('who you know comes back with the world, and in an older world you know those of the first six who are still about', () => {
    const sim = Sim.newWorld(5), v = sim.S.vills[0]!;
    meet(sim, v, 'heal');
    const back = new Sim(deserialize(serialize(sim.S))!);
    expect(back.S.known).toEqual(sim.S.known);
    const o = JSON.parse(serialize(sim.S)) as Record<string, unknown>;
    delete o.known;
    o.vills = (o.vills as { id: number }[]).filter((w) => w.id !== v.id).concat([{ ...(o.vills as { id: number }[])[1]!, id: 900 }]);
    const old = new Sim(deserialize(JSON.stringify(o))!);
    expect(old.S.known).toHaveLength(5);
    expect(old.S.known.every((k) => k.first && !k.did.length && k.id !== 900)).toBe(true);
  });
  it('whoever is gone from the village is forgotten', () => {
    const sim = village(), v = person(sim, 0);
    meet(sim, v, 'carried');
    sim.S.vills.splice(sim.S.vills.indexOf(v), 1);
    run(sim, 2);
    expect(sim.S.known).toHaveLength(0);
  });
});
