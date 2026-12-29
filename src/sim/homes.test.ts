import { describe, expect, it } from 'vitest';
import { BALANCE } from './balance';
import { BMAX, BN, LODGE } from './defs';
import { canGrow, homeAtWork, stepHomes, workOn, workSeconds } from './homes';
import { moveIn } from './people';
import { QUESTS } from './quests';
import { deserialize, serialize } from './save';
import { Sim } from './sim';
import { mkV, newHome, placeStruct, recheck } from './village';
import { DAY, TICK, idx, type Home, type Vill } from './world';

/** A flat green world on a spring morning, with nobody in it. */
function village(): Sim {
  const sim = Sim.newWorld(7), S = sim.S;
  S.h.fill(2);
  S.tree.fill(0);
  S.rock.fill(0);
  S.homes = [];
  S.vills = [];
  S.structs = [];
  S.rival = null;
  S.hinted.noRival = 1;
  S.t = DAY * 0.35;
  S.food = 200;
  S.newIn = 1e9;
  sim.bmap.fill(null);
  recheck(sim);
  return sim;
}
const run = (sim: Sim, seconds: number) => {
  for (let i = 0; i < seconds / TICK; i++) sim.tick();
};
const settler = (sim: Sim, x: number, y: number, o: Partial<Vill> = {}): Vill => {
  const v = mkV(sim, 'settler', x, y, { sex: 0, ...o });
  sim.S.vills.push(v);
  return v;
};

describe('homes grow step by step', () => {
  it('a wanderer starts with a tiny tent for one, whatever the land', () => {
    const sim = village(), S = sim.S, v = settler(sim, 60, 60);
    for (let i = 0; i < 400 && !S.homes.length; i++) sim.tick();
    const b = S.homes[0]!;
    expect([BN[b.lv], b.lv, BMAX[b.lv], b.pop]).toEqual(['Tiny tent', 0, 1, 1]);
    expect(b.land).toBe(LODGE);
    expect(v.home).toBe(b.id);
  });

  it('they work it up one size at a time, never skipping any', () => {
    const sim = village(), S = sim.S, b = newHome(sim, 60, 60, 1), seen = [b.lv];
    for (let i = 0; i < 24; i++) moveInNew(sim, b, i);
    for (let i = 0; i < 12000 && b.lv < LODGE; i++) {
      S.t = DAY * 0.35; // (always morning)
      while (b.pop < BMAX[b.lv]!) moveInNew(sim, b, i);
      stepHomes(sim, 1, 0);
      if (seen.at(-1) !== b.lv) seen.push(b.lv);
    }
    expect(seen).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(S.maxLv).toBe(LODGE);
  });

  it('they only build once enough of them want the room, only by day, and only as far as the land allows', () => {
    const sim = village(), b = newHome(sim, 60, 60, 1);
    b.lv = 2;
    stepHomes(sim, 1, 0);
    expect(b.up).toBe(0); // one person in a hut for six
    b.pop = BALANCE.homeNeeds[2]!;
    stepHomes(sim, 1, 1);
    expect(b.up).toBe(0); // asleep
    stepHomes(sim, 1, 0);
    expect(b.up).toBeGreaterThan(0);
    b.land = 2;
    const was = b.up;
    workOn(sim, b, 1);
    expect([b.lv, b.up]).toEqual([2, was]);
    expect(canGrow(b)).toBe(false);
  });

  it('many hands make light work', () => {
    const b = { lv: 1 } as Home;
    expect(workSeconds(b, 3)).toBeLessThan(workSeconds(b, 1));
    expect(workSeconds(b, 0)).toBeGreaterThan(workSeconds(b, 1));
    expect(workSeconds(b, 6)).toBe(workSeconds(b, 40));
  });

  it('land lost while they build ends the work, and a house too big for its land gets smaller at once', () => {
    const sim = village(), S = sim.S, b = newHome(sim, 60, 60, 4);
    expect(b.lv).toBe(2);
    b.up = 0.5;
    recheck(sim);
    expect(b.up).toBe(0.5);
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (dx || dy) S.tree[idx(60 + dx, 60 + dy)] = 1;
    recheck(sim);
    expect([b.lv, b.up, b.pop]).toEqual([1, 0, 3]);
  });

  it('a couple: one pitches the tent, the other waits close by and moves in once it is a tepee', () => {
    const sim = village(), S = sim.S, a = settler(sim, 60, 60), w = settler(sim, 60.5, 60, { sex: 1 });
    [a.mate, w.mate] = [w.id, a.id];
    for (let i = 0; i < 400 && !S.homes.length; i++) sim.tick();
    const b = S.homes[0]!;
    run(sim, 4);
    expect([b.lv, b.pop]).toEqual([0, 1]);
    expect(S.homes).toHaveLength(1); // no second tent
    run(sim, 40);
    expect(b.lv).toBeGreaterThanOrEqual(1);
    expect([a.home, w.home]).toEqual([b.id, b.id]);
  });

  it('people at home come out and build, and a builder with nothing else to do helps', () => {
    const sim = village(), S = sim.S, b = newHome(sim, 60, 60, 4), H = placeStruct(sim, 'hearth', 66, 60, 1);
    let busy = false;
    for (let i = 0; i < 300; i++) {
      S.t = DAY * 0.35;
      sim.tick();
      busy ||= S.vills.some((v) => v.home === b.id && v.st === 'work');
    }
    expect(busy).toBe(true);
    const w = mkV(sim, 'worker', 64, 60, { role: 'builder', job: H.id });
    S.vills.push(w);
    b.up = 0.01;
    expect(homeAtWork(S, w, 20)).toBe(b);
    for (let i = 0; i < 80 && w.st !== 'work'; i++) sim.tick();
    expect(w.st).toBe('work');
  });

  it('the great lodge quest is also met by three longhouses, where no great lodge will fit', () => {
    const sim = village(), S = sim.S, q = QUESTS.find((x) => x.id === 'lodge')!;
    for (let i = 0; i < 3; i++) {
      expect(q.ok(S)).toBe(false);
      newHome(sim, 40 + i * 10, 60, 1).lv = LODGE - 1;
    }
    expect(q.ok(S)).toBe(true);
    S.homes.pop();
    S.maxLv = LODGE;
    expect(q.ok(S)).toBe(true);
  });

  it('older saves, whose homes began at the tepee, keep every home the size it was', () => {
    const sim = village(), b = newHome(sim, 60, 60, 6), o = JSON.parse(serialize(sim.S));
    expect(BN[b.lv]).toBe('Small hut');
    expect(deserialize(JSON.stringify(o))!.homes[0]!.lv).toBe(b.lv);
    o.fam = 1;
    o.maxLv = 4;
    for (const h of o.homes) {
      h.lv--;
      delete h.up;
      delete h.land;
    }
    const s2 = new Sim(deserialize(JSON.stringify(o))!);
    expect([s2.S.homes[0]!.lv, s2.S.homes[0]!.up, s2.S.maxLv]).toEqual([2, 0, 5]);
  });
});

function moveInNew(sim: Sim, b: Home, i: number): void {
  if (b.pop >= BMAX[b.lv]!) return;
  const v = mkV(sim, 'resident', b.x + 0.5, b.y + 0.5, { sex: (i % 2) as 0 | 1, ma: 9001, pa: 9002 });
  sim.S.vills.push(v);
  moveIn(sim, v, b);
}
