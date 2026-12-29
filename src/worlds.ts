/**
 * Every world the player has made. The one being played lives in localStorage, as it always has (src/sim/save.ts);
 * the others wait here, in the browser's own database, which has room for hundreds. A world is always put on this
 * shelf, and read back to be sure, before another takes its place.
 */
import { petStage } from './sim/pet';
import { deserialize } from './sim/save';
import { tribePop } from './sim/village';
import { DAY, season, type State } from './sim/world';

/** What the menu shows of a world. */
export interface WorldCard {
  id: string;
  name: string;
  day: number;
  people: number;
  season: number;
  pet: { kind: string; stage: number; name: string } | null;
  /** When it was last played (ms), and a small picture of it. */
  at: number;
  pic: string | null;
}
/** A world on the shelf: its card, and the save itself. */
export interface World extends WorldCard {
  raw: string;
}

/** Where they are kept. */
export interface Store {
  all(): Promise<World[]>;
  get(id: string): Promise<World | undefined>;
  put(w: World): Promise<void>;
  drop(id: string): Promise<void>;
}

const FIRST = ['Amber', 'Bramble', 'Cloud', 'Dapple', 'Elder', 'Fern', 'Gold', 'Hazel', 'Iris', 'Juniper', 'Kindle', 'Lark', 'Meadow', 'Nettle', 'Otter', 'Pebble', 'Quill', 'Rowan', 'Sorrel', 'Thistle', 'Umber', 'Willow', 'Wren', 'Yarrow'];
const LAST = ['ford', 'dale', 'combe', 'mere', 'holm', 'wick', 'stead', 'haven', 'hollow', 'reach', 'fold', 'shore'];
/** The name a world has until the player gives it one. */
export const nameFor = (seed: number): string => FIRST[(seed >>> 0) % FIRST.length]! + LAST[((seed >>> 0) >>> 7) % LAST.length]!;
export const nameOf = (S: State): string => S.name || nameFor(S.seed);
/** A world keeps its id for good, so that it is never on the shelf twice. */
export const newId = (seed: number): string => `${seed.toString(36)}-${Date.now().toString(36)}`;

export const cardOf = (S: State, at: number, pic: string | null): WorldCard => ({
  id: S.wid ?? `seed-${S.seed}`, name: nameOf(S), day: Math.floor(S.t / DAY) + 1, people: tribePop(S, 0), season: season(S.t), at, pic,
  pet: S.pet && { kind: S.pet.kind, stage: petStage(S.pet), name: S.pet.name },
});

/** The browser's database. Every call fails if there is none (some private windows). */
export function browserStore(): Store {
  let db: Promise<IDBDatabase> | null = null;
  const open = () =>
    (db ??= new Promise((yes, no) => {
      const r = indexedDB.open('hearthvale', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('worlds', { keyPath: 'id' });
      r.onsuccess = () => yes(r.result);
      r.onerror = () => no(r.error);
      r.onblocked = () => no(new Error('blocked'));
    }));
  /** Resolves only once the whole change is safely written. */
  const run = async <T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
    const d = await open();
    return new Promise((yes, no) => {
      const t = d.transaction('worlds', mode), r = f(t.objectStore('worlds'));
      t.oncomplete = () => yes(r.result);
      t.onerror = t.onabort = () => no(t.error ?? r.error);
    });
  };
  return {
    all: () => run<World[]>('readonly', (s) => s.getAll()),
    get: (id) => run<World | undefined>('readonly', (s) => s.get(id)),
    put: async (w) => void (await run('readwrite', (s) => s.put(w))),
    drop: async (id) => void (await run('readwrite', (s) => s.delete(id))),
  };
}

export class Worlds {
  constructor(private store: Store) {}

  /** Put a world on the shelf. Throws unless what is on the shelf afterwards is that world, letter for letter, and opens. */
  async keep(raw: string, at: number, pic: string | null): Promise<World> {
    const S = deserialize(raw);
    if (!S) throw new Error('not a world');
    let w: World = { ...cardOf(S, at, pic), raw };
    const was = await this.store.get(w.id), W = was && was.raw !== raw ? deserialize(was.raw) : null;
    if (W && W.t > S.t + 1) {
      // the shelf holds a later day of the same world (this one was rescued, say): both are kept
      raw = JSON.stringify({ ...JSON.parse(raw), wid: newId(S.seed), name: `${w.name}, day ${w.day}`.slice(0, 40) });
      w = { ...cardOf(deserialize(raw)!, at, pic), raw };
    }
    if (!pic && was) w.pic = was.pic;
    await this.store.put(w);
    if ((await this.store.get(w.id))?.raw !== raw) throw new Error('the world did not reach the shelf');
    return w;
  }

  /** Everything on the shelf, the last played first, but for the world being played. */
  async list(playing: string | null): Promise<WorldCard[]> {
    return (await this.store.all()).filter((w) => w.id !== playing).sort((a, b) => b.at - a.at).map(({ raw: _, ...c }) => c);
  }

  async raw(id: string): Promise<string | null> {
    return (await this.store.get(id))?.raw ?? null;
  }

  async rename(id: string, name: string): Promise<void> {
    const w = await this.store.get(id), S = w && deserialize(w.raw);
    if (!w || !S) return;
    await this.store.put({ ...w, name, raw: JSON.stringify({ ...JSON.parse(w.raw), name }) });
  }

  drop(id: string): Promise<void> {
    return this.store.drop(id);
  }
}
