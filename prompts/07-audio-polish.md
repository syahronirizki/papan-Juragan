# Phase 07: Audio and polish

**Goal:** the match feels alive, and the light tells the story of the game.

**Read:** PRD section 4. **Delivers:** AC-7.1 to AC-7.6.

## Build

1. **Audio manager** on the Web Audio API, no library. Buses for master, music and effects. Unlock on the first gesture. Voice limits, minimum gaps, slight pitch variation. Fade out when hidden or paused.
2. **Effects** mapped from engine events: dice on wood, hop, coin, stamp, build, card, jam horn, plane, auction tick and win, your-turn chime, bankruptcy, victory.
3. **Music**: menu, afternoon, night, results. Loop without a gap and cross-fade with match progress.
4. **Sources**: synthesise in `tools/assets` first. If that is not good enough, propose Higgsfield generation or CC0 files, with cost and licence, and ask before spending credits. Record origins in `docs/ASSETS.md`.
5. **Day to night**: connect the light rig to round ÷ round cap. In Tuntas, use the share of cities owned. Lanterns come on as one moment, not gradually.
6. **Feedback**: money counts up and down, a short camera reaction to big rents, confetti only for the win. Reduced motion turns off camera reactions and large movement.
7. **Emotes**: six preset ones above the token, rate limited.

## Done when

- Unit test: every engine event is either mapped to a sound or listed as silent on purpose
- Test: 50 coin events in one second stay within the voice limit
- No audio before the first gesture, silence within 0.5 s of hiding the tab, correct resume
- All audio together under 1.5 MB, loaded after the board
- A 2-minute recorded match reviewed. Remove at least one effect that gets in the way.
