# Release guide

How to put a new version online, how to go back to an older one, and where to see whether the free plan is enough. Everything runs in a terminal in this folder. Commands and limits were checked against the Cloudflare documentation on 2026-12-24, with wrangler 4.177.0.

The game has two parts:

| Part | Name at Cloudflare | What it does |
|---|---|---|
| Server | Worker `papan-juragan-server` | The rooms: dice, money, turns. No address of its own |
| Page | Pages project `papan-juragan` | https://papan-juragan.pages.dev and the two functions that lead to the rooms |

## Put a new version online

1. Stop `npm run dev` with Ctrl+C if it runs. The page cannot be built beside it.

2. Check that everything is committed. This must print nothing:

   ```powershell
   git status --short
   ```

3. Run the checks. Each must end without an error:

   ```powershell
   npm run typecheck
   ```

   ```powershell
   npm test
   ```

   ```powershell
   npm run e2e
   ```

4. Sign in, if you have not done so on this computer. A browser window opens, and you approve there:

   ```powershell
   npx wrangler login
   ```

5. The server first. A new server has to understand the old page, because people may still have it open:

   ```powershell
   npm run deploy:server
   ```

   Near the end it shows the "Current Version ID". Matches that are running lose their connection for a moment, come back by themselves and go on where they were.

6. Then the page. This builds it and uploads it:

   ```powershell
   npm run deploy:web
   ```

7. Look for names that belong to somebody else in what was just built. It must say `0 found`:

   ```powershell
   node tools/names.ts
   ```

8. Wait a minute, because some new files can still be missing right after the upload. Then open https://papan-juragan.pages.dev, create a room and roll once. For a whole match with two browsers against the live page:

   ```powershell
   $env:E2E_BASE_URL='https://papan-juragan.pages.dev'; npx playwright test e2e/match.spec.ts; Remove-Item Env:E2E_BASE_URL
   ```

If only the page changed, leave out step 5. It does no harm either way.

## Go back to an older version

Go back in the opposite order: **the page first, then the server**. Often the page alone is enough. Go back with the server only when the fault is there, for example when rooms cannot be created or moves are refused.

Nothing is deleted by going back, and you can go forward again the same way.

### The page

Wrangler has no command for this, so it is done in the browser:

1. Open https://dash.cloudflare.com and go to **Workers & Pages**.
2. Choose `papan-juragan`, then **Deployments**.
3. Under **All deployments**, find the last version that worked. The commit beside it tells you which one it is.
4. Open the menu with the three dots in that row, choose **Rollback to this deployment** and confirm.

Only production deployments can be chosen. Cloudflare keeps the latest 100, and older ones for 30 days.

The list is also available in the terminal:

```powershell
npx wrangler pages deployment list --project-name papan-juragan
```

### The server

1. List the latest versions. The newest is at the bottom:

   ```powershell
   npx wrangler deployments list -c apps/server/wrangler.jsonc
   ```

2. Copy the ID behind `(100%)` of the version you want, and put it in place of `VERSION_ID`. Wrangler asks for a reason and a confirmation:

   ```powershell
   npx wrangler rollback VERSION_ID -c apps/server/wrangler.jsonc
   ```

Eleven limits:

- A server from before patch 1.0.17 does not know the loan from the bank. Whoever presses "Pinjam" or "Lunasi" then is told that their page is out of date, Gajian pays 150 although the page says 200, and a loan that is still open is neither paid back nor taken off the net worth. So both have to go back. If only the page goes back, or somebody still has the old one open, the match goes on: "Jual otomatis" sells everything there first and borrows what is still missing, and nobody sees there who owes what. The last version before it is `9ea19ebd-6aaf-49f9-8d6f-3f62dde3902e`.
- A server from before patch 1.0.14 does not know the eight new characters, messages in one's own words, the six new ready ones, or the rule for Normal that one lap is enough to build. Whoever picks such a character or sends such a message then is told that their page is out of date. In Normal the page offers to build where the server answers "Langkah itu tidak bisa sekarang.", so for Normal both have to go back. If only the page goes back, or somebody still has the old one open, it cannot read a room with a new character in it or a message in one's own words, and asks to be loaded again. Without those a match goes on, but in Normal the old page does not offer what one may build after a lap, and a Landmark is an empty tile there that the list calls "Hotel". The last version before it is `7f78154d-4957-4709-ae10-9788917add06`.
- A server from before patch 1.0.13 refuses a press in an auction when somebody else was quicker. Nothing breaks: the page says that somebody bid first, or offers "Mundur" again. When two people press "Main lagi", the second one reads "Langkah itu tidak bisa sekarang." and has to press "Siap" in the lobby. The last version before it is `bd5f5c21-5f16-42fd-b497-fa1d319731b1`.
- A server from before patch 1.0.12 does not know the button "Menyerah". Whoever presses it then is told that their page is out of date. The last version before it is `0c690141-9af8-4341-8a74-0fe7cd303633`.
- A match of Klasik that began with patch 1.0.10 cannot be played on after going back, because an older version does not know its board of 40 tiles. If only the page goes back, Klasik cannot be played at all: the server keeps making matches that the older page refuses. So for Klasik both have to go back, and then new matches have 36 tiles again. The three other modes go on either way. The last server version before it is `b8f983e0-f420-4b50-b17f-ad8931468b46`.
- A match of Klasik that began with patch 1.0.9 cannot be played on after going back. The page of 1.0.8 cannot read a match without a last round, and asks to be loaded again. If only the server goes back, the match goes on, but hotels earn no rent. The three other modes go on; only the list of payments has a gap. The last version before it is `00e087f0-408d-4b55-8a64-bde01e0ccd6a`.
- A server from before patch 1.0.8 does not know strong bots. Whoever presses "Tambah bot jago" then is told that their page is out of date, and a match with a strong bot in it stops working. The last version before it is `927bd998-bb43-4bad-8a12-9e99953dc8ac`.
- A server from before patch 1.0.7 does not know the button "Langsung ke hasil". Whoever presses it then is told that their page is out of date, and has to load it again. The last version before it is `1557e146-38e7-4a3f-a427-f931909d038e`.
- A server from before patch 1.0.6 does not know the mode Klasik or the characters ondel-ondel and komodo. Rooms that use them stop working if you go back that far. The last version before it is `b2af6ec6-c706-41f0-9e18-ad3701356973`.
- Going back changes the code, not the rooms. A match that is running keeps its state and goes on with the older code.
- Going back is refused across a change to `migrations` in `apps/server/wrangler.jsonc`. There has been only one so far, `v1`, from the first day, so every version can be chosen today.

### Afterwards

The code on this computer is still the newer one, and the next deployment would bring the fault back. Undo the commit that caused it, with its ID in place of `COMMIT`, or repair it, and then deploy as above:

```powershell
git revert COMMIT
```

## Watch the free plan

The limits count per day for the whole account and start again at 00:00 UTC, which is 07:00 in Jakarta. Above a limit, rooms stop working until then. Nothing is charged on the free plan.

1. Open https://dash.cloudflare.com and go to **Durable Objects**. The top shows the use of the whole account.
2. Choose the namespace of `papan-juragan-server` with the class `GameRoom`, then the tab **Metrics**.
3. To see one match alone, type its room code into the filter. The code is the name of the object.

| Look at | Free per day | One 4-player Normal match, as PRD 5.5 estimates it |
|---|---|---|
| Rows written | 100,000 | about 500: 256 actions with 2 rows each. Measured in phase 03: 1.93 per action |
| Active time (duration) | 13,000 GB-s | under 185. That is a room that never sleeps; it should be clearly less |
| Requests | 100,000 | few: 20 messages from players count as one. The charts show every message, so their number is higher than what counts |

Requests to the page's functions have a limit of their own, also 100,000 a day: **Workers & Pages**, `papan-juragan`, **Functions Metrics**. A room needs one request to be created and one for each player who connects. Pictures, sounds and scripts do not count.

Write the numbers of the first real match here:

| Date | Room code | Mode, players, minutes | Rows written | Active time | Requests |
|---|---|---|---|---|---|
| | | | | | |
