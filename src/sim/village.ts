/**
 * Homes, work buildings and villagers, ported from the prototype (see legacy/index.html:
 * fields, levelFor, recheck, findSpot, stepSettler, stepRes, stepWorker, land, …).
 * Every distance and movement is measured round the torus.
 */
import { BALANCE } from './balance';
import { BMAX, BN, BTH, STRUCTS, ROLE_NAME, UNIQUE, type StructKind } from './defs';
import type { SimEvent, SparkKind } from './events';
import { freeTile } from './gather';
import { hash2, type Rng } from './rng';
import { isWater, tileFlat } from './terrain';
import {
  D8, N, idx, season, tdist, wd, wrap,
  type Held, type Home, type State, type Struct, type Tribe, type Vill, type VillType,
} from './world';

/** What village code needs from the Sim (kept as an interface to avoid an import cycle). */
export interface Ctx {
  S: State;
  rng: Rng;
  /** Building on each tile (derived; rebuilt by rebuildMap). */
  bmap: (Home | Struct | null)[];
  /** Crop tiles around finished farms (derived; rebuilt by calcCrops). */
  crops: Set<number>;
  emit(e: SimEvent): void;
}

const toast = (c: Ctx, msg: string) => c.emit({ k: 'toast', msg });
const sfx = (c: Ctx, id: string) => c.emit({ k: 'sfx', id });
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
      if (tileFlat(S, x, y) && !c.bmap[t] && !S.tree[t]) c.crops.add(t);
    }
  }
}

export function nearWater(S: State, x: number, y: number): [number, number] | null {
  for (const [dx, dy] of D8) if (isWater(S, x + dx, y + dy)) return [dx, dy];
  return null;
}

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
  for (let i = 5; i > 0; i--) if (fieldCount >= BTH[i]!) return i;
  return 0;
}

/** No building in the 3×3 around (x, y). */
export function spaced(c: Ctx, x: number, y: number): boolean {
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (c.bmap[idx(x + dx, y + dy)]) return false;
  return true;
}

export function canSettle(c: Ctx, x: number, y: number): boolean {
  const t = idx(x, y);
  return tileFlat(c.S, x, y) && !c.S.tree[t] && !c.S.rock[t] && !c.crops.has(t) && spaced(c, x, y);
}

export function mkV(c: Ctx, type: VillType, x: number, y: number, o: Partial<Vill> = {}): Vill {
  const R = c.rng, S = c.S;
  x = wrap(x);
  y = wrap(y);
  return {
    id: S.uid++, type, role: 'settler', job: null, home: null, x, y, px: x, py: y, tx: x, ty: y,
    think: R.next() * 0.5, blocked: 0, tribe: 0, c: R.int(4), sk: R.int(4), face: R.next() * 6.28, st: '', t: 0, dizzy: 0,
    wave: 0, mv: false, spot: null, spotT: 0, carry: 0, goal: null, chop: null, plant: null, ...o,
  };
}

function settlersOut(c: Ctx, x: number, y: number, n: number, tribe: Tribe = 0): void {
  for (let k = 0; k < n; k++) c.S.vills.push(mkV(c, 'settler', x + 0.5 + (c.rng.next() - 0.5) * 0.6, y + 0.5 + (c.rng.next() - 0.5) * 0.6, { tribe }));
}

export function newHome(c: Ctx, x: number, y: number, pop: number, tribe: Tribe = 0): Home {
  const S = c.S, lv = levelFor(fields(c, x, y));
  const b: Home = { kind: 'home', id: S.uid++, x: wrap(x), y: wrap(y), lv, pop: Math.min(pop, BMAX[lv]!), tb: 1, tribe, bel: 0 };
  S.homes.push(b);
  c.bmap[idx(x, y)] = b;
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
  S.vills = S.vills.filter((v) => v.home !== b.id);
  settlersOut(c, b.x, b.y, Math.max(1, Math.floor(b.pop)), b.tribe);
}

export function destroyStruct(c: Ctx, s: Struct): void {
  const S = c.S;
  S.structs = S.structs.filter((o) => o !== s);
  for (const [x, y] of footprint(s)) if (c.bmap[idx(x, y)] === s) c.bmap[idx(x, y)] = null;
  for (const v of S.vills)
    if (v.job === s.id) {
      v.job = null;
      v.type = 'settler';
      v.role = 'settler';
    }
  if (s.tribe === 0) toast(c, STRUCTS[s.k].name + ' was lost');
  calcCrops(c);
}

/** Re-evaluate every building after the land changed: homes level up or down, broken ones go. */
export function recheck(c: Ctx): void {
  const S = c.S;
  for (const b of S.homes.slice()) {
    if (!tileFlat(S, b.x, b.y)) {
      destroyHome(c, b);
      continue;
    }
    const l = levelFor(fields(c, b.x, b.y));
    if (l !== b.lv) {
      if (l > b.lv && b.tribe === 0) {
        sfx(c, 'build');
        voice(c, 'grow', b.x + 0.5, b.y + 0.5);
        if (l > S.maxLv) {
          S.maxLv = l;
          if (l > 0) toast(c, 'Your first ' + BN[l]!.toLowerCase() + '!');
        }
      }
      b.lv = l;
      if (b.pop > BMAX[l]!) {
        const ex = Math.floor(b.pop - BMAX[l]!);
        b.pop = BMAX[l]!;
        settlersOut(c, b.x, b.y, ex, b.tribe);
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
  const RH = w.tribe === 1 ? rivalHearth(c.S) : null;
  for (let y = oy - r; y <= oy + r; y++)
    for (let x = ox - r; x <= ox + r; x++) {
      const tx = wrap(x), ty = wrap(y);
      const d = tdist(tx + 0.5, ty + 0.5, w.x, w.y) * 0.35;
      if (RH && tdist(tx, ty, RH.x, RH.y) > BALANCE.rivalRange) continue;
      if (canSettle(c, tx, ty)) {
        const s = fields(c, tx, ty) - d;
        if (s > bs) {
          bs = s;
          best = [tx, ty];
        }
      } else {
        const b = c.bmap[idx(tx, ty)];
        if (b && b.kind === 'home' && b.tribe === w.tribe && b.pop + 1 <= BMAX[b.lv]!) {
          const s = (BMAX[b.lv]! - b.pop) * 0.4 - 1 - d;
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
  const dx = wd(w.x, w.tx), dy = wd(w.y, w.ty), d = Math.hypot(dx, dy);
  w.mv = d > 0.04;
  if (!w.mv) return true;
  const step = (wet ? 0.5 : sp) * dt, k = Math.min(1, step / d);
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
const HOME_GIRTH = [0.5, 0.55, 0.66, 0.92, 1.08, 1.94];
/** The round of ground a building takes up: its middle, and how far out its walls reach. */
export const girthOf = (b: Home | Struct): [number, number, number] =>
  b.kind === 'home' ? [b.x + 0.5, b.y + 0.5, HOME_GIRTH[b.lv]!] : [centreX(b), centreY(b), sizeOf(b) / 2 + 0.12];
/** Which way a home's door faces, as a step on the map (the renderer turns the model to match). */
export const doorOf = (b: Home): [number, number] => ([[0, 1], [1, 0], [0, -1], [-1, 0]] as const)[hash2(b.id, 3) % 4]!.slice() as [number, number];
/** Where people step out of a home. */
const doorstep = (b: Home): [number, number] => {
  const [dx, dy] = doorOf(b), r = HOME_GIRTH[b.lv]! + 0.12;
  return [wrap(b.x + 0.5 + dx * r), wrap(b.y + 0.5 + dy * r)];
};

/** Step round a building that is in the way instead of through its walls (unless they're going inside). */
function roundabout(c: Ctx, w: Vill, nx: number, ny: number, step: number): [number, number] {
  const X = Math.floor(nx), Y = Math.floor(ny);
  let hit: Home | Struct | null = null, cx = 0, cy = 0, r = 0;
  for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
    const b = c.bmap[idx(X + i, Y + j)];
    if (!b || b === hit) continue;
    const [bx, by, g] = girthOf(b), R: number = b.kind === 'struct' && b.k === 'hearth' ? g - 0.32 : g; // people sit in among the Hearth's things
    if (tdist(nx, ny, bx, by) >= R || tdist(w.tx, w.ty, bx, by) < R) continue;
    if (hit) return [nx, ny]; // squeezed between two: slip through
    [hit, cx, cy, r] = [b, bx, by, R];
  }
  if (!hit) return [nx, ny];
  const d = tdist(w.x, w.y, cx, cy), a = Math.atan2(wd(cy, w.y), wd(cx, w.x)), to = Math.atan2(wd(cy, w.ty), wd(cx, w.tx));
  const side = Math.sin(to - a) < 0 ? -1 : 1, rr = Math.min(r, Math.max(d, 0.1) + step), a2 = a + (side * step) / rr;
  return [cx + Math.cos(a2) * rr, cy + Math.sin(a2) * rr];
}

// ---------------------------------------------------------------- villager behaviour

function planSettler(c: Ctx, w: Vill, cx: number, cy: number): void {
  const S = c.S;
  w.goal = null;
  if (w.blocked > 0) {
    w.blocked--;
    wander(c, w);
    return;
  }
  const RH = w.tribe === 1 ? rivalHearth(S) : null;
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
  const g = findSpot(c, cx, cy, 7, w);
  if (g) {
    w.goal = g;
    w.tx = g[0] + 0.5;
    w.ty = g[1] + 0.5;
  } else wander(c, w);
}

/** Returns true if the villager settled (and should be removed). */
function stepSettler(c: Ctx, w: Vill, dt: number, cx: number, cy: number): boolean {
  if (w.goal && cx === w.goal[0] && cy === w.goal[1] && tdist(w.x, w.y, cx + 0.5, cy + 0.5) < 0.25) {
    const [gx, gy] = w.goal;
    w.goal = null;
    w.think = 0;
    const b = c.bmap[idx(gx, gy)];
    if (b && b.kind === 'home' && b.tribe === w.tribe && b.pop + 1 <= BMAX[b.lv]!) {
      b.pop += 1;
      return true;
    }
    if (canSettle(c, gx, gy)) {
      newHome(c, gx, gy, 1, w.tribe);
      recheck(c);
      return true;
    }
  }
  if ((w.think -= dt) <= 0) {
    w.think = 1.2 + c.rng.next() * 1.5;
    planSettler(c, w, cx, cy);
  }
  moveTo(c, w, dt, 1.1, false);
  return false;
}

/** One in six of the people without a trade are children (always the same ones). */
export const isChild = (v: Vill): boolean => v.role === 'settler' && hash2(v.id, 911) % 6 === 0;

/** A clear place to stand round a tribe's Hearth: in a ring for dancing (by id), or anywhere near the fire. */
function fireside(c: Ctx, w: Vill, ring: boolean): [number, number] | null {
  const S = c.S, H = w.tribe === 1 ? rivalHearth(S) : hearth(S);
  if (!H) return null;
  for (let i = 0; i < 8; i++) {
    const a = ring ? (w.id + i * 0.37) * 2.39996 : c.rng.next() * 6.3, r = sizeOf(H) / 2 + (ring ? 0.7 + (w.id % 3) * 0.6 : 0.5 + c.rng.next() * 1.1);
    const x = wrap(centreX(H) + Math.cos(a) * r), y = wrap(centreY(H) + Math.sin(a) * r), X = Math.floor(x), Y = Math.floor(y);
    if (!isWater(S, X, Y) && !c.bmap[idx(X, Y)] && !S.tree[idx(X, Y)] && !S.rock[idx(X, Y)]) return [x, y];
  }
  return null;
}

/** How far a villager's home is from their Hearth. */
function hearthFar(S: State, w: Vill, b: Home): number {
  const H = w.tribe === 1 ? rivalHearth(S) : hearth(S);
  return H ? tdist(centreX(H), centreY(H), b.x + 0.5, b.y + 0.5) : 1e9;
}

/**
 * Residents potter about near home and sometimes sit. By day they also wander over to the Hearth
 * for a while, and to every festival; children run instead of walking, often after the pet.
 * Returns true if their home is gone.
 */
function stepRes(c: Ctx, w: Vill, dt: number, night: number): boolean {
  const S = c.S, R = c.rng, b = homeById(S, w.home);
  if (!b) return true;
  const fest = w.tribe === 1 ? (S.rival?.fest ?? 0) : S.fest, kid = isChild(w);
  if (night > 0.35 && fest <= 0) {
    // it's getting dark: home to bed
    w.spot = null;
    w.st = '';
    [w.tx, w.ty] = doorstep(b);
    if (moveTo(c, w, dt, kid ? 1.15 : 0.9, false)) w.mv = false;
    return false;
  }
  if (w.spot) {
    // out visiting: until they've had enough or the dancing ends
    w.spotT -= dt;
    if (w.spotT <= 0) {
      w.spot = null;
      w.t = 0;
      [w.tx, w.ty] = doorstep(b);
      w.st = '';
    }
  } else if (fest > 3 && hearthFar(S, w, b) < BALANCE.festRange) {
    const at = fireside(c, w, true);
    if (at) {
      w.spot = at;
      w.spotT = fest;
      [w.tx, w.ty] = at;
    }
  }
  if (moveTo(c, w, dt, w.spot && fest > 0 ? 1.2 : kid ? 1.15 : 0.7, false)) {
    w.mv = false;
    if ((w.t -= dt) <= 0) {
      w.t = kid ? 0.4 + R.next() * 2.2 : 2 + R.next() * 4;
      w.st = R.next() < (kid ? 0.12 : 0.3) && fest <= 0 ? 'sit' : '';
      if (w.spot) return false;
      if (night < 0.2 && R.next() < BALANCE.visitChance && hearthFar(S, w, b) < BALANCE.visitRange) {
        const at = fireside(c, w, false);
        if (at) {
          w.spot = at;
          w.spotT = hearthFar(S, w, b) / 0.7 + BALANCE.visitSeconds * (0.6 + R.next());
          [w.tx, w.ty] = at;
          return false;
        }
      }
      const P = S.pet, chase = kid && !!P && tdist(P.x, P.y, w.x, w.y) < 8 && tdist(P.x, P.y, b.x, b.y) < 10 && R.next() < 0.5;
      // people spend their time in front of the house; children run all round it
      const [ox, oy] = doorOf(b), out = HOME_GIRTH[b.lv]! + 0.15;
      const a = chase || kid ? R.next() * 6.3 : Math.atan2(oy, ox) + (R.next() - 0.5) * 2.2, r = chase ? 1.3 + R.next() * 0.5 : out + R.next() * (kid ? 1.9 : 1.1), x = (chase ? P.x : b.x + 0.5) + Math.cos(a) * r, y = (chase ? P.y : b.y + 0.5) + Math.sin(a) * r;
      if (!isWater(S, Math.floor(x), Math.floor(y))) {
        w.tx = wrap(x);
        w.ty = wrap(y);
      }
    }
  } else w.st = '';
  return false;
}

function workSpot(c: Ctx, w: Vill, j: Struct): [number, number] {
  const S = c.S, R = c.rng;
  if (w.role === 'farmer') {
    const reach = sizeOf(j) / 2 + 1;
    const near = [...c.crops].filter((t) => Math.abs(wd(centreX(j), (t % N) + 0.5)) <= reach && Math.abs(wd(centreY(j), ((t / N) | 0) + 0.5)) <= reach);
    if (near.length) {
      const t = near[R.int(near.length)]!;
      return [(t % N) + 0.3 + R.next() * 0.4, ((t / N) | 0) + 0.3 + R.next() * 0.4];
    }
  }
  if (w.role === 'fisher') {
    const d = waterSide(S, j), r = sizeOf(j) / 2 + 0.05;
    return [centreX(j) + d[0] * r + (R.next() - 0.5) * 0.3, centreY(j) + d[1] * r + (R.next() - 0.5) * 0.3];
  }
  if (w.role === 'forester') {
    if (countTrees(S, j.x, j.y, 4) >= 3) {
      const t = findTile(c, centreX(j), centreY(j), 4, (x, y) => S.tree[idx(x, y)]! > 0);
      if (t) {
        w.chop = t;
        return [t[0] + 0.5, t[1] + 0.9];
      }
    }
    const p = findTile(c, centreX(j), centreY(j), 4, (x, y) => {
      const t = idx(x, y);
      return !isWater(S, x, y) && !S.tree[t] && !S.rock[t] && !c.bmap[t] && !c.crops.has(t) && !tileFlat(S, x, y);
    });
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
    w.job = null;
    w.type = 'settler';
    w.role = 'settler';
    return;
  }
  const H = hearth(S);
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
    let site: Struct | null = null, bd = 1e9;
    for (const s of S.structs)
      if (s.prog < 1 && s.tribe === w.tribe) {
        const d = tdist(s.x, s.y, w.x, w.y);
        if (d < bd) {
          bd = d;
          site = s;
        }
      }
    if (site) {
      w.carry = 1;
      w.tx = wrap(centreX(site) + ((w.id % 3) - 1) * 0.5);
      w.ty = wrap(centreY(site) + sizeOf(site) / 2 + 0.6);
      if (moveTo(c, w, dt, 1.1, false)) {
        w.mv = false;
        w.st = 'work';
        w.carry = 0;
        site.prog = Math.min(1, site.prog + (dt / BALANCE.builderBuild) * (1 + Math.max(0, -S.nature) * BALANCE.cheekyBuild));
        if (site.prog >= 1) finish(c, site);
      } else w.st = '';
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
  const se = season(S.t), rainy = S.rains.some((r) => tdist(r.x, r.y, j.x, j.y) < 5) ? 2.5 : 1;
  if (w.role === 'farmer') S.food += dt * BALANCE.farmerFood * BALANCE.farmSeason[se]! * (j.fert > 0 ? 2 : 1) * rainy;
  else if (w.role === 'fisher') S.food += dt * BALANCE.fisherFood * (se === 3 ? 0.7 : 1);
  else if (w.role === 'priest') S.faith += dt * BALANCE.priestFaith;
  else if (w.role === 'forester') {
    w.t += dt;
    if (w.t > 6) {
      w.t = 0;
      if (w.chop && S.tree[idx(...w.chop)]) {
        S.tree[idx(...w.chop)] = 0;
        S.wood += 3;
        S.stat.woodIn += 3;
        spark(c, w.chop[0] + 0.5, w.chop[1] + 0.5, 'leaf', 5);
        c.emit({ k: 'flora', tiles: [idx(...w.chop)] });
      } else if (w.plant && !S.tree[idx(...w.plant)] && !c.bmap[idx(...w.plant)]) {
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
  sfx(c, 'build');
  if (s.k === 'farm') calcCrops(c);
}

/** One villager step. Returns true when the villager should be removed from the list. */
export function stepV(c: Ctx, v: Vill, dt: number, night: number): boolean {
  v.px = v.x;
  v.py = v.y;
  if (v.wave > 0) v.wave -= dt;
  if (v.dizzy > 0) {
    v.dizzy -= dt;
    v.mv = false;
    return false;
  }
  const cx = Math.floor(v.x), cy = Math.floor(v.y);
  if (isWater(c.S, cx, cy)) {
    if ((v.think -= dt) <= 0) {
      v.think = 1.5;
      swimPlan(c, v);
    }
    moveTo(c, v, dt, 0.5, true);
    return false;
  }
  if (v.type === 'settler') return stepSettler(c, v, dt, cx, cy);
  if (v.type === 'resident') return stepRes(c, v, dt, night);
  stepWorker(c, v, dt, night);
  return false;
}

/** Keep a few residents outside each home by day (they are the home's pop out for a walk). */
export function syncResidents(c: Ctx, night: number): void {
  const S = c.S, cnt = new Map<number, number>();
  for (const v of S.vills) if (v.type === 'resident' && v.home !== null) cnt.set(v.home, (cnt.get(v.home) ?? 0) + 1);
  for (const b of S.homes) {
    // a festival empties the houses near the fire, whatever the hour
    const fest = b.tribe === 1 ? (S.rival?.fest ?? 0) : S.fest, H = fest > 3 ? (b.tribe === 1 ? rivalHearth(S) : hearth(S)) : null, party = !!H && tdist(H.x, H.y, b.x, b.y) < BALANCE.festRange;
    const want = party ? Math.min(5, Math.floor(b.pop / 2)) : night > 0.5 ? 0 : Math.min(b.lv >= 3 ? 3 : 2, Math.floor(b.pop / 2)), have = cnt.get(b.id) ?? 0;
    if (have < want) S.vills.push(mkV(c, 'resident', ...doorstep(b), { home: b.id, tribe: b.tribe, t: c.rng.next() * 2 }));
    else if (have > want) {
      // they slip in at the door; anyone further off walks home first
      const i = S.vills.findIndex((v) => v.home === b.id && v.type === 'resident' && ((night > 0.95 && !v.mv) || tdist(v.x, v.y, b.x + 0.5, b.y + 0.5) < HOME_GIRTH[b.lv]! + 0.4));
      if (i >= 0) S.vills.splice(i, 1);
    }
  }
}

/** Our population: everyone in our homes plus everyone of ours out and about (held and flying too). */
export function popCount(S: State): number {
  return tribePop(S, 0);
}

/** A tribe's population. Villagers in the hand or in the air count for the tribe they belong to. */
export function tribePop(S: State, t: Tribe): number {
  let p = 0;
  for (const b of S.homes) if (b.tribe === t) p += Math.floor(b.pop);
  for (const v of S.vills) if (v.type !== 'resident' && v.tribe === t) p++;
  if (S.held?.k === 'v' && S.held.v.tribe === t) p++;
  for (const f of S.flying) if (f.k === 'v' && f.v.tribe === t) p++;
  return p;
}

// ---------------------------------------------------------------- building

/**
 * Can a new building go here? Its 2×2 footprint (anchored at x, y) needs good footing, no
 * trees, rocks or crops, and no other building on or right next to it.
 */
export function validSite(c: Ctx, k: StructKind, x: number, y: number, sz = NEW_SIZE): boolean {
  const S = c.S;
  if (UNIQUE.includes(k) && S.structs.some((s) => s.k === k && s.tribe === 0)) return false;
  if (!footingOk(S, k, x, y, sz)) return false;
  for (const [tx, ty] of footprintAt(x, y, sz)) {
    const t = idx(tx, ty);
    if (S.tree[t] || S.rock[t] || c.crops.has(t)) return false;
  }
  for (let dy = -1; dy <= sz; dy++) for (let dx = -1; dx <= sz; dx++) if (c.bmap[idx(x + dx, y + dy)]) return false;
  return true;
}

export function placeStruct(c: Ctx, k: StructKind, x: number, y: number, prog: number, tribe: Tribe = 0, sz = NEW_SIZE): Struct {
  const S = c.S, s: Struct = { kind: 'struct', id: S.uid++, k, x: wrap(x), y: wrap(y), prog, fert: 0, tribe, sz };
  S.structs.push(s);
  for (const [tx, ty] of footprint(s)) {
    c.bmap[idx(tx, ty)] = s;
    S.tree[idx(tx, ty)] = 0;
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

/** Pick up a villager. Residents leave their home (its pop drops by one). */
export function grabVillager(c: Ctx, v: Vill): boolean {
  const S = c.S, i = S.vills.indexOf(v);
  if (i < 0 || S.held) return false;
  if (v.tribe === 1 && !inInfluence(S, v.x, v.y)) {
    toast(c, 'Red villagers can only be picked up inside your land. Build homes closer to them');
    sfx(c, 'no');
    return false;
  }
  S.vills.splice(i, 1);
  if (v.type === 'resident') {
    v.type = 'settler';
    const h = homeById(S, v.home);
    if (h) h.pop = Math.max(0, h.pop - 1);
    v.home = null;
  }
  v.goal = null;
  v.dizzy = 0;
  S.held = { k: 'v', v };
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

/** Move the god's nature towards kind (+) or mischievous (−); it moves less the further it has gone. */
export function nudgeNature(S: State, d: number): void {
  S.nature = Math.max(-1, Math.min(1, S.nature + d * (1 - Math.max(0, S.nature * Math.sign(d)) * 0.7)));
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
    if (v.dizzy > 0 || tdist(v.x, v.y, x, y) > r) continue;
    v.dizzy = 0.5;
    v.st = '';
    if (n++ < 4) spark(c, v.x, v.y, 'bang', 1);
  }
  if (n) {
    nudgeNature(c.S, -BALANCE.natureCheeky * 0.4);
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

/** Wood put down on one of our building sites goes straight into the walls. */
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
  if (!best) return false;
  // (the last nudge is left to the next tick, which finishes the building)
  best.prog = Math.min(0.9999, best.prog + wood * BALANCE.woodBuild);
  spark(c, centreX(best), centreY(best), 'puff', 6);
  spark(c, centreX(best), centreY(best), 'spark', 6);
  toast(c, `The wood goes into the ${STRUCTS[best.k].name}: ${Math.floor(best.prog * 100)}% built`);
  sfx(c, 'settle');
  marvel(c, x, y, 4);
  return true;
}

/** Folk near a wonder stop, turn to it and wave. */
export function marvel(c: Ctx, x: number, y: number, r: number): void {
  for (const v of c.S.vills) {
    if (v.dizzy > 0 || v.st === 'work' || tdist(v.x, v.y, x, y) > r) continue;
    v.wave = 1.2 + (v.id % 5) * 0.25;
    if (!v.mv) v.face = Math.atan2(wd(v.y, y), wd(v.x, x));
  }
}

/** An armful of food or wood comes to rest: a gift to whoever is there, or it is carried home to the store. */
function landGoods(c: Ctx, k: 'food' | 'wood', n: number, x: number, y: number): void {
  // (a gift poured out bit by bit counts as the one gift it is)
  const S = c.S, b = c.bmap[idx(Math.floor(x), Math.floor(y))], kind = BALANCE.natureKind * Math.min(1, n / BALANCE.scoop);
  sfx(c, 'land');
  if (k === 'wood' && feedSite(c, x, y, n)) {
    c.emit({ k: 'gift', to: 'site' });
    return nudgeNature(S, kind);
  }
  if (k === 'food') {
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
      if (red) impress(c, home.x + 0.5, home.y + 0.5, 0.3, n * BALANCE.foodBelief);
      else home.pop = Math.min(BMAX[home.lv]!, home.pop + n * BALANCE.foodGrow);
      spark(c, home.x + 0.5, home.y + 0.5, 'heart', Math.min(7, 2 + Math.floor(n / 4)));
      toast(c, red ? 'The Red family is touched by your gift' : 'A feast! The family grows');
      c.emit({ k: 'gift', to: red ? 'red' : 'home' });
      voice(c, 'grow', x, y, home.id);
      marvel(c, x, y, 4);
      return nudgeNature(S, kind);
    }
  }
  S[k] = Math.min(999, S[k] + n);
  spark(c, x, y, isWater(S, Math.floor(x), Math.floor(y)) ? 'splash' : 'puff', 4);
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
  // trees and rocks stand where they fall, or on the nearest free ground if something is there already
  const spot = obj.k === 'v' || isWater(S, tx, ty) ? null : freeTile(x, y, (o, X, Y) => !isWater(S, X, Y) && !c.bmap[o] && !S.tree[o] && !S.rock[o] && !c.crops.has(o));
  if (obj.k === 'tree') {
    if (feedSite(c, x, y, 8)) return;
    const s = nearStruct(S, x, y, 1.6, 0);
    if (s && (s.k === 'hearth' || s.k === 'lumber')) {
      S.wood += 4;
      S.stat.woodIn += 4;
      spark(c, x, y, 'spark', 5);
      toast(c, '+4 wood');
    } else if (spot !== null) {
      S.tree[spot] = obj.tree;
      c.emit({ k: 'flora', tiles: [spot] });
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
  const v = obj.v;
  v.x = v.px = v.tx = x;
  v.y = v.py = v.ty = y;
  v.goal = null;
  v.spot = null;
  v.st = '';
  v.dizzy = thrown ? 2.2 : 0.4;
  v.think = 0;
  if (thrown) {
    if (!quiet) {
      S.stat.throws++;
      nudgeNature(S, -BALANCE.natureCheeky);
    }
    spark(c, x, y, 'star', 1);
  } else if (!quiet) S.stat.drops++;
  sfx(c, 'land');
  if (isWater(S, tx, ty)) {
    spark(c, x, y, 'splash', 6);
    voice(c, 'splash', x, y, v.id);
  } else voice(c, thrown ? 'land' : 'drop', x, y, v.id);
  // a Red villager put down inside our land joins us
  if (v.tribe === 1) {
    if (inInfluence(S, x, y)) convertVill(c, v);
    else if (!quiet && !S.hinted.redDrop) {
      S.hinted.redDrop = 1;
      toast(c, 'Put Red villagers down inside your own land to win them over');
    }
  }
  const s = v.tribe === 0 ? nearStruct(S, x, y, 1.3, 0) : null;
  if (s && STRUCTS[s.k].cap > 0) {
    const def = STRUCTS[s.k];
    if (v.job === s.id) {
      /* already works here */
    } else if (workersAt(S, s) < def.cap) {
      v.type = 'worker';
      v.role = def.role;
      v.job = s.id;
      v.dizzy = Math.min(v.dizzy, 0.5);
      toast(c, `Now a ${ROLE_NAME[def.role]}`);
      sfx(c, 'settle');
      voice(c, 'job', x, y, v.id);
      spark(c, x, y, 'spark', 4);
    } else toast(c, `${def.name} is full (${def.cap} workers)`);
  } else {
    const b = c.bmap[t];
    if (b && b.kind === 'home' && b.tribe === v.tribe && b.pop + 1 <= BMAX[b.lv]! && !thrown) {
      b.pop += 1;
      spark(c, x, y, 'heart', 1);
      return;
    }
  }
  S.vills.push(v);
}


// ---------------------------------------------------------------- the Red tribe

/** A tribe's land is the union of discs round its homes (3 + level tiles) and buildings (the Hearth 8, others 5): [x, y, r]. */
export function influenceSources(S: State, tribe: Tribe): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (const b of S.homes) if (b.tribe === tribe) out.push([b.x + 0.5, b.y + 0.5, 3 + b.lv]);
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
  for (const v of S.vills) if (v.home === b.id) v.tribe = 0;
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
 * Something wonderful (or naughty) happened near the Red tribe: their homes within r tiles
 * are won over by `amount` (negative puts them off). Homes that reach 100 join us.
 */
export function impress(c: Ctx, x: number, y: number, r: number, amount: number): number {
  let n = 0;
  // during their festival they're in a good mood: kindness counts double
  if (amount > 0 && c.S.rival && c.S.rival.fest > 0) amount *= BALANCE.rivalFestJoy;
  if (amount > 0) amount *= 1 + Math.max(0, c.S.nature) * BALANCE.kindImpress; // a kind god's name goes before them
  for (const b of c.S.homes.slice()) {
    if (b.tribe !== 1 || tdist(b.x + 0.5, b.y + 0.5, x, y) > r) continue;
    n++;
    b.bel = Math.max(0, Math.min(100, b.bel + amount));
    if (amount > 0) spark(c, b.x + 0.5, b.y + 0.5, 'heart', 1);
    if (b.bel >= 100) convertHome(c, b);
  }
  return n;
}
