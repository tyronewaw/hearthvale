import { afterEach, describe, expect, it } from 'vitest';
import { BALANCE, RULES } from './balance';
import { BMAX } from './defs';
import { ADULT, ELDER, bornAgo, familyOf, lastYear, match, moveIn, nameOf, passAway, related, stageOf, stepPeople, wed, years } from './people';
import { deserialize, serialize } from './save';
import { Sim } from './sim';
import { grabVillager, land, mkV, newHome, placeStruct, popCount } from './village';
import { emptyState } from './worldgen';
import { DAY, TICK, tdist, type Home, type Vill } from './world';

function village(): Sim {
  const S = emptyState(4);
  S.h.fill(2);
  const sim = new Sim(S);
  placeStruct(sim, 'hearth', 60, 60, 1);
  S.food = S.wood = 300;
  S.newIn = 1e9; // no newcomers unless a test asks
  sim.drain();
  return sim;
}
const run = (sim: Sim, seconds: number) => {
  for (let i = 0; i < seconds / TICK; i++) sim.tick();
};
const at = (sim: Sim, b: Home) => sim.S.vills.filter((v) => v.home === b.id);
/** A grown man and woman living in a home of their own. */
function couple(sim: Sim, x = 70, y = 60): { b: Home; ma: Vill; pa: Vill } {
  const b = newHome(sim, x, y, 2), [p, q] = at(sim, b) as [Vill, Vill];
  return { b, ma: p.sex ? p : q, pa: p.sex ? q : p };
}

/** One couple whose children fill the house. */
function fullHouse(sim: Sim, age: number, x = 70): { b: Home; ma: Vill } {
  const { b, ma, pa } = couple(sim, x);
  run(sim, 1);
  b.lv = b.land; // (grown to fit its fields)
  while (b.pop < BMAX[b.lv]!) {
    const k = mkV(sim, 'resident', b.x + 0.5, b.y + 0.5, { ma: ma.id, pa: pa.id, born: bornAgo(sim.S, age) });
    sim.S.vills.push(k);
    moveIn(sim, k, b);
  }
  return { b, ma };
}

describe('ages', () => {
  it('people are babies, then children, grown-ups and elders', () => {
    const sim = village(), v = mkV(sim, 'settler', 60, 60), age = (y: number) => ((v.born = bornAgo(sim.S, y)), stageOf(sim.S, v));
    expect([age(1), age(8), age(30), age(70)]).toEqual(['baby', 'child', 'adult', 'elder']);
    expect(years(sim.S, v)).toBeCloseTo(70);
  });
  it('children grow up as quickly as ever, and grown-up years go by at half that pace', () => {
    const sim = village(), v = mkV(sim, 'settler', 60, 60), at = (seconds: number) => ((v.born = sim.S.t - seconds), years(sim.S, v));
    expect(at(ADULT * BALANCE.year)).toBeCloseTo(ADULT);
    expect(at(ADULT * BALANCE.year - 15)).toBeCloseTo(ADULT - 1);
    expect(at(ADULT * BALANCE.year + 30)).toBeCloseTo(ADULT + 1);
    for (const y of [2, 15.9, 16, 40, 88]) expect((v.born = bornAgo(sim.S, y), years(sim.S, v))).toBeCloseTo(y);
  });
  it('a new world starts with a family whose father is 55, so his goodbye comes early', () => {
    const S = Sim.newWorld(5).S, six = S.vills.filter((v) => v.tribe === 0), old = six.filter((v) => Math.round(years(S, v)) === 55);
    expect(six).toHaveLength(6);
    expect(old).toHaveLength(1);
    expect(six.filter((v) => v.pa === old[0]!.id)).toHaveLength(2);
    for (const v of six) expect(v.mate).toBeGreaterThan(0);
    for (const k of six) for (const p of six) if (k.pa === p.id || k.ma === p.id) expect(years(S, p) - years(S, k)).toBeGreaterThan(ADULT);
  });
  it('everyone has a name that stays theirs', () => {
    const sim = village(), v = mkV(sim, 'settler', 60, 60), n = nameOf(v);
    expect(n.length).toBeGreaterThan(1);
    run(sim, 5);
    expect(nameOf(v)).toBe(n);
  });
});

describe('households', () => {
  it('a home is founded by a couple; more people means children of theirs', () => {
    const sim = village(), b = newHome(sim, 70, 60, 5), all = at(sim, b);
    expect(b.pop).toBe(5);
    expect(all).toHaveLength(5);
    const ma = all.find((v) => v.sex === 1 && v.mate)!, pa = all.find((v) => v.id === ma.mate)!;
    expect(pa.mate).toBe(ma.id);
    const kids = all.filter((v) => v !== ma && v !== pa);
    expect(kids.every((k) => k.ma === ma.id && k.pa === pa.id && years(sim.S, k) < years(sim.S, ma) - ADULT)).toBe(true);
    expect(related(kids[0]!, kids[1]!)).toBe(true);
    expect(related(kids[0]!, ma)).toBe(true);
    expect(related(ma, pa)).toBe(false);
    const f = familyOf(sim.S, ma);
    expect(f.mate).toBe(pa);
    expect(f.kids).toHaveLength(3);
  });

  it('everyone is counted once, indoors or out, at work or in the hand', () => {
    const sim = village(), S = sim.S;
    newHome(sim, 70, 60, 6);
    S.vills.push(mkV(sim, 'settler', 62, 64));
    expect(popCount(S)).toBe(7);
    S.t = DAY * 0.4;
    run(sim, 10);
    const v = S.vills.find((o) => o.home !== null && !o.in && stageOf(S, o) === 'adult')!;
    const n = popCount(S);
    sim.grab(v.id);
    expect(popCount(S)).toBe(n);
  });
});

describe('put down by the hand on another home', () => {
  const family = (room: number) => {
    const sim = village(), S = sim.S, { b, ma, pa } = couple(sim);
    const kid = mkV(sim, 'resident', b.x + 0.5, b.y + 0.5, { ma: ma.id, pa: pa.id, born: bornAgo(S, 6) });
    S.vills.push(kid);
    moveIn(sim, kid, b);
    const to = newHome(sim, 80, 60, 1);
    to.lv = to.land = room;
    sim.drain();
    return { sim, S, b, ma, pa, kid, to };
  };
  const put = (sim: Sim, v: Vill, to: Home) => {
    expect(grabVillager(sim, v)).toBe(true);
    const held = sim.S.held!;
    sim.S.held = null;
    land(sim, held, to.x + 0.5, to.y + 0.5, false);
  };
  it('someone married brings the family along, and they stay', () => {
    const { sim, ma, pa, kid, to } = family(4);
    put(sim, ma, to);
    expect([ma, pa, kid].map((v) => v.home)).toEqual([to.id, to.id, to.id]);
    run(sim, 30);
    expect([ma, pa, kid].map((v) => v.home)).toEqual([to.id, to.id, to.id]);
  });
  it('a child brings mother and father', () => {
    const { sim, ma, pa, kid, to } = family(4);
    put(sim, kid, to);
    expect([ma, pa, kid].map((v) => v.home)).toEqual([to.id, to.id, to.id]);
  });
  it('a child with a stepmother brings her too, or the family would walk straight back', () => {
    const { sim, S, ma, pa, kid, to } = family(4);
    kid.ma = 0;
    put(sim, kid, to);
    expect([ma, pa, kid].map((v) => v.home)).toEqual([to.id, to.id, to.id]);
    S.t = DAY * 0.4;
    run(sim, 30);
    expect([ma, pa, kid].map((v) => v.home)).toEqual([to.id, to.id, to.id]);
  });
  it('with no room for them all nobody moves, and you are told why', () => {
    const { sim, b, ma, pa, kid, to } = family(1);
    put(sim, ma, to);
    expect([ma, pa, kid].map((v) => v.home)).toEqual([b.id, b.id, b.id]);
    expect(sim.drain().find((e) => e.k === 'toast')).toMatchObject({ msg: `${nameOf(ma)} won't leave the family behind, and there is no room here for all 3` });
  });
  it('a whole handful let go over a home does not say it once for each', () => {
    const { sim, S, ma, to } = family(1);
    expect(grabVillager(sim, ma)).toBe(true);
    const held = S.held! as { lot?: number };
    S.held = null;
    held.lot = 4;
    land(sim, held as never, to.x + 0.5, to.y + 0.5, false);
    expect(sim.drain().filter((e) => e.k === 'toast')).toEqual([]);
  });
});

describe('love and children', () => {
  it('a couple with room at home has children, who carry both their names', () => {
    const sim = village(), S = sim.S, { b, ma, pa } = couple(sim);
    let seen = 0;
    for (let i = 0; i < 400 / TICK && b.pop < 4; i++) {
      sim.tick();
      if (ma.baby > 0) seen++;
    }
    expect(seen).toBeGreaterThan(50); // she was expecting for a while
    const kid = at(sim, b).find((v) => v.ma === ma.id)!;
    expect(kid.pa).toBe(pa.id);
    expect(stageOf(S, kid)).not.toBe('adult');
    expect(S.stat.born).toBeGreaterThan(0);
  });

  it('put down a step too far from someone who suits them, you are told what was missing, until it has worked once', () => {
    const sim = village(), S = sim.S;
    const a = mkV(sim, 'settler', 70, 60, { sex: 1 }), d = mkV(sim, 'settler', 72.2, 60, { sex: 0 });
    S.vills.push(a, d);
    sim.drain();
    expect(match(sim, a)).toBeNull();
    expect(sim.drain().find((e) => e.k === 'toast')).toMatchObject({ msg: `A little closer: put ${nameOf(a)} down right beside ${nameOf(d)}` });
    d.x = 71;
    expect(match(sim, a)).toBe(d);
    d.x = 73;
    sim.drain();
    match(sim, a);
    expect(sim.drain().some((e) => e.k === 'toast')).toBe(false);
  });

  it('nobody has a baby alone, or in a full house', () => {
    const sim = village(), S = sim.S, b = newHome(sim, 70, 60, 1), { b: c } = fullHouse(sim, 1, 90);
    run(sim, 60);
    expect(b.pop).toBe(1);
    expect(S.vills.filter((v) => v.baby > 0 && v.home === c.id)).toHaveLength(0);
  });

  it('two single grown-ups who are not family fall in love and move in together', () => {
    const sim = village(), S = sim.S;
    const a = mkV(sim, 'resident', 70, 60, { sex: 1 }), d = mkV(sim, 'resident', 74, 60, { sex: 0 });
    S.vills.push(a, d);
    const h1 = newHome(sim, 70, 58, 0), h2 = newHome(sim, 78, 58, 0);
    moveIn(sim, a, h1);
    moveIn(sim, d, h2);
    run(sim, 60);
    expect(a.mate).toBe(d.id);
    expect(d.mate).toBe(a.id);
    expect(a.home).toBe(d.home);
    expect(S.stat.weds).toBe(1);
  });

  it('brothers and sisters do not', () => {
    const sim = village(), S = sim.S, b = newHome(sim, 70, 60, 0);
    for (const sex of [0, 1] as const) {
      const v = mkV(sim, 'resident', 70, 60, { sex, ma: 9001, pa: 9002 });
      S.vills.push(v);
      moveIn(sim, v, b);
    }
    run(sim, 60);
    expect(at(sim, b).every((v) => !v.mate)).toBe(true);
  });

  it('the hand is a matchmaker: put someone down beside another and they fall for each other', () => {
    const sim = village(), S = sim.S, a = mkV(sim, 'settler', 70, 60, { sex: 1 }), d = mkV(sim, 'settler', 0, 0, { sex: 0 });
    S.vills.push(a);
    land(sim, { k: 'v', v: d }, 70.6, 60, false);
    expect(a.mate).toBe(d.id);
    expect(a.keen).toBeGreaterThan(S.t);
    const kid = mkV(sim, 'settler', 0, 0, { sex: 0, born: bornAgo(S, 6) }), e = mkV(sim, 'settler', 80, 60, { sex: 1 });
    S.vills.push(e);
    land(sim, { k: 'v', v: kid }, 80.5, 60, false);
    expect(e.mate).toBe(0); // children are left to be children
  });
});

describe('growing up and moving out', () => {
  it('children become grown-ups; when the house is full the young ones leave to found their own', () => {
    const sim = village(), S = sim.S, { b, ma } = fullHouse(sim, ADULT + 2);
    run(sim, 2);
    expect(b.pop).toBeLessThan(BMAX[b.lv]!);
    expect(S.vills.some((v) => v.type === 'settler')).toBe(true);
    expect(ma.home).toBe(b.id);
  });

  it('someone with a trade but no roof builds one near their work', () => {
    const sim = village(), S = sim.S, farm = placeStruct(sim, 'farm', 80, 60, 1), w = mkV(sim, 'worker', 80, 62, { role: 'farmer', job: farm.id });
    S.vills.push(w);
    run(sim, 120);
    expect(w.home).not.toBeNull();
    expect(w.role).toBe('farmer');
  });

  it('when a home is lost everyone comes out, and the children follow their parents to the next one', () => {
    const sim = village(), S = sim.S, b = newHome(sim, 70, 60, 4), ids = at(sim, b).map((v) => v.id);
    sim.breakHome(b);
    expect(S.vills.filter((v) => ids.includes(v.id) && v.type === 'settler')).toHaveLength(4);
    run(sim, 60);
    const now = S.vills.filter((v) => ids.includes(v.id));
    expect(now).toHaveLength(4);
    expect(new Set(now.map((v) => v.home)).size).toBe(1);
    expect(now[0]!.home).not.toBeNull();
  });
});

/** Someone of 110 living with a young couple. */
function grandma(sim: Sim, b: Home): Vill {
  const old = mkV(sim, 'resident', 70, 60, { sex: 1, born: bornAgo(sim.S, 110), ma: 0 });
  sim.S.vills.push(old);
  moveIn(sim, old, b);
  return old;
}

describe('the end of a life', () => {
  afterEach(() => void (RULES.death = true));

  it('the very old walk to the burial ground and die there, and a grave stays', () => {
    const sim = village(), S = sim.S, { b, ma } = couple(sim), old = grandma(sim, b);
    ma.ma = old.id;
    S.t = DAY * 0.4;
    old.born = bornAgo(S, 110);
    let mourned = 0;
    for (let i = 0; i < BALANCE.endSeconds + 3; i++) {
      run(sim, 1);
      if (ma.st === 'mourn') mourned++;
    }
    expect(S.vills).not.toContain(old);
    expect(S.graves).toHaveLength(1);
    const g = S.graves[0]!;
    expect([g.id, g.sex, g.kids]).toEqual([old.id, 1, 1]);
    expect(g.age).toBeGreaterThanOrEqual(110);
    expect(tdist(g.x, g.y, 61, 61)).toBeGreaterThan(BALANCE.yardNear - 2);
    expect(sim.bmap[Math.floor(g.y) * 128 + Math.floor(g.x)]).toBeFalsy();
    expect(b.pop).toBe(at(sim, b).length);
    expect(S.stat.died).toBe(1);
    expect(mourned).toBeGreaterThan(5); // her daughter came
    expect(deserialize(serialize(S))!.graves).toEqual(S.graves.map((x) => JSON.parse(JSON.stringify(x))));
  });

  it('being lifted and set down again does not add to the days of the very old', () => {
    const sim = village(), S = sim.S, { b } = couple(sim), old = grandma(sim, b);
    S.t = DAY * 0.4;
    old.born = bornAgo(S, 110);
    run(sim, 3);
    expect(old.end).toBeGreaterThan(0);
    for (let i = 0; i < BALANCE.endSeconds && S.vills.includes(old); i++) {
      const left = old.end;
      expect(grabVillager(sim, old)).toBe(true);
      const held = S.held!;
      S.held = null;
      land(sim, held, old.x, old.y, false);
      expect(old.end).toBe(left);
      run(sim, 1);
    }
    expect(S.graves).toHaveLength(1);
  });

  it('nobody young dies, however long you leave them in the sea or without food', () => {
    const sim = village(), S = sim.S, { pa } = couple(sim);
    S.food = 0;
    land(sim, { k: 'v', v: (S.vills.splice(S.vills.indexOf(pa), 1), pa) }, 20, 20, true);
    run(sim, 60);
    expect(S.vills).toContain(pa);
    expect(S.graves).toHaveLength(0);
  });

  it('graves keep apart, and the oldest sink back into the grass', () => {
    const sim = village(), S = sim.S, { b } = couple(sim);
    for (let i = 0; i < BALANCE.mostGraves + 5; i++) passAway(sim, grandma(sim, b));
    expect(S.graves).toHaveLength(BALANCE.mostGraves);
    for (const g of S.graves) for (const o of S.graves) if (g !== o) expect(tdist(g.x, g.y, o.x, o.y)).toBeGreaterThan(0.6);
    S.graves[0]!.t = S.t - BALANCE.graveSeconds - 1;
    stepPeople(sim, 0);
    expect(S.graves).toHaveLength(BALANCE.mostGraves - 1);
  });

  it('years given on top put it off', () => {
    const sim = village(), v = mkV(sim, 'settler', 1, 1), own = lastYear(v);
    expect(own).toBeGreaterThanOrEqual(76);
    v.more = 12;
    expect(lastYear(v)).toBe(own + 12);
  });

  it('switched off, they go to the Hearth and begin again as a baby in the family', () => {
    RULES.death = false;
    const sim = village(), S = sim.S, { b } = couple(sim), old = grandma(sim, b);
    S.t += DAY * 0.1;
    const n = popCount(S), name = nameOf(old);
    run(sim, BALANCE.endSeconds + 5);
    expect(S.vills).toContain(old);
    expect(stageOf(S, old)).toBe('baby');
    expect(nameOf(old)).toBe(name);
    expect(old.lives).toBe(1);
    expect(S.graves).toHaveLength(0);
    expect(popCount(S)).toBeGreaterThanOrEqual(n);
  });

  it('their trade goes to someone younger', () => {
    const sim = village(), S = sim.S, farm = placeStruct(sim, 'farm', 80, 60, 1), { b, pa } = couple(sim);
    const old = mkV(sim, 'worker', 80, 62, { role: 'farmer', job: farm.id, born: bornAgo(S, 110) });
    S.vills.push(old);
    moveIn(sim, old, b);
    passAway(sim, old);
    sim.tick();
    expect(S.vills.filter((v) => v.job === farm.id)).toHaveLength(1);
    expect(pa.role === 'farmer' || at(sim, b).some((v) => v.role === 'farmer')).toBe(true);
  });

  it('a village left alone for a long time keeps people of every age', () => {
    const sim = village(), S = sim.S;
    for (const x of [70, 78, 86]) newHome(sim, x, 60, 3);
    for (let d = 0; d < 14; d++) {
      S.food = 300;
      run(sim, DAY);
    }
    const n: Record<string, number> = { baby: 0, child: 0, adult: 0, elder: 0 };
    for (const v of S.vills) n[stageOf(S, v)]!++;
    const all = S.vills.length;
    expect(all).toBeGreaterThan(60);
    expect(n.adult! / all).toBeGreaterThan(0.3);
    expect((n.child! + n.baby!) / all).toBeGreaterThan(0.12);
    expect((n.child! + n.baby!) / all).toBeLessThan(0.6);
    expect(n.elder! / all).toBeLessThan(0.4);
    // and every link in every family is a real one
    const by = new Map(S.vills.map((v) => [v.id, v]));
    for (const v of S.vills) if (v.mate) expect(by.get(v.mate)?.mate).toBe(v.id);
    for (const b of S.homes) expect(b.pop).toBe(at(sim, b).length);
  }, 60000);
});

describe('newcomers', () => {
  it('word of a loved god brings families from over the sea', () => {
    const sim = village(), S = sim.S;
    newHome(sim, 70, 60, 2);
    S.newIn = 1;
    const n = S.vills.length;
    run(sim, 3);
    const got = S.vills.length - n;
    expect(got).toBeGreaterThanOrEqual(2);
    expect(S.newIn).toBeGreaterThan(20);
  });
});

describe('days', () => {
  it('people go home to bed, workers too, and come out in the morning', () => {
    const sim = village(), S = sim.S, farm = placeStruct(sim, 'farm', 66, 66, 1), b = newHome(sim, 70, 60, 5);
    const w = at(sim, b).find((v) => stageOf(S, v) === 'adult')!;
    Object.assign(w, { type: 'worker', role: 'farmer', job: farm.id });
    S.t = DAY * 0.4;
    run(sim, 20);
    expect(at(sim, b).some((v) => !v.in)).toBe(true);
    expect(w.in).toBe(false);
    S.t = DAY * 0.85;
    run(sim, 25);
    expect(at(sim, b).every((v) => v.in)).toBe(true);
    S.t = DAY * 1.32;
    run(sim, 15);
    expect(w.in).toBe(false);
  });

  it('someone put down safely is run to by their family', () => {
    const sim = village(), S = sim.S, { b, ma, pa } = couple(sim);
    S.t = DAY * 0.4;
    for (const v of [ma, pa]) Object.assign(v, { in: false, x: 70.5, y: 61.8, tx: 70.5, ty: 61.8 });
    sim.grab(pa.id);
    sim.drop(76, 62);
    run(sim, 9);
    expect(tdist(ma.x, ma.y, pa.x, pa.y)).toBeLessThan(1.6);
    expect(pa.home).toBe(b.id); // home is still home
  });
});

describe('saves', () => {
  it('keep every person and their family', () => {
    const sim = village(), S = sim.S;
    newHome(sim, 70, 60, 6);
    run(sim, 20);
    const S2 = deserialize(serialize(S))!, key = (v: Vill) => [v.id, v.sex, v.ma, v.pa, v.mate, v.home, v.type, Math.round(v.born), Math.round(v.bel), v.in];
    expect(S2.vills.map(key)).toEqual(S.vills.map(key));
    const sim2 = new Sim(S2);
    expect(popCount(sim2.S)).toBe(popCount(S));
  });

  it('older saves, where a home only had a number, get real families', () => {
    const sim = village(), S = sim.S, b = newHome(sim, 70, 60, 0), o = JSON.parse(serialize(S));
    delete o.fam;
    o.homes = o.homes.map((h: Home) => ({ kind: 'home', id: h.id, x: h.x, y: h.y, lv: h.land - 1, pop: 6.4, tb: 1, tribe: 0, bel: 0 }));
    o.vills = [{ id: 500, type: 'settler', role: 'settler', job: null, home: null, x: 65, y: 65, px: 65, py: 65, tx: 65, ty: 65, think: 0, blocked: 0, tribe: 0, c: 0, sk: 0, face: 0, st: '', t: 0, dizzy: 0, wave: 0, mv: false, spot: null, spotT: 0, carry: 0, goal: null, chop: null, plant: null }];
    const s2 = new Sim(deserialize(JSON.stringify(o))!);
    expect(popCount(s2.S)).toBe(7);
    expect(s2.S.vills.filter((v) => v.home === b.id)).toHaveLength(6);
    expect(s2.S.vills.some((v) => v.mate > 0)).toBe(true);
    run(s2, 20);
    expect(popCount(s2.S)).toBeGreaterThanOrEqual(7);
  });
});

it('a wedding ties both ways', () => {
  const sim = village(), a = mkV(sim, 'settler', 1, 1, { sex: 0 }), b = mkV(sim, 'settler', 2, 1, { sex: 1 });
  sim.S.vills.push(a, b);
  wed(sim, a, b);
  expect([a.mate, b.mate]).toEqual([b.id, a.id]);
  stepPeople(sim, 0);
  expect(ELDER).toBeGreaterThan(ADULT);
});
