# Exit handling for Rex workers

Issue: PROJ-1067. Base: `feat/rex-launch-owner` (Brief 06). Branch: `feat/rex-exit-handling`.

## Current code
Process exits go through `handleDelegationExit` (`delegations.ts` ~1474): exit classification, route suspension (`route-suspension.ts`), one automatic fallback attempt, recovery report on `lost`. Rex exits go only through `settleRexDelegation` (~1454), which revokes credentials.

## Target
- Move exit handling to `cli/src/daemon/launch/exit.ts`, runtime-neutral, taking the exit facts.
- The Rex forwarder's `onTerminal` passes the exit code, signal, termination reason and output tail (from the block when available) so Rex exits get the same classification, route suspension (advisory after PR #482), the single fallback launch through the Rex path, and a recovery report when the worker is `lost`.
- Cancelled and `max-runtime` stops (Briefs 04, 05) are classified as such and never trigger a fallback.
- Tests per row: usage-limit exit suspends and falls back once; auth exit; clean exit; lost worker gets a report; cancel and max-runtime do not fall back.

## Rules
- Pre-launch: move code, do not wrap it; no compatibility re-exports, no version fields.
- Do not commit. Write the report to `plans/rex-delegation-and-activity/reports/<this file name>`: summary, changed files, checks run with results, deviations.
- Checks: scoped vitest for the files you touch (`pnpm --filter ./cli exec vitest run <paths>`), `pnpm --filter ./cli typecheck`, `pnpm check:architecture`.
- Audit with file and line references: `plans/rex-delegation-and-activity/reports/delegation-parity-audit.md`.
