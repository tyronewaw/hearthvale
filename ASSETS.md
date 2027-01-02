# Assets and licences

Every third-party asset shipped with the game is listed here. Only add CC0 assets, or ones whose licence allows redistribution, after reading the licence.

| Asset | Source | Licence | Used for |
|---|---|---|---|
| Grenze (font, SemiBold) | [@fontsource/grenze](https://www.npmjs.com/package/@fontsource/grenze); by Omnibus-Type ([github.com/Omnibus-Type/Grenze](https://github.com/Omnibus-Type/Grenze)) | SIL Open Font License 1.1 (`node_modules/@fontsource/grenze/LICENSE`) | Titles. Self-hosted so the game works offline. |
| Alegreya Sans (font, Regular and Bold) | [@fontsource/alegreya-sans](https://www.npmjs.com/package/@fontsource/alegreya-sans); by Juan Pablo del Peral, Huerta Tipográfica ([github.com/huertatipografica/Alegreya-Sans](https://github.com/huertatipografica/Alegreya-Sans)) | SIL Open Font License 1.1 (`node_modules/@fontsource/alegreya-sans/LICENSE`) | All other text. Self-hosted. |

## Made for this game (no third-party licence)
- All 3D models are original, designed for this game by Claude, except that the villagers' bodies start from MakeHuman's free body
  (below): the land, water, trees, grass and clouds are built in code; the pets, god hand and buildings are sculpted by the Python
  scripts in `scripts/creatures/` and `scripts/buildings/`, which also paint the surfaces (`src/assets/surfaces.webp`) and the
  hand's creases (`src/assets/hand/hand.webp`). No outside textures.
- The villagers' clothes (cut and draped by `wardrobe.py` with Blender's cloth simulation), hair, hats, tools, painted skin and
  every movement (`src/render/folk-clips.ts`, written by hand; no motion capture) are the game's own too.
- Character sheets (`design/sheets/*.webp`): 2D drawings the models are based on, made for this game from our own descriptions with an
  image generator (OpenAI's gpt-image-2 through the owner's ElevenLabs account; the chick, the cockerel, the old ram, all the people, all the buildings and the lantern with
  Black Forest Labs' FLUX.2 klein 4B, whose weights are Apache-2.0, run on our own machine). They guide the sculpting and aren't shipped with the game.
- Tool icons: drawn for this game as SVG (`src/ui/icons.ts`).
- Building pictures and pet portraits (`src/assets/ui/*.webp`): rendered from the game's own models by `scripts/uiart.mjs`.
- App icons (`public/icons/*.png`): the game's own round hut, by `scripts/icons.mjs`.
- Other textures (water, clouds, grass, bark, leaves): generated in code when the game starts.
- Sound effects and music: synthesised at runtime with WebAudio (`src/audio/audio.ts`).

## Villager bodies (`src/assets/folk/*.bin`)
The five bodies and their faces are shaped from MakeHuman's base mesh, its body shapes, its default bone weights and its face shapes,
then given our own proportions, features, paint, clothes and hair by `scripts/creatures/`. The project owner approved the download.

| Asset | Source | Licence | Used for |
|---|---|---|---|
| MakeHuman base mesh, targets and weights (from MPFB2) | packed as data in [anny 0.6.2](https://pypi.org/project/anny/); by the [MakeHuman team](https://static.makehumancommunity.org/about/license.html) | CC0 1.0 | bodies |
| Face Units 01 | the same package; by Mika Suominen, MakeHuman community | CC0 1.0 | how faces move |

Only the data files are read, when the models are made; the package's own code (Apache-2.0) isn't used or shipped.

## Villager voices (`src/assets/voices/*.ogg`)
- **Lines:** written for this game in a made-up language (`src/audio/voice-lines.json`; recording sheet in `voices/VOICE_SHEET.md`).
- **Model and licence:** VoxCPM2 ([openbmb/VoxCPM2](https://huggingface.co/openbmb/VoxCPM2), revision `7936080b`, Apache-2.0 on its model card), run through the `voxcpm` 2.0.3 package (Apache-2.0).
- **How they were made:** by Claude, in a cloud session, at the project owner's request (`scripts/voicegen/`).
  - **Voices:** each of the five voices was *designed* from its text description in the table, so no real person's voice is used. The designed reference clips are kept in `voices/refs/` (FLAC), so new lines can be made in the same voices.
  - **Lines:** every line was spoken in its voice from that reference, with its delivery note as a style instruction. The best of three takes was kept, judged by an automatic check (OpenAI Whisper base, MIT, used only for checking and not shipped).
- **Your own takes:** the owner can replace any line with a take made in [VoiceStudio](https://github.com/debpalash/VoiceStudio) with the same VoxCPM2 engine. The app is AGPL-3.0, which covers the app, not its outputs.
- **Excluded:** VoiceStudio's default OmniVoice engine (non-commercial weights) and Llama-OuteTTS (non-commercial). Chatterbox is excluded too, as its licence was unclear.
- **Caveat:** before any commercial release, re-check the VoxCPM2 model card at the revision above.
- **Processing:** `npm run voices` trims, levels and converts the clips.

## Pet sounds (`src/assets/voices/{sheep,monkey,chicken}_*.ogg`)
- **Sheep and hen: real animals** (phase 17, the owner's pick). Each clip was cut from a public-domain field recording on
  Wikimedia Commons, by `scripts/voicegen/animals.py`. Some clips were also re-pitched, muffled or joined. The originals came
  from pdsounds.org; the full list with links is in `voices/animal-sources.json`.

  | Recording | Recordist | Licence | Used for |
  |---|---|---|---|
  | [Sheep bleating](https://commons.wikimedia.org/wiki/File:Sheep_bleating.ogg) | earthcalling | Public domain | sheep |
  | [Corner of a sheep field in summer](https://commons.wikimedia.org/wiki/File:Corner_of_a_sheep_field_in_summer.ogg) | earthcalling | Public domain | sheep |
  | [Herd of goats bleating](https://commons.wikimedia.org/wiki/File:Herd_of_goats_bleating.ogg) | stephan | Public domain | sheep |
  | [Hens leaving coop](https://commons.wikimedia.org/wiki/File:Hens_leaving_coop.ogg) | alys | Public domain | hen |
  | [Small rooster crowing](https://commons.wikimedia.org/wiki/File:Small_rooster_crowing.ogg) | alys | Public domain | hen (cheer) |

  The cutter checks each call with an AudioSet sound classifier (MIT/ast-finetuned-audioset-10-10-0.4593, BSD-3-Clause). The
  classifier is only used for checking and is not shipped.
- **Monkey: a cartoon voice** (the owner's pick: real sheep and hen, cartoon monkey). It was made the same way as the villager
  voices: VoxCPM2 (Apache-2.0), by Claude in the cloud, at the project owner's request. It is *designed* from a text
  description and its own noises, not a recorded animal or person. Its reference is in `voices/refs/`.
- **Real monkeys, if wanted later:** openly licensed wild recordings exist on [iNaturalist](https://www.inaturalist.org)
  (capuchins, spider monkeys, gibbons; CC0 or CC BY 4.0 per sound). `animals.py` can cut them, but CC-BY ones need their
  recordists credited here.

## Code dependencies
three (MIT), @dimforge/rapier3d-compat (Apache-2.0), vite (MIT), vite-plugin-pwa and Workbox (MIT), vitest (MIT), typescript (Apache-2.0).
