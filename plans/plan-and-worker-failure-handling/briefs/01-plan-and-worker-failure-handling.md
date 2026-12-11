# Fix plan supersession, plan hand-over and worker failure reporting

Issues: PROJ-761, PROJ-762, PROJ-763, PROJ-764 · Repository: 876-projects · Working tree: `/root/wt/projects-run-fixes` (branch `fix/plan-and-worker-failure-handling`, from `origin/main`)

Read each Issue in full first (`projects_read` resource `issue`). Read `AGENTS.md` and only the matching rule rows. Edit only this working tree. Do not commit, push, deploy or touch any other checkout.

## 1. plan.supersede drops its input (PROJ-762)

- The workflow is declared in `mcp/src/planning-tools.ts` and errors go through `apps/api/src/http/errors.ts`. Find the handler that runs `plan.supersede` and the service it calls.
- The service receives `tenantId`, `projectId`, `targetType`, `targetId`, `reason` and `provenance` as undefined. Pass the validated input, the caller's tenant and a provenance object built from `authorExecutionId`, the same way other plan workflows do (for example `plan.link`).
- Add a test that runs the workflow end to end with the input from PROJ-762 and asserts that the predecessor ends up superseded and linked to the successor.

## 2. Plan locked after a planning-only Run completes (PROJ-761)

- The refusal `plan/completed` ("This plan belongs to a completed run and cannot change") is raised near `apps/api/src/modules/delivery/delivery.execution-service.ts` and `delivery.run-finalize.ts`.
- Change it so that when the Plan's Run completed without delivering anything (no phase Issue done, no merged PR, no final non-planning Execution Report), an import from a new Run on the same Issue takes over the Plan: re-pin it to the new Run and apply the import. A Run that delivered work still locks its Plan.
- Tests: planning-only Run hand-over succeeds; delivered Run still refuses with `plan/completed`.

## 3. Recovery report names the cause (PROJ-764)

- `cli/src/daemon/recovery-report.ts` writes the synthetic report. Keep secrets redacted, but capture the harness's last stderr lines (at most 5, 500 characters) locally and put a one-line **Cause** in the report from the last non-empty error line. Known patterns get a plain cause: "payment is past due" → "Account subscription refused (billing)"; "cannot be used with root/sudo privileges" → "Root launch refused (set rootSandbox)"; quota and rate-limit messages → "Out of quota".
- `eight76 children` shows the same one-line cause instead of "fix environment: unknown".
- When the cause is a billing or authentication refusal, the report's next action says to fix the account, not to re-delegate.
- Tests with fixture stderr for each pattern and for an unknown error.

## 4. Refused accounts stay routable (PROJ-763)

- Quota reading: `cli/src/daemon/usage-snapshot.ts`, `sdk/src/usage-ledger.ts`, `src/features/fleet/fleet-model.ts`, `sdk/src/metrics/registry/fleet.ts`.
- When a worker exit is classified as a billing or authentication refusal (section 3), record it on the account. Delegate refuses that account (clear error naming the cause) until a later successful quota read or a successful worker run clears it. `eight76 fleet status` and the fleet board show "refused: <cause>" instead of "needs verification".
- Tests for marking, refusing and clearing.

## Verification

Run the scoped tests for each package you change and one typecheck per package (`NODE_OPTIONS=--max-old-space-size=3072`), one at a time. Memory is tight.

## Report

Write `plans/plan-and-worker-failure-handling/reports/01-plan-and-worker-failure-handling-report.md`: per Issue, what changed (files), tests and results, and anything not done. Then return a short summary.

## Continuation (2026-12-11)

A container restart stopped the first run partway. Its edits are on disk in this working tree (about 6 files, including `apps/api/src/modules/delivery/delivery.plan-import.ts` hand-over changes). Review `git status` and `git diff`, finish the remaining sections, and do not redo or discard finished work.
