/**
 * People you know: the first six for as long as they live, and the six you last had in your hand,
 * one at a time. You are told what happens in their families, and what you once did for them.
 */
import { BALANCE } from './balance';
import { ROLE_NAME, type RoleId } from './defs';
import { feeling } from './belief';
import { familyOf, nameOf, TODDLER, years } from './people';
import { hash2 } from './rng';
import { doorOf, stepOut, type Ctx } from './village';
import { epitaphOfWish } from './wishes';
import { aloft, tdist, wd, wrap, type Deed, type Known, type LastWish, type State, type Vill } from './world';

const K = BALANCE.known;
/** As near as two people can stand without being in each other, in tiles. */
const ELBOW = 0.35;
/** What is worth telling first. */
const RANK: Deed['k'][] = ['match', 'pit', 'heal', 'thrown', 'fed', 'work', 'home', 'carried'];

export const knownOf = (S: State, id: number): Known | undefined => S.known.find((k) => k.id === id);

/** Something you did is added to what somebody you know remembers (a stranger doesn't become known by it). One of each kind, the newest last. */
export function note(S: State, v: Vill, k: Deed['k'], more: Pick<Deed, 'who' | 'role'> = {}): void {
  const o = knownOf(S, v.id);
  if (!o) return;
  o.did = o.did.filter((d) => d.k !== k);
  o.did.push({ k, t: S.t, ...more });
}

/** You had them in your hand: now you know them. Whoever you met longest ago makes room. */
export function meet(c: Ctx, v: Vill, k: Deed['k'], who?: number): void {
  const S = c.S;
  if (v.tribe !== 0) return;
  const o = knownOf(S, v.id);
  if (o) o.t = S.t;
  else {
    S.known.push({ id: v.id, t: S.t, did: [] });
    // (nobody is forgotten while they are waiting for you)
    const met = S.known.filter((m) => !m.first && !S.vills.some((o) => o.id === m.id && o.wish));
    if (S.known.filter((m) => !m.first).length > K.met && met.length) S.known.splice(S.known.indexOf(met.reduce((a, b) => (b.t < a.t ? b : a))), 1);
  }
  note(S, v, k, who ? { who } : {});
}

/** The first family of a new world. */
export const firstSix = (S: State): Known[] => S.vills.filter((v) => v.tribe === 0).sort((a, b) => a.id - b.id).slice(0, K.first).map((v) => ({ id: v.id, first: true, t: S.t, did: [] }));

/** Of several deeds, the one that matters most. */
export const foremost = (did: Deed[]): Deed | null => did.slice().sort((a, b) => RANK.indexOf(a.k) - RANK.indexOf(b.k))[0] ?? null;

/** The deed worth recalling. For a `birth`, a match only counts if it is the match that led to it. */
export function recall(S: State, v: Vill, birth = false): Deed | null {
  const did = (knownOf(S, v.id)?.did ?? []).filter((d) => !birth || d.k !== 'match' || d.who === v.mate);
  return foremost(did);
}

const nameById = (S: State, id = 0): string => {
  const o = [...S.vills, ...aloft(S)].find((v) => v.id === id) ?? S.graves.find((g) => g.id === id);
  return o ? nameOf(o) : '';
};

/** What you did, in a sentence. Two ways of saying each, so the same news is not always the same words. */
export function deedLine(S: State, v: { id: number; sex: 0 | 1 }, d: Deed, turn = 0): string {
  const [they, them, their] = v.sex ? ['she', 'her', 'her'] : ['he', 'him', 'his'], a = (r: RoleId) => (/^[aeiou]/.test(ROLE_NAME[r]) ? 'an ' : 'a ') + ROLE_NAME[r];
  const other = d.k === 'match' ? nameById(S, d.who) : '', role = d.role ? a(d.role) : 'somebody with a trade';
  const both: [string, string] = {
    match: other ? [`It was your hand that brought ${them} to ${other}.`, `You brought ${them} and ${other} together.`] as [string, string] : [`It was you who found ${them} somebody to love.`, `You once brought ${them} somebody to love.`] as [string, string],
    pit: [`You gave ${them} to the Pit once.`, `There are nights ${they} still hears the Pit.`] as [string, string],
    heal: [`You healed ${them} once.`, `Your light took ${their} pain away once.`] as [string, string],
    thrown: [`You threw ${them} once.`, `${they === 'she' ? 'She' : 'He'} has not forgotten that you threw ${them}.`] as [string, string],
    fed: [`You fed ${their} family once.`, `You once gave ${their} family a feast.`] as [string, string],
    work: [`You made ${them} ${role}.`, `It was you who chose ${their} trade: ${d.role ? ROLE_NAME[d.role] : 'a good one'}.`] as [string, string],
    home: [`You carried ${them} to ${their} home.`, `It was you who chose the house ${they} lived in.`] as [string, string],
    carried: [`You carried ${them} in your hand once.`, `You once lifted ${them} up to see the sky.`] as [string, string],
  }[d.k];
  return both[(hash2(v.id, 90) + turn) % 2]!;
}

/** Say something about somebody you know, with what you did for them. A click on it goes to them. */
function tell(c: Ctx, v: Vill, what: string, birth = false): void {
  const d = recall(c.S, v, birth), turn = c.S.stat.born + c.S.stat.died;
  c.emit({ k: 'toast', msg: d ? `${what}. ${deedLine(c.S, v, d, turn)}` : what, big: true, who: v.id });
}

const kin = (o: Vill, v: Vill): string => (o.id === v.mate ? (o.sex ? 'wife' : 'husband') : o.id === v.ma ? 'mother' : o.id === v.pa ? 'father' : o.sex ? 'daughter' : 'son');
const knows = (S: State, ...l: (Vill | undefined)[]): Vill | undefined => l.find((v) => v && knownOf(S, v.id));

/** Each of these says true if it was told, so that nobody else need say it. */
export function toldWed(c: Ctx, a: Vill, b: Vill, byHand: boolean): boolean {
  const v = knows(c.S, a, b);
  if (!v) return false;
  const what = `${nameOf(v)} and ${nameOf(v === a ? b : a)} have fallen in love`;
  // (you have only just put them there: no need to tell you so)
  if (byHand) c.emit({ k: 'toast', msg: what, big: true, who: v.id });
  else tell(c, v, what);
  return true;
}

export function toldBirth(c: Ctx, kid: Vill, ma: Vill, pa: Vill | undefined): boolean {
  const v = knows(c.S, ma, pa);
  if (!v) return false;
  const n = ma.kids, name = nameOf(v), girl = kid.sex ? 'girl' : 'boy', child = kid.sex ? 'daughter' : 'son', little = nameOf(kid), d = recall(c.S, v, true);
  const what = n <= 1 ? (v === ma ? `${name} has had her first child, a ${girl} called ${little}` : `${name} is a father: a ${girl} called ${little}`)
    : n === 2 ? (v === ma ? `${name} has had another, a ${girl} called ${little}` : `${name} has another little one, a ${girl} called ${little}`)
    : n === 3 ? `A third child for ${name}: a ${girl}, ${little}`
    : `${name} has a new ${child}, ${little}, ${v.sex ? 'her' : 'his'} ${['fourth', 'fifth', 'sixth', 'seventh', 'eighth'][n - 4] ?? 'umpteenth'} child`;
  // (what you did is said with every other child, and always soon after you did it)
  if (n % 2 || (d && c.S.t - d.t < 90)) tell(c, v, what, true);
  else c.emit({ k: 'toast', msg: what, big: true, who: v.id });
  return true;
}

export function toldFading(c: Ctx, v: Vill): void {
  if (v.wish?.k === 'sea' && v.wish.got === 'kept') c.emit({ k: 'toast', msg: `Old ${nameOf(v)} is growing tired, and would like to stay by the sea`, big: true, who: v.id });
  else if (knownOf(c.S, v.id)) c.emit({ k: 'toast', msg: `Old ${nameOf(v)} is setting out for the burial ground. There is still time to see ${v.sex ? 'her' : 'him'}`, big: true, who: v.id });
}

/** A death: theirs, or that of somebody in the family of someone you know. */
export function toldDeath(c: Ctx, v: Vill, wish?: LastWish): boolean {
  const S = c.S, f = familyOf(S, v), age = Math.floor(years(S, v)), n = f.kids.length;
  if (knownOf(S, v.id)) {
    const what = `Old ${nameOf(v)} has died, aged ${age}${n ? `, leaving ${n} ${n > 1 ? 'children' : 'child'}` : ''}`;
    if (wish) c.emit({ k: 'toast', msg: `${what}. ${epitaphOfWish(S, v, wish)}`, big: true, who: v.id });
    else tell(c, v, what);
    return true;
  }
  const o = knows(S, f.mate, ...f.kids, f.ma, f.pa);
  if (!o) return false;
  tell(c, o, `${nameOf(o)} has lost ${o.sex ? 'her' : 'his'} ${kin(v, o)}, ${nameOf(v)}`);
  return true;
}

export function toldAgain(c: Ctx, v: Vill, was: string, ma: Vill | null): boolean {
  if (!knownOf(c.S, v.id)) return false;
  tell(c, v, `Old ${was} has begun again, a baby once more${ma ? ` in ${nameOf(ma)}'s arms` : ''}`);
  return true;
}

/**
 * You go to see somebody you know. They come to the door and greet you, out of their beds too. If there is a newborn, both parents come out,
 * and she holds it up to you, unless she is afraid of you. Nobody is called from anything that matters more.
 */
export function visited(c: Ctx, id: number): void {
  const S = c.S, by = (i: number) => S.vills.find((o) => o.id === i), v = by(id);
  if (!v || v.tribe !== 0 || !knownOf(S, id)) return;
  const little = S.vills.filter((k) => (k.ma === id || k.pa === id) && years(S, k) < TODDLER).sort((a, b) => b.born - a.born)[0], ma = little && by(little.ma);
  const come = (ma && ma.home === v.home ? [ma, by(little.pa)] : [v]).filter((o): o is Vill => !!o && (o.type === 'resident' || (o.type === 'worker' && o.in)) && o.home === v.home && !o.end && !o.vigil && o.grief <= 0 && !o.rush && o.dizzy <= 0);
  come.forEach((o, i) => {
    const b = S.homes.find((h) => h.id === o.home);
    if (o.in && b) {
      stepOut(o, b);
      // (side by side before the door)
      const [dx, dy] = doorOf(b), k = come.length > 1 ? (i ? -0.19 : 0.19) : 0;
      [o.x, o.y] = [wrap(o.x + dy * k), wrap(o.y - dx * k)];
      [o.px, o.py] = [o.tx, o.ty] = [o.x, o.y];
      o.face = Math.atan2(dy, dx);
    } else if (o !== v && tdist(o.x, o.y, v.x, v.y) > 1.5) return;
    o.st = '';
    o.mv = false;
    o.hail = K.greet;
    if (o === ma) {
      o.arms = true;
      if (feeling(o) > -0.15) o.lift = S.t + K.greet;
    }
  });
  // (whoever stood on that spot makes room)
  for (const o of S.vills) {
    if (o.in || come.includes(o)) continue;
    const on = come.find((m) => !m.in && tdist(o.x, o.y, m.x, m.y) < ELBOW);
    if (!on) continue;
    const b = S.homes.find((h) => h.id === on.home), [dx, dy] = b ? doorOf(b) : [0, 1], side = wd(on.x, o.x) * dy - wd(on.y, o.y) * dx >= 0 ? 1 : -1, far = 0.19 * 2 + ELBOW;
    [o.x, o.y] = [wrap(on.x + dy * side * far), wrap(on.y - dx * side * far)];
    [o.px, o.py] = [o.tx, o.ty] = [o.x, o.y];
  }
}
