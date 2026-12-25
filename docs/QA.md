# Notes from real play

Tests can tell whether a rule or a button works. They cannot tell whether a stranger understands the game. This page is for what people notice.

## Phase 06: one match with someone else

Phase 06 closes when Roni has played one match with another person and written down what happened. Pick someone who has never seen the game, send only the invitation link, and do not explain anything.

| | |
|---|---|
| Date | 2026-12-24, reported by Roni |
| Who played, on which device and browser | Roni and one other person. Devices and networks were not noted |
| Mode, and how long it took | Not noted |
| Finished without help? | "It went smoothly" is all Roni reported, so no problem is known. The questions below were not answered one by one; they stay here for the next match |

Watch for these, and write what you saw rather than what you think of it:

| Question | What happened |
|---|---|
| Could the other person join from the link alone? | |
| Where did they first hesitate, and for how long? | |
| Did they know when it was their turn? | |
| Did they run out of time on a decision? Which one? | |
| Did they understand why they paid or received money? | |
| Did they find building, trading and mortgaging? | |
| Did a panel or a finger cover something they wanted to see? | |
| Was a text too small, or a button hard to hit? | |
| Did the camera ever get in the way? | |
| Did they agree with the ranking at the end? | |
| Did they find out that a tap on a player shows their net worth? Did the mark on the leader change how they played? (from 1.0.3) | |
| Did they hold the phone upright or lying down? Did they swipe back by accident, and find their way? (from 1.0.4) | |
| Did anybody choose "Cepat" for the animations, and could they follow it? How much charge did a phone lose during the match? (from 1.0.5) | |

## Deferred

Roni agreed on 2026-12-24 to release with these. Neither is critical or high for players.

| What | Why it can wait | When to look again |
|---|---|---|
| A script outside a browser can create rooms until the free daily quota is used up. Then no rooms work until 00:00 UTC, 07:00 in Jakarta | Nobody can cheat, read anything or cause costs with it, and unused rooms delete themselves after 10 minutes. Cloudflare limits visitors only on a domain of one's own, not on `pages.dev` | When it happens, or when the game gets its own domain |
| Six known weaknesses (2 high, 4 moderate) in packages that `@preact/preset-vite` brings for rendering pages in advance | They are used only while building, if at all. Nothing of them reaches the page or the server: `npm audit --omit=dev` finds none. The offered fix is an older version of the preset | Settled in patch 1.0.1 on 2026-12-24: the preset is removed, all 93 files of the page are the same as before, and `npm audit` finds nothing |

## Problems found

| # | What happened | Where (screen, device) | How bad | State |
|---|---|---|---|---|
| | | | | |
