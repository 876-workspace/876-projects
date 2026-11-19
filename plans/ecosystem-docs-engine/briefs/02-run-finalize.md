# Phase 2: One finalize step ends every run, and completed plans stay as they were

Role: implementer. Model: Claude Sonnet (full implementation Brief). Owns: `cli/src/**` (new `run-finalize*.ts` and its wiring in `cli.ts`), `apps/api/src/modules/delivery/**`, `apps/api/src/modules/plans/**`, `apps/api/src/modules/workflows/**` (registration of `run.finalize` only), `sdk/src/**` types for the new contracts, new Prisma migration files under the API's prisma folder, and tests next to each.

## Binding decisions
- D02: `plans/<slug>/` is a temporary working folder. A completed Plan is read-only; a later run writes a new plan and links the old one with the existing `plan.supersede` workflow.
- D08: `eight76 run finalize --run <id> [--pr <url>] [--dry-run]` and the `run.finalize` workflow. Steps, in order, each idempotent and recorded:
  1. `plan-import`: import the run's plan folder (the folder whose plan.md names this Run, or `--plan <folder>`), final.
  2. `decisions`: confirm every `decisions/D*.md` exists as a Decision record on the Run.
  3. `links`: link commits on the branch and the PR; read the PR's real state (open/merged/closed) with `code.reconcile`; never assume merged.
  4. `docs-check`: run docs.check on the run's changed paths; unresolved requirements fail the step (no exception unless a recorded no-impact reason exists).
  5. `children`: list child executions of this run; cancel those still running that this run launched (delegate.cancel), wait for exit, record each.
  6. `worktrees`: remove worktrees registered to this run only when clean and their HEAD is on the remote; otherwise list them under `remaining`.
  7. `temp`: delete temp paths the run registered (launcher exports under /tmp named with the run or execution id).
  8. `plan-folder`: when the PR is merged or `--remove-plan-folder` is passed, delete `plans/<slug>/` from the working tree (the orchestrator commits it).
  9. `receipt`: write a `cleanup_receipt` record on the Run: `steps[{name, status: done|skipped|failed, detail}]`, `remaining[]`, `recovery` text. Re-running finalize updates the same receipt.
- Never touch resources of another run or uncommitted worktrees.

## Steps
1. Find the existing owners first: `cli/src/daemon/cleanup.ts`, `cli/src/daemon/engine.ts` (finalize logic), `apps/api/src/modules/delivery/delivery.plan-import.ts`, the `run.complete` and `plan.supersede` workflow handlers. Reuse them; do not duplicate.
2. API: add the `cleanup_receipt` model (Prisma migration file only), repository, and read/write through the existing resource registry so `projects_read resource cleanup_receipt` works.
3. API: plan immutability. When the Plan's Run is completed, `plan.import` and plan updates return error code `plan/completed` with message: "This plan belongs to a completed run and cannot change. Write a new plan in a new folder and link it with the plan.supersede workflow." Add a test.
4. API: register workflow `run.finalize` (dryRun supported) that performs the server-side steps (1-4, 9) and returns the client-side work (5-8) as a list for the CLI.
5. CLI: `eight76 run finalize` calls the workflow, performs steps 5-8 locally, posts results back, prints one line per step.
6. Fix the plan.import bug found 2026-11-18: `apps/api/src/modules/delivery/delivery.plan-import.ts` calls `deliveryService.createRun` with `planId` but no plan revision id, so `validateRunPlanPin` in `delivery.service.ts` fails with "Plan and revision must be supplied together" whenever an import creates a Run. Pass the revision id of the plan just written, and when the Issue already has an active Run without a plan (an orchestrator session started first), attach the plan to that Run instead of creating a second Run. Add a test for both.
7. Tests: unit tests for each step's idempotency, the immutability error, and a CLI test with a fake API. Run `pnpm vitest run` on the new and touched test files and `pnpm tsc --noEmit` for `apps/api` and `cli`.

## Report
Files changed, the migration file name, each check as observed. Do not commit.

## Continuation (2026-11-18 18:02)
The first attempt (agy4 Sonnet, weekly quota exhausted mid-run) left uncommitted edits: `apps/api/prisma/schema/delivery.prisma`, `apps/api/prisma/migrations/20261118180000_run_cleanup_receipt/`, `apps/api/src/http/errors.ts`, `apps/api/src/modules/delivery/delivery.plan-import.ts`, `apps/api/src/modules/delivery/delivery.repository.ts`. Review them, keep what is right, finish every step. Do not touch `cli/src/integration/setup.ts`, `sdk/src/ai-catalog/**`, `mcp/src/delegate-tools.ts` (orchestrator edits) or the Owns files of Brief ede-01r-876-repairs (another worker is in them).

## Continuation 2 (2026-11-19, Gemini Neon xhigh)
Two earlier attempts left uncommitted work for this Brief in the tree: everything under `apps/api/src/modules/delivery/**`, `plans/**`, `workflows/**`, `sdk/src/**`, `apps/api/prisma/schema/delivery.prisma`, `apps/api/src/http/errors.ts`, `apps/api/src/platform/ids.ts`, migration `20261118180000_run_cleanup_receipt/`, and the new `delivery.run-finalize.ts`, `sdk/src/run-finalize*.ts`. Treat all of it as unreviewed: read it critically, fix what is wrong, delete what is duplicated, and finish every step (the CLI `eight76 run finalize` command in `cli/src/**` is not written yet). Your report must list which pre-existing edits you kept, changed or removed.
Another worker is doing Phase 3a at the same time. Do not touch `apps/api/src/modules/docs/**`, `apps/api/prisma/schema/docs.prisma` or migration `20261118182000_docs_page_archive/`.
Quality bar: this code ends every run and deletes files; a wrong step loses work. Every client-side step (children, worktrees, temp, plan-folder) must refuse anything not registered to this exact Run, and must be safe to run twice. Write the tests before calling it done, and run them.
