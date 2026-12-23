# Phase 00: Tooling

**Goal:** find out which plugins, skills and MCP servers are installed on this machine and assign each useful one to a phase. No game code yet.

## Do

1. **Check the machine.** Node (22.19 or newer), npm, Git, `claude --version`. Run `git init` if needed and add a `.gitignore` covering `node_modules`, `dist`, `.wrangler`, `.dev.vars`, `.env*`, `test-results` and `.claude/settings.local.json`.
2. **Take inventory.** Run `claude plugin list`, `claude plugin marketplace list` and `claude mcp list`. List the skills and agents you can see in this session. For each plugin that looks relevant, run `claude plugin details <name>` and note its always-on token cost.
3. **Look for these.** They were visible from outside, so confirm rather than assume:
   - Account plugins: `code-review`, `frontend-design`
   - Connector: Higgsfield (3D models, images, sound)
   - Skills in `~/.agents/skills`: `figma`, `shadcn`, `hyperframes`, `media-use` and others
   - Folders in the home directory that suggest installed tools: `.claude-mem`, `.impeccable`, `.gateguard`, `.graft`, `.headroom`, `.agent-browser`
4. **Write `docs/TOOLING.md`** with one row per tool: name, what it does, the phases that use it, how to call it, and token cost. Match what is installed to these jobs:

   | Job | Phases | Good fit |
   |---|---|---|
   | Current library docs | all | `context7` |
   | Workers, Durable Objects, wrangler | 01, 03, 10 | `cloudflare` |
   | Types and navigation | all | `typescript-lsp` |
   | Test-first work | 02, 03 | `superpowers` |
   | Visual direction and interface | 04, 06 | `frontend-design`, `impeccable` |
   | Browser tests and screenshots | 01, 04–10 | `playwright`, `agent-browser` |
   | Frame timing and memory | 04, 09 | `chrome-devtools-mcp` |
   | Security review | 03, 09 | `security-guidance` |
   | Code review | end of each phase | `code-review`, `pr-review-toolkit` |
   | Models, images, sound | 07, optional assets | Higgsfield |
   | Trailer | after 10 | `hyperframes` |

5. **Name overlaps and pick one per job**, for example two browser tools or two design skills. Mark tools that do not help here as "not used" with a short reason. Using a plugin because it is installed is not a goal.
6. **Propose missing tools.** For a job with nothing installed, give the exact command, for example `claude plugin install context7@claude-plugins-official --scope project`. All names in the table except `impeccable`, `agent-browser` and Higgsfield were in the official marketplace on 23 December 2026. Do not install anything until Roni agrees.
7. **Create `docs/STATUS.md`** with phases 00–10 and an empty proof table for every ID in `spec/acceptance.md`.

## Done when

- `docs/TOOLING.md` lists every installed tool with a decision, and every job has a tool or an agreed gap
- `docs/STATUS.md` has all 107 criteria
- `node spec/economy-sim.mjs 500` runs
- First commit made, with no co-author line in `git log -1 --format=%B`
