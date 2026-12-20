# Exit handling for Rex workers

## Summary

Rex exits now go through the same exit handling as process exits. `cli/src/daemon/launch/exit.ts` owns the active-delegation registry, credential settlement, route suspension, the single fallback launch (`handleDelegationExit`) and the new `handleRexExit`. The Rex forwarder's `onTerminal` passes exit code, signal, termination reason, stop reason, lost flag, output tail and duration. A lost Rex worker gets a recovery report through the outbox. Cancelled and `max-runtime` stops classify as `canceled` / `max-runtime` and never suspend a route or fall back.

## Changed files

- `cli/src/daemon/launch/exit.ts` (new): moved `ActiveDelegation`, `activeDelegations`, `matchesAttempt`, `settleDelegation`, `handleDelegationExit`; added `classifyRexExit` and `handleRexExit`; removed `settleRexDelegation`.
- `cli/src/daemon/delegations.ts`: code removed, imports from `launch/exit.js`; `fetchDelegationPreferences` exported.
- `cli/src/daemon/index.ts`: `onTerminal` calls `handleRexExit`; imports updated.
- `cli/src/runtimes/rex-forwarder.ts`: `RexTerminal` type, `onTerminal(executionId, terminal)`; quota learning call removed.
- `cli/src/daemon/usage-failure.ts` and its test: deleted (see deviations).
- Tests: `delegations.test.ts` (new "Rex exits" block, cleanup helper now `settleDelegation`), `rex-forwarder.test.ts`.

## Checks

| Check | Result |
| --- | --- |
| `pnpm --filter ./cli exec vitest run src/daemon/delegations.test.ts src/runtimes` | Observed: first run 100 passed, 2 failed (test double lacked `recordRouteEvent`); fixed |
| `... vitest run src/daemon/delegations.test.ts -t Rex` | Observed: 12 passed |
| `... vitest run src/runtimes src/daemon/recovery-report.test.ts src/daemon/classify.test.ts` | Observed: 89 passed |
| `pnpm --filter @876/agent-runtime typecheck` (`pnpm --filter ./cli` matches no package) | Observed: passed |
| `pnpm check:architecture` | Observed: passed |
| Full `delegations.test.ts` rerun after the test-double fix | Not run (only the Rex subset was rerun) |

Tests per row: usage-limit and auth exits suspend the route and create exactly one fallback launch through Rex; clean exit does nothing beyond credential revocation; lost worker queues a recovery report and does not fall back; cancelled and max-runtime (even with quota text in the tail) suspend nothing and launch nothing.

## Deviations

- **Audit file missing.** `plans/rex-delegation-and-activity/reports/delegation-parity-audit.md` does not exist, so I could not cite it. Line references come from the code itself.
- **No Rex output from the block.** The Rex client exposes no output; the exit `error` text is the only tail.
- **`learnRexQuotaFailure` removed.** It duplicated route suspension via a fleet lookup; the active delegation now supplies the account binding. Consequence: after a daemon restart (no active delegation in memory) a Rex quota exit no longer suspends a route. Say if you want a fallback for that case.
- **`handleRexExit` needs Projects credentials.** If `delegationApi()` returns null, nothing runs (before: settlement ran from the active entry's own api).
- `exit.ts` and `delegations.ts` import each other (call-time use only); `startDelegation` stays in `delegations.ts`.
- 876 MCP tools were not available; no session or `execution.report` call was made.

## Left

Nothing uncommitted-blocking; no commits made.
