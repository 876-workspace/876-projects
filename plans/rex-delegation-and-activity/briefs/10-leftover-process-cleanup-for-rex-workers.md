# Leftover process cleanup for Rex workers

Issue: PROJ-1068. Base: `feat/rex-max-runtime` (PR #491). Branch: `feat/rex-leftover-cleanup`.

## Current code
Process path: `engine.ts:3616-3679` and `cleanup.ts` find processes left after the leader exits and stop them after a grace period. Rex: closing a block does not sweep children, so dev servers or test runners started by a worker keep running.

## Target
- When the forwarder records a terminal for a recipe block (exit, cancel or max-runtime), find descendants of the recorded worker pid (and the block's process group when Rex reports one) still alive, wait the same grace period, then stop them using `cleanup.ts` helpers. Log what was stopped in the same format as the process path, and include the list in terminal metadata (`leftoverProcesses`).
- Never touch blocks adopted from a user terminal.
- Tests with a fake process table: leftovers stopped after grace; none when clean; user blocks untouched.

## Rules
- Pre-launch: move code, do not wrap it; no compatibility re-exports, no version fields.
- Do not commit. Write the report to `plans/rex-delegation-and-activity/reports/<this file name>`: summary, changed files, checks run with results, deviations.
- Checks: scoped vitest for the files you touch (`pnpm --filter ./cli exec vitest run <paths>`), `pnpm --filter ./cli typecheck`, `pnpm check:architecture`.
- Audit with file and line references: `plans/rex-delegation-and-activity/reports/delegation-parity-audit.md`.
