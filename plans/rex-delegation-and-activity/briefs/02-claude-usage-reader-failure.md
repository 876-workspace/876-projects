# Claude usage reader failure while the account runs workers

Issue: PROJ-1044 (Goal: accurate usage readings for every account)
Worker: Codex Sol medium (gpt-6.2-sol), powerhouse
Branch: `fix/claude-usage-reader-failure` from `origin/main` of 876-workspace/876-projects. Do not commit, push or rewrite history. Report to `/root/cx-usage-reader-report.md`.
Decisions: D23 (verify usage independently; failures never block delegation), D24 (one usage state per provider account).

## What is known (orchestrator diagnosis, 2026-12-20)
- `eight76 usage` showed both claude3 (`CLAUDE_CONFIG_DIR=/root/.claude-account3`) readings 2h8m old with `unreadable: reader-failed`, while a claude3 worker ran on powerhouse. On powerhouse `/root/.876/daemon/usage.json` still stamps claude3 rows `unreadableReason: reader-failed` (`unreadableAt` 1797733916).
- The reader command itself works: `CLAUDE_CONFIG_DIR=/root/.claude-account3 claude -p /usage --output-format json` exits 0 in about 5 s and its `result` contains "Current session: 100% used · resets Dec 20, 5:30am (UTC)" and "Current week (all models): 32% used · resets Dec 23, 3pm (UTC)", which `readClaudeUsage` in `cli/src/daemon/usage-readers.ts` parses.
- `cli/src/daemon/usage-snapshot.ts` line ~281: `readHarnessUsage(...).catch(() => ({ status: 'failed' as const }))` discards the exception, so `readerState` records `reader-failed` with no message. That is why the failure was silent.
- The daemon builds the reader's environment in `usage-snapshot.ts` (around line 85-95: `CLAUDE_CONFIG_DIR = expandConfigLocation(env.CLAUDE_CONFIG_DIR?.trim() || join(env.HOME, '.claude'), home)`). The daemon runs from `/root/wt/agent-tools-main/cli/dist/daemon.js`.

## Tasks
1. Find the real cause. Reproduce the daemon's read for the claude3 route in a test or a script that calls the same functions with the same environment-building code (`readHarnessUsage` plus the env builder), not a hand-written command. Check at least: the environment and working directory passed (HOME, CLAUDE_CONFIG_DIR, PATH, cwd), a thrown error inside `readHarnessUsage` or `run`, output on stderr that `failure()` misclassifies, the JSON `result` text when the session window is at 100%, and concurrent reads while a worker of the same account is running. Do not read worker run logs or transcripts.
2. Fix the cause at its source, with a test that fails before the fix.
3. Make failures visible: the `.catch` keeps the error message (`{ status: 'failed', message }`), and `readerState` stores it. `eight76 usage` shows the reason and its time for a failing reader. Add a test.
4. A reading that says the session window is 100% used is a successful read with an `exhausted` row, never `reader-failed`. Add a test with that exact text.
5. Do not change admission, launch or delegation code. Readings never block a launch (D17).

## Checks
- `pnpm --dir cli exec vitest run src/daemon/usage-collector.test.ts src/daemon/usage-snapshot.test.ts src/daemon/usage-readers.test.ts` (plus any test file you add)
- `pnpm --dir cli exec tsc --noEmit`

## Report
The cause with evidence, the fix, tests by name, exact commands and results, anything not done.
