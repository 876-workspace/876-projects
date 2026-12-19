# Documentation duties in implementation and Issue completion

Issue: PROJ-975 · Plan: Developer documentation publications and source discovery, Phase 12 · Worker: Claude Duet (Opus 5.5)
Decisions: D08, D10

## Objective

Documentation becomes part of implementation: the canonical charter rule is replaced, execution reports carry docs receipts, and `required` enforcement holds Issue completion until affected contracts are drafted and validated.

## Where you work

Repository `raheemja/876-projects`. Create branch `feat/docs-duties` from `origin/feat/docs-entity-check` (the previous phase's branch, so you build on its code). Commit, push and open one pull request from `feat/docs-duties` into `feature/documentation-publications`. Follow the Duet working rules in `plans/documentation-publications/runbook.md`. Edit `sdk/src/guidance/charter.ts`, `sdk/src/guidance/seed.ts` (docs guidance cards), the delegation and planning guidance sources in `sdk/src/guidance/`, `apps/api/src/modules/delivery/delivery.completion.ts`, the execution report schema for docs receipts, and tests. After merge the orchestrator publishes the guidance and runs `eight76 guidance sync`; you do not need 876 Projects access.

## Current code

- `sdk/src/guidance/charter.ts` (around line 40): "The last phase of every plan is documentation: a Gemini writer reads the merged code first, writes Stripe-style pages and publishes them with the `docs.write` workflow to the owning project."
- Completion evaluates docs debt through `resolveEffectiveDocsGate` (replaced in Phase 3) and `evaluateRunDocs` in `docs.reconcile.ts`.

## Target shape

1. Replace the charter sentence with: before changing code, call `projects_context` and `docs.check` with your paths; draft docs for every contract you add or change (endpoint, SDK method, public type, error code, event, configuration) in the same Run with `docs.write`, following the template `docs.check` returns; provision the publication when it is missing; derive everything from source; report unresolved gaps; publishing happens after merge. Dedicated docs workers only for backfills.
2. Execution reports gain `docs`: receipts (`pageId`, `revisionId`, `status`), unresolved required changes, and the recovery file path when the docs service was unavailable.
3. Under `required` and `strict`, Issue completion for a Run with unresolved required changes is held with a clear reason, unless an exception is recorded by someone with `documentation.manage`. Merged code is never shown as unmerged because docs are missing.
4. Under `strict`, the PR check reports docs status.
5. Outage path: when `docs.write` fails, the worker writes units to `.876/docs-drafts/<runId>/` and reports it; finalize retries those files.

## Tests

Completion hold under `required`, exception path, `advisory` never holds, report schema with receipts, retry of recovery files. Run `pnpm check:instructions` if the repository has it. Run only the test files you changed or added (`pnpm vitest run <files>`). No full suite, no repository-wide `tsc`; the orchestrator runs one typecheck at the end of the delivery. A test that needs a database you do not have is reported as not run, with the reason.

## Out of scope

CLI commands (Phase 13).

## Report

Write `plans/documentation-publications/reports/12-documentation-duties-in-implementation.md` with Summary, Changes, Changed files, Verification (commands and results), Deviations and Known limitations. Commit the report on your branch with the code, in its own `docs(plans):` commit.
