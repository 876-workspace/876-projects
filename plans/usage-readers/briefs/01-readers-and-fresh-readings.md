# Fix the usage readers and read fresh by default

Phase 1 · Issue PROJ-1134 · Worktree `/root/wt/projects-usage` (branch `fix/usage-readers`). Edit and report; do not commit.

## Facts established by the orchestrator (2026-12-21 22:10 UTC, hz-main)

- `eight76 usage snapshot --local --refresh`: claude, claude2, claude3, agy, agy2, agy3, agy4 all `reader-failed`, last success 2026-12-20 22:35 UTC, "no retry scheduled". claude4 and codex read fine.
- Running the reader's own command by hand works: `CLAUDE_CONFIG_DIR=/root/.claude-account2 claude -p /usage` exits 0 in about 9 s and prints:
  ```
  Current session: 71% used · 1h 50m of 5h · resets Dec 22, 1:20am (UTC)
  Current week (all models): 6% used · day 4 of 7 · resets Dec 25, 12am (UTC)
  ```
- `readClaudeUsage` (`cli/src/daemon/usage-readers.ts:490`) parses that text correctly (71% and 6% with resets).
- So the failure is in how the collector invokes the reader per account: the subject's `env` (config dir), the binary (`binaryOf` in `cli/src/daemon/usage-collector.ts:203`), the working directory, the runtime that runs it (the daemon moved to the `rex` runtime around then), the lock in `usage-snapshot.ts` (`usage-reader.lock`), or install discovery (`usage-installs.ts`; the fleet view says "3 installs not linked"). claude4 works, so compare its subject with claude2's.

## Work

1. **Find the real cause.** Add a debug path (e.g. `eight76 usage check --harness claude --account claude2 --verbose` or an env flag) that prints the exact argv, env keys (not values), cwd, exit code, timing and the first lines of output for one reader. Use it to find why claude2/claude3/agy fail, then fix the cause. Record the cause in the report.
2. **Keep the failure reason.** `readerState` (`usage-snapshot.ts:95`) records only `reader-failed`. Store a short reason (timed out, exit code N, no rows parsed, spawn error) and show it in `formatUsageSnapshot` and the fleet text.
3. **Never stop retrying.** "no retry scheduled" must not happen for a `failing` collector: retry with the existing backoff (capped at `MAX_BACKOFF_SECONDS`).
4. **Fresh by default.** Plain `eight76 usage` (and `usage snapshot` without flags) refreshes this machine's readings when they are older than `REFRESH_SECONDS`, records them, then shows the merged fleet view. `--local` stays offline-only. A reading that failed shows as an error beside the account, not as the old number presented as current; the old number may follow, clearly labelled with its age.
5. **Stale identity.** claude2 now holds a different account; it still shows the old account's 100% exhausted. When a reading comes from a different signed-in identity than the stored rows, replace the rows instead of keeping them.

## Tests

Unit tests for each item next to the code (`usage-snapshot.test.ts`, `usage-command` tests, collector tests with a fake `run`). Run changed test files with vitest and `pnpm exec tsc --noEmit` in `cli` and `sdk`. Then rebuild nothing; the orchestrator rebuilds the installed CLI.

## Report

Write `plans/usage-readers/reports/01-readers-and-fresh-readings.md`: root cause with evidence, each fix, tests with results, and the output of the debug path for claude2 after the fix.
