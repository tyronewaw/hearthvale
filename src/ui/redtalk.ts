/** What is said about the Red tribe: their row on the panel, and what stands under the pointer. */
import { comers } from '../sim/raids';
import { centreX, centreY, hearth, tribePop } from '../sim/village';
import { envious, feels } from '../sim/temper';
import { tdist, type State, type Vill } from '../sim/world';

const laden = (S: State): Vill[] => S.vills.filter((v) => v.trip?.why === 'raid' && v.trip.got > 0);
/** Raiders who matter: those still on their way, or else those getting away with your food. */
export function badge(S: State): Vill[] {
  const on = comers(S);
  return on.length ? on : laden(S);
}
/** Who the horn on the screen points at. It is there as they set out, and again once they are near your store: not all the long way in between. */
export function alarm(S: State): Vill[] {
  const H = hearth(S), all = badge(S);
  if (!H || (S.rival?.raid?.t ?? 0) < 15) return all;
  return all.filter((v) => tdist(v.x, v.y, centreX(H), centreY(H)) < 24);
}

const mood = (S: State) => (envious(S) ? 'envy' : feels(S));
const ROW = { hate: 'Red tribe, full of hate', angry: 'Red tribe, angry', envy: 'Red tribe, envious', wary: 'Red tribe', friend: 'Red tribe, friends' };
export function redLabel(S: State): string {
  const on = comers(S).length, got = laden(S).length;
  if (on && got) return `Raiders, ${got} with your food`;
  if (on) return 'Raiders are coming';
  if (got) return 'Raiders have your food';
  return S.rival!.fest > 0 ? 'Red tribe, celebrating' : ROW[mood(S)];
}

/** The number beside it: the raiders while there are any, or else the whole tribe. */
export const redCount = (S: State): number => comers(S).length + laden(S).length || tribePop(S, 1);

const MOOD = {
  hate: 'They hate you. Raiders will come for your store when they can, and little you do impresses them',
  angry: 'They are angry with you, and send raiders after dark. Food, healing or a festival they can see would soften them',
  envy: 'Your village grows, and they envy it. Raiders may come for your store after dark. Food, healing or a festival they can see would change their minds',
  wary: 'They are wary of you, and watch what you do',
  friend: 'They think well of you. Now and then they come by day with a gift of food',
};
/** What the tribe as a whole makes of you, and what that brings. */
export const redMood = (S: State): string => MOOD[mood(S)];

/** Somebody of theirs who is out on an errand: who they are and what you could do; `here` is inside your land, where your hand can take them. Null for everyone else. */
export function redPerson(v: Vill, here: boolean): string | null {
  const g = v.trip;
  if (!g) return null;
  if (g.why === 'back') return `<b>Red villager</b><br>${g.got > 0 ? 'Going home with the food you gave them' : 'On the way home'}`;
  if (g.why === 'talk') return '<b>The Red tribe\'s elder</b><br>Talking a family out of leaving for you<br><i>Something worth looking at would make them lose the thread</i>';
  if (g.why === 'gift') return g.got > 0 ? '<b>A guest from the Red tribe</b><br>Bringing food for your store' : '<b>A guest from the Red tribe</b><br>On the way home from your fire';
  if (g.st === 'home') return g.got > 0 ? `<b>Red raider</b><br>Going home with ${Math.round(g.got)} of your food<br><i>${here ? 'Pick them up and they will drop it' : 'Your creature, or something thrown at them, would make them drop it. Out here they are beyond your hand'}</i>` : '<b>Red raider</b><br>Going home with an empty basket';
  return `<b>Red raider</b><br>Coming for your store<br><i>${here ? 'Pour food at their feet, or pick them up. Your creature and your anger both scare them' : 'Pour food at their feet. Your creature and your anger both scare them. Once in your land, they are in reach of your hand'}</i>`;
}
