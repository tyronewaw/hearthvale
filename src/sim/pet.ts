/**
 * The god pet, Black & White 2 style, ported from the prototype (mkPet, startAct, finishAct,
 * stepPet, teach, watchLearn). It has needs, picks its own actions weighted by habits you
 * teach it (stroke or scold within 20 s of an action), learns tricks by watching your
 * blessings, grows from baby to young to grand, and follows a leash.
 */
import { BALANCE } from './balance';
import { ROAD } from './roads';
import { awe, givePower } from './belief';
import { bloom, festival, rain } from './blessings';
import { STRUCTS, inPlay } from './defs';
import { TODDLER, years } from './people';
import { isWater, setVertices, tileFlat } from './terrain';
import { builtPen, centreX, centreY, findTile, finish, girthOf, hearth, homeById, impress, sizeOf, spark, stepOut, structById, structOk, voice, wayOf, type Ctx } from './village';
import { petCast } from './miracles';
import { nudgeNature } from './nature';
import { PET_STAGE_SCALE, bodyMight, bodyPace, bodyTires, fatten, petSize, stepBody } from './raise';
import { clamp, idx, nightF, tdist, wd, wrap, type Held, type State, type Vill, type Struct } from './world';

export type PetKind = 'sheep' | 'monkey' | 'chicken';
export type Habit = 'help' | 'plant' | 'dance' | 'play' | 'mischief';
export type Trick = 'water' | 'fest' | 'heal' | 'fire' | 'verdant' | 'flat' | 'isle' | 'build';
export type PetActId = Habit | 'eat' | 'sleep' | 'wander' | 'follow' | 'poop' | 'trick';
export type Leash = 'free' | 'follow' | 'stay';

export const HABITS: readonly Habit[] = ['help', 'plant', 'dance', 'play', 'mischief'];
export const HNAME: Record<PetActId, string> = {
  help: 'Helping', plant: 'Planting', dance: 'Dancing', play: 'Playing', mischief: 'Mischief', eat: 'Eating',
  sleep: 'Sleeping', wander: 'Pottering about', follow: 'Following you', poop: 'Fertilising the soil', trick: 'Casting a trick',
};
/** Tricks, in the order the pet card lists them. All but the last copy miracles; Build copies you placing buildings. */
export const TRICKS: readonly Trick[] = ['water', 'fest', 'heal', 'verdant', 'fire', 'flat', 'isle', 'build'];
export const TRICK_NAME: Record<Trick, string> = { water: 'Water', fest: 'Festival', heal: 'Heal', verdant: 'Verdant', fire: 'Fire', flat: 'Level', isle: 'Rise', build: 'Build' };
export const STAGES = ['Baby', 'Young', 'Grand'] as const;

export const PETS: Record<PetKind, { name: string; def: string; speed: number; learn: number; traits: string[] }> = {
  sheep: { name: 'Sheep', def: 'Wooly', speed: 0.8, learn: 1, traits: ['Gentle and sleepy.', 'Helps by fertilising farms so they yield double.', 'Mischief: nibbles the crops.'] },
  monkey: { name: 'Monkey', def: 'Pip', speed: 1.0, learn: 1.5, traits: ['Clever: learns 50% faster.', 'Helps by hauling trees to the Hearth for wood.', 'Mischief: throws villagers about.'] },
  chicken: { name: 'Chicken', def: 'Clucky', speed: 1.1, learn: 1, traits: ['Busy and cheerful.', 'Helps by laying golden eggs full of prayer power.', 'Mischief: pecks villagers out of their huts.'] },
};

/** How long before it throws them the monkey has a villager in its fist (seconds). */
export const SNATCH = 1.75;

export interface PetAct {
  id: PetActId;
  ph: 'go' | 'do';
  tx: number;
  ty: number;
  t: number;
  go: number;
  tile: [number, number];
  store?: boolean;
  /** Target villager / struct / home ids. */
  v?: number;
  s?: number;
  b?: number;
  /** The second part of something: carrying the tree home, laughing at its mischief, getting up after a sleep. */
  step?: number;
  /** How near it needs to come, when that isn't an arm's length. */
  reach?: number;
  trick?: Trick;
  /** Sleeping in the pet pen. */
  pen?: boolean;
  /** It has been praised or scolded for this already. */
  taught?: true;
  /** Only stepping clear of a wall before it rests. */
  aside?: true;
}

export interface Pet {
  kind: PetKind;
  name: string;
  x: number;
  y: number;
  px: number;
  py: number;
  face: number;
  need: { food: number; energy: number; fun: number };
  love: number;
  mode: Leash;
  post: [number, number] | null;
  act: PetAct | null;
  w: Record<Habit, number>;
  /** The last habit it acted on and when (sim seconds), for teaching. */
  last: { id: Habit; t: number } | null;
  carry: number | null;
  poop: number;
  mv: boolean;
  age: number;
  xp: number;
  stage: number;
  seen: Record<Trick, number>;
  tricks: Trick[];
  trickCD: number;
  /** Seconds left of standing or sitting about, before it thinks of something else to do. */
  calm?: number;
  /** How much growing your care can still do for it today (`BALANCE.petCare`). */
  care?: number;
  /** When it was last taught something (sim seconds). */
  told?: number;
  /** What its bringing up has made of its body (raise.ts): starved (-1) to very fat (1), and soft (-1) to strong (1). */
  fat?: number;
  brawn?: number;
}

export function mkPet(kind: PetKind, name: string, x: number, y: number): Pet {
  return {
    kind, name, x: wrap(x), y: wrap(y), px: wrap(x), py: wrap(y), face: 0, need: { food: 80, energy: 85, fun: 70 }, love: 55,
    mode: 'free', post: null, act: null, w: { help: 1, plant: 1, dance: 1, play: 1, mischief: 1 }, last: null, carry: null,
    poop: 0, mv: false, age: 0, xp: 0, stage: 0, seen: noneSeen(), tricks: [], trickCD: 30,
  };
}

const noneSeen = (): Record<Trick, number> => Object.fromEntries(TRICKS.map((t) => [t, 0])) as Record<Trick, number>;

/** Bring a pet from an older save up to date (new tricks to watch for, unknown ones dropped). */
export function fixPet(P: Pet): void {
  // (Bloom and Rain became Water)
  const seen = (P.seen ?? {}) as Record<string, number>, was = (P.tricks ?? []) as string[];
  P.seen = { ...noneSeen(), ...Object.fromEntries(TRICKS.filter((t) => seen[t]).map((t) => [t, seen[t]])) } as Record<Trick, number>;
  P.seen.water = Math.max(P.seen.water, seen.bloom ?? 0, seen.rain ?? 0);
  P.tricks = [...new Set(was.map((t) => (t === 'bloom' || t === 'rain' ? 'water' : t)))].filter((t): t is Trick => (TRICKS as readonly string[]).includes(t));
}

export const petStage = (P: Pick<Pet, 'xp'>): number => (P.xp >= BALANCE.petGrand ? 2 : P.xp >= BALANCE.petYoung ? 1 : 0);

/** Being looked after helps it grow, up to what a day's care can do. */
function care(P: Pet, n: number): void {
  const g = Math.min(n, P.care ?? BALANCE.petCareMost);
  P.care = (P.care ?? BALANCE.petCareMost) - g;
  P.xp += g;
}
/** It has eaten all it wants. */
export const petFull = (P: Pet): boolean => P.need.food >= BALANCE.petFull;

/** Kind (> 0.6), cheeky (< -0.4) or balanced: helpful habits against mischief. */
export function alignment(P: Pet): number {
  return (P.w.help + P.w.plant + P.w.dance) / 3 - P.w.mischief;
}

/** What the sim's pet code needs beyond village Ctx. */
export interface PetCtx extends Ctx {
  /** Where the hand points on the ground (torus), for Follow. */
  handGround: [number, number] | null;
  /** Seconds the hand has it still: it stands and enjoys (or minds) being touched. */
  petting: number;
  /** Throw a villager (monkey mischief): physics or a simple arc takes over. */
  fling(v: Vill, vx: number, vz: number): void;
  /** Tiles whose land just changed: clear their flora, tell the renderer, recheck buildings. */
  reshape(touched: Set<number>): void;
}

const toast = (c: Ctx, msg: string) => c.emit({ k: 'toast', msg });
const sfx = (c: Ctx, id: string) => c.emit({ k: 'sfx', id });
/**
 * The pet makes a sound (audio/voice-lines.json `<kind>_<ev>`: happy, sad, call, eat, play, sleep,
 * cheer), pitched by its growth stage. `fallback` is the synth sfx to play if there's no clip.
 */
const petVoice = (c: Ctx, ev: string, fallback?: string) => {
  const P = c.S.pet!;
  c.emit({ k: 'voice', id: `${P.kind}_${ev}`, x: P.x, y: P.y, who: 0, stage: petStage(P), fallback });
};

/** Centre and radius the pet looks around: its post, the hand, or itself. */
function petCentre(c: PetCtx, P: Pet): [number, number, number] {
  if (P.mode === 'stay' && P.post) return [P.post[0], P.post[1], 6];
  if (P.mode === 'follow' && c.handGround) return [c.handGround[0], c.handGround[1], 6];
  return [P.x, P.y, 14];
}

/** It is on its rope (told to stay, or following): how far from the middle it may go for something. A free creature goes where it likes. */
const rope = (c: PetCtx, P: Pet): number => (P.mode === 'free' || (P.mode === 'follow' && !c.handGround) ? 1e9 : 8);

function nearestV(S: State, x: number, y: number, r: number, f?: (v: Vill) => boolean): Vill | null {
  let best: Vill | null = null, bd = r;
  for (const v of S.vills) {
    if (v.in || (f && !f(v))) continue;
    const d = tdist(v.x, v.y, x, y);
    if (d < bd) {
      bd = d;
      best = v;
    }
  }
  return best;
}

/** No building within `r` tiles of (x, y). */
function clearOf(c: Ctx, x: number, y: number, r: number): boolean {
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (c.bmap[idx(x + dx, y + dy)]) return false;
  return true;
}
/** How much room a creature needs to dance, lie down or sit about, from its middle (at the middling size of each age). */
export const ROOM = [0.5, 0.95, 1.45] as const;
const grownOf = (P: Pet): number => petSize(P) / PET_STAGE_SCALE[petStage(P)]!;
export const roomOf = (P: Pet): number => ROOM[petStage(P)]! * grownOf(P);
/** The nearest open ground to (x, y): dry, and far enough from every wall, trunk and boulder for the whole of it. */
export function openGround(c: Ctx, P: Pet, x: number, y: number): [number, number] {
  const S = c.S, room = roomOf(P), free = (px: number, py: number): boolean => {
    const X = Math.floor(px), Y = Math.floor(py);
    for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) {
      const t = idx(X + i, Y + j), b = c.bmap[t];
      if (b) {
        const [bx, by, g] = girthOf(b);
        if (tdist(px, py, bx, by) < g + room) return false;
      } else if ((S.tree[t] || S.rock[t] || isWater(S, X + i, Y + j)) && tdist(px, py, X + i + 0.5, Y + j + 0.5) < room * 0.75 + 0.2) return false;
    }
    return true;
  };
  if (free(x, y)) return [x, y];
  // the way it is coming from first, so that it doesn't walk round the back of a house to lie down
  const from = Math.atan2(wd(y, P.y), wd(x, P.x));
  for (let r = 0.5; r <= 8; r += 0.5)
    for (let k = 0, n = Math.ceil(r * 6); k < n; k++) {
      const a = from + ((k % 2 ? 1 : -1) * Math.ceil(k / 2) * Math.PI * 2) / n, px = wrap(x + Math.cos(a) * r), py = wrap(y + Math.sin(a) * r);
      if (free(px, py)) return [px, py];
    }
  return [x, y];
}
const nearHomes = (S: State, x: number, y: number, r: number) => S.homes.some((b) => tdist(b.x, b.y, x, y) < r);

/** A gentle, unbuilt slope near homes that the Level trick can smooth (its 3×3 vertices span one step). */
function levelSpot(c: Ctx, x: number, y: number): boolean {
  const S = c.S;
  if (isWater(S, x, y) || tileFlat(S, x, y)) return false;
  let lo = 99, hi = -1;
  for (let dy = 0; dy <= 2; dy++)
    for (let dx = 0; dx <= 2; dx++) {
      const h = S.h[idx(x + dx, y + dy)]!;
      lo = Math.min(lo, h);
      hi = Math.max(hi, h);
    }
  return lo >= 1 && hi - lo <= 1 && clearOf(c, x, y, 3) && nearHomes(S, x, y, 8);
}

/** Shallow sea right by the shore, near homes and away from fishing huts: the Rise trick makes it beach. */
function riseSpot(c: Ctx, x: number, y: number): boolean {
  const S = c.S;
  if (!isWater(S, x, y)) return false;
  let shore = false;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) if (!isWater(S, x + dx, y + dy)) shore = true;
  return shore && clearOf(c, x, y, 3) && nearHomes(S, x, y, 10);
}

/** Where a known trick would do some good around (cx, cy), or null. */
function trickTarget(c: PetCtx, t: Trick, cx: number, cy: number, r: number): { tile: [number, number]; s?: number } | null {
  const S = c.S, H = hearth(S);
  const at = (tile: [number, number] | null) => (tile ? { tile } : null);
  if (t === 'verdant') return at(findTile(c, cx, cy, r, (x, y) => !isWater(S, x, y) && !tileFlat(S, x, y) && !S.tree[idx(x, y)]));
  // (it only plays with fire well away from anybody's home)
  if (t === 'fire') return at(findTile(c, cx, cy, r, (x, y) => !!S.tree[idx(x, y)] && !S.burnt[idx(x, y)] && !S.homes.some((b) => tdist(b.x, b.y, x, y) < 5)));
  if (t === 'heal') {
    const v = S.vills.find((o) => !o.in && o.tribe === 0 && (o.grief > 0 || o.dizzy > 0) && tdist(o.x, o.y, cx, cy) < r) ?? S.vills.find((o) => !o.in && o.tribe === 0 && o.st === 'work' && tdist(o.x, o.y, cx, cy) < r);
    return v ? { tile: [Math.floor(v.x), Math.floor(v.y)] } : null;
  }
  if (t === 'water') {
    const f = S.structs.find((s) => s.k === 'farm' && tdist(s.x, s.y, cx, cy) < r) ?? S.homes.find((b) => tdist(b.x, b.y, cx, cy) < r);
    return f ? { tile: [f.x, f.y] } : null;
  }
  if (t === 'fest') return H && tdist(H.x, H.y, cx, cy) < rope(c, S.pet!) - 1 ? { tile: [wrap(H.x + 1), wrap(H.y + 1)] } : null;
  if (t === 'flat') return at(findTile(c, cx, cy, Math.min(r, 10), (x, y) => levelSpot(c, x, y)));
  if (t === 'isle') return at(findTile(c, cx, cy, Math.min(r, 10), (x, y) => riseSpot(c, x, y)));
  let best: { tile: [number, number]; s: number } | null = null, bd = r;
  for (const s of S.structs)
    if (s.prog < 1 && s.tribe === 0) {
      const d = tdist(s.x, s.y, cx, cy);
      if (d < bd) {
        bd = d;
        best = { tile: [s.x, s.y], s: s.id };
      }
    }
  return best;
}

/**
 * Reshape the land for a trick, but only if no home or building would lose its footing:
 * otherwise the heights are put back and nothing happens. Returns true if the land changed.
 */
export function safeReshape(c: PetCtx, fn: (touched: Set<number>) => void): boolean {
  const S = c.S, before = S.h.slice(), touched = new Set<number>();
  fn(touched);
  if (!touched.size) return false;
  const ok = S.homes.every((b) => tileFlat(S, b.x, b.y)) && S.structs.every((s) => structOk(S, s));
  if (!ok) {
    S.h.set(before);
    return false;
  }
  c.reshape(touched);
  return true;
}

/** Level trick: smooth the 2×2 tiles at (x, y) to their most common corner height. */
export function petLevel(c: PetCtx, x: number, y: number): boolean {
  const S = c.S, verts: [number, number][] = [], cnt = new Map<number, number>();
  for (let dy = 0; dy <= 2; dy++)
    for (let dx = 0; dx <= 2; dx++) {
      verts.push([x + dx, y + dy]);
      const h = S.h[idx(x + dx, y + dy)]!;
      cnt.set(h, (cnt.get(h) ?? 0) + 1);
    }
  let tgt = 1, bc = -1;
  for (const [h, n] of cnt) if (n > bc || (n === bc && h > tgt)) [tgt, bc] = [h, n];
  return safeReshape(c, (touched) => setVertices(S, verts, Math.max(1, tgt), touched));
}

/** Rise trick: lift one tile of shallow sea into a beach. */
export function petRise(c: PetCtx, x: number, y: number): boolean {
  const S = c.S, verts: [number, number][] = [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]];
  return safeReshape(c, (touched) => setVertices(S, verts.filter(([vx, vy]) => S.h[idx(vx, vy)]! < 1), 1, touched));
}

/** How far out the walls of a pen's barn are from its middle. */
const BARN = 0.72;
/** The barn of a pen, as something to walk round: its middle and how far out its walls are. */
const barnOf = (pen: Struct): [number, number, number] => [wrap(centreX(pen) - Math.sin(wayOf(pen)) * 0.5), wrap(centreY(pen) - Math.cos(wayOf(pen)) * 0.5), BARN];
/** How far from the middle of the barn it lies: a little one in the straw, one too big for it clear of the walls. */
const bedOut = (P: Pet): number => (petStage(P) ? BARN + bulkOf(P) + 0.06 : 0.16);
/** The ways round the barn a bed could be, the yard in front first. */
const BED_WAYS = [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9, 2.6, -2.6, Math.PI] as const;

/** Where it lies down in its pen: whole inside the barn, or whole outside it, and clear of what else stands near. */
export function penBed(c: Ctx, P: Pet, pen: Struct): [number, number] {
  const S = c.S, st = petStage(P), way = wayOf(pen), [bx, by] = barnOf(pen), far = bedOut(P), big = bulkOf(P);
  const at = (a: number): [number, number] => [wrap(bx + Math.sin(way + a) * far), wrap(by + Math.cos(way + a) * far)];
  if (!st) return at(0);
  let best = at(0), least = Infinity;
  for (const a of BED_WAYS) {
    const [x, y] = at(a);
    let bad = 0;
    const seen = new Set<unknown>([pen]);
    for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) {
      const X = Math.floor(x) + i, Y = Math.floor(y) + j, t = idx(X, Y), b = c.bmap[t];
      if (tdist(X + 0.5, Y + 0.5, x, y) < big && (S.tree[t] || S.rock[t] || isWater(S, X, Y))) bad += 0.5;
      if (!b || seen.has(b)) continue;
      seen.add(b);
      const [hx, hy, g] = girthOf(b);
      bad += Math.max(0, g + big - tdist(x, y, hx, hy)) * 2;
    }
    if (bad < least - 0.01) [least, best] = [bad, [x, y]];
    if (!bad) break;
  }
  return best;
}

/** The pet is in its pen: in the barn, or lying beside it. */
function penNear(S: State, P: Pet, [x, y]: [number, number] = [P.x, P.y]): boolean {
  const pen = builtPen(S), st = petStage(P);
  if (!pen) return false;
  const [bx, by] = barnOf(pen);
  return tdist(bx, by, x, y) < (st ? bedOut(P) + 0.5 : 1.7);
}
/** Where a stake holds it when told to stay. At home in its pen it needs none: a post driven through its own bed looks daft. */
export const stakeOf = (S: State, P: Pet): [number, number] | null => (P.mode === 'stay' && P.post && !penNear(S, P, [P.post[0], P.post[1]]) ? [P.post[0], P.post[1]] : null);
const STRUCTS_NAME = (S: State, id: number | undefined) => {
  const s = structById(S, id ?? null);
  return s ? STRUCTS[s.k].name.toLowerCase() : 'building';
};

/** Choose a target for an action and start walking to it (the prototype's startAct). */
export function startAct(c: PetCtx, id: PetActId): void {
  const S = c.S, P = S.pet!, R = c.rng, [cx, cy, r] = petCentre(c, P), H = hearth(S), k = P.kind;
  const land = (x: number, y: number) => !isWater(S, x, y);
  const a: PetAct = { id, ph: 'go', tx: P.x, ty: P.y, t: 2, go: 0, tile: [Math.floor(P.x), Math.floor(P.y)] };
  let tgt: [number, number] | null = null;
  // A trick, if the pet knows one that would help around here
  if (id === 'help' && P.tricks.length && petStage(P) >= 1 && P.trickCD <= 0 && R.next() < 0.6) {
    const opts: [Trick, { tile: [number, number]; s?: number }][] = [];
    for (const t of P.tricks) {
      if (!inPlay(t)) continue;
      const o = trickTarget(c, t, cx, cy, r);
      if (o) opts.push([t, o]);
    }
    const pick = opts.length ? opts[R.int(opts.length)]! : null;
    if (pick) {
      a.id = 'trick';
      a.trick = pick[0];
      a.s = pick[1].s;
      a.t = 3;
      tgt = pick[1].tile;
    }
  }
  if (tgt) {
    /* a trick */
  } else if (id === 'eat') {
    if (k === 'monkey') tgt = findTile(c, cx, cy, r, (x, y) => S.tree[idx(x, y)]! > 0);
    else if (k === 'chicken') tgt = findTile(c, cx, cy, r, (x, y) => c.crops.has(idx(x, y)) || S.flower[idx(x, y)]! > 0);
    else tgt = findTile(c, cx, cy, r, (x, y) => S.flower[idx(x, y)]! > 0);
    if (!tgt && S.food > 10) {
      // the Hearth's store, or the trough in the pen, whichever is nearer
      const feed = [H, builtPen(S)].filter((s): s is NonNullable<typeof s> => !!s && tdist(s.x, s.y, cx, cy) < Math.min(r + 4, rope(c, P)))
        .sort((p, q) => tdist(p.x, p.y, P.x, P.y) - tdist(q.x, q.y, P.x, P.y))[0];
      if (feed) {
        tgt = [feed.x, feed.y];
        a.store = true;
      }
    }
    if (!tgt) tgt = findTile(c, cx, cy, r, (x, y) => land(x, y) && !c.bmap[idx(x, y)]);
    a.t = 5;
  } else if (id === 'sleep') {
    const pen = builtPen(S), post = P.mode === 'stay' ? P.post : null;
    if (pen && tdist(centreX(pen), centreY(pen), P.x, P.y) < 30 && (!post || tdist(centreX(pen), centreY(pen), post[0], post[1]) < 8)) {
      tgt = [pen.x, pen.y];
      a.pen = true;
    } else tgt = nightF(S.t) > 0.5 && H && tdist(H.x, H.y, P.x, P.y) < 12 && tdist(H.x, H.y, cx, cy) < rope(c, P) - 1 ? [wrap(H.x + 1), wrap(H.y + 1)] : [Math.floor(P.x), Math.floor(P.y)];
    a.t = 999;
  } else if (id === 'play') {
    const v = nearestV(S, cx, cy, r, (o) => o.type !== 'worker');
    if (v) {
      a.v = v.id;
      tgt = [Math.floor(v.x), Math.floor(v.y)];
    }
    a.t = 8;
  } else if (id === 'help') {
    if (k === 'sheep') {
      let bd = rope(c, P);
      for (const s of S.structs)
        if (s.k === 'farm' && s.prog >= 1) {
          const d = tdist(s.x, s.y, cx, cy);
          if (d < bd) {
            bd = d;
            tgt = [s.x, s.y];
            a.s = s.id;
          }
        }
      if (!tgt) {
        const b = S.homes.find((o) => tdist(o.x, o.y, cx, cy) < r);
        if (b) {
          tgt = [b.x, b.y];
          a.b = b.id;
        }
      }
    } else if (k === 'monkey') tgt = findTile(c, cx, cy, r, (x, y) => S.tree[idx(x, y)]! > 0);
    // (an egg is laid by the Hearth, or where it was told to stay)
    else tgt = H && tdist(H.x, H.y, cx, cy) < rope(c, P) - 1 ? [H.x, H.y] : findTile(c, cx, cy, Math.min(r, 4), (x, y) => land(x, y) && !c.bmap[idx(x, y)]);
    a.t = 3;
  } else if (id === 'plant') {
    tgt = findTile(c, cx, cy, Math.min(r, 8), (x, y) => land(x, y) && !tileFlat(S, x, y));
    a.t = 3.4;
  } else if (id === 'dance') {
    let bc = 0;
    for (const b of S.homes) {
      if (tdist(b.x, b.y, cx, cy) > r) continue;
      const n = S.homes.filter((o) => tdist(o.x, o.y, b.x, b.y) < 4).length;
      if (n > bc) {
        bc = n;
        tgt = [wrap(b.x + 1), wrap(b.y + 1)];
      }
    }
    a.t = 9;
  } else if (id === 'mischief') {
    if (k === 'sheep') tgt = findTile(c, cx, cy, r, (x, y) => c.crops.has(idx(x, y))) ?? findTile(c, cx, cy, r, (x, y) => S.flower[idx(x, y)]! > 0);
    else if (k === 'monkey') {
      const v = nearestV(S, cx, cy, r, (o) => o.type !== 'worker' || R.next() < 0.3);
      if (v) {
        a.v = v.id;
        tgt = [Math.floor(v.x), Math.floor(v.y)];
      }
    } else {
      const cand = S.homes.filter((b) => b.pop >= 2 && tdist(b.x, b.y, cx, cy) < r);
      const b = cand[R.int(Math.max(1, cand.length))];
      if (b) {
        // up to the wall, a beak's length off
        a.b = b.id;
        tgt = [b.x, b.y];
        a.reach = girthOf(b)[2] + 0.42 * petSize(P);
      }
    }
    a.t = 2.5;
  } else if (id === 'poop') {
    tgt = [Math.floor(P.x), Math.floor(P.y)];
    a.t = 2;
  } else if (id === 'wander') {
    tgt = findTile(c, cx, cy, Math.min(r, 6), land);
    a.t = 1 + R.next() * 3;
  }
  if (!tgt) {
    if (id !== 'wander') return startAct(c, 'wander');
    tgt = [Math.floor(P.x), Math.floor(P.y)];
  }
  a.tx = wrap(tgt[0] + 0.5);
  a.ty = wrap(tgt[1] + 0.5);
  const pen = a.pen ? builtPen(S) : undefined;
  if (pen) {
    [a.tx, a.ty] = penBed(c, P, pen);
  }
  // room for the whole of it to dance, lie down or stand about
  else if (id === 'dance' || id === 'sleep' || id === 'wander') [a.tx, a.ty] = openGround(c, P, id === 'sleep' && tgt[0] === Math.floor(P.x) && tgt[1] === Math.floor(P.y) ? P.x : a.tx, id === 'sleep' && tgt[0] === Math.floor(P.x) && tgt[1] === Math.floor(P.y) ? P.y : a.ty);
  a.tile = tgt;
  P.act = a;
}

/** The action is done: apply its effect (the prototype's finishAct). Returns 'keep' to continue. */
export function finishAct(c: PetCtx, a: PetAct): 'keep' | void {
  const S = c.S, P = S.pet!, k = P.kind, n = P.need, R = c.rng, [tx, ty] = a.tile, st = petStage(P);
  if (a.step && (a.id === 'mischief' || a.id === 'sleep')) return; // it has had its laugh, or is on its feet
  let msg: string | null = null;
  const t = idx(tx, ty);
  if (a.id === 'eat') {
    fatten(P, 60);
    n.food = Math.min(100, n.food + 60);
    if (a.store) S.food = Math.max(0, S.food - 5);
    else if (S.flower[t]) {
      S.flower[t] = 0;
      c.emit({ k: 'flora', tiles: [t] });
    }
    if (k === 'chicken' && c.crops.has(t)) S.food = Math.max(0, S.food - 1);
    petVoice(c, 'eat');
    if (R.next() < 0.6) P.poop = 15 + R.next() * 15;
  } else if (a.id === 'play') {
    n.fun = Math.min(100, n.fun + 45);
    voice(c, 'petplay', P.x, P.y, a.v ?? 0);
    petVoice(c, 'play');
    givePower(S, 2);
    awe(c, 'petplay', P.x, P.y, 6, BALANCE.awe.pet, 1);
    for (const v of S.vills)
      if (!v.in && tdist(v.x, v.y, P.x, P.y) < 2) {
        v.wave = 1.5;
        spark(c, v.x, v.y, 'heart', 1);
      }
  } else if (a.id === 'help') {
    if (k === 'sheep') {
      const s = structById(S, a.s ?? null), b = homeById(S, a.b ?? null);
      if (s) {
        s.fert = BALANCE.fertSeconds * bodyMight(P);
        msg = `${P.name} fertilised the farm`;
      } else if (b) {
        b.grow = Math.min(3, b.grow + 1);
        msg = `${P.name} cheered up a family`;
      }
      spark(c, P.x, P.y, 'spark', 6);
    } else if (k === 'monkey' && st === 0) {
      S.wood += bodyMight(P);
      S.stat.woodIn += bodyMight(P);
      msg = `${P.name} brought back a stick`;
      spark(c, P.x, P.y, 'spark', 3);
    } else if (k === 'monkey') {
      if (!a.step) {
        if (!S.tree[t]) return;
        S.tree[t] = 0;
        c.emit({ k: 'flora', tiles: [t] });
        P.carry = 1;
        const [cx, cy] = petCentre(c, P);
        const d = S.structs.filter((s) => (s.k === 'hearth' || s.k === 'lumber') && tdist(centreX(s), centreY(s), cx, cy) < rope(c, P)).sort((p, q) => tdist(p.x, p.y, P.x, P.y) - tdist(q.x, q.y, P.x, P.y))[0];
        if (d) {
          P.act = { ...a, step: 1, ph: 'go', tx: wrap(centreX(d)), ty: wrap(centreY(d) + sizeOf(d) / 2 + 0.2), tile: [d.x, d.y], t: 1.5, go: 0 };
          return 'keep';
        }
        // (no store within its rope: people come for the wood)
      }
      P.carry = null;
      const g = (st === 2 ? 6 : 4) * bodyMight(P);
      S.wood += g;
      S.stat.woodIn += g;
      msg = `${P.name} fetched wood`;
      spark(c, P.x, P.y, 'spark', 6);
    } else {
      const g = (st === 2 ? 1.5 : st === 0 ? 0.5 : 1) * bodyMight(P);
      givePower(S, 12 * g);
      S.food += 4 * g;
      msg = st === 0 ? `${P.name} laid a tiny egg` : `${P.name} laid a golden egg`;
      spark(c, P.x, P.y, 'spark', 8);
    }
  } else if (a.id === 'sleep' && a.pen) {
    const pen = builtPen(S);
    if (pen && penNear(S, P)) {
      // the bedding goes on the fields: farms near the pen yield double for a while
      let n = 0;
      for (const s of S.structs)
        if (s.k === 'farm' && s.prog >= 1 && tdist(s.x, s.y, pen.x, pen.y) <= BALANCE.penFertR) {
          s.fert = Math.max(s.fert, BALANCE.fertSeconds);
          n++;
        }
      P.poop = 0;
      if (n) {
        msg = `${P.name}'s bedding fertilised ${n === 1 ? 'a farm' : n + ' farms'}`;
        spark(c, centreX(pen), centreY(pen), 'spark', 6);
      }
    }
  } else if (a.id === 'trick' && a.trick) {
    let did = true;
    if (a.trick === 'water') rain(c, tx, ty, 18);
    else if (a.trick === 'fest') festival(c, 20);
    else if (a.trick === 'heal' || a.trick === 'fire' || a.trick === 'verdant') petCast(c, a.trick, tx + 0.5, ty + 0.5);
    else if (a.trick === 'flat') did = petLevel(c, tx, ty);
    else if (a.trick === 'isle') did = petRise(c, tx, ty);
    else {
      const s = structById(S, a.s ?? null);
      did = !!s && s.prog < 1;
      if (s && did) {
        s.prog = Math.min(1, s.prog + BALANCE.petBuild * (st === 2 ? 1.4 : 1) * bodyMight(P));
        if (s.prog >= 1) finish(c, s);
      }
    }
    if (did) {
      P.trickCD = BALANCE.trickCooldown;
      msg = a.trick === 'build' ? `${P.name} helped build the ${STRUCTS_NAME(S, a.s)}!` : `${P.name} cast ${TRICK_NAME[a.trick]}!`;
      spark(c, P.x, P.y, 'spark', 10);
      sfx(c, 'magic');
    } else P.trickCD = 15;
    P.last = { id: 'help', t: S.t };
  } else if (a.id === 'plant') {
    bloom(c, tx + 0.5, ty + 0.5, 2, true);
    msg = `${P.name} planted a grove`;
  } else if (a.id === 'dance') {
    S.cheers.push({ x: tx, y: ty, t: 25 });
    petVoice(c, 'play');
    givePower(S, 3);
    awe(c, 'petdance', P.x, P.y, 9, BALANCE.awe.pet, 1);
    msg = `${P.name} danced for the village`;
  } else if (a.id === 'mischief') {
    if (k === 'sheep') {
      if (c.crops.has(t)) {
        S.food = Math.max(0, S.food - 8);
        msg = `${P.name} nibbled the crops!`;
      } else {
        S.flower[t] = 0;
        c.emit({ k: 'flora', tiles: [t] });
        msg = `${P.name} trampled the flowers`;
      }
      fatten(P, 25);
      n.food = Math.min(100, n.food + 25);
    } else if (k === 'monkey') {
      const v = S.vills.find((o) => o.id === a.v);
      if (v && !v.in && tdist(v.x, v.y, P.x, P.y) < 2) {
        const ang = P.face + (R.next() - 0.5) * 0.8; // overarm, the way it's facing
        c.fling(v, Math.cos(ang) * 5, Math.sin(ang) * 5);
        msg = `${P.name} threw a villager!`;
      }
    } else {
      const b = homeById(S, a.b ?? null);
      if (b && b.pop >= 2) {
        for (const v of S.vills.filter((o) => o.home === b.id && o.in && years(S, o) >= TODDLER).slice(0, 2)) {
          stepOut(v, b);
          v.dizzy = 1.5;
        }
        msg = `${P.name} pecked villagers out of a hut!`;
      }
    }
    n.fun = Math.min(100, n.fun + 30);
    spark(c, P.x, P.y, 'bang', 1);
  } else if (a.id === 'poop') S.poos.push({ x: P.x, y: P.y, t: 30 });
  if (a.id === 'trick' && P.trickCD === BALANCE.trickCooldown) awe(c, 'trick', P.x, P.y, 10, BALANCE.awe.trick, 1);
  else if (a.id === 'help' || a.id === 'mischief') awe(c, 'pet' + a.id, P.x, P.y, 6, BALANCE.awe.pet * 0.7, a.id === 'help' ? 1 : -1);
  // the Red tribe notice: a kind pet impresses them, a naughty one puts them off
  if (a.id === 'dance' || a.id === 'play' || (a.id === 'trick' && P.trickCD === BALANCE.trickCooldown)) impress(c, P.x, P.y, 6, BALANCE.impressPet, 'pet' + a.id);
  else if (a.id === 'mischief') impress(c, P.x, P.y, 6, -BALANCE.impressPet);
  if (!a.taught && (HABITS as readonly string[]).includes(a.id)) P.last = { id: a.id as Habit, t: S.t };
  if (msg) toast(c, msg);
  if (a.id !== 'mischief' && a.id !== 'sleep') return;
  P.act = { ...a, step: 1, ph: 'do', t: a.id === 'sleep' ? BALANCE.petRise[P.stage]! : BALANCE.petGloat };
  return 'keep';
}

/** One pet step (the prototype's stepPet). */
export function stepPet(c: PetCtx, dt: number): void {
  const S = c.S, P = S.pet;
  if (!P) return;
  const R = c.rng, n = P.need, night = nightF(S.t);
  P.px = P.x;
  P.py = P.y;
  P.age += dt;
  stepBody(P, dt, c.petting > 0);
  P.xp += dt * BALANCE.petAge;
  P.care = Math.min(BALANCE.petCareMost, (P.care ?? BALANCE.petCareMost) + dt * BALANCE.petCare);
  if (P.trickCD > 0) P.trickCD -= dt;
  if (c.petting > 0) {
    // under the hand: it stands still for it
    c.petting -= dt;
    P.mv = false;
    if (P.act?.id !== 'sleep') return;
  }
  const st = petStage(P);
  if (st !== P.stage) {
    P.stage = st;
    if (st > 0) {
      toast(c, `${P.name} has grown! Now ${STAGES[st]!.toLowerCase()}`);
      spark(c, P.x, P.y, 'spark', 14);
      sfx(c, 'magic');
      petVoice(c, 'cheer');
    }
  }
  const a0 = P.act;
  n.food = Math.max(0, n.food - dt * 0.2);
  n.fun = Math.max(0, n.fun - dt * 0.17);
  const asleep = !!a0 && a0.id === 'sleep' && a0.ph === 'do' && !a0.step, inPen = asleep && !!a0.pen && penNear(S, P);
  n.energy = clamp(n.energy + dt * (asleep ? BALANCE.petSleep * (inPen ? BALANCE.penRest : 1) : -0.14 * bodyTires(P)), 0, 100);
  P.love += (50 - P.love) * dt * 0.0015;
  if (inPen) P.love = Math.min(100, P.love + BALANCE.penLove * dt);
  if (P.poop > 0 && (P.poop -= dt) <= 0 && (!a0 || a0.id === 'wander')) startAct(c, 'poop');
  const hg = c.handGround;
  if (P.mode === 'follow' && hg && (!P.act || P.act.id === 'wander' || P.act.id === 'follow') && tdist(P.x, P.y, hg[0], hg[1]) > arm(P, { id: 'follow' }) + 1.4)
    P.act = { id: 'follow', ph: 'go', tx: hg[0], ty: hg[1], t: 0.1, tile: [Math.floor(hg[0]), Math.floor(hg[1])], go: 0 };
  if (!P.act && (P.calm ?? 0) > 0) {
    // between one thing and the next it stands about, looks round, stretches and scratches
    P.calm! -= dt;
    P.mv = false;
    greet(c, P, dt);
    return;
  }
  if (!P.act) {
    if (n.food < 30) startAct(c, 'eat');
    else if (n.energy < 22 || (night > 0.6 && n.energy < 85)) startAct(c, 'sleep');
    else if (n.fun < 25) startAct(c, 'play');
    else {
      const opts: [PetActId, number][] = HABITS.map((h) => [h, P.w[h] * (h === 'mischief' && P.love < 30 ? 1.6 : 1)]);
      opts.push(['wander', 1.4]);
      let s = opts.reduce((q, o) => q + o[1], 0) * R.next();
      for (const [h, wt] of opts) {
        s -= wt;
        if (s <= 0) {
          startAct(c, h);
          break;
        }
      }
      if (!P.act) startAct(c, 'wander');
    }
  }
  const A = P.act!;
  if (A.id === 'follow' && P.mode === 'follow' && hg) {
    A.tx = hg[0];
    A.ty = hg[1];
  }
  if ((A.id === 'play' || (A.id === 'mischief' && P.kind === 'monkey')) && A.v !== undefined && A.ph === 'go') {
    const v = S.vills.find((o) => o.id === A.v);
    const [mx, my] = petCentre(c, P);
    if (v && tdist(v.x, v.y, mx, my) < rope(c, P)) {
      A.tx = v.x;
      A.ty = v.y;
    }
  }
  if (A.ph === 'go') {
    A.go += dt;
    const dx = wd(P.x, A.tx), dy = wd(P.y, A.ty), d = Math.hypot(dx, dy);
    P.mv = d > 0.1;
    if (d < arm(P, A) || A.go > 45) {
      if (A.id === 'follow') {
        P.act = null;
        P.mv = false;
        return;
      }
      A.ph = 'do';
      P.mv = false;
      // square up to what it's about to do
      if (d > 0.05 && (A.id === 'eat' || A.id === 'mischief' || A.id === 'help' || A.id === 'play')) P.face = Math.atan2(dy, dx);
      if (A.id === 'mischief' || A.id === 'help') petVoice(c, 'call', P.kind);
      else if (A.id === 'sleep') petVoice(c, 'sleep');
    } else {
      const sp = PETS[P.kind].speed * [0.8, 1, 1.15][petStage(P)]! * bodyPace(P) * (A.id === 'follow' ? 1.7 : 1), k = Math.min(1, (sp * dt) / d);
      const to = roundabout(c, P, A, P.x + dx * k, P.y + dy * k, sp * dt);
      if (!to) {
        // as near as it can get without walking through a wall
        P.face = Math.atan2(dy, dx);
        P.mv = false;
        if (A.id === 'follow') P.act = null;
        else A.ph = 'do';
        return;
      }
      const [nx, ny] = to;
      P.face = Math.atan2(wd(P.y, ny), wd(P.x, nx));
      if (isWater(S, Math.floor(nx), Math.floor(ny)) && !isWater(S, Math.floor(P.x), Math.floor(P.y))) {
        P.act = null;
        P.mv = false;
        return;
      }
      P.x = wrap(nx);
      P.y = wrap(ny);
    }
  } else {
    A.t -= dt;
    if (A.id === 'mischief' && P.kind === 'monkey' && !A.step) {
      // whoever it has its eye on is rooted to the spot, and then in its fist
      const v = S.vills.find((o) => o.id === A.v);
      if (v && !v.in && tdist(v.x, v.y, P.x, P.y) < 2) {
        v.dizzy = Math.max(v.dizzy, 0.3);
        if (A.t <= SNATCH) {
          v.x = v.px = P.x;
          v.y = v.py = P.y;
        }
      }
    }
    if (A.id === 'sleep' && !A.step) {
      if (R.next() < dt * 0.8) spark(c, P.x, P.y, 'zzz', 1);
      if (n.energy >= 99 || (night < 0.3 && n.energy > 70)) A.t = 0;
    }
    if (A.id === 'dance' && R.next() < dt * 3) spark(c, P.x + (R.next() - 0.5), P.y + (R.next() - 0.5), 'note', 1);
    if (A.id === 'play' && R.next() < dt * 2) spark(c, P.x, P.y, 'heart', 1);
    if (A.t <= 0 && finishAct(c, A) !== 'keep') {
      P.act = null;
      // it doesn't stand about half inside a wall: a step or two to open ground first
      if (!A.aside && !A.pen && inWall(c, P)) {
        const [ox, oy] = openGround(c, P, P.x, P.y);
        P.act = { id: 'wander', ph: 'go', tx: ox, ty: oy, t: 0.1, tile: [Math.floor(ox), Math.floor(oy)], go: 0, aside: true };
        return;
      }
      const [least, most] = BALANCE.petCalm;
      P.calm = (least + (most - least) * R.next()) * [0.9, 1.05, 1.3][petStage(P)]! * (A.id === 'wander' && !A.aside ? 0.6 : A.id === 'poop' ? 0.2 : 1);
    }
  }
  greet(c, P, dt);
}

/** Some of its body is inside a building. */
function inWall(c: PetCtx, P: Pet): boolean {
  for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) {
    const b = c.bmap[idx(Math.floor(P.x) + i, Math.floor(P.y) + j)];
    if (!b || (b.kind === 'struct' && b.k === 'pen')) continue;
    const [bx, by, g] = girthOf(b);
    if (tdist(P.x, P.y, bx, by) < g + bulkOf(P)) return true;
  }
  return false;
}

/** Villagers wave at the pet as it passes. */
function greet(c: PetCtx, P: Pet, dt: number): void {
  const S = c.S, R = c.rng;
  for (const v of S.vills)
    if (!v.in && v.type !== 'worker' && v.dizzy <= 0 && tdist(v.x, v.y, P.x, P.y) < 1.6 && R.next() < dt * 0.5) {
      v.wave = 1;
      v.face = Math.atan2(wd(v.y, P.y), wd(v.x, P.x));
    }
}

/** The tile whose tree a grown monkey has its arms round, or −1. */
export function petPulls(S: State): number {
  const P = S.pet, A = P?.act;
  return P?.kind === 'monkey' && A?.id === 'help' && A.ph === 'do' && !A.step && petStage(P) > 0 ? idx(A.tile[0], A.tile[1]) : -1;
}

/** The villager in the monkey's fist (its id), about to be thrown. */
export function petHolds(S: State): number | null {
  const P = S.pet, A = P?.act;
  if (P?.kind !== 'monkey' || A?.id !== 'mischief' || A.ph !== 'do' || A.step || A.t > SNATCH || A.v === undefined) return null;
  const v = S.vills.find((o) => o.id === A.v);
  return v && !v.in && tdist(v.x, v.y, P.x, P.y) < 0.1 ? v.id : null;
}

/** The habit a stroke or scold right now would teach: what it's doing, or did in the last 20 s. */
export function lesson(S: State): Habit | null {
  const P = S.pet;
  if (!P) return null;
  if (P.act && (HABITS as readonly string[]).includes(P.act.id) && P.act.ph === 'do') return P.act.taught ? null : P.act.id as Habit;
  return P.last && S.t - P.last.t < BALANCE.teachWindow ? P.last.id : null;
}

/** How much of the time to teach it that is left: 1 while it is still at it, 0 when there is nothing to teach. */
export function lessonLeft(S: State): number {
  const P = S.pet;
  if (!lesson(S)) return 0;
  return P!.act?.ph === 'do' && (HABITS as readonly string[]).includes(P!.act.id) ? 1 : 1 - (S.t - P!.last!.t) / BALANCE.teachWindow;
}
/** A scold now would be for nothing: it has done nothing lately, and hasn't just been told about something. */
export const wronged = (S: State): boolean => !lesson(S) && (S.pet?.told === undefined || S.t - S.pet.told > BALANCE.teachWindow);

/** How strong a habit would be after a stroke or scold: L = species learn rate, ×1.3 for babies, `how` much of a stroke. */
export function taught(P: Pet, h: Habit, good: boolean, how = 1): number {
  const L = PETS[P.kind].learn * (petStage(P) === 0 ? 1.3 : 1) * how;
  return good ? Math.min(5, P.w[h] * (1 + 0.4 * L)) : Math.max(0.1, P.w[h] * Math.max(0.2, 1 - 0.35 * L));
}

/** How keen it is on a habit, −1 (never) to 1 (all the time), 0 as it was born. */
export const keen = (w: number) => (w >= 1 ? Math.min(1, Math.log(w) / Math.log(5)) : Math.max(-1, Math.log(w) / Math.log(10)));

/**
 * Stroke (good) or scold (bad). Within 20 s of a habit, it strengthens or weakens that
 * habit (the prototype's teach): ×(1 + 0.4·L) or ×(1 − 0.35·L), L = species learn rate,
 * ×1.3 for babies. `how` is how much of a stroke it was (a long rub teaches up to 1.5×).
 * Each thing it does can be taught once. Returns the habit taught, if any.
 */
export function teach(c: PetCtx, good: boolean, how = 1): Habit | null {
  const S = c.S, P = S.pet;
  if (!P) return null;
  const recent = good && how < 0.5 ? null : lesson(S), unfair = wronged(S);
  if (recent) {
    P.told = S.t;
    if (P.act?.id === recent && P.act.ph === 'do') P.act.taught = true; // (one it is only setting out to do is a new lesson)
  }
  if (recent) c.emit({ k: 'lesson', habit: recent, good, was: P.w[recent], now: taught(P, recent, good, how) });
  if (good) {
    care(P, 3 * how);
    P.love = Math.min(100, P.love + 8 * how);
    P.need.fun = Math.min(100, P.need.fun + 6);
    S.stat.strokes++;
    spark(c, P.x, P.y, 'heart', 4);
    sfx(c, 'pet');
    petVoice(c, 'happy');
    if (recent) {
      P.w[recent] = taught(P, recent, true, how);
      if (recent !== 'mischief') S.stat.taught++;
      P.last = null;
    }
  } else {
    P.love = Math.max(0, P.love - (recent === 'mischief' ? 2 : 7) * Math.min(1, how));
    spark(c, P.x, P.y, 'puff', 3);
    sfx(c, 'scold');
    petVoice(c, 'sad');
    if (recent) {
      P.w[recent] = taught(P, recent, false, how);
      P.last = null;
    } else if (unfair && how >= 1) toast(c, `${P.name} looks hurt. It wasn't doing anything wrong`);
  }
  if (P.act && P.act.id === 'sleep') P.act = P.act.ph === 'do' ? { ...P.act, step: 1, t: BALANCE.petRise[P.stage]! } : null;
  return recent;
}

/** The pet watches a blessing cast within 10 tiles: two sightings teach it the trick. */
export function watchLearn(c: PetCtx, id: Trick, vx: number, vy: number): void {
  const S = c.S, P = S.pet;
  if (!P || !inPlay(id) || tdist(P.x, P.y, vx, vy) > 10) return;
  const h: Habit = id === 'verdant' || id === 'water' ? 'plant' : id === 'fire' ? 'mischief' : 'help';
  P.w[h] = Math.min(5, P.w[h] + 0.15 * PETS[P.kind].learn);
  care(P, 2);
  P.seen[id] = (P.seen[id] ?? 0) + 1;
  const nm = TRICK_NAME[id], build = id === 'build';
  if (P.seen[id] >= 2 && !P.tricks.includes(id)) {
    P.tricks.push(id);
    P.trickCD = Math.min(P.trickCD, 20);
    toast(c, (build ? `${P.name} learned to help build!` : `${P.name} learned to cast ${nm}!`) + (petStage(P) < 1 ? ' It can use it once it grows' : ''));
    sfx(c, 'magic');
    petVoice(c, 'cheer');
    spark(c, P.x, P.y, 'spark', 12);
  } else if (!P.tricks.includes(id))
    toast(c, build ? `${P.name} watched you build. Once more and it will learn to help` : `${P.name} watched you cast ${nm}. Once more and it will learn it`);
  else if (!build) toast(c, `${P.name} watched you and learned`);
}

/** Feed from the store (the pet card's Feed button). */
export function feedPet(c: PetCtx): boolean {
  const S = c.S, P = S.pet;
  if (!P) return false;
  if (S.food < 8) {
    toast(c, 'Needs 8 food from the store');
    return false;
  }
  if (petFull(P)) {
    toast(c, `${P.name} is full, and turns its nose up`);
    return false;
  }
  S.food -= 8;
  fatten(P, 50);
  P.need.food = Math.min(100, P.need.food + 50);
  care(P, 5);
  P.love = Math.min(100, P.love + 3);
  spark(c, P.x, P.y, 'heart', 3);
  petVoice(c, 'eat', P.kind);
  toast(c, `${P.name} gobbles a basket of food`);
  return true;
}

/** Droppings fertilise: flowers bloom, and sometimes a sapling takes. */
export function stepPoos(c: Ctx, dt: number): void {
  const S = c.S;
  for (const p of S.poos) {
    p.t -= dt;
    if (p.t <= 0) {
      bloom(c, p.x, p.y, 1.2, false);
      const x = Math.floor(p.x), y = Math.floor(p.y), t = idx(x, y);
      if (c.rng.next() < 0.5 && !c.bmap[t] && !S.rock[t] && c.net.dist[t]! > ROAD.verge && !tileFlat(S, x, y) && !isWater(S, x, y)) {
        S.tree[t] = 1;
        c.emit({ k: 'flora', tiles: [t] });
      }
    }
  }
  S.poos = S.poos.filter((p) => p.t > 0);
}


/** How near it has to come: a giant stands back from your hand, and from the villagers it plays with. */
const arm = (P: Pet, { id, step, reach }: Pick<PetAct, 'id' | 'step' | 'reach'>): number => {
  const k = petSize(P);
  if (reach) return reach;
  // an arm's length from the tree it pulls up, and from whoever it snatches; a snout's from what it nibbles
  if (P.kind === 'monkey' && id === 'help' && !step && petStage(P) > 0) return 0.3 * k;
  if (id === 'mischief') return 0.45 * k;
  if (id === 'eat' || (id === 'help' && P.kind === 'monkey' && !step)) return Math.max(0.35, 0.4 * k);
  return 0.35 + (id === 'follow' ? 0.9 * k : id === 'play' ? 0.25 * (k - 1) : 0);
};

/** How much room its body takes, at the middling size of each age. */
export const BULK = [0.3, 0.6, 1.05] as const;
export const bulkOf = (P: Pet): number => BULK[petStage(P)]! * grownOf(P);

/**
 * Its next step from here towards (nx, ny), going round any building in the way. Null when what it wants
 * is in that building: it has arrived at the wall. (While it is little it does go into its pen's barn, to sleep.)
 */
export function roundabout(c: PetCtx, P: Pet, A: PetAct, nx: number, ny: number, step: number): [number, number] | null {
  const X = Math.floor(nx), Y = Math.floor(ny);
  // shoulders through a gap that's too tight for it, rather than get stuck
  for (const room of [bulkOf(P), bulkOf(P) * 0.3]) {
    let hit: [number, number, number] | null = null, n = 0;
    const seen = new Set<unknown>();
    for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) {
      const b = c.bmap[idx(X + i, Y + j)];
      const pen = b?.kind === 'struct' && b.k === 'pen' ? b : null;
      if (!b || seen.has(b) || (pen && petStage(P) === 0)) continue;
      seen.add(b);
      const [bx, by, g] = pen ? barnOf(pen) : girthOf(b), R = g + room;
      if (tdist(nx, ny, bx, by) >= R) continue;
      if (tdist(A.tx, A.ty, bx, by) < R) {
        if (tdist(P.x, P.y, bx, by) > R - 0.3) return null;
        continue;
      }
      hit = [bx, by, R];
      n++;
    }
    if (!hit) return [nx, ny];
    if (n > 1) continue;
    const [cx, cy, R] = hit, d = tdist(P.x, P.y, cx, cy), a = Math.atan2(wd(cy, P.y), wd(cx, P.x)), to = Math.atan2(wd(cy, A.ty), wd(cx, A.tx));
    const side = Math.sin(to - a) < 0 ? -1 : 1, rr = Math.min(R, Math.max(d, 0.1) + step), a2 = a + (side * step) / rr;
    const x = cx + Math.cos(a2) * rr, y = cy + Math.sin(a2) * rr;
    return isWater(c.S, Math.floor(x), Math.floor(y)) ? [nx, ny] : [x, y];
  }
  return [nx, ny];
}

/**
 * Something landed on the pet: a tree is a snack, a villager gently dropped is a playmate
 * (the prototype's land() pet rules). Returns true if the pet took it.
 */
export function petCatch(c: Ctx, obj: Held, x: number, y: number, thrown: boolean): boolean {
  const S = c.S, P = S.pet;
  if (!P || tdist(P.x, P.y, x, y) > bulkOf(P) + 0.35) return false; // (only what touches it)
  if ((obj.k === 'tree' || obj.k === 'food') && petFull(P)) return false;
  if (obj.k === 'tree') {
    fatten(P, 40);
    P.need.food = Math.min(100, P.need.food + 40);
    care(P, 4);
    P.love = Math.min(100, P.love + 2);
    spark(c, P.x, P.y, 'heart', 3);
    petVoice(c, 'eat', P.kind);
    toast(c, `${P.name} munches the tree`);
    return true;
  }
  if (obj.k === 'food') {
    fatten(P, obj.n * 3);
    P.need.food = Math.min(100, P.need.food + obj.n * 3);
    const part = Math.min(1, obj.n / BALANCE.scoop); // (poured out bit by bit, it is still one meal)
    care(P, 5 * part);
    P.love = Math.min(100, P.love + 4 * part);
    c.emit({ k: 'gift', to: 'pet' });
    nudgeNature(S, 'feed', 1, part);
    spark(c, P.x, P.y, 'heart', 4);
    petVoice(c, 'eat', P.kind);
    toast(c, `${P.name} eats out of your hand`);
    return true;
  }
  if (obj.k === 'v' && !thrown) {
    P.need.fun = Math.min(100, P.need.fun + 25);
    care(P, 2);
    obj.v.wave = 2;
    spark(c, P.x, P.y, 'heart', 2);
    petVoice(c, 'play', P.kind);
    toast(c, `${P.name} plays with the villager`);
  }
  return false;
}
