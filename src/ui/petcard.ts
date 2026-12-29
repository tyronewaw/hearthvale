import { HABITS, HNAME, PETS, STAGES, TRICKS, TRICK_NAME, alignment, petStage, type Leash, type PetKind } from '../sim/pet';
import { builtPen } from '../sim/village';
import { BALANCE } from '../sim/balance';
import { inPlay } from '../sim/defs';
import type { State } from '../sim/world';
import { picture } from './icons';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export interface PetHandlers {
  choose(kind: PetKind, name: string): void;
  leash(mode: Leash): void;
  send(): void;
  feed(): void;
  pen(): void;
  find(): void;
}

/** The pet card (right side) and the choose-your-pet screen, ported from the prototype. */
export class PetCard {
  private pickKind: PetKind = 'sheep';
  private t = 0;

  constructor(private h: PetHandlers) {
    $('lFree').onclick = () => this.h.leash('free');
    $('lFollow').onclick = () => this.h.leash('follow');
    $('lStay').onclick = () => this.h.leash('stay');
    $('bSend').onclick = () => this.h.send();
    $('bFeed').onclick = () => this.h.feed();
    $('bPen').onclick = () => this.h.pen();
    $('bFind').onclick = () => this.h.find();
    $('petHead').onclick = () => $('petp').classList.toggle('open');
    $('bChoose').onclick = () => {
      const nm = ($<HTMLInputElement>('petNameIn').value || PETS[this.pickKind].def).trim().slice(0, 14);
      $('choose').classList.remove('show');
      this.h.choose(this.pickKind, nm);
    };
  }

  openChoose(): void {
    const cards = $('petCards');
    cards.innerHTML = (Object.keys(PETS) as PetKind[]).map((k) =>
      `<button class="pc${k === this.pickKind ? ' on' : ''}" data-k="${k}" aria-pressed="${k === this.pickKind}"><img alt="" src="${picture(k)}"><b>${PETS[k].name}</b>` +
      PETS[k].traits.map((t) => `<span>${t}</span>`).join('') + '</button>',
    ).join('');
    cards.querySelectorAll<HTMLButtonElement>('.pc').forEach((b) => {
      b.onclick = () => {
        const old = PETS[this.pickKind].def, inp = $<HTMLInputElement>('petNameIn');
        this.pickKind = b.dataset.k as PetKind;
        if (!inp.value || inp.value === old) inp.value = PETS[this.pickKind].def;
        this.openChoose();
      };
    });
    $('choose').classList.add('show');
  }

  setSending(on: boolean): void {
    $('bSend').classList.toggle('on', on);
  }

  /** Refresh the card (throttled). */
  update(S: State, rdt: number): void {
    if ((this.t -= rdt) > 0) return;
    this.t = 0.25;
    const P = S.pet;
    $('petp').classList.toggle('show', !!P);
    if (!P) return;
    const img = $<HTMLImageElement>('petImg');
    if (img.dataset.k !== P.kind) {
      img.dataset.k = P.kind;
      img.src = picture(P.stage === 1 ? P.kind : `${P.kind}${P.stage}`);
    }
    $('petName').textContent = P.name;
    const n = P.need, A = P.act;
    $('petMood').textContent = (n.food < 30 ? 'Hungry' : n.energy < 22 ? 'Sleepy' : n.fun < 25 ? 'Bored' : P.love > 75 ? 'Adores you' : P.love < 30 ? 'Sulking' : 'Content') +
      ', ' + (A ? HNAME[A.id].toLowerCase() : 'taking it easy');
    const al = alignment(P);
    $('petAlign').textContent = al > 0.6 ? 'Nature: kind' : al < -0.4 ? 'Nature: cheeky' : 'Nature: balanced';
    const st = petStage(P), nx = [BALANCE.petYoung, BALANCE.petGrand][st];
    $('petStage').textContent = STAGES[st] + ' ' + PETS[P.kind].name.toLowerCase();
    $('petXp').textContent = nx ? `${Math.floor(P.xp)} of ${nx} to grow up` : 'fully grown';
    $('pnX').style.width = (nx ? Math.min(100, (P.xp / nx) * 100) : 100) + '%';
    $('pnF').style.width = n.food + '%';
    $('pnE').style.width = n.energy + '%';
    $('pnU').style.width = n.fun + '%';
    $('pnL').style.width = P.love + '%';
    for (const [id, m] of [['lFree', 'free'], ['lFollow', 'follow'], ['lStay', 'stay']] as const) $(id).classList.toggle('on', P.mode === m);
    $('habits').innerHTML = HABITS.map((h) => {
      const lv = Math.round(Math.min(5, Math.max(0.1, P.w[h])));
      return `<div class="habit"><span>${HNAME[h]}</span><span class="pips">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= lv ? 'on' : ''}"></i>`).join('')}</span></div>`;
    }).join('');
    const known = P.tricks.filter(inPlay), learning = TRICKS.filter((t) => inPlay(t) && !P.tricks.includes(t) && P.seen[t] > 0).map((t) => `${TRICK_NAME[t]} ${P.seen[t]}/2`);
    $('petTricks').textContent = (known.length
      ? 'Tricks: ' + known.map((t) => TRICK_NAME[t]).join(', ')
      : 'No tricks yet. Bless the land or build near it, twice, to teach some') + (learning.length ? '. Learning: ' + learning.join(', ') : '');
    const pen = !!builtPen(S);
    $<HTMLButtonElement>('bPen').disabled = !pen;
    $('bPen').title = pen ? `Send ${P.name} home to its pen` : 'Build a Pet pen first';
  }
}
