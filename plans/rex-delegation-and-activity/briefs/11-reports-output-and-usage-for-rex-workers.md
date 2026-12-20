# Report fallback, live output and usage for Rex workers

Issue: PROJ-1069. Base: `feat/rex-max-runtime` (PR #491). Branch: `feat/rex-report-output-usage`.

## Current code
For process workers the launcher reads the worker's report file when no Execution Report arrived, taps live output for the observer, and collects token usage after exit (see the audit's Records rows). Rex workers get none of these.

## Target
- On a Rex terminal, if the Execution has no final report, read `reportPath` from the launch (stored with the forwarder registration) and submit it the same way as the process path.
- Live output: feed the block's output events from `RexClient.events` into the existing observer tap, rate-limited the same way.
- Usage: after exit run the same usage collection used for process workers, keyed by harness and session.
- Tests: report file submitted when missing and skipped when present; output reaches the tap; usage collected once.

## Rules
- Pre-launch: move code, do not wrap it; no compatibility re-exports, no version fields.
- Do not commit. Write the report to `plans/rex-delegation-and-activity/reports/<this file name>`: summary, changed files, checks run with results, deviations.
- Checks: scoped vitest for the files you touch (`pnpm --filter ./cli exec vitest run <paths>`), `pnpm --filter ./cli typecheck`, `pnpm check:architecture`.
- Audit with file and line references: `plans/rex-delegation-and-activity/reports/delegation-parity-audit.md`.
