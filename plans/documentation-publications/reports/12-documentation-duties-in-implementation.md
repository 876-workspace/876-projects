# Report: Documentation duties in implementation and Issue completion

Issue: PROJ-975 · Phase 12 · Branch `feat/docs-duties` (from `feat/docs-entity-check`) · Pull request into `feature/documentation-publications` · Worker: Claude Duet (Opus 5.5)

## Summary

Documentation is now part of implementation. The charter and the docs guidance tell every worker to call `projects_context` and `docs.check` before changing code, draft docs for each contract it adds or changes in the same Run with `docs.write`, let `docs.write` provision a missing publication, report unresolved gaps and leave publishing to after merge; dedicated docs workers are only for backfills. Execution Reports carry a `docs` section (receipts, unresolved required changes, recovery path). Under `required` and `strict` enforcement a Run's required documentation changes without a draft hold Issue completion, with a message that says the code stays merged, unless someone who maintains Docs records an exception. A docs status for the pull request check is available per Run, failing only under `strict`. When `docs.write` cannot reach the docs service, the worker's units are saved under `.876/docs-drafts/<runId>/` and `eight76 run finalize` retries them before the server's docs check.

## Changes

- Guidance:
  - `sdk/src/guidance/charter.ts`: the "last phase of every plan is documentation" sentence is replaced by the implementation duty above.
  - `sdk/src/guidance/seed.ts`: the Docs section of the process guidance, the "After the delivery" plan guidance and the `projects/cards/docs-loop` card now describe docs drafted in the same Run, receipts in the report, the outage path and the completion hold (the card stays under its 120-word limit).
  - `sdk/src/docs-rules.ts`: the contract blocker message says the code stays merged and names the exception path.
- Reports: `sdk/src/delivery-provenance-types.ts` adds `executionReportDocsSchema` (`receipts` with page, revision and status; `unresolved` entity keys with reasons; `recoveryPath`), `reportDocs`, an optional `docs` on the report and on `CreateExecutionReportInput`. The API accepts `docs` on report create, stores it in the report's artifact metadata (`withDocsMetadata`) and serializes it back as `docs`.
- Completion (`apps/api/src/modules/docs/docs.duties.ts`, new; `docs.reconcile.ts`):
  - `runUnresolvedRequiredChanges` runs Phase 11's entity check over the Run's changed paths; `docsDebtForRun` adds the unresolved entity keys to the contract debt that `resolveHardCompletionBlockers` already turns into the `docs-gate-contracts` blocker when the gate is on (`required` and `strict`; `advisory` and `disabled` resolve to gate `off` and never hold).
  - A documentation exception is a requirement resolution with id `docs-exception` and a new `recorded_by` column (migration `20261219190000_docs_completion_exceptions`). With an exception, the Run's documentation debt is emptied. `POST /projects/:projectId/docs/runs/:runId/exception` records one: people need `docs.maintain`, workers need `documentation.manage` (worker route authorization).
  - `GET /projects/:projectId/docs/runs/:runId/status` returns the docs status for the Run's pull request (`docsCheckStatus`): `failure` under `strict` with unresolved changes, `neutral` under `required`, `success` when everything has a draft or an exception is recorded, nothing for `advisory`.
- Outage path:
  - `sdk/src/docs-drafts-recovery.ts` (new): the recovery file format and paths.
  - `mcp/src/docs-drafts-recovery.ts` (new) and `docs-unit-tools.ts`: when `docs.write` fails because the service is unavailable, the batch is saved and the error names the path to put in the report.
  - `cli/src/run-docs-drafts.ts` (new) and `run-finalize.ts`: finalize delivers each saved batch through `docs.writeUnits`, removes delivered files, prints what stayed and lists it under remaining.

## Changed files

- `sdk/src/guidance/charter.ts`, `sdk/src/guidance/seed.ts`, `sdk/src/docs-rules.ts`, `sdk/src/delivery-provenance-types.ts`, `sdk/src/docs-drafts-recovery.ts` (new), `sdk/src/contracts.ts`
- `apps/api/prisma/schema/docs.prisma`, `apps/api/prisma/migrations/20261219190000_docs_completion_exceptions/migration.sql` (new); `apps/api/src/modules/docs/docs.duties.ts` (new), `docs.reconcile.ts`, `docs.controller.ts`, `docs.routes.ts`; `apps/api/src/modules/delivery/delivery.schemas.ts`, `delivery.controller.ts`, `delivery.serializers.ts`, `delivery.worker-authorization.ts`
- `mcp/src/docs-drafts-recovery.ts` (new), `mcp/src/docs-unit-tools.ts`; `cli/src/run-docs-drafts.ts` (new), `cli/src/run-finalize.ts`
- Tests: `apps/api/src/modules/docs/__tests__/docs.duties.test.ts` (new), `docs.reconcile.test.ts`, `apps/api/src/modules/delivery/__tests__/delivery.completion.test.ts`; `mcp/src/docs-drafts-recovery.test.ts` (new); `cli/src/run-docs-drafts.test.ts` (new)

## Verification

- `cd apps/api && pnpm exec vitest run --config vitest.config.ts src/modules/docs/__tests__/docs.duties.test.ts src/modules/delivery/__tests__/delivery.completion.test.ts src/modules/docs/__tests__/docs.reconcile.test.ts`: 72 passed (completion held under `required` for a changed contract without a draft; an exception releases it; `advisory` never holds, from the existing test; exception recording and refusal; pull request status per enforcement; report receipts; the merged-code message).
- `cd sdk && pnpm exec vitest run src/guidance/ src/delivery-provenance-types.test.ts`: 113 passed.
- `cd mcp && pnpm exec vitest run src/docs-drafts-recovery.test.ts src/docs-unit-tools.test.ts`: 26 passed.
- `cd cli && pnpm exec vitest run src/run-docs-drafts.test.ts src/run-finalize.test.ts`: 40 passed, 1 failed. The failure (`finds a squash-merge commit for --pr on main …`) fails the same way on the base branch.
- `prisma validate` with a placeholder URL: valid. Type check of the touched files: no new errors (the API's `TERMINAL_RUN_STATUSES` re-export clash and `delivery.worker-authorization.ts` nullability errors exist on the base branch). ESLint: warnings only, all on lines this phase did not add.
- `pnpm check:instructions`: the repository has no such script.

Not run:

- The migration was not applied to any database.
- No pull request check was posted to GitHub (see Deviations).

## Deviations

- Repository: `876-workspace/876-projects`, as in earlier phases.
- The completion hold reuses the existing `docs-gate-contracts` blocker rather than adding a new blocker kind, so every place that already explains or counts that blocker keeps working; its message now says the code stays merged and how an exception is recorded. Merge state is untouched: the hold applies to Issue and Run completion only.
- Pull request check: the API has no code that writes GitHub check runs or commit statuses today, only readers. This phase adds the docs status per Run (`GET …/docs/runs/:runId/status`) for a CI step or the GitHub integration to post; posting it is left for whoever wires the check.
- Report receipts are stored in the report's artifact metadata (a JSON column) instead of a new column, so no report migration is needed.
- `delegation` and planning guidance: the Brief names "the delegation and planning guidance sources"; the docs duty lives in the process guidance and the plan convention guidance in `seed.ts`, which is where those sources say who writes docs.

## Known limitations

- The status endpoint recomputes the entity check for the Run on each call.
- Outage detection treats the API as unavailable for `projects/api-unavailable` and `projects/internal-error`; a refusal (for example invalid units) is returned to the worker as before and nothing is saved.
