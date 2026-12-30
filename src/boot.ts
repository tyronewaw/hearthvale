/**
 * The first thing to run: settle how big the planet is, then start the game. New worlds are big (`BIG`); one saved
 * before planets grew keeps its own size, exactly as it was left. `?n=128` makes a small new one, for tests.
 */
import { sizeOfWorld } from './planet-size';
import { setSize } from './sim/world';

/** (where storage is blocked, even asking for it throws) */
const shelf = (get: () => Storage): Storage | null => {
  try {
    return get();
  } catch {
    return null;
  }
};
setSize(sizeOfWorld(location.search, shelf(() => sessionStorage), shelf(() => localStorage)));
void import('./main');
