/**
 * Homes, work buildings and villagers, ported from the prototype (see legacy/index.html:
 * fields, levelFor, recheck, findSpot, stepSettler, stepRes, stepWorker, land, …).
 * Every distance and movement is measured round the torus.
 */
import { canReach, drown, letGo, raise, served } from './building';
import { FRONT, ROAD, byRoad, roadAt, type RoadNet } from './roads';
import { besideFire, nudgeNature, roomByFire } from './nature';
import { BALANCE, RULES } from './balance';
import { BMAX, BN, BTH, LODGE, STRUCTS, ROLE_NAME, UNIQUE, type StructKind } from './defs';
import type { SimEvent, SparkKind } from './events';
import { awe, feeling, gainPower, harm } from './belief';
import { stepVigil } from './prayer';
import { bathe, intoPit, nearest, poolside, wellside } from './comfort';
import { mark } from './land';
import { canGrow, faceHome, homeAtWork, workOn, workside } from './homes';
import { byStore, hungry } from './hunger';
import { knownOf, meet, note } from './known';
import { fedHouse, keep, setDown, spoil, stepAsker, wantsTree } from './wishes';
import { TODDLER, familyOf, grownUp, household, isChild, isGrown, match, moveIn, moveOut, nameOf, passAway, reborn, byTheSea, restingPlace, reunion, settleIn, years } from './people';
import { freeTile } from './gather';
import { bringIn, stepFarmer } from './fields';
import { stepCall, stepHerd, underPalm, type HandOnLand } from './palm';
import { distract, feedRaiders, flee, scatterRaid, setLoose, spill, stepTrip } from './raids';
import { envious, feels, lose, regard, sway, win } from './temper';
import { hash2, type Rng } from './rng';
import { isWater, tileFlat } from './terrain';
import {
  D8, N, aloft, idx, season, tdist, wd, wrap,
  type Held, type Home, type Reason, type State, type Struct, type Tribe, type Vill, type VillType,
} from './world';

/** What village code needs from the Sim (kept as an interface to avoid an import cycle). */
export interface Ctx {
  S: State;
  rng: Rng;
  /** Building on each tile (derived; rebuilt by rebuildMap). */
  bmap: (Home | Struct | null)[];
  /** Crop tiles around finished farms (derived; rebuilt by calcCrops). */
  crops: Set<number>;
  /** Where the roads are and how they join up (derived; rebuilt by reroad). */
  net: RoadNet;
  /** Everyone by id, those in the hand and the air too (derived; refreshed once a second). */
  who: Map<number, Vill>;
  /** Those whose life ended this tick; they are taken out of the world after everyone has moved. */
  gone: Vill[];
  /** The hand laid on the land (sim/palm.ts), and where it points, if it is over the ground. */
  hand: HandOnLand;
  handGround?: [number, number] | null;
  emit(e: SimEvent): void;
}

export const toast = (c: Ctx, msg: string) => c.emit({ k: 'toast', msg });
export const sfx = (c: Ctx, id: string) => c.emit({ k: 'sfx', id });
export const spark = (c: Ctx, x: number, y: number, kind: SparkKind, n: number) => c.emit({ k: 'spark', x, y, kind, n });
/** A villager (or a crowd, who = 0) says a line; see audio/voice-lines.json. */
export const voice = (c: Ctx, id: string, x: number, y: number, who = 0) => c.emit({ k: 'voice', id, x, y, who });

// ---------------------------------------------------------------- lookups

export function homeById(S: State, id: number | null): Home | undefined {
  return id === null ? undefined : S.homes.find((h) => h.id === id);
}
export function structById(S: State, id: number | null): Struct | undefined {
  return id === null ? undefined : S.structs.find((s) => s.id === id);
}
/** Our Hearth (the Red tribe has its own, see rivalHearth). */
/** Buildings placed from phase 14 on are 2×2 tiles; older saves keep their 1×1 buildings. */
export const NEW_SIZE = 2;
/** How many tiles a side a building of this kind takes when it is placed today. */
export const sizeFor = (k: StructKind): number => (STRUCTS[k].small ? 1 : NEW_SIZE);
export const sizeOf = (s: Struct): number => s.sz ?? 1;
/** A building's centre (tile units). */
export const centreX = (s: Struct): number => s.x + sizeOf(s) / 2;
export const centreY = (s: Struct): number => s.y + sizeOf(s) / 2;
/** The tiles a building of side sz anchored at (x, y) covers. */
export function footprintAt(x: number, y: number, sz: number): [number, number][] {
  const out: [number, number][] = [];
  for (let dy = 0; dy < sz; dy++) for (let dx = 0; dx < sz; dx++) out.push([wrap(x + dx), wrap(y + dy)]);
  return out;
}
export const footprint = (s: Struct): [number, number][] => footprintAt(s.x, s.y, sizeOf(s));

/** The tiles just outside a footprint (its ring of neighbours). */
function ringAt(x: number, y: number, sz: number): [number, number][] {
  const out: [number, number][] = [];
  for (let dy = -1; dy <= sz; dy++) for (let dx = -1; dx <= sz; dx++) if (dx < 0 || dy < 0 || dx >= sz || dy >= sz) out.push([wrap(x + dx), wrap(y + dy)]);
  return out;
}

/**
 * Can a building of this kind stand on this footprint? Fishing huts need dry tiles with water
 * right beside them; everything else needs flat land, all at one height.
 */
export function footingOk(S: State, k: StructKind, x: number, y: number, sz: number): boolean {
  const tiles = footprintAt(x, y, sz);
  if (k === 'fish') return tiles.every(([tx, ty]) => !isWater(S, tx, ty)) && ringAt(x, y, sz).some(([tx, ty]) => isWater(S, tx, ty));
  const h0 = S.h[idx(x, y)]!;
  return tiles.every(([tx, ty]) => tileFlat(S, tx, ty) && S.h[idx(tx, ty)] === h0);
}
export const structOk = (S: State, s: Struct): boolean => footingOk(S, s.k, s.x, s.y, sizeOf(s));

/** Where a fisher stands: the shore beside the hut, as an offset from its centre. */
function waterSide(S: State, s: Struct): [number, number] {
  for (const [tx, ty] of ringAt(s.x, s.y, sizeOf(s)))
    if (isWater(S, tx, ty)) {
      const dx = wd(centreX(s), tx + 0.5), dy = wd(centreY(s), ty + 0.5), d = Math.hypot(dx, dy) || 1;
      return [dx / d, dy / d];
    }
  return [1, 0];
}

export const hearth = (S: State): Struct | undefined => S.structs.find((s) => s.k === 'hearth' && s.tribe === 0);
export const rivalHearth = (S: State): Struct | undefined => S.structs.find((s) => s.k === 'hearth' && s.tribe === 1);
export const blueHomes = (S: State): number => S.homes.reduce((n, b) => n + (b.tribe === 0 ? 1 : 0), 0);
/** The pet pen, once it is built. */
export const builtPen = (S: State): Struct | undefined => S.structs.find((s) => s.k === 'pen' && s.prog >= 1);
export const roleCount = (S: State, r: string): number => S.vills.reduce((n, v) => n + (v.role === r ? 1 : 0), 0);
export const workersAt = (S: State, s: Struct): number => S.vills.reduce((n, v) => n + (v.job === s.id ? 1 : 0), 0);

export function rebuildMap(c: Ctx): void {
  c.bmap.fill(null);
  for (const b of c.S.homes) c.bmap[idx(b.x, b.y)] = b;
  for (const s of c.S.structs) for (const [x, y] of footprint(s)) c.bmap[idx(x, y)] = s;
}

/** Crops grow on the flat, free tiles around each finished farm. */
export function calcCrops(c: Ctx): void {
  const S = c.S;
  c.crops.clear();
  for (const s of S.structs) {
    if (s.k !== 'farm' || s.prog < 1) continue;
    // the fields ring the farm
    for (const [x, y] of ringAt(s.x, s.y, sizeOf(s))) {
      const t = idx(x, y);
      if (tileFlat(S, x, y) && !c.bmap[t] && !S.tree[t] && c.net.dist[t]! > ROAD.half + 0.3) c.crops.add(t);
    }
  }
}

export function nearWater(S: State, x: number, y: number): [number, number] | null {
  for (const [dx, dy] of D8) if (isWater(S, x + dx, y + dy)) return [dx, dy];
  return null;
}

/** How far foresters go from their camp, for trees and to plant. */
export const FOREST = 5;
/** The trees round a building at (x, y) that foresters would go to. */
export const treesFor = (S: State, x: number, y: number, sz: number): number => countTrees(S, Math.floor(x + sz / 2), Math.floor(y + sz / 2), FOREST);

export function countTrees(S: State, x: number, y: number, r: number): number {
  let n = 0;
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (S.tree[idx(x + dx, y + dy)]) n++;
  return n;
}

// ---------------------------------------------------------------- homes and fields

/**
 * Open fields around a home: tiles of the 5×5 that are flat at the home's height, with no
 * tree and no other building. The home's own tile counts.
 */
export function fields(c: Ctx, x: number, y: number): number {
  const S = c.S, h0 = S.h[idx(x, y)]!;
  let n = 0;
  for (let dy = -2; dy <= 2; dy++)
    for (let dx = -2; dx <= 2; dx++) {
      const tx = x + dx, ty = y + dy, t = idx(tx, ty);
      if (!tileFlat(S, tx, ty) || S.h[t] !== h0 || S.tree[t]) continue;
      if (c.bmap[t] && (dx || dy)) continue;
      n++;
    }
  return n;
}

export function levelFor(fieldCount: number): number {
  for (let i = LODGE; i > 0; i--) if (fieldCount >= BTH[i]!) return i;
  return 0;
}

/** How big a home here could become: by the open fields round it, more if it fronts a road, and never so big that its walls reach the road. */
export function landFor(c: Ctx, x: number, y: number): number {
  const d = c.net.dist[idx(x, y)]!, f = fields(c, x, y);
  let l = levelFor(d <= FRONT ? Math.max(f, Math.min(BTH[LODGE]! - 1, f + BALANCE.roadFields)) : f);
  while (l > 0 && HOME_GIRTH[l]! > d - ROAD.room) l--;
  return l;
}

/** No building in the 3×3 around (x, y). */
export function spaced(c: Ctx, x: number, y: number): boolean {
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (c.bmap[idx(x + dx, y + dy)]) return false;
  return true;
}

export function canSettle(c: Ctx, x: number, y: number): boolean {
  const t = idx(x, y);
  return tileFlat(c.S, x, y) && c.net.dist[t]! > 0.9 && !c.S.tree[t] && !c.S.rock[t] && !c.crops.has(t) && spaced(c, x, y) && !elbowRoom(c, x, y);
}

/** Is this the open ground of a big house that could still become a great lodge? Nobody pitches a tent there. */
function elbowRoom(c: Ctx, x: number, y: number): boolean {
  for (let dy = -2; dy <= 2; dy++)
    for (let dx = -2; dx <= 2; dx++) {
      const b = c.bmap[idx(x + dx, y + dy)];
      if (b && b.kind === 'home' && b.land === LODGE && b.lv >= 3) return true;
    }
  return false;
}

/** Someone about whom nothing is known yet (saves leave out whatever is still like this). */
export const BLANK = {
  type: 'resident' as VillType, role: 'settler' as Vill['role'], job: null, home: null, think: 0, blocked: 0, tribe: 0 as Tribe, c: 0, sk: 0, face: 0, st: '' as Vill['st'], t: 0, dizzy: 0,
  wave: 0, mv: false, spot: null, spotT: 0, carry: 0, sheaf: 0, goal: null, chop: null, plant: null,
  ma: 0, pa: 0, mate: 0, baby: 0, arms: false, keen: 0, love: 0, end: 0, more: 0, lives: 0, grief: 0, kids: 0, bel: BALANCE.belStart as number, lean: 0, hail: 0, in: false, rush: 0, help: 0, load: 0, spur: 0, tired: 0,
};

/** Someone new: a grown-up unless told otherwise. */
export function mkV(c: Ctx, type: VillType, x: number, y: number, o: Partial<Vill> = {}): Vill {
  const R = c.rng, S = c.S, id = S.uid++;
  x = wrap(x);
  y = wrap(y);
  return {
    ...BLANK, id, type, x, y, px: x, py: y, tx: x, ty: y,
    think: R.next() * 0.5, c: R.int(4), sk: R.int(4), face: R.next() * 6.28, ...grownUp(S, id), ...o,
  };
}

/** Someone comes out of a home's door. */
export function stepOut(v: Vill, b: Home): void {
  v.in = false;
  [v.x, v.y] = doorstep(b);
  [v.px, v.py] = [v.tx, v.ty] = [v.x, v.y];
}

/** A home founded here: a tent for one, or for a family of `pop` people the smallest that holds them (0: whoever founds it moves in next). */
export function newHome(c: Ctx, x: number, y: number, pop: number, tribe: Tribe = 0): Home {
  const S = c.S, land = landFor(c, x, y), lv = Math.min(land, Math.max(0, BMAX.findIndex((m) => m >= Math.floor(pop))));
  const b: Home = { kind: 'home', id: S.uid++, x: wrap(x), y: wrap(y), lv, land, up: 0, pop: 0, grow: 0, nest: 0, tb: 1, tribe, bel: 0, ...(tribe === 1 && { clay: true as const }) };
  S.homes.push(b);
  c.bmap[idx(x, y)] = b;
  household(c, b, Math.min(Math.floor(pop), BMAX[lv]!));
  if (tribe === 0) {
    if (lv > S.maxLv) S.maxLv = lv;
    if (blueHomes(S) === 1) toast(c, 'Your first home!');
    sfx(c, 'settle');
    voice(c, 'newhome', x + 0.5, y + 0.5);
  }
  return b;
}

export function destroyHome(c: Ctx, b: Home): void {
  const S = c.S;
  S.homes = S.homes.filter((h) => h !== b);
  c.bmap[idx(b.x, b.y)] = null;
  // everyone comes out, and goes to look for somewhere new
  for (const v of S.vills) if (v.home === b.id) {
    if (v.in) {
      v.x = v.px = v.tx = wrap(b.x + 0.5 + (c.rng.next() - 0.5) * 0.6);
      v.y = v.py = v.ty = wrap(b.y + 0.5 + (c.rng.next() - 0.5) * 0.6);
    }
    v.home = null;
    v.in = false;
    v.goal = v.spot = null;
    if (v.type === 'resident') v.type = 'settler';
  }
}

export function destroyStruct(c: Ctx, s: Struct, quiet = false): void {
  const S = c.S;
  S.structs = S.structs.filter((o) => o !== s);
  for (const [x, y] of footprint(s)) if (c.bmap[idx(x, y)] === s) c.bmap[idx(x, y)] = null;
  for (const v of S.vills)
    if (v.job === s.id) {
      v.job = null;
      v.type = v.home === null ? 'settler' : 'resident'; // (a settler asleep indoors would never be let out again)
      v.role = 'settler';
    }
  if (s.tribe === 0 && !quiet) toast(c, STRUCTS[s.k].name + ' was lost');
  calcCrops(c);
}

/** Re-evaluate every building after the land changed: how big each home could be, which must get smaller, and broken ones go. */
export function recheck(c: Ctx): void {
  const S = c.S;
  drown(c);
  for (const b of S.homes.slice()) {
    if (!tileFlat(S, b.x, b.y)) {
      destroyHome(c, b);
      continue;
    }
    const l = (b.land = landFor(c, b.x, b.y));
    if (l <= b.lv) b.up = 0;
    if (l < b.lv) {
      b.lv = l;
      if (b.pop > BMAX[l]!) {
        // too many for the smaller house: the youngest grown-ups go, the family stays
        const age = (v: Vill) => (isGrown(S, v) ? 0 : 1e6) - v.born, go = S.vills.filter((v) => v.home === b.id).sort((p, q) => age(p) - age(q)).slice(0, b.pop - BMAX[l]!);
        for (const v of go) {
          const inside = v.in;
          moveOut(c, v);
          if (inside) stepOut(v, b);
        }
      }
    }
    b.tb = 1 + 0.1 * Math.min(6, countTrees(S, b.x, b.y, 2));
  }
  for (const s of S.structs.slice()) {
    if (!structOk(S, s)) destroyStruct(c, s);
  }
  calcCrops(c);
}

/** Best place for a settler near (ox, oy): open land with many fields, or a home with room. */
export function findSpot(c: Ctx, ox: number, oy: number, r: number, w: Vill): [number, number] | null {
  let best: [number, number] | null = null, bs = -1e9;
  // the Red tribe only settles round its own Hearth
  const RH = w.tribe === 1 ? rivalHearth(c.S) : null, found = w.tribe === 1 || c.S.hands !== 'you';
  for (let y = oy - r; y <= oy + r; y++)
    for (let x = ox - r; x <= ox + r; x++) {
      const tx = wrap(x), ty = wrap(y);
      const d = tdist(tx + 0.5, ty + 0.5, w.x, w.y) * 0.35;
      if (RH && tdist(tx, ty, RH.x, RH.y) > BALANCE.rivalRange) continue;
      if (found && canSettle(c, tx, ty)) {
        // a place on a road is worth a walk, set back a little from it
        const road = c.net.dist[idx(tx, ty)]!, s = fields(c, tx, ty) - d + (road > 1.2 && road <= FRONT ? 9 : 0);
        if (s > bs) {
          bs = s;
          best = [tx, ty];
        }
      } else {
        const b = c.bmap[idx(tx, ty)];
        if (b && b.kind === 'home' && b.tribe === w.tribe && b.pop + 1 <= BMAX[b.lv]!) {
          const s = (b.pop ? (BMAX[b.lv]! - b.pop) * 0.4 - 1 : 16) - d; // an empty house is a find
          if (s > bs) {
            bs = s;
            best = [tx, ty];
          }
        }
      }
    }
  return best;
}

/** Search outward from (cx, cy) for a tile passing `pred`, with a little randomness. */
export function findTile(c: Ctx, cx: number, cy: number, r: number, pred: (x: number, y: number) => boolean): [number, number] | null {
  let best: [number, number] | null = null, bd = 1e9;
  for (let y = Math.floor(cy - r); y <= cy + r; y++)
    for (let x = Math.floor(cx - r); x <= cx + r; x++) {
      const tx = wrap(x), ty = wrap(y);
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) + c.rng.next() * 0.8;
      if (d > r || d >= bd || !pred(tx, ty)) continue;
      bd = d;
      best = [tx, ty];
    }
  return best;
}

// ---------------------------------------------------------------- movement

function wander(c: Ctx, w: Vill, r = 8): void {
  for (let i = 0; i < 8; i++) {
    const x = w.x + (c.rng.next() - 0.5) * r, y = w.y + (c.rng.next() - 0.5) * r;
    if (!isWater(c.S, Math.floor(x), Math.floor(y))) {
      w.tx = wrap(x);
      w.ty = wrap(y);
      return;
    }
  }
}

/** Head for the nearest dry land (paddling back after a splash). */
export function swimPlan(c: Ctx, w: Vill): void {
  for (let r = 1; r < 10; r++)
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2, x = Math.floor(w.x + Math.cos(a) * r), y = Math.floor(w.y + Math.sin(a) * r);
      if (!isWater(c.S, x, y)) {
        w.tx = wrap(x + 0.5);
        w.ty = wrap(y + 0.5);
        return;
      }
    }
}

/** Walk towards (tx, ty). Returns true on arrival. Stops at the shore unless swimming. */
export function moveTo(c: Ctx, w: Vill, dt: number, sp: number, wet: boolean): boolean {
  const d = tdist(w.x, w.y, w.tx, w.ty), road = !wet && d > 3 ? byRoad(c.net, w.x, w.y, w.tx, w.ty) : null;
  const dx = wd(w.x, road ? road.x : w.tx), dy = wd(w.y, road ? road.y : w.ty);
  w.mv = d > 0.04;
  if (!w.mv) return true;
  const step = (wet ? 0.5 : road?.on ? sp * ROAD.speed : sp) * dt, k = Math.min(1, step / (road ? Math.hypot(dx, dy) || 1 : d));
  let nx = w.x + dx * k, ny = w.y + dy * k;
  if (!wet) [nx, ny] = roundabout(c, w, nx, ny, step);
  w.face = Math.atan2(ny - w.y, nx - w.x);
  if (!wet && isWater(c.S, Math.floor(nx), Math.floor(ny))) {
    w.tx = w.x;
    w.ty = w.y;
    w.blocked = 2;
    w.mv = false;
    return false;
  }
  w.x = wrap(nx);
  w.y = wrap(ny);
  return d <= step + 0.04;
}

/** How far from the middle of a home of each level its walls reach (for a great lodge, its palisade). */
export const HOME_GIRTH = [0.36, 0.46, 0.54, 0.76, 0.88, 1.05, 1.92];
/** The round of ground a building takes up: its middle, and how far out its walls reach. */
export const girthOf = (b: Home | Struct): [number, number, number] =>
  b.kind === 'home' ? [b.x + 0.5, b.y + 0.5, HOME_GIRTH[b.lv]!] : [centreX(b), centreY(b), sizeOf(b) / 2 + 0.12];
/** Which way a building's front faces, turned round from south. Until somebody turns it, a Hearth or a Shrine looks towards where a player first looks from. */
export const wayOf = (s: Struct): number => s.turn ?? (s.k === 'hearth' || s.k === 'shrine' || STRUCTS[s.k].small || STRUCTS[s.k].side ? 0.7 : ((hash2(s.id, 3) % 4) * Math.PI) / 2);
/** Which way a home's door faces, as a step on the map (the renderer turns the model to match). */
export const doorOf = (b: Home): [number, number] => b.turn !== undefined ? [Math.sin(b.turn), Math.cos(b.turn)] : ([[0, 1], [1, 0], [0, -1], [-1, 0]] as const)[hash2(b.id, 3) % 4]!.slice() as [number, number];
/** Where people step out of a home. */
export const doorstep = (b: Home): [number, number] => {
  const [dx, dy] = doorOf(b), r = HOME_GIRTH[b.lv]! + 0.12;
  return [wrap(b.x + 0.5 + dx * r), wrap(b.y + 0.5 + dy * r)];
};

/** How far out people pass a boulder, and the trunk of a tree. */
const ROCK_GIRTH = 0.44, TRUNK_GIRTH = 0.17;

/** Step round a building, boulder or tree that is in the way instead of through its walls (unless they're going inside). */
export function roundabout(c: Ctx, w: Vill, nx: number, ny: number, step: number): [number, number] {
  const X = Math.floor(nx), Y = Math.floor(ny);
  let hit: Home | Struct | null = null, cx = 0, cy = 0, r = 0;
  for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
    const b = c.bmap[idx(X + i, Y + j)];
    if (!b || b === hit) continue;
    const [bx, by, R] = girthOf(b);
    if (tdist(nx, ny, bx, by) >= R || tdist(w.tx, w.ty, bx, by) < R) continue;
    if (hit) return [nx, ny]; // squeezed between two: slip through
    [hit, cx, cy, r] = [b, bx, by, R];
  }
  // boulders too, and the trunks of trees
  for (let j = -1; !hit && j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const t = idx(X + i, Y + j), R = c.S.rock[t] ? ROCK_GIRTH : c.S.tree[t] ? TRUNK_GIRTH : 0, bx = X + i + 0.5, by = Y + j + 0.5;
    if (c.S.rock[t] && tdist(w.tx, w.ty, bx, by) < R) { // nobody is going to stand inside a boulder: beside it will do
      const a = Math.atan2(wd(by, w.y), wd(bx, w.x));
      w.tx = wrap(bx + Math.cos(a) * (R + 0.06));
      w.ty = wrap(by + Math.sin(a) * (R + 0.06));
    }
    if (R && tdist(nx, ny, bx, by) < R && tdist(w.tx, w.ty, bx, by) >= R + 0.05) [r, cx, cy] = [R, bx, by];
  }
  if (!r) return [nx, ny];
  const d = tdist(w.x, w.y, cx, cy), a = Math.atan2(wd(cy, w.y), wd(cx, w.x)), to = Math.atan2(wd(cy, w.ty), wd(cx, w.tx));
  const side = Math.sin(to - a) < 0 ? -1 : 1, rr = Math.min(r, Math.max(d, 0.1) + step), a2 = a + (side * step) / rr;
  return [cx + Math.cos(a2) * rr, cy + Math.sin(a2) * rr];
}

// ---------------------------------------------------------------- villager behaviour

function planSettler(c: Ctx, w: Vill, cx: number, cy: number): void {
  const S = c.S;
  w.goal = null;
  if (w.st === 'work') w.st = '';
  const kins = kinHome(c, w);
  if (kins) {
    // no room for them yet: they stay close by, and the grown-ups lend a hand
    w.think = 2 + c.rng.next() * 3;
    [w.tx, w.ty] = workside(kins, c.rng.next() * 6.3);
    if (!isChild(S, w) && kins.up > 0) w.carry = c.rng.int(2);
    return;
  }
  if (w.blocked > 0) {
    w.blocked--;
    wander(c, w);
    return;
  }
  const RH = w.tribe === 1 ? rivalHearth(S) : null;
  // children go with their parents, and one of a couple with the other
  const kid = isChild(S, w), lead = kid ? [c.who.get(w.ma), c.who.get(w.pa)].find((o) => o && o.home === null && !isChild(S, o)) : c.who.get(w.mate);
  if (lead && lead.type === 'settler' && lead.tribe === w.tribe && (kid || lead.id < w.id) && tdist(lead.x, lead.y, w.x, w.y) < 30) {
    w.think = 0.5;
    const a = w.id * 2.4;
    w.tx = wrap(lead.x + Math.cos(a) * 0.5);
    w.ty = wrap(lead.y + Math.sin(a) * 0.5);
    return;
  }
  if (kid) return wander(c, w, 3);
  if (RH && tdist(RH.x, RH.y, w.x, w.y) > BALANCE.rivalRange - 2) {
    // wandered off: head home to the Red village
    w.tx = wrap(RH.x + 0.5 + (c.rng.next() - 0.5) * 6);
    w.ty = wrap(RH.y + 0.5 + (c.rng.next() - 0.5) * 6);
    return;
  }
  if (S.totem && w.tribe === 0) {
    const [tx, ty] = S.totem;
    if (tdist(tx, ty, w.x, w.y) > 6) {
      const g = findSpot(c, tx, ty, 5, w);
      if (g) {
        w.goal = g;
        w.tx = g[0] + 0.5;
        w.ty = g[1] + 0.5;
      } else {
        w.tx = wrap(tx + (c.rng.next() - 0.5) * 3);
        w.ty = wrap(ty + (c.rng.next() - 0.5) * 3);
      }
      return;
    }
  }
  // a house standing empty not too far off is better than starting again with a tent
  let bare: Home | null = null, near: number = BALANCE.build.moveTo;
  if (w.tribe === 0) for (const b of S.homes) if (!b.pop && b.tribe === 0) {
    const d = tdist(b.x + 0.5, b.y + 0.5, w.x, w.y) + (b.id * 7 + w.id * 13) % 5;
    if (d < near) [near, bare] = [d, b];
  }
  const g: [number, number] | null = bare ? [bare.x, bare.y] : findSpot(c, cx, cy, 7, w);
  if (g) {
    w.goal = g;
    w.tx = g[0] + 0.5;
    w.ty = g[1] + 0.5;
  } else if (w.tribe === 0 && S.hands === 'you' && hearth(S)) {
    // they wait by the fire until you give them somewhere to live
    const H = hearth(S)!, a = w.id * 2.39996 + S.t * 0.004, r = sizeOf(H) / 2 + 1.5 + (w.id % 5) * 0.32;
    [w.tx, w.ty] = [wrap(centreX(H) + Math.cos(a) * r), wrap(centreY(H) + Math.sin(a) * r)];
    w.think = 5 + c.rng.next() * 4;
  } else wander(c, w);
}

/** They pitch a tent of their own at (x, y). Their family move in as soon as it has grown enough to hold them. */
function found(c: Ctx, w: Vill, x: number, y: number): void {
  moveIn(c, w, newHome(c, x, y, 0, w.tribe));
  recheck(c);
}

/** The home of a partner or parent close by that has no room for them yet, but is going to. */
function kinHome(c: Ctx, w: Vill): Home | undefined {
  for (const id of isChild(c.S, w) ? [w.ma, w.pa] : [w.mate]) {
    const o = id ? c.who.get(id) : undefined, b = o && homeById(c.S, o.home);
    if (b && b.tribe === w.tribe && canGrow(b) && tdist(b.x + 0.5, b.y + 0.5, w.x, w.y) < 30) return b;
  }
  return undefined;
}

/** Someone with a trade and no roof puts one up near where they are, after work. */
export function foundNear(c: Ctx, w: Vill, r: number): void {
  const g = findSpot(c, Math.floor(w.x), Math.floor(w.y), r, w);
  if (g && !c.bmap[idx(...g)] && canSettle(c, ...g)) found(c, w, ...g);
}

/** Someone with nowhere to live looks for land, or for a house with room. */
function stepSettler(c: Ctx, w: Vill, dt: number, cx: number, cy: number): void {
  if (w.goal && cx === w.goal[0] && cy === w.goal[1] && tdist(w.x, w.y, cx + 0.5, cy + 0.5) < 0.25) {
    const [gx, gy] = w.goal;
    w.goal = null;
    w.think = 0;
    const b = c.bmap[idx(gx, gy)];
    if (b && b.kind === 'home' && b.tribe === w.tribe && b.pop + 1 <= BMAX[b.lv]!) {
      return moveIn(c, w, b);
    }
    if (canSettle(c, gx, gy) && (w.tribe === 1 || c.S.hands !== 'you')) return found(c, w, gx, gy);
  }
  if ((w.think -= dt) <= 0) {
    w.think = 1.2 + c.rng.next() * 1.5;
    planSettler(c, w, cx, cy);
  }
  if (moveTo(c, w, dt, 1.1, false) && !w.goal && w.think > 0.3) {
    const b = isChild(c.S, w) ? undefined : kinHome(c, w);
    w.carry = 0;
    if (b && b.up > 0) {
      w.mv = false;
      w.st = 'work';
      faceHome(w, b);
    }
  }
}

/** A clear place to stand round a tribe's Hearth: in a ring for dancing (by id), or anywhere near the fire. */
export function fireside(c: Ctx, w: Vill, ring: boolean): [number, number] | null {
  const S = c.S, H = w.tribe === 1 ? rivalHearth(S) : hearth(S);
  if (!H) return null;
  const front = Math.PI / 2 - wayOf(H), room = w.tribe === 1 ? 1 : roomByFire(S.nature);
  for (let i = 0; i < 8; i++) {
    // dancers go all the way round; those who come to sit keep to the side where the fire shows
    const a = ring ? (w.id + i * 0.37) * 2.39996 : front + (c.rng.next() - 0.5) * 4, r = room * (sizeOf(H) / 2 + (ring ? 0.7 + (w.id % 3) * 0.6 : 0.5 + c.rng.next() * (1.1 + Math.min(1.4, S.popNow / 700))));
    const x = wrap(centreX(H) + Math.cos(a) * r), y = wrap(centreY(H) + Math.sin(a) * r), X = Math.floor(x), Y = Math.floor(y);
    if (w.tribe === 0 && storeSpots(S).some((s) => tdist(s.x, s.y, x, y) < 0.7)) continue; // not in the grain
    if (!isWater(S, X, Y) && !c.bmap[idx(X, Y)] && !S.tree[idx(X, Y)] && !S.rock[idx(X, Y)]) return [x, y];
  }
  return null;
}

/** Whether this festival a household goes to the fire, or dances outside its own door because the ring is full. */
const toFire = (S: State, b: Home): boolean => {
  const all = b.tribe === 1 ? BALANCE.rivalMax : S.popNow;
  return all <= BALANCE.festFire || (hash2(b.id, 77) % 1000) / 1000 < BALANCE.festFire / all;
};

/** A place to kneel before a Shrine of theirs near (x, y), in rows facing its front. */
function altarside(c: Ctx, w: Vill, x: number, y: number): [number, number] | null {
  const S = c.S;
  let best: Struct | null = null, bd: number = BALANCE.visitRange;
  for (const s of S.structs) {
    if (s.k !== 'shrine' || s.tribe !== w.tribe || s.prog < 1) continue;
    const d = tdist(centreX(s), centreY(s), x, y);
    if (d < bd) {
      bd = d;
      best = s;
    }
  }
  if (!best) return null;
  for (let i = 0; i < 6; i++) {
    const a = Math.PI / 2 - wayOf(best) + (c.rng.next() - 0.5) * 2.6, r = sizeOf(best) / 2 + 0.55 + c.rng.int(3) * 0.5, px = wrap(centreX(best) + Math.cos(a) * r), py = wrap(centreY(best) + Math.sin(a) * r), X = Math.floor(px), Y = Math.floor(py);
    if (!isWater(S, X, Y) && !c.bmap[idx(X, Y)] && !S.tree[idx(X, Y)] && !S.rock[idx(X, Y)]) return [px, py];
  }
  return null;
}

/** How far a villager's home is from their Hearth. */
function hearthFar(S: State, w: Vill, b: Home): number {
  const H = w.tribe === 1 ? rivalHearth(S) : hearth(S);
  return H ? tdist(centreX(H), centreY(H), b.x + 0.5, b.y + 0.5) : 1e9;
}

/** It's getting dark: home to bed. */
function toBed(c: Ctx, w: Vill, b: Home, dt: number, sp: number): void {
  w.spot = null;
  w.st = '';
  [w.tx, w.ty] = doorstep(b);
  if (moveTo(c, w, dt, sp, false)) {
    w.mv = false;
    w.in = true;
  }
}

/** A nursery of theirs with children's games near a home. */
function playground(c: Ctx, w: Vill, b: Home): [number, number] | null {
  for (const s of c.S.structs)
    if (s.k === 'nursery' && s.tribe === w.tribe && s.prog >= 1 && tdist(centreX(s), centreY(s), b.x + 0.5, b.y + 0.5) < BALANCE.visitRange) {
      const a = c.rng.next() * 6.3, r = 0.5 + c.rng.next() * 1.2;
      return [wrap(centreX(s) + Math.cos(a) * r), wrap(centreY(s) + Math.sin(a) * r)];
    }
  return null;
}

/** The last walk of the very old: to where their people are laid to rest (or to the Hearth, if they are to begin again). */
function stepEnd(c: Ctx, w: Vill, dt: number): void {
  const b = homeById(c.S, w.home);
  if (w.in && b) stepOut(w, b);
  if (!w.spot) {
    w.spot = (RULES.death ? (byTheSea(c, w) ?? restingPlace(c, w)) : fireside(c, w, false)) ?? [w.x, w.y];
    w.st = '';
  }
  [w.tx, w.ty] = w.spot;
  if (moveTo(c, w, dt, 0.8, false)) {
    w.mv = false;
    w.st = 'pray';
    if (w.end > BALANCE.farewell) w.end = BALANCE.farewell;
  }
}

/**
 * People off work potter about near home and sometimes sit. By day they also go to the Hearth or a
 * Shrine for a while, some of them to pray, and to every festival. Children run instead of walking,
 * play at the Nursery, and are often after the pet.
 */
/** A grown-up with both hands free, and young enough for it. */
const canBuild = (S: State, v: Vill): boolean => !v.arms && !isChild(S, v) && years(S, v) < 60;

function stepRes(c: Ctx, w: Vill, dt: number, night: number): void {
  const S = c.S, R = c.rng, b = homeById(S, w.home);
  if (!b) {
    w.home = null;
    w.type = 'settler';
    return;
  }
  const fest = w.tribe === 1 ? (S.rival?.fest ?? 0) : S.fest, kid = isChild(S, w), old = years(S, w) >= 60;
  if (night > 0.35 && fest <= 0) return toBed(c, w, b, dt, kid ? 1.15 : 0.9);
  if (fest > 3 && (!w.spot || w.spotT < fest - 1) && hearthFar(S, w, b) < BALANCE.festRange) {
    // drop everything, there's dancing
    const at = toFire(S, b) ? fireside(c, w, true) : workside(b, w.id * 2.39996);
    if (at) {
      w.spot = at;
      w.spotT = fest;
      w.goal = null;
      w.st = '';
      [w.tx, w.ty] = at;
    }
  }
  if (w.spot) {
    // out visiting: until they've had enough or the dancing ends
    w.spotT -= dt;
    if (w.spotT <= 0) {
      w.spot = null;
      w.t = 0;
      w.rush = 0;
      w.goal = null;
      [w.tx, w.ty] = doorstep(b);
      w.st = '';
    }
  }
  const want = fest <= 0 && !w.rush && w.grief <= 0 && hungry(S, w, b), pile = want || w.st === 'beg' ? storeSpots(S).find((s) => s.k === 'food') : undefined;
  if (w.st === 'beg' && !want) {
    // fed, or dancing: the baskets go away
    w.st = '';
    if (w.spot && fest <= 0) w.spotT = 0.5;
  }
  if (fest <= 0) drawn(c, w, b);
  if (moveTo(c, w, dt, w.rush ? 1.7 : w.spot && fest > 0 ? 1.2 : kid ? 1.15 : old ? 0.55 : 0.7, false)) {
    w.mv = false;
    if (w.goal && !w.spot) {
      // at work on a bigger house: a few strokes here, then something else
      w.goal = null;
      w.carry = 0;
      if (b.up > 0) {
        w.st = 'work';
        w.t = 5 + R.next() * 7;
        faceHome(w, b);
        return;
      }
    }
    if (fest > 0 && w.spot && !toFire(S, b)) faceHome(w, b);
    if (w.rush) w.spotT = Math.min(w.spotT, 5); // a hug and a word, then home
    if (w.grief > 0 && w.spot) return void (w.st = 'mourn');
    if (want && w.spot && pile && tdist(w.spot[0], w.spot[1], pile.x, pile.y) < 3) {
      w.face = Math.atan2(wd(w.y, pile.y), wd(w.x, pile.x));
      return void (w.st = 'beg');
    }
    if (w.spot && (w.st === 'pray' || (!kid && fest <= 0 && bathe(S, w)))) return; // lost in prayer, or deep in warm water, until it's time to go
    if ((w.t -= dt) <= 0) {
      w.t = kid ? 0.4 + R.next() * 2.2 : 2 + R.next() * 4;
      w.st = R.next() < (kid ? 0.12 : 0.3) && fest <= 0 ? 'sit' : '';
      if (w.spot) {
        // at the fire some pray, at an altar everyone does
        if (!kid && !w.rush && fest <= 0 && (w.goal || (R.next() < 0.35 && !nearest(S, w.x, w.y, 1.6, 'well')))) {
          w.st = 'pray';
          w.goal = null;
          const at = nearStruct(S, w.x, w.y, 3.5, w.tribe);
          if (at) w.face = Math.atan2(wd(w.y, centreY(at)), wd(w.x, centreX(at)));
        }
        return;
      }
      if (want && night < 0.3 && R.next() < 0.7) {
        // an empty basket: to the food pile if there is room to wait there, or in front of their own door
        const at = hearthFar(S, w, b) < BALANCE.visitRange && R.next() < 0.5 ? byStore(c, w) : null;
        if (at) {
          w.spot = at;
          w.spotT = hearthFar(S, w, b) / 0.6 + BALANCE.visitSeconds * (1 + R.next() * 2);
          w.st = '';
          [w.tx, w.ty] = at;
        } else {
          w.st = 'beg';
          w.t = 6 + R.next() * 8;
        }
        return;
      }
      if (b.up > 0 && canBuild(S, w) && night < 0.3 && R.next() < 0.75) {
        w.st = '';
        w.goal = [w.tx, w.ty] = workside(b, R.next() * 6.3);
        w.carry = R.int(2); // with timber on the shoulder, every other time
        return;
      }
      const play = kid && night < 0.2 && R.next() < 0.5 ? playground(c, w, b) : null;
      if (play) {
        w.spot = play;
        w.spotT = 8 + R.next() * 14;
        [w.tx, w.ty] = play;
        return;
      }
      const pool = !kid && night < 0.2 && R.next() < BALANCE.comfort.baths.visit ? poolside(c, b.x + 0.5, b.y + 0.5) : null, well = !pool && night < 0.2 && R.next() < BALANCE.visitChance ? wellside(c, b.x + 0.5, b.y + 0.5) : null, out = pool ?? well;
      if (out) {
        w.spot = out;
        w.spotT = tdist(out[0], out[1], w.x, w.y) / 0.6 + BALANCE.visitSeconds * (pool ? BALANCE.comfort.baths.stay : 1) * (0.8 + R.next());
        [w.tx, w.ty] = out;
        return;
      }
      const altar = !kid && night < 0.2 && R.next() < BALANCE.visitChance ? altarside(c, w, b.x + 0.5, b.y + 0.5) : null;
      if (altar) {
        w.spot = w.goal = altar;
        w.spotT = tdist(altar[0], altar[1], w.x, w.y) / 0.6 + BALANCE.visitSeconds * (0.8 + R.next());
        [w.tx, w.ty] = altar;
        return;
      }
      if (night < 0.2 && R.next() < BALANCE.visitChance * Math.min(1, BALANCE.visitFull / Math.max(1, S.popNow)) && hearthFar(S, w, b) < BALANCE.visitRange) {
        const at = fireside(c, w, false);
        if (at) {
          w.spot = at;
          w.spotT = hearthFar(S, w, b) / 0.7 + BALANCE.visitSeconds * (0.6 + R.next()) * (w.tribe === 1 ? 1 : besideFire(S.nature));
          [w.tx, w.ty] = at;
          return;
        }
      }
      const P = S.pet, chase = kid && !!P && tdist(P.x, P.y, w.x, w.y) < 8 && tdist(P.x, P.y, b.x, b.y) < 10 && R.next() < 0.5;
      // people spend their time in front of the house; children run all round it
      const [ox, oy] = doorOf(b), wall = HOME_GIRTH[b.lv]! + 0.15;
      const a = chase || kid ? R.next() * 6.3 : Math.atan2(oy, ox) + (R.next() - 0.5) * 2.2, r = chase ? 1.3 + R.next() * 0.5 : wall + R.next() * (kid ? 1.9 : 1.1), x = (chase ? P.x : b.x + 0.5) + Math.cos(a) * r, y = (chase ? P.y : b.y + 0.5) + Math.sin(a) * r;
      if (!isWater(S, Math.floor(x), Math.floor(y))) {
        w.tx = wrap(x);
        w.ty = wrap(y);
      }
    }
  } else w.st = '';
  if (w.carry && !w.goal) w.carry = 0;
}

/** Somewhere a forester may plant: bare ground off the roads, out of the fields round a home, and with a way left between the trees. */
function mayPlant(c: Ctx, x: number, y: number): boolean {
  const S = c.S, t = idx(x, y);
  if (isWater(S, x, y) || S.tree[t] || S.rock[t] || c.bmap[t] || c.crops.has(t) || c.net.dist[t]! <= ROAD.verge) return false;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (c.crops.has(idx(x + i, y + j)) || c.bmap[idx(x + i, y + j)]) return false;
  if (countTrees(S, x, y, 1) > 3) return false;
  return !S.homes.some((b) => Math.abs(wd(b.x, x)) <= 2 && Math.abs(wd(b.y, y)) <= 2);
}

function workSpot(c: Ctx, w: Vill, j: Struct): [number, number] {
  const S = c.S, R = c.rng;
  if (w.role === 'fisher') {
    const d = waterSide(S, j), r = sizeOf(j) / 2 - 0.3; // (on the bank: nobody will walk into the sea)
    return [centreX(j) + d[0] * r + (R.next() - 0.5) * 0.3, centreY(j) + d[1] * r + (R.next() - 0.5) * 0.3];
  }
  if (w.role === 'forester') {
    // (a thin wood is let grow back: one planted for each one felled)
    const trees = treesFor(S, j.x, j.y, sizeOf(j));
    if (trees >= 12 || (trees >= 3 && R.next() < 0.5)) {
      const t = findTile(c, centreX(j), centreY(j), FOREST, (x, y) => S.tree[idx(x, y)]! > 0);
      if (t) {
        w.chop = t;
        return [t[0] + 0.5, t[1] + 0.9];
      }
    }
    const p = findTile(c, centreX(j), centreY(j), FOREST, (x, y) => mayPlant(c, x, y));
    if (p) {
      w.plant = p;
      return [p[0] + 0.5, p[1] + 0.9];
    }
  }
  const a = R.next() * 6.3, r = 0.4 + sizeOf(j) / 2;
  return [centreX(j) + Math.cos(a) * r, centreY(j) + Math.sin(a) * r];
}

/** Workers go to their job (or rest by the Hearth at night) and produce while there. */
function stepWorker(c: Ctx, w: Vill, dt: number, night: number): void {
  const S = c.S, R = c.rng, j = structById(S, w.job);
  if (!j) {
    letGo(S, w);
    w.job = w.chop = null;
    w.type = 'settler';
    w.role = 'settler';
    return;
  }
  if (w.sheaf && night > 0.6) return bringIn(c, w, j, dt); // (that goes in before anybody goes to bed)
  const H = hearth(S), own = night > 0.6 ? homeById(S, w.home) : undefined;
  if (own) return toBed(c, w, own, dt, 1);
  if (night > 0.6 && H) {
    if (w.st !== 'rest') {
      const a = R.next() * 6.3;
      w.tx = wrap(centreX(H) + Math.cos(a) * (0.9 + sizeOf(H) / 2));
      w.ty = wrap(centreY(H) + Math.sin(a) * (0.9 + sizeOf(H) / 2));
      w.st = 'rest';
    }
    if (moveTo(c, w, dt, 1, false)) w.mv = false;
    return;
  }
  if (w.st === 'rest') w.st = '';
  if (w.role === 'builder') {
    // (a load is for the site it was fetched for)
    let site: Struct | null = null, bd = 1e9;
    for (const s of S.structs)
      if (s.prog < 1 && s.tribe === w.tribe) {
        const d = w.load && s.id === w.help ? 0 : tdist(s.x, s.y, w.x, w.y);
        if (d < bd && (w.load > 0 || canReach(s) > s.prog + 1e-4 || (S.wood >= 1 && served(S, s)))) {
          bd = d;
          site = s;
        }
      }
    if (site) {
      if (raise(c, w, site, dt, 1, (s) => finish(c, s), (sp) => moveTo(c, w, dt, sp, false))) return;
    } else if (w.load) letGo(S, w);
    // nothing of yours to build: they help whoever is working on a home nearby
    const b = homeAtWork(S, w, BALANCE.visitRange);
    if (b) {
      w.spot = null;
      [w.tx, w.ty] = workside(b, w.id * 2.4);
      if (moveTo(c, w, dt, 1.1, false)) {
        w.mv = false;
        w.st = 'work';
        w.carry = 0;
        faceHome(w, b);
        workOn(c, b, (dt * BALANCE.homeBuilder * willing(S, w) * (1 + Math.max(0, -S.nature) * BALANCE.cheekyBuild)) / BALANCE.homeWork[b.lv]!);
      } else {
        w.st = '';
        w.carry = 1;
      }
      return;
    }
    w.carry = 0;
  }
  if (j.prog < 1 && w.role !== 'builder') {
    if (!w.spot) {
      const a = R.next() * 6.3;
      w.spot = [centreX(j) + Math.cos(a) * (0.7 + sizeOf(j) / 2), centreY(j) + Math.sin(a) * (0.7 + sizeOf(j) / 2)];
    }
    w.tx = wrap(w.spot[0]);
    w.ty = wrap(w.spot[1]);
    if (moveTo(c, w, dt, 1, false)) w.mv = false;
    w.st = '';
    return;
  }
  if (w.role === 'farmer') return stepFarmer(c, w, j, dt);
  if (!w.spot || (w.spotT -= dt) <= 0) {
    w.chop = null;
    w.plant = null;
    w.spot = workSpot(c, w, j);
    w.spotT = 7 + R.next() * 5;
    w.st = '';
  }
  w.tx = wrap(w.spot[0]);
  w.ty = wrap(w.spot[1]);
  if (!moveTo(c, w, dt, 1, false)) {
    w.st = '';
    return;
  }
  w.mv = false;
  w.st = 'work';
  const will = willing(S, w);
  if (w.role === 'fisher') S.food += dt * BALANCE.fisherFood * (season(S.t) === 3 ? 0.7 : 1) * will;
  else if (w.role === 'priest') gainPower(S, dt * BALANCE.priestFaith * (0.5 + w.bel / 100) * will);
  else if (w.role === 'forester') {
    w.t += dt * will;
    if (w.t > 6) {
      w.t = 0;
      if (w.chop && S.tree[idx(...w.chop)]) {
        S.tree[idx(...w.chop)] = 0;
        S.wood += 3;
        S.stat.woodIn += 3;
        spark(c, w.chop[0] + 0.5, w.chop[1] + 0.5, 'leaf', 5);
        c.emit({ k: 'flora', tiles: [idx(...w.chop)] });
      } else if (w.plant && !S.tree[idx(...w.plant)] && !c.bmap[idx(...w.plant)] && c.net.dist[idx(...w.plant)]! > ROAD.verge) {
        S.tree[idx(...w.plant)] = 1 + R.int(3);
        c.emit({ k: 'flora', tiles: [idx(...w.plant)] });
      }
      w.spotT = 0;
    }
  } else if (w.role === 'builder') {
    w.st = '';
    if (!w.mv && R.next() < dt * 0.3 && H) {
      const a = R.next() * 6.3;
      w.spot = [centreX(H) + Math.cos(a) * (0.8 + sizeOf(H) / 2), centreY(H) + Math.sin(a) * (0.8 + sizeOf(H) / 2)];
    }
  }
}

export function finish(c: Ctx, s: Struct): void {
  if (s.tribe !== 0) return; // the Red tribe's buildings finish quietly
  toast(c, STRUCTS[s.k].name + ' is built');
  c.emit({ k: 'built', what: s.k });
  sfx(c, 'build');
  if (s.k === 'farm') calcCrops(c);
  if (s.k === 'well' || s.k === 'baths') nudgeNature(c.S, s.k, 1);
  else if (s.k === 'spike' || s.k === 'pit') nudgeNature(c.S, s.k, -1);
}

/** Someone with nothing pressing to do stops as their god's hand comes near, and turns to it. True while they do. */
function greet(c: Ctx, v: Vill, dt: number): boolean {
  const B = BALANCE.hail, at = c.handGround;
  if (v.hail < 0) v.hail = Math.min(0, v.hail + dt);
  if (v.hail > 0) {
    if ((v.hail -= dt) <= 0) v.hail = -(knownOf(c.S, v.id) ? BALANCE.known.every : B.every);
    v.mv = false;
    if (at) v.face = Math.atan2(wd(v.y, at[1]), wd(v.x, at[0]));
    return true;
  }
  if (!at || v.hail < 0 || v.type === 'worker' || v.st === 'pray' || v.st === 'work' || v.grief > 0 || v.rush || v.carry || v.love > 0 || c.S.fest > 0) return false;
  const d = tdist(v.x, v.y, at[0], at[1]);
  // the Red tribe's own stop to shake a fist at you, or to wave, once they have made up their minds about you
  if (v.tribe !== 0) {
    if (v.trip || d > B.near + 0.6 || feels(c.S) === 'wary' || envious(c.S)) return false;
    v.hail = B.seconds * 1.6;
    return true;
  }
  // (those you know by name greet you from further off, whatever they think of you)
  if (d > BALANCE.known.near || ((d > B.near || Math.abs(feeling(v)) < 0.12) && !knownOf(c.S, v.id))) return false;
  v.hail = feeling(v) < 0 ? B.bow : B.seconds;
  return true;
}

/** Those who love you gather round your hand as it rests near their home, and those who fear you keep well back from it. */
function drawn(c: Ctx, w: Vill, b: Home): boolean {
  const at = c.handGround, own = at ? feeling(w) : 0, f = own > -0.25 && own < 0.3 && at && hungry(c.S, w, b) ? 0.3 : own;
  if (Math.abs(f) < 0.25 || w.tribe !== 0 || w.spot || w.goal || tdist(b.x + 0.5, b.y + 0.5, at![0], at![1]) > 7) return false;
  const d = tdist(w.x, w.y, at![0], at![1]), r = f > 0 ? 0.95 + (hash2(w.id, 51) % 100) / 70 : 3.2 + (hash2(w.id, 51) % 100) / 80;
  // (the fearful don't dare stay away either: they come as near as they must)
  if (f > 0 ? d < r : d > r + (hash2(w.id, 52) % 3 ? 3 : 0)) return false;
  const a = d < 0.05 ? w.id : Math.atan2(wd(at![1], w.y), wd(at![0], w.x));
  w.tx = wrap(at![0] + Math.cos(a) * r);
  w.ty = wrap(at![1] + Math.sin(a) * r);
  if (w.st === 'sit') w.st = '';
  return true;
}

/** How hard someone works: harder for a while after they were healed, saw lightning or have been in the Pit, and as long as a Spike stands by their work. */
export const willing = (S: State, v: Vill): number => (v.spur > S.t || (v.goad ?? 0) > S.t ? BALANCE.miracles.will : 1);

/** One villager step. */
export function stepV(c: Ctx, v: Vill, dt: number, night: number): void {
  v.px = v.x;
  v.py = v.y;
  if (v.love > 0) v.love -= dt;
  if (v.grief > 0) v.grief -= dt;
  if (v.end > 0) {
    if ((v.end -= dt) <= 0) return RULES.death ? passAway(c, v) : reborn(c, v);
    if (v.dizzy <= 0 && !isWater(c.S, Math.floor(v.x), Math.floor(v.y))) return stepEnd(c, v, dt);
  }
  if (v.in) {
    v.mv = false;
    // off to work in the morning
    if (v.type === 'worker' && night < 0.3) {
      const b = homeById(c.S, v.home);
      if (b) stepOut(v, b);
      else v.in = false;
    }
    return;
  }
  if (v.wave > 0) v.wave -= dt;
  if (c.hand.move && underPalm(c, v, dt)) return;
  if (v.dizzy > 0) {
    v.dizzy -= dt;
    v.mv = false;
    return;
  }
  if (v.trip && !v.herd && stepTrip(c, v, dt)) return;
  const cx = Math.floor(v.x), cy = Math.floor(v.y);
  if (isWater(c.S, cx, cy)) {
    if ((v.think -= dt) <= 0) {
      v.think = 1.5;
      swimPlan(c, v);
    }
    moveTo(c, v, dt, 0.5, true);
    return;
  }
  if (v.herd) return stepHerd(c, v, dt);
  if (v.wish && stepAsker(c, v, dt)) return;
  if (v.call) return stepCall(c, v, dt);
  if (v.vigil) return stepVigil(c, v, dt);
  if (v.help) {
    const s = structById(c.S, v.help);
    if (s && s.prog < 1 && (night < 0.4 || v.load) && raise(c, v, s, dt, BALANCE.build.helper, (o) => finish(c, o), (sp) => moveTo(c, v, dt, sp, false))) return;
    letGo(c.S, v);
    v.st = '';
  }
  if (!c.hand.palm && greet(c, v, dt)) return; // (nobody stops to bow to a hand that is sweeping them along)
  if (v.type === 'settler') stepSettler(c, v, dt, cx, cy);
  else if (v.type === 'resident') stepRes(c, v, dt, night);
  else stepWorker(c, v, dt, night);
}

/** How many of a home's people are out at once by day. */
const OUT = [1, 2, 3, 3, 4, 5, 6];
/** By day some of each household are out of doors, by turns. Babies stay in, or in their mother's arms. */
export function goOut(c: Ctx, night: number): void {
  const S = c.S, at = new Map<number, Vill[]>();
  for (const v of S.vills) if (v.type === 'resident' && v.home !== null && !v.end && (!v.in || years(S, v) >= TODDLER)) {
    const l = at.get(v.home);
    if (l) l.push(v);
    else at.set(v.home, [v]);
  }
  for (const b of S.homes) {
    // a festival empties the houses near the fire, whatever the hour
    const fest = b.tribe === 1 ? (S.rival?.fest ?? 0) : S.fest, H = fest > 3 ? (b.tribe === 1 ? rivalHearth(S) : hearth(S)) : null, party = !!H && tdist(H.x, H.y, b.x, b.y) < BALANCE.festRange;
    const folk = at.get(b.id) ?? [], home = folk.filter((v) => v.in), have = folk.length - home.length;
    // while they are building, whoever can lift a hammer comes out first
    const hands = b.up > 0 && night <= 0.3 ? home.filter((v) => canBuild(S, v)) : [], out = hands.length ? hands : home;
    const want = party ? Math.min(8, folk.length) : night > 0.35 ? 0 : Math.min(OUT[b.lv]! + (hands.length ? 1 : 0), folk.length, hands.length ? 9 : Math.ceil(folk.length * 0.6));
    if (have < want && home.length) {
      const v = out[c.rng.int(out.length)]!;
      stepOut(v, b);
      v.t = c.rng.next() * 2;
    } else if (night <= 0.35 && !party && home.length && (have > want || c.rng.next() < 0.06)) {
      // someone by the door goes in, and before long somebody else comes out
      const v = folk.find((o) => !o.in && !o.trip && !o.spot && !o.vigil && !o.wish && o.hail <= 0 && o.dizzy <= 0 && tdist(o.x, o.y, b.x + 0.5, b.y + 0.5) < HOME_GIRTH[b.lv]! + 0.4);
      if (v) v.in = true;
    }
  }
}

/** Our population: every one of our people, indoors or out (held and flying too). */
export function popCount(S: State): number {
  return tribePop(S, 0);
}

/** How many of a tribe are under 48, and so may still have children or have them yet to come. */
export function youngOf(S: State, t: Tribe): number {
  let n = 0;
  for (const v of S.vills) if (v.tribe === t && years(S, v) < 48) n++;
  return n;
}

/** A tribe's population. Villagers in the hand or in the air count for the tribe they belong to. */
export function tribePop(S: State, t: Tribe): number {
  let p = 0;
  for (const v of S.vills) if (v.tribe === t) p++;
  for (const v of aloft(S)) if (v.tribe === t) p++;
  return p;
}

// ---------------------------------------------------------------- building

/**
 * Can a new building go here? Its 2×2 footprint (anchored at x, y) needs good footing, no
 * trees, rocks or crops, and no other building on or right next to it.
 */
export function validSite(c: Ctx, k: StructKind, x: number, y: number, sz = sizeFor(k)): boolean {
  const S = c.S, road = roadAt(c.net, x + sz / 2, y + sz / 2);
  if (road && road.d < sz / 2 + 0.12 + ROAD.room) return false;
  if (UNIQUE.includes(k) && S.structs.some((s) => s.k === k && s.tribe === 0)) return false;
  if (!footingOk(S, k, x, y, sz)) return false;
  for (const [tx, ty] of footprintAt(x, y, sz)) {
    const t = idx(tx, ty);
    if (S.tree[t] || S.rock[t] || c.crops.has(t)) return false;
  }
  for (let dy = -1; dy <= sz; dy++) for (let dx = -1; dx <= sz; dx++) if (c.bmap[idx(x + dx, y + dy)]) return false;
  return true;
}

export function placeStruct(c: Ctx, k: StructKind, x: number, y: number, prog: number, tribe: Tribe = 0, sz = sizeFor(k)): Struct {
  const S = c.S, s: Struct = { kind: 'struct', id: S.uid++, k, x: wrap(x), y: wrap(y), prog, fert: 0, tribe, sz, ...(tribe === 1 && { clay: true as const }) };
  S.structs.push(s);
  for (const [tx, ty] of footprint(s)) {
    c.bmap[idx(tx, ty)] = s;
    S.tree[idx(tx, ty)] = S.flower[idx(tx, ty)] = 0;
  }
  return s;
}

// ---------------------------------------------------------------- the hand

export function nearStruct(S: State, x: number, y: number, r: number, tribe?: Tribe): Struct | null {
  let best: Struct | null = null, bd = r;
  for (const s of S.structs) {
    if (tribe !== undefined && s.tribe !== tribe) continue;
    // measured from the building's edge, so a drop anywhere on a big building counts
    const d = tdist(centreX(s), centreY(s), x, y) - (sizeOf(s) - 1) * 0.75;
    if (d < bd) {
      bd = d;
      best = s;
    }
  }
  return best;
}

/** Off the ground, and whatever they were doing forgotten. */
export function lift(S: State, v: Vill): void {
  letGo(S, v);
  if (v.trip) spill({ S }, v);
  S.vills.splice(S.vills.indexOf(v), 1);
  v.goal = v.spot = v.chop = null;
  v.st = '';
  v.in = false;
  v.dizzy = 0;
  delete v.herd;
  delete v.call;
  delete v.vigil;
  // (a lift in the hand is a comfort to the very old, but it doesn't add to their days)
  if (!v.end) v.grief = 0;
}

/** Pick up a villager. Their home stays their home. */
export function grabVillager(c: Ctx, v: Vill): boolean {
  const S = c.S;
  if (!S.vills.includes(v) || S.held) return false;
  if (v.tribe === 1 && !inInfluence(S, v.x, v.y)) {
    toast(c, 'Red villagers can only be picked up inside your land. Build homes closer to them');
    sfx(c, 'no');
    return false;
  }
  if (v.trip) spill(c, v);
  lift(S, v);
  S.held = { k: 'v', v };
  spoil(c, v, 'held');
  sfx(c, 'grab');
  voice(c, v.tribe === 1 ? 'red_pickup' : 'pickup', v.x, v.y, v.id);
  return true;
}

export function grabFlora(c: Ctx, x: number, y: number, what: 'tree' | 'rock', kind = 0): boolean {
  const S = c.S, t = idx(x, y);
  if (S.held) return false;
  if (what === 'tree' && S.tree[t]) {
    S.held = { k: 'tree', tree: kind || S.tree[t]!, at: t };
    S.tree[t] = 0;
  } else if (what === 'rock' && S.rock[t]) {
    S.held = { k: 'rock', rock: S.rock[t]!, at: t };
    S.rock[t] = 0;
  } else return false;
  c.emit({ k: 'flora', tiles: [t] });
  sfx(c, what === 'tree' ? 'uproot' : 'grab');
  return true;
}

/** Where the store's piles stand, beside our Hearth. */
export function storeSpots(S: State): { k: 'food' | 'wood'; x: number; y: number }[] {
  const H = S.structs.find((s) => s.k === 'hearth' && s.tribe === 0);
  if (!H) return [];
  const d = sizeOf(H) / 2 + 0.72;
  return [{ k: 'wood', x: wrap(centreX(H) - d), y: wrap(centreY(H) + d * 0.6) }, { k: 'food', x: wrap(centreX(H) + d), y: wrap(centreY(H) + d * 0.6) }];
}

/** Something heavy thrown down among them makes folk jump (nobody is ever hurt). */
export function startle(c: Ctx, x: number, y: number, r: number): void {
  let n = 0;
  for (const v of c.S.vills) {
    if (v.in || v.dizzy > 0 || tdist(v.x, v.y, x, y) > r) continue;
    v.dizzy = 0.5;
    v.st = '';
    if (n++ < 4) spark(c, v.x, v.y, 'bang', 1);
  }
  if (n) {
    nudgeNature(c.S, 'fright', -1, 0.4);
    c.S.scare = Math.min(1, c.S.scare + BALANCE.scareBoulder);
    mark(c, x, y, 2.2, -1);
    awe(c, 'fright', x, y, r + 5, BALANCE.awe.fright, -1);
    voice(c, 'splash', x, y, 0);
  }
}

/** The hand scoops an armful from the store. */
export function scoop(c: Ctx, k: 'food' | 'wood'): boolean {
  const S = c.S, n = Math.min(BALANCE.scoop, Math.floor(S[k]));
  if (S.held) return false;
  if (n < 5) {
    toast(c, `Not enough ${k} in the store to pick up`);
    sfx(c, 'no');
    return false;
  }
  S[k] -= n;
  S.held = { k, n };
  sfx(c, 'grab');
  return true;
}

/** Wood put down on one of our building sites, or on a home that could be bigger, goes straight into the walls. */
function feedSite(c: Ctx, x: number, y: number, wood: number): boolean {
  let best: Struct | null = null, bd = 1.8;
  for (const s of c.S.structs) {
    if (s.prog >= 1 || s.tribe !== 0) continue;
    const d = tdist(centreX(s), centreY(s), x, y) - (sizeOf(s) - 1) * 0.75;
    if (d < bd) {
      bd = d;
      best = s;
    }
  }
  if (!best) return feedHome(c, x, y, wood);
  // only what it still needs goes in: the rest is carried to the store
  const used = Math.min(wood, (1 - best.prog) / BALANCE.woodBuild);
  c.S.wood += wood - used;
  if (best.got !== undefined) best.got = Math.min(STRUCTS[best.k].wood, best.got + used);
  best.prog = best.prog + used * BALANCE.woodBuild > 0.999 ? 1 : best.prog + used * BALANCE.woodBuild;
  spark(c, centreX(best), centreY(best), 'puff', 6);
  spark(c, centreX(best), centreY(best), 'spark', 6);
  if (best.prog >= 1) {
    delete best.got;
    delete c.S.hinted['w' + best.id];
    finish(c, best);
  } else toast(c, `The wood goes into the ${STRUCTS[best.k].name}: ${Math.floor(best.prog * 100)}% built`);
  awe(c, 'site', x, y, 7, BALANCE.awe.site);
  sfx(c, 'settle');
  marvel(c, x, y, 4);
  return true;
}

function feedHome(c: Ctx, x: number, y: number, wood: number): boolean {
  const S = c.S;
  let b: Home | null = null, bd = 1.2;
  for (const h of S.homes) {
    const d = h.tribe === 0 && canGrow(h) ? tdist(h.x + 0.5, h.y + 0.5, x, y) - HOME_GIRTH[h.lv]! * 0.5 : 9;
    if (d < bd) [b, bd] = [h, d];
  }
  if (!b) return false;
  const lv = b.lv, name = BN[lv + 1]!.toLowerCase();
  spark(c, b.x + 0.5, b.y + 0.5, 'puff', 6);
  spark(c, b.x + 0.5, b.y + 0.5, 'spark', 6);
  workOn(c, b, (wood * BALANCE.woodBuild * 60) / BALANCE.homeWork[lv]!);
  if (b.lv === lv) toast(c, `The wood goes into their new ${name}: ${Math.floor(b.up * 100)}% built`);
  awe(c, 'site', x, y, 7, BALANCE.awe.site);
  sfx(c, 'settle');
  marvel(c, x, y, 4);
  return true;
}

/** Folk near a wonder stop, turn to it and wave. */
export function marvel(c: Ctx, x: number, y: number, r: number): void {
  for (const v of c.S.vills) {
    if (v.in || v.dizzy > 0 || v.st === 'work' || v.st === 'pray' || tdist(v.x, v.y, x, y) > r) continue;
    v.wave = 1.2 + (v.id % 5) * 0.25;
    if (!v.mv) v.face = Math.atan2(wd(v.y, y), wd(v.x, x));
  }
}

/** An armful of food or wood comes to rest: a gift to whoever is there, or it is carried home to the store. */
function landGoods(c: Ctx, k: 'food' | 'wood', n: number, x: number, y: number): void {
  // (a gift poured out bit by bit counts as the one gift it is)
  const S = c.S, b = c.bmap[idx(Math.floor(x), Math.floor(y))], share = Math.min(1, n / BALANCE.scoop);
  sfx(c, 'land');
  if (k === 'wood' && feedSite(c, x, y, n)) {
    // (a chore well done: it says nothing about what kind of god you are)
    return c.emit({ k: 'gift', to: 'site' });
  }
  if (k === 'food') {
    const fed = feedRaiders(c, x, y, n);
    if (fed) {
      S.food = Math.min(999, S.food + Math.round(n - fed));
      return nudgeNature(S, 'gift', 1, share);
    }
    let home: Home | null = b?.kind === 'home' ? b : null, bd = 1.3;
    if (!home) for (const h of S.homes) {
      const d = tdist(h.x + 0.5, h.y + 0.5, x, y);
      if (d < bd) {
        bd = d;
        home = h;
      }
    }
    if (home) {
      const red = home.tribe === 1;
      if (red) impress(c, home.x + 0.5, home.y + 0.5, 0.3, n * BALANCE.foodBelief, 'food', share);
      else {
        home.grow = Math.min(3, home.grow + n * BALANCE.foodGrow);
        home.fed = Math.max(home.fed ?? 0, S.t) + BALANCE.hunger.fed * share;
        for (const v of S.vills) if (v.home === home.id) note(S, v, 'fed');
        fedHouse(c, home.id);
      }
      awe(c, 'gift', x, y, 7, BALANCE.awe.gift, 1, share);
      if (!red) mark(c, x, y, 2, 1, BALANCE.land.mark * share);
      spark(c, home.x + 0.5, home.y + 0.5, 'heart', Math.min(7, 2 + Math.floor(n / 4)));
      toast(c, red ? 'The Red family is touched by your gift' : home.nest ? 'A feast! There will be a baby before long' : 'A feast! The whole house is singing your praises');
      c.emit({ k: 'gift', to: red ? 'red' : 'home' });
      voice(c, 'grow', x, y, home.id);
      marvel(c, x, y, 4);
      return nudgeNature(S, 'gift', 1, share);
    }
  }
  const sea = isWater(S, Math.floor(x), Math.floor(y));
  S[k] = Math.min(999, S[k] + Math.round(n * (sea ? BALANCE.seaKeeps : 1)));
  spark(c, x, y, sea ? 'splash' : 'puff', 4);
  if (sea) return toast(c, `The sea keeps half of the ${k}. The rest washes ashore`);
  if (!nearStruct(S, x, y, 3.2, 0)) toast(c, `Your people carry the ${k} back to the store`);
}

/**
 * Something the hand let go of has come to rest at (x, y): a tree or rock, or a villager
 * (who may get a job, join a home, or just land a bit dizzy). As in the prototype's `land`.
 */
export function land(c: Ctx, obj: Held, x: number, y: number, thrown: boolean, quiet = false): void {
  const S = c.S;
  x = wrap(x);
  y = wrap(y);
  const tx = Math.floor(x), ty = Math.floor(y), t = idx(tx, ty);
  if (obj.k === 'food' || obj.k === 'wood') return landGoods(c, obj.k, obj.n, x, y);
  if (obj.k !== 'v' && thrown && !quiet) S.stat.hurled++;
  // trees and rocks stand where they fall, or on the nearest free ground if something is there already
  const spot = obj.k === 'v' || isWater(S, tx, ty) ? null : freeTile(x, y, (o, X, Y) => !isWater(S, X, Y) && !c.bmap[o] && !S.tree[o] && !S.rock[o] && !c.crops.has(o) && c.net.dist[o]! > ROAD.verge);
  if (obj.k === 'tree') {
    const hoped = !thrown && !quiet && spot !== null ? wantsTree(S, x, y) : undefined;
    if (!hoped && feedSite(c, x, y, 8)) return;
    const s = nearStruct(S, x, y, 1.6, 0);
    if (s && (s.k === 'hearth' || s.k === 'lumber')) {
      S.wood += 4;
      S.stat.woodIn += 4;
      spark(c, x, y, 'spark', 5);
      toast(c, '+4 wood');
    } else if (spot !== null) {
      S.tree[spot] = obj.tree;
      c.emit({ k: 'flora', tiles: [spot] });
      if (hoped) keep(c, hoped);
    } else {
      S.wood += 1;
      spark(c, x, y, isWater(S, tx, ty) ? 'splash' : 'puff', 3);
    }
    sfx(c, 'land');
    return;
  }
  if (obj.k === 'rock') {
    if (spot !== null) {
      S.rock[spot] = obj.rock;
      c.emit({ k: 'flora', tiles: [spot] });
    } else spark(c, x, y, isWater(S, tx, ty) ? 'splash' : 'puff', 4);
    sfx(c, 'land');
    return;
  }
  if (obj.k !== 'v') return;
  // (`some`: one of an armful. What they all did together is said once, and counts as one wonder)
  const v = obj.v, some = (obj.lot ?? 1) > 1, share = 1 / (obj.lot ?? 1), say = (msg: string) => void (some || toast(c, msg));
  v.x = v.px = v.tx = x;
  v.y = v.py = v.ty = y;
  v.in = false;
  v.goal = null;
  v.spot = null;
  v.st = '';
  v.dizzy = thrown ? 2.2 : 0.4;
  v.think = 0;
  if (obj.roll) {
    if (v.trip) flee(c, v, true);
    // only bowled over: up again in a moment, and back to what they were doing
    v.dizzy = 1.2 + (v.id % 4) * 0.13;
    spark(c, x, y, isWater(S, tx, ty) ? 'splash' : 'star', 1);
    voice(c, isWater(S, tx, ty) ? 'splash' : 'land', x, y, v.id);
    S.vills.push(v);
    return;
  }
  if (thrown) {
    if (!quiet) {
      S.stat.throws++;
      nudgeNature(S, 'throw', -1, share);
    }
    spark(c, x, y, 'star', 1);
  } else if (!quiet) S.stat.drops++;
  sfx(c, 'land');
  if (isWater(S, tx, ty)) {
    spark(c, x, y, 'splash', 6);
    voice(c, 'splash', x, y, v.id);
  } else voice(c, thrown ? 'land' : 'drop', x, y, v.id);
  // a Red villager put down inside our land joins us, unless they came on an errand of their own, or want nothing to do with you
  if (v.tribe === 1) {
    if (thrown && !quiet) regard(c, 'thrown', share);
    if (v.trip || (inInfluence(S, x, y) && (feels(S) === 'hate' || v.id === S.rival?.speaker))) {
      if (!v.trip && !some) toast(c, v.id === S.rival?.speaker ? 'Their elder gets up, straightens the headdress and walks home' : 'They want nothing from a god they hate, and walk home');
      setLoose(c, v, thrown, quiet);
      S.vills.push(v);
      return;
    }
    if (inInfluence(S, x, y)) {
      regard(c, 'taken');
      convertVill(c, v);
    }
    else if (!quiet && !S.hinted.redDrop) {
      S.hinted.redDrop = 1;
      toast(c, 'Put Red villagers down inside your own land to win them over');
    }
  }
  if (!quiet && !some) meet(c, v, thrown ? 'thrown' : 'carried');
  if (!quiet && thrown) spoil(c, v, 'thrown');
  const pit = v.tribe === 0 && !quiet ? nearStruct(S, x, y, 1.3, 0) : null;
  if (pit?.k === 'pit' && pit.prog >= 1 && intoPit(c, v, pit, say)) return;
  if (!quiet && v.tribe === 0) {
    // (a handful thrown together is one deed, shared out among them)
    if (thrown) harm(c, [v], BALANCE.harm.thrown, x, y, BALANCE.harm.thrownR, BALANCE.harm.thrownSee * share, some ? Math.min(0.4, BALANCE.scareThrow + 0.03 * obj.lot!) * share : undefined);
    else {
      // being picked up by a god is something to tell the grandchildren
      v.bel = Math.min(100, v.bel + (some ? BALANCE.awe.hand / (1 + (S.stale.hand ?? 0) * BALANCE.staleness) : BALANCE.awe.hand) * (1 - v.bel / 100));
      awe(c, 'hand', x, y, 5, BALANCE.awe.hand * 0.5, 0, share);
    }
  }
  // (an old person with a wish, or the child they asked for: nobody sends them to work)
  if (!quiet && !thrown && v.tribe === 0) {
    S.vills.push(v);
    if (setDown(c, v)) return;
    S.vills.pop();
  }
  const s = v.tribe === 0 ? nearStruct(S, x, y, 1.3, 0) : null;
  if (s && STRUCTS[s.k].cap > 0 && isChild(S, v)) say(`${nameOf(v)} is too young for a trade, and would rather play`);
  else if (s?.k === 'nursery' && !some && s.prog >= 1 && !isChild(S, v)) {
    const mate = familyOf(S, v).mate;
    if (mate && years(S, v) < 60) {
      v.keen = mate.keen = S.t + BALANCE.keenSeconds;
      spark(c, x, y, 'heart', 6);
      toast(c, `${nameOf(v)} and ${nameOf(mate)} are hoping for a baby`);
    } else toast(c, `${nameOf(v)} has no partner yet. Put them down beside someone`);
  } else if (s && STRUCTS[s.k].cap > 0) {
    const def = STRUCTS[s.k];
    if (v.job === s.id) {
      /* already works here */
    } else if (workersAt(S, s) < def.cap) {
      v.type = 'worker';
      v.role = def.role;
      v.job = s.id;
      v.dizzy = Math.min(v.dizzy, 0.5);
      note(S, v, 'work', { role: def.role });
      say(`${nameOf(v)} is now a ${ROLE_NAME[def.role]}`);
      sfx(c, 'settle');
      voice(c, 'job', x, y, v.id);
      spark(c, x, y, 'spark', 4);
    } else say(`${def.name} is full (${def.cap} workers)`);
  } else {
    const b = c.bmap[t];
    const was = v.home, there = b && b.kind === 'home' && b.tribe === v.tribe && !thrown ? settleIn(c, v, b) : 'full';
    if (there === 'in') {
      if (was !== v.home) note(S, v, 'home');
      v.in = v.type === 'resident';
      v.dizzy = 0;
      spark(c, x, y, 'heart', 1);
      S.vills.push(v);
      return;
    }
    if (there !== 'full') say(there.why);
    // carried a long way from home, a grown-up takes it that you want them to settle there
    const own = homeById(S, v.home);
    if (own && !thrown && there === 'full' && v.type === 'resident' && isGrown(S, v) && tdist(own.x, own.y, x, y) > BALANCE.moveFar && canFound(c, v, tx, ty)) {
      moveOut(c, v);
      const mate = c.who.get(v.mate);
      if (mate && mate.type === 'resident' && mate.tribe === v.tribe && S.vills.includes(mate)) {
        const inside = mate.in;
        moveOut(c, mate);
        if (inside) stepOut(mate, own);
      }
      say(`${nameOf(v)} will look for a home here`);
    }
  }
  S.vills.push(v);
  if (!thrown && !quiet && !some && !isWater(S, tx, ty) && v.type !== 'worker') {
    match(c, v);
    reunion(c, v);
  }
}

/** Is there land for a home near here? */
const canFound = (c: Ctx, v: Vill, x: number, y: number): boolean => !!findSpot(c, x, y, 5, v);


// ---------------------------------------------------------------- the Red tribe

/** A tribe's land is the union of discs round its homes (2 + level tiles, 2 for a tent) and buildings (the Hearth 8, others 5): [x, y, r]. */
export function influenceSources(S: State, tribe: Tribe): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (const b of S.homes) if (b.tribe === tribe) out.push([b.x + 0.5, b.y + 0.5, 2 + b.lv]);
  for (const s of S.structs) if (s.tribe === tribe) out.push([centreX(s), centreY(s), (s.k === 'hearth' ? 8 : 5) + (sizeOf(s) - 1) * 0.5]);
  return out;
}

/** Inside a tribe's land (ours by default). */
export function inInfluence(S: State, x: number, y: number, tribe: Tribe = 0): boolean {
  for (const [cx, cy, r] of influenceSources(S, tribe)) if (tdist(cx, cy, x, y) <= r) return true;
  return false;
}

/**
 * A tribe's land as a field on the N×N vertex grid: how far inside the nearest disc each
 * vertex is (r − d; negative outside). The renderer draws its 0 contour as the border, so
 * the line shows exactly where inInfluence() changes.
 */
export function influenceField(S: State, tribe: Tribe): Float32Array {
  const F = new Float32Array(N * N).fill(-99);
  for (const [cx, cy, r] of influenceSources(S, tribe)) {
    const R = Math.ceil(r) + 2;
    for (let dy = -R; dy <= R; dy++)
      for (let dx = -R; dx <= R; dx++) {
        const vx = Math.round(cx) + dx, vy = Math.round(cy) + dy, i = idx(vx, vy);
        const f = r - Math.hypot(wd(cx, vx), wd(cy, vy));
        if (f > F[i]!) F[i] = f;
      }
  }
  return F;
}

/** A Red villager joins us. */
export function convertVill(c: Ctx, v: Vill): void {
  if (v.tribe === 0) return;
  v.tribe = 0;
  const mate = c.who.get(v.mate);
  if (mate && mate.tribe === 1) v.mate = mate.mate = 0; // each is free to find somebody new
  if (v.home !== null && homeById(c.S, v.home)?.tribe === 1) moveOut(c, v);
  v.bel = Math.max(v.bel, 60);
  if (c.S.rival) c.S.rival.joined++;
  spark(c, v.x, v.y, 'heart', 3);
  sfx(c, 'settle');
  voice(c, 'red_join', v.x, v.y, v.id);
  toast(c, 'A Red villager joined your tribe');
}

/** A Red home joins us, with everyone in it. */
export function convertHome(c: Ctx, b: Home): void {
  const S = c.S;
  if (b.tribe === 0) return;
  b.tribe = 0;
  b.bel = 0;
  for (const v of [...S.vills, ...aloft(S)]) if (v.home === b.id) {
    v.tribe = 0;
    v.bel = Math.max(v.bel, 60); // you have just won them over
    if ((b.fear ?? 0) > 50) v.lean = Math.min(v.lean, -0.6); // (by frightening them)
  }
  regard(c, (b.fear ?? 0) > 50 ? 'dread' : 'won');
  delete b.fear;
  delete b.hurt;
  delete b.by;
  const n = Math.max(1, Math.floor(b.pop));
  if (S.rival) S.rival.joined += n;
  if (b.lv > S.maxLv) S.maxLv = b.lv;
  spark(c, b.x + 0.5, b.y + 0.5, 'heart', 8);
  sfx(c, 'magic');
  voice(c, 'red_join', b.x + 0.5, b.y + 0.5, b.id);
  toast(c, `A Red ${BN[b.lv]!.toLowerCase()} joined your tribe (+${n})`);
  c.emit({ k: 'ui' });
}

/**
 * A cruel miracle near the Red tribe. Those it strikes (within `r` tiles) like you less, and remember it; those who only
 * watch, from up to `dreadSee` tiles further, bow a little out of dread. `share` is how much of a whole one it was.
 */
export function terrify(c: Ctx, x: number, y: number, r: number, what: string, share = 1): void {
  const S = c.S, key = 'red:' + what, was = S.stale[key] ?? 0, B = BALANCE, gain = (B.dreadAwe * share) / (1 + was * B.redStale);
  let n = 0, struck = 0;
  for (const b of S.homes.slice()) {
    if (b.tribe !== 1) continue;
    const d = tdist(b.x + 0.5, b.y + 0.5, x, y);
    if (d > r + B.dreadSee) continue;
    n++;
    if (d <= r) {
      struck++;
      lose(b, B.dreadHurt * share);
      b.fear = Math.min(b.bel, b.fear ?? 0);
      b.hurt = S.t;
      spark(c, b.x + 0.5, b.y + 0.5, 'puff', 1);
    } else {
      // (dread works on them whatever they think of you)
      b.fear = Math.min(100, (b.fear ?? 0) + win(b, what as Reason, gain));
      if (b.bel >= 100) convertHome(c, b);
    }
  }
  if (n) S.stale[key] = was + share;
  if (struck) regard(c, 'blast', share);
  scatterRaid(c, x, y, Math.max(r, 0) + 3);
  distract(c, x, y, Math.max(r, 0) + 6);
}

/**
 * Something wonderful (or naughty) happened near the Red tribe: their homes within r tiles
 * are won over by `amount` (negative puts them off). Homes that reach 100 join us. `what` it was: the
 * same thing again and again wears thin, and `share` is how much of a whole one it was.
 */
export function impress(c: Ctx, x: number, y: number, r: number, amount: number, what?: string, share = 1): number {
  let n = 0;
  const key = 'red:' + what, tires = !!what && what !== 'food', was = (tires && c.S.stale[key]) || 0, why = (what?.startsWith('pet') ? 'pet' : what === 'fireworks' ? 'fest' : (what ?? 'old')) as Reason;
  if (amount > 0) amount *= sway(c.S) / (1 + was * BALANCE.redStale);
  // during their festival they're in a good mood: kindness counts double
  if (amount > 0 && c.S.rival && c.S.rival.fest > 0) amount *= BALANCE.rivalFestJoy;
  if (amount > 0) amount *= 1 + Math.max(0, c.S.nature) * BALANCE.kindImpress; // a kind god's name goes before them
  for (const b of c.S.homes.slice()) {
    if (b.tribe !== 1 || tdist(b.x + 0.5, b.y + 0.5, x, y) > r) continue;
    n++;
    if (amount > 0) win(b, why, amount);
    else lose(b, -amount);
    if (amount > 0) spark(c, b.x + 0.5, b.y + 0.5, 'heart', 1);
    if (amount > 0 && b.fear) b.fear = Math.max(0, b.fear - amount);
    if (b.bel >= 100) convertHome(c, b);
  }
  if (n && tires && amount > 0) c.S.stale[key] = was + share;
  if (n) regard(c, amount < 0 ? 'mischief' : why === 'pet' || why === 'fest' || why === 'heal' || why === 'food' ? why : 'wonder', share);
  if (amount > 0) distract(c, x, y, r + 2);
  return n;
}
