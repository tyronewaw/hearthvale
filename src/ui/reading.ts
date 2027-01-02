/** What is read at a grave: a few quiet words over the stone, with no box round them, while the hand rests on it. */
import { ROLE_NAME } from '../sim/defs';
import { deedLine, foremost } from '../sim/known';
import { nameOf } from '../sim/people';
import { epitaphOfWish } from '../sim/wishes';
import type { Grave, State } from '../sim/world';
import { epitaph } from './epitaph';

const cap = (s: string): string => s[0]!.toUpperCase() + s.slice(1);
const count = (n: number): string => ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'][n] ?? String(n);

/** Who lies here; who they were; and the one thing worth knowing: what they asked of you, or what you did, or else what the village remembers. */
export function reading(S: State, g: Grave): { name: string; life: string; words: string } {
  const life = [g.job && g.job !== 'settler' ? cap(ROLE_NAME[g.job]) : '', `${count(g.kids)} ${g.kids === 1 ? 'child' : 'children'}`].filter(Boolean).join('. ') + '.';
  const words = g.wish ? epitaphOfWish(S, g, g.wish) : g.did?.length ? `${deedLine(S, g, foremost(g.did)!)} ${epitaph(g)}` : epitaph(g);
  return { name: `${nameOf(g)}, ${g.age}`, life, words };
}

const WAIT = 0.22;
export class Reading {
  private el = document.getElementById('reading')!;
  private id = 0;
  private t = 0;
  /** How long this one has been read, in seconds (0: nothing is being read). */
  get read(): number {
    return this.id ? Math.max(0, this.t - WAIT) : 0;
  }
  /** Over (x, y) on the screen, or nothing. */
  show(S: State, g: Grave | null, rdt: number, x = 0, y = 0): void {
    if (!g) {
      this.id = this.t = 0;
      this.el.classList.remove('show');
      return;
    }
    if (g.id !== this.id) {
      this.id = g.id;
      this.t = 0;
      const r = reading(S, g);
      this.el.replaceChildren(...(['b', 'span', 'i'] as const).map((tag, i) => Object.assign(document.createElement(tag), { textContent: [r.name, r.life, r.words][i]! })));
    }
    this.t += rdt;
    // (clear of the panel on the left)
    const W = innerWidth, half = Math.min(250, W / 2 - 12), from = W > 900 ? (document.getElementById('left')?.offsetWidth ?? 0) + 18 : 0;
    this.el.style.transform = `translate(${Math.max(from + half, Math.min(W - half, x)).toFixed(1)}px,${Math.max(150, y).toFixed(1)}px) translate(-50%,-100%)`;
    this.el.classList.toggle('show', this.t > WAIT);
  }
}
