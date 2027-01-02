/**
 * Who people are: their age, name and family, who they love, the children they have, and how it ends.
 * After the villagers of Black & White 2: they age, pair up, need room at home for children, the
 * hand can make a match, and the old die. They walk to the burial ground, their family comes to
 * say goodbye, and a grave stays. Nobody dies of anything else. With RULES.death off nobody dies
 * at all: the very old go to the Hearth and begin again as a baby in the family.
 *
 * Everyone is a real person (a Vill) all the time, indoors (`in`) or out. `Home.pop` is only
 * the number of people who live there.
 */
import { feeling } from './belief';
import { BALANCE, RULES } from './balance';
import { BMAX } from './defs';
import { canGrow } from './homes';
import { hunger, joy } from './hunger';
import { meet, note, toldAgain, toldBirth, toldDeath, toldFading, toldWed } from './known';
import { closeWish } from './wishes';
import { hash2 } from './rng';
import { isWater } from './terrain';
import { BLANK, findTile, foundNear, hearth, homeById, mkV, rivalHearth, spark, stepOut, voice, type Ctx } from './village';
import { aloft, clamp, idx, tdist, wrap, type Home, type State, type Vill } from './world';

const B = BALANCE;
/** Ages in years: children's go by in BALANCE.year seconds, everyone else's in BALANCE.grownYear. */
export const TODDLER = 3, ADULT = 16, ELDER = 60;
/** Women have children up to this age. */
const LAST_CHILD = 48;

export type Stage = 'baby' | 'child' | 'adult' | 'elder';
const YOUTH = ADULT * B.year;
export const years = (S: State, v: Vill): number => {
  const t = S.t - v.born;
  return t < YOUTH ? t / B.year : ADULT + (t - YOUTH) / B.grownYear;
};
/** When someone who is this many years old now was born. */
export const bornAgo = (S: State, age: number): number => S.t - (age < ADULT ? age * B.year : YOUTH + (age - ADULT) * B.grownYear);
export function stageOf(S: State, v: Vill): Stage {
  const y = years(S, v);
  return y < TODDLER ? 'baby' : y < ADULT ? 'child' : y < ELDER ? 'adult' : 'elder';
}
export const isChild = (S: State, v: Vill): boolean => years(S, v) < ADULT;
export const isGrown = (S: State, v: Vill): boolean => years(S, v) >= ADULT;
/** The last year of someone's life: 76 to 89, their own, and whatever they have been given on top. */
export const lastYear = (v: Vill): number => 76 + (hash2(v.id, 13 + v.lives) % 14) + v.more;

const MEN = ('Abel Adair Alby Arlo Asa Baird Barra Bram Bron Cael Calder Col Corin Dag Dale Darro Doran Edric Eldo Emrik Fane Faro Fenn Finn Galen Garrik ' +
  'Gorm Hale Harl Hob Ilan Ivo Jarek Joss Kael Keir Kip Lark Leif Lorn Marek Milo Moss Nial Oren Orin Osk Otto Pell Perrin Quill Rafe Reed Roan Rook ' +
  'Rufus Sorrel Stig Tam Tarn Teo Thorn Toby Tor Ulf Umber Vale Wade Wick Yorik Zeb').split(' ');
const WOMEN = ('Ada Aila Alma Anwen Asta Aven Bea Bree Briar Bryn Cala Cora Dalla Della Dove Edda Elin Elka Esme Etta Fara Fern Freya Gale Greta Hanna ' +
  'Hazel Heath Hilda Ida Ilsa Inga Isla Ivy Juno Kaia Kara Lark Lena Lilja Linnet Lora Maeve Maren Mira Moira Myrtle Nell Nessa Nora Oda Olwen Orla ' +
  'Petra Poppy Raya Romy Rosa Runa Sage Selma Signe Sunna Tansy Thea Tilda Una Vera Wren Yara Ylva Zinnia').split(' ');
export function nameOf(v: { id: number; sex: 0 | 1; alias?: number }): string {
  const list = v.sex ? WOMEN : MEN;
  return list[hash2(v.id, 77 + (v.alias ?? 0)) % list.length]!;
}
/** Give somebody new another name while theirs is already taken by one of these. */
export function christen(v: Vill, others: Iterable<Vill>): void {
  const taken = new Set<string>();
  for (const o of others) if (o !== v) taken.add(nameOf(o));
  for (let i = 1; i < 40 && taken.has(nameOf(v)); i++) v.alias = i * 101;
}
/** Everyone you know who is still about. */
const acquaintances = (c: Ctx): Vill[] => c.S.known.map((k) => c.who.get(k.id)).filter((v): v is Vill => !!v);

/** Someone new and grown up: their sex, and an age between 18 and 34, always the same for an id. */
export const grownUp = (S: State, id: number): Pick<Vill, 'sex' | 'born'> => ({ sex: (hash2(id, 5) % 2) as 0 | 1, born: bornAgo(S, 18 + (hash2(id, 6) % 160) / 10) });

/** Parent and child, or brothers and sisters. */
export const related = (a: Vill, b: Vill): boolean =>
  a.id === b.ma || a.id === b.pa || b.id === a.ma || b.id === a.pa || (a.ma > 0 && a.ma === b.ma) || (a.pa > 0 && a.pa === b.pa);

export interface Family { mate?: Vill; ma?: Vill; pa?: Vill; kids: Vill[] }
/** The family around someone, as they are today (those in the hand or the air too). */
export function familyOf(S: State, v: Vill): Family {
  const f: Family = { kids: [] }, all = S.vills.slice();
  all.push(...aloft(S));
  for (const o of all) {
    if (o === v) continue;
    if (o.id === v.mate) f.mate = o;
    if (o.id === v.ma) f.ma = o;
    if (o.id === v.pa) f.pa = o;
    if ((o.ma === v.id || o.pa === v.id) && o.born > v.born) f.kids.push(o);
  }
  f.kids.sort((a, b) => a.born - b.born);
  return f;
}

// ---------------------------------------------------------------- homes

/** Give up their place at home. */
export function moveOut(c: Ctx, v: Vill): void {
  const b = homeById(c.S, v.home);
  if (b) b.pop = Math.max(0, b.pop - 1);
  v.home = null;
  v.in = false;
  if (v.type === 'resident') v.type = 'settler';
}

/** Make this their home. They keep their trade, and walk there if they are out. */
export function moveIn(c: Ctx, v: Vill, b: Home): void {
  if (v.home === b.id) return;
  if (v.home !== null) moveOut(c, v);
  v.home = b.id;
  v.goal = v.spot = null;
  v.tribe = b.tribe;
  v.t = 0;
  if (v.type === 'settler') v.type = 'resident';
  b.pop++;
}

/** Whoever would not stay in one home without the other: husband or wife and the children they are bringing up, or for a child its parents, brothers and sisters. */
function closest(S: State, v: Vill): Vill[] {
  const young = (o: Vill) => years(S, o) < ADULT, f = familyOf(S, v), elders = young(v) ? [f.ma, f.pa] : [v, f.mate], out = new Set<Vill>();
  // (a parent's new partner counts too)
  if (young(v)) for (const p of elders.slice()) if (p) elders.push(familyOf(S, p).mate);
  for (const p of elders) {
    if (!p || p.tribe !== v.tribe) continue;
    out.add(p);
    for (const k of familyOf(S, p).kids) if (young(k) && k.tribe === v.tribe) out.add(k);
  }
  out.delete(v);
  return [...out];
}

/** Whoever would come along if v moved to b. */
const comingToo = (S: State, v: Vill, b: Home): Vill[] => closest(S, v).filter((o) => o.home !== b.id);

/** Is there room at b for v, and for the family that comes along? (settleIn's own question, asked before they are let go of) */
export const roomFor = (S: State, v: Vill, b: Home): boolean => v.home === b.id || b.pop + 1 + comingToo(S, v, b).length <= BMAX[b.lv]!;

/** The hand puts someone down at another home: they move in, and their family comes along. If there is no room for them all, nobody goes (they'd only walk straight back). */
export function settleIn(c: Ctx, v: Vill, b: Home): 'in' | 'full' | { why: string } {
  if (v.home === b.id) return 'in';
  const S = c.S, kin = comingToo(S, v, b);
  if (!roomFor(S, v, b)) {
    if (!kin.length) return 'full';
    return { why: `${nameOf(v)} won't leave the family behind, and there is no room here for all ${kin.length + 1}` };
  }
  moveIn(c, v, b);
  for (const o of kin) {
    const old = homeById(S, o.home);
    if (o.in && old && S.vills.includes(o)) stepOut(o, old); // (they walk over)
    moveIn(c, o, b);
  }
  return 'in';
}

const roomIn = (b: Home): boolean => b.pop < BMAX[b.lv]!;

/** Fill a home with n people who belong together: couples, their children, and in a big house a grandparent. */
export function household(c: Ctx, b: Home, n: number): Vill[] {
  const S = c.S, out: Vill[] = [];
  const add = (sex: number, age: number, o: Partial<Vill> = {}): Vill => {
    const v = mkV(c, 'resident', b.x + 0.5, b.y + 0.5, { sex: sex as 0 | 1, born: bornAgo(S, age), tribe: b.tribe, home: b.id, in: true, ...o });
    b.pop++;
    S.vills.push(v);
    out.push(v);
    return v;
  };
  let ma: Vill | null = null, pa: Vill | null = null, kids = 9;
  for (let i = 0; i < n; i++) {
    const r = (k: number) => (hash2(b.id * 31 + i, k) % 1000) / 1000;
    if (kids >= 3 && n - i >= 2) {
      // a new couple
      const age = 22 + r(1) * 14;
      ma = add(1, age - r(2) * 3);
      pa = add(0, age + r(3) * 4);
      ma.mate = pa.id;
      pa.mate = ma.id;
      kids = 0;
      i++;
    } else if (!ma) add(hash2(b.id, 4) % 2, 19 + r(1) * 10);
    else if (n > 8 && i === n - 1) add(hash2(b.id, 5) % 2, 62 + r(1) * 12);
    else {
      add(hash2(b.id * 7 + i, 6) % 2, Math.min(years(S, ma) - ADULT - 2, 1 + kids++ * 3.4 + r(2) * 2), { ma: ma.id, pa: pa!.id });
      ma.kids++;
    }
  }
  return out;
}

// ---------------------------------------------------------------- love

/** Two people become a couple, by themselves or because the hand brought them together. */
export function wed(c: Ctx, a: Vill, b: Vill, byHand = false): void {
  const S = c.S;
  a.mate = b.id;
  b.mate = a.id;
  a.love = b.love = B.courtSeconds;
  if (a.tribe !== 0) return;
  S.stat.weds++;
  for (const v of [a, b]) if (!v.in) joy(c, v.x, v.y, 3);
  if (!toldWed(c, a, b, byHand) && S.stat.weds <= 3) c.emit({ k: 'toast', msg: `${nameOf(a)} and ${nameOf(b)} have fallen in love` });
  c.emit({ k: 'life', ev: 'wed', id: a.id, x: a.x, y: a.y });
}

/** Could these two be a couple? */
export function suited(S: State, a: Vill, b: Vill): boolean {
  const ya = years(S, a), yb = years(S, b);
  return a !== b && a.sex !== b.sex && !a.mate && !b.mate && a.tribe === b.tribe && Math.min(ya, yb) >= ADULT && Math.max(ya, yb) < ELDER && Math.abs(ya - yb) < 24 && !related(a, b);
}

/**
 * The hand puts someone down next to somebody: two who are suited fall in love, and a couple
 * put side by side start hoping for a child (the breeders of Black & White 2).
 */
export function match(c: Ctx, v: Vill): Vill | null {
  const S = c.S;
  let best: Vill | null = null, bd = 1.25, close: Vill | null = null, cd = 3.5;
  for (const o of S.vills) {
    if (o === v || o.in || !(o.id === v.mate || suited(S, v, o))) continue;
    const d = tdist(o.x, o.y, v.x, v.y);
    if (d < bd) {
      bd = d;
      best = o;
    } else if (d < cd) {
      cd = d;
      close = o;
    }
  }
  // (until it has worked once, a near miss is worth a word)
  if (!best && close && v.tribe === 0 && !S.hinted.match) c.emit({ k: 'toast', msg: `A little closer: put ${nameOf(v)} down right beside ${nameOf(close)}` });
  if (!best) return null;
  const fresh = best.id !== v.mate;
  if (v.tribe === 0) for (const [p, q] of [[v, best], [best, v]] as const) fresh ? meet(c, p, 'match', q.id) : note(S, p, 'match', { who: q.id });
  if (fresh) wed(c, v, best, true);
  v.keen = best.keen = S.t + B.keenSeconds;
  S.hinted.match = 1;
  v.love = best.love = B.courtSeconds;
  if (!fresh) c.emit({ k: 'toast', msg: `${nameOf(v)} and ${nameOf(best)} are hoping for a baby` });
  spark(c, v.x, v.y, 'heart', 6);
  return best;
}

// ---------------------------------------------------------------- the round of life

function birth(c: Ctx, ma: Vill, b: Home): void {
  const S = c.S, pa = ma.mate, kid = mkV(c, 'resident', b.x + 0.5, b.y + 0.5, { ma: ma.id, pa, born: S.t, tribe: b.tribe, home: b.id, in: true, bel: ma.bel * 0.9, lean: ma.lean });
  kid.sk = c.rng.next() < 0.5 ? ma.sk : (c.who.get(pa)?.sk ?? ma.sk);
  christen(kid, [ma, ...S.vills.filter((o) => o.home === b.id || o.ma === ma.id || o.id === pa), ...acquaintances(c)]);
  b.pop++;
  ma.kids++;
  S.vills.push(kid);
  c.who.set(kid.id, kid);
  if (b.tribe !== 0) return;
  S.stat.born++;
  joy(c, b.x + 0.5, b.y + 0.5, 4);
  if (!toldBirth(c, kid, ma, c.who.get(pa)) && S.stat.born <= 3) c.emit({ k: 'toast', msg: `A baby! ${nameOf(ma)} has a little ${kid.sex ? 'girl' : 'boy'} called ${nameOf(kid)}` });
  voice(c, 'grow', b.x + 0.5, b.y + 0.5, ma.id);
  c.emit({ k: 'life', ev: 'born', id: kid.id, x: b.x + 0.5, y: b.y + 0.5 });
}

/** Someone younger takes up a trade: their own children first, then the household, then whoever is near. */
function passOn(c: Ctx, v: Vill): void {
  const S = c.S;
  if (v.job === null) return;
  let heir: Vill | null = null, score = 1e9;
  for (const o of S.vills) {
    if (o.job !== null || o.tribe !== v.tribe || o === v || !isGrown(S, o) || years(S, o) >= ELDER || o.dizzy > 0) continue;
    const s = tdist(o.x, o.y, v.x, v.y) - (o.ma === v.id || o.pa === v.id ? 60 : 0) - (o.home === v.home ? 30 : 0);
    if (s < score) {
      score = s;
      heir = o;
    }
  }
  if (!heir) return;
  Object.assign(heir, { type: 'worker', role: v.role, job: v.job, spot: null, goal: null, st: '' });
  if (v.tribe === 0) c.emit({ k: 'toast', msg: `${nameOf(heir)} takes over from old ${nameOf(v)}` });
}

// ---------------------------------------------------------------- the end of a life

/** Whoever you carried to the sea would like to stay there: a clear place close to where they sit. */
export function byTheSea(c: Ctx, v: Vill): [number, number] | null {
  const S = c.S, w = v.wish;
  if (w?.k !== 'sea' || w.got !== 'kept') return null;
  for (let i = 0; i < 90; i++) {
    const a = i * 2.39996, r = 0.45 + 0.24 * Math.sqrt(i), x = wrap(w.at[0] + Math.cos(a) * r), y = wrap(w.at[1] + Math.sin(a) * r), t = idx(Math.floor(x), Math.floor(y));
    if (!isWater(S, Math.floor(x), Math.floor(y)) && !c.bmap[t] && !S.tree[t] && !S.rock[t] && !c.crops.has(t) && !S.graves.some((g) => tdist(g.x, g.y, x, y) < 0.7)) return [x, y];
  }
  return null;
}

/** A place in their people's burial ground: the next clear one in a slow spiral out from its middle. */
export function restingPlace(c: Ctx, v: Vill): [number, number] | null {
  const S = c.S, H = v.tribe === 1 ? rivalHearth(S) : hearth(S), clear = (x: number, y: number) => !isWater(S, x, y) && !c.bmap[idx(x, y)] && !S.tree[idx(x, y)] && !S.rock[idx(x, y)] && !c.crops.has(idx(x, y));
  if (!H) return null;
  const Y = S.yard[v.tribe];
  // (built over or drowned, it moves)
  if (!Y || !clear(Math.floor(Y[0]), Math.floor(Y[1]))) {
    const open = (x: number, y: number) => [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].every(([i, j]) => clear(wrap(x + i!), wrap(y + j!)));
    const at = findTile(c, H.x + 1, H.y + 1, B.yardFar, (x, y) => tdist(x, y, H.x, H.y) > B.yardNear && open(x, y));
    if (!at) return null;
    S.yard[v.tribe] = [at[0] + 0.5, at[1] + 0.5];
  }
  const [cx, cy] = S.yard[v.tribe]!;
  for (let i = 0; i < 220; i++) {
    const a = i * 2.39996, r = 0.52 * Math.sqrt(i), x = wrap(cx + Math.cos(a) * r), y = wrap(cy + Math.sin(a) * r);
    if (!clear(Math.floor(x), Math.floor(y)) || S.graves.some((g) => tdist(g.x, g.y, x, y) < 0.7) || S.vills.some((o) => o !== v && o.end > 0 && o.spot && tdist(o.spot[0], o.spot[1], x, y) < 0.7)) continue;
    return [x, y];
  }
  return null;
}

/** Those who come to say goodbye: partner, children, parents, brothers and sisters, whoever is near enough and free. */
function mourn(c: Ctx, v: Vill): void {
  const S = c.S;
  let n = 0;
  for (const o of S.vills) {
    if (o === v || n > 9 || o.type === 'worker' || o.end > 0 || o.dizzy > 0 || o.tribe !== v.tribe || years(S, o) < TODDLER || !(o.id === v.mate || related(o, v)) || tdist(o.x, o.y, v.x, v.y) > B.griefRange) continue;
    const b = homeById(S, o.home), a = n++ * 0.72 + 0.6;
    if (o.in && b) stepOut(o, b);
    o.spot = [wrap(v.x + Math.cos(a) * 0.62), wrap(v.y + Math.sin(a) * 0.62)];
    [o.tx, o.ty] = o.spot;
    o.spotT = o.grief = B.griefSeconds;
    o.st = '';
    o.goal = null;
    o.rush = 0;
  }
}

/** A long life ends. The trade goes to someone younger, and a grave stays in the burial ground. */
export function passAway(c: Ctx, v: Vill): void {
  const S = c.S, name = nameOf(v), age = Math.floor(years(S, v)), at = v.st === 'pray' && v.spot ? v.spot : (byTheSea(c, v) ?? restingPlace(c, v) ?? [v.x, v.y]);
  const was = v.role;
  passOn(c, v);
  const wish = closeWish(c, v), mate = c.who.get(v.mate), kids = familyOf(S, v).kids.length, told = v.tribe === 0 && toldDeath(c, v, wish), did = S.known.find((k) => k.id === v.id)?.did;
  S.known = S.known.filter((k) => k.id !== v.id);
  if (mate) mate.mate = 0;
  moveOut(c, v);
  c.gone.push(v);
  S.graves.push({ id: v.id, ...(v.alias && { alias: v.alias }), x: at[0], y: at[1], t: S.t, sex: v.sex, age, kids, tribe: v.tribe, ...(was !== 'settler' && { job: was }), soul: Math.round(feeling(v) * 100) / 100, ...(did?.length && { did }), ...(wish && { wish }) });
  while (S.graves.length > B.mostGraves) S.graves.shift();
  if (v.tribe !== 0) return;
  S.stat.died++;
  spark(c, v.x, v.y, 'faith', 8);
  if (!told && S.stat.died <= 3) c.emit({ k: 'toast', msg: `Old ${name} has died, aged ${age}${kids ? `, leaving ${kids} ${kids > 1 ? 'children' : 'child'}` : ''}` });
  c.emit({ k: 'life', ev: 'died', id: v.id, x: v.x, y: v.y });
}

/** (With death switched off.) An old life ends where a new one starts: the same soul, a baby again, in the family. */
export function reborn(c: Ctx, v: Vill): void {
  const S = c.S, was = nameOf(v), at: [number, number] = [v.x, v.y], old = homeById(S, v.home);
  passOn(c, v);
  const mate = c.who.get(v.mate);
  if (mate) mate.mate = 0;
  // their new parents: a couple in their own house, or the nearest with room
  let ma: Vill | null = null, bd = 1e9;
  for (const o of S.vills) {
    if (o === v || o === mate || !o.sex || !o.mate || o.tribe !== v.tribe || o.home === null || years(S, o) > LAST_CHILD) continue;
    const b = homeById(S, o.home)!, d = tdist(b.x, b.y, v.x, v.y) - (o.ma === v.id || o.pa === v.id ? 80 : 0) - (b === old ? 40 : 0);
    if (d < bd && (b === old || roomIn(b))) {
      bd = d;
      ma = o;
    }
  }
  delete v.wish;
  Object.assign(v, { type: v.home === null ? 'settler' : 'resident', role: 'settler', job: null, mate: 0, ma: ma?.id ?? 0, pa: ma?.mate ?? 0, born: S.t, baby: 0, end: 0, more: 0, love: 0, carry: 0, spot: null, goal: null, st: '', lives: v.lives + 1, kids: 0 });
  const b = homeById(S, ma?.home ?? null) ?? old;
  if (b) {
    moveIn(c, v, b);
    [v.x, v.y] = [v.px, v.py] = [v.tx, v.ty] = [b.x + 0.5, b.y + 0.5];
    v.in = true;
  }
  if (v.tribe !== 0) return;
  S.stat.again++;
  spark(c, at[0], at[1], 'spark', 12);
  if (!toldAgain(c, v, was, ma) && S.stat.again <= 3) c.emit({ k: 'toast', msg: `Old ${was} has begun again, a baby once more${ma ? ` in ${nameOf(ma)}'s arms` : ''}` });
  c.emit({ k: 'life', ev: 'again', id: v.id, x: at[0], y: at[1] });
}

/** A family who has heard of you comes ashore to live here. */
function newcomers(c: Ctx): void {
  const S = c.S, H = hearth(S);
  if (!H) return;
  const dry = (x: number, y: number) => !isWater(S, x, y) && !c.bmap[idx(x, y)] && !S.tree[idx(x, y)];
  const at = findTile(c, H.x, H.y, 26, (x, y) => dry(x, y) && tdist(x, y, H.x, H.y) > 9 && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => isWater(S, x + dx!, y + dy!))) ??
    findTile(c, H.x + 12, H.y, 6, dry);
  if (!at) return;
  const age = 20 + c.rng.next() * 12, n = 2 + c.rng.int(3), all: Vill[] = [];
  for (let i = 0; i < n; i++)
    all.push(mkV(c, 'settler', at[0] + 0.5 + (i % 2) * 0.4, at[1] + 0.5 + (i >> 1) * 0.4, { sex: i < 2 ? (i as 0 | 1) : ((c.rng.int(2)) as 0 | 1), born: bornAgo(S, i < 2 ? age : 3 + c.rng.next() * 8 * (i - 1) * 0.5), bel: B.belNew }));
  const [pa, ma] = all as [Vill, Vill];
  pa.mate = ma.id;
  ma.mate = pa.id;
  for (const k of all.slice(2)) [k.ma, k.pa] = [ma.id, pa.id];
  for (const [i, v] of all.entries()) christen(v, [...all.slice(0, i), ...acquaintances(c)]);
  S.vills.push(...all);
  c.emit({ k: 'toast', msg: `${nameOf(ma)}, ${nameOf(pa)} ${n > 2 ? 'and their children have' : 'have'} heard of you and come to live here` });
  c.emit({ k: 'life', ev: 'arrive', id: ma.id, x: at[0] + 0.5, y: at[1] + 0.5 });
}

/** How many couples in a home could have a child. */
const nestIn = (S: State, folk: Vill[]): Vill[] =>
  folk.filter((v) => v.sex === 1 && v.mate > 0 && years(S, v) >= ADULT && years(S, v) < LAST_CHILD && v.kids < B.mostKids + (v.keen > S.t ? 2 : 0) && folk.some((o) => o.id === v.mate));

/** The full house: its young ones, singles first, set out to find homes of their own. */
function leaveHome(c: Ctx, b: Home, folk: Vill[], room: number): void {
  const S = c.S, grown = folk.filter((v) => isGrown(S, v) && years(S, v) < ELDER && v.type !== 'worker').sort((p, q) => q.born - p.born);
  const eldest = folk.filter((v) => v.mate && folk.some((o) => o.id === v.mate)).sort((p, q) => p.born - q.born)[0];
  let out = Math.min(room, Math.max(1, Math.floor(BMAX[b.lv]! / 3)));
  for (const v of grown) {
    if (out <= 0) break;
    if (v === eldest || v.id === eldest?.mate || v.home !== b.id || v.baby > 0) continue;
    const mate = folk.find((o) => o.id === v.mate), go = mate && mate.type !== 'worker' ? [v, mate] : [v];
    if (mate && go.length < 2) continue;
    for (const o of go) {
      const inside = o.in;
      moveOut(c, o);
      if (inside) stepOut(o, b);
      out--;
    }
  }
}

/**
 * Once a second: love, births, moving in and out, growing old. `dt` seconds pass.
 */
export function stepPeople(c: Ctx, dt: number): void {
  const S = c.S, R = c.rng, at = new Map<number, Vill[]>(), homes = new Map<number, Home>();
  c.who.clear();
  for (const b of S.homes) {
    homes.set(b.id, b);
    at.set(b.id, []);
  }
  const single: [Vill[], Vill[]][] = [[[], []], [[], []]], wand = [0, 0];
  for (const v of S.vills) {
    c.who.set(v.id, v);
    if (v.home !== null) {
      const l = at.get(v.home);
      if (l) l.push(v);
      else {
        v.home = null;
        v.in = false;
        if (v.type === 'resident') v.type = 'settler';
      }
    }
    if (v.type === 'settler') wand[v.tribe]!++;
  }
  for (const v of aloft(S)) c.who.set(v.id, v);
  S.known = S.known.filter((k) => c.who.has(k.id));
  for (const b of S.homes) b.pop = at.get(b.id)!.length;

  for (const v of S.vills.slice()) {
    const y = years(S, v);
    if (v.mate && !c.who.has(v.mate)) v.mate = 0;
    if (y >= ADULT && y < ELDER && !v.mate) single[v.tribe]![v.sex]!.push(v);
    // together under one roof
    const mate = c.who.get(v.mate), mine = v.home === null ? undefined : homes.get(v.home);
    if (mate && v.id < mate.id && mate.tribe === v.tribe && (mate.home !== v.home || v.home === null)) {
      const theirs = mate.home === null ? undefined : homes.get(mate.home);
      const a = mine && roomIn(mine) ? mine : undefined, b = theirs && roomIn(theirs) ? theirs : undefined;
      const to = a && b ? (BMAX[a.lv]! - a.pop >= BMAX[b.lv]! - b.pop ? a : b) : (a ?? b);
      if (to) moveIn(c, to === mine ? mate : v, to);
      else if ((mine && canGrow(mine)) || (theirs && canGrow(theirs))) continue; // there will be room soon: they are building it
      else for (const o of [v, mate]) if (o.home !== null && o.type !== 'worker' && S.vills.includes(o)) {
        const h = homes.get(o.home)!, inside = o.in;
        moveOut(c, o);
        if (inside) stepOut(o, h);
      }
    }
    if (y < ADULT) {
      // children live with their mother or father, or with anyone who has room
      const p = [c.who.get(v.ma), c.who.get(v.pa)].filter((o): o is Vill => !!o && o.born < v.born && o.tribe === v.tribe);
      const want = p.map((o) => (o.home === null ? undefined : homes.get(o.home))).find((b) => b);
      if (want && want !== mine && roomIn(want)) moveIn(c, v, want);
      else if (v.home === null && !want && !p.some((o) => o.type === 'settler')) nearestRoom(c, v, 60);
    } else if (v.home === null && v.type === 'worker') {
      nearestRoom(c, v, 24);
      if (v.home === null && R.next() < 0.05) foundNear(c, v, 8);
    }
    // the very old
    if (y >= lastYear(v) && !v.end && v.dizzy <= 0 && S.vills.includes(v)) {
      v.end = B.endSeconds;
      v.spot = v.goal = null;
      if (RULES.death) {
        c.emit({ k: 'life', ev: 'fading', id: v.id, x: v.x, y: v.y });
        toldFading(c, v);
      }
      // old couples begin again together
      else if (mate && years(S, mate) >= ELDER + 12) mate.end = v.end;
    }
    if (RULES.death && v.end > 0 && v.end <= B.farewell && v.st === 'pray' && !v.grief) {
      v.grief = B.farewell + 1; // (once)
      mourn(c, v);
    }
  }

  // love: a few single women a second look about them
  for (const [men, women] of single) for (let k = 0, n = Math.ceil(women.length / 5); k < n && men.length; k++) {
    const w = women[R.int(women.length)]!;
    if (w.mate) continue;
    let best: Vill | null = null, bd: number = B.courtRange;
    for (const m of men) {
      const d = tdist(m.x, m.y, w.x, w.y);
      if (d < bd && suited(S, w, m)) {
        bd = d;
        best = m;
      }
    }
    if (best && R.next() < 0.25) wed(c, w, best);
  }

  // children: as each home grows, one of its couples has a baby on the way
  const cap = [B.maxSettlers, B.rivalSettlers];
  for (const b of S.homes) {
    const folk = (at.get(b.id) ?? []).filter((v) => v.home === b.id), nest = nestIn(S, folk), due = folk.filter((v) => v.baby > 0).length;
    b.nest = nest.length ? 1 + (nest.some((v) => v.keen > S.t) ? B.keenGrowth : 0) : 0;
    if (b.grow >= 1 && b.pop + due < BMAX[b.lv]!) {
      const last = (w: Vill) => Math.max(-1e9, ...folk.filter((k) => k.ma === w.id).map((k) => k.born));
      const ma = nest.filter((w) => !w.baby).sort((p, q) => last(p) - last(q) - (p.keen > S.t ? 300 : 0) + (q.keen > S.t ? 300 : 0))[0];
      if (ma) {
        ma.baby = B.carrySeconds;
        b.grow -= 1;
      }
    }
    for (const w of folk) {
      if (w.baby <= 0 || (w.baby -= dt) > 0) continue;
      w.baby = 0;
      birth(c, w, b);
    }
    for (const w of folk) w.arms = w.sex === 1 && (w.type === 'resident' || (w.lift ?? 0) > S.t) && folk.some((k) => k.ma === w.id && years(S, k) < TODDLER);
    if (b.pop >= BMAX[b.lv]! && !canGrow(b) && wand[b.tribe]! < cap[b.tribe]!) leaveHome(c, b, folk, cap[b.tribe]! - wand[b.tribe]!);
  }

  // graves sink back into the grass
  while (S.graves.length && S.t - S.graves[0]!.t > B.graveSeconds) S.graves.shift();

  // word gets about
  if (dt > 0 && (S.newIn -= dt) <= 0) {
    const all = S.vills.filter((v) => v.tribe === 0), fame = all.reduce((n, v) => n + v.bel * (0.5 + v.lean / 2), 0) / Math.max(1, all.length) / 100; // (nobody sails across the sea to live in fear)
    S.newIn = B.newcomersEvery * clamp(1.5 - 1.6 * fame, 0.4, 1.5) * (0.8 + R.next() * 0.4);
    if (hunger(S) < 0.5) newcomers(c);
    else S.newIn = 20; // (nor to go hungry: they wait for better days)
  }
}

/** Anyone with a free bed takes them in. */
function nearestRoom(c: Ctx, v: Vill, r: number): void {
  let best: Home | null = null, bd = r;
  for (const b of c.S.homes) {
    if (b.tribe !== v.tribe || !roomIn(b)) continue;
    const d = tdist(b.x, b.y, v.x, v.y);
    if (d < bd) {
      bd = d;
      best = b;
    }
  }
  if (best) moveIn(c, v, best);
}

/** The family run to someone the hand has just set down. */
export function reunion(c: Ctx, v: Vill): void {
  const S = c.S, kid = isChild(S, v);
  for (const o of S.vills) {
    const kin = o.id === v.mate || ((o.ma === v.id || o.pa === v.id) && isChild(S, o)) || (kid && (o.id === v.ma || o.id === v.pa));
    if (!kin || o === v || o.in || o.type === 'worker' || o.dizzy > 0 || tdist(o.x, o.y, v.x, v.y) > 16) continue;
    const a = Math.atan2(o.y - v.y, o.x - v.x);
    o.spot = [wrap(v.x + Math.cos(a) * 0.42), wrap(v.y + Math.sin(a) * 0.42)];
    [o.tx, o.ty] = o.spot;
    o.spotT = 12;
    o.st = '';
    o.rush = 1;
    // and they wait to be hugged
    v.spot = [v.x, v.y];
    v.spotT = Math.max(v.spotT, 4 + tdist(o.x, o.y, v.x, v.y) / 1.7);
  }
}

/** Fill in what older saves don't have. Where a home was only a number of people, a family moves in. */
export function fixPeople(c: Ctx): void {
  const S = c.S;
  for (const b of S.homes) {
    (b as Partial<Home>).grow ??= 0;
    (b as Partial<Home>).nest ??= 0;
    (b as Partial<Home>).up ??= 0;
    (b as Partial<Home>).land ??= b.lv;
  }
  for (const v of S.vills) Object.assign(v, { ...BLANK, ...grownUp(S, v.id), ...v });
  if (S.fam) return;
  S.fam = 2;
  for (const b of S.homes) {
    const n = Math.max(1, Math.floor(b.pop));
    b.pop = 0;
    household(c, b, Math.min(n, BMAX[b.lv]!));
  }
}
