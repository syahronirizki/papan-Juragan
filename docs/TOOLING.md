# Tooling

Inventory taken 2026-12-23 on Windows 11: Node 26.15.0, npm 11.21.3, Git 2.53.0, Claude Code 2.1.351.

"Always-on" is what a tool adds to every session, "on call" is what it adds when invoked. Both are estimates from `claude plugin details`. "n/m" means not measured.

## One tool per job

| Job | Phases | Tool | How to call it | Always-on / on call |
|---|---|---|---|---|
| Current library docs | all | `context7` MCP server, from `.mcp.json` | `mcp__context7__resolve-library-id`, then `mcp__context7__query-docs`. Claude Code asks once to approve the server. Fallback: official docs pages, and the type definitions in `node_modules` | tool schemas only |
| Workers, Durable Objects, wrangler | 01, 03, 10 | `cloudflare` plugin | Skills `cloudflare:wrangler`, `cloudflare:durable-objects`, `cloudflare:workers-best-practices` | ~1,363 / 2.9k, 1.6k, 1.5k |
| Types and navigation | all | `npm run typecheck` and text search | No `typescript-lsp`: it needs `tsserver`, which TypeScript 7.1.2 no longer ships | 0 |
| Test-first work | 02, 03 | `superpowers` plugin | Skill `superpowers:test-driven-development`; also `systematic-debugging` for bugs and `verification-before-completion` before marking a criterion done | ~706 / 2.4k, 2.3k, 0.8k |
| Visual direction and interface | 04, 06 | `frontend-design` plugin | Skill `frontend-design:frontend-design`, with PRD section 4 as the brief | ~59 / 2.3k |
| Unit tests | 02, 03 | `vitest` 5.1.2, with `@vitest/coverage-v8` 5.1.2 | `npm test`; engine coverage: `npm run coverage -w @juragan/engine`; match statistics: `npm run sim` | 0 |
| Models and textures | 04, 07 | `tools/assets`: models as code with `@gltf-transform`, textures drawn in Chromium | `npm run assets` writes the files and `docs/ASSETS.md`; `npm run assets:check` tests them against the budgets | 0 |
| Browser tests | 01, 04–10 | `@playwright/test` 1.66.1, `@axe-core/playwright` 4.14.1 for accessibility | `npm run e2e` starts its own server, so stop `npm run dev` first. Against a running or live site: set `E2E_BASE_URL`. Chromium is installed; on a new machine run `npx playwright install chromium` | 0 |
| Quick looks and screenshots while building | 01, 04–10 | The app's browser pane | `mcp__Claude_Browser__*`, server started from `.claude/launch.json` | n/m |
| Frame timing and memory | 04, 09 | `chrome-devtools` MCP server, bundled with `ecc` | `mcp__plugin_ecc_chrome-devtools__performance_start_trace`, `take_heapsnapshot` | schemas load on demand |
| Security review | 03, 09 | `security-guidance` plugin and the built-in `/security-review` | The plugin runs by itself through hooks; run `/security-review` at the end of 03 and in 09 | ~0; its hooks also review diffs with a model |
| Code review | end of each phase | Built-in `/code-review` | On the local diff, before the phase commit | n/m |
| Models, images, sound | optional assets (07 made its sound with code in `tools/assets/sound`, 0 credits) | Higgsfield connector | `mcp__0ceea5be-…__generate_3d`, `generate_image`, `generate_audio`. **Spends credits: check the balance and ask Roni first** | tool names only |
| Plot of the leak test | 09 | Built-in `dataviz` skill | Skill `dataviz` | n/m |
| Trailer | after 10 | `hyperframes`. **Agreed gap**, see Open | | |

## Rules when tools disagree

- `CLAUDE.md` and the PRD win over every plugin.
- The phase workflow in `CLAUDE.md` replaces the `superpowers` brainstorming, planning and worktree skills.
- `ponytail` asks for the least code. It never removes something the PRD or an acceptance ID asks for.
- `caveman` shortens chat replies only. Documents, commits and interface text use normal sentences.
- FPS comes from real devices, never from Playwright, the browser pane or another automated browser.
- Keep the laptop plugged in and awake for the browser tests. In standby Windows cuts the connections, and matches fail for no reason of their own.
- Playwright traces are off, because recording a whole 3D match makes it about ten times slower. For one failing test alone: `npx playwright test -g "…" --trace retain-on-failure`.

## Overlaps, and what was not picked

| Job | Picked | Not picked, and why |
|---|---|---|
| Library docs | `context7` | `threejs-skills`: sits one folder too deep to load, and its examples target three r160 while we pin 0.187.0. `ecc` docs skills: they call `context7` anyway |
| Browser | `@playwright/test`, browser pane | `agent-browser` 0.45.1, `playwright` plugin, Claude in Chrome, computer use: same job again |
| Design | `frontend-design` | `ui-ux-pro-max`: ~709 always-on, general style catalogue, and the PRD already fixes palette and type. `impeccable`: only the command-line tool is present, no skill. `ecc` design skills |
| Code review | `/code-review` | `code-review` plugin: only handles GitHub pull requests, and work here goes straight to `main`. `pr-review-toolkit`: not installed, same job. Reviewers in `ecc`, `caveman` and `ponytail` |
| Testing method | `superpowers` | `ecc` TDD skills and agents |
| Memory between sessions | `docs/STATUS.md` | `claude-mem`: its packages are not installed, and progress belongs in the repo |

## Everything installed, with a decision

### Plugins

| Plugin | What it does | Always-on | Decision |
|---|---|---|---|
| `cloudflare` 1.0.4 (project) | 22 skills for the Cloudflare platform | ~1,363 | Used: three skills. Its MCP server is not signed in and not needed; deploys go through wrangler |
| `superpowers` 7.0.2 | Working methods | ~706 | Used: three skills |
| `frontend-design` 1.1.1 | Visual design guidance | ~59 | Used |
| `security-guidance` 2.0.27 | Security checks on edits and diffs | ~0 | Used, automatic |
| `ecc` 2.2.0 | 380 skills, 68 agents, hooks, `chrome-devtools` | ~28,420 | Only `chrome-devtools` is used. Turning it off here is Roni's choice, see Open |
| `ponytail` 4.9.0 | Pushes for minimal code | ~676 | Stays on as a style |
| `caveman` | Short chat replies | ~955 | Stays on as a style |
| `claude-mem` 13.11.0 | Memory across sessions | ~1,194 | Not used: see Overlaps |
| `ui-ux-pro-max` 2.13.0 | Design catalogue | ~709 | Not used: see Overlaps |
| `code-review` 1.0.1 | Pull request review | ~13 | Not used: no pull requests here |
| `skill-creator` | Writes new skills | ~87 | Not used: no skill to write |
| `nemotron-customize` 0.1.1 | Model training pipelines | ~45 | Not used: unrelated |
| `cowork-plugin-management` 0.2.2 | Manages plugins | ~179 | Not used: unrelated |
| `cc-plugin-*` (7 built in) | Parts of Claude Code itself | n/m | Not used directly |

Total always-on: about 34,400 tokens, or about 6,000 without `ecc`.

### Connectors and MCP servers

| Server | Decision |
|---|---|
| Higgsfield | Used in 07 and optional assets, only after Roni agrees to the cost |
| `chrome-devtools` (from `ecc`) | Used in 04 and 09 |
| `context7` (project, `.mcp.json`) | Used in all phases. Points at `https://mcp.context7.com/mcp`, which needs no account. The official plugin was tried and removed on 2026-12-23: its address demands sign-in |
| `cloudflare` | Not signed in and not needed, see Plugins |
| `mcp-search` (from `claude-mem`) | Not used, same reason as the plugin |
| Gmail, Google Calendar, Google Drive, Claude Docs, Claude artifacts | Not used: project documents live in this repo |

### Skills outside plugins

| Skill | Decision |
|---|---|
| `~/.agents/skills`: `hyperframes`, `hyperframes-cli`, `hyperframes-registry`, `media-use` | On disk but not loaded in Claude Code sessions here. Only of interest for the trailer |
| `~/.agents/skills`: `figma` | Not used: it brings Figma files into HyperFrames videos, not into interfaces |
| `~/.agents/skills`: `shadcn`, `migrate-radix-to-base` | Not used: both are for React component libraries, and we use Preact with our own HUD |
| `~/.agents/skills`: `agent-wrapped`, `remotion-to-hyperframes`, `reverse-any-video` | Not used: unrelated video work |
| `~/.claude/skills`: `threejs-skills` | Not used: see Overlaps |
| `~/.claude/skills`: `android-cli` | Not used: the phone test only needs a URL |
| `anthropic-skills:*` (Office files, PDF, research and others) | Not used: no such documents in this project |
| Built-in `/code-review`, `/security-review`, `dataviz` | Used, see the first table |
| Other built-in skills | Not assigned to a phase |

### Home folders and command-line tools

| Item | What was found | Decision |
|---|---|---|
| `.claude-mem` | Settings and logs of the plugin | Not used |
| `.impeccable` | Command-line tool 0.1.51, not on PATH | Not used |
| `.gateguard` | State of a hook inside `ecc` that asks for facts before commands and new files | Active while `ecc` is on |
| `.graft` | Two small state files, no program | Not used: nothing to run |
| `.headroom` | `headroom` 0.46.0, context compression | Not used: it does not serve any job above |
| `.agent-browser` | `agent-browser` 0.45.1 with its own Chrome 159 | Not used: see Overlaps |
| `gh` | GitHub command line | Used once to publish the repository; signs in to GitHub over HTTPS |
| `bun`, `uvx` | Other runtimes | Not used: the project uses Node and npm workspaces |
| `claude-code-router`, `opencode`, `9router` | Other coding agents and routers | Not used: unrelated |
| Chrome, Edge | Installed | Used for manual checks. Firefox is not installed |
| `ffmpeg`, `blender` | Not found | Not needed: models are written as code. Check again for the trailer |

## Open

1. **`ecc` in this project.** Turning it off saves about 28,400 tokens per session. It also removes the GateGuard hook and `chrome-devtools`, so it is Roni's to run, followed by the replacement:

   ```
   claude plugin disable ecc@ecc --scope project
   claude plugin install chrome-devtools-mcp@claude-plugins-official --scope project
   ```

2. **Trailer.** Decide after phase 10:

   ```
   claude plugin install hyperframes@claude-plugins-official --scope project
   ```
