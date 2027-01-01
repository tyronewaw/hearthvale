/** What you would overhear at the door of a home: one line that tells how the people in it feel about you. */
import { hash2 } from '../sim/rng';

const LOVED = ['They let the flowers grow in the thatch. They say you planted them.', 'The children argue over who saw your hand first.', 'They leave the shutters open, in case you look in.'];
const DREAD = ['They keep the lamp low, so you won’t look in.', 'They stop talking when a cloud goes over.', 'Everyone here has learned to sleep lightly.'];
const DOUBT = ['They still mend the roof themselves, just in case.', 'They have heard about you. They are keeping an open mind themselves.'];

export function doorstep(id: number, soul: number): string {
  const all = soul > 0.35 ? LOVED : soul < -0.15 ? DREAD : Math.abs(soul) < 0.1 ? DOUBT : [];
  return all.length ? all[hash2(id, 87) % all.length]! : '';
}
