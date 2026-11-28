# PROJ-169: worker launches are never refused because of recorded quota

Work only in `/root/wt/agent-tools-main` (branch `fix/proj-169-quota-hint`). Read Issue PROJ-169 through `projects_read` if you can; otherwise this note is enough.

## Owner's rule
Recorded quota never refuses a launch. It only orders the candidates: known-available first, then unknown, then recorded-exhausted. Only a fresh refusal stops a launch: a live reading or probe that says exhausted now, or the harness's own 429 or quota text when it runs (that is recorded as the current time). Missing sign-in still refuses. A newer reading of a window supersedes an older exhaustion.

## Already done by the orchestrator (uncommitted, in `cli/src/daemon/`)
- `usage-ledger.ts` `bucketStatus`: an exhausted row is ignored when an available row of the same window kind was observed after it.
- `usage-preflight.ts` `evaluate`: a recorded exhaustion or a quota-suspended route no longer returns `exhausted`. It falls through to the reader and then the probe, and judges only on rows observed in this check. `runUsageStep`: when a known-good candidate exists, recorded-exhausted ones are passed over without a probe and named in the `chose` line.
- `usage-probe.ts` `probeBucket`: an older exhaustion no longer short-circuits the probe.
- Tests rewritten or added in `usage-preflight.test.ts`, `usage-preflight-command.test.ts` and `preflight.test.ts` (marked PROJ-169).

## Do
1. Read the diff (`git diff`) and correct it where it is wrong. Keep it small. Remove nothing else in the ledger.
2. Make `cd cli && npx tsc --noEmit -p .` pass. Two test mocks have the wrong `ProbeOutcome` shape: `exhausted` needs `evidence`, `available` needs `rows`.
3. Make `npx vitest run src/daemon --maxWorkers=1` pass. These failed after the change: `delegations.test.ts` (3: startup retry, live quota line, preferences fetch), `__tests__/fleet-acceptance.usage.integration.test.ts` (U1, U2, U3 real process, U4, U4b, U5) and `usage-preflight-command.test.ts` (the 0-return test). First check each one on a clean `git stash`-free copy: `git worktree add /tmp/proj169-base HEAD`, run the same test there, then `git worktree remove /tmp/proj169-base`. That tells you which failures this change caused. Where a test asserts the old rule (refusing on a recorded exhaustion with no fresh reading), rewrite it to assert the new rule and keep its intent: a fresh exhaustion still refuses before spawning, and a real quota exit still suspends the route and retries. Never delete or skip a test.
4. `cd /root/wt/agent-tools-main && pnpm agent-tools:build`.

No commits, pushes or Git state changes beyond the temporary worktree. No MCP writes. Use at most one heavy command at a time; the host has 7 GB and two other workers.

Report: `/root/projects/876-projects/plans/software-understanding/reports/fix-proj-169-report.md`: each failing test, whether this change caused it, and what you changed; commands and their real results.

End with the 876 report line from your prompt.
