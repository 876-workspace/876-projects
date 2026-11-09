---
brief: 02b-model-guidance-api
status: complete
result: Model guidance is gated by the edition capability and matched to callers, targets and brief_context in the API.
worker:
  harness: claude-code
  account: claude2
  model: sonnet
  effort: medium
started: 2026-11-09T16:40:00Z
ended: 2026-11-09T16:56:00Z
attempt: 1
---

# Phase 2b report: Model guidance in the API

## Outcome

Complete. `create` and `draft` refuse model guides without the capability, and `draft` requires applicability. `resolve` matches the caller (execution or `input.model`) and each target, with the unresolved warning. `modelGuidanceForExecution` feeds `getBriefContext`, which appends the runtime-text section 2 block and sets `modelGuidance`. The controller and SDK pass `executionId`.

## Changes

| Path | Change |
| ---- | ------ |
| apps/api/src/modules/guidance/guidance.service.ts | `modelGuidanceEnabled`, `modelIdentity`, create/draft gates, resolve caller identity and targets, exported `modelGuidanceForExecution` |
| apps/api/src/modules/guidance/guidance.model-guidance.test.ts | new tests (12) |
| apps/api/src/modules/delivery/delivery.context-service.ts | `getBriefContext(org, brief, options)`, `workIntentByBriefKind`, `formatModelGuidance`, `modelGuidance` payload field |
| apps/api/src/modules/delivery/delivery.controller.ts | `getBriefContext` reads `executionId` query (zod) |
| apps/api/src/modules/delivery/__tests__/delivery.brief-context.test.ts | 3 tests for model guidance in the context |
| apps/api/src/http/errors.ts | `projects/model-guide-applicability-required` (422) |
| sdk/src/resources/delivery.ts | `briefs.context` option `executionId` sent as query |

## Contracts added or changed

- Error `projects/model-guide-applicability-required` (422), exact text from guidance/errors.md.
- `GET /briefs/:briefId/context?executionId=`; SDK `briefs.context(org, id, { executionId })`.
- `BriefContextPayload.modelGuidance?`.
- `modelGuidanceForExecution(organizationId, { executionId, projectId, workIntent })` exported from guidance.service.ts.

## Decisions taken and deviations

- The 12000-character slice of the context Markdown is applied before the model guidance block is appended, so the block is never cut off (the result can exceed 12000 by the block length).
- `capability-unavailable` is passed as `params: { capability: 'Model guidance' }`, as in agent-capture.
- No import cycle appeared; the context service imports guidance.service.js directly and tests pass.
- Target `input` is echoed as the supplied target object.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `pnpm --filter @876/projects-api exec vitest run src/modules/guidance src/modules/delivery/__tests__/delivery.brief-context.test.ts` | 5 files passed, 1 skipped (integration); 47 tests passed | observed |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/__tests__/delivery.test.ts .../delivery.runtime-capabilities.test.ts` | 89 passed | observed |
| `pnpm --filter @876/projects exec vitest run src/resources` | 65 files, 369 tests passed | observed |
| eslint on changed files | 0 errors; 4 existing warnings | observed |
| API/SDK typecheck | not checked on this host; re-read for await, nullability, cycle | not run |

## Out-of-scope edits

none

## Not done

- No test where `modelGuidanceForExecution` throws inside the context test (it is mocked there; its never-throws behaviour is tested in guidance.model-guidance.test.ts).

## Notes for the orchestrator

- Pre-existing uncommitted edits (preferences) in guidance.service.ts and its test were left as is.
- Existing lint warning: unused `retrieveSession` import in guidance.service.ts.

## Orchestrator review (attempt 1)

Verdict: accepted
Fixes: none
Checks: `pnpm exec vitest run src/modules/guidance` (apps/api) — 40 passed, 11 skipped (integration) — observed; API typecheck — not run (host limit)
Notes for later briefs: context Markdown truncation happens before the model-guidance block is appended (by design, block never truncated).
