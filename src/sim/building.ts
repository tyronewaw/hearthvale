import { BALANCE } from './balance';
import { BMAX, BN, STRUCTS, UNIQUE, type StructKind } from './defs';
import { harm } from './belief';
import { earned } from './comfort';
import { ADULT, ELDER, nameOf, years } from './people';
import { spoil } from './wishes';
import { FAR, FRONT, ROAD, buildNet, roadAt, smoothLine, type Road } from './roads';
import { isWater } from './terrain';
import {
  canSettle, centreX, centreY, countTrees, treesFor, destroyHome, destroyStruct, girthOf, hearth, inInfluence, influenceSources, landFor, levelFor, fields, newHome, placeStruct, recheck, sfx, sizeOf, spark, toast, validSite, voice,
  workersAt, NEW_SIZE, sizeFor, willing, type Ctx,
} from './village';
import { N, idx, tdist, wd, wrap, type Home, type State, type Struct, type Vill } from './world';

/**
 * Building, the way Black & White 2 does it: roads drawn by the hand, homes and workplaces put where you
 * want them with their doors to the road, and timber carried to each site by people who have nothing better
 * to do. `State.hands` says who decides: you, the village, or both.
 */

// ---------------------------------------------------------------- roads

/** The hand's line as a road: smoothed, its ends joined to any road close by, and which of its points can't be laid (and why). */
export function planRoad(c: Ctx, raw: readonly [number, number][], straight = false): { p: [number, number][]; bad: boolean[]; why: string } {
  const p = smoothLine(raw, straight);
  // an end that comes close to another road runs into it
  for (const end of [0, p.length - 1]) {
    const e = p[end], r = e && roadAt(c.net, wrap(e[0]), wrap(e[1]), 0.95);
    if (r && p.length > 2) p[end] = [e[0] + wd(wrap(e[0]), r.x), e[1] + wd(wrap(e[1]), r.y)];
  }
  // a line that comes back to where it began is a ring: its ends meet
  const [a, z] = [p[0]!, p[p.length - 1]!];
  if (p.length > 10 && Math.hypot(a[0] - z[0], a[1] - z[1]) < 1.1) p[p.length - 1] = [a[0], a[1]];
  let why = '';
  const bad = p.map(([X, Y]) => {
    const x = wrap(X), y = wrap(Y), no = blocked(c, x, y);
    why ||= no;
    return !!no;
  });
  if (c.net.length + p.length * ROAD.step > ROAD.most) {
    why = 'Your people can only look after so much road. Take some up first';
    bad.fill(true);
  }
  return { p, bad, why };
}

/** Why a road can't lie here ('' when it can). */
function blocked(c: Ctx, x: number, y: number): string {
  const S = c.S, X = Math.floor(x), Y = Math.floor(y);
  if (isWater(S, X, Y)) return 'Roads can\'t cross water';
  if (S.rival && inInfluence(S, x, y, 1) && !inInfluence(S, x, y)) return 'This is the Red tribe\'s land';
  for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
    const t = idx(X + i, Y + j), b = c.bmap[t];
    if (b) {
      const [bx, by, g] = girthOf(b);
      // (the Hearth is open ground: a road may come right up to the fire's edge)
      if (tdist(x, y, bx, by) < g + (b.kind === 'home' ? ROAD.room + 0.06 : b.k === 'hearth' ? -0.1 : 0.16)) return b.kind === 'home' ? 'Somebody\'s home is in the way' : `The ${STRUCTS[b.k].name} is in the way`;
    }
    if (S.rock[t] && tdist(x, y, X + i + 0.5, Y + j + 0.5) < 0.6) return 'A boulder is in the way. Pick it up first';
  }
  return '';
}

/** Lay a road along a line the hand drew. Trees in the way are felled for the store. */
export function layRoad(c: Ctx, raw: readonly [number, number][], straight = false, by: 0 | 1 = 0): Road | null {
  const S = c.S, { p, bad, why } = planRoad(c, raw, straight);
  const long = p.reduce((n, q, i) => n + (i ? Math.hypot(q[0] - p[i - 1]![0], q[1] - p[i - 1]![1]) : 0), 0);
  if (p.length < 2 || long < 0.9 || bad.includes(true)) {
    if (!by && why) {
      toast(c, why);
      sfx(c, 'no');
    }
    return null;
  }
  const r: Road = { id: S.uid++, p: p.flatMap(([x, y]) => [Math.round(wrap(x) * 100) / 100, Math.round(wrap(y) * 100) / 100]), by };
  S.roads.push(r);
  reroad(c);
  const cut: number[] = [];
  for (let t = 0; t < N * N; t++) {
    if (c.net.dist[t]! > ROAD.verge) continue;
    if (S.tree[t]) {
      S.wood += 2;
      S.tree[t] = 0;
      cut.push(t);
    } else if (S.flower[t]) cut.push(t);
    S.flower[t] = 0;
  }
  if (cut.length) c.emit({ k: 'flora', tiles: cut });
  c.emit({ k: 'road', tiles: under(r.p) });
  if (!by) sfx(c, 'settle');
  recheck(c);
  return r;
}

/** The tiles a road runs over. */
const under = (p: readonly number[]): number[] => Array.from({ length: p.length / 2 }, (_, i) => idx(Math.floor(p[i * 2]!), Math.floor(p[i * 2 + 1]!)));

/** Work the roads out afresh after one is laid or taken up. */
export function reroad(c: Ctx): void {
  c.net = buildNet(c.S.roads);
}

/** Where the sea has come in over a road, that part of it is gone. */
export function drown(c: Ctx): void {
  const S = c.S, wet = (r: Road, i: number) => isWater(S, Math.floor(r.p[i * 2]!), Math.floor(r.p[i * 2 + 1]!));
  const lost: number[] = [];
  const left: Road[] = [];
  for (const r of S.roads) {
    const n = r.p.length / 2, runs: number[][] = [[]];
    for (let i = 0; i < n; i++) {
      if (wet(r, i)) runs.push([]);
      else runs[runs.length - 1]!.push(r.p[i * 2]!, r.p[i * 2 + 1]!);
    }
    if (runs.length === 1) {
      left.push(r);
      continue;
    }
    lost.push(...under(r.p));
    runs.filter((p) => p.length > 4).forEach((p, i) => left.push({ ...r, id: i ? S.uid++ : r.id, p }));
  }
  if (!lost.length) return;
  S.roads = left;
  reroad(c);
  c.emit({ k: 'road', tiles: lost, still: true });
}

/** The stretch of road here is taken up: the piece between the crossings on either side of (x, y). */
export function liftRoad(c: Ctx, x: number, y: number): boolean {
  const S = c.S, hit = roadBit(S, x, y);
  if (!hit) return false;
  const { r, from, to } = hit, rest: Road[] = [];
  if (from > 0) rest.push({ ...r, p: r.p.slice(0, (from + 1) * 2) });
  if (to < r.p.length / 2 - 1) rest.push({ ...r, id: from > 0 ? S.uid++ : r.id, p: r.p.slice(to * 2) });
  S.roads = S.roads.flatMap((o) => (o === r ? rest : [o]));
  reroad(c);
  c.emit({ k: 'road', tiles: under(r.p), still: true });
  recheck(c);
  sfx(c, 'settle');
  return true;
}

/** The road under (x, y), and which of its points lie between the crossings on either side. */
export function roadBit(S: State, x: number, y: number): { r: Road; from: number; to: number } | null {
  let best: { r: Road; i: number } | null = null, bd = 0.55;
  for (const r of S.roads) for (let i = 0; i < r.p.length / 2; i++) {
    const d = tdist(r.p[i * 2]!, r.p[i * 2 + 1]!, x, y);
    if (d < bd) [best, bd] = [{ r, i }, d];
  }
  if (!best) return null;
  const { r, i } = best, last = r.p.length / 2 - 1;
  const cross = (k: number) => S.roads.some((o) => {
    if (o === r) return false;
    for (let j = 0; j < o.p.length; j += 2) if (tdist(o.p[j]!, o.p[j + 1]!, r.p[k * 2]!, r.p[k * 2 + 1]!) < 0.36) return true;
    return false;
  });
  let from = Math.min(i, last - 1), to = from + 1;
  while (from > 0 && !cross(from)) from--;
  while (to < last && !cross(to)) to++;
  return { r, from, to };
}

// ---------------------------------------------------------------- putting things down

/** Which way a building here turns its door by itself: to the road it stands by. */
export function facing(c: Ctx, cx: number, cy: number, sz: number): number | null {
  const r = roadAt(c.net, cx, cy, sz / 2 + FRONT - 0.3);
  return r && r.d > 0.05 ? Math.atan2(wd(cx, r.x), wd(cy, r.y)) : null;
}

/** Can the hand put a home here? */
export const validPlot = (c: Ctx, x: number, y: number): boolean => canSettle(c, x, y) && empties(c.S) < BALANCE.build.empties;
export const empties = (S: State): number => S.homes.reduce((n, b) => n + (b.tribe === 0 && !b.lv && !b.pop ? 1 : 0), 0);

/** Mark out a home for whoever needs one. It starts as a tent and is built up from there. */
export function placeHome(c: Ctx, x: number, y: number, turn?: number, set = false): boolean {
  const no = whyNot(c, 'home', x, y);
  if (no) {
    toast(c, no);
    sfx(c, 'no');
    return false;
  }
  const b = newHome(c, x, y, 0), t = turn ?? facing(c, b.x + 0.5, b.y + 0.5, 1);
  if (t !== null) b.turn = t;
  if (set) b.set = true;
  // anyone looking for a home hears of it
  for (const v of c.S.vills) if (v.type === 'settler' && v.tribe === 0 && !v.goal) v.think = c.rng.next() * 0.8;
  c.emit({ k: 'flora', tiles: [idx(x, y)] });
  recheck(c);
  return true;
}

/** How far past the edge of your land your people will go to build. */
const REACH = 4;
/** Is this spot on your land, or just past its edge? */
export function withinReach(S: State, x: number, y: number): boolean {
  for (const [cx, cy, r] of influenceSources(S, 0)) if (tdist(cx, cy, x, y) <= r + REACH) return true;
  return false;
}

/** Take a building down: half a workplace's wood comes back. People whose home it was look for another. */
export function takeDown(c: Ctx, b: Home | Struct): boolean {
  if (b.tribe !== 0 || (b.kind === 'struct' && b.k === 'hearth')) {
    toast(c, b.tribe ? 'That belongs to the Red tribe' : 'The Hearth is the heart of the village. It stays');
    sfx(c, 'no');
    return false;
  }
  const [x, y] = girthOf(b), S = c.S;
  spark(c, x, y, 'puff', 10);
  if (b.kind === 'home') {
    // nobody likes to be turned out, though it is not the same as having the roof thrown off
    const folk = S.vills.filter((v) => v.home === b.id), who = folk.find((v) => years(S, v) >= ADULT) ?? folk[0];
    destroyHome(c, b);
    if (who) {
      harm(c, folk, BALANCE.build.evict, x, y, 0, 0);
      for (const v of folk) spoil(c, v, 'wreck');
      toast(c, `${nameOf(who)}${folk.length > 1 ? ` and ${folk.length - 1} more have` : ' has'} to find another home`);
    }
  } else {
    const back = Math.floor(brought(b) / (b.prog < 1 ? 1 : 2));
    S.wood = Math.min(999, S.wood + back);
    S.structs = S.structs.filter((s) => s !== b);
    destroyStruct(c, b, true);
    toast(c, `The ${STRUCTS[b.k].name} is taken down` + (back ? `. ${back} wood goes back to the store` : ''));
  }
  sfx(c, 'settle');
  recheck(c);
  return true;
}

/** Why a building can't stand here, in a few words ('' when it can). */
export function whyNot(c: Ctx, k: StructKind | 'home', x: number, y: number): string {
  const S = c.S, home = k === 'home', sz = k === 'home' ? 1 : sizeFor(k);
  if (k === 'pen' && !S.pet) return 'Choose a creature first';
  if (k !== 'home' && !earned(S, k)) return STRUCTS[k].side! > 0 ? 'Only a god known to be kind may build Baths' : 'Only a god known to be cruel may dig a Pit';
  if (k !== 'hearth' && hearth(S) && !withinReach(S, x + sz / 2, y + sz / 2)) return S.rival && inInfluence(S, x + sz / 2, y + sz / 2, 1) ? 'This is the Red tribe\'s land' : 'Too far from home. Build outwards from the edge of your land';
  if (home ? validPlot(c, x, y) : validSite(c, k, x, y)) return '';
  if (home && canSettle(c, x, y)) return `${BALANCE.build.empties} of your plots are still empty. Wait for people to move in`;
  if (!home && UNIQUE.includes(k) && S.structs.some((s) => s.k === k && s.tribe === 0)) return `You already have a ${STRUCTS[k].name}`;
  const near = new Set<string>();
  let level = true, wet = false;
  const h = S.h[idx(x, y)];
  for (let j = 0; j <= sz; j++) for (let i = 0; i <= sz; i++) level &&= S.h[idx(x + i, y + j)] === h;
  for (let j = -1; j <= sz; j++) for (let i = -1; i <= sz; i++) {
    const t = idx(x + i, y + j), on = i >= 0 && j >= 0 && i < sz && j < sz;
    if (c.bmap[t]) near.add('house');
    if (on && isWater(S, x + i, y + j)) wet = true;
    if (on && S.tree[t]) near.add('tree');
    if (on && S.rock[t]) near.add('rock');
    if (on && c.crops.has(t)) near.add('crop');
  }
  if (wet) return 'It would stand in the water';
  if (near.has('house')) return 'Too close to another building';
  if (near.has('rock')) return 'A boulder is in the way. Pick it up first';
  if (near.has('tree')) return 'A tree is in the way. Pull it up first';
  if (near.has('crop')) return 'Wheat is growing here';
  if (!level) return 'The ground is not level here';
  const r = roadAt(c.net, x + sz / 2, y + sz / 2);
  if (r && r.d < (home ? 0.9 : sz / 2 + 0.38)) return 'It would stand on the road';
  return k === 'fish' ? 'A fishing hut stands right beside water' : 'No room for it here';
}

/** The tiles round a farm starting at (x, y) that could be sown. */
export function plots(c: Ctx, x: number, y: number, sz = NEW_SIZE): [number, number][] {
  const S = c.S, h = S.h[idx(x, y)], out: [number, number][] = [];
  for (let j = -1; j <= sz; j++) for (let i = -1; i <= sz; i++) {
    if (i >= 0 && j >= 0 && i < sz && j < sz) continue;
    const t = idx(x + i, y + j);
    if (!c.bmap[t] && !S.tree[t] && !S.rock[t] && c.net.dist[t]! > ROAD.half + 0.3 && [[0, 0], [1, 0], [0, 1], [1, 1]].every(([a, b]) => S.h[idx(x + i + a!, y + j + b!)] === h)) out.push([x + i, y + j]);
  }
  return out;
}

/** What a place would mean for a building, in a few words. */
export function outlook(c: Ctx, k: StructKind | 'home', x: number, y: number): string[] {
  const S = c.S, sz = k === 'home' ? 1 : sizeFor(k), cx = x + sz / 2, cy = y + sz / 2, out: string[] = [], road = roadAt(c.net, cx, cy, sz / 2 + FRONT - 0.3);
  if (k === 'home') {
    const land = landFor(c, x, y), trees = countTrees(S, x, y, 2), bare = levelFor(fields(c, x, y));
    out.push(`Room for up to ${BMAX[land]} here one day`);
    if (road && land > bare) out.push(`The road makes it ${BMAX[land]! - BMAX[bare]!} more than this land alone`);
    else if (road && land < bare) out.push(`A little further from the road it could hold ${BMAX[bare]}`);
    if (trees) out.push(`${trees > 2 ? 'Trees all round' : 'A tree nearby'}: families grow faster`);
  } else {
    const near = (r: number, f: (b: Home) => number) => S.homes.reduce((n, b) => n + (b.tribe === 0 && tdist(b.x + 0.5, b.y + 0.5, cx, cy) <= r ? f(b) : 0), 0);
    if (k === 'farm') {
      out.push(`${plots(c, x, y).length} of 12 fields round it`);
    } else if (k === 'lumber') {
      const n = treesFor(S, x, y, sz);
      out.push(n > 2 ? `${n} trees to work on` : `${n ? `Only ${n} tree${n > 1 ? 's' : ''}` : 'No trees yet'} to work on: they'll plant some first`);
    }
    else if (k === 'nursery') out.push(`${near(BALANCE.nurseryR, () => 1)} homes close enough to use it`);
    else if (k === 'shrine') out.push(`${near(BALANCE.visitRange, (b) => b.pop)} people near enough to pray here`);
    if (STRUCTS[k].wood) out.push(S.wood >= STRUCTS[k].wood ? `They will carry ${STRUCTS[k].wood} wood here` : `Needs ${STRUCTS[k].wood} wood, and there is ${Math.floor(S.wood)}. It waits for the rest`);
  }
  if (road && k !== 'home') out.push('Beside a road: people and timber get here faster');
  const tight = crowds(c, x, y, sz);
  if (tight) out.push(tight);
  return out;
}

/** The home that would have to shrink if something of this size stood here, in a few words ('' if none). */
function crowds(c: Ctx, x: number, y: number, sz: number): string {
  const S = c.S, near = S.homes.filter((b) => b.tribe === 0 && b.lv > 0 && tdist(b.x + 0.5, b.y + 0.5, x + sz / 2, y + sz / 2) < 5), was: (Home | Struct | null)[] = [];
  if (!near.length) return '';
  const at: number[] = [], stand = near[0]!;
  for (let j = 0; j < sz; j++) for (let i = 0; i < sz; i++) at.push(idx(x + i, y + j));
  for (const t of at) {
    was.push(c.bmap[t]!);
    c.bmap[t] = stand; // (anything standing there will do: it is only to count the open land that would be left)
  }
  let worst: Home | null = null, to = 0;
  for (const b of near) {
    const l = landFor(c, b.x, b.y);
    if (l < b.lv && (!worst || b.lv - l > worst.lv - to)) [worst, to] = [b, l];
  }
  at.forEach((t, i) => void (c.bmap[t] = was[i]!));
  return worst ? `Takes the land of a ${BN[worst.lv]!.toLowerCase()} close by: it would hold ${BMAX[to]}, not ${BMAX[worst.lv]}` : '';
}

// ---------------------------------------------------------------- carrying and building

/** How much of its wood a site has been brought (a finished building has all of it, and so do sites in older saves). */
export const brought = (s: Struct): number => s.got ?? STRUCTS[s.k].wood;
/** How much more it still waits for. */
export const lacking = (s: Struct): number => Math.max(0, STRUCTS[s.k].wood - brought(s));
/** How far it can be built with what is there. */
export const canReach = (s: Struct): number => (lacking(s) > 0 ? brought(s) / STRUCTS[s.k].wood : 1);

/** Once a second: neighbours with nothing to do lend a hand at each of our sites. */
export function stepSites(c: Ctx, night: number): void {
  const S = c.S, sites = S.structs.filter((s) => s.tribe === 0 && s.prog < 1), B = BALANCE.build, on = new Map<number, number>();
  for (const v of S.vills) if (v.help) on.set(v.help, (on.get(v.help) ?? 0) + 1);
  if (night > 0.35) return;
  for (const s of sites) {
    // nothing to carry and nothing to put up: they won't stand about
    if ((on.get(s.id) ?? 0) >= B.helpers || (canReach(s) <= s.prog + 0.001 && (S.wood < 1 || !served(S, s)))) continue;
    let best: Vill | null = null, bd: number = B.helpFrom;
    for (const v of S.vills) {
      if (v.tribe !== 0 || v.help || v.in || v.type === 'worker' || v.dizzy > 0 || v.end || v.grief > 0 || v.love > 0 || v.rush || v.arms || (v.type === 'settler' && v.goal)) continue;
      const y = years(S, v), d = tdist(v.x, v.y, centreX(s), centreY(s));
      if (d < bd && y >= ADULT && y < ELDER) [best, bd] = [v, d];
    }
    if (!best) continue;
    best.help = s.id;
    best.spot = best.goal = null;
    best.st = '';
  }
}

/** Someone goes home, or is picked up: what they were carrying goes to the store. */
export function letGo(S: State, v: Vill): void {
  if (v.load) S.wood += v.load;
  if (v.sheaf) S.food += v.sheaf * BALANCE.gather.grainFood;
  v.load = v.help = v.carry = v.sheaf = 0;
}

/**
 * Is it this site's turn for timber? Sites get it in the order you put them down, so a few are finished rather than all
 * of them started. One that nobody is working on (too far for anyone to help) holds nobody else up.
 */
export function served(S: State, s: Struct): boolean {
  let before = 0;
  for (const o of S.structs) if (o.tribe === 0 && o.prog < 1 && o.id < s.id && lacking(o) > 0 && S.vills.some((v) => v.help === o.id)) before++;
  return before < 2;
}

/**
 * One step of someone building a site: fetch timber from the store while the site lacks it, then set to work.
 * `rate` is their share of a builder's speed. False when there is nothing for them to do here.
 */
export function raise(c: Ctx, w: Vill, s: Struct, dt: number, rate: number, done: (s: Struct) => void, walk: (sp: number) => boolean): boolean {
  const S = c.S, need = STRUCTS[s.k].wood, B = BALANCE.build;
  if (s.got !== undefined && s.got < s.prog * need) s.got = Math.min(need, s.prog * need); // (gifts and tricks put it up faster than the timber was counted)
  const half = sizeOf(s) / 2 + 0.55, a = w.id * 2.39996, side = (): void => {
    w.tx = wrap(centreX(s) + Math.cos(a) * half);
    w.ty = wrap(centreY(s) + Math.sin(a) * half);
  };
  if (w.load > 0) {
    side();
    w.st = '';
    w.carry = 1;
    if (!walk(0.95)) return true;
    s.got = Math.min(need, brought(s) + w.load);
    w.load = w.carry = 0;
    if (w.type === 'worker') w.help = 0;
    spark(c, w.x, w.y, 'puff', 1);
    return true;
  }
  if (lacking(s) > 0) {
    let coming = 0;
    for (const v of S.vills) if (v.load && v.help === s.id) coming += v.load;
    if (lacking(s) - coming > 0 && S.wood >= 1 && served(S, s)) {
      const H = hearth(S);
      if (!H) return false;
      const d = sizeOf(H) / 2 + 0.72;
      w.tx = wrap(centreX(H) - d + ((w.id % 5) - 2) * 0.12);
      w.ty = wrap(centreY(H) + d * 0.6 + 0.35);
      w.st = '';
      if (!walk(1.1)) return true;
      w.help = s.id;
      w.load = Math.min(B.carry, Math.ceil(lacking(s) - coming), Math.floor(S.wood));
      S.wood -= w.load;
      return true;
    }
  }
  const top = canReach(s);
  if (s.prog >= top - 1e-4 && top < 1) {
    // no wood, no walls: they are waiting for it
    if (S.wood < 1 && !S.hinted['w' + s.id]) {
      S.hinted['w' + s.id] = 1;
      toast(c, `The ${STRUCTS[s.k].name} is waiting for wood`);
    }
    return false;
  }
  side();
  if (!walk(1.1)) {
    w.st = '';
    return true;
  }
  w.mv = false;
  w.st = 'work';
  w.face = Math.atan2(wd(w.y, centreY(s)), wd(w.x, centreX(s)));
  s.prog = Math.min(top, s.prog + (dt / BALANCE.builderBuild) * rate * willing(S, w) * (1 + Math.max(0, -S.nature) * BALANCE.cheekyBuild));
  if (s.prog >= 1) {
    delete s.got;
    delete S.hinted['w' + s.id];
    done(s);
  }
  return true;
}

// ---------------------------------------------------------------- when the village decides for itself

/** Every few seconds, when you've left it to them: they start a workplace they need, take up jobs in it, or lay a road. */
export function stepElders(c: Ctx, tick: number): void {
  const S = c.S, H = hearth(S);
  if (S.hands !== 'them' || !H) return;
  fillJobs(c);
  if (tick % BALANCE.build.roadEvery === 0) pave(c, H);
  if (S.structs.reduce((n, s) => n + (s.tribe === 0 && s.prog < 1 ? 1 : 0), 0) > S.popNow / 120) return;
  const k = wanted(S);
  if (k && S.wood >= STRUCTS[k].wood * 0.6) {
    const at = siteFor(c, k, H);
    if (at) {
      const s = placeStruct(c, k, at[0], at[1], 0);
      const t = facing(c, centreX(s), centreY(s), sizeOf(s));
      if (t !== null) s.turn = t;
      s.got = 0;
      c.emit({ k: 'flora', tiles: [idx(at[0], at[1])] });
      recheck(c);
      toast(c, `Your people are building a ${STRUCTS[k].name}`);
    }
  }
}

const count = (S: State, k: StructKind) => S.structs.reduce((n, s) => n + (s.k === k && s.tribe === 0 ? 1 : 0), 0);

/** The workplace they need most, if any. */
export function wanted(S: State): StructKind | null {
  const pop = S.popNow, farms = count(S, 'farm') + count(S, 'fish'), W = S.wants;
  if (pop < 5) return null;
  if (farms < 1) return 'farm';
  if (!count(S, 'lumber')) return 'lumber';
  if (farms < Math.ceil(pop / 40) || ((W.food ?? 0) > 0.45 && farms < 2 + pop / 22)) return 'farm';
  if (count(S, 'lumber') < Math.ceil(pop / 180) || ((W.wood ?? 0) > 0.5 && count(S, 'lumber') < 1 + pop / 90)) return 'lumber';
  if ((W.play ?? 0) > 0.3 || (pop >= 22 && !count(S, 'nursery'))) return 'nursery';
  if ((W.pray ?? 0) > 0.3 || (pop >= 45 && !count(S, 'shrine'))) return 'shrine';
  // comfort, once there is enough of everything else (never a Spike or a Pit: nobody wishes those on themselves)
  if (pop >= 35 && !count(S, 'well')) return 'well';
  if (pop >= 60 && earned(S, 'baths') && !count(S, 'baths')) return 'baths';
  return null;
}

/** The best place near the Hearth: by a road if there is one, a lumber camp near trees. */
function siteFor(c: Ctx, k: StructKind, H: Struct): [number, number] | null {
  let best: [number, number] | null = null, bs = 1e9;
  const R = 22, hx = centreX(H), hy = centreY(H);
  for (let y = H.y - R; y <= H.y + R; y++) for (let x = H.x - R; x <= H.x + R; x++) {
    const X = wrap(x), Y = wrap(y), d = tdist(X + 1, Y + 1, hx, hy);
    if (d > R || d < 3.2 || whyNot(c, k, X, Y)) continue;
    const r = roadAt(c.net, X + 1, Y + 1), s = d * (k === 'lumber' ? 0.6 : 1) + (r ? (r.d < 2.6 ? -4 : 0) : 0) - (k === 'lumber' ? Math.min(24, countTrees(c.S, X, Y, 5)) * 0.5 : 0) + c.rng.next();
    if (s < bs) [best, bs] = [[X, Y], s];
  }
  return best;
}

/** Grown-ups off work take up a trade where hands are short. */
function fillJobs(c: Ctx): void {
  const S = c.S, pop = S.popNow;
  let busy = 0;
  for (const v of S.vills) if (v.tribe === 0 && v.type === 'worker') busy++;
  if (busy > pop * 0.34) return;
  for (const s of S.structs) {
    const D = STRUCTS[s.k];
    if (s.tribe !== 0 || s.prog < 1 || !D.cap || workersAt(S, s) >= (s.k === 'hearth' ? (pop > 30 ? 2 : 1) : Math.min(D.cap, 1 + Math.floor(pop / 12)))) continue;
    if (s.k === 'hearth' && pop < 12) continue;
    const v = S.vills.filter((o) => o.tribe === 0 && o.type === 'resident' && !o.help && !o.end && !o.arms && !o.baby && years(S, o) >= ADULT && years(S, o) < 48)
      .sort((p, q) => tdist(p.x, p.y, centreX(s), centreY(s)) - tdist(q.x, q.y, centreX(s), centreY(s)))[0];
    if (!v) return;
    v.type = 'worker';
    v.role = D.role;
    v.job = s.id;
    v.goal = v.spot = null;
    voice(c, 'job', v.x, v.y, v.id);
    return;
  }
}

/** Join a part of the village that no road reaches to the nearest road, or to the Hearth. */
function pave(c: Ctx, H: Struct): void {
  const S = c.S, hx = centreX(H), hy = centreY(H);
  let from: [number, number] | null = null, most = 0;
  for (const b of [...S.homes, ...S.structs]) {
    if (b.tribe !== 0 || b === H || (b.kind === 'home' ? b.lv < 2 : b.prog < 1)) continue;
    const [x, y, g] = girthOf(b), near = c.net.dist[idx(Math.floor(x), Math.floor(y))]!, d = tdist(x, y, hx, hy);
    if (near < FRONT + 0.3 || d > 26 || (near >= FAR && d < 3.5)) continue;
    // where most people live furthest from a road
    const s = (b.kind === 'home' ? b.pop : 6) + Math.min(6, d) * 0.5 + c.rng.next() * 6;
    if (s > most) [from, most] = [[x + (wd(x, hx) / d) * (g + 0.9), y + (wd(y, hy) / d) * (g + 0.9)], s];
  }
  if (!from) return;
  const line = trail(c, wrap(from[0]), wrap(from[1]), H);
  if (line && line.length > 2 && layRoad(c, line, false, 1) && !S.hinted.paved) {
    S.hinted.paved = 1;
    toast(c, 'Your people have laid their first road');
  }
}

/** The easiest way on foot from here to the nearest road or the Hearth, tile by tile round whatever is in the way. */
export function trail(c: Ctx, x: number, y: number, H: Struct): [number, number][] | null {
  const S = c.S, hx = centreX(H), hy = centreY(H), R = 20, W = R * 2 + 1, X0 = Math.round(x), Y0 = Math.round(y);
  const cost = new Float32Array(W * W).fill(1e9), prev = new Int32Array(W * W).fill(-1), open: [number, number][] = [[0, R * W + R]], done = new Uint8Array(W * W);
  cost[R * W + R] = 0;
  const at = (k: number): [number, number] => [wrap(X0 + (k % W) - R), wrap(Y0 + ((k / W) | 0) - R)];
  while (open.length) {
    let i = 0;
    for (let j = 1; j < open.length; j++) if (open[j]![0] < open[i]![0]) i = j;
    const [d, k] = open.splice(i, 1)[0]!, [px, py] = at(k);
    if (done[k]) continue;
    done[k] = 1;
    const road = roadAt(c.net, px, py, 0.8);
    if (road || tdist(px, py, hx, hy) < sizeOf(H) / 2 + 1) {
      const line: [number, number][] = [road ? [road.x, road.y] : [px, py]];
      for (let n = k; n >= 0; n = prev[n]!) line.push(at(n));
      return line.reverse();
    }
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const gx = (k % W) + dx, gy = ((k / W) | 0) + dy, q = gy * W + gx;
      if ((!dx && !dy) || gx < 0 || gy < 0 || gx >= W || gy >= W || done[q]) continue;
      const [nx, ny] = at(q);
      if (blocked(c, nx, ny) || blocked(c, wrap(px + wd(px, nx) / 2), wrap(py + wd(py, ny) / 2))) continue;
      const climb = Math.abs(S.h[idx(nx, ny)]! - S.h[idx(px, py)]!), e = d + Math.hypot(dx, dy) * (1 + (S.tree[idx(nx, ny)] ? 0.6 : 0) + (c.crops.has(idx(nx, ny)) ? 2 : 0)) + climb * 1.6;
      if (e < cost[q]!) {
        cost[q] = e;
        prev[q] = k;
        open.push([e, q]);
      }
    }
  }
  return null;
}

