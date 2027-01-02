/**
 * Buildings that comfort or frighten, after Black & White 2. A Well and a Spike are for anyone: people who live and work
 * round them lean a little more to love or to dread every second, and each is good for something besides. The Baths come
 * to a god its people know to be kind, the Pit to one they know to be cruel. Nobody is ever hurt for good in any of them.
 */
import { BALANCE } from './balance';
import { gainPower, harm, powerCap } from './belief';
import { STRUCTS, type StructKind } from './defs';
import { note } from './known';
import { spoil } from './wishes';
import { mark } from './land';
import { nudgeNature } from './nature';
import { familyOf, isChild, nameOf } from './people';
import { centreX, centreY, sfx, sizeOf, spark, toast, voice, wayOf, type Ctx } from './village';
import { clamp, idx, tdist, wd, wrap, type State, type Struct, type Vill } from './world';

const K = BALANCE.comfort;

/** Whether your nature has earned you this kind of building (and keeps it at work once it stands). */
export const earned = (S: State, k: StructKind): boolean => !STRUCTS[k].side || STRUCTS[k].side! * S.tier > 0;
/** Built, and a god of the right kind to keep it going: the Baths of one who turned cruel run dry, and a kind god's Pit is boarded over. */
export const running = (S: State, s: Struct): boolean => s.prog >= 1 && earned(S, s.k);

/** The nearest finished building of ours of one of these kinds within r of a place. */
export function nearest(S: State, x: number, y: number, r: number, ...kinds: StructKind[]): Struct | null {
  let best: Struct | null = null;
  for (const s of S.structs) {
    if (s.tribe !== 0 || s.prog < 1 || !kinds.includes(s.k)) continue;
    const d = tdist(centreX(s), centreY(s), x, y);
    if (d < r) [best, r] = [s, d];
  }
  return best;
}
/** The Well or the Spike that somebody here feels: the nearer of them, and only that one. */
export const comfortNear = (S: State, x: number, y: number): Struct | null => nearest(S, x, y, K.near, 'well', 'spike');

/** In the Baths, not on the way there. */
export const bathing = (v: Vill): boolean => v.st === 'bathe' && !v.mv;

/** Towards love or dread, a part of the way, but never back from further than that. */
const lean = (v: Vill, to: number, part: number): void => {
  if (to > 0 ? v.lean < to : v.lean > to) v.lean += (to - v.lean) * part;
};

/** Once a second: what people feel from where they are. */
export function stepComfort(c: Ctx, dt: number): void {
  const S = c.S;
  const some = S.structs.some((s) => s.k === 'well' || s.k === 'spike');
  for (const v of S.vills) {
    if (v.tribe !== 0) continue;
    const s = some ? comfortNear(S, v.x, v.y) : null;
    if (s) {
      v.by = s.k as 'well' | 'spike';
      lean(v, K[v.by].to, K.pull * dt);
    } else if (v.by) delete v.by;
    if (bathing(v)) {
      lean(v, K.baths.to, K.baths.pull * dt);
      v.grief = Math.max(0, v.grief - K.baths.mend * dt);
      if (v.tired > S.t) v.tired -= K.baths.mend * dt;
    }
    // (workers feel the Spike by their workplace, wherever in the fields they have got to)
    if (some && v.type === 'worker') {
      const job = v.role === 'builder' ? undefined : S.structs.find((o) => o.id === v.job);
      if (nearest(S, job ? centreX(job) : v.x, job ? centreY(job) : v.y, K.spike.work, 'spike')) v.goad = S.t + 2;
    }
  }
}

// ---------------------------------------------------------------- the Pit

/** Ready to take somebody: nobody is in it, and it has had its rest. */
export const pitReady = (S: State, s: Struct): boolean => running(S, s) && S.t - (s.fed ?? -1e9) >= K.pit.rest && !S.below.some((v) => v.pit?.at === s.id);

/** Somebody was put down on the Pit. True if it took them; if not, `say` is told why. */
export function intoPit(c: Ctx, v: Vill, s: Struct, say: (msg: string) => void): boolean {
  const S = c.S;
  const no = !earned(S, 'pit') ? 'The Pit is boarded over. It only opens for a cruel god'
    : isChild(S, v) ? 'Not even the Pit takes children'
    : v.end > 0 ? `${nameOf(v)} has only a little time left. The Pit lets them be`
    : !pitReady(S, s) ? 'The Pit is not hungry yet' : '';
  if (no) {
    say(no);
    return false;
  }
  const f = familyOf(S, v), x = centreX(s), y = centreY(s), was = S.faith;
  s.fed = S.t;
  note(S, v, 'pit');
  spoil(c, v, 'pit');
  v.pit = { at: s.id, t: K.pit.down };
  v.goal = v.spot = v.chop = null;
  v.in = v.mv = false;
  S.below.push(v);
  gainPower(S, powerCap(S) * K.pit.power);
  harm(c, [v, ...[f.mate, f.ma, f.pa].filter((o): o is Vill => !!o), ...f.kids], K.pit.family, x, y, K.pit.seenR, K.pit.seen);
  nudgeNature(S, 'pit', -1);
  mark(c, x, y, 4, -1);
  sfx(c, 'pit');
  voice(c, 'throw', x, y, v.id);
  c.emit({ k: 'pit', id: s.id, x, y, out: false });
  toast(c, `The Pit has ${nameOf(v)}. ${Math.round(S.faith - was)} prayer power`);
  return true;
}

/** Those in the Pit climb out again when their time is up, or when it is taken down round them. */
export function stepBelow(c: Ctx, dt: number): void {
  const S = c.S;
  for (const v of S.below.slice()) {
    const s = S.structs.find((o) => o.id === v.pit!.at);
    if ((v.pit!.t -= dt) > 0 && s) continue;
    S.below.splice(S.below.indexOf(v), 1);
    delete v.pit;
    if (s) {
      // out over the plank, at the front
      const a = Math.PI / 2 - wayOf(s), r = sizeOf(s) / 2 + 0.3;
      v.x = wrap(centreX(s) + Math.cos(a) * r);
      v.y = wrap(centreY(s) + Math.sin(a) * r);
      v.face = a;
    }
    [v.px, v.py] = [v.tx, v.ty] = [v.x, v.y];
    v.st = '';
    v.dizzy = 1.6;
    v.lean = Math.min(v.lean, -0.9);
    v.spur = Math.max(v.spur, S.t + K.pit.spur);
    S.vills.push(v);
    spark(c, v.x, v.y, 'puff', 4);
    voice(c, 'land', v.x, v.y, v.id);
    c.emit({ k: 'pit', id: s?.id ?? 0, x: v.x, y: v.y, out: true });
    if (s) toast(c, `${nameOf(v)} has climbed out of the Pit`);
  }
}

// ---------------------------------------------------------------- going there

/** A seat on the edge of Baths near (x, y), if there is room. */
export function poolside(c: Ctx, x: number, y: number): [number, number] | null {
  const S = c.S, s = nearest(S, x, y, BALANCE.visitRange, 'baths');
  if (!s || !running(S, s)) return null;
  const seats = K.baths.round.length + K.baths.deep.length, k = c.rng.int(seats);
  for (let i = 0; i < seats; i++) {
    const [px, py] = seat(s, (k + i * 3) % seats);
    if (!S.vills.some((v) => v.spot && tdist(v.spot[0], v.spot[1], px, py) < 0.15)) return [px, py];
  }
  return null;
}
/** Where they bathe: round the open front of the pool on its rim, clear of the steps and the posts, and four right in the water. */
function seat(s: Struct, i: number): [number, number] {
  const B = K.baths, [off, r] = i < B.round.length ? [B.round[i]!, B.rim] : B.deep[i - B.round.length]!, a = Math.PI / 2 - wayOf(s) + off;
  return [wrap(centreX(s) + Math.cos(a) * r), wrap(centreY(s) + Math.sin(a) * r)];
}
/** Somebody has reached where they were going: if that is the edge of the Baths, in they go. */
export function bathe(S: State, v: Vill): boolean {
  const s = nearest(S, v.x, v.y, K.baths.rim + 0.2, 'baths');
  if (!s || !running(S, s)) return false;
  v.st = 'bathe';
  v.face = Math.atan2(wd(v.y, centreY(s)), wd(v.x, centreX(s)));
  return true;
}

/** Somewhere to stand and talk by a Well near (x, y). */
export function wellside(c: Ctx, x: number, y: number): [number, number] | null {
  const S = c.S, s = nearest(S, x, y, K.well.visit, 'well');
  if (!s) return null;
  for (let i = 0; i < 6; i++) {
    const a = c.rng.next() * 6.3, r = 0.85 + c.rng.next() * 0.45, px = wrap(centreX(s) + Math.cos(a) * r), py = wrap(centreY(s) + Math.sin(a) * r), t = idx(Math.floor(px), Math.floor(py));
    if (!c.bmap[t] && !S.tree[t] && !S.rock[t] && !S.vills.some((v) => v.spot && tdist(v.spot[0], v.spot[1], px, py) < 0.3)) return [px, py];
  }
  return null;
}

/** How winter treats the wheat of a farm: hardly at all beside a Well. */
export const thawed = (S: State, f: Struct, season: number): number =>
  season < K.well.winter && nearest(S, centreX(f), centreY(f), K.well.farm, 'well') ? K.well.winter : season;

/** How much a Spike keeps children from a home. */
export const shadowed = (S: State, x: number, y: number): number => (nearest(S, x, y, K.spike.work, 'spike') ? K.spike.births : 1);

/** What the ground round each of them comes to, whatever the village feels (−1 to 1). */
export const groundFor = (S: State, s: Struct): number => (s.prog < 1 || !running(S, s) ? 0 : clamp(s.k === 'well' ? 0.5 : s.k === 'spike' ? -0.65 : s.k === 'baths' ? 0.6 : s.k === 'pit' ? -0.8 : 0, -1, 1));
