/**
 * The hand laid down. Flat on the land it moves people along ahead of it, or bowls them over if it is flung about;
 * with its knuckles it knocks: at a door, and the family comes out to see; at the Hearth, and everyone off work gathers.
 * And how long its grip lasts beyond the land that knows it. Nothing here ever hurts anybody.
 */
import { BALANCE } from './balance';
import { nudgeNature } from './nature';
import { awe } from './belief';
import { isChild, years, TODDLER } from './people';
import { isWater } from './terrain';
import {
  centreX, centreY, doorOf, girthOf, hearth, inInfluence, influenceSources, marvel, moveTo, sfx, sizeOf, spark, stepOut, storeSpots, voice, type Ctx,
} from './village';
import { idx, nightF, tdist, wd, wrap, type Held, type Home, type State, type Struct, type Vill } from './world';

const P = BALANCE.palm, K = BALANCE.knock;

/** The palm on the ground, as the game last saw it: its middle and size (tiles), and how fast it is going (tiles a second). */
export interface Palm {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  /** Where the forearm lifts clear of people's heads, behind the palm. */
  arm?: [number, number];
}

/** What the hand is up to on the ground. None of it is saved. */
export class HandOnLand {
  palm: Palm | null = null;
  /** The stretch it covered this tick. */
  move: { x: number; y: number; dx: number; dy: number; ux: number; uy: number; speed: number; r: number; hard: boolean; arm: [number, number] | null } | null = null;
  /** Until when somebody who has just been bowled over is left alone. */
  safe = new Map<number, number>();
  /** Those bowled over this tick: they fly once everyone has moved. */
  tossed: Vill[] = [];
  /** How many this sweep has bowled over, and when it is forgotten. */
  hits = 0;
  over = 0;
  /** When the Hearth's drum can call them again, and each home its family. */
  drum = 0;
  doors = new Map<number, number>();
  /** A family on its way to the door: who comes out when, and where they mean to stand. */
  coming: { v: Vill; b: Home; at: number; x: number; y: number }[] = [];
}

/** The circle under the palm, from how far away the camera is. It can't be laid down from too high up. */
export const palmRadius = (dist: number): number => Math.min(P.r[1], Math.max(P.r[0], P.perDist * dist));

/** Does the hand move this person? The very old on their last walk are left in peace, and strangers don't know it. */
const moves = (S: State, v: Vill): boolean => !v.in && v.dizzy <= 0 && !v.end && (v.tribe === 0 || inInfluence(S, v.x, v.y));

/** Once a tick, before anyone moves: where the palm has been, and the boulders it sets rolling. */
export function stepPalm(c: Ctx, dt: number): void {
  const H = c.hand, S = c.S, p = H.palm, was = H.move;
  H.move = null;
  if (H.coming.length) comeOut(c);
  if (S.t > H.over) H.hits = 0;
  for (const [id, t] of H.safe) if (t < S.t) H.safe.delete(id);
  if (!p) return;
  const speed = Math.hypot(p.vx, p.vy);
  let dx = 0, dy = 0;
  if (was) [dx, dy] = [wd(was.x, p.x), wd(was.y, p.y)];
  if (Math.hypot(dx, dy) > Math.max(2, speed * dt * 3)) dx = dy = 0; // it was lifted and set down somewhere else
  H.move = { x: p.x, y: p.y, dx, dy, ux: speed > 0.01 ? p.vx / speed : 0, uy: speed > 0.01 ? p.vy / speed : 0, speed, r: p.r, hard: speed > P.tumble, arm: p.arm ? [wd(p.x, p.arm[0]), wd(p.y, p.arm[1])] : null };
  if (speed < P.rest) return;
  let rolling = S.flying.reduce((n, o) => n + (o.k === 'rock' ? 1 : 0), 0);
  const R = Math.ceil(p.r + Math.max(Math.abs(dx), Math.abs(dy)));
  for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
    const X = wrap(Math.floor(p.x) + i), Y = wrap(Math.floor(p.y) + j), t = idx(X, Y), size = S.rock[t]!;
    if (!size || rolling >= P.rocks || speed < P.rest + size * 0.6 || under(H.move, X + 0.5, Y + 0.5).d > p.r * 0.75) continue;
    rolling++;
    S.rock[t] = 0;
    c.emit({ k: 'flora', tiles: [t] });
    const obj: Held = { k: 'rock', rock: size, at: t }, go = Math.min(P.launch[1], speed * 0.6);
    S.flying.push(obj);
    c.emit({ k: 'launch', obj, x: X + 0.5, z: Y + 0.5, vx: H.move.ux * go, vz: H.move.uy * go, vy: 0.5, by: 'palm' });
  }
}

/** How far a place is from the ground the palm covered this tick (d), from it now along the way it is going (a) and across it (s). */
function under(m: NonNullable<HandOnLand['move']>, x: number, y: number): { d: number; a: number; s: number } {
  const ox = wd(m.x, x), oy = wd(m.y, y), l2 = m.dx * m.dx + m.dy * m.dy, u = l2 ? Math.min(1, Math.max(0, -(ox * m.dx + oy * m.dy) / l2)) : 0;
  return { d: Math.hypot(ox + m.dx * u, oy + m.dy * u), a: ox * m.ux + oy * m.uy, s: oy * m.ux - ox * m.uy };
}

/** Somebody in the way of the forearm steps out from under it, to their own side. */
function pastArm(c: Ctx, v: Vill, m: NonNullable<HandOnLand['move']>, dt: number): void {
  if (!m.arm) return;
  const ox = wd(m.x, v.x), oy = wd(m.y, v.y), l = Math.hypot(m.arm[0], m.arm[1]) || 1, ax = m.arm[0] / l, ay = m.arm[1] / l, a = ox * ax + oy * ay, s = oy * ax - ox * ay, wide = m.r * P.arm;
  if (a < m.r * 0.5 || a > l || Math.abs(s) > wide || !moves(c.S, v)) return;
  const side = s < 0 ? -1 : 1, x = wrap(v.x - ay * side * (wide * 1.5 - Math.abs(s))), y = wrap(v.y + ax * side * (wide * 1.5 - Math.abs(s)));
  if (!free(c, x, y)) return;
  if (Math.abs(s) < wide * 0.6) {
    const k = Math.min(P.push * dt, wide * 0.6 - Math.abs(s)), nx = wrap(v.x - ay * side * k), ny = wrap(v.y + ax * side * k);
    if (free(c, nx, ny)) [v.x, v.y] = [nx, ny];
  }
  v.herd = { x, y, t: 0.7, w: 0 };
}

/** A number of their own (0..1), so that no two do the same thing at the same moment. */
const own = (v: Vill, k: number): number => (v.id * 0.6180339 + k * 0.754877) % 1;

const free = (c: Ctx, x: number, y: number): boolean => !isWater(c.S, Math.floor(x), Math.floor(y)) && !c.bmap[idx(Math.floor(x), Math.floor(y))];

/** The palm comes at somebody: they hurry along ahead of it, or are bowled over. True if they are off their feet. */
export function underPalm(c: Ctx, v: Vill, dt: number): boolean {
  const H = c.hand, m = H.move, S = c.S;
  if (!m) return false;
  if (m.speed < P.rest) {
    // lying still it is one more thing to walk round, and whoever is under it steps out
    const ox = wd(m.x, v.x), oy = wd(m.y, v.y), d = Math.hypot(ox, oy) || 1e-3;
    if (d > m.r * 0.6 || v.herd || !moves(S, v)) return v.herd || pastArm(c, v, m, dt), false;
    const x = wrap(m.x + (ox / d) * m.r * 1.1), y = wrap(m.y + (oy / d) * m.r * 1.1);
    if (free(c, x, y)) v.herd = { x, y, t: 0.7, w: 0 };
    return false;
  }
  const { d, a, s } = under(m, v.x, v.y);
  if (d > m.r && !(a > 0 && a < m.r + m.speed * P.warn && Math.abs(s) < m.r + 0.15)) return pastArm(c, v, m, dt), false;
  if (!moves(S, v) || isWater(S, Math.floor(v.x), Math.floor(v.y))) return false;
  if (m.hard && d < m.r * 0.85 && H.hits < P.most && !H.safe.has(v.id)) {
    bowl(c, v, m);
    return true;
  }
  // on ahead of it, each keeping to their own line
  let [x, y] = [v.x, v.y];
  const wide = s * 1.35 + (own(v, 1) - 0.5) * 0.7, far = (own(v, 2) - 0.35) * 0.9; // (a loose bunch, not a rank)
  for (const on of [m.r + P.ahead + far, m.r + P.ahead * 0.4, m.r * 0.5]) {
    const tx = wrap(m.x + m.ux * on - m.uy * wide), ty = wrap(m.y + m.uy * on + m.ux * wide);
    if (isWater(S, Math.floor(tx), Math.floor(ty))) continue;
    [x, y] = [tx, ty];
    break;
  }
  v.herd = { x, y, t: P.herd, w: v.herd?.w ?? 0 };
  v.spot = v.goal = null;
  v.st = '';
  v.rush = 0;
  delete v.call;
  // whoever it catches up with is pushed aside
  const core = m.r * 0.6;
  if (d < core) {
    const side = s < 0 || (s === 0 && v.id % 2) ? -1 : 1, k = Math.min(P.push * dt, core - d), nx = wrap(v.x + (-m.uy * side * 0.8 + m.ux * 0.6) * k), ny = wrap(v.y + (m.ux * side * 0.8 + m.uy * 0.6) * k);
    if (free(c, nx, ny)) [v.x, v.y] = [nx, ny];
  }
  return false;
}

function bowl(c: Ctx, v: Vill, m: NonNullable<HandOnLand['move']>): void {
  const H = c.hand, S = c.S;
  if (!H.hits) {
    // one fright for the whole sweep, however many go over
    S.scare = Math.min(1, S.scare + P.fright);
    nudgeNature(S, 'bowl', -1, 0.5);
    awe(c, 'fright', v.x, v.y, m.r + 5, BALANCE.awe.fright * 0.5, -1);
    for (const o of S.vills) if (o !== v && moves(S, o) && o.st !== 'work' && tdist(o.x, o.y, v.x, v.y) < m.r + 2.5) o.call = { x: o.x, y: o.y, t: 1.4 + (o.id % 5) * 0.2, why: 'fear' };
    c.emit({ k: 'hand', ev: 'tumble', x: v.x, y: v.y });
  }
  H.hits++;
  H.over = S.t + P.safe;
  H.safe.set(v.id, S.t + P.safe + 1.6);
  H.tossed.push(v);
}

/** After everyone has moved: those bowled over leave the ground. */
export function flyTossed(c: Ctx): void {
  const { tossed, move: m } = c.hand, S = c.S;
  if (!tossed.length) return;
  for (const [n, v] of tossed.entries()) {
    const i = S.vills.indexOf(v);
    if (i < 0 || !m) continue;
    S.vills.splice(i, 1);
    delete v.herd;
    delete v.call;
    v.spot = v.goal = null;
    v.st = '';
    const obj: Held = { k: 'v', v, roll: true }, go = Math.min(P.launch[1], m.speed * P.launch[0]) * (0.85 + c.rng.next() * 0.3), turn = Math.max(-0.7, Math.min(0.7, under(m, v.x, v.y).s / m.r)) * 0.6 + (c.rng.next() - 0.5) * 0.3, cs = Math.cos(turn), sn = Math.sin(turn);
    S.flying.push(obj);
    c.emit({ k: 'launch', obj, x: v.x, z: v.y, vx: (m.ux * cs - m.uy * sn) * go, vz: (m.uy * cs + m.ux * sn) * go, vy: 1.7 + c.rng.next() * 0.9, by: 'palm' });
    if (n < 3) voice(c, 'pickup', v.x, v.y, v.id);
  }
  tossed.length = 0;
}

/** Hurrying along ahead of the palm, round buildings, and never into the sea. */
export function stepHerd(c: Ctx, v: Vill, dt: number): void {
  const h = v.herd!, S = c.S, m = c.hand.move;
  if ((h.t -= dt) <= 0) {
    delete v.herd;
    [v.tx, v.ty] = [v.x, v.y];
    v.think = v.t = 0;
    return;
  }
  const legs = (years(S, v) >= 60 ? 1 : isChild(S, v) ? 1.15 : 1.1) * (0.92 + own(v, 3) * 0.2), sp = Math.max(legs * P.pace, m ? Math.min(P.run, m.speed * legs) : 0), ox = v.x, oy = v.y;
  [v.tx, v.ty] = [h.x, h.y];
  const there = moveTo(c, v, dt, sp, false);
  if (there) {
    v.mv = false;
    if (c.hand.palm) v.face = Math.atan2(wd(v.y, c.hand.palm.y), wd(v.x, c.hand.palm.x)); // what was that?
  } else if ((h.w = tdist(ox, oy, v.x, v.y) < sp * dt * 0.3 ? h.w + dt : 0) > P.stuck) {
    // up against something: along it instead
    const a = Math.atan2(wd(v.y, h.y), wd(v.x, h.x)) + (v.id % 2 ? 1.5 : -1.5), x = wrap(v.x + Math.cos(a) * 1.2), y = wrap(v.y + Math.sin(a) * 1.2);
    h.w = 0;
    if (free(c, x, y)) [h.x, h.y] = [x, y];
  }
}

/** Called out by a knock, or cowering after a fright. */
export function stepCall(c: Ctx, v: Vill, dt: number): void {
  const e = v.call!, S = c.S, night = nightF(S.t) > 0.35;
  v.st = '';
  if ((e.t -= dt) <= 0) {
    delete v.call;
    [v.tx, v.ty] = [v.x, v.y];
    v.think = v.t = 0;
    return;
  }
  if (e.why === 'fear') return void (v.mv = false);
  [v.tx, v.ty] = [e.x, e.y];
  if (!moveTo(c, v, dt, (years(S, v) >= 60 ? 0.75 : isChild(S, v) ? 1.4 : 1.2) * (night ? 0.8 : 1), false)) return;
  v.mv = false;
  if (e.why === 'kin') v.st = 'sit';
  const H = e.why === 'fire' ? hearth(S) : null, at = H ? [centreX(H), centreY(H)] : (e.to ?? c.handGround);
  if (at) v.face = Math.atan2(wd(v.y, at[1]!), wd(v.x, at[0]!));
}

export type Knocked = 'home' | 'hearth' | 'building' | 'ground';

/** The hand knocks on a home, a building, the Hearth, or just the ground at (x, y). */
export function knock(c: Ctx, b: Home | Struct | null, x: number, y: number): Knocked {
  const S = c.S, what: Knocked = !b ? 'ground' : b.kind === 'home' ? 'home' : b.k === 'hearth' ? 'hearth' : 'building', [bx, by] = b ? girthOf(b) : [x, y];
  c.emit({ k: 'hand', ev: what === 'hearth' ? 'drum' : 'knock', x: bx, y: by });
  if (b?.kind === 'home' && (b.tribe === 0 || inInfluence(S, bx, by))) out(c, b);
  else if (what === 'hearth' && b!.tribe === 0) gatherRound(c, b as Struct);
  else marvel(c, bx, by, K.seen);
  return what;
}

/** The family comes out of the door to see who it is. */
function out(c: Ctx, b: Home): void {
  const S = c.S, D = c.hand.doors, [bx, by, g] = girthOf(b);
  if ((D.get(b.id) ?? 0) > S.t) return;
  D.set(b.id, S.t + K.out);
  const folk = S.vills.filter((v) => v.home === b.id && v.in && !v.end && years(S, v) >= TODDLER).slice(0, K.family);
  marvel(c, bx, by, K.seen);
  if (nightF(S.t) > 0.35 && folk.length) S.scare = Math.min(1, S.scare + K.wake);
  const [ox, oy] = doorOf(b), door = Math.atan2(oy, ox);
  folk.forEach((v, i) => {
    // fanned out before the door, the first of them furthest round, so nobody has to push past
    const n = Math.min(5, folk.length - ((i / 5) | 0) * 5), j = i % 5, side = (j % 2 ? 1 : -1) * Math.ceil((n - 1 - j) / 2), a = door + side * 0.42 + (c.rng.next() - 0.5) * 0.16, r = g + 0.55 + ((i / 5) | 0) * 0.45 + c.rng.next() * 0.2;
    c.hand.coming.push({ v, b, at: S.t + K.first + i * K.each * (0.8 + c.rng.next() * 0.4), x: wrap(bx + Math.cos(a) * r), y: wrap(by + Math.sin(a) * r) });
  });
  if (b.tribe === 0) awe(c, 'knock', bx, by, K.seen, BALANCE.awe.knock);
  if (folk[0]) voice(c, b.tribe ? 'red_pickup' : 'pickup', bx, by, folk[0].id);
}

/** One after another they come out of the door. */
function comeOut(c: Ctx): void {
  const S = c.S, H = c.hand;
  H.coming = H.coming.filter((o) => {
    if (o.at > S.t) return true;
    const { v, b } = o;
    if (v.home !== b.id || v.end || !S.vills.includes(v) || !S.homes.includes(b)) return false; // (gone, or in the hand)
    if (v.in) stepOut(v, b);
    const ok = free(c, o.x, o.y);
    v.call = { x: ok ? o.x : v.x, y: ok ? o.y : v.y, t: K.out, why: 'door' };
    v.spot = v.goal = null;
    v.st = '';
    return false;
  });
}

/** The Hearth's drum: everyone off work within hearing comes and stands round the fire. */
function gatherRound(c: Ctx, H: Struct): void {
  const S = c.S, hx = centreX(H), hy = centreY(H), night = nightF(S.t) > 0.35;
  if (S.fest > 0 || c.hand.drum > S.t) return; // they are here already
  const folk = S.vills
    .filter((v) => v.tribe === 0 && v.type !== 'worker' && v.dizzy <= 0 && !v.end && v.grief <= 0 && !v.arms && years(S, v) >= TODDLER && tdist(v.x, v.y, hx, hy) < K.hear)
    .sort((p, q) => tdist(p.x, p.y, hx, hy) - tdist(q.x, q.y, hx, hy)).slice(0, K.ring);
  if (!folk.length) return;
  c.hand.drum = S.t + K.rest;
  // places in rings round the fire; everyone takes the free one nearest their own side
  const places: [number, number, number][] = [], piles = storeSpots(S);
  for (let row = 0; places.length < folk.length * 1.3 && row < 6; row++) {
    const r = sizeOf(H) / 2 + 0.75 + row * 0.55, n = Math.floor((r * Math.PI * 2) / 0.62);
    for (let i = 0; i < n; i++) {
      const a = ((i + (row % 2) * 0.5) / n) * Math.PI * 2, x = wrap(hx + Math.cos(a) * r), y = wrap(hy + Math.sin(a) * r), t = idx(Math.floor(x), Math.floor(y));
      if (free(c, x, y) && !S.tree[t] && !S.rock[t] && !piles.some((o) => tdist(o.x, o.y, x, y) < 0.8)) places.push([x, y, row]);
    }
  }
  const until = K.stay + 5;
  for (const v of folk) {
    let best = -1, bd = 1e9;
    places.forEach(([x, y, row], i) => {
      const d = tdist(x, y, v.x, v.y) + row * 1.5;
      if (d < bd) [best, bd] = [i, d];
    });
    if (best < 0) break;
    const [x, y] = places.splice(best, 1)[0]!, b = v.in ? S.homes.find((o) => o.id === v.home) : null;
    if (b) stepOut(v, b);
    v.in = false;
    v.call = { x, y, t: until + (v.id % 7) * 0.4, why: 'fire' };
    v.spot = v.goal = null;
    v.st = '';
    v.rush = 0;
  }
  if (night) S.scare = Math.min(1, S.scare + K.wake);
  awe(c, 'knock', hx, hy, K.hear, BALANCE.awe.knock);
  spark(c, hx, hy, 'spark', 14);
  sfx(c, 'settle');
}

// ---------------------------------------------------------------- the reach

/** How far past our border a place is (tiles; 0 inside it). */
export function beyond(S: State, x: number, y: number): number {
  let d = 1e9;
  for (const [cx, cy, r] of influenceSources(S, 0)) d = Math.min(d, tdist(cx, cy, x, y) - r);
  return d === 1e9 ? 0 : Math.max(0, d);
}

/** The grip (0..1) after `dt` seconds: it wears off beyond the border, faster further out, and comes back at home or with an empty hand. */
export function stepGrip(grip: number, dt: number, out: number, holding: boolean): number {
  const G = BALANCE.reach;
  return Math.min(1, Math.max(0, grip + (holding && out > 0 ? -(dt * (1 + out / G.far)) / G.seconds : (dt * G.back) / G.seconds)));
}

/** The nearest dry land to a place over the sea (or the place itself). */
export function shore(S: State, x: number, y: number): [number, number] {
  if (!isWater(S, Math.floor(x), Math.floor(y))) return [x, y];
  for (let r = 0.75; r < 40; r += 0.75) for (let i = 0, n = Math.ceil(r * 8); i < n; i++) {
    const a = (i / n) * Math.PI * 2, px = wrap(x + Math.cos(a) * r), py = wrap(y + Math.sin(a) * r);
    if (!isWater(S, Math.floor(px), Math.floor(py))) return [px, py];
  }
  return [x, y];
}
