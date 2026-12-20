# Rex workers on the fleet board

Issue: PROJ-1066. Base: `feat/rex-max-runtime` (PR #491). Branch: `feat/rex-fleet-board`.

## Current code
Admission and board rows come from `admission-board.ts` and `delegate-admission.ts` through engine entries. Rex blocks have no engine entry, so the board shows 0 running while Rex workers run.

## Target
- Rex Executions write the same admission record as process workers (slot taken at launch, released on the forwarder's terminal update), with no gating added: admission stays advisory (D12, D17).
- The board lists Rex workers with machine, Issue, harness, model, runtime `rex`, block ref, age and memory when known.
- The daemon's worker count and `eight76 fleet status` include Rex workers.
- Tests: board row appears on launch and disappears on terminal; counts include Rex; a refused admission never blocks a Rex launch.

## Rules
- Pre-launch: move code, do not wrap it; no compatibility re-exports, no version fields.
- Do not commit. Write the report to `plans/rex-delegation-and-activity/reports/<this file name>`: summary, changed files, checks run with results, deviations.
- Checks: scoped vitest for the files you touch (`pnpm --filter ./cli exec vitest run <paths>`), `pnpm --filter ./cli typecheck`, `pnpm check:architecture`.
- Audit with file and line references: `plans/rex-delegation-and-activity/reports/delegation-parity-audit.md`.
