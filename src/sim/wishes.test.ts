import { afterEach, describe, expect, it } from 'vitest';
import { BALANCE, RULES } from './balance';
import { feeling } from './belief';
import { takeDown } from './building';
import { knownOf, meet } from './known';
import { bornAgo, lastYear, nameOf, years } from './people';
import { deserialize, serialize } from './save';
import { Sim } from './sim';
import { grabVillager, mkV, newHome, placeStruct } from './village';
import { epitaphOfWish, stepWishes, wishHow, wishOf, WISHES, type WishId } from './wishes';
import { emptyState } from './worldgen';
import { idx, tdist, TICK, type Vill } from './world';

const W = BALANCE.wish;
function village(): Sim {
  const S = emptyState(4);
  S.h.fill(2);
  // the sea lies to the west
  for (let y = 0; y < 128; y++) for (let x = 30; x < 46; x++) S.h[idx(x, y)] = 0;
  const sim = new Sim(S);
  placeStruct(sim, 'hearth', 60, 60, 1);
  S.food = S.wood = 300;
  S.newIn = 1e9;
  S.best = 300;
  S.hands = 'you';
  sim.drain();
  return sim;
}
const run = (sim: Sim, seconds: number) => {
  for (let i = 0; i < seconds / TICK; i++) sim.tick();
};
/** Somebody you know, this long before the end of their life, in a home of their own. */
function old(sim: Sim, left = W.before - 5, lean = 0.4, sex: 0 | 1 = 1): Vill {
  const S = sim.S, b = newHome(sim, 64, 64, 1), v = S.vills.find((o) => o.home === b.id)!;
  Object.assign(v, { sex, mate: 0, lives: 0, more: 0, bel: 80, lean });
  v.born = bornAgo(S, lastYear(v) - left / BALANCE.grownYear);
  meet(sim, v, 'carried');
  knownOf(S, v.id)!.did = [];
  return v;
}
/** With this wish, and sitting where they wait. */
function wishing(k: WishId, more: Partial<Vill> = {}): { sim: Sim; v: Vill } {
  const sim = village(), v = old(sim, W.before - 5, k === 'peace' ? -0.8 : 0.4);
  Object.assign(v, more);
  if (k === 'creature') sim.choosePet('sheep', 'Bramble', 80, 80);
  stepWishes(sim);
  expect(v.wish).toBeTruthy();
  v.wish!.k = k;
  run(sim, 6);
  sim.drain();
  return { sim, v };
}
const carry = (sim: Sim, v: Vill, x: number, y: number, thrown = false): void => {
  expect(grabVillager(sim, v)).toBe(true);
  sim.drop(x, y, thrown);
};
const said = (sim: Sim) => sim.drain().flatMap((e) => (e.k === 'toast' ? [e.msg] : []));

afterEach(() => {
  RULES.death = true;
});

describe('asking', () => {
  it('somebody you know asks once, not long before the end, and sits down outside the door with a lantern', () => {
    const sim = village(), v = old(sim, W.before + 8);
    run(sim, 3);
    expect(v.wish).toBeUndefined();
    run(sim, 16);
    expect(v.wish).toBeTruthy();
    expect(said(sim).some((m) => m.startsWith(`Old ${nameOf(v)} has one last wish`))).toBe(true);
    expect(v.in).toBe(false);
    expect(v.st).toBe('sit');
    expect(tdist(v.x, v.y, 64.5, 64.5)).toBeLessThan(1.4);
  });
  it('by night too: they do not go in until it is over', () => {
    const { sim, v } = wishing('sea');
    const day = 150, at = Math.floor(sim.S.t / day) * day + day * 0.93, by = at - sim.S.t;
    sim.S.t += by;
    for (const o of sim.S.vills) o.born += by;
    run(sim, 8);
    expect(v.in).toBe(false);
    expect(v.st).toBe('sit');
  });
  it('a stranger asks nothing, nor does a Red, nor anyone while somebody else is asking', () => {
    const sim = village(), a = old(sim), S = sim.S;
    const b = mkV(sim, 'settler', 70, 70, { sex: 0, bel: 80, lean: 0.4 }), d = mkV(sim, 'settler', 72, 70, { sex: 0, tribe: 1 });
    for (const o of [b, d]) {
      o.born = bornAgo(S, lastYear(o) - (W.before - 5) / BALANCE.grownYear);
      S.vills.push(o);
    }
    stepWishes(sim);
    expect(a.wish).toBeTruthy();
    expect(b.wish).toBeUndefined();
    meet(sim, b, 'carried');
    stepWishes(sim);
    expect(b.wish).toBeUndefined();
    expect(d.wish).toBeUndefined();
  });
  it('nobody asks with too little time left to do it, or in a world without death', () => {
    const sim = village(), a = old(sim, W.room - 5);
    stepWishes(sim);
    expect(a.wish).toBeUndefined();
    RULES.death = false;
    const s2 = village(), b = old(s2);
    stepWishes(s2);
    expect(b.wish).toBeUndefined();
  });
  it('whoever is afraid of you only ever asks for one thing', () => {
    for (let i = 0; i < 6; i++) {
      const sim = village();
      sim.S.uid += i * 7;
      const v = old(sim, W.before - 5, -0.8);
      stepWishes(sim);
      expect(v.wish!.k).toBe('peace');
    }
  });
  it('only asks for what can be done, and is not so already', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const sim = village(), S = sim.S;
      S.uid += i * 3;
      // (no creature, and no children)
      const v = old(sim);
      stepWishes(sim);
      seen.add(v.wish!.k);
    }
    expect([...seen].sort()).toEqual(['dance', 'sea', 'supper', 'tree']);
    const dry = village();
    dry.S.h.fill(2);
    for (let i = 0; i < 12; i++) dry.S.tree[idx(63 + (i % 4), 62 + Math.floor(i / 4) * 2)] = 1;
    const v = old(dry);
    stepWishes(dry);
    expect(['dance', 'supper']).toContain(v.wish!.k);
  });
  it('nobody asks for a dance before there are people enough for a festival', () => {
    for (let i = 0; i < 24; i++) {
      const sim = village(), S = sim.S;
      S.best = 100;
      S.uid += i * 3;
      const v = old(sim);
      stepWishes(sim);
      expect(v.wish!.k).not.toBe('dance');
    }
  });
  it('with nothing else left to hope for, they hope to be left in peace', () => {
    const sim = village(), S = sim.S;
    S.best = 100;
    S.h.fill(2);
    const v = old(sim);
    S.homes.splice(0);
    v.home = null;
    stepWishes(sim);
    expect(v.wish!.k).toBe('peace');
  });
  it('the last one you heard is not the next', () => {
    for (let i = 0; i < 12; i++) {
      const sim = village(), S = sim.S;
      S.uid += i * 3;
      S.graves.push({ id: 1, x: 90, y: 90, t: 0, sex: 0, age: 80, kids: 0, tribe: 0, wish: { k: 'sea', got: 'kept' } });
      const v = old(sim);
      stepWishes(sim);
      expect(v.wish!.k).not.toBe('sea');
    }
  });
  it('a grandchild who lives somewhere else is asked for by name', () => {
    const sim = village(), v = old(sim), S = sim.S, son = mkV(sim, 'settler', 80, 80, { sex: 0, ma: v.id, born: bornAgo(S, 40) }), kid = mkV(sim, 'settler', 80, 81, { sex: 1, pa: son.id, born: bornAgo(S, 6) });
    S.vills.push(son, kid);
    S.graves.push({ id: 1, x: 90, y: 90, t: 0, sex: 0, age: 80, kids: 0, tribe: 0 });
    stepWishes(sim);
    v.wish = { k: 'kin', who: kid.id, t: S.t, at: [v.x, v.y] };
    expect(wishOf(S, v, v.wish)).toContain(nameOf(kid));
    // and if that child is lost to the village, something else is wished for
    S.vills.splice(S.vills.indexOf(kid), 1);
    S.vills.splice(S.vills.indexOf(son), 1);
    sim.drain();
    run(sim, 1.2);
    expect(v.wish!.k).not.toBe('kin');
    expect(sim.drain().find((e) => e.k === 'toast' && e.msg.includes('new wish'))).toBeTruthy();
  });
});

describe('kept', () => {
  const kept = (sim: Sim, v: Vill) => {
    expect(v.wish!.got).toBe('kept');
    expect(sim.drain().some((e) => e.k === 'wish' && e.ev === 'kept' && e.id === v.id)).toBe(true);
  };
  it('the sea: carried to the shore, they sit and look at it, and are laid to rest there', () => {
    const { sim, v } = wishing('sea'), S = sim.S, was = v.bel, good = S.good;
    carry(sim, v, 47.2, 64);
    kept(sim, v);
    expect(v.bel).toBeGreaterThan(was);
    expect(v.lean).toBeGreaterThan(0.4);
    expect(S.good).toBeGreaterThan(good);
    run(sim, 20);
    expect(tdist(v.x, v.y, 47.2, 64)).toBeLessThan(0.6);
    expect(v.st).toBe('sit');
    expect(v.home).not.toBeNull();
    run(sim, W.before + 45);
    const g = S.graves.find((o) => o.id === v.id)!;
    expect(g.wish).toMatchObject({ k: 'sea', got: 'kept' });
    expect(tdist(g.x, g.y, 47.2, 64)).toBeLessThan(3);
  });
  it('put down anywhere else, they go back to the door and wait', () => {
    const { sim, v } = wishing('sea');
    carry(sim, v, 58, 64);
    expect(v.wish!.got).toBeUndefined();
    run(sim, 30);
    expect(tdist(v.x, v.y, 64.5, 64.5)).toBeLessThan(1.5);
    expect(v.st).toBe('sit');
  });
  it('a tree set down by the door stays there, though the house could use the timber', () => {
    const { sim, v } = wishing('tree'), S = sim.S;
    S.held = { k: 'tree', tree: 2, at: 0 };
    sim.drop(65.6, 66.2, false);
    kept(sim, v);
    expect(S.tree[idx(65, 66)]).toBe(2);
  });
  it('a grandchild put down beside them, or they beside the grandchild', () => {
    for (const who of ['kid', 'old'] as const) {
      const sim = village(), v = old(sim), S = sim.S, kid = mkV(sim, 'settler', 75, 75, { sex: 1, ma: v.id, born: bornAgo(S, 6) });
      S.vills.push(kid);
      stepWishes(sim);
      Object.assign(v.wish!, { k: 'kin', who: kid.id });
      run(sim, 5);
      sim.drain();
      if (who === 'kid') carry(sim, kid, v.x + 0.6, v.y);
      else carry(sim, v, kid.x + 0.6, kid.y);
      kept(sim, v);
    }
  });
  it('a grandchild put down on the house they sit outside of comes out to them', () => {
    const sim = village(), v = old(sim), S = sim.S, kid = mkV(sim, 'settler', 75, 75, { sex: 1, ma: v.id, born: bornAgo(S, 6) }), b = S.homes.find((h) => h.id === v.home)!;
    b.lv = 5;
    S.vills.push(kid);
    stepWishes(sim);
    Object.assign(v.wish!, { k: 'kin', who: kid.id });
    run(sim, 8);
    sim.drain();
    carry(sim, kid, b.x + 0.2, b.y + 0.2);
    kept(sim, v);
    expect(kid.in).toBe(false);
    expect(Math.hypot(kid.x - v.x, kid.y - v.y)).toBeLessThan(2);
    // and goes and sits close against them for a while
    run(sim, 6);
    expect(Math.hypot(kid.x - v.x, kid.y - v.y)).toBeLessThan(0.45);
    expect(kid.st).toBe('sit');
    run(sim, 60);
    expect(kid.call).toBeUndefined();
  });
  it('your creature comes and stands by them', () => {
    const { sim, v } = wishing('creature'), P = sim.S.pet!;
    expect(P).toBeTruthy();
    [P.x, P.y] = [v.x + 1, v.y];
    run(sim, 1.2);
    kept(sim, v);
  });
  it('a festival while they wait', () => {
    const { sim, v } = wishing('dance');
    sim.S.fest = 20;
    run(sim, 1.2);
    kept(sim, v);
  });
  it('a basket for the house', () => {
    const { sim, v } = wishing('supper');
    sim.S.held = { k: 'food', n: 20 };
    sim.drop(64.5, 64.5, false);
    kept(sim, v);
  });
  it('left in peace to the very end', () => {
    const { sim, v } = wishing('peace'), S = sim.S;
    run(sim, W.before + 45);
    expect(S.graves.find((o) => o.id === v.id)!.wish).toMatchObject({ k: 'peace', got: 'kept' });
  });
  it('the family hears of it', () => {
    const { sim, v } = wishing('supper'), S = sim.S, kid = mkV(sim, 'settler', 90, 90, { sex: 1, ma: v.id, born: bornAgo(S, 30), bel: 40, lean: 0 });
    S.vills.push(kid);
    S.held = { k: 'food', n: 20 };
    sim.drop(64.5, 64.5, false);
    expect(kid.bel).toBeGreaterThan(40);
    expect(kid.lean).toBeGreaterThan(0);
  });
});

describe('refused', () => {
  it('nobody came: it goes out, and they die with it', () => {
    const { sim, v } = wishing('sea'), S = sim.S;
    run(sim, W.before + 45);
    const g = S.graves.find((o) => o.id === v.id)!;
    expect(g.wish).toMatchObject({ k: 'sea', got: 'late' });
    const ev = sim.drain();
    expect(ev.some((e) => e.k === 'wish' && e.ev === 'late')).toBe(true);
    expect(ev.some((e) => e.k === 'toast' && e.msg.includes('has died'))).toBe(true);
  });
  it('thrown instead: cruel, and the family will not forget it', () => {
    const { sim, v } = wishing('sea'), S = sim.S, kid = mkV(sim, 'settler', 90, 90, { sex: 1, ma: v.id, born: bornAgo(S, 30), bel: 80, lean: 0.5 });
    S.vills.push(kid);
    carry(sim, v, 47.2, 64, true);
    expect(v.wish).toMatchObject({ got: 'cruel', by: 'thrown' });
    expect(feeling(kid)).toBeLessThan(0.5);
    expect(kid.lean).toBeLessThan(0.5);
    run(sim, W.before + 45);
    expect(S.graves.find((o) => o.id === v.id)!.wish).toMatchObject({ got: 'cruel', by: 'thrown' });
  });
  it('picked up, though it was the one thing they begged you not to do', () => {
    const { sim, v } = wishing('peace');
    expect(grabVillager(sim, v)).toBe(true);
    expect(v.wish).toMatchObject({ got: 'cruel', by: 'held' });
  });
  it('their house brought down', () => {
    const { sim, v } = wishing('tree');
    takeDown(sim, sim.S.homes.find((b) => b.id === v.home)!);
    expect(v.wish).toMatchObject({ got: 'cruel', by: 'wreck' });
  });
  it('once kept, it stays kept', () => {
    const { sim, v } = wishing('sea');
    carry(sim, v, 47.2, 64);
    carry(sim, v, 60, 66, true);
    expect(v.wish!.got).toBe('kept');
  });
});

describe('what is said', () => {
  it('every wish has its own words for asking, for doing and for each way it can end, and none of them is missing a name', () => {
    const sim = village(), v = old(sim), S = sim.S, all = new Set<string>();
    let n = 0;
    for (const k of Object.keys(WISHES) as WishId[]) {
      const w = { k, who: v.id, t: 0, at: [0, 0] as [number, number] };
      for (const s of [wishOf(S, v, w), wishHow(S, v, w)]) expect(s).toMatch(/\w{3}/);
      for (const got of ['kept', 'late', 'cruel'] as const) for (const by of got === 'cruel' ? (['thrown', 'struck', 'pit', 'wreck', 'held'] as const) : [undefined]) {
        if (by === 'held' && k !== 'peace') continue;
        if (k === 'peace' && got === 'late') continue;
        const s = epitaphOfWish(S, { sex: 0 }, { k, got, by, name: 'Bree' });
        expect(s).not.toMatch(/undefined|null|NaN|—|  /);
        expect(s).toMatch(/[.]$/);
        // (a stone says only what the game knows to be so)
        expect(s).not.toMatch(/never very far|same day|saw you|heard|still asks|was busy|a word all the way/);
        all.add(s);
        n++;
      }
    }
    expect(all.size).toBe(n);
  });
  it('a save carries it', () => {
    const { sim, v } = wishing('sea'), S = deserialize(serialize(sim.S))!;
    expect(S.vills.find((o) => o.id === v.id)!.wish).toMatchObject({ k: 'sea' });
    expect(years(S, v)).toBeLessThan(lastYear(v));
  });
});
