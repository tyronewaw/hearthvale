import { BIG, CHUNK, SMALL } from './sim/world';

/** A size a planet can have: whole chunks, and a power of two for the maps the ground is painted from. */
const fits = (n: unknown): n is number => typeof n === 'number' && n >= SMALL && n <= BIG * 2 && n % CHUNK === 0 && Math.log2(n) % 1 === 0;

/** What the page was opened again for (in sessionStorage): `fresh`, a new world of that name; `play`, straight on; `size`, a world of that size. */
export const GO = 'hearthvale-go';

/** Where worlds are looked for, in the order the game itself tries them (see `openSave` and `lastGood` in sim/save.ts). */
const PLACES = ['hearthvale-v3', 'hearthvale-v3-good', 'hearthvale-v3-good-2', 'hearthvale-v3-before'];

/** How big the planet is that is about to be opened: as saved, or `BIG` for a new one. Storage that is blocked reads as empty. */
export function sizeOfWorld(search: string, session: Pick<Storage, 'getItem'> | null, local: Pick<Storage, 'getItem'> | null): number {
  const q = new URLSearchParams(search), asked = Number(q.get('n')), fresh = fits(asked) ? asked : BIG;
  const read = (from: typeof local, k: string): Record<string, unknown> | null => {
    try {
      return JSON.parse(from?.getItem(k) ?? 'null');
    } catch {
      return null;
    }
  };
  const errand = read(session, GO);
  if (typeof errand?.fresh === 'string') return fresh;
  if (fits(errand?.size)) return errand.size;
  if (!errand?.play && (q.has('seed') || q.has('fresh'))) return fresh;
  for (const k of PLACES) {
    const n = read(local, k)?.n;
    if (fits(n)) return n;
  }
  return fresh;
}
