import { describe, expect, it } from 'vitest';
import { BALANCE } from './balance';
import type { MiracleId } from './defs';
import { costOf } from './miracles';
import { festivalImpress, rivalMood, stepRival } from './rival';
import { Sim } from './sim';
import { mkV, newHome, placeStruct } from './village';
import { emptyState } from './worldgen';
import { DAY, TICK } from './world';

/** A flat world: a small Red village round (60, 60), ours far away at (10, 10), and a god who has everything. */
function reds(): Sim {
  const S = emptyState(21);
  S.h.fill(2);
  S.t = DAY * 0.5;
  const sim = new Sim(S);
  placeStruct(sim, 'hearth', 10, 10, 1);
  placeStruct(sim, 'hearth', 60, 60, 1, 1);
  for (const [x, y] of [[66, 60], [66, 65], [60, 67], [77, 60]] as const) newHome(sim, x, y, 4, 1);
  S.rival = { joined: 0, united: false, elder: 999, fest: 0, festIn: 9999 };
  S.best = 999;
  sim.sandbox = true;
  sim.drain();
  return sim;
}
const red = (sim: Sim, x: number, y: number) => sim.S.homes.find((b) => b.x === x && b.y === y)!;
const hurl = (sim: Sim, id: MiracleId, x: number, y: number) => {
  sim.hurl(id);
  sim.burst(id, x, y, 0, 0);
};
const run = (sim: Sim, s: number) => {
  for (let i = 0; i < s / TICK; i++) sim.tick();
};

describe('the same wonder again and again', () => {
  it('fifteen splashes in a minute do not win a Red home, even while they celebrate', () => {
    for (const fest of [0, 60]) {
      const sim = reds(), b = red(sim, 66, 60);
      sim.S.rival!.fest = fest;
      for (let i = 0; i < 15; i++) {
        hurl(sim, 'water', 66, 62);
        run(sim, 4);
      }
      expect(b.tribe, fest ? 'festival' : 'plain').toBe(1);
      expect(b.bel).toBeGreaterThan(20);
    }
  });
  it('different wonders each count afresh', () => {
    const bel = (ids: MiracleId[]) => {
      const sim = reds();
      for (const id of ids) hurl(sim, id, 66, 62);
      return red(sim, 66, 60).bel;
    };
    expect(bel(['water', 'heal', 'verdant'])).toBeGreaterThan(bel(['water', 'water', 'water']) * 1.4);
  });
  it('and it is forgotten after a while', () => {
    const sim = reds(), b = red(sim, 66, 60);
    hurl(sim, 'water', 66, 62);
    const first = b.bel;
    for (let i = 0; i < 400; i++) stepRivalOnly(sim);
    b.bel = 0;
    hurl(sim, 'water', 66, 62);
    expect(b.bel).toBeGreaterThan(first * 0.9);
  });
});
const stepRivalOnly = (sim: Sim) => {
  run(sim, 1);
};

describe('cruelty to the Reds', () => {
  it('those it strikes like you less, not more', () => {
    for (const id of ['fire', 'bolt', 'meteor'] as const) {
      const sim = reds(), b = red(sim, 66, 60);
      b.bel = 50;
      hurl(sim, id, 66, 61);
      expect(b.bel, id).toBeLessThan(50);
      expect(rivalMood(sim.S, b)).toMatch(/hurt/i);
    }
  });
  it('those who watch from further off are awed, and join out of dread if they join', () => {
    const sim = reds(), b = red(sim, 77, 60);
    hurl(sim, 'fire', 66, 60);
    expect(b.bel).toBeGreaterThan(0);
    b.bel = 99.9;
    b.fear = 80;
    run(sim, 1);
    hurl(sim, 'fire', 66, 60);
    expect(b.tribe).toBe(0);
    expect(sim.S.vills.filter((v) => v.home === b.id).every((v) => v.lean < 0)).toBe(true);
  });
});

describe('their festivals', () => {
  it('wait until you have a miracle to bless them with', () => {
    const sim = reds(), S = sim.S;
    S.best = 10;
    S.rival!.festIn = 1;
    for (let i = 0; i < 30; i++) stepRival(sim, 1);
    expect(S.rival!.fest).toBe(0);
    S.best = 999;
    for (let i = 0; i < 30 && !S.rival!.fest; i++) stepRival(sim, 1);
    expect(S.rival!.fest).toBeGreaterThan(0);
  });
});

describe('gifts that leave', () => {
  it('says how many', () => {
    const sim = reds(), S = sim.S;
    sim.sandbox = false;
    S.tier = 2;
    S.nature = 0;
    S.vills.push(mkV(sim, 'settler', 12, 12));
    run(sim, 3);
    expect(S.tier).toBe(0);
    const said = sim.drain().filter((e) => e.k === 'toast').map((e) => (e.k === 'toast' ? e.msg : ''));
    expect(said.some((m) => /gifts have left you/i.test(m))).toBe(true);
  });
});

describe('a kind god\'s Shield, thrown', () => {
  it('ruffles our own people but does not turn them against you', () => {
    const sim = reds(), S = sim.S, v = mkV(sim, 'settler', 20.5, 20.5);
    v.bel = 60;
    v.lean = 0.6;
    S.vills.push(v);
    const bad = S.bad;
    hurl(sim, 'shield', 20, 20);
    expect(v.lean).toBeGreaterThanOrEqual(0.6);
    expect(S.bad).toBe(bad);
  });
});

describe('BALANCE', () => {
  it('a first blessing still counts for as much as it says', () => {
    const sim = reds(), b = red(sim, 66, 60);
    hurl(sim, 'water', 66, 62);
    expect(b.bel).toBeCloseTo(BALANCE.impressBless);
  });
});

describe('a miracle you can pour but not throw', () => {
  it('says so', () => {
    const sim = reds(), S = sim.S;
    sim.sandbox = false;
    S.faith = 6;
    expect(sim.hurl('water')).toBe(false);
    expect(sim.drain().some((e) => e.k === 'toast' && /to throw it yet/.test(e.msg))).toBe(true);
  });
});

describe('festivals', () => {
  it('wear thin on the Reds too, when they come one after another', () => {
    const sim = reds(), b = red(sim, 66, 60);
    newHome(sim, 80, 66, 2);
    festivalImpress(sim);
    const first = b.bel;
    expect(first).toBeGreaterThan(5);
    for (let i = 0; i < 5; i++) festivalImpress(sim);
    expect(b.tribe).toBe(1);
    expect(b.bel).toBeLessThan(first * 3);
  });
});

describe('a miracle you can only pour', () => {
  it('is only offered when there is enough to begin', () => {
    for (const id of ['fire', 'bolt', 'meteor', 'water'] as const) {
      const sim = reds(), S = sim.S, cost = costOf(S, id);
      S.nature = -1;
      S.tier = -2;
      sim.sandbox = false;
      for (const part of [0.05, 0.12, 0.2, 0.3, 0.4]) {
        S.faith = cost * part;
        const no = sim.may(id);
        expect(!!sim.pourFrom(id, 66, 62), `${id} at ${part}`).toBe(!no);
        sim.pourStop();
        S.rest = {} as never;
      }
    }
  });
});
