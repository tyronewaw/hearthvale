import { describe, expect, it } from 'vitest';
import { BALANCE } from './balance';
import { years } from './people';
import { keen, lesson, petCatch, taught } from './pet';
import { deserialize, serialize } from './save';
import { Sim } from './sim';
import { centreX, centreY, fireside, hearth, impress, land, marvel, mkV, newHome, placeStruct, popCount, startle, storeSpots, wayOf } from './village';
import { emptyState } from './worldgen';
import { DAY, TICK, tdist, wd } from './world';

/** Flat land with our Hearth on it and a full store. */
function village(): Sim {
  const S = emptyState(4);
  S.h.fill(2);
  const sim = new Sim(S);
  placeStruct(sim, 'hearth', 60, 60, 1);
  S.food = S.wood = 100;
  sim.drain();
  return sim;
}
const run = (sim: Sim, seconds: number) => {
  for (let i = 0; i < seconds / TICK; i++) sim.tick();
};

describe('armfuls from the store', () => {
  it('a scoop leaves the store, and comes back to it when put down on open ground', () => {
    const sim = village(), S = sim.S;
    expect(sim.scoop('wood')).toBe(true);
    expect(S.wood).toBe(100 - BALANCE.scoop);
    expect(S.held).toEqual({ k: 'wood', n: BALANCE.scoop });
    expect(sim.scoop('food')).toBe(false); // the hand is full
    sim.landed(sim.release()!, 100, 100, false);
    expect(S.wood).toBe(100);
    expect(S.held).toBeNull();
  });

  it('there must be enough to be worth picking up', () => {
    const sim = village();
    sim.S.food = 3;
    expect(sim.scoop('food')).toBe(false);
    expect(sim.S.food).toBe(3);
  });

  it('wood, or a whole tree, dropped on a building site goes into its walls', () => {
    const sim = village(), S = sim.S, farm = placeStruct(sim, 'farm', 70, 60, 0.1)!;
    land(sim, { k: 'wood', n: 20 }, 71, 61, false);
    expect(farm.prog).toBeCloseTo(0.1 + 20 * BALANCE.woodBuild);
    expect(S.wood).toBe(100);
    farm.prog = 0.1;
    land(sim, { k: 'tree', tree: 1 }, 71, 61, false);
    expect(farm.prog).toBeCloseTo(0.1 + 8 * BALANCE.woodBuild);
  });

  it('food given to a family brings children sooner; given to a Red family it warms them', () => {
    const sim = village(), S = sim.S, home = newHome(sim, 80, 80, 1), red = newHome(sim, 90, 90, 1);
    land(sim, { k: 'food', n: 20 }, 80.5, 80.5, false);
    expect(home.grow).toBeCloseTo(20 * BALANCE.foodGrow); // that much nearer to a child
    land(sim, { k: 'food', n: 500 }, 80.5, 80.5, false);
    expect(home.grow).toBe(3);
    red.tribe = 1;
    red.bel = 0;
    S.nature = 0;
    S.did = {};
    land(sim, { k: 'food', n: 20 }, 90.5, 90.5, false);
    expect(red.bel).toBeCloseTo(20 * BALANCE.foodBelief);
    expect(S.nature).toBeGreaterThan(0);
  });

  it('food held out to the pet feeds it', () => {
    const sim = village();
    sim.choosePet('sheep', 'Wooly', 20, 20);
    sim.S.pet!.need.food = 20;
    expect(petCatch(sim, { k: 'food', n: 20 }, 20.5, 20, false)).toBe(true);
    expect(sim.S.pet!.need.food).toBe(80);
  });

  it('a save made with an armful in the air puts it back in the store', () => {
    const sim = village();
    sim.scoop('wood');
    sim.release();
    sim.scoop('food');
    const S = deserialize(serialize(sim.S))!;
    expect(S.wood).toBe(100);
    expect(S.food).toBe(100);
  });

  it('the piles stand by the Hearth, on both sides', () => {
    const s = storeSpots(village().S);
    expect(s.map((o) => o.k).sort()).toEqual(['food', 'wood']);
    for (const o of s) expect(tdist(o.x, o.y, 60.5, 60.5)).toBeLessThan(3.5);
  });
});

describe('round the fire', () => {
  it('people who come to sit keep to the side the Hearth is open on, whichever way it is turned', () => {
    const sim = village(), S = sim.S, H = hearth(S)!, w = mkV(sim, 'settler', 60, 60);
    expect(wayOf(H)).toBe(0.7);
    for (const turn of [undefined, 0, 2.2, -1.3]) {
      H.turn = turn;
      const way = wayOf(H);
      for (let i = 0; i < 40; i++) {
        const [x, y] = fireside(sim, w, false)!, dx = wd(centreX(H), x), dy = wd(centreY(H), y);
        expect((dx * Math.sin(way) + dy * Math.cos(way)) / Math.hypot(dx, dy)).toBeGreaterThan(-0.45);
      }
    }
  });
});

describe('the god\'s nature', () => {
  it('throwing people about is cruel and Water is kind; how you treat your creature is between the two of you', () => {
    const sim = village(), S = sim.S;
    land(sim, { k: 'v', v: mkV(sim, 'settler', 0, 0) }, 40, 40, true);
    expect(S.nature).toBeLessThan(0);
    S.nature = S.good = S.bad = 0;
    S.t += 200;
    sim.choosePet('sheep', 'Wooly', 20, 20);
    sim.stroke();
    expect(S.nature).toBe(0);
    sim.sandbox = true;
    sim.hurl('water');
    sim.burst('water', 100, 100, 0, 0);
    expect(S.nature).toBeGreaterThan(0);
  });

  it('a kind god impresses the Red tribe more; a mischievous one drives builders on', () => {
    const sim = village(), S = sim.S, red = newHome(sim, 90, 90, 1);
    red.tribe = 1;
    red.bel = 0;
    S.nature = 1;
    impress(sim, 90, 90, 3, 10);
    expect(red.bel).toBeCloseTo(10 * (1 + BALANCE.kindImpress));
  });

  it('survives a save, and older saves start in the middle', () => {
    const { S } = village();
    S.nature = -0.4;
    expect(deserialize(serialize(S))!.nature).toBeCloseTo(-0.4);
    const old = JSON.parse(serialize(S));
    delete old.nature;
    expect(deserialize(JSON.stringify(old))!.nature).toBe(0);
  });
});

describe('villagers notice', () => {
  it('a rock coming down makes those near it jump, and hurts nobody', () => {
    const sim = village(), S = sim.S, near = mkV(sim, 'settler', 30, 30), far = mkV(sim, 'settler', 40, 40);
    S.vills.push(near, far);
    startle(sim, 30.5, 30, 1.7);
    expect(near.dizzy).toBeGreaterThan(0);
    expect(far.dizzy).toBe(0);
    run(sim, 0.8);
    expect(near.dizzy).toBeLessThanOrEqual(0);
    expect(popCount(S)).toBe(2);
  });

  it('a wonder makes them turn and wave', () => {
    const sim = village(), v = mkV(sim, 'settler', 30, 30);
    sim.S.vills.push(v);
    marvel(sim, 33, 30, 5);
    expect(v.wave).toBeGreaterThan(1);
    expect(v.face).toBeCloseTo(0);
  });
});

describe('teaching by touch', () => {
  it('the pet stands still while it is being stroked', () => {
    const sim = village();
    sim.choosePet('monkey', 'Pip', 20, 20);
    const P = sim.S.pet!;
    P.act = { id: 'wander', ph: 'go', tx: 30, ty: 20, t: 1, tile: [30, 20], go: 0 };
    for (let i = 0; i < 20; i++) {
      sim.petting = 0.35;
      sim.tick();
    }
    expect(P.x).toBeCloseTo(20);
    expect(P.mv).toBe(false);
    run(sim, 3);
    expect(tdist(P.x, P.y, 20, 20)).toBeGreaterThan(0.5);
  });

  it('says what was learned, and how much a longer rub teaches', () => {
    const sim = village();
    sim.choosePet('monkey', 'Pip', 20, 20);
    const P = sim.S.pet!;
    expect(lesson(sim.S)).toBeNull();
    P.last = { id: 'plant', t: sim.S.t };
    expect(lesson(sim.S)).toBe('plant');
    const w = taught(P, 'plant', true, 1.5);
    expect(w).toBeGreaterThan(taught(P, 'plant', true));
    sim.drain();
    sim.stroke(1.5);
    expect(P.w.plant).toBeCloseTo(w);
    expect(sim.drain()).toContainEqual(expect.objectContaining({ k: 'lesson', habit: 'plant', good: true }));
  });

  it('keenness runs from never to always, with a new pet in the middle', () => {
    expect(keen(1)).toBe(0);
    expect(keen(5)).toBeCloseTo(1);
    expect(keen(0.1)).toBeCloseTo(-1);
  });
});

describe('village life', () => {
  const grown = () => {
    const sim = village(), b = newHome(sim, 66, 60, 6);
    return { sim, b };
  };
  const out = (sim: Sim, r: number) => sim.S.vills.filter((v) => !v.in && v.type === 'resident' && tdist(v.x, v.y, 61, 61) < r).length;

  it('people off work visit the Hearth by day and go home again', () => {
    const { sim } = grown();
    sim.S.t = 0.3 * DAY;
    let visits = 0;
    for (let i = 0; i < 600; i++) {
      sim.tick();
      if (out(sim, 3)) visits++;
    }
    expect(visits).toBeGreaterThan(20);
    expect(visits).toBeLessThan(600);
  });

  it('a festival brings everyone nearby to dance round the fire', () => {
    const { sim } = grown();
    sim.S.t = 0.3 * DAY;
    for (let i = 0; i < 40; i++) sim.tick();
    sim.S.fest = 40;
    for (let i = 0; i < 220; i++) sim.tick();
    const all = sim.S.vills.filter((v) => v.type === 'resident' && !v.in && years(sim.S, v) > 5).length; // toddlers may still be on their way
    expect(all).toBeGreaterThan(1);
    expect(out(sim, 3.6)).toBeGreaterThanOrEqual(all);
  });

  it('in a big village the ring round the fire fills up, and the rest dance outside their own doors', () => {
    const { sim, b } = grown();
    sim.S.t = 0.3 * DAY;
    for (let i = 0; i < 40; i++) sim.tick();
    sim.S.fest = 60;
    const room = BALANCE.festFire, set = (n: number) => void ((BALANCE as { festFire: number }).festFire = n);
    set(0); // as if the fire were already crowded
    for (let i = 0; i < 160; i++) sim.tick();
    set(room);
    const all = sim.S.vills.filter((v) => v.type === 'resident' && v.home === b.id && !v.in && !v.mv && years(sim.S, v) > 5);
    expect(all.length).toBeGreaterThan(1);
    for (const v of all) {
      const d = tdist(v.x, v.y, b.x + 0.5, b.y + 0.5);
      expect(d).toBeLessThan(2.6);
      expect(Math.cos(v.face - Math.atan2(b.y + 0.5 - v.y, b.x + 0.5 - v.x))).toBeGreaterThan(0.9); // facing the house
    }
  });

  it('nobody vanishes in the open at nightfall: they walk home first', () => {
    const { sim, b } = grown();
    sim.S.t = 0.3 * DAY;
    for (let i = 0; i < 40; i++) sim.tick();
    const v = sim.S.vills.find((o) => o.type === 'resident' && !o.in)!;
    [v.x, v.y] = [61, 63.2];
    v.spot = [61, 63.2];
    v.spotT = 99;
    [v.tx, v.ty] = v.spot;
    sim.S.t = 0.84 * DAY;
    for (let i = 0; i < 20; i++) sim.tick();
    expect(v.in).toBe(false);
    for (let i = 0; i < 200; i++) sim.tick();
    expect(v.in).toBe(true);
    expect(tdist(v.x, v.y, b.x + 0.5, b.y + 0.5)).toBeLessThan(2.4); // at the door, or a great lodge's gate
  });
});
