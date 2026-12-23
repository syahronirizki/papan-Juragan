# Phase 10: Release

**Goal:** a production release that Roni can share, checked against every criterion.

**Read:** `spec/acceptance.md` in full. **Delivers:** AC-11.10, section 12.

## Do

1. **Audit.** Go through all 107 criteria. For each, open the proof and confirm it is real and current. Re-run anything older than the last change that could affect it. List failures plainly.
2. **Fix or defer.** Fix critical and high items. Anything deferred needs Roni's agreement and a line in `docs/QA.md`.
3. **Sharing details**: page title, description, icon, web manifest, and a 1200×630 preview image rendered from the game.
4. **Name check**: search the build output for "monopoly", "mynopoly" and other brand names. There must be none.
5. **Deploy**, after asking: server first, then web. Write the exact commands and the rollback steps to `docs/RELEASE.md`. For rollback, use the current Cloudflare docs for Pages and Workers.
6. **Test production**: the two-browser full match against the live URL, then Roni and a friend on two networks, one of them on a phone.
7. **Watch the limits**: show Roni where to see requests, active time and rows written in the Cloudflare dashboard, and compare one real match with the estimates in PRD 5.5.
8. **Tag** `v1.0.0`.

## Done when

- `docs/STATUS.md` shows every criterion passed, or deferred with Roni's agreement
- The production URL passes the full-match test
- `docs/RELEASE.md` lets Roni deploy and roll back on his own
