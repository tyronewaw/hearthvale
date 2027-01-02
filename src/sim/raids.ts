/**
 * The Red tribe on the road. When they are angry a horn sounds and a handful of them come for your store at nightfall, with
 * baskets and torches; they take a share of it, never all, and carry it home. When they think well of you they come by day,
 * with baskets of their own. And their elder goes from door to door, talking round whoever is about to leave them.
 * Nobody fights and nobody is hurt: what you do about raiders is up to the sort of god you are.
 */
import { BALANCE } from './balance';
import { feeling } from './belief';
import { domeAt } from './miracles';
import { isChild, isGrown, years } from './people';
import { feels, lose, regard } from './temper';
import { isWater } from './terrain';
import { centreX, centreY, doorOf, hearth, homeById, moveTo, rivalHearth, roundabout, sfx, spark, stepOut, storeSpots, toast, voice, HOME_GIRTH, type Ctx } from './village';
import { findWay, shore } from './way';
import { DAY, aloft, clamp, idx, tdist, tod, wd, wrap, type Home, type State, type Trip, type Vill } from './world';

const R = BALANCE.rivals, K = R.raid, E = R.envoys, T = R.temper;

/** Everyone who set out to raid you and isn't home yet, and whether there is such a raid at all. */
export const raiders = (S: State): Vill[] => S.vills.filter((v) => v.trip?.why === 'raid');
export const raidUnderWay = (S: State): boolean => !!S.rival?.raid;
/** Raiders who are still coming, or at the store now. */
export const comers = (S: State): Vill[] => S.vills.filter((v) => v.trip?.why === 'raid' && v.trip.st !== 'home');

const own = (v: Vill, k: number): number => (v.id * 0.6180339 + k * 0.754877) % 1;
const wet = (S: State, x: number, y: number): boolean => isWater(S, Math.floor(wrap(x)), Math.floor(wrap(y)));

/** How much one of them can carry off: the more mouths you feed, the more they bring to carry it in. */
export const basket = (S: State): number => Math.min(K.eachMost, K.each + S.popNow / K.eachPer);

/** What is in the basket goes back to your store (unless you gave it them: then it is theirs). */
export function spill(c: { S: State; emit?: Ctx['emit'] }, v: Vill): void {
  const g = v.trip;
  if (!g || g.got <= 0 || g.why === 'back') return;
  c.S.food = Math.min(999, c.S.food + g.got);
  if (g.why === 'raid' && c.S.rival) c.S.rival.took = Math.max(0, c.S.rival.took - g.got);
  c.emit?.({ k: 'raid', ev: 'drop', x: v.x, y: v.y, n: g.got });
  g.got = 0;
}
/** Home again by the way they came, or by a new one if they are not on it any more (`lost`). */
function turnBack(v: Vill, run: boolean, lost = false): void {
  const g = v.trip!;
  if (g.st !== 'home') {
    g.st = 'home';
    g.t = 0;
    // (the points behind them, nearest first)
    g.way = lost ? [] : g.way.slice(0, Math.max(1, g.leg)).reverse();
    g.leg = 0;
  } else if (lost) [g.way, g.leg] = [[], 0];
  delete g.glad;
  delete g.held;
  delete g.stuck;
  delete g.near;
  if (run) g.run = true;
}
/** Out of their wits: whatever they carry falls, and they run. */
export function flee(c: Ctx, v: Vill, lost = false): void {
  if (!v.trip || v.trip.why === 'back') return;
  if (v.trip.st !== 'home' || v.trip.got > 0) {
    spark(c, v.x, v.y, 'bang', 1);
    voice(c, 'red_pickup', v.x, v.y, v.id);
  }
  spill(c, v);
  turnBack(v, true, lost);
}
/** Something to run from came down here. */
export function scatterRaid(c: Ctx, x: number, y: number, r: number): void {
  for (const v of c.S.vills) if (v.trip && v.trip.why !== 'back' && tdist(v.x, v.y, x, y) < r) flee(c, v);
}
/** Something worth seeing happened here: their elder loses the thread, and the talk is over. */
export function distract(c: Ctx, x: number, y: number, r: number): void {
  for (const v of c.S.vills) if (v.trip?.why === 'talk' && tdist(v.x, v.y, x, y) < r) {
    delete v.trip;
    v.wave = 1.6;
    v.think = 2;
  }
}
/** Food poured out at raiders' feet: they fill their baskets, and that is all they came for. Says how much they took. */
export function feedRaiders(c: Ctx, x: number, y: number, n: number): number {
  const near = c.S.vills.filter((v) => v.trip?.why === 'raid' && !v.trip.got && v.trip.st !== 'home' && tdist(v.x, v.y, x, y) < 2.6);
  if (!near.length) return 0;
  const each = Math.min(basket(c.S), n / near.length);
  for (const v of near) {
    turnBack(v, false);
    v.trip!.got = each;
    v.trip!.why = 'back'; // (it was given: nobody has to win it back)
    spark(c, v.x, v.y, 'heart', 2);
    voice(c, 'red_join', v.x, v.y, v.id);
  }
  if (c.S.rival!.raid) c.S.rival!.raid.fed = (c.S.rival!.raid.fed ?? 0) + near.length;
  regard(c, 'fed', Math.min(1, n / BALANCE.scoop));
  toast(c, near.length > 1 ? 'They fill their baskets from your hand and turn for home, glad of it' : 'A raider fills a basket from your hand and turns for home, glad of it');
  return each * near.length;
}
/** One of theirs who was out on an errand, or wants nothing of you, comes down out of your hand. */
export function setLoose(c: Ctx, v: Vill, thrown: boolean, quiet: boolean): void {
  const g = v.trip ?? (v.trip = { why: 'back', st: 'home', way: [], leg: 0, t: 0, got: 0, off: 0 });
  if (g.why === 'raid' && !thrown && !quiet) {
    regard(c, 'spared');
    toast(c, 'The raider looks up at you, and then goes home to tell them');
  }
  spill(c, v);
  turnBack(v, thrown, true);
  if (g.why === 'talk') g.why = 'back';
}

// ---------------------------------------------------------------- once a second

/** Who could be asked to go: grown, not old, with nobody in their arms, and nowhere else to be. */
const fit = (S: State, v: Vill): boolean => v.tribe === 1 && !v.trip && !v.end && !v.arms && v.baby <= 0 && v.dizzy <= 0 && v.grief <= 0 && v.id !== S.rival!.speaker && isGrown(S, v) && years(S, v) < 50 && !isWater(S, Math.floor(v.x), Math.floor(v.y));

/** They gather at their Hearth and set out for yours. */
function setOut(c: Ctx, why: 'raid' | 'gift', n: number): number {
  const S = c.S, A = rivalHearth(S)!, B = hearth(S)!, ax = centreX(A), ay = centreY(A), spot = storeSpots(S).find((s) => s.k === 'food') ?? { x: centreX(B), y: centreY(B) };
  const way = findWay(c, [ax, ay], [spot.x, spot.y]);
  if (!way) return 0;
  const men = S.vills.filter((v) => fit(S, v)).sort((p, q) => tdist(p.x, p.y, ax, ay) + own(p, 5) * 6 - tdist(q.x, q.y, ax, ay) - own(q, 5) * 6).slice(0, n);
  for (const [i, v] of men.entries()) {
    if (v.in) {
      const b = homeById(S, v.home);
      if (b) stepOut(v, b);
      v.in = false;
    }
    v.goal = v.spot = v.chop = null;
    v.st = '';
    v.rush = 0;
    delete v.call;
    v.trip = { why, st: 'go', way: way.slice(1).map((p) => [...p]), leg: 0, t: -i * 0.7, got: why === 'gift' ? E.each : 0, off: ((i % 3) - 1) * 0.45 + (own(v, 2) - 0.5) * 0.25 };
  }
  return men.length;
}

export function stepRaids(c: Ctx, dt: number): void {
  const S = c.S, Rv = S.rival!, A = rivalHearth(S), B = hearth(S);
  Rv.raidIn = Math.max(0, Rv.raidIn - dt);
  Rv.giftIn = Math.max(0, Rv.giftIn - dt);
  stepSpeaker(c, dt);
  if (Rv.raid) return watch(c, dt, B ? [centreX(B), centreY(B)] : null);
  if (!A || !B) return;
  const far = tdist(centreX(A), centreY(A), centreX(B), centreY(B)) * 1.06, now = tod(S.t), feel = feels(S);
  if (Rv.temper < T.angry && Rv.raidIn <= 0 && S.t >= (K.day - 1) * DAY && S.popNow >= K.people && S.food >= K.food && S.fest <= 0 && Rv.fest <= 0) {
    // (off in the afternoon, to be there when it gets dark)
    const leave = K.dusk - far / K.pace / DAY;
    if (now < leave || now > leave + 0.06) return;
    const grown = S.vills.reduce((n, v) => n + (v.tribe === 1 && isGrown(S, v) ? 1 : 0), 0);
    const n = setOut(c, 'raid', Math.min(K.men[1], K.men[0] + Math.floor((T.angry - Rv.temper) / K.per) + Math.floor(S.popNow / K.menPer), Math.floor(grown * K.part)));
    Rv.raidIn = DAY * (K.gap[0] + ((K.gap[1] - K.gap[0]) * (Rv.temper + 100)) / 90);
    if (!n) return;
    Rv.raid = { t: 0, n, from: -1, turned: 0, said: false };
    Rv.took = 0;
    c.emit({ k: 'raid', ev: 'horn', x: centreX(A), y: centreY(A), n });
    c.emit({ k: 'toast', msg: 'A horn from the Red tribe: raiders are coming for your store', big: true });
  } else if (feel === 'friend' && Rv.giftIn <= 0 && now > 0.22 && now < 0.5 && S.popNow >= E.people) {
    if (setOut(c, 'gift', E.men)) Rv.giftIn = E.gap * DAY;
  }
}

/** While a raid is on: your people see them coming, and what came of it is said once. */
function watch(c: Ctx, dt: number, at: [number, number] | null): void {
  const S = c.S, Rv = S.rival!, all = raiders(S), on = comers(S), up = [...aloft(S)].some((v) => v.trip?.why === 'raid');
  if (!on.length && !up && !Rv.raid!.said) {
    Rv.raid!.said = true;
    const n = Math.round(Rv.took), v = all[0];
    // (those you fed have had their say already)
    if (n > 0 || !Rv.raid!.fed) {
      c.emit({ k: 'toast', msg: n > 0 ? `Raiders are carrying off ${n} food. Catch or frighten them on the way and they will drop it` : 'The raiders are going home with empty baskets', big: true });
      c.emit({ k: 'raid', ev: 'away', x: v?.x ?? at?.[0] ?? 0, y: v?.y ?? at?.[1] ?? 0, n });
    }
  }
  // (nobody wanders about for ever, whatever came between them and home)
  if ((Rv.raid!.t += dt) > DAY * 1.5) for (const v of all) delete v.trip;
  if (!all.length && !up) return void (Rv.raid = null);
  if (!at) return;
  const first = on.reduce<Vill | null>((m, v) => (!m || tdist(v.x, v.y, ...at) < tdist(m.x, m.y, ...at) ? v : m), null);
  if (first && tdist(first.x, first.y, ...at) < K.see) stand(c, first, at);
  for (const r of on) for (const v of S.vills) {
    if (v.tribe !== 0 || v.in || v.end || v.dizzy > 0 || v.vigil || v.call?.why === 'guard' || tdist(v.x, v.y, r.x, r.y) > 4) continue;
    if (isChild(S, v) || feeling(v) < 0.3) hide(c, v, r);
  }
}
/** Children, and whoever doesn't trust in you, get out of the way. Nobody lays a hand on them. */
function hide(c: Ctx, v: Vill, r: Vill): void {
  const S = c.S, b = homeById(S, v.home);
  if (b && tdist(b.x + 0.5, b.y + 0.5, v.x, v.y) < 1.7) {
    v.in = true;
    v.mv = false;
    delete v.call;
    return;
  }
  for (let i = 0; i < 5; i++) {
    const a = Math.atan2(wd(r.y, v.y), wd(r.x, v.x)) + (i % 2 ? 1 : -1) * i * 0.4, x = wrap(v.x + Math.cos(a) * 4), y = wrap(v.y + Math.sin(a) * 4);
    if (wet(S, x, y) || c.bmap[idx(Math.floor(x), Math.floor(y))]) continue;
    v.herd = { x, y, t: 3, w: 0 };
    v.spot = v.goal = null;
    v.st = '';
    break;
  }
}
/** Those who love you come and stand shoulder to shoulder in front of the store. */
function stand(c: Ctx, r: Vill, at: [number, number]): void {
  const S = c.S, s = storeSpots(S).find((o) => o.k === 'food');
  if (!s) return;
  const post = S.vills.filter((v) => v.call?.why === 'guard');
  // (each keeps an eye on whoever is nearest)
  const on = comers(S);
  for (const v of post) {
    v.call!.t = 4;
    const o = on.reduce((m, w) => (tdist(w.x, w.y, v.x, v.y) < tdist(m.x, m.y, v.x, v.y) ? w : m), r);
    v.call!.to = [o.x, o.y];
  }
  if (post.length >= K.stand) return;
  const more = S.vills.filter((v) => v.tribe === 0 && !v.end && !v.arms && v.dizzy <= 0 && !v.herd && !v.vigil && !v.call && feeling(v) >= 0.3 && isGrown(S, v) && years(S, v) < 60 && tdist(v.x, v.y, ...at) < 16)
    .sort((p, q) => tdist(p.x, p.y, s.x, s.y) - tdist(q.x, q.y, s.x, s.y)).slice(0, K.stand - post.length);
  const a = Math.atan2(wd(s.y, r.y), wd(s.x, r.x));
  for (const [i, v] of more.entries()) {
    const n = post.length + i, side = ((n + 1) >> 1) * (n % 2 ? 1 : -1) * 0.52, x = wrap(s.x + Math.cos(a) * 1.5 - Math.sin(a) * side), y = wrap(s.y + Math.sin(a) * 1.5 + Math.cos(a) * side);
    // (on open ground, and not half inside a wall)
    if (wet(S, x, y) || [-0.45, 0, 0.45].some((i) => [-0.45, 0, 0.45].some((j) => c.bmap[idx(Math.floor(wrap(x + i)), Math.floor(wrap(y + j)))]))) continue;
    // (out of bed, if need be)
    const b = v.in ? homeById(S, v.home) : null;
    if (b) stepOut(v, b);
    v.in = false;
    v.call = { x, y, t: 7, why: 'guard', to: [r.x, r.y] };
    v.spot = v.goal = v.chop = null;
  }
}

// ---------------------------------------------------------------- their elder

/** Whoever speaks for them: the oldest who still gets about. */
function speakerOf(S: State): Vill | null {
  const Rv = S.rival!, was = S.vills.find((v) => v.id === Rv.speaker);
  if (was && was.tribe === 1 && !was.end) return was;
  let best: Vill | null = null;
  for (const v of S.vills) if (v.tribe === 1 && !v.end && !v.trip && years(S, v) >= 40 && years(S, v) < 62 && (!best || v.born < best.born)) best = v;
  Rv.speaker = best?.id ?? (aloft(S).some((v) => v.id === Rv.speaker) ? Rv.speaker : 0);
  return best;
}
function stepSpeaker(c: Ctx, dt: number): void {
  const S = c.S, Rv = S.rival!, L = R.elder;
  if ((Rv.talkIn -= dt) > 0) return;
  Rv.talkIn = L.every;
  const v = speakerOf(S);
  if (!v || v.trip || v.dizzy > 0 || Rv.temper > T.friend || S.fest > 0) return;
  let b: Home | null = null;
  for (const o of S.homes) if (o.tribe === 1 && o.bel > L.from && (!b || o.bel > b.bel)) b = o;
  if (!b) return;
  if (v.in) {
    const h = homeById(S, v.home);
    if (h) stepOut(v, h);
    v.in = false;
  }
  const [dx, dy] = doorOf(b), r = HOME_GIRTH[b.lv]! + 0.75;
  v.goal = v.spot = null;
  v.st = '';
  v.trip = { why: 'talk', st: 'go', way: [[wrap(b.x + 0.5 + dx * r), wrap(b.y + 0.5 + dy * r)]], leg: 0, t: 0, got: 0, off: 0, to: b.id };
}
function talk(c: Ctx, v: Vill, g: Trip, dt: number): void {
  const S = c.S, b = homeById(S, g.to ?? 0), L = R.elder;
  g.t += dt;
  if (!b || b.tribe !== 1 || g.t > (g.st === 'go' ? 45 : L.talk) || S.fest > 0) return void delete v.trip;
  if (g.st === 'go') {
    [v.tx, v.ty] = g.way[0]!;
    if (!moveTo(c, v, dt, L.pace, false)) return;
    g.st = 'stay';
    g.t = 0;
    voice(c, 'red_chatter', v.x, v.y, v.id);
  }
  v.mv = false;
  v.face = Math.atan2(wd(v.y, b.y + 0.5), wd(v.x, b.x + 0.5));
  lose(b, L.takes * dt);
}

// ---------------------------------------------------------------- on the way

/** One step of somebody's errand. False: they are in the water, or done, and the usual rules go for them. */
export function stepTrip(c: Ctx, v: Vill, dt: number): boolean {
  const g = v.trip!, S = c.S, Rv = S.rival;
  if (v.tribe === 0 || !Rv || Rv.united) {
    spill(c, v);
    delete v.trip;
    v.think = 0;
    return false;
  }
  v.st = '';
  if (g.why === 'talk') return talk(c, v, g, dt), true;
  const H = hearth(S), d = H ? tdist(v.x, v.y, centreX(H), centreY(H)) : 99;
  if (g.why === 'raid' && frightened(c, v, g, d, dt)) return true;
  if (g.st === 'stay') return atStore(c, v, g, dt), true;
  if (!g.way.length) {
    // thrown or carried off the way: first ashore, and then home from wherever this is
    if (wet(S, v.x, v.y)) return false;
    const A = rivalHearth(S), way = A && findWay(c, [v.x, v.y], [centreX(A), centreY(A)]);
    if (!way) return delete v.trip, false;
    g.way = way.slice(1);
    g.leg = 0;
  }
  if (g.t < 0) return (g.t += dt), (v.mv = false), true; // (one after another)
  const last = g.leg >= g.way.length - 1, [px, py] = g.way[Math.min(g.leg, g.way.length - 1)]!, [qx, qy] = g.way[g.leg - 1] ?? [v.x, v.y], a = Math.atan2(wd(qy, py), wd(qx, px));
  // (at your store they come up against whoever stands in front of it first)
  const line = g.why === 'raid' && g.st === 'go' && !g.past && S.vills.some((o) => o.call?.why === 'guard'), ring = g.st === 'home' ? 4.5 : line ? 2.3 : 0.9 + own(v, 7) * 0.5;
  if (last && tdist(v.x, v.y, px, py) < ring) return arrive(c, v, g), true;
  const ox = wrap(px - Math.sin(a) * g.off), oy = wrap(py + Math.cos(a) * g.off), o = idx(Math.floor(ox), Math.floor(oy)), side = !last && g.leg > 0 && !wet(S, ox, oy) && !shore(S, Math.floor(ox), Math.floor(oy)) && !c.bmap[o] && !S.tree[o] && !S.rock[o];
  stride(c, v, g, side ? ox : px, side ? oy : py, dt);
  return true;
}

/** What raiders run from, stop for, or are stopped by. True if that is what they are doing now. */
function frightened(c: Ctx, v: Vill, g: Trip, d: number, dt: number): boolean {
  const S = c.S, P = S.pet;
  if (g.st === 'home') return false;
  if (P && !(P.act?.id === 'sleep' && P.act.ph === 'do') && tdist(P.x, P.y, v.x, v.y) < K.creature + P.stage) return flee(c, v), false;
  // the hand of a god who is dreaded, right over them
  if (S.tier < 0 && c.handGround && tdist(v.x, v.y, ...c.handGround) < 1.9) {
    v.mv = false;
    v.call = { x: v.x, y: v.y, t: 0.3, why: 'fear' };
    if ((g.held = Math.max(0, g.held ?? 0) + dt) > 1.3) return delete v.call, flee(c, v), false;
    return true;
  }
  if (v.call?.why === 'fear') delete v.call;
  if (S.fest > 0 && d < 15) {
    if (!g.glad) {
      if (!S.vills.some((o) => o.trip?.glad)) toast(c, 'The raiders hear your music, put down their baskets and come dancing');
      spill(c, v);
      g.glad = true;
      g.held = 0;
    }
    if (d > 3.2) stride(c, v, g, v.x + wd(v.x, g.way[g.way.length - 1]![0]), v.y + wd(v.y, g.way[g.way.length - 1]![1]), dt);
    else v.mv = false;
    return true;
  }
  if (g.glad) {
    regard(c, 'fest', 0.5);
    turnBack(v, false);
    return false;
  }
  // a dome they cannot walk into
  const a = v.face, D = domeAt(S, wrap(v.x + Math.cos(a) * 0.6), wrap(v.y + Math.sin(a) * 0.6)) ?? domeAt(S, v.x, v.y);
  if (D && (g.held = (g.held ?? 0) + dt) > 0) {
    v.mv = false;
    if (g.held > 5) turnBack(v, false);
    return true;
  }
  return false;
}

/** Is there so much water ahead that it takes a raft? (They wade a brook.) */
function wide(S: State, v: Vill, g: Trip): boolean {
  let x = v.x, y = v.y, far = 0;
  for (let i = g.leg; i < g.way.length; i++) {
    const [px, py] = g.way[i]!, dx = wd(x, px), dy = wd(y, py), d = Math.hypot(dx, dy), n = Math.ceil(d / 0.25) || 1;
    for (let k = 1; k <= n; k++) {
      if (!wet(S, x + (dx * k) / n, y + (dy * k) / n)) return false;
      if ((far += d / n) > 2.9) return true;
    }
    [x, y] = [px, py];
  }
  return false;
}

/** One stride towards a point, over land, and by raft over water. */
function stride(c: Ctx, v: Vill, g: Trip, x: number, y: number, dt: number): void {
  const S = c.S, dx = wd(v.x, x), dy = wd(v.y, y), d = Math.hypot(dx, dy) || 1e-3, sea = wet(S, v.x, v.y);
  const sp = (sea ? K.sail : g.run ? K.run : K.pace * (g.st === 'home' ? 1.05 : 1)) * (0.97 + own(v, 4) * 0.06), step = Math.min(d, sp * dt);
  let nx = v.x + (dx / d) * step, ny = v.y + (dy / d) * step;
  if (!sea) {
    [v.tx, v.ty] = [wrap(x), wrap(y)];
    [nx, ny] = roundabout(c, v, nx, ny, step);
  }
  // (shoulder to shoulder, not one inside the other)
  if (g.why !== 'talk') for (const w of S.vills) if (w.trip && w !== v) {
    const e = tdist(nx, ny, w.x, w.y);
    if (e >= 0.36 || e < 1e-4) continue;
    const X = nx + (wd(w.x, nx) / e) * step * 0.6, Y = ny + (wd(w.y, ny) / e) * step * 0.6;
    if (wet(S, X, Y) === sea && !c.bmap[idx(Math.floor(wrap(X)), Math.floor(wrap(Y)))]) [nx, ny] = [X, Y];
  }
  v.face = Math.atan2(wd(v.y, ny), wd(v.x, nx));
  v.x = wrap(nx);
  v.y = wrap(ny);
  [v.tx, v.ty] = [v.x, v.y];
  v.mv = true;
  if (!wet(S, v.x, v.y)) delete g.raft;
  else if (!sea && wide(S, v, g)) g.raft = true;
  if (d < 0.55 && g.leg < g.way.length - 1 && !g.glad) return void (g.leg++, delete g.stuck, delete g.near);
  // up against something that wasn't there when they set out: another way, or the next point
  const to = tdist(v.x, v.y, x, y);
  if (to < (g.near ?? 1e9) - step * 0.35) [g.near, g.stuck] = [to, 0];
  else g.stuck = (g.stuck ?? 0) + dt;
  if (g.stuck > 2.5) {
    delete g.stuck;
    delete g.near;
    const way = g.glad ? null : findWay(c, [v.x, v.y], g.way[g.way.length - 1]!);
    if (way && way.length > 1) [g.way, g.leg] = [[...g.way.slice(0, g.leg), ...way.slice(1)], g.leg];
  }
}

function arrive(c: Ctx, v: Vill, g: Trip): void {
  const S = c.S, Rv = S.rival!;
  if (g.st === 'home') {
    delete v.trip;
    v.think = 0;
    return;
  }
  if (g.why === 'raid' && Rv.raid) {
    const Q = Rv.raid;
    if (Q.from < 0) {
      Q.from = S.food;
      Q.turned = Math.min(Q.n - 1, Math.floor(S.vills.reduce((n, o) => n + (o.call?.why === 'guard' ? 1 : 0), 0) / 2));
      if (Q.turned) toast(c, `Your people stand in front of the store, and ${Q.turned > 1 ? 'some of the raiders think' : 'one of the raiders thinks'} better of it`);
    }
    if (Q.turned > 0) {
      Q.turned--;
      spark(c, v.x, v.y, 'bang', 1);
      return turnBack(v, true);
    }
    // whoever gets past them has to go round the end of the line
    const end = g.way[g.way.length - 1]!;
    if (!g.past && S.vills.some((o) => o.call?.why === 'guard')) {
      g.past = true;
      const a = Math.atan2(wd(end[1], v.y), wd(end[0], v.x));
      for (const k of v.id % 2 ? [1.5, -1.5] : [-1.5, 1.5]) {
        const x = wrap(end[0] + Math.cos(a + k) * 2.4), y = wrap(end[1] + Math.sin(a + k) * 2.4);
        if (wet(S, x, y) || c.bmap[idx(Math.floor(x), Math.floor(y))]) continue;
        g.way = [...g.way.slice(0, -1), [x, y], end];
        g.leg = g.way.length - 2;
        delete g.near;
        return;
      }
      return;
    }
  }
  g.st = 'stay';
  g.t = 0;
  v.mv = false;
  if (g.why === 'gift' && g.got > 0 && !S.vills.some((o) => o !== v && o.trip?.why === 'gift' && o.trip.st === 'stay')) {
    const n = S.vills.reduce((k, o) => k + (o.trip?.why === 'gift' ? o.trip.got : 0), 0);
    toast(c, `The Red tribe thinks well of you, and has sent ${Math.round(n)} food`);
    c.emit({ k: 'raid', ev: 'gift', x: v.x, y: v.y, n });
  }
}

/** At the store: filling a basket, or emptying one and sitting down by your fire. */
function atStore(c: Ctx, v: Vill, g: Trip, dt: number): void {
  const S = c.S, Rv = S.rival!, s = storeSpots(S).find((o) => o.k === 'food');
  g.t += dt;
  v.mv = false;
  if (s) v.face = Math.atan2(wd(v.y, s.y), wd(v.x, s.x));
  if (g.why === 'gift') {
    if (g.got > 0 && g.t > 1.2) {
      S.food = Math.min(999, S.food + g.got);
      g.got = 0;
      spark(c, v.x, v.y, 'heart', 2);
      sfx(c, 'settle');
    }
    if (g.t > E.stay) turnBack(v, false);
    return;
  }
  if (g.t < K.fill) return;
  const Q = Rv.raid, got = Q ? clamp(Math.min(basket(S), (Q.from * K.share) / Q.n, S.food - K.food), 0, 999) : 0;
  S.food -= got;
  Rv.took += got;
  g.got = got;
  spark(c, v.x, v.y, 'puff', 2);
  turnBack(v, false);
  // (one after another, as they came)
  if (Q) g.t = S.t - (Q.next = Math.max(S.t, (Q.next ?? 0) + K.apart));
}
