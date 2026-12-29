# Hearthvale

A cosy 3D god game for the browser. Watch over a little wrap-around planet, guide your tribe with a god hand, and raise a creature that learns from how you treat it. It's made for PC (mouse and keyboard) and runs in any modern desktop browser.

**Play:** https://tyronewaw.github.io/hearthvale/ (deployed from `main`)  
**Original 2D prototype:** https://tyronewaw.github.io/hearthvale/legacy/

## Status
It is being rebuilt in phases, and each phase ends playable.

1. ✅ Curved wrap-around terrain and land editing
2. ✅ Water, sky, day/night, seasons, shadows, trees
3. ✅ Huts, villagers, growth and economy
4. ✅ The god hand with physics grab and throw
5. ✅ The god pet: needs, habits, teaching, tricks
6. ✅ Blessings, quests, full UI, sound, saves (old 2D saves carry over)
7. ✅ Performance (culling with the planet curve, tree LOD)
8. ✅ Installable PWA that plays offline
9. ✅ Pet pen and new tricks (Level, Rise, Build)
10. ✅ The Red tribe: a rival people you win over, Black & White style
11. ✅ Land borders on the ground; Red festivals, a Red shrine, and tooltips that say what would win them over
12. ✅ Pets change as they grow: lamb to curly-horned ram, baby monkey to wise old monkey, chick to rooster
13. ✅ Detailed tribal buildings in your tribe's colours; building sites go up stake by stake, frame by frame
14. ✅ Bigger buildings: work buildings take 2×2 tiles, and a great lodge stands in its own palisaded compound
15. ✅ Villager voices: they chatter, cheer, squeal when thrown and celebrate in their own made-up language (5 voices, 48 lines, made with the open VoxCPM2 model)
16. ✅ Pet sounds: your sheep bleats, your monkey hoots and your hen clucks when stroked, scolded, fed, playing, sleepy or proud; babies squeak and grand old pets sound deeper
17. ✅ Real animal sounds: your sheep and hen now use real farm recordings (public domain); the monkey keeps its cartoon voice
18. ✅ A Black & White / Populous feel: smooth painted hills, warmer light and a glowing sky, and new villagers, huts, god hand, trees and pets made in Blender

## Controls (so far)
The mouse works as it does in Black & White 2: the left button is your hand, the right button moves you over the land, the middle button turns.

- **Moving about:** right-drag or `WASD` moves the land, a double right-click flies there, middle-drag or `Q`/`E` turns and tilts, the wheel zooms. A single right-click does nothing.
- **Hand** (`1`): click a villager, tree or rock to pick it up, and click again to put it down. Click while your hand is swinging, or press, pull and let go, to throw: they arc, bounce, splash and get up a little dizzy. Put villagers on a building to give them that job, and trees on the Hearth for wood.
  - **Gather:** hold the button on a tree, rock, ripe wheat or the stores, and the wind draws in all of its kind around your hand. The more your people believe in you, the wider the circle. The armful stays in your hand: click to put it down, hold to pour, click as it swings to throw, shake or `Esc` to let go.
  - **People by the handful:** hold still on a villager and others nearby are drawn up into your palm. Click puts them down, hold lets them step off one by one.
  - **Hand down:** press on open ground and the hand lies on the land. Sweep slowly to herd people along, fling to bowl them over. Click a home to knock, or the Hearth to call everyone. `Shift` lays it down over anything.
  - **Reach:** far past your border the hand loses its strength, and at last its hold.
- **Build** (`2`): Hearth, Farm, Lumber camp, Fishing hut, Shrine, Pet pen (they cost wood).
- **Totem** (`3`): wanderers head there to look for land. Homes grow with the flat, open land around them.
- **Miracles** (`4`–`6`): Bloom, Rain and Festival unlock as your tribe grows and cost prayer power. Or hold `G` and draw one on the land.
- **Your creature** (sheep, monkey or chicken): rub it to stroke it, swipe hard across it to slap it, straight after something it did, to teach it. Drop trees on it as snacks. Leash it: Free, Follow, Stay or Send.
- Reshaping the land (raise, lower, level, rise) is switched off for now: new worlds have wide plains instead. It is one switch in the code (`RULES.shaping`).
- **The Red tribe** lives on a far shore (click *Red tribe* in the top-left panel to look). Nobody fights. Win them over:
  - build big homes and Shrines near them, hold festivals, bless their land, and let a kind pet play nearby;
  - each of their homes' flags turns from red to blue as it warms to you;
  - pick up their wanderers inside your land, or put them down there, and they join you;
  - when they hold a festival, kindness counts double;
  - glowing lines on the ground show your land (blue) and theirs (red); press `B` to show or hide them.
- `Space` pauses, and `Esc` opens the menu: your worlds, a new one, settings, how to play. The world saves itself in your browser, and a world from the 2D prototype carries over.

## Install
In Chrome or Edge, use the **Install** button in the game's top bar (or the install icon in the address bar). Hearthvale then opens in its own window and works offline. It saves in your browser, so your world is waiting next time.

## Develop
```bash
npm install
npm run dev      # http://localhost:5173  (try ?sandbox&stats, ?q=low|medium|high)
npm run check    # typecheck + unit tests
npm run smoke    # build + headless browser play-through + screenshots in shots/
npm run balance  # 30-day scripted play-through, growth table in shots/balance.txt
npm run perf     # draw calls / triangles at three zooms
```

See `CLAUDE.md` for the architecture and `ASSETS.md` for licences.
