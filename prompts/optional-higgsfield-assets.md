# Optional: better models with Higgsfield

Run after phase 05. This replaces generated models with richer ones and **spends Higgsfield credits**.

**Needs:** the Higgsfield connector available in this session. If it is not, stop and say so.

## Do

1. Check the credit balance and the current price of one 3D generation. Show Roni the total for the list below and wait for his yes with a spending limit.
2. Order: six tokens, then the four building levels, then the coffee glass, kerupuk jar and banyan tree.
3. For each: write a prompt that fits PRD section 4, generate one reference image, get approval, then generate the 3D model. Do one token completely, in the game, before the rest.
4. Clean up: real-world scale, pivot at ground centre, forward along +Z, fewer triangles, baked single texture, Meshopt and KTX2. Tokens at most 6k triangles, buildings 2k, props 8k.
5. Rebuild the four animation clips on the new tokens. If a model cannot be animated cleanly, animate the whole body instead.
6. Keep the generated versions as the Rendah fallback. Update `docs/ASSETS.md`.

## Rules

- Original designs only: no brands, logos or known characters.
- Stop at the spending limit even if the list is unfinished.

## Done when

- `npm run assets:check` and the budget tests still pass
- Before and after screenshots approved by Roni
