# Phase 17d: MCP tools and correction context

Size: M. Worker: Gemini (any agy account). Index: `briefs/17-reviews-findings-corrections.md`. Depends on 17c (accepted).

## Goal

An orchestrator records a whole review with one MCP call, creates a Correction, lists findings and updates one. A worker whose prompt names a Correction gets that Correction's scoped `## Correction` block in `brief_context` and nothing else; a worker without one gets none (D20).

## Decisions that apply

- **D19**: one batched submission; no automatic reviewer; corrective context carries only the original Brief, the Correction and its findings.
- **D17**: tool descriptions, parameter descriptions, errors and the context block come only from `guidance/reviews.md`.

## Context

- Tool pattern: `execution_report_submit` in `mcp/src/tool-definitions.ts` (~1636, `registerTool`, `CREATE_ANNOTATIONS`), its handler `handleExecutionReportSubmit` in `mcp/src/handlers.ts`, its schema `executionReportSubmitSchema`. Authorization groups: `mcp/src/tool-authorization.ts` and profiles `mcp/src/tool-policy.ts` (see how 01d registered `preferences_resolve` in `preference-tools.ts`).
- Brief context: `getBriefContext` and the context service in `apps/api/src/modules/delivery/delivery.context-service.ts`; the Markdown formatter in `sdk/src/delivery-brief.ts` (`formatBrief`).
- SDK contracts and resource from 17b and 17c: `executionReviewSubmitSchema`, `reviewFindingSchema`, `sdk.reviews`.

## Scope

You may change only: `mcp/src/review-tools.ts` (new), `mcp/src/review-tools.test.ts` (new), `mcp/src/tool-definitions.ts` (one registration call), `mcp/src/tool-policy.ts`, `mcp/src/tool-authorization.ts`, existing MCP tests that count tools, `apps/api/src/modules/delivery/delivery.context-service.ts`, `sdk/src/delivery-brief.ts`, `sdk/src/types.ts` (only `briefContextSchema`: optional `correction`), and their tests.

## Steps

1. `mcp/src/review-tools.ts`: four tools, exact descriptions and parameter texts from `guidance/reviews.md`: `correction_create` (calls `reviews.corrections.create`; `description` follows the Correction standard), `execution_review_submit` (input schema built from `executionReviewSubmitSchema` with `.describe()` texts from the parameter table), `review_findings_list`, `finding_update`. Handlers call `client.reviews.*` (SDK) and return compact JSON `{ reviewId, findingIds, verdict }` for submit; list returns titles, severity, cause, status and ids without descriptions.
2. Profiles: all four tools are available to the orchestrator and full profiles and withheld from worker profiles (same decision as `preferences_resolve`); update the tool-count tests that fail for the right reason, and say why in the report.
3. `brief_context` gains an optional `correction` parameter (text in `guidance/reviews.md`). `handleBriefContext` passes it to the join; the API binds the joined Execution with `bindExecutionToCorrection` (17c). The context is built from the **joined Execution's** assigned `correction` task only, never by searching the Brief for open Corrections. When the Execution is assigned to one, add `correction: { taskId, description, findings: [{ id, label, severity, category, title, description, evidence }] }`. `label` is `F01`, `F02`… by position in the review. `formatBrief` renders the `## Correction` block from `guidance/reviews.md` exactly, once, and omits it when `correction` is absent. The Correction description is rendered as written (Markdown and code excerpts preserved).
4. The block includes only those findings, the correction description and the original Brief sections the context already returns. It must not add reports, other reviews or history.

## Tests to write

1. Two open Corrections C1 and C2 on one Brief: an Execution joined with `correction: C1` receives only C1 and its findings; one joined with C2 receives only C2; neither receives the other.
2. An Execution joined without `correction` receives no `correction` field and no `## Correction` block, even though open Corrections exist on the Brief.
3. Repeated attempts joined with the same `correction` keep the same Correction identity.
4. A `correction` that is not a correction task of this Brief's Issue is rejected with the registry error.
5. A Correction created before any Execution exists is valid and appears in `review_findings_list`.
6. Submit tool: valid input calls `reviews.submit` once and returns ids; SDK error `projects/review-self-review` becomes a tool error with the registry message.
7. List tool maps filters and omits descriptions; update tool passes `status`, `note`, `executionId`, `verificationId`.
8. Tool inventory: all four present in the full profile, absent from the worker profile.
9. `formatBrief` with a `correction` renders the exact block (assert the whole string with `toBe`); without it renders nothing about corrections.
10. Context service: an Execution assigned to a Correction with two findings returns labels `F01` and `F02`; once all its findings are verified it returns no `correction`.
11. A test asserts the four handlers never reference `delegate`.

## Done when

- `pnpm exec vitest run` in `mcp` passes and `pnpm exec tsc --noEmit` in `mcp` is clean. Observed.
- `pnpm --filter @876/projects-api exec vitest run` for the touched context tests and `pnpm --filter @876/projects exec vitest run src/delivery-brief` pass. Observed.

## Not in this brief

Importer (17e), queries (17f), UI (17g), guidance suggestions (17h).

## Report

`plans/preferences-and-planning-records/reports/17d-review-mcp-and-context-report.md`.
