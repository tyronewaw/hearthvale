/**
 * One last wish. Somebody you know, not long before the end of a long life, lights a paper lantern, sits down outside the
 * door and waits to see whether you will do one small thing for them. You can do it, let the time run out, or be cruel
 * instead; the family hears of it, and so does everybody who later stops by the grave.
 */
import { BALANCE, RULES } from './balance';
import { feeling, move } from './belief';
import { knownOf } from './known';
import { hasMiracle } from './miracles';
import { nudgeNature } from './nature';
import { familyOf, isChild, lastYear, nameOf, TODDLER, years } from './people';
import { hash2 } from './rng';
import { isWater } from './terrain';
import { doorOf, doorstep, HOME_GIRTH, homeById, moveTo, spark, stepOut, type Ctx } from './village';
import { aloft, idx, tdist, wd, wrap, type LastWish, type State, type Vill, type Wish, type WishEnd, type WishHarm, type WishId } from './world';

export type { WishId } from './world';

const W = BALANCE.wish;
type Sexed = { sex: 0 | 1 };
type Said = Omit<LastWish, 'got'>;

/** Still waiting for it. */
export const asking = (v: Vill): boolean => !!v.wish && !v.wish.got;
/** Whoever is asking just now (there is only ever one), in your hand or the air too. */
export const asker = (S: State): Vill | undefined => S.vills.find(asking) ?? aloft(S).find(asking);

// ---------------------------------------------------------------- what can be wished for

/** Open sea, not a puddle: the nearest of it within `r` tiles. */
function seaNear(S: State, x: number, y: number, r: number): number {
  let best = Infinity;
  const X = Math.floor(x), Y = Math.floor(y);
  for (let j = -Math.ceil(r); j <= r; j++) for (let i = -Math.ceil(r); i <= r; i++) {
    const d = Math.hypot(X + i + 0.5 - x, Y + j + 0.5 - y);
    if (d < best && d <= r && isWater(S, wrap(X + i), wrap(Y + j)) && [[2, 0], [-2, 0], [0, 2], [0, -2]].filter(([p, q]) => isWater(S, wrap(X + i + p!), wrap(Y + j + q!))).length > 1) best = d;
  }
  return best;
}
const place = (S: State, v: Vill): [number, number] => {
  const b = homeById(S, v.home);
  return b ? [b.x + 0.5, b.y + 0.5] : [v.x, v.y];
};
function treeNear(S: State, x: number, y: number): boolean {
  const r = Math.ceil(W.tree);
  for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (S.tree[idx(Math.floor(x) + i, Math.floor(y) + j)] && Math.hypot(i, j) <= W.tree) return true;
  return false;
}
/** The child they would most like to see: a grandchild before a child of their own, the youngest first, and nobody who is round them every day. */
function missed(S: State, v: Vill): Vill | undefined {
  const all = [...S.vills, ...aloft(S)], kids = familyOf(S, v).kids, grand = all.filter((o) => kids.some((k) => o.ma === k.id || o.pa === k.id));
  const away = (o: Vill): boolean => o.tribe === v.tribe && !o.end && years(S, o) >= TODDLER && (o.home === null || o.home !== v.home) && tdist(o.x, o.y, v.x, v.y) > W.kin * 2;
  return [grand, kids].map((l) => l.filter(away).sort((a, b) => b.born - a.born)[0]).find((o) => o);
}

/** Can this be done for them, and is it not so already? */
const CAN: Record<WishId, (S: State, v: Vill, x: number, y: number) => boolean> = {
  sea: (S, _v, x, y) => seaNear(S, x, y, W.far) === Infinity && seaNear(S, x, y, W.seek) < Infinity,
  tree: (S, v, x, y) => v.home !== null && !treeNear(S, x, y),
  kin: (S, v) => !!missed(S, v),
  creature: (S, _v, x, y) => !!S.pet && tdist(S.pet.x, S.pet.y, x, y) > W.creature * 2,
  dance: (S) => S.fest <= 0 && hasMiracle(S, 'fest'),
  supper: (_S, v) => v.home !== null,
  peace: () => false,
};
export const WISHES = CAN;
/** In the order they are painted on the sheet of pictures (assets/ui/wishes.webp). */
export const PICTURES: readonly WishId[] = ['sea', 'tree', 'kin', 'creature', 'dance', 'supper', 'peace'];

function choose(S: State, v: Vill): { k: WishId; who?: number } {
  // (somebody who dreads you wants one thing of you)
  if (feeling(v) < -0.15) return { k: 'peace' };
  const [x, y] = place(S, v), last = S.graves.filter((g) => g.wish).at(-1)?.wish?.k;
  const can = (Object.keys(CAN) as WishId[]).filter((k) => CAN[k](S, v, x, y)), fresh = can.filter((k) => k !== last && k !== v.wish?.k);
  const from = fresh.length ? fresh : can, k = from[hash2(v.id, 71) % Math.max(1, from.length)] ?? 'peace';
  return { k, ...(k === 'kin' && { who: missed(S, v)!.id }) };
}

/** Beside their own door, looking out. */
function seat(S: State, v: Vill): [number, number] {
  const b = homeById(S, v.home);
  if (!b) return [v.x, v.y];
  const [dx, dy] = doorOf(b), [x, y] = doorstep(b), side = v.id % 2 ? 1 : -1, off = 0.3 + HOME_GIRTH[b.lv]! * 0.16;
  return [wrap(x + dy * side * off + dx * 0.05), wrap(y - dx * side * off + dy * 0.05)];
}

// ---------------------------------------------------------------- once a second

const left = (S: State, v: Vill): number => (lastYear(v) - years(S, v)) * BALANCE.grownYear;

/** Somebody may ask; and what whoever is asking waits for may have happened. */
export function stepWishes(c: Ctx): void {
  const S = c.S;
  let v = asker(S);
  if (!v && RULES.death) {
    v = S.vills.find((o) => o.tribe === 0 && !o.wish && !o.end && o.dizzy <= 0 && left(S, o) < W.before && left(S, o) > W.room && knownOf(S, o.id) && !isWater(S, Math.floor(o.x), Math.floor(o.y)));
    if (!v) return;
    ask(c, v);
    return;
  }
  const w = v?.wish;
  if (!v || !w || !S.vills.includes(v)) return;
  // what they hoped for can no longer be: they hope for something else
  const b = homeById(S, v.home);
  if ((w.k === 'kin' && ![...S.vills, ...aloft(S)].some((o) => o.id === w.who && o.tribe === v.tribe)) || (w.k === 'creature' && !S.pet) || ((w.k === 'tree' || w.k === 'supper') && !b)) {
    v.wish = { ...choose(S, v), t: w.t, at: w.at };
    c.emit({ k: 'toast', msg: `Old ${nameOf(v)} has a new wish: ${wishOf(S, v, v.wish)}`, big: true, who: v.id });
  }
  if (v.in && b) stepOut(v, b);
  if (b) v.wish!.at = seat(S, v);
  const P = S.pet;
  if (v.wish!.k === 'creature' && P && tdist(P.x, P.y, v.x, v.y) <= W.creature) keep(c, v);
  else if (v.wish!.k === 'dance' && (S.fest > 3 || S.strikes.some((s) => s.k === 'fest' && tdist(s.x, s.y, v.x, v.y) < 14))) keep(c, v);
}

function ask(c: Ctx, v: Vill): void {
  const S = c.S, b = homeById(S, v.home);
  v.wish = { ...choose(S, v), t: S.t, at: seat(S, v) };
  if (v.in && b) stepOut(v, b);
  v.goal = v.spot = v.chop = null;
  v.st = '';
  v.carry = v.rush = 0;
  delete v.vigil;
  c.emit({ k: 'toast', msg: `Old ${nameOf(v)} has one last wish: ${wishOf(S, v, v.wish)}`, big: true, who: v.id });
  c.emit({ k: 'wish', ev: 'asked', id: v.id, x: v.x, y: v.y });
}

/** They sit and wait, and when it has come true they sit on and are content. Says false when they would rather be doing something else. */
export function stepAsker(c: Ctx, v: Vill, dt: number): boolean {
  const S = c.S, w = v.wish!;
  // (whoever wished for a dance dances)
  if (w.k === 'dance' && w.got === 'kept' && S.fest > 0) return false;
  [v.tx, v.ty] = w.at;
  if (tdist(v.x, v.y, v.tx, v.ty) > 0.12 && !moveTo(c, v, dt, 0.55, false)) {
    v.st = '';
    return true;
  }
  v.mv = false;
  v.st = 'sit';
  const b = homeById(S, v.home);
  if (w.k === 'sea' && w.got === 'kept') v.face = seaward(S, v.x, v.y) ?? v.face;
  else if (b && tdist(b.x + 0.5, b.y + 0.5, v.x, v.y) < 2.5) {
    const [dx, dy] = doorOf(b);
    v.face = Math.atan2(dy, dx);
  }
  return true;
}
/** Which way most of the sea lies. */
function seaward(S: State, x: number, y: number): number | null {
  let p = 0, q = 0;
  for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) if (isWater(S, wrap(Math.floor(x) + i), wrap(Math.floor(y) + j))) [p, q] = [p + i, q + j];
  return p || q ? Math.atan2(q, p) : null;
}

// ---------------------------------------------------------------- what becomes of it

/** Everyone in the family, and how they feel about what you did. */
function family(c: Ctx, v: Vill, way: 1 | -1, much: number): void {
  const f = familyOf(c.S, v);
  for (const o of [f.mate, f.ma, f.pa, ...f.kids]) if (o) move(o, way, much);
}

function end(c: Ctx, v: Vill, got: WishEnd, by?: WishHarm): void {
  const w = v.wish!;
  w.got = got;
  if (by) w.by = by;
  c.emit({ k: 'wish', ev: got, id: v.id, x: v.x, y: v.y });
}

export function keep(c: Ctx, v: Vill): void {
  const S = c.S, w = v.wish!;
  end(c, v, 'kept');
  move(v, 1, W.love);
  family(c, v, 1, W.family);
  nudgeNature(S, 'wish', 1);
  spark(c, v.x, v.y, 'heart', 6);
  c.emit({ k: 'toast', msg: KEPT[w.k](said(S, v, w), v), big: true, who: v.id });
}

/** You did them harm instead. (Done to somebody who is not asking, this is nothing of its business.) */
export function spoil(c: Ctx, v: Vill, by: WishHarm): void {
  const S = c.S, w = v.wish;
  if (!w || w.got || (by === 'held' && w.k !== 'peace')) return;
  end(c, v, 'cruel', by);
  move(v, -1, W.dread);
  family(c, v, -1, W.dread);
  nudgeNature(S, 'wish', -1);
  c.emit({ k: 'toast', msg: `${nameOf(v)} had one last wish: ${wishOf(S, v, w)}. ${INSTEAD[by](v.sex ? 'her' : 'him')}`, big: true, who: v.id });
}

/** The end has come: whatever was not done is not done now, and the grave remembers it. */
export function closeWish(c: Ctx, v: Vill): LastWish | undefined {
  const w = v.wish, S = c.S;
  if (!w) return undefined;
  if (!w.got) {
    if (w.k === 'peace') {
      end(c, v, 'kept');
      family(c, v, 1, W.family);
      nudgeNature(S, 'wish', 1);
    } else {
      end(c, v, 'late');
      for (const o of Object.values(familyOf(S, v)).flat() as Vill[]) o.bel = Math.max(0, o.bel - W.late);
    }
  }
  return { ...said(S, v, w), got: w.got!, ...(w.by && { by: w.by }) };
}

/** The hand put somebody down at (x, y), gently. True if it was for a wish, and nothing else should come of it. */
export function setDown(c: Ctx, v: Vill): boolean {
  const S = c.S, w = v.wish, sitHere = (): void => void (w!.at = [v.x, v.y]);
  if (w && !w.got && w.k === 'sea' && !isWater(S, Math.floor(v.x), Math.floor(v.y)) && seaNear(S, v.x, v.y, W.sea) <= W.sea) {
    sitHere();
    keep(c, v);
  } else if (w?.got) sitHere();
  const who = asker(S);
  if (who?.wish?.k === 'kin' && who !== v ? who.wish.who === v.id : w?.k === 'kin' && !w.got) {
    const a = who!, kid = S.vills.find((o) => o.id === a.wish!.who) ?? (v.id === a.wish!.who ? v : undefined);
    // (put down on the house they sit outside of, the child comes out to them by the door)
    const b = kid === v ? homeById(S, a.home) : undefined, on = b && tdist(b.x + 0.5, b.y + 0.5, v.x, v.y) < 0.6 + HOME_GIRTH[b.lv]! && tdist(b.x + 0.5, b.y + 0.5, a.x, a.y) < 5;
    if (kid && (a === v || S.vills.includes(a)) && (on || tdist(a.x, a.y, kid.x, kid.y) <= W.kin)) {
      if (on) stepOut(kid, b);
      if (a === v) sitHere();
      keep(c, a);
      // the child goes over and sits close against them
      const way = Math.atan2(wd(a.y, kid.y), wd(a.x, kid.x));
      kid.call = { x: wrap(a.x + Math.cos(way) * 0.3), y: wrap(a.y + Math.sin(way) * 0.3), t: W.sit, why: 'kin', to: [a.x, a.y] };
      return true;
    }
  }
  return !!w;
}

/** A tree was set down at (x, y). Is it the one somebody asked for? */
export function wantsTree(S: State, x: number, y: number): Vill | undefined {
  const v = asker(S), b = v && homeById(S, v.home);
  return v?.wish?.k === 'tree' && b && tdist(b.x + 0.5, b.y + 0.5, x, y) <= W.tree ? v : undefined;
}
export function fedHouse(c: Ctx, home: number): void {
  const v = asker(c.S);
  if (v?.wish?.k === 'supper' && v.home === home) keep(c, v);
}

// ---------------------------------------------------------------- words

const they = (v: Sexed): [string, string, string] => (v.sex ? ['she', 'her', 'her'] : ['he', 'him', 'his']);
const Cap = (s: string): string => s[0]!.toUpperCase() + s.slice(1);

/** With the names as they are today. */
function said(S: State, _v: Vill, w: Wish): Said {
  const kid = w.who ? [...S.vills, ...aloft(S)].find((o) => o.id === w.who) : undefined, name = w.k === 'kin' ? kid && nameOf(kid) : w.k === 'creature' ? S.pet?.name : undefined;
  return { k: w.k, ...(name && { name }), ...(kid && isChild(S, kid) && { small: true }) };
}
const creature = (w: Said): string => w.name ?? 'your creature';

/** "Old Maren has one last wish: …" */
const ASK: Record<WishId, (w: Said, v: Sexed) => string> = {
  sea: () => 'to see the sea once more',
  tree: (_, v) => `a tree by ${they(v)[2]} own door`,
  kin: (w) => (w.small ? `to hold little ${w.name ?? 'one'}` : `to see ${w.name ?? 'the children'} once more`),
  creature: (w) => `to meet ${creature(w)}`,
  dance: () => 'one more dance',
  supper: () => 'one proper supper',
  peace: () => 'never to be picked up again',
};
export const wishOf = (S: State, v: Vill, w: Wish): string => ASK[w.k](said(S, v, w), v);

/** What you could do about it. */
const HOW: Record<WishId, (w: Said, v: Sexed) => string> = {
  sea: (_, v) => `Carry ${they(v)[1]} to the shore`,
  tree: (_, v) => `Pull up a tree and set it down beside ${they(v)[2]} house`,
  kin: (w) => `Set one of them down beside the other${w.name ? `. ${w.name} is somewhere in the village` : ''}`,
  creature: (w, v) => `Lead ${creature(w)} to ${they(v)[1]}`,
  dance: () => 'Hold a Festival',
  supper: (_, v) => `Take a basket from the food store to ${they(v)[2]} house`,
  peace: (_, v) => `Leave ${they(v)[1]} be`,
};
export const wishHow = (S: State, v: Vill, w: Wish): string => HOW[w.k](said(S, v, w), v);

/** The news when it has come true. */
const KEPT: Record<WishId, (w: Said, v: Vill) => string> = {
  sea: (_, v) => `Old ${nameOf(v)} has come to the sea, and would like to stay a while`,
  tree: (_, v) => `Old ${nameOf(v)} has a tree by the door, and has already told it a secret`,
  kin: (w, v) => `Old ${nameOf(v)} has ${w.name ?? 'the little one'} close by again, and is telling the long story`,
  creature: (w, v) => `Old ${nameOf(v)} has met ${creature(w)}. Neither of them blinked`,
  dance: (_, v) => `Old ${nameOf(v)} is up and dancing, and nobody can keep up`,
  supper: (_, v) => `Old ${nameOf(v)} has had two helpings, and is eyeing a third`,
  peace: (_, v) => `Old ${nameOf(v)} was left in peace`,
};
const INSTEAD: Record<WishHarm, (them: string) => string> = {
  thrown: (t) => `You threw ${t}`,
  struck: (t) => `You struck ${t} down`,
  pit: (t) => `You gave ${t} to the Pit`,
  wreck: (t) => `You pulled ${t === 'her' ? 'her' : 'his'} house down`,
  held: (t) => `You picked ${t} up`,
};

/** And what stands on the grave. First what they asked, then what came of it. */
const STONE: Record<WishId, { asked: (w: Said, v: Sexed) => string; kept: (w: Said, v: Sexed) => string; late: (w: Said, v: Sexed) => string; cruel: Record<Exclude<WishHarm, 'held'>, (w: Said, v: Sexed) => string> }> = {
  sea: {
    asked: (_, v) => `${Cap(they(v)[0])} wanted to see the sea again.`,
    kept: (_, v) => `You took ${they(v)[1]}. ${Cap(they(v)[0])} sat and looked at it for a long time.`,
    late: (_, v) => `Nobody took ${they(v)[1]}.`,
    cruel: {
      thrown: (_, v) => `You threw ${they(v)[1]}. ${Cap(they(v)[0])} did see it, for a moment, from very high up.`,
      struck: (_, v) => `The sky fell on ${they(v)[1]} first.`,
      pit: () => 'You chose the Pit. There is no sea down there.',
      wreck: (_, v) => `You pulled ${they(v)[2]} house down. The bag was packed by the door.`,
    },
  },
  tree: {
    asked: (_, v) => `${Cap(they(v)[0])} asked for a tree by ${they(v)[2]} door.`,
    kept: () => 'You set it there with your own hand. The children climb it now.',
    late: () => 'Nobody planted it.',
    cruel: {
      thrown: (_, v) => `You threw ${they(v)[1]} over the trees instead.`,
      struck: (_, v) => `You struck ${they(v)[1]} down instead.`,
      pit: (_, v) => `You gave ${they(v)[1]} to the Pit, where nothing grows.`,
      wreck: () => 'You took the door away.',
    },
  },
  kin: {
    asked: (w, v) => (w.small ? `${Cap(they(v)[0])} hoped to hold little ${w.name ?? 'one'}.` : `${Cap(they(v)[0])} hoped to see ${w.name ?? 'the children'} once more.`),
    kept: () => 'You brought them together. Nobody said anything for a long time.',
    late: () => 'There wasn\'t time.',
    cruel: {
      thrown: (_, v) => `You threw ${they(v)[1]} instead.`,
      struck: (_, v) => `You struck ${they(v)[1]} down instead.`,
      pit: (_, v) => `You gave ${they(v)[1]} to the Pit instead.`,
      wreck: (_, v) => `You pulled down the house where ${they(v)[0]} was waiting.`,
    },
  },
  creature: {
    asked: (w, v) => `${Cap(they(v)[0])} wanted to meet ${creature(w)}.`,
    kept: (w) => `${Cap(creature(w))} came, and was very nearly still.`,
    late: (w) => `${Cap(creature(w))} never came.`,
    cruel: {
      thrown: (_, v) => `You came yourself, and threw ${they(v)[1]}.`,
      struck: (_, v) => `You came yourself, and struck ${they(v)[1]} down.`,
      pit: (_, v) => `You came yourself, and gave ${they(v)[1]} to the Pit.`,
      wreck: (_, v) => `You came yourself, and took ${they(v)[2]} house.`,
    },
  },
  dance: {
    asked: (_, v) => `${Cap(they(v)[0])} asked for one more dance.`,
    kept: (_, v) => `You lit the lanterns, and ${they(v)[0]} was up before the drum.`,
    late: () => 'The drums stayed on the wall.',
    cruel: {
      thrown: (_, v) => `You threw ${they(v)[1]}. ${Cap(they(v)[0])} had meant something slower.`,
      struck: (_, v) => `You struck ${they(v)[1]} down. There was no music.`,
      pit: (_, v) => `You gave ${they(v)[1]} to the Pit. There was no music.`,
      wreck: (_, v) => `You pulled ${they(v)[2]} house down. Nobody danced.`,
    },
  },
  supper: {
    asked: (_, v) => `${Cap(they(v)[0])} asked for one proper supper.`,
    kept: () => 'You brought the basket yourself. There was enough for the whole lane.',
    late: () => 'The table was laid. Nobody brought anything.',
    cruel: {
      thrown: (_, v) => `You threw ${they(v)[1]}. The soup went cold.`,
      struck: (_, v) => `You struck ${they(v)[1]} down. The soup went cold.`,
      pit: (_, v) => `You gave ${they(v)[1]} to the Pit. The bowl was still on the table.`,
      wreck: (_, v) => `You pulled ${they(v)[2]} house down, table and all.`,
    },
  },
  peace: {
    asked: (_, v) => `${Cap(they(v)[0])} asked never to be picked up again.`,
    kept: () => 'You never did.',
    late: () => '',
    cruel: {
      thrown: (_, v) => `You threw ${they(v)[1]}.`,
      struck: () => 'You sent the sky down instead.',
      pit: (_, v) => `You gave ${they(v)[1]} to the Pit.`,
      wreck: (_, v) => `So you took ${they(v)[2]} house.`,
    },
  },
};
export function epitaphOfWish(_S: State, v: Sexed, w: LastWish): string {
  const T = STONE[w.k], what = w.got === 'cruel' ? (w.by === 'held' ? `You picked ${they(v)[1]} up again.` : T.cruel[w.by ?? 'thrown'](w, v)) : T[w.got](w, v);
  return `${T.asked(w, v)} ${what}`;
}
