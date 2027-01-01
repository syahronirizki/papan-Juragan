# Performance

Frames per second count only when measured on a real device (PRD section 6). The numbers under "Budgets" come from the browser tests and say nothing about speed.

## Frames per second, measured by Roni

All three devices are measured, and all meet their targets. Add `?bench` to the address of the game: for 60 seconds it draws the reference scene of PRD section 6 (4 players, 26 tiles owned, 40 building levels, night, dice in motion), then measures the effects on the graphics card where the browser allows that, asks for five taps, and shows a text to copy. Keep the page in front all the time; if it was hidden, it says so and measures again. Laptops plugged in, window maximised, other programs closed. The screen of the Vivobook has 1920×1200 pixels at 60 Hz, a little more to draw than the 1920×1080 of the PRD.

| Device | Address | For |
|---|---|---|
| ASUS Vivobook M1405YA, Chrome | `https://papan-juragan.pages.dev/?bench&quality=sedang` | AC-2.1, 2.11, 2.13, 4.6, 11.4 |
| ASUS Vivobook M1405YA, Chrome | `https://papan-juragan.pages.dev/?bench&quality=tinggi` | AC-1.9: effects cost 2.5 ms or less |
| MacBook Air M2/M3, Safari | `https://papan-juragan.pages.dev/?bench&quality=tinggi` | PRD section 6: 60 FPS |
| iPhone, Chrome | `https://papan-juragan.pages.dev/?bench&quality=rendah` | AC-2.2, 2.13, 4.6 |

| Device | Level | Median FPS | p95 | p99 | Longest slow run | Effects | Taps | Date |
|---|---|---|---|---|---|---|---|---|
| ASUS Vivobook M1405YA, Chrome 159 | Sedang | 59.9 | 17.2 ms | 17.4 ms | none | 1.5 ms | 184, 24, 30, 17, 31 ms | 2026-12-24 |
| ASUS Vivobook M1405YA, Chrome 159 | Tinggi | 59.9 | 17.1 ms | 17.3 ms | none | 2.9 ms | 178, 14, 31, 25, 20 ms | 2026-12-24 |
| The same after the first two changes for speed | Sedang | 59.9 | 17.1 ms | 17.4 ms | none | 1.2 ms | 24, 23, 18, 24, 20 ms | 2026-12-24 |
| The same after the first two changes for speed | Tinggi | 59.9 | 17.1 ms | 17.3 ms | none | 2.8 ms | 26, 34, 32, 23, 29 ms | 2026-12-24 |
| The same after the third change for speed | Tinggi | 59.9 | 17.1 ms | 17.3 ms | none | 1.9 ms | 31, 21, 29, 24, 23 ms | 2026-12-24 |
| MacBook Air M2/M3, Safari 27.2 | Tinggi | 58.8 | 17.0 ms | 18.0 ms | 1 picture | not told | 134, 33, 36, 35, 50 ms | 2026-12-24 |
| The same once more | Tinggi | 58.8 | 18.0 ms | 18.0 ms | 1 picture | not told | 39, 34, 50, 33, 51 ms | 2026-12-24 |
| iPhone (model?), iOS 27.2.1, Chrome 159 | Rendah | 58.8 | 17.0 ms | 18.0 ms | none | off | 53, 28, 48, 30, 49 ms | 2026-12-24 |

A screen of 60 Hz shows a picture every 16.67 ms, and browsers round the time of a frame to 0.1 ms. A game that never misses a frame can therefore still measure a p95 above 16.7 ms, which is what AC-2.1 asked for at first. The page also counts how many frames came late, which tells the two apart.

That is what the Vivobook shows. In five minutes and 18,004 pictures one came late. At last a picture took 1.0 ms of the processor and 5.8 ms of the graphics card at Sedang, 1.1 and 6.9 ms at Tinggi, out of 16.7 ms. The heavier level never has the higher p95, so 17.1 ms is the unevenness of the clock and not the work. Roni therefore decided on 2026-12-24 that AC-2.1 counts late frames: at most 1%. `?bench` still shows p95 with the old target.

The iPhone and Safari give times in whole milliseconds, so a picture of 16.7 ms counts as 17 and the median as 58.8. The iPhone drew 3,606 pictures in 60 seconds and the MacBook 3,596 and 3,597, which is 60 a second. On the MacBook seven of these 7,193 pictures came late, 0.1%. Chrome on an iPhone uses the engine of Safari, but it is not Safari, so AC-9.1 still needs the MacBook. At Rendah a picture counts as late from 50 ms on, because the target there is 33.3 ms. PRD section 6 named an Android phone at first; Roni chose the iPhone on 2026-12-24. No Android phone was measured, and a cheap one can be a good deal slower.

The first tap on the MacBook took 134 ms once, limit 100. Three more runs gave 78, 68 and 39 ms: two of 5 seconds (`?bench=5`) and one of 60, like the slow one, so the long wait before the tap is not the reason. All other taps took 32 to 51 ms. The bench does nothing on a tap but wait for two pictures, and the cause of the one slow tap is not known. AC-4.6 counts as met, with one of 20 taps on the MacBook over the limit.

On the laptop two numbers were too high at first: the first tap (184 and 178 ms, limit 100), and the effects at Tinggi (2.9 ms, limit 2.5). Both are solved, see "Changes for speed".

## Budgets

The stress scene: 4 players, 26 tiles owned, 40 building levels, night, dice in motion. Measured again on 2026-12-26, after patch 1.0.6, with the same figures as on 2026-12-24, by `e2e/scene.spec.ts`, "AC-2.4 AC-9.5 the stress scene fits the budget of level …", on a screen with three device pixels to a point.

| Level | Draw calls | Triangles | Pixel ratio | Texture memory |
|---|---|---|---|---|
| Tinggi | 72 of 150 | 84,847 of 250,000 | 2 | 23.2 of 96 MB |
| Sedang | 58 of 120 | 84,833 of 160,000 | 1.5 | 11.2 of 64 MB |
| Rendah | 33 of 80 | 52,262 of 90,000 | 1 | 7.2 of 32 MB |

As much as Klasik can have on its board of 40 tiles, since patch 1.0.10: all 28 pieces of land owned, 12 hotels and 32 houses. The limits are the same. Measured on 2026-12-31 by the same file, "the most that can stand on the board in Klasik fits the budget of level …".

| Level | Draw calls | Triangles | Texture memory |
|---|---|---|---|
| Tinggi | 73 | 73,159 | 23.2 MB |
| Sedang | 59 | 73,145 | 11.2 MB |
| Rendah | 34 | 49,420 | 7.2 MB |

As much as Normal can have since patch 1.0.14, when a Landmark may stand on every city: all land owned, one building of every kind and a Mal on each other city, because a Mal has more triangles than a Landmark. The limits are the same. Measured on 2027-01-01 by the same file, "the most that can stand on the board in Normal fits the budget of level …":

| Level | Draw calls | Triangles | Texture memory |
|---|---|---|---|
| Tinggi | 74 | 118,235 | 23.2 MB |
| Sedang | 60 | 118,221 | 11.2 MB |
| Rendah | 34 | 68,966 | 7.2 MB |

The total of the dice and its smoke, since patch 1.0.6, add at most ten draw calls for less than a second. In a match with them in sight it was 66 on a computer at Tinggi, 52 on a phone at Sedang and 26 on a phone lying down at Rendah.

The Plaza may have 60 draw calls. The highest numbers in 24 views all around with four tokens and every shadow drawn, from `e2e/plaza.spec.ts`, "at most 60 draw calls with everybody there and everything in view": 60 draw calls and 46,037 triangles at Tinggi on 2026-12-24.

Draw calls and triangles include shadows and effects. Texture memory covers loaded textures, reflections and the shadow map. Frame buffers are left out, because they depend on the size of the window.

## Downloads

Compressed sizes on 2026-12-23. The limits are 1.5 MB before the menu works and 5 MB before the first roll.

| Step | What | Size |
|---|---|---|
| Before the menu works | Page, script, styles, fonts | about 0.1 MB |
| Before the board shows | three.js, effects, loaders, 31 models and textures. Since patch 1.0.11 the lettering takes 0.41 MB instead of 1.0 MB | about 1.2 MB |
| Before the first roll | The same and the recorded throws of the dice (0.08 MB, in the background). Before patch 1.0.11 this was the physics engine, 1.65 MB | about 1.3 MB in total |
| On entering the Plaza | Six models and the physics engine | about 1.6 MB, 0.17 MB of it models |

## The Plaza over a slow line

Four browsers on one computer walk at the same time, each with 150 ms added in both directions (`e2e/plaza.spec.ts`, "four players see each other move without jumps or stalls …"). On 2026-12-24 no token moved more than 0.03 units farther between two pictures than twice the walking speed allows, which is how fast a late token may catch up, and none stood still for longer than 118 ms, turning round included.

## Quality levels

The game starts at Tinggi, measures two seconds, and picks a level: up to 22 ms for 95 of 100 frames keeps Tinggi, up to 40 ms gives Sedang, more gives Rendah. Later it steps down after three slow seconds, first by drawing fewer pixels, then by a level. Before any step it stops drawing for a quarter of a second. If the display ticks no faster then, it is the display that is slow, as in a battery saver, and the level stays.

While nothing but the breathing of the tokens goes on, the board is drawn about 30 times a second since patch 1.0.5, on every level. That is not a slow computer, so those pictures are not judged. In 80 seconds of a practice match against three bots, with five seconds for every decision of one's own, 43.6 pictures a second were drawn instead of 60, 27% less. This counts pictures, on a laptop without a screen. What it saves of a battery is not known.

## Loading over a slow line

A line of 10 Mbps with 40 ms of delay, simulated by Chromium, against the live site on 2026-12-24 (`e2e/hardening.spec.ts`, "AC-2.12 AC-8.7 …").

| | First visit | Second visit |
|---|---|---|
| The menu can be used after | 0.7 to 0.9 s, limit 5 s | |
| The board can be seen after | 3.5 to 4.0 s | about 3 s |
| Downloaded, with everything that follows in the background | 4.98 MB in 62 files | 0.6 kB, limit 100 kB |

4.98 MB includes all sounds, which are not needed for the first roll. That leaves room below the limit of 5 MB before the first roll, but not much for more music.

Measured again on 2026-12-26 with patch 1.0.6 on the live site: the menu after 0.6 s, the board after 3.1 s, 5.09 MB in 65 files, and 0.6 kB on the second visit. Without the sounds, 1.4 MB, that is about 3.7 MB before the first roll.

Since patch 1.0.11 the lettering is packed better and the dice come as a recording. On this computer on 2026-12-31, with the same simulated line: the menu after 0.5 s, the board after 2.9 s, 3.17 MB in 75 files, and 0.5 kB on the second visit. Without the sounds that is about 1.8 MB before the first roll.

The ten largest files, as downloaded:

| File | Size |
|---|---|
| Music at night (`malam.webm`) | 351 kB |
| Music by day (`siang.webm`) | 348 kB |
| Music in the menu (`menu.webm`) | 183 kB |
| three.js (`camera.js`) | 198 kB with the compression of the local server, less on the live site |
| Music for the results (`hasil.webm`) | 144 kB |
| Interface (`main.js`) | 108 kB with the compression of the local server, less on the live site |
| Lettering of the tiles (`atlas.ktx2`), four pieces | 104 kB each |

Whoever goes to the Plaza also downloads the physics engine, about 1.4 MB.

The page fetches its scripts first, and the browser then takes them from its cache. Counted at the server on 2026-12-31: Chromium and Firefox download nothing twice, and neither does WebKit with a normal profile. A private window of WebKit keeps no cache in the test on Windows. There the scripts, styles and fonts come twice, about 0.4 MB. Whether a private tab of real Safari does the same is not known.

## Loading over a line that breaks

Until patch 1.0.10 the page asked for most files only once or three times, and for all of them at the same moment. On 2026-12-31, on a Wi-Fi that lost 13% of its packets, eight visits to the live site with an empty cache showed the board within a minute not once. `node tools/poorline.ts` imitates such a line: everything comes over one connection with a limited rate and 150 ms of delay, and now and then that connection breaks. Three visits for each line, with an empty cache:

| Line | 1.0.10 | 1.0.11 |
|---|---|---|
| 100 kB a second, a break about every 5 s | grey shapes twice, no board once | whole board after 21, 22 and 28 s |
| 100 kB a second, every 10 s | grey shapes three times | whole after 17, 17 and 18 s |
| 200 kB a second, every 5 s | grey shapes three times | whole after 10, 12 and 12 s |
| 400 kB a second, every 3 s | grey shapes three times | whole after 6 to 7 s, all three |
| 1,250 kB a second, no breaks | whole after 2.9 to 3.1 s | whole after 2.5 s |

The last line was measured in turns, two runs of three visits for each version, without the first visit of every run, when the browser itself had just been started. With 40 ms of delay instead of 150 it was 2.4 s with 1.0.10 and 1.6 to 1.7 s with a version that differs from the final one only in the check of the sizes.

The page itself and its first script, 1.5 kB, cannot be asked for again by anybody but the player. That takes about a third of a second with this delay, and a break in just that moment leaves the browser's own message or the page's link to load it again. It happened in none of these twelve visits, but in two of twelve in an earlier run.

Eight files are under way at most, and only four after something broke off for the first time. Four from the start would have made the last line slower than before, 3.5 s, because on a distant line most of the time goes into waiting for answers.

### The same over the real Wi-Fi

On 2027-01-01, right after the release, old and new page were opened side by side on the live site: eight pairs of visits, each pair started at the same moment with an empty cache, 90 seconds at most.

| Pair | 1.0.10, board after | 1.0.11, board after |
|---|---|---|
| 1 | 21.9 s | 21.8 s |
| 2 | 27.4 s | 22.8 s |
| 3 | 4.6 s | 3.4 s |
| 4 | not within 90 s | 21.7 s |
| 5 | 21.0 s | not within 90 s |
| 6 | 6.7 s | 7.2 s |
| 7 | 3.9 s | 3.4 s |
| 8 | 70.4 s | 46.9 s |

Both got the board seven times of eight. The new page was faster in five of the six pairs where both arrived, mostly by little. Until the board was there it had downloaded about 1.55 MB instead of 2.2 MB.

This line did not break, it crawled. In eight more visits, watched piece by piece, the board came every time, after 3.8 to 53 seconds. Nothing broke off and nothing was asked for again, and the line was never silent for more than 4 seconds. It carried 6 to 180 kB a second. So asking again did not matter here, only the smaller download did. The day before, the same Wi-Fi had shown no board in eight visits with 1.0.10.

## Nothing is left behind

`SOAK=30 npx playwright test e2e/soak.spec.ts`, in Chromium against the live site on 2026-12-24, after the last change for speed. Memory is read after the browser was made to clean up. The numbers are in `docs/perf`.

![Memory over thirty minutes and ten matches](perf/leaks.svg)

| | Start | End | Limit |
|---|---|---|---|
| 30 minutes, four players at normal speed, 3 matches: memory of the page | 10.24 MB | 10.90 MB, 6.4% more | under 10% |
| The same: geometries, textures, shader programs | at most 43, 25, 30 in the first ten minutes | 43, 25, 30 | no more |
| Ten matches in one tab: memory after the 2nd and the 10th | 10.21 MB | 10.59 MB, 3.7% more | under 10% |
| The same: geometries, textures, shader programs | 34, 25, 30 | 34, 25, 30 | no more |

In the last five minutes memory stayed between 10.84 and 10.95 MB. Two snapshots of a match, five minutes apart, taken before the changes for speed, show what the growth is: 230 of 270 kB are code that the browser compiled to run faster. Nothing that belongs to the game had piled up.

The first run after the changes failed: the ten matches ended with 33 geometries instead of 31. Nothing was left behind. A building goes to the graphics card when somebody builds the first one of its kind, and nobody had built every kind in the first two matches. Since then the test draws everything on the table once before it counts, which also adds the shader programs for that one picture. With one die left behind on purpose after every match it fails.

Measured again on 2026-12-31 for patch 1.0.9, on this computer and before the release, because the patch adds five models and a list of payments that grows during a match. The long test played Klasik (`SOAK_MODE=klasik`), 2 matches of it. The numbers are in `docs/perf/soak-1.0.9.json` and `docs/perf/matches-1.0.9.json`.

| | Start | End | Limit |
|---|---|---|---|
| 30 minutes of Klasik, four players at normal speed: memory of the page | 10.76 MB | 11.56 MB, 7.4% more | under 10% |
| The same: geometries, textures, shader programs | at most 49, 27, 32 in the first ten minutes | 49, 27, 32 | no more |
| Ten matches of Cepat in one tab: memory after the 2nd and the 10th | 10.83 MB | 11.25 MB, 3.9% more | under 10% |
| The same: geometries, textures, shader programs | 40, 27, 32 | 40, 27, 32 | no more |

And again on 2026-12-31 for patch 1.0.10, on this computer and before the release, because Klasik now has a board of its own that comes and goes with the match. The long test played Klasik, 2 matches of it. The numbers are in `docs/perf/soak-1.0.10.json` and `docs/perf/matches-1.0.10.json`.

| | Start | End | Limit |
|---|---|---|---|
| 30 minutes of Klasik, four players at normal speed: memory of the page | 10.89 MB | 11.43 MB, 5.0% more | under 10% |
| The same: geometries, textures, shader programs | at most 49, 27, 32 in the first ten minutes | 49, 27, 32 | no more |
| Ten matches of Cepat in one tab: memory after the 2nd and the 10th | 10.93 MB | 11.25 MB, 2.9% more | under 10% |
| The same: geometries, textures, shader programs | 40, 27, 32 | 40, 27, 32 | no more |

And on 2026-12-31 for patch 1.0.11, on this computer and before the release, because the dice play recorded throws. The long test played Klasik, 2 matches of it. The numbers are in `docs/perf/soak-1.0.11.json` and `docs/perf/matches-1.0.11.json`.

| | Start | End | Limit |
|---|---|---|---|
| 30 minutes of Klasik, four players at normal speed: memory of the page | 10.89 MB | 11.65 MB, 7.0% more | under 10% |
| The same: geometries, textures, shader programs | at most 49, 27, 32 in the first ten minutes | 49, 27, 32 | no more |
| Ten matches of Cepat in one tab: memory after the 2nd and the 10th | 10.93 MB | 11.43 MB, 4.6% more | under 10% |
| The same: geometries, textures, shader programs | 40, 27, 32 | 40, 27, 32 | no more |

And on 2027-01-01 for patch 1.0.12, again with Klasik, 2 whole matches and part of a third, while the tests in Edge ran beside it for the first minutes: `docs/perf/soak-1.0.12.json` and `docs/perf/matches-1.0.12.json`.

| | Start | End | Limit |
|---|---|---|---|
| 30 minutes of Klasik, four players at normal speed: memory of the page | 10.95 MB | 11.59 MB, 5.8% more | under 10% |
| The same: geometries, textures, shader programs | at most 49, 27, 32 in the first ten minutes | 49, 27, 32 | no more |
| Ten matches of Cepat in one tab: memory after the 2nd and the 10th | 10.99 MB | 11.41 MB, 3.8% more | under 10% |
| The same: geometries, textures, shader programs | 40, 27, 32 | 40, 27, 32 | no more |

And on 2027-01-01 for patch 1.0.13, again with Klasik, 2 whole matches and part of a third, while the tests in Edge ran beside it for the first minutes: `docs/perf/soak-1.0.13.json` and `docs/perf/matches-1.0.13.json`.

| | Start | End | Limit |
|---|---|---|---|
| 30 minutes of Klasik, four players at normal speed: memory of the page | 10.91 MB | 11.69 MB, 7.1% more | under 10% |
| The same: geometries, textures, shader programs | at most 49, 27, 32 in the first ten minutes | 49, 27, 32 | no more |
| Ten matches of Cepat in one tab: memory after the 2nd and the 10th | 10.93 MB | 11.38 MB, 4.1% more | under 10% |
| The same: geometries, textures, shader programs | 40, 27, 32 | 40, 27, 32 | no more |

And on 2027-01-01 for patch 1.0.14, again with Klasik, 2 whole matches, while the tests in other browsers ran beside it: `docs/perf/soak-1.0.14.json` and `docs/perf/matches-1.0.14.json`.

| | Start | End | Limit |
|---|---|---|---|
| 30 minutes of Klasik, four players at normal speed: memory of the page | 11.21 MB | 12.05 MB, 7.5% more | under 10% |
| The same: geometries, textures, shader programs | at most 50, 28, 32 in the first ten minutes | 50, 28, 32 | no more |
| Ten matches of Cepat in one tab: memory after the 2nd and the 10th | 10.94 MB | 11.66 MB, 6.6% more | under 10% |
| The same: geometries, textures, shader programs | 41, 28, 32 | 41, 28, 32 | no more |

Ten matches in turns, Klasik and another mode, so that the board changes every time, are in `e2e/klasik.spec.ts`: 9.48 MB after the fourth match and 9.78 MB after the tenth, 3.2% more, with 39 geometries, 25 textures and 20 shader programs both times.

## Changes for speed

The largest cost first, one change at a time. "Bench" is `?bench` on the device. "Compared" are readings of an automated browser on the graphics card of the Vivobook: they tell two versions apart and prove no target.

| Change | Before | After |
|---|---|---|
| Edges are smoothed without the depth of the scene. The effects package copied it for every picture, the whole screen, and nothing read it. The picture is the same in all of its 840,000 points at both levels | Bench 2.9 ms. Compared 6.8 ms | Compared 5.5 ms, a fifth less. Bench 2.8 ms, and the card works 0.4 ms less for a whole picture |
| The sound is set up half a second after the last press, not in the middle of the first. Making an `AudioContext` stops the page for 0.16 to 0.22 s | Bench 184 and 178 ms. Compared 159 to 224 ms | Compared 27 to 29 ms. Bench 24 and 26 ms |
| The glow of the lamps is made from half as many points each way. The finest rim of light around lit windows gets a little thinner: 0.8% of the points of a picture at night change by more than 3% | Bench 2.8 ms. Compared 3.4 ms | Compared 2.0 ms. Bench 1.9 ms |

The readings compared in the first two rows and in the third come from different moments, when the card ran at a different speed. Only the two in one row belong together.

Tried and not used: simpler smoothing and fewer steps of the glow save next to nothing. The page still stops once for up to 0.2 s, now at a moment when nobody has pressed anything for half a second. Making the sound before the first press would avoid that, but then Firefox warns in its console, which AC-7.4 rules out.
