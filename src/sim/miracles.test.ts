import { beforeEach, describe, expect, it } from 'vitest';
import { BALANCE } from './balance';
import { powerCap } from './belief';
import { barTools, burntAt, costOf, domeAt, wetAt } from './miracles';
import { reapable } from './gather';
import { deserialize, serialize } from './save';
import { Sim, homeGrowth } from './sim';
import { fixPet } from './pet';
import { isWater } from './terrain';
import { calcCrops, newHome, placeStruct, rebuildMap } from './village';
import { DAY, N, TICK, idx, tdist } from './world';
import type { MiracleId } from './defs';

const M = BALANCE.miracles;
let sim: Sim, X: number, Y: number;

/** A level, empty plain round (X, Y), far from the village, with a god who has everything. */
function plain(): void {
  sim = Sim.newWorld(42);
  const S = sim.S;
  X = (S.start[0] + 40) % N;
  Y = S.start[1];
  for (let y = -14; y <= 14; y++)
    for (let x = -14; x <= 14; x++) {
      const t = idx(X + x, Y + y);
      S.h[t] = 2;
      S.tree[t] = S.rock[t] = S.flower[t] = 0;
    }
  S.rival = null;
  S.homes = S.homes.filter((b) => b.tribe === 0);
  S.structs = S.structs.filter((b) => b.tribe === 0);
  S.vills = S.vills.filter((v) => v.tribe === 0);
  rebuildMap(sim);
  S.t = DAY * 3.5; // summer, noon
  S.best = 300;
  S.faith = 900;
  sim.drain();
}
const run = (s: number) => {
  for (let i = 0; i < Math.round(s / TICK); i++) sim.tick();
};
/** Hold the button for s seconds, the hand going from (x, y) by (vx, vy) tiles a second. */
function pour(id: MiracleId, s: number, x = X + 0.5, y = Y + 0.5, vx = 0, vy = 0): boolean {
  const ok = sim.pourFrom(id, x, y);
  for (let i = 0; i < Math.round(s / TICK); i++) {
    sim.pourTo(x + vx * i * TICK, y + vy * i * TICK);
    sim.tick();
  }
  sim.pourStop();
  return ok;
}
const god = (tier: number) => {
  sim.S.tier = tier;
  sim.S.nature = [0, 0.5, 0.9][Math.abs(tier)]! * Math.sign(tier);
};
const somebody = (x: number, y: number) => {
  const v = sim.S.vills[0]!;
  Object.assign(v, { x, y, px: x, py: y, tx: x, ty: y, in: false, type: 'settler', job: null, home: null, spot: null, goal: null, st: '', dizzy: 0, end: 0 });
  return v;
};
beforeEach(plain);

describe('what a miracle costs', () => {
  it('is a share of all the power you can hold, so it never becomes small change', () => {
    const S = sim.S;
    S.belief = 0;
    expect(costOf(S, 'water')).toBe(M.water.least);
    S.belief = 500;
    expect(costOf(S, 'water')).toBeCloseTo(powerCap(S) * M.water.share, 0);
    expect(costOf(S, 'fire')).toBeCloseTo(powerCap(S) * M.fire.share, 0);
  });
  it('poured, it runs out of you evenly: let go early and it costs less', () => {
    const S = sim.S, cost = costOf(S, 'water');
    pour('water', 1.5);
    const little = 900 - S.faith;
    expect(little).toBeGreaterThan(cost * 0.1);
    expect(little).toBeLessThan(cost * 0.4);
  });
  it('thrown, all of it goes as it leaves the hand, and it lands with nothing left to pay', () => {
    const S = sim.S;
    S.faith = costOf(S, 'water');
    expect(sim.hurl('water')).toBe(true);
    expect(S.faith).toBeLessThan(1);
    expect(sim.hurl('water')).toBe(false);
    sim.burst('water', X, Y, 1, 0);
    expect(wetAt(S, X, Y)).toBe(true);
  });
  it('stops when the power runs out', () => {
    const S = sim.S;
    S.faith = costOf(S, 'water') * 0.3;
    sim.pourFrom('water', X, Y);
    run(4);
    expect(sim.pour).toBeNull();
    expect(S.faith).toBeLessThan(5);
  });
});

describe('who has which', () => {
  it('stand in the bar in fixed places, the last three empty until they are given', () => {
    const S = sim.S, common = ['hand', 'build', 'totem', 'water', 'fest'];
    S.tier = 0;
    expect(barTools(S)).toEqual([...common, null, null, null]);
    S.tier = 1;
    expect(barTools(S)).toEqual([...common, 'heal', 'shield', null]);
    S.tier = -2;
    expect(barTools(S)).toEqual([...common, 'fire', 'bolt', 'meteor']);
    expect(barTools(S, true)).toHaveLength(11);
  });

  it('Water comes with a village, and the Festival with a big one', () => {
    sim.S.best = 10;
    expect(sim.pourFrom('water', X, Y)).toBe(false);
    expect(sim.hurl('water')).toBe(false);
    sim.S.best = 30;
    expect(sim.pourFrom('water', X, Y)).toBe(true);
    sim.pourStop();
    expect(sim.pourFrom('fest', X, Y)).toBe(false);
  });
  it('the rest are given to the kind or to the cruel, never both', () => {
    for (const id of ['heal', 'fire', 'verdant', 'meteor'] as const) expect(sim.may(id)?.why).toBe('gift');
    god(1);
    expect(sim.may('heal')).toBeNull();
    expect(sim.may('shield')).toBeNull();
    for (const id of ['fire', 'bolt', 'verdant', 'meteor'] as const) expect(sim.may(id)?.why).toBe('gift');
    god(-2);
    for (const id of ['fire', 'bolt', 'meteor'] as const) expect(sim.may(id)).toBeNull();
    for (const id of ['heal', 'shield', 'verdant'] as const) expect(sim.may(id)?.why).toBe('gift');
  });
  it('in the sandbox a god has them all, for nothing', () => {
    sim.sandbox = true;
    sim.S.best = 0;
    for (const id of ['water', 'heal', 'fire', 'meteor'] as const) expect(sim.may(id)).toBeNull();
    pour('fire', 2);
    expect(sim.S.faith).toBeCloseTo(900, -1);
  });
  it('they rest after use, less if you used little of them; Water never does', () => {
    god(1);
    pour('water', 2);
    expect(sim.may('water')).toBeNull();
    pour('heal', 1);
    expect(sim.may('heal')?.why).toBe('rest');
    run(M.rest * 0.5);
    expect(sim.may('heal')).toBeNull();
    expect(sim.hurl('heal')).toBe(true);
    run(M.rest * 0.5);
    expect(sim.may('heal')?.why).toBe('rest');
    run(M.rest * 0.55);
    expect(sim.may('heal')).toBeNull();
  });
});

describe('Water', () => {
  it('poured, grows things tile by tile where the stream goes, and nowhere else', () => {
    const S = sim.S;
    pour('water', 4, X - 5, Y + 0.5, 2.5, 0);
    let along = 0, off = 0;
    for (let i = -5; i <= 4; i++) {
      if (S.flower[idx(X + i, Y)]) along++;
      if (S.flower[idx(X + i, Y + 6)]) off++;
    }
    expect(along).toBeGreaterThan(4);
    expect(off).toBe(0);
  });
  it('wheat shoots up ripe under it, in any season', () => {
    const S = sim.S, f = placeStruct(sim, 'farm', X, Y, 1), t = idx(X - 1, Y);
    calcCrops(sim);
    expect(f.prog).toBe(1);
    expect(sim.crops.has(t)).toBe(true);
    S.t = DAY * 9.5; // the dead of winter
    S.grown[t] = 0.1;
    expect(reapable(sim, t)).toBe(false);
    pour('water', 1, X - 0.5, Y + 0.5);
    run(3);
    expect(reapable(sim, t)).toBe(true);
  });
  it('homes and farms it falls on do better for a while', () => {
    const S = sim.S, b = newHome(sim, X, Y, 2), was = homeGrowth(S, b, 1);
    pour('water', 1, X + 0.5, Y + 0.5);
    expect(homeGrowth(S, b, 1)).toBeCloseTo(was * BALANCE.rainGrowth);
    run(M.water.seconds + 2);
    expect(wetAt(S, X + 0.5, Y + 0.5)).toBe(false);
  });
  it('thrown, it bursts over a wide ring, and those it catches are left dripping and not amused', () => {
    const S = sim.S, v = somebody(X + 1, Y), far = S.vills[1]!;
    Object.assign(far, { x: X + 9, y: Y, in: false });
    v.lean = far.lean = 0;
    sim.hurl('water');
    sim.burst('water', X, Y, 1, 0);
    expect(v.lean).toBeLessThan(0);
    expect(far.lean).toBeGreaterThan(0);
    expect(wetAt(S, X + 4, Y)).toBe(true);
  });
  it('puts out fire and brings burnt trees back', () => {
    const S = sim.S, t = idx(X, Y);
    S.tree[t] = 1;
    S.zones.push({ k: 'flame', x: X + 0.5, y: Y + 0.5, r: 0.6, t: 14, d: 14 });
    run(2);
    expect(burntAt(S, t)).toBe(true);
    pour('water', 1);
    expect(S.zones.some((z) => z.k === 'flame')).toBe(false);
    expect(burntAt(S, t)).toBe(false);
    expect(S.tree[t]).toBe(1);
  });
});

describe('Heal', () => {
  beforeEach(() => god(1));
  it('takes away fright and hurts, and those it touches work with a will', () => {
    const S = sim.S, v = somebody(X, Y);
    v.dizzy = 5;
    v.call = { x: X, y: Y, t: 9, why: 'fear' };
    S.scare = 0.5;
    pour('heal', 2);
    expect(v.dizzy).toBeLessThanOrEqual(0);
    expect(v.call).toBeUndefined();
    expect(S.scare).toBeLessThan(0.45);
    expect(v.spur).toBeGreaterThan(S.t);
    expect(v.lean).toBeGreaterThan(0);
  });
  it('thrown, it reaches a whole crowd', () => {
    const v = somebody(X + 6, Y);
    sim.hurl('heal');
    sim.burst('heal', X, Y, 0, 0);
    expect(v.spur).toBeGreaterThan(sim.S.t);
  });
});

describe('Shield', () => {
  beforeEach(() => god(1));
  it('grows for as long as you pour, then stands a while', () => {
    const S = sim.S, size = () => S.zones.find((z) => z.k === 'dome')?.r ?? 0;
    sim.pourFrom('shield', X, Y);
    run(1);
    const small = size();
    run(4);
    expect(size()).toBeGreaterThan(small + 2);
    sim.pourStop();
    run(60);
    expect(size()).toBeGreaterThan(5);
    run(40);
    expect(size()).toBe(0);
  });
  it('keeps winter off the homes inside', () => {
    const S = sim.S, b = newHome(sim, X, Y, 2);
    S.t = DAY * 10.5; // winter
    const was = homeGrowth(S, b, BALANCE.growSeason[3]!);
    pour('shield', 5);
    expect(homeGrowth(S, b, BALANCE.growSeason[3]!)).toBeGreaterThan(was * 1.3);
  });
  it('stops fire at the thread', () => {
    const S = sim.S;
    pour('shield', 6);
    god(-2);
    expect(domeAt(S, X, Y)).toBeTruthy();
    pour('fire', 2);
    pour('meteor', 6);
    run(3);
    expect(S.zones.some((z) => z.k === 'flame')).toBe(false);
  });
  it('only one stands at a time', () => {
    pour('shield', 3);
    sim.S.rest = {};
    pour('shield', 3, X + 12, Y);
    run(3);
    expect(sim.S.zones.filter((z) => z.k === 'dome')).toHaveLength(1);
  });
  it('thrown, it is a gust that blows people over, and fires out, and nobody is lost', () => {
    const S = sim.S, v = somebody(X + 2, Y), n = S.vills.length;
    S.zones.push({ k: 'flame', x: X, y: Y + 1, r: 0.6, t: 14, d: 14 });
    sim.drain();
    sim.hurl('shield');
    sim.burst('shield', X, Y, 0, 0);
    const up = sim.drain().filter((e) => e.k === 'launch');
    expect(up.some((e) => e.k === 'launch' && e.obj.k === 'v' && e.obj.v === v && e.vx > 0)).toBe(true);
    expect(S.vills.length + S.flying.length).toBe(n);
    expect(S.zones.some((z) => z.k === 'flame')).toBe(false);
  });
});

describe('Fire', () => {
  beforeEach(() => god(-1));
  it('poured, leaves a wall of flame where the hand went, which burns down by itself', () => {
    const S = sim.S;
    pour('fire', 4, X - 5, Y + 0.5, 2.5, 0);
    const xs = S.zones.filter((z) => z.k === 'flame').map((z) => z.x);
    expect(xs.length).toBeGreaterThan(7);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(6);
    run(M.fire.wall + 1);
    expect(S.zones.some((z) => z.k === 'flame')).toBe(false);
  });
  it('trees burn to black trunks, and come back in a day; wheat burns to ash that feeds the soil', () => {
    const S = sim.S, f = placeStruct(sim, 'farm', X, Y, 1), t = idx(X - 1, Y), w = idx(X - 4, Y);
    calcCrops(sim);
    S.tree[w] = 2;
    pour('fire', 3, X - 4.5, Y + 0.5, 1.6, 0);
    run(3);
    expect(burntAt(S, w)).toBe(true);
    expect(S.tree[w]).toBe(2);
    expect(reapable(sim, t)).toBe(false);
    expect(f.fert).toBeGreaterThan(DAY * 0.5);
    S.t += DAY;
    expect(burntAt(S, w)).toBe(false);
  });
  it('never burns a home of ours: it goes out against the wall', () => {
    const S = sim.S;
    newHome(sim, X, Y, 2);
    pour('fire', 3);
    run(1.5);
    expect(S.zones.filter((z) => z.k === 'flame' && tdist(z.x, z.y, X + 0.5, Y + 0.5) < 0.9)).toHaveLength(0);
    expect(S.homes.some((b) => b.x === X && b.y === Y)).toBe(true);
  });
  it('people run from it, and fear you for it', () => {
    const v = somebody(X + 2, Y + 0.5);
    v.lean = 0;
    pour('fire', 2.5);
    expect(tdist(v.x, v.y, X + 0.5, Y + 0.5)).toBeGreaterThan(2.5);
    expect(v.lean).toBeLessThan(0);
    expect(sim.S.bad).toBeGreaterThan(sim.S.good);
  });
  it('is beaten out by a wall and drowned by water, and the two look different', () => {
    god(-2);
    newHome(sim, X, Y, 2);
    const seen = () => new Set(sim.drain().filter((e) => e.k === 'strike').map((e) => (e as { what: string }).what));
    pour('fire', 1);
    let w = seen();
    expect([w.has('snuff'), w.has('douse')]).toEqual([true, false]);
    pour('water', 2, X + 7.5, Y + 0.5);
    sim.S.rest = {};
    seen();
    pour('fire', 1, X + 7.5, Y + 0.5);
    w = seen();
    expect([w.has('snuff'), w.has('douse')]).toEqual([false, true]);
  });
  it('thrown, it bounces on the way it was going, setting fire each time', () => {
    const S = sim.S;
    sim.hurl('fire');
    sim.burst('fire', X - 5, Y, 8, 0);
    run(3);
    const xs = S.zones.filter((z) => z.k === 'flame').map((z) => z.x);
    expect(Math.min(...xs)).toBeLessThan(X - 4);
    expect(Math.max(...xs)).toBeGreaterThan(X + 1);
  });
  it('there is only so much fire in the world', () => {
    sim.sandbox = true;
    for (let i = 0; i < 6; i++) pour('fire', 5, X - 10, Y - 6 + i * 2, 4, 0);
    expect(sim.S.zones.filter((z) => z.k === 'flame').length).toBeLessThanOrEqual(M.fire.most);
  });
  it('dies in the sea', () => {
    const S = sim.S, t = S.h.findIndex((h, i) => h === 0 && isWater(S, i % N, (i / N) | 0));
    pour('fire', 2, (t % N) + 0.5, ((t / N) | 0) + 0.5);
    expect(S.zones.some((z) => z.k === 'flame')).toBe(false);
  });
});

describe('Lightning', () => {
  beforeEach(() => god(-1));
  it('poured, strikes again and again where the hand is, up to so many', () => {
    sim.pourFrom('bolt', X, Y);
    let n = 0;
    for (let i = 0; i < 120; i++) {
      sim.tick();
      n += sim.drain().filter((e) => e.k === 'strike' && e.what === 'bolt').length;
    }
    expect(n).toBe(M.bolt.bolts);
    expect(sim.pour).toBeNull();
  });
  it('one strike costs only its own share', () => {
    const S = sim.S;
    pour('bolt', 0.6);
    expect(900 - S.faith).toBeLessThan(costOf(S, 'bolt') / M.bolt.bolts + 3);
  });
  it('finds the tallest thing near: a tree is left black, and people stand frozen, then work the harder', () => {
    const S = sim.S, t = idx(X + 1, Y), v = somebody(X + 4, Y);
    S.tree[t] = 1;
    sim.pourFrom('bolt', X + 0.5, Y + 0.5);
    run(0.5);
    sim.pourStop();
    expect(burntAt(S, t)).toBe(true);
    expect(v.call?.why).toBe('fear');
    expect(v.spur).toBeGreaterThan(S.t);
  });
  it('thrown, leaps from one thing to the next', () => {
    const S = sim.S;
    for (let i = 0; i < 9; i++) S.tree[idx(X + i * 2 - 6, Y)] = 1;
    sim.hurl('bolt');
    sim.drain();
    sim.burst('bolt', X - 6, Y, 1, 0);
    const hits = [];
    for (let i = 0; i < 40; i++) {
      sim.tick();
      hits.push(...sim.drain().filter((e) => e.k === 'strike' && e.what === 'link'));
    }
    expect(hits).toHaveLength(M.bolt.links);
    let burnt = 0;
    for (let i = 0; i < 9; i++) if (burntAt(S, idx(X + i * 2 - 6, Y))) burnt++;
    expect(burnt).toBeGreaterThanOrEqual(M.bolt.links - 1);
  });
});

describe('Verdant', () => {
  beforeEach(() => god(2));
  it('poured, a green path that mends scorched land', () => {
    const S = sim.S, t = idx(X, Y);
    S.land[t] = -80;
    pour('verdant', 3, X - 4, Y + 0.5, 3, 0);
    expect(S.land[t]).toBeGreaterThan(-30);
    let n = 0;
    for (let i = -4; i < 5; i++) if (S.tree[idx(X + i, Y)] || S.flower[idx(X + i, Y)]) n++;
    expect(n).toBeGreaterThan(5);
  });
  it('thrown, a whole wood springs up, but never on the fields round a home', () => {
    const S = sim.S;
    newHome(sim, X + 4, Y, 2);
    sim.hurl('verdant');
    sim.burst('verdant', X, Y, 0, 0);
    let n = 0, near = 0;
    for (let y = -7; y <= 7; y++) for (let x = -7; x <= 7; x++) if (S.tree[idx(X + x, Y + y)]) Math.max(Math.abs(x - 4), Math.abs(y)) <= 2 ? near++ : n++;
    expect(n).toBeGreaterThan(30);
    expect(near).toBe(0);
  });
});

describe('Meteor', () => {
  beforeEach(() => god(-2));
  it('poured, three stones; thrown, nine over a wide ring', () => {
    const count = (s: number) => {
      const at: [number, number][] = [];
      for (let i = 0; i < s / TICK; i++) {
        sim.tick();
        for (const e of sim.drain()) if (e.k === 'strike' && e.what === 'meteor') at.push([e.x, e.y]);
      }
      return at;
    };
    sim.pourFrom('meteor', X, Y);
    expect(count(10)).toHaveLength(M.meteor.pour);
    sim.S.rest = {};
    sim.hurl('meteor');
    sim.burst('meteor', X, Y, 0, 0);
    const many = count(8);
    expect(many).toHaveLength(M.meteor.throw);
    expect(Math.max(...many.map(([x, y]) => tdist(x, y, X, Y)))).toBeGreaterThan(3);
  });
  it('throws people clear, and nobody is ever hurt', () => {
    const S = sim.S, v = somebody(X + 0.5, Y + 0.5), n = S.vills.length;
    sim.hurl('meteor');
    sim.burst('meteor', X, Y, 0, 0);
    v.dizzy = 99;
    let up = false;
    for (let i = 0; i < 80; i++) {
      sim.tick();
      if (sim.drain().some((e) => e.k === 'launch')) up = true;
    }
    expect(up).toBe(true);
    expect(S.vills.length + S.flying.length).toBe(n);
  });
  it('misses our own homes', () => {
    const S = sim.S;
    for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) newHome(sim, X + x * 3, Y + y * 3, 1);
    const all = S.homes.slice();
    sim.hurl('meteor');
    sim.burst('meteor', X, Y, 0, 0);
    const hits: [number, number][] = [];
    for (let i = 0; i < 80; i++) {
      sim.tick();
      for (const e of sim.drain()) if (e.k === 'strike' && e.what === 'meteor') hits.push([e.x, e.y]);
    }
    for (const b of all) expect(S.homes).toContain(b);
    for (const [x, y] of hits) for (const b of all) expect(tdist(x, y, b.x + 0.5, b.y + 0.5)).toBeGreaterThan(1);
  });
});

describe('Festival', () => {
  it('poured, everyone celebrates; thrown, fireworks draw a crowd', () => {
    const S = sim.S;
    S.best = 300;
    S.belief = 0;
    pour('fest', 0.3);
    expect(S.fest).toBeGreaterThan(30);
    S.fest = 0;
    S.rest = {};
    const v = somebody(X + 6, Y);
    sim.hurl('fest');
    sim.burst('fest', X, Y, 0, 0);
    let n = 0;
    for (let i = 0; i < 60; i++) {
      sim.tick();
      n += sim.drain().filter((e) => e.k === 'strike' && e.what === 'firework').length;
    }
    expect(n).toBeGreaterThan(4);
    expect(tdist(v.x, v.y, X, Y)).toBeLessThan(5);
  });
});

describe('the creature and older saves', () => {
  it('learns Water by watching it twice', () => {
    sim.choosePet('monkey', 'Pip', X, Y);
    pour('water', 2);
    pour('water', 2);
    expect(sim.S.pet!.tricks).toContain('water');
  });
  it('one that knew Bloom or Rain knows Water instead', () => {
    sim.choosePet('monkey', 'Pip', X, Y);
    const P = sim.S.pet!;
    (P as unknown as { tricks: string[] }).tricks = ['bloom', 'rain', 'fest'];
    (P as unknown as { seen: object }).seen = { bloom: 2, rain: 3, fest: 2 };
    fixPet(P);
    expect(P.tricks).toEqual(['water', 'fest']);
    expect(P.seen.water).toBe(3);
  });
  it('a save keeps what stands and what is burnt; older ones have neither', () => {
    const S = sim.S;
    S.zones.push({ k: 'dome', x: X, y: Y, r: 5, t: 40, d: 90 });
    S.burnt[7] = S.t + 50;
    const T = deserialize(serialize(S))!;
    expect(T.zones).toHaveLength(1);
    expect(burntAt(T, 7)).toBe(true);
    const old = JSON.parse(serialize(S));
    for (const k of ['zones', 'strikes', 'burnt', 'rest', 'wet', 'ripe']) delete old[k];
    old.rains = [{ x: 5, y: 5, t: 10, r: 5, d: 25 }];
    const O = deserialize(JSON.stringify(old))!;
    expect(O.burnt).toEqual({});
    expect(wetAt(O, 5, 5)).toBe(true); // rain that was falling goes on
  });
});
