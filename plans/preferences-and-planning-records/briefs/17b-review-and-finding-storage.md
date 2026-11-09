# Phase 17b: Review and finding storage, contracts and batched submit

Size: M. Worker: Gemini (any agy account). Index: `briefs/17-reviews-findings-corrections.md`. Depends on 17a (accepted; use its map for any name that differs).

## Goal

An orchestrator can record one `ExecutionReview` with any number of `ReviewFinding`s in one atomic, idempotent call. Reading them back works. Nothing launches an agent.

## Decisions that apply

- **D19**: reviews are append-only; the reviewer is never the reviewed Execution; unreviewed means unknown; no AI is called.
- **D16**: Execution carries model, harness and effort; reviews and findings reference the Execution and never copy those fields.

## Context

- Module pattern: `apps/api/src/modules/preferences/` (`*.routes.ts`, `*.controller.ts`, `*.service.ts`, `*.repository.ts`, `index.ts`). Routes are mounted where `createPreferencesRouter` is mounted (`grep -rn createPreferencesRouter apps/api/src`).
- Service result type: `ServiceResult<T>` and `resolveEnabledTenant(organizationId)` in `apps/api/src/modules/delivery/delivery.service.ts`. Execution lookup: `retrieveExecution` in `delivery.repository.ts`.
- Ids: `generateId(<entity>)` and `ENTITY_PREFIXES` in `apps/api/src/platform/ids.ts`. Timestamps are BigInt seconds (`nowUnixSeconds`, `toDbUnixSeconds` in `apps/api/src/platform/timestamps.js`).
- Errors: registry in `apps/api/src/http/errors.ts`; text in `guidance/reviews.md` §Errors.
- Schema files: `apps/api/prisma/schema/*.prisma`; tenant back-relations in `tenant.prisma`.

## Scope

You may change only: `apps/api/prisma/schema/review.prisma` (new), `apps/api/prisma/schema/tenant.prisma` and `delivery.prisma` (back-relation lines only), the new migration folder, `apps/api/src/platform/ids.ts` (three prefixes), `apps/api/src/http/errors.ts` (the five codes), `apps/api/src/modules/reviews/**` (new), the router mount file found above (one line), `sdk/src/types/reviews.ts` (new), `sdk/src/reviews.ts` (new barrel if needed), `sdk/package.json` and `sdk/public-exports.json` (one subpath `./reviews`), `sdk/src/resources/reviews.ts` (new) with its registration where other resources register, and tests.

## Steps

1. **Schema** (`review.prisma`), tables `projects_execution_reviews`, `projects_review_findings`, `projects_finding_remediations`; columns snake_case via `@map`, ids `String @id`, timestamps BigInt seconds:
   - `ExecutionReview`: `id`, `tenantId`, `executionId`, `sourceReportId String?`, `reviewerUserId String?`, `reviewerExecutionId String?`, `verdict`, `summaryMarkdown String @default("")`, `reviewedRevision String?`, `reviewedCriteria Json @default("[]")`, `verificationIds Json @default("[]")`, `briefContentHash String?` (hash of the Brief body at review time, so a later edit of the Brief cannot change what was judged), `provenance String @default('manual')` (`manual | machine | imported`), `sourceRef String?`, `createdAt`. `@@unique([tenantId, sourceRef])`, `@@index([tenantId, executionId])`.
   - `ReviewFinding`: `id`, `tenantId`, `reviewId`, `executionId`, `briefId String?`, `position Int`, `title`, `descriptionMarkdown String @default("")`, `category`, `severity`, `status @default("open")`, `cause @default("unknown")`, `attribution @default("unknown")`, `evidence Json @default("[]")`, `criterionId String?`, `provenance String @default('manual')` (`manual | machine | imported`), `escaped Boolean @default(false)` (found after the work was accepted), `linkedIssueId String?` (the bug Issue that revealed it), `dismissReason String?` (`review_error | out_of_scope | accepted_risk | duplicate`), `createdAt`, `updatedAt`. `@@unique([reviewId, position])`, `@@index([tenantId, executionId])`, `@@index([tenantId, status])`.
   - `FindingRemediation`: `id`, `tenantId`, `findingId`, `correctionTaskId String?`, `executionId String?`, `verificationId String?`, `outcome`, `noteMarkdown String?`, `createdAt`. `@@index([tenantId, findingId])`.
   - Relations: review → execution (cascade), finding → review (cascade), remediation → finding (cascade). No relation from remediation to Execution or Verification beyond the opaque id columns? Use real relations with `onDelete: SetNull` for `executionId` and `verificationId`, and `onDelete: SetNull` for `correctionTaskId` to `RunTask`.
2. **Migration**: `apps/api/prisma/migrations/<timestamp later than every existing folder>_execution_reviews_and_findings/migration.sql`, hand-written DDL with `CHECK` constraints:
   `verdict IN ('accepted','changes_requested','blocked','inconclusive')`, `severity IN ('critical','major','minor','suggestion')`, `status IN ('open','addressed','verified','dismissed')`, `cause IN ('implementation','brief_ambiguity','environment','preexisting','review_error','unknown')`, `attribution IN ('confirmed','probable','unknown')`, `outcome IN ('attempted','addressed','verified','unsuccessful','not_applicable')`, `provenance IN ('manual','machine','imported')`, `dismiss_reason IS NULL OR dismiss_reason IN ('review_error','out_of_scope','accepted_risk','duplicate')`. Do not run any database command that writes: generate the client with `pnpm --filter @876/projects-api generate` only (shared rules §3, Databases).
3. **Ids**: add `executionReview: 'exrev_'`, `reviewFinding: 'rfind_'`, `findingRemediation: 'frem_'`.
4. **SDK contracts** (`sdk/src/types/reviews.ts`, zod): `reviewVerdictSchema`, `findingSeveritySchema`, `findingCategorySchema` (the eleven categories in `guidance/reviews.md`), `findingCauseSchema`, `findingAttributionSchema`, `findingStatusSchema`, `findingEvidenceSchema` (discriminated by `kind`: `file {path, startLine?, endLine?, revision?}`, `revision {sha}`, `diff {baseRevision?, headRevision?, path?}`, `verification {id}`, `criterion {text}`, `decision {id}`, `note {text}`), `executionReviewSubmitSchema` (matches the parameter table in `guidance/reviews.md`, including `findings[].requirement`, which is stored as a `criterion` evidence item; no new column: `execution`, `verdict`, `summary`, `reviewedRevision`, `criteria`, `verificationIds`, `sourceRef`, `findings[]`), `executionReviewSchema`, `reviewFindingSchema`, `findingRemediationSchema`. Export from `sdk/src/reviews.ts` and register `./reviews` in `sdk/package.json` and `sdk/public-exports.json` (runtime-neutral list).
5. **Repository** (`reviews.repository.ts`): `createReviewWithFindings(tx-style single prisma.$transaction, review, findings)`, `retrieveReviewBySourceRef(tenantId, sourceRef)`, `listReviewsForExecution(tenantId, executionId)`, `retrieveFinding(tenantId, id)`, `listFindings(tenantId, filters)`.
6. **Service** (`reviews.service.ts`) `submitExecutionReview(organizationId, actor, body)`:
   - resolve tenant; load the Execution and its Brief id; unknown or other-tenant Execution → the existing not-found error;
   - reject when `actor.executionId === executionId` (`projects/review-self-review`);
   - reject `accepted` when any finding has severity `critical` or `major` (`projects/review-open-blocking-findings`);
   - when `sourceRef` exists and a review with it exists, return that review with its findings and do nothing else;
   - otherwise create the review and all findings in one transaction, copy `briefId` onto each finding from the Execution, number positions from 0;
   - return `{ review, findings }`;
   - compute `briefContentHash` (sha256 of the Brief `bodyMarkdown`) from the Execution's Brief when it has one;
   - run the existing secret redaction (`redactSecrets` logic used for reports; find the server-side equivalent via 17a, or the shared one in the SDK) over `summary`, finding `description` and `note` evidence; refuse the whole submission with `projects/invalid-request` and a reason naming the field when a secret-looking value is found (never store it);
   - it must not import or call anything from the delegation, daemon or model-calling modules.
7. **Routes**: `POST /reviews` (submit), `GET /reviews?execution=…`, `GET /review-findings?execution=&brief=&status=&severity=&category=`, `GET /review-findings/:id`. Use the guard the delivery routes use for project-scoped writes (see 17a §6).
8. **SDK resource** `sdk/src/resources/reviews.ts`: `submit`, `list`, `findings.list`, `findings.retrieve`, following `sdk/src/resources/preferences.ts`.

## Tests to write

1. Submit with two findings creates one review and two findings with positions 0 and 1 and the Execution's `briefId`.
2. Submit with zero findings and `accepted` creates a review only.
3. Same `sourceRef` twice returns the first review; the table counts stay 1 and 2.
4. `accepted` with a `major` finding → `projects/review-open-blocking-findings`; with a `minor` finding → success.
5. Reviewer execution equal to reviewed execution → `projects/review-self-review`.
6. Execution of another tenant → not found; no rows written.
7. A failure while inserting the second finding rolls back the review (mock the repository to throw).
8. SDK schema: unknown category, severity or evidence kind is rejected; defaults apply.
9. Evidence round trip: a finding with `file` evidence (path, lines, revision), `diff` evidence and a `requirement` returns all three items unchanged; a finding with no revision returns evidence without any revision key (unknown stays unknown, nothing is filled in).
10. `reviewedRevision` omitted → stored null and returned null.
11. A finding body containing a fake token (a fixture constant such as `ghp_` plus 36 characters) is refused and nothing is written.
12. `briefContentHash` equals the sha256 of the Brief body; a Brief-less Execution stores null.
13. A test asserts the service module does not import `delivery.delegation-service` or `delivery.managed-delegation-service` (read its imports with `readFileSync`).

## Done when

- `pnpm --filter @876/projects-api generate` exits 0. Observed.
- `pnpm --filter @876/projects-api exec vitest run src/modules/reviews` passes. Observed.
- `pnpm --filter @876/projects exec vitest run src/types/reviews` and the resource test pass. Observed.
- API and SDK types: not checked on this host.

## Not in this brief

Corrections and status transitions (17c). MCP tools (17d). Importer, queries, UI.

## Report

`plans/preferences-and-planning-records/reports/17b-review-and-finding-storage-report.md`.
