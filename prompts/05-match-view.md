# Phase 05: Playable match in 3D

**Goal:** connect the server's events to the scene. By the end, two people can play a whole match, with plain placeholder buttons.

**Read:** PRD 5.6, 5.7. **Delivers:** AC-3.1 to 3.5 (dice and tokens), 5.3 to 5.6, 5.8, 10.6, 10.7.

## Build

1. **Socket client**: connect, reconnect with backoff and jitter, resend unanswered actions with the same ID, show connection state.
2. **Store and event queue** as described in PRD 5.7. One event at a time, each handler returns a promise and can be cancelled. Skip ahead when hidden or more than 12 events behind.
3. **Dice**: a Web Worker or idle-time Rapier simulation, following the method in PRD 5.7. Reject throws where a die rests at an angle. Tumble without physics if Rapier is not ready.
4. **Tokens**: hop tile to tile along the ring, about 0.18 s per hop, faster for long moves, turning at corners. Several tokens on one tile spread out neatly. Clips cross-fade through one mixer per token.
5. **Tile events**: purchase stamp, rent coins flying from payer to owner, building pop-up, mortgage flip, card draw, Macet, flight arc, bankruptcy.
6. **Clicking tiles**: highlight and a plain deed panel.
7. **Placeholder controls** for every action in `legalActions`, so the match can be completed.

## Watch out

- The number shown must always be the server's. If the picture and the state ever differ, the state wins.
- Never `await` something that a hidden tab will pause forever. Use the queue's own clock and a time limit per event.
- Do not import Rapier in the main bundle; it is 1.67 MB gzipped.

## Done when

- 1,000 simulated throws: every die shows the server's number, none leaning, none outside the tray, at 30, 60 and 144 Hz steps of the outer loop
- Playwright: two browsers play a full Cepat match, and after every turn the scene's positions, owners and levels equal the snapshot
- Going offline for 5 s mid-hop, and hiding the tab for 60 s, both end in the correct state with no errors
- A recorded clip or screenshot series of one full turn reviewed for timing
