# Audio: sources and licences

Every file under `music/` and `sfx/` is listed in `spike/art/out/audio-report.json` with the source it was made from.

## Third-party sounds (CC0 only)

### RPG Audio (Kenney)

- Page: https://kenney.nl/assets/rpg-audio
- Archive: https://kenney.nl/media/pages/assets/rpg-audio/8e99002d76-1677590336/kenney_rpg-audio.zip
- Licence: Creative Commons Zero (CC0 1.0), stated on the page and in `License.txt` inside the archive: "License (Creative Commons Zero, CC0) http://creativecommons.org/publicdomain/zero/1.0/"
- Files taken (17): `beltHandle1.ogg`, `beltHandle2.ogg`, `cloth1.ogg`, `cloth3.ogg`, `cloth4.ogg`, `creak1.ogg`, `creak2.ogg`, `creak3.ogg`, `drawKnife2.ogg`, `drawKnife3.ogg`, `dropLeather.ogg`, `handleCoins.ogg`, `handleCoins2.ogg`, `knifeSlice.ogg`, `knifeSlice2.ogg`, `metalClick.ogg`, `metalLatch.ogg`

### Impact Sounds (Kenney)

- Page: https://kenney.nl/assets/impact-sounds
- Archive: https://kenney.nl/media/pages/assets/impact-sounds/87b4ddecda-1677589768/kenney_impact-sounds.zip
- Licence: Creative Commons Zero (CC0 1.0), stated on the page and in `License.txt` inside the archive: "License (Creative Commons Zero, CC0) http://creativecommons.org/publicdomain/zero/1.0/"
- Files taken (59): `impactBell_heavy_000.ogg`, `impactBell_heavy_001.ogg`, `impactBell_heavy_002.ogg`, `impactGlass_light_000.ogg`, `impactGlass_light_002.ogg`, `impactGlass_light_004.ogg`, `impactMetal_heavy_000.ogg`, `impactMetal_heavy_002.ogg`, `impactMetal_heavy_004.ogg`, `impactMetal_light_000.ogg`, `impactMetal_light_002.ogg`, `impactMining_000.ogg`, `impactMining_001.ogg`, `impactMining_002.ogg`, `impactMining_003.ogg`, `impactMining_004.ogg`, `impactPlank_medium_000.ogg`, `impactPlank_medium_002.ogg`, `impactPlank_medium_003.ogg`, `impactPlank_medium_004.ogg`, `impactPlate_heavy_000.ogg`, `impactPlate_heavy_001.ogg`, `impactPlate_heavy_002.ogg`, `impactPlate_heavy_003.ogg`, `impactPlate_heavy_004.ogg`, `impactPlate_medium_000.ogg`, `impactPlate_medium_001.ogg`, `impactPlate_medium_003.ogg`, `impactPunch_heavy_000.ogg`, `impactPunch_heavy_001.ogg`, `impactPunch_heavy_002.ogg`, `impactPunch_heavy_003.ogg`, `impactPunch_heavy_004.ogg`, `impactPunch_medium_000.ogg`, `impactPunch_medium_001.ogg`, `impactPunch_medium_002.ogg`, `impactSoft_heavy_000.ogg`, `impactSoft_heavy_001.ogg`, `impactSoft_heavy_002.ogg`, `impactSoft_heavy_003.ogg`, `impactSoft_heavy_004.ogg`, `impactSoft_medium_000.ogg`, `impactSoft_medium_001.ogg`, `impactSoft_medium_002.ogg`, `impactSoft_medium_003.ogg`, `impactWood_heavy_000.ogg`, `impactWood_heavy_001.ogg`, `impactWood_heavy_002.ogg`, `impactWood_heavy_003.ogg`, `impactWood_light_000.ogg`, `impactWood_light_001.ogg`, `impactWood_light_002.ogg`, `impactWood_light_003.ogg`, `impactWood_light_004.ogg`, `impactWood_medium_000.ogg`, `impactWood_medium_001.ogg`, `impactWood_medium_002.ogg`, `impactWood_medium_003.ogg`, `impactWood_medium_004.ogg`

### Interface Sounds (Kenney)

- Page: https://kenney.nl/assets/interface-sounds
- Archive: https://kenney.nl/media/pages/assets/interface-sounds/fa43c1dd4d-1677589452/kenney_interface-sounds.zip
- Licence: Creative Commons Zero (CC0 1.0), stated on the page and in `License.txt` inside the archive: "License (Creative Commons Zero, CC0) http://creativecommons.org/publicdomain/zero/1.0/"
- Files taken (6): `click_002.ogg`, `click_003.ogg`, `confirmation_002.ogg`, `error_004.ogg`, `maximize_008.ogg`, `open_002.ogg`

## Generated music

Made for this game with Google Lyria 3 through OpenRouter (`google/lyria-3-pro-preview` for the loops, `google/lyria-3-clip-preview` for the short cues and the night horn). Prompts are in `spike/art/src/music.ts`; they name no composer, game or work. All are instrumental.

## Synthesized sounds

The swishes, bow twang, thumps, rumble, snarl, the mage bolt and its burst, the healing chime, the sheep, the bat (wing beat, bite squeal and pack chitter), the lightning and the fireball of the mage with its landing, and both ambience beds (`ambience.day`, `ambience.night`) are synthesized from scratch in `spike/art/src/synth.ts`; no third-party material.
