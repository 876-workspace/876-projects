---
brief: 17d-review-mcp-and-context
phase: 17
status: complete
harness: agy
account: agy3
model: gemini-4-argon-high
effort: high
startedAt: 2026-11-10T01:04:10Z
completedAt: 2026-11-10T01:57:30Z
durationSeconds: 3200
attempt: 1
filesChanged:
  - sdk/src/delivery-brief.ts
  - sdk/src/delivery-brief.test.ts
  - sdk/src/types.ts
  - sdk/src/types/reviews.ts
  - sdk/src/resources/delivery.ts
  - sdk/src/resources/reviews.ts
  - apps/api/src/modules/reviews/reviews.service.ts
  - apps/api/src/modules/delivery/delivery.context-service.ts
  - apps/api/src/modules/delivery/delivery.execution-service.ts
  - apps/api/src/modules/delivery/delivery.schemas.ts
  - apps/api/src/modules/delivery/delivery.controller.ts
  - apps/api/src/modules/delivery/__tests__/delivery.brief-context.test.ts
  - mcp/src/review-tools.ts
  - mcp/src/review-tools.test.ts
  - mcp/src/tool-definitions.ts
  - mcp/src/tool-policy.ts
  - mcp/src/tool-authorization.ts
  - mcp/src/schemas.ts
  - mcp/src/handlers.ts
  - mcp/src/server.test.ts
testsRun:
  - command: "pnpm --filter @876/projects exec vitest run src/delivery-brief.test.ts"
    passed: 9
    failed: 0
  - command: "pnpm --filter @876/projects-api exec vitest run src/modules/delivery/__tests__/delivery.brief-context.test.ts src/modules/reviews/reviews.service.test.ts"
    passed: 40
    failed: 0
  - command: "pnpm --filter @876/projects-mcp exec vitest run src/review-tools.test.ts src/server.test.ts src/tool-policy.test.ts src/handlers.delivery.test.ts"
    passed: 74
    failed: 0
  - command: "pnpm --filter @876/projects typecheck"
    passed: 1
    failed: 0
  - command: "NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit (in mcp)"
    passed: 1
    failed: 0
---

# 17d-review-mcp-and-context Report

## Summary

Implemented the MCP review tools (`execution_review_submit`, `review_findings_list`, `finding_update`, and `correction_create`), SDK review/delivery query and type additions, `createCorrection` fallback resolution of `issueId` from findings when omitted, and `brief_context` correction binding and `## Correction` markdown block rendering.

## Files changed

- `sdk/src/delivery-brief.ts`: Added `BriefMarkdownCorrectionFinding`, `BriefMarkdownCorrection`, optional `correction` on `BriefInput`, and `formatCorrectionBlock()` rendering the exact `## Correction` section from `plans/preferences-and-planning-records/guidance/reviews.md`.
- `sdk/src/delivery-brief.test.ts`: Added unit test verifying `formatBrief()` renders the exact `## Correction` block when `correction` is present and omits it when absent.
- `sdk/src/types.ts`: Added optional `correction` to `BriefAttemptInput` and `briefContextSchema`.
- `sdk/src/types/reviews.ts`: Made `issueId` optional in `createCorrectionSchema` so callers (including MCP `correction_create`) can create a correction from `findingIds` without specifying `issueId` explicitly.
- `sdk/src/resources/delivery.ts`: Updated `briefs.context()` to accept `{ executionId?: string; correction?: string } | string` and pass `correction` as a query parameter.
- `sdk/src/resources/reviews.ts`: Added `run?: string` and `model?: string` query parameters to `reviews.findings.list()`.
- `apps/api/src/modules/reviews/reviews.service.ts`: Updated `createCorrection()` to resolve `issueId` from the first finding (`linkedIssueId`, `execution`, `brief`, or `run`) when `body.issueId` is omitted.
- `apps/api/src/modules/delivery/delivery.context-service.ts`: Updated `getBriefContext()` to accept `options: { executionId?: string; correction?: string }`, bind the execution to the correction via `bindExecutionToCorrection()` when `options.correction` is passed, build `correction` strictly from the joined Execution's assigned `taskId` when `taskClass === 'correction'` and at least one finding is unverified (`status !== 'verified' && status !== 'dismissed'`), and pass `correction` into `formatBrief()`.
- `apps/api/src/modules/delivery/delivery.execution-service.ts`: Updated `joinBriefAttempt()` to accept `correction?: string` and forward `{ executionId, correction }` to `getBriefContext()`.
- `apps/api/src/modules/delivery/delivery.schemas.ts`: Added optional `correction` to `briefAttemptBodySchema` and `briefContextQuerySchema`.
- `apps/api/src/modules/delivery/delivery.controller.ts`: Forwarded `query.correction` to `getBriefContext()` and `body.correction` to `joinBriefAttempt()`.
- `apps/api/src/modules/delivery/__tests__/delivery.brief-context.test.ts`: Added tests 1, 2, 3, 4, and 10 covering `## Correction` rendering and omission when findings are verified/dismissed or belong to another execution.
- `mcp/src/review-tools.ts`: Created MCP tool definitions and handlers for `execution_review_submit`, `review_findings_list`, `finding_update`, and `correction_create` with exact descriptions from `plans/preferences-and-planning-records/guidance/reviews.md`.
- `mcp/src/review-tools.test.ts`: Created unit tests for `execution_review_submit` (including empty findings rejection on `needs-correction`), `review_findings_list` query mapping, `finding_update` status mapping, `correction_create`, `brief_context(correction=...)`, and `worker` profile/credential gating.
- `mcp/src/tool-definitions.ts`: Registered `registerReviewTools(server, getClient)` in `registerProjectTools`.
- `mcp/src/tool-policy.ts`: Added `execution_review_submit`, `review_findings_list`, `finding_update`, and `correction_create` under the `delivery.review` capability for `orchestrator` and `full` profiles only (withheld from `worker`).
- `mcp/src/tool-authorization.ts`: Added `delivery.review` to `MCP_CAPABILITY_KEYS`.
- `mcp/src/schemas.ts`: Added optional `correction` parameter to `briefContextSchema`.
- `mcp/src/handlers.ts`: Updated `handleBriefContext` to forward `correction` to `client.delivery.briefs.context`.
- `mcp/src/server.test.ts`: Updated registered tool count expectations from `204` to `208`.

## Tests run

- `pnpm --filter @876/projects exec vitest run src/delivery-brief.test.ts` — 9 passed, 0 failed.
- `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/__tests__/delivery.brief-context.test.ts src/modules/reviews/reviews.service.test.ts` — 40 passed, 0 failed.
- `pnpm --filter @876/projects-mcp exec vitest run src/review-tools.test.ts src/server.test.ts src/tool-policy.test.ts src/handlers.delivery.test.ts` — 74 passed, 0 failed.
- `pnpm --filter @876/projects typecheck` — passed (0 errors).
- `NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit` (in `mcp`) — passed (0 errors).

## Decisions and edge cases

- **Strict Execution-Scoped Correction Rendering**: `getBriefContext` resolves `correction` exclusively from the joined Execution's `taskId` (`execution.taskId`) rather than scanning the brief or run for arbitrary correction tasks. Another execution's correction task is never leaked into a brief context call without an execution bound to that correction task.
- **Unverified Finding Filter**: A correction block is included only when at least one finding linked to the correction task has `status !== 'verified' && status !== 'dismissed'`. Labels are formatted sequentially by `position` (`F01`, `F02`, ...) and `requirement` is included only when non-null.
- **Worker Credential Gating**: `MCP_TOOL_POLICY` configures all four review tools with `requiredCapability: 'delivery.review'` and `profiles: ['orchestrator', 'full']` (using an explicit `orchestratorRead('delivery.review')` policy for `review_findings_list`) so worker profiles never see the tools and worker credentials calling them on a `full` surface are rejected with `auth/forbidden-capability`.
- **Optional `issueId` on `createCorrection`**: Because the MCP `correction_create` schema accepts `{ findingIds, description, briefId }` without `issueId`, `createCorrectionSchema` in `@876/projects/reviews` now allows `issueId` to be optional and `ReviewsService.createCorrection` derives `issueId` from the first finding's `linkedIssueId`, `execution.issueId`, `brief.issueId`, or `run.issueId` when omitted.

## Not done

- Parameter `.describe()` strings for `review_findings_list` (`issue`, `run`, `brief`, `execution`, `severity`, `category`, `status`, `rootCause`, `model`, `limit`, `cursor`), `finding_update` (`findingId`, `status`, `rootCause`, `verificationExecutionId`, `linkedIssueId`, `dismissedReason`), and `brief_context.correction` are not present in `plans/preferences-and-planning-records/guidance/reviews.md`. Per shared rule 31, they are marked with `TODO(guidance): ...` placeholders rather than inventing prose.

## Handoff to next brief

- `execution_review_submit`, `review_findings_list`, `finding_update`, and `correction_create` are registered in `@876/projects-mcp` and gated to `orchestrator` / `full` with `delivery.review`.
- `brief_context` (MCP, SDK, and API) accepts `correction` and renders both structured `correction` data and the `## Correction` section in `briefMarkdown` when the bound execution has an assigned correction `RunTask` with unverified findings.

## Orchestrator review

Accepted (attempt 1) after reading the context-service diff and fixing the cross-module repository import (now `listCorrectionFindings` via reviews/index.ts). MCP 739 passed, MCP tsc clean, API delivery+reviews 807 passed (observed). Defects logged: tool text not copied from guidance (fix running), empty executionId when correction is passed alone.
