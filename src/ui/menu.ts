/**
 * The main menu and the menu in the game: a dyed banner hung from a pole, with its pages on a cloth beside it.
 * It only shows things and says what was picked; main.ts does it.
 */
import { SEASONS } from '../sim/world';
import { STAGES, type PetKind } from '../sim/pet';
import type { WorldCard } from '../worlds';
import { glyph, picture } from './icons';
import type { Setting } from './settings';

export interface MenuHost {
  /** Play on: from the main menu into the world, or back to it from the menu in the game. */
  resume(): void;
  /** Whether the world was safely written down as the menu opened over it. */
  saved(): boolean;
  /** From the game to the main menu. */
  toTitle(): void;
  /** The world being played (null: none has been begun). */
  playing(): WorldCard | null;
  /** The other worlds. Fails when this browser keeps none. */
  worlds(): Promise<WorldCard[]>;
  open(id: string): Promise<void>;
  begin(name: string): Promise<void>;
  rename(id: string, name: string): Promise<void>;
  remove(id: string): Promise<void>;
  toFile(id: string): Promise<void>;
  fromFile(f: File): Promise<WorldCard>;
  suggest(): string;
  settings: Setting[];
}
type Page = 'worlds' | 'new' | 'settings' | 'how';
type Item = { id: string; name: string; note?: string; go: () => void; page?: Page };

/** A name or any other words somebody typed, safe to set among HTML. */
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const folk = (n: number) => (n === 1 ? '1 villager' : `${n} villagers`);
/** "Today, 14:02", "Yesterday, 09:30", "3 May, 20:15". */
export function when(at: number, now = Date.now()): string {
  const d = new Date(at), t = d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  const days = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 864e5);
  return `${days === 0 ? 'Today' : days === 1 ? 'Yesterday' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}, ${t}`;
}
export const about = (w: WorldCard): string => `Day ${w.day}, ${SEASONS[w.season]!.toLowerCase()}. ${folk(w.people)}${w.pet ? `, and ${w.pet.name} the ${STAGES[w.pet.stage]!.toLowerCase()} ${w.pet.kind}` : ''}.`;

export class Menu {
  private root = document.getElementById('menu')!;
  private list = document.getElementById('menuList')!;
  private page = document.getElementById('menuPage')!;
  private on: Page | null = null;
  /** Which menu is up: the main one, the one in the game, or none. */
  mode: 'title' | 'game' | null = null;

  /** A world is on its way in or out: nothing else until that is done. */
  private busy = false;

  constructor(private h: MenuHost) {
    // the keys belong to the menu while it is up (the game listens on the window too)
    addEventListener('keydown', (e) => {
      if (!this.mode) return;
      if (this.busy) return e.stopImmediatePropagation();
      if (document.querySelector('.modal.show')) return void (e.key !== 'Escape' && e.stopImmediatePropagation());
      if (!this.root.contains(e.target as Node)) e.stopImmediatePropagation(); // (the menu's own keys are stopped below, once its boxes and buttons have had them)
      const typing = (e.target as HTMLElement | null)?.tagName === 'INPUT';
      if (e.key === 'Escape') {
        e.preventDefault();
        if (this.on) this.turn(null);
        else if (this.mode === 'game') this.h.resume();
      } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !typing) {
        e.preventDefault();
        const all = [...(this.on && this.page.contains(document.activeElement) ? this.page : this.list).querySelectorAll<HTMLElement>('button:not(:disabled),input,summary')], i = all.indexOf(document.activeElement as HTMLElement);
        all[(i + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus();
      }
    }, true);
    this.root.addEventListener('keydown', (e) => e.stopPropagation());
  }

  show(mode: 'title' | 'game'): void {
    this.mode = mode;
    this.on = null;
    document.body.classList.add('menued');
    this.root.className = `show ${mode}`;
    this.draw();
    this.list.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
  }

  hide(): void {
    this.mode = this.on = null;
    this.root.className = '';
    document.body.classList.remove('menued');
    (document.activeElement as HTMLElement | null)?.blur();
  }

  /** Straight to the page that begins a new world. */
  toNew(): void {
    this.turn('new');
  }

  private items(): Item[] {
    const W = this.h.playing(), title = this.mode === 'title', page = (p: Page) => ({ page: p, go: () => this.turn(this.on === p ? null : p) });
    return [
      ...(W ? [{ id: 'go', name: title ? 'Continue' : 'Back to game', note: title ? `${W.name}, day ${W.day}` : `${W.name}${this.h.saved() ? ', saved just now' : ''}`, go: () => this.h.resume() }] : [{ id: 'go', name: 'Begin', note: 'A new world is waiting', go: () => this.h.resume() }]),
      { id: 'worlds', name: 'Your worlds', ...page('worlds') },
      ...(W ? [{ id: 'new', name: 'New world', ...page('new') }] : []),
      { id: 'settings', name: 'Settings', ...page('settings') },
      { id: 'how', name: 'How to play', ...page('how') },
      ...(title ? [] : [{ id: 'title', name: 'Main menu', go: () => this.h.toTitle() }]),
    ];
  }

  draw(): void {
    const items = this.items(), had = (document.activeElement as HTMLElement | null)?.id;
    this.list.innerHTML = items.map((t) => `<button id="m-${t.id}" class="${t.id === 'go' ? 'main' : ''}${t.page && t.page === this.on ? ' on' : ''}"${t.page ? ` aria-expanded="${t.page === this.on}"` : ''}>${glyph('hand')}<span>${t.name}</span>${t.note ? `<small>${esc(t.note)}</small>` : ''}</button>`).join('');
    for (const t of items) document.getElementById(`m-${t.id}`)!.onclick = t.go;
    if (had?.startsWith('m-')) document.getElementById(had)?.focus({ preventScroll: true });
    this.root.classList.toggle('paged', !!this.on);
  }

  private turn(p: Page | null): void {
    const was = this.on;
    this.on = p;
    this.draw();
    if (!p) {
      if (was) document.getElementById(`m-${was}`)?.focus({ preventScroll: true });
      return;
    }
    this.page.scrollTop = 0;
    if (p === 'settings') this.drawSettings();
    else if (p === 'how') this.drawHow();
    else if (p === 'new') this.drawNew();
    else void this.drawWorlds();
  }

  /** Tell the player something on the page they are on. */
  private say(text: string, bad = false): void {
    const el = this.page.querySelector<HTMLElement>('.say');
    if (!el) return;
    el.textContent = text;
    el.classList.toggle('bad', bad);
  }

  /** Do something that takes a moment and can fail, with the page's buttons out of reach meanwhile. */
  private async attempt(job: () => Promise<void>, failed: string, away = false): Promise<boolean> {
    if (this.busy) return false;
    this.busy = true;
    let done = false;
    const all = [...this.root.querySelectorAll<HTMLButtonElement>('button')].filter((b) => !b.disabled);
    for (const b of all) b.disabled = true;
    try {
      await job();
      done = true;
      return true;
    } catch (e) {
      console.warn(e);
      this.say(failed, true);
      return false;
    } finally {
      if (done && away) return true; // (the page is about to open again)
      this.busy = false;
      for (const b of all) b.disabled = false;
    }
  }

  private async drawWorlds(note = ''): Promise<void> {
    const P = this.page, here = this.h.playing();
    let rest: WorldCard[] = [], broken = false;
    try {
      rest = await this.h.worlds();
    } catch {
      broken = true;
    }
    if (this.on !== 'worlds') return;
    const card = (w: WorldCard, now: boolean) =>
      `<li data-id="${esc(w.id)}"><div class="pic">${w.pic?.startsWith('data:image/') ? `<img alt="" src="${esc(w.pic)}">` : ''}${w.pet ? `<img class="face" alt="" src="${picture(w.pet.stage === 1 ? (w.pet.kind as PetKind) : `${w.pet.kind as PetKind}${w.pet.stage}`)}">` : ''}</div>` +
      `<div class="what"><h3>${esc(w.name)}</h3><p>${esc(about(w))}</p><p class="at">${now ? (this.mode === 'title' ? 'The one you played last' : 'You are playing this one') : when(w.at)}</p>` +
      `<div class="do"><button class="btn go" data-do="open">${now ? 'Continue' : 'Open'}</button><button class="btn" data-do="name">Rename</button><button class="btn" data-do="file">Save to a file</button>${now ? '' : '<button class="btn" data-do="drop">Remove</button>'}</div></div></li>`;
    P.innerHTML = `<h2>Your worlds</h2><ul class="worlds">${(here ? card(here, true) : '') + rest.map((w) => card(w, false)).join('')}</ul>` +
      `${here || rest.length ? '' : '<p>You haven’t begun one yet. Choose Begin, and it will be kept here.</p>'}${rest.length || broken || !here ? '' : '<p>When you begin another world, this one waits here until you want it.</p>'}` +
      `${broken ? '<p>This browser won’t keep more than one world. You can still save this one to a file.</p>' : ''}` +
      `<p class="say" role="status">${esc(note)}</p><div class="acts"><label class="btn" tabindex="0">Open from a file<input type="file" accept=".hearthvale,.json,application/json" hidden></label></div>`;
    const file = P.querySelector<HTMLInputElement>('input[type=file]')!, label = P.querySelector<HTMLElement>('.acts label')!;
    label.onkeydown = (e) => (e.key === 'Enter' || e.key === ' ') && file.click();
    file.onchange = async () => {
      const f = file.files?.[0];
      file.value = '';
      if (!f) return;
      let got: WorldCard | null = null;
      if (await this.attempt(async () => void (got = await this.h.fromFile(f)), 'That file isn’t a Hearthvale world, or it is damaged.')) void this.drawWorlds(`${got!.name} is here now. Your own world hasn’t changed.`);
    };
    for (const li of P.querySelectorAll<HTMLElement>('li')) {
      const id = li.dataset.id!, w = here?.id === id ? here : rest.find((x) => x.id === id)!, on = (d: string, f: () => void) => {
        const b = li.querySelector<HTMLElement>(`[data-do=${d}]`);
        if (b) b.onclick = f;
      };
      on('open', () => (w === here ? this.h.resume() : void this.attempt(() => this.h.open(id), `${w.name} didn’t open, so you are still in your own world.`, true)));
      on('file', () => void this.attempt(() => this.h.toFile(id), 'The file could not be made.'));
      on('name', () => this.ask(li, `<label class="nm">Name <input maxlength="24" value="${esc(w.name)}"></label>`, 'Save name', async (box) => {
        const n = box.querySelector('input')!.value.trim();
        if (n) await this.h.rename(id, n);
        this.draw();
      }));
      on('drop', () => this.ask(li, `<p>Remove ${esc(w.name)} and its ${folk(w.people)}? It can’t be brought back.</p>`, 'Remove it', () => this.h.remove(id)));
    }
  }

  /** Ask for one more thing in place of a world's buttons. */
  private ask(li: HTMLElement, html: string, yes: string, then: (box: HTMLElement) => Promise<void>): void {
    const box = li.querySelector<HTMLElement>('.do')!;
    box.className = 'do asks';
    box.innerHTML = `${html}<button class="btn ${yes === 'Remove it' ? 'warn' : 'go'}">${yes}</button><button class="btn">Cancel</button>`;
    const [a, b] = box.querySelectorAll('button'), input = box.querySelector('input'), go = () => void this.attempt(() => then(box), 'That didn’t work, so nothing has changed.').then((ok) => { if (ok) void this.drawWorlds(); });
    a!.onclick = go;
    b!.onclick = () => void this.drawWorlds();
    if (input) {
      input.onkeydown = (e) => e.key === 'Enter' && go();
      input.focus();
      input.select();
    } else b!.focus();
  }

  private drawNew(): void {
    const here = this.h.playing(), P = this.page;
    P.innerHTML = `<h2>New world</h2><p>Another little planet, with a few people looking for a home.${here ? ` ${esc(here.name)} is put away safely first, and waits for you under Your worlds.` : ''}</p>` +
      `<label class="nm">Name <input maxlength="24" value="${esc(this.h.suggest())}"></label><p class="say" role="status"></p><div class="acts"><button class="btn go">Begin</button><button class="btn">Cancel</button></div>`;
    const input = P.querySelector('input')!, [a, b] = P.querySelectorAll<HTMLButtonElement>('.acts button');
    const go = () => void this.attempt(() => this.h.begin(input.value.trim()), `${here?.name ?? 'Your world'} couldn’t be put away, so no new world was begun and nothing has changed. Save it to a file under Your worlds to be safe.`, true);
    a!.onclick = go;
    b!.onclick = () => this.turn(null);
    input.onkeydown = (e) => e.key === 'Enter' && go();
    input.focus();
    input.select();
  }

  /** The same help as the game's own, on the page. */
  private drawHow(): void {
    this.page.innerHTML = `<h2>How to play</h2>${[...document.querySelectorAll('#help .steps,#help .keys,#help details')].map((e) => e.outerHTML).join('').replace(/ id="[^"]*"/g, (m) => m.replace(' id=', ' class='))}`;
  }

  private drawSettings(): void {
    const P = this.page, all = this.h.settings.filter((s) => !s.hidden?.());
    P.innerHTML = '<h2>Settings</h2>' + (['Sound', 'Picture', 'Playing'] as const).filter((g) => all.some((s) => s.group === g)).map((g) => `<h3>${g}</h3>` + all.filter((s) => s.group === g).map((s) =>
      `<div class="set" role="group" aria-label="${s.name}"><div><b>${s.name}</b>${s.help ? `<span>${s.help}</span>` : ''}</div>` +
      (s.slide ? `<input type="range" min="0" max="100" value="${Math.round(Number(s.get()) * 100)}" data-id="${s.id}" aria-label="${s.name}">`
        : `<div class="seg">${s.choices!.map((c) => `<button class="btn${c.value === s.get() ? ' on' : ''}" aria-pressed="${c.value === s.get()}" data-id="${s.id}" data-v="${c.value}">${c.label}</button>`).join('')}</div>`) + '</div>').join('')).join('');
    for (const r of P.querySelectorAll<HTMLInputElement>('input[type=range]')) r.oninput = () => all.find((s) => s.id === r.dataset.id)!.set(String(Number(r.value) / 100));
    for (const b of P.querySelectorAll<HTMLButtonElement>('[data-v]')) b.onclick = () => {
      all.find((s) => s.id === b.dataset.id)!.set(b.dataset.v!);
      this.drawSettings();
      P.querySelector<HTMLElement>(`[data-id="${b.dataset.id}"][data-v="${b.dataset.v}"]`)?.focus();
    };
  }

  /** Something outside the menu changed a setting (leaving full screen, say). */
  refresh(): void {
    if (this.on === 'settings') this.drawSettings();
  }
}
