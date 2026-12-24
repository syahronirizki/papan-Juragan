# Performance

Frames per second count only when measured on a real device (PRD section 6). The numbers under "Budgets" come from the browser tests and say nothing about speed.

## Frames per second, to be measured by Roni

Open each address while `npm run dev` runs, wait ten seconds, and read `frame` (milliseconds for one frame) and `p95` (95 of 100 frames are at least this fast) in the panel at the top right. 16.7 ms is 60 FPS, 33.3 ms is 30 FPS. The window should be maximised and the laptop plugged in.

- http://localhost:8788/?scene=stress&quality=tinggi
- http://localhost:8788/?scene=stress&quality=sedang
- http://localhost:8788/?scene=stress&quality=rendah

| Device | Screen | Level | frame | p95 | Target | Date |
|---|---|---|---|---|---|---|
| ASUS Vivobook M1405YA, Chrome | 1920×1080 | Tinggi | | | none | |
| ASUS Vivobook M1405YA, Chrome | 1920×1080 | Sedang | | | 60 FPS | |
| ASUS Vivobook M1405YA, Chrome | 1920×1080 | Rendah | | | none | |
| MacBook Air M2/M3, Safari | | Tinggi | | | 60 FPS | |
| Roni's Android phone (model?) | | Rendah | | | 30 FPS | |

## Budgets

The stress scene: 4 players, 26 tiles owned, 40 building levels, night, dice in motion. Measured again on 2026-12-24 by `e2e/scene.spec.ts`, "AC-2.4 AC-9.5 the stress scene fits the budget of level …", on a screen with three device pixels to a point.

| Level | Draw calls | Triangles | Pixel ratio | Texture memory |
|---|---|---|---|---|
| Tinggi | 74 of 150 | 84,849 of 250,000 | 2 | 23.2 of 96 MB |
| Sedang | 58 of 120 | 84,833 of 160,000 | 1.5 | 11.2 of 64 MB |
| Rendah | 33 of 80 | 52,262 of 90,000 | 1 | 7.2 of 32 MB |

The Plaza may have 60 draw calls. The highest numbers in 24 views all around with four tokens and every shadow drawn, from `e2e/plaza.spec.ts`, "at most 60 draw calls with everybody there and everything in view": 60 draw calls and 46,037 triangles at Tinggi on 2026-12-24.

Draw calls and triangles include shadows and effects. Texture memory covers loaded textures, reflections and the shadow map. Frame buffers are left out, because they depend on the size of the window.

## Downloads

Compressed sizes on 2026-12-23. The limits are 1.5 MB before the menu works and 5 MB before the first roll.

| Step | What | Size |
|---|---|---|
| Before the menu works | Page, script, styles, fonts | about 0.1 MB |
| Before the board shows | three.js, effects, loaders, 24 models and textures | about 1.8 MB |
| Before the first roll | The same and the physics engine (1.65 MB, in the background) | 3.56 MB in total |
| On entering the Plaza | Six models and the physics engine once more, for the page itself | about 1.8 MB, 0.17 MB of it models |

## The Plaza over a slow line

Four browsers on one computer walk at the same time, each with 150 ms added in both directions (`e2e/plaza.spec.ts`, "four players see each other move without jumps or stalls …"). On 2026-12-24 no token moved more than 0.03 units farther between two pictures than twice the walking speed allows, which is how fast a late token may catch up, and none stood still for longer than 118 ms, turning round included.

## Quality levels

The game starts at Tinggi, measures two seconds, and picks a level: up to 22 ms for 95 of 100 frames keeps Tinggi, up to 40 ms gives Sedang, more gives Rendah. Later it steps down after three slow seconds, first by drawing fewer pixels, then by a level. Before any step it stops drawing for a quarter of a second. If the display ticks no faster then, it is the display that is slow, as in a battery saver, and the level stays.
