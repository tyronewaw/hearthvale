import { describe, expect, it } from 'vitest';
import { QUESTS, PATIENCE, questsDone } from './quests';
import { deserialize, serialize } from './save';
import { Sim } from './sim';

const all = QUESTS.map((q) => q.id);
/** A new world, with the quests named already finished. */
function world(...done: string[]): Sim {
  const sim = Sim.newWorld(7);
  run(sim, 1);
  sim.S.qd = done;
  sim.S.q = QUESTS.findIndex((q) => !done.includes(q.id));
  sim.S.qAt = sim.S.t;
  sim.drain();
  return sim;
}
const run = (sim: Sim, s: number) => { for (let i = 0; i < s * 10; i++) sim.tick(); };
const news = (sim: Sim) => sim.drain().flatMap((e) => (e.k === 'toast' && e.big ? [e.msg] : []));
const shown = (sim: Sim) => QUESTS[sim.S.q]?.id;

describe('quests in any order', () => {
  it('pays for a quest when it is done, though another is on show', () => {
    const sim = world(), power = sim.S.faith;
    expect(shown(sim)).toBe('pet');
    sim.S.stat.strokes = 1;
    run(sim, 1);
    expect(sim.S.qd).toEqual(['hello']);
    expect(news(sim).filter((m) => m.includes('Say hello'))).toHaveLength(1);
    expect(sim.S.faith).toBeGreaterThanOrEqual(power + 10);
    expect(shown(sim)).toBe('pet');
    run(sim, 3);
    expect(news(sim).filter((m) => m.includes('Say hello'))).toHaveLength(0);
  });

  it('goes on to the next unfinished one, past those already done', () => {
    const sim = world('pet', 'drop', 'match');
    expect(shown(sim)).toBe('hello');
    sim.S.stat.strokes = 1;
    run(sim, 1);
    expect(shown(sim)).toBe('throw');
  });

  it('says it once when several are met together', () => {
    const sim = world('pet');
    sim.S.stat.strokes = sim.S.stat.drops = sim.S.stat.throws = 1;
    run(sim, 1);
    const said = news(sim).filter((m) => m.startsWith('Quest'));
    expect(said).toEqual(['Quests done: Say hello, Lend a hand and Wheee! (+30 prayer power)']);
  });
});

describe('a quest that will not come', () => {
  it('steps aside after ten minutes, and comes round again', () => {
    const left = ['pen', 'tricks', 'goal'], sim = world(...all.filter((id) => !left.includes(id)));
    expect(PATIENCE).toBe(600);
    for (const id of [...left, 'pen']) {
      expect(shown(sim)).toBe(id);
      sim.S.qAt = sim.S.t - PATIENCE + 2;
      run(sim, 1);
      expect(shown(sim)).toBe(id);
      run(sim, 2);
    }
    expect(news(sim)).toEqual([]);
  });
  it('never makes way for one about a creature you have not got', () => {
    const sim = world();
    sim.S.qAt = sim.S.t - PATIENCE;
    run(sim, 1);
    expect(shown(sim)).toBe('drop');
    const last = world(...all.filter((id) => !['pet', 'hello', 'pen', 'tricks'].includes(id)));
    last.S.qAt = last.S.t - PATIENCE;
    run(last, 1);
    expect(shown(last)).toBe('pet');
  });
  it('stays when it is the only one left', () => {
    const sim = world(...all.filter((id) => id !== 'tricks'));
    sim.S.qAt = sim.S.t - PATIENCE;
    run(sim, 1);
    expect(shown(sim)).toBe('tricks');
  });
  it('is all done when every one is', () => {
    const sim = world(...all.filter((id) => id !== 'hello'));
    sim.S.stat.strokes = 1;
    run(sim, 1);
    expect(sim.S.q).toBe(QUESTS.length);
    expect(questsDone(sim.S)).toBe(QUESTS.length);
    run(sim, 1);
    expect(sim.S.q).toBe(QUESTS.length);
  });
});

describe('a world with no Red tribe', () => {
  it('leaves their quests out without a word or a reward', () => {
    const sim = world('pet');
    sim.S.rival = null;
    sim.S.hinted.noRival = 1;
    run(sim, 1);
    expect(sim.S.qd).toEqual(expect.arrayContaining(['neighbours', 'welcome', 'unite']));
    expect(news(sim).join()).not.toMatch(/Neighbours|welcome|One people/);
  });
});

describe('saves', () => {
  it('keep what is done and what is on show', () => {
    const sim = world('pet', 'hello', 'lodge');
    sim.S.qAt = 5;
    const S = deserialize(serialize(sim.S))!;
    expect([S.qd, QUESTS[S.q]!.id, S.qAt]).toEqual([['pet', 'hello', 'lodge'], 'drop', 5]);
  });
  it('from before count every quest up to theirs as done', () => {
    const o = JSON.parse(serialize(world().S));
    delete o.qd;
    delete o.qAt;
    o.q = 3;
    const S = deserialize(JSON.stringify(o))!;
    expect(S.qd).toEqual(all.slice(0, 3));
    expect(QUESTS[S.q]!.id).toBe('match');
    expect(S.qAt).toBe(S.t);
    o.q = 99;
    expect(deserialize(JSON.stringify(o))!.qd).toEqual(all);
  });
  it('forget ids that are no longer quests', () => {
    const o = JSON.parse(serialize(world().S));
    o.qd = ['pet', 'nosuch'];
    expect(deserialize(JSON.stringify(o))!.qd).toEqual(['pet']);
  });
});
