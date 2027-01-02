/**
 * The Red tribe (phase 10). They live on a far shore, grow on their own (they never go
 * hungry), and are won over Black & White style rather than fought: our homes and Shrines
 * near them, festivals, blessings and a kind pet raise each Red home's belief, and at 100 it
 * joins us. Red wanderers carried into our land join at once. When every Red home and
 * villager has joined, the tribes are one people. Nobody dies.
 */
import { BALANCE } from './balance';
import { TOOL } from './defs';
import { petLevel, type PetCtx } from './pet';
import { isWater, setVertices, tileFlat } from './terrain';
import {
  convertHome, convertVill, findTile, inInfluence, newHome, placeStruct, recheck, rivalHearth, spark, tribePop, type Ctx,
} from './village';
import { stepRaids } from './raids';
import { calm, capOf, feels, lose, reasons, regard, sway, win } from './temper';
import { waterDist } from './worldgen';
import { DAY, N, SMALL, aloft, clamp, idx, tdist, wrap, type Home, type Reason, type Rival, type State, type Struct, type Vill } from './world';
import { centreX, centreY, mkV, validSite, voice } from './village';

/** Saves from before the Red tribe: everything already in the world is ours. What stands in their name, they built. */
export function fixTribes(S: State): void {
  for (const b of S.homes) {
    (b as Partial<Home>).tribe ??= 0;
    (b as Partial<Home>).bel ??= 0;
    if (b.tribe === 1) b.clay = true;
  }
  for (const s of S.structs) {
    (s as Partial<Struct>).tribe ??= 0;
    if (s.tribe === 1) s.clay = true;
  }
  for (const v of S.vills) (v as Partial<Vill>).tribe ??= 0;
  S.rival ??= null;
  if (S.rival) {
    const R = S.rival as Partial<Rival>;
    R.fest ??= 0;
    R.festIn ??= BALANCE.rivalFestEvery;
    // (and a world from before they had a temper gets a day or two to see what is new)
    R.raidIn ??= DAY * 2;
    S.rival = newRival(S.rival);
  }
}

/** The Red tribe as they begin: wary of you, and busy with themselves. */
export const newRival = (o: Partial<Rival> = {}): Rival => ({
  joined: 0, united: false, elder: BALANCE.rivalElderEvery, fest: 0, festIn: BALANCE.rivalFestEvery,
  temper: BALANCE.rivals.temper.rest, told: {}, raidIn: 0, giftIn: 0, talkIn: BALANCE.rivals.elder.every, speaker: 0, raid: null, took: 0, ...o,
});

/** Every tile you could walk to from here with dry feet. */
function landOf(S: State, x: number, y: number): Set<number> {
  const seen = new Set([idx(x, y)]);
  for (const t of seen)
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const u = idx((t % N) + dx, ((t / N) | 0) + dy);
      if (S.h[u]! > 0) seen.add(u);
    }
  return seen;
}

/** Where the Red tribe could live: inland, low, far from our start and from anything of ours. */
function pickRivalSite(c: Ctx): [number, number] | null {
  const S = c.S, B = BALANCE, dw = waterDist(S);
  const ours = [...S.homes, ...S.structs].filter((o) => o.tribe === 0);
  // on a big planet they live on our own continent if they can, a good walk off but not at the far end of it
  const big = N > SMALL, near = big ? B.rivalMinDist * 1.4 : B.rivalMinDist, home = big ? landOf(S, S.start[0], S.start[1]) : null;
  let best = -1, bs = -1e9;
  for (let t = 0; t < N * N; t++) {
    const x = t % N, y = (t / N) | 0, h = S.h[t]!;
    if (dw[t]! < 4 || h > 5) continue;
    const ds = tdist(x, y, S.start[0], S.start[1]);
    if (ds < near) continue;
    const s = Math.min(dw[t]!, 7) * 1.2 + Math.min(ds, 60) * 0.1 - h * 0.6 + (tileFlat(S, x, y) ? 2 : 0) + (big ? (home!.has(t) ? 5 : 0) - Math.max(0, ds - 78) * 0.15 : 0) + c.rng.next() * 0.5;
    if (s <= bs || ours.some((o) => tdist(o.x, o.y, x, y) < 24)) continue;
    bs = s;
    best = t;
  }
  return best < 0 ? null : [best % N, (best / N) | 0];
}

/**
 * Settle the Red tribe on a far shore: a flattened clearing with their Hearth, four homes and
 * a few wanderers. Returns false if the planet has no room for them (they then never come).
 */
export function spawnRival(c: PetCtx, announce: boolean): boolean {
  const S = c.S, site = pickRivalSite(c);
  if (!site) return false;
  const [sx, sy] = site, tg = clamp(S.h[idx(sx, sy)]!, 1, 4), verts: [number, number][] = [], touched = new Set<number>();
  for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) verts.push([sx + dx, sy + dy]);
  setVertices(S, verts, tg, touched);
  for (let dy = -5; dy <= 5; dy++)
    for (let dx = -5; dx <= 5; dx++) {
      const t = idx(sx + dx, sy + dy);
      S.tree[t] = S.flower[t] = S.rock[t] = 0;
      touched.add(t);
    }
  c.reshape(touched);
  placeStruct(c, 'hearth', sx, sy, 1, 1);
  for (const [dx, dy] of [[3, 0], [-3, 1], [0, 3], [1, -3]] as const) newHome(c, wrap(sx + dx), wrap(sy + dy), 3, 1);
  for (let i = 0; i < 4; i++) S.vills.push(mkV(c, 'settler', sx + 0.5 + Math.cos(i * 1.6) * 1.8, sy + 0.5 + Math.sin(i * 1.6) * 1.8, { tribe: 1 }));
  recheck(c);
  S.rival = newRival();
  if (announce) c.emit({ k: 'toast', msg: 'A Red tribe has settled on a far shore. Win them over!' });
  return true;
}

/** A gentle, unbuilt slope near the Red Hearth that their elder can smooth for new homes. */
function elderSpot(c: Ctx, x: number, y: number): boolean {
  const S = c.S;
  if (isWater(S, x, y) || tileFlat(S, x, y)) return false;
  let lo = 99, hi = -1;
  for (let dy = 0; dy <= 2; dy++)
    for (let dx = 0; dx <= 2; dx++) {
      const h = S.h[idx(x + dx, y + dy)]!;
      lo = Math.min(lo, h);
      hi = Math.max(hi, h);
    }
  if (lo < 1 || hi - lo > 1) return false;
  for (let dy = -2; dy <= 3; dy++) for (let dx = -2; dx <= 3; dx++) if (c.bmap[idx(x + dx, y + dy)]) return false;
  return true;
}

/** Festivals impress every Red home that can see our village (within 20 tiles of one of our homes); joining in with theirs counts double. */
export function festivalImpress(c: Ctx): void {
  const S = c.S, blue = S.homes.filter((b) => b.tribe === 0);
  // (they tire of festivals as of any other wonder)
  const key = 'red:fest', was = S.stale[key] ?? 0;
  let n = 0;
  const amount = sway(S) * (BALANCE.impressBless / (1 + was * BALANCE.redStale)) * (S.rival && S.rival.fest > 0 ? BALANCE.rivalFestJoy : 1);
  for (const b of S.homes.slice())
    if (b.tribe === 1 && blue.some((o) => tdist(o.x, o.y, b.x, b.y) < 20)) {
      n++;
      win(b, 'fest', amount);
      spark(c, b.x + 0.5, b.y + 0.5, 'heart', 1);
      if (b.bel >= 100) convertHome(c, b);
    }
  if (n) S.stale[key] = was + 1, regard(c, 'fest');
}

/** What could still win over a home that has seen one thing to the full. */
const WAYS: [Reason, string][] = [['food', 'food from your own hand'], ['fest', 'a festival in sight of them'], ['pet', 'your creature dancing'], ['water', 'rain on their fields'], ['shrine', 'a Shrine nearby'], ['heal', 'a healing'], ['near', 'homes of yours close by']];
const SHOWN: Partial<Record<Reason, string>> = { near: 'Homes alone have', shrine: 'Your Shrine has', pet: 'Your creature has', food: 'Your gifts of food have', fest: 'Your festivals have' };
/** What a Red home sees of us, second by second (each reason with what it still has to give), and what it forgets. */
function pulls(S: State, b: Home): { near: number; shrine: number; fest: number; lose: number } {
  const B = BALANCE, RH = rivalHearth(S), RS = rivalShrine(S), k = sway(S);
  let near = 0, shrine = 0, forget = B.belDecay, seen = false;
  for (const o of S.homes) {
    if (o.tribe !== 0) continue;
    const d = tdist(o.x, o.y, b.x, b.y);
    if (d < 20) seen = true;
    if (d < B.belNear) near += B.belHome * Math.max(0.5, o.lv) * (1 - d / B.belNear);
  }
  for (const s of S.structs) if (s.tribe === 0 && s.k === 'shrine' && s.prog >= 1 && tdist(s.x, s.y, b.x, b.y) < B.belNear) shrine += B.belShrine;
  if (RH && tdist(RH.x, RH.y, b.x, b.y) < 6) forget += B.belCore;
  if (RS && RS.prog >= 1 && tdist(RS.x, RS.y, b.x, b.y) < B.rivalShrineR) forget += B.belRedShrine;
  return { near: near * k, shrine: shrine * k, fest: S.fest > 0 && seen ? B.belFest * k : 0, lose: forget };
}
const SEEN = ['near', 'shrine', 'fest'] as const;
/** Belief (per second) a Red home gains, or loses, from what it can see of us. */
export function beliefRate(S: State, b: Home): number {
  const p = pulls(S, b), by = reasons(b);
  return SEEN.reduce((n, why) => n + Math.min(p[why], Math.max(0, capOf(why) - (by[why] ?? 0) * (1 - p.lose / Math.max(1, b.bel)))), -p.lose);
}

export const rivalShrine = (S: State): Struct | undefined => S.structs.find((s) => s.k === 'shrine' && s.tribe === 1);

/** What a Red home thinks of us, and what would win it over soonest (for its tooltip). */
export function rivalMood(S: State, b: Home): string {
  const B = BALANCE, RH = rivalHearth(S), RS = rivalShrine(S), P = S.pet;
  if (S.rival && S.rival.fest > 0) return 'They are celebrating! Miracles, festivals and your creature impress them twice as much right now';
  if (P && P.w.mischief >= 2 && tdist(P.x, P.y, b.x, b.y) < 20) return "Your creature's mischief worries them. Scold it when it misbehaves";
  if (b.hurt !== undefined && S.t - b.hurt < B.dreadTalk) return 'You have hurt them, and they think less of you for it';
  if ((b.fear ?? 0) > b.bel / 2 && b.bel > 10) return 'They bow because they are afraid of you. If they join you now, they will not love you';
  const by = b.by ?? {}, full = (Object.keys(by) as Reason[]).filter((why) => why !== 'old' && by[why]! > capOf(why) - 1).sort((p, q) => by[q]! - by[p]!)[0];
  if (full) {
    const left = WAYS.filter(([why]) => (by[why] ?? 0) < 8).slice(0, 2).map(([, name]) => name);
    return `${SHOWN[full] ?? 'That miracle has'} won them as far as it can. Show them something new${left.length ? `: ${left.join(', or ')}` : ''}`;
  }
  let near = 0, big = 0;
  for (const o of S.homes)
    if (o.tribe === 0 && tdist(o.x, o.y, b.x, b.y) < B.belNear) {
      near++;
      if (o.lv >= 3) big++;
    }
  if (!near) return 'They have hardly seen your people. Build homes within 12 tiles of them';
  if (!big) return 'Your homes nearby are small. Bigger ones (medium huts and up) would impress them';
  if (!S.structs.some((s) => s.tribe === 0 && s.k === 'shrine' && s.prog >= 1 && tdist(s.x, s.y, b.x, b.y) < B.belNear))
    return 'A Shrine of yours nearby would show them your faith';
  if ((RH && tdist(RH.x, RH.y, b.x, b.y) < 6) || (RS && tdist(RS.x, RS.y, b.x, b.y) < B.rivalShrineR))
    return 'Loyal to their own Hearth and shrine. Miracles and festivals work best here';
  return 'Warming to you. A festival or a miracle would win them over sooner';
}

/** Once a second: belief grows or fades, wanderers in our land may join, the elder works, and unity is checked. */
export function stepRival(c: PetCtx, dt: number): void {
  const S = c.S, Rv = S.rival, B = BALANCE;
  if (!Rv || Rv.united) return;
  for (const b of S.homes.slice()) {
    if (b.tribe !== 1) continue;
    const p = pulls(S, b);
    lose(b, p.lose * dt);
    for (const why of SEEN) win(b, why, p[why] * dt);
    if (b.bel >= 100) convertHome(c, b);
  }
  for (const v of S.vills) if (v.tribe === 1 && v.type === 'settler' && !v.trip && v.id !== Rv.speaker && feels(S) !== 'hate' && c.rng.next() < B.rivalWanderJoin * dt && inInfluence(S, v.x, v.y)) convertVill(c, v);

  calm(S, dt);
  stepRaids(c, dt);

  const RH = rivalHearth(S);
  // their own festivals
  if (Rv.fest > 0) Rv.fest = Math.max(0, Rv.fest - dt);
  // (not before you have a miracle to answer it with)
  else if (RH && (Rv.festIn = Math.max(0, Rv.festIn - dt)) <= 0 && S.best >= TOOL.water!.need) {
    Rv.festIn = B.rivalFestEvery * (0.8 + c.rng.next() * 0.4);
    Rv.fest = B.rivalFestSeconds;
    spark(c, centreX(RH), centreY(RH), 'note', 6);
    voice(c, 'red_fest', centreX(RH), centreY(RH));
    c.emit({ k: 'toast', msg: 'The Red tribe is holding a festival! Use a miracle on their land now: they are twice as easy to impress' });
  }
  // once they're a proper village, their elder raises a shrine by the Hearth
  if (RH && !rivalShrine(S) && tribePop(S, 1) >= B.rivalShrinePop) {
    const t = findTile(c, centreX(RH), centreY(RH), 7, (x, y) => validSite(c, 'shrine', x, y));
    if (t) placeStruct(c, 'shrine', t[0], t[1], 0, 1);
  }
  if ((Rv.elder -= dt) <= 0) {
    Rv.elder = B.rivalElderEvery;
    if (RH && tribePop(S, 1) < B.rivalMax) {
      const t = findTile(c, centreX(RH), centreY(RH), B.rivalRange - 3, (x, y) => elderSpot(c, x, y));
      if (t) petLevel(c, t[0], t[1]);
    }
  }

  const left = S.homes.some((b) => b.tribe === 1) || S.vills.some((v) => v.tribe === 1) ||
    aloft(S).some((v) => v.tribe === 1);
  if (!left) {
    Rv.united = true;
    for (const s of S.structs) s.tribe = 0;
    if (RH) spark(c, centreX(RH), centreY(RH), 'heart', 14);
    c.emit({ k: 'toast', big: true, msg: 'The whole Red tribe has joined you. One people!' });
    c.emit({ k: 'sfx', id: 'magic' });
    c.emit({ k: 'ui' });
  }
}
