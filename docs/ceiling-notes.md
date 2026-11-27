# Where the speed limit is — numbers so far (2026-10-06, impl/app after d89d0614)

Unfinished: the measuring was put aside for a more urgent task. What is here was measured; what is
missing is listed at the end.

How to repeat: `sh e2e/docker.sh ceiling` (browser, about 4 minutes) and
`npx vitest run --config measure/vitest.config.ts` (rules alone, about 1 minute; `OUT=file` writes the lines to a file).

## The rules alone (Node, one core of the build machine, no screen)

Last night of «Зелёный брод», the defence the sensible bot has built by then (18 of the player's units,
15 buildings, mended after every step), N enemies of the night's own kinds kept alive on the field.
A step is 1/30 s of the game: 33.3 ms are there for it at the game's pace; a frame at 60 a second has 16.7 ms for everything.

| enemies on the field | step, median | 95th | worst |
|---|---|---|---|
| 200 | 0.81 ms | 1.03 | 4.48 |
| 400 | 2.33 ms | 2.89 | 6.05 |
| 800 | 7.20 ms | 9.84 | 13.96 |
| 1600 | 25.27 ms | 28.59 | 31.97 |

The time grows with the square of the number (twice the enemies — about three to three and a half times the step).
What tops the profile at 800 and at 1600: `separate` in `src/sim/movement.ts` (the units pushing each
other apart, every pair looked at) — 52% and 60% of the time; then `step` itself 8–10% (the lists it
filters and maps), the garbage collector 5–6%, `dist` 4–5%, `bless`, `decide`, `watchStuck` 2–4% each.

The game today never has more than 150 enemies in a whole night (`maxNightEnemies`), and the most seen
on the field at once in these runs is 65. At that size a step is 0.2–0.4 ms. On this machine the rules
alone hold 60 steps a second up to about 1200 enemies, and the game's own 30 up to about 1600; a phone
four to eight times slower would hold 30 steps a second at about 500–700.

## In the browser (Docker, software drawing — read this first)

The container has no video card: the picture is drawn by the processor (SwiftShader). So the time
between frames here (83–100 ms, about 11 a second, the same for an empty field and a full one) is the
cost of software drawing and says nothing about a real desk or phone. What does carry over is the
processor time the game itself spends: its own work in a frame (the steps, the scene's bookkeeping,
the panels — not the drawing) and the time of a step.

Night 10 of «Зелёный брод», normal level, the bot's defence, the full picture, the whole field in view; 8 seconds each.
"As it is" is taken with two thirds of the night's enemies out; the horde when 60 are on the field or two thirds are out.
The horde's night holds 150 enemies in all, but they come over the whole night: 40–65 were on the field at once.

| | enemies / units on the field | between frames: median / 95th / worst | the game's own work in a frame: median / 95th / worst | a step: median / 95th / worst | scene objects |
|---|---|---|---|---|---|
| desk 1440×900, as it is | 26 / 44 | 83 / 200 / 267 ms | 1.2 / 2.8 / 4.0 ms | 0.2 / 0.3 / 1.1 ms | 439 |
| desk, horde | 42 / 58 | 83 / 167 / 217 | 1.4 / 3.2 / 31.8 | 0.2 / 0.5 / 0.7 | 509 |
| desk, horde + order + bats | 50 / 67 | 100 / 183 / 317 | 1.5 / 4.2 / 9.1 | 0.3 / 0.4 / 0.5 | 605 |
| phone 844×390 at 3×, as it is | 26 / 44 | 100 / 283 / 383 | 1.5 / 5.3 / 14.6 | 0.2 / 0.4 / 1.5 | 434 |
| phone, horde | 41 / 57 | 83 / 167 / 183 | 1.6 / 5.7 / 22.5 | 0.2 / 0.4 / 1.5 | 508 |
| phone, horde + order + bats | 48 / 66 | 83 / 167 / 200 | 1.4 / 4.0 / 24.3 | 0.2 / 0.4 / 0.5 | 608 |
| phone, processor 4× slower, as it is | 23 / 41 | 83 / 167 / 200 | 6.1 / 16.4 / 23.8 | 0.4 / 1.7 / 12.4 | 441 |
| phone 4× slower, horde | 38 / 54 | 83 / 200 / 233 | 6.8 / 11.0 / 15.4 | 0.3 / 1.6 / 4.5 | 507 |
| phone 4× slower, horde + order + bats | 47 / 63 | 83 / 183 / 300 | 6.5 / 15.7 / 25.1 | 0.4 / 2.8 / 12.8 | 594 |

An earlier pass of the last row's loadout with 65 enemies on the field: own work 1.2 / 1.6 / 1.7 ms on the desk and 4.0 / 6.8 / 7.1 ms on the slowed phone.

What it shows: with the heaviest loadout the game's own processor work is about 1.5 ms of a 16.7 ms frame
on this machine and about 6.5 ms on a processor four times slower (95th: 16 ms — at the edge of a frame there).
The rules are a fifth of that or less; the rest is the scene's bookkeeping and the panels.
What it does not show: how long a video card takes to draw 600 objects with shadows and rings at 3× — that
needs a real device (the game's own readout in the pause screen, or a profile from the owner's phone).

Seen on the way, and traced on 2026-10-07: at 11 frames a second the battle made 6–16 steps a second
instead of 30. The steps were counted from the engine's own figure of a frame's time, which it smooths
over ten frames and cuts to a sixtieth of a second for 120 frames after the window is come back to (and
whenever the page is not in focus). They are now counted from the real time between frames; a frame owes
at most 8 steps (267 ms) times the speed, so the pace holds down to about 4 frames a second and a long
stall costs one such frame. `sh e2e/docker.sh pace` (in the default set), processor slowed 4 and 6 times,
15 and 10 frames a second, just after a return to the window: before 7.2 and 5.1 steps a second at ×1,
14.8 and 10.2 at ×2; after 30.2 and 30.1, 60.0 and 59.8. Not changed: the lessons' timers and the watch
that lowers the picture's quality still read the engine's figure.

## What is held

As a battle begins: 90–100 scene objects, 183–195 textures, 75–87 nodes of the page, heap 68–77 MB.
In the thick of night 10 (after the bot played nine nights without the picture): 430–610 objects — per
unit about a figure, a shadow and a ring (167 shadows and 136 rings for 60–67 units: more than one each,
not looked into); textures the same 190–195; heap the same 68–77 MB (97 MB once on the slowed phone).
Not measured: ten nights played with the picture on, which is what would show a leak.

## What is fetched (no cache; sizes as the check's server sends them, not compressed)

Measured by `sh e2e/docker.sh firstload` (a check of the default set, about 2.5 minutes; `ceiling` prints the same numbers).

Before (2026-10-06): the page sent for everything at once — 270 requests, 23.8 MB (pictures 20.5 MB, code
1.84 MB, the title's music 1.84 MB, sounds 0.53 MB), the list of lands among them. The first battle added:
«Зелёный брод» 7 requests, 3.9 MB (music); the second land 9 requests, 6.8 MB; the third 9 requests, 7.7 MB.

Now (2026-10-07):

- The first screen sends for 11 requests, 2.62 MB: code 1.89 MB (0.5 MB gzipped), pictures 0.67 MB (the
  three levels of the castle and the three pictures of the cards), the page, the styles, the list of art.
  The check holds it to 3.6 MB in all, and its pictures to 10 files and 1.2 MB.
- Behind it, by itself, in this order: the ground of the first land; what a battle cannot begin without
  (buildings, standing figures, marks: 4.9 MB); the sheets of walking and striking of the king, of the
  squads anyone may build and of the enemies of the first three nights; the signs of perks and mutations;
  the other sheets. Six at a time. The sounds and the title's music start when the first screen's own
  pictures are in. In all the same 271 requests, 24.8 MB.
- «В бой» when all that has come: «Зелёный брод» adds 7 requests, 3.9 MB (music); the second land 9
  requests, 6.8 MB (its ground 1.9, music 4.9); the third 9 requests, 7.7 MB (its ground 2.9, music 4.8). No veil.
- «В бой» the moment the list shows: the battle waits for its ground, buildings and standing figures
  under a veil that counts («Загружаем землю… 86%»), shown only if the wait is longer than half a second;
  the sheets come during the first day. From the opening of the page to the field: 20–24 MB have come by
  then on this machine, because the line is faster than the page; what the battle waits for is about 8 MB.
- A line of 4 Mbit/s: the list of lands in about 5 s, whole in 6.5 s (with the ground still in the first
  screen it was 14–18 s); a battle asked for at once waits about half a minute under the veil — its
  pictures share the line with the music.
- A returning player (the worker kept the game): 270 answers, none past the worker; no veil, whether
  «В бой» is pressed a moment after the list shows or at once (on a busy machine the second case did
  show the veil once, for the time the kept pictures took to be read).

The times here are of a container that draws in software on a shared machine: they say which is longer, not how long.

## The three cheapest things that would raise the ceiling

1. Done on 2026-10-07 (see «What is fetched»): the first screen sends for its own pictures only. What is
   left of it: the code is one file of 1.89 MB, and the figures are 159 separate files (atlases would cut
   the requests, not the bytes).
2. `separate` looks at every pair of units. A grid of cells (look only at the neighbours) makes it grow
   in line with the number, not its square: the rules would then hold several times more units. It is the
   core's code and must not change a single outcome (the order of pairs has to stay), so it needs the
   replay fixtures as the proof. Not needed while a night is held to 150.
3. Done on 2026-10-07: the slow motion at low frame rates (see above).

## Not done

- Ten nights with the picture on, and the memory after them.
- The numbers were taken once; no repeats, so the worst values are single events.
- No real device, no video card.
- The first battle's fetches were given 6 seconds; music that came later is not counted.
