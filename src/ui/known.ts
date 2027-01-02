/** The people you know, on screen: their names over their heads close to, and a short list of them by the people row. */
import { feeling } from '../sim/belief';
import { ROLE_NAME } from '../sim/defs';
import { deedLine, recall } from '../sim/known';
import { ADULT, ELDER, nameOf, TODDLER, years } from '../sim/people';
import { wishOf } from '../sim/wishes';
import { aloft, type State, type Vill } from '../sim/world';

export interface KnownRow { id: number; name: string; first: boolean; who: string; line: string; soul: number; /** Has a last wish, and is waiting. */ asks: boolean }
const youngest = (all: Vill[], v: Vill): Vill | undefined => all.filter((o) => o.ma === v.id || o.pa === v.id).sort((a, b) => b.born - a.born)[0];
/** Who they are to somebody else, for those you have done nothing for yet. */
function kinLine(S: State, all: Vill[], v: Vill): string {
  const m = all.find((o) => o.id === v.mate), kid = youngest(all, v), little = kid && years(S, kid) < ADULT / 2;
  const [wed, parent, own] = v.sex ? ['wife', 'mother', 'her'] : ['husband', 'father', 'his'];
  if (!m) return kid ? `${v.sex ? 'Mother' : 'Father'} of ${little ? 'little ' : ''}${nameOf(kid)}.` : `Has nobody of ${own} own yet.`;
  return `${nameOf(m)}'s ${wed}${!kid ? '.' : little ? `, and ${parent} of little ${nameOf(kid)}.` : `. Their ${Math.max(v.kids, m.kids) > 1 ? 'youngest' : 'only child'} is ${nameOf(kid)}.`}`;
}
/** What is said of them in a line: what you did, or whose they are. */
function lineOf(S: State, all: Vill[], v: Vill): string {
  if (v.wish && !v.wish.got) return `One last wish: ${wishOf(S, v, v.wish)}.`;
  const d = recall(S, v);
  return d && (d.k !== 'carried' || !all.some((o) => o.id === v.mate)) ? deedLine(S, v, d) : kinLine(S, all, v);
}
/** Under their name when you come to see them: what is between you, and whose baby that is. */
export function greeting(S: State, v: Vill): string {
  if (v.wish && !v.wish.got) return `Wishes ${/^(a|one) /.test(wishOf(S, v, v.wish)) ? 'for ' : ''}${wishOf(S, v, v.wish)}`;
  const kid = youngest(S.vills, v), d = recall(S, v), baby = kid && years(S, kid) < TODDLER ? `With little ${nameOf(kid)}. ` : '';
  return baby && !(d && d.k !== 'carried') ? baby.trim() : baby + lineOf(S, S.vills, v);
}
/** The first six, then those you met, the last one first. */
export function knownList(S: State): KnownRow[] {
  const all = [...S.vills, ...aloft(S)];
  return S.known.slice().sort((a, b) => Number(!!b.first) - Number(!!a.first) || (a.first ? 0 : b.t - a.t)).flatMap((k) => {
    const v = all.find((o) => o.id === k.id);
    if (!v) return [];
    const age = Math.floor(years(S, v));
    return [{ id: v.id, name: nameOf(v), first: !!k.first, who: `${age}${v.role !== 'settler' ? `, ${ROLE_NAME[v.role]}` : age < ADULT ? ', child' : age >= ELDER ? ', elder' : ''}`, line: lineOf(S, all, v), soul: feeling(v), asks: !!v.wish && !v.wish.got }];
  });
}

export interface Head { id: number; name: string; /** Just over the head, in screen pixels. */ x: number; y: number; /** From the eye. */ far: number; in: boolean; /** A house stands in the way. */ hid?: boolean; /** The one you came to see: named wherever they stand. */ sought?: boolean; /** A line under their name. */ story?: string }
export interface Tag { id: number; name: string; x: number; y: number; a: number; sought?: boolean; story?: string }
const NEAR = 7.2, GONE = 8.6, LINE = 18;
/** Which names to show, how clearly and where: the nearest keep their places, and the others stand above them. */
export function nameTags(heads: Head[]): Tag[] {
  const out: (Tag & { w: number; tall: number })[] = [];
  for (const h of heads.slice().sort((a, b) => Number(!!b.sought) - Number(!!a.sought) || a.far - b.far)) {
    const a = h.sought ? 1 : h.in || h.hid ? 0 : Math.min(1, Math.max(0, (GONE - h.far) / (GONE - NEAR)));
    if (a <= 0) continue;
    const w = 8 + Math.max(h.name.length * (h.sought ? 10 : 8), (h.story?.length ?? 0) * 7), tall = LINE + (h.story ? 24 : 0);
    let y = h.y;
    for (let hit = true; hit; ) {
      hit = false;
      for (const o of out) if (Math.abs(o.x - h.x) < (o.w + w) / 2 && o.y - o.tall < y && y - tall < o.y) {
        y = o.y - o.tall;
        hit = true;
      }
    }
    out.push({ id: h.id, name: h.name, x: h.x, y, a, w, tall, ...(h.sought && { sought: true }), ...(h.story && { story: h.story }) });
  }
  return out;
}

const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** Both of them in the page. */
export class KnownView {
  private tags = new Map<number, HTMLElement>();
  private names = document.getElementById('names')!;
  private list = document.getElementById('known')!;
  private row = document.getElementById('hkn')! as HTMLButtonElement;
  private key = '';
  constructor(visit: (id: number) => void) {
    this.row.onclick = () => this.open(!this.shown);
    this.list.onclick = (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-id]');
      if (b) visit(Number(b.dataset.id));
    };
  }
  get shown(): boolean {
    return !this.list.hidden;
  }
  open(on: boolean): void {
    this.list.hidden = !on;
    this.row.setAttribute('aria-expanded', String(on));
    this.key = '';
  }
  draw(S: State): void {
    this.row.hidden = !S.known.length;
    this.row.querySelector('b')!.textContent = String(S.known.length);
    if (!S.known.length) this.open(false);
    if (!this.shown) return;
    const rows = knownList(S), split = rows.some((o) => o.first) && rows.some((o) => !o.first);
    const html = '<h3>People you know</h3>' + rows.map((o, i) => `${split && (i === 0 || o.first !== rows[i - 1]!.first) ? `<h4>${o.first ? 'From the first day' : 'Met since'}</h4>` : ''}<button data-id="${o.id}" class="${o.asks ? 'asks ' : ''}${o.soul > 0.12 ? 'glad' : o.soul < -0.12 ? 'dread' : ''}"><b>${esc(o.name)}</b><span>${o.who}</span><i>${esc(o.line)}</i></button>`).join('');
    if (html !== this.key) this.list.innerHTML = this.key = html;
  }
  float(heads: Head[]): void {
    const now = nameTags(heads);
    for (const t of now) {
      let el = this.tags.get(t.id);
      if (!el) {
        el = this.names.appendChild(document.createElement('span'));
        this.tags.set(t.id, el);
      }
      const says = t.name + (t.story ?? '');
      if (el.textContent !== says) el.innerHTML = esc(t.name) + (t.story ? `<i>${esc(t.story)}</i>` : '');
      el.className = t.sought ? 'sought' : '';
      el.style.opacity = t.a.toFixed(2);
      el.style.transform = `translate(${t.x.toFixed(1)}px,${t.y.toFixed(1)}px) translate(-50%,-100%)`;
    }
    for (const [id, el] of this.tags) if (!now.some((t) => t.id === id)) {
      this.tags.delete(id);
      el.style.opacity = '0';
      setTimeout(() => el.remove(), 260); // (it fades, as they step behind a house)
    }
  }
}
