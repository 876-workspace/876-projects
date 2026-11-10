---
brief: 17b-review-and-finding-storage
status: complete
result: Implemented ExecutionReview, ReviewFinding, and FindingRemediation schema, migration, SDK contracts, review submission and query service, HTTP routes, and tests.
worker:
  harness: agy
  account: agy2
  model: gemini-3.8-flash-high
  effort: high
started: 2026-11-10T00:14:54Z
ended: 2026-11-10T00:33:00Z
attempt: 1
---

# Phase 17b report: Review and finding storage, contracts and batched submit

## Outcome

Complete. Implemented storage, contracts, and APIs for execution reviews and findings. Schema `review.prisma` defines `ExecutionReview`, `ReviewFinding`, and `FindingRemediation` models mapped to PostgreSQL tables with check constraints and foreign keys via migration `20261109180000_execution_reviews_and_findings`. Added three ID prefixes in `ids.ts` and five review error codes in `errors.ts`. SDK contracts define all Zod schemas and types for reviews, findings, evidence types, and submission payloads, exported via `./reviews` in `package.json` and registered on the SDK client. An atomic submit service and query endpoints were created under `apps/api/src/modules/reviews/` with transaction rollback, self-review guards, blocking finding checks on acceptance, brief content hashing, and secret detection.

## Changes

| Path                                                                                     | Change                                                                                                                                                                             |
| ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/api/prisma/schema/review.prisma`                                                   | Created Prisma models for `ExecutionReview`, `ReviewFinding`, and `FindingRemediation`.                                                                                            |
| `apps/api/prisma/schema/tenant.prisma`                                                   | Added back-relation fields on `Tenant` for reviews, findings, and remediations.                                                                                                    |
| `apps/api/prisma/schema/delivery.prisma`                                                 | Added back-relation fields on `Execution`, `RunTask`, and `Verification`.                                                                                                          |
| `apps/api/prisma/migrations/20261109180000_execution_reviews_and_findings/migration.sql` | Created DDL migration with table definitions, check constraints, indexes, and cascade/set-null foreign keys.                                                                       |
| `apps/api/src/platform/ids.ts`                                                           | Registered ID prefixes `executionReview: 'exrev_'`, `reviewFinding: 'rfind_'`, and `findingRemediation: 'frem_'`.                                                                  |
| `apps/api/src/http/errors.ts`                                                            | Added five error definitions: `review-self-review`, `review-open-blocking-findings`, `finding-not-found`, `finding-invalid-transition`, and `finding-verification-required`.       |
| `apps/api/src/modules/reviews/reviews.repository.ts`                                     | Created repository with atomic `createReviewWithFindings`, `retrieveReviewBySourceRef`, `listReviewsForExecution`, `retrieveFinding`, and `listFindings`.                          |
| `apps/api/src/modules/reviews/reviews.service.ts`                                        | Created service with `submitExecutionReview` (validations, tenant resolution, secret detection, brief hashing, idempotency), `listReviews`, `retrieveFinding`, and `listFindings`. |
| `apps/api/src/modules/reviews/reviews.controller.ts`                                     | Created controller handlers for review submit and queries.                                                                                                                         |
| `apps/api/src/modules/reviews/reviews.routes.ts`                                         | Created router mounting `/reviews` and `/review-findings` with `[requireInternalKey, requireModules('delivery')]` guard.                                                           |
| `apps/api/src/modules/reviews/index.ts`                                                  | Barrel exporting router and service functions.                                                                                                                                     |
| `apps/api/src/http/routes.ts`                                                            | Mounted `createReviewsRouter` at `/v1/organizations/:organizationId`.                                                                                                              |
| `apps/api/src/modules/reviews/reviews.service.test.ts`                                   | Added unit tests covering all 13 brief service test requirements.                                                                                                                  |
| `apps/api/src/modules/reviews/reviews.repository.test.ts`                                | Added repository unit tests covering Prisma transaction boundaries and rollback.                                                                                                   |
| `sdk/src/types/reviews.ts`                                                               | Created Zod schemas and types for verdicts, categories, severities, causes, attributions, statuses, evidence kinds, submission inputs, and entities.                               |
| `sdk/src/reviews.ts`                                                                     | Created barrel exporting all review schemas and types.                                                                                                                             |
| `sdk/package.json`                                                                       | Added subpath export `./reviews`.                                                                                                                                                  |
| `sdk/public-exports.json`                                                                | Registered `./reviews` export.                                                                                                                                                     |
| `sdk/src/resources/reviews.ts`                                                           | Created SDK resource with `submit`, `list`, `findings.list`, and `findings.retrieve`.                                                                                              |
| `sdk/src/client.ts`                                                                      | Registered `reviews: createReviewsResource(runtime)`.                                                                                                                              |
| `sdk/src/types/reviews.test.ts`                                                          | Added tests for review and finding schemas, defaults, and evidence round-trip.                                                                                                     |
| `sdk/src/resources/reviews.test.ts`                                                      | Added tests for SDK reviews resource client methods and headers.                                                                                                                   |

## Contracts added or changed

- **Database tables**:
  - `projects_execution_reviews`
  - `projects_review_findings`
  - `projects_finding_remediations`
- **ID prefixes**:
  - `executionReview: 'exrev_'`
  - `reviewFinding: 'rfind_'`
  - `findingRemediation: 'frem_'`
- **Error codes**:
  - `projects/review-self-review`
  - `projects/review-open-blocking-findings`
  - `projects/finding-not-found`
  - `projects/finding-invalid-transition`
  - `projects/finding-verification-required`
- **HTTP Endpoints**:
  - `POST /v1/organizations/:organizationId/reviews`
  - `GET /v1/organizations/:organizationId/reviews`
  - `GET /v1/organizations/:organizationId/review-findings`
  - `GET /v1/organizations/:organizationId/review-findings/:id`
- **SDK Exports** (`@876/projects/reviews`):
  - Schemas: `reviewVerdictSchema`, `findingSeveritySchema`, `findingCategorySchema`, `findingCauseSchema`, `findingAttributionSchema`, `findingStatusSchema`, `reviewProvenanceSchema`, `findingDismissReasonSchema`, `findingRemediationOutcomeSchema`, `fileEvidenceSchema`, `revisionEvidenceSchema`, `diffEvidenceSchema`, `verificationEvidenceSchema`, `criterionEvidenceSchema`, `decisionEvidenceSchema`, `noteEvidenceSchema`, `findingEvidenceSchema`, `executionReviewSubmitFindingSchema`, `executionReviewSubmitSchema`, `executionReviewSubmitResultSchema`, `executionReviewSchema`, `reviewFindingSchema`, `findingRemediationSchema`
- **SDK Client**:
  - `client.reviews` with `submit`, `list`, `findings.list`, and `findings.retrieve`.

## Decisions taken and deviations

- Used migration folder timestamp `20261109180000_execution_reviews_and_findings` to sequence after `20261109170000_usage_ledger` per the 17a audit map.
- In accordance with the brief, `findings[].requirement` is mapped to a `{ kind: 'criterion', text: requirement }` evidence item without introducing a redundant column in the database table, and exposed as an optional property on serialized findings when a criterion evidence item is present.
- Secret check inspects review `summary`, finding `description`, and `note` evidence against well-known token patterns (e.g. `ghp_...`, `Bearer ...`, `sk-...`), refusing the submission with `projects/invalid-request` naming the offending field.

## Verification

| Command                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Result                                                 | Observed / not run / could not run here |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ | --------------------------------------- |
| `git status && git diff --stat`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Verified branch and uncommitted state                  | Observed                                |
| `pnpm --filter @876/projects-api generate`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Generated Prisma client (7.9.1) in 7.36s (exit code 0) | Observed                                |
| `pnpm --filter @876/projects-api exec vitest run src/modules/reviews`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | 2 test files, 18 unit tests passed                     | Observed                                |
| `pnpm --filter @876/projects exec vitest run src/types/reviews src/resources/reviews.test.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | 2 test files, 7 unit tests passed                      | Observed                                |
| `pnpm exec eslint apps/api/src/platform/ids.ts apps/api/src/http/errors.ts apps/api/src/http/routes.ts apps/api/src/modules/reviews/index.ts apps/api/src/modules/reviews/reviews.routes.ts apps/api/src/modules/reviews/reviews.controller.ts apps/api/src/modules/reviews/reviews.service.ts apps/api/src/modules/reviews/reviews.repository.ts apps/api/src/modules/reviews/reviews.service.test.ts apps/api/src/modules/reviews/reviews.repository.test.ts sdk/src/client.ts sdk/src/types/reviews.ts sdk/src/types/reviews.test.ts sdk/src/reviews.ts sdk/src/resources/reviews.ts sdk/src/resources/reviews.test.ts`                                                    | Clean run with 0 errors and 0 warnings                 | Observed                                |
| `pnpm exec prettier --write apps/api/src/platform/ids.ts apps/api/src/http/errors.ts apps/api/src/http/routes.ts apps/api/src/modules/reviews/index.ts apps/api/src/modules/reviews/reviews.routes.ts apps/api/src/modules/reviews/reviews.controller.ts apps/api/src/modules/reviews/reviews.service.ts apps/api/src/modules/reviews/reviews.repository.ts apps/api/src/modules/reviews/reviews.service.test.ts apps/api/src/modules/reviews/reviews.repository.test.ts sdk/package.json sdk/public-exports.json sdk/src/client.ts sdk/src/types/reviews.ts sdk/src/types/reviews.test.ts sdk/src/reviews.ts sdk/src/resources/reviews.ts sdk/src/resources/reviews.test.ts` | Formatted all changed TypeScript and JSON files        | Observed                                |
| API and SDK typechecks (`tsc --noEmit`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Types not checked on this host per shared rules §4     | Not run (host memory limit)             |

## Out-of-scope edits

none

## Not done

none

## Notes for the orchestrator

- Child brief 17c (corrections and status transitions) can build directly on top of `reviewFindingSchema`, `findingRemediationSchema`, and `apps/api/src/modules/reviews/`.
- The routes `/reviews` and `/review-findings` are mounted under `/v1/organizations/:organizationId` and protected with `[requireInternalKey, requireModules('delivery')]`.

## Orchestrator review

Accepted (attempt 1) after reading the service, repository and migration and fixing: (1) the secret scan refused any 40+ character token, which rejects commit SHAs and hashes cited in reviews; opaque-token rule now exempts hex digests and requires mixed letters and digits; (2) removed a no-op evidence rewrite; (3) a concurrent submit losing the sourceRef unique index now returns the first review instead of a 500. Added tests 11b and 11c; SDK client namespace test updated. Reviews tests 20 passed (observed). Note: the secret list is local to the service; no shared server-side redactor exists (17a map does not name one).
