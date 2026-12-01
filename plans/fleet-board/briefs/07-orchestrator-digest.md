# Brief 07: orchestrator fleet digest with cursor (plan Phase 4)

Work only in `/root/wt/plan-fleet-board` (branch `feature/fleet-board`), on top of the committed earlier phases. Read `AGENTS.md`, `plans/fleet-board/plan.md` (all of "The rule that governs every phase", Decisions, "Issue claims", "Taken from ChatGPT's second plan") and the reports of earlier briefs in `plans/fleet-board/reports/`. Search for the existing owner before adding behaviour; extend, never duplicate.

Constraints: no commits, pushes, deploys, applied migrations or MCP writes; additive migration files only. Checks one at a time through `eight76 heavy --class check`, typechecks with `NODE_OPTIONS=--max-old-space-size=4096` only when `free -m` shows at least 4.5 GB available (otherwise `--max-wait 30m`; another orchestrator shares hz-main); scoped vitest with `--maxWorkers=1`, never the full suite. Never delete, skip or loosen a test. No compatibility shims. No model turns, polling loops or new MCP tools.

First check `git log origin/main` for the `fix/session-identity-and-cli-hangs` work (MCP `mcp/src/config.ts`, `format.ts`, `gateway/context.ts`, `index.ts`, `cli/src/integration/*`). If it has not merged, build everything outside those files and list the exact wiring in the report.
- `projects_context` gains a `fleet` section of 15 lines or fewer: each machine's slots and memory, each account's state and reset, live Issue claims for the caller's projects plus claims elsewhere overlapping the caller's paths (Brief 03's claims list), the caller's own queued requests and a count of others'. It returns a revision; passing it back returns a few lines of changes or exactly `No relevant changes`.
- Hooks inject the digest at session start and only when the revision moved.
- The `delegate.start` result says where the work went and why, or what it waits for.
- `eight76 fleet status`, `fleet board` and `usage snapshot` read the server and cover every machine the caller may see; `--local` reads only this machine.
- Events through `eight76 wait` / the watcher: execution.*, claim.*, account.quotaExhausted, machine.offline. Routine samples never notify.
- Tests: budget (unchanged check-in is one line; normal digest under ~300 tokens), cursor invalidation returns a fresh digest, permissions.

Report: `plans/fleet-board/reports/07-orchestrator-digest-report.md` with what changed (file:line), the migration file if any, and every check with its real command and result.
