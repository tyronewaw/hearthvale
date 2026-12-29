/**
 * The land remembers. Round each of our homes the ground slowly takes on how the people there feel
 * about their god: greener and full of flowers where you are loved, dry, dark and cracked where you
 * are feared, and plain where they haven't made up their minds. What you do leaves its own mark
 * where you did it, for a few minutes. It is only paint: nothing grows better or worse for it.
 */
import { BALANCE } from './balance';
import { feeling } from './belief';
import { influenceField, type Ctx } from './village';
import { N, idx, wd, type State, type Vill } from './world';

const B = BALANCE.land;

/** What the land would come to, left alone: each home colours its surroundings, and the strongest feeling wins. */
export function landGoal(S: State): Float32Array {
  const love = new Float32Array(N * N), dread = new Float32Array(N * N), homes = new Map<number, [number, number]>();
  let all = 0, n = 0;
  const add = (v: Vill) => {
    if (v.tribe !== 0) return;
    const f = feeling(v), h = v.home === null ? undefined : homes.get(v.home);
    all += f;
    n++;
    if (h) {
      h[0] += f;
      h[1]++;
    } else if (v.home !== null) homes.set(v.home, [f, 1]);
  };
  for (const v of S.vills) add(v);
  const stamp = (cx: number, cy: number, r: number, f: number) => {
    const to = f > 0 ? love : dread, R = Math.ceil(r);
    for (let y = -R; y <= R; y++)
      for (let x = -R; x <= R; x++) {
        // full strength by the door, fading to nothing at the edge of their land
        const t = idx(Math.floor(cx) + x, Math.floor(cy) + y), d = Math.hypot(wd(cx, Math.floor(cx) + x + 0.5), wd(cy, Math.floor(cy) + y + 0.5)) / r, k = Math.abs(f) * 100 * Math.min(1, Math.max(0, (1 - d) * 2.2));
        if (k > to[t]!) to[t] = k;
      }
  };
  for (const b of S.homes) {
    const h = b.tribe === 0 ? homes.get(b.id) : undefined;
    if (h) stamp(b.x + 0.5, b.y + 0.5, 3.5 + b.lv, h[0] / h[1]);
  }
  for (const s of S.structs) if (s.tribe === 0 && n) stamp(s.x + (s.sz ?? 1) / 2, s.y + (s.sz ?? 1) / 2, s.k === 'hearth' ? 7 : 4, all / n);
  // where love and dread meet the ground stays plain, and both stop short of the Red tribe's land
  const red = S.rival ? influenceField(S, 1) : null;
  for (let t = 0; t < love.length; t++) love[t] = red && red[t]! > -1 ? 0 : Math.abs(love[t]! - dread[t]!) < 12 ? 0 : love[t]! > dread[t]! ? love[t]! : -dread[t]!;
  return love;
}

/** Once a second: the land moves towards how its people feel. Marks they have no feeling about fade slowly. */
export function stepLand(c: Ctx, dt: number): void {
  const S = c.S, goal = landGoal(S), slow = Math.floor(S.t / B.fade) !== Math.floor((S.t - dt) / B.fade);
  let moved = false;
  for (let t = 0; t < goal.length; t++) {
    const now = S.land[t]!, to = Math.round(goal[t]!), d = to - now;
    if (!d) continue;
    // growing stronger, or turning from one to the other, happens before your eyes; forgetting takes longer
    if (now * d < 0 && now * to >= 0 && !slow) continue;
    S.land[t] = now + Math.sign(d) * Math.min(Math.abs(d), B.grow * dt);
    moved = true;
  }
  if (moved) c.emit({ k: 'land' });
}

/** A deed leaves its mark on the ground: kind (1) or dreadful (−1). */
export function mark(c: Ctx, x: number, y: number, r: number, to: 1 | -1, amount: number = B.mark): void {
  const S = c.S, R = Math.ceil(r), X = Math.floor(x), Y = Math.floor(y);
  for (let j = -R; j <= R; j++)
    for (let i = -R; i <= R; i++) {
      const d = Math.hypot(wd(x, X + i + 0.5), wd(y, Y + j + 0.5)) / (r + 0.5), t = idx(X + i, Y + j);
      if (d < 1) S.land[t] = Math.max(-100, Math.min(100, S.land[t]! + to * amount * Math.min(1, (1 - d) * 2)));
    }
  c.emit({ k: 'land' });
}
