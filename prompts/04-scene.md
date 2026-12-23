# Phase 04: Board, light, camera, loading

**Goal:** the world of the game, looking right and inside budget, before any match logic touches it.

**Read:** PRD section 4, 5.7, section 6. **Delivers:** AC-1.1 to 1.7, 1.10, 2.3 to 2.9, 5.1, 5.2, 5.7, 6.6, 8.1 to 8.6, 8.8 (cache), 9.2 to 9.5.

## Design first

Use the design skill from `docs/TOOLING.md`. Before modelling, show Roni a one-page style frame: the enamel tile, one building at all four levels, and the palette at afternoon, dusk and night. Continue once he approves it.

## Build

1. **Render core**: renderer, one clock, resize handling, quality levels with the start-up benchmark, automatic step-down when the 95th-percentile frame time stays over budget for 3 s, and a WebGL 2 check with a fallback page.
2. **Asset pipeline** in `tools/assets`: author models as code with `@gltf-transform/core`, export GLB, compress with Meshopt, textures as KTX2 or WebP. Host the decoders ourselves. `npm run assets:check` enforces the budgets. Record every asset's origin in `docs/ASSETS.md`.
3. **Asset loader**: reference-counted cache, progress by bytes, three tries, stand-in shape on failure, `release()`.
4. **Board**: 36 instanced enamel tiles placed from `board.json`, rims with region colour and pattern, tile names and prices from one text atlas. Text must be readable in the tile view and simplified when far away.
5. **Surroundings**: table, coffee glass, kerupuk jar, the centre sea with islands.
6. **Buildings**: four levels, instanced, with windows that can glow.
7. **Light rig** driven by one value from 0 to 1 (match progress): sun angle and colour, sky, exposure, window glow, lanterns.
8. **Camera rig**: table, follow, tile and dice views with interruptible easing, limits, reduced-motion mode.
9. **Debug scenes**: `?scene=gallery`, `?scene=stress`, and `?debug` showing frame time, draw calls, triangles, geometry and texture counts, also available as `window.__juragan.metrics`.

## Watch out

- `three` stays at 0.187.0 because of `postprocessing`.
- With `postprocessing`, tone mapping belongs in its final pass, not on the renderer. Doing both washes out the picture.
- After changing instance matrices, call `computeBoundingSphere()` or culling will hide visible objects.
- `MeshPhysicalMaterial` is expensive. At Rendah, use Standard for enamel.
- Freeze shadow updates when nothing moves.

## Done when

- Screenshots of table, tile, dice and night views saved and reviewed against PRD section 4, with a written critique and one round of fixes
- Budget test passes for all three quality levels in the stress scene
- Opening and closing the scene 20 times brings geometry and texture counts back to the start
- Blocked-asset and no-WebGL tests pass
- FPS on Roni's laptop: tell him which URL to open and what to read, and record the numbers in `docs/PERF.md`
