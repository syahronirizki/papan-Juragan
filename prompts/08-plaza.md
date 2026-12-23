# Phase 08: Plaza

**Goal:** a small walk-around square for the time spent waiting. This is where free movement, jumping and player collisions live. It must not affect the match in any way.

**Read:** PRD section 1 (Movement), 5.7. **Delivers:** AC-3.1 to 3.5 and 3.8 (Plaza part), AC-4.3 stick, AC-8.8, AC-11.3.

## Build

1. **Scene**: a fenced alun-alun about 24×24 units with a banyan tree, two food carts, a ramp and crates that can be pushed. At most 60 draw calls.
2. **Controller** in Rapier for the chosen token: acceleration, turning, jump with a short grace period at edges, no wall climbing. Keyboard, stick and jump button.
3. **Other players**: each client simulates its own token and sends its position at 10 Hz while moving, nothing while still. Others are shown 120 ms in the past with interpolation, and act as moving solid bodies locally.
4. **Server**: relays positions, checks speed and bounds, stores nothing.
5. **Coins**: cosmetic, collected on first touch as decided by the server, shown as a count in the lobby only.
6. **Follow camera** that does not pass through the tree or fence.
7. **Enter and leave**: available from the lobby. Starting the match returns everyone and releases all Plaza assets.

## Watch out

- Position messages keep the room awake, which uses the free plan's active time. Stop sending when still, and return to the lobby after 5 idle minutes.
- Physics uses the fixed step. Test with the display at 30 and 144 Hz.

## Done when

- Tests: ramming walls at top speed for 60 s never leaves the bounds; jump height within 2% at 30, 60 and 144 Hz; corner, stacked crates and four tokens pushing one
- Four browsers move together smoothly with 150 ms of added delay
- Starting a match returns geometry and texture counts to the lobby baseline
- A server test shows Plaza messages cannot change match state
