import { afterEach, describe, expect, it } from 'vitest';
import { BALANCE, RULES } from './balance';
import { QUEST_VERSION } from './defs';
import { BULK, finishAct, penBed, petLevel, petRise, stakeOf, startAct } from './pet';
import { QUESTS, remapQuest } from './quests';
import { deserialize, serialize } from './save';
import { Sim } from './sim';
import { isWater, slopeOk, tileFlat } from './terrain';
import { centreX, centreY, girthOf, land, mkV, newHome, placeStruct, wayOf } from './village';
import { emptyState } from './worldgen';
import { DAY, TICK, idx, tdist } from './world';

/** A flat world at height 2, midday, with a sheep at (x, y). */
function penSim(x = 26, y = 26, pet = true): Sim {
  const S = emptyState(11);
  S.h.fill(2);
  S.t = DAY * 0.5;
  S.wood = 100;
  const sim = new Sim(S);
  if (pet) sim.choosePet('sheep', 'Wooly', x, y);
  sim.drain();
  return sim;
}
const run = (sim: Sim, seconds: number, until?: () => boolean) => {
  for (let i = 0; i < seconds / TICK; i++) {
    sim.tick();
    if (until?.()) return true;
  }
  return false;
};

describe('the pet pen', () => {
  it('needs a pet, and there is only ever one', () => {
    const sim = penSim(26, 26, false);
    expect(sim.build('pen', 20, 20)).toBe(false);
    expect(sim.drain().some((e) => e.k === 'toast' && /creature first/.test(e.msg))).toBe(true);
    sim.choosePet('sheep', 'Wooly', 26, 26);
    expect(sim.build('pen', 20, 20)).toBe(true);
    // the wood stays in the store until somebody carries it over
    expect(sim.S.wood).toBe(100);
    expect(sim.S.structs.find((s) => s.k === 'pen')!.got).toBe(0);
    sim.drain();
    expect(sim.build('pen', 40, 40)).toBe(false);
    expect(sim.drain().some((e) => e.k === 'toast' && /already have a Creature pen/.test(e.msg))).toBe(true);
  });

  it('gives no job to a villager dropped on it', () => {
    const sim = penSim();
    placeStruct(sim, 'pen', 20, 20, 1);
    const v = mkV(sim, 'settler', 5, 5);
    land(sim, { k: 'v', v }, 20.5, 20.5, false);
    expect(v.job).toBeNull();
    expect(v.type).toBe('settler');
    expect(sim.S.vills).toContain(v);
  });

  it('the tired pet sleeps in its pen, rests twice as fast, and its bedding fertilises nearby farms', () => {
    const sim = penSim(26, 26), S = sim.S, P = S.pet!;
    const pen = placeStruct(sim, 'pen', 20, 20, 1);
    const near = placeStruct(sim, 'farm', 24, 20, 1), far = placeStruct(sim, 'farm', 40, 40, 1);
    P.need = { food: 100, energy: 10, fun: 100 };
    const inPen = () => P.act?.id === 'sleep' && P.act.ph === 'do';
    expect(run(sim, 30, inPen)).toBe(true);
    expect(P.act!.pen).toBe(true);
    expect(tdist(P.x, P.y, ...penBed(sim, P, pen))).toBeLessThan(0.4); // in the straw of the barn
    const e0 = P.need.energy;
    run(sim, 2);
    expect(P.need.energy - e0).toBeCloseTo(2 * BALANCE.petSleep * BALANCE.penRest, 0);
    expect(run(sim, 40, () => P.act?.id !== 'sleep')).toBe(true);
    expect(near.fert).toBeGreaterThan(0);
    expect(far.fert).toBe(0);
  });

  it.each([[70, 0.5], [400, 0.78]])('one too big for the barn (xp %i) lies in front of it, whole, and rests as well', (xp, bulk) => {
    for (let turn = 0; turn < 4; turn++) {
      const sim = penSim(24 + turn, 15 + turn * 4), P = sim.S.pet!, pen = placeStruct(sim, 'pen', 20, 20, 1);
      pen.turn = (turn * Math.PI) / 2;
      P.xp = xp;
      P.need = { food: 100, energy: 10, fun: 100 };
      expect(run(sim, 40, () => P.act?.id === 'sleep' && P.act.ph === 'do')).toBe(true);
      const dx = P.x - centreX(pen), dy = P.y - centreY(pen), way = wayOf(pen);
      expect(dx * Math.sin(way) + dy * Math.cos(way)).toBeGreaterThan(bulk); // the barn's mouth is at the middle
      expect(Math.abs(dx * Math.cos(way) - dy * Math.sin(way))).toBeLessThan(0.5);
      const e0 = P.need.energy;
      run(sim, 2);
      expect(P.need.energy - e0).toBeCloseTo(2 * BALANCE.petSleep * BALANCE.penRest, 0);
    }
  });

  it.each([70, 400])('finds another side of the barn to lie on when a home stands in front (xp %i)', (xp) => {
    for (let turn = 0; turn < 4; turn++) {
      const sim = penSim(16, 16), P = sim.S.pet!, pen = placeStruct(sim, 'pen', 20, 20, 1);
      pen.turn = (turn * Math.PI) / 2;
      P.xp = xp;
      const way = wayOf(pen), hx = Math.round(centreX(pen) + Math.sin(way) * 2 - 0.5), hy = Math.round(centreY(pen) + Math.cos(way) * 2 - 0.5);
      const home = newHome(sim, hx, hy, 2);
      P.need = { food: 100, energy: 10, fun: 100 };
      expect(run(sim, 40, () => P.act?.id === 'sleep' && P.act.ph === 'do')).toBe(true);
      expect(tdist(P.x, P.y, centreX(pen), centreY(pen))).toBeLessThan(2.4); // by its barn, not where it stopped
      const [x, y, girth] = girthOf(home);
      expect(tdist(P.x, P.y, x, y)).toBeGreaterThan(girth + BULK[xp > 160 ? 2 : 1]! - 0.1);
    }
  });

  it('Pen sends the pet home to stay there', () => {
    const sim = penSim(30, 30), P = sim.S.pet!;
    expect(sim.penPet()).toBe(false); // nothing built yet
    placeStruct(sim, 'pen', 20, 20, 1);
    expect(sim.penPet()).toBe(true);
    expect(P.mode).toBe('stay');
    expect(P.post).toEqual(penBed(sim, P, sim.S.structs.find((s) => s.k === 'pen')!));
    expect(tdist(P.post![0], P.post![1], 21, 21)).toBeLessThan(0.5); // a little one lies in the barn
  });
});

it.each([0, 100, 200])('is held by a stake out in the open, and by none at home in its pen (xp %i)', (xp) => {
  const sim = penSim(26, 26), P = sim.S.pet!;
  P.xp = xp;
  expect(sim.build('pen', 20, 20)).toBe(true);
  sim.S.structs.find((s) => s.k === 'pen')!.prog = 1;
  sim.sendPet(30, 30);
  expect(stakeOf(sim.S, P)).toEqual([30, 30]);
  sim.penPet();
  expect(P.mode).toBe('stay');
  expect(stakeOf(sim.S, P)).toBeNull();
});

describe('new tricks', () => {
  afterEach(() => void (RULES.shaping = false));

  it('with reshaping out of play, the pet neither learns nor uses a trick that moves the land', () => {
    const sim = penSim(20, 20), P = sim.S.pet!;
    sim.sandbox = true;
    sim.S.best = 999;
    for (let i = 0; i < 3; i++) sim.useTool('flat', 22, 22);
    expect(P.tricks).toEqual([]);
    P.tricks = ['flat', 'isle'];
    P.xp = 200;
    const was = sim.S.h.slice();
    for (let i = 0; i < 600; i++) {
      P.trickCD = 0;
      P.act = null;
      sim.tick();
    }
    expect(sim.S.h).toEqual(was);
  });

  it('watching Level, Rise or two buildings nearby teaches Level, Rise and Build', () => {
    RULES.shaping = true;
    const sim = penSim(20, 20), P = sim.S.pet!;
    sim.sandbox = true;
    sim.S.best = 999;
    sim.useTool('flat', 22, 22);
    sim.useTool('flat', 18, 22);
    expect(P.tricks).toContain('flat');
    sim.useTool('isle', 16, 16);
    sim.useTool('isle', 24, 16);
    expect(P.tricks).toContain('isle');
    expect(sim.build('farm', 26, 20)).toBe(true);
    expect(P.seen.build).toBe(1);
    expect(sim.build('lumber', 20, 28)).toBe(true);
    expect(P.tricks).toContain('build');
  });

  it('Build adds progress to a building site', () => {
    const sim = penSim(20, 20), S = sim.S, P = S.pet!;
    P.xp = BALANCE.petYoung;
    P.tricks = ['build'];
    const site = placeStruct(sim, 'farm', 23, 20, 0);
    let found = false;
    for (let i = 0; i < 60 && !found; i++) {
      P.trickCD = 0;
      startAct(sim, 'help');
      found = P.act?.id === 'trick';
    }
    expect(found).toBe(true);
    expect(P.act!.trick).toBe('build');
    expect(P.act!.s).toBe(site.id);
    finishAct(sim, P.act!);
    expect(site.prog).toBeCloseTo(BALANCE.petBuild);
    expect(P.trickCD).toBe(BALANCE.trickCooldown);
  });

  it('Level smooths a gentle bump, but never breaks a home', () => {
    const sim = penSim(), S = sim.S;
    S.h[idx(30, 30)] = 3;
    expect(slopeOk(S)).toBe(true);
    sim.drain();
    expect(petLevel(sim, 29, 29)).toBe(true);
    expect(S.h[idx(30, 30)]).toBe(2);
    expect(sim.drain().some((e) => e.k === 'terrain')).toBe(true);

    // a home on a little plateau right next to the patch: levelling would tip it, so nothing changes
    for (const [x, y] of [[31, 30], [32, 30], [31, 31], [32, 31]] as const) S.h[idx(x, y)] = 3;
    sim.S.homes.push({ kind: 'home', id: S.uid++, x: 31, y: 30, lv: 0, land: 0, up: 0, pop: 1, grow: 0, nest: 0, tb: 1, tribe: 0, bel: 0 });
    sim.bmap[idx(31, 30)] = S.homes.at(-1)!;
    const before = S.h.slice();
    expect(petLevel(sim, 29, 29)).toBe(false);
    expect(S.h).toEqual(before);
    expect(tileFlat(S, 31, 30)).toBe(true);
    expect(S.homes).toHaveLength(1);
  });

  it('Rise turns a tile of shallow sea by the shore into beach', () => {
    const S = emptyState(12);
    for (let y = 10; y <= 20; y++) for (let x = 10; x <= 20; x++) S.h[idx(x, y)] = 1;
    const sim = new Sim(S);
    expect(isWater(S, 21, 15)).toBe(true);
    expect(petRise(sim, 21, 15)).toBe(true);
    expect(isWater(S, 21, 15)).toBe(false);
    expect(slopeOk(S)).toBe(true);
  });
});

describe('older saves', () => {
  it('keep their quest (mapped onto the longer chain) and their pet learns the new tricks', () => {
    const sim = penSim();
    sim.S.q = 9; // "A real village" in the first chain
    const o = JSON.parse(serialize(sim.S));
    delete o.qv;
    delete o.qd; // (nor which were done: they came in a fixed order)
    o.pet.seen = { bloom: 1, rain: 0, fest: 0 };
    const S = deserialize(JSON.stringify(o))!;
    expect(QUESTS[S.q]!.id).toBe('village');
    expect(S.qv).toBe(QUEST_VERSION);
    const loaded = new Sim(S);
    expect(loaded.S.pet!.seen).toMatchObject({ water: 1, flat: 0, isle: 0, build: 0 });
  });

  it('remapQuest: start, finished chain, and today\'s chain pass through', () => {
    expect(remapQuest(0, 1)).toBe(0);
    expect(remapQuest(13, 1)).toBe(QUESTS.length);
    expect(remapQuest(12, 1)).toBe(QUESTS.length - 1);
    expect(remapQuest(5, QUEST_VERSION)).toBe(5);
  });
});
