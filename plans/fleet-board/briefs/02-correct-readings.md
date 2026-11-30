# Brief 02: correct, zero-token, deduplicated usage readings

Plan: `plans/fleet-board/plan.md`. Read "The rule that governs every phase", the "What exists today" table, "Defects found" items 1, 3, 4 and 5, decisions D01 and D02, and Phase 1.

Work only in `/root/wt/plan-fleet-board` (branch `feature/fleet-board`). Read `AGENTS.md` first. Another orchestrator works in `/root/projects/876-projects`; don't touch it.

## Do
1. **Delete the model-turn probe.** That covers `PROBE_PROMPT`, `PROBE_PER_ACCOUNT_PER_DAY`, the budget and lock, and every caller (`cli/src/daemon/usage-probe.ts`, `usage-preflight.ts`, `usage-command.ts`). Readers return `read`, `auth-required`, `unsupported` or `failed`. Nothing is estimated. Search the repository, including guidance, skills and templates, for instructions telling agents to learn usage by prompting (`/quota` prompts, `reply ok`, `codex exec` probes), and remove them.
2. **Profile guard.** A launch profile for a harness with more than one configured account must name its config location: `CLAUDE_CONFIG_DIR` for Claude, `HOME` for agy, `CODEX_HOME` for Codex. Without it, `eight76 profiles check` fails, and so does launch, with a message naming the variable. It must never inherit the caller's value. Find where profiles and accounts are resolved (`profiles.ts`, `accounts.ts`, `child-env.ts`).
3. **One account per login.** Fix agy's accountRef (it hashes machine id + config path; see `cli/src/daemon/accounts.ts`, `sdk/src/agent-daemon/account-ref.ts`). The same login on two machines is one account with two instances. Use the account identity the CLI exposes; if there is none, use a stable id that doesn't include the machine. Write how existing ledger refs are merged; any server data step goes in the report, not run.
4. **Clear stale buckets.** A bucket a fresh read no longer returns (`successful_turn`, `unknown`, an agy `five_hour` missing from the latest read) is removed from the current view, not kept stale.
5. **Skip exhausted accounts.** An exhausted bucket with a known reset isn't re-read until 5 minutes before the reset. Reads run one at a time per machine (`claude -p /usage` starts a Node process).
6. **Quota never refuses a launch** (owner rule, PROJ-169). Keep ranking available accounts first. Don't add a refusal.

## Tests
- A captured-output fixture per reader (agy `/usage` JSON, `claude -p /usage` text, Codex `account/rateLimits/read`). A test fails if the parser no longer reads the fixture.
- The profile guard, bucket clearing, skipping exhausted accounts, and agy account identity.
- No live calls in tests.

## Check
- Typecheck through `eight76 heavy --class check`, plus scoped vitest on `cli/src/daemon` with `--maxWorkers=1`.
- Build the CLI in this worktree only (don't install it, don't restart the daemon). Then from this worktree's built CLI, run `usage snapshot` with `CLAUDE_CONFIG_DIR` set to `/root/.claude`, `/root/.claude-account2` and `/root/.claude-account3` in turn. The three outputs must match each other, and each must match `CLAUDE_CONFIG_DIR=<dir> claude -p /usage` (zero tokens).

## Constraints
- No commits, pushes, deploys, migrations, MCP writes, or edits to `~/.876` or the running daemon.
- One heavy command at a time. hz-main has about 3.5 GB free and another orchestrator is running.
- Never delete, skip or loosen a test, except the probe's own tests, which go with the probe. No compatibility shims.

## Report
Write `plans/fleet-board/reports/02-correct-readings-report.md` with what changed and why (file:line), each check with its real command and result, real snapshot output, and the follow-ups for the orchestrator.
