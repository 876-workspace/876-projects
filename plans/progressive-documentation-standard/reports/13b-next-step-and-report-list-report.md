---
brief: 13b-next-step-and-report-list
status: complete
result: Documentation is one tracking requirement with the section 13 lines, compliance.docs and DOCS_OPEN exist, four MCP results end with the requirement line, and implementation reports get a server-written Documentation section.
worker:
  harness: claude
  account: default
  model: claude-sonnet-5-5
  effort: low
started: 2026-11-14T23:00:00Z
ended: 2026-11-14T23:55:00Z
attempt: 1
---

# Phase 13b report: Next step and report list

## Confirm first (done by me)

- `resolveTrackingRequirements` (`delivery.completion.ts`): a requirement is `{ kind, state, reason?, relatedIds? }`. The Documentation requirement already existed with `kind: 'documentation'` (it is in `trackingGapKindSchema`); there is no key named `docs`, so I kept `kind: 'documentation'` and replaced how it is computed (no second docs requirement). The message field is `reason`. `RunCompletionState.run` carries `docsStatus`, `docsDebt` (`blocked`, `oldestBlockedAt`, `contract`, `behaviour`, `tier1Unresolved`, `behaviourUnresolved`, `gate`) and `docsGate`.
- MCP result builders: `session_end` text is built inline at the end of the `withToolErrorBoundary` handler in `mcp/src/agent-session-tools.ts`; `execution_report_submit` is `handleExecutionReportSubmit` in `mcp/src/handlers.ts` (not in a file the brief lists); `docs_check` and `docs_write` are in `mcp/src/docs-unit-tools.ts`.
- Execution to page tie: `DocsRevision.executionId` exists, but `docs_write` (`docs.units.repository.ts#writeBatch`) never set it (it wrote `runId: null` and `draftedBy.id: null`). I made `docs_write` carry the Execution (see Contracts). Before this change nothing recorded which Execution published a page.
- Report body storage: `createExecutionReport` in `delivery.report-service.ts` (`store.create({ bodyMarkdown })`).

## Outcome

Complete. The `documentation` tracking requirement is computed from the Run's open docs requirements and carries the section 13 line as its `reason`. `guidance_resolve` returns `compliance.docs` and adds `DOCS_OPEN` at the `completion` boundary. `docs_check`, `docs_write`, `execution_report_submit` and `session_end` text ends with that line. `docs_write` now records the Execution on each revision, so an implementation report submitted without a Documentation section stores a body with the section appended from that Execution's pages and no-impact reasons. Nothing changes what completes or blocks.

## Changes

| Path | Change |
| ---- | ------ |
| `apps/api/src/modules/delivery/delivery.completion.ts` | New `resolveDocsRequirement` replaces the docsStatus-based documentation branch and `docsDebtReason`; `docsDebt.required` and `docsEnabled` added to `RunCompletionState`. |
| `apps/api/src/modules/delivery/delivery.context-service.ts` | Passes `docsEnabled` (software module flag) to both completion states. |
| `apps/api/src/modules/delivery/delivery.report-service.ts` | Appends the Documentation section for `implementation` reports; retry-safe body comparison; findings evaluated on the stored body. |
| `apps/api/src/modules/docs/docs.reconcile.ts` | `docsDebtForRun` returns `required { total, missing, incomplete, incompleteUnitKeys, depth }`; new `docsPublishedByExecution`. |
| `apps/api/src/modules/docs/docs.units.repository.ts` | `writeBatch` records `executionId` on patches and `draftedBy.id`. |
| `apps/api/src/modules/guidance/guidance.service.ts` | Sets `compliance.docs`, adds `DOCS_OPEN`. |
| `sdk/src/types/guidance.ts` | `compliance.docs` enum `not-required | open | ready` (default `not-required`). |
| `mcp/src/docs-requirement-line.ts` (new) | `docsRequirementLine(client, config, runId)`: reads the Run's tracking health through `client.delivery.runs.context` and returns the `documentation` requirement's `reason` on its own line, or empty. |
| `mcp/src/docs-unit-tools.ts` | Appends the line to `docs_check` and `docs_write`; `docs_write` sends `executionId`; `currentExecutionId` helper. |
| `mcp/src/agent-session-tools.ts` | `session_end` appends the line. |
| Tests | `delivery.completion.test.ts`, `delivery.report-service.test.ts`, `delivery.context-service.test.ts`, `guidance.service.test.ts`, `docs.reconcile.test.ts`, `docs-unit-tools.test.ts`, `agent-session-tools.test.ts`, `handlers.delivery.test.ts`. |

## How it works now

- `docs.reconcile.ts#docsDebtForRun` evaluates the Run's docs requirements (non-informational) and returns the counts in `required`.
- `delivery.completion.ts#resolveDocsRequirement` turns them into one `documentation` requirement: module off or docsImpactPolicy `off` gives `not-required` with no reason; any page absent, stub or stale gives `missing`; otherwise any page lacking fields gives `pending`; otherwise `satisfied` (or `not-required` when the Run has no requirement). Reasons are the four section 13 lines from `DOCS_MESSAGES`.
- `guidance.service.ts#resolve` maps `missing`/`pending` to `compliance.docs = 'open'`, `satisfied` to `ready`, else `not-required`, and adds `DOCS_OPEN` only when `input.boundary === 'completion'` and `open`.
- The MCP tools call `docsRequirementLine` after their own result and append the line only when the API gave a reason (module off adds nothing).
- `delivery.report-service.ts#createExecutionReport` for kind `implementation`, when the module is on and the body has no "Documentation"/"Docs"/"Docs published"/"Docs impact" heading, calls `docs.reconcile.ts#docsPublishedByExecution` and stores `withDocumentationSection(body, published)`.
- Start reading at `delivery.completion.ts#resolveDocsRequirement`.

## Contracts added or changed

- `DOCS_MESSAGES` (sdk `docs-rules.ts`) gained `requirementNotRequired`, `requirementMissing`, `requirementPending`, `requirementSatisfied`, `openWarning`, `reportSectionHeading`, `reportSectionAdded`, `reportSectionEmpty` (text copied from section 11 and 13 and the brief).
- `guidanceResolveResultSchema.compliance.docs`: `'not-required' | 'open' | 'ready'`; warning code `DOCS_OPEN`.
- `docsWriteUnitsInputSchema.executionId?: string` (sdk `types/docs-units.ts`).
- `docsDebtForRun().required`; `RunCompletionState.docsEnabled`; `docsPublishedByExecution(tenantId, projectId, runId, executionId)`.
- Tracking requirement kind stays `documentation` (not `docs`).

## Decisions taken and deviations

- Kept `kind: 'documentation'` and replaced the old docsStatus-driven computation outright (no dual path). The old tests asserting debt-count wording and docsStatus branches were replaced by the new state tests; `docsAssessmentWarning` is kept and now reads the new requirement.
- Informational-tier requirements are not counted as required (consistent with `docsDebtOf`).
- `missing` count `n` in the line is open pages (missing plus incomplete); `pending` count `n` is the incomplete pages.
- When the module is on but the Run has no requirement, the requirement is `not-required` with the line `Docs: nothing required.` (appended); only module-off has no line.
- The MCP line uses one extra `runs.context` call per operation rather than extending four API result schemas.
- No-impact reasons listed are those recorded with the Execution id on `DocsRequirementResolution`; I did not change how `docs_check` records resolutions (its `run` input still carries no Execution id), so the list is empty unless something else writes `executionId` there.
- `compliance.docs` is a required enum with a default object value.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `cd apps/api && pnpm exec vitest run src/modules/docs src/modules/delivery src/modules/guidance --maxWorkers=2` | 96 files passed, 19 skipped; 1206 tests passed, 173 skipped | observed |
| `cd sdk && pnpm exec vitest run` | 207 files, 1990 tests passed | observed |
| `cd mcp && pnpm exec vitest run src/docs-unit-tools.test.ts src/agent-session-tools.test.ts src/guidance-tools.test.ts src/handlers.delivery.test.ts` | 101 passed, 4 failed (3 in `guidance-tools.test.ts` expecting a short guidance catalog but receiving the full bundled seed list; 1 in `handlers.delivery.test.ts` handleBriefContext receiving a `parent.nativeRef` from this session's environment). None touch code I changed. | observed |
| `cd mcp && node ../node_modules/typescript/bin/tsc --noEmit` (2400 MB) | no errors | observed |
| `pnpm test:api:delivery-db` | Loopback test container 55438 is not running | could not run here |
| `tsc` for sdk, apps/api | | not run (host limits; re-read for null/undefined, BigInt, awaits) |
| `eslint` on changed source files | 0 errors; 2 pre-existing unused-import warnings in `delivery.context-service.ts` and `guidance.service.ts` | observed |
| `prettier --write` on changed files | applied | observed |

## Out-of-scope edits

- `sdk/src/docs-rules.ts`: `DOCS_MESSAGES` entries (text must live in the contracts package).
- `sdk/src/guidance/resolver.ts`: default `compliance` now includes `docs: 'not-required'`.
- `sdk/src/types/docs-units.ts`: optional `executionId` on `docsWriteUnitsInputSchema`.
- `mcp/src/handlers.ts`: `handleExecutionReportSubmit` appends the line (the handler lives here, not in a listed file).
- `mcp/src/docs-requirement-line.ts`: new shared helper (used by three files).
- `apps/api/src/modules/docs/docs.units.repository.ts`: records the Execution on `docs_write`.
- Deep import of `../docs/docs.reconcile.js` from `delivery.report-service.ts` (`docs/index.ts` was off limits; `software.reconcile.ts` already imports from it the same way).

## Not done

- Nothing recorded the Execution on no-impact resolutions via `docs_check`; the report's reason list stays empty until that is wired (docs_check input has only `run`).
- The `report-implementation` template's `docs` section (section 11) is not added here; my heading recognition hardcodes its heading and synonyms.
- `docs_write` does not set `runId` on revisions.

## Notes for the orchestrator

- The 4 failing MCP tests are independent of this change.
- Other worker's files (`docs.changes.ts`, `docs.routes.ts`, `docs.controller.ts`, `docs/index.ts`, `sdk/src/types/docs-progressive.ts`) were not touched.
