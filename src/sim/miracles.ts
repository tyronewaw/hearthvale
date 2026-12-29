/**
 * Miracles, after Black & White 2. Each is held in the hand and let go in one of two ways, and the two do different things:
 * poured (the button held, the hand moved) or thrown. Water and the Festival are every god's; Heal, Shield and Verdant are
 * given to a kind god, Fire, Lightning and Meteor to a cruel one (sim/nature.ts says how far gone you are).
 *
 * A pour is paid for as it runs, a throw all at once as it leaves the hand. Nothing here ever hurts anybody or burns one of
 * our homes: people run, or are thrown clear, and fire dies against our walls.
 */
import { BALANCE } from './balance';
import { awe, might, powerCap } from './belief';
import { festival } from './blessings';
import { MIRACLES, TOOL, TOOLS, type MiracleId, type ToolId } from './defs';
import type { Strike as StrikeKind } from './events';
import { mark } from './land';
import { lately, nudgeNature } from './nature';
import { TRICKS, watchLearn, type PetCtx, type Trick } from './pet';
import { festivalImpress } from './rival';
import { ROAD } from './roads';
import { isWater, tileFlat } from './terrain';
import { centreX, centreY, footprint, girthOf, hearth, impress, marvel, terrify, sfx, toast, voice, type Ctx } from './village';
import { DAY, N, idx, tdist, wd, wrap, type Home, type State, type Strike, type Struct, type Vill, type Zone } from './world';

const M = BALANCE.miracles, TAU = Math.PI * 2;

// ---------------------------------------------------------------- who, when and how much

/** Prayer power for the whole of a miracle now: a share of the most you can hold. */
export function costOf(S: State, id: MiracleId): number {
  const { share, least } = M[id] as { share: number; least?: number };
  return Math.round(Math.max(least ?? 0, powerCap(S) * share));
}

/** Does this god have it: enough people for the common ones, far enough gone for the rest? */
export function hasMiracle(S: State, id: MiracleId): boolean {
  const T = TOOL[id]!;
  return T.side ? S.tier * T.side >= T.tier! : S.best >= T.need;
}
/** How rested it is after its last use: 0 just used, 1 ready. */
export function rested(S: State, id: MiracleId): number {
  const r = S.rest[id];
  return r && r[0] > S.t ? 1 - (r[0] - S.t) / r[1] : 1;
}
/** The tools as they stand in the bar. The last three places are gifts, for a kind god or a cruel one: null until you are far enough gone. */
export function barTools(S: State, all = false): (ToolId | null)[] {
  const plain = TOOLS.filter((t) => !t.side).map((t) => t.id), kind = MIRACLES.filter((id) => TOOL[id]!.side === 1), cruel = MIRACLES.filter((id) => TOOL[id]!.side === -1);
  return all ? [...plain, ...kind, ...cruel] : [...plain, ...kind.map((id, i) => [id, cruel[i]!].find((o) => hasMiracle(S, o)) ?? null)];
}
const tire = (S: State, id: MiracleId, used: number): void => {
  const s = M.rest * Math.max(0.25, Math.min(1, used));
  if (id !== 'water') S.rest[id] = [S.t + s, s];
};

// ---------------------------------------------------------------- what the land knows of it

export const burntAt = (S: State, t: number): boolean => (S.burnt[t] ?? 0) > S.t;
/** Is it raining here, or was Water poured here a little while ago? */
export const wetAt = (S: State, x: number, y: number): boolean => S.zones.some((z) => z.k === 'wet' && tdist(z.x, z.y, x, y) < z.r) || S.rains.some((r) => tdist(r.x, r.y, x, y) < (r.r ?? 5));
/** The Shield standing over this place. */
export const domeAt = (S: State, x: number, y: number): Zone | undefined => S.zones.find((z) => z.k === 'dome' && tdist(z.x, z.y, x, y) < z.r);

const strike = (c: Ctx, what: StrikeKind, x: number, y: number, r = 0, from?: readonly [number, number]): void => c.emit({ k: 'strike', what, x: wrap(x), y: wrap(y), r, ...(from && { fx: from[0], fy: from[1] }) });

/** Every tile whose middle lies within r of (x, y), with how far out it is (0..1). */
function* tiles(x: number, y: number, r: number): Generator<[number, number, number, number]> {
  for (let j = Math.floor(y - r); j <= y + r; j++)
    for (let i = Math.floor(x - r); i <= x + r; i++) {
      const d = Math.hypot(i + 0.5 - x, j + 0.5 - y);
      if (d <= r) yield [wrap(i), wrap(j), idx(i, j), d / r];
    }
}

/** Open ground that a miracle may plant a tree on: never on a road, by a building, or on the fields round a home. */
function wild(c: Ctx): (t: number) => boolean {
  const S = c.S, kept = new Set<number>();
  for (const b of S.homes) for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) kept.add(idx(b.x + i, b.y + j));
  for (const s of S.structs) for (const [x, y] of footprint(s)) for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) kept.add(idx(x + i, y + j));
  return (t) => !kept.has(t) && !S.tree[t] && !S.rock[t] && !c.bmap[t] && !c.crops.has(t) && c.net.dist[t]! > ROAD.verge && !isWater(S, t % N, (t / N) | 0);
}

/** The wheat here stands ripe for a while. (What is ripe already stays up: the pictures tell from the time left when it shot up.) */
const ripen = (S: State, t: number): void => void (S.ripe[t] = S.t + M.water.ripe - ((S.ripe[t] ?? 0) > S.t ? 5 : 0));

/** Water on one tile: burnt things come back, wheat stands up ripe, flowers open and saplings sprout. */
function soak(c: Ctx, x: number, y: number, t: number, free: (t: number) => boolean, plants: number): boolean {
  const S = c.S;
  if (isWater(S, x, y) || (S.wet[t] ?? 0) > S.t) return false;
  S.wet[t] = S.t + M.water.dry;
  const was = burntAt(S, t);
  delete S.burnt[t];
  if (c.crops.has(t)) {
    delete S.cut[t];
    ripen(S, t);
    return was;
  }
  let ch = was;
  if (free(t) && c.rng.next() < plants && !tileFlat(S, x, y)) {
    S.tree[t] = 1 + c.rng.int(3);
    ch = true;
  }
  if (!S.flower[t] && !c.bmap[t] && c.net.dist[t]! > ROAD.half && c.rng.next() < 0.6) {
    S.flower[t] = 1 + c.rng.int(4);
    ch = true;
  }
  return ch;
}

function water(c: Ctx, x: number, y: number, r: number, plants: number): void {
  const S = c.S, free = wild(c), changed: number[] = [];
  for (const [i, j, t] of tiles(x, y, r)) if (soak(c, i, j, t, free, plants)) changed.push(t);
  douse(c, x, y, r + 0.4);
  // (one wet patch where the stream lingers, not a hundred)
  const near = S.zones.find((z) => z.k === 'wet' && z.r >= r && tdist(z.x, z.y, x, y) < z.r * 0.5);
  if (near) near.t = near.d;
  else S.zones.push({ k: 'wet', x: wrap(x), y: wrap(y), r: r + 0.6, t: M.water.seconds, d: M.water.seconds });
  if (changed.length) c.emit({ k: 'flora', tiles: changed, from: [x, y] });
}

/** Green comes up all over: flowers, trees, and the scorched places mended. */
function verdant(c: Ctx, x: number, y: number, r: number, trees: number): number {
  let grown = 0;
  const S = c.S, free = wild(c), changed: number[] = [];
  for (const [i, j, t, d] of tiles(x, y, r)) {
    if (isWater(S, i, j)) continue;
    delete S.burnt[t];
    if (S.land[t]! < 0) S.land[t] = Math.min(0, S.land[t]! + 60);
    if (free(t) && c.rng.next() < trees * (1.15 - d * 0.6)) S.tree[t] = 1 + c.rng.int(3), grown++;
    else if (!c.crops.has(t) && !c.bmap[t] && c.net.dist[t]! > ROAD.half) S.flower[t] = 1 + c.rng.int(4);
    else if (c.crops.has(t)) ripen(S, t), delete S.cut[t];
    changed.push(t);
  }
  douse(c, x, y, r);
  if (changed.length) c.emit({ k: 'flora', tiles: changed, from: [x, y] });
  return grown;
}

const flames = (S: State): Zone[] => S.zones.filter((z) => z.k === 'flame');
/** Fires within r go out. */
function douse(c: Ctx, x: number, y: number, r: number): void {
  const S = c.S, n = S.zones.length;
  S.zones = S.zones.filter((z) => {
    if (z.k !== 'flame' || tdist(z.x, z.y, x, y) > r) return true;
    strike(c, 'douse', z.x, z.y);
    return false;
  });
  if (S.zones.length < n) sfx(c, 'hiss');
}

const buildings = (S: State): (Home | Struct)[] => [...S.homes, ...S.structs];
/** The building standing within `room` of this place. */
function wallAt(S: State, x: number, y: number, room: number): Home | Struct | undefined {
  return buildings(S).find((b) => {
    const [bx, by, g] = girthOf(b);
    return tdist(bx, by, x, y) < g + room;
  });
}

/** Set a fire here. It dies in the sea, in wet ground, under a Shield, and against a wall. */
function light(c: Ctx, x: number, y: number, seconds: number = M.fire.wall): boolean {
  const S = c.S;
  x = wrap(x);
  y = wrap(y);
  if (domeAt(S, x, y)) return strike(c, 'fizzle', x, y), false;
  if (isWater(S, Math.floor(x), Math.floor(y)) || (S.wet[idx(Math.floor(x), Math.floor(y))] ?? 0) > S.t + M.water.dry - 20) return strike(c, 'douse', x, y), false;
  if (wallAt(S, x, y, 0.55)) return strike(c, 'snuff', x, y), false;
  const near = S.zones.find((z) => z.k === 'flame' && tdist(z.x, z.y, x, y) < 0.42);
  if (near) return (near.t = Math.max(near.t, seconds * 0.8)), false;
  const all = flames(S);
  if (all.length >= M.fire.most) S.zones.splice(S.zones.indexOf(all[0]!), 1);
  const s = seconds * (0.8 + c.rng.next() * 0.3);
  S.zones.push({ k: 'flame', x, y, r: 0.6, t: s, d: s });
  return true;
}

/** What stands here burns: a tree to a black trunk, wheat to ash that feeds the soil. Both only once a day. */
function scorch(c: Ctx, x: number, y: number, r: number): void {
  const S = c.S, changed: number[] = [];
  for (const [i, j, t] of tiles(x, y, r)) {
    if (burntAt(S, t) || isWater(S, i, j)) continue;
    const wheat = c.crops.has(t);
    if (!wheat && !S.tree[t] && !S.flower[t]) continue;
    S.flower[t] = 0;
    if (wheat) {
      S.cut[t] = S.t + BALANCE.gather.regrow;
      delete S.ripe[t];
      const f = S.structs.filter((s) => s.k === 'farm').sort((a, b) => tdist(centreX(a), centreY(a), i + 0.5, j + 0.5) - tdist(centreX(b), centreY(b), i + 0.5, j + 0.5))[0];
      if (f) f.fert = Math.max(f.fert, DAY);
    }
    if (wheat || S.tree[t]) S.burnt[t] = S.t + DAY;
    changed.push(t);
  }
  if (changed.length) c.emit({ k: 'flora', tiles: changed });
}

const about = (S: State, x: number, y: number, r: number): Vill[] => S.vills.filter((v) => !v.in && tdist(v.x, v.y, x, y) < r);
const loose = (S: State, v: Vill): boolean => v.dizzy <= 0 && !v.arms && !v.end && !isWater(S, Math.floor(v.x), Math.floor(v.y));

/** They run from this place. */
function scatter(c: Ctx, x: number, y: number, r: number): void {
  const S = c.S;
  for (const v of about(S, x, y, r)) {
    if (!loose(S, v)) continue;
    const a = Math.atan2(wd(y, v.y), wd(x, v.x)) + (((v.id * 0.618) % 1) - 0.5) * 0.9;
    // (round the sea and the houses, if they can)
    for (const turn of [0, 0.8, -0.8, 1.6, -1.6]) {
      const tx = wrap(v.x + Math.cos(a + turn) * 3), ty = wrap(v.y + Math.sin(a + turn) * 3), X = Math.floor(tx), Y = Math.floor(ty);
      if (isWater(S, X, Y) || c.bmap[idx(X, Y)]) continue;
      v.herd = { x: tx, y: ty, t: 1.5, w: v.herd?.w ?? 0 };
      delete v.call;
      v.spot = v.goal = null;
      v.st = '';
      break;
    }
  }
}
/** They stop dead and stare. */
function freeze(c: Ctx, x: number, y: number, r: number): void {
  for (const v of about(c.S, x, y, r)) if (loose(c.S, v) && !v.herd) v.call = { x: v.x, y: v.y, t: 1.1 + (v.id % 5) * 0.2, why: 'fear' };
}
/** Blown or thrown clear of (x, y), and down again safely (physics flies them, or an arc). */
function fling(c: Ctx, x: number, y: number, r: number, push: number, most: number): number {
  const S = c.S, near = about(S, x, y, r).sort((a, b) => tdist(a.x, a.y, x, y) - tdist(b.x, b.y, x, y)).slice(0, most);
  let ours = 0;
  for (const v of near) {
    if (v.end > 0) continue; // (the very old are left in peace)
    const d = tdist(v.x, v.y, x, y), a = d < 0.05 ? v.id : Math.atan2(wd(y, v.y), wd(x, v.x)), go = push * (1 - (0.55 * d) / r) * (0.85 + c.rng.next() * 0.3);
    S.vills.splice(S.vills.indexOf(v), 1);
    delete v.herd;
    delete v.call;
    v.spot = v.goal = null;
    v.st = '';
    const obj = { k: 'v' as const, v, roll: true as const };
    S.flying.push(obj);
    c.emit({ k: 'launch', obj, x: v.x, z: v.y, vx: Math.cos(a) * go, vz: Math.sin(a) * go, vy: 2.6 + c.rng.next() * 1.2, by: 'palm' });
    if (v.tribe === 0) ours++;
  }
  for (const v of near.slice(0, 2)) voice(c, 'pickup', v.x, v.y, v.id);
  return ours;
}

// ---------------------------------------------------------------- what people make of it

/** Everybody within sight believes a little more, out of love (`way` 1) or dread (−1), and your nature moves that way. */
function told(c: Ctx, id: string, x: number, y: number, r: number, way: 1 | -1, share: number, nature = 1): void {
  awe(c, way < 0 && id === 'water' ? 'water!' : id, x, y, r + 7, BALANCE.awe.bless, way, share);
  mark(c, x, y, r, way, BALANCE.land.mark * Math.min(1, share * 1.5));
  // (a cruel god's Water is a storm: it frightens, but hurts nobody)
  if (way > 0) impress(c, x, y, r + 4, BALANCE.impressBless * share, id, share);
  else terrify(c, x, y, id === 'water' ? -1 : r + 2, id, share);
  if (nature) nudgeNature(c.S, id, way, share * nature);
  if (way < 0) c.S.scare = Math.min(1, c.S.scare + 0.12 * share);
}

/** A soothing light: fright, dizziness and tiredness go, and those it touches work with a will for a while. */
function heal(c: PetCtx, x: number, y: number, r: number, much: number): void {
  const S = c.S;
  for (const v of about(S, x, y, r)) {
    if (v.tribe === 0) v.spur = S.t + M.spur;
    v.dizzy = Math.min(v.dizzy, 0);
    v.grief = Math.min(v.grief, 4);
    if (v.call?.why === 'fear') delete v.call;
    delete v.herd;
  }
  S.scare = Math.max(0, S.scare - 0.12 * much);
  const P = S.pet;
  if (P && tdist(P.x, P.y, x, y) < r) {
    P.need.energy = Math.min(100, P.need.energy + 40 * much);
    P.need.fun = Math.min(100, P.need.fun + 15 * much);
  }
  const changed: number[] = [];
  for (const [, , t] of tiles(x, y, r)) if (S.burnt[t]) {
    delete S.burnt[t];
    changed.push(t);
  }
  if (changed.length) c.emit({ k: 'flora', tiles: changed });
}

/** One bolt from the sky at (x, y): it finds the tallest thing near. */
function bolt(c: Ctx, x: number, y: number): void {
  const S = c.S;
  if (domeAt(S, x, y)) return strike(c, 'fizzle', x, y);
  let best = 1.9, at: [number, number] = [x, y];
  for (const [i, j, t] of tiles(x, y, 2)) {
    const d = tdist(i + 0.5, j + 0.5, x, y);
    if (S.tree[t] && !burntAt(S, t) && d < best) (best = d), (at = [i + 0.5, j + 0.5]);
  }
  hit(c, 'bolt', at[0], at[1]);
}
function hit(c: Ctx, what: 'bolt' | 'link', x: number, y: number, from?: readonly [number, number]): void {
  const S = c.S;
  strike(c, what, x, y, 1, from);
  scorch(c, x, y, 0.75);
  freeze(c, x, y, what === 'bolt' ? 6 : 3.5);
  for (const v of about(S, x, y, 9)) if (v.tribe === 0) v.spur = S.t + M.spur;
  for (const v of about(S, x, y, 0.8)) v.dizzy = Math.max(v.dizzy, 1.2);
}

/** What a leaping current goes to next: the nearest tree, rock or person it hasn't been to. */
function leaps(c: Ctx, x: number, y: number): [number, number][] {
  const S = c.S, out: [number, number][] = [], been = new Set<string>();
  let at: [number, number] = [x, y];
  for (let n = 0; n < M.bolt.links; n++) {
    let bd: number = M.bolt.jump, to: [number, number] | null = null, key = '';
    const offer = (px: number, py: number, k: string) => {
      const d = tdist(px, py, at[0], at[1]);
      if (d < bd && !been.has(k)) (bd = d), (to = [px, py]), (key = k);
    };
    for (const [i, j, t] of tiles(at[0], at[1], M.bolt.jump)) if ((S.tree[t] && !burntAt(S, t)) || S.rock[t]) offer(i + 0.5, j + 0.5, 't' + t);
    for (const v of about(S, at[0], at[1], M.bolt.jump)) offer(v.x, v.y, 'v' + v.id);
    if (!to) {
      const a = c.rng.next() * TAU;
      to = [wrap(at[0] + Math.cos(a) * 1.8), wrap(at[1] + Math.sin(a) * 1.8)];
    }
    been.add(key);
    out.push(to);
    at = to;
  }
  return out;
}

/** Where a stone comes down so that no building is under it: pushed outwards from (cx, cy) until the ground is clear. */
function clearOfHomes(S: State, x: number, y: number, cx: number, cy: number): [number, number] {
  const a = tdist(x, y, cx, cy) < 0.1 ? 0.7 : Math.atan2(wd(cy, y), wd(cx, x));
  for (let i = 0; i < 30 && wallAt(S, x, y, 1.3); i++) (x = wrap(x + Math.cos(a) * 0.6)), (y = wrap(y + Math.sin(a) * 0.6));
  return [x, y];
}
const FALL = 1.5;
function stone(c: Ctx, x: number, y: number, cx: number, cy: number, wait: number): void {
  const [sx, sy] = clearOfHomes(c.S, x, y, cx, cy), a = 2.3 + c.rng.next() * 0.5;
  c.S.strikes.push({ k: 'meteor', x: sx, y: sy, at: c.S.t + wait + FALL, since: c.S.t + wait, fx: wrap(sx + Math.cos(a) * 9), fy: wrap(sy + Math.sin(a) * 9) });
}
function crash(c: Ctx, s: Strike): void {
  const S = c.S, { x, y } = s;
  if (domeAt(S, x, y)) return strike(c, 'fizzle', x, y);
  strike(c, 'meteor', x, y, 2.4);
  if (isWater(S, Math.floor(x), Math.floor(y))) return;
  const thrown: number[] = [];
  for (const [, , t] of tiles(x, y, 0.8)) if (S.tree[t] || S.rock[t]) (S.tree[t] = S.rock[t] = 0), thrown.push(t);
  if (thrown.length) c.emit({ k: 'flora', tiles: thrown });
  scorch(c, x, y, 2);
  mark(c, x, y, 2.6, -1, 70);
  fling(c, x, y, 2.4, 6.5, 8);
  scatter(c, x, y, 6);
  for (let i = 0; i < 4; i++) light(c, x + Math.cos(i * 1.57 + 0.4) * 0.75, y + Math.sin(i * 1.57 + 0.4) * 0.75, 8);
}

// ---------------------------------------------------------------- pouring

/** A miracle running out of the hand. */
export interface Pour {
  id: MiracleId;
  /** Where the hand is, where it last left something, and how much of the whole has run out (0..1; Water goes on past it). */
  x: number;
  y: number;
  lx: number;
  ly: number;
  spent: number;
  /** Its whole cost, how much of it is paid for, and seconds so far. */
  cost: number;
  paid: number;
  t: number;
  /** Strikes made so far, and seconds until people are told again. */
  n: number;
  tell: number;
  zone?: Zone;
}

/** The strikes a pour is made of, for those that come one at a time. */
const beats = (id: MiracleId): number => (id === 'bolt' ? M.bolt.bolts : id === 'meteor' ? M.meteor.pour : 0);

/** Begin. `pay` takes that much power, or says no. */
/** The power it takes to begin pouring: all of a festival, the first bolt or stone, or a little of the rest. */
export const toPour = (S: State, id: MiracleId): number => costOf(S, id) * firstOf(id);
const firstOf = (id: MiracleId): number => (id === 'fest' ? 1 : beats(id) ? 1 / beats(id) : M.least);

export function startPour(c: PetCtx, id: MiracleId, x: number, y: number, pay: (n: number) => boolean): Pour | null {
  const cost = costOf(c.S, id), first = firstOf(id);
  if (!pay(cost * first)) return null;
  const P: Pour = { id, x: wrap(x), y: wrap(y), lx: wrap(x), ly: wrap(y), spent: 0, cost, paid: first, t: 0, n: 0, tell: 0 };
  marvel(c, x, y, 7);
  if (id === 'fest') {
    celebrate(c);
    strike(c, 'cheer', x, y, 4);
  }
  return P;
}

/** A moment of pouring. False once it is over: all of it gone, or nothing left to pay with. */
export function stepPour(c: PetCtx, P: Pour, dt: number, pay: (n: number) => boolean): boolean {
  const S = c.S, id = P.id, big = might(S), whole = M.pour, share = dt / whole;
  P.t += dt;
  if (id === 'fest') return (P.spent = 1), false;
  const n = beats(id);
  if (n) {
    // one at a time, the first almost at once
    if (P.t < 0.25 + (P.n * whole) / n) return true;
    if (P.n && !pay(P.cost / n)) return false;
    P.n++;
    P.spent = P.n / n;
    if (id === 'bolt') bolt(c, P.x, P.y);
    else {
      const a = c.rng.next() * TAU, r = P.n > 1 ? 0.8 + c.rng.next() * 0.8 : 0;
      stone(c, P.x + Math.cos(a) * r, P.y + Math.sin(a) * r, P.x, P.y, 0);
    }
    told(c, id, P.x, P.y, 3, -1, 1 / n);
    return P.n < n;
  }
  P.spent += share;
  if (P.spent > P.paid && !pay(P.cost * share)) return false;
  P.paid = Math.max(P.paid, P.spent);
  // the hand has moved: fill in the way it came
  const dx = wd(P.lx, P.x), dy = wd(P.ly, P.y), d = Math.hypot(dx, dy), step = id === 'fire' ? 0.62 : 0.8, k = Math.min(4, Math.floor(d / step));
  const spots: [number, number][] = [];
  for (let i = 1; i <= k; i++) spots.push([wrap(P.lx + (dx / d) * step * i), wrap(P.ly + (dy / d) * step * i)]);
  if (k) [P.lx, P.ly] = spots[k - 1]!;
  if (P.t <= dt * 1.5) spots.unshift([P.x, P.y]);
  const still = Math.floor(P.t / 0.5) !== Math.floor((P.t - dt) / 0.5);
  if (id === 'water') {
    if (still && !k) spots.push([P.x, P.y]);
    // (where it lingers, it spreads)
    for (const [x, y] of spots) water(c, x, y, M.water.pourR * big, 0.35);
  } else if (id === 'heal') {
    if (still) heal(c, P.x, P.y, M.heal.pourR * big, 0.5 / whole * 2);
  } else if (id === 'fire') {
    for (const [x, y] of spots) light(c, x, y);
    if (still && !k) {
      const a = c.rng.next() * TAU, r = 0.35 + P.t * 0.16;
      light(c, P.x + Math.cos(a) * r, P.y + Math.sin(a) * r);
    }
    if (still) scatter(c, P.x, P.y, 3.4);
  } else if (id === 'verdant') {
    for (const [x, y] of spots) verdant(c, x, y, M.verdant.pourR * big, 0.16);
    if (still && !k) verdant(c, P.x, P.y, Math.min(3.5, M.verdant.pourR * big + P.t * 0.3), 0.06);
  } else if (id === 'shield') {
    if (!P.zone) {
      for (const z of S.zones) if (z.k === 'dome') z.t = Math.min(z.t, 1.2);
      S.zones.push((P.zone = { k: 'dome', x: P.x, y: P.y, r: 1, t: M.shield.seconds, d: M.shield.seconds }));
    }
    P.zone.r = 1 + (M.shield.most - 1) * Math.min(1, P.spent);
    P.zone.t = P.zone.d;
    if (still) douse(c, P.zone.x, P.zone.y, P.zone.r);
  }
  if ((P.tell += dt) >= 0.5) tell(c, P);
  return id === 'water' || P.spent < 1;
}
const COMMON: readonly MiracleId[] = ['water', 'fest'];
function tell(c: Ctx, P: Pour): void {
  const way = TOOL[P.id]!.side ?? (lately(c.S) < BALANCE.stormBelow ? -1 : 1), r = P.id === 'shield' ? P.zone?.r ?? 1 : 2.5;
  told(c, P.id, P.x, P.y, r, way, P.tell / M.pour, COMMON.includes(P.id) ? 0.7 : 1);
  P.tell = 0;
}
/** The hand closes on it: it rests, and the creature may have learnt something. */
export function endPour(c: PetCtx, P: Pour): void {
  if (P.tell > 0.05 && P.id !== 'fest') tell(c, P);
  tire(c.S, P.id, P.spent);
  if (P.spent > 0.2) learn(c, P.id, P.x, P.y);
}
function learn(c: PetCtx, id: MiracleId, x: number, y: number): void {
  if ((TRICKS as readonly string[]).includes(id)) watchLearn(c, id as Trick, x, y);
}

function celebrate(c: Ctx, seconds: number = BALANCE.festSeconds * might(c.S)): void {
  const S = c.S, H = hearth(S);
  festival(c, seconds);
  toast(c, 'Festival! Every family grows twice as fast');
  if (H) voice(c, 'festival', centreX(H), centreY(H));
  awe(c, 'fest', S.start[0], S.start[1], 1e9, BALANCE.awe.fest);
  festivalImpress(c);
  nudgeNature(S, 'fest', 1);
  sfx(c, 'magic');
}

// ---------------------------------------------------------------- throwing

/** Leaving the hand: from now on it rests. */
export const loosed = (S: State, id: MiracleId): void => tire(S, id, 1);

/** A thrown miracle comes down at (x, y), still going (vx, vy). It was paid for as it left the hand. */
export function burst(c: PetCtx, id: MiracleId, x: number, y: number, vx: number, vy: number): void {
  const S = c.S, big = might(S), speed = Math.hypot(vx, vy);
  x = wrap(x);
  y = wrap(y);
  if (id === 'water') {
    const r = M.water.throwR * big, caught = about(S, x, y, r);
    water(c, x, y, r, 0.35);
    strike(c, 'splash', x, y, r);
    for (const v of caught) v.dizzy = Math.max(v.dizzy, 0.7);
    // whoever is caught in it is soaked to the skin; everyone else thinks it is wonderful
    const feel = caught.filter((v) => v.tribe === 0).map((v) => [v, v.lean, v.bel] as const), storm = lately(S) < BALANCE.stormBelow;
    told(c, 'water', x, y, r, storm ? -1 : 1, 1, 0.7);
    for (const [v, lean] of feel) v.lean = Math.max(-1, lean - 0.12);
    if (feel.length > 2) nudgeNature(S, 'drench', -1, 0.4);
    marvel(c, x, y, r + 5);
  } else if (id === 'heal') {
    const r = M.heal.throwR * big;
    heal(c, x, y, r, 1.5);
    strike(c, 'heal', x, y, r);
    told(c, id, x, y, r, 1, 1);
    marvel(c, x, y, r);
  } else if (id === 'shield') {
    const r = M.shield.gustR * big;
    douse(c, x, y, r);
    strike(c, 'gust', x, y, r);
    const ours = fling(c, x, y, r, 6, 14), rocks: number[] = [];
    // loose stones go too, and lose themselves in the grass where they land
    for (const [i, j, t] of tiles(x, y, r * 0.7)) if (S.rock[t] === 1 && rocks.length < 5) {
      const obj = { k: 'rock' as const, rock: S.rock[t]!, at: t }, a = Math.atan2(wd(y, j + 0.5), wd(x, i + 0.5));
      S.rock[t] = 0;
      rocks.push(t);
      S.flying.push(obj);
      c.emit({ k: 'launch', obj, x: i + 0.5, z: j + 0.5, vx: Math.cos(a) * 4, vz: Math.sin(a) * 4, vy: 3, by: 'palm' });
    }
    if (rocks.length) c.emit({ k: 'flora', tiles: rocks });
    // (bowled over in soft grass by a kind god: they get up laughing, and think no worse of it)
    awe(c, 'gust', x, y, r + 6, BALANCE.awe.bless * 0.7, ours ? 0 : 1);
    impress(c, x, y, r + 4, BALANCE.impressBless * 0.5, 'shield', 0.5);
  } else if (id === 'fire') {
    // it bounces on the way it was going, a little less each time
    const a = speed > 0.3 ? Math.atan2(vy, vx) : c.rng.next() * TAU, hop = Math.min(3.6, 1.4 + speed * 0.28);
    let at: [number, number] = [x, y], when = S.t;
    for (let i = 0; i < M.fire.bounces; i++) {
      const to: [number, number] = i ? [wrap(at[0] + Math.cos(a) * hop * Math.pow(0.8, i - 1)), wrap(at[1] + Math.sin(a) * hop * Math.pow(0.8, i - 1))] : at, wait = i ? 0.62 * Math.pow(0.88, i - 1) : 0;
      S.strikes.push({ k: 'fire', x: to[0], y: to[1], at: when + wait, since: when, fx: at[0], fy: at[1] });
      at = to;
      when += wait;
    }
    told(c, id, x, y, 4, -1, 1);
  } else if (id === 'bolt') {
    let from: [number, number] = [x, y];
    strike(c, 'crackle', x, y, 1);
    leaps(c, x, y).forEach((to, i) => {
      S.strikes.push({ k: 'bolt', x: to[0], y: to[1], at: S.t + 0.15 + i * 0.22, since: S.t, fx: from[0], fy: from[1] });
      from = to;
    });
    told(c, id, x, y, 5, -1, 1);
  } else if (id === 'verdant') {
    const r = M.verdant.throwR * big;
    if (verdant(c, x, y, r, 0.72) < 4) toast(c, 'Trees keep clear of homes, fields and roads. On open ground a whole wood would grow');
    strike(c, 'wood', x, y, r);
    told(c, id, x, y, r, 1, 1);
    marvel(c, x, y, r + 5);
  } else if (id === 'meteor') {
    const n = M.meteor.throw, spin = c.rng.next() * TAU;
    for (let i = 0; i < n; i++) {
      const a = spin + i * 2.4, r = i ? M.meteor.ring * (0.45 + 0.55 * Math.sqrt(i / (n - 1))) : 0;
      stone(c, x + Math.cos(a) * r, y + Math.sin(a) * r, x, y, i ? 0.5 + i * 0.27 : 0);
    }
    told(c, id, x, y, M.meteor.ring, -1, 1);
    scatter(c, x, y, M.meteor.ring);
  } else {
    // fireworks: whoever sees them comes running, and the Reds can see them too
    strike(c, 'cheer', x, y, 2);
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4, r = i ? 0.6 + c.rng.next() * 2 : 0;
      S.strikes.push({ k: 'fest', x: wrap(x + Math.cos(a) * r), y: wrap(y + Math.sin(a) * r), at: S.t + 0.5 + i * 0.42, since: S.t + i * 0.42 - 0.2, fx: x, fy: y });
    }
    festival(c, BALANCE.festSeconds * 0.4);
    awe(c, 'fireworks', x, y, 18, BALANCE.awe.fest, 1);
    impress(c, x, y, 14, BALANCE.impressBless * 2, 'fireworks');
    nudgeNature(S, 'fireworks', 1);
    for (const v of about(S, x, y, 14)) {
      if (!loose(S, v) || v.st === 'work') continue;
      const a = v.id * 2.39996, r = 1.6 + (v.id % 4) * 0.55, X = wrap(x + Math.cos(a) * r), Y = wrap(y + Math.sin(a) * r);
      if (!isWater(S, Math.floor(X), Math.floor(Y)) && !c.bmap[idx(Math.floor(X), Math.floor(Y))]) v.call = { x: X, y: Y, t: 9 + (v.id % 5) * 0.4, why: 'show' };
    }
  }
  learn(c, id, x, y);
}

// ---------------------------------------------------------------- time passing

/** Everything a miracle has left standing, burning or on its way down. */
export function stepMiracles(c: Ctx, dt: number): void {
  const S = c.S;
  if (S.strikes.length) {
    const due = S.strikes.filter((s) => s.at <= S.t).sort((a, b) => a.at - b.at);
    if (due.length) S.strikes = S.strikes.filter((s) => s.at > S.t);
    for (const s of due) {
      if (s.k === 'meteor') crash(c, s);
      else if (s.k === 'bolt') domeAt(S, s.x, s.y) ? strike(c, 'fizzle', s.x, s.y) : hit(c, 'link', s.x, s.y, [s.fx, s.fy]);
      else if (s.k === 'fire') {
        if (domeAt(S, s.x, s.y)) {
          strike(c, 'fizzle', s.x, s.y);
          S.strikes = S.strikes.filter((o) => o.k !== 'fire');
          continue;
        }
        strike(c, 'blaze', s.x, s.y, 1.5);
        light(c, s.x, s.y);
        for (let i = 0; i < 5; i++) light(c, s.x + Math.cos(i * 1.257) * (0.75 + c.rng.next() * 0.4), s.y + Math.sin(i * 1.257) * (0.75 + c.rng.next() * 0.4));
        scatter(c, s.x, s.y, 4.5);
      } else strike(c, 'firework', s.x, s.y, 2);
    }
  }
  if (S.zones.length) {
    for (const z of S.zones) {
      const was = z.d - z.t;
      z.t -= dt;
      // (it takes a moment to catch)
      if (z.k === 'flame' && was < 0.9 && z.d - z.t >= 0.9) scorch(c, z.x, z.y, 0.95);
    }
    S.zones = S.zones.filter((z) => z.t > 0);
  }
  if (Math.floor(S.t) === Math.floor(S.t - dt)) return;
  for (const z of S.zones) if (z.k === 'flame' && (Math.floor(z.x * 7) + Math.floor(S.t)) % 2) scatter(c, z.x, z.y, 2.2);
  for (const k of ['wet', 'ripe'] as const) for (const t in S[k]) if (S[k][t]! <= S.t) delete S[k][t];
  const back: number[] = [];
  for (const t in S.burnt) if (S.burnt[t]! <= S.t) {
    delete S.burnt[t];
    back.push(Number(t));
  }
  if (back.length) c.emit({ k: 'flora', tiles: back });
}

/** The creature's own small version of what it has learnt. */
export function petCast(c: Ctx, id: 'heal' | 'fire' | 'verdant', x: number, y: number): void {
  if (id === 'verdant') verdant(c, x, y, 3, 0.5);
  else if (id === 'heal') {
    heal(c as PetCtx, x, y, 4, 0.7);
    strike(c, 'heal', x, y, 4);
  } else {
    strike(c, 'blaze', x, y, 1.2);
    for (let i = 0; i < 4; i++) light(c, x + Math.cos(i * 1.57) * 0.5, y + Math.sin(i * 1.57) * 0.5, 8);
    scatter(c, x, y, 4);
  }
}
