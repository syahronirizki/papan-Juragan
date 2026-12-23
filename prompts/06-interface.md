# Phase 06: Interface and controls

**Goal:** someone who has never seen the game can open the link on a phone, join a friend and finish a match without help.

**Read:** PRD sections 2, 4 and 5.7, and the Pause rule. **Delivers:** AC-3.9 (client), section 4 except 4.6, section 6 except 6.6, AC-9.6, 9.7, 11.1, 11.2.

## Design first

Use the design skill. Sketch the HUD for 360×800 portrait, 800×360 landscape and 1440×900, and show them to Roni before building. The board must stay the main thing on screen.

## Build

1. **Screens**: menu, create, join (also from a link such as `/r/ABCDE`), lobby, match, results, settings, controls, how to play.
2. **HUD**: player strip with token, name, cash and connection state; round and clock; **one main action button** whose label states the action and price; secondary actions in one tray.
3. **Dialogs**: buy or auction, auction, build and mortgage, trade, debt, card, tile deed. Each shows the consequence before confirming, such as rent before and after an upgrade.
4. **Results**: ranking, net worth breakdown, three highlights, rematch and exit.
5. **Settings**: graphics level, volumes, camera sensitivity and invert, key rebinding, language, reduced motion. Saved locally and applied at once.
6. **Input layer**: one place that turns keyboard, mouse and touch into intents. Clears on blur, ignores typing and browser shortcuts.
7. **First-match hints**: at most five, each shown when it becomes relevant, all dismissible.
8. **Accessibility**: keyboard reaches everything, visible focus, focus trapped in dialogs, live region for turn and money events, 44 px touch targets.

## Watch out

- Decisions have a clock. Dialogs must show it, and must close cleanly if the server decides first.
- On phones use `dvh` and safe-area insets. The browser bar must not cover the main button.
- Every sentence goes through the dictionary. Check both languages for overflow.

## Done when

- Playwright: two browsers go from the menu to results in Cepat using only visible interface, once with mouse, once with keyboard, once with touch
- One test per action type and tile type
- Automated accessibility check with no serious issues on every screen
- Screenshots at the five sizes in AC-1.8, both orientations, reviewed for overlap and cut-off text
- Roni plays one match with someone else and his notes are in `docs/QA.md`
