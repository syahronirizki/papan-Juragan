# Phase 09: Hardening

**Goal:** prove the performance, stability and compatibility criteria with numbers. No new features.

**Read:** PRD 5.7 and section 6, `spec/acceptance.md` sections 1, 2, 9, 10 and 11. **Delivers:** AC-1.8, 1.9, 2.1, 2.2, 2.10 to 2.13, 4.6, 8.7, 9.1, 9.8, 11.4 to 11.9.

## Do

1. **Measure before changing anything.** Write the starting numbers to `docs/PERF.md`.
2. **Real devices.** Add `?bench`: 60 s of the stress scene, then a page with median FPS, 95th and 99th-percentile frame time, longest slow run, draw calls, memory, device and quality level, with a copy button. Give Roni the URL and ask him to run it on each reference device. Wait for his numbers.
3. **Fix the largest cost first**, one change at a time, measuring after each. Keep a table of change, before and after.
4. **Leak test**: four bots, 30 minutes at normal speed in Chromium, sampling heap after forced garbage collection and `renderer.info` every minute. Plot it. Then ten matches in a row in one tab.
5. **Loading**: cold and warm, at 10 Mbps with 40 ms delay. List the ten largest files.
6. **Failures**: context loss mid-turn, blocked model, offline for 5 s and 70 s, server restart, device sleep, two tabs with the same token.
7. **Browsers**: full match on Chromium, Firefox and WebKit. Roni checks real Safari on the MacBook.
8. **Security review** of client, functions and server. Try to cheat with a modified client.
9. **Code review** of the whole repository; remove dead code and unused packages.

## Rules

- Playwright's WebKit is not Safari, and headless FPS is not FPS. Say which numbers come from real devices.
- If a target cannot be met, show the measurements and options. Do not lower the target yourself.

## Done when

- Every row this phase delivers has a number or passing test in `docs/STATUS.md`
- `docs/QA.md` has no open critical or high item
