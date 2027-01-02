/**
 * Balance probe: a scripted, reasonably diligent player on a fresh planet. Every few
 * seconds it flattens land around homes (when reshaping is in play), feeds trees to the Hearth, builds farms and
 * lumber camps, and staffs them. Prints one row per in-game day.
 *   npm run balance            (DAYS=40 SEED=42 to change; STYLE=kind|wicked|mixed|cruel also acts like that sort of god every 15 s, and STYLE=idle never does; COMFORT=well|spike|baths|pit puts one of those up for every 25 people, and feeds the Pits; HANDS=you|both|them says who builds: with `them` the robot leaves the village alone, with `you` it puts the homes down too; FLAT=0 never levels land; SAVE=file writes the village as a save, for `npm run perf -- --save file`; LOAD=file carries on from one; STYLE=busy uses whatever miracle is ready, dearest first, every 12 s (or EVERY=n), with all the gifts of a kind god, or a cruel one with TIER=-2; TRICKLE=n counts that many believers through the day (9999 is how it was before prayer was a choice); PRAY=1|2 leaves the prayer banner at that height, PRAY=use pulls it up when power is low and down when it is full; RED=rain|gifts|woo|dread also works on the Red tribe, from day FROM (5): the same rain over and over, nothing but food, a bit of everything, or fire and stones, with TIER=n; RICH=1 never lets power or the store run low; SIZE=128 is a planet as they were before they grew)
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { BALANCE, RULES } from '../src/sim/balance';
import { feeling } from '../src/sim/belief';
import { BMAX, STRUCTS, type StructKind } from '../src/sim/defs';
import { pitReady } from '../src/sim/comfort';
import { costOf } from '../src/sim/miracles';
import { validPlot } from '../src/sim/building';
import { Sim } from '../src/sim/sim';
import { bump } from '../src/sim/terrain';
import { powerCap, wants } from '../src/sim/belief';
import { ADULT, ELDER, years } from '../src/sim/people';
import { deserialize, serialize } from '../src/sim/save';
import { whyNot } from '../src/sim/building';
import { QUESTS } from '../src/sim/quests';
import { hearth, startle, tribePop, workersAt } from '../src/sim/village';
import { BIG, DAY, TICK, idx, tdist, wd, wrap, setSize, type Hands } from '../src/sim/world';

const DAYS = Number(process.env.DAYS ?? 30), SEED = Number(process.env.SEED ?? 42), STYLE = process.env.STYLE ?? '', WHO = (process.env.HANDS ?? 'both') as Hands, FLAT = process.env.FLAT !== '0';

it(`balance: ${DAYS} days, seed ${SEED}`, () => {
  const kept = process.env.LOAD ? readFileSync(process.env.LOAD, 'utf8') : null;
  setSize(kept ? JSON.parse(kept).n : Number(process.env.SIZE ?? BIG));
  const sim = kept ? new Sim(deserialize(kept)!) : Sim.newWorld(SEED), S = sim.S, R = sim.rng;
  sim.setHands(WHO);
  const rows: string[] = ['day   pop homes  sett maxLv   food   wood  power    cap belief  bel%  pray  farms  work   red joined tempr  best  kid% old%  couples nurs shrn love% dread% nature  mood  want   homes by size   road hearth lumber sites'];
  const PRAY = process.env.PRAY ?? '0', bar = { day: 0, full: 0, low: 0, knelt: 0, off: 0, wait: 0, longest: 0 };
  const want = { n: 0, got: 0, spent: 0 };
  const met: Record<string, number> = {}, show = { q: 0, t: 0, most: 0, of: '' };
  let won = 0;
  if (process.env.AWE) Object.assign(BALANCE, { dreadAwe: Number(process.env.AWE) });
  if (process.env.TRICKLE) Object.assign(BALANCE.prayer, { trickle: Number(process.env.TRICKLE) });
  let next = 0, prayed = 0, act = 5, turn = 0;
  // what comes of it with the Red tribe
  const RED = process.env.RED ?? '', red = { raids: 0, food: 0, gifts: 0, low: 0, high: 0, all: 0, on: false };
  const suit = (n: number) => {
    const theirs = S.homes.filter((o) => o.tribe === 1).sort((p, q) => q.bel - p.bel || p.id - q.id), b = theirs[0];
    if (!b || sim.pour) return;
    const x = b.x + 0.5, y = b.y + 0.5, pour = (id: 'water' | 'fest' | 'heal' | 'shield') => void (!sim.may(id) && sim.pourFrom(id, x, y)), feed = () => void (S.food >= 45 && sim.scoop('food') && sim.drop(x, y));
    if (RED === 'rain') pour('water');
    else if (RED === 'gifts') feed();
    else if (RED === 'woo') [() => pour('water'), feed, () => pour('fest'), () => pour(S.tier > 0 ? 'heal' : 'water'), () => pour(S.tier > 0 ? 'shield' : 'fest')][n % 5]!();
    else if (RED === 'dread') {
      const id = (['bolt', 'fire', 'meteor'] as const).filter((o) => !sim.may(o))[0];
      if (id && sim.hurl(id)) { const H = S.structs.find((o) => o.k === 'hearth' && o.tribe === 1)!, e = theirs.reduce((m, o) => (tdist(o.x, o.y, H.x, H.y) > tdist(m.x, m.y, H.x, H.y) ? o : m), b), a = Math.atan2(wd(H.y, e.y), wd(H.x, e.x)); sim.burst(id, e.x + Math.cos(a) * 7, e.y + Math.sin(a) * 7, 3, 1); } // (just outside the town, for all to see);
    }
  };
  /** One deed of the sort this god does, near one of their homes. */
  const deed = (style: string) => {
    if (sim.pour) return;
    const ours = S.homes.filter((o) => o.tribe === 0), b = ours[R.int(Math.max(1, ours.length))], k = turn++ % 3;
    if (!b) return;
    const x = b.x + 0.5, y = b.y + 0.5
    if (style === 'kind') {
      const id = (['water', S.tier >= 2 ? 'verdant' : 'shield', 'heal', 'water'] as const)[R.int(4)]!;
      if (k && !sim.may(id) && S.faith > costOf(S, id) * 0.6) sim.pourFrom(id, x, y);
      else if (S.food >= 25 && sim.scoop('food')) sim.drop(x, y);
    } else if (style === 'busy') {
      const id = (S.tier > 0 ? (['verdant', 'shield', 'fest', 'heal', 'water'] as const) : (['meteor', 'bolt', 'fest', 'fire', 'water'] as const)).find((o) => !sim.may(o));
      want.n++;
      if (id && id !== 'water') want.got++;
      if (id) sim.pourFrom(id, x, y);
    } else if (style === 'wicked') {
      const id = (['bolt', S.tier <= -2 ? 'meteor' : 'fire', 'fire', 'water'] as const)[R.int(4)]!;
      if (k && !sim.may(id) && sim.hurl(id)) sim.burst(id, x + 4, y, 3, 1);
      else startle(sim, x, y, 1.7);
    } else if (style === 'cruel') {
      const v = S.vills.find((o) => o.tribe === 0 && !o.in && o.dizzy <= 0);
      if (k === 2 && ours.length > 1 && turn % 12 === 0) sim.useTool('raise', b.x, b.y);
      else if (v && sim.grab(v.id)) sim.drop(v.x + 3, v.y, true);
    }
  };
  const flattenAround = () => {
    // Pick a home and level one stray vertex in its 5×5 to the home's height (1 faith a step).
    const ours = S.homes.filter((o) => o.tribe === 0), b = ours[R.int(Math.max(1, ours.length))];
    if (!b || S.faith < 3) return;
    const h0 = S.h[idx(b.x, b.y)]!;
    for (let tries = 0; tries < 12; tries++) {
      const vx = b.x - 2 + R.int(6), vy = b.y - 2 + R.int(6), hv = S.h[idx(vx, vy)]!;
      // a careful player doesn't dig under their own buildings (a corner of any building tile)
      const underBuilding = [[0, 0], [-1, 0], [0, -1], [-1, -1]].some(([dx, dy]) => sim.bmap[idx(vx + dx!, vy + dy!)]?.kind === 'struct');
      if (hv !== h0 && !underBuilding) {
        const t = new Set<number>();
        if (bump(S, vx, vy, hv < h0 ? 1 : -1, t)) {
          S.faith -= 1;
          for (const tt of t) { S.tree[tt] = 0; S.rock[tt] = 0; }
        }
        return;
      }
    }
  };
  // for COMFORT: how far a home is from the nearest of them, and the nearest free spot to a home
  const gap = (b: { x: number; y: number }) => S.structs.reduce((n, o) => (o.k === process.env.COMFORT ? Math.min(n, tdist(o.x, o.y, b.x, b.y)) : n), 99);
  const spots = (x: number, y: number, k: StructKind): [number, number] | null => {
    for (let r = 1; r < 8; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (Math.max(Math.abs(i), Math.abs(j)) === r && !whyNot(sim, k, wrap(x + i), wrap(y + j))) return [wrap(x + i), wrap(y + j)];
    return null;
  };
  // whoever is free and grown up: wanderers first, then people off work
  const settler = () => {
    const free = S.vills.filter((v) => (v.type === 'settler' || (v.type === 'resident' && !v.in)) && v.tribe === 0 && v.dizzy <= 0 && years(S, v) >= ADULT && years(S, v) < 50);
    return free.find((v) => v.type === 'settler') ?? free[0];
  };
  const TPD = Math.round(DAY / TICK); // ticks per day (150 / 0.1 is not an exact float)
  for (let i = 0; i < DAYS * TPD; i++) {
    const had = S.faith;
    sim.tick();
    if (S.popNow >= 100) want.spent += Math.max(0, had - S.faith) / powerCap(S);
    if (sim.pour && sim.pour.t > 5) sim.pourStop();
    prayed = Math.max(prayed, S.praying);
    if (i % 10 === 0 && S.popNow >= 100) {
      // how the bar lives, in a village big enough to choose: full, or too low for the dearest miracle, and for how long at a stretch
      const full = S.faith / powerCap(S), dear = S.faith < costOf(S, 'meteor');
      bar.day++;
      if (full > 0.98) bar.full++;
      if (dear) bar.low++;
      bar.longest = Math.max(bar.longest, (bar.wait = dear ? bar.wait + 1 : 0));
      bar.knelt += S.vills.filter((v) => v.vigil && v.st === 'pray').length / S.popNow;
      if (PRAY === '1' || PRAY === '2') sim.callToPrayer(Number(PRAY) as 1 | 2);
      else if (PRAY === 'use') sim.callToPrayer(full > 0.9 ? 0 : full < 0.4 ? 2 : S.call);
    }
    const t = i * TICK;
    if (process.env.RICH) (S.faith = Math.max(S.faith, powerCap(S) * 0.8)), (S.food = Math.max(S.food, 120)), process.env.TIER && (S.tier = Number(process.env.TIER));
    if (RED && i % Math.round(25 / TICK) === 0 && i > Number(process.env.FROM ?? 5) * TPD) suit(i / Math.round(25 / TICK));
    for (const e of sim.drain()) if (e.k === 'raid') {
      if (e.ev === 'horn') red.raids++;
      if (e.ev === 'away') red.food += e.n;
      if (e.ev === 'gift') red.gifts += e.n;
    }
    if (S.rival?.united) red.all ||= (i * TICK) / DAY;
    red.low = Math.min(red.low, S.rival?.temper ?? 0);
    red.high = Math.max(red.high, S.rival?.temper ?? 0);
    if (i % 10 === 0) {
      for (const id of S.qd) met[id] ??= Math.round(t / 60);
      if (S.won) won ||= t / 60;
      if (S.q !== show.q) [show.q, show.t] = [S.q, t];
      else if (S.qd.length < QUESTS.length - 1 && t - show.t > show.most) [show.most, show.of] = [t - show.t, QUESTS[S.q]?.id ?? ''];
    }
    if (STYLE === 'busy') S.nature = Math.sign((S.tier = Number(process.env.TIER ?? 2))); // (its gifts stay with it)
    if (t >= act) {
      act = t + Number(process.env.EVERY ?? (STYLE === 'busy' ? 12 : 15));
      deed(STYLE === 'mixed' ? (R.next() < 0.5 ? 'kind' : 'wicked') : STYLE);
    }
    if (t >= next && WHO !== 'them') {
      next = t + 4;
      if (FLAT && RULES.shaping) flattenAround();
      const H = hearth(S);
      if (H && WHO === 'you') {
        // a home wherever there's room by the others, while anyone lacks one
        let site: [number, number] | null = null, bd = 1e9;
        for (let y = H.y - 26; y <= H.y + 26; y++) for (let x = H.x - 26; x <= H.x + 26; x++) {
          const d = tdist(x, y, H.x, H.y) + R.next() * 3;
          if (d < bd && d > 3 && validPlot(sim, wrap(x), wrap(y))) [bd, site] = [d, [wrap(x), wrap(y)]];
        }
        if (site && S.homes.filter((b) => b.tribe === 0 && !b.pop).length < 3) sim.plot(...site);
      }
      if (H && S.wood < 30) {
        // fetch the nearest tree to the Hearth
        let best: [number, number] | null = null, bd = 12;
        for (let y = H.y - 10; y <= H.y + 10; y++) for (let x = H.x - 10; x <= H.x + 10; x++)
          if (S.tree[idx(x, y)] && tdist(x, y, H.x, H.y) < bd) { bd = tdist(x, y, H.x, H.y); best = [wrap(x), wrap(y)]; }
        if (best && sim.grabTree(...best)) sim.drop(H.x + 0.5, H.y + 0.5);
      }
      const farms = S.structs.filter((s) => s.k === 'farm' && s.tribe === 0), lumbers = S.structs.filter((s) => s.k === 'lumber' && s.tribe === 0);
      const lack = process.env.FARMS !== '0' && farms.length < 1 + Math.floor(S.popNow / (Number(process.env.PER) || 60)) || (process.env.FARMS !== '0' && S.food < 30 && farms.length < 2 + S.popNow / 25) ? 'farm' : lumbers.length < 1 + Math.floor(S.popNow / 150) ? 'lumber'
        : (S.wants.play ?? 0) > 0.4 ? 'nursery' : (S.wants.pray ?? 0) > 0.4 ? 'shrine' : null;
      if (H && lack && S.wood >= STRUCTS[lack].wood && S.structs.filter((s) => s.tribe === 0 && s.prog < 1).length < 2) {
        // look outwards from the Hearth for the nearest spot with room (as a player would)
        let site: [number, number] | null = null, bd = 1e9;
        for (let y = H.y - 30; y <= H.y + 30; y++)
          for (let x = H.x - 30; x <= H.x + 30; x++) {
            const d = tdist(x, y, H.x, H.y) + R.next() * 2;
            if (d < bd && !whyNot(sim, lack, wrap(x), wrap(y))) {
              bd = d;
              site = [wrap(x), wrap(y)];
            }
          }
        if (site) sim.build(lack, ...site);
      }
      const more = process.env.COMFORT as StructKind | undefined, side = more && STRUCTS[more].side;
      if (side && S.best > 30) S.nature = Math.max(0.5, S.nature * side) * side; // (this god has earned them)
      if (H && more && S.popNow > 20 && S.wood > 20 && S.structs.filter((o) => o.k === more).length < Math.min(side ? 3 : 20, S.popNow / 25)) {
        const b = S.homes.filter((o) => o.tribe === 0).sort((p, q) => gap(p) - gap(q)).pop(), far = b ? spots(b.x, b.y, more) : null;
        if (far) sim.build(more, ...far);
      }
      for (const o of S.structs) if (o.k === 'pit' && pitReady(S, o)) {
        const v = settler();
        if (v && sim.grab(v.id)) sim.drop(o.x + 1, o.y + 1);
      }
      // a blessing now and then, when there's power to spare
      if (!STYLE && S.faith > 60 && R.next() < 0.05) {
        const b = S.homes.filter((o) => o.tribe === 0)[0], id = S.best >= 280 && R.next() < 0.4 ? 'fest' : 'water';
        if (b && !sim.may(id)) sim.pourFrom(id, b.x + 0.5, b.y + 0.5);
      }
      for (const s of S.structs) {
        if (s.tribe !== 0 || !STRUCTS[s.k].cap) continue; // the player only staffs our own buildings
        const cap = s.k === 'hearth' ? 2 : s.k === 'farm' ? 3 : 2;
        if (workersAt(S, s) < cap) {
          const v = settler();
          if (v && sim.grab(v.id)) sim.drop(s.x + 0.5, s.y + 0.6);
        }
      }
    }
    if ((i + 1) % TPD === 0) {
      const d = (i + 1) / TPD;
      const ours = S.vills.filter((v) => v.tribe === 0), pc = (n: number) => Math.round((n / Math.max(1, ours.length)) * 100), built = (k: string) => S.structs.filter((s) => s.k === k && s.tribe === 0).length;
      rows.push([d, S.popNow, S.homes.filter((b) => b.tribe === 0).length, ours.filter((v) => v.type === 'settler').length, S.maxLv,
        Math.round(S.food), Math.round(S.wood), Math.round(S.faith), powerCap(S), Math.round(S.belief), Math.round(ours.reduce((n, v) => n + v.bel, 0) / Math.max(1, ours.length)), prayed, built('farm'),
        ours.filter((v) => v.type === 'worker').length, tribePop(S, 1), S.rival?.joined ?? 0, Math.round(S.rival?.temper ?? 0), Math.round(S.homes.reduce((n, b) => (b.tribe === 1 ? Math.max(n, b.bel) : n), 0)), pc(ours.filter((v) => years(S, v) < ADULT).length), pc(ours.filter((v) => years(S, v) >= ELDER).length),
        ours.filter((v) => v.mate && v.sex).length, built('nursery'), built('shrine'), pc(ours.filter((v) => feeling(v) > 0.2).length), pc(ours.filter((v) => feeling(v) < -0.2).length), S.nature.toFixed(2), S.mood.toFixed(2), wants(S)[0]!.v > 0.3 ? wants(S)[0]!.id : '', '  ' + BMAX.map((_, l) => S.homes.filter((b) => b.tribe === 0 && b.lv === l).length).join(' ') + '   ' + Math.round(sim.net.length), S.structs.filter((s) => s.tribe === 0 && s.k === 'hearth').reduce((n, s) => n + workersAt(S, s), 0), built('lumber'), S.structs.filter((s) => s.tribe === 0 && s.prog < 1).length].map((x, j) => String(x).padStart(j ? 6 : 3)).join(' '));
      prayed = 0;
    }
  }
  const cap = S.homes.filter((b) => b.tribe === 0).reduce((n, b) => n + BMAX[b.lv]!, 0);
  const pct = (n: number) => `${Math.round((n / Math.max(1, bar.day)) * 100)}%`;
  rows.push(`past 100 people the bar was full ${pct(bar.full)} of the time and too low for the dearest miracle ${pct(bar.low)}, ${bar.longest} s at the longest; ${pct(bar.knelt)} of them were on their knees` + (want.n ? `; ${want.got} of ${want.n} tries were more than Water, ${((want.spent / bar.day) * 60).toFixed(2)} bars spent a minute` : ''));
  rows.push(`goal ${won ? `reached at minute ${won.toFixed(0)}` : 'not reached'}; ${S.qd.length} of ${QUESTS.length} quests done, still open: ${QUESTS.filter((q) => !S.qd.includes(q.id)).map((q) => q.id).join(', ') || 'none'}; longest on show ${Math.round(show.most)} s (${show.of})`);
  rows.push(`Red tribe: ${red.raids} raids carried off ${Math.round(red.food)} food, ${Math.round(red.gifts)} came as gifts; temper from ${Math.round(red.low)} to ${Math.round(red.high)}; ${red.all ? `all one people on day ${red.all.toFixed(1)}` : 'still a people of their own'}`);
  rows.push(`quests by minute: ${Object.entries(met).map(([k, m]) => `${k} ${m}`).join(', ')}`);
  rows.push(`home capacity ${cap}, best pop ${S.best}`);
  mkdirSync('shots', { recursive: true });
  writeFileSync(process.env.OUT ?? process.env.OUT ?? 'shots/balance.txt', rows.join('\n') + '\n');
  if (process.env.SAVE) writeFileSync(process.env.SAVE, serialize(sim.S));
  console.log(rows.join('\n'));
});
