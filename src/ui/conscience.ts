/**
 * Two small voices who watch what kind of god you are: Glim, a candle flame who hopes you'll be kind,
 * and Pocket, a magpie who hopes you won't. They speak now and then, one at a time, and never nag.
 */
export type Voice = 'glim' | 'pocket';
export type Moment = 'throw' | 'gift' | 'bless' | 'unfair' | 'praisebad' | 'teach' | 'rock' | 'kindly' | 'cheekily' | 'hungry' | 'redgift' | 'horn' | 'robbed' | 'foiled' | 'guests' | 'night' | 'build' | 'draw' | 'scrawl' | 'died' | 'wish' | 'wishkept' | 'wishlate' | 'wishcruel' | 'stone' | 'stonekept' | 'stonelate' | 'stonecruel' | 'armful' | 'full' | 'crowd' | 'herd' | 'tumble' | 'knock' | 'nightknock' | 'drum' | 'faraway' | 'wreck' | 'storm' | 'kindwork' | 'cruelwork' | 'kindgift' | 'cruelgift' | 'called' | 'dreaded' | 'allcalled' | 'letgo' | 'brimful' | 'spring' | 'spines' | 'fat' | 'thin' | 'strong' | 'well' | 'spike' | 'baths' | 'pit' | 'pitout';

const LINES: Record<Moment, [Voice, string][]> = {
  throw: [['pocket', 'Ha! Look at them go. Further next time.'], ['glim', 'Oh! They landed softly… but do ask first.'], ['pocket', 'Mine would have cleared the roof.'], ['glim', 'I shut my eyes for that one.']],
  rock: [['pocket', 'Boom. Lovely. Do we have a bigger one?'], ['glim', 'Mind the flowers! And the people!']],
  gift: [['glim', 'That was kindly done. They will remember it.'], ['pocket', 'Free supper? You will spoil them.'], ['glim', 'Look at their faces.']],
  redgift: [['glim', 'A gift for a stranger. That is how friends begin.'], ['pocket', 'Bribery. I approve.']],
  horn: [['glim', 'That horn is not ours. Call the children in.'], ['pocket', 'Visitors. Rude ones. How long have we got?'], ['glim', 'They are only hungry and cross. Could we not meet them with a basket?'], ['pocket', 'Something wants our bread. I say we drop something on it.']],
  robbed: [['glim', 'It is only bread. Nobody was hurt. I keep telling myself that.'], ['pocket', 'They took OUR supper. I had plans for that supper.']],
  foiled: [['glim', 'All that way in the dark, and home with nothing. I hope they had a light.'], ['pocket', 'Empty baskets! Oh, that is a beautiful sight.']],
  guests: [['glim', 'They walked all this way to share their supper. Look at them, they are shy.'], ['pocket', 'A present? From them? Check it for beetles.']],
  bless: [['glim', 'Look how they stop to watch you.'], ['pocket', 'Showing off again. Good.'], ['glim', 'I never tire of that one.']],
  unfair: [['glim', 'It did nothing wrong. Give it a stroke, quickly.'], ['pocket', 'What was that for? Not that I mind.']],
  praisebad: [['pocket', 'Yes! Reward the mischief. I knew I liked you.'], ['glim', 'Oh dear. It will do that again now.']],
  teach: [['glim', 'It is learning from you. Everything it does, it learned somewhere.'], ['pocket', 'Now teach it to steal hats.']],
  build: [['glim', 'You carried that for them. The walls will go up quicker.'], ['pocket', 'Doing their work for them? Hm.']],
  draw: [['glim', 'It wrote upon the earth, and the earth could read.'], ['pocket', 'Look at you, writing. Can you spell my name?']],
  scrawl: [['pocket', 'And what was that? A squashed spider?'], ['glim', 'The land did not know that word. The shapes are in Help.']],
  armful: [['glim', 'Gently, gently. Every one of them had roots.'], ['pocket', 'Now you are getting the hang of it. More!']],
  full: [['glim', 'Even a god has only so many fingers.'], ['pocket', 'Full? Then grow a bigger hand.']],
  crowd: [['glim', 'They asked to be lifted. Not all of them expected to be lifted together.'], ['pocket', 'A whole handful! Do they rattle?']],
  herd: [['glim', 'Gently. Like that. They think it is the breeze.'], ['pocket', 'Shoo. Shoo. Oh, this is easy.']],
  tumble: [['pocket', 'Skittles!'], ['glim', 'Oh! Everyone up? Everyone laughing? … Nearly everyone.'], ['pocket', 'Set them up again. I was not looking.']],
  knock: [['glim', 'You could have lifted the roof. You knocked. They will talk about that.'], ['pocket', 'Knock and run away. Go on. Nobody will know.']],
  nightknock: [['pocket', 'Something very large wishes to know if you are awake.'], ['glim', 'Shh. They were dreaming about you.']],
  drum: [['glim', 'Three beats, and every door in the valley opened.'], ['pocket', 'Now they are all looking at you. Say something clever.']],
  faraway: [['glim', 'We are far from anyone who knows you. Your hand is growing thin.'], ['pocket', 'Out here you are only weather. Turn back.']],
  wreck: [['glim', 'There were people in there. They are standing in the road.'], ['pocket', 'And down it comes. They will not forget your name now.'], ['glim', 'That was somebody\'s whole life, that roof.']],
  storm: [['pocket', 'Now THAT is weather. Look at them run.'], ['glim', 'It is only rain. Why does it feel like shouting?']],
  kindwork: [['glim', 'Oh, that is what hands are for.'], ['pocket', 'Very pretty. Does it do anything?'], ['glim', 'See? Their shoulders came down.']],
  cruelwork: [['pocket', 'Warm in here, is it not?'], ['glim', 'They built all that. It took them years.'], ['pocket', 'Again. I blinked.'], ['glim', 'It will grow back. Things do. That is not a reason.']],
  kindgift: [['glim', 'Something new has come to your hand. You earned it by being gentle.'], ['pocket', 'A reward for good behaviour. How very dull.']],
  cruelgift: [['pocket', 'Feel that? Something wicked just arrived. Try it. Try it now.'], ['glim', 'I hoped that one would stay away.']],
  called: [['glim', 'They came because you asked. Don\'t keep them long.'], ['pocket', 'Look at them drop everything. Higher, go on.']],
  dreaded: [['pocket', 'Look how fast they run when they are afraid. Nobody wants to be last.'], ['glim', 'They came. They would not look up, though. Did you see?']],
  allcalled: [['pocket', 'Higher. The wheat can wait.'], ['glim', 'All of them? Then who is minding the bread?']],
  letgo: [['glim', 'Up they get. Some of them have been kneeling on a stone.'], ['pocket', 'Back to work, then. Pity.']],
  brimful: [['glim', 'You can hold no more, and they are still on their knees. Let the banner down.'], ['pocket', 'Full to the brim. So use it on something.']],
  kindly: [['glim', 'Your hand is starting to shine. Had you noticed?']],
  cheekily: [['pocket', 'Your fingertips have gone a lovely scorched black.']],
  spring: [['glim', 'It is coming up by itself. They have not even dug.'], ['pocket', 'A puddle. You did all that for a puddle.']],
  spines: [['pocket', 'Ooh. We have spikes. I did not even ask for spikes.'], ['glim', 'The children used to sit just there.']],
  hungry: [['glim', 'Your friend is hungry. Bring it a basket from the store.'], ['pocket', 'That stomach. I can hear it from here.']],
  fat: [['glim', 'It has had enough, I think. Look at that tummy.'], ['pocket', 'One more basket. I want to see it roll.']],
  thin: [['glim', 'It is wasting away. Please, bring it something to eat.'], ['pocket', 'You can count its ribs. I did. Twice.']],
  strong: [['glim', 'All that work has made it strong. It carries so much more now.'], ['pocket', 'Look at those arms. Imagine what it could throw.']],
  well: [['glim', 'They come for the water. They stay for the talking.'], ['pocket', 'A hole with water in it. Be still, my heart.']],
  spike: [['pocket', 'It doesn\'t do anything. That is the part they can\'t stand.'], ['glim', 'They have started going the long way round to the fields.']],
  baths: [['glim', 'Warm water, and nobody in a hurry. I think I made a noise.'], ['pocket', 'They went in sad and came out pink. Disgusting.']],
  pit: [['pocket', 'Nobody asks what is down there. They only ask who is next.'], ['glim', 'Somebody was waiting at home for them.'], ['pocket', 'It says thank you. I speak a little Pit.']],
  pitout: [['glim', 'They are out. They won\'t say what they saw.'], ['pocket', 'Back already? It must not have liked the taste.']],
  wish: [['glim', 'One of them has a last wish. Go and listen. It won\'t take you long.'], ['pocket', 'One wish? At that age I\'d ask for two.'], ['glim', 'A lantern by the door. Somebody is hoping you will see it.'], ['pocket', 'They want something. They always want something. Shall we look?']],
  wishkept: [['glim', 'You did it in time. Look at that face.'], ['pocket', 'I\'m not crying. It\'s a beetle. It flew in.'], ['glim', 'Such a little thing, and it was everything.'], ['pocket', 'Fine. That was nice. Don\'t make a habit of it.']],
  wishlate: [['glim', 'We were too late. Stay with them a minute.'], ['pocket', 'I thought there was longer. I\'m usually good at counting.'], ['glim', 'The lantern went out by itself. Nobody was unkind. Nobody came, either.']],
  wishcruel: [['glim', 'They only asked for one thing.'], ['pocket', 'Oh. I laughed, and then I stopped. Did you notice that?'], ['glim', 'Please. Not that again. They only had a little while left.'], ['pocket', 'Well. That\'s one way to answer a letter.']],
  stone: [['glim', 'I like to read them slowly.'], ['pocket', 'I don\'t come here. I just happened to be passing. Every day.'], ['glim', 'Somebody has been sweeping.'], ['pocket', 'They never write down the good jokes.']],
  stonekept: [['glim', 'You remembered. So do they.'], ['pocket', 'You left the light on. Soft.'], ['glim', 'The lantern is for you to find the way back by.']],
  stonelate: [['glim', 'It would have taken us a minute. I think about that.'], ['pocket', 'Don\'t look at me. I can\'t carry anything.']],
  stonecruel: [['glim', 'I don\'t want to read this one aloud.'], ['pocket', 'Funny. It was funnier when it happened.']],
  died: [['glim', 'A long life, well lived. Listen, they are telling stories about it.'], ['pocket', 'I… was fond of that one. Do not tell anybody.']],
  night: [['glim', 'They leave the fires lit for you.'], ['pocket', 'Everyone asleep. So… what shall we move?']],
};

const FACE: Record<Voice, string> = {
  glim: `<svg viewBox="0 0 96 96" aria-hidden="true"><defs><radialGradient id="cgA" cx=".5" cy=".6" r=".6"><stop offset="0" stop-color="#fff6cf"/><stop offset=".45" stop-color="#ffd15e"/><stop offset="1" stop-color="#f08a2c"/></radialGradient><radialGradient id="cgB"><stop offset="0" stop-color="#ffd98a" stop-opacity=".75"/><stop offset="1" stop-color="#ffd98a" stop-opacity="0"/></radialGradient></defs>
<circle cx="48" cy="50" r="46" fill="url(#cgB)"/><path class="fl" d="M49 8c4 14 26 24 26 48a27 27 0 0 1-54 2c0-14 8-19 11-29 3 4 5 7 6 11 6-8 11-18 11-32z" fill="url(#cgA)"/><path d="M48 40c3 8 12 12 12 24a12 12 0 0 1-24 0c0-10 9-14 12-24z" fill="#fffbe6" opacity=".75"/>
<ellipse cx="40" cy="58" rx="3.200" ry="4.600" fill="#6b3414"/><ellipse cx="57" cy="58" rx="3.200" ry="4.600" fill="#6b3414"/><circle cx="41.200" cy="56.300" r="1.200" fill="#fff"/><circle cx="58.200" cy="56.300" r="1.200" fill="#fff"/><path d="M43.500 67q5 4.500 10 0" fill="none" stroke="#6b3414" stroke-width="2.200" stroke-linecap="round"/><ellipse cx="34.500" cy="65" rx="3.600" ry="2.200" fill="#f0803c" opacity=".6"/><ellipse cx="62.500" cy="65" rx="3.600" ry="2.200" fill="#f0803c" opacity=".6"/></svg>`,
  pocket: `<svg viewBox="0 0 96 96" aria-hidden="true"><defs><linearGradient id="cpA" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4a5f86"/><stop offset=".5" stop-color="#1d2438"/><stop offset="1" stop-color="#10131f"/></linearGradient></defs>
<path d="M12 92c0-20 10-31 18-37-6-22 6-43 28-43 17 0 27 11 27 24 0 10-5 16-9 20 9 8 13 20 13 36z" fill="url(#cpA)"/><path d="M34 92c-2-16 6-27 19-30 13 3 22 13 23 30z" fill="#efe9dc"/><path d="M34 21c6-8 15-11 24-9-8 1-13 5-16 10z" fill="#7d95c4" opacity=".6"/>
<path d="M78 33l17 5c-3 6-10 9-18 8z" fill="#caa14e"/><path d="M77 40l17-1.500c-4 5-9 7.500-17 7.500z" fill="#8f6a2a"/><circle cx="64" cy="33" r="7.500" fill="#f3e4b8"/><circle cx="66" cy="33.500" r="4" fill="#120d0a"/><circle cx="67.500" cy="31.700" r="1.500" fill="#fff"/><path d="M55 25.500q9-5.500 17 .5" fill="none" stroke="#10131f" stroke-width="4" stroke-linecap="round"/>
<circle cx="56" cy="74" r="6.500" fill="none" stroke="#eeae3f" stroke-width="3"/><path d="M50 68q-6-8-16-8" fill="none" stroke="#c98a2c" stroke-width="2"/></svg>`,
};
const NAME: Record<Voice, string> = { glim: 'Glim', pocket: 'Pocket' };

export class Conscience {
  private cool = 14;
  private hide = 0;
  private used = new Map<string, number>();
  private el = document.getElementById('voice')!;

  /** Something happened. Speaks only if nobody has for a while (sooner for things that matter). */
  note(m: Moment, matters = false): boolean {
    if (this.cool > (matters ? 22 : 0)) return false;
    const pool = LINES[m], least = Math.min(...pool.map(([, s]) => this.used.get(s) ?? 0));
    if (least >= (pool.length > 1 ? 2 : 1)) return true; // heard it all before
    const [who, text] = pool.find(([, s]) => (this.used.get(s) ?? 0) === least)!;
    this.used.set(text, least + 1);
    this.cool = 34;
    this.hide = 5.5;
    this.el.className = `cloth show ${who}`;
    this.el.innerHTML = `${FACE[who]}<p><b>${NAME[who]}</b></p>`;
    this.el.querySelector('p')!.append(text);
    return true;
  }

  /** What was being said no longer fits. */
  enough(): void {
    this.hide = Math.min(this.hide, 0.01);
  }

  update(rdt: number): void {
    this.cool -= rdt;
    if (this.hide > 0 && (this.hide -= rdt) <= 0) this.el.classList.remove('show');
  }
}
