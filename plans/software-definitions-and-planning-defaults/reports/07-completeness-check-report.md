---
brief: 07-completeness-check
status: complete
result: Completeness checks work end to end, including empty Plan bodies, retained SDK warning fields and exact MCP warning and refusal messages.
worker:
  harness: codex
  account: not exposed
  model: GPT-6
  effort: not exposed
started: 2026-11-14T01:05:05Z
ended: 2026-11-14T01:11:16Z
attempt: 2
---

# Phase 7 report: Completeness check

## Outcome

Complete: the evaluator, preference, API enforcement, folder preflight, SDK wire contracts and MCP text output are implemented. Empty Markdown Plan bodies now succeed when the preference is unset; warn saves them with missing headings, and block refuses them with HTTP 422 before persistence. Plan and Brief create/update warnings, plus per-file import warnings, survive actual SDK response parsing. Blocked operations retain the registered error and print the exact refusal text once per incomplete document. Focused SDK, API and MCP tests pass, and MCP type checking passes. The delivery DB suite could not run because Docker socket access is denied; no container, database, deployment, branch, commit or Phase 9 changes were made by this worker.

## Changes

| Path | Change |
| ---- | ------ |
| `sdk/src/guidance/contracts.ts` | Export `evaluateDocument` and `formatCompletenessMessage`; reuse evaluation from `evaluateReport`. |
| `sdk/src/guidance/contracts.test.ts` | Check required-only evaluation, synonyms, fenced headings and index selection while retaining report fixtures. |
| `sdk/src/preferences/catalog.ts` | Register the supplied completeness preference with default `off`. |
| `sdk/src/preferences/catalog.test.ts` | Check values, default, scopes and policy flags. |
| `sdk/src/plans.ts` | Allow an explicitly empty Markdown body on create/update; retain optional Plan `missingSections`. |
| `sdk/src/plans.test.ts` | Cover empty/whitespace bodies and retained size/type validation. |
| `sdk/src/types.ts` | Retain optional Brief headings and per-document import findings during SDK response parsing. |
| `apps/api/src/http/errors.ts` | Register `projects/planning-incomplete`, HTTP 422, with the exact supplied message. |
| `apps/api/src/modules/plans/plans.service.ts` | Resolve effective preferences; own shared completeness preflight and Plan write enforcement. |
| `apps/api/src/modules/plans/plans.completeness.test.ts` | Verify empty create/update, warn saves, block refusal, HTTP serialization and complete-document behavior. |
| `apps/api/src/modules/delivery/delivery.plan-service.ts` | Enforce Brief templates by size and index context before writes. |
| `apps/api/src/modules/delivery/__tests__/delivery.brief-composition.test.ts` | Verify Brief warnings, refusal and existing-index updates. |
| `apps/api/src/modules/delivery/delivery.plan-import.ts` | Evaluate every Plan/Brief before writes; return all incomplete files and detect parsed indexes. |
| `apps/api/src/modules/delivery/delivery.plan-import.test.ts` | Verify all-file refusal, no writes, warnings and index treatment. |
| `mcp/src/planning-tools.ts` | Print exact Plan create/update warning text. |
| `mcp/src/planning-tools.test.ts` | Verify both Plan warnings through the real SDK parser and MCP server. |
| `mcp/src/plan-import-tools.ts` | Reuse the SDK warning schema and print exact warnings per file. |
| `mcp/src/plan-import-tools.test.ts` | Verify import warning retention through real SDK parsing and text output. |
| `mcp/src/format.ts` | Print Brief warnings and one exact block message per incomplete document, preserving structured errors. |
| `mcp/src/format.test.ts` | Verify exact multi-document refusal text and handling of absent/malformed details. |
| `mcp/src/handlers.delivery.test.ts` | Verify Brief create/update warnings through the real SDK parser. |

## How it works now

1. First read `apps/api/src/modules/plans/plans.service.ts#checkPlanningCompleteness`, the shared API preflight.
2. `preferences.service.ts#resolveForProject` resolves organization, lead-Team and Project values with existing lock behavior; unset resolves to `off`.
3. `checkPlanningCompleteness` returns immediately for `off`, before constructing documents or querying index children.
4. `sdk/src/guidance/contracts.ts#evaluateDocument` checks only required sections, optionally limited by `only`, using existing heading and synonym matching.
5. `plans.service.ts#create/update` check the resulting Markdown, including RichDoc conversion and the current body on metadata-only updates.
6. `sdk/src/plans.ts#planCreateSchema/planUpdateSchema` allow an explicitly empty body while preserving size limits; the service still distinguishes an absent body from an empty one.
7. `delivery.plan-service.ts#createBrief/updateBrief` select `brief-small` for small Briefs and `brief` otherwise; indexes check only Goal and Scope.
8. Existing child `parentBriefId` links identify indexes on update; parsed `parentKey` links supply index context during import.
9. Warn persists and adds `missingSections` only when headings are missing; block returns the registered 422 error before persistence.
10. `delivery.plan-import.ts#importPlanningFolder` checks `plan.md` and every parsed Brief before any import write, collecting every incomplete file.
11. `sdk/src/plans.ts#planSchema` and `sdk/src/types.ts#briefSchema/planImportResultSchema` preserve optional findings through SDK response parsing.
12. `mcp/src/planning-tools.ts#planWriteMessage`, `plan-import-tools.ts#registerPlanImportTools` and `format.ts#formatBrief/toolError` render the supplied messages without losing structured output.

## Contracts added or changed

- `evaluateDocument(templateKey: string, body: string, options?: { only?: readonly string[] }): ReportFinding[]`.
- `evaluateReport` retains its signature, report-fixture results and verification checks.
- `formatCompletenessMessage(mode: 'warn' | 'block', document: string, sections: readonly string[]): string`.
- Preference `planning.completenessCheck`: `off | warn | block`, default `off`, organization/Team/Project scopes, enforced and agent-visible.
- Plan create/update inputs accept `body: ''`; absent Markdown bodies remain subject to existing service validation.
- Plan and Brief write responses: optional `missingSections: string[]`.
- Import result: optional `missingSections: { document: string; missingSections: string[] }[]`.
- Error `projects/planning-incomplete`: HTTP 422, registered message `The plan or brief is missing required sections.`, and `details.documents: { document: string; missingSections: string[] }[]`.
- Internal API helper `checkPlanningCompleteness(organizationId, projectId, documentsFactory)`.
- Internal Brief create/update fourth argument `{ isIndex: boolean }`, supplied by import rather than user-controlled HTTP input.

## Decisions taken and deviations

- Confirmed heading matching: fenced code is ignored; normalization lowercases, removes colons/emphasis/backticks/underscores and collapses whitespace. Template headings and synonyms match exactly or with a suffix beginning with a space or `(`. `extractSections` matches normalized exact headings and slices until the next heading at the same or a higher level. A `ReportFinding` contains `code`, optional `sectionKey`, and `text`.
- Confirmed owners: Plan writes use `plans.service.ts#create/update`; Brief writes use `delivery.plan-service.ts#createBrief/updateBrief`. No edit to `delivery.service.ts` was needed.
- Document labels are the Plan title, Brief key or relative import path. Individual and folder block errors use the same `documents` details shape.
- Attempt 2 applies the explicitly authorized minimal edits to the three previously blocked files. The importer adapter now consumes typed SDK findings directly and reuses the SDK schema.
- Verification commands are narrowed to touched tests, as shared rules require. No root, SDK or API build/typecheck was run.
- The start timestamp is the first UTC timestamp captured during this continuation. Account and reasoning effort are not exposed.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `git status --short`, `git diff --stat`, `git branch --show-current` | Continued existing edits on `feature/software-definitions-and-planning-defaults`; other workers' Phase 9 edits were left untouched. | observed |
| `pnpm --filter @876/projects exec vitest run src/guidance/contracts.test.ts src/preferences/catalog.test.ts src/plans.test.ts` | 3 files, 56 tests passed, including existing report fixtures and empty-body schemas. | observed |
| `pnpm --filter @876/projects-api exec vitest run src/modules/plans/plans.completeness.test.ts src/modules/delivery/delivery.plan-import.test.ts src/modules/delivery/__tests__/delivery.brief-composition.test.ts` | 3 files, 42 tests passed; the attempt-1 empty-body acceptance failure is fixed. | observed |
| `pnpm --filter @876/projects-api exec vitest run src/modules/plans/plans.completeness.test.ts` | After adding empty-update and empty warn/block coverage: 1 file, 8 tests passed. Other two API files were unchanged after their successful run. | observed |
| `pnpm --filter @876/projects-mcp exec vitest run src/planning-tools.test.ts src/plan-import-tools.test.ts src/format.test.ts src/handlers.delivery.test.ts` | Final run: 4 files, 118 tests passed. Initial run exposed an incorrect/duplicate schema import introduced during this continuation; corrected before the successful run. | observed |
| `pnpm --filter @876/projects-mcp exec vitest run src/plan-import-tools.test.ts` | After removing redundant adapter parsing: 1 file, 7 tests passed. | observed |
| `cd /root/projects/876-projects/mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit` | Final exit 0. Initial check caught one test assertion accessing a property outside its narrow fixture type; corrected the assertion and reran successfully. Available memory was 4753 MB before checking. | observed |
| `pnpm exec eslint sdk/src/guidance/contracts.ts sdk/src/guidance/contracts.test.ts sdk/src/preferences/catalog.ts sdk/src/preferences/catalog.test.ts sdk/src/plans.ts sdk/src/plans.test.ts sdk/src/types.ts apps/api/src/http/errors.ts apps/api/src/modules/plans/plans.service.ts apps/api/src/modules/plans/plans.completeness.test.ts apps/api/src/modules/delivery/delivery.plan-import.ts apps/api/src/modules/delivery/delivery.plan-import.test.ts apps/api/src/modules/delivery/delivery.plan-service.ts apps/api/src/modules/delivery/__tests__/delivery.brief-composition.test.ts mcp/src/planning-tools.ts mcp/src/planning-tools.test.ts mcp/src/plan-import-tools.ts mcp/src/plan-import-tools.test.ts mcp/src/format.ts mcp/src/format.test.ts mcp/src/handlers.delivery.test.ts` | Exit 0, no errors. One existing `_displayId` unused-parameter warning in `mcp/src/format.ts`, confirmed present in HEAD and left unchanged. | observed |
| `pnpm exec eslint apps/api/src/modules/plans/plans.completeness.test.ts mcp/src/plan-import-tools.ts mcp/src/plan-import-tools.test.ts` | Exit 0 after final edits. | observed |
| `pnpm exec eslint mcp/src/plan-import-tools.test.ts apps/api/src/modules/plans/plans.completeness.test.ts` | Exit 0. | observed |
| `pnpm exec prettier --write sdk/src/plans.ts sdk/src/plans.test.ts sdk/src/types.ts mcp/src/format.ts mcp/src/format.test.ts mcp/src/planning-tools.test.ts mcp/src/plan-import-tools.ts mcp/src/plan-import-tools.test.ts mcp/src/handlers.delivery.test.ts` | Formatted only continuation-owned files. | observed |
| `pnpm exec prettier --write apps/api/src/modules/plans/plans.completeness.test.ts` | Formatted the added API cases. | observed |
| `pnpm exec prettier --check sdk/src/plans.ts sdk/src/plans.test.ts sdk/src/types.ts mcp/src/format.ts mcp/src/format.test.ts mcp/src/planning-tools.test.ts mcp/src/plan-import-tools.ts mcp/src/plan-import-tools.test.ts mcp/src/handlers.delivery.test.ts` | All files passed. | observed |
| `pnpm exec prettier --check apps/api/src/modules/plans/plans.completeness.test.ts mcp/src/plan-import-tools.test.ts` | All files passed after final edits. | observed |
| `git diff --check` | Passed. | observed |
| `docker ps --filter name=876-projects-issues-test-postgres --format '{{.Names}} {{.Status}}'` | Docker socket permission denied; the required existing loopback container could not be verified. | could not run here |
| `pnpm test:api:delivery-db` | Not executed: the allowed container could not be verified. No Docker or database configuration was changed. | could not run here |
| Root, SDK and API type checks/builds | types not checked on this host, per shared rules. Manually checked optional fields, empty versus absent bodies, null/undefined, timestamps and awaits. | not run (host limit) |

## Out-of-scope edits

- `sdk/src/plans.ts`, `sdk/src/types.ts` and `mcp/src/format.ts`: explicitly authorized by the orchestrator for empty bodies, warning retention and warning/refusal formatting.
- Tests beside those owners, including `mcp/src/handlers.delivery.test.ts`, verify the real SDK-to-MCP path; shared rules allow adjacent tests.
- No Phase 9 file was edited, formatted or reverted by this worker.

## Not done

No implementation remains. Delivery DB verification could not run here because Docker socket access is denied. There are no `TODO(guidance)` entries.

## Notes for the orchestrator

- Ready for implementation acceptance; rerun `pnpm test:api:delivery-db` where the already-running named loopback container is accessible.
- Newly imported indexes are identified from parsed children before persisted child links exist. Separately created Briefs become recognizable as indexes after child links exist.
- Completeness preflight refuses an entire import before writes for a stable effective preference. The existing importer remains multi-operation; this work does not add a transaction or undo unrelated import failures.
- Phase 9 changes continued appearing in the shared worktree during this attempt; they were left to their owner.

## Orchestrator review (attempt 2)

Diff read. Observed: SDK guidance and preferences 111, API plans and plan-import 109 (13 DB cases skipped), MCP import and planning 43 tests pass. Not run: DB integration (Docker denied), SDK/API type checks (host limit).
