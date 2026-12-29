/** What is remembered at a grave: one quiet line that is true of the person lying there. */
import { hash2 } from '../sim/rng';
import type { Grave } from '../sim/world';

const JOB: Partial<Record<NonNullable<Grave['job']>, string[]>> = {
  farmer: ['The wheat was cut the next morning. It did not wait.', 'Every loaf in the village had some of those hands in it.'],
  forester: ['The saplings are taller than the hut now. Nobody here saw it coming.', 'Knew every tree by name, and never told anyone the names.'],
  fisher: ['The boat was found tied up, neatly, the way it always was.', 'Used to say the sea was only sleeping.'],
  builder: ['There is a door in the village that still sticks. Everyone leaves it that way.', 'Built eleven roofs, and slept under one.'],
  priest: ['Lit the candles every evening. That night a neighbour did it.', 'Kept talking to you, long after there was anything to ask for.'],
};
const LOVED = ['Went to sleep with one hand open, in case you came.', 'Told the children it was you who hung the moon.', 'Kept a place at the table for you. It is still set.'];
const FEARED = ['Asked to be buried facing away from the sky.', 'Never once looked up, even on clear days.', 'Slept with a chair against the door for years.'];
const MANY = ['So many came to say goodbye that the path is still worn.', 'The house was never quiet. It is now.'];
const NONE = ['Nobody is left to sweep this stone. Somebody does anyway.', 'Left a blanket, a cup and a good knife, and nobody to give them to.'];
const SOME = ['The youngest still sets out two cups.', 'The laugh turns up again, now and then, in one of the children.', 'Wanted one more summer.'];

export function epitaph(g: Grave): string {
  const all = [...(g.soul ?? 0) > 0.25 ? LOVED : [], ...(g.soul ?? 0) < -0.25 ? FEARED : [], ...(g.job && JOB[g.job]) || [], ...g.kids === 0 ? NONE : g.kids > 4 ? MANY : SOME];
  return all[hash2(g.id, 83) % all.length]!;
}
