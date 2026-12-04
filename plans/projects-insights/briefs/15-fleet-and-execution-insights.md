# Add fleet and execution metrics and insights

Issue: PROJ-314 · Plan: Projects statistics and insights, Phase 15 · Worker: Gemini Neon high (agy1-3-neon)

## Objective

Execution and fleet numbers become registered metrics: confirmed running workers, queue depth and hold reasons, outcomes, retries, missing reports and per-account quota. Home, Live View, reports and orchestrators read the same values.

## Where you work

Alone. **Start only after the fleet work (`feat/delegation-service-defaults`, PROJ-281 and PROJ-301) is merged to `main` and this branch is rebased on it** (Decision D11). The orchestrator confirms this before launch.

Earlier phases are merged into this branch:
- metrics are in `@876/projects/metrics` (`sdk/src/metrics/`), with the registry in `sdk/src/metrics/registry/`, the server module in `apps/api/src/modules/statistics/` and the SDK resource `projects.metrics`;
- insight components are in `src/design-system/insights/`;
- My Work has `assigned`, `created` and `agentWork` sections.

Read the earlier phase reports in `plans/projects-insights/reports/` only for exact names; the code is the source of truth.

## Facts you need (verified 2026-12-04 unless marked)

- After the fleet merge, read these on `main` before you write anything: `src/features/fleet/fleet-model.ts`, `fleet-view-model.ts`, `usage-page.tsx`, `accounts-strip.tsx`; `apps/api/src/modules/delivery/delivery.machine-service.ts` and `delivery.accounts-service.ts`; `sdk/src/fleet-digest.ts`, `sdk/src/machines.ts`, `sdk/src/usage-ledger.ts`. They hold the current reconciled state and quota readings.
- `Execution` statuses: `queued|running|completed|failed|canceled|quota-exhausted|killed|interrupted` (`sdk/src/delivery-enums.ts:163`). Canceled is not a failure. A report may be synthetic ("876 wrote this report because the worker ended without one"); find the flag on `ExecutionReport` in `apps/api/prisma/schema/delivery.prisma`.
- Phase 1 registered `executions-running` and `executions-failed`.

## Requirements

1. **Register** (category `delivery` or `fleet`, scopes as noted):

   | Key | Scopes | Rule |
   | --- | --- | --- |
   | `workers-confirmed-running` | organization, project, user | Counts only executions the server has reconciled as running with a recent heartbeat, using the same rule the fleet board uses. Breakdown `machine`. |
   | `executions-queued` | organization | Breakdown `hold-reason`. |
   | `execution-queue-wait` | organization | Flow, duration: median wait from queued to started. |
   | `execution-outcomes` | organization, project, user | Flow. Breakdown `status`, with canceled separate. |
   | `execution-success-rate` | organization, project, user | Completed ÷ (completed + failed + killed + interrupted + quota-exhausted), in basis points, from totals (never an average of rates). |
   | `executions-per-issue` | organization, project | Average attempts per Issue with any execution in the window. |
   | `executions-missing-report` | organization, project | Finished executions whose only report is synthetic. |
   | `worker-slots-free` | organization | Snapshot. Breakdown `machine`. |
   | `quota-remaining` | organization | Snapshot, percent. Breakdown `account-window`, one row per account and window with the reading's age. Never summed or averaged; the group value is the lowest remaining. |

2. Add runners in `apps/api/src/modules/statistics/` that call the fleet services' read functions. You may add read-only exports to the delivery modules if a function isn't exported; change nothing else there.
3. **Insights:**
   - add catalog entries (Phase 14) for running workers, queue, success rate, slots free and quota;
   - put a "Fleet" headline row on Home's Active agents tile context ("3 running · 2 queued · 1 failed today") using these metrics;
   - leave the fleet pages to their owners unless the fleet orchestrator's plan says otherwise.
4. **Tests:** each runner against fixtures; canceled never counted as failed; synthetic reports counted as missing; quota never averaged.

## Constraints

- Work only in `/root/wt/projects-insights` (branch `feat/projects-insights`; `node_modules` are linked from `/root/projects/876-projects`). If a phase running beside you is named under "Where you work", don't touch its files.
- Before any command, set `PROJECTS_DATABASE_URL` and `PROJECTS_DIRECT_DATABASE_URL` to `postgresql://invalid:invalid@127.0.0.1:9/none`. No `prisma migrate`, `prisma db` or `*-db` test configs.
- Don't edit: `src/features/{fleet,agents,delivery}/**`, `src/app/api/delivery/**`, `apps/api/src/modules/{delivery,agent-sessions,execution-requests}/**`, `apps/api/prisma/**`, `src/design-system/theme/tokens.css`, `sdk/src/resources/{machines,delivery}.ts`, unless this Brief says otherwise. Another orchestrator's fleet work owns them.
- Pre-launch: no compatibility aliases, re-exports, old routes or version fields. Replace and delete.
- No raw colours (a test enforces it). Reuse `src/design-system/insights/` and the dashboard charts.
- Heavy commands only through `eight76 heavy` (for example `eight76 heavy --class check -- pnpm --filter @876/projects typecheck`). Run vitest by path with `--maxWorkers=1`, never the whole suite.
- Don't commit, push, switch branches, stash or reset. The orchestrator reviews and commits.
- If your quota is running out, stop, write the report with what is done and what remains, and leave the tree compiling.

## Out of scope

Fleet page redesign, quota attribution per Issue, model comparisons.

## Verification

Report the real output of each:

- `pnpm --filter @876/projects typecheck`
- `pnpm --filter @876/projects-api typecheck`
- web `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit -p tsconfig.json`
- the statistics and Home tests by path

## Deliverables

Write `plans/projects-insights/reports/15-fleet-and-execution-insights.md` (Summary, Changes, Changed files, Verification table, Deviations, Known limitations).

## Checks (2026-12-04)

The fleet branch (#12) is merged into this branch. Don't run typecheck, lint or `eight76 heavy`, because the orchestrator runs those on hostbox. You may run your own test files directly with `node_modules/.bin/vitest run <path>`. Don't commit.
