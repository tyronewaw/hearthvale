import { redCount, redLabel } from './redtalk';
import { BALANCE } from '../sim/balance';
import { STRUCTS, STRUCT_KINDS, TOOL, inPlay, isMiracle, type StructKind, type ToolId } from '../sim/defs';
import { DAY, HANDS, SEASONS, season, tod, type Hands, type State } from '../sim/world';
import { CALLS, SHAPES, shapeOf, shapeSvg, type Shape } from '../input/gesture';
import { costOf, toPour, rested } from '../sim/miracles';
import { lately } from '../sim/nature';
import { earned } from '../sim/comfort';
import { glyph, picture } from './icons';
import { News, same } from './news';
import { panelScale } from './scale';
import { recall } from '../prefs';
import { blueHomes } from '../sim/village';
import { QUESTS, questsDone } from '../sim/quests';
import wishes from '../assets/ui/wishes.webp?url';
import { nameOf } from '../sim/people';
import { asker, PICTURES, wishHow, wishOf } from '../sim/wishes';
import { WANTS, askFor, dailyPower, might, powerCap, prayerPower, wants } from '../sim/belief';
import { ADULT, ELDER, years } from '../sim/people';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

/** The pale part of the power bar is what so many seconds more will bring. */
const SOON = 30;

/** What Build can put down: a home, any workplace, a road; or it takes things down. */
export type BuildPick = StructKind | 'home' | 'road' | 'clear';
const PICKS: readonly BuildPick[] = ['home', 'road', ...STRUCT_KINDS, 'clear'];
const PLAIN: Record<'home' | 'road' | 'clear', { name: string; desc: string }> = {
  home: { name: 'Home', desc: 'A plot for whoever needs somewhere to live. It starts as a tent and they build it up. Beside a road it grows bigger.' },
  road: { name: 'Road', desc: 'Click where it starts, lead the hand along, and click where it ends. People walk half as fast again on it, and doors turn to face it.' },
  clear: { name: 'Take down', desc: 'Click a building or a stretch of road to take it away. Half a workplace\'s wood comes back. People turned out of a home think less of you.' },
};
const WHO: Record<Hands, [string, string]> = {
  you: ['You', 'You put every home and workplace down. People camp by the Hearth until you do'],
  both: ['Both', 'You place workplaces and roads. Your people find spots for homes of their own'],
  them: ['They do', 'Your people choose it all: homes, workplaces, jobs and roads. You can still build too'],
};

export interface UiHandlers {
  pickTool(id: ToolId): void;
  pickStruct(k: BuildPick): void;
  /** Who decides what gets built. */
  setHands(h: Hands): void;
  togglePause(): boolean;
  cycleSpeed(): number;
  /** The menu: the round button, or from the rescue card the page for a new world. */
  menu(page?: 'new'): void;
  /** The rescued world is fine: play on. */
  rescued(): void;
  /** The welcome screen was dismissed (a new player chooses their pet next). */
  helpClosed(): void;
  /** Fly back to our own village. */
  goHome(): void;
  /** Fly to somebody you know. */
  visit(id: number): void;
  /** What somebody is called. */
  called(id: number): string;
  /** Keep the world in a file (there is no room to save it). */
  toFile(): void;
  toggleSound(): boolean;
  toggleVoices(): boolean;
  /** Look at the Red tribe's village. */
  /** Fly to the nearest raider. */
  findRaid(): void;
  findRival(): void;
}

/** Give a round button its glyph and its name (shown as a tooltip, and as text in the phone menu). */
function face(id: string, g: string, name: string): void {
  const b = $(id);
  b.innerHTML = glyph(g) + `<span>${name}</span>`;
  b.title = name;
  b.setAttribute('aria-label', name);
}

/** The HTML overlay: HUD, toolbar, toasts, tooltips and modals. Reads sim state, never writes it. */
export class Ui {
  private news = new News();
  private toastOn = false;
  private toastT: ReturnType<typeof setTimeout> | undefined;
  private toastAt = 0;
  private toastWho: number | undefined;
  private hudT = 0;

  private descT = 0;
  private barKey = '';
  private wantKey = '';

  constructor(private h: UiHandlers) {
    for (const e of document.querySelectorAll<HTMLElement>('[data-g]')) e.insertAdjacentHTML('afterbegin', glyph(e.dataset.g!));
    $('shapes').innerHTML = (Object.keys(SHAPES) as Shape[]).filter((k) => k !== 'spiral' && CALLS[k].some(inPlay)).map((k) => `<div>${shapeSvg(k)}<b>${CALLS[k].map((id) => TOOL[id]!.name).join(' or ')}</b></div>`).join('');
    face('bMenu', 'menu', 'More');
    face('bHelp', 'help', 'Help');
    face('bNew', 'menu', 'Menu (Esc)');
    face('bInstall', 'install', 'Install as an app');
    this.setPaused(false);
    $('bPause').onclick = () => this.setPaused(this.h.togglePause());
    $('bSpeed').onclick = () => {
      $('bSpeed').textContent = this.h.cycleSpeed() + '×';
    };
    $('bHelp').onclick = () => this.toggleHelp(true);
    $('bSound').onclick = () => this.setSound(this.h.toggleSound());
    $('bVoices').onclick = () => this.setVoices(this.h.toggleVoices(), true);
    $('bKeep').onclick = () => $('win').classList.remove('show');
    $('hrr').onclick = () => this.h.findRival();
    $('alarm').onclick = () => this.h.findRaid();
    $('alarm').innerHTML = glyph('horn');
    $('alarm').setAttribute('aria-label', 'Raiders. Go and look at them');
    // Offer to install the game as an app when the browser allows it (Chrome/Edge on desktop).
    let deferred: (Event & { prompt(): Promise<void> }) | null = null;
    addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferred = e as Event & { prompt(): Promise<void> };
      $('bInstall').hidden = false;
    });
    $('bInstall').onclick = () => {
      deferred?.prompt();
      deferred = null;
      $('bInstall').hidden = true;
    };
    addEventListener('appinstalled', () => ($('bInstall').hidden = true));
    $('quest').onclick = () => $('quest').classList.toggle('open');
    $('bStart').onclick = () => this.toggleHelp(false);
    $('folk').onclick = () => this.h.goHome();
    $('toast').onclick = () => this.toastWho && this.h.visit(this.toastWho);
    $('bUnsaved').onclick = () => this.h.toFile();
    // a round button pressed with the mouse gives the keyboard back to the game, or Space would press it again
    for (const id of ['left', 'right', 'dock', 'unsaved']) $(id).addEventListener('click', (e) => e.detail > 0 && (document.activeElement as HTMLElement | null)?.blur());
    $('bRescue').onclick = () => {
      $('rescue').classList.remove('show');
      this.h.rescued();
    };
    $('bFresh').onclick = () => {
      $('rescue').classList.remove('show');
      this.h.menu('new');
    };
    $('bNew').onclick = () => this.h.menu();
    $('bMenu').onclick = () => {
      const t = $('top');
      t.classList.toggle('open');
      $('bMenu').setAttribute('aria-expanded', String(t.classList.contains('open')));
    };
    const setLayout = () => {
      document.body.classList.toggle('m', innerWidth < 900 || innerHeight < 560);
      this.size = this.wants;
    };
    setLayout();
    addEventListener('resize', setLayout);
    this.size = recall('hearthvale-panels', 'auto');
  }

  /** How big the panels are: 'auto' (they grow with a big screen) or a number. */
  private z = 1;
  private wants = 'auto';
  get size(): string {
    return this.wants;
  }
  set size(v: string) {
    this.wants = v;
    this.z = panelScale(v, innerWidth, innerHeight);
    document.documentElement.style.setProperty('--ui', String(this.z));
  }

  toggleHelp(show?: boolean, begin = false): void {
    const el = $('help'), was = el.classList.contains('show'), now = show ?? !was;
    el.classList.toggle('show', now);
    if (now) {
      // (a new player gets the short of it)
      el.classList.toggle('begin', begin);
      $('helpT').textContent = begin ? 'Welcome to Hearthvale' : 'How to play';
      $('bStart').textContent = begin ? 'Begin' : 'Close';
      el.querySelector('.scroll')!.scrollTop = 0;
    } else if (was) this.h.helpClosed();
  }

  /** A card lies over the game, which waits for it. */
  get card(): boolean {
    return !!document.querySelector('.modal.show');
  }
  /** Esc: put away a card that only needed reading. */
  closeCard(): void {
    if ($('help').classList.contains('show')) this.toggleHelp(false);
    else $('win').classList.remove('show');
  }
  /** There is no room to save the world (or there is again). */
  unsaved(on: boolean): void {
    $('unsaved').hidden = !on;
    document.body.classList.toggle('full', on);
  }

  /** The Voices button only shows once the game has recorded voices. */
  setVoices(on: boolean, available: boolean): void {
    $('bVoices').hidden = !available;
    face('bVoices', on ? 'voice' : 'hush', on ? 'Voices on' : 'Voices off');
  }

  setSound(on: boolean): void {
    face('bSound', on ? 'sound' : 'mute', on ? 'Sound on' : 'Sound off');
  }

  /** The quest panel: the current quest, or all done. */
  drawQuest(S: State): void {
    const done = S.q >= QUESTS.length, Q = QUESTS[Math.min(S.q, QUESTS.length - 1)]!;
    $('qn').textContent = done ? 'All quests done' : questsDone(S) ? `Quests: ${questsDone(S)} of ${QUESTS.length} done` : 'Your first quest';
    $('qt').textContent = done ? 'The valley sings' : Q.t;
    $('qx').textContent = done ? 'Your world is yours to keep tending.' : Q.x;
  }

  showWin(pop: number, day: number): void {
    $('winTxt').textContent = `${pop} villagers now call Hearthvale home, on day ${day}. The little world is yours to keep tending.`;
    $('win').classList.add('show');
  }

  /** The saved world would not open, but a copy of it did, and is there behind this card. */
  showRescue(day: number, keep: boolean): void {
    $('rescueDay').textContent = `Your last good world, day ${day}`;
    $('rescueTxt').textContent = keep
      ? 'Your saved world was damaged and would not open. This copy of it was kept safe, so you can carry on from here. The damaged one is kept too, untouched.'
      : 'Your saved world was damaged and would not open. This copy of it was kept safe. There is no room left to store the damaged one as well, so this visit will not be saved.';
    $('rescue').classList.add('show');
  }

  setPaused(p: boolean): void {
    face('bPause', p ? 'play' : 'pause', p ? 'Play (Space)' : 'Pause (Space)');
    $('bPause').classList.toggle('on', p);
    document.body.classList.toggle('paused', p);
  }

  /** A line about a tool, shown over the toolbar while you point at it and for a while after you pick it. Null is a gift not yet given. */
  private describe(id: ToolId | null, k: BuildPick, stay: boolean): void {
    const el = $('desc'), S = this.barS, wood = (n: number) => (n ? `${n} wood` : 'free');
    if (!S) return;
    if (!id) {
      const way = lately(S), far = Math.abs(way);
      el.innerHTML = `<b>A gift</b><span>Kind gods are given one miracle here, and cruel gods another. ${far < 0.08 ? 'It has not made up its mind about you yet.' : `It is leaning towards something ${way > 0 ? 'gentle' : 'wicked'}.`} Go on as you mean to, and it will come.</span>`;
    } else {
      const T = TOOL[id]!, shape = shapeOf(id);
      const [name, cost, text] = id === 'build'
        ? k === 'home' || k === 'road' || k === 'clear' ? [PLAIN[k].name, k === 'clear' ? '' : 'free', PLAIN[k].desc] : [STRUCTS[k].name, wood(STRUCTS[k].wood), STRUCTS[k].desc]
        : [T.name, this.barAll ? '' : S.best < T.need ? `unlocks at ${T.need} villagers` : isMiracle(id) ? `${costOf(S, id)} prayer power` : T.cost ? `${T.cost} prayer power` : '', T.desc];
      el.innerHTML = `${shape ? shapeSvg(shape) : ''}<b>${name}</b>${cost ? `<i>${cost}</i>` : ''}<span>${text}${shape ? ' Or hold <kbd>G</kbd> and draw its shape.' : ''}</span>`;
    }
    el.classList.add('peek');
    clearTimeout(this.descT);
    if (!stay) this.descT = window.setTimeout(() => el.classList.remove('peek'), id === 'build' ? 500 : 7000);
  }

  /** One of the empty places was asked for by its key: say what will fill it. */
  gift(): void {
    this.describe(null, 'home', false);
  }

  /** The line has been read: a miracle has left the hand, and there is something better to look at. */
  hush(): void {
    clearTimeout(this.descT);
    $('desc').classList.remove('peek');
  }

  /** Any line in the same place: it goes after `ms`, or stays until the next if that is 0. */
  private say(html: string, ms: number): void {
    const el = $('desc');
    if (html) el.innerHTML = html;
    el.classList.toggle('peek', !!html);
    clearTimeout(this.descT);
    if (html && ms) this.descT = window.setTimeout(() => el.classList.remove('peek'), ms);
  }

  private barS: State | null = null;
  private barAll = false;
  private bar: readonly (ToolId | null)[] = [];

  /** `tools` stand in the bar in key order (null: a gift not given yet); `all` says nothing is locked. */
  drawBar(S: State, tool: ToolId, bsel: BuildPick, tools: readonly (ToolId | null)[], have: readonly StructKind[], all: boolean): void {
    const hands = S.hands, bar = $('bar'), sub = $('sub'), hover = (el: HTMLElement, id: ToolId | null, k: BuildPick) => {
      el.onpointerenter = (e) => e.pointerType === 'mouse' && this.describe(id, k, true);
      el.onpointerleave = (e) => e.pointerType === 'mouse' && this.describe(tool, bsel, false);
    };
    // (a gift that has just come glows)
    const fresh = this.barS === S ? tools.filter((id, i) => id && this.bar.length > i && this.bar[i] === null) : [];
    [this.barS, this.barAll, this.bar] = [S, all, tools];
    bar.innerHTML = tools.map((id, i) => {
      const key = i < 10 ? `<kbd>${(i + 1) % 10}</kbd>` : '';
      if (!id) return `<button class="tool bless gift" id="t-gift${i}" aria-label="A gift not yet given"><span class="stone">${glyph('gift')}${key}</span><span class="nm">A gift</span><em></em></button>`;
      const t = TOOL[id]!, lk = !all && S.best < t.need, magic = isMiracle(id);
      return `<button class="tool ${magic || t.need ? 'bless' : 'work'}${id === tool ? ' on' : ''}${lk ? ' locked' : ''}${fresh.includes(id) ? ' fresh' : ''}" id="t-${id}" aria-pressed="${id === tool}" aria-label="${t.name}${lk ? `, unlocks at ${t.need} villagers` : ''}">` +
        `<span class="stone">${glyph(id)}${magic ? '<i class="rest"></i>' : ''}${key}</span><span class="nm">${t.name}</span><em>${lk ? glyph('folk') + t.need : all ? '' : magic ? glyph('faith') + `<u>${costOf(S, id)}</u>` : t.cost ? glyph('faith') + t.cost : ''}</em></button>`;
    }).join('');
    this.freshen(S);
    sub.classList.toggle('show', tool === 'build');
    // (there is only ever one Hearth, so it needs no card once it stands)
    const may = (k: BuildPick) => k === 'home' || k === 'road' || k === 'clear' || all || earned(S, k); // (the Baths and the Pit come with a god's nature)
    const picks = PICKS.filter((k) => may(k) && (k !== 'hearth' || !have.includes(k)));
    const card = (k: BuildPick) => {
      const plain = k === 'home' || k === 'road' || k === 'clear', name = plain ? PLAIN[k].name : STRUCTS[k].name, wood = plain ? 0 : STRUCTS[k].wood;
      return `<button class="bcard${k === bsel ? ' on' : ''}" id="s-${k}" aria-pressed="${k === bsel}">${k === 'clear' ? `<i class="pic">${glyph('clear')}</i>` : `<img alt="" src="${picture(k)}">`}<span class="nm">${name}</span>` +
        `<em>${wood ? glyph('wood') + wood : k === 'clear' ? '' : 'free'}</em></button>`;
    };
    sub.innerHTML = `<div class="who" role="radiogroup" aria-label="Who builds"><span>Who builds?</span>${HANDS.map((h) => `<button role="radio" id="who-${h}" aria-checked="${h === hands}" >${WHO[h][0]}</button>`).join('')}</div>` +
      `<div class="cards">${picks.map(card).join('')}</div>`;
    for (const h of HANDS) {
      const el = $('who-' + h);
      el.onclick = () => this.h.setHands(h);
      el.onpointerenter = () => this.say(`<b>Who builds? ${WHO[h][0]}</b><span>${WHO[h][1]}.</span>`, 0);
      el.onpointerleave = () => this.say('', 1);
    }
    tools.forEach((id, i) => {
      const el = $(id ? 't-' + id : 't-gift' + i);
      el.onclick = () => (id ? this.h.pickTool(id) : this.describe(null, bsel, false));
      hover(el, id, bsel);
    });
    for (const k of picks) {
      const el = $('s-' + k);
      el.onclick = () => this.h.pickStruct(k);
      hover(el, 'build', k);
    }
    const key = tool + bsel;
    if (key !== this.barKey) {
      // say what a newly picked tool does; the very first drawing of the bar stays quiet
      if (this.barKey) this.describe(tool, bsel, false);
      this.barKey = key;
    }
  }

  /** What changes from moment to moment in the bar: what miracles cost, which are resting or out of reach, how near a gift is. */
  private freshen(S: State): void {
    if (this.barAll) return;
    this.bar.forEach((id, i) => {
      if (!id) {
        const need = BALANCE.nature.tier[i === this.bar.length - 1 ? 1 : 0]![0]!, way = S.nature, el = $('t-gift' + i);
        el.style.setProperty('--near', String(Math.min(1, Math.abs(way) / need)));
        el.classList.toggle('dark', way < 0);
        return;
      }
      if (!isMiracle(id)) return;
      const el = $('t-' + id), cost = costOf(S, id), u = el.querySelector('u');
      if (u) u.textContent = String(cost);
      el.style.setProperty('--rest', String(1 - rested(S, id)));
      el.classList.toggle('poor', S.faith < toPour(S, id));
      // enough to pour, not to throw: its picture fills up as the power gathers
      el.classList.toggle('half', id !== 'fest' && S.faith < cost && S.faith >= toPour(S, id));
      el.style.setProperty('--have', String(Math.min(1, S.faith / cost)));
    });
  }

  /** Where the horn stands on the screen, pointing at raiders who are out of the picture; null puts it away. */
  alarm(at: { x: number; y: number; way: number } | null): void {
    const el = $('alarm');
    if (el.hidden === !!at) el.hidden = !at;
    if (!at) return;
    el.style.transform = `translate(${at.x.toFixed(1)}px,${at.y.toFixed(1)}px)`;
    el.style.setProperty('--way', `${at.way.toFixed(3)}rad`);
  }

  /** While something is being laid or placed, the menu keeps out of the way. */
  aside(on: boolean): void {
    $('dock').classList.toggle('aside', on);
  }

  /** Refresh the HUD numbers (throttled to 4 Hz). */
  hud(S: State, rdt: number): void {
    if ((this.hudT -= rdt) > 0) return;
    this.hudT = 0.25;
    if (this.barS === S) this.freshen(S);
    const cap = powerCap(S), daily = dailyPower(S), prayer = prayerPower(S), full = S.faith >= cap - 0.5;
    $('hf').textContent = String(Math.floor(S.faith));
    $('hfb').style.width = Math.min(100, (S.faith / cap) * 100) + '%';
    $('hfs').style.width = Math.min(100, ((S.faith + (daily + prayer) * SOON) / cap) * 100) + '%';
    $('hfr').textContent = full ? 'full' : `+${(daily + prayer).toFixed(1)}`;
    $('hfn').textContent = S.praying ? `power, ${S.praying} praying` : 'prayer power';
    $('power').classList.toggle('full', full);
    $('power').classList.toggle('praying', S.praying > 0);
    $('power').title = `Prayer power pays for miracles. You can hold ${cap}: more belief makes room for more.\n` +
      `Every second your people give ${daily.toFixed(1)}` + (S.praying ? `, and ${S.praying} at prayer give ${prayer.toFixed(1)}.` : '. People at prayer give much more.') +
      `\nThe pale part of the bar is what ${SOON} seconds more will bring. Pull up the prayer banner beside the Hearth to fill it faster.`;
    $('hb').textContent = String(Math.round(S.belief));
    $('hbel').title = `Belief: how many of your people believe in you, and how much.\nMore of it brings prayer power faster, and your miracles reach ${Math.round((might(S) - 1) * 100)}% further.\nMiracles, gifts and prayer raise it.`;
    $('hfo').textContent = String(Math.floor(S.food));
    $('hfo').parentElement!.classList.toggle('low', S.food <= 0);
    $('hwo').textContent = String(Math.floor(S.wood));
    $('hp').textContent = String(S.popNow);
    $('hpb').style.width = Math.min(100, (S.popNow / BALANCE.goal) * 100) + '%';
    $('hpg').textContent = `of ${BALANCE.goal}`;
    const homes = blueHomes(S);
    let free = 0, kids = 0, old = 0, pairs = 0;
    for (const v of S.vills) {
      if (v.tribe !== 0) continue;
      const y = years(S, v);
      if (v.type === 'settler') free++;
      if (y < ADULT) kids++;
      else if (y >= ELDER) old++;
      if (v.mate && v.sex) pairs++;
    }
    $('hh').textContent = `${homes} ${homes === 1 ? 'home' : 'homes'}`;
    $('hw').textContent = free ? `${free} looking for land` : 'everyone settled';
    const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
    $('hfam').textContent = `${n(pairs, 'couple', 'couples')}, ${n(kids, 'child', 'children')}, ${n(old, 'elder', 'elders')}`;
    this.asks(S);
    const rv = S.rival && !S.rival.united;
    $('hrr').hidden = !rv;
    if (rv) {
      $('hr').textContent = String(redCount(S));
      const says = redLabel(S);
      $('hrl').textContent = says;
      $('hrr').classList.toggle('raid', says.startsWith('Raiders'));
      $('hrr').classList.toggle('friend', says.endsWith('friends'));
    }
    const t = tod(S.t);
    $('dial').style.setProperty('--turn', `${(t - 0.5) * 360}deg`);
    $('hd').textContent = `Day ${Math.floor(S.t / DAY) + 1}`;
    $('hs').textContent = `${SEASONS[season(S.t)]} ${t < 0.22 || t > 0.8 ? 'night' : t < 0.5 ? 'morning' : t < 0.68 ? 'afternoon' : 'evening'}`;
  }

  /** What the village is asking for, as flags that fill up the more they want it. Click one to hear what would help. */
  private asks(S: State): void {
    // (an old person's last wish comes before what everybody wants)
    const old = asker(S), W = old?.wish, top = wants(S).filter((w) => w.v > 0.3).slice(0, old ? 2 : 3), key = top.map((w) => w.id).join() + (old ? `|${old.id}${W!.k}` : '');
    $('wants').hidden = !top.length && !old;
    if (key !== this.wantKey) {
      this.wantKey = key;
      $('wantl').innerHTML = (old ? `<button class="want" id="w-wish"><em style="background-image:url(${wishes});--c:${PICTURES.indexOf(W!.k) % 4};--r:${Math.floor(PICTURES.indexOf(W!.k) / 4)}"></em><span>${nameOf(old)}</span></button>` : '') + top.map((w) => `<button class="want" id="w-${w.id}">${glyph(w.id === 'play' ? 'games' : w.id)}<span>${WANTS[w.id].name}</span></button>`).join('');
      if (old) $('w-wish').onclick = () => this.h.visit(old.id);
      for (const w of top) {
        const el = $('w-' + w.id);
        el.onclick = () => this.toast(el.title);
      }
    }
    if (old) $('w-wish').title = `${nameOf(old)}'s last wish: ${wishOf(S, old, W!)}. ${wishHow(S, old, W!)}`;
    for (const w of top) {
      const el = $('w-' + w.id);
      const ask = askFor(S, w.id);
      if (el.title !== ask) el.title = ask;
      el.style.setProperty('--want', w.v.toFixed(2));
      el.classList.toggle('much', w.v > 0.75);
    }
  }

  /** Show a tooltip near the pointer, or hide it with html = null. */
  tip(html: string | null, x = 0, y = 0): void {
    const el = $('tip');
    if (!html) {
      el.style.display = 'none';
      return;
    }
    el.innerHTML = html;
    el.style.display = 'block';
    const z = this.z, W = innerWidth / z; // (the panel's own pixels, which may be bigger than the screen's)
    el.style.left = Math.max(8, Math.min(W - Math.min(290, W - 16), x / z + 22)) + 'px';
    el.style.top = Math.max(8, y / z - 80) + 'px';
  }

  /** `who`: somebody it is about; a click on the line goes to them. */
  toast(m: string, big = false, who?: number): void {
    // the same news with new numbers replaces the old, so pouring an armful doesn't queue up a dozen lines
    if (this.toastOn && $('toast').classList.contains('show') && same($('toast').textContent, m)) return void ($('toast').textContent = m);
    this.news.add(m, big, who);
    if (!this.toastOn) this.nextToast();
  }

  /** Say why something the player just did can't be done. It doesn't wait for the news to finish: an answer that comes ten seconds later is none. */
  answer(m: string): void {
    const el = $('toast'), was = el.textContent;
    if (this.toastOn && el.classList.contains('show') && was && was !== m && performance.now() - this.toastAt < 1300) this.news.first(was, this.toastWho); // (hardly read yet)
    this.news.first(m);
    clearTimeout(this.toastT);
    this.nextToast();
  }

  private nextToast(): void {
    const el = $('toast');
    const line = this.news.next(), m = line?.m;
    this.toastWho = line?.who;
    el.classList.toggle('go', !!line?.who);
    if (m === undefined) {
      this.toastOn = false;
      el.classList.remove('show');
      return;
    }
    this.toastOn = true;
    // (whoever it is about stands out, so a glance tells you)
    const name = line?.who ? this.h.called(line.who) : '', at = name ? m.indexOf(name) : -1, b = document.createElement('b');
    b.textContent = name;
    el.replaceChildren(...(at < 0 ? [m] : [m.slice(0, at), b, m.slice(at + name.length)]));
    el.classList.add('show');
    this.toastAt = performance.now();
    this.toastT = setTimeout(() => {
      el.classList.remove('show');
      this.toastT = setTimeout(() => this.nextToast(), 380);
    }, line?.who && this.news.waiting < 3 ? 5200 : 2600);
  }

  /**
   * The pet's lesson, floating by its head (client pixels): what it's about, how keen it is on it now
   * (−1..1) and will be, and a line of words. Null hides it.
   */
  lesson(o: { x: number; y: number; title: string; now: number; next: number; text: string } | null): void {
    const el = $('lesson');
    el.classList.toggle('show', !!o);
    if (!o) return;
    const z = this.z;
    el.style.transform = `translate(${Math.max(110, Math.min(innerWidth / z - 110, o.x / z)).toFixed(1)}px,${Math.max(150, o.y / z).toFixed(1)}px)`;
    el.querySelector('b')!.textContent = o.title;
    el.querySelector('span')!.textContent = o.text;
    const bar = (q: string, from: number, to: number) => {
      const b = el.querySelector<HTMLElement>(q)!, lo = Math.min(from, to), hi = Math.max(from, to);
      b.style.left = `${50 + lo * 50}%`;
      b.style.width = `${(hi - lo) * 50}%`;
      b.classList.toggle('neg', to < from);
    };
    bar('i', 0, o.now);
    bar('s', o.now, o.next);
  }

  stats(text: string | null): void {
    const el = $('stats');
    el.classList.toggle('show', text !== null);
    if (text !== null) el.textContent = text;
  }

  loaded(): void {
    $('loading').classList.add('done');
  }
}
