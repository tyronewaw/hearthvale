import { describe, expect, it } from 'vitest';
import { Sim } from './sim/sim';
import { serialize } from './sim/save';
import { Worlds, nameFor, newId, type Store, type World } from './worlds';

/** A shelf in memory; `full` refuses new worlds, `bad` loses the end of them. */
const shelf = (how: 'good' | 'full' | 'bad' = 'good') => {
  const m = new Map<string, World>();
  const s: Store = {
    all: async () => [...m.values()],
    get: async (id) => m.get(id),
    put: async (w) => {
      if (how === 'full') throw new Error('full');
      m.set(w.id, how === 'bad' ? { ...w, raw: w.raw.slice(0, -9) } : w);
    },
    drop: async (id) => void m.delete(id),
  };
  return s;
};
const world = (seed: number, name?: string) => {
  const S = Sim.newWorld(seed).S;
  S.wid = newId(seed);
  if (name) S.name = name;
  return S;
};

describe('worlds on the shelf', () => {
  it('gives back exactly the world that was put there, with its name and people on the card', async () => {
    const W = new Worlds(shelf()), S = world(42, 'Pip’s island'), raw = serialize(S), w = await W.keep(raw, 5, 'pic');
    expect(await W.raw(w.id)).toBe(raw);
    expect(await W.list(null)).toEqual([{ id: S.wid, name: 'Pip’s island', day: 1, people: 6, season: 0, pet: null, at: 5, pic: 'pic' }]);
  });
  it('keeps one copy of each world, the newest, and never drops its picture', async () => {
    const W = new Worlds(shelf()), S = world(42);
    await W.keep(serialize(S), 5, 'pic');
    S.wood = 77;
    await W.keep(serialize(S), 9, null);
    const l = await W.list(null);
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ at: 9, pic: 'pic' });
    expect(JSON.parse((await W.raw(S.wid!))!).wood).toBe(77);
  });
  it('never puts an older day of a world over a newer one: both are kept', async () => {
    const W = new Worlds(shelf()), S = world(42, 'Home'), old = serialize(S);
    S.t = 150 * 6;
    const late = serialize(S);
    await W.keep(late, 5, null);
    const other = await W.keep(old, 9, null);
    expect(await W.raw(S.wid!)).toBe(late);
    expect(other.id).not.toBe(S.wid);
    expect((await W.list(null)).map((w) => w.name)).toEqual(['Home, day 1', 'Home']);
  });
  it('lists the last played first, without the one being played', async () => {
    const W = new Worlds(shelf()), a = world(1), b = world(2), c = world(3);
    await W.keep(serialize(a), 1, null);
    await W.keep(serialize(b), 3, null);
    await W.keep(serialize(c), 2, null);
    expect((await W.list(b.wid!)).map((w) => w.id)).toEqual([c.wid, a.wid]);
  });
  it('says so when a world did not make it, so that nothing takes its place', async () => {
    const raw = serialize(world(42));
    await expect(new Worlds(shelf('full')).keep(raw, 1, null)).rejects.toThrow();
    await expect(new Worlds(shelf('bad')).keep(raw, 1, null)).rejects.toThrow();
    await expect(new Worlds(shelf()).keep('{"v":3}', 1, null)).rejects.toThrow();
  });
  it('renames a world on the shelf, card and save alike', async () => {
    const W = new Worlds(shelf()), S = world(42);
    await W.keep(serialize(S), 1, null);
    await W.rename(S.wid!, 'Newname');
    expect((await W.list(null))[0]!.name).toBe('Newname');
    expect(JSON.parse((await W.raw(S.wid!))!).name).toBe('Newname');
  });
  it('gives every world a name of its own from its seed', () => {
    expect(nameFor(42)).toBe(nameFor(42));
    expect(new Set(Array.from({ length: 200 }, (_, i) => nameFor(i * 7919))).size).toBeGreaterThan(90);
  });
});
