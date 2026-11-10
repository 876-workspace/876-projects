# Phase 17j: Machine findings from recorded facts

Size: M. Worker: Gemini (any agy account). Index: `briefs/17-reviews-findings-corrections.md`. Depends on 17h (accepted).

## Goal

Failed verifications and out-of-scope file changes become findings automatically, with provenance `machine`, so reviewers start from facts. It is deterministic: no model is called, nothing is delegated, and a failing check is recorded as a possible defect, not a confirmed one (D19).

## Decisions that apply

- **D19**: deterministic integrations keep provenance and are distinguished from reviewed defects; a failing command is not automatically a confirmed implementation defect; no automatic AI.
- **D20**: evidence by reference.

## Context

- Verification rows: `Verification` (`apps/api/prisma/schema/delivery.prisma`: `runId`, `briefId`, `executionId`, `name`, `kind`, `status`, `summary`, `command`). 17a §3 names the read function.
- Scope: Brief `scopePaths` and `forbiddenPaths` (Phase 05 columns, see `delivery.prisma` `Brief`). Changed files per Execution: `RepositoryChange` and `RepositoryChangedPath` from Phase 09 (`delivery.attribution.ts` `getAttribution`, `software.repository.ts`).
- Path matching: `matchesGuidancePath(globs, paths)` in `sdk/src/guidance/` (already used by decision code-path references).
- Review service and storage from 17b; report finalization in `apps/api/src/modules/delivery/delivery.report-service.ts` (`finalizeExecutionReport`).
- Tool text: `guidance/reviews.md` §`review_machine_scan`.

## Scope

You may change only: `apps/api/src/modules/reviews/reviews.machine.ts` (new) and its test, `reviews.routes.ts` and `reviews.controller.ts` (one route), `apps/api/src/modules/delivery/delivery.report-service.ts` (one guarded call after finalize), `sdk/src/resources/reviews.ts` (`machineScan`), `mcp/src/review-tools.ts` and its test (one tool), the tool-count and tool-budget tests, and `sdk/src/types/reviews.ts` (result schema).

## Steps

1. `runMachineScan(organizationId, executionId)` in `reviews.machine.ts`:
   - load the Execution and its Brief; unknown → not found;
   - **Verification findings**: every `Verification` for this Execution (or its Brief and Run when `executionId` is null) with `status` `failed` produces a finding `{ title: "<name> failed", category: kind in ('typecheck','build','tests','test') ? 'incorrect-implementation' : kind === 'lint' ? 'maintainability' : 'incorrect-implementation', severity: lint ? 'minor' : 'major', cause: 'unknown', attribution: 'unknown', evidence: [{ kind: 'verification', id }], description: summary }`;
   - **Scope findings**: from the Execution's change records, every changed path not matching `scopePaths` (when the Brief lists any) or matching `forbiddenPaths` produces one finding per path group `{ title: "Changed outside the Brief's scope", category: 'scope-violation', severity: 'major', cause: 'unknown', attribution: 'unknown', evidence: file items for up to 20 paths (plus a note "and N more") }`;
   - dedupe: each machine finding carries a key (`verification:<id>` or `scope:<sha256 of the sorted path list>`); a key already present on a machine finding of this Execution is skipped;
   - if there are new findings, create one `ExecutionReview` through the 17b repository: `verdict: 'inconclusive'`, `provenance: 'machine'`, `reviewerUserId` and `reviewerExecutionId` null, `summaryMarkdown: 'Machine scan of recorded facts. Findings are possible defects until a reviewer confirms or dismisses them.'`, `sourceRef: 'machine:' + executionId + ':' + <first new key>`, all findings `provenance: 'machine'`;
   - return `{ created: number, skipped: number, reviewId: string | null }`; with nothing new it writes nothing;
   - never import or call delegation modules or any model client.
2. Route `POST /executions/:id/machine-scan`; SDK `reviews.machineScan(organizationId, executionId)`; MCP tool `review_machine_scan` (`execution` parameter; text exact from `guidance/reviews.md`; orchestrator and full profiles).
3. In `finalizeExecutionReport` (delivery.report-service.ts), after the report is finalized and the success result is built, call `runMachineScan` inside `try/catch` that logs and ignores any error. It must not change the report result or delay it by more than the scan (await it, with the catch).

## Tests to write

1. A failed `tests` verification yields one finding with category `incorrect-implementation`, severity `major`, cause `unknown`, attribution `unknown`, provenance `machine`, and a `verification` evidence item; a failed `lint` yields `maintainability` / `minor`.
2. Passed or pending verifications create nothing.
3. Changed paths: two inside scope and one outside create one `scope-violation` finding listing the outside path; a forbidden path creates one even when the Brief has no `scopePaths`.
4. Running the scan twice creates findings once (the second returns `created: 0`, `skipped` ≥ 1, `reviewId: null`).
5. The machine review has verdict `inconclusive` and provenance `machine`; it does not appear as a decisive verdict in the effective-verdict logic (17f test: a later human `accepted` stands).
6. `finalizeExecutionReport` still returns the report when the scan throws (mock the scan to throw).
7. The scan module does not import the delegation modules or an AI client (assert on its import list).
8. MCP tool: calls `reviews.machineScan` once and returns the counts; text equals `guidance/reviews.md`.

## Done when

- `pnpm --filter @876/projects-api exec vitest run src/modules/reviews src/modules/delivery/__tests__/delivery.report-service.test.ts` passes. Observed. Then the whole `src/modules/delivery` suite. Observed.
- `pnpm exec vitest run` and `pnpm exec tsc --noEmit` in `mcp` pass. Observed.

## Not in this brief

GitHub review comments, CI provider integration, static-analysis output (later Issues). Confirming a machine finding (that is the reviewer's `finding_update` / next review).

## Report

`plans/preferences-and-planning-records/reports/17j-machine-findings-report.md`.
