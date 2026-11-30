# Brief 02: correct, zero-token, deduplicated usage readings (plan Phase 1)

Work only in `/root/wt/plan-fleet-board` (branch `feature/fleet-board`), on top of the committed earlier phases. Read `AGENTS.md`, `plans/fleet-board/plan.md` (all of "The rule that governs every phase", Decisions, "Issue claims", "Taken from ChatGPT's second plan") and the reports of earlier briefs in `plans/fleet-board/reports/`. Search for the existing owner before adding behaviour; extend, never duplicate.

Constraints: no commits, pushes, deploys, applied migrations or MCP writes; additive migration files only. Checks one at a time through `eight76 heavy --class check`, typechecks with `NODE_OPTIONS=--max-old-space-size=4096` only when `free -m` shows at least 4.5 GB available (otherwise `--max-wait 30m`; another orchestrator shares hz-main); scoped vitest with `--maxWorkers=1`, never the full suite. Never delete, skip or loosen a test. No compatibility shims. No model turns, polling loops or new MCP tools.

Carry out the existing plan Phase 1 in full; the earlier draft of this brief is replaced by this one.
- Delete the model-turn probe (`usage-probe.ts` `PROBE_PROMPT`, the 12-per-day budget, its lock and callers) and any guidance, skill or template telling agents to learn usage by prompting.
- Profile guard: a profile for a harness with more than one configured account must name its config location (`CLAUDE_CONFIG_DIR`, agy `HOME`, `CODEX_HOME`); `profiles check` and launch fail without it.
- One account per login: fix agy accountRef (machine id + config path today; `cli/src/daemon/accounts.ts`, `sdk/src/agent-daemon/account-ref.ts`), use explicit user-confirmed linking where the CLI exposes no identity; describe the ledger merge for existing refs in the report (do not run data steps).
- Separate dimensions per account: authentication, quota (available/exhausted/unknown), freshness (fresh/aging/stale), collector health (healthy/failing/unsupported/paused); after a known reset passes the bucket reads `needs verification`.
- Clear buckets a fresh read no longer returns; skip re-reading an exhausted bucket until 5 minutes before its reset; one reader at a time per machine, own timeout and backoff per reader, jitter on the schedule.
- Quota never refuses a launch (owner rule): keep ranking only.
- Tests: captured-output fixtures for agy `/usage` JSON, `claude -p /usage`, Codex `account/rateLimits/read`; profile guard; dimensions; bucket clearing; skip-while-exhausted.
- Live check (zero tokens): from this worktree's built CLI, `usage snapshot` with `CLAUDE_CONFIG_DIR` set to each of `/root/.claude`, `/root/.claude-account2`, `/root/.claude-account3` gives identical output matching `CLAUDE_CONFIG_DIR=<dir> claude -p /usage`. Do not install the build or restart the daemon.

Report: `plans/fleet-board/reports/02-correct-readings-report.md` with what changed (file:line), the migration file if any, and every check with its real command and result.
