# Resume for Rex workers

Issue: PROJ-1070. Base: `feat/rex-max-runtime` (PR #491). Branch: `feat/rex-resume`.

## Current code
`resume-command.ts` resumes a stopped worker's harness session through the process path only.

## Target
- `eight76 resume` on an Execution whose runtime binding is Rex launches the resume command through `runInRex`, as a new attempt of the same Execution (Phase 5b semantics: `rexAttempt` increments), carrying the same env, cwd and deadline handling.
- If Rex is unavailable, fail with the typed reason from `launch/reject-reasons.ts` when it exists, otherwise `invalid-config`.
- Tests: Rex resume builds the right harness resume command per harness (Claude, Codex, OpenCode) and records a new attempt; process resume unchanged.

## Rules
- Pre-launch: move code, do not wrap it; no compatibility re-exports, no version fields.
- Do not commit. Write the report to `plans/rex-delegation-and-activity/reports/<this file name>`: summary, changed files, checks run with results, deviations.
- Checks: scoped vitest for the files you touch (`pnpm --filter ./cli exec vitest run <paths>`), `pnpm --filter ./cli typecheck`, `pnpm check:architecture`.
- Audit with file and line references: `plans/rex-delegation-and-activity/reports/delegation-parity-audit.md`.
