# Acceptance criteria

Every criterion from the brief, with an ID, what it means in this game, the phase that delivers it, and how it is proved. Rows marked **adapted** do not fit a board game literally; the third column says how they are met.

Status lives in `docs/STATUS.md`, not here. Proof types: **unit** (Vitest), **e2e** (Playwright), **device** (measured on a reference device from PRD section 6), **review** (screenshot or code check, recorded in `docs/QA.md`).

## 1. 3D rendering and visual quality

| ID | Criterion | In Juragan | Phase | Proof |
|---|---|---|---|---|
| AC-1.1 | Render with Three.js WebGLRenderer | `WebGLRenderer`, three 0.187.0 | 04 | review |
| AC-1.2 | No missing textures, broken materials or artifacts | No 404s, no shader errors in the console, asset gallery at `?scene=gallery` | 04 | e2e, review |
| AC-1.3 | Ambient, directional and point lighting | Hemisphere, sun/moon with shadows, up to 4 Pasar Malam lanterns | 04 | review |
| AC-1.4 | Shadows without flicker or acne | Tight shadow frustum, tuned bias and normalBias, texel snapping | 04 | device, review |
| AC-1.5 | PBR materials where appropriate | Standard for wood and buildings; Physical with clearcoat for enamel and dice | 04 | review |
| AC-1.6 | Correct perspective, FOV and clipping planes | FOV 35–50 by aspect ratio; near 0.1 or more; far set to scene size | 04 | review |
| AC-1.7 | Consistent position, rotation and scale | 1 unit = 1 tile; applied transforms in every GLB; pivots at ground centre | 04 | unit |
| AC-1.8 | Consistent look across resolutions | Screenshots at 360×800, 768×1024, 1366×768, 1920×1080, 2560×1440 | 09 | e2e |
| AC-1.9 | Post-processing without significant slowdown | Costs 2.5 ms or less at Tinggi, off at Rendah | 09 | device |
| AC-1.10 | No z-fighting, clipping or stretched textures | Decals lifted or polygon-offset; checked at closest and farthest zoom | 04 | review |

## 2. Performance

| ID | Criterion | In Juragan | Phase | Proof |
|---|---|---|---|---|
| AC-2.1 | Stable 60 FPS on desktop | Median 60 and at most 1% of the frames late, which means one tick of the display or more, stress scene, Vivobook at Sedang. Roni changed this on 2026-12-24 from "95th-percentile frame time 16.7 ms or less": on a screen of 60 Hz the clock alone is less even than that | 09 | device |
| AC-2.2 | 30–60 FPS on mobile | 95th-percentile frame time 33.3 ms or less, stress scene, phone at Rendah | 09 | device |
| AC-2.3 | Delta time, not per-frame movement | One clock; the same animation takes equal time at 30 and 144 Hz | 04 | unit |
| AC-2.4 | No unnecessary draw calls | Budgets in PRD 5.7, asserted from `renderer.info` | 04 | e2e |
| AC-2.5 | InstancedMesh for repeated objects | Tiles, buildings, trees, lanterns, coins | 04 | review |
| AC-2.6 | Frustum culling | On by default; bounding spheres recomputed after instance updates | 04 | unit |
| AC-2.7 | Optimised geometry and textures | Triangle and texture budgets checked by `npm run assets:check` | 04 | unit |
| AC-2.8 | Texture size fits viewing distance | 1024 atlas for tiles, 512 for props, nothing above 2048 | 04 | unit |
| AC-2.9 | Dispose unused resources | `disposeTree()` on every scene change; counts return to baseline | 04 | e2e |
| AC-2.10 | No progressive leaks | 30-minute bot match: geometry and texture counts flat, heap growth under 10% after forced GC | 09 | e2e |
| AC-2.11 | Stable in intensive scenes | Stress scene in PRD 6 | 09 | device |
| AC-2.12 | Initial load 5 s or less | Menu usable within 5 s on a 10 Mbps, 40 ms profile, cold cache | 09 | e2e |
| AC-2.13 | No sustained severe drops | No run of 30 or more frames above twice the target frame time | 09 | device |

## 3. Mechanics and physics

| ID | Criterion | In Juragan | Phase | Proof |
|---|---|---|---|---|
| AC-3.1 | Movement responds to input | **Adapted.** Board: tokens move by dice. Plaza: direct control, visible response within 100 ms | 05, 08 | e2e |
| AC-3.2 | Collision between players, objects, boundaries | **Adapted.** Dice against tray and each other; Plaza tokens against tokens, props and fence | 05, 08 | unit |
| AC-3.3 | Gravity, jumping, acceleration | **Adapted.** Dice gravity; Plaza jump and acceleration | 05, 08 | unit |
| AC-3.4 | Nothing passes through solids | Continuous collision detection on dice and tokens; 1,000-throw and wall-ramming tests | 05, 08 | unit |
| AC-3.5 | Physics independent of frame rate | Fixed 1/60 s step; same result at 30, 60 and 144 Hz | 05, 08 | unit |
| AC-3.6 | Win and lose conditions | Last solvent player, or net worth at the cap; bankruptcy; ties | 02 | unit |
| AC-3.7 | NPC behaviour follows its logic | **Adapted.** Bots choose only from `legalActions`; 10,000 bot matches with no illegal move or stall | 02 | unit |
| AC-3.8 | Collectibles and rewards | Salary, pot, cards; cosmetic coins in the Plaza | 02, 08 | unit |
| AC-3.9 | Menu, gameplay, pause, game over transitions | Typed state machine; impossible transitions rejected | 03, 06 | unit, e2e |

## 4. Controls

| ID | Criterion | In Juragan | Phase | Proof |
|---|---|---|---|---|
| AC-4.1 | Keyboard | Space or Enter: main action. Arrows: browse tiles. B build, T trade, M map view, Esc menu. Plaza: WASD and Space | 06 | e2e |
| AC-4.2 | Mouse camera and interaction | Drag to orbit, wheel to zoom, click a tile for its deed | 06 | e2e |
| AC-4.3 | Touch | Drag, pinch, tap; Plaza stick and jump button; targets 44 px or larger | 06, 08 | e2e, device |
| AC-4.4 | No stuck input after focus loss | Clear all keys and pointers on `blur`, `visibilitychange`, `pointercancel` | 06 | e2e |
| AC-4.5 | Shortcuts do not fight the browser | Never intercept Ctrl, Alt or Meta combinations; ignore keys while typing | 06 | e2e |
| AC-4.6 | Responsive under heavy rendering | Input to visible feedback 100 ms or less in the stress scene | 09 | device |
| AC-4.7 | Configurable | Key rebinding, camera sensitivity, invert | 06 | e2e |
| AC-4.8 | Clear instructions | First-match hints, a Kontrol page, key labels on buttons for desktop | 06 | review |

## 5. Camera and animation

| ID | Criterion | In Juragan | Phase | Proof |
|---|---|---|---|---|
| AC-5.1 | Smooth camera | Frame-rate independent damping; no shake while following | 04 | review |
| AC-5.2 | Interpolated transitions | Eased moves between table, follow, tile and dice views; any input interrupts | 04 | unit |
| AC-5.3 | Smooth player animation changes | Cross-fade of about 0.15 s between clips | 05 | review |
| AC-5.4 | AnimationMixer uses delta time | Every mixer is updated from the one clock | 05 | unit |
| AC-5.5 | No wrong overlaps | One active action per token; the queue plays one event at a time | 05 | unit |
| AC-5.6 | Facing matches movement | Tokens turn toward the next tile, including corners | 05 | unit |
| AC-5.7 | Camera stays out of geometry | Polar, distance and target limits; stays above the table | 04 | unit |
| AC-5.8 | Animation in sync with game state | After the queue empties, scene and snapshot match, checked in every e2e match | 05 | e2e |

## 6. Interface

| ID | Criterion | In Juragan | Phase | Proof |
|---|---|---|---|---|
| AC-6.1 | Main menu | Buat ruangan, Masuk ruangan, Latihan lawan bot, Pengaturan. Keluar and Main lagi where relevant | 06 | e2e |
| AC-6.2 | HUD shows what matters | Whose turn, cash, clock, round, main action, players | 06 | e2e |
| AC-6.3 | Health, stamina, score, timer, objectives | **Adapted.** Cash is health, turn clock is stamina and timer, net worth is score, the next action and round cap are objectives | 06 | e2e |
| AC-6.4 | Pause suspends gameplay | Stops against bots; host pause online; the menu says when the clock is still running | 06 | e2e |
| AC-6.5 | Correct results screens | Ranking equals the engine's net worth, for both ending types | 06 | e2e |
| AC-6.6 | Meaningful loading progress | Percentage by bytes, with the current stage named | 04 | e2e |
| AC-6.7 | Settings | Graphics, audio, controls, language, reduced motion; saved locally | 06 | e2e |
| AC-6.8 | Readable, not obstructing | Contrast 4.5:1 or better; the active token is never covered at 360×640 or larger | 06 | e2e |
| AC-6.9 | UI does not trigger gameplay | Pointer events on panels never reach the canvas | 06 | e2e |

## 7. Audio

| ID | Criterion | In Juragan | Phase | Proof |
|---|---|---|---|---|
| AC-7.1 | Music follows state | Menu, afternoon, night, results; cross-faded | 07 | review |
| AC-7.2 | Effects at the right events | Mapped one to one from engine events | 07 | unit |
| AC-7.3 | Volume configurable | Master, music, effects, mute | 07 | e2e |
| AC-7.4 | Autoplay rules respected | Audio starts only after the first tap or key; no console warnings | 07 | e2e |
| AC-7.5 | Suspends with the game | Fades out on pause and hidden tab, resumes afterwards | 07 | e2e |
| AC-7.6 | No uncontrolled overlap | Per-sound voice limit and minimum gap; 16 voices in total | 07 | unit |

## 8. Loading and assets

| ID | Criterion | In Juragan | Phase | Proof |
|---|---|---|---|---|
| AC-8.1 | Loading does not block the app | Menu first, board next, Rapier and audio last | 04 | e2e |
| AC-8.2 | GLTF/GLB loads correctly | All models are GLB and pass the glTF validator | 04 | unit |
| AC-8.3 | Material and texture references resolve | Gallery scene shows every asset; no placeholder materials | 04 | e2e |
| AC-8.4 | Progress reflects real status | Same source as AC-6.6; never reaches 100% early | 04 | unit |
| AC-8.5 | Failed requests handled | Three tries with backoff, then a stand-in shape and a retry button | 04 | e2e |
| AC-8.6 | Compression where useful | Meshopt for geometry; KTX2 for textures of 1024 or larger, WebP below | 04 | unit |
| AC-8.7 | Caching | Hashed files `immutable` for a year; HTML revalidated; second visit downloads under 100 kB | 01, 09 | e2e |
| AC-8.8 | Release unused assets | Reference-counted cache; Plaza assets released when a match starts | 04, 08 | e2e |

## 9. Compatibility

| ID | Criterion | In Juragan | Phase | Proof |
|---|---|---|---|---|
| AC-9.1 | Chrome, Firefox, Edge, Safari | Full match on Chromium, Firefox and WebKit, plus real Safari | 09 | e2e, device |
| AC-9.2 | Detect WebGL | WebGL 2 check before loading the scene | 04 | e2e |
| AC-9.3 | Fallback message | Explains the problem and what to try | 04 | e2e |
| AC-9.4 | Resize updates renderer and camera | `ResizeObserver`; correct aspect ratio | 04 | e2e |
| AC-9.5 | Pixel ratio managed | Capped by quality level, reduced when frames are slow | 04 | unit |
| AC-9.6 | Fullscreen | Button in the HUD; hidden where unsupported, such as iPhone Safari | 06 | e2e |
| AC-9.7 | Orientation changes | Both layouts work; rotation mid-match keeps state | 06 | e2e |
| AC-9.8 | Context loss and restore | Rebuild the scene from the store without reloading the page | 09 | e2e |

## 10. Security and stability

| ID | Criterion | In Juragan | Phase | Proof |
|---|---|---|---|---|
| AC-10.1 | Assets from trusted sources | Everything self-hosted, enforced by Content Security Policy | 01 | e2e |
| AC-10.2 | User input validated | Nickname, room code, bids and trades: zod on both ends | 03 | unit |
| AC-10.3 | Server-side validation | Every action passes `legalActions` on the server | 03 | unit |
| AC-10.4 | Client state is not authoritative | Server rolls; a modified client cannot change cash, dice or position | 03 | unit |
| AC-10.5 | WSS/HTTPS only | Same-origin WSS; other origins rejected | 03 | unit |
| AC-10.6 | Network failure does not crash rendering | Reconnect with backoff while the scene keeps drawing | 05 | e2e |
| AC-10.7 | Tab suspension and resumption | On return: resync, snap to state, no burst of old animation | 05 | e2e |
| AC-10.8 | No critical errors or unhandled exceptions | Every e2e test fails on `pageerror` or `console.error` | 01 | e2e |

## 11. Testing

| ID | Criterion | How | Phase | Proof |
|---|---|---|---|---|
| AC-11.1 | From first load to completion | Two real browser contexts play Cepat to the results screen | 06 | e2e |
| AC-11.2 | All movement and interaction | One test per action type and tile type | 06 | e2e |
| AC-11.3 | Collision edge cases | Corners, two dice stacked, four tokens pushing one | 08 | unit |
| AC-11.4 | High object counts | Stress scene | 09 | device |
| AC-11.5 | 30-minute sessions | Four-bot soak at normal speed | 09 | e2e |
| AC-11.6 | Resize and orientation | Mid-turn and mid-animation | 09 | e2e |
| AC-11.7 | Context loss | `WEBGL_lose_context` mid-turn | 09 | e2e |
| AC-11.8 | Asset failures and network interruptions | Blocked GLB, offline for 5 s and for 70 s, server restart | 09 | e2e |
| AC-11.9 | Keyboard, mouse, touch | The full match once with each | 09 | e2e |
| AC-11.10 | No critical bugs before release | Zero open critical or high items in `docs/QA.md` | 10 | review |

## 12. Definition of done

| ID | Criterion | Satisfied when |
|---|---|---|
| AC-12.1 | Core mechanics work | All of section 3, plus AC-11.1 and AC-11.2 |
| AC-12.2 | Visual standard met | Section 1, and Roni approves the phase 10 screenshots |
| AC-12.3 | Performance targets met | AC-2.1, 2.2, 2.11, 2.12, 2.13 with numbers in `docs/PERF.md` |
| AC-12.4 | No progressive leaks | AC-2.10 |
| AC-12.5 | Controls work | Section 4 |
| AC-12.6 | Physics and collisions pass QA | AC-3.2 to 3.5, AC-11.3 |
| AC-12.7 | Responsive behaviour | AC-1.8, 9.4, 9.7 |
| AC-12.8 | Browser compatibility | AC-9.1 |
| AC-12.9 | No critical or high bugs | AC-11.10 |
| AC-12.10 | Loading, pause, restart, victory, game over | AC-6.1, 6.4, 6.5, 6.6 on the production URL |
