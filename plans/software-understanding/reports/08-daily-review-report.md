# Phase 8 report: The owner gets a daily review

## Progress

| Item | Status |
|---|---|
| 1. Recording behaviour changes (Run completion + check + drafts) | DONE |
| 2. Server risk and always-for-review rule (cannot be lowered by agent) | DONE |
| 3. Review page and daily inbox item | DONE |
| 4. Reviewed state per change + "This surprised me" | DONE |
| 0. Before-coding "Behaviour change" list + post-work comparison | DONE |
| 0b. Pull request check for changed bound rules and pages | DONE |
| 5. Daily page reads + monthly unread kinds + Stop generating | DONE |
| Full-day fixture and seed helper (for orchestrator 22–24 Nov check) | DONE |

## Searched before adding code
- `apps/api/src/modules/behaviour/{behaviour.service,behaviour.controller,behaviour.routes,index}.ts`
- `apps/api/src/modules/software/{software.change-tour,software.reconcile,software.book,knowledge.actor,knowledge.statements}.ts`
- `apps/api/src/modules/docs/{docs.changes,docs.reconcile,docs.undecided,docs.page-reads,docs.units,docs.gaps,docs.routes}.ts`
- `apps/api/src/modules/delivery/{delivery.completion,delivery.finalization-service,delivery.schemas,delivery.worker-authorization}.ts`
- `apps/api/src/modules/automation/{automation.service,notification-preferences.schemas,automation.routes}.ts`
- `apps/api/src/modules/coordination/update-cadence.service.ts`
- `apps/api/prisma/schema/{knowledge,software,docs}.prisma` (read-only; no schema edits made)
- `src/features/software/`, `src/app/(app)/notifications/`, `src/app/(app)/projects/[projectId]/docs/[...key]/page.tsx`
- `sdk/src/{types/knowledge,types/docs,docs-rules,docs-requirements,preferences/catalog,product/navigation}.ts`

## What changed

### Items 1 and 2: Recording and server risk rule
- `apps/api/src/modules/behaviour/behaviour.risk.ts`: server policy evaluating always-for-review domains (`money`, `tax`, `security`, `tenancy`, `permissions`, `deletion`, `customer-visible`) from entity metadata, bound file paths, and statement risk/kind/scope. Agents can raise `risk` or `needsReview` but never lower them below the server floor or current state; a signed-in person marking `reviewed: true` clears `needsReview`.
- `apps/api/src/modules/behaviour/behaviour.service.ts`, `behaviour.controller.ts`, `behaviour.routes.ts`: enforced server risk floor on create and update; added `POST /behaviour-changes/check` (asks for behaviour changes when bound entity paths changed, accepts internal-only notes, drafts candidates with server-computed risk floors, and flags unexpected changes); added `POST /behaviour-changes/:id/surprise`.
- `apps/api/src/modules/delivery/delivery.schemas.ts`, `delivery.finalization-service.ts`: Run completion accepts optional `behaviourChanges` and `noBehaviourChangeReason` (recorded on `ActivityEvent`) and adds a non-blocking warning when bound entity paths changed with neither.

### Items 3 and 4: Review page, daily inbox item, reviewed state, and "This surprised me"
- `apps/api/src/modules/behaviour/daily-review.service.ts`, `daily-review.inbox.ts`, `daily-review.routes.ts`, `apps/api/src/http/routes.ts`:
  - `GET /v1/organizations/:organizationId/daily-review` and `/projects/:projectId/daily-review`: returns **Changed** (grouped by module, `reviewed` separate from derived `testsPassing`, `unexpected` flag, `changeTourHref`), **Needs you** (capped at 5, ranked riskiest first with recommended answer), **Differs from what was agreed**, **Worth reading** (capped at 3 links across decisions, change tours, docs pages, modules), **Waiting** (count only), **Nothing changed** on empty days, and monthly unread page kinds.
  - `POST /daily-review/questions/:statementId/defer`: person-only "Later" action stored on `ActivityEvent` (no schema change), moving the question into `Waiting` for the day.
  - `POST /behaviour-changes/:id/surprise`: person-only "This surprised me" action; files an Issue via `issues.create`, marks the change surprised and reviewed, and lowers the linked statement to `undecided` (creating a `SoftwareStatementRevision` and ensuring a question + recommended answer).
  - One daily inbox item (`kind: 'daily_review'`, `dedupeKey: daily-review:<tenant>:<user>:<date>`) mapped to `/review?date=...` in `automation.service.ts`, added to `NOTIFICATION_KINDS` (`sdk/src/types.ts`, `notification-preferences.schemas.ts`, `notification-preferences.tsx`), plus `/internal/daily-review/notify` cron route and `/daily-review/notify`.
- Web app: `src/app/(app)/review/page.tsx`, `src/app/(app)/projects/[projectId]/review/page.tsx`, `src/features/daily-review/components/daily-review-view.tsx`, `src/features/daily-review/daily-review-fixture.ts`, `src/lib/client/daily-review.ts`, Next.js proxy routes under `src/app/api/daily-review/` and `src/app/api/projects/[projectId]/behaviour-changes/`, and `Review` entry in `sdk/src/product/navigation.ts`.

### Items 0 and 0b: Pre-coding Behaviour change list and PR check
- `apps/api/src/modules/behaviour/behaviour.plan-parser.ts`, `behaviour.plan-check.ts`: parses `## Behaviour change` (`added`, `changed`, `removed`, `unchanged on purpose`), warns (non-blocking) when a touched module with agreed rules lacks the list, escalates risky lines to `proposed` owner questions with a recommended answer so work continues, and compares recorded changes afterwards to flag extra or unchanged-violating changes.
- `apps/api/src/modules/software/software.change-tour.ts`, `sdk/src/types/software.ts`: surfaces `unexpectedBehaviourChanges` in Change Tours.
- `apps/api/src/modules/behaviour/behaviour.pr-check.ts`: `POST /behaviour-changes/pr-check` lists rules and Docs pages whose bound files changed (reusing `SoftwareBindingLink` and `DocsPage.sourceAnchors`), reports behaviour-change status, and never blocks merges except when a test of an agreed `critical` rule is failing.
- Updated `apps/api/src/modules/delivery/delivery.worker-authorization.ts` for worker access to `check`, `plan-check`, and `pr-check`.

### Item 5: Page reads by day and Stop generating
- `sdk/src/preferences/catalog.ts`, `sdk/src/types/docs.ts`, `sdk/src/resources/docs.ts`: added `docs.stoppedKinds` project preference and `docs.stopGenerating` SDK method.
- `apps/api/src/modules/docs/docs.page-reads.ts`, `docs.controller.ts`, `docs.routes.ts`, `docs.units.ts`, `docs.reconcile.ts`: added `POST /docs/page-reads/stop-generating` (person-only, records choice in `PreferenceValue`, never deletes pages), included `stoppedKinds` in `getPageReadsSummary`, and filtered stopped kinds out of generated doc requirements.
- `src/features/docs/components/docs-page-read-tracker.tsx`, `src/app/api/projects/[projectId]/docs/pages/[pageId]/reads/route.ts`, `src/app/(app)/projects/[projectId]/docs/[...key]/page.tsx`: records daily page reads when signed-in people open Docs pages.

### Full-day fixture and seed
- Web fixture: `src/features/daily-review/daily-review-fixture.ts` (`FULL_DAY_DAILY_REVIEW_FIXTURE`, `EMPTY_DAY_DAILY_REVIEW_FIXTURE`).
- Local DB seed helper: `apps/api/src/modules/behaviour/daily-review.seed.ts` (`seedFullDayDailyReview`).

## Schema note
- No Prisma schema or migration files were edited. "Later" deferral uses existing `ActivityEvent` (`daily_review.question_deferred`), internal-only declarations use existing `ActivityEvent` (`behaviour_change.none_declared`), and "Stop generating" uses existing `PreferenceValue` (`docs.stoppedKinds`).

## Verification

All heavy commands ran one at a time via `eight76 heavy` with `--maxWorkers=1`, `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID`, `NODE_OPTIONS=--max-old-space-size=6144` for typechecks, and local-only `PROJECTS_DATABASE_URL` / `PROJECTS_DIRECT_DATABASE_URL` (`127.0.0.1:55444/projects_test`).

| Check | Command | Result | Status |
|---|---|---|---|
| SDK typecheck + unit tests | `cd sdk && NODE_OPTIONS=--max-old-space-size=6144 pnpm exec tsc --noEmit && pnpm exec vitest run src/preferences/catalog.test.ts src/product.test.ts src/resources/docs.test.ts --maxWorkers=1` | 0 TS errors; 3 test files, 35/35 tests passed | Observed |
| Scoped API unit & route tests (16 files) | `cd apps/api && pnpm exec vitest run src/modules/behaviour src/modules/software/software.change-tour.test.ts src/modules/software/knowledge.auth.routes.test.ts src/modules/docs/__tests__/docs.page-reads.routes.test.ts src/modules/docs/__tests__/docs.page-reads-stop.test.ts src/modules/docs/__tests__/docs.changes.test.ts src/modules/docs/__tests__/docs.reconcile.test.ts src/modules/docs/__tests__/docs.units.test.ts src/modules/automation/__tests__/automation.service.test.ts src/modules/automation/__tests__/automation.routes.test.ts src/modules/automation/__tests__/notification-preferences.test.ts src/modules/delivery/__tests__/delivery.completion.test.ts src/modules/delivery/__tests__/delivery.worker-session-authorization.test.ts --maxWorkers=1` (followed by targeted re-runs after fixes and Docs-entrypoint refactor) | 16/16 test files, 235/235 tests passed (final 4-file post-refactor re-run: 13/13 passed) | Observed |
| Scoped Web unit tests (3 Phase 8 files) | `pnpm exec vitest run src/features/daily-review/components/daily-review-view.test.tsx src/features/docs/components/docs-page-read-tracker.test.tsx src/components/shell/nav-config.test.ts --maxWorkers=1` | 3/3 test files, 20/20 tests passed (note: in an earlier broader collaboration glob, unrelated pre-existing `post-body.test.tsx` and `post-feed.test.tsx` failed on missing `followsClient` mock export) | Observed |
| Root web typecheck | `NODE_OPTIONS=--max-old-space-size=6144 pnpm exec tsc --noEmit` | 0 TS errors (exit 0) | Observed |
| CLI typecheck | `cd cli && NODE_OPTIONS=--max-old-space-size=6144 pnpm exec tsc --noEmit` | 0 TS errors (exit 0) | Observed |
| MCP typecheck + `software-tools` test | `cd mcp && NODE_OPTIONS=--max-old-space-size=6144 pnpm exec tsc --noEmit && pnpm exec vitest run src/software-tools.test.ts --maxWorkers=1` | 0 TS errors; 1/1 test file, 4/4 tests passed | Observed |
| API typecheck (pre-lint-refactor) | `cd apps/api && NODE_OPTIONS=--max-old-space-size=6144 pnpm exec tsc --noEmit` | 245 total TS errors (exact pre-existing baseline), 0 errors in Phase 8 files | Observed |
| API typecheck (post-Docs-helper refactor) | `cd apps/api && NODE_OPTIONS=--max-old-space-size=6144 pnpm exec tsc --noEmit` (`eight76 heavy --class check --key projects:typecheck-api`) | `876-host-busy` after 1200s (`3417 MB available, 4548 MB required`); the 3 moved `prisma.docsPage` calls are type-identical to the pre-refactor pass and passed API ESLint + Vitest | Could not run here: host busy |
| ESLint on Phase 8 root web files | `pnpm exec eslint <17 Phase 8 web files>` | 0 errors across all 16 new/edited Phase 8 files; 1 pre-existing `react-hooks/set-state-in-effect` error on untouched line 100 of `src/features/collaboration/components/notification-preferences.tsx` | Observed |
| ESLint on Phase 8 API and SDK files | `cd apps/api && pnpm exec eslint <Phase 8 API files>` and `cd sdk && pnpm exec eslint <9 Phase 8 SDK files>` | 0 errors in API (1 pre-existing unused-var warning on untouched line 495 of `docs.units.ts`); 0 errors and 0 warnings in SDK | Observed |
| Browser checks (phone & desktop) | — | No browser available in this worker environment | Not run |
| 22–24 November real PR comparison | — | Deferred to orchestrator per `08-launch.md`; full-day web fixture (`src/features/daily-review/daily-review-fixture.ts`) and local DB seed helper (`apps/api/src/modules/behaviour/daily-review.seed.ts`) provided | Not run (orchestrator-owned) |

## Not done / Follow-up
- Browser verification of `/review` and `/projects/[projectId]/review` on phone and desktop viewports (not available in this environment).
- Post-Docs-helper-extraction re-run of `cd apps/api && pnpm exec tsc --noEmit` once `hz-main` has >4.5 GB available RAM (the only delta since the 0-Phase-8-error pass was moving 3 `prisma.docsPage` calls into `modules/docs/docs.page-reads.ts` to satisfy the `no-restricted-syntax` Docs repository rule, verified with ESLint + Vitest).
- 22–24 November real PR daily review comparison by the orchestrator.
