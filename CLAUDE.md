# Hearthvale

**A cosy god game that plays and feels like Black & White 2, where your kindness or cruelty shapes your creature and your world.**
(The user's direction, agreed 2026-12-29. Check every piece of work against this sentence.)

**The focus right now: make what is already there work well.** In the user's words: "The systems need to work first, then maybe the story", and "this all needs checking over".
Before starting something new, ask whether it makes an existing part of the game better to play. If it doesn't, it waits on the road map.

It runs in the browser, **for PC** (the user's decision: mouse and keyboard first; phones only need to keep working, with no new phone-specific work). It looks like Populous: The Beginning
(a small curved planet, round thatched huts, little tribespeople) and plays like Black & White 2 (a physical god hand, a creature you raise and teach). The style is stylised low-poly with soft light.
Villagers live, have families and, like Black & White 2's, die of old age (a switch: `RULES.death`); in the live game nothing else kills.

## The stages
The user, 2026-12-29: "categorise and stage each part of the game … miracles and buildings should be story gated e.g. planet 1 has a enemy deity that has a miracle we dont have and if we win we get it".

1. **Systems first (now).** Hand, creature, village, building, miracles, belief, nature, land, menu: each played through, checked and made to work well, with the models brought up to their drawings.
2. **War and rivals.** Designed and partly built, held until the systems are sound. "Soldiers can die" is the user's choice: families mourn, children are never harmed, and a switch turns it off.
3. **Story.** A planet at a time, each with a rival god. Some miracles and buildings are not there from the start: a rival holds them, and winning that planet wins them.
   So don't assume that every miracle or building is open from the first minute; ask one place whether it is, as `inPlay(id)` does today.

- **Old villages need not be kept** ("I dont mind losing village progress"). Don't hold back a better design for the sake of an old save. A save still has to open or be turned away
  kindly, never crash, and nobody's world is wiped without need: `rescue` and the shelf of worlds stay.
- **Where the detail is:** the design document and road map (`plan/hearthvale-game-design-document.md` in the project's files) say what each system should do, what comes next and when a piece is done.

## What is built
- **Design reference:** `legacy/index.html` is the original 2D pixel prototype, unchanged and playable at `/legacy/`. When porting a rule, read it there first; it is the spec for the rules that came from it.
- **Live** (everything below is in the game): phases 1 to 8, the rebuild in 3D: the curved wrap-around planet, water, sky and seasons, huts and villagers, the god hand with thrown physics, the creature, blessings, quests,
  sound, speed, and offline play. Then, all chosen by the user:
  - phases 9 to 12: the creature's pen and tricks, the Red tribe won over Black & White style, land borders, a different look at each growth stage
  - phases 13 and 14: detailed tribal buildings built in stages, and bigger ones (2×2 work buildings, a compound for the great lodge)
  - phases 15 to 17: villager voices (a made-up language, made with VoxCPM2 by Claude), and creature sounds: real sheep and hen from public-domain recordings, a cartoon monkey
  - phases 18 and 19: the look: painted rolling ground with paths and snow, real grass, new trees, sea, sky, haze and soft shading (the user's ask: "go over each inch of the game", to a
    standard a professional would be impressed by)
  - phases 20 and 21: plays and feels like Black & White 2 ("keep reiterating until it plays and feels like black and white 2"): a hand you can feel, a leash, a god with a nature and two voices to argue about it;
    and every model sculpted anew, "looping until you can hold them against B&W2's pet models and say they're better"
  - phase 22: the people, their homes and the creatures, after Black & White 2 (the user's asks): villagers who age, marry, have children and die of old
    age; belief and prayer power as in that game; all new villager bodies and movement; homes that grow in seven steps from a one-person tent;
    creatures that move like animals, and a test rack to watch them on; and models based on 2D character sheets, drawn first ("use character
    sheets for the models on everything … 2d designed with rotations"). The user says "creature", not "pet".
  - phase 23: more to do with the god hand (the user approved a four-agent design, linked in the PR). Blessings drawn on the land; then gathering by the
    armful ("use Black and White 2's designs… left click hold, particles, AoE effect while picking up an area of rocks or grain… AoE increases based on power").
    Then the hand among people: laid down (Shift) to herd or bowl over, knocking, people by the handful, and a reach that fades past the border.

  - phase 24: the first of sixteen pieces the user ticked on the studio team's work plan: a sun that sets into the sea, a moon with phases, stars.

  - phase 25: "Same village, two gods" (the user's ask: a loved or feared god "like in black and white 2", and land that shows it). The first slice of the
    design in the project's docs; the good and evil miracles came in phase 28, good and evil buildings are still to come.

  - phase 26: building as in Black & White 2 (the user's ask: "the building mechanics from black and white two as well, but maybe a setting to allow villagers to build or a mix, roads etc").
    Roads, homes and workplaces put where you want them, timber carried to each site, and a switch for who builds.

  - phase 27: the mouse, "from black and white two", and flat land ("planets should be large enough to have flatland areas … without having to terraform",
    "so terraforming atm dont need"). Raise, Lower, Level and Rise are out of play behind `RULES.shaping` (code and tests kept), and new worlds have wide plains.
  - the main menu (the user's ask: "we need a main menu", after Black & White 2's). See *The main menu*.

  - phase 28: the miracles again ("Miracles need a rework, think black and white two"): eight of them, each poured or thrown to do clearly different things,
    three that only a kind god is given and three that only a cruel one is, and a nature that takes ages to earn ("getting super good or super evil takes ages
    and takes even longer to go the other way").

  - phase 29: planets twice as wide ("the planet size hasnt scaled up either", "land doesnt need to be flat, just larger lands in scale"). See *Two sizes of planet*.

  - phase 30: food that matters (road map 18): wheat that grows by itself, sheaves carried home, and hungry people you can tell from a picture. See *Fields and hunger*.

  - phase 31: prayer as a choice (road map 19): a banner by the Hearth calls people from their work to pray. See *Prayer as a choice*.

  - phase 32: quests in any order (road map 15), and a Hearth that shows what you are (road map 6): a lily pool for a kind god, black glass for a cruel one. See *The Hearth shows what you are*.
  - phase 33: smooth at a thousand people (road map 5). See *Big villages*; `npm run crowd` fails when a big village gets slow.
  - phase 34: a creature you raise (road map 23): it grows a little all the time, its body shows how it is fed and worked, and flowers or scorched grass show what it has become. See *A creature you raise*.
  - phase 35: faces of belief (road map 20): what people feel about you shows on them, and a village that loves you comes close to heaven. See *Faces of belief*.
  - phase 36: buildings that comfort or frighten (road map 13): a Well and a Spike for anyone, Baths for a kind god, the Pit for a cruel one. See *Buildings that comfort or frighten*.
  - phase 37: people you know (road map 21): the first six for life and the six you met last, by name, with their family's news and what you once did for them. See *People you know*.
  - phase 38: one last wish (road map 22): somebody you know asks one thing of you before the end, and their grave remembers what you did. See *One last wish*.
  - phase 39: Reds who are real rivals (road map 9): a tribe with feelings about you, that raids your store after dark, sends food if it likes you, and isn't won by one miracle over and over. See *Real rivals*.

  Mobile polish (long-press scold, double-tap build, compact layout) is dropped: the game is PC-only, and nothing should send notifications to the user's phone.

## Commands
- `npm run dev` starts the Vite dev server. Useful URL flags: `?seed=42`, `?sandbox` (tools are free), `?stats` (fps, draw calls, triangles, tier), `?nohelp` (straight into the game, no menu or help; every script uses it), `?menu` (the menu all the same), `?q=low|medium|high` (quality tier), `?res=0.4` (draw fewer pixels), `?nobend` (flat world, for debugging).
- `npm run check` runs `tsc --noEmit` and Vitest. It must be green before every commit.
- `npm run build` builds into `dist/`, with the legacy page at `dist/legacy/`.
- `npm run smoke` builds, serves, and plays in headless Chromium through `window.__hv`. It fails on any console error and saves screenshots to `shots/` (gitignored).
  It is split into independent sections (cards, food, input, tour, village, building, phone, miracles, gather, buttons, palm, migration, sizes, menu, rescue, pet, raise, rival, tiers, pwa, update, slips, raid, prayer, hearth, faces, comfort, known, wish, legacy), three at a time, about 4 minutes in all.
  `-- --only=pet,rival` runs just those, `-- --no-build` skips the build. Only the frames it saves are drawn (`__hv.renderer.draw`), because software GL is slow. Each section has a browser of its own: in one, they share one software graphics card and a page can wait two minutes for another's pictures.
- `npm run look -- village shore …` takes repeatable close looks at named views (list at the top of the script; the clock is stepped by hand). `--q medium`,
  `--scale 2`, `--tag x`, `--ui`, and `--seq 6` for back-to-back frames with a flicker count. Two at once is fine on 4 cores. It replaced `vibeshots`.
- `npm run sparks` looks for broken pixels: all nine creatures and seventeen views (about 3 minutes; name some to be quicker, `--q medium`). `npm run playlook -- … --strict` does the same while playing. Run it after any shader change (see *Broken pixels*).
- `npm run hitches -- [--save village.json]` flies round a village and names the frames that ran long and what they were busy with (stutter);
  `npm run pops -- [--zoom 0.25] [--yaw 0.7] [--turn 0.004] [--film x]` glides over a wood and flags any frame that changes far more than its neighbours (popping; `--land 95` over land that loves you).
- `npm run menulook -- [title worlds new settings how game] [--save village.json] [--w 1920 --h 1080]` photographs the main menu and the Esc menu → `shots/menu-*.jpg`.
- `npm run uiart` renders the menus' pictures (buildings, every pet stage) from the game's own models into `src/assets/ui/*.webp`, then the app icons.
  Run it after changing a building or pet. `npm run uishots` photographs every panel and dialog.
- `node scripts/icons.mjs` regenerates `public/icons/*.png` from `scripts/hut.webp` (made by `uiart`).
- `npm run perf` checks draw calls and triangles against the budgets on every tier at three zooms (`--parts` breaks them down), with a grown village, and a wide planet from its furthest out too (`--small`, `--seed 7`).
  `--save crowd.json` measures a big village instead, against budgets of its own (make one with `SAVE=/tmp/crowd.json DAYS=14 npm run balance`).
- `npm run crowd` grows a village of about a thousand (or `-- --save yours.json`), checks what is drawn on every tier and times the game's work: 70 s. Run it after touching the sim's
  step, `villagers.ts`, `casters.ts` or anything drawn in numbers.
- `npm run wonderlook -- fire bolt [--how pour,throw] [--tod 0.93] [--zoom 0.2] [--every 5] [--save village.json] [--at open|fields|village|wood]` films miracles used with a
  real mouse, a contact sheet each: `shots/wonder-<name>-<pour|throw>.jpg`. Look at day *and* night after any change.
- `npm run raidcheck -- [--only horn,point,lift,feed,basket,guest] [--save village.json] [--tag x]` plays a raid with a real mouse, under two minutes; smoke runs it as `raid`.
- `npm run handcheck -- [--only feed,guest,seam,horizon,follow,wall,ground,crowd,flick,rest,creature,small,house,touch,banner]` plays the places where the hand, the mouse and the view once disagreed, in under two minutes, and says how each went (smoke section `slips`).
  Run it after any change to `controls.ts`, `camera-rig.ts`, `hand.ts`, `physics.ts` or `throw.ts`.
- `npm run buildshots` renders every building (home levels, work buildings, a site at three stages, Red homes) into `shots/buildings.png`, for reviewing building art.
- `npm run petshots` renders every pet species at every growth stage into `shots/pets-growth.jpg` (3×3), for reviewing pet art.
- Close looks, all with the clock stepped by hand (`scripts/stage.mjs`), so each is quick and repeatable; usage at the top of each script:
  - `npm run petlook -- monkey1 --act idle,eat@1.2,dance --view front,side,back,face,head,mug,profile,hand,palm,foot [--seq 8] [--size 900] [--tod 0.93] [--calm] [--al -1|1] [--body 1,0:-1,0:0,1]` → `shots/pet-<name>.jpg` (`--body` is fat,brawn, a row for each)
  - `npm run treadlook -- monkey1 --al 1|-1 [--n 2] [--every 7] [--yaw 2.9]` → `shots/tread-<name>-kind|cruel.jpg`: a walk, and what it leaves behind it.
  - `npm run racklook -- monkey1 --moves walk,yawn,eat [--frames 7] [--cols 7] [--zoom 0.35]` → a contact sheet of movements from the test rack.
  - `node scripts/uiart.mjs --only monkey0,monkey,monkey2` redraws just those menu portraits.
  - `npm run turnaround -- monkey1 [--rows turn,face] [--no-sheet]` puts a creature under its drawing in `design/sheets/`, turned the same ways.
  - `npm run folklook -- man:ac woman:bd:priest child@walk [--view front,side,mug] [--act …] [--seq 8]` → `shots/folk-<tag>.jpg` (letters are clothes and hair).
  - `npm run foodlook -- [store door hand far field ages reap carry shoot over] --save village.json|new [--food 0] [--at x,y] [--yaw 1.8]` → `shots/food-*.jpg`: hunger and harvest, from the sunny side and from in front.
  - `npm run handlook -- [pose …] --view game,top,palm,thumb,close,front,nails [--god -1|1] [--power 1]` → `shots/hand.jpg`
  - `npm run playlook -- [hand stroke slap leash grab tree store gather gatherfilm palm knock crowd reach miracles draw folk nature]` (`gather --what tree,rock,grain,wood --belief 200 --yaw 3.6 --zoom 0.12`) plays with a real mouse → `shots/play-*.jpg`
  - `npm run buildshots -- [--only home5,shrine] [--cols 3] [--yaw 0.6] [--near 1] [--up 0.5] [--night] [--same] [--grow 0..5 [--red]] [--site farm [--red]] [--lod 1|2] [--nature [--gods 1,-1,0.3]]` (`--nature` shows the Hearth of gods of each kind, `--same` compares sizes; `--grow` shows a home turning into the next, `--site` a work building going up, `--lod` the lighter models)
- The test rack is `rack.html` (`src/rack/`): any creature, any movement, slow motion, close-ups. `node scripts/racksite.mjs [folder]` builds it as a site of its own.
- `npm run voicesheet` rewrites the villager voice sheet (`voices/`) from `src/audio/voice-lines.json`; `npm run voices -- <zip or folder>` turns recordings (the user's, or `scripts/voicegen/` output) into game clips.
- `npm run voicepreview` strings the clips together as the game plays them, for listening: `shots/voices-preview.mp3` (villagers) and `shots/pet-<kind>.mp3` (each pet's sounds at young pitch, then some at baby and grand pitch).
- `scripts/voicegen/` (Python, `pip install -r scripts/voicegen/requirements.txt`, about 7 GB with PyTorch plus the 4.7 GB model): `design.py` designs the voices, and `gen.py` makes lines, best of N takes. Usage is in each file's docstring. Use the cloud environment **hearthvale**, which allows HuggingFace (huggingface.co and us.aws.cdn.hf.co).
- `scripts/voicegen/animals.py <sources.json> <out> [ast dir]` cuts pet sounds from real recordings (usage in its docstring).
  `voices/animal-sources.json` lists the recordings the shipped sheep and hen clips come from.
- **Models are made by Python scripts** (needs `numpy scipy scikit-image fast-simplification pillow`; the villagers also need
  `bpy xatlas meshoptimizer` and the data in `pip install --no-deps anny==0.6.2`; no GPU):
  - `scripts/creatures/creatures.py [monkey1 …]` the pets, `folk.py` the villagers, `hand.py` the god hand (10 s each; a pet takes longer, so name the ones you changed)
  - `scripts/buildings/buildings.py [home5 raft5 …]` the buildings, `textures.py` their painted surfaces. One process at a time. A building with a thatched roof has a second model,
    `raft<name>`, its bare roof poles: build both whenever the roof changes
  - They write `src/assets/{creatures,folk,hand,buildings}` and `surfaces.webp`. Run `npm run uiart` afterwards for the menu pictures.
- `npm run balance` runs a headless scripted player for `DAYS` (default 30; `LOAD=save.json` carries on from a save) and writes a day-by-day table to `shots/balance.txt`. It takes about 3 s.
  `FARMS=0` gives them no fields at all (an empty store), `PER=90` one farm for so many people.
- Add `?fresh` to start a new world instead of loading the save, and `?nosave` to stop autosaving.

## Stack
Vite 8, TypeScript 7 (strict), three 0.187 (WebGL2), @dimforge/rapier3d-compat 0.21 (from phase 4), Vitest 5. The fonts (Grenze for headings, Alegreya Sans for text) are self-hosted; see ASSETS.md. There is no UI framework: the overlay is plain DOM.

## Architecture
```
src/sim/      pure game rules. No three, DOM, Math.random or imports from other src folders
              (enforced by src/sim/architecture.test.ts).
  world.ts    constants (N, the planet's width: 256 or 128, `setSize`; MAXH=9, CHUNK=16, DAY=150, TICK=0.1), torus helpers, State type
  rng.ts      seeded xorshift Rng and hash2. All randomness goes through sim.rng.
  terrain.ts  tileFlat, isWater, hAt, cascade, bump, setVertices, level, rise, slopeOk
  worldgen.ts tileable archipelago generator with wide plains, landmasses, start site (the one with most level room round it)
  defs.ts     BN/BMAX/BTH home sizes, ROLES, STRUCTS, TOOLS (ported constants)
  balance.ts  every tunable number ("proto" = the prototype's, "×N" = scaled for 128²)
  events.ts   SimEvent union (terrain, flora, season, toast, sfx, spark, ui)
  flora.ts    tree spread (treeCanGrow, spreadTrees)
  fields.ts   wheat that grows tile by tile (`S.grown`, `ripeness`), farmers who cut it and carry the sheaves home (`stepFarmer`)
  hunger.ts   how hungry the village is (`hunger`), who shows it (`hungry`), where they wait (`byStore`), and no hearts meanwhile (`joy`)
  gather.ts   armfuls: the hand's power, how far and fast it gathers, what it can hold, reaping wheat
  palm.ts     the hand laid on the land (herding, bowling over), knocking, and how its hold wears off past the border
  village.ts  the prototype's village rules on the torus: fields, levelFor, recheck, findSpot,
              settlers/residents/workers/builders, production, syncResidents, popCount,
              validSite/placeStruct, the hand's grab/land rules. Works on a Ctx (the Sim).
  people.ts   who people are: age (`years`, `bornAgo`), names, love, children, mourning, graves, moving house (`fixPeople` for older saves)
  land.ts     how each tile feels about its god, and how that spreads and fades
  belief.ts   what people believe (`awe`, `harm`, `feeling`), prayer power (`powerCap`, `might`), and what the village asks for (`WANTS`)
  prayer.ts   the prayer banner: who comes when it is raised, where they kneel, how long, and their rest (`stepPrayer`, `stepVigil`, `bannerSays`)
  comfort.ts  the Well, the Spike, the Baths and the Pit: who feels them, who bathes, who is given to the Pit, and which a god has earned (`earned`, `running`)
  known.ts    the people you know: who they are (`S.known`), what you did for them, the news of their families, and a visit (`visited`)
  wishes.ts   one last wish: who asks and for what, what keeps or spoils it, and every word of it, the grave's too (`epitaphOfWish`)
  homes.ts    homes worked up from one size to the next by the people in them
  roads.ts    roads as lines: `smoothLine`, the net people walk by (`buildNet`, `byRoad`, `wayTo`)
  building.ts laying and lifting roads, placing homes, why not (`whyNot`), what a place would mean (`outlook`), carrying timber (`raise`), and the village building for itself (`stepElders`)
  save.ts     serialize/deserialize (localStorage hearthvale-v3; maps as base64), and the spare copies (`openSave`, `keepSave`, `lastGood`); maps are run-length packed (`~`) when that is shorter
  raise.ts    what bringing it up makes of its body: size, fat and brawn, what they change, and the word for it
  pet.ts      the god pet (prototype mkPet/startAct/finishAct/stepPet/teach/watchLearn): needs,
              habit-weighted action choice, species help/mischief, tricks, stages, leash, droppings,
              petCatch (trees dropped on it are snacks, gently dropped villagers are playmates)
  miracles.ts the eight miracles: cost, rest, pouring (`startPour`/`stepPour`/`endPour`), thrown (`burst`), and what is left standing or on its way (`stepMiracles`)
  nature.ts   how good or evil you are: a slow scale with inertia, the gifts it opens (`stepTier`), and how far the Hearth has changed (`bloom`)
  blessings.ts the older effects some miracles and the creature's tricks still use
  quests.ts   the quest chain (prototype's 13 + pen + tricks), stable ids, remapQuest() for older saves
  migrate.ts  migrateV2(): the prototype's 64² save set into a cleared basin at the planet's centre
  rival.ts    the Red tribe: spawnRival (far shore), beliefRate/stepRival (winning homes over, the
              Red elder levelling land, their festivals and shrine, unity), festivalImpress,
              rivalMood (tooltip advice), fixTribes (pre-tribe saves)
  temper.ts   what the Red tribe feels about you (`regard`, `feels`, `envious`), and why each of their homes believes (`win`, `lose`, `capOf`)
  raids.ts    their errands: raiders, guests with food, their elder's talks, and everything that stops a raider (`stepTrip`, `flee`, `feedRaiders`)
  way.ts      `findWay`: one search over the whole round world, round buildings, rocks and trees, along the dry side of a beach (`shore`), by raft where the sea is wide
  sim.ts      Sim class: tick() = the prototype's update(); commands useTool, build, grab,
              grabTree/Rock, drop, release/landed; events queue (drain() each frame)
src/render/   three.js only, and it reads sim state
  bend.ts     planet-curve vertex shader patch (`bent(material)`) and JS `bendDrop`
  materials.ts worldMat() = CSM hookup + bend, extendShader(), castsShadow() (bent depth material)
  quality.ts  tiers: low / medium (one shadow map) and high (CSM); auto-detected, ?q= overrides
  ground.ts   the maps every ground shader reads (heights, shore distance, paths and yards, seasons, snow cover) and the ground's GLSL
  turf.ts     the ground up close: painted blades and grit, drawn on a canvas at start; the terrain lays it twice at two sizes so it never tiles
  grass.ts    grass round the camera: tufts on a planet-fixed grid, placed and bent entirely in the vertex shader
  skycolour.ts the sky's colour as GLSL, shared by the dome, the sea's reflections and the haze on things past the planet's edge
  spread.ts   work done a little each frame (`Spread`)
  sky.ts      day/night: sun/moon key light, hemisphere fill, sky and fog colours, stars, shadows
  post.ts     full-screen passes: soft contact shading (AO), bloom, cloud shadows, night colour (none on low)
  water.ts    stylised sea: shore-distance texture (BFS from land, RepeatWrapping) → shallows, foam, sparkle
  foliage.ts  tree and bush models built from painted leaf cards on real boughs, boulders, flowers, sway, `snowy()`
  rocks.ts    chiselled, worn stone shapes
  flora.ts    lays out trees (near and far models), flowers, rocks; keeps trees off homes; only pines high up
  surfaces.ts the buildings' material: painted straw, timber, stone, daub, cloth… from surfaces.webp by each vertex's `surf`
  fire.ts     flame cards for the Hearth and fire pits
  sprites.ts  small painted sprites for particles and halos
  clouds.ts   drifting instanced clouds that cast shadows
  housemodels.ts loads the buildings (three levels of detail each) and what the game needs to know of them (smoke, fire, height)
  kit.ts, models.ts code-built odds and ends (primitives with per-face colours, crystals, the tribes' colours)
  buildings.ts instanced buildings (one draw call per model, tribe colour per instance), sites and scaffolds, homes rising
              course by course, level-up puffs, light pools, hearth fire and point light, shrine crystals, build ghost, smoke
  roads.ts    the map of roads the ground's shaders read, the paving's GLSL, and the chalk line of one being planned
  crops.ts    wheat that grows, ripens and bows in the wind, on tilled ridges; clump by clump it falls to a farmer's blade, lies a moment and is stubble
  goods.ts    the store's piles of logs and baskets by the Hearth (empty ones when there is nothing), sheaves left standing in the stubble, and armfuls in the hand or the air
  folk.ts     the villagers' bodies, looks, hats and tools; skinning on the graphics card from a texture of baked poses
  folk-rig.ts the villagers' skeleton: a pose is a list of plain numbers, `solve` turns it into bones (feet and hands reach for their targets)
  folk-clips.ts everything they do, written by hand as movement; folk-bake.ts keeps every clip in a texture for those further off;
              folk-live.ts works out those close by each frame: planted feet, one act flowing into the next, eyes before head, swinging cloth
  graves.ts   the burial ground
  lanterns.ts the paper lantern of a last wish: over whoever asks, off into the sky, torn, and on its crook at the grave
  casters.ts  draws into each shadow map only what can throw a shadow into its part of the view
  banner.ts, prayers.ts the prayer banner on its pole, and the prayers that rise into it
  faces.ts    what somebody's feelings look like (`dress`, `crowned`, `gait`), and a place's (`grace`, `flock`)
  grace.ts, doves.ts sunbeams and motes of light over land that loves you; white doves, or crows, over the Hearth
  villagers.ts who does what and where: picks each villager's clip, look and level of detail, blob shadows, pick()
  particles.ts pooled particles: lit (smoke, puffs, leaves, splashes) and glowing (sparks, hearts…)
  effects.ts  rain clouds and streaks, festival bunting and lanterns (ours, and the Red tribe's in their colours), fireflies, blessing radius cursor
  border.ts   land borders (daubs of paint along the 0 contour of each tribe's influenceField, B toggles) and the blessing ring,
              drawn by the ground and water shaders
  creature.ts one sculpted pet: skin, coat, eyes and lids, and the shaders for hair, fleece, feathers and skin
  creature-build.ts the clay under its coat: fat, thin, strong or soft, by moving the resting body's own points
  treads.ts   the flowers a kind creature leaves where it walks (a cruel one's soot goes to scars.ts)
  locks.ts    the pets' loose hair and feathers: ribbons the shader cuts into strands, or into one feather each
  creature-anim.ts the pets' poses and gaits, blended, with springs for ears, tail, comb and belly, and where they look;
              each of the nine has its own way of standing (`stance`) and walking (`GAIT`)
  creature-pose.ts what a pose is, and the helpers that shape movement (`keys`, `stroke`, `tremor`…)
  creature-tail.ts the monkey's tail: how it carries it for each thing it does, on springs (see *The monkey's tail*)
  creature-idle.ts the little things it does while it stands about: stretch, yawn, scratch, shake
  pet-props.ts what it holds: its meal, sticks, seeds, a watering can
  pets.ts     PetView: which creature, where, how big, what it is feeling; footprints, nature, thought bubble, pick()
  hand.ts     the god hand: sculpted, skinned, eight blended poses, a painted sun, leans with motion, casts a shadow
  torches.ts  the fire of the torches people carry, and two real lights for the two groups nearest the middle of the picture (none on low)
  miracle.ts  miracles as balls of light: held, thrown
  wonders.ts  what each miracle looks like when it pours, flies and lands, driven by the sim's `strike` events, `S.zones` and `S.strikes`
  scars.ts    a map of what miracles leave on the ground (soot, wet, glow, holy light) and the rings that run out over it, read by the ground, grass and water shaders
  bits.ts, ribbons.ts, dome.ts the wonders' particles, lightning and fiery tails, and the Shield
  stroke.ts   the line of light left by the finger while a blessing is drawn: reeled into the palm, or burnt out
  nap.ts      which way the grass lies where the hand has been over it
  whirl.ts    gathering: the wind round the hand (streaks, motes), things spiralling up, the heap they make in the palm
  leash.ts    the rope from hand or stake to the loop round the pet's neck (`PetView.tie`), lying over its body; swing.ts: what hangs from the hand lags and settles
  scale.ts    sim→world mapping: STEP per level, SEA_FLOOR, WATER_Y, surfaceY/standY
  camera-rig.ts orbit camera around a wrapped focus; zoom also tilts and strengthens the bend
  terrain-mesh.ts 8×8 chunks of 16×16 tiles, smooth-shaded, corner colours, painted in the shader, seasonal palettes
  renderer.ts owns the scene; routes sim events to terrain, water and flora; hover marker
src/physics/  physics.ts  Rapier world: 64 chunk heightfields on the torus, thrown bodies, buoyancy, settle
  throw.ts    throwVelocity() from the hand's trail; trimTrail()
  ballistic.ts simple arc used before Rapier's WASM loads (and in tests)
src/input/    controls.ts (Black & White 2's mouse, wheel, pinch, twist, keys, carry, drawing), picking.ts (the ground, and what stands on it),
              gesture.ts (which blessing a drawn stroke is, and the shapes' pictures for Help and the toolbar)
src/audio/    audio.ts  synthesised WebAudio sound effects and generative music (ported), Sound toggle
  (All sound off silences everything, the wind and fire too, and it rests while the game is in another tab.)
  ambient.ts the sound of the place: wind, surf, leaves, birds, crickets, the fire (synthesised)
  voices.ts villager voice clips and pet sounds: per-villager pitch (pets by stage), distance and pan, gaps, Voices toggle
  voice-lines.json the voices, events and lines (one table for the recording sheet and the game)
src/boot.ts     runs first: settles the planet's size (planet-size.ts), then loads main
src/worlds.ts   the shelf of worlds not being played (IndexedDB), what the menu shows of one (`cardOf`), names; prefs.ts: small settings in localStorage
src/ui/       menu.ts (the main menu and the menu in the game), settings.ts (what a setting is; the list itself is in main.ts), hud.ts (HUD, quest panel, toolbar, toasts, modals, win), icons.ts (drawn icons and pictures), styles.css,
              conscience.ts (Glim and Pocket, the two small voices), news.ts (lines waiting to be said; big news is never dropped), known.ts (the list of people you know, and the names over their heads), scale.ts (panels grow on big screens),
              reading.ts (what is read at a gravestone),
              doorstep.ts (the line a home's tooltip ends on, by how its people feel),
              petcard.ts (pet card + choose screen; portraits per species and stage from src/assets/ui)
src/rack/     the test rack: moves.ts (the list of movements), stand.ts, main.ts
src/main.ts   bootstrap, fixed-tick loop with speed ×1/2/4, event routing, window.__hv debug hook
scripts/smoke.mjs  Playwright smoke test
scripts/creatures/ sculpt.py (the clay kit), creatures.py (ape.py, ram.py, hen.py, chick.py, cock.py, muzzle.py, body.py, hair.py), hand.py, and the villagers: folk.py
              (human.py the base body, people.py ours, wardrobe.py + cloth.py clothes, tresses.py hair, gear.py + grip.py tools and hands, bake.py)
design/sheets/ the 2D character sheets the models are held to
scripts/buildings/ carpentry.py (the building kit), thatching.py (straw, daub, timber), homes.py, workplaces.py, hearthside.py (what comes up round the Hearth), comforts.py (the Well, the Spike, the Baths, the Pit), clay.py (the Red tribe's), parts.py (what they share), buildings.py, textures.py
legacy/       the 2D prototype (design reference; do not edit)
```

### Key decisions
- **The world is a torus.** It has N×N vertices and no border; tile (x,y) uses corners (x..x+1, y..y+1) wrapped. Always index through `idx()`. Measure distances with `wd()` / `tdist()`, never raw subtraction.
- **Two sizes of planet** (phase 29). New worlds are 256 wide (`BIG`); every world saved before stays 128 (`SMALL`, save field `n`), its land untouched. `?n=128` makes a small new one.
  - `N` and `CHUNKS` are live `let`s, set once by `boot.ts` before anything else loads. So code may use `N` freely, at module level and in shader text too, but the page must load again to change size:
    opening a world of the other size goes through the menu's errand, which carries `size`. Scripts read `hv.N`; tests use `ofSize(n, fn)`.
  - `worldgen.ts` has a recipe for each (`LITTLE`, `GREAT`): bigger lands, ranges, plains and woods, not more of the same. The small one gives the same worlds as before, seed for seed.
  - You go higher to see all of it (`rig.top`, zoom about 1.61; 1 is the whole of a small one). Tuning by zoom still means the same height on both; `rig.height` is 0..1 of the way up.
  - Far things are cheaper: a third, least tree model (`leastAt`), light ground far off. From high up, trees at the planet's edge draw in to the ground (`facing` in `grove`), or they fray its outline.
  - Every wide world has a wood near the first homes (`homeWood`, its own Rng): with plains this wide, one start in several was bare.
  - The Reds settle further off on a wide planet. Smoke section `sizes` swaps between both sizes, by shelf and by file.
- **Rendering on a torus.** The camera focus stays in [0,N). Each frame, every chunk (and later every entity) is drawn at its nearest image to the focus: `focus + wd(focus, pos)`. Zoom limits, fog and the bend keep the view radius under N/2, so nothing is ever seen twice.
- **Crossing the seam.** When the focus wraps, everything laid out round it jumps by N. Most things are placed afresh each frame, but whatever remembers where it was (the hand, the leash, what swings, the creature) must move over in
  `GameRenderer.shift`, which `CameraRig.shifted` calls, or it sweeps across the whole planet. Add to it when you add something that lags.
- **Dragging and zooming hold the curved land** (`curveHit`), never a flat plane: near the horizon a pixel is a very long way, so `PULL` and `ZOOM_SLIDE` cap it, and the land slips. `controls.updateHover()` runs whenever the view has moved, so a still pointer keeps its hand.
  `CameraRig.roofs` keeps the eye out of houses, looking ahead along its way (`AHEAD`): told only when it is there, it rises too late on a quick turn.
- **The bend is visual only.** `y -= k·r²` around the focus, in a shared GLSL patch on every world material: use `bent(new Material())`. The patch also bends `worldPosition`, so shadows line up. CPU code (picking, screen positions) must subtract `bendDrop(x,z)` to match. Bent meshes set `frustumCulled = false`, because unbent bounds would cull geometry that bends down into view.
- **Cascade is one-directional.** A two-way LIFO cascade is order-dependent: a stale vertex can pull a just-levelled one back down, and the 2D prototype had this latent bug. `cascade(S, q, touched, dir)` only raises (dir 1) or only lowers (dir -1). Mixed edits go through `setVertices`, which runs a raise pass and then a lower pass. A fuzz test guards this.
- **hAt / surfaceY interpolate on the render triangles**, split along (x,y)→(x+1,y+1), so things stand exactly on the drawn surface.
- **Sea level is height 0.** It renders at `SEA_FLOOR` below `WATER_Y`, so shores slope into the water as beaches. Picking hits the water surface over the sea.
- **Fixed tick.** The sim runs at 10 Hz (dt 0.1, the prototype's step, so its tuning numbers carry over). Each frame runs at most 8 ticks. Render interpolation of moving entities arrives with villagers in phase 3.
- **Sim → outside only through events** (`terrain`, `toast`, `sfx`). UI and render never mutate the sim except through its command methods (`useTool`, …).
- **Colours.** Flat tiles get a lighter "meadow" tone, which shows where homes and fields can go. Height bands follow the prototype's `pal()` thresholds, with one palette per season. Trees use the prototype's LEAF/PINE colours (rare pink blossom in spring, snow in winter).
- **The look (phases 18 and 19, towards Black & White / Populous: The Beginning, with original art).**
  - **Ground** (`ground.ts`): the terrain mesh, the grass and the paths all read the same maps, so they always agree on colour and height.
    Grass, dry grass, meadow, rock, sand, dirt and snow blend by height, slope and noise; paths link homes and buildings. Every noise layer is
    periodic in N, so the wrap seam never shows. Snow lies above about world y 3.7 all year (`snowy()` does the same for trees and rocks).
  - **Trees:** crowns are clumps of leaf cards with a small dark heart, each on its own bough. In winter broadleaf cards swap to a bare, snowy
    twig texture (`setBare`). `alphaToCoverage` needs multisampling: the low tier turns it off (`renderer.ts`), or leaves punch holes in the canvas.
  - **Haze:** things that stick up past the planet's edge fade to the sky behind them (the fog patch in `snowy()`), not to the paler fog colour.
  - **Light:** Neutral tone mapping (`?tm=none|aces|agx|neutral`, `?ex=` to compare), a warm sun, cool shadows; at night colours drain and the fires lead (firelit grass is held to amber in `post.ts`, or orange light on green comes out lime).
  - **Land** (phases 22 and 26): over half of all land is dead level plain, in one or two broad steps, with hills kept to their own places; a median pass in `worldgen.ts` keeps them broad and calm, `shelve()` in `scale.ts` lets beaches slope gently and `wander()` keeps the shore off the grid;
    high ground is bare stone with snow on top. Paths go round trees and rocks. `borderstones.ts` lays the row of small stones along each tribe's land, some rubbed with its dye.
  - **Groves:** worldgen gathers trees into woods and clearings, pines on high ground and flowers in drifts (its own Rng, so terrain seeds are unchanged).
    What stands on a tile is `treeKind()` (`render/flora.ts`): pines high up, small trees by the sea where a bush would hang over the bank.
    Bushes lean with the slope, and flowers keep off the sand (`GroundMaps.sandy`).
  - **Shader hooks:** `bent()` replaces `project_vertex`, so later patches that need `mvPosition` hook onto `logdepthbuf_vertex`.
  - **Interface:** a dyed-cloth panel look (deep blue, stitched edge, gold for what's active), round tool buttons, menu pictures from the game's models.
- **Sculpted models** (phase 20; all original designs by Claude). `scripts/creatures/sculpt.py` is a small signed-distance-field clay kit:
  soft shapes that melt together, each tied to a bone. One field gives the skin (marching cubes, simplified, pulled back onto the
  field), exact normals, bone weights, ambient occlusion and paint. `pack()` writes the `.bin` that `creature.ts` `unpack()` reads.
  - **Pets** walk upright with hands, like a god's giant creature. Nine models, each about 48k triangles of skin plus 2,000 to 8,700 loose
    locks of hair or feathers. `ape.py`, `ram.py` and `hen.py` hold the three kinds (`chick.py` and `cock.py` borrow the hen's beak, feet and `Plumes`), `muzzle.py` the sheep's mouth, `body.py` what they share, `hair.py` grows the locks.
    `S.focus` spends more triangles where it matters (face, hands); overlapping `focus` spheres shred thin parts, and walls thinner than about 0.0055 break into holes.
    - **Laid open, then closed.** The skin is made with the arms held out (`S.lift`) and the mouth open (`S.drop_jaw`), so arms never fuse to
      the flanks nor lips to teeth; `S.rest` brings them back. Whatever hangs from the jaw is `on_jaw()`; the lips' corners are a `seam`.
    - **Locks** (`src/render/locks.ts`): each is one curve that rises from the coat, falls under its own weight and is pushed clear of the body.
      The game draws it as a ribbon and the shader cuts it into strands (fine up close, few from afar) or into one feather with a shaft.
      Fewer are drawn from afar, each broader (`dress()`), and `lockDetail` draws every row of a ribbon, every second or every fourth. Under them lies a short coat of
      shells (up to 30 layers on high, 12 on medium, none on low). Keep hair out of the mouth: mask by `P.within(S, 'hollow')` and by the normal.
    - **Muscle shows through the coat**: `relief()` in `creatures.py` lightens the swell and darkens the hollow.
    - **Skin** has its relief worked out per pixel (`crShape`): folds, knuckles, horn rings, scales, lips. Teeth are one smooth wall round the
      gum, parted in the shader (`rig.teeth`, `uTeeth`), because cut into the mesh they come out ragged.
    - **Faces act**: brows, eyelids in the face's own skin, cheeks that lift, mouth corners (`grin` bones), `smile`, `squint`, `chew` in a `Pose`.
      Shut eyes sink a little along the way they face, so they don't bulge. Lips stay together when it has nothing to say.
    - **Bodies act**: a dance for each kind (`DANCE`), weight in the walk (`GAIT`: heels first, hips that drop), the old ape leans on its
      `knuckles`, sheep and apes sleep on folded arms, birds roost. Combs and wattles swing on springs.
    - `made` per vertex is shade, coat length and kind (`Paint.KIND`). Kind is a *flat* varying: blending two kinds passes through a third.
    - Coats use `alphaToCoverage`. `uiart` turns it off for the portraits, or they come out see-through.
    - Always check `--act trick,mischief,sleep,joy --view front,mug` after a change: raised arms, the open mouth and shut eyes are where faults show.
      Build several pets with one command; two running at once overwrite each other's `rig.json`.
    - **From a drawing** (phase 22). Each model is held to a 2D character sheet with rotations (`design/sheets/`, compare with `npm run turnaround`).
      Done: all nine creatures, the five villagers (always drawn clothed), and every building of both tribes. Drawn, not modelled: the soldier, the Red man and woman.
      The chick's, cockerel's and old ram's sheets and all the people's were drawn by FLUX.2 klein 4B (Apache-2.0, runs on a CPU): first one front view from words alone, then the turnaround with that picture as its *only* reference
      (a second reference for the layout gets copied into the side views).
      - The old ram's beard has two bones of its own (`beard`, `beard1`) on the head, not the jaw, so it hangs and swings, and `trim` in rig.json thins the coloured edge of round feathers.
      - A fleece (`curl` in rig.json) is drawn by the shader as wound curls. Hair of 0.24 and more counts as wool, so keep short fur under 0.22; wool shortens towards face and horns.
        The underside of the chin is face, not fleece: wool there sinks into the skin and shows as dark patches.
      - `S.crane` holds the head up off the chest while the skin is laid, so the throat is whole; `S.zip` gives the lips weights from the
        seam itself, so a mouth truly shuts; `settle()` smooths its corners; `nod()` scatters locks with the head back, so fur grows under the chin.
      - `hair.within` keeps a lock's colour to its own patch; `clump` and `root` (rig.json) set how locks gather and how dark they are at the root.
    - **The monkey's tail** (the user: "Add a tail to monkey otherwise its an ape"). Fourteen joints (`TAIL` in `ape.py`), drawn into the three sheets first. `tailOf` (`creature-tail.ts`) says how it wants to lie
      for each act; springs take it there, so it trails and swings, lies on the ground, and turns aside from house walls (`walls`). Standing or walking, it carries it on the side it is watched from (`Mood.eye`, `choose`), because straight behind nobody sees it from the front.
      The old `tail0..4` angles in the poses move only the birds' and lambs' tails.
      A tail (or anything else) is added to a drawn sheet by sketching a plain tube over each view and asking the picture maker to finish it: asked in words alone, it leaves it out of the front and back views.
    - **Movement** (phase 22): the user said some looked "like yoga poses". Nothing is held: a stretch creeps on and trembles, the two sides are never alike,
      and each part sets off after the one before. Look at `racklook` sheets after any change, babies too.
  - **The hand** (`hand.py`): each joint has two bones, one that turns fully and one that turns half as far and swells, so a bent finger
    keeps its bulk. Creases, veins and prints are a relief map (`hand.webp`) projected on the back and palm. A light copy casts the shadow.
    The arm fades just past the bracelet (`CUFF`; the model's own forearm is longer); its far end is drawn on its own without depth, or the soft shading would darken the sky behind it.
  - **Villagers** (`folk.py`): man, woman, two elders and a child, shaped from MakeHuman's free (CC0) body, stockier and bigger-headed so they read from afar.
    Real faces that move, hair in locks, clothes dropped on by a cloth simulation (cached; about a minute each), five trades; pale so each brings their own colours.
    - Every finger has bones (15 a hand) and closes round its tool by touch (`grip.py`); `folk-hands.test.ts` checks tools sit in the palm.
    - **After their drawings** (`design/sheets/{man,woman,elder,granny,child}.webp`): the man's hide and strap, the woman's plait and wrap, the grandfather's cloak, the grandmother's bun, cowl
      and flowered apron, the child's headband and toy. Those over-garments are the `wrap`, worn by most and by nearly all in winter, so a crowd is not all alike.
    - A change to `people.py`, `cloth.py` or the class `Fit` drapes every garment afresh (`wardrobe.py`, 8 minutes); `folk.py [names] --quick` builds with small pictures in half a minute. Build without `--quick` before committing.
    - Faces are shaded as if they wore nothing (`bare` in `folk.py`), or a cowl or a smile's own folds leave them looking dirty. A bun is one solid twist (`wound`), not ribbons, which show their corners.
    - Four levels of detail; look at each (`--level 1`, `2`) while they walk. What lies over other cloth needs lifting off it more the further away it is (`clear`), and the skirt draws back under an apron (`tuck`),
      or the cloth beneath shows through in big dark holes. In `folklook` always give a body its clothes (letter a or b).
  - **Buildings** (`scripts/buildings/`): built like carpentry, straw by straw. Vertices carry a painted material (`surf`), baked shade and a
    tribe mask. Three levels of detail each.
  - A model that hasn't arrived yet draws nothing and appears when it loads. Everything is precached for offline play (about 37 MB).
- **Materials.** Always create world materials through `worldMat()`. CSM's `setupMaterial` replaces `onBeforeCompile`, so the order is CSM, then bend, then any `extendShader` patches. Shadow casters use `castsShadow(mesh)`, which sets the bent depth material; without it, shadows slide off away from the focus.
- **Broken pixels.** A power or root of something below nothing, or the direction of nothing, is "not a number" on a real graphics card, and the glow turns each into a white spark that
  clings to a face. Software GL hides it, so nothing here shows it: the user's first recording did. The cause was vertex colours, which dip below nothing at a triangle's edge under multisampling
  (`color_fragment` in `bend.ts` now stops them at 0). Write `pow(max(x, 0.0), …)`; `scripts/strict.mjs` makes such sums come out infinite and counts them, and `post.ts` drops any that slip through (`sound()`).
- **Shadows.** The high tier uses three's CSM (three cascades, fade on, `maxFar` follows zoom). Medium and low use one directional shadow map centred on the focus and snapped to its texel grid. The terrain receives shadows but doesn't cast them: casting would add 64 draw calls per shadow pass, and the facets already show relief. r187 removed `PCFSoftShadowMap`, so use `PCFShadowMap`.
- **Nothing pops, nothing stutters** (the user: "there are microstutters, and trees pop in and out strangely").
  - `render/flora.ts` keeps one `Patch` a chunk, re-grown only when something on it changes (`markDirty(tiles)`; a new season's colours go round two chunks a frame),
    and `Rows` uploads only the part of an instance buffer in use. Instances use their chunk's nearest image, as the terrain does.
  - A tree changes model leaf by leaf by true distance from the eye (`grove()` in `foliage.ts`, the `card` attribute), so near and far lists overlap by a band and both must look alike: match a new near model with a far one as full.
  - A tree makes way for the camera only if it really covers the middle of the picture, and goes from the top down.
  - Trees sink away in the last of the haze (`hazeAt` in `foliage.ts`, the bend included), so none stands on the planet's edge as a pale cut-out.
  - Slow work (shore distance, worn paths, borders) is a generator given a little time each frame (`spread.ts`). `stage.mjs` stops the clock, so there it all runs at once.
  - `GameRenderer.warm()` draws everything once behind the loading screen, hidden things included, so no shader is built in mid-game. A new material must exist by then; a new creature goes through `prepare`,
    and `shadowStub()` stands in for its shadow. Copies that will have colours need them from the start (`coloured()`), or the first farm or harvest builds a shader. Every smoke page checks this as it closes (`lateOnes`).
- **Hashes are unsigned.** `hash2` returns a uint32, so always shift it with `>>>`, never `>>`. A signed shift makes negative indices into palette arrays.
- **Day/night timing** follows the prototype: night before 0.2 and after 0.81 (`nightF`). The sun rises at 0.245 and sets at 0.765, and its light fades to zero at the horizon, so the swap to the moon is invisible.
- **What you see in the sky** (phase 24, `sky.ts` and `SKY_GLSL`). The key light and the bodies you see are separate: light never comes from below 17° (`LIGHT_LOW`),
  so shadows stay sane, while the sun goes right down past the planet's edge. The edge sits about 7° below level, so the sun is gone at about 0.79. The moon rides low
  (5.5° at most, up out of the sea at dusk), because from above a village only the bottom of the sky shows; its month is 8 nights (`MONTH`). Stars are points placed by the dome's own GLSL (`skyCloud`), pushed to
  the far plane, thinned by haze, cloud and moon, and only come out once the sunset glow has gone (`gone`). three's `smoothstep(x, min, max)` returns 0 or 1 when min > max, unlike GLSL: use `sink()`.
  - From high up the planet floats over a sea of cloud (`skyBed`), and at dusk the sky has a gold side and a violet side (`skyRim`). `sky.ts` works the same colour out for the way
    the camera faces (`uHaze`, the fog). Trees fade to the sky behind them, or to the hazy ground when you look down on them. Fireflies fade as you rise.
  - The land is drawn once round the planet, and its rim can lie past the last tile: beyond 56 tiles the water is always open sea (`wPast`), or there are holes in the edge.
  Views for checking: `node scripts/skysteps.mjs` holds the clock at any moment of dusk, dawn or the month; `npm run look -- sunset sundown afterglow moonrise fullmoon stars fardusk farnight`.
- **Entity references are ids.** `Vill.job` and `Vill.home` hold ids, which keeps saves plain. The tile→building map (`bmap`) and the crop set are derived in the Sim, not saved.
- **Fields and hunger** (phase 30, `fields.ts`, `hunger.ts`, `BALANCE.farm` and `hunger`; design in the project's `plan/brief/food.md`). The user: "Grainfields grow naturally and can be affected by miracles and shoot up instantly".
  - Every tile of wheat grows on its own (`S.grown`, 0 to 1), by season, faster where it is hoed, wet or fertilised. Only a farmer (or the hand) makes it food: cut a tile (`reap` seconds, working forward into it), and with `load` sheaves
    walk them to the store, or to the farm when the store is more than `haul` tiles off. Water and Verdant make it race up to gold (`S.ripe` is when a tile began shooting up).
  - **Births** go by the store: full speed at `plenty`, slower below, none at nothing. Unless hardly any children are left (`few`, `young`): so a hungry village waits, but never dies out. Newcomers stay away too. Nobody ever starves.
  - **You see it with every panel hidden.** The hungry take up empty baskets, always the same people first; a few wait round the empty pile, the rest at their own doors, and they hold them out to your hand. Three poses: `beg`, `hungry`, `spent` (kneeling).
    Every villager's face has a smile built in, so a sad one needs `face(-1, …, 1, …)`. A gift to one house feeds that house for a while (`Home.fed`).
  - Hunger that slows people down, and feasts from a full store, wait for the user's tick (idea `food`).
- **Prayer as a choice** (phase 31, `prayer.ts`, `BALANCE.prayer`; design in the project's `plan/brief/prayer.md`). Miracles used to be paid for by a bar that filled itself.
  - By day only the first `trickle` (55) believers give power by themselves; priests as before. The rest has to be prayed for: the banner by the Hearth has three heights (`S.call` 0 to 2, `sim.callToPrayer`), and calls
    none, a quarter or half (`shares`) of those who can come. Whoever prays (`Vill.vigil`) does no work. They tire after `tire` seconds and rest up to `rest` (`Vill.tired`), so half way lasts all day and the top is a push.
  - Never called: children, mothers with babies, priests, soldiers, the grieving, the dying. The hungry come last. A festival and the night both come first. Where the village decides for itself (`hands` = them), the elders pull it.
  - **Seen** (`render/banner.ts`, `render/prayers.ts`): each prayer rises as a light into the carved sun at the top of the banner, which glows; red embers and a singed hem where they pray in dread; a tall column of light from high up.
    The cloth swings round so it is never seen edge on. Clips `vigil`, `vigilB`, `bow`, `bowB`. The model is `scripts/buildings/banner.py`, after sheet 36.
  - Anything that moves people about must leave those with `vigil` alone: `syncResidents` used to take whoever knelt near a door indoors.
  - Robots (13 days, three worlds): the bar stood full 45 to 49% of the time before, now under 5%; about one villager in seven fewer by day 13 when the banner is used well (`PRAY=use npm run balance`).
- **The goal is 1000 villagers** (the prototype's 500 ×2 for four times the land). The balance probe reaches about 650 to 1,300 by day 17 with fields to work, and stays between 70 and 125 with none.
- **People** (phase 22, after Black & White 2; `people.ts`). Everyone is a real person (`Vill`) all the time, indoors (`in`) or out; `Home.pop` is only a count.
  - Childhood is short (`BALANCE.year`, 15 s a year to 16), grown life long (`grownYear`, 30 s): about thirty minutes in all. The first six have fixed ages (`FOUNDERS`).
  - They fall in love, marry and have children when their home has room. The hand can make a match by putting two together. A Nursery helps births and minds children.
  - The very old walk to the burial ground, the family comes to say goodbye, and a grave stays (`mostGraves` 48). `RULES.death = false` makes them
    begin again as a baby instead. Miracles that lengthen life are planned, but the user said not yet.
  - **Belief** (`belief.ts`): everyone believes a certain amount. Wonders, gifts and prayer raise it, repeats less and less, and it fades. All of it together
    sets how fast prayer power gathers, how much can be held and how mighty miracles are. The village asks for what it lacks (`WANTS`, flags in the HUD).
- **Homes grow in seven steps** (`BN`: tiny tent for one, tepee, small hut, medium hut, large house, longhouse, great lodge). The land sets how far a home could go
  (`Home.land`, `BTH`), its people have to want the room (`homeNeeds`) and work it up (`homeWork`), carrying the timber themselves.
- **Big villages: the work of a second is shared out.** Each job done once a second has a step of its own (`turn(k)` in `sim.tick`); a new one takes a number of its own too, or they pile up
  and one step in eleven catches. `land.ts` adds up feelings from ready-made brushes. `shadeWhere()` leaves a mesh out of every shadow map none of its copies' shadows fall in: give it to anything that `castsShadow`.
- **Big villages.** `casters.ts` culls shadow casters per shadow map, far homes and people drop detail, only `festFire` people dance at the Hearth
  and visits thin out over `visitFull`, so nearly 2,000 people still draw and step quickly.
- **Safe worlds.** `openSave` tries a world for a moment before trusting it. An older version's save is kept before it's changed, two good copies
  are kept by turns, and a save that won't start brings up a card offering the last good one. Smoke section `rescue`.
- **Building by hand** (phase 26, after Black & White 2). `State.hands` says who builds: `you`, `both` (you choose workplaces and roads, they also put up homes) or `them` (`stepElders` does it all).
  - **Roads** (`S.roads`, unwrapped points as numbers). `sim.net` is derived. People walk 1.45 times as fast on one (`moveTo` asks `byRoad`), doors turn to it (`facing`), and a home within `FRONT` counts 4 more fields.
    A route always aims forward along the road (`byRoad`), at any slant, or walkers dither on it for ever; distances there are compared with a small margin because they are stored rounded.
    `ROAD.room` is the gap between a wall and a road everywhere, so a road that may be laid never shrinks a home. Trees and boulders keep off (`ROAD.verge`); the sea takes a road (`drown`).
  - **Sites** wait for wood: `Struct.got` is what has been brought (missing = all of it, as in older saves). Neighbours with nothing to do help (`Vill.help`, `load`). The logs you see at a site are the ones really there (`goods.ts`).
  - **Workplaces keep going** (`workplaces.test.ts`). Foresters go `FOREST` tiles from their camp and plant on level ground too (`mayPlant`: off roads, fields and doorsteps), one for each felled when the wood is thin. Fishers stand on the bank.
  - **A family moves together.** Put someone on another home and all who live with them follow, or nobody goes and a line says why (`settleIn` in `people.ts`).
  - **Limits.** You build within 4 tiles of your border, never on Red land, with at most 8 plots standing empty. `whyNot` gives the reason in words, for the ghost, the toast and `sim.build` alike.
  - **Looks.** Paving is worked out per pixel from `uRoad`: whole flagstones of all sizes, mossy where loved, black with embers where feared, swept in winter. `uLay` and `uFray` lay the newest road stone by stone.
    The ghost shows the tent, and faintly the house it could become; a farm's ghost shows its fields.
  - Old saves get no roads by themselves in `you` and `both`.
- **Cards hold the game.** While Welcome, Help or the choice of creature is up the game waits and the keys belong to the card (`mindCards()` in main); Esc and H close Help. Nothing may cover the quest: smoke section `cards` checks it at several screen sizes.
  Home, or a click on the villagers, flies back to the Hearth. If the browser has no room to save, a warning stays up with a button to save to a file (`ui.unsaved`).
- **The main menu** (`ui/menu.ts`, `worlds.ts`, and the block above `resize()` in main). The game opens on a stitched banner over the player's own village; Esc, or the round Menu button, opens the same banner in the game, which waits.
  - What plays behind the title is a *copy*. The world itself lies in `stash` as text, and while there is a stash nothing is saved. `leaveTitle()` puts the real one back, to the second. It is always golden hour there (`titleShot`), and the creature stands to the front.
  - **A world is never lost.** The one being played stays in localStorage `hearthvale-v3` as before; all others are on the shelf. Beginning or opening another first shelves the current one, reads it back and compares it letter for letter (`putAway`),
    then reloads the page with an errand in sessionStorage (`hearthvale-go`). If any step fails, nothing has changed, and the menu says so. An older day never replaces a newer one on the shelf: both are kept.
    A second tab takes the world over: the first stops saving and says so (`elsewhere`). Every world has an id (`State.wid`) and may have a name. Any world can be saved to a `.hearthvale` file and opened again as a world of its own.
  - **Settings** are a list of `Setting`s in main.ts (group, name, choices or a slide, get, set): add an entry and it shows.
  - Esc puts away a tool or what's in the hand first, and only then opens the menu.
    A setting that belongs to the world rather than the player (`hands`, who builds) is written into `stash` too when it's changed on the title, since what plays there is a copy.
- **Villagers render cheaply.** One instanced mesh per body and level of detail, skinned in the vertex shader. Only villagers within the view
  radius are drawn, nearest first, up to 900 (500 on low); near ones cast real shadows, the rest get blobs. Positions interpolate between
  ticks (`px`/`py` → `x`/`y`, wrap-aware).
- **Village life** (phase 20, sim side in `village.ts`): people walk round buildings (`HOME_GIRTH`), boulders and trunks, visit the Hearth, chat in pairs, go home at
  dusk and gather at festivals. They look up at the hand and make way for the pet.
- **Buildings** (phase 13: the user asked for buildings "like Populous: The Beginning"). These are *original* designs with that chunky, hand-built tribal feel, not copies of that game's art.
  - **Models**, each held to its drawing (`design/sheets/`): thick shaggy thatch, smooth daub with bold blue zigzags, dark round posts tied with rope. The great lodge is one tall roof in tiers,
    in a compound. The Red tribe's are flat-roofed clay in sand and ochre, so nobody mistakes one for the other.
    - **Look from low down.** Under a roof you must never see sky: `closed()` (`thatching.py`) carries every wall up to the straw, and all thatch has an underside. Look down into the open-fronted ones (the pen, the Hearth) as well.
    - A Hearth or Shrine faces where a player first looks from (`wayOf` in `village.ts`), and those who come to sit or pray keep to that side.
    - Each work building has its own lamps after dark. Straw throws its shadow from both faces (`casters.ts`), or thin roofs let the sun through.
    - Festival bunting hangs along the edge of the real roof (`eavesOf` in `housemodels.ts`), so a new roof needs nothing done.
  - **Tribe colours in one draw call.** Cloth, painted bands and flags carry a per-vertex mask; the instance colour only applies there: blue for
    ours, red for theirs, blending with belief.
  - **Construction in stages.** Pegs, rope and materials from 0%, a scaffold, then the building itself: posts and walls, the bare roof poles (`raft*`), and straw from the eaves up.
    Far off, the poles are left out: they cost a draw call and can't be seen.
  - **Homes.** A new home rises from its frame over 1.4 s of *real* time (render dt is capped per frame, so slow frames would stall it). Growing a level throws a puff of dust.
  - **Bigger buildings (phase 14).** Work buildings placed from now on cover 2×2 tiles. `Struct.sz` is 2; older saves' buildings have no `sz` and stay 1×1 (`sizeOf`), so updating never breaks a village.
    - `footprint`/`footprintAt` give the tiles, all in `bmap`. `centreX/Y` give the middle.
    - `footingOk`: every tile flat at one height. A fishing hut needs dry tiles with water in the ring just outside.
    - `validSite` also wants no trees, rocks or crops on the footprint, and no building in the ring round it.
    - Recheck uses `structOk`. Farms are ringed by 12 crop tiles.
    - `nearStruct` measures from the building's edge, so a drop anywhere on it gives the job. Influence radius +0.5.
    - Workers, builders, fishers and the pet aim at the centre. Builders only build their own tribe's sites (this fixes our builders wandering off to the Red shrine).
    - The build preview anchors the footprint so its centre is the vertex nearest the pointer (`buildAnchor` in main).
    - Rendering: a 2×2 building is drawn at its centre, ×1.55. The great lodge gets a compound (palisade of pointed stakes, carved gate with a banner, fire pit and drying rack; a plain ring when far away). A great lodge always has its 5×5 to itself, so the yard never overlaps anything.
  - **LOD.** Close, middle and far models by distance from the camera. Empty instanced meshes are hidden, since they would still cost a draw call.
- **The mouse is Black & White 2's** (its manual: https://archive.org/stream/manual_BLACK_AND_WHITE_2/BLACK_AND_WHITE_2_djvu.txt). A right click never does anything to the world. Smoke section `buttons` tries every button on everything and checks no land height changes.
  - Left is the hand or the tool: click picks up and keeps, click puts down, click as it swings throws, press-pull-release carries, hold gathers or pours; on open ground it lays the hand down, on a home or the Hearth a click knocks; stroke the creature gently, swing swiftly to slap.
  - Right-drag moves the land, a double right-click flies there. Middle-drag turns and tilts. Hold G to draw. Keys: 1 Hand, 2 Build, 3 Totem, 4 Water, 5 Festival, 6 to 8 the gifts; Esc and Backspace empty the hand or go back to it.
  - Presses are timed by the event's own clock (`stamp`), so a slow frame can't turn a click into a hold.
- **Reshaping is off** (`RULES.shaping` in `balance.ts`): `inPlay(id)` in `defs.ts` keeps its tools, blessings, drawn shapes and creature tricks out of the bar, Help and quests. Older saves keep their land exactly.
- **What you point at is what you get** (the user: "Its hard to select things with it like trying to collect trees the model goes over it and doesnt work?").
  An empty hand (`TIPS` in `hand.ts`) has its fingertips on the pointer, at the depth of the thing (`reachTo.front`), a finger's breadth short of it. Over something it can take it makes a slight pinch
  (`reach`; the user: "maybe change the hand animation to a slight pinch"), with the pointer in the gap between finger and thumb. `aim()` in main works it out every frame, never on the tooltip's slower beat.
  - **Near enough is good enough** (the user: "Its not just trees its all objects, id increase the pick radioua"). A click takes whatever is within `NEARBY` (a twentieth of the view's height, 40 px on an 800 px screen)
    of the pointer: people, piles, trees, rocks, wheat. What is under the pointer always beats what is beside it (`better`, `pickThing`), and over a building only what is truly under it counts.
    `meets` must keep its distance from going below nothing: dead on the middle of a thing the sum came out as "not a number", and the click missed.
  - What it would take lights up: `glows()` in `materials.ts` compares each instance's place with `uAim` (wheat by the `patch`, the store's goods by the `heap`). A new kind of thing that can be picked up needs it on its material.
  - With a tree or rock in the hand, only trees and rocks are looked for (people among them don't get in the way), and a click on another adds it (`takeMore`); a click on anything else puts down, and one while the pointer is faster than `SWING` throws. (So in a wood, putting down or pouring needs open ground under the pointer.)
  - Trees thinned out of the camera's way can't be picked (`thinned`, the same sum as the shader's `grove`: change both). Their boughs draw in to the trunk (`lopped`), so what is left is a stump, not a bare star.
  - `node scripts/picklook.mjs [--zoom 0.06,0.15]` measures how far the drawn hand is from the pointer, and how often aiming with it takes the right thing. Smoke section `gather` checks it too.
- **The hand** picks what is *drawn* under the pointer: the pointer's ray against whole people, trees and rocks (`meets`, `tilesUnder` in `picking.ts`, `pickThing` in main), or passing near them. A building under the pointer beats a near miss, and hides what's behind it.
  It reaches as far off as the thing is (`reachFor`, `under()`), since the ground behind a tree on a ridge can be a long way past it. Held things hang from its grip point.
  - Pose by context: open when idle, reach when over something grabbable, point for the building and land tools, grip (lowered, fist) while you
    pan the world, hold while carrying goods or leading the pet, cup under a blessing, stroke and slap on the pet. Villagers are pinched and hang
    below the fingertips (`pinch`); trees stand in the fist like a torch (`club`). On the pet, the palm goes where you point (`handTouch`), and to
    the crown of its head rather than over its face.
  - **Its size is Black & White 2's** (the user: "same size as black and white 2 in close and large range"), measured from eleven of that game's screenshots, fingertip to wrist:
    about a seventh of the screen's height close to, a tenth over a street, 7 to 9% from high up. `handSize` in `scale.ts`, with a test. It ends just past the bracelet (`CUFF`), closed by a warm glow, not in a long forearm.
    The OS cursor is hidden over the world.
  - **It never sinks into anything** (`clearOf` in `hand.ts`, `under`/`roof` in `renderer.ts`): it feels the land, the roofs and the creature below it, forearm included, and comes up towards the eye, so it stays over what it points at.
    `hover()` sets its resting height: towards the eye for an empty hand, straight up for a laden one or from low down.
    Pointing at a building, an empty hand goes to the very spot, wall or roof (`roof()` gives the spot and how high the building is); a laden one goes above it.
    A laden hand goes straight up instead. On the creature its arm comes in from the side, clear of the face. Judge it over land with `playlook hand` (positive "under by" is buried), never only in mid-air with `handlook`.
  - **Things you do with it** (phase 20, as in Black & White 2): pull up trees and rocks (a tug, then roots and clods), scoop food and wood from the
    store's piles, hold a blessing as a ball of light and pour it (hold the button) or throw it, stroke the pet gently, swing swiftly to slap it.
    What you carry swings on its weight (`swing.ts`).
  - **Drawing blessings** (phase 23): hold G and draw. Water is a zigzag or a spiral, Festival a star, a loop is Heal or Fire, a W Shield or Lightning, a peak Verdant or Meteor (which of the two depends on the god; Level a square, when shaping is on).
    - `gesture.ts` compares the stroke, evened out and turned level, with every way of drawing each shape (the "$1" method) and with lookalikes that mean nothing.
      `GESTURE` holds the thresholds; its test draws 200 wobbly copies of each shape and 300 scribbles. A very wobbly circle can still pass for Level.
    - It costs what the key costs. The blessing goes into the hand to pour or throw, and the hand is empty again afterwards (`drawn` in main). A miss is free.
    - While drawing, the `write` pose puts the fingertip exactly on the line, and `uClear` holds the hand in front of the hillside in depth alone.
  - **Gathering** (phase 23, after Black & White 2's own hand): a press on a tree, rock, patch of wheat or store pile takes one; holding it (190 ms) draws in
    everything of that kind from a circle round the hand, nearest first, and sweeping reaches more.
    - Radius, speed and armful all grow with `handPower(S)`, the square root of how much your people believe in you (`BALANCE.gather`, `mightFull`).
    - With the mouse the load stays in the hand (`isLoad`). Click puts it all down, holding still pours it, a click or flick as it swings throws it scattered,
      and Esc, Backspace, another tool or shaking the hand puts it down gently. On touch, lifting the finger drops it.
    - Trees and rocks are kept one by one (`Held.more`, each with the tile it came from, so a save puts it back); landed ones take the nearest free tile (`freeTile`).
      Trees that land in the sea or by the Hearth become wood, as before. Wheat is a sheaf a tile, worth `grainFood`, and only ripe tiles can be taken.
    - What the hand takes keeps its colours: `crownColour`/`rockColour` by the tile it came from (`at`), and loose leaves turn with the season (`turnLeaves`).
    - Snow on trees and rocks belongs to the ground beneath them, or a tree thrown over a green valley would turn white in the air.
  - **People by the handful:** holding still (`CROWD_AFTER`, 430 ms) on a villager draws others in; a quick drag is still one person. `Load` with `more` is a crowd (`isLoad`).
    They stand in the palm at `hand.seat(i, n)`, smaller than life, and the hand swells (`grown`) when it is close in. A crowd reports as one (`lot`): one toast, one fright, no matches made.
  - **Hand down** (a press on open ground, or Shift over anything): main passes the palm's real path to `sim.hand.palm`; `stepPalm`/`underPalm` herd below `tumble` tiles a second and bowl over above it, at most `most` a sweep.
    Lying still, people step out from under it, and from under the forearm (`arm`). Over a building it makes a fist and waits (`poised`); click knocks (`BEATS`, `knocking()`, then `sim.knock`), the house shudders (`jolt`) and the family comes out one after another (`comeOut`). Bowled-over people fly through physics (`launch`, `by: 'palm'`).
  - **Reach:** `beyond` is how far past our land the hand is, `stepGrip` how fast the hold wears off; `uGrip` runs the painted sun down and turns the hand to glass. Off in the sandbox.
  - **A thrown miracle is paid for as it leaves the hand** (`sim.hurl`, then `sim.burst` where it lands), and at most three are in the air.
  - **Camera:** drags with momentum, zooms to the pointer, and comes right down to the pet's nose.
  - **Taking hold of the prayer banner** (`input/pull.ts`, mode `haul` in `controls.ts`, `seize`/`haul`/`letHaul` in main). Press on the cloth or pole and pull: the hand holds the hem's corner (pose `tug`), the cloth goes with it
    and settles at the nearest of its three heights; a flick runs it on to the next, a click goes up a step and from the top down again, Esc puts it back. Whether a building hides it is asked of the models themselves (`GameRenderer.screened`), so whatever cloth you see you can take.
    `handcheck -- --only banner` pulls it from sixteen places.
- **A god with a nature** (phase 20). `S.nature` runs −1 (mischievous) to 1 (kind). Gifts, blessings and strokes raise it; throws, slaps and scaring
  people lower it (`nudgeNature`, `BALANCE.nature*`). It changes the hand (gold and glowing, or dark with ember cracks), the colour
  of the light (`post.ts`) and how villagers greet the hand (cheering, or cowering). The pet's own habits colour its coat. A kind god impresses the Red tribe more; a mischievous one is built for faster. The two voices comment on it, one at a time.
- **The Hearth shows what you are** (phase 32, `bloom` in `nature.ts`, `BALANCE.hearth`; drawn on `design/sheets/hearthside.webp`; design in the project's `plan/brief/hearth.md`). Nobody builds it: a kind god's fire gets a spring, lilies
  and moss inside the ring of stones; a cruel god's gets scorched ground and spines of black glass that rise past the eaves.
  - It is all in the Hearth's own model, so it costs no draw call. Each vertex has a `sprout`: the moment (0 to 1) it comes up, below nothing for the cruel side, and `AWAY` (0.99) for what is there from the start and sinks when the spring comes
    (seats, drum). `m.growing(moment)` sets it in `scripts/buildings`; the shader (`SPROUT` in `surfaces.ts`) compares it with `uBloom`, which follows your nature over 40 s and is right at once in a world just opened.
  - The fire stays the light of the place on both sides. The painted night light on the ground lies below pool and scorched floor, or it washes them grey-green.
  - People sit nearer to the water and stay longer; they keep back from the glass and don't linger (`fireside`, `besideFire`). The Red Hearth is none of your doing.
  - `npm run sparks -- spring spines` looks for broken pixels in both; smoke section `hearth`.
- **Faces of belief** (phase 35, `faces.ts`; design in the project's `plan/brief/faces.md`; drawn on `design/sheets/{crown,faith-clothes,dove}.webp`). The user: "more belief causes the environment to look "better" … if its good karma, almost angelic whereas bad would show how bad it is".
  Nothing here is a rule of the game or saved: it all reads `feeling(v)` and `S.land`. Eight days of kindness bring land to about 45 of 100, so most of the change has to be there by then (`GRACE`).
  - **People.** Doubt is sun-bleached cloth; love is bright cloth, a crown of flowers for whoever wears no trade's hat, and a tall, loose walk (`glad`); dread is sooty cloth, a bowed head and a stoop with both hands held tight (`creep`). `Stand.love` and `dread` carry it into whatever else they are doing.
    The crown far off is a model of its own (`crownFar`): in with the other tools it made every far head draw all of them.
  - **Land.** `gSoul()` is how the ground is *painted*: it runs out in tongues, so neither side ends in a neat disc. Anything drawn on the ground by how it feels must use it, not `gLand()`, or flowers and cracks stand off their own patch.
    Flowers are three things at three distances: real ones in the grass (`posy`), painted ones, clumps (`PETAL_FAR`), and from the top a soft drift (`PETAL_WIDE`), because a clump of a pixel or two twinkles as you move. An even wash of petals looks like a stain.
  - **Birds** (`doves.ts`): one flock, one draw call, flown in the vertex shader by day. One kind leaves before the other comes.
  - Judge it blind: shuffle pictures of four villages and ask somebody which loves its god. Smoke section `faces`; `npm run sparks -- loved glimmer feared`; `npm run pops -- --zoom 1 --land 95`.
- **Buildings that comfort or frighten** (phase 36, `comfort.ts`, `BALANCE.comfort`; design in the project's `plan/brief/comfort.md`; drawn on `design/sheets/{well,spike,baths,pit}.webp`). The user: "you could place spikes and stuff down as an evil god in bnw2".
  - **Anyone** may build a Well (people near it lean to love; farms near it still grow in winter) and a Spike (they lean to dread; people work faster near it and have fewer children). Only the nearer of the two counts, so a ring of Spikes is worth one.
    **The Baths** need a kind tier, **the Pit** a cruel one (`side` in `STRUCTS`, `earned`). A god who turns finds the Baths dry and the Pit boarded over (`running`, `uGift`), and they wake again if they turn back.
  - **The Pit** takes one grown-up at a time, gives power, and lets them climb out after 40 s. Never a child, never the dying, and nobody dies in it. Who is down there is in `S.below`, not in `S.vills`: count both.
  - **The Baths** seat ten: `round` on the rim, `deep` standing in the water (`wade`). The renderer sinks a wader to the chest (`WATERLINE`) and `uWade` draws a ring round each. Move a seat in `BALANCE` and the picture follows.
  - **Light after dark.** The pools of lamplight (`LAMPLIT` in `buildings.ts`) touch the bare ground only, so round a strong fire the grass stood dark in a bright disc. `embers()` in `renderer.ts` dabs the scars' `glow` instead, which lights ground and grass alike.
    Firelight on bare earth comes out pink unless blue is held under green (`post.ts`). The Baths' inner wall is lit by a mark in its texture coordinates (`LAMPLIT` in `comforts.py`); those must stay under 32.
  - **Judged without words:** somebody given only the pictures named all four and said which god each belonged to. The ground round each one takes its side too.
  - In `scripts/buildings`, `m.grow = -1.0` keeps hanging things (the Pit's basket) out of sight until what they hang from is up. No backticks in a comment inside a shader string: they end it.
  - Smoke section `comfort`; `npm run sparks -- well spike baths pit`; `npm run buildshots -- --only well,spike,baths,pit --site pit`.
- **People you know** (phase 37, `sim/known.ts`, `BALANCE.known`, `ui/known.ts`; design in the project's `plan/brief/known.md`).
  - **Who:** the first six for life, and the six you met last (carried, healed, matched, hurt…). `S.known` keeps their ids and what you did (`did`); a grave keeps it after them (`Grave.did`).
  - **Names** are given so that no two people you know share one (`christen`, `alias`). Only they have a name over their heads, only near to, and only when their chest can be seen past the roofs (`nameThem` in main, one person asked a frame).
  - **News** about them comes before all else but the biggest (`KIN`), says what you once did for them, has their name in gold and takes you there when clicked (`visit`).
  - **A visit:** `goRound` turns the view the least it can until no roof hides them and husband and wife stand side by side; `goAlong` keeps with them until you move the view; `leanIn` narrows the lens for a few seconds (`camera.fov`, back to 48).
    The family steps out (`visited`), out of bed too, unless they are at work, at prayer or grieving. With a newborn the mother lifts it up to you
    (`Vill.lift`, clip `show`, gear `lifted`: the baby sat up between the hands, `held` in `folk.ts`). Whoever stood on that spot makes room.
    People with a trade are still `worker` when asleep at home (`in`), so ask for both. Under the name stands what is between you (`greeting`).
  - **Gravestones** are read by pointing at the stone that is drawn (`graveUnder`), and the earth about each is bare, or the grass hides it.
  - `goRound`'s "is it hidden" asks the building models themselves, so keep it to one or two questions a frame. `nameThem` stops early from high up, and never asks the page for sizes: that lays the page out every frame, which a big village feels. Smoke section `known`.
- **One last wish** (phase 38, `sim/wishes.ts`, `BALANCE.wish`, `render/lanterns.ts`, `ui/reading.ts`; design in the project's `plan/brief/wish.md`; drawn on `design/sheets/lantern.webp`). The user: "Commentary from the advisors, hover over gravestone for a sad reading".
  - About 200 s before the end, somebody you know (one at a time) sits down by their door under a paper lantern painted with what they wish for: the sea, a tree by the door, a child, the creature, a dance, a supper;
    whoever dreads you only wishes never to be picked up again. Only what can be done is asked for (`CAN`), and a new wish needs its picture in `assets/ui/wishes.webp` (in the order of `PICTURES`).
  - It is `kept` (the lantern climbs into the sky), `late` (it goes out) or `cruel` (it tears). The family feels it, and the grave has a crook: lit at dusk with gold flowers under it, dark, or snapped in two with the torn lantern beside it.
    One small light (`Lanterns.light`, none on low) is shared by them all: whoever is asking has it, and otherwise the nearest lit grave.
  - **A gravestone is read** in words over the stone, with no box (`#reading`), while the wind drops (`ambient.hush`); then Glim or Pocket says something that fits that stone. The hand keeps beside the stone, off it.
    Keep the lines short and plain, and let a stone say only what the game knows to be so (`wishes.test.ts`); no jokes about a cruelty.
  - `goRound` and `visit` look for a side of the asker that no roof, tree or scaffold covers; the name sits above the lantern, never on it. The lantern's halo is drawn behind it, or it washes out the painting. Smoke section `wish`; `npm run sparks -- wish`.
- **Loved or feared** (phase 25). Every villager has `lean` (-1 dread to 1 love) beside `bel`; `feeling(v)` (`belief.ts`) is the two together, and what everything else reads.
  - Wonders, gifts and help lean people to love (`awe(..., lean)`); throwing people, boulders, wrecked homes and hurled miracles to dread (`harm`). Both believe, and both give prayer power;
    dread fades 1.5 times as fast. Robots check it's fair: `STYLE=kind|wicked|mixed|cruel|idle npm run balance`. Cruelty alone must never beat doing nothing.
  - `S.land` (`land.ts`, a signed byte a tile) drifts towards how the people living there feel, with a plain strip between opposites and at the Red border. It goes to the shaders as `uLand`
    (`gLand()` in `ground.ts`): grass, flowers and thaw where loved; dry turf, scorched patches, glowing cracks (`CRACKS_GLSL`), withered trees and wheat, sooty buildings where feared.
    Setting `S.land` by hand needs a `{k:'land'}` event, or the pictures stay as they were.
  - People near the hand gather round it or kneel at a distance (`greet`, `drawn` in `village.ts`; the poses are in `villagers.ts` `doing()`).
  - A land miracle that would bring a home down warns first (`wouldWreck`: jagged red ring, the home lit red, who lives there); a held button never does it by accident.
  - Graves keep the person's trade and what they felt (`job`, `soul`); `ui/epitaph.ts` picks a line that is true of them.
- **The leash:** Follow ties the pet to the hand, Stay to a stake in the ground.
- **Throws.**
  - Letting go calls `release()`: the held thing moves to `S.flying`, which counts towards the population and is saved back at its pickup spot.
  - Physics launches it with `throwVelocity()` of the hand's grip trail over the last 140 ms. That's capped at 16 u/s, a throw only above 2.5 u/s, with lift 2.5 + 0.3×speed.
  - **How hard is up to the mouse** (`controls.flick`, view heights a second; `THROW.flickMin`/`flickMax`): the same flick throws as hard from high up as from close to, and slow is always putting down. The trail only says which way.
  - What touches the ground brakes (`DRAG` in `physics.ts`), or people roll for six seconds and rocks until they are stopped.
  - **A gift is theirs from the moment it leaves the hand** (`taker`, `meant` in main): food, wood or somebody put down on a home counts as landing there, however far a basket rolls. A gold ring shows who would get it.
  - Food or wood put down in the sea: half washes ashore (`BALANCE.seaKeeps`).
  - The trail always keeps its last three samples, and a slow frame just before letting go falls back to the last pre-hitch velocity, so a hitch can't turn a throw into a drop.
  - When the body settles (slow for 0.3 s, or after 8 s), physics calls `sim.landed()`, which runs the prototype's land rules.
- **Physics on the torus.**
  - Rapier isn't periodic. There are 64 heightfield colliders (CHUNK×CHUNK cells, 17×17 samples, column-major with rows along z, centred on the collider), each placed at its nearest image to an anchor.
  - The anchor follows the camera focus only while nothing is flying, and terrain events rebuild only the touched chunks.
  - Rapier loads lazily after the first frame (its WASM is about 2 MB). Until then throws use `ballisticLanding`.
- **Terrain triangles are split along B–D** ((x+1,z)→(x,z+1)) everywhere: the mesh, `hAt`, `surfaceY` and Rapier. A test checks the Rapier surface equals `surfaceY`.
- **Water physics.** Bodies below `WATER_Y` get buoyancy and heavy damping, so they bob up. The first contact makes a splash. Villagers who land in water become swimmers and paddle to shore (sim `swimPlan`).
- **The pet** follows the prototype's B&W2-style rules.
  - **What the hand meant** is worked out in one place, `input/touch.ts`, by Black & White 2's rule (its manual: "slowly up and down his body to stroke him", "swiftly move the Hand left to right, as if slapping him"): **speed decides**. Moved gently it strokes, each swift swing across it is a slap there and then, to and fro or not, and a bare click is a pat (friendly, teaches nothing).
    All of it is measured in the creature's own size on the screen, a swing may set out from the ground beside it (`BESIDE`), and nothing purrs in the first `STROKE_AFTER` ms. More smacks on one press count for less. Once it has turned back without a slap it is taken for a rub, and a slap must go further (`RUN_ON`). `handcheck -- --only touch` plays thirteen ways of touching it at six sizes: run it after any change.
    Each act can be taught once (`Pet.told`). The sign over its head shows what it just did and drains over the time left to teach it.
  - **A creature you raise** (phase 34, `raise.ts`, `BALANCE.raise`; design in the project's `plan/brief/raise.md`). `petSize(P)` is how big it is, always: never `PET_STAGE_SCALE`, which is only the middle of each age. It grows through every age and for as long again once grand.
    - `Pet.fat` and `Pet.brawn` run -1 to 1 (missing = 0). A meal it had no need of makes fat, hunger makes it thin, being on its feet makes it strong, standing about makes it soft. Fat is slow, strong brings home more. Under your hand it is at rest.
    - **The body** (`Build`): moves the points of the resting skin, coat and locks on the processor, a little at a time and only when it has changed enough, so no shader, shadow or animation knows of it. A fat belly is an egg that the
      measured skin swells out to (`measure`, `swell`), round below and behind too; a belly that is only scaled up ends in a hem, like a skirt. `PAUNCH` in `creature.ts` is for those whose coat hides it.
      Nothing that changes the model's bones, face, hands or feet belongs there (`creature-build.test.ts`, all nine). `Animator.bear` gives the way it carries itself.
    - Judge it without words: show somebody three pictures of one creature and ask how each has been living.
    - **Treads:** `leaves(alignment)` says flowers, scorch or nothing, by the creature's own nature and not yours. Smoke section `raise`.
  - **Growing up** comes from care, banked up to a limit (`BALANCE.petAge`, `petCare`, `petCareMost`): about two hours looked after, four left alone. No fuss or feast hurries it.
  - It takes only what touches it, and nothing when full (`petFull`). Food held out over it is eaten from the hand (`handFed` in main). Told to stay, it keeps to its rope.
  - Strokes and scolds teach the habit acted on within `BALANCE.teachWindow` (20 s): ×(1+0.4·L) or ×(1−0.35·L), kept within 0.1..5. L is the species' learn rate (the monkey's is 1.5), ×1.3 for a baby.
  - Two sightings of a blessing within 10 tiles teach that trick.
  - It never dies: needs only drive what it wants.
  - **It takes its time** (the user: it "seems to run about doing stuff constantly too really quickly"). After each thing it does it stands about for `petCalm` seconds (`Pet.calm`), which is when its idle movements show. It sleeps 30 to 60 s,
    and lies down, dances and stands only where its whole body has room (`openGround`, `ROOM` by stage), never half inside a home. The leash cuts a rest short.
  - It walks round buildings (`roundabout`, `BULK` by stage, `girthOf` in village.ts), squeezes through tight gaps and stops at a wall it can't pass. Its pen is open to it.
  - With the Hand: stroke it gently, or swing swiftly across it to slap. It's never picked up, but sweeping the open hand through it nudges it, and it's a kinematic ball in physics, so thrown things bounce off it.
  - Leash: Free / Follow (walks to `sim.handGround`, set each frame from the hover point) / Stay / Send (pick a spot).
  - Monkey mischief flings villagers through a `launch` event that physics flies. Those landings are `quiet` and don't count as the player's throws.
  - New worlds open the choose screen after the help.
- **Miracles** (phase 28, after Black & White 2; `miracles.ts`, `BALANCE.miracles`, design in the project's `plan/brief/miracles.md`).
  - **Two uses.** Hold the button and it pours for as long as you hold, paid for bit by bit; swing and click and it is thrown, all at once, and does something clearly different.
    Water: a stream that ripens wheat and mends burnt land / a splash. Festival: the dance / fireworks that bring a crowd running. Kind: Heal, Shield (a dome / a gust that bowls people over),
    Verdant (a green path / a whole wood). Cruel: Fire (a wall of flame / a bouncing ball), Lightning (bolts / a ball that leaps from thing to thing), Meteor (three / nine).
  - **Costs** are a share of the most power you can hold, so they never become cheap. Each but Water rests 45 s.
  - **Gifts.** The last three places on the bar are empty until `S.tier` (±1, ±2) fills them: half an hour or so of steady behaviour for the first, more than an hour for the last,
    and going back is slower still (`BALANCE.nature`). A gift that has left you leaves your hand.
  - **Nobody dies.** Fire, bolts and stones throw people clear and frighten them. Your own homes are spared by Meteor and put Fire out; burnt land feeds the fields when it has cooled.
  - **State:** `S.zones` (fires, domes, rain), `S.strikes` (on their way down), `S.burnt`, `S.wet`, `S.ripe` (tile to the second it began shooting up). Everything seen comes from these and `{k:'strike'}`.
  - **Colour.** Anything brighter than about 1 glows, and glowing orange turns pale pink: fire peaks near 0.9 to 1.25 with only its heart above 1. Coloured light on green grass comes out
    lime, so `wonderLight()` in `ground.ts` lights a mostly grey ground instead.
  - **How they look** (`wonders.ts`). Each is judged against its opposite and against its own other use, so no two read alike. Water thrown is a crown (`Rush`, a torn ring of water whose foot follows the land),
    Shield thrown is the same ring as a wall of air, which lays grass and wheat flat (`gust`, `nap.sweep`). Fire that meets a wall is a `snuff` (flares, then dark smoke), and fire that meets water a `douse` (steam).
    Meteors (`chiselled`, `pitted`) glow only where they face the way they fall. Fireworks take their colours in turn, or two running come out alike.
  - Using any miracle near the creature teaches it.
- **Quests** are the prototype's chain plus new ones. "A real village" asks for goal/5 (200) and the last quest for the goal (1000). Reaching the goal wins whatever quests are still open. Each gives faith, and finishing them all shows the win screen (play continues).
  - **Any order** (`stepQuests`). Every unfinished quest is checked, not only the one on show: `S.qd` holds the ids done, `S.q` the one suggested, `S.qAt` since when. After `PATIENCE` (ten minutes) it steps aside for the next and
    comes round again. Several met at once are paid in one message. Quests about a creature wait until you have one. Reaching the goal wins whatever else is open.
  - Quests have stable ids. Saves store `qv` (`QUEST_VERSION`); `remapQuest()` maps an index from an older chain to the same quest in today's chain (v2 saves and pre-phase-9 v3 saves use chain 1). New quests that land before the player's current one are skipped. When you change the chain, bump `QUEST_VERSION` and add the old id list to `CHAINS`.
- **The pet pen** (phase 9) is a unique building (12 wood, no workers; `UNIQUE` in defs, also the Hearth). It needs a pet.
  - A tired pet within 30 tiles walks to the pen to sleep (unless it's told to Stay more than 8 tiles away). Asleep in the pen it rests ×`penRest` (2) and gains love.
  - Its bed is in the barn's straw while it is little, and in front of the barn once it is too big to fit (`penBed`), or at whichever side is clear when a home, a tree or water is in the way; a grown creature walks round the barn, not through it (`barnOf`), and no stake is driven in there (`stakeOf`).
  - Waking in the pen fertilises finished farms within `penFertR` (6) tiles for `fertSeconds`, and clears its droppings.
  - The pen's trough also works as the store when the pet is hungry, like the Hearth. The pet card's Pen button sends it home to Stay.
- **More tricks** (phase 9): Level and Rise are learned by watching those blessings, and Build by watching you place two buildings, each within 10 tiles.
  - Level smooths a gentle slope near homes. Rise turns shallow sea by the shore into beach. Build adds `petBuild` (0.25) to a site.
  - Tricks only start where they'd do some good (`trickTarget`). Land tricks go through `safeReshape()`: if any home or building would lose its footing, the heights are restored and nothing happens.
- **The prototype's save is migrated** when there's no 3D save but `hearthvale-v2` exists. Its 64×64 island (65² vertices) is set into a cleared sea basin at offset 32 on a freshly generated planet, and the v2 save is left untouched. The smoke test does this end to end: it plays `/legacy/`, which saves on pagehide, then loads `/`.
- **PWA.** vite-plugin-pwa provides the manifest and a service worker that precaches everything: game code, Rapier's WASM (inlined in its JS chunk, so `maximumFileSizeToCacheInBytes` is 8 MB), the font and the prototype. It auto-updates, and pages themselves are asked of the network first (4 s, then the kept copy), so a new version shows the first time the game is opened after it goes live (smoke section `update`). An Install button appears when the browser fires `beforeinstallprompt`. The smoke test reloads offline and checks both pages start.
- **Sound.** Effects and music are synthesised (no files). Sound unlocks on the first pointer or key press, and the on/off setting is saved in localStorage (`hearthvale-sound`).
- **Villager voices** (phase 15, the user's choices: villagers only, a made-up language. The user planned to record in VoiceStudio, then asked Claude to make them instead).
  - **One table:** `src/audio/voice-lines.json` holds the voices (descriptions for voice design), the events and the 48 lines (quick calls). It feeds `npm run voicesheet` (writes `voices/VOICE_SHEET.md` and `voices/lines.csv` for the user) and the game.
  - **Engine:** VoxCPM2 with voice design (Apache-2.0; no real person's voice). Never OmniVoice (VoiceStudio's default; its weights are non-commercial).
  - **How the shipped clips were made** (`scripts/voicegen/`):
    - **Designing the voices.** Each voice is designed from its description over a calm English sentence; an excited made-up sentence pushed every voice to child pitch. The candidate whose pyin pitch is nearest the description's typical range is kept (men 100–160 Hz, the elder 75–125, women 170–260, the kid 260–380). The five references are in `voices/refs/*.flac`.
    - **Making the lines.** A line is `(how)text` with the voice's reference as `reference_wav_path`, so it stays the same person. Each line gets 3 takes, scored on Whisper-base similarity to the written words, voiced fraction, pitch within 1.8× of the reference, and a length of 0.4–3.4 s. Clips are written as float WAV, so loud takes don't clip.
    - **Checking without listening.** Whisper often loops ("ha ha ha…") on short laughs: that's the recogniser, not the clip.
    - **Rudeness guard.** A take Whisper hears as a rude word is never kept (`RUDE` in gen.py), unless the word is really in the line, like a rooster's "Cock-a-doo". The hen's "Bawk!" and "Buk-buk!" were heard as swearing, so the hen's calls avoid "buk" and "bawk" altogether ("Cheep, cluck!", "Cluck-cluck!", "Bwaa… cluck"). Never ship a line that could be heard that way.
  - **Pipeline:** `npm run voices -- <zip or folder>` matches files by name (case, spaces and dashes forgiven) and writes mono 32 kHz Ogg Vorbis to `src/assets/voices/<line>.ogg`. It trims silence, levels to −18 LUFS, caps clips at 3.5 s and fades out, then reports missing and unknown files. Zips unpack into a fresh temp folder.
  - **Triggers:** the sim emits `{k:'voice', id, x, y, who}`:
    - pickup / red_pickup, land, drop, splash, job (village.ts);
    - newhome and grow (ours);
    - festival (at our Hearth), red_fest, red_join, petplay.
    - main adds throw (on a real throw) and ambient chatter / red_chatter: every 2.5–6.5 s, a random villager within 10 tiles of the focus, only when the camera is within 30 units.
  - **Player:** `src/audio/voices.ts` bundles clips via `import.meta.glob` and decodes them after unlock.
    - **Style** (the user asked for villagers that sound "like Populous"): short, snappy calls of a word or two, played fast (`SPEED` 1.3), so a small, chirpy people yelp, cheer and murmur. These are original sounds in that spirit, never that game's audio.
    - **Variation:** one random take per line, with a per-villager rate from their id (×0.92–1.10 on top of `SPEED`) plus a little wobble.
    - **Space:** volume falls off within 26 tiles of the focus and with zoom. Stereo pan follows the camera's right vector.
    - **Limits:** a per-event gap (chatter 2.2 s, cheers 0.8 s, festivals 3 s), and at most 4 lines at once.
    - **Fallback:** a line with no clip is silent, and the synthesised effects still play.
    - **Smoke test:** `__hv.voices()` reports clips bundled, decoded and failed, and lines spoken. Smoke fails if a clip doesn't decode, the count differs from the table, or nobody spoke while villagers were handled.
  - **Pet sounds** (phase 16, the user's pick after the villager voices).
    - **Voices.** sheep, monkey and chicken are cartoon voices in the same table. `design.py` designs them from their own noises (`PET_TEXT`, e.g. "Baa-aa! Baa! Mbaa…") and keeps the candidate Whisper hears most clearly.
    - **Lines.** Seven events per species, `<kind>_<ev>`, with 2 takes each:
      - happy (stroked) and sad (scolded);
      - call (arriving to help or make mischief);
      - eat (finishing a meal, fed a basket, munching a dropped tree);
      - play (play, dance, a gently dropped villager);
      - sleep (arriving at its bed);
      - cheer (growing a stage or learning a trick).
    - **Sim.** `petVoice(c, ev, fallback?)` in pet.ts emits a `voice` event with the pet's `stage`. Where the pet used to make its synthesised species call (`sfx(P.kind)`), that call is now the `fallback`.
    - **Player.** `voices.say()` returns whether the event has clips and voices are on. Main plays the fallback only when it doesn't. A pet's rate follows its stage (`PET_RATE` 1.25 / 1 / 0.82 for baby / young / grand), not the villagers' `SPEED`.
  - **Real animal sounds** (phase 17). The sheep and hen clips are real animals; the monkey stays the cartoon voice.
    - **Sources.** Public-domain field recordings from Wikimedia Commons (originally pdsounds.org): sheep, goats, hens and a
      rooster. Each is listed in `voices/animal-sources.json` and ASSETS.md.
    - **Cutting** (`scripts/voicegen/animals.py`):
      - Each recording is split into calls at its quiet gaps. Busy recordings that never go quiet (a yard of hens) also get
        sliding windows.
      - A call needs to be 12 dB above the recording's background.
      - An AudioSet classifier (AST) scores each call for its animal (Sheep/Bleat/Goat, Chicken/Cluck/Fowl), minus speech,
        wind and other noise. Within each length, calls must not overlap, and no audio is reused across events.
    - **Shaping the events:**
      - happy and call are clear calls (happy a touch faster); sad is ×0.86 and muffled; sleep is ×0.8 and more muffled;
      - play is two quick calls back to back; cheer is the biggest call (a rooster's crow for the hen);
      - eat is chewing if a chewing recording is there, otherwise short calls a little brisker.
      - The game still pitches each clip by growth stage.
    - **Getting recordings.** Commons' file server (upload.wikimedia.org) rate-limits scripts that give no contact details
      (HTTP 429, "robot policy"); we never send the user's. A retry every 4+ minutes got about one file per half hour.
      iNaturalist (api.inaturalist.org, static.inaturalist.org) has openly licensed wild monkey recordings with a licence per
      sound and no such limit; the environment allows those hosts and opengameart.org.
  - **Settings:** the top bar's Voices button appears once clips exist, saved as `hearthvale-voices`. Workbox precaches `*.ogg` for offline play.
- **Gravity is 14 u/s²** (1 unit ≈ a villager's height × 2): snappy arcs, not floaty.
- **Culling.** `GameRenderer.cull()` tests each of the 64 chunks against the camera frustum using its *bent* bounds: the drop is lowest at the far corner and highest at the near one, plus 2.2 headroom for trees and huts. The terrain hides culled chunks, and the flora only lays out instances in visible chunks. Instanced meshes stay `frustumCulled = false` because their bounds are unbent.
- **Tree LOD.** Trees beyond about `quality.trees` units (26 / 20 / 11) from the camera use a lighter crown with a plain cheap trunk, which also throws the near trees' shadows. `near` (not `visible`) chunks hold flora: it has a margin for tall trees and for shadows thrown from off screen.
- **Budgets (`npm run perf`, 1280×800, village of about 80; it fails when over).** For the world alone; the god hand may add 8 calls / 50k and an armful
  of 24 trees 16 / 80k more. (Until phase 23 the probe never drew the hand, because the loading screen caught the mouse: older figures leave it out.) High 250 calls / 1.95M triangles, medium 180 / 1.2M,
  low 145 / 1.1M (raised in phase 19: grass, leaf-card trees and a finer terrain mesh; the game is PC-only and the user's GPU is an RX 7900 XTX).
  - phase 29: a wide planet has more chunks in view, so it may use more calls (`WIDE`: +45 / +90 / +115) but no more triangles. At its furthest out: high 1.65M (301 calls), medium 1.08M (275), low 1.08M (265).
  - phase 31: the probe now calls the village to prayer first, the busiest it gets. High 0.94–1.75M (217–297 calls), medium 0.64–1.21M (182–269), low 0.63–1.09M (157–259).
    Those at prayer lay their tools down, which saves draws.
  - phase 33 (`shadeWhere`): high 0.90–1.62M (211–289 calls), medium 0.64–1.15M (184–270), low 0.63–1.09M (159–260). With 966 people, 362 praying: high 3.1–4.3M (270–325 calls),
    medium 2.3–3.2M (230–296), low 1.9–2.2M (193–284). A step of the game there: 4 ms at the most (99 in 100), it was 9.
  - phase 35: the probe's village now loves you dearly, which is the most there is to draw. High 0.92–1.90M (212–290 calls), medium 0.66–1.22M with the hand (185–271), low 0.64–1.09M (165–261).
  - phase 36: a Well, a Spike and the Baths stand in the village measured, so medium may now use 188 calls / 1.3M and low 153 / 1.1M (a big village on high 288 calls). High 0.95–1.97M with an armful (223–299 calls), medium 0.68–1.38M (193–279).
  - phase 38: somebody asking and three graves with lanterns stand in the village measured. High 0.99–1.97M with an armful (231–299 calls), medium 0.71–1.37M, low 0.69–1.12M. With 973 people high reaches 4.59M of 4.6M close in:
    the next thing to stand in the middle of a big village must be paid for. A lantern is 1,480 triangles, its staff 448.
  - live fixes (29 Dec, overlapping tree models): high 1.21–1.78M (172–221 calls); medium 0.76–1.04M (136–146); low 0.65–0.77M (95–129).
  - phase 22: high 1.05M–1.50M (174–201 calls) of 250 / 1.95M; medium 0.68–0.88M (131–139) of 180 / 1.2M; low 0.57–0.77M (84–129) of 145 / 1.1M. Trees take their light shape by true distance from the camera, height included.
    A village of 1,939 people (`--save`): high 3.2–4.3M (it was 13.5M), medium 2.3–2.8M, low 1.8–2.3M.
  - the villagers after their drawings: high 1.52–1.69M (175–217 calls); medium 0.89–1.05M; low about 0.96M. The big-village budgets were raised (4.55M / 3.2M / 2.47M), because `main`
    was already over them with a fresh `crowd.json` (924 people, bigger houses): the new villagers themselves add at most 4%, on high, right in among the crowd.
  - the buildings after their drawings: with 924 people, high 3.05–4.02M (229–305 calls), medium 2.41–2.86M, low 1.77–2.14M. The live game was already at 301 calls with the wide planet's third tree model;
    the buildings add up to 9, so the big village may now use 300 (and the hand's 8). From the very top of a wide planet high is at 303 calls, exactly its limit: the next new kind of thing drawn from there must save a call somewhere.
  - phase 21 (pets with loose hair): high 1.54M–2.11M (222–228 calls); medium 0.90–1.13M (140–154); low 0.82–0.99M (111–124).
  - phase 20 (every model sculpted): high 1.53M–2.10M (222–228 calls); medium 0.90–1.12M (140–154); low 0.81–0.98M (111–129). Nose to nose with
    the pet adds up to 340k. Boulders past the trees' LOD distance use one light shape (`boulderGeo(seed, true)`).
  - phase 19: high 1.84M / 1.50M / 2.18M (211–218 calls); medium 0.89–1.19M (135–152); low 0.82–1.10M (118–127). A full Red village reaches about 2.9M.
  - before culling: high 458k triangles at every zoom
  - after culling (phase 7): high 137k / 173k / 211k triangles (94–124 calls) at zoom 0.2 / 0.45 / 1; medium 93k–141k triangles (66–96 calls)
  - phase 13 detailed buildings, with home LOD and the tint mask: high 193k / 229k / 247k triangles (118 / 125 / 147 calls); medium 123k–163k triangles (80–109 calls)
  - phase 14 (2×2 buildings, lodge compound): high 199k / 235k / 248k triangles (118 / 125 / 143 calls); medium 125k–164k triangles (80–107 calls)
  - phase 18 (Blender huts, villagers, hand, trees): high 324k / 363k / 328k triangles (118 / 126 / 144 calls); medium 188k–212k (81–108 calls).
    Shadows multiply caster triangles (three CSM cascades), so detail on huts and trees costs about 3×.
- **WebGPU is deferred.** The bend uses `onBeforeCompile`, which WebGPURenderer doesn't support (it needs TSL).
- **The Red tribe** (phase 10, the user's design choice: "win them over"). Nobody fights, but since phase 39 they can be angry with you: see *Real rivals*.
  - Every home, struct and villager has `tribe` (0 ours, 1 Red). Red homes also have `bel` (0..100, how won over they are). `fixTribes` gives pre-tribe saves tribe 0.
  - **Where they live.** New worlds spawn them at least `rivalMinDist` (40) tiles from our start, inland, in a flattened clearing with a Hearth, four homes and wanderers. Older saves meet them on load (`ensureRival`); a planet with no room never gets them (`hinted.noRival`).
  - **How they live.** They grow without hunger (`rivalGrowth`), only settle within `rivalRange` (14) of their Hearth, never join our homes, and have no jobs. They stop having children while
    60% of `rivalMax` (160) are under 48 (`rivalYoung`), so they hover between about 165 and 235; counting everyone would stop all births at once and the tribe would age and die out together. Every `rivalElderEvery` seconds their elder smooths a gentle slope near their Hearth (through `petLevel`/`safeReshape`).
  - **Winning them over.**
    - Belief grows per second with our homes within 12 tiles (by level and closeness) and our Shrines, and during festivals. It fades on its own, and faster near their Hearth (`beliefRate`).
    - The same miracle wears thin on them, as on our own people (`redStale`, `redForget`): a home never joins for a minute of splashing.
      Cruel ones turn those they strike against you (`Home.hurt`) and win those who watch by fear (`Home.fear`), so they join afraid. Their first festival waits until you have a miracle to answer it with.
    - Blessings within their radius + 4 add 15. A festival adds 15 to every Red home that can see us. The pet dancing, playing or casting nearby adds 6, and its mischief subtracts 6.
    - At 100 a home joins us with everyone in it.
    - Red villagers can be picked up only inside our influence (`inInfluence`: our homes 3 + level tiles, buildings 5, Hearth 8). Put down inside it, they join; Red wanderers standing in it join by chance.
  - **Unity.** When no Red homes or villagers are left, `rival.united` is set and their buildings become ours. `popCount` and the goal count only our tribe, and converts count once they've joined.
  - **Look.** Red villagers wear terracotta (`TRIBE_RED`). Every home carries a pennant: ours blue, theirs red, blending to blue with belief. The HUD's "Red tribe" row shows their number and jumps the camera there, which meets the "Neighbours" quest.
  - **Quests.** "Neighbours", "A warm welcome" and "One people" (chain version 3; version 5 added "The first road", version 6 "Tools down", which shows you the prayer banner).
  - **Borders** (phase 11). `influenceSources(S, tribe)` defines each tribe's land, and `inInfluence` and `influenceField` both read it.
    - `influenceField` is r − d per vertex. Its 0 contour is exactly where `inInfluence` changes; a test checks this.
    - `render/border.ts` uploads a tribe's field only when its sources change (checked twice a second); the shader paints the daubs. They show more strongly while you build or bless.
    - `B` toggles both, saved as `hearthvale-border`.
  - **Red festivals** (phase 11). About every 300 s (±20%) they celebrate for 35 s.
    - Their homes grow ×1.5. Bunting and lanterns go up in their colours, and notes rise from their people.
    - Our blessings, festivals and pet impress them ×2 meanwhile (`rivalFestJoy`). The HUD row reads "Red tribe, celebrating".
  - **Red shrine** (phase 11). At 40 people their elder builds a shrine (tribe 1, self-builds) within 6 tiles of their Hearth.
    - Red homes within 8 tiles of it lose 0.12 belief a second more.
    - Its crystal glows warm red. The pet's Build trick ignores Red sites, and Red buildings finish without a toast.
  - **Mood.** `rivalMood(S, home)` puts one line of advice in a Red home's tooltip: celebrating, pet mischief, no homes nearby, homes too small, no Shrine nearby, loyal core, or warming.
  - **Balance probe.** With families (phase 22): about 600 people on day 11, 1,300 on day 14 and 3,800 by day 23 (seeds vary). The Red tribe reaches about 110 by day 6 and 170 to 220 by day 12, and a player who just expands wins them over around day 23. In worlds left alone for forty days they carry on (three seeds).
    - The probe's scripted player only acts for our tribe, never digs under its own buildings, and searches outwards from the Hearth for the nearest valid site (40 random tries rarely found a free 2×2 in a crowded village).
- **Real rivals** (phase 39, `sim/temper.ts`, `raids.ts`, `way.ts`, `BALANCE.rivals`, `ui/redtalk.ts`; design in the project's `plan/brief/rivals.md`; drawn on `design/sheets/torch.webp` and `raider.webp`).
  The user: "enemy villagers are enemies". A god of their own, three named ways to win a home, soldiers and taking towns are *not* built: they wait for the user's yes.
  - **Temper** (-100 to 100) is the whole tribe's. They start wary and grow *envious* as your village does (`restOf`), never worse than that by themselves: real anger and hate come only from what you do.
    The same deed again within a day counts half as much each time (`told`). Food, healing, festivals and mercy to raiders raise it; blasts, throws and carrying people off lower it.
  - **Reasons.** `Home.by` says why a Red home believes. One reason goes only so far (`cap` 30, homes nearby 45), so one miracle repeated wins nobody. Always change `bel` through `win` and `lose`, never by hand.
  - **Raids:** day 4 on, 40 people, 30 food, temper under `angry`. They leave in the afternoon to be there at dusk, take at most a third of the store and never the last 30 food, and carry more the bigger you are (`basket`).
    People who love you stand before the store, each pair turns one raider away, and the rest must go round the end of the line. Nobody is hurt by any of it.
  - **What stops them:** the creature near them, anything that blasts, a dreaded hand held over them, a festival (they come and dance), a Shield, being lifted (the basket drops), or food at their feet (then it is theirs: `why: 'back'`).
  - Walking: `stride` sets `tx, ty` to the next point *before* `roundabout`, or people turn on the spot beside a boulder for ever. `near` measures progress, not movement. They wade a brook and take a raft where there are 3 tiles of water.
  - **On screen:** the horn badge (`#alarm`) shows for 15 s as they set out and again within 24 tiles of your Hearth (`alarm()`); a click flies there. The Red row and their Hearth's note say how they feel. `redGreets` is how they meet your hand.
  - A torch is carried by every second one home as well, held up over the head, or it reads as a burning hat. Two lights are all there are: more would cost every material in the game.
    The glow under each of the others is a little cloth laid over the ground (`lay`); a flat card cuts into every slope.
    Whoever holds a torch is lit by it in their own shader (`torch` in a `Look`, `TORCHLIGHT`), or they walk as black shapes under a flame.
  - A tile with one corner in the sea is dry to the rules but drawn partly under water: trips keep off it, and nobody is drawn deeper than their thighs (`WADE`).
  - Robots: `RED=rain|gifts|woo|dread FROM=5 RICH=1 npm run balance` (about a minute and a half for 22 days). Rain alone must win nobody; gifts must end the raids.
- **Our tribe is blue (user's choice).** Villagers wear tribe-blue clothing, from the prototype's `TRIBE` blues (#3f6fc4, #3566b0, #4a7fd6, #2f5ea8) and faded shades of them, under a hide mantle. Jobs show as accents on top of the blue: farmer straw hat, forester green cap, fisher teal hat, builder orange headband and tool, priest white robe trim with a feather headdress. That way the whole tribe reads as one blue people from afar, and jobs are still clear up close. Blue also tints tribe flags and festival bunting. A future rival tribe gets a different colour.

## Conventions
- Cosy rules: people only ever die of old age (`RULES.death`), hunger only slows growth, throws always land safely.
- Keep `src/sim` deterministic: seeded `Rng`, with no wall-clock time.
- Write tests for every ported rule in `src/sim/*.test.ts`. After changing render or input, run `npm run smoke` and look at the screenshots.
- **Each meaningful change gets a proper check with Playwright** (the user's rule, 2026-12-29): play it with a real mouse and keys in the browser, look at the pictures, and add it to `npm run smoke` when it can break.
- Record every third-party asset and its licence in `ASSETS.md`. Only CC0, or licences that allow redistribution, after checking.
- **Going live is the user's yes.** Pushing to `main` puts the game live (GitHub Pages, `.github/workflows/deploy.yml`), so work on a branch with a draft PR (CI runs there), and once `npm run check`, `npm run smoke` and CI are green,
  ask for the go-ahead on that PR with a decision card. With the yes: mark it ready, merge it with a merge commit, and tell the user it's live.
- **Models follow drawings:** a 2D character sheet with rotations first, then the model (see *From a drawing*). People are always drawn and shown clothed.
- Keep this file true: when a piece goes live or the user decides something, change it here in the same pull request.

## Prototype map (where to find rules in legacy/index.html)
- constants: `BMAX`/`BTH` (home sizes and field thresholds), `ROLES`, `STRUCTS`, `TOOLS`, `PETS`, `HABITS`, `QUESTS`
- homes and growth: `fields`, `levelFor`, `recheck`, `newHome`, `findSpot`, `update()`; villagers: `stepSettler`, `stepRes`, `stepWorker`
- pet: `startAct`, `finishAct`, `stepPet`, `teach` (20 s window), `watchLearn` (2 sightings → trick), stages at xp 40 and 160
- hand: `grab`, `release` (throw from the pointer trail), `land` (job assignment, joining homes, wood)
- save: localStorage `hearthvale-v2`. The 3D game will use `hearthvale-v3` and migrate v2 (phase 6).

## Ideas queued
- More audio. The user's PC has an AMD Radeon RX 7900 XTX (24 GB), so prefer tools that run on AMD (Vulkan GGUF engines, ROCm, DirectML/ONNX) over CUDA-only ones.
  - A narrator, with the same pipeline as the villagers (`scripts/voicegen/` in the cloud works).
  - Music, from a music generator: VoiceStudio is for speech.
  - VoiceStudio's MOSS-SoundEffect is Apache-2.0 but NVIDIA-only.
- Move the `balance.ts` tunables to JSON for tuning without code.
